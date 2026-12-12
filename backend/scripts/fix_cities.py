"""Data clean-up: city names and network operator.

- backup PFS points without operator -> Open Fiber
- accent spelling: Paterno' -> Paternò, "Dell' Emilia" -> "Dell'Emilia"
- reference comuni = FiberCop CRO points (official, reliable). Any other point whose city is empty or is not
  one of the CRO comuni within 10 km gets the comune (and province/region) of the nearest CRO within 3 km;
  if no CRO is that close the wrong city is cleared rather than kept.
- same comune written in different ways is unified to the most used spelling
Usage: python scripts/fix_cities.py
"""
import math
import os
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient, UpdateOne

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
ACC = {"a": "à", "e": "è", "i": "ì", "o": "ò", "u": "ù", "A": "À", "E": "È", "I": "Ì", "O": "Ò", "U": "Ù"}
CELL = 0.05
CHECK_KM, ASSIGN_KM = 10, 3


def fix_accents(c: str) -> str:
    c = re.sub(r"'\s+", "'", c.strip())
    return re.sub(r"([aeiouAEIOU])'(?=$|[\s-])", lambda m: ACC[m.group(1)], c)


def norm(c: str) -> str:
    return re.sub(r"[^a-z]", "", unicodedata.normalize("NFD", c.lower()).encode("ascii", "ignore").decode())


def km(a, b, c, d):
    return math.hypot((a - c) * 111.0, (b - d) * 111.0 * math.cos(math.radians(a)))


def unify_spellings(db):
    counts = Counter(d.get("city", "") for d in db.cabinets.find({"city": {"$ne": ""}}, {"_id": 0, "city": 1}))
    groups = defaultdict(list)
    for c, n in counts.items():
        groups[norm(c)].append((c, n))
    fixed = 0
    for variants in groups.values():
        if len(variants) < 2:
            continue
        best = max(variants, key=lambda v: (not v[0].isupper(), v[1], bool(re.search(r"[àèìòù']", v[0])), " " in v[0]))[0]
        for c, _ in variants:
            if c != best:
                fixed += db.cabinets.update_many({"city": c}, {"$set": {"city": best}}).modified_count
    return fixed


def main():
    db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    stats = Counter()
    stats["pfs_open_fiber"] = db.cabinets.update_many({"operator": "Non indicato", "type": "PFS", "created_by_name": "Import"},
                                                      {"$set": {"operator": "Open Fiber"}}).modified_count
    ops = []
    grid = defaultdict(list)
    for d in db.cabinets.find({"type": "CRO", "city": {"$ne": ""}}, {"_id": 0, "id": 1, "city": 1, "lat": 1, "lng": 1, "province": 1, "region": 1}):
        city = fix_accents(d["city"])
        if city != d["city"]:
            ops.append(UpdateOne({"id": d["id"]}, {"$set": {"city": city}}))
        grid[(int(d["lat"] // CELL), int(d["lng"] // CELL))].append((d["lat"], d["lng"], city, d.get("province", ""), d.get("region", "")))

    def around(lat, lng):
        gi, gj = int(lat // CELL), int(lng // CELL)
        out = []
        for i in range(gi - 3, gi + 4):
            for j in range(gj - 3, gj + 4):
                for p in grid.get((i, j), ()):
                    dk = km(lat, lng, p[0], p[1])
                    if dk <= CHECK_KM:
                        out.append((dk, p))
        out.sort(key=lambda x: x[0])
        return out

    for d in db.cabinets.find({"type": {"$ne": "CRO"}}, {"_id": 0, "id": 1, "city": 1, "lat": 1, "lng": 1, "address": 1, "province": 1, "region": 1}):
        old = d.get("city") or ""
        city = fix_accents(old)
        near = around(d["lat"], d["lng"])
        upd = {}
        if not city or (near and norm(city) not in {norm(p[2]) for _, p in near}) or re.search(r"\d|_", city):
            if near and near[0][0] <= ASSIGN_KM:
                ref = near[0][1]
                city = ref[2]
                if ref[4]:
                    upd.update({"province": ref[3], "region": ref[4]})
            elif near or re.search(r"\d|_", city):
                city = ""  # wrong comune and no reliable reference close enough
        if city != old:
            upd["city"] = city
            stats["comuni_corretti" if old and city else "comuni_aggiunti" if city else "comuni_errati_rimossi"] += 1
        addr = d.get("address") or ""
        if addr.startswith("Provincia di") or addr.endswith("(indirizzo non indicato)") or addr == "Indirizzo non indicato":
            new_addr = "Indirizzo non indicato"
            if new_addr != addr:
                upd["address"] = new_addr
        if upd:
            ops.append(UpdateOne({"id": d["id"]}, {"$set": upd}))
        if len(ops) >= 2000:
            db.cabinets.bulk_write(ops, ordered=False)
            ops = []
    if ops:
        db.cabinets.bulk_write(ops, ordered=False)
    stats["varianti_unificate"] = unify_spellings(db)
    stats["senza_comune_restanti"] = db.cabinets.count_documents({"city": ""})
    print(dict(stats))


if __name__ == "__main__":
    main()
