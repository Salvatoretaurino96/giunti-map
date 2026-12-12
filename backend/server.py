import asyncio
import logging
import os
import uuid
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Literal, Optional

import bcrypt
import jwt
import requests
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, Query, Response, UploadFile
import math
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

import import_service as imp
import photo_stamp

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALG = "HS256"
JWT_EXPIRE_DAYS = 30
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
APP_NAME = os.environ.get("APP_NAME", "cogepapp-giuntisti")
ADMIN_EMAILS = {e.strip().lower() for e in os.environ.get("ADMIN_EMAILS", "").split(",") if e.strip()}
OWNER_ADMIN_EMAIL = "salvatoretaurino1603@blu.it"
ADMIN_EMAILS.add(OWNER_ADMIN_EMAIL)
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
storage_key: Optional[str] = None

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    "users": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email", unique=True),
    ],
    "cabinets": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("code", ASCENDING)], name="code_unique", unique=True),
        IndexModel([("lat", ASCENDING), ("lng", ASCENDING)], name="latlng"),
        IndexModel([("type", ASCENDING), ("lat", ASCENDING), ("lng", ASCENDING)], name="type_latlng"),
        IndexModel([("operator", ASCENDING), ("lat", ASCENDING), ("lng", ASCENDING)], name="operator_latlng"),
        IndexModel([("region", ASCENDING)], name="region"),
        IndexModel([("ring", ASCENDING)], name="ring"),
        IndexModel([("type", ASCENDING)], name="type"),
        IndexModel([("created_at", DESCENDING)], name="created_desc"),
    ],
    "interventions": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("cabinet_id", ASCENDING)], name="cabinet_id"),
        IndexModel([("date", DESCENDING)], name="date_desc"),
    ],
    "import_rows": [
        IndexModel([("job_id", ASCENDING), ("i", ASCENDING)], name="job_i"),
        IndexModel([("created_at", ASCENDING)], name="ttl", expireAfterSeconds=2 * 86400),
    ],
    "import_jobs": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "ribattiture": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("pfs_code", ASCENDING)], name="pfs_code")],
    "schemes": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
    "geocode_cache": [IndexModel([("key", ASCENDING)], name="key", unique=True)],
    "proposals": [IndexModel([("id", ASCENDING)], name="id", unique=True), IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created")],
    "files": [IndexModel([("path", ASCENDING)], name="path", unique=True)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------- Storage ----------------
def init_storage() -> str:
    global storage_key
    if storage_key:
        return storage_key
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
    resp.raise_for_status()
    storage_key = resp.json()["storage_key"]
    return storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    global storage_key
    key = init_storage()
    resp = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=120)
    if resp.status_code == 503:
        storage_key = None
        key = init_storage()
        resp = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=120)
    if resp.status_code == 402:
        raise HTTPException(402, "Spazio di archiviazione esaurito")
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    key = init_storage()
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


# ---------------- Auth ----------------
bearer = HTTPBearer(auto_error=False)


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    company: Optional[str] = Field(default="", max_length=80)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=72)


class PublicUser(BaseModel):
    id: str
    name: str
    email: str
    company: str = ""
    is_admin: bool = False
    status: str = "approved"


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: PublicUser


def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_password(p: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(p.encode(), h.encode())
    except (ValueError, TypeError):
        return False


def make_token(user_id: str) -> str:
    n = datetime.now(timezone.utc)
    return jwt.encode({"sub": user_id, "iat": n, "exp": n + timedelta(days=JWT_EXPIRE_DAYS)}, JWT_SECRET, algorithm=JWT_ALG)


def to_public(u: dict) -> PublicUser:
    return PublicUser(id=u["id"], name=u.get("name", ""), email=u["email"], company=u.get("company", ""), is_admin=is_admin(u),
                      status=user_status(u))


def is_admin(u: dict) -> bool:
    return u.get("role") == "admin" or u.get("email", "").lower() in ADMIN_EMAILS


def user_status(u: dict) -> str:
    # accounts created before the approval flow have no status and stay approved
    return "approved" if is_admin(u) else u.get("status", "approved")


async def user_from_token(token: str) -> dict:
    err = HTTPException(401, "Sessione non valida o scaduta")
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
    except jwt.InvalidTokenError:
        raise err
    uid = payload.get("sub")
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u:
        raise err
    return u


async def session_user(cred: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> dict:
    if cred is None or cred.scheme.lower() != "bearer":
        raise HTTPException(401, "Autenticazione richiesta")
    return await user_from_token(cred.credentials)


def require_approved(u: dict) -> dict:
    if user_status(u) != "approved":
        raise HTTPException(403, "Account in attesa di approvazione da parte di un amministratore")
    return u


async def current_user(user: dict = Depends(session_user)) -> dict:
    return require_approved(user)


async def admin_user(user: dict = Depends(current_user)) -> dict:
    if not is_admin(user):
        raise HTTPException(403, "Operazione riservata agli amministratori")
    return user


# ---------------- Models ----------------
CabinetType = Literal["ROE", "PFP", "PFS", "MUFFOLA", "PTE", "ARMADIO", "CRO", "CNO", "POP", "PCN"]
Operator = Literal["Open Fiber", "FiberCop", "Non indicato"]
Status = Literal["attivo", "in_lavorazione", "guasto", "pianificato"]


class Splice(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    in_tube: int = Field(ge=1, le=24)
    in_fiber: int = Field(ge=1, le=12)
    out_tube: int = Field(ge=1, le=24)
    out_fiber: int = Field(ge=1, le=12)
    loss_db: Optional[float] = Field(default=None, ge=0, le=5)
    note: str = ""


class SpliceIn(BaseModel):
    in_tube: int = Field(ge=1, le=24)
    in_fiber: int = Field(ge=1, le=12)
    out_tube: int = Field(ge=1, le=24)
    out_fiber: int = Field(ge=1, le=12)
    loss_db: Optional[float] = Field(default=None, ge=0, le=5)
    note: str = Field(default="", max_length=200)


class CabinetIn(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    type: CabinetType
    operator: Operator
    status: Status = "attivo"
    address: str = Field(min_length=1, max_length=200)
    city: str = Field(default="", max_length=80)
    region: str = Field(default="", max_length=80)
    ring: str = Field(default="", max_length=60)
    province: str = Field(default="", max_length=80)
    source: str = Field(default="", max_length=40)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    fiber_count: int = Field(default=0, ge=0, le=1728)
    tubes: int = Field(default=0, ge=0, le=144)
    cable_in: str = Field(default="", max_length=120)
    cable_out: str = Field(default="", max_length=120)
    access_notes: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=1000)


class Cabinet(CabinetIn):
    id: str
    photos: List[str] = []
    splices: List[Splice] = []
    created_by: str
    created_by_name: str
    created_at: str
    updated_at: str


class InterventionIn(BaseModel):
    cabinet_id: str
    kind: Literal["giunzione", "manutenzione", "collaudo", "sopralluogo", "guasto", "attivazione"]
    description: str = Field(default="", max_length=1000)
    fibers_spliced: int = Field(default=0, ge=0, le=1728)
    measured_loss_db: Optional[float] = Field(default=None, ge=0, le=100)
    wavelength_nm: Optional[int] = None
    date: Optional[str] = None


class Intervention(InterventionIn):
    id: str
    cabinet_code: str
    cabinet_type: str
    user_id: str
    user_name: str
    date: str
    created_at: str


# ---------------- App ----------------
app = FastAPI()


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


api = APIRouter(prefix="/api")


@api.get("/")
async def root():
    return {"message": "CogepappGiuntisti API"}


@api.post("/auth/register", response_model=TokenOut, status_code=201)
async def register(body: RegisterIn):
    email = body.email.strip().lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(409, "Email già registrata")
    admin = email in ADMIN_EMAILS
    u = {"id": str(uuid.uuid4()), "name": body.name.strip(), "email": email, "company": (body.company or "").strip(),
         "password_hash": await run_in_threadpool(hash_password, body.password), "created_at": now_iso(),
         "status": "approved" if admin else "pending", **({"role": "admin"} if admin else {})}
    await db.users.insert_one(u)
    return TokenOut(access_token=make_token(u["id"]), user=to_public(u))


@api.post("/auth/login", response_model=TokenOut)
async def login(body: LoginIn):
    email = body.email.strip().lower()
    u = await db.users.find_one({"email": email}, {"_id": 0})
    if not u or not await run_in_threadpool(verify_password, body.password, u["password_hash"]):
        raise HTTPException(401, "Email o password non validi")
    return TokenOut(access_token=make_token(u["id"]), user=to_public(u))


@api.get("/auth/me", response_model=PublicUser)
async def me(user: dict = Depends(session_user)):
    return to_public(user)


@api.get("/stats")
async def stats(user: dict = Depends(current_user)):
    return {
        "cabinets": await db.cabinets.count_documents({}),
        "my_cabinets": await db.cabinets.count_documents({"created_by": user["id"]}),
        "interventions": await db.interventions.count_documents({}),
        "my_interventions": await db.interventions.count_documents({"user_id": user["id"]}),
    }


# Cabinets
@api.get("/cabinets", response_model=List[Cabinet])
async def list_cabinets(type: Optional[str] = None, operator: Optional[str] = None, q: Optional[str] = None,
                        region: Optional[str] = None, ring: Optional[str] = None,
                        limit: int = Query(50, ge=1, le=500), skip: int = Query(0, ge=0),
                        user: dict = Depends(current_user)):
    flt: dict = {}
    if region:
        flt["region"] = region
    if ring:
        flt["ring"] = ring
    if type:
        flt["type"] = type
    if operator:
        flt["operator"] = operator
    if q:
        import re
        rx = {"$regex": re.escape(q), "$options": "i"}
        flt["$or"] = [{"code": rx}, {"address": rx}, {"city": rx}, {"ring": rx}]
    docs = await db.cabinets.find(flt, {"_id": 0}).sort([("created_at", -1), ("code", 1)]).skip(skip).limit(limit).to_list(limit)
    return [Cabinet(**d) for d in docs]


async def get_cab_or_404(cid: str) -> dict:
    d = await db.cabinets.find_one({"id": cid}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Armadio non trovato")
    return d


def haversine_m(lat1, lng1, lat2, lng2) -> float:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


async def nearest_points(lat: float, lng: float, type: Optional[str], limit: int, operator: Optional[str] = None) -> list:
    for d in (0.005, 0.02, 0.08, 0.3, 1.0):
        flt: dict = {"lat": {"$gte": lat - d, "$lte": lat + d}, "lng": {"$gte": lng - d * 1.4, "$lte": lng + d * 1.4}}
        if type:
            flt["type"] = type
        if operator:
            flt["operator"] = operator
        docs = await db.cabinets.find(flt, {"_id": 0, "id": 1, "code": 1, "type": 1, "ring": 1, "lat": 1, "lng": 1, "address": 1, "operator": 1}).limit(3000).to_list(3000)
        if len(docs) >= limit or d == 1.0:
            for x in docs:
                x["distance_m"] = round(haversine_m(lat, lng, x["lat"], x["lng"]))
            docs.sort(key=lambda x: x["distance_m"])
            return docs[:limit]
    return []


@api.get("/cabinets/nearest")
async def cabinets_nearest(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180), type: Optional[str] = "PFS",
                           limit: int = Query(5, ge=1, le=20), operator: Optional[str] = None, user: dict = Depends(current_user)):
    return await nearest_points(lat, lng, type or None, limit, operator or None)


@api.get("/geocode/reverse")
async def reverse_geocode(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180), user: dict = Depends(current_user)):
    key = f"{lat:.4f},{lng:.4f}"
    cached = await db.geocode_cache.find_one({"key": key}, {"_id": 0})
    if cached:
        return {"address": cached["address"]}

    def call():
        r = requests.get("https://nominatim.openstreetmap.org/reverse",
                         params={"lat": lat, "lon": lng, "format": "jsonv2", "addressdetails": 1, "accept-language": "it"},
                         headers={"User-Agent": "CogepappGiuntisti/1.0"}, timeout=10)
        r.raise_for_status()
        a = r.json().get("address", {})
        street = " ".join(x for x in [a.get("road") or a.get("pedestrian") or "", a.get("house_number") or ""] if x)
        city = a.get("city") or a.get("town") or a.get("village") or a.get("municipality") or ""
        prov = a.get("ISO3166-2-lvl6", "").split("-")[-1] if a.get("ISO3166-2-lvl6") else ""
        place = " ".join(x for x in [a.get("postcode") or "", city, f"({prov})" if prov else ""] if x)
        return ", ".join(x for x in [street, place] if x)

    try:
        address = await run_in_threadpool(call)
    except Exception as exc:
        logger.warning("reverse geocode failed: %s", exc)
        address = ""
    if not address:
        # fallback: address of the nearest known network point within ~200 m
        for p in await nearest_points(lat, lng, None, 5):
            a = (p.get("address") or "").strip()
            if p.get("distance_m", 1e9) <= 200 and a and "non indicato" not in a.lower():
                full = await db.cabinets.find_one({"id": p["id"]}, {"_id": 0, "address": 1, "city": 1})
                city = (full or {}).get("city") or ""
                return {"address": ", ".join(x for x in [a, city if city.lower() not in a.lower() else ""] if x)}
        return {"address": ""}
    if address:
        await db.geocode_cache.update_one({"key": key}, {"$set": {"key": key, "address": address}}, upsert=True)
    return {"address": address}


@api.post("/photos/gps")
async def gps_photo(file: UploadFile = File(...), lat: Optional[float] = Form(None, ge=-90, le=90), lng: Optional[float] = Form(None, ge=-180, le=180), address: str = Form(""),
                    taken_at: str = Form(...), cabinet_id: str = Form(""), user: dict = Depends(current_user)):
    ctype = file.content_type or "image/jpeg"
    if ctype not in ALLOWED_IMG:
        raise HTTPException(400, "Formato immagine non supportato")
    data = await file.read()
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(413, "Immagine troppo grande (max 15MB)")
    cab = await db.cabinets.find_one({"id": cabinet_id}, {"_id": 0, "id": 1, "code": 1, "type": 1, "ring": 1}) if cabinet_id else None
    if cabinet_id and not cab:
        raise HTTPException(404, "Punto non trovato")
    first = (f"{cab['type']} {cab['code']}" + (f" - Anello {cab['ring']}" if cab.get("ring") else "")) if cab else "Nessun punto associato"
    lines = [first, (address or "Indirizzo non disponibile")[:120], (f"Lat {lat:.6f}   Lng {lng:.6f}" if lat is not None and lng is not None else "Coordinate GPS non disponibili"), taken_at[:40], f"Tecnico: {user['name']}"]
    try:
        stamped = await run_in_threadpool(photo_stamp.stamp, data, lines)
    except Exception as exc:
        logger.error("stamp failed: %s", exc)
        raise HTTPException(400, "Impossibile elaborare la foto")
    path = f"{APP_NAME}/uploads/{user['id']}/gps-{uuid.uuid4()}.jpg"
    try:
        res = await run_in_threadpool(put_object, path, stamped, "image/jpeg")
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("gps upload failed: %s", exc)
        raise HTTPException(502, "Caricamento foto non riuscito")
    stored = res.get("path", path)
    await db.files.insert_one({"path": stored, "owner_id": user["id"], "cabinet_id": cabinet_id or None, "content_type": "image/jpeg",
                               "original_name": file.filename, "gps": {"lat": lat, "lng": lng, "address": address}, "created_at": now_iso()})
    if cab:
        await db.cabinets.update_one({"id": cab["id"]}, {"$push": {"photos": stored}, "$set": {"updated_at": now_iso()}})
    return {"path": stored, "cabinet_id": cab["id"] if cab else None}


MAP_POINT_LIMIT = 400


@api.get("/cabinets/map")
async def cabinets_map(min_lat: float, max_lat: float, min_lng: float, max_lng: float, type: Optional[str] = None,
                       ring: Optional[str] = None, operator: Optional[str] = None, user: dict = Depends(current_user)):
    flt: dict = {"lat": {"$gte": min_lat, "$lte": max_lat}, "lng": {"$gte": min_lng, "$lte": max_lng}}
    if type:
        flt["type"] = type
    if operator:
        flt["operator"] = operator
    if ring:
        flt["ring"] = ring
    total = await db.cabinets.count_documents(flt)
    if total <= MAP_POINT_LIMIT:
        pts = await db.cabinets.find(flt, {"_id": 0, "id": 1, "lat": 1, "lng": 1, "type": 1, "code": 1}).to_list(MAP_POINT_LIMIT)
        return {"total": total, "points": pts, "clusters": []}
    cell = max(max_lat - min_lat, max_lng - min_lng, 1e-4) / 8
    pipeline = [
        {"$match": flt},
        {"$group": {"_id": {"a": {"$floor": {"$divide": ["$lat", cell]}}, "b": {"$floor": {"$divide": ["$lng", cell]}}},
                    "lat": {"$avg": "$lat"}, "lng": {"$avg": "$lng"}, "count": {"$sum": 1}}},
        {"$project": {"_id": 0, "lat": 1, "lng": 1, "count": 1}},
    ]
    clusters = await db.cabinets.aggregate(pipeline).to_list(5000)
    return {"total": total, "points": [], "clusters": clusters}


@api.get("/cabinets/{cid}", response_model=Cabinet)
async def get_cabinet(cid: str, user: dict = Depends(current_user)):
    return Cabinet(**await get_cab_or_404(cid))


@api.post("/cabinets", response_model=Cabinet, status_code=201)
async def create_cabinet(body: CabinetIn, user: dict = Depends(current_user)):
    if await db.cabinets.find_one({"code": body.code.strip().upper()}):
        raise HTTPException(409, "Esiste già un punto con questo codice")
    body.code = body.code.strip().upper()
    t = now_iso()
    cab = Cabinet(**body.model_dump(), id=str(uuid.uuid4()), created_by=user["id"], created_by_name=user["name"],
                  created_at=t, updated_at=t)
    await db.cabinets.insert_one(cab.model_dump())
    return cab


@api.put("/cabinets/{cid}", response_model=Cabinet)
async def update_cabinet(cid: str, body: CabinetIn, user: dict = Depends(current_user)):
    await get_cab_or_404(cid)  # crowdsourced: any authenticated technician may update data
    await db.cabinets.update_one({"id": cid}, {"$set": {**body.model_dump(), "updated_at": now_iso()}})
    return Cabinet(**await get_cab_or_404(cid))


@api.delete("/cabinets/{cid}")
async def delete_cabinet(cid: str, user: dict = Depends(current_user)):
    d = await get_cab_or_404(cid)
    if d["created_by"] != user["id"]:
        raise HTTPException(403, "Solo chi ha creato l'armadio può eliminarlo")
    await db.cabinets.delete_one({"id": cid})
    await db.interventions.delete_many({"cabinet_id": cid})
    return {"ok": True}


@api.post("/cabinets/{cid}/splices", response_model=Cabinet)
async def add_splice(cid: str, body: SpliceIn, user: dict = Depends(current_user)):
    await get_cab_or_404(cid)
    sp = Splice(**body.model_dump())
    await db.cabinets.update_one({"id": cid}, {"$push": {"splices": sp.model_dump()}, "$set": {"updated_at": now_iso()}})
    return Cabinet(**await get_cab_or_404(cid))


@api.delete("/cabinets/{cid}/splices/{sid}", response_model=Cabinet)
async def delete_splice(cid: str, sid: str, user: dict = Depends(current_user)):
    await get_cab_or_404(cid)
    await db.cabinets.update_one({"id": cid}, {"$pull": {"splices": {"id": sid}}, "$set": {"updated_at": now_iso()}})
    return Cabinet(**await get_cab_or_404(cid))


ALLOWED_IMG = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic"}


@api.post("/cabinets/{cid}/photos", response_model=Cabinet)
async def upload_photo(cid: str, file: UploadFile = File(...), user: dict = Depends(current_user)):
    await get_cab_or_404(cid)
    ctype = file.content_type or "image/jpeg"
    if ctype not in ALLOWED_IMG:
        raise HTTPException(400, "Formato immagine non supportato")
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Immagine troppo grande (max 10MB)")
    path = f"{APP_NAME}/uploads/{user['id']}/{uuid.uuid4()}.{ALLOWED_IMG[ctype]}"
    try:
        res = await run_in_threadpool(put_object, path, data, ctype)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("upload failed: %s", exc)
        raise HTTPException(502, "Caricamento foto non riuscito")
    stored = res.get("path", path)
    await db.files.insert_one({"path": stored, "owner_id": user["id"], "cabinet_id": cid, "content_type": ctype,
                               "original_name": file.filename, "created_at": now_iso()})
    await db.cabinets.update_one({"id": cid}, {"$push": {"photos": stored}, "$set": {"updated_at": now_iso()}})
    return Cabinet(**await get_cab_or_404(cid))


@api.get("/files/{path:path}")
async def get_file(path: str, token: Optional[str] = Query(None),
                   cred: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    tok = cred.credentials if cred else token
    if not tok:
        raise HTTPException(401, "Autenticazione richiesta")
    require_approved(await user_from_token(tok))
    rec = await db.files.find_one({"path": path}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "File non trovato")
    try:
        data, ct = await run_in_threadpool(get_object, path)
    except Exception as exc:
        logger.error("download failed: %s", exc)
        raise HTTPException(502, "Download non riuscito")
    return Response(content=data, media_type=rec.get("content_type") or ct, headers={"Cache-Control": "private, max-age=86400"})


# Interventions
@api.get("/interventions", response_model=List[Intervention])
async def list_interventions(cabinet_id: Optional[str] = None, mine: bool = False, user: dict = Depends(current_user)):
    flt: dict = {}
    if cabinet_id:
        flt["cabinet_id"] = cabinet_id
    if mine:
        flt["user_id"] = user["id"]
    docs = await db.interventions.find(flt, {"_id": 0}).sort("date", -1).to_list(500)
    return [Intervention(**d) for d in docs]


@api.post("/interventions", response_model=Intervention, status_code=201)
async def create_intervention(body: InterventionIn, user: dict = Depends(current_user)):
    cab = await get_cab_or_404(body.cabinet_id)
    data = body.model_dump()
    data["date"] = body.date or now_iso()
    it = Intervention(**data, id=str(uuid.uuid4()), cabinet_code=cab["code"], cabinet_type=cab["type"],
                      user_id=user["id"], user_name=user["name"], created_at=now_iso())
    await db.interventions.insert_one(it.model_dump())
    return it


@api.delete("/interventions/{iid}")
async def delete_intervention(iid: str, user: dict = Depends(current_user)):
    d = await db.interventions.find_one({"id": iid}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Intervento non trovato")
    if d["user_id"] != user["id"]:
        raise HTTPException(403, "Puoi eliminare solo i tuoi interventi")
    await db.interventions.delete_one({"id": iid})
    return {"ok": True}


# ---------------- Rings (anelli) ----------------
@api.get("/rings")
async def list_rings(q: Optional[str] = None, user: dict = Depends(current_user)):
    match: dict = {"ring": {"$nin": ["", None]}}
    if q:
        import re
        match["ring"] = {"$regex": re.escape(q), "$options": "i"}
    pipeline = [{"$match": match},
                {"$group": {"_id": {"ring": "$ring", "region": "$region"}, "count": {"$sum": 1}, "region": {"$first": "$region"}, "city": {"$first": "$city"},
                            "lat": {"$avg": "$lat"}, "lng": {"$avg": "$lng"}}},
                {"$sort": {"_id.ring": 1, "_id.region": 1}}, {"$limit": 500}]
    rows = await db.cabinets.aggregate(pipeline).to_list(500)
    return [{"ring": r["_id"]["ring"], "count": r["count"], "region": r["_id"].get("region") or "", "city": r.get("city") or "",
             "lat": r["lat"], "lng": r["lng"]} for r in rows]


# ---------------- Ribattiture ottici (cartelle PFS condivise) ----------------
class Ottico(BaseModel):
    n: int = Field(ge=1, le=64)
    permuta: str = Field(default="", max_length=40)
    note: str = Field(default="", max_length=200)


class RibattituraIn(BaseModel):
    pfs_code: str = Field(min_length=1, max_length=60)
    splitter: str = Field(default="", max_length=60)
    ottici: List[Ottico] = Field(default_factory=list, max_length=64)
    notes: str = Field(default="", max_length=1000)


class Ribattitura(RibattituraIn):
    id: str
    created_by: str
    created_by_name: str
    updated_by_name: str
    created_at: str
    updated_at: str


@api.get("/ribattiture", response_model=List[Ribattitura])
async def list_ribattiture(q: Optional[str] = None, user: dict = Depends(current_user)):
    flt: dict = {}
    if q:
        import re
        rx = {"$regex": re.escape(q), "$options": "i"}
        flt["$or"] = [{"pfs_code": rx}, {"splitter": rx}, {"ottici.permuta": rx}]
    docs = await db.ribattiture.find(flt, {"_id": 0}).sort("updated_at", -1).to_list(300)
    return [Ribattitura(**d) for d in docs]


@api.post("/ribattiture", response_model=Ribattitura, status_code=201)
async def save_ribattitura(body: RibattituraIn, user: dict = Depends(current_user)):
    t = now_iso()
    code = body.pfs_code.strip().upper()
    split = body.splitter.strip()
    data = {**body.model_dump(), "pfs_code": code, "splitter": split, "updated_by_name": user["name"], "updated_at": t}
    existing = await db.ribattiture.find_one({"pfs_code": code, "splitter": split}, {"_id": 0})
    if existing:  # same PFS folder + splitter: update in place so the team always sees the latest
        await db.ribattiture.update_one({"id": existing["id"]}, {"$set": data})
        return Ribattitura(**{**existing, **data})
    doc = Ribattitura(**data, id=str(uuid.uuid4()), created_by=user["id"], created_by_name=user["name"], created_at=t)
    await db.ribattiture.insert_one(doc.model_dump())
    return doc


@api.delete("/ribattiture/{rid}")
async def delete_ribattitura(rid: str, user: dict = Depends(current_user)):
    d = await db.ribattiture.find_one({"id": rid}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Cartella non trovata")
    if d["created_by"] != user["id"] and not is_admin(user):
        raise HTTPException(403, "Puoi eliminare solo le tue cartelle")
    await db.ribattiture.delete_one({"id": rid})
    return {"ok": True}


# ---------------- Schemi di giunzione multi-cavo ----------------
class SchemeCable(BaseModel):
    name: str = Field(default="", max_length=60)
    capacity: int = Field(ge=1, le=864)
    from_cable: Optional[int] = Field(default=None, ge=0, le=50)
    from_fiber: Optional[int] = Field(default=None, ge=1, le=864)
    to_fiber: Optional[int] = Field(default=None, ge=1, le=864)
    count: Optional[int] = Field(default=None, ge=1, le=864)


class SchemeIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    color_code: str = Field(default="fibercop", max_length=20)
    cabinet_id: Optional[str] = None
    cables_in: List[SchemeCable] = Field(default_factory=list, max_length=20)
    cables_out: List[SchemeCable] = Field(default_factory=list, max_length=50)


class Scheme(SchemeIn):
    id: str
    created_by: str
    created_by_name: str
    created_at: str
    updated_at: str


@api.get("/schemes", response_model=List[Scheme])
async def list_schemes(user: dict = Depends(current_user)):
    docs = await db.schemes.find({}, {"_id": 0}).sort("updated_at", -1).to_list(300)
    return [Scheme(**d) for d in docs]


@api.post("/schemes", response_model=Scheme, status_code=201)
async def create_scheme(body: SchemeIn, user: dict = Depends(current_user)):
    t = now_iso()
    doc = Scheme(**body.model_dump(), id=str(uuid.uuid4()), created_by=user["id"], created_by_name=user["name"], created_at=t, updated_at=t)
    await db.schemes.insert_one(doc.model_dump())
    return doc


@api.put("/schemes/{sid}", response_model=Scheme)
async def update_scheme(sid: str, body: SchemeIn, user: dict = Depends(current_user)):
    d = await db.schemes.find_one({"id": sid}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Schema non trovato")
    await db.schemes.update_one({"id": sid}, {"$set": {**body.model_dump(), "updated_at": now_iso()}})
    return Scheme(**{**d, **body.model_dump()})


@api.delete("/schemes/{sid}")
async def delete_scheme(sid: str, user: dict = Depends(current_user)):
    d = await db.schemes.find_one({"id": sid}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Schema non trovato")
    if d["created_by"] != user["id"] and not is_admin(user):
        raise HTTPException(403, "Puoi eliminare solo i tuoi schemi")
    await db.schemes.delete_one({"id": sid})
    return {"ok": True}


# ---------------- Rapportino (PDF built client-side) ----------------
class ReportPhotosIn(BaseModel):
    paths: List[str] = Field(default_factory=list, max_length=12)


@api.get("/reports/logo")
async def report_logo(user: dict = Depends(current_user)):
    import base64
    return {"data_uri": "data:image/png;base64," + base64.b64encode((ROOT_DIR / "assets" / "cogepa-logo.png").read_bytes()).decode()}


@api.post("/reports/photos")
async def report_photos(body: ReportPhotosIn, user: dict = Depends(current_user)):
    """Return photos as small JPEG data URIs so the report HTML can embed them on every platform."""
    import base64
    import io as _io
    from PIL import Image as _Image, ImageOps as _ImageOps

    def shrink(data: bytes) -> str:
        im = _ImageOps.exif_transpose(_Image.open(_io.BytesIO(data))).convert("RGB")
        im.thumbnail((1100, 1100))
        buf = _io.BytesIO()
        im.save(buf, "JPEG", quality=78)
        return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()

    out = []
    for path in body.paths:
        if not await db.files.find_one({"path": path}, {"_id": 1}):
            continue
        try:
            data, _ = await run_in_threadpool(get_object, path)
            out.append({"path": path, "data_uri": await run_in_threadpool(shrink, data)})
        except Exception as exc:
            logger.warning("report photo %s failed: %s", path, exc)
    return out


# ---------------- Admin: user approvals ----------------
@api.get("/admin/users")
async def admin_list_users(status: Literal["pending", "approved", "rejected"] = "pending", user: dict = Depends(admin_user)):
    flt = {"status": status} if status != "approved" else {"$or": [{"status": "approved"}, {"status": {"$exists": False}}]}
    rows = await db.users.find(flt, {"_id": 0, "password_hash": 0}).sort("created_at", DESCENDING).to_list(500)
    return [{**to_public(u).model_dump(), "created_at": u.get("created_at", "")} for u in rows]


async def set_user_status(uid: str, status: str, admin: dict) -> dict:
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u:
        raise HTTPException(404, "Utente non trovato")
    if is_admin(u):
        raise HTTPException(400, "Non puoi modificare lo stato di un amministratore")
    await db.users.update_one({"id": uid}, {"$set": {"status": status, "reviewed_by": admin["id"], "reviewed_at": now_iso()}})
    return {"ok": True, "status": status}


@api.post("/admin/users/{uid}/approve")
async def admin_approve_user(uid: str, user: dict = Depends(admin_user)):
    return await set_user_status(uid, "approved", user)


@api.post("/admin/users/{uid}/reject")
async def admin_reject_user(uid: str, user: dict = Depends(admin_user)):
    return await set_user_status(uid, "rejected", user)


@api.get("/admin/pending-counts")
async def admin_pending_counts(user: dict = Depends(admin_user)):
    return {"users": await db.users.count_documents({"status": "pending"}),
            "proposals": await db.proposals.count_documents({"status": "pending"})}


# ---------------- Position proposals ----------------
class ProposalIn(BaseModel):
    kind: Literal["new", "edit"]
    cabinet_id: Optional[str] = None
    code: str = Field(min_length=1, max_length=40)
    type: CabinetType
    operator: Operator = "Non indicato"
    address: str = Field(min_length=1, max_length=200)
    city: str = Field(default="", max_length=80)
    ring: str = Field(default="", max_length=60)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    accuracy_m: Optional[float] = Field(default=None, ge=0)
    notes: str = Field(default="", max_length=1000)


class Proposal(ProposalIn):
    id: str
    status: Literal["pending", "processing", "approved", "rejected"] = "pending"
    photos: List[str] = []
    original: Optional[dict] = None
    created_by: str
    created_by_name: str
    created_at: str
    reviewed_by_name: str = ""
    reviewed_at: str = ""
    review_note: str = ""


class ReviewIn(BaseModel):
    note: str = Field(default="", max_length=300)


async def get_proposal(pid: str, user: dict) -> dict:
    p = await db.proposals.find_one({"id": pid}, {"_id": 0})
    if not p or (p["created_by"] != user["id"] and not is_admin(user)):
        raise HTTPException(404, "Proposta non trovata")
    return p


@api.post("/proposals", response_model=Proposal, status_code=201)
async def create_proposal(body: ProposalIn, user: dict = Depends(current_user)):
    body.code = body.code.strip().upper()
    original = None
    if body.kind == "edit":
        if not body.cabinet_id:
            raise HTTPException(400, "Indica il punto da correggere")
        cab = await get_cab_or_404(body.cabinet_id)
        original = {k: cab.get(k) for k in ("code", "type", "operator", "address", "city", "ring", "lat", "lng")}
    else:
        body.cabinet_id = None
        if await db.cabinets.find_one({"code": body.code}):
            raise HTTPException(409, "Esiste già un punto con questo codice: proponi una correzione")
    p = Proposal(**body.model_dump(), id=str(uuid.uuid4()), original=original, created_by=user["id"],
                 created_by_name=user["name"], created_at=now_iso())
    await db.proposals.insert_one(p.model_dump())
    return p


@api.post("/proposals/{pid}/photos", response_model=Proposal)
async def proposal_photo(pid: str, file: UploadFile = File(...), user: dict = Depends(current_user)):
    p = await get_proposal(pid, user)
    if p["created_by"] != user["id"] or p["status"] != "pending":
        raise HTTPException(400, "Puoi aggiungere foto solo alle tue proposte da convalidare")
    if len(p.get("photos", [])) >= 6:
        raise HTTPException(400, "Massimo 6 foto per proposta")
    ctype = file.content_type or "image/jpeg"
    if ctype not in ALLOWED_IMG:
        raise HTTPException(400, "Formato immagine non supportato")
    data = await file.read()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Immagine troppo grande (max 10MB)")
    path = f"{APP_NAME}/uploads/{user['id']}/prop-{uuid.uuid4()}.{ALLOWED_IMG[ctype]}"
    try:
        res = await run_in_threadpool(put_object, path, data, ctype)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("proposal upload failed: %s", exc)
        raise HTTPException(502, "Caricamento foto non riuscito")
    stored = res.get("path", path)
    await db.files.insert_one({"path": stored, "owner_id": user["id"], "proposal_id": pid, "content_type": ctype,
                               "original_name": file.filename, "created_at": now_iso()})
    await db.proposals.update_one({"id": pid}, {"$push": {"photos": stored}})
    return Proposal(**await get_proposal(pid, user))


@api.get("/proposals", response_model=List[Proposal])
async def list_proposals(status: Optional[Literal["pending", "approved", "rejected"]] = None, mine: bool = False,
                         user: dict = Depends(current_user)):
    flt: dict = {}
    if status:
        flt["status"] = status
    if mine or not is_admin(user):
        flt["created_by"] = user["id"]
    return [Proposal(**p) for p in await db.proposals.find(flt, {"_id": 0}).sort("created_at", DESCENDING).to_list(300)]


@api.get("/proposals/{pid}", response_model=Proposal)
async def read_proposal(pid: str, user: dict = Depends(current_user)):
    return Proposal(**await get_proposal(pid, user))


@api.post("/admin/proposals/{pid}/approve", response_model=Proposal)
async def approve_proposal(pid: str, body: ReviewIn, user: dict = Depends(admin_user)):
    await get_proposal(pid, user)
    # claim atomically so two concurrent approvals cannot create duplicates
    p = await db.proposals.find_one_and_update({"id": pid, "status": "pending"}, {"$set": {"status": "processing"}}, projection={"_id": 0})
    if not p:
        raise HTTPException(400, "Proposta già esaminata")
    try:
        return await apply_proposal(p, body, user)
    except Exception:
        await db.proposals.update_one({"id": pid, "status": "processing"}, {"$set": {"status": "pending"}})
        raise


async def apply_proposal(p: dict, body: ReviewIn, user: dict) -> "Proposal":
    pid = p["id"]
    t = now_iso()
    fields = {k: p[k] for k in ("code", "type", "operator", "address", "city", "ring", "lat", "lng")}
    note = f"[Proposta di {p['created_by_name']}] {p['notes']}".strip() if p.get("notes") else ""
    if p["kind"] == "new":
        if await db.cabinets.find_one({"code": p["code"]}):
            raise HTTPException(409, "Nel frattempo è stato creato un punto con questo codice")
        cab = Cabinet(**CabinetIn(**fields, notes=note[:1000], source="Proposta").model_dump(), id=str(uuid.uuid4()),
                      photos=p.get("photos", []), created_by=user["id"], created_by_name=f"{p['created_by_name']} (validato da {user['name']})",
                      created_at=t, updated_at=t)
        await db.cabinets.insert_one(cab.model_dump())
        cid = cab.id
    else:
        cab = await db.cabinets.find_one({"id": p["cabinet_id"]}, {"_id": 0})
        if not cab:
            raise HTTPException(404, "Il punto da correggere non esiste più")
        other = await db.cabinets.find_one({"code": p["code"], "id": {"$ne": cab["id"]}})
        if other:
            raise HTTPException(409, "Il nuovo codice è già usato da un altro punto")
        upd = {**fields, "updated_at": t}
        if note:
            upd["notes"] = "\n".join(x for x in [cab.get("notes", ""), note] if x)[-1000:]
        await db.cabinets.update_one({"id": cab["id"]}, {"$set": upd, "$push": {"photos": {"$each": p.get("photos", [])}}})
        cid = cab["id"]
    await db.files.update_many({"proposal_id": pid}, {"$set": {"cabinet_id": cid}})
    await db.proposals.update_one({"id": pid}, {"$set": {"status": "approved", "cabinet_id": cid, "reviewed_by_name": user["name"],
                                                         "reviewed_at": t, "review_note": body.note}})
    return Proposal(**await get_proposal(pid, user))


@api.post("/admin/proposals/{pid}/reject", response_model=Proposal)
async def reject_proposal(pid: str, body: ReviewIn, user: dict = Depends(admin_user)):
    p = await get_proposal(pid, user)
    if p["status"] != "pending":
        raise HTTPException(400, "Proposta già esaminata")
    await db.proposals.update_one({"id": pid}, {"$set": {"status": "rejected", "reviewed_by_name": user["name"],
                                                         "reviewed_at": now_iso(), "review_note": body.note}})
    return Proposal(**await get_proposal(pid, user))

# ---------------- Bulk import (admin) ----------------
class ImportConfig(BaseModel):
    mapping: dict
    defaults: dict = {}
    groups: Optional[List[str]] = None


MAX_IMPORT_BYTES = 80 * 1024 * 1024


@api.get("/import/template")
async def import_template():
    return Response(content=imp.TEMPLATE_CSV.encode("utf-8-sig"), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=modello_import_cogepapp.csv"})


@api.post("/import/upload")
async def import_upload(file: UploadFile = File(...), user: dict = Depends(admin_user)):
    name = (file.filename or "").lower()
    if not name.endswith((".csv", ".txt", ".xlsx", ".xlsm", ".xls")):
        raise HTTPException(400, "Formato non supportato: usa CSV, XLSX o XLS")
    data = await file.read()
    if len(data) > MAX_IMPORT_BYTES:
        raise HTTPException(413, "File troppo grande (max 80MB): dividilo per regione")
    try:
        header, rows = await run_in_threadpool(imp.parse_file, file.filename or "", data)
    except Exception as exc:
        logger.error("parse failed: %s", exc)
        raise HTTPException(400, "Impossibile leggere il file. Controlla che sia un CSV o Excel valido.")
    if not header or not rows:
        raise HTTPException(400, "Il file non contiene righe da importare")
    job = await imp.store_job(db, user, file.filename or "file", header, rows)
    job.pop("_id", None)
    return {**job, "fields": imp.FIELDS}


async def get_job(job_id: str, user: dict) -> dict:
    job = await db.import_jobs.find_one({"id": job_id, "user_id": user["id"]}, {"_id": 0})
    if not job:
        raise HTTPException(404, "Import non trovato o scaduto")
    return job


def clean_mapping(m: dict, ncols: int) -> dict:
    out = {}
    for f in imp.FIELDS:
        v = m.get(f)
        out[f] = v if isinstance(v, int) and 0 <= v < ncols else None
    return out


def clean_defaults(d: dict) -> dict:
    out = {}
    if d.get("type") in ("ROE", "PFP", "PFS", "MUFFOLA", "PTE", "ARMADIO", "CRO", "CNO", "POP", "PCN"):
        out["type"] = d["type"]
    if d.get("operator") in ("Open Fiber", "FiberCop", "Non indicato"):
        out["operator"] = d["operator"]
    if d.get("status") in ("attivo", "in_lavorazione", "guasto", "pianificato"):
        out["status"] = d["status"]
    return out


@api.post("/import/{job_id}/validate")
async def import_validate(job_id: str, body: ImportConfig, user: dict = Depends(admin_user)):
    job = await get_job(job_id, user)
    if job["status"] == "running":
        raise HTTPException(409, "Import in corso")
    mapping = clean_mapping(body.mapping, len(job["columns"]))
    if mapping["code"] is None:
        raise HTTPException(400, "Abbina la colonna del codice")
    if (mapping["lat"] is None or mapping["lng"] is None) and mapping["coords"] is None:
        raise HTTPException(400, "Abbina latitudine e longitudine (o una colonna coordinate)")
    summary = await imp.validate(db, job_id, mapping, clean_defaults(body.defaults))
    summary["imported_groups"] = job.get("imported_groups", [])
    return summary


@api.post("/import/{job_id}/commit")
async def import_commit(job_id: str, body: ImportConfig, user: dict = Depends(admin_user)):
    job = await get_job(job_id, user)
    if job["status"] == "running":
        raise HTTPException(409, "Import già in corso")
    mapping = clean_mapping(body.mapping, len(job["columns"]))
    if mapping["code"] is None:
        raise HTTPException(400, "Abbina la colonna del codice")
    if body.groups is not None and len(body.groups) == 0:
        raise HTTPException(400, "Seleziona almeno un blocco da importare")
    claimed = await db.import_jobs.find_one_and_update({"id": job_id, "status": {"$ne": "running"}},
                                                       {"$set": {"status": "running", "progress": 0, "result": None}})
    if not claimed:
        raise HTTPException(409, "Import già in corso")
    task = asyncio.create_task(imp.commit(db, job_id, user, mapping, clean_defaults(body.defaults), body.groups or None))
    app.state.import_tasks = getattr(app.state, "import_tasks", set())
    app.state.import_tasks.add(task)
    task.add_done_callback(app.state.import_tasks.discard)
    return {"status": "running"}


@api.get("/import/{job_id}")
async def import_status(job_id: str, user: dict = Depends(admin_user)):
    job = await get_job(job_id, user)
    return {k: job.get(k) for k in ("id", "filename", "status", "progress", "result", "total_rows", "imported_groups", "error")}


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ---------------- Seed ----------------
DEMO_EMAIL = "demo@cogepapp.it"
DEMO_PASSWORD = "Demo1234!"

DEMO_CABINETS = [
    ("PFP-MI-0142", "PFP", "Open Fiber", "attivo", "Via Padova 45", "Milano", 45.4972, 9.2263, 288, 24),
    ("ROE-MI-0871", "ROE", "Open Fiber", "attivo", "Viale Monza 120", "Milano", 45.5045, 9.2236, 48, 4),
    ("ARM-MI-3315", "ARMADIO", "FiberCop", "in_lavorazione", "Corso Buenos Aires 33", "Milano", 45.4780, 9.2096, 576, 48),
    ("MUF-MI-0098", "MUFFOLA", "FiberCop", "attivo", "Via Leoncavallo 12", "Milano", 45.4925, 9.2210, 144, 12),
    ("PTE-MI-5520", "PTE", "FiberCop", "guasto", "Via Porpora 88", "Milano", 45.4890, 9.2240, 12, 1),
    ("PFS-RM-0210", "PFS", "Open Fiber", "attivo", "Via Tuscolana 210", "Roma", 41.8790, 12.5230, 192, 16),
    ("ROE-RM-1044", "ROE", "Open Fiber", "pianificato", "Via Appia Nuova 400", "Roma", 41.8655, 12.5290, 24, 2),
    ("ARM-RM-7781", "ARMADIO", "FiberCop", "attivo", "Via Prenestina 150", "Roma", 41.8930, 12.5420, 576, 48),
]


async def seed():
    demo = await db.users.find_one({"email": DEMO_EMAIL})
    if not demo:
        demo = {"id": str(uuid.uuid4()), "name": "Tecnico Demo", "email": DEMO_EMAIL, "company": "Cogepapp",
                "password_hash": await run_in_threadpool(hash_password, DEMO_PASSWORD), "created_at": now_iso()}
        await db.users.insert_one(demo)
    if await db.cabinets.count_documents({}) > 0:
        return
    t = now_iso()
    for i, (code, typ, op, st, addr, city, lat, lng, fibers, tubes) in enumerate(DEMO_CABINETS):
        splices = [Splice(in_tube=1, in_fiber=f, out_tube=1 + (i % 2), out_fiber=f, loss_db=round(0.02 + 0.01 * (f % 4), 2)).model_dump()
                   for f in range(1, 9)]
        cab = Cabinet(code=code, type=typ, operator=op, status=st, address=addr, city=city, lat=lat, lng=lng,
                      region="Lombardia" if city == "Milano" else "Lazio", ring=f"Anello {city[:2].upper()}-01",
                      fiber_count=fibers, tubes=tubes, cable_in=f"Cavo {fibers}F primario", cable_out=f"Cavo {max(fibers // 2, 12)}F distribuzione",
                      access_notes="Chiave triangolare 10mm. Accesso dal marciapiede lato civici pari.",
                      notes="Dati demo di esempio — modificabili.", id=str(uuid.uuid4()), splices=splices,
                      created_by=demo["id"], created_by_name=demo["name"], created_at=t, updated_at=t)
        await db.cabinets.insert_one(cab.model_dump())
        it = Intervention(cabinet_id=cab.id, kind="giunzione", description=f"Giunzione 8 fibre tubetto 1 su {code}",
                          fibers_spliced=8, measured_loss_db=0.35, wavelength_nm=1310,
                          date=(datetime.now(timezone.utc) - timedelta(days=i + 1)).isoformat(), id=str(uuid.uuid4()),
                          cabinet_code=code, cabinet_type=typ, user_id=demo["id"], user_name=demo["name"], created_at=t)
        await db.interventions.insert_one(it.model_dump())


@app.on_event("startup")
async def startup():
    # imports interrupted by a restart can never finish: release them so they can be retried
    await db.import_jobs.update_many({"status": "running"}, {"$set": {"status": "failed", "error": "Import interrotto dal riavvio del server: riprova"}})
    app.state.index_task = asyncio.create_task(ensure_indexes())
    await db.users.update_one({"email": OWNER_ADMIN_EMAIL}, {"$set": {"role": "admin", "status": "approved"}})
    try:
        await seed()
    except Exception as exc:
        logger.error("seed failed: %s", exc)
    try:
        await run_in_threadpool(init_storage)
    except Exception as exc:
        logger.error("storage init failed: %s", exc)


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
