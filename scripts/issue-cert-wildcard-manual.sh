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

cat <<INFO
Wildcard certificates require a DNS challenge.
Certbot will ask you to create a TXT record like:
_acme-challenge.$DOMAIN = <token>

This manual mode is good for first issue/testing, but automated renewals require a DNS plugin for your registrar/DNS provider.
INFO

certbot certonly --manual --preferred-challenges dns --agree-tos --no-eff-email -m "$EMAIL" -d "$DOMAIN" -d "*.$DOMAIN"
