"""Import of the FiberCop CRO/CNO list (xlsx).

Usage: python scripts/import_fibercop_cro_cno.py /path/elenco_cro_cno.xlsx <admin_email>
- alphanumeric ID_ELEMENTO (e.g. AGRIITA005S) -> type CRO, code = ID
- numeric ID_ELEMENTO (street-cabinet number) -> type CNO, code = <CODICE_ACL>/<numero>
- coordinates are integers in micro-degrees; existing codes are updated, photos/splices kept
"""
import os
import sys
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import openpyxl
from dotenv import load_dotenv
from pymongo import MongoClient, UpdateOne

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).parent))
load_dotenv(ROOT / ".env")
from import_backup_pfs import PROV  # noqa: E402

REGION_BY_NAME = {name.upper(): (name, reg) for name, reg in PROV.values()}
REGION_BY_NAME.update({"REGGIO DI CALABRIA": ("Reggio Calabria", "Calabria"), "REGGIO NELL'EMILIA": ("Reggio Emilia", "Emilia-Romagna"),
                       "FORLI'-CESENA": ("Forlì-Cesena", "Emilia-Romagna"), "BOLZANO/BOZEN": ("Bolzano", "Trentino-Alto Adige"),
                       "MONZA E DELLA BRIANZA": ("Monza e Brianza", "Lombardia"), "PESARO E URBINO": ("Pesaro e Urbino", "Marche"),
                       "VALLE D'AOSTA/VALLÉE D'AOSTE": ("Aosta", "Valle d'Aosta"), "AOSTA": ("Aosta", "Valle d'Aosta"),
                       "SUD SARDEGNA": ("Sud Sardegna", "Sardegna"), "MASSA CARRARA": ("Massa-Carrara", "Toscana"), "VERBANO CUSIO OSSOLA": ("Verbano-Cusio-Ossola", "Piemonte")})
ITALY = (35.2, 47.2, 6.5, 18.6)
STATUS = {"DISPONIBILE": "attivo", "PROGRAMMATO": "pianificato"}


def fmt_date(v) -> str:
    s = str(v or "")
    return f"{s[6:8]}/{s[4:6]}/{s[:4]}" if len(s) == 8 and s.isdigit() else ""


def coord(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f / 1e6 if abs(f) > 1000 else f


def main(path: str, admin_email: str):
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    admin = db.users.find_one({"email": admin_email.lower()})
    if not admin:
        sys.exit(f"admin {admin_email} non trovato")
    ws = openpyxl.load_workbook(path, read_only=True).active
    it = ws.iter_rows(values_only=True)
    head = [str(h or "").strip().upper() for h in next(it)]
    ix = {h: i for i, h in enumerate(head)}
    now = datetime.now(timezone.utc).isoformat()
    seen, ops, skipped, types, unknown_prov = set(), [], Counter(), Counter(), Counter()
    total = 0
    for r in it:
        if not any(v not in (None, "") for v in r):
            continue
        total += 1
        g = lambda k: r[ix[k]] if k in ix and ix[k] < len(r) else None  # noqa: E731
        raw_id = g("ID_ELEMENTO")
        sid = str(raw_id).strip() if raw_id is not None else ""
        if sid.endswith(".0"):
            sid = sid[:-2]
        if not sid or sid == "0":
            skipped["codice mancante o 0"] += 1
            continue
        acl = str(g("CODICE_ACL") or "").strip()
        if sid.isdigit():
            if not acl:
                skipped["CNO senza codice ACL"] += 1
                continue
            typ, code = "CNO", f"{acl}/{sid}".upper()
        else:
            typ, code = "CRO", sid.upper()
        lat, lng = coord(g("LATITUDINE")), coord(g("LONGITUDINE"))
        if lat is None or lng is None or not (ITALY[0] <= lat <= ITALY[1] and ITALY[2] <= lng <= ITALY[3]):
            skipped["coordinate mancanti o fuori Italia"] += 1
            continue
        if code in seen:
            skipped["codice duplicato nel file"] += 1
            continue
        seen.add(code)
        types[typ] += 1
        prov_raw = str(g("PROVINCIA") or "").strip().upper()
        prov, region = REGION_BY_NAME.get(prov_raw, (prov_raw.title(), ""))
        if prov_raw and prov_raw not in REGION_BY_NAME:
            unknown_prov[prov_raw] += 1
        city = str(g("COMUNE") or "").strip().title()
        addr = str(g("INDIRIZZO") or "").strip().title() or (f"{city} (indirizzo non indicato)" if city else "Indirizzo non indicato")
        centrale = str(g("CENTRALE_TX_DI_RIF") or "").strip()
        notes = " · ".join(x for x in [f"Centrale {centrale}" if centrale else "", f"ACL {acl}" if acl else "",
                                        f"Pubblicazione {fmt_date(g('DATA_PUBBLICAZIONE'))}" if fmt_date(g("DATA_PUBBLICAZIONE")) else "",
                                        f"Disponibilità {fmt_date(g('DATA_DISPONIBILITA'))}" if fmt_date(g("DATA_DISPONIBILITA")) else "",
                                        f"Stato FiberCop {g('STATO')}" if g("STATO") else ""] if x)
        data = {"code": code, "type": typ, "operator": "FiberCop", "status": STATUS.get(str(g("STATO") or "").upper(), "attivo"),
                "address": addr[:200], "city": city[:80], "region": region, "province": prov[:80], "lat": round(lat, 6), "lng": round(lng, 6),
                "updated_at": now}
        ops.append(UpdateOne({"code": code}, {"$set": data, "$setOnInsert": {
            "id": str(uuid.uuid4()), "ring": "", "source": "", "fiber_count": 0, "tubes": 0, "cable_in": "", "cable_out": "",
            "access_notes": "", "notes": notes[:1000], "photos": [], "splices": [], "created_by": admin["id"],
            "created_by_name": "Import FiberCop", "created_at": now}}, upsert=True))
    inserted = updated = 0
    for i in range(0, len(ops), 2000):
        res = db.cabinets.bulk_write(ops[i:i + 2000], ordered=False)
        inserted += res.upserted_count
        updated += res.matched_count
    print({"righe_nel_file": total, "importati": len(ops), "nuovi": inserted, "aggiornati": updated, "per_tipo": dict(types),
           "scartati": sum(skipped.values()), "motivi_scarto": dict(skipped), "province_senza_regione": dict(unknown_prov.most_common(10))})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
