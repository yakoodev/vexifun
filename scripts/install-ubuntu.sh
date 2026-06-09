#!/usr/bin/env bash
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo bash scripts/install-ubuntu.sh"
  exit 1
fi

apt-get update
apt-get install -y curl ca-certificates gnupg nginx certbot python3-certbot-nginx build-essential

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

mkdir -p /var/www/certbot
nginx -t
systemctl enable nginx
systemctl reload nginx

echo "Base packages installed. Next: npm install, cp .env.example .env, edit .env, npm run init."
