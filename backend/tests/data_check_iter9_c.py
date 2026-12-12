# Read-only data audit part 3 (iteration 9): capital-city points far from the capital; ring-based city potential
import math
import os
import re
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).resolve().parents[1] / ".env")
c = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]].cabinets
CAPS = {"Roma": (41.9028, 12.4964), "Torino": (45.0703, 7.6869), "Milano": (45.4642, 9.19), "Napoli": (40.8518, 14.2681),
        "Bari": (41.1171, 16.8719), "Firenze": (43.7696, 11.2558), "Genova": (44.4056, 8.9463), "Brescia": (45.5416, 10.2118), "Prato": (43.8777, 11.1022)}


def km(a, b, c_, d):
    return math.hypot((a - c_) * 111.0, (b - d) * 111.0 * math.cos(math.radians(a)))


tot = 0
for city, (la, ln) in CAPS.items():
    far = {}
    for d in c.find({"city": city}, {"_id": 0, "code": 1, "type": 1, "lat": 1, "lng": 1}):
        if km(d["lat"], d["lng"], la, ln) > 25:
            far.setdefault(d["type"], []).append(d["code"])
    n = sum(len(v) for v in far.values())
    tot += n
    print(city, "points >25km from centre:", n, {k: (len(v), v[:2]) for k, v in far.items()})
print("TOTAL far-from-capital:", tot)
ring_re = re.compile(r"^[A-ZÀ-Ù' .-]+ \([A-Z]{2}\)$")
print("PFS empty city with ring 'COMUNE (XX)':", sum(1 for d in c.find({"type": "PFS", "city": ""}, {"_id": 0, "ring": 1}) if ring_re.match(d.get("ring") or "")))
