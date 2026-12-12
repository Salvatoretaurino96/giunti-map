# Read-only data audit part 2 (iteration 9)
import os
from collections import Counter
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
c = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]].cabinets

print("addr '(indirizzo non indicato)' by type:", Counter((d["type"], d["operator"]) for d in c.find({"address": {"$regex": r"\(indirizzo non indicato\)$"}}, {"_id": 0, "type": 1, "operator": 1})))
print(" ex:", list(c.find({"address": {"$regex": r"\(indirizzo non indicato\)$"}}, {"_id": 0, "code": 1, "address": 1, "city": 1}).limit(3)))
provs = {d for d in c.distinct("province") if d}
caps = {p.rsplit(" (", 1)[0].strip().lower(): p for p in provs if p.endswith(")")}
pairs = Counter()
ex = {}
for d in c.find({"province": {"$regex": r"\(\w\w\)$"}, "city": {"$ne": ""}}, {"_id": 0, "code": 1, "city": 1, "province": 1, "lat": 1, "lng": 1, "ring": 1}):
    city = d["city"].lower()
    pname = d["province"].rsplit(" (", 1)[0].strip().lower()
    if city in caps and city != pname:
        k = (d["city"], d["province"])
        pairs[k] += 1
        ex.setdefault(k, d)
for k, n in pairs.most_common(15):
    print(n, k, ex[k])
# province format inconsistency
fmt = Counter("sigla" if p.endswith(")") else "plain" for p in c.distinct("province") if p)
print("province value formats (distinct):", fmt)
print("docs province plain:", c.count_documents({"province": {"$nin": ["", None], "$not": {"$regex": r"\)$"}}}),
      "with sigla:", c.count_documents({"province": {"$regex": r"\)$"}}))
print("city empty by type:", Counter(d["type"] for d in c.find({"city": ""}, {"_id": 0, "type": 1})))
# Bergamo-province docs: reference CRO near L938_CNO5 coordinate
d = c.find_one({"code": "L938_CNO5"}, {"_id": 0})
print("L938_CNO5:", {k: d.get(k) for k in ("lat", "lng", "city", "province", "region", "address", "ring")})
near = list(c.find({"type": "CRO", "lat": {"$gt": d["lat"] - 0.05, "$lt": d["lat"] + 0.05}, "lng": {"$gt": d["lng"] - 0.07, "$lt": d["lng"] + 0.07}}, {"_id": 0, "code": 1, "city": 1, "province": 1, "lat": 1, "lng": 1}).limit(5))
print("CRO near:", near)
