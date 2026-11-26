"""Milestone 2: authentication, authorization, users, projects, agents, errors, health, CORS."""
from tests.conftest import API, register


def test_register_login_me(client):
    u = register(client, "Ananya Rao")
    r = client.post(f"{API}/auth/login", json={"email": u["email"], "password": "correct-horse-1"})
    assert r.status_code == 200
    token = r.json()["accessToken"]
    me = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["displayName"] == "Ananya Rao" and me["initials"] == "AR"
    assert "passwordHash" not in me and "password" not in str(me).lower()


def test_login_wrong_password_and_unknown_email(client):
    u = register(client)
    assert client.post(f"{API}/auth/login", json={"email": u["email"], "password": "nope-nope"}).status_code == 401
    r = client.post(f"{API}/auth/login", json={"email": "nobody@example.dev", "password": "whatever1"})
    assert r.status_code == 401 and r.json()["error"]["code"] == "unauthorized"


def test_duplicate_email_rejected(client):
    u = register(client)
    r = client.post(f"{API}/auth/register", json={"email": u["email"].upper(), "password": "another-pass-1", "displayName": "X Y"})
    assert r.status_code == 409


def test_requires_token_and_rejects_bad_token(client):
    assert client.get(f"{API}/auth/me").status_code == 401
    assert client.get(f"{API}/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401


def test_validation_error_shape(client):
    r = client.post(f"{API}/auth/register", json={"email": "not-an-email", "password": "short", "displayName": "A"})
    assert r.status_code == 422
    body = r.json()["error"]
    assert body["code"] == "validation_error" and {d["field"] for d in body["details"]} >= {"email", "password"}


def test_profile_update(client):
    u = register(client)
    r = client.patch(f"{API}/users/me", headers=u["headers"], json={"displayName": "Priya Shah", "roleTitle": "QA engineer"})
    assert r.json()["displayName"] == "Priya Shah" and r.json()["roleTitle"] == "QA engineer"


def test_project_crud_and_membership(client):
    a, b = register(client, "Ananya Rao"), register(client, "Daniel Kim")
    r = client.post(f"{API}/projects", headers=a["headers"], json={"name": "AgentMemory Platform Development", "description": "Build it"})
    assert r.status_code == 201
    pid = r.json()["id"]
    assert r.json()["members"][0]["role"] == "owner"
    # B cannot see it yet (404, not 403)
    assert client.get(f"{API}/projects/{pid}", headers=b["headers"]).status_code == 404
    assert client.get(f"{API}/projects", headers=b["headers"]).json() == []
    # A adds B
    r = client.post(f"{API}/projects/{pid}/members", headers=a["headers"], json={"userId": b["id"], "role": "member"})
    assert r.status_code == 201 and len(r.json()["members"]) == 2
    assert client.get(f"{API}/projects/{pid}", headers=b["headers"]).status_code == 200
    # B (member) cannot manage the project
    assert client.patch(f"{API}/projects/{pid}", headers=b["headers"], json={"description": "x"}).status_code == 403
    # A updates, then removes B
    assert client.patch(f"{API}/projects/{pid}", headers=a["headers"], json={"status": "paused"}).json()["status"] == "paused"
    assert client.delete(f"{API}/projects/{pid}/members/{b['id']}", headers=a["headers"]).status_code == 204
    assert client.get(f"{API}/projects/{pid}", headers=b["headers"]).status_code == 404
    # owner cannot be removed
    assert client.delete(f"{API}/projects/{pid}/members/{a['id']}", headers=a["headers"]).status_code == 403


def test_duplicate_project_name(client):
    a = register(client)
    client.post(f"{API}/projects", headers=a["headers"], json={"name": "Same Name"})
    assert client.post(f"{API}/projects", headers=a["headers"], json={"name": "same name"}).status_code == 409


def test_agent_registration_and_project_association(client):
    a, b = register(client, "Ananya Rao"), register(client, "Daniel Kim")
    pid = client.post(f"{API}/projects", headers=a["headers"], json={"name": "Proj A"}).json()["id"]
    r = client.post(
        f"{API}/agents",
        headers=a["headers"],
        json={"name": "Coding Agent", "agentType": "Coding", "protocol": "REST", "permissions": ["memory_store", "memory_search"], "projectIds": [pid]},
    )
    assert r.status_code == 201, r.text
    agent = r.json()
    assert agent["projectIds"] == [pid] and agent["permissions"] == ["memory_store", "memory_search"]
    # invalid permission
    bad = client.post(f"{API}/agents", headers=a["headers"], json={"name": "X", "agentType": "Coding", "permissions": ["rm_rf"]})
    assert bad.status_code == 422
    # B cannot attach an agent to a project they are not in
    r = client.post(f"{API}/agents", headers=b["headers"], json={"name": "Frontend Agent", "agentType": "Frontend", "projectIds": [pid]})
    assert r.status_code == 404
    # B cannot see A's agent until B joins the project
    assert client.get(f"{API}/agents/{agent['id']}", headers=b["headers"]).status_code == 404
    client.post(f"{API}/projects/{pid}/members", headers=a["headers"], json={"userId": b["id"], "role": "member"})
    assert client.get(f"{API}/agents/{agent['id']}", headers=b["headers"]).status_code == 200
    # but B cannot modify it
    assert client.patch(f"{API}/agents/{agent['id']}", headers=b["headers"], json={"description": "hijack"}).status_code == 403
    r = client.patch(f"{API}/agents/{agent['id']}", headers=a["headers"], json={"status": "connected", "permissions": ["memory_search"]})
    assert r.json()["status"] == "connected" and r.json()["permissions"] == ["memory_search"]
    assert [x["name"] for x in client.get(f"{API}/projects/{pid}/agents", headers=b["headers"]).json()] == ["Coding Agent"]


def test_directory_only_shows_co_members(client):
    a, b, c = register(client, "Ananya Rao"), register(client, "Daniel Kim"), register(client, "Outsider Person")
    pid = client.post(f"{API}/projects", headers=a["headers"], json={"name": "Shared"}).json()["id"]
    client.post(f"{API}/projects/{pid}/members", headers=a["headers"], json={"userId": b["id"]})
    names = {u["displayName"] for u in client.get(f"{API}/directory", headers=a["headers"]).json()["users"]}
    assert names == {"Ananya Rao", "Daniel Kim"}
    assert {u["displayName"] for u in client.get(f"{API}/directory", headers=c["headers"]).json()["users"]} == {"Outsider Person"}


def test_health_reports_real_components(client):
    body = client.get(f"{API}/system/health").json()
    comps = {c["key"]: c for c in body["components"]}
    assert comps["postgres"]["status"] == "ok" and "PostgreSQL" in comps["postgres"]["detail"]
    assert comps["pgvector"]["status"] == "ok"
    assert comps["mongodb"]["status"] == "ok"
    assert comps["mcp"]["status"] == "not_implemented"


def test_cors_allows_frontend_origin(client):
    r = client.options(f"{API}/auth/me", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"
    r = client.options(f"{API}/auth/me", headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in r.headers
    # a dev server that moved to another local port is allowed; a look-alike host is not
    r = client.options(f"{API}/auth/me", headers={"Origin": "http://localhost:5174", "Access-Control-Request-Method": "GET"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5174"
    r = client.options(f"{API}/auth/me", headers={"Origin": "http://localhost.evil.example:5173", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in r.headers


def test_unknown_route_error_shape(client):
    r = client.get(f"{API}/nope")
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"
