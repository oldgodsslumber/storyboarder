/* coverage.js — turn a scene description into a short run of shots.
 *
 * Two scene-level calls to the writer model, both single-shot:
 *   generate() — the description becomes 2-3 consecutive beats of one moment
 *   rewrite()  — a rough description becomes a shootable one
 *
 * Coverage, not invention: everything returned has to be traceable to what the
 * user already wrote.
 *
 * Descriptions are PLAIN ENGLISH — what a director would say to a crew, not a
 * prompt. Nobody's appearance or wardrobe belongs in them. Continuity lives on
 * the cards instead: generate resolves the people it uses against the project's
 * personas (minting one when the scene needs somebody nobody has cast yet) and
 * pins their ids to every shot. prompts.js then hands the full cast block to
 * the prompt writer for each shot on its own — personas.js:block() — so the
 * text never has to carry the wardrobe itself.
 */
(function (SB) {
  'use strict';

  const MIN = 2, MAX = 4;

  /* ---------- shot types ---------- */

  /* The card's type dropdown only offers p.settings.shotTypes, so a returned
   * type has to land on one of them or the card would show a value it cannot
   * re-select. */
  const ALIASES = [
    [/(^|\b)(ecu|xcu)\b|extreme close|macro/, ['extreme close', 'close']],
    [/(^|\b)ots\b|over.the.shoulder/, ['over the shoulder', 'medium']],
    [/(^|\b)cu\b|close.?up|tight/, ['close', 'medium']],
    [/insert|detail|hands?\b|object/, ['insert', 'close']],
    [/cutaway|b.?roll/, ['cutaway', 'insert']],
    [/(^|\b)(ws|ews)\b|wide|establish|master shot|landscape/, ['wide', 'medium']],
    [/two.?shot/, ['two shot', 'medium']],
    [/(^|\b)(ms|mcu)\b|medium|mid\b|waist/, ['medium', 'wide']],
    [/pov|point of view/, ['pov', 'close']],
    [/screen|ui\b|monitor|laptop capture/, ['screen capture', 'insert']],
    [/talking head|interview|piece to camera/, ['talking head', 'medium']]
  ];

  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim(); }

  function matchType(p, raw) {
    const types = (p.settings && p.settings.shotTypes) || [];
    if (!types.length) return String(raw || '');
    const want = norm(raw);
    if (!want) return types[0];

    let hit = types.filter(function (t) { return norm(t) === want; })[0];
    if (hit) return hit;
    hit = types.filter(function (t) { return want.indexOf(norm(t)) >= 0; })[0];
    if (hit) return hit;
    /* Short abbreviations are left to the alias table below — "CU" is inside
     * "cutaway", and matching it there would be wrong every time. */
    if (want.length >= 4) {
      hit = types.filter(function (t) { return norm(t).indexOf(want) >= 0; })[0];
      if (hit) return hit;
    }

    /* "ECU on the hands" is a real answer from a model that has never seen this
     * project's list — read the intent, then take the closest thing offered. */
    for (let i = 0; i < ALIASES.length; i++) {
      if (!ALIASES[i][0].test(want)) continue;
      const prefs = ALIASES[i][1];
      for (let j = 0; j < prefs.length; j++) {
        hit = types.filter(function (t) { return norm(t).indexOf(prefs[j]) >= 0; })[0];
        if (hit) return hit;
      }
    }
    return types[0];
  }

  /* ---------- context for the call ---------- */

  /* A scene's own claim is a statement of what it covers; stitching its shots'
   * windows together is a guess derived from them. Prefer the claim — and in
   * the case this feature exists for, a scene with no shots yet, it is the only
   * script there is. Preferred, not unioned: shot ranges usually sit inside the
   * claimed stretch, so concatenating would send the model the same text twice. */
  function sceneScript(p, sc) {
    const sw = SB.Model.windowForScene(p, sc);
    if (sw) {
      const t = (sw.doc.text || '').slice(sw.from, sw.to).replace(/\s+/g, ' ').trim();
      if (t) return t;
    }
    const bits = [];
    sc.shots.forEach(function (sh) {
      const w = SB.Model.windowFor(p, sh);
      const t = (w.doc.text || '').slice(w.from, w.to).replace(/\s+/g, ' ').trim();
      if (t && bits.indexOf(t) < 0) bits.push(t);
    });
    return bits.join(' ');
  }

  function existingShots(p, sc) {
    return sc.shots.map(function (sh) { return { sh: sh, t: SB.Refs.text(p, sh) }; })
      .filter(function (x) { return x.t.trim(); })
      .map(function (x) {
        return '- ' + (x.sh.type || 'shot') + ': ' +
          x.t.replace(/\s+/g, ' ').trim().slice(0, 200);
      });
  }

  /* Personas already on this scene's cards. Whoever is here is who the scene is
   * already about — the writer is told to reuse them before anyone else. */
  function castFor(p, sc) {
    const seen = {}, out = [];
    sc.shots.forEach(function (sh) {
      (sh.personaIds || []).forEach(function (id) {
        if (seen[id]) return;
        seen[id] = 1;
        const per = SB.Personas.find(p, id);
        if (per) out.push(per);
      });
    });
    return out;
  }

  function isPerson(per) { return SB.Personas.kindOf(per).id === 'person'; }

  /* The people this scene MENTIONS — the only ones a run may reuse. Everyone
   * else it needs is new, however well somebody on the board would fit: left
   * to the writer's judgement of "fits", the same board reused a person on one
   * run and invented a stranger on the next.
   *
   * Mentioned is: an @ mark in the description; the name written plainly in
   * the description, heading, claimed script or note (older scenes and
   * scripts have no marks); or already cast on one of this scene's cards,
   * because more shots of a scene with Nat in it are still shots of Nat.
   * People only — places and things are reused whenever the scene uses them. */
  function mentionedCast(p, sc, note) {
    const out = [];
    const take = function (per) {
      if (per && isPerson(per) && out.indexOf(per) < 0) out.push(per);
    };
    castFor(p, sc).forEach(take);
    SB.Refs.parse(p, sc.description || '').forEach(function (m) {
      if (m.kind === 'subject') take(m.target.subject);
    });
    const text = [SB.Refs.plain(p, sc.description || ''), sc.heading || '',
      sceneScript(p, sc), note || ''].join('\n');
    SB.Refs.unlinked(p, text).forEach(function (h) { take(SB.Personas.find(p, h.id)); });
    return out;
  }

  /* Names are how the writer addresses a persona, so matching is by name and
   * has to survive "Ops Lead" vs "ops lead." */
  /* Digits count: "Barista 2" is a different person from "Barista", and a key
     that dropped them made every free name look taken. */
  function nameKey(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /* A new person's handle, clear of every name on the board and in this run:
   * cards link to subjects by name, so two called "Barista" is one too many. */
  function freeName(p, nm, used) {
    const clash = function (n) {
      return !!findByName(p, n) || used.indexOf(nameKey(n)) >= 0;
    };
    if (!clash(nm)) return nm;
    let i = 2;
    while (clash(nm + ' ' + i)) i++;
    return nm + ' ' + i;
  }

  function findByName(p, name) {
    const want = nameKey(name);
    if (!want) return null;
    return SB.Personas.all(p).filter(function (per) {
      return nameKey(per.name) === want;
    })[0] || null;
  }

  function neighbours(p, idx) {
    const lines = [];
    const prev = p.scenes[idx - 1], next = p.scenes[idx + 1];
    if (prev) lines.push('The scene before this one: ' + (prev.heading || '(untitled)'));
    if (next) lines.push('The scene after this one: ' + (next.heading || '(untitled)'));
    return lines;
  }

  function sceneOf(p, sceneId) {
    const f = SB.Model.findScene(p, sceneId);
    if (!f) throw new Error('That scene is gone');
    return f;
  }

  function needKey() {
    const prov = SB.Providers.active();
    return prov.ready() ? null : new Error(prov.notReady());
  }

  /* ---------- generate shots ---------- */

  const GEN_SCHEMA = {
    type: 'OBJECT',
    properties: {
      cast: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            description: { type: 'STRING' },
            imagePrompt: { type: 'STRING' }
          },
          required: ['name', 'description']
        }
      },
      shots: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            beat: { type: 'STRING' },
            type: { type: 'STRING' },
            description: { type: 'STRING' },
            cast: { type: 'ARRAY', items: { type: 'STRING' } }
          },
          required: ['beat', 'type', 'description']
        }
      }
    },
    required: ['shots']
  };

  function countLine(n) {
    if (n) {
      return 'Return exactly ' + n + ' shots.';
    }
    return 'Return 2 or 3 shots — 2 when the description is a single continuous action, ' +
      '3 when there is a clear before and after. Never more than 3.';
  }

  function framingLine(n) {
    if (n === 2) return 'Both shots are tight. No wide shot in a two-shot sequence.';
    return 'Most shots are tight — close-up, extreme close-up, or an insert on hands, ' +
      'a face, an object, a screen. Exactly ONE of them is wider, used for rhythm and to ' +
      'place the action in its setting. If you return 2 shots, both are tight.';
  }

  /* cast: the people the scene mentions, the only ones to reuse. taken: every
   * other person's name, which a new person must not be given. things: the
   * board's places and things. */
  function buildGenPrompt(p, sc, idx, n, note, cast, taken, things) {
    const script = sceneScript(p, sc);
    const already = existingShots(p, sc);
    const types = (p.settings.shotTypes || []).join(', ');

    const lines = [
      'You are boarding one short scene of a video. Break the scene description below ' +
      'into a run of consecutive storyboard shots.',
      '',
      countLine(n),
      '',
      'HOW THE SEQUENCE MUST READ',
      '- The shots are consecutive beats of ONE continuous moment, in the order they cut ' +
      'together: an entry into the action, the action itself, and the beat that resolves it. ' +
      'They are not several angles on a frozen tableau.',
      '- The moment must feel complete. The last shot lands the point of the scene — a ' +
      'result, a reaction, a finished gesture. Never end mid-action.',
      '- ' + framingLine(n),
      '- No two neighbouring shots use the same framing.',
      '- Everything you describe must be traceable to the scene description. Do not invent ' +
      'new locations, new events, or people who are not implied by it.',
      '- Location, time of day, lighting and screen direction stay consistent across every shot.',
      '',
      'WHO IS ON CAMERA',
      cast.length
        ? '- The people listed under IN THIS SCENE (below) are the ones this scene names. Use them ' +
        'by their exact name. Do not rename them and do not invent a second version of any of them.'
        : '- This scene names nobody who is already cast.',
      '- Anybody else the scene needs is a NEW person, created here — even if the board has had ' +
      'somebody similar in another scene. Never reuse a name from NAMES ALREADY TAKEN.',
      '- Return every person the scene needs in the "cast" array. For someone listed under IN ' +
      'THIS SCENE, return their name alone — leave description and imagePrompt out, they are ' +
      'already written. For a new person, add them under the name the scene description gives them ' +
      '("Dev", "Maya") and use that same name in every shot; only someone the scene leaves unnamed gets a ' +
      'short handle instead ("Courier", "Night guard"), never an invented character name. Give each a ' +
      'description covering age range, build, hair, skin tone and a ' +
      'specific outfit down to fabric and colour, and an imagePrompt that would produce a clean ' +
      'front-facing reference frame of them — plain background, natural light, full wardrobe ' +
      'visible, neutral expression.',
      '- Keep the cast as small as the scene honestly needs.',
      '- Name the people each shot contains in that shot\'s own "cast" array, by the same names.',
      '',
      'EACH SHOT',
      '- beat: three or four words naming what this beat does ("hands find the label").',
      '- type: choose from this project\'s list — ' + (types || 'Wide, Medium, Close-up'),
      '- description: 2-4 sentences of PLAIN ENGLISH — what we see, written the way a director ' +
      'would say it to a crew. Who is doing what, the framing, the setting detail, the light. ' +
      'No dialogue, no camera moves, no cuts, no editorialising.',
      '',
      'THE DESCRIPTIONS ARE NOT IMAGE PROMPTS',
      '- Write sentences, not a stack of comma-separated tags. No lens or camera specifications, ' +
      'no render or style vocabulary, no quality words ("cinematic", "photorealistic", "8k", ' +
      '"highly detailed"), no aspect ratios, no artist or film references, no trailing modifiers.',
      '- Refer to people by their cast name ("Ops lead reaches past the rack"). Do NOT restate ' +
      'what anybody looks like or is wearing — appearance lives on the cast entry and is attached ' +
      'to the shot separately, so repeating it here only makes the two drift apart.',
      '- Somebody who has never read a prompt should be able to read the description and picture ' +
      'the shot.',
      '',
      note ? 'ADDITIONAL DIRECTION: ' + note + '\n' : '',
      'SCENE ' + (idx + 1) + ': ' + (sc.heading || '(untitled)'),
      /* With a section claimed and no description written, the script IS the
       * brief — an empty DESCRIPTION block would just read as a blank order. */
      (sc.description || '').trim()
        ? 'DESCRIPTION:\n' + SB.Refs.plain(p, sc.description).trim()
        : 'There is no scene description. Board directly from the script this scene covers, below.'
    ];

    neighbours(p, idx).forEach(function (l) { lines.push(l); });
    if (script) lines.push('', 'SCRIPT THIS SCENE COVERS:\n' + script.slice(0, 4000));
    if (cast.length) {
      lines.push('', 'IN THIS SCENE — named by it, use by exact name:');
      cast.forEach(function (per) {
        lines.push('- ' + (per.name || 'unnamed') + ': ' + SB.Personas.describe(p, per));
      });
    }
    /* Names only, no descriptions: nothing here is on offer, and a
       description is exactly what would make one look like it fits. */
    if (taken.length) {
      lines.push('', 'NAMES ALREADY TAKEN — other people on the board, not in this scene. Do not ' +
        'use them, and do not give a new person any of these names: ' + taken.join(', '));
    }
    /* The rule is about people. Places and things are reused whenever the
       scene is set there or uses them, which is what their pictures are for. */
    if (things.length) {
      lines.push('', 'PLACES AND THINGS ON THE BOARD — use one by its exact name if the scene is ' +
        'set there or uses it:');
      things.forEach(function (per) {
        lines.push('- ' + (per.name || 'unnamed') + ': ' +
          SB.Personas.describe(p, per).replace(/\s+/g, ' ').trim().slice(0, 300));
      });
    }
    if (already.length) {
      lines.push('', 'SHOTS ALREADY ON THIS SCENE — your shots continue the scene, they do not ' +
        'repeat these:', already.join('\n'));
    }
    return lines.join('\n');
  }

  /* The description is prose for a human, so the prompt-shop habits that leak
   * out of a writer model are cleaned off rather than argued with: a trailing
   * run of comma-separated modifiers, and the quality vocabulary that only ever
   * means "this text was meant for an image model".
   *
   * Conservative on purpose — it trims the tail, it never rewrites a sentence. */
  const TAG_WORDS = new RegExp('\\b(' + [
    '8k', '4k', 'hdr', 'uhd', 'bokeh', 'octane', 'unreal engine', 'trending on \\w+',
    'cinematic(?: lighting| composition)?', 'photorealistic', 'photo ?realistic',
    'hyper ?realistic', 'ultra[- ]detailed', 'highly detailed', 'masterpiece',
    'award[- ]winning', 'depth of field', 'shot on \\w+', '\\d+ ?mm lens',
    'f/?\\d(?:\\.\\d)?', 'aspect ratio', 'sharp focus', 'volumetric', 'film grain',
    'anamorphic', 'in the style of [^.]+', 'colou?r graded',
    /* the default house style's own Finishing line, which the writer kept
     * transcribing into descriptions verbatim */
    'capture raw', 'muted professional grade', 'professional grade', 'tonal roll ?off',
    'smooth tonal', 'cinematic grain', 'subtle grain', 'controlled contrast',
    'natural light only', 'clean exposure', 'soft contrast', 'shallow (?:depth|focus)'
  ].join('|') + ')\\b', 'i');

  /* A whole sentence whose only content is the look — "The shallow depth of
   * field keeps the focus sharp on her face." — is not a description of
   * anything happening, and the prompt writer adds it again downstream. The
   * tail-stripper above only walks off comma fragments, so this takes the
   * sentence. Never the only sentence: something is better than nothing. */
  /* A sentence whose SUBJECT is the look — "The shallow depth of field keeps
   * the focus sharp on her face." — or which is a bare finishing instruction —
   * "Capture RAW, muted professional grade." — is not a description of anything
   * happening. The prompt writer applies the house style downstream anyway, so
   * leaving these in puts the grade on the picture twice and puts it in front
   * of a human reading the card. Never the last one standing: something is
   * better than nothing.
   */
  const STYLE_SUBJECT = new RegExp('^(?:the|a|an)\\s+(?:\\w+\\s+){0,2}(?:' + [
    'depth of field', 'bokeh', 'grain', 'grade', 'grading', 'contrast', 'exposure',
    'lighting', 'light', 'palette', 'focus', 'framing', 'composition', 'lens',
    'colou?r(?: palette)?', 'tonal roll ?off', 'aperture'
  ].join('|') + ')\\b', 'i');

  const STYLE_IMPERATIVE = /^(?:capture[ds]?|shot|shoot|rendered?|lit|graded?|finish(?:ed|ing)|film(?:ed)?)\b/i;

  function dropStyleSentences(desc) {
    const d = String(desc || '').trim();
    if (!d) return '';
    const parts = d.match(/[^.!?]+[.!?]*\s*/g) || [d];
    if (parts.length < 2) return d;
    const kept = parts.filter(function (s) {
      const t = s.trim();
      if (!t) return false;
      if (!TAG_WORDS.test(t)) return true;
      if (STYLE_SUBJECT.test(t) || STYLE_IMPERATIVE.test(t)) return false;
      /* or it is mostly look and little else once the look is taken out */
      const rest = t.replace(TAG_WORDS, ' ').replace(/[^\w\s]+/g, ' ')
        .split(/\s+/).filter(Boolean);
      return rest.length >= 5;
    });
    return (kept.length ? kept : parts).join('').trim();
  }

  function deprompt(desc) {
    let d = dropStyleSentences(String(desc || '').replace(/\s+/g, ' ').trim());
    if (!d) return '';
    /* "--ar 16:9", "::2" and friends are never part of a sentence. */
    d = d.replace(/\s*(?:--|——)\w+[^,.]*$/, '').trim();
    /* Walk the final comma-separated tail off while each fragment reads as a
     * bare modifier rather than a clause with something happening in it. */
    for (let guard = 0; guard < 8; guard++) {
      const m = /,\s*([^,.]{2,60})\s*\.?\s*$/.exec(d);
      if (!m) break;
      const frag = m[1].trim();
      const words = frag.split(' ').length;
      if (!TAG_WORDS.test(frag) && words > 2) break;
      d = d.slice(0, m.index).trim();
    }
    if (d && !/[.!?]$/.test(d)) d += '.';
    return d;
  }

  /* A card nobody has touched yet — the one every new scene starts with. */
  function isBlank(p, sh) {
    /* Every box, or the generator reuses a card somebody has written the
       first-frame words on and overwrites it with an unrelated beat. */
    if (SB.Model.described(sh)) return false;
    if (sh.image || sh.link || (sh.personaIds || []).length) return false;
    if (Object.keys(sh.prompts || {}).length) return false;
    if (Object.keys(sh.fields || {}).some(function (k) { return (sh.fields[k] || '').trim(); })) return false;
    const w = SB.Model.windowFor(p, sh);
    return !(w.doc.text || '').slice(w.from, w.to).trim();
  }

  /* opts = { count, note } — count 0/undefined lets the writer choose. */
  function generate(p, sceneId, opts) {
    opts = opts || {};
    let f;
    try { f = sceneOf(p, sceneId); } catch (e) { return Promise.reject(e); }
    const sc = f.scene;
    /* Either brief will do: a description written by hand, or a stretch of the
     * script this scene has claimed — which is the whole point of claiming one. */
    if (!(sc.description || '').trim() && !sceneScript(p, sc)) {
      return Promise.reject(new Error('Write a scene description first, or tie this scene to a ' +
        'stretch of the master script — the shots are built from one of them.'));
    }
    const miss = needKey();
    if (miss) return Promise.reject(miss);

    const n = opts.count ? SB.clamp(opts.count | 0, MIN, MAX) : 0;
    const note = (opts.note || '').trim();
    const onScene = castFor(p, sc);
    const cast = mentionedCast(p, sc, note);
    const people = SB.Personas.all(p).filter(isPerson);
    const taken = people.filter(function (per) { return cast.indexOf(per) < 0; })
      .map(function (per) { return per.name || ''; }).filter(Boolean);
    const things = SB.Personas.all(p).filter(function (per) { return !isPerson(per); });
    const text = buildGenPrompt(p, sc, f.idx, n, note, cast, taken, things);

    const brand = SB.Brand.brandOf(p);
    const system = [
      'You are a director laying out coverage for a short video. You answer with shots, ' +
      'not with commentary.',
      /* First, not last. Said at the end it read as a footnote to the house
       * style and was ignored on every shot: descriptions came back carrying
       * "Capture RAW, muted professional grade" and "shallow depth of field",
       * which then get applied AGAIN by the prompt writer downstream. */
      'Name the places and things you use exactly as they are named in the PLACES AND THINGS ' +
      'list, so the board can attach their reference pictures. Do not rename them or describe ' +
      'them generically.',
      'A DESCRIPTION IS PROSE, NOT A PROMPT. Write what happens and where, as a director would ' +
      'say it to a crew. Never write the grade, the grain, the contrast, the lens, the focal ' +
      'length, the aperture, the depth of field or any finishing instruction into a description. ' +
      'Those are applied later by something else, and writing them here puts them in twice.',
      /* The house style belongs to the prompt writer, which is shown it again
       * downstream. Here it is a constraint, not something to transcribe —
       * folding it into the descriptions is what made them read as prompts. */
      brand.enabled ? '\nHOUSE STYLE — nothing you describe may contradict this.\n\n' + brand.text : '',
      brand.enabled ? '\nDo not quote these rules back or write them into the descriptions — the ' +
        'prompt writer applies them later.' : ''
    ].filter(Boolean).join('\n');

    return SB.Prompts.raw(text, GEN_SCHEMA, system).then(function (out) {
      let list = (out && out.shots) || [];
      if (!list.length) throw new Error('No shots came back — try again, or say more in the description.');
      if (n) list = list.slice(0, n);
      else if (list.length > 3) list = list.slice(0, 3);

      /* Resolve the cast before any card is written — against the people the
       * scene MENTIONS, and nobody else. One of them is reused as it stands:
       * the roster entry is the user's, and a generated description does not
       * get to overwrite it. Any other name is a new person, even one that
       * happens to match somebody on the board; that match was the silent
       * reuse this rule exists to end, so the newcomer gets a free name. */
      const mentioned = {};
      cast.forEach(function (per) { mentioned[nameKey(per.name)] = per; });
      const byName = {}, created = [], renamed = [], used = [];
      /* A shot can name somebody the cast array forgot (a local model dropped Maya from it and kept her in
         every shot's own list). Unresolved, she fell through to the one-person rule below and her cards were
         pinned to Dev, whose wardrobe then turned up on her. So every name a shot uses is a cast entry too:
         a new person with no description yet, said out loud like any other newcomer. */
      const castList = (out.cast || []).slice();
      const listed = {};
      castList.forEach(function (c) { if (c && c.name) listed[nameKey(String(c.name).trim())] = true; });
      list.forEach(function (x) {
        ((x && x.cast) || []).forEach(function (nm) {
          const k = nameKey(String(nm || '').trim());
          if (k && !listed[k]) { listed[k] = true; castList.push({ name: String(nm).trim() }); }
        });
      });
      castList.forEach(function (c) {
        const nm = String((c && c.name) || '').trim();
        if (!nm || byName[nameKey(nm)]) return;
        let per = mentioned[nameKey(nm)];
        if (!per) {
          /* a place or a thing listed as a person is not somebody to invent */
          const other = findByName(p, nm);
          if (other && !isPerson(other)) return;
          const free = freeName(p, nm, used);
          per = SB.Personas.add(p, {
            name: free,
            description: String(c.description || '').trim(),
            imagePrompt: String(c.imagePrompt || '').trim()
          });
          created.push(per);
          if (free !== nm) renamed.push({ from: nm, per: per });
        }
        used.push(nameKey(per.name));
        byName[nameKey(nm)] = per;
      });
      /* Whoever the scene already had stays addressable even if the writer
       * forgot to list them. */
      onScene.forEach(function (per) {
        if (!byName[nameKey(per.name)]) byName[nameKey(per.name)] = per;
      });
      const all = Object.keys(byName).map(function (k) { return byName[k]; })
        .filter(function (per, i, a) { return a.indexOf(per) === i; });
      /* The only subjects a generated card may link: this run's people, the
         ones the scene mentions, and the board's places and things. */
      const linkable = all.concat(cast, things).map(function (per) { return per.id; });

      /* A shot's own list may name a mentioned person the cast array left out. */
      function lookup(nm) {
        const k = nameKey(nm);
        return byName[k] || mentioned[k] || null;
      }

      /* The prose calls a renamed newcomer by the name the writer gave it,
         which is somebody else's — so those words are marked to the newcomer
         before anything else can link them. */
      function markRenamed(text) {
        let s = text;
        renamed.forEach(function (r) {
          const re = new RegExp('(?<![\\w@{|])' + r.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
            '(?![\\w}|])', 'gi');
          s = s.replace(re, function () { return SB.Refs.mark(r.per.id, r.per.name); });
        });
        return s;
      }

      function idsFor(x) {
        const asked = (x && x.cast) || [];
        const named = asked.map(lookup).filter(Boolean);
        if (named.length || asked.length) {
          return named.filter(function (per, i) { return named.indexOf(per) === i; })
            .map(function (per) { return per.id; });
        }
        /* An insert on hands or on a screen often names nobody. With a single
         * person in play those hands are still theirs, so the reference frame
         * should follow; with several there is no honest guess to make. */
        return all.length === 1 ? [all[0].id] : [];
      }

      const made = [];
      list.forEach(function (x) {
        const type = matchType(p, x.type);
        const description = deprompt(x.description);
        /* Reuse the scene's own empty starter card before adding beside it. */
        const blank = sc.shots.filter(function (sh) { return isBlank(p, sh); })[0];
        const sh = (blank && !made.length && sc.shots.length === 1)
          ? blank : SB.Model.addShot(p, sc.id, {});
        if (!sh) return;
        sh.type = type;
        const pid = idsFor(x);
        if (pid.length) sh.personaIds = pid;
        /* The writer hands back prose naming the people it used. Linking those
           names here is what makes a generated card arrive already saying which
           pictures go with it, rather than looking finished and feeding none. */
        sh.description = SB.Refs.linkAll(p, markRenamed(description), linkable);
        made.push(sh);
      });
      if (!made.length) {
        /* Nothing landed, so the people invented for it should not linger. */
        created.forEach(function (per) { SB.Personas.remove(p, per.id); });
        throw new Error('Nothing could be added to this scene');
      }
      p.updatedAt = Date.now();
      return {
        ids: made.map(function (sh) { return sh.id; }),
        shots: made,
        cast: all,
        created: created,
        /* reused, not created — said beside the new ones, so a reuse nobody
           expected is visible the moment it happens */
        reused: all.filter(function (per) { return created.indexOf(per) < 0; }),
        personaIds: created.map(function (per) { return per.id; }),
        beats: list.map(function (x) { return String(x.beat || '').trim(); })
      };
    });
  }

  /* Structural changes are outside SB.History on purpose, so generate hands
   * back its own way out. personaIds are the people that run invented; one that
   * something else has been cast in since stays. */
  function undo(p, ids, personaIds) {
    (ids || []).forEach(function (id) { SB.Model.deleteShot(p, id); });
    (personaIds || []).forEach(function (pid) {
      let used = false;
      SB.Model.eachShot(p, function (sh) {
        if ((sh.personaIds || []).indexOf(pid) >= 0) used = true;
      });
      if (!used) SB.Personas.remove(p, pid);
    });
    p.updatedAt = Date.now();
  }

  /* ---------- descriptions that still carry a wardrobe ---------- */

  /* Boards written before descriptions became prose had the subject's clothes
   * stapled onto the end of every one of them. That copy froze the moment it
   * was written: edit the persona, or put a DIFFERENT person on the card, and
   * the description is now describing somebody who is not in the shot.
   *
   * The cast block overrides it at prompt time (personas.js), but the text on
   * the card is still wrong to read, so it is worth actually repairing. */

  const GARMENTS = ('jacket coat parka anorak hoodie hoody fleece shirt tee blouse sweater ' +
    'jumper cardigan waistcoat gilet overalls coveralls dungarees trousers jeans chinos ' +
    'slacks skirt dress shorts boots shoes trainers sneakers loafers cap beanie hat helmet ' +
    'scarf gloves apron lanyard tie belt uniform scrubs hi-vis high-vis vest sleeves cuffs ' +
    'collar hem lapel').split(' ');

  /* Phrases that only ever appear when a description is introducing a person
   * rather than showing one doing something. */
  const APPEARANCE = [
    /\b(?:wearing|wears|dressed in|clad in)\b/i,
    /\b(?:early|mid|late)[- ](?:teens|twenties|thirties|forties|fifties|sixties)\b/i,
    /\bin their (?:teens|twenties|thirties|forties|fifties|sixties)\b/i,
    /\b(?:wiry|stocky|slight|broad[- ]shouldered|heavy[- ]set|willowy)\b/i,
    /\b(?:cropped|shaved|buzzed|braided|dreadlocked|greying|graying|salt[- ]and[- ]pepper|shoulder[- ]length)\b/i,
    /\bskin tone\b/i
  ];

  const GARMENT_RE = new RegExp('\\b(' + GARMENTS.join('|') + ')\\b', 'ig');

  /* The terms that made this description look like a character sheet, or [] if
   * it reads as plain action. */
  function wardrobeTerms(desc) {
    const d = String(desc || '');
    if (!d.trim()) return [];
    const hits = [];
    APPEARANCE.forEach(function (re) {
      const m = re.exec(d);
      if (m) hits.push(m[0].toLowerCase());
    });
    const seen = {}, garments = [];
    let g;
    GARMENT_RE.lastIndex = 0;
    while ((g = GARMENT_RE.exec(d))) {
      const w = g[1].toLowerCase();
      if (seen[w]) continue;
      seen[w] = 1;
      garments.push(w);
    }
    /* One garment on its own is usually the thing being photographed — an
     * insert on a cuff, a hand pulling a strap. Two or more, or any of the
     * phrases above, and the description is introducing somebody. */
    if (hits.length || garments.length >= 2) return hits.concat(garments);
    return [];
  }

  /* Only a card that HAS cast can be carrying it redundantly. With nobody
   * attached the wardrobe in the text is the only record there is, and taking
   * it out would lose the shot. */
  /* People only. A location or an object cast on the card says nothing about
   * whose clothes the description is describing, and a "vest" in a shot with
   * only a room attached is somebody's prose, not a stale copy. */
  function peopleOn(p, sh) {
    return SB.Personas.forShot(p, sh).filter(function (per) {
      return SB.Personas.kindOf(per).id === 'person';
    });
  }

  /* Which boxes on this card carry a frozen copy of somebody's appearance.
   * Appearance is exactly what the first-frame box is for, so looking only at
   * the shared one made the commonest case invisible — and unrepairable. */
  function wardrobeBoxes(p, sh) {
    if (!peopleOn(p, sh).length) return [];
    return SB.Refs.KEYS.map(function (k) {
      const terms = wardrobeTerms(SB.Refs.plain(p, sh[k] || ''));
      return terms.length ? { key: k, terms: terms } : null;
    }).filter(Boolean);
  }

  function carriesWardrobe(p, sh) {
    const boxes = wardrobeBoxes(p, sh);
    if (!boxes.length) return null;
    const seen = {}, terms = [];
    boxes.forEach(function (b) {
      b.terms.forEach(function (t) {
        if (seen[t]) return;
        seen[t] = 1;
        terms.push(t);
      });
    });
    return terms;
  }

  function shotsCarryingWardrobe(p) {
    const out = [];
    SB.Model.eachShot(p, function (sh) {
      if (carriesWardrobe(p, sh)) out.push(sh);
    });
    return out;
  }

  function sentences(d) {
    return String(d || '').match(/[^.!?]+[.!?]*\s*/g) || [];
  }

  const SKIP = ('the and a an of in on at to with for is are as its their this that from ' +
    'over into onto they them shot scene frame close wide medium camera').split(' ');

  function words(str) {
    return norm(str).split(' ').filter(function (w) {
      return w.length >= 4 && SKIP.indexOf(w) < 0;
    });
  }

  /* The free half of the repair: the old code APPENDED the subject verbatim, so
   * where the persona has not been edited since, the tail is still an exact
   * copy and can be lifted straight back off. No model, no judgement. */
  function stripCast(desc, personas) {
    let d = String(desc || '').trim();
    if (!d || !(personas || []).length) return d;
    const pool = personas.map(function (per) { return words(per.description || ''); })
      .filter(function (w) { return w.length >= 3; });
    if (!pool.length) return d;

    for (let guard = 0; guard < 4; guard++) {
      const parts = sentences(d);
      if (parts.length < 2) break;                 // never strip the only sentence
      const tail = parts[parts.length - 1];
      const tw = words(tail);
      if (tw.length < 3) break;
      const matched = pool.some(function (pw) {
        let shared = 0;
        tw.forEach(function (w) { if (pw.indexOf(w) >= 0) shared++; });
        /* Most of the tail has to be the persona's own words — a sentence that
         * merely mentions them is a real sentence and stays. */
        return shared / tw.length >= 0.7;
      });
      if (!matched) break;
      d = parts.slice(0, -1).join('').trim();
    }
    return d;
  }

  const CLEAN_SCHEMA = {
    type: 'OBJECT',
    properties: { description: { type: 'STRING' } },
    required: ['description']
  };

  function cleanPrompt(p, sh, cast, key) {
    /* the box being repaired, which is not always the shared one */
    const src = sh[key || 'description'] || '';
    const names = cast.map(function (per) { return per.name || 'unnamed'; });
    return [
      'Rewrite the shot description below so it no longer describes what anybody LOOKS LIKE.',
      '',
      '- Take out every mention of appearance, wardrobe, hair, age, build and skin tone. ' +
      'That information is held separately, on the cast, and repeating it here only lets the ' +
      'two drift apart.',
      '- Refer to the people in the shot by their cast name instead' +
      (names.length ? ' — ' + names.join(', ') : '') + '.',
      '- Keep everything else exactly as it is: the same action, the same place, the same ' +
      'framing, the same light, the same props. Change nothing about what happens.',
      '- Do not add anything. If removing the appearance leaves a short description, leave it short.',
      '- Plain English sentences. No prompt tags, no camera or lens specifications, no ' +
      'quality words, no dialogue.',
      '',
      cast.length ? 'THE CAST ON THIS CARD (do not restate any of this in the description):\n' +
        cast.map(function (per) {
          return '- ' + (per.name || 'unnamed') + ': ' +
            SB.Personas.describe(p, per).replace(/\s+/g, ' ').trim();
        }).join('\n') + '\n' : '',
      'DESCRIPTION:\n' + SB.Refs.plain(p, src).trim()
    ].filter(Boolean).join('\n');
  }

  /* Repair a run of cards. The deterministic strip runs first and for free; only
   * what it cannot settle costs a request — on a board whose personas were never
   * edited that is usually nothing at all.
   *
   * opts = { onProgress(done, total), dryRun }
   * Resolves { cleaned, stripped, asked, failed, changes: [{id, from, to}] } */
  function cleanWardrobe(p, shots, opts) {
    opts = opts || {};
    /* One entry per BOX that carries wardrobe, not per card: the same card can
       hold a frozen copy in the shared box and another in the first-frame box,
       and repairing only one of them leaves the card still drifting. */
    const list = [];
    (shots || []).forEach(function (sh) {
      wardrobeBoxes(p, sh).forEach(function (b) {
        list.push({ shot: sh, key: b.key });
      });
    });
    const changes = [];
    let stripped = 0;

    const queue = [];
    list.forEach(function (job) {
      const sh = job.shot;
      const was = sh[job.key] || '';
      const cast = SB.Personas.forShot(p, sh);
      const cut = stripCast(SB.Refs.plain(p, was), cast);
      if (cut !== SB.Refs.plain(p, was).trim() && !wardrobeTerms(cut).length) {
        /* relink, not linkAll: only what was marked before is marked again.
           linkAll knew nothing about shot codes, so an earlier frame dropped
           out of the feed, and it linked names the writer had deliberately
           left as prose. */
        changes.push({ id: sh.id, key: job.key, from: was, to: SB.Refs.relink(p, cut, was) });
        stripped++;
        return;
      }
      queue.push({ shot: sh, key: job.key, cast: cast, seed: cut });
    });

    const total = list.length;
    let done = stripped, failed = 0;
    const tick = function () { if (opts.onProgress) opts.onProgress(done, total); };

    function finish() {
      if (!opts.dryRun) {
        changes.forEach(function (ch) {
          const f = SB.Model.findShot(p, ch.id);
          if (f) f.shot[ch.key] = ch.to;
        });
        if (changes.length) p.updatedAt = Date.now();
      }
      return {
        cleaned: changes.length, stripped: stripped, asked: queue.length,
        failed: failed, changes: changes
      };
    }

    if (!queue.length) { tick(); return Promise.resolve(finish()); }

    const miss = needKey();
    if (miss) {
      /* Whatever the strip already settled is real work — keep it rather than
       * throwing the lot away over the ones that needed a model. */
      if (changes.length) { finish(); }
      return Promise.reject(miss);
    }

    const brand = SB.Brand.brandOf(p);
    const system = [
      'You edit storyboard shot descriptions. You return the rewritten description only — ' +
      'no commentary, no headings.'
    ].filter(Boolean).join('\n');

    tick();
    const pending = queue.slice();
    let stopped = false;
    function worker() {
      if (stopped) return Promise.resolve();
      const j = pending.shift();
      if (!j) return Promise.resolve();
      return SB.Prompts.raw(cleanPrompt(p, j.shot, j.cast, j.key), CLEAN_SCHEMA, system)
        .then(function (out) {
          const next = String((out && out.description) || '').trim();
          if (next) {
            const was = j.shot[j.key] || '';
            changes.push({
              id: j.shot.id, key: j.key, from: was,
              /* it came back as prose — put back the marks it flattened */
              to: SB.Refs.relink(p, deprompt(next), was)
            });
          }
          else failed++;
        })
        .catch(function (e) {
          failed++;
          /* "Cancel all": the rest are not sent either */
          if (e && e.cancelled) stopped = true;
          else console.error('[storyboarder] clean failed', e);
        })
        .then(function () { done++; tick(); return worker(); });
    }

    /* Same shape as the prompt writer: one canary, then two more lanes, so a
     * blocked network costs one request instead of forty. */
    /* Copilot answers a whole batch in one round, so everything goes at once. */
    if (SB.Providers.active().batch) {
      /* counted first: each worker shifts from `pending`, so mapping over it
         while they start skipped every other one and sent half a round */
      const lanes = [];
      for (let i = pending.length; i > 0; i--) lanes.push(worker());
      return Promise.all(lanes).then(finish);
    }
    return worker().then(function () {
      if (!pending.length) return;
      const lanes = [];
      for (let i = 0; i < Math.min(2, pending.length); i++) lanes.push(worker());
      return Promise.all(lanes);
    }).then(finish);
  }

  /* ---------- rewrite the description ---------- */

  const REWRITE_SCHEMA = {
    type: 'OBJECT',
    properties: { description: { type: 'STRING' } },
    required: ['description']
  };

  function rewrite(p, sceneId, note) {
    let f;
    try { f = sceneOf(p, sceneId); } catch (e) { return Promise.reject(e); }
    const sc = f.scene;
    const draft = SB.Refs.plain(p, sc.description).trim();
    if (!draft) return Promise.reject(new Error('Nothing to rewrite yet — write a rough description first.'));
    const miss = needKey();
    if (miss) return Promise.reject(miss);

    const script = sceneScript(p, sc);
    const text = [
      'Rewrite the scene description below so it is strong enough to board from.',
      '',
      '- Keep every fact the draft states: the same subject, the same place, the same action, ' +
      'the same point. This is a rewrite, not a new scene.',
      '- Make it concrete and visual. Name what is actually on screen — the action, the setting, ' +
      'the objects, the light. Replace abstractions ("shows the value of the platform") with the ' +
      'thing a camera could photograph.',
      '- Cut hedging, throat-clearing and restatement.',
      '- One paragraph, roughly 40-90 words. Prose, not a shot list.',
      '- No camera directions, no shot types, no dialogue, no cuts — that comes later.',
      '- Do not invent new events, people or locations.',
      '',
      note ? 'ADDITIONAL DIRECTION: ' + note + '\n' : '',
      'SCENE HEADING: ' + (sc.heading || '(untitled)'),
      'DRAFT:\n' + draft
    ];
    if (script) text.push('', 'SCRIPT THIS SCENE COVERS (context only, do not summarise it):\n' +
      script.slice(0, 4000));

    const brand = SB.Brand.brandOf(p);
    const system = [
      'You sharpen scene descriptions for a storyboard. You return the rewritten ' +
      'description only — no commentary, no headings.',
      brand.enabled ? '\nHOUSE STYLE — the rewrite must obey this.\n\n' + brand.text : ''
    ].filter(Boolean).join('\n');

    return SB.Prompts.raw(text.join('\n'), REWRITE_SCHEMA, system).then(function (out) {
      const next = String((out && out.description) || '').trim();
      if (!next) throw new Error('The rewrite came back empty');
      return next;
    });
  }

  SB.Coverage = {
    MIN: MIN, MAX: MAX,
    generate: generate, rewrite: rewrite, undo: undo,
    matchType: matchType, deprompt: deprompt, isBlank: isBlank,
    dropStyleSentences: dropStyleSentences,
    wardrobeTerms: wardrobeTerms, carriesWardrobe: carriesWardrobe,
    shotsCarryingWardrobe: shotsCarryingWardrobe, stripCast: stripCast,
    cleanWardrobe: cleanWardrobe,
    sceneScript: sceneScript
  };

})(window.SB);
