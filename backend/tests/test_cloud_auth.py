"""Cloud-readiness tests: root /health liveness, revocable PATs, and production redaction."""
from __future__ import annotations

from app.config import settings


def test_root_health_liveness(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "service": "agentmemory-api"}


def test_personal_access_token_lifecycle(client, user_a):
    headers = {"Authorization": f"Bearer {user_a['token']}"}

    # 1. Create PAT
    r = client.post("/api/v1/tokens", json={"name": "Antigravity EC2", "expiresDays": 30}, headers=headers)
    assert r.status_code == 201, r.text
    created = r.json()
    raw_pat = created["token"]
    assert raw_pat.startswith("am_pat_")
    token_id = created["id"]

    # 2. Authenticate with PAT on /auth/me and /projects
    pat_headers = {"Authorization": f"Bearer {raw_pat}"}
    me = client.get("/api/v1/auth/me", headers=pat_headers)
    assert me.status_code == 200
    assert me.json()["id"] == user_a["user"]["id"]

    # 3. List tokens shows prefix & lastUsedAt, never the plaintext token
    listed = client.get("/api/v1/tokens", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert "token" not in listed.json()[0]
    assert listed.json()[0]["tokenPrefix"] == created["tokenPrefix"]

    # 4. Revoke PAT
    rev = client.delete(f"/api/v1/tokens/{token_id}", headers=headers)
    assert rev.status_code == 204

    # 5. Revoked PAT is rejected immediately
    denied = client.get("/api/v1/auth/me", headers=pat_headers)
    assert denied.status_code == 401


def test_system_health_redacts_internal_endpoints_in_production(client, monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    r = client.get("/api/v1/system/health")
    assert r.status_code == 200
    by_key = {c["key"]: c for c in r.json()["components"]}
    assert by_key["postgres"]["endpoint"] == "internal"
    assert by_key["mongodb"]["endpoint"] == "internal"
