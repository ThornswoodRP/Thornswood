// ---------------------------------------------------------------------------
// THE SOUL CAIRN, WHERE THE DEAD FOR GOOD ARE (#7475).
//
// Patrick, 28 Nov 2026: "We will use Soul Cairn as the place for PKs". A
// character staff kill for good with /pk (#1010) is no longer shut out of the
// game. It keeps everything else a PK did: it holds no slot, so the account
// makes a new character in the one it freed; it is quiet, so only the staff
// member and its owner are told; the PK stays on the site's record; and an
// admin's /unpk brings it back to the living. What changed is that its owner
// can still play it, and only in the Soul Cairn: the menu offers it as "Go to
// the Soul Cairn", the site gives it a join pass, and this block puts it
// there and keeps it there.
//
// WHERE THE SOUL CAIRN IS, read out of the load order (game\data, Dawnguard):
//   - the worldspaces DLC01SoulCairn (1408) and DLC01Boneyard (528d), in
//     npc-population.json's worlds;
//   - the four rooms whose only doors open onto them, in building-holds.json's
//     refused list: the gates at 14700, 14704 and 2fe1 and Reaper's Lair
//     (6429). Nothing else's doors open onto either worldspace, and no door
//     from Tamriel reaches it (#7474, PR 7701, which also takes every NPC out
//     of it); the game reaches it only by quest scripts the server does not
//     run.
//
// WHERE A DEAD ONE ARRIVES: the spot Dawnguard places one of the souls that
// wander the start of the Soul Cairn (ref 6346, location DLC01SoulCairnStart,
// npc-population.json), the ground the realm opens onto. Not yet stood on in
// the game; a Dev check by staff is the first.
//
// HOW IT KEEPS THEM THERE. Not by noticing somebody outside and moving them
// back, but by what moves people:
//   - joining, or being killed for good while online: the first time this
//     session the tick sees a character dead for good, it is put at the
//     arrival, once, with a line, and the place it was taken from is kept on
//     the character (FROM_PROPERTY), which the server saves;
//   - dying there: the death respawn and the dead-at-login respawn wake it at
//     the arrival (event-handlers.ts, character-creation.ts);
//   - /stuck: back a few steps when those steps are in the Soul Cairn, else
//     the arrival (stuck.ts);
//   - teleports: /tp to a place, /tpto, and staff moving it (/tp <person>,
//     /bring, /goto) to anywhere outside it are refused (refuseMove), so staff
//     bring the living in for a scene and the dead stay.
//   A dead character the tick finds outside after its arrival was moved by
//   something that does not ask refuseMove: the log says where it stood, once,
//   and nothing moves it, so the cause is found and fixed there.
//
// WHAT THEY LEAVE (#10494, Patrick, 27 Dec 2026): what they carried stays
// where they fell and their home is free at once. The property block does it
// and keeps the book (WHAT A CHARACTER DEAD FOR GOOD LEAVES); the tick asks it
// before it takes anybody to the Soul Cairn, for the dead who are not in the
// world as well, and again for one an admin has brought back.
//
// AND BACK. A character with FROM_PROPERTY that is no longer dead (an admin's
// /unpk) is put back where it was taken from, once, with a line, and the
// property is cleared: at once when it is online, else when it next joins.
// ---------------------------------------------------------------------------
// ==== thornswood soul cairn ====
(function () {
  'use strict';
  var g = globalThis;

  var WORLDS = ['1408:Dawnguard.esm', '528d:Dawnguard.esm'];
  var ROOMS = ['14700:Dawnguard.esm', '14704:Dawnguard.esm', '2fe1:Dawnguard.esm', '6429:Dawnguard.esm'];
  var ARRIVAL = {
    desc: '1408:Dawnguard.esm',
    pos: [-16577.103515625, -12788.76953125, 713.5847778320312],
    rot: [0, 0, 143.2394487827058]
  };
  var FROM_PROPERTY = 'thornswoodSoulCairnFrom';
  var TICK_MS = 1000;

  var ARRIVED = 'Your character has died for good, and the dead are bound to the Soul Cairn. ' +
                'You can play this character here and nowhere else. ' +
                'A new character can be made in the slot it freed, from the menu. ' +
                'What this one carried lies where it fell, and what it held is anybody\'s to claim.';
  var HERE = 'Your character is dead for good, and its soul is bound to the Soul Cairn.';
  var BACK = 'An admin has undone your character\'s death. You are back where you were taken from.';
  var GIVEN = 'Arkay has heard a prayer for you, and you are given back. You wake in a temple. ' +
              'What you carried lies where you fell, if nobody has taken it.';
  var PRAY = 'You had dropped out. A friend can pray for you at any shrine of Arkay, and staff decide whether you are given back.';
  var REFUSED = 'That character is dead for good, and the dead stay in the Soul Cairn.';

  try {
    mp.makeProperty(FROM_PROPERTY, {
      isVisibleByOwner: false, isVisibleByNeighbors: false,
      updateOwner: '', updateNeighbor: ''
    });
  } catch (e) { /* already made by a previous load. harmless. */ }

  function slog(text) { log('soul cairn: ' + text); }

  /* By actor, kept across a hot reload: whose it is, who has been placed
     this session, who was said to stand outside, whose record was looked at. */
  var state = g.__thornswoodSoulCairnState || (g.__thornswoodSoulCairnState = {});
  ['who', 'placed', 'saidOutside', 'checked'].forEach(function (m) { if (!state[m]) { state[m] = {}; } });

  function lower(s) { return String(s || '').toLowerCase(); }
  /* Whether a worldOrCellDesc is the Soul Cairn. */
  function inIt(desc) {
    var d = lower(desc);
    return WORLDS.some(function (w) { return lower(w) === d; }) ||
           ROOMS.some(function (r) { return lower(r) === d; });
  }

  /* Whether this profile's character is dead for good, by the staff block's
     list: the door's and this server's own /pk. */
  function holds(pid) {
    var staff = g.__thornswoodStaff;
    if (!(Number(pid) > 0) || !staff || typeof staff.pkNow !== 'function') { return false; }
    try { return !!staff.pkNow(Date.now())[Number(pid)]; } catch (e) { return false; }
  }

  /* '' when this profile may be moved to desc, else the sentence that says why not. */
  function refuseMove(pid, desc) {
    if (!holds(pid) || inIt(desc)) { return ''; }
    return REFUSED;
  }

  /* Where a dead one wakes, in the shape resolveArrival answers in. */
  function wake() {
    return { destination: 'soul cairn', slot: 'arrival', cell: ARRIVAL.desc, desc: ARRIVAL.desc,
             pos: ARRIVAL.pos.slice(), rot: ARRIVAL.rot.slice(), hold: null, crimeFaction: null,
             reason: 'dead-for-good', via: 'soul-cairn' };
  }

  /* Where a character fell: where it stands, or where it was taken from. */
  function fellAt(actorId) {
    var here = actorId ? placeOf(actorId) : null;
    return here && inIt(here.desc) ? fromOf(actorId) || here : here;
  }
  /* The dead and the undone, in the world or not, against the property block's book. Only from a list that has been read. */
  function book() {
    var staff = g.__thornswoodStaff, property = g.__thornswoodProperty;
    if (!staff || !staff.pkRead || !property || !property.deathTakes) { return; }
    var dead = staff.pkNow(Date.now()), read = staff.pkRead();
    if (!read || !property.deadBefore(Object.keys(dead))) { return; }
    Object.keys(dead).forEach(function (pid) {
      if (!property.deadSettled(pid)) { property.deathTakes(pid, fellAt((mp.getActorsByProfileId(Number(pid)) || [])[0])); }
    });
    // Undone: off a list written after they went on the book.
    property.deadOnBook().forEach(function (row) { if (!dead[row.pid] && read > row.at) { property.deathReturns(row.pid); } });
  }

  function tell(pid, text) {
    var t = g.__thornswoodToProfile;
    if (t && pid) {
      try { t(pid, text); } catch (e) { slog('a line could not reach profile ' + pid + ': ' + e); }
    }
  }
  function vector(v) { return Array.isArray(v) && v.length === 3 && v.every(function (n) { return typeof n === 'number' && isFinite(n); }); }
  function placeOf(actorId) {
    try {
      var desc = mp.get(actorId, 'worldOrCellDesc'), pos = mp.get(actorId, 'pos'), rot = mp.get(actorId, 'angle');
      if (typeof desc !== 'string' || !desc || !vector(pos) || !vector(rot)) { return null; }
      return { desc: desc, pos: pos.slice(), rot: rot.slice() };
    } catch (e) { return null; }
  }
  function fromOf(actorId) {
    try {
      var f = mp.get(actorId, FROM_PROPERTY);
      return (f && typeof f.desc === 'string' && f.desc && vector(f.pos) && vector(f.rot)) ? f : null;
    } catch (e) { return null; }
  }
  function moveTo(actorId, where) {
    mp.set(actorId, 'locationalData', { cellOrWorldDesc: where.desc, pos: where.pos, rot: where.rot });
    var stuck = g.__thornswoodStuck;
    if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
  }

  /* The first time this session a dead one is seen in the world: to the
     arrival, once. An actor with no place yet is not in the world yet, so
     the first tick it has one is its arrival. */
  function arrive(pid, actorId) {
    var here = placeOf(actorId);
    if (!here) { return; }
    state.placed[actorId] = pid;
    if (inIt(here.desc)) {
      tell(pid, HERE);
      slog('profile ' + pid + ' is dead for good and already in the Soul Cairn (' + here.desc + ')');
      return;
    }
    try {
      // Where they were taken from, before the move, so an /unpk puts them back.
      mp.set(actorId, FROM_PROPERTY, here);
      moveTo(actorId, ARRIVAL);
    } catch (e) {
      slog('profile ' + pid + ' is dead for good and could not be taken to the Soul Cairn: ' + e);
      return;
    }
    tell(pid, ARRIVED);
    var prayer = g.__thornswoodEventPrayer;
    if (prayer && prayer.waiting().some(function (r) { return r.pid === pid; })) { tell(pid, PRAY); }
    slog('profile ' + pid + ' is dead for good: taken from ' + here.desc + ' ' + here.pos.map(Math.round).join(',') +
         ' to the Soul Cairn');
  }

  /*
    Somebody given back after dropping out of an event (event-crash-prayer.ts)
    wakes in the temple a death where they fell leads to. It is put on them as
    where they were taken from, so leave takes them there: now, or when they
    next join, from the Soul Cairn or from where they fell.
  */
  function wakeInTemple(pid) {
    var actorId = (mp.getActorsByProfileId(Number(pid)) || [])[0], fell = fellAt(actorId);
    if (!fell) { return; }
    var to = resolveArrival({ desc: fell.desc, pos: fell.pos, cameIn: cameInOf(actorId) });
    if (to) { mp.set(actorId, FROM_PROPERTY, { desc: to.desc, pos: to.pos.slice(), rot: to.rot.slice(), temple: true }); }
  }

  /* Back to the living (an admin's /unpk): where they were taken from, once. */
  function leave(pid, actorId) {
    var from = fromOf(actorId);
    if (!from) { return; }
    try {
      mp.set(actorId, FROM_PROPERTY, null);
      var here = placeOf(actorId);
      if (from.temple || here && inIt(here.desc)) { moveTo(actorId, from); }
    } catch (e) {
      slog('profile ' + pid + ' is no longer dead for good and could not be taken back: ' + e);
      return;
    }
    tell(pid, from.temple ? GIVEN : BACK);
    slog('profile ' + pid + ' is no longer dead for good: back to ' + from.desc + ' ' + from.pos.map(Math.round).join(','));
  }

  /*
    Once a second, and cheap: it reads who everybody online is once, the
    first tick it sees them, and after that only the dead cost a read (where
    they stand). A living character's record is looked at once a session, or
    again the moment it stops being dead.
  */
  function tick() {
    var all;
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    book();
    var here = {};
    var cc = g.__thornswoodChargen;
    function creating(a) {
      // Somebody still making a character is not in the world yet.
      try { return !!(cc && typeof cc.inCreation === 'function' && cc.inCreation(a)); } catch (e) { return false; }
    }
    for (var i = 0; i < all.length; i++) {
      var a = all[i];
      here[a] = true;
      var pid = state.who[a];
      if (!pid) {
        try { pid = Number(mp.get(a, 'profileId')) || 0; } catch (e) { pid = 0; }
        if (!(pid > 0)) { continue; }
        state.who[a] = pid;
      }
      if (holds(pid)) {
        if (state.placed[a] !== pid) {
          if (!creating(a)) { arrive(pid, a); }
          continue;
        }
        if (state.saidOutside[a]) { continue; }
        var desc = '';
        try { desc = String(mp.get(a, 'worldOrCellDesc') || ''); } catch (e) { desc = ''; }
        if (desc && !inIt(desc)) {
          state.saidOutside[a] = true;
          var now = placeOf(a);
          slog('profile ' + pid + ' is dead for good and stands outside the Soul Cairn at ' + desc + ' ' +
               (now ? now.pos.map(Math.round).join(',') : '?') + ', moved there by something that does not ask refuseMove');
        }
      } else {
        if (state.placed[a]) { delete state.placed[a]; delete state.saidOutside[a]; delete state.checked[a]; }
        if (state.checked[a] || creating(a)) { continue; }
        state.checked[a] = true;
        if (fromOf(a)) { leave(pid, a); }
      }
    }
    ['who', 'placed', 'saidOutside', 'checked'].forEach(function (m) {
      for (var k in state[m]) { if (!here[k]) { delete state[m][k]; } }
    });
  }

  if (g.__thornswoodSoulCairnTimer) { clearInterval(g.__thornswoodSoulCairnTimer); }
  g.__thornswoodSoulCairnTimer = setInterval(guard('soulCairnTick', tick), TICK_MS);

  g.__thornswoodSoulCairn = {
    WORLDS: WORLDS, ROOMS: ROOMS, ARRIVAL: ARRIVAL, FROM_PROPERTY: FROM_PROPERTY, REFUSED: REFUSED,
    inIt: inIt, holds: holds, refuseMove: refuseMove, wake: wake, wakeInTemple: wakeInTemple, tick: tick, state: state
  };
  slog('ready: the dead for good arrive at ' + ARRIVAL.desc + ' ' + ARRIVAL.pos.map(Math.round).join(','));
})();
// ==== end thornswood soul cairn ====
