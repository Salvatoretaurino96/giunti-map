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
from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Query, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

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
        IndexModel([("code", ASCENDING)], name="code"),
        IndexModel([("type", ASCENDING)], name="type"),
        IndexModel([("created_at", DESCENDING)], name="created_desc"),
    ],
    "interventions": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("cabinet_id", ASCENDING)], name="cabinet_id"),
        IndexModel([("date", DESCENDING)], name="date_desc"),
    ],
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
    return PublicUser(id=u["id"], name=u.get("name", ""), email=u["email"], company=u.get("company", ""))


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


async def current_user(cred: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> dict:
    if cred is None or cred.scheme.lower() != "bearer":
        raise HTTPException(401, "Autenticazione richiesta")
    return await user_from_token(cred.credentials)


# ---------------- Models ----------------
CabinetType = Literal["ROE", "PFP", "PFS", "MUFFOLA", "PTE", "ARMADIO"]
Operator = Literal["Open Fiber", "FiberCop"]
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
    u = {"id": str(uuid.uuid4()), "name": body.name.strip(), "email": email, "company": (body.company or "").strip(),
         "password_hash": await run_in_threadpool(hash_password, body.password), "created_at": now_iso()}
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
async def me(user: dict = Depends(current_user)):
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
                        user: dict = Depends(current_user)):
    flt: dict = {}
    if type:
        flt["type"] = type
    if operator:
        flt["operator"] = operator
    if q:
        import re
        rx = {"$regex": re.escape(q), "$options": "i"}
        flt["$or"] = [{"code": rx}, {"address": rx}, {"city": rx}]
    docs = await db.cabinets.find(flt, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return [Cabinet(**d) for d in docs]


async def get_cab_or_404(cid: str) -> dict:
    d = await db.cabinets.find_one({"id": cid}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Armadio non trovato")
    return d


@api.get("/cabinets/{cid}", response_model=Cabinet)
async def get_cabinet(cid: str, user: dict = Depends(current_user)):
    return Cabinet(**await get_cab_or_404(cid))


@api.post("/cabinets", response_model=Cabinet, status_code=201)
async def create_cabinet(body: CabinetIn, user: dict = Depends(current_user)):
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
    await user_from_token(tok)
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
    app.state.index_task = asyncio.create_task(ensure_indexes())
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
