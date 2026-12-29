// ==== thornswood dungeon rumours ====
/*
  CLUES AND RUMOURS: HOW A PLACE IS FOUND (#8113).

  Patrick's dungeon design, 6 Dec 2026: places are discovered through the
  world, by rumours from the Merchant's Guild traders, books and maps,
  notices, faction missions, written expedition reports, and clues in a lower
  tier that lead to a higher one. No new kind of NPC: the rumours are the
  guild traders' (his answer of 6 Dec). Until this, a place with a pick of
  tiers could only be found by somebody who already knew where it was.

  Three ways in, all about the places with a pick of tiers (dungeon-tiers.json,
  through the dungeon loot block's TIER_PLACES):

  - A RUMOUR. A guild trader's panel says what talk in the shop is of: one
    place in the trader's own hold, or, in a hold with none, one of the two
    nearest its guild town. Which one turns over each day, so the traders of a
    hold do not all say the same thing on the same day. Only a place that is
    active now is told of.
  - A CLUE. The chest that starts a character's tier 1 run (#8103) also holds
    a torn page of an expedition report naming a place that goes down to tier
    3 or deeper, the nearest first, a different one each run. Said with the
    chest's line; nothing more is kept of it.
  - A CLUE AT THE END. The end chest of a tier 3 holds an expedition report
    naming a place with a tier 4, and the end chest of a tier 4 a chronicle's
    page naming a Legend that stands open, for whoever takes from it first.
    One of the three nearest, another each day. Where the guild knows the
    way into that tier 4 (dungeon-quests.ts doorRefusal), it says so too.

  - A PAPER ON THE BOARD. "Trouble in the hold" on each hold's notice board
    names every place there that is active now, where it is and the tiers its
    door offers (Patrick's answer A on q-dun-find-active, 27 Dec 2026: traders
    and notice boards both know). It is nobody's paper: it changes as the
    places do, and nobody takes it down (property.ts boardPanel, trouble).

  AN OUTDOOR CAMP (#9587, dungeon-camps.ts) has no door, and is told of by the
  traders and stands on the paper as a place with a pick of tiers does, since
  it follows the dungeon rules. The clues in the chests name places with halls
  only.

  An OMEN over an active place of the hold (dungeon-omens.ts) is talked of by
  every trader there, on top of the day's rumour, and stands on the paper.

  Each says where the place is: the way from its hold's guild town and
  roughly how far, worked out from the door outside it (its doors are in
  BUILDING_BY_DOOR; the one in Tamriel is read from the world, the way /tp
  finds a building, teleport.ts namedPlace) and the town's notice board
  (MERCHANT_GUILD_SITES). A place whose outside door the server cannot read
  is said to be in its hold, or on Solstheim, which is in none.

  What a clue does at the door: nothing more. Patrick's answer on the
  report page (7 Dec 2026): a clue only points, and every tier stays
  offered to everybody; the page names the place, says where it is and how
  deep it goes.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;
  var TAMRIEL = '3c:skyrim.esm';
  // Skyrim's x grows to the east and its y to the north.
  var WAYS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east'];
  var NEAR = 25000, FAR = 60000;
  var DAY_MS = 24 * 60 * 60 * 1000;

  function lower(s) { return String(s || '').toLowerCase(); }
  function rlog(what) { console.log('[dungeon rumours] ' + what); }

  function places() {
    var loot = g.__thornswoodDungeonLoot;
    var all = (loot && Array.isArray(loot.TIER_PLACES)) ? loot.TIER_PLACES : [];
    return all.filter(goesIn);
  }
  /* The outdoor camps, in the shape of the tier table's places. */
  function campPlaces() {
    var camps = g.__thornswoodDungeonCamps;
    return !camps ? [] : camps.rooms().map(function (room) {
      var p = camps.placeOf(room), only = {};
      only[room] = true;
      var at = camps.frontOf(only).pos;
      return { name: p.name, hold: p.hold.replace(/^The /, 'the '), cells: p.cells, tiers: p.tiers, camp: { x: at[0], y: at[1] } };
    }).filter(goesIn);
  }
  /*
    Whether a place is one to go to: a Legend (a place that is tier 5 only)
    that waits sealed in the line, that was cleared, or that rests between
    two clears, is told of by nobody (#8112, #9577, legends.ts). Nor is
    one staff shut down (dungeon-rest.ts).
  */
  function goesIn(place) {
    var rest = g.__thornswoodDungeonRest;
    if (rest && rest.isShut && (place.cells || []).some(rest.isShut)) return false;
    var t = (place.tiers || []).map(Number);
    if (!(t.length && t[0] === 5)) return true;
    var L = g.__thornswoodLegends;
    var state = L && typeof L.standing === 'function' ? L.standing(place.name).state : '';
    return state !== 'waiting' && state !== 'cleared' && state !== 'resting';
  }
  /*
    Whether a place is active now (dungeon-rest.ts): a rumour names only one
    that is, since a resting one is empty and its door shows no panel
    (Patrick's design, 6 Dec 2026). A clue on a page only points to a place,
    so it may name one that rests.
  */
  function isActiveNow(place) {
    var rest = g.__thornswoodDungeonRest;
    return !(rest && rest.isActive) || (place.cells || []).some(rest.isActive);
  }
  /* The tiers a place's door lets people into now: a Legend counts while it stands open. */
  function tiersNow(place) {
    var L = g.__thornswoodLegends;
    return (place.tiers || []).map(Number).filter(function (t) {
      return t !== 5 || !L || typeof L.standing !== 'function' || L.standing(place.name).state === 'open';
    });
  }
  function deepest(place) {
    return Math.max.apply(null, [0].concat(tiersNow(place)));
  }
  var guildTowns = null;
  function townOf(hold) {
    if (!guildTowns) {
      guildTowns = {};
      var sites = [];
      try { sites = table('MERCHANT_GUILD_SITES'); } catch (e) { rlog('no guild sites: ' + e); sites = []; }
      for (var i = 0; i < sites.length; i++) { guildTowns[sites[i].hold] = sites[i]; }
    }
    return guildTowns[hold] || null;
  }
  var traders = null;
  function traderHold(merchantRef) {
    if (!traders) {
      try { traders = table('MERCHANT_TRADERS').byRef || {}; } catch (e) { rlog('no trader catalogue: ' + e); traders = {}; }
    }
    var key = lower(merchantRef);
    for (var ref in traders) {
      if (Object.prototype.hasOwnProperty.call(traders, ref) && lower(ref) === key) return traders[ref].hold || '';
    }
    return '';
  }

  // The outside door of each place, read once it can be read.
  var spots = {};
  function spotOf(place) {
    if (place.camp) return place.camp;
    if (Object.prototype.hasOwnProperty.call(spots, place.name)) return spots[place.name];
    var doors = typeof BUILDING_BY_DOOR !== 'undefined' ? BUILDING_BY_DOOR : {};
    var rooms = {};
    (place.cells || []).forEach(function (c) { rooms[lower(c)] = true; });
    // Its ways in as the tier table names them, then every door the door table
    // leads into it: a place that is a worldspace has none there (#9579).
    var ways = Object.keys(place.waysIn || {}).concat(Object.keys(doors).filter(function (d) { return rooms[lower(doors[d])]; }));
    for (var w = 0; w < ways.length; w++) {
      var door = ways[w], id = 0, pos = null, where = '';
      try { id = idOf(door); } catch (e) { rlog('door ' + door + ' of ' + place.name + ' has no id: ' + e); id = 0; }
      if (!id) continue;
      try { where = lower(mp.get(id, 'worldOrCellDesc')); pos = mp.get(id, 'pos'); } catch (e2) { rlog('door ' + door + ' of ' + place.name + ' cannot be read: ' + e2); continue; }
      if (where !== TAMRIEL || !pos) continue;
      spots[place.name] = { x: Number(pos[0]), y: Number(pos[1]) };
      return spots[place.name];
    }
    return null;
  }
  /* A guild town's notice board as a point in Tamriel; one indoors (Raven Rock's inn) is none. */
  function pointOf(town) {
    return town && !town.cell ? { x: Number(town.x), y: Number(town.y) } : null;
  }
  function holdWords(hold) {
    // Solstheim is an island of its own, in no hold.
    if (hold === 'Solstheim') return 'on Solstheim';
    return 'in ' + (/^the /.test(hold) ? hold : hold + ' hold');
  }
  /* Where a place is, in words: the way from its hold's guild town and how far. */
  function whereIs(place) {
    var town = townOf(place.hold), at = pointOf(town), spot = spotOf(place);
    if (!at || !spot) return 'somewhere ' + holdWords(place.hold);
    var dx = spot.x - at.x, dy = spot.y - at.y;
    var far = Math.sqrt(dx * dx + dy * dy);
    var way = WAYS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
    if (far < NEAR) return 'a short way ' + way + ' of ' + town.place;
    if (far < FAR) return way + ' of ' + town.place;
    return 'far to the ' + way + ' of ' + town.place;
  }
  function tiersWords(place) {
    var t = tiersNow(place), offers = place.camp ? 'It can be taken on at tier' : 'Its door offers tier';
    if (t.length === 1) return offers + ' ' + t[0] + ' only.';
    return offers + 's ' + t.slice(0, -1).join(', ') + ' and ' + t[t.length - 1] + '.';
  }
  function placeOfRoom(cell) {
    var key = lower(cell), all = places();
    for (var i = 0; i < all.length; i++) {
      var p = all[i];
      if ((p.cells || []).some(function (c) { return lower(c) === key; })) return p;
      for (var t in (p.copies || {})) {
        var cells = p.copies[t].cells || {};
        for (var c in cells) { if (lower(cells[c]) === key) return p; }
        for (var w in (p.copies[t].shared || {})) { if (lower(w) === key) return p; }
      }
    }
    return null;
  }
  /* How far a place's outside door is from a point; a place the server cannot place is farthest. */
  function distance(point, place) {
    var s = spotOf(place);
    if (!point || !s) return Infinity;
    return Math.sqrt((point.x - s.x) * (point.x - s.x) + (point.y - s.y) * (point.y - s.y));
  }
  function byNearness(point, list) {
    return list.map(function (p) { return { p: p, d: distance(point, p) }; }).sort(function (a, b) {
      if (a.d !== b.d) return a.d < b.d ? -1 : 1;
      return a.p.name < b.p.name ? -1 : a.p.name > b.p.name ? 1 : 0;
    }).map(function (row) { return row.p; });
  }
  function turn(text) {
    var n = 0;
    for (var i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) >>> 0;
    return n;
  }

  /*
    The rumour a guild trader tells today, or '' when there is no place to
    tell of. A place that is active now, in the trader's own hold; in a hold
    with none, one of the two nearest its guild town.
  */
  function rumour(merchantRef, now) {
    var hold = traderHold(merchantRef);
    if (!hold) return '';
    var all = places().concat(campPlaces()).filter(isActiveNow);
    var here = all.filter(function (p) { return p.hold === hold; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    // A hold with no active place hears of the two nearest its town.
    if (!here.length) here = byNearness(pointOf(townOf(hold)), all).slice(0, 2);
    if (!here.length) return '';
    var day = Math.floor((now === undefined ? Date.now() : now) / DAY_MS);
    var place = here[(day + turn(lower(merchantRef))) % here.length];
    return 'Talk in the shop is of ' + place.name + ', ' + whereIs(place) + '. ' + tiersWords(place) + omenTalk(hold, place);
  }
  /* The active places of a hold with an omen (dungeon-omens.ts), as a place of the tier table is: { name, hold, cells }. */
  function omened(hold) {
    var omens = g.__thornswoodDungeonOmens;
    return !omens ? [] : omens.inHold(hold).map(function (o) { return { name: o.name, hold: hold, cells: o.rooms, tiers: o.tiers, omen: o.line }; });
  }
  /* What the traders of a hold say of its omens, all of them, on top of the day's talk. */
  function omenTalk(hold, told) {
    return omened(hold).map(function (p) {
      return ' People speak of an omen over ' + (p.name === told.name ? 'it' : p.name + ', ' + whereIs(p)) + ': ' + p.omen + '.';
    }).join('');
  }

  // Each notice board's town (property.ts HOLD_TOWN), and the hold its places are listed in.
  var BOARD_HOLDS = { whiterun: 'Whiterun', solitude: 'Haafingar', riften: 'the Rift', markarth: 'the Reach', windhelm: 'Eastmarch',
    falkreath: 'Falkreath', morthal: 'Hjaalmarch', dawnstar: 'the Pale', winterhold: 'Winterhold', ravenrock: 'Solstheim' };
  /* What a board's paper says: every active place of its hold, by name, with where it is and its tiers. */
  function trouble(town) {
    var hold = BOARD_HOLDS[lower(town)];
    if (!hold) return [];
    var over = {}, here = places().concat(campPlaces()).filter(function (p) { return p.hold === hold && isActiveNow(p); });
    // A place with an omen is on it whether or not its door has a pick of tiers.
    omened(hold).forEach(function (p) {
      over[p.name] = p.omen;
      if (!here.some(function (h) { return h.name === p.name; })) here.push(p);
    });
    return here.sort(function (a, b) { return a.name < b.name ? -1 : 1; })
      .map(function (p) { return { name: p.name, where: whereIs(p), tiers: tiersNow(p), omen: over[p.name] || '' }; });
  }

  /*
    The clue in the chest that starts a tier 1 run: a place that goes to tier
    3 or deeper, the nearest to this one first, a different one each run.
  */
  function clue(cell, run) {
    var from = placeOfRoom(cell);
    if (!from) return '';
    var deep = places().filter(function (p) { return p.name !== from.name && deepest(p) >= 3; });
    if (!deep.length) return '';
    var list = byNearness(spotOf(from), deep);
    var place = list[(Math.max(1, Number(run) || 1) - 1) % list.length];
    return 'Tucked in it is a torn page of an expedition report. It names ' + place.name + ', ' + whereIs(place) +
      ', and says its halls go down to tier ' + deepest(place) + '.';
  }

  /*
    The clue in the end chest of a tier 3 or a tier 4: the place and tier it
    leads on to, or '' where no other place has that tier open.
  */
  function endClue(cell, tier, actorId, now) {
    var from = placeOfRoom(cell), next = Number(tier) + 1;
    if (!from || (next !== 4 && next !== 5)) return '';
    var list = byNearness(spotOf(from), places().filter(function (p) {
      return p.name !== from.name && tiersNow(p).indexOf(next) >= 0;
    })).slice(0, 3);
    if (!list.length) return '';
    var place = list[(Math.floor((now === undefined ? Date.now() : now) / DAY_MS) + turn(from.name)) % list.length];
    var at = place.name + ', ' + whereIs(place);
    if (next === 5) return 'Under it lies a page of a chronicle. It names a Legend that nobody has ended yet: ' + at + ', at tier 5.';
    var line = 'Under it lies a written expedition report. It names ' + at + ', and says a party of 3 or more can go in there at tier 4.';
    var Q = g.__thornswoodDungeonQuests, shut = '';
    try { shut = Q && Q.doorRefusal ? Q.doorRefusal(actorId, place.name, next) : ''; } catch (e) { rlog('the way into ' + place.name + ' could not be asked: ' + e); }
    return shut ? line + ' ' + shut : line;
  }

  g.__thornswoodDungeonRumours = { rumour: rumour, trouble: trouble, clue: clue, endClue: endClue, whereIs: whereIs };
})();
// ==== end thornswood dungeon rumours ====
