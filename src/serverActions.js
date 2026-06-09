const path = require('path');
const { execFile } = require('child_process');
const { db, now } = require('./db');
const { isValidDomain } = require('./utils/validation');
require('dotenv').config();

const scriptsDir = path.resolve(__dirname, '..', 'scripts');
const allowActions = () => process.env.ALLOW_SERVER_ACTIONS === '1';
const timeoutMs = () => Number(process.env.SERVER_ACTION_TIMEOUT_MS || 180000);

function logTask(action, target, ok, output) {
  db.prepare('INSERT INTO server_task_logs(action, target, ok, output, created_at) VALUES(?, ?, ?, ?, ?)')
    .run(action, target || '', ok ? 1 : 0, String(output || '').slice(0, 12000), now());
}

function runScript(scriptName, args, target) {
  return new Promise((resolve) => {
    if (!allowActions()) {
      const output = 'Server actions are disabled. Set ALLOW_SERVER_ACTIONS=1 in .env on your VPS to enable nginx/certbot operations.';
      logTask(scriptName, target, false, output);
      resolve({ ok: false, output });
      return;
    }

    const scriptPath = path.join(scriptsDir, scriptName);
    execFile(scriptPath, args, { timeout: timeoutMs(), maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      const output = `${stdout || ''}${stderr || ''}`.trim();
      const ok = !error;
      logTask(scriptName, target, ok, output || (ok ? 'OK' : String(error)));
      resolve({ ok, output: output || (error ? String(error) : 'OK') });
    });
  });
}

function renderNginxConfig(domain, port, withSsl = false) {
  if (!isValidDomain(domain)) throw new Error('Invalid domain');
  const safePort = Number(port || process.env.PORT || 3000);
  if (!Number.isInteger(safePort) || safePort < 1 || safePort > 65535) throw new Error('Invalid port');

  if (!withSsl) {
    return `server {
    listen 80;
    listen [::]:80;
    server_name ${domain} *.${domain};

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        proxy_pass http://127.0.0.1:${safePort};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}`;
  }

  return `server {
    listen 80;
    listen [::]:80;
    server_name ${domain} *.${domain};
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name ${domain} *.${domain};

    ssl_certificate /etc/letsencrypt/live/${domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${domain}/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

    location / {
        proxy_pass http://127.0.0.1:${safePort};
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}`;
}

async function applyNginx(domain, port, withSsl) {
  if (!isValidDomain(domain)) return { ok: false, output: 'Invalid domain' };
  return runScript('apply-nginx-site.sh', [domain, String(port), withSsl ? 'ssl' : 'http'], domain);
}

async function issueHttpCert(domain, email) {
  if (!isValidDomain(domain)) return { ok: false, output: 'Invalid domain' };
  return runScript('issue-cert-http.sh', [domain, email || process.env.LETSENCRYPT_EMAIL || ''], domain);
}

async function issueWildcardManual(domain, email) {
  if (!isValidDomain(domain)) return { ok: false, output: 'Invalid domain' };
  return runScript('issue-cert-wildcard-manual.sh', [domain, email || process.env.LETSENCRYPT_EMAIL || ''], domain);
}

async function reloadNginx() {
  return runScript('reload-nginx.sh', [], 'nginx');
}

module.exports = {
  allowActions,
  renderNginxConfig,
  applyNginx,
  issueHttpCert,
  issueWildcardManual,
  reloadNginx
};
