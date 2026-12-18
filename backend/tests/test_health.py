from fastapi.testclient import TestClient

from app.main import SCHEMA_VERSION, app


def test_health() -> None:
    res = TestClient(app).get("/health")
    assert res.json() == {"ok": True, "schemaVersion": SCHEMA_VERSION}
