const express = require('express');
const session = require('express-session');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const { seed, defaultHomepage } = require('./bootstrap');
const { db, now, getSetting, setSetting, verifyAdmin, changeAdminPassword, statCount } = require('./db');
const { requireAdmin, attachAdminLocals, csrf, flash } = require('./middleware/auth');
const { cleanHost, isValidDomain, isValidSubdomain, isValidCode, isSafeUrl, toInt, escapeHtml } = require('./utils/validation');
const serverActions = require('./serverActions');
require('dotenv').config();

seed();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

function normalizeAdminPath(raw) {
  const fallback = 'gate-8f3c9a7d';
  let value = String(raw || fallback).trim().replace(/^\/+|\/+$/g, '');
  const reserved = new Set(['admin', 'login', 'logout', 'go', 'healthz', 'site-assets', 'admin-assets', 'assets']);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{5,63}$/.test(value) || reserved.has(value.toLowerCase())) {
    value = fallback;
  }
  return `/${value}`;
}

const ADMIN_BASE = normalizeAdminPath(process.env.ADMIN_PATH);
function adminRoute(suffix = '') {
  if (!suffix) return ADMIN_BASE;
  return `${ADMIN_BASE}/${String(suffix).replace(/^\/+/, '')}`;
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false
}));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));
app.use(express.json({ limit: '2mb' }));
app.locals.adminBase = ADMIN_BASE;
app.locals.adminAssetBase = adminRoute('/assets');
app.use(adminRoute('/assets'), express.static(path.join(__dirname, '..', 'public', 'admin'), { maxAge: '1h' }));
app.use('/site-assets', express.static(path.join(__dirname, '..', 'public', 'site'), { maxAge: '1h' }));
app.use('/brand-assets', express.static(path.join(__dirname, '..', 'public', 'brand'), { maxAge: '1h' }));
app.get('/favicon.ico', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'brand', 'favicon.ico')));
app.get('/site.webmanifest', (_req, res) => res.type('application/manifest+json').sendFile(path.join(__dirname, '..', 'public', 'brand', 'site.webmanifest')));
app.get('/og-image.png', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'brand', 'social-banner.png')));
app.get('/telegram-banner.png', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'brand', 'telegram-banner.png')));

app.use(session({
  name: 'vexifun.sid',
  secret: process.env.SESSION_SECRET || 'change-this-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === '1'
  }
}));
app.use(attachAdminLocals);
app.use(csrf);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false
});

function getAppSettings() {
  return getSetting('app', {
    name: process.env.APP_NAME || 'VexiFun',
    baseDomain: process.env.BASE_DOMAIN || 'vexifun.fun',
    footer: ''
  });
}

function recordPageView(req, route) {
  db.prepare('INSERT INTO page_views(route, host, ip, user_agent, referer, created_at) VALUES(?, ?, ?, ?, ?, ?)')
    .run(route, req.headers.host || '', req.ip || '', req.get('user-agent') || '', req.get('referer') || '', now());
}

function loadButtonsForLinks(links, onlyEnabled = true) {
  if (!links.length) return links;
  const ids = links.map((link) => link.id);
  const placeholders = ids.map(() => '?').join(',');
  const enabledSql = onlyEnabled ? 'AND enabled = 1' : '';
  const buttons = db.prepare(`
    SELECT * FROM referral_buttons
    WHERE referral_id IN (${placeholders}) ${enabledSql}
    ORDER BY sort_order ASC, id ASC
  `).all(...ids);
  const byReferral = new Map();
  buttons.forEach((button) => {
    if (!byReferral.has(button.referral_id)) byReferral.set(button.referral_id, []);
    byReferral.get(button.referral_id).push(button);
  });
  return links.map((link) => ({ ...link, buttons: byReferral.get(link.id) || [] }));
}

function enabledReferralLinks() {
  const links = db.prepare('SELECT * FROM referral_links WHERE enabled = 1 ORDER BY sort_order ASC, id DESC').all();
  return loadButtonsForLinks(links, true);
}

function allReferralLinks() {
  const links = db.prepare('SELECT * FROM referral_links ORDER BY sort_order ASC, id DESC').all();
  return loadButtonsForLinks(links, false);
}

function lastNDays(days = 14) {
  const out = [];
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i -= 1) {
    const item = new Date(d);
    item.setDate(d.getDate() - i);
    out.push(item.toISOString().slice(0, 10));
  }
  return out;
}

function loadDashboardData() {
  const days = lastNDays(14);
  const clickRows = db.prepare(`
    SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
    FROM click_logs
    WHERE created_at >= datetime('now', '-14 days')
    GROUP BY day
  `).all();
  const viewRows = db.prepare(`
    SELECT substr(created_at, 1, 10) as day, COUNT(*) as count
    FROM page_views
    WHERE created_at >= datetime('now', '-14 days')
    GROUP BY day
  `).all();
  const clickMap = new Map(clickRows.map((row) => [row.day, row.count]));
  const viewMap = new Map(viewRows.map((row) => [row.day, row.count]));
  const daily = days.map((day) => ({
    day,
    label: day.slice(5),
    clicks: clickMap.get(day) || 0,
    views: viewMap.get(day) || 0
  }));
  const topLinks = db.prepare(`
    SELECT code, title, clicks
    FROM referral_links
    ORDER BY clicks DESC, sort_order ASC, id ASC
    LIMIT 8
  `).all();
  const topButtons = db.prepare(`
    SELECT l.code as link_code, l.title as link_title, b.code as button_code, b.label, b.clicks
    FROM referral_buttons b
    JOIN referral_links l ON l.id = b.referral_id
    ORDER BY b.clicks DESC, l.sort_order ASC, b.sort_order ASC
    LIMIT 8
  `).all();
  const routeViews = db.prepare(`
    SELECT route, COUNT(*) as views
    FROM page_views
    GROUP BY route
    ORDER BY views DESC
    LIMIT 8
  `).all();
  const totalClicks = db.prepare('SELECT COALESCE(COUNT(*), 0) as total FROM click_logs').get().total;
  const totalViews = db.prepare('SELECT COALESCE(COUNT(*), 0) as total FROM page_views').get().total;
  return { daily, topLinks, topButtons, routeViews, totalClicks, totalViews };
}

function parsePageAutoTarget(raw) {
  const [referralCode = '', buttonCode = ''] = String(raw || '').split('||');
  return {
    referralCode: referralCode.trim().toLowerCase(),
    buttonCode: buttonCode.trim().toLowerCase()
  };
}


function buildWildcardPageFromBody(body) {
  const { referralCode, buttonCode } = parsePageAutoTarget(body.auto_open_target);
  const contentJson = String(body.content_json || '{}').trim() || '{}';
  JSON.parse(contentJson);
  return {
    id: toInt(body.id, 0),
    subdomain: String(body.subdomain || 'preview').trim().toLowerCase() || 'preview',
    title: String(body.title || 'VexiFun').trim() || 'VexiFun',
    meta_description: String(body.meta_description || '').trim(),
    content_html: String(body.content_html || '').trim(),
    content_json: contentJson,
    custom_css: String(body.custom_css || ''),
    custom_js: String(body.custom_js || ''),
    enabled: body.enabled ? 1 : 0,
    show_links: body.show_links ? 1 : 0,
    auto_open_enabled: body.auto_open_enabled ? 1 : 0,
    auto_open_referral_code: referralCode,
    auto_open_button_code: buttonCode,
    auto_open_delay_ms: Math.max(0, Math.min(5000, toInt(body.auto_open_delay_ms, 380))),
    auto_open_new_tab: body.auto_open_new_tab ? 1 : 0
  };
}

function resolveAutoOpenTarget(page) {
  if (!page || !page.auto_open_enabled || !page.auto_open_referral_code) return null;
  const code = String(page.auto_open_referral_code || '').toLowerCase();
  const buttonCode = String(page.auto_open_button_code || '').toLowerCase();
  if (!isValidCode(code)) return null;
  const link = db.prepare('SELECT * FROM referral_links WHERE code = ? AND enabled = 1').get(code);
  if (!link) return null;
  let href = `/go/${link.code}`;
  let label = link.button_text || 'Открыть';
  if (buttonCode && isValidCode(buttonCode)) {
    const button = db.prepare('SELECT * FROM referral_buttons WHERE referral_id = ? AND code = ? AND enabled = 1').get(link.id, buttonCode);
    if (button) {
      href = `/go/${link.code}/${button.code}`;
      label = button.label || label;
    }
  }
  return {
    href,
    label,
    delay: Math.max(0, Math.min(5000, toInt(page.auto_open_delay_ms, 450))),
    newTab: Boolean(page.auto_open_new_tab)
  };
}

function normalizeArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function normalizeButtonPayload(buttonsRaw) {
  if (!buttonsRaw || typeof buttonsRaw !== 'object') return [];
  return Object.values(buttonsRaw).map((button) => ({
    id: toInt(button.id, 0),
    code: String(button.code || '').trim().toLowerCase(),
    label: String(button.label || '').trim(),
    url: String(button.url || '').trim(),
    enabled: button.enabled === undefined ? 0 : 1,
    delete: String(button.delete || '0') === '1',
    sort_order: toInt(button.sort_order, 100)
  }));
}

function saveReferralButtons(referralId, buttonsRaw) {
  const buttons = normalizeButtonPayload(buttonsRaw);
  const seenCodes = new Set();
  const update = db.prepare(`
    UPDATE referral_buttons SET code=?, label=?, url=?, enabled=?, sort_order=?, updated_at=?
    WHERE id=? AND referral_id=?
  `);
  const insert = db.prepare(`
    INSERT INTO referral_buttons(referral_id, code, label, url, enabled, sort_order, clicks, created_at, updated_at)
    VALUES(?, ?, ?, ?, ?, ?, 0, ?, ?)
  `);
  const remove = db.prepare('DELETE FROM referral_buttons WHERE id=? AND referral_id=?');

  for (const button of buttons) {
    if (button.id && button.delete) {
      remove.run(button.id, referralId);
      continue;
    }
    if (!button.code && !button.label && !button.url) continue;
    if (!isValidCode(button.code) || !button.label || !isSafeUrl(button.url)) {
      throw new Error('Проверь кнопки: code/label/url. URL должен быть http(s) или tg://');
    }
    if (seenCodes.has(button.code)) {
      throw new Error(`Дублируется код кнопки: ${button.code}`);
    }
    seenCodes.add(button.code);
    if (button.id) {
      update.run(button.code, button.label, button.url, button.enabled, button.sort_order, now(), button.id, referralId);
    } else {
      insert.run(referralId, button.code, button.label, button.url, button.enabled, button.sort_order, now(), now());
    }
  }
}

function renderPublicPage(req, res) {
  const appSettings = getAppSettings();
  const homepage = getSetting('homepage', {});
  const referrals = enabledReferralLinks();
  recordPageView(req, 'homepage');
  res.render('site', {
    appSettings,
    page: homepage,
    referrals,
    escapeHtml,
    previewMode: false
  });
}

function getSubdomainFromRequest(req) {
  const { baseDomain } = getAppSettings();
  const host = cleanHost(req.headers.host || '');
  if (!baseDomain || host === baseDomain || host === `www.${baseDomain}`) return null;
  if (!host.endsWith(`.${baseDomain}`)) return null;
  const subdomain = host.slice(0, -(baseDomain.length + 1));
  if (!isValidSubdomain(subdomain) || ['www', 'admin'].includes(subdomain)) return null;
  return subdomain;
}

function renderWildcardPage(req, res, subdomain) {
  const appSettings = getAppSettings();
  const page = db.prepare('SELECT * FROM wildcard_pages WHERE subdomain = ? AND enabled = 1').get(subdomain);
  if (!page) return res.status(404).render('not-found', { appSettings, title: 'Страница не найдена', escapeHtml });
  const referrals = enabledReferralLinks();
  const autoOpen = resolveAutoOpenTarget(page);
  recordPageView(req, `page:${subdomain}`);
  res.render('wildcard', { appSettings, page, referrals, autoOpen, escapeHtml, previewMode: false });
}

app.get('/healthz', (_req, res) => res.type('text/plain').send('ok'));

function redirectAndTrack(req, res, link, targetUrl, button = null) {
  db.prepare('UPDATE referral_links SET clicks = clicks + 1, updated_at = ? WHERE id = ?').run(now(), link.id);
  if (button) {
    db.prepare('UPDATE referral_buttons SET clicks = clicks + 1, updated_at = ? WHERE id = ?').run(now(), button.id);
  }
  db.prepare(`
    INSERT INTO click_logs(referral_id, button_id, code, button_code, host, ip, user_agent, referer, created_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    link.id,
    button ? button.id : null,
    link.code,
    button ? button.code : '',
    req.headers.host || '',
    req.ip || '',
    req.get('user-agent') || '',
    req.get('referer') || '',
    now()
  );
  res.redirect(302, targetUrl);
}

app.get('/go/:code/:buttonCode', (req, res) => {
  const code = String(req.params.code || '').toLowerCase();
  const buttonCode = String(req.params.buttonCode || '').toLowerCase();
  if (!isValidCode(code) || !isValidCode(buttonCode)) return res.status(404).send('Not found');
  const link = db.prepare('SELECT * FROM referral_links WHERE code = ? AND enabled = 1').get(code);
  if (!link) return res.status(404).send('Link not found');
  const button = db.prepare('SELECT * FROM referral_buttons WHERE referral_id = ? AND code = ? AND enabled = 1').get(link.id, buttonCode);
  if (!button) return res.status(404).send('Button not found');
  redirectAndTrack(req, res, link, button.url, button);
});

app.get('/go/:code', (req, res) => {
  const code = String(req.params.code || '').toLowerCase();
  if (!isValidCode(code)) return res.status(404).send('Not found');
  const link = db.prepare('SELECT * FROM referral_links WHERE code = ? AND enabled = 1').get(code);
  if (!link) return res.status(404).send('Link not found');
  redirectAndTrack(req, res, link, link.url);
});

app.get(adminRoute('/login'), loginLimiter, (req, res) => {
  if (req.session.admin) return res.redirect(adminRoute());
  res.render('admin/login', { title: 'Вход' });
});

app.post(adminRoute('/login'), loginLimiter, (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const admin = verifyAdmin(username, password);
  if (!admin) {
    flash(req, 'error', 'Неверный логин или пароль');
    return res.redirect(adminRoute('/login'));
  }
  req.session.admin = admin;
  flash(req, 'success', 'Вошёл в админку');
  res.redirect(adminRoute());
});

app.post(adminRoute('/logout'), requireAdmin, (req, res) => {
  req.session.destroy(() => res.redirect(adminRoute('/login')));
});

app.get(adminRoute(), requireAdmin, (req, res) => {
  const analytics = loadDashboardData();
  const stats = {
    referrals: statCount('referral_links'),
    pages: statCount('wildcard_pages'),
    clicks: analytics.totalClicks,
    views: analytics.totalViews
  };
  const recentClicks = db.prepare(`
    SELECT c.*, l.title as link_title
    FROM click_logs c
    LEFT JOIN referral_links l ON l.id = c.referral_id
    ORDER BY c.id DESC
    LIMIT 12
  `).all();
  res.render('admin/dashboard', { title: 'Панель', stats, analytics, recentClicks });
});

function homepageToVisual(homepage = {}) {
  const sections = Array.isArray(homepage.sections) ? homepage.sections : [];
  const hero = sections.find((section) => section.type === 'hero') || {};
  const links = sections.find((section) => section.type === 'referralGrid') || {};
  const html = sections.find((section) => section.type === 'html') || {};
  const theme = homepage.theme || {};
  const meta = homepage.meta || {};
  return {
    metaTitle: meta.title || '',
    metaDescription: meta.description || '',
    heroLabel: hero.label || '',
    heroTitle: hero.title || '',
    heroSubtitle: hero.subtitle || '',
    heroCtaText: hero.ctaText || '',
    heroCtaUrl: hero.ctaUrl || '#links',
    linksTitle: links.title || '',
    linksSubtitle: links.subtitle || '',
    extraHtmlEnabled: html.enabled !== false && Boolean(html.html),
    extraHtml: html.html || '',
    bg: theme.background || '#070814',
    text: theme.text || '#f8fbff',
    muted: theme.muted || '#aeb8dd',
    accent: theme.accent || '#75f7d4',
    accent2: theme.accent2 || '#a978ff',
    warm: theme.warm || '#ffd18a',
    radius: theme.radius || '30px',
    heroTitleSize: theme.heroTitleSize || 'clamp(72px, 13vw, 156px)',
    heroTitleSizeMobile: theme.heroTitleSizeMobile || 'clamp(58px, 19vw, 98px)',
    heroTitleSpacing: theme.heroTitleSpacing || '-.018em',
    heroTitleSpacingMobile: theme.heroTitleSpacingMobile || '-.006em',
    headingSpacing: theme.headingSpacing || '-.028em',
    cardTitleSpacing: theme.cardTitleSpacing || '-.012em',
    heroMaxWidth: theme.heroMaxWidth || '980px',
    premiumScrollDown: theme.premiumScrollDown !== false
  };
}

function buildHomepageFromVisualBody(body) {
  const title = String(body.hero_title || '').trim() || 'VexiFun';
  const label = String(body.hero_label || '').trim();
  const subtitle = String(body.hero_subtitle || '').trim();
  const ctaText = String(body.hero_cta_text || '').trim();
  const ctaUrl = String(body.hero_cta_url || '#links').trim() || '#links';
  const linksTitle = String(body.links_title || '').trim();
  const linksSubtitle = String(body.links_subtitle || '').trim();
  const extraHtml = String(body.extra_html || '').trim();

  const sections = [
    {
      id: 'hero',
      type: 'hero',
      enabled: true,
      order: 10,
      label,
      title,
      subtitle,
      ctaText,
      ctaUrl,
      animation: 'rise'
    },
    {
      id: 'links',
      type: 'referralGrid',
      enabled: true,
      order: 20,
      title: linksTitle,
      subtitle: linksSubtitle,
      animation: 'rise'
    }
  ];

  if (extraHtml) {
    sections.push({
      id: 'extra',
      type: 'html',
      enabled: Boolean(body.extra_html_enabled),
      order: 30,
      html: extraHtml,
      animation: 'fade'
    });
  }

  return {
    meta: {
      title: String(body.meta_title || `${title} — ссылки`).trim(),
      description: String(body.meta_description || subtitle || '').trim()
    },
    theme: {
      font: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      background: String(body.theme_bg || '#070814').trim(),
      backgroundImage: String(body.theme_bg_image || "radial-gradient(circle at 12% 14%, rgba(117,247,212,.16), transparent 32%), radial-gradient(circle at 88% 8%, rgba(169,120,255,.18), transparent 34%), radial-gradient(circle at 50% 98%, rgba(255,209,138,.10), transparent 36%), linear-gradient(135deg,#050713 0%,#10172d 54%,#070a16 100%)").trim(),
      text: String(body.theme_text || '#f8fbff').trim(),
      muted: String(body.theme_muted || '#aeb8dd').trim(),
      accent: String(body.theme_accent || '#75f7d4').trim(),
      accent2: String(body.theme_accent2 || '#a978ff').trim(),
      warm: String(body.theme_warm || '#ffd18a').trim(),
      card: 'rgba(255,255,255,.075)',
      border: 'rgba(255,255,255,.16)',
      radius: String(body.theme_radius || '30px').trim(),
      heroTitleSize: String(body.theme_hero_title_size || 'clamp(72px, 13vw, 156px)').trim(),
      heroTitleSizeMobile: String(body.theme_hero_title_size_mobile || 'clamp(58px, 19vw, 98px)').trim(),
      heroTitleSpacing: String(body.theme_hero_title_spacing || '-.018em').trim(),
      heroTitleSpacingMobile: String(body.theme_hero_title_spacing_mobile || '-.006em').trim(),
      headingSpacing: String(body.theme_heading_spacing || '-.028em').trim(),
      cardTitleSpacing: String(body.theme_card_title_spacing || '-.012em').trim(),
      heroMaxWidth: String(body.theme_hero_max_width || '980px').trim(),
      premiumScrollDown: Boolean(body.theme_premium_scroll_down)
    },
    sections,
    customCss: String(body.custom_css || ''),
    customJs: String(body.custom_js || '')
  };
}

function parseHomepageFromBody(body) {
  if (body.homepage_mode === 'advanced') {
    const parsed = JSON.parse(body.homepage_json || '{}');
    return {
      meta: parsed.meta || {},
      theme: parsed.theme || {},
      sections: Array.isArray(parsed.sections) ? parsed.sections : [],
      customCss: String(body.custom_css || parsed.customCss || ''),
      customJs: String(body.custom_js || parsed.customJs || '')
    };
  }
  return buildHomepageFromVisualBody(body);
}

app.get(adminRoute('/homepage'), requireAdmin, (req, res) => {
  const homepage = getSetting('homepage', {});
  res.render('admin/homepage', {
    title: 'Главная страница',
    homepage,
    homepageJson: JSON.stringify({ meta: homepage.meta || {}, theme: homepage.theme || {}, sections: homepage.sections || [] }, null, 2),
    customCss: homepage.customCss || '',
    customJs: homepage.customJs || '',
    visual: homepageToVisual(homepage),
    publicUrl: '/'
  });
});

app.post(adminRoute('/homepage/preview'), requireAdmin, (req, res) => {
  try {
    const appSettings = getAppSettings();
    const page = parseHomepageFromBody(req.body);
    const referrals = enabledReferralLinks();
    return res.render('site', {
      appSettings,
      page,
      referrals,
      escapeHtml,
      previewMode: true
    });
  } catch (err) {
    return res.status(400).type('html').send(`<pre style="font:16px/1.45 monospace;color:#ffb4c0;background:#120812;padding:24px;border-radius:18px;white-space:pre-wrap">Preview error:\n${escapeHtml(err.message)}</pre>`);
  }
});

app.post(adminRoute('/homepage/preset'), requireAdmin, (req, res) => {
  setSetting('homepage', defaultHomepage);
  flash(req, 'success', 'Красивый preset применён к главной');
  res.redirect(adminRoute('/homepage'));
});

app.post(adminRoute('/homepage'), requireAdmin, (req, res) => {
  try {
    const homepage = parseHomepageFromBody(req.body);
    setSetting('homepage', homepage);
    flash(req, 'success', 'Главная обновлена');
  } catch (err) {
    flash(req, 'error', `Не сохранилось: ${err.message}`);
  }
  res.redirect(adminRoute('/homepage'));
});

app.get(adminRoute('/referrals'), requireAdmin, (req, res) => {
  const links = allReferralLinks();
  res.render('admin/referrals', { title: 'Ссылки', links });
});

app.post(adminRoute('/referrals/save'), requireAdmin, (req, res) => {
  const id = toInt(req.body.id, 0);
  const code = String(req.body.code || '').trim().toLowerCase();
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();
  const url = String(req.body.url || '').trim();
  const badge = String(req.body.badge || '').trim();
  const buttonText = String(req.body.button_text || 'Открыть').trim();
  const enabled = req.body.enabled ? 1 : 0;
  const sortOrder = toInt(req.body.sort_order, 100);

  if (!isValidCode(code) || !title || !isSafeUrl(url)) {
    flash(req, 'error', 'Проверь code/title/url. URL должен быть http(s) или tg://');
    return res.redirect(adminRoute('/referrals'));
  }

  try {
    const saveTx = db.transaction(() => {
      let referralId = id;
      if (referralId) {
        db.prepare(`
          UPDATE referral_links SET code=?, title=?, description=?, url=?, badge=?, button_text=?, enabled=?, sort_order=?, updated_at=? WHERE id=?
        `).run(code, title, description, url, badge, buttonText, enabled, sortOrder, now(), referralId);
      } else {
        const info = db.prepare(`
          INSERT INTO referral_links(code, title, description, url, badge, button_text, enabled, sort_order, clicks, created_at, updated_at)
          VALUES(?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
        `).run(code, title, description, url, badge, buttonText, enabled, sortOrder, now(), now());
        referralId = info.lastInsertRowid;
      }
      saveReferralButtons(referralId, req.body.buttons);
    });
    saveTx();
    flash(req, 'success', 'Ссылка сохранена');
  } catch (err) {
    flash(req, 'error', `Не сохранилось: ${err.message}`);
  }
  res.redirect(adminRoute('/referrals'));
});

app.post(adminRoute('/referrals/delete'), requireAdmin, (req, res) => {
  const id = toInt(req.body.id, 0);
  db.prepare('DELETE FROM referral_links WHERE id=?').run(id);
  flash(req, 'success', 'Ссылка удалена');
  res.redirect(adminRoute('/referrals'));
});

app.get(adminRoute('/pages'), requireAdmin, (req, res) => {
  const pages = db.prepare('SELECT * FROM wildcard_pages ORDER BY subdomain ASC').all();
  const selected = req.query.id ? db.prepare('SELECT * FROM wildcard_pages WHERE id = ?').get(toInt(req.query.id, 0)) : null;
  const links = allReferralLinks();
  res.render('admin/pages', { title: 'Доп. страницы', pages, selected, links, appSettings: getAppSettings() });
});


app.post(adminRoute('/pages/preview'), requireAdmin, (req, res) => {
  try {
    const appSettings = getAppSettings();
    const page = buildWildcardPageFromBody(req.body);
    const referrals = enabledReferralLinks();
    // In preview we do not auto-open tg/http targets, otherwise the admin iframe becomes annoying.
    return res.render('wildcard', {
      appSettings,
      page,
      referrals,
      autoOpen: null,
      escapeHtml,
      previewMode: true
    });
  } catch (err) {
    return res.status(400).type('html').send(`<pre style="font:16px/1.45 monospace;color:#ffb4c0;background:#120812;padding:24px;border-radius:18px;white-space:pre-wrap">Preview error:\n${escapeHtml(err.message)}</pre>`);
  }
});

app.post(adminRoute('/pages/save'), requireAdmin, (req, res) => {
  const id = toInt(req.body.id, 0);
  const subdomain = String(req.body.subdomain || '').trim().toLowerCase();
  const title = String(req.body.title || '').trim();
  const metaDescription = String(req.body.meta_description || '').trim();
  const contentHtml = String(req.body.content_html || '').trim();
  const contentJson = String(req.body.content_json || '{}').trim() || '{}';
  const customCss = String(req.body.custom_css || '');
  const customJs = String(req.body.custom_js || '');
  const enabled = req.body.enabled ? 1 : 0;
  const showLinks = req.body.show_links ? 1 : 0;
  const autoOpenEnabled = req.body.auto_open_enabled ? 1 : 0;
  const { referralCode, buttonCode } = parsePageAutoTarget(req.body.auto_open_target);
  const autoOpenDelayMs = Math.max(0, Math.min(5000, toInt(req.body.auto_open_delay_ms, 380)));
  const autoOpenNewTab = req.body.auto_open_new_tab ? 1 : 0;

  if (!isValidSubdomain(subdomain) || !title) {
    flash(req, 'error', 'Проверь адрес/title');
    return res.redirect(adminRoute('/pages'));
  }
  if (autoOpenEnabled && !isValidCode(referralCode)) {
    flash(req, 'error', 'Выбери, что открывать автоматически');
    return res.redirect(adminRoute('/pages'));
  }

  try {
    JSON.parse(contentJson);
    if (id) {
      db.prepare(`
        UPDATE wildcard_pages SET
          subdomain=?, title=?, meta_description=?, content_html=?, content_json=?, custom_css=?, custom_js=?,
          enabled=?, show_links=?, auto_open_enabled=?, auto_open_referral_code=?, auto_open_button_code=?, auto_open_delay_ms=?, auto_open_new_tab=?, updated_at=?
        WHERE id=?
      `).run(
        subdomain, title, metaDescription, contentHtml, contentJson, customCss, customJs,
        enabled, showLinks, autoOpenEnabled, referralCode, buttonCode, autoOpenDelayMs, autoOpenNewTab, now(), id
      );
    } else {
      db.prepare(`
        INSERT INTO wildcard_pages(
          subdomain, title, meta_description, content_html, content_json, custom_css, custom_js,
          enabled, show_links, auto_open_enabled, auto_open_referral_code, auto_open_button_code, auto_open_delay_ms, auto_open_new_tab,
          created_at, updated_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        subdomain, title, metaDescription, contentHtml, contentJson, customCss, customJs,
        enabled, showLinks, autoOpenEnabled, referralCode, buttonCode, autoOpenDelayMs, autoOpenNewTab, now(), now()
      );
    }
    flash(req, 'success', 'Страница сохранена');
  } catch (err) {
    flash(req, 'error', `Не сохранилось: ${err.message}`);
  }
  res.redirect(adminRoute('/pages'));
});

app.post(adminRoute('/pages/delete'), requireAdmin, (req, res) => {
  const id = toInt(req.body.id, 0);
  db.prepare('DELETE FROM wildcard_pages WHERE id=?').run(id);
  flash(req, 'success', 'Страница удалена');
  res.redirect(adminRoute('/pages'));
});

app.get(adminRoute('/nginx'), requireAdmin, (req, res) => {
  const sites = db.prepare('SELECT * FROM nginx_sites ORDER BY id DESC').all();
  const logs = db.prepare('SELECT * FROM server_task_logs ORDER BY id DESC LIMIT 12').all();
  const previewSite = req.query.preview ? db.prepare('SELECT * FROM nginx_sites WHERE id = ?').get(toInt(req.query.preview, 0)) : null;
  let previewConfig = '';
  if (previewSite) {
    previewConfig = serverActions.renderNginxConfig(previewSite.domain, previewSite.upstream_port, previewSite.ssl_mode !== 'http');
  }
  res.render('admin/nginx', {
    title: 'Nginx и SSL',
    sites,
    logs,
    previewSite,
    previewConfig,
    actionsEnabled: serverActions.allowActions(),
    email: process.env.LETSENCRYPT_EMAIL || ''
  });
});

app.post(adminRoute('/nginx/save'), requireAdmin, (req, res) => {
  const id = toInt(req.body.id, 0);
  const domain = String(req.body.domain || '').trim().toLowerCase();
  const upstreamPort = toInt(req.body.upstream_port, PORT);
  const sslMode = ['http', 'http-cert', 'wildcard-dns'].includes(req.body.ssl_mode) ? req.body.ssl_mode : 'http';
  const enabled = req.body.enabled ? 1 : 0;

  if (!isValidDomain(domain) || upstreamPort < 1 || upstreamPort > 65535) {
    flash(req, 'error', 'Проверь domain/upstream_port');
    return res.redirect(adminRoute('/nginx'));
  }

  try {
    if (id) {
      db.prepare('UPDATE nginx_sites SET domain=?, upstream_port=?, ssl_mode=?, enabled=?, updated_at=? WHERE id=?')
        .run(domain, upstreamPort, sslMode, enabled, now(), id);
    } else {
      db.prepare('INSERT INTO nginx_sites(domain, upstream_port, ssl_mode, enabled, status_message, created_at, updated_at) VALUES(?, ?, ?, ?, ?, ?, ?)')
        .run(domain, upstreamPort, sslMode, enabled, '', now(), now());
    }
    flash(req, 'success', 'Nginx site сохранён');
  } catch (err) {
    flash(req, 'error', `Не сохранилось: ${err.message}`);
  }
  res.redirect(adminRoute('/nginx'));
});

app.post(adminRoute('/nginx/apply'), requireAdmin, async (req, res) => {
  const site = db.prepare('SELECT * FROM nginx_sites WHERE id=?').get(toInt(req.body.id, 0));
  if (!site) {
    flash(req, 'error', 'Site не найден');
    return res.redirect(adminRoute('/nginx'));
  }
  const result = await serverActions.applyNginx(site.domain, site.upstream_port, site.ssl_mode !== 'http');
  db.prepare('UPDATE nginx_sites SET status_message=?, updated_at=? WHERE id=?').run(result.output, now(), site.id);
  flash(req, result.ok ? 'success' : 'error', result.ok ? 'Конфиг применён' : result.output);
  res.redirect(adminRoute('/nginx'));
});

app.post(adminRoute('/nginx/cert-http'), requireAdmin, async (req, res) => {
  const site = db.prepare('SELECT * FROM nginx_sites WHERE id=?').get(toInt(req.body.id, 0));
  if (!site) {
    flash(req, 'error', 'Site не найден');
    return res.redirect(adminRoute('/nginx'));
  }
  const result = await serverActions.issueHttpCert(site.domain, String(req.body.email || process.env.LETSENCRYPT_EMAIL || ''));
  db.prepare('UPDATE nginx_sites SET status_message=?, updated_at=? WHERE id=?').run(result.output, now(), site.id);
  flash(req, result.ok ? 'success' : 'error', result.ok ? 'HTTP-сертификат выпущен/обновлён' : result.output);
  res.redirect(adminRoute('/nginx'));
});

app.post(adminRoute('/nginx/cert-wildcard'), requireAdmin, async (req, res) => {
  const site = db.prepare('SELECT * FROM nginx_sites WHERE id=?').get(toInt(req.body.id, 0));
  if (!site) {
    flash(req, 'error', 'Site не найден');
    return res.redirect(adminRoute('/nginx'));
  }
  const result = await serverActions.issueWildcardManual(site.domain, String(req.body.email || process.env.LETSENCRYPT_EMAIL || ''));
  db.prepare('UPDATE nginx_sites SET status_message=?, updated_at=? WHERE id=?').run(result.output, now(), site.id);
  flash(req, result.ok ? 'success' : 'error', result.ok ? 'Wildcard certbot запущен' : result.output);
  res.redirect(adminRoute('/nginx'));
});

app.post(adminRoute('/nginx/reload'), requireAdmin, async (req, res) => {
  const result = await serverActions.reloadNginx();
  flash(req, result.ok ? 'success' : 'error', result.ok ? 'Nginx перезагружен' : result.output);
  res.redirect(adminRoute('/nginx'));
});

app.get(adminRoute('/settings'), requireAdmin, (req, res) => {
  res.render('admin/settings', { title: 'Настройки', appSettings: getAppSettings() });
});

app.post(adminRoute('/settings/app'), requireAdmin, (req, res) => {
  const oldSettings = getAppSettings();
  const baseDomain = String(req.body.base_domain || '').trim().toLowerCase();
  const name = String(req.body.name || '').trim() || 'VexiFun';
  const footer = String(req.body.footer || '').trim();
  if (!isValidDomain(baseDomain)) {
    flash(req, 'error', 'Неверный base domain');
    return res.redirect(adminRoute('/settings'));
  }
  setSetting('app', { name, baseDomain, footer });

  if (req.body.sync_homepage_brand) {
    const homepage = getSetting('homepage', {});
    const sections = Array.isArray(homepage.sections) ? homepage.sections.map((section) => {
      if (section.type !== 'hero') return section;
      return { ...section, title: name };
    }) : [];
    const meta = {
      ...(homepage.meta || {}),
      title: `${name} — подборка ссылок`
    };
    setSetting('homepage', { ...homepage, meta, sections });
  }

  if (req.body.sync_pages_brand && oldSettings.name && oldSettings.name !== name) {
    db.prepare(`
      UPDATE wildcard_pages
      SET title = REPLACE(title, ?, ?), updated_at = ?
      WHERE title LIKE ?
    `).run(oldSettings.name, name, now(), `%${oldSettings.name}%`);
  }

  const existingSite = db.prepare('SELECT id FROM nginx_sites WHERE domain = ?').get(baseDomain);
  if (!existingSite) {
    db.prepare(`
      INSERT INTO nginx_sites(domain, upstream_port, ssl_mode, enabled, status_message, created_at, updated_at)
      VALUES(?, ?, ?, 1, ?, ?, ?)
    `).run(baseDomain, Number(process.env.PORT || 3000), 'wildcard-dns', 'Created from branding settings. Configure DNS, nginx and SSL before production.', now(), now());
  }

  flash(req, 'success', 'Настройки бренда сохранены');
  res.redirect(adminRoute('/settings'));
});

app.post(adminRoute('/settings/password'), requireAdmin, (req, res) => {
  const password = String(req.body.password || '');
  if (password.length < 10) {
    flash(req, 'error', 'Пароль должен быть минимум 10 символов');
    return res.redirect(adminRoute('/settings'));
  }
  changeAdminPassword(req.session.admin.id, password);
  flash(req, 'success', 'Пароль обновлён');
  res.redirect(adminRoute('/settings'));
});

app.get(adminRoute('/export/homepage.json'), requireAdmin, (_req, res) => {
  res.setHeader('Content-Disposition', 'attachment; filename="homepage.json"');
  res.json(getSetting('homepage', {}));
});

app.get('/', (req, res) => {
  const subdomain = getSubdomainFromRequest(req);
  if (subdomain) return renderWildcardPage(req, res, subdomain);
  return renderPublicPage(req, res);
});

app.get('*', (req, res) => {
  const subdomain = getSubdomainFromRequest(req);
  if (subdomain) return renderWildcardPage(req, res, subdomain);
  const appSettings = getAppSettings();
  res.status(404).render('not-found', { appSettings, title: 'Страница не найдена', escapeHtml });
});

app.listen(PORT, HOST, () => {
  console.log(`VexiFun running at http://${HOST}:${PORT}`);
  console.log(`Hidden admin path: http://${HOST}:${PORT}${ADMIN_BASE}`);
});
