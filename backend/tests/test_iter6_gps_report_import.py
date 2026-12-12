# Iteration 6: Foto GPS without coords, Rapportino endpoints, Fiber Tools removal, FiberCop CRO/CNO import
import io
import os

import pytest
import requests
from PIL import Image

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
CREATED = []  # (cabinet_id or None, path)


def _jpeg():
    b = io.BytesIO()
    Image.new("RGB", (640, 480), (40, 120, 200)).save(b, "JPEG")
    return b.getvalue()


@pytest.fixture(scope="module")
def h():
    r = requests.post(f"{API}/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module", autouse=True)
def cleanup(h):
    yield
    from dotenv import dotenv_values
    from pymongo import MongoClient
    env = dotenv_values("/app/backend/.env")
    db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
    for cid, path in CREATED:
        if cid:
            db.cabinets.update_one({"id": cid}, {"$pull": {"photos": path}})
        db.files.delete_one({"path": path})


@pytest.fixture(scope="module")
def na_cab(h):
    r = requests.get(f"{API}/cabinets", params={"q": "NA_01", "limit": 20}, headers=h)
    assert r.status_code == 200
    items = r.json()
    assert items, "no NA_01 cabinets"
    return items


# --- Foto GPS: lat/lng optional ---
class TestGpsPhoto:
    def test_upload_without_coords(self, h, na_cab):
        cid = na_cab[0]["id"]
        r = requests.post(f"{API}/photos/gps", headers=h, files={"file": ("t.jpg", _jpeg(), "image/jpeg")},
                          data={"taken_at": "01/12/2026 10:00", "cabinet_id": cid, "address": ""})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["cabinet_id"] == cid and "/gps-" in body["path"]
        CREATED.append((cid, body["path"]))
        g = requests.get(f"{API}/cabinets/{cid}", headers=h).json()
        assert body["path"] in g["photos"]

    def test_upload_manual_coords_no_cabinet(self, h):
        r = requests.post(f"{API}/photos/gps", headers=h, files={"file": ("t.jpg", _jpeg(), "image/jpeg")},
                          data={"taken_at": "01/12/2026 10:00", "lat": "40.8518", "lng": "14.2681"})
        assert r.status_code == 200, r.text
        assert r.json()["cabinet_id"] is None
        CREATED.append((None, r.json()["path"]))
        f = requests.get(f"{API}/files/{r.json()['path']}", headers=h)
        assert f.status_code == 200 and f.headers["content-type"].startswith("image/")

    def test_upload_bad_lat_422(self, h):
        r = requests.post(f"{API}/photos/gps", headers=h, files={"file": ("t.jpg", _jpeg(), "image/jpeg")},
                          data={"taken_at": "x", "lat": "abc"})
        assert r.status_code == 422

    def test_upload_unknown_cabinet_404(self, h):
        r = requests.post(f"{API}/photos/gps", headers=h, files={"file": ("t.jpg", _jpeg(), "image/jpeg")},
                          data={"taken_at": "x", "cabinet_id": "nope"})
        assert r.status_code == 404


# --- Rapportino ---
class TestReport:
    def test_logo(self, h):
        r = requests.get(f"{API}/reports/logo", headers=h)
        assert r.status_code == 200
        assert r.json()["data_uri"].startswith("data:image/png;base64,") and len(r.json()["data_uri"]) > 1000

    def test_logo_requires_auth(self):
        assert requests.get(f"{API}/reports/logo").status_code in (401, 403)

    def test_photos_data_uris(self, h):
        assert CREATED, "needs gps photo"
        paths = [CREATED[0][1], "cogepapp/uploads/nonexistent.jpg"]
        r = requests.post(f"{API}/reports/photos", headers=h, json={"paths": paths})
        assert r.status_code == 200
        out = r.json()
        assert len(out) == 1 and out[0]["path"] == CREATED[0][1]
        assert out[0]["data_uri"].startswith("data:image/jpeg;base64,")

    def test_photos_max12(self, h):
        r = requests.post(f"{API}/reports/photos", headers=h, json={"paths": [f"p{i}" for i in range(13)]})
        assert r.status_code == 422


# --- Fiber Tools reference removal ---
class TestNoFiberTools:
    def test_cabinets_clean(self, na_cab):
        for c in na_cab:
            assert "fiber tools" not in str(c).lower(), c["code"]

    def test_imported_created_by(self, na_cab):
        names = {c.get("created_by_name") for c in na_cab}
        assert "Import" in names, names

    def test_ribattiture_clean(self, h):
        r = requests.get(f"{API}/ribattiture", headers=h)
        assert r.status_code == 200
        assert "fiber tools" not in r.text.lower()


# --- FiberCop CRO/CNO import ---
class TestFiberCopImport:
    def test_cro(self, h):
        r = requests.get(f"{API}/cabinets", params={"q": "AGRIITA005S"}, headers=h)
        assert r.status_code == 200
        c = [x for x in r.json() if x["code"] == "AGRIITA005S"]
        assert c, r.json()[:2]
        assert c[0]["type"] == "CRO" and c[0]["operator"] == "FiberCop" and c[0]["region"] == "Sicilia"

    def test_cno(self, h):
        r = requests.get(f"{API}/cabinets", params={"q": "07100I/301"}, headers=h)
        assert r.status_code == 200
        items = r.json()
        assert items and all(x["type"] == "CNO" for x in items if "07100I/301" in x["code"])

    def test_type_filter_cro(self, h):
        r = requests.get(f"{API}/cabinets", params={"type": "CRO", "limit": 5}, headers=h)
        assert r.status_code == 200 and r.json() and all(x["type"] == "CRO" for x in r.json())

    def test_stats_ok(self, h):
        r = requests.get(f"{API}/stats", headers=h)
        assert r.status_code == 200
