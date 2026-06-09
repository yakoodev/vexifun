#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"

if [[ ! "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]; then
  echo "Invalid domain: $DOMAIN" >&2
  exit 2
fi
if [[ -z "$EMAIL" ]]; then
  echo "Email is required" >&2
  exit 2
fi

certbot --nginx --agree-tos --no-eff-email -m "$EMAIL" -d "$DOMAIN"
systemctl reload nginx
