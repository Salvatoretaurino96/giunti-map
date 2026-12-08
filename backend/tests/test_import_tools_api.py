# Iteration 3: bulk import (admin), map clustering, rings, ribattiture, schemes
import os
import time
import uuid
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", os.environ.get("EXPO_BACKEND_URL", "")).rstrip("/")
BIG = "/app/tests/import_sample_50k.csv"
SMALL = "/app/tests/import_small.csv"


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"})
    if r.status_code != 200:
        pytest.skip("admin login failed")
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return s


@pytest.fixture(scope="module")
def nonadmin():
    email = f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{BASE_URL}/api/auth/register", json={"name": "TEST_User", "email": email, "password": "Test1234!", "company": "TEST"})
    assert r.status_code == 201, r.text
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {r.json()['access_token']}"
    return s


def upload(sess, path):
    with open(path, "rb") as f:
        return sess.post(f"{BASE_URL}/api/import/upload", files={"file": (os.path.basename(path), f, "text/csv")}, timeout=280)


def poll(sess, job, timeout=280):
    end = time.time() + timeout
    while time.time() < end:
        d = sess.get(f"{BASE_URL}/api/import/{job}").json()
        if d["status"] in ("done", "failed"):
            return d
        time.sleep(2)
    raise AssertionError("import timeout")


# Auth / admin role
class TestAdmin:
    def test_me_is_admin(self, admin):
        d = admin.get(f"{BASE_URL}/api/auth/me").json()
        assert d.get("is_admin") is True

    def test_nonadmin_forbidden(self, nonadmin):
        assert nonadmin.get(f"{BASE_URL}/api/auth/me").json().get("is_admin") is False
        with open(SMALL, "rb") as f:
            r = nonadmin.post(f"{BASE_URL}/api/import/upload", files={"file": ("s.csv", f, "text/csv")})
        assert r.status_code == 403
        assert nonadmin.post(f"{BASE_URL}/api/import/abc/validate", json={"mapping": {}}).status_code == 403
        assert nonadmin.post(f"{BASE_URL}/api/import/abc/commit", json={"mapping": {}}).status_code == 403
        assert nonadmin.get(f"{BASE_URL}/api/import/abc").status_code == 403

    def test_bad_format(self, admin):
        r = admin.post(f"{BASE_URL}/api/import/upload", files={"file": ("x.pdf", b"abc", "application/pdf")})
        assert r.status_code == 400


# Small file: upload -> validate -> commit twice (insert then update)
class TestSmallImport:
    def test_small_flow(self, admin):
        r = upload(admin, SMALL)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["total_rows"] == 4
        m = d["suggested_mapping"]
        for f in ("code", "type", "operator", "lat", "lng", "region", "ring"):
            assert m.get(f) is not None, f"mapping {f} not detected: {m}"
        job = d["id"]
        v = admin.post(f"{BASE_URL}/api/import/{job}/validate", json={"mapping": m, "defaults": {}}).json()
        assert v["valid"] == 3 and v["error_count"] == 1, v
        assert v["errors"][0]["row"] == 5
        c = admin.post(f"{BASE_URL}/api/import/{job}/commit", json={"mapping": m, "defaults": {}, "groups": None})
        assert c.status_code == 200
        res = poll(admin, job)
        assert res["status"] == "done", res
        first = res["result"]
        # second commit => updates, not duplicates
        admin.post(f"{BASE_URL}/api/import/{job}/commit", json={"mapping": m, "defaults": {}})
        res2 = poll(admin, job)["result"]
        assert res2["inserted"] == 0 and res2["updated"] == 3, (first, res2)
        lst = admin.get(f"{BASE_URL}/api/cabinets", params={"q": "T-IMP-0001"}).json()
        assert len(lst) == 1 and abs(lst[0]["lat"] - 40.843) < 1e-6
        assert lst[0]["ring"] == "T-Anello 99"
        rings = admin.get(f"{BASE_URL}/api/rings", params={"q": "T-Anello 99"}).json()
        assert rings and rings[0]["count"] == 2
        byring = admin.get(f"{BASE_URL}/api/cabinets", params={"ring": "T-Anello 99"}).json()
        assert len(byring) == 2


# Big 50k file
class TestBigImport:
    def test_big_validate_and_campania_update(self, admin):
        t0 = time.time()
        r = upload(admin, BIG)
        assert r.status_code == 200, r.text
        d = r.json()
        print("upload secs", round(time.time() - t0, 1))
        assert d["total_rows"] == 50003
        m = d["suggested_mapping"]
        job = d["id"]
        t0 = time.time()
        v = admin.post(f"{BASE_URL}/api/import/{job}/validate", json={"mapping": m, "defaults": {}}, timeout=280).json()
        print("validate secs", round(time.time() - t0, 1), {k: v[k] for k in ("valid", "error_count", "new", "updates")})
        assert v["error_count"] == 3, v["errors"]
        assert v["valid"] == 50000
        rows = sorted(e["row"] for e in v["errors"])
        assert rows == [50002, 50003, 50004]
        g = {x["name"]: x for x in v["groups"]}
        assert set(["Campania", "Lazio", "Lombardia", "Sicilia"]) <= set(g)
        assert g["Lazio"]["errors"] == 3
        assert v["updates"] >= 12500
        assert len(v["preview"]) > 0
        admin.post(f"{BASE_URL}/api/import/{job}/commit", json={"mapping": m, "defaults": {}, "groups": ["Campania"]})
        res = poll(admin, job)
        print("commit result", res)
        assert res["status"] == "done"
        assert res["result"]["updated"] == 12500 and res["result"]["inserted"] == 0
        assert res["result"]["skipped_other_groups"] == 37503
        assert "Campania" in res["imported_groups"]


# Map clustering & list paging
class TestMap:
    def test_italy_clusters(self, admin):
        d = admin.get(f"{BASE_URL}/api/cabinets/map", params={"min_lat": 36, "max_lat": 47.5, "min_lng": 6, "max_lng": 19}).json()
        assert d["total"] > 1500 and len(d["clusters"]) > 0 and d["points"] == []

    def test_milan_points(self, admin):
        d = admin.get(f"{BASE_URL}/api/cabinets/map", params={"min_lat": 45.47, "max_lat": 45.51, "min_lng": 9.20, "max_lng": 9.23}).json()
        assert d["clusters"] == [] and any(p["code"] == "PFP-MI-0142" for p in d["points"])

    def test_paging(self, admin):
        a = admin.get(f"{BASE_URL}/api/cabinets", params={"limit": 50, "skip": 0}).json()
        b = admin.get(f"{BASE_URL}/api/cabinets", params={"limit": 50, "skip": 50}).json()
        assert len(a) == 50 and len(b) == 50
        assert not ({x["id"] for x in a} & {x["id"] for x in b})

    def test_region_filter(self, admin):
        a = admin.get(f"{BASE_URL}/api/cabinets", params={"region": "Campania", "limit": 10}).json()
        assert len(a) == 10 and all(x["region"] == "Campania" for x in a)


# Ribattiture & schemes
class TestRibSchemes:
    def test_ribattiture_upsert_delete(self, admin, nonadmin):
        body = {"pfs_code": "t-pfs-001", "splitter": "S1", "ottici": [{"n": 1, "permuta": "A1"}], "notes": "TEST"}
        r1 = admin.post(f"{BASE_URL}/api/ribattiture", json=body)
        assert r1.status_code == 201 and r1.json()["pfs_code"] == "T-PFS-001"
        body["ottici"] = [{"n": 1, "permuta": "B2"}, {"n": 2, "permuta": "C3"}]
        r2 = admin.post(f"{BASE_URL}/api/ribattiture", json=body).json()
        assert r2["id"] == r1.json()["id"] and len(r2["ottici"]) == 2
        lst = admin.get(f"{BASE_URL}/api/ribattiture", params={"q": "T-PFS-001"}).json()
        assert len(lst) == 1 and lst[0]["ottici"][0]["permuta"] == "B2"
        assert nonadmin.delete(f"{BASE_URL}/api/ribattiture/{r2['id']}").status_code == 403
        assert admin.delete(f"{BASE_URL}/api/ribattiture/{r2['id']}").status_code == 200
        assert admin.delete(f"{BASE_URL}/api/ribattiture/{r2['id']}").status_code == 404
        assert admin.post(f"{BASE_URL}/api/ribattiture", json={"pfs_code": ""}).status_code == 422

    def test_schemes_crud(self, admin):
        body = {"name": "TEST_scheme", "cables_in": [{"name": "N-1", "capacity": 24}],
                "cables_out": [{"name": "N+1", "capacity": 12, "from_cable": 0, "from_fiber": 1, "count": 12}]}
        r = admin.post(f"{BASE_URL}/api/schemes", json=body)
        assert r.status_code == 201
        sid = r.json()["id"]
        body["name"] = "TEST_scheme2"
        u = admin.put(f"{BASE_URL}/api/schemes/{sid}", json=body)
        assert u.status_code == 200 and u.json()["name"] == "TEST_scheme2"
        assert any(s["id"] == sid and s["name"] == "TEST_scheme2" for s in admin.get(f"{BASE_URL}/api/schemes").json())
        assert admin.put(f"{BASE_URL}/api/schemes/nope", json=body).status_code == 404
        assert admin.delete(f"{BASE_URL}/api/schemes/{sid}").status_code == 200
        assert not any(s["id"] == sid for s in admin.get(f"{BASE_URL}/api/schemes").json())
