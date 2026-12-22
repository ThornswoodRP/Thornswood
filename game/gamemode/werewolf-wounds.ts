// ==== thornswood werewolf wounds ====
/*
  WEREWOLVES HEAL FROM ANY BLOW THAT IS NOT SILVER (#9579). The designer's
  table for Bloated Man's Grotto: "14 hits from an iron weapon kills the
  werewolf, but the werewolf can heal from non-silver weapon attacks", so its
  tiers 3 and 4 ask for a silver weapon.

  Why here and not in the engine: the engine already does its part. It hands
  every hit to onPapyrusEvent:OnHit with the weapon that landed it, before it
  takes the blow's health, and it lets the gamemode read and write health
  (percentages). An enemy the server runs gets no health back by itself, since
  regeneration is only what a person's own game reports (ActionListener
  OnChangeValues). How a werewolf mends is the world's rule, like the perks'
  and the injury block's, which measure a blow the same way.

  The rule, as built:
  - A blow is measured the way the perks and the maneuvers measure it: health
    at the event and again on the next turn, and the difference is the blow.
  - A blow from a weapon that carries Skyrim's WeapMaterialSilver keyword
    (the silver sword and greatsword, and any mod's silver weapon that carries
    it) is a silver wound. It never heals: the health it took is taken off
    the most this werewolf can heal back to.
  - Every other blow heals. Once no blow has landed for PAUSE_MS, the
    werewolf mends PER_SECOND of its health a second, up to one less its
    silver wounds. A steady fight with iron (a blow every few seconds) still
    kills it in the 14 blows its health is tuned to; stop, and it closes up.
  - Only werewolves the server runs (race WerewolfBeastRace, nobody's
    character). A person's health is their own game's and the injury block's.
  - A werewolf's record goes when it dies or another body is loaded at its
    ID, so a new one starts whole.
*/
(function () {
  'use strict';
  var g = globalThis;

  var RULE = {
    race: 'WerewolfBeastRace',
    silver: '10aa1a:Skyrim.esm',   // KYWD WeapMaterialSilver, measured in Skyrim.esm
    PAUSE_MS: 4000,
    PER_SECOND: 0.02,
    TICK_MS: 1000
  };

  var ST = { wolves: {}, races: {}, silverOf: {}, pending: [], queued: false, lastTick: 0 };

  function wlog() {
    var line = 'werewolf: ' + Array.prototype.slice.call(arguments).join(' ');
    if (typeof log === 'function') { log(line); } else { console.log('[thornswood] ' + line); }
  }
  function has(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function hex(id) { return (Number(id) >>> 0).toString(16); }
  function now() { return Date.now(); }
  function idOfForm(v) {
    if (typeof v === 'number') { return v; }
    if (v && v.desc) {
      try { return Number(mp.getIdFromDesc(String(v.desc))) || 0; } catch (e) { return 0; }
    }
    return 0;
  }
  function health(id) {
    try {
      var p = mp.get(id, 'percentages');
      var h = p ? Number(p.health) : NaN;
      return isFinite(h) ? h : null;
    } catch (e) { return null; }
  }
  function dead(id) {
    try { return mp.get(id, 'isDead') === true; } catch (e) { return true; }
  }
  /* Which body is at this ID now: its descriptor, life and runtime body. */
  function lifeOf(id) {
    return MERCHANT_TRADING.targetIdentity(mp, id);
  }

  /* Is this body a werewolf the server runs. The race is asked once a base. */
  function isWolf(id, life) {
    if (!life) { return false; }
    var person = true;
    try { person = JSON.parse(life).profileId > 0; } catch (e) { person = true; }
    if (person) { return false; }
    var base = '';
    try { base = String(mp.get(id, 'baseDesc') || ''); } catch (e) { base = ''; }
    if (base && has(ST.races, base)) { return ST.races[base]; }
    var race = typeof raceEdidOf === 'function' ? raceEdidOf(id) : '';
    var yes = String(race).toLowerCase() === RULE.race.toLowerCase();
    if (base && race) { ST.races[base] = yes; }
    return yes;
  }

  /* Does this weapon carry the silver keyword, read off its record once. */
  function isSilver(weaponId) {
    if (!weaponId) { return false; }
    if (has(ST.silverOf, weaponId)) { return ST.silverOf[weaponId]; }
    var silver = 0;
    try { silver = Number(mp.getIdFromDesc(RULE.silver)) || 0; } catch (e) { silver = 0; }
    var res = null;
    try { res = mp.lookupEspmRecordById(weaponId) || null; } catch (e) { res = null; }
    var yes = false;
    var rec = res && res.record;
    var fields = (rec && String(rec.type) === 'WEAP' && rec.fields) || [];
    for (var i = 0; silver && !yes && i < fields.length; i++) {
      if (!fields[i] || String(fields[i].type) !== 'KWDA') { continue; }
      var b = fields[i].data || [];
      for (var at = 0; at + 3 < b.length; at += 4) {
        var local = (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16)) + b[at + 3] * 0x1000000;
        var global = local;
        if (typeof res.toGlobalRecordId === 'function') {
          try { global = Number(res.toGlobalRecordId(local)) || 0; } catch (e) { global = 0; }
        }
        if (global === silver) { yes = true; break; }
      }
    }
    ST.silverOf[weaponId] = yes;
    return yes;
  }

  /* A hit, heard from onPapyrusEvent:OnHit, before the engine takes the blow. */
  function hit(targetId, aggressor, source) {
    var target = Number(targetId) || 0;
    if (!target) { return; }
    var life = lifeOf(target);
    if (!isWolf(target, life)) { return; }
    var before = health(target);
    if (before === null || before <= 0) { return; }
    var rec = ST.wolves[target];
    if (!rec || rec.life !== life) { rec = ST.wolves[target] = { life: life, silver: 0, lastHit: 0 }; }
    rec.lastHit = now();
    ST.pending.push({ target: target, life: life, before: before, silver: isSilver(idOfForm(source)) });
    if (!ST.queued) {
      ST.queued = true;
      setTimeout(guard('werewolfBlows', flush), 0);
    }
  }

  /* The next turn: each queued blow is what health it took. */
  function flush() {
    ST.queued = false;
    var all = ST.pending;
    ST.pending = [];
    var after = {};
    for (var i = 0; i < all.length; i++) {
      var q = all[i];
      var rec = ST.wolves[q.target];
      if (!rec || rec.life !== q.life || lifeOf(q.target) !== q.life) { continue; }
      // Two blows on one werewolf before this turn: the first ends where the
      // second began, and the last ends at health now.
      var next = null;
      for (var j = i + 1; j < all.length; j++) {
        if (all[j].target === q.target && all[j].life === q.life) { next = all[j].before; break; }
      }
      if (next === null) {
        if (!has(after, q.target)) { after[q.target] = health(q.target); }
        next = after[q.target];
      }
      if (next === null) { continue; }
      var took = q.before - next;
      if (q.silver && took > 0) {
        rec.silver = Math.min(1, rec.silver + took);
        wlog('silver wound on', hex(q.target) + ':', (Math.round(took * 1000) / 10) + '%, ' +
             (Math.round(rec.silver * 1000) / 10) + '% that will not heal');
      }
    }
  }

  /* Each second: a werewolf left alone long enough mends what is not silver. */
  function tick() {
    var t = now();
    var since = ST.lastTick || (t - RULE.TICK_MS);
    ST.lastTick = t;
    for (var k in ST.wolves) {
      if (!has(ST.wolves, k)) { continue; }
      var id = Number(k);
      var rec = ST.wolves[k];
      if (dead(id) || lifeOf(id) !== rec.life) { delete ST.wolves[k]; continue; }
      if (t - rec.lastHit < RULE.PAUSE_MS) { continue; }
      var h = health(id);
      if (h === null || h <= 0) { continue; }
      var most = Math.max(0, 1 - rec.silver);
      if (h >= most) {
        if (rec.silver <= 0) { delete ST.wolves[k]; }
        continue;
      }
      // Mended only for the time it was alone: from the end of its pause, or
      // the last tick, whichever came later.
      var alone = t - Math.max(since, rec.lastHit + RULE.PAUSE_MS);
      if (alone <= 0) { continue; }
      var to = Math.min(most, h + RULE.PER_SECOND * alone / 1000);
      var p = null;
      try { p = mp.get(id, 'percentages'); } catch (e) { p = null; }
      if (!p) { continue; }
      try {
        mp.set(id, 'percentages', { health: to, magicka: Number(p.magicka), stamina: Number(p.stamina) });
      } catch (e) {
        wlog('could not mend', hex(id) + ':', e);
      }
    }
  }

  // A reload of the gamemode in place stops the last load's tick first.
  if (g.__thornswoodWerewolfTimer) { clearInterval(g.__thornswoodWerewolfTimer); }
  g.__thornswoodWerewolfTimer = setInterval(guard('werewolfTick', tick), RULE.TICK_MS);

  g.__thornswoodWerewolf = { RULE: RULE, hit: hit, flush: flush, tick: tick, isSilver: isSilver, isWolf: isWolf, state: ST };
  wlog('ready: silver wounds stay, every other wound mends', (RULE.PER_SECOND * 100) + '% a second after',
       (RULE.PAUSE_MS / 1000), 'seconds without a blow');
})();
// ==== end thornswood werewolf wounds ====
