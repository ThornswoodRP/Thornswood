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
  since, peopleGone, shut } }, slots: { <slot key>: <form id in hex> }, dead: [<slot key>] }.
  It names nobody.

  A RUN PEOPLE CLEARED IS A STORY BEAT (#9737). When the last member of a
  run falls, so every slot of the event is on the dead list, the world
  stage block is asked to put the next war stage on the staff card
  (suggestAfter in world-stage.ts). That is a proposal only: staff confirm
  or drop it there, and nothing here moves the world. Switching an event
  off is staff's own act, not a beat, so it proposes nothing.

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

  A HELD CITY'S HOUSES ARE LOCKED (Patrick, 28 Dec 2026). While an event
  holds a city, the doors of its buildings are shut, but for those the event
  stands somebody in, the dungeons under it and the city's own gates. The
  property block turns them and says which (THE HOUSES OF A CITY AN EVENT
  HOLDS ARE SHUT); shut in the state is its list, kept from before the first
  door is turned until the last is back as it was.

  A HELD CITY'S OWN PEOPLE DIED (Patrick, 21 Dec, on q-uprising-people:
  "They died dude, this is RP, players will than take over the city"). An
  event that holds a city names its ground (town: the worldspaces that are
  the city throughout, and the squares of a shared worldspace that are its,
  measured from the game's own town line). Its people are the kept placed
  actors of the NPC catalogue (NPC_POPULATION_DATA keep) that trade, drive a
  carriage or live in the city as town animals, on that ground or in one of
  its locked buildings. Switching the event on takes them out of the world
  (isDisabled, with a mark of what they were before), and switching it off
  does not bring them back: people take the city over. An admin can bring
  them back on the Events tab only while the event is off, for Dev to test
  again (peopleGone in the state).

  EVERYTHING AT ONCE (Patrick, "both actually please", on whether staff get
  one switch for each city or one for everything): setAll switches every
  event on or off in one press, beside each event's own switch.

  A MEMBER'S BODY has a key of its own (bodyOf), its slot's, so what is on it
  is rolled at the event's tier and searched like any body in the world
  (dungeon-loot.ts, #10494).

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
    try { var cfg = mp.getServerSettings(); if (cfg && cfg.privDir) return String(cfg.privDir); } catch (e) { wlog('the server settings would not read, so the state is in private:', e && e.message); }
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
      // A held city's ground, where its people are found. Required when the
      // event holds a city, and nowhere else.
      if (locks.holds.length || e.town !== undefined) {
        var t = e.town;
        if (!t || !Array.isArray(t.worlds) || !t.worlds.every(function (w) { return typeof w === 'string' && DESC.test(w); }) ||
            !t.squares || typeof t.squares !== 'object' || Array.isArray(t.squares) ||
            !Object.keys(t.squares).every(function (w) { return DESC.test(w) && Array.isArray(t.squares[w]) && t.squares[w].every(function (q) { return typeof q === 'string' && /^-?\d{1,3},-?\d{1,3}$/.test(q); }); }) ||
            !locks.holds.length) throw new Error(e.id + ': a held city needs its holds and its town ground');
      }
      if (e.takes !== undefined && (typeof e.takes !== 'boolean' || !e.town)) throw new Error(e.id + ': takes is true or false, for a held city');
    });
    return doc;
  }

  var data = null, dataError = '';
  try {
    // Carried inside gamemode.js (the server has no game/data beside it, #2873);
    // the copy beside the gamemode is what a harness or a checkout reads.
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
      var okEvents = Object.keys(doc.events).every(function (k) { var e = doc.events[k]; return ID.test(k) && e && typeof e.on === 'boolean' && typeof e.peopleGone === 'boolean' && (e.shut === undefined || Array.isArray(e.shut) && e.shut.every(function (r) { return r && DESC.test(r.door) && (r.far === '' || DESC.test(r.far)) && typeof r.locked === 'boolean' && typeof r.latched === 'boolean' && Number.isInteger(r.level); })) && (e.run === null || /^[0-9a-f]{16}$/.test(e.run)) && Number.isSafeInteger(e.since) && e.since >= 0; });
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

  /*
    THE PEOPLE OF A HELD CITY: the catalogue's kept actors that trade, drive or
    live in the town (role trader or transport, or habitat city) on its ground
    or in one of its locked buildings. Read once per event.
  */
  var PEOPLE = 'thornswoodWorldEventGone', peopleCache = {};
  // Kept with the actor, seen by nobody: the event that took it and whether
  // it was out of the world before.
  try { mp.makeProperty('thornswoodWorldEventGone', { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' }); }
  catch (e) { wlog('the people mark could not be made:', e && e.message); }
  // Whether a place is the event's: one of its locked buildings, or a held city's ground.
  function inside(ev, cell, pos) {
    if (ev.locks.buildings.indexOf(cell) >= 0) return true;
    if (!ev.town) return false;
    return ev.town.worlds.indexOf(cell) >= 0 ||
      !!(pos && own(ev.town.squares, cell) && ev.town.squares[cell].indexOf(Math.floor(pos[0] / 4096) + ',' + Math.floor(pos[1] / 4096)) >= 0);
  }
  function peopleOf(ev) {
    if (!ev.town) return [];
    if (peopleCache[ev.id]) return peopleCache[ev.id];
    var keepRows = typeof NPC_POPULATION_DATA !== 'undefined' && NPC_POPULATION_DATA && Array.isArray(NPC_POPULATION_DATA.keep) ? NPC_POPULATION_DATA.keep : null;
    if (!keepRows) throw new Error('the NPC catalogue is not on this server, so the city\'s people are not known');
    var out = [];
    keepRows.forEach(function (row) {
      if (!(row[6] === 'trader' || row[6] === 'transport' || row[7] === 'city')) return;
      if (inside(ev, row[2], row[3])) out.push(row[0]);
    });
    peopleCache[ev.id] = out;
    return out;
  }
  // Out of the world while the event's people are gone, back as they were
  // once an admin brings them back. Answers how many it changed.
  function keepPeople(next) {
    var changed = 0;
    data.events.forEach(function (ev) {
      if (!ev.town) return;
      var gone = !!(next.events[ev.id] && next.events[ev.id].peopleGone), list;
      try { list = peopleOf(ev); } catch (e) { wlog(ev.id + ':', e && e.message); return; }
      list.forEach(function (desc) {
        var id = 0, mark = null;
        try { id = mp.getIdFromDesc(desc); mark = mp.get(id, PEOPLE) || null; } catch (e) { wlog(ev.id + ': ' + desc + ' could not be read:', e && e.message); return; }
        if (gone && !mark) {
          mp.set(id, PEOPLE, { event: ev.id, disabled: mp.get(id, 'isDisabled') === true });
          mp.set(id, 'isDisabled', true); changed++;
        } else if (!gone && mark && mark.event === ev.id) {
          mp.set(id, 'isDisabled', mark.disabled === true);
          mp.set(id, PEOPLE, null); changed++;
        }
      });
    });
    return changed;
  }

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
      // A new member has nothing of the last one's body in its slot.
      if (g.__thornswoodDungeonLoot && g.__thornswoodDungeonLoot.onStand) g.__thornswoodDungeonLoot.onStand(ref);
      if (!population.admit(ref, mp.getNpcAIState(ref))) throw new Error('the NPC population did not admit it');
      if (runtime && typeof runtime.enroll === 'function') runtime.enroll(ref);
      return ref;
    } catch (e) {
      wlog(slotKey(ev.id, gr.id, slot), 'could not be stood up:', e && e.message);
      if (ref) { try { mp.destroyActor(ref); } catch (e2) { wlog('and it could not be taken out again:', e2 && e2.message); } try { population.release(ref); } catch (e3) { wlog('and the population could not let it go:', e3 && e3.message); } }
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
    var people = keepPeople(next);
    if (!population || typeof population.admit !== 'function') { wlog('no NPC population on this server, so no member is stood up'); return { made: made, gone: gone, people: people }; }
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
    return { made: made, gone: gone, people: people };
  }
  function isOnIn(doc, id) { return !!(eventOf(id) && doc.events[id] && doc.events[id].on === true); }

  function commit(next) {
    try { writeState(next); } catch (e) { wlog('the state could not be written:', e && e.message); return false; }
    state = next; publishTable(); return true;
  }

  /*
    A FALLEN CITY TAKES WHAT PEOPLE HAD THERE (#10494, takes in the staff's
    file; the property block says how and keeps the list). Once for each run,
    which the property register remembers, so a stop between the switch and the
    taking takes at the next start, and never twice.
  */
  function cityOf(ev) { var hold = ev.locks.holds[0]; return hold.charAt(0).toUpperCase() + hold.slice(1); }
  function takeHomes() {
    var property = g.__thornswoodProperty;
    if (!property || !property.eventTakes) { wlog('claims are not running on this server, so nothing was taken'); return; }
    property.finishTaking();
    data.events.forEach(function (ev) {
      if (!ev.takes || !isOn(ev.id)) return;
      property.eventTakes({ event: ev.id, run: state.events[ev.id].run, name: cityOf(ev), inside: function (cell, pos) { return inside(ev, cell, pos); } });
    });
  }

  /*
    The doors of held cities as they should be now: shut while the event is on,
    each as it was before once it is off. The list is on disk before a door is
    turned and until the last one is back, so a stop in between is made good at
    the next start, and an event that was on before its doors were shut gets
    them shut there too.
  */
  function setDoors() {
    var property = g.__thornswoodProperty;
    data.events.forEach(function (ev) {
      var row = state.events[ev.id], next;
      if (!row || !ev.locks.holds.length || !row.on && !row.shut) return;
      if (!property || !property.shutPlan) { wlog('claims are not running on this server, so no door of', ev.id, 'was turned'); return; }
      try {
        if (row.on && !row.shut) {
          next = JSON.parse(JSON.stringify(state));
          next.events[ev.id].shut = property.shutPlan({ buildings: ev.locks.buildings, open: ev.groups.map(function (gr) { return gr.world; }), grounds: ev.town.worlds.concat(Object.keys(ev.town.squares)) });
          if (!commit(next)) return;
        }
        if (row.on) { property.turnShut(state.events[ev.id].shut); return; }
        var left = property.openShut(row.shut);
        next = JSON.parse(JSON.stringify(state));
        if (left.length) next.events[ev.id].shut = left; else delete next.events[ev.id].shut;
        commit(next);
      } catch (e) { wlog(ev.id + ': its doors could not be turned:', e && e.message); }
    });
  }

  // At start and on a gamemode reload, once, with no timer.
  function startUp() {
    if (!state || !data) return;
    var next = JSON.parse(JSON.stringify(state));
    var counts = keep(next);
    if (counts.made || counts.gone || JSON.stringify(next) !== JSON.stringify(state)) commit(next);
    wlog(data.events.filter(function (e) { return isOn(e.id); }).length + ' of ' + data.events.length + ' event(s) on;', counts.made, 'stood up,', counts.gone, 'taken down');
    takeHomes();
    setDoors();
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
    return apply(revision, [id], on);
  }
  // Every event at once, on or off; false when there is nothing to switch.
  function setAll(revision, on) {
    if (!state || !data || typeof on !== 'boolean' || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER) return false;
    var ids = data.events.filter(function (e) { return isOn(e.id) !== on; }).map(function (e) { return e.id; });
    return ids.length ? apply(revision, ids, on) : false;
  }
  function apply(revision, ids, on) {
    var next = JSON.parse(JSON.stringify(state));
    next.revision++;
    ids.forEach(function (id) {
      var was = next.events[id], ev = eventOf(id);
      // A held city's people die when it is taken, and stay dead when it is freed.
      next.events[id] = { on: on, run: on ? crypto.randomBytes(8).toString('hex') : null, since: Date.now(),
        peopleGone: !!ev.town && (on || !!(was && was.peopleGone)) };
      if (was && was.shut) next.events[id].shut = was.shut;
      if (!on) next.dead = next.dead.filter(function (key) { return parseKey(key).event !== id; });
    });
    if (!commit(next)) return false;
    var filled = JSON.parse(JSON.stringify(state)), counts = keep(filled);
    commit(filled);
    if (on) takeHomes();
    setDoors();
    wlog(ids.join(', '), on ? 'switched on:' : 'switched off:', counts.made, 'stood up,', counts.gone, 'taken down,', counts.people, 'of their people changed');
    return true;
  }
  // An admin brings a freed city's people back (Dev, to test again). Only
  // while the event is off and its people are gone.
  function bringBack(revision, id) {
    var ev = eventOf(id);
    if (!state || !ev || !ev.town || isOn(id) || revision !== state.revision || state.revision >= Number.MAX_SAFE_INTEGER ||
        !state.events[id] || !state.events[id].peopleGone) return false;
    var next = JSON.parse(JSON.stringify(state));
    next.revision++;
    next.events[id].peopleGone = false;
    if (!commit(next)) return false;
    var filled = JSON.parse(JSON.stringify(state)), counts = keep(filled);
    commit(filled);
    wlog(id + ': its people brought back,', counts.people, 'changed');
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
      var wasDead = next.dead.indexOf(key) >= 0;
      if (!wasDead) next.dead.push(key);
      if (commit(next) && !wasDead) cleared(mark.event);
    }
    setTimeout(function () { removeSpawned(actorId); }, 0);
    return true;
  }

  // Every slot of the event fell in this run: people cleared it (#9737).
  function cleared(id) {
    var ev = eventOf(id);
    if (!ev || !state) return;
    var slots = 0;
    ev.groups.forEach(function (gr) { slots += gr.points.length; });
    var fallen = state.dead.filter(function (k) { return parseKey(k).event === id; }).length;
    if (!slots || fallen < slots) return;
    var S = g.__thornswoodWorldStage;
    if (!S || typeof S.suggestAfter !== 'function') { wlog(id + ': cleared, and the world stage is not loaded, so nothing is proposed'); return; }
    var r = S.suggestAfter(ev.name + ' cleared');
    wlog(id + ': cleared;', r && r.ok ? 'the server proposes the next war stage for staff to confirm' : 'nothing proposed: ' + (r && r.why));
  }

  // What the loot block asks of a body, a member's of the run that is on: its
  // key and its tier, or null.
  function bodyOf(actorId) {
    var mark = null;
    // Asked of every body in the world, so nothing is read while no event is on.
    if (!state || !Object.keys(state.events).some(isOn)) return null;
    try { mark = mp.get(actorId, MARK); } catch (e) { return null; }
    var ev = mark && typeof mark === 'object' && state && isOn(mark.event) && state.events[mark.event].run === mark.run ? eventOf(mark.event) : null;
    return ev ? { key: 'event:' + slotKey(ev.id, mark.group, mark.slot), tier: ev.tier } : null;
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
  // The line that refuses a claim on a chest or a farm on an event's ground, or null.
  function placeRefusal(cell, pos) {
    if (!data || !state) return null;
    var ev = data.events.find(function (e) { return isOn(e.id) && inside(e, cell, pos); });
    return ev ? ev.name + ': nobody can claim this until it is over.' : null;
  }
  // How many claims switching it on ends now, for the Events tab.
  function losing(ev) {
    var property = g.__thornswoodProperty;
    return ev.takes && !isOn(ev.id) && property && property.heldInside ? property.heldInside(function (cell, pos) { return inside(ev, cell, pos); }).length : 0;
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
          try { var s = mp.getNpcAIState(parseInt(state.slots[key], 16) >>> 0); if (s && !s.isDead && !s.isDisabled) standing++; } catch (err) { /* a form that is gone is not standing: the count is all this reads */ }
        });
        var row = state.events[e.id];
        var people = null; try { people = peopleOf(e).length; } catch (err) { people = null; }
        return { id: e.id, people: people, peopleGone: !!(row && row.peopleGone), name: e.name, about: e.about, on: isOn(e.id), since: row ? row.since : 0, groups: e.groups.length, slots: slots, standing: standing,
          fallen: state.dead.filter(function (k) { return parseKey(k).event === e.id; }).length, buildings: e.locks.buildings.length, holds: e.locks.holds.slice(), takes: e.takes === true, losing: losing(e) };
      })
    };
  }

  g.__thornswoodWorldEvents = { view: view, setOn: setOn, setAll: setAll, bringBack: bringBack, memberFallen: memberFallen, bodyOf: bodyOf, claimRefusal: claimRefusal, placeRefusal: placeRefusal, heldBy: heldBy, isOn: isOn, worldEventsTable: worldEventsTable };
  try { startUp(); } catch (e) { wlog('the events keeper failed:', e && e.message); }
})();
// ==== end thornswood world events ====
