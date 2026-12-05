/* Paycheck Planner – UI. Vanilla JS, no build step. */
(function () {
  'use strict';
  const P = window.Planner;
  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  let data = null;
  let plan = null;
  // Phone-only build sets window.PP_STANDALONE: no server, data stays in this browser, on-device AI.
  const STANDALONE = !!window.PP_STANDALONE;
  let serverAvailable = !STANDALONE;
  const editing = { income: null, bills: null, goals: null, entries: null }; // id being edited, 'new', or null
  const chat = [];

  // ---------- formatting ----------
  const cur = () => (data && data.settings.currency) || '$';
  function money(v, opts = {}) {
    const n = Number(v) || 0;
    const dec = opts.cents || !Number.isInteger(Math.round(n * 100) / 100) ? 2 : 0;
    return `${n < 0 ? '-' : ''}${cur()}${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
  }
  function fdate(s, withYear) {
    if (!s) return '';
    const d = new Date(s + 'T00:00:00Z');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC', ...(withYear ? { year: 'numeric' } : {}) });
  }
  const ordinal = (n) => { n = +n; const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function describeSchedule(x) {
    switch (x.schedType) {
      case 'weekly': return `Weekly${x.anchor ? ` (e.g. ${fdate(x.anchor)})` : ''}`;
      case 'everyNWeeks': return `Every ${x.every || 2} weeks${x.anchor ? ` (e.g. ${fdate(x.anchor)})` : ''}`;
      case 'semimonthly': return `${ordinal(x.day || 15)} & ${+x.day2 >= 31 ? 'last day' : ordinal(x.day2 || 31)} of each month`;
      case 'monthly': return `Monthly on the ${+x.day >= 31 ? 'last day' : ordinal(x.day || 1)}`;
      case 'yearly': return `Yearly on ${MONTHS[(+x.month || 1) - 1]} ${x.day || 1}`;
      case 'once': return `Once on ${fdate(x.date, true)}`;
      default: return '';
    }
  }
  function describeFlex(x) {
    if (x.flexMode === 'window') return `Flexible: ${x.before || 0} days early – ${x.after || 0} days late`;
    if (x.flexMode === 'month') return 'Flexible: any time that month';
    return 'Exact date';
  }
  function describeGoal(g) {
    const a = g.mode === 'percent' ? `${g.amount}% of every paycheck` :
      g.mode === 'perPaycheck' ? `${money(g.amount)} from every paycheck` :
      g.mode === 'target' ? `${money(g.amount)} by ${fdate(g.targetDate, true)} (${money(g.saved || 0)} saved)` :
      `${money(g.amount)} per month`;
    return a;
  }
  const STRATEGIES = [
    ['auto', 'Optimize: balance across my paychecks'],
    ['even', 'Split evenly across that month’s paychecks'],
    ['first', 'All from the first paycheck of the month'],
    ['last', 'All from the last paycheck of the month'],
    ['largest', 'All from the biggest paycheck of the month'],
  ];

  // ---------- data ----------
  function sampleData() {
    const today = P.todayStr();
    const t = P.toDay(today);
    // an anchor payday: most recent Friday
    let fri = t; while (new Date(fri * 86400000).getUTCDay() !== 5) fri--;
    return {
      sample: true,
      settings: { startDate: '', horizonMonths: 3, startingBalance: 300, allowSetAside: true, roundTo: 1, currency: '$', ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.2' },
      incomes: [{ id: uid(), name: 'Main job', amount: 2000, schedType: 'everyNWeeks', every: 2, anchor: P.fromDay(fri), weekend: 'before' }],
      paydayEntries: [],
      expenses: [
        { id: uid(), name: 'Rent', amount: 1400, category: 'Housing', schedType: 'monthly', day: 1, flexMode: 'exact', split: true },
        { id: uid(), name: 'Car payment', amount: 320, category: 'Transport', schedType: 'monthly', day: 15, flexMode: 'window', before: 7, after: 5 },
        { id: uid(), name: 'Phone', amount: 65, category: 'Utilities', schedType: 'monthly', day: 22, flexMode: 'month' },
        { id: uid(), name: 'Internet', amount: 60, category: 'Utilities', schedType: 'monthly', day: 10, flexMode: 'exact' },
        { id: uid(), name: 'Groceries', amount: 110, category: 'Food', schedType: 'weekly', anchor: today, flexMode: 'exact' },
        { id: uid(), name: 'Car insurance', amount: 540, category: 'Transport', schedType: 'yearly', month: ((new Date().getMonth() + 1) % 12) + 1, day: 10, flexMode: 'window', before: 20, after: 0, split: true },
      ],
      goals: [
        { id: uid(), name: 'Emergency fund', kind: 'savings', mode: 'monthly', amount: 300, strategy: 'auto' },
        { id: uid(), name: 'Index fund', kind: 'investing', mode: 'percent', amount: 5, strategy: 'auto' },
        { id: uid(), name: 'Vacation', kind: 'savings', mode: 'target', amount: 1500, saved: 200, targetDate: P.fromDay(P.addMonths(t, 7)), strategy: 'auto' },
      ],
    };
  }
  function normalize(d) {
    d.settings = Object.assign({ startDate: '', horizonMonths: 3, startingBalance: 0, allowSetAside: true, roundTo: 1, currency: '$', ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.2' }, d.settings || {});
    for (const k of ['incomes', 'paydayEntries', 'expenses', 'goals']) d[k] = d[k] || [];
    return d;
  }
  async function load() {
    try {
      if (STANDALONE) throw new Error('standalone');
      const r = await fetch('/api/data');
      if (!r.ok) throw new Error();
      const j = await r.json();
      data = normalize(j.data || sampleData());
    } catch {
      serverAvailable = false;
      const ls = localStorage.getItem('paycheck-planner');
      data = normalize(ls ? JSON.parse(ls) : sampleData());
    }
  }
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    $('#saveState').textContent = 'Saving…';
    saveTimer = setTimeout(async () => {
      try {
        if (!serverAvailable) throw new Error('no server');
        const r = await fetch('/api/data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) });
        if (!r.ok) throw new Error();
        $('#saveState').textContent = 'Saved to data/budget.json';
      } catch {
        try {
          localStorage.setItem('paycheck-planner', JSON.stringify(data));
          $('#saveState').textContent = STANDALONE ? 'Saved on this device' : 'Saved in this browser (server not running)';
        } catch (err) {
          $('#saveState').textContent = 'Could not save!';
          alert('Could not save your data on this device: ' + err.message);
        }
      }
    }, 300);
  }
  function commit() { save(); recompute(); renderAll(); }

  function recompute() {
    const d = JSON.parse(JSON.stringify(data));
    if (!d.settings.startDate) d.settings.startDate = P.todayStr();
    plan = P.buildPlan(d);
    $('#range').textContent = `Plan: ${fdate(plan.start, true)} – ${fdate(plan.end, true)}`;
  }

  // ---------- dashboard ----------
  const SERIES = [
    { key: 'billsTotal', label: 'Bills', color: 'var(--series-bills)' },
    { key: 'savingsTotal', label: 'Savings', color: 'var(--series-savings)' },
    { key: 'investingTotal', label: 'Investing', color: 'var(--series-investing)' },
    { key: 'free', label: 'Spending money', color: 'var(--series-free)' },
  ];

  function renderDashboard() {
    const el = $('#tab-dashboard');
    const t = plan.totals;
    const weeks = plan.periods.reduce((s, p) => s + p.days, 0) / 7;
    const alerts = plan.warnings.map((w) => `<li class="${w.level}"><span class="icon" aria-hidden="true">${w.level === 'critical' ? '!' : '?'}</span><span><strong>${w.level === 'critical' ? 'Problem' : 'Heads up'}:</strong> ${esc(w.text)}</span></li>`).join('');

    el.innerHTML = `
      ${data.sample ? `<div class="banner"><span>You are looking at <strong>sample data</strong>. Replace it with your own income, bills and goals, or clear it to start fresh.</span>
        <span><button class="btn" id="keepSample">Keep and edit it</button> <button class="btn danger" id="clearSample">Clear sample data</button></span></div>` : ''}
      <div class="grid kpis">
        ${kpi('Income', money(t.income), `${plan.periods.filter((p) => p.isPay).length} paydays`)}
        ${kpi('Bills', money(t.bills), pct(t.bills, plan.payIncome) + ' of pay', 'var(--series-bills)')}
        ${kpi('Savings', money(t.savings), pct(t.savings, plan.payIncome) + ' of pay', 'var(--series-savings)')}
        ${kpi('Investing', money(t.investing), pct(t.investing, plan.payIncome) + ' of pay', 'var(--series-investing)')}
        ${kpi('Spending money', money(t.free), `≈ ${money(Math.round(t.free / Math.max(1, weeks)))} / week`, 'var(--series-free)')}
        ${kpi('Tightest pay period', `${money(plan.tightest.perWeek)}/wk`, `starting ${fdate(plan.tightest.date)}`)}
      </div>
      ${alerts ? `<ul class="alerts">${alerts}</ul>` : ''}
      <div class="grid two-col">
        <div class="card">
          <h2>Where each paycheck goes</h2>
          <div class="legend">${SERIES.map((s) => `<span><i class="swatch" style="background:${s.color}"></i>${s.label}</span>`).join('')}<span><i class="swatch" style="background:var(--text-primary);height:2px"></i>Income</span></div>
          <div class="chart-wrap" id="chart"></div>
        </div>
        <div class="card">
          <h2>Summary</h2>
          <ul class="insights">${plan.insights.map((i) => `<li>${esc(i.text)}</li>`).join('')}</ul>
          ${plan.goals.length ? `<h3 style="margin-top:14px">Goal contributions in this plan</h3>
          <table class="list"><tbody>${plan.goals.map((g) => `<tr><td><i class="swatch" style="background:var(--series-${g.kind})"></i> ${esc(g.name)}</td><td class="right num">${money(g.total)}</td></tr>`).join('')}</tbody></table>` : ''}
        </div>
      </div>
      <h2 style="margin-top:8px">Pay period plan</h2>
      <p class="muted small" style="margin-top:-6px">For each paycheck: which bills to pay (and on what day), what to move to savings and investing, and what is left to spend until the next payday.</p>
      <div class="grid periods">${plan.periods.map(periodCard).join('')}</div>`;

    drawChart($('#chart'));
    const ks = $('#keepSample'), cs = $('#clearSample');
    if (ks) ks.onclick = () => { delete data.sample; commit(); };
    if (cs) cs.onclick = () => {
      if (!confirm('Remove all sample income, bills and goals?')) return;
      data = normalize({ settings: data.settings });
      data.settings.startingBalance = 0;
      commit();
      switchTab('income');
    };
  }
  const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '–');
  function kpi(label, value, sub, color) {
    return `<div class="kpi"><div class="label">${color ? `<i class="swatch" style="background:${color}"></i>` : ''}${label}</div><div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  }

  function periodCard(p) {
    const billRows = p.bills.map((b) => {
      const tags = [];
      if (b.partial) tags.push(`part of ${money(b.total)}`);
      if (b.setAside) tags.push(`set aside, pay ${fdate(b.payOn)}`);
      else tags.push(`pay ${fdate(b.payOn)}`);
      if (b.flexible) tags.push('flexible');
      if (b.due !== b.payOn && !b.setAside) tags.push(`due ${fdate(b.due)}`);
      return `<tr><td>${esc(b.name)} ${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</td><td>${money(b.amount)}</td></tr>`;
    }).join('');
    const goalRows = p.goals.map((g) => `<tr><td><i class="swatch" style="background:var(--series-${g.kind})"></i> ${esc(g.name)} <span class="tag">${g.kind}</span></td><td>${money(g.amount)}</td></tr>`).join('');
    const src = p.sources.map((s) => `${esc(s.name)} ${money(s.amount)}${s.actual && s.name !== 'Current balance' ? ' ✓' : ''}`).join(' + ');
    return `<article class="card period ${p.free < 0 ? 'short' : ''}">
      <header><div><strong>${p.isPay ? 'Payday' : 'Now'} ${fdate(p.date, true)}</strong><div class="muted small">until ${fdate(p.endDate)} · ${p.days} days</div></div>
        <div class="income num">${money(p.income)}</div></header>
      <div class="muted small">${src}</div>
      ${billRows ? `<div><div class="section-title"><i class="swatch" style="background:var(--series-bills)"></i>Bills · ${money(p.billsTotal)}</div><table>${billRows}</table></div>` : ''}
      ${goalRows ? `<div><div class="section-title">Move to goals · ${money(p.savingsTotal + p.investingTotal)}</div><table>${goalRows}</table></div>` : ''}
      <div class="free"><span><i class="swatch" style="background:var(--series-free)"></i> Spending money<div class="muted small">${money(p.freePerWeek)} / week</div></span>
        <strong class="${p.free < 0 ? 'neg' : ''}">${money(p.free)}</strong></div>
    </article>`;
  }

  function drawChart(host) {
    const ps = plan.periods;
    const W = Math.max(300, host.clientWidth || 700), H = W < 500 ? 220 : 260, m = { t: 10, r: 8, b: 26, l: 48 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const maxV = Math.max(1, ...ps.map((p) => Math.max(p.income, p.billsTotal + p.savingsTotal + p.investingTotal + Math.max(0, p.free))));
    const step = niceStep(maxV / 4);
    const top = Math.ceil(maxV / step) * step;
    const y = (v) => m.t + ih - (v / top) * ih;
    const band = iw / ps.length;
    const bw = Math.min(56, band * 0.62);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Stacked bars: how each paycheck is split between bills, savings, investing and spending money">`;
    for (let v = 0; v <= top + 1e-9; v += step) {
      svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/>`;
      svg += `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${money(v)}</text>`;
    }
    const labelEvery = Math.ceil(ps.length / Math.max(1, Math.floor(iw / 60)));
    ps.forEach((p, i) => {
      const x = m.l + band * i + (band - bw) / 2;
      let acc = 0;
      const segs = SERIES.map((s) => ({ ...s, v: Math.max(0, p[s.key]) })).filter((s) => s.v > 0);
      segs.forEach((s, k) => {
        const y0 = y(acc), y1 = y(acc + s.v);
        const gap = k > 0 ? 2 : 0; // 2px surface gap between stacked fills
        const h = Math.max(0, y0 - y1 - gap);
        const isTop = k === segs.length - 1;
        svg += isTop ? roundedTop(x, y1, bw, h, Math.min(4, h), s.color) : `<rect x="${x}" y="${y1}" width="${bw}" height="${h}" fill="${s.color}"/>`;
        acc += s.v;
      });
      // income marker
      svg += `<line x1="${x - 4}" x2="${x + bw + 4}" y1="${y(p.income)}" y2="${y(p.income)}" stroke="var(--text-primary)" stroke-width="2"/>`;
      if (p.free < 0) svg += `<text x="${x + bw / 2}" y="${y(acc) - 6}" text-anchor="middle" style="fill:var(--critical);font-weight:600">short ${money(-p.free)}</text>`;
      if (i % labelEvery === 0) svg += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${fdate(p.date)}</text>`;
      svg += `<rect class="hit" data-i="${i}" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}" fill="transparent"/>`;
    });
    svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--text-secondary)" stroke-width="1"/></svg>`;
    host.innerHTML = svg + '<div class="tooltip"></div>';
    const tip = $('.tooltip', host);
    host.querySelectorAll('.hit').forEach((r) => {
      r.addEventListener('mousemove', (ev) => {
        const p = ps[+r.dataset.i];
        tip.innerHTML = `<strong>${fdate(p.date, true)} – ${fdate(p.endDate)}</strong>
          <div class="row"><span>Income</span><span class="num">${money(p.income)}</span></div>
          ${SERIES.map((s) => `<div class="row"><span><i class="swatch" style="background:${s.color}"></i>${s.label}</span><span class="num ${p[s.key] < 0 ? 'neg' : ''}">${money(p[s.key])}</span></div>`).join('')}
          <div class="row muted"><span>Per week to spend</span><span class="num">${money(p.freePerWeek)}</span></div>`;
        tip.style.display = 'block';
        const b = host.getBoundingClientRect();
        let lx = ev.clientX - b.left + 14;
        if (lx + 210 > b.width) lx = ev.clientX - b.left - 214;
        tip.style.left = `${lx}px`;
        tip.style.top = `${Math.max(0, ev.clientY - b.top - 40)}px`;
        r.setAttribute('fill', 'rgba(127,127,127,.08)');
      });
      r.addEventListener('mouseleave', () => { tip.style.display = 'none'; r.setAttribute('fill', 'transparent'); });
    });
  }
  // bar segment with 4px rounded data-end (top) and a square base
  function roundedTop(x, y, w, h, r, color) {
    if (h <= 0) return '';
    return `<path d="M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z" fill="${color}"/>`;
  }
  function niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }

  // ---------- generic list + form editor ----------
  function field(f, v) {
    const val = v[f.k] ?? f.def ?? '';
    const label = typeof f.label === 'function' ? f.label(v) : f.label;
    if (f.type === 'select') {
      return `<label data-k="${f.k}">${label}<select name="${f.k}">${f.options.map(([o, t]) => `<option value="${o}" ${String(val) === String(o) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${f.help ? `<span class="help">${f.help}</span>` : ''}</label>`;
    }
    if (f.type === 'check') {
      return `<label class="check" data-k="${f.k}"><input type="checkbox" name="${f.k}" ${val ? 'checked' : ''}> ${label}</label>`;
    }
    const type = f.type === 'money' ? 'number' : f.type;
    const extra = f.type === 'money' ? 'step="0.01" min="0"' : f.type === 'number' ? `step="1" min="${f.min ?? 0}" ${f.max ? `max="${f.max}"` : ''}` : '';
    return `<label data-k="${f.k}">${label}<input type="${type}" name="${f.k}" value="${esc(val)}" ${extra} ${f.list ? `list="${f.list}"` : ''} placeholder="${esc(f.placeholder || '')}">${f.help ? `<span class="help">${f.help}</span>` : ''}</label>`;
  }
  function readForm(form, fields) {
    const v = {};
    for (const f of fields) {
      const inp = form.elements[f.k];
      if (!inp) continue;
      if (f.type === 'check') v[f.k] = inp.checked;
      else if (f.type === 'money' || f.type === 'number') v[f.k] = inp.value === '' ? '' : Number(inp.value);
      else v[f.k] = inp.value;
    }
    return v;
  }
  function editorHTML(fields, values) {
    return `<form class="editor">${fields.map((f) => field(f, values)).join('')}
      <div class="actions"><button class="btn primary" type="submit">Save</button><button class="btn" type="button" data-cancel>Cancel</button></div></form>`;
  }
  function wireEditor(form, fields, values, onSave, onCancel, autofocus = true) {
    const refresh = () => {
      const v = { ...values, ...readForm(form, fields) };
      for (const f of fields) {
        const lab = form.querySelector(`[data-k="${f.k}"]`);
        if (!lab) continue;
        lab.style.display = !f.show || f.show(v) ? '' : 'none';
        if (typeof f.label === 'function') lab.firstChild.textContent = f.label(v);
      }
    };
    form.addEventListener('input', refresh);
    form.addEventListener('change', refresh);
    refresh();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = readForm(form, fields);
      for (const f of fields) {
        if (f.required && (!f.show || f.show({ ...values, ...v })) && (v[f.k] === '' || v[f.k] == null)) {
          alert(`Please fill in: ${typeof f.label === 'function' ? f.label(v) : f.label}`);
          return;
        }
      }
      onSave(v);
    });
    form.querySelector('[data-cancel]').onclick = onCancel;
    const first = form.querySelector('input,select');
    if (first && autofocus) first.focus();
  }

  /**
   * Renders a list section with add/edit/delete.
   * cfg: { key (editing key), arr: () => array, fields, columns: [[header, fn, right?]], title, addLabel, blurb, defaults }
   */
  function listSection(host, cfg) {
    const arr = cfg.arr();
    const ed = editing[cfg.key];
    const rows = arr.map((item) => {
      if (ed === item.id) return `<tr><td colspan="${cfg.columns.length + 1}" data-editor="${item.id}"></td></tr>`;
      return `<tr>${cfg.columns.map(([, fn, right]) => `<td class="${right ? 'right num' : ''}">${fn(item)}</td>`).join('')}
        <td><div class="row-actions"><button class="btn small" data-edit="${item.id}">Edit</button><button class="btn small danger" data-del="${item.id}">Delete</button></div></td></tr>`;
    }).join('');
    const wrap = document.createElement('div');
    wrap.className = 'card';
    wrap.innerHTML = `<div class="toolbar"><div><h2 style="margin:0">${cfg.title}</h2>${cfg.blurb ? `<div class="muted small">${cfg.blurb}</div>` : ''}</div>
        <button class="btn primary" data-add>${cfg.addLabel}</button></div>
      ${ed === 'new' ? '<div data-editor="new"></div>' : ''}
      <div class="table-scroll"><table class="list"><thead><tr>${cfg.columns.map(([h, , right]) => `<th class="${right ? 'right' : ''}">${h}</th>`).join('')}<th></th></tr></thead>
      <tbody>${rows || `<tr><td class="empty" colspan="${cfg.columns.length + 1}">Nothing here yet.</td></tr>`}</tbody></table></div>`;
    host.appendChild(wrap);

    const slot = wrap.querySelector('[data-editor]');
    if (slot) {
      const isNew = ed === 'new';
      const values = isNew ? { ...cfg.defaults() } : { ...arr.find((x) => x.id === ed) };
      slot.innerHTML = editorHTML(cfg.fields, values);
      wireEditor(slot.querySelector('form'), cfg.fields, values, (v) => {
        if (isNew) arr.push({ id: uid(), ...values, ...v });
        else Object.assign(arr.find((x) => x.id === ed), v);
        editing[cfg.key] = null;
        delete data.sample;
        commit();
      }, () => { editing[cfg.key] = null; renderAll(); });
    }
    wrap.querySelector('[data-add]').onclick = () => { editing[cfg.key] = 'new'; renderAll(); };
    wrap.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => { editing[cfg.key] = b.dataset.edit; renderAll(); }; });
    wrap.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = () => {
        const i = arr.findIndex((x) => x.id === b.dataset.del);
        if (i >= 0 && confirm(`Delete "${arr[i].name || arr[i].date}"?`)) { arr.splice(i, 1); commit(); }
      };
    });
  }

  // ---------- field definitions ----------
  const isWeekly = (v) => v.schedType === 'everyNWeeks' || v.schedType === 'weekly';
  const incomeFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Main job' },
    { k: 'amount', label: 'Usual take-home amount', type: 'money', required: true, help: 'What lands in your account. You can log the exact amount each payday below.' },
    { k: 'schedType', label: 'How often are you paid?', type: 'select', options: [['everyNWeeks', 'Every N weeks (e.g. bi-weekly)'], ['weekly', 'Every week'], ['semimonthly', 'Twice a month on set dates'], ['monthly', 'Once a month']] },
    { k: 'every', label: 'Every how many weeks?', type: 'number', min: 1, def: 2, show: (v) => v.schedType === 'everyNWeeks' },
    { k: 'anchor', label: 'Date of one payday (past or next)', type: 'date', required: true, show: isWeekly },
    { k: 'day', label: (v) => (v.schedType === 'semimonthly' ? 'First payday of month' : 'Day of month'), type: 'number', min: 1, max: 31, def: 15, show: (v) => v.schedType === 'monthly' || v.schedType === 'semimonthly' },
    { k: 'day2', label: 'Second payday (31 = last day)', type: 'number', min: 1, max: 31, def: 31, show: (v) => v.schedType === 'semimonthly' },
    { k: 'weekend', label: 'If payday falls on a weekend', type: 'select', options: [['before', 'Paid the Friday before'], ['after', 'Paid the Monday after'], ['none', 'Keep the date']] },
  ];
  const expenseFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Rent' },
    { k: 'amount', label: 'Amount', type: 'money', required: true },
    { k: 'category', label: 'Category', type: 'text', list: 'cats', placeholder: 'e.g. Housing' },
    { k: 'schedType', label: 'How often?', type: 'select', options: [['monthly', 'Monthly'], ['everyNWeeks', 'Every N weeks'], ['weekly', 'Weekly'], ['semimonthly', 'Twice a month'], ['yearly', 'Yearly'], ['once', 'One time']] },
    { k: 'day', label: (v) => (v.schedType === 'semimonthly' ? 'First due day' : 'Due day of month'), type: 'number', min: 1, max: 31, def: 1, show: (v) => ['monthly', 'yearly', 'semimonthly'].includes(v.schedType) },
    { k: 'day2', label: 'Second due day', type: 'number', min: 1, max: 31, def: 15, show: (v) => v.schedType === 'semimonthly' },
    { k: 'month', label: 'Month', type: 'select', options: MONTHS.map((m, i) => [i + 1, m]), show: (v) => v.schedType === 'yearly' },
    { k: 'every', label: 'Every how many weeks?', type: 'number', min: 1, def: 2, show: (v) => v.schedType === 'everyNWeeks' },
    { k: 'anchor', label: 'Date of one due date', type: 'date', required: true, show: isWeekly },
    { k: 'date', label: 'Due date', type: 'date', required: true, show: (v) => v.schedType === 'once' },
    { k: 'flexMode', label: 'When can it be paid?', type: 'select', options: [['exact', 'Exact: on its due date'], ['window', 'Flexible: a few days early or late'], ['month', 'Flexible: any time in that month (either half)']] },
    { k: 'before', label: 'Can pay up to N days early', type: 'number', def: 7, show: (v) => v.flexMode === 'window' },
    { k: 'after', label: 'Can pay up to N days late', type: 'number', def: 0, show: (v) => v.flexMode === 'window' },
    { k: 'split', label: 'I can save up for it: set aside part of it from earlier paychecks (good for rent and large bills)', type: 'check' },
  ];
  const goalFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Emergency fund' },
    { k: 'kind', label: 'Type', type: 'select', options: [['savings', 'Savings'], ['investing', 'Investing']] },
    { k: 'mode', label: 'How much?', type: 'select', options: [['monthly', 'A fixed amount per month'], ['perPaycheck', 'A fixed amount from every paycheck'], ['percent', 'A percentage of every paycheck'], ['target', 'Reach a total by a date']] },
    { k: 'amount', label: (v) => (v.mode === 'percent' ? 'Percent of each paycheck' : v.mode === 'target' ? 'Target total' : v.mode === 'perPaycheck' ? 'Amount per paycheck' : 'Amount per month'), type: 'money', required: true },
    { k: 'saved', label: 'Already saved', type: 'money', def: 0, show: (v) => v.mode === 'target' },
    { k: 'targetDate', label: 'Target date', type: 'date', required: true, show: (v) => v.mode === 'target' },
    { k: 'strategy', label: 'Which paychecks should it come from?', type: 'select', options: STRATEGIES, show: (v) => v.mode === 'monthly' || v.mode === 'target', help: 'Optimize spreads it so your spending money stays as even as possible.' },
  ];

  // ---------- tabs ----------
  function renderIncome() {
    const el = $('#tab-income');
    el.innerHTML = '';
    listSection(el, {
      key: 'income', arr: () => data.incomes, fields: incomeFields, title: 'Income sources', addLabel: '+ Add income',
      blurb: 'Your regular paychecks. Each payday becomes a pay period in the plan.',
      defaults: () => ({ name: '', amount: '', schedType: 'everyNWeeks', every: 2, anchor: P.todayStr(), weekend: 'before' }),
      columns: [['Name', (x) => esc(x.name)], ['Schedule', (x) => esc(describeSchedule(x))], ['Amount', (x) => money(x.amount), true]],
    });
    const incomeOpts = [['', 'Extra / one-off income'], ...data.incomes.map((i) => [i.id, i.name])];
    listSection(el, {
      key: 'entries', arr: () => data.paydayEntries, title: 'Payday log', addLabel: '+ Log a payday',
      blurb: 'Enter the exact amount each time you get paid. It replaces the usual amount for that payday (within 4 days), or adds one-off income like a bonus.',
      fields: [
        { k: 'date', label: 'Date received', type: 'date', required: true },
        { k: 'amount', label: 'Amount received', type: 'money', required: true },
        { k: 'incomeId', label: 'Which income?', type: 'select', options: incomeOpts },
        { k: 'note', label: 'Note', type: 'text', placeholder: 'e.g. overtime, bonus' },
      ],
      defaults: () => ({ date: P.todayStr(), amount: data.incomes[0]?.amount ?? '', incomeId: data.incomes[0]?.id ?? '', note: '' }),
      columns: [['Date', (x) => fdate(x.date, true)], ['Income', (x) => esc(data.incomes.find((i) => i.id === x.incomeId)?.name || 'One-off')], ['Note', (x) => esc(x.note || '')], ['Amount', (x) => money(x.amount), true]],
    });
    data.paydayEntries.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  function renderBills() {
    const el = $('#tab-bills');
    el.innerHTML = `<datalist id="cats">${[...new Set(['Housing', 'Utilities', 'Transport', 'Food', 'Insurance', 'Debt', 'Subscriptions', 'Health', ...data.expenses.map((e) => e.category).filter(Boolean)])].map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`;
    listSection(el, {
      key: 'bills', arr: () => data.expenses, fields: expenseFields, title: 'Bills & expenses', addLabel: '+ Add bill',
      blurb: 'Mark bills as flexible when you can pay them early or late. The planner uses that to even out your paychecks.',
      defaults: () => ({ name: '', amount: '', category: '', schedType: 'monthly', day: 1, flexMode: 'exact', before: 7, after: 0, anchor: P.todayStr(), split: false }),
      columns: [
        ['Name', (x) => `${esc(x.name)}${x.category ? ` <span class="tag">${esc(x.category)}</span>` : ''}`],
        ['Schedule', (x) => esc(describeSchedule(x))],
        ['Timing', (x) => `${esc(describeFlex(x))}${x.split ? ' <span class="tag">can save up</span>' : ''}`],
        ['Amount', (x) => money(x.amount), true],
      ],
    });
  }

  function renderGoals() {
    const el = $('#tab-goals');
    el.innerHTML = '';
    listSection(el, {
      key: 'goals', arr: () => data.goals, fields: goalFields, title: 'Savings & investing goals', addLabel: '+ Add goal',
      blurb: 'Set how much to put away and from which paychecks. "Optimize" lets the planner choose the best split each month.',
      defaults: () => ({ name: '', kind: 'savings', mode: 'monthly', amount: '', strategy: 'auto', saved: 0, targetDate: '' }),
      columns: [
        ['Name', (x) => `<i class="swatch" style="background:var(--series-${x.kind || 'savings'})"></i> ${esc(x.name)}`],
        ['Type', (x) => (x.kind === 'investing' ? 'Investing' : 'Savings')],
        ['Plan', (x) => esc(describeGoal(x))],
        ['Paid from', (x) => (x.mode === 'monthly' || x.mode === 'target' ? esc(STRATEGIES.find((s) => s[0] === (x.strategy || 'auto'))[1]) : 'Every paycheck')],
      ],
    });
  }

  function renderSettings() {
    const el = $('#tab-settings');
    const s = data.settings;
    const fields = [
      { k: 'startDate', label: 'Plan start date (blank = today)', type: 'date' },
      { k: 'horizonMonths', label: 'Months to plan ahead', type: 'number', min: 1, max: 24 },
      { k: 'startingBalance', label: 'Money available right now', type: 'money', help: 'Cash already in your account and not yet assigned to anything.' },
      { k: 'roundTo', label: 'Round transfers to', type: 'select', options: [[1, 'Whole dollars'], [5, 'Nearest $5'], [10, 'Nearest $10'], [0.01, 'Cents']] },
      { k: 'currency', label: 'Currency symbol', type: 'text' },
      { k: 'allowSetAside', label: 'Allow setting money aside from the previous paycheck for any bill (more room to balance)', type: 'check' },
      ...(STANDALONE ? [] : [
        { k: 'ollamaUrl', label: 'Ollama URL', type: 'text' },
        { k: 'ollamaModel', label: 'AI model', type: 'text', help: 'Any model you have pulled in Ollama, e.g. llama3.2, qwen2.5:7b, mistral' },
      ]),
    ];
    el.innerHTML = `<div class="card"><h2>Settings</h2><div id="settingsForm"></div></div>
      ${STANDALONE ? '' : '<div class="card" id="phoneCard"><h2>Use on your iPhone</h2><div class="muted">Checking…</div></div>'}
      <div class="card"><h2>Backup</h2>
        ${STANDALONE
          ? `<p>Your data is stored <strong>only on this device</strong>. Nothing is uploaded anywhere. If you delete the app or clear Safari's website data, it is gone, so <strong>export a backup regularly</strong> (for example to Files or iCloud Drive).</p>
             <p class="muted small" id="persistNote"></p>`
          : `<p class="muted">Your data lives in <code>data/budget.json</code> next to the app${serverAvailable ? '' : ' (right now: this browser, because the server is not running)'}.</p>`}
        <div class="toolbar" style="justify-content:flex-start"><button class="btn" id="exportBtn">${STANDALONE ? 'Export backup' : 'Export JSON'}</button>
        <label class="btn">${STANDALONE ? 'Restore backup' : 'Import JSON'}<input type="file" id="importFile" accept="application/json,.json" hidden></label>
        <button class="btn danger" id="resetBtn">Start over (load sample data)</button></div></div>`;
    const host = $('#settingsForm');
    host.innerHTML = editorHTML(fields, s).replace('>Cancel<', ' hidden>Cancel<');
    wireEditor(host.querySelector('form'), fields, s, (v) => {
      Object.assign(data.settings, v);
      commit();
      $('#saveState').textContent = 'Settings saved';
    }, () => {}, false);
    if (STANDALONE && navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then((p) => { const n = $('#persistNote'); if (n) n.textContent = p ? 'Storage is marked persistent on this device.' : 'Tip: add this app to your Home Screen so iOS keeps its data.'; });
    }
    if (!STANDALONE) fetch('/api/info').then((r) => r.json()).then((info) => {
      const c = $('#phoneCard');
      if (!c) return;
      if (info.url) {
        c.innerHTML = `<h2>Use on your iPhone</h2><ol><li>Connect your iPhone to the same Wi-Fi as this computer.</li>
          <li>In Safari, open <strong>${esc(info.url)}</strong></li><li>Enter access code <strong style="letter-spacing:.15em">${esc(info.code)}</strong></li>
          <li>Tap Share, then <em>Add to Home Screen</em>, to get an app icon.</li></ol>
          <p class="muted small">Your data and the AI stay on this computer. Keep this computer on and the app running while you use it on your phone.</p>`;
      } else if (info.lan) {
        c.innerHTML = '<h2>Use on your iPhone</h2><p class="muted">Phone access is on.</p>';
      } else {
        c.innerHTML = `<h2>Use on your iPhone</h2><p>Phone access is off. Close the app and start it with <strong>start-phone.bat</strong> (Windows) or <strong>./start-phone.sh</strong> (Mac/Linux), or with <code>python3 server.py --lan</code>.
          This page will then show the address and access code to use on your phone.</p>`;
      }
    }).catch(() => { const c = $('#phoneCard'); if (c) c.innerHTML = '<h2>Use on your iPhone</h2><p class="muted">Start the app with start-phone to use it on your phone.</p>'; });
    $('#exportBtn').onclick = async () => {
      const name = `paycheck-planner-${P.todayStr()}.json`;
      const json = JSON.stringify(data, null, 2);
      try {
        const file = new File([json], name, { type: 'application/json' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Paycheck Planner backup' }); return; }
      } catch (err) { if (err && err.name === 'AbortError') return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = `paycheck-planner-${P.todayStr()}.json`;
      a.click();
    };
    $('#importFile').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { data = normalize(JSON.parse(await f.text())); commit(); alert('Imported.'); } catch (err) { alert('Could not read that file: ' + err.message); }
    };
    $('#resetBtn').onclick = () => { if (confirm('Replace ALL your data with sample data?')) { data = sampleData(); commit(); } };
  }

  // ---------- AI ----------
  let aiStatus = null;
  async function checkAI() {
    try {
      const r = await fetch(`/api/ai/status?url=${encodeURIComponent(data.settings.ollamaUrl)}`);
      aiStatus = await r.json();
    } catch { aiStatus = { ok: false, error: 'The app server is not running (start it with python3 server.py).' }; }
    if (currentTab === 'ai') renderAI();
  }
  function md(s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/^#{1,4}\s*(.+)$/gm, '<strong>$1</strong>');
  }
  function renderAI() {
    const el = $('#tab-ai');
    if (STANDALONE) {
      if (window.PhoneAI) window.PhoneAI.render(el, { plan, data, esc, md, cur: cur(), isActive: () => currentTab === 'ai' });
      else el.innerHTML = '<div class="card">On-device AI is not available in this build.</div>';
      return;
    }
    const model = data.settings.ollamaModel;
    let status;
    if (!aiStatus) status = '<span class="muted">Checking for a local AI…</span>';
    else if (!aiStatus.ok) status = `<span><i class="status-dot" style="background:var(--critical)"></i><strong>Local AI not found.</strong> ${esc(aiStatus.error || '')}</span>
      <ol class="small muted"><li>Install Ollama from ollama.com (free, runs on your computer).</li><li>In a terminal run: <code>ollama pull ${esc(model)}</code></li><li>Click "Check again". Everything else in the app works without AI.</li></ol>`;
    else if (!aiStatus.models.some((m) => m === model || m.split(':')[0] === model)) status = `<span><i class="status-dot" style="background:var(--warning)"></i>Ollama is running, but model <code>${esc(model)}</code> is not installed. Run <code>ollama pull ${esc(model)}</code>, or pick one you have: ${aiStatus.models.map((m) => `<button class="btn small" data-model="${esc(m)}">${esc(m)}</button>`).join(' ') || 'none'}</span>`;
    else status = `<span><i class="status-dot" style="background:var(--good)"></i>Connected to local model <code>${esc(model)}</code>. Nothing leaves your computer.</span>`;

    el.innerHTML = `<div class="card"><div class="toolbar"><h2 style="margin:0">Ask your local AI</h2><button class="btn small" id="recheck">Check again</button></div>
        <div>${status}</div></div>
      <div class="card">
        <div class="chat" id="chatLog">${chat.length ? chat.map((m) => `<div class="msg ${m.role}">${m.role === 'user' ? esc(m.content) : md(m.content)}</div>`).join('') : '<div class="muted">The AI sees your current plan (every pay period, bill and goal) and answers questions about it. Try a suggestion below.</div>'}</div>
        <form class="chat-input" id="chatForm"><input id="chatQ" placeholder="e.g. Can I afford a $600 laptop next month?" autocomplete="off"><button class="btn primary" type="submit">Ask</button></form>
        <div class="chips">${['Explain my plan in plain English', 'Where could I cut back to save more?', 'Can I afford a $500 purchase next month? From which paycheck?', 'Which pay period is riskiest and why?', 'How long until my savings goals are reached?'].map((q) => `<button class="btn small" data-q="${esc(q)}">${esc(q)}</button>`).join('')}
        ${chat.length ? '<button class="btn small danger" id="clearChat">Clear chat</button>' : ''}</div>
      </div>
      <details class="card"><summary>What the AI sees</summary><pre class="ctx">${esc(P.planToText(plan, data, cur()))}</pre></details>`;
    $('#recheck').onclick = () => { aiStatus = null; renderAI(); checkAI(); };
    el.querySelectorAll('[data-model]').forEach((b) => { b.onclick = () => { data.settings.ollamaModel = b.dataset.model; save(); renderAI(); }; });
    el.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => ask(b.dataset.q); });
    const cc = $('#clearChat'); if (cc) cc.onclick = () => { chat.length = 0; renderAI(); };
    $('#chatForm').onsubmit = (e) => { e.preventDefault(); const q = $('#chatQ').value.trim(); if (q) ask(q); };
    const log = $('#chatLog'); log.scrollTop = log.scrollHeight;
  }
  let asking = false;
  async function ask(q) {
    if (asking) return;
    asking = true;
    const history = chat.filter((m) => m.role !== 'error').map(({ role, content }) => ({ role, content }));
    chat.push({ role: 'user', content: q });
    chat.push({ role: 'assistant', content: 'Thinking… (local models can take a little while)' });
    renderAI();
    try {
      const r = await fetch('/api/ai', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, history, context: `Today is ${P.todayStr()}.\n` + P.planToText(plan, data, cur()), model: data.settings.ollamaModel, url: data.settings.ollamaUrl }),
      });
      const j = await r.json();
      chat.pop();
      chat.push(j.error ? { role: 'error', content: j.error } : { role: 'assistant', content: j.answer || '(empty answer)' });
    } catch (err) {
      chat.pop();
      chat.push({ role: 'error', content: 'Could not reach the app server. Start it with: python3 server.py' });
    }
    asking = false;
    if (currentTab === 'ai') renderAI();
  }

  // ---------- shell ----------
  let currentTab = 'dashboard';
  function switchTab(t) {
    currentTab = t;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('active', s.id === `tab-${t}`));
    renderAll();
    if (t === 'ai' && !aiStatus && !STANDALONE) checkAI();
  }
  function renderAll() {
    ({ dashboard: renderDashboard, income: renderIncome, bills: renderBills, goals: renderGoals, ai: renderAI, settings: renderSettings })[currentTab]();
  }
  document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => switchTab(b.dataset.tab); });
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => currentTab === 'dashboard' && drawChart($('#chart')), 150); });

  load().then(() => {
    recompute();
    renderAll();
    if (STANDALONE) {
      $('#saveState').textContent = 'Data stays on this device';
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } else if (!serverAvailable) $('#saveState').textContent = 'Server not running: saving in this browser only';
  });
})();
