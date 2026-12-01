/* settings.js — tabbed: General · Card fields · Brand · Models & templates · API. */
(function (SB) {
  'use strict';

  function P() { return SB.app.project; }

  function field(labelText, control) {
    const l = SB.el('label', 'field');
    l.appendChild(SB.el('span', null, labelText));
    l.appendChild(control);
    return l;
  }


  /* Where the full-size renders live. The handle is per-browser and is kept the
   * way the project file's handle is — never in the .storyboard, because it is a
   * fact about this machine. */
  /* ---------------- originals & clips ----------------
   *
   * They used to go to a folder this browser remembered, which was a fact
   * about one machine and never travelled with the board. Now they are in the
   * file, which makes the file the only thing anyone has to send — and makes
   * its weight something worth showing, since it is now mostly pictures the
   * board never draws.
   */
  function kb(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }

  /* Which cards are standing on borrowed pictures, and for how long.
   *
   * A comp is licensed for 30 days. Nothing in a file announces that, and a
   * board that sat for a quarter holds comps whose licence quietly ran out —
   * so the board says it, with the age of each one, in the same place it says
   * what it weighs. Empty on every board with no stock on it, which is most
   * of them, so it costs nothing to carry. */
  /* ---------------- footage we shot ----------------
   *
   * Applied as it is clicked rather than on Save, because both of these are
   * machine preferences about what a drop does next -- somebody who turns the
   * clips off is usually about to drop twenty of them, and a setting that
   * waits for a Save button is a setting that was not on when it mattered.
   */
  function scoutBlock() {
    const g = SB.el('div', 'pp-group');
    g.appendChild(SB.el('div', 'pp-label', 'Footage we shot'));
    g.appendChild(SB.el('div', 'pp-note',
      'Drop a clip on a card and its frame boards the shot. Drop a handful on a scene ' +
      'and you get a card each, in filename order \u2014 which is the order they were shot. ' +
      'The frame is a guess a third of a second in, because frame zero of a handheld ' +
      'clip is usually a hand on the record button; the clip window can take a better ' +
      'one at the playhead.'));

    const keep = document.createElement('input');
    keep.type = 'checkbox';
    keep.checked = !(SB.Board && SB.Board.scoutKeep && !SB.Board.scoutKeep());
    const keepLbl = SB.el('label', 'pp-check');
    keepLbl.appendChild(keep);
    keepLbl.appendChild(SB.el('span', null, ' Keep the clip as well as the frame'));
    keep.onchange = function () {
      if (SB.Board && SB.Board.setScoutKeep) SB.Board.setScoutKeep(keep.checked);
    };
    g.appendChild(keepLbl);

    const maxWrap = SB.el('label', 'pp-check');
    const maxEl = document.createElement('input');
    maxEl.type = 'number';
    maxEl.min = '1';
    maxEl.className = 'pp-num';
    maxEl.value = String((SB.Board && SB.Board.scoutMax) ? SB.Board.scoutMax() : 25);
    maxEl.onchange = function () {
      if (SB.Board && SB.Board.setScoutMax) SB.Board.setScoutMax(maxEl.value);
      maxEl.value = String(SB.Board.scoutMax());
    };
    maxWrap.appendChild(SB.el('span', null, 'Ask before keeping a clip over '));
    maxWrap.appendChild(maxEl);
    maxWrap.appendChild(SB.el('span', null, ' MB'));
    g.appendChild(maxWrap);

    g.appendChild(SB.el('div', 'pp-note',
      'Clips live inside the board file as text, so one is about its own size again and ' +
      'a third, and every save rewrites the whole file. A phone clip runs 50 to 200 MB ' +
      'and a scout day is many of them \u2014 so past that size the drop asks rather than ' +
      'deciding. The frame goes on the card either way.'));
    return g;
  }

  function stockBlock() {
    const rows = SB.Model.stockShots(P());
    const box = SB.el('div', 'pp-block');
    if (!rows.length) return box;
    const lapsed = rows.filter(function (r) { return SB.Model.compLapsed(r.rec); }).length;
    const kept = rows.filter(function (r) { return !r.chosen; }).length;
    box.appendChild(SB.el('div', 't', 'licensed stock in this file'));
    box.appendChild(SB.el('div', 'pp-note',
      rows.length + ' comp' + (rows.length === 1 ? '' : 's') +
      (kept ? ' (' + kept + ' of them in a card’s other takes rather than on the board)' : '') +
      '. ' +
      'A comp is a stand-in licensed for layout for ' + SB.Model.COMP_DAYS + ' days and never ' +
      'for final or public material' +
      (lapsed ? ' — and ' + lapsed + ' of these ' + (lapsed === 1 ? 'has' : 'have') +
        ' run past that. Replace them, or license the assets in the edit.' : '.')));
    rows.forEach(function (r) {
      const days = SB.Model.compAgeDays(r.rec);
      const el = SB.el('div', 'st-row' + (SB.Model.compLapsed(r.rec) ? ' lapsed' : ''));
      const shown = r.chosen ? r.shot.image : (r.take && r.take.image);
      const src = shown ? SB.Blobs.src(P(), shown) : '';
      if (src) { const im = document.createElement('img'); im.src = src; el.appendChild(im); }
      const who = SB.el('div', 'spacer');
      const what = r.chosen
        ? (r.asFrame && r.asClip ? '' : (r.asClip ? ' · clip only' : ' · frame only'))
        : (r.clipTake ? ' · a clip take' : ' · a take');
      who.appendChild(SB.el('div', null, r.code + what +
        ' · ' + (r.rec.title || r.rec.id)));
      who.appendChild(SB.el('div', 'st-id',
        r.rec.id + (r.rec.artist ? ' · ' + r.rec.artist : '') +
        (r.rec.collection ? ' · ' + r.rec.collection : '')));
      el.appendChild(who);
      el.appendChild(SB.el('div', 'st-age',
        days ? days + ' day' + (days === 1 ? '' : 's') : 'today'));
      box.appendChild(el);
    });
    return box;
  }

  let pendingOriginals = null;

  function originalsBlock() {
    const box = SB.el('div', 'pp-block');
    box.appendChild(SB.el('div', 't', 'originals & clips'));
    box.appendChild(SB.el('div', 'pp-note',
      'Every picture is held twice: the ≤480p copy the board draws, and the full-size ' +
      'original a model gets handed. Clips are held whole. All of it is inside the ' +
      '.storyboard, so handing the file to someone hands over the whole board — there is ' +
      'no folder to connect and nothing to lose on the way.'));

    const w = SB.Renders.weigh(P());
    const table = SB.el('div', 'weigh');
    [['the board’s copies', w.proxies], ['full-size originals', w.originals],
     ['clips', w.clips], ['ink', w.ink],
     ['older reference frames, no longer used', w.retired]].forEach(function (r) {
      if (!r[1].n) return;
      const line = SB.el('div', 'weigh-row');
      line.appendChild(SB.el('span', 'n', String(r[1].n)));
      line.appendChild(SB.el('span', 'l', r[0]));
      line.appendChild(SB.el('span', 'b', kb(r[1].bytes)));
      table.appendChild(line);
    });
    const retired = [];
    P().personas.forEach(function (per) {
      SB.Personas.retiredOf(per).forEach(function (img, i) {
        retired.push({ per: per, img: img, i: i });
      });
    });

    const tot = SB.el('div', 'weigh-row total');
    tot.appendChild(SB.el('span', 'n', ''));
    tot.appendChild(SB.el('span', 'l', 'pictures in this file'));
    tot.appendChild(SB.el('span', 'b', kb(w.total)));
    table.appendChild(tot);
    box.appendChild(table);

    /* The leftovers of the era when one subject could carry several frames.
       Nothing feeds them and nothing exports them. The viewer behind a
       subject's frame will SHOW them — they follow the current one on the
       arrow keys — but this is the only place they can be dealt with, and
       they can be taken out of the file at full size before they are
       deleted, since the file is the only copy. */
    if (retired.length) {
      const note = SB.el('div', 'pp-note');
      note.appendChild(document.createTextNode(
        retired.length + (retired.length === 1 ? ' older reference frame is' :
          ' older reference frames are') + ' still in this file, from when a subject ' +
        'could carry several: ' +
        retired.map(function (r) { return r.per.name || 'unnamed'; })
          .filter(function (n, i, a) { return a.indexOf(n) === i; }).join(', ') +
        '. One reference is fed per subject now, so nothing uses them. '));
      const out = SB.el('button', 'mini', 'save them out');
      out.title = 'Download them as files first — this board is the only copy';
      out.onclick = function () {
        retired.forEach(function (r, n) {
          const a = document.createElement('a');
          /* The FULL-SIZE original where the file holds one. This is the
             button that says the board is the only copy, and it sits beside
             "delete them for good" — saving the board's 854×480 copy and
             then destroying the original is the one outcome it exists to
             prevent. Retired records do carry originals: migrate fills
             them in and Settings counts their bytes above. */
          const full = r.img.render ? SB.Renders.dataUrl(P(), r.img.render) : '';
          a.href = full || SB.Blobs.src(P(), r.img);
          a.download = SB.Renders.slug(r.per.name || 'subject') + '-old-' + (n + 1) +
            (r.img.label ? '-' + SB.Renders.slug(r.img.label) : '') +
            (full ? '.' + ((r.img.render && r.img.render.ext) || 'png') : '-board.jpg');
          document.body.appendChild(a);
          a.click();
          a.remove();
        });
        const fulls = retired.filter(function (r) {
          return r.img.render && SB.Renders.has(P(), r.img.render);
        }).length;
        SB.toast('Saved ' + retired.length + ' frame' + (retired.length === 1 ? '' : 's') +
          (fulls === retired.length ? ' at full size'
            : fulls ? ' \u2014 ' + fulls + ' at full size, the rest board copies'
              : ' \u2014 all board copies, no originals in this file'));
      };
      note.appendChild(out);
      note.appendChild(document.createTextNode(' '));
      const drop = SB.el('button', 'mini danger', 'delete them for good');
      SB.armButton(drop, 'delete for good', function () {
        P().personas.forEach(function (per) { SB.Personas.dropRetired(per); });
        SB.app.changed(true);
        SB.toast('Older reference frames deleted');
        SB.Settings.open('general');
      });
      note.appendChild(drop);
      box.appendChild(note);
    }

    /* A clip is two orders of magnitude heavier than a still, and the whole
       file is rewritten on every autosave — so the number that matters is not
       "is this big" but "is this big enough to feel". */
    if (w.total > 40 * 1024 * 1024) {
      box.appendChild(SB.el('div', 'pp-note warn',
        'This board is heavy enough that saving it takes a noticeable moment — almost all of ' +
        'it is clips. Deleting a clip you have already cut with, or keeping the shot and ' +
        'dropping its take, gives the weight straight back.'));
    }

    if (w.dangling) {
      box.appendChild(SB.el('div', 'pp-note warn',
        w.dangling + (w.dangling === 1 ? ' record points' : ' records point') +
        ' at pictures this file no longer holds. That should not happen — if you know ' +
        'which shots they are, drop the pictures in again; otherwise an older copy of ' +
        'this board is the safer thing to work from.'));
    }

    if (w.legacy) {
      box.appendChild(SB.el('div', 'pp-note warn',
        w.legacy + (w.legacy === 1 ? ' frame was' : ' frames were') + ' filed when originals ' +
        'lived in a folder on one machine, so only the board copy is in this file. Drop ' +
        (w.legacy === 1 ? 'that picture' : 'those pictures') + ' in again to bring the ' +
        (w.legacy === 1 ? 'original' : 'originals') + ' with them.'));
    }

    const pick = document.createElement('select');
    [['webp', 'Re-encoded at full size (WebP) — about 16× smaller'],
     ['source', 'Exactly the bytes that arrived — much bigger files']].forEach(function (o) {
      const el = document.createElement('option');
      el.value = o[0]; el.textContent = o[1];
      if ((P().settings.originals || 'webp') === o[0]) el.selected = true;
      pick.appendChild(el);
    });
    /* Every other project setting in this dialog is Save-gated, and this one
       wrote on change — so Cancel left it changed and the board dirty. */
    pick.onchange = function () { pendingOriginals = pick.value === 'source' ? 'source' : 'webp'; };
    const f = field('How originals are kept', pick);
    f.style.marginTop = '12px';
    box.appendChild(f);
    box.appendChild(SB.el('div', 'pp-note',
      'Measured on a real board: a 1184×672 render is 1 MB as the PNG it arrives as and 63 KB ' +
      're-encoded, at a quality no reference use can tell apart. Forty of them is the ' +
      'difference between a 7 MB board and a 73 MB one. Changing this affects the next ' +
      'picture you drop, not the ones already here.'));
    return box;
  }

  function open(startTab) {
    const p = P();
    const body = SB.el('div');

    const tabs = SB.el('div', 'tabs');
    const panels = {};
    const order = [['general', 'General'], ['fields', 'Card fields'], ['brand', 'Brand style'],
    ['models', 'Models & templates'], ['imagine', 'ImagineArt'], ['getty', 'Getty'], ['api', 'API']];
    order.forEach(function (t) {
      const b = SB.el('button', 'tab', t[1]);
      b.dataset.tab = t[0];
      b.onclick = function () { select(t[0]); };
      tabs.appendChild(b);
      panels[t[0]] = SB.el('div', 'tab-panel');
    });
    function select(id) {
      tabs.querySelectorAll('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === id); });
      order.forEach(function (t) { panels[t[0]].classList.toggle('on', t[0] === id); });
    }
    body.appendChild(tabs);
    const host = SB.el('div');
    host.style.paddingTop = '12px';
    order.forEach(function (t) { host.appendChild(panels[t[0]]); });
    body.appendChild(host);

    /* ---------------- General ---------------- */
    const types = document.createElement('textarea');
    types.rows = 8;
    types.value = p.settings.shotTypes.join('\n');
    panels.general.appendChild(field('Shot types (one per line)', types));

    /* What each type SHOWS, in a sentence, sent with every prompt.
     *
     * A type on its own is a word: "Close-up" told the writer nothing about
     * what a close-up leaves out, so a cast block describing a whole person
     * outvoted it and a shot of somebody's hands came back with their face in
     * it. This is where that sentence lives, per board, because one board's
     * idea of a Medium is not another's. Empty is allowed, and means "say
     * nothing about the framing for this type". */
    const workingFraming = Object.assign({}, p.settings.shotFraming || {});
    const framingHost = SB.el('div', 'set-framing');
    const renderFraming = function () {
      framingHost.innerHTML = '';
      const list = types.value.split(/\r?\n/).map(function (x) { return x.trim(); })
        .filter(function (x) { return x; });
      list.forEach(function (t) {
        const row = SB.el('div', 'set-fr-row');
        row.appendChild(SB.el('span', 'set-fr-name', t));
        const ta = document.createElement('textarea');
        ta.rows = 2;
        ta.className = 'set-fr-text';
        ta.value = workingFraming[t] == null ? '' : workingFraming[t];
        ta.placeholder = 'What does this framing show, and what does it leave out?';
        ta.addEventListener('input', function () { workingFraming[t] = ta.value; });
        row.appendChild(ta);
        framingHost.appendChild(row);
      });
    };
    renderFraming();
    /* the list above is editable in the same dialog, so the rows follow it */
    types.addEventListener('input', renderFraming);
    panels.general.appendChild(field('What each shot type shows', framingHost));

    const themeSel = document.createElement('select');
    [['dark', 'Dark'], ['light', 'Light']].forEach(function (o) {
      const op = document.createElement('option');
      op.value = o[0]; op.textContent = o[1];
      if (SB.Theme.current() === o[0]) op.selected = true;
      themeSel.appendChild(op);
    });
    themeSel.onchange = function () { SB.Theme.set(themeSel.value); };
    panels.general.appendChild(field('Appearance', themeSel));

    /* ---- what this board is carrying ---- */
    panels.general.appendChild(originalsBlock());
    panels.general.appendChild(stockBlock());
    panels.general.appendChild(scoutBlock());

    /* ---------------- Card fields ---------------- */
    panels.fields.appendChild(SB.el('div', 'pp-note',
      'Extra text boxes under each card’s description, chosen per project. Anything filled ' +
      'in is handed to the prompt writer too, and each one is available in a model template ' +
      'as a placeholder.'));

    const fieldHost = SB.el('div');
    fieldHost.style.marginTop = '10px';
    panels.fields.appendChild(fieldHost);

    /* Edit a copy, like the model list does: Cancel has to leave the project
     * exactly as it was — renaming a field, switching one off, and above all
     * removing one (which takes its text off every card with it) used to land
     * the moment it was typed, whichever button was pressed afterwards. */
    const workingFields = SB.clone(SB.Fields.all(p));

    function drawFields() {
      fieldHost.innerHTML = '';
      workingFields.forEach(function (f) {
        const row = SB.el('div', 'field-row');

        const on = document.createElement('input');
        on.type = 'checkbox';
        on.checked = !!f.enabled;
        on.title = 'Show this box on every card';
        on.onchange = function () { f.enabled = on.checked; };
        row.appendChild(on);

        const name = document.createElement('input');
        name.type = 'text';
        name.value = f.label;
        name.className = 'field-name';
        name.oninput = function () {
          f.label = name.value;
          tag.textContent = '{{' + SB.Fields.placeholder(f) + '}}';
        };
        if (f.builtin) name.readOnly = true;
        row.appendChild(name);

        const tag = SB.el('code', 'field-tag', '{{' + SB.Fields.placeholder(f) + '}}');
        row.appendChild(tag);

        if (f.builtin) {
          row.appendChild(SB.el('span', 'vmeta', 'built in'));
        } else {
          const del = SB.el('button', 'mini danger', 'remove');
          del.onclick = function () {
            let used = 0;
            SB.Model.eachShot(p, function (sh) { if (SB.Fields.value(sh, f.id).trim()) used++; });
            if (used && !confirm('Remove “' + f.label + '”? Text in it on ' + used +
              ' card(s) is deleted with it.')) return;
            const at = workingFields.indexOf(f);
            if (at >= 0) workingFields.splice(at, 1);
            drawFields();
          };
          row.appendChild(del);
        }
        fieldHost.appendChild(row);
      });

      const add = SB.el('button', 'tb', '+ Add a field');
      add.onclick = function () {
        workingFields.push({ id: SB.uid('fld'), label: 'New field', enabled: true, builtin: false });
        drawFields();
      };
      fieldHost.appendChild(add);
    }
    drawFields();

    /* ---------------- Brand style ---------------- */
    const brand = SB.Brand.brandOf(p);
    const bOn = SB.el('label', 'pp-toggle');
    const bChk = document.createElement('input');
    bChk.type = 'checkbox';
    bChk.checked = brand.enabled;
    bOn.appendChild(bChk);
    bOn.appendChild(document.createTextNode(' Apply the house style to every prompt'));
    panels.brand.appendChild(bOn);

    panels.brand.appendChild(SB.el('div', 'pp-note',
      'Rides along with every prompt the app writes, on top of the per-model templates. ' +
      'The app adds the scene’s beat list underneath it automatically, so “same subject, same ' +
      'wardrobe, same location across the sequence” is something the writer can actually act on.'));

    const bText = document.createElement('textarea');
    bText.rows = 22;
    bText.value = (p.settings.brand && p.settings.brand.text) || SB.Brand.DEFAULT;
    bText.style.fontSize = '11.5px';
    const bField = field('House style', bText);
    bField.style.marginTop = '10px';
    panels.brand.appendChild(bField);

    const bActs = SB.el('div', 'pp-actions');
    const bReset = SB.el('button', 'tb', 'Restore the default style');
    bReset.onclick = function () { bText.value = SB.Brand.DEFAULT; };
    const bPreview = SB.el('button', 'tb', 'Preview what a shot sends');
    bPreview.onclick = function () {
      const f = SB.app.selectedShotId && SB.Model.findShot(p, SB.app.selectedShotId);
      const shot = f ? f.shot : (p.scenes[0] && p.scenes[0].shots[0]);
      if (!shot) { SB.toast('Add a shot first', true); return; }
      const saved = p.settings.brand.text;
      p.settings.brand.text = bText.value;      // preview what is on screen
      const body = SB.el('div');
      const pre = document.createElement('textarea');
      pre.rows = 24;
      pre.readOnly = true;
      pre.value = SB.Brand.systemFor(p, shot, 'both') + '\n\n' + SB.Brand.closingFor(p, shot, 'both');
      pre.style.fontSize = '11px';
      body.appendChild(pre);
      p.settings.brand.text = saved;
      SB.modal({
        title: 'System instruction for this shot', width: '760px', body: body,
        buttons: [{ label: 'Close', primary: true }]
      });
    };
    bActs.appendChild(bReset);
    bActs.appendChild(bPreview);
    panels.brand.appendChild(bActs);

    /* ---------------- Models & templates ---------------- */
    panels.models.appendChild(SB.el('div', 'pp-note',
      'One entry per target model. The templates tell Gemini how to write for that model — ' +
      'Midjourney-style parameters, natural language, whatever it needs.'));
    const fieldTags = SB.Fields.enabled(p).map(function (f) {
      return '{{' + SB.Fields.placeholder(f) + '}}';
    }).join(' ');
    const hint = SB.el('div', 'vmeta',
      'Placeholders: {{MODEL}} {{SHOT_TYPE}} {{SCENE}} {{SCENE_DESC}} {{SCRIPT}} {{DESCRIPTION}} {{CODE}}' +
      (fieldTags ? ' · your fields: ' + fieldTags + ' (or {{FIELDS}} for all of them)' : ''));
    hint.style.margin = '6px 0 10px';
    panels.models.appendChild(hint);

    const listHost = SB.el('div');
    panels.models.appendChild(listHost);

    const working = SB.clone(p.settings.models);
    /* which door the slug column is editing; follows the transport picker on
       the ImagineArt tab even though that tab is built later */
    let pendingDoor = (SB.Imagine && SB.Imagine.transport()) || 'oauth';

    function drawModels() {
      listHost.innerHTML = '';
      working.forEach(function (m, i) {
        const row = SB.el('div', 'model-row');
        const top = SB.el('div', 'top');
        const name = document.createElement('input');
        name.type = 'text'; name.value = m.name; name.placeholder = 'Model name';
        name.oninput = function () { m.name = name.value; };
        const kind = document.createElement('select');
        [['video', 'video'], ['image', 'image']].forEach(function (k) {
          const o = document.createElement('option');
          o.value = k[0]; o.textContent = k[1];
          if (m.kind === k[0]) o.selected = true;
          kind.appendChild(o);
        });
        kind.onchange = function () { m.kind = kind.value; };
        /* Which ImagineArt model this one is, so the prompt table can push a
           prompt at it. Free text with the known slugs offered: the catalog is
           ImagineArt's to change, and a board must not be stuck waiting for
           this app to hear about a new one. */
        /* One model, two names: the account's tools and the v2 REST API
           call the same thing differently, so the field edits whichever
           belongs to the door in use and shows the other underneath. */
        const door = pendingDoor;
        const slugField = door === 'key' ? 'restSlug' : 'imagineSlug';
        const slug = document.createElement('input');
        slug.type = 'text';
        slug.className = 'slug';
        slug.value = m[slugField] || '';
        slug.placeholder = door === 'key' ? 'v2 API model — none' : 'ImagineArt model — none';
        slug.title = 'The slug ImagineArt knows this model by. Blank means this model is ' +
          'never pushed; the prompt is still written and copied as usual.';
        const dlId = 'slugs-' + m.id;
        slug.setAttribute('list', dlId);
        const dl = document.createElement('datalist');
        dl.id = dlId;
        /* Only this model's kind: a video model should never be offered
           flux-dev. Each option carries the readable name, so the list can be
           read as well as matched. */
        ((SB.Imagine && SB.Imagine.catalogAll()) || []).forEach(function (mm) {
          if (mm.kind !== m.kind) return;
          const o = document.createElement('option');
          o.value = mm.slug;
          o.label = SB.Imagine.labelFor(mm.slug, mm.mode);
          dl.appendChild(o);
        });
        /* A slug ImagineArt no longer offers is found here, at the desk,
           rather than at the push — where it costs a refusal and a wait. */
        const slugNote = SB.el('div', 'pp-note warn');
        slugNote.style.display = 'none';
        const checkSlug = function () {
          const v = (m.imagineSlug || '').trim();
          const known = !v || !SB.Imagine || door === 'key' ||
            !!SB.Imagine.modelInfo(v);
          slug.classList.toggle('unknown', !known);
          slugNote.style.display = known ? 'none' : '';
          if (!known) {
            slugNote.textContent = 'No list here mentions “' + v + '”. That is weak ' +
              'evidence: the published lists run behind the platform, which carries whatever ' +
              'its third parties ship. It is sent as typed, and remembered as real the first ' +
              'time it produces something.';
          }
        };
        slug.oninput = function () { m[slugField] = slug.value.trim(); checkSlug(); };
        checkSlug();

        /* the other door's name, and what this entry last actually made */
        const alt = door === 'key' ? m.imagineSlug : m.restSlug;
        const bits = [];
        if (alt) bits.push((door === 'key' ? 'your account calls it ' : 'the v2 API calls it ') + alt);
        if (m.lastUsed && m.lastUsed.slug) {
          bits.push('last produced something on ' +
            new Date(m.lastUsed.at).toLocaleDateString() + ' as ' + m.lastUsed.slug);
        }
        const altNote = bits.length ? SB.el('div', 'pp-note dim', bits.join(' · ')) : null;
        const tpl = SB.el('button', 'mini', m.__open ? 'hide templates' : 'templates');
        tpl.onclick = function () { m.__open = !m.__open; drawModels(); };
        const rst = SB.el('button', 'mini', 'reset');
        rst.title = 'Restore the default templates for this model';
        rst.onclick = function () {
          const t = SB.Model.tplsFor(m.name);
          m.imageTemplate = t.image; m.videoTemplate = t.video;
          m.referenceTemplate = t.reference;
          m.__open = true; drawModels();
        };
        const del = SB.el('button', 'mini danger', 'remove');
        del.onclick = function () { working.splice(i, 1); drawModels(); };
        top.appendChild(name); top.appendChild(kind);
        top.appendChild(slug); top.appendChild(dl);
        top.appendChild(tpl); top.appendChild(rst); top.appendChild(del);
        row.appendChild(top);
        /* under the field, where the README says they are */
        if (altNote) row.appendChild(altNote);
        row.appendChild(slugNote);

        if (m.__open) {
          const ti = document.createElement('textarea');
          ti.rows = 5; ti.value = m.imageTemplate;
          ti.oninput = function () { m.imageTemplate = ti.value; };
          row.appendChild(field('first-frame (image) template', ti));

          const tv = document.createElement('textarea');
          tv.rows = 5; tv.value = m.videoTemplate;
          tv.oninput = function () { m.videoTemplate = tv.value; };
          row.appendChild(field('image→video template', tv));

          const tr = document.createElement('textarea');
          tr.rows = 3;
          /* Shown as stored, so a box left blank stays blank instead of the
             default reappearing and looking like the clearing never took. */
          tr.value = typeof m.referenceTemplate === 'string'
            ? m.referenceTemplate : SB.Personas.DEFAULT_REF_TEMPLATE;
          tr.placeholder = 'blank — no reference wording is sent for this model';
          tr.oninput = function () { m.referenceTemplate = tr.value; };
          const trF = field('reference-image wording — how THIS model expects to be told about ' +
            'reference images ({{N}} = image number, {{NAME}} = names)', tr);
          row.appendChild(trF);
          const trHint = SB.el('div', 'pp-note',
            'Only used on shots that have cast. Leave blank for a model that takes no references.');
          row.appendChild(trHint);
        }
        listHost.appendChild(row);
      });
      const add = SB.el('button', 'tb', '+ Add model');
      add.onclick = function () {
        working.push({
          id: SB.uid('m'), name: 'New model', kind: 'video', imagineSlug: '',
          imageTemplate: SB.Model.IMG_TPL, videoTemplate: SB.Model.VID_TPL, __open: true
        });
        drawModels();
      };
      listHost.appendChild(add);
    }
    drawModels();

    /* ---------------- ImagineArt ----------------
     *
     * Two doors, and they bill differently, so the user picks rather than the
     * app guessing. Signing in spends the credits the imagine.art account
     * already has and stores nothing but a token; an API key is a second bill
     * but needs no address to come back to — which is the only way in when the
     * app is opened straight off the disk.
     */
    const IM = SB.Imagine;
    let chosenImagine = IM ? IM.transport() : 'oauth';

    function imLink(href, text) {
      const a = document.createElement('a');
      a.href = href; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = text;
      return a;
    }

    panels.imagine.appendChild(SB.el('div', 'pp-note',
      'Where a finished prompt goes when you press 🖼️ Frame or 📽️ Video in the Create panel. One press is ' +
      'one generation — a still lands on the card like any other frame, a clip is kept in ' +
      'the board beside it.'));

    const imPick = SB.el('div', 'prov-pick');
    const imBtns = {};
    const imBlocks = { oauth: SB.el('div', 'prov-block'), key: SB.el('div', 'prov-block') };

    function showImagine(id) {
      const was = chosenImagine;
      chosenImagine = id === 'key' ? 'key' : 'oauth';
      /* The slug field edits the name for the door in use, and it is drawn
         once — so switching here used to leave the Models tab editing the
         other door's field under this door's label, and Save then wrote the
         typed name into the wrong one. */
      if (was !== chosenImagine && typeof drawModels === 'function') {
        pendingDoor = chosenImagine;
        drawModels();
      }
      Object.keys(imBtns).forEach(function (k) {
        imBtns[k].classList.toggle('on', k === chosenImagine);
      });
      Object.keys(imBlocks).forEach(function (k) {
        imBlocks[k].classList.toggle('hidden', k !== chosenImagine);
      });
    }

    [['oauth', 'Sign in with ImagineArt'], ['key', 'API key']].forEach(function (t) {
      const b = SB.el('button', 'tb toggle', t[1]);
      b.onclick = function () { showImagine(t[0]); };
      imBtns[t[0]] = b;
      imPick.appendChild(b);
    });
    panels.imagine.appendChild(imPick);
    panels.imagine.appendChild(imBlocks.oauth);
    panels.imagine.appendChild(imBlocks.key);

    /* ---- signed in ---- */

    const imStatus = SB.el('div', 'pp-status');
    imBlocks.oauth.appendChild(imStatus);

    const imActs = SB.el('div', 'pp-actions');
    const imIn = SB.el('button', 'tb', 'Sign in');
    const imOut = SB.el('button', 'tb', 'Sign out');
    const imCheck = SB.el('button', 'tb', 'Check account');
    const imWhat = SB.el('button', 'tb', 'What my account can do');
    imActs.appendChild(imIn); imActs.appendChild(imCheck);
    imActs.appendChild(imWhat); imActs.appendChild(imOut);
    imBlocks.oauth.appendChild(imActs);

    const imNote = SB.el('div', 'pp-note', '');
    imBlocks.oauth.appendChild(imNote);

    const imTools = SB.el('div', 'pp-note dim', '');
    imBlocks.oauth.appendChild(imTools);

    /* Every generation is billed to an organization, and the server keeps no
       memory of which — the id rides on each call. So it is chosen once here
       rather than asked for at the moment somebody presses a button. */
    const imOrg = SB.el('div', 'pp-note', '');
    const imOrgRow = SB.el('div', 'pp-actions');
    const imOrgPick = document.createElement('select');
    imOrgPick.style.display = 'none';
    const imOrgBtn = SB.el('button', 'tb', 'Choose organization');
    imOrgRow.appendChild(imOrgPick);
    imOrgRow.appendChild(imOrgBtn);
    imBlocks.oauth.appendChild(imOrg);
    imBlocks.oauth.appendChild(imOrgRow);

    function drawOrg() {
      if (!IM) return;
      const o = IM.org();
      imOrg.textContent = o
        ? 'Billing to ' + (o.name || o.id) + '.'
        : 'No organization chosen yet — every generation is attributed to one, so nothing can ' +
          'be made until this is set.';
      imOrg.classList.toggle('warn', !o && IM.isSignedIn());
      imOrgBtn.textContent = o ? 'Change organization' : 'Choose organization';
      imOrgBtn.disabled = !IM.isSignedIn();
    }

    imOrgBtn.onclick = function () {
      imOrgBtn.disabled = true;
      imOrgBtn.textContent = 'asking…';
      IM.listOrgs().then(function (list) {
        if (!list.length) throw new Error('ImagineArt listed no organizations for this account.');
        if (list.length === 1) {
          IM.setOrg(list[0]);
          SB.toast('Billing to ' + (list[0].name || list[0].id));
          return;
        }
        imOrgPick.innerHTML = '';
        list.forEach(function (o) {
          const el = document.createElement('option');
          el.value = o.id;
          el.textContent = o.name || o.id;
          imOrgPick.appendChild(el);
        });
        imOrgPick.style.display = '';
        imOrgPick.onchange = function () {
          const hit = list.filter(function (o) { return o.id === imOrgPick.value; })[0];
          if (hit) { IM.setOrg(hit); drawOrg(); SB.toast('Billing to ' + (hit.name || hit.id)); }
        };
        const cur = IM.org();
        if (cur) imOrgPick.value = cur.id;
      }).catch(function (e) {
        SB.toast(e.message || String(e), true);
      }).then(function () {
        imOrgBtn.disabled = false;
        drawOrg();
      });
    };

    /* Which model list the slug field is offering, and how old it is. Without
       this the field shows a number and no way to tell whose number it is. */
    const imModels = SB.el('div', 'pp-note', '');
    const imModelsRow = SB.el('div', 'pp-actions');
    const imRefresh = SB.el('button', 'tb', 'Refresh models');
    imModelsRow.appendChild(imRefresh);
    panels.imagine.appendChild(imModels);
    panels.imagine.appendChild(imModelsRow);

    function ago(ms) {
      if (ms == null) return '';
      const m = Math.round(ms / 60000);
      if (m < 1) return 'just now';
      if (m < 60) return m + ' minute' + (m === 1 ? '' : 's') + ' ago';
      const h = Math.round(m / 60);
      if (h < 36) return h + ' hour' + (h === 1 ? '' : 's') + ' ago';
      return Math.round(h / 24) + ' days ago';
    }

    function drawCatalogLine() {
      if (!IM) return;
      const all = IM.catalogAll();
      const img = all.filter(function (x) { return x.kind === 'image'; }).length;
      const vid = all.length - img;
      const src = IM.catalogSource();
      const counts = all.length + ' models — ' + img + ' image · ' + vid + ' video. ';
      if (src === 'account') {
        imModels.textContent = counts + 'From your account, checked ' + ago(IM.catalogAge()) + '.';
        imModels.classList.remove('warn');
      } else if (src === 'shipped') {
        imModels.textContent = counts + 'This is the older v2 REST API\u2019s list, read off ' +
          'ImagineArt\u2019s published listing on ' +
          ((SB.ImagineModels && SB.ImagineModels.fetchedAt) || 'an unknown date') +
          ' — not the same catalog as the Workflows canvas on the website, and not ' +
          'necessarily what your account\u2019s own tools accept. ' +
          (IM.isSignedIn()
            ? 'Your account published no model list of its own; “What my account can do” ' +
              'shows what it did publish.'
            : 'Sign in and this becomes your account\u2019s own.');
        imModels.classList.toggle('warn', IM.isSignedIn());
      } else {
        imModels.textContent = counts + 'A last-resort handful — the generated list did not load.';
        imModels.classList.add('warn');
      }
      /* With a fallback in play, "where did that come from" stops being
         obvious — so the last answer is on screen. */
      const d = IM.door();
      if (d) {
        imModels.appendChild(document.createTextNode(' Last generation went through ' +
          (d === 'mcp' ? 'your account\u2019s tools.' : 'the v2 REST API.')));
      }
      const canRefresh = IM.isSignedIn() && IM.transport() !== 'key';
      imRefresh.disabled = !canRefresh;
      imRefresh.title = canRefresh
        ? 'Ask the account what it offers now. Models come and go.'
        : (IM.transport() === 'key'
          ? 'The API key uses the built-in v2 list; sign in to read your account\u2019s own.'
          : 'Sign in to read your account\u2019s own list.');
    }

    imRefresh.onclick = function () {
      imRefresh.disabled = true;
      imRefresh.textContent = 'asking…';
      IM.refreshCatalog().then(function (r) {
        const bits = [];
        if (r.added.length) bits.push(r.added.length + ' new');
        if (r.gone.length) bits.push(r.gone.length + ' gone: ' + r.gone.slice(0, 3).join(', '));
        SB.toast(r.list.length + ' models' + (bits.length ? ' — ' + bits.join(', ') : ''));
      }).catch(function (e) {
        SB.toast(e.message || String(e), !e.soft);
      }).then(function () {
        imRefresh.textContent = 'Refresh models';
        drawCatalogLine();
      });
    };

    imBlocks.oauth.appendChild(SB.el('div', 'pp-note',
      'The sign-in is ImagineArt’s own OAuth: a window opens, you approve, it closes. ' +
      'Nothing but the token is kept, and it is kept in this browser — never in the ' +
      '.storyboard file.'));
    imBlocks.oauth.appendChild(SB.el('div', 'pp-note',
      'Signed in, a push goes through your account’s own tools first. The older v2 REST API ' +
      'is the fallback — it is the one that definitely takes an uploaded frame — and the ' +
      'line below says which one carried the last one.'));

    function imDraw() {
      if (!IM) { imStatus.textContent = 'ImagineArt support is not loaded.'; return; }
      const why = IM.signInBlocked();
      const acct = IM.account();
      const inOk = IM.isSignedIn();
      imIn.style.display = inOk ? 'none' : '';
      imOut.style.display = inOk ? '' : 'none';
      imCheck.style.display = inOk ? '' : 'none';
      imIn.disabled = !!why;
      if (inOk) {
        const who = (acct && acct.email) || 'signed in';
        const cr = acct && typeof acct.credits === 'number'
          ? ' · ' + acct.credits + ' credits' : '';
        imStatus.textContent = who + cr;
        imStatus.classList.remove('err');
      } else {
        imStatus.textContent = why ? 'Cannot sign in here' : 'Not signed in';
        imStatus.classList.toggle('err', !!why);
      }
      imNote.textContent = why || '';
      imNote.classList.toggle('err', !!why);
      drawCatalogLine();
      drawOrg();
      const tools = IM.tools();
      if (inOk && tools.length) {
        imTools.textContent = tools.length + ' tools offered: ' +
          tools.slice(0, 8).map(function (t) { return t.name; }).join(', ') +
          (tools.length > 8 ? ', …' : '');
      } else {
        imTools.textContent = '';
      }
    }

    imIn.onclick = function () {
      imIn.disabled = true;
      imStatus.textContent = 'waiting for the sign-in window…';
      IM.signIn().then(function () {
        return IM.toolList(true).catch(function () { return null; });
      }).then(function () {
        return IM.balance().catch(function () { return null; });
      }).then(function () {
        imIn.disabled = false;
        imDraw();
        SB.toast('Signed in to ImagineArt');
      }).catch(function (e) {
        imIn.disabled = false;
        imDraw();
        imNote.textContent = e.message;
        imNote.classList.add('err');
      });
    };

    imOut.onclick = function () {
      IM.signOut();
      imDraw();
    };

    /* This had no handler at all: the only control that re-reads the email
       and the credit balance after a reload did nothing when pressed. */
    imCheck.onclick = function () {
      imCheck.disabled = true;
      imCheck.textContent = 'asking…';
      IM.whoAmI().catch(function () { return null; })
        .then(function () { return IM.ensureTools().catch(function () { return null; }); })
        .then(function () { return IM.balance().catch(function () { return null; }); })
        .then(function () {
          imCheck.disabled = false;
          imCheck.textContent = 'Check account';
          imDraw();
          drawCatalogLine();
        });
    };

    /* The one question that cannot be answered from outside an account: what
       its tools are, what they take, and whether a model can be named at all.
       Printed verbatim rather than summarised — a guess about somebody
       else's schema is what got the model list wrong in the first place. */
    imWhat.onclick = function () {
      imWhat.disabled = true;
      imWhat.textContent = 'asking…';
      const box = SB.el('div', 'caps');
      /* The button stays out of action until this one is closed: pressing it
         again used to stack a second report on top of the first. */
      const m = SB.modal({
        title: 'What this account exposes', width: '680px', body: box,
        buttons: [{ label: 'Close', primary: true }],
        onClose: function () {
          imWhat.disabled = false;
          imWhat.textContent = 'What my account can do';
        }
      });
      box.appendChild(SB.el('div', 'pp-note', 'asking ImagineArt…'));

      /* The report comes first and always: when this does not work, the
         reason is the thing you came here for, and it used to be a toast
         that said "Not signed in" and then vanished. */
      IM.report().then(function (steps) {
        box.innerHTML = '';
        const list = SB.el('div', 'caps-steps');
        steps.forEach(function (st) {
          const row = SB.el('div', 'caps-step' + (st.ok ? '' : ' bad'));
          row.appendChild(SB.el('span', 'mark', st.ok ? '✓' : '✕'));
          row.appendChild(SB.el('span', 'k', st.name));
          row.appendChild(SB.el('span', 'v', st.detail));
          list.appendChild(row);
        });
        box.appendChild(list);
        const stopped = steps.filter(function (s2) { return !s2.ok; })[0];
        if (stopped) {
          box.appendChild(SB.el('div', 'pp-note warn',
            'It got as far as “' + stopped.name + '”. ' +
            (stopped.name === 'Signed in'
              ? 'Press Sign in on this tab first — everything below needs an account.'
              : 'That is the step to fix; the message beside it is ImagineArt’s own.')));
          return null;
        }
        return IM.capabilities();
      }).then(function (tools) {
        if (!tools) return;
        if (!tools.length) {
          box.appendChild(SB.el('div', 'pp-note warn',
            'Your account exposes no tools at all through MCP.'));
          return;
        }
        const named = tools.filter(function (t) {
          return t.params.some(function (pr) { return pr.isModel; });
        });
        box.appendChild(SB.el('div', 'pp-note',
          tools.length + ' tool' + (tools.length === 1 ? '' : 's') + '. ' +
          (named.length
            ? named.length + (named.length === 1 ? ' of them lets' : ' of them let') +
              ' a model be named, so the slug column in Models & ' +
              'templates applies here and the list below is what your account accepts.'
            : 'None of them takes a model, so ImagineArt chooses for itself on this ' +
              'transport and the slug column only applies to the API-key one.')));
        tools.forEach(function (t) {
          const card = SB.el('div', 'cap');
          card.appendChild(SB.el('div', 'cap-name', t.name +
            (t.takesImage ? '  · takes an image' : '')));
          if (t.description) card.appendChild(SB.el('div', 'cap-desc', t.description));
          t.params.forEach(function (pr) {
            const row = SB.el('div', 'cap-param' + (pr.isModel ? ' model' : ''));
            row.appendChild(SB.el('span', 'k', pr.name));
            row.appendChild(SB.el('span', 'ty', pr.type + (pr.required ? ' · required' : '')));
            if (pr.enum) {
              row.appendChild(SB.el('span', 'en',
                pr.enum.length + ': ' + pr.enum.slice(0, 8).join(', ') +
                (pr.enum.length > 8 ? ', …' : '')));
            }
            card.appendChild(row);
          });
          box.appendChild(card);
        });
        /* What is on screen above is this app's digest of the tool list —
           the parameters it knows how to model. Anything ImagineArt sends
           that it does not model yet is dropped on the way through, and that
           is exactly the part worth reading when something new appears. So
           what leaves here is the untouched payload. */
        const acts = SB.el('div', 'pp-actions');
        const rawNote = SB.el('div', 'pp-note',
          'The cards above are this app\u2019s reading of the list. The buttons below hand ' +
          'over what ImagineArt actually sent \u2014 every tool, every word of every ' +
          'description, and what the server said about itself at the handshake. That is ' +
          'the thing to send on when a model stops working or a new one appears. No ' +
          'credential is in it: the token travels in a header, never in a payload.');
        box.appendChild(rawNote);

        const withRaw = function (then) {
          return IM.rawTools().then(then, function (e) {
            SB.toast(e.message || String(e), true);
          });
        };

        const copy = SB.el('button', 'tb', 'Copy the raw tool list');
        copy.onclick = function () {
          withRaw(function (dump) {
            const text = JSON.stringify(dump, null, 2);
            return navigator.clipboard.writeText(text).then(function () {
              SB.toast('Copied ' + dump.toolCount + ' tool' +
                (dump.toolCount === 1 ? '' : 's') + ' \u2014 ' +
                Math.round(text.length / 1024) + ' KB');
            }, function () {
              /* a long payload and a browser that will not take it is the
                 common case for this button, so it has somewhere else to go */
              SB.toast('Could not reach the clipboard \u2014 use Save instead', true);
            });
          });
        };
        acts.appendChild(copy);

        const save = SB.el('button', 'tb', 'Save it as a file');
        save.onclick = function () {
          withRaw(function (dump) {
            const text = JSON.stringify(dump, null, 2);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
            a.download = 'imagine-tools-' + dump.captured.slice(0, 10) + '.json';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
            SB.toast('Saved ' + a.download);
          });
        };
        acts.appendChild(save);
        box.appendChild(acts);
      }).catch(function (e) {
        box.appendChild(SB.el('div', 'pp-note warn', e.message || String(e)));
      }).then(function () {
        /* The label said ready while the button was still disabled until the
           modal closed, so it read as a press that does nothing. Its onClose
           restores both together. */
        if (!imWhat.disabled) imWhat.textContent = 'What my account can do';
      });
    };

    /* ---- key ---- */

    const imKey = document.createElement('input');
    imKey.type = 'password';
    imKey.value = IM ? IM.apiKey() : '';
    imKey.placeholder = 'vk-…';
    imBlocks.key.appendChild(field('ImagineArt API key', imKey));
    const imKeyHow = SB.el('div', 'pp-note');
    imKeyHow.appendChild(document.createTextNode('Made at '));
    imKeyHow.appendChild(imLink('https://platform.imagine.art/', 'platform.imagine.art ↗'));
    imKeyHow.appendChild(document.createTextNode(
      '. This is a separate, metered API balance — it is not the credits on the ' +
      'imagine.art plan. Stored in this browser only.'));
    imBlocks.key.appendChild(imKeyHow);

    /* ---- shared ---- */

    const imAspect = document.createElement('select');
    ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2'].forEach(function (r) {
      const o = document.createElement('option');
      o.value = r; o.textContent = r;
      if ((p.settings.imagineAspect || '16:9') === r) o.selected = true;
      imAspect.appendChild(o);
    });
    const imRes = document.createElement('select');
    [['best', 'The best each model offers'],
     ['1080p', '1080p where it is offered'],
     ['default', 'Whatever the model falls back to']].forEach(function (o) {
      const el = document.createElement('option');
      el.value = o[0]; el.textContent = o[1];
      if ((p.settings.imagineResolution || 'best') === o[0]) el.selected = true;
      imRes.appendChild(el);
    });
    /* How long a clip runs when a card does not say. Not a per-model list
       here — the board does not know which model a given card will use — so
       it is a plain number, clamped to that model's own list at push time
       and shown struck through on any card that cannot honour it. */
    const imDur = document.createElement('select');
    [['', 'Whatever each model does on its own'], ['3', '3 seconds'], ['4', '4 seconds'],
     ['5', '5 seconds'], ['6', '6 seconds'], ['8', '8 seconds'], ['10', '10 seconds'],
     ['12', '12 seconds'], ['15', '15 seconds']].forEach(function (o) {
      const el = document.createElement('option');
      el.value = o[0]; el.textContent = o[1];
      if ((p.settings.imagineDuration || '') === o[0]) el.selected = true;
      imDur.appendChild(el);
    });

    const imQual = document.createElement('select');
    [['', 'Follow the resolution setting'], ['low', 'low'], ['medium', 'medium'],
     ['high', 'high'], ['xhigh', 'xhigh'], ['max', 'max']].forEach(function (o) {
      const el = document.createElement('option');
      el.value = o[0]; el.textContent = o[1];
      if ((p.settings.imagineQuality || '') === o[0]) el.selected = true;
      imQual.appendChild(el);
    });

    const imResF = field('Resolution asked for', imRes);
    imResF.style.marginTop = '14px';
    panels.imagine.appendChild(imResF);
    panels.imagine.appendChild(SB.el('div', 'pp-note',
      'Sending nothing is not the same as sending “normal”: every model falls back to the ' +
      'FIRST resolution on its own list, which is its floor. Seedance makes 480p that way, ' +
      'Veo 720p, the stills 1K, and GPT Image at low quality. Asked for the best it has, ' +
      'LTX gives 2160p.'));

    panels.imagine.appendChild(field('Clip length', imDur));
    panels.imagine.appendChild(SB.el('div', 'pp-note',
      'Every clip this app made before this setting existed ran at the model\u2019s own ' +
      'default \u2014 six seconds on LTX, four on most of the rest \u2014 because no length ' +
      'was ever sent. Each model takes its own set: a length it does not offer is quietly ' +
      'swapped for its shortest, so a card whose model cannot do this one says so and shows ' +
      'what it will actually send. Any card can ask for its own.'));

    panels.imagine.appendChild(field('Quality asked for', imQual));
    panels.imagine.appendChild(SB.el('div', 'pp-note',
      'Separate from resolution, because they are separate questions \u2014 the best work ' +
      'the model can do at a small size is a sensible thing to ask for. Only the GPT Image ' +
      'models take it; the 2.5 ones go up to xhigh and max.'));

    const imShare = document.createElement('input');
    imShare.type = 'checkbox';
    imShare.checked = p.settings.imagineShareOrg !== false;
    const imShareL = SB.el('label', 'pp-toggle');
    imShareL.appendChild(imShare);
    imShareL.appendChild(document.createTextNode(
      ' Carry the organization in the file, so the team inherits it'));
    imShareL.style.marginTop = '12px';
    panels.imagine.appendChild(imShareL);
    panels.imagine.appendChild(SB.el('div', 'pp-note',
      'Saving writes what this board was set up with — the models each entry means, the ' +
      'catalog your account offers, and what generations actually cost — into the ' +
      '.storyboard, so handing the file over hands over the setup. The token and the API ' +
      'key never go in: a board gets emailed.'));

    const imAspF = field('Aspect ratio asked for', imAspect);
    imAspF.style.marginTop = '14px';
    panels.imagine.appendChild(imAspF);
    panels.imagine.appendChild(SB.el('div', 'pp-note',
      'Saved with the project — it is how this board is shot, not a fact about this browser.'));
    panels.imagine.appendChild(SB.el('div', 'pp-note',
      'Which ImagineArt model each of your models means is set per model, in ' +
      'Models & templates. A model with none is never pushed.'));

    showImagine(chosenImagine);
    imDraw();
    /* A day old is old enough: models come and go, and the only moment this
       matters is the moment somebody opens the page where slugs are chosen.
       Never blocking — the cached list is already on screen. */
    const DAY = 24 * 60 * 60 * 1000;
    if (IM && IM.isSignedIn() && (IM.catalogAge() == null || IM.catalogAge() > DAY)) {
      IM.refreshCatalog().then(function () { drawCatalogLine(); }).catch(function () { });
    }

    let gettyKeyEl = null;
    let gettyKeepEl = null;

    /* ---------------- Getty ----------------
     *
     * One field, because that is genuinely all it takes: Getty's API answers a
     * browser directly (its hosts send Access-Control-Allow-Origin: *), and a
     * search needs the key and nothing else. No sign-in, no token, no proxy.
     *
     * What is NOT here is just as deliberate. There is no licensing in this
     * app and no button that spends money: the Premiere panel owns that,
     * because it owns the ledger that stops an asset being bought twice.
     */
    {
      const g = panels.getty;
      g.appendChild(SB.el('div', 'pp-note',
        'Search Getty footage from the Getty drawer and drag a clip onto a card. What lands ' +
        'is the watermarked comp: its first frame becomes the card’s picture, and the clip ' +
        'itself goes in the file so the board can be watched. This app never licenses or ' +
        'downloads a final asset — that happens in the edit, against the Premiere panel’s ' +
        'ledger.'));

      const gk = document.createElement('input');
      gk.type = 'password';
      gk.value = SB.Getty ? SB.Getty.key() : '';
      gk.placeholder = 'your Getty API key';
      g.appendChild(field('Getty Images API key', gk));
      g.appendChild(SB.el('div', 'pp-note',
        'Stored in this browser only — never written into the .storyboard file, so a board ' +
        'carrying comps can still be shared. Keys come from developer.gettyimages.com; the ' +
        'account also has to allow this app’s searches.'));

      const checkRow = SB.el('div', 'pp-actions');
      const check = SB.el('button', 'tb', 'Check this key');
      const checkNote = SB.el('div', 'pp-note', '');
      check.onclick = function () {
        if (!SB.Getty) return;
        SB.Getty.setKey(gk.value.trim());
        check.disabled = true;
        checkNote.classList.remove('err');
        checkNote.textContent = 'asking Getty…';
        /* The RAW reply, described. A check that only says "working" is no use
           against the failure this feature actually had: a valid key, a
           successful request, and a client reading the wrong field out of the
           reply. One line of what Getty sent beats an evening of guessing. */
        SB.Getty.searchVideosRaw('creative', { phrase: 'man at computer' }, 1, 1).then(function (raw) {
          check.disabled = false;
          const list = (raw && (raw.videos || raw.images || raw.result)) || [];
          const got = Array.isArray(list) ? list.length : 0;
          checkNote.textContent = (got
            ? 'Working — Getty answered with footage for “man at computer”. '
            : 'The key works, but no footage came back. ') +
            '[' + SB.Getty.describeRaw(raw) + ']';
          checkNote.classList.toggle('err', !got);
        }).catch(function (e) {
          check.disabled = false;
          checkNote.textContent = e.message || String(e);
          checkNote.classList.add('err');
        });
      };
      checkRow.appendChild(check);
      g.appendChild(checkRow);
      g.appendChild(checkNote);

      /* The one switch: a comp clip is a few MB and a board of thirty is a
         file you cannot email. On by default, because a board you can watch is
         the point; off keeps the first frame, which is still the comp. */
      const keep = document.createElement('input');
      keep.type = 'checkbox';
      keep.checked = !(SB.Getty && SB.Getty.keepCompOff && SB.Getty.keepCompOff());
      const keepLbl = SB.el('label', 'pp-check');
      keepLbl.appendChild(keep);
      keepLbl.appendChild(SB.el('span', null,
        ' Keep the comp clip in the file (off: the first frame only)'));
      g.appendChild(keepLbl);
      g.appendChild(SB.el('div', 'pp-note',
        'A comp preview runs a few megabytes. Settings → General counts what the board ' +
        'weighs, and a card keeps its first frame either way.'));
      gettyKeepEl = keep;

      g.appendChild(SB.el('div', 'pp-label', 'What a comp is'));
      g.appendChild(SB.el('div', 'pp-note',
        'Getty licenses a comp for test and layout use for ' + SB.Model.COMP_DAYS + ' days, ' +
        'and never in final or public material — so a comp on this board is a stand-in for a ' +
        'shot and never the shot itself. Its watermark is never cropped or painted over, and ' +
        'it is never handed to a model: a card holding one is kept out of every model feed, ' +
        'and the Create panel says so on the button. The asset ids leave in the export, and ' +
        'the edit licenses the ones that survived the cut. Cards holding comps are listed on ' +
        'the General tab with the age of each one.'));

      gettyKeyEl = gk;
    }

    /* ---------------- API ----------------
     * Two backends, picked at the top: Google's Gemini, or any local
     * OpenAI-compatible server (oobabooga's text-generation-webui, LM Studio,
     * llama.cpp, KoboldCpp). Each keeps its own settings, so switching back
     * and forth costs nothing — the one you left is exactly as you left it.
     *
     * The Gemini key field on its own only helps someone who already has a
     * key. The path from "no Google account set up" to a working key is five
     * steps, and step 2 is also what clears the blocked-API dialog on this
     * network, so it is spelled out here rather than left to be asked about.
     */
    let chosenProvider = SB.Providers.normalize(p.settings.aiProvider);

    const provRow = SB.el('div', 'prov-pick');
    const provBtns = {};
    const provBlocks = {};

    function showProvider(id) {
      chosenProvider = SB.Providers.normalize(id);
      Object.keys(provBtns).forEach(function (k) {
        provBtns[k].classList.toggle('on', k === chosenProvider);
      });
      Object.keys(provBlocks).forEach(function (k) {
        provBlocks[k].classList.toggle('hidden', k !== chosenProvider);
      });
    }

    SB.Providers.list().forEach(function (prov) {
      const b = SB.el('button', 'tb toggle', prov.label);
      b.onclick = function () { showProvider(prov.id); };
      provBtns[prov.id] = b;
      provRow.appendChild(b);
      /* Named, so the two providers' panels are told apart from the outside —
         both hold a model picker of the same shape. */
      provBlocks[prov.id] = SB.el('div', 'prov-block');
      provBlocks[prov.id].dataset.prov = prov.id;
    });
    panels.api.appendChild(SB.el('div', 'pp-label', 'Who writes the prompts'));
    panels.api.appendChild(provRow);
    panels.api.appendChild(SB.el('div', 'pp-note',
      'The choice is saved with the project. Each one keeps its own settings and ' +
      'credentials in this browser, so switching back is lossless.'));
    SB.Providers.list().forEach(function (prov) {
      panels.api.appendChild(provBlocks[prov.id]);
    });

    const gemPanel = provBlocks.gemini;
    const oobaPanel = provBlocks.ooba;

    const how = SB.el('div', 'setup');
    how.appendChild(SB.el('div', 't', 'Getting a key'));
    const steps = document.createElement('ol');
    steps.className = 'setup-steps';

    function step(parts) {
      const li = document.createElement('li');
      parts.forEach(function (x) {
        li.appendChild(typeof x === 'string' ? document.createTextNode(x) : x);
      });
      steps.appendChild(li);
      return li;
    }
    function mono(text) { return SB.el('code', 'setup-mono', text); }
    function ext(href, text) {
      const a = document.createElement('a');
      a.href = href; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = text;
      return a;
    }

    step(['Open ', ext(SB.AISTUDIO_URL, 'aistudio.google.com ↗'),
      ' and sign in with the Google account this board should bill to.']);
    const s2 = step(['Accept the terms when prompted. ']);
    s2.appendChild(SB.el('span', 'dim',
      'This is also the step that clears the “API is being blocked” dialog on the Pega ' +
      'network — it only has to be done once in this browser.'));
    step([mono('Get API key'), ' → ', mono('Create API key'),
      '. Pick an existing Google Cloud project or let it make one. ']);
    steps.lastChild.appendChild(SB.el('span', 'dim',
      'The free-tier daily allowance is counted per project, so a project of your own keeps ' +
      'your quota separate from anyone else’s.'));
    step(['Copy the ', mono('AIza…'), ' string and paste it into the field below.']);
    step(['Press ', mono('Refresh list from my key'),
      ' — if it comes back with a model count, everything downstream works.']);

    how.appendChild(steps);
    gemPanel.appendChild(how);

    const key = document.createElement('input');
    key.type = 'password';
    key.value = SB.Store.getApiKey();
    key.placeholder = 'AIza…';
    gemPanel.appendChild(field('Google (Gemini) API key', key));
    gemPanel.appendChild(SB.el('div', 'pp-note',
      'Stored in this browser only — never written into the .storyboard file, so a board can be shared without leaking the key.'));
    gemPanel.appendChild(SB.el('div', 'pp-note',
      'The free tier is counted per Google Cloud project per day. What this browser has spent ' +
      'today is shown as “Free calls” in the Create panel.'));

    let chosenModel = p.settings.geminiModel || SB.GeminiModels.DEFAULT;
    const pick = SB.GeminiModels.picker(chosenModel, function (id) { chosenModel = id; });
    const gmField = field('Gemini model used to write prompts', pick.el);
    gmField.style.marginTop = '14px';
    gemPanel.appendChild(gmField);

    const refreshRow = SB.el('div', 'pp-actions');
    const refresh = SB.el('button', 'tb', 'Refresh list from my key');
    const refreshNote = SB.el('span', 'pp-note', '');
    refresh.onclick = function () {
      SB.Store.setApiKey(key.value.trim());   // use whatever is typed right now
      refresh.disabled = true;
      refreshNote.textContent = 'asking Google…';
      refreshNote.classList.remove('err');
      SB.GeminiModels.fetchAvailable().then(function (models) {
        pick.rebuild(chosenModel);
        refresh.disabled = false;
        refreshNote.textContent = models.length + ' models this key can reach.';
      }).catch(function (e) {
        refresh.disabled = false;
        if (SB.apiBlocked(e, function () { refresh.onclick(); })) {
          refreshNote.textContent = 'blocked — see the dialog';
          refreshNote.classList.add('err');
          return;
        }
        refreshNote.textContent = e.message || String(e);
        refreshNote.classList.add('err');
      });
    };
    const useCurated = SB.el('button', 'tb', 'Back to curated list');
    useCurated.onclick = function () {
      SB.GeminiModels.clearCache();
      pick.rebuild(chosenModel);
      refreshNote.textContent = 'showing the built-in list.';
      refreshNote.classList.remove('err');
    };
    refreshRow.appendChild(refresh);
    refreshRow.appendChild(useCurated);
    gemPanel.appendChild(refreshRow);
    gemPanel.appendChild(refreshNote);
    gemPanel.appendChild(SB.el('div', 'pp-note',
      'Google retires model ids on its own schedule. If a prompt run comes back 404, ' +
      'refresh this list — it asks your key what it can actually reach today.'));


    /* ---- local / OpenAI-compatible server ---- */
    const oobaSaved = SB.Store.getOoba();

    oobaPanel.appendChild(SB.el('div', 'pp-note',
      'Any server speaking the OpenAI chat API: oobabooga’s text-generation-webui started ' +
      'with --api, LM Studio, llama.cpp’s server, KoboldCpp. Nothing leaves your machine, ' +
      'there is no quota, and no key is needed unless you launched the server with one.'));

    const oUrl = document.createElement('input');
    oUrl.type = 'text';
    oUrl.value = oobaSaved.url || '';
    oUrl.placeholder = SB.Providers.DEFAULT_OOBA_URL;
    oobaPanel.appendChild(field('Server address', oUrl));
    oobaPanel.appendChild(SB.el('div', 'pp-note',
      'Just the host and port — /v1/chat/completions is added for you. ' +
      'Blank means ' + SB.Providers.DEFAULT_OOBA_URL + '.'));

    /* Same shape as the Gemini picker: a list when the server has told us
     * what it has, and a free-text box for when it hasn't. */
    let oobaModel = oobaSaved.model || '';
    const oSel = document.createElement('select');
    const oCustom = document.createElement('input');
    oCustom.type = 'text';
    oCustom.className = 'gm-custom';
    oCustom.placeholder = 'model name as the server reports it';
    const oWrap = SB.el('div', 'gm-picker');
    oWrap.appendChild(oSel);
    oWrap.appendChild(oCustom);

    function buildOoba(list) {
      oSel.innerHTML = '';
      const none = document.createElement('option');
      none.value = '';
      none.textContent = 'whatever is loaded (send no model name)';
      oSel.appendChild(none);
      let matched = !oobaModel;
      (list || []).forEach(function (m) {
        const o = document.createElement('option');
        o.value = m.id; o.textContent = m.label || m.id;
        if (m.id === oobaModel) { o.selected = true; matched = true; }
        oSel.appendChild(o);
      });
      if (oobaModel && !matched) {
        const o = document.createElement('option');
        o.value = oobaModel; o.textContent = oobaModel + ' — (not listed)';
        o.selected = true;
        oSel.insertBefore(o, oSel.firstChild.nextSibling);
      }
      const oc = document.createElement('option');
      oc.value = '__custom'; oc.textContent = 'Custom…';
      oSel.appendChild(oc);
      oCustom.classList.add('hidden');
    }
    buildOoba(null);

    oSel.addEventListener('change', function () {
      if (oSel.value === '__custom') {
        oCustom.classList.remove('hidden');
        oCustom.value = oobaModel || '';
        oCustom.focus();
        return;
      }
      oCustom.classList.add('hidden');
      oobaModel = oSel.value;
    });
    oCustom.addEventListener('input', function () { oobaModel = oCustom.value.trim(); });

    oobaPanel.appendChild(field('Model', oWrap));
    oobaPanel.appendChild(SB.el('div', 'pp-note',
      'text-generation-webui serves the one model you have loaded and ignores this. ' +
      'LM Studio and llama-server want the name — load the list to fill it in.'));

    const oKey = document.createElement('input');
    oKey.type = 'password';
    oKey.value = oobaSaved.key || '';
    oKey.placeholder = 'usually blank';
    oobaPanel.appendChild(field('API key (only if the server asks for one)', oKey));

    const oActs = SB.el('div', 'pp-actions');
    const oLoad = SB.el('button', 'tb', 'Load models from the server');
    const oTest = SB.el('button', 'tb', 'Test connection');
    const oNote = SB.el('span', 'pp-note', '');

    /* Both buttons work off what is typed right now, not what was saved —
     * otherwise the first thing anyone does is press Save to find out whether
     * the address they just typed is right. */
    function liveOoba() {
      SB.Store.setOoba({ url: oUrl.value, model: oobaModel, key: oKey.value });
    }
    function oobaFail(e) {
      oNote.textContent = e.message || String(e);
      oNote.classList.add('err');
    }

    oLoad.onclick = function () {
      liveOoba();
      oLoad.disabled = true;
      oNote.textContent = 'asking the server…';
      oNote.classList.remove('err');
      SB.Providers.get('ooba').listModels(oUrl.value).then(function (list) {
        oLoad.disabled = false;
        buildOoba(list);
        oNote.textContent = list.length + ' model' + (list.length === 1 ? '' : 's') + ' loaded.';
      }).catch(function (e) { oLoad.disabled = false; oobaFail(e); });
    };

    /* A model list can come back from a server with nothing loaded, so the
     * only honest test is a real completion. */
    oTest.onclick = function () {
      liveOoba();
      const wasProvider = p.settings.aiProvider;
      p.settings.aiProvider = 'ooba';
      oTest.disabled = true;
      oNote.textContent = 'sending a test prompt…';
      oNote.classList.remove('err');
      const started = Date.now();
      SB.Prompts.raw('Reply with the JSON object {"ok":true} and nothing else.',
        { type: 'OBJECT', properties: { ok: { type: 'BOOLEAN' } }, required: ['ok'] })
        .then(function () {
          oNote.textContent = 'answered in ' + (Date.now() - started) + ' ms — ready to write prompts.';
        })
        .catch(oobaFail)
        .then(function () {
          oTest.disabled = false;
          p.settings.aiProvider = wasProvider;
        });
    };

    /* One line in the note gets overwritten by the next thing that happens,
       and "could not reach it" is three different problems wearing one coat.
       This walks them. */
    const oReport = SB.el('button', 'tb', 'Connection report');
    oReport.onclick = function () {
      liveOoba();
      oReport.disabled = true;
      oReport.textContent = 'checking…';
      const box = SB.el('div', 'caps');
      box.appendChild(SB.el('div', 'pp-note', 'checking ' + (oUrl.value || 'the default address') + '…'));
      SB.modal({
        title: 'Local model — connection', width: '620px', body: box,
        buttons: [{ label: 'Close', primary: true }],
        onClose: function () { oReport.disabled = false; oReport.textContent = 'Connection report'; }
      });
      SB.Providers.get('ooba').report(oUrl.value).then(function (steps) {
        box.innerHTML = '';
        const list = SB.el('div', 'caps-steps');
        steps.forEach(function (st) {
          const row = SB.el('div', 'caps-step' + (st.ok ? '' : ' bad'));
          row.appendChild(SB.el('span', 'mark', st.ok ? '✓' : '✕'));
          row.appendChild(SB.el('span', 'k', st.name));
          row.appendChild(SB.el('span', 'v', st.detail));
          list.appendChild(row);
        });
        box.appendChild(list);
        const bad = steps.filter(function (s2) { return !s2.ok; })[0];
        box.appendChild(SB.el('div', 'pp-note' + (bad ? ' warn' : ''), bad
          ? 'It got as far as “' + bad.name + '”. That is the step to fix.'
          : 'The address is reachable and answering. “Send a test prompt” is the last word — ' +
            'a server can list models and still have none loaded.'));
      }).catch(function (e) {
        box.appendChild(SB.el('div', 'pp-note warn', e.message || String(e)));
      }).then(function () {
        oReport.textContent = 'Connection report';
      });
    };

    oActs.appendChild(oLoad);
    oActs.appendChild(oTest);
    oActs.appendChild(oReport);
    oobaPanel.appendChild(oActs);
    oobaPanel.appendChild(oNote);

    /* ---- Microsoft 365 Copilot, through storyboarder-mcp ----
     * Replaces Gemini for writing text only; ImagineArt is set up below as
     * before. Per browser, like the Gemini key: never saved in the board. */
    const cpPanel = provBlocks.copilot;
    let cUrl = null, cTok = null;
    if (cpPanel && SB.CopilotJobs) {
      const cpSaved = SB.CopilotJobs.config();
      cpPanel.appendChild(SB.el('div', 'pp-note',
        'Your company’s Copilot writes the prompts instead of Gemini. Writing a prompt queues it; ' +
        'then, in Microsoft 365 Copilot, say “' + SB.CopilotJobs.PHRASE + '” and the answers come ' +
        'back into the cards on their own. Image and video generation (ImagineArt) is not affected.'));
      cUrl = document.createElement('input');
      cUrl.type = 'text';
      cUrl.value = cpSaved.url || '';
      cUrl.placeholder = SB.CopilotJobs.DEFAULT_URL;
      cpPanel.appendChild(field('Server address', cUrl));
      cpPanel.appendChild(SB.el('div', 'pp-note', 'Blank means ' + SB.CopilotJobs.DEFAULT_URL + '.'));
      cTok = document.createElement('input');
      cTok.type = 'password';
      cTok.value = cpSaved.token || '';
      cTok.placeholder = 'the board token';
      cpPanel.appendChild(field('Board token', cTok));
      cpPanel.appendChild(SB.el('div', 'pp-note',
        'The board token, not the Copilot one — each only opens its own side of the server.'));
      const cActs = SB.el('div', 'pp-actions');
      const cTest = SB.el('button', 'tb', 'Test connection');
      const cNote = SB.el('span', 'pp-note', '');
      cTest.onclick = function () {
        cTest.disabled = true;
        cNote.textContent = 'checking…';
        cNote.classList.remove('err');
        SB.CopilotJobs.ping(cUrl.value, cTok.value).then(function (r) {
          cNote.textContent = 'connected to ' + (r.name || 'the server') + ' ' + (r.version || '') +
            (r.waiting ? ' — ' + r.waiting + ' job' + (r.waiting === 1 ? '' : 's') + ' waiting for Copilot' : '') + '.';
        }).catch(function (e) {
          cNote.textContent = e.message || String(e);
          cNote.classList.add('err');
        }).then(function () { cTest.disabled = false; });
      };
      cActs.appendChild(cTest);
      cpPanel.appendChild(cActs);
      cpPanel.appendChild(cNote);
    }

    showProvider(chosenProvider);

    select(startTab && panels[startTab] ? startTab : 'general');

    SB.modal({
      title: 'Settings',
      width: '720px',
      body: body,
      buttons: [
        { label: 'Cancel' },
        {
          label: 'Save', primary: true, onClick: function (close) {
            const t = types.value.split('\n').map(function (s) { return s.trim(); })
              .filter(function (s) { return s; });
            p.settings.shotTypes = t.length ? t : SB.Model.DEFAULT_SHOT_TYPES.slice();
            /* Kept whole rather than filtered to the current list: a type taken
               out and put back keeps the sentence somebody wrote for it. */
            p.settings.shotFraming = workingFraming;

            /* Card fields: removals take their text off every card, so they are
             * applied here rather than while the dialog is open. */
            const kept = {};
            workingFields.forEach(function (f) { kept[f.id] = 1; });
            SB.Fields.all(p).slice().forEach(function (f) {
              if (!kept[f.id]) SB.Fields.remove(p, f.id);
            });
            p.settings.fields = workingFields.map(function (f) {
              return {
                id: f.id,
                label: (f.label || '').trim() || 'Field',
                enabled: !!f.enabled,
                builtin: !!f.builtin
              };
            });

            const bTxt = bText.value.trim();
            p.settings.brand = (bTxt && bTxt !== SB.Brand.DEFAULT.trim())
              ? { enabled: bChk.checked, custom: true, text: bTxt }
              : { enabled: bChk.checked, custom: false };
            p.settings.aiProvider = SB.Providers.normalize(chosenProvider);
            p.settings.geminiModel = (chosenModel || '').trim() || SB.GeminiModels.DEFAULT;
            p.settings.models = working.filter(function (m) { return (m.name || '').trim(); })
              .map(function (m) { delete m.__open; return m; });
            if (!p.settings.models.length) p.settings.models = SB.Model.defaultModels();
            const has = function (id) {
              return p.settings.models.some(function (m) { return m.id === SB.Model.baseId(id); });
            };
            if (!has(p.settings.imageModelId)) {
              p.settings.imageModelId = SB.Model.firstOfKind(p.settings.models, 'image');
            }
            if (!has(p.settings.videoModelId)) {
              p.settings.videoModelId = SB.Model.firstOfKind(p.settings.models, 'video');
            }
            if (pendingOriginals) p.settings.originals = pendingOriginals;
            SB.Store.setApiKey(key.value.trim());
            if (SB.Getty && gettyKeyEl) SB.Getty.setKey(gettyKeyEl.value.trim());
            if (SB.Getty && gettyKeepEl) SB.Getty.setKeepComp(gettyKeepEl.checked);
            SB.Store.setOoba({ url: oUrl.value, model: oobaModel, key: oKey.value });
            if (cTok && SB.CopilotJobs) SB.CopilotJobs.setConfig({ url: cUrl.value, token: cTok.value });
            p.settings.imagineAspect = imAspect.value || '16:9';
            p.settings.imagineResolution = imRes.value || 'best';
            p.settings.imagineDuration = imDur.value || '';
            p.settings.imagineQuality = imQual.value || '';
            p.settings.imagineShareOrg = imShare.checked;
            if (IM) IM.publishToBoard(p);
            if (IM) {
              IM.setTransport(chosenImagine);
              IM.setApiKey(imKey.value);
            }
            close();
            SB.app.changed(true);
            SB.PromptPanel.refresh();
            SB.toast('Settings saved');
          }
        }
      ]
    });
  }

  SB.Settings = { open: open };

})(window.SB);
