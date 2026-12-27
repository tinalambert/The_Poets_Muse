"""Iteration 6 backend tests: profile CRUD and no MongoDB _id leakage."""
import os
import pytest
from conftest import new_client

BASE_URL = os.environ["API_URL"]  # set by conftest.py
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def client():
    return new_client()


# ---------- Profile ----------
class TestProfile:
    def test_get_profile_defaults_or_existing(self, client):
        r = client.get(f"{API}/profile", timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert "handle" in d and "commission_url" in d and "watermark_enabled" in d
        assert "_id" not in d
        assert isinstance(d["handle"], str)
        assert isinstance(d["commission_url"], str)
        assert isinstance(d["watermark_enabled"], bool)

    def test_put_profile_full_and_handle_strip(self, client):
        payload = {
            "handle": "@poetone_test_very_long_handle_that_should_be_cut_off_here_because_forty_chars",
            "commission_url": "https://example.com/poet",
            "watermark_enabled": True,
        }
        r = client.put(f"{API}/profile", json=payload, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert "_id" not in d
        # strip leading @, truncate to 40
        assert not d["handle"].startswith("@")
        assert len(d["handle"]) <= 40
        assert d["commission_url"] == "https://example.com/poet"
        assert d["watermark_enabled"] is True

    def test_put_profile_partial_keeps_other_fields(self, client):
        # Set baseline
        client.put(f"{API}/profile", json={
            "handle": "baseline_handle",
            "commission_url": "https://base.example.com",
            "watermark_enabled": True,
        }, timeout=20)
        # Send only watermark flag
        r = client.put(f"{API}/profile", json={"watermark_enabled": False}, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["watermark_enabled"] is False
        assert d["handle"] == "baseline_handle"
        assert d["commission_url"] == "https://base.example.com"
        # GET confirm persistence
        g = client.get(f"{API}/profile", timeout=20).json()
        assert g["handle"] == "baseline_handle"
        assert g["commission_url"] == "https://base.example.com"
        assert g["watermark_enabled"] is False


# ---------- Regression smoke ----------
class TestRegression:
    def test_root(self, client):
        r = client.get(f"{API}/", timeout=20)
        assert r.status_code == 200
        assert "Poet" in r.json().get("message", "")

    def test_history_no_id(self, client):
        r = client.get(f"{API}/prompts/history", timeout=20)
        assert r.status_code == 200
        for p in r.json()[:5]:
            assert "_id" not in p

    def test_favorites_no_id(self, client):
        r = client.get(f"{API}/prompts/favorites", timeout=20)
        assert r.status_code == 200
        for p in r.json()[:5]:
            assert "_id" not in p

    def test_stats(self, client):
        r = client.get(f"{API}/stats", timeout=20)
        assert r.status_code == 200
        d = r.json()
        for k in ("current_streak", "longest_streak", "poems_written"):
            assert k in d
