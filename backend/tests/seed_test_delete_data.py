# Helper: creates a TEST_ cabinet with 2 splices + 1 intervention for UI two-tap-delete tests; `cleanup <id>` deletes it
import os, sys, json, uuid, requests

API = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"
tok = requests.post(f"{API}/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"}).json()["access_token"]
H = {"Authorization": f"Bearer {tok}"}

if len(sys.argv) > 2 and sys.argv[1] == "cleanup":
    print(requests.delete(f"{API}/cabinets/{sys.argv[2]}", headers=H).status_code)
    sys.exit(0)

cab = requests.post(f"{API}/cabinets", headers=H, json={"code": "TEST_DEL_" + uuid.uuid4().hex[:4].upper(), "type": "ROE", "operator": "Open Fiber",
      "status": "attivo", "address": "TEST_Via Prova 2", "city": "TEST_City", "lat": 45.2, "lng": 9.2, "fiber_count": 24, "tubes": 2}).json()
for f in (1, 2):
    c = requests.post(f"{API}/cabinets/{cab['id']}/splices", headers=H, json={"in_tube": 1, "in_fiber": f, "out_tube": 2, "out_fiber": f, "loss_db": 0.05}).json()
iv = requests.post(f"{API}/interventions", headers=H, json={"cabinet_id": cab["id"], "kind": "giunzione", "description": "TEST_intervento"}).json()
print(json.dumps({"cab": cab["id"], "code": cab["code"], "splices": [s["id"] for s in c["splices"]], "iv": iv.get("id")}))
