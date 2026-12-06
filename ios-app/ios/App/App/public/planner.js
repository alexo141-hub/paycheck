/*
 * Budget planner engine.
 *
 * Turns income schedules, bills and savings/investing goals into a plan that
 * says, for every pay period, which bills to pay (and when), how much to move
 * to each goal, and how much is left to spend.
 *
 * Optimisation objective: keep your spending money as EVEN as possible across
 * pay periods (measured per day, so a 13-day and a 31-day period compare
 * fairly). Formally it minimises  sum_p free_p^2 / days_p , which for a fixed
 * total is the same as minimising the day-weighted variance of daily spending
 * money. Tight periods get lifted first.
 *
 *  - Each bill occurrence can be funded from the paychecks its payment window
 *    allows (flexible bills have more choices; with "set aside" on, also from
 *    the paycheck before it).
 *  - "Splittable" bills (e.g. rent you save up for) and "auto" goals are split
 *    continuously by water-filling, iterated as block coordinate descent. The
 *    objective is strictly convex, so this converges to the best split.
 *  - Non-splittable bills are paid from one paycheck; which one is chosen by
 *    local search on top of the split solver.
 *
 * Works in the browser (window.Planner) and in Node (module.exports).
 */
(function (root) {
  'use strict';

  const DAY_MS = 86400000;

  // ---------- dates (all dates are integer day numbers, UTC) ----------
  function toDay(s) {
    if (!s) return null;
    const [y, m, d] = String(s).split('-').map(Number);
    if (!y || !m || !d) return null;
    return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
  }
  function fromDay(n) { return new Date(n * DAY_MS).toISOString().slice(0, 10); }
  function parts(n) {
    const d = new Date(n * DAY_MS);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  // m may be out of range (e.g. 13 => January next year); day is clamped to month length
  function dayOf(y, m, d) {
    const first = new Date(Date.UTC(y, m - 1, 1));
    const yy = first.getUTCFullYear(), mm = first.getUTCMonth() + 1;
    return Math.round(Date.UTC(yy, mm - 1, Math.min(Math.max(1, d), daysInMonth(yy, mm))) / DAY_MS);
  }
  function addMonths(n, k) { const p = parts(n); return dayOf(p.y, p.m + k, p.d); }
  function monthKey(n) { const p = parts(n); return p.y * 100 + p.m; }
  function monthStart(n) { const p = parts(n); return dayOf(p.y, p.m, 1); }
  function monthEnd(n) { const p = parts(n); return dayOf(p.y, p.m, 31); }
  function weekday(n) { return new Date(n * DAY_MS).getUTCDay(); }
  function todayStr() {
    const t = new Date();
    return fromDay(Math.round(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / DAY_MS));
  }
  function shiftWeekend(n, mode) {
    const w = weekday(n);
    if (mode === 'before') { if (w === 6) return n - 1; if (w === 0) return n - 2; }
    if (mode === 'after') { if (w === 6) return n + 2; if (w === 0) return n + 1; }
    return n;
  }

  /** All dates in [from, to] produced by an item's schedule fields. */
  function occurrences(item, from, to) {
    const out = [];
    const t = item.schedType;
    if (t === 'weekly' || t === 'everyNWeeks') {
      const step = (t === 'weekly' ? 1 : Math.max(1, Math.round(+item.every || 2))) * 7;
      const a = toDay(item.anchor) ?? from;
      for (let d = a + Math.ceil((from - a) / step) * step; d <= to; d += step) out.push(d);
    } else if (t === 'monthly' || t === 'semimonthly') {
      const days = t === 'monthly' ? [+item.day || 1] : [+item.day || 15, +item.day2 || 31];
      const p = parts(from);
      for (let i = -1; ; i++) {
        if (dayOf(p.y, p.m + i, 1) > to) break;
        for (const dd of days) {
          const d = dayOf(p.y, p.m + i, dd);
          if (d >= from && d <= to) out.push(d);
        }
      }
    } else if (t === 'yearly') {
      for (let y = parts(from).y - 1; y <= parts(to).y + 1; y++) {
        const d = dayOf(y, +item.month || 1, +item.day || 1);
        if (d >= from && d <= to) out.push(d);
      }
    } else if (t === 'once') {
      const d = toDay(item.date);
      if (d != null && d >= from && d <= to) out.push(d);
    }
    return [...new Set(out)].sort((a, b) => a - b);
  }

  // ---------- helpers ----------
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  const round2 = (v) => Math.round(v * 100) / 100;

  /** Round a split to `unit` while keeping its exact total. */
  function roundSplit(values, total, unit) {
    const u = unit > 0 ? unit : 0.01;
    const r = values.map((v) => Math.round(v / u) * u);
    let diff = round2(total - r.reduce((a, b) => a + b, 0));
    if (Math.abs(diff) >= 0.005 && r.length) {
      let i = 0;
      for (let j = 1; j < r.length; j++) if (values[j] > values[i]) i = j;
      r[i] += diff;
    }
    return r.map(round2);
  }

  /** Take `amount` from candidate periods so they end up as level (per day) as possible. */
  function waterfill(free, days, cands, amount) {
    if (!cands.length || amount <= 0) return cands.map(() => 0);
    const take = (L) => cands.reduce((s, p) => s + Math.max(0, free[p] - L * days[p]), 0);
    let hi = Math.max(...cands.map((p) => free[p] / days[p]));
    let lo = Math.min(...cands.map((p) => (free[p] - amount) / days[p])) - 1;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (take(mid) > amount) lo = mid; else hi = mid;
    }
    return cands.map((p) => Math.max(0, free[p] - hi * days[p]));
  }


  // ---------- main ----------
  /**
   * What a paycheck from this income usually is: the average of recent logged paychecks,
   * ignoring outliers (more than 20% away from the median, e.g. bonuses or short weeks).
   */
  function typicalPay(inc, entries, today) {
    const t = today == null ? toDay(todayStr()) : today;
    const vals = (entries || []).filter((e) => e.incomeId === inc.id && toDay(e.date) != null && toDay(e.date) <= t && toDay(e.date) > t - 200)
      .sort((a, b) => toDay(b.date) - toDay(a.date)).slice(0, 12).map((e) => num(e.amount)).filter((v) => v > 0);
    if (vals.length < 2 || inc.useHistory === false) return { amount: num(inc.amount), count: vals.length, used: 0, fromHistory: false };
    const sorted = [...vals].sort((a, b) => a - b);
    const med = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
    const keep = vals.filter((v) => Math.abs(v - med) <= med * 0.2);
    const avg = keep.reduce((s, v) => s + v, 0) / keep.length;
    return { amount: round2(avg), count: vals.length, used: keep.length, fromHistory: true };
  }

  function buildPlan(data, opts = {}) {
    const st = data.settings || {};
    const incomes = data.incomes || [];
    // Debts: minimum payments become bills; the optional monthly extra becomes a goal-like
    // allocation aimed at the debt chosen by the payoff strategy.
    const debts = (data.debts || []).filter((d) => num(d.balance) > 0);
    const expenses = [...(data.expenses || []), ...debts.filter((d) => num(d.minPayment) > 0).map((d) => ({
      id: 'debt:' + d.id, debtId: d.id, name: d.name || 'Debt', amount: Math.min(num(d.minPayment), num(d.balance)),
      category: 'Debt', schedType: 'monthly', day: num(d.dueDay) || 1, flexMode: d.flexMode || 'exact',
    }))];
    const goals = [...(data.goals || [])];
    if (num(st.debtExtra) > 0 && debts.length) {
      const order = [...debts].sort(st.debtStrategy === 'snowball'
        ? (a, b) => num(a.balance) - num(b.balance)
        : (a, b) => num(b.apr) - num(a.apr) || num(a.balance) - num(b.balance));
      const t = order[0];
      goals.push({ id: 'debt-extra', debtId: t.id, name: `Extra payment: ${t.name}`, kind: 'debt', mode: 'monthly', amount: num(st.debtExtra), strategy: 'auto' });
    }
    const entries = data.paydayEntries || [];
    const unit = st.roundTo === undefined || st.roundTo === '' ? 1 : num(st.roundTo);
    const cur = st.currency || '$';
    const money = (v) => `${v < 0 ? '-' : ''}${cur}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(round2(Math.abs(v))) ? 0 : 2, maximumFractionDigits: 2 })}`;
    const setAside = st.allowSetAside !== false;

    const today = toDay(opts.today || todayStr());
    // Default start: the most recent payday (so the current pay period is planned in full).
    // A bank balance entered recently anchors the plan: it is everything you have on that day,
    // including paychecks already received, so the plan starts there.
    const bankDay = st.bankDate ? toDay(st.bankDate) : null;
    const useBank = bankDay != null && st.bankBalance !== '' && st.bankBalance != null && !isNaN(+st.bankBalance) && bankDay <= today && bankDay > today - 62;
    let start = toDay(st.startDate);
    if (start == null && useBank) start = bankDay;
    if (start == null) {
      start = today;
      let last = null;
      for (const inc of incomes) {
        for (const raw of occurrences(inc, today - 70, today + 5)) {
          const d = shiftWeekend(raw, inc.weekend);
          if (d <= today && (last == null || d > last)) last = d;
        }
      }
      for (const e of entries) { const d = toDay(e.date); if (d != null && d <= today && d > today - 70 && (last == null || d > last)) last = d; }
      if (last != null) start = last;
    }
    const horizon = Math.min(24, Math.max(1, Math.round(num(st.horizonMonths) || 3)));
    const end = addMonths(start, horizon); // exclusive
    const lookAhead = end + 62;
    const warnings = [];

    // --- paychecks ---
    const pcs = [];
    for (const inc of incomes) {
      const typ = typicalPay(inc, entries, today).amount;
      for (const raw of occurrences(inc, start - 5, lookAhead)) {
        const d = shiftWeekend(raw, inc.weekend);
        if (d >= start && d <= lookAhead && !(useBank && d <= bankDay)) {
          pcs.push({ day: d, amount: typ, name: inc.name || 'Paycheck', incomeId: inc.id, actual: false });
        }
      }
    }
    for (const e of entries) {
      const d = toDay(e.date);
      if (d == null || d < start || d > lookAhead || (useBank && d <= bankDay)) continue;
      const match = e.incomeId && pcs.find((p) => p.incomeId === e.incomeId && !p.actual && Math.abs(p.day - d) <= 4);
      if (match) { match.day = d; match.amount = num(e.amount); match.actual = true; }
      else pcs.push({ day: d, amount: num(e.amount), name: e.note || 'Extra income', incomeId: e.incomeId || null, actual: true });
    }
    pcs.sort((a, b) => a.day - b.day);

    // --- pay periods (one per distinct payday; plus a "current balance" period if needed) ---
    const periods = [];
    const startBal = useBank ? num(st.bankBalance) : num(st.startingBalance);
    const inHorizon = pcs.filter((p) => p.day < end);
    if (!inHorizon.length || inHorizon[0].day > start) {
      periods.push({ day: start, sources: [{ name: 'Current balance', amount: startBal, actual: true }], isPay: false, bank: useBank });
    }
    for (const p of inHorizon) {
      let per = periods.length && periods[periods.length - 1].day === p.day ? periods[periods.length - 1] : null;
      if (!per) { per = { day: p.day, sources: [], isPay: true }; periods.push(per); }
      per.isPay = true;
      per.sources.push({ name: p.name, amount: p.amount, actual: p.actual, incomeId: p.incomeId });
    }
    if (periods[0].day === start && periods[0].isPay && startBal) {
      periods[0].sources.unshift({ name: 'Current balance', amount: startBal, actual: true });
    }
    const nextPayAfterEnd = pcs.find((p) => p.day >= end);
    periods.forEach((p, i) => {
      p.idx = i;
      p.endDay = i + 1 < periods.length ? periods[i + 1].day : (nextPayAfterEnd ? nextPayAfterEnd.day : end);
      p.days = Math.max(1, p.endDay - p.day);
      p.income = round2(p.sources.reduce((s, x) => s + x.amount, 0));
      p.payIncome = round2(p.sources.filter((x) => x.name !== 'Current balance').reduce((s, x) => s + x.amount, 0));
    });
    const P = periods.length;
    const periodFor = (d) => { let k = 0; for (let i = 0; i < P; i++) if (periods[i].day <= d) k = i; return k; };
    const days = periods.map((p) => p.days);

    if (!incomes.length && !entries.length) warnings.push({ level: 'critical', text: 'Add your income to start.' });

    // --- bill occurrences ---
    const bills = [];
    for (const ex of expenses) {
      const amt = num(ex.amount);
      if (amt <= 0) continue;
      for (const due of occurrences(ex, start - 62, lookAhead)) {
        let e = due, l = due;
        const mode = ex.flexMode || 'exact';
        if (mode === 'window') { e = due - Math.max(0, num(ex.before)); l = due + Math.max(0, num(ex.after)); }
        if (mode === 'month') { e = monthStart(due); l = monthEnd(due); }
        if (l < start || e >= end) continue;
        const ec = Math.max(e, start);
        const lc = Math.min(l, end - 1);
        const pe = periodFor(ec), pl = periodFor(lc);
        // How far ahead money may be set aside: splittable bills can be saved up for
        // (a month ahead, or a year for yearly bills); otherwise one paycheck if allowed.
        const ahead = ex.saveAhead != null ? num(ex.saveAhead) : ex.split ? (ex.schedType === 'yearly' ? 365 : 31) : 0;
        let ps = pe;
        if (ahead > 0) ps = periodFor(Math.max(start, ec - ahead));
        if (setAside && pe > 0) ps = Math.min(ps, pe - 1);
        const feasible = [];
        for (let i = ps; i <= pl; i++) feasible.push(i);
        bills.push({
          id: ex.id, debtId: ex.debtId || null, name: ex.name || 'Bill', category: ex.category || '', amount: amt,
          due, e: ec, l, flexible: mode !== 'exact', mode, feasible, latest: pl, assigned: pl,
          split: !!ex.split && feasible.length > 1,
        });
      }
    }

    // --- goal tasks ---
    const fixedGoal = []; // {p, goal, amount}
    const autoTasks = []; // {goal, amount, cands, month}
    const payIdx = periods.filter((p) => p.isPay).map((p) => p.idx);
    const months = [];
    for (let m = monthStart(start); m < end; m = addMonths(m, 1)) months.push(m);

    for (const g of goals) {
      const amt = num(g.amount);
      const mode = g.mode || 'monthly';
      if (mode === 'perPaycheck') {
        for (const i of payIdx) fixedGoal.push({ p: i, goal: g, amount: amt });
        continue;
      }
      if (mode === 'percent') {
        for (const i of payIdx) fixedGoal.push({ p: i, goal: g, amount: round2(periods[i].payIncome * amt / 100) });
        continue;
      }
      let monthly = amt, lastMonth = Infinity;
      if (mode === 'target') {
        const td = toDay(g.targetDate);
        const remaining = Math.max(0, amt - num(g.saved));
        if (td == null) { warnings.push({ level: 'warning', text: `Goal "${g.name}" needs a target date.` }); continue; }
        if (remaining <= 0) continue;
        const pS = parts(start), pT = parts(td);
        const n = (pT.y - pS.y) * 12 + (pT.m - pS.m) + 1;
        if (n < 1) { warnings.push({ level: 'warning', text: `Goal "${g.name}" target date has passed.` }); continue; }
        monthly = remaining / n;
        lastMonth = monthKey(td);
      }
      for (const m of months) {
        if (monthKey(m) > lastMonth) continue;
        const mAmt = monthly;
        const cands = payIdx.filter((i) => monthKey(periods[i].day) === monthKey(m));
        if (!cands.length) {
          if (monthEnd(m) >= end) continue; // partial month at the end of the plan window
          warnings.push({ level: 'warning', text: `No paycheck in ${fromDay(m).slice(0, 7)} in this plan window to fund "${g.name}".` });
          continue;
        }
        const strat = g.strategy || 'auto';
        if (strat === 'auto') { autoTasks.push({ goal: g, amount: mAmt, cands, month: m }); continue; }
        let split;
        if (strat === 'even') split = cands.map(() => mAmt / cands.length);
        else {
          let pick = cands[0];
          if (strat === 'last') pick = cands[cands.length - 1];
          if (strat === 'largest') pick = cands.reduce((a, b) => (periods[b].payIncome > periods[a].payIncome ? b : a));
          split = cands.map((c) => (c === pick ? mAmt : 0));
        }
        roundSplit(split, round2(mAmt), unit).forEach((v, k) => v && fixedGoal.push({ p: cands[k], goal: g, amount: v }));
      }
    }

    // --- solver ---
    // Continuous tasks: splittable bills + auto goals. Each is spread over its candidate periods.
    const tasks = [
      ...bills.filter((b) => b.split).map((b) => ({ bill: b, amount: b.amount, cands: b.feasible })),
      ...autoTasks,
    ];
    const atomic = bills.filter((b) => !b.split);
    const cost = (free) => free.reduce((s, f, i) => s + (f * f) / days[i], 0);

    function evaluate(optimize) {
      const free = periods.map((p) => p.income);
      for (const b of atomic) free[b.assigned] -= b.amount;
      for (const f of fixedGoal) free[f.p] -= f.amount;
      const alloc = tasks.map((t) => {
        // un-optimised baseline: bills from the last paycheck before they are due, goals evenly
        const x = optimize ? waterfill(free, days, t.cands, t.amount)
          : t.bill ? t.cands.map((c) => (c === t.bill.latest ? t.amount : 0))
          : t.cands.map(() => t.amount / t.cands.length);
        t.cands.forEach((p, k) => { free[p] -= x[k]; });
        return x;
      });
      if (optimize) {
        // block coordinate descent: re-level each task given all others
        for (let sweep = 0; sweep < 40; sweep++) {
          let delta = 0;
          tasks.forEach((t, i) => {
            t.cands.forEach((p, k) => { free[p] += alloc[i][k]; });
            const x = waterfill(free, days, t.cands, t.amount);
            t.cands.forEach((p, k) => { free[p] -= x[k]; delta = Math.max(delta, Math.abs(x[k] - alloc[i][k])); });
            alloc[i] = x;
          });
          if (delta < 0.01) break;
        }
      }
      // round each split to whole units (keeping totals exact) and recompute
      const out = [];
      tasks.forEach((t, i) => {
        const r = roundSplit(alloc[i], round2(t.amount), unit);
        t.cands.forEach((p, k) => { free[p] += alloc[i][k] - r[k]; if (r[k]) out.push({ p, task: t, amount: r[k] }); });
      });
      return { free, pieces: out, cost: cost(free), perDay: free.map((f, i) => f / days[i]) };
    }

    for (const b of bills) b.assigned = b.latest;
    const baseline = evaluate(false);
    let best = evaluate(opts.optimize !== false);
    if (opts.optimize !== false) {
      for (let pass = 0; pass < 20; pass++) {
        let improved = false;
        for (const b of atomic) {
          if (b.feasible.length < 2) continue;
          for (const p of b.feasible) {
            if (p === b.assigned) continue;
            const old = b.assigned;
            b.assigned = p;
            const ev = evaluate(true);
            if (ev.cost < best.cost - 1e-6) { best = ev; improved = true; } else b.assigned = old;
          }
        }
        if (!improved) break;
      }
    }

    // --- assemble output ---
    const out = periods.map((p) => ({
      date: fromDay(p.day), endDate: fromDay(p.endDay - 1), days: p.days, isPay: p.isPay, bank: !!p.bank,
      income: p.income, sources: p.sources, bills: [], goals: [], billsTotal: 0, savingsTotal: 0, investingTotal: 0, debtTotal: 0,
    }));
    const billPieces = [
      ...atomic.map((b) => ({ p: b.assigned, b, amount: b.amount })),
      ...best.pieces.filter((x) => x.task.bill).map((x) => ({ p: x.p, b: x.task.bill, amount: x.amount })),
    ];
    // a split bill is paid once: when its last piece of money has arrived
    const payDay = new Map();
    for (const { p: pi, b } of billPieces) payDay.set(b, Math.max(payDay.get(b) ?? -Infinity, periods[pi].day, b.e));
    for (const { p: pi, b, amount } of billPieces) {
      const p = out[pi];
      const payOn = payDay.get(b);
      p.bills.push({
        key: `bill|${b.id}|${fromDay(b.due)}|${fromDay(periods[pi].day)}`, expenseId: b.id, debtId: b.debtId,
        name: b.name, category: b.category, amount, total: b.amount, partial: amount < b.amount - 0.005,
        due: fromDay(b.due), payOn: fromDay(payOn),
        windowStart: fromDay(b.e), windowEnd: fromDay(b.l), flexible: b.flexible,
        setAside: payOn >= periods[pi].endDay, // money is held from this paycheck for a later bill
        moved: pi !== b.latest,
      });
      p.billsTotal += amount;
    }
    const goalTotals = {};
    const autoGoalPieces = best.pieces.filter((x) => x.task.goal).map((x) => ({ p: x.p, goal: x.task.goal, amount: x.amount }));
    for (const f of [...fixedGoal, ...autoGoalPieces]) {
      if (!f.amount) continue;
      const p = out[f.p];
      const ex = p.goals.find((x) => x.id === f.goal.id);
      if (ex) ex.amount = round2(ex.amount + f.amount);
      else p.goals.push({ key: `goal|${f.goal.id}|${p.date}`, id: f.goal.id, debtId: f.goal.debtId || null, name: f.goal.name, kind: f.goal.kind || 'savings', amount: round2(f.amount) });
      const kind = f.goal.kind || 'savings';
      if (kind === 'investing') p.investingTotal += f.amount; else if (kind === 'debt') p.debtTotal += f.amount; else p.savingsTotal += f.amount;
      goalTotals[f.goal.id] = goalTotals[f.goal.id] || { name: f.goal.name, kind: f.goal.kind || 'savings', total: 0 };
      goalTotals[f.goal.id].total = round2(goalTotals[f.goal.id].total + f.amount);
    }
    let bal = 0;
    out.forEach((p, i) => {
      p.bills.sort((a, b) => a.payOn.localeCompare(b.payOn));
      p.billsTotal = round2(p.billsTotal);
      p.savingsTotal = round2(p.savingsTotal);
      p.investingTotal = round2(p.investingTotal);
      p.debtTotal = round2(p.debtTotal);
      p.free = round2(best.free[i]);
      p.freePerDay = round2(best.free[i] / days[i]);
      p.freePerWeek = round2(best.free[i] / days[i] * 7);
      bal += p.free;
      p.cumulativeFree = round2(bal);
    });

    // --- summary & insights ---
    const sum = (k) => round2(out.reduce((s, p) => s + p[k], 0));
    const totals = { income: sum('income'), bills: sum('billsTotal'), savings: sum('savingsTotal'), investing: sum('investingTotal'), debt: sum('debtTotal'), free: sum('free') };
    const payIncome = round2(periods.reduce((s, p) => s + p.payIncome, 0));
    const tight = out.reduce((a, b) => (b.freePerDay < a.freePerDay ? b : a), out[0]);
    const baseTightIdx = baseline.perDay.indexOf(Math.min(...baseline.perDay));
    const baseTight = { date: fromDay(periods[baseTightIdx].day), free: round2(baseline.free[baseTightIdx]), perDay: baseline.perDay[baseTightIdx] };

    for (const p of out) {
      if (p.free < 0) warnings.push({ level: 'critical', text: `${p.isPay ? 'Paycheck of' : 'Money on'} ${new Date(p.date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })} is short by ${money(-p.free)}. Lower a goal or make a bill flexible.` });
    }
    if (totals.free < 0) warnings.push({ level: 'critical', text: `Plan spends ${money(-totals.free)} more than you earn.` });

    const insights = [];
    const weeks = (out.reduce((s, p) => s + p.days, 0)) / 7;
    insights.push({ key: 'weekly', text: `${money(round2(totals.free / Math.max(1, weeks)))}/week to spend after bills and goals.` });
    if (payIncome > 0) {
      const rate = (totals.savings + totals.investing + totals.debt) / payIncome * 100;
      insights.push({ key: 'rate', text: `${Math.round(rate)}% of pay goes to savings${totals.debt ? ', investing and debt' : ' and investing'}.` });
      insights.push({ key: 'bills', text: `Bills take ${Math.round(totals.bills / payIncome * 100)}% of pay.` });
    }
    if (tight.freePerDay * 7 > baseTight.perDay * 7 + 1) {
      insights.push({ key: 'opt', text: `Smart planning lifts your tightest week from ${money(round2(baseTight.perDay * 7))} to ${money(tight.freePerWeek)}.` });
    }
    const moved = billPieces.filter((x) => x.p !== x.b.latest).length;
    if (moved) insights.push({ key: 'moved', text: `${moved} bill${moved > 1 ? 's' : ''} paid from an earlier paycheck to even things out.` });
    const cats = {};
    for (const b of bills) cats[b.category || b.name] = (cats[b.category || b.name] || 0) + b.amount;
    const topCat = Object.entries(cats).sort((a, b) => b[1] - a[1])[0];
    if (topCat) insights.push({ key: 'top', text: `Biggest cost: ${topCat[0]} (${money(round2(topCat[1]))}).` });

    return {
      start: fromDay(start), end: fromDay(end - 1), periods: out, totals, payIncome,
      goals: Object.values(goalTotals), warnings, insights,
      tightest: { date: tight.date, free: tight.free, perWeek: tight.freePerWeek },
      baselineTightest: { date: baseTight.date, free: baseTight.free, perWeek: round2(baseTight.perDay * 7) },
    };
  }

  /** Compact plain-text version of a plan, used as context for the local AI. */
  function planToText(plan, data, cur = '$') {
    const m = (v) => `${v < 0 ? '-' : ''}${cur}${Math.abs(v).toFixed(2)}`;
    const L = [];
    L.push(`PLAN ${plan.start} to ${plan.end}`);
    L.push(`Totals: income ${m(plan.totals.income)}, bills ${m(plan.totals.bills)}, savings ${m(plan.totals.savings)}, investing ${m(plan.totals.investing)}, free to spend ${m(plan.totals.free)}`);
    L.push(`Tightest period: ${plan.tightest.date} with ${m(plan.tightest.free)} free (${m(plan.tightest.perWeek)}/week).`);
    L.push('', 'INCOME SOURCES:');
    for (const i of data.incomes || []) L.push(`- ${i.name}: ${m(+i.amount)} (${i.schedType}${i.schedType === 'everyNWeeks' ? ` every ${i.every} weeks` : ''})`);
    L.push('', 'RECURRING EXPENSES:');
    for (const e of data.expenses || []) L.push(`- ${e.name} (${e.category || 'uncategorized'}): ${m(+e.amount)}, ${e.schedType}${e.day ? ` day ${e.day}` : ''}, timing ${e.flexMode || 'exact'}${e.split ? ', can be saved up across paychecks' : ''}`);
    L.push('', 'GOALS:');
    for (const g of data.goals || []) L.push(`- ${g.name} [${g.kind}]: ${g.mode === 'percent' ? g.amount + '%' : m(+g.amount)} ${g.mode}${g.mode === 'target' ? ` by ${g.targetDate}, already saved ${m(+g.saved || 0)}` : ''}, strategy ${g.strategy || 'auto'}`);
    L.push('', 'PAY PERIODS:');
    for (const p of plan.periods) {
      L.push(`* ${p.date} to ${p.endDate} (${p.days} days): income ${m(p.income)}`);
      for (const b of p.bills) L.push(`    bill ${b.name} ${m(b.amount)}${b.partial ? ` (part of ${m(b.total)})` : ''} due ${b.due}, pay on ${b.payOn}${b.setAside ? ' (set aside from this paycheck)' : ''}${b.flexible ? ' [flexible]' : ''}`);
      for (const g of p.goals) L.push(`    ${g.kind} -> ${g.name} ${m(g.amount)}`);
      L.push(`    free to spend ${m(p.free)} (${m(p.freePerWeek)}/week)`);
    }
    if (plan.warnings.length) { L.push('', 'WARNINGS:'); for (const w of plan.warnings) L.push(`- ${w.text}`); }
    return L.join('\n');
  }

  /** Next n dates (YYYY-MM-DD) of an item's schedule on or after `from`. */
  function nextDates(item, from, n = 3, weekend) {
    const f = toDay(from || todayStr());
    return occurrences(item, f - 3, f + 800).map((d) => shiftWeekend(d, weekend)).filter((d) => d >= f).slice(0, n).map(fromDay);
  }
  /** How many times per month a schedule occurs on average. */
  function monthlyFactor(item) {
    switch (item.schedType) {
      case 'weekly': return 52 / 12;
      case 'everyNWeeks': return 52 / 12 / Math.max(1, +item.every || 2);
      case 'semimonthly': return 2;
      case 'monthly': return 1;
      case 'yearly': return 1 / 12;
      default: return 0;
    }
  }
  const api = { buildPlan, planToText, typicalPay, occurrences, toDay, fromDay, todayStr, addMonths, nextDates, monthlyFactor, daysInMonth, parts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Planner = api;
})(typeof window !== 'undefined' ? window : globalThis);
