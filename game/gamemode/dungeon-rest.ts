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
    - Its enemies and loot come back when it turns active again.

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
  chest has paid too, and otherwise as the last person walks out. While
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

  A built dungeon an admin turned on (dungeons.ts) keeps its own cooldown,
  so a room it runs is left out here.

  STAFF see every place found, how it stands and who is inside, in the Esc
  menu under Staff, Content, Dungeons (staff-world.ts), and may start its rest
  or open it at once.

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

  function lower(s) { return String(s || '').toLowerCase(); }
  function dlog() { try { console.log.apply(console, ['[dungeon rest]'].concat([].slice.call(arguments))); } catch (e) { /* logging only */ } }

  var DOC = (function () {
    if (typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-tiers.json']) return STAFF_DATA['dungeon-tiers.json'];
    var fs = require('fs'), path = require('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-tiers.json'), 'utf8').replace(/^\uFEFF/, ''));
  })();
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
  /* Whether a room is in a Legend that was cleared, which stays as the clear left it. */
  function legendDone(room) {
    var l = g.__thornswoodLegends;
    return !!(l && l.clearedAt && l.clearedAt(room));
  }

  /* What fights, as the catalogue keeps it, by room: lower-case cell to [{ref, cell, pos}]. */
  var FIGHTS = { enemy: true, animal: true };
  var fightersByRoom = null;
  function fightersIn(room) {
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
    if (!tierPlaceOf) {
      tierPlaceOf = {};
      var l = loot(), places = (l && l.TIER_PLACES) || [];
      places.forEach(function (p) {
        var own = {}, parts = [own];
        (p.cells || []).forEach(function (c) { own[lower(c)] = true; });
        Object.keys(p.copies || {}).forEach(function (t) {
          var cells = (p.copies[t] && p.copies[t].cells) || {}, copy = {};
          Object.keys(cells).forEach(function (c) { copy[lower(cells[c])] = true; });
          parts.push(copy);
        });
        parts.forEach(function (rooms) { Object.keys(rooms).forEach(function (c) { tierPlaceOf[c] = parts; }); });
      });
    }
    return tierPlaceOf[lower(room)] || null;
  }
  function placeFor(room) {
    room = lower(room);
    if (Object.prototype.hasOwnProperty.call(placeOfRoom, room)) return placeOfRoom[room];
    var parts = tierPlaceParts(room), e = entry(), rooms = {};
    if (!parts && e && typeof e.tierOfCell === 'function' && e.tierOfCell(room)) parts = [e.placeOf(room)];
    (parts || []).forEach(function (part) { Object.keys(part).forEach(function (c) { rooms[c] = true; }); });
    if (!Object.keys(rooms).length) { placeOfRoom[room] = null; return null; }
    var place = { key: Object.keys(rooms).sort()[0], rooms: rooms, parts: parts,
      plain: !Object.keys(rooms).some(function (c) { return fightersIn(c).length > 0; }) };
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

  // ------------------------------------------------------------ the file --
  function privFile() {
    var priv = 'private';
    try { var st = mp.getServerSettings(); if (st && typeof st.privDir === 'string' && st.privDir) priv = st.privDir; } catch (e) { /* the default folder */ }
    return priv.replace(/[\\/]+$/, '') + '/' + FILE;
  }
  var ok = true, places = {}, lastSave = 0;
  // The parts whose end chest has paid while active, by partKey: a death reads nothing unless one has.
  var endPaid = {};
  function validPlace(p) {
    return p && typeof p.active === 'boolean' && Number.isSafeInteger(p.left) && p.left >= 0 &&
      Number.isSafeInteger(p.until) && p.until >= 0 && typeof p.visited === 'boolean' &&
      Number.isSafeInteger(p.lastOut) && p.lastOut >= 0;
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
      places = doc.places;
    } catch (e2) { ok = false; dlog(privFile(), 'is refused, so dungeons do not rest until it is fixed:', String(e2 && e2.message || e2)); }
  })();
  function save(now) {
    if (!ok) return;
    var file = privFile();
    try {
      var fs = require('fs'), dir = file.slice(0, file.lastIndexOf('/'));
      if (dir) fs.mkdirSync(dir, { recursive: true });
      mp.writeFileWhole(file, JSON.stringify({ version: 1, places: places }));
      lastSave = now;
    } catch (e) { dlog('could not save', file + ':', String(e)); }
  }

  /* A place seen for the first time: active, at its own point of the clock. */
  function stateOf(place) {
    var s = places[place.key];
    if (!s) {
      var h = 0;
      for (var i = 0; i < place.key.length; i++) h = (h * 31 + place.key.charCodeAt(i)) >>> 0;
      s = places[place.key] = { active: true, left: 1 + (h % SETTINGS.activeMs), until: 0, visited: false, lastOut: 0 };
    }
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
  function forgetPaid(place) { place.parts.forEach(function (part, i) { delete endPaid[partKey(place, i)]; }); }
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
    return dead > 0 && !standing;
  }
  /* The end chest of a part has paid: when the part is down and nobody is in another, the place rests now. */
  function cleared(place, i) {
    if (!endPaid[partKey(place, i)] || builtRuns(place) || !isDown(place.parts[i])) return;
    var where = whoIsWhere();
    var others = place.parts.some(function (part, n) { return n !== i && peopleIn(part, where).length > 0; });
    if (!others) rest(place, Date.now(), 'it was cleared');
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
  /*
    Switches off everything that fights in a place, each with its mark. One
    that has its mark is off here already, and keeps it.
  */
  function switchOff(place) {
    eachFighter(place.rooms, function (id) {
      try {
        if (mp.get(id, MARK)) return;
        mp.set(id, MARK, { off: mp.get(id, 'isDisabled') === true });
        mp.set(id, 'isDisabled', true);
      } catch (e) { dlog('could not switch off', Number(id).toString(16) + ':', String(e)); }
    });
  }
  /* Puts a place to rest for ms at least: rest.restMinutes, or nothing for one put down only for its hold's share. */
  function rest(place, now, why, ms) {
    var s = stateOf(place);
    switchOff(place);
    s.active = false; s.until = now + (ms === undefined ? SETTINGS.restMs : ms); s.left = 0; s.visited = false; s.lastOut = 0;
    forgetPaid(place);
    save(now);
    dlog(place.key, 'rests:', why);
  }
  function wake(place, now) {
    var s = stateOf(place), fills = {};
    place.waking = true;
    eachFighter(place.rooms, function (id, row) {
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
    s.active = true; s.left = SETTINGS.activeMs; s.until = 0; s.visited = false; s.lastOut = 0;
    forgetPaid(place);
    save(now);
    dlog(place.key, 'is active again');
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
  /* The places that are counted, by hold. */
  function counted(list) {
    var byHold = {};
    list.forEach(function (place) {
      if (onlyLegend(place) || builtRuns(place)) return;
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
      on.filter(function (p) { return !stateOf(p).visited && empty(p); })
        .sort(function (a, b) { return stateOf(a).left - stateOf(b).left; })
        .slice(0, Math.max(0, Math.min(turns, on.length - share[h])))
        .forEach(function (p) { turns--; rest(p, now, 'its hold has its share active', 0); });
      byHold[h].filter(function (p) { return !stateOf(p).active && now >= stateOf(p).until && empty(p); })
        .sort(function (a, b) { return stateOf(a).until - stateOf(b).until; })
        .slice(0, Math.max(0, Math.min(turns, share[h] - on.length)))
        .forEach(function (p) { turns--; wake(p, now); });
    });
    // A Legend has no line to wait in here, and one a built dungeon runs keeps that dungeon's rule.
    list.forEach(function (place) {
      var s = stateOf(place);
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
      if (!place.looked) { place.looked = true; if (!s.active) switchOff(place); }
      if (!s.active) return;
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
    if (!s) return true;
    if (s.active && s.visited && !s.lastOut) {
      var where = whoIsWhere();
      if (!peopleIn(place.rooms, where).length) left(place, s, where, Date.now());
    }
    return s.active;
  }
  /* The room of one that fights, as the catalogue places it, or '' for anybody else. */
  var roomOfRef = null;
  function roomOfFighter(actorId) {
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
    var room = ok ? roomOfFighter(actorId) : '', place = room ? placeFor(room) : null;
    return !!place && !place.waking && !builtRuns(place);
  }
  /* One that fights and is gone until its place opens, switched off or fallen: guild work that names it may be taken, and waits (kill-contracts.js). */
  function isAway(id) {
    try {
      var mark = mp.get(id, MARK);
      return mark ? mark.off !== true : mp.get(id, 'isDead') === true && holdsDown(id);
    } catch (e) { return false; }
  }
  /* A death in a room: when it leaves the tier down and its end chest has paid, the place rests. */
  function onDeath(actorId) {
    if (!ok || !Object.keys(endPaid).length) return;
    var cell = '';
    try { cell = mp.get(actorId, 'worldOrCellDesc'); } catch (e) { return; }
    var place = placeFor(cell);
    if (place && !place.plain && stateOf(place).active) cleared(place, partOf(place, cell));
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
    var l = loot(), tiers = {};
    Object.keys(place.rooms).forEach(function (c) { var t = l && l.tierOf ? Number(l.tierOf(c)) || 0 : 0; if (t) tiers[t] = true; });
    return Object.keys(tiers).map(Number).sort();
  }
  /*
    Every place found so far, by name. built: a built dungeon runs its rooms,
    and keeps its own cooldown. waiting: its rest is over and its turn is not
    yet. active and of: how many are active and how many may be, Legends left
    out of both.
  */
  function staffRows() {
    var now = Date.now(), l = loot(), where = whoIsWhere(), list = foundPlaces(), active = 0, byHold = counted(list);
    Object.keys(byHold).forEach(function (h) { active += byHold[h].filter(function (p) { return stateOf(p).active; }).length; });
    var rows = list.map(function (place) {
      if (!place.words) place.words = wordsOf(place);
      if (!place.tiers) place.tiers = tiersOf(place);
      var s = stateOf(place);
      return { key: place.key, name: place.words.name, hold: place.words.hold, tiers: place.tiers, active: s.active, until: s.active ? 0 : s.until,
        waiting: !s.active && now >= s.until, inside: peopleIn(place.rooms, where).length,
        opened: s.active && l && l.chestsOpened ? l.chestsOpened(place.rooms) : 0, built: builtRuns(place) };
    });
    rows.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : a.key < b.key ? -1 : 1; });
    return { rows: rows, finding: !toFind || toFind.length > 0, active: active, of: SETTINGS.activeAtOnce,
      activeMinutes: SETTINGS.activeMs / 60000, restMinutes: SETTINGS.restMs / 60000, leftMinutes: SETTINGS.leftMs / 60000,
      runs: l && l.TIER1_RUNS || 0, off: !ok };
  }
  /* Staff start a place's rest, or open it, at once. Returns its name, or throws with the reason in words. */
  function staffTurn(key, open) {
    var place = Object.prototype.hasOwnProperty.call(placeOfRoom, key) ? placeOfRoom[key] : null;
    if (!ok) throw new Error('Dungeons do not rest on this server now.');
    if (!place || place.key !== key || place.plain) throw new Error('That dungeon is not on the list.');
    if (builtRuns(place)) throw new Error('A built dungeon runs there and keeps its own cooldown.');
    var s = stateOf(place), name = (place.words || wordsOf(place)).name || 'The dungeon';
    if (s.active === open) throw new Error(name + (open ? ' is open already.' : ' is on its cooldown already.'));
    if (open) wake(place, Date.now()); else rest(place, Date.now(), 'staff started its cooldown');
    return name;
  }

  if (g.__thornswoodDungeonRestTimer) { try { clearInterval(g.__thornswoodDungeonRestTimer); } catch (e) { dlog('the last load\'s clock did not stop:', String(e)); } }
  g.__thornswoodDungeonRestTimer = setInterval(function () {
    try { tick(Date.now()); } catch (e) { dlog('tick threw:', String(e)); }
  }, TICK_MS);

  g.__thornswoodDungeonRest = {
    isActive: isActive, isAway: isAway, holdsDown: holdsDown, onDeath: onDeath, notePaid: notePaid, tick: tick, placeFor: placeFor,
    state: function (cell) { var p = placeFor(cell); return p ? Object.assign({}, stateOf(p)) : null; },
    staffRows: staffRows, staffTurn: staffTurn, SETTINGS: SETTINGS, MARK: MARK,
    shutdown: function () { ok = false; try { clearInterval(g.__thornswoodDungeonRestTimer); } catch (e) { /* already stopped */ } }
  };
})();
// ==== end thornswood dungeon rest ====
