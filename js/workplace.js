/* workplace.js — "Build a workplace": one roll makes a whole office.
 *
 * Dice, not a model — the same idea as "roll a person" (personas.js). A d6 per
 * trait, the middle faces heavy, so most rolls are the everyday office: a
 * mid-rise building, a well-kept mid-range fit-out, modern neutral finishes.
 *
 * What it makes is ordinary Location subjects, so tagging, casting, reference
 * images and every export keep working untouched:
 *
 *   - the RECEPTION is the main location. It carries `site` — the company and
 *     the building's shared description (floor, ceiling, palette, windows).
 *   - every ROOM (conference rooms, huddle spaces, executive and private
 *     offices, open-plan floors — see ROOMS) carries
 *     `siteId` pointing at the reception, and only its own description.
 *
 * SB.Personas.describe() joins the two whenever a description is read for a
 * prompt, so editing the building once changes every room's next prompt. The
 * shared text is stored as text, not as dice: once built, it is the user's to
 * edit, and nothing re-derives it.
 *
 * Company names come from the Modern Roll Tables' megacorp table (13, words 1
 * and 2) in D:\claudecode\STA CL\Modern_Roll_Tables_1803_1042.docx.
 */
(function (SB) {
  'use strict';

  const WORD1 = ['Axiom', 'Synth', 'Vector', 'Nexus', 'Apex', 'Stratos', 'Veridian', 'Omnex', 'Helix', 'Praxis',
    'Zenith', 'Solaris', 'Arctec', 'Myriad', 'Kronos', 'Hyperion', 'Echelon', 'Parallax', 'Tectum', 'Vantage',
    'Orion', 'Cipher', 'Quantum', 'Pragma', 'Veritas', 'Alliant', 'Centurion', 'Monolith', 'Astral', 'Crucible',
    'Meridian', 'Revenant', 'Seraph', 'Oberon', 'Trinova', 'Kestrel', 'Fulcrum', 'Archon', 'Hegemony'];
  const WORD2 = ['Systems', 'Dynamics', 'Industries', 'Solutions', 'Technologies', 'Holdings', 'Capital',
    'Enterprises', 'Resources', 'Global', 'Ventures', 'Partners', 'Collective', 'Consolidated', 'Integrated',
    'International', 'Worldwide', 'Networks', 'Infrastructure', 'Logistics', 'Operations', 'Platforms',
    'Applications', 'Analytics', 'Innovations', 'Strategies', 'Investments', 'Properties', 'Development',
    'Services', 'Manufacturing', 'Distribution', 'Communications', 'Security', 'Defense', 'Energy', 'Financial',
    'Medical', 'Aerospace', 'Environmental'];

  /* One entry per face of the d6. The building decides the kind of windows
     and its own face from the street; the SETTING decides what is outside. */
  const OFFICE_PARK = {
    label: 'low-rise',
    text: 'a low two-storey office building',
    windows: 'wide horizontal ribbon windows',
    outside: 'A low two-storey office building of pale cladding and long bands of tinted windows.'
  };
  const MID_RISE = {
    label: 'mid-rise',
    text: 'a mid-rise office building',
    windows: 'tall windows in regular rows',
    outside: 'A mid-rise office building of pale stone with tall windows in regular rows.'
  };
  const TOWER = {
    label: 'glass tower',
    text: 'a glass high-rise tower',
    windows: 'floor-to-ceiling glass, high up,',
    high: true,
    outside: 'A glass high-rise office tower rising above the street.'
  };
  const WAREHOUSE = {
    label: 'converted warehouse',
    text: 'a converted brick warehouse',
    windows: 'large steel-framed factory windows',
    outside: 'A handsomely restored brick warehouse converted to offices, with large black steel-framed windows.'
  };

  /* Where the building stands: what every window looks out on, and what an
     exterior shot shows around it. `below` is the view from a tower. */
  const DOWNTOWN = {
    label: 'downtown',
    text: 'downtown, among the skyscrapers',
    view: 'the glass and steel skyscrapers across the street',
    below: 'the downtown skyscrapers and the streets far below',
    outside: 'A busy downtown street lined with glass and steel skyscrapers, traffic on the road and people on the pavement.'
  };
  const TOWN = {
    label: 'medium-sized town',
    text: 'in a medium-sized town',
    view: 'a main street of three- and four-storey brick buildings, shopfronts and street trees',
    below: 'the low rooftops of a medium-sized town, green hills beyond',
    outside: 'A main street in a medium-sized town: low brick and stone buildings, shopfronts, street trees, a few parked cars.'
  };
  const CAMPUS = {
    label: 'campus',
    text: 'on a landscaped corporate campus',
    view: 'lawns, mature trees and other low buildings in the distance',
    below: 'a green campus of lawns, trees and scattered low buildings',
    outside: 'A landscaped corporate campus: lawns, mature trees and footpaths, other office buildings in the distance, a quiet loop road.'
  };

  const TABLES = {
    building: [OFFICE_PARK, MID_RISE, MID_RISE, MID_RISE, TOWER, WAREHOUSE],
    setting: [DOWNTOWN, DOWNTOWN, TOWN, TOWN, CAMPUS, CAMPUS],
    /* The floor is a healthy, established client: every face reads as a
       business doing well — the middle is polished and current, the top is
       designer. Nothing tired, dated, cramped or worn (2026-12-02: a roll
       of "worn wooden desks" did not look like anyone we would film for). */
    fitout: [
      { label: 'established', text: 'Well kept and established: quality furniture, solid materials, nothing flashy.' },
      { label: 'polished', text: 'Polished and current: quality contemporary furniture, ergonomic mesh chairs, clean finishes.' },
      { label: 'polished', text: 'Polished and current: quality contemporary furniture, ergonomic mesh chairs, clean finishes.' },
      { label: 'polished', text: 'Polished and current: quality contemporary furniture, ergonomic mesh chairs, clean finishes.' },
      { label: 'upscale', text: 'Upscale: designer pieces, stone and wood finishes, carefully planned lighting.' },
      { label: 'premium', text: 'Premium: designer furniture and high-end finishes throughout.' }
    ],
    style: [
      { label: 'classic corporate', text: 'Classic corporate style: warm walnut, cream walls, charcoal upholstery, brushed-steel details.' },
      { label: 'modern neutral', text: 'Modern and neutral: white walls, light oak, grey upholstery.' },
      { label: 'modern neutral', text: 'Modern and neutral: white walls, light oak, grey upholstery.' },
      { label: 'modern neutral', text: 'Modern and neutral: white walls, light oak, grey upholstery.' },
      { label: 'warm Scandinavian', text: 'Warm Scandinavian style: pale oak, grey felt acoustic panels, plenty of green plants.' },
      { label: 'industrial', text: 'Refined industrial style: exposed brick, black steel, warm oak, tan leather.' }
    ],
    accent: [
      { label: 'navy blue', text: 'navy blue' },
      { label: 'teal', text: 'teal' },
      { label: 'forest green', text: 'forest green' },
      { label: 'burnt orange', text: 'burnt orange' },
      { label: 'deep red', text: 'deep red' },
      { label: 'mustard yellow', text: 'mustard yellow' }
    ],
    floor: [
      { label: 'carpet tile', text: 'charcoal carpet tile' },
      { label: 'carpet tile', text: 'charcoal carpet tile' },
      { label: 'carpet tile', text: 'charcoal carpet tile' },
      { label: 'oak plank', text: 'wide light-oak plank' },
      { label: 'polished concrete', text: 'polished grey concrete' },
      { label: 'stone tile', text: 'large pale stone tiles' }
    ],
    ceiling: [
      { label: 'recessed lights', text: 'a clean white ceiling with recessed downlights' },
      { label: 'recessed lights', text: 'a clean white ceiling with recessed downlights' },
      { label: 'linear LEDs', text: 'a smooth white ceiling with long linear LED strips' },
      { label: 'linear LEDs', text: 'a smooth white ceiling with long linear LED strips' },
      { label: 'exposed ducts', text: 'exposed ductwork painted black, with black pendant lights' },
      { label: 'wood slats', text: 'a warm wood-slat acoustic ceiling with integrated lighting' }
    ],
    /* how many conference rooms the build starts with — changeable before Build */
    rooms: [1, 1, 1, 2, 2, 3],

    reception: [
      'A compact, well-appointed reception: a sleek desk, two designer chairs, the company logo lit on the wall behind.',
      'A reception desk in front of an illuminated company-logo wall, a pair of lounge chairs and a low table for visitors, large potted plants.',
      'A reception desk in front of an illuminated company-logo wall, a pair of lounge chairs and a low table for visitors, large potted plants.',
      'A reception desk in front of an illuminated company-logo wall, a pair of lounge chairs and a low table for visitors, large potted plants.',
      'A spacious reception: a long reception desk, the company logo on a feature wall, a seating area with a sofa and armchairs, a coffee table with magazines.',
      'A large double-height lobby: a long stone reception desk, a backlit company-name wall, a seating area of designer sofas.'
    ],
    conference: [
      'A conference room for six: a rectangular wooden table, six upholstered chairs, a large wall-mounted screen with a video bar.',
      'A conference room for eight to ten: a long rectangular table, matching mesh-back chairs, a large wall-mounted screen with a video bar at one end, a whiteboard on the side wall.',
      'A conference room for eight to ten: a long rectangular table, matching mesh-back chairs, a large wall-mounted screen with a video bar at one end, a whiteboard on the side wall.',
      'A conference room for eight to ten: a long rectangular table, matching mesh-back chairs, a large wall-mounted screen with a video bar at one end, a whiteboard on the side wall.',
      'A conference room for twelve: a long polished table, high-backed chairs, a large screen with a video bar, a glass writing wall.',
      'A boardroom for sixteen: one long polished table, high-backed leather chairs, two large screens on the end wall.'
    ],
    walls: [
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Solid walls with a fabric acoustic panel, and a glass door.',
      'Solid walls with a fabric acoustic panel, and a glass door.'
    ],
    office: [
      'A private office with a glass front onto the floor: a clean wooden desk, a high-backed ergonomic chair, two guest chairs, a slim bookshelf.',
      'A private office with one window: a wooden desk facing the door, a high-backed ergonomic chair, two upholstered guest chairs, a bookshelf, a framed print.',
      'A private office with one window: a wooden desk facing the door, a high-backed ergonomic chair, two upholstered guest chairs, a bookshelf, a framed print.',
      'A private office with one window: a wooden desk facing the door, a high-backed ergonomic chair, two upholstered guest chairs, a bookshelf, a framed print.',
      'A private office with one window: a wooden desk facing the door, a high-backed ergonomic chair, two upholstered guest chairs, a bookshelf, a framed print.',
      'A generous private office with a window: a height-adjustable desk, an ergonomic chair, a small round table with two chairs, a tall plant.'
    ],
    huddle: [
      'A huddle room for four: a small round table, four upholstered chairs, a wall-mounted screen.',
      'A huddle room for four: a small round table, four upholstered chairs, a wall-mounted screen.',
      'A huddle room for four: a small round table, four upholstered chairs, a wall-mounted screen.',
      'A huddle room for four: a small round table, four upholstered chairs, a wall-mounted screen.',
      'An open huddle nook off the main floor: a high table, four stools, a wall-mounted screen, felt acoustic panels.',
      'A soft-seating huddle space: two small sofas facing each other, a low table, a screen on a rolling stand.'
    ],
    exec: [
      'An executive office with one large window: a wide walnut desk, a high-backed leather chair, two guest chairs, a bookshelf.',
      'A corner executive office with windows on two walls: a large desk, a high-backed leather chair, a small round meeting table with four chairs, a low credenza.',
      'A corner executive office with windows on two walls: a large desk, a high-backed leather chair, a small round meeting table with four chairs, a low credenza.',
      'A corner executive office with windows on two walls: a large desk, a high-backed leather chair, a small round meeting table with four chairs, a low credenza.',
      'A corner executive office with windows on two walls: a large desk, a high-backed leather chair, a small round meeting table with four chairs, a low credenza.',
      'A large corner executive suite: a broad desk in front of floor-to-ceiling windows, a leather sofa and armchairs around a coffee table, a sideboard with a few awards.'
    ],
    open: [
      'An open-plan floor of workstations with low frosted-glass dividers, height-adjustable desks, two monitors at each.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of hot desks with no fixed seats, a wall of lockers, two glass phone booths and a lounge corner with sofas.'
    ]
  };

  /* The rooms a workplace can hold, in the order they are listed and built.
     `def` is how many Build starts with (conference is rolled: TABLES.rooms);
     `walls` adds a glass-or-solid roll for rooms with a door onto a corridor. */
  const ROOMS = [
    { role: 'conference', label: 'Conference rooms', one: 'conference room', name: 'conference room', max: 3, walls: true },
    { role: 'huddle', label: 'Huddle spaces', one: 'huddle space', name: 'huddle space', max: 3, def: 1 },
    { role: 'exec', label: 'Executive offices', one: 'executive office', name: 'executive office', max: 3, def: 1 },
    { role: 'office', label: 'Private offices', one: 'private office', name: 'private office', max: 3, def: 1 },
    { role: 'open', label: 'Open offices', one: 'open office', name: 'open office', max: 2, def: 1 },
    /* outside, not in: it does not take the building's indoor text */
    { role: 'exterior', label: 'Exteriors', one: 'exterior', name: 'exterior', max: 2, def: 1, outside: true }
  ];
  function room(role) { return ROOMS.filter(function (r) { return r.role === role; })[0] || null; }

  /* rng is Math.random unless a test hands in its own. */
  function die(n, rng) { return Math.min(n, 1 + Math.floor((rng || Math.random)() * n)); }
  function d6(rng) { return die(6, rng); }

  const SITE_TRAITS = ['building', 'setting', 'fitout', 'style', 'accent', 'floor', 'ceiling'];

  function company(rng) {
    return WORD1[die(WORD1.length, rng) - 1] + ' ' + WORD2[die(WORD2.length, rng) - 1];
  }

  /* The dice for the building. Each trait can be re-rolled alone. */
  function rollSite(rng) {
    const dice = {};
    SITE_TRAITS.forEach(function (k) { dice[k] = d6(rng); });
    dice.rooms = d6(rng);
    return { company: company(rng), dice: dice };
  }
  function reroll(site, trait, rng) {
    if (trait === 'company') site.company = company(rng);
    else site.dice[trait] = d6(rng);
    if (trait === 'accent') delete site.accent;
    return site;
  }

  /* Set a trait by hand: `face` is a die face, 1–6. */
  function setTrait(site, trait, face) {
    site.dice[trait] = Math.max(1, Math.min(6, face | 0));
    if (trait === 'accent') delete site.accent;
    return site;
  }

  /* The distinct choices for a trait, in table order — a table repeats a face
     to weight it, and a list should name it once. [{ face, label }] */
  function choices(trait) {
    const seen = {};
    const out = [];
    TABLES[trait].forEach(function (f, i) {
      if (seen[f.label]) return;
      seen[f.label] = 1;
      out.push({ face: i + 1, label: f.label });
    });
    return out;
  }
  /* the face a choice list shows for the die as rolled: the first with its label */
  function faceOf(trait, dice) {
    const lab = pickOf(trait, dice).label;
    return choices(trait).filter(function (c) { return c.label === lab; })[0].face;
  }

  /* A typed accent colour ("sage green", "Pantone 2945") wins over the die. One
     of the list's own names is the die again, so it re-rolls like one. */
  function setAccent(site, text) {
    const t = String(text || '').trim();
    const hit = TABLES.accent.map(function (f, i) { return { f: f, face: i + 1 }; })
      .filter(function (x) { return x.f.label.toLowerCase() === t.toLowerCase(); })[0];
    if (hit) { site.dice.accent = hit.face; delete site.accent; }
    else if (t) site.accent = t;
    else delete site.accent;
    return site;
  }
  function accentOf(site) {
    return (site && site.accent) || pickOf('accent', site && site.dice).text;
  }

  /* a site built before a trait existed reads that trait's middle face */
  function pickOf(trait, dice) { return TABLES[trait][((dice && dice[trait]) || 3) - 1]; }

  /* "the Acme Group", but "The Acme Group" as typed, not "the The Acme Group" */
  function theCo(company) { return /^the\s/i.test(company) ? company : 'the ' + company; }

  /* The building, written once: what every room in it shares. */
  function sharedText(site) {
    const d = site.dice;
    const b = pickOf('building', d);
    const at = pickOf('setting', d);
    return 'Part of ' + theCo(site.company) + ' offices, in ' + b.text + ' ' + at.text + '. ' +
      pickOf('fitout', d).text + ' ' + pickOf('style', d).text + ' ' +
      'Accent colour ' + accentOf(site) + ', on chairs, a feature wall and the signage. ' +
      'Floor of ' + pickOf('floor', d).text + '; ' + pickOf('ceiling', d).text + '. ' +
      'Windows: ' + b.windows + (b.high ? ' looking down on ' + at.below : ' looking out on ' + at.view) + '.';
  }

  /* The outside of the building, for an establishing shot. Floors and ceilings
     are no use out here, so it is written from the building and the setting
     only. Those are read from the building TEXT when it names them — the text
     is the user's (edited before Build, or later), and a site built before
     settings existed has no setting die — and from the dice when it does not. */
  function readOutside(site, shared) {
    const d = Object.assign({}, site.dice);
    const t = String(shared == null ? '' : shared).toLowerCase();
    if (t) {
      const bld = /warehouse/.test(t) ? 6 : /high-rise|tower/.test(t) ? 5 : /mid-rise/.test(t) ? 2
        : /two-storey|two-story|low-rise|office park/.test(t) ? 1 : 0;
      const set = /downtown|skyscraper|skyline|in the city/.test(t) ? 1
        : /campus|suburban/.test(t) ? 5 : /\btown\b/.test(t) ? 3 : 0;
      if (bld) d.building = bld;
      if (set) d.setting = set;
    }
    return d;
  }
  function exteriorText(site, shared) {
    const d = readOutside(site, shared);
    return pickOf('setting', d).outside + ' ' + pickOf('building', d).outside +
      ' A sign with ' + theCo(site.company) + ' name by the entrance.';
  }

  function summary(site) {
    const d = site.dice;
    return SITE_TRAITS.map(function (k) { return k === 'accent' ? accentOf(site) : pickOf(k, d).label; }).join(' · ');
  }

  /* The company's short name: the first word that is not an article —
     "The Acme Group" is Acme, not The. */
  function shortName(company) {
    const words = String(company || '').split(/\s+/).filter(Boolean);
    return words.filter(function (w) { return !/^(the|a|an)$/i.test(w); })[0] || words[0] || 'Office';
  }

  /* How many of a room Build makes. A number is a count; true/false (the old
     tick boxes) mean the default or none. */
  function countOf(site, r, opts) {
    const v = opts[r.role];
    let n = typeof v === 'number' ? v : v === false ? 0
      : r.role === 'conference' ? TABLES.rooms[site.dice.rooms - 1] : r.def;
    if (v === true && !n) n = 1;
    return Math.max(0, Math.min(r.max, n | 0));
  }

  function roomText(r, rng, site, shared) {
    if (r.outside) return exteriorText(site, shared);
    return TABLES[r.role][d6(rng) - 1] + (r.walls ? ' ' + TABLES.walls[d6(rng) - 1] : '');
  }

  /* What Build makes, before it is made: one entry per card. */
  function plan(site, opts, rng) {
    opts = opts || {};
    const short = shortName(site.company);
    const out = [{
      role: 'reception', name: short + ' reception',
      description: TABLES.reception[d6(rng) - 1]
    }];
    ROOMS.forEach(function (r) {
      const n = countOf(site, r, opts);
      for (let i = 0; i < n; i++) {
        out.push({
          role: r.role, name: short + ' ' + r.name + (n > 1 ? ' ' + 'ABCDEFGH'.charAt(i) : ''),
          description: roomText(r, rng, site, opts.shared)
        });
      }
    });
    return out;
  }

  /* One more room, added later from the main location's card. Rolled the
     same way, named after the company, never repeating a name on the board.
     `blank` leaves the description empty, for the user to write. */
  function addRoom(p, home, role, rng, blank) {
    const r = room(role);
    if (!r || !home || !home.site) return null;
    const taken = {};
    SB.Personas.all(p).forEach(function (x) { taken[String(x.name || '').toLowerCase()] = 1; });
    /* The name the workplace was built under: Build may have used the full
       company name or a number to keep clear of another workplace, and a room
       added later must carry the same, or it reads as the other company's. */
    const st = stemOf(home);
    const base = st.stem + ' ' + r.name;
    let name = base + st.tag;
    if (taken[name.toLowerCase()] || taken[(base + ' A' + st.tag).toLowerCase()]) {
      for (let i = 1; ; i++) {
        name = base + ' ' + (i < 26 ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.charAt(i) : i + 1) + st.tag;
        if (!taken[name.toLowerCase()]) break;
      }
    }
    const per = SB.Personas.add(p, { kind: 'place', name: name,
      description: blank ? '' : roomText(r, rng, home.site, home.site.shared) });
    per.siteId = home.id;
    per.siteRole = r.role;
    return per;
  }

  /* What a workplace's cards are named after: stored at Build; for an older
     one, read off the reception's name; failing both, the company. */
  function stemOf(home) {
    const s = home.site || {};
    if (s.stem) return { stem: s.stem, tag: s.tag || '' };
    const m = /^(.*\S) reception( \d+)?$/.exec(String(home.name || ''));
    if (m) return { stem: m[1], tag: m[2] || '' };
    return { stem: shortName(s.company), tag: '' };
  }

  function countIn(p, home, role) {
    return SB.Personas.roomsOf(p, home).filter(function (x) { return x.siteRole === role; }).length;
  }

  /* One of every kind of room, rolled — skipping any kind already at its
     limit (the same limits as Build's counts). */
  function addAll(p, home, rng) {
    if (!home || !home.site) return [];
    return ROOMS.filter(function (r) { return countIn(p, home, r.role) < r.max; })
      .map(function (r) { return addRoom(p, home, r.role, rng); });
  }

  /* The main locations on a board: the places that hold a building. */
  function roots(p) {
    return SB.Personas.all(p).filter(function (x) { return x.site && SB.Personas.siteOf(p, x) === x; });
  }

  /* Put a location made by hand under a main location. Its own description
     stays as written; the building is added on top whenever it is read. A
     main location cannot go under another, and only places join. */
  function join(p, per, home, role) {
    if (!per || !home || per === home || per.site || !home.site) return false;
    if (SB.Personas.siteOf(p, home) !== home) return false;
    if ((SB.Personas.kindOf ? SB.Personas.kindOf(per).id : per.kind) !== 'place') return false;
    /* Detached once (or its old reception deleted), it carries a building
       written into its own text; the building it joins is added on top again,
       so that copy comes out — as long as it is still the tail, untouched. */
    const d = String(per.description || '').trim();
    [per.bakedShared, home.site.shared].some(function (b) {
      b = String(b || '').trim();
      if (!b || d.length <= b.length || d.slice(-b.length) !== b) return false;
      per.description = d.slice(0, d.length - b.length).trim();
      return true;
    });
    delete per.bakedShared;
    per.siteId = home.id;
    if (role && room(role)) per.siteRole = role; else delete per.siteRole;
    SB.Personas.touch(per);
    return true;
  }

  /* Make the cards. `shared` is the building text as it stood when Build was
     pressed — the user may have edited it in the popover. */
  function build(p, site, opts, rng) {
    const cards = plan(site, Object.assign({}, opts, {
      shared: opts && opts.shared != null ? opts.shared : null }), rng);
    /* An emptied box is an answer: only a building never shown is rolled. */
    const shared = String(opts && opts.shared != null ? opts.shared : sharedText(site)).trim();
    /* Names must not collide with anything already on the board — two
       companies sharing a first word gave two "Arctec reception"s, and
       @-mentions and "Same building as …" cannot tell those apart. First try
       the full company name, then a number. */
    const taken = {};
    SB.Personas.all(p).forEach(function (x) { taken[String(x.name || '').toLowerCase()] = 1; });
    const clash = function (list) {
      return list.some(function (c) { return taken[c.name.toLowerCase()]; });
    };
    if (clash(cards)) {
      const short = shortName(site.company);
      cards.forEach(function (c) { c.name = site.company + c.name.slice(short.length); });
      for (let n = 2; clash(cards); n++) {
        cards.forEach(function (c) { c.name = c.name.replace(/( \d+)?$/, ' ' + n); });
      }
    }
    const made = [];
    let home = null;
    cards.forEach(function (c) {
      const per = SB.Personas.add(p, { kind: 'place', name: c.name, description: c.description });
      if (c.role === 'reception') {
        const m = /^(.*\S) reception( \d+)?$/.exec(c.name);
        per.site = { company: site.company, shared: shared, dice: Object.assign({}, site.dice),
          stem: m ? m[1] : shortName(site.company), tag: m && m[2] ? m[2] : '' };
        if (site.accent) per.site.accent = site.accent;      // never an undefined key on stored state
        home = per;
      } else {
        per.siteId = home.id;
      }
      per.siteRole = c.role;
      made.push(per);
    });
    return made;
  }

  SB.Workplace = {
    TABLES: TABLES, WORD1: WORD1, WORD2: WORD2, SITE_TRAITS: SITE_TRAITS, ROOMS: ROOMS,
    room: room, rollSite: rollSite, reroll: reroll, setTrait: setTrait, choices: choices, faceOf: faceOf,
    setAccent: setAccent, accentOf: accentOf, sharedText: sharedText, exteriorText: exteriorText,
    summary: summary,
    plan: plan, build: build, addRoom: addRoom, addAll: addAll, countIn: countIn, stemOf: stemOf, roots: roots, join: join, countOf: countOf
  };

})(window.SB);
