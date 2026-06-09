const { db, migrate, setSetting, getSetting, ensureAdmin, now } = require('./db');
require('dotenv').config();

const baseDomain = process.env.BASE_DOMAIN || 'vexifun.fun';
const appName = process.env.APP_NAME || 'VexiFun';

const defaultHomepage = {
  meta: {
    title: `${appName} — подборка ссылок`,
    description: `${appName}: аккуратная страница с полезными ссылками и быстрыми переходами.`
  },
  theme: {
    font: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    background: "#070814",
    backgroundImage: "radial-gradient(circle at 12% 14%, rgba(117,247,212,.16), transparent 32%), radial-gradient(circle at 88% 8%, rgba(169,120,255,.18), transparent 34%), radial-gradient(circle at 50% 98%, rgba(255,209,138,.10), transparent 36%), linear-gradient(135deg,#050713 0%,#10172d 54%,#070a16 100%)",
    text: "#f8fbff",
    muted: "#aeb8dd",
    accent: "#75f7d4",
    accent2: "#a978ff",
    warm: "#ffd18a",
    card: "rgba(255,255,255,.075)",
    border: "rgba(255,255,255,.16)",
    radius: "30px",
    heroTitleSize: "clamp(72px, 13vw, 156px)",
    heroTitleSizeMobile: "clamp(58px, 19vw, 98px)",
    heroTitleSpacing: "-.018em",
    heroTitleSpacingMobile: "-.006em",
    headingSpacing: "-.028em",
    cardTitleSpacing: "-.012em",
    heroMaxWidth: "980px",
    premiumScrollDown: true
  },
  sections: [
    {
      id: "hero",
      type: "hero",
      enabled: true,
      order: 10,
      label: "",
      title: "VexiFun",
      subtitle: "",
      ctaText: "Смотреть ссылки",
      ctaUrl: "#links",
      animation: "rise"
    },
    {
      id: "links",
      type: "referralGrid",
      enabled: true,
      order: 20,
      title: "",
      subtitle: "",
      animation: "rise"
    }
  ],
  customCss: "",
  customJs: ""
};


function seed() {
  migrate();

  if (!getSetting('app')) {
    setSetting('app', {
      name: appName,
      baseDomain,
      footer: ''
    });
  }

  if (!getSetting('homepage')) {
    setSetting('homepage', defaultHomepage);
  }

  const adminUsername = process.env.ADMIN_USERNAME || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD || 'change-me-now';
  ensureAdmin(adminUsername, adminPassword);

  let capybara = db.prepare('SELECT id FROM referral_links WHERE code = ?').get('capybaravpn');
  if (!capybara) {
    const info = db.prepare(`
      INSERT INTO referral_links(code, title, description, url, badge, button_text, enabled, sort_order, clicks, created_at, updated_at)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      'capybaravpn',
      'Capybara VPN',
      'Быстрый переход в пару кликов.',
      'https://t.me/capybaravpnbot?start=partner_475031431',
      '',
      'Открыть',
      1,
      10,
      now(),
      now()
    );
    capybara = { id: info.lastInsertRowid };
  }

  const capybaraButtons = db.prepare('SELECT COUNT(*) as count FROM referral_buttons WHERE referral_id = ?').get(capybara.id).count;
  if (!capybaraButtons) {
    const insertButton = db.prepare(`
      INSERT INTO referral_buttons(referral_id, code, label, url, enabled, sort_order, clicks, created_at, updated_at)
      VALUES(?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);
    insertButton.run(
      capybara.id,
      'web',
      'Открыть в браузере',
      'https://t.me/capybaravpnbot?start=partner_475031431',
      1,
      10,
      now(),
      now()
    );
    insertButton.run(
      capybara.id,
      'app',
      'Открыть Telegram',
      'tg://resolve?domain=capybaravpnbot&start=partner_475031431',
      1,
      20,
      now(),
      now()
    );
  }

  const pageExists = db.prepare('SELECT * FROM wildcard_pages WHERE subdomain = ?').get('vpn');
  if (!pageExists) {
    db.prepare(`
      INSERT INTO wildcard_pages(
        subdomain, title, meta_description, content_html, content_json, custom_css, custom_js,
        enabled, show_links, auto_open_enabled, auto_open_referral_code, auto_open_button_code, auto_open_delay_ms, auto_open_new_tab,
        created_at, updated_at
      )
      VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'vpn',
      'VPN — VexiFun',
      'Быстрый переход к актуальным ссылкам.',
      '',
      JSON.stringify({ layout: 'links', animation: 'rise' }),
      '',
      '',
      1,
      1,
      1,
      'capybaravpn',
      'app',
      380,
      0,
      now(),
      now()
    );
  } else if (!pageExists.auto_open_referral_code) {
    db.prepare(`
      UPDATE wildcard_pages
      SET show_links = 1,
          auto_open_enabled = 1,
          auto_open_referral_code = 'capybaravpn',
          auto_open_button_code = 'app',
          auto_open_delay_ms = 380,
          auto_open_new_tab = 0,
          updated_at = ?
      WHERE id = ?
    `).run(now(), pageExists.id);
  }

  const nginxExists = db.prepare('SELECT id FROM nginx_sites WHERE domain = ?').get(baseDomain);
  if (!nginxExists) {
    db.prepare(`
      INSERT INTO nginx_sites(domain, upstream_port, ssl_mode, enabled, status_message, created_at, updated_at)
      VALUES(?, ?, ?, ?, ?, ?, ?)
    `).run(baseDomain, Number(process.env.PORT || 3000), 'wildcard-dns', 1, 'Seeded default domain. Configure DNS A records for @ and * first.', now(), now());
  }

  if (adminPassword === 'change-me-now') {
    console.warn('\nWARNING: ADMIN_PASSWORD is still change-me-now. Change it in .env before production.\n');
  }
}

if (require.main === module) {
  seed();
  console.log(`Initialized database for ${baseDomain}`);
}

module.exports = { seed, defaultHomepage };
