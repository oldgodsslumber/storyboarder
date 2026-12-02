/* copilotjobs.js — Microsoft 365 Copilot as the text writer.
 *
 * Copilot replaces GEMINI only: every text→text call (shot prompts, coverage,
 * cleanup, rewrites, characters) already goes through SB.Prompts.ask, and the
 * 'copilot' provider routes that here. ImagineArt is untouched.
 *
 * M365 Copilot has no API a page can send work to, so this is a mailbox. Asks
 * are gathered for a moment and posted as one batch to storyboarder-mcp
 * (https://storyboarder-mcp.web.app/api). The user then says "write my
 * storyboard prompts" in Copilot, whose agent fetches the jobs and submits the
 * answers through MCP tools on the same server. This polls for the answers and
 * resolves each ask() with its JSON, so every caller — and every check the app
 * runs on an answer — works exactly as it does with Gemini.
 *
 * The URL and token live in localStorage, like the Gemini key, and never in a
 * .storyboard.
 */
(function (SB) {
  'use strict';

  const KEY = 'sb.copilotMcp';
  const DEFAULT_URL = 'https://storyboarder-mcp.web.app';
  const COLLECT_MS = 700;           // gather asks fired together into one batch
  const POLL_VISIBLE = 4000, POLL_HIDDEN = 20000;
  const PHRASE = 'write my storyboard prompts';

  /* ---------------- config ---------------- */

  function config() {
    let v = {};
    try { v = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { v = {}; }
    return { url: v.url || '', token: v.token || '' };
  }
  function setConfig(v) {
    const clean = {
      url: String((v && v.url) || '').trim().replace(/\/+$/, ''),
      token: SB.cleanKey ? SB.cleanKey(v && v.token) : String((v && v.token) || '').trim()
    };
    try {
      if (clean.url || clean.token) localStorage.setItem(KEY, JSON.stringify(clean));
      else localStorage.removeItem(KEY);
    } catch (e) { }
  }
  function base(url) {
    return String(url || config().url || DEFAULT_URL).trim().replace(/\/+$/, '');
  }
  function ready() { return !!config().token; }

  function cerr(msg, extra) {
    const e = new Error(msg);
    e.copilot = true;           // never the AI Studio dialog: this path never calls Google
    if (extra) Object.assign(e, extra);
    return e;
  }

  /* ---------------- transport ---------------- */

  function call(method, path, body, cfg) {
    cfg = cfg || config();
    const url = base(cfg.url) + path;
    const opts = { method: method, headers: { 'Authorization': 'Bearer ' + cfg.token } };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(url, opts).catch(function (e) {
      throw cerr('storyboarder-mcp could not be reached (' + base(cfg.url) + '). ' +
        'Check the server address in Settings → API, and your connection.', { unreachable: true, detail: e && e.message });
    }).then(function (r) {
      return r.text().then(function (t) {
        let j = null;
        try { j = t ? JSON.parse(t) : {}; } catch (e) { j = null; }
        if (!r.ok) {
          const why = (j && j.error) || ('HTTP ' + r.status);
          if (r.status === 401 || r.status === 403) {
            throw cerr('storyboarder-mcp refused the token (' + why + '). Check the board token in ' +
              'Settings → API → Microsoft 365 Copilot.', { status: r.status });
          }
          throw cerr('storyboarder-mcp: ' + why, { status: r.status });
        }
        if (!j) throw cerr('storyboarder-mcp answered, but not with JSON. Is the address right?');
        return j;
      });
    });
  }

  /* Settings → "Test connection": the values typed, not the saved ones. */
  function ping(url, token) {
    return call('GET', '/api/ping', undefined, { url: url, token: SB.cleanKey ? SB.cleanKey(token) : token });
  }

  /* ---------------- the queue ---------------- */

  const collecting = [];     // asks not yet posted: { job, resolve, reject }
  const sending = [];        // chunks whose POST has not come back: { items, cancelled }
  const waiting = {};        // job id → { resolve, reject, at }
  let collectTimer = null, pollTimer = null, failures = 0, authFailed = false;
  let polling = false, pollAgain = false;

  function waitingIds() { return Object.keys(waiting); }
  function sendingCount() {
    return sending.reduce(function (n, c) { return n + (c.cancelled ? 0 : c.items.length); }, 0);
  }
  function pending() { return waitingIds().length + collecting.length + sendingCount(); }

  /* The server keeps a delivered answer for a while in case the response
     carrying it was lost; once it is safely here, it is deleted. Best effort:
     the server sweeps it anyway. */
  function forget(ids) {
    if (!ids.length) return;
    call('DELETE', '/api/jobs?ids=' + ids.map(encodeURIComponent).join(',')).catch(function () { });
  }

  function ask(text, schema, system, label) {
    if (!ready()) return Promise.reject(cerr(notReady()));
    return new Promise(function (resolve, reject) {
      collecting.push({
        job: { text: String(text || ''), system: system ? String(system) : '', schema: schema || null, label: label || '' },
        resolve: resolve, reject: reject
      });
      if (!collectTimer) collectTimer = setTimeout(flush, COLLECT_MS);
      paint();
    });
  }

  function flush() {
    collectTimer = null;
    const batch = collecting.splice(0, collecting.length);
    if (!batch.length) return;
    const stamp = String(Date.now());
    /* the server takes 50 per POST */
    const chunks = [];
    for (let i = 0; i < batch.length; i += 50) chunks.push(batch.slice(i, i + 50));
    /* All tracked from the start, so the banner and "Cancel all" see every
       job — but POSTed one after another. Sent at once, chunks that together
       crossed the server's waiting-job limit each saw the others land and
       every one backed out; one at a time, only the overflow is refused. */
    const sends = chunks.map(function (chunk) {
      const s = { items: chunk, cancelled: false };
      sending.push(s);
      return s;
    });
    sends.reduce(function (prev, s) {
      return prev.then(function () { return post(s, stamp); });
    }, Promise.resolve());
    paint();
  }

  function post(s, stamp) {
    const chunk = s.items;
    const done = function () { const i = sending.indexOf(s); if (i >= 0) sending.splice(i, 1); };
    /* cancelled before its turn: never sent */
    if (s.cancelled) { done(); paint(); return Promise.resolve(); }
    return call('POST', '/api/jobs', {
      jobs: chunk.map(function (x) { return Object.assign({ batch: stamp }, x.job); })
    }).then(function (r) {
      done();
      const ids = (r && r.ids) || [];
      /* cancelled while in flight: the callers were told already; the
         server's copies go now, or Copilot would write them for nobody */
      if (s.cancelled) { forget(ids.filter(Boolean)); paint(); return; }
      chunk.forEach(function (x, i) {
        if (!ids[i]) { x.reject(cerr('storyboarder-mcp did not take this job.')); return; }
        waiting[ids[i]] = { resolve: x.resolve, reject: x.reject, at: Date.now() };
      });
      paint();
      schedule(true);
    }).catch(function (e) {
      done();
      if (!s.cancelled) chunk.forEach(function (x) { x.reject(e); });
      paint();
    });
  }

  function schedule(soon) {
    /* One poll at a time. A second one starting while the first was out (a
       flush, the tab coming back) could cross it; with "soon" asked for, the
       running poll schedules the next one quickly when it lands. */
    if (polling) { if (soon) pollAgain = true; return; }
    if (pollTimer) clearTimeout(pollTimer);
    pollTimer = null;
    if (!waitingIds().length) return;
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
    pollTimer = setTimeout(poll, soon ? 1500 : (hidden ? POLL_HIDDEN : POLL_VISIBLE));
  }

  function settle(r, collected) {
    ((r && r.jobs) || []).forEach(function (j) {
      const w = waiting[j.id];
      if (!w) return;
      if (j.status === 'done') {
        delete waiting[j.id];
        collected.push(j.id);
        w.resolve(j.result || {});
      } else if (j.status === 'failed') {
        delete waiting[j.id];
        collected.push(j.id);
        w.reject(cerr('Copilot could not do this one: ' + (j.error || 'no reason given') + '.'));
      } else if (j.status === 'gone') {
        delete waiting[j.id];
        w.reject(cerr('That Copilot job is gone from the server (cancelled, or older than a day).'));
      }
    });
  }

  function poll() {
    pollTimer = null;
    const ids = waitingIds();
    if (!ids.length) return;
    polling = true;
    pollAgain = false;
    const chunks = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    const collected = [];
    let failed = 0, auth = false;
    /* each chunk on its own: one failing no longer throws away what the
       others brought back */
    Promise.all(chunks.map(function (c) {
      return call('GET', '/api/jobs?ids=' + c.map(encodeURIComponent).join(','))
        .then(function (r) { settle(r, collected); })
        .catch(function (e) { failed++; if (e && (e.status === 401 || e.status === 403)) auth = true; });
    })).then(function () {
      failures = failed ? failures + 1 : 0;   // keep trying: the jobs are safe on the server for a day
      authFailed = auth;
      forget(collected);
      polling = false;
      paint();
      schedule(pollAgain);
    });
  }

  /* Cancel everything still waiting: the server forgets the jobs, and each
   * caller's promise rejects, which every caller already reports as a failure. */
  function cancelAll() {
    const ids = waitingIds();
    const pend = collecting.splice(0, collecting.length);
    if (collectTimer) { clearTimeout(collectTimer); collectTimer = null; }
    if (ids.length) call('DELETE', '/api/jobs?ids=' + ids.map(encodeURIComponent).join(',')).catch(function () { });
    const e = function () { return cerr('Cancelled — Copilot was not asked.', { cancelled: true }); };
    pend.forEach(function (x) { x.reject(e()); });
    /* still on their way to the server: told now, withdrawn when the POST lands */
    sending.forEach(function (s) {
      if (s.cancelled) return;
      s.cancelled = true;
      s.items.forEach(function (x) { x.reject(e()); });
    });
    ids.forEach(function (id) { const w = waiting[id]; delete waiting[id]; w.reject(e()); });
    paint();
    schedule(false);
  }

  /* A closed tab cannot collect its answers, so it withdraws its jobs rather
   * than leave Copilot writing for nobody. */
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pagehide', function (ev) {
      /* kept for the Back button, the page comes back and polls again —
         withdrawing its jobs then failed every one of them */
      if (ev && ev.persisted) return;
      const ids = waitingIds();
      if (!ids.length || !ready()) return;
      try {
        fetch(base() + '/api/jobs?ids=' + ids.map(encodeURIComponent).join(','), {
          method: 'DELETE', keepalive: true, headers: { 'Authorization': 'Bearer ' + config().token }
        });
      } catch (e) { }
    });
    if (typeof document !== 'undefined' && document.addEventListener) {
      window.addEventListener('pageshow', function (ev) {
        if (ev && ev.persisted && waitingIds().length) schedule(true);
      });
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible' && waitingIds().length) schedule(true);
      });
    }
  }

  /* ---------------- the banner ---------------- */

  let bar = null;
  function paint() {
    if (typeof document === 'undefined' || !document.body || !SB.el) return;
    const n = pending();
    if (!n) { if (bar) { bar.remove(); bar = null; } return; }
    if (!bar) {
      bar = SB.el('div', 'copilot-bar');
      bar.setAttribute('role', 'status');
      document.body.appendChild(bar);
    }
    bar.innerHTML = '';
    const msg = SB.el('span', 'copilot-msg');
    if (!waitingIds().length) {
      msg.textContent = 'Sending ' + n + ' job' + (n === 1 ? '' : 's') + ' to Copilot…';
    } else {
      msg.appendChild(document.createTextNode(n + ' job' + (n === 1 ? '' : 's') +
        ' waiting for Copilot. In Copilot, say '));
      msg.appendChild(SB.el('b', null, '“' + PHRASE + '”'));
      msg.appendChild(document.createTextNode('.'));
      if (authFailed) {
        msg.appendChild(SB.el('span', 'copilot-warn', ' storyboarder-mcp refused the board token — check it in ' +
          'Settings → API → Microsoft 365 Copilot.'));
      } else if (failures >= 3) {
        msg.appendChild(SB.el('span', 'copilot-warn', ' Can’t reach storyboarder-mcp — still trying.'));
      }
    }
    bar.appendChild(msg);
    const copy = SB.el('button', 'mini', 'Copy phrase');
    copy.title = 'Copy “' + PHRASE + '” to paste into Copilot';
    copy.onclick = function () {
      try {
        navigator.clipboard.writeText(PHRASE).then(function () { copy.textContent = 'Copied'; });
      } catch (e) { }
    };
    bar.appendChild(copy);
    const cancel = SB.el('button', 'mini', 'Cancel all');
    cancel.onclick = cancelAll;
    bar.appendChild(cancel);
  }

  function notReady() {
    return 'No storyboard-mcp token. Add the board token in Settings → API → Microsoft 365 Copilot.';
  }

  SB.CopilotJobs = {
    DEFAULT_URL: DEFAULT_URL, PHRASE: PHRASE,
    config: config, setConfig: setConfig, ready: ready, notReady: notReady,
    ask: ask, ping: ping, cancelAll: cancelAll,
    waiting: pending,
    _poll: poll, _flush: flush
  };

})(window.SB);
