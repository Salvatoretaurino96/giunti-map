"""Second clean-up pass: PFS comune from ring 'COMUNE (XX)', clear cities that contradict the province,
uniform province names (no ' (XX)'), CRO placeholder addresses."""
import os, re
from pathlib import Path
from collections import Counter
from dotenv import load_dotenv
from pymongo import MongoClient, UpdateOne
load_dotenv(Path(__file__).resolve().parents[1] / ".env")
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
stats = Counter()
# province -> set of comuni known from official CRO data
prov_cities = {}
for d in db.cabinets.aggregate([{"$match": {"type": "CRO", "city": {"$ne": ""}}}, {"$group": {"_id": "$province", "c": {"$addToSet": "$city"}}}]):
    prov_cities[re.sub(r"\s*\([A-Z]{2}\)$", "", d["_id"] or "").lower()] = {x.lower() for x in d["c"]}
ops = []
for d in db.cabinets.find({}, {"_id": 0, "id": 1, "type": 1, "city": 1, "province": 1, "ring": 1, "address": 1}):
    upd = {}
    prov = d.get("province") or ""
    p2 = re.sub(r"\s*\([A-Z]{2}\)$", "", prov)
    if p2 != prov:
        upd["province"] = p2; stats["province_uniformate"] += 1
    city = d.get("city") or ""
    m = re.match(r"^\s*([A-ZÀ-Ü' .-]+?)\s*\(([A-Z]{2})\)\s*$", d.get("ring") or "")
    if d["type"] == "PFS" and m:
        rc = m.group(1).strip().title().replace(" D'", " d'").replace("'", "'")
        if rc.lower() != city.lower():
            upd["city"] = rc; city = rc; stats["comune_da_anello"] += 1
    elif city and d["type"] != "CRO":
        known = prov_cities.get(p2.lower())
        if known and city.lower() not in known:
            upd["city"] = ""; stats["comune_incoerente_rimosso"] += 1
    a = d.get("address") or ""
    if a.endswith("(indirizzo non indicato)"):
        upd["address"] = "Indirizzo non indicato"; stats["indirizzi"] += 1
    if upd:
        ops.append(UpdateOne({"id": d["id"]}, {"$set": upd}))
    if len(ops) >= 2000:
        db.cabinets.bulk_write(ops, ordered=False); ops = []
if ops: db.cabinets.bulk_write(ops, ordered=False)
db.cabinets.update_many({"city": "Lampedusa E Linosa"}, {"$set": {"city": "Lampedusa e Linosa", "province": "Agrigento", "region": "Sicilia"}})
stats["senza_comune"] = db.cabinets.count_documents({"city": ""})
print(dict(stats))
