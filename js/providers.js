/* providers.js — where the prompt WRITER runs.
 *
 * Two backends, one shape. prompts.js asks a provider to build a request body
 * and to pull the text back out; everything else in the app is unchanged.
 *
 *   gemini — Google's generativelanguage endpoint, with JSON schema mode.
 *   ooba   — any OpenAI-compatible /v1/chat/completions server: oobabooga's
 *            text-generation-webui (--api), Ollama (:11434, which requires a
 *            model name and answers 404 when it does not know it), LM Studio,
 *            llama.cpp's server, KoboldCpp. No schema mode, so it takes the
 *            same "ask for JSON in words" path Gemma already uses.
 *
 * Which one is active is a project setting (p.settings.aiProvider) because a
 * board's prompts are written by whatever the board is pointed at. WHERE the
 * local server lives is not: the URL, model and optional key are per-browser,
 * like the Gemini key, so a .storyboard handed to someone else carries neither
 * your key nor your machine's address — and so flipping provider back and
 * forth never costs you either side's model choice.
 */
(function (SB) {
  'use strict';

  const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const DEFAULT_OOBA_URL = 'http://127.0.0.1:5000';

  function P() { return SB.app && SB.app.project; }

  /* ---------------- gemini ---------------- */

  const gemini = {
    id: 'gemini',
    label: 'Google Gemini',
    supportsSchema: true,
    needsKey: true,

    model: function () {
      return (P() && P().settings.geminiModel) || SB.GeminiModels.DEFAULT;
    },
    /* Gemma is served through the same endpoint but has no JSON mode. */
    schemaFor: function (mdl) { return !SB.GeminiModels.isGemma(mdl); },

    ready: function () { return !!SB.Store.getApiKey(); },
    notReady: function () {
      return 'No Google API key. Add one in Settings → API.';
    },

    url: function (mdl) {
      return GEMINI_ENDPOINT + encodeURIComponent(mdl) + ':generateContent';
    },
    /* The key goes in a header rather than the query string, which kept it in
     * proxy logs, the network panel's copied URLs and browser history. */
    headers: function () {
      return { 'Content-Type': 'application/json', 'x-goog-api-key': SB.Store.getApiKey() };
    },

    /* opts = { schema, system, hint } — hint is the wording that replaces a
     * response schema when the model has no JSON mode. */
    body: function (mdl, text, opts) {
      const plain = !this.schemaFor(mdl);
      const withSchema = !plain && !!opts.schema;
      /* Google deprecated temperature for Gemini in July 2026 and warns that
       * anything under 1.0 can make Gemini 3+ loop, so only Gemma is sent one. */
      const gen = {};
      if (plain) gen.temperature = 0.8;
      if (withSchema) {
        gen.responseMimeType = 'application/json';
        gen.responseSchema = opts.schema;
      }
      let user = withSchema ? text : text + opts.hint;
      const body = { generationConfig: gen };
      if (opts.system) {
        /* Gemma takes no systemInstruction either — fold it into the one turn. */
        if (plain) user = opts.system + '\n\n----\n\n' + user;
        else body.systemInstruction = { parts: [{ text: opts.system }] };
      }
      body.contents = [{ role: 'user', parts: [{ text: user }] }];
      return body;
    },

    text: function (data) {
      const cand = data.candidates && data.candidates[0];
      /* A thinking model can return its reasoning as a leading thought part and
       * split the answer over several parts, so parts[0] alone is not the answer. */
      const parts = (cand && cand.content && cand.content.parts) || [];
      const raw = parts.filter(function (p) { return !p.thought && p.text; })
        .map(function (p) { return p.text; }).join('');
      if (!raw) {
        throw new Error('Gemini returned no text' +
          (cand && cand.finishReason ? ' (' + cand.finishReason + ')' : ''));
      }
      return raw;
    },

    /* Turn a non-2xx into the message that says what to do about it. */
    error: function (status, msg, mdl) {
      let err;
      if (status === 429) {
        SB.GeminiModels.markExhausted(mdl);
        err = new Error('Gemini 429 — daily/rate limit reached for ' + mdl +
          '. Pick another model in the Create panel. (' + msg + ')');
      } else if (status === 404) {
        err = new Error('Gemini 404 — "' + mdl + '" is not available to this key. ' +
          'Settings → API → refresh the model list. (' + msg + ')');
      } else {
        err = new Error('Gemini ' + status + ': ' + msg);
      }
      return err;
    }
  };

  /* ---------------- ooba / OpenAI-compatible ---------------- */

  /* A local model now and then emits a broken multi-byte token, which arrives as U+FFFD: a stored prompt read
   * "focus[?]fingers" where it meant an em dash. Mended rather than kept: between a letter and s/t/d/re/ll/ve
   * it was an apostrophe ("Maya's"), between two words a dash, and anywhere else it goes. */
  function mend(t) {
    if (t.indexOf('\uFFFD') < 0) return t;
    return t.replace(/([A-Za-z])\uFFFD(s|t|d|re|ll|ve|m)\b/g, '$1\u2019$2')
      .replace(/(\S)\uFFFD+(\S)/g, '$1\u2014$2')
      .replace(/\uFFFD+/g, '');
  }

  /* Trailing slashes and a pasted-in /v1 are both things people will type. */
  function baseUrl(raw) {
    let u = String(raw == null ? SB.Store.getOoba().url : raw).trim();
    if (!u) u = DEFAULT_OOBA_URL;
    u = u.replace(/\s+$/, '').replace(/\/+$/, '');
    /* Whatever someone pasted, /v1 is the OpenAI version segment and the base
     * is what comes before it — so the whole tail goes, not just the three
     * endings that were listed here. Pasting the models URL while trying to
     * make the model-list button work produced /v1/models/v1/models and a 404
     * that read as the server being wrong. A prefix in front of /v1 is real
     * though (host/openai/v1), so only the tail is taken. */
    u = u.replace(/\/v1(\/[^?#]*)?$/i, '');
    /* "127.0.0.1:11434" is not a URL. fetch() reads it as a path relative to
     * wherever this page is being served from, sends the request to THAT server
     * and hands back its 404 — which reads exactly like the local model server
     * answering on the wrong endpoint. Assume http rather than guessing. */
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u.replace(/^\/+/, '');
    return u;
  }

  /* Browsers treat these as trustworthy even over plain http, so an https page
   * is allowed to reach them. Nothing else on a private network qualifies. */
  function isLoopback(host) {
    return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|::1)$/i.test(host || '');
  }

  /* An https page may not fetch a plain http address. The browser refuses
   * before anything reaches the network, so the rejection is identical to the
   * one a dead server produces — and every hint about ports, flags and CORS
   * then sends people to fix a machine that was never asked a question.
   *
   * This is the shape it takes in practice: the app opened from its hosted
   * copy, and the model server on another box on the LAN. There is no setting
   * on either side that allows it. */
  function mixedContent(base) {
    if (typeof location === 'undefined' || location.protocol !== 'https:') return null;
    if (!/^http:\/\//i.test(base)) return null;
    let host = '';
    try { host = new URL(base).hostname; } catch (e) { return null; }
    if (isLoopback(host)) return null;
    return 'This page is served over https (' + location.host + '), and a browser will not let ' +
      'an https page reach a plain http address like ' + base + '. The request is refused ' +
      'before it leaves the browser, which looks exactly like the server being down — but ' +
      'nothing you change on the server can fix it. Either run the model server on this same ' +
      'machine and point at 127.0.0.1, or take a local copy of this app (toolbar → Copy), open ' +
      'that file on the machine you want to use, and set the address there.';
  }

  const ooba = {
    id: 'ooba',
    label: 'Ooba / OpenAI-compatible',
    supportsSchema: false,
    needsKey: false,

    model: function () { return SB.Store.getOoba().model || ''; },
    schemaFor: function () { return false; },

    /* A local server needs no key, so "ready" only means we know where it is. */
    ready: function () { return !!baseUrl(); },
    notReady: function () {
      return 'No server address for the local model. Set one in Settings → API.';
    },

    url: function () { return baseUrl() + '/v1/chat/completions'; },
    headers: function () {
      const h = { 'Content-Type': 'application/json' };
      const k = SB.Store.getOoba().key;
      if (k) h['Authorization'] = 'Bearer ' + k;
      return h;
    },

    body: function (mdl, text, opts) {
      const messages = [];
      if (opts.system) messages.push({ role: 'system', content: opts.system });
      messages.push({ role: 'user', content: text + opts.hint });
      const b = { messages: messages, temperature: 0.8, stream: false };
      /* Ooba serves whatever model is loaded and ignores this; LM Studio and
       * llama-server want it. Sending it only when set keeps both happy. */
      if (mdl) b.model = mdl;
      return b;
    },

    text: function (data) {
      const ch = data.choices && data.choices[0];
      const m = ch && ch.message;
      const raw = (m && m.content) || (ch && ch.text);
      if (!raw) {
        /* Thinking models — Qwen3, DeepSeek-R1 — put their chain of thought in
         * a separate `reasoning` field and the actual answer in `content`. An
         * empty content beside a full reasoning block means the reply ran out
         * of room mid-thought and never reached the answer. That is a context
         * or token ceiling, not a broken server, and saying "returned no text"
         * sends people back to the address for a second time. */
        if (m && m.reasoning) {
          throw new Error('The model used its whole reply thinking and never got to an ' +
            'answer' + (ch.finish_reason ? ' (' + ch.finish_reason + ')' : '') +
            '. Give it more room — on Ollama that is num_ctx — or use a model with ' +
            'thinking turned off.');
        }
        throw new Error('The local model returned no text' +
          (ch && ch.finish_reason ? ' (' + ch.finish_reason + ')' : ''));
      }
      return mend(raw);
    },

    /* `path` is the endpoint the request actually went to. It defaults to the
     * completions one because that is where all but one of these come from, but
     * "refresh the model list" calls /v1/models — and telling somebody their
     * server is not answering on an endpoint the app never asked for sends them
     * to check a port that was right all along. */
    error: function (status, msg, mdl, path) {
      const ep = path || '/v1/chat/completions';
      /* Ollama answers 404 on a perfectly good endpoint when the MODEL is the
       * thing it cannot find. Reading that as "wrong port" sends people off to
       * restart a server that was never the problem, so the body decides which
       * kind of 404 this is before the address is ever blamed. A listing call
       * names no model, so it can never be this. */
      if (ep === '/v1/chat/completions' && status === 404 &&
        /\bmodels?\b/i.test(msg) &&
        /not found|does not exist|no such|unknown/i.test(msg)) {
        return new Error('The server answered, but it has no model called "' +
          (mdl || SB.Store.getOoba().model || '(none chosen)') +
          '". Pick one in Settings → API → Model — ' +
          '“Refresh list” asks the server what it actually has. Ollama names carry ' +
          'the tag, so it is qwen3:8b rather than qwen3. (' + msg + ')');
      }
      if (status === 404) {
        return new Error('404 from ' + baseUrl() + ' — that address answered, but not on ' +
          ep + '. Check the port, and that the server is started with its ' +
          'OpenAI-compatible API enabled (text-generation-webui: --api; Ollama serves this ' +
          'on 11434 with no flag). (' + msg + ')');
      }
      /* Ooba serves whatever is loaded and ignores the field; Ollama and friends
       * refuse without it, so "whatever is loaded" is not a universal default. */
      if (status === 400 && /model/i.test(msg) && /required|missing/i.test(msg)) {
        return new Error('This server has to be told which model to use — ' +
          '“whatever is loaded” only works on servers that keep one loaded. ' +
          'Choose a model in Settings → API. (' + msg + ')');
      }
      if (status === 401 || status === 403) {
        return new Error(status + ' from the local server — it wants an API key. ' +
          'Put the one you launched it with into Settings → API. (' + msg + ')');
      }
      if (status === 500 && /model|loaded/i.test(msg)) {
        return new Error('500 — no model is loaded in the server. Load one, then try again. (' +
          msg + ')');
      }
      return new Error('Local model ' + status + ': ' + msg);
    },

    /* GET /v1/models — the same call on every OpenAI-compatible server. */
    /* ---- the connection, step by step ----
     *
     * A fetch that rejects tells a browser nothing about why: a server that
     * is not running and a server that is running and refuses this origin
     * are the same rejection. They are not the same problem and they do not
     * have the same fix, so this separates them — a no-cors request gets an
     * opaque response from anything that answers at all, and no response
     * from something that is not there. Opaque-yes plus normal-no is CORS,
     * and that is the sentence somebody actually needs. */
    report: function (url) {
      const steps = [];
      const add = function (name, ok, detail) {
        steps.push({ name: name, ok: ok, detail: detail || '' });
      };
      const base = baseUrl(url);
      const origin = (typeof location !== 'undefined' && location.origin) || '';
      const headers = {};
      const k = SB.Store.getOoba().key;
      if (k) headers['Authorization'] = 'Bearer ' + k;

      add('Address', true, base + '/v1');
      add('This page', true, origin + ' — the origin your server has to allow');

      const mc = mixedContent(base);
      if (mc) {
        add('Scheme', false, mc);
        return Promise.resolve(steps);
      }
      add('Scheme', true, /^https:/i.test(base) ? 'https'
        : (isLoopback((function () { try { return new URL(base).hostname; } catch (e) { return ''; } })())
          ? 'http on this machine, which a browser allows' : 'http'));

      let answered = false;
      return fetch(base + '/v1/models', { mode: 'no-cors' }).then(function () {
        answered = true;
        add('Something is listening', true, 'it answered — the port is open');
      }, function () {
        add('Something is listening', false,
          'nothing answered on ' + base + '. Start the server, or check the port.');
      }).then(function () {
        if (!answered) return null;
        return fetch(base + '/v1/models', { headers: headers }).then(function (res) {
          add('It accepts this page', true, 'CORS is set up');
          add('Answered', res.ok, 'HTTP ' + res.status +
            (res.status === 401 ? ' — it wants an API key' : ''));
          if (!res.ok) return null;
          return res.json().then(function (j) {
            const list = (j && j.data) || [];
            add('Models', !!list.length, list.length
              ? list.length + ': ' + list.slice(0, 4).map(function (m) { return m.id; }).join(', ')
              : 'the server has none loaded');
            return null;
          }, function () { add('Models', false, 'the reply was not JSON'); });
        }, function () {
          add('It accepts this page', false,
            'it is running and it refused the request from ' + origin + '. That is CORS, not ' +
            'the server being down — start text-generation-webui with --api-enable-CORS, or ' +
            'set OLLAMA_ORIGINS=' + origin + ', or open this app from the same host.');
        });
      }).then(function () { return steps; }).catch(function () { return steps; });
    },

    listModels: function (url) {
      const base = baseUrl(url);
      /* Fail here rather than letting the browser refuse it and reporting that
       * as an unreachable server. */
      const mc = mixedContent(base);
      if (mc) {
        const e = new Error(mc);
        e.localApi = true;
        return Promise.reject(e);
      }
      const headers = {};
      const k = SB.Store.getOoba().key;
      if (k) headers['Authorization'] = 'Bearer ' + k;
      return fetch(base + '/v1/models', { headers: headers })
        .catch(function (e) { throw localError(e, base); })
        .then(function (r) {
          return r.text().then(function (t) {
            if (!r.ok) throw ooba.error(r.status, t, null, '/v1/models');
            let data;
            try { data = JSON.parse(t); }
            catch (e) {
              throw new Error(base + ' answered, but not with JSON — is that really an ' +
                'OpenAI-compatible API port?');
            }
            const list = (data.data || data.models || []).map(function (m) {
              const id = typeof m === 'string' ? m : (m.id || m.name || '');
              return { id: id, label: id };
            }).filter(function (m) { return m.id; });
            if (!list.length) throw new Error('That server lists no models.');
            return list;
          });
        });
    }
  };

  /* A dead localhost is not a corporate proxy, and saying so sends people to
   * the wrong fix. util.js classifies any bare fetch rejection as "blocked";
   * for a local server the answer is always about the server itself. */
  function localError(e, base) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      /* still worth reporting honestly — a localhost call does not need the net */
    }
    /* The browser refusing the scheme is not the server being unreachable, and
     * only one of those has a fix. */
    const mc = mixedContent(base || baseUrl());
    if (mc) {
      const blocked = new Error(mc);
      blocked.localApi = true;
      return blocked;
    }
    const origin = (typeof location !== 'undefined' && location.origin) || 'this page';
    const err = new Error('Nothing came back from ' + (base || baseUrl()) + ', and the request ' +
      'never left the browser — which looks the same whether nothing is listening or ' +
      'something is listening and will not accept this page. The address to allow is ' +
      origin + ' (text-generation-webui: --api --api-enable-CORS; Ollama: OLLAMA_ORIGINS=' +
      origin + '). Settings → API → Connection report tells the two apart.');
    err.localApi = true;      // so SB.apiBlocked leaves it alone
    return err;
  }

  /* ---------------- copilot ----------------
   *
   * Microsoft 365 Copilot, through the storyboarder-mcp mailbox (copilotjobs.js).
   * It replaces Gemini for text only. There is no request body to build and no
   * reply to parse: ask() hands over text + schema + system and gets the JSON
   * back, so prompts.js routes straight to it.
   *
   * batch: answers arrive when the user asks Copilot, not seconds later, so
   * loops that would run one job after another start them all at once instead,
   * and a failed check is marked on the card rather than sent back for another
   * round. */
  const copilot = {
    id: 'copilot',
    label: 'Microsoft 365 Copilot',
    supportsSchema: false,
    needsKey: true,
    batch: true,
    model: function () { return 'copilot'; },
    schemaFor: function () { return false; },
    ready: function () { return !!(SB.CopilotJobs && SB.CopilotJobs.ready()); },
    notReady: function () {
      return SB.CopilotJobs ? SB.CopilotJobs.notReady()
        : 'Microsoft 365 Copilot is not available in this build.';
    },
    ask: function (text, schema, system) { return SB.CopilotJobs.ask(text, schema, system); }
  };

  /* ---------------- registry ---------------- */

  const ALL = { gemini: gemini, copilot: copilot, ooba: ooba };
  const ORDER = ['gemini', 'copilot', 'ooba'];

  function normalize(id) { return ALL[id] ? id : 'gemini'; }

  function activeId() {
    const p = P();
    return normalize(p && p.settings && p.settings.aiProvider);
  }

  function active() { return ALL[activeId()]; }

  function get(id) { return ALL[normalize(id)]; }

  function setActive(id) {
    const p = P();
    if (!p) return;
    p.settings.aiProvider = normalize(id);
  }

  function list() { return ORDER.map(function (id) { return ALL[id]; }); }

  /* What the usage counter is keyed on: two providers can both be running
   * "mistral-7b" and they are not the same allowance. */
  function usageKey(id, mdl) {
    const pid = normalize(id);
    return pid === 'gemini' ? mdl : pid + ':' + (mdl || 'local');
  }

  SB.Providers = {
    DEFAULT_OOBA_URL: DEFAULT_OOBA_URL,
    all: ALL, list: list, get: get, active: active, activeId: activeId,
    setActive: setActive, normalize: normalize, usageKey: usageKey,
    baseUrl: baseUrl, localError: localError, mixedContent: mixedContent
  };

})(window.SB);
