"""Iteration 9 tests: MARK AS FINISHED / Completed / Chapbook-from-completed."""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://prompt-poet-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


@pytest.fixture(scope="module")
def prompt(s):
    """Generate a fresh prompt for this test module."""
    r = s.post(f"{API}/prompts/generate", json={"category": "whimsical"}, timeout=60)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "id" in data and "persona" in data and "scenario" in data
    yield data
    # teardown - best effort
    try:
        s.delete(f"{API}/drafts/{data['id']}")
        s.delete(f"{API}/prompts/history/{data['id']}")
    except Exception:
        pass


# --- /api/completed baseline
class TestCompletedEndpoint:
    def test_completed_list_returns_array_and_no_mongo_id(self, s):
        r = s.get(f"{API}/completed")
        assert r.status_code == 200
        data = r.json()
        assert isinstance(data, list)
        for row in data:
            assert "draft" in row and "prompt" in row
            # _id must be excluded from both draft and prompt snapshot
            assert "_id" not in row["draft"]
            if row["prompt"] is not None:
                assert "_id" not in row["prompt"]
            assert row["draft"].get("finished") is True


# --- finish on empty draft -> 400
class TestFinishEmpty:
    def test_finish_empty_draft_returns_400(self, s, prompt):
        # Ensure draft does not exist / empty
        s.delete(f"{API}/drafts/{prompt['id']}")
        r = s.post(f"{API}/drafts/{prompt['id']}/finish")
        assert r.status_code == 400, r.text


# --- finish happy path + persistence
class TestFinishFlow:
    def test_finish_then_completed_contains_it(self, s, prompt):
        pid = prompt["id"]
        # Write draft text
        r = s.put(f"{API}/drafts/{pid}", json={"text": "A tiny poem\nof three small lines\nstill whispering."})
        assert r.status_code == 200
        d = r.json()
        assert d["finished"] is False
        assert d["word_count"] > 0

        # Finish
        r = s.post(f"{API}/drafts/{pid}/finish")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["finished"] is True
        assert d["finished_at"] is not None
        # prompt_snapshot should be persisted (pulled from history)
        assert d.get("prompt_snapshot") is not None
        assert d["prompt_snapshot"].get("id") == pid

        # GET draft verifies persistence
        r = s.get(f"{API}/drafts/{pid}")
        assert r.status_code == 200
        assert r.json()["finished"] is True

        # In /completed
        r = s.get(f"{API}/completed")
        assert r.status_code == 200
        ids = [row["draft"]["prompt_id"] for row in r.json()]
        assert pid in ids

    def test_put_preserves_finished_flag(self, s, prompt):
        pid = prompt["id"]
        # Edit text
        r = s.put(f"{API}/drafts/{pid}", json={"text": "A tiny poem\nof three small lines\nstill whispering.\nAnd one more line."})
        assert r.status_code == 200
        assert r.json()["finished"] is True, "finished flag must be preserved on PUT"

    def test_completed_sorted_newest_first(self, s, prompt):
        r = s.get(f"{API}/completed")
        assert r.status_code == 200
        data = r.json()
        finished_ats = [row["draft"]["finished_at"] for row in data if row["draft"]["finished_at"]]
        assert finished_ats == sorted(finished_ats, reverse=True)

    def test_unfinish(self, s, prompt):
        pid = prompt["id"]
        r = s.post(f"{API}/drafts/{pid}/unfinish")
        assert r.status_code == 200
        d = r.json()
        assert d["finished"] is False
        assert d["finished_at"] is None

        # Verify removed from /completed
        r = s.get(f"{API}/completed")
        ids = [row["draft"]["prompt_id"] for row in r.json()]
        assert pid not in ids


# --- regression checks
class TestRegression:
    def test_favorites_list(self, s):
        r = s.get(f"{API}/prompts/favorites")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_history_list(self, s):
        r = s.get(f"{API}/prompts/history")
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_stats(self, s):
        r = s.get(f"{API}/stats")
        assert r.status_code == 200
        d = r.json()
        for k in ("current_streak", "longest_streak", "poems_written"):
            assert k in d
