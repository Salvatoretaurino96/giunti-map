"""One-off import of the Fiber Tools backup (authorized internal use).

Usage: python scripts/import_fibertools.py /path/backup.json <admin_email>
- posizioni -> cabinets (type PFS, Fonte: Fiber Tools); existing codes are updated, photos/splices kept
- ribattiture -> ribattiture folders linked by PFS code (upsert by pfs_code + splitter)
"""
import json
import math
import re
import sys
import uuid
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient, UpdateOne

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
import os  # noqa: E402

PROV = {
    "AG": ("Agrigento", "Sicilia"), "AL": ("Alessandria", "Piemonte"), "AN": ("Ancona", "Marche"), "AO": ("Aosta", "Valle d'Aosta"),
    "AP": ("Ascoli Piceno", "Marche"), "AQ": ("L'Aquila", "Abruzzo"), "AR": ("Arezzo", "Toscana"), "AT": ("Asti", "Piemonte"),
    "AV": ("Avellino", "Campania"), "BA": ("Bari", "Puglia"), "BG": ("Bergamo", "Lombardia"), "BI": ("Biella", "Piemonte"),
    "BL": ("Belluno", "Veneto"), "BN": ("Benevento", "Campania"), "BO": ("Bologna", "Emilia-Romagna"), "BR": ("Brindisi", "Puglia"),
    "BS": ("Brescia", "Lombardia"), "BT": ("Barletta-Andria-Trani", "Puglia"), "BZ": ("Bolzano", "Trentino-Alto Adige"),
    "CA": ("Cagliari", "Sardegna"), "CB": ("Campobasso", "Molise"), "CE": ("Caserta", "Campania"), "CH": ("Chieti", "Abruzzo"),
    "CL": ("Caltanissetta", "Sicilia"), "CN": ("Cuneo", "Piemonte"), "CO": ("Como", "Lombardia"), "CR": ("Cremona", "Lombardia"),
    "CS": ("Cosenza", "Calabria"), "CT": ("Catania", "Sicilia"), "CZ": ("Catanzaro", "Calabria"), "EN": ("Enna", "Sicilia"),
    "FC": ("Forlì-Cesena", "Emilia-Romagna"), "FE": ("Ferrara", "Emilia-Romagna"), "FG": ("Foggia", "Puglia"), "FI": ("Firenze", "Toscana"),
    "FM": ("Fermo", "Marche"), "FR": ("Frosinone", "Lazio"), "GE": ("Genova", "Liguria"), "GO": ("Gorizia", "Friuli-Venezia Giulia"),
    "GR": ("Grosseto", "Toscana"), "IM": ("Imperia", "Liguria"), "IS": ("Isernia", "Molise"), "KR": ("Crotone", "Calabria"),
    "LC": ("Lecco", "Lombardia"), "LE": ("Lecce", "Puglia"), "LI": ("Livorno", "Toscana"), "LO": ("Lodi", "Lombardia"),
    "LT": ("Latina", "Lazio"), "LU": ("Lucca", "Toscana"), "MB": ("Monza e Brianza", "Lombardia"), "MC": ("Macerata", "Marche"),
    "ME": ("Messina", "Sicilia"), "MI": ("Milano", "Lombardia"), "MN": ("Mantova", "Lombardia"), "MO": ("Modena", "Emilia-Romagna"),
    "MS": ("Massa-Carrara", "Toscana"), "MT": ("Matera", "Basilicata"), "NA": ("Napoli", "Campania"), "NO": ("Novara", "Piemonte"),
    "NU": ("Nuoro", "Sardegna"), "OR": ("Oristano", "Sardegna"), "PA": ("Palermo", "Sicilia"), "PC": ("Piacenza", "Emilia-Romagna"),
    "PD": ("Padova", "Veneto"), "PE": ("Pescara", "Abruzzo"), "PG": ("Perugia", "Umbria"), "PI": ("Pisa", "Toscana"),
    "PN": ("Pordenone", "Friuli-Venezia Giulia"), "PO": ("Prato", "Toscana"), "PR": ("Parma", "Emilia-Romagna"),
    "PT": ("Pistoia", "Toscana"), "PU": ("Pesaro e Urbino", "Marche"), "PV": ("Pavia", "Lombardia"), "PZ": ("Potenza", "Basilicata"),
    "RA": ("Ravenna", "Emilia-Romagna"), "RC": ("Reggio Calabria", "Calabria"), "RE": ("Reggio Emilia", "Emilia-Romagna"),
    "RG": ("Ragusa", "Sicilia"), "RI": ("Rieti", "Lazio"), "RM": ("Roma", "Lazio"), "RN": ("Rimini", "Emilia-Romagna"),
    "RO": ("Rovigo", "Veneto"), "SA": ("Salerno", "Campania"), "SI": ("Siena", "Toscana"), "SO": ("Sondrio", "Lombardia"),
    "SP": ("La Spezia", "Liguria"), "SR": ("Siracusa", "Sicilia"), "SS": ("Sassari", "Sardegna"), "SU": ("Sud Sardegna", "Sardegna"),
    "SV": ("Savona", "Liguria"), "TA": ("Taranto", "Puglia"), "TE": ("Teramo", "Abruzzo"), "TN": ("Trento", "Trentino-Alto Adige"),
    "TO": ("Torino", "Piemonte"), "TP": ("Trapani", "Sicilia"), "TR": ("Terni", "Umbria"), "TS": ("Trieste", "Friuli-Venezia Giulia"),
    "TV": ("Treviso", "Veneto"), "UD": ("Udine", "Friuli-Venezia Giulia"), "VA": ("Varese", "Lombardia"),
    "VB": ("Verbano-Cusio-Ossola", "Piemonte"), "VC": ("Vercelli", "Piemonte"), "VE": ("Venezia", "Veneto"), "VI": ("Vicenza", "Veneto"),
    "VR": ("Verona", "Veneto"), "VT": ("Viterbo", "Lazio"), "VV": ("Vibo Valentia", "Calabria"),
}
ITALY = (35.2, 47.2, 6.5, 18.6)
CELL = 0.1  # degrees, ~10 km grid for nearest-province lookup


def prefix_sigla(code: str):
    m = re.match(r"^([A-Z]{2})_", code)
    return m.group(1) if m and m.group(1) in PROV else None


def main(path: str, admin_email: str):
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    admin = db.users.find_one({"email": admin_email.lower()})
    if not admin:
        sys.exit(f"admin {admin_email} not found")
    data = json.load(open(path, encoding="utf-8"))
    pos = data.get("posizioni") or {}
    now = datetime.now(timezone.utc).isoformat()

    # 1) validate + collect
    valid, discarded = [], Counter()
    seen = set()
    for key, v in pos.items():
        code = str(v.get("pfs") or key).strip().upper()[:40]
        try:
            lat, lng = float(v.get("lat")), float(v.get("lng"))
        except (TypeError, ValueError):
            discarded["coordinate mancanti"] += 1
            continue
        if not (math.isfinite(lat) and math.isfinite(lng)) or not (ITALY[0] <= lat <= ITALY[1] and ITALY[2] <= lng <= ITALY[3]):
            discarded["coordinate fuori dall'Italia"] += 1
            continue
        if not code:
            discarded["codice mancante"] += 1
            continue
        if code in seen:
            discarded["codice duplicato nel file"] += 1
            continue
        seen.add(code)
        valid.append((code, lat, lng, str(v.get("anello") or "").strip()[:60], str(v.get("note") or "").strip()))

    # 2) province: from code prefix, otherwise nearest coded point (grid search)
    grid = {}
    for code, lat, lng, *_ in valid:
        s = prefix_sigla(code)
        if s:
            grid.setdefault((int(lat // CELL), int(lng // CELL)), Counter())[s] += 1
    inferred = 0

    def nearest(lat, lng):
        gi, gj = int(lat // CELL), int(lng // CELL)
        for r in range(0, 8):
            agg = Counter()
            for di in range(-r, r + 1):
                for dj in range(-r, r + 1):
                    if max(abs(di), abs(dj)) == r and (gi + di, gj + dj) in grid:
                        agg.update(grid[(gi + di, gj + dj)])
            if agg:
                return agg.most_common(1)[0][0]
        return None

    ops, by_region = [], Counter()
    for code, lat, lng, ring, note in valid:
        sigla = prefix_sigla(code)
        if not sigla:
            sigla = nearest(lat, lng)
            if sigla:
                inferred += 1
        prov, reg = PROV.get(sigla, ("", "Senza regione"))
        by_region[reg] += 1
        notes = "\n".join(x for x in [note, "Fonte: Fiber Tools"] if x)
        ops.append(UpdateOne(
            {"code": code},
            {"$set": {"code": code, "type": "PFS", "lat": round(lat, 7), "lng": round(lng, 7), "ring": ring,
                      "region": reg, "province": f"{prov} ({sigla})" if prov else "", "source": "Fiber Tools",
                      "address": f"Provincia di {prov} ({sigla})" if prov else "Posizione GPS", "notes": notes[:1000], "updated_at": now},
             "$setOnInsert": {"id": str(uuid.uuid4()), "operator": "Non indicato", "status": "attivo", "city": "",
                              "fiber_count": 0, "tubes": 0, "cable_in": "", "cable_out": "", "access_notes": "",
                              "photos": [], "splices": [], "created_by": admin["id"], "created_by_name": "Import Fiber Tools", "created_at": now}},
            upsert=True))
    inserted = updated = 0
    for i in range(0, len(ops), 2000):
        r = db.cabinets.bulk_write(ops[i:i + 2000], ordered=False)
        inserted += r.upserted_count
        updated += r.matched_count

    # 3) ribattiture
    rib = data.get("ribattiture") or {}
    r_ins = r_upd = r_skip = 0
    for pfs_code, splitters in rib.items():
        code = str(pfs_code).strip().upper()[:60]
        for sk, sp in (splitters or {}).items():
            ott = []
            for o in sp.get("ottici") or []:
                try:
                    n = int(o.get("ottico"))
                except (TypeError, ValueError):
                    continue
                if not 1 <= n <= 64:
                    continue
                fib = str(o.get("fibra") or "").strip()
                ott.append({"n": n, "permuta": str(o.get("pte") or "").strip()[:40], "note": f"Fibra {fib}" if fib else ""})
            if not ott:
                r_skip += 1
                continue
            splitter = f"Splitter {sk}"
            doc = {"pfs_code": code, "splitter": splitter, "ottici": ott,
                   "notes": "\n".join(x for x in [str(sp.get("note") or "").strip(), "Fonte: Fiber Tools · Permuta = PTE"] if x),
                   "updated_by_name": "Fiber Tools (import)", "updated_at": now}
            ex = db.ribattiture.find_one({"pfs_code": code, "splitter": splitter})
            if ex:
                db.ribattiture.update_one({"_id": ex["_id"]}, {"$set": doc})
                r_upd += 1
            else:
                db.ribattiture.insert_one({**doc, "id": str(uuid.uuid4()), "created_by": admin["id"],
                                           "created_by_name": "Fiber Tools (import)", "created_at": now})
                r_ins += 1
    linked = sum(1 for c in rib if db.cabinets.count_documents({"code": str(c).strip().upper()}, limit=1))

    print(json.dumps({
        "posizioni_nel_file": len(pos), "valide": len(valid), "scartate": sum(discarded.values()), "motivi_scarto": discarded,
        "nuove": inserted, "aggiornate": updated, "provincia_dedotta_da_vicini": inferred,
        "pfp_nel_codice": sum(1 for c, *_ in valid if c.startswith("PFP")), "centrali_nel_codice": sum(1 for c, *_ in valid if c.startswith("CEN")),
        "per_regione": by_region.most_common(),
        "ribattiture_cartelle_nuove": r_ins, "ribattiture_aggiornate": r_upd, "ribattiture_scartate": r_skip,
        "ribattiture_pfs": len(rib), "ribattiture_pfs_collegati_a_un_punto": linked,
    }, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
