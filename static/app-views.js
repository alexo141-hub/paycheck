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
      meta = b.setAside ? `Set aside now · pay ${fdate(b.payOn)}` : `Pay ${U.relDay(b.payOn, App.today)}`;
      if (b.partial) meta += ` · part of ${money(b.total)}`;
      if (b.flexible) meta += ' · <span class="chip">flexible</span>';
    } else {
      const g = it.g;
      emoji = kindEmoji(g);
      meta = g.kind === 'debt' ? 'Extra payment toward debt' : g.kind === 'investing' ? 'Move to investing' : 'Move to savings';
    }
    return `<div class="item ${done ? 'done' : ''}" data-key="${esc(it.key)}">
      ${opts.noCheck ? '' : `<button class="check ${done ? 'on' : ''}" data-check="${esc(it.key)}" aria-label="${done ? 'Mark as not done' : 'Mark as done'}">${icon('check', 15)}</button>`}
      <span class="avatar sm">${emoji}</span>
      <div class="main-col"><div class="title">${esc(it.name)}</div><div class="meta">${meta}</div></div>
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
      page.innerHTML = `<div class="card">${emptyState('wallet', 'Let’s set up your plan', 'Tell the app how you get paid, your bills and your goals. It takes about 2 minutes.', '<div class="row" style="justify-content:center"><button class="btn primary" id="startW">Start setup</button><button class="btn" id="sampleW">Try sample data</button></div>')}</div>`;
      $('#startW').onclick = App.onboarding;
      $('#sampleW').onclick = () => { App.data = App.sampleData(); App.commit(); };
      return;
    }
    const pk = App.pocket();
    const p = pk.period;
    const items = App.periodItems(p);
    const doneN = items.filter((i) => App.isDone(i.key)).length;
    const over = pk.remaining < 0;
    const nextTxt = pk.next ? `until payday ${U.relDay(pk.next.date, App.today) === fdate(pk.next.date) ? 'on ' + fdate(pk.next.date, { weekday: true }) : U.relDay(pk.next.date, App.today)}` : `until ${fdate(p.endDate)}`;

    // coming up: next 14 days
    const horizon = P.fromDay(P.toDay(App.today) + 14);
    const ev = [];
    for (const per of plan.periods) {
      if (per.isPay && per.date > App.today && per.date <= horizon) ev.push({ date: per.date, kind: 'pay', name: 'Payday', amount: per.income });
      const seen = new Set();
      for (const b of per.bills) {
        const k = `${b.expenseId}|${b.due}`;
        if (b.payOn > App.today && b.payOn <= horizon && !seen.has(k) && !b.setAside) { seen.add(k); ev.push({ date: b.payOn, kind: 'bill', name: b.name, amount: b.partial ? b.total : b.amount, cat: b.category }); }
      }
    }
    const evMap = {};
    const evSeen = new Set();
    for (const e of ev.sort((a, b) => a.date.localeCompare(b.date))) { const k = e.kind + e.name + e.date; if (evSeen.has(k)) continue; evSeen.add(k); (evMap[e.date] = evMap[e.date] || []).push(e); }

    const hs = App.health;
    const hColor = hs.score >= 70 ? 'var(--good)' : hs.score >= 50 ? 'var(--warning)' : 'var(--critical)';
    const tip = hs.parts.find((x) => x.tip);
    const goals = data.goals.slice(0, 4);

    page.innerHTML = `
      ${data.sample ? `<div class="alert info">${icon('info')}<div style="flex:1">You’re exploring <b>sample data</b>. When you’re ready, start your own plan.</div><button class="btn sm" id="ownPlan">Set up mine</button></div>` : ''}
      ${alertsHTML(plan.warnings.filter((w) => w.level === 'critical'), 2)}
      <div class="grid g-main">
        <div class="stack">
          <section class="hero ${over ? 'over' : ''}">
            <div class="label">${icon(over ? 'alert' : 'wallet', 16)} ${over ? 'Over budget this pay period' : 'Safe to spend today'}</div>
            <div class="big">${over ? money(pk.remaining, { round: true }) : money(Math.max(0, pk.perDay), { round: true })}${over ? '' : '<small> /day</small>'}</div>
            <div class="meta">${over ? `Try to hold off on spending ${nextTxt}.` : `<b>${money(pk.remaining, { round: true })}</b> left ${nextTxt} · ${pk.daysLeft} day${pk.daysLeft > 1 ? 's' : ''}`}</div>
            ${U.bar(Math.min(1, pk.pct))}
            <div class="bar-legend"><span>Spent ${money(pk.spent, { round: true })}</span><span>of ${money(p.free, { round: true })} spending money</span></div>
            <div class="hero-actions"><button class="btn white" id="logSpend">${icon('plus', 16)} Log spending</button><button class="btn" id="seePlan">This paycheck’s plan</button></div>
          </section>
          <section class="card">
            <div class="card-head"><div><h2>To do this pay period</h2><div class="sub">${fdate(p.date)} – ${fdate(p.endDate)} · tick items off as you go</div></div>
              <span class="chip ${doneN === items.length && items.length ? 'good' : 'accent'}">${doneN} of ${items.length} done</span></div>
            <div class="list" id="todo">${items.length ? [...items.filter((i) => !App.isDone(i.key)), ...items.filter((i) => App.isDone(i.key))].map((i) => itemRow(i)).join('') : '<div class="empty small">Nothing to pay or move this pay period. 🎉</div>'}</div>
          </section>
          <section class="card">
            <div class="card-head"><div><h2>Where each paycheck goes</h2><div class="sub">Optimized so your spending money stays steady</div></div><a href="#/plan" class="btn sm ghost">Details ${icon('right', 16)}</a></div>
            ${legend(SERIES.filter((s) => s.key !== 'debtTotal' || plan.totals.debt))}
            <div class="chart" id="chart"></div>
          </section>
        </div>
        <div class="stack">
          <section class="card">
            <div class="card-head"><h2>Coming up</h2><span class="sub">next 2 weeks</span></div>
            ${Object.keys(evMap).length ? Object.entries(evMap).map(([d, list]) => `<div class="tl-day">${U.relDay(d, App.today) === fdate(d) ? fdate(d, { weekday: true }) : U.relDay(d, App.today) + ' · ' + fdate(d, { weekday: true })}</div>
              ${list.map((e) => `<div class="item"><span class="avatar sm ${e.kind === 'pay' ? 'good' : ''}">${e.kind === 'pay' ? icon('cash', 18) : F.emojiFor(e.cat)}</span><div class="main-col"><div class="title">${esc(e.name)}</div></div><div class="amt ${e.kind === 'pay' ? 'pos' : ''}">${e.kind === 'pay' ? '+' : ''}${money(e.amount)}</div></div>`).join('')}`).join('') : '<div class="empty small">Nothing due in the next two weeks.</div>'}
          </section>
          <section class="card">
            <div class="card-head"><h2>Financial health</h2><a href="#/insights" class="btn sm ghost">Details ${icon('right', 16)}</a></div>
            <div class="row" style="gap:16px">${U.ring(hs.score / 100, 92, 10, hColor, `<div><div class="score-big" style="font-size:26px">${hs.score}</div><div class="tiny faint">of 100</div></div>`)}
              <div><span class="chip ${hs.score >= 70 ? 'good' : hs.score >= 50 ? 'warn' : 'crit'}">${hs.grade}</span>${tip ? `<p class="small muted" style="margin-top:8px">${icon('bulb', 15)} ${esc(tip.tip)}</p>` : '<p class="small muted" style="margin-top:8px">Everything looks solid. Keep it up!</p>'}</div></div>
          </section>
          <section class="card">
            <div class="card-head"><h2>Goals</h2><a href="#/goals" class="btn sm ghost">All ${icon('right', 16)}</a></div>
            ${goals.length ? goals.map((g) => { const t = g.mode === 'target' ? +g.amount : +g.goalTarget || 0; return `<div class="item click" data-goal="${g.id}"><span class="avatar sm">${kindEmoji(g)}</span><div class="main-col"><div class="row-between"><span class="title">${esc(g.name)}</span><span class="num small strong">${money(g.saved || 0, { round: true })}${t ? `<span class="faint"> / ${money(t, { round: true })}</span>` : ''}</span></div>${t ? U.bar((g.saved || 0) / t, g.kind === 'investing' ? 'var(--s-investing)' : 'var(--s-savings)', 'thin') : ''}</div></div>`; }).join('') : `<div class="empty small">No goals yet. <a href="#" id="addGoal">Add one</a></div>`}
          </section>
        </div>
      </div>`;
    wireChecks($('#todo'), items);
    paycheckChart($('#chart'), plan.periods);
    $('#logSpend').onclick = () => App.editSpending();
    $('#seePlan').onclick = () => App.go('plan');
    const own = $('#ownPlan'); if (own) own.onclick = App.onboarding;
    const ag = $('#addGoal'); if (ag) ag.onclick = (e) => { e.preventDefault(); App.editGoal(); };
    page.querySelectorAll('[data-goal]').forEach((r) => { r.onclick = () => App.go('goals'); });
  };

  // ======================= PLAN =======================
  App.openPeriods = App.openPeriods || null;
  V.plan = function (page) {
    const { plan } = App;
    if (!App.openPeriods) App.openPeriods = new Set([App.current && App.current.date, plan.periods[plan.periods.indexOf(App.current) + 1]?.date]);
    const t = plan.totals;
    const wk = plan.periods.reduce((s, p) => s + p.days, 0) / 7;
    page.innerHTML = `
      <div class="stats">
        ${stat('Income', money(t.income, { round: true }), `${plan.periods.filter((p) => p.isPay).length} paychecks · ${fdate(plan.start)} – ${fdate(plan.end)}`)}
        ${stat('Bills', money(t.bills, { round: true }), `${Math.round(t.bills / Math.max(1, plan.payIncome) * 100)}% of pay`, 'var(--s-bills)')}
        ${stat('Savings', money(t.savings, { round: true }), `${Math.round(t.savings / Math.max(1, plan.payIncome) * 100)}% of pay`, 'var(--s-savings)')}
        ${t.debt ? stat('Debt payoff', money(t.debt, { round: true }), 'extra payments', 'var(--s-debt)') : ''}
        ${stat('Investing', money(t.investing, { round: true }), `${Math.round(t.investing / Math.max(1, plan.payIncome) * 100)}% of pay`, 'var(--s-investing)')}
        ${stat('Spending money', money(t.free, { round: true }), `≈ ${money(t.free / Math.max(1, wk), { round: true })} per week`, 'var(--s-free)')}
      </div>
      <div style="margin-top:16px">${alertsHTML(plan.warnings, 5)}</div>
      <div class="alert info">${icon('bulb')}<div><b>How this plan works:</b> bills are paid from the paycheck before they’re due (or saved up for when you allow it), and savings are taken from whichever paychecks keep your spending money most even. ${plan.insights.filter((i) => ['opt', 'moved'].includes(i.key)).map((i) => esc(i.text)).join(' ')}</div></div>
      <div class="stack" id="periods"></div>`;
    const host = $('#periods');
    for (const p of plan.periods) {
      const items = App.periodItems(p);
      const doneN = items.filter((i) => App.isDone(i.key)).length;
      const isCur = p === App.current;
      const isPast = p.endDate < App.today;
      const open = App.openPeriods.has(p.date);
      const spent = App.spentBetween(p.date, p.endDate);
      const d = new Date(p.date + 'T00:00:00Z');
      const tot = Math.max(1, SERIES.reduce((s, x) => s + Math.max(0, p[x.key]), 0));
      const el = h(`<article class="card period ${isCur ? 'current' : ''} ${open ? 'open' : ''}">
        <div class="period-head">
          <div class="period-date"><div class="m">${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</div><div class="d">${d.getUTCDate()}</div></div>
          <div style="flex:1;min-width:0">
            <div class="row" style="gap:8px;flex-wrap:wrap"><h3>${p.isPay ? 'Payday' : 'Current balance'} · ${money(p.income)}</h3>${isCur ? '<span class="chip accent">Now</span>' : isPast ? '<span class="chip">Past</span>' : `<span class="chip">${U.relDay(p.date, App.today)}</span>`}</div>
            <div class="meta small muted">${fdate(p.date)} – ${fdate(p.endDate)} · ${p.days} days${items.length ? ` · ${doneN}/${items.length} done` : ''}</div>
          </div>
          <div style="text-align:right"><div class="strong num ${p.free < 0 ? 'neg' : ''}">${money(p.free, { round: true })}</div><div class="tiny faint">to spend · ${money(p.freePerWeek, { round: true })}/wk</div></div>
          <span class="chev">${icon('down')}</span>
        </div>
        <div class="period-body">
          <div class="split-bar" style="margin-top:14px" title="How this paycheck is split">${SERIES.filter((s) => p[s.key] > 0).map((s) => `<span style="width:${(p[s.key] / tot * 100).toFixed(2)}%;background:${s.color}" title="${s.label}: ${money(p[s.key])}"></span>`).join('')}</div>
          <div class="legend" style="margin-top:8px">${SERIES.filter((s) => p[s.key] > 0).map((s) => `<span><i class="swatch" style="background:${s.color}"></i>${s.label} ${money(p[s.key], { round: true })}</span>`).join('')}</div>
          <div class="small muted">From: ${p.sources.map((s) => `${esc(s.name)} ${money(s.amount)}${s.actual && s.name !== 'Current balance' ? ' ✓' : ''}`).join(' + ')}</div>
          ${p.bills.length ? `<div class="sub-head"><i class="swatch" style="background:var(--s-bills)"></i>Bills · ${money(p.billsTotal)}</div><div class="list">${items.filter((i) => i.kind === 'bill').map((i) => itemRow(i)).join('')}</div>` : ''}
          ${p.goals.length ? `<div class="sub-head"><i class="swatch" style="background:var(--s-savings)"></i>Move to goals · ${money(p.savingsTotal + p.investingTotal + p.debtTotal)}</div><div class="list">${items.filter((i) => i.kind === 'goal').map((i) => itemRow(i)).join('')}</div>` : ''}
          <div class="free-row"><div><div class="strong">Spending money</div><div class="small muted">${isCur || isPast ? `Spent ${money(spent, { round: true })} · ${money(p.free - spent, { round: true })} left` : `${money(p.freePerWeek, { round: true })} per week · ${money(p.freePerDay, { round: true })} per day`}</div></div><div class="v ${p.free < 0 ? 'neg' : ''}">${money(p.free, { round: true })}</div></div>
        </div></article>`).firstElementChild;
      el.querySelector('.period-head').onclick = () => { el.classList.toggle('open'); if (el.classList.contains('open')) App.openPeriods.add(p.date); else App.openPeriods.delete(p.date); };
      wireChecks(el, items);
      host.appendChild(el);
    }
  };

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
        <div class="legend" style="margin-top:12px"><span><i class="dot" style="background:var(--good)"></i>Payday</span><span><i class="dot" style="background:var(--s-bills)"></i>Bill</span><span><i class="dot" style="background:var(--s-savings)"></i>Transfer / set aside</span></div>
      </section>
      <section class="card">
        <div class="card-head"><h2>${fdate(App.calSel, { weekday: true, year: true })}</h2><button class="btn sm" id="todayBtn">Today</button></div>
        ${sel.length ? `<div class="list">${sel.map((e) => `<div class="item"><span class="avatar sm ${e.kind === 'pay' ? 'good' : ''}">${e.kind === 'pay' ? icon('cash', 18) : e.emoji}</span><div class="main-col"><div class="title">${esc(e.name)}</div><div class="meta">${e.kind === 'pay' ? 'Income' : e.kind === 'bill' ? 'Pay this bill' : 'Move money'}</div></div><div class="amt ${e.kind === 'pay' ? 'pos' : ''}">${e.kind === 'pay' ? '+' : ''}${money(e.amount)}</div></div>`).join('')}</div>` : '<div class="empty small">Nothing planned for this day.</div>'}
        ${selSpent ? `<div class="free-row"><span>Spent this day</span><b class="num">${money(selSpent)}</b></div>` : ''}
        <button class="btn block" style="margin-top:14px" id="calExport">${icon('download', 18)} Add plan to my calendar app</button>
        <p class="tiny faint" style="margin-top:6px">Downloads an .ics file with paydays and bill reminders. Works with Apple, Google and Outlook calendars.</p>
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
    const list = data.transactions.filter((t) => t.date >= a && t.date <= b).sort((x, y) => y.date.localeCompare(x.date));
    const total = list.reduce((s, t) => s + +t.amount, 0);
    const byCat = {};
    for (const t of list) byCat[t.category || 'Other'] = (byCat[t.category || 'Other'] || 0) + +t.amount;
    const groups = {};
    for (const t of list) (groups[t.date] = groups[t.date] || []).push(t);

    page.innerHTML = `
      <div class="row-between" style="margin-bottom:14px;flex-wrap:wrap">
        <div class="seg" id="rng">${[['period', 'This paycheck'], ['month', 'This month'], ['30', '30 days'], ['all', 'All']].map(([k, t]) => `<button data-r="${k}" class="${range === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <div class="row"><button class="btn" id="imp">${icon('upload', 18)} Import CSV</button><button class="btn primary" id="add">${icon('plus', 18)} Log spending</button></div>
      </div>
      <div class="grid g-main">
        <div class="stack">
          ${range === 'period' && pk ? `<section class="card"><div class="row-between"><div><div class="muted small">Spent this pay period</div><div class="score-big num">${money(pk.spent, { round: true })} <span class="faint" style="font-size:16px;font-weight:600">of ${money(pk.period.free, { round: true })}</span></div></div>
              <div style="text-align:right"><div class="muted small">Left</div><div class="strong num ${pk.remaining < 0 ? 'neg' : 'pos'}" style="font-size:20px">${money(pk.remaining, { round: true })}</div><div class="tiny faint">${money(Math.max(0, pk.perDay), { round: true })}/day for ${pk.daysLeft} days</div></div></div>
              <div style="margin-top:12px">${U.bar(Math.min(1, pk.pct), pk.remaining < 0 ? 'var(--critical)' : 'var(--accent)')}</div></section>` : `<section class="card"><div class="muted small">Spent · ${esc(label)}</div><div class="score-big num">${money(total, { round: true })}</div><div class="tiny faint">${list.length} purchase${list.length === 1 ? '' : 's'}</div></section>`}
          <section class="card"><div class="card-head"><h2>Purchases</h2><span class="sub">${esc(label)}</span></div>
            ${list.length ? Object.entries(groups).map(([d, ts]) => `<div class="tl-day">${U.relDay(d, today) === fdate(d) ? fdate(d, { weekday: true }) : U.relDay(d, today)} · ${money(ts.reduce((s, t) => s + +t.amount, 0))}</div>
              <div class="list">${ts.map((t) => `<div class="item click" data-t="${t.id}"><span class="avatar sm">${F.emojiFor(t.category)}</span><div class="main-col"><div class="title">${esc(t.note || t.category)}</div><div class="meta">${esc(t.category)}</div></div><div class="amt">-${money(t.amount)}</div></div>`).join('')}</div>`).join('')
              : emptyState('wallet', 'No purchases yet', 'Log what you spend to see how much is left until payday.', '<button class="btn primary" id="add2">Log spending</button>')}
          </section>
        </div>
        <section class="card"><div class="card-head"><h2>By category</h2><span class="sub">${money(total, { round: true })}</span></div>
          ${Object.keys(byCat).length ? hbars(Object.entries(byCat).sort((x, y) => y[1] - x[1]).map(([c, v]) => ({ label: c, value: v, emoji: F.emojiFor(c) }))) : '<div class="empty small">No spending in this range.</div>'}
        </section>
      </div>`;
    page.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { App.spendRange = b.dataset.r; App.render(); }; });
    $('#add').onclick = () => App.editSpending();
    const a2 = $('#add2'); if (a2) a2.onclick = () => App.editSpending();
    $('#imp').onclick = App.importCSV;
    page.querySelectorAll('[data-t]').forEach((r) => { r.onclick = () => App.editSpending(data.transactions.find((t) => t.id === r.dataset.t)); });
  };

  // ======================= GOALS =======================
  V.goals = function (page) {
    const { data, plan } = App;
    const mo = months();
    const perGoal = Object.fromEntries(plan.goals.map((g) => [g.name + '|' + g.kind, g.total / mo]));
    const planned = (g) => {
      let tot = 0;
      for (const p of plan.periods) for (const x of p.goals) if (x.id === g.id) tot += x.amount;
      return tot / mo;
    };
    const saved = data.goals.filter((g) => g.kind !== 'investing').reduce((s, g) => s + +g.saved, 0);
    const invested = data.goals.filter((g) => g.kind === 'investing').reduce((s, g) => s + +g.saved, 0);
    const monthlyInv = plan.totals.investing / mo;
    const rate = +data.settings.expectedReturn || 7;
    page.innerHTML = `
      <div class="stats">
        ${stat('Saved', money(saved, { round: true }), 'across savings goals', 'var(--s-savings)')}
        ${stat('Invested', money(invested, { round: true }), 'across investing goals', 'var(--s-investing)')}
        ${stat('Going to goals', money((plan.totals.savings + plan.totals.investing) / mo, { round: true }) + '/mo', 'planned average')}
      </div>
      <div class="section-title"><h2>Your goals</h2><button class="btn primary" id="newGoal">${icon('plus', 18)} New goal</button></div>
      <div class="grid g-auto" id="goalGrid">${data.goals.length ? '' : `<div class="card">${emptyState('target', 'No goals yet', 'Save for an emergency fund, a trip, or start investing.', '<button class="btn primary" id="newGoal2">Create a goal</button>')}</div>`}</div>
      <div class="section-title"><h2>Investing growth</h2></div>
      <section class="card"><div class="row-between" style="flex-wrap:wrap;margin-bottom:12px"><p class="muted" style="margin:0">If you keep investing <b>${money(monthlyInv, { round: true })}/month</b> on top of <b>${money(invested, { round: true })}</b>, at an average return of</p>
        <div class="affix suffix" style="width:110px"><input id="ret" type="number" step="0.5" min="0" max="20" value="${rate}"><span>%</span></div></div>
        <div id="growth"></div><p class="tiny faint" style="margin-top:8px">Returns are not guaranteed. Long-run stock market averages are around 6–8% a year before inflation. This is an estimate, not advice.</p></section>`;
    const grid = $('#goalGrid');
    for (const g of data.goals) {
      const target = g.mode === 'target' ? +g.amount : +g.goalTarget || 0;
      const pm = planned(g);
      const left = Math.max(0, target - (+g.saved || 0));
      let eta = '';
      if (target && left <= 0) eta = '<span class="chip good">🎉 Goal reached</span>';
      else if (g.mode === 'target' && pm > 0) eta = `On track for <b>${fdate(g.targetDate, { year: true })}</b>`;
      else if (target && pm > 0) { const m = Math.ceil(left / pm); const d = new Date(); d.setMonth(d.getMonth() + m); eta = `On pace for <b>${d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</b>`; }
      else if (target) eta = 'No contributions planned yet';
      const modeTxt = g.mode === 'percent' ? `${g.amount}% of every paycheck` : g.mode === 'perPaycheck' ? `${money(g.amount)} every paycheck` : g.mode === 'target' ? `by ${fdate(g.targetDate, { year: true })}` : `${money(g.amount)} per month`;
      const el = h(`<section class="card goal-card">
        <div class="goal-top"><span class="avatar">${kindEmoji(g)}</span><div style="flex:1;min-width:0"><h3>${esc(g.name)}</h3><div class="small muted">${modeTxt}</div></div><button class="icon-btn" data-edit aria-label="Edit">${icon('edit', 18)}</button></div>
        <div class="goal-amounts"><span class="v">${money(g.saved || 0, { round: true })}</span>${target ? `<span class="muted small">of ${money(target, { round: true })}</span>` : ''}</div>
        ${target ? U.bar((g.saved || 0) / target, g.kind === 'investing' ? 'var(--s-investing)' : 'var(--s-savings)') : ''}
        <div class="row-between small"><span class="muted">+${money(pm, { round: true })}/mo planned</span><span>${eta}</span></div>
        <button class="btn sm" data-bal>Update balance</button></section>`).firstElementChild;
      el.querySelector('[data-edit]').onclick = () => App.editGoal(g);
      el.querySelector('[data-bal]').onclick = () => App.adjustGoal(g);
      grid.appendChild(el);
    }
    const drawGrowth = () => {
      const r = +$('#ret').value || 0;
      const rows = [5, 10, 20, 30].map((y) => F.projectInvestments(invested, monthlyInv, r, y));
      const max = Math.max(1, ...rows.map((x) => x.value));
      $('#growth').innerHTML = `${legend([{ label: 'Money you put in', color: 'var(--s-bills)' }, { label: 'Growth', color: 'var(--s-savings)' }])}
        ${rows.map((x) => `<div class="hbar-row"><span class="strong">${x.years} years</span><div class="split-bar" style="height:14px;width:${(x.value / max * 100).toFixed(1)}%"><span style="width:${(x.contributed / x.value * 100).toFixed(1)}%;background:var(--s-bills)"></span><span style="flex:1;background:var(--s-savings)"></span></div><span class="num strong">${money(x.value, { round: true })}</span></div>`).join('')}`;
    };
    drawGrowth();
    $('#ret').oninput = () => { data.settings.expectedReturn = +$('#ret').value || 0; App.save(); drawGrowth(); };
    $('#newGoal').onclick = () => App.editGoal();
    const n2 = $('#newGoal2'); if (n2) n2.onclick = () => App.editGoal();
  };

  // ======================= DEBTS =======================
  V.debts = function (page) {
    const { data } = App;
    const debts = data.debts.filter((d) => +d.balance > 0);
    if (!data.debts.length) {
      page.innerHTML = `<div class="card">${emptyState('card', 'No debts added', 'Add credit cards and loans to get a payoff plan. Minimum payments go into your pay plan automatically, and you’ll see exactly when you’ll be debt-free.', '<button class="btn primary" id="addDebt">Add a debt</button>')}</div>`;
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
        ${stat('Minimum payments', money(mins, { round: true }) + '/mo', 'already in your pay plan')}
        ${stat('Debt-free', mine.stalled ? 'Never' : ym(mine.debtFree), mine.stalled ? 'payments don’t cover interest' : `in ${dur(mine.months)}`)}
        ${stat('Interest to pay', mine.stalled ? '—' : money(mine.totalInterest, { round: true }), 'with your plan')}
      </div>
      <div class="grid g2" style="margin-top:16px">
        <section class="card"><h2 style="margin-bottom:12px">Your payoff plan</h2>
          <div data-f></div>
          ${extra > 0 && savedInt != null ? `<div class="alert good" style="margin-top:14px">${icon('trend')}<div>Paying <b>${money(extra)}</b> extra each month makes you debt-free <b>${dur(minOnly.months - mine.months)} sooner</b> and saves <b>${money(savedInt, { round: true })}</b> in interest compared with paying only the minimums.</div></div>`
            : `<div class="alert info" style="margin-top:14px">${icon('bulb')}<div>Add an extra amount per month to see how much faster you’d be debt-free. It’s taken from your paychecks automatically.</div></div>`}
          ${!other.stalled && !mine.stalled && extra > 0 ? `<p class="small muted">${strat === 'avalanche' ? 'Snowball' : 'Avalanche'} would cost ${money(other.totalInterest, { round: true })} in interest (${other.totalInterest > mine.totalInterest ? money(other.totalInterest - mine.totalInterest, { round: true }) + ' more' : other.totalInterest < mine.totalInterest ? money(mine.totalInterest - other.totalInterest, { round: true }) + ' less' : 'the same'}).</p>` : ''}
        </section>
        <section class="card"><div class="card-head"><h2>Balance over time</h2></div>
          ${legend([{ label: 'Your plan', color: 'var(--s-bills)' }, { label: 'Minimums only', color: 'var(--s-savings)' }])}
          <div class="chart" id="dchart"></div></section>
      </div>
      <div class="section-title"><h2>Debts ${mine.order.length ? '<span class="small muted" style="font-weight:500">in payoff order</span>' : ''}</h2><button class="btn primary" id="addDebt">${icon('plus', 18)} Add debt</button></div>
      <div class="grid g-auto" id="dgrid"></div>`;
    U.form($('[data-f]', page), [
      { k: 'debtStrategy', label: 'Which debt gets the extra money first?', type: 'cards', options: [['avalanche', 'Avalanche', 'Highest interest first. Saves the most money.'], ['snowball', 'Snowball', 'Smallest balance first. Quick wins for motivation.']] },
      { k: 'debtExtra', label: 'Extra toward debt each month', type: 'money', help: 'On top of minimum payments. Added to your pay plan.' },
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
      const el = h(`<section class="card goal-card"><div class="goal-top"><span class="avatar">💳</span><div style="flex:1;min-width:0"><h3>${esc(d.name)}</h3><div class="small muted">${+d.apr || 0}% APR · ${money(d.minPayment)}/mo minimum</div></div><button class="icon-btn" data-edit aria-label="Edit">${icon('edit', 18)}</button></div>
        <div class="goal-amounts"><span class="v">${money(d.balance, { round: true })}</span><span class="small muted">${Math.round(paid * 100)}% paid off</span></div>
        ${U.bar(paid, 'var(--s-debt)')}
        <div class="row-between small"><span class="muted">${+d.balance > 0 ? `Paid off ${info && info.payoff ? ym(info.payoff) : '—'}` : ''}</span>${+d.balance <= 0 ? '<span class="chip good">🎉 Paid off</span>' : info && mine.order[0] === d.name && extra > 0 ? '<span class="chip accent">Gets the extra</span>' : ''}</div></section>`).firstElementChild;
      el.querySelector('[data-edit]').onclick = () => App.editDebt(d);
      grid.appendChild(el);
    }
    $('#addDebt').onclick = () => App.editDebt();
  };

  // ======================= INCOME =======================
  V.income = function (page) {
    const { data } = App;
    const monthly = data.incomes.reduce((s, i) => s + +i.amount * P.monthlyFactor(i), 0);
    page.innerHTML = `
      <div class="stats">${stat('Monthly income', money(monthly, { round: true }), 'average take-home')}${stat('Yearly', money(monthly * 12, { round: true }), 'take-home')}${stat('Next payday', App.pocket()?.next ? fdate(App.pocket().next.date, { weekday: true }) : '—', App.pocket()?.next ? U.relDay(App.pocket().next.date, App.today) : '')}</div>
      <div class="section-title"><h2>Income sources</h2><button class="btn primary" id="addInc">${icon('plus', 18)} Add income</button></div>
      <div class="grid g-auto" id="incs"></div>
      <div class="section-title"><h2>Payday log</h2><button class="btn" id="logPay">${icon('check', 18)} Log a payday</button></div>
      <section class="card"><p class="small muted">Got paid a different amount than usual (overtime, fewer hours, a bonus)? Log it here and the plan adjusts.</p>
        <div class="list" id="log"></div></section>`;
    const host = $('#incs');
    if (!data.incomes.length) host.innerHTML = `<div class="card">${emptyState('cash', 'No income yet', 'Add your paycheck to start planning.', '')}</div>`;
    for (const i of data.incomes) {
      const nx = P.nextDates(i, App.today, 3, i.weekend);
      const el = h(`<section class="card click goal-card" style="cursor:pointer"><div class="goal-top"><span class="avatar good">${icon('cash')}</span><div style="flex:1"><h3>${esc(i.name)}</h3><div class="small muted">${App.describeSchedule(i)}</div></div><span class="strong num" style="font-size:20px">${money(i.amount)}</span></div>
        <div class="row" style="flex-wrap:wrap;gap:6px">${nx.map((d) => `<span class="chip">${fdate(d, { weekday: true })}</span>`).join('')}</div></section>`).firstElementChild;
      el.onclick = () => App.editIncome(i);
      host.appendChild(el);
    }
    const log = $('#log');
    const entries = [...data.paydayEntries].sort((a, b) => b.date.localeCompare(a.date));
    log.innerHTML = entries.length ? entries.map((e) => `<div class="item click" data-e="${e.id}"><span class="avatar sm good">${icon('check', 16)}</span><div class="main-col"><div class="title">${esc(data.incomes.find((i) => i.id === e.incomeId)?.name || 'One-off income')}</div><div class="meta">${fdate(e.date, { weekday: true, year: true })}${e.note ? ' · ' + esc(e.note) : ''}</div></div><div class="amt pos">+${money(e.amount)}</div></div>`).join('') : '<div class="empty small">No paydays logged yet.</div>';
    log.querySelectorAll('[data-e]').forEach((r) => { r.onclick = () => App.editPayday(data.paydayEntries.find((x) => x.id === r.dataset.e)); });
    $('#addInc').onclick = () => App.editIncome();
    $('#logPay').onclick = () => App.editPayday();
  };

  // ======================= BILLS =======================
  V.bills = function (page) {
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
      <div class="stats">
        ${stat('Bills per month', money(monthly + debtMin, { round: true }), debtMin ? `incl. ${money(debtMin, { round: true })} debt minimums` : 'average', 'var(--s-bills)')}
        ${stat('Per year', money((monthly + debtMin) * 12, { round: true }), `${data.expenses.length} bills`)}
        ${stat('Flexible bills', `${flexN} of ${data.expenses.length}`, 'give the planner room to balance')}
        ${subs.length ? stat('Subscriptions', money(subs.reduce((s, e) => s + monthlyOf(e), 0) * 12, { round: true }) + '/yr', `${subs.length} subscription${subs.length > 1 ? 's' : ''}`) : ''}
      </div>
      ${flexN === 0 && data.expenses.length > 2 ? `<div class="alert info" style="margin-top:16px">${icon('bulb')}<div><b>Tip:</b> if some bills can be paid a few days early or late, mark them as flexible. The planner uses that to keep your spending money even between paychecks.</div></div>` : ''}
      <div class="grid g-main" style="margin-top:16px">
        <section class="card"><div class="card-head"><h2>All bills</h2><button class="btn primary sm" id="addBill">${icon('plus', 16)} Add bill</button></div>
          ${data.expenses.length ? Object.entries(groups).sort((a, b) => (byCat[b[0]] || 0) - (byCat[a[0]] || 0)).map(([c, list]) => `<div class="tl-day">${F.emojiFor(c)} ${esc(c)}</div><div class="list">${list.map((e) => `<div class="item click" data-b="${e.id}"><div class="main-col"><div class="title">${esc(e.name)}</div><div class="meta">${App.describeSchedule(e)} · <span class="chip ${e.flexMode && e.flexMode !== 'exact' ? 'accent' : ''}">${App.describeFlex(e)}</span>${e.split ? '<span class="chip good">saved up</span>' : ''}</div></div><div class="amt">${money(e.amount)}${P.monthlyFactor(e) && P.monthlyFactor(e) !== 1 ? `<small>≈ ${money(monthlyOf(e), { round: true })}/mo</small>` : ''}</div></div>`).join('')}</div>`).join('')
            : emptyState('receipt', 'No bills yet', 'Add rent, utilities, subscriptions and anything else you pay regularly.', '')}
          ${debtMin ? `<p class="small muted" style="margin-top:12px">${icon('info', 15)} Debt minimum payments (${money(debtMin)}/mo) are managed under <a href="#/debts">Debts</a>.</p>` : ''}
        </section>
        <section class="card"><div class="card-head"><h2>Monthly cost by category</h2></div>
          ${Object.keys(byCat).length ? hbars(Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ label: c, value: v, emoji: F.emojiFor(c) })), 'var(--s-bills)') : '<div class="empty small">Nothing yet.</div>'}
        </section>
      </div>`;
    $('#addBill').onclick = () => App.editBill();
    page.querySelectorAll('[data-b]').forEach((r) => { r.onclick = () => App.editBill(data.expenses.find((e) => e.id === r.dataset.b)); });
  };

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
    page.innerHTML = `
      <div class="grid g2">
        <section class="card"><div class="card-head"><h2>Financial health</h2><span class="chip ${hs.score >= 70 ? 'good' : hs.score >= 50 ? 'warn' : 'crit'}">${hs.grade}</span></div>
          <div class="row" style="gap:20px;align-items:flex-start;flex-wrap:wrap">${U.ring(hs.score / 100, 120, 12, hColor, `<div><div class="score-big">${hs.score}</div><div class="tiny faint">out of 100</div></div>`)}
            <div style="flex:1;min-width:220px">${hs.parts.map((x) => `<div style="margin-bottom:10px"><div class="row-between small"><b>${x.label}</b><span class="num faint">${x.score}/${x.max}</span></div>${U.bar(x.score / x.max, x.score / x.max >= 0.7 ? 'var(--good)' : x.score / x.max >= 0.4 ? 'var(--warning)' : 'var(--critical)', 'thin')}<div class="tiny muted" style="margin-top:2px">${esc(x.detail)}</div></div>`).join('')}</div></div>
          ${hs.parts.filter((x) => x.tip).length ? `<div class="sub-head">${icon('bulb', 15)} Ways to improve</div>${hs.parts.filter((x) => x.tip).map((x) => `<p class="small">• ${esc(x.tip)}</p>`).join('')}` : ''}
          <p class="tiny faint">A simple guide based on common rules of thumb, not professional advice.</p></section>
        <section class="card" id="affordCard"><div class="card-head"><div><h2>Can I afford it?</h2><div class="sub">Test a purchase against your plan before you buy</div></div><span class="avatar sm accent">${icon('calc', 18)}</span></div>
          <div data-f></div><div id="affordOut" style="margin-top:14px"></div></section>
      </div>
      <div class="grid g2" style="margin-top:16px">
        <section class="card"><div class="card-head"><h2>Highlights</h2></div><div class="list">${plan.insights.map((i) => `<div class="item"><span class="avatar sm accent">${icon(i.key === 'opt' ? 'trend' : i.key === 'weekly' ? 'wallet' : i.key === 'rate' ? 'piggy' : 'info', 18)}</span><div class="main-col small">${esc(i.text)}</div></div>`).join('')}</div></section>
        <section class="card"><div class="card-head"><h2>Spending: this month vs last</h2></div>
          ${cats.length ? `<div class="list">${cats.slice(0, 8).map((c) => { const d = (a[c] || 0) - (b[c] || 0); return `<div class="item"><span class="avatar sm">${F.emojiFor(c)}</span><div class="main-col"><div class="title">${esc(c)}</div><div class="meta">Last month ${money(b[c] || 0, { round: true })}</div></div><div class="amt">${money(a[c] || 0, { round: true })}<small class="${d > 0 ? 'neg' : 'pos'}">${d > 0 ? '▲' : d < 0 ? '▼' : ''} ${money(Math.abs(d), { round: true })}</small></div></div>`; }).join('')}</div>` : '<div class="empty small">Log some spending to see trends.</div>'}
        </section>
      </div>
      <div class="grid g3" style="margin-top:16px">
        <section class="card"><h3>${icon('calendar', 18)} Calendar reminders</h3><p class="small muted" style="margin-top:6px">Add paydays and bill reminders to your phone or computer calendar.</p><button class="btn block" id="ics">${icon('download', 18)} Download .ics</button></section>
        <section class="card"><h3>${icon('upload', 18)} Import bank CSV</h3><p class="small muted" style="margin-top:6px">Bring in purchases from your bank’s export. Categories are guessed automatically.</p><button class="btn block" id="csv">Choose file</button></section>
        <section class="card"><h3>${icon('shield', 18)} Backup</h3><p class="small muted" style="margin-top:6px">Save a copy of all your data to a file.</p><button class="btn block" id="bak">${icon('download', 18)} Export backup</button></section>
      </div>`;
    $('#ics').onclick = App.exportICS;
    $('#csv').onclick = App.importCSV;
    $('#bak').onclick = App.exportBackup;
    const nextMonth = P.fromDay(P.addMonths(P.toDay(App.today), 1));
    const f = U.form($('#affordCard [data-f]'), [
      { k: 'amount', label: 'Price', type: 'money', half: true, required: true, autofocus: !!opts.afford },
      { k: 'date', label: 'When would you buy it?', type: 'date', half: true, required: true },
      { k: 'flex', label: 'Can it wait?', type: 'segmented', numeric: true, options: [[0, 'No, that date'], [14, 'Up to 2 weeks'], [30, 'Up to a month']] },
    ], { amount: '', date: nextMonth, flex: 0 });
    const out = $('#affordOut');
    const run = () => {
      const v = f.values();
      if (!(v.amount > 0) || !v.date) { out.innerHTML = '<p class="small muted">Enter a price to see how it fits into your paychecks.</p>'; return; }
      if (v.date < App.today || v.date > plan.end) { out.innerHTML = `<p class="small muted">Pick a date between today and ${fdate(plan.end, { year: true })} (the end of your plan).</p>`; return; }
      const r = F.affordability({ data, P, amount: v.amount, date: v.date, flexDays: v.flex, today: App.today });
      const drop = r.tightestBefore - r.tightestAfter;
      if (r.ok) {
        out.innerHTML = `<div class="alert good">${icon('check')}<div><b>Yes, you can afford it.</b> Your tightest week goes from ${money(r.tightestBefore, { round: true })} to ${money(r.tightestAfter, { round: true })} of spending money${drop > 0 ? ` (−${money(drop, { round: true })}/week)` : ''}.</div></div>
          <div class="sub-head">How to pay for it</div><div class="list">${r.pieces.map((x) => `<div class="item"><span class="avatar sm">${icon('cash', 16)}</span><div class="main-col"><div class="title">Set aside from ${fdate(x.from, { weekday: true })} paycheck</div><div class="meta">${x.payOn !== x.from ? `Buy on ${fdate(x.payOn)}` : 'Buy right away'}</div></div><div class="amt">${money(x.amount)}</div></div>`).join('')}</div>`;
      } else {
        out.innerHTML = `<div class="alert crit">${icon('alert')}<div><b>Not without changes.</b> ${r.short.length ? `It would leave ${r.short.length} pay period${r.short.length > 1 ? 's' : ''} short (${r.short.map((p) => `${fdate(p.date)}: ${money(p.free, { round: true })}`).join(', ')}).` : 'It doesn’t fit into the plan window.'} Try a later date, a lower price, or pause a savings goal for a month.</div></div>`;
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
  const SUGGESTIONS = ['Explain my plan in plain English', 'How much can I spend this weekend?', 'Where could I cut back to save more?', 'Can I afford a $500 purchase next month?', 'How do I become debt-free faster?', 'Which pay period is riskiest?'];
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
    else if (!aiStatus.ok) status = `<div class="alert">${icon('info')}<div><b>Local AI not set up yet.</b> The assistant uses Ollama, a free app that runs AI models on your own computer.<ol class="small" style="margin:8px 0 0;padding-left:18px"><li>Install Ollama from <b>ollama.com</b></li><li>In a terminal run <code>ollama pull ${esc(model)}</code></li><li>Click “Check again”.</li></ol></div></div>`;
    else if (!aiStatus.models.some((m) => m === model || m.split(':')[0] === model)) status = `<div class="alert">${icon('info')}<div>Ollama is running, but <code>${esc(model)}</code> isn’t installed. Run <code>ollama pull ${esc(model)}</code> or use one you have: ${aiStatus.models.map((m) => `<button class="btn sm" data-model="${esc(m)}">${esc(m)}</button>`).join(' ') || 'none'}</div></div>`;
    else status = `<div class="row small"><i class="status-dot" style="background:var(--good)"></i>Connected to <b>${esc(model)}</b> on this computer · nothing leaves your machine</div>`;
    const ready = aiStatus && aiStatus.ok;
    page.innerHTML = `<div class="grid g-main">
      <section class="card">
        <div class="chat" id="chatLog">${chat.length ? chat.map((m) => `<div class="msg ${m.role}">${m.role === 'user' ? esc(m.content) : md(m.content)}</div>`).join('') : `<div class="empty"><div class="avatar accent">${icon('sparkles', 26)}</div><h3>Ask anything about your money</h3><p>The assistant sees your plan, bills, goals, debts and recent spending.</p></div>`}</div>
        <form class="chat-input" id="chatForm"><input id="chatQ" placeholder="Ask a question…" autocomplete="off"><button class="btn primary" type="submit" aria-label="Send">${icon('send', 18)}</button></form>
        <div class="chips">${SUGGESTIONS.map((q) => `<button class="btn sm" data-q="${esc(q)}">${esc(q)}</button>`).join('')}${chat.length ? `<button class="btn sm ghost danger" id="clearChat">Clear</button>` : ''}</div>
      </section>
      <div class="stack">
        <section class="card"><div class="card-head"><h2>Local AI</h2><button class="btn sm" id="recheck">Check again</button></div>${status}</section>
        <details class="card"><summary>What the assistant sees</summary><pre class="ctx">${esc(App.aiContext())}</pre></details>
      </div></div>`;
    $('#recheck').onclick = () => { aiStatus = null; App.render(); };
    page.querySelectorAll('[data-model]').forEach((b) => { b.onclick = () => { App.data.settings.ollamaModel = b.dataset.model; App.save(); App.render(); }; });
    page.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => ask(b.dataset.q); });
    const cc = $('#clearChat'); if (cc) cc.onclick = () => { chat.length = 0; App.render(); };
    $('#chatForm').onsubmit = (e) => { e.preventDefault(); const q = $('#chatQ').value.trim(); if (q) ask(q); };
    const log = $('#chatLog'); log.scrollTop = log.scrollHeight;
    if (!ready && aiStatus) $('#chatQ').placeholder = 'Set up the local AI to chat (see the right side)';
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
      <section class="card"><h2 style="margin-bottom:14px">Planning</h2><div id="sPlan"></div></section>
      ${App.STANDALONE ? '' : `<section class="card"><h2 style="margin-bottom:14px">Local AI (Ollama)</h2><div id="sAI"></div></section>
      <section class="card" id="phoneCard"><h2>Use on your iPhone</h2><p class="muted small">Checking…</p></section>`}
      <section class="card"><h2 style="margin-bottom:8px">Your data</h2>
        <p class="small muted">${App.STANDALONE ? 'Everything is stored <b>only on this device</b>. Export a backup now and then (to Files or iCloud Drive). If you delete the app, the data on this device is deleted too.' : 'Everything is stored on this computer in <code>data/budget.json</code>.'}</p>
        <div class="stack" style="gap:8px">
          <button class="btn" id="exp">${icon('download', 18)} Export backup</button>
          <button class="btn" id="imp">${icon('upload', 18)} Restore from backup</button>
          <button class="btn" id="ics">${icon('calendar', 18)} Export calendar (.ics)</button>
          <button class="btn" id="wiz">${icon('sparkles', 18)} Run setup again</button>
          <button class="btn danger" id="reset">${icon('trash', 18)} Delete all data</button>
        </div></section>
      <section class="card"><h2 style="margin-bottom:8px">About</h2><p class="small muted">Paycheck Planner runs ${App.STANDALONE ? 'entirely on this device' : 'on your own computer'}. No accounts, no tracking, no cloud. The plan balances your spending money across paychecks while meeting every bill and goal.</p>
        <p class="tiny faint">Not financial advice.</p></section>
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
      { k: 'name', label: 'Your first name (optional)', type: 'text', placeholder: 'For the greeting' },
      { k: 'theme', label: 'Appearance', type: 'segmented', options: [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']] },
      { k: 'currency', label: 'Currency symbol', type: 'text', half: true },
      { k: 'roundTo', label: 'Round transfers to', type: 'select', half: true, options: [[1, 'Whole dollars'], [5, 'Nearest 5'], [10, 'Nearest 10'], [0.01, 'Cents']] },
    ]);
    auto($('#sPlan'), [
      { k: 'startingBalance', label: 'Extra cash on hand', type: 'money', help: 'Money in your account that isn’t assigned to anything. It’s added to your current pay period.' },
      { k: 'horizonMonths', label: 'Months to plan ahead', type: 'segmented', numeric: true, options: [[2, '2'], [3, '3'], [6, '6'], [12, '12']] },
      { k: 'startDate', label: 'Plan start date', type: 'date', help: 'Leave empty to start at your most recent payday (recommended).' },
      { k: 'allowSetAside', label: 'Allow paying any bill from the paycheck before', type: 'toggle', help: 'Gives the planner more room to even out your paychecks.' },
    ]);
    if (!App.STANDALONE) {
      auto($('#sAI'), [
        { k: 'ollamaModel', label: 'Model', type: 'text', help: 'e.g. llama3.2 (fast), qwen2.5:7b or llama3.1:8b (smarter)' },
        { k: 'ollamaUrl', label: 'Ollama address', type: 'text' },
      ]);
      fetch('api/info').then((r) => r.json()).then((info) => {
        const c = $('#phoneCard'); if (!c) return;
        if (info.url) c.innerHTML = `<h2>Use on your iPhone</h2><ol class="small"><li>Connect your iPhone to the same Wi-Fi as this computer.</li><li>In Safari open <b>${esc(info.url)}</b></li><li>Enter the code <b style="letter-spacing:.15em">${esc(info.code)}</b></li><li>Tap Share → <i>Add to Home Screen</i>.</li></ol>`;
        else if (info.lan) c.innerHTML = '<h2>Use on your iPhone</h2><p class="small muted">You are connected over Wi-Fi. Tip: in Safari tap Share → <i>Add to Home Screen</i> to open the planner like an app.</p>';
        else c.innerHTML = `<h2>Use on your iPhone</h2><p class="small muted">To use the app from your phone on home Wi-Fi, start it with <b>start-phone.bat</b> / <b>start-phone.sh</b>. The address and access code will show here. Or use the phone-only version, which works without your computer.</p>`;
      }).catch(() => {});
    }
    $('#exp').onclick = App.exportBackup;
    $('#imp').onclick = App.importBackup;
    $('#ics').onclick = App.exportICS;
    $('#wiz').onclick = App.onboarding;
    $('#reset').onclick = async () => {
      if (!(await U.confirmBox('This permanently deletes all income, bills, goals, debts and spending. Export a backup first if you might need it.', { okText: 'Delete everything' }))) return;
      App.data = App.normalize({ settings: { theme: s.theme, currency: s.currency } });
      App.commit();
      App.onboarding();
    };
  };
})();
