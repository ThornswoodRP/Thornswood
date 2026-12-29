// ==== thornswood plague ====
/*
  WHO CATCHES THE PLAGUE, AND FROM WHAT (#10494).

  A world event may spread a plague (plague in game/data/world-events.json,
  world-events.ts): Peryite's, in the Cleansing of Falkreath. The disease itself
  is the injury and disease block's sixth, with its three stages, what they cost
  and what cures them (PLAGUE there). This block says how it gets into somebody.

    A BLOW     from one of the event's own that took health (inBlow, asked by
               the injury block, which measures the blow).
    THE GROUND of the event, for somebody without the right party: three or more
               people, one of them in a faction the event names (quest). The
               designer had them die of an unknown illness. Patrick, 27 December
               2026: they get sick, and never die of it. A road runs through
               Falkreath, so it takes most of two minutes there before anything
               shows, and somebody who rides through never feels it.
    A POOL     of it, or a cloud (a thing of the event with reach), for anybody
               who stands in it.
    SOMEBODY   at the worst stage, to whoever stays near them for a minute
               (Patrick, the same day: it can leave Falkreath, but slowly).
               Near is 7 metres.

  IT ENDS WITH THE EVENT. Once no event spreads it, everybody who has it is
  rid of it on their next tick, also somebody who was away.

  Somebody in god mode catches nothing. The clocks here are kept in memory and
  start again with the server: a restart gives everybody their minute back.
*/
(function () {
  'use strict';
  var g = globalThis;
  var TICK_MS = 10000, METRE = 70;
  var GIVES = { blow: 5, ground: 1, near: 10, pool: 8 }, NEAR = 7 * METRE, NEAR_MS = 60000;
  var LINES = {
    pool: 'The air here is foul with plague. Get out of it.',
    ground: 'A sickness hangs in the air here. Do not stay: it takes hold of you.',
    ours: 'You feel ill. There is a sickness in this place, and your kind knows its like.'
  };
  var here = {}, close = {}, choking = {};

  function events() { return g.__thornswoodWorldEvents; }
  // The event that spreads one, null for none, undefined when nobody can say.
  function source() { var E = events(); return E && E.plague ? E.plague() : undefined; }
  function on() { var s = source(); return s === undefined ? undefined : !!s; }

  function inBlow(aggressorId) { var E = events(); return E && E.carries && E.carries(aggressorId) ? GIVES.blow : 0; }

  function pidOf(id) { try { return Number(mp.get(id, 'profileId')) || 0; } catch (e) { return 0; } }
  function factionsOf(pid) { var f = g.__thornswoodFactionsOf, out = typeof f === 'function' ? f(pid) : []; return Array.isArray(out) ? out : []; }
  function inOne(pid, factions) { return factionsOf(pid).some(function (f) { return factions.indexOf(f) >= 0; }); }
  /* Whether somebody's party may go in without the ground making them sick. */
  function rightParty(pid, quest) {
    var L = g.__thornswoodLich;
    if (!quest || L && L.sideOf(pid)) { return true; }
    var S = g.__thornswoodSocial, party = S && S.partyOf ? S.partyOf(pid) : null;
    return !!party && party.members.length >= quest.least && party.members.some(function (m) { return inOne(m, quest.factions); });
  }

  function tick() {
    var from = source();
    if (!from) { here = {}; close = {}; choking = {}; return; }
    var hurt = g.__thornswoodHurt, needs = g.__thornswoodNeeds, online = mp.get(0, 'onlinePlayers') || [], now = Date.now();
    var people = [], nowHere = {}, nowClose = {}, nowChoking = {};
    online.forEach(function (id) {
      if (needs && needs.ignoresNeeds && needs.ignoresNeeds(id)) { return; }
      people.push({ id: id, cell: mp.get(id, 'worldOrCellDesc'), pos: mp.get(id, 'pos'), level: hurt.plagueOf(id) });
    });
    people.forEach(function (p) {
      if (!from.inside(p.cell, p.pos)) { return; }
      nowHere[p.id] = true;
      var pid = pidOf(p.id), right = rightParty(pid, from.quest);
      if (!here[p.id]) {
        var line = !right ? LINES.ground : from.quest && inOne(pid, from.quest.factions) ? LINES.ours : '';
        if (line) { notify(p.id, line); say(p.id, line); }
      }
      if (!right) { hurt.infect(p.id, GIVES.ground); }
      if (from.pool && from.pool(p.cell, p.pos)) {
        nowChoking[p.id] = true;
        if (!choking[p.id]) { say(p.id, LINES.pool); }
        hurt.infect(p.id, GIVES.pool);
      }
    });
    people.filter(function (p) { return p.level === 3; }).forEach(function (sick) {
      people.forEach(function (p) {
        if (p.level || p.cell !== sick.cell) { return; }
        if (Math.hypot(p.pos[0] - sick.pos[0], p.pos[1] - sick.pos[1], p.pos[2] - sick.pos[2]) > NEAR) { return; }
        // The longest anybody at the worst stage has been near them, without a gap.
        var since = close[p.id] || now;
        nowClose[p.id] = since;
      });
    });
    Object.keys(nowClose).forEach(function (id) {
      if (now - nowClose[id] < NEAR_MS) { return; }
      hurt.infect(Number(id), GIVES.near);
      delete nowClose[id];
    });
    here = nowHere; close = nowClose; choking = nowChoking;
  }

  if (g.__thornswoodPlagueTimer) { clearInterval(g.__thornswoodPlagueTimer); }
  g.__thornswoodPlagueTimer = setInterval(guard('plagueTick', tick), TICK_MS);
  g.__thornswoodPlague = { on: on, inBlow: inBlow, rightParty: rightParty, tick: tick, GIVES: GIVES, LINES: LINES };
})();
// ==== end thornswood plague ====
