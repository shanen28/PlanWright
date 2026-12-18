import os
import shutil
import socket
import subprocess
import time
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest

VERIFIER_DIR = Path(__file__).resolve().parents[2] / "verifier"


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port: int = s.getsockname()[1]
        return port


@pytest.fixture(scope="session")
def verifier_url() -> Iterator[str]:
    """Runs the real Node verifier sidecar, so agent tests exercise the actual verification rules."""
    npx = shutil.which("npx")
    if npx is None or not VERIFIER_DIR.exists():
        pytest.skip("node/npx or the verifier package is not available")
    port = _free_port()
    proc = subprocess.Popen(
        [npx, "tsx", "src/server.ts"],
        cwd=VERIFIER_DIR,
        env={**os.environ, "VERIFIER_PORT": str(port)},
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    url = f"http://127.0.0.1:{port}"
    try:
        for _ in range(100):
            try:
                if httpx.get(f"{url}/health", timeout=1).status_code == 200:
                    break
            except httpx.HTTPError:
                time.sleep(0.2)
        else:
            pytest.fail("verifier sidecar did not start")
        yield url
    finally:
        proc.terminate()
        proc.wait(timeout=10)
