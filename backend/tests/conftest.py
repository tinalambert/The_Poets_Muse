"""Runs every test against a private server and a throwaway local database.

Nothing here can reach a deployed site: the server is started on a free local
port, and a MongoDB address that is not on this machine is refused.
"""
import os
import socket
import subprocess
import sys
import time
import uuid
from pathlib import Path

import pytest
import requests
from pymongo import MongoClient
from pymongo.uri_parser import parse_uri

BACKEND = Path(__file__).resolve().parents[1]
MONGO_URL = os.environ.get("TEST_MONGO_URL", "mongodb://127.0.0.1:27017")
DB_NAME = f"poets_muse_test_{uuid.uuid4().hex[:12]}"
_server = None


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def pytest_configure(config):
    global _server
    hosts = {h for h, _ in parse_uri(MONGO_URL)["nodelist"]}
    if not hosts <= {"localhost", "127.0.0.1", "::1"}:
        pytest.exit(f"Refusing to run tests against a non-local database: {hosts}", 2)

    url = f"http://127.0.0.1:{_free_port()}"
    # Set for the test files, and for tests that import server.py directly.
    os.environ.update(API_URL=url, MONGO_URL=MONGO_URL, DB_NAME=DB_NAME, ANTHROPIC_API_KEY="")
    sys.path.insert(0, str(BACKEND))
    _server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "server:app", "--host", "127.0.0.1",
         "--port", url.rsplit(":", 1)[1], "--log-level", "warning"],
        cwd=BACKEND,
    )
    for _ in range(80):
        try:
            if requests.get(f"{url}/api/health", timeout=6).status_code == 200:
                return
        except requests.ConnectionError:
            pass
        if _server.poll() is not None:
            break
        time.sleep(0.1)
    _stop()
    pytest.exit("The test server did not start. Is MongoDB running on this machine?", 2)


def _stop():
    if _server and _server.poll() is None:
        _server.terminate()
        _server.wait(10)


def pytest_unconfigure(config):
    if _server:
        _stop()
        MongoClient(MONGO_URL, serverSelectionTimeoutMS=2000).drop_database(DB_NAME)


def new_client() -> requests.Session:
    """A brand-new device with no data."""
    s = requests.Session()
    key = requests.post(f"{os.environ['API_URL']}/api/devices", timeout=10).json()["device_key"]
    s.headers.update({"Content-Type": "application/json", "X-Device-Key": key})
    return s


@pytest.fixture
def device():
    return new_client()
