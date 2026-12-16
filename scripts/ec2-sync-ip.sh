#!/usr/bin/env bash
# Sync EC2 Public IPv4 to DuckDNS (or sslip.io fallback), update .env, and start/reload Docker Compose.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/agentmemory}"
ENV_FILE="${ENV_FILE:-${APP_DIR}/.env}"
SKIP_DOCKER="${SKIP_DOCKER:-0}"

if [ ! -f "$ENV_FILE" ]; then
    echo "[agentmemory-sync] No .env found at ${ENV_FILE}; skipping."
    exit 0
fi

read_env() {
    local key="$1"
    local val
    val=$(grep -E "^${key}=" "$ENV_FILE" | tail -n 1 | cut -d'=' -f2- || true)
    val="${val%$'\r'}"
    val="${val#\"}"
    val="${val%\"}"
    val="${val#\'}"
    val="${val%\'}"
    printf '%s' "$val"
}

upsert_env() {
    local key="$1"
    local val="$2"
    if grep -qE "^${key}=" "$ENV_FILE"; then
        local tmp
        tmp=$(mktemp)
        awk -v k="$key" -v v="$val" '
            BEGIN { FS="="; OFS="=" }
            $1 == k { print k, v; next }
            { print }
        ' "$ENV_FILE" > "$tmp"
        cat "$tmp" > "$ENV_FILE"
        rm -f "$tmp"
    else
        printf '\n%s=%s\n' "$key" "$val" >> "$ENV_FILE"
    fi
}

detect_public_ip() {
    if [ -n "${OVERRIDE_IP:-}" ]; then
        printf '%s' "$OVERRIDE_IP"
        return 0
    fi

    local ip="" token="" attempt=1
    while [ "$attempt" -le 10 ]; do
        token=$(curl -fsS -m 2 -X PUT "http://169.254.169.254/latest/api/token" \
            -H "X-aws-ec2-metadata-token-ttl-seconds: 60" 2>/dev/null || true)
        if [ -n "$token" ]; then
            ip=$(curl -fsS -m 2 -H "X-aws-ec2-metadata-token: ${token}" \
                "http://169.254.169.254/latest/meta-data/public-ipv4" 2>/dev/null || true)
        fi
        if [ -z "$ip" ]; then
            ip=$(curl -fsS -m 4 "https://checkip.amazonaws.com" 2>/dev/null | tr -d '[:space:]' || true)
        fi
        if [[ "$ip" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
            printf '%s' "$ip"
            return 0
        fi
        echo "[agentmemory-sync] Waiting for EC2 public IP (attempt ${attempt}/10)..." >&2
        sleep 2
        attempt=$((attempt + 1))
    done

    return 1
}

update_duckdns() {
    local subdomain="$1"
    local token="$2"
    local ip="$3"
    local attempt=1 resp=""

    while [ "$attempt" -le 3 ]; do
        resp=$(curl -fsS -m 10 "https://www.duckdns.org/update?domains=${subdomain}&token=${token}&ip=${ip}" 2>/dev/null || true)
        if [[ "$resp" == OK* ]]; then
            echo "[agentmemory-sync] DuckDNS updated: ${subdomain}.duckdns.org -> ${ip}"
            return 0
        fi
        echo "[agentmemory-sync] DuckDNS update attempt ${attempt}/3 did not return OK; retrying..." >&2
        sleep 2
        attempt=$((attempt + 1))
    done

    echo "[agentmemory-sync] ERROR: Failed to update DuckDNS for ${subdomain}.duckdns.org" >&2
    return 1
}

PUBLIC_IP=$(detect_public_ip) || {
    echo "[agentmemory-sync] ERROR: Could not determine EC2 public IPv4." >&2
    exit 1
}

DUCKDNS_SUBDOMAIN=$(read_env "DUCKDNS_SUBDOMAIN")
DUCKDNS_TOKEN=$(read_env "DUCKDNS_TOKEN")
AUTO_SYNC_SSLIP=$(read_env "AUTO_SYNC_SSLIP")
AUTO_SYNC_SSLIP="${AUTO_SYNC_SSLIP:-true}"
CURRENT_DOMAIN=$(read_env "DOMAIN")

TARGET_DOMAIN=""

if [ -n "$DUCKDNS_TOKEN" ] && [ -n "$DUCKDNS_SUBDOMAIN" ]; then
    update_duckdns "$DUCKDNS_SUBDOMAIN" "$DUCKDNS_TOKEN" "$PUBLIC_IP"
    TARGET_DOMAIN="${DUCKDNS_SUBDOMAIN}.duckdns.org"
elif [ "${AUTO_SYNC_SSLIP,,}" = "true" ] && { [ -z "$CURRENT_DOMAIN" ] || [ "$CURRENT_DOMAIN" = "YOUR_EC2_PUBLIC_IP.sslip.io" ] || [[ "$CURRENT_DOMAIN" == *.sslip.io ]]; }; then
    TARGET_DOMAIN="${PUBLIC_IP}.sslip.io"
    echo "[agentmemory-sync] Using sslip.io domain: ${TARGET_DOMAIN}"
else
    echo "[agentmemory-sync] Keeping custom DOMAIN=${CURRENT_DOMAIN} (public IP=${PUBLIC_IP})."
fi

if [ -n "$TARGET_DOMAIN" ]; then
    upsert_env "DOMAIN" "$TARGET_DOMAIN"
    upsert_env "CORS_ORIGINS" "https://${TARGET_DOMAIN}"
    upsert_env "MCP_PUBLIC_URL" "https://${TARGET_DOMAIN}/mcp"
    upsert_env "AGENTMEMORY_MCP_ALLOWED_HOSTS" "localhost:*,127.0.0.1:*,mcp_server:*,${TARGET_DOMAIN},*.duckdns.org,*.sslip.io"
fi

if [ "$SKIP_DOCKER" != "1" ]; then
    cd "$APP_DIR"
    docker compose up -d
fi
