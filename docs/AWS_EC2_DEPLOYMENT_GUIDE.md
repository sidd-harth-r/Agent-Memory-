# AgentMemory — AWS EC2 Deployment Guide

A step-by-step guide for deploying **AgentMemory** (React Frontend, FastAPI Backend, Remote Streamable HTTP MCP Server, PostgreSQL + pgvector, MongoDB, and Caddy HTTPS) to a single **AWS EC2 `t3.large`** instance in `ap-south-1` (Mumbai).

> **Important**: Commands are explicitly labeled **[Windows (Local)]** or **[Ubuntu EC2]**. Never run EC2 server commands on your local machine or commit `.env` / `.pem` files to Git.

---

## Architecture Overview

```text
Antigravity / Browser
        │
        │ HTTPS (:443) via <EC2_PUBLIC_IP>.sslip.io (Let's Encrypt)
        ▼
┌──────────────────────────────────────────────────────────┐
│ AWS EC2 t3.large (Ubuntu 24.04 LTS, 2 vCPU, 8 GB RAM)    │
│                                                          │
│  Caddy (:80 -> :443)                                     │
│   ├── /*            ──► frontend (Nginx SPA)             │
│   ├── /api/*, /docs ──► backend (FastAPI :8000)          │
│   └── /mcp          ──► mcp_server (Streamable HTTP :8765)│
│                           └── forwards Bearer token ─────┘
│                                                          │
│  Internal Docker Network (agentmemory_net)               │
│   ├── postgres (pgvector/pgvector:pg16) [volume: pgdata] │
│   └── mongodb (mongo:7)               [volume: mongodata]│
└──────────────────────────────────────────────────────────┘
```

### Authentication Model: Per-User Token Pass-Through + Revocable PATs
- The **MCP Server** uses **Per-User Token Pass-Through**: it extracts `Authorization: Bearer <token>` (and optional `X-Agent-Id`) from each incoming HTTP request and forwards it directly to FastAPI using async `ContextVar` isolation.
- Developers generate long-lived, individually revocable **Personal Access Tokens (`am_pat_...`)** in **Settings → MCP integration** (or via `POST /api/v1/tokens`), while the web UI continues using 12-hour JWTs.

---

## Part A — AWS Preparation (AWS Console)

### A.1 Launch the EC2 Instance
1. **What**: Open AWS Console → **EC2** → Region **Asia Pacific (Mumbai) `ap-south-1`** → **Launch instances**.
2. **Why**: Keeps latency low in India and stays within your `$100` AWS credits using a single instance (no NAT Gateway, no Load Balancer, no RDS).
3. **Settings**:
   - **Name**: `agentmemory-prod`
   - **AMI**: `Ubuntu Server 24.04 LTS (HVM), SSD Volume Type` (64-bit x86)
   - **Instance type**: `t3.large` (2 vCPUs, 8 GB RAM — needed for PyTorch + `BAAI/bge-small-en-v1.5` embeddings + PostgreSQL + MongoDB)
   - **Key pair**: Create a new `.pem` key pair (e.g. `agentmemory-key.pem`) and save it to `C:\Users\<YOU>\.ssh\agentmemory-key.pem`.
   - **Storage**: `1x 50 GiB gp3` EBS root volume.
   - **Security Group** (Firewall):
     | Type | Protocol | Port | Source | Purpose |
     | :--- | :--- | :--- | :--- | :--- |
     | SSH | TCP | `22` | **My IP** | Secure SSH administration only from your IP |
     | HTTP | TCP | `80` | `0.0.0.0/0` | Let's Encrypt ACME challenge + HTTP→HTTPS redirect |
     | HTTPS | TCP | `443` | `0.0.0.0/0` | Encrypted Frontend, REST API, and Remote MCP |
     > **Never** open `5432`, `5433`, `27017`, `8000`, or `8765` in the Security Group.
4. **Verify**: Click **Launch instance**, wait until **Instance state** is `Running`, and note the **Public IPv4 address** (e.g. `13.232.100.50`).

### A.2 Connect via SSH
**[Windows (Local)]** (PowerShell):
```powershell
# Fix key permissions if needed, then connect
ssh -i "$env:USERPROFILE\.ssh\agentmemory-key.pem" ubuntu@<EC2_PUBLIC_IP>
```
- **Expected**: You see `ubuntu@ip-...:~$`.
- **Troubleshooting**:
  - *Connection timed out*: Your public IP changed or Port 22 is not open to **My IP** in the Security Group.
  - *Permissions are too open*: Right-click `.pem` → Properties → Security → Advanced → Disable inheritance and keep only your user with Read access.

---

## Part B — Server Preparation

**[Ubuntu EC2]**:
```bash
# 1. Update Ubuntu packages
sudo apt-get update && sudo apt-get upgrade -y

# 2. Install Docker & Docker Compose plugin (official Docker repository)
sudo apt-get install -y ca-certificates curl gnupg git
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

# 3. Allow 'ubuntu' user to run docker without sudo
sudo usermod -aG docker $USER
newgrp docker

# 4. Verify Docker & Compose
docker --version
docker compose version

# 5. Prepare deployment directory
sudo mkdir -p /opt/agentmemory
sudo chown -R $USER:$USER /opt/agentmemory
```
- **Expected**: `Docker version 27.x` and `Docker Compose version v2.x`.

---

## Part C — Application Deployment

### C.1 Transfer the Project to EC2
Option 1 (**Git**, recommended):
**[Ubuntu EC2]**:
```bash
cd /opt/agentmemory
git clone <YOUR_REPO_URL> .
```
Option 2 (**SCP from Windows**, if not using a remote Git repo):
**[Windows (Local)]** (from `d:\Projects\Agent Memory`):
```powershell
scp -i "$env:USERPROFILE\.ssh\agentmemory-key.pem" -r backend frontend mcp_server caddy docker-compose.yml .env.example ubuntu@<EC2_PUBLIC_IP>:/opt/agentmemory/
```

### C.2 Configure Production Environment Variables
**[Ubuntu EC2]**:
```bash
cd /opt/agentmemory
cp .env.example .env

# Generate strong secrets
echo "Suggested POSTGRES_PASSWORD: $(openssl rand -base64 24 | tr -dc 'A-Za-z0-9')"
echo "Suggested JWT_SECRET:        $(openssl rand -hex 32)"

nano .env
```
Set these values in `.env` (for permanent DuckDNS URL `agentmemory-hub.duckdns.org`, or leave `DUCKDNS_TOKEN=` empty to use `<EC2_PUBLIC_IP>.sslip.io`):
```env
DOMAIN=agentmemory-hub.duckdns.org
DUCKDNS_SUBDOMAIN=agentmemory-hub
DUCKDNS_TOKEN=<your_duckdns_token>
AUTO_SYNC_SSLIP=true
APP_ENV=production
POSTGRES_PASSWORD=<generated_password>
JWT_SECRET=<generated_64_char_hex>
CORS_ORIGINS=https://agentmemory-hub.duckdns.org
CORS_ORIGIN_REGEX=
MCP_PUBLIC_URL=https://agentmemory-hub.duckdns.org/mcp
AGENTMEMORY_MCP_ALLOWED_HOSTS=localhost:*,127.0.0.1:*,mcp_server:*,agentmemory-hub.duckdns.org,*.duckdns.org,*.sslip.io
```

### C.3 Build and Start Containers
**[Ubuntu EC2]**:
```bash
cd /opt/agentmemory
docker compose build
docker compose up -d
```
- **Note**: The first `backend` build downloads CPU-only PyTorch (~200 MB) and the first startup downloads `BAAI/bge-small-en-v1.5` (~130 MB) into the `hf_cache` volume.
- **Verify**:
```bash
docker compose ps
docker compose logs -f backend
```
- **Expected**: All 6 services (`postgres`, `mongodb`, `backend`, `mcp_server`, `frontend`, `caddy`) show `Up (healthy)` (or `Up` for `caddy`). `backend` logs show `Running Alembic database migrations...` and `Loaded embedding model BAAI/bge-small-en-v1.5 (384 dims)`.

### C.4 Optional: Seed Initial Demo Data
If you want the sample project and seed memories:
**[Ubuntu EC2]**:
```bash
docker compose exec backend python -m app.seed.run
```

### C.5 Automatic IP Sync on EC2 Start/Reboot (DuckDNS + `sslip.io`)
Install the `systemd` boot service so every time you start the EC2 instance, Ubuntu automatically detects the new Public IPv4, updates DuckDNS (`agentmemory-hub.duckdns.org`) or `.env`, and starts all containers:
**[Ubuntu EC2]**:
```bash
cd /opt/agentmemory
sudo bash scripts/install-ec2-boot-sync.sh
sudo systemctl start agentmemory-sync-ip.service
sudo systemctl status agentmemory-sync-ip.service --no-pager
```
- **Verify**: `journalctl -u agentmemory-sync-ip.service --no-pager` shows `[agentmemory-sync] DuckDNS updated: agentmemory-hub.duckdns.org -> <EC2_PUBLIC_IP>` (or `Using sslip.io domain` if `DUCKDNS_TOKEN` is empty).

---

## Part D — HTTPS & Domain Verification (`sslip.io`)

Because no custom domain is owned, `<EC2_PUBLIC_IP>.sslip.io` resolves automatically to `<EC2_PUBLIC_IP>` via free wildcard DNS, allowing **Caddy** to obtain a real **Let's Encrypt** TLS certificate automatically.

**[Ubuntu EC2]**:
```bash
# Check Caddy TLS certificate logs
docker compose logs caddy | tail -n 30

# Verify HTTPS endpoints
curl -i https://<EC2_PUBLIC_IP>.sslip.io/health
curl -i https://<EC2_PUBLIC_IP>.sslip.io/api/v1/system/health
```
- **Expected**: HTTP `200 OK` with valid TLS (no `-k` flag needed!).
- **Troubleshooting**:
  - *ACME / TLS handshake error*: Ensure Security Group ports `80` and `443` are open to `0.0.0.0/0` and `DOMAIN` in `.env` has no `https://` prefix or trailing slash.
  - *Alternative if `sslip.io` is blocked*: Use DuckDNS (`<your-name>.duckdns.org`) or set `DOMAIN=:80` temporarily for HTTP-only testing.

---

## Part E — Remote MCP Integration (Antigravity)

1. Open `https://<EC2_PUBLIC_IP>.sslip.io` in your browser.
2. Register or sign in → go to **Settings → MCP integration**.
3. Under **Personal Access Tokens**, enter a label (e.g. `Antigravity Windows`) and click **Generate token**. Copy the `am_pat_...` token (shown once).
4. In Antigravity's MCP configuration (`mcp_config.json`), add or update the `agentmemory` server:

```json
{
  "mcpServers": {
    "agentmemory": {
      "serverUrl": "https://<EC2_PUBLIC_IP>.sslip.io/mcp",
      "headers": {
        "Authorization": "Bearer am_pat_YOUR_COPIED_TOKEN"
      }
    }
  }
}
```
> **Switching back to Local STDIO**: Keep a separate `"agentmemory-local"` entry using `"command"` + `"args": ["run_server.py"]`, or swap the `"agentmemory"` block when developing offline.

5. **Verify**:
   - Restart / reload MCP servers in Antigravity and confirm all 3 tools are discovered: `get_relevant_context`, `search_memories`, `propose_memory`.
   - Test `propose_memory` with a sample decision, then open a **fresh** chat session and call `get_relevant_context` to confirm cloud persistence.
   - Test auth failure from **[Windows (Local)]**:
     ```powershell
     curl.exe -i -X POST https://<EC2_PUBLIC_IP>.sslip.io/mcp -H "Content-Type: application/json" -d "{}"
     ```
     Expected: `401 Unauthorized`.

---

## Part F — Frontend Verification

1. Visit `https://<EC2_PUBLIC_IP>.sslip.io`.
2. Sign in / register → navigate to `/overview`, `/memories`, `/search`, `/settings`.
3. **Refresh test**: Press `F5` on `https://<EC2_PUBLIC_IP>.sslip.io/memories` — Nginx `try_files` serves the SPA cleanly (no `404`).
4. Open Browser DevTools (`F12` → Console & Network): confirm zero CORS errors, zero `127.0.0.1:8000` requests, and `/api/v1/system/health` shows `postgres`, `pgvector`, `mongodb`, `embedding`, `rest`, and `mcp` all `ok`.

---

## Part G — Maintenance, Backups & AWS Cost Protection

### G.1 Stopping & Starting EC2 (Protect Your $100 Credits!)
When you are not using AgentMemory:
1. **[Ubuntu EC2]** (graceful DB flush):
   ```bash
   cd /opt/agentmemory && docker compose stop
   ```
2. **AWS Console**: Select `agentmemory-prod` → **Instance state → Stop instance**.
3. **Important Cost Facts**:
   - Stopping EC2 stops **compute charges** (`t3.large` ~$0.067/hr), **but**:
   - **50 GB EBS gp3** continues charging (~`$4.00/month`).
   - **Public IPv4**: If you stop and start EC2 without an Elastic IP, AWS assigns a **new Public IPv4** on start. With **DuckDNS + `agentmemory-sync-ip.service`** (Part C.5) enabled, the EC2 server updates DuckDNS and restarts all containers automatically on boot — so your Web UI (`https://agentmemory-hub.duckdns.org`) and Antigravity `mcp_config.json` (`https://agentmemory-hub.duckdns.org/mcp`) never need editing. (If using `sslip.io` without DuckDNS, update `serverUrl` in `mcp_config.json` to the new `<NEW_IP>.sslip.io/mcp`.)
   - **Terminating**: When completely done with the project, **Terminate** the instance and verify under **EC2 → Volumes** and **Snapshots** that no unattached EBS volumes remain.

### G.2 Updating & Rebuilding
**[Ubuntu EC2]**:
```bash
cd /opt/agentmemory
git pull
docker compose build backend mcp_server frontend
docker compose up -d
```

### G.3 Backups & Restore
**[Ubuntu EC2]**:
```bash
# Backup PostgreSQL + pgvector
docker compose exec -T postgres pg_dump -U agentmemory -d agentmemory | gzip > ~/pg_backup_$(date +%F).sql.gz

# Backup MongoDB
docker compose exec -T mongodb mongodump --db agentmemory --archive --gzip > ~/mongo_backup_$(date +%F).archive.gz

# Restore PostgreSQL
gunzip -c ~/pg_backup_YYYY-MM-DD.sql.gz | docker compose exec -T postgres psql -U agentmemory -d agentmemory

# Restore MongoDB
docker compose exec -T mongodb mongorestore --archive --gzip --drop < ~/mongo_backup_YYYY-MM-DD.archive.gz
```

### G.4 Monitoring & Safe Cleanup
**[Ubuntu EC2]**:
```bash
docker stats --no-stream          # RAM & CPU per container
df -h                             # Disk usage
docker image prune -f             # Remove dangling images (SAFE)
# NEVER run 'docker volume prune' or 'docker compose down -v' unless you want to wipe databases!
```
