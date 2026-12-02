/* pdf.js — print sheets via Chrome's Print → Save as PDF.
 *
 * A named preset fixes the paper orientation and the grid; the rest of the
 * sheet — which boxes appear on a card, whether card colour is carried over,
 * whether scenes get a banner or a page of their own — comes from
 * project.settings.export, edited in SB.ExportOptions.
 *
 * Still excludes comments, ink, and "no shot" fragments.
 */
(function (SB) {
  'use strict';

  /* Each preset is one shape of sheet.
   *   orient  — portrait or landscape; also what @page asks the print dialog for
   *   cols/rows — the grid; cols*rows cards per sheet
   *   dir     — 'col' stacks the frame above the words, 'row' puts it beside them
   *   frame   — the frame's fixed dimension: its height in a column cell, its
   *             width in a row cell. 'fill' lets it take whatever is left.
   *   script/desc — -webkit-line-clamp for those boxes; 0 means print it all,
   *             which is only safe where there is room for it.
   * The numbers are tuned against the measured overflow check in ui-scenario.js —
   * if you change a grid, run test-ui.mjs before believing it.
   */
  const PRESETS = [
    {
      id: 'sheet6', label: 'Contact sheet — 6 up (portrait)',
      orient: 'portrait', cols: 2, rows: 3, dir: 'col', frame: '40mm',
      script: 2, desc: 3, font: 11
    },
    {
      id: 'sheet12', label: 'Index sheet — 12 up (portrait)',
      orient: 'portrait', cols: 3, rows: 4, dir: 'col', frame: '34mm',
      script: 1, desc: 1, font: 10
    },
    {
      id: 'notes4', label: 'Script pass — 4 up (portrait)',
      orient: 'portrait', cols: 1, rows: 4, dir: 'row', frame: '96mm',
      script: 4, desc: 5, font: 11
    },
    {
      id: 'wide6', label: 'Wide — 6 up (landscape)',
      orient: 'landscape', cols: 3, rows: 2, dir: 'col', frame: '44mm',
      script: 2, desc: 3, font: 11
    },
    {
      id: 'wide3', label: 'Wide notes — 3 up (landscape)',
      orient: 'landscape', cols: 3, rows: 1, dir: 'col', frame: '48mm',
      script: 8, desc: 12, font: 11
    },
    {
      id: 'show1', label: 'Presentation — 1 up (landscape)',
      orient: 'landscape', cols: 1, rows: 1, dir: 'col', frame: 'fill',
      script: 0, desc: 0, font: 14
    }
  ];

  /* The reference sheets. Same grid idea as a contact sheet, but a reference
   * is mostly picture: the whole point of the page is what somebody has to
   * match, so the frame takes the room and the words sit under it.
   *
   *   frame — the picture's height in the cell; 'fill' hands it what is left
   *   desc  — line clamp on the description; 0 prints all of it
   */
  const REF_PRESETS = [
    {
      id: 'refs4', label: 'References — 4 up (portrait)',
      orient: 'portrait', cols: 2, rows: 2, frame: '78mm', desc: 6, font: 11
    },
    {
      id: 'refs6', label: 'References — 6 up (portrait)',
      orient: 'portrait', cols: 2, rows: 3, frame: '52mm', desc: 4, font: 10
    },
    {
      id: 'refs9', label: 'Reference index — 9 up (portrait)',
      orient: 'portrait', cols: 3, rows: 3, frame: '40mm', desc: 2, font: 9
    },
    {
      id: 'refs1', label: 'One reference a sheet (portrait)',
      orient: 'portrait', cols: 1, rows: 1, frame: 'fill', desc: 0, font: 13
    },
    {
      id: 'refs3w', label: 'References — 3 up (landscape)',
      orient: 'landscape', cols: 3, rows: 1, frame: '74mm', desc: 6, font: 11
    }
  ];

  function refPreset(id) {
    return REF_PRESETS.filter(function (x) { return x.id === id; })[0] || REF_PRESETS[0];
  }

  /* The sheet is sized to fit BOTH A4 and Letter with 12mm margins, so it
   * prints whole on either: portrait takes A4's printable width and Letter's
   * printable height, landscape the other way round. The portrait height used
   * to claim 262mm, more than Letter actually has, which pushed a blank second
   * sheet out for every page — do not round these up.
   */
  const PAPER = {
    portrait: { w: '186mm', h: '251mm' },   // A4 width ∩ Letter height
    landscape: { w: '255mm', h: '186mm' }   // Letter width ∩ A4 height
  };

  /* The fixed part of the palette, also what a colourless card falls back to. */
  const INK = {
    line: '#c3c6cc',
    meta: '#eef0f3',
    soft: '#dfe1e5'
  };

  function P() { return SB.app.project; }

  function preset(id) {
    return PRESETS.filter(function (x) { return x.id === id; })[0] || PRESETS[0];
  }

  /* Normalise into a full options object without touching the caller's copy,
   * so a half-filled object from a test or an old file still prints. */
  function options(o) {
    const base = SB.Model.defaultExport();
    const src = o || (P().settings && P().settings.export) || {};
    const out = {};
    Object.keys(base).forEach(function (k) {
      out[k] = (typeof src[k] === typeof base[k]) ? src[k] : base[k];
    });
    out.silent = !!src.silent;   // a render flag, never stored on the project
    return out;
  }

  /* ---------- colour ---------- */

  function rgb(s) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(s || ''));
    if (!m) return null;
    return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16),
      parseInt(m[1].slice(4, 6), 16)];
  }

  /* CARD_COLORS are mid-tones picked to read on a screen; at full strength on a
   * small printed card they swamp it. Mixing here in JS rather than with CSS
   * color-mix keeps one less thing that could rasterise differently. */
  function mix(a, b, t) {
    const pa = rgb(a), pb = rgb(b);
    if (!pa || !pb) return b;
    return '#' + [0, 1, 2].map(function (i) {
      const v = Math.round(pa[i] + (pb[i] - pa[i]) * t);
      return ('0' + v.toString(16)).slice(-2);
    }).join('');
  }

  /* ---------- the flat list of what prints ---------- */

  function cells() {
    const out = [];
    const p = P();
    p.scenes.forEach(function (sc, si) {
      let first = true;
      sc.shots.forEach(function (sh, sj) {
        if (sh.noShot) return;
        const w = SB.Model.windowFor(p, sh);
        /* No still yet, but a 3D blocking: print the blocking, as the board
           shows it. A board blocked and not yet rendered printed a sheet of
           "no frame" boxes. Tagged, so nobody reads clay as a final frame. */
        const blocked = !sh.image && !!(sh.pose && sh.pose.image && sh.pose.scene);
        out.push({
          code: SB.Model.code(si, sj),
          scene: sc.heading || '',
          sceneDesc: SB.Refs.plain(p, sc.description),
          sceneIdx: si,
          /* the first card of the scene that actually prints — a scene whose
           * opening shots are all "no shot" still gets its banner */
          sceneFirst: first,
          type: sh.type || '',
          color: sh.color || SB.Model.CARD_COLORS[0],
          img: sh.image ? SB.Blobs.src(p, sh.image)
            : blocked ? SB.Blobs.src(p, sh.pose.image) : null,
          blocked: blocked,
          /* Licensed stock. The printed board is the thing a client actually
             holds, so it is the LAST place a comp should pass for a frame
             somebody shot: the watermark says it is a comp and this says
             which comp, beside the picture. */
          stock: SB.Model.stockFor(p, sh),
          script: SB.Doc.renderHTML(w.doc, w.from, w.to, null),
          /* every box: a card written only in a lane box printed as
             "(no description yet)" on the deliverable */
          desc: SB.Refs.text(p, sh),
          /* the people on the card, by name — the shot list's cast column */
          cast: (sh.personaIds || []).map(function (id) { return SB.Personas.find(p, id); })
            .filter(function (x) { return x && SB.Personas.kindOf(x).id === 'person' && x.name; })
            .map(function (x) { return x.name; })
        });
        first = false;
      });
    });
    return out;
  }

  /* ---------- the references ----------
   *
   * Every recurring subject the board carries, in library order: cast, then
   * locations, then objects. The picture is the ORIGINAL where the board has
   * one -- a reference exists to be matched, and the 854x480 proxy that is
   * plenty for a card on screen is not plenty for somebody holding the page.
   */
  function refCells(o) {
    const p = P();
    o = options(o);
    const used = {};
    /* which cards each subject turns up on, by code, mentioned or merely cast */
    p.scenes.forEach(function (sc, si) {
      sc.shots.forEach(function (sh, sj) {
        if (sh.noShot) return;
        const code = SB.Model.code(si, sj);
        SB.Refs.feed(p, sh).forEach(function (e) {
          if (e.kind !== 'subject') return;
          (used[e.id] = used[e.id] || []).push(code);
        });
      });
    });

    const out = [];
    SB.Personas.KINDS.forEach(function (kind) {
      const mine = SB.Personas.all(p).filter(function (per) {
        return SB.Personas.kindOf(per).id === kind.id;
      });
      mine.forEach(function (per, i) {
        const shots = used[per.id] || [];
        if (!shots.length && !o.refUnused) return;
        const hero = SB.Personas.hero(per);
        const full = hero && hero.render ? SB.Renders.dataUrl(p, hero.render) : '';
        out.push({
          id: per.id,
          name: per.name || 'unnamed',
          kind: kind.label,
          kindId: kind.id,
          group: kind.plural,
          groupFirst: i === 0,
          role: (hero && hero.label) || '',
          desc: SB.Personas.describe(p, per).replace(/\s+/g, ' ').trim(),
          img: full || (hero ? SB.Blobs.src(p, hero) : ''),
          /* said on the page, because a page of references that quietly shows
             the board copy is the export bug this app has had twice */
          proxy: !full && !!hero,
          none: !hero,
          shots: shots,
          serial: (hero && hero.render && hero.render.serial) || 0
        });
      });
    });
    return out;
  }

  /* The mapping each card hands over, in feed order -- the order somebody
   * dropping the files into a model by hand has to use. Only cards that feed
   * anything appear. */
  function feedRows() {
    const p = P();
    const out = [];
    p.scenes.forEach(function (sc, si) {
      sc.shots.forEach(function (sh, sj) {
        if (sh.noShot) return;
        /* The still's references, which is the only numbered set anybody
           hands to a model. A clip has none: it animates this card's own
           frame, exported with the shot. */
        const list = SB.Refs.images(p, sh, 'image');
        if (!list.length) return;
        out.push({
          code: SB.Model.code(si, sj),
          items: list.map(function (e) {
            return { n: e.n, label: e.label, role: e.role || '', kind: e.kind };
          })
        });
      });
    });
    return out;
  }

  /* ---------- pagination ---------- */

  /* Returns [{banner, items}]. A banner is a cell whose scene heading and
   * description head the sheet; it sits in the grid as a full-width item, so it
   * costs one row's worth of cards rather than squeezing the rows shorter and
   * spilling their text. */
  function paginate(list, pr, o) {
    const perPage = pr.cols * pr.rows;
    const pages = [];
    let page = null;

    function add(banner) { page = { banner: banner || null, items: [] }; pages.push(page); }
    function full() { return page.items.length >= perPage - (page.banner ? pr.cols : 0); }

    /* runs of cards that must not share a sheet with the next run */
    const runs = [];
    list.forEach(function (c) {
      if (o.scenePageBreak && (!runs.length || c.sceneFirst)) runs.push([]);
      else if (!runs.length) runs.push([]);
      runs[runs.length - 1].push(c);
    });

    runs.forEach(function (run) {
      page = null;
      run.forEach(function (c) {
        if (o.sceneBanner && c.sceneFirst) {
          /* a 1-up sheet has no room for both, so the banner becomes a title sheet */
          if (pr.cols >= perPage) { pages.push({ banner: c, items: [] }); add(null); }
          else add(c);
        } else if (!page || full()) {
          add(null);
        }
        page.items.push(c);
      });
    });
    return pages;
  }

  /* One page per grid-full, broken at each kind so cast, locations and objects
   * never share a sheet -- the page is a thing somebody flips through looking
   * for one subject, and a heading halfway down a mixed sheet is not findable. */
  function paginateRefs(list, pr) {
    const perPage = pr.cols * pr.rows;
    const pages = [];
    let page = null;
    list.forEach(function (c) {
      if (!page || page.group !== c.group || page.items.length >= perPage) {
        page = { group: c.group, items: [], first: !pages.some(function (x) {
          return x.group === c.group;
        }) };
        pages.push(page);
      }
      page.items.push(c);
    });
    return pages;
  }

  function refCellHTML(c, pr, o) {
    const pic = c.img
      ? '<img src="' + c.img + '">'
      : '<div class="empty">no reference frame</div>';
    const tags = [];
    if (c.role) tags.push('<span class="role">' + SB.esc(c.role) + '</span>');
    if (c.serial) tags.push('<span class="ser">' + SB.Renders.pad(c.serial) + '</span>');
    if (c.proxy) tags.push('<span class="warn">board copy only</span>');
    if (c.none) tags.push('<span class="warn">described in words only</span>');
    const where = !o.refShots ? ''
      : c.shots.length
        ? '<div class="on">' + SB.esc(c.shots.join(', ')) + '</div>'
        : '<div class="on none">on no card</div>';
    return '<figure class="rcell">' +
      '<div class="frame">' + pic + '</div>' +
      '<div class="side">' +
      '<div class="meta"><span class="nm">' + SB.esc(c.name) + '</span>' +
      tags.join('') + '</div>' +
      '<div class="desc grow"><div class="clip">' +
      (c.desc ? SB.esc(c.desc) : '<i class="dim">(no description yet)</i>') +
      '</div></div>' + where +
      '</div></figure>';
  }

  /* How many mapping rows fit on one sheet. The wrapper is a fixed-height
   * page with overflow:hidden, so anything past this was simply not printed
   * and nothing said so — 28 of 40 cards, on the page that exists to tell
   * somebody the exact order to drop files in. Measured against the rendered
   * height at the tightest preset, with the heading and lead taken off the
   * first sheet. */
  const FEED_FIRST = 24;
  const FEED_MORE = 30;

  function feedPages(rows) {
    const out = [];
    let at = 0;
    while (at < rows.length) {
      const take = out.length ? FEED_MORE : FEED_FIRST;
      out.push(rows.slice(at, at + take));
      at += take;
    }
    return out;
  }

  function feedHTML(rows) {
    if (!rows.length) return '';
    const pages = feedPages(rows);
    return pages.map(function (page, n) {
      const body = page.map(function (r) {
        return '<tr><td class="c">' + SB.esc(r.code) + '</td><td>' +
          r.items.map(function (i) {
            return '<span class="fi"><b>' + i.n + '</b> ' + SB.esc(i.label) +
              (i.role ? ' <i>(' + SB.esc(i.role) + ')</i>' : '') + '</span>';
          }).join('') + '</td></tr>';
      }).join('');
      const head = n === 0
        ? '<h2>What each card hands over</h2>' +
          '<p class="lead">The references for the <b>first frame</b>, in this order. The ' +
          'number is the position the prompt names, so a model fed them out of order is being ' +
          'told about different pictures. A clip is not on this list: it animates the ' +
          'card\u2019s own finished frame and is handed nothing else.</p>'
        : '<h2>What each card hands over <span class="cont">continued</span></h2>';
      return '<section class="page"><div class="feedwrap">' + head +
        '<table class="feed"><thead><tr><th>Shot</th><th>References, in order</th></tr></thead>' +
        '<tbody>' + body + '</tbody></table></div></section>';
    }).join('');
  }

  function refCSS(pr) {
    const paper = PAPER[pr.orient];
    return [
      '@page{size:' + pr.orient + ';margin:12mm}',
      '*{box-sizing:border-box}',
      ':root{--page-w:' + paper.w + ';--page-h:' + paper.h + ';--gap:5mm}',
      'html,body{margin:0;padding:0}',
      'body{font:' + pr.font + 'px/1.45 "Segoe UI",system-ui,sans-serif;color:#111;' +
      'background:#e9eaee;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
      '.page{width:var(--page-w);height:var(--page-h);margin:8mm auto;background:#fff;' +
      'display:flex;flex-direction:column;box-shadow:0 1px 8px rgba(0,0,0,.22);break-after:page}',
      '.page:last-child{break-after:auto}',
      '.rhead{flex:0 0 auto;display:flex;align-items:baseline;gap:8px;padding:0 0 3mm;' +
      'border-bottom:2px solid #111;margin-bottom:4mm}',
      '.rhead h1{margin:0;font-size:1.7em;letter-spacing:.3px}',
      '.rhead .sub{color:#555}',
      '.grid{flex:1;min-height:0;display:grid;' +
      'grid-template-columns:repeat(' + pr.cols + ',minmax(0,1fr));' +
      'grid-template-rows:repeat(' + pr.rows + ',minmax(0,1fr));gap:var(--gap)}',
      '.rcell{margin:0;min-width:0;min-height:0;display:flex;flex-direction:column;' +
      'overflow:hidden;border:1px solid ' + INK.line + ';border-radius:3px;background:#fff}',
      '.frame{background:#f2f3f5;border-bottom:1px solid ' + INK.soft + ';display:flex;' +
      'align-items:center;justify-content:center;overflow:hidden}',
      pr.frame === 'fill'
        ? '.rcell .frame{flex:1 1 auto;min-height:0}'
        : '.rcell .frame{flex:0 0 ' + pr.frame + ';height:' + pr.frame + '}',
      '.frame img{max-width:100%;max-height:100%;width:auto;height:auto;display:block;' +
      'object-fit:contain}',
      '.empty{color:#9aa0aa;font-size:9px;letter-spacing:.4px;text-transform:uppercase}',
      '.side{flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;' +
      'overflow:hidden}',
      '.meta{flex:0 0 auto;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;' +
      'padding:3px 5px;background:' + INK.meta + ';border-bottom:1px solid ' + INK.soft + '}',
      '.nm{font-weight:700;font-size:1.1em}',
      '.role,.ser{font-size:.82em;color:#666;text-transform:uppercase;letter-spacing:.4px}',
      '.ser{font-variant-numeric:tabular-nums}',
      '.warn{font-size:.8em;color:#a4442c;text-transform:uppercase;letter-spacing:.4px}',
      '.desc{flex:0 1 auto;min-height:0;padding:4px 5px;color:#333;overflow:hidden}',
      '.grow{flex:1 1 auto}',
      '.clip{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap}',
      pr.desc ? '.desc .clip{-webkit-line-clamp:' + pr.desc + '}' : '.desc .clip{display:block}',
      '.on{flex:0 0 auto;padding:3px 5px 4px;border-top:1px dashed #e3e5e9;color:#555;' +
      'font-size:.85em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.on.none{color:#9aa0aa;font-style:italic}',
      '.dim{color:#9aa0aa}',
      /* the mapping page */
      '.feedwrap{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column}',
      '.feedwrap h2{margin:0 0 1mm;font-size:1.4em}',
      '.lead{margin:0 0 4mm;color:#555}',
      'table.feed{width:100%;border-collapse:collapse}',
      'table.feed th{text-align:left;font-size:.8em;text-transform:uppercase;letter-spacing:.5px;' +
      'color:#666;border-bottom:1px solid ' + INK.line + ';padding:2mm 1mm}',
      'table.feed td{vertical-align:top;padding:1.6mm 1mm;border-bottom:1px solid #eef0f3}',
      'table.feed td.c{font-weight:700;width:22mm;white-space:nowrap}',
      '.feedwrap h2 .cont{font-weight:400;font-size:.62em;color:#6b7280;letter-spacing:.4px}',
      /* which of the two calls this row is the mapping for, printed only on a
         card whose lanes are handed different pictures */
      'table.feed td.c .lane{display:block;font-weight:400;font-style:normal;' +
      'font-size:.72em;letter-spacing:.3px;color:#6b7280;text-transform:uppercase}',
      '.fi{display:inline-block;margin:0 4mm 1mm 0}',
      '.fi b{display:inline-block;min-width:4mm;color:#666}',
      'footer{flex:0 0 auto;padding-top:3mm;font-size:9px;color:#666;text-align:center}',
      '@media print{body{background:#fff}.page{width:auto;height:var(--page-h);margin:0;' +
      'box-shadow:none}}'
    ].filter(Boolean).join('');
  }

  /* The reference document: a cover-less gallery of what everything on this
   * board is supposed to look like, and optionally the per-card mapping. */
  function refPages(o) {
    const p = P();
    o = options(o);
    const pr = refPreset(o.refPreset);
    const list = refCells(o);
    const pages = paginateRefs(list, pr);
    let out = pages.map(function (pg, i) {
      const head = '<div class="rhead"><h1>' + SB.esc(pg.group) + '</h1>' +
        '<span class="sub">' + SB.esc(p.name || 'Untitled') +
        ' \u00b7 ' + SB.esc(p.versionName || '') + '</span></div>';
      const foot = o.footer
        ? '<footer>references \u00b7 ' + SB.esc(pg.group) + ' \u00b7 page ' + (i + 1) +
          ' of ' + pages.length + '</footer>'
        : '';
      return '<section class="page">' + head + '<div class="grid">' +
        pg.items.map(function (c) { return refCellHTML(c, pr, o); }).join('') +
        '</div>' + foot + '</section>';
    }).join('');
    if (!out) {
      out = '<section class="page"><p>This board has no references yet. ' +
        'Add them in the References panel.</p></section>';
    }
    if (o.refFeeds) out += feedHTML(feedRows());
    return { html: out, css: refCSS(pr), preset: pr, count: list.length, sheets: pages.length };
  }

  function layout(o) {
    o = options(o);
    const pr = preset(o.preset);
    if (o.doc === 'shotlist') {
      const L = listPages(o);
      return {
        preset: LIST.preset, boardPreset: pr, opts: o, perPage: 1, paper: PAPER.portrait,
        shots: L.count, scenes: L.scenes, refs: 0,
        sheets: L.sheets, boardSheets: 0, refSheets: 0
      };
    }
    const list = cells();
    const board = o.doc === 'refs' ? 0 : paginate(list, pr, o).length;
    const refs = o.doc === 'board' ? null : refPages(o);
    const shown = o.doc === 'refs' ? refs.preset : pr;
    return {
      preset: shown, boardPreset: pr, opts: o, perPage: shown.cols * shown.rows,
      paper: PAPER[shown.orient],
      shots: list.length,
      refs: refs ? refs.count : 0,
      /* feedHTML() returns nothing when no card feeds the still, and
         refPages() prints one "no references yet" sheet while reporting zero
         — so the dialog promised sheets nobody was going to print. */
      sheets: board + (refs ? Math.max(refs.sheets, 1) +
        (o.refFeeds ? feedPages(feedRows()).length : 0) : 0),
      boardSheets: board,
      refSheets: refs ? Math.max(refs.sheets, 1) +
        (o.refFeeds ? feedPages(feedRows()).length : 0) : 0
    };
  }

  /* ---------- the sheet ---------- */

  function cellHTML(c, pr, o) {
    const accent = o.color === 'accent';
    const cls = 'cell' + (pr.dir === 'row' ? ' row' : '') + (pr.frame === 'fill' ? ' fill' : '');
    const style = accent ? ' style="border-color:' + mix(c.color, INK.line, .55) + '"' : '';

    /* The meta bar only gets a wash of the colour — the shot type on it is
     * printed in grey, and at anything like full strength it disappeared. The
     * stripe carries the colour itself, so cards stay tellable apart even on a
     * greyscale printer. */
    const metaStyle = accent ? ' style="background:' + mix(c.color, INK.meta, .86) + '"' : '';
    const stripe = accent ? '<div class="stripe" style="background:' + c.color + '"></div>' : '';

    let meta = '<div class="meta"' + metaStyle + '><span class="code">' + SB.esc(c.code) + '</span>';
    if (o.showSceneHeading) meta += '<span class="scene">' + SB.esc(c.scene) + '</span>';
    else meta += '<span class="scene"></span>';
    if (o.showType && c.type) meta += '<span class="type">' + SB.esc(c.type) + '</span>';
    meta += '</div>';

    /* Whichever text box comes last takes the leftover height. It used to be
     * hardcoded to .desc, which left a gap under the script once description
     * was switched off. */
    const boxes = [];
    if (o.showScript) {
      boxes.push({ cls: 'script', inner: c.script || '<i class="dim">(no script)</i>' });
    }
    if (o.showDesc) boxes.push({ cls: 'desc', inner: SB.esc(c.desc) });
    const text = boxes.map(function (b, i) {
      return '<div class="' + b.cls + (i === boxes.length - 1 ? ' grow' : '') + '">' +
        '<div class="clip">' + b.inner + '</div></div>';
    }).join('');

    return '<figure class="' + cls + '"' + style + '>' + stripe +
      '<div class="frame">' +
      (c.img ? '<img src="' + c.img + '">' : '<div class="empty">no frame</div>') +
      (c.img && c.blocked ? '<span class="blk">blocking</span>' : '') +
      (c.img && c.stock
        ? '<span class="stk">Getty ' + SB.esc(c.stock.id) + ' · comp</span>' : '') +
      '</div>' +
      '<div class="side">' + meta + text + '</div>' +
      '</figure>';
  }

  function bannerHTML(c, o) {
    const accent = o.color === 'accent';
    const style = accent ? ' style="border-left-color:' + c.color + '"' : '';
    return '<div class="banner"' + style + '>' +
      '<div class="bh">' + SB.esc(c.scene || 'Scene') + '</div>' +
      (c.sceneDesc ? '<div class="bd">' + SB.esc(c.sceneDesc) + '</div>' : '') +
      '</div>';
  }

  function sheetCSS(pr, o) {
    const paper = PAPER[pr.orient];
    const css = [
      '@page{size:' + pr.orient + ';margin:12mm}',
      '*{box-sizing:border-box}',
      ':root{--page-w:' + paper.w + ';--page-h:' + paper.h + ';--gap:5mm}',
      'html,body{margin:0;padding:0}',
      'body{font:' + pr.font + 'px/1.4 "Segoe UI",system-ui,sans-serif;color:#111;background:#e9eaee;' +
      '-webkit-print-color-adjust:exact;print-color-adjust:exact}',

      /* one sheet */
      '.page{width:var(--page-w);height:var(--page-h);margin:8mm auto;padding:0;background:#fff;' +
      'display:flex;flex-direction:column;box-shadow:0 1px 8px rgba(0,0,0,.22);break-after:page}',
      '.page:last-child{break-after:auto}',

      /* cells that can never grow past their share of the sheet */
      '.grid{flex:1;min-height:0;display:grid;' +
      'grid-template-columns:repeat(' + pr.cols + ',minmax(0,1fr));' +
      'grid-template-rows:repeat(' + pr.rows + ',minmax(0,1fr));gap:var(--gap)}',
      /* margin:0 matters — a <figure> carries 40px of it by default, which
       * quietly narrowed every cell by 80px */
      '.cell{margin:0;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden;' +
      'border:1px solid ' + INK.line + ';border-radius:3px;background:#fff}',
      '.cell.row{flex-direction:row}',
      '.side{flex:1 1 auto;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden}',
      /* in a row cell the stripe becomes the left edge for free */
      '.stripe{flex:0 0 2.5mm}',

      /* A fixed frame dimension, not an aspect-ratio: in a flex box the ratio
       * ends up sized by whatever space the text leaves, so the pictures moved
       * around as descriptions changed length. Any shape letterboxes inside. */
      '.frame{background:#f2f3f5;border-bottom:1px solid ' + INK.soft + ';' +
      'display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative}',
      '.blk{position:absolute;left:3px;bottom:3px;padding:1px 4px;border-radius:2px;' +
      'background:rgba(255,255,255,.85);color:#555;font-size:7px;letter-spacing:.4px;text-transform:uppercase}',
      '.stk{position:absolute;right:3px;top:3px;padding:1px 4px;border-radius:2px;' +
      'background:rgba(255,255,255,.85);color:#555;font-size:7px;letter-spacing:.4px}',
      pr.frame === 'fill'
        ? '.cell .frame{flex:1 1 auto;min-height:0}'
        : '.cell .frame{flex:0 0 ' + pr.frame + ';height:' + pr.frame + '}',
      '.cell.row .frame{height:auto;border-bottom:none;border-right:1px solid ' + INK.soft + '}',
      pr.dir === 'row' && pr.frame !== 'fill'
        ? '.cell.row .frame{flex:0 0 ' + pr.frame + ';width:' + pr.frame + '}' : '',
      '.frame img{max-width:100%;max-height:100%;width:auto;height:auto;display:block;' +
      'object-fit:contain}',
      '.empty{color:#9aa0aa;font-size:9px;letter-spacing:.4px;text-transform:uppercase}',

      '.meta{flex:0 0 auto;display:flex;gap:6px;align-items:baseline;padding:3px 5px;' +
      'background:' + INK.meta + ';border-bottom:1px solid ' + INK.soft + '}',
      '.code{font-weight:700}',
      '.scene{flex:1;min-width:0;font-size:.9em;color:#333;overflow:hidden;text-overflow:ellipsis;' +
      'white-space:nowrap}',
      '.type{font-size:.82em;text-transform:uppercase;letter-spacing:.4px;color:#666;white-space:nowrap}',

      /* The clamp lives on an inner box: a flex item is blockified, which
       * throws -webkit-box away and leaves text cut through the middle of a
       * line instead of ending in an ellipsis. */
      '.script{flex:0 1 auto;min-height:0;padding:4px 5px;overflow:hidden;' +
      'border-bottom:1px dashed #e3e5e9}',
      '.desc{flex:0 1 auto;min-height:0;padding:4px 5px 5px;color:#333;overflow:hidden}',
      '.grow{flex:1 1 auto}',
      '.script.grow{border-bottom:none}',
      '.clip{display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap}',
      /* clamp 0 means print the lot, and -webkit-box with no clamp would cut
       * the last line in half instead of just ending */
      pr.script ? '.script .clip{-webkit-line-clamp:' + pr.script + '}' : '.script .clip{display:block}',
      pr.desc ? '.desc .clip{-webkit-line-clamp:' + pr.desc + '}' : '.desc .clip{display:block}',
      '.dim{color:#9aa0aa}',

      /* a scene band, sitting in the grid so the rows keep their height */
      '.banner{grid-column:1/-1;min-width:0;overflow:hidden;display:flex;flex-direction:column;' +
      'justify-content:center;gap:3px;padding:4mm 5mm;background:' + INK.meta + ';' +
      'border:1px solid ' + INK.line + ';border-left:3mm solid ' + INK.line + ';border-radius:3px}',
      '.bh{font-size:1.5em;font-weight:700;line-height:1.2}',
      '.bd{color:#333;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;' +
      '-webkit-line-clamp:6;white-space:pre-wrap}',

      'footer{flex:0 0 auto;padding-top:3mm;font-size:9px;color:#666;text-align:center}',

      '@media print{body{background:#fff}' +
      '.page{width:auto;height:var(--page-h);margin:0;box-shadow:none}}'
    ];
    return css.filter(Boolean).join('');
  }

  /* Words fill the box they are given. The presets' line counts are only the
   * fallback a sheet starts from: a fixed count cut a description to three
   * lines in a box with room for eight (2026-12-02). Once the sheet is laid
   * out, every card's text boxes are let go, measured, and clamped to whole
   * lines of the space the cell actually has. When script and description
   * both overflow, the shorter one keeps all of itself if it can (water
   * filling), so a two-line script is not shaved to one to give the
   * description a line more. Runs in the sheet itself: on write, again once
   * the frames have decoded, and before printing. Cells only -- the shot
   * list's rows grow with their text and keep their own clamp. */
  function fitText() {
    var sides = document.querySelectorAll('.cell, .rcell');
    for (var s = 0; s < sides.length; s++) {
      var clips = sides[s].querySelectorAll('.clip');
      var boxes = [], i;
      for (i = 0; i < clips.length; i++) {
        var c = clips[i];
        c.style.display = 'block';
        c.style.webkitLineClamp = 'unset';
        c.parentNode.style.flex = '';
        c.parentNode.style.height = '';
        boxes.push(c.parentNode);
      }
      if (!boxes.length) continue;
      var over = false, room = 0, info = [];
      for (i = 0; i < boxes.length; i++) {
        var b = boxes[i], cs = getComputedStyle(b);
        var pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) +
          parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
        var ccs = getComputedStyle(clips[i]);
        var lh = parseFloat(ccs.lineHeight) || parseFloat(ccs.fontSize) * 1.45;
        var h = b.getBoundingClientRect().height;
        var need = clips[i].scrollHeight + pad;
        if (need > h + 1) over = true;
        room += h;
        info.push({ b: b, c: clips[i], pad: pad, lh: lh, need: need, give: 0 });
      }
      if (!over) continue;
      /* water filling: the smallest asks are met in full, the rest share */
      var left = info.slice().sort(function (x, y) { return x.need - y.need; });
      var pool = room;
      for (i = 0; i < left.length; i++) {
        var share = pool / (left.length - i);
        left[i].give = Math.min(left[i].need, share);
        pool -= left[i].give;
      }
      for (i = 0; i < info.length; i++) {
        var it = info[i];
        it.b.style.flex = '0 0 ' + it.give + 'px';
        it.b.style.height = it.give + 'px';
        if (it.need <= it.give + 1) continue;
        var n = Math.floor((it.give - it.pad) / it.lh + 0.02);
        if (n < 1) n = 1;
        it.c.style.display = '-webkit-box';
        it.c.style.webkitLineClamp = String(n);
      }
    }
  }
  const FIT = 'var sbFit=' + fitText.toString() + ';sbFit();' +
    'window.addEventListener("load",sbFit);window.addEventListener("beforeprint",sbFit);';

  /* Printing before the frames have decoded is what produced a sheet of
   * collapsed images, so wait for them. */
  const READY = 'window.addEventListener("load",function(){' +
    'var imgs=[].slice.call(document.images);' +
    'Promise.all(imgs.map(function(i){' +
    'return i.decode?i.decode().catch(function(){}):Promise.resolve();}))' +
    '.then(function(){setTimeout(function(){window.print()},120)});});';

  /* opts.silent skips the auto-print script — the options dialog previews the
   * sheet in an iframe and must not open a print dialog while it does. */
  function html(o) {
    const p = P();
    o = options(o);

    /* Two documents out of one button.
     *
     * The board is the storyboard; the references are what the subjects on it
     * are supposed to LOOK like, which is a different page and a different
     * job -- it is the thing you hand somebody who has to match them, and
     * until now the only way to see a board's references together was to open
     * them one at a time in the References panel.
     *
     * Both prints the references after the board, in one file, because that is
     * one thing to send rather than two. The two halves have their own paper
     * and their own grid, so each rule is scoped to its own pages rather than
     * one stylesheet trying to be both. */
    if (o.doc === 'shotlist') {
      const L = listPages(o);
      return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + SB.esc(p.name) +
        ' — shot list</title><style>' + L.css + '</style></head><body>' + L.html +
        (o.silent ? '' : '<script>' + READY + '<\/script>') + '</body></html>';
    }
    if (o.doc === 'refs' || o.doc === 'both') {
      const refs = refPages(o);
      const boardPart = o.doc === 'both' ? boardPages(o) : null;
      const css = (boardPart ? scope('.bd', boardPart.css) : '') + scope('.rf', refs.css);
      const body =
        (boardPart ? '<div class="bd">' + boardPart.html + '</div>' : '') +
        '<div class="rf">' + refs.html + '</div>';
      return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + SB.esc(p.name) +
        ' \u2014 ' + (o.doc === 'both' ? 'storyboard and references' : 'references') +
        '</title><style>' + css + '</style></head><body>' + body +
        '<script>' + FIT + (o.silent ? '' : READY) + '<\/script></body></html>';
    }
    const built = boardPages(o);
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + SB.esc(p.name) +
      ' \u2014 storyboard</title><style>' + built.css + '</style></head><body>' + built.html +
      '<script>' + FIT + (o.silent ? '' : READY) + '<\/script></body></html>';
  }

  /* Both halves carry rules for .page, .grid, .frame and .meta, and the shapes
   * behind those names are not the same. Rather than rename one set -- which
   * would make every selector in the board sheet read as though the reference
   * sheet were the reason for it -- each set is prefixed with the wrapper its
   * own pages sit in. @page and @media are left alone: they are not selectors
   * and there is only one paper per half anyway. */
  function scope(sel, css) {
    return String(css).replace(/(^|\})([^{}@]+)\{/g, function (all, close, heads) {
      const out = heads.split(',').map(function (h) {
        const t = h.trim();
        if (!t) return t;
        if (/^(html|body|:root)$/.test(t)) return t;          // document-wide, leave them
        if (/^\d/.test(t)) return t;                          // a keyframe stop
        return sel + ' ' + t;
      }).join(',');
      return close + out + '{';
    });
  }

  function boardPages(o) {
    const p = P();
    o = options(o);
    const pr = preset(o.preset);
    const list = cells();
    const sheets = paginate(list, pr, o);

    let pages = sheets.map(function (pg, i) {
      const inner = (pg.banner ? bannerHTML(pg.banner, o) : '') +
        pg.items.map(function (c) { return cellHTML(c, pr, o); }).join('');
      /* A band costs a row's worth of cards either way, but letting its row
       * size to its content hands that height back to the cards below instead
       * of leaving a third of the sheet empty. A band with no cards under it is
       * a title sheet, so there it fills. */
      const rows = (pg.banner && pg.items.length && pr.rows > 1)
        ? ' style="grid-template-rows:auto repeat(' + (pr.rows - 1) + ',minmax(0,1fr))"'
        : '';
      const foot = o.footer
        ? '<footer>' + SB.esc(p.name) + ' · ' + SB.esc(p.versionName) + ' · page ' +
        (i + 1) + ' of ' + sheets.length + '</footer>'
        : '';
      return '<section class="page"><div class="grid"' + rows + '>' + inner + '</div>' +
        foot + '</section>';
    }).join('');
    if (!pages) pages = '<section class="page"><p>Nothing to print — every shot is marked “no shot”.</p></section>';
    return { html: pages, css: sheetCSS(pr, o) };
  }

  /* ---------- the shot list ----------
   *
   * The page an AD carries on the day: every shot in shoot order, scene by
   * scene, a frame small enough that a page holds a run of them, and an empty
   * box to tick with a pen as each one is in the can. Ink, not state: nothing
   * here reads or writes whether a shot was got.
   *
   * Every row is a fixed height, so the list is paginated HERE rather than
   * left to the browser. Left to flow, a table split a scene's band from its
   * first shot at the foot of a page, and the dialog could not say how many
   * sheets it was about to print. All sizes are mm. */
  const LIST = {
    preset: { id: 'shotlist', label: 'Shot list', orient: 'portrait', cols: 1, rows: 1, font: 10 },
    head: 15,       // title block, its rule and the gap under it
    thead: 6.5,     // the column names
    foot: 7,
    band: 13,       // where a scene starts
    cont: 7.5,      // a scene carried over from the page before
    row: 19,        // a shot with its frame
    rowText: 10.5,  // a shot without
    frameW: 30, frameH: 16.9   // 16:9; any other shape letterboxes inside
  };

  /* The columns, in order. Exactly one takes the leftover width: the
   * description, else the notes, else the cast, else an empty spacer — so the
   * boxes and codes stay put whatever is switched off. */
  function listCols(o) {
    const cols = [{ k: 'box', label: '✓', w: '9mm' }, { k: 'code', label: 'Shot', w: '12mm' }];
    if (o.listThumbs) cols.push({ k: 'frame', label: 'Frame', w: (LIST.frameW + 3) + 'mm' });
    if (o.listType) cols.push({ k: 'type', label: 'Type', w: '24mm' });
    if (o.listDesc) cols.push({ k: 'desc', label: 'Description', w: '' });
    if (o.listCast) cols.push({ k: 'cast', label: 'Cast', w: '30mm' });
    if (o.listNotes) cols.push({ k: 'notes', label: 'Notes', w: '46mm' });
    const pick = function (k) { return cols.filter(function (c) { return c.k === k; })[0]; };
    const flex = pick('desc') || pick('notes') || pick('cast');
    if (flex) flex.w = '';
    else cols.push({ k: 'pad', label: '', w: '' });
    cols.forEach(function (c) { if (!c.w) c.w = 'minmax(0,1fr)'; });
    /* With every column on, a fixed notes column left the description — the
       thing actually read on set — narrower than an empty box. They split
       what is left 3:2 instead, so the description always has the larger
       share and the notes still have room for a pen. */
    if (pick('desc') && pick('notes')) {
      pick('desc').w = 'minmax(0,3fr)';
      pick('notes').w = 'minmax(0,2fr)';
    }
    return cols;
  }

  /* [{items}] where an item is {band: scene} | {cont: scene} | {shot: cell}.
   * A band never sits at the foot of a page without at least one of its
   * shots under it. */
  function paginateList(list, o) {
    const rowH = o.listThumbs ? LIST.row : LIST.rowText;
    const room = parseFloat(PAPER.portrait.h) - LIST.head - LIST.thead - (o.footer ? LIST.foot : 0);
    const fits = function (h) { return left + 0.01 >= h; };   // mm sums are not exact in floats

    const scenes = [];
    list.forEach(function (c) {
      let g = scenes[scenes.length - 1];
      if (!g || g.idx !== c.sceneIdx) {
        g = { idx: c.sceneIdx, heading: c.scene, desc: c.sceneDesc, shots: [] };
        scenes.push(g);
      }
      g.shots.push(c);
    });

    const pages = [];
    let page = null, left = 0;
    function fresh() { page = { items: [] }; pages.push(page); left = room; }
    scenes.forEach(function (g, gi) {
      if (!page || (o.listScenePageBreak && gi > 0) || !fits(LIST.band + rowH)) fresh();
      page.items.push({ band: g });
      left -= LIST.band;
      g.shots.forEach(function (c) {
        if (!fits(rowH)) {
          fresh();
          page.items.push({ cont: g });
          left -= LIST.cont;
        }
        page.items.push({ shot: c });
        left -= rowH;
      });
    });
    return { pages: pages, scenes: scenes };
  }

  function sceneLabel(g) {
    return 'Scene ' + (g.idx + 1);
  }

  function listCellHTML(col, c) {
    switch (col.k) {
      case 'box': return '<div class="sc"><span class="box"></span></div>';
      case 'code': return '<div class="sc code">' + SB.esc(c.code) + '</div>';
      case 'frame':
        return '<div class="sc fr"><div class="thumb">' +
          (c.img ? '<img src="' + c.img + '">' : '<span class="empty">no frame</span>') +
          /* clay is not a frame, and a comp is not footage: both say so */
          (c.img && c.blocked ? '<span class="tag">blocking</span>' : '') +
          (c.img && c.stock ? '<span class="tag">comp</span>' : '') +
          '</div></div>';
      case 'type':
        /* clamped like the text columns: a custom type can be any length */
        return '<div class="sc ty"><div class="clip">' +
          (c.type ? SB.esc(c.type) : '<span class="dim">—</span>') + '</div></div>';
      case 'desc':
        return '<div class="sc tx"><div class="clip">' +
          (c.desc ? SB.esc(c.desc) : '<i class="dim">(no description yet)</i>') + '</div></div>';
      case 'cast':
        return '<div class="sc tx"><div class="clip">' +
          (c.cast.length ? SB.esc(c.cast.join(', ')) : '<span class="dim">—</span>') + '</div></div>';
      case 'notes': return '<div class="sc nt"></div>';
      default: return '<div class="sc"></div>';
    }
  }

  function listItemHTML(it, cols) {
    if (it.band) {
      const g = it.band, n = g.shots.length;
      return '<div class="band"><div class="bl">' +
        '<span class="sn">' + sceneLabel(g) + '</span>' +
        (g.heading ? '<span class="bh">' + SB.esc(g.heading) + '</span>' : '') +
        '<span class="bn">' + n + (n === 1 ? ' shot' : ' shots') + '</span></div>' +
        (g.desc ? '<div class="bd">' + SB.esc(g.desc) + '</div>' : '') +
        '</div>';
    }
    if (it.cont) {
      /* the heading is the part that gives way, never "(continued)" */
      return '<div class="cont"><b>' + sceneLabel(it.cont) + '</b>' +
        (it.cont.heading ? '<span class="ch">· ' + SB.esc(it.cont.heading) + '</span>' : '') +
        '<span class="dim cn">(continued)</span></div>';
    }
    return '<div class="srow">' +
      cols.map(function (col) { return listCellHTML(col, it.shot); }).join('') + '</div>';
  }

  function listCSS(cols, o) {
    const paper = PAPER.portrait;
    const rowH = o.listThumbs ? LIST.row : LIST.rowText;
    const lines = o.listThumbs ? 4 : 2;
    const grid = 'display:grid;grid-template-columns:' +
      cols.map(function (c) { return c.w; }).join(' ') + ';column-gap:0';
    return [
      '@page{size:portrait;margin:12mm}',
      '*{box-sizing:border-box}',
      ':root{--page-w:' + paper.w + ';--page-h:' + paper.h + '}',
      'html,body{margin:0;padding:0}',
      'body{font:' + LIST.preset.font + 'px/1.35 "Segoe UI",system-ui,sans-serif;color:#111;' +
      'background:#e9eaee;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
      '.page{width:var(--page-w);height:var(--page-h);margin:8mm auto;background:#fff;' +
      'display:flex;flex-direction:column;box-shadow:0 1px 8px rgba(0,0,0,.22);break-after:page}',
      '.page:last-child{break-after:auto}',

      /* One line, always: the page is paginated on this block being 15mm, and a
         long project name that wrapped it pushed a blank page out on Letter.
         The name is what gives way, with an ellipsis. */
      '.lhead{flex:0 0 auto;height:' + (LIST.head - 3) + 'mm;margin-bottom:3mm;display:flex;' +
      'align-items:flex-end;gap:10px;padding:0 1mm 2mm;border-bottom:2px solid #111;' +
      'white-space:nowrap;overflow:hidden}',
      '.lhead h1{flex:0 0 auto;margin:0;font-size:1.9em;line-height:1;letter-spacing:.3px}',
      '.lhead .sub{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;color:#555}',
      '.lhead .tot{flex:0 0 auto;margin-left:auto;color:#555;font-variant-numeric:tabular-nums}',

      '.thead{flex:0 0 auto;height:' + LIST.thead + 'mm;' + grid + ';align-items:center;' +
      'font-size:.78em;text-transform:uppercase;letter-spacing:.5px;color:#666;' +
      'border-bottom:1.5px solid #111}',
      '.thead>div{padding:0 1.5mm;white-space:nowrap;overflow:hidden}',

      '.lbody{flex:1 1 auto;min-height:0;overflow:hidden}',

      '.band{height:' + LIST.band + 'mm;padding:2mm 2.5mm;margin:0;overflow:hidden;' +
      'background:' + INK.meta + ';border-left:2.5mm solid #111;border-bottom:1px solid ' + INK.line + '}',
      '.bl{display:flex;align-items:baseline;gap:8px;white-space:nowrap;overflow:hidden}',
      '.sn{font-size:.8em;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:#555}',
      '.bh{font-size:1.25em;font-weight:700;overflow:hidden;text-overflow:ellipsis}',
      '.bn{margin-left:auto;color:#666;font-size:.85em}',
      '.bd{color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.6mm}',

      '.cont{height:' + LIST.cont + 'mm;display:flex;align-items:center;gap:4px;padding:0 2.5mm;' +
      'border-left:2.5mm solid ' + INK.line + ';border-bottom:1px solid ' + INK.line + ';' +
      'white-space:nowrap;overflow:hidden;color:#333}',
      '.cont b,.cont .cn{flex:0 0 auto}',
      '.cont .ch{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}',

      /* every cell is a plain block, top-aligned: a line clamp inside a flex
         item is the thing that cut text through the middle of a line before */
      '.srow{height:' + rowH + 'mm;' + grid + ';border-bottom:1px solid #e3e5e9;break-inside:avoid}',
      '.sc{min-width:0;overflow:hidden;padding:1.4mm 1.5mm}',
      '.box{display:block;width:5.5mm;height:5.5mm;border:1.5px solid #111;border-radius:1px;background:#fff}',
      '.code{font-weight:700;font-size:1.15em;line-height:5.5mm;font-variant-numeric:tabular-nums}',
      '.ty{font-size:.88em;text-transform:uppercase;letter-spacing:.4px;color:#444;line-height:1.3}',
      '.fr{padding-top:1mm;padding-bottom:0}',
      '.thumb{position:relative;width:' + LIST.frameW + 'mm;height:' + LIST.frameH + 'mm;' +
      'background:#f2f3f5;border:1px solid ' + INK.soft + ';display:flex;align-items:center;' +
      'justify-content:center;overflow:hidden}',
      '.thumb img{width:100%;height:100%;object-fit:contain;display:block}',
      '.tag{position:absolute;left:2px;bottom:2px;padding:0 3px;border-radius:2px;' +
      'background:rgba(255,255,255,.88);color:#555;font-size:6.5px;letter-spacing:.4px;text-transform:uppercase}',
      '.empty{color:#9aa0aa;font-size:8px;letter-spacing:.4px;text-transform:uppercase}',
      /* overflow-wrap: a pasted URL or one long name has no space to break
         at, and ran straight out of its column with no ellipsis */
      '.clip{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:' + lines + ';' +
      'overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere}',
      '.nt{border-left:1px solid #e3e5e9}',
      '.dim{color:#9aa0aa}',

      'footer{flex:0 0 auto;height:' + LIST.foot + 'mm;padding:3mm 1mm 0;font-size:9px;color:#666;' +
      'text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.none{flex:1 1 auto;margin:0;padding-top:6mm}',
      '@media print{body{background:#fff}.page{width:auto;height:var(--page-h);margin:0;box-shadow:none}}'
    ].join('');
  }

  function listPages(o) {
    const p = P();
    o = options(o);
    const list = cells();
    const cols = listCols(o);
    const built = paginateList(list, o);
    const pages = built.pages;
    const tot = list.length + (list.length === 1 ? ' shot' : ' shots') + ' · ' +
      built.scenes.length + (built.scenes.length === 1 ? ' scene' : ' scenes');
    const thead = '<div class="thead">' +
      cols.map(function (c) { return '<div>' + SB.esc(c.label) + '</div>'; }).join('') + '</div>';

    /* joined, not concatenated: an empty version left "Untitled · " */
    const who = [p.name || 'Untitled', p.versionName || ''].filter(Boolean)
      .map(SB.esc).join(' · ');
    const head = '<div class="lhead"><h1>Shot list</h1><span class="sub">' + who + '</span>' +
      '<span class="tot">' + tot + '</span></div>';
    const n = Math.max(pages.length, 1);
    const foot = function (i) {
      return o.footer
        ? '<footer>' + who + ' · shot list · page ' + (i + 1) + ' of ' + n + '</footer>'
        : '';
    };

    let out = pages.map(function (pg, i) {
      return '<section class="page">' + head + thead + '<div class="lbody">' +
        pg.items.map(function (it) { return listItemHTML(it, cols); }).join('') +
        '</div>' + foot(i) + '</section>';
    }).join('');
    if (!out) {
      out = '<section class="page">' + head +
        '<p class="none">Nothing to shoot — every shot is marked “no shot”.</p>' +
        foot(0) + '</section>';
    }
    return {
      html: out, css: listCSS(cols, o), count: list.length,
      scenes: built.scenes.length, sheets: Math.max(pages.length, 1)
    };
  }

  function exportPdf(o) {
    const w = window.open('', '_blank');
    if (!w) { SB.toast('Allow pop-ups for this page to export the PDF', true); return; }
    w.document.open();
    w.document.write(html(o));
    w.document.close();
  }

  SB.Pdf = {
    exportPdf: exportPdf, html: html, cells: cells,
    PRESETS: PRESETS, REF_PRESETS: REF_PRESETS, PAPER: PAPER,
    preset: preset, refPreset: refPreset,
    refCells: refCells, feedRows: feedRows, refPages: refPages, listPages: listPages,
    layout: layout, options: options
  };

})(window.SB);
