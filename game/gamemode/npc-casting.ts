/*
  WHICH SPELL AN ENEMY CASTS, AND WHEN (#10536).

  Until 28 Dec 2026 no enemy cast anything: the server runs the enemies and
  had no way to have one cast, so a warlock walked up to whoever it fought and
  used its dagger. The engine can now (ServerNpcCast in the fork): it knows
  which spells an NPC's record and staff give it, what each is for, and plays
  the cast in every game near. This block picks the spell.

  Patrick's answers, 27 Dec 2026:
  - BY TIER. Tier 1, and an enemy outside the dungeons: one simple bolt or
    stream, always the same one. Tier 2: all of its bolts and streams, and it
    heals itself and wards. Tier 3 and up: spells that reach an area, an
    armour spell, and one summon a fight.
  - THEY KEEP THEIR DISTANCE. That is the NPC runtime's to do: it asks
    __thornswoodNpcMagic at every step how far the enemy can cast (rangeOf)
    and what it does now (act), stands it still for as long as act says, and
    backs it off from whoever comes close. An enemy with nothing to cast for a
    few seconds fights as any other.
  - A SHORT FREEZE. Frost cast by a tier 4 or 5 enemy holds a person still for
    2 seconds (TUNING.magic.freezeByEnemy in the progression block), and the
    same enemy does it once in 20 (enemyFreezeEvery). Whoever was held is safe
    for a while, from anybody (spell-holds.ts).

  A ward is held against whoever cast a spell a moment ago, since it stops
  nothing else. An NPC pays no magicka: the pauses between its casts are what
  keeps it from casting without end, and they are shorter at a higher tier.
*/
// ==== thornswood npc casting ====
(function () {
  'use strict';
  var g = globalThis;
  var READ_MS = 5000;      // how long what an NPC can cast is remembered
  var FORGET_MS = 60000;   // a fight nothing was cast in for this long is over
  var ENGAGED_MS = 6000;   // a spell it began is given up after this long
  var USUAL_FREEZE_EVERY = 20;
  var FREEZE_TIER = 4;
  // Between two spells at somebody, by tier.
  var PAUSE_MS = [3500, 3500, 3000, 2500, 2000, 1500];
  // How soon the same kind may come again, and how long a held one is held.
  var AGAIN_MS = { heal: 15000, ward: 10000, armour: 60000, area: 10000 };
  var HELD_SECONDS = { stream: 3, ward: 3, heal: 3 };
  var HURT_BADLY = 0.5;    // of its health
  var AREA_NEAREST = 400;  // closer, and it stands in its own fire
  var CASTER_MS = 5000;    // how long somebody who cast counts as a caster
  var MAGIC_DAMAGE_FROST = 0x1ceae;
  var frosts = new Map();  // a spell or staff -> whether it is frost

  // Kept through a gamemode reload: an enemy -> its fight, and whoever cast a
  // spell last -> when.
  var state = g.__thornswoodNpcCastState ||
    (g.__thornswoodNpcCastState = { fights: new Map(), casters: new Map() });

  function clog(text) { log('npc casting: ' + text); }
  function hex(id) { return (Number(id) >>> 0).toString(16); }

  /** Its fight: when it cast what, what it is casting, whom it called. */
  function fightOf(npc, now) {
    var f = state.fights.get(npc);
    if (!f || now - f.seen > FORGET_MS) {
      f = { seen: now, readAt: 0, spells: [], at: {}, aimed: 0, pending: null, summoned: false, froze: 0 };
      state.fights.set(npc, f);
    }
    f.seen = now;
    if (now - f.readAt >= READ_MS) { f.spells = mp.getServerNpcSpells(npc) || []; f.readAt = now; }
    return f;
  }

  function tierOf(tier) { return Math.max(1, Math.min(5, Math.floor(Number(tier) || 0))); }
  function kindsAt(tier) { return tier >= 3 ? ['bolt', 'stream', 'area'] : ['bolt', 'stream']; }

  /** The spells it casts at somebody at this tier. */
  function aimedAt(npc, spells, tier) {
    var kinds = kindsAt(tier);
    var aimed = spells.filter(function (s) { return kinds.indexOf(s.kind) >= 0; });
    // The first tier has one, the same for the same enemy each time.
    return tier === 1 && aimed.length ? [aimed[npc % aimed.length]] : aimed;
  }
  function first(spells, kind) { return spells.find(function (s) { return s.kind === kind; }) || null; }

  function rangeOf(npc) {
    var f = fightOf(npc, Date.now());
    var tier = tierOf((mp.getNpcAIState(npc) || {}).difficultyTier);
    return aimedAt(npc, f.spells, tier).reduce(function (far, s) { return Math.max(far, s.range); }, 0);
  }

  /** What it casts now: a spell, and whether at the target or on itself. */
  function choose(npc, f, target, info, tier, now) {
    function may(kind) { return now - (f.at[kind] || -Infinity) >= (AGAIN_MS[kind] || 0); }
    var spell;
    if (tier >= 2) {
      spell = info.health < HURT_BADLY && may('heal') ? first(f.spells, 'heal') : null;
      if (spell) { return { spell: spell, onSelf: true }; }
      spell = info.seen && may('ward') && now - (state.casters.get(target) || -Infinity) < CASTER_MS ? first(f.spells, 'ward') : null;
      if (spell) { return { spell: spell, onSelf: true }; }
    }
    if (tier >= 3) {
      spell = f.summoned ? null : first(f.spells, 'summon');
      if (spell) { return { spell: spell, onSelf: true }; }
      spell = may('armour') ? first(f.spells, 'armour') : null;
      if (spell) { return { spell: spell, onSelf: true }; }
    }
    if (!info.clear || now - f.aimed < PAUSE_MS[tier]) { return null; }
    var able = aimedAt(npc, f.spells, tier).filter(function (s) {
      return s.range >= info.distance && (s.kind !== 'area' || (info.distance >= AREA_NEAREST && may('area')));
    });
    var area = able.filter(function (s) { return s.kind === 'area'; });
    var from = area.length ? area : able;
    return from.length ? { spell: from[Math.floor(Math.random() * from.length)], onSelf: false } : null;
  }

  /*
    What it does now, in milliseconds, 0 for nothing. The engine readies the
    hands or the spell first and answers how long that takes, so the same
    spell is asked for again until its cast is told (casts, below).
  */
  function act(npc, target, info) {
    var now = Date.now(), f = fightOf(npc, now), tier = tierOf(info.tier);
    var p = f.pending;
    if (!p || p.target !== target || now - p.since > ENGAGED_MS || (!p.onSelf && !info.clear)) {
      p = choose(npc, f, target, info, tier, now);
      f.pending = p;
      if (!p) { return 0; }
      p.target = target;
      p.since = now;
    }
    var busy = mp.serverNpcCast(npc, p.onSelf ? npc : target, p.spell.id, HELD_SECONDS[p.spell.kind] || 0);
    if (!(busy > 0)) { f.pending = null; }
    return busy;
  }

  /** Somebody cast something, from mp.onSpellCast. */
  function casts(casterId, spellId) {
    var now = Date.now();
    state.casters.set(casterId, now);
    var f = state.fights.get(casterId), p = f && f.pending;
    if (!p || p.spell.id !== spellId) { return; }
    f.pending = null;
    f.at[p.spell.kind] = now;
    if (p.spell.kind === 'summon') { f.summoned = true; }
    if (!p.onSelf) { f.aimed = now + (HELD_SECONDS[p.spell.kind] || 0) * 1000; }
  }

  function u32(b, at) {
    return b && b.length >= at + 4 ? (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000 : 0;
  }
  function fieldsOf(res) { return (res && res.record && res.record.fields) || []; }
  /** Whether a spell or a staff does frost damage, by its effects' keywords. */
  function isFrost(sourceId) {
    if (frosts.has(sourceId)) { return frosts.get(sourceId); }
    var res = sourceId ? mp.lookupEspmRecordById(sourceId) : null;
    var found = fieldsOf(res).some(function (f) {
      if (String(f.type) !== 'EFID') { return false; }
      var effect = mp.lookupEspmRecordById(res.toGlobalRecordId(u32(f.data, 0)));
      return fieldsOf(effect).some(function (e) {
        if (String(e.type) !== 'KWDA') { return false; }
        for (var at = 0; at + 4 <= e.data.length; at += 4) {
          if (effect.toGlobalRecordId(u32(e.data, at)) === MAGIC_DAMAGE_FROST) { return true; }
        }
        return false;
      });
    });
    frosts.set(sourceId, found);
    return found;
  }

  /** The number staff set, or the one agreed on. */
  function setting(key, usual) {
    var P = g.__thornswoodProgression, magic = P && P.TUNING && P.TUNING.magic;
    var n = magic ? Number(magic[key]) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : usual;
  }

  /** A spell of an enemy's hit a person, from mp.onBlow. */
  function hits(casterId, targetId, spellId) {
    var f = state.fights.get(casterId), now = Date.now();
    if (!f || !(Number(mp.get(targetId, 'profileId')) > 0) ||
        now - (f.froze || -Infinity) < setting('enemyFreezeEvery', USUAL_FREEZE_EVERY) * 1000 ||
        tierOf((mp.getNpcAIState(casterId) || {}).difficultyTier) < FREEZE_TIER || !isFrost(spellId)) { return; }
    // onSpellHold says for how long, and nothing for somebody held a moment ago.
    if (mp.freezeActor(targetId, casterId, setting('freezeByEnemy', 2) || 2, spellId)) {
      f.froze = now;
      clog(hex(casterId) + ' froze ' + hex(targetId) + ' with ' + hex(spellId));
    }
  }

  function sweep() {
    var now = Date.now();
    state.fights.forEach(function (f, id) { if (now - f.seen > FORGET_MS) { state.fights.delete(id); } });
    state.casters.forEach(function (at, id) { if (now - at > CASTER_MS) { state.casters.delete(id); } });
  }
  if (g.__thornswoodNpcCastTimer) { clearInterval(g.__thornswoodNpcCastTimer); }
  g.__thornswoodNpcCastTimer = setInterval(guard('npc casting', sweep), FORGET_MS);

  // The NPC runtime asks both (npc-server-runtime.ts), beside spell-holds.ts's.
  g.__thornswoodNpcMagic.rangeOf = rangeOf;
  g.__thornswoodNpcMagic.act = act;
  g.__thornswoodNpcCasting = { casts: casts, hits: hits };
})();
// ==== end thornswood npc casting ====
