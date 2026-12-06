/* Paycheck Planner – pages. */
(function () {
  'use strict';
  const App = window.App, P = window.Planner, F = window.Finance, U = window.UI;
  const { $, $$, esc, icon, money, fdate } = U;
  const V = App.views;
  const h = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/^#{1,4}\s*(.+)$/gm, '<strong>$1</strong>').replace(/^\s*[-*]\s+/gm, '• ');
  App.md = md;

  const SERIES = [ // stack order chosen so every adjacent pair passes the colour-blind check
    { key: 'billsTotal', label: 'Bills', color: 'var(--s-bills)' },
    { key: 'savingsTotal', label: 'Savings', color: 'var(--s-savings)' },
    { key: 'debtTotal', label: 'Debt payoff', color: 'var(--s-debt)' },
    { key: 'investingTotal', label: 'Investing', color: 'var(--s-investing)' },
    { key: 'free', label: 'Spending money', color: 'var(--s-free)' },
  ];
  const kindEmoji = (g) => (g.kind === 'investing' ? '📈' : g.kind === 'debt' ? '💳' : g.emergency || /emergenc/i.test(g.name) ? '🛟' : '🏦');
  const stat = (k, v, s, color) => `<div class="stat"><div class="k">${color ? `<i class="swatch" style="background:${color}"></i>` : ''}${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  const emptyState = (ic, title, text, btn) => `<div class="empty"><div class="avatar accent">${icon(ic, 26)}</div><h3>${title}</h3><p>${text}</p>${btn || ''}</div>`;
  const months = () => Math.max(1, App.plan.periods.reduce((s, p) => s + p.days, 0) / 30.44);

  // ---------- shared pieces ----------
  function itemRow(it, opts = {}) {
    const done = App.isDone(it.key);
    let emoji, meta;
    if (it.kind === 'bill') {
      const b = it.b;
      emoji = F.emojiFor(b.category);
      meta = b.setAside ? `Set aside · due ${fdate(b.payOn)}` : `Pay ${U.relDay(b.payOn, App.today)}`;
    } else {
      const g = it.g;
      emoji = kindEmoji(g);
      meta = g.kind === 'debt' ? 'Extra debt payment' : g.kind === 'investing' ? 'To investing' : 'To savings';
      const src = App.data.goals.find((x) => x.id === g.id);
      const mode = src ? src.mode : 'monthly';
      if (mode === 'percent') meta += ` · ${src.amount}% of pay`;
      else if (mode === 'perPaycheck') meta += ' · every paycheck';
      else { const mt = App.goalMonthPlanned(g.id, it.date.slice(0, 7)); if (mt > it.amount + 0.5) meta += ` · ${money(it.amount, { round: true })} of ${money(mt, { round: true })} this month`; }
    }
    return `<div class="item ${done ? 'done' : ''}" data-key="${esc(it.key)}">
      ${opts.noCheck ? '' : `<button class="check ${done ? 'on' : ''}" data-check="${esc(it.key)}" aria-label="${done ? 'Mark as not done' : 'Mark as done'}">${icon('check', 15)}</button>`}
      <span class="avatar sm">${emoji}</span>
      <div class="main-col"><div class="title">${esc(it.kind === 'goal' && it.g.kind === 'debt' ? it.name.replace(/^Extra payment: /, '') : it.name)}</div><div class="meta">${meta}</div></div>
      <div class="amt">${money(it.amount)}</div></div>`;
  }
  function wireChecks(root, items) {
    const byKey = Object.fromEntries(items.map((i) => [i.key, i]));
    root.querySelectorAll('[data-check]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const it = byKey[b.dataset.check]; if (it) App.toggleCheck(it); }; });
  }

  function paycheckChart(host, periods) {
    const W = Math.max(300, host.clientWidth || 640), H = W < 520 ? 210 : 250, m = { t: 12, r: 6, b: 26, l: 50 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const total = (p) => SERIES.reduce((s, x) => s + Math.max(0, p[x.key]), 0);
    const maxV = Math.max(1, ...periods.map((p) => Math.max(p.income, total(p))));
    const raw = maxV / 4, pw = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / pw;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pw;
    const top = Math.ceil(maxV / step) * step;
    const y = (v) => m.t + ih - (v / top) * ih;
    const band = iw / periods.length, bw = Math.min(44, band * 0.6);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="How each paycheck is split">`;
    for (let v = 0; v <= top + 1e-9; v += step) {
      svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--s-grid)"/>`;
      svg += `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${money(v, { round: true }).replace(/,000$/, 'k')}</text>`;
    }
    const every = Math.ceil(periods.length / Math.max(1, Math.floor(iw / 58)));
    periods.forEach((p, i) => {
      const x = m.l + band * i + (band - bw) / 2;
      let acc = 0;
      const segs = SERIES.map((s) => ({ ...s, v: Math.max(0, p[s.key]) })).filter((s) => s.v > 0);
      segs.forEach((s, k) => {
        const y0 = y(acc), y1 = y(acc + s.v), gap = k > 0 ? 2 : 0, hgt = Math.max(0, y0 - y1 - gap);
        if (k === segs.length - 1 && hgt > 0) {
          const r = Math.min(4, hgt);
          svg += `<path d="M${x},${y1 + hgt} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + r} V${y1 + hgt} Z" fill="${s.color}"/>`;
        } else svg += `<rect x="${x}" y="${y1}" width="${bw}" height="${hgt}" fill="${s.color}"/>`;
        acc += s.v;
      });
      svg += `<line x1="${x - 4}" x2="${x + bw + 4}" y1="${y(p.income)}" y2="${y(p.income)}" stroke="var(--text)" stroke-width="2"/>`;
      if (p.free < 0) svg += `<text x="${x + bw / 2}" y="${y(acc) - 6}" text-anchor="middle" style="fill:var(--critical);font-weight:700">short</text>`;
      if (i % every === 0) svg += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${fdate(p.date)}</text>`;
      svg += `<rect class="hit" data-i="${i}" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${ih}" fill="transparent"/>`;
    });
    svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--text-3)"/></svg>`;
    host.innerHTML = svg + '<div class="tip"></div>';
    const tip = $('.tip', host);
    host.querySelectorAll('.hit').forEach((r) => {
      const show = (ev) => {
        const p = periods[+r.dataset.i];
        tip.innerHTML = `<div class="strong" style="margin-bottom:4px">${fdate(p.date, { weekday: true })} – ${fdate(p.endDate)}</div>
          <div class="r"><span>Income</span><b class="num">${money(p.income)}</b></div>
          ${SERIES.filter((s) => p[s.key] || s.key === 'free').map((s) => `<div class="r"><span><i class="swatch" style="background:${s.color}"></i>${s.label}</span><span class="num ${p[s.key] < 0 ? 'neg' : ''}">${money(p[s.key])}</span></div>`).join('')}
          <div class="r faint"><span>Per week to spend</span><span class="num">${money(p.freePerWeek, { round: true })}</span></div>`;
        tip.style.display = 'block';
        const b = host.getBoundingClientRect();
        const cx = (ev.touches ? ev.touches[0].clientX : ev.clientX) - b.left;
        tip.style.left = `${Math.max(0, Math.min(b.width - 215, cx + 14))}px`;
        tip.style.top = '0px';
        r.setAttribute('fill', 'rgba(127,127,127,.08)');
      };
      r.addEventListener('mousemove', show);
      r.addEventListener('touchstart', show, { passive: true });
      r.addEventListener('mouseleave', () => { tip.style.display = 'none'; r.setAttribute('fill', 'transparent'); });
    });
  }
  function spendRow(t) {
    return `<div class="item" data-t="${t.id}"><span class="avatar sm">${F.emojiFor(t.category)}</span><div class="main-col"><div class="title">${esc(t.note || t.category)}</div><div class="meta">${U.relDay(t.date, App.today) === fdate(t.date) ? fdate(t.date, { weekday: true }) : U.relDay(t.date, App.today)} · ${esc(t.category)}${t.exclude ? ' · <span class="chip">not counted</span>' : ''}${t.auto ? ' · <span class="chip auto">Apple Pay</span>' : ''}</div></div>
      <div class="amt">-${money(t.amount)}</div>
      <div class="row-actions"><button class="icon-btn sm" data-edit-t="${t.id}" aria-label="Edit">${icon('edit', 16)}</button><button class="icon-btn sm danger" data-del-t="${t.id}" aria-label="Delete">${icon('trash', 16)}</button></div></div>`;
  }
  function wireSpend(root) {
    const find = (id) => App.data.transactions.find((x) => x.id === id);
    root.querySelectorAll('[data-edit-t]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); App.editSpending(find(b.dataset.editT)); }; });
    root.querySelectorAll('[data-del-t]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const t = find(b.dataset.delT); if (t) App.remove('transactions', t.id, t.note || 'Purchase'); }; });
  }
  /** Spending so far vs. a steady pace through the pay period (like a budget pacing chart). */
  function paceChart(host, p) {
    const W = 300, H = 70, a = P.toDay(p.date);
    const cum = [];
    let c = 0;
    for (let i = 0; i < p.days; i++) { const ds = P.fromDay(a + i); if (ds > App.today) break; c += App.spentBetween(ds, ds); cum.push(c); }
    const max = Math.max(1, p.free, c) * 1.08;
    const x = (i) => (p.days <= 1 ? 0 : (i / (p.days - 1)) * W), y = (v) => H - (v / max) * H;
    const path = cum.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const over = c > p.free * ((cum.length) / p.days);
    host.innerHTML = `<svg viewBox="-4 -4 ${W + 8} ${H + 8}" preserveAspectRatio="none" aria-label="Spending pace">
      <line x1="0" y1="${y(p.free)}" x2="${W}" y2="${y(p.free)}" stroke="var(--s-grid)" vector-effect="non-scaling-stroke"/>
      <line x1="0" y1="${H}" x2="${W}" y2="${y(p.free)}" stroke="var(--text-3)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
      ${cum.length ? `<path d="${path} L${x(cum.length - 1)},${H} L0,${H} Z" fill="${over ? 'var(--critical)' : 'var(--accent)'}" opacity=".12"/><path d="${path}" fill="none" stroke="${over ? 'var(--critical)' : 'var(--accent)'}" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>` : ''}
    </svg><div class="pace-axis"><span>${fdate(p.date)}</span><span class="pace-today" style="left:${(Math.max(0, cum.length - 1) / Math.max(1, p.days - 1) * 100).toFixed(1)}%">Today</span><span>${fdate(p.endDate)}</span></div>
    ${cum.length ? `<span class="pace-dot ${over ? 'over' : ''}" style="left:${(x(cum.length - 1) / W * 100).toFixed(1)}%;top:${((y(c) + 4) / (H + 8) * 78).toFixed(1)}px"></span>` : ''}`;
  }
  /** Bank balance forecast as an area chart with the low point marked. */
  function projChart(host, pts) {
    const W = 300, H = 90;
    const vals = pts.map((q) => q.balance);
    const max = Math.max(0, ...vals), min = Math.min(0, ...vals), rng = Math.max(1, max - min);
    const x = (i) => (pts.length <= 1 ? 0 : (i / (pts.length - 1)) * W), y = (v) => 4 + (H - 8) * (1 - (v - min) / rng);
    const path = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    const li = vals.indexOf(Math.min(...vals));
    host.innerHTML = `<div class="proj"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--text-3)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
      <path d="${path} L${W},${y(min)} L0,${y(min)} Z" fill="var(--s-bills)" opacity=".10"/>
      <path d="${path}" fill="none" stroke="var(--s-bills)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
      <span class="proj-dot ${vals[li] < 0 ? 'neg' : ''}" style="left:${(x(li) / W * 100).toFixed(1)}%;top:${(y(vals[li]) / H * 100).toFixed(1)}%"></span>
      <span class="proj-lab top">${money(max, { round: true })}</span><span class="proj-lab bot">${money(min, { round: true })}</span></div>
      <div class="pace-axis"><span>Today</span><span>${fdate(pts[Math.floor(pts.length / 2)].date)}</span><span>${fdate(pts[pts.length - 1].date)}</span></div>`;
  }
  /** One horizontal bar per paycheck: where the money goes, and what's left to spend. */
  function paycheckBars(host, periods) {
    const total = (p) => SERIES.reduce((s, x) => s + Math.max(0, p[x.key]), 0);
    const max = Math.max(1, ...periods.map((p) => Math.max(p.income, total(p))));
    host.innerHTML = `<div class="pbars">${periods.map((p, i) => `<button class="pb-row" data-i="${i}">
        <span class="pb-date">${fdate(p.date)}${p === App.current ? '<small>now</small>' : ''}</span>
        <span class="pb-track"><span class="split-bar" style="width:${(total(p) / max * 100).toFixed(1)}%">${SERIES.filter((x) => p[x.key] > 0).map((x) => `<span style="width:${(p[x.key] / Math.max(1, total(p)) * 100).toFixed(2)}%;background:${x.color}" title="${x.label}: ${money(p[x.key])}"></span>`).join('')}</span></span>
        <span class="pb-free ${p.free < 0 ? 'neg' : ''}">${money(p.free, { round: true })}<small>to spend</small></span></button>`).join('')}</div>`;
    host.querySelectorAll('.pb-row').forEach((r) => { r.onclick = () => { App.openPeriods = new Set([periods[+r.dataset.i].date]); App.go('plan'); }; });
  }
  const legend = (series) => `<div class="legend">${series.map((s) => `<span><i class="swatch" style="background:${s.color}"></i>${s.label}</span>`).join('')}</div>`;

  function lineChart(host, series, labels, fmtX) {
    const W = Math.max(300, host.clientWidth || 640), H = 230, m = { t: 12, r: 10, b: 26, l: 56 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const n = Math.max(...series.map((s) => s.values.length));
    const maxV = Math.max(1, ...series.flatMap((s) => s.values));
    const raw = maxV / 4, pw = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / pw;
    const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pw;
    const top = Math.ceil(maxV / step) * step;
    const x = (i) => m.l + (n <= 1 ? 0 : (i / (n - 1)) * iw);
    const y = (v) => m.t + ih - (v / top) * ih;
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let v = 0; v <= top + 1e-9; v += step) svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--s-grid)"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${money(v, { round: true })}</text>`;
    const ticks = 5;
    for (let k = 0; k <= ticks; k++) { const i = Math.round((k / ticks) * (n - 1)); svg += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${fmtX(labels[i], i)}</text>`; }
    for (const s of series) svg += `<path d="${s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
    svg += `<line class="xh" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" stroke="var(--text-3)" stroke-dasharray="3 3" style="display:none"/>`;
    svg += series.map((s, k) => `<circle class="pt" data-k="${k}" r="5" fill="${s.color}" stroke="var(--surface)" stroke-width="2" style="display:none"/>`).join('');
    svg += `<rect class="hitarea" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent"/></svg>`;
    host.innerHTML = svg + '<div class="tip"></div>';
    const tip = $('.tip', host), area = $('.hitarea', host), xh = $('.xh', host);
    const move = (ev) => {
      const b = host.getBoundingClientRect();
      const sx = W / b.width;
      const cx = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - b.left) * sx;
      const i = Math.max(0, Math.min(n - 1, Math.round(((cx - m.l) / iw) * (n - 1))));
      xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.style.display = '';
      $$('.pt', host).forEach((c) => { const s = series[+c.dataset.k]; const v = s.values[Math.min(i, s.values.length - 1)]; c.setAttribute('cx', x(Math.min(i, s.values.length - 1))); c.setAttribute('cy', y(v)); c.style.display = ''; });
      tip.innerHTML = `<div class="strong">${fmtX(labels[i], i, true)}</div>${series.map((s) => `<div class="r"><span><i class="swatch" style="background:${s.color}"></i>${s.label}</span><b class="num">${money(s.values[Math.min(i, s.values.length - 1)], { round: true })}</b></div>`).join('')}`;
      tip.style.display = 'block';
      tip.style.left = `${Math.max(0, Math.min(b.width - 215, x(i) / sx + 12))}px`; tip.style.top = '0px';
    };
    area.addEventListener('mousemove', move);
    area.addEventListener('touchstart', move, { passive: true });
    area.addEventListener('touchmove', move, { passive: true });
    area.addEventListener('mouseleave', () => { tip.style.display = 'none'; xh.style.display = 'none'; $$('.pt', host).forEach((c) => { c.style.display = 'none'; }); });
  }

  function hbars(rows, color = 'var(--accent)') {
    const max = Math.max(1, ...rows.map((r) => r.value));
    return rows.map((r) => `<div class="hbar-row"><span class="row" style="gap:8px;min-width:0"><span>${r.emoji || ''}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.label)}</span></span>${U.bar(r.value / max, color)}<span class="num strong">${money(r.value, { round: true })}</span></div>`).join('');
  }

  function alertsHTML(list, max = 3) {
    return list.slice(0, max).map((w) => `<div class="alert ${w.level === 'critical' ? 'crit' : ''}">${icon('alert')}<div>${esc(w.text)}</div></div>`).join('');
  }

  // ======================= HOME =======================
  V.home = function (page) {
    const { data, plan } = App;
    if (!data.incomes.length && !data.paydayEntries.length) {
      page.innerHTML = `<div class="card">${emptyState('wallet', 'Set up your plan', 'About 2 minutes.', '<div class="row" style="justify-content:center"><button class="btn primary" id="startW">Start setup</button><button class="btn" id="sampleW">Try sample data</button></div>')}</div>`;
      $('#startW').onclick = App.onboarding;
      $('#sampleW').onclick = () => { App.data = App.sampleData(); App.commit(); };
      return;
    }
    const pk = App.pocket();
    const p = pk.period;
    const items = App.periodItems(p);
    const doneN = items.filter((i) => App.isDone(i.key)).length;
    const over = pk.remaining < 0;
    const nxt = pk.next;
    const when = (d) => (U.relDay(d, App.today) === fdate(d) ? fdate(d, { weekday: true }) : U.relDay(d, App.today));
    const payWhen = nxt ? when(nxt.date) : fdate(P.fromDay(P.toDay(p.endDate) + 1), { weekday: true });
    const periodSpend = data.transactions.filter((t) => t.date >= p.date && t.date <= p.endDate).sort((x, y) => y.date.localeCompare(x.date));
    const mo = App.monthOutlook();
    const monthName = new Date(App.today + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
    const nextItems = nxt ? App.periodItems(nxt) : [];
    const hs = App.health;
    const hColor = hs.score >= 70 ? 'var(--good)' : hs.score >= 50 ? 'var(--warning)' : 'var(--critical)';
    const budgets = Object.entries(data.budgets || {}).map(([c, lim]) => ({ c, lim, spent: mo.byCat[c] || 0 })).sort((x, y) => y.spent / y.lim - x.spent / x.lim);
    const todoList = [...items.filter((i) => !App.isDone(i.key)), ...items.filter((i) => App.isDone(i.key))];
    const alerts = App.alerts();
    const horizon = P.fromDay(P.toDay(App.today) + 30);
    const upcoming = [];
    const seenUp = new Set();
    for (const per of plan.periods) {
      if (per.isPay && per.date > App.today && per.date <= horizon) upcoming.push({ date: per.date, kind: 'pay', name: 'Payday', amount: per.income });
      for (const b of per.bills) { const k = `${b.expenseId}|${b.due}`; if (!b.setAside && b.payOn >= App.today && b.payOn <= horizon && !seenUp.has(k)) { seenUp.add(k); upcoming.push({ date: b.payOn, kind: 'bill', name: b.name, amount: b.partial ? b.total : b.amount, cat: b.category }); } }
    }
    upcoming.sort((x, y) => x.date.localeCompare(y.date));
    upcoming.splice(12);
    const proj = App.projectBalance();

    page.innerHTML = `
      ${data.sample ? `<div class="alert info">${icon('info')}<div style="flex:1">You’re looking at sample data.</div><button class="btn sm" id="ownPlan">Use my own</button></div>` : ''}
      ${alertsHTML(plan.warnings.filter((w) => w.level === 'critical'), 2)}
      <div class="grid g-main">
        <div class="stack">
          <section class="card hero2 ${over ? 'over' : ''}">
            <div class="row-between"><div class="label">${over ? 'Over budget' : 'Left until payday'}</div><span class="chip">${pk.daysLeft} day${pk.daysLeft === 1 ? '' : 's'} left</span></div>
            <div class="big num">${money(pk.remaining, { round: true })}</div>
            <div class="meta">${over ? 'Try to hold off on spending until payday' : `<b>${money(Math.max(0, pk.perDay), { round: true })} a day</b> is safe to spend · payday ${payWhen}`}</div>
            <div class="pace" id="pace"></div>
            <div class="pace-legend"><span><i class="ln"></i>Spent ${money(pk.spent, { round: true })} <button class="link-btn" id="spentBtn">see ›</button></span><span><i class="ln dash"></i>Steady pace</span><span>of ${money(p.free, { round: true })}</span></div>
            <div class="hero-actions"><button class="btn primary" id="logSpend">${icon('plus', 16)} Log spending</button></div>
          </section>
          ${alerts.length ? `<section class="card attn"><div class="card-head"><h2>${icon('bell', 20)} Needs attention</h2>${alerts.length > 3 ? `<button class="btn sm ghost" id="allAlerts">All ${alerts.length}</button>` : ''}</div>${alerts.slice(0, 3).map((x, i) => `<button class="item alert-item ${x.level}" data-al="${i}"><span class="avatar sm">${icon(x.icon, 17)}</span><div class="main-col small">${esc(x.text)}</div>${icon('right', 16)}</button>`).join('')}</section>` : ''}
          ${upcoming.length ? `<section class="upcoming"><div class="row-between" style="padding:0 4px 8px"><h2 style="font-size:16px">Upcoming</h2><a href="#/calendar" class="small">Calendar ›</a></div><div class="up-strip">${upcoming.map((e) => `<div class="up-card ${e.kind}"><div class="tiny faint">${esc(U.relDay(e.date, App.today) === fdate(e.date) ? fdate(e.date, { weekday: true }) : U.relDay(e.date, App.today))}</div><div class="up-emo">${e.kind === 'pay' ? '💵' : F.emojiFor(e.cat)}</div><div class="small strong ell">${esc(e.name)}</div><div class="num strong ${e.kind === 'pay' ? 'pos' : ''}">${e.kind === 'pay' ? '+' : ''}${money(e.amount, { round: true })}</div></div>`).join('')}</div></section>` : ''}

          <section class="card">
            <div class="card-head"><div><h2>${icon('check', 20)} To do now</h2><div class="sub">From ${p.isPay ? `your ${fdate(p.date)} paycheck` : 'your bank balance'}</div></div>
              <span class="chip ${doneN === items.length && items.length ? 'good' : 'accent'}">${doneN} of ${items.length} done</span></div>
            <div class="list" id="todo">${items.length ? todoList.map((i, n) => (n === 5 && !App.todoAll ? '<div class="todo-more" hidden>' : '') + itemRow(i)).join('') + (items.length > 5 && !App.todoAll ? '</div>' : '') : '<div class="empty small">Nothing to do 🎉</div>'}</div>
            ${items.length > 5 && !App.todoAll ? `<button class="btn sm ghost block" id="todoMore" style="margin-top:6px">Show ${items.length - 5} more ${icon('down', 16)}</button>` : ''}
          </section>

          ${nxt ? `<section class="card next-card">
            <div class="card-head"><div><h2>${icon('calendar', 20)} Next paycheck</h2><div class="sub">${fdate(nxt.date, { weekday: true })} · in ${U.daysBetween(App.today, nxt.date)} day${U.daysBetween(App.today, nxt.date) === 1 ? '' : 's'}</div></div><span class="num strong pos" style="font-size:18px">+${money(nxt.income, { round: true })}</span></div>
            ${[['bill', 'Bills to pay', 'var(--s-bills)'], ['goal', 'Move to goals', 'var(--s-savings)']].map(([k, l, c]) => { const li = nextItems.filter((i) => i.kind === k); return li.length ? `<details class="m-row"><summary><span><i class="swatch" style="background:${c}"></i>${l} · ${li.length}</span><span class="num strong">${money(li.reduce((a, i) => a + i.amount, 0), { round: true })}</span></summary><div class="list">${li.map((i) => itemRow(i, { noCheck: true })).join('')}</div></details>` : ''; }).join('') || '<div class="empty small">Nothing planned yet</div>'}
            <div class="free-row"><div><div class="strong">Left to spend</div><div class="small muted">about ${money(nxt.freePerDay, { round: true })} a day</div></div><div class="v ${nxt.free < 0 ? 'neg' : ''}">${money(nxt.free, { round: true })}</div></div>
          </section>` : ''}

          <section class="card" id="spentCard">
            <div class="card-head"><div><h2>${icon('wallet', 20)} Spent this paycheck</h2><div class="sub">${money(pk.spent)} · ${periodSpend.length} purchase${periodSpend.length === 1 ? '' : 's'}</div></div><button class="btn sm" id="logSpend2">${icon('plus', 16)} Log</button></div>
            ${periodSpend.length ? `<div class="list">${periodSpend.slice(0, 6).map(spendRow).join('')}</div>${periodSpend.length > 6 ? `<a href="#/spending" class="btn sm ghost block" style="margin-top:6px">See all ${periodSpend.length}</a>` : ''}` : '<div class="empty small">Nothing logged yet</div>'}
          </section>
        </div>

        <div class="stack">
          <section class="card month-card">
            <div class="card-head"><div><h2>${monthName}</h2><div class="sub">This month’s expenses</div></div></div>
            <div class="score-big num">${money(mo.total, { round: true })}</div>
            <div class="small muted" style="margin-bottom:10px">bills and goals${mo.income ? ` · income about ${money(mo.income, { round: true })}` : ''}</div>
            <div class="split-bar" style="height:12px;margin-bottom:12px">${mo.billsTotal ? `<span style="width:${(mo.billsTotal / Math.max(1, mo.total) * 100).toFixed(1)}%;background:var(--s-bills)"></span>` : ''}${mo.goalsTotal ? `<span style="flex:1;background:var(--s-savings)"></span>` : ''}</div>
            <details class="m-row"><summary><span><i class="swatch" style="background:var(--s-bills)"></i>Bills · ${mo.bills.length}</span><span class="num strong">${money(mo.billsTotal, { round: true })}</span></summary>
              <div class="list">${mo.bills.map((x) => `<div class="item"><span class="avatar sm">${F.emojiFor(x.category)}</span><div class="main-col"><div class="title">${esc(x.name)}</div><div class="meta">${x.date < App.today ? 'was due' : 'due'} ${fdate(x.date)}</div></div><div class="amt ${x.date < App.today ? 'faint' : ''}">${money(x.amount)}</div></div>`).join('')}</div></details>
            <details class="m-row"><summary><span><i class="swatch" style="background:var(--s-savings)"></i>Goals · ${mo.goals.length}</span><span class="num strong">${money(mo.goalsTotal, { round: true })}</span></summary>
              <div class="list">${mo.goals.map((x) => `<div class="item"><span class="avatar sm">${x.g ? kindEmoji(x.g) : '💳'}</span><div class="main-col"><div class="title">${esc(x.name)}</div></div><div class="amt">${money(x.amount, { round: true })}</div></div>`).join('')}</div></details>
            <div class="m-line"><span>Still due this month</span><span class="num">${money(mo.stillDue, { round: true })}</span></div>
            <div class="m-line"><span>Spent so far</span><span class="num">${money(mo.spent, { round: true })}</span></div>
            ${budgets.length ? `<div class="sub-head">Spending limits <button class="btn sm ghost" id="editBud" style="margin-left:auto">Edit</button></div>${budgets.slice(0, 4).map((x) => `<div class="bud"><div class="row-between small"><span>${F.emojiFor(x.c)} ${esc(x.c)}</span><span class="num ${x.spent > x.lim ? 'neg' : 'muted'}">${money(x.spent, { round: true })} / ${money(x.lim, { round: true })}</span></div>${U.bar(Math.min(1, x.spent / x.lim), x.spent > x.lim ? 'var(--critical)' : x.spent > x.lim * 0.8 ? 'var(--warning)' : 'var(--good)', 'thin')}</div>`).join('')}`
              : `<button class="btn sm ghost block" id="editBud" style="margin-top:8px">${icon('plus', 16)} Set spending limits</button>`}
          </section>

          <section class="card">
            <div class="card-head"><div><h2>${icon('trend', 20)} Projected bank balance</h2><div class="sub">next 60 days</div></div></div>
            ${proj ? `<div id="projChart"></div><div class="small ${proj.low.balance < 0 ? 'neg' : 'muted'}" style="margin-top:6px">Lowest: <b>${money(proj.low.balance, { round: true })}</b> on ${fdate(proj.low.date, { weekday: true })}</div>`
              : `<p class="small muted" style="margin:0 0 10px">Add your bank balance to see where it’s heading.</p><button class="btn sm" id="projBank">${icon('plus', 16)} Add bank balance</button>`}
          </section>

          <section class="card">
            <div class="card-head"><h2>Goals</h2><a href="#/goals" class="btn sm ghost">All ${icon('right', 16)}</a></div>
            ${data.goals.length ? data.goals.slice(0, 4).map((g) => { const t = g.mode === 'target' ? +g.amount : +g.goalTarget || 0; return `<div class="item click" data-goal="${g.id}"><span class="avatar sm">${kindEmoji(g)}</span><div class="main-col"><div class="row-between"><span class="title">${esc(g.name)}</span><span class="num small strong">${money(g.saved || 0, { round: true })}${t ? `<span class="faint"> / ${money(t, { round: true })}</span>` : ''}</span></div>${t ? U.bar((g.saved || 0) / t, g.kind === 'investing' ? 'var(--s-investing)' : 'var(--s-savings)', 'thin') : ''}</div></div>`; }).join('') : '<div class="empty small"><a href="#" id="addGoal">Add a goal</a></div>'}
          </section>

          <a class="card health-mini" href="#/insights">${U.ring(hs.score / 100, 56, 7, hColor, `<b>${hs.score}</b>`)}<div><div class="strong">Financial health: ${hs.grade}</div><div class="small muted">${esc((hs.parts.find((x) => x.tip) || { tip: 'Looking good!' }).tip)}</div></div>${icon('right', 18)}</a>
        </div>
      </div>`;
    wireChecks($('#todo'), items);
    const tm = $('#todoMore'); if (tm) tm.onclick = () => { App.todoAll = true; $('.todo-more').hidden = false; tm.remove(); };
    paceChart($('#pace'), p);
    if (proj) projChart($('#projChart'), proj.future.slice(0, 61));
    const pb2 = $('#projBank'); if (pb2) pb2.onclick = App.editBank;
    page.querySelectorAll('[data-al]').forEach((b) => { b.onclick = () => { const x = alerts[+b.dataset.al]; if (x.action === 'bank') App.editBank(); else if (x.go !== 'home') App.go(x.go); }; });
    const aa = $('#allAlerts'); if (aa) aa.onclick = App.showAlerts;
    wireSpend(page);
    $('#logSpend').onclick = () => App.editSpending();
    $('#logSpend2').onclick = () => App.editSpending();
    $('#spentBtn').onclick = () => $('#spentCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#editBud').onclick = App.editBudgets;
    const own = $('#ownPlan'); if (own) own.onclick = App.onboarding;
    const ag = $('#addGoal'); if (ag) ag.onclick = (e) => { e.preventDefault(); App.editGoal(); };
    page.querySelectorAll('[data-goal]').forEach((r) => { r.onclick = () => App.go('goals'); });
  };

  // ======================= PLAN =======================
  App.openPeriods = App.openPeriods || null;
  V.plan = function (page) {
    const { plan, data } = App;
    const allPays = plan.periods.filter((p) => p.isPay);
    const sortedInc = allPays.map((p) => p.income).sort((x, y) => x - y);
    const med = sortedInc.length ? sortedInc[Math.floor((sortedInc.length - 1) / 2)] : 0;
    const pays = allPays.filter((p) => Math.abs(p.income - med) <= med * 0.2);
    const hist = data.incomes.map((inc) => App.typical(inc)).filter((t) => t.fromHistory);
    const avg = (k) => pays.reduce((s, p) => s + p[k], 0) / Math.max(1, pays.length);
    const avgIncome = avg('income'), avgFree = avg('free'), avgDays = avg('days');
    const lines = [['billsTotal', 'Bills'], ['savingsTotal', 'Savings'], ['debtTotal', 'Extra debt payment'], ['investingTotal', 'Investing']].map(([k, l]) => ({ k, l, v: avg(k), color: SERIES.find((x) => x.key === k).color })).filter((x) => x.v > 0.5);
    const st = data.settings;
    const hasBank = st.bankBalance !== '' && st.bankBalance != null && st.bankDate;
    if (!App.openPeriods) App.openPeriods = new Set([App.current && App.current.date]);
    const past = plan.periods.filter((p) => p.endDate < App.today);
    const shown = plan.periods.filter((p) => App.showPast || p.endDate >= App.today);

    page.innerHTML = `
      ${alertsHTML(plan.warnings, 2)}
      <div class="grid g2">
        <section class="card">
          <div class="card-head"><h2>A typical paycheck</h2>${U.info('How the plan works', '<p>Each paycheck pays the bills that are due before your next payday.</p><p>Big bills you “save up” for, and flexible bills, can be paid partly from earlier paychecks.</p><p>Savings come from whichever paychecks keep your spending money about the same every time.</p>')}</div>
          <div class="receipt">
            <div class="r-line strong"><span>${icon('cash', 18)} Take-home pay</span><span class="num">${money(avgIncome, { round: true })}</span></div>
            ${lines.map((x) => `<div class="r-line"><span><i class="swatch" style="background:${x.color}"></i>${x.l}</span><span class="num muted">−${money(x.v, { round: true })}</span></div>`).join('')}
            <div class="r-total"><span>Left to spend</span><span class="num ${avgFree < 0 ? 'neg' : 'pos'}">${money(avgFree, { round: true })}</span></div>
            <div class="tiny faint" style="text-align:right">about ${money(avgFree / Math.max(1, avgDays), { round: true })} a day</div>
            <div class="tiny muted" style="margin-top:8px">${hist.length ? `${icon('check', 13)} Take-home is the average of your last ${hist.reduce((a, t) => a + t.used, 0)} logged paychecks (unusual ones ignored).` : 'Log a few paydays and this will use your real average take-home.'}</div>
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2>Starting point</h2><button class="btn sm" id="bankBtn">${icon('edit', 16)} Update</button></div>
          ${hasBank ? `<div class="score-big num">${money(st.bankBalance, { round: true })}</div><div class="small muted">in your bank on ${fdate(st.bankDate, { weekday: true })}</div>`
            : `<p class="small muted" style="margin:0">Add your bank balance so the plan starts from what you really have.</p>`}
        </section>
      </div>
      <section class="card" style="margin-top:16px"><div class="card-head"><h2>Where each paycheck goes</h2></div>${legend(SERIES.filter((x) => x.key !== 'debtTotal' || plan.totals.debt))}<div id="pbars"></div></section>
      <div class="section-title"><h2>Paycheck by paycheck</h2>${past.length ? `<button class="btn sm ghost" id="pastBtn">${App.showPast ? 'Hide' : 'Show'} past (${past.length})</button>` : ''}</div>
      <div class="stack" id="periods"></div>`;
    $('#bankBtn').onclick = App.editBank;
    paycheckBars($('#pbars'), plan.periods.filter((x) => x.endDate >= App.today));
    const pb = $('#pastBtn'); if (pb) pb.onclick = () => { App.showPast = !App.showPast; App.render(); };
    const host = $('#periods');
    let lastMonth = '';
    for (const p of shown) {
      const mk = p.date.slice(0, 7);
      if (mk !== lastMonth) {
        lastMonth = mk;
        const mo = App.monthOutlook(mk);
        host.appendChild(h(`<div class="month-head"><span>${new Date(mk + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</span><span class="small muted">expenses <b class="num">${money(mo.total, { round: true })}</b></span></div>`).firstElementChild);
      }
      const items = App.periodItems(p);
      const bills = items.filter((i) => i.kind === 'bill'), goals = items.filter((i) => i.kind === 'goal');
      const doneN = items.filter((i) => App.isDone(i.key)).length;
      const isCur = p === App.current, isPast = p.endDate < App.today;
      const open = App.openPeriods.has(p.date);
      const spent = App.spentBetween(p.date, p.endDate);
      const d = new Date(p.date + 'T00:00:00Z');
      const goalsTot = p.savingsTotal + p.investingTotal + p.debtTotal;
      const title = p.isPay ? `Paycheck ${money(p.income)}` : `In the bank ${money(p.income)}`;
      const el = h(`<article class="card period ${isCur ? 'current' : ''} ${open ? 'open' : ''}">
        <div class="period-head">
          <div class="period-date"><div class="m">${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</div><div class="d">${d.getUTCDate()}</div></div>
          <div style="flex:1;min-width:0">
            <div class="row" style="gap:8px;flex-wrap:wrap"><h3>${title}</h3>${isCur ? '<span class="chip accent">Now</span>' : isPast ? '<span class="chip">Past</span>' : ''}</div>
            <div class="meta small muted">${p.billsTotal ? `Bills ${money(p.billsTotal, { round: true })}` : 'No bills'}${goalsTot ? ` · Goals ${money(goalsTot, { round: true })}` : ''}${items.length ? ` · ${doneN}/${items.length} done` : ''}</div>
          </div>
          <div style="text-align:right"><div class="strong num ${p.free < 0 ? 'neg' : ''}">${money(p.free, { round: true })}</div><div class="tiny faint">to spend</div></div>
          <span class="chev">${icon('down')}</span>
        </div>
        <div class="period-body">
          ${bills.length ? `<div class="sub-head">Pay these bills</div><div class="list">${bills.map((i) => itemRow(i)).join('')}</div>` : ''}
          ${goals.length ? `<div class="sub-head">Move to goals</div><div class="list">${goals.map((i) => itemRow(i)).join('')}</div>` : ''}
          <div class="free-row"><div><div class="strong">Left to spend</div><div class="small muted">${isCur || isPast ? `${money(spent, { round: true })} spent · ${money(p.free - spent, { round: true })} left` : `about ${money(p.freePerDay, { round: true })} a day for ${p.days} days`}</div></div><div class="v ${p.free < 0 ? 'neg' : ''}">${money(p.free, { round: true })}</div></div>
        </div></article>`).firstElementChild;
      el.querySelector('.period-head').onclick = () => { el.classList.toggle('open'); if (el.classList.contains('open')) App.openPeriods.add(p.date); else App.openPeriods.delete(p.date); };
      wireChecks(el, items);
      host.appendChild(el);
    }
  };

  /** A page with a segmented switch on top. */
  function tabbed(page, key, tabs) {
    const cur = App[key] && tabs.some(([k]) => k === App[key]) ? App[key] : tabs[0][0];
    page.innerHTML = `<div class="seg tabs-top">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${k === cur ? 'on' : ''}">${t}</button>`).join('')}</div><div data-body></div>`;
    page.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { App[key] = b.dataset.tab; App.render(); }; });
    tabs.find(([k]) => k === cur)[2]($('[data-body]', page));
  }
  V.goals = (page) => tabbed(page, 'goalsTab', [['goals', '🎯 Goals', goalsPage], ['debts', '💳 Debts', debtsPage]]);
  V.money = (page) => tabbed(page, 'moneyTab', [['bills', '🧾 Bills', billsPage], ['income', '💵 Income', incomePage]]);

  // ======================= CALENDAR =======================
  V.calendar = function (page) {
    const { plan, data } = App;
    if (!App.calMonth) App.calMonth = App.today.slice(0, 7);
    if (!App.calSel) App.calSel = App.today;
    const ev = {};
    const add = (d, e) => { (ev[d] = ev[d] || []).push(e); };
    for (const p of plan.periods) {
      if (p.isPay) add(p.date, { kind: 'pay', name: 'Payday', amount: p.income });
      for (const g of p.goals) add(p.date, { kind: 'goal', name: g.name, amount: g.amount, emoji: kindEmoji(g) });
      const seen = new Set();
      for (const b of p.bills) {
        if (b.setAside) { add(p.date, { kind: 'goal', name: `Set aside: ${b.name}`, amount: b.amount, emoji: '📥' }); continue; }
        const k = `${b.expenseId}|${b.due}`; if (seen.has(k)) continue; seen.add(k);
        add(b.payOn, { kind: 'bill', name: b.name, amount: b.partial ? b.total : b.amount, emoji: F.emojiFor(b.category) });
      }
    }
    const spentByDay = {};
    for (const t of data.transactions) spentByDay[t.date] = (spentByDay[t.date] || 0) + +t.amount;
    const [yy, mm] = App.calMonth.split('-').map(Number);
    const first = new Date(Date.UTC(yy, mm - 1, 1));
    const startDay = P.toDay(App.calMonth + '-01') - first.getUTCDay();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = P.fromDay(startDay + i);
      if (i >= 35 && d.slice(0, 7) !== App.calMonth) break;
      const list = ev[d] || [];
      cells.push(`<button class="cal-day ${d.slice(0, 7) !== App.calMonth ? 'other' : ''} ${d === App.today ? 'today' : ''} ${d === App.calSel ? 'sel' : ''}" data-d="${d}">
        <span class="n">${+d.slice(8)}</span>
        ${list.slice(0, 3).map((e) => `<span class="cal-ev ${e.kind}">${e.kind === 'pay' ? '+' + money(e.amount, { round: true }) : esc(e.name)}</span>`).join('')}${list.length > 3 ? `<span class="tiny faint">+${list.length - 3} more</span>` : ''}
        <span class="cal-dots">${list.slice(0, 4).map((e) => `<i class="dot" style="background:${e.kind === 'pay' ? 'var(--good)' : e.kind === 'bill' ? 'var(--s-bills)' : 'var(--s-savings)'}"></i>`).join('')}</span></button>`);
    }
    const sel = ev[App.calSel] || [];
    const selSpent = spentByDay[App.calSel] || 0;
    page.innerHTML = `<div class="grid g-main">
      <section class="card">
        <div class="card-head"><button class="icon-btn" id="prevM" aria-label="Previous month">${icon('left')}</button><h2>${first.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2><button class="icon-btn" id="nextM" aria-label="Next month">${icon('right')}</button></div>
        <div class="cal">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<div class="cal-dow">${d}</div>`).join('')}${cells.join('')}</div>
        <div class="legend" style="margin-top:12px"><span><i class="dot" style="background:var(--good)"></i>Payday</span><span><i class="dot" style="background:var(--s-bills)"></i>Bill</span><span><i class="dot" style="background:var(--s-savings)"></i>Savings</span></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${fdate(App.calSel, { weekday: true, year: true })}</h2><button class="btn sm" id="todayBtn">Today</button></div>
        ${sel.length ? `<div class="list">${sel.map((e) => `<div class="item"><span class="avatar sm ${e.kind === 'pay' ? 'good' : ''}">${e.kind === 'pay' ? icon('cash', 18) : e.emoji}</span><div class="main-col"><div class="title">${esc(e.name)}</div></div><div class="amt ${e.kind === 'pay' ? 'pos' : ''}">${e.kind === 'pay' ? '+' : ''}${money(e.amount)}</div></div>`).join('')}</div>` : '<div class="empty small">Nothing planned</div>'}
        ${selSpent ? `<div class="free-row"><span>Spent this day</span><b class="num">${money(selSpent)}</b></div>` : ''}
        <button class="btn block" style="margin-top:14px" id="calExport">${icon('download', 18)} Add to my calendar</button>
      </section></div>`;
    const shift = (k) => { const d = new Date(Date.UTC(yy, mm - 1 + k, 1)); App.calMonth = d.toISOString().slice(0, 7); App.render(); };
    $('#prevM').onclick = () => shift(-1);
    $('#nextM').onclick = () => shift(1);
    $('#todayBtn').onclick = () => { App.calMonth = App.today.slice(0, 7); App.calSel = App.today; App.render(); };
    $('#calExport').onclick = App.exportICS;
    page.querySelectorAll('[data-d]').forEach((b) => { b.onclick = () => { App.calSel = b.dataset.d; if (b.dataset.d.slice(0, 7) !== App.calMonth) App.calMonth = b.dataset.d.slice(0, 7); App.render(); }; });
  };

  // ======================= SPENDING =======================
  V.spending = function (page) {
    const { data } = App;
    const pk = App.pocket();
    const range = App.spendRange || 'period';
    const today = App.today;
    let a, b, label;
    if (range === 'period' && pk) { a = pk.period.date; b = pk.period.endDate; label = `${fdate(a)} – ${fdate(b)}`; }
    else if (range === 'month') { a = today.slice(0, 8) + '01'; b = today.slice(0, 8) + '31'; label = new Date().toLocaleDateString('en-US', { month: 'long' }); }
    else if (range === '30') { a = P.fromDay(P.toDay(today) - 29); b = today; label = 'Last 30 days'; }
    else { a = '0000'; b = '9999'; label = 'All time'; }
    const q = (App.spendQ || '').toLowerCase(), qc = App.spendCat || '';
    const list = data.transactions.filter((t) => t.date >= a && t.date <= b && (!qc || t.category === qc) && (!q || `${t.note} ${t.category} ${t.amount}`.toLowerCase().includes(q))).sort((x, y) => y.date.localeCompare(x.date));
    const cats = [...new Set(data.transactions.map((t) => t.category))].sort();
    const total = list.filter((t) => !t.exclude).reduce((s, t) => s + +t.amount, 0);
    const byCat = {};
    for (const t of list) if (!t.exclude) byCat[t.category || 'Other'] = (byCat[t.category || 'Other'] || 0) + +t.amount;
    const groups = {};
    for (const t of list) (groups[t.date] = groups[t.date] || []).push(t);

    page.innerHTML = `
      <div class="row-between" style="margin-bottom:14px;flex-wrap:wrap">
        <div class="seg" id="rng">${[['period', 'This paycheck'], ['month', 'This month'], ['30', '30 days'], ['all', 'All']].map(([k, t]) => `<button data-r="${k}" class="${range === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="row"><button class="btn" id="imp">${icon('upload', 18)} CSV</button><button class="btn primary" id="add">${icon('plus', 18)} Log</button></div>
      </div>
      <div class="grid g-main">
        <div class="stack">
          ${range === 'period' && pk ? `<section class="card"><div class="row-between"><div><div class="muted small">Spent</div><div class="score-big num">${money(pk.spent, { round: true })} <span class="faint" style="font-size:16px;font-weight:600">of ${money(pk.period.free, { round: true })}</span></div></div>
              <div style="text-align:right"><div class="muted small">Left</div><div class="strong num ${pk.remaining < 0 ? 'neg' : 'pos'}" style="font-size:20px">${money(pk.remaining, { round: true })}</div><div class="tiny faint">${money(Math.max(0, pk.perDay), { round: true })}/day</div></div></div>
              <div style="margin-top:12px">${U.bar(Math.min(1, pk.pct), pk.remaining < 0 ? 'var(--critical)' : 'var(--accent)')}</div></section>` : `<section class="card"><div class="muted small">Spent · ${esc(label)}</div><div class="score-big num">${money(total, { round: true })}</div><div class="tiny faint">${list.length} purchase${list.length === 1 ? '' : 's'}</div></section>`}
          <section class="card"><div class="card-head"><h2>Purchases</h2><span class="sub">${esc(label)}</span></div>
            <div class="search-row"><div class="affix search">${icon('search', 18)}<input id="sq" placeholder="Search purchases" value="${esc(App.spendQ || '')}" autocomplete="off"></div>
              <select id="sc"><option value="">All categories</option>${cats.map((c) => `<option ${c === qc ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
            ${list.length ? Object.entries(groups).map(([d, ts]) => `<div class="tl-day">${U.relDay(d, today) === fdate(d) ? fdate(d, { weekday: true }) : U.relDay(d, today)} · ${money(ts.reduce((s, t) => s + +t.amount, 0))}</div>
              <div class="list">${ts.map(spendRow).join('')}</div>`).join('')
              : emptyState('wallet', 'No purchases yet', '', '<button class="btn primary" id="add2">Log spending</button>')}
          </section>
        </div>
        <div class="stack">
        <section class="card"><div class="card-head"><h2>By category</h2><span class="sub">${money(total, { round: true })}</span></div>
          ${Object.keys(byCat).length ? hbars(Object.entries(byCat).sort((x, y) => y[1] - x[1]).map(([c, v]) => ({ label: c, value: v, emoji: F.emojiFor(c) }))) : '<div class="empty small">—</div>'}
        </section>
        <section class="card"><div class="card-head"><div><h2>Monthly limits</h2><div class="sub">${new Date(today + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })}</div></div><button class="btn sm" id="bud">${icon('edit', 16)} Edit</button></div>
          ${Object.keys(data.budgets).length ? Object.entries(data.budgets).map(([c, lim]) => { const sp = App.monthOutlook().byCat[c] || 0; return `<div class="bud"><div class="row-between small"><span>${F.emojiFor(c)} ${esc(c)}</span><span class="num ${sp > lim ? 'neg' : 'muted'}">${money(sp, { round: true })} / ${money(lim, { round: true })}${sp <= lim ? ` · ${money(lim - sp, { round: true })} left` : ' · over'}</span></div>${U.bar(Math.min(1, sp / lim), sp > lim ? 'var(--critical)' : sp > lim * 0.8 ? 'var(--warning)' : 'var(--good)', 'thin')}</div>`; }).join('') : '<p class="small muted" style="margin:0">Set a monthly limit for dining, shopping and more.</p>'}
        </section>
        <button class="btn block" id="expCsv">${icon('download', 18)} Export purchases (CSV)</button>
        </div>
      </div>`;
    $('#bud').onclick = App.editBudgets;
    $('#expCsv').onclick = App.exportSpendingCSV;
    page.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { App.spendRange = b.dataset.r; App.render(); }; });
    let sqT; $('#sq').oninput = (e) => { clearTimeout(sqT); sqT = setTimeout(() => { App.spendQ = e.target.value; App.render(); const i = $('#sq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); };
    $('#sc').onchange = (e) => { App.spendCat = e.target.value; App.render(); };
    $('#add').onclick = () => App.editSpending();
    const a2 = $('#add2'); if (a2) a2.onclick = () => App.editSpending();
    $('#imp').onclick = App.importCSV;
    wireSpend(page);
  };

  // ======================= GOALS =======================
  const goalsPage = function (page) {
    const { data, plan } = App;
    const mo = months();
    const planned = (g) => {
      let tot = 0;
      for (const p of plan.periods) for (const x of p.goals) if (x.id === g.id) tot += x.amount;
      return tot / mo;
    };
    const invested = data.goals.filter((g) => g.kind === 'investing').reduce((s, g) => s + +g.saved, 0);
    const monthlyInv = plan.totals.investing / mo;
    const perMonth = (plan.totals.savings + plan.totals.investing) / mo;
    const rate = +data.settings.expectedReturn || 7;
    page.innerHTML = `
      ${data.goals.length ? `<div class="alert info">${icon('piggy')}<div style="flex:1">You’re putting <b>${money(perMonth, { round: true })} a month</b> toward your goals.</div></div>` : ''}
      <div class="section-title"><h2>Your goals</h2><button class="btn primary" id="newGoal">${icon('plus', 18)} New goal</button></div>
      <div class="grid g-auto" id="goalGrid">${data.goals.length ? '' : `<div class="card">${emptyState('target', 'No goals yet', 'An emergency fund, a trip, investing…', '<button class="btn primary" id="newGoal2">Create a goal</button>')}</div>`}</div>
      ${data.goals.some((g) => g.kind === 'investing') ? `<details class="card growth" style="margin-top:16px"><summary>${icon('trend', 18)} What could my investing grow to?</summary>
        <div class="row" style="gap:10px;margin:12px 0;flex-wrap:wrap"><span class="small muted">${money(monthlyInv, { round: true })} a month, growing</span>
        <div class="affix suffix" style="width:100px"><input id="ret" type="number" step="0.5" min="0" max="20" value="${rate}"><span>%</span></div><span class="small muted">a year</span>
        ${U.info('Investing growth', '<p>Returns aren’t guaranteed. Long-run stock averages are about 6–8% a year. Estimate only, not advice.</p>')}</div>
        <div id="growth"></div></details>` : ''}`;
    const grid = $('#goalGrid');
    for (const g of data.goals) {
      const target = g.mode === 'target' ? +g.amount : +g.goalTarget || 0;
      const pm = planned(g);
      const saved = +g.saved || 0;
      const left = Math.max(0, target - saved);
      const how = g.mode === 'percent' ? `${g.amount}% of each paycheck` : g.mode === 'perPaycheck' ? `${money(g.amount)} every paycheck` : `${money(g.mode === 'monthly' ? g.amount : pm, { round: true })} a month`;
      let when = '';
      if (target && left <= 0) when = '🎉 Goal reached!';
      else if (g.mode === 'target') when = `to reach it by ${fdate(g.targetDate, { year: true })}`;
      else if (target && pm > 0) { const d = new Date(); d.setMonth(d.getMonth() + Math.ceil(left / pm)); when = `done around ${d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`; }
      const color = g.kind === 'investing' ? 'var(--s-investing)' : 'var(--s-savings)';
      const el = h(`<section class="card goal-card">
        <div class="goal-top"><span class="avatar">${kindEmoji(g)}</span><div style="flex:1;min-width:0"><h3>${esc(g.name)}</h3><div class="small muted">${g.kind === 'investing' ? 'Investing' : 'Savings'}</div></div><button class="icon-btn" data-edit aria-label="Edit">${icon('edit', 18)}</button></div>
        <div class="goal-amounts"><span class="v">${money(saved, { round: true })}</span>${target ? `<span class="muted small">of ${money(target, { round: true })}</span>` : '<span class="muted small">saved</span>'}</div>
        ${target ? U.bar(saved / target, color) : ''}
        <p class="small" style="margin:0">${left <= 0 && target ? when : `Saving <b>${how}</b>${when ? ` · ${when}` : ''}`}</p>
        <button class="btn sm" data-bal>${icon('edit', 15)} Update amount saved</button></section>`).firstElementChild;
      el.querySelector('[data-edit]').onclick = () => App.editGoal(g);
      el.querySelector('[data-bal]').onclick = () => App.adjustGoal(g);
      grid.appendChild(el);
    }
    const drawGrowth = () => {
      const r = +$('#ret').value || 0;
      const rows = [5, 10, 20, 30].map((y) => F.projectInvestments(invested, monthlyInv, r, y));
      const max = Math.max(1, ...rows.map((x) => x.value));
      $('#growth').innerHTML = `${legend([{ label: 'You put in', color: 'var(--s-bills)' }, { label: 'Growth', color: 'var(--s-savings)' }])}
        ${rows.map((x) => `<div class="hbar-row"><span class="strong">${x.years} years</span><div class="split-bar" style="height:14px;width:${(x.value / max * 100).toFixed(1)}%"><span style="width:${(x.contributed / x.value * 100).toFixed(1)}%;background:var(--s-bills)"></span><span style="flex:1;background:var(--s-savings)"></span></div><span class="num strong">${money(x.value, { round: true })}</span></div>`).join('')}`;
    };
    if ($('#ret')) { drawGrowth(); $('#ret').oninput = () => { data.settings.expectedReturn = +$('#ret').value || 0; App.save(); drawGrowth(); }; }
    $('#newGoal').onclick = () => App.editGoal();
    const n2 = $('#newGoal2'); if (n2) n2.onclick = () => App.editGoal();
  };

  // ======================= DEBTS =======================
  const debtsPage = function (page) {
    const { data } = App;
    const debts = data.debts.filter((d) => +d.balance > 0);
    if (!data.debts.length) {
      page.innerHTML = `<div class="card">${emptyState('card', 'No debts', 'Add a card or loan to get a payoff date.', '<button class="btn primary" id="addDebt">Add a debt</button>')}</div>`;
      $('#addDebt').onclick = () => App.editDebt();
      return;
    }
    const st = data.settings;
    const extra = +st.debtExtra || 0;
    const strat = st.debtStrategy || 'avalanche';
    const mine = F.simulateDebts(debts, extra, strat, App.today);
    const minOnly = F.simulateDebts(debts, 0, 'minimum', App.today);
    const other = F.simulateDebts(debts, extra, strat === 'avalanche' ? 'snowball' : 'avalanche', App.today);
    const total = debts.reduce((s, d) => s + +d.balance, 0);
    const mins = debts.reduce((s, d) => s + +d.minPayment, 0);
    const ym = (s) => s ? new Date(s + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
    const dur = (m) => { if (m === Infinity) return 'never'; const y = Math.floor(m / 12), r = m % 12; const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`; return [y ? pl(y, 'year') : '', r || !y ? pl(r, 'month') : ''].filter(Boolean).join(' '); };
    const savedInt = minOnly.stalled ? null : minOnly.totalInterest - mine.totalInterest;
    page.innerHTML = `
      <div class="stats">
        ${stat('Total debt', money(total, { round: true }), `${debts.length} debt${debts.length > 1 ? 's' : ''}`)}
        ${stat('Minimums', money(mins, { round: true }) + '/mo', '')}
        ${stat('Debt-free', mine.stalled ? 'Never' : ym(mine.debtFree), mine.stalled ? 'raise payments' : `in ${dur(mine.months)}`)}
        ${stat('Interest', mine.stalled ? '—' : money(mine.totalInterest, { round: true }), '')}
      </div>
      <div class="grid g2" style="margin-top:16px">
        <section class="card"><h2 style="margin-bottom:12px">Payoff plan</h2>
          <div data-f></div>
          ${extra > 0 && savedInt != null ? `<div class="alert good" style="margin-top:14px">${icon('trend')}<div><b>${dur(minOnly.months - mine.months)} sooner</b> · <b>${money(savedInt, { round: true })}</b> less interest</div></div>`
            : ''}
          ${!other.stalled && !mine.stalled && extra > 0 && Math.round(other.totalInterest) !== Math.round(mine.totalInterest) ? `<p class="small muted">${strat === 'avalanche' ? 'Snowball' : 'Avalanche'}: ${other.totalInterest > mine.totalInterest ? money(other.totalInterest - mine.totalInterest, { round: true }) + ' more' : money(mine.totalInterest - other.totalInterest, { round: true }) + ' less'} interest</p>` : ''}
        </section>
        <section class="card"><div class="card-head"><h2>Balance</h2></div>
          ${legend([{ label: 'Your plan', color: 'var(--s-bills)' }, { label: 'Minimums only', color: 'var(--s-savings)' }])}
          <div class="chart" id="dchart"></div></section>
      </div>
      <div class="section-title"><h2>Debts</h2><button class="btn primary" id="addDebt">${icon('plus', 18)} Add debt</button></div>
      <div class="grid g-auto" id="dgrid"></div>`;
    U.form($('[data-f]', page), [
      { k: 'debtStrategy', label: 'Pay first', type: 'cards', options: [['avalanche', 'Highest interest', 'Saves most'], ['snowball', 'Smallest balance', 'Quick wins']] },
      { k: 'debtExtra', label: 'Extra per month', type: 'money', help: 'On top of minimums. Added to your pay plan automatically.' },
    ], { debtStrategy: strat, debtExtra: extra || '' }, {
      onChange: (v) => {
        if (v.debtStrategy === st.debtStrategy && (+v.debtExtra || 0) === (+st.debtExtra || 0)) return;
        st.debtStrategy = v.debtStrategy; st.debtExtra = +v.debtExtra || 0;
        clearTimeout(App._dt); App._dt = setTimeout(() => App.commit(), v.debtStrategy !== strat ? 0 : 700);
      },
    });
    const n = Math.max(mine.series.length, Math.min(minOnly.series.length, mine.series.length * 3));
    const pad = (s) => { const a = s.slice(0, n); while (a.length < n) a.push(0); return a; };
    lineChart($('#dchart'), [{ label: 'Your plan', color: 'var(--s-bills)', values: pad(mine.series) }, { label: 'Minimums only', color: 'var(--s-savings)', values: pad(minOnly.series) }],
      Array.from({ length: n }, (_, i) => i), (m, i, long) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i); return long ? d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : `${d.toLocaleDateString('en-US', { month: 'short' })} ’${String(d.getFullYear()).slice(2)}`; });
    const grid = $('#dgrid');
    const order = [...data.debts].sort((a, b) => { const ia = mine.perDebt.find((x) => x.id === a.id), ib = mine.perDebt.find((x) => x.id === b.id); return (ia?.payoffMonth ?? 0) - (ib?.payoffMonth ?? 0); });
    for (const d of order) {
      const info = mine.perDebt.find((x) => x.id === d.id);
      const start = Math.max(+d.startBalance || 0, +d.balance);
      const paid = start > 0 ? 1 - (+d.balance / start) : 1;
      const el = h(`<section class="card goal-card"><div class="goal-top"><span class="avatar">💳</span><div style="flex:1;min-width:0"><h3>${esc(d.name)}</h3><div class="small muted">${+d.apr || 0}% · ${money(d.minPayment)}/mo</div></div><button class="icon-btn" data-edit aria-label="Edit">${icon('edit', 18)}</button></div>
        <div class="goal-amounts"><span class="v">${money(d.balance, { round: true })}</span><span class="small muted">${Math.round(paid * 100)}% paid</span></div>
        ${U.bar(paid, 'var(--s-debt)')}
        <div class="row-between small"><span class="muted">${+d.balance > 0 ? `Done ${info && info.payoff ? ym(info.payoff) : '—'}` : ''}</span>${+d.balance <= 0 ? '<span class="chip good">🎉 Paid off</span>' : info && mine.order[0] === d.name && extra > 0 ? '<span class="chip accent">Focus</span>' : ''}</div></section>`).firstElementChild;
      el.querySelector('[data-edit]').onclick = () => App.editDebt(d);
      grid.appendChild(el);
    }
    $('#addDebt').onclick = () => App.editDebt();
  };

  // ======================= INCOME =======================
  const incomePage = function (page) {
    const { data } = App;
    const monthly = data.incomes.reduce((s, i) => s + +i.amount * P.monthlyFactor(i), 0);
    page.innerHTML = `
      <div class="stats">${stat('Per month', money(monthly, { round: true }), '')}${stat('Per year', money(monthly * 12, { round: true }), '')}${stat('Next payday', App.pocket()?.next ? fdate(App.pocket().next.date, { weekday: true }) : '—', App.pocket()?.next ? U.relDay(App.pocket().next.date, App.today) : '')}</div>
      <div class="section-title"><h2>Income</h2><button class="btn primary" id="addInc">${icon('plus', 18)} Add income</button></div>
      <div class="grid g-auto" id="incs"></div>
      <div class="section-title"><h2>Actual paydays ${U.info('Actual paydays', '<p>Got paid more or less than usual (overtime, a bonus)? Log the real amount and the plan adjusts.</p>')}</h2><button class="btn" id="logPay">${icon('plus', 18)} Log</button></div>
      <section class="card">
        <div class="list" id="log"></div></section>`;
    const host = $('#incs');
    if (!data.incomes.length) host.innerHTML = `<div class="card">${emptyState('cash', 'No income yet', '', '')}</div>`;
    for (const i of data.incomes) {
      const nx = P.nextDates(i, App.today, 3, i.weekend);
      const el = h(`<section class="card click goal-card" style="cursor:pointer"><div class="goal-top"><span class="avatar good">${icon('cash')}</span><div style="flex:1"><h3>${esc(i.name)}</h3><div class="small muted">${App.describeSchedule(i)}</div></div><span class="strong num" style="font-size:20px">${money(App.typical(i).amount)}</span></div>
        ${App.typical(i).fromHistory ? `<div class="small muted">${icon('check', 13)} Average of your last ${App.typical(i).used} paychecks${App.typical(i).used < App.typical(i).count ? ` (${App.typical(i).count - App.typical(i).used} unusual one${App.typical(i).count - App.typical(i).used > 1 ? 's' : ''} ignored)` : ''} · set amount ${money(i.amount)}</div>` : ''}
        <div class="row" style="flex-wrap:wrap;gap:6px">${nx.map((d) => `<span class="chip">${fdate(d, { weekday: true })}</span>`).join('')}</div></section>`).firstElementChild;
      el.onclick = () => App.editIncome(i);
      host.appendChild(el);
    }
    const log = $('#log');
    const entries = [...data.paydayEntries].sort((a, b) => b.date.localeCompare(a.date));
    log.innerHTML = entries.length ? entries.map((e) => `<div class="item click" data-e="${e.id}"><span class="avatar sm good">${icon('check', 16)}</span><div class="main-col"><div class="title">${esc(data.incomes.find((i) => i.id === e.incomeId)?.name || 'One-off income')}</div><div class="meta">${fdate(e.date, { weekday: true, year: true })}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="amt pos">+${money(e.amount)}</div></div>`).join('') : '<div class="empty small">None yet</div>';
    log.querySelectorAll('[data-e]').forEach((r) => { r.onclick = () => App.editPayday(data.paydayEntries.find((x) => x.id === r.dataset.e)); });
    $('#addInc').onclick = () => App.editIncome();
    $('#logPay').onclick = () => App.editPayday();
  };

  // ======================= BILLS =======================
  const billsPage = function (page) {
    const { data } = App;
    const monthlyOf = (e) => +e.amount * P.monthlyFactor(e);
    const monthly = data.expenses.reduce((s, e) => s + monthlyOf(e), 0);
    const debtMin = data.debts.filter((d) => +d.balance > 0).reduce((s, d) => s + +d.minPayment, 0);
    const byCat = {};
    for (const e of data.expenses) byCat[e.category || 'Other'] = (byCat[e.category || 'Other'] || 0) + monthlyOf(e);
    if (debtMin) byCat.Debt = (byCat.Debt || 0) + debtMin;
    const subs = data.expenses.filter((e) => e.category === 'Subscriptions');
    const groups = {};
    for (const e of data.expenses) (groups[e.category || 'Other'] = groups[e.category || 'Other'] || []).push(e);
    const flexN = data.expenses.filter((e) => e.flexMode && e.flexMode !== 'exact').length;
    page.innerHTML = `
      ${(() => { const mo = App.monthOutlook(); const done = mo.bills.filter((x) => x.date < App.today), next = mo.bills.filter((x) => x.date >= App.today);
        return mo.bills.length ? `<section class="card" style="margin-bottom:16px"><div class="card-head"><div><h2>${icon('repeat', 20)} This month</h2><div class="sub">${money(mo.billsTotal, { round: true })} in bills · ${money(mo.stillDue, { round: true })} still to pay</div></div></div>
          ${U.bar(done.reduce((a, x) => a + x.amount, 0) / Math.max(1, mo.billsTotal), 'var(--s-bills)')}
          <div class="grid g2" style="margin-top:12px;gap:12px"><div><div class="sub-head">Coming up · ${next.length}</div><div class="list">${next.map((x) => `<div class="item"><span class="avatar sm">${F.emojiFor(x.category)}</span><div class="main-col"><div class="title">${esc(x.name)}</div><div class="meta">${U.relDay(x.date, App.today)}</div></div><div class="amt">${money(x.amount)}</div></div>`).join('') || '<div class="empty small">All paid 🎉</div>'}</div></div>
          <div><div class="sub-head">Already due · ${done.length}</div><div class="list">${done.map((x) => `<div class="item done-ish"><span class="avatar sm good">${icon('check', 15)}</span><div class="main-col"><div class="title">${esc(x.name)}</div><div class="meta">${fdate(x.date)}</div></div><div class="amt faint">${money(x.amount)}</div></div>`).join('') || '<div class="empty small">None yet</div>'}</div></div></div></section>` : ''; })()}
      <div class="stats">
        ${stat('Per month', money(monthly + debtMin, { round: true }), debtMin ? `incl. debt` : '', 'var(--s-bills)')}
        ${stat('Per year', money((monthly + debtMin) * 12, { round: true }), '')}
        ${stat('Flexible', `${flexN} of ${data.expenses.length}`, '')}
        ${subs.length ? stat('Subscriptions', money(subs.reduce((s, e) => s + monthlyOf(e), 0) * 12, { round: true }) + '/yr', '') : ''}
      </div>
      ${flexN === 0 && data.expenses.length > 2 ? `<div class="alert info" style="margin-top:16px">${icon('bulb')}<div>Tip: mark bills flexible to even out paychecks.</div></div>` : ''}
      <div class="grid g-main" style="margin-top:16px">
        <section class="card"><div class="card-head"><h2>Bills</h2><button class="btn primary sm" id="addBill">${icon('plus', 16)} Add</button></div>
          ${data.expenses.length ? Object.entries(groups).sort((a, b) => (byCat[b[0]] || 0) - (byCat[a[0]] || 0)).map(([c, list]) => `<div class="tl-day">${F.emojiFor(c)} ${esc(c)}</div><div class="list">${list.map((e) => `<div class="item click" data-b="${e.id}"><div class="main-col"><div class="title">${esc(e.name)}</div><div class="meta">${App.describeSchedule(e)}${e.flexMode && e.flexMode !== 'exact' ? ' · <span class="chip accent">flexible</span>' : ''}${e.split ? ' <span class="chip good">saved up</span>' : ''}</div></div><div class="amt">${money(e.amount)}${P.monthlyFactor(e) && P.monthlyFactor(e) !== 1 ? `<small>≈ ${money(monthlyOf(e), { round: true })}/mo</small>` : ''}</div></div>`).join('')}</div>`).join('')
            : emptyState('receipt', 'No bills yet', '', '')}
          ${debtMin ? `<p class="small muted" style="margin-top:12px">Debt payments: see <a href="#/debts">Debts</a></p>` : ''}
        </section>
        <section class="card"><div class="card-head"><h2>By category</h2></div>
          ${Object.keys(byCat).length ? hbars(Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ label: c, value: v, emoji: F.emojiFor(c) })), 'var(--s-bills)') : '<div class="empty small">Nothing yet.</div>'}
        </section>
      </div>`;
    $('#addBill').onclick = () => App.editBill();
    page.querySelectorAll('[data-b]').forEach((r) => { r.onclick = () => App.editBill(data.expenses.find((e) => e.id === r.dataset.b)); });
  };

  function netWorthCard() {
    const d = App.data, st = d.settings;
    const bank = st.bankBalance !== '' && st.bankBalance != null ? +st.bankBalance : null;
    const sav = d.goals.filter((g) => g.kind !== 'investing').reduce((s, g) => s + +g.saved, 0);
    const inv = d.goals.filter((g) => g.kind === 'investing').reduce((s, g) => s + +g.saved, 0);
    const debt = d.debts.reduce((s, x) => s + Math.max(0, +x.balance), 0);
    const nw = (bank || 0) + sav + inv - debt;
    const row = (l, v, neg) => `<div class="m-line"><span>${l}</span><span class="num ${neg ? 'neg' : ''}">${neg ? '−' : ''}${money(v, { round: true })}</span></div>`;
    return `<section class="card"><div class="card-head"><h2>Net worth ${U.info('Net worth', '<p>What you own minus what you owe: bank balance + savings + investments − debts.</p><p>Add other accounts as goals to include them.</p>')}</h2></div>
      <div class="score-big num ${nw < 0 ? 'neg' : ''}">${money(nw, { round: true })}</div>
      ${bank != null ? row('Bank', bank) : `<div class="m-line"><span>Bank</span><a href="#" id="nwBank">Add balance</a></div>`}${row('Savings', sav)}${row('Investments', inv)}${debt ? row('Debts', debt, true) : ''}</section>`;
  }

  // ======================= INSIGHTS & TOOLS =======================
  V.insights = function (page, opts) {
    const { plan, data } = App;
    const hs = App.health;
    const hColor = hs.score >= 70 ? 'var(--good)' : hs.score >= 50 ? 'var(--warning)' : 'var(--critical)';
    // month-over-month spending
    const t = App.today;
    const thisM = t.slice(0, 7);
    const lastD = new Date(t + 'T00:00:00Z'); lastD.setUTCDate(1); lastD.setUTCMonth(lastD.getUTCMonth() - 1);
    const lastM = lastD.toISOString().slice(0, 7);
    const sumM = (m) => { const o = {}; for (const x of data.transactions) if (x.date.startsWith(m)) o[x.category] = (o[x.category] || 0) + +x.amount; return o; };
    const a = sumM(thisM), b = sumM(lastM);
    const cats = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort((x, y) => (a[y] || 0) - (a[x] || 0));
    // month in review + income vs spending
    const mAdd = (m, k) => { const d = new Date(m + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + k); return d.toISOString().slice(0, 7); };
    const mName = (m, long) => new Date(m + '-01T00:00:00Z').toLocaleDateString('en-US', { month: long ? 'long' : 'short', timeZone: 'UTC' });
    const monthFacts = (m) => {
      const o = App.monthOutlook(m);
      const logged = data.paydayEntries.filter((e) => e.date.startsWith(m)).reduce((s2, e) => s2 + +e.amount, 0);
      const spent = data.transactions.filter((x) => !x.exclude && x.date.startsWith(m)).reduce((s2, x) => s2 + +x.amount, 0);
      const income = logged || o.income;
      return { m, income, bills: o.billsTotal, goals: o.goalsTotal, spent, out: o.billsTotal + spent, kept: income - o.billsTotal - spent };
    };
    const rev = monthFacts(lastM), prevRev = monthFacts(mAdd(lastM, -1));
    const topCat = Object.entries(b).sort((x, y) => y[1] - x[1])[0];
    const six = Array.from({ length: 6 }, (_, i) => monthFacts(mAdd(thisM, i - 5)));
    const sixMax = Math.max(1, ...six.flatMap((x) => [x.income, x.out]));
    const proj = App.projectBalance();
    page.innerHTML = `
      <div class="grid g2" style="margin-bottom:16px">
        <section class="card"><div class="card-head"><div><h2>${mName(lastM, true)} in review</h2><div class="sub">last month</div></div></div>
          <div class="stats mini">${stat('Came in', money(rev.income, { round: true }), '')}${stat('Bills', money(rev.bills, { round: true }), '')}${stat('Spent', money(rev.spent, { round: true }), prevRev.spent ? `${rev.spent > prevRev.spent ? '▲' : '▼'} ${money(Math.abs(rev.spent - prevRev.spent), { round: true })} vs ${mName(prevRev.m)}` : '')}${stat('Left over', money(rev.kept, { round: true }), '')}</div>
          ${topCat ? `<p class="small muted" style="margin:10px 0 0">Biggest spending category: <b>${F.emojiFor(topCat[0])} ${esc(topCat[0])}</b> (${money(topCat[1], { round: true })})</p>` : ''}</section>
        <section class="card"><div class="card-head"><h2>Money in vs out</h2><div class="legend"><span><i class="swatch" style="background:var(--good)"></i>In</span><span><i class="swatch" style="background:var(--s-bills)"></i>Bills + spending</span></div></div>
          ${six.map((x) => `<div class="io-row"><span class="small strong">${mName(x.m)}</span><div class="io-bars"><span style="width:${(x.income / sixMax * 100).toFixed(1)}%;background:var(--good)"></span><span style="width:${(x.out / sixMax * 100).toFixed(1)}%;background:var(--s-bills)"></span></div><span class="small num ${x.income - x.out < 0 ? 'neg' : 'pos'}">${x.income - x.out >= 0 ? '+' : ''}${money(x.income - x.out, { round: true })}</span></div>`).join('')}</section>
      </div>
      ${proj ? `<section class="card" style="margin-bottom:16px"><div class="card-head"><div><h2>Projected bank balance</h2><div class="sub">until ${fdate(proj.future[proj.future.length - 1].date, { year: true })}</div></div><span class="small ${proj.low.balance < 0 ? 'neg' : 'muted'}">Lowest ${money(proj.low.balance, { round: true })} · ${fdate(proj.low.date)}</span></div><div id="projFull"></div></section>` : ''}
      <div class="grid g2">
        <section class="card"><div class="card-head"><h2>Health ${U.info('Health score', '<p>A 0–100 score from five rules of thumb: saving rate, bills vs. pay, emergency fund, debt and how even your paychecks are.</p><p>A simple guide, not professional advice.</p>')}</h2><span class="chip ${hs.score >= 70 ? 'good' : hs.score >= 50 ? 'warn' : 'crit'}">${hs.grade}</span></div>
          <div class="row" style="gap:20px;align-items:flex-start;flex-wrap:wrap">${U.ring(hs.score / 100, 120, 12, hColor, `<div><div class="score-big">${hs.score}</div><div class="tiny faint">/ 100</div></div>`)}
            <div style="flex:1;min-width:220px">${hs.parts.map((x) => `<div style="margin-bottom:10px"><div class="row-between small"><b>${x.label}</b><span class="num faint">${x.score}/${x.max}</span></div>${U.bar(x.score / x.max, x.score / x.max >= 0.7 ? 'var(--good)' : x.score / x.max >= 0.4 ? 'var(--warning)' : 'var(--critical)', 'thin')}<div class="tiny muted" style="margin-top:2px">${esc(x.detail)}</div></div>`).join('')}</div></div>
          ${hs.parts.filter((x) => x.tip).length ? `<div class="sub-head">${icon('bulb', 15)} Next steps</div>${hs.parts.filter((x) => x.tip).slice(0, 2).map((x) => `<p class="small">• ${esc(x.tip)}</p>`).join('')}` : ''}</section>
        <section class="card" id="affordCard"><div class="card-head"><h2>Can I afford it?</h2><span class="avatar sm accent">${icon('calc', 18)}</span></div>
          <div data-f></div><div id="affordOut" style="margin-top:14px"></div></section>
      </div>
      <div class="grid g2" style="margin-top:16px">
        ${netWorthCard()}
        <section class="card"><div class="card-head"><h2>Highlights</h2></div><div class="list">${plan.insights.slice(0, 4).map((i) => `<div class="item"><span class="avatar sm accent">${icon(i.key === 'opt' ? 'trend' : i.key === 'weekly' ? 'wallet' : i.key === 'rate' ? 'piggy' : 'info', 18)}</span><div class="main-col small">${esc(i.text)}</div></div>`).join('')}</div></section>
        <section class="card"><div class="card-head"><h2>Spending vs last month</h2></div>
          ${cats.length ? `<div class="list">${cats.slice(0, 8).map((c) => { const d = (a[c] || 0) - (b[c] || 0); return `<div class="item"><span class="avatar sm">${F.emojiFor(c)}</span><div class="main-col"><div class="title">${esc(c)}</div></div><div class="amt">${money(a[c] || 0, { round: true })}<small class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${money(Math.abs(d), { round: true })}</small></div></div>`; }).join('')}</div>` : '<div class="empty small">No spending logged</div>'}
        </section>
      </div>
      <div class="grid g3" style="margin-top:16px">
        <button class="btn block" id="ics">${icon('calendar', 18)} Add to calendar</button>
        <button class="btn block" id="csv">${icon('upload', 18)} Import bank CSV</button>
        <button class="btn block" id="bak">${icon('download', 18)} Backup</button>
      </div>`;
    if (proj) projChart($('#projFull'), proj.future);
    $('#ics').onclick = App.exportICS;
    $('#csv').onclick = App.importCSV;
    const nb = $('#nwBank'); if (nb) nb.onclick = (e) => { e.preventDefault(); App.editBank(); };
    $('#bak').onclick = App.exportBackup;
    const nextMonth = P.fromDay(P.addMonths(P.toDay(App.today), 1));
    const f = U.form($('#affordCard [data-f]'), [
      { k: 'amount', label: 'Price', type: 'money', half: true, required: true, autofocus: !!opts.afford },
      { k: 'date', label: 'When', type: 'date', half: true, required: true },
      { k: 'flex', label: 'Can wait', type: 'segmented', numeric: true, options: [[0, 'No'], [14, '2 weeks'], [30, 'A month']] },
    ], { amount: '', date: nextMonth, flex: 0 });
    const out = $('#affordOut');
    const run = () => {
      const v = f.values();
      if (!(v.amount > 0) || !v.date) { out.innerHTML = ''; return; }
      if (v.date < App.today || v.date > plan.end) { out.innerHTML = `<p class="small muted">Pick a date before ${fdate(plan.end, { year: true })}</p>`; return; }
      const r = F.affordability({ data, P, amount: v.amount, date: v.date, flexDays: v.flex, today: App.today });
      const drop = r.tightestBefore - r.tightestAfter;
      if (r.ok) {
        out.innerHTML = `<div class="alert good">${icon('check')}<div><b>Yes.</b>${drop > 0 ? ` Tightest week −${money(drop, { round: true })}` : ''}</div></div>
          <div class="sub-head">Set aside</div><div class="list">${r.pieces.map((x) => `<div class="item"><span class="avatar sm">${icon('cash', 16)}</span><div class="main-col"><div class="title">${fdate(x.from, { weekday: true })} paycheck</div></div><div class="amt">${money(x.amount)}</div></div>`).join('')}</div>`;
      } else {
        out.innerHTML = `<div class="alert crit">${icon('alert')}<div><b>Not yet.</b> ${r.short.length ? `Short on ${r.short.map((p) => fdate(p.date)).join(', ')}.` : ''} Try a later date or lower price.</div></div>`;
      }
    };
    $('#affordCard [data-f]').addEventListener('input', run);
    $('#affordCard [data-f]').addEventListener('click', () => setTimeout(run, 0));
    run();
    if (opts.afford) setTimeout(() => $('#affordCard').scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  // ======================= ASSISTANT =======================
  const chat = [];
  let aiStatus = null, asking = false;
  async function checkAI() {
    try { const r = await fetch(`api/ai/status?url=${encodeURIComponent(App.data.settings.ollamaUrl)}`); aiStatus = await r.json(); }
    catch { aiStatus = { ok: false, error: 'The app server isn’t running.' }; }
    if (App.route === 'assistant') App.render();
  }
  const SUGGESTIONS = ['Explain my plan', 'Where can I cut back?', 'Can I afford $500 next month?', 'Pay off debt faster?'];
  V.assistant = function (page) {
    if (App.STANDALONE) {
      if (window.PhoneAI) window.PhoneAI.render(page, { plan: App.plan, data: App.data, esc, md, cur: App.data.settings.currency, isActive: () => App.route === 'assistant' });
      else page.innerHTML = '<div class="card">On-device AI is not available in this build.</div>';
      return;
    }
    if (!aiStatus) checkAI();
    const model = App.data.settings.ollamaModel;
    let status;
    if (!aiStatus) status = '<span class="muted">Looking for your local AI…</span>';
    else if (!aiStatus.ok) status = `<div class="alert">${icon('info')}<div><b>AI not set up</b><ol class="small" style="margin:8px 0 0;padding-left:18px"><li>Install <b>Ollama</b> (ollama.com)</li><li>Run <code>ollama pull ${esc(model)}</code></li><li>Check again</li></ol></div></div>`;
    else if (!aiStatus.models.some((m) => m === model || m.split(':')[0] === model)) status = `<div class="alert">${icon('info')}<div>Run <code>ollama pull ${esc(model)}</code>, or pick: ${aiStatus.models.map((m) => `<button class="btn sm" data-model="${esc(m)}">${esc(m)}</button>`).join(' ') || 'none'}</div></div>`;
    else status = `<div class="row small"><i class="status-dot" style="background:var(--good)"></i><b>${esc(model)}</b> · private</div>`;
    const ready = aiStatus && aiStatus.ok;
    page.innerHTML = `<div class="grid g-main">
      <section class="card">
        <div class="chat" id="chatLog">${chat.length ? chat.map((m) => `<div class="msg ${m.role}">${m.role === 'user' ? esc(m.content) : md(m.content)}</div>`).join('') : `<div class="empty"><div class="avatar accent">${icon('sparkles', 26)}</div><h3>Ask about your money</h3></div>`}</div>
        <form class="chat-input" id="chatForm"><input id="chatQ" placeholder="Ask a question…" autocomplete="off"><button class="btn primary" type="submit" aria-label="Send">${icon('send', 18)}</button></form>
        <div class="chips">${SUGGESTIONS.map((q) => `<button class="btn sm" data-q="${esc(q)}">${esc(q)}</button>`).join('')}${chat.length ? `<button class="btn sm ghost danger" id="clearChat">Clear</button>` : ''}</div>
      </section>
      <div class="stack">
        <section class="card"><div class="card-head"><h2>AI</h2><button class="btn sm" id="recheck">Check again</button></div>${status}</section>
        <details class="card"><summary>What the AI sees</summary><pre class="ctx">${esc(App.aiContext())}</pre></details>
      </div></div>`;
    $('#recheck').onclick = () => { aiStatus = null; App.render(); };
    page.querySelectorAll('[data-model]').forEach((b) => { b.onclick = () => { App.data.settings.ollamaModel = b.dataset.model; App.save(); App.render(); }; });
    page.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => ask(b.dataset.q); });
    const cc = $('#clearChat'); if (cc) cc.onclick = () => { chat.length = 0; App.render(); };
    $('#chatForm').onsubmit = (e) => { e.preventDefault(); const q = $('#chatQ').value.trim(); if (q) ask(q); };
    const log = $('#chatLog'); log.scrollTop = log.scrollHeight;
    if (!ready && aiStatus) $('#chatQ').placeholder = 'Set up the AI first';
  };
  async function ask(q) {
    if (asking) return;
    asking = true;
    const history = chat.filter((m) => m.role !== 'error').map(({ role, content }) => ({ role, content }));
    chat.push({ role: 'user', content: q }, { role: 'assistant', content: 'Thinking…' });
    App.render();
    try {
      const r = await fetch('api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, history, context: App.aiContext(), model: App.data.settings.ollamaModel, url: App.data.settings.ollamaUrl }) });
      const j = await r.json();
      chat.pop();
      chat.push(j.error ? { role: 'error', content: j.error } : { role: 'assistant', content: j.answer || '(empty answer)' });
    } catch {
      chat.pop();
      chat.push({ role: 'error', content: 'Could not reach the app server. Start it with start.bat / start.sh.' });
    }
    asking = false;
    if (App.route === 'assistant') App.render();
  }

  // ======================= SETTINGS =======================
  V.settings = function (page) {
    const { data } = App;
    const s = data.settings;
    page.innerHTML = `<div class="grid g2">
      <section class="card"><h2 style="margin-bottom:14px">General</h2><div id="sGeneral"></div></section>
      <section class="card"><h2 style="margin-bottom:14px">Planning</h2>
        <div class="toggle-row" style="margin-bottom:14px"><span><span class="flabel strong">Bank balance</span><span class="help">${s.bankBalance !== '' && s.bankDate ? `${money(s.bankBalance)} on ${fdate(s.bankDate)}` : 'Not set'}</span></span><button class="btn sm" id="bankS">Update</button></div>
        <div id="sPlan"></div></section>
      ${App.STANDALONE ? '' : `<section class="card"><h2 style="margin-bottom:14px">AI (Ollama)</h2><div id="sAI"></div></section>
      <section class="card" id="phoneCard"><h2>iPhone</h2><p class="muted small">…</p></section>`}
      ${App.STANDALONE ? `<section class="card" id="autoLog"><h2 style="margin-bottom:6px">${icon('card', 18)} Auto-log Apple Pay</h2>
        <p class="small muted" style="margin-bottom:10px">Every Apple Pay tap is logged for you. ${App.data.transactions.some((t) => t.auto) ? `<b>${App.data.transactions.filter((t) => t.auto).length} logged so far.</b>` : ''}</p>
        <button class="btn" id="autoHow">${icon('info', 18)} How to set it up</button></section>` : ''}
      <section class="card"><h2 style="margin-bottom:8px">Your data</h2>
        <p class="small muted">${App.STANDALONE ? 'Stored only on this device. Back up now and then.' : 'Stored on this computer.'}</p>
        <div class="stack" style="gap:8px">
          <button class="btn" id="exp">${icon('download', 18)} Back up</button>
          <button class="btn" id="imp">${icon('upload', 18)} Restore</button>
          <button class="btn" id="ics">${icon('calendar', 18)} Add to calendar</button>
          <button class="btn" id="wiz">${icon('sparkles', 18)} Run setup again</button>
          <button class="btn danger" id="reset">${icon('trash', 18)} Delete all data</button>
        </div></section>
      <section class="card"><h2 style="margin-bottom:8px">About</h2><p class="small muted">Private: no accounts, no tracking. Not financial advice.</p></section>
    </div>`;
    const auto = (host, fields) => U.form(host, fields, s, {
      onChange: (v) => {
        const changed = fields.some((f) => String(v[f.k]) !== String(s[f.k]));
        if (!changed) return;
        Object.assign(s, v);
        App.applyTheme();
        clearTimeout(App._st);
        App._st = setTimeout(() => { App.save(); App.recompute(); U.toast('Settings saved'); }, 500);
      },
    });
    auto($('#sGeneral'), [
      { k: 'name', label: 'Name (optional)', type: 'text' },
      { k: 'theme', label: 'Appearance', type: 'segmented', options: [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']] },
      { k: 'currency', label: 'Currency', type: 'text', half: true },
      { k: 'roundTo', label: 'Rounding', type: 'select', half: true, options: [[1, 'Whole dollars'], [5, 'Nearest 5'], [10, 'Nearest 10'], [0.01, 'Cents']] },
    ]);
    auto($('#sPlan'), [
      { k: 'horizonMonths', label: 'Months ahead', type: 'segmented', numeric: true, options: [[2, '2'], [3, '3'], [6, '6'], [12, '12']] },
      { k: 'startDate', label: 'Start date', type: 'date', help: 'Leave empty to start at your last payday (recommended).' },
      { k: 'allowSetAside', label: 'Any bill can use the paycheck before', type: 'toggle', help: 'Gives the planner more room to even out your paychecks.' },
    ]);
    if (!App.STANDALONE) {
      auto($('#sAI'), [
        { k: 'ollamaModel', label: 'Model', type: 'text', help: 'llama3.2 is fast. qwen2.5:7b or llama3.1:8b are smarter.' },
        { k: 'ollamaUrl', label: 'Ollama address', type: 'text' },
      ]);
      fetch('api/info').then((r) => r.json()).then((info) => {
        const c = $('#phoneCard'); if (!c) return;
        if (info.url) c.innerHTML = `<h2>iPhone</h2><ol class="small"><li>Same Wi-Fi as this computer</li><li>Safari: <b>${esc(info.url)}</b></li><li>Code: <b style="letter-spacing:.15em">${esc(info.code)}</b></li><li>Share → <i>Add to Home Screen</i></li></ol>`;
        else if (info.lan) c.innerHTML = '<h2>iPhone</h2><p class="small muted">Connected. Tip: Share → <i>Add to Home Screen</i>.</p>';
        else c.innerHTML = `<h2>iPhone</h2><p class="small muted">Start with <b>start-phone</b> to use it on your phone over Wi-Fi.</p>`;
      }).catch(() => {});
    }
    $('#bankS').onclick = App.editBank;
    if ($('#autoHow')) $('#autoHow').onclick = App.autoLogHelp;
    $('#exp').onclick = App.exportBackup;
    $('#imp').onclick = App.importBackup;
    $('#ics').onclick = App.exportICS;
    $('#wiz').onclick = App.onboarding;
    $('#reset').onclick = async () => {
      if (!(await U.confirmBox('Delete all your data? This can’t be undone.', { okText: 'Delete everything' }))) return;
      App.data = App.normalize({ settings: { theme: s.theme, currency: s.currency } });
      App.commit();
      App.onboarding();
    };
  };
})();
