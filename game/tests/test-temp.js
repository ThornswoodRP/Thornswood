// test-temp.js
//
// Temperature: where you are standing, what you are wearing, and the fire.
//
// Patrick, 23 September, with five screenshots of the meter reading Fine 50
// outside at night, beside a brazier, inside the Bannered Mare and standing in
// its fire pit: "not any warmer when near or in fire or in a building also
// make so if you are in a fire you catch on fire". Then "yeah forges and stuff
// like that should be included too because they are hot", and "also clothing
// should affect temperature depening on what clothes and if you are weaing
// them no clothes should equal colder some clothes/armor should be hotter than
// others etc".
//
// THE METER WAS NEVER WRONG. Nothing ever told it where anybody was standing,
// so every one of those screenshots is the same bug: n.place was '' and the
// target was always comfort. So the first thing this checks is that the two
// halves are actually joined up - that the client reports, that the server has
// a number for every word the client can send, and that the fire table the
// client scans with is the one the builder wrote.
//
// It drives the REAL needs block out of gamemode.js over a fake mp and a fake
// clock, the way test-needs.js does.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');
const FRONT = fs.readFileSync(path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js'), 'utf8');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const A = '// ==== thornswood needs: hunger, thirst and exhaustion ====';
const B = '// ==== end thornswood needs ====';
const a = src.indexOf(A);
const b = a < 0 ? -1 : src.indexOf(B, a);
const block = (a >= 0 && b >= 0) ? src.slice(a, b) : null;
yes('the needs block is in the gamemode', block !== null);

// The installed table, lifted rather than re-read from warmth.json, because
// what the server runs on is the line in gamemode.js.
const warmLine = require('../../tests/gamemode-tables.js').lineOf(src, 'WARMTH');
yes('the warmth table is installed in the gamemode', !!warmLine);
const WARMTH = warmLine ? JSON.parse(warmLine[1]) : { items: {} };
const skyLine = require('../../tests/gamemode-tables.js').lineOf(src, 'WEATHER');
const WEATHER = skyLine ? JSON.parse(skyLine[1]) : { most: 0, mid: 0, items: {} };
const wetLine = require('../../tests/gamemode-tables.js').lineOf(src, 'WATERS');
const WATERS = wetLine ? JSON.parse(wetLine[1]) : { items: {} };

/*
  EVERYDAY CLOTHES (#6479): the starting farm clothes and boots, which the box
  logged going on every new character on 29 November. The place targets are
  for somebody dressed like this, so the checks about the place, the fire and
  the water dress people in them; bare skin is its own check further down.
*/
const EVERYDAY = ['1be1a:Skyrim.esm', '1be1b:Skyrim.esm'];
yes('the everyday clothes are in the installed table, a body and a pair of boots',
    !!WARMTH.items[EVERYDAY[0]] && WARMTH.items[EVERYDAY[0]].c === 'body' &&
    !!WARMTH.items[EVERYDAY[1]] && WARMTH.items[EVERYDAY[1]].c === 'feet');

/*
  The rig.

  idOf and the inventory are the two things the clothing half needs and that
  test-needs.js does not supply: descriptors are resolved to numbers on a live
  server out of the load order, so here every descriptor resolves to its own
  index, and the fake mp answers 'inventory' with whatever the test dressed
  somebody in.
*/
// The rig's one cell, out of doors, and its one room (#7805).
const OPEN_AIR = 'cell:X.esm';
const ROOM = 'room:X.esm';
const SNOWY = 'snow:X.esm';      // a world all snow (#8318)
const LAKE = 'lake:X.esm';       // a world whose water is at 0 (#8318)

function rig(opts) {
  opts = opts || {};
  const store = {};
  // The server's globals, for a block another one answers (the furniture
  // block's inTown, #6479), and the fires, under 'cell:X.esm'.
  const G = {};
  const FIRES = { reach: 300, inside: 90, items: {} };
  // And the tents, under the same cell (Build-TentTable.js, #6479).
  const TENTS = { items: {} };
  const worn = {};
  const equipped = {};
  const cells = {};
  const pos = {};
  const props = {};
  /*
    THE NIGHT IS THE SERVER'S CLOCK (#8318): noon UTC, or nine at night for a
    rig made with { night: true }, the hour the engine paints the sky from.
  */
  const clock = { now: opts.night ? Date.UTC(2023, 10, 14, 21, 0, 0) : Date.UTC(2023, 10, 14, 12, 0, 0) };
  /*
    AND THE SNOW AND THE WATER ARE ITS GROUND (#8318): a world all snow round
    the rig's one spot, a lake whose water is at 0, and a room's pool at 0
    for any room somebody is said to swim in (the place wrapper, below).
  */
  const GROUND = {
    snow: { 'snow:X.esm': { '-1|-1': 1, '0|-1': 1, '-1|0': 1, '0|0': 1 } },
    water: { worlds: { 'lake:X.esm': 0 }, cells: {}, rooms: {} },
    placed: {}
  };
  const ids = {};
  let nextId = 0x10;
  function idOf(desc) {
    if (!ids[desc]) { ids[desc] = nextId++; }
    return ids[desc];
  }
  const Fake = standInEngine({
    // The realm clock the sky is painted from runs on the rig's clock, as an
    // engine whose staff never set the hour runs it on UTC (#10645).
    getRealmClock: function () { return { realMs: clock.now, gameMs: clock.now, rate: 1 }; },
    makeProperty: function (name, policy) {
      if (name === 'thornswoodNeeds') { G.needsPolicy = policy; }
    },
    getActorRuntimeIdentity: function (id) { return String(id); },
    getNpcAIState: function (id) { return { profileId: id, lifeGeneration: 0, isConnected: !!store[id], isDead: false, isDisabled: false }; },
    // The real one turns a form id back into its descriptor. The rig knows
    // both halves already, because it is what hands out the ids.
    getDescFromId: function (id) {
      for (const d in ids) {
        if (Object.prototype.hasOwnProperty.call(ids, d) && ids[d] === id) { return d; }
      }
      return '';
    },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return Object.keys(store).map(Number); }
      if (key === 'isGodMode') { return id === opts.exempt; }
      if (key === 'worldOrCellDesc') { return cells[id] || OPEN_AIR; }
      if (key === 'inventory') { return { entries: worn[id] || [] }; }
      if (key === 'equipment') {
        if (!Object.prototype.hasOwnProperty.call(equipped, id)) { return undefined; }
        return { inv: { entries: equipped[id] || [] } };
      }
      if (key === 'pos') { return pos[id] || [0, 0, 0]; }
      return store[id] ? store[id].v : undefined;
    },
    set: function (id, key, v) {
      if (key === 'thornswoodBurnVisual') { return; }
      if (key === 'thornswoodBurn') {
        if (!props[id]) { props[id] = []; }
        props[id].push(v);
        return;
      }
      if (!store[id]) { store[id] = {}; }
      if (key === 'thornswoodNeeds') { store[id].writes = (store[id].writes || 0) + 1; }
      store[id].v = v;
    }
  });
  let ticker = null;
  const fn = new Function(
    'globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval',
    'guard', 'notify', 'say', 'Math', 'Number', 'String', 'Object', 'isFinite',
    'idOf', 'WARMTH', 'WEATHER', 'WATERS', 'FIRE_SPOTS', 'TENT_SPOTS', 'WORLDSPACES', 'GROUND',
    require('../../tests/fixtures/form-desc-helpers') + block + '\nreturn globalThis.__thornswoodNeeds;');
  const api = fn(
    G, Fake, { now: function () { return clock.now; } },
    { log: function () { } },
    // The burn timer is caught rather than run, so a test can beat it by hand.
    // By its name: the fire's own one second measure (#6479) is fast too.
    function (f, ms) { if (f && f.name === 'burnTick') { ticker = f; } return 0; },
    function () { },
    function (n, f) { return f; },
    function () { }, function () { },
    Math, Number, String, Object, isFinite,
    idOf, WARMTH, WEATHER, WATERS, FIRES, TENTS, new Set([OPEN_AIR, SNOWY, LAKE]), GROUND);
  api.clock = clock;
  /*
    THE ROOM IS THE CELL (#7805). The server takes indoors from the cell it
    has somebody in, and the rig's one cell is out of doors, so somebody
    whose client says indoors is stood in the rig's room first, the only
    place a real client says it, and taken back out to the open air when it
    says anything out of doors. A cell a check put them in stays theirs.

    THE SNOW AND THE WATER ARE THE GROUND (#8318) the same way: somebody
    whose client says snow is stood in the snowy world, and somebody who
    says water or shallow is stood in the lake, or in their room's pool,
    as deep as the word, and taken back to their own spot after. The night
    bit is not read at all: a check that wants the night makes its rig at
    night.
  */
  const placeSaid = api.place;
  const dryAt = {};
  api.place = function (id, kind) {
    const here = cells[id] || OPEN_AIR;
    const wet = kind === 'water' || kind === 'shallow';
    if (kind === 'indoors' && here === OPEN_AIR) { cells[id] = ROOM; }
    else if (kind !== 'indoors' && here === ROOM && !wet) { delete cells[id]; }
    if (here === SNOWY && kind !== 'snow') { delete cells[id]; }
    if (here === LAKE && !wet) { delete cells[id]; }
    if (kind === 'snow' && !cells[id]) { cells[id] = SNOWY; }
    if (wet) {
      if (!cells[id]) { cells[id] = LAKE; }
      if (cells[id] !== LAKE) { GROUND.water.rooms[cells[id]] = 0; }
      if (!Object.prototype.hasOwnProperty.call(dryAt, id)) { dryAt[id] = pos[id]; }
      const p = pos[id] || [0, 0, 0];
      pos[id] = [p[0], p[1], kind === 'water' ? -100 : -30];
    } else if (Object.prototype.hasOwnProperty.call(dryAt, id)) {
      if (dryAt[id]) { pos[id] = dryAt[id]; } else { delete pos[id]; }
      delete dryAt[id];
    }
    return placeSaid.apply(this, arguments);
  };
  api.G = G;
  api.saved = function (id) { return Fake.get(id, 'thornswoodNeeds'); };
  api.writes = function (id) { return store[id].writes; };
  /** A lit fire at xyz in the rig's one cell, or in the cell named. */
  api.fireAt = function (xyz, cell) {
    cell = cell || OPEN_AIR;
    (FIRES.items[cell] = FIRES.items[cell] || []).push([xyz[0], xyz[1], xyz[2], 1, 0]);
  };
  /**
   * A tent in the rig's one cell: at xyz, turned by rot (radians), at scale,
   * with box (Build-TentTable.js's row).
   */
  api.tentAt = function (xyz, rot, scale, box) {
    (TENTS.items['cell:X.esm'] = TENTS.items['cell:X.esm'] || []).push(xyz.concat(rot, [scale], box));
  };
  /** The needs record, changed and put back as the server would hold it. */
  api.change = function (id, f) { const n = Fake.get(id, 'thornswoodNeeds'); f(n); Fake.set(id, 'thornswoodNeeds', n); };
  api.idOf = idOf;
  api.cellOf = function (id, desc) { cells[id] = desc; };
  api.putAt = function (id, xyz) { pos[id] = xyz; if (!store[id]) { store[id] = {}; } };
  api.caught = function (id) { return props[id] || []; };
  api.burnTick = function () { if (ticker) { ticker(); } };
  /** Put a set of descriptors on somebody's back (inventory + equipment). */
  api.dress = function (id, descs) {
    const entries = descs.map(function (d) { return { baseId: idOf(d), worn: true }; });
    worn[id] = entries;
    equipped[id] = entries.slice();
  };
  /** The same things, in the pack rather than on. */
  api.carry = function (id, descs) {
    worn[id] = descs.map(function (d) { return { baseId: idOf(d), worn: false }; });
    equipped[id] = [];
  };
  /** A worn thing by raw id, for the piece no table has heard of. */
  api.wearRaw = function (id, baseId) {
    const entries = [{ baseId: baseId, worn: true }];
    worn[id] = entries;
    equipped[id] = entries.slice();
  };
  /**
   * Inventory worn flags say one thing; equipment says another.
   * #608: warmth must follow equipment when that record is readable.
   */
  api.dressDisagree = function (id, invDescs, eqDescs) {
    worn[id] = (invDescs || []).map(function (d) { return { baseId: idOf(d), worn: true }; });
    equipped[id] = (eqDescs || []).map(function (d) { return { baseId: idOf(d), worn: true }; });
  };
  api.minutes = function (m) { clock.now += m * 60000; };
  return api;
}

/*
  One descriptor out of the installed table, by material and by EXACTLY what it
  covers.

  Exactly, not "contains", and that is the second time coverage has been the
  thing that broke a comparison in this file. Asking for any heavy piece
  covering a body and any cloth piece covering a body got a cuirass that also
  covered arms and a shirt that did not, so "metal is worse than cloth" was
  being measured against two different amounts of skin and came out backwards.
  Two things that differ in two ways measure neither.
*/
/* A row the gamemode's table holds, by its descriptor, for the pieces a check names. */
function row(desc) { return Object.prototype.hasOwnProperty.call(WARMTH.items, desc) ? desc : null; }

/* The lightest piece of a material on exactly these parts. */
function lightestOf(material, covers) {
  let best = null;
  for (const d in WARMTH.items) {
    if (!Object.prototype.hasOwnProperty.call(WARMTH.items, d)) { continue; }
    const r = WARMTH.items[d];
    if (r.m === material && r.c === covers && (!best || r.w < WARMTH.items[best].w)) { best = d; }
  }
  return best;
}

function oneOf(material, covers) {
  for (const d in WARMTH.items) {
    if (!Object.prototype.hasOwnProperty.call(WARMTH.items, d)) { continue; }
    const r = WARMTH.items[d];
    if (r.m === material && (!covers || r.c === covers)) { return d; }
  }
  return null;
}

if (block) {
  const NEEDS = rig().NEEDS;

  // ------------------------------------------------ the two halves joined up
  {
    /*
      EVERY WORD THE CLIENT CAN SEND HAS A NUMBER HERE.

      This is the check that would have caught the original bug if the client
      had ever been written: place() refuses a word it has no number for and
      answers '' without saying anything, so a client reporting 'outdoors' to a
      server that has never heard of it looks exactly like a client that is not
      reporting at all.
    */
    /*
      THE PLACE BLOCK, NOT THE WHOLE PLUGIN. The first version of this searched
      the file for `kind = '...'` and found the jump and sprint state machines
      several hundred lines away, then reported the server as missing numbers
      for "jump" and "sprint". Scope the search to the block that is being
      tested; this file has now made that mistake once and test-hud.js twice.
    */
    const from = FRONT.indexOf('const FIRE_BASES');
    const to = FRONT.indexOf('   * Jump and sprint.', from);
    const where = (from >= 0 && to > from) ? FRONT.slice(from, to) : '';
    yes('the place block is findable in the plugin', !!where);
    // The words are what placeKind answers (#4653).
    const kindAt = where.indexOf('function placeKind(');
    const kindEnd = where.slice(kindAt).search(/\r?\n  \}\r?\n/);
    const kindBody = kindAt >= 0 && kindEnd >= 0 ? where.slice(kindAt, kindAt + kindEnd) : '';
    const sends = (kindBody.match(/return '([a-z]+)'/g) || [])
      .map(function (s) { return /'([a-z]+)'/.exec(s)[1]; });
    yes('the client reports a place at all', sends.length >= 5);
    const missing = sends.filter(function (w) { return typeof NEEDS.place[w] !== 'number'; });
    yes('and the server has a number for every word it sends' +
        (missing.length ? ' (missing ' + missing.join(', ') + ')' : ''),
        missing.length === 0);
    yes('the client sends it over the one channel there is',
        /'\/place '/.test(where) && /tellServer\(line\)/.test(where));
    yes('and the server answers that command',
        /word === '\/place'/.test(src));
    // The line carries the weather and the clock as well as the word. The
    // server reads the word and the weather: the roof, the height and the
    // fire are its own measures (#4940, #7805), and so are the night, the
    // snow and the water (#8318), so it passes none of them on.
    yes('the line carries the weather and the clock',
        /skyId/.test(where) && /night/.test(where));
    yes('and the server takes the word and the weather off the command, and no more',
        /pl\.place\(actorId, String\(parts\[1\] \|\| ''\), parts\[2\]\);/.test(src));
    /*
      #841: night must follow GameHour (what paints the sky), not
      Utility.getCurrentGameTime (GameDaysPassed). SkyMP TimeService writes
      0x38, the value that paints the sky; the game makes GameDaysPassed from
      it and its own whole days (#4661).
    */
    yes('night reads GameHour 0x38 for what is on screen (#841)',
        /GlobalVariable\.from\(sp\.Game\.getFormEx\(0x38\)\)/.test(where) &&
        /hour < 6 \|\| hour >= 20/.test(where));
    yes('night does not use getCurrentGameTime any more (#841)',
        !/getCurrentGameTime\(\)/.test(where));
  }

  // ------------------------------------------------------ the fire table
  {
    let fires = null;
    try { fires = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'fires.json'), 'utf8')); }
    catch (e) { fires = null; }
    yes('the fire table has been built', !!fires && Array.isArray(fires.fires));
    if (fires) {
      const listed = /const FIRE_BASES = \[([\s\S]*?)\n  \];/.exec(FRONT);
      yes('the plugin carries a list of fire bases', !!listed);
      if (listed) {
        /*
          EACH ROW IS A FILE AND AN ID INSIDE IT, not a runtime id, and that is
          the change of 23 September. A mod's form id is its place in the load
          order and moves whenever anybody adds a mod, so the client resolves
          anything outside Skyrim.esm with Game.getFormFromFile. The table is
          the same pair, so they are compared as pairs.
        */
        const inPlugin = (listed[1].match(/\['([^']+)',\s*(0x[0-9a-f]+)(?:,\s*'craft'(?:,\s*\[[^\]]*\])?)?\]/g) || [])
          .map(function (t) {
            const m = /\['([^']+)',\s*(0x[0-9a-f]+)/.exec(t);
            return m[1].toLowerCase() + ':' + parseInt(m[2], 16);
          }).sort();
        const inTable = fires.fires.map(function (f) {
          return f.file.toLowerCase() + ':' + parseInt(f.local, 16);
        }).sort();
        /*
          THE ONE THING KEEPING A HAND EDIT HONEST. The list in the plugin is
          what the client actually scans with; fires.json is what the builder
          measured. If somebody adds an id to the plugin by hand, or rebuilds
          the table and forgets the plugin, this is where it shows up.
        */
        yes('and it is exactly what the builder measured (' + inTable.length + ')',
            inPlugin.length === inTable.length &&
            inPlugin.every(function (v, i) { return v === inTable[i]; }));
        /*
          AND EACH FORGE'S FIRE IS WHERE ITS MODEL DRAWS IT (#7483). A row's
          fourth element in the plugin is the fire a station's model draws,
          and fires.json's "fire" is what the builder measured; they agree
          row for row, and a row without one in the table has none here.
        */
        const fireIn = {};
        (listed[1].match(/\['[^']+',\s*0x[0-9a-f]+,\s*'craft',\s*\[[^\]]*\]\]/g) || []).forEach(function (t) {
          const m = /\['([^']+)',\s*(0x[0-9a-f]+),\s*'craft',\s*(\[[^\]]*\])/.exec(t);
          fireIn[m[1].toLowerCase() + ':' + parseInt(m[2], 16)] = JSON.stringify(JSON.parse(m[3]));
        });
        const fireTable = {};
        fires.fires.forEach(function (f) {
          if (f.fire) { fireTable[f.file.toLowerCase() + ':' + parseInt(f.local, 16)] = JSON.stringify(f.fire); }
        });
        const fireKeys = Object.keys(fireTable).sort();
        yes('and each forge whose model draws a fire carries it as the builder measured (' + fireKeys.length + ')',
            fireKeys.length > 0 &&
            JSON.stringify(Object.keys(fireIn).sort()) === JSON.stringify(fireKeys) &&
            fireKeys.every(function (k) { return fireIn[k] === fireTable[k]; }));
        /*
          AND THE MOD FIRES ARE IN IT, which is the whole reason this changed.
          Patrick walked into a fire on 23 September and the temperature did
          not move: this collection has Embers XD, a fire overhaul, and every
          fire the client knew about came out of Skyrim.esm.
        */
        const mods = fires.fires.filter(function (f) {
          return ['skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm',
                  'dragonborn.esm'].indexOf(f.file.toLowerCase()) === -1;
        });
        yes('fires a mod added are in it too (' + mods.length + ')', mods.length > 0);
        yes('and the client resolves those through the file rather than an id',
            /getFormFromFile/.test(FRONT));
        /*
          AND IT WALKS THE CELL RATHER THAN ASKING FOR THE CLOSEST REFERENCE.

          Game.findClosestReferenceOfType finds PERSISTENT references, and a
          fire placed in an inn is not one. It answered null for all 62 bases
          everywhere on 23 September: in the Bannered Mare fire pit, in its
          cooking fire, in the brazier outside it. Cell.getNumRefs sees
          temporary references too, which is the whole of the fix, so this
          holds the shape: no closest-reference call, a walk of the cell, and
          the four form types the table is built from.
        */
        /*
          The CALL, not the word: the note explaining why that call was wrong
          names it four times, and a check that cannot tell prose from code
          would have to be deleted the day somebody writes the reason down.
        */
        yes('the client walks the cell instead of asking for the closest reference',
            /getNumRefs\(/.test(FRONT) && /getNthRef\(/.test(FRONT) &&
            FRONT.indexOf('sp.Game.findClosestReferenceOfType(') === -1);
        yes('and it asks for the four form types the table is built from',
            /const CELL_TYPES = \[24, 34, 36, 42\];/.test(FRONT));
        yes('a fire somebody switched off is still skipped',
            /off = !!r\.isDisabled\(\)/.test(FRONT));
        yes('and a walk is kept for the cell rather than redone every probe',
            /if \(cellId !== fireCell\)/.test(FRONT) &&
            /if \(!fireHere && !fireWalk\)/.test(FRONT));
        // #2590: walked again when the cell says it has loaded, never on a clock.
        yes('the cell underfoot is walked again when it finishes loading, not on a timer',
            /sp\.on\('cellFullyLoaded', guard\('fire cell loaded', fireCellLoaded\)\)/.test(FRONT) &&
            !/const FIRE_EMPTY_RETRY =/.test(FRONT) && !/const FIRE_IDS_RETRY =/.test(FRONT));
        yes('using a forge furniture counts as standing in the heat',
            /getFurnitureReference/.test(FRONT) &&
            /function fireDistance/.test(FRONT));
      }
      // The unlit ones are the trap: a name match would have warmed people up
      // at a dead campfire.
      const out = fires.fires.filter(function (f) {
        // Embers names its unlit variants NoFire rather than Off, and one of
        // them was in the first table read off the whole order.
        return /((off|out)\d*$)|nofire|unlit/i.test(f.edid);
      });
      yes('no unlit fire made it into the table', out.length === 0);
      const craft = fires.fires.filter(function (f) { return f.kind === 'craft'; });
      yes('forges and smelters are in it, which Patrick asked for by name',
          craft.length >= 4 &&
          craft.some(function (f) { return /Forge/i.test(f.edid); }) &&
          craft.some(function (f) { return /Smelter/i.test(f.edid); }));
    }
  }

  // ---------------------------------------------------- the meter actually moves
  {
    const api = rig();
    api.seedAt = 1;
    api.view(1);                       // make a state
    api.dress(1, EVERYDAY);
    // A hearth at their feet, in a room (#4940, #7805: the fire and the room
    // are the server's own measures).
    api.fireAt([0, 0, 0], ROOM);
    api.place(1, 'indoors');
    const before = api.view(1).temp;
    api.minutes(3);
    const after = api.view(1).temp;
    /*
      THE HALF LIFE, AND IT HAS BEEN WRONG TWICE.

      First it read warmth: 60 "per real hour" and fed it to a power of a half,
      which worked out at about half a point a minute: an hour of standing in a
      fire to read as warm.

      Then it was three minutes for everything, which is what Patrick was
      standing in the Bannered Mare's fire pit measuring on 23 September when
      he said "Fire is still not changing temp but I do catch on fire now and
      take damage". The client was reporting the fire and the server was
      warming him: from 51 toward 84 it reached 52.2 in ten seconds and 54.6 in
      thirty, and nobody stands in a fire for three minutes to find out whether
      a number works.

      Warming is half a minute now and cooling is a minute and a half, because
      a fire warms you in seconds and a cold night takes you slowly. Half a
      minute in a fire whose target is 92 takes a fresh 50 to about 71.
    */
    yes('standing in a fire actually warms you up', after > before + 10);
    const quick = rig();
    quick.view(4);
    quick.dress(4, EVERYDAY);
    quick.fireAt([0, 0, 0], ROOM);
    quick.place(4, 'indoors');
    const fireTo = quick.view(4).tempTarget;
    quick.minutes(0.5);
    yes('and half a minute in it is halfway there, because heat is fast',
        fireTo >= 92 && Math.abs(quick.view(4).temp - (50 + (fireTo - 50) / 2)) < 4);
    quick.minutes(0.5);
    yes('and a minute in is most of the way',
        quick.view(4).temp > 50 + (fireTo - 50) * 0.7);

    api.place(1, 'snow');
    api.minutes(9);
    yes('and walking into a blizzard takes it back down', api.view(1).temp < 30);
  }

  // ---------------------------------------------------------- outdoors is cool
  {
    const api = rig();
    api.view(2);
    api.dress(2, EVERYDAY);
    api.place(2, 'outdoors');
    api.minutes(30);
    const out = api.view(2).temp;
    const api2 = rig();
    api2.view(3);
    api2.dress(3, EVERYDAY);
    api2.place(3, 'indoors');
    api2.minutes(30);
    yes('being outside is cooler than being under a roof', out < api2.view(3).temp);
    yes('but standing in a field is not an emergency', out >= 35);
  }

  // ------------------------------------- the two minutes that read as broken
  /*
    PATRICK'S OWN SESSION, 23 September, written down because the numbers he
    read were right and looked wrong.

    He stood in the creation hall, saw 51, walked outside, saw it move
    between 53 and 54, and said: "I went outside and it's going between 53
    and 54 which is backwards inside is supposed to be warmer".

    Both readings are the meter working. Indoors the target is 58 and the
    meter moves half the remaining distance every three minutes, so a minute
    indoors from a fresh 50 is about 51. Outdoors on a clear day the target
    is in the forties, and a meter that had climbed into the fifties comes
    DOWN through 54 and 53 on its way there. The direction of travel is the
    opposite of what the number looks like.

    That is why /needs now says where it is heading. These checks hold the
    shape so nobody re-diagnoses slow as broken, and so nobody 'fixes' it by
    making the meter snap.
  */
  {
    const api = rig();
    api.view(7);
    api.dress(7, EVERYDAY);
    api.place(7, 'indoors');
    api.minutes(1);
    const oneMinuteIn = api.view(7).temp;
    /*
      THIS CHECK USED TO HOLD THE SYMPTOM DOWN. It read "a minute indoors from
      fresh is barely off 50, which is what he saw", and it was right about
      what he saw: 51. That was the meter being too slow to read rather than
      the meter being wrong, and the answer was to make warming fast rather
      than to keep explaining the 51. A minute indoors now gets most of the way
      to 58, which is a number somebody can watch move.
    */
    yes('a minute indoors from fresh is most of the way to warm',
        oneMinuteIn > 55 && oneMinuteIn <= 58);
    api.minutes(29);
    const settledIn = api.view(7).temp;
    yes('and half an hour indoors is genuinely warm', settledIn > 55);

    // Now walk outside, warm, on a clear day with no roof.
    api.place(7, 'outdoors');
    api.minutes(1);
    const first = api.view(7).temp;
    api.minutes(1);
    const second = api.view(7).temp;
    yes('stepping outside warm, the number falls rather than rises',
        first < settledIn && second < first);
    yes('and it is in the fifties on the way down, which is what looked backwards',
        first < 58 && first > 50);

    // The report that settles it in one command.
    const v = api.view(7);
    yes('the view says where the warmth is heading', typeof v.tempTarget === 'number');
    yes('and the target outdoors is below the target indoors', v.tempTarget < 50);
    yes('it says which place the server believes', v.place === 'outdoors');
    yes('it says whether there is a roof', v.roof === false);
    yes('it says whether it can see a fire', v.fireAway === -1 && v.fireWorth === 0);
    yes('and what the weather and the height are worth', typeof v.exposure === 'number');
    yes('and what your clothes are worth, against everyday clothes', typeof v.clothes === 'number' && v.everyday > 0);
  }

  // ------------------------------------------------ naked is colder, wherever
  /*
    "still spawned in with no clothes on", and then clothes on and off making
    no difference he could see: 23 September, and again on main on 17
    November (#6479). This block used to hold that as the design ("on a mild
    day clothes cannot be worth much"): the clothes only pulled the target
    toward comfortable, a mild day is near comfortable, so the starting
    clothes were worth 0.7 of a degree indoors and 1 outdoors. His words were
    "no clothes should equal colder", and on 7 December "2 clothes items
    should be warmer than 1" and "Different clothes/armor should be warmer or
    colder". Now every piece is worth degrees on its own, by what it covers
    and what it is made of, against everyday clothes, and these hold it.
  */
  {
    function targetIn(place, wear, roof, skyKey) {
      const api = rig();
      api.view(8);
      if (wear) { api.dress(8, wear); }
      // A forge is a fire at their feet, in a room (#4940, #7805).
      if (place === 'forge') { api.fireAt([0, 0, 0], ROOM); place = 'indoors'; }
      api.place(8, place, skyKey ? api.idOf(skyKey).toString(16) : '-', '0', roof ? '1' : '0', '0');
      return api.view(8);
    }
    // A clear sky with no more than the middle of this load order's wind,
    // the way Audit-Temperature.js picks one.
    let clear = '';
    for (const key in WEATHER.items) {
      const r = WEATHER.items[key];
      if ((r.k & 1) && r.w <= WEATHER.mid) { clear = key; break; }
    }
    yes('the weather table has a clear sky', !!clear);
    const roomBare = targetIn('indoors', null, true), roomDressed = targetIn('indoors', EVERYDAY, true);
    const chill = roomDressed.everyday;
    yes('everyday clothes are worth a real number of degrees (' + chill + ')', chill >= 8);
    yes('indoors, bare skin is colder than everyday clothes by what they are worth',
        roomDressed.tempTarget - roomBare.tempTarget === chill);
    yes('and the Body page says what each is worth',
        roomBare.clothes === 0 && roomDressed.clothes === chill &&
        roomDressed.worn.length === 2 && roomDressed.worn.every(function (w) { return w.known && w.worth > 0; }));
    yes('and in everyday clothes the room is the room', roomDressed.tempTarget === NEEDS.place.indoors);
    const fieldBare = targetIn('outdoors', null, false, clear), fieldDressed = targetIn('outdoors', EVERYDAY, false, clear);
    yes('outdoors on a clear day, bare skin is chilly and everyday clothes are fine (' + fieldBare.tempTarget + ', ' + fieldDressed.tempTarget + ')',
        fieldBare.tempTarget < 42 && fieldDressed.tempTarget >= 42);
    yes('so on a mild day clothes are worth a number anybody can read',
        fieldDressed.tempTarget - fieldBare.tempTarget >= chill - 1);
    const bootsOnly = targetIn('indoors', [EVERYDAY[1]], true), shirtOnly = targetIn('indoors', [EVERYDAY[0]], true);
    yes('two pieces are warmer than one, on a mild day too (' + bootsOnly.tempTarget + ', ' +
        shirtOnly.tempTarget + ', ' + roomDressed.tempTarget + ')',
        bootsOnly.tempTarget > roomBare.tempTarget && shirtOnly.tempTarget > bootsOnly.tempTarget &&
        roomDressed.tempTarget > shirtOnly.tempTarget);
    // A third piece, on another part: a hood or a helmet.
    const hood = oneOf('cloth', 'head,hair,circlet,ears') || oneOf('cloth', 'hair,circlet');
    yes('the table has a cloth piece for the head', !!hood);
    if (hood) {
      const three = targetIn('outdoors', EVERYDAY.concat([hood]));
      yes('and a third piece on another part is warmer again (' + three.tempTarget + ')',
          three.clothes > fieldDressed.clothes);
    }
    // The same parts in other things, out under the sky where the cold is.
    // Patrick, 7 December: "While steel is technically cold we have to take
    // in account the weight of the armor and clothes as well since you would
    // be warmer in heavier stuff right?" So a steel cuirass, 35 of weight on
    // the body, is warmer than a shirt, and fur is warmer again; a metal
    // body piece that weighs nothing is still colder than a shirt.
    // Hide armour (13911) and the steel cuirass (13952), Skyrim.esm.
    const furBody = row('13911:Skyrim.esm'), steelBody = row('13952:Skyrim.esm');
    const bareMetal = lightestOf('heavy', 'body');
    yes('the table has hide, a steel cuirass and the lightest metal body piece',
        !!furBody && !!steelBody && !!bareMetal);
    if (furBody && steelBody && bareMetal) {
      const inFur = targetIn('outdoors', [furBody, EVERYDAY[1]]);
      const inSteel = targetIn('outdoors', [steelBody, EVERYDAY[1]]);
      const inBareMetal = targetIn('outdoors', [bareMetal, EVERYDAY[1]]);
      yes('fur on the body is warmer than a steel cuirass, and the cuirass than a shirt, for its weight (' +
          inFur.clothes + ', ' + inSteel.clothes + ', ' + fieldDressed.clothes + ')',
          inFur.clothes > inSteel.clothes && inSteel.clothes > fieldDressed.clothes);
      yes('and metal that weighs nothing is colder than a shirt (' + inBareMetal.clothes + ')',
          inBareMetal.clothes < fieldDressed.clothes);
      const steelRow = WARMTH.items[steelBody];
      yes('a piece is worth its material and its weight for what it covers',
          Math.abs(inSteel.worn[0].worth - Math.round(0.26 * (NEEDS.wear.material.heavy + NEEDS.wear.weight.adds *
            Math.min(1, (steelRow.w / 0.26 - NEEDS.wear.weight.from) / (NEEDS.wear.weight.full - NEEDS.wear.weight.from))) *
            NEEDS.wear.degrees)) <= 0);
      const furRoom = targetIn('indoors', [furBody, EVERYDAY[1]], true);
      yes('fur in a room is warm, not an oven (' + furRoom.tempTarget + ')',
          furRoom.tempTarget > roomDressed.tempTarget && furRoom.tempTarget <= 70);
    }
    const forgeBare = targetIn('forge', null), forgeDressed = targetIn('forge', EVERYDAY);
    yes('at a forge bare skin is still the cooler of the two',
        forgeBare.tempTarget < forgeDressed.tempTarget);

    const cold = rig();
    cold.view(9);
    cold.place(9, 'snow');
    cold.minutes(30);
    yes('bare skin in the snow is dangerous', cold.view(9).temp < 25);

    /*
      SETTLED FIRST. Fresh at 50, bare, indoors: cooling toward the bare
      target. A minute later the clothes go on, which the engine stores before
      the gamemode hears it, and dressed() banks that minute bare. The next
      minute warms toward the dressed target.
    */
    const change = rig();
    change.view(10);
    change.place(10, 'indoors', '-', '0', '1', '0');
    const bareTo = change.view(10).tempTarget;
    change.minutes(1);
    change.dress(10, EVERYDAY);
    change.dressed(10);
    const banked = change.read(10).temp;
    yes('putting clothes on banks the minute before in bare skin',
        Math.abs(banked - (bareTo + (50 - bareTo) * Math.pow(0.5, 60 / 90))) < 0.05);
    const dressedTo = change.view(10).tempTarget;
    change.minutes(1);
    const after = change.settle(10).temp;
    yes('and the minute after in the clothes',
        dressedTo > bareTo && Math.abs(after - (dressedTo + (banked - dressedTo) * Math.pow(0.5, 60 / 30))) < 0.5);
  }

  // ------------------------------------------------------------- the clothes
  {
    const fur = oneOf('fur', 'body');
    // The lightest metal on the body: what metal is worth with no weight
    // to it (NEEDS.wear.weight).
    const heavy = lightestOf('heavy', 'body');
    const cloth = oneOf('cloth', 'body');
    yes('the table has a fur, a metal and a cloth body piece to test with',
        !!fur && !!heavy && !!cloth);

    function coldAfter(descs, wearIt) {
      const api = rig();
      api.view(9);
      if (descs) { (wearIt ? api.dress : api.carry)(9, descs); }
      api.place(9, 'snow');
      api.minutes(60);
      /*
        THE RAW NUMBER, NOT THE ROUNDED ONE. view() rounds for the screen, and
        a shirt and a steel cuirass over the same skin differ by less than half
        a point, so comparing what the HUD would print reported them as
        identical and "metal is worse than cloth" failed on the rounding rather
        than on the arithmetic.
      */
      return api.settle(9).temp;
    }

    if (fur && heavy && cloth) {
      const bare = coldAfter(null, true);
      const inFur = coldAfter([fur], true);
      const inSteel = coldAfter([heavy], true);
      const inCloth = coldAfter([cloth], true);

      yes('bare skin in a blizzard is the coldest there is', bare < inCloth);
      yes('fur is the warmest thing in the game', inFur > inCloth && inFur > inSteel);
      yes('and metal with no weight to it is the worst of the things that are not nothing',
          inSteel < inCloth);
      // Patrick's own words: "if you are weaing them".
      const carried = coldAfter([fur], false);
      yes('a coat in your pack keeps nobody warm', Math.abs(carried - bare) < 0.01);
      // Nothing makes a blizzard comfortable.
      yes('and no outfit turns a blizzard into a spring day', inFur < 45);

      /*
        AND THE REPORT NAMES WHAT IT COUNTED.

        Patrick, 23 September: "temperature was not right it said the same
        with clothes, without clothes, and with a mix". Four different faults
        produce that sentence and nothing on screen told them apart. This is
        the half that separates the server not knowing about the clothes from
        the clothes being worth little on the day.
      */
      {
        const api = rig();
        api.view(11);
        api.dress(11, [fur]);
        const v = api.view(11);
        yes('the report lists what is worn', Array.isArray(v.worn) && v.worn.length === 1);
        /*
          The descriptor, not a bare id. The installed table has no editor
          ids in it, so this is what a worn thing is called, and it is the
          more useful of the two here: it names the plugin the piece came
          from, which is the question being asked when clothes are not
          counting.
        */
        yes('and names it rather than printing a bare id',
            !!v.worn[0].name && v.worn[0].name.indexOf(':') > 0);
        yes('and says what it is worth', v.worn[0].known === true && v.worn[0].worth > 0);
        yes('and the clothes are worth what the pieces are', v.clothes === v.worn[0].worth);

        const bare2 = rig();
        bare2.view(12);
        const vb = bare2.view(12);
        yes('somebody the server sees nothing on lists nothing',
            Array.isArray(vb.worn) && vb.worn.length === 0 && vb.clothes === 0);
        // Pack says fur is worn; equipment is empty: warmth must be bare (#608).
        {
          const apiD = rig();
          apiD.view(920);
          apiD.dressDisagree(920, [fur], []);
          const vd = apiD.view(920);
          yes('equipment empty wins over inventory worn flags',
              vd.clothes === 0 && Array.isArray(vd.worn) && vd.worn.length === 0);
          // Pack flags clear; equipment has fur: warmth must count the coat.
          apiD.view(921);
          apiD.dressDisagree(921, [], [fur]);
          const ve = apiD.view(921);
          yes('equipment worn counts even when inventory flags are clear',
              ve.clothes > 0 && ve.worn.length === 1);
        }

        // A worn thing the table has never heard of is said out loud rather
        // than counted as zero and forgotten, because that is the shape of a
        // mod piece nobody classified.
        const odd = rig();
        odd.view(13);
        odd.wearRaw(13, 0x7ffffff);
        const vo = odd.view(13);
        yes('an unknown worn thing is named as unknown rather than ignored',
            vo.worn.length === 1 && vo.worn[0].known === false);
      }
    }

    /*
      EVERY PIECE ON ITS OWN, WHICH IS WHAT PATRICK ASKED FOR.

      23 September: "different types of clothes and wether one is on and others
      are like a hat, helmet, scarf, cape, shirt, pants, boots, gloves, etc are
      all counted individually and not grouped".

      The table names the part each record covers and NEEDS.wear.perPart prices
      it. A part with no price is a silent zero: a cloak worth nothing looks
      exactly like a cloak nobody is wearing, which is the bug this catches.
    */
    {
      const seen = {};
      for (const d in WARMTH.items) {
        if (!Object.prototype.hasOwnProperty.call(WARMTH.items, d)) { continue; }
        WARMTH.items[d].c.split(',').forEach(function (p) { seen[p] = true; });
      }
      const parts = Object.keys(seen).sort();
      const unpriced = parts.filter(function (p) {
        return typeof NEEDS.wear.perPart[p] !== 'number';
      });
      yes('every part the table produces has a price' +
          (unpriced.length ? ' (missing ' + unpriced.join(', ') + ')' : ''),
          unpriced.length === 0);
      yes('and the pieces Patrick named are in there separately (' + parts.length + ' parts)',
          seen.head && seen.body && seen.feet && seen.hands && seen.neck && seen.back);

      // Two pieces on different skin are worth more than either alone.
      const boots = oneOf('fur', 'feet');
      const shirt = oneOf('fur', 'body');
      yes('the table has a fur body piece and fur boots', !!boots && !!shirt);
      if (boots && shirt) {
        function cold(descs) {
          const api = rig();
          api.view(11);
          api.dress(11, descs);
          api.place(11, 'snow');
          api.minutes(60);
          return api.settle(11).temp;
        }
        const both = cold([shirt, boots]);
        yes('boots and a shirt beat a shirt on its own',
            both > cold([shirt]));
        yes('and barefoot costs exactly the boots', both > cold([shirt]) &&
            cold([boots]) > cold([]));
      }
    }

    /*
      AND IT COUNTS IN THE WATER. Patrick: "Make sure clothing affects temp
      while swimming or wading too like barefoot but still has clothes on or
      heavy armor etc".
    */
    if (fur) {
      function swimming(descs, place) {
        const api = rig();
        api.view(12);
        if (descs) { api.dress(12, descs); }
        api.place(12, place, '-', '0', '1', '0');
        api.minutes(60);
        return api.settle(12).temp;
      }
      yes('clothes still count when you are swimming',
          swimming([fur], 'water') > swimming(null, 'water'));
      yes('and when you are wading',
          swimming([fur], 'shallow') > swimming(null, 'shallow'));
    }

    // AND IT CUTS BOTH WAYS. This is the half that makes it a choice.
    if (fur) {
      function hotAfter(descs) {
        const api = rig();
        api.view(8);
        if (descs) { api.dress(8, descs); }
        api.fireAt([0, 0, 0], ROOM);
        api.place(8, 'indoors');
        api.minutes(60);
        return api.settle(8).temp;
      }
      yes('and the same coat at a forge makes it worse, not better',
          hotAfter([fur]) > hotAfter(null));
    }
  }

  // --------------------------------------------- wind, night and altitude
  {
    let sky = null;
    try { sky = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'weather.json'), 'utf8')); }
    catch (e) { sky = null; }
    yes('the weather table has been built', !!sky && !!sky.items);
    yes('and is installed in the gamemode', !!skyLine);
    const W = skyLine ? WEATHER : null;

    if (W) {
      /*
        THE MIDDLE IS NOT ZERO, which is the whole reason it is in the table.

        Cathedral Weathers overrides SkyrimClear's wind from 25 to 150 and
        SkyrimStormSnow's from 178 to 150. Scaled against the maximum, a clear
        afternoon would have read as most of a gale. Scaled against the median
        of the load order it reads as nothing, which is what it is.
      */
      yes('the wind is measured against this load order, not against 255',
          W.mid > 0 && W.most > W.mid);

      /*
        TWO WEATHERS OF THE SAME KIND, one calm and one blowing.

        The first version took any weather at or under the median and any at
        the maximum, and the pair it happened to pick were a snowy calm and a
        pleasant gale: the classification term swamped the wind term and the
        check reported the gale as WARMER. Comparing two things that differ in
        two ways measures neither. Same classification, different wind.
      */
      const descs = Object.keys(W.items);
      let calm = null, gale = null;
      for (const kind of [1, 2, 4, 8]) {
        const same = descs.filter(function (d) { return (W.items[d].k & 15) === kind; });
        const low = same.filter(function (d) { return W.items[d].w <= W.mid; })[0];
        const high = same.slice().sort(function (a, b) { return W.items[b].w - W.items[a].w; })[0];
        if (low && high && W.items[high].w > W.items[low].w) { calm = low; gale = high; break; }
      }
      yes('the table has a calm and a windy weather of the same kind to compare',
          !!calm && !!gale);

      function tempIn(opts) {
        const api = rig({ night: !!opts.night });
        // The night is the server's clock (#8318), the height is where the
        // server has them, and a fire is one at their feet, in the room or
        // the open air (#4940, #7805), laid before the first look, which
        // reads the cell's fires once.
        api.putAt(20, [0, 0, opts.high || 0]);
        if (opts.fire) { api.fireAt([0, 0, opts.high || 0], opts.place === 'indoors' ? ROOM : OPEN_AIR); }
        api.view(20);
        const id = opts.sky ? api.idOf(opts.sky).toString(16) : '-';
        api.place(20, opts.place || 'outdoors', id,
                  opts.night ? '1' : '0', opts.roof ? '1' : '0',
                  String(opts.high || 0));
        api.minutes(60);
        return api.view(20).temp;
      }

      if (calm && gale) {
        yes('a gale is colder than a calm day in the same place',
            tempIn({ sky: gale }) < tempIn({ sky: calm }));
        /*
          AND A ROOF STOPS ALL OF IT. This is the check that says the whole
          exposure term is gated where it says it is: same gale, same night,
          same mountain, one of them indoors.
        */
        const outside = tempIn({ sky: gale, night: true, high: 20000 });
        const inside = tempIn({ sky: gale, night: true, high: 20000, roof: true,
                                place: 'indoors' });
        yes('and none of it reaches somebody under a roof', inside > outside + 10);
      }

      /*
        THE SKY IS KEPT BY PLUGIN (#9874), so a record kept under one load
        order reads as the same weather under another, where every id is a
        different number. An older record's bare number is no weather at all.
      */
      if (gale) {
        const before = rig();
        before.view(22);
        before.place(22, 'outdoors', before.idOf(gale).toString(16), '1', '0', '0');
        let kept = null;
        before.change(22, function (n) { kept = JSON.parse(JSON.stringify(n)); });
        yes('the record keeps the weather by its plugin, not this load order\'s number', kept.sky === gale);
        const after = function (sky) {
          const api = rig();
          for (let i = 0; i < 300; i++) { api.idOf('moved' + i + ':Y.esm'); }
          api.view(22);
          api.change(22, function (n) { Object.assign(n, JSON.parse(JSON.stringify(kept)), { sky: sky }); });
          return { id: api.idOf(gale), target: api.view(22).tempTarget };
        };
        const same = after(kept.sky), none = after(''), bare = after(before.idOf(gale).toString(16));
        yes('and under a load order that moved it, it is the same weather',
            same.id !== before.idOf(gale) && same.target === before.view(22).tempTarget && same.target < none.target);
        yes('while a bare number an older record kept is read as no weather', bare.target === none.target);
      }

      yes('night is colder than day', tempIn({ night: true }) < tempIn({ night: false }));
      yes('a mountain top is colder than the tundra',
          tempIn({ high: 25000 }) < tempIn({ high: 0 }));
      yes('and a hill is not', Math.abs(tempIn({ high: 3000 }) - tempIn({ high: 0 })) < 0.01);

      // A campfire in a blizzard is still a campfire, but it is not an inn.
      if (gale) {
        const fireOut = tempIn({ fire: true, sky: gale, night: true });
        const fireIn = tempIn({ fire: true, place: 'indoors', roof: true });
        const noFire = tempIn({ sky: gale, night: true });
        yes('a fire in the open beats nothing but loses to a fire indoors (' + noFire + ', ' + fireOut + ', ' + fireIn + ')',
            fireOut > noFire + 30 && fireOut < fireIn);
      }

      // A client that knows none of this still works.
      {
        const api = rig();
        api.view(21);
        api.place(21, 'snow');
        api.minutes(60);
        yes('a client that sends the word alone still gets a temperature',
            api.view(21).temp < 30);
      }

      /*
        A BLIZZARD OR A HEAVY STORM SLOWS TRAVEL BY 15 PER CENT (#3176).

        Patrick's page answer of 22 Oct, B. The record has no storm flag and
        the two numbers in the table cannot tell one (Cathedral's storm rain
        and overcast rain both blow at 85 and both are rainy), so the builder
        marks a rainy or snowy weather whose name says Storm, and these are the
        records that prove which way that sorts.
      */
      if (sky && sky.items) {
        const byName = {};
        for (const d of Object.keys(sky.items)) { byName[sky.items[d].e] = d; }
        const marked = function (e) { return !!(byName[e] && W.items[byName[e]] && W.items[byName[e]].s); };
        yes('Bethesda\'s blizzard and storm rain are storms in the installed table',
            marked('SkyrimStormSnow') && marked('SkyrimStormRain'));
        yes('and so are the storms the season roll picks, Cathedral\'s',
            marked('xStormSnow') && marked('xStormRain') && marked('SkyrimStormSnow_WildernessOnly'));
        yes('but overcast rain and overcast snow are not',
            byName.SkyrimOvercastRain && byName.xOvercastRain && byName.SkyrimOvercastSnow &&
            !marked('SkyrimOvercastRain') && !marked('xOvercastRain') && !marked('SkyrimOvercastSnow'));
        const odd = Object.keys(W.items).filter(function (d) {
          return W.items[d].s && !(W.items[d].k & 12);
        });
        yes('every storm is rainy or snowy' + (odd.length ? ' (not ' + odd.join(', ') + ')' : ''),
            odd.length === 0);
        const drift = Object.keys(sky.items).filter(function (d) {
          return !!sky.items[d].s !== !!(W.items[d] && W.items[d].s);
        });
        yes('and the gamemode marks the same storms weather.json does' +
            (drift.length ? ' (not ' + drift.join(', ') + ')' : ''), drift.length === 0);

        function speedIn(opts) {
          const api = rig();
          api.view(22);
          const id = opts.sky ? api.idOf(opts.sky).toString(16) : '-';
          api.place(22, opts.place || 'outdoors', id, '0', opts.roof ? '1' : '0', '0');
          if (opts.wear) { api.dress(22, opts.wear); }
          api.minutes(1);
          const n = api.settle(22);
          return { speed: Number(api.effects(22, n).speedMult) || 0, view: api.view(22) };
        }
        const stormRain = byName.xStormRain, calmRain = byName.xOvercastRain;
        const blizzard = byName.xStormSnow, calmSnow = byName.xOvercastSnow;
        // The four checks below compare these four weathers. One gone from
        // the table fails here, by name, rather than taking the four with it
        // unseen (#4931).
        const missing = ['xStormRain', 'xOvercastRain', 'xStormSnow', 'xOvercastSnow'].filter(function (e) { return !byName[e]; });
        yes('the weathers the storm speed checks compare are all in the table' +
            (missing.length ? ' (not ' + missing.join(', ') + ', so those checks did not run)' : ''), missing.length === 0);
        if (!missing.length) {
          yes('a heavy storm is 15 slower than rain in the same place',
              speedIn({ place: 'rain', sky: stormRain }).speed - speedIn({ place: 'rain', sky: calmRain }).speed === -15);
          yes('and a blizzard is 15 slower than falling snow',
              speedIn({ place: 'snow', sky: blizzard }).speed - speedIn({ place: 'snow', sky: calmSnow }).speed === -15);
          yes('but none of it reaches somebody under a roof',
              speedIn({ place: 'indoors', sky: blizzard, roof: true }).speed ===
              speedIn({ place: 'indoors', sky: calmSnow, roof: true }).speed);
          yes('the Body page is told the storm slows them by 15',
              speedIn({ place: 'snow', sky: blizzard }).view.storm === 15 &&
              speedIn({ place: 'snow', sky: calmSnow }).view.storm === 0 &&
              speedIn({ place: 'indoors', sky: blizzard, roof: true }).view.storm === 0);

          // #8843. Read the saved owner property a rider gets, independently
          // of the panel and of the speed changes on the rider's own body.
          const opts = {}, rider = rig(opts), id = 23, other = 24;
          const ride = (place, sky) => rider.place(id, place, rider.idOf(sky).toString(16));
          const penalty = () => rider.saved(id).mountStorm;
          const policy = rider.G.needsPolicy;
          yes('the horse reads weather through the private needs property',
              policy && policy.isVisibleByOwner === true && policy.isVisibleByNeighbors === false &&
              policy.updateNeighbor === '');
          rider.tentAt([1000, 1000, 0], [0, 0, 0], 1, [-133, -131, -20, 136, 137, 161]);
          rider.settle(id);
          yes('a fresh rider has no storm penalty', penalty() === 0);
          ride('snow', blizzard);
          yes('a rider in a blizzard gets the 15 percent horse penalty', penalty() === 15);
          rider.change(id, n => { delete n.mountStorm; });
          const beforeRepair = rider.writes(id);
          rider.settle(id);
          yes('a previous save gets its horse penalty even at the same time',
              penalty() === 15 && rider.writes(id) === beforeRepair + 1);
          const repaired = rider.writes(id);
          rider.settle(id);
          yes('an unchanged record at the same clock is not written again', rider.writes(id) === repaired);
          rider.change(id, n => { n.temp = 0; });
          rider.minutes(1);
          rider.settle(id);
          yes('a cold rider still passes only the storm to the horse', penalty() === 15);
          ride('snow', calmSnow);
          yes('ordinary snow lifts the horse penalty', penalty() === 0);
          ride('rain', stormRain);
          yes('heavy rain slows a horse too', penalty() === 15);
          ride('indoors', stormRain);
          yes('a roof keeps the storm off the horse', penalty() === 0);
          rider.putAt(id, [1000, 1000, 10]);
          ride('rain', stormRain);
          yes('a tent keeps the storm off the horse', rider.saved(id).tent && penalty() === 0);
          rider.putAt(id, [1000, 1300, 10]);
          rider.fireTick();
          yes('leaving the tent brings the horse penalty back', !rider.saved(id).tent && penalty() === 15);
          opts.exempt = id;
          rider.settle(id);
          yes('a rider exempt from needs also keeps full speed', penalty() === 0);
          rider.place(other, 'rain', rider.idOf(stormRain).toString(16));
          yes('the same storm still slows another rider', rider.saved(other).mountStorm === 15 && penalty() === 0);
          delete opts.exempt;
          rider.settle(id);
          yes('ending the exemption restores the storm penalty', penalty() === 15);
          rider.G.__thornswoodChargen = { inCreation: actor => actor === id };
          rider.settle(id);
          rider.settle(other);
          yes('creation clears only that rider’s horse penalty', penalty() === 0 && rider.saved(other).mountStorm === 15);
          delete rider.G.__thornswoodChargen;
          rider.settle(id);
          yes('leaving creation restores the outdoor storm penalty', penalty() === 15);
          rider.NEEDS.weather.storm = 12;
          rider.settle(id);
          yes('a change to the server storm setting reaches a mounted rider', penalty() === 12);
          rider.G.__thornswoodSeason = { skyAdjust: () => ({ sky: calmRain, place: 'rain' }) };
          rider.tick();
          yes('a server weather change clears both horse penalties', penalty() === 0 && rider.saved(other).mountStorm === 0);
        }
      }
    }
  }

  // ---------------------------------------------------------- water types
  {
    let wet = null;
    try { wet = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'waters.json'), 'utf8')); }
    catch (e) { wet = null; }
    yes('the water table has been built', !!wet && !!wet.waters);
    yes('and is installed in the gamemode', !!wetLine);

    if (wet) {
      yes('it found the classes Patrick named, including ice and shallow water',
          wet.byClass.ice > 0 && wet.byClass.puddle > 0 &&
          wet.byClass.lava > 0 && wet.byClass.marsh > 0);
      /*
        THE UNLIT FIRE OF THIS TABLE: a class that matched nothing would mean
        the rule is wrong rather than that Skyrim has no such water, and a
        class the gamemode has no number for is a silent zero.
      */
      const priced = Object.keys(NEEDS.water);
      const classes = Object.keys(wet.byClass);
      const unpriced = classes.filter(function (c) { return priced.indexOf(c) === -1; });
      yes('and the gamemode has a number for every class it produced' +
          (unpriced.length ? ' (missing ' + unpriced.join(', ') + ')' : ''),
          unpriced.length === 0);
    }

    // Two people in the same weather, one in a river and one in Frostreach.
    {
      const icy = Object.keys(WATERS.items).filter(function (d) { return WATERS.items[d] === 'ice'; })[0];
      const warm = Object.keys(WATERS.items).filter(function (d) { return WATERS.items[d] === 'still'; })[0];
      yes('the installed table has an icy place and a warm one', !!icy && !!warm);
      function swimIn(desc, place) {
        const api = rig();
        api.view(30);
        api.dress(30, EVERYDAY);
        if (desc) { api.cellOf(30, desc); }
        api.place(30, place || 'water', '-', '0', '1', '0');
        api.minutes(60);
        return api.view(30).temp;
      }
      if (icy && warm) {
        yes('swimming in ice is colder than swimming in a warm indoor pool',
            swimIn(icy) < swimIn(warm));
        yes('and an unlisted lake is somewhere in between',
            swimIn('nowhere:X.esm') < swimIn(warm) && swimIn('nowhere:X.esm') > swimIn(icy));
      }
      // Wading is not swimming. Patrick asked for shallow by name.
      yes('wading is warmer than swimming',
          swimIn('nowhere:X.esm', 'shallow') > swimIn('nowhere:X.esm', 'water'));
      yes('the client has a word for wading',
          /wading = /.test(FRONT) && /if \(p\.wading\) \{ return 'shallow'; \}/.test(FRONT));
      // #2302: no guessed slack under the feet; placed water is read instead.
      yes('and the cell plane counts only above the feet (#2302)',
          !/FEET_SLACK/.test(FRONT) && /deep > 0 && deep < WADE_DEEP/.test(FRONT));
      yes('and the heartbeat names when placed water decided wading',
          /wading in placed water/.test(FRONT));
      // And the water class only ever applies to somebody in the water.
      {
        const icy2 = Object.keys(WATERS.items).filter(function (d) { return WATERS.items[d] === 'ice'; })[0];
        const api = rig();
        api.view(31);
        if (icy2) { api.cellOf(31, icy2); }
        api.place(31, 'indoors', '-', '0', '1', '0');
        api.minutes(60);
        yes('but standing beside icy water is not standing in it',
            api.view(31).temp === Math.round(NEEDS.place.indoors - api.view(31).everyday));
      }
    }
  }

  // --------------------------------------------- fire spreading to people
  {
    yes('the client tells the server it is on fire',
        /tellServer\('\/burn 1'\)/.test(FRONT) && /tellServer\('\/burn 0'\)/.test(FRONT));
    yes('and the server answers that command', /word === '\/burn'/.test(src));
    yes('and there is a property to tell somebody else they caught it',
        /thornswoodBurn/.test(src) && /function burnScript/.test(src));
    yes('which the plugin picks up', /thornswoodCatchFire/.test(FRONT) &&
        /thornswoodCatchFire/.test(src));

    const api = rig();
    api.view(40); api.view(41); api.view(42);
    api.putAt(40, [0, 0, 0]);
    api.putAt(41, [100, 0, 0]);                 // next to them
    api.putAt(42, [5000, 0, 0]);                // across the field
    api.setBurning(40, true);
    api.burnTick();
    yes('somebody standing next to a burning person catches fire',
        api.caught(41).length === 1);
    yes('and somebody across the field does not', api.caught(42).length === 0);

    // A different cell is a different room, whatever the coordinates say.
    {
      const b = rig();
      b.view(50); b.view(51);
      b.putAt(50, [0, 0, 0]);
      b.putAt(51, [100, 0, 0]);
      b.cellOf(51, 'somewhere-else:X.esm');
      b.setBurning(50, true);
      b.burnTick();
      yes('but not through a wall into another cell', b.caught(51).length === 0);
    }

    // A client that stops reporting stops being a fire.
    {
      const c = rig();
      c.view(60); c.view(61);
      c.putAt(60, [0, 0, 0]);
      c.putAt(61, [100, 0, 0]);
      c.setBurning(60, true);
      c.minutes(1);
      c.burnTick();
      yes('a client that stops saying it is alight stops setting people alight',
          c.caught(61).length === 0);
    }
  }

  // ------------------------------------------------------- catching on fire
  {
    yes('standing IN a fire burns you', /damageActorValue\('Health'/.test(FRONT));
    yes('and you are visibly on fire while it happens',
        /EffectShader\.from/.test(FRONT) && /shader\.play\(/.test(FRONT));
  /*
    AND THEY STAY ON. Patrick, 23 September: "when I am on fire the fire on me
    goes away after awhile even if I am still in the fire but OI still
    correctly keep taking damage its just visibly wrong though". An effect
    shader runs for as long as the shader says, which is a few seconds,
    because it was written for a spell landing rather than for standing in a
    fire pit. It is played again on a clock now.
  */
  yes('the flames are put back on for as long as it burns',
      /BURN_FX_EVERY/.test(FRONT) &&
      /if \(!burnTold \|\| \(now - burnFxAt\) >= BURN_FX_EVERY\)/.test(FRONT));
  yes('and the clock resets when the fire goes out, so the next one lights at once',
      /burnFxAt = 0;/.test(FRONT));
    yes('it stops when you step out', /shader\.stop\(/.test(FRONT));
    const inside = /const FIRE_INSIDE = (\d+)/.exec(FRONT);
    const reach = /const FIRE_REACH = (\d+)/.exec(FRONT);
    yes('being near a fire is not the same as being in one',
        !!inside && !!reach && Number(inside[1]) < Number(reach[1]));
  }
}

/*
  THE SIX THAT MAKE IT REAL (#6479). Patrick, 7 December, "ues add all 6":
  wet clothes keep less heat and dry by a fire, nights are colder, it is
  colder up a mountain, walls break the wind, moving warms and standing still
  out of doors cools, and a hot drink warms while ale and mead warm briefly.
*/
if (block) {
  const NEEDS = rig().NEEDS;
  let windiest = '';
  for (const key in WEATHER.items) {
    if (WEATHER.items[key].w === WEATHER.most) { windiest = key; break; }
  }
  const sky = (api, key) => (key ? api.idOf(key).toString(16) : '-');
  // 1. Wet clothes.
  {
    const api = rig();
    api.view(9); api.dress(9, EVERYDAY);
    api.place(9, 'rain', '-', '0', '0', '0');
    const inRain = api.view(9);
    yes('in the rain everyday clothes keep half their warmth (' + inRain.clothes + ' of ' + inRain.everyday + ')',
        inRain.wet === 100 && inRain.clothes === Math.round(inRain.everyday * (1 - NEEDS.wetWear.clothes)));
    api.place(9, 'outdoors', '-', '0', '0', '0');
    api.minutes(NEEDS.wetMinutes / 2);
    const half = api.view(9);
    yes('out of it they dry across the wet minutes (' + half.wet + '% wet, ' + half.clothes + ')',
        half.wet === 50 && half.clothes === Math.round((NEEDS.wear.perPart.body + NEEDS.wear.perPart.feet) *
          NEEDS.wear.material.cloth * NEEDS.wear.degrees * (1 - NEEDS.wetWear.clothes / 2)));
    api.minutes(NEEDS.wetMinutes);
    const dry = api.view(9);
    yes('and dry, they are worth all of it again', dry.wet === 0 && dry.clothes === dry.everyday);

    const atFire = rig();
    atFire.fireAt([0, 0, 0]);
    atFire.putAt(9, [0, 0, 0]);
    atFire.view(9); atFire.dress(9, EVERYDAY);
    atFire.place(9, 'rain', '-', '0', '0', '0');
    atFire.place(9, 'outdoors', '-', '0', '0', '0');
    atFire.fireTick();
    atFire.minutes(NEEDS.wetMinutes / 8);
    const fireWet = atFire.view(9).wet;
    yes('at a fire\'s feet they dry ' + NEEDS.wetWear.fireDries + ' times as fast (' + fireWet + '% wet after an eighth of the wet minutes)',
        fireWet === 50);
  }
  // 2 and 3. Nights and height, which were already in.
  {
    const day = rig(), night = rig({ night: true }), high = rig();
    [day, night, high].forEach(a => a.view(9));
    day.place(9, 'outdoors', '-', '0', '0', '0');
    night.place(9, 'outdoors', '-', '1', '0', '0');
    high.putAt(9, [0, 0, 12000]);
    high.place(9, 'outdoors', '-', '0', '0', '12000');
    yes('nights are colder than days (' + night.view(9).tempTarget + ' against ' + day.view(9).tempTarget + ')',
        day.view(9).tempTarget - night.view(9).tempTarget === NEEDS.weather.night);
    yes('and it is colder up a mountain (' + high.view(9).tempTarget + ')',
        high.view(9).tempTarget < day.view(9).tempTarget);
  }
  // 4. Walls break the wind.
  if (windiest) {
    const open = rig(), town = rig();
    town.G.__thornswoodFurniture = { inTown: function () { return true; } };
    [open, town].forEach(a => { a.view(9); a.place(9, 'outdoors', sky(a, windiest), '0', '0', '0'); });
    const o = open.view(9), t = town.view(9);
    yes('inside a town the wind takes ' + NEEDS.weather.townWind + ' of what it takes in the open (' + o.exposure + ', ' + t.exposure + ')',
        t.sheltered && !o.sheltered && Math.abs((t.exposure - o.exposure) - NEEDS.weather.wind * (1 - NEEDS.weather.townWind)) <= 1);
    const roofed = rig();
    roofed.G.__thornswoodFurniture = town.G.__thornswoodFurniture;
    roofed.view(9); roofed.place(9, 'indoors', sky(roofed, windiest), '0', '1', '0');
    yes('and a roof still keeps all of it off', roofed.view(9).exposure === 0);

    /*
      A tent (NEEDS.tent): a small Nordic tent's box, turned a quarter and
      drawn half again as large, as Build-TentTable.js writes it. A quarter
      turn takes the model's +x to the world's -y, so the tent's long side,
      x out to 136 x 1.5 = 204, runs south of its middle in the world.
    */
    const BOX = [-133, -131, -20, 136, 137, 161];
    const tented = rig();
    tented.tentAt([1000, 1000, 0], [0, 0, Math.PI / 2], 1.5, BOX);
    tented.putAt(9, [1000, 1000 - 190, 10]);
    tented.view(9); tented.dress(9, EVERYDAY);
    tented.place(9, 'rain', sky(tented, windiest), '0', '0', '0');
    const inTent = tented.view(9);
    const out = rig();
    out.putAt(9, [1000, 1000 - 190, 10]);
    out.view(9); out.dress(9, EVERYDAY);
    out.place(9, 'rain', sky(out, windiest), '0', '0', '0');
    const inRain = out.view(9);
    yes('inside a tent there is no wind and no rain on you (' + inTent.exposure + ' against ' + inRain.exposure + ' outside)',
        inTent.tent && !inRain.tent && inTent.exposure === 0 && inRain.exposure < 0 && !inTent.sheltered);
    yes('and the rain is the open air in there: dry clothes and the outdoor target (' + inTent.tempTarget + ' against ' + inRain.tempTarget + ')',
        inTent.wet === 0 && inRain.wet === 100 && inTent.tempTarget > inRain.tempTarget);
    const nightTent = rig({ night: true });
    nightTent.tentAt([1000, 1000, 0], [0, 0, Math.PI / 2], 1.5, BOX);
    nightTent.putAt(9, [1000, 1000 - 190, 10]);
    nightTent.view(9);
    nightTent.place(9, 'outdoors', '-', '1', '0', '12000');
    const dayTent = rig();
    dayTent.tentAt([1000, 1000, 0], [0, 0, Math.PI / 2], 1.5, BOX);
    dayTent.putAt(9, [1000, 1000 - 190, 10]);
    dayTent.view(9);
    dayTent.place(9, 'outdoors', '-', '0', '0', '0');
    yes('but the night and the height still reach you in a tent (' + nightTent.view(9).exposure + ')',
        nightTent.view(9).exposure < 0 && dayTent.view(9).exposure === 0);

    // Walking out of the tent: the server measures it each second, the rain
    // falls on you again, and walking back in starts you drying.
    tented.putAt(9, [1000, 1000 + 300, 10]);
    tented.fireTick();
    const left = tented.view(9);
    yes('a step past its box is out of the tent: wind and rain again (' + left.exposure + ')',
        !left.tent && left.wet === 100 && left.exposure === inRain.exposure);
    tented.clock.now += 1000;
    tented.putAt(9, [1000 - 40, 1000 + 120, 150 * 1.5]);
    tented.fireTick();
    yes('back in, high under the canvas on its north side, is in it again', tented.view(9).tent === true);
    tented.minutes(NEEDS.wetMinutes / 2);
    yes('and the wet dries off in there across the wet minutes (' + tented.view(9).wet + '% wet half way)',
        tented.view(9).wet === 50);
    const over = rig();
    over.tentAt([1000, 1000, 0], [0, 0, Math.PI / 2], 1.5, BOX);
    over.putAt(9, [1000, 1000, 161 * 1.5 + 10]);
    over.view(9);
    over.place(9, 'rain', sky(over, windiest), '0', '0', '0');
    yes('standing on top of a tent is not in it', over.view(9).tent === false);
    const turned = rig();
    turned.tentAt([1000, 1000, 0], [0, 0, Math.PI / 2], 1.5, BOX);
    turned.putAt(9, [1000 + 190, 1000, 10]);
    turned.view(9);
    turned.place(9, 'rain', sky(turned, windiest), '0', '0', '0');
    yes('and the turn counts: 190 east of a tent 137 x 1.5 = 205 wide that way is in it, 190 south of one turned the other way is not',
        turned.view(9).tent === true && (function () {
          const other = rig();
          other.tentAt([1000, 1000, 0], [0, 0, -Math.PI / 2], 1, BOX);
          other.putAt(9, [1000, 1000 - 190, 10]);
          other.view(9);
          other.place(9, 'rain', sky(other, windiest), '0', '0', '0');
          return other.view(9).tent === false;
        })());
  } else { yes('the weather table has a windiest weather', false); }
  // 5. Moving warms, standing still out of doors cools.
  {
    const api = rig();
    api.view(9);
    api.place(9, 'outdoors', '-', '0', '0', '0');
    api.putAt(9, [0, 0, 0]);
    api.fireTick();
    const walking = api.view(9).tempTarget;
    api.clock.now += 1000; api.putAt(9, [400, 0, 0]); api.fireTick();
    const run = api.view(9);
    yes('running warms you by ' + NEEDS.activity.run + ' (' + run.tempTarget + ' against ' + walking + ')',
        run.movingBand === 'run' && run.tempTarget - walking === NEEDS.activity.run);
    api.clock.now += 1000; api.putAt(9, [500, 0, 0]); api.fireTick();
    yes('a walk is neither', api.view(9).moving === 0);
    api.clock.now += NEEDS.activity.stillAfter + 1000; api.fireTick();
    const still = api.view(9);
    yes('a minute standing still out of doors cools you by ' + (-NEEDS.activity.still) + ' (' + still.tempTarget + ')',
        still.movingBand === 'still' && still.tempTarget - walking === NEEDS.activity.still);
    api.place(9, 'indoors', '-', '0', '1', '0');
    yes('and under a roof standing still costs nothing', api.view(9).moving === 0);
    api.place(9, 'outdoors', '-', '0', '0', '0');
    api.worked(9, 'woodcutter');
    const working = api.view(9);
    yes('working warms you by ' + NEEDS.activity.work + ', standing at it or not',
        working.movingBand === 'work' && working.moving === NEEDS.activity.work);
  }
  // 6. A hot drink, and ale or mead for a short while.
  {
    const api = rig();
    api.view(9);
    api.place(9, 'outdoors', '-', '0', '0', '0');
    const before = api.view(9).tempTarget;
    api.change(9, n => { n.teaUntil = api.clock.now + NEEDS.tea.holdMinutes * 60000; });
    yes('a cup of tea warms you by ' + NEEDS.drinkWarm.tea, api.view(9).tempTarget - before === NEEDS.drinkWarm.tea);
    api.minutes(NEEDS.drinkWarm.teaMinutes + 1);
    yes('and not after ' + NEEDS.drinkWarm.teaMinutes + ' minutes', api.view(9).drinkWarm === 0);
    api.change(9, n => { n.aleAt = api.clock.now; });
    yes('an ale or a mead warms you by ' + NEEDS.drinkWarm.ale + ' as it goes down', api.view(9).drinkWarm === NEEDS.drinkWarm.ale);
    api.minutes(NEEDS.drinkWarm.aleMinutes / 2);
    yes('half of that half way through its ' + NEEDS.drinkWarm.aleMinutes + ' minutes', api.view(9).drinkWarm === NEEDS.drinkWarm.ale / 2);
    api.minutes(NEEDS.drinkWarm.aleMinutes);
    yes('and then nothing', api.view(9).drinkWarm === 0);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
