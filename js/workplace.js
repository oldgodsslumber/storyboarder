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
 *   - every ROOM (conference rooms, a private office, an open-plan floor) carries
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

  /* One entry per face of the d6. The building decides the windows and the
     view, so a suburban office park never looks out on a skyline. */
  const OFFICE_PARK = {
    label: 'suburban office park',
    text: 'a two-storey suburban office park building',
    windows: 'wide horizontal ribbon windows looking out on a car park and young trees'
  };
  const MID_RISE = {
    label: 'mid-rise city building',
    text: 'a mid-rise office building in the city',
    windows: 'tall windows in regular rows looking out on the office buildings across the street'
  };
  const TOWER = {
    label: 'glass tower',
    text: 'a glass high-rise tower, high up',
    windows: 'floor-to-ceiling glass with the city skyline below'
  };
  const WAREHOUSE = {
    label: 'converted warehouse',
    text: 'a converted brick warehouse',
    windows: 'large steel-framed factory windows looking out on a street of older brick buildings'
  };

  const TABLES = {
    building: [OFFICE_PARK, MID_RISE, MID_RISE, MID_RISE, TOWER, WAREHOUSE],
    fitout: [
      { label: 'tired', text: 'Tired and dated: scuffed paint, worn edges, a few mismatched chairs.' },
      { label: 'mid-range', text: 'Well kept and current, with mid-range office furniture.' },
      { label: 'mid-range', text: 'Well kept and current, with mid-range office furniture.' },
      { label: 'mid-range', text: 'Well kept and current, with mid-range office furniture.' },
      { label: 'mid-range', text: 'Well kept and current, with mid-range office furniture.' },
      { label: 'premium', text: 'Premium: designer furniture and high-end finishes throughout.' }
    ],
    style: [
      { label: 'early-2000s corporate', text: 'Early-2000s corporate style: beige walls, cherry-wood veneer, grey fabric upholstery.' },
      { label: 'modern neutral', text: 'Modern and neutral: white walls, light oak, grey upholstery.' },
      { label: 'modern neutral', text: 'Modern and neutral: white walls, light oak, grey upholstery.' },
      { label: 'modern neutral', text: 'Modern and neutral: white walls, light oak, grey upholstery.' },
      { label: 'warm Scandinavian', text: 'Warm Scandinavian style: pale oak, grey felt acoustic panels, plenty of green plants.' },
      { label: 'industrial', text: 'Industrial style: exposed brick, black steel, reclaimed wood.' }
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
      { label: 'carpet tile', text: 'mid-grey carpet tile' },
      { label: 'carpet tile', text: 'mid-grey carpet tile' },
      { label: 'carpet tile', text: 'mid-grey carpet tile' },
      { label: 'carpet tile', text: 'mid-grey carpet tile' },
      { label: 'wood-look vinyl', text: 'light wood-look vinyl plank' },
      { label: 'polished concrete', text: 'polished grey concrete' }
    ],
    ceiling: [
      { label: 'drop ceiling', text: 'a white drop ceiling with square LED panels' },
      { label: 'drop ceiling', text: 'a white drop ceiling with square LED panels' },
      { label: 'drop ceiling', text: 'a white drop ceiling with square LED panels' },
      { label: 'drop ceiling', text: 'a white drop ceiling with square LED panels' },
      { label: 'exposed ducts', text: 'exposed ductwork painted black, with black pendant lights' },
      { label: 'linear LEDs', text: 'a smooth white ceiling with long linear LED strips' }
    ],
    /* how many conference rooms the build starts with — changeable before Build */
    rooms: [1, 1, 1, 2, 2, 3],

    reception: [
      'A small reception desk beside the lift doors, a single visitor chair, the company name in plain letters on the wall.',
      'A reception desk with the company name on the wall behind it, two lounge chairs and a low table for visitors, a large potted plant.',
      'A reception desk with the company name on the wall behind it, two lounge chairs and a low table for visitors, a large potted plant.',
      'A reception desk with the company name on the wall behind it, two lounge chairs and a low table for visitors, a large potted plant.',
      'A reception desk with the company name on the wall behind it, two lounge chairs and a low table for visitors, a large potted plant.',
      'A large double-height lobby: a long stone reception desk, a backlit company-name wall, a seating area of designer sofas.'
    ],
    conference: [
      'A huddle room for four: a small round table, four chairs, a wall-mounted screen.',
      'A conference room for eight to ten: a long rectangular table, matching mesh-back chairs, a large wall-mounted screen with a video bar at one end, a whiteboard on the side wall.',
      'A conference room for eight to ten: a long rectangular table, matching mesh-back chairs, a large wall-mounted screen with a video bar at one end, a whiteboard on the side wall.',
      'A conference room for eight to ten: a long rectangular table, matching mesh-back chairs, a large wall-mounted screen with a video bar at one end, a whiteboard on the side wall.',
      'A conference room for eight to ten: a long rectangular table, matching mesh-back chairs, a large wall-mounted screen with a video bar at one end, a whiteboard on the side wall.',
      'A boardroom for sixteen: one long polished table, high-backed leather chairs, two large screens on the end wall.'
    ],
    walls: [
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Glass walls onto the corridor, with a frosted band at eye level.',
      'Solid painted walls and a single door.',
      'Solid painted walls and a single door.'
    ],
    office: [
      'A small interior private office with no window: a desk facing the door, one guest chair, a shelf of binders.',
      'A private office with one window: a desk facing the door, two guest chairs, a bookshelf, a few framed photos.',
      'A private office with one window: a desk facing the door, two guest chairs, a bookshelf, a few framed photos.',
      'A private office with one window: a desk facing the door, two guest chairs, a bookshelf, a few framed photos.',
      'A private office with one window: a desk facing the door, two guest chairs, a bookshelf, a few framed photos.',
      'A corner office with windows on two walls: a large desk, a small round meeting table with four chairs, a low credenza.'
    ],
    open: [
      'An open-plan floor of cubicles with chest-high fabric partitions, one desk and monitor in each.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of bench desks in clusters of four to six, two monitors on arms at each desk, low screens between facing desks.',
      'An open-plan floor of hot desks with no fixed seats, a wall of lockers, two glass phone booths and a lounge corner with sofas.'
    ]
  };

  /* rng is Math.random unless a test hands in its own. */
  function die(n, rng) { return Math.min(n, 1 + Math.floor((rng || Math.random)() * n)); }
  function d6(rng) { return die(6, rng); }

  const SITE_TRAITS = ['building', 'fitout', 'style', 'accent', 'floor', 'ceiling'];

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
    return site;
  }

  function pickOf(trait, dice) { return TABLES[trait][dice[trait] - 1]; }

  /* The building, written once: what every room in it shares. */
  function sharedText(site) {
    const d = site.dice;
    const b = pickOf('building', d);
    return 'Part of the ' + site.company + ' offices, in ' + b.text + '. ' +
      pickOf('fitout', d).text + ' ' + pickOf('style', d).text + ' ' +
      'Accent colour ' + pickOf('accent', d).text + ', on chairs, a feature wall and the signage. ' +
      'Floor of ' + pickOf('floor', d).text + '; ' + pickOf('ceiling', d).text + '. ' +
      'Windows: ' + b.windows + '.';
  }

  function summary(site) {
    const d = site.dice;
    return SITE_TRAITS.map(function (k) { return pickOf(k, d).label; }).join(' · ');
  }

  /* What Build makes, before it is made: one entry per card. */
  function plan(site, opts, rng) {
    opts = opts || {};
    /* the first word that is not an article: "The Acme Group" is Acme, not The */
    const words = site.company.split(/\s+/).filter(Boolean);
    const short = words.filter(function (w) { return !/^(the|a|an)$/i.test(w); })[0] || words[0] || 'Office';
    const n = Math.max(0, Math.min(3, opts.conference == null ? TABLES.rooms[site.dice.rooms - 1] : opts.conference));
    const out = [{
      role: 'reception', name: short + ' reception',
      description: TABLES.reception[d6(rng) - 1]
    }];
    for (let i = 0; i < n; i++) {
      out.push({
        role: 'conference', name: short + ' conference room' + (n > 1 ? ' ' + 'ABC'.charAt(i) : ''),
        description: TABLES.conference[d6(rng) - 1] + ' ' + TABLES.walls[d6(rng) - 1]
      });
    }
    if (opts.office !== false) {
      out.push({ role: 'office', name: short + ' private office', description: TABLES.office[d6(rng) - 1] });
    }
    if (opts.open !== false) {
      out.push({ role: 'open', name: short + ' open office', description: TABLES.open[d6(rng) - 1] });
    }
    return out;
  }

  /* Make the cards. `shared` is the building text as it stood when Build was
     pressed — the user may have edited it in the popover. */
  function build(p, site, opts, rng) {
    const cards = plan(site, opts, rng);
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
      const short = cards[0].name.replace(/ reception$/, '');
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
        per.site = { company: site.company, shared: shared, dice: Object.assign({}, site.dice) };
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
    TABLES: TABLES, WORD1: WORD1, WORD2: WORD2, SITE_TRAITS: SITE_TRAITS,
    rollSite: rollSite, reroll: reroll, sharedText: sharedText, summary: summary,
    plan: plan, build: build
  };

})(window.SB);
