import json
import os
import shutil
import signal
import socket
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

import pytest

API_DIR = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def fetch(url, method="GET"):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method=method), timeout=30) as response:
            return response.status, response.headers, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.headers, error.read()


@pytest.fixture
def host(published, tmp_path):
    if not shutil.which("func"):
        pytest.skip("Azure Functions Core Tools are not installed")
    port = free_port()
    log_path = tmp_path / "func.log"
    env = {**os.environ, "HAPSMAPS_DATABASE_URL": published, "FUNCTIONS_WORKER_RUNTIME": "python"}
    with log_path.open("w") as log:
        process = subprocess.Popen(
            ["func", "start", "--port", str(port)], cwd=API_DIR, env=env, stdout=log, stderr=log, start_new_session=True
        )
        url = f"http://127.0.0.1:{port}/api/v1"
        try:
            for _ in range(60):
                if process.poll() is not None:
                    break
                try:
                    if fetch(f"{url}/openapi.yaml")[0] == 200:
                        break
                except OSError:
                    pass
                time.sleep(1)
            else:
                pytest.fail(f"The Functions host did not start:\n{log_path.read_text()[-3000:]}")
            if process.poll() is not None:
                pytest.fail(f"The Functions host stopped:\n{log_path.read_text()[-3000:]}")
            yield url
        finally:
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
                try:
                    process.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid, signal.SIGKILL)


def test_functions_host_routes_requests(host):
    status, headers, body = fetch(f"{host}/health")
    assert (status, json.loads(body)["status"]) == (200, "ok")
    assert headers["Cache-Control"] == "no-store"

    status, headers, body = fetch(f"{host}/places?limit=2")
    page = json.loads(body)
    assert status == 200
    assert headers["Cache-Control"] == "public, max-age=300"
    assert [place["id"] for place in page["data"]] == ["place-1", "place-2"]

    status, _, body = fetch(f"{host}/places?limit=2&cursor={page['next_cursor']}")
    assert [place["id"] for place in json.loads(body)["data"]] == ["place-3", "place-4"]

    for separator in (",", "%2C"):
        status, _, body = fetch(f"{host}/places?ids=place-5{separator}place-1")
        assert [place["id"] for place in json.loads(body)["data"]] == ["place-1", "place-5"]

    status, _, body = fetch(f"{host}/places/place-3")
    assert (status, json.loads(body)["name"]) == (200, "Café 3")

    for path, expected in (("places/missing", 404), ("places/a%20b", 400), ("places?limit=0", 400)):
        status, headers, body = fetch(f"{host}/{path}")
        assert (status, json.loads(body)["status"]) == (expected, expected)
        assert headers.get_content_type() == "application/problem+json"

    assert fetch(f"{host}/unknown")[0] == 404
    assert fetch(f"{host}/places", method="POST")[0] in (404, 405)
