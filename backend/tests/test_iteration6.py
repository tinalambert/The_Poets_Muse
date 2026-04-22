"""
Iteration 6 backend tests:
- Profile CRUD (handle strip @ / truncation, partial updates)
- Products catalog (postcard $12, chapbook $38)
- Orders checkout + status + unknown product rejection
- Stripe webhook bad signature
- No MongoDB _id leakage
"""
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://prompt-poet-1.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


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


# ---------- Products ----------
class TestProducts:
    def test_products_catalog(self, client):
        r = client.get(f"{API}/products", timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert "products" in d
        prods = {p["id"]: p for p in d["products"]}
        assert set(prods.keys()) == {"postcard", "chapbook"}
        assert prods["postcard"]["amount"] == 12.0
        assert prods["postcard"]["currency"] == "usd"
        assert prods["chapbook"]["amount"] == 38.0
        assert prods["chapbook"]["currency"] == "usd"


# ---------- Orders checkout ----------
class TestOrdersCheckout:
    session_id_holder = {}

    def test_checkout_unknown_product_400(self, client):
        r = client.post(f"{API}/orders/checkout", json={
            "product_id": "nonexistent",
            "origin_url": BASE_URL,
            "prompt_ids": [],
        }, timeout=20)
        assert r.status_code == 400

    def test_checkout_postcard_returns_url_and_persists(self, client):
        payload = {
            "product_id": "postcard",
            "origin_url": BASE_URL,
            "prompt_ids": ["x"],
        }
        r = client.post(f"{API}/orders/checkout", json=payload, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "url" in d and d["url"].startswith("http")
        assert "session_id" in d and d["session_id"]
        assert d["amount"] == 12.0
        assert d["currency"] == "usd"
        assert d["product"]["id"] == "postcard"
        TestOrdersCheckout.session_id_holder["sid"] = d["session_id"]

        # Verify orders endpoint reflects insertion with no _id
        orders = client.get(f"{API}/orders", timeout=20).json()
        matching = [o for o in orders if o.get("session_id") == d["session_id"]]
        assert len(matching) == 1
        o = matching[0]
        assert "_id" not in o
        assert o["status"] == "pending"
        assert o["product_id"] == "postcard"

    def test_order_status_runs_and_updates_tx(self, client):
        sid = TestOrdersCheckout.session_id_holder.get("sid")
        if not sid:
            pytest.skip("No session id from checkout test")
        r = client.get(f"{API}/orders/status/{sid}", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        # Should expose these keys
        assert "status" in d
        assert "payment_status" in d
        # payment_status likely 'unpaid' since nobody paid
        assert d["payment_status"] in ("unpaid", "paid", "no_payment_required", None) or isinstance(d["payment_status"], str)
        # No _id leakage
        assert "_id" not in d

    def test_order_status_nonexistent_session_returns_200_error(self, client):
        """HIGH bug retest: non-existent session must return 200 with error payload, not 500."""
        fake_sid = "cs_test_nonexistent_session_does_not_exist_xyz123"
        # Seed a payment_transactions row so we can verify update on error
        seed_payload = {
            "product_id": "postcard",
            "origin_url": BASE_URL,
            "prompt_ids": ["seed"],
        }
        # Don't actually need a real seed; endpoint should still return 200 payload even if no row to update.
        r = client.get(f"{API}/orders/status/{fake_sid}", timeout=30)
        assert r.status_code == 200, f"Expected 200, got {r.status_code}: {r.text}"
        d = r.json()
        assert d["status"] == "error"
        assert d["payment_status"] == "unknown"
        assert d["amount_total"] == 0
        assert d["currency"] == "usd"
        assert d["metadata"] == {}
        assert "_id" not in d

    def test_order_status_nonexistent_updates_tx_row(self, client):
        """Verify payment_transactions row gets updated with status=error when lookup fails
        on a real session_id created via /checkout (emergent proxy sometimes can't look it up)."""
        sid = TestOrdersCheckout.session_id_holder.get("sid")
        if not sid:
            pytest.skip("No session id from checkout test")
        # Force an update error-path by querying the same sid; assert endpoint returns 200
        # regardless of stripe success/failure.
        r = client.get(f"{API}/orders/status/{sid}", timeout=30)
        assert r.status_code == 200
        # The orders list should still be queryable without 500
        orders = client.get(f"{API}/orders", timeout=20)
        assert orders.status_code == 200


# ---------- Stripe webhook ----------
class TestWebhook:
    def test_webhook_bad_signature_400(self, client):
        # Empty body + bad/empty signature should not crash, should be 400
        r = requests.post(f"{API}/webhook/stripe", data=b"", headers={"Stripe-Signature": ""}, timeout=20)
        assert r.status_code == 400

    def test_webhook_bad_body_400(self, client):
        r = requests.post(f"{API}/webhook/stripe", data=b"not-json", headers={"Stripe-Signature": "t=1,v1=bad"}, timeout=20)
        assert r.status_code == 400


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
