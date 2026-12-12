# Read-only data audit (iteration 9): city vs province mismatches after fix_cities.py rerun
import os
import re
from collections import Counter
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
c = db.cabinets

print("total", c.count_documents({}))
print("by operator", Counter(d["operator"] for d in c.find({}, {"_id": 0, "operator": 1})))
print("PFS Bari / Napoli (NA):", c.count_documents({"type": "PFS", "city": "Bari", "province": "Napoli (NA)"}))
print("OF any city Bari / Napoli prov:", c.count_documents({"operator": "Open Fiber", "city": "Bari", "province": {"$regex": "Napoli"}}))
for code in ["NA_01/05E42", "01105A/207", "MSAGA", "LTAIA", "AGAFA", "NA_01/16E13", "CSEYB"]:
    d = c.find_one({"code": code}, {"_id": 0, "code": 1, "type": 1, "operator": 1, "city": 1, "province": 1, "region": 1, "address": 1, "lat": 1, "lng": 1})
    print(code, d)

print("city 'In Lunigiana'/'Di Latina'/starts lowercase prefix:",
      c.count_documents({"city": {"$in": ["In Lunigiana", "Di Latina", "Ag Lampedusa E Linosa"]}}))
print("address ends '(indirizzo non indicato)':", c.count_documents({"address": {"$regex": r"\(indirizzo non indicato\)$"}}))
print("address starts 'Provincia di':", c.count_documents({"address": {"$regex": "^Provincia di"}}))
print("address == 'Indirizzo non indicato':", c.count_documents({"address": "Indirizzo non indicato"}))
print("address == city:", sum(1 for d in c.find({"city": {"$ne": ""}}, {"_id": 0, "address": 1, "city": 1}) if d.get("address") == d.get("city")))
print("city empty:", c.count_documents({"city": ""}))
print("city with digit/_:", c.count_documents({"city": {"$regex": r"[\d_]"}}))

# province capital mismatch: province like 'Napoli (NA)'; city equals capital of another province
provs = Counter()
caps = {}
for d in c.find({"province": {"$regex": r"\(\w\w\)$"}}, {"_id": 0, "province": 1}):
    provs[d["province"]] += 1
for p in provs:
    caps[p.rsplit(" (", 1)[0].strip().lower()] = p
mis = Counter()
examples = []
total_checked = 0
for d in c.find({"province": {"$regex": r"\(\w\w\)$"}, "city": {"$ne": ""}}, {"_id": 0, "code": 1, "type": 1, "operator": 1, "city": 1, "province": 1}):
    total_checked += 1
    city = d["city"].lower()
    pname = d["province"].rsplit(" (", 1)[0].strip().lower()
    if city in caps and city != pname and caps[city] != d["province"]:
        mis[(d["operator"], d["type"])] += 1
        if len(examples) < 10:
            examples.append(d)
print("province-capital mismatches checked", total_checked, "mismatch total", sum(mis.values()), dict(mis))
for e in examples:
    print("  ", e)

# CNO cities: spot-check a few TIM area names vs coords (Torino at Aosta coordinates)
tor = c.count_documents({"type": "CNO", "city": "Torino", "lat": {"$gt": 45.6}, "lng": {"$lt": 7.5}})
print("CNO 'Torino' with lat>45.6,lng<7.5 (Aosta area):", tor)
print("missing region POP/PCN:", c.count_documents({"type": {"$in": ["POP", "PCN"]}, "$or": [{"region": ""}, {"region": None}, {"region": {"$exists": False}}]}))
print("Non indicato operator:", c.count_documents({"operator": "Non indicato"}))
