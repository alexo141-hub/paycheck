/* Paycheck Planner – app core: data, storage, derived numbers, editors, shell, onboarding. */
(function () {
  'use strict';
  const P = window.Planner, F = window.Finance, U = window.UI;
  const { $, $$, esc, icon, money, fdate } = U;
  const STANDALONE = !!window.PP_STANDALONE;

  const App = window.App = {
    data: null, plan: null, current: null, health: null, today: P.todayStr(),
    STANDALONE, serverAvailable: !STANDALONE, route: 'home', views: {}, P, F, U,
  };

  // ---------- data ----------
  const DEFAULT_SETTINGS = {
    startDate: '', horizonMonths: 3, startingBalance: 0, bankBalance: '', bankDate: '', payPromptFrom: '', allowSetAside: true, roundTo: 1, currency: '$', theme: 'auto',
    ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.2', debtExtra: 0, debtStrategy: 'avalanche', expectedReturn: 7, name: '',
  };
  function normalize(d) {
    d = d || {};
    d.version = 2;
    d.settings = Object.assign({}, DEFAULT_SETTINGS, d.settings || {});
    for (const k of ['incomes', 'paydayEntries', 'expenses', 'goals', 'debts', 'transactions']) d[k] = Array.isArray(d[k]) ? d[k] : [];
    d.checks = d.checks && typeof d.checks === 'object' ? d.checks : {};
    d.budgets = d.budgets && typeof d.budgets === 'object' ? d.budgets : {};
    for (const g of d.goals) { if (g.saved == null || g.saved === '') g.saved = 0; if (!g.kind) g.kind = 'savings'; }
    for (const x of d.debts) if (x.startBalance == null) x.startBalance = x.balance;
    if (!d.settings.payPromptFrom) d.settings.payPromptFrom = P.todayStr();
    return d;
  }
  App.normalize = normalize;

  function sampleData() {
    const t = P.toDay(P.todayStr());
    let fri = t; while (new Date(fri * 864e5).getUTCDay() !== 5) fri--;
    const ds = (n) => P.fromDay(t + n);
    const id = U.uid;
    return normalize({
      sample: true,
      settings: { bankBalance: 1450, bankDate: P.todayStr(), debtExtra: 100, payPromptFrom: P.fromDay(t + 1) },
      incomes: [{ id: id(), name: 'Main job', amount: 2100, schedType: 'everyNWeeks', every: 2, anchor: P.fromDay(fri), weekend: 'before' }],
      expenses: [
        { id: id(), name: 'Rent', amount: 1400, category: 'Housing', schedType: 'monthly', day: 1, flexMode: 'exact', split: true },
        { id: id(), name: 'Electricity', amount: 85, category: 'Utilities', schedType: 'monthly', day: 18, flexMode: 'window', before: 10, after: 5 },
        { id: id(), name: 'Phone', amount: 65, category: 'Phone & Internet', schedType: 'monthly', day: 22, flexMode: 'month' },
        { id: id(), name: 'Internet', amount: 60, category: 'Phone & Internet', schedType: 'monthly', day: 10, flexMode: 'exact' },
        { id: id(), name: 'Groceries', amount: 110, category: 'Groceries', schedType: 'weekly', anchor: P.todayStr(), flexMode: 'exact' },
        { id: id(), name: 'Streaming', amount: 16, category: 'Subscriptions', schedType: 'monthly', day: 8, flexMode: 'exact' },
        { id: id(), name: 'Car insurance', amount: 540, category: 'Insurance', schedType: 'yearly', month: ((new Date().getMonth() + 2) % 12) + 1, day: 10, flexMode: 'exact', split: true },
      ],
      goals: [
        { id: id(), name: 'Emergency fund', kind: 'savings', mode: 'monthly', amount: 250, strategy: 'auto', saved: 1800, goalTarget: 6000, emergency: true },
        { id: id(), name: 'Index fund', kind: 'investing', mode: 'percent', amount: 6, saved: 3200 },
        { id: id(), name: 'Vacation', kind: 'savings', mode: 'target', amount: 1500, saved: 300, targetDate: P.fromDay(P.addMonths(t, 7)), strategy: 'auto' },
      ],
      debts: [
        { id: id(), name: 'Credit card', balance: 2400, startBalance: 3100, apr: 22.9, minPayment: 75, dueDay: 25 },
        { id: id(), name: 'Car loan', balance: 7800, startBalance: 12000, apr: 6.5, minPayment: 260, dueDay: 15 },
      ],
      budgets: { Dining: 200, Shopping: 150, Fun: 100 },
      transactions: [
        { id: id(), date: ds(0), amount: 24.5, category: 'Dining', note: 'Lunch with Sam' },
        { id: id(), date: ds(-1), amount: 42.1, category: 'Transport', note: 'Gas' },
        { id: id(), date: ds(-1), amount: 12.99, category: 'Fun', note: 'Movie' },
        { id: id(), date: ds(-3), amount: 58.3, category: 'Shopping', note: 'Shoes' },
      ],
    });
  }
  App.sampleData = sampleData;

  const LS_KEY = 'paycheck-planner';
  App.load = async function () {
    try {
      if (STANDALONE) throw new Error('standalone');
      const r = await fetch('api/data');
      if (!r.ok) throw new Error();
      const j = await r.json();
      App.data = j.data ? normalize(j.data) : null;
    } catch {
      App.serverAvailable = false;
      const ls = localStorage.getItem(LS_KEY);
      App.data = ls ? normalize(JSON.parse(ls)) : null;
    }
    App.firstRun = !App.data;
    if (!App.data) App.data = normalize({});
  };
  let saveTimer = null;
  App.save = function () {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const el = $('#saveState');
      try {
        if (!App.serverAvailable) throw new Error('no server');
        const r = await fetch('api/data', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: App.data }) });
        if (!r.ok) throw new Error();
        if (el) el.innerHTML = `${icon('check', 14)} Saved on your computer`;
      } catch {
        try {
          localStorage.setItem(LS_KEY, JSON.stringify(App.data));
          if (el) el.innerHTML = `${icon('lock', 14)} ${STANDALONE ? 'Saved on this device' : 'Saved in this browser'}`;
        } catch (err) { U.toast('Could not save: ' + err.message, { kind: 'warn' }); }
      }
    }, 250);
  };

  // ---------- derived numbers ----------
  App.recompute = function () {
    const data = App.data;
    App.today = P.todayStr();
    U.setCurrency(data.settings.currency);
    const copy = JSON.parse(JSON.stringify(data));
    let plan = P.buildPlan(copy, { today: App.today });
    // Goal balances already include transfers you ticked off inside this plan; give the
    // planner the balance as it was at the plan start so it doesn't count them twice.
    const adj = {};
    for (const rec of Object.values(data.checks)) if (rec.goalId && rec.period >= plan.start) adj[rec.goalId] = (adj[rec.goalId] || 0) + rec.amount;
    if (Object.keys(adj).length) {
      for (const g of copy.goals) if (adj[g.id]) g.saved = Math.max(0, (+g.saved || 0) - adj[g.id]);
      plan = P.buildPlan(copy, { today: App.today });
    }
    App.plan = plan;
    App.current = plan.periods.find((p) => p.date <= App.today && App.today <= p.endDate) || plan.periods[0];
    App.health = F.healthScore({ plan, data, P });
  };
  App.spentBetween = (a, b) => App.data.transactions.filter((t) => !t.exclude && t.date >= a && t.date <= b).reduce((s, t) => s + (+t.amount || 0), 0);

  /**
   * Day-by-day bank balance forecast: paychecks in, bills out on the day they're paid,
   * goal transfers out on payday, and each pay period's spending money spread over its days.
   */
  App.projectBalance = function () {
    const st = App.data.settings, plan = App.plan;
    if (st.bankBalance === '' || st.bankBalance == null || !st.bankDate || !plan.periods.length || !plan.periods[0].bank) return null;
    const out = [];
    let bal = 0;
    const billsOn = {};
    for (const p of plan.periods) for (const b of p.bills) billsOn[b.payOn] = (billsOn[b.payOn] || 0) + b.amount;
    for (const p of plan.periods) {
      const a = P.toDay(p.date), z = P.toDay(p.endDate);
      const spentSoFar = App.spentBetween(p.date, App.today < p.endDate ? App.today : p.endDate);
      const futureDays = Math.max(1, z - Math.max(a, P.toDay(App.today)) + 1);
      const perDay = Math.max(0, p.free - (App.today >= p.date ? spentSoFar : 0)) / futureDays;
      for (let d = a; d <= z; d++) {
        const ds = P.fromDay(d);
        if (d === a) bal += p.income - p.savingsTotal - p.investingTotal - p.debtTotal;
        bal -= billsOn[ds] || 0;
        bal -= ds < App.today ? App.spentBetween(ds, ds) : ds === App.today ? App.spentBetween(ds, ds) + perDay * 0 : perDay;
        out.push({ date: ds, balance: Math.round(bal * 100) / 100 });
      }
    }
    const future = out.filter((x) => x.date >= App.today);
    const low = future.reduce((m, x) => (!m || x.balance < m.balance ? x : m), null);
    return { series: out, future, low };
  };

  /** Things that need attention, most urgent first. */
  App.alerts = function () {
    const d = App.data, st = d.settings, list = [];
    for (const w of App.plan.warnings.filter((x) => x.level === 'critical')) list.push({ level: 'crit', icon: 'alert', text: w.text, go: 'plan' });
    const pr = App.projectBalance();
    if (pr && pr.low && pr.low.balance < 0) list.push({ level: 'crit', icon: 'trend', text: `Your bank balance could dip to ${money(pr.low.balance, { round: true })} around ${fdate(pr.low.date)}.`, go: 'insights' });
    const soon = P.fromDay(P.toDay(App.today) + 2);
    const cur = App.current;
    if (cur) for (const it of App.periodItems(cur)) if (it.kind === 'bill' && !it.b.setAside && it.b.payOn <= soon && !App.isDone(it.key)) list.push({ level: 'warn', icon: 'clock', text: `${it.name} (${money(it.b.partial ? it.b.total : it.amount)}) is due ${U.relDay(it.b.payOn, App.today)}.`, go: 'home' });
    const mo = App.monthOutlook();
    for (const [c, lim] of Object.entries(d.budgets || {})) { const sp = mo.byCat[c] || 0; if (sp > lim) list.push({ level: 'warn', icon: 'wallet', text: `${c} is ${money(sp - lim, { round: true })} over its monthly limit.`, go: 'spending' }); }
    if (st.bankDate && U.daysBetween(st.bankDate, App.today) > 14) list.push({ level: 'info', icon: 'piggy', text: `Bank balance last updated ${fdate(st.bankDate)}. Update it to keep the plan accurate.`, action: 'bank' });
    if (!st.bankDate && d.incomes.length && !d.sample) list.push({ level: 'info', icon: 'piggy', text: 'Add your bank balance so the plan starts from what you really have.', action: 'bank' });
    return list;
  };
  App.showAlerts = function () {
    const list = App.alerts();
    const s = U.sheet({ title: 'Alerts', body: list.length ? `<div class="list">${list.map((a, i) => `<button class="item alert-item ${a.level}" data-a="${i}"><span class="avatar sm">${icon(a.icon, 18)}</span><div class="main-col small">${esc(a.text)}</div>${icon('right', 16)}</button>`).join('')}</div>` : `<div class="empty">${icon('check', 26)}<p>All good. Nothing needs attention.</p></div>` });
    s.el.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => { const a = list[+b.dataset.a]; s.close(); if (a.action === 'bank') App.editBank(); else App.go(a.go); }; });
  };
  App.updateBell = function () {
    const n = App.alerts().filter((a) => a.level !== 'info').length;
    $$('.bell-count').forEach((el) => { el.textContent = n; el.hidden = !n; });
  };
  /** Safe-to-spend numbers for the current pay period. */
  App.pocket = function () {
    const p = App.current;
    if (!p) return null;
    const spent = App.spentBetween(p.date, p.endDate);
    const remaining = p.free - spent;
    const daysLeft = Math.max(1, U.daysBetween(App.today, p.endDate) + 1);
    const next = App.plan.periods[App.plan.periods.indexOf(p) + 1];
    return { period: p, spent, remaining, daysLeft, perDay: remaining / daysLeft, next, pct: p.free > 0 ? spent / p.free : 1 };
  };
  App.periodItems = function (p) {
    const items = [];
    for (const b of p.bills) items.push({ key: b.key, kind: 'bill', name: b.name, amount: b.amount, date: b.setAside ? p.date : b.payOn, b, debtId: b.debtId });
    for (const g of p.goals) items.push({ key: g.key, kind: 'goal', name: g.name, amount: g.amount, date: p.date, g, goalId: g.id === 'debt-extra' ? null : g.id, debtId: g.debtId });
    items.sort((x, y) => x.date.localeCompare(y.date) || x.kind.localeCompare(y.kind));
    return items;
  };
  App.isDone = (key) => !!App.data.checks[key];

  // ---------- month view ----------
  const mKey = (d) => d.slice(0, 7);
  App.paydaysIn = function (inc, month) {
    try { return P.nextDates(inc, month + '-01', 8, inc.weekend).filter((d) => mKey(d) === month); } catch { return []; }
  };
  App.typical = (inc) => P.typicalPay(inc, App.data.paydayEntries, P.toDay(App.today));
  /** How much a goal takes in a given month (what you set, not how it is split across paychecks). */
  App.goalMonthly = function (g, month) {
    const pays = App.data.incomes.flatMap((inc) => App.paydaysIn(inc, month).map(() => App.typical(inc).amount));
    if (g.mode === 'perPaycheck') return +g.amount * pays.length;
    if (g.mode === 'percent') return pays.reduce((s, v) => s + v, 0) * (+g.amount || 0) / 100;
    if (g.mode === 'target') {
      if (!g.targetDate || mKey(g.targetDate) < month) return 0;
      const [y1, m1] = month.split('-').map(Number), [y2, m2] = g.targetDate.split('-').map(Number);
      const n = (y2 - y1) * 12 + (m2 - m1) + 1;
      const tot = (App.plan.periods.filter((p) => mKey(p.date) === month).flatMap((p) => p.goals).filter((x) => x.id === g.id).reduce((s, x) => s + x.amount, 0));
      return tot || Math.max(0, (+g.amount || 0) - (+g.saved || 0)) / Math.max(1, n);
    }
    return +g.amount || 0;
  };
  /** Everything expected in a calendar month: income, bills, goals, spending and budgets. */
  App.monthOutlook = function (month = mKey(App.today)) {
    const d = App.data;
    const a = P.toDay(month + '-01'), b = P.toDay(month + '-' + String(P.daysInMonth(+month.slice(0, 4), +month.slice(5, 7))).padStart(2, '0'));
    const bills = [];
    for (const e of d.expenses) for (const day of P.occurrences(e, a, b)) if (day >= a && day <= b) bills.push({ name: e.name, amount: +e.amount || 0, date: P.fromDay(day), category: e.category || 'Other' });
    for (const x of d.debts) if (+x.balance > 0 && +x.minPayment > 0) { const day = Math.min(+x.dueDay || 1, b - a + 1); bills.push({ name: x.name, amount: Math.min(+x.minPayment, +x.balance), date: P.fromDay(a + day - 1), category: 'Debt' }); }
    bills.sort((x, y) => x.date.localeCompare(y.date));
    const goals = d.goals.map((g) => ({ name: g.name, kind: g.kind, g, amount: App.goalMonthly(g, month) })).filter((g) => g.amount > 0.5);
    if (+d.settings.debtExtra > 0 && d.debts.some((x) => +x.balance > 0)) goals.push({ name: 'Extra debt payment', kind: 'debt', amount: +d.settings.debtExtra });
    const income = d.incomes.reduce((s, inc) => s + App.paydaysIn(inc, month).length * App.typical(inc).amount, 0);
    const spentList = d.transactions.filter((t) => mKey(t.date) === month);
    const spent = spentList.reduce((s, t) => s + (+t.amount || 0), 0);
    const byCat = {};
    for (const t of spentList) byCat[t.category || 'Other'] = (byCat[t.category || 'Other'] || 0) + +t.amount;
    const billsTotal = bills.reduce((s, x) => s + x.amount, 0), goalsTotal = goals.reduce((s, x) => s + x.amount, 0);
    const stillDue = bills.filter((x) => x.date >= App.today).reduce((s, x) => s + x.amount, 0);
    return { month, bills, goals, income, spent, byCat, billsTotal, goalsTotal, total: billsTotal + goalsTotal, stillDue };
  };
  /** Total planned for a goal in the month of a pay period (for "x of y this month"). */
  App.goalMonthPlanned = function (goalId, month) {
    return App.plan.periods.filter((p) => mKey(p.date) === month).flatMap((p) => p.goals).filter((x) => x.id === goalId).reduce((s, x) => s + x.amount, 0);
  };

  App.editBudgets = function () {
    const cats = F.CATEGORIES.filter(([c]) => !['Housing', 'Utilities', 'Insurance', 'Debt', 'Phone & Internet', 'Subscriptions'].includes(c));
    U.formSheet({
      title: 'Monthly spending limits', saveText: 'Save',
      intro: 'Leave empty for no limit.',
      fields: cats.map(([c, e]) => ({ k: c, label: `${e} ${c}`, type: 'money', half: true })),
      values: { ...App.data.budgets },
      onSave: (v) => { const b = {}; for (const [k, x] of Object.entries(v)) if (+x > 0) b[k] = +x; App.data.budgets = b; App.commit(); U.toast('Limits saved'); },
    });
  };
  App.exportSpendingCSV = function () {
    const rows = [['Date', 'Amount', 'Category', 'Note'], ...[...App.data.transactions].sort((a, b) => a.date.localeCompare(b.date)).map((t) => [t.date, t.amount, t.category, t.note || ''])];
    const csv = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
    shareOrDownload(`purchases-${App.today}.csv`, csv, 'text/csv');
  };

  /** Tick or untick a bill/transfer. Ticking a goal transfer adds to the goal; a debt payment lowers the balance. */
  App.toggleCheck = function (item) {
    const data = App.data;
    const rec = data.checks[item.key];
    if (rec) {
      if (rec.goalId) { const g = data.goals.find((x) => x.id === rec.goalId); if (g) g.saved = Math.max(0, (+g.saved || 0) - rec.amount); }
      if (rec.debtId) { const d = data.debts.find((x) => x.id === rec.debtId); if (d) d.balance = Math.round(((+d.balance || 0) + rec.principal) * 100) / 100; }
      delete data.checks[item.key];
      App.commit();
      return;
    }
    const r = { at: App.today, amount: item.amount, period: item.key.split('|').pop() };
    if (item.goalId) { const g = data.goals.find((x) => x.id === item.goalId); if (g) { g.saved = Math.round(((+g.saved || 0) + item.amount) * 100) / 100; r.goalId = g.id; } }
    if (item.debtId) {
      const d = data.debts.find((x) => x.id === item.debtId);
      if (d) {
        const interest = item.kind === 'bill' ? (+d.balance || 0) * (+d.apr || 0) / 1200 : 0;
        const principal = Math.min(+d.balance || 0, Math.max(0, item.amount - interest));
        d.balance = Math.round(((+d.balance || 0) - principal) * 100) / 100;
        r.debtId = d.id; r.principal = principal;
      }
    }
    data.checks[item.key] = r;
    App.commit();
    const msg = item.goalId ? `${money(item.amount)} added to ${item.name}` : item.debtId ? `Payment recorded · ${item.name}` : `${item.name} marked as paid`;
    U.toast(msg, { action: 'Undo', onAction: () => App.toggleCheck(item) });
  };

  App.commit = function () { App.save(); App.recompute(); App.render(); };

  /** Delete with undo. */
  App.remove = function (arr, id, label) {
    const snap = JSON.stringify(App.data);
    const list = App.data[arr];
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return;
    list.splice(i, 1);
    App.commit();
    U.toast(`${label || 'Item'} deleted`, { action: 'Undo', onAction: () => { App.data = normalize(JSON.parse(snap)); App.commit(); } });
  };
  function upsert(arr, item, values, extra = {}) {
    delete App.data.sample;
    if (item && item.id) Object.assign(App.data[arr].find((x) => x.id === item.id), values);
    else App.data[arr].push({ id: U.uid(), ...values, ...extra });
    App.commit();
  }

  // ---------- editors ----------
  const isWeekly = (v) => v.schedType === 'everyNWeeks' || v.schedType === 'weekly';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  App.MONTHS = MONTHS;
  App.describeSchedule = function (x) {
    switch (x.schedType) {
      case 'weekly': return 'Every week';
      case 'everyNWeeks': return `Every ${x.every || 2} weeks`;
      case 'semimonthly': return `${U.ordinal(x.day || 15)} & ${+x.day2 >= 31 ? 'last day' : U.ordinal(x.day2 || 31)} monthly`;
      case 'monthly': return `Monthly on the ${+x.day >= 31 ? 'last day' : U.ordinal(x.day || 1)}`;
      case 'yearly': return `Yearly on ${MONTHS[(+x.month || 1) - 1]} ${x.day || 1}`;
      case 'once': return `Once on ${fdate(x.date, { year: true })}`;
      default: return '';
    }
  };
  App.describeFlex = (x) => (x.flexMode === 'window' ? `${x.before || 0}d early – ${x.after || 0}d late` : x.flexMode === 'month' ? 'Any time that month' : 'Exact date');
  const nextList = (v, weekend) => {
    try { return P.nextDates(v, App.today, 3, weekend).map((d) => fdate(d, { weekday: true })).join(' · '); } catch { return ''; }
  };

  const incomeFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Main job' },
    { k: 'amount', label: 'Take-home pay', type: 'money', required: true, big: true, autofocus: true, help: 'What lands in your account after taxes. If it changes, log the exact amount on payday.' },
    { k: 'schedType', label: 'Paid', type: 'segmented', options: [['weekly', 'Weekly'], ['everyNWeeks', 'Every 2+ weeks'], ['semimonthly', 'Twice a month'], ['monthly', 'Monthly']] },
    { k: 'every', label: 'Every', numeric: true, options: [[2, '2 weeks'], [3, '3 weeks'], [4, '4 weeks']], show: (v) => v.schedType === 'everyNWeeks' },
    { k: 'anchor', label: 'A payday date', type: 'date', required: true, show: isWeekly },
    { k: 'day', label: (v) => (v.schedType === 'semimonthly' ? 'First payday' : 'Payday (day of month)'), type: 'number', min: 1, max: 31, half: true, show: (v) => ['monthly', 'semimonthly'].includes(v.schedType) },
    { k: 'day2', label: 'Second payday (31 = last day)', type: 'number', min: 1, max: 31, half: true, show: (v) => v.schedType === 'semimonthly' },
    { k: 'weekend', label: 'Weekend payday moves to', type: 'segmented', options: [['before', 'Friday'], ['after', 'Monday'], ['none', 'No change']] },
  ];
  App.editIncome = function (item) {
    U.formSheet({
      title: item ? 'Edit income' : 'Add income', fields: incomeFields,
      values: item ? { ...item } : { name: 'Paycheck', amount: '', schedType: 'everyNWeeks', every: 2, anchor: App.today, day: 15, day2: 31, weekend: 'before' },
      preview: (v) => (v.amount > 0 ? `Next: <b>${nextList(v, v.weekend)}</b> · ≈ ${money(v.amount * P.monthlyFactor(v), { round: true })}/mo` : ''),
      onSave: (v) => { upsert('incomes', item, v); U.toast(item ? 'Income updated' : 'Income added'); },
      onDelete: item ? () => App.remove('incomes', item.id, item.name) : null,
    });
  };

  const billFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Rent', half: true, autofocus: true },
    { k: 'amount', label: 'Amount', type: 'money', required: true, half: true },
    { k: 'category', label: 'Category', type: 'category', def: 'Other' },
    { k: 'schedType', label: 'Repeats', type: 'segmented', options: [['monthly', 'Monthly'], ['weekly', 'Weekly'], ['everyNWeeks', 'Every N weeks'], ['semimonthly', 'Twice a month'], ['yearly', 'Yearly'], ['once', 'Once']] },
    { k: 'day', label: (v) => (v.schedType === 'semimonthly' ? 'First due day' : 'Due day'), type: 'number', min: 1, max: 31, half: true, show: (v) => ['monthly', 'yearly', 'semimonthly'].includes(v.schedType) },
    { k: 'day2', label: 'Second due day', type: 'number', min: 1, max: 31, half: true, show: (v) => v.schedType === 'semimonthly' },
    { k: 'month', label: 'Month', type: 'select', half: true, options: MONTHS.map((m, i) => [i + 1, m]), show: (v) => v.schedType === 'yearly' },
    { k: 'every', label: 'Every N weeks', min: 1, half: true, show: (v) => v.schedType === 'everyNWeeks' },
    { k: 'anchor', label: 'A due date', type: 'date', required: true, half: true, show: isWeekly },
    { k: 'date', label: 'Due date', type: 'date', required: true, show: (v) => v.schedType === 'once' },
    { k: 'flexMode', label: 'Pay date', type: 'segmented', options: [['exact', 'Exact'], ['window', 'Few days ±'], ['month', 'Any time in month']], help: 'Flexible bills let the planner pick the paycheck that keeps your spending money even.' },
    { k: 'before', label: 'Days early OK', type: 'number', min: 0, half: true, show: (v) => v.flexMode === 'window' },
    { k: 'after', label: 'Days late OK', type: 'number', min: 0, half: true, show: (v) => v.flexMode === 'window' },
    { k: 'split', label: 'Save up for it', type: 'toggle', help: 'Splits it across earlier paychecks so one payday doesn’t take the whole hit. Good for rent and yearly bills.' },
  ];
  App.editBill = function (item) {
    U.formSheet({
      title: item ? 'Edit bill' : 'Add a bill', fields: billFields,
      values: item ? { ...item } : { name: '', amount: '', category: 'Other', schedType: 'monthly', day: 1, day2: 15, month: 1, every: 2, anchor: App.today, flexMode: 'exact', before: 5, after: 0, split: false },
      preview: (v) => {
        if (!(v.amount > 0)) return '';
        const nx = nextList(v);
        const f = P.monthlyFactor(v);
        return `${nx ? `Next: <b>${nx}</b>` : ''}${f && f !== 1 ? ` · ≈ ${money(v.amount * f, { round: true })}/mo` : ''}`;
      },
      onSave: (v) => { upsert('expenses', item, v); U.toast(item ? 'Bill updated' : 'Bill added'); },
      onDelete: item ? () => App.remove('expenses', item.id, item.name) : null,
    });
  };

  const STRATEGIES = [
    ['auto', 'Smart (recommended)'], ['even', 'Split evenly'],
    ['first', 'First paycheck of the month'], ['last', 'Last paycheck of the month'], ['largest', 'Biggest paycheck'],
  ];
  App.STRATEGIES = STRATEGIES;
  const goalFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Emergency fund', autofocus: true },
    { k: 'kind', label: 'Type', type: 'segmented', options: [['savings', '🏦 Savings'], ['investing', '📈 Investing']] },
    { k: 'mode', label: 'Save', type: 'segmented', options: [['monthly', 'Per month'], ['perPaycheck', 'Per paycheck'], ['percent', '% of pay'], ['target', 'Total by date']] },
    { k: 'amount', label: (v) => (v.mode === 'target' ? 'Target total' : v.mode === 'perPaycheck' ? 'Amount per paycheck' : 'Amount per month'), type: 'money', half: true, required: true, show: (v) => v.mode !== 'percent' },
    { k: 'pct', label: 'Percent', type: 'percent', half: true, required: true, show: (v) => v.mode === 'percent' },
    { k: 'targetDate', label: 'Target date', type: 'date', half: true, required: true, show: (v) => v.mode === 'target' },
    { k: 'saved', label: 'Already saved', type: 'money', half: true },
    { k: 'goalTarget', label: 'Goal total (optional)', type: 'money', half: true, show: (v) => v.mode !== 'target' },
    { k: 'strategy', label: 'From which paychecks', type: 'select', options: STRATEGIES, help: 'Smart picks the paychecks that keep your spending money most even.', show: (v) => v.mode === 'monthly' || v.mode === 'target' },
    { k: 'emergency', label: 'Emergency fund', type: 'toggle', show: (v) => v.kind === 'savings' },
  ];
  App.editGoal = function (item) {
    const values = item ? { ...item, pct: item.mode === 'percent' ? item.amount : '' } : { name: '', kind: 'savings', mode: 'monthly', amount: '', pct: 10, saved: 0, goalTarget: '', strategy: 'auto', targetDate: P.fromDay(P.addMonths(P.toDay(App.today), 6)), emergency: false };
    U.formSheet({
      title: item ? 'Edit goal' : 'New goal', fields: goalFields, values,
      preview: (v) => {
        if (v.mode === 'target' && v.amount > 0 && v.targetDate) {
          const months = Math.max(1, Math.round(U.daysBetween(App.today, v.targetDate) / 30.44));
          const need = Math.max(0, v.amount - (+v.saved || 0));
          return `≈ <b>${money(need / months, { round: true })}/mo</b> for ${months} month${months > 1 ? 's' : ''}`;
        }
        if (v.mode === 'monthly' && v.amount > 0) return `${money(v.amount * 12, { round: true })}/year`;
        return '';
      },
      onSave: (v) => {
        if (v.mode === 'percent') v.amount = v.pct;
        delete v.pct;
        upsert('goals', item, v);
        U.toast(item ? 'Goal updated' : 'Goal created');
      },
      onDelete: item ? () => App.remove('goals', item.id, item.name) : null,
    });
  };
  App.adjustGoal = function (g) {
    U.formSheet({
      title: `Update ${g.name}`, saveText: 'Save balance', 
      fields: [{ k: 'saved', label: 'How much is saved so far?', type: 'money', big: true, autofocus: true }], values: { saved: g.saved },
      onSave: (v) => { g.saved = +v.saved || 0; App.commit(); U.toast('Balance updated'); },
    });
  };

  const debtFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Credit card', autofocus: true },
    { k: 'balance', label: 'Current balance', type: 'money', required: true, half: true },
    { k: 'apr', label: 'APR', type: 'percent', half: true },
    { k: 'minPayment', label: 'Minimum / month', type: 'money', required: true, half: true },
    { k: 'dueDay', label: 'Due day', type: 'number', min: 1, max: 31, half: true },
  ];
  App.editDebt = function (item) {
    U.formSheet({
      title: item ? 'Edit debt' : 'Add a debt', fields: debtFields,
      values: item ? { ...item } : { name: '', balance: '', apr: '', minPayment: '', dueDay: 15 },
      
      preview: (v) => {
        if (!(v.balance > 0 && v.minPayment > 0)) return '';
        const r = F.simulateDebts([{ id: 'x', name: v.name, balance: v.balance, apr: v.apr, minPayment: v.minPayment }], 0, 'minimum', App.today);
        if (r.stalled) return '⚠️ Minimum doesn’t cover the interest.';
        return `Minimums only: paid off in <b>${Math.floor(r.months / 12) ? Math.floor(r.months / 12) + 'y ' : ''}${r.months % 12}m</b>, ${money(r.totalInterest, { round: true })} interest`;
      },
      onSave: (v) => { upsert('debts', item, v, { startBalance: v.balance }); U.toast(item ? 'Debt updated' : 'Debt added'); },
      onDelete: item ? () => App.remove('debts', item.id, item.name) : null,
    });
  };

  App.editSpending = function (item, defaults = {}) {
    U.formSheet({
      title: item ? 'Edit purchase' : 'Log spending', saveText: item ? 'Save' : 'Add',
      fields: [
        { k: 'amount', label: 'Amount', type: 'money', required: true, big: true, autofocus: true },
        { k: 'category', label: 'Category', type: 'category', exclude: ['Debt'] },
        { k: 'note', label: 'Note', type: 'text', placeholder: 'What was it?', half: true },
        { k: 'date', label: 'Date', type: 'date', half: true, required: true },
        { k: 'exclude', label: 'Don’t count toward my spending money', type: 'toggle', help: 'For refunds, reimbursable expenses or money moved between your own accounts.' },
      ],
      values: item ? { exclude: false, ...item } : { amount: '', category: 'Dining', note: '', date: App.today, exclude: false, ...defaults },
      preview: (v) => {
        const pk = App.pocket();
        if (!pk || item || !(v.amount > 0) || v.date < pk.period.date || v.date > pk.period.endDate) return '';
        const left = pk.remaining - v.amount;
        return left >= 0 ? `<b>${money(left, { round: true })}</b> left until payday` : `⚠️ <b>${money(-left, { round: true })}</b> over budget`;
      },
      onSave: (v) => { upsert('transactions', item, v); U.toast(item ? 'Purchase updated' : `${money(v.amount)} logged`); },
      onDelete: item ? () => App.remove('transactions', item.id, item.note || 'Purchase') : null,
    });
  };

  App.editPayday = function (item) {
    const opts = [...App.data.incomes.map((i) => [i.id, i.name]), ['', 'Extra / one-off income']];
    U.formSheet({
      title: item ? 'Edit payday' : 'Log a payday', 
      fields: [
        { k: 'amount', label: 'Amount', type: 'money', required: true, big: true, autofocus: true },
        { k: 'date', label: 'Date', type: 'date', required: true, half: true },
        { k: 'incomeId', label: 'Income', type: 'select', options: opts, half: true },
        { k: 'note', label: 'Note', type: 'text', placeholder: 'e.g. overtime, bonus' },
      ],
      values: item ? { ...item } : { amount: App.data.incomes[0]?.amount ?? '', date: App.today, incomeId: App.data.incomes[0]?.id ?? '', note: '' },
      onSave: (v) => { upsert('paydayEntries', item, v); U.toast('Payday logged'); },
      onDelete: item ? () => App.remove('paydayEntries', item.id, 'Payday') : null,
    });
  };

  /** Update the bank balance; the plan restarts from it. */
  App.editBank = function () {
    const st = App.data.settings;
    U.formSheet({
      title: 'Bank balance', saveText: 'Update',
      fields: [{ k: 'bankBalance', label: 'How much is in your bank account right now?', type: 'money', big: true, autofocus: true, required: true,
        help: 'The account your pay goes into. The plan starts from this amount, so it knows exactly where you stand.' }],
      values: { bankBalance: st.bankBalance },
      onSave: (v) => { st.bankBalance = +v.bankBalance || 0; st.bankDate = App.today; delete App.data.sample; App.commit(); U.toast('Bank balance updated'); },
    });
  };

  /** On or after payday, ask once what actually arrived. */
  App.checkPayday = function () {
    const d = App.data, st = d.settings;
    if (d.sample || !d.incomes.length || App.paydayAsked) return;
    const from = st.payPromptFrom > P.fromDay(P.toDay(App.today) - 21) ? st.payPromptFrom : P.fromDay(P.toDay(App.today) - 21);
    let best = null;
    for (const inc of d.incomes) {
      let dates = [];
      try { dates = P.nextDates(inc, from, 6, inc.weekend); } catch { /* ignore */ }
      for (const day of dates) {
        if (day > App.today || day < from) continue;
        const logged = d.paydayEntries.some((e) => e.incomeId === inc.id && Math.abs(U.daysBetween(e.date, day)) <= 4);
        const skipped = (st.paySkipped || []).includes(`${inc.id}|${day}`);
        if (!logged && !skipped && (!best || day > best.day)) best = { inc, day };
      }
    }
    if (!best) return;
    App.paydayAsked = true;
    const { inc, day } = best;
    const prev = App.plan.periods.filter((p) => p.endDate < day).pop();
    const leftover = prev ? Math.floor(prev.free - App.spentBetween(prev.date, prev.endDate)) : 0;
    const goalOpts = d.goals.filter((g) => g.kind !== 'debt').map((g) => [g.id, `Move it to ${g.name}`]);
    const s = U.formSheet({
      title: '💰 Payday!', saveText: 'Save',
      intro: `${esc(inc.name)} · ${fdate(day, { weekday: true })}`,
      fields: [
        { k: 'amount', label: 'How much did you take home?', type: 'money', big: true, autofocus: true, required: true },
        { k: 'bank', label: 'Bank balance now (optional)', type: 'money', help: 'Keeps the plan in line with your real account.' },
        ...(leftover >= 5 && goalOpts.length ? [{ k: 'sweep', label: `You have ${money(leftover)} left from last paycheck 🎉`, type: 'select', options: [['', 'Keep it for spending'], ...goalOpts] }] : []),
      ],
      values: { amount: App.typical(inc).amount, bank: '', sweep: '' },
      onSave: (v) => {
        d.paydayEntries.push({ id: U.uid(), incomeId: inc.id, date: day, amount: +v.amount });
        const sg = v.sweep && d.goals.find((g) => g.id === v.sweep);
        if (sg) sg.saved = Math.round(((+sg.saved || 0) + leftover) * 100) / 100;
        if (v.bank !== '' && v.bank != null && !isNaN(+v.bank) && +v.bank >= 0 && String(v.bank).trim() !== '') { st.bankBalance = +v.bank; st.bankDate = App.today; }
        App.commit();
        U.toast(`${money(v.amount)} logged`);
      },
    });
    if (s && s.foot) {
      const skip = document.createElement('button');
      skip.className = 'btn ghost'; skip.textContent = 'Didn’t get paid';
      skip.onclick = () => { st.paySkipped = [...(st.paySkipped || []), `${inc.id}|${day}`].slice(-20); App.save(); s.close(); };
      s.foot.firstElementChild.replaceWith(skip);
      const c = s.foot.querySelector('[data-cancel]'); if (c) c.textContent = 'Later';
    }
  };

  App.quickAdd = function () {
    const s = U.sheet({
      title: 'Add',
      body: `<div class="tiles">
        ${[['spend', 'wallet', 'Spending'], ['bill', 'receipt', 'Bill'], ['goal', 'target', 'Goal'], ['income', 'cash', 'Income'],
          ['debt', 'card', 'Debt'], ['payday', 'check', 'Payday'], ['bank', 'piggy', 'Bank balance'], ['budget', 'target', 'Spending limits'], ['afford', 'calc', 'Can I afford it?'], ['import', 'upload', 'Bank CSV']]
          .map(([k, ic, t]) => `<button class="tile compact" data-k="${k}"><span class="avatar sm accent">${icon(ic, 18)}</span><strong>${t}</strong></button>`).join('')}
      </div>`,
    });
    s.el.querySelectorAll('[data-k]').forEach((b) => {
      b.onclick = () => {
        s.close();
        ({ spend: () => App.editSpending(), bill: () => App.editBill(), goal: () => App.editGoal(), income: () => App.editIncome(), debt: () => App.editDebt(),
          payday: () => App.editPayday(), bank: () => App.editBank(), budget: () => App.editBudgets(), afford: () => App.go('insights', { afford: true }), import: () => App.importCSV() })[b.dataset.k]();
      };
    });
  };

  // ---------- files ----------
  async function shareOrDownload(name, text, type) {
    if (App.isNative() && App.nativeInbox) { try { await App.nativeInbox.shareFile({ name, text }); return; } catch (err) { /* fall through */ } }
    try {
      const file = new File([text], name, { type });
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (err) { if (err && err.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  App.exportBackup = () => shareOrDownload(`paycheck-planner-${App.today}.json`, JSON.stringify(App.data, null, 2), 'application/json');
  App.exportICS = () => shareOrDownload('paycheck-planner.ics', F.toICS(App.plan, App.data.settings.currency), 'text/calendar');
  function pickFile(accept) {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = accept;
      inp.onchange = () => resolve(inp.files[0] || null);
      inp.click();
    });
  }
  App.importBackup = async function () {
    const f = await pickFile('application/json,.json');
    if (!f) return;
    try {
      const d = normalize(JSON.parse(await f.text()));
      if (!(await U.confirmBox('Replace all current data with this backup?', { okText: 'Restore', danger: false }))) return;
      App.data = d; App.commit(); U.toast('Backup restored');
    } catch (err) { U.toast('That file is not a valid backup', { kind: 'warn' }); }
  };
  /** Finds purchases that repeat about monthly at a similar amount (likely bills or subscriptions). */
  App.detectRecurring = function (txs) {
    const groups = {};
    for (const t of txs) { const k = String(t.note || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 14); if (k.length >= 3) (groups[k] = groups[k] || []).push(t); }
    const have = App.data.expenses.map((e) => String(e.name).toLowerCase().replace(/[^a-z]/g, '').slice(0, 14));
    const out = [];
    for (const [k, list] of Object.entries(groups)) {
      if (list.length < 2 || have.some((h) => h && (k.includes(h) || h.includes(k)))) continue;
      list.sort((a, b) => a.date.localeCompare(b.date));
      const gaps = list.slice(1).map((t, i) => U.daysBetween(list[i].date, t.date));
      if (!gaps.every((g) => g >= 25 && g <= 38)) continue;
      const amts = list.map((t) => +t.amount).sort((a, b) => a - b);
      const med = amts[Math.floor(amts.length / 2)];
      if (!amts.every((a) => Math.abs(a - med) <= Math.max(1, med * 0.1))) continue;
      const last = list[list.length - 1];
      out.push({ name: (last.note || '').replace(/\s{2,}/g, ' ').trim().slice(0, 40), amount: med, category: last.category === 'Other' ? 'Subscriptions' : last.category, day: +last.date.slice(8) });
    }
    return out;
  };

  App.importCSV = async function () {
    const f = await pickFile('.csv,text/csv,text/plain');
    if (!f) return;
    const res = F.importTransactions(await f.text());
    if (res.error) { U.toast(res.error, { kind: 'warn', ms: 5000 }); return; }
    const have = new Set(App.data.transactions.map((t) => `${t.date}|${t.amount}|${t.note}`));
    const fresh = res.items.filter((t) => !have.has(`${t.date}|${t.amount}|${t.note}`));
    const recur = App.detectRecurring([...App.data.transactions, ...fresh]);
    const s = U.sheet({
      title: 'Import purchases', wide: true,
      body: `<p class="muted"><b>${fresh.length}</b> new purchase${fresh.length === 1 ? '' : 's'}${res.items.length > fresh.length ? ` · ${res.items.length - fresh.length} already added` : ''}</p>
        ${recur.length ? `<div class="sub-head">${icon('repeat', 15)} Looks like repeating bills</div><div class="list">${recur.map((r, i) => `<label class="item"><input type="checkbox" class="switch" data-rec="${i}" checked><div class="main-col"><div class="title">${esc(r.name)}</div><div class="meta">monthly around the ${U.ordinal(r.day)}</div></div><div class="amt">${money(r.amount)}</div></label>`).join('')}</div><div class="sub-head">Purchases</div>` : ''}
        <div class="list" style="max-height:45vh;overflow:auto">${fresh.slice(0, 200).map((t) => `<div class="item"><span class="avatar sm">${F.emojiFor(t.category)}</span><div class="main-col"><div class="title">${esc(t.note || t.category)}</div><div class="meta">${fdate(t.date, { year: true })} · ${esc(t.category)}</div></div><div class="amt">${money(t.amount)}</div></div>`).join('') || '<div class="empty">Nothing new to import.</div>'}</div>`,
      footer: true,
    });
    s.foot.innerHTML = `<span></span><div class="row-end"><button class="btn" data-c>Cancel</button><button class="btn primary" data-ok ${fresh.length || recur.length ? '' : 'disabled'}>Import ${fresh.length}</button></div>`;
    $('[data-c]', s.el).onclick = s.close;
    $('[data-ok]', s.el).onclick = () => {
      const picks = recur.filter((_, i) => { const c = s.el.querySelector(`[data-rec="${i}"]`); return c && c.checked; });
      for (const r of picks) App.data.expenses.push({ id: U.uid(), name: r.name, amount: r.amount, category: r.category, schedType: 'monthly', day: r.day, flexMode: 'exact', split: false });
      // purchases that are now bills shouldn't also count as spending
      const keys = picks.map((r) => r.name.toLowerCase().replace(/[^a-z]/g, '').slice(0, 14));
      for (const t of fresh) App.data.transactions.push({ id: U.uid(), ...t, exclude: keys.includes(String(t.note || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 14)) || undefined });
      s.close(); App.commit(); U.toast(`${fresh.length} purchases imported${picks.length ? ` · ${picks.length} bill${picks.length > 1 ? 's' : ''} added` : ''}`);
    };
  };

  // ---------- onboarding ----------
  const BILL_TEMPLATES = [
    ['🏠', 'Rent', 'Housing', 1200, 1, true], ['💡', 'Electricity', 'Utilities', 90, 15], ['📱', 'Phone', 'Phone & Internet', 60, 20],
    ['🌐', 'Internet', 'Phone & Internet', 60, 10], ['🚗', 'Car payment', 'Transport', 350, 15], ['🛡️', 'Car insurance', 'Insurance', 120, 5],
    ['🛒', 'Groceries', 'Groceries', 100, 'weekly'], ['📺', 'Streaming', 'Subscriptions', 15, 8], ['🏋️', 'Gym', 'Health', 40, 1],
  ];
  App.onboarding = function () {
    const st = { step: 0, income: { name: 'Paycheck', amount: '', schedType: 'everyNWeeks', every: 2, anchor: App.today, day: 15, day2: 31, weekend: 'before' }, balance: '', bills: [], goals: { ef: { on: true, amount: 200 }, inv: { on: false, pct: 10 }, trip: { on: false, amount: 1500 } } };
    const s = U.sheet({ title: 'Welcome', wide: true, body: '<div data-w></div>', footer: true });
    const host = $('[data-w]', s.el);
    let incomeForm = null;
    const STEPS = 5;
    const steps = () => `<div class="wizard-steps">${Array.from({ length: STEPS }, (_, i) => `<span class="${i < st.step ? 'on' : ''}"></span>`).join('')}</div>`;
    const readBills = () => {
      host.querySelectorAll('.quick-row[data-row]').forEach((row, i) => {
        const b = st.bills[i];
        b.name = row.querySelector('[data-f=name]').value;
        b.amount = +row.querySelector('[data-f=amount]').value || 0;
        const d = row.querySelector('[data-f=day]'); if (d) b.day = +d.value || 1;
      });
    };
    function paint() {
      const foot = s.foot;
      if (st.step === 0) {
        s.setTitle('');
        host.innerHTML = `<div class="welcome"><div class="logo-mark">${icon('wallet', 32)}</div><h2>Plan your paychecks</h2>
          <p class="muted">4 quick steps.</p>
          <div class="feature-list">
            <div>${icon('check')}<span>What’s safe to spend each day</span></div>
            <div>${icon('check')}<span>Bills and savings split across paychecks</span></div>
            <div>${icon('check')}<span>Goals and debt payoff</span></div>
            <div>${icon('lock')}<span>Stays on your ${STANDALONE ? 'phone' : 'computer'}</span></div>
          </div></div>`;
        foot.innerHTML = `<button class="btn ghost" data-sample>Try sample data</button><button class="btn primary" data-next>Start ${icon('arrow', 16)}</button>`;
        $('[data-sample]', s.el).onclick = () => { App.data = sampleData(); s.close(); App.commit(); U.toast('Sample data loaded'); };
      } else if (st.step === 1) {
        s.setTitle('How do you get paid?');
        host.innerHTML = steps() + '<div data-f></div>';
        incomeForm = U.form($('[data-f]', host), incomeFields.filter((f) => f.k !== 'name'), st.income, {
          preview: (v) => (v.amount > 0 ? `Next paydays: <b>${nextList(v, v.weekend)}</b>` : ''),
        });
      } else if (st.step === 2) {
        s.setTitle('Where you stand');
        host.innerHTML = steps() + '<div data-f></div>';
        incomeForm = U.form($('[data-f]', host), [{ k: 'balance', label: 'How much is in your bank account right now?', type: 'money', big: true, autofocus: true, help: 'The account your pay goes into. If you were paid today and it has arrived, include it.' }], { balance: st.balance });
      } else if (st.step === 3) {
        s.setTitle('Your bills');
        host.innerHTML = `${steps()}<p class="muted">Tap to add, then set amount and due day.</p>
          <div class="tmpl">${BILL_TEMPLATES.map((t, i) => `<button class="cat" data-t="${i}"><span class="emo">${t[0]}</span>${t[1]}</button>`).join('')}<button class="cat" data-t="custom"><span class="emo">➕</span>Other</button></div>
          ${st.bills.length ? '<div class="quick-row tiny muted" style="margin-bottom:2px"><span></span><span>Name</span><span>Amount</span><span>Due day</span><span></span></div>' : ''}
          ${st.bills.map((b) => `<div class="quick-row" data-row><span class="emo" style="font-size:20px;text-align:center">${b.emoji}</span>
            <input data-f="name" value="${esc(b.name)}"><div class="affix"><span>${esc(App.data.settings.currency)}</span><input data-f="amount" type="number" inputmode="decimal" value="${b.amount}"></div>
            ${b.schedType === 'weekly' ? '<span class="small muted">weekly</span>' : `<input data-f="day" type="number" min="1" max="31" value="${b.day}">`}
            <button class="icon-btn" data-rm aria-label="Remove">${icon('x', 18)}</button></div>`).join('') || ''}`;
        host.querySelectorAll('[data-t]').forEach((b) => {
          b.onclick = () => {
            readBills();
            const t = b.dataset.t === 'custom' ? ['📦', '', 'Other', '', 1] : BILL_TEMPLATES[+b.dataset.t];
            st.bills.push({ emoji: t[0], name: t[1], category: t[2], amount: t[3], day: t[4] === 'weekly' ? 1 : t[4], schedType: t[4] === 'weekly' ? 'weekly' : 'monthly', split: !!t[5] });
            paint();
          };
        });
        host.querySelectorAll('[data-rm]').forEach((b, i) => { b.onclick = () => { readBills(); st.bills.splice(i, 1); paint(); }; });
      } else if (st.step === 4) {
        s.setTitle('Savings goals');
        const g = st.goals;
        host.innerHTML = `${steps()}
          <div class="stack" style="gap:10px">
            <label class="toggle-row"><span><span class="flabel strong">🛟 Emergency fund</span></span><div class="row"><div class="affix" style="width:130px"><span>${esc(App.data.settings.currency)}</span><input data-g="ef" type="number" value="${g.ef.amount}"></div><span class="small muted">/mo</span><input type="checkbox" class="switch" data-on="ef" ${g.ef.on ? 'checked' : ''}></div></label>
            <label class="toggle-row"><span><span class="flabel strong">📈 Investing</span></span><div class="row"><div class="affix suffix" style="width:100px"><input data-g="inv" type="number" value="${g.inv.pct}"><span>%</span></div><input type="checkbox" class="switch" data-on="inv" ${g.inv.on ? 'checked' : ''}></div></label>
            <label class="toggle-row"><span><span class="flabel strong">✈️ Trip or big purchase</span><span class="help">within 6 months</span></span><div class="row"><div class="affix" style="width:130px"><span>${esc(App.data.settings.currency)}</span><input data-g="trip" type="number" value="${g.trip.amount}"></div><input type="checkbox" class="switch" data-on="trip" ${g.trip.on ? 'checked' : ''}></div></label>
          </div>`;
        host.querySelectorAll('[data-on]').forEach((c) => { c.onchange = () => { g[c.dataset.on].on = c.checked; }; });
        host.querySelectorAll('[data-g]').forEach((inp) => { inp.oninput = () => { const k = inp.dataset.g; if (k === 'inv') g.inv.pct = +inp.value; else g[k].amount = +inp.value; g[k].on = true; host.querySelector(`[data-on=${k}]`).checked = true; }; });
      }
      if (st.step > 0) {
        foot.innerHTML = `<button class="btn ghost" data-back>${icon('left', 16)} Back</button><button class="btn primary" data-next>${st.step === STEPS - 1 ? 'Build my plan' : 'Continue'} ${icon('arrow', 16)}</button>`;
        $('[data-back]', s.el).onclick = () => { if (st.step === 3) readBills(); st.step--; paint(); };
      }
      $('[data-next]', s.el).onclick = next;
    }
    function next() {
      if (st.step === 1) { const v = incomeForm.validate(); if (!v) return; Object.assign(st.income, v); }
      if (st.step === 2) st.balance = incomeForm.values().balance;
      if (st.step === 3) readBills();
      if (st.step === STEPS - 1) return finish();
      st.step++; paint();
    }
    function finish() {
      const hasBank = st.balance !== '' && st.balance != null && !isNaN(+st.balance);
      const d = normalize({ settings: { ...App.data.settings, startingBalance: 0, bankBalance: hasBank ? +st.balance : '', bankDate: hasBank ? App.today : '', payPromptFrom: P.fromDay(P.toDay(App.today) + 1) } });
      d.incomes.push({ id: U.uid(), ...st.income });
      for (const b of st.bills.filter((x) => x.name && x.amount > 0)) {
        d.expenses.push({ id: U.uid(), name: b.name, amount: b.amount, category: b.category, schedType: b.schedType, day: b.day, anchor: App.today, flexMode: 'exact', split: b.split });
      }
      const g = st.goals;
      if (g.ef.on && g.ef.amount > 0) d.goals.push({ id: U.uid(), name: 'Emergency fund', kind: 'savings', mode: 'monthly', amount: g.ef.amount, strategy: 'auto', saved: 0, emergency: true });
      if (g.inv.on && g.inv.pct > 0) d.goals.push({ id: U.uid(), name: 'Investing', kind: 'investing', mode: 'percent', amount: g.inv.pct, saved: 0 });
      if (g.trip.on && g.trip.amount > 0) d.goals.push({ id: U.uid(), name: 'Vacation', kind: 'savings', mode: 'target', amount: g.trip.amount, saved: 0, strategy: 'auto', targetDate: P.fromDay(P.addMonths(P.toDay(App.today), 6)) });
      App.data = d;
      s.close();
      App.go('home');
      App.commit();
      U.toast('Your plan is ready 🎉');
    }
    paint();
  };

  // ---------- AI context ----------
  App.aiContext = function () {
    const { plan, data } = App;
    const pk = App.pocket();
    const lines = [`Today is ${App.today}.`, P.planToText(plan, data, data.settings.currency)];
    if (pk) lines.push('', `CURRENT PAY PERIOD (${pk.period.date} to ${pk.period.endDate}): spending money ${money(pk.period.free)}, already spent ${money(pk.spent)}, remaining ${money(pk.remaining)} for ${pk.daysLeft} days (${money(pk.perDay)}/day).`);
    const recent = data.transactions.filter((t) => t.date >= P.fromDay(P.toDay(App.today) - 30));
    if (recent.length) {
      const byCat = {};
      for (const t of recent) byCat[t.category] = (byCat[t.category] || 0) + +t.amount;
      lines.push('SPENDING LAST 30 DAYS BY CATEGORY: ' + Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${c} ${money(v)}`).join(', '));
    }
    if (data.debts.length) lines.push('DEBTS: ' + data.debts.map((d) => `${d.name} balance ${money(d.balance)} at ${d.apr}% APR, minimum ${money(d.minPayment)}`).join('; ') + `. Extra toward debt: ${money(data.settings.debtExtra || 0)}/month (${data.settings.debtStrategy}).`);
    lines.push('GOAL BALANCES: ' + data.goals.map((g) => `${g.name} ${money(g.saved || 0)}${g.goalTarget ? ' of ' + money(g.goalTarget) : g.mode === 'target' ? ' of ' + money(g.amount) : ''}`).join('; '));
    const h = App.health;
    if (h && h.parts.length) lines.push(`HEALTH SCORE ${h.score}/100 (${h.grade}): ` + h.parts.map((p) => `${p.label} ${p.score}/${p.max} – ${p.detail}`).join('; '));
    return lines.join('\n');
  };

  // ---------- shell ----------
  const NAV = [
    ['', [['home', 'Home', 'home'], ['plan', 'Plan', 'plan'], ['spending', 'Spending', 'wallet'], ['goals', 'Goals', 'target']]],
    ['', [['money', 'Bills & income', 'repeat'], ['insights', 'Reports', 'chart'], ['calendar', 'Calendar', 'calendar'], ['assistant', 'Assistant', 'chat']]],
  ];
  const MAIN_TABS = ['home', 'plan', 'spending', 'goals'];
  const ALIAS = { debts: ['goals', 'goalsTab', 'debts'], income: ['money', 'moneyTab', 'income'], bills: ['money', 'moneyTab', 'bills'] };
  App.NAV = NAV;
  const TITLES = Object.fromEntries(NAV.flatMap(([, items]) => items.map(([id, label]) => [id, label])));
  TITLES.settings = 'Settings';
  App.TITLES = TITLES;

  function buildShell() {
    document.body.innerHTML = `
      <div class="app">
        <aside class="sidebar">
          <div class="logo"><span class="logo-mark">${icon('wallet', 18)}</span>Paycheck Planner</div>
          ${NAV.map(([g, items], gi) => `${gi ? '<div class="nav-sep"></div>' : ''}${items.map(([id, label, ic]) => `<a class="nav-item" href="#/${id}" data-nav="${id}">${icon(ic)}${label}</a>`).join('')}`).join('')}
          <a class="nav-item" href="#/settings" data-nav="settings" style="margin-top:12px">${icon('settings')}Settings</a>
          <div class="sidebar-foot" id="saveState">${icon('lock', 14)} Private &amp; local</div>
        </aside>
        <div class="main">
          <header class="topbar"><div><h1 id="pageTitle"></h1><div class="sub" id="pageSub"></div></div><span class="spacer"></span>
            <button class="icon-btn bell" id="bellBtn" aria-label="Alerts">${icon('bell', 21)}<span class="bell-count" hidden></span></button>
            <button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu">${icon('menu', 22)}</button>
            <button class="btn primary" id="addBtn">${icon('plus', 18)}<span>Add</span></button></header>
          <main class="content" id="page"></main>
        </div>
        <nav class="bottom-nav">
          <button data-nav="home">${icon('home', 22)}Home</button>
          <button data-nav="plan">${icon('plan', 22)}Plan</button>
          <button data-add aria-label="Add"><span class="fab">${icon('plus', 26)}</span></button>
          <button data-nav="spending">${icon('wallet', 22)}Spending</button>
          <button data-nav="goals">${icon('target', 22)}Goals</button>
        </nav>
      </div>`;
    $('#addBtn').onclick = App.quickAdd;
    $('.bottom-nav [data-add]').onclick = App.quickAdd;
    $$('.bottom-nav [data-nav]').forEach((b) => { b.onclick = () => App.go(b.dataset.nav); });
    $('#bellBtn').onclick = App.showAlerts;
    $('#menuBtn').onclick = () => {
      const s = U.sheet({
        title: 'Menu',
        body: `<div class="tiles">${[...NAV.flatMap(([, items]) => items), ['settings', 'Settings', 'settings']].filter(([id]) => !MAIN_TABS.includes(id))
          .map(([id, label, ic]) => `<button class="tile" data-go="${id}"><span class="avatar sm accent">${icon(ic, 18)}</span><strong>${label}</strong></button>`).join('')}</div>`,
      });
      s.el.querySelectorAll('[data-go]').forEach((b) => { b.onclick = () => { s.close(); App.go(b.dataset.go); }; });
    };
  }
  App.applyTheme = function () {
    const t = App.data.settings.theme;
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    else document.documentElement.removeAttribute('data-theme');
  };
  App.go = function (route, opts) {
    App.routeOpts = opts || null;
    if (location.hash !== '#/' + route) location.hash = '#/' + route;
    else App.render();
  };
  App.render = function () {
    if (takeLogLink()) return;
    let r = (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
    if (ALIAS[r]) { App[ALIAS[r][1]] = ALIAS[r][2]; r = ALIAS[r][0]; }
    App.route = App.views[r] ? r : 'home';
    $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === App.route || (App.route === 'settings' && a.dataset.nav === 'settings')));
    App.updateBell();
    $('#pageTitle').textContent = App.route === 'home' ? greeting() : TITLES[App.route];
    $('#pageSub').textContent = App.route === 'home' ? new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : '';
    App.applyTheme();
    const page = $('#page');
    const keep = App.lastRoute === App.route ? window.scrollY : 0;
    page.innerHTML = '';
    App.views[App.route](page, App.routeOpts || {});
    App.routeOpts = null;
    if (App.lastRoute !== App.route) window.scrollTo(0, 0); else window.scrollTo(0, keep);
    App.lastRoute = App.route;
  };
  function greeting() {
    const h = new Date().getHours();
    const n = App.data.settings.name ? `, ${App.data.settings.name}` : '';
    return `${h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'}${n}`;
  }

  // ---------- auto-logging Apple Pay purchases (Shortcuts "Transaction" automation) ----------
  const MERCHANT_HINTS = [
    [/uber ?eats|doordash|grubhub|deliveroo|starbucks|dunkin|coffee|caf[eé]|restaurant|pizza|burger|mcdonald|chipotle|taco|sushi|grill|kitchen|diner|bakery|subway|wendy|kfc|chick|panera|\bbar\b|pub\b/i, 'Dining'],
    [/grocer|supermarket|market|whole foods|trader joe|safeway|kroger|aldi|lidl|publix|wegmans|\bheb\b|food lion|sprouts|albertsons/i, 'Groceries'],
    [/\buber\b|lyft|shell|chevron|exxon|mobil|\bbp\b|\bgas\b|fuel|parking|transit|metro|toll|citgo|valero|76\b/i, 'Transport'],
    [/pharm|cvs|walgreens|rite aid|clinic|dental|doctor|hospital|optical/i, 'Health'],
    [/cinema|movie|theat|steam|playstation|xbox|nintendo|ticket|bowling|museum|concert/i, 'Fun'],
    [/hotel|airbnb|airline|airways|\bdelta\b|united|southwest|jetblue|expedia/i, 'Travel'],
    [/salon|barber|\bspa\b|nails|sephora|ulta/i, 'Personal care'],
    [/\bpet|petco|petsmart|\bvet\b/i, 'Pets'],
    [/amazon|best buy|apple|nike|zara|h&m|target|walmart|costco|ikea|mall|store|shop/i, 'Shopping'],
  ];
  const normMerchant = (m) => String(m || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  /** "$1,234.56", "1.234,56 €", "4,75" → number. */
  App.parseAmount = function (v) {
    if (typeof v === 'number') return Math.abs(v);
    let s = String(v == null ? '' : v).replace(/[^\d.,]/g, '');
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (lc > -1) s = /,\d{1,2}$/.test(s) ? s.replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '') : s.replace(/,/g, '');
    const n = parseFloat(s);
    return isNaN(n) ? NaN : n;
  };
  /** Category for a merchant: whatever you used last time at that merchant, else a keyword guess. */
  App.guessCategory = function (merchant) {
    const key = normMerchant(merchant);
    if (key) {
      const past = App.data.transactions.filter((t) => t.category && normMerchant(t.note) === key).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (past) return past.category;
      for (const [re, cat] of MERCHANT_HINTS) if (re.test(merchant)) return cat;
    }
    return 'Other';
  };
  /** Add one incoming purchase; returns the new transaction, or null if it's invalid or already logged. */
  App.ingestPurchase = function (p) {
    const amount = Math.round(App.parseAmount(p.amount) * 100) / 100;
    if (!(amount > 0)) return null;
    const seen = (App.data.autoSeen = Array.isArray(App.data.autoSeen) ? App.data.autoSeen : []);
    if (p.id) { if (seen.includes(String(p.id))) return null; seen.push(String(p.id)); if (seen.length > 300) seen.splice(0, seen.length - 300); }
    const merchant = String(p.merchant || '').trim().slice(0, 80) || 'Apple Pay';
    let date = App.today;
    if (p.ts) { const d = new Date(+p.ts); if (!isNaN(d)) date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    const t = { id: U.uid(), date, amount, category: App.guessCategory(merchant), note: merchant, auto: true };
    if (p.card) t.card = String(p.card).slice(0, 40);
    App.data.transactions.push(t);
    return t;
  };
  App.receivePurchases = function (list) {
    if (App.firstRun && !App.data.incomes.length) return 0;
    const added = (list || []).map((p) => App.ingestPurchase(p)).filter(Boolean);
    if (!added.length) return 0;
    if (App.data.sample) delete App.data.sample;
    App.commit();
    const t = added[added.length - 1];
    U.toast(added.length === 1 ? `Logged ${money(t.amount)} · ${t.note} (${t.category})` : `Logged ${added.length} Apple Pay purchases`,
      added.length === 1 ? { action: 'Edit', onAction: () => App.editSpending(App.data.transactions.find((x) => x.id === t.id)) } : {});
    return added.length;
  };
  /** Web fallback: a Shortcut opens …/#log?amount=4.75&merchant=Starbucks */
  function takeLogLink() {
    if (!/^#\/?log\?/.test(location.hash)) return false;
    const q = new URLSearchParams(location.hash.split('?').slice(1).join('?'));
    history.replaceState(null, '', location.pathname + location.search + '#/spending');
    if (!App.receivePurchases([{ amount: q.get('amount'), merchant: q.get('merchant'), card: q.get('card'), id: q.get('id') }])) App.render();
    return true;
  }
  /** Native app: purchases logged by the "Log Purchase" Shortcuts action wait in a queue until the app opens. */
  App.isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  function nativeInbox() {
    if (!App.isNative()) return;
    const C = window.Capacitor;
    const inbox = (C.registerPlugin && C.registerPlugin('PurchaseInbox')) || (C.Plugins && C.Plugins.PurchaseInbox);
    if (!inbox) return;
    App.nativeInbox = inbox;
    let busy = false;
    const drain = async () => {
      if (busy) return; busy = true;
      try {
        const r = await inbox.pending();
        const items = (r && r.items) || [];
        if (items.length) { App.receivePurchases(items); await inbox.ack({ ids: items.map((i) => i.id) }); }
      } catch (e) { /* plugin missing or not ready */ } finally { busy = false; }
    };
    App.drainInbox = drain;
    drain();
    try { inbox.addListener('purchase', drain); } catch (e) {}
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') drain(); });
  }

  App.autoLogHelp = function () {
    const native = App.isNative();
    const site = location.origin + location.pathname;
    const steps = native ? `
      <ol class="steps">
        <li>Open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Transaction</b>.</li>
        <li>Pick your cards, keep <b>When I Tap</b>, choose <b>Run Immediately</b>, tap <b>Next</b>.</li>
        <li>Tap <b>New Blank Automation</b> → <b>Add Action</b> → search <b>Log Purchase</b> (Paycheck Planner).</li>
        <li>Tap each field and pick the matching value from the trigger: <b>Amount</b>, <b>Merchant</b>, <b>Card or Pass</b>.</li>
        <li>Done. Purchases appear here the next time you open the app.</li>
      </ol>` : `
      <ol class="steps">
        <li>Open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Transaction</b>. Pick your cards, choose <b>Run Immediately</b>.</li>
        <li>Add <b>URL Encode</b> with <b>Merchant</b>.</li>
        <li>Add <b>Text</b>:<br><code class="sel">${esc(site)}#log?amount=<i>Amount</i>&amp;merchant=<i>URL Encoded Text</i></code></li>
        <li>Add <b>Open URLs</b> with that Text.</li>
      </ol>
      <p class="small muted">The link opens in Safari, so use the app from Safari (not the Home Screen icon), because iPhone keeps their data separate. The native app avoids this.</p>`;
    U.sheet({ title: 'Auto-log Apple Pay', body: `${steps}
      <p class="small muted">Works for Apple Pay taps only (not swiped cards or online orders). Categories follow what you picked last time at that merchant. Every auto-logged purchase gets an <span class="chip auto">Apple Pay</span> tag and can be edited or deleted.</p>` });
  };

  App.start = async function () {
    buildShell();
    await App.load();
    App.recompute();
    window.addEventListener('hashchange', App.render);
    App.render();
    if (App.firstRun) App.onboarding();
    else setTimeout(App.checkPayday, 400);
    nativeInbox();
    App.save();
    if (STANDALONE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (['home', 'plan', 'debts', 'goals'].includes(App.route)) App.render(); }, 200); });
    // keep "today" fresh if the app stays open overnight
    setInterval(() => { if (P.todayStr() !== App.today) { App.recompute(); App.render(); App.paydayAsked = false; App.checkPayday(); } }, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && P.todayStr() !== App.today) { App.recompute(); App.render(); App.paydayAsked = false; App.checkPayday(); } });
  };
})();
