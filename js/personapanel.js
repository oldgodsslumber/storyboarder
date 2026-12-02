/* personapanel.js — the reference library.
 *
 * A full-page takeover holding the one thing that is true of the whole board
 * rather than of one card: every recurring subject (the cast, the locations,
 * the objects). It is an answer to "what is this film made of", which is a
 * question you ask with your head up, away from the cards — so it gets the
 * whole window rather than a 320px column squeezed in beside the board.
 *
 * Scenes live on the board, which has a list of its own.
 */
(function (SB) {
  'use strict';

  const SIZE_KEY = 'sb.library.size';

  /* How big a reference reads at. Portrait subjects are stored at 270x480 at
     most (SB.downscaleImage caps at 854x480), so L stops short of upscaling.
     The column widens with the hero: a tall picture plus the fields beside it
     needs the room. */
  const SIZES = {
    s: { hero: 170, col: 300 },
    m: { hero: 260, col: 380 },
    l: { hero: 380, col: 460 }
  };
  let size = 'm';
  try { if (SIZES[localStorage.getItem(SIZE_KEY)]) size = localStorage.getItem(SIZE_KEY); }
  catch (e) { /* private mode */ }

  let root = null;          // the overlay, while it is open
  let refsEl, statusEl, searchEl, tabsEl, sizeEl;
  let filter = 'all';       // which kind the library is showing
  let query = '';
  let targetId = null;      // the subject a paste would land on
  /* A rename offer outlives the input that raised it: closing the panel, or
   * anything that re-renders it, detaches that input and fires its blur. The
   * offer is state, and the bar is drawn from it. */
  let pendingRename = null;

  function P() { return SB.app.project; }

  /* Pure CSS, so changing size costs no re-render — the portrait cards' own
     widths are calc()s off the same variable and follow along. */
  function applySize() {
    if (!refsEl) return;
    const v = SIZES[size] || SIZES.m;
    refsEl.style.setProperty('--ref-hero', v.hero + 'px');
    refsEl.style.setProperty('--ref-col', v.col + 'px');
    if (sizeEl) {
      sizeEl.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('on', b.dataset.size === size);
      });
    }
  }

  function init() { /* nothing to bind — the takeover is built when it opens */ }

  function setStatus(txt, isErr) {
    if (!statusEl) return;
    statusEl.textContent = txt || '';
    statusEl.classList.toggle('err', !!isErr);
  }

  /* ---------------------------------------------------------------- shell */

  function open() {
    if (root) { render(); return; }

    root = SB.el('div', 'lib-back');
    const lib = SB.el('div', 'lib');

    lib.appendChild(head());

    refsEl = SB.el('section', 'lib-refs');
    lib.appendChild(refsEl);

    root.appendChild(lib);
    root.addEventListener('mousedown', function (ev) { if (ev.target === root) close(); });
    document.addEventListener('keydown', onKey);
    document.getElementById('modalRoot').appendChild(root);
    document.getElementById('btnPersonas').classList.add('on');

    render();
    if (searchEl) searchEl.focus();
  }

  /* Esc closes, but not out from under a popover or a confirm inside it. */
  function onKey(e) {
    if (e.key !== 'Escape' || !root) return;
    if (document.querySelector('.modal-back')) return;   // a dialog owns Esc first
    if (document.querySelector('.lib-pop')) return;
    close();
  }

  function close() {
    if (!root) return;
    root.remove();
    root = null;
    refsEl = statusEl = searchEl = null;
    document.removeEventListener('keydown', onKey);
    document.getElementById('btnPersonas').classList.remove('on');
  }

  function toggle() { root ? close() : open(); }
  function isOpen() { return !!root; }
  function refresh() { if (root) render(); }
  /* Just the library grid — so something minted while typing elsewhere
     appears without rebuilding the box being typed into. */
  function refreshRefs() { if (root) renderRefs(); }

  function head() {
    const h = SB.el('header', 'lib-head');
    h.appendChild(SB.el('h2', null, 'Reference library'));

    tabsEl = SB.el('div', 'lib-tabs');
    const tab = function (id, label) {
      const b = SB.el('button', 'tb toggle', label);
      b.dataset.kind = id;
      b.onclick = function () { filter = id; renderRefs(); };
      return b;
    };
    tabsEl.appendChild(tab('all', 'All'));
    SB.Personas.KINDS.forEach(function (k) { tabsEl.appendChild(tab(k.id, k.plural)); });
    h.appendChild(tabsEl);

    searchEl = document.createElement('input');
    searchEl.type = 'text';
    searchEl.className = 'lib-search';
    searchEl.placeholder = 'Search names and descriptions';
    searchEl.value = query;
    searchEl.addEventListener('input', function () {
      query = searchEl.value.trim().toLowerCase();
      renderRefs();
    });
    h.appendChild(searchEl);

    /* A library of people is a library of tall pictures, and how big they need
       to read is a matter of the screen and the eyes in front of it. */
    sizeEl = SB.el('div', 'lib-size');
    sizeEl.appendChild(SB.el('span', 'lbl', 'size'));
    [['s', 'S'], ['m', 'M'], ['l', 'L']].forEach(function (pair) {
      const b = SB.el('button', 'tb toggle', pair[1]);
      b.dataset.size = pair[0];
      b.title = 'Show references ' +
        (pair[0] === 's' ? 'small' : pair[0] === 'm' ? 'at the usual size' : 'large');
      b.onclick = function () {
        size = pair[0];
        try { localStorage.setItem(SIZE_KEY, size); } catch (e) { /* private mode */ }
        applySize();
      };
      sizeEl.appendChild(b);
    });
    h.appendChild(sizeEl);

    h.appendChild(SB.el('span', 'spacer'));

    SB.Personas.KINDS.forEach(function (k) {
      const b = SB.el('button', 'tb', '+ ' + k.label);
      b.onclick = function () {
        const per = SB.Personas.add(P(), { kind: k.id });
        SB.app.changed(true);
        filter = 'all'; query = ''; searchEl.value = '';
        renderRefs();
        focusName(per.id);
        targetId = per.id;
      };
      h.appendChild(b);
      /* a whole office in one go, right after "+ Location" */
      if (k.id === 'place' && SB.Workplace) {
        const w = SB.el('button', 'tb', '+ Workplace ▾');
        w.className = 'tb add-workplace';
        w.title = 'Roll a whole office: a reception (the main location) with conference rooms, huddle spaces, ' +
          'executive and private offices and an open-plan floor under it, all sharing one building';
        w.onclick = function (ev) { ev.stopPropagation(); workplacePop(w); };
        h.appendChild(w);
      }
    });

    bulkBtn = SB.Focus.costly(SB.el('button', 'tb write-unwritten'));
    bulkBtn.onclick = function () { writeAllRefs(); };
    h.appendChild(bulkBtn);
    paintBulk();

    /* Demoted on purpose: generating a cast is what you do once, and it had no
       business owning the top of this panel for the rest of the project. */
    const bGen = SB.el('button', 'tb', '✦ Generate from script ▾');
    bGen.onclick = function (ev) { ev.stopPropagation(); generatePop(bGen); };
    h.appendChild(bGen);

    const x = SB.el('button', 'tb lib-x', '✕');
    x.title = 'Close (Esc)';
    x.onclick = close;
    h.appendChild(x);
    return h;
  }

  function focusName(id) {
    const el = root && root.querySelector('.persona[data-id="' + id + '"] .persona-name');
    if (el) { el.focus(); el.select(); }
  }

  /* ------------------------------------------------------ generate popover */

  function generatePop(anchor) {
    const old = document.querySelector('.lib-pop');
    if (old) old.remove();
    const pop = SB.el('div', 'lib-pop');
    pop.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });

    const kindRow = SB.el('div', 'pp-row');
    kindRow.appendChild(SB.el('label', null, 'What'));
    const kind = document.createElement('select');
    SB.Personas.KINDS.forEach(function (k) {
      const o = document.createElement('option');
      o.value = k.id; o.textContent = k.plural;
      kind.appendChild(o);
    });
    kindRow.appendChild(kind);
    pop.appendChild(kindRow);

    const row = SB.el('div', 'pp-row');
    row.appendChild(SB.el('label', null, 'How many'));
    const count = document.createElement('select');
    [1, 2, 3, 4, 5].forEach(function (n) {
      const o = document.createElement('option');
      o.value = n; o.textContent = n;
      if (n === 2) o.selected = true;
      count.appendChild(o);
    });
    row.appendChild(count);
    pop.appendChild(row);

    const note = document.createElement('input');
    note.type = 'text';
    note.placeholder = 'optional direction — “one on-site technician”';
    const nRow = SB.el('div', 'pp-row');
    nRow.appendChild(SB.el('label', null, 'Direction'));
    nRow.appendChild(note);
    pop.appendChild(nRow);

    const acts = SB.el('div', 'pp-actions');
    const go = SB.el('button', 'tb on', 'Generate');
    go.onclick = function () {
      go.disabled = true;
      setStatus('reading the script…');
      SB.Personas.generate(P(), parseInt(count.value, 10) || 1, note.value.trim(), kind.value)
        .then(function (made) {
          pop.remove();
          SB.app.changed(true);
          filter = 'all';
          render();
          setStatus('added ' + made.length + ' — edit anything that is not right.');
        })
        .catch(function (e) {
          go.disabled = false;
          if (SB.apiBlocked(e, function () { go.onclick(); })) {
            setStatus('blocked — see the dialog', true);
            return;
          }
          setStatus(e.message || String(e), true);
        });
    };
    acts.appendChild(go);
    pop.appendChild(acts);
    pop.appendChild(SB.el('div', 'pp-note',
      'Read from the master script and the shot descriptions. Nothing is replaced — ' +
      'whatever comes back is added to what is already here.'));

    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.min(r.left, window.innerWidth - pop.offsetWidth - 8) + 'px';
    pop.style.top = Math.min(r.bottom + 4, window.innerHeight - pop.offsetHeight - 8) + 'px';
    setTimeout(function () {
      document.addEventListener('mousedown', function away(ev) {
        if (pop.contains(ev.target)) return;
        pop.remove();
        document.removeEventListener('mousedown', away);
      });
    }, 0);
  }

  /* ------------------------------------------- reference-prompt writing */

  const WRITING = {};     // subject id -> true while its reference prompt is being written

  /* One subject's reference-image prompt, from its description (with the
     building, for a workplace room). Resolves once it is stored. */
  function writeRef(per) {
    const p = P();
    const kind = SB.Personas.kindOf(per);
    const m = SB.Model.imageModel(p);
    const brand = SB.Brand.brandOf(p);
    const sys = brand.enabled
      ? 'HOUSE STYLE\n\n' + brand.text + '\n\n' + SB.Brand.REFERENCE_RIDER
      : SB.Brand.REFERENCE_RIDER;
    WRITING[per.id] = true;
    return SB.Prompts.raw(
      'Write one still-image prompt for ' + (m ? m.name : 'an image model') +
      ' that produces ' + kind.refBrief + '.\n\n' +
      kind.label.toUpperCase() + ':\n' + SB.Personas.describe(p, per),
      { type: 'OBJECT', properties: { imagePrompt: { type: 'STRING' } }, required: ['imagePrompt'] },
      sys
    ).then(function (out) {
      delete WRITING[per.id];
      /* the key asked for, or a near miss a schema-less model is apt to use */
      const got = out && (out.imagePrompt || out.prompt || out.image_prompt || out.text ||
        (typeof out === 'object' ? Object.values(out).filter(function (v) { return typeof v === 'string' && v.trim(); })[0] : ''));
      if (!got || !String(got).trim()) {
        throw new Error('The writer answered without a prompt \u2014 try again, or switch writer in the Create panel.');
      }
      per.imagePrompt = String(got).trim();
      SB.Personas.touch(per);
    }, function (e) { delete WRITING[per.id]; throw e; });
  }

  /* Subjects a bulk write would take: described, no prompt yet, not already being written. */
  function unwritten(p) {
    return SB.Personas.all(p).filter(function (x) {
      return !String(x.imagePrompt || '').trim() && !WRITING[x.id] && !!SB.Personas.describe(p, x).trim();
    });
  }

  let bulkRun = null;      // { done, total } while "write all unwritten" runs
  let bulkBtn = null;

  function paintBulk() {
    if (!bulkBtn || !P()) return;
    const n = unwritten(P()).length;
    bulkBtn.style.display = n || bulkRun ? '' : 'none';
    bulkBtn.disabled = !!bulkRun;
    bulkBtn.textContent = bulkRun ? 'Writing… (' + bulkRun.done + ' of ' + bulkRun.total + ')'
      : '✎ Write all unwritten (' + n + ')';
    bulkBtn.title = 'Write the reference-image prompt for every subject that has a description but no prompt yet' +
      (SB.Providers.active().batch ? ' — all in one Copilot round.' : ', one at a time.');
  }

  /* Every unwritten reference prompt. Copilot gets them all in one round;
     a per-call writer goes one at a time and stops at a failure every one of
     them would hit (no key, the day's limit, no network). */
  function writeAllRefs() {
    const p = P();
    if (bulkRun || !p) return;
    const list = unwritten(p);
    if (!list.length) { setStatus('Every described subject already has a reference prompt.'); return; }
    const prov = SB.Providers.active();
    if (!prov.ready()) { SB.toast(prov.notReady(), true); return; }
    bulkRun = { done: 0, total: list.length };
    let failed = 0, firstErr = null, stopped = false;
    const fatal = function (e) {
      const m = String((e && e.message) || e || '');
      return !!(e && e.cancelled) || !!(SB.netKind && SB.netKind(e)) ||
        /(429|401|403)|quota|rate|limit|no google api key|could not reach|failed to fetch|network|blocked|refused|not reachable|is it running/i.test(m);
    };
    const one = function (per) {
      return writeRef(per).catch(function (e) {
        failed++;
        if (!firstErr) firstErr = e;
        if (fatal(e)) stopped = true;
      }).then(function () {
        bulkRun.done++;
        SB.app.changed(false);
        paintBulk();
        /* the cards show each prompt as it lands, without taking a caret */
        SB.Focus.defer('personapanel-bulk', render);
      });
    };
    const finish = function () {
      bulkRun = null;
      SB.app.changed(true);
      render();
      if (firstErr && SB.apiBlocked(firstErr, writeAllRefs)) return;
      if (failed) setStatus((stopped ? 'stopped: ' : '') + failed + ' could not be written — ' +
        ((firstErr && firstErr.message) || firstErr), true);
      else setStatus('wrote ' + list.length + ' reference prompt' + (list.length === 1 ? '' : 's') + '.');
    };
    paintBulk();
    render();
    if (prov.batch) {
      setStatus('sent ' + list.length + ' reference prompt' + (list.length === 1 ? '' : 's') +
        ' to Copilot — in Copilot, say “' + SB.CopilotJobs.PHRASE + '”');
      Promise.all(list.map(one)).then(finish);
      return;
    }
    let i = 0;
    const next = function () {
      if (i >= list.length || stopped) { finish(); return; }
      const per = list[i++];
      setStatus('writing ' + (per.name || 'a subject') + ' (' + i + ' of ' + list.length + ')…');
      one(per).then(next);
    };
    next();
  }

  /* ------------------------------------------------------- person popover */

  /* The ▾ beside "roll a person": the same dice, one trait at a time, each one
     picked from a list or rolled on its own — the workplace popover's shape.
     It starts from a fresh roll; "Use this" writes it to the card, asking in
     place first if that would replace a description already written. */
  function personPop(anchor, per, usePerson) {
    const old = document.querySelector('.lib-pop');
    if (old) old.remove();
    const PS = SB.Personas;
    const r = PS.rollPerson();
    let nameTyped = false;
    const pop = SB.el('div', 'lib-pop person-pop');
    pop.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });

    const preview = document.createElement('textarea');
    preview.className = 'persona-text pp-preview';
    preview.rows = 4;
    preview.readOnly = true;
    const fields = {};
    const paint = function () {
      fields.name.value = r.name;
      fields.sex.value = r.sex;
      fields.age.value = String(r.age);
      fields.origin.value = r.origin;
      fields.style.value = r.style;
      fields.looks.value = r.looks;
      preview.value = r.text;
    };
    /* a new sex or origin wants a name to match, unless one was typed */
    const renameIf = function (k) {
      if ((k === 'sex' || k === 'origin') && !nameTyped) r.name = PS.nameFor(r);
    };
    const die = function (k) {
      const b = SB.el('button', 'mini wp-reroll', '🎲');
      b.dataset.trait = k;
      b.title = 'Roll the ' + (k === 'style' ? 'clothing' : k) + ' again';
      b.onclick = function () {
        if (k === 'name') nameTyped = false;
        PS.rerollPersonTrait(r, k);
        renameIf(k);
        paint();
      };
      return b;
    };
    const row = function (label, k, ctl) {
      const rw = SB.el('div', 'pp-row');
      rw.appendChild(SB.el('label', null, label));
      ctl.classList.add('wp-val');
      ctl.dataset.trait = k;
      fields[k] = ctl;
      rw.appendChild(ctl);
      rw.appendChild(die(k));
      pop.appendChild(rw);
    };
    const select = function (k, list) {
      const sel = document.createElement('select');
      sel.className = 'pp-pick';
      list.forEach(function (c) {
        const o = document.createElement('option');
        o.value = c.id; o.textContent = c.label;
        sel.appendChild(o);
      });
      sel.addEventListener('change', function () {
        PS.setPersonTrait(r, k, sel.value);
        renameIf(k);
        paint();
      });
      return sel;
    };

    const nm = document.createElement('input');
    nm.type = 'text';
    nm.addEventListener('input', function () {
      nameTyped = true;
      PS.setPersonTrait(r, 'name', nm.value);
    });
    row('Name', 'name', nm);
    row('Sex', 'sex', select('sex', [{ id: 'man', label: 'man' }, { id: 'woman', label: 'woman' }]));
    const age = document.createElement('input');
    age.type = 'number';
    age.min = 16; age.max = 99;
    age.addEventListener('input', function () {
      PS.setPersonTrait(r, 'age', age.value);
      preview.value = r.text;
    });
    row('Age', 'age', age);
    row('Origin', 'origin', select('origin', PS.originChoices()));
    row('Clothing', 'style', select('style', PS.styleChoices()));
    row('Looks', 'looks', select('looks', PS.looksChoices()));

    pop.appendChild(SB.el('div', 'box-label', 'the description it writes'));
    pop.appendChild(preview);
    paint();

    const acts = SB.el('div', 'pp-actions');
    const all = SB.el('button', 'tb', '🎲 roll all');
    all.onclick = function () {
      const typed = nameTyped ? r.name : null;
      Object.assign(r, PS.rollPerson());
      if (typed != null) r.name = typed;
      paint();
    };
    acts.appendChild(all);
    const go = SB.el('button', 'tb on pp-use', 'Use this');
    go.title = 'Write this person into the card';
    const use = function () {
      usePerson(r, nameTyped);
      pop.remove();
    };
    /* over a written description, ask in place — the same as the roll button */
    SB.armButton(go, 'replace the description?', use);
    const armedUse = go.onclick;
    go.onclick = function (ev) {
      if (!go.classList.contains('arm') && !(per.description || '').trim()) { ev.stopPropagation(); use(); return; }
      armedUse.call(go, ev);
    };
    acts.appendChild(go);
    pop.appendChild(acts);
    pop.appendChild(SB.el('div', 'pp-note',
      'Pick any trait, or roll it on its own die. Dice, no AI. A name you type here is kept; ' +
      'otherwise a new sex or origin brings a name to match.'));

    document.body.appendChild(pop);
    const rc = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(rc.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(8, Math.min(rc.bottom + 4, window.innerHeight - pop.offsetHeight - 8)) + 'px';
    setTimeout(function () {
      document.addEventListener('mousedown', function away(ev) {
        if (pop.contains(ev.target)) return;
        pop.remove();
        document.removeEventListener('mousedown', away);
      });
    }, 0);
  }

  /* ----------------------------------------------------- workplace popover */

  /* Dice, no writer call (workplace.js). Every trait shows what it rolled and
     can be re-rolled alone; the building text below is what Build stores, and
     it can be edited before Build like anything else here. */
  function workplacePop(anchor) {
    const old = document.querySelector('.lib-pop');
    if (old) old.remove();
    const W = SB.Workplace;
    const site = W.rollSite();
    const pop = SB.el('div', 'lib-pop workplace-pop');
    pop.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });

    const LABELS = { building: 'Building', setting: 'Setting', fitout: 'Fit-out', style: 'Style', accent: 'Accent',
      floor: 'Floor', ceiling: 'Ceiling' };
    let edited = false;
    const shared = document.createElement('textarea');
    shared.className = 'persona-text';
    shared.rows = 5;
    shared.addEventListener('input', function () { edited = true; });
    const values = {};
    const paint = function () {
      W.SITE_TRAITS.forEach(function (k) {
        if (k === 'accent') values[k].value = W.accentOf(site);
        else values[k].value = String(W.faceOf(k, site.dice));
      });
      company.value = site.company;
      /* a re-roll rewrites the building; a hand edit is only kept until then */
      shared.value = W.sharedText(site);
      edited = false;
    };

    const cRow = SB.el('div', 'pp-row');
    cRow.appendChild(SB.el('label', null, 'Company'));
    const company = document.createElement('input');
    company.type = 'text';
    company.addEventListener('input', function () {
      site.company = company.value.trim() || site.company;
      if (!edited) shared.value = W.sharedText(site);
    });
    cRow.appendChild(company);
    const cDie = SB.el('button', 'mini wp-reroll', '🎲');
    cDie.title = 'Re-roll the company name';
    cDie.onclick = function () { W.reroll(site, 'company'); paint(); };
    cRow.appendChild(cDie);
    pop.appendChild(cRow);

    /* Each trait: pick it from the list, or roll it. The accent is typed —
       any colour — with the rolled ones offered as suggestions. */
    const changed = function () { if (!edited) shared.value = W.sharedText(site); };
    W.SITE_TRAITS.forEach(function (k) {
      const row = SB.el('div', 'pp-row');
      row.appendChild(SB.el('label', null, LABELS[k]));
      if (k === 'accent') {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'wp-val wp-accent';
        inp.placeholder = 'type a colour, or pick one';
        const listId = 'wp-accents-' + Date.now();
        const dl = document.createElement('datalist');
        dl.id = listId;
        W.choices('accent').forEach(function (c) {
          const o = document.createElement('option');
          o.value = c.label;
          dl.appendChild(o);
        });
        inp.setAttribute('list', listId);
        inp.addEventListener('input', function () { W.setAccent(site, inp.value); changed(); });
        row.appendChild(inp);
        row.appendChild(dl);
        values[k] = inp;
      } else {
        const sel = document.createElement('select');
        sel.className = 'wp-val wp-pick';
        sel.dataset.trait = k;
        W.choices(k).forEach(function (c) {
          const o = document.createElement('option');
          o.value = String(c.face);
          o.textContent = c.label;
          sel.appendChild(o);
        });
        sel.addEventListener('change', function () {
          W.setTrait(site, k, parseInt(sel.value, 10));
          changed();
        });
        row.appendChild(sel);
        values[k] = sel;
      }
      const die = SB.el('button', 'mini wp-reroll', '🎲');
      die.dataset.trait = k;
      die.title = 'Re-roll the ' + LABELS[k].toLowerCase();
      die.onclick = function () { W.reroll(site, k); paint(); };
      row.appendChild(die);
      pop.appendChild(row);
    });

    /* how many of each room — conference is rolled, the rest start at one */
    pop.appendChild(SB.el('div', 'box-label', 'the rooms under it'));
    const counts = {};
    const grid = SB.el('div', 'wp-counts');
    W.ROOMS.forEach(function (r) {
      const row = SB.el('label', 'wp-count-row');
      const sel = document.createElement('select');
      sel.className = 'wp-count' + (r.role === 'conference' ? ' wp-rooms' : '');
      sel.dataset.role = r.role;
      const start = W.countOf(site, r, {});
      for (let n = 0; n <= r.max; n++) {
        const o = document.createElement('option');
        o.value = n; o.textContent = n === 0 ? 'none' : String(n);
        if (n === start) o.selected = true;
        sel.appendChild(o);
      }
      counts[r.role] = sel;
      row.appendChild(sel);
      row.appendChild(document.createTextNode(' ' + r.label.toLowerCase()));
      grid.appendChild(row);
    });
    pop.appendChild(grid);

    pop.appendChild(SB.el('div', 'box-label', 'the building — every room shares this'));
    pop.appendChild(shared);
    paint();

    const acts = SB.el('div', 'pp-actions');
    const go = SB.el('button', 'tb on wp-build', 'Build');
    go.onclick = function () {
      const opts = { shared: shared.value };
      W.ROOMS.forEach(function (r) { opts[r.role] = parseInt(counts[r.role].value, 10) || 0; });
      const made = W.build(P(), site, opts);
      pop.remove();
      SB.app.changed(true);
      filter = 'place'; query = ''; if (searchEl) searchEl.value = '';
      render();
      setStatus('built ' + site.company + ': ' + made.length + ' locations sharing one building. ' +
        'Edit the building in the reception card and every room follows.');
    };
    acts.appendChild(go);
    pop.appendChild(acts);
    pop.appendChild(SB.el('div', 'pp-note',
      'Rolled with dice, no AI \u2014 or pick any trait from its list, and type any accent colour. Each room is an ordinary location card with its own description; ' +
      'the building above is added to every one of them whenever a prompt is written.'));

    document.body.appendChild(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
    pop.style.top = Math.max(8, Math.min(r.bottom + 4, window.innerHeight - pop.offsetHeight - 8)) + 'px';
    setTimeout(function () {
      document.addEventListener('mousedown', function away(ev) {
        if (pop.contains(ev.target)) return;
        pop.remove();
        document.removeEventListener('mousedown', away);
      });
    }, 0);
  }

  /* --------------------------------------------------------------- render */

  /* Rebuilt from nothing, like the board — so the caret goes back where it
     was rather than to <body>. */
  function render() { SB.Focus.keep(renderNow); }

  function renderNow() {
    if (!root || !P()) return;
    renderRefs();
  }

  /* A board-wide sweep for descriptions that still carry a wardrobe. It lives
   * here because this panel is where the wardrobe gets changed, which is what
   * puts the descriptions out of date in the first place. */
  function sweepBlock(p) {
    const stale = SB.Coverage.shotsCarryingWardrobe(p);
    if (!stale.length) return null;

    const box = SB.el('div', 'pp-block warn-block');
    box.appendChild(SB.el('div', 't', 'descriptions out of date'));
    box.appendChild(SB.el('div', 'pp-note',
      stale.length + (stale.length === 1 ? ' card describes' : ' cards describe') +
      ' what somebody looks like in the description itself. The cast is the real ' +
      'record, so that text is a frozen copy — it does not change when you edit a ' +
      'persona, and it is simply wrong once a different person is put on the card.'));

    const st = SB.el('div', 'pp-status');
    const say = function (txt, isErr) {
      st.textContent = txt || '';
      st.classList.toggle('err', !!isErr);
    };

    const acts = SB.el('div', 'pp-actions');
    const b = SB.el('button', 'tb on', 'Clean ' + stale.length +
      (stale.length === 1 ? ' description' : ' descriptions'));
    b.title = 'Take the appearance and wardrobe out of those descriptions, keeping the action. ' +
      'Anything that is an exact copy of a persona is lifted off for free; the rest is rewritten.';
    b.onclick = function () {
      b.disabled = true;
      say('cleaning 0/' + stale.length + '…');
      SB.Coverage.cleanWardrobe(p, stale, {
        onProgress: function (done, total) { say('cleaning ' + done + '/' + total + '…'); }
      }).then(function (r) {
        SB.app.changed(true);
        renderRefs();
        /* renderRefs() has rebuilt this by now — the sweep block is gone once
           everything is clean, so anything left to say goes to the toast. */
        SB.toast(r.cleaned + ' description' + (r.cleaned === 1 ? '' : 's') + ' cleaned' +
          (r.stripped ? ' (' + r.stripped + ' without a request)' : '') +
          (r.failed ? ' · ' + r.failed + ' could not be done' : ''), !!r.failed);
      }).catch(function (e) {
        b.disabled = false;
        if (SB.apiBlocked(e, function () { b.onclick(); })) { say('blocked — see the dialog', true); return; }
        say(e.message || String(e), true);
      });
    };
    acts.appendChild(b);
    box.appendChild(acts);
    box.appendChild(st);
    return box;
  }

  function matches(per) {
    if (!query) return true;
    return ((per.name || '') + ' ' + SB.Personas.describe(P(), per)).toLowerCase().indexOf(query) >= 0;
  }

  /* A workplace reads as one block: each reception, then its rooms, in the
     order they were made. Rooms whose reception is filtered out stay where
     they are. */
  function grouped(p, list) {
    const shown = {};
    list.forEach(function (x) { shown[x.id] = 1; });
    const out = [];
    list.forEach(function (x) {
      const s = SB.Personas.siteOf(p, x);
      if (s && s !== x && shown[s.id]) return;      // placed after its reception
      out.push(x);
      if (s === x) list.forEach(function (r) { if (r.siteId === x.id) out.push(r); });
    });
    return out;
  }

  function renderRefs() {
    if (!refsEl || !P()) return;
    const p = P();
    paintBulk();
    refsEl.innerHTML = '';

    /* The filter moves for reasons other than a tab being clicked — adding a
       subject, a generate run finishing — so the highlight is set from the
       filter every time, not by the click that happened to change it. */
    if (tabsEl) {
      tabsEl.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('on', b.dataset.kind === filter);
      });
    }

    applySize();

    statusEl = SB.el('div', 'pp-status lib-status');
    refsEl.appendChild(statusEl);

    const bar = renameBar();
    if (bar) refsEl.appendChild(bar);

    const sweep = sweepBlock(p);
    if (sweep) refsEl.appendChild(sweep);

    let shown = 0;
    SB.Personas.KINDS.forEach(function (kind) {
      if (filter !== 'all' && filter !== kind.id) return;
      const mine = grouped(p, SB.Personas.ofKind(p, kind.id).filter(matches));
      const sec = SB.el('div', 'lib-section');
      const h = SB.el('div', 'lib-section-head');
      h.appendChild(SB.el('span', 't', kind.plural));
      h.appendChild(SB.el('span', 'n', mine.length ? String(mine.length) : ''));
      sec.appendChild(h);

      if (!mine.length) {
        sec.appendChild(SB.el('div', 'pp-note lib-empty',
          query ? 'Nothing here matches “' + query + '”.'
                : 'No ' + kind.plural.toLowerCase() + ' yet.'));
      } else {
        const grid = SB.el('div', 'lib-grid');
        mine.forEach(function (per) { grid.appendChild(card(per)); });
        sec.appendChild(grid);
        shown += mine.length;
      }
      refsEl.appendChild(sec);
    });

    if (!shown && !query) {
      refsEl.appendChild(SB.el('div', 'pp-note',
        'A subject here is anything that has to look the same twice — a person, a room, ' +
        'a product. Descriptions carry the wardrobe; the description plus the reference ' +
        'images is what keeps it identical from shot to shot.'));
    }
  }

  /* ------------------------------------------------------------ one subject */

  function card(per) {
    const p = P();
    const kind = SB.Personas.kindOf(per);
    const wrap = SB.el('div', 'persona kind-' + kind.id + (targetId === per.id ? ' target' : ''));
    wrap.dataset.per = per.id;
    wrap.dataset.id = per.id;
    /* Whatever you last touched is what a pasted image belongs to. */
    const claim = function () {
      if (targetId === per.id) return;
      targetId = per.id;
      refsEl.querySelectorAll('.persona.target').forEach(function (x) { x.classList.remove('target'); });
      wrap.classList.add('target');
    };
    wrap.addEventListener('mousedown', claim);
    wrap.addEventListener('focusin', claim);

    /* ---- head: name, kind, usage, delete ---- */
    const head = SB.el('div', 'persona-head');
    const name = document.createElement('input');
    name.type = 'text';
    name.className = 'persona-name';
    name.value = per.name || '';
    name.placeholder = 'Name';
    /* what the name was when this edit started, so a rename can be spotted */
    let nameWas = per.name || '';
    name.addEventListener('focus', function () { nameWas = per.name || ''; });
    name.addEventListener('input', function () {
      per.name = name.value;
      SB.Personas.touch(per);
      /* every room's text says "Same building as <this name>" */
      if (per.site) SB.Personas.roomsOf(p, per).forEach(function (r) {
        if (r.siteRole !== 'exterior') SB.Personas.touch(r);    // an exterior does not say it
      });
      SB.Store.touch();
      SB.Board.refreshPromptStale();
      /* Rows only — re-rendering this panel would rebuild the very input being
         typed into and drop focus after each keystroke. */
      SB.Board.refreshCastRows();
    });
    /* The name is written into descriptions by hand and by @, so a rename
       leaves copies of the old one lying around. Offered, never automatic. */
    name.addEventListener('blur', function () {
      const was = nameWas, now = per.name || '';
      nameWas = now;
      if (!was || !now || was === now) return;
      /* Renaming in two passes — fixing a typo, thinking again — used to lose
         the repair: the second blur overwrote the pending record with a name
         that was never in any description, which then cancelled itself. The
         oldest unrepaired name is the one actually sitting in the text, so an
         offer already standing for this subject is left alone. */
      if (!pendingRename || pendingRename.id !== per.id) {
        pendingRename = { id: per.id, was: was };
      }
      /* This blur may be the panel tearing the input out from under the user
         — a tab, the kind select, the ✕. Redraw only if it was not. */
      if (root && refsEl && refsEl.querySelector('.persona[data-id="' + per.id + '"]')) renderRefs();
    });
    head.appendChild(name);

    const sel = document.createElement('select');
    sel.className = 'persona-kind';
    sel.title = 'What this is. It changes how the prompt writer is told about it.';
    SB.Personas.KINDS.forEach(function (k) {
      const o = document.createElement('option');
      o.value = k.id; o.textContent = k.label;
      if (k.id === kind.id) o.selected = true;
      sel.appendChild(o);
    });
    sel.onchange = function () {
      /* out of a workplace if it stops being a location, building kept in its text */
      SB.Personas.setKind(p, per, sel.value);
      SB.app.changed(true);
      renderRefs();
    };
    head.appendChild(sel);

    const used = countShots(per.id);
    const usedEl = SB.el('button', 'persona-used', used + (used === 1 ? ' shot' : ' shots'));
    if (used) {
      usedEl.title = 'Go to the first card this is on';
      usedEl.onclick = function () { jumpToFirst(per.id); };
    } else {
      usedEl.classList.add('none');
      usedEl.title = 'Not on any card yet';
      usedEl.disabled = true;
    }
    head.appendChild(usedEl);

    /* Asked in the card, the way a board card asks: the button becomes the
       question, a second click does it (2026-12-02 — this was a confirm()
       pop-up, the one place in the app that still stopped everything to ask).
       It cannot be undone — structural changes are deliberately outside the
       undo stack — and it takes more with it than the cards it is on, so the
       question says what. The card is redrawn on every change, so these counts
       are current. */
    const del = SB.el('button', 'mini danger persona-del', '✕');
    const frameCount = SB.Personas.imagesOf(per).length + SB.Personas.retiredOf(per).length;
    const marked = markedIn(per.id);
    const takes = [];
    if (used) takes.push('off ' + used + ' card' + (used === 1 ? '' : 's'));
    if (frameCount) takes.push(frameCount + ' image' + (frameCount === 1 ? '' : 's'));
    del.title = 'Remove this and take it off every shot' +
      (marked ? ' (' + marked + ' description' + (marked === 1 ? '' : 's') + ' keep the name as plain text)' : '') +
      '. Cannot be undone.';
    SB.armButton(del, 'remove' + (takes.length ? ' — ' + takes.join(', ') : '') + '? no undo', function () {
      SB.Personas.remove(p, per.id);
      SB.app.changed(true);
      render();
    });
    head.appendChild(del);
    wrap.appendChild(head);

    /* ---- reference frames, and the fields beside or below them ---- */
    const body = SB.el('div', 'persona-body');
    const fields = SB.el('div', 'persona-fields');
    body.appendChild(frames(per, kind, wrap));
    body.appendChild(fields);
    wrap.appendChild(body);

    /* ---- the building, for a workplace (workplace.js) ----
       The reception holds it and edits it; each room shows it, greyed, as the
       part of its description it does not own. Every prompt reads both. */
    const site = SB.Personas.siteOf(p, per);
    if (site && site === per) {
      const rooms = SB.Personas.roomsOf(p, per).filter(function (r) { return r.siteRole !== 'exterior'; });
      fields.appendChild(SB.el('div', 'box-label', 'the building — shared by ' +
        (rooms.length ? 'this and ' + rooms.length + (rooms.length === 1 ? ' room' : ' rooms') : 'every room')));
      const sh = document.createElement('textarea');
      sh.className = 'persona-text site-shared';
      sh.rows = 4;
      sh.value = per.site.shared || '';
      sh.placeholder = 'What every room in this workplace shares: floor, ceiling, light, colours, windows.';
      sh.addEventListener('input', function () {
        per.site.shared = sh.value;
        /* every room's prompt was written against the old building */
        SB.Personas.touch(per);
        SB.Personas.roomsOf(p, per).forEach(function (r) {
          if (r.siteRole === 'exterior') return;    // reads none of the building text
          SB.Personas.touch(r);
          /* the rooms' greyed copies follow as you type, without a re-render
             (which would take the caret out of this box) */
          const copy = root && root.querySelector('.persona[data-id="' + r.id + '"] .site-inherit-text');
          if (copy) copy.textContent = sh.value.trim() ? sh.value : '(the building has no description yet)';
        });
        SB.Store.touch();
        SB.Board.refreshCastRows();
        SB.Board.refreshPromptStale();
      });
      fields.appendChild(sh);

      /* more rooms later, rolled the same way as Build's */
      const add = SB.el('div', 'site-add');
      const pickRoom = document.createElement('select');
      pickRoom.className = 'site-add-role';
      SB.Workplace.ROOMS.forEach(function (r) {
        const o = document.createElement('option');
        o.value = r.role; o.textContent = r.one;
        pickRoom.appendChild(o);
      });
      const landed = function (made, focus) {
        if (!made.length) {
          setStatus('Every kind of room is already at its limit here. Pick one and roll it to add more.');
          return;
        }
        SB.app.changed(true);
        renderRefs();
        setStatus('added ' + made.map(function (x) { return x.name; }).join(', ') + ' to ' +
          (per.name || 'the workplace') + '.');
        const card = root && root.querySelector('.persona[data-id="' + made[made.length - 1].id + '"]');
        if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        const box = focus && card && card.querySelector('textarea.persona-text:not(.site-shared)');
        if (box) box.focus();
      };
      const addBtn = SB.el('button', 'mini site-add-go', '🎲 roll it');
      addBtn.title = 'Roll another room of this kind. It shares the building above.';
      addBtn.onclick = function () { landed([SB.Workplace.addRoom(p, per, pickRoom.value)].filter(Boolean)); };
      const blankBtn = SB.el('button', 'mini site-add-blank', '✎ write it');
      blankBtn.title = 'Add a room of this kind with an empty description, for you to write. ' +
        'It still shares the building above.';
      blankBtn.onclick = function () {
        landed([SB.Workplace.addRoom(p, per, pickRoom.value, null, true)].filter(Boolean), true);
      };
      const allBtn = SB.el('button', 'mini site-add-all', '+ one of each');
      allBtn.title = 'Roll one of every kind of room: ' +
        SB.Workplace.ROOMS.map(function (r) { return r.one; }).join(', ') + '.';
      allBtn.onclick = function () { landed(SB.Workplace.addAll(p, per)); };
      add.appendChild(SB.el('span', 'box-label', 'add a'));
      add.appendChild(pickRoom);
      add.appendChild(addBtn);
      add.appendChild(blankBtn);
      add.appendChild(allBtn);
      fields.appendChild(add);
    } else if (site) {
      const inh = SB.el('div', 'site-inherit');
      inh.appendChild(SB.el('div', 'site-inherit-text', per.siteRole === 'exterior'
        ? '(an exterior: the building’s indoor description — floor, ceiling, furniture — is not added to it)'
        : String(site.site.shared || '').trim() ? site.site.shared : '(the building has no description yet)'));
      const links = SB.el('div', 'site-inherit-links');
      const go = SB.el('button', 'mini link', 'edit the building in ' + (site.name || 'the reception'));
      go.onclick = function () {
        const find = function () {
          return root && root.querySelector('.persona[data-id="' + site.id + '"] .site-shared');
        };
        let el = find();
        /* hidden by a search or a tab: clear them, then go */
        if (!el) {
          filter = 'all'; query = ''; if (searchEl) searchEl.value = '';
          renderRefs();
          el = find();
        }
        if (!el) return;
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.focus();
      };
      links.appendChild(go);
      const kindSel = document.createElement('select');
      kindSel.className = 'site-role';
      kindSel.title = 'What kind of room this is';
      [{ role: '', one: 'room' }].concat(SB.Workplace.ROOMS).forEach(function (r) {
        const o = document.createElement('option');
        o.value = r.role; o.textContent = r.one;
        if ((per.siteRole || '') === r.role) o.selected = true;
        kindSel.appendChild(o);
      });
      kindSel.onchange = function () {
        const wasOut = per.siteRole === 'exterior';
        if (kindSel.value) per.siteRole = kindSel.value; else delete per.siteRole;
        /* the description it reads changes (an exterior drops the building) */
        SB.Personas.touch(per);
        SB.app.changed(true);
        renderRefs();
        const isOut = per.siteRole === 'exterior';
        if (wasOut !== isOut && String(per.description || '').trim()) {
          setStatus('Check ' + (per.name || 'this room') + '’s own description: it was written for ' +
            (wasOut ? 'the outside, and now the indoor building is added to it.'
              : 'an indoor room, and an exterior does not get the building added.'));
        }
      };
      links.appendChild(kindSel);
      const off = SB.el('button', 'mini link site-detach', 'detach');
      off.title = 'Take this room out of the workplace. The building is written into its own ' +
        'description, so nothing is lost; it just stops following edits to the building.';
      off.onclick = function () {
        SB.Personas.detach(p, per);
        SB.app.changed(true);
        renderRefs();
      };
      links.appendChild(off);
      inh.appendChild(links);
      fields.appendChild(SB.el('div', 'box-label', 'the building — from ' + (site.name || 'the reception')));
      fields.appendChild(inh);
    }
    if (!site && SB.Workplace && SB.Personas.kindOf(per).id === 'place') {
      const homes = SB.Workplace.roots(p);
      if (homes.length) {
        const joinRow = SB.el('div', 'site-join-row');
        const joinSel = document.createElement('select');
        joinSel.className = 'site-join';
        joinSel.title = 'Put this location under a main location. Its own description stays; ' +
          'the building is added on top of it in every prompt.';
        const none = document.createElement('option');
        none.value = ''; none.textContent = 'put under a main location…';
        joinSel.appendChild(none);
        homes.forEach(function (h) {
          const o = document.createElement('option');
          o.value = h.id; o.textContent = h.name || h.site.company || 'workplace';
          joinSel.appendChild(o);
        });
        joinSel.onchange = function () {
          const home = SB.Personas.find(p, joinSel.value);
          if (!home || !SB.Workplace.join(p, per, home)) return;
          SB.app.changed(true);
          renderRefs();
          setStatus((per.name || 'this location') + ' is now under ' + (home.name || 'the workplace') +
            ' and shares its building. Pick what kind of room it is on its card.');
        };
        joinRow.appendChild(joinSel);
        fields.appendChild(joinRow);
      }
    }
    if (site) wrap.classList.add(site === per ? 'site-home' : 'in-site');

    /* ---- description ---- */
    const descLabel = SB.el('div', 'box-label', site && site !== per ? 'this ' + ((SB.Workplace.room(per.siteRole) || {}).one || 'room') + (per.siteRole === 'exterior' ? ' — the outside, on its own' : ' — on top of the building')
      : site ? 'the reception itself — the main location' : kind.descLabel);
    fields.appendChild(descLabel);
    const d = document.createElement('textarea');
    /* Dice, no writer call: instant, and it works while Copilot is a mailbox
       away. The line it writes is a start — edit it, or let "write it for me"
       build the reference prompt from it. */
    if (kind.id === 'person') {
      const acts = SB.el('span', 'lbl-actions');
      const roll = SB.el('button', 'roll-person', '🎲 roll a person');
      roll.title = 'Roll a d6 each for sex, age, ethnicity, clothing style and looks — weighted to the everyday ' +
        'person — and write the result as the description';
      /* Put a person (rolled, or set in the ▾ popover) on this card.
         The name comes with it only while it is nobody's choice: empty, the
         placeholder, or exactly the name the last roll gave. Anything typed
         since — even over a rolled name — is kept. (Reading whether the
         DESCRIPTION looked rolled renamed "Detective Kay" on a re-roll.) A name
         typed in the popover itself is a choice, and always goes on. */
      const usePerson = function (r, nameChosen) {
        const nm = (per.name || '').trim();
        const renaming = r.name && (nameChosen || !nm || nm === 'New ' + kind.one ||
          (per.rolledName && nm === per.rolledName));
        d.value = r.text;
        d.dispatchEvent(new Event('input'));
        if (renaming) {
          name.value = r.name;
          name.dispatchEvent(new Event('input'));
          if (nameChosen) delete per.rolledName; else per.rolledName = r.name;
        }
        return renaming;
      };
      const doRoll = function () {
        const r = SB.Personas.rollPerson();
        const renaming = usePerson(r, false);
        SB.toast('Rolled ' + (renaming ? r.name + ' — ' : '') + (r.sex === 'man' ? '♂' : '♀') +
          ' · age ' + r.dice.age + ' · origin ' + r.dice.origin +
          (r.dice.american ? '→' + r.dice.american : '→d20 ' + r.dice.country) +
          ' · style ' + r.dice.style + (r.dice.special ? '→' + r.dice.special : '') + ' · looks ' + r.dice.looks);
      };
      /* Asked in the card, like a delete: over a written description the
         button becomes the question and a second click rolls. An empty one
         just rolls. */
      SB.armButton(roll, 'replace the description?', doRoll);
      const armed = roll.onclick;
      roll.onclick = function (ev) {
        if (!roll.classList.contains('arm') && !(per.description || '').trim()) {
          ev.stopPropagation();
          doRoll();
          return;
        }
        armed.call(roll, ev);
      };
      acts.appendChild(roll);
      const more = SB.el('button', 'roll-more', '▾');
      more.title = 'Set the person by hand: pick or roll each trait — sex, age, origin, clothing, looks, name';
      more.onclick = function (ev) {
        ev.stopPropagation();
        personPop(more, per, usePerson);
      };
      acts.appendChild(more);
      descLabel.appendChild(acts);
    }
    d.className = 'persona-text';
    d.rows = 3;
    d.value = per.description || '';
    d.placeholder = kind.descHint;
    d.addEventListener('input', function () {
      per.description = d.value;
      SB.Personas.touch(per);
      paintBulk();
      SB.Store.touch();
      /* the cards carrying this may now be showing a prompt written against
         the old wardrobe */
      SB.Board.refreshCastRows();
      SB.Board.refreshPromptStale();
    });
    fields.appendChild(d);

    /* ---- reference-image prompt ---- */
    fields.appendChild(SB.el('div', 'box-label', 'reference image prompt'));
    const ip = document.createElement('textarea');
    ip.className = 'persona-text';
    ip.rows = 2;
    ip.value = per.imagePrompt || '';
    ip.placeholder = 'The prompt that makes this reference frame.';
    ip.addEventListener('input', function () {
      per.imagePrompt = ip.value;
      paintBulk();
      SB.Personas.touch(per);
      SB.Store.touch();
    });
    fields.appendChild(ip);

    const foot = SB.el('div', 'pp-actions');
    const copy = SB.el('button', 'mini', 'copy prompt');
    copy.onclick = function () {
      navigator.clipboard.writeText(per.imagePrompt || '').then(function () {
        SB.toast('Reference prompt copied');
      }).catch(function () { SB.toast('Could not copy', true); });
    };
    foot.appendChild(copy);

    const write = SB.el('button', 'mini', WRITING[per.id] ? 'writing…' : 'write it for me');
    write.title = 'Ask the writer model for a reference-frame prompt from the description';
    write.disabled = !!WRITING[per.id];
    write.onclick = function () {
      if (!SB.Personas.describe(P(), per)) { SB.toast('Write a description first', true); return; }
      write.disabled = true;
      writeRef(per).then(function () {
        ip.value = per.imagePrompt;
        write.disabled = false;
        SB.app.changed(true);
      }).catch(function (e) {
        write.disabled = false;
        if (SB.apiBlocked(e, function () { write.onclick(); })) return;
        SB.toast(e.message || String(e), true);
      });
    };
    foot.appendChild(write);
    fields.appendChild(foot);

    return wrap;
  }

  /* One angle rarely pins a face or a room down, so a subject holds as many
   * frames as it needs. The first is the hero: it is what the board shows and
   * what a single-reference model gets handed. */
  /* The shape of a stored picture, or 0 when the record predates w/h being
   * kept. Everything added through this panel has them — SB.downscaleImage
   * hands them over — so a 0 means an old file or a hand-built fixture. */
  function ratioOf(rec) {
    if (!rec || !(rec.w > 0) || !(rec.h > 0)) return 0;
    return rec.w / rec.h;
  }

  /* Below this a subject is tall enough that the fields belong beside it
   * rather than under it. Square-ish stays stacked. */
  const PORTRAIT_AT = 0.95;

  function applyShape(wrap, box, big, ratio) {
    const portrait = !!ratio && ratio < PORTRAIT_AT;
    if (big) big.style.setProperty('--ar', ratio ? String(ratio) : '');
    wrap.classList.toggle('portrait', portrait);
    /* The frames column is exactly as wide as the frame, so the fields get
       every pixel the picture is not using. It tracks the size dial. */
    box.style.width = portrait
      ? 'calc(var(--ref-hero, 260px) * ' + ratio.toFixed(4) + ')'
      : '';
  }

  /* One reference frame per subject.
   *
   * It was a strip — a hero, then any number of angles, each with a label and
   * a promote button. Nothing ever sent more than the first one anywhere, so
   * the rest were numbering a person had to honour by hand. Two angles are two
   * subjects now ("Nat", "Nat (back)"), which the feed can already number.
   *
   * What a board already had is not deleted: extra frames are retired. They
   * are not shown here — a second thumbnail under the reference read as a
   * second reference — but they are in the viewer behind this frame, on the
   * arrow keys, and Settings → General counts them, saves them out at full
   * size and deletes them for good.
   */
  function frames(per, kind, wrap) {
    const box = SB.el('div', 'persona-frames');
    const one = SB.Personas.hero(per);

    const big = SB.el('div', 'persona-frame');
    applyShape(wrap, box, big, ratioOf(one));
    if (one) {
      const img = document.createElement('img');
      img.src = SB.Blobs.src(P(), one);
      /* An old record carrying no dimensions learns its own shape the first
         time it is drawn, and the file keeps the answer. */
      if (!ratioOf(one)) {
        img.onload = function () {
          const w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) return;
          one.w = w; one.h = h;
          SB.Store.touch();
          applyShape(wrap, box, big, w / h);
        };
      }
      big.appendChild(img);
      const rm = SB.el('button', 'frame-x', '✕');
      rm.title = 'Remove this reference image';
      rm.onclick = function (ev) {
        ev.stopPropagation();
        SB.Personas.clearImage(per);
        SB.app.changed(true);
        renderRefs();
      };
      big.appendChild(rm);
    } else {
      big.appendChild(SB.el('div', 'drop-hint', 'drop the reference frame here, or click to load'));
    }
    if (one) {
      /* Same trade as the card's frame, and worse here: this picture is often
         the only copy of somebody's face in the file, and a click meant to
         inspect it opened a picker over the top. */
      big.style.cursor = 'zoom-in';
      big.addEventListener('click', function (ev) {
        if (ev.target.closest && ev.target.closest('.frame-x')) return;
        ev.stopPropagation();
        const old = SB.Personas.retiredOf(per);
        const items = [{
          img: one, render: one.render, label: per.name || 'reference',
          note: one.label || '',
          onReplace: function (file) { addImage(per, file); },
          onRemove: function () {
            const kept = SB.Personas.retiredOf(per).length;
            SB.Personas.clearImage(per);
            SB.app.changed(true);
            renderRefs();
            if (kept) {
              /* this frame was the way into the viewer that lists them */
              SB.toast(kept + ' older frame' + (kept === 1 ? '' : 's') +
                ' of ' + (per.name || 'this subject') + ' ' + (kept === 1 ? 'is' : 'are') +
                ' still in the file — Settings → General', false, { ms: 9000 });
            }
          }
        }].concat(old.map(function (x) {
          return { img: x, render: x.render, label: per.name || 'reference',
            note: (x.label ? x.label + ' · ' : '') + 'older frame, fed to nothing' };
        }));
        SB.Viewer.open(P(), items, 0, { title: per.name || 'Reference' });
      });
    }
    big.title = one
      ? 'Click to see it full size. Drop a file on it to replace it.'
      : '';
    dropTarget(big, per);
    box.appendChild(big);

    /* The label is what the prompt block cites — "image 2 = Ops lead (3/4)" —
       and what the export names the file, so it keeps a box of its own. */
    if (one) {
      const lb = document.createElement('input');
      lb.type = 'text';
      lb.className = 'strip-label wide';
      lb.value = one.label || '';
      lb.placeholder = 'what this shows — front, 3/4, wardrobe…';
      lb.addEventListener('input', function () {
        SB.Personas.labelImage(per, lb.value);
        SB.Store.touch();
        SB.Board.refreshCastRows();
      });
      box.appendChild(lb);
    }

    /* Frames a board carried before the cut are still in the file, but they
       are not shown here. A second thumbnail under the reference reads as a
       second reference — which is the thing that was removed. They are
       counted, and cleared out, in Settings → General, next to everything
       else that weighs. */

    box.appendChild(SB.el('div', 'pp-note', one
      ? 'One reference, fed wherever ' + (per.name || 'this') + ' appears. For a second ' +
        'angle, make it a subject of its own — it gets its own number in the feed.'
      : 'No reference image — prompts will describe this in full instead.'));
    return box;
  }

  function dropTarget(el, per) {
    /* Only an EMPTY frame picks a file on click. One with a picture in it
       opens the viewer instead — wanting a better look at a face must not be
       the same gesture as replacing it. */
    el.onclick = el.onclick || function () {
      if (SB.Personas.hero(per)) return;
      SB.pickImageFile().then(function (f) { if (f) addImage(per, f); });
    };
    el.addEventListener('dragover', function (ev) {
      ev.preventDefault();
      el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', function () { el.classList.remove('drag-over'); });
    el.addEventListener('drop', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      el.classList.remove('drag-over');
      SB.imageFromTransfer(ev.dataTransfer).then(function (src) {
        if (src) addImage(per, src);
        else SB.toast('No image in that drop', true);
      });
    });
  }

  function addImage(per, src) {
    /* The proxy is the visible half and does not wait on the other: encoding a
       large original takes a moment, and a reference should appear the instant
       it is dropped. */
    return SB.downscaleImage(src).then(function (img) {
      const had = SB.Personas.hero(per);
      const rec = SB.Personas.setImage(per, SB.Blobs.image(P(), img.data, img.w, img.h),
        (had && had.label) || '');
      SB.app.changed(true);
      renderRefs();
      SB.Renders.keep(P(), src, null).then(function (r) {
        /* The reference may have been deleted while its original encoded —
           writing onto a record nobody holds any more would strand the bytes
           until the next sweep. */
        if (!r || !rec || SB.Personas.hero(per) !== rec) return;
        rec.render = r;
        SB.Store.touch();
        renderRefs();
      }).catch(function (e) {
        SB.toast('Kept the board copy only — the full-size original could not be stored: ' +
          (e.message || e), true);
      });
    }).catch(function (e) { SB.toast('Image failed: ' + e.message, true); });
  }

  /* ---- renaming leaves copies of the old name in descriptions ---- */

  /* Built from `pendingRename` on every render rather than inserted by the blur
   * that raised it: that blur is often the panel tearing the input out from
   * under the user (a tab, the kind select, the ✕), and a bar inserted then
   * went into a tree that had already been thrown away. Held as state, the
   * offer survives a re-render and a close, and the hits are counted fresh
   * each time so it never offers to repair something already repaired. */
  function renameBar() {
    if (!pendingRename) return null;
    const per = SB.Personas.find(P(), pendingRename.id);
    const was = pendingRename.was;
    const now = per ? (per.name || '') : '';
    if (!per || !was || !now || was === now) { pendingRename = null; return null; }

    /* Only where the old name sits in the text as PROSE. A mark resolves by
       id, so it already says the new name and needs no repair — and matching
       inside one would rewrite the token's own fallback. */
    const hits = [];
    SB.Model.eachShot(P(), function (sh) {
      const any = SB.Refs.KEYS.some(function (k) {
        return SB.Refs.proseHits(P(), sh[k], was).length > 0;
      });
      if (any) hits.push(sh);
    });
    if (!hits.length) { pendingRename = null; return null; }

    const bar = SB.el('div', 'lib-rename');
    bar.appendChild(SB.el('span', null,
      '“' + was + '” is still written into ' + hits.length +
      (hits.length === 1 ? ' description' : ' descriptions') + '.'));
    const b = SB.el('button', 'mini primary', 'Update ' + (hits.length === 1 ? 'it' : 'them') +
      ' to “' + now + '”');
    b.onclick = function () {
      hits.forEach(function (sh) {
        SB.Refs.rewrite(sh, function (was2) {
          /* back to front, so each rewrite leaves the earlier offsets alone */
          const spots = SB.Refs.proseHits(P(), was2, was);
          let text = was2 || '';
          for (let i = spots.length - 1; i >= 0; i--) {
            text = text.slice(0, spots[i].from) + now + text.slice(spots[i].to);
          }
          return text;
        });
      });
      pendingRename = null;
      SB.app.changed(true);
      renderRefs();
      SB.toast(hits.length + (hits.length === 1 ? ' description' : ' descriptions') + ' updated');
    };
    const no = SB.el('button', 'mini link', 'leave them');
    no.onclick = function () { pendingRename = null; renderRefs(); };
    bar.appendChild(b);
    bar.appendChild(no);
    return bar;
  }

  /* ---- a pasted image belongs to the subject you last touched ---- */

  function pasteImage(blob) {
    if (!blob) return;
    const per = targetId ? SB.Personas.find(P(), targetId) : null;
    if (!per) {
      SB.toast('Click the subject you want it on first, then paste', true);
      return;
    }
    addImage(per, blob);
    SB.toast('Added to ' + (per.name || 'that subject'));
  }

  /* ---------------------------------------------------------------- utils */

  /* How many descriptions carry a mark for this subject — they do not break
   * when it goes, but they stop feeding a picture. */
  function markedIn(id) {
    let n = 0;
    SB.Model.eachShot(P(), function (sh) {
      const any = SB.Refs.KEYS.some(function (k) {
        return SB.Refs.parse(P(), sh[k]).some(function (m) { return m.id === id; });
      });
      if (any) n++;
    });
    return n;
  }

  function countShots(id) {
    let n = 0;
    SB.Model.eachShot(P(), function (sh) {
      if ((sh.personaIds || []).indexOf(id) >= 0) n++;
    });
    return n;
  }

  function jumpToFirst(id) {
    let found = null;
    SB.Model.eachShot(P(), function (sh) {
      if (!found && (sh.personaIds || []).indexOf(id) >= 0) found = sh;
    });
    if (!found) return;
    close();
    SB.Board.select(found.id);
    const el = document.querySelector('.card[data-shot="' + found.id + '"]');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  SB.PersonaPanel = {
    init: init, open: open, close: close, toggle: toggle, isOpen: isOpen,
    refresh: refresh, refreshRefs: refreshRefs,
    pasteImage: pasteImage
  };

})(window.SB);
