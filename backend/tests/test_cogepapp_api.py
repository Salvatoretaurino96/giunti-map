"""CogepappGiuntisti API regression tests: auth, cabinets, splices, photos, interventions, stats."""
import io
import os
import uuid

import pytest
import requests

BASE_URL = (os.environ.get("EXPO_PUBLIC_BACKEND_URL") or os.environ.get("EXPO_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
DEMO = {"email": "demo@cogepapp.it", "password": "Demo1234!"}

# Minimal valid 1x1 JPEG
JPEG = bytes.fromhex(
    "ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720"
    "222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405"
    "060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282"
    "090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495"
    "969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008"
    "010100003f00fbd3ffd9"
)


def _login(creds):
    r = requests.post(f"{API}/auth/login", json=creds, timeout=30)
    return r


@pytest.fixture(scope="module")
def demo_h():
    r = _login(DEMO)
    if r.status_code != 200:
        pytest.skip(f"demo login failed {r.status_code}")
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def other_user():
    email = f"test_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"name": "TEST_User", "email": email, "password": "Test1234!", "company": "TEST_Co"}, timeout=30)
    assert r.status_code == 201, r.text
    d = r.json()
    return {"email": email, "h": {"Authorization": f"Bearer {d['access_token']}"}, "id": d["user"]["id"]}


@pytest.fixture(scope="module")
def cabinet(demo_h):
    payload = {"code": "TEST_CAB_" + uuid.uuid4().hex[:5], "type": "ROE", "operator": "Open Fiber", "status": "attivo",
               "address": "TEST_Via Prova 1", "city": "TEST_City", "lat": 45.1, "lng": 9.1, "fiber_count": 48, "tubes": 4}
    r = requests.post(f"{API}/cabinets", json=payload, headers=demo_h, timeout=30)
    assert r.status_code == 201, r.text
    cab = r.json()
    yield cab
    requests.delete(f"{API}/cabinets/{cab['id']}", headers=demo_h, timeout=30)


# --- Auth ---
class TestAuth:
    def test_login_demo(self):
        r = _login(DEMO)
        assert r.status_code == 200
        d = r.json()
        assert d["access_token"] and d["user"]["email"] == DEMO["email"]
        assert "password_hash" not in d["user"]

    def test_login_bad_password(self):
        r = _login({"email": DEMO["email"], "password": "wrongpass"})
        assert r.status_code == 401

    def test_register_duplicate(self, other_user):
        r = requests.post(f"{API}/auth/register", json={"name": "TEST_Dup", "email": other_user["email"], "password": "Test1234!"}, timeout=30)
        assert r.status_code == 409

    def test_me(self, other_user):
        r = requests.get(f"{API}/auth/me", headers=other_user["h"], timeout=30)
        assert r.status_code == 200 and r.json()["email"] == other_user["email"]

    def test_me_no_token(self):
        assert requests.get(f"{API}/auth/me", timeout=30).status_code == 401


# --- Cabinets ---
class TestCabinets:
    def test_list_and_filters(self, demo_h, cabinet):
        r = requests.get(f"{API}/cabinets", headers=demo_h, timeout=30)
        assert r.status_code == 200 and len(r.json()) >= 8
        r = requests.get(f"{API}/cabinets", params={"type": "PFP"}, headers=demo_h, timeout=30)
        assert r.status_code == 200 and r.json() and all(c["type"] == "PFP" for c in r.json())
        r = requests.get(f"{API}/cabinets", params={"q": cabinet["code"].lower()}, headers=demo_h, timeout=30)
        assert [c["id"] for c in r.json()] == [cabinet["id"]]

    def test_get_and_update(self, demo_h, cabinet, other_user):
        r = requests.get(f"{API}/cabinets/{cabinet['id']}", headers=demo_h, timeout=30)
        assert r.status_code == 200 and r.json()["code"] == cabinet["code"]
        upd = {k: cabinet[k] for k in ["code", "type", "operator", "address", "city", "lat", "lng"]}
        upd["notes"] = "TEST_updated"
        upd["status"] = "guasto"
        r = requests.put(f"{API}/cabinets/{cabinet['id']}", json=upd, headers=other_user["h"], timeout=30)
        assert r.status_code == 200
        g = requests.get(f"{API}/cabinets/{cabinet['id']}", headers=demo_h, timeout=30).json()
        assert g["notes"] == "TEST_updated" and g["status"] == "guasto"

    def test_validation(self, demo_h):
        r = requests.post(f"{API}/cabinets", json={"code": "", "type": "XXX", "operator": "Open Fiber", "address": "a", "lat": 100, "lng": 0}, headers=demo_h, timeout=30)
        assert r.status_code == 422

    def test_get_404(self, demo_h):
        assert requests.get(f"{API}/cabinets/nonexistent", headers=demo_h, timeout=30).status_code == 404

    def test_delete_forbidden_for_non_creator(self, cabinet, other_user):
        r = requests.delete(f"{API}/cabinets/{cabinet['id']}", headers=other_user["h"], timeout=30)
        assert r.status_code == 403

    def test_delete_by_creator(self, other_user):
        payload = {"code": "TEST_DEL", "type": "PTE", "operator": "FiberCop", "address": "TEST_x", "lat": 1, "lng": 1}
        cid = requests.post(f"{API}/cabinets", json=payload, headers=other_user["h"], timeout=30).json()["id"]
        assert requests.delete(f"{API}/cabinets/{cid}", headers=other_user["h"], timeout=30).status_code == 200
        assert requests.get(f"{API}/cabinets/{cid}", headers=other_user["h"], timeout=30).status_code == 404


# --- Splices ---
class TestSplices:
    def test_add_delete_splice(self, demo_h, cabinet):
        r = requests.post(f"{API}/cabinets/{cabinet['id']}/splices", json={"in_tube": 1, "in_fiber": 3, "out_tube": 2, "out_fiber": 3, "loss_db": 0.05}, headers=demo_h, timeout=30)
        assert r.status_code == 200
        sp = r.json()["splices"][-1]
        assert sp["in_fiber"] == 3 and sp["loss_db"] == 0.05
        r = requests.delete(f"{API}/cabinets/{cabinet['id']}/splices/{sp['id']}", headers=demo_h, timeout=30)
        assert r.status_code == 200 and all(s["id"] != sp["id"] for s in r.json()["splices"])

    def test_splice_validation(self, demo_h, cabinet):
        r = requests.post(f"{API}/cabinets/{cabinet['id']}/splices", json={"in_tube": 0, "in_fiber": 13, "out_tube": 1, "out_fiber": 1}, headers=demo_h, timeout=30)
        assert r.status_code == 422


# --- Photos ---
class TestPhotos:
    def test_upload_and_fetch(self, demo_h, cabinet):
        files = {"file": ("TEST_photo.jpg", io.BytesIO(JPEG), "image/jpeg")}
        r = requests.post(f"{API}/cabinets/{cabinet['id']}/photos", files=files, headers=demo_h, timeout=120)
        assert r.status_code == 200, r.text
        path = r.json()["photos"][-1]
        token = demo_h["Authorization"].split()[1]
        g = requests.get(f"{API}/files/{path}", params={"token": token}, timeout=60)
        assert g.status_code == 200 and g.headers["content-type"].startswith("image/jpeg") and g.content == JPEG
        assert requests.get(f"{API}/files/{path}", timeout=30).status_code == 401

    def test_upload_bad_type(self, demo_h, cabinet):
        files = {"file": ("x.txt", io.BytesIO(b"hello"), "text/plain")}
        r = requests.post(f"{API}/cabinets/{cabinet['id']}/photos", files=files, headers=demo_h, timeout=30)
        assert r.status_code == 400


# --- Interventions & stats ---
class TestInterventions:
    def test_crud_and_filters(self, demo_h, cabinet, other_user):
        body = {"cabinet_id": cabinet["id"], "kind": "collaudo", "description": "TEST_intervento", "fibers_spliced": 2, "measured_loss_db": 1.2, "wavelength_nm": 1550}
        r = requests.post(f"{API}/interventions", json=body, headers=other_user["h"], timeout=30)
        assert r.status_code == 201
        it = r.json()
        assert it["cabinet_code"] == cabinet["code"] and it["user_id"] == other_user["id"] and it["date"]
        lst = requests.get(f"{API}/interventions", params={"cabinet_id": cabinet["id"]}, headers=demo_h, timeout=30).json()
        assert it["id"] in [x["id"] for x in lst]
        mine = requests.get(f"{API}/interventions", params={"mine": "true"}, headers=other_user["h"], timeout=30).json()
        assert all(x["user_id"] == other_user["id"] for x in mine) and it["id"] in [x["id"] for x in mine]
        # only owner deletes
        assert requests.delete(f"{API}/interventions/{it['id']}", headers=demo_h, timeout=30).status_code == 403
        assert requests.delete(f"{API}/interventions/{it['id']}", headers=other_user["h"], timeout=30).status_code == 200
        assert requests.delete(f"{API}/interventions/{it['id']}", headers=other_user["h"], timeout=30).status_code == 404

    def test_intervention_bad_cabinet(self, demo_h):
        r = requests.post(f"{API}/interventions", json={"cabinet_id": "nope", "kind": "giunzione"}, headers=demo_h, timeout=30)
        assert r.status_code == 404

    def test_stats(self, demo_h):
        r = requests.get(f"{API}/stats", headers=demo_h, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert all(isinstance(d[k], int) for k in ["cabinets", "my_cabinets", "interventions", "my_interventions"])
        assert d["cabinets"] >= 8
