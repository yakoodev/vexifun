function cleanHost(hostHeader = '') {
  return String(hostHeader).split(':')[0].trim().toLowerCase();
}

function isValidDomain(domain) {
  const value = String(domain || '').trim().toLowerCase();
  if (value.length < 4 || value.length > 253) return false;
  if (value.includes('..')) return false;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value);
}

function isValidSubdomain(subdomain) {
  const value = String(subdomain || '').trim().toLowerCase();
  if (value.length < 1 || value.length > 63) return false;
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value);
}

function isValidCode(code) {
  const value = String(code || '').trim().toLowerCase();
  if (value.length < 2 || value.length > 64) return false;
  return /^[a-z0-9][a-z0-9_-]*[a-z0-9]$/.test(value);
}

function isSafeUrl(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    return ['http:', 'https:', 'tg:'].includes(parsed.protocol);
  } catch (_err) {
    return false;
  }
}

function toInt(value, fallback = 0) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

module.exports = {
  cleanHost,
  isValidDomain,
  isValidSubdomain,
  isValidCode,
  isSafeUrl,
  toInt,
  escapeHtml
};
