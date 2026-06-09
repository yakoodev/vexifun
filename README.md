# VexiFun Admin

Готовый мини-проект под домен формата `vexifun.fun`: красивая одностраничная витрина ссылок, скрытая админка, дополнительные страницы, nginx-конфиги и Let's Encrypt helper scripts.

## Что внутри

- Public one-page site: `/`
- Hidden admin panel: controlled by `ADMIN_PATH` in `.env`, например `/vx-8f2c9a7d`
- Referral redirects with click tracking: `/go/:code` and button redirects `/go/:code/:buttonCode`
- Дополнительные страницы на поддоменах, если они нужны
- SQLite база в `data/database.sqlite`
- Seed-оффер: `Capybara VPN` с двумя кнопками: `https://t.me/...` и `tg://resolve?...`
- Удобное визуальное редактирование главной: тексты, цвета, SEO и preview
- Расширенный режим: JSON + Custom CSS + Custom JS
- Live preview главной прямо в админке без сохранения
- Кнопка красивого preset для быстрого возврата к готовому дизайну
- Управление карточками ссылок и несколькими кнопками внутри каждой карточки
- Управление дополнительными страницами
- Preview/apply nginx config
- Helper scripts для Let's Encrypt HTTP и wildcard DNS challenge

## Локальный запуск

Самый удобный вариант для проверки страниц:

```bash
npm install
npm run setup:local
npm run init
npm run dev
```

`npm run dev` теперь кроссплатформенный и работает в Windows PowerShell. `npm run setup:local` создаёт или обновляет `.env`, рандомит небезопасные дефолты `ADMIN_PATH`, `SESSION_SECRET` и `ADMIN_PASSWORD`, затем печатает URL админки и пароль в терминал.

Если `.env` уже был создан старой версией и остался пароль `change-me-now`, просто запусти:

```bash
npm run setup:local -- --force
npm run init
npm run dev
```

Открыть главную:

```text
http://127.0.0.1:3000
```

Админка больше НЕ висит на `/admin`. Путь берётся из `.env`:

```text
ADMIN_PATH=vx-8f2c9a7d
```

Тогда вход будет здесь:

```text
http://127.0.0.1:3000/vx-8f2c9a7d
http://127.0.0.1:3000/vx-8f2c9a7d/login
```

`/admin` специально не редиректит в настоящую админку и должен отдавать 404.

Логин берётся из `.env`:

```text
ADMIN_USERNAME=admin
ADMIN_PASSWORD=...
```

Перед продом обязательно поменять `ADMIN_PATH`, `ADMIN_PASSWORD` и `SESSION_SECRET`.

## Запуск в Docker

Перед первым запуском подготовь `.env`:

```bash
cp .env.example .env
nano .env
```

Для Docker `HOST` можно оставить любым в `.env`: `docker-compose.yml` переопределяет его на `0.0.0.0`, чтобы приложение было доступно с хоста.

Сборка и запуск:

```bash
docker compose up -d --build
```

Если порт `3000` на хосте занят, можно опубликовать контейнер на другом порту:

```bash
PUBLISHED_PORT=3001 docker compose up -d --build
```

Проверка:

```bash
docker compose ps
curl http://127.0.0.1:3000/healthz
```

При `PUBLISHED_PORT=3001` проверяй `http://127.0.0.1:3001/healthz`.

SQLite-база хранится в named volume `vexifun-data` и не удаляется при пересоздании контейнера.


### Windows PowerShell

В Windows PowerShell команда `npm run dev` работает напрямую:

```powershell
npm run dev
```

Если ты уже запускал старую версию и база создалась с дефолтным паролем `change-me-now`, для чистого локального теста запусти:

```powershell
npm run reset:local
npm run dev
```

`reset:local` пересоздаёт только локальный `.env` и локальную SQLite-базу. На проде его не используй.

### Локальная проверка дополнительных страниц в браузере

Для локального теста удобнее поставить локальный домен:

```env
BASE_DOMAIN=vexifun.local
```

И добавить в hosts:

```text
127.0.0.1 vexifun.local vpn.vexifun.local test.vexifun.local
```

Где hosts:

```text
Linux/macOS: /etc/hosts
Windows: C:\Windows\System32\drivers\etc\hosts
```

После этого можно открыть:

```text
http://vexifun.local:3000
http://vpn.vexifun.local:3000
```

Если hosts не хочется трогать, страницу можно проверить через curl:

```bash
curl -H "Host: vpn.vexifun.fun" http://127.0.0.1:3000/
```

## Как редактировать главную

Админка → **Главная**.

Главная теперь редактируется не через голый JSON, а через нормальные поля:

- вкладка **Визуально** — название, описание, кнопка, блок ссылок, цвета, скругления;
- вкладка **Код** — расширенный режим для Layout JSON, Custom CSS и Custom JS;
- вкладка **SEO** — title и description для поисковика;
- справа — **Preview**, который показывает черновик без сохранения.

Главная не выделяет VPN отдельно. Все предложения выводятся одинаковыми карточками из таблицы ссылок. Чтобы добавить/изменить карточки и их кнопки: **Админка → Ссылки**.

Если нужно полностью контролировать страницу, открой вкладку **Код**, нажми **Обновить JSON из формы** и дальше редактируй структуру напрямую.

## Кнопки в карточках

Админка → **Ссылки**.

У каждой карточки есть запасной URL и запасная кнопка. Если добавить отдельные кнопки, на публичной карточке будут показаны именно они. Для Telegram удобно делать так:

```text
web → https://t.me/capybaravpnbot?start=partner_475031431
app → tg://resolve?domain=capybaravpnbot&start=partner_475031431
```

Переходы считаются по кнопкам через:

```text
/go/capybaravpn/web
/go/capybaravpn/app
```

## Дополнительные страницы

Админка → **Доп. страницы**.

Пример: страница с subdomain `vpn` открывается как:

```text
https://vpn.vexifun.fun
```

Для этого в DNS домена нужны записи:

```text
A     @     YOUR_SERVER_IP
A     *     YOUR_SERVER_IP
```

## Установка на Ubuntu VPS

```bash
sudo bash scripts/install-ubuntu.sh
npm install
cp .env.example .env
nano .env
npm run init
```

Для постоянного запуска можно использовать systemd. Пример unit-файла:

```ini
[Unit]
Description=VexiFun Admin
After=network.target

[Service]
Type=simple
WorkingDirectory=/var/www/vexifun-admin
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Сохранить как `/etc/systemd/system/vexifun.service`:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now vexifun
```

## Nginx

Первый запуск — HTTP config:

```bash
sudo scripts/apply-nginx-site.sh vexifun.fun 3000 http
```

Потом открывай скрытый путь из `.env`, например `http://vexifun.fun/vx-8f2c9a7d`.

В админке server actions выключены по умолчанию. Чтобы кнопки `Apply config`, `Cert HTTP`, `Cert поддомены`, `Reload nginx` реально выполняли команды, поставь в `.env`:

```text
ALLOW_SERVER_ACTIONS=1
LETSENCRYPT_EMAIL=you@example.com
```

и перезапусти сервис.

## SSL

### Обычный сертификат для apex-домена

```bash
sudo scripts/issue-cert-http.sh vexifun.fun you@example.com
```

Этот режим не покроет все поддомены-поддомены.

### Поддомены-сертификат для `*.vexifun.fun`

Поддомены требует DNS challenge:

```bash
sudo scripts/issue-cert-wildcard-manual.sh vexifun.fun you@example.com
```

Certbot попросит создать TXT-запись `_acme-challenge.vexifun.fun`.

Для нормального авто-renew лучше подключить DNS-плагин провайдера. В комплекте есть пример для Cloudflare:

```bash
sudo mkdir -p /root/.secrets
sudo nano /root/.secrets/cloudflare.ini
sudo chmod 600 /root/.secrets/cloudflare.ini
sudo scripts/issue-cert-cloudflare.sh vexifun.fun you@example.com /root/.secrets/cloudflare.ini
```

Файл `/root/.secrets/cloudflare.ini`:

```ini
dns_cloudflare_api_token = YOUR_TOKEN
```

После выпуска wildcard-сертификата применить SSL nginx config:

```bash
sudo scripts/apply-nginx-site.sh vexifun.fun 3000 ssl
```

## Безопасность

- Не оставляй `ADMIN_PATH` из примера, `ADMIN_PASSWORD=change-me-now` и короткий `SESSION_SECRET`.
- Не включай `ALLOW_SERVER_ACTIONS=1`, пока админка не закрыта скрытым путём, сильным паролем и HTTPS.
- Админский Custom JS/HTML специально даёт полный контроль над страницей. Не давай доступ чужим.
- Реферальные ссылки валидируются как `http`, `https` или `tg`.
- Команды nginx/certbot запускаются только fixed shell scripts + строгая валидация домена, без произвольного shell input из админки.

## Структура

```text
src/server.js              Express routes
src/db.js                  SQLite helpers/migrations
src/bootstrap.js           Seed database
src/serverActions.js       Safe wrappers for nginx/certbot scripts
views/site.ejs             Public homepage
views/поддомены.ejs         Поддомены page template
views/admin/*              Admin pages
public/site/*              Public CSS/JS
public/admin/*             Admin CSS, раздаётся по ADMIN_PATH/assets
scripts/*.sh               VPS/nginx/certbot helpers
```

## Страницы входа и автооткрытие

Админка → **Страницы**.

Пример: `vpn.vexifun.fun` может показывать тот же список карточек, что и главная, и через короткую задержку автоматически открыть выбранную кнопку. Для Telegram обычно выбирай кнопку `Открыть Telegram` с URL вида `tg://resolve?...`. Если браузер не даст открыть приложение автоматически, пользователь всё равно увидит карточки и сможет нажать кнопку вручную.

Основные настройки страницы:

- **Показывать список ссылок** — выводит карточки на странице входа.
- **Включить автооткрытие** — после загрузки страница пытается открыть выбранную ссылку.
- **Что открывать** — конкретная карточка или конкретная кнопка карточки.
- **Задержка, мс** — пауза перед автооткрытием.
- **Пробовать новую вкладку** — можно включить для обычных HTTP-ссылок, но браузеры часто блокируют это без клика пользователя.

В сидовой базе `vpn` настроен на `capybaravpn/app` с задержкой 380 мс.

## Favicon and social preview images

Brand assets live in `public/brand/`:

- `favicon.ico` — fallback favicon for browsers that request `/favicon.ico`.
- `favicon.svg` — main vector favicon.
- `favicon-32.png`, `favicon-192.png`, `favicon-512.png` — PNG favicon / app icons.
- `apple-touch-icon.png` — icon for iOS home screen.
- `social-banner.png` — 1200×630 preview image for Telegram, VK, Facebook, Discord, Open Graph previews.
- `telegram-banner.png` — alias placeholder for Telegram-specific preview usage; currently same image as `social-banner.png`.
- `social-square.png` — 512×512 square placeholder, useful for avatars or compact previews.
- `site.webmanifest` — PWA/browser manifest.

The app serves them at:

- `/favicon.ico`
- `/brand-assets/favicon.svg`
- `/brand-assets/social-banner.png`
- `/brand-assets/telegram-banner.png`
- `/site.webmanifest`

To replace branding without code changes, overwrite the files in `public/brand/` with files of the same names. Recommended social banner size: `1200x630` PNG/JPG.
