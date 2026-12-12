"""Import of the Open Fiber POP / PCN list (xls).

Usage: python scripts/import_openfiber_pop.py /path/POP.PCN.xls <admin_email>
- code = column "Nome" (e.g. CSEYB); type PCN when "Nome Esterno" starts with PCN, otherwise POP
- comune / provincia derived from "Nome Esterno" (e.g. POP_CS_03_ACRI -> Acri, Cosenza)
- existing codes are updated, photos/splices kept
"""
import os
import re
import sys
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import xlrd
from dotenv import load_dotenv
from pymongo import MongoClient, UpdateOne

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).parent))
load_dotenv(ROOT / ".env")
from import_backup_pfs import PROV  # noqa: E402

ITALY = (35.2, 47.2, 6.5, 18.6)
STATUS = {"REALIZZATO": "attivo", "AS BUILT": "attivo", "PROGETTATO": "pianificato", "SOSPESO": "pianificato"}


def place(ext: str):
    parts = [p for p in re.split(r"[_\s]+", ext.strip()) if p]
    if parts and parts[0].upper() in ("POP", "PCN", "CAB"):
        parts = parts[1:]
    sigla = parts[0].upper() if parts else ""
    prov, region = PROV.get(sigla, ("", ""))
    rest = parts[1:]
    while rest and re.fullmatch(r"\d+[A-Z]?", rest[0].upper()):
        rest = rest[1:]
    return " ".join(rest).title(), prov, region


def main(path: str, admin_email: str):
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    admin = db.users.find_one({"email": admin_email.lower()})
    if not admin:
        sys.exit(f"admin {admin_email} non trovato")
    sh = xlrd.open_workbook(path).sheet_by_index(0)
    head = [str(h).strip() for h in sh.row_values(0)]
    now = datetime.now(timezone.utc).isoformat()
    seen, ops, skipped, types = set(), [], Counter(), Counter()
    total = 0
    for i in range(1, sh.nrows):
        r = dict(zip(head, sh.row_values(i)))
        if not any(str(v).strip() for v in r.values()):
            continue
        total += 1
        code = str(r.get("Nome", "")).strip().upper()
        if not code:
            skipped["codice mancante"] += 1
            continue
        try:
            lat, lng = float(r.get("Latitudine")), float(r.get("Longitudine"))
        except (TypeError, ValueError):
            skipped["coordinate mancanti"] += 1
            continue
        if not (ITALY[0] <= lat <= ITALY[1] and ITALY[2] <= lng <= ITALY[3]):
            skipped["coordinate fuori Italia"] += 1
            continue
        if code in seen:
            skipped["codice duplicato nel file"] += 1
            continue
        seen.add(code)
        ext = str(r.get("Nome Esterno", "")).strip()
        typ = "PCN" if ext.upper().startswith("PCN") else "POP"
        types[typ] += 1
        city, prov, region = place(ext or code)
        street = " ".join(x for x in [str(r.get("Indirizzo", "")).strip().title(), str(r.get("Civico", "")).strip()] if x)
        addr = street or (f"{city} (indirizzo non indicato)" if city else "Indirizzo non indicato")
        stato = str(r.get("Construction Status", "")).strip()
        notes = " · ".join(x for x in [ext, f"Tipo {r.get('Type')}" if r.get("Type") else "", f"Armadio {r.get('Tipologia')}" if r.get("Tipologia") else "",
                                        f"Classe {r.get('Classe')}" if r.get("Classe") else "", f"Stato Open Fiber {stato}" if stato else ""] if x)
        data = {"code": code, "type": typ, "operator": "Open Fiber", "status": STATUS.get(stato.upper(), "attivo"),
                "address": addr[:200], "city": city[:80], "region": region, "province": prov, "lat": round(lat, 6), "lng": round(lng, 6),
                "updated_at": now}
        ops.append(UpdateOne({"code": code}, {"$set": data, "$setOnInsert": {
            "id": str(uuid.uuid4()), "ring": "", "source": "", "fiber_count": 0, "tubes": 0, "cable_in": "", "cable_out": "",
            "access_notes": "", "notes": notes[:1000], "photos": [], "splices": [], "created_by": admin["id"],
            "created_by_name": "Import Open Fiber", "created_at": now}}, upsert=True))
    inserted = updated = 0
    for i in range(0, len(ops), 2000):
        res = db.cabinets.bulk_write(ops[i:i + 2000], ordered=False)
        inserted += res.upserted_count
        updated += res.matched_count
    print({"righe_nel_file": total, "importati": len(ops), "nuovi": inserted, "aggiornati": updated, "per_tipo": dict(types),
           "scartati": sum(skipped.values()), "motivi_scarto": dict(skipped)})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
