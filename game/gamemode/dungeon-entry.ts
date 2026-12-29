// ---------------------------------------------------------------------------
// THE DUNGEON DOOR ASKS FIRST (#8088).
//
// Patrick, 6 Dec 2026: "we also need a gui popup or whatever when you try to
// enter a dungeon that warns you that it is active and which tier". E on a
// door into a cave, a dungeon or a sewer that has a dungeon tier does not open
// it. It opens a panel that names the place, says its tier, possible enemies
// and the remaining tier 1 runs. Enter goes in; Turn back, or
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
// A door the tier table names as a way in asks. Any other does not when it is
// a way out (WAY_OUT) or a way back into one tier's copy (a waysOut entry with
// a tier, #9541). None asks when the person pressing it already stands in the
// same place: a place is every tiered cell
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
// picked tier's possible enemies, and one Enter. The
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
// many of the party stand at the door (within GROUP_REACH, same cell). The
// leader's Enter (below) takes the ready party in, and at a tier with a
// minimum it refuses, with the count, when fewer than that go in together.
// While that many are fighting in the tier already, anybody may join them,
// alone or in a smaller party (Patrick, 27 Dec 2026, A on q-9587-tier4-join).
// A member who follows a leader already inside is not counted again. Every
// door into a tier 4 place asks this. Tier 3 has no hard minimum: it recommends 2 to 4
// and lets anybody in (Patrick's answer, 7 Dec 2026).
//
// THE PARTY'S LEADER DECIDES (#8998). Patrick, 13 Dec 2026, in the Main
// playtest post: "Party Leader controls difficulty and decides when party
// enters", and on 20 Dec (his page, q-8998-party-tier-picker, answer A):
// the leader decides and round seven's Ready stays. So in a party of two or
// more (social's partyOf):
//   - only the leader picks the tier. Another member's panel shows the tier
//     the leader picked at this door and a Ready button, and says the leader
//     picks the tier and takes the party in;
//   - the leader's Enter takes in, at the leader's tier, every member who is
//     at the door and ready for that tier. A change of tier unreadies them;
//   - nobody else in the party goes in on their own: a member's Enter goes
//     nowhere while the leader is outside. Once the leader is inside one of
//     the place's tiers, a member at the door is offered that tier only, and
//     Enter takes them to the party.
// The rule is read again on every press, so a panel left open from before a
// change of leader goes only as the party now stands.
//
// FOR ONE PERSON. Patrick's design, 6 Dec 2026: a few special tier 3
// dungeons for lone wolves, with a short line of work. A place's solo names
// the tiers (dungeon-tiers.json). One person goes in there at a time: the
// leader of a party goes in without it, and the door is shut to everybody
// else until whoever is inside is out. Somebody who lost their connection in
// there keeps the place for ALONE_MS, as a dungeon waits for them.
//
// The panel itself is game/ui/thornswood-dungeon.js. The view goes out on
// the owner-only property thornswoodDungeonView, the way the ride panel's
// does, and its buttons send the /dungeon lines listed above command below.
// A built dungeon (#9179) over the same rooms offers its own tiers instead.
// Over a table place each tier is a run of its own in that tier's rooms
// (dungeons.ts, inRooms), so groups at different tiers are in at once
// (Patrick, 20 Dec 2026), and Enter goes in as above: the door for the
// lowest, the copy for the rest. Anywhere else its one run is the tier, and
// Enter takes the door.
//
// AN OUTDOOR CAMP (#9587, dungeon-camps.ts) has no door: coming near it is the
// press (approach), its end chest stands for the door, and being near is being
// at it. Everything else is as at a door that offers a pick of tiers, except
// that Enter moves nobody: the picked tier's enemies come to the camp, and
// going up to it is going in. Its panel stays while the person does.
// ---------------------------------------------------------------------------
// ==== thornswood dungeon entry ====
(function () {
  'use strict';
  var g = globalThis;

  var TIER_WORD = { 1: 'Tier 1', 2: 'Tier 2', 3: 'Tier 3', 4: 'Tier 4', 5: 'Tier 5' };
  // The fewest people of a party going in together, by tier (#8107).
  // A Legend's 4 is Patrick's answer A on q-dun-legend-party, 27 Dec 2026.
  var GROUP_MIN = { 4: 3, 5: 4 };
  var GROUP_WORDS = {
    3: 'It is best with 2 to 4 people.',
    4: 'It needs 3 or more people from your party going in together.',
    5: 'It needs 4 or more people from your party going in together.'
  };
  var SOLO_WORDS = 'It is made for one person. You go in alone, and nobody else goes in until you are out.';
  var SOLO_TAKEN = 'Somebody is in there on their own. One person goes in at a time.';
  var SOLO_LEADER = 'Your party\'s leader is in there alone. Only one person goes in at a time.';
  var ALONE_MS = 5 * 60000;
  var CAMP_WORDS = 'Its tier {tier} enemies are there now. A higher tier brings more of them, and makes all of them tougher.';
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
  function camps() { return g.__thornswoodDungeonCamps || null; }
  /* Whether an ask still stands: a door's for a while, a camp's until they leave it. */
  function fresh(ask) { return !!ask && (ask.camp === true || Date.now() - ask.at < ASK_MS); }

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
    var c = camps(), fighting = c ? c.roomIn(actorId) : '';
    if (fighting) return fighting;
    try { return lower(mp.get(actorId, 'worldOrCellDesc')); } catch (e) { return ''; }
  }

  /*
    The places with a pick of tiers, by each of their ways in: lower-case door
    desc to { place, way }. Read once from the dungeon loot block's table.
  */
  var waysIn = null;
  function wayInOf(doorDesc) {
    var c = camps(), camp = c && c.placeOf(doorDesc);
    if (camp) return { place: camp, way: { room: lower(doorDesc) } };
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

  /*
    A way out that leads back into one tier's copy (a waysOut entry with a
    tier, #9541): the Tribune's door back into Labyrinthian, which only tier 5
    reaches, leads into tier 5's Thoroughfare. Whoever stands at it came from
    that tier, and the door can take them nowhere else, so it asks nothing.
  */
  var waysBack = null;
  function wayBackOf(doorDesc) {
    if (!waysBack) {
      waysBack = {};
      var l = loot();
      var places = (l && l.TIER_PLACES) || [];
      for (var i = 0; i < places.length; i++) {
        var ways = places[i].waysOut || {};
        for (var door in ways) {
          if (Object.prototype.hasOwnProperty.call(ways, door) && ways[door].tier) waysBack[lower(door)] = Number(ways[door].tier);
        }
      }
    }
    return waysBack[lower(doorDesc)] || 0;
  }

  /* A door that is a way out of a tiered place only, from the same table. */
  function onlyOut(doorDesc) {
    return ((loot() || {}).TIER_PLACES || []).some(function (p) {
      return Object.keys(p.waysOut || {}).some(function (d) { return lower(d) === lower(doorDesc); });
    });
  }

  /*
    Where staff who go to a dungeon stand: outside, in front of its door, at
    the spot the game puts whoever walks out of it (teleport.ts, doorAt).
    rooms is every room of it. Of several ways in, one in Skyrim or on
    Solstheim comes first, then one in another open world, then one in the
    building before it, and in each of those a door that asks for a tier.
    null when no door of it can be stood at. An outdoor camp has no door: its
    spot is on the way to it, just before the panel opens.
  */
  function frontOf(rooms) {
    var look = g.__thornswoodLookups, p = prop(), best = null, camp = camps() && camps().frontOf(rooms);
    if (camp) return camp;
    if (!look || !look.doorAt) return null;
    Object.keys(rooms).sort().forEach(function (room) {
      doorsIntoCell(room).forEach(function (door) {
        if (p && p.wayOut && p.wayOut(door) || onlyOut(door)) return;
        var at = look.doorAt(door);
        if (!at || at.none || rooms[lower(at.desc)]) return;
        var far = !WORLDSPACES.has(at.desc) ? 4 : ownWorldOf(at.desc) && lower(at.desc) !== '800:dragonborn.esm' ? 2 : 0;
        var turn = far + (wayInOf(door) ? 0 : 1);
        if (!best || turn < best.turn) best = { turn: turn, spot: { desc: at.desc, pos: at.pos, rot: at.rot } };
      });
    });
    return best && best.spot;
  }

  /* The rooms of one tier of a table place: its own for the lowest, its copy's for the rest. */
  function roomsOfTier(place, tier) {
    var out = {};
    if (place.camp) { if (camps().tier(place.cells[0]) === Number(tier)) out[place.cells[0]] = true; return out; }
    if (Number(tier) === Number(place.tiers[0])) {
      for (var i = 0; i < place.cells.length; i++) out[lower(place.cells[i])] = true;
      return out;
    }
    var copy = (place.copies || {})[String(tier)];
    var cells = (copy && copy.cells) || {};
    for (var c in cells) {
      if (Object.prototype.hasOwnProperty.call(cells, c)) out[lower(cells[c])] = true;
    }
    // A worldspace only that tier gets into: Morokei's chamber (#9540).
    Object.keys((copy && copy.shared) || {}).forEach(function (w) { out[lower(w)] = true; });
    return out;
  }

  /*
    A tier for one person: whether this one is, and whether somebody else has
    it now, or had it when their connection went (cutOff: actor to when).
  */
  if (!state.cutOff) state.cutOff = {};
  function solo(place, tier) { return !!place && (place.solo || []).indexOf(Number(tier)) >= 0; }
  function soloTaken(place, tier, actorId) {
    if (!solo(place, tier)) return false;
    var rooms = roomsOfTier(place, tier), online = [], now = Date.now();
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    var gone = Object.keys(state.cutOff).map(Number).filter(function (id) {
      if (now - state.cutOff[id] < ALONE_MS && online.indexOf(id) < 0) return true;
      delete state.cutOff[id];
      return false;
    });
    return online.concat(gone).some(function (id) { return id !== actorId && !!rooms[cellOfActor(id)]; });
  }
  /* Somebody left the game (character-creation.ts, the offline pass). Kept only for one who was in a place for one person. */
  function wentOut(actorId) {
    var cell = cellOfActor(actorId), l = loot();
    ((l && l.TIER_PLACES) || []).forEach(function (place) {
      (place.solo || []).forEach(function (t) { if (roomsOfTier(place, t)[cell]) state.cutOff[actorId] = Date.now(); });
    });
  }

  /*
    What people call the place: the building's name, read out of its cell, or
    where the game gives the cell none, what the roster block calls it, less
    its hold, and for a worldspace, which no door table names, what the tier
    table calls it. A room is asked for in any case: the tier tables keep it in
    small letters, and the engine finds a plugin only by its name as written,
    so it is asked with the door table's own spelling. Asked with the small
    letters, 107 of 150 dungeons had no name on the staff's page.
  */
  var namesByRoom = null;
  function nameOf(room) {
    if (!namesByRoom) {
      namesByRoom = {};
      var names = typeof BUILDING_NAME !== 'undefined' ? BUILDING_NAME : {}, doors = typeof BUILDING_BY_DOOR !== 'undefined' ? BUILDING_BY_DOOR : {};
      Object.keys(names).forEach(function (b) { namesByRoom[lower(b)] = String(names[b] || ''); });
      Object.keys(doors).forEach(function (d) {
        var b = String(doors[d]), said = g.__thornswoodPlaceName;
        if (!namesByRoom[lower(b)] && tierOfCell(b) && said) namesByRoom[lower(b)] = String(said(b) || '').replace(/, [^,]+$/, '');
      });
      ((loot() || {}).TIER_PLACES || []).forEach(function (p) {
        (p.cells || []).forEach(function (c) { if (!namesByRoom[lower(c)]) namesByRoom[lower(c)] = String(p.name || ''); });
      });
    }
    return namesByRoom[lower(room)] || '';
  }

  function listed(words) {
    if (words.length < 2) return words.join('');
    return words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1];
  }
  // A place made for stealth (npc-population-policy.ts, roundOf).
  var QUIET_LINE = ' Most of them walk a round here, so you can slip past: crouch, and keep behind them.';
  /* What an omen does to a tier (dungeon-omens.ts), read in any room of it. */
  function omenLine(room) {
    var omens = g.__thornswoodDungeonOmens, o = omens && room ? omens.over(room) : null;
    return o ? ' There is an omen over it: ' + o.line + '.' : '';
  }
  function foesLine(place, tier) {
    var l = loot();
    var table = l && l.TIER_ENEMIES;
    if (place && place.camp) return 'Possible enemies: ' + listed(place.words[tier]) + '.';
    if (!table || !place) return '';
    var kinds = (place.enemies || {})[tier] || [];
    var words = [];
    for (var i = 0; i < kinds.length; i++) {
      var base = table.bases && table.bases[kinds[i]];
      if (base && base.word && words.indexOf(base.word) < 0) words.push(base.word);
    }
    return words.length ? 'Possible enemies: ' + listed(words) + '.' + (place.quiet ? QUIET_LINE : '') : '';
  }

  /* A tier of a place with copies whose run is cooling down: its button is shut until the run ends. */
  function coolingDown(engine, tier) {
    var run = engine && engine.runs && engine.runs[tier];
    return !!(run && run.status === 'cooldown');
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

  /*
    The party rule for this person at this door (#8998): null for somebody
    in no party of two or more; { leader: true } for its leader; for another
    member { leaderAsk } (the leader's open ask at this door, if any) and
    { follow: tier } once the leader is inside one of the place's tiers.
  */
  function partyRule(actorId, ask) {
    var soc = g.__thornswoodSocial, pid = profileOf(actorId);
    var party = soc && soc.partyOf && pid ? soc.partyOf(pid) : null;
    if (!party || !party.members || party.members.length < 2 || !party.leader) return null;
    if (Number(party.leader) === pid) return { leader: true, party: party };
    var leaderActor = soc.actorForProfile ? soc.actorForProfile(Number(party.leader)) : 0;
    var out = { leader: false, party: party, leaderActor: leaderActor || 0 };
    if (!leaderActor || !ask) return out;
    var leaderAsk = state.asked[leaderActor];
    if (leaderAsk && leaderAsk.door === ask.door && fresh(leaderAsk)) out.leaderAsk = leaderAsk;
    var where = cellOfActor(leaderActor);
    var found = wayInOf(ask.desc || '');
    if (where && found && !engineState(lower(ask.building))) {
      for (var i = 0; i < found.place.tiers.length; i++) {
        var t = Number(found.place.tiers[i]);
        if (roomsOfTier(found.place, t)[where]) { out.follow = t; return out; }
      }
    } else if (where && placeOf(lower(ask.building))[where]) {
      var running = engineState(lower(ask.building));
      out.follow = running && running.tier || tierOfCell(lower(ask.building));
    }
    return out;
  }

  var WAITING = 'Your party\'s leader picks the tier and takes the party in. Press Ready and wait for them at the door.';
  var WAITING_CAMP = 'Your party\'s leader picks the tier for the party. Press Ready and wait for them here.';
  function followLine(tier) {
    return 'Your party chose ' + TIER_WORD[tier] + '. Press Enter to join.';
  }

  /*
    WHO WAS TURNED AWAY, for staff (Patrick's design, 6 Dec 2026): who, at
    which dungeon and tier, and the words they were told. The newest
    REFUSED_KEPT since the server came up, for Staff, Content, Dungeons; the
    server's log has every one. The same person told the same thing again
    within REFUSED_SAME_MS is one row with a count. A member who waits for
    their leader was not turned away.
  */
  var REFUSED_KEPT = 100, REFUSED_SAME_MS = 5 * 60000;
  if (!state.refused) state.refused = [];
  function turnedAway(actorId, ask, tier, why) {
    var now = Date.now(), who = '', pid = profileOf(actorId);
    var soc = g.__thornswoodSocial, way = wayInOf(ask.desc || '');
    try { who = soc && soc.nameOfPerson ? soc.nameOfPerson(actorId) : ''; } catch (e) { who = ''; }
    var place = way ? String(way.place.name) : nameOf(ask.building);
    dlog(Number(actorId).toString(16), 'turned away from', place, 'tier', tier + ':', why);
    var was = state.refused.filter(function (r) { return r.pid === pid && r.place === place && r.tier === tier && r.why === why && now - r.at < REFUSED_SAME_MS; })[0];
    if (was) state.refused.splice(state.refused.indexOf(was), 1);
    state.refused.unshift({ at: now, pid: pid, who: who, place: place, tier: tier, why: why, times: was ? was.times + 1 : 1 });
    state.refused.length = Math.min(state.refused.length, REFUSED_KEPT);
  }

  function isReady(actorId, ask) {
    var value = state.asked[actorId];
    return !!(value && value.ready && value.door === ask.door && (value.tier||0)===(ask.tier||0) && fresh(value) && near(actorId, ask.door));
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
  /* A Legend that rests between two clears (#9577): shut, and when it opens. */
  function restingLine(legend) {
    var hours = Math.max(1, Math.ceil((legend.until - Date.now()) / 3600000));
    return 'It was cleared on the ' + legend.date + ' and is shut while it fills again, for about ' +
      hours + (hours === 1 ? ' hour' : ' hours') + ' more. It can be cleared ' + legend.left + '.';
  }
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
    place that waits in the line is sealed and lets nobody in; one that rests
    between two clears lets nobody in until it has filled (#9577); a cleared one
    is entered as before and says it was cleared; a faction's Legend lets in
    only its factions' people (#8110). Changes the view in place.
  */
  function standingOn(out, legend) {
    if (!legend) return;
    if (legend.state === 'cleared' || legend.state === 'waiting' || legend.state === 'resting') out.enemyKinds = '';
    if (legend.state === 'waiting') {
      out.access = SEALED;
      out.canEnter = false;
      out.status = 'This place is sealed';
    } else if (legend.state === 'resting') {
      out.access = restingLine(legend);
      out.canEnter = false;
      out.status = 'This place is resting';
    } else if (legend.state === 'cleared') {
      out.access = 'It was cleared on the ' + legend.date + '. Nothing that fights is left in it.' +
        (legend.faction ? ' It is the base of ' + factionWords(legend.faction) + '.' : '');
      out.status = 'This place is cleared';
    } else if (legend.factions && legend.factions.length && !legend.member) {
      out.access = factionOnly(legend.factions);
      out.canEnter = false;
      out.status = 'This place is for its factions';
    } else if (legend.factions && legend.factions.length) {
      out.access = 'Whichever of ' + eitherWords(legend.factions) +
        (legend.left ? ' clears it last takes it as its base.' : ' clears it takes it as its base.');
    }
    if (legend.state === 'open' && legend.left && out.canEnter) {
      out.access = (out.access ? out.access + ' ' : '') + 'It can be cleared ' + legend.left + '.';
    }
  }

  /*
    A FACTION'S BASE IN A TIER COPY (#9587, property.ts): the base has no
    door of its own, so its lock is asked here, before tier 5 lets anybody
    in. True when the base is locked and this person may not pass it.
  */
  function baseShut(name, actorId) {
    var L = g.__thornswoodLegends, P = g.__thornswoodProperty;
    if (!name || !L || !L.roomsOf || !P || !P.isCopyBase || !P.mayPass) return false;
    var room = L.roomsOf(name)[0];
    if (!room || !P.isCopyBase(room) || !P.buildingLocked(room)) return false;
    var pid = 0;
    try { pid = actorId ? Number(mp.get(actorId, 'profileId')) || 0 : 0; } catch (e) { pid = 0; }
    return !P.mayPass(actorId, pid, room);
  }
  function baseShutLine(name) {
    var L = g.__thornswoodLegends;
    var faction = L && L.standing ? L.standing(name).faction : '';
    return 'Its tier 5 is locked: it is the base of ' + (faction ? factionWords(faction) : 'a faction') +
      ', and only its people, or somebody with its key or deed, go in.';
  }

  /* Why the Legend behind this door lets this person in at no size of party, or ''. */
  function legendShut(ask, actorId) {
    var name = sealedName(ask), legend = legendOf(name, actorId);
    // One that waits in the line is sealed (#8112), and only a faction's
    // people go into its Legend until it is cleared (#8110).
    if (legend.state === 'waiting') return SEALED;
    if (legend.state === 'resting') return restingLine(legend);
    if (legend.state === 'open' && legend.factions && legend.factions.length && !legend.member) return factionOnly(legend.factions);
    return baseShut(name, actorId) ? baseShutLine(name) : '';
  }

  /*
    The tiers this door offers, the lowest first: a built dungeon's own
    (#9179, its run picks the tier), else a table place's, each a copy
    (#8101), else the one tier of its cell.
  */
  function offeredAt(cell, found) {
    if (found && found.place.camp) return { engine: null, tiers: camps().offered(cell) };
    var engine = engineState(cell);
    if (engine) return { engine: engine, tiers: engine.offered || [engine.tier] };
    if (found) return { engine: null, tiers: found.place.tiers.map(Number) };
    return { engine: null, tiers: [tierOfCell(cell)] };
  }

  /*
    What the panel shows for this door: a button for each tier it offers,
    the possible enemy types, remaining runs and party controls.
  */
  function view(building, actorId, note, doorDesc) {
    var cell = lower(building);
    var ask = state.asked[actorId];
    var found = wayInOf(doorDesc || (ask && ask.desc) || '');
    var at = offeredAt(cell, found), engine = at.engine, choices = at.tiers;
    var tier = ask && choices.indexOf(ask.tier) >= 0 ? ask.tier : engine && engine.tier || choices[0];
    if (ask && choices.indexOf(ask.tier) < 0) { ask.tier = tier; ask.ready = false; }
    // The party's leader picks (#8998): a member sees the leader's tier, or
    // the tier the party is in once the leader is inside.
    var rule = ask ? partyRule(actorId, ask) : null;
    var member = !!(rule && !rule.leader);
    var shown = member && rule.follow ? rule.follow : member && rule.leaderAsk ? rule.leaderAsk.tier : tier;
    if (member && ask && shown !== ask.tier && choices.indexOf(shown) >= 0) { ask.tier = shown; ask.ready = false; }
    if (member && choices.indexOf(shown) >= 0) tier = shown;
    var place = found && (!engine || engine.copies) ? found.place : null;
    if (member) note = note || (!rule.follow ? (ask.camp ? WAITING_CAMP : WAITING) : solo(place, rule.follow) ? SOLO_LEADER : followLine(rule.follow));
    // Tier 1: how many of the character's runs are left (#8103), read in the tier's first room.
    var l = loot();
    var members = partyAtDoor(actorId, ask);
    // Ready counts the members the leader takes in: everybody but the leader.
    var leadAsk = rule && rule.leader ? ask : member ? rule.leaderAsk : ask;
    var others = members.filter(function (id) { var r = partyRule(id, state.asked[id]); return !(r && r.leader); });
    var readyCount = leadAsk ? others.filter(function (id) { return isReady(id, leadAsk); }).length : 0;
    var limit = choices.indexOf(1)>=0 && l && typeof l.runsRemaining === 'function' ? l.runsRemaining(actorId, cell) : null;
    function refusal(t) {
      if (coolingDown(engine, t)) return 'This tier is resting.';
      if (engine && engine.runs && engine.runs[t] && engine.runs[t].status === 'faulted') return 'This run needs a staff reset.';
      if (t === 1 && engine && l && l.canEnterManaged && !l.canEnterManaged(actorId, cell, engine.runId)) {
        return 'No tier 1 runs left.';
      }
      if (soloTaken(place, t, actorId)) return 'Somebody is in there.';
      return '';
    }
    var selectedReason = refusal(tier);
    var out = {
      open: true, name: found ? String(found.place.name) : nameOf(building), tier: tier,
      offered: (member ? choices.filter(function (t) { return t === tier; }) : choices).map(function (t) {
        var reason = t === tier ? selectedReason : refusal(t);
        return { tier: t, gold: l && l.GOLD_SPAN && l.GOLD_SPAN[t], locked: !!reason, reason: reason };
      }), tierWord: TIER_WORD[tier], of: TOP_TIER,
      enemyKinds: (foesLine(place, tier) + omenLine(found ? Object.keys(roomsOfTier(found.place, tier))[0] : cell)).trim(),
      runsLeft: limit, note: note || selectedReason || '',
      group: solo(place, tier) ? SOLO_WORDS : groupLine(tier, ask ? partyHere(actorId, ask.door) : 1, needOf(tier, cell, found, actorId), function () { return fightingIn(cell, found, tier); }),
      partyCount: rule && !solo(place, tier) ? others.length : 0, readyCount: readyCount, ready: !!(ask && ask.ready),
      canPick: !member, canReady: member && !rule.follow && !solo(place, tier),
      canEnter: !selectedReason && (!member || !!rule.follow)
    };
    if (found && found.place.camp) {
      out.status = 'This camp is active';
      out.access = CAMP_WORDS.replace('{tier}', camps().tier(cell));
    }
    if (tier === TOP_TIER && !engine) {
      var legendHere = found ? String(found.place.name) : legendName(cell);
      standingOn(out, legendOf(legendHere, actorId));
      if (baseShut(legendHere, actorId)) {
        out.access = baseShutLine(legendHere);
        out.canEnter = false;
        out.status = 'This base is locked';
      }
    }
    // Whether it may be claimed, and how, for a place the designer gives a rule (#9586).
    var claimLine = g.__thornswoodDungeonClaims.doorLine(building);
    if (claimLine && !out.access) out.access = claimLine;
    else if (claimLine && found && found.place.camp) out.access += ' ' + claimLine;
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
    // The tier table's own word on a way in comes first. A dungeon that is a
    // worldspace (Bloated Man's Grotto, #9579) is no building to the door
    // table, which calls the door into it a gate and a way out.
    var into = wayInOf(doorDesc);
    if (!into && !Object.prototype.hasOwnProperty.call(table, doorDesc)) return '';
    var building = String(into ? into.way.room : table[doorDesc]);
    var cell = lower(building);
    if (!tierOfCell(cell)) return '';
    var p = prop();
    if (!into && p && p.wayOut && p.wayOut(doorDesc)) return '';
    if (wayBackOf(doorDesc)) return '';
    if (placeOf(cell)[cellOfActor(actorId)]) return '';
    var dungeonState = engineState(cell);
    // So is a built one, when every tier it has is closed.
    if (dungeonState && (dungeonState.copies ? dungeonState.offered.length > 0 && dungeonState.offered.every(function (t) { return coolingDown(dungeonState, t); })
      : dungeonState.status === 'cooldown')) { return ''; }
    // A resting dungeon is a plain cave: its door opens as any door does (#9570).
    var resting = g.__thornswoodDungeonRest;
    if (!dungeonState && resting && resting.isActive && !resting.isActive(cell)) { return ''; }
    var lowest = offeredAt(cell, wayInOf(doorDesc)).tiers[0];
    state.asked[actorId] = { door: refrId, desc: doorDesc, building: building, at: Date.now(), tier: dungeonState && dungeonState.tier || lowest };
    var shown = view(building, actorId, '', doorDesc);
    show(actorId, shown);
    // A door that offers no Enter turned them away already; a member waits for the leader's.
    if (!shown.canEnter && shown.canPick) turnedAway(actorId, state.asked[actorId], shown.tier, shown.access || shown.note);
    if (partyAtDoor(actorId, state.asked[actorId]).length > 1) refreshParty(actorId, state.asked[actorId]);
    dlog(Number(actorId).toString(16), 'asked at the door into', nameOf(building), '(tier ' + tierOfCell(cell) + ')');
    return 'asked';
  }

  /* Somebody has come near an outdoor camp that is active (dungeon-camps.ts): the panel comes up as at a door. */
  function approach(actorId, room, chestId) {
    state.asked[actorId] = { door: chestId, desc: room, building: room, at: Date.now(), tier: camps().offered(room)[0], camp: true };
    show(actorId, view(room, actorId, '', room));
    if (partyAtDoor(actorId, state.asked[actorId]).length > 1) refreshParty(actorId, state.asked[actorId]);
    dlog(Number(actorId).toString(16), 'came near', camps().placeOf(room).name);
  }
  /* What the camp offers changed while the panel is up. */
  function campChanged(actorId, room) {
    var ask = state.asked[actorId];
    if (ask && ask.camp && ask.building === room) show(actorId, view(room, actorId, ''));
  }
  /* They walked off, or into the camp without picking: the panel goes. */
  function leftCamp(actorId, room) {
    var ask = state.asked[actorId];
    if (!ask || !ask.camp || ask.building !== room) return;
    delete state.asked[actorId];
    show(actorId, { open: false });
  }

  function near(actorId, refrId, reach) {
    var r = reach || REACH, c = camps(), camp = c ? c.roomOfChest(mp.getDescFromId(refrId)) : '';
    // At a camp is near it: there is no door to stand at.
    if (camp) return c.roomAt(actorId) === camp;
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

  /* How many living people are fighting in this tier of the place now, or how many of one party's. */
  function fightingIn(cell, found, tier, party) {
    var rooms = found ? roomsOfTier(found.place, tier) : placeOf(cell);
    return (mp.get(0, 'onlinePlayers') || []).filter(function (id) {
      return rooms[cellOfActor(id)] && mp.get(id, 'isDead') !== true && (!party || party.members.indexOf(profileOf(id)) >= 0);
    }).length;
  }
  /*
    The fewest going in together at this tier of the place. A Legend that is
    cleared has nothing left to fight, so anybody walks in alone. One that
    waits, and a faction's to somebody else, lets nobody in however many.
  */
  function needOf(tier, cell, found, actorId) {
    if (tier === TOP_TIER) {
      var legend = legendOf(found ? String(found.place.name) : legendName(cell), actorId);
      if (legend.state === 'cleared' || legend.state === 'waiting' || (legend.factions || []).length && !legend.member) return 0;
    }
    return GROUP_MIN[tier] || 0;
  }
  function groupLine(tier, here, need, fightingNow) {
    var words = GROUP_WORDS[tier] || '';
    if (!GROUP_MIN[tier] || !words) return words;
    if (!need) return '';
    var fighting = fightingNow();
    if (fighting >= need) return 'It needs ' + need + ' or more people, and ' + fighting + ' are fighting there now, so you can join them.';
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
    dlog(Number(actorId).toString(16), 'went into', nameOf(ask.building), 'at tier', tier, '(' + room + ')');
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
    if (!fresh(ask) || !near(actorId, ask.door)) return { line: ask.camp ? 'You are no longer at the camp.' : 'You are no longer at the door. Press it again to go in.', close: true, left: true };
    var found = wayInOf(ask.desc);
    var at = offeredAt(lower(ask.building), found);
    var tier = at.tiers.indexOf(ask.tier) >= 0 ? ask.tier : at.tiers[0];
    if (ask.camp) return { line: camps().enter(actorId, ask.building, tier), close: true };
    var shut = tier === TOP_TIER && !at.engine ? legendShut(ask, actorId) : '';
    if (shut) return { line: shut, close: true };
    if (found && (!at.engine || at.engine.copies) && tier !== Number(found.place.tiers[0])) return enterCopy(actorId, ask, tier);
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
    dlog(Number(actorId).toString(16), 'went into', nameOf(ask.building));
    return { line: '', close: true };
  }

  /*
    /dungeon tier <n>   the panel's button for a tier the door offers
    /dungeon ready      the panel's Ready, for a member waiting on the leader
    /dungeon refresh    the panel asking again while a party gets ready
    /dungeon enter      the panel's Enter: the leader's tier, the ready party with it
    /dungeon back       the panel's Turn back, or Escape
    Nobody is told to type any of them (#8088).
  */
  /*
    The leader went in (#8998): a member who pressed this door and is still
    at it now sees the party's tier with Enter to join it, and one who
    walked away from it is told where the party went.
  */
  function tellParty(party, went, leadAsk, toProfile) {
    var soc = g.__thornswoodSocial;
    var found = wayInOf(leadAsk.desc);
    var name = found ? String(found.place.name) : nameOf(leadAsk.building);
    (party.members || []).forEach(function (pid) {
      var them = soc && soc.actorForProfile ? soc.actorForProfile(Number(pid)) : 0;
      if (!them || went.indexOf(them) >= 0) return;
      var value = state.asked[them];
      if (!value || value.door !== leadAsk.door) return;
      if (near(them, leadAsk.door)) { show(them, view(value.building, them, '')); return; }
      if (leadAsk.camp) return;
      toProfile(Number(pid), leadAsk.alone ? 'Your party\'s leader went into ' + name + ', ' + TIER_WORD[leadAsk.tier] + ', alone.' :
        'Your party\'s leader took the party into ' + name + ', ' + TIER_WORD[leadAsk.tier] + '. Press its door to join them.');
    });
  }

  function command(parts, actorId, profileId, toProfile) {
    var what = String((parts && parts[1]) || '').toLowerCase();
    if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
    var ask = state.asked[actorId];
    var rule = ask ? partyRule(actorId, ask) : null;
    var member = !!(rule && !rule.leader);
    if (what === 'tier' && member) {
      toProfile(profileId, 'Your party\'s leader picks the tier.');
      if (ask) show(actorId, view(ask.building, actorId, ''));
      return true;
    }
    if(what==='tier' && ask && fresh(ask) && near(actorId,ask.door)) {
      var choice=Number(parts[2]);
      if(offeredAt(lower(ask.building), wayInOf(ask.desc)).tiers.indexOf(choice)>=0){
        ask.tier=choice;ask.ready=false;
        refreshParty(actorId,ask);show(actorId,view(ask.building,actorId,''));
      }
      return true;
    }
    if (what === 'ready' && !member) return true;
    if (what === 'ready' && ask && fresh(ask) && near(actorId, ask.door)) {
      ask.ready = !ask.ready;
      refreshParty(actorId, ask);
      return true;
    }
    if (what === 'refresh' && ask && near(actorId, ask.door) && fresh(ask)) {
      show(actorId, view(ask.building, actorId, ''));
      return true;
    }
    if (what === 'enter') {
      // Somebody in a party goes in only behind its leader (#8998).
      if (member && !rule.follow) {
        toProfile(profileId, ask && ask.camp ? WAITING_CAMP : WAITING);
        if (ask) show(actorId, view(ask.building, actorId, ''));
        return true;
      }
      if (member && ask) ask.tier = rule.follow;
      // Somebody else took the camp on since this panel was drawn: it shows what is left to pick.
      if (ask && ask.camp && camps().offered(ask.building).indexOf(ask.tier) < 0) {
        show(actorId, view(ask.building, actorId, 'Somebody took this camp on before you, so it runs at their tier now.'));
        return true;
      }
      // The leader takes in every member at the door who is ready for the leader's tier.
      var group = [actorId];
      if (rule && rule.leader && ask) {
        partyAtDoor(actorId, ask).forEach(function (id) {
          if (id !== actorId && isReady(id, ask)) group.push(id);
        });
      }
      // A tier with a minimum takes that many going in together (#8107); a member
      // following the leader inside was counted when the leader went in.
      var picked = ask ? offeredAt(lower(ask.building), wayInOf(ask.desc)) : null;
      var pickedTier = picked ? (picked.tiers.indexOf(ask.tier) >= 0 ? ask.tier : picked.tiers[0]) : 0;
      /*
        A tier whose way in is earlier guild work (#8108, dungeon-quests.ts),
        asked of each person before the party is counted: one who has not
        finished it is told so and stays outside, and the count is of those
        who may go in. The one who pressed Enter is refused outright.
      */
      var quests = g.__thornswoodDungeonQuests, way = ask ? wayInOf(ask.desc) : null, mineShut = '';
      if (way && quests && quests.doorRefusal) {
        group = group.filter(function (id) {
          var shut = quests.doorRefusal(id, way.place.name, pickedTier);
          if (!shut) return true;
          turnedAway(id, ask, pickedTier, shut);
          if (id === actorId) mineShut = shut; else toProfile(profileOf(id), shut);
          return false;
        });
        if (mineShut) {
          toProfile(profileId, mineShut);
          show(actorId, view(ask.building, actorId, mineShut));
          return true;
        }
      }
      // A tier for one person takes the one who pressed Enter, and nobody while somebody is inside.
      var lone = !!(way && solo(way.place, pickedTier));
      if (lone) {
        if (soloTaken(way.place, pickedTier, actorId)) {
          turnedAway(actorId, ask, pickedTier, SOLO_TAKEN);
          toProfile(profileId, SOLO_TAKEN);
          show(actorId, view(ask.building, actorId, SOLO_TAKEN));
          return true;
        }
        group = [actorId];
      }
      /*
        Enough go in together, or enough are fighting in there already, whose
        party they are in or not (Patrick, 27 Dec 2026). A leader who fell
        and comes back is one more with those of the party still inside. At a
        faction's Legend only its people count, since nobody else is let in.
      */
      // A Legend that is shut to them says so at the door itself (enter), whatever their number.
      var shutOut = ask && picked && pickedTier === TOP_TIER && !picked.engine && legendShut(ask, actorId);
      var need = ask && !shutOut ? needOf(pickedTier, lower(ask.building), way, actorId) : 0;
      var going = need && pickedTier === TOP_TIER ? group.filter(function (id) {
        var legend = legendOf(sealedName(ask), id);
        return legend.member || !(legend.factions || []).length;
      }).length : group.length;
      if (need && !member && going + (rule ? fightingIn(lower(ask.building), way, pickedTier, rule.party) : 0) < need &&
          fightingIn(lower(ask.building), way, pickedTier) < need) {
        var refused = TIER_WORD[pickedTier] + ' needs ' + need + ' or more people from your party going in together, and ' +
          (going === 1 ? 'you are on your own' : 'only ' + going + ' of you are') + '. Gather your party ' + (ask.camp ? 'here' : 'at the door') + ', each ready.';
        turnedAway(actorId, ask, pickedTier, refused);
        toProfile(profileId, refused);
        show(actorId, view(ask.building, actorId, refused));
        return true;
      }
      if(ask && !ask.camp && fresh(ask) && near(actorId,ask.door)) {
        var cell=lower(ask.building), director=g.__thornswoodDungeons, current=engineState(cell), l=loot();
        if(current && director && director.selectEntryTier) {
          var tier=ask.tier||current.tier;
          var spent=tier===1 && l && l.canEnterManaged ? group.filter(id=>!l.canEnterManaged(id,cell,current.runId)) : [];
          if(spent.length){
            spent.forEach(id=>turnedAway(id,ask,tier,'No tier 1 runs left.'));
            show(actorId,view(ask.building,actorId,'Tier 1 is locked for a member of the party.'));return true;
          }
          var run=director.selectEntryTier(cell,tier);
          if(!run || tier===1 && l && l.reserveManaged && !l.reserveManaged(group,cell,run.id)){
            turnedAway(actorId,ask,tier,'The selected run could not be reserved.');
            show(actorId,view(ask.building,actorId,'The selected run could not be reserved. Choose again.'));return true;
          }
        }
      }
      var leadAsk = rule && rule.leader && ask ? { door: ask.door, desc: ask.desc, building: ask.building, tier: ask.tier, alone: lone, camp: ask.camp } : null;
      group.forEach(function (id) {
        var at = state.asked[id], done = enter(id);
        if (done.line) toProfile(profileOf(id), done.line);
        if (done.line && at && !done.left) turnedAway(id, at, pickedTier, done.line);
        show(id, { open: false });
      });
      if (leadAsk) tellParty(rule.party, group, leadAsk, toProfile);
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
    pressed: pressed, show: show, approach: approach, campChanged: campChanged, leftCamp: leftCamp, command: command, view: view, placeOf: placeOf, nameOf: nameOf, tierOfCell: tierOfCell, wayInOf: wayInOf, wayBackOf: wayBackOf, frontOf: frontOf,
    PANEL_PROPERTY: PANEL_PROPERTY, REACH: REACH,
    refused: function () { return state.refused.slice(); },
    wentOut: wentOut, GROUP_MIN: GROUP_MIN, GROUP_REACH: GROUP_REACH, partyHere: partyHere
  };
})();
// ==== end thornswood dungeon entry ====
