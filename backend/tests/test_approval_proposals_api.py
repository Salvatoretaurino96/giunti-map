# User approval flow (pending/approve/reject) + position proposals (new/edit, photos, admin review) tests
import io
import os
import uuid

import pytest
import requests
from PIL import Image
from pymongo import MongoClient

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
OWNER = "salvatoretaurino1603@blu.it"
TAG = uuid.uuid4().hex[:6].upper()
CREATED = {"users": [], "proposals": [], "cabinets": []}
S = {}


def mongo():
    env = dict(l.strip().split("=", 1) for l in open("/app/backend/.env") if "=" in l)
    return MongoClient(env["MONGO_URL"].strip('"'))[env["DB_NAME"].strip('"')]


def hdr(tok):
    return {"Authorization": f"Bearer {tok}"}


def register(prefix="test"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    r = requests.post(f"{API}/auth/register", json={"name": f"TEST_{prefix}", "email": email, "password": "Test1234!", "company": "TEST"})
    assert r.status_code == 201, r.text
    d = r.json()
    CREATED["users"].append(d["user"]["id"])
    return d


def jpeg():
    b = io.BytesIO()
    Image.new("RGB", (64, 64), (200, 30, 30)).save(b, "JPEG")
    return b.getvalue()


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    db = mongo()
    for cid in CREATED["cabinets"]:
        db.cabinets.delete_one({"id": cid})
        db.files.delete_many({"cabinet_id": cid})
    for pid in CREATED["proposals"]:
        db.proposals.delete_one({"id": pid})
        db.files.delete_many({"proposal_id": pid})
    for uid in CREATED["users"]:
        db.users.delete_one({"id": uid})


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{API}/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"})
    if r.status_code != 200:
        pytest.skip("admin login failed")
    return hdr(r.json()["access_token"])


# --- Approval flow ---
class TestApproval:
    def test_register_pending(self):
        d = register("pend")
        assert d["user"]["status"] == "pending" and d["user"]["is_admin"] is False
        S["pend"] = d

    def test_pending_blocked(self):
        h = hdr(S["pend"]["access_token"])
        me = requests.get(f"{API}/auth/me", headers=h)
        assert me.status_code == 200 and me.json()["status"] == "pending"
        for ep in ("/stats", "/cabinets?limit=1", "/files/some/path.jpg", "/proposals", "/admin/users"):
            r = requests.get(f"{API}{ep}", headers=h)
            assert r.status_code == 403, f"{ep} -> {r.status_code}"
        r = requests.get(f"{API}/files/x.jpg?token={S['pend']['access_token']}")
        assert r.status_code == 403

    def test_admin_lists_pending_and_counts(self, admin):
        r = requests.get(f"{API}/admin/users?status=pending", headers=admin)
        assert r.status_code == 200
        ids = [u["id"] for u in r.json()]
        assert S["pend"]["user"]["id"] in ids
        assert all("password_hash" not in u and "_id" not in u for u in r.json())
        c = requests.get(f"{API}/admin/pending-counts", headers=admin).json()
        assert isinstance(c["users"], int) and c["users"] >= 1 and isinstance(c["proposals"], int)
        assert requests.get(f"{API}/admin/users?status=bogus", headers=admin).status_code == 422

    def test_approve_user(self, admin):
        uid = S["pend"]["user"]["id"]
        r = requests.post(f"{API}/admin/users/{uid}/approve", headers=admin)
        assert r.status_code == 200 and r.json()["status"] == "approved"
        h = hdr(S["pend"]["access_token"])
        assert requests.get(f"{API}/stats", headers=h).status_code == 200
        assert requests.get(f"{API}/auth/me", headers=h).json()["status"] == "approved"
        ids = [u["id"] for u in requests.get(f"{API}/admin/users?status=approved", headers=admin).json()]
        assert uid in ids
        # approved non-admin is still forbidden on admin endpoints
        assert requests.get(f"{API}/admin/users", headers=h).status_code == 403
        assert requests.post(f"{API}/admin/users/{uid}/approve", headers=h).status_code == 403
        assert requests.get(f"{API}/admin/pending-counts", headers=h).status_code == 403

    def test_reject_user(self, admin):
        d = register("rej")
        r = requests.post(f"{API}/admin/users/{d['user']['id']}/reject", headers=admin)
        assert r.status_code == 200 and r.json()["status"] == "rejected"
        h = hdr(d["access_token"])
        assert requests.get(f"{API}/stats", headers=h).status_code == 403
        assert requests.get(f"{API}/auth/me", headers=h).json()["status"] == "rejected"
        ids = [u["id"] for u in requests.get(f"{API}/admin/users?status=rejected", headers=admin).json()]
        assert d["user"]["id"] in ids

    def test_admin_status_immutable_and_404(self, admin):
        me = requests.get(f"{API}/auth/me", headers=admin).json()
        assert requests.post(f"{API}/admin/users/{me['id']}/reject", headers=admin).status_code == 400
        assert requests.post(f"{API}/admin/users/nope-{TAG}/approve", headers=admin).status_code == 404

    def test_owner_email_becomes_admin(self):
        db = mongo()
        if db.users.find_one({"email": OWNER}):
            pytest.skip("owner already registered")
        r = requests.post(f"{API}/auth/register", json={"name": "TEST_owner", "email": OWNER.upper(), "password": "TestOwner123!"})
        assert r.status_code == 201, r.text
        u = r.json()["user"]
        CREATED["users"].append(u["id"])  # removed at teardown so the real owner can register
        assert u["is_admin"] is True and u["status"] == "approved"
        assert requests.get(f"{API}/admin/pending-counts", headers=hdr(r.json()["access_token"])).status_code == 200


# --- Proposals ---
class TestProposals:
    def test_create_new_and_validation(self, admin):
        if "pend" not in S:
            pytest.skip("needs approved user")
        h = hdr(S["pend"]["access_token"])
        S["code"] = f"TEST_PROP_{TAG}"
        body = {"kind": "new", "code": S["code"].lower(), "type": "PTE", "operator": "Open Fiber", "address": "TEST via Roma 1",
                "city": "Napoli", "lat": 40.85, "lng": 14.26, "accuracy_m": 5, "notes": "TEST nota"}
        r = requests.post(f"{API}/proposals", json=body, headers=h)
        assert r.status_code == 201, r.text
        p = r.json()
        CREATED["proposals"].append(p["id"])
        assert p["status"] == "pending" and p["code"] == S["code"] and p["cabinet_id"] is None and p["photos"] == []
        S["p_new"] = p["id"]
        # existing code -> 409
        existing = requests.get(f"{API}/cabinets?limit=1", headers=h).json()[0]
        S["existing"] = existing
        r = requests.post(f"{API}/proposals", json={**body, "code": existing["code"]}, headers=h)
        assert r.status_code == 409
        # edit w/o cabinet_id -> 400 ; bad cabinet -> 404 ; bad lat -> 422
        assert requests.post(f"{API}/proposals", json={**body, "kind": "edit"}, headers=h).status_code == 400
        assert requests.post(f"{API}/proposals", json={**body, "kind": "edit", "cabinet_id": "nope"}, headers=h).status_code == 404
        assert requests.post(f"{API}/proposals", json={**body, "lat": 100}, headers=h).status_code == 422

    def test_photo_upload(self):
        h = hdr(S["pend"]["access_token"])
        r = requests.post(f"{API}/proposals/{S['p_new']}/photos", headers=h, files={"file": ("a.jpg", jpeg(), "image/jpeg")})
        assert r.status_code == 200, r.text
        assert len(r.json()["photos"]) == 1
        S["photo"] = r.json()["photos"][0]
        bad = requests.post(f"{API}/proposals/{S['p_new']}/photos", headers=h, files={"file": ("a.txt", b"hi", "text/plain")})
        assert bad.status_code == 400

    def test_list_and_get(self, admin):
        h = hdr(S["pend"]["access_token"])
        mine = requests.get(f"{API}/proposals?mine=true", headers=h).json()
        assert [p["id"] for p in mine] == [S["p_new"]]
        assert any(p["id"] == S["p_new"] for p in requests.get(f"{API}/proposals?status=pending", headers=admin).json())
        assert not any(p["id"] == S["p_new"] for p in requests.get(f"{API}/proposals?status=approved", headers=admin).json())
        g = requests.get(f"{API}/proposals/{S['p_new']}", headers=admin)
        assert g.status_code == 200 and g.json()["photos"] == [S["photo"]]
        # admin can fetch proposal photo
        f = requests.get(f"{API}/files/{S['photo']}", headers=admin)
        assert f.status_code == 200 and f.headers["content-type"].startswith("image/")

    def test_other_user_cannot_see(self, admin):
        d = register("other")
        requests.post(f"{API}/admin/users/{d['user']['id']}/approve", headers=admin)
        h = hdr(d["access_token"])
        S["other"] = h
        assert requests.get(f"{API}/proposals/{S['p_new']}", headers=h).status_code == 404
        assert requests.get(f"{API}/proposals", headers=h).json() == []
        assert requests.post(f"{API}/admin/proposals/{S['p_new']}/approve", json={}, headers=h).status_code == 403
        assert requests.post(f"{API}/proposals/{S['p_new']}/photos", headers=h,
                             files={"file": ("a.jpg", jpeg(), "image/jpeg")}).status_code == 404

    def test_not_in_map_before_approval(self, admin):
        r = requests.get(f"{API}/cabinets?q={S['code']}", headers=admin)
        assert r.status_code == 200 and not any(c["code"] == S["code"] for c in r.json())

    def test_approve_new_creates_cabinet(self, admin):
        r = requests.post(f"{API}/admin/proposals/{S['p_new']}/approve", json={"note": "ok"}, headers=admin)
        assert r.status_code == 200, r.text
        p = r.json()
        assert p["status"] == "approved" and p["cabinet_id"] and p["reviewed_by_name"] and p["review_note"] == "ok"
        CREATED["cabinets"].append(p["cabinet_id"])
        cab = requests.get(f"{API}/cabinets/{p['cabinet_id']}", headers=admin).json()
        assert cab["code"] == S["code"] and cab["lat"] == 40.85 and cab["photos"] == [S["photo"]] and cab["source"] == "Proposta"
        assert "TEST nota" in cab["notes"]
        assert any(c["id"] == cab["id"] for c in requests.get(f"{API}/cabinets?q={S['code']}", headers=admin).json())
        S["cab"] = cab
        assert requests.post(f"{API}/admin/proposals/{S['p_new']}/approve", json={}, headers=admin).status_code == 400
        assert requests.post(f"{API}/admin/proposals/{S['p_new']}/reject", json={}, headers=admin).status_code == 400

    def test_edit_proposal_approve_updates(self, admin):
        h = hdr(S["pend"]["access_token"])
        cab = S["cab"]
        body = {"kind": "edit", "cabinet_id": cab["id"], "code": cab["code"], "type": cab["type"], "operator": cab["operator"],
                "address": "TEST via Nuova 2", "city": "Napoli", "lat": 40.86, "lng": 14.27, "notes": "spostato"}
        r = requests.post(f"{API}/proposals", json=body, headers=h)
        assert r.status_code == 201, r.text
        p = r.json()
        CREATED["proposals"].append(p["id"])
        assert p["original"]["lat"] == 40.85 and p["original"]["address"] == "TEST via Roma 1"
        up = requests.post(f"{API}/proposals/{p['id']}/photos", headers=h, files={"file": ("b.png", _png(), "image/png")})
        assert up.status_code == 200
        # before approval cabinet unchanged
        assert requests.get(f"{API}/cabinets/{cab['id']}", headers=admin).json()["lat"] == 40.85
        ap = requests.post(f"{API}/admin/proposals/{p['id']}/approve", json={}, headers=admin)
        assert ap.status_code == 200, ap.text
        c2 = requests.get(f"{API}/cabinets/{cab['id']}", headers=admin).json()
        assert c2["lat"] == 40.86 and c2["address"] == "TEST via Nuova 2" and len(c2["photos"]) == 2
        assert "spostato" in c2["notes"]

    def test_reject_with_note(self, admin):
        h = hdr(S["pend"]["access_token"])
        body = {"kind": "new", "code": f"TEST_REJ_{TAG}", "type": "ROE", "address": "TEST x", "lat": 41.0, "lng": 14.0}
        p = requests.post(f"{API}/proposals", json=body, headers=h).json()
        CREATED["proposals"].append(p["id"])
        r = requests.post(f"{API}/admin/proposals/{p['id']}/reject", json={"note": "posizione errata"}, headers=admin)
        assert r.status_code == 200 and r.json()["status"] == "rejected" and r.json()["review_note"] == "posizione errata"
        assert requests.post(f"{API}/admin/proposals/{p['id']}/approve", json={}, headers=admin).status_code == 400
        assert not requests.get(f"{API}/cabinets?q=TEST_REJ_{TAG}", headers=admin).json()
        # photos on rejected proposal not allowed
        assert requests.post(f"{API}/proposals/{p['id']}/photos", headers=h,
                             files={"file": ("a.jpg", jpeg(), "image/jpeg")}).status_code == 400
        mine = requests.get(f"{API}/proposals?mine=true&status=rejected", headers=h).json()
        assert [x["id"] for x in mine] == [p["id"]]


def _png():
    b = io.BytesIO()
    Image.new("RGB", (32, 32), (0, 0, 255)).save(b, "PNG")
    return b.getvalue()
