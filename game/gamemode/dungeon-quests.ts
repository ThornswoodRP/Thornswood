// ==== thornswood dungeon quests ====
/*
  DUNGEON WORK FROM THE GUILD, FROM TIER 3 UP (#8108).

  Patrick's dungeon design, 6 Dec 2026: tier 3 is the first tier with quest
  lines, short ones like fetching something; tier 4 has bigger storied ones,
  and some tier 4 places need a key, a clue or an earlier quest to get in. The
  quests come from the Merchant's Guild traders, as today
  (docs/systems/quests.md), and no new kind of NPC is added.

  THE WORK is the guild's own: rows of the custom quests block (custom-
  quests.ts, the lessons with a delve), taken and turned in at the trader who
  gives them, once per account, for a set gold. What this block keeps is the
  dungeon half of each:

  - PROGRESS. Each delve names a place, a tier and a room of that place. The
    work is done when the character opens the end chest in that tier's room
    while holding it. From tier 2 up the end chest stays shut until the room's
    boss is beaten (#8105), so opening it is beating the place. The dungeon
    loot block asks endChest at each end chest press it lets through.
  - KILLS. A delve with kills instead of a tier (the Golden Claw's warrior
    work) is done by defeating that many of anything in the named room, at
    any of the place's tiers: the room itself and each of its copies. The
    custom quests block counts them on the held work as each death is noted
    (noteKill there), and asks slainIn for the victim's room only when the
    killer holds such work.
  - THE DOOR. A delve with after (work that must be finished first) is not
    offered before that work, and at tier 4 its tier stays shut at the
    place's door until the account has finished it (doorRefusal, asked by the
    dungeon entry block's Enter), which says who to ask. The earlier quest is
    the way in. Tier 3 has no such lock: anybody may go in without the work.

  Progress is kept on the character (DELVE_PROPERTY), like the quests
  themselves, so it goes with a deleted character and needs nothing else to
  forget it.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var DELVE_PROPERTY = 'thornswoodDelves';

  function qlog() {
    var a = ['[thornswood dungeon quests]'];
    for (var i = 0; i < arguments.length; i++) { a.push(arguments[i]); }
    console.log(a.join(' '));
  }
  function lower(s) { return String(s || '').toLowerCase(); }

  /*
    Each delve row with the room it is done in: the tier's copy of the named
    room, or the room itself where the tier is the place's own (lowest) one.
    A row whose place, tier or room the tier table does not have is not bound,
    and the guild does not offer it.
  */
  var ROWS = {};
  var BY_ROOM = {};
  var KILL_ROOMS = {};
  var KILL_ANY = false;
  (function () {
    var quests = g.__thornswoodQuests;
    var loot = g.__thornswoodDungeonLoot;
    var rows = (quests && typeof quests.delves === 'function') ? quests.delves() : [];
    var places = (loot && Array.isArray(loot.TIER_PLACES)) ? loot.TIER_PLACES : [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i], d = row.delve, place = null;
      for (var j = 0; j < places.length; j++) { if (places[j] && places[j].name === d.place) { place = places[j]; break; } }
      var room = '';
      if (d.kills) {
        var rooms = [];
        if (place && (place.cells || []).some(function (c) { return lower(c) === lower(d.room); })) {
          rooms.push(lower(d.room));
          for (var t in (place.copies || {})) {
            if (!Object.prototype.hasOwnProperty.call(place.copies, t)) { continue; }
            var tierCells = (place.copies[t] && place.copies[t].cells) || {};
            for (var k in tierCells) {
              if (Object.prototype.hasOwnProperty.call(tierCells, k) && lower(k) === lower(d.room)) { rooms.push(lower(tierCells[k])); }
            }
          }
        }
        if (!rooms.length) { qlog('no room', d.room, 'at', d.place, 'for', row.id + '; it is not offered'); continue; }
        ROWS[row.id] = { id: row.id, name: row.name, place: d.place, tier: 0, room: rooms[0], rooms: rooms, kills: d.kills, after: d.after || '' };
        for (var r = 0; r < rooms.length; r++) { (KILL_ROOMS[rooms[r]] = KILL_ROOMS[rooms[r]] || []).push(row.id); }
        KILL_ANY = true;
        continue;
      }
      if (place && Array.isArray(place.tiers) && place.tiers.indexOf(d.tier) >= 0) {
        if (Number(place.tiers[0]) === d.tier) {
          room = (place.cells || []).some(function (c) { return lower(c) === lower(d.room); }) ? lower(d.room) : '';
        } else {
          var copy = place.copies && place.copies[d.tier];
          var cells = (copy && copy.cells) || {};
          for (var c in cells) {
            if (Object.prototype.hasOwnProperty.call(cells, c) && lower(c) === lower(d.room)) { room = lower(cells[c]); }
          }
        }
      }
      if (!room) { qlog('no tier', d.tier, 'room', d.room, 'at', d.place, 'for', row.id + '; it is not offered'); continue; }
      ROWS[row.id] = { id: row.id, name: row.name, place: d.place, tier: d.tier, room: room, after: d.after || '' };
      (BY_ROOM[room] = BY_ROOM[room] || []).push(row.id);
    }
  })();

  function nameOf(id) {
    var rows = [];
    try { rows = g.__thornswoodQuests.delves(); } catch (e) { rows = []; }
    for (var i = 0; i < rows.length; i++) { if (rows[i].id === id) { return rows[i].name; } }
    return id;
  }

  function readDone(actorId) {
    var v = null;
    try { v = mp.get(actorId, DELVE_PROPERTY); } catch (e) { v = null; }
    var out = {};
    if (!v || typeof v !== 'object' || !v.done || typeof v.done !== 'object' || Array.isArray(v.done)) { return out; }
    for (var id in v.done) {
      if (Object.prototype.hasOwnProperty.call(v.done, id) && Number.isSafeInteger(v.done[id]) && v.done[id] > 0) { out[id] = v.done[id]; }
    }
    return out;
  }

  /* Whether this character has done the dungeon half of the work. */
  function done(actorId, id) {
    return Object.prototype.hasOwnProperty.call(readDone(actorId), id);
  }

  function bound(id) { return Object.prototype.hasOwnProperty.call(ROWS, id); }

  /*
    An end chest the dungeon loot block let through (its boss is down) was
    opened by this character in this room. Each work held open for that room
    is done. Answers the ids it marked.
  */
  function endChest(actorId, cell) {
    var ids = BY_ROOM[lower(cell)] || [];
    var quests = g.__thornswoodQuests;
    if (!ids.length || !quests || typeof quests.holdsOpen !== 'function') { return []; }
    var had = readDone(actorId), marked = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (had[id] || !quests.holdsOpen(actorId, id)) { continue; }
      had[id] = Date.now();
      marked.push(id);
    }
    if (!marked.length) { return []; }
    try { mp.set(actorId, DELVE_PROPERTY, { done: had }); }
    catch (e) { qlog('could not keep', marked.join(' '), 'for', Number(actorId).toString(16) + ':', e); return []; }
    for (var k = 0; k < marked.length; k++) {
      say(actorId, 'You have done what ' + nameOf(marked[k]) + ' asks. Return to the trader who gave you the work.');
    }
    qlog(Number(actorId).toString(16), 'did', marked.join(' '), 'in', cell);
    return marked;
  }

  /*
    The kill delves whose room this dead NPC lies in (asked by the custom
    quests block only for a killer who holds such work). One read of where
    the body is.
  */
  function slainIn(victimId) {
    if (!KILL_ANY) { return []; }
    var cell = '';
    try { cell = lower(mp.get(victimId, 'worldOrCellDesc')); }
    catch (e) { qlog('could not read where', Number(victimId).toString(16), 'died:', e); return []; }
    return (KILL_ROOMS[cell] || []).slice();
  }

  /*
    The dungeon entry block's Enter asks this for a place and tier: '' when
    the door lets this character in, or the line that says why not.
  */
  function doorRefusal(actorId, placeName, tier) {
    var quests = g.__thornswoodQuests;
    for (var id in ROWS) {
      if (!Object.prototype.hasOwnProperty.call(ROWS, id)) { continue; }
      var row = ROWS[id];
      if (!row.after || row.tier < 4 || row.place !== placeName || row.tier !== Number(tier)) { continue; }
      var finished = false;
      try { finished = !!(quests && quests.lessonComplete && quests.lessonComplete(actorId, row.after)); } catch (e) { finished = false; }
      if (!finished) {
        return 'The way into ' + placeName + ' at tier ' + row.tier + ' is not known to you. ' +
          'Finish ' + nameOf(row.after) + ' for the guild first; its trader knows where it starts.';
      }
    }
    return '';
  }

  try {
    mp.makeProperty(DELVE_PROPERTY, {
      // The server's own record: nobody's client reads it.
      isVisibleByOwner: false, isVisibleByNeighbors: false,
      updateOwner: '', updateNeighbor: ''
    });
  } catch (e) {
    // Already made by a previous load.
  }

  g.__thornswoodDungeonQuests = {
    done: done, bound: bound, endChest: endChest, doorRefusal: doorRefusal, slainIn: slainIn,
    rows: function () { return JSON.parse(JSON.stringify(ROWS)); },
    DELVE_PROPERTY: DELVE_PROPERTY
  };
})();
// ==== end thornswood dungeon quests ====
