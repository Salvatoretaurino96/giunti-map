# Iteration 7: reverse geocode fallback to nearest point, GPS photo lat/lng range validation
import io
import os

import pytest
import requests
from PIL import Image

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


def _jpeg():
    b = io.BytesIO()
    Image.new("RGB", (64, 48), (40, 120, 200)).save(b, "JPEG")
    return b.getvalue()


@pytest.fixture(scope="module")
def h():
    r = requests.post(f"{API}/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"})
    if r.status_code != 200:
        pytest.skip("login failed")
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def agri(h):
    r = requests.get(f"{API}/cabinets", params={"q": "AGRIITA005S", "limit": 5}, headers=h)
    assert r.status_code == 200
    items = [c for c in r.json() if c["code"] == "AGRIITA005S"]
    assert items, "AGRIITA005S not found"
    full = requests.get(f"{API}/cabinets/{items[0]['id']}", headers=h).json()
    assert full.get("lat") is not None and full.get("lng") is not None
    return full


# --- Reverse geocode ---
class TestReverseGeocode:
    def test_near_known_point_returns_address(self, h, agri):
        r = requests.get(f"{API}/geocode/reverse", params={"lat": agri["lat"] + 0.0003, "lng": agri["lng"]}, headers=h, timeout=30)
        assert r.status_code == 200, r.text
        addr = r.json()["address"]
        print("ADDR:", addr, "| cab address:", agri.get("address"), agri.get("city"))
        assert isinstance(addr, str) and addr.strip()

    def test_requires_auth(self):
        r = requests.get(f"{API}/geocode/reverse", params={"lat": 40.0, "lng": 14.0})
        assert r.status_code in (401, 403)

    def test_invalid_lat(self, h):
        r = requests.get(f"{API}/geocode/reverse", params={"lat": 200, "lng": 14.0}, headers=h)
        assert r.status_code == 422

    def test_middle_of_sea_returns_string(self, h):
        r = requests.get(f"{API}/geocode/reverse", params={"lat": 39.5, "lng": 12.0}, headers=h, timeout=30)
        assert r.status_code == 200
        assert isinstance(r.json()["address"], str)


# --- GPS photo validation ---
class TestGpsValidation:
    @pytest.mark.parametrize("lat,lng", [("200", "14.0"), ("-91", "14.0"), ("40.0", "181"), ("40.0", "-500")])
    def test_out_of_range_rejected(self, h, lat, lng):
        r = requests.post(f"{API}/photos/gps", headers=h, files={"file": ("t.jpg", _jpeg(), "image/jpeg")},
                          data={"taken_at": "01/12/2026 10:00", "lat": lat, "lng": lng, "address": "TEST_"})
        assert r.status_code == 422, r.text
