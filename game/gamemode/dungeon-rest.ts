// ==== thornswood dungeon rest ====
/*
  A DUNGEON IS ACTIVE FOR A WHILE, THEN RESTS AS A PLAIN CAVE (#9570).

  Patrick, 20 Dec 2026, answering #9518: a dungeon is active for a while,
  then cools down. While active it has its enemies and loot, and the door
  panel shows. Resting, it is a normal cave: its ore and ingredients, no
  enemies, empty chests, and no panel.
    - The clock to resting stands still while people are inside.
    - It rests once people clear it of every enemy and its loot, or a few
      minutes after the last one leaves with things left behind.
    - Its enemies and loot come back when it turns active again.

  A PLACE is every room a dungeon has: the rooms the door table joins
  (dungeon-entry.ts, placeOf), and for a place with a pick of tiers all its
  tiers' copies too (dungeon-tiers.json), so its copies rest with it. Its
  name here is its first room. Every room the dungeon loot block gives a
  tier is a place's room; the places are found a few rooms a tick, because
  finding one reads its doors.

  THE CLOCK. A place starts active with up to rest.activeMinutes left, each
  place at its own point of the clock so they do not all rest at once. The
  clock runs only while nobody is inside. At nothing left the place rests
  for rest.restMinutes, and then turns active again as soon as nobody is
  inside, with a full clock. The minutes are staff settings in
  game/data/dungeon-tiers.json ("rest"), never code.

  CLEARED. A place is cleared when every enemy in it is dead and its end
  chest has paid this time round; it rests at once. A place whose end chest
  has not paid, or that has none, rests rest.leftMinutes after the last
  person leaves it. Nobody inside, nobody has been: the clock alone.

  RESTING. Every enemy the population catalogue keeps in its rooms is
  switched off, dead or alive, with a private mark saying whether it was off
  already, and its chests pay nothing (dungeon-loot.ts asks here first).
  Ore, plants and anything else of the world stand as they were. The door
  opens as any door does (dungeon-entry.ts asks here first).

  ACTIVE AGAIN. Each enemy that was switched off here comes back where the
  catalogue puts it, alive, and as it was before (on or off); the chests the
  loot block remembers for its rooms are forgotten, so they pay again.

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
    if (!r || !whole(r.activeMinutes, 1, 1440) || !whole(r.restMinutes, 1, 1440) || !whole(r.leftMinutes, 1, 120)) {
      throw new Error('dungeon-tiers.json needs rest: activeMinutes and restMinutes 1 to 1440, leftMinutes 1 to 120');
    }
    return { activeMs: r.activeMinutes * 60000, restMs: r.restMinutes * 60000, leftMs: r.leftMinutes * 60000 };
  })();

  function entry() { return g.__thornswoodDungeonEntry || null; }
  function loot() { return g.__thornswoodDungeonLoot || null; }

  /* The enemies the catalogue keeps, by room: lower-case cell to [{ref, cell, pos}]. */
  var enemiesByRoom = null;
  function enemiesIn(room) {
    if (!enemiesByRoom) {
      enemiesByRoom = {};
      var data = null;
      try { data = typeof NPC_POPULATION_DATA !== 'undefined' ? NPC_POPULATION_DATA : g.NPC_POPULATION_DATA; } catch (e) { data = g.NPC_POPULATION_DATA; }
      var keep = (data && data.keep) || [];
      for (var i = 0; i < keep.length; i++) {
        var row = keep[i];
        if (!row || row[6] !== 'enemy' || typeof row[0] !== 'string' || typeof row[2] !== 'string' || !Array.isArray(row[3])) continue;
        var c = lower(row[2]);
        (enemiesByRoom[c] = enemiesByRoom[c] || []).push({ ref: row[0], cell: row[2], pos: row[3].slice() });
      }
    }
    return enemiesByRoom[lower(room)] || [];
  }

  /* Every room with a tier: the loot block's table. */
  function tieredRooms() {
    var l = loot(), out = [];
    if (l && typeof l.tieredCells === 'function') out = l.tieredCells();
    return out.map(lower);
  }

  /* The place a room is in: { key, rooms: {cell: true} }, or null when it has no tier. */
  var placeOfRoom = {};
  var tierPlaceOf = null;
  function tierPlaceRooms(room) {
    if (!tierPlaceOf) {
      tierPlaceOf = {};
      var l = loot(), places = (l && l.TIER_PLACES) || [];
      places.forEach(function (p) {
        var rooms = {};
        (p.cells || []).forEach(function (c) { rooms[lower(c)] = true; });
        Object.keys(p.copies || {}).forEach(function (t) {
          var cells = (p.copies[t] && p.copies[t].cells) || {};
          Object.keys(cells).forEach(function (c) { rooms[lower(cells[c])] = true; });
        });
        Object.keys(rooms).forEach(function (c) { tierPlaceOf[c] = rooms; });
      });
    }
    return tierPlaceOf[lower(room)] || null;
  }
  function placeFor(room) {
    room = lower(room);
    if (Object.prototype.hasOwnProperty.call(placeOfRoom, room)) return placeOfRoom[room];
    var rooms = tierPlaceRooms(room), e = entry();
    if (!rooms && e && typeof e.tierOfCell === 'function' && e.tierOfCell(room)) rooms = e.placeOf(room);
    if (!rooms || !Object.keys(rooms).length) { placeOfRoom[room] = null; return null; }
    var place = { key: Object.keys(rooms).sort()[0], rooms: rooms };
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
  // The places whose end chest has paid while active: a death reads nothing unless one has.
  var endPaid = {};
  function validPlace(p) {
    return p && typeof p.active === 'boolean' && Number.isSafeInteger(p.left) && p.left >= 0 &&
      Number.isSafeInteger(p.until) && p.until >= 0 && typeof p.visited === 'boolean' &&
      Number.isSafeInteger(p.lastOut) && p.lastOut >= 0 && typeof p.endPaid === 'boolean';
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
      Object.keys(places).forEach(function (k) { if (places[k].active && places[k].endPaid) endPaid[k] = true; });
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
      s = places[place.key] = { active: true, left: 1 + (h % SETTINGS.activeMs), until: 0, visited: false, lastOut: 0, endPaid: false };
    }
    return s;
  }

  // ------------------------------------------------------- rest and wake --
  function eachEnemy(place, fn) {
    Object.keys(place.rooms).forEach(function (c) {
      enemiesIn(c).forEach(function (row) {
        var id = 0;
        try { id = mp.getIdFromDesc(row.ref); } catch (e) { id = 0; }
        if (id) fn(id, row);
      });
    });
  }
  function rest(place, now, why) {
    var s = stateOf(place);
    eachEnemy(place, function (id) {
      try {
        if (mp.get(id, MARK)) return;
        mp.set(id, MARK, { off: mp.get(id, 'isDisabled') === true });
        mp.set(id, 'isDisabled', true);
      } catch (e) { dlog('could not switch off', Number(id).toString(16) + ':', String(e)); }
    });
    s.active = false; s.until = now + SETTINGS.restMs; s.left = 0; s.visited = false; s.lastOut = 0; s.endPaid = false;
    delete endPaid[place.key];
    save(now);
    dlog(place.key, 'rests:', why);
  }
  function wake(place, now) {
    var s = stateOf(place);
    eachEnemy(place, function (id, row) {
      try {
        var mark = mp.get(id, MARK);
        if (!mark) return;
        if (mp.get(id, 'isDead') === true) {
          mp.set(id, 'isDead', false);
          mp.set(id, 'locationalData', { cellOrWorldDesc: row.cell, pos: row.pos.slice(), rot: [0, 0, 0] });
        }
        mp.set(id, 'isDisabled', mark.off === true);
        mp.set(id, MARK, null);
      } catch (e) { dlog('could not bring back', Number(id).toString(16) + ':', String(e)); }
    });
    var l = loot();
    if (l && typeof l.forgetChests === 'function') l.forgetChests(place.rooms);
    s.active = true; s.left = SETTINGS.activeMs; s.until = 0; s.visited = false; s.lastOut = 0; s.endPaid = false;
    delete endPaid[place.key];
    save(now);
    dlog(place.key, 'is active again');
  }

  // ------------------------------------------------------------ the tick --
  var toFind = null, lastTick = 0;
  function tick(now) {
    if (!ok) return;
    if (!toFind) toFind = tieredRooms();
    for (var n = 0; n < FIND_PER_TICK && toFind.length; n++) {
      var room = toFind.pop();
      if (!Object.prototype.hasOwnProperty.call(placeOfRoom, room)) { var p = placeFor(room); if (p) stateOf(p); }
    }
    var dt = lastTick ? Math.max(0, now - lastTick) : 0;
    lastTick = now;
    var occupied = {}, online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      var cell = '';
      try { cell = lower(mp.get(online[i], 'worldOrCellDesc')); } catch (e2) { continue; }
      var at = Object.prototype.hasOwnProperty.call(placeOfRoom, cell) ? placeOfRoom[cell] : placeFor(cell);
      if (at) occupied[at.key] = at;
    }
    var changed = false, seen = {};
    Object.keys(placeOfRoom).forEach(function (c) {
      var place = placeOfRoom[c];
      if (!place || seen[place.key]) return;
      seen[place.key] = true;
      var s = stateOf(place), here = !!occupied[place.key];
      if (s.active) {
        if (here) { if (!s.visited || s.lastOut) changed = true; s.visited = true; s.lastOut = 0; return; }
        if (s.visited && !s.lastOut) { s.lastOut = now; changed = true; }
        s.left = Math.max(0, s.left - dt);
        if (builtRuns(place)) return;
        if (s.visited && now - s.lastOut >= SETTINGS.leftMs) rest(place, now, 'the last one left ' + Math.round((now - s.lastOut) / 60000) + ' minutes ago');
        else if (s.left <= 0) rest(place, now, 'its clock ran out');
      } else if (!here && now >= s.until) {
        wake(place, now);
      }
    });
    if (changed || now - lastSave >= SAVE_EVERY_MS) save(now);
  }

  // ---------------------------------------------------- what others ask --
  /* Whether a room's dungeon is active. A room with no tier, or one not found yet, is. */
  function isActive(cell) {
    if (!ok) return true;
    var place = placeFor(cell);
    if (!place) return true;
    var s = places[place.key];
    return !s || s.active;
  }
  /* A death in a room: when it leaves the place with no enemy standing and its end chest paid, it rests. */
  function onDeath(actorId) {
    if (!ok) return;
    var any = false;
    for (var k in endPaid) { if (Object.prototype.hasOwnProperty.call(endPaid, k)) { any = true; break; } }
    if (!any) return;
    var cell = '';
    try { cell = mp.get(actorId, 'worldOrCellDesc'); } catch (e) { return; }
    var place = placeFor(cell);
    if (!place) return;
    var s = stateOf(place);
    if (s.active && s.endPaid) cleared(place);
  }
  /* The loot block paid a chest in a room; boss says it was the end chest. */
  function notePaid(cell, boss) {
    if (!ok || !boss) return;
    var place = placeFor(cell);
    if (!place) return;
    var s = stateOf(place);
    if (!s.active) return;
    s.endPaid = true;
    endPaid[place.key] = true;
    save(Date.now());
    cleared(place);
  }
  function cleared(place) {
    if (builtRuns(place)) return;
    var standing = 0;
    eachEnemy(place, function (id) {
      try { if (mp.get(id, 'isDead') !== true && mp.get(id, 'isDisabled') !== true) standing++; } catch (e) { /* not read: not standing */ }
    });
    if (!standing) rest(place, Date.now(), 'it was cleared');
  }

  // ------------------------------------------------------- what staff see --
  /* The name and hold of a place: the table's for one with a pick of tiers, else its first named room's. */
  function wordsOf(place) {
    var l = loot(), named = ((l && l.TIER_PLACES) || []).filter(function (p) {
      return (p.cells || []).some(function (c) { return place.rooms[lower(c)]; });
    })[0];
    if (named) return { name: named.name, hold: String(named.hold || '').replace(/^the /, 'The ') };
    var out = { name: '', hold: '' };
    Object.keys(place.rooms).sort().forEach(function (c) {
      if (!out.name) { try { out.name = g.__thornswoodPlaceName ? String(g.__thornswoodPlaceName(c) || '') : ''; } catch (e) { out.name = ''; } }
      if (!out.hold && typeof holdAt === 'function') { try { out.hold = holdAt({ desc: c, pos: [0, 0, 0] }) || ''; } catch (e2) { out.hold = ''; } }
    });
    return out;
  }
  function tiersOf(place) {
    var l = loot(), tiers = {};
    Object.keys(place.rooms).forEach(function (c) { var t = l && l.tierOf ? Number(l.tierOf(c)) || 0 : 0; if (t) tiers[t] = true; });
    return Object.keys(tiers).map(Number).sort();
  }
  /* Every place found so far, by name. built: a built dungeon runs its rooms, and keeps its own cooldown. */
  function staffRows() {
    var seen = {}, rows = [], inside = {}, l = loot(), online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    online.forEach(function (id) {
      var at = null;
      try { at = placeOfRoom[lower(mp.get(id, 'worldOrCellDesc'))]; } catch (e2) { at = null; }
      if (at) inside[at.key] = (inside[at.key] || 0) + 1;
    });
    Object.keys(placeOfRoom).forEach(function (c) {
      var place = placeOfRoom[c];
      if (!place || seen[place.key]) return;
      seen[place.key] = true;
      if (!place.words) { place.words = wordsOf(place); place.tiers = tiersOf(place); }
      var s = stateOf(place);
      rows.push({ key: place.key, name: place.words.name, hold: place.words.hold, tiers: place.tiers, active: s.active, until: s.active ? 0 : s.until,
        inside: inside[place.key] || 0, opened: s.active && l && l.chestsOpened ? l.chestsOpened(place.rooms) : 0, built: builtRuns(place) });
    });
    rows.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : a.key < b.key ? -1 : 1; });
    return { rows: rows, finding: !toFind || toFind.length > 0, activeMinutes: SETTINGS.activeMs / 60000, restMinutes: SETTINGS.restMs / 60000, leftMinutes: SETTINGS.leftMs / 60000,
      runs: l && l.TIER1_RUNS || 0, chestMinutes: l && l.RETURN_MIN || null, off: !ok };
  }
  /* Staff start a place's rest, or open it, at once. Returns its name, or throws with the reason in words. */
  function staffTurn(key, open) {
    var place = Object.prototype.hasOwnProperty.call(placeOfRoom, key) ? placeOfRoom[key] : null;
    if (!ok) throw new Error('Dungeons do not rest on this server now.');
    if (!place || place.key !== key) throw new Error('That dungeon is not on the list.');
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
    isActive: isActive, onDeath: onDeath, notePaid: notePaid, tick: tick, placeFor: placeFor,
    state: function (cell) { var p = placeFor(cell); return p ? Object.assign({}, stateOf(p)) : null; },
    staffRows: staffRows, staffTurn: staffTurn, SETTINGS: SETTINGS, MARK: MARK,
    shutdown: function () { ok = false; try { clearInterval(g.__thornswoodDungeonRestTimer); } catch (e) { /* already stopped */ } }
  };
})();
// ==== end thornswood dungeon rest ====
