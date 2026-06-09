#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"
CF_TOKEN_FILE="${3:-/root/.secrets/cloudflare.ini}"

if [[ ! "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]; then
  echo "Invalid domain: $DOMAIN" >&2
  exit 2
fi
if [[ -z "$EMAIL" ]]; then
  echo "Email is required" >&2
  exit 2
fi
if [[ ! -f "$CF_TOKEN_FILE" ]]; then
  echo "Cloudflare credentials file not found: $CF_TOKEN_FILE" >&2
  echo "Create it with: dns_cloudflare_api_token = YOUR_TOKEN" >&2
  exit 2
fi

apt-get update
apt-get install -y python3-certbot-dns-cloudflare
chmod 600 "$CF_TOKEN_FILE"
certbot certonly \
  --dns-cloudflare \
  --dns-cloudflare-credentials "$CF_TOKEN_FILE" \
  --agree-tos --no-eff-email -m "$EMAIL" \
  -d "$DOMAIN" -d "*.$DOMAIN"
systemctl reload nginx
