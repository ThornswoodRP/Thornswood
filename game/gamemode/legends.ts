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
  today), or its tier 5 copy's rooms, Morokei's chamber among them (#9540). Read through the dungeon loot block's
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
    - renown, the reputation: RENOWN_PER_LEGEND for each place they cleared,
      and what other deeds gave (addRenown): a faction's relic brought back to
      it (dungeon-loot.ts, relicsTraded) is the first. Renown is worked out
      from the titles and the deeds, never kept as a sum of its own.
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

    THINGS THERE IS ONE OF. The dungeon loot block writes two more kinds of
    line (note): a one-of-a-kind thing is lost again, when whoever had it
    stayed away or was deleted, and a faction's relic was brought back to it.
    Neither says who.

  A LEGEND CLEARED MORE THAN ONCE (#9577). Patrick, 27 Dec 2026, his answer B
  on the page: Sleeping Tree Camp takes three clears, 24 hours apart, and is
  then closed for good, as its designer wrote it. A row of
  game/data/dungeon-tiers.json says so under legend: clears, how many it
  takes, and hours, how long it rests after each but the last.
    - A clear before the last makes champions and is told to the world and
      written on the timeline. The place is not cleared yet: it keeps its
      place among the ten open, nobody takes it as a base, and runs in the
      record keeps how many clears it had and when the last one was.
    - While it rests its tier 5 is as a cleared place's: nothing stands up,
      no chest fills, and a death there clears nothing. Its door lets nobody
      in, so nobody is there when it fills.
    - It fills at the first look (FILL_MS) after its hours are over with
      nobody in its rooms: its fighters stand where the catalogue puts them,
      its chests fill and its puzzles are shut again. A restart in between
      changes nothing, since the record says when.
    - The last clear is the clear above, for good.
  A row may name the title its champions get (legend.title), in place of
  Champion of <place>. A title is had once: whoever clears the same place
  again is told so and gains no second title and no more renown for it.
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
  // How often the places that rest between clears are looked at (#9577).
  var FILL_MS = 60000;
  var MONTHS = ['Morning Star', "Sun's Dawn", 'First Seed', "Rain's Hand", 'Second Seed', 'Midyear',
    "Sun's Height", 'Last Seed', 'Hearthfire', 'Frostfall', "Sun's Dusk", 'Evening Star'];

  function llog() {
    var a = ['[thornswood legends]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    console.log(a.join(' '));
  }

  /*
    place name -> { name, hold, rooms: { room: true }, factions, clears, restMs, title }, room -> place name,
    and LINE, the place names in the table's order: the line they open in.
  */
  var PLACES = {};
  var ROOM_PLACE = {};
  var LINE = [];
  /*
    A faction's Legend that is a tier copy (#9587): its lower tiers are the
    place's own rooms, open to everybody, and the base is its tier 5 copy,
    which no door of its own leads into. Room of the lower tiers -> the place,
    so the property block finds the base behind the one door (baseBehind).
  */
  var BEHIND = {};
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
        // A worldspace that tier has to itself: Morokei's chamber (#9540).
        rooms = rooms.concat(Object.keys(copy.shared || {}));
      }
      if (!rooms.length) { continue; }
      if (PLACES[p.name]) { continue; }
      var row = PLACES[p.name] = { name: p.name, hold: typeof p.hold === 'string' ? p.hold : '', rooms: {}, factions: [],
        clears: 1, restMs: 0, title: '' };
      // A Legend cleared more than once, and its own title (#9577).
      var own = p.legend;
      if (own && Number.isSafeInteger(own.clears) && own.clears > 1 && Number.isSafeInteger(own.hours) && own.hours > 0) {
        row.clears = own.clears;
        row.restMs = own.hours * 3600000;
      }
      if (own && typeof own.title === 'string' && /^[^\n]{1,64}$/.test(own.title)) { row.title = own.title; }
      // A faction's Legend (#8110): the factions that may fight for it, by
      // the name of their member role in Discord.
      var fs0 = Array.isArray(p.factions) ? p.factions : [];
      for (var f = 0; f < fs0.length; f++) {
        if (typeof fs0[f] === 'string' && /^[^\n]{1,96}$/.test(fs0[f]) && row.factions.indexOf(fs0[f]) < 0) { row.factions.push(fs0[f]); }
      }
      LINE.push(p.name);
      // Each room by its lower-cased form, to the form the table writes it in.
      for (var r = 0; r < rooms.length; r++) {
        var key = String(rooms[r]).toLowerCase();
        row.rooms[key] = String(rooms[r]);
        ROOM_PLACE[key] = p.name;
      }
      if (row.factions.length && copy && Array.isArray(p.cells)) {
        for (var b = 0; b < p.cells.length; b++) { BEHIND[String(p.cells[b]).toLowerCase()] = p.name; }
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
    each, the places cleared but not for the last time (runs, #9577), and the
    timeline, oldest first. A file that cannot be read is left
    as it is and nothing is cleared or opened while it stands, so a place is
    never cleared twice because its record could not be read; the log says
    so. A record from before #8112 has no opened and no timeline: its
    cleared places are kept, and the line fills the open slots from there.
  */
  var readable = true;
  // The timeline's lines about a one-of-a-kind thing (note).
  var OF_THINGS = { lost: true, returned: true };
  function soundName(v) { return typeof v === 'string' && /^[^\n]{1,96}$/.test(v); }
  function emptyRecord() { return { cleared: {}, opened: {}, runs: {}, timeline: [] }; }
  function stamps(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) { return out; }
    for (var name in raw) {
      if (!Object.prototype.hasOwnProperty.call(raw, name)) { continue; }
      var row = raw[name];
      if (row && Number.isSafeInteger(row.at) && row.at > 0) {
        out[name] = { at: row.at };
        // The faction that took a faction's Legend as its base (#8110).
        if (typeof row.faction === 'string' && /^[^\n]{1,96}$/.test(row.faction)) { out[name].faction = row.faction; }
      }
    }
    return out;
  }
  /* { name: { at, count, filled } }: the clears before a place's last, and whether it has filled since. */
  function runsIn(raw) {
    var out = stamps(raw);
    for (var name in out) {
      if (!Object.prototype.hasOwnProperty.call(out, name)) { continue; }
      if (!Number.isSafeInteger(raw[name].count) || raw[name].count < 1) { delete out[name]; continue; }
      out[name].count = raw[name].count;
      out[name].filled = raw[name].filled === true;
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
        (raw.runs !== undefined && (!raw.runs || typeof raw.runs !== 'object' || Array.isArray(raw.runs))) ||
        (raw.timeline !== undefined && !Array.isArray(raw.timeline))) {
      readable = false;
      llog(file, 'is not readable; no place is cleared until it is, and the file is left as it is');
      return emptyRecord();
    }
    var out = { cleared: stamps(raw.cleared), opened: stamps(raw.opened), runs: runsIn(raw.runs), timeline: [] };
    var tl = Array.isArray(raw.timeline) ? raw.timeline : [];
    for (var i = 0; i < tl.length; i++) {
      var t = tl[i];
      if (t && Number.isSafeInteger(t.at) && t.at > 0 && typeof t.place === 'string' && t.place &&
          (t.what === 'opened' || t.what === 'cleared' || (OF_THINGS[t.what] && soundName(t.item)))) {
        var row = { at: t.at, what: t.what, place: t.place, hold: typeof t.hold === 'string' ? t.hold : '' };
        if (OF_THINGS[t.what]) {
          row.item = t.item;
          if (soundName(t.faction)) { row.faction = t.faction; }
        }
        if (t.what === 'cleared' && Number.isSafeInteger(t.people) && t.people > 0) { row.people = t.people; }
        if (t.what === 'cleared' && typeof t.faction === 'string' && /^[^\n]{1,96}$/.test(t.faction)) { row.faction = t.faction; }
        if (t.what === 'cleared' && Number.isSafeInteger(t.run) && t.run > 0 && Number.isSafeInteger(t.of) && t.of >= t.run) {
          row.run = t.run;
          row.of = t.of;
        }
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
        version: 1, cleared: next.cleared, opened: next.opened, runs: next.runs, timeline: next.timeline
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
    if (t.what === 'lost') { return t.item + ' is lost again. It was first found in ' + t.place + (t.hold ? ', in ' + t.hold : '') + '.'; }
    if (t.what === 'returned') { return t.item + ' was brought back to ' + theFaction(t.faction || '') + '.'; }
    var who = t.people ? (t.people === 1 ? 'one adventurer' : 'a party of ' + t.people) : 'adventurers';
    if (t.run && t.run < t.of) {
      return where + ' was cleared by ' + who + ', who became its champions. That is clear ' + t.run + ' of ' + t.of +
        ', and it will fill again.';
    }
    if (t.faction) {
      return where + ' was cleared by ' + who + ' of ' + theFaction(t.faction) + ', who took it as their base.';
    }
    return where + ' was cleared by ' + who + ', who became its champions.' +
      (t.of > 1 ? ' That was its last clear, and it is closed for good.' : '');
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

  /*
    One line about a one-of-a-kind thing (dungeon-loot.ts): { what: 'lost' or
    'returned', item, place, faction }. Kept like an opening or a clear, and
    everybody in the world is told. True when it is on disk.
  */
  function note(row) {
    if (!readable || !row || !OF_THINGS[row.what] || !soundName(row.item) || !row.place ||
        (row.what === 'returned' && !soundName(row.faction))) { return false; }
    var next = JSON.parse(JSON.stringify(record));
    var line = { at: Date.now(), what: row.what, place: String(row.place),
                 hold: PLACES[row.place] ? PLACES[row.place].hold : '', item: row.item };
    if (row.what === 'returned') { line.faction = row.faction; }
    next.timeline.push(line);
    if (!writeRecord(next)) { return false; }
    tellEveryone('Word spreads: ' + entryLine(line));
    return true;
  }

  // ------------------------------------------------------------- the line --
  function isOpen(place) { return !!(record.opened[place] && !record.cleared[place]); }
  /* Whether the place was cleared, not for the last time, and has not filled since (#9577). */
  function resting(place) { return isOpen(place) && !!record.runs[place] && !record.runs[place].filled; }

  /*
    Whether staff shut its dungeon down (dungeon-rest.ts). It takes no slot
    then: an open one gives its slot to the next in the line, and one that
    waits is passed over. Opened again, it is open beside the others, and the
    next clear opens nothing while there are ten without it.
  */
  function shutDown(name) {
    var rest = g.__thornswoodDungeonRest;
    return !!(rest && rest.isShut && Object.keys(PLACES[name].rooms).some(function (room) { return rest.isShut(room); }));
  }

  /*
    Opens the next places in the line into the free slots of next, at now.
    Answers the names it opened.
  */
  function fillOpen(next, now) {
    var open = 0, i;
    for (i = 0; i < LINE.length; i++) {
      if (next.opened[LINE[i]] && !next.cleared[LINE[i]] && !shutDown(LINE[i])) { open++; }
    }
    var added = [];
    for (i = 0; i < LINE.length && open < LEGEND_OPEN; i++) {
      var name = LINE[i];
      if (next.opened[name] || next.cleared[name] || shutDown(name)) { continue; }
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

  /* Staff shut a dungeon down (dungeon-rest.ts): the slots that frees go to the next in the line. */
  function fillSlots() {
    if (!readable) { return; }
    var next = JSON.parse(JSON.stringify(record)), opened = fillOpen(next, Date.now());
    if (!opened.length || !writeRecord(next)) { return; }
    tellEveryone('Word spreads: ' + openedLine(opened));
    llog('opened', opened.join(', '), 'for one that is shut down');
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
    var out = { titles: [], deeds: 0 };
    if (!v || typeof v !== 'object') { return out; }
    var ts = Array.isArray(v.titles) ? v.titles : [];
    for (var i = 0; i < ts.length; i++) {
      var t = ts[i];
      if (t && typeof t.place === 'string' && t.place && Number.isSafeInteger(t.at)) {
        var kept = { place: t.place, at: t.at };
        if (typeof t.title === 'string' && /^[^\n]{1,64}$/.test(t.title)) { kept.title = t.title; }
        out.titles.push(kept);
      }
    }
    out.deeds = Number.isSafeInteger(v.deeds) && v.deeds > 0 ? v.deeds : 0;
    return out;
  }

  /* Their renown: every place they cleared, and what other deeds gave. A world event's title carries none (grant). */
  function renownOf(rec) { return rec.titles.filter(function (t) { return !t.title; }).length * RENOWN_PER_LEGEND + rec.deeds; }

  /* Renown for a deed that is no Legend's clear. Answers what they have now, or 0 when it could not be kept. */
  function addRenown(actorId, n) {
    if (!actorId || !Number.isSafeInteger(n) || n <= 0) { return 0; }
    var rec = readLegend(actorId);
    rec.deeds += n;
    try { mp.set(actorId, LEGEND_PROPERTY, rec); }
    catch (e) {
      delete held[actorId];
      llog('could not give', actorId.toString(16), n, 'renown:', e);
      return 0;
    }
    held[actorId] = lineOf(rec);
    return renownOf(rec);
  }

  function titleOf(place) { return (PLACES[place] && PLACES[place].title) || 'Champion of ' + place; }

  /*
    What others are shown about this character: '' for somebody with no
    title and no renown. One line, so the look prompt and Near you draw the
    same words.
  */
  function lineOf(rec) {
    var renown = renownOf(rec);
    if (!rec.titles.length && !renown) { return ''; }
    var names = rec.titles.map(function (t) { return t.title || titleOf(t.place); });
    var line = names.join(', ');
    if (renown) { line += (line ? '. ' : '') + 'Renown ' + renown; }
    return line;
  }

  /*
    What others see, held per character after its first read. The near list
    asks it of every person each pass, and this block is the only one that
    sets LEGEND_PROPERTY (the harness holds that), so the record changes only
    where the clear below changes what is held too. An id is never handed to
    a second character while the server runs, so a held line is never
    somebody else's.
  */
  var held = {};
  function fameOf(actorId) {
    if (Object.prototype.hasOwnProperty.call(held, actorId)) { return held[actorId]; }
    var line = lineOf(readLegend(actorId));
    held[actorId] = line;
    return line;
  }

  /*
    A title a world event's ending gives (#9581, event-story.ts), kept and
    shown beside the champion's titles and with no renown, since no place was
    cleared as a Legend. Had once. True when the character has it now.
  */
  function grant(actorId, place, title) {
    if (typeof title !== 'string' || !/^[^\n]{1,64}$/.test(title)) { return false; }
    var rec = readLegend(actorId);
    if (rec.titles.some(function (t) { return t.title === title; })) { return true; }
    rec.titles.push({ place: String(place), at: Date.now(), title: title });
    try { mp.set(actorId, LEGEND_PROPERTY, rec); }
    catch (e) { llog('could not keep the title', title, 'for', Number(actorId).toString(16) + ':', e); return false; }
    held[actorId] = lineOf(rec);
    say(actorId, 'You are ' + title + '.');
    return true;
  }

  // ------------------------------------------------------------ the clear --
  /*
    The catalogue's fighters in the legend places, by their ids: room -> [id],
    and id -> place. Worked out once, at the first death: the catalogue is
    made further down the file than this block (npc-population-data.ts), so
    at load there is none yet to read. A death that is not one of them is
    answered from this alone, so the dozens of deaths a minute anywhere else
    cost the engine nothing (the tick cost holds a death to its reads and
    sets). A fighter whose reference the server cannot place is left out, and
    the log says how many.
  */
  var fighters = null;
  function catalogue() {
    if (fighters) { return fighters; }
    var out = { inRoom: {}, place: {}, stands: {} }, unplaced = 0, firstWhy = '';
    NPC_POPULATION_DATA.keep.forEach(function (row) {
      var room = String(row[2] || '').toLowerCase();
      if (!FIGHTS[row[6]] || !ROOM_PLACE[room]) { return; }
      var id = 0;
      try { id = Number(mp.getIdFromDesc(String(row[0]))) || 0; }
      catch (e2) { firstWhy = firstWhy || String((e2 && e2.message) || e2); }
      if (!id) { unplaced++; return; }
      (out.inRoom[room] = out.inRoom[room] || []).push(id);
      out.place[id] = ROOM_PLACE[room];
      // Where each fighter of a place that fills again stands (#9577).
      if (PLACES[ROOM_PLACE[room]].clears > 1) { out.stands[id] = { cell: String(row[2]), pos: row[3] }; }
    });
    if (unplaced) { llog(unplaced, 'fighters in the legend places could not be placed and do not count', firstWhy ? '(' + firstWhy + ')' : ''); }
    return fighters = out;
  }

  /* True while anything that fights is on its feet in the place's rooms. */
  function anyStanding(place, downNow) {
    for (var room in PLACES[place].rooms) {
      if (!Object.prototype.hasOwnProperty.call(PLACES[place].rooms, room)) { continue; }
      var ids = catalogue().inRoom[room] || [];
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i], state = null;
        if (id === downNow) { continue; }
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

  // ------------------------------------------------ a faction's Legend (#8110) --
  /*
    A FACTION'S LEGEND. Patrick's design, 6 Dec 2026: some tier 5 dungeons
    are only for certain factions, and the winner takes the place as its
    base. The table row names the factions (dungeon-tiers.json factions, by
    the name of each one's member role in Discord). Only their people go in
    (the door asks mayFight); at the clear, the faction with the most of its
    people among the champions takes every room of the place as a claim
    (the property block's grantFaction), held by its Leader's character. A
    tie, or champions of none of them, gives it to nobody; then a Leader of
    one of its factions may claim it at its door, the way a claim lapsed by
    its faction may be claimed again.
  */
  function theFaction(name) { return /^the /i.test(name) ? name : 'the ' + name; }
  function eitherFaction(names) {
    var out = names.map(theFaction);
    return out.length > 1 ? out.slice(0, -1).join(', ') + ' or ' + out[out.length - 1] : (out[0] || '');
  }
  /* The factions this character's account is in, as the site read its roles (door.ts). */
  function factionsOf(pid) {
    var f = g.__thornswoodFactionsOf;
    var out = typeof f === 'function' ? f(pid) : [];
    return Array.isArray(out) ? out : [];
  }
  /* Whether this character may fight for the place: anybody, unless only factions may. */
  function mayFight(place, pid) {
    var row = PLACES[place];
    if (!row || !row.factions.length) { return true; }
    var mine = factionsOf(pid);
    for (var i = 0; i < row.factions.length; i++) {
      if (mine.indexOf(row.factions[i]) >= 0) { return true; }
    }
    return false;
  }
  function pidOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }
  /* The faction with the most of its people among the champions, or '' for a tie or none. */
  function winnerOf(place, champions) {
    var row = PLACES[place];
    var best = '', most = 0, tie = false;
    for (var i = 0; i < row.factions.length; i++) {
      var n = 0;
      for (var j = 0; j < champions.length; j++) {
        if (factionsOf(pidOf(champions[j])).indexOf(row.factions[i]) >= 0) { n++; }
      }
      if (n > most) { best = row.factions[i]; most = n; tie = false; }
      else if (n && n === most) { tie = true; }
    }
    return tie ? '' : best;
  }
  /*
    Whose character holds the base for the faction: the one that holds its
    Leader role, as its faction book says (staff-spells.ts, the book follows
    the role), or else the first of its champions. A Leader who opens the
    base's door later takes the holding over (property.ts).
  */
  function holderFor(faction, champions) {
    var B = g.__thornswoodBooks;
    var books = B && typeof B.books === 'function' ? B.books() : [];
    for (var i = 0; i < books.length; i++) {
      var b = books[i];
      if (b && b.kind === 'faction' && b.leader === faction + ' Leader' && Number(b.owner) > 0) {
        return Number(b.owner);
      }
    }
    for (var j = 0; j < champions.length; j++) {
      var pid = pidOf(champions[j]);
      if (pid && factionsOf(pid).indexOf(faction) >= 0) { return pid; }
    }
    return 0;
  }

  /*
    Called at every death (event-handlers.ts). Answers the place it cleared,
    or ''.
  */
  function onDeath(actorId) {
    if (!actorId || !readable) { return ''; }
    // Only a catalogue fighter of a legend place clears it; a person never is one.
    var place = catalogue().place[actorId];
    // A place that waits in the line, one already cleared (#8112), or one that rests (#9577) is cleared by nobody.
    if (!place || !isOpen(place) || resting(place)) { return ''; }
    if (anyStanding(place, actorId)) { return ''; }
    var champions = peopleIn(place);
    if (!champions.length) { return ''; }
    var now = Date.now();
    var of = PLACES[place].clears;
    var run = (record.runs[place] ? record.runs[place].count : 0) + 1;
    var last = run >= of;
    var faction = last && PLACES[place].factions.length ? winnerOf(place, champions) : '';
    var next = JSON.parse(JSON.stringify(record));
    if (last) {
      next.cleared[place] = { at: now };
      delete next.runs[place];
    } else {
      next.runs[place] = { at: now, count: run, filled: false };
    }
    next.timeline.push({ at: now, what: 'cleared', place: place, hold: PLACES[place].hold, people: champions.length });
    if (of > 1) {
      next.timeline[next.timeline.length - 1].run = Math.min(run, of);
      next.timeline[next.timeline.length - 1].of = of;
    }
    if (faction) {
      next.cleared[place].faction = faction;
      next.timeline[next.timeline.length - 1].faction = faction;
    }
    // The next in the line opens in the same write (#8112).
    var opened = fillOpen(next, now);
    // The world's record first: a place whose clear could not be kept makes
    // nobody a champion, so it is never given out twice.
    if (!writeRecord(next)) { return ''; }
    for (var i = 0; i < champions.length; i++) {
      var who = champions[i];
      var rec = readLegend(who);
      if (rec.titles.some(function (t) { return t.place === place && !t.title; })) {
        say(who, place + ' is cleared again. You are ' + titleOf(place) + ' already.');
        continue;
      }
      rec.titles.push({ place: place, at: now });
      try { mp.set(who, LEGEND_PROPERTY, rec); }
      catch (e3) {
        // Read fresh next time, whatever the engine kept.
        delete held[who];
        llog('could not give', who.toString(16), 'the title of', place + ':', e3);
        continue;
      }
      held[who] = lineOf(rec);
      say(who, place + ' is cleared. You are ' + titleOf(place) + ', and your renown is ' + renownOf(rec) + '.');
    }
    llog(place, of > 1 ? 'cleared (' + run + ' of ' + of + ') by' : 'cleared by', champions.length, champions.length === 1 ? 'person:' : 'people:',
         champions.map(function (a) { return a.toString(16); }).join(' '));
    // The winning faction takes it as its base (#8110).
    if (faction) { takeBase(place, faction, holderFor(faction, champions)); }
    else if (last && PLACES[place].factions.length) {
      llog(place, 'went to no faction: the champions were not more of one of', PLACES[place].factions.join(', '));
    }
    // The world hears of it (#8112).
    tellEveryone('Word spreads: ' + entryLine(next.timeline[next.timeline.length - (opened.length + 1)]) +
      (opened.length ? ' ' + openedLine(opened) : ''));
    if (opened.length) { llog('opened', opened.join(', '), 'in its place'); }
    return place;
  }

  /*
    Stands a place's fighters up and fills its chests, once its hours of rest
    are over and nobody is in its rooms (#9577). The record goes first, so a
    place is filled once. A fighter the dungeon's own rest switched off
    (dungeon-rest.ts, its mark) is left to that block while the place rests
    there: it stands them up when the place turns active. Answers the places
    it filled.
  */
  function fill(now) {
    var out = [];
    if (!readable) { return out; }
    for (var place in record.runs) {
      if (!Object.prototype.hasOwnProperty.call(record.runs, place) || !PLACES[place] || !resting(place) || shutDown(place)) { continue; }
      if (now < record.runs[place].at + PLACES[place].restMs || peopleIn(place).length) { continue; }
      // Its puzzles first: a room somebody is still near is not put back, and then it fills at a later look.
      var rest = g.__thornswoodDungeonRest;
      if (rest && rest.roomsBack && !rest.roomsBack(Object.keys(PLACES[place].rooms))) { continue; }
      var next = JSON.parse(JSON.stringify(record));
      next.runs[place].filled = true;
      if (!writeRecord(next)) { continue; }
      standAll(place);
      out.push(place);
      llog(place, 'has filled again after', record.runs[place].count, 'of', PLACES[place].clears, 'clears');
      tellEveryone('Word spreads: ' + place + (PLACES[place].hold ? ', in ' + PLACES[place].hold + ',' : '') +
        ' has filled again. It can be cleared ' + left(place) + '.');
    }
    return out;
  }
  function left(place) {
    var n = PLACES[place].clears - (record.runs[place] ? record.runs[place].count : 0);
    return n === 1 ? 'once more, and then it closes for good' : n + ' more times before it closes for good';
  }
  // The Legend that is filling again now: dungeon-rest.ts keeps the fallen down until their place opens, and lets these up.
  var filling = '';
  function standAll(place) {
    filling = place;
    try { standEach(place); } finally { filling = ''; }
  }
  function standEach(place) {
    var R = g.__thornswoodDungeonRest, loot = g.__thornswoodDungeonLoot, rooms = {};
    for (var room in PLACES[place].rooms) {
      if (!Object.prototype.hasOwnProperty.call(PLACES[place].rooms, room)) { continue; }
      rooms[room] = true;
      if (R && R.isActive && !R.isActive(room)) { continue; }
      var ids = catalogue().inRoom[room] || [];
      for (var i = 0; i < ids.length; i++) {
        try {
          var mark = R && R.MARK ? mp.get(ids[i], R.MARK) : null;
          if (mp.get(ids[i], 'isDead') === true) {
            mp.set(ids[i], 'isDead', false);
            mp.set(ids[i], 'locationalData', { cellOrWorldDesc: catalogue().stands[ids[i]].cell, pos: catalogue().stands[ids[i]].pos.slice(), rot: [0, 0, 0] });
          }
          if (mark) {
            mp.set(ids[i], 'isDisabled', mark.off === true);
            mp.set(ids[i], R.MARK, null);
          }
        } catch (e) { llog('could not stand up', ids[i].toString(16), 'in', place + ':', e); }
      }
    }
    if (loot && typeof loot.opened === 'function') { loot.opened(rooms); }
  }
  if (g.__thornswoodLegendsTimer) { clearInterval(g.__thornswoodLegendsTimer); g.__thornswoodLegendsTimer = null; }
  if (LINE.some(function (name) { return PLACES[name].clears > 1; })) {
    g.__thornswoodLegendsTimer = setInterval(function () {
      try { fill(Date.now()); } catch (e) { llog('filling a Legend again threw:', e); }
    }, FILL_MS);
  }

  /*
    Hands the place's rooms to the faction as a claim (property.ts
    grantFaction). A holding that could not be written is said in the log;
    the place stays the faction's in the record, and its Leader may claim it
    at the door (property.ts, A FACTION'S BASE).
  */
  function takeBase(place, faction, pid) {
    var P = g.__thornswoodProperty;
    var rooms = roomsOf(place);
    var done = (P && typeof P.grantFaction === 'function' && pid) ? P.grantFaction(rooms, faction, pid) : 0;
    if (done) { llog(place, 'is now the base of', faction + ',', done, 'room(s) held by profile', pid); }
    else { llog(place, 'could not be handed to', faction, '(profile ' + pid + '); its Leader may claim it at the door'); }
    return done;
  }

  // ------------------------------------------- what the rest of the world asks --
  function placeOfRoom(room) { return ROOM_PLACE[String(room || '').toLowerCase()] || ''; }
  /* The place's tier 5 rooms, as the table writes them. */
  function roomsOf(place) {
    if (!PLACES[place]) { return []; }
    var out = [];
    for (var k in PLACES[place].rooms) {
      if (Object.prototype.hasOwnProperty.call(PLACES[place].rooms, k)) { out.push(PLACES[place].rooms[k]); }
    }
    return out;
  }
  /* The faction's Legend whose lower tiers this room is (a tier copy, #9587), or ''. */
  function baseBehind(room) { return BEHIND[String(room || '').toLowerCase()] || ''; }

  /*
    Where a tier 5 place stands, for its door: 'open', 'waiting', 'resting'
    (cleared, but not for the last time, #9577) or 'cleared', and when it was
    cleared (the date in words). left says how often a place with more than
    one clear can still be cleared. '' for a name that is not a tier 5 place.
  */
  function standing(place) {
    if (!PLACES[place]) { return { state: '' }; }
    var factions = PLACES[place].factions.slice();
    if (record.cleared[place]) {
      return { state: 'cleared', at: record.cleared[place].at, date: gameDate(record.cleared[place].at),
               factions: factions, faction: record.cleared[place].faction || '' };
    }
    if (resting(place)) {
      return { state: 'resting', at: record.runs[place].at, date: gameDate(record.runs[place].at),
               until: record.runs[place].at + PLACES[place].restMs, left: left(place), factions: factions };
    }
    if (isOpen(place)) { return { state: 'open', factions: factions, left: PLACES[place].clears > 1 ? left(place) : '' }; }
    return { state: 'waiting', factions: factions };
  }

  /*
    When the room's place was cleared, or 0: a room that is not in a cleared
    tier 5 place. One that rests between clears answers its last one (#9577).
    The dungeon loot block asks it, so a chest that paid after the clear
    stays empty.
  */
  function clearedAt(room) {
    var place = placeOfRoom(room);
    if (!place) { return 0; }
    if (record.cleared[place]) { return record.cleared[place].at; }
    return resting(place) ? record.runs[place].at : 0;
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
    onDeath: onDeath, fameOf: fameOf, addRenown: addRenown, note: note, titleOf: titleOf, grant: grant, fillSlots: fillSlots,
    places: function () { return Object.keys(PLACES); },
    cleared: function () { return JSON.parse(JSON.stringify(cleared)); },
    opened: function () { return JSON.parse(JSON.stringify(record.opened)); },
    timeline: function () { return JSON.parse(JSON.stringify(record.timeline)); },
    standing: standing, clearedAt: clearedAt, holdsDown: holdsDown, isFilling: function (room) { return !!filling && placeOfRoom(room) === filling; }, placeOfRoom: placeOfRoom,
    // A faction's Legend (#8110).
    mayFight: mayFight, factionsOf: factionsOf, theFaction: theFaction, eitherFaction: eitherFaction,
    factionPlace: function (room) {
      var place = placeOfRoom(room);
      return place && PLACES[place].factions.length ? place : '';
    },
    placeFactions: function (place) { return PLACES[place] ? PLACES[place].factions.slice() : []; },
    roomsOf: roomsOf, baseBehind: baseBehind,
    isOpen: isOpen, resting: resting, fill: fill, gameDate: gameDate, entryLine: entryLine, LEGEND_OPEN: LEGEND_OPEN,
    LEGEND_PROPERTY: LEGEND_PROPERTY, RENOWN_PER_LEGEND: RENOWN_PER_LEGEND
  };
})();
// ==== end thornswood legends ====
