/*
  WHAT CALM, FEAR, FRENZY AND PARALYZE DO, AND FOR HOW LONG (#10534), AND
  WHAT A BROKEN WARD DOES TO WHOEVER HELD IT (#10535), AND WHO IS UNSEEN
  (#10550).

  The engine lands these spells and keeps what holds somebody
  (skymp5-server/cpp/server_guest_lib/SpellHolds.h in the fork). Before one
  takes hold it asks here (mp.onSpellHold), and this block answers how long
  it lasts, 0 for not at all. The numbers are TUNING.magic in the progression
  block, and staff change them on the XP tab of the server menu.

  Patrick's answers, 27 Dec 2026:
  - PEOPLE HELD STILL: 3 seconds, then nobody can hold them still again for
    30. A spell of an enemy's holds a person 2 seconds. Rooted counts the
    same (#10588): their feet are held, and they strike and cast as they like.
  - PEOPLE AND THE MIND: calm, fear and frenzy change nothing a person does,
    nor do being blinded or commanded (Dazzling Flash, Subjugate).
    They read how it feels, for as long as the spell lasts, and how they act
    on it is theirs. Turn Undead does nothing to a person, whatever they are
    (docs/systems/professions/mage/restoration.md).
  - BOSSES, and giants, mammoths and dragons: held still for a second, which
    stops their swing. Calm, fear, frenzy, blindness and command fail on them,
    and whoever cast it is told.
  - Every other enemy: whatever the spell says.

  - WARDS stop spells until they break, which is the engine's to do
    (SpellWards.h in the fork). The spell that breaks one staggers its holder.

  - UNSEEN: within about three metres somebody invisible is a shimmer, and
    further off nothing. No enemy sees them until they strike or touch
    something. Striking, casting and opening something end it in the engine;
    speaking ends it here. The voice service says who spoke, in the chat or on
    voice (GET /commands). Nobody has them on their near list meanwhile
    (social.ts), so no name and no look prompt gives them away.

  A BOSS is what the dungeons say is one: an actor the catalogue marks as the
  boss of its room, the boss of a built dungeon's run, the second boss an omen
  brings, and any dragon priest.

  WHAT AN ENEMY DOES ABOUT IT is the NPC runtime's: it asks
  __thornswoodNpcMagic at every step who is held, by what and by whom, who is
  unseen and how much of its sight an enemy has left. rangeOf and act are npc-casting.ts's.
*/
// ==== thornswood spell holds ====
(function () {
  'use strict';
  var g = globalThis;
  var VIEW_PROPERTY = 'thornswoodSpellFeel';
  var WARD_PROPERTY = 'thornswoodWardBroke';
  var TICK_MS = 1000;
  var MOODS = ['calm', 'fear', 'frenzy', 'command', 'blind'];
  var STILL = ['frozen', 'rooted'];
  var FEELS = {
    frozen: "You can't move.",
    calm: "A calm you can't explain settles over you.",
    fear: "A terror you can't explain takes hold of you.",
    frenzy: "A rage you can't explain takes hold of you.",
    rooted: "Your feet won't move.",
    blind: "A light blinds you. You can't see a thing.",
    command: "Somebody else's will takes hold of yours."
  };
  var USUAL = { freezePerson: 3, freezeSafe: 30, freezeByEnemy: 2, freezeBoss: 1 };
  var TOO_BIG = /(dragon(black)?race|giantrace|^c00giant|mammoth)/i;
  var PRIEST = /dragonpriest/i;
  var TURN_UNDEAD = 24;  // the effect archetype
  var turns = new Map(); // a spell -> whether it turns the undead

  // Kept through a gamemode reload: an actor -> when what holds it is over at
  // the latest, a person -> until when nobody may hold them still again, and
  // whose screen shows how they feel -> which of FEELS.
  var state = g.__thornswoodSpellHoldState ||
    (g.__thornswoodSpellHoldState = { held: new Map(), safeUntil: new Map(), shown: new Map() });
  // Who a spell or a potion hides, until they have read that it is over.
  if (!state.unseen) { state.unseen = new Set(); }

  function hlog(text) { log('spell holds: ' + text); }
  function hex(id) { return (Number(id) >>> 0).toString(16); }

  /** The number staff set, or the one agreed on. */
  function setting(key) {
    var P = g.__thornswoodProgression, magic = P && P.TUNING && P.TUNING.magic;
    var n = magic ? Number(magic[key]) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : USUAL[key];
  }

  function profileOf(id) {
    try { return Math.max(0, Number(mp.get(id, 'profileId')) || 0); }
    catch (e) { return 0; }
  }
  function isPerson(id) { return profileOf(id) > 0; }

  function cellBoss(id) {
    var loot = g.__thornswoodDungeonLoot;
    if (!loot || !loot.bossesIn) { return false; }
    var here = String(mp.getDescFromId(id)).toLowerCase();
    return loot.bossesIn(mp.get(id, 'worldOrCellDesc')).some(function (desc) { return String(desc).toLowerCase() === here; });
  }
  function runBoss(id) {
    var D = g.__thornswoodDungeons, mark = D && D.ACTOR_MARK ? mp.get(id, D.ACTOR_MARK) : null, boss = false;
    if (!mark || !D.engine) { return false; }
    D.engine.runs.forEach(function (run) {
      if (run.id !== mark.runId) { return; }
      boss = run.definition.slots.some(function (s) { return s.id === mark.slotId && s.role === 'boss'; });
    });
    return boss;
  }
  function omenBoss(id) {
    var O = g.__thornswoodDungeonOmens;
    return !!(O && O.bossOf && O.bossOf(id));
  }
  function isBoss(id) {
    return cellBoss(id) || runBoss(id) || omenBoss(id) || PRIEST.test(raceEdidOf(id));
  }

  function u32(b, at) {
    return b && b.length >= at + 4 ? (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000 : null;
  }
  function fieldsOf(res) { return (res && res.record && res.record.fields) || []; }
  /** Whether a spell, a staff or a scroll turns the undead, by its effects. */
  function turnsUndead(sourceId) {
    if (turns.has(sourceId)) { return turns.get(sourceId); }
    var res = sourceId ? mp.lookupEspmRecordById(sourceId) : null;
    var found = fieldsOf(res).some(function (f) {
      if (String(f.type) !== 'EFID') { return false; }
      return fieldsOf(mp.lookupEspmRecordById(res.toGlobalRecordId(u32(f.data, 0)))).some(function (e) {
        return String(e.type) === 'DATA' && u32(e.data, 0x40) === TURN_UNDEAD;
      });
    });
    turns.set(sourceId, found);
    return found;
  }

  /** How long this may hold them, and what whoever cast it reads when it can't. */
  function allowed(targetId, causerId, kind, seconds, sourceId, now) {
    var mood = MOODS.indexOf(kind) >= 0, still = STILL.indexOf(kind) >= 0;
    if (isPerson(targetId)) {
      if (kind === 'fear' && turnsUndead(sourceId)) { return { seconds: 0, why: "It doesn't work on a person." }; }
      if (!still) { return { seconds: seconds, why: '' }; }
      if (now < (state.safeUntil.get(targetId) || 0)) {
        return { seconds: 0, why: "They were held still a moment ago, and can't be again yet." };
      }
      var most = causerId === targetId || isPerson(causerId) ? setting('freezePerson') : setting('freezeByEnemy');
      return { seconds: Math.min(seconds, most), why: '' };
    }
    if (!mood && !still) { return { seconds: seconds, why: '' }; }
    if (!isBoss(targetId) && !TOO_BIG.test(raceEdidOf(targetId))) { return { seconds: seconds, why: '' }; }
    return mood ? { seconds: 0, why: 'Its will is too strong for that spell.' }
      : { seconds: Math.min(seconds, setting('freezeBoss')), why: '' };
  }

  function show(id, kind, seconds, now) {
    state.shown.set(id, kind);
    mp.set(id, VIEW_PROPERTY, { text: FEELS[kind], seconds: seconds, at: now });
  }
  function hide(id) {
    state.shown.delete(id);
    mp.set(id, VIEW_PROPERTY, { text: '', seconds: 0, at: Date.now() });
  }

  /** Before a spell takes hold of somebody, from mp.onSpellHold. */
  function onHold(targetId, causerId, kind, seconds, sourceId) {
    var now = Date.now(), answer = allowed(targetId, causerId, kind, seconds, sourceId, now);
    if (answer.seconds !== seconds) { mp.set(targetId, 'spellHoldSeconds', answer.seconds); }
    if (!(answer.seconds > 0)) {
      if (answer.why && causerId !== targetId && isPerson(causerId)) { say(causerId, answer.why); }
      return;
    }
    var over = now + answer.seconds * 1000;
    state.held.set(targetId, Math.max(over, state.held.get(targetId) || 0));
    if (kind === 'invisible' && isPerson(targetId)) { state.unseen.add(targetId); }
    if (!isPerson(targetId) || !FEELS[kind]) { return; }
    if (STILL.indexOf(kind) >= 0) { state.safeUntil.set(targetId, over + setting('freezeSafe') * 1000); }
    show(targetId, kind, answer.seconds, now);
    say(targetId, FEELS[kind]);
    hlog(hex(targetId) + ' is held by ' + kind + ' for ' + answer.seconds + ' s, from ' + hex(causerId));
  }

  /*
    A spell came at a ward (#10535). The engine has stopped what the ward could
    and let the rest through. The spell that breaks it staggers whoever held it
    and ends the cast: the hand would go on pouring magicka into a light that
    stops nothing, and their own game doesn't know the ward broke.
  */
  function onWard(holderId, casterId, left) {
    if (left > 0) { return; }
    if (isPerson(holderId)) {
      mp.set(holderId, WARD_PROPERTY, { at: Date.now() });
      say(holderId, 'Your ward breaks.');
    }
    g.__thornswoodBlows.stagger(holderId, casterId, '(ward broken)');
    hlog('the ward of ' + hex(holderId) + ' broke under a spell of ' + hex(casterId));
  }

  /** Who has just spoken, by profile: somebody unseen is seen again. */
  function spoke(profiles) {
    state.unseen.forEach(function (id) {
      if (profiles.indexOf(profileOf(id)) >= 0) { mp.endSpellHold(id, 'invisible'); }
    });
  }

  /** What the engine says holds this actor now, or null. */
  function holdOf(id) {
    var until = state.held.get(id);
    if (until === undefined) { return null; }
    // A second over: the engine's own clock ends it, not this one.
    if (Date.now() > until + 1000) { state.held.delete(id); return null; }
    var s = mp.getNpcAIState(id);
    return s && s.spellHold ? s : null;
  }
  function heldBy(id) { var s = holdOf(id); return s ? s.spellHold : ''; }
  function heldFrom(id) { var s = holdOf(id); return s ? Number(s.spellHoldFrom) || 0 : 0; }

  /*
    What the NPC runtime does about it. Somebody blinded runs without seeing
    where, which is what an enemy in fear does. Rooted, an enemy fights on from
    where it stands: the engine keeps it there.
  */
  function npcHeldBy(id) {
    var kind = heldBy(id);
    return kind === 'blind' ? 'fear' : kind === 'rooted' ? '' : kind;
  }

  /*
    How far an enemy sees, of what it usually does. Crying Eye and Elevram's
    Sty blind by 100 points and say that is a fifth less likely to notice.
  */
  function sight(id) {
    var blind = Number(mp.callPapyrusFunction('method', 'Actor', 'GetActorValue',
      { type: 'form', desc: mp.getDescFromId(id) }, ['Blindness'])) || 0;
    return Math.min(1, Math.max(0, 1 - blind / 500));
  }

  /** Whether this person is in the game, or this enemy still stands. */
  function isHere(id) {
    try {
      if (isPerson(id)) { return (mp.get(0, 'onlinePlayers') || []).indexOf(id) >= 0; }
      return mp.get(id, 'isDead') !== true;
    } catch (e) { return false; }
  }

  /* Nobody is commanded by somebody who has left. A blow ends a calm early, and one mood takes another's place, so what a
     screen shows follows what the engine says. */
  function tick() {
    var now = Date.now();
    state.shown.forEach(function (kind, id) {
      try { if (heldBy(id) !== kind) { hide(id); } }
      catch (e) { state.shown.delete(id); hlog(hex(id) + ' has left while a spell held them: ' + e); }
    });
    state.unseen.forEach(function (id) {
      try {
        if (mp.isActorInvisible(id)) { return; }
        say(id, 'You can be seen again.');
      } catch (e) { hlog(hex(id) + ' has left while unseen: ' + e); }
      state.unseen.delete(id);
    });
    state.held.forEach(function (until, id) {
      if (now > until + TICK_MS) { state.held.delete(id); return; }
      try { if (heldBy(id) === 'command' && !isHere(heldFrom(id))) { mp.endSpellHold(id, 'command'); } }
      catch (e) { state.held.delete(id); hlog(hex(id) + ' has left while a spell held them: ' + e); }
    });
    state.safeUntil.forEach(function (until, id) { if (now > until) { state.safeUntil.delete(id); } });
  }
  if (g.__thornswoodSpellHoldTimer) { clearInterval(g.__thornswoodSpellHoldTimer); }
  g.__thornswoodSpellHoldTimer = setInterval(guard('spell holds', tick), TICK_MS);

  /*
    How it feels, on their own screen under the middle of it, in the look of
    the party's line. The seconds are counted in the game that shows them, so
    its clock need not be the server's.
  */
  function ownerScript() {
    var css = '--p:min(calc(100vw / 1280),calc(100vh / 720));position:fixed;left:50%;top:calc(500 * var(--p));' +
      'transform:translateX(-50%);z-index:2147482900;pointer-events:none;' +
      'font-family:"Palatino Linotype",Palatino,Georgia,serif;font-style:italic;' +
      'font-size:max(12px,calc(18 * var(--p)));color:#f6e9c8;text-shadow:0 2px 4px rgba(0,0,0,.95);white-space:nowrap';
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value, st = ctx.state;',
      '    if (!v || typeof v !== "object" || !st) { return; }',
      '    var now = Date.now();',
      '    if (st.thornswoodFeelAt !== v.at) {',
      '      st.thornswoodFeelAt = v.at;',
      '      st.thornswoodFeelUntil = v.text ? now + Number(v.seconds) * 1000 : 0;',
      '    }',
      '    var text = now < st.thornswoodFeelUntil ? String(v.text) : "";',
      '    if ((st.thornswoodFeelShown || "") === text) { return; }',
      '    st.thornswoodFeelShown = text;',
      '    ctx.sp.browser.executeJavaScript("(function(){var d=document.getElementById(\'ts-feel\');" +',
      '      "if(!d){d=document.createElement(\'div\');d.id=\'ts-feel\';d.style.cssText=" + ' + JSON.stringify(JSON.stringify(css)) + ' +',
      '      ";document.body.appendChild(d);}d.textContent=" + JSON.stringify(text) + ";})();");',
      '  } catch (e) { ctx.sp.printConsole("thornswood spell feel: " + e); }',
      '})();'
    ].join('\n');
  }
  /** Ends the cast in the hands of whoever's ward broke, once for each. */
  function wardScript() {
    return [
      '(function(){',
      '  try {',
      '    var v = ctx.value, st = ctx.state;',
      '    if (!v || !st || st.thornswoodWardAt === v.at) { return; }',
      '    st.thornswoodWardAt = v.at;',
      '    ctx.sp.Game.getPlayer().interruptCast();',
      '  } catch (e) { ctx.sp.printConsole("thornswood ward: " + e); }',
      '})();'
    ].join('\n');
  }
  function madeAlready(name, e) {
    hlog('the property ' + name + " was made already, so its script is the last load's until a restart: " + e);
  }
  try {
    mp.makeProperty(VIEW_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, updateOwner: ownerScript(), updateNeighbor: ''
    });
  } catch (e) { madeAlready(VIEW_PROPERTY, e); }
  try {
    mp.makeProperty(WARD_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, updateOwner: wardScript(), updateNeighbor: ''
    });
  } catch (e) { madeAlready(WARD_PROPERTY, e); }

  g.__thornswoodSpellHolds = { onHold: onHold, onWard: onWard, isBoss: isBoss, spoke: spoke, tick: tick,
    ownerScript: ownerScript, wardScript: wardScript, VIEW_PROPERTY: VIEW_PROPERTY };
  // The NPC runtime asks all six (npc-server-runtime.ts).
  g.__thornswoodNpcMagic = {
    rangeOf: function () { return 0; },
    act: function () { return 0; },
    heldBy: npcHeldBy,
    heldFrom: heldFrom,
    unseen: function (id) { return mp.isActorInvisible(id); },
    sight: sight
  };
})();

/*
  A spell is about to hold somebody (SpellHoldEvent.h in the fork): whom, who
  cast it, which of frozen, rooted, calm, fear, frenzy, command, blind, rally
  and invisible, for how many seconds, and the spell. The seconds are the
  target's spellHoldSeconds while this runs.
*/
mp.onSpellHold = guard('onSpellHold', function (targetId, causerId, kind, seconds, sourceId) {
  globalThis.__thornswoodSpellHolds.onHold(targetId, causerId, kind, seconds, sourceId);
});

/*
  A spell came at somebody who holds a ward (WardHitEvent.h in the fork): who
  holds it, who cast the spell, the spell, how much of it the ward stopped and
  how much the ward can still stop. 0 left: it broke.
*/
mp.onWardHit = guard('onWardHit', function (holderId, casterId, spellId, stopped, left) {
  globalThis.__thornswoodSpellHolds.onWard(holderId, casterId, left);
});
// ==== end thornswood spell holds ====
