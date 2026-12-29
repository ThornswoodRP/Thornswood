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

  - PROGRESS. Each delve names a place, a tier and perhaps one room of it. The
    work is done when the character opens the end chest in that tier's room
    while holding it. From tier 2 up the end chest stays shut until the room's
    boss is beaten (#8105), so opening it is beating the place. The dungeon
    loot block asks endChest at each end chest press it lets through.
  - KILLS. A delve with kills is done by defeating that many of anything in
    its rooms: the tier's, or with no tier (the Golden Claw's warrior work)
    the named room at any of the place's tiers. With chest as well, the end
    chest has to be opened too. The
    custom quests block counts them on the held work as each death is noted
    (noteKill there), and asks slainIn for the victim's room only when the
    killer holds such work.
  - WHAT IS FETCHED (#10510). A delve with fetch puts that guild token in the
    pack as the end chest opens (tokenFound there), to be handed over.
  - AN OUTDOOR CAMP (#9587, dungeon-camps.ts) is one room, named by its end
    chest, whose tier is the one it runs at now. Its work counts only while
    that is the work's own tier, and an enemy is the camp's wherever it falls.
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
    Each delve row with the rooms it is done in: the named room, or every room
    of the place when it names none (#10510), in the tier's copy, or as Skyrim
    has them where the tier is the place's own (lowest) one. Kill work with no
    tier (the Golden Claw) counts in every tier. A row whose place, tier or
    room the tier table does not have is not bound, and the guild does not
    offer it. doors are the place's front doors, for the map mark; a camp's is
    its end chest.
  */
  var ROWS = {};
  var BY_ROOM = {};
  var KILL_ROOMS = {};
  var KILL_ANY = false;
  function camps() { return g.__thornswoodDungeonCamps || null; }
  function roomsIn(place, tier, named) {
    if (place.camp) { return place.cells.slice(); }
    var own = (place.cells || []).filter(function (c) { return !named || lower(c) === lower(named); });
    if (Number((place.tiers || [])[0]) === tier) { return own.map(lower); }
    var cells = ((place.copies || {})[tier] || {}).cells || {};
    return Object.keys(cells).filter(function (c) { return !named || lower(c) === lower(named); }).map(function (c) { return lower(cells[c]); });
  }
  (function () {
    var quests = g.__thornswoodQuests;
    var loot = g.__thornswoodDungeonLoot;
    var rows = (quests && typeof quests.delves === 'function') ? quests.delves() : [];
    var places = (loot && Array.isArray(loot.TIER_PLACES)) ? loot.TIER_PLACES.slice() : [];
    if (camps()) { places = places.concat(camps().places()); }
    rows.forEach(function (row) {
      var d = row.delve;
      var place = places.filter(function (p) { return p && p.name === d.place; })[0];
      var tiers = !place ? [] : d.tier ? (place.tiers || []).filter(function (t) { return Number(t) === d.tier; }) : place.tiers || [];
      var rooms = [];
      tiers.forEach(function (t) { rooms = rooms.concat(roomsIn(place, Number(t), d.room)); });
      if (!rooms.length) {
        qlog('no tier', d.tier || 'any', 'room', d.room || 'at all', 'at', d.place, 'for', row.id + '; it is not offered');
        return;
      }
      ROWS[row.id] = { id: row.id, name: row.name, place: d.place, tier: d.tier || 0, room: rooms[0], rooms: rooms,
        kills: d.kills || 0, after: d.after || '', from: d.from || '', fetch: d.fetch || '',
        cells: place.cells || [], doors: place.camp ? [place.chest] : Object.keys(place.waysIn || {}), camp: !!place.camp };
      if (d.kills) { KILL_ANY = true; }
      rooms.forEach(function (room) {
        if (d.kills) { (KILL_ROOMS[room] = KILL_ROOMS[room] || []).push(row.id); }
        if (!d.kills || d.chest) { (BY_ROOM[room] = BY_ROOM[room] || []).push(row.id); }
      });
    });
  })();

  /* Whether the room runs at the work's tier now: a camp's changes, a dungeon's rooms are one tier's each. */
  function runsAt(id, room) {
    return !ROWS[id].camp || camps().tier(room) === ROWS[id].tier;
  }

  function nameOf(id) { return bound(id) ? ROWS[id].name : id; }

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
    is done, for them and for whoever of their party stands near, as a party's
    kill is (Patrick, 21 Dec 2026): a cleared place rests as its end chest is
    opened, so the chest opens once for the whole party. Answers the ids it
    marked for the one who opened it.
  */
  function endChest(actorId, cell) {
    var ids = (BY_ROOM[lower(cell)] || []).filter(function (id) { return runsAt(id, cell); });
    var quests = g.__thornswoodQuests, written = g.__thornswoodWrittenQuests;
    if (!ids.length || !quests || typeof quests.holdsOpen !== 'function') { return []; }
    var near = written && typeof written.near === 'function' ? written.near(actorId, actorId) : [actorId];
    return near.map(function (who) { return chestFor(quests, who, ids, cell); })[0];
  }
  function chestFor(quests, actorId, ids, cell) {
    var had = readDone(actorId), marked = [], kept = false;
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!quests.holdsOpen(actorId, id)) { continue; }
      if (ROWS[id].fetch) { if (quests.tokenFound(actorId, id)) { marked.push(id); } continue; }
      if (had[id]) { continue; }
      had[id] = Date.now();
      kept = true;
      marked.push(id);
    }
    if (kept) {
      try { mp.set(actorId, DELVE_PROPERTY, { done: had }); }
      catch (e) {
        qlog('could not keep', marked.join(' '), 'for', Number(actorId).toString(16) + ':', e);
        marked = marked.filter(function (id) { return !!ROWS[id].fetch; });
      }
    }
    if (!marked.length) { return []; }
    for (var k = 0; k < marked.length; k++) {
      var ready = typeof quests.lessonReady !== 'function' || quests.lessonReady(actorId, marked[k]);
      say(actorId, ready ? 'You have done what ' + nameOf(marked[k]) + ' asks. Return to the trader who gave you the work.' :
        'The end chest of ' + nameOf(marked[k]) + ' is open. There are still enemies here to defeat for it.');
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
    try { cell = lower(camps() && camps().roomOfActor(victimId) || mp.get(victimId, 'worldOrCellDesc')); }
    catch (e) { qlog('could not read where', Number(victimId).toString(16), 'died:', e); return []; }
    return (KILL_ROOMS[cell] || []).filter(function (id) { return runsAt(id, cell); });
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
          'Finish ' + nameOf(row.after) + ' for the guild first; ' + (bound(row.after) && ROWS[row.after].from ? ROWS[row.after].from + ' gives it.' : 'its trader knows where it starts.');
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
