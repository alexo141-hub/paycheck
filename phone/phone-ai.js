/*
 * On-device AI for the phone-only build.
 * Runs a small language model inside Safari with WebGPU (WebLLM). The model is
 * downloaded once (from Hugging Face) and cached on the device; after that it
 * works offline. Your budget data is never sent anywhere.
 */
(function () {
  'use strict';

  const MODELS = [
    { base: 'Llama-3.2-1B-Instruct', label: 'Llama 3.2 1B', size: '≈0.9 GB', note: 'Recommended. Works on most recent iPhones.' },
    { base: 'Qwen2.5-1.5B-Instruct', label: 'Qwen 2.5 1.5B', size: '≈1.6 GB', note: 'Better answers. Needs a newer iPhone (Pro models from iPhone 15 on).' },
    { base: 'Qwen2.5-0.5B-Instruct', label: 'Qwen 2.5 0.5B', size: '≈0.5 GB', note: 'Smallest and fastest, but the weakest answers.' },
  ];
  const SYSTEM = `You are a careful personal-finance assistant running privately on the user's phone.
You get the user's budget plan, computed by a planner. Use ONLY these numbers and never invent amounts.
Show simple arithmetic when you add or subtract. Be brief and practical: a few bullet points with dollar amounts and dates.`;

  const st = {
    webllm: null, engine: null, modelId: null, loading: false, progress: '', error: '',
    support: null, cached: {}, chat: [], busy: false, choice: localStorage.getItem('pp-ai-model') || MODELS[0].base,
  };
  let ctx = null;
  let host = null;

  async function checkSupport() {
    if (!('gpu' in navigator)) return { ok: false, why: 'This browser does not support WebGPU, which the on-device AI needs. On iPhone it needs iOS 26 or newer. Everything else in the app works without AI.' };
    try {
      const ad = await navigator.gpu.requestAdapter();
      if (!ad) return { ok: false, why: 'WebGPU is present but no GPU adapter is available on this device.' };
      return { ok: true, f16: ad.features.has('shader-f16') };
    } catch (e) { return { ok: false, why: 'WebGPU error: ' + e.message }; }
  }
  const fullId = (base) => `${base}-${st.support && st.support.f16 ? 'q4f16_1' : 'q4f32_1'}-MLC`;

  async function lib() {
    if (!st.webllm) st.webllm = await import('./vendor/web-llm.js');
    return st.webllm;
  }

  async function refreshCache() {
    try {
      const w = await lib();
      for (const m of MODELS) st.cached[m.base] = await w.hasModelInCache(fullId(m.base));
    } catch { /* ignore */ }
  }

  async function start() {
    if (st.loading) return;
    st.loading = true; st.error = ''; st.progress = 'Starting…';
    paint();
    try {
      const w = await lib();
      if (st.engine) { await st.engine.unload(); st.engine = null; }
      const id = fullId(st.choice);
      st.engine = await w.CreateMLCEngine(id, {
        initProgressCallback: (r) => { st.progress = r.text; paintProgress(); },
      });
      st.modelId = id;
      st.cached[st.choice] = true;
    } catch (e) {
      st.error = `Could not start the model: ${e.message || e}. It may need more memory than this phone has. Try a smaller model.`;
      st.engine = null;
    }
    st.loading = false;
    paint();
  }

  async function remove(base) {
    if (!confirm('Delete this downloaded model from the phone?')) return;
    const w = await lib();
    if (st.engine && st.modelId === fullId(base)) { await st.engine.unload(); st.engine = null; st.modelId = null; }
    await w.deleteModelAllInfoInCache(fullId(base));
    st.cached[base] = false;
    paint();
  }

  // Small models have small context windows, so send a compact version of the plan.
  function compactPlan() {
    const { plan, data, cur } = ctx;
    const m = (v) => `${v < 0 ? '-' : ''}${cur}${Math.round(Math.abs(v))}`;
    const L = [`Today: ${new Date().toISOString().slice(0, 10)}. Plan ${plan.start} to ${plan.end}.`,
      `Totals: income ${m(plan.totals.income)}, bills ${m(plan.totals.bills)}, savings ${m(plan.totals.savings)}, investing ${m(plan.totals.investing)}, free to spend ${m(plan.totals.free)}.`,
      `Goals: ${(data.goals || []).map((g) => `${g.name} (${g.kind}, ${g.mode === 'percent' ? g.amount + '% of pay' : m(+g.amount) + ' ' + g.mode}${g.mode === 'target' ? ' by ' + g.targetDate + ', saved ' + m(+g.saved || 0) : ''})`).join('; ') || 'none'}.`,
      'Pay periods:'];
    for (const p of plan.periods.slice(0, 10)) {
      const bills = p.bills.map((b) => `${b.name} ${m(b.amount)}${b.partial ? ' (part)' : ''}`).join(', ');
      const goals = p.goals.map((g) => `${g.name} ${m(g.amount)}`).join(', ');
      L.push(`- ${p.date}: income ${m(p.income)}; bills: ${bills || 'none'}; to goals: ${goals || 'none'}; free ${m(p.free)} (${m(p.freePerWeek)}/week)`);
    }
    if (plan.warnings.length) L.push('Warnings: ' + plan.warnings.map((w) => w.text).join(' '));
    return L.join('\n');
  }

  async function ask(q) {
    if (st.busy || !st.engine) return;
    st.busy = true;
    const history = st.chat.filter((x) => x.role !== 'error').slice(-4).map(({ role, content }) => ({ role, content }));
    st.chat.push({ role: 'user', content: q });
    const msg = { role: 'assistant', content: '…' };
    st.chat.push(msg);
    paint();
    try {
      const stream = await st.engine.chat.completions.create({
        messages: [{ role: 'system', content: SYSTEM + '\n\nPLAN:\n' + compactPlan() }, ...history, { role: 'user', content: q }],
        temperature: 0.2, max_tokens: 600, stream: true,
      });
      msg.content = '';
      for await (const chunk of stream) {
        msg.content += (chunk.choices[0] && chunk.choices[0].delta && chunk.choices[0].delta.content) || '';
        paintLastMessage(msg);
      }
    } catch (e) {
      st.chat.pop();
      st.chat.push({ role: 'error', content: 'The model stopped: ' + (e.message || e) });
    }
    st.busy = false;
    paint();
  }

  // ---------- rendering ----------
  function paintProgress() {
    const n = host && host.querySelector('#aiProgress');
    if (n) n.textContent = st.progress;
  }
  function paintLastMessage(msg) {
    const log = host && host.querySelector('#chatLog');
    if (!log || !log.lastElementChild) return;
    log.lastElementChild.innerHTML = ctx.md(msg.content);
    log.scrollTop = log.scrollHeight;
  }
  function paint() {
    if (!host || !ctx.isActive()) return;
    const { esc, md } = ctx;
    if (!st.support) {
      host.innerHTML = '<div class="card">Checking whether this device can run AI…</div>';
      return;
    }
    if (!st.support.ok) {
      host.innerHTML = `<div class="card"><h2>On-device AI</h2><p><i class="status-dot" style="background:var(--warning)"></i>${esc(st.support.why)}</p></div>`;
      return;
    }
    const models = MODELS.map((mo) => `<label style="display:flex;gap:8px;align-items:flex-start;margin:6px 0">
        <input type="radio" name="aimodel" value="${mo.base}" ${st.choice === mo.base ? 'checked' : ''} ${st.loading ? 'disabled' : ''}>
        <span><strong>${mo.label}</strong> <span class="muted small">${mo.size}${st.cached[mo.base] ? ' · downloaded' : ''}</span><br><span class="muted small">${mo.note}</span>
        ${st.cached[mo.base] ? ` <button class="btn small danger" data-del="${mo.base}" type="button">Delete</button>` : ''}</span></label>`).join('');
    const running = st.engine && st.modelId === fullId(st.choice);
    host.innerHTML = `
      <div class="card"><h2>On-device AI <span class="tag">experimental</span></h2>
        <p class="muted small">A small AI model runs privately on this phone. The first start downloads it once over Wi-Fi. After that it works offline, and your budget is never sent anywhere.</p>
        ${models}
        <div style="margin-top:10px">${running ? '<span><i class="status-dot" style="background:var(--good)"></i>Model is running.</span>'
          : `<button class="btn primary" id="aiStart" ${st.loading ? 'disabled' : ''}>${st.loading ? 'Loading…' : st.cached[st.choice] ? 'Start model' : 'Download & start'}</button>`}</div>
        ${st.loading ? `<p class="small" id="aiProgress">${esc(st.progress)}</p><p class="muted small">Keep the app open while it loads.</p>` : ''}
        ${st.error ? `<p class="neg small">${esc(st.error)}</p>` : ''}
      </div>
      <div class="card">
        <div class="chat" id="chatLog">${st.chat.length ? st.chat.map((x) => `<div class="msg ${x.role}">${x.role === 'user' ? esc(x.content) : md(x.content)}</div>`).join('') : '<div class="muted">Start the model, then ask about your plan. Small on-device models make mistakes, so double-check any numbers against the Dashboard.</div>'}</div>
        <form class="chat-input" id="chatForm"><input id="chatQ" placeholder="${st.engine ? 'Ask about your plan…' : 'Start the model first'}" ${st.engine && !st.busy ? '' : 'disabled'} autocomplete="off"><button class="btn primary" ${st.engine && !st.busy ? '' : 'disabled'}>Ask</button></form>
        <div class="chips">${['Explain my plan simply', 'Which paycheck is tightest?', 'Can I afford $200 extra this month?'].map((q) => `<button class="btn small" data-q="${esc(q)}" ${st.engine && !st.busy ? '' : 'disabled'}>${esc(q)}</button>`).join('')}
        ${st.chat.length ? '<button class="btn small danger" id="clearChat">Clear chat</button>' : ''}</div>
      </div>`;
    host.querySelectorAll('input[name=aimodel]').forEach((r) => { r.onchange = () => { st.choice = r.value; localStorage.setItem('pp-ai-model', r.value); paint(); }; });
    host.querySelectorAll('[data-del]').forEach((b) => { b.onclick = (e) => { e.preventDefault(); remove(b.dataset.del); }; });
    const sb = host.querySelector('#aiStart'); if (sb) sb.onclick = start;
    host.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => ask(b.dataset.q); });
    const cc = host.querySelector('#clearChat'); if (cc) cc.onclick = () => { st.chat = []; paint(); };
    host.querySelector('#chatForm').onsubmit = (e) => { e.preventDefault(); const q = host.querySelector('#chatQ').value.trim(); if (q) ask(q); };
    const log = host.querySelector('#chatLog'); log.scrollTop = log.scrollHeight;
  }

  window.PhoneAI = {
    render(el, c) {
      host = el; ctx = c;
      paint();
      if (!st.support) {
        checkSupport().then(async (s) => {
          st.support = s;
          paint();
          if (s.ok) { await refreshCache(); paint(); }
        });
      }
    },
  };
})();
