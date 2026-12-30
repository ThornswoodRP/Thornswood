// ==== thornswood dungeon omens ====
/*
  OMENS: A DUNGEON THAT IS NOT AS IT ALWAYS IS.

  Patrick, 27 Dec 2026, on the page (q-dun-weekly-omen, "A+B"). A: each Sunday
  one active dungeon in each hold gets a change for a week, its end chest pays
  a little more, and the traders talk about it. B: staff can put a change on
  any dungeon when a story needs one.

  THE THREE (KINDS):
    swarm   Twice as many. Every ordinary enemy gets a second one like it, and
            all of them have the health of omens.health.
    dark    No light. Every lamp and fire of the place is out, in each
            person's own game (LIGHTS). A torch in the hand still burns.
    bosses  Two bosses. The boss gets a second one like it, and the end chest
            stays shut until both are down (dungeon-loot.ts, bossStanding).

  A LEGEND in a place with lower tiers keeps out of its omen: it is cleared
  once for everybody, and stays as it is. On a place that is a Legend in every
  tier staff can put out the light, and no more. A place a built dungeon runs
  (dungeons.ts) has none.

  EACH WEEK, from Sunday midnight Mountain Standard Time, each hold draws one
  of its places that is active with nobody inside, and one of the changes that
  fit it. A hold where none is waits for one. The place of the week before
  waits, when there is another. A place made for stealth or for one person is
  never drawn: twice as many there is another place. Staff may still pick them.
  What staff put on a place stays until staff take it off, and what the week
  put on it goes at the next Sunday, both once nobody is inside.

  WHAT FITS. Twice as many needs two enemies that walk in each tier, and no
  fewer of those than of the ones that lie in wait in a coffin or a wall,
  which have no room for a second. Two bosses needs one boss in each tier, and
  one that walks.

  THE SECOND ONES are made as the place opens, some a second, where the first
  stands, and go as it rests. They are temporary actors (#2623), so a restart
  takes them out and they are made again. They count with the rest: a tier is
  not cleared while one stands (dungeon-rest.ts, isDown), their bodies hold
  what any body there holds, and they lie as long.

  The state is private/dungeon-omens.json, written whole on every change.
  The numbers are staff settings in game/data/dungeon-tiers.json ("omens").
*/
(function () {
  'use strict';
  var g = globalThis;
  if (g.__thornswoodDungeonOmens && g.__thornswoodDungeonOmens.shutdown) { g.__thornswoodDungeonOmens.shutdown(); }

  var FILE = 'dungeon-omens.json';
  // The mark the population reads to leave an actor's tier as it was set (npc-population-policy.ts, afterOwnership).
  var MARK = 'private.thornswoodDungeonActor';
  var DARK_PROPERTY = 'thornswoodDungeonDark';
  var TICK_MS = 1000, DRAW_MS = 60000, MADE_PER_TICK = 4;
  var WEEK_MS = 7 * 24 * 60 * 60000;
  // Sunday 4 Jan 1970, midnight Mountain Standard Time.
  var FIRST_SUNDAY = Date.UTC(1970, 0, 4, 7);
  var LEGEND_TIER = 5;
  var KINDS = {
    swarm: { name: 'Twice as many', line: 'twice as many walk it, each of them weaker' },
    dark: { name: 'No light', line: 'every lamp and fire in it is out' },
    bosses: { name: 'Two bosses', line: 'two bosses hold it, and its end chest stays shut until both are beaten' }
  };

  function lower(s) { return String(s || '').toLowerCase(); }
  function olog() { console.log.apply(console, ['[dungeon omens]'].concat([].slice.call(arguments))); }
  function rest() { return g.__thornswoodDungeonRest || null; }
  function loot() { return g.__thornswoodDungeonLoot || null; }

  var SETTINGS = (function () {
    var doc = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-tiers.json'] ||
      JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'dungeon-tiers.json'), 'utf8').replace(/^\uFEFF/, ''));
    var o = doc.omens;
    if (!o || !(o.health >= 0.1 && o.health <= 1) || !(o.chestGold >= 1 && o.chestGold <= 3) || !Number.isInteger(o.chestThings) || o.chestThings < 0 || o.chestThings > 5) {
      throw new Error('dungeon-tiers.json needs omens: health 0.1 to 1, chestGold 1 to 3, chestThings 0 to 5');
    }
    return { health: o.health, chestGold: o.chestGold, chestThings: o.chestThings };
  })();

  // ------------------------------------------------------------ the file --
  function privFile() {
    var st = mp.getServerSettings(), priv = st && typeof st.privDir === 'string' && st.privDir || 'private';
    return priv.replace(/[\\/]+$/, '') + '/' + FILE;
  }
  function weekOf(now) { return Math.floor((now - FIRST_SUNDAY) / WEEK_MS); }
  function count(v) { return Number.isSafeInteger(v) && v >= 0; }
  // omens: a place's key to { what, week }, week 0 for one staff put there. drawn: a hold to { week, key } of its last draw.
  var ok = true, omens = {}, drawn = {};
  (function load() {
    var raw = null;
    try { raw = require('fs').readFileSync(privFile(), 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) { ok = false; olog('could not read', privFile() + ', so there are no omens until it is fixed:', String(e)); }
      return;
    }
    try {
      var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !doc.omens || !doc.drawn) throw new Error('not version 1');
      Object.keys(doc.omens).forEach(function (k) {
        if (!Object.prototype.hasOwnProperty.call(KINDS, doc.omens[k].what) || !count(doc.omens[k].week)) throw new Error('the omen of ' + k + ' does not read');
      });
      Object.keys(doc.drawn).forEach(function (h) { if (!count(doc.drawn[h].week)) throw new Error('the draw of ' + h + ' does not read'); });
      omens = doc.omens; drawn = doc.drawn;
    } catch (e2) { ok = false; olog(privFile(), 'is refused, so there are no omens until it is fixed:', String(e2 && e2.message || e2)); }
  })();
  function save() {
    var file = privFile(), dir = file.slice(0, file.lastIndexOf('/'));
    if (dir) require('fs').mkdirSync(dir, { recursive: true });
    mp.writeFileWhole(file, JSON.stringify({ version: 1, omens: omens, drawn: drawn }));
  }

  // ------------------------------------------------------- who is in there --
  function catalogue() { return typeof NPC_POPULATION_DATA !== 'undefined' && NPC_POPULATION_DATA || g.NPC_POPULATION_DATA || {}; }
  /* A room by its plugin (#6245), from its key, which is in lower case: with the plugin's name as the load order has it. */
  function roomDesc(cell) {
    var cut = cell.indexOf(':'), file = cell.slice(cut + 1);
    var name = (catalogue().plugins || []).filter(function (p) { return lower(p) === file; })[0];
    if (!name) throw new Error('no plugin of the load order is called ' + file);
    return cell.slice(0, cut + 1) + name;
  }
  /* Everything that fights, by room, as the catalogue keeps it. */
  var byRoom = null;
  function rowsIn(room) {
    if (!byRoom) {
      byRoom = {};
      (catalogue().keep || []).forEach(function (row) {
        if (row[6] !== 'enemy' && row[6] !== 'animal') return;
        var c = lower(row[2]), flags = Number(row[11]) || 0;
        // 1 swims, 2 lies in wait: neither has room for a second one. 4 is the boss.
        (byRoom[c] = byRoom[c] || []).push({ ref: row[0], base: row[1], cell: row[2], pos: row[3], minutes: row[5], boss: !!(flags & 4), walks: !(flags & 3) });
      });
    }
    return byRoom[lower(room)] || [];
  }
  function tierOf(room) { return Number(loot().tierOf(room)) || 0; }
  /* The rooms an omen is over, tier by tier: a Legend's only where there is nothing else. */
  function partsOf(place) {
    if (!place.omenParts) {
      var all = place.parts.map(function (part) { return Object.keys(part); });
      var lowerTiers = all.map(function (rooms) { return rooms.filter(function (c) { return tierOf(c) < LEGEND_TIER; }); }).filter(function (rooms) { return rooms.length; });
      place.omenLegend = !lowerTiers.length;
      place.omenParts = lowerTiers.length ? lowerTiers : all;
    }
    return place.omenParts;
  }
  function rowsOf(rooms) { return [].concat.apply([], rooms.map(rowsIn)); }
  /* The ones that get a second: every ordinary enemy that walks, or the boss. */
  function firstOnes(what, rooms) {
    return rowsOf(rooms).filter(function (r) { return r.walks && r.boss === (what === 'bosses'); });
  }
  /* The omens a place can have. An outdoor camp has none: it has no rooms to go dark, and its own enemies for each tier. */
  function fits(place) {
    if (place.camp) return [];
    if (place.omenFits) return place.omenFits;
    var parts = partsOf(place);
    place.omenFits = Object.keys(KINDS).filter(function (what) {
      if (what === 'dark') return true;
      return !place.omenLegend && parts.every(function (rooms) {
        var some = firstOnes(what, rooms).length, all = rowsOf(rooms).filter(function (r) { return r.boss === (what === 'bosses'); }).length;
        return what === 'bosses' ? some === 1 && all === 1 : some >= 2 && some * 2 >= all;
      });
    });
    return place.omenFits;
  }

  // -------------------------------------------------------- the second ones --
  /*
    On globalThis, because they outlive a reload of the gamemode that did not
    restart the server. made: an actor's id to { key, room, boss, of, minutes }.
    stood: the keys whose second ones this opening has had. todo: those still
    to be made.
  */
  var extras = g.__thornswoodOmenExtras = g.__thornswoodOmenExtras || { made: {}, stood: {}, todo: [] };
  function extraOf(id) { return extras.made[Number(id) >>> 0] || null; }
  function isUp(id) {
    try { return mp.get(Number(id), 'isDead') !== true && mp.get(Number(id), 'isDisabled') !== true; } catch (e) { return false; }
  }
  function anyUp(rooms, boss, but) {
    return Object.keys(extras.made).some(function (id) {
      var x = extras.made[id];
      return Number(id) !== but && rooms[x.room] && (!boss || x.boss) && isUp(id);
    });
  }
  function make(key, row) {
    var ref = 0;
    try {
      ref = mp.place(mp.getIdFromDesc(row.base)) >>> 0;
      mp.set(ref, 'locationalData', { cellOrWorldDesc: row.cell, pos: row.pos.slice(), rot: [0, 0, 0] });
      mp.set(ref, MARK, { omen: key, of: row.ref });
      mp.set(ref, 'thornswoodNpcCommanded', { run: serverRunId() });
      if (!g.__thornswoodNpcPopulation.admit(ref, mp.getNpcAIState(ref))) throw new Error('the NPC population did not admit it');
      g.__thornswoodNpcRuntime.enroll(ref);
      mp.setNpcDifficultyTier(ref, tierOf(row.cell));
      if (!row.boss) weaken(ref, true);
      extras.made[ref] = { key: key, room: lower(row.cell), boss: row.boss, of: row.ref, minutes: row.minutes };
    } catch (e) {
      olog('a second', row.ref, 'could not be stood up in', row.cell + ':', String(e && e.message || e));
      if (ref) removeSpawned(ref);
    }
  }
  function sendAway(key) {
    extras.todo = extras.todo.filter(function (x) { return x.key !== key; });
    delete extras.stood[key];
    Object.keys(extras.made).forEach(function (id) {
      if (extras.made[id].key !== key) return;
      // What its body still held goes with it.
      if (loot().onStand) loot().onStand(Number(id));
      removeSpawned(Number(id));
      delete extras.made[id];
    });
  }
  function weaken(id, on) { mp.setNpcCombatStats(id, on ? JSON.stringify({ healthMultiplier: SETTINGS.health }) : null); }
  function weakenAll(place, on) {
    rowsOf([].concat.apply([], partsOf(place))).forEach(function (row) {
      if (row.boss) return;
      try { weaken(mp.getIdFromDesc(row.ref), on); } catch (e) { olog('the health of', row.ref, 'could not be set:', String(e)); }
    });
  }

  // --------------------------------------------------------- begin and end --
  function begin(place, what, week) {
    omens[place.key] = { what: what, week: week };
    if (what === 'swarm') weakenAll(place, true);
    seen[place.key] = true;
    darkNow = null;
    save();
    olog(KINDS[what].name.toLowerCase(), 'over', place.key, week ? 'for the week' : 'until staff take it off');
  }
  function end(place) {
    var o = omens[place.key];
    if (o.what === 'swarm') weakenAll(place, false);
    sendAway(place.key);
    delete omens[place.key];
    darkNow = null;
    save();
    olog('the omen over', place.key, 'is over');
  }
  /* Each hold with no draw this week draws, once it has a place to draw. */
  function draw(now) {
    var week = weekOf(now), holds = {};
    rest().openPlaces().forEach(function (p) {
      var hold = p.words.hold;
      if (!hold || !p.words.name || p.place.camp || p.inside || omens[p.place.key] || drawn[hold] && drawn[hold].week === week) return;
      partsOf(p.place);
      if (p.place.omenLegend || set(p.place, 'quiet') || set(p.place, 'solo')) return;
      (holds[hold] = holds[hold] || []).push(p.place);
    });
    Object.keys(holds).sort().forEach(function (hold) {
      var last = drawn[hold] && drawn[hold].key;
      var list = holds[hold].filter(function (p) { return p.key !== last; });
      if (!list.length) list = holds[hold];
      var place = list[Math.floor(Math.random() * list.length)], may = fits(place);
      drawn[hold] = { week: week, key: place.key };
      begin(place, may[Math.floor(Math.random() * may.length)], week);
    });
  }
  /* Whether somebody holds the place (#9586, dungeon-claims.ts). */
  function isHeld(place) { return Object.keys(place.rooms).some(g.__thornswoodDungeonClaims.heldRoom); }
  /* What the tier table says of a place: quiet, or solo. */
  function set(place, word) {
    return (loot().TIER_PLACES || []).some(function (p) { return p[word] && p.cells.some(function (c) { return place.rooms[lower(c)]; }); });
  }

  // ------------------------------------------------------------- the tick --
  // The omens looked at since this load: a release can bring a place enemies that were not there when its omen began.
  var seen = {}, nextDraw = 0;
  function tick(now) {
    var r = rest();
    if (!ok || !r || !g.__thornswoodNpcPopulation || !g.__thornswoodNpcRuntime) return;
    Object.keys(omens).forEach(function (key) {
      var o = omens[key], place = r.placeFor(key);
      // The place is in this release no more.
      if (!place) { sendAway(key); delete omens[key]; darkNow = null; save(); return; }
      if (o.week && o.week !== weekOf(now) && !r.inside(key)) { end(place); return; }
      // Somebody claimed it (dungeon-claims.ts): it is theirs now, with its light and nothing that fights.
      if (isHeld(place)) { end(place); return; }
      if (!seen[key]) { seen[key] = true; if (o.what === 'swarm') weakenAll(place, true); }
      if (o.what === 'dark') return;
      var on = r.state(key).active && !r.isShut(key);
      if (!on && extras.stood[key]) sendAway(key);
      if (on && !extras.stood[key]) {
        extras.stood[key] = true;
        var had = {};
        partsOf(place).forEach(function (rooms) { firstOnes(o.what, rooms).forEach(function (row) {
          if (had[row.ref]) return;
          had[row.ref] = true;
          extras.todo.push({ key: key, row: row });
        }); });
      }
    });
    extras.todo.splice(0, MADE_PER_TICK).forEach(function (x) { make(x.key, x.row); });
    if (now >= nextDraw && r.openPlaces) { nextDraw = now + DRAW_MS; if (r.found()) draw(now); }
    tellDark();
  }

  // ---------------------------------------------------------------- lights --
  /*
    LIGHTS. A light is a reference of the room, and so is a fire, and only a
    person's own game draws either, so each game puts out its own. The server
    sends the rooms that are dark; in one of them the game looks through its
    lights (31) and its moving things (36), some a pass, and switches off
    every light and every fire (FIRES). It keeps which it switched off, by
    room, and switches those on again once that person stands in the room and
    it is dark no more. What is left is the faint light Skyrim gives the whole
    room, and the wick of a candle, which is drawn with its candlestick.
    FIRES is how a moving thing that burns is told: by its model, so a fire a
    mod adds goes out with Skyrim's own. It takes the fires of braziers and
    campfires, standing torches and the Dwemer's green flames.
  */
  var FIRES = 'fx\\w*(fire|flame)|magicfire|burning|torch|embers';
  try { mp.makeProperty(DARK_PROPERTY, {
    isVisibleByOwner: true, isVisibleByNeighbors: false,
    updateOwner: [
      '(function () {',
      '  var v = ctx.value, sp = ctx.sp, st = ctx.state;',
      '  if (!v || !v.rooms || !st) { return; }',
      '  var pc = sp.Game.getPlayer(), cell = pc && pc.getParentCell();',
      '  if (!cell) { return; }',
      '  var id = cell.getFormID(), told = v.rooms.join(), known = st.thornswoodDarkRooms;',
      '  if (!known || known.told !== told) {',
      '    var idOfDesc = ' + clientIdOfDesc() + ';',
      '    known = st.thornswoodDarkRooms = { told: told, ids: v.rooms.map(function (d) { return idOfDesc(sp, d); }) };',
      '  }',
      '  var dark = known.ids.indexOf(id) >= 0, at = st.thornswoodDark;',
      '  if (!at || at.cell !== id) { at = st.thornswoodDark = { cell: id, kind: 0, i: 0 }; }',
      '  var kept = sp.storage.thornswoodDark, all = kept && typeof kept === "object" ? kept : {}, was = all[id] || [], n, ref;',
      '  if (!dark) {',
      '    if (!was.length) { return; }',
      '    was.splice(0, 20).forEach(function (r) {',
      '      ref = sp.ObjectReference.from(sp.Game.getFormEx(r));',
      '      if (ref) { ref.enableNoWait(false); }',
      '    });',
      '    if (was.length) { all[id] = was; } else { delete all[id]; }',
      '    at.kind = 0; at.i = 0;',
      '    sp.storage.thornswoodDark = all;',
      '    return;',
      '  }',
      '  var TYPES = [31, 36], FIRES = new RegExp(' + JSON.stringify(FIRES) + ', "i"), out = [];',
      '  for (n = 0; n < 6 && at.kind < TYPES.length; n++) {',
      '    if (at.i >= cell.getNumRefs(TYPES[at.kind])) { at.kind++; at.i = 0; continue; }',
      '    ref = cell.getNthRef(at.i++, TYPES[at.kind]);',
      '    if (!ref || ref.isDisabled()) { continue; }',
      '    if (TYPES[at.kind] === 36) { var base = ref.getBaseObject(); if (!base || !FIRES.test(base.getWorldModelPath())) { continue; } }',
      '    ref.disableNoWait(false);',
      '    if (was.indexOf(ref.getFormID()) < 0) { out.push(ref.getFormID()); }',
      '  }',
      '  if (out.length) { all[id] = was.concat(out); sp.storage.thornswoodDark = all; }',
      '})();'
    ].join('\n'),
    updateNeighbor: ''
  }); } catch (e) { /* made by the load before this one */ }
  var darkNow = null, darkRooms = {}, told = {};
  function tellDark() {
    if (!darkNow) {
      darkRooms = {};
      Object.keys(omens).forEach(function (key) {
        if (omens[key].what === 'dark') partsOf(rest().placeFor(key)).forEach(function (rooms) { rooms.forEach(function (c) { darkRooms[c] = true; }); });
      });
      darkNow = { rooms: Object.keys(darkRooms).sort().map(roomDesc) };
      told = {};
    }
    var here = {};
    (mp.get(0, 'onlinePlayers') || []).forEach(function (id) {
      here[id] = true;
      if (!told[id]) mp.set(id, DARK_PROPERTY, darkNow);
    });
    told = here;
  }

  // ----------------------------------------------------- what others ask --
  /* The omen over a room, or null: { what, name, line, week }. */
  function over(cell) {
    var r = rest(), place = ok && Object.keys(omens).length && r ? r.placeFor(cell) : null, o = place && omens[place.key];
    if (!o || !partsOf(place).some(function (rooms) { return rooms.indexOf(lower(cell)) >= 0; })) return null;
    return { what: o.what, name: KINDS[o.what].name, line: KINDS[o.what].line, week: o.week };
  }
  /* The active places of a hold with an omen, by name: { name, rooms, tiers, line }. */
  function inHold(hold) {
    var r = rest();
    return !ok || !Object.keys(omens).length || !r ? [] : r.openPlaces().filter(function (p) { return omens[p.place.key] && lower(p.words.hold) === lower(hold); }).map(function (p) {
      return { name: p.words.name, rooms: Object.keys(p.place.rooms), tiers: p.tiers, line: KINDS[omens[p.place.key].what].line };
    }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
  }
  /* Staff put an omen on a place, or take it off (what ''). Returns what happened in words, or throws with the reason. */
  function staffSet(key, what, name) {
    var r = rest(), place = ok && r ? r.placeFor(key) : null;
    if (!place || place.key !== key || place.plain) throw new Error('That dungeon cannot have an omen.');
    if (r.inside(key)) throw new Error('Somebody is inside ' + name + '. Its omen can change once it is empty.');
    if (!what) {
      if (!omens[key]) throw new Error(name + ' has no omen.');
      end(place);
      return 'The omen over ' + name + ' is gone.';
    }
    if (isHeld(place)) throw new Error('Somebody holds ' + name + ', so it takes no omen until the claim ends.');
    if (fits(place).indexOf(what) < 0) throw new Error('That omen does not fit ' + name + '.');
    if (omens[key]) end(place);
    begin(place, what, 0);
    return name + ': ' + KINDS[what].name.toLowerCase() + ', until staff take it off.';
  }

  if (g.__thornswoodDungeonOmensTimer) clearInterval(g.__thornswoodDungeonOmensTimer);
  g.__thornswoodDungeonOmensTimer = setInterval(function () {
    try { tick(Date.now()); } catch (e) { olog('tick threw:', String(e && e.stack || e)); }
  }, TICK_MS);

  g.__thornswoodDungeonOmens = {
    KINDS: KINDS, SETTINGS: SETTINGS, over: over, inHold: inHold, fits: fits, staffSet: staffSet, tick: tick, weekOf: weekOf,
    omenOf: function (key) { return omens[key] || null; },
    isDark: function (cell) { return !!darkRooms[lower(cell)]; },
    isExtra: function (id) { return !!extraOf(id); },
    bossOf: function (id) { var x = extraOf(id); return !!x && x.boss; },
    bodySeconds: function (id) { var x = extraOf(id); return x ? x.minutes * 60 : 0; },
    /* The room a second one is of, '' for anybody else. */
    roomOf: function (id) { var x = extraOf(id); return x ? x.room : ''; },
    /* Whether a second one still stands in these rooms, but for the one falling now, or a second boss in this one. */
    standing: function (rooms, falling) { return anyUp(rooms, false, falling === undefined ? 0 : Number(falling) >>> 0); },
    bossStanding: function (cell) { var rooms = {}; rooms[lower(cell)] = true; return anyUp(rooms, true); },
    /* removeSpawned took an actor out: its id can be another's next. */
    forget: function (id) { delete extras.made[Number(id) >>> 0]; },
    shutdown: function () { ok = false; clearInterval(g.__thornswoodDungeonOmensTimer); }
  };
})();
// ==== end thornswood dungeon omens ====
