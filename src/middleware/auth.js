function adminBase(req) {
  return (req.app && req.app.locals && req.app.locals.adminBase) || '/gate-8f3c9a7d';
}

function adminUrl(req, suffix = '') {
  const base = adminBase(req);
  if (!suffix) return base;
  return `${base}/${String(suffix).replace(/^\/+/, '')}`;
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.admin) return next();
  return res.redirect(adminUrl(req, '/login'));
}

function attachAdminLocals(req, res, next) {
  res.locals.admin = req.session ? req.session.admin : null;
  res.locals.adminBase = adminBase(req);
  res.locals.adminUrl = (suffix = '') => adminUrl(req, suffix);
  res.locals.flash = req.session ? req.session.flash : null;
  if (req.session) req.session.flash = null;
  if (req.session && !req.session.csrfToken) {
    req.session.csrfToken = Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  res.locals.csrfToken = req.session ? req.session.csrfToken : '';
  next();
}

function csrf(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  if (!req.path.startsWith(adminBase(req))) return next();
  const token = req.body && req.body._csrf;
  if (!req.session || !req.session.csrfToken || token !== req.session.csrfToken) {
    return res.status(403).send('CSRF token mismatch');
  }
  next();
}

function flash(req, type, message) {
  req.session.flash = { type, message };
}

module.exports = { requireAdmin, attachAdminLocals, csrf, flash };
