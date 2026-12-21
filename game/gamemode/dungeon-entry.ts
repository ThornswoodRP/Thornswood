// ---------------------------------------------------------------------------
// THE DUNGEON DOOR ASKS FIRST (#8088).
//
// Patrick, 6 Dec 2026: "we also need a gui popup or whatever when you try to
// enter a dungeon that warns you that it is active and which tier". E on a
// door into a cave, a dungeon or a sewer that has a dungeon tier does not open
// it. It opens a panel that names the place, says its tier and what that tier
// means for its enemies and its chests, and how many people are inside now
// (and how many of them are in your party). Enter goes in; Turn back, or
// Escape, leaves the door shut. Nobody types a line (Patrick, 4 Oct: buttons,
// not commands).
//
// WHICH DOORS ASK. A door whose building (BUILDING_BY_DOOR, the interior it
// leads into) is a place the dungeon loot block gives a tier, tierOf, which is
// the same table its chests pay by, so the panel and the chests cannot say
// two things. The engine gives that place's enemies the same tier
// (npc-population's row 8, read by setNpcDifficultyTier), measured on main
// b3d8440: 799 of the 800 catalogued NPCs in a tiered cell carry its tier.
//
// A door does not ask when it is a way out (WAY_OUT), or when the person
// pressing it already stands in the same place: a place is every tiered cell
// joined to it by doors, so a door between two rooms of one dungeon never
// asks and the door out of a dungeon into the next one does. Where a door
// stands is read from the server (worldOrCellDesc), once per door, only for
// the doors into the place asked about.
//
// HOW ENTER GOES IN. The press that opened the panel was refused
// (onActivate returned false), so nothing moved. Enter asks the server to
// press the same door for the same person (ObjectReference.Activate), which
// comes back through onActivate; this block lets that one press through,
// and the engine moves them the way it moves anybody through a door. A
// person who walked away from the door, or into another place, is told to
// press it again. Nothing is retried.
//
// A PICK OF TIERS (#8101). Patrick, 6 Dec 2026: the tier is picked at the
// door, and there is one copy of each tier per dungeon, live on the server
// only while somebody is in it. A door that is one of a place's ways in, in
// game/data/dungeon-tiers.json (read through the dungeon loot block's
// TIER_PLACES), offers every tier the place has: a button for each, the
// picked tier's enemies, chests and who is inside its rooms, and one Enter. The
// lowest tier is the place as Skyrim has it and is entered by the door, as
// above. A higher tier is its copy in Thornswood-Content.esp
// (scripts/mods/dungeon_copies.py): Enter puts the person in that tier's copy
// of the room the door opens into, at the spot the door's own teleport puts
// people in the original, which the content build checks against the masters'
// doors. The way out of a copy is the original's door out, so leaving comes
// out where the place's door stands. Every other tiered place offers its one
// tier, as before.
//
// HOW MANY GO IN (#8107). Patrick's design, 6 Dec 2026: tier 3 is 2 to 4
// people recommended, and tier 4 needs an organised group of 3 or more. The
// panel says the picked tier's group size, and for a tier with a minimum how
// many of the party stand at the door (within GROUP_REACH, same cell). Enter
// takes the party in together once all of it at the door is ready (#9328),
// and at a tier with a minimum it refuses, with the count, when fewer than
// that go in together; Go in without the party is one. Every door into a
// tier 4 place asks this. Tier 3 has no hard minimum: it recommends 2 to 4
// and lets anybody in (Patrick's answer, 7 Dec 2026).
//
// The panel itself is game/ui/thornswood-dungeon.js. The view goes out on
// the owner-only property thornswoodDungeonView, the way the ride panel's
// does, and its buttons send the /dungeon lines listed above command below.
// A built dungeon (#9179) over the same rooms offers its own tiers instead,
// and its run is the tier: Enter takes the door, never a copy.
// ---------------------------------------------------------------------------
// ==== thornswood dungeon entry ====
(function () {
  'use strict';
  var g = globalThis;

  /*
    What a tier does to the enemies there, from the fork's
    MpActor::GetNpcHealthMultiplier and GetNpcDamageMultiplier (health
    1, 1.25, 1.5, 2, 2.5; damage 1, 1.1, 1.2, 1.35, 1.5 for tiers 1 to 5),
    in words. Tier 5 is the Legend tier (#8102).
  */
  var ENEMIES = {
    1: 'Its enemies are as Skyrim made them.',
    2: 'Its enemies have a quarter more health and hit a tenth harder.',
    3: 'Its enemies have half again as much health and hit a fifth harder.',
    4: 'Its enemies have twice the health and hit about a third harder.',
    5: 'Its enemies have two and a half times the health and hit half again as hard.'
  };
  var TIER_WORD = { 1: 'Tier 1', 2: 'Tier 2', 3: 'Tier 3', 4: 'Tier 4', 5: 'Tier 5' };
  // The fewest people of a party going in together, by tier (#8107).
  var GROUP_MIN = { 4: 3 };
  var GROUP_WORDS = {
    3: 'It is best with 2 to 4 people.',
    4: 'It needs 3 or more people from your party going in together.'
  };
  // A few steps from the door: where a party gathers before going in.
  var GROUP_REACH = 800;
  var TOP_TIER = 5;
  // How far from the door Enter still goes in: the reach of a press.
  var REACH = 400;
  var PANEL_PROPERTY = 'thornswoodDungeonView';

  var state = g.__thornswoodDungeonEntryState || { asked: {}, cellOfDoor: {}, shownAt: 0 };
  g.__thornswoodDungeonEntryState = state;
  // The one press Enter makes, let through by onActivate below.
  var entering = null;
  var ASK_MS = 120000;

  function dlog() {
    var a = ['[dungeon door]'];
    for (var i = 0; i < arguments.length; i++) a.push(arguments[i]);
    log.apply(null, a);
  }

  function loot() { return g.__thornswoodDungeonLoot || null; }
  function prop() { return g.__thornswoodProperty || null; }

  function lower(s) { return String(s || '').toLowerCase(); }

  function tierOfCell(cell) {
    var l = loot();
    if (!l || !l.tierOf || !cell) return 0;
    var t = Number(l.tierOf(lower(cell))) || 0;
    return t >= 1 && t <= TOP_TIER ? t : 0;
  }

  /* The doors whose building is each tiered cell, from the door table. */
  var doorsInto = null;
  function doorsIntoCell(cell) {
    if (!doorsInto) {
      doorsInto = {};
      var table = typeof BUILDING_BY_DOOR !== 'undefined' ? BUILDING_BY_DOOR : {};
      for (var door in table) {
        if (!Object.prototype.hasOwnProperty.call(table, door)) continue;
        var to = lower(table[door]);
        if (!tierOfCell(to)) continue;
        (doorsInto[to] = doorsInto[to] || []).push(door);
      }
    }
    return doorsInto[lower(cell)] || [];
  }

  /* Where a door stands, read once from the server. '' when it cannot be read. */
  function cellOfDoor(doorDesc) {
    if (Object.prototype.hasOwnProperty.call(state.cellOfDoor, doorDesc)) return state.cellOfDoor[doorDesc];
    var cell = '';
    try {
      var id = mp.getIdFromDesc(doorDesc);
      cell = id ? lower(mp.get(id, 'worldOrCellDesc')) : '';
    } catch (e) {
      dlog('could not read where door', doorDesc, 'stands:', String(e));
      cell = '';
    }
    state.cellOfDoor[doorDesc] = cell;
    return cell;
  }

  /*
    Every tiered cell joined to this one by doors: the place. Walks only the
    doors into each cell it reaches, so only one dungeon's doors are read.
  */
  function placeOf(cell) {
    cell = lower(cell);
    var seen = {};
    if (!tierOfCell(cell)) return seen;
    var todo = [cell];
    seen[cell] = true;
    while (todo.length) {
      var here = todo.pop();
      var doors = doorsIntoCell(here);
      for (var i = 0; i < doors.length; i++) {
        var from = cellOfDoor(doors[i]);
        if (from && !seen[from] && tierOfCell(from)) { seen[from] = true; todo.push(from); }
      }
    }
    return seen;
  }

  function profileOf(actorId) {
    try { return Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { return 0; }
  }
  function cellOfActor(actorId) {
    try { return lower(mp.get(actorId, 'worldOrCellDesc')); } catch (e) { return ''; }
  }

  /* Who is inside the place now, and how many of them are in this person's party. */
  function inside(place, actorId) {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    var mine = {};
    var soc = g.__thornswoodSocial;
    var pid = profileOf(actorId);
    if (soc && soc.partyOf && pid) {
      var party = soc.partyOf(pid);
      var members = (party && party.members) || [];
      for (var m = 0; m < members.length; m++) mine[members[m]] = true;
    }
    var out = { people: 0, party: 0 };
    for (var i = 0; i < online.length; i++) {
      if (online[i] === actorId) continue;
      if (!place[cellOfActor(online[i])]) continue;
      out.people++;
      var other = profileOf(online[i]);
      if (other && mine[other]) out.party++;
    }
    return out;
  }

  /*
    The places with a pick of tiers, by each of their ways in: lower-case door
    desc to { place, way }. Read once from the dungeon loot block's table.
  */
  var waysIn = null;
  function wayInOf(doorDesc) {
    if (!waysIn) {
      waysIn = {};
      var l = loot();
      var places = (l && l.TIER_PLACES) || [];
      for (var i = 0; i < places.length; i++) {
        var ways = places[i].waysIn || {};
        for (var door in ways) {
          if (Object.prototype.hasOwnProperty.call(ways, door)) waysIn[lower(door)] = { place: places[i], way: ways[door] };
        }
      }
    }
    return waysIn[lower(doorDesc)] || null;
  }

  /* The rooms of one tier of a table place: its own for the lowest, its copy's for the rest. */
  function roomsOfTier(place, tier) {
    var out = {};
    if (Number(tier) === Number(place.tiers[0])) {
      for (var i = 0; i < place.cells.length; i++) out[lower(place.cells[i])] = true;
      return out;
    }
    var copy = (place.copies || {})[String(tier)];
    var cells = (copy && copy.cells) || {};
    for (var c in cells) {
      if (Object.prototype.hasOwnProperty.call(cells, c)) out[lower(cells[c])] = true;
    }
    return out;
  }

  /* What people call the place: the building's name, read out of its cell. */
  function placeName(building) {
    var table = typeof BUILDING_NAME !== 'undefined' ? BUILDING_NAME : {};
    var name = Object.prototype.hasOwnProperty.call(table, building) ? String(table[building] || '') : '';
    return name || 'This place';
  }

  function chestLine(tier) {
    var l = loot();
    var span = l && l.GOLD_SPAN ? l.GOLD_SPAN[tier] : null;
    var rest = l && l.RETURN_MIN ? Number(l.RETURN_MIN[tier]) || 0 : 0;
    if (!span || !rest) return '';
    return 'Its chests hold ' + span[0] + ' to ' + span[1] + ' gold, and each fills again ' +
      rest + ' minutes after it is opened.';
  }

  function insideLine(who) {
    if (!who.people) return 'Nobody else is inside now.';
    return who.people === 1 ? '1 other person is inside now.' : who.people + ' other people are inside now.';
  }

  function engineState(cell) {
    var system = g.__thornswoodDungeons;
    return system && system.entryState ? system.entryState(cell) : null;
  }

  function partyAtDoor(actorId, ask) {
    var soc = g.__thornswoodSocial, pid = profileOf(actorId);
    var party = soc && soc.partyOf && soc.partyOf(pid);
    if (!party || party.members.length < 2 || !ask) return [];
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { return []; }
    // Inside is any room of the place, a table place's copies too (#8101).
    var insidePlace = placeOf(lower(ask.building));
    var found = wayInOf(ask.desc || '');
    if (found) found.place.tiers.forEach(function (t) { Object.assign(insidePlace, roomsOfTier(found.place, t)); });
    return online.filter(function (other) {
      return party.members.indexOf(profileOf(other)) >= 0 && !insidePlace[cellOfActor(other)];
    });
  }

  function isReady(actorId, ask) {
    var value = state.asked[actorId];
    return !!(value && value.ready && value.door === ask.door && (value.tier||0)===(ask.tier||0) && Date.now() - value.at < ASK_MS && near(actorId, ask.door));
  }

  function refreshParty(actorId, ask) {
    var others = partyAtDoor(actorId, ask);
    others.forEach(function (id) {
      var value = state.asked[id];
      if (value && value.door === ask.door && near(id, ask.door)) show(id, view(value.building, id, ''));
    });
    return others;
  }

  /*
    Where the tier 5 of a table place stands: { state, factions, faction }
    from the legends block, and member: whether this person may fight for it
    (a faction's Legend, #8110).
  */
  function legendOf(name, actorId) {
    var L = g.__thornswoodLegends;
    var out = L && L.standing && name ? L.standing(name) : { state: '' };
    var pid = 0;
    try { pid = actorId ? Number(mp.get(actorId, 'profileId')) || 0 : 0; } catch (e) { pid = 0; }
    out.member = !!(L && L.mayFight && name && pid && L.mayFight(name, pid));
    return out;
  }
  function factionWords(name) {
    var L = g.__thornswoodLegends;
    return L && L.theFaction ? L.theFaction(name) : name;
  }
  function eitherWords(names) {
    var L = g.__thornswoodLegends;
    return L && L.eitherFaction ? L.eitherFaction(names) : names.join(' or ');
  }
  function factionOnly(names) {
    return 'Only the people of ' + eitherWords(names) + ' go in: whichever clears it takes it as its base.';
  }
  var SEALED = 'Its way in is sealed. It opens as a Legend when one of the open Legends is cleared.';
  /* The Legend a door asked at leads into: its table place, or its room's. */
  function sealedName(ask) {
    var way = wayInOf(ask.desc);
    return way ? String(way.place.name) : legendName(lower(ask.building));
  }
  /* The table place a tiered room belongs to as a Legend, or ''. */
  function legendName(cell) {
    var L = g.__thornswoodLegends;
    return L && L.placeOfRoom ? L.placeOfRoom(cell) : '';
  }

  /*
    A LEGEND'S STANDING (#8112, legends.ts), for a tier 5 at this door: a
    place that waits in the line is sealed and lets nobody in; a cleared one
    is entered as before and says it was cleared; a faction's Legend lets in
    only its factions' people (#8110). Changes the view in place.
  */
  function standingOn(out, legend) {
    if (!legend) return;
    if (legend.state === 'waiting') {
      out.enemies = SEALED;
      out.chests = '';
      out.canEnter = false;
      out.status = 'This place is sealed';
    } else if (legend.state === 'cleared') {
      out.enemies = 'It was cleared on the ' + legend.date + '. Nothing that fights is left in it.' +
        (legend.faction ? ' It is the base of ' + factionWords(legend.faction) + '.' : '');
      out.chests = 'Its chests do not fill again.';
      out.status = 'This place is cleared';
    } else if (legend.factions && legend.factions.length && !legend.member) {
      out.enemies = factionOnly(legend.factions);
      out.chests = '';
      out.canEnter = false;
      out.status = 'This place is for its factions';
    } else if (legend.factions && legend.factions.length) {
      out.chests = (out.chests ? out.chests + ' ' : '') + 'Whichever of ' + eitherWords(legend.factions) +
        ' clears it takes it as its base.';
    }
  }

  /*
    The tiers this door offers, the lowest first: a built dungeon's own
    (#9179, its run picks the tier), else a table place's, each a copy
    (#8101), else the one tier of its cell.
  */
  function offeredAt(cell, found) {
    var engine = engineState(cell);
    if (engine) return { engine: engine, tiers: engine.offered || [engine.tier] };
    if (found) return { engine: null, tiers: found.place.tiers.map(Number) };
    return { engine: null, tiers: [tierOfCell(cell)] };
  }

  /*
    What the panel shows for this door: a button for each tier it offers,
    and the picked tier's enemies, chests and who is inside its rooms. A
    table place counts the picked tier's own rooms, its copy for a higher
    tier; anywhere else the whole place.
  */
  function view(building, actorId, note, doorDesc) {
    var cell = lower(building);
    var ask = state.asked[actorId];
    var found = wayInOf(doorDesc || (ask && ask.desc) || '');
    var at = offeredAt(cell, found), engine = at.engine, choices = at.tiers;
    var tier = ask && choices.indexOf(ask.tier) >= 0 ? ask.tier : engine && engine.tier || choices[0];
    if (ask && choices.indexOf(ask.tier) < 0) { ask.tier = tier; ask.ready = false; }
    var rooms = found && !engine ? roomsOfTier(found.place, tier) : placeOf(cell);
    var who = inside(rooms, actorId);
    // Tier 1: how many of the character's runs are left (#8103), read in the tier's first room.
    var l = loot();
    var room = found && !engine ? Object.keys(rooms)[0] : cell;
    var runs = tier === 1 && room && l && typeof l.runsLine === 'function' && !engine ? l.runsLine(actorId, room) : '';
    var members = partyAtDoor(actorId, ask);
    var readyCount = members.filter(function (id) { return isReady(id, ask); }).length;
    var limit = choices.indexOf(1)>=0 && l && typeof l.runsRemaining === 'function' ? l.runsRemaining(actorId, cell) : null;
    var out = {
      open: true, name: found ? String(found.place.name) : placeName(building), tier: tier, offered:choices.map(function(t){return {tier:t,gold:l&&l.GOLD_SPAN&&l.GOLD_SPAN[t],locked:t===1&&l&&l.canEnterManaged&&engine&&!l.canEnterManaged(actorId,cell,engine.runId)};}), tierWord: TIER_WORD[tier], of: TOP_TIER,
      enemies: ENEMIES[tier], chests: chestLine(tier), inside: insideLine(who),
      people: who.people, party: who.party, runs: runs || '', runsLeft: limit, note: note || runs || '',
      group: groupLine(tier, ask ? partyHere(actorId, ask.door) : 1),
      partyCount: members.length, readyCount: readyCount, ready: !!(ask && ask.ready),
      canEnter: !(tier===1&&engine&&l&&l.canEnterManaged&&!l.canEnterManaged(actorId,cell,engine.runId)) && (members.length < 2 || readyCount === members.length)
    };
    if (tier === TOP_TIER && !engine) standingOn(out, legendOf(found ? String(found.place.name) : legendName(cell), actorId));
    return out;
  }

  try {
    mp.makeProperty(PANEL_PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value;',
        '    if (!v || typeof v !== "object") { return; }',
        '    var st = ctx.state;',
        '    if (!st) { return; }',
        '    if (st.thornswoodDungeonAt === v.at) { return; }',
        '    st.thornswoodDungeonAt = v.at;',
        '    var body = JSON.stringify(v);',
        '    var src = "(function(){try{" +',
        '      "var d=" + body + ";" +',
        '      "if(window.thornswoodDungeon&&window.thornswoodDungeon.setData){window.thornswoodDungeon.setData(d);}" +',
        '      "}catch(e){/* no panel on the page yet: the next send draws it */}})();";',
        '    try { ctx.sp.browser.executeJavaScript(src); } catch (e) { /* the page is not up: the next send draws it */ }',
        '  } catch (e) { /* an owner script has nowhere to say it; the server logs each send */ }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load. harmless. */ }

  function show(actorId, payload) {
    var v = JSON.parse(JSON.stringify(payload));
    state.shownAt = Math.max(Date.now(), state.shownAt + 1);
    v.at = state.shownAt;
    try { mp.set(actorId, PANEL_PROPERTY, v); } catch (e) {
      dlog('could not send the panel to', Number(actorId).toString(16) + ':', String(e));
    }
  }

  /*
    Called from onActivate for every door press by a person, after the locks.
    '' lets the press go on. 'asked' means the panel went up and the press is
    refused.
  */
  function pressed(actorId, refrId, doorDesc) {
    if (entering && entering.actor === actorId && entering.door === refrId) return '';
    if (!doorDesc || profileOf(actorId) <= 0) return '';
    var table = typeof BUILDING_BY_DOOR !== 'undefined' ? BUILDING_BY_DOOR : {};
    if (!Object.prototype.hasOwnProperty.call(table, doorDesc)) return '';
    var building = String(table[doorDesc]);
    var cell = lower(building);
    if (!tierOfCell(cell)) return '';
    var p = prop();
    if (p && p.wayOut && p.wayOut(doorDesc)) return '';
    if (placeOf(cell)[cellOfActor(actorId)]) return '';
    var dungeonState = engineState(cell);
    if (dungeonState && dungeonState.status === 'cooldown') { return ''; }
    var lowest = offeredAt(cell, wayInOf(doorDesc)).tiers[0];
    state.asked[actorId] = { door: refrId, desc: doorDesc, building: building, at: Date.now(), tier: dungeonState && dungeonState.tier || lowest };
    show(actorId, view(building, actorId, '', doorDesc));
    if (partyAtDoor(actorId, state.asked[actorId]).length > 1) refreshParty(actorId, state.asked[actorId]);
    dlog(Number(actorId).toString(16), 'asked at the door into', placeName(building), '(tier ' + tierOfCell(cell) + ')');
    return 'asked';
  }

  function near(actorId, refrId, reach) {
    var r = reach || REACH;
    try {
      if (lower(mp.get(actorId, 'worldOrCellDesc')) !== lower(mp.get(refrId, 'worldOrCellDesc'))) return false;
      var a = mp.get(actorId, 'pos'), b = mp.get(refrId, 'pos');
      if (!a || !b) return false;
      var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
      return dx * dx + dy * dy + dz * dz <= r * r;
    } catch (e) { return false; }
  }

  /* The person and every member of their party online and standing at this door (#8107). */
  function partyHere(actorId, doorId) {
    var count = 1;
    var soc = g.__thornswoodSocial;
    var pid = profileOf(actorId);
    var party = soc && soc.partyOf && pid ? soc.partyOf(pid) : null;
    var members = (party && party.members) || [];
    if (!members.length) return count;
    var mine = {};
    for (var m = 0; m < members.length; m++) mine[members[m]] = true;
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      if (online[i] === actorId) continue;
      var other = profileOf(online[i]);
      if (other && other !== pid && mine[other] && near(online[i], doorId, GROUP_REACH)) count++;
    }
    return count;
  }

  function groupLine(tier, here) {
    var words = GROUP_WORDS[tier] || '';
    if (!GROUP_MIN[tier] || !words) return words;
    return words + ' ' + (here === 1 ? 'You are on your own here now.' : here + ' of you are here now.');
  }

  /*
    Enter a higher tier: the person is put in that tier's copy of the room the
    door opens into, where the door puts people in the original. The table's
    rot is radians, as the door's teleport has it; the server's is degrees.
  */
  function enterCopy(actorId, ask, tier) {
    var found = wayInOf(ask.desc);
    var copy = found && (found.place.copies || {})[String(tier)];
    var room = copy && copy.cells ? copy.cells[found.way.room] : '';
    if (!room) {
      dlog('no tier', tier, 'copy of', found ? found.way.room : '?', 'behind', ask.desc);
      return { line: 'That tier has no way in here. Tell staff with /helpme.', close: true };
    }
    var deg = 180 / Math.PI;
    try {
      mp.set(actorId, 'locationalData', {
        cellOrWorldDesc: room,
        pos: [found.way.pos[0], found.way.pos[1], found.way.pos[2]],
        rot: [found.way.rot[0] * deg, found.way.rot[1] * deg, found.way.rot[2] * deg]
      });
    } catch (e) {
      dlog('Enter tier', tier, 'at', ask.desc, 'for', Number(actorId).toString(16), 'did not go:', String(e));
      return { line: 'The door did not open. Tell staff with /helpme.', close: true };
    }
    var stuck = g.__thornswoodStuck;
    if (stuck && stuck.resetTrail) stuck.resetTrail(actorId);
    dlog(Number(actorId).toString(16), 'went into', placeName(ask.building), 'at tier', tier, '(' + room + ')');
    return { line: '', close: true };
  }

  /*
    Enter: the tier picked at the door (ask.tier). A built dungeon's tier,
    and a table place's lowest, is the same door pressed again for this
    person, and let through; a table place's higher tier is its copy
    (enterCopy).
  */
  function enter(actorId) {
    var ask = state.asked[actorId];
    delete state.asked[actorId];
    if (!ask) return { line: 'Press the door again to go in.', close: true };
    if (Date.now() - ask.at > ASK_MS || !near(actorId, ask.door)) return { line: 'You are no longer at the door. Press it again to go in.', close: true };
    var found = wayInOf(ask.desc);
    var at = offeredAt(lower(ask.building), found);
    var tier = at.tiers.indexOf(ask.tier) >= 0 ? ask.tier : at.tiers[0];
    // A Legend that waits in the line is sealed (#8112), and only a faction's
    // people go into its Legend until it is cleared (#8110).
    if (tier === TOP_TIER && !at.engine) {
      var legend = legendOf(sealedName(ask), actorId);
      if (legend.state === 'waiting') return { line: SEALED, close: true };
      if (legend.state === 'open' && legend.factions && legend.factions.length && !legend.member) {
        return { line: factionOnly(legend.factions), close: true };
      }
    }
    if (!at.engine && found && tier !== at.tiers[0]) return enterCopy(actorId, ask, tier);
    entering = { actor: actorId, door: ask.door };
    try {
      mp.callPapyrusFunction('method', 'ObjectReference', 'Activate',
        { type: 'form', desc: ask.desc }, [{ type: 'form', desc: mp.getDescFromId(actorId) }, false]);
    } catch (e) {
      dlog('Enter at', ask.desc, 'for', Number(actorId).toString(16), 'did not go:', String(e));
      return { line: 'The door did not open. Tell staff with /helpme.', close: true };
    } finally {
      entering = null;
    }
    dlog(Number(actorId).toString(16), 'went into', placeName(ask.building));
    return { line: '', close: true };
  }

  /*
    /dungeon tier <n>   the panel's button for a tier the door offers
    /dungeon ready      the panel's Ready, for a party at the door
    /dungeon refresh    the panel asking again while a party gets ready
    /dungeon enter      the panel's Enter: the picked tier, the party with it
    /dungeon solo       the panel's Go in without the party
    /dungeon back       the panel's Turn back, or Escape
    Nobody is told to type any of them (#8088).
  */
  function command(parts, actorId, profileId, toProfile) {
    var what = String((parts && parts[1]) || '').toLowerCase();
    if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
    var ask = state.asked[actorId];
    if(what==='tier' && ask && Date.now()-ask.at<ASK_MS && near(actorId,ask.door)) {
      var choice=Number(parts[2]);
      if(offeredAt(lower(ask.building), wayInOf(ask.desc)).tiers.indexOf(choice)>=0){
        ask.tier=choice;ask.ready=false;
        refreshParty(actorId,ask);show(actorId,view(ask.building,actorId,''));
      }
      return true;
    }
    if (what === 'ready' && ask && Date.now() - ask.at < ASK_MS && near(actorId, ask.door)) {
      ask.ready = !ask.ready;
      refreshParty(actorId, ask);
      return true;
    }
    if (what === 'refresh' && ask && near(actorId, ask.door) && Date.now() - ask.at < ASK_MS) {
      show(actorId, view(ask.building, actorId, ''));
      return true;
    }
    if (what === 'enter' || what === 'solo') {
      var group = what === 'enter' && ask ? partyAtDoor(actorId, ask) : [];
      if (group.length > 1 && !group.every(function (id) { return isReady(id, ask); })) {
        toProfile(profileId, 'Everyone outside must be at the door and ready. You may go in alone.');
        show(actorId, view(ask.building, actorId, 'Waiting for the party.'));
        return true;
      }
      if (group.length < 2) group = [actorId];
      // A tier with a minimum takes that many going in together (#8107).
      var picked = ask ? offeredAt(lower(ask.building), wayInOf(ask.desc)) : null;
      var pickedTier = picked ? (picked.tiers.indexOf(ask.tier) >= 0 ? ask.tier : picked.tiers[0]) : 0;
      var need = GROUP_MIN[pickedTier] || 0;
      if (need && group.length < need) {
        var refused = TIER_WORD[pickedTier] + ' needs ' + need + ' or more people from your party going in together, and ' +
          (group.length === 1 ? 'you are on your own' : 'only ' + group.length + ' of you are') + '. Gather your party at the door, each ready.';
        dlog(Number(actorId).toString(16), 'refused tier', pickedTier, 'at', ask.desc + ':', group.length, 'of', need, 'going in');
        toProfile(profileId, refused);
        show(actorId, view(ask.building, actorId, refused));
        return true;
      }
      if(ask && Date.now()-ask.at<ASK_MS && near(actorId,ask.door)) {
        var cell=lower(ask.building), director=g.__thornswoodDungeons, current=engineState(cell), l=loot();
        if(current && director && director.selectEntryTier) {
          var tier=ask.tier||current.tier;
          if(tier===1 && l && l.canEnterManaged && group.some(id=>!l.canEnterManaged(id,cell,current.runId))){
            show(actorId,view(ask.building,actorId,'Tier 1 is locked for a member of the party.'));return true;
          }
          var run=director.selectEntryTier(cell,tier);
          if(!run || tier===1 && l && l.reserveManaged && !l.reserveManaged(group,cell,run.id)){
            show(actorId,view(ask.building,actorId,'The selected run could not be reserved. Choose again.'));return true;
          }
        }
      }
      group.forEach(function (id) {
        var done = enter(id);
        if (done.line) toProfile(profileOf(id), done.line);
        show(id, { open: false });
      });
      return true;
    }
    if (what === 'back') {
      delete state.asked[actorId];
      show(actorId, { open: false });
      if (ask && partyAtDoor(actorId, ask).length > 1) refreshParty(actorId, ask);
      return true;
    }
    return true;
  }

  g.__thornswoodDungeonEntry = {
    pressed: pressed, command: command, view: view, placeOf: placeOf, tierOfCell: tierOfCell, wayInOf: wayInOf,
    insideLine: insideLine, chestLine: chestLine, ENEMIES: ENEMIES, PANEL_PROPERTY: PANEL_PROPERTY, REACH: REACH,
    GROUP_MIN: GROUP_MIN, GROUP_REACH: GROUP_REACH, partyHere: partyHere
  };
})();
// ==== end thornswood dungeon entry ====
