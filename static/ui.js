/* UI kit: icons, formatting, toasts, sheets (modals) and a small form builder. */
(function () {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  // ---------- icons (24x24 stroke icons) ----------
  const PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    plan: '<path d="m3 6 2 2 3-3"/><path d="m3 13 2 2 3-3"/><path d="M11 7h10M11 14h10M11 20h10"/><path d="M4.5 20h1"/>',
    calendar: '<rect x="3" y="4.5" width="18" height="17" rx="2.5"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
    wallet: '<path d="M20 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-1.5"/><path d="M21 8.5h-5a3 3 0 0 0 0 6h5z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
    receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    sparkles: '<path d="M11 3l1.8 4.7 4.7 1.8-4.7 1.8L11 16l-1.8-4.7L4.5 9.5l4.7-1.8z"/><path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v3h16v-3"/>',
    upload: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 17v3h16v-3"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    heart: '<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>',
    calc: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M8 6.5h8M8 11h.01M12 11h.01M16 11h.01M8 14.5h.01M12 14.5h.01M16 14.5h.01M8 18h.01M12 18h.01M16 18h.01"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6z"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    send: '<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
    piggy: '<path d="M19 9.5c1 .6 1.5 1.5 1.5 2.5M5 11a6 6 0 0 1 6-5h2a6 6 0 0 1 6 6c0 1.9-.9 3.6-2.3 4.7V20h-3v-2h-3v2h-3v-3.1A6 6 0 0 1 5 13h-2v-2z"/><path d="M15.5 11h.01"/>',
  };
  const icon = (name, size = 20, cls = '') => `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;

  // ---------- formatting ----------
  let currency = '$';
  const setCurrency = (c) => { currency = c || '$'; };
  function money(v, opts = {}) {
    const n = Number(v) || 0;
    const r = Math.round(n * 100) / 100;
    const dec = opts.cents ? 2 : opts.round ? 0 : (Number.isInteger(r) ? 0 : 2);
    const sign = n < 0 ? '-' : opts.plus && n > 0 ? '+' : '';
    return `${sign}${currency}${Math.abs(opts.round ? Math.round(n) : r).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
  }
  const D = (s) => new Date(s + 'T00:00:00Z');
  function fdate(s, o = {}) {
    if (!s) return '';
    const opts = { month: 'short', day: 'numeric', timeZone: 'UTC' };
    if (o.year) opts.year = 'numeric';
    if (o.weekday) opts.weekday = 'short';
    return D(s).toLocaleDateString('en-US', opts);
  }
  const daysBetween = (a, b) => Math.round((D(b) - D(a)) / 864e5);
  function relDay(s, today) {
    const n = daysBetween(today, s);
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    if (n > 1 && n < 7) return `in ${n} days`;
    if (n < 0 && n > -7) return `${-n} days ago`;
    return fdate(s);
  }
  const ordinal = (n) => { n = +n; const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

  // ---------- toasts ----------
  function toast(msg, opts = {}) {
    let host = $('#toasts');
    if (!host) { host = document.createElement('div'); host.id = 'toasts'; document.body.appendChild(host); }
    const t = document.createElement('div');
    t.className = 'toast' + (opts.kind ? ' ' + opts.kind : '');
    t.innerHTML = `<span>${esc(msg)}</span>${opts.action ? `<button class="toast-btn">${esc(opts.action)}</button>` : ''}`;
    host.appendChild(t);
    while (host.children.length > 2) host.firstElementChild.remove();
    requestAnimationFrame(() => t.classList.add('show'));
    const close = () => { t.classList.remove('show'); setTimeout(() => t.remove(), 250); };
    if (opts.action) t.querySelector('.toast-btn').onclick = () => { opts.onAction(); close(); };
    setTimeout(close, opts.ms || (opts.action ? 6000 : 2600));
  }

  // ---------- sheets (modal on desktop, bottom sheet on phones) ----------
  const sheets = [];
  function sheet({ title, body, wide, onClose, footer }) {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet-backdrop"></div>
      <div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title || '')}">
        <div class="sheet-grip"></div>
        <header class="sheet-head"><h2>${esc(title || '')}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></header>
        <div class="sheet-body"></div>
        ${footer ? '<footer class="sheet-foot"></footer>' : ''}
      </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add('no-scroll');
    const bodyEl = $('.sheet-body', wrap);
    if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
    const api = {
      el: wrap, body: bodyEl, foot: $('.sheet-foot', wrap),
      close() {
        wrap.classList.remove('open');
        setTimeout(() => { wrap.remove(); if (!$('.sheet-wrap')) document.body.classList.remove('no-scroll'); }, 200);
        const i = sheets.indexOf(api); if (i >= 0) sheets.splice(i, 1);
        if (onClose) onClose();
      },
      setTitle(t) { $('.sheet-head h2', wrap).textContent = t; },
    };
    sheets.push(api);
    $('.sheet-backdrop', wrap).onclick = api.close;
    $('[data-close]', wrap).onclick = api.close;
    requestAnimationFrame(() => wrap.classList.add('open'));
    return api;
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheets.length) sheets[sheets.length - 1].close(); });

  function confirmBox(message, { okText = 'Delete', danger = true } = {}) {
    return new Promise((resolve) => {
      let done = false;
      const s = sheet({ title: 'Are you sure?', body: `<p>${esc(message)}</p><div class="row-end"><button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'danger-solid' : 'primary'}" data-yes>${esc(okText)}</button></div>`, onClose: () => { if (!done) resolve(false); } });
      $('[data-no]', s.el).onclick = () => s.close();
      $('[data-yes]', s.el).onclick = () => { done = true; resolve(true); s.close(); };
    });
  }

  // ---------- form builder ----------
  /*
   * Field: { k, label, type, help, required, show(v), half, placeholder, min, max, step, options, def }
   * types: text, money, number, date, select, segmented, cards, toggle, category, percent
   */
  function fieldHTML(f, v) {
    const val = v[f.k] ?? f.def ?? '';
    const label = typeof f.label === 'function' ? f.label(v) : f.label;
    const help = f.help ? `<span class="help" hidden>${typeof f.help === 'function' ? f.help(v) : f.help}</span>` : '';
    const tipB = f.help ? '<span class="i-tip" role="button" tabindex="0" aria-label="What does this mean?" data-ftip>i</span>' : '';
    const lab = `<span class="flabel-row"><span class="flabel">${label}</span>${tipB}</span>`;
    const labS = `<span class="flabel-row"><span class="flabel strong">${label}</span>${tipB}</span>`;
    const cls = `field ${f.half ? 'half' : ''} ${f.third ? 'third' : ''}`;
    switch (f.type) {
      case 'segmented':
        return `<div class="${cls}" data-k="${f.k}">${lab}<div class="seg" role="radiogroup">${f.options.map(([o, t]) => `<button type="button" role="radio" data-v="${esc(o)}" class="${String(val) === String(o) ? 'on' : ''}" aria-checked="${String(val) === String(o)}">${t}</button>`).join('')}</div>${help}</div>`;
      case 'cards':
        return `<div class="${cls}" data-k="${f.k}">${lab}<div class="choice-cards">${f.options.map(([o, t, d]) => `<button type="button" data-v="${esc(o)}" class="choice ${String(val) === String(o) ? 'on' : ''}"><strong>${t}</strong>${d ? `<span>${d}</span>` : ''}</button>`).join('')}</div>${help}</div>`;
      case 'toggle':
        return `<label class="${cls} toggle-row" data-k="${f.k}"><span>${labS}${help}</span><input type="checkbox" class="switch" name="${f.k}" ${val ? 'checked' : ''}></label>`;
      case 'category':
        return `<div class="${cls} full" data-k="${f.k}">${lab}<div class="cat-grid">${window.Finance.CATEGORIES.filter(([c]) => !f.exclude || !f.exclude.includes(c)).map(([c, e]) => `<button type="button" data-v="${esc(c)}" class="cat ${val === c ? 'on' : ''}"><span class="emo">${e}</span>${esc(c)}</button>`).join('')}</div>${help}</div>`;
      case 'select':
        return `<label class="${cls}" data-k="${f.k}">${lab}<select name="${f.k}">${f.options.map(([o, t]) => `<option value="${esc(o)}" ${String(val) === String(o) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${help}</label>`;
      default: {
        const isMoney = f.type === 'money';
        const type = isMoney || f.type === 'percent' ? 'number' : f.type;
        const step = f.step ?? (isMoney ? '0.01' : f.type === 'number' || f.type === 'percent' ? 'any' : '');
        const attrs = `${step ? `step="${step}"` : ''} ${f.min != null ? `min="${f.min}"` : isMoney ? 'min="0"' : ''} ${f.max != null ? `max="${f.max}"` : ''} ${type === 'number' ? 'inputmode="decimal"' : ''}`;
        const input = `<input type="${type}" name="${f.k}" value="${esc(val)}" ${attrs} placeholder="${esc(f.placeholder || '')}" ${f.autofocus ? 'data-autofocus' : ''}>`;
        const wrapped = isMoney ? `<div class="affix"><span>${esc(currency)}</span>${input}</div>` : f.type === 'percent' ? `<div class="affix suffix">${input}<span>%</span></div>` : f.suffix ? `<div class="affix suffix">${input}<span>${esc(f.suffix)}</span></div>` : input;
        return `<label class="${cls} ${f.big ? 'big' : ''}" data-k="${f.k}">${lab}${wrapped}${help}</label>`;
      }
    }
  }
  function readForm(root, fields, base = {}) {
    const v = { ...base };
    for (const f of fields) {
      const box = root.querySelector(`[data-k="${f.k}"]`);
      if (!box) continue;
      if (['segmented', 'cards', 'category'].includes(f.type)) {
        const on = box.querySelector('.on');
        let x = on ? on.dataset.v : (v[f.k] ?? f.def ?? '');
        if (f.numeric) x = Number(x);
        v[f.k] = x;
      } else if (f.type === 'toggle') v[f.k] = box.querySelector('input').checked;
      else {
        const inp = box.querySelector('input,select');
        if (['money', 'number', 'percent'].includes(f.type)) v[f.k] = inp.value === '' ? '' : Number(inp.value);
        else v[f.k] = inp.value;
      }
    }
    return v;
  }
  /** Renders a form into `host`. Returns { values(), validate() }. */
  function form(host, fields, values, { onChange, preview } = {}) {
    host.innerHTML = `<div class="form-grid">${fields.map((f) => fieldHTML(f, values)).join('')}</div>${preview ? '<div class="preview" data-preview></div>' : ''}`;
    const refresh = () => {
      const v = readForm(host, fields, values);
      for (const f of fields) {
        const box = host.querySelector(`[data-k="${f.k}"]`);
        if (!box) continue;
        box.style.display = !f.show || f.show(v) ? '' : 'none';
        if (typeof f.label === 'function') box.querySelector('.flabel').textContent = f.label(v);
      }
      if (preview) host.querySelector('[data-preview]').innerHTML = preview(v) || '';
      if (onChange) onChange(v);
    };
    host.addEventListener('click', (e) => {
      const t = e.target.closest('[data-ftip]');
      if (t) { e.preventDefault(); e.stopPropagation(); const hp = t.closest('[data-k]').querySelector('.help'); if (hp) hp.hidden = !hp.hidden; return; }
      const b = e.target.closest('[data-v]');
      if (!b || !host.contains(b)) return;
      const box = b.closest('[data-k]');
      box.querySelectorAll('[data-v]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
      refresh();
    });
    host.addEventListener('input', refresh);
    host.addEventListener('change', refresh);
    refresh();
    const af = host.querySelector('[data-autofocus]');
    if (af && !matchMedia('(pointer: coarse)').matches) setTimeout(() => af.focus(), 60);
    return {
      values: () => readForm(host, fields, values),
      validate() {
        const v = readForm(host, fields, values);
        for (const f of fields) {
          const shown = !f.show || f.show(v);
          if (shown && f.required && (v[f.k] === '' || v[f.k] == null || (f.type === 'money' && !(v[f.k] > 0)))) {
            const box = host.querySelector(`[data-k="${f.k}"]`);
            box.classList.add('invalid');
            const inp = box.querySelector('input,select'); if (inp) inp.focus();
            toast(`Please fill in “${typeof f.label === 'function' ? f.label(v) : f.label}”`, { kind: 'warn' });
            setTimeout(() => box.classList.remove('invalid'), 1500);
            return null;
          }
        }
        return v;
      },
    };
  }

  /** Opens a sheet with a form; resolves via onSave(values). */
  /** Small ⓘ button for pages; tapping it opens a short explanation. */
  const infoTexts = {};
  function info(title, text) { const id = 'i' + Math.random().toString(36).slice(2, 8); infoTexts[id] = { title, text }; return `<button class="i-tip" type="button" data-info="${id}" aria-label="About ${esc(title)}">i</button>`; }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-info]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const t = infoTexts[b.dataset.info]; if (t) sheet({ title: t.title, body: `<div class="info-body">${t.text}</div>` });
  });
  function formSheet({ title, fields, values, onSave, onDelete, preview, saveText = 'Save', intro }) {
    const s = sheet({ title, body: `${intro ? `<p class="muted">${intro}</p>` : ''}<div data-form></div>`, footer: true });
    const f = form($('[data-form]', s.el), fields, values, { preview });
    s.foot.innerHTML = `${onDelete ? `<button class="btn ghost danger" data-del>${icon('trash', 18)} Delete</button>` : '<span></span>'}<div class="row-end"><button class="btn" data-cancel>Cancel</button><button class="btn primary" data-save>${esc(saveText)}</button></div>`;
    $('[data-cancel]', s.el).onclick = s.close;
    $('[data-save]', s.el).onclick = () => { const v = f.validate(); if (v) { if (onSave(v) !== false) s.close(); } };
    s.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('[data-save]', s.el).click(); } });
    if (onDelete) $('[data-del]', s.el).onclick = async () => { if (await confirmBox(`Delete “${values.name || values.note || 'this item'}”?`)) { s.close(); onDelete(); } };
    return s;
  }

  // ---------- small visual pieces ----------
  function ring(pct, size = 96, stroke = 10, color = 'var(--accent)', inner = '') {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r;
    const p = Math.max(0, Math.min(1, pct));
    return `<div class="ring" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * p} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
      <div class="ring-inner">${inner}</div></div>`;
  }
  const bar = (pct, color = 'var(--accent)', cls = '') => `<div class="bar ${cls}"><span style="width:${Math.max(0, Math.min(100, pct * 100)).toFixed(1)}%;background:${color}"></span></div>`;

  window.UI = { $, $$, esc, uid, icon, money, setCurrency, fdate, daysBetween, relDay, ordinal, toast, sheet, confirmBox, form, formSheet, ring, bar, info };
})();
