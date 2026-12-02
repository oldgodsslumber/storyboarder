/* personas.js — the recurring subjects of a board: the people, the places and
 * the things that have to come back looking the same shot after shot.
 *
 * One record covers all three. A subject holds a kind, a description, the
 * prompt that makes its reference frame, and the reference images themselves
 * (≤480p proxies, like every other image here) — several of them, because one
 * angle rarely pins a person or a room down. Shots name the subjects that
 * appear in them; the prompt writer then gets both the description AND the
 * phrasing that particular model expects for reference images — Qwen wants
 * "the person in image 1", others want something else.
 *
 * The storage key is still `personas` and shots still carry `personaIds`: the
 * name is historical, the contents are not. Renaming it would churn migration,
 * every frozen version snapshot and the blob walkers for no user-visible gain.
 */
(function (SB) {
  'use strict';

  /* How a model wants to be told about reference images. {{N}} = the image's
   * position, {{NAME}} = the persona's name. */
  const REF_TEMPLATES = {
    numbered: 'Reference images are supplied in order. Refer to each recurring subject as ' +
      '"the person in image {{N}}". Where this frame shows their face, hair or wardrobe, keep ' +
      'it exactly as in that image; where it does not, say nothing about it.',
    named: 'Reference images are supplied for each named subject. Refer to them by name ' +
      '({{NAME}}). Where this frame shows their face, hair or wardrobe, keep it exactly as in ' +
      'the reference; where it does not, say nothing about it.',
    none: ''
  };

  const DEFAULT_REF_TEMPLATE = REF_TEMPLATES.numbered;

  /* What every reference frame wants, whatever it is a frame of.
   *
   * Nothing here used to mention focus, so a portrait brief plus a house style
   * that asks for aperture and grade produced "shallow depth of field, f/2.0,
   * subtle cinematic grain" — which softens the fabric and shifts the colour,
   * the two things the frame exists to record. The grade belongs on the shots,
   * not on the reference. */
  const NEUTRAL_REF = 'A reference frame is a neutral record, not a graded shot: ' +
    'everything in sharp focus, deep depth of field, no background blur, accurate colour, ' +
    'no grain and no grade';

  /* The three kinds of recurring subject. They differ only in what you are
   * being asked to write down and how the block addresses them — the record,
   * the reference images and the casting are identical, because to an image
   * model a room that must not change is the same problem as a face that must
   * not change. */
  const KINDS = [
    {
      id: 'person', label: 'Person', plural: 'Cast', one: 'person',
      heading: 'CAST — these people recur across the board. They must look the same every time.',
      descLabel: 'description + wardrobe',
      descHint: 'Age range, build, hair, and the exact outfit — fabric and colour.',
      noImage: 'No reference image — describe this person identically every time, as far as this frame shows them.',
      refBrief: 'a clean, front-facing reference frame of this person: plain background, ' +
        'even natural light, a relaxed, natural expression, full length from head to feet with the whole ' +
        'outfit in frame. They look like a real, ordinary person photographed as they are \u2014 ' +
        'everyday features, natural build, real skin texture, no retouching, no model looks \u2014 but ' +
        'groomed for the shoot: neat, styled hair and clean, pressed clothes. ' + NEUTRAL_REF
    },
    {
      id: 'place', label: 'Location', plural: 'Locations', one: 'location',
      heading: 'LOCATIONS — these places recur across the board. They must look the same every time.',
      descLabel: 'the place, and what is fixed about it',
      descHint: 'Architecture, surfaces, furniture, light sources, time of day — what never changes.',
      noImage: 'No reference image — describe this place identically every time, as far as this frame shows it.',
      refBrief: 'a clean establishing reference frame of this place: wide, eye level, ' +
        'no people in shot, the light as it normally is there. ' + NEUTRAL_REF
    },
    {
      id: 'thing', label: 'Object', plural: 'Objects', one: 'object',
      heading: 'OBJECTS — these props, products and screens recur across the board. ' +
        'They must look the same every time.',
      descLabel: 'the object, product or screen',
      descHint: 'Form, size, material, finish, colour, and any logo or screen state that must be exact.',
      noImage: 'No reference image — describe this object identically every time, as far as ' +
        'this frame shows it.',
      refBrief: 'a clean product-style reference frame of this object: plain background, ' +
        'even light, three-quarter view, the whole object in frame. ' + NEUTRAL_REF
    }
  ];

  function kindOf(per) {
    const k = per && per.kind;
    return KINDS.filter(function (x) { return x.id === k; })[0] || KINDS[0];
  }

  /* More than this on one subject and most image models start averaging the
   * references together instead of reading them. A warning, not a limit. */
  const IMAGE_ADVICE = 4;

  function newPersona(opts) {
    opts = opts || {};
    return {
      id: SB.uid('per'),
      kind: kindOf({ kind: opts.kind }).id,
      name: opts.name || 'New ' + kindOf({ kind: opts.kind }).one,
      description: opts.description || '',
      imagePrompt: opts.imagePrompt || '',
      /* [{ref,w,h,label}] — the reference frames. A lone `image` is still
       * accepted: it is what every caller wrote before there could be more
       * than one, and it costs a line to keep them working. */
      images: (opts.images || []).slice().concat(opts.image ? [opts.image] : []),
      updatedAt: Date.now()
    };
  }

  /* ---- the reference image ----
   *
   * One per subject. It used to be a list, and the whole app was shaped around
   * that list — ranges in the cast block ("images 3–5 — Nat"), a number per
   * photo in the feed, an anchor per photo for H3, promote/label/remove per
   * frame in the panel — but nothing ever sent more than one anywhere. A push
   * carries a single picture, so the extra numbering was a promise made to a
   * person who then dragged the files in by hand, and on a full-reference
   * model the prompt named pictures the call never received.
   *
   * Cutting it to one made a guard sentence disappear rather than be
   * maintained: the cast block had to explain that several images under one
   * name were the same person, which is a workaround for a feature nobody
   * could use. Two angles of a subject are now two subjects — "Nat" and
   * "Nat (back)" — which is what the numbering could always express.
   *
   * `imagesOf` survives as a list of nought or one, so every reader — the
   * feed, the blocks, the export — keeps working unchanged.
   */
  function imagesOf(per) {
    if (!per) return [];
    /* `images` is what an unmigrated board carries — a hand-built fixture, a
     * snapshot restored out of an old file. The live field is `image`. */
    if (per.image) return [per.image];
    if (per.images && per.images.length) return [per.images[0]];
    return [];
  }
  function hero(per) { return imagesOf(per)[0] || null; }
  function hasImage(per) { return !!hero(per); }

  /* Frames a board carried before the cut, kept rather than deleted: since
   * originals live in the .storyboard, dropping them on open would destroy the
   * only copy. They are fed to nothing and exported by nothing.
   *
   * Where they can be SEEN: the viewer, opened from the subject's frame —
   * they follow the current one on the arrow keys. Where they can be dealt
   * with: Settings → General, which counts their bytes, saves them out at
   * full size and deletes them for good. Not in the panel; a second thumbnail
   * under the reference read as a second reference, which is what the cut to
   * one was for. */
  function retiredOf(per) {
    return (per && Array.isArray(per.retired)) ? per.retired : [];
  }

  /* Replaces whatever is there. Returns the record, which is what the caller
   * hangs the full-size original on when its encode finishes. */
  function setImage(per, img, label, render) {
    if (!per || !img) return null;
    const rec = { ref: img.ref, w: img.w, h: img.h, label: label || '', render: render || null };
    per.image = rec;
    delete per.images;
    touch(per);
    return rec;
  }

  /* Taking the current reference off a subject. The retired frames stay:
   * they are still the only copy of those originals, and Settings is where
   * they are saved out or deleted. The caller says so — from the panel they
   * would otherwise become unreachable, since the viewer that lists them
   * opens from the frame that just went. */
  function clearImage(per) {
    if (!per) return;
    delete per.image;
    delete per.images;
    touch(per);
  }

  function labelImage(per, label) {
    const rec = hero(per);
    if (!rec) return;
    rec.label = label || '';
    per.image = rec;
    delete per.images;
    touch(per);
  }

  /* Swap a retired frame into the slot: the one that is there joins the
   * retired list rather than being thrown away. */
  function useRetired(per, idx) {
    const list = retiredOf(per).slice();
    if (idx < 0 || idx >= list.length) return;
    const pick = list.splice(idx, 1)[0];
    const had = hero(per);
    if (had) list.push(had);
    per.image = pick;
    delete per.images;
    per.retired = list;
    if (!per.retired.length) delete per.retired;
    touch(per);
  }

  function dropRetired(per) {
    if (!per) return;
    delete per.retired;
    touch(per);
  }

  /* A prompt already written into a card is a snapshot of the persona as it read
   * at the time. Editing the persona does not — cannot — reach back into it, so
   * the edit is stamped and the card can say it has fallen behind. */
  function touch(per) {
    if (per) per.updatedAt = Date.now();
  }

  /* The newest edit among everything this shot FEEDS, or 0 if none of it has
   * ever been stamped (a board written before this was recorded — unknowable,
   * so it is never reported as stale).
   *
   * The feed, not the cast, because those two stopped being the same thing:
   * a subject can be marked without being cast, and a shot riffing off another
   * feeds that shot's rendered frame. Both were invisible here — so the two
   * changes most likely to invalidate a derived prompt (a retake of the source
   * frame, an edit to a marked-but-uncast subject) were the two this did not
   * notice. */
  function editedAt(p, shot) {
    let at = 0;
    const seen = {};
    forShot(p, shot).forEach(function (per) {
      seen[per.id] = 1;
      at = Math.max(at, per.updatedAt || 0);
    });
    (SB.Refs ? SB.Refs.feed(p, shot) : []).forEach(function (e) {
      if (e.kind === 'subject' && e.subject && !seen[e.subject.id]) {
        at = Math.max(at, e.subject.updatedAt || 0);
      }
      /* a source frame that has been re-rendered since */
      if (e.kind === 'shot' && e.renders) {
        e.renders.forEach(function (r) { if (r) at = Math.max(at, r.at || 0); });
      }
    });
    return at;
  }

  /* Has this shot's stored prompt fallen behind its cast? `at` is the stamp the
   * prompt was written with (prompts.js store()). */
  function staleFor(p, shot, at) {
    if (!at) return false;
    const ed = editedAt(p, shot);
    return !!ed && ed > at;
  }

  function all(p) { return (p.personas = p.personas || []); }

  function find(p, id) {
    return all(p).filter(function (x) { return x.id === id; })[0] || null;
  }

  function add(p, opts) {
    const per = newPersona(opts);
    all(p).push(per);
    return per;
  }

  /* ---- workplaces (workplace.js builds them) ----
   *
   * A reception carries `site` — the building's shared description. A room
   * carries `siteId`. Every description read for a prompt, an export or the
   * writer goes through describe(), which sews the two together, so the
   * building is written once and every room follows an edit to it. A subject
   * with neither reads exactly as it always has.
   */
  /* Only a location belongs to a building. detach() is what a kind change
     calls; checking the kind here as well means a card that slipped out of
     being a location some other way never carries a building into a person's
     or an object's prompt. */
  function siteOf(p, per) {
    if (!per || kindOf(per).id !== 'place') return null;
    if (per.site) return per;
    if (!per.siteId || !p) return null;
    const s = find(p, per.siteId);
    return s && s.site && kindOf(s).id === 'place' ? s : null;
  }
  function roomsOf(p, site) {
    return site ? all(p).filter(function (x) { return x.siteId === site.id; }) : [];
  }
  function describe(p, per) {
    const own = String((per && per.description) || '').trim();
    const s = siteOf(p, per);
    /* an exterior shares the company, not the carpet: its own text only */
    if (s && s !== per && per.siteRole === 'exterior') return own;
    const shared = s ? String(s.site.shared || '').trim() : '';
    if (!shared) return own;
    const parts = [own, shared];
    if (s !== per) {
      parts.push('Same building as ' + (s.name || 'the reception') + ': the same floor, ceiling, light ' +
        'fittings, colours and window view.');
    }
    return parts.filter(Boolean).join(' ');
  }

  /* Take a card out of its workplace without losing a word: the building is
   * written into its own description first. A reception takes its rooms out
   * with it (each keeps the building the same way); a room goes alone.
   * Called on delete, on a kind change, and by the room card's "detach". */
  function detach(p, per) {
    if (!per) return;
    const bake = function (x, shared) {
      x.description = [String(x.description || '').trim(), shared].filter(Boolean).join(' ');
      /* remembered, so joining a workplace again does not add it twice */
      if (shared) x.bakedShared = shared; else delete x.bakedShared;
      touch(x);
    };
    if (per.site) {
      const shared = String(per.site.shared || '').trim();
      all(p).filter(function (x) { return x.siteId === per.id; }).forEach(function (room) {
        if (room.siteRole !== 'exterior') bake(room, shared);
        delete room.siteId;
      });
      return;
    }
    if (per.siteId) {
      const s = find(p, per.siteId);
      if (s && s.site && per.siteRole !== 'exterior') bake(per, String(s.site.shared || '').trim());
      delete per.siteId;
      touch(per);
    }
  }
  /* A reception that stops being a location keeps the building in its own
     text too — it no longer has a building box to show it in. */
  function setKind(p, per, kind) {
    if (per.kind === kind) return;
    if (kind !== 'place' && (per.site || per.siteId)) {
      if (per.site) {
        const shared = String(per.site.shared || '').trim();
        detach(p, per);
        per.description = [String(per.description || '').trim(), shared].filter(Boolean).join(' ');
        delete per.site;
      } else {
        detach(p, per);
      }
    }
    per.kind = kind;
    touch(per);
  }

  function remove(p, id) {
    /* Deleting a reception must not take the building out of its rooms. */
    const gone = find(p, id);
    if (gone && gone.site) detach(p, gone);
    p.personas = all(p).filter(function (x) { return x.id !== id; });
    SB.Model.eachShot(p, function (sh) {
      sh.personaIds = (sh.personaIds || []).filter(function (x) { return x !== id; });
      sh.castEnters = (sh.castEnters || []).filter(function (x) { return x !== id; });
      sh.castAuto = (sh.castAuto || []).filter(function (x) { return x !== id; });
    });
  }

  /* The subjects in a shot, in the order their reference images should be fed.
   * Deduped: a file written by hand or by another tool can name the same
   * subject twice, which listed them twice in the block and made a nonsense of
   * the image numbering ("images 1–3" for a subject holding images 1 and 3). */
  /* Somebody cast BY an @ (the @ casts them, `castAuto` remembers that) comes off the card again once no
     box on it tags them any more. Taking the @ out used to leave them cast for good, feeding a picture, with
     nothing on the card that could remove them. Cast by hand, they stay until taken off by hand. */
  function taggedOn(p, shot) {
    const on = {};
    if (SB.Refs && SB.Refs.marked) SB.Refs.marked(p, shot).forEach(function (m) { on[m.id] = 1; });
    return on;
  }
  function forShot(p, shot) {
    const seen = {};
    const auto = shot.castAuto || [];
    const on = auto.length ? taggedOn(p, shot) : {};
    return (shot.personaIds || []).map(function (id) { return find(p, id); })
      .filter(function (per) {
        if (!per || seen[per.id]) return false;
        if (auto.indexOf(per.id) >= 0 && !on[per.id]) return false;
        seen[per.id] = 1;
        return true;
      });
  }
  /* Cast by an @: remembered, so it can lapse with the tag. */
  function castByTag(shot, id) {
    shot.personaIds = shot.personaIds || [];
    if (shot.personaIds.indexOf(id) < 0) {
      shot.personaIds.push(id);
      shot.castAuto = (shot.castAuto || []).concat([id]);
    }
  }
  /* Off this card entirely: uncast, and any @ of them in its boxes left as plain text. */
  function removeFromShot(p, shot, id) {
    shot.personaIds = (shot.personaIds || []).filter(function (x) { return x !== id; });
    shot.castAuto = (shot.castAuto || []).filter(function (x) { return x !== id; });
    setEnters(shot, id, false);
    if (SB.Refs && SB.Refs.rewrite) SB.Refs.rewrite(shot, function (t) { return SB.Refs.unmark(p, t, id); });
    /* the project's own boxes are read for marks too (Refs.marked): left marked there, the person came
       straight back on the next render, ✕ and all */
    if (SB.Fields && SB.Fields.all && SB.Refs && SB.Refs.unmark) {
      SB.Fields.all(p).forEach(function (f) {
        const v = SB.Fields.value(shot, f.id);
        if (v && v.indexOf(id) >= 0) SB.Fields.set(shot, f.id, SB.Refs.unmark(p, v, id));
      });
    }
  }

  function toggleOnShot(p, shot, id) {
    shot.personaIds = shot.personaIds || [];
    const i = shot.personaIds.indexOf(id);
    shot.castAuto = (shot.castAuto || []).filter(function (x) { return x !== id; });   // by hand now
    if (i >= 0) {
      shot.personaIds.splice(i, 1);
      setEnters(shot, id, false);      // taken off the card, so not arriving on it either
    } else shot.personaIds.push(id);
  }

  /* ---- present when the shot opens, or arriving during it ----
   *
   * The first frame is one instant. Everything else about this was the writer
   * being told, in prose, to work out from the description who was already
   * there — and it got it wrong, because the CAST block reads like a guest
   * list. This is the same answer as data, so nothing has to be inferred. */
  function enters(shot, id) {
    return ((shot && shot.castEnters) || []).indexOf(id) >= 0;
  }

  function setEnters(shot, id, on) {
    if (!shot) return;
    const list = shot.castEnters = (shot.castEnters || []).slice();
    const i = list.indexOf(id);
    if (on && i < 0) list.push(id);
    if (!on && i >= 0) list.splice(i, 1);
  }

  function toggleEnters(shot, id) { setEnters(shot, id, !enters(shot, id)); }

  /* The cast as the first frame sees it. */
  function presentAtOpen(p, shot) {
    return forShot(p, shot).filter(function (per) { return !enters(shot, per.id); });
  }
  function arriving(p, shot) {
    return forShot(p, shot).filter(function (per) { return enters(shot, per.id); });
  }

  /* Who the first frame has in it, and who walks in after it.
   *
   * Two code paths used to answer this separately and disagree. The cast
   * block asked the first-frame lane and treated anybody named only for the
   * motion as an arrival — which is what writing somebody into the motion box
   * MEANS. The H3 scaffold asked only the explicit arrival mark, so the
   * ordinary way of writing an entrance produced "retained exactly from
   * <Picture 1>" about somebody who is not in <Picture 1>. One card, two
   * opposite claims, shipped in the same request.
   *
   * inFrame is a question about the PICTURE and only the first-frame lane
   * answers it. arrives is a question about the SHOT: the tick answers it,
   * and so does being absent from that lane, because writing somebody only
   * into the motion box is how you say they walk in. The tick wins where the
   * two disagree — it is also what decides whether their photograph is
   * uploaded, and the labels have to describe the call that is actually
   * made. */
  function framing(p, shot) {
    const inFrame = {};
    (SB.Refs ? SB.Refs.feed(p, shot, 'image') : []).forEach(function (e) {
      if (e.kind === 'subject' && e.subject) inFrame[e.id] = 1;
    });
    return {
      inFrame: function (id) { return !!inFrame[id] && !enters(shot, id); },
      arrives: function (id) { return !inFrame[id] || enters(shot, id); }
    };
  }

  /* Everything of one kind, in board order. */
  function ofKind(p, kind) {
    return all(p).filter(function (x) { return kindOf(x).id === kind; });
  }

  /* ---- the CAST block appended to the system instruction for one job ----
   *
   * Reference images are numbered once across the whole block, in cast order,
   * because the number is a promise about the order the images are handed to
   * the model — and that order does not restart per kind.
   */
  /* The cast block for a frame-only video job.
   *
   * This block exists to say how subjects LOOK, and on this one job that is
   * the one thing already settled: the first frame is supplied as a picture
   * and everybody in it is in it. Sent in full anyway — descriptions, wardrobe,
   * a numbered mapping for images this call never receives, and a paragraph
   * declaring all of it the authoritative record of their appearance — it read
   * as an instruction to write the appearance down, and the motion got a clause
   * at the end.
   *
   * What the writer still needs is the names to use, and the one group genuinely
   * missing from the picture: whoever arrives after it.
   */
  function videoCastBlock(p, shot, cast, model) {
    /* Who is in the picture is a question about the PICTURE, and the picture
     * was built from the first-frame lane. Asking the video lane produced the
     * inversion: somebody marked only in the motion box — which is how you
     * write a person who walks in halfway — was announced as standing in the
     * frame, while the one the frame was actually built around went unnamed.
     * The same request then carried the frame's own description saying the
     * opposite. */
    const framed = [];
    const inFrame = {};
    (SB.Refs ? SB.Refs.feed(p, shot, 'image') : []).forEach(function (e) {
      if (e.kind !== 'subject' || !e.subject) return;
      inFrame[e.id] = 1;
      framed.push(e.subject);
    });
    /* Named for the clip and not in the picture it opens on: they arrive.
     * framing() is the one answer, shared with the H3 scaffold. */
    const fr = framing(p, shot);
    const late = [];
    const isLate = {};
    cast.forEach(function (x) {
      if (fr.arrives(x.id)) { isLate[x.id] = 1; late.push(x); }
    });
    /* And everyone the frame was built around is in it, whether or not the
     * clip's own words happen to mention them — the writer needs their names
     * to say what they DO. */
    const present = framed.filter(function (x) { return !isLate[x.id]; });
    const lines = [];

    if (present.length) {
      lines.push('WHO AND WHAT IS IN THE SUPPLIED FRAME — use these names.');
      present.forEach(function (per) {
        lines.push('  ' + (per.name || 'unnamed') + ' (' + kindOf(per).one + ')');
      });
      lines.push('Use the names. Write what they DO, not how they look.');
    }

    /* The exception, and the reason this block is not simply dropped: somebody
     * who walks in after the first frame is not in the picture, so the words
     * are the only record of what they look like there will ever be.
     *
     * What is NOT missing is the entrance. "Bob enters through the far doors
     * behind her" is in the shot description, and this block used to end by
     * asking the writer to say where each one comes from and when — inviting it
     * to invent staging the board had already written down, and to overrule it
     * when the two disagreed. Appearance is the gap here; the entrance never
     * was. */
    /* Where their picture is actually going with the call, the words stop
     * being the only record and become a binding — the same job the still's
     * mapping does. Two wordings, chosen by what is carried. */
    const sending = (SB.Imagine && SB.Imagine.arrivalRefs && model)
      ? (function () {
        const slug = SB.Imagine.slugOf ? SB.Imagine.slugOf(model) : '';
        const a = SB.Imagine.arrivalRefs(p, shot, slug);
        return (a.on && a.can) ? a.people : [];
      })() : [];
    const sent = {};
    sending.forEach(function (x, i) { sent[x.id] = i + 2; });   // picture 1 is the frame

    if (late.length) {
      lines.push('');
      if (sending.length) {
        lines.push('NOT IN THE SUPPLIED FRAME — these arrive during the shot. Picture 1 is the ' +
          'frame the clip opens on; the pictures after it are them:');
        late.forEach(function (per) {
          if (!sent[per.id]) return;
          lines.push('  picture ' + sent[per.id] + ' is ' + (per.name || 'unnamed') +
            ' — match them to it exactly when they enter.');
        });
        lines.push('');
      }
      lines.push('NOT IN THE SUPPLIED FRAME — these arrive during the shot, so the words are the ' +
        'only record of what they look like:');
      late.forEach(function (per) {
        const d = describe(p, per).replace(/\s+/g, ' ').trim();
        lines.push('  ' + (per.name || 'unnamed') + ': ' + (d || '(no description yet)'));
      });
      lines.push('How and when each one enters is in the shot description. Follow it exactly — ' +
        'do not invent a door, a direction or a moment it does not give.');
    }

    return lines.join('\n');
  }

  /* The one-picture lane with a source frame: imagine.js single() uploads that frame and nothing else, so to the
     image model it is image 1 and every other reference is words. The writer was numbering by feed order
     ("Starting from image 2", "image 1 = Gus", "image 1 is a 3D blocking") for pictures that never travelled. */
  /* The blocking's cast, less anyone since taken off the card. pose.cast is the record of the blocking and is
     kept as it was, but a person removed with ✕ was still named by it ("the red figure is Ana") in every still. */
  function liveCast(p, shot) {
    const on = {};
    forShot(p, shot).forEach(function (per) { on[per.id] = 1; });
    if (SB.Refs && SB.Refs.marked) SB.Refs.marked(p, shot).forEach(function (m) { on[m.id] = 1; });
    return ((shot && shot.pose && shot.pose.cast) || []).filter(function (c) { return on[c.personaId]; });
  }
  function soleFrame(p, shot, role) {
    if (role === 'video' || !SB.Imagine || !SB.Imagine.refsFor) return null;
    const s = SB.Imagine.refsFor(p, shot, 'image');
    return s && !s.export && !s.sheet && !s.byKey && s.carries && s.first && s.first.kind === 'shot' ? s.first : null;
  }
  function block(p, shot, model, role) {
    const sole = soleFrame(p, shot, role);
    /* image N -> which subject, assigned before anything is written so the
     * per-kind sections can cite numbers the mapping will agree with.
     * Numbered for THIS lane: the two lanes feed different pictures now, and
     * a mapping that numbers one lane while the other is sent is worse than
     * no mapping at all. */
    const numbered = SB.Refs.images(p, shot, role);
    /* Every subject in the FEED, in feed order — not just the cast. A subject
     * can be marked without being cast (a mark written by hand, a name linked
     * from the card), and describing only the cast left images numbered in the
     * mapping with no entry above them, under a paragraph claiming the entries
     * above were the complete and authoritative record. */
    const cast = SB.Refs.feed(p, shot, role)
      .filter(function (e) { return e.kind === 'subject'; })
      .map(function (e) { return e.subject; });
    /* A card can feed images with nobody cast on it — a shot mark from a riff,
     * or a mark written by hand, neither of which casts anyone. Bailing on an
     * empty cast then sent the files with no mapping at all, so the prompt said
     * nothing about images the person was about to hand over. */
    if (!cast.length && !numbered.length) return '';
    /* EVERY video job takes the short block: a clip is handed this card's
     * frame and nothing else, so there is no mapping to write and no
     * appearance to bind — the frame carries it.
     *
     * This used to ask whether the model was a full-reference one, and a
     * board pointed at MiniMax H3 then got the long block: "image 1 = Bob,
     * image 2 = Nat, reference images are supplied in the numbered order
     * above", in the same request as an H3 label table saying neither
     * subject has a reference image, for a call that carries the frame
     * alone. Three answers, no two alike. */
    if (role === 'video') {
      /* Except for the one format that has a cast block of its own. H3 names
       * its people as <Subject N>, binds them to pictures, and its template
       * asks for their appearance — while this block uses plain names and
       * says to write what they DO and not how they look. Sending both put
       * two vocabularies and two opposite instructions in one request. */
      if (SB.H3 && SB.H3.stock(model)) return '';
      /* Exported (vexport.js): the files are uploaded by hand, all of them, so
         the block is the numbered list, not "the supplied frame". */
      if (model && model.export && SB.VExport) return SB.VExport.castBlock(p, shot, cast);
      return videoCastBlock(p, shot, cast, model);
    }
    /* One reference per subject, so one number — the ranges this used to
     * write ("images 3–5 — Nat") went with the list. */
    const rangeFor = function (per) {
      const mine = numbered.filter(function (e) { return e.id === per.id; })[0];
      return mine ? 'image ' + mine.n + ' — ' : '';
    };

    const lines = [];
    KINDS.forEach(function (kind) {
      const mine = cast.filter(function (x) { return kindOf(x).id === kind.id; });
      if (!mine.length) return;
      lines.push(kind.heading);
      mine.forEach(function (per, i) {
        const bits = [];
        bits.push(per.name || 'unnamed');   // its image number is in the mapping below
        const d = describe(p, per).replace(/\s+/g, ' ').trim();
        bits.push(d || '(no description yet)');
        /* Marked rather than dropped: the image numbering has to mean the same
           thing in both prompts, because it is the order the person feeding the
           model puts their files in. */
        const late = enters(shot, per.id) ? '  [ARRIVES DURING THE SHOT — NOT IN THE FIRST FRAME]' : '';
        lines.push('  ' + (i + 1) + '. ' + bits.join(': ') + late);
        if (!hasImage(per)) lines.push('     ' + kind.noImage);
      });
    });

    const subjectImages = numbered.filter(function (e) { return e.kind === 'subject'; });
    if (numbered.length) {
      /* The per-model wording is about recurring SUBJECTS ("the person in image
       * N"). Sending it when the only image is another shot's whole frame told
       * the model to treat a frame as a face. */
      const tpl = subjectImages.length
        ? ((model && typeof model.referenceTemplate === 'string')
          ? model.referenceTemplate : DEFAULT_REF_TEMPLATE)
        : '';
      const names = cast.filter(hasImage).map(function (x) { return x.name; }).join(', ');
      const onSheet0 = (SB.Imagine && SB.Imagine.sheetPlan && role !== 'video')
        ? SB.Imagine.sheetPlan(p, shot, role).length > 1 : false;
      /* On a sheet there is no "image N" to refer to — one picture, in panels
         — and the numbered wording sent the writer looking for images that do
         not exist, right above a mapping that names panels. */
      if (sole && tpl) {
        lines.push('Refer to each recurring subject by name. The only picture uploaded is the source frame (image 1): ' +
          'whoever is in it keeps exactly how they look there; anyone else is written from the words above.');
      } else if (onSheet0 && /image \{\{N\}\}/.test(tpl)) {
        lines.push('Refer to each recurring subject by name. Where this frame shows their face, hair or ' +
          'wardrobe, keep it exactly as in their panel of the sheet; where it does not, say nothing about it.');
      } else {
        lines.push(tpl.replace(/\{\{N\}\}/g, function () { return 'N'; })
          .replace(/\{\{NAME\}\}/g, names));
      }
      /* The mapping is the feed's, not this block's: a shot's own rendered
         frame is a reference like any other, and the numbers have to agree
         with the strip on the card and with the files the person is about to
         drop in. */
      const mapped = SB.Refs.images(p, shot, role);
      /* More than one reference travels as ONE picture — a sheet, each
         subject in its own panel — because the tool honours one picture and
         quietly invents the subject of any it ignores. The mapping has to
         describe that picture, or the model is told to look for images that
         do not exist. */
      const sheet = (SB.Imagine && SB.Imagine.sheetPlan && role !== 'video')
        ? SB.Imagine.sheetPlan(p, shot, role) : [];
      if (sole) {
        lines.push('  image 1 = the rendered frame of shot ' + sole.label + ' \u2014 the ONLY picture uploaded with ' +
          'this call. Nothing else listed here is in front of the model: write it from the words.');
      } else if (sheet.length > 1) {
        lines.push('  ONE picture is supplied and it is a REFERENCE SHEET: ' + sheet.length +
          ' panels on a grey ground, not a scene.');
        sheet.forEach(function (c) {
          lines.push('    the ' + c.panel + ' panel is ' + c.label +
            (c.role ? ' (' + c.role + ')' : ''));
        });
        lines.push('  Take each subject\u2019s appearance from its own panel and nothing else ' +
          'from the sheet. Do NOT reproduce the grid, the panels, the grey ground or a ' +
          'collage: the picture you are asked for is the shot described below, with these ' +
          'people and places in it looking exactly as they do in their panels.');
        lines.push('  The app opens your prompt with this panel mapping in its own words. Do not ' +
          'repeat it and do not mention the sheet, panels or a grid; name each subject as above.');
      } else {
        mapped.forEach(function (e) {
          lines.push('  image ' + e.n + ' = ' + e.label + (e.role ? ' (' + e.role + ')' : ''));
        });
      }
      /* A still push uploads ONE picture. The mapping above says all of them
         "are supplied in the numbered order", which is true of the folder a
         person hand-feeds and false of the call this app makes — so the
         writer was told to match faces against images that were never
         there. Say which one travels; the rest are description. */
      /* One picture travels, unless the door in use carries none. Asked of
         imagine.js where it is loaded; where it is not, one is the answer
         every door but the API-key one gives. */
      const sent = (SB.Imagine && SB.Imagine.refsFor)
        ? SB.Imagine.refsFor(p, shot, role)
        : { carries: mapped.length, first: mapped[0] || null };
      if (sole || sheet.length > 1) { /* said above */ }
      else if (mapped.length > 1) {
        const first = sent.first;
        lines.push(sent.carries >= mapped.length
          ? 'All ' + mapped.length + ' are uploaded with this call, in that order. Match each ' +
            'subject to its own picture exactly — the whole point of sending them is that ' +
            'these people and places look the same on every card.'
          : sent.carries
            ? 'Only image ' + ((first && first.n) || 1) + ' is actually uploaded with this ' +
              'call. The others are described above and are NOT in front of you — write them ' +
              'from the words, and do not claim to be matching a picture of them.'
            : 'None of these is uploaded with this call — every one of them is description ' +
              'only. Write them from the words above.');
      }
    }
    /* The shot description may itself name a wardrobe — older boards baked the
     * subject into every description, and that copy went stale the moment the
     * persona was edited. This block is the live record, so it is declared to
     * win outright rather than deferring to whatever the description says. */
    lines.push('These descriptions are the CURRENT and AUTHORITATIVE record of how these subjects look: ' +
      'where the shot description differs on appearance, hair, wardrobe or surroundings, follow them. ' +
      'The shot description governs what they are DOING and where.');

    /* ...and then this block, which describes a whole person, was read as a
       list of things to draw. It is not: it is what they look like WHEN YOU CAN
       SEE THEM, and a frame decides how much of that is true of itself. A
       close-up of a pair of hands says nothing about anyone's hair, and the
       block used to hand over the hair anyway, under a paragraph calling itself
       authoritative — so the hair went in. */
    lines.push('Each describes the WHOLE subject: write only the parts inside this frame.');

    /* ...and this block was being read as a guest list. It names everyone cast
     * in the shot and hands over a numbered reference image for each, which to
     * a writer looks like a manifest of who is in the picture — so somebody the
     * description had walking in later was drawn standing in the first frame.
     * What it actually answers is "how do they look", never "who is here". */
    const late = arriving(p, shot);
    if (role === 'image' || role === 'both') {
      const who = role === 'both' ? 'In the FIRST-FRAME PROMPT, only' : 'Only';
      lines.push('Being described or supplied as a reference does not put a subject in the frame: the shot ' +
        'description decides that. ' + who + ' draw those present as the shot opens' +
        (role === 'both' ? '; later arrivals belong to the video prompt.' : '.'));
      if (late.length) {
        lines.push('MARKED AS ARRIVING, AND THEREFORE ABSENT FROM THE FIRST FRAME: ' +
          late.map(function (x) { return x.name || 'unnamed'; }).join(', ') + '. ' +
          'Do not draw them, and do not hint at them with an opening door, a shadow or a ' +
          'look off-screen. The frame is what the camera sees before they arrive.');
      }
    }
    /* Only true of a frame-only model. Sent unconditionally, it reached the H3
     * job and told it not to use the <Picture N> labels that job's own template
     * demands and its self-check spends a corrective call enforcing — the two
     * halves of one request arguing with each other. With role 'video' now
     * taking the short block above, what is left here is the combined job. */
    if (numbered.length && role === 'both' && SB.Model.videoInherits(model)) {
      lines.push('The image-to-video call is given ONE picture — the first frame — so the video ' +
        'prompt must not refer to image numbers. Name people and things by name there, and do ' +
        'not describe how they look: the frame already shows it.');
    }
    /* role 'video' now says this in videoCastBlock, with the descriptions the
     * arrivals need; what reaches here is 'both' and full-reference. */
    if (late.length && (role === 'video' || role === 'both')) {
      lines.push('ARRIVING DURING THE SHOT: ' +
        late.map(function (x) { return x.name || 'unnamed'; }).join(', ') +
        ' — they enter after the first frame, so their arrival is movement this prompt covers.');
    }
    /* Last, because it overrides what everything above it says.
     *
     * A frame of another shot is not a reference to a face — it is the picture
     * this one is derived FROM, and the prompt has to come out as an edit of
     * it. Told merely how to "treat" the image, the writer ignored image 1
     * entirely and rebuilt the room from scratch, which is the one thing the
     * source frame exists to prevent. So this is a constraint on the OUTPUT,
     * and it says which instructions above it cancels. */
    /* The 3D blocking (pose.js). A mannequin picture is the most literal thing
     * a model can be handed, so this says three things plainly: take the
     * LAYOUT from it, never the mannequins; which mannequin is whom, by the
     * colour Pose Bench gave it; and — for the door that sends no picture at
     * all — the same layout in words. */
    const blocking = (role === 'image' || role === 'both')
      ? SB.Refs.feed(p, shot, 'image').filter(function (e) { return e.kind === 'pose' && e.images.length; })[0]
      : null;
    if (blocking && shot.pose) {
      /* the name a linked subject has NOW, not the one it had when blocked */
      const nowName = function (c) {
        const per = find(p, c.personaId);
        return per ? (per.name || 'unnamed') : (c.name || '');
      };
      const plan = (SB.Imagine && SB.Imagine.sheetPlan) ? SB.Imagine.sheetPlan(p, shot, 'image') : [];
      const onSheet = plan.length > 1;
      const whereOf = function (id) {
        if (onSheet) {
          const c = plan.filter(function (x) { return x.e.id === id; })[0];
          return c ? 'the ' + c.panel + ' panel' : '';
        }
        const e = numbered.filter(function (x) { return x.id === id; })[0];
        return e ? 'image ' + e.n : '';
      };
      if (sole) {
        lines.push('THE BLOCKING \u2014 this shot has a 3D blocking, but it is NOT uploaded with this call (only the ' +
          'source frame is). Its layout is given in words below. Do not mention a blocking, a render, mannequins ' +
          'or grey shapes; describe the real scene so it matches that layout.');
      } else {
      lines.push('THE BLOCKING — ' + (whereOf(blocking.id) || 'image 1') + ' is a 3D blocking of this ' +
        'exact shot: plain mannequins stand in for the people and simple grey shapes for the furniture.');
      /* The instructions about the clay render itself are written by the app, at the head of the
         prompt (clayPreamble) — in the writer's hands they were paraphrased, shortened or lost. */
      lines.push('The app opens your prompt with its own paragraph telling the image model how to use ' +
        'the blocking. Do not repeat it and do not mention the blocking, a render, mannequins, clay, ' +
        'grey shapes, a grid or a studio floor. Describe the real scene so it MATCHES the blocking: ' +
        'where each person is, which way they face, their pose and what they hold — the people ' +
        'described in this block, in the place the shot description gives.');
      }
      const who = liveCast(p, shot).map(function (c) {
        const w = sole ? '' : whereOf(c.personaId);
        return 'the ' + (c.colorName || 'grey') + ' mannequin is ' +
          nowName(c) + (w ? ' (' + w + ')' : '');
      });
      if (who.length) {
        lines.push('In the blocking, ' + who.join('; ') + '. Any other mannequin is an extra.');
      }
      if (shot.pose.text) {
        /* written with the names subjects had when it was blocked; a rename
           since then must not leave the prompt using the old one */
        let words = String(shot.pose.text);
        (shot.pose.cast || []).forEach(function (c) {
          const now = nowName(c);
          if (c.name && now && now !== c.name) words = words.split(c.name + ' (the ').join(now + ' (the ');
        });
        lines.push('The blocking, in words:');
        words.split('\n').forEach(function (l) { if (l.trim()) lines.push('  ' + l.trim()); });
      }
      lines.push('Where the shot description and the blocking disagree about where someone is or ' +
        'which way they face, follow the blocking. The description still decides who they are, what ' +
        'they wear and what is happening.');
    }

    const shots = SB.Refs.feed(p, shot, role).filter(function (e) {
      return e.kind === 'shot' && e.images.length;
    });
    if (shots.length && (role === 'image' || role === 'both')) {
      const which = shots.map(function (e, i) {
        return 'image ' + (sole ? (i ? '?' : 1) : (e.numbers[0] || '?')) + ' is the whole rendered frame of shot ' + e.label;
      }).join('; ');
      const n0 = sole ? 1 : (shots[0].numbers[0] || 1), moved = newSetup(p, shot, shots[0]);
      lines.push('THE SOURCE FRAME — READ THIS LAST, IT OVERRIDES THE ABOVE');
      if (moved) {
        lines.push(which + '. It is an earlier camera setup of this same scene: not a subject, and not the ' +
          'composition of this shot.');
        lines.push('This shot is a NEW CAMERA SETUP. ' + (moved.words ? moved.words + ' ' : '') +
          'Write it as the new camera sees it, with the camera and framing taken from the blocking: how close it is, ' +
          'who is in frame and where, and what is behind them from this angle. Do NOT write it as an edit, a crop or ' +
          'a zoom of image ' + n0 + ', and do not open with "Starting from image ' + n0 + '". The people, wardrobe, ' +
          'place, light and grade carry over from image ' + n0 + ': name them briefly, do not re-describe them at length.');
        return lines.join('\n');
      }
      lines.push(which + '. It is not a subject and not a face: it is the frame this one is ' +
        'derived from.');
      lines.push('The prompt you write is an EDIT of that frame, not a fresh description of a ' +
        'scene. Open it by naming the image — "Starting from image ' +
        n0 + ', …" — then state ONLY what changes: the camera, the ' +
        'framing, the moment. Do NOT re-describe the place, the light, the lens, the grade or ' +
        'the wardrobe, and do not re-establish the setting: all of it is inherited from that ' +
        'frame unchanged, and describing it again is what makes the edit come back as a ' +
        'different shot. Any instruction above to describe the setting, the lighting or the ' +
        'lens does not apply to what is inherited.');
    }

    return lines.join('\n');
  }

  /* ---- the clay render, in the app's own words ----
   *
   * Put at the head of a still prompt whenever the card's blocking travels
   * with it (clay_reference_prompting_plan.md): what the grey render is FOR —
   * camera, framing, positions, poses, scale — what must not be copied from
   * it, and which clay figure is whom, by the picture or sheet panel the model
   * can actually see. '' when there is no blocking, or when the push carries
   * no picture at all (the API-key door), since then it would name a picture
   * the model never gets. */
  function clayPreamble(p, shot) {
    if (!shot || !shot.pose || !shot.pose.cast) return '';
    const feed = SB.Refs.feed(p, shot, 'image');
    const blocking = feed.filter(function (e) { return e.kind === 'pose' && e.images.length; })[0];
    if (!blocking) return '';
    const sent = (SB.Imagine && SB.Imagine.refsFor) ? SB.Imagine.refsFor(p, shot, 'image') : null;
    if (sent && (sent.byKey || !sent.carries)) return '';
    // one picture travels, and it is the source frame: the blocking is not in front of the model
    if (sent && !sent.export && !sent.sheet && sent.first && sent.first.kind === 'shot') return '';
    const plan = (SB.Imagine && SB.Imagine.sheetPlan) ? SB.Imagine.sheetPlan(p, shot, 'image') : [];
    const onSheet = plan.length > 1;
    const numbered = SB.Refs.images(p, shot, 'image');
    const whereOf = function (id) {
      if (onSheet) {
        const c = plan.filter(function (x) { return x.e.id === id; })[0];
        return c ? 'the ' + c.panel + ' panel' : '';
      }
      const e = numbered.filter(function (x) { return x.id === id; })[0];
      return e && (!sent || e.n <= sent.carries) ? 'image ' + e.n : '';
    };
    const where = whereOf(blocking.id) || (onSheet ? 'the top-left panel' : 'Image 1');
    const W = where.charAt(0).toUpperCase() + where.slice(1);
    const bits = [W + ' is a grey clay layout render of this exact shot. Use it ONLY for the camera angle, ' +
      'framing, lens and perspective, where each person stands, their pose and silhouette, and scale. ' +
      'Do not reproduce its grey untextured material, mannequin bodies, featureless faces, studio floor, ' +
      'grid or backdrop.'];
    const who = liveCast(p, shot).map(function (c) {
      const per = find(p, c.personaId), name = per ? (per.name || 'unnamed') : (c.name || '');
      const pic = whereOf(c.personaId);
      return 'the ' + (c.colorName || 'grey') + ' figure is ' + name + (pic ? ' (' + pic + ')' : '');
    });
    if (who.length) {
      const w0 = who.join('; ');
      bits.push(w0.charAt(0).toUpperCase() + w0.slice(1) + '. Any other figure is an extra.');
    }
    const pics = liveCast(p, shot).filter(function (c) { return whereOf(c.personaId); });
    if (pics.length) bits.push('Take each person\u2019s face, hair, skin tone and build ONLY from their ' +
      (onSheet ? 'panel' : 'image') + '.');
    return bits.join(' ');
  }

  /* ---- which picture is whom, in the app's own words ----
   *
   * The cast block tells the WRITER that the left panel is Nat and the right
   * one Bob — and the writer is then told to call them by name, so what
   * reached the image model was "Nat leans on the counter" beside a grid of
   * faces it had no way to tie to anyone. Names mean nothing to an image
   * model; the binding has to be in the prompt it reads. So, like the clay
   * paragraph, the app writes it and puts it at the head of the still.
   *
   * '' when no picture travels (the API-key door), and for a lone picture
   * that is the blocking or a source frame: the clay paragraph and the
   * source-frame edit already say what those are. */

  /* ---- a reframe from a NEW camera position ----
   *
   * A still with a source frame (another card's render) used to be written and introduced as an EDIT of that
   * frame: "keep everything in it, the lens included, and change only what this prompt describes". Fine for a
   * new moment from the same camera. But when the card has its own blocking with the camera moved (orbited round
   * and in to a close-up), "keep the lens" plus "edit" told the model to keep the old camera, so the closest it
   * could get was a crop of the wide. With a blocking on the card, the blocking now decides the camera. The
   * source frame carries the people, wardrobe, place, light and grade. How far the camera moved, read from the
   * two blockings, is put in words, because image models follow words about the camera better than a grey render. */
  function camPos(c) {
    const t = c.target || [0, 0, 0], r = +c.radius || 0, ph = +c.phi || 0, th = +c.theta || 0;
    return [t[0] + r * Math.sin(ph) * Math.sin(th), t[1] + r * Math.cos(ph), t[2] + r * Math.sin(ph) * Math.cos(th)];
  }
  /* null: unknown (no blocking on one of them). {same:true}: the camera has not really moved. {words}: how it moved. */
  function cameraMove(p, shot, src) {
    if (!SB.Pose || !SB.Pose.sceneOf || !src) return null;
    const f = SB.Model.findShot ? SB.Model.findShot(p, src.id) : null;
    const from = f && SB.Pose.sceneOf(p, f.shot), to = SB.Pose.sceneOf(p, shot);
    const a = from && from.camera, b = to && to.camera;
    if (!a || !b || !a.radius || !b.radius) return null;
    let d = ((+b.theta || 0) - (+a.theta || 0)) * 180 / Math.PI;
    while (d > 180) d -= 360; while (d < -180) d += 360;
    const pa = camPos(a), pb = camPos(b), dy = pb[1] - pa[1], ratio = b.radius / a.radius;
    const shift = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]);
    const lens = a.mm && b.mm && Math.abs(a.mm - b.mm) >= 5;
    if (Math.abs(d) < 6 && ratio > 0.85 && ratio < 1.18 && Math.abs(dy) < 0.15 && shift < 0.3 && !lens) return { same: true };
    const bits = [];
    if (Math.abs(d) >= 6) bits.push('swung about ' + Math.round(Math.abs(d) / 5) * 5 + '\u00b0 to the ' + (d > 0 ? 'right' : 'left'));
    const x = function (r) { return (Math.round(r * 2) / 2).toString().replace(/\.0$/, ''); };
    if (ratio <= 0.85) bits.push('moved in, about ' + x(1 / ratio) + ' times closer to what it frames');
    else if (ratio >= 1.18) bits.push('pulled back, about ' + x(ratio) + ' times farther from what it frames');
    if (Math.abs(dy) >= 0.15) bits.push((dy > 0 ? 'risen' : 'dropped') + ' about ' + Math.round(Math.abs(dy) * 10) * 10 + ' cm');
    if (lens) bits.push('changed to a ' + Math.round(b.mm) + 'mm lens (it was ' + Math.round(a.mm) + 'mm)');
    if (!bits.length) bits.push('moved to a new position');
    const last = bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] : bits[0];
    return { words: 'Compared with that frame, the camera has ' + last + '.' };
  }
  /* The card's own blocking travels with the still, and its camera is not the source frame's (or can't be compared). */
  function newSetup(p, shot, src) {
    if (!src || !shot || !shot.pose) return null;
    const b = SB.Refs.feed(p, shot, 'image').filter(function (e) { return e.kind === 'pose' && e.images.length; })[0];
    if (!b) return null;
    const mv = cameraMove(p, shot, src);
    if (mv && mv.same) return null;
    return mv || { words: '' };
  }

  function refPreamble(p, shot) {
    if (!shot) return '';
    const sent = (SB.Imagine && SB.Imagine.refsFor) ? SB.Imagine.refsFor(p, shot, 'image') : null;
    if (!sent || sent.byKey || !sent.carries) return '';
    const plan = (SB.Imagine && SB.Imagine.sheetPlan) ? SB.Imagine.sheetPlan(p, shot, 'image') : [];
    const what = function (c) {
      if (c.e.kind === 'pose') return 'the 3D blocking of this shot';
      if (c.e.kind === 'shot') return 'the rendered frame of shot ' + c.label;
      return c.label + (c.role ? ' (' + c.role + ')' : '');
    };
    if (plan.length > 1) {
      const panels = plan.map(function (c) { return 'the ' + c.panel + ' panel is ' + what(c); }).join('; ');
      return 'The attached image is a REFERENCE SHEET of ' + plan.length + ' panels on a grey ground, not a ' +
        'scene: ' + panels + '. Take each subject’s face, hair, build, wardrobe and look ONLY from its ' +
        'own panel, and nothing else from the sheet. Do not reproduce the grid, the panels, the grey ground ' +
        'or a collage — the picture wanted is the single shot described below, with these subjects in it ' +
        'looking exactly as they do in their panels.';
    }
    /* Exported: every picture is uploaded, in order, so the opening names each
       one (the blocking has its own paragraph from clayPreamble). */
    if (sent.export) {
      const all = SB.Refs.images(p, shot, 'image').filter(function (e) { return e.kind !== 'pose'; });
      if (!all.length) return '';
      const say = all.map(function (e) {
        return 'image ' + e.n + ' is ' + (e.kind === 'shot' ? 'the rendered frame of shot ' + e.label : e.label) + (e.role ? ' (' + e.role + ')' : '');
      }).join('; ');
      const src = all.filter(function (e) { return e.kind === 'shot'; })[0];
      const moved = src && newSetup(p, shot, src);
      return say.charAt(0).toUpperCase() + say.slice(1) + '. ' +
        (moved ? 'Image ' + src.n + ' is an earlier camera setup of this same scene, and this shot is a NEW camera setup. ' +
          (moved.words ? moved.words + ' ' : '') + 'Take the camera position, angle, framing and lens from the blocking only. ' +
          'From image ' + src.n + ' take the people, their wardrobe, the place, the light and the grade, as they look from the ' +
          'new camera. Do not reproduce, crop or zoom into its composition. '
        : src ? 'Image ' + src.n + ' is the frame this one is edited from: keep everything in it \u2014 the place, the light, the lens ' +
          'and the grade \u2014 and change only what this prompt describes. ' : '') +
        'Match each subject exactly to their own image \u2014 face, hair, build and wardrobe' +
        (src ? '.' : ' \u2014 and take nothing else from those images: not their background, pose, framing or light.');
    }
    const first = sent.first;
    /* A reframe of another card's frame: the app says so itself, so the image model always gets it. */
    if (first && first.kind === 'shot') {
      const moved = newSetup(p, shot, first);
      if (moved) {
        return 'Image 1 is the rendered frame of shot ' + first.label + ', taken from a different camera position. ' +
          'Keep its people, wardrobe, place, light and grade, but not its framing: this shot is a new camera setup. ' +
          (moved.words ? moved.words + ' ' : '') + 'Re-shoot the scene from that new position, as described below. ' +
          'Do not simply crop or zoom into image 1.';
      }
      return 'Image 1 is the rendered frame of shot ' + first.label + '. Keep everything in it ' +
        '\u2014 the place, the people, the light, the lens and the grade \u2014 and change only what this prompt describes.';
    }
    if (!first || first.kind !== 'subject') return '';
    return 'Image 1 is ' + first.label + (first.role ? ' (' + first.role + ')' : '') + '. Wherever ' +
      first.label + ' is in this shot, match them exactly to image 1 — face, hair, build and wardrobe. ' +
      'Take nothing else from it: not its background, pose, framing or light.';
  }

  /* ---- the description says somebody walks in, but nobody is marked ----
   *
   * The mark is the only thing that makes this deterministic, so it has to be
   * findable. This is the same shape as the wardrobe sweep: the board spots the
   * contradiction and offers the fix, rather than leaving it to be discovered
   * in a rendered frame with an extra person standing in it. */
  const ARRIVAL_RE = new RegExp('\\b(' + [
    'walks? in', 'walks? into', 'steps? in', 'steps? into', 'comes? in', 'enters?', 'entering',
    'arrives?', 'arriving', 'appears?', 'joins?', 'approaches?', 'crosses into',
    /* verb-anchored only: a bare "into frame" matched "a hand comes into
     * frame", which is the commonest insert phrasing there is */
    'moves? into (?:the )?(?:frame|shot)'
  ].join('|') + ')\\b', 'i');

  /* True when the text reads as somebody turning up partway through. */
  function readsAsArrival(desc) {
    return ARRIVAL_RE.test(String(desc || ''));
  }

  /* ---- generate subjects from the brand + the master script ---- */

  /* What the writer is being asked for, per kind. The name is always a board
   * handle rather than whatever the script calls the thing, because the handle
   * is what gets typed after an @ for the rest of the project. */
  const GEN_BRIEF = {
    person: {
      ask: 'recurring on-camera',
      unit: ['person', 'people'],
      name: 'a short label for the board. If the script names this person, USE THAT NAME — it is ' +
        'what somebody will type after an @ for the rest of the project. Only invent a handle ' +
        'like "Ops lead" when the script leaves them unnamed.',
      desc: 'who they are on camera and, critically, exactly what they look like and are WEARING. ' +
        'Age range, build, hair, skin tone, and a specific outfit described down to fabric and colour. ' +
        'This text is what keeps them identical from shot to shot, so be concrete and complete. ' +
        'They are ordinary people who do this work, not models or actors: everyday faces with real asymmetry and character, natural builds of every kind, visible age (lines, greying, a little weight), skin with its real texture. They are our clients on the day of a video shoot, so they are put together: neat, freshly styled hair, clean, well-fitted, pressed clothes, a fresh and rested look \u2014 never dishevelled, tired, scruffy or shabby. Attractive the way real people are, never glamorous: no chiselled jaws, flawless skin, perfect teeth, sculpted brows or catalogue looks. Describe one or two specific, ordinary features that make them this person.'
    },
    place: {
      ask: 'recurring',
      unit: ['location', 'locations'],
      name: 'a short label for the board — the script\'s own name for the place if it has one, ' +
        'otherwise a handle like "Server room" or "Loading bay".',
      desc: 'what the place is and exactly what it looks like: architecture, surfaces, furniture, ' +
        'light sources, time of day, and anything fixed that must not drift between shots. ' +
        'Describe the room, not the action in it.'
    },
    thing: {
      ask: 'recurring',
      unit: ['object, product or screen', 'objects, products or screens'],
      name: 'a short label for the board — the script\'s own name for it if it has one, ' +
        'otherwise a handle like "Handset" or "Dashboard".',
      desc: 'what the object is and exactly what it looks like: form, size, material, finish, ' +
        'colour, and any logo, label or on-screen state that has to be identical every time. ' +
        'Do not invent a brand name, logo, model number or asset tag: if the script does not ' +
        'name one, say the surface is unbranded and leave any screen text generic.'
    }
  };

  const GEN_SCHEMA = {
    type: 'OBJECT',
    properties: {
      personas: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            description: { type: 'STRING' },
            imagePrompt: { type: 'STRING' }
          },
          required: ['name', 'description', 'imagePrompt']
        }
      }
    },
    required: ['personas']
  };

  function generate(p, count, extraNote, kind) {
    const k = kindOf({ kind: kind });
    const brief = GEN_BRIEF[k.id];
    const script = (p.master.text || '').trim();
    const descs = [];
    SB.Model.eachShot(p, function (sh) {
      const t = SB.Refs.text(p, sh);
      if (t) descs.push(t);
    });
    if (!script && !descs.length) {
      return Promise.reject(new Error('Nothing to work from yet — write some script or shot descriptions first.'));
    }

    const model = SB.Model.imageModel(p);
    const text = [
      'Read the script below and invent ' + count + ' ' + brief.ask + ' ' +
      (count === 1 ? brief.unit[0] : brief.unit[1]) + ' for this video.',
      '',
      'For each one return:',
      '- name: ' + brief.name,
      '- description: ' + brief.desc,
      '- imagePrompt: a single still-image prompt that would produce ' + k.refBrief +
      ', for ' + (model ? model.name : 'an image model') + '. It must obey the house style.',
      '',
      extraNote ? 'Additional direction: ' + extraNote + '\n' : '',
      script ? 'SCRIPT:\n' + script.slice(0, 12000) : '',
      descs.length ? '\n\nSHOT DESCRIPTIONS:\n- ' + descs.slice(0, 40).join('\n- ') : ''
    ].join('\n');

    /* The exemption comes after the brand, because the last word wins and the
     * brand's Finishing line would otherwise put a grade on every record. */
    const brand = SB.Brand.brandOf(p);
    const system = brand.enabled
      ? 'HOUSE STYLE\n\n' + brand.text + '\n\n' + SB.Brand.REFERENCE_RIDER
      : SB.Brand.REFERENCE_RIDER;

    return SB.Prompts.raw(text, GEN_SCHEMA, system).then(function (out) {
      /* a schema-less writer may call the list something else, or send the list bare */
      const list = Array.isArray(out) ? out : (out && (out.personas || out.people || out.cast ||
        Object.values(out).filter(Array.isArray)[0])) || [];
      if (!list.length) throw new Error('The writer answered without any ' + brief.unit[1] + ' \u2014 try again, or switch writer in the Create panel.');
      const made = list.filter(function (x) { return x && typeof x === 'object'; }).map(function (x) {
        return add(p, {
          kind: k.id, name: x.name, description: x.description, imagePrompt: x.imagePrompt
        });
      });
      if (!made.length) throw new Error('Nothing came back');
      return made;
    });
  }

  /* ---- Roll a person ----
   *
   * Dice, not a model: a d6 per trait, the middle faces heavy, so most rolls
   * land on the everyday person — late 20s to early 30s, middle income,
   * ordinary looks. It is a starting line for the description; the writer only
   * ever sees it later, when "write it for me" turns it into a reference prompt.
   *
   * Origin: 1–3 American (a second d6 for White / Latino / Black / Asian
   * American), 4–6 a d20 on the Modern Roll Tables' country list — the same 20
   * countries whose names live in rollnames.js. The name follows the origin.
   *
   * Style is a kind of clothing, not an income (2026-12-02: "middle income …
   * nothing designer" read as a sentence about nothing, and every client's
   * people are dressed for work, not for their bank balance). A 6 on style
   * rolls a second d6 on the less common looks. Every line names what it is
   * about — "Clothing:", "Looks:" — so it still reads when the writer, or a
   * person, sees it out of order. A 6 on looks is still a real person — the
   * reference brief asks for no model looks, and this must not argue with it.
   */
  const ROLL = {
    sex: ['man', 'man', 'man', 'woman', 'woman', 'woman'],
    age: [[18, 24], [27, 33], [27, 33], [27, 33], [27, 33], [40, 65]],
    origin: ['american', 'american', 'american', 'abroad', 'abroad', 'abroad'],
    american: ['white', 'white', 'white', 'latino', 'black', 'asian'],
    style: ['professional', 'business', 'business', 'smart', 'polished', 'special'],
    special: ['vest', 'creative', 'preppy', 'monochrome', 'knitwear', 'linen'],
    looks: ['plain', 'average', 'average', 'average', 'average', 'striking']
  };
  /* where an American's name comes from: [first names, surnames] */
  const AMERICAN_NAMES = {
    white: ['United States', 'United States'],
    latino: ['Mexico', 'Mexico'],
    black: ['United States', 'United States'],
    asian: ['United States', ['China', 'Philippines', 'India', 'South Korea', 'Japan']]
  };
  const ROLL_WORDS = {
    white: { man: 'White American', woman: 'White American' },
    latino: { man: 'Latino American', woman: 'Latina American' },
    black: { man: 'Black American', woman: 'Black American' },
    asian: { man: 'Asian American', woman: 'Asian American' },
    groomed: {
      man: 'Groomed for the shoot: neat, freshly cut hair, clean-shaven or a neatly trimmed beard, clean, pressed clothes.',
      woman: 'Groomed for the shoot: neat, freshly styled hair, light natural makeup, clean, pressed clothes.'
    },
    plain: 'Looks: plain, unremarkable features.',
    average: 'Looks: ordinary, pleasant, everyday.',
    striking: 'Looks: noticeably good-looking, but a real person, not a model.'
  };
  /* Clothing styles, worded per sex so the picture is unambiguous.
   * These are always our clients, so every face is a well-put-together
   * person at work: polished, never overdressed (no ties, no evening wear),
   * never sloppy (no sweats, hoodies, leggings, graphic tees, sandals). Not
   * a creative choice to make on a roll (2026-12-02). */
  const STYLE_WORDS = {
    professional: {
      label: 'business professional',
      man: 'a well-cut navy suit, an open-collar dress shirt with no tie, polished leather shoes',
      woman: 'a tailored blazer over a silk blouse, tailored trousers, polished low heels'
    },
    business: {
      label: 'business casual',
      man: 'pressed chinos, a crisp button-down shirt, a fine-knit V-neck sweater, leather loafers',
      woman: 'tailored trousers, a soft blouse, a fine-knit cardigan, leather loafers'
    },
    smart: {
      label: 'smart casual',
      man: 'dark tailored jeans, a fitted knit polo under an unstructured blazer, clean white leather sneakers',
      woman: 'dark tailored jeans, a fitted knit top under a casual blazer, clean white leather sneakers'
    },
    polished: {
      label: 'polished casual',
      man: 'a crisp fitted polo, dark well-fitting jeans, clean leather sneakers',
      woman: 'a fine-knit sweater, dark well-fitting jeans, clean leather sneakers'
    },
    vest: {
      label: 'tech office',
      man: 'a quilted vest over a crisp oxford shirt, slim chinos, leather sneakers',
      woman: 'a quilted vest over a crisp oxford shirt, slim trousers, leather loafers'
    },
    creative: {
      label: 'polished creative',
      man: 'a rich-coloured patterned shirt, slim dark trousers, distinctive glasses, leather boots',
      woman: 'a bold patterned midi dress, a cropped tailored jacket, statement earrings, ankle boots'
    },
    preppy: {
      label: 'preppy',
      man: 'a cable-knit sweater over an oxford shirt, khaki chinos, leather loafers',
      woman: 'a cable-knit sweater over a collared shirt, khaki chinos, leather loafers'
    },
    monochrome: {
      label: 'modern minimal',
      man: 'an all-black outfit: a fine merino crewneck, tailored black trousers, minimal leather sneakers',
      woman: 'an all-black outfit: a fine merino top, tailored black trousers, minimal leather ankle boots'
    },
    knitwear: {
      label: 'refined knitwear',
      man: 'a camel merino sweater over a collared shirt, grey wool trousers, suede loafers',
      woman: 'a camel merino sweater, a pleated midi skirt or wool trousers, suede loafers'
    },
    linen: {
      label: 'summer smart',
      man: 'a crisp linen shirt, tailored stone chinos, suede loafers',
      woman: 'a crisp linen shirt, tailored wide-leg trousers, suede loafers'
    }
  };


  /* rng is Math.random unless a test hands in its own. */
  function die(n, rng) {
    return Math.min(n, 1 + Math.floor((rng || Math.random)() * n));
  }
  function d6(rng) { return die(6, rng); }
  function pick(list, rng) { return list[die(list.length, rng) - 1]; }

  function nameTable(country) {
    return (SB.RollNames || []).filter(function (x) { return x.country === country; })[0] || null;
  }

  function rollPerson(rng) {
    const dice = { sex: d6(rng), age: d6(rng), origin: d6(rng), style: d6(rng), looks: d6(rng) };
    const sex = ROLL.sex[dice.sex - 1];
    const band = ROLL.age[dice.age - 1];
    const age = band[0] + die(band[1] - band[0] + 1, rng) - 1;
    let style = ROLL.style[dice.style - 1];
    const looks = ROLL.looks[dice.looks - 1];

    let origin, people, firstFrom, lastFrom;
    const tables = SB.RollNames || [];
    if (ROLL.origin[dice.origin - 1] === 'american' || !tables.length) {
      dice.american = d6(rng);
      origin = ROLL.american[dice.american - 1];
      people = ROLL_WORDS[origin][sex];
      firstFrom = AMERICAN_NAMES[origin][0];
      lastFrom = AMERICAN_NAMES[origin][1];
      if (Array.isArray(lastFrom)) lastFrom = pick(lastFrom, rng);
    } else {
      dice.country = die(tables.length, rng);
      const t = tables[dice.country - 1];
      origin = t.country;
      people = t.people;
      firstFrom = lastFrom = t.country;
    }
    const ft = nameTable(firstFrom), lt = nameTable(lastFrom);
    const name = ft && lt ? pick(sex === 'man' ? ft.male : ft.female, rng) + ' ' + pick(lt.surnames, rng) : '';

    if (style === 'special') {            // rolled last, so the dice before it read as they always did
      dice.special = d6(rng);
      style = ROLL.special[dice.special - 1];
    }
    const sw = STYLE_WORDS[style];
    const text = (sex === 'man' ? 'Man' : 'Woman') + ', ' + age + ', ' + people + '. ' +
      'Clothing: ' + sw.label + ' — ' + sw[sex] + '. ' + ROLL_WORDS[looks] + ' ' + ROLL_WORDS.groomed[sex];
    return { dice: dice, sex: sex, age: age, origin: origin, people: people, name: name,
      style: style, looks: looks, text: text };
  }

  /* ---- Setting a person by hand ----
   *
   * The ▾ beside "roll a person" opens the traits one at a time, like the
   * workplace popover: each picked from a list or rolled on its own die. A
   * person here is the object rollPerson returns; these keep its words
   * (people, text) in step with whatever was changed. */
  function originChoices() {
    const out = ROLL.american.filter(function (k, i, a) { return a.indexOf(k) === i; })
      .map(function (k) { return { id: k, label: ROLL_WORDS[k].man.replace(/^Latino/, 'Latino/a') }; });
    (SB.RollNames || []).forEach(function (t) {
      if (t.country === 'United States') return;        // the American faces cover it
      out.push({ id: t.country, label: t.people + ' (' + t.country + ')' });
    });
    return out;
  }
  function styleChoices() {
    return Object.keys(STYLE_WORDS).map(function (k) { return { id: k, label: STYLE_WORDS[k].label }; });
  }
  const LOOKS_LABELS = { plain: 'plain', average: 'ordinary', striking: 'good-looking' };
  function looksChoices() {
    return ['plain', 'average', 'striking'].map(function (k) { return { id: k, label: LOOKS_LABELS[k] }; });
  }

  function peopleOf(origin, sex) {
    if (ROLL_WORDS[origin] && ROLL_WORDS[origin][sex]) return ROLL_WORDS[origin][sex];
    const t = nameTable(origin);
    return t ? t.people : String(origin || '');
  }
  function personText(r) {
    const sw = STYLE_WORDS[r.style] || STYLE_WORDS.business;
    return (r.sex === 'man' ? 'Man' : 'Woman') + ', ' + r.age + ', ' + r.people + '. ' +
      'Clothing: ' + sw.label + ' — ' + sw[r.sex] + '. ' + ROLL_WORDS[r.looks] + ' ' + ROLL_WORDS.groomed[r.sex];
  }
  function nameFor(r, rng) {
    let firstFrom = r.origin, lastFrom = r.origin;
    if (AMERICAN_NAMES[r.origin]) {
      firstFrom = AMERICAN_NAMES[r.origin][0];
      lastFrom = AMERICAN_NAMES[r.origin][1];
      if (Array.isArray(lastFrom)) lastFrom = pick(lastFrom, rng);
    }
    const ft = nameTable(firstFrom), lt = nameTable(lastFrom);
    return ft && lt ? pick(r.sex === 'man' ? ft.male : ft.female, rng) + ' ' + pick(lt.surnames, rng) : '';
  }
  function settle(r) {
    r.people = peopleOf(r.origin, r.sex);
    r.text = personText(r);
    return r;
  }
  /* One trait set by hand. Age is a number, the rest an id from its choices. */
  function setPersonTrait(r, k, v) {
    if (k === 'age') {
      const n = parseInt(v, 10);
      if (n >= 16 && n <= 99) r.age = n;
    } else if (k === 'name') r.name = String(v || '');
    else r[k] = v;
    return settle(r);
  }
  /* One trait rolled again, on the same dice the whole roll uses. */
  function rerollPersonTrait(r, k, rng) {
    if (['name', 'sex', 'age', 'origin', 'style', 'looks'].indexOf(k) < 0) return r;
    const x = rollPerson(rng);
    if (k === 'name') r.name = nameFor(r, rng);
    else if (k === 'origin') r.origin = x.origin;
    else r[k] = x[k];
    return settle(r);
  }

  /* Is this description one a roll wrote (and so is its name)? A re-roll may
   * rename those; a name somebody typed is theirs. */
  function looksRolled(text) {
    return /^(Man|Woman), \d+, [^.]+\. (Clothing|Money is tight|Middle income|Well off):/.test(String(text || ''));
  }

  SB.Personas = {
    ROLL: ROLL, STYLE_WORDS: STYLE_WORDS, rollPerson: rollPerson, looksRolled: looksRolled,
    originChoices: originChoices, styleChoices: styleChoices, looksChoices: looksChoices,
    personText: personText, nameFor: nameFor, setPersonTrait: setPersonTrait, rerollPersonTrait: rerollPersonTrait,
    REF_TEMPLATES: REF_TEMPLATES,
    DEFAULT_REF_TEMPLATE: DEFAULT_REF_TEMPLATE,
    KINDS: KINDS, kindOf: kindOf, ofKind: ofKind, IMAGE_ADVICE: IMAGE_ADVICE,
    newPersona: newPersona, all: all, find: find, add: add, remove: remove,
    imagesOf: imagesOf, hero: hero, hasImage: hasImage,
    setImage: setImage, clearImage: clearImage, labelImage: labelImage,
    retiredOf: retiredOf, useRetired: useRetired, dropRetired: dropRetired,
    forShot: forShot, castByTag: castByTag, removeFromShot: removeFromShot, framing: framing, clayPreamble: clayPreamble, refPreamble: refPreamble, newSetup: newSetup, cameraMove: cameraMove,toggleOnShot: toggleOnShot, block: block, generate: generate,
    enters: enters, setEnters: setEnters, toggleEnters: toggleEnters,
    presentAtOpen: presentAtOpen, arriving: arriving, ARRIVAL_RE: ARRIVAL_RE,
    readsAsArrival: readsAsArrival,
    siteOf: siteOf, roomsOf: roomsOf, describe: describe, detach: detach, setKind: setKind,
    touch: touch, editedAt: editedAt, staleFor: staleFor
  };

})(window.SB);
