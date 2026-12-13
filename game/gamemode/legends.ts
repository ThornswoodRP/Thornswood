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
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  var LEGEND_TIER = 5;
  var RENOWN_PER_LEGEND = 1;
  var LEGEND_PROPERTY = 'thornswoodLegend';
  var FIGHTS = { enemy: true, animal: true };

  function llog() {
    var a = ['[thornswood legends]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    console.log(a.join(' '));
  }

  /* place name -> { name, rooms: { room: true } }, and room -> place name. */
  var PLACES = {};
  var ROOM_PLACE = {};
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
      var row = PLACES[p.name] = { name: p.name, rooms: {} };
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
    The cleared places, { name: { at } }. A file that cannot be read is left
    as it is and nothing is cleared while it stands, so a place is never
    cleared twice because its record could not be read; the log says so.
  */
  var readable = true;
  function readCleared() {
    var fs = require('fs');
    var file = legendsPath();
    var text = null;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (e) {
      if (e && e.code === 'ENOENT') { return {}; }
      readable = false;
      llog('could not read', file + ':', (e && e.message) || e, '; no place is cleared until it can be');
      return {};
    }
    var raw = null;
    try { raw = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e2) { raw = null; }
    if (!raw || typeof raw !== 'object' || !raw.cleared || typeof raw.cleared !== 'object' || Array.isArray(raw.cleared)) {
      readable = false;
      llog(file, 'is not readable; no place is cleared until it is, and the file is left as it is');
      return {};
    }
    var out = {};
    for (var name in raw.cleared) {
      if (!Object.prototype.hasOwnProperty.call(raw.cleared, name)) { continue; }
      var row = raw.cleared[name];
      if (row && Number.isSafeInteger(row.at) && row.at > 0) { out[name] = { at: row.at }; }
    }
    return out;
  }
  var cleared = readCleared();

  /* Writes the record whole, then renames it in. True when it is on disk. */
  function writeCleared(next) {
    var fs = require('fs');
    var file = legendsPath();
    try {
      fs.writeFileSync(file + '.tmp', JSON.stringify({ version: 1, cleared: next }));
      var fd = fs.openSync(file + '.tmp', 'r+');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(file + '.tmp', file);
    } catch (e) {
      llog('could not write', file + ':', (e && e.message) || e);
      return false;
    }
    cleared = next;
    return true;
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
  function lineOf(rec) {
    if (!rec.titles.length && !rec.renown) { return ''; }
    var names = rec.titles.map(function (t) { return titleOf(t.place); });
    var line = names.join(', ');
    if (rec.renown) { line += (line ? '. ' : '') + 'Renown ' + rec.renown; }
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

  // ------------------------------------------------------------ the clear --
  /*
    The catalogue's fighters in the legend places, by their ids, worked out
    once at load: room -> [id], and id -> place. A death that is not one of
    them is answered from this alone, so the dozens of deaths a minute
    anywhere else cost the engine nothing (the tick cost holds a death to its
    reads and sets). A fighter whose reference the server cannot place is
    left out, and the log says how many.
  */
  var FIGHTERS = {};
  var FIGHTER_PLACE = {};
  (function () {
    var data = null;
    try { data = (typeof NPC_POPULATION_DATA !== 'undefined') ? NPC_POPULATION_DATA : null; } catch (e) { data = null; }
    if (!data && g.NPC_POPULATION_DATA) { data = g.NPC_POPULATION_DATA; }
    var keep = (data && Array.isArray(data.keep)) ? data.keep : [];
    var unplaced = 0, firstWhy = '';
    for (var i = 0; i < keep.length; i++) {
      var row = keep[i];
      if (!row || !row[0] || !FIGHTS[row[6]]) { continue; }
      var room = String(row[2] || '').toLowerCase();
      if (!ROOM_PLACE[room]) { continue; }
      var id = 0;
      try { id = Number(mp.getIdFromDesc(String(row[0]))) || 0; }
      catch (e2) { id = 0; firstWhy = firstWhy || String((e2 && e2.message) || e2); }
      if (!id) { unplaced++; continue; }
      (FIGHTERS[room] = FIGHTERS[room] || []).push(id);
      FIGHTER_PLACE[id] = ROOM_PLACE[room];
    }
    if (unplaced) { llog(unplaced, 'fighters in the legend places could not be placed and do not count', firstWhy ? '(' + firstWhy + ')' : ''); }
  })();

  /* True while anything that fights is on its feet in the place's rooms. */
  function anyStanding(place, downNow) {
    for (var room in PLACES[place].rooms) {
      if (!Object.prototype.hasOwnProperty.call(PLACES[place].rooms, room)) { continue; }
      var ids = FIGHTERS[room] || [];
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

  /*
    Called at every death (event-handlers.ts). Answers the place it cleared,
    or ''.
  */
  function onDeath(actorId) {
    if (!actorId || !readable) { return ''; }
    // Only a catalogue fighter of a legend place clears it; a person never is one.
    var place = FIGHTER_PLACE[actorId];
    if (!place || cleared[place]) { return ''; }
    if (anyStanding(place, actorId)) { return ''; }
    var champions = peopleIn(place);
    if (!champions.length) { return ''; }
    var now = Date.now();
    var next = JSON.parse(JSON.stringify(cleared));
    next[place] = { at: now };
    // The world's record first: a place whose clear could not be kept makes
    // nobody a champion, so it is never given out twice.
    if (!writeCleared(next)) { return ''; }
    for (var i = 0; i < champions.length; i++) {
      var who = champions[i];
      var rec = readLegend(who);
      rec.titles.push({ place: place, at: now });
      rec.renown += RENOWN_PER_LEGEND;
      try { mp.set(who, LEGEND_PROPERTY, rec); }
      catch (e3) {
        // Read fresh next time, whatever the engine kept.
        delete held[who];
        llog('could not give', who.toString(16), 'the title of', place + ':', e3);
        continue;
      }
      held[who] = lineOf(rec);
      say(who, place + ' is cleared. You are ' + titleOf(place) + ', and your renown is ' + rec.renown + '.');
    }
    llog(place, 'cleared by', champions.length, champions.length === 1 ? 'person:' : 'people:',
         champions.map(function (a) { return a.toString(16); }).join(' '));
    return place;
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
    LEGEND_PROPERTY: LEGEND_PROPERTY, RENOWN_PER_LEGEND: RENOWN_PER_LEGEND
  };
})();
// ==== end thornswood legends ====
