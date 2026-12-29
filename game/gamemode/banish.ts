// ---------------------------------------------------------------------------
// /BANISH: HELD IN A REALM FOR A SET TIME, INSTEAD OF A BAN (#9812).
//
//    /banish <person> <realm> <how long> <why>   this one character: into the
//                                  Misty Grove or Pelagius' Mind, for 30m, 2h,
//                                  3d, 1w or forever
//    /unbanish <person>            ends it now, also for somebody who has left
//
// Patrick, 21 Dec 2026 (q-9767-realm-sentence, A): staff hold somebody in one
// of the realms only a quest leads into (REALMS in teleport.ts, #9767), timed
// on the real clock like /ban. It is on the one character; the account's
// others can still play. When it ends they go back to where they were taken
// from.
//
// WHERE IT IS KEPT: in the staff block's restraint book, beside the freezes
// and the silences (staff.ts), so a restart, a hot reload and logging out
// change nothing, and staff are told nothing was done when it could not be
// saved. One row a character: { realm, until (0 is for good), by, why, from },
// from being where they go back to, or null while they have not been taken
// yet (banished while away, or still making the character). Somebody who
// already stood in the realm when it began goes back to where a death there
// would wake them, since going back to the realm would leave them in it.
//
// HOW IT KEEPS THEM THERE is how the Soul Cairn keeps the dead for good
// (#7475): by what moves people, not by noticing them outside and moving them
// back.
//   - the first time this session a held one is seen in the world outside the
//     realm, it is taken to the arrival, once;
//   - dying, dead at login, /stuck, /tp, /tpto and every staff move ask
//     __thornswoodBoundTo below, which answers for the dead for good first and
//     for the banished after;
//   - the realm's own door out (EXITS) refuses their press (refuseDoor).
//   One the tick finds outside after its arrival was moved by something that
//   does not ask: the log says where it stood, once, and nothing moves it, so
//   the cause is found and fixed there.
//
// A freeze or a PK outranks it: somebody frozen is not banished until staff
// let them go, and one that ends meanwhile waits for the same.
// ---------------------------------------------------------------------------
// ==== thornswood banish ====
(function () {
  'use strict';
  var g = globalThis;
  var TICK_MS = 1000;
  var WHY_MOST = 300;
  var LAST_DATE = 8.64e15;          // the last moment a Date holds

  /* What people call each realm, and the doors that lead out of it: the
     Misty Grove's own door to Morvunskar, which Skyrim.esm leaves switched on.
     No door leads out of Pelagius' Mind. */
  var WORDS = {
    'misty grove': ['misty grove', 'the misty grove', 'misty', 'grove'],
    "pelagius' mind": ['pelagius mind', 'pelagiuss mind', 'mind of pelagius', 'pelagius']
  };
  var EXITS = { 'misty grove': ['3dc3f:Skyrim.esm'], "pelagius' mind": [] };

  /* By actor, kept across a hot reload: who has been placed this session, who
     was said to stand outside, and whose end could not be done or saved, which
     waits for their next session or a reload rather than being tried again
     every second. */
  var state = g.__thornswoodBanishState || (g.__thornswoodBanishState = {});
  ['placed', 'saidOutside'].forEach(function (m) { if (!state[m]) { state[m] = {}; } });
  state.unfinished = {};
  var pruneFailed = false;

  function blog(text) { log('banish: ' + text); }
  function lower(s) { return String(s || '').toLowerCase(); }
  function staff() { return g.__thornswoodStaff || null; }
  function book() { var s = staff(); return (s && s.state && s.state.banished) || {}; }
  function tell(pid, text) { var s = staff(); if (s && pid) { s.tell(pid, text); } }

  function realmOf(key) {
    var r = g.__thornswoodRealms, list = (r && r.list) || [];
    for (var i = 0; i < list.length; i++) { if (list[i].key === key) { return list[i]; } }
    return null;
  }
  /* The spot somebody arrives on, or null when the load order does not say. */
  function arrivalOf(key) {
    var realm = realmOf(key), spot = realm ? g.__thornswoodRealms.spot(realm) : null;
    return spot ? { desc: realm.desc, pos: spot.pos.slice(), rot: spot.rot.slice() } : null;
  }
  function nameOf(key) { var r = realmOf(key); return r ? r.name : key; }
  function inRealm(key, desc) { var r = realmOf(key); return !!r && lower(r.desc) === lower(desc); }

  /* The row that holds this character now, or null: over, or never banished. */
  function rowOf(pid, now) {
    var b = book(), n = Number(pid) || 0;
    if (!(n > 0) || !Object.prototype.hasOwnProperty.call(b, n)) { return null; }
    return (b[n].until === 0 || b[n].until > now) ? b[n] : null;
  }
  function untilText(row) { return staff().untilText(row.until); }

  // --------------------------------------------- who may not leave, and where --
  /*
    WHERE SOMEBODY IS BOUND, for everything that moves people: null for nearly
    everybody, else { name, arrival, inIt(desc), refusal, wake() }. The dead
    for good are the Soul Cairn block's; the banished are this one's; those who
    have risen in a world event are risen.ts's.
  */
  function boundTo(pid) {
    var cairn = g.__thornswoodSoulCairn;
    if (cairn && cairn.holds(pid)) {
      return { name: 'where the dead arrive in the Soul Cairn', how: 'soul cairn', arrival: cairn.ARRIVAL,
               inIt: cairn.inIt, refusal: cairn.REFUSED, wake: cairn.wake };
    }
    var row = rowOf(pid, Date.now());
    var arrival = row ? arrivalOf(row.realm) : null;
    if (!arrival) { return g.__thornswoodRisen ? g.__thornswoodRisen.bound(pid) : null; }
    return {
      name: 'the way into ' + nameOf(row.realm), how: 'banished', arrival: arrival,
      inIt: function (desc) { return inRealm(row.realm, desc); },
      refusal: 'That character is banished to ' + nameOf(row.realm) + ' ' + untilText(row) + ', and stays there until then or until staff end it.',
      wake: function () {
        return { destination: nameOf(row.realm), slot: 'arrival', cell: arrival.desc, desc: arrival.desc,
                 pos: arrival.pos.slice(), rot: arrival.rot.slice(), hold: null, crimeFaction: null,
                 reason: 'banished', via: 'banish' };
      }
    };
  }
  /* '' when this profile may be moved to desc, else the sentence that says why not. */
  function refuseMove(pid, desc) {
    var bound = boundTo(pid);
    return (!bound || bound.inIt(desc)) ? '' : bound.refusal;
  }
  /* A press on the realm's own way out by somebody held in it: the line that
     refuses it, or '' to let the press through. */
  function refuseDoor(refrId, actorId) {
    var b = book(), any = false;
    for (var k in b) { if (Object.prototype.hasOwnProperty.call(b, k)) { any = true; break; } }
    if (!any) { return ''; }
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return ''; }
    var row = rowOf(pid, Date.now());
    if (!row || !(EXITS[row.realm] || []).some(function (d) { return idOf(d) === Number(refrId); })) { return ''; }
    return 'You are banished to ' + nameOf(row.realm) + ' ' + untilText(row) + '. This way does not open for you.';
  }

  // ------------------------------------------------------- taken, and back --
  function placeOf(actorId) {
    try {
      var desc = mp.get(actorId, 'worldOrCellDesc'), pos = mp.get(actorId, 'pos'), rot = mp.get(actorId, 'angle');
      if (typeof desc !== 'string' || !desc || !vector(pos) || !vector(rot)) { return null; }
      return { desc: desc, pos: pos.slice(), rot: rot.slice() };
    } catch (e) { return null; }
  }
  function vector(v) { return Array.isArray(v) && v.length === 3 && v.every(function (n) { return typeof n === 'number' && isFinite(n); }); }
  function moveTo(actorId, where) {
    mp.set(actorId, 'locationalData', { cellOrWorldDesc: where.desc, pos: where.pos.slice(), rot: where.rot.slice() });
    var stuck = g.__thornswoodStuck;
    if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
  }
  /* Where they go back to when it ends: where they stand, or, for one already
     in the realm, where a death there wakes. */
  function wayBack(key, here, actorId) {
    if (!inRealm(key, here.desc)) { return here; }
    var a = resolveArrival({ desc: here.desc, pos: here.pos, cameIn: cameInOf(actorId) });
    return a ? { desc: a.desc, pos: a.pos.slice(), rot: a.rot.slice() } : null;
  }
  function creating(actorId) {
    var cc = g.__thornswoodChargen;
    try { return !!(cc && typeof cc.inCreation === 'function' && cc.inCreation(actorId)); } catch (e) { return false; }
  }
  function dead(actorId) { try { return !!mp.get(actorId, 'isDead'); } catch (e) { return false; } }

  /* The first time this session a held one is seen in the world, once. */
  function arrive(pid, actorId, row) {
    var here = placeOf(actorId);
    if (!here) { return; }
    state.placed[actorId] = pid;
    var arrival = arrivalOf(row.realm);
    if (!arrival) { blog('profile ' + pid + ' is banished to ' + nameOf(row.realm) + ', which this load order does not hold; nothing moved'); return; }
    if (!row.from) {
      // Where they were taken from, saved before the move, so the end finds it.
      var back = wayBack(row.realm, here, actorId);
      var why = staff().restraintSaveWhy(function (doc) { doc.banished[pid].from = back; });
      if (why) { blog('profile ' + pid + ' was not taken to ' + nameOf(row.realm) + ': ' + why); return; }
    }
    if (!inRealm(row.realm, here.desc)) {
      try { moveTo(actorId, arrival); }
      catch (e) { blog('profile ' + pid + ' could not be taken to ' + nameOf(row.realm) + ': ' + e); return; }
      blog('profile ' + pid + ' taken from ' + here.desc + ' ' + here.pos.map(Math.round).join(',') + ' to ' + nameOf(row.realm));
    }
    tell(pid, 'Staff have banished this character to ' + nameOf(row.realm) + ' ' + untilText(row) + ': ' + row.why + '. ' +
              'Dying or /stuck does not get you out, and /helpme still reaches staff. When it ends you are taken back. ' +
              'You can still play your other characters.');
  }

  /* It is over: back, then the row goes. Moved first, so a row that could not
     be taken out finds them outside the realm next time and only goes. */
  function finish(pid, actorId, row) {
    var here = placeOf(actorId);
    if (!here || state.unfinished[actorId]) { return; }
    state.unfinished[actorId] = true;
    var moved = !!row.from && inRealm(row.realm, here.desc);
    if (moved) {
      try { moveTo(actorId, row.from); }
      catch (e) { blog('profile ' + pid + ' could not be taken back from ' + nameOf(row.realm) + ': ' + e); return; }
    }
    delete state.placed[actorId];
    delete state.saidOutside[actorId];
    var why = staff().restraintSaveWhy(function (doc) { delete doc.banished[pid]; });
    if (why) { blog('profile ' + pid + ' is no longer banished, and the row stays for now: ' + why); return; }
    delete state.unfinished[actorId];
    tell(pid, 'Your banishment to ' + nameOf(row.realm) + ' is over.' + (moved ? ' You have been taken back.' : ''));
    blog('profile ' + pid + ' is no longer banished to ' + nameOf(row.realm) +
         (moved ? ': back to ' + row.from.desc + ' ' + row.from.pos.map(Math.round).join(',') : ''));
  }

  /* Once a second, and nothing at all while nobody is banished. */
  function tick() {
    var b = book(), held = Object.keys(b);
    if (!held.length) { return; }
    var s = staff(), now = Date.now(), all = [], here = {};
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { return; }
    var cairn = g.__thornswoodSoulCairn;
    all.forEach(function (a) {
      here[a] = true;
      var pid = 0;
      try { pid = Number(mp.get(a, 'profileId')) || 0; } catch (e) { pid = 0; }
      if (!Object.prototype.hasOwnProperty.call(b, pid) || !(pid > 0)) { return; }
      // Not in the world yet, dead and about to wake, held by a freeze, or
      // dead for good: each has its own place until it is done.
      if (creating(a) || dead(a) || s.state.frozen[pid] || (cairn && cairn.holds(pid))) { return; }
      var row = rowOf(pid, now);
      if (!row) { finish(pid, a, b[pid]); return; }
      if (state.placed[a] !== pid) { arrive(pid, a, row); return; }
      if (state.saidOutside[a]) { return; }
      var at = placeOf(a);
      if (at && !inRealm(row.realm, at.desc)) {
        state.saidOutside[a] = true;
        blog('profile ' + pid + ' is banished to ' + nameOf(row.realm) + ' and stands outside it at ' + at.desc + ' ' +
             at.pos.map(Math.round).join(',') + ', moved there by something that does not ask where it is bound');
      }
    });
    ['placed', 'saidOutside', 'unfinished'].forEach(function (m) {
      for (var k in state[m]) { if (!here[k]) { delete state[m][k]; } }
    });
    // Over before they were ever taken there: nothing to take back.
    if (pruneFailed) { return; }
    var never = Object.keys(book()).filter(function (k) { return !book()[k].from && !rowOf(k, now); });
    if (never.length) { pruneFailed = !!s.restraintSaveWhy(function (doc) { never.forEach(function (k) { delete doc.banished[k]; }); }); }
  }

  // ------------------------------------------------------------- commands --
  /* The realm at the front of these words, and what is left of them. */
  function takeRealm(words) {
    function plain(ws) { return ws.join(' ').toLowerCase().replace(/['\u2019]/g, '').trim(); }
    for (var n = Math.min(3, words.length); n >= 1; n--) {
      var said = plain(words.slice(0, n));
      for (var key in WORDS) {
        if (WORDS[key].indexOf(said) !== -1) { return { key: key, rest: words.slice(n) }; }
      }
    }
    return { key: '', rest: words };
  }

  /* From the staff block, after it checked the role, the proof and the book. */
  function command(word, pid, me, them) {
    var s = staff();
    if (!them.pid) { tell(pid, them.why); return true; }
    if (s.samePerson(pid, them.pid)) { tell(pid, 'That is you.'); return true; }
    var now = Date.now(), old = book()[them.pid];
    if (word === '/unbanish') {
      if (!rowOf(them.pid, now)) { tell(pid, them.name + ' is not banished.'); return true; }
      var where = nameOf(old.realm);
      var whyU = s.restraintSaveWhy(function (doc) { doc.banished[them.pid].until = now; });
      if (whyU) { tell(pid, whyU); return true; }
      tell(pid, them.name + ' is no longer banished. ' + (them.actorId
        ? 'They are being taken back to where they were.'
        : 'They are taken back to where they were when that character next comes into the world.'));
      s.record('unbanish', pid, me, them.pid, them.name, 'from ' + where, 0);
      tick();
      return true;
    }
    var realm = takeRealm(them.rest || []);
    var minutes = s.banLength(realm.rest[0]);
    var why = realm.rest.slice(1).join(' ').trim().slice(0, WHY_MOST);
    if (!realm.key || minutes < 0 || !why) {
      tell(pid, 'Say where, how long and why: /banish ' + them.name + ' misty grove 3d spamming the market. ' +
                'Where is misty grove or pelagius\' mind. How long is 30m, 2h, 3d, 1w or forever.');
      return true;
    }
    if (!arrivalOf(realm.key)) { tell(pid, 'This server\'s load order does not say where somebody arrives in ' + nameOf(realm.key) + ', so nothing was done.'); return true; }
    if (s.state.frozen[them.pid]) { tell(pid, them.name + ' is frozen in place. /unfreeze ' + them.name + ' first.'); return true; }
    var cairn = g.__thornswoodSoulCairn;
    if (cairn && cairn.holds(them.pid)) { tell(pid, cairn.REFUSED); return true; }
    var until = minutes ? now + minutes * 60000 : 0;
    if (until > LAST_DATE) { tell(pid, 'That is longer than a date can say. Use forever. Nothing was done.'); return true; }
    // Banished again: the new realm, length and reason, and still back to
    // where they were first taken from.
    var from = (old && old.from) || null;
    if (!from && them.actorId && !creating(them.actorId)) {
      var here = placeOf(them.actorId);
      from = here ? wayBack(realm.key, here, them.actorId) : null;
    }
    var row = { realm: realm.key, until: until, by: pid, why: why, from: from };
    var no = s.restraintSaveWhy(function (doc) { doc.banished[them.pid] = row; });
    if (no) { tell(pid, no); return true; }
    if (them.actorId) { delete state.placed[them.actorId]; delete state.saidOutside[them.actorId]; }
    tell(pid, 'Banished ' + them.name + ' to ' + nameOf(realm.key) + ' ' + s.untilText(until) + '. ' +
              (them.actorId ? '' : 'They are taken there when that character next comes into the world. ') +
              'Their other characters can still play. /unbanish ' + them.name + ' ends it sooner.');
    var said = 'to ' + nameOf(realm.key) + ' ' + s.untilText(until) + ': ' + why;
    s.record('banish', pid, me, them.pid, them.name, said, 0);
    s.noteCall({ profileId: them.pid, name: them.name, byProfileId: pid, byName: me, text: 'Banished ' + said }, function (ok, v) {
      if (!ok) { tell(pid, 'They are banished, but the site did not keep the note of it on their record: ' + v + '.'); }
    });
    tick();
    return true;
  }

  if (g.__thornswoodBanishTimer) { clearInterval(g.__thornswoodBanishTimer); }
  g.__thornswoodBanishTimer = setInterval(guard('banishTick', tick), TICK_MS);

  g.__thornswoodBoundTo = boundTo;
  g.__thornswoodBanish = { command: command, refuseMove: refuseMove, refuseDoor: refuseDoor, tick: tick, takeRealm: takeRealm, EXITS: EXITS, state: state };
  blog('ready: ' + Object.keys(WORDS).map(nameOf).join(' and '));
})();
// ==== end thornswood banish ====
