const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const envPath = path.join(root, '.env');
const examplePath = path.join(root, '.env.example');

function token(bytes = 6) {
  return crypto.randomBytes(bytes).toString('hex');
}

function replaceLine(text, key, value) {
  const re = new RegExp(`^${key}=.*$`, 'm');
  if (re.test(text)) return text.replace(re, `${key}=${value}`);
  return `${text.trimEnd()}\n${key}=${value}\n`;
}

function readValue(text, key) {
  const match = text.match(new RegExp(`^${key}=(.*)$`, 'm'));
  return match ? match[1].trim() : '';
}

function ensureLocalEnv(env, forceSecrets = false) {
  let out = env;
  const currentAdminPath = readValue(out, 'ADMIN_PATH');
  const currentPassword = readValue(out, 'ADMIN_PASSWORD');
  const currentSecret = readValue(out, 'SESSION_SECRET');

  out = replaceLine(out, 'BASE_DOMAIN', 'vexifun.local');
  out = replaceLine(out, 'NODE_ENV', 'development');
  out = replaceLine(out, 'COOKIE_SECURE', '0');
  out = replaceLine(out, 'ALLOW_SERVER_ACTIONS', '0');

  const shouldReplaceAdminPath = forceSecrets || !currentAdminPath || currentAdminPath === 'vx-8f2c9a7d' || currentAdminPath === 'admin';
  const shouldReplacePassword = forceSecrets || !currentPassword || currentPassword === 'change-me-now';
  const shouldReplaceSecret = forceSecrets || !currentSecret || currentSecret === 'change-this-long-random-string' || currentSecret === 'change-this-secret';

  if (shouldReplaceAdminPath) out = replaceLine(out, 'ADMIN_PATH', `vx-${token(4)}`);
  if (shouldReplacePassword) out = replaceLine(out, 'ADMIN_PASSWORD', `vf-${token(8)}`);
  if (shouldReplaceSecret) out = replaceLine(out, 'SESSION_SECRET', token(32));
  if (!readValue(out, 'ADMIN_USERNAME')) out = replaceLine(out, 'ADMIN_USERNAME', 'admin');

  return out;
}

const force = process.argv.includes('--force');
let env;
let created = false;

if (fs.existsSync(envPath)) {
  env = fs.readFileSync(envPath, 'utf8');
} else {
  env = fs.readFileSync(examplePath, 'utf8');
  created = true;
}

env = ensureLocalEnv(env, force);
fs.writeFileSync(envPath, env);

const adminPath = readValue(env, 'ADMIN_PATH');
const username = readValue(env, 'ADMIN_USERNAME') || 'admin';
const password = readValue(env, 'ADMIN_PASSWORD');

if (created) {
  console.log('Created .env for local testing.');
} else if (force) {
  console.log('Re-generated local .env secrets.');
} else {
  console.log('Updated .env for local testing. Existing custom secrets were preserved.');
  console.log('Use `npm run setup:local -- --force` to regenerate ADMIN_PATH, SESSION_SECRET and ADMIN_PASSWORD.');
}

console.log(`Admin URL: http://127.0.0.1:3000/${adminPath}`);
console.log(`Login: ${username}`);
console.log(`Password: ${password}`);
console.log('\nMain page: http://127.0.0.1:3000');
console.log('\nFor wildcard browser tests add this to hosts:');
console.log('127.0.0.1 vexifun.local vpn.vexifun.local test.vexifun.local');
console.log('\nThen open:');
console.log('http://vexifun.local:3000');
console.log('http://vpn.vexifun.local:3000');
