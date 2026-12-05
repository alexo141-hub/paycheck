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
    startDate: '', horizonMonths: 3, startingBalance: 0, allowSetAside: true, roundTo: 1, currency: '$', theme: 'auto',
    ollamaUrl: 'http://localhost:11434', ollamaModel: 'llama3.2', debtExtra: 0, debtStrategy: 'avalanche', expectedReturn: 7, name: '',
  };
  function normalize(d) {
    d = d || {};
    d.version = 2;
    d.settings = Object.assign({}, DEFAULT_SETTINGS, d.settings || {});
    for (const k of ['incomes', 'paydayEntries', 'expenses', 'goals', 'debts', 'transactions']) d[k] = Array.isArray(d[k]) ? d[k] : [];
    d.checks = d.checks && typeof d.checks === 'object' ? d.checks : {};
    for (const g of d.goals) { if (g.saved == null || g.saved === '') g.saved = 0; if (!g.kind) g.kind = 'savings'; }
    for (const x of d.debts) if (x.startBalance == null) x.startBalance = x.balance;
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
      settings: { startingBalance: 250, debtExtra: 100 },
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
  App.spentBetween = (a, b) => App.data.transactions.filter((t) => t.date >= a && t.date <= b).reduce((s, t) => s + (+t.amount || 0), 0);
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
    { k: 'amount', label: 'Take-home pay per paycheck', type: 'money', required: true, big: true, autofocus: true, help: 'What actually lands in your account. You can log the exact amount each payday.' },
    { k: 'schedType', label: 'How often are you paid?', type: 'segmented', options: [['weekly', 'Weekly'], ['everyNWeeks', 'Every 2+ weeks'], ['semimonthly', 'Twice a month'], ['monthly', 'Monthly']] },
    { k: 'every', label: 'Every how many weeks?', type: 'segmented', numeric: true, options: [[2, '2 weeks'], [3, '3 weeks'], [4, '4 weeks']], show: (v) => v.schedType === 'everyNWeeks' },
    { k: 'anchor', label: 'Date of any payday (last or next)', type: 'date', required: true, show: isWeekly },
    { k: 'day', label: (v) => (v.schedType === 'semimonthly' ? 'First payday' : 'Payday (day of month)'), type: 'number', min: 1, max: 31, half: true, show: (v) => ['monthly', 'semimonthly'].includes(v.schedType) },
    { k: 'day2', label: 'Second payday (31 = last day)', type: 'number', min: 1, max: 31, half: true, show: (v) => v.schedType === 'semimonthly' },
    { k: 'weekend', label: 'If payday falls on a weekend, I get paid…', type: 'segmented', options: [['before', 'Friday before'], ['after', 'Monday after'], ['none', 'Same day']] },
  ];
  App.editIncome = function (item) {
    U.formSheet({
      title: item ? 'Edit income' : 'Add income', fields: incomeFields,
      values: item ? { ...item } : { name: 'Paycheck', amount: '', schedType: 'everyNWeeks', every: 2, anchor: App.today, day: 15, day2: 31, weekend: 'before' },
      preview: (v) => (v.amount > 0 ? `Next paydays: <b>${nextList(v, v.weekend)}</b><br>≈ <b>${money(v.amount * P.monthlyFactor(v), { round: true })}</b> per month` : ''),
      onSave: (v) => { upsert('incomes', item, v); U.toast(item ? 'Income updated' : 'Income added'); },
      onDelete: item ? () => App.remove('incomes', item.id, item.name) : null,
    });
  };

  const billFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Rent', half: true, autofocus: true },
    { k: 'amount', label: 'Amount', type: 'money', required: true, half: true },
    { k: 'category', label: 'Category', type: 'category', def: 'Other' },
    { k: 'schedType', label: 'How often?', type: 'segmented', options: [['monthly', 'Monthly'], ['weekly', 'Weekly'], ['everyNWeeks', 'Every few weeks'], ['semimonthly', 'Twice a month'], ['yearly', 'Yearly'], ['once', 'Once']] },
    { k: 'day', label: (v) => (v.schedType === 'semimonthly' ? 'First due day' : 'Due day of the month'), type: 'number', min: 1, max: 31, half: true, show: (v) => ['monthly', 'yearly', 'semimonthly'].includes(v.schedType) },
    { k: 'day2', label: 'Second due day', type: 'number', min: 1, max: 31, half: true, show: (v) => v.schedType === 'semimonthly' },
    { k: 'month', label: 'Month', type: 'select', half: true, options: MONTHS.map((m, i) => [i + 1, m]), show: (v) => v.schedType === 'yearly' },
    { k: 'every', label: 'Every how many weeks?', type: 'number', min: 1, half: true, show: (v) => v.schedType === 'everyNWeeks' },
    { k: 'anchor', label: 'Any due date (past or next)', type: 'date', required: true, half: true, show: isWeekly },
    { k: 'date', label: 'Due date', type: 'date', required: true, show: (v) => v.schedType === 'once' },
    { k: 'flexMode', label: 'When can it be paid?', type: 'cards', options: [['exact', 'On the due date', 'Autopay or strict deadline'], ['window', 'A few days early or late', 'You pick how many days'], ['month', 'Any time that month', 'Either half of the month works']] },
    { k: 'before', label: 'Days early allowed', type: 'number', min: 0, half: true, show: (v) => v.flexMode === 'window' },
    { k: 'after', label: 'Days late allowed', type: 'number', min: 0, half: true, show: (v) => v.flexMode === 'window' },
    { k: 'split', label: 'Save up for it', type: 'toggle', help: 'Set aside part of it from earlier paychecks so one paycheck doesn’t take the whole hit. Great for rent and yearly bills.' },
  ];
  App.editBill = function (item) {
    U.formSheet({
      title: item ? 'Edit bill' : 'Add a bill', fields: billFields,
      values: item ? { ...item } : { name: '', amount: '', category: 'Other', schedType: 'monthly', day: 1, day2: 15, month: 1, every: 2, anchor: App.today, flexMode: 'exact', before: 5, after: 0, split: false },
      preview: (v) => {
        if (!(v.amount > 0)) return '';
        const nx = nextList(v);
        const f = P.monthlyFactor(v);
        return `${nx ? `Next due: <b>${nx}</b><br>` : ''}${f ? `≈ <b>${money(v.amount * f, { round: true })}</b> per month · <b>${money(v.amount * f * 12, { round: true })}</b> per year` : 'One-time payment'}`;
      },
      onSave: (v) => { upsert('expenses', item, v); U.toast(item ? 'Bill updated' : 'Bill added'); },
      onDelete: item ? () => App.remove('expenses', item.id, item.name) : null,
    });
  };

  const STRATEGIES = [
    ['auto', 'Smart: balance my paychecks (recommended)'], ['even', 'Split evenly across the month'],
    ['first', 'All from the first paycheck of the month'], ['last', 'All from the last paycheck of the month'], ['largest', 'All from the biggest paycheck'],
  ];
  App.STRATEGIES = STRATEGIES;
  const goalFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Emergency fund', autofocus: true },
    { k: 'kind', label: 'Type', type: 'segmented', options: [['savings', '🏦 Savings'], ['investing', '📈 Investing']] },
    { k: 'mode', label: 'How do you want to contribute?', type: 'cards', options: [['monthly', 'An amount each month', 'e.g. $300 a month'], ['perPaycheck', 'Every paycheck', 'Same amount each payday'], ['percent', 'A % of my pay', 'e.g. 10% of each paycheck'], ['target', 'Reach a total by a date', 'e.g. $3,000 by June']] },
    { k: 'amount', label: (v) => (v.mode === 'target' ? 'Target total' : v.mode === 'perPaycheck' ? 'Amount per paycheck' : 'Amount per month'), type: 'money', half: true, required: true, show: (v) => v.mode !== 'percent' },
    { k: 'pct', label: 'Percent of each paycheck', type: 'percent', half: true, required: true, show: (v) => v.mode === 'percent' },
    { k: 'targetDate', label: 'Target date', type: 'date', half: true, required: true, show: (v) => v.mode === 'target' },
    { k: 'saved', label: 'Already saved', type: 'money', half: true },
    { k: 'goalTarget', label: 'Goal total (optional)', type: 'money', half: true, show: (v) => v.mode !== 'target', help: 'Shows progress and when you’ll get there.' },
    { k: 'strategy', label: 'Take it from which paychecks?', type: 'select', options: STRATEGIES, show: (v) => v.mode === 'monthly' || v.mode === 'target' },
    { k: 'emergency', label: 'This is my emergency fund', type: 'toggle', help: 'Used for your financial health score.', show: (v) => v.kind === 'savings' },
  ];
  App.editGoal = function (item) {
    const values = item ? { ...item, pct: item.mode === 'percent' ? item.amount : '' } : { name: '', kind: 'savings', mode: 'monthly', amount: '', pct: 10, saved: 0, goalTarget: '', strategy: 'auto', targetDate: P.fromDay(P.addMonths(P.toDay(App.today), 6)), emergency: false };
    U.formSheet({
      title: item ? 'Edit goal' : 'New goal', fields: goalFields, values,
      preview: (v) => {
        if (v.mode === 'target' && v.amount > 0 && v.targetDate) {
          const months = Math.max(1, Math.round(U.daysBetween(App.today, v.targetDate) / 30.44));
          const need = Math.max(0, v.amount - (+v.saved || 0));
          return `About <b>${money(need / months, { round: true })} per month</b> for ${months} month${months > 1 ? 's' : ''} to reach ${money(v.amount)}.`;
        }
        if (v.mode === 'monthly' && v.amount > 0) return `That’s <b>${money(v.amount * 12, { round: true })}</b> a year.`;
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
      title: `Update ${g.name}`, saveText: 'Save balance', intro: 'Enter the balance you have saved right now (for example after a deposit or withdrawal).',
      fields: [{ k: 'saved', label: 'Current balance', type: 'money', big: true, autofocus: true }], values: { saved: g.saved },
      onSave: (v) => { g.saved = +v.saved || 0; App.commit(); U.toast('Balance updated'); },
    });
  };

  const debtFields = [
    { k: 'name', label: 'Name', type: 'text', required: true, placeholder: 'e.g. Credit card', autofocus: true },
    { k: 'balance', label: 'Current balance', type: 'money', required: true, half: true },
    { k: 'apr', label: 'Interest rate (APR)', type: 'percent', half: true },
    { k: 'minPayment', label: 'Minimum monthly payment', type: 'money', required: true, half: true },
    { k: 'dueDay', label: 'Due day of month', type: 'number', min: 1, max: 31, half: true },
  ];
  App.editDebt = function (item) {
    U.formSheet({
      title: item ? 'Edit debt' : 'Add a debt', fields: debtFields,
      values: item ? { ...item } : { name: '', balance: '', apr: '', minPayment: '', dueDay: 15 },
      intro: item ? '' : 'Minimum payments are added to your plan automatically, like bills.',
      preview: (v) => {
        if (!(v.balance > 0 && v.minPayment > 0)) return '';
        const r = F.simulateDebts([{ id: 'x', name: v.name, balance: v.balance, apr: v.apr, minPayment: v.minPayment }], 0, 'minimum', App.today);
        if (r.stalled) return '⚠️ The minimum payment doesn’t cover the interest. This debt will never be paid off at this rate.';
        return `Paying only the minimum: paid off in <b>${Math.floor(r.months / 12) ? Math.floor(r.months / 12) + 'y ' : ''}${r.months % 12}m</b> with <b>${money(r.totalInterest, { round: true })}</b> of interest.`;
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
      ],
      values: item ? { ...item } : { amount: '', category: 'Dining', note: '', date: App.today, ...defaults },
      preview: (v) => {
        const pk = App.pocket();
        if (!pk || item || !(v.amount > 0) || v.date < pk.period.date || v.date > pk.period.endDate) return '';
        const left = pk.remaining - v.amount;
        return left >= 0 ? `You’ll have <b>${money(left, { round: true })}</b> left until payday (${money(left / pk.daysLeft, { round: true })}/day).` : `⚠️ This puts you <b>${money(-left, { round: true })}</b> over your spending money for this pay period.`;
      },
      onSave: (v) => { upsert('transactions', item, v); U.toast(item ? 'Purchase updated' : `${money(v.amount)} logged`); },
      onDelete: item ? () => App.remove('transactions', item.id, item.note || 'Purchase') : null,
    });
  };

  App.editPayday = function (item) {
    const opts = [...App.data.incomes.map((i) => [i.id, i.name]), ['', 'Extra / one-off income']];
    U.formSheet({
      title: item ? 'Edit payday' : 'Log a payday', intro: item ? '' : 'Enter what you actually received. It replaces the usual amount for that payday, or adds one-off income like a bonus.',
      fields: [
        { k: 'amount', label: 'Amount received', type: 'money', required: true, big: true, autofocus: true },
        { k: 'date', label: 'Date received', type: 'date', required: true, half: true },
        { k: 'incomeId', label: 'Which income?', type: 'select', options: opts, half: true },
        { k: 'note', label: 'Note', type: 'text', placeholder: 'e.g. overtime, bonus' },
      ],
      values: item ? { ...item } : { amount: App.data.incomes[0]?.amount ?? '', date: App.today, incomeId: App.data.incomes[0]?.id ?? '', note: '' },
      onSave: (v) => { upsert('paydayEntries', item, v); U.toast('Payday logged'); },
      onDelete: item ? () => App.remove('paydayEntries', item.id, 'Payday') : null,
    });
  };

  App.quickAdd = function () {
    const s = U.sheet({
      title: 'Add something',
      body: `<div class="tiles">
        ${[['spend', 'wallet', 'Log spending', 'A purchase from your spending money'], ['bill', 'receipt', 'Bill or expense', 'Rent, phone, subscriptions…'],
          ['goal', 'target', 'Savings goal', 'Save or invest toward something'], ['income', 'cash', 'Income', 'A paycheck or side income'],
          ['debt', 'card', 'Debt', 'Credit card, loan…'], ['payday', 'check', 'Log a payday', 'The exact amount you received'],
          ['afford', 'calc', 'Can I afford it?', 'Test a purchase against your plan'], ['import', 'upload', 'Import bank CSV', 'Add purchases from your bank']]
          .map(([k, ic, t, d]) => `<button class="tile" data-k="${k}"><span class="avatar sm accent">${icon(ic, 18)}</span><strong>${t}</strong><span>${d}</span></button>`).join('')}
      </div>`,
    });
    s.el.querySelectorAll('[data-k]').forEach((b) => {
      b.onclick = () => {
        s.close();
        ({ spend: () => App.editSpending(), bill: () => App.editBill(), goal: () => App.editGoal(), income: () => App.editIncome(), debt: () => App.editDebt(),
          payday: () => App.editPayday(), afford: () => App.go('insights', { afford: true }), import: () => App.importCSV() })[b.dataset.k]();
      };
    });
  };

  // ---------- files ----------
  async function shareOrDownload(name, text, type) {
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
  App.importCSV = async function () {
    const f = await pickFile('.csv,text/csv,text/plain');
    if (!f) return;
    const res = F.importTransactions(await f.text());
    if (res.error) { U.toast(res.error, { kind: 'warn', ms: 5000 }); return; }
    const have = new Set(App.data.transactions.map((t) => `${t.date}|${t.amount}|${t.note}`));
    const fresh = res.items.filter((t) => !have.has(`${t.date}|${t.amount}|${t.note}`));
    const s = U.sheet({
      title: 'Import purchases', wide: true,
      body: `<p class="muted">Found <b>${res.items.length}</b> purchases${res.skipped ? ` (skipped ${res.skipped} deposits or unreadable rows)` : ''}. ${fresh.length < res.items.length ? `${res.items.length - fresh.length} are already in the app.` : ''} Categories were guessed from the description. You can change them later.</p>
        <div class="list" style="max-height:45vh;overflow:auto">${fresh.slice(0, 200).map((t) => `<div class="item"><span class="avatar sm">${F.emojiFor(t.category)}</span><div class="main-col"><div class="title">${esc(t.note || t.category)}</div><div class="meta">${fdate(t.date, { year: true })} · ${esc(t.category)}</div></div><div class="amt">${money(t.amount)}</div></div>`).join('') || '<div class="empty">Nothing new to import.</div>'}</div>`,
      footer: true,
    });
    s.foot.innerHTML = `<span></span><div class="row-end"><button class="btn" data-c>Cancel</button><button class="btn primary" data-ok ${fresh.length ? '' : 'disabled'}>Import ${fresh.length}</button></div>`;
    $('[data-c]', s.el).onclick = s.close;
    $('[data-ok]', s.el).onclick = () => {
      for (const t of fresh) App.data.transactions.push({ id: U.uid(), ...t });
      s.close(); App.commit(); U.toast(`${fresh.length} purchases imported`);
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
        host.innerHTML = `<div class="welcome"><div class="logo-mark">${icon('wallet', 32)}</div><h2>Let’s plan your paychecks</h2>
          <p class="muted">Answer a few quick questions (about 2 minutes). You can change everything later.</p>
          <div class="feature-list">
            <div>${icon('check')}<span><b>Know what’s safe to spend</b> every day until your next payday.</span></div>
            <div>${icon('check')}<span><b>Bills and savings split smartly</b> across your paychecks, so no payday leaves you broke.</span></div>
            <div>${icon('check')}<span><b>Track goals and debts</b> and get a plan to pay them off faster.</span></div>
            <div>${icon('lock')}<span><b>Private:</b> everything stays on your ${STANDALONE ? 'phone' : 'computer'}.</span></div>
          </div></div>`;
        foot.innerHTML = `<button class="btn ghost" data-sample>Explore with sample data</button><button class="btn primary" data-next>Get started ${icon('arrow', 16)}</button>`;
        $('[data-sample]', s.el).onclick = () => { App.data = sampleData(); s.close(); App.commit(); U.toast('Sample data loaded. Clear it any time in Settings.'); };
      } else if (st.step === 1) {
        s.setTitle('How do you get paid?');
        host.innerHTML = steps() + '<div data-f></div>';
        incomeForm = U.form($('[data-f]', host), incomeFields.filter((f) => f.k !== 'name'), st.income, {
          preview: (v) => (v.amount > 0 ? `Next paydays: <b>${nextList(v, v.weekend)}</b>` : ''),
        });
      } else if (st.step === 2) {
        s.setTitle('What do you have right now?');
        host.innerHTML = steps() + '<div data-f></div>';
        incomeForm = U.form($('[data-f]', host), [{ k: 'balance', label: 'Money in your account that isn’t set aside for anything', type: 'money', big: true, autofocus: true, help: 'Leave empty if you’re not sure. It’s added to your current pay period.' }], { balance: st.balance });
      } else if (st.step === 3) {
        s.setTitle('Your regular bills');
        host.innerHTML = `${steps()}<p class="muted">Tap to add common bills, then adjust amounts and due days. You can fine-tune details (like flexible dates) later.</p>
          <div class="tmpl">${BILL_TEMPLATES.map((t, i) => `<button class="cat" data-t="${i}"><span class="emo">${t[0]}</span>${t[1]}</button>`).join('')}<button class="cat" data-t="custom"><span class="emo">➕</span>Other</button></div>
          <div class="quick-row tiny muted" style="margin-bottom:2px"><span></span><span>Name</span><span>Amount</span><span>Due day</span><span></span></div>
          ${st.bills.map((b) => `<div class="quick-row" data-row><span class="emo" style="font-size:20px;text-align:center">${b.emoji}</span>
            <input data-f="name" value="${esc(b.name)}"><div class="affix"><span>${esc(App.data.settings.currency)}</span><input data-f="amount" type="number" inputmode="decimal" value="${b.amount}"></div>
            ${b.schedType === 'weekly' ? '<span class="small muted">weekly</span>' : `<input data-f="day" type="number" min="1" max="31" value="${b.day}">`}
            <button class="icon-btn" data-rm aria-label="Remove">${icon('x', 18)}</button></div>`).join('') || '<div class="empty small">No bills added yet.</div>'}`;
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
        s.setTitle('What are you saving for?');
        const g = st.goals;
        host.innerHTML = `${steps()}<p class="muted">Pick any that apply. The app figures out which paychecks to take it from.</p>
          <div class="stack" style="gap:10px">
            <label class="toggle-row"><span><span class="flabel strong">🛟 Emergency fund</span><span class="help">Aim for 3–6 months of bills.</span></span><div class="row"><div class="affix" style="width:130px"><span>${esc(App.data.settings.currency)}</span><input data-g="ef" type="number" value="${g.ef.amount}"></div><span class="small muted">/mo</span><input type="checkbox" class="switch" data-on="ef" ${g.ef.on ? 'checked' : ''}></div></label>
            <label class="toggle-row"><span><span class="flabel strong">📈 Investing</span><span class="help">A percentage of each paycheck.</span></span><div class="row"><div class="affix suffix" style="width:100px"><input data-g="inv" type="number" value="${g.inv.pct}"><span>%</span></div><input type="checkbox" class="switch" data-on="inv" ${g.inv.on ? 'checked' : ''}></div></label>
            <label class="toggle-row"><span><span class="flabel strong">✈️ Vacation / big purchase</span><span class="help">Save a total within 6 months.</span></span><div class="row"><div class="affix" style="width:130px"><span>${esc(App.data.settings.currency)}</span><input data-g="trip" type="number" value="${g.trip.amount}"></div><input type="checkbox" class="switch" data-on="trip" ${g.trip.on ? 'checked' : ''}></div></label>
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
      const d = normalize({ settings: { ...App.data.settings, startingBalance: +st.balance || 0 } });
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
    ['Overview', [['home', 'Home', 'home'], ['plan', 'Pay plan', 'plan'], ['calendar', 'Calendar', 'calendar']]],
    ['Money', [['spending', 'Spending', 'wallet'], ['goals', 'Goals', 'target'], ['debts', 'Debts', 'card']]],
    ['Setup', [['income', 'Income', 'cash'], ['bills', 'Bills', 'receipt']]],
    ['Tools', [['insights', 'Insights & tools', 'sparkles'], ['assistant', 'AI assistant', 'chat']]],
  ];
  App.NAV = NAV;
  const TITLES = Object.fromEntries(NAV.flatMap(([, items]) => items.map(([id, label]) => [id, label])));
  TITLES.settings = 'Settings';
  App.TITLES = TITLES;

  function buildShell() {
    document.body.innerHTML = `
      <div class="app">
        <aside class="sidebar">
          <div class="logo"><span class="logo-mark">${icon('wallet', 18)}</span>Paycheck Planner</div>
          ${NAV.map(([g, items]) => `<div class="nav-group">${g}</div>${items.map(([id, label, ic]) => `<a class="nav-item" href="#/${id}" data-nav="${id}">${icon(ic)}${label}</a>`).join('')}`).join('')}
          <a class="nav-item" href="#/settings" data-nav="settings" style="margin-top:12px">${icon('settings')}Settings</a>
          <div class="sidebar-foot" id="saveState">${icon('lock', 14)} Private &amp; local</div>
        </aside>
        <div class="main">
          <header class="topbar"><div><h1 id="pageTitle"></h1><div class="sub" id="pageSub"></div></div><span class="spacer"></span>
            <button class="btn primary" id="addBtn">${icon('plus', 18)}<span>Add</span></button></header>
          <main class="content" id="page"></main>
        </div>
        <nav class="bottom-nav">
          <button data-nav="home">${icon('home', 22)}Home</button>
          <button data-nav="plan">${icon('plan', 22)}Plan</button>
          <button data-add aria-label="Add"><span class="fab">${icon('plus', 26)}</span></button>
          <button data-nav="goals">${icon('target', 22)}Goals</button>
          <button data-more>${icon('menu', 22)}More</button>
        </nav>
      </div>`;
    $('#addBtn').onclick = App.quickAdd;
    $('.bottom-nav [data-add]').onclick = App.quickAdd;
    $$('.bottom-nav [data-nav]').forEach((b) => { b.onclick = () => App.go(b.dataset.nav); });
    $('.bottom-nav [data-more]').onclick = () => {
      const s = U.sheet({
        title: 'More',
        body: `<div class="tiles">${[...NAV.flatMap(([, items]) => items), ['settings', 'Settings', 'settings']].filter(([id]) => !['home', 'plan', 'goals'].includes(id))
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
    const r = (location.hash.replace(/^#\/?/, '') || 'home').split('?')[0];
    App.route = App.views[r] ? r : 'home';
    $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === App.route || (App.route === 'settings' && a.dataset.nav === 'settings')));
    const more = $('.bottom-nav [data-more]');
    if (more) more.classList.toggle('active', !['home', 'plan', 'goals'].includes(App.route));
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

  App.start = async function () {
    buildShell();
    await App.load();
    App.recompute();
    window.addEventListener('hashchange', App.render);
    App.render();
    if (App.firstRun) App.onboarding();
    App.save();
    if (STANDALONE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (['home', 'plan', 'debts', 'goals'].includes(App.route)) App.render(); }, 200); });
    // keep "today" fresh if the app stays open overnight
    setInterval(() => { if (P.todayStr() !== App.today) { App.recompute(); App.render(); } }, 60000);
  };
})();
