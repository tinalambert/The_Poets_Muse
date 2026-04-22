"""Iteration 10: Chapbook DOCX + Portfolio ZIP backend tests."""
import io
import os
import re
import uuid
import zipfile
import pytest
import requests

BASE_URL = os.environ.get("EXPO_PUBLIC_BACKEND_URL", "https://prompt-poet-1.preview.emergentagent.com").rstrip("/")


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def seed_finished_poem(session):
    """Create a prompt (via history) + draft + finish it. Yields prompt_id. Cleans up."""
    # Use an ai/curated prompt generation to seed history
    r = session.post(f"{BASE_URL}/api/prompts/generate", json={"category": "hope"}, timeout=60)
    assert r.status_code == 200, r.text
    prompt = r.json()
    pid = prompt["id"]

    poem = (
        "The kettle coughs its small clean steam, "
        "the light leans west.\n"
        "I fold tomorrow into a square of cotton "
        "and put it in my pocket like bread.\n"
        "Nothing I promised yesterday has melted. "
        "Nothing I loved has left.\n"
    ) * 6

    r = session.put(f"{BASE_URL}/api/drafts/{pid}", json={"text": poem}, timeout=30)
    assert r.status_code == 200, r.text
    r = session.post(f"{BASE_URL}/api/drafts/{pid}/finish", timeout=30)
    assert r.status_code == 200, r.text
    yield pid
    # teardown
    try:
        session.delete(f"{BASE_URL}/api/drafts/{pid}", timeout=10)
        session.delete(f"{BASE_URL}/api/prompts/history/{pid}", timeout=10)
    except Exception:
        pass


# ---------- DOCX ----------

class TestChapbookDocx:
    def test_docx_with_empty_prompt_ids_falls_back_to_all(self, session, seed_finished_poem):
        r = session.post(
            f"{BASE_URL}/api/chapbook/docx",
            json={"title": "TEST Fallback Book", "prompt_ids": []},
            timeout=60,
        )
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
        cd = r.headers.get("content-disposition", "")
        assert ".docx" in cd, cd
        content = r.content
        assert content[:2] == b"PK", "DOCX must start with ZIP PK magic"
        assert len(content) > 10_000, f"DOCX too small: {len(content)} bytes"
        # verify it's a valid zip containing word/document.xml
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            names = zf.namelist()
            assert "word/document.xml" in names

    def test_docx_with_selected_prompt_ids(self, session, seed_finished_poem):
        r = session.post(
            f"{BASE_URL}/api/chapbook/docx",
            json={"title": "TEST Selected", "prompt_ids": [seed_finished_poem]},
            timeout=60,
        )
        assert r.status_code == 200, r.text
        assert r.content[:2] == b"PK"
        cd = r.headers.get("content-disposition", "")
        assert "TEST-Selected.docx" in cd

    def test_docx_no_finished_returns_400(self, session):
        """When prompt_ids are all invalid AND no finished poems exist, return 400.
        We can't reliably clear all finished drafts, so we instead test
        the 'no match path' by sending fake ids AFTER ensuring DB has poems,
        which should fall back to 'finished' list (200). So we only test the
        true-empty DB case by temporarily deleting all finished drafts."""
        # snapshot current finished drafts
        r = session.get(f"{BASE_URL}/api/drafts", timeout=15)
        assert r.status_code == 200
        all_drafts = r.json()
        finished = [d for d in all_drafts if d.get("finished")]
        # Un-finish all so list is empty
        for d in finished:
            session.post(f"{BASE_URL}/api/drafts/{d['prompt_id']}/unfinish", timeout=10)
        try:
            r = session.post(
                f"{BASE_URL}/api/chapbook/docx",
                json={"title": "TEST Empty", "prompt_ids": ["nonexistent-id-zzz"]},
                timeout=30,
            )
            assert r.status_code == 400, r.text
            assert "no finished poems" in r.json().get("detail", "").lower()
        finally:
            # Restore
            for d in finished:
                session.post(f"{BASE_URL}/api/drafts/{d['prompt_id']}/finish", timeout=10)


# ---------- Portfolio ZIP ----------

class TestPortfolioZip:
    def test_portfolio_zip_success(self, session, seed_finished_poem):
        r = session.get(f"{BASE_URL}/api/portfolio/zip", timeout=60)
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith("application/zip")
        cd = r.headers.get("content-disposition", "")
        assert re.search(r"poets-muse-portfolio-\d{8}\.zip", cd), cd
        content = r.content
        assert content[:2] == b"PK"
        with zipfile.ZipFile(io.BytesIO(content)) as zf:
            names = zf.namelist()
            assert "README.txt" in names
            txts = [n for n in names if n.endswith(".txt") and n != "README.txt"]
            assert len(txts) >= 1, f"Expected at least one poem .txt, got {names}"
            # verify a txt contains poem body markers
            body = zf.read(txts[0]).decode("utf-8")
            assert "— — —" in body
            assert "From:" in body

    def test_portfolio_zip_404_when_no_finished(self, session):
        # snapshot & un-finish all
        r = session.get(f"{BASE_URL}/api/drafts", timeout=15)
        all_drafts = r.json()
        finished = [d for d in all_drafts if d.get("finished")]
        for d in finished:
            session.post(f"{BASE_URL}/api/drafts/{d['prompt_id']}/unfinish", timeout=10)
        try:
            r = session.get(f"{BASE_URL}/api/portfolio/zip", timeout=30)
            assert r.status_code == 404, r.text
        finally:
            for d in finished:
                session.post(f"{BASE_URL}/api/drafts/{d['prompt_id']}/finish", timeout=10)


# ---------- Regression ----------

class TestRegression:
    def test_categories_include_hope_spiritual(self, session):
        r = session.get(f"{BASE_URL}/api/prompts/categories", timeout=10)
        assert r.status_code == 200
        keys = [c["key"] for c in r.json()["categories"]]
        assert "hope" in keys and "spiritual" in keys

    def test_completed_returns_list(self, session):
        r = session.get(f"{BASE_URL}/api/completed", timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_stats_endpoint(self, session):
        r = session.get(f"{BASE_URL}/api/stats", timeout=10)
        assert r.status_code == 200
        assert "current_streak" in r.json()
