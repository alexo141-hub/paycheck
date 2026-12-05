/*
 * Finance toolkit: debt payoff, investment growth, financial health score,
 * "can I afford it?", calendar export and bank CSV import.
 * Pure functions; works in the browser (window.Finance) and in Node.
 */
(function (root) {
  'use strict';

  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  const r2 = (v) => Math.round(v * 100) / 100;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  const CATEGORIES = [
    ['Housing', '🏠'], ['Utilities', '💡'], ['Groceries', '🛒'], ['Dining', '🍔'], ['Transport', '🚗'],
    ['Insurance', '🛡️'], ['Health', '💊'], ['Subscriptions', '📺'], ['Phone & Internet', '📱'], ['Shopping', '🛍️'],
    ['Fun', '🎉'], ['Travel', '✈️'], ['Education', '🎓'], ['Kids', '🧸'], ['Pets', '🐾'], ['Gifts', '🎁'],
    ['Personal care', '💇'], ['Debt', '💳'], ['Other', '📦'],
  ];
  const EMOJI = Object.fromEntries(CATEGORIES);
  const emojiFor = (cat) => EMOJI[cat] || (/rent|mortgage|hous/i.test(cat || '') ? '🏠' : /food|grocer/i.test(cat || '') ? '🛒' : '📦');

  // ---------- debts ----------
  /**
   * Month-by-month payoff simulation.
   * strategy: 'avalanche' (highest APR first), 'snowball' (smallest balance first) or 'minimum' (no extra, no roll-over).
   */
  function simulateDebts(debts, extra, strategy = 'avalanche', startDate) {
    const list = debts.filter((d) => num(d.balance) > 0).map((d) => ({
      id: d.id, name: d.name, bal: num(d.balance), apr: num(d.apr), min: Math.max(0, num(d.minPayment)), interest: 0, paidOff: null,
    }));
    const start = startDate ? new Date(startDate + 'T00:00:00Z') : new Date();
    const monthLabel = (m) => { const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + m, 1)); return d.toISOString().slice(0, 7); };
    const series = [r2(list.reduce((s, d) => s + d.bal, 0))];
    if (!list.length) return { months: 0, totalInterest: 0, perDebt: [], series, debtFree: monthLabel(0), stalled: false, order: [] };
    const budget = list.reduce((s, d) => s + d.min, 0) + (strategy === 'minimum' ? 0 : Math.max(0, num(extra)));
    const sorter = strategy === 'snowball' ? (a, b) => a.bal - b.bal : (a, b) => b.apr - a.apr || a.bal - b.bal;
    let month = 0, totalInterest = 0;
    const order = [];
    while (list.some((d) => d.bal > 0.005) && month < 600) {
      month++;
      for (const d of list) if (d.bal > 0) { const i = d.bal * d.apr / 1200; d.bal += i; d.interest += i; totalInterest += i; }
      let pool = strategy === 'minimum' ? 0 : budget;
      // minimums first
      for (const d of list) {
        if (d.bal <= 0) continue;
        const pay = Math.min(d.min, d.bal);
        d.bal -= pay;
        if (strategy !== 'minimum') pool -= pay;
      }
      // the rest (extra + minimums of debts already paid off) goes to the target debt
      if (strategy !== 'minimum') {
        for (const d of [...list].filter((x) => x.bal > 0.005).sort(sorter)) {
          if (pool <= 0) break;
          const pay = Math.min(pool, d.bal);
          d.bal -= pay; pool -= pay;
        }
      }
      for (const d of list) if (d.bal <= 0.005 && d.paidOff == null) { d.bal = 0; d.paidOff = month; order.push(d.name); }
      series.push(r2(list.reduce((s, d) => s + Math.max(0, d.bal), 0)));
      if (month === 24 && series[24] >= series[0] - 1) return { stalled: true, months: Infinity, totalInterest: Infinity, perDebt: [], series, order };
    }
    const stalled = month >= 600;
    return {
      stalled, months: month, totalInterest: r2(totalInterest), debtFree: monthLabel(month), series, order,
      perDebt: list.map((d) => ({ id: d.id, name: d.name, payoffMonth: d.paidOff, payoff: d.paidOff ? monthLabel(d.paidOff) : null, interest: r2(d.interest) })),
    };
  }

  // ---------- investing ----------
  /** Future value with monthly contributions and monthly compounding. */
  function projectInvestments(current, monthly, annualRatePct, years) {
    const r = num(annualRatePct) / 1200;
    const n = Math.round(years * 12);
    let bal = num(current);
    for (let i = 0; i < n; i++) bal = bal * (1 + r) + num(monthly);
    const contributed = num(current) + num(monthly) * n;
    return { years, value: r2(bal), contributed: r2(contributed), growth: r2(bal - contributed) };
  }

  // ---------- health score ----------
  function healthScore({ plan, data, P }) {
    const months = Math.max(1, plan.periods.reduce((s, p) => s + p.days, 0) / 30.44);
    const pay = plan.payIncome / months;
    const parts = [];
    const add = (label, pts, max, detail, tip) => parts.push({ label, score: Math.round(pts), max, detail, tip: pts < max - 0.5 ? tip : null });

    if (pay <= 0) return { score: 0, grade: 'Add income', parts: [], monthlyPay: 0 };

    const saveRate = (plan.totals.savings + plan.totals.investing + plan.totals.debt) / Math.max(1, plan.payIncome);
    add('Saving & investing', 20 * clamp01(saveRate / 0.2), 20, `${Math.round(saveRate * 100)}% of pay (aim for 20%)`,
      'Try to put at least 15–20% of your pay toward savings, investing or extra debt payments.');

    const billRate = plan.totals.bills / Math.max(1, plan.payIncome);
    add('Fixed costs', 20 * clamp01((0.8 - billRate) / 0.3), 20, `Bills are ${Math.round(billRate * 100)}% of pay (50% or less is healthy)`,
      'Your bills take a big share of your pay. Look for subscriptions to cancel or bills to renegotiate.');

    const essentialMonthly = (data.expenses || []).reduce((s, e) => s + num(e.amount) * P.monthlyFactor(e), 0)
      + (data.debts || []).reduce((s, d) => s + (num(d.balance) > 0 ? num(d.minPayment) : 0), 0);
    const ef = (data.goals || []).filter((g) => g.emergency || /emergenc|rainy/i.test(g.name || '')).reduce((s, g) => s + num(g.saved), 0);
    const efMonths = essentialMonthly > 0 ? ef / essentialMonthly : 0;
    add('Emergency fund', 20 * clamp01(efMonths / 3), 20, `${efMonths.toFixed(1)} months of bills covered (aim for 3–6)`,
      'Build an emergency fund covering 3 months of bills. Mark a goal as your emergency fund in Goals.');

    const debts = (data.debts || []).filter((d) => num(d.balance) > 0);
    const minSum = debts.reduce((s, d) => s + num(d.minPayment), 0);
    const dti = minSum / pay;
    const highApr = debts.some((d) => num(d.apr) >= 15);
    add('Debt', debts.length ? Math.max(0, 20 * clamp01(1 - (dti - 0.05) / 0.3) - (highApr ? 5 : 0)) : 20, 20,
      debts.length ? `Debt payments are ${Math.round(dti * 100)}% of pay${highApr ? ', with high-interest debt' : ''}` : 'No debt',
      highApr ? 'Pay off high-interest debt first (the avalanche method in Debts saves the most interest).' : 'Keep debt payments under 10–15% of your pay.');

    const weekly = plan.periods.map((p) => p.freePerWeek);
    const avg = weekly.reduce((a, b) => a + b, 0) / Math.max(1, weekly.length);
    const minW = Math.min(...weekly);
    add('Cash-flow cushion', minW < 0 ? 0 : 20 * clamp01(avg > 0 ? (minW / avg) / 0.6 : 0), 20,
      minW < 0 ? 'At least one pay period is short' : `Tightest week ${Math.round(minW)} vs average ${Math.round(avg)}`,
      'Some pay periods are much tighter than others. Make bills flexible or "save up" for them to even things out.');

    const score = parts.reduce((s, p) => s + p.score, 0);
    const grade = score >= 85 ? 'Excellent' : score >= 70 ? 'Good' : score >= 50 ? 'Fair' : 'Needs work';
    return { score, grade, parts, monthlyPay: r2(pay), essentialMonthly: r2(essentialMonthly), efMonths };
  }

  // ---------- what-if ----------
  /** Plans a one-time purchase and reports where it would come from and what it changes. */
  function affordability({ data, P, amount, date, flexDays = 0, today }) {
    const base = P.buildPlan(data, { today });
    const d2 = JSON.parse(JSON.stringify(data));
    d2.expenses = d2.expenses || [];
    const daysAhead = Math.max(0, Math.round((Date.parse(date) - Date.parse(today || new Date().toISOString().slice(0, 10))) / 864e5));
    d2.expenses.push({ id: '__whatif', name: 'This purchase', amount: num(amount), schedType: 'once', date, flexMode: flexDays > 0 ? 'window' : 'exact', before: 0, after: flexDays, split: true, saveAhead: daysAhead, category: 'Other' });
    const plan = P.buildPlan(d2, { today });
    const pieces = [];
    plan.periods.forEach((p) => p.bills.filter((b) => b.expenseId === '__whatif').forEach((b) => pieces.push({ from: p.date, amount: b.amount, payOn: b.payOn })));
    const short = plan.periods.filter((p) => p.free < 0);
    const changes = plan.periods.map((p, i) => ({ date: p.date, before: base.periods[i] ? base.periods[i].freePerWeek : 0, after: p.freePerWeek }));
    const inPlan = pieces.length > 0;
    return {
      inPlan, pieces, changes, short,
      ok: inPlan && !short.length,
      tightestBefore: base.tightest.perWeek, tightestAfter: plan.tightest.perWeek,
      totalFreeBefore: base.totals.free, totalFreeAfter: plan.totals.free,
    };
  }

  // ---------- calendar export (.ics) ----------
  function toICS(plan, cur = '$') {
    const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const d8 = (s) => s.replace(/-/g, '');
    const next = (s) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
    const m = (v) => `${cur}${Math.round(v).toLocaleString('en-US')}`;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Paycheck Planner//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Paycheck Planner'];
    const ev = (uid, date, summary, desc, alarm) => {
      L.push('BEGIN:VEVENT', `UID:${uid}@paycheck-planner`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d8(date)}`, `DTEND;VALUE=DATE:${d8(next(date))}`,
        `SUMMARY:${esc(summary)}`, `DESCRIPTION:${esc(desc)}`);
      if (alarm) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(summary)}`, 'TRIGGER:PT9H', 'END:VALARM');
      L.push('END:VEVENT');
    };
    for (const p of plan.periods) {
      if (p.isPay) {
        const todo = [...p.goals.map((g) => `Move ${m(g.amount)} to ${g.name}`), ...p.bills.filter((b) => b.setAside).map((b) => `Set aside ${m(b.amount)} for ${b.name}`)];
        ev(`pay-${p.date}`, p.date, `💰 Payday ${m(p.income)}`, `Spending money this period: ${m(p.free)} (${m(p.freePerWeek)}/week)\n${todo.join('\n')}`, todo.length > 0);
      }
      const byDay = {};
      for (const b of p.bills) (byDay[b.payOn] = byDay[b.payOn] || []).push(b);
      for (const [day, bs] of Object.entries(byDay)) {
        for (const b of bs) {
          if (b.setAside && b.partial) continue; // the part being set aside is shown in the payday reminder
          ev(`bill-${b.key}`, day, `🧾 Pay ${b.name} ${m(b.partial ? b.total : b.amount)}`, `Due ${b.due}${b.flexible ? ' (flexible)' : ''}`, true);
        }
      }
    }
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }

  // ---------- bank CSV import ----------
  function parseCSV(text) {
    const first = text.split(/\r?\n/)[0] || '';
    const delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = [];
    let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
        else if (c === '"') q = false;
        else f += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(f); f = '';
        if (row.some((x) => x.trim() !== '')) rows.push(row);
        row = [];
      } else f += c;
    }
    row.push(f);
    if (row.some((x) => x.trim() !== '')) rows.push(row);
    return rows;
  }
  function parseDate(s) {
    s = String(s).trim();
    let m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) {
      let [a, b, y] = [+m[1], +m[2], +m[3]];
      if (y < 100) y += 2000;
      const sep = s.match(/^\d{1,2}([/.-])/)[1];
      let mo = a, d = b;                           // US default: M/D/Y
      if (a > 12 || sep === '.') { mo = b; d = a; } // D/M/Y or D.M.Y
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    const t = Date.parse(s);
    return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
  }
  function parseAmount(s) {
    if (s == null) return NaN;
    let t = String(s).trim();
    if (!t) return NaN;
    const neg = /^\(.*\)$/.test(t) || /^[^\d]*-/.test(t) || /-$/.test(t);
    t = t.replace(/[()\s]/g, '').replace(/[^\d.,-]/g, '').replace(/-/g, '');
    if (/,\d{2}$/.test(t) && !/\.\d{2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); // 1.234,56
    else t = t.replace(/,/g, '');
    const v = parseFloat(t);
    return Number.isNaN(v) ? NaN : (neg ? -v : v);
  }
  const RULES = [
    [/walmart|kroger|aldi|costco|safeway|whole foods|trader joe|grocery|supermarket|publix|lidl|tesco|target/i, 'Groceries'],
    [/mcdonald|starbucks|restaurant|cafe|coffee|pizza|burger|doordash|uber ?eats|grubhub|chipotle|subway|taco|kfc|wendy/i, 'Dining'],
    [/uber|lyft|shell|chevron|exxon|bp |gas|fuel|parking|transit|metro|toll/i, 'Transport'],
    [/netflix|spotify|hulu|disney|apple\.com|icloud|youtube|prime video|hbo|patreon|subscription/i, 'Subscriptions'],
    [/amazon|ebay|etsy|best buy|ikea|shop|store/i, 'Shopping'],
    [/pharmacy|cvs|walgreens|doctor|dental|clinic|hospital/i, 'Health'],
    [/verizon|at&t|t-mobile|comcast|xfinity|spectrum|internet|mobile/i, 'Phone & Internet'],
    [/electric|water|utility|power|energy/i, 'Utilities'],
    [/rent|mortgage|landlord/i, 'Housing'],
    [/insurance|geico|progressive|allstate/i, 'Insurance'],
    [/airline|hotel|airbnb|booking|expedia/i, 'Travel'],
    [/cinema|movie|steam|playstation|xbox|nintendo|concert|ticket/i, 'Fun'],
  ];
  const categorize = (text) => { for (const [re, c] of RULES) if (re.test(text || '')) return c; return 'Other'; };

  /** Turn a bank export into spending entries. */
  function importTransactions(text) {
    const rows = parseCSV(text);
    if (rows.length < 2) return { items: [], error: 'No rows found in this file.' };
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const find = (re) => head.findIndex((h) => re.test(h));
    const iDate = find(/date|posted|time/);
    const iDesc = find(/desc|memo|payee|name|merchant|details|narrative|reference/);
    const iAmt = find(/^amount|amount$|^amt|value|sum/);
    const iDebit = find(/debit|withdraw|out|paid out|money out/);
    const iCredit = find(/credit|deposit|paid in|money in/);
    if (iDate < 0 || (iAmt < 0 && iDebit < 0)) return { items: [], error: 'Could not find date and amount columns. Expected headers like "Date", "Description", "Amount".' };
    const body = rows.slice(1);
    let signSpend = -1;
    if (iAmt >= 0 && iDebit < 0) {
      const vals = body.map((r) => parseAmount(r[iAmt])).filter((v) => !Number.isNaN(v));
      signSpend = vals.filter((v) => v < 0).length >= vals.length / 2 ? -1 : 1; // most rows are purchases
    }
    const items = [];
    let skipped = 0;
    for (const r of body) {
      const date = parseDate(r[iDate]);
      let spend = NaN;
      if (iDebit >= 0 && (r[iDebit] || '').trim()) spend = Math.abs(parseAmount(r[iDebit]));
      else if (iAmt >= 0) { const v = parseAmount(r[iAmt]); spend = Number.isNaN(v) ? NaN : v * signSpend; }
      if (!date || Number.isNaN(spend) || spend <= 0) { skipped++; continue; }
      const note = iDesc >= 0 ? (r[iDesc] || '').trim() : '';
      items.push({ date, amount: r2(spend), note: note.slice(0, 80), category: categorize(note) });
    }
    return { items, skipped };
  }

  const api = { CATEGORIES, emojiFor, simulateDebts, projectInvestments, healthScore, affordability, toICS, parseCSV, importTransactions, categorize, parseDate, parseAmount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Finance = api;
})(typeof window !== 'undefined' ? window : globalThis);
