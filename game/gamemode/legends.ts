// ==== thornswood legends ====
/*
  A TIER 5 PLACE CLEARED MAKES ITS CLEARERS CHAMPIONS (#8111).

  Patrick's dungeon design, 6 Dec 2026, tier 5 (Legend): "They drop more than
  just good loot. They also drop lore and make adventurers into legends with
  champion's titles, reputation", the rewards should make people famous for
  what they accomplished, and "Once a tier 5 dungeon is completed by a group,
  the location is cleared." Titles until now were only offices
  (docs/systems/offices.md), and there was no reputation at all.

  WHICH PLACES. Every place in game/data/dungeon-tiers.json that has a tier 5:
  the place itself when its own tier is 5 (Labyrinthian and Ysgramor's Tomb
  today), or its tier 5 copy's rooms. Read through the dungeon loot block's
  TIER_PLACES, the same table the door panel and the chests read, so the three
  cannot disagree about where tier 5 is.

  WHEN A PLACE IS CLEARED. Skyrim's own word for it: nothing that fights is
  left standing there. That is every enemy and every animal the server keeps
  in any of the place's tier 5 rooms (the population catalogue, roles enemy
  and animal), the boss among them. It is asked at each death in one of those
  rooms, so the last one down is the clear. A body that is switched off is not
  standing. A place is cleared once: the world keeps it in
  private/legends.json, and a later run there makes nobody a champion.

  WHO CLEARED IT. Every person (a character with a profile) who stands in one
  of the place's tier 5 rooms at that moment, on their feet or down. A death
  with no person in the rooms (a fight between the place's own creatures) is
  not a clear.

  WHAT THEY GET, on the character, because offices and everything else a
  character earns are the character's (Patrick, 16 Oct: "it's character based
  not account based"):
    - the title Champion of <place>, one for each place they cleared;
    - renown, the reputation: RENOWN_PER_LEGEND for each place they cleared.
  Both are kept on the character (LEGEND_PROPERTY), so they go with it when it
  is deleted and nothing else needs to forget them.

  WHERE OTHERS SEE IT (fameOf). The look prompt and Near you on P show the
  titles and the renown under the name. Somebody who does not know the name
  still sees the title: a stranger is still the Champion of Labyrinthian, and
  fame is what strangers know about you (the name itself stays Stranger,
  #7476). The person is told at the clear.

  THE FILE NAMES NOBODY. private/legends.json keeps which places are cleared
  and when, like war.json (world-stage.ts), so a wipe can leave it. Who
  cleared a place is on the characters and in the log line.

  A CLEARED LEGEND CHANGES THE WORLD (#8112). Patrick's design, 6 Dec 2026:
  "There are only ever like 10 active tier 5 dungeons in the world",
  "Permanently change the status of a location", "Whatever happens in these
  dungeons is added to the lore timeline", and "Once a tier 5 dungeon is
  completed by a group, the location is cleared. Another tier 5 dungeon
  opens up."

    OPEN, WAITING AND CLEARED. The tier 5 places stand in a line, the order
    game/data/dungeon-tiers.json lists them. LEGEND_OPEN of them are open at
    once. A place opens when a slot is free and it is the first in the line
    that never opened, and it stays open until it is cleared: the record
    keeps when each opened (opened), so a place added to the table later
    never pushes out one that is open. At the clear the next in line opens,
    in the same write. A place that waits has its tier 5 shut: its door
    shows it sealed and Enter refuses it, and a death there clears nothing.

    THE PLACE STAYS CLEARED. Nothing that fights stands up again in a
    cleared place's tier 5 rooms: holdsDown answers the server's respawn
    (event-handlers.ts mp.onRespawn), and false there keeps the body dead,
    which the engine asks again after a restart (MpActor::RespawnWithDelay
    reads the deadline it kept, then RespawnEvent), so a restart does not
    fill it either. Its chests do not fill again: a chest that paid after
    the clear stays empty (clearedAt, read by the dungeon loot block), so
    the champions still find what the place held, once. Its door still lets
    people in, and says the place was cleared and when.

    THE LORE TIMELINE. Every opening and every clear is a line on the
    timeline, kept in the same record, oldest first, never taken off. It
    names the place, its hold and the date by the game's calendar (the
    engine's TimeService: today's day and month, the year 4E 205 in 2026),
    and how many cleared it, never who. The timeline is also written whole to
    <dataDir>/lore-timeline.json, which the site shows on its world page
    (site/lib/pages.js) and the resources server hands out like online.json.
    When a place is cleared or opens, everybody in the world is told.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  var LEGEND_TIER = 5;
  var RENOWN_PER_LEGEND = 1;
  var LEGEND_PROPERTY = 'thornswoodLegend';
  var FIGHTS = { enemy: true, animal: true };
  // Patrick, 6 Dec 2026: "There are only ever like 10 active tier 5
  // dungeons in the world" (#8112).
  var LEGEND_OPEN = 10;
  var MONTHS = ['Morning Star', "Sun's Dawn", 'First Seed', "Rain's Hand", 'Second Seed', 'Midyear',
    "Sun's Height", 'Last Seed', 'Hearthfire', 'Frostfall', "Sun's Dusk", 'Evening Star'];

  function llog() {
    var a = ['[thornswood legends]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    console.log(a.join(' '));
  }

  /*
    place name -> { name, hold, rooms: { room: true } }, room -> place name,
    and LINE, the place names in the table's order: the line they open in.
  */
  var PLACES = {};
  var ROOM_PLACE = {};
  var LINE = [];
  (function () {
    var loot = g.__thornswoodDungeonLoot;
    var places = (loot && Array.isArray(loot.TIER_PLACES)) ? loot.TIER_PLACES : [];
    for (var i = 0; i < places.length; i++) {
      var p = places[i];
      if (!p || typeof p.name !== 'string' || !p.name) { continue; }
      var rooms = [];
      if (Array.isArray(p.tiers) && Number(p.tiers[0]) === LEGEND_TIER && Array.isArray(p.cells)) {
        rooms = p.cells.slice();
      }
      var copy = p.copies && p.copies[LEGEND_TIER];
      if (copy && copy.cells && typeof copy.cells === 'object') {
        for (var c in copy.cells) {
          if (Object.prototype.hasOwnProperty.call(copy.cells, c)) { rooms.push(copy.cells[c]); }
        }
      }
      if (!rooms.length) { continue; }
      if (PLACES[p.name]) { continue; }
      var row = PLACES[p.name] = { name: p.name, hold: typeof p.hold === 'string' ? p.hold : '', rooms: {} };
      LINE.push(p.name);
      for (var r = 0; r < rooms.length; r++) {
        var key = String(rooms[r]).toLowerCase();
        row.rooms[key] = true;
        ROOM_PLACE[key] = p.name;
      }
    }
  })();

  // ------------------------------------------------------ the world's record --
  function legendsPath() {
    var fs = require('fs');
    var path = require('path');
    var priv = 'private';
    var cfg = mp.getServerSettings();
    if (cfg && cfg.privDir) { priv = String(cfg.privDir); }
    // A folder that cannot be made says so here; the write after it then
    // fails, says so, and clears nobody.
    try { if (!fs.existsSync(priv)) { fs.mkdirSync(priv, { recursive: true }); } }
    catch (e2) { llog('could not make', priv + ':', e2); }
    return path.join(priv, 'legends.json');
  }

  /*
    The record: the cleared places and the opened ones, { name: { at } }
    each, and the timeline, oldest first. A file that cannot be read is left
    as it is and nothing is cleared or opened while it stands, so a place is
    never cleared twice because its record could not be read; the log says
    so. A record from before #8112 has no opened and no timeline: its
    cleared places are kept, and the line fills the open slots from there.
  */
  var readable = true;
  function emptyRecord() { return { cleared: {}, opened: {}, timeline: [] }; }
  function stamps(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { return out; }
    for (var name in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, name)) { continue; }
      var row = raw[name];
      if (row && Number.isSafeInteger(row.at) && row.at > 0) { out[name] = { at: row.at }; }
    }
    return out;
  }
  function readRecord() {
    var fs = require('fs');
    var file = legendsPath();
    var text = null;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (e) {
      if (e && e.code === 'ENOENT') { return emptyRecord(); }
      readable = false;
      llog('could not read', file + ':', (e && e.message) || e, '; no place is cleared until it can be');
      return emptyRecord();
    }
    var raw = null;
    try { raw = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e2) { raw = null; }
    if (!raw || typeof raw !== 'object' || !raw.cleared || typeof raw.cleared !== 'object' || Array.isArray(raw.cleared) ||
        (raw.opened !== undefined && (!raw.opened || typeof raw.opened !== 'object' || Array.isArray(raw.opened))) ||
        (raw.timeline !== undefined && !Array.isArray(raw.timeline))) {
      readable = false;
      llog(file, 'is not readable; no place is cleared until it is, and the file is left as it is');
      return emptyRecord();
    }
    var out = { cleared: stamps(raw.cleared), opened: stamps(raw.opened), timeline: [] };
    var tl = Array.isArray(raw.timeline) ? raw.timeline : [];
    for (var i = 0; i < tl.length; i++) {
      var t = tl[i];
      if (t && Number.isSafeInteger(t.at) && t.at > 0 && typeof t.place === 'string' && t.place &&
          (t.what === 'opened' || t.what === 'cleared')) {
        var row = { at: t.at, what: t.what, place: t.place, hold: typeof t.hold === 'string' ? t.hold : '' };
        if (t.what === 'cleared' && Number.isSafeInteger(t.people) && t.people > 0) { row.people = t.people; }
        out.timeline.push(row);
      }
    }
    return out;
  }
  var record = readRecord();
  var cleared = record.cleared;

  /* Writes the record whole, then renames it in. True when it is on disk. */
  function writeRecord(next) {
    var fs = require('fs');
    var file = legendsPath();
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify({
        version: 1, cleared: next.cleared, opened: next.opened, timeline: next.timeline
      }));
      var fd = fs.openSync(file + '.tmp', 'r+');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(file + '.tmp', file);
    } catch (e) {
      llog('could not write', file + ':', (e && e.message) || e);
      return false;
    }
    record = next;
    cleared = next.cleared;
    writeTimeline(next.timeline);
    return true;
  }

  // ------------------------------------------------------ the lore timeline --
  /* The date by the game's calendar: "7th of Evening Star, 4E 205". */
  function gameDate(ms) {
    var d = new Date(ms);
    var day = d.getUTCDate();
    var tens = day % 100;
    var th = (tens >= 11 && tens <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] || 'th');
    return day + th + ' of ' + MONTHS[d.getUTCMonth()] + ', 4E ' + (d.getUTCFullYear() - 1821);
  }

  /* One timeline entry in words, without its date. */
  function entryLine(t) {
    var where = t.place + (t.hold ? ', in ' + t.hold + ',' : '');
    if (t.what === 'opened') {
      return where + ' opened as a Legend.';
    }
    var who = t.people ? (t.people === 1 ? 'one adventurer' : 'a party of ' + t.people) : 'adventurers';
    return where + ' was cleared by ' + who + ', who became its champions.';
  }

  function dataPath() {
    var fs = require('fs');
    var path = require('path');
    var dir = 'data';
    var cfg = mp.getServerSettings();
    if (cfg && cfg.dataDir) { dir = String(cfg.dataDir); }
    // A folder that cannot be made says so here; the write after it then
    // fails and says so, and the record keeps every entry for the next one.
    try { if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true }); } }
    catch (e2) { llog('could not make', dir + ':', e2); }
    return path.join(dir, 'lore-timeline.json');
  }

  /*
    The timeline as people read it, written whole into the data folder for
    the site's world page: { at, entries: [{ at, date, line }] }, oldest
    first. It names nobody. A write that fails is said in the log; the
    record in private/legends.json still holds every entry, and the next
    write carries them all.
  */
  function writeTimeline(timeline) {
    var fs = require('fs');
    var file = dataPath();
    var entries = timeline.map(function (t) { return { at: t.at, date: gameDate(t.at), line: entryLine(t) }; });
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify({ at: Date.now(), entries: entries }));
      fs.renameSync(file + '.tmp', file);
    } catch (e) {
      llog('could not write the timeline', file + ':', (e && e.message) || e);
    }
  }

  // ------------------------------------------------------------- the line --
  function isOpen(place) { return !!(record.opened[place] && !record.cleared[place]); }

  /*
    Opens the next places in the line into the free slots of next, at now.
    Answers the names it opened.
  */
  function fillOpen(next, now) {
    var open = 0, i;
    for (i = 0; i < LINE.length; i++) {
      if (next.opened[LINE[i]] && !next.cleared[LINE[i]]) { open++; }
    }
    var added = [];
    for (i = 0; i < LINE.length && open < LEGEND_OPEN; i++) {
      var name = LINE[i];
      if (next.opened[name] || next.cleared[name]) { continue; }
      next.opened[name] = { at: now };
      next.timeline.push({ at: now, what: 'opened', place: name, hold: PLACES[name].hold });
      added.push(name);
      open++;
    }
    return added;
  }

  /* Everybody in the world is told one line. */
  function tellEveryone(line) {
    var all = [];
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { all = []; }
    for (var i = 0; i < all.length; i++) {
      try { if (Number(mp.get(all[i], 'profileId')) > 0) { say(all[i], line); } }
      catch (e2) { /* one who left as it was said */ }
    }
  }

  function openedLine(names) {
    return names.map(function (n) { return n + (PLACES[n].hold ? ' in ' + PLACES[n].hold : ''); })
      .join(', ') + (names.length === 1 ? ' has' : ' have') + ' opened as ' + (names.length === 1 ? 'a Legend.' : 'Legends.');
  }

  // At load: the open slots the line can fill are filled, and the timeline
  // file is written from the record, so the site has it from the first start.
  if (readable) {
    var first = JSON.parse(JSON.stringify(record));
    var nowOpened = fillOpen(first, Date.now());
    if (nowOpened.length) {
      if (writeRecord(first)) { llog('opened', nowOpened.join(', ')); }
    } else {
      writeTimeline(record.timeline);
    }
  }

  // ------------------------------------------------------ the character's --
  function readLegend(actorId) {
    var v = null;
    try { v = mp.get(actorId, LEGEND_PROPERTY); } catch (e) { v = null; }
    var out = { titles: [], renown: 0 };
    if (!v || typeof v !== 'object') { return out; }
    var ts = Array.isArray(v.titles) ? v.titles : [];
    for (var i = 0; i < ts.length; i++) {
      var t = ts[i];
      if (t && typeof t.place === 'string' && t.place && Number.isSafeInteger(t.at)) {
        out.titles.push({ place: t.place, at: t.at });
      }
    }
    out.renown = Number.isSafeInteger(v.renown) && v.renown > 0 ? v.renown : 0;
    return out;
  }

  function titleOf(place) { return 'Champion of ' + place; }

  /*
    What others are shown about this character: '' for somebody with no
    title and no renown. One line, so the look prompt and Near you draw the
    same words.
  */
  function fameOf(actorId) {
    var rec = readLegend(actorId);
    if (!rec.titles.length && !rec.renown) { return ''; }
    var names = rec.titles.map(function (t) { return titleOf(t.place); });
    var line = names.join(', ');
    if (rec.renown) { line += (line ? '. ' : '') + 'Renown ' + rec.renown; }
    return line;
  }

  // ------------------------------------------------------------ the clear --
  var fighters = null;
  /* room -> the catalogue refs that fight there, read once. */
  function fightersIn(room) {
    if (!fighters) {
      fighters = {};
      var data = null;
      try { data = (typeof NPC_POPULATION_DATA !== 'undefined') ? NPC_POPULATION_DATA : null; } catch (e) { data = null; }
      if (!data && g.NPC_POPULATION_DATA) { data = g.NPC_POPULATION_DATA; }
      var keep = (data && Array.isArray(data.keep)) ? data.keep : [];
      for (var i = 0; i < keep.length; i++) {
        var row = keep[i];
        if (!row || !row[0] || !FIGHTS[row[6]]) { continue; }
        var key = String(row[2] || '').toLowerCase();
        if (!ROOM_PLACE[key]) { continue; }
        (fighters[key] = fighters[key] || []).push(String(row[0]));
      }
    }
    return fighters[room] || [];
  }

  /* True while anything that fights is on its feet in the place's rooms. */
  function anyStanding(place, downNow) {
    for (var room in PLACES[place].rooms) {
      if (!Object.prototype.hasOwnProperty.call(PLACES[place].rooms, room)) { continue; }
      var refs = fightersIn(room);
      for (var i = 0; i < refs.length; i++) {
        var id = 0, state = null;
        try { id = Number(mp.getIdFromDesc(refs[i])) || 0; } catch (e) { id = 0; }
        if (!id || id === downNow) { continue; }
        try { state = mp.getNpcAIState(id); } catch (e2) { state = null; }
        // A state the server cannot read is not known to be down.
        if (!state) { return true; }
        if (state.isDisabled) { continue; }
        if (!state.isDead) { return true; }
      }
    }
    return false;
  }

  function roomOf(actorId) {
    try { return String(mp.get(actorId, 'worldOrCellDesc') || '').toLowerCase(); } catch (e) { return ''; }
  }

  /* The people in the place's rooms now. */
  function peopleIn(place) {
    var all = [];
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { all = []; }
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var pid = 0;
      try { pid = Number(mp.get(all[i], 'profileId')) || 0; } catch (e2) { pid = 0; }
      if (pid > 0 && PLACES[place].rooms[roomOf(all[i])]) { out.push(all[i]); }
    }
    return out;
  }

  /*
    Called at every death (event-handlers.ts). Answers the place it cleared,
    or ''.
  */
  function onDeath(actorId) {
    if (!actorId || !readable) { return ''; }
    var place = ROOM_PLACE[roomOf(actorId)];
    // A place that waits in the line, or one already cleared, is cleared by nobody (#8112).
    if (!place || !isOpen(place)) { return ''; }
    try { if (Number(mp.get(actorId, 'profileId')) > 0) { return ''; } } catch (e) { return ''; }
    if (anyStanding(place, actorId)) { return ''; }
    var champions = peopleIn(place);
    if (!champions.length) { return ''; }
    var now = Date.now();
    var next = JSON.parse(JSON.stringify(record));
    next.cleared[place] = { at: now };
    next.timeline.push({ at: now, what: 'cleared', place: place, hold: PLACES[place].hold, people: champions.length });
    // The next in the line opens in the same write (#8112).
    var opened = fillOpen(next, now);
    // The world's record first: a place whose clear could not be kept makes
    // nobody a champion, so it is never given out twice.
    if (!writeRecord(next)) { return ''; }
    for (var i = 0; i < champions.length; i++) {
      var who = champions[i];
      var rec = readLegend(who);
      rec.titles.push({ place: place, at: now });
      rec.renown += RENOWN_PER_LEGEND;
      try { mp.set(who, LEGEND_PROPERTY, rec); }
      catch (e3) { llog('could not give', who.toString(16), 'the title of', place + ':', e3); continue; }
      say(who, place + ' is cleared. You are ' + titleOf(place) + ', and your renown is ' + rec.renown + '.');
    }
    llog(place, 'cleared by', champions.length, champions.length === 1 ? 'person:' : 'people:',
         champions.map(function (a) { return a.toString(16); }).join(' '));
    // The world hears of it (#8112).
    tellEveryone('Word spreads: ' + entryLine(next.timeline[next.timeline.length - (opened.length + 1)]) +
      (opened.length ? ' ' + openedLine(opened) : ''));
    if (opened.length) { llog('opened', opened.join(', '), 'in its place'); }
    return place;
  }

  // ------------------------------------------- what the rest of the world asks --
  function placeOfRoom(room) { return ROOM_PLACE[String(room || '').toLowerCase()] || ''; }

  /*
    Where a tier 5 place stands, for its door: 'open', 'waiting' or
    'cleared', and when it was cleared (the date in words). '' for a name
    that is not a tier 5 place.
  */
  function standing(place) {
    if (!PLACES[place]) { return { state: '' }; }
    if (record.cleared[place]) { return { state: 'cleared', at: record.cleared[place].at, date: gameDate(record.cleared[place].at) }; }
    if (isOpen(place)) { return { state: 'open' }; }
    return { state: 'waiting' };
  }

  /*
    When the room's place was cleared, or 0: a room that is not in a cleared
    tier 5 place. The dungeon loot block asks it, so a chest that paid after
    the clear stays empty.
  */
  function clearedAt(room) {
    var place = placeOfRoom(room);
    return place && record.cleared[place] ? record.cleared[place].at : 0;
  }

  /*
    True for something that is not a person in a cleared place's tier 5
    rooms: it stays down (mp.onRespawn in event-handlers.ts).
  */
  function holdsDown(actorId) {
    if (!actorId) { return false; }
    try { if (Number(mp.get(actorId, 'profileId')) > 0) { return false; } } catch (e) { return false; }
    return clearedAt(roomOf(actorId)) > 0;
  }

  try {
    mp.makeProperty(LEGEND_PROPERTY, {
      // Read by the server only; others are shown fameOf on the look prompt.
      isVisibleByOwner: false,
      isVisibleByNeighbors: false,
      updateOwner: '',
      updateNeighbor: ''
    });
  } catch (e) {
    // Already made by a previous load.
  }

  g.__thornswoodLegends = {
    onDeath: onDeath, fameOf: fameOf, titleOf: titleOf,
    places: function () { return Object.keys(PLACES); },
    cleared: function () { return JSON.parse(JSON.stringify(cleared)); },
    opened: function () { return JSON.parse(JSON.stringify(record.opened)); },
    timeline: function () { return JSON.parse(JSON.stringify(record.timeline)); },
    standing: standing, clearedAt: clearedAt, holdsDown: holdsDown, placeOfRoom: placeOfRoom,
    isOpen: isOpen, gameDate: gameDate, entryLine: entryLine, LEGEND_OPEN: LEGEND_OPEN,
    LEGEND_PROPERTY: LEGEND_PROPERTY, RENOWN_PER_LEGEND: RENOWN_PER_LEGEND
  };
})();
// ==== end thornswood legends ====
