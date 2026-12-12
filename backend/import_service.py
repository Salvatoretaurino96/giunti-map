"""Bulk import of network points (armadi, PTE, PFS, ROE, PFP, muffole) from CSV / Excel."""
import asyncio
import csv
import io
import logging
import re
import unicodedata
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from pymongo import UpdateOne

logger = logging.getLogger(__name__)

FIELDS = ["code", "type", "operator", "status", "address", "city", "region", "ring", "lat", "lng", "coords",
          "fiber_count", "tubes", "notes"]

SYNONYMS: Dict[str, List[str]] = {
    "code": ["codice", "code", "cod", "sigla", "id", "nome", "codicepfs", "codicepunto", "codiceroe", "codicearmadio", "identificativo", "name"],
    "type": ["tipo", "type", "tipologia", "categoria", "tipopunto", "elemento"],
    "operator": ["operatore", "gestore", "rete", "operator", "owner", "proprietario"],
    "status": ["stato", "status"],
    "address": ["indirizzo", "via", "address", "ubicazione", "indirizzocompleto", "strada"],
    "city": ["comune", "citta", "city", "localita", "municipio", "paese"],
    "region": ["regione", "region", "area", "provincia", "prov", "zona", "lotto"],
    "ring": ["anello", "ring", "dorsale", "pop", "cluster"],
    "lat": ["lat", "latitudine", "latitude", "y", "coordy", "gpslat"],
    "lng": ["lon", "lng", "long", "longitudine", "longitude", "x", "coordx", "gpslon", "gpslng"],
    "coords": ["coordinate", "coordinates", "coord", "posizione", "gps", "latlng", "latlon", "position"],
    "fiber_count": ["fibre", "nfibre", "numfibre", "potenzialita", "capacita", "fibers", "fo"],
    "tubes": ["tubetti", "ntubetti", "tubes"],
    "notes": ["note", "notes", "descrizione", "commenti", "annotazioni"],
}

TYPE_RULES = [("MUFFOLA", ["MUFFOLA", "GIUNTO", "MUF", "SPLICE", "CLOSURE"]), ("ROE", ["ROE"]), ("PFP", ["PFP"]),
              ("CRO", ["CRO"]), ("CNO", ["CNO"]), ("PCN", ["PCN"]), ("POP", ["POP"]), ("PFS", ["PFS", "PD"]), ("PTE", ["PTE"]), ("ARMADIO", ["ARMADIO", "ARM", "CABINET", "CENTRALE"])]
STATUS_RULES = [("in_lavorazione", ["LAVOR", "CANTIER", "COSTRU"]), ("guasto", ["GUAST", "FAULT", "KO"]),
                ("pianificato", ["PIANIF", "PROGET", "PLAN"]), ("attivo", ["ATTIV", "OK", "ESERCIZ", "ACTIVE"])]

ITALY = (35.2, 47.2, 6.5, 18.6)  # lat min/max, lng min/max
MAX_ERRORS = 300
BATCH = 1000


def norm_header(h: str) -> str:
    h = unicodedata.normalize("NFKD", str(h or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]", "", h)


def suggest_mapping(columns: List[str]) -> Dict[str, Optional[int]]:
    normed = [norm_header(c) for c in columns]
    out: Dict[str, Optional[int]] = {}
    used: set = set()
    for field in FIELDS:
        idx = None
        for syn in SYNONYMS[field]:
            for i, n in enumerate(normed):
                if i not in used and n == syn:
                    idx = i
                    break
            if idx is not None:
                break
        if idx is None:  # prefix match (e.g. "latitudine_wgs84")
            for syn in SYNONYMS[field]:
                if len(syn) < 3:
                    continue
                for i, n in enumerate(normed):
                    if i not in used and n.startswith(syn):
                        idx = i
                        break
                if idx is not None:
                    break
        if idx is not None:
            used.add(idx)
        out[field] = idx
    return out


def _cell(v: Any) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer() and abs(v) > 1000:
        return str(int(v))
    return str(v).strip()


def parse_file(filename: str, data: bytes) -> tuple[List[str], List[List[str]]]:
    name = (filename or "").lower()
    if name.endswith((".xlsx", ".xlsm")):
        from openpyxl import load_workbook
        wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        ws = wb.worksheets[0]
        rows_iter = ws.iter_rows(values_only=True)
        header = [_cell(c) for c in next(rows_iter, [])]
        rows = [[_cell(c) for c in r] for r in rows_iter if r and any(c not in (None, "") for c in r)]
        wb.close()
    elif name.endswith(".xls"):
        import xlrd
        book = xlrd.open_workbook(file_contents=data)
        sh = book.sheet_by_index(0)
        header = [_cell(c) for c in sh.row_values(0)] if sh.nrows else []
        rows = [[_cell(c) for c in sh.row_values(i)] for i in range(1, sh.nrows)]
        rows = [r for r in rows if any(r)]
    else:
        text = None
        for enc in ("utf-8-sig", "cp1252", "latin-1"):
            try:
                text = data.decode(enc)
                break
            except UnicodeDecodeError:
                continue
        sample = text[:20000]
        try:
            delim = csv.Sniffer().sniff(sample, delimiters=";,\t|").delimiter
        except csv.Error:
            delim = ";" if sample.count(";") > sample.count(",") else ","
        reader = csv.reader(io.StringIO(text), delimiter=delim)
        header = [_cell(c) for c in next(reader, [])]
        rows = [[_cell(c) for c in r] for r in reader if any(x.strip() for x in r)]
    header = [h or f"Colonna {i + 1}" for i, h in enumerate(header)]
    width = len(header)
    rows = [(r + [""] * width)[:width] for r in rows]
    return header, rows


def parse_num(s: str) -> Optional[float]:
    s = (s or "").strip().replace(" ", "")
    if not s:
        return None
    if s.count(",") == 1 and s.count(".") == 0:
        s = s.replace(",", ".")
    elif s.count(",") >= 1 and s.count(".") == 1 and s.index(",") < s.index("."):
        s = s.replace(",", "")
    try:
        return float(s)
    except ValueError:
        return None


def parse_coords(s: str) -> tuple[Optional[float], Optional[float]]:
    nums = re.findall(r"-?\d+(?:[.,]\d+)?", s or "")
    if len(nums) >= 2:
        a, b = parse_num(nums[0]), parse_num(nums[1])
        return a, b
    return None, None


def match_rule(value: str, rules) -> Optional[str]:
    v = (value or "").upper()
    if not v:
        return None
    for key, keys in rules:
        if any(k in v for k in keys):
            return key
    return None


def norm_operator(v: str) -> Optional[str]:
    u = (v or "").upper().replace(" ", "")
    if not u:
        return None
    if "OPEN" in u or u in ("OF",):
        return "Open Fiber"
    if "FIBERCOP" in u or "TIM" in u or "TELECOM" in u or u == "FC":
        return "FiberCop"
    return None


def normalize_row(row: List[str], mapping: Dict[str, Optional[int]], defaults: Dict[str, str]) -> tuple[Optional[dict], List[str]]:
    def get(f: str) -> str:
        i = mapping.get(f)
        return row[i].strip() if i is not None and 0 <= i < len(row) else ""

    errs: List[str] = []
    code = get("code").upper()
    if not code:
        errs.append("codice mancante")
    raw_type = get("type")
    typ = match_rule(raw_type, TYPE_RULES) or match_rule(code, TYPE_RULES) if (raw_type or code) else None
    if not typ:
        typ = defaults.get("type") or None
    if not typ:
        errs.append(f"tipo non riconosciuto «{raw_type}»" if raw_type else "tipo mancante")
    raw_op = get("operator")
    op = norm_operator(raw_op) or defaults.get("operator") or None
    if not op:
        errs.append(f"operatore non riconosciuto «{raw_op}»" if raw_op else "operatore mancante")
    status = match_rule(get("status"), STATUS_RULES) or defaults.get("status") or "attivo"

    lat = parse_num(get("lat"))
    lng = parse_num(get("lng"))
    if (lat is None or lng is None) and get("coords"):
        lat, lng = parse_coords(get("coords"))
    if lat is None or lng is None:
        errs.append("coordinate mancanti o non valide")
    else:
        # swapped lat/lng is a very common mistake in Italian exports
        if not (ITALY[0] <= lat <= ITALY[1]) and (ITALY[0] <= lng <= ITALY[1]) and (ITALY[2] <= lat <= ITALY[3]):
            lat, lng = lng, lat
        if not (ITALY[0] <= lat <= ITALY[1] and ITALY[2] <= lng <= ITALY[3]):
            errs.append(f"coordinate fuori dall'Italia ({lat}, {lng})")

    def to_int(f: str, hi: int) -> int:
        n = parse_num(get(f))
        return max(0, min(hi, int(n))) if n is not None else 0

    if errs:
        return None, errs
    city = get("city")
    region = get("region") or city or "Senza regione"
    return {
        "code": code[:40], "type": typ, "operator": op, "status": status,
        "address": (get("address") or city or "—")[:200], "city": city[:80], "region": region[:80], "ring": get("ring")[:60],
        "lat": round(lat, 7), "lng": round(lng, 7),
        "fiber_count": to_int("fiber_count", 1728), "tubes": to_int("tubes", 144), "notes": get("notes")[:1000],
    }, []


def group_key(row: List[str], mapping: Dict[str, Optional[int]]) -> str:
    for f in ("region", "city"):
        i = mapping.get(f)
        if i is not None and i < len(row) and row[i].strip():
            return row[i].strip()[:80]
    return "Senza regione"


async def store_job(db, user: dict, filename: str, header: List[str], rows: List[List[str]]) -> dict:
    job_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    for start in range(0, len(rows), 5000):
        chunk = rows[start:start + 5000]
        await db.import_rows.insert_many([{"job_id": job_id, "i": start + k, "r": r, "created_at": now} for k, r in enumerate(chunk)])
    job = {"id": job_id, "user_id": user["id"], "filename": filename, "columns": header, "total_rows": len(rows),
           "status": "uploaded", "progress": 0, "created_at": now.isoformat(), "result": None}
    await db.import_jobs.insert_one(dict(job))
    job["sample"] = rows[:15]
    job["suggested_mapping"] = suggest_mapping(header)
    return job


async def iter_rows(db, job_id: str):
    cursor = db.import_rows.find({"job_id": job_id}, {"_id": 0, "i": 1, "r": 1}).sort("i", 1).batch_size(5000)
    async for d in cursor:
        yield d["i"], d["r"]


async def validate(db, job_id: str, mapping: Dict[str, Optional[int]], defaults: Dict[str, str]) -> dict:
    total = valid = 0
    errors: List[dict] = []
    error_count = 0
    groups: Dict[str, Dict[str, int]] = {}
    types: Dict[str, int] = {}
    preview: List[dict] = []
    codes: List[str] = []
    seen: Dict[str, int] = {}
    dup_in_file = 0
    async for i, row in iter_rows(db, job_id):
        total += 1
        g = group_key(row, mapping)
        grp = groups.setdefault(g, {"rows": 0, "valid": 0, "errors": 0})
        grp["rows"] += 1
        doc, errs = normalize_row(row, mapping, defaults)
        if errs:
            error_count += 1
            grp["errors"] += 1
            if len(errors) < MAX_ERRORS:
                errors.append({"row": i + 2, "group": g, "errors": errs})
            continue
        if doc["code"] in seen:
            dup_in_file += 1
        seen[doc["code"]] = i
        valid += 1
        grp["valid"] += 1
        types[doc["type"]] = types.get(doc["type"], 0) + 1
        codes.append(doc["code"])
        if len(preview) < 20:
            preview.append({"row": i + 2, **doc})
    existing = 0
    uniq = list(set(codes))
    for s in range(0, len(uniq), 5000):
        existing += await db.cabinets.count_documents({"code": {"$in": uniq[s:s + 5000]}})
    await db.import_jobs.update_one({"id": job_id}, {"$set": {"mapping": mapping, "defaults": defaults, "status": "validated"}})
    return {
        "total_rows": total, "valid": valid, "error_count": error_count, "errors": errors,
        "errors_truncated": error_count > len(errors), "new": len(uniq) - existing, "updates": existing,
        "duplicates_in_file": dup_in_file, "types": types,
        "groups": [{"name": k, **v} for k, v in sorted(groups.items(), key=lambda kv: -kv[1]["rows"])],
        "preview": preview,
    }


async def commit(db, job_id: str, user: dict, mapping, defaults, groups: Optional[List[str]]):
    gset = set(groups) if groups else None
    inserted = updated = skipped = errors = processed = 0
    total = await db.import_rows.count_documents({"job_id": job_id})
    ops: List[UpdateOne] = []
    now = datetime.now(timezone.utc).isoformat()

    async def flush():
        nonlocal inserted, updated, ops
        if not ops:
            return
        res = await db.cabinets.bulk_write(ops, ordered=False)
        inserted += res.upserted_count
        updated += res.matched_count
        ops = []

    try:
        await db.import_jobs.update_one({"id": job_id}, {"$set": {"status": "running", "progress": 0}})
        async for _i, row in iter_rows(db, job_id):
            processed += 1
            if gset is not None and group_key(row, mapping) not in gset:
                skipped += 1
                continue
            doc, errs = normalize_row(row, mapping, defaults)
            if errs:
                errors += 1
                continue
            ops.append(UpdateOne(
                {"code": doc["code"]},
                {"$set": {**doc, "updated_at": now},
                 "$setOnInsert": {"id": str(uuid.uuid4()), "photos": [], "splices": [], "cable_in": "", "cable_out": "",
                                  "access_notes": "", "created_by": user["id"], "created_by_name": user["name"], "created_at": now}},
                upsert=True))
            if len(ops) >= BATCH:
                await flush()
                await db.import_jobs.update_one({"id": job_id}, {"$set": {"progress": round(processed / max(total, 1) * 100)}})
                await asyncio.sleep(0)
        await flush()
        result = {"inserted": inserted, "updated": updated, "errors": errors, "skipped_other_groups": skipped,
                  "groups": groups or []}
        done_groups = list(gset) if gset else ["__all__"]
        await db.import_jobs.update_one({"id": job_id}, {"$set": {"status": "done", "progress": 100, "result": result},
                                                          "$addToSet": {"imported_groups": {"$each": done_groups}}})
    except Exception as exc:
        logger.exception("import commit failed")
        await db.import_jobs.update_one({"id": job_id}, {"$set": {"status": "failed", "error": str(exc)[:300],
                                                          "result": {"inserted": inserted, "updated": updated, "errors": errors}}})


TEMPLATE_CSV = ("codice;tipo;operatore;stato;indirizzo;comune;regione;anello;latitudine;longitudine;fibre;tubetti;note\n"
                "PFS-NA-0001;PFS;Open Fiber;attivo;Via Toledo 100;Napoli;Campania;Anello 05;40.8430;14.2490;96;8;Esempio\n"
                "PTE-NA-0002;PTE;FiberCop;attivo;Via Chiaia 12;Napoli;Campania;Anello 05;40.8360;14.2440;12;1;\n")
