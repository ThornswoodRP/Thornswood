// ==== thornswood dungeon rest ====
/*
  A SET NUMBER OF DUNGEONS IS ACTIVE, THE REST ARE PLAIN CAVES (#9570, #10367).

  Patrick, 20 Dec 2026, answering #9518: a dungeon is active for a while,
  then cools down. While active it has its enemies and loot, and the door
  panel shows. Resting, it is a normal cave: its ore and ingredients, no
  enemies, empty chests, and no panel.
    - The clock to resting stands still while people are inside.
    - It rests once people clear it of every enemy and its loot, or a few
      minutes after the last one leaves with things left behind.
    - Its enemies and loot come back when it turns active again, and its
      puzzles are shut again (#8994).

  Patrick, 23 Dec 2026 (#10367): only a certain number is active at once. A
  cleared one goes inactive: no popup, no enemies and no loot, until its turn
  comes again.

  A PLACE is every room a dungeon has: the rooms the door table joins
  (dungeon-entry.ts, placeOf), and for a place with a pick of tiers all its
  tiers' copies too (dungeon-tiers.json), so its copies rest with it. Its
  name here is its first room. Every room the dungeon loot block gives a
  tier is a place's room; the places are found a few rooms a tick, because
  finding one reads its doors. A place where the population catalogue keeps
  nothing that fights has nothing to be active with: it is a plain cave
  always, and takes nobody's turn.

  WHAT FIGHTS is every enemy and every animal the catalogue keeps in a room,
  as it is for a Legend's clear (legends.ts): the skeevers of Redbelly Mine
  are animals there, and nothing else lives in it.

  HOW MANY. rest.activeAtOnce places are active, over tiers 1 to 4. Each hold
  has its share of them by how many places it has, and one at least. When one
  goes inactive, the place of that hold that has waited longest takes its
  turn. A hold with more than its share active (the number was lowered, or
  staff opened one) puts down the one nearest the end of its clock that
  nobody has gone into, and that one is next in line without a rest. A place that is a Legend in every tier is not
  counted: legends.ts opens those, ten at once.

  THE CLOCK. An active place has rest.activeMinutes, which run only while
  nobody is inside. At nothing left it goes inactive, for rest.restMinutes at
  least and until its turn. The numbers are staff settings in
  game/data/dungeon-tiers.json ("rest"), never code.

  CLEARED. A tier of a place is cleared when everything that fights in that
  tier's rooms is dead. The place goes inactive at once when that tier's end
  chest has paid too, and otherwise as the last person walks out. Whoever is
  inside when it does keeps what they won until they leave: its chests and its
  dead go on paying them (pays), and nothing stands up again round them. To
  anybody who comes after it is an inactive dungeon (Patrick, 27 Dec 2026, A
  on q-9587-loot-after-clear: until then every chest but the end one, and
  every body not searched yet, was gone in the moment of the win). While
  somebody is in another of its tiers it waits for them. A place left
  uncleared goes inactive rest.leftMinutes after the last person leaves, and
  so does one whose last person lost their connection, so they can come back
  to it. Nobody inside, nobody has been: the clock alone.

  INACTIVE. Everything that fights in its rooms is switched off, dead or
  alive, with a private mark saying whether it was off already, and its
  chests pay nothing (dungeon-loot.ts asks here first). A place that was
  inactive before a restart is looked over once as it is found: a release can
  bring it things that fight that were not there when its rest began. Ore, plants and
  anything else of the world stand as they were. The door opens as any door
  does (dungeon-entry.ts asks here first).

  ACTIVE AGAIN. Each that was switched off here comes back where the
  catalogue puts it, alive, and as it was before (on or off), and what the
  loot block kept of its rooms is behind them, so its chests pay again
  (opened). Neither comes back before that: what fell in a place that is open
  stays down (holdsDown, asked by mp.onRespawn), and a chest pays once
  (Patrick, 27 Dec 2026: "the chests and enimes all refuill upon a dungeon
  reopening"). The
  rooms of a Legend that was cleared stay as the clear left them (#8112).

  HELD. A dungeon somebody claimed by its rule (dungeon-claims.ts) is
  inactive for as long as they hold it: it is not counted, takes no turn, no
  staff button opens it, and nobody is sent there. Once the claim ends it
  waits for its turn like any other.

  AN OUTDOOR CAMP (#9587, dungeon-camps.ts) is a place of one room that is no
  room of the world: that block says who fights there, who is at it, and
  switches its enemies. Whoever only passes a camp nobody has taken on keeps
  its clock standing still and it from turning, as anybody does, and leaves it
  as it was.

  A built dungeon an admin turned on (dungeons.ts) keeps its own cooldown,
  so a room it runs is left out here.

  STAFF see every place found, how it stands and who is inside, in the Esc
  menu under Staff, Content, Dungeons (staff-world.ts), the dungeons they
  built among them. They may close one or open it at once, close or open all of
  them, and shut one or all down (Patrick, 27 Dec 2026: "close all, open all,
  and SHut Down which will cose that one until we reopen it", "Add a Shut Down
  all too"):
    CLOSE  it rests as it would by itself, whoever is inside; a built one goes
           on its own cooldown. Close All keeps every place closed for
           rest.restMinutes, also one whose turn had come.
    OPEN   it is open now, over the number if need be. What staff opened keeps
           its hour before the turns count it as one too many.
    SHUT   closed until staff open that one: no clock, no turn, no Open All and
           no restart opens it, its place among those active goes to another,
           a Legend's too (legends.ts), and no guild work or rumour sends
           anybody there. Shut Down All holds for every dungeon there is and
           every one that comes, but those staff open one by one, until
           Reopen All. What was shut down by itself stays so after that.

  Its state is private/dungeon-rest.json, written whole on every change and
  every few minutes while a clock runs, so a restart carries on.
*/
(function () {
  'use strict';
  var g = globalThis;
  if (g.__thornswoodDungeonRest && g.__thornswoodDungeonRest.shutdown) { g.__thornswoodDungeonRest.shutdown(); }

  var FILE = 'dungeon-rest.json';
  var MARK = 'private.thornswoodDungeonRested';
  var TICK_MS = 15000;
  var FIND_PER_TICK = 8;
  // Places turned a tick when a hold has too many or too few active: each turn writes every one that fights there.
  var TURNS_PER_TICK = 8;
  var LEGEND_TIER = 5;
  var SAVE_EVERY_MS = 5 * 60000;
  // Close All and Open All turn TURNS_PER_TICK places at a time, this far apart, so the server never stops for all of them.
  var ORDER_MS = 1000;

  function lower(s) { return String(s || '').toLowerCase(); }
  function dlog() { try { console.log.apply(console, ['[dungeon rest]'].concat([].slice.call(arguments))); } catch (e) { /* logging only */ } }

  var DOC = (function () {
    if (typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-tiers.json']) return STAFF_DATA['dungeon-tiers.json'];
    var fs = require('fs'), path = require('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-tiers.json'), 'utf8').replace(/^\uFEFF/, ''));
  })();
  /*
    Skyrim's own dungeon quests, each with every room whose things ask it
    (Measure-DungeonQuests.py, #10116). One is part of a dungeon's puzzles:
    Yngol Barrow's lights wait for its quest to start, and its way out opens
    once in each run of the quest (openWayOut).
  */
  var QUESTS = (function () {
    var fs = require('fs'), path = require('path');
    var doc = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-quests.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-quests.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-quests.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (!doc || !Array.isArray(doc.quests) || !doc.quests.length) throw new Error('dungeon-quests.json has no quests');
    return doc.quests;
  })();
  /* The quests that go back with these rooms: those asked nowhere else. One that many places share (Gauldur's) stays as it is. */
  function questsOf(rooms) {
    return QUESTS.filter(function (q) { return q.rooms.every(function (c) { return rooms.indexOf(c) >= 0; }); })
      .map(function (q) { return q.quest; });
  }
  function whole(v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi; }
  var SETTINGS = (function () {
    var r = DOC && DOC.rest;
    if (!r || !whole(r.activeMinutes, 1, 1440) || !whole(r.restMinutes, 1, 1440) || !whole(r.leftMinutes, 1, 120) || !whole(r.activeAtOnce, 10, 1000)) {
      throw new Error('dungeon-tiers.json needs rest: activeAtOnce 10 to 1000 (one for each hold at least), activeMinutes and restMinutes 1 to 1440, leftMinutes 1 to 120');
    }
    return { activeAtOnce: r.activeAtOnce, activeMs: r.activeMinutes * 60000, restMs: r.restMinutes * 60000, leftMs: r.leftMinutes * 60000 };
  })();

  function entry() { return g.__thornswoodDungeonEntry || null; }
  function loot() { return g.__thornswoodDungeonLoot || null; }
  /* The camps block when the room is an outdoor camp, else null. */
  function campOf(room) {
    var c = g.__thornswoodDungeonCamps;
    return c && c.has(room) ? c : null;
  }
  /* Whether a room is in a Legend that was cleared, which stays as the clear left it. */
  function legendDone(room) {
    var l = g.__thornswoodLegends;
    return !!(l && l.clearedAt && l.clearedAt(room));
  }

  /* What fights, as the catalogue keeps it, by room: lower-case cell to [{ref, cell, pos}]. */
  var FIGHTS = { enemy: true, animal: true };
  var fightersByRoom = null;
  function fightersIn(room) {
    var camps = campOf(room);
    if (camps) return camps.fighters(room);
    if (!fightersByRoom) {
      fightersByRoom = {};
      var data = null;
      try { data = typeof NPC_POPULATION_DATA !== 'undefined' ? NPC_POPULATION_DATA : g.NPC_POPULATION_DATA; } catch (e) { data = g.NPC_POPULATION_DATA; }
      var keep = (data && data.keep) || [];
      for (var i = 0; i < keep.length; i++) {
        var row = keep[i];
        if (!row || FIGHTS[row[6]] !== true || typeof row[0] !== 'string' || typeof row[2] !== 'string' || !Array.isArray(row[3])) continue;
        var c = lower(row[2]);
        (fightersByRoom[c] = fightersByRoom[c] || []).push({ ref: row[0], cell: row[2], pos: row[3].slice() });
      }
    }
    return fightersByRoom[lower(room)] || [];
  }

  /* Every room with a tier: the loot block's table. */
  function tieredRooms() {
    var l = loot(), out = [];
    if (l && typeof l.tieredCells === 'function') out = l.tieredCells();
    return out.map(lower);
  }

  /*
    The place a room is in, or null when it has no tier: { key, rooms:
    {cell: true}, parts: the rooms of each tier, plain: nothing fights there }.
  */
  var placeOfRoom = {};
  var tierPlaceOf = null;
  function tierPlaceParts(room) {
    if (campOf(room)) { var own = {}; own[lower(room)] = true; return [own]; }
    if (!tierPlaceOf) {
      tierPlaceOf = {};
      var l = loot(), places = (l && l.TIER_PLACES) || [];
      places.forEach(function (p) {
        var own = {}, parts = [own];
        (p.cells || []).forEach(function (c) { own[lower(c)] = true; });
        Object.keys(p.copies || {}).forEach(function (t) {
          var cells = (p.copies[t] && p.copies[t].cells) || {}, copy = {};
          Object.keys(cells).forEach(function (c) { copy[lower(cells[c])] = true; });
          Object.keys((p.copies[t] && p.copies[t].shared) || {}).forEach(function (w) { copy[lower(w)] = true; });
          parts.push(copy);
        });
        parts.forEach(function (rooms) { Object.keys(rooms).forEach(function (c) { tierPlaceOf[c] = parts; }); });
      });
    }
    return tierPlaceOf[lower(room)] || null;
  }
  /* A place is called by the first of its rooms, all its tiers' together. */
  function keyOf(parts) { return [].concat.apply([], parts.map(function (part) { return Object.keys(part); })).sort()[0]; }
  function placeFor(room) {
    room = lower(room);
    if (Object.prototype.hasOwnProperty.call(placeOfRoom, room)) return placeOfRoom[room];
    var parts = tierPlaceParts(room), e = entry(), rooms = {};
    if (!parts && e && typeof e.tierOfCell === 'function' && e.tierOfCell(room)) parts = [e.placeOf(room)];
    (parts || []).forEach(function (part) { Object.keys(part).forEach(function (c) { rooms[c] = true; }); });
    if (!Object.keys(rooms).length) { placeOfRoom[room] = null; return null; }
    var place = { key: keyOf(parts), rooms: rooms, parts: parts,
      camp: !!campOf(room), plain: !campOf(room) && !Object.keys(rooms).some(function (c) { return fightersIn(c).length > 0; }) };
    Object.keys(rooms).forEach(function (c) { placeOfRoom[c] = place; });
    return place;
  }

  /* A room a built dungeon runs keeps the director's rule. */
  function builtRuns(place) {
    var d = g.__thornswoodDungeons;
    if (!d || typeof d.entryState !== 'function') return false;
    return Object.keys(place.rooms).some(function (c) {
      try { var s = d.entryState(c); return !!(s && s.offered && s.offered.length); } catch (e) { return false; }
    });
  }

  /* The built dungeons that are turned on (dungeons.ts), as staff see them. */
  function builtOnes() {
    var d = g.__thornswoodDungeons;
    return d && typeof d.staffBuilt === 'function' ? d.staffBuilt() : [];
  }
  function builtIn(place, ones) { return ones.filter(function (b) { return b.rooms.some(function (c) { return place.rooms[c]; }); }); }

  // ------------------------------------------------------------ the file --
  function privFile() {
    var priv = 'private';
    try { var st = mp.getServerSettings(); if (st && typeof st.privDir === 'string' && st.privDir) priv = st.privDir; } catch (e) { /* the default folder */ }
    return priv.replace(/[\\/]+$/, '') + '/' + FILE;
  }
  var ok = true, places = {}, lastSave = 0;
  // What staff shut down: a place by its key, a built dungeon in no listed place by its id.
  var shut = {};
  // Shut Down All, while it is on: { open: the keys staff opened since }. null while it is off.
  var allShut = null;
  /* Whether one is shut down, by its key: by itself, or with all of them. */
  function isOff(key) { return shut[key] === true || !!allShut && !allShut.open[key]; }
  /* Whether somebody holds a place by its claim rule (dungeon-claims.ts), by its parts or the parts of a room. */
  function heldParts(parts) { return parts.some(function (part) { return Object.keys(part).some(g.__thornswoodDungeonClaims.heldRoom); }); }
  function isHeld(place) { return heldParts(place.parts); }
  // The parts whose end chest has paid while active, by partKey: a death reads nothing unless one has.
  var endPaid = {};
  function validPlace(p) {
    return p && typeof p.active === 'boolean' && Number.isSafeInteger(p.left) && p.left >= 0 &&
      Number.isSafeInteger(p.until) && p.until >= 0 && typeof p.visited === 'boolean' &&
      Number.isSafeInteger(p.lastOut) && p.lastOut >= 0 && (p.held === undefined || Number.isSafeInteger(p.held) && p.held > 0) &&
      (p.looters === undefined || Array.isArray(p.looters) && p.looters.every(function (n) { return Number.isSafeInteger(n) && n > 0; }));
  }
  (function load() {
    var fs = null;
    try { fs = require('fs'); } catch (e) { fs = null; }
    if (!fs) return;
    var raw = null;
    try { raw = fs.readFileSync(privFile(), 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) { ok = false; dlog('could not read', privFile() + ', so dungeons do not rest until it is fixed:', String(e)); }
      return;
    }
    try {
      var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !doc.places || typeof doc.places !== 'object' || Array.isArray(doc.places)) throw new Error('not version 1');
      Object.keys(doc.places).forEach(function (k) {
        if (!/^[0-9a-f]{1,8}:[^:]+\.es[mpl]$/.test(k) || !validPlace(doc.places[k])) throw new Error('place ' + k + ' does not read');
      });
      // ONE-TIME #10723: at the first start after 27 Dec 2026 the file has no list of what is shut down yet. Main has not run it yet.
      if (doc.shut === undefined) { doc.shut = []; doc.allShut = null; }
      // END ONE-TIME #10723
      var keys = function (list) { return Array.isArray(list) && list.every(function (k) { return typeof k === 'string' && k; }); };
      if (!keys(doc.shut) || doc.allShut !== null && !(doc.allShut && keys(doc.allShut.open))) throw new Error('its list of what is shut down does not read');
      places = doc.places;
      doc.shut.forEach(function (k) { shut[k] = true; });
      if (doc.allShut) { allShut = { open: {} }; doc.allShut.open.forEach(function (k) { allShut.open[k] = true; }); }
    } catch (e2) { ok = false; dlog(privFile(), 'is refused, so dungeons do not rest until it is fixed:', String(e2 && e2.message || e2)); }
  })();
  function save(now) {
    if (!ok) return;
    var file = privFile();
    try {
      var fs = require('fs'), dir = file.slice(0, file.lastIndexOf('/'));
      if (dir) fs.mkdirSync(dir, { recursive: true });
      mp.writeFileWhole(file, JSON.stringify({ version: 1, places: places, shut: Object.keys(shut).sort(),
        allShut: allShut && { open: Object.keys(allShut.open).sort() } }));
      lastSave = now;
    } catch (e) { dlog('could not save', file + ':', String(e)); }
  }

  /* A place's own point of the clock, so they do not all run out together. */
  function pointOf(place) {
    var h = 0;
    for (var i = 0; i < place.key.length; i++) h = (h * 31 + place.key.charCodeAt(i)) >>> 0;
    return 1 + (h % SETTINGS.activeMs);
  }
  /* A place seen for the first time: active, at its own point of the clock. held: staff opened it, and no turn closes it before then. */
  function stateOf(place) {
    var s = places[place.key];
    if (!s) s = places[place.key] = { active: true, left: pointOf(place), until: 0, visited: false, lastOut: 0 };
    return s;
  }

  // -------------------------------------------------------- who is where --
  /* The people online by the room they are in: room to [actor]. */
  function whoIsWhere() {
    var online = [], by = {};
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    online.forEach(function (id) {
      var cell = '';
      try { cell = lower(mp.get(id, 'worldOrCellDesc')); } catch (e2) { return; }
      if (cell) (by[cell] = by[cell] || []).push(id);
      // Outdoors, the camp they are at is a room they are in too.
      var camps = g.__thornswoodDungeonCamps, at = camps ? camps.roomAt(id) : '';
      if (at) (by[at] = by[at] || []).push(id);
    });
    return by;
  }
  function peopleIn(rooms, where) {
    var out = [];
    Object.keys(rooms).forEach(function (c) { if (where[c]) out = out.concat(where[c]); });
    return out;
  }

  // ------------------------------------------------------------- cleared --
  function partOf(place, room) {
    room = lower(room);
    for (var i = 0; i < place.parts.length; i++) if (place.parts[i][room]) return i;
    return 0;
  }
  function partKey(place, i) { return place.key + ' ' + i; }
  function forgetPaid(place) {
    var work = g.__thornswoodMagicForOthers;
    place.parts.forEach(function (part, i) {
      delete endPaid[partKey(place, i)];
      if (work) work.forget(partKey(place, i));
    });
  }
  /*
    One tier is down: somebody was beaten there and nobody is left standing.
    A cleared Legend's rooms stay down for good, so they say nothing of now.
  */
  function isDown(part) {
    var dead = 0, standing = 0;
    eachFighter(part, function (id, row) {
      if (legendDone(row.cell)) return;
      try {
        if (mp.get(id, 'isDead') === true) dead++;
        else if (mp.get(id, 'isDisabled') !== true) standing++;
      } catch (e) { /* not read: not standing */ }
    });
    var omens = g.__thornswoodDungeonOmens;
    return dead > 0 && !standing && !(omens && omens.standing(part));
  }
  /* The end chest of a part has paid: when the part is down and nobody is in another, the place rests now. */
  function cleared(place, i) {
    if (!endPaid[partKey(place, i)] || builtRuns(place) || !isDown(place.parts[i])) return;
    var where = whoIsWhere();
    var others = place.parts.some(function (part, n) { return n !== i && peopleIn(part, where).length > 0; });
    if (!others) { stateOf(place).visited = true; rest(place, Date.now(), 'it was cleared', undefined, peopleIn(place.rooms, where)); }
  }
  /* A part whose end chest stands outside its rooms and has not paid (dungeon-loot.ts, CHEST_ROOMS): people walk out to open it. */
  function chestOutside(place, i) {
    var l = loot(), rooms = (l && l.CHEST_ROOMS) || {};
    return !endPaid[partKey(place, i)] && Object.keys(rooms).some(function (chest) { return !!place.parts[i][lower(rooms[chest])]; });
  }
  /*
    Nobody is inside any more. When they walked out of a tier that is down,
    the place rests now; when they left things standing, or lost their
    connection, it waits rest.leftMinutes for them. So it does while the end
    chest to open stands outside.
  */
  function left(place, s, where, now) {
    s.lastOut = now;
    var walked = (place.people || []).some(function (id) {
      return Object.keys(where).some(function (c) { return where[c].indexOf(id) >= 0; });
    });
    if (walked && !builtRuns(place) && place.parts.some(function (part, i) { return isDown(part) && !chestOutside(place, i); })) rest(place, now, 'it was cleared, and the last one left');
  }

  // ------------------------------------------------------- rest and wake --
  function eachFighter(rooms, fn) {
    Object.keys(rooms).forEach(function (c) {
      fightersIn(c).forEach(function (row) {
        var id = 0;
        try { id = mp.getIdFromDesc(row.ref); } catch (e) { id = 0; }
        if (id) fn(id, row);
      });
    });
  }
  function profileOf(id) { return Number(mp.get(id, 'profileId')) || 0; }
  /*
    Switches off everything that fights in a place, each with its mark. One
    that has its mark is off here already, and keeps it. One that ran from its
    last fight (npc-fight-world.ts) is off for that alone, and comes back on.
    bodies leaves the dead lying: those who cleared the place are inside still.
  */
  function switchOff(place, bodies) {
    if (place.camp) { campOf(place.key).shut(place.key, bodies); return; }
    eachFighter(place.rooms, function (id) {
      try {
        if (mp.get(id, MARK) || bodies && mp.get(id, 'isDead') === true) return;
        var ran = g.__thornswoodNpcFight;
        mp.set(id, MARK, { off: mp.get(id, 'isDisabled') === true && !(ran && ran.isGone(id)) });
        mp.set(id, 'isDisabled', true);
      } catch (e) { dlog('could not switch off', Number(id).toString(16) + ':', String(e)); }
    });
  }
  /*
    Puts a place to rest for ms at least: rest.restMinutes, or nothing for one
    put down only for its hold's share. winners: the people inside who cleared
    it, whose loot stays until they leave. Said only of a place somebody was in
    (#10742): the rest take turns all day with nobody there to notice.
  */
  function rest(place, now, why, ms, winners) {
    var s = stateOf(place), entered = s.visited, looters = (winners || []).map(profileOf).filter(function (p) { return p > 0; });
    if (looters.length) s.looters = looters;
    switchOff(place, looters.length > 0);
    s.active = false; s.until = now + (ms === undefined ? SETTINGS.restMs : ms); s.left = 0; s.visited = false; s.lastOut = 0; delete s.held;
    forgetPaid(place);
    save(now);
    if (entered) dlog(place.key, 'rests:', why);
  }
  /* Those who cleared the place and are inside still; the last of them out takes the rest of it with them. */
  function lootersLeft(place, s, where) {
    var here = peopleIn(place.rooms, where).map(profileOf);
    var stay = s.looters.filter(function (p) { return here.indexOf(p) >= 0; });
    if (stay.length === s.looters.length) return false;
    if (stay.length) s.looters = stay;
    else { delete s.looters; switchOff(place, false); }
    return true;
  }
  function wake(place, now) {
    var s = stateOf(place), fills = {};
    if (s.looters) { delete s.looters; switchOff(place, false); }
    place.waking = true;
    if (place.camp) campOf(place.key).open(place.key);
    else eachFighter(place.rooms, function (id, row) {
      try {
        var mark = mp.get(id, MARK);
        if (!mark) return;
        if (mp.get(id, 'isDead') === true && !legendDone(row.cell)) {
          mp.set(id, 'isDead', false);
          mp.set(id, 'locationalData', { cellOrWorldDesc: row.cell, pos: row.pos.slice(), rot: [0, 0, 0] });
        }
        mp.set(id, 'isDisabled', mark.off === true);
        mp.set(id, MARK, null);
      } catch (e) { dlog('could not bring back', Number(id).toString(16) + ':', String(e)); }
    });
    place.waking = false;
    Object.keys(place.rooms).forEach(function (c) { if (!legendDone(c)) fills[c] = true; });
    var l = loot();
    if (l && typeof l.opened === 'function') l.opened(fills);
    s.active = true; s.left = SETTINGS.activeMs; s.until = 0; s.visited = false; s.lastOut = 0; delete s.held; delete s.down;
    forgetPaid(place);
    // An outdoor camp has no rooms to put back.
    if (!place.camp) { s.puzzles = true; puzzlesBack(place, s); }
    save(now);
  }
  /*
    Puts the place's levers, pillars, claw doors and gates back as Skyrim
    places them, and what was broken whole (an oil pool, a lamp, a web), as
    Skyrim does when it resets a cell. Skyrim's own scripts
    remember what somebody solved, over a restart too, so without this the
    next group finds everything open (#8994). The dungeon's own quest goes
    back to its start with them, or what waits on it works for the first
    group only (#10116). Nobody may be inside, or a gate
    would shut on them: the engine refuses then, and it is done once they are
    out (tick).
  */
  function puzzlesBack(place, s) {
    // A Legend that is cleared stays as it is. One that fills again does this itself (legends.ts).
    if (!roomsBack(Object.keys(place.rooms).filter(function (c) { return !legendDone(c); }))) return false;
    delete s.puzzles;
    return true;
  }
  /* Whether this room's place puts it back as it opens again (a built dungeon as a run is made, dungeons.ts), so what is broken there waits for that (dungeon-loot.ts). */
  function putsBack(cell) {
    var place = ok ? placeFor(cell) : null;
    return !!place && !place.plain && !place.camp;
  }
  /* The same for these rooms alone. Answers whether it was done. */
  function roomsBack(rooms) {
    try { mp.putRoomsBack(rooms, questsOf(rooms)); } catch (e) {
      if (!/Somebody is near/.test(String(e))) { dlog('could not put the puzzles of', rooms.join(', '), 'back:', String(e)); }
      return false;
    }
    if (g.__thornswoodClaws) { g.__thornswoodClaws.roomsBack(rooms); }
    return true;
  }

  // ------------------------------------------------------ whose turn it is --
  /* Every place found that has something to fight, once each. */
  function foundPlaces() {
    var seen = {}, out = [];
    Object.keys(placeOfRoom).forEach(function (c) {
      var place = placeOfRoom[c];
      if (!place || place.plain || seen[place.key]) return;
      seen[place.key] = true;
      out.push(place);
    });
    return out;
  }
  /* A Legend in every tier it has: legends.ts opens those, and they are not counted here. */
  function onlyLegend(place) {
    if (!place.tiers) place.tiers = tiersOf(place);
    return place.tiers.length > 0 && place.tiers.every(function (t) { return t === LEGEND_TIER; });
  }
  /* Each hold's share of rest.activeAtOnce, by how many places it has: hold to a count, one at least. */
  function shares(byHold) {
    var holds = Object.keys(byHold).sort(), all = 0, given = 0, out = {};
    holds.forEach(function (h) { all += byHold[h].length; });
    var total = Math.min(SETTINGS.activeAtOnce, all);
    holds.forEach(function (h) { out[h] = Math.max(1, Math.floor(total * byHold[h].length / all)); given += out[h]; });
    // What the rounding left over goes one each to the holds furthest short of their share.
    function short(h) { return total * byHold[h].length / all - out[h]; }
    while (given < total) {
      var most = holds.filter(function (h) { return out[h] < byHold[h].length; }).sort(function (a, b) { return short(b) - short(a) || (a < b ? -1 : 1); })[0];
      out[most]++; given++;
    }
    // And where one each came to more than the number, the holds furthest over give one back.
    while (given > total) {
      var over = holds.filter(function (h) { return out[h] > 1; }).sort(function (a, b) { return short(a) - short(b) || (a < b ? -1 : 1); })[0];
      if (!over) break;
      out[over]--; given--;
    }
    return out;
  }
  /* The places that are counted, by hold: what is shut down, or held by somebody, leaves its share to the others. */
  function counted(list) {
    var byHold = {};
    list.forEach(function (place) {
      if (isOff(place.key) || onlyLegend(place) || builtRuns(place) || isHeld(place)) return;
      if (!place.words) place.words = wordsOf(place);
      var h = place.words.hold || '';
      (byHold[h] = byHold[h] || []).push(place);
    });
    return byHold;
  }
  function takeTurns(list, where, now) {
    var byHold = counted(list), share = shares(byHold), turns = TURNS_PER_TICK;
    function empty(place) { return !peopleIn(place.rooms, where).length; }
    Object.keys(byHold).sort().forEach(function (h) {
      var on = byHold[h].filter(function (p) { return stateOf(p).active; });
      on.filter(function (p) { return !stateOf(p).visited && !(stateOf(p).held > now) && empty(p); })
        .sort(function (a, b) { return stateOf(a).left - stateOf(b).left; })
        .slice(0, Math.max(0, Math.min(turns, on.length - share[h])))
        .forEach(function (p) { turns--; rest(p, now, 'its hold has its share active', 0); });
      byHold[h].filter(function (p) { return !stateOf(p).active && now >= stateOf(p).until && empty(p); })
        .sort(function (a, b) { return stateOf(a).until - stateOf(b).until; })
        .slice(0, Math.max(0, Math.min(turns, share[h] - on.length)))
        .forEach(function (p) { turns--; wake(p, now); });
    });
    // A Legend has no line to wait in here, and one a built dungeon runs keeps that dungeon's rule.
    var ones = builtOnes();
    list.forEach(function (place) {
      var s = stateOf(place);
      if (isOff(place.key) || isHeld(place) || builtIn(place, ones).some(function (b) { return b.closed; })) return;
      if (!s.active && now >= s.until && empty(place) && (onlyLegend(place) || builtRuns(place))) wake(place, now);
    });
  }

  // ------------------------------------------------------------ the tick --
  var toFind = null, lastTick = 0;
  function tick(now) {
    if (!ok) return;
    if (!toFind) toFind = tieredRooms();
    for (var n = 0; n < FIND_PER_TICK && toFind.length; n++) {
      var room = toFind.pop();
      if (!Object.prototype.hasOwnProperty.call(placeOfRoom, room)) placeFor(room);
    }
    var dt = lastTick ? Math.max(0, now - lastTick) : 0;
    lastTick = now;
    var where = whoIsWhere(), changed = false;
    Object.keys(where).forEach(placeFor);
    var list = foundPlaces();
    list.forEach(function (place) {
      var s = stateOf(place), people = peopleIn(place.rooms, where);
      if (s.puzzles && !people.length && puzzlesBack(place, s)) changed = true;
      if (!place.looked) {
        place.looked = true;
        // Every one is shut down, and this one was not closed yet: new in a release, or the server stopped while they closed.
        if (s.active && isOff(place.key)) rest(place, now, 'staff shut every one down', 0);
        else if (!s.active) switchOff(place, !!s.looters);
      }
      if (s.looters && lootersLeft(place, s, where)) changed = true;
      if (s.active && isHeld(place)) rest(place, now, 'somebody holds it');
      if (!s.active) return;
      if (people.length && place.camp && !campOf(place.key).begun(place.key)) return;
      if (people.length) {
        if (!s.visited || s.lastOut) changed = true;
        s.visited = true; s.lastOut = 0; place.people = people;
        return;
      }
      if (s.visited && !s.lastOut) { changed = true; left(place, s, where, now); if (!s.active) return; }
      s.left = Math.max(0, s.left - dt);
      if (builtRuns(place)) return;
      // A Legend cleared for good stays as it is: its door says who cleared it and when.
      if (onlyLegend(place) && Object.keys(place.rooms).some(legendDone)) return;
      if (s.visited && now - s.lastOut >= SETTINGS.leftMs) rest(place, now, 'the last one left ' + Math.round((now - s.lastOut) / 60000) + ' minutes ago');
      else if (s.left <= 0) rest(place, now, 'its clock ran out');
    });
    // A hold's share is known once every place is found.
    if (!toFind.length) takeTurns(list, where, now);
    if (changed || now - lastSave >= SAVE_EVERY_MS) save(now);
  }

  /*
    The place of this room was claimed this moment, so it rests now and not at
    the next tick. Those inside who cleared it keep its loot until they leave.
  */
  function held(cell) {
    var place = ok ? placeFor(cell) : null;
    if (!place || place.plain || !stateOf(place).active) return;
    rest(place, Date.now(), 'somebody holds it', undefined, place.parts.some(isDown) ? peopleIn(place.rooms, whoIsWhere()) : []);
  }

  // ---------------------------------------------------- what others ask --
  /*
    Whether a room's dungeon is active. A room with no tier is, and so is a
    place not found before. A place its people have just walked out of is
    looked at now, so its door does not ask between the clear and the tick.
  */
  function isActive(cell) {
    if (!ok) return true;
    var place = placeFor(cell);
    if (!place) return true;
    if (place.plain) return false;
    var s = places[place.key];
    if (isOff(place.key)) return false;
    if (!s) return true;
    if (s.active && s.visited && !s.lastOut) {
      var where = whoIsWhere();
      if (!peopleIn(place.rooms, where).length) left(place, s, where, Date.now());
    }
    return s.active;
  }
  /*
    Whether staff shut down a room's dungeon, or somebody holds it: nobody is
    sent there (custom-quests.ts, dungeon-rumours.ts). legends.ts asks as it loads, when
    the placed cast is not read yet, so a place of the tier table is known by
    its rooms alone and nothing is kept of it here.
  */
  function isShut(cell) {
    var parts = tierPlaceParts(cell), place = parts ? null : placeFor(cell);
    if (!parts && !(place && !place.plain)) return false;
    return isOff(parts ? keyOf(parts) : place.key) || heldParts(parts || place.parts);
  }
  function isShutFor(id) { var room = roomOfFighter(id); return !!room && isShut(room); }
  /* The same for a built dungeon, by its id and its rooms: dungeons.ts opens none that is. */
  function builtShut(id, rooms) {
    if (shut[id] === true || rooms.some(isShut)) return true;
    return isOff(id) && !rooms.some(function (c) { var place = placeFor(c); return !!place && !place.plain; });
  }
  /* A built dungeon's cooldown is over (dungeons.ts): the place it is in, when staff closed that with it, opens in the same moment. */
  function builtOpened(rooms) {
    rooms.forEach(function (c) {
      var place = placeFor(c);
      if (ok && place && !place.plain && !isOff(place.key) && !isHeld(place) && !stateOf(place).active) wake(place, Date.now());
    });
  }
  /* Whether a room's chests and bodies pay this person: it is active, or they cleared it and have not left. */
  function pays(cell, actorId) {
    if (isActive(cell)) return true;
    var place = ok ? placeFor(cell) : null, s = place && places[place.key];
    return !!(s && s.looters && s.looters.indexOf(profileOf(actorId)) >= 0);
  }
  /* A camp's enemies are all there, once each start: they stand as its place does. */
  function campReady(room) {
    if (!ok) return;
    delete placeOfRoom[lower(room)];
    var place = placeFor(room), s = stateOf(place), camps = campOf(room);
    if (s.active === camps.isOpen(room)) return;
    place.waking = true;
    if (s.active) camps.open(room); else camps.shut(room, !!s.looters);
    place.waking = false;
  }
  /* The room of one that fights, as the catalogue or its camp places it, or '' for anybody else. */
  var roomOfRef = null;
  function roomOfFighter(actorId) {
    var camps = g.__thornswoodDungeonCamps, camp = camps && camps.roomOfActor(actorId);
    if (camp) return camp;
    if (!roomOfRef) {
      roomOfRef = {};
      fightersIn('');
      Object.keys(fightersByRoom).forEach(function (c) { fightersByRoom[c].forEach(function (row) { roomOfRef[lower(row.ref)] = c; }); });
    }
    try { return roomOfRef[lower(mp.getDescFromId(actorId))] || ''; } catch (e) { return ''; }
  }
  /*
    The dead of a place that rests stay down until it opens again
    (event-handlers.ts, mp.onRespawn). wake() stands them up through the same
    event. A built dungeon keeps its own rule, and while the file could not be
    read no place opens again, so there they stand up by their own time.
  */
  function holdsDown(actorId) {
    var room = ok ? roomOfFighter(actorId) : '', place = room ? placeFor(room) : null, l = g.__thornswoodLegends;
    if (!place || place.waking || builtRuns(place)) return false;
    // A Legend with more than one clear fills again by itself (legends.ts, #9577).
    return !(l && l.isFilling && l.isFilling(room));
  }
  /* One that fights and is gone until its place opens, switched off or fallen: guild work that names it may be taken, and waits (kill-contracts.js). */
  function isAway(id) {
    try {
      var mark = mp.get(id, MARK);
      return mark ? mark.off !== true : mp.get(id, 'isDead') === true && holdsDown(id);
    } catch (e) { return false; }
  }
  /*
    THE WAY OUT OF YNGOL BARROW (#10116). In Skyrim the helmet that lies by
    Yngol opens it: its script pulls a lever behind the wall and gives the
    barrow's quest stage 50, so it pulls it once. Nothing lies loose here
    (#3077), the helmet with the rest, so nobody could open that gate. Yngol's
    fall does what the helmet did. The quest goes back with its rooms
    (questsOf), so the gate opens for the next group too.
  */
  var OPENS_AS_IT_FALLS = [
    { falls: 'b797e:Skyrim.esm', lever: '4350d:Skyrim.esm', quest: '434a3:Skyrim.esm', stage: 50 }
  ];
  function openWayOut(actorId) {
    OPENS_AS_IT_FALLS.forEach(function (way) {
      if (lower(mp.getDescFromId(actorId)) !== lower(way.falls)) return;
      var quest = { type: 'espm', desc: way.quest };
      if (mp.callPapyrusFunction('method', 'Quest', 'IsStageDone', quest, [way.stage]) === true) return;
      // The lever is its own activator: the engine lets nothing dead press.
      var lever = { type: 'form', desc: way.lever };
      mp.callPapyrusFunction('method', 'ObjectReference', 'Activate', lever, [lever, false]);
      mp.callPapyrusFunction('method', 'Quest', 'SetStage', quest, [way.stage]);
    });
  }
  /*
    WORK FOR WHAT SOMEBODY CAST IN A TIER (#10541), which is counted once when
    that tier comes down (magic-for-others.ts). s.down lists the tiers that
    came down since the place last turned active, so a body raised there and
    beaten again brings nothing down a second time.
  */
  function cameDown(place, i) {
    var s = stateOf(place);
    if ((s.down || []).indexOf(i) >= 0) return true;
    if (!isDown(place.parts[i])) return false;
    s.down = (s.down || []).concat(i);
    save(Date.now());
    return true;
  }
  /* The tier a room is in while it is active and not down, by name, or ''. */
  function standingTier(cell) {
    var place = ok ? placeFor(cell) : null;
    if (!place || place.plain || !stateOf(place).active) return '';
    var i = partOf(place, cell);
    return cameDown(place, i) ? '' : partKey(place, i);
  }
  /* A death in a room: when it leaves the tier down and its end chest has paid, the place rests. */
  function onDeath(actorId) {
    try { openWayOut(actorId); } catch (e) { dlog('no way out opened:', String(e && e.message || e)); }
    var camps = g.__thornswoodDungeonCamps, work = g.__thornswoodMagicForOthers, casts = !!(work && work.castAnywhere());
    if (camps) camps.noteDeath(actorId);
    if (!ok || (!casts && !Object.keys(endPaid).length)) return;
    var cell = '';
    try { cell = camps && camps.roomOfActor(actorId) || mp.get(actorId, 'worldOrCellDesc'); } catch (e) { return; }
    var place = placeFor(cell);
    if (!place || place.plain || !stateOf(place).active) return;
    var i = partOf(place, cell);
    if (casts && work.castIn(partKey(place, i)) && cameDown(place, i)) {
      if (!place.words) place.words = wordsOf(place);
      work.down(partKey(place, i), place.words.name, peopleIn(place.parts[i], whoIsWhere()));
    }
    cleared(place, i);
  }
  /* The loot block paid a chest in a room; boss says it was the end chest. */
  function notePaid(cell, boss) {
    if (!ok || !boss) return;
    var place = placeFor(cell);
    if (!place || place.plain || !stateOf(place).active) return;
    endPaid[partKey(place, partOf(place, cell))] = true;
    cleared(place, partOf(place, cell));
  }

  // ------------------------------------------------------- what staff see --
  /* Every hold as people say it, by the town the building table names it with. */
  var HOLD_WORDS = { whiterun: 'Whiterun', solitude: 'Haafingar', riften: 'The Rift', markarth: 'The Reach', windhelm: 'Eastmarch',
    falkreath: 'Falkreath', morthal: 'Hjaalmarch', dawnstar: 'The Pale', winterhold: 'Winterhold', ravenrock: 'Solstheim' };
  var holdOfRoom = null;
  function holdOf(room) {
    if (!holdOfRoom) {
      holdOfRoom = {};
      var t = table('BUILDING_HOLD');
      Object.keys(t).forEach(function (c) { holdOfRoom[lower(c)] = t[c]; });
    }
    return HOLD_WORDS[holdOfRoom[lower(room)]] || '';
  }
  /* The name and hold of a place: the tier table's for one with a pick of tiers, else its first room's that has one. */
  function wordsOf(place) {
    if (place.camp) { var camp = campOf(place.key).placeOf(place.key); return { name: camp.name, hold: camp.hold.replace(/^the /, 'The ') }; }
    var l = loot(), named = ((l && l.TIER_PLACES) || []).filter(function (p) {
      return (p.cells || []).some(function (c) { return place.rooms[lower(c)]; });
    })[0];
    if (named) return { name: named.name, hold: String(named.hold || '').replace(/^the /, 'The ') };
    var out = { name: '', hold: '' };
    Object.keys(place.rooms).sort().forEach(function (c) {
      if (!out.name) out.name = entry().nameOf(c);
      if (!out.hold) out.hold = holdOf(c);
    });
    return out;
  }
  function tiersOf(place) {
    if (place.camp) return campOf(place.key).placeOf(place.key).tiers.slice();
    var l = loot(), tiers = {};
    Object.keys(place.rooms).forEach(function (c) { var t = l && l.tierOf ? Number(l.tierOf(c)) || 0 : 0; if (t) tiers[t] = true; });
    return Object.keys(tiers).map(Number).sort();
  }
  /*
    What staff act on: every place found so far, with the built dungeons that
    run its rooms, and each built dungeon in rooms that are no such place.
  */
  function targets() {
    var ones = builtOnes(), taken = {};
    var out = foundPlaces().map(function (place) {
      var built = builtIn(place, ones);
      built.forEach(function (b) { taken[b.id] = true; });
      return { key: place.key, place: place, built: built };
    });
    ones.forEach(function (b) { if (!taken[b.id]) out.push({ key: b.id, place: null, built: [b] }); });
    return out;
  }
  function targetName(t) {
    if (!t.place) return t.built[0].name;
    if (!t.place.words) t.place.words = wordsOf(t.place);
    return t.place.words.name;
  }
  /* A built dungeon is what is open or not where one runs; else the place is. */
  function isOpen(t) { return t.built.length ? t.built.some(function (b) { return !b.closed; }) : stateOf(t.place).active; }
  /*
    Every one of them, by name. built: a built dungeon runs its rooms, and
    keeps its own cooldown. waiting: its rest is over and its turn is not
    yet. shut: staff shut it down. held: somebody claimed it. active and of:
    how many are active and how many may be, Legends, built ones, shut ones
    and held ones left out of both.
  */
  function staffRows() {
    var now = Date.now(), l = loot(), o = g.__thornswoodDungeonOmens, where = whoIsWhere(), active = 0, byHold = counted(foundPlaces()), camps = g.__thornswoodDungeonCamps;
    Object.keys(byHold).forEach(function (h) { active += byHold[h].filter(function (p) { return stateOf(p).active; }).length; });
    var rows = targets().map(function (t) {
      var place = t.place, name = targetName(t), open = isOpen(t), off = isOff(t.key), claimed = !!place && isHeld(place), rooms = {}, until;
      if (place) { if (!place.tiers) place.tiers = tiersOf(place); rooms = place.rooms; } else t.built[0].rooms.forEach(function (c) { rooms[c] = true; });
      until = t.built.length ? Math.max.apply(null, t.built.map(function (b) { return b.until; })) : stateOf(place).until;
      return { key: t.key, name: name, hold: place ? place.words.hold : t.built[0].rooms.map(holdOf).filter(Boolean)[0] || '',
        tiers: place ? place.tiers : t.built[0].tiers, active: open, until: open || off || claimed ? 0 : until,
        waiting: !open && !off && !claimed && !t.built.length && now >= until, shut: off, held: claimed, inside: peopleIn(rooms, where).length,
        opened: open && l && l.chestsOpened ? l.chestsOpened(rooms) : 0, built: t.built.length > 0,
        omen: place && o ? o.omenOf(t.key) : null, omens: place && o && !t.built.length && !claimed ? o.fits(place) : [] };
    });
    rows.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : a.key < b.key ? -1 : 1; });
    return { rows: rows, finding: !toFind || toFind.length > 0 || !!camps && camps.coming(), active: active, of: SETTINGS.activeAtOnce,
      activeMinutes: SETTINGS.activeMs / 60000, restMinutes: SETTINGS.restMs / 60000, leftMinutes: SETTINGS.leftMs / 60000,
      runs: l && l.TIER1_RUNS || 0, allShut: !!allShut, off: !ok, omens: o ? Object.keys(o.KINDS).map(function (k) { return [k, o.KINDS[k].name]; }) : [] };
  }
  /* What the omens draw from (dungeon-omens.ts): every place that is active and no built dungeon's, with its words, tiers and whether somebody is inside. */
  function openPlaces() {
    var where = whoIsWhere();
    return foundPlaces().filter(function (p) { return stateOf(p).active && !isOff(p.key) && !builtRuns(p); }).map(function (p) {
      if (!p.words) p.words = wordsOf(p);
      if (!p.tiers) p.tiers = tiersOf(p);
      return { place: p, words: p.words, tiers: p.tiers, inside: peopleIn(p.rooms, where).length > 0 };
    });
  }
  function targetOf(key) {
    if (!ok) throw new Error('Dungeons do not rest on this server now.');
    var t = targets().filter(function (x) { return x.key === key; })[0];
    if (!t) throw new Error('That dungeon is not on the list.');
    return t;
  }
  /* Closes one, whoever is inside, for ms (a rest when it is not said) or a built one's own cooldown. False when nothing of it could be closed: a built dungeon that lets nobody in as it is. */
  function close(t, now, why, ms) {
    var d = g.__thornswoodDungeons, ends = 0;
    t.built.forEach(function (b) { ends = Math.max(ends, d.staffClose(b.id, now)); });
    if (t.place && stateOf(t.place).active) rest(t.place, now, why, ends ? ends - now : ms);
    return !t.built.length || ends > 0;
  }
  function open(t, now) {
    if (t.place && !stateOf(t.place).active) wake(t.place, now);
    if (t.place) { stateOf(t.place).held = now + SETTINGS.activeMs; save(now); }
    t.built.forEach(function (b) { g.__thornswoodDungeons.staffOpen(b.id, now); });
  }
  /* Staff close one, or open it, at once; opening ends a shut down. Returns its name, or throws with the reason in words. */
  function staffTurn(key, opens) {
    var t = targetOf(key), name = targetName(t) || 'The dungeon', now = Date.now();
    if (opens) {
      var claimed = !!t.place && isHeld(t.place);
      if (claimed && !isOff(key)) throw new Error('Somebody holds ' + name + ', so it stays closed until the claim ends.');
      if (isOpen(t) && !isOff(key)) throw new Error(name + ' is open already.');
      delete shut[key];
      if (allShut) allShut.open[key] = true;
      if (!claimed) open(t, now);
      save(now);
      return name;
    }
    if (isOff(key)) throw new Error(name + ' is shut down already.');
    if (!isOpen(t)) throw new Error(name + ' is on its cooldown already.');
    if (!close(t, now, 'staff closed it')) throw new Error(name + ' lets nobody in as it is. Look at it in the Dungeon Builder.');
    return name;
  }
  /* Staff shut one down: closed until staffTurn opens it. */
  function staffShut(key) {
    var t = targetOf(key), name = targetName(t) || 'The dungeon', now = Date.now();
    if (isOff(key)) throw new Error(name + ' is shut down already.');
    if (isOpen(t)) close(t, now, 'staff shut it down');
    shut[key] = true;
    save(now);
    dlog(key, 'is shut down until staff open it');
    var l = g.__thornswoodLegends;
    if (l && l.fillSlots) l.fillSlots();
    return name;
  }
  /*
    Staff open or close every one of them. What it means for the clocks is set
    at once: what is closed stays so for a whole rest, so no turn fills the
    places that were just emptied, and what is open keeps its hour before the
    turns bring the number back, each then at its own point of the clock. The
    places themselves follow, some at a time. Returns what happens, in words.
  */
  function findAll() {
    if (!ok) throw new Error('Dungeons do not rest on this server now.');
    if (!toFind) toFind = tieredRooms();
    while (toFind.length) placeFor(toFind.pop());
    return targets();
  }
  // What is left to do of it, one by one: { key, to: 'open', 'closed' or 'shut' }.
  var orders = [], working = false;
  /* A new order for all of them takes the place of the one before it, but what is shut down is closed whatever comes after. */
  function giveOrder(to, turn) {
    orders = orders.filter(function (o) { return o.to === 'shut'; }).concat(turn.map(function (t) { return { key: t.key, to: to }; }));
    if (!working) carryOut();
  }
  function staffAll(opens) {
    var all = findAll(), now = Date.now(), off = all.filter(function (t) { return isOff(t.key); }).length;
    var kept = opens ? all.filter(function (t) { return !isOff(t.key) && t.place && isHeld(t.place); }).length : 0;
    var turn = all.filter(function (t) { return !isOff(t.key) && isOpen(t) !== opens && !(opens && t.place && isHeld(t.place)); });
    if (!turn.length) throw new Error('Every dungeon is ' + (opens ? 'open already' : 'closed already') +
      (opens && off + kept ? ', apart from ' + [off ? off + ' shut down' : '', kept ? kept + ' claimed' : ''].filter(Boolean).join(' and ') + '.' : '.'));
    all.forEach(function (t) {
      if (!t.place || isOff(t.key)) return;
      var s = stateOf(t.place);
      if (opens && s.active) { s.held = now + SETTINGS.activeMs; s.left = SETTINGS.activeMs + pointOf(t.place); }
      if (!opens && !s.active) s.until = Math.max(s.until, now + SETTINGS.restMs);
    });
    save(now);
    giveOrder(opens ? 'open' : 'closed', turn);
    var many = turn.length + (turn.length === 1 ? ' dungeon is ' : ' dungeons are ');
    return many + (opens ? 'opening.' : 'closing.') + (opens && off ? ' ' + off + (off === 1 ? ' stays' : ' stay') + ' shut down.' : '') +
      (kept ? ' ' + kept + (kept === 1 ? ' is claimed and stays' : ' are claimed and stay') + ' closed.' : '') +
      (opens ? ' In ' + SETTINGS.activeMs / 60000 + ' minutes the turns bring it back to ' + SETTINGS.activeAtOnce + '.'
        : ' They open again by their turns, from ' + SETTINGS.restMs / 60000 + ' minutes on.');
  }
  /*
    Staff shut every one down, or end that. What was open is closed with no
    rest to wait for, so once it ends the turns open the number again at once,
    and a built one opens after its own cooldown. Returns what happens, in words.
  */
  function staffShutAll(on) {
    var all = findAll(), now = Date.now(), alone = all.filter(function (t) { return shut[t.key]; }).length;
    var stay = alone ? ' ' + alone + (alone === 1 ? ' that was shut down by itself stays' : ' that were shut down by themselves stay') + ' shut down' : '';
    var l = g.__thornswoodLegends, many = all.length - alone;
    if (!on) {
      if (!allShut) throw new Error('Shut Down All is not on.');
      allShut = null;
      orders = orders.filter(function (o) { return o.to !== 'shut'; });
      save(now);
      if (l && l.fillSlots) l.fillSlots();
      dlog('staff ended the shut down of every one');
      return 'Reopened: ' + many + (many === 1 ? ' dungeon takes its' : ' dungeons take their') + ' turns again.' + (stay ? stay + '.' : '');
    }
    if (allShut) throw new Error('Every dungeon is shut down already. Reopen All ends that.');
    if (!many) throw new Error('Every dungeon is shut down already, each by itself.');
    var turn = all.filter(function (t) { return !shut[t.key] && isOpen(t); });
    allShut = { open: {} };
    save(now);
    dlog('every one is shut down until staff reopen them');
    giveOrder('shut', turn);
    return many + (many === 1 ? ' dungeon is' : ' dungeons are') + ' shut down until Reopen All.' + (stay ? stay + ' after that.' : '');
  }
  function carryOut() {
    working = false;
    if (!ok || !orders.length) return;
    var now = Date.now(), some = {};
    orders.splice(0, TURNS_PER_TICK).forEach(function (o) { some[o.key] = o.to; });
    targets().forEach(function (t) {
      var to = some[t.key];
      // A built one that is shut down says it is closed before its run is, so that is not asked of it.
      if (!to || to === 'open' && t.place && isHeld(t.place) || isOff(t.key) !== (to === 'shut') || to !== 'shut' && isOpen(t) === (to === 'open')) return;
      try {
        if (to !== 'open') { close(t, now, to === 'shut' ? 'staff shut every one down' : 'staff closed all', to === 'shut' ? 0 : undefined); return; }
        open(t, now);
        if (t.place) stateOf(t.place).left = SETTINGS.activeMs + pointOf(t.place);
      } catch (e) { dlog('could not turn', t.key, to + ':', String(e && e.message || e)); }
    });
    save(now);
    if (orders.length) { working = true; setTimeout(carryOut, ORDER_MS); }
  }

  if (g.__thornswoodDungeonRestTimer) { try { clearInterval(g.__thornswoodDungeonRestTimer); } catch (e) { dlog('the last load\'s clock did not stop:', String(e)); } }
  g.__thornswoodDungeonRestTimer = setInterval(function () {
    try { tick(Date.now()); } catch (e) { dlog('tick threw:', String(e)); }
  }, TICK_MS);

  g.__thornswoodDungeonRest = {
    isActive: isActive, pays: pays, campReady: campReady, held: held, isAway: isAway, holdsDown: holdsDown, questsOf: questsOf, onDeath: onDeath, notePaid: notePaid, tick: tick, placeFor: placeFor, standingTier: standingTier, roomsBack: roomsBack, putsBack: putsBack,
    state: function (cell) { var p = placeFor(cell); return p ? Object.assign({}, stateOf(p)) : null; },
    openPlaces: openPlaces, found: function () { return !!toFind && !toFind.length; },
    inside: function (cell) { var p = placeFor(cell); return !!p && peopleIn(p.rooms, whoIsWhere()).length > 0; },
    isShut: isShut, isShutFor: isShutFor, builtShut: builtShut, builtOpened: builtOpened,
    staffRows: staffRows, staffTurn: staffTurn, staffShut: staffShut, staffAll: staffAll,
    staffShutAll: staffShutAll, SETTINGS: SETTINGS, MARK: MARK,
    shutdown: function () { ok = false; orders = []; try { clearInterval(g.__thornswoodDungeonRestTimer); } catch (e) { /* already stopped */ } }
  };
})();
// ==== end thornswood dungeon rest ====
