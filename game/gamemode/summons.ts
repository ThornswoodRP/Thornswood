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
  game near draws, for the effect's own duration. Thornswood-Last.esp turns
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
  door or further than its leash, as the game's own summon follows. One a caster:
  the game's own limit without its Twin Souls perk, which nobody here holds.
*/
(function () {
  'use strict';
  var g = globalThis;

  var SCRIPT = 1, SUMMON_CREATURE = 18;
  var MARK = 'thornswoodNpcSummon';
  // Set down this far in front of the caster, turned to face them.
  var AHEAD = 100;
  // Further than this from its caster in the same place, it is moved
  // beside them: the population's SUMMON_LEASH, less a step.
  var TOO_FAR = 1900;
  // A summon whose effect names no duration (a mod's) lasts the game's
  // usual minute.
  var USUAL_SECONDS = 60;

  // caster id -> { id, creature, until (ms), cell }. On globalThis, so a
  // gamemode reload keeps the summons standing and still sends them away.
  var byCaster = g.__thornswoodSummonsByCaster || new Map();
  g.__thornswoodSummonsByCaster = byCaster;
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
  function whereIs(actorId) {
    try {
      var cell = String(mp.get(actorId, 'worldOrCellDesc') || '');
      var pos = mp.get(actorId, 'pos'), angle = mp.get(actorId, 'angle');
      if (!cell || !Array.isArray(pos) || pos.length < 3) { return null; }
      return { cell: cell, pos: pos.slice(0, 3), facing: Array.isArray(angle) ? Number(angle[2]) || 0 : 0 };
    } catch (e) { return null; }
  }

  function dismiss(casterId, why) {
    var s = byCaster.get(casterId);
    if (!s) { return; }
    byCaster.delete(casterId);
    if (!removeSpawned(s.id)) {
      slog('the creature', hex(s.id), 'of', hex(casterId), 'could not be sent away (' + why + '); the log above says why');
      return;
    }
    slog('sent away', hex(s.id), 'of', hex(casterId) + ':', why);
  }

  /** Where a summon stands beside its caster: in front of them, facing them. */
  function besideOf(at) {
    var turn = at.facing / 180 * Math.PI;
    return {
      cellOrWorldDesc: at.cell,
      pos: [at.pos[0] + Math.sin(turn) * AHEAD, at.pos[1] + Math.cos(turn) * AHEAD, at.pos[2]],
      rot: [0, 0, (at.facing + 180) % 360]
    };
  }

  /** Places creature beside casterId for ms; returns its id, or 0 and why. */
  function place(casterId, creature, ms) {
    var at = whereIs(casterId);
    if (!at) { return { id: 0, why: 'the caster has no place' }; }
    var ref = 0;
    try {
      ref = mp.place(creature);
      mp.set(ref, 'locationalData', besideOf(at));
      var population = g.__thornswoodNpcPopulation;
      if (!population) { throw new Error('the NPC population is not running'); }
      mp.set(ref, 'thornswoodNpcCommanded', { run: serverRunId() });
      mp.set(ref, MARK, { caster: casterId });
      if (!population.admit(ref, mp.getNpcAIState(ref))) { throw new Error('the NPC population refused it'); }
      if (g.__thornswoodNpcRuntime) { g.__thornswoodNpcRuntime.enroll(ref); }
    } catch (e) {
      if (ref) { try { removeSpawned(ref); } catch (e2) { /* removeSpawned logs its own failures */ } }
      return { id: 0, why: String(e && e.message ? e.message : e) };
    }
    byCaster.set(casterId, { id: ref, creature: creature, until: Date.now() + ms, cell: at.cell });
    return { id: ref, why: '' };
  }

  /** Every cast the engine accepted, from mp.onSpellCast. */
  function cast(casterId, spellId) {
    if (!isOnline(casterId)) { return; }
    var summon = summonOf(spellId);
    if (!summon) { return; }
    dismiss(casterId, 'its caster summoned again');
    var made = place(casterId, summon.creature, summon.seconds * 1000);
    if (!made.id) {
      slog(hex(casterId), 'cast', hex(spellId), 'and its creature', hex(summon.creature), 'could not be made:', made.why);
      return;
    }
    slog(hex(casterId), 'cast', hex(spellId), 'and summoned', hex(summon.creature), 'as', hex(made.id), 'for', summon.seconds, 's');
  }

  /*
    Once a second: each summon whose time is up, that died, or whose caster
    fell or left is sent away; one whose caster went through a door or out
    of its leash is moved to stand beside them again.
  */
  function sweep() {
    var now = Date.now();
    byCaster.forEach(function (s, casterId) {
      var dead = false;
      // Nothing to send away when the server no longer has it at all.
      try { dead = mp.get(s.id, 'isDead') === true; } catch (e) { byCaster.delete(casterId); slog(hex(s.id), 'of', hex(casterId), 'is gone:', e); return; }
      if (dead) { dismiss(casterId, 'it fell'); return; }
      if (now >= s.until) { dismiss(casterId, 'its time is up'); return; }
      var casterDead = false;
      try { casterDead = mp.get(casterId, 'isDead') === true; } catch (e) { casterDead = true; }
      if (!isOnline(casterId) || casterDead) { dismiss(casterId, 'its caster fell or left'); return; }
      var at = whereIs(casterId), mine = whereIs(s.id);
      if (!at || !mine) { return; }
      var far = at.cell !== mine.cell ||
        Math.hypot(at.pos[0] - mine.pos[0], at.pos[1] - mine.pos[1], at.pos[2] - mine.pos[2]) > TOO_FAR;
      if (!far) { return; }
      // The game's own summon goes through a door with its caster; the
      // server's goes the same way, by the move the NPC runtime uses.
      try { mp.set(s.id, 'locationalData', besideOf(at)); }
      catch (e) { dismiss(casterId, 'it could not follow its caster: ' + (e && e.message ? e.message : e)); return; }
      s.cell = at.cell;
      slog('moved', hex(s.id), 'to', hex(casterId), 'in', at.cell);
    });
  }

  if (g.__thornswoodSummonsSweep) { try { clearInterval(g.__thornswoodSummonsSweep); } catch (e) { /* the old load's timer is gone */ } }
  g.__thornswoodSummonsSweep = setInterval(guard('summons sweep', sweep), 1000);

  g.__thornswoodSummons = { cast: cast, summonOf: summonOf, dismiss: dismiss, sweep: sweep, byCaster: byCaster };
})();
