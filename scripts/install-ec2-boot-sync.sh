#!/usr/bin/env bash
# Install the AgentMemory EC2 boot-sync systemd service so DuckDNS / .env stay synced on every start/reboot.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
    echo "Please run as root: sudo bash $0" >&2
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

install -m 0755 "${SCRIPT_DIR}/ec2-sync-ip.sh" /usr/local/bin/agentmemory-sync-ip.sh

if [ -f "${APP_DIR}/.env" ]; then
    chmod 600 "${APP_DIR}/.env"
fi

cat > /etc/systemd/system/agentmemory-sync-ip.service <<EOF
[Unit]
Description=Sync EC2 Public IP (DuckDNS / sslip.io) and start AgentMemory containers
After=network-online.target docker.service
Wants=network-online.target
Requires=docker.service

[Service]
Type=oneshot
Environment=APP_DIR=${APP_DIR}
ExecStart=/usr/local/bin/agentmemory-sync-ip.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable agentmemory-sync-ip.service
echo "Installed and enabled agentmemory-sync-ip.service (APP_DIR=${APP_DIR})."
echo "Run 'sudo systemctl start agentmemory-sync-ip.service' to test immediately."
