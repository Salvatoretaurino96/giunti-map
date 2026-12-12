# Iteration 8: separate FiberCop / Open Fiber networks (map, nearest, list) + city clean-up data checks
import os
import re

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", os.environ.get("EXPO_BACKEND_URL")).rstrip("/")
NAPLES = dict(min_lat=40.80, max_lat=40.95, min_lng=14.20, max_lng=14.40)
AGRIGENTO = dict(min_lat=37.30, max_lat=37.37, min_lng=13.55, max_lng=13.62)


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"})
    if r.status_code != 200:
        pytest.skip("login failed")
    sess.headers.update({"Authorization": f"Bearer {r.json()['access_token']}"})
    return sess


def _ids_ops(s, pts):
    ops = set()
    for p in pts[:30]:
        ops.add(s.get(f"{BASE_URL}/api/cabinets/{p['id']}").json()["operator"])
    return ops


# Map endpoint: operator filter
class TestMapOperator:
    def test_map_totals_differ_and_sum(self, s):
        allr = s.get(f"{BASE_URL}/api/cabinets/map", params=NAPLES).json()
        fc = s.get(f"{BASE_URL}/api/cabinets/map", params={**NAPLES, "operator": "FiberCop"}).json()
        of = s.get(f"{BASE_URL}/api/cabinets/map", params={**NAPLES, "operator": "Open Fiber"}).json()
        print("totals", allr["total"], fc["total"], of["total"])
        assert fc["total"] != of["total"]
        assert fc["total"] > 0 and of["total"] > 0
        assert fc["total"] + of["total"] <= allr["total"]

    def test_map_points_operator_only(self, s):
        # small bbox around Volla PFS NA_01/16E13 so points are returned
        bb = dict(min_lat=40.870, max_lat=40.875, min_lng=14.330, max_lng=14.337)
        of = s.get(f"{BASE_URL}/api/cabinets/map", params={**bb, "operator": "Open Fiber"}).json()
        assert of["points"], of
        assert _ids_ops(s, of["points"]) == {"Open Fiber"}
        fc = s.get(f"{BASE_URL}/api/cabinets/map", params={**bb, "operator": "FiberCop"}).json()
        if fc["points"]:
            assert _ids_ops(s, fc["points"]) == {"FiberCop"}
        assert not any(p["code"] == "NA_01/16E13" for p in fc["points"])
        assert any(p["code"] == "NA_01/16E13" for p in of["points"])

    def test_map_type_and_operator(self, s):
        r = s.get(f"{BASE_URL}/api/cabinets/map", params={**NAPLES, "operator": "FiberCop", "type": "PFS"}).json()
        assert r["total"] == 0  # all PFS belong to Open Fiber
        r2 = s.get(f"{BASE_URL}/api/cabinets/map", params={**AGRIGENTO, "operator": "FiberCop", "type": "CRO"}).json()
        assert r2["total"] > 0

    @pytest.mark.parametrize("op", [None, "FiberCop", "Open Fiber"])
    def test_map_equal_bounds_no_500(self, s, op):
        p = dict(min_lat=40.872508, max_lat=40.872508, min_lng=14.333861, max_lng=14.333861)
        if op:
            p["operator"] = op
        r = s.get(f"{BASE_URL}/api/cabinets/map", params=p)
        assert r.status_code == 200, r.text
        assert "total" in r.json()

    def test_map_large_bounds_clusters(self, s):
        r = s.get(f"{BASE_URL}/api/cabinets/map", params=dict(min_lat=36, max_lat=47, min_lng=6, max_lng=19, operator="Open Fiber"))
        assert r.status_code == 200
        d = r.json()
        assert d["total"] > 100000 and d["clusters"] and not d["points"]


# Nearest endpoint: operator filter
class TestNearestOperator:
    def test_nearest_open_fiber(self, s):
        r = s.get(f"{BASE_URL}/api/cabinets/nearest", params=dict(lat=40.872508, lng=14.333861, type="", limit=10, operator="Open Fiber"))
        assert r.status_code == 200
        d = r.json()
        assert d and all(x["operator"] == "Open Fiber" for x in d)
        assert d[0]["code"] == "NA_01/16E13"

    def test_nearest_fibercop(self, s):
        r = s.get(f"{BASE_URL}/api/cabinets/nearest", params=dict(lat=37.337589, lng=13.583821, type="", limit=10, operator="FiberCop"))
        d = r.json()
        assert d and all(x["operator"] == "FiberCop" for x in d)
        assert d[0]["code"] == "AGRIITA005S"

    def test_nearest_fibercop_pfs_empty(self, s):
        r = s.get(f"{BASE_URL}/api/cabinets/nearest", params=dict(lat=40.872508, lng=14.333861, type="PFS", limit=5, operator="FiberCop"))
        assert r.status_code == 200 and r.json() == []


# List endpoint: operator filter + search
class TestListOperator:
    def test_search_na01_only_open_fiber(self, s):
        of = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="NA_01", operator="Open Fiber", limit=50)).json()
        fc = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="NA_01", operator="FiberCop", limit=50)).json()
        assert of and all(c["operator"] == "Open Fiber" for c in of)
        assert fc == []

    def test_search_agriita_only_fibercop(self, s):
        fc = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="AGRIITA005S", operator="FiberCop")).json()
        of = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="AGRIITA005S", operator="Open Fiber")).json()
        assert [c["code"] for c in fc] == ["AGRIITA005S"]
        assert of == []

    def test_list_operator_only(self, s):
        for op in ("FiberCop", "Open Fiber"):
            d = s.get(f"{BASE_URL}/api/cabinets", params=dict(operator=op, limit=100)).json()
            assert d and all(c["operator"] == op for c in d)


# Data clean-up checks
class TestCityData:
    def test_cseyb(self, s):
        d = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="CSEYB", operator="Open Fiber")).json()
        c = next(x for x in d if x["code"] == "CSEYB")
        assert c["city"] == "Acri" and c.get("region") == "Calabria" and c["type"] == "POP"

    def test_na01_16e13(self, s):
        d = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="NA_01/16E13")).json()
        c = next(x for x in d if x["code"] == "NA_01/16E13")
        assert c["operator"] == "Open Fiber" and c["city"] == "Volla"

    def test_no_digit_city_in_search(self, s):
        d = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="Carmagnola", type="POP", limit=50)).json()
        assert d
        assert all(not re.search(r"[\d_]", c["city"]) for c in d)
