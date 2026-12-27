"""One test per bug found in docs/claude_code_review.md. IDs match that report."""
import asyncio
import io
import json
import os
import threading
import time
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
import requests
from docx import Document
from conftest import new_client

API = os.environ["API_URL"] + "/api"


def generate(d, category="hope"):
    r = d.post(f"{API}/prompts/generate", json={"category": category})
    assert r.status_code == 200, r.text
    return r.json()


def write(d, text, pid=None, finish=False):
    pid = pid or generate(d)["id"]
    r = d.put(f"{API}/drafts/{pid}", json={"text": text})
    assert r.status_code == 200, r.text
    if finish:
        assert d.post(f"{API}/drafts/{pid}/finish").status_code == 200
    return pid


def stats(d):
    return d.get(f"{API}/stats").json()


def docx_text(r):
    return "\n".join(p.text for p in Document(io.BytesIO(r.content)).paragraphs)


# ---------- C3: ownership ----------

@pytest.mark.parametrize("method,path", [
    ("get", "/prompts/history"), ("delete", "/prompts/history"), ("delete", "/prompts/history/x"),
    ("get", "/prompts/favorites"), ("delete", "/prompts/favorites/x"), ("get", "/stats"),
    ("get", "/drafts"), ("get", "/drafts/x"), ("delete", "/drafts/x"), ("post", "/drafts/x/finish"),
    ("post", "/drafts/x/unfinish"), ("get", "/completed"), ("get", "/profile"),
    ("get", "/portfolio/zip"), ("delete", "/data"),
])
def test_c3_a_key_is_required(method, path):
    assert requests.request(method, API + path).status_code == 401
    assert requests.request(method, API + path, headers={"X-Device-Key": "short"}).status_code == 401


def test_c3_devices_cannot_touch_each_others_data():
    a, b = new_client(), new_client()
    p = generate(a)
    a.post(f"{API}/prompts/favorites", json={"prompt": p})
    a.put(f"{API}/profile", json={"handle": "ann"})
    pid = write(a, "private words", p["id"], finish=True)

    for path in ("/prompts/history", "/prompts/favorites", "/drafts", "/completed"):
        assert b.get(API + path).json() == [], path
    assert b.get(f"{API}/drafts/{pid}").json()["text"] == ""
    assert b.get(f"{API}/profile").json()["handle"] == ""
    assert b.get(f"{API}/portfolio/zip").status_code == 404
    assert b.post(f"{API}/chapbook/docx", json={"prompt_ids": [pid]}).status_code == 400
    assert b.post(f"{API}/drafts/{pid}/unfinish").status_code == 404

    b.put(f"{API}/drafts/{pid}", json={"text": "overwritten"})
    b.delete(f"{API}/drafts/{pid}")
    b.delete(f"{API}/prompts/history")
    b.delete(f"{API}/data")
    assert a.get(f"{API}/drafts/{pid}").json()["text"] == "private words"
    assert len(a.get(f"{API}/prompts/history").json()) == 1


def test_c3_owner_is_never_returned(device):
    p = generate(device)
    device.post(f"{API}/prompts/favorites", json={"prompt": p})
    write(device, "x", p["id"], finish=True)
    for path in ("/prompts/history", "/prompts/favorites", "/drafts", "/completed", "/profile"):
        assert "owner" not in device.get(API + path).text, path


def test_c3_cors_only_allows_known_sites(device):
    def allowed(origin):
        return device.get(f"{API}/drafts", headers={"Origin": origin}).headers.get("access-control-allow-origin")
    assert allowed("https://evil.example") is None
    assert allowed("http://localhost:8081") == "http://localhost:8081"


def test_c4_delete_all_data(device):
    p = generate(device)
    device.post(f"{API}/prompts/favorites", json={"prompt": p})
    device.put(f"{API}/profile", json={"handle": "ann"})
    write(device, "x", p["id"], finish=True)
    assert device.delete(f"{API}/data").json()["deleted"] == 5
    for path in ("/prompts/history", "/prompts/favorites", "/drafts", "/completed"):
        assert device.get(API + path).json() == []
    assert stats(device)["current_streak"] == 0
    assert device.get(f"{API}/profile").json()["handle"] == ""


# ---------- H7: AI fallback ----------

def _reply(text, stop="end_turn"):
    return 200, {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-sonnet-5-6",
                 "content": [{"type": "thinking", "thinking": "", "signature": "s"}, {"type": "text", "text": text}],
                 "stop_reason": stop, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}


GOOD = '{"persona":"Jo, 40","scenario":"A poem about rain?"}'


@pytest.mark.parametrize("answer,delay,source", [
    (_reply(GOOD), 0, "ai"),
    (_reply("not json"), 0, "curated"),
    (_reply('{"persona":"Jo, 40","scenario":" "}'), 0, "curated"),
    (_reply("", "refusal"), 0, "curated"),
    (_reply(GOOD, "schema_enforcement_failed"), 0, "curated"),
    ((401, {"type": "error", "error": {"type": "authentication_error", "message": "bad key"}}), 0, "curated"),
    ((529, {"type": "error", "error": {"type": "overloaded_error", "message": "busy"}}), 0, "curated"),
    (_reply(GOOD), 2, "curated"),
])
def test_h7_ai_always_yields_a_prompt(monkeypatch, answer, delay, source):
    """Runs the real Anthropic package against a stand-in server on this machine."""
    pytest.importorskip("anthropic")
    import server
    seen = []

    class Fake(BaseHTTPRequestHandler):
        def do_POST(self):
            seen.append((self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
            time.sleep(delay)
            body = json.dumps(answer[1]).encode()
            try:
                self.send_response(answer[0])
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except OSError:
                pass  # the app gave up waiting, as intended

        def log_message(self, *_): pass

    fake = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
    threading.Thread(target=fake.serve_forever, daemon=True).start()
    monkeypatch.setenv("ANTHROPIC_BASE_URL", f"http://127.0.0.1:{fake.server_port}")
    monkeypatch.setattr(server, "ANTHROPIC_API_KEY", "test-key")
    keys, real = [], server.AsyncAnthropic
    monkeypatch.setattr(server, "AsyncAnthropic", lambda **kw: keys.append(kw["api_key"]) or real(**kw))
    monkeypatch.setattr(server, "AI_TIMEOUT_SECONDS", 1)

    async def run():
        started = time.time()
        return await server.generate_ai_prompt("hope"), time.time() - started
    try:
        result, took = asyncio.run(run())
    finally:
        fake.shutdown()
        fake.server_close()
    assert result["source"] == source and result["category"] == "hope" and result["scenario"].strip()
    assert took < 1.7
    assert len(seen) == 1  # no retries: the person is waiting
    path, body = seen[0]
    assert (path, keys, body["model"]) == ("/v1/messages", ["test-key"], server.AI_MODEL)
    assert body["output_config"]["format"]["schema"] == server.AI_PROMPT_SCHEMA


def test_h7_works_without_the_ai_package(monkeypatch):
    import server
    monkeypatch.setattr(server, "AsyncAnthropic", None)
    assert asyncio.run(server.generate_ai_prompt("hope"))["source"] == "curated"


# ---------- H10: simultaneous writes ----------

def test_h10_no_lost_counts(device):
    with ThreadPoolExecutor(20) as pool:
        codes = list(pool.map(lambda _: requests.put(
            f"{API}/drafts/{uuid.uuid4()}", json={"text": "x"}, headers=device.headers).status_code, range(40)))
    assert set(codes) == {200}
    s = stats(device)
    assert (s["poems_written"], s["current_streak"], s["longest_streak"]) == (40, 1, 1)


def test_h10_one_row_per_poem(device):
    for _ in range(5):
        pid = str(uuid.uuid4())
        with ThreadPoolExecutor(20) as pool:
            codes = list(pool.map(lambda _: requests.put(
                f"{API}/drafts/{pid}", json={"text": "x"}, headers=device.headers).status_code, range(20)))
        assert set(codes) == {200}
        assert sum(d["prompt_id"] == pid for d in device.get(f"{API}/drafts").json()) == 1


# ---------- H11, H12 ----------

def test_h11_clearing_a_finished_poem_unfinishes_it(device):
    pid = write(device, "done", finish=True)
    d = device.put(f"{API}/drafts/{pid}", json={"text": "  \n"}).json()
    assert d["finished"] is False and d["finished_at"] is None
    assert device.get(f"{API}/completed").json() == []


def test_h12_unknown_selection_is_rejected(device):
    a, b = write(device, "poem A", finish=True), write(device, "poem B", finish=True)
    post = lambda ids: device.post(f"{API}/chapbook/docx", json={"title": "T", "prompt_ids": ids})
    assert post(["nope"]).status_code == 400
    one = docx_text(post([a, "nope"]))
    assert "poem A" in one and "poem B" not in one
    ordered = docx_text(post([b, a]))
    assert ordered.index("poem B") < ordered.index("poem A")


# ---------- Medium ----------

@pytest.mark.parametrize("body", ['"x\\u0000y"', '"x\\u000by"', '"x\\ud83d y"', '"x\\ufffey"'])
def test_m4_special_characters_do_not_break_exports(device, body):
    pid = generate(device)["id"]
    assert device.put(f"{API}/drafts/{pid}", data=f'{{"text":{body}}}').status_code == 200
    assert device.post(f"{API}/drafts/{pid}/finish").status_code == 200
    assert device.post(f"{API}/chapbook/docx", json={"title": "a\x0bb", "prompt_ids": [pid]}).status_code == 200
    assert device.get(f"{API}/portfolio/zip").status_code == 200


def test_m4_normal_text_is_untouched(device):
    text = "naïve 詩 🌊 👩‍👩‍👧\n\ttabbed\r\nline"
    pid = write(device, text, finish=True)
    assert device.get(f"{API}/drafts/{pid}").json()["text"] == text
    z = zipfile.ZipFile(io.BytesIO(device.get(f"{API}/portfolio/zip").content))
    assert any("詩 🌊" in z.read(n).decode() for n in z.namelist())


def test_m5_oversized_text_is_rejected_without_echo(device):
    assert device.put(f"{API}/drafts/big", json={"text": "x" * 50_000}).status_code == 200
    r = device.put(f"{API}/drafts/big", json={"text": "x" * 50_001})
    assert r.status_code == 422 and len(r.content) < 1000
    assert device.post(f"{API}/chapbook/docx", json={"title": "x" * 201}).status_code == 422


def test_m6_health_reports_a_dead_database():
    import subprocess, sys
    from conftest import BACKEND, _free_port
    port = _free_port()
    env = {**os.environ, "MONGO_URL": "mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=300"}
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "server:app", "--port", str(port), "--log-level", "critical"], cwd=BACKEND, env=env)
    try:
        for _ in range(100):
            try:
                assert requests.get(f"http://127.0.0.1:{port}/api/").status_code == 200
                break
            except requests.ConnectionError:
                time.sleep(0.1)
        assert requests.get(f"http://127.0.0.1:{port}/api/health", timeout=15).status_code == 503
    finally:
        p.terminate(); p.wait(10)


def test_m8_poem_count_matches_the_poems(device):
    pid = write(device, "one")
    write(device, "", pid)
    assert stats(device)["poems_written"] == 0
    write(device, "again", pid)
    assert stats(device)["poems_written"] == 1
    device.delete(f"{API}/drafts/{pid}")
    assert stats(device)["poems_written"] == 0


def test_m9_blank_draft_is_not_saved_or_counted(device):
    write(device, "", "never-written")
    assert device.get(f"{API}/drafts").json() == []
    assert stats(device)["current_streak"] == 0


@pytest.mark.parametrize("days,expected", [
    (["2026-03-01", "2026-03-02", "2026-03-03"], (3, 3, "2026-03-03")),
    (["2026-03-01", "2026-03-02", "2026-03-05"], (1, 2, "2026-03-05")),
    (["2026-03-01", "2026-03-02", "2026-03-01"], (2, 2, "2026-03-02")),  # flew west
    (["2026-03-01", "2026-03-01"], (1, 1, "2026-03-01")),
])
def test_m10_streak_days(days, expected):
    import server
    owner = uuid.uuid4().hex

    async def run():
        from motor.motor_asyncio import AsyncIOMotorClient
        c = AsyncIOMotorClient(os.environ["MONGO_URL"])
        server.db = c[os.environ["DB_NAME"]]
        for d in days:
            await server._bump_streak(owner, date.fromisoformat(d))
        doc = await server.db.stats.find_one({"_id": owner})
        c.close()
        return doc["current_streak"], doc["longest_streak"], doc["last_activity_date"]
    assert asyncio.run(run()) == expected


def test_m10_uses_the_writers_time_zone():
    seen = set()
    for tz in ("Pacific/Kiritimati", "Etc/GMT+12"):  # 26 hours apart, so never the same date
        d = new_client()
        d.headers["X-Timezone"] = tz
        generate(d)
        seen.add(stats(d)["last_activity_date"])
    assert len(seen) == 2
    d = new_client()
    d.headers["X-Timezone"] = "../../etc/passwd"
    generate(d)


def test_m11_prompt_survives_clearing_history(device):
    p = generate(device)
    write(device, "started", p["id"])
    device.delete(f"{API}/prompts/history")
    device.post(f"{API}/drafts/{p['id']}/finish")
    assert device.get(f"{API}/completed").json()[0]["prompt"]["scenario"] == p["scenario"]


@pytest.mark.parametrize("url,ok", [
    ("janepoet.co", True), ("https://janepoet.co/a?b=1", True), ("", True),
    ("javascript:alert(1)", False), ("two words", False),
])
def test_profile_url(device, url, ok):
    assert device.put(f"{API}/profile", json={"commission_url": url}).status_code == (200 if ok else 422)


def test_claim_legacy_data_script():
    from pymongo import MongoClient
    from conftest import DB_NAME, MONGO_URL
    from scripts.claim_legacy_data import claim
    d = new_client()
    import server
    owner = server.owner_from_key(d.headers["X-Device-Key"])
    c = MongoClient(MONGO_URL)
    db = c[DB_NAME + "_legacy"]
    try:
        db.drafts.insert_many([
            {"prompt_id": "p", "text": "old", "updated_at": "2026-01-01"},
            {"prompt_id": "p", "text": "new", "updated_at": "2026-02-01"}])
        db.stats.insert_one({"_id": "global", "current_streak": 4})
        assert claim(db, owner, apply=False)["drafts"] == {"claimed": 1, "skipped": 1}
        assert db.drafts.count_documents({"owner": owner}) == 0
        claim(db, owner, apply=True)
        assert [x["text"] for x in db.drafts.find({"owner": owner})] == ["new"]
        assert db.drafts.count_documents({}) == 2
        assert db.stats.find_one({"_id": owner})["current_streak"] == 4
        assert claim(db, owner, apply=True)["stats"] == {"claimed": 0, "skipped": 1}
    finally:
        c.drop_database(DB_NAME + "_legacy")
        c.close()


# ---------- Public pages for the App Store listing ----------

@pytest.mark.parametrize("page,heading", [("privacy", "Privacy Policy"), ("support", "Support")])
def test_public_pages(page, heading):
    url = f"{os.environ['API_URL']}/{page}"
    r = requests.get(url)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    assert f"<h1>{heading}</h1>" in r.text
    assert requests.head(url).status_code == 200
