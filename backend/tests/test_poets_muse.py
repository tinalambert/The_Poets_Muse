"""Pytest suite for Poet's Muse API."""
import os
import pytest
import requests

BASE_URL = "https://prompt-poet-1.preview.emergentagent.com"
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# ---------- Health / library ----------
def test_root_has_library(client):
    r = client.get(f"{API}/")
    assert r.status_code == 200
    data = r.json()
    assert data.get("prompts_in_library", 0) > 0


def test_categories(client):
    r = client.get(f"{API}/prompts/categories")
    assert r.status_code == 200
    keys = [c["key"] for c in r.json()["categories"]]
    for k in ["all", "romantic", "grief", "whimsical", "milestone", "oddly_specific"]:
        assert k in keys


# ---------- Generate ----------
def _assert_prompt_shape(p):
    for k in ["id", "persona", "scenario", "category", "source", "created_at"]:
        assert k in p, f"missing {k}"
    assert p["source"] in ("curated", "ai")
    assert p["category"] in ["romantic", "grief", "whimsical", "milestone", "oddly_specific"]
    assert "_id" not in p


def test_generate_all(client):
    r = client.post(f"{API}/prompts/generate", json={"category": "all"})
    assert r.status_code == 200
    _assert_prompt_shape(r.json())


@pytest.mark.parametrize("cat", ["romantic", "grief", "whimsical", "milestone", "oddly_specific"])
def test_generate_specific_category(client, cat):
    r = client.post(f"{API}/prompts/generate", json={"category": cat})
    assert r.status_code == 200
    p = r.json()
    _assert_prompt_shape(p)
    assert p["category"] == cat


def test_generate_ai_source_appears(client):
    """Given ~50% AI probability, across 8 calls at least one should be AI (flaky)."""
    sources = []
    for _ in range(8):
        r = client.post(f"{API}/prompts/generate", json={"category": "all"})
        assert r.status_code == 200
        sources.append(r.json()["source"])
    # Don't hard-fail; record via assertion with message
    has_ai = "ai" in sources
    assert has_ai, f"No AI prompt in 8 tries: {sources}"


# ---------- History ----------
def test_history_contains_generated(client):
    # generate a new one and look for its id
    r = client.post(f"{API}/prompts/generate", json={"category": "whimsical"})
    new_id = r.json()["id"]
    h = client.get(f"{API}/prompts/history")
    assert h.status_code == 200
    items = h.json()
    assert any(i["id"] == new_id for i in items)
    # Verify newest first (created_at desc)
    if len(items) >= 2:
        assert items[0]["created_at"] >= items[1]["created_at"]
    # No _id leak
    for i in items:
        assert "_id" not in i


def test_delete_history_item(client):
    r = client.post(f"{API}/prompts/generate", json={"category": "grief"})
    new_id = r.json()["id"]
    d = client.delete(f"{API}/prompts/history/{new_id}")
    assert d.status_code == 200
    assert d.json().get("deleted", 0) >= 1
    h = client.get(f"{API}/prompts/history").json()
    assert not any(i["id"] == new_id for i in h)


def test_clear_history(client):
    # ensure at least one item
    client.post(f"{API}/prompts/generate", json={"category": "romantic"})
    r = client.delete(f"{API}/prompts/history")
    assert r.status_code == 200
    h = client.get(f"{API}/prompts/history").json()
    assert h == []


# ---------- Favorites ----------
def test_favorites_flow(client):
    # clean up
    for f in client.get(f"{API}/prompts/favorites").json():
        client.delete(f"{API}/prompts/favorites/{f['id']}")

    # generate a prompt to save
    p = client.post(f"{API}/prompts/generate", json={"category": "milestone"}).json()
    save1 = client.post(f"{API}/prompts/favorites", json={"prompt": p})
    assert save1.status_code == 200
    # idempotent
    save2 = client.post(f"{API}/prompts/favorites", json={"prompt": p})
    assert save2.status_code == 200

    favs = client.get(f"{API}/prompts/favorites").json()
    for f in favs:
        assert "_id" not in f
    matched = [f for f in favs if f["id"] == p["id"]]
    assert len(matched) == 1, f"Expected exactly 1 favorite, got {len(matched)}"

    # delete
    d = client.delete(f"{API}/prompts/favorites/{p['id']}")
    assert d.status_code == 200
    favs2 = client.get(f"{API}/prompts/favorites").json()
    assert not any(f["id"] == p["id"] for f in favs2)
