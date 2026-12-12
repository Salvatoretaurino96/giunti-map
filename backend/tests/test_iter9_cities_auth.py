# Iteration 9: city clean-up regression (fix_cities.py rerun) via public API
import os

import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", os.environ.get("EXPO_BACKEND_URL")).rstrip("/")


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    r = sess.post(f"{BASE_URL}/api/auth/login", json={"email": "demo@cogepapp.it", "password": "Demo1234!"})
    if r.status_code != 200:
        pytest.skip("login failed")
    sess.headers.update({"Authorization": f"Bearer {r.json()['access_token']}"})
    return sess


def _get(s, code):
    d = s.get(f"{BASE_URL}/api/cabinets", params=dict(q=code, limit=50)).json()
    return next(x for x in d if x["code"] == code)


# City fixes requested by user
class TestCityFixes:
    def test_na01_05e42_volla(self, s):
        c = _get(s, "NA_01/05E42")
        assert c["city"] == "Volla" and c["operator"] == "Open Fiber"

    def test_01105a_207_aosta(self, s):
        c = _get(s, "01105A/207")
        assert c["city"] == "Aosta" and c["operator"] == "FiberCop"

    @pytest.mark.parametrize("code,bad", [("MSAGA", "In Lunigiana"), ("LTAIA", "Di Latina")])
    def test_truncated_cities_gone(self, s, code, bad):
        assert _get(s, code)["city"] != bad

    def test_address_placeholder_not_duplicating_city(self, s):
        for code in ("NA_01/05E42", "NA_01/16E13", "CSEYB"):
            c = _get(s, code)
            assert c["address"] == "Indirizzo non indicato", c

    def test_no_bari_in_napoli_province(self, s):
        d = s.get(f"{BASE_URL}/api/cabinets", params=dict(q="NA_01", operator="Open Fiber", limit=200)).json()
        assert d and not any(x["city"] == "Bari" for x in d)


# Map singular/plural depends on total; check a 1-point bbox exists
class TestMapSingle:
    def test_single_point_bbox(self, s):
        bb = dict(min_lat=40.8724, max_lat=40.8726, min_lng=14.3337, max_lng=14.3340, operator="Open Fiber")
        r = s.get(f"{BASE_URL}/api/cabinets/map", params=bb).json()
        assert r["total"] == 1 and r["points"][0]["code"] == "NA_01/16E13"
