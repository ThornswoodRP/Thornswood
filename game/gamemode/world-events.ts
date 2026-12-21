// ==== thornswood world events ====
/*
  WORLD EVENTS: THE UNDEAD UPRISING AND THE HELD CITIES (#9721, #9722).

  Patrick, 21 Dec 2026: the overworld undead and the content people must
  clear ship to Main in full, but stay off "as an event in the staff panel
  for when we are ready for that, also to be able to switch it on and off in
  the Dev server", and "While On the mobs should be there and buildings and
  stuff be unclaimable as planned, but once switched off it should clear all
  of the related mobs and allow for the claiming of the buildings".

  WHAT AN EVENT IS. game/data/world-events.json, read through STAFF_DATA like
  the patrol file: each event has an id, a name, its groups and its locks.
  A group is up to eight points in one world, each with the record a member
  is made from. Its locks are buildings nobody can claim while it is on
  (locks.buildings, in the property block's building keys) and holds whose
  city is held while it is on (locks.holds, in the offices' town keys), which
  the creation cellar's doors ask through isHeld. Code names no event, no
  group and no building.

  ON AND OFF ARE STAFF'S. Every event starts off, on Main and on Dev. An
  admin switches it on and off on the Events tab of Staff World; each switch
  is in the staff log. The state is private/world-events.json, written whole,
  so a restart keeps it: { version, revision, events: { <id>: { on, run,
  since } }, slots: { <slot key>: <form id in hex> }, dead: [<slot key>] }.
  It names nobody.

  A RUN. Switching an event on starts a run with an id of its own. Each slot
  of each group gets a member, marked {event, group, slot, run} before the
  NPC population admits it (eventRule in the policy gives it its point, the
  event's leash and tier, and its body time). A member killed lies its body
  time, and mp.onRespawn then refuses to stand it up and takes it out of the
  world (memberFallen, below): its slot is dead for the rest of the run, as
  the designer asked ("once they die, they're gone permanently").

  SWITCHING OFF takes every member of the event out of the world
  (removeSpawned) and forgets its slots and its dead, and its locks lift at
  once. A member the policy meets from a run that is over, or of an event
  that is off, is discarded the same way, so nothing of an old run stands
  after a restart.

  WHAT IT NEVER DOES. With the data or the state file unreadable it stands
  nobody up, takes nobody down, writes nothing and locks nothing, and the
  Events tab says why. It sets no timer. It tells nobody what to do.
*/
(function () {
  'use strict';
  var g = globalThis, fs = require('fs'), path = require('path'), crypto = require('crypto');
  var STATE = 'world-events.json', MARK = 'thornswoodWorldEvent';
  var ID = /^[a-z0-9-]{1,32}$/, DESC = /^[0-9a-f]{1,8}:[^:\\/]+\.es[mpl]$/i, HEX = /^[0-9a-f]{1,8}$/;
  var HOLDS = ['whiterun', 'solitude', 'riften', 'markarth', 'windhelm', 'falkreath', 'morthal', 'dawnstar', 'winterhold', 'ravenrock'];

  function wlog() { var a = Array.prototype.slice.call(arguments); a.unshift('[world events]'); console.log(a.join(' ')); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function privateDir() {
    try { var cfg = mp.getServerSettings(); if (cfg && cfg.privDir) return String(cfg.privDir); } catch (e) { }
    return 'private';
  }

  // The staff's file, checked whole: a file with anything wrong is not used.
  function worldEventsTable(doc) {
    var whole = function (v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi; };
    var text = function (v, max) { return typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= max; };
    if (!doc || doc.version !== 1 || !Array.isArray(doc.events) || doc.events.length > 40) throw new Error('world-events.json needs version 1 and events');
    var ids = new Set();
    doc.events.forEach(function (e) {
      if (!e || !ID.test(e.id) || ids.has(e.id) || !text(e.name, 60) || !text(e.about, 400)) throw new Error('an event needs a new id, a name and about');
      ids.add(e.id);
      if (!whole(e.leash, 256, 8192) || !whole(e.tier, 0, 5) || !whole(e.bodyMinutes, 1, 60)) throw new Error(e.id + ': leash, tier or bodyMinutes out of range');
      if (!Array.isArray(e.groups) || e.groups.length > 100) throw new Error(e.id + ': groups');
      var groups = new Set();
      e.groups.forEach(function (gr) {
        if (!gr || !ID.test(gr.id) || groups.has(gr.id) || !text(gr.name, 80) || typeof gr.world !== 'string' || !DESC.test(gr.world)) throw new Error(e.id + ': a group needs a new id, a name and its world');
        groups.add(gr.id);
        if (!Array.isArray(gr.points) || gr.points.length < 1 || gr.points.length > 8 || !Array.isArray(gr.bases) || gr.bases.length !== gr.points.length) throw new Error(e.id + '/' + gr.id + ': 1 to 8 points, one record each');
        gr.points.forEach(function (p) { if (!Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) throw new Error(e.id + '/' + gr.id + ': a point is x, y, z'); });
        gr.bases.forEach(function (b) { if (typeof b !== 'string' || !DESC.test(b)) throw new Error(e.id + '/' + gr.id + ': a record is id:plugin'); });
      });
      var locks = e.locks;
      if (!locks || !Array.isArray(locks.buildings) || !Array.isArray(locks.holds) ||
          !locks.buildings.every(function (b) { return typeof b === 'string' && b.length > 0 && b.length <= 120; }) ||
          !locks.holds.every(function (h) { return HOLDS.indexOf(h) >= 0; })) throw new Error(e.id + ': locks needs buildings and holds');
    });
    return doc;
  }

  var data = null, dataError = '';
  try {
    data = worldEventsTable(typeof STAFF_DATA !== 'undefined' && STAFF_DATA['world-events.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['world-events.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'world-events.json'), 'utf8').replace(/^\uFEFF/, '')));
  } catch (e) { dataError = String((e && e.message) || e); data = null; wlog('the events file would not read, so no event is kept:', dataError); }

  function slotKey(ev, gr, slot) { return ev + '/' + gr + '#' + slot; }
  function parseKey(key) { var m = /^([a-z0-9-]{1,32})\/([a-z0-9-]{1,32})#([0-7])$/.exec(key); return m ? { event: m[1], group: m[2], slot: Number(m[3]) } : null; }

  // No file yet is every event off. A file that is there and will not read is null.
  function readState() {
    var raw;
    try { raw = fs.readFileSync(path.join(privateDir(), STATE), 'utf8'); }
    catch (e) { if (e && e.code === 'ENOENT') return { version: 1, revision: 0, events: {}, slots: {}, dead: [] }; return null; }
    try {
      var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !Number.isSafeInteger(doc.revision) || doc.revision < 0 || !doc.events || typeof doc.events !== 'object' || Array.isArray(doc.events) ||
          !doc.slots || typeof doc.slots !== 'object' || Array.isArray(doc.slots) || !Array.isArray(doc.dead)) return null;
      var okEvents = Object.keys(doc.events).every(function (k) { var e = doc.events[k]; return ID.test(k) && e && typeof e.on === 'boolean' && (e.run === null || /^[0-9a-f]{16}$/.test(e.run)) && Number.isSafeInteger(e.since) && e.since >= 0; });
      var okSlots = Object.keys(doc.slots).every(function (k) { return parseKey(k) && typeof doc.slots[k] === 'string' && HEX.test(doc.slots[k]); });
      if (!okEvents || !okSlots || !doc.dead.every(function (k) { return typeof k === 'string' && parseKey(k); })) return null;
      return doc;
    } catch (e) { return null; }
  }
  function writeState(next) {
    var dir = privateDir();
    fs.mkdirSync(dir, { recursive: true });
    mp.writeFileWhole(path.join(dir, STATE), JSON.stringify(next, null, 2) + '\n');
  }

  var state = readState(), stateError = state ? '' : 'private/' + STATE + ' would not read';
  if (!state) wlog(stateError + ', so no event is stood up, taken down or locked');

  function eventOf(id) { return data && data.events.find(function (e) { return e.id === id; }) || null; }
  function isOn(id) { return !!(state && data && eventOf(id) && state.events[id] && state.events[id].on === true); }

  // The table the NPC population reads (eventRule): only events that are on.
  function publishTable() {
    g.__thornswoodWorldEventTable = state && data ? {
      events: data.events.filter(function (e) { return isOn(e.id); }).map(function (e) {
        return { id: e.id, run: state.events[e.id].run, leash: e.leash, tier: e.tier, bodyMinutes: e.bodyMinutes, groups: e.groups };
      })
    } : null;
  }
  publishTable();

  // The form is still there and still this slot's member of this run.
  function holds(id, ev, key) {
    try {
      var mark = mp.get(id, MARK), k = parseKey(key);
      return !!(mark && k && mark.event === k.event && mark.group === k.group && mark.slot === k.slot && state.events[ev] && mark.run === state.events[ev].run);
    } catch (e) { return false; }
  }

  function place(ev, gr, slot, population, runtime) {
    var ref = 0;
    try {
      ref = mp.place(mp.getIdFromDesc(gr.bases[slot]));
      mp.set(ref, 'locationalData', { cellOrWorldDesc: gr.world, pos: gr.points[slot].slice(), rot: [0, 0, 0] });
      // Before admission, so the population reads it (eventRule).
      mp.set(ref, MARK, { event: ev.id, group: gr.id, slot: slot, run: state.events[ev.id].run });
      if (!population.admit(ref, mp.getNpcAIState(ref))) throw new Error('the NPC population did not admit it');
      if (runtime && typeof runtime.enroll === 'function') runtime.enroll(ref);
      return ref;
    } catch (e) {
      wlog(slotKey(ev.id, gr.id, slot), 'could not be stood up:', e && e.message);
      if (ref) { try { mp.destroyActor(ref); } catch (e2) { } try { population.release(ref); } catch (e3) { } }
      return 0;
    }
  }

  // Stands up every missing live slot of the events that are on, and takes
  // out every member of an event that is off. Answers the next state; the
  // caller writes it.
  function keep(next) {
    var population = g.__thornswoodNpcPopulation, runtime = g.__thornswoodNpcRuntime, made = 0, gone = 0;
    Object.keys(next.slots).forEach(function (key) {
      var k = parseKey(key), id = parseInt(next.slots[key], 16) >>> 0, ev = eventOf(k.event);
      var gr = ev && ev.groups.find(function (r) { return r.id === k.group; });
      if (ev && isOnIn(next, ev.id) && gr && k.slot < gr.points.length && holds(id, ev.id, key)) return;
      if (holds(id, k.event, key) || (function () { try { return !!mp.get(id, MARK); } catch (e) { return false; } })()) { removeSpawned(id); gone++; }
      delete next.slots[key];
    });
    next.dead = next.dead.filter(function (key) { var k = parseKey(key); return isOnIn(next, k.event); });
    if (!population || typeof population.admit !== 'function') { wlog('no NPC population on this server, so no member is stood up'); return { made: made, gone: gone }; }
    data.events.forEach(function (ev) {
      if (!isOnIn(next, ev.id)) return;
      ev.groups.forEach(function (gr) {
        for (var slot = 0; slot < gr.points.length; slot++) {
          var key = slotKey(ev.id, gr.id, slot);
          if (next.slots[key] || next.dead.indexOf(key) >= 0) continue;
          var ref = place(ev, gr, slot, population, runtime);
          if (ref) { next.slots[key] = (ref >>> 0).toString(16); made++; }
        }
      });
    });
    return { made: made, gone: gone };
  }
  function isOnIn(doc, id) { return !!(eventOf(id) && doc.events[id] && doc.events[id].on === true); }

  function commit(next) {
    try { writeState(next); } catch (e) { wlog('the state could not be written:', e && e.message); return false; }
    state = next; publishTable(); return true;
  }

  // At start and on a gamemode reload, once, with no timer.
  function startUp() {
    if (!state || !data) return;
    var next = JSON.parse(JSON.stringify(state));
    var counts = keep(next);
    if (counts.made || counts.gone || JSON.stringify(next) !== JSON.stringify(state)) commit(next);
    wlog(data.events.filter(function (e) { return isOn(e.id); }).length + ' of ' + data.events.length + ' event(s) on;', counts.made, 'stood up,', counts.gone, 'taken down');
  }

  /*
    SWITCH. An admin's press on the Events tab. revision is the state the
    press was made on, so two staff pressing at once cannot undo each other.
    On starts a new run; off ends it. The state is written before anything
    is stood up, with the new run, so the population's table already names
    it, then written again with the slots that were filled.
  */
  function setOn(revision, id, on) {
    if (!state || !data || !eventOf(id) || typeof on !== 'boolean' || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER) return false;
    if (isOn(id) === on) return false;
    var next = JSON.parse(JSON.stringify(state));
    next.revision++;
    next.events[id] = { on: on, run: on ? crypto.randomBytes(8).toString('hex') : null, since: Date.now() };
    if (!on) next.dead = next.dead.filter(function (key) { return parseKey(key).event !== id; });
    if (!commit(next)) return false;
    var filled = JSON.parse(JSON.stringify(state)), counts = keep(filled);
    commit(filled);
    wlog(id, on ? 'switched on:' : 'switched off:', counts.made, 'stood up,', counts.gone, 'taken down');
    return true;
  }

  /*
    A MEMBER KILLED STAYS GONE FOR THE RUN. mp.onRespawn asks here when the
    engine would stand a dead actor up. A member of a run that is on is
    refused, its slot goes on the dead list and it is taken out of the world
    on the next turn of the event loop. Answers true when it was a member.
  */
  function memberFallen(actorId) {
    var mark = null;
    try { mark = mp.get(actorId, MARK); } catch (e) { return false; }
    if (!mark || typeof mark !== 'object' || typeof mark.event !== 'string') return false;
    var key = slotKey(mark.event, mark.group, mark.slot);
    if (state && parseKey(key) && isOn(mark.event) && state.events[mark.event].run === mark.run && state.slots[key] === (actorId >>> 0).toString(16)) {
      var next = JSON.parse(JSON.stringify(state));
      delete next.slots[key];
      if (next.dead.indexOf(key) < 0) next.dead.push(key);
      commit(next);
    }
    setTimeout(function () { removeSpawned(actorId); }, 0);
    return true;
  }

  // The event that keeps a building from being claimed, or null.
  function lockOf(building) {
    if (!data || !state) return null;
    return data.events.find(function (e) { return isOn(e.id) && e.locks.buildings.indexOf(building) >= 0; }) || null;
  }
  function claimRefusal(building) {
    var ev = lockOf(building);
    return ev ? ev.name + ': nobody can claim this until it is over.' : null;
  }
  // The event holding a hold's city, or null (the creation cellar's doors).
  function heldBy(hold) {
    if (!data || !state) return null;
    var ev = data.events.find(function (e) { return isOn(e.id) && e.locks.holds.indexOf(String(hold).toLowerCase()) >= 0; });
    return ev ? ev.name : null;
  }

  function view() {
    if (!data || !state) return { error: dataError || stateError, rows: [] };
    return {
      revision: state.revision, error: '', rows: data.events.map(function (e) {
        var slots = 0, standing = 0;
        e.groups.forEach(function (gr) { slots += gr.points.length; });
        Object.keys(state.slots).forEach(function (key) {
          if (parseKey(key).event !== e.id) return;
          try { var s = mp.getNpcAIState(parseInt(state.slots[key], 16) >>> 0); if (s && !s.isDead && !s.isDisabled) standing++; } catch (err) { }
        });
        var row = state.events[e.id];
        return { id: e.id, name: e.name, about: e.about, on: isOn(e.id), since: row ? row.since : 0, groups: e.groups.length, slots: slots, standing: standing,
          fallen: state.dead.filter(function (k) { return parseKey(k).event === e.id; }).length, buildings: e.locks.buildings.length, holds: e.locks.holds.slice() };
      })
    };
  }

  g.__thornswoodWorldEvents = { view: view, setOn: setOn, memberFallen: memberFallen, claimRefusal: claimRefusal, heldBy: heldBy, isOn: isOn, worldEventsTable: worldEventsTable };
  try { startUp(); } catch (e) { wlog('the events keeper failed:', e && e.message); }
})();
// ==== end thornswood world events ====
