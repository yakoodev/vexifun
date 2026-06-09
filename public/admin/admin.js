(function () {
  const panes = Array.from(document.querySelectorAll('[data-editor-pane]'));
  const tabs = Array.from(document.querySelectorAll('[data-editor-tab]'));
  const status = document.getElementById('editorStatus');
  const jsonArea = document.getElementById('homepageJson');
  const form = document.getElementById('homepageForm');
  const modeInput = document.getElementById('homepageMode');

  function activeTextarea() {
    const pane = panes.find((item) => item.classList.contains('active'));
    return pane ? pane.querySelector('textarea') : null;
  }

  function setTab(name) {
    tabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.editorTab === name));
    panes.forEach((pane) => pane.classList.toggle('active', pane.dataset.editorPane === name));
  }

  tabs.forEach((tab) => tab.addEventListener('click', () => setTab(tab.dataset.editorTab)));

  function setStatus(text, type) {
    if (!status) return;
    status.textContent = text;
    status.classList.remove('ok', 'bad');
    if (type) status.classList.add(type);
  }

  function field(name) {
    return form?.elements?.[name];
  }

  function value(name, fallback = '') {
    const el = field(name);
    return el ? String(el.value || fallback).trim() : fallback;
  }

  function checked(name) {
    const el = field(name);
    return Boolean(el && el.checked);
  }

  function buildJsonFromVisualForm() {
    if (!form) return null;
    const title = value('hero_title', 'VexiFun');
    const sections = [
      {
        id: 'hero',
        type: 'hero',
        enabled: true,
        order: 10,
        label: value('hero_label'),
        title,
        subtitle: value('hero_subtitle'),
        ctaText: value('hero_cta_text'),
        ctaUrl: value('hero_cta_url', '#links'),
        animation: 'rise'
      },
      {
        id: 'links',
        type: 'referralGrid',
        enabled: true,
        order: 20,
        title: value('links_title'),
        subtitle: value('links_subtitle'),
        animation: 'rise'
      }
    ];
    const extraHtml = value('extra_html');
    if (extraHtml) {
      sections.push({
        id: 'extra',
        type: 'html',
        enabled: checked('extra_html_enabled'),
        order: 30,
        html: extraHtml,
        animation: 'fade'
      });
    }
    return {
      meta: {
        title: value('meta_title', `${title} — ссылки`),
        description: value('meta_description') || value('hero_subtitle')
      },
      theme: {
        font: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        background: value('theme_bg', '#070814'),
        backgroundImage: value('theme_bg_image', 'radial-gradient(circle at 12% 14%, rgba(117,247,212,.16), transparent 32%), radial-gradient(circle at 88% 8%, rgba(169,120,255,.18), transparent 34%), radial-gradient(circle at 50% 98%, rgba(255,209,138,.10), transparent 36%), linear-gradient(135deg,#050713 0%,#10172d 54%,#070a16 100%)'),
        text: value('theme_text', '#f8fbff'),
        muted: value('theme_muted', '#aeb8dd'),
        accent: value('theme_accent', '#75f7d4'),
        accent2: value('theme_accent2', '#a978ff'),
        warm: value('theme_warm', '#ffd18a'),
        card: 'rgba(255,255,255,.075)',
        border: 'rgba(255,255,255,.16)',
        radius: value('theme_radius', '30px'),
        heroTitleSize: value('theme_hero_title_size', 'clamp(72px, 13vw, 156px)'),
        heroTitleSizeMobile: value('theme_hero_title_size_mobile', 'clamp(58px, 19vw, 98px)'),
        heroTitleSpacing: value('theme_hero_title_spacing', '-.018em'),
        heroTitleSpacingMobile: value('theme_hero_title_spacing_mobile', '-.006em'),
        headingSpacing: value('theme_heading_spacing', '-.028em'),
        cardTitleSpacing: value('theme_card_title_spacing', '-.012em'),
        heroMaxWidth: value('theme_hero_max_width', '980px'),
        premiumScrollDown: checked('theme_premium_scroll_down')
      },
      sections
    };
  }

  function syncJsonFromVisual() {
    if (!jsonArea || !form) return;
    const data = buildJsonFromVisualForm();
    if (!data) return;
    jsonArea.value = JSON.stringify(data, null, 2);
    validateJson();
    setStatus('JSON обновлён из формы', 'ok');
  }

  function validateJson() {
    if (!jsonArea) return true;
    try {
      const data = JSON.parse(jsonArea.value || '{}');
      const sections = Array.isArray(data.sections) ? data.sections.length : 0;
      setStatus(`JSON ок · секций: ${sections}`, 'ok');
      return true;
    } catch (err) {
      setStatus(`JSON ошибка: ${err.message}`, 'bad');
      return false;
    }
  }

  if (jsonArea) {
    let timer = null;
    jsonArea.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(validateJson, 250);
    });
  }

  document.querySelectorAll('.code-area, .mini-code-area').forEach((area) => {
    area.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        const start = area.selectionStart;
        const end = area.selectionEnd;
        area.value = area.value.slice(0, start) + '  ' + area.value.slice(end);
        area.selectionStart = area.selectionEnd = start + 2;
        area.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (modeInput) modeInput.value = document.querySelector('[data-editor-pane="code"]')?.classList.contains('active') ? 'advanced' : 'visual';
        form?.requestSubmit();
      }
    });
  });

  document.querySelector('[data-sync-json]')?.addEventListener('click', syncJsonFromVisual);

  document.querySelector('[data-format-json]')?.addEventListener('click', () => {
    if (!jsonArea) return;
    try {
      jsonArea.value = JSON.stringify(JSON.parse(jsonArea.value || '{}'), null, 2);
      validateJson();
    } catch (err) {
      setStatus(`Нельзя форматировать: ${err.message}`, 'bad');
    }
  });

  document.querySelector('[data-copy-active]')?.addEventListener('click', async () => {
    const area = activeTextarea();
    if (!area) return;
    try {
      await navigator.clipboard.writeText(area.value);
      setStatus('Скопировано в буфер', 'ok');
    } catch (_err) {
      area.select();
      document.execCommand('copy');
      setStatus('Скопировано', 'ok');
    }
  });

  document.querySelector('[data-toggle-preview]')?.addEventListener('click', () => {
    document.querySelector('.page-builder-panel')?.classList.toggle('preview-wide');
  });

  document.querySelectorAll('[data-preview-device]').forEach((button) => {
    button.addEventListener('click', () => {
      const device = button.dataset.previewDevice || 'desktop';
      document.querySelectorAll('[data-preview-device]').forEach((item) => item.classList.toggle('active', item === button));
      const preview = document.querySelector('.builder-preview');
      preview?.classList.toggle('device-mobile', device === 'mobile');
      preview?.classList.toggle('device-desktop', device !== 'mobile');
    });
  });

  document.querySelectorAll('[data-snippet]').forEach((button) => {
    button.addEventListener('click', () => {
      const target = document.getElementById(button.dataset.insertTarget || '');
      if (!target) return;
      const snippet = button.dataset.snippet || '';
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      const before = target.value.slice(0, start);
      const after = target.value.slice(end);
      target.value = `${before}${before && !before.endsWith('\n') ? '\n' : ''}${snippet}${after && !after.startsWith('\n') ? '\n' : ''}${after}`;
      target.focus();
      target.selectionStart = start;
      target.selectionEnd = start + snippet.length;
      target.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  form?.addEventListener('submit', (event) => {
    const submitter = event.submitter;
    const requestedMode = submitter?.dataset?.homepageMode || (document.querySelector('[data-editor-pane="code"]')?.classList.contains('active') ? 'advanced' : 'visual');
    if (modeInput) modeInput.value = requestedMode;
    if (requestedMode === 'advanced' && !validateJson()) {
      event.preventDefault();
      setTab('code');
      return;
    }
    setStatus(submitter?.dataset?.previewSubmit !== undefined ? 'Preview обновляется…' : 'Сохраняю…', 'ok');
  });

  const previewButton = document.querySelector('[data-preview-submit]');
  const autoPreviewToggle = document.querySelector('[data-auto-preview]');
  let autoPreviewTimer = null;

  function scheduleAutoPreview(sourceElement) {
    if (!form || !previewButton || !autoPreviewToggle?.checked) return;
    if (sourceElement?.name === '_csrf' || sourceElement?.id === 'homepageJson') return;
    clearTimeout(autoPreviewTimer);
    autoPreviewTimer = setTimeout(() => {
      if (document.activeElement && document.activeElement.closest('.builder-preview')) return;
      form.requestSubmit(previewButton);
    }, 650);
  }

  if (form) {
    form.querySelectorAll('input, textarea, select').forEach((el) => {
      el.addEventListener('input', () => {
        if (el.id !== 'homepageJson') setStatus('Есть несохранённые изменения', 'ok');
        scheduleAutoPreview(el);
      });
    });
  }


  document.querySelectorAll('[data-referral-form]').forEach((refForm, formIndex) => {
    const rows = refForm.querySelector('[data-button-rows]');
    const addButton = refForm.querySelector('[data-add-ref-button]');
    const template = document.getElementById('refButtonTemplate');
    if (!rows || !addButton || !template) return;

    function nextKey() {
      return `new_${formIndex}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    }

    function wireRow(row) {
      row.querySelector('[data-remove-new-button]')?.addEventListener('click', () => row.remove());
    }

    rows.querySelectorAll('[data-button-row]').forEach(wireRow);

    addButton.addEventListener('click', () => {
      const key = nextKey();
      const fragment = template.content.cloneNode(true);
      fragment.querySelectorAll('[data-field]').forEach((input) => {
        const field = input.dataset.field;
        input.name = `buttons[${key}][${field}]`;
        input.removeAttribute('data-field');
      });
      const row = fragment.querySelector('[data-button-row]');
      rows.appendChild(fragment);
      wireRow(row || rows.lastElementChild);
      const first = rows.lastElementChild?.querySelector('input[name$="[code]"]');
      first?.focus();
    });
  });


  const pageForm = document.getElementById('pageForm');
  const pagePreviewButton = document.querySelector('[data-page-preview-submit]');
  const pageAutoPreviewToggle = document.querySelector('[data-page-auto-preview]');
  let pageAutoPreviewTimer = null;

  function schedulePagePreview() {
    if (!pageForm || !pagePreviewButton || !pageAutoPreviewToggle?.checked) return;
    clearTimeout(pageAutoPreviewTimer);
    pageAutoPreviewTimer = setTimeout(() => {
      if (document.activeElement && document.activeElement.closest('.builder-preview')) return;
      pageForm.requestSubmit(pagePreviewButton);
    }, 430);
  }

  if (pageForm) {
    pageForm.querySelectorAll('input, textarea, select').forEach((el) => {
      if (el.name === '_csrf') return;
      el.addEventListener('input', schedulePagePreview);
      el.addEventListener('change', schedulePagePreview);
    });
    setTimeout(() => {
      if (pageAutoPreviewToggle?.checked) pageForm.requestSubmit(pagePreviewButton);
    }, 180);
  }


  const current = window.location.pathname.replace(/\/+$/, '');
  document.querySelectorAll('.sidebar nav a').forEach((link) => {
    const target = new URL(link.href, window.location.origin).pathname.replace(/\/+$/, '');
    const active = current === target || (target && current.startsWith(target + '/'));
    link.classList.toggle('active', active);
  });
})();
