"""Poet's Muse Iteration 2 backend tests — stats, streaks, drafts."""
import os
import pytest
import requests
from datetime import date

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://prompt-poet-1.preview.emergentagent.com").rstrip("/")


@pytest.fixture(scope="module")
def api():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module", autouse=True)
def reset_collections(api):
    """Reset stats + drafts for deterministic streak tests via a quick admin-less reset.
    We don't have admin endpoints; we just clear drafts via DELETE per-id and rely on
    test ordering. For stats we will use a PyMongo direct reset.
    """
    try:
        from pymongo import MongoClient
        mongo_url = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
        db_name = os.environ.get("DB_NAME", "test_database")
        c = MongoClient(mongo_url)
        c[db_name].stats.delete_many({})
        c[db_name].drafts.delete_many({})
        c.close()
    except Exception as e:
        print(f"Reset warning: {e}")
    yield


# ---------- Stats ----------
class TestStats:
    def test_stats_empty_initial(self, api):
        r = api.get(f"{BASE_URL}/api/stats")
        assert r.status_code == 200
        d = r.json()
        assert "_id" not in d
        assert d["current_streak"] == 0
        assert d["longest_streak"] == 0
        assert d["poems_written"] == 0
        assert d["last_activity_date"] is None

    def test_generate_bumps_streak_to_1(self, api):
        r = api.post(f"{BASE_URL}/api/prompts/generate", json={"category": "whimsical"})
        assert r.status_code == 200
        pid = r.json()["id"]
        assert "_id" not in r.json()

        s = api.get(f"{BASE_URL}/api/stats").json()
        assert s["current_streak"] == 1
        assert s["longest_streak"] >= 1
        assert s["last_activity_date"] == date.today().isoformat()
        assert s["poems_written"] == 0
        # stash pid for next tests
        pytest.shared_prompt_id = pid


# ---------- Drafts ----------
class TestDrafts:
    def test_get_empty_draft(self, api):
        pid = pytest.shared_prompt_id
        r = api.get(f"{BASE_URL}/api/drafts/{pid}")
        assert r.status_code == 200
        d = r.json()
        assert "_id" not in d
        assert d["prompt_id"] == pid
        assert d["text"] == ""
        assert d["word_count"] == 0

    def test_put_draft_first_time_increments_poems(self, api):
        pid = pytest.shared_prompt_id
        text = "Roses are red violets are blue testing drafts coverage through and through"
        r = api.put(f"{BASE_URL}/api/drafts/{pid}", json={"text": text})
        assert r.status_code == 200
        d = r.json()
        assert "_id" not in d
        assert d["text"] == text
        assert d["word_count"] == len(text.split())

        s = api.get(f"{BASE_URL}/api/stats").json()
        assert s["poems_written"] == 1, f"Expected poems_written=1, got {s}"

    def test_put_draft_edit_does_not_increment_poems(self, api):
        pid = pytest.shared_prompt_id
        r = api.put(f"{BASE_URL}/api/drafts/{pid}", json={"text": "shorter edited text"})
        assert r.status_code == 200
        assert r.json()["word_count"] == 3

        s = api.get(f"{BASE_URL}/api/stats").json()
        assert s["poems_written"] == 1, "poems_written must not increment on edit"

    def test_get_persisted_draft(self, api):
        pid = pytest.shared_prompt_id
        r = api.get(f"{BASE_URL}/api/drafts/{pid}")
        assert r.status_code == 200
        assert r.json()["text"] == "shorter edited text"

    def test_list_drafts_sorted_newest(self, api):
        # create another prompt + draft
        pr = api.post(f"{BASE_URL}/api/prompts/generate", json={"category": "romantic"}).json()
        pid2 = pr["id"]
        api.put(f"{BASE_URL}/api/drafts/{pid2}", json={"text": "second draft"})

        r = api.get(f"{BASE_URL}/api/drafts")
        assert r.status_code == 200
        drafts = r.json()
        assert len(drafts) >= 2
        assert all("_id" not in d for d in drafts)
        # sorted newest first by updated_at desc
        updated = [d["updated_at"] for d in drafts]
        assert updated == sorted(updated, reverse=True)

    def test_delete_draft(self, api):
        pid = pytest.shared_prompt_id
        r = api.delete(f"{BASE_URL}/api/drafts/{pid}")
        assert r.status_code == 200
        assert r.json()["deleted"] == 1

        # verify gone -> get returns empty draft
        g = api.get(f"{BASE_URL}/api/drafts/{pid}").json()
        assert g["text"] == "" and g["word_count"] == 0


# ---------- Regression ----------
class TestRegression:
    def test_categories(self, api):
        r = api.get(f"{BASE_URL}/api/prompts/categories")
        assert r.status_code == 200
        keys = [c["key"] for c in r.json()["categories"]]
        assert "whimsical" in keys and "all" in keys

    def test_favorite_and_history_flow(self, api):
        p = api.post(f"{BASE_URL}/api/prompts/generate", json={"category": "milestone"}).json()
        # save favorite
        fr = api.post(f"{BASE_URL}/api/prompts/favorites", json={"prompt": p})
        assert fr.status_code == 200
        assert fr.json()["id"] == p["id"]
        # idempotent
        fr2 = api.post(f"{BASE_URL}/api/prompts/favorites", json={"prompt": p})
        assert fr2.status_code == 200

        favs = api.get(f"{BASE_URL}/api/prompts/favorites").json()
        assert any(f["id"] == p["id"] for f in favs)
        assert all("_id" not in f for f in favs)

        # remove
        dr = api.delete(f"{BASE_URL}/api/prompts/favorites/{p['id']}")
        assert dr.status_code == 200 and dr.json()["deleted"] == 1

        # history has it
        hist = api.get(f"{BASE_URL}/api/prompts/history").json()
        assert any(h["id"] == p["id"] for h in hist)
        assert all("_id" not in h for h in hist)
