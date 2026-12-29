/*
  SUMMONED CREATURES ARE THE SERVER'S (#9538).

  Playtest 15 (18 Dec 2026): "tried summoning a dremora with Sanguine Rose
  but it either didnt work or the dremora was invisible". Measured that
  night and in the fork at the commit engine\skymp pins:

  - A summon was only ever each game's own. Skyrim's SummonCreature effect
    makes the creature in the caster's game, the server never hears of it,
    and the engine's world cleaner (worldCleanerService.ts) takes every
    actor the server does not own out of each game, one a frame: the
    caster's front log lists its removals ("world cleaner removed ... not
    the server's"). So a summon flashed and went, nobody else ever saw it,
    and its blows could not count, being from an actor the server does not
    know. Every conjured creature the progression grants (Conjure Familiar,
    the atronachs, the Dremora Lord) was the same.
  - The Sanguine Rose is a staff, and a staff casts its enchantment. The
    platform looked every cast up as a spell and dropped the rest, so the
    server heard nothing of it (fork, Refs this issue: a staff's cast now
    reaches the server, from the hand that holds it).

  So the server makes the creature. On every cast the engine accepts
  (mp.onSpellCast, skill-perks.ts calls cast below), each effect of the
  spell, scroll or staff enchantment is read; the first that summons a
  creature places that creature beside its caster, as a server actor every
  game near draws, for the effect's own duration and a twentieth more for
  each of its caster's points in Conjuration (#9823). Thornswood-Last.esp turns
  every summoning effect of the load order into one that summons nothing in
  anybody's own game (scripts/mods/Build-LastPlugin.py, item 11), keeping
  its creature, so the server's is the only one: an effect summons when its
  archetype is SummonCreature (18), or Script (1) naming a creature, which
  is how the Last plugin leaves it.

  The creature is a temporary commanded spawn (#2623) that also carries
  thornswoodNpcSummon {caster}: the NPC population gives it a home that is
  its caster (npc-population-policy.ts), and the NPC runtime walks it after
  its caster and has it fight what fights its caster
  (npc-server-runtime.ts, "SUMMONS"). It is sent away (removeSpawned) when
  its time is up, when it dies, when its caster casts another, falls, or
  leaves, and is moved beside its caster when its caster goes through a
  door or further than its leash, as the game's own summon follows. One a
  caster, the game's own limit, and two for somebody who holds Binder, the
  skill tree's perk (#9823). The oldest goes when another is called.

  CREATURES AN EFFECT'S SCRIPT PLACES (#9889). Some effects name no creature
  because their script makes it: Odin's Simulacrum copies whoever it hits,
  Exhume Wolf digs up a dead one, Dawnguard's werewolf howl calls two ice
  wolves. Nobody's game runs those scripts, so the server does, and the
  engine says what one placed (mp.onEffectPlacedActor, placedByEffect
  below) before anybody sees it. It is made its caster's the way a conjured
  one is, with three differences:

  - as many as the script places: Shadow Legion copies everybody it reaches,
    and none of them sends a conjured creature away;
  - it stays where the script put it;
  - one that is dead stays until the effect ends, since Exhume Wolf's is a
    body to raise. event-handlers.ts gives the body that long (bodySeconds)
    and no loot (isSummon).

  Its script takes it away when the effect ends, whatever ended it. The
  sweep then lets go of it, and sends it away itself when its caster fell or
  left or its time is up.

  AN ENEMY'S (#10536). An enemy mage calls one the same way (npc-casting.ts):
  it stands on that mage's side, at the mage's tier, for the effect's own
  time, and goes when the mage falls.

  BANISHED (#9919). A Banish effect that lands on a creature somebody summoned
  sends it home, whoever's it is. The engine says which one it landed on, by
  the spell's level and the creature's (mp.onEffectBanish, banish below).
*/
(function () {
  'use strict';
  var g = globalThis;

  var SCRIPT = 1, SUMMON_CREATURE = 18;
  var MARK = 'thornswoodNpcSummon';
  // Set down this far in front of the caster, turned to face them.
  var AHEAD = 100;
  // And a second one this far to the right of the first.
  var ASIDE = 120;
  // Further than this from its caster in the same place, it is moved
  // beside them: the population's SUMMON_LEASH, less a step.
  var TOO_FAR = 1900;
  // A summon whose effect names no duration (a mod's) lasts the game's
  // usual minute.
  var USUAL_SECONDS = 60;

  // creature id -> { id, caster, creature, side, until (ms), cell }, the
  // oldest first. On globalThis, so a gamemode reload keeps the summons
  // standing and still sends them away.
  var called = g.__thornswoodSummonsCalled || new Map();
  g.__thornswoodSummonsCalled = called;
  // What effects' scripts placed (#9889): creature id -> { id, caster, owned
  // (its caster was here to have it), until (ms) }. Kept through a reload the same way.
  var placed = g.__thornswoodSummonsPlaced || new Map();
  g.__thornswoodSummonsPlaced = placed;
  var creatureOfEffect = new Map();

  function slog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[summons]');
    console.log(a.join(' '));
  }
  function hex(n) { return (Number(n) >>> 0).toString(16); }

  function lookup(id) {
    if (!id) { return null; }
    try { return mp.lookupEspmRecordById(id) || null; } catch (e) { return null; }
  }
  function fieldsOf(res) { return (res && res.record && res.record.fields) || []; }
  function u32(b, at) {
    if (!b || b.length < at + 4) { return null; }
    return (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000;
  }
  function globalOf(res, local) {
    if (!res || !local || typeof res.toGlobalRecordId !== 'function') { return 0; }
    try { return Number(res.toGlobalRecordId(local)) || 0; } catch (e) { return 0; }
  }

  /** The creature an effect summons, or 0. */
  function creatureOf(effectId) {
    if (creatureOfEffect.has(effectId)) { return creatureOfEffect.get(effectId); }
    var res = lookup(effectId), creature = 0;
    if (res && res.record && res.record.type === 'MGEF') {
      var data = null;
      fieldsOf(res).forEach(function (f) { if (String(f.type) === 'DATA' && !data) { data = f.data; } });
      var archetype = u32(data, 0x40);
      var named = globalOf(res, u32(data, 0x08));
      if (named && (archetype === SUMMON_CREATURE || archetype === SCRIPT)) {
        var npc = lookup(named);
        if (npc && npc.record && npc.record.type === 'NPC_') { creature = named; }
      }
    }
    creatureOfEffect.set(effectId, creature);
    return creature;
  }

  /** The first summon among a cast's effects: { creature, seconds }, or null. */
  function summonOf(spellId) {
    var res = lookup(spellId);
    var type = res && res.record && res.record.type;
    if (type !== 'SPEL' && type !== 'ENCH' && type !== 'SCRL') { return null; }
    var fields = fieldsOf(res), effect = 0;
    for (var i = 0; i < fields.length; i++) {
      var t = String(fields[i].type);
      if (t === 'EFID') { effect = globalOf(res, u32(fields[i].data, 0)); continue; }
      if (t !== 'EFIT' || !effect) { continue; }
      var creature = creatureOf(effect), duration = u32(fields[i].data, 8);
      effect = 0;
      if (creature) { return { creature: creature, seconds: duration > 0 ? duration : USUAL_SECONDS }; }
    }
    return null;
  }

  function isOnline(actorId) {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return false; }
    return online.indexOf(actorId) !== -1;
  }
  /** An enemy of the server's that stands (#10536): its own state, or null. */
  function enemyOf(actorId) {
    try {
      var s = mp.getNpcAIState(actorId);
      return s && s.isHuman === false && !s.isDead && !s.isDisabled ? s : null;
    } catch (e) { return null; }
  }
  /** Whether a creature can be this one's: somebody in the game, or an enemy. */
  function canCall(actorId) { return isOnline(actorId) || enemyOf(actorId) !== null; }
  function whereIs(actorId) {
    try {
      var cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      var pos = mp.get(actorId, 'pos'), angle = mp.get(actorId, 'angle');
      if (!cell || !Array.isArray(pos) || pos.length < 3) { return null; }
      return { cell: cell, pos: pos.slice(0, 3), facing: Array.isArray(angle) ? Number(angle[2]) || 0 : 0 };
    } catch (e) { return null; }
  }

  /** What this caster called and still has, the oldest first. */
  function calledBy(casterId) {
    var out = [];
    called.forEach(function (s) { if (s.caster === casterId) { out.push(s); } });
    return out;
  }

  /** How many creatures this caster can have at once: two with Binder. */
  function mostOf(casterId) {
    var perks = g.__thornswoodPerks;
    return perks && perks.holds(casterId, 'binder') ? 2 : 1;
  }

  /**
    Where a summon stands beside its caster: in front of them, facing them.
    side is 0 for the first and 1 for the second, to its right.
  */
  function besideOf(at, side) {
    var turn = at.facing / 180 * Math.PI, sin = Math.sin(turn), cos = Math.cos(turn);
    return {
      cellOrWorldDesc: at.cell,
      pos: [at.pos[0] + sin * AHEAD + cos * ASIDE * side, at.pos[1] + cos * AHEAD - sin * ASIDE * side, at.pos[2]],
      rot: [0, 0, (at.facing + 180) % 360]
    };
  }

  /**
    Makes ref a temporary commanded actor of casterId's, or of nobody's when
    casterId is 0, and hands it to the NPC runtime. Throws when it cannot.
  */
  function own(ref, casterId) {
    var population = g.__thornswoodNpcPopulation;
    if (!population) { throw new Error('the NPC population is not running'); }
    mp.set(ref, 'thornswoodNpcCommanded', { run: serverRunId() });
    if (casterId) { mp.set(ref, MARK, { caster: casterId }); }
    if (!population.admit(ref, mp.getNpcAIState(ref))) { throw new Error('the NPC population refused it'); }
    if (g.__thornswoodNpcRuntime) { g.__thornswoodNpcRuntime.enroll(ref); }
  }

  /** Places creature beside casterId for ms; returns its id, or 0 and why. */
  function place(casterId, creature, ms) {
    var at = whereIs(casterId);
    if (!at) { return { id: 0, why: 'the caster has no place' }; }
    var ref = 0;
    var side = calledBy(casterId).some(function (s) { return s.side === 0; }) ? 1 : 0;
    try {
      ref = mp.place(creature);
      mp.set(ref, 'locationalData', besideOf(at, side));
      own(ref, casterId);
      // An enemy's creature is as strong as whoever called it (#10536).
      var enemy = isOnline(casterId) ? null : enemyOf(casterId);
      if (enemy) { mp.setNpcDifficultyTier(ref, enemy.difficultyTier || 0); }
    } catch (e) {
      if (ref) { try { removeSpawned(ref); } catch (e2) { /* removeSpawned logs its own failures */ } }
      return { id: 0, why: String(e && e.message ? e.message : e) };
    }
    called.set(ref, { id: ref, caster: casterId, creature: creature, side: side, until: Date.now() + ms, cell: at.cell });
    return { id: ref, why: '' };
  }

  /*
    How many times its effect's duration casterId's summon lasts: their
    points in Conjuration (#9823, progression.ts summonLengthOf). A
    character that cannot be read gives the effect's own time, and the log
    says why.
  */
  function lengthOf(casterId) {
    if (!isOnline(casterId)) { return 1; }
    var C = g.__thornswoodCharacter, P = g.__thornswoodProgression;
    if (!C || !P) { slog('the character blocks are not running, so', hex(casterId) + '\'s summon lasts its own time'); return 1; }
    try { return P.summonLengthOf(C.stateOf(casterId)); }
    catch (e) {
      slog('the character of', hex(casterId), 'could not be read, so their summon lasts its own time:', e && e.message ? e.message : e);
      return 1;
    }
  }

  /*
    THE WARDING (#10548, rituals.ts) keeps summons out of one building for a
    day: a cast in there makes none, and one that stands or is led there goes.
  */
  var WARDED = 'The Warding holds over this building. Nothing summoned can stay here.';
  function warded(actorId) {
    var rituals = g.__thornswoodRituals;
    return !!rituals && rituals.wardedAt(actorId) > 0;
  }

  /** Every cast the engine accepted, from mp.onSpellCast. */
  function cast(casterId, spellId) {
    if (!canCall(casterId)) { return; }
    var summon = summonOf(spellId);
    if (!summon) { return; }
    if (warded(casterId)) { say(casterId, WARDED); slog(hex(casterId), 'cast', hex(spellId), 'in a warded building'); return; }
    var have = calledBy(casterId), room = mostOf(casterId) - 1;
    have.slice(0, Math.max(0, have.length - room)).forEach(function (s) { letGo(s, 'its caster summoned again'); });
    var seconds = summon.seconds * lengthOf(casterId);
    var made = place(casterId, summon.creature, Math.round(seconds * 1000));
    if (!made.id) {
      slog(hex(casterId), 'cast', hex(spellId), 'and its creature', hex(summon.creature), 'could not be made:', made.why);
      return;
    }
    slog(hex(casterId), 'cast', hex(spellId), 'and summoned', hex(summon.creature), 'as', hex(made.id), 'for', seconds, 's');
  }

  /** An effect's script placed ref (#9889), from mp.onEffectPlacedActor. */
  function placedByEffect(ref, casterId, targetId, effectId, seconds) {
    var lasts = seconds > 0 ? seconds : USUAL_SECONDS;
    var owned = canCall(casterId);
    try { own(ref, owned ? casterId : 0); }
    catch (e) {
      slog('what the script of', hex(effectId), 'cast by', hex(casterId), 'placed could not be kept:', e && e.message ? e.message : e);
      removeSpawned(ref);
      return;
    }
    placed.set(ref, { id: ref, caster: casterId, owned: owned, until: Date.now() + lasts * 1000 });
    slog('the script of', hex(effectId), 'cast by', hex(casterId), 'on', hex(targetId), 'placed', hex(ref), 'for', lasts, 's');
    // The next sweep sends it away.
    if (owned && warded(ref)) { say(casterId, WARDED); }
  }

  /** Sends away a creature somebody called or a script placed. */
  function letGo(s, why) {
    placed.delete(s.id);
    called.delete(s.id);
    if (!removeSpawned(s.id)) {
      slog('the creature', hex(s.id), 'of', hex(s.caster), 'could not be sent away (' + why + '); the log above says why');
      return;
    }
    slog('sent away', hex(s.id), 'of', hex(s.caster) + ':', why);
  }

  /** A Banish landed on this creature (#9919), from mp.onEffectBanish. */
  function banish(id, casterId) {
    var why = 'banished by ' + hex(casterId), s = placed.get(id) || called.get(id);
    if (s) { letGo(s, why); return; }
    slog(hex(id), 'was', why, 'and is no summon that stands here');
  }

  /** How long the body of what an effect's script placed still lies, or 0. */
  function bodySeconds(actorId) {
    var s = placed.get(actorId);
    return s ? Math.max(1, Math.ceil((s.until - Date.now()) / 1000)) : 0;
  }

  /** Whether a spell made this actor: conjured, or placed by its script. */
  function isSummon(actorId) { return placed.has(actorId) || called.has(actorId); }

  /** Whose summon this is, or 0 for anybody and anything else. */
  function casterOf(actorId) {
    var s = called.get(actorId);
    if (s) { return s.caster; }
    s = placed.get(actorId);
    return s && s.owned ? s.caster : 0;
  }

  function casterGone(casterId) {
    if (!canCall(casterId)) { return true; }
    try { return mp.get(casterId, 'isDead') === true; } catch (e) { return true; }
  }

  function sweepPlaced() {
    placed.forEach(function (s) {
      var deleted = false;
      try { deleted = mp.get(s.id, 'isDeleted') === true; }
      catch (e) { placed.delete(s.id); slog(hex(s.id), 'of', hex(s.caster), 'is gone:', e); return; }
      if (deleted) { letGo(s, 'its effect ended'); return; }
      if (Date.now() >= s.until) { letGo(s, 'its time is up'); return; }
      if (s.owned && casterGone(s.caster)) { letGo(s, 'its caster fell or left'); return; }
      if (warded(s.id)) { letGo(s, 'a Warding holds there'); }
    });
  }

  /*
    Once a second: each summon whose time is up, that died, or whose caster
    fell or left is sent away; one whose caster went through a door or out
    of its leash is moved to stand beside them again.
  */
  function sweep() {
    var now = Date.now();
    called.forEach(function (s) {
      var casterId = s.caster, dead = false;
      // Nothing to send away when the server no longer has it at all.
      try { dead = mp.get(s.id, 'isDead') === true; } catch (e) { called.delete(s.id); slog(hex(s.id), 'of', hex(casterId), 'is gone:', e); return; }
      if (dead) { letGo(s, 'it fell'); return; }
      if (now >= s.until) { letGo(s, 'its time is up'); return; }
      if (casterGone(casterId)) { letGo(s, 'its caster fell or left'); return; }
      var at = whereIs(casterId), mine = whereIs(s.id);
      if (!at || !mine) { return; }
      if (warded(s.id) || warded(casterId)) { say(casterId, WARDED); letGo(s, 'a Warding holds there'); return; }
      var far = at.cell !== mine.cell ||
        Math.hypot(at.pos[0] - mine.pos[0], at.pos[1] - mine.pos[1], at.pos[2] - mine.pos[2]) > TOO_FAR;
      if (!far) { return; }
      // The game's own summon goes through a door with its caster; the
      // server's goes the same way, by the move the NPC runtime uses.
      try { mp.set(s.id, 'locationalData', besideOf(at, s.side)); }
      catch (e) { letGo(s, 'it could not follow its caster: ' + (e && e.message ? e.message : e)); return; }
      s.cell = at.cell;
      slog('moved', hex(s.id), 'to', hex(casterId), 'in', at.cell);
    });
    sweepPlaced();
  }

  if (g.__thornswoodSummonsSweep) { try { clearInterval(g.__thornswoodSummonsSweep); } catch (e) { /* the old load's timer is gone */ } }
  g.__thornswoodSummonsSweep = setInterval(guard('summons sweep', sweep), 1000);

  g.__thornswoodSummons = { cast: cast, summonOf: summonOf, sweep: sweep, calledBy: calledBy, called: called,
    placedByEffect: placedByEffect, banish: banish, placed: placed, bodySeconds: bodySeconds, isSummon: isSummon,
    casterOf: casterOf };
})();

/*
  The script of a magic effect placed an actor (EffectPlacedActorEvent.h in
  the fork): which, who cast the effect and on whom, the effect, and how many
  seconds it lasts. The actor is in the world and nobody has been told of it
  yet, so what is set here is in the first message about it.
*/
mp.onEffectPlacedActor = guard('onEffectPlacedActor', function (actorId, casterId, targetId, effectId, seconds) {
  globalThis.__thornswoodSummons.placedByEffect(actorId, casterId, targetId, effectId, seconds);
});

/*
  A Banish effect landed on a creature somebody summoned (EffectBanishEvent.h
  in the fork): the creature, who cast the Banish, and the effect. The effect's
  own script has already shown it go.
*/
mp.onEffectBanish = guard('onEffectBanish', function (actorId, casterId) {
  globalThis.__thornswoodSummons.banish(actorId, casterId);
});
