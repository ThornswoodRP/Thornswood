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
// The panel itself is game/ui/thornswood-dungeon.js. The view goes out on
// the owner-only property thornswoodDungeonView, the way the ride panel's
// does, and its buttons send /dungeon enter and /dungeon back.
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
    var insidePlace = placeOf(lower(ask.building));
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

  /* What the panel shows for this door. */
  function view(building, actorId, note) {
    var cell = lower(building);
    var engine = engineState(cell);
    var ask=state.asked[actorId];
    var choices=engine && engine.offered || [engine && engine.tier || tierOfCell(cell)];
    var tier=ask && choices.indexOf(ask.tier)>=0?ask.tier:engine && engine.tier || tierOfCell(cell);
    if(ask && choices.indexOf(ask.tier)<0){ask.tier=tier;ask.ready=false;}
    var who = inside(placeOf(cell), actorId);
    // Tier 1: how many of the character's runs are left (#8103).
    var l = loot();
    var runs = tier === 1 && l && typeof l.runsLine === 'function' && !engine ? l.runsLine(actorId, cell) : '';
    var members = partyAtDoor(actorId, ask);
    var readyCount = members.filter(function (id) { return isReady(id, ask); }).length;
    var limit = choices.indexOf(1)>=0 && l && typeof l.runsRemaining === 'function' ? l.runsRemaining(actorId, cell) : null;
    return {
      open: true, name: placeName(building), tier: tier, offered:choices.map(function(t){return {tier:t,gold:l&&l.GOLD_SPAN&&l.GOLD_SPAN[t],locked:t===1&&l&&l.canEnterManaged&&engine&&!l.canEnterManaged(actorId,cell,engine.runId)};}), tierWord: TIER_WORD[tier], of: TOP_TIER,
      enemies: ENEMIES[tier], chests: chestLine(tier), inside: insideLine(who),
      people: who.people, party: who.party, runs: runs || '', runsLeft: limit, note: note || runs || '',
      partyCount: members.length, readyCount: readyCount, ready: !!(ask && ask.ready),
      canEnter: !(tier===1&&engine&&l&&l.canEnterManaged&&!l.canEnterManaged(actorId,cell,engine.runId)) && (members.length < 2 || readyCount === members.length)
    };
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
    state.asked[actorId] = { door: refrId, desc: doorDesc, building: building, at: Date.now(), tier:dungeonState&&dungeonState.tier||tierOfCell(cell) };
    show(actorId, view(building, actorId, ''));
    if (partyAtDoor(actorId, state.asked[actorId]).length > 1) refreshParty(actorId, state.asked[actorId]);
    dlog(Number(actorId).toString(16), 'asked at the door into', placeName(building), '(tier ' + tierOfCell(cell) + ')');
    return 'asked';
  }

  function near(actorId, refrId) {
    try {
      if (lower(mp.get(actorId, 'worldOrCellDesc')) !== lower(mp.get(refrId, 'worldOrCellDesc'))) return false;
      var a = mp.get(actorId, 'pos'), b = mp.get(refrId, 'pos');
      if (!a || !b) return false;
      var dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
      return dx * dx + dy * dy + dz * dz <= REACH * REACH;
    } catch (e) { return false; }
  }

  /* Enter: the same door pressed again for this person, and let through. */
  function enter(actorId) {
    var ask = state.asked[actorId];
    delete state.asked[actorId];
    if (!ask) return { line: 'Press the door again to go in.', close: true };
    if (Date.now() - ask.at > ASK_MS || !near(actorId, ask.door)) return { line: 'You are no longer at the door. Press it again to go in.', close: true };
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
    /dungeon enter   the panel's Enter
    /dungeon back    the panel's Turn back, or Escape
    Nobody is told to type either (#8088).
  */
  function command(parts, actorId, profileId, toProfile) {
    var what = String((parts && parts[1]) || '').toLowerCase();
    if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
    var ask = state.asked[actorId];
    if(what==='tier' && ask && Date.now()-ask.at<ASK_MS && near(actorId,ask.door)) {
      var stateAtDoor=engineState(lower(ask.building)), choice=Number(parts[2]);
      if(stateAtDoor && stateAtDoor.offered && stateAtDoor.offered.indexOf(choice)>=0){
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
    pressed: pressed, command: command, view: view, placeOf: placeOf, tierOfCell: tierOfCell,
    insideLine: insideLine, chestLine: chestLine, ENEMIES: ENEMIES, PANEL_PROPERTY: PANEL_PROPERTY, REACH: REACH
  };
})();
// ==== end thornswood dungeon entry ====
