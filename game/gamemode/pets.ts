// ==== thornswood pets ====
/*
  PETS ARE FOUND AND TAMED IN DUNGEONS, AND STAY WITH THE CHARACTER (#8109).

  Patrick, 6 Dec 2026, settling the dungeon tiers: no NPC followers, but pets
  will be added, found and tamed in a few of the tier 4 and tier 5 dungeons
  under set conditions. docs/systems/pets.md is the page.

  WHERE ONE IS FOUND. game/data/pets.json (staff data, carried inside
  gamemode.js as STAFF_DATA like the patrol roads) names each den: the
  dungeon (a place in game/data/dungeon-tiers.json), the tier that offers it,
  the room as Skyrim has it, the spot, and the kind of animal. A tier the
  place has as it stands is that room; a higher tier is its copy of that
  room (copies in dungeon-tiers.json), so a den in tier 4 of Bleak Falls
  Barrow is found only by those who chose tier 4 at the door. A den whose
  place, tier or room the tiers file does not have, or whose copy is not in
  the load order, is said in the log and not stood up.

  A STRAY. At start and on a gamemode reload, each den with nobody in it
  gets a stray: made from the kind's record at the spot, marked
  thornswoodNpcPet {run, den} beside the spawn command's {run} marker, and
  admitted by the population, which makes it docile: it picks no fight and no
  NPC picks one with it, so a draugr barrow's dead leave it be. It wanders
  a little round its den. Like a spawn nobody kept, it is gone when it dies
  or the server starts again, and a den whose stray is tamed or dies gets a
  new one restMinutes later.

  THE CONDITIONS, read from the table: you are in that tier of that dungeon
  (the den is nowhere else), you have no pet already (a character keeps
  one), and you bring what the kind eats (eats pieces of any of its foods,
  in any mix, taken when it is tamed). E on the stray opens a panel that
  says all three and whether you meet them, with Tame and Leave. Nobody
  types a line (Patrick, 4 Oct: buttons, not commands).

  YOURS. Tame turns that same stray into your pet: its marker names you, and
  the shared NPC runtime walks it after you (follow, in the runtime block),
  sets it down beside you when you go through a door or ride or are moved,
  and keeps it out of every fight. E on it opens your pet's panel: Stay here
  or Follow me, and Let it go (asked twice). E on somebody else's pet says it
  is somebody's.

  KEPT WITH THE CHARACTER. What you tamed is written on your character
  (thornswoodPet, private, kept in the character's own saved record, so a
  deleted character's pet goes with it and no register here names
  anybody). While you are in the world it is out beside you; when you leave,
  switch character or the server restarts, it is taken out of the world,
  and it comes back beside you when you next come in. A pet that dies lies
  the usual time and comes back to you backMinutes later. Its body gives
  nothing to a hunter and no kill to a warrior.
*/
(function () {
  'use strict';
  var g = globalThis;
  var fs = require('fs');
  var path = require('path');
  var RECORD = 'thornswoodPet';
  var PANEL_PROPERTY = 'thornswoodPetView';
  var TICK_MS = 2000;

  var state = g.__thornswoodPetsState || { dens: {}, pets: {}, asked: {}, shownAt: 0, said: {} };
  g.__thornswoodPetsState = state;
  // A den that could not stand a stray up waits for the next start or
  // reload, which is this load: what kept it from standing may be fixed now.
  Object.keys(state.dens).forEach(function (k) { if (state.dens[k].back === Infinity) { state.dens[k].back = 0; } });
  state.said = {};

  function plog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[pets]');
    console.log(a.join(' '));
  }
  function hex(id) { return (Number(id) >>> 0).toString(16); }
  function own(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }

  // Each staff file from STAFF_DATA, which the server's copy of the gamemode
  // carries, and from game/data only for a harness that runs this block on
  // its own (#2873). Written out per file, the shape test-2873 holds every
  // staff file's reader to.
  function petsFile() {
    return typeof STAFF_DATA !== 'undefined' && STAFF_DATA['pets.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['pets.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'pets.json'), 'utf8').replace(/^\uFEFF/, ''));
  }
  function tiersFile() {
    return typeof STAFF_DATA !== 'undefined' && STAFF_DATA['dungeon-tiers.json']
      ? JSON.parse(JSON.stringify(STAFF_DATA['dungeon-tiers.json']))
      : JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'dungeon-tiers.json'), 'utf8').replace(/^\uFEFF/, ''));
  }

  var DESC = /^[0-9a-f]{1,8}:[^:]+\.(esm|esp|esl)$/i;
  function whole(n, lo, hi) { return Number.isInteger(n) && n >= lo && n <= hi; }
  function point(p) { return Array.isArray(p) && p.length === 3 && p.every(Number.isFinite); }

  /*
    The staff's table, checked. Answers { kinds, dens, restMinutes,
    backMinutes, refused } or throws why it cannot be used at all. A den that
    is wrong on its own is refused by itself (refused, said in the log).
  */
  function petTable(doc, tiers) {
    if (!doc || doc.version !== 1) throw new Error('pets.json is not version 1');
    if (!whole(doc.restMinutes, 1, 10080) || !whole(doc.backMinutes, 1, 1440)) {
      throw new Error('pets.json has restMinutes or backMinutes out of range');
    }
    var kinds = {};
    Object.keys(doc.kinds || {}).forEach(function (key) {
      var k = doc.kinds[key];
      if (!/^[a-z][a-z-]{1,23}$/.test(key) || !k || typeof k.name !== 'string' || !k.name ||
          !DESC.test(String(k.base)) || !whole(k.eats, 1, 20) || !Array.isArray(k.food) || !k.food.length ||
          !k.food.every(function (f) { return Array.isArray(f) && DESC.test(String(f[0])) && typeof f[1] === 'string' && f[1]; })) {
        throw new Error('pets.json kind ' + key + ' is not a name, a base, what it eats and how many');
      }
      kinds[key] = { key: key, name: k.name, base: k.base, eats: k.eats,
        food: k.food.map(function (f) { return { item: f[0], name: f[1] }; }) };
    });
    var places = {};
    ((tiers && tiers.places) || []).forEach(function (p) { if (p && p.name) { places[p.name] = p; } });
    var dens = [], refused = [], keys = {};
    (doc.dens || []).forEach(function (d) {
      function refuse(why) { refused.push({ key: d && d.key, why: why }); }
      if (!d || !/^[a-z0-9-]{1,40}$/.test(String(d.key)) || keys[d.key]) { refuse('has no key of its own'); return; }
      keys[d.key] = true;
      if (!own(kinds, d.kind)) { refuse('names a kind the table does not have'); return; }
      if (!whole(d.tier, 4, 5)) { refuse('is not in tier 4 or 5 (pets are found only there)'); return; }
      if (!point(d.pos) || (d.rot !== undefined && !point(d.rot))) { refuse('has no spot'); return; }
      var place = places[d.place];
      if (!place) { refuse('names a place the dungeon tiers do not have'); return; }
      var tierList = Array.isArray(place.tiers) ? place.tiers : [];
      if (tierList.indexOf(d.tier) < 0) { refuse('names tier ' + d.tier + ', which ' + d.place + ' does not offer'); return; }
      if ((place.cells || []).indexOf(d.room) < 0) { refuse('names a room that is not ' + d.place + '\'s'); return; }
      var lowest = Math.min.apply(null, tierList);
      var cell = d.room;
      if (d.tier !== lowest) {
        var copy = place.copies && place.copies[String(d.tier)];
        cell = copy && copy.cells ? copy.cells[d.room] : '';
        if (!cell) { refuse('names tier ' + d.tier + ' of ' + d.place + ', which has no copy of that room'); return; }
      }
      dens.push({ key: d.key, place: d.place, tier: d.tier, room: d.room, cell: cell, kind: d.kind,
        pos: d.pos.slice(), rot: d.rot ? d.rot.slice() : [0, 0, 0] });
    });
    return { kinds: kinds, dens: dens, restMinutes: doc.restMinutes, backMinutes: doc.backMinutes, refused: refused };
  }

  var table = null;
  try {
    table = petTable(petsFile(), tiersFile());
    table.refused.forEach(function (r) { plog('den', r.key, r.why + ', so it is not stood up'); });
  } catch (e) {
    plog('the pet table cannot be used (' + (e && e.message) + '), so no den is stood up and no pet comes out');
    table = null;
  }

  function population() { return g.__thornswoodNpcPopulation || null; }
  function runtime() { return g.__thornswoodNpcRuntime || null; }

  /*
    What the owner tamed, or null. Only this block writes the record, so it
    is read from the character once and then kept here, for as long as the
    character is in the world (the tick forgets it when they leave): a tick
    every 2 s that asked the engine for every person's record and profile id
    was 20 reads a second with 20 people, all of them for an answer that had
    not changed.
  */
  var records = {};
  var inWorld = {};
  function recordOf(actorId) {
    if (own(records, actorId)) { return records[actorId]; }
    var r = null;
    try { r = mp.get(actorId, RECORD); } catch (e) { r = null; }
    r = r && typeof r === 'object' && table && own(table.kinds, r.kind) ? r : null;
    records[actorId] = r;
    return r;
  }
  function writeRecord(actorId, r) {
    try { mp.set(actorId, RECORD, r); records[actorId] = r; return true; } catch (e) {
      plog('could not write the pet of', hex(actorId) + ':', String(e && e.message || e));
      return false;
    }
  }

  /* Standing and alive. A form that is gone, or dead, is neither. */
  function alive(ref) {
    if (!ref) { return false; }
    try { return mp.get(ref, 'isDead') === false; } catch (e) { return false; }
  }

  function markOf(ref) {
    try { var m = mp.get(ref, 'thornswoodNpcPet'); return m && typeof m === 'object' ? m : null; } catch (e) { return null; }
  }

  /*
    One animal of the kind, at the spot, marked, admitted and enrolled.
    mp.place then a locationalData move, as /spawn and the patrols make one.
    The markers go on before admission, so the population and every later
    start read them. 0 when it cannot be stood up, and nothing is left.
  */
  function place(kind, cellDesc, pos, rot, mark) {
    var pop = population(), rt = runtime();
    if (!pop || typeof pop.admit !== 'function' || !rt || typeof rt.follow !== 'function') {
      return { ref: 0, why: 'there is no NPC population on this server' };
    }
    var ref = 0;
    try {
      var run = serverRunId();
      ref = mp.place(mp.getIdFromDesc(kind.base));
      mp.set(ref, 'locationalData', { cellOrWorldDesc: cellDesc, pos: pos.slice(), rot: rot.slice() });
      mp.set(ref, 'thornswoodNpcCommanded', { run: run });
      var m = { run: run };
      for (var k in mark) { if (own(mark, k)) { m[k] = mark[k]; } }
      mp.set(ref, 'thornswoodNpcPet', m);
      if (!pop.admit(ref, mp.getNpcAIState(ref))) { throw new Error('the NPC population did not admit it'); }
      rt.enroll(ref);
      return { ref: ref, why: '' };
    } catch (e) {
      // Nothing is left of it: out of the population, the runtime and the world.
      if (ref) { removeSpawned(ref); }
      return { ref: 0, why: String(e && e.message || e) };
    }
  }

  // ------------------------------------------------------------------ dens --
  function denOf(key) {
    if (!own(state.dens, key)) { state.dens[key] = { ref: 0, back: 0 }; }
    return state.dens[key];
  }

  function keepDens(now) {
    if (!table) { return; }
    table.dens.forEach(function (d) {
      var den = denOf(d.key);
      if (den.ref) {
        var m = markOf(den.ref);
        if (alive(den.ref) && m && m.den === d.key) { return; }
        // Died, or was tamed away (tame() clears ref itself), or is gone.
        den.ref = 0;
        den.back = now + table.restMinutes * 60000;
        plog('den', d.key, 'is empty; a new stray comes in', table.restMinutes, 'minutes');
        return;
      }
      if (now < den.back) { return; }
      var made = place(table.kinds[d.kind], d.cell, d.pos, d.rot, { den: d.key });
      if (made.ref) {
        den.ref = made.ref;
        plog('den', d.key, '(' + d.place + ', tier ' + d.tier + '): a stray', table.kinds[d.kind].name, hex(made.ref));
      } else {
        // Said once a reason, and tried at the next start or reload, not on a timer.
        den.back = Infinity;
        plog('den', d.key, 'could not stand a stray up:', made.why);
      }
    });
  }

  function denByRef(ref) {
    if (!table) { return null; }
    for (var i = 0; i < table.dens.length; i++) {
      var den = state.dens[table.dens[i].key];
      if (den && den.ref === ref) { return table.dens[i]; }
    }
    return null;
  }

  // ------------------------------------------------------------------ pets --
  function placeOfActor(actorId) {
    try {
      var cell = mp.get(actorId, 'worldOrCellDesc'), pos = mp.get(actorId, 'pos');
      var rot = [0, 0, 0];
      try { rot = mp.get(actorId, 'angle') || rot; } catch (e) { rot = [0, 0, 0]; }
      return cell && point(pos) ? { cell: String(cell), pos: pos.slice(), rot: rot.slice() } : null;
    } catch (e) { return null; }
  }

  function tellOwner(actorId, line) {
    var pid = 0;
    try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
    if (pid > 0 && typeof g.__thornswoodToProfile === 'function') { g.__thornswoodToProfile(pid, line); }
  }

  function petName(rec) { return table.kinds[rec.kind].name.toLowerCase(); }

  /* The owner's pet, out beside them while they are in the world. */
  function keepPet(actorId, now) {
    var rec = recordOf(actorId);
    var ref = state.pets[actorId] || 0;
    if (!rec) {
      if (ref) { removeSpawned(ref); delete state.pets[actorId]; }
      return;
    }
    if (ref) {
      if (alive(ref)) { return; }
      // Its body lies the usual time and goes (a temporary spawn's death);
      // the pet comes back to its owner later.
      delete state.pets[actorId];
      rec.back = now + table.backMinutes * 60000;
      writeRecord(actorId, rec);
      tellOwner(actorId, 'Your ' + petName(rec) + ' has fallen. It finds its way back to you in ' +
        table.backMinutes + ' minutes.');
      plog(hex(actorId) + '\'s pet', hex(ref), 'fell; back in', table.backMinutes, 'minutes');
      return;
    }
    if (rec.back && now < rec.back) { return; }
    var dead = false;
    try { dead = !!mp.get(actorId, 'isDead'); } catch (e) { dead = true; }
    if (dead) { return; }
    var at = placeOfActor(actorId);
    if (!at) { return; }
    // It could not come out in this room or world: it tries again when the
    // owner is somewhere else, or at the next start or reload.
    if (state.said[actorId] === at.cell) { return; }
    var made = place(table.kinds[rec.kind], at.cell, at.pos, at.rot, { owner: actorId >>> 0 });
    if (!made.ref) {
      state.said[actorId] = at.cell;
      plog(hex(actorId) + '\'s pet could not come out in', at.cell + ':', made.why);
      return;
    }
    delete state.said[actorId];
    state.pets[actorId] = made.ref;
    if (rec.back) { delete rec.back; writeRecord(actorId, rec); }
  }

  function ownerOfPet(ref) {
    for (var owner in state.pets) {
      if (own(state.pets, owner) && state.pets[owner] === ref) { return Number(owner) >>> 0; }
    }
    return 0;
  }

  function tick() {
    var now = Date.now();
    keepDens(now);
    if (!table) { return; }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    var here = {};
    for (var i = 0; i < online.length; i++) {
      var actorId = online[i] >>> 0;
      // A character is in the world once it has a profile, and keeps it.
      if (!inWorld[actorId]) {
        var pid = 0;
        try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
        if (pid <= 0) { continue; }
        inWorld[actorId] = true;
      }
      here[actorId] = true;
      try { keepPet(actorId, now); } catch (e) { plog('keeping the pet of', hex(actorId), 'threw:', String(e && e.message || e)); }
    }
    Object.keys(inWorld).forEach(function (actorId) {
      if (here[actorId]) { return; }
      delete inWorld[actorId];
      delete records[actorId];
    });
    Object.keys(state.pets).forEach(function (owner) {
      if (here[owner]) { return; }
      // Left the world, switched character, or was taken out: the pet goes with them.
      removeSpawned(state.pets[owner]);
      delete state.pets[owner];
    });
  }

  // ----------------------------------------------------------------- panel --
  try {
    mp.makeProperty(RECORD, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  } catch (e) { /* made by an earlier load. harmless. */ }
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
        '    if (st.thornswoodPetAt === v.at) { return; }',
        '    st.thornswoodPetAt = v.at;',
        '    var body = JSON.stringify(v);',
        '    var src = "(function(){try{" +',
        '      "var d=" + body + ";" +',
        '      "if(window.thornswoodPet&&window.thornswoodPet.setData){window.thornswoodPet.setData(d);}" +',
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
      plog('could not send the pet panel to', hex(actorId) + ':', String(e && e.message || e));
    }
  }

  function foodWords(kind) {
    var names = kind.food.map(function (f) { return f.name; });
    return names.length > 1 ? names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1] : names[0];
  }

  /* How many pieces of the kind's food the pack holds, by entry. */
  function foodIn(actorId, kind) {
    var inv = null;
    try { inv = mp.get(actorId, 'inventory'); } catch (e) { inv = null; }
    var entries = (inv && inv.entries) || [];
    var ids = {};
    kind.food.forEach(function (f) { var id = idOf(f.item); if (id) { ids[id] = true; } });
    var n = 0;
    entries.forEach(function (e) { if (ids[e.baseId] && !mintedEntry(e)) { n += e.count; } });
    return { count: n, entries: entries, ids: ids };
  }

  /* Takes kind.eats pieces of its food, in the order the pack holds them, in one write. */
  function takeFood(actorId, kind) {
    var had = foodIn(actorId, kind);
    if (had.count < kind.eats) { return false; }
    var left = kind.eats;
    var entries = had.entries.map(function (e) { var c = {}; for (var k in e) { if (own(e, k)) { c[k] = e[k]; } } return c; });
    for (var i = 0; i < entries.length && left > 0; i++) {
      if (!had.ids[entries[i].baseId] || mintedEntry(entries[i])) { continue; }
      var take = Math.min(left, entries[i].count);
      entries[i].count -= take;
      left -= take;
    }
    mp.set(actorId, 'inventory', { entries: entries.filter(function (e) { return e.count > 0; }) });
    return true;
  }

  function denView(actorId, d, note) {
    var kind = table.kinds[d.kind];
    var rec = recordOf(actorId);
    var food = foodIn(actorId, kind).count;
    var lines = [
      'A stray ' + kind.name.toLowerCase() + ' has made its den here. It watches you, wary but not hostile.',
      'It will follow somebody who brings it ' + kind.eats + ' pieces of ' + foodWords(kind) + '.'
    ];
    var meets = [
      { ok: true, text: 'You found it in tier ' + d.tier + ' of ' + d.place + '.' },
      { ok: !rec, text: rec ? 'You already have a ' + petName(rec) + '. A character keeps one pet.' : 'You have no pet yet.' },
      { ok: food >= kind.eats, text: 'You carry ' + food + ' of the ' + kind.eats + ' pieces it wants.' }
    ];
    var can = meets.every(function (m) { return m.ok; });
    return { open: true, title: 'A stray ' + kind.name.toLowerCase(), lines: lines, meets: meets, note: note || '',
      buttons: [{ do: 'close', label: 'Leave' }, { do: 'tame', label: 'Tame', go: true, off: !can }] };
  }

  function mineView(actorId, rec, ref, note) {
    var m = markOf(ref);
    var following = !(m && m.stay === true);
    var name = petName(rec);
    var lines = [
      'Your ' + name + (rec.from ? ', from ' + rec.from : '') + '.',
      following ? 'It follows you, through doors too, and keeps out of fights.'
        : 'It stays here until you tell it to follow you again.',
      'It is yours for as long as this character is. When you leave the world it goes with you, and it comes back with you.'
    ];
    return { open: true, title: 'Your ' + name, lines: lines, meets: [], note: note || '',
      buttons: [
        { do: 'close', label: 'Close' },
        { do: 'free', label: 'Let it go' },
        following ? { do: 'stay', label: 'Stay here', go: true } : { do: 'follow', label: 'Follow me', go: true }
      ] };
  }

  function freeView(rec) {
    var name = petName(rec);
    return { open: true, title: 'Let your ' + name + ' go?', meets: [], note: '',
      lines: ['It goes back to the wild and does not come back. You can tame another in a dungeon that has one.'],
      buttons: [{ do: 'close', label: 'Keep it' }, { do: 'freeyes', label: 'Let it go', go: true }] };
  }

  /*
    E on somebody, from the front plugin's /merchant e <id> (teleport.ts).
    Answers true when the one pressed is a stray or a pet, after opening its
    panel or saying whose it is; false for everybody else.
  */
  function pressed(actorId, npcId) {
    if (!table || !npcId) { return false; }
    actorId = actorId >>> 0; npcId = npcId >>> 0;
    var d = denByRef(npcId);
    if (d && alive(npcId)) {
      if (!withinResourceReach(actorId, npcId)) { return true; }
      state.asked[actorId] = { ref: npcId, den: d.key };
      show(actorId, denView(actorId, d, ''));
      return true;
    }
    var owner = ownerOfPet(npcId);
    if (!owner) { return false; }
    if (owner !== actorId) {
      var rec = recordOf(owner);
      tellOwner(actorId, 'This ' + (rec ? petName(rec) : 'animal') + ' is somebody\'s pet. It pays you no mind.');
      return true;
    }
    var mine = recordOf(actorId);
    if (!mine) { return false; }
    state.asked[actorId] = { ref: npcId, mine: true };
    show(actorId, mineView(actorId, mine, npcId, ''));
    return true;
  }

  function tame(actorId) {
    var ask = state.asked[actorId];
    if (!ask || !ask.den) { return { line: 'Press E on the stray again.', close: true }; }
    var d = null;
    for (var i = 0; i < table.dens.length; i++) { if (table.dens[i].key === ask.den) { d = table.dens[i]; } }
    var den = d && state.dens[d.key];
    if (!d || !den || den.ref !== ask.ref || !alive(ask.ref)) { return { line: 'It is gone.', close: true }; }
    if (!withinResourceReach(actorId, ask.ref)) { return { line: 'Come closer to it.', view: denView(actorId, d, 'Come closer to it.') }; }
    if (recordOf(actorId)) { return { view: denView(actorId, d, 'A character keeps one pet.') }; }
    var kind = table.kinds[d.kind];
    if (!takeFood(actorId, kind)) {
      return { view: denView(actorId, d, 'It wants ' + kind.eats + ' pieces of ' + foodWords(kind) + '.') };
    }
    var rec = { kind: kind.key, from: d.place, at: Date.now() };
    if (!writeRecord(actorId, rec)) { return { line: 'That did not work. Tell staff with /helpme.', close: true }; }
    var ref = ask.ref;
    try { mp.set(ref, 'thornswoodNpcPet', { run: serverRunId(), owner: actorId >>> 0 }); } catch (e) {
      // It follows by the runtime's policy now; only a reload would read it as a stray again.
      plog('could not mark', hex(ref), 'as the pet of', hex(actorId) + ':', String(e && e.message || e));
    }
    var rt = runtime();
    if (rt && rt.follow) { rt.follow(ref, actorId >>> 0); }
    den.ref = 0;
    den.back = Date.now() + table.restMinutes * 60000;
    state.pets[actorId] = ref;
    delete state.asked[actorId];
    plog(hex(actorId), 'tamed the stray', kind.name, hex(ref), 'in', d.place, 'tier', d.tier);
    return { line: 'The ' + kind.name.toLowerCase() + ' eats from your hand and falls in beside you. It is yours now.', close: true };
  }

  function mineAsked(actorId) {
    var ask = state.asked[actorId];
    var ref = state.pets[actorId] || 0;
    var rec = recordOf(actorId);
    if (!ask || !ask.mine || !rec || !ref || ask.ref !== ref || !alive(ref)) { return null; }
    return { ref: ref, rec: rec };
  }

  function setFollow(actorId, on) {
    var m = mineAsked(actorId);
    if (!m) { return { line: 'Press E on your pet again.', close: true }; }
    var rt = runtime();
    if (!rt || !rt.follow || !rt.follow(m.ref, on ? actorId >>> 0 : 0)) {
      return { line: 'That did not work. Tell staff with /helpme.', close: true };
    }
    // On its marker too, so a gamemode reload keeps it staying (the population reads stay).
    var mark = { run: serverRunId(), owner: actorId >>> 0 };
    if (!on) { mark.stay = true; }
    try { mp.set(m.ref, 'thornswoodNpcPet', mark); } catch (e) {
      plog('could not mark', hex(m.ref), 'as staying or following:', String(e && e.message || e));
    }
    return { line: on ? 'Your ' + petName(m.rec) + ' follows you.' : 'Your ' + petName(m.rec) + ' stays here.', close: true };
  }

  function free(actorId) {
    var m = mineAsked(actorId);
    if (!m) { return { line: 'Press E on your pet again.', close: true }; }
    delete state.asked[actorId];
    delete state.pets[actorId];
    writeRecord(actorId, null);
    removeSpawned(m.ref);
    plog(hex(actorId), 'let their', table.kinds[m.rec.kind].name, 'go');
    return { line: 'Your ' + petName(m.rec) + ' looks back once and is gone.', close: true };
  }

  /*
    /pet tame | stay | follow | free | freeyes | close, the panel's buttons.
    Nobody is told to type any of them (#8109; Patrick, 4 Oct).
  */
  function command(parts, actorId, profileId, toProfile) {
    var what = String((parts && parts[1]) || '').toLowerCase();
    if (!actorId) { toProfile(profileId, 'You are not in the world yet.'); return true; }
    if (!table) { toProfile(profileId, 'Pets are not running on this server.'); return true; }
    actorId = actorId >>> 0;
    var done = null;
    if (what === 'tame') { done = tame(actorId); }
    else if (what === 'stay') { done = setFollow(actorId, false); }
    else if (what === 'follow') { done = setFollow(actorId, true); }
    else if (what === 'free') {
      var m = mineAsked(actorId);
      done = m ? { view: freeView(m.rec) } : { line: 'Press E on your pet again.', close: true };
    }
    else if (what === 'freeyes') { done = free(actorId); }
    else { delete state.asked[actorId]; done = { close: true }; }
    if (done.line) { toProfile(profileId, done.line); }
    if (done.view) { show(actorId, done.view); }
    else if (done.close) { show(actorId, { open: false }); }
    return true;
  }

  /* Whether a body is a pet's or a stray's: nothing comes off it, and its death is nobody's kill. */
  function isPet(ref) { return !!markOf(ref); }

  if (g.__thornswoodPetsTimer) { clearInterval(g.__thornswoodPetsTimer); g.__thornswoodPetsTimer = null; }
  if (table) {
    try { tick(); } catch (e) { plog('the first pass threw:', String(e && e.message || e)); }
    g.__thornswoodPetsTimer = setInterval(guard('pets', tick), TICK_MS);
    plog(table.dens.length + ' den(s),', Object.keys(table.kinds).length + ' kind(s) of pet');
  }

  g.__thornswoodPets = {
    pressed: pressed, command: command, isPet: isPet, petTable: petTable, tick: tick,
    PANEL_PROPERTY: PANEL_PROPERTY, RECORD: RECORD
  };
})();
// ==== end thornswood pets ====
