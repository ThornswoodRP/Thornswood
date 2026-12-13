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
// TIER_PLACES), offers every tier the place has, each with its own enemies,
// chests and who is inside that tier's rooms, and an Enter for each. The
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
// panel says each tier's group size. Enter on a tier with a minimum counts
// the person's party standing at this door (the person and every party
// member online within GROUP_REACH of it, in the same cell) and refuses with
// the count when it falls short. Every door into a tier 4 place asks this,
// one with a pick of tiers or not. Tier 3 has no hard minimum: it
// recommends 2 to 4 and lets anybody in (Patrick's answer, 7 Dec 2026).
//
// THE PARTY'S LEADER PICKS (#8998). Patrick, 13 Dec 2026, in the Main
// playtest post: "Party Leader controls difficulty and decides when party
// enters". So for somebody in a party of two or more (social's partyOf):
//   - the leader's panel offers every tier, as anybody's does, and the
//     leader's Enter takes every member of the party who stands at the door
//     (online, in the same cell, within GROUP_REACH of it, the reach the
//     group count already uses) in with them, into the same tier. Members
//     elsewhere are told which tier the party went into;
//   - another member's panel shows the tiers but no Enter while the leader is
//     not inside the place, and says the leader picks the tier and takes the
//     party in. Once the leader is inside one of the place's tiers, the
//     member's panel offers that tier only, so a member who comes later
//     joins the party where it is.
// The check is made again on Enter, so a panel left open from before a
// change of leader goes in only as the party now stands.
//
// The panel itself is game/ui/thornswood-dungeon.js. The view goes out on
// the owner-only property thornswoodDungeonView, the way the ride panel's
// does, and its buttons send /dungeon enter <tier> and /dungeon back.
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
  // The fewest people from a party at the door who may go in, by tier (#8107).
  var GROUP_MIN = { 4: 3 };
  var GROUP_WORDS = {
    3: 'It is best with 2 to 4 people.',
    4: 'It needs 3 or more people from your party at this door.'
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
    var rest = l && l.RETURN_MIN ? Number(l.RETURN_MIN[tier]) || 0 : 0;
    if (!rest) return '';
    var again = ', and each fills again ' + rest + ' minutes after it is opened.';
    // Every tier pays the designer's piles (#8854).
    var piles = l && l.PILES ? l.PILES[tier] : null;
    if (!piles) return '';
    return 'Its chests hold ' + piles.chest.gold[0] + ' to ' + piles.chest.gold[1] + ' gold and supplies, the end chest ' +
      piles.end.gold[0] + ' to ' + piles.end.gold[1] + ' gold and a piece of ' + piles.end.gear + ' quality gear' + again;
  }

  function insideLine(who) {
    if (!who.people) return 'Nobody else is inside now.';
    var line = who.people === 1 ? '1 other person is inside now' : who.people + ' other people are inside now';
    if (who.party === who.people) line += who.people === 1 ? ', from your party.' : ', all from your party.';
    else if (who.party) line += ', ' + who.party + ' of them from your party.';
    else line += '.';
    return line;
  }

  /* One tier's words on the panel. Tier 1 also says how many of the
     character's runs are left (#8103), read in the tier's first room. */
  function choice(tier, who, actorId, room) {
    var l = loot();
    var runs = tier === 1 && room && l && typeof l.runsLine === 'function' ? l.runsLine(actorId, room) : '';
    return {
      tier: tier, tierWord: TIER_WORD[tier], enemies: ENEMIES[tier], chests: chestLine(tier),
      inside: insideLine(who), people: who.people, party: who.party, runs: runs || ''
    };
  }

  /*
    The party rule for this person at this door (#8998): { leader: true }
    for the leader of a party of two or more, or somebody in no party;
    { follow: tier } for another member whose leader is inside that tier of
    the place; { waiting: true } for another member whose leader is not.
  */
  function partyRule(actorId, doorDesc, building) {
    var soc = g.__thornswoodSocial;
    var pid = profileOf(actorId);
    var party = soc && soc.partyOf && pid ? soc.partyOf(pid) : null;
    var members = (party && party.members) || [];
    if (members.length < 2 || !party.leader || Number(party.leader) === pid) return { leader: true, party: party };
    var leaderActor = soc.actorForProfile ? soc.actorForProfile(Number(party.leader)) : 0;
    var where = leaderActor ? cellOfActor(leaderActor) : '';
    if (where) {
      var found = doorDesc ? wayInOf(doorDesc) : null;
      if (found) {
        for (var i = 0; i < found.place.tiers.length; i++) {
          var t = Number(found.place.tiers[i]);
          if (roomsOfTier(found.place, t)[where]) return { follow: t, party: party };
        }
      } else if (placeOf(lower(building))[where]) {
        return { follow: tierOfCell(lower(building)), party: party };
      }
    }
    return { waiting: true, party: party };
  }

  var WAITING = 'Your party\'s leader picks the tier and takes the party in. Wait for them at the door.';
  function followLine(tier) {
    return 'Your party\'s leader is inside, in ' + TIER_WORD[tier] + '. Enter takes you to them.';
  }

  /*
    What the panel shows for this door: one choice for each tier it offers,
    the lowest first. The first choice's words are also at the top, as the
    panel had them when a place had one tier.
  */
  function view(building, actorId, note, doorDesc) {
    var cell = lower(building);
    var found = doorDesc ? wayInOf(doorDesc) : null;
    var choices = [];
    if (found) {
      for (var i = 0; i < found.place.tiers.length; i++) {
        var t = Number(found.place.tiers[i]);
        var rooms = roomsOfTier(found.place, t);
        choices.push(choice(t, inside(rooms, actorId), actorId, Object.keys(rooms)[0]));
      }
    } else {
      choices.push(choice(tierOfCell(cell), inside(placeOf(cell), actorId), actorId, cell));
    }
    // Each tier says its group size, and a tier with a minimum how many are at the door (#8107).
    var ask = state.asked[actorId];
    var here = ask ? partyAtDoor(actorId, ask.door) : 1;
    for (var k = 0; k < choices.length; k++) {
      choices[k].group = groupLine(choices[k].tier, here);
    }
    // The party's leader picks (#8998).
    var rule = partyRule(actorId, doorDesc, building);
    if (rule.follow) {
      choices = choices.filter(function (c) { return Number(c.tier) === Number(rule.follow); });
      note = note || followLine(rule.follow);
    } else if (rule.waiting) {
      note = note || WAITING;
    }
    var first = choices[0];
    return {
      open: true, name: found ? String(found.place.name) : placeName(building), tier: first.tier, tierWord: first.tierWord, of: TOP_TIER,
      enemies: first.enemies, chests: first.chests, runs: first.runs, group: first.group, inside: first.inside,
      people: first.people, party: first.party, choices: choices, note: note || first.runs || '',
      wait: !!rule.waiting
    };
  }

  /* The tiers this door offers, the lowest first. */
  function tiersAt(ask) {
    var found = wayInOf(ask.desc);
    return found ? found.place.tiers.map(Number) : [tierOfCell(lower(ask.building))];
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
    state.asked[actorId] = { door: refrId, desc: doorDesc, building: building, at: Date.now() };
    show(actorId, view(building, actorId, '', doorDesc));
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
  function partyAtDoor(actorId, doorId) {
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
    Enter: the tier picked. The lowest is the same door pressed again for
    this person, and let through; a higher one is its copy (enterCopy). No
    tier named is the lowest.
  */
  function enter(actorId, wanted) {
    var ask = state.asked[actorId];
    delete state.asked[actorId];
    if (!ask) return { line: 'Press the door again to go in.', close: true };
    var tiers = tiersAt(ask);
    var tier = wanted === undefined || wanted === '' ? tiers[0] : Number(wanted);
    if (tiers.indexOf(tier) < 0) return { line: 'This door does not offer that tier. Press it again to pick one.', close: true };
    if (!near(actorId, ask.door)) return { line: 'You are no longer at the door. Press it again to go in.', close: true };
    var rule = partyRule(actorId, ask.desc, ask.building);
    if (rule.waiting) return { line: WAITING, close: true };
    if (rule.follow && tier !== Number(rule.follow)) {
      return { line: 'Your party\'s leader is in ' + TIER_WORD[rule.follow] + '. Press the door again to join them.', close: true };
    }
    var need = rule.follow ? 0 : GROUP_MIN[tier] || 0;
    if (need) {
      var here = partyAtDoor(actorId, ask.door);
      if (here < need) {
        dlog(Number(actorId).toString(16), 'refused tier', tier, 'at', ask.desc + ':', here, 'of', need, 'at the door');
        return {
          line: TIER_WORD[tier] + ' needs ' + need + ' or more people from your party at this door, and ' +
            (here === 1 ? 'you are on your own' : 'only ' + here + ' of you are here') + '. Gather your party at the door and press it again.',
          close: true
        };
      }
    }
    var done = goIn(actorId, ask, tier, tiers);
    if (done.line || rule.follow || !rule.party) return done;
    takeParty(actorId, ask, tier, tiers, rule.party);
    return done;
  }

  /* One person through the door into one tier: the door itself for the lowest, the copy for the rest. */
  function goIn(actorId, ask, tier, tiers) {
    if (tier !== tiers[0]) return enterCopy(actorId, ask, tier);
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
    The leader went in (#8998): every other member of the party who stands at
    the door goes into the same tier with them, and a member elsewhere is
    told where the party went. A member's own open panel closes.
  */
  function takeParty(leaderId, ask, tier, tiers, party) {
    var soc = g.__thornswoodSocial;
    var members = (party && party.members) || [];
    var name = placeName(ask.building);
    var found = wayInOf(ask.desc);
    if (found) name = String(found.place.name);
    for (var i = 0; i < members.length; i++) {
      var pid = Number(members[i]);
      if (!pid || pid === profileOf(leaderId)) continue;
      var them = soc && soc.actorForProfile ? soc.actorForProfile(pid) : 0;
      if (!them) continue;
      if (!near(them, ask.door, GROUP_REACH)) {
        sayTo(them, 'Your party\'s leader took the party into ' + name + ', ' + TIER_WORD[tier] + '. Press its door to join them.');
        continue;
      }
      if (state.asked[them]) { delete state.asked[them]; show(them, { open: false }); }
      var went = goIn(them, ask, tier, tiers);
      sayTo(them, went.line || 'Your party\'s leader took the party into ' + name + ', ' + TIER_WORD[tier] + '.');
      dlog(Number(them).toString(16), went.line ? 'did not go in with' : 'went in with', 'the party of', Number(leaderId).toString(16), 'at tier', tier);
    }
  }

  function sayTo(actorId, text) {
    try { if (typeof say === 'function') say(actorId, text); } catch (e) {
      dlog('could not tell', Number(actorId).toString(16) + ':', String(e));
    }
  }

  /*
    /dungeon enter <tier>   the panel's Enter for that tier (no tier: the lowest)
    /dungeon back           the panel's Turn back, or Escape
    Nobody is told to type either (#8088).
  */
  function command(parts, actorId, profileId, toProfile) {
    var what = String((parts && parts[1]) || '').toLowerCase();
    if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
    if (what === 'enter') {
      var done = enter(actorId, parts && parts[2] !== undefined ? String(parts[2]) : undefined);
      if (done.line) toProfile(profileId, done.line);
      show(actorId, { open: false });
      return true;
    }
    if (what === 'back') {
      delete state.asked[actorId];
      show(actorId, { open: false });
      return true;
    }
    return true;
  }

  g.__thornswoodDungeonEntry = {
    pressed: pressed, command: command, view: view, placeOf: placeOf, tierOfCell: tierOfCell, wayInOf: wayInOf,
    insideLine: insideLine, chestLine: chestLine, ENEMIES: ENEMIES, PANEL_PROPERTY: PANEL_PROPERTY, REACH: REACH,
    GROUP_MIN: GROUP_MIN, GROUP_REACH: GROUP_REACH, partyAtDoor: partyAtDoor, partyRule: partyRule
  };
})();
// ==== end thornswood dungeon entry ====
