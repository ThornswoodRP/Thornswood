// ==== thornswood mage work ====
/*
  WHAT A MAGE DOES, TOLD TO THE TRADERS' WORK FOR MAGES (#10545). Patrick, 27
  December 2026, on his page: three jobs for each school at each rank that only
  a mage can do. game/data/mage-work.json is the list, written-quests.ts carries
  the jobs out, and this says when one of their steps happened:

    write   a tome or a scroll the writing desk let somebody make
            (the-benches.ts, countCrafts)
    cast    a spell or a scroll of the book (mp.onSpellCast, skill-perks.ts)
    kill    a death whose last blow was a spell, or whose killer was called up
            by somebody: the job asks for one or the other (event-handlers.ts)
    heal    a healing spell that lands on somebody else who is hurt
            (mp OnHit, warrior-maneuvers.ts, and healed below for the engine's
            own word that health was given back)

  A creature a spell made is nobody's kill: it can be cast again.
*/
(function () {
  'use strict';
  var g = globalThis;

  // The creatures the jobs name, by the race lines of WARRIOR_KILL
  // (event-handlers.ts). Vampires of the people's races and bandits are told
  // below: a bandit has no race of their own, so their name says it.
  var LINES = { wolf: ['wolf'], skeever: ['skeever'], bear: ['bear'], troll: ['troll'], spider: ['spider'],
                undead: ['skeleton', 'draugr', 'dragon priest', 'boneman', 'keeper', 'vampire lord'] };
  var CREATURES = Object.keys(LINES).concat('bandit');
  var RACES_OF = {};
  WARRIOR_KILL.kinds.concat(WARRIOR_KILL.unnamed).forEach(function (line) {
    Object.keys(LINES).forEach(function (kind) {
      if (LINES[kind].indexOf(line[0]) >= 0) { line[2].forEach(function (race) { RACES_OF[race.toLowerCase()] = kind; }); }
    });
  });

  function mlog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[mage work]');
    console.log(a.join(' '));
  }
  function written() { return g.__thornswoodWrittenQuests || null; }
  function personal(id) {
    try { return Number(mp.get(id, 'profileId')) > 0; } catch (e) { return false; /* gone from the world */ }
  }
  function idIn(form) { return form && form.desc ? idOf(form.desc) : Number(form) || 0; }

  // By record id: a record never changes under a running server.
  var spells = {};
  /** The spell an id casts, its own or a scroll's: { name, school, rank }, or null. */
  function spellOf(id) {
    var key = String(Number(id) || 0);
    if (Object.prototype.hasOwnProperty.call(spells, key)) { return spells[key]; }
    var P = g.__thornswoodProgression, T = g.__thornswoodTomes, scroll = g.__thornswoodScrolls.scrollOf(Number(id)), out = null;
    if (scroll) { out = { name: scroll.spell, school: scroll.school, rank: scroll.rank }; }
    else {
      var desc = '';
      try { desc = String(mp.getDescFromId(Number(id)) || ''); } catch (e) { desc = ''; /* no such record */ }
      var listed = P.spellByDesc(desc), res = listed ? null : T.record.lookup(Number(id));
      if (listed) { out = { name: listed.name, school: listed.school, rank: listed.rank }; }
      else if (res && res.record && String(res.record.type) === 'SPEL') {
        var at = T.schoolAndRank(res);
        out = at ? { name: '', school: at.school, rank: at.rank } : null;
      }
    }
    spells[key] = out;
    return out;
  }

  function creaturesOf(raceEdid, name) {
    var race = String(raceEdid || '').toLowerCase(), out = [];
    if (Object.prototype.hasOwnProperty.call(RACES_OF, race)) { out.push(RACES_OF[race]); }
    else if (/^(?!falmer).*racevampire$/.test(race)) { out.push('undead'); }
    if (/^Bandit\b/.test(String(name || ''))) { out.push('bandit'); }
    return out;
  }

  function cast(casterId, spellId) {
    var w = written();
    if (!w || !personal(casterId)) { return; }
    var spell = spellOf(spellId);
    if (spell) { w.did(casterId, { do: 'cast', spell: spell.name, school: spell.school, rank: spell.rank }); }
  }

  /** The desk let somebody write count of a book or a scroll. */
  function wrote(actorId, baseId, count) {
    var w = written();
    if (!w || !(count > 0)) { return; }
    var scroll = g.__thornswoodScrolls.scrollOf(baseId), tome = scroll ? null : g.__thornswoodTomes.tomeSpell(baseId);
    if (!scroll && !tome) { return; }
    w.did(actorId, { do: 'write', what: scroll ? 'scroll' : 'tome', item: String(mp.getDescFromId(baseId)), count: count,
      spell: scroll ? scroll.spell : tome.name, school: (scroll || tome).school, rank: (scroll || tome).rank });
  }

  /** Somebody gave health back to somebody else with a spell. */
  function healed(casterId, targetId) {
    var w = written();
    if (!w || casterId === targetId || !personal(casterId) || !personal(targetId)) { return; }
    w.did(casterId, { do: 'heal', who: Number(mp.get(targetId, 'profileId')) });
  }

  // The last blow each body took: { by, school }. A blow comes before the
  // health it takes, so at a death this is the one that killed.
  var blows = new Map();
  function hit(targetId, aggressor, source) {
    var by = idIn(aggressor), from = idIn(source);
    if (!by || !from) { return; }
    if (personal(targetId)) {
      var H = g.__thornswoodHurt, life = H && H.spellRank(source) ? mp.get(targetId, 'percentages') : null;
      if (life && life.health < 1) { healed(by, targetId); }
      return;
    }
    var spell = spellOf(from);
    blows.set(targetId, { by: by, school: spell ? spell.school : '' });
  }

  function slain(killerId, victimId) {
    var blow = blows.get(victimId), w = written(), S = g.__thornswoodSummons;
    blows.delete(victimId);
    if (!w || !killerId || !S || S.isSummon(victimId)) { return; }
    var caller = S.casterOf(killerId), actor = caller || killerId;
    if (!personal(actor)) { return; }
    var victim = w.victim(victimId), creatures = creaturesOf(raceEdidOf(victimId), victim && victim.name);
    if (!creatures.length) { return; }
    w.did(actor, { do: 'kill', creatures: creatures, called: !!caller, school: !caller && blow && blow.by === killerId ? blow.school : '' });
  }

  g.__thornswoodMageWork = { CREATURES: CREATURES, spellOf: spellOf, creaturesOf: creaturesOf, cast: cast, wrote: wrote, healed: healed, hit: hit, slain: slain };
  mlog('ready:', table('MAGE_WORK').length, 'jobs');
})();
// ==== end thornswood mage work ====
