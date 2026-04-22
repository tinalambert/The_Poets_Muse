"""Iteration 8 regression: Stripe print-on-demand removed.

- All Stripe/order/product/webhook endpoints MUST return 404.
- Remaining features: prompts, drafts, stats, profile — must still work.
"""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://prompt-poet-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# ---------- Removed endpoints: must 404 ----------
class TestRemovedStripeEndpoints:
    def test_products_removed(self, client):
        r = client.get(f"{API}/products", timeout=20)
        assert r.status_code == 404, f"Expected 404, got {r.status_code}: {r.text[:200]}"

    def test_orders_checkout_removed(self, client):
        r = client.post(f"{API}/orders/checkout", json={"product_id": "x"}, timeout=20)
        assert r.status_code == 404, f"Expected 404, got {r.status_code}: {r.text[:200]}"

    def test_orders_status_removed(self, client):
        r = client.get(f"{API}/orders/status/dummy_session_id", timeout=20)
        assert r.status_code == 404, f"Expected 404, got {r.status_code}: {r.text[:200]}"

    def test_webhook_stripe_removed(self, client):
        r = client.post(f"{API}/webhook/stripe", data=b"{}",
                        headers={"Stripe-Signature": "t=1,v1=bad", "Content-Type": "application/json"},
                        timeout=20)
        assert r.status_code == 404, f"Expected 404, got {r.status_code}: {r.text[:200]}"

    def test_orders_list_removed(self, client):
        r = client.get(f"{API}/orders", timeout=20)
        assert r.status_code == 404, f"Expected 404, got {r.status_code}: {r.text[:200]}"


# ---------- Remaining features still work ----------
class TestProfile:
    def test_get_profile(self, client):
        r = client.get(f"{API}/profile", timeout=20)
        assert r.status_code == 200
        data = r.json()
        for key in ("handle", "commission_url", "watermark_enabled"):
            assert key in data

    def test_put_profile_persists(self, client):
        unique_handle = f"TESTu{uuid.uuid4().hex[:6]}"
        r = client.put(
            f"{API}/profile",
            json={"handle": unique_handle, "commission_url": "https://example.com/x", "watermark_enabled": True},
            timeout=20,
        )
        assert r.status_code == 200
        body = r.json()
        assert body["handle"] == unique_handle
        assert body["commission_url"] == "https://example.com/x"
        assert body["watermark_enabled"] is True

        # verify persistence with GET
        r2 = client.get(f"{API}/profile", timeout=20)
        assert r2.status_code == 200
        assert r2.json()["handle"] == unique_handle


class TestPrompts:
    def test_generate(self, client):
        r = client.post(f"{API}/prompts/generate", json={"category": "whimsical"}, timeout=60)
        assert r.status_code == 200, r.text[:200]
        data = r.json()
        assert "id" in data and "persona" in data and "scenario" in data
        assert data["category"] == "whimsical" or data["category"] in (
            "romantic", "grief", "whimsical", "milestone", "oddly_specific",
        )

    def test_history(self, client):
        r = client.get(f"{API}/prompts/history", timeout=20)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_favorites_list(self, client):
        r = client.get(f"{API}/prompts/favorites", timeout=20)
        assert r.status_code == 200
        assert isinstance(r.json(), list)


class TestStats:
    def test_stats(self, client):
        r = client.get(f"{API}/stats", timeout=20)
        assert r.status_code == 200
        data = r.json()
        for key in ("current_streak", "longest_streak", "poems_written"):
            assert key in data


class TestDrafts:
    def test_draft_crud(self, client):
        pid = f"TEST_{uuid.uuid4().hex[:8]}"
        # GET empty
        r = client.get(f"{API}/drafts/{pid}", timeout=20)
        assert r.status_code == 200
        assert r.json()["text"] == ""

        # PUT
        r = client.put(f"{API}/drafts/{pid}", json={"text": "one two three"}, timeout=20)
        assert r.status_code == 200
        assert r.json()["word_count"] == 3

        # GET persisted
        r = client.get(f"{API}/drafts/{pid}", timeout=20)
        assert r.status_code == 200
        assert r.json()["text"] == "one two three"

        # List contains
        r = client.get(f"{API}/drafts", timeout=20)
        assert r.status_code == 200
        assert any(d["prompt_id"] == pid for d in r.json())

        # DELETE
        r = client.delete(f"{API}/drafts/{pid}", timeout=20)
        assert r.status_code == 200
        assert r.json()["deleted"] >= 1
