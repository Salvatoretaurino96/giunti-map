# Foto GPS feature tests: nearest PFS, reverse geocode, stamped GPS photo upload
import io
import os
import time

import pytest
import requests
from PIL import Image

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
LAT, LNG = 40.8694, 14.3325
SAMPLE = "/tmp/clean.jpg"
CREATED = []  # (cabinet_id, path)


@pytest.fixture(scope="module")
def token():
    r = requests.post(f"{API}/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return r.json()["access_token"]


@pytest.fixture(scope="module")
def h(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module", autouse=True)
def cleanup(h):
    yield
    # remove only the photos we pushed, by exact path
    from dotenv import dotenv_values
    from pymongo import MongoClient
    env = dotenv_values("/app/backend/.env")
    db = MongoClient(env["MONGO_URL"])[env["DB_NAME"]]
    for cid, path in CREATED:
        if cid:
            r = db.cabinets.update_one({"id": cid}, {"$pull": {"photos": path}})
            print("cleanup pull", cid, path, r.modified_count)
        db.files.delete_one({"path": path})


def _jpeg():
    with open(SAMPLE, "rb") as f:
        return f.read()


# Nearest
class TestNearest:
    def test_nearest_sorted(self, h):
        t = time.time()
        r = requests.get(f"{API}/cabinets/nearest", params={"lat": LAT, "lng": LNG, "type": "PFS", "limit": 5}, headers=h)
        print("nearest time", round(time.time() - t, 2))
        assert r.status_code == 200
        d = r.json()
        print(d)
        assert len(d) == 5
        ds = [x["distance_m"] for x in d]
        assert ds == sorted(ds)
        assert all(x["type"] == "PFS" for x in d)
        assert "_id" not in d[0]
        assert d[0]["code"].endswith("05E13") or "05E13" in d[0]["code"]
        assert d[0]["distance_m"] <= 10

    def test_nearest_unauth(self):
        r = requests.get(f"{API}/cabinets/nearest", params={"lat": LAT, "lng": LNG})
        assert r.status_code in (401, 403)

    def test_nearest_bad_lat(self, h):
        r = requests.get(f"{API}/cabinets/nearest", params={"lat": 200, "lng": LNG}, headers=h)
        assert r.status_code == 422

    def test_nearest_remote_location(self, h):
        # far from any point (sea) -> should still return or empty without error
        r = requests.get(f"{API}/cabinets/nearest", params={"lat": 0.0, "lng": 0.0, "limit": 3}, headers=h)
        assert r.status_code == 200
        assert isinstance(r.json(), list)


# Reverse geocode
class TestGeocode:
    def test_reverse(self, h):
        r = requests.get(f"{API}/geocode/reverse", params={"lat": LAT, "lng": LNG}, headers=h)
        assert r.status_code == 200
        print("address:", r.json())
        assert isinstance(r.json()["address"], str)

    def test_reverse_unauth(self):
        r = requests.get(f"{API}/geocode/reverse", params={"lat": LAT, "lng": LNG})
        assert r.status_code in (401, 403)


# GPS photo upload + stamping
class TestGpsPhoto:
    def _near_id(self, h):
        r = requests.get(f"{API}/cabinets/nearest", params={"lat": LAT, "lng": LNG, "limit": 1}, headers=h)
        return r.json()[0]

    def test_upload_with_cabinet(self, h, token):
        cab = self._near_id(h)
        data = {"lat": str(LAT), "lng": str(LNG), "address": "TEST_Via Roma 1, 80100 Napoli (NA)", "taken_at": "01/12/2026   10:30", "cabinet_id": cab["id"]}
        r = requests.post(f"{API}/photos/gps", headers=h, data=data, files={"file": ("t.jpg", _jpeg(), "image/jpeg")})
        assert r.status_code == 200, r.text
        body = r.json()
        CREATED.append((cab["id"], body["path"]))
        assert body["cabinet_id"] == cab["id"]
        assert body["path"].endswith(".jpg")
        # download via token query
        f = requests.get(f"{API}/files/{body['path']}", params={"token": token})
        assert f.status_code == 200
        assert f.headers["content-type"].startswith("image/jpeg")
        img = Image.open(io.BytesIO(f.content))
        img.save("/tmp/TEST_stamped_with_cab.jpg")
        print("stamped size", img.size)
        # appended to cabinet photos
        c = requests.get(f"{API}/cabinets/{cab['id']}", headers=h).json()
        assert body["path"] in c.get("photos", [])

    def test_upload_without_cabinet(self, h, token):
        data = {"lat": str(LAT), "lng": str(LNG), "address": "", "taken_at": "01/12/2026   10:31"}
        r = requests.post(f"{API}/photos/gps", headers=h, data=data, files={"file": ("t.jpg", _jpeg(), "image/jpeg")})
        assert r.status_code == 200, r.text
        body = r.json()
        CREATED.append((None, body["path"]))
        assert body["cabinet_id"] is None
        f = requests.get(f"{API}/files/{body['path']}", params={"token": token})
        assert f.status_code == 200
        Image.open(io.BytesIO(f.content)).save("/tmp/TEST_stamped_no_cab.jpg")

    def test_unknown_cabinet_id(self, h):
        data = {"lat": str(LAT), "lng": str(LNG), "taken_at": "x", "cabinet_id": "does-not-exist"}
        r = requests.post(f"{API}/photos/gps", headers=h, data=data, files={"file": ("t.jpg", _jpeg(), "image/jpeg")})
        print("unknown cab", r.status_code, r.text)
        if r.status_code == 200:
            CREATED.append((None, r.json()["path"]))
            assert r.json()["cabinet_id"] is None

    def test_bad_content_type(self, h):
        data = {"lat": str(LAT), "lng": str(LNG), "taken_at": "x"}
        r = requests.post(f"{API}/photos/gps", headers=h, data=data, files={"file": ("t.txt", b"hello", "text/plain")})
        assert r.status_code == 400

    def test_corrupt_image(self, h):
        data = {"lat": str(LAT), "lng": str(LNG), "taken_at": "x"}
        r = requests.post(f"{API}/photos/gps", headers=h, data=data, files={"file": ("t.jpg", b"notanimage", "image/jpeg")})
        assert r.status_code == 400

    def test_unauth(self):
        data = {"lat": str(LAT), "lng": str(LNG), "taken_at": "x"}
        r = requests.post(f"{API}/photos/gps", data=data, files={"file": ("t.jpg", _jpeg(), "image/jpeg")})
        assert r.status_code == 401

    def test_missing_fields(self, h):
        r = requests.post(f"{API}/photos/gps", headers=h, files={"file": ("t.jpg", _jpeg(), "image/jpeg")})
        assert r.status_code == 422

    def test_file_no_token(self, h):
        if not CREATED:
            pytest.skip("no file")
        r = requests.get(f"{API}/files/{CREATED[0][1]}")
        assert r.status_code == 401
