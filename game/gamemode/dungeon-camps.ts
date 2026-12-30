// ==== thornswood dungeon camps ====
/*
  THE OUTDOOR CAMPS THAT HAVE TIERS (#9587). docs/systems/dungeon-loot.md,
  Outdoor camps. Sixteen of the designer's dungeons are no cave but ground
  under the open sky: a ruin, a gorge, a giants' camp. They have no door, no
  room and no copy, so what a door and a room are to a cave is here.

  Patrick, 27 Dec 2026: "when you walk a certain distance to it than it bring
  up the same door menu popup, you can than choose the tier, this only comes
  up like the dungeons if the camp is active otherwise the camp is empty".
  Active, inactive and cooldown are the dungeons' (dungeon-rest.ts asks here
  who fights in a camp and who is at it). There are no copies: a party that
  comes while people are fighting fights at the same tier and shares the same
  loot. The easiest tier's enemies stand at an active camp for whoever only
  passes, and a higher tier brings more of them and makes all of them tougher.

  A CAMP IS ONE ROOM to the other dungeon blocks, named by its end chest
  (camp.room), whose tier is the one it runs at now. Everything about it is in
  game/data/dungeon-camps.json, whose own about says what each field is.

  WHO STANDS THERE is made once by this server and kept, as the Thalmor
  patrols are: one actor for each spot, marked with its camp and spot and
  admitted by the NPC population, which gives it its spot as its home. Which
  actor fills which spot is private/dungeon-camps.json. Nobody is made again
  while its actor is there; one whose NPC changed in the data is taken out and
  made anew, and one whose spot moved has its home moved. An enemy of another tier, or of a camp that is inactive,
  is switched off. An NPC's strength is its tier's, which the engine reads
  each time it is asked, so raising a camp's tier makes those who stand there
  already as tough as the rest.

  WHO IS AT IT. Every second each person outdoors is measured against the
  camps, from where the dungeons' own tick just read they are (dungeons.ts). Within ask of an enemy's spot along both axes they are at the camp:
  the panel comes up (dungeon-entry.ts, approach), once, until they have been
  past leave. That is farther than anybody is sent an NPC (two of the engine's
  4,096 unit squares), so nobody sees a tier's enemies come. They are in it
  once they pick a tier or come within inside of a spot. The tier can be
  picked until somebody is in it or something there was killed; after that it
  is the one it runs at.
*/
(function () {
  'use strict';
  var g = globalThis;
  var FILE = 'dungeon-camps.json';
  var MARK = 'thornswoodNpcCamp';
  var WORLD = '3c:Skyrim.esm';
  var TICK_MS = 1000;
  // Actors made a second the first time the camps are stood up.
  var MADE_PER_TICK = 4;

  function lower(s) { return String(s || '').toLowerCase(); }
  function clog() { console.log.apply(console, ['[dungeon camps]'].concat([].slice.call(arguments))); }

  var DOC = typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-camps.json']
    ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-camps.json']))
    : JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'dungeon-camps.json'), 'utf8'));

  var byRoom = {}, byId = {}, roomOfChestRef = {};
  DOC.camps.forEach(function (camp) {
    var refs = Object.keys(camp.chests), end = refs.filter(function (r) { return camp.chests[r] === 'end'; });
    if (end.length !== 1) throw new Error('dungeon-camps.json: ' + camp.id + ' needs one end chest');
    var enemies = {}, tiers = Object.keys(camp.wants).map(Number).sort();
    tiers.forEach(function (t) {
      enemies[t] = [];
      camp.spots.forEach(function (s) {
        var word = DOC.kinds[s.kind].word;
        if (s.tiers.indexOf(t) >= 0 && enemies[t].indexOf(word) < 0) enemies[t].push(word);
      });
    });
    var room = lower(end[0]);
    var c = { id: camp.id, room: room, end: end[0], theme: camp.theme, spots: camp.spots, tiers: tiers, front: camp.front,
      // The same shape a dungeon of dungeon-tiers.json has, for the blocks that read one.
      place: { name: camp.name, hold: camp.hold, tiers: tiers, cells: [room], copies: {}, enemies: {}, words: enemies, camp: true, chest: end[0] } };
    byRoom[room] = c;
    byId[camp.id] = c;
    refs.forEach(function (r) { roomOfChestRef[lower(r)] = room; });
  });
  function campAt(room) { return byRoom[lower(room)] || null; }

  // ------------------------------------------------------------ the file --
  function privFile() {
    var priv = 'private', st = mp.getServerSettings();
    if (st && typeof st.privDir === 'string' && st.privDir) priv = st.privDir;
    return priv.replace(/[\\/]+$/, '') + '/' + FILE;
  }
  // actors: { camp: { spot: form id in hex } }. live: { room: { tier, open, begun } }.
  var ok = true, state = { version: 1, actors: {}, live: {} };
  (function load() {
    var raw = null;
    try { raw = require('fs').readFileSync(privFile(), 'utf8'); } catch (e) {
      if (!(e && e.code === 'ENOENT')) { ok = false; clog('could not read', privFile() + ', so no camp is offered until it is fixed:', String(e)); }
      return;
    }
    try {
      var doc = JSON.parse(String(raw).replace(/^\uFEFF/, ''));
      if (!doc || doc.version !== 1 || !doc.actors || !doc.live) throw new Error('not version 1');
      Object.keys(doc.actors).forEach(function (id) {
        Object.keys(doc.actors[id]).forEach(function (key) {
          if (!/^[0-9a-f]{1,8}$/.test(doc.actors[id][key])) throw new Error('the actor of ' + key + ' does not read');
        });
      });
      Object.keys(doc.live).forEach(function (room) {
        var l = doc.live[room];
        if (!l || !Number.isInteger(l.tier) || typeof l.open !== 'boolean' || typeof l.begun !== 'boolean') throw new Error('the camp ' + room + ' does not read');
      });
      state = doc;
    } catch (e2) { ok = false; clog(privFile(), 'is refused, so no camp is offered until it is fixed:', String(e2 && e2.message || e2)); }
  })();
  function save() {
    var file = privFile(), dir = file.slice(0, file.lastIndexOf('/'));
    if (dir) require('fs').mkdirSync(dir, { recursive: true });
    mp.writeFileWhole(file, JSON.stringify(state));
  }
  function liveOf(camp) {
    var l = state.live[camp.room];
    if (!l || camp.tiers.indexOf(l.tier) < 0) l = state.live[camp.room] = { tier: camp.tiers[0], open: false, begun: false };
    return l;
  }

  // ------------------------------------------------------------ the cast --
  // Form id to its camp and spot, for everybody that is there.
  var castById = {};
  function idAt(camp, spot) {
    var hex = (state.actors[camp.id] || {})[spot.key];
    return hex ? parseInt(hex, 16) >>> 0 : 0;
  }
  function markOf(id) {
    try { return mp.get(id, MARK) || null; } catch (e) { return null; }
  }
  /* The actor is there, is this spot's, and is the NPC the data names. */
  function holds(id, camp, spot) {
    var mark = id ? markOf(id) : null;
    return !!mark && mark.camp === camp.id && mark.spot === spot.key &&
      mp.getIdFromDesc(String(mp.get(id, 'baseDesc'))) === mp.getIdFromDesc(spot.base);
  }
  function make(camp, spot) {
    var population = g.__thornswoodNpcPopulation, ref = 0;
    try {
      ref = mp.place(mp.getIdFromDesc(spot.base));
      mp.set(ref, 'isDisabled', true);
      mp.set(ref, 'locationalData', { cellOrWorldDesc: WORLD, pos: spot.pos.slice(), rot: [0, 0, 0] });
      mp.set(ref, MARK, { camp: camp.id, spot: spot.key });
      if (!population.admit(ref, mp.getNpcAIState(ref))) throw new Error('the NPC population did not admit it');
      g.__thornswoodNpcRuntime.enroll(ref);
      return ref >>> 0;
    } catch (e) {
      clog(spot.key, 'could not be stood up:', String(e && e.message || e));
      if (ref) removeSpawned(ref);
      return 0;
    }
  }
  // Every spot to look at, camp by camp, once at each start. A camp is ready
  // once each of its own is there.
  var toKeep = null, ready = {};
  function keep() {
    if (!g.__thornswoodNpcPopulation || !g.__thornswoodNpcRuntime) return;
    if (!toKeep) {
      toKeep = DOC.camps.map(function (c) { return byId[c.id]; });
      Object.keys(state.actors).forEach(function (id) {
        var keys = byId[id] ? byId[id].spots.map(function (s) { return s.key; }) : [];
        Object.keys(state.actors[id]).forEach(function (key) {
          if (keys.indexOf(key) >= 0) return;
          var gone = parseInt(state.actors[id][key], 16) >>> 0, mark = markOf(gone);
          if (mark && mark.camp === id && mark.spot === key) removeSpawned(gone);
          delete state.actors[id][key];
        });
        if (!byId[id]) delete state.actors[id];
      });
    }
    var made = 0;
    while (toKeep.length && made < MADE_PER_TICK) {
      var camp = toKeep[0], slots = state.actors[camp.id] || (state.actors[camp.id] = {}), missing = null;
      camp.spots.forEach(function (spot) {
        if (missing) return;
        var id = idAt(camp, spot);
        if (castById[id]) return;
        if (holds(id, camp, spot)) { castById[id] = { camp: camp, spot: spot }; return; }
        var mark = id ? markOf(id) : null;
        if (mark && mark.camp === camp.id && mark.spot === spot.key) removeSpawned(id);
        missing = spot;
      });
      if (missing) {
        made++;
        var ref = make(camp, missing);
        // What could not be made is said above; its camp is not offered until the next start.
        if (!ref) { toKeep.shift(); continue; }
        slots[missing.key] = ref.toString(16);
        castById[ref] = { camp: camp, spot: missing };
        continue;
      }
      toKeep.shift();
      ready[camp.room] = true;
      apply(camp);
      var rest = g.__thornswoodDungeonRest;
      if (rest && rest.campReady) rest.campReady(camp.room);
    }
    if (made) save();
  }

  /* Those who fight in the camp now, or in any of its tiers. */
  function fighters(room, all) {
    var camp = campAt(room), tier = camp ? liveOf(camp).tier : 0;
    if (!camp || !ready[camp.room]) return [];
    return camp.spots.filter(function (s) { return all || s.tiers.indexOf(tier) >= 0; }).map(function (s) {
      var id = idAt(camp, s);
      return { ref: mp.getDescFromId(id), id: id, cell: WORLD, pos: s.pos.slice(), boss: !!s.boss };
    });
  }

  /*
    Switches everybody of the camp on or off as its tier and whether it is
    open say. Whoever comes on stands up at their spot, alive; whoever is on
    already stays as they are, and fights at the new tier.
  */
  function apply(camp, fresh) {
    var live = liveOf(camp);
    camp.spots.forEach(function (spot) {
      var id = idAt(camp, spot), on = live.open && spot.tiers.indexOf(live.tier) >= 0;
      try {
        var off = mp.get(id, 'isDisabled') === true;
        if (on && (off || fresh)) {
          if (mp.get(id, 'isDead') === true) mp.set(id, 'isDead', false);
          mp.set(id, 'locationalData', { cellOrWorldDesc: WORLD, pos: spot.pos.slice(), rot: [0, 0, 0] });
          mp.set(id, 'percentages', { health: 1, magicka: 1, stamina: 1 });
        }
        if (on) mp.setNpcDifficultyTier(id, live.tier);
        if (on === off) mp.set(id, 'isDisabled', !on);
      } catch (e) { clog(spot.key, 'could not be switched', on ? 'on:' : 'off:', String(e)); }
    });
  }
  /*
    The lock its tier puts on the end chest, as the content build puts it on a
    cave's. One somebody claimed as storage has the lock its holder turns (#9586).
  */
  function lock(camp) {
    var p = g.__thornswoodProperty;
    if (p && p.storageHolder && p.storageHolder(camp.end)) return;
    var l = g.__thornswoodDungeonLoot, levels = l && l.TIER_ENEMIES && l.TIER_ENEMIES.endChestLock || {};
    var level = Number(levels[liveOf(camp).tier]) || 0;
    try {
      if (level) mp.callPapyrusFunction('method', 'ObjectReference', 'SetLockLevel', { type: 'form', desc: camp.end }, [level]);
      mp.set(mp.getIdFromDesc(camp.end), 'isLocked', level > 0);
    } catch (e) { clog('the end chest of', camp.id, 'could not be locked:', String(e)); }
  }
  /* The camp turns active: the easiest tier's enemies stand there, all of them alive. */
  function open(room) {
    var camp = campAt(room);
    if (!camp || !ready[camp.room]) return;
    state.live[camp.room] = { tier: camp.tiers[0], open: true, begun: false };
    apply(camp, true);
    lock(camp);
    // Whoever stands there already (staff opened it) is asked like anybody who comes.
    peopleAt(camp.room).forEach(function (id) { people[id].joined = false; people[id].asked = false; });
    save();
  }
  /* The camp turns inactive. bodies leaves the dead lying, for whoever beat them. */
  function shut(room, bodies) {
    var camp = campAt(room);
    if (!camp || !ready[camp.room]) return;
    var live = liveOf(camp);
    live.open = false;
    fighters(camp.room, true).forEach(function (f) {
      try { if (!(bodies && mp.get(f.id, 'isDead') === true)) mp.set(f.id, 'isDisabled', true); } catch (e) { clog('could not switch off', f.ref + ':', String(e)); }
    });
    // A panel that is up offers an empty camp now, so it goes.
    var e = entry();
    if (e && e.leftCamp) peopleAt(camp.room).forEach(function (id) { e.leftCamp(id, camp.room); });
    save();
  }

  // -------------------------------------------------------- who is at it --
  // Person to { room, joined, asked, offer }. Kept over a load of the gamemode.
  var people = g.__thornswoodCampPeople || (g.__thornswoodCampPeople = {});
  /* How far along the farther axis the nearest spot is, and how far as the crow flies. */
  function reachOf(camp, pos) {
    var axis = Infinity, flight = Infinity;
    camp.spots.forEach(function (s) {
      var dx = Math.abs(s.pos[0] - pos[0]), dy = Math.abs(s.pos[1] - pos[1]);
      axis = Math.min(axis, Math.max(dx, dy));
      flight = Math.min(flight, Math.hypot(dx, dy, s.pos[2] - pos[2]));
    });
    return { axis: axis, flight: flight };
  }
  var WORLD_LOWER = lower(WORLD);
  /* The camp this person is at: the one they were at until they are past leave, or in another. */
  function nearestCamp(pos, was) {
    var best = null, at = null;
    DOC.camps.forEach(function (c) {
      var camp = byId[c.id];
      // No camp is farther across than this, so most are passed over without a look at their spots.
      if (Math.abs(c.at[0] - pos[0]) > c.reach + DOC.leave * 2 || Math.abs(c.at[1] - pos[1]) > c.reach + DOC.leave * 2) return;
      var r = reachOf(camp, pos);
      if (camp.room === was) at = r;
      if (r.axis <= DOC.ask && (!best || r.flight < best.reach.flight)) best = { camp: camp, reach: r };
    });
    if (was && at && at.axis <= DOC.leave && !(best && best.camp.room !== was && best.reach.flight <= DOC.inside)) return { camp: byRoom[was], reach: at };
    return best;
  }
  function entry() { return g.__thornswoodDungeonEntry || null; }
  function isActive(room) {
    var rest = g.__thornswoodDungeonRest;
    return !!(ok && ready[lower(room)] && rest && rest.isActive(room));
  }
  function gone(actorId) {
    var was = people[actorId];
    delete people[actorId];
    var e = entry();
    if (was && e && e.leftCamp) e.leftCamp(Number(actorId), was.room);
  }
  /* online: everybody, as { id, cell, pos }. */
  function look(online) {
    if (!ok) return;
    var here = {}, e = entry();
    online.forEach(function (person) {
      var id = person.id, was = people[id], at = lower(person.cell) === WORLD_LOWER ? nearestCamp(person.pos, was && was.room) : null;
      here[id] = true;
      if (!at) { if (was) gone(id); return; }
      if (was && was.room !== at.camp.room) { gone(id); was = null; }
      var p = was || (people[id] = { room: at.camp.room, joined: false, inside: false, asked: false, offer: '' });
      p.inside = at.reach.flight <= DOC.inside;
    });
    Object.keys(people).forEach(function (id) { if (!here[id]) gone(id); });
    online.forEach(function (person) {
      var id = person.id, p = people[id];
      if (!p || !isActive(p.room)) return;
      if (p.inside && !p.joined) { p.joined = true; p.asked = true; if (e && e.leftCamp) e.leftCamp(id, p.room); return; }
      if (p.joined || !e || !e.approach) return;
      var offer = offered(p.room).join(' ');
      if (!p.asked) { p.asked = true; p.offer = offer; e.approach(id, p.room, mp.getIdFromDesc(campAt(p.room).end)); }
      // Somebody else picked meanwhile, or walked in: the panel says what is left to pick.
      else if (p.offer !== offer) { p.offer = offer; if (e.campChanged) e.campChanged(id, p.room); }
    });
  }

  /* The tiers a person at the camp may pick now. */
  function offered(room) {
    var camp = campAt(room);
    if (!camp) return [];
    var live = liveOf(camp);
    var held = live.begun || Object.keys(people).some(function (id) { return people[id].room === camp.room && people[id].inside; });
    return held ? [live.tier] : camp.tiers.slice();
  }
  /* A person takes the camp on at a tier. '' or why not. */
  function enter(actorId, room, tier) {
    var camp = campAt(room), p = people[actorId];
    if (!camp || !p || p.room !== camp.room) return 'You are no longer at the camp.';
    if (!isActive(camp.room)) return 'The camp is empty now.';
    var live = liveOf(camp);
    if (!p.joined && offered(camp.room).indexOf(tier) < 0) return 'The camp runs at tier ' + live.tier + ' now. Look again at what it offers.';
    if (tier !== live.tier) {
      live.tier = tier;
      apply(camp);
      lock(camp);
    }
    live.begun = true;
    p.joined = true;
    save();
    clog(Number(actorId).toString(16), 'takes', camp.place.name, 'on at tier', tier);
    return '';
  }
  /* Something of a camp was killed: whoever comes now fights at the tier it runs at. */
  function noteDeath(actorId) {
    var row = castById[Number(actorId) >>> 0];
    if (!row) return;
    var live = liveOf(row.camp);
    if (live.begun || !peopleAt(row.camp.room).length) return;
    live.begun = true;
    save();
  }
  function peopleAt(room) {
    room = lower(room);
    return Object.keys(people).filter(function (id) { return people[id].room === room; }).map(Number);
  }

  if (g.__thornswoodCampTimer) clearInterval(g.__thornswoodCampTimer);
  /* Stands the camps' enemies up, and ends once each camp has its own. */
  g.__thornswoodCampTimer = ok ? setInterval(function () {
    try { keep(); } catch (e) { clog('standing them up threw:', String(e && e.stack || e)); }
    if (toKeep && !toKeep.length) { clearInterval(g.__thornswoodCampTimer); g.__thornswoodCampTimer = null; }
  }, TICK_MS) : null;

  g.__thornswoodDungeonCamps = {
    DOC: DOC, MARK: MARK, look: look,
    rooms: function () { return Object.keys(ready); },
    has: function (room) { return !!campAt(room); },
    places: function () { return DOC.camps.map(function (c) { return byId[c.id].place; }); },
    /* A camp's id in dungeon-camps.json by its room, and its room by its id. */
    idOf: function (room) { var c = campAt(room); return c ? c.id : ''; },
    roomNamed: function (id) { return byId[id] ? byId[id].room : ''; },
    /* The tier's lock off the end chest, for whoever claimed the camp. */
    unlock: function (room) { var c = campAt(room); if (c) mp.set(mp.getIdFromDesc(c.end), 'isLocked', false); },
    placeOf: function (room) { var c = campAt(room); return c && c.place; },
    themeOf: function (room) { var c = campAt(room); return c ? c.theme : ''; },
    tier: function (room) { var c = campAt(room); return c ? liveOf(c).tier : 0; },
    isOpen: function (room) { var c = campAt(room); return !!c && liveOf(c).open; },
    begun: function (room) { var c = campAt(room); return !!c && liveOf(c).begun; },
    /* Whether some camp's enemies are still being stood up, so it is on no list yet. */
    coming: function () { return ok && (!toKeep || toKeep.length > 0); },
    /* Where staff are put before a camp, as goToSpot of staff.ts wants a spot: rooms is a place's, { room: true }. Null for a place that is no camp. */
    frontOf: function (rooms) {
      var c = Object.keys(rooms || {}).map(campAt).filter(Boolean)[0];
      return c ? { desc: WORLD, pos: c.front.pos.slice(), rot: c.front.rot.slice() } : null;
    },
    offered: offered, enter: enter, open: open, shut: shut, fighters: fighters, noteDeath: noteDeath, peopleAt: peopleAt,
    /* The camp a person is at, and the one they are fighting in. */
    roomAt: function (actorId) { var p = people[actorId]; return p ? p.room : ''; },
    roomIn: function (actorId) { var p = people[actorId]; return p && p.joined ? p.room : ''; },
    /* The camp an enemy is of, and the name its body is kept under. */
    roomOfActor: function (actorId) { var row = castById[Number(actorId) >>> 0]; return row ? row.camp.room : ''; },
    bodyKey: function (actorId) { var row = castById[Number(actorId) >>> 0]; return row ? 'camp:' + row.spot.key : ''; },
    roomOfChest: function (reference) { return roomOfChestRef[lower(reference)] || ''; },
    isEndChest: function (reference) { return !!campAt(reference); },
    bossesOf: function (room) { return fighters(room).filter(function (f) { return f.boss; }).map(function (f) { return f.ref; }); },
    /* The spot, camp and tier of an actor with this mark, for the NPC population. */
    ruleOf: function (mark) {
      var camp = mark && byId[mark.camp], spot = camp && camp.spots.filter(function (s) { return s.key === mark.spot; })[0];
      if (!spot) return null;
      return { room: camp.room, key: spot.key, base: spot.base, world: WORLD, pos: spot.pos.slice(), leash: DOC.leash, swims: DOC.kinds[spot.kind].swims === true, boss: spot.boss === true, species: spot.species };
    }
  };
})();
// ==== end thornswood dungeon camps ====
