// Audit-Temperature.js
//
// What every input to the temperature is actually worth, run through the real
// needs block out of the gamemode (what game/gamemode builds) with the real tables installed in it.
//
// Patrick, 23 September, after an evening of it: "This temperature shit is not
// working like at all with clothes, fire, water, wind, snow, indoors, nothing
// man ... do an audit on it and fix it please".
//
// This is that audit, and it is a tool rather than a one-off: every number
// below is computed by the shipped code, so it cannot drift from what the
// server does, and anybody can run it after changing a tuning number to see
// what they just did to the game.
//
//   node scripts\dev\Audit-Temperature.js
//
// Read only. It touches nothing and talks to nothing.
const fs = require('fs');
const path = require('path');

// The gamemode as the server runs it: what the parts in game/gamemode build,
// made in memory (#5348), or the one file GM names.
const CR = String.fromCharCode(13);
const src = (process.env.GM ? fs.readFileSync(process.env.GM, 'utf8')
  : require('./gamemode-source.js').build(path.join(__dirname, '..', '..', 'game', 'gamemode'))).split(CR).join('');

const A = '// ==== thornswood needs: hunger, thirst and exhaustion ====';
const B = '// ==== end thornswood needs ====';
const a = src.indexOf(A);
const b = src.indexOf(B);
if (a < 0 || b < 0) {
  console.error('the needs block is not in the gamemode');
  process.exitCode = 1;
  return;
}

// The three tables the block reads, out of game\gamemode-tables where the
// gamemode reads them when it loads (#5191), so this audits what is installed
// rather than what is in game\data beside it. GM_TABLES names another folder.
const TABLES = require('./GamemodeTables.js');
function table(name, fallback) {
  try { return TABLES.read(name, process.env.GM_TABLES || TABLES.DIR); } catch (e) { return fallback; }
}
const WARMTH = table('WARMTH', { items: {} });
const WEATHER = table('WEATHER', { most: 0, mid: 0, items: {} });
const WATERS = table('WATERS', { items: {} });
/*
  The fires. The server measures how far the nearest one is itself, out of
  FIRE_SPOTS (#4940), and no longer reads a distance the client sends, so a
  scenario's fire is a spot placed that far from where it stands, in a cell
  of its own. The reach and the coals are the installed table's.
*/
const SPOTS = table('FIRE_SPOTS', { reach: 300, inside: 90, items: {} });
const FIRE_SPOTS = { reach: SPOTS.reach, inside: SPOTS.inside, items: {} };
/*
  EVERYDAY CLOTHES (#6479): the starting farm clothes and boots. The place
  targets are for somebody dressed like this, and each piece is worth its own
  degrees against them, so a scenario wears these unless it says otherwise.
*/
const EVERYDAY = ['1be1a:Skyrim.esm', '1be1b:Skyrim.esm'];

// ------------------------------------------------------------------ the rig
/*
  WHERE SOMEBODY IS, AS THE SERVER MEASURES IT (#7805, #8318). The server
  takes the room from the cell it has somebody in, the height from their
  feet, the night from its own clock, and the snow and the water from the
  GROUND table, whatever the client's line says. So each scenario stands its
  person where it is true: a room is a cell that is not one of the
  worldspaces, the snow is a world all snow round the one spot everybody
  stands on, the water is a lake whose surface is at 0 with their feet a
  swim or a wade under it, and the night is nine at night UTC.
*/
const OPEN_AIR = 'cell:X.esm', ROOM = 'room:X.esm', SNOWY = 'snow:X.esm', LAKE = 'lake:X.esm';
const WORLDSPACES = new Set([OPEN_AIR, SNOWY, LAKE]);
const GROUND = {
  snow: { [SNOWY]: { '-1|-1': 1, '0|-1': 1, '-1|0': 1, '0|0': 1 } },
  water: { worlds: { [LAKE]: 0 }, cells: {}, rooms: {} },
  placed: {}
};
const clock = { now: Date.UTC(2023, 10, 14, 12, 0, 0) };
const store = {};
const worn = {};
const cells = {};
const feet = {};
const ids = {};
let nextId = 0x10;
function idOf(desc) {
  if (!ids[desc]) { ids[desc] = nextId++; }
  return ids[desc];
}
const mp = {
  getOnlinePlayers: () => Object.keys(store).map(Number),
  makeProperty: () => {},
  getDescFromId: (id) => {
    for (const d in ids) { if (ids[d] === id) { return d; } }
    return '';
  },
  get: (id, key) => {
    if (key === 'worldOrCellDesc') { return cells[id] || OPEN_AIR; }
    if (key === 'inventory') { return { entries: worn[id] || [] }; }
    if (key === 'pos') { return feet[id] || [0, 0, 0]; }
    if (key === 'equipment') { return { inv: { entries: worn[id] || [] } }; }
    return store[id] ? store[id].v : undefined;
  },
  set: (id, key, v) => { if (!store[id]) { store[id] = {}; } store[id].v = v; }
};
const fakeDate = function () { return new Date(clock.now); };
fakeDate.now = () => clock.now;

// With the gamemode's own form ids by plugin block in front of it, which the
// needs block keeps the weather by (#9874).
const ids0 = src.indexOf('// ==== thornswood form ids by plugin ====');
const ids1 = src.indexOf('// ==== end thornswood form ids by plugin ====');
const block = src.slice(ids0, ids1) + '\n' + src.slice(a, b);
const fn = new Function(
  'globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval',
  'guard', 'notify', 'say', 'Math', 'Number', 'String', 'Object', 'isFinite',
  'idOf', 'WARMTH', 'WEATHER', 'WATERS', 'FIRE_SPOTS', 'WORLDSPACES', 'GROUND',
  block + '\nreturn globalThis.__thornswoodNeeds;');
const g = {};
const api = fn(g, mp, fakeDate, { log: () => {} }, () => 0, () => {},
               (n, f) => f, () => {}, () => {}, Math, Number, String, Object,
               isFinite, idOf, WARMTH, WEATHER, WATERS, FIRE_SPOTS, WORLDSPACES, GROUND);

// ------------------------------------------------------------- the scenarios
/*
  Each one is a place the client can actually report: the word and the
  weather id it sends, stood where the server measures that word (above),
  at night or by day, that high up, and with a fire that far away when
  there is one. A forge is a fire at their feet in a room. A person is made
  fresh for each, on a day of their own, so nothing carries over.
*/
let who = 100;
let day = 0;
function run(what, place, opts) {
  const id = who++;
  const o = opts || {};
  day++;
  clock.now = Date.UTC(2023, 10, 14 + day, o.night ? 21 : 12, 0, 0);
  const forge = place === 'fire';
  const fire = forge ? 0 : o.fire;
  const roof = o.roof || forge || place === 'indoors';
  if (place === 'snow') { cells[id] = SNOWY; }
  if (place === 'water' || place === 'shallow') { cells[id] = LAKE; }
  if (roof) { cells[id] = ROOM; }
  if (fire !== undefined) {
    cells[id] = 'audit' + id + ':X.esm';
    if (!roof) { WORLDSPACES.add(cells[id]); }
    FIRE_SPOTS.items[cells[id]] = [[fire, 0, 0, 1, 0]];
  }
  if (o.cell) { cells[id] = o.cell; }
  const z = place === 'water' ? -100 : place === 'shallow' ? -30 : (o.high || 0);
  feet[id] = [0, 0, z];
  api.view(id);                       // make a state at comfort
  worn[id] = (o.wear || EVERYDAY).map((d) => ({ baseId: idOf(d), worn: true }));
  api.place(id, forge ? 'indoors' : place, o.sky || '-');
  const v0 = api.view(id);
  // The clock is this file's own, the way the harness drives it: move it and
  // ask again, so every number below is the shipped settle curve.
  const marks = [10, 30, 60, 180];
  const at = [];
  let stood = 0;
  for (const secs of marks) {
    clock.now += (secs - stood) * 1000;
    stood = secs;
    at.push(Math.round(api.view(id).temp));
  }
  const v = api.view(id);
  return { what: what, target: v0.tempTarget, at: at, band: v.tempBand, clothes: v.clothes };
}

function warm(desc) {
  // A descriptor out of the installed table, by what it covers.
  for (const d in WARMTH.items) {
    if (!Object.prototype.hasOwnProperty.call(WARMTH.items, d)) { continue; }
    if (WARMTH.items[d].c === desc.c && WARMTH.items[d].m === desc.m) { return d; }
  }
  return null;
}

const furBody = warm({ m: 'fur', c: 'body' });
const furFeet = warm({ m: 'fur', c: 'feet' });
const clothBody = warm({ m: 'cloth', c: 'body' });
const furHead = warm({ m: 'fur', c: 'head,hair,circlet,ears' }) || warm({ m: 'fur', c: 'head' });
const furHands = warm({ m: 'fur', c: 'hands' });
const steelBody = warm({ m: 'heavy', c: 'body' });
const steelFeet = warm({ m: 'heavy', c: 'feet' });

/*
  A weather id out of the installed table, by what kind it is, AS THE CLIENT
  SENDS IT.

  The table is keyed by descriptor and the client sends the runtime form id in
  hex, which the block resolves through idOf once and then indexes. The first
  version of this audit handed over the descriptor key and reported that wind
  and sun were worth nothing at all, which was this tool being wrong rather
  than the game. A tool that cannot be trusted about its own inputs is worse
  than no tool.
*/
function sky(kind) {
  for (const key in WEATHER.items) {
    if (!Object.prototype.hasOwnProperty.call(WEATHER.items, key)) { continue; }
    const r = WEATHER.items[key];
    let want = false;
    if (kind === 'clear') { want = (r.k & 1) && r.w <= WEATHER.mid; }
    if (kind === 'snow') { want = !!(r.k & 8); }
    if (kind === 'rain') { want = !!(r.k & 4); }
    if (kind === 'cloud') { want = !!(r.k & 2); }
    if (kind === 'windy') { want = r.w >= WEATHER.most - 1; }
    if (want) { return idOf(key).toString(16); }
  }
  return '';
}

const rows = [];
rows.push(run('indoors, everyday clothes', 'indoors', { roof: true }));
rows.push(run('indoors, nothing on', 'indoors', { roof: true, wear: [] }));
rows.push(run('indoors, at a hearth (90 away)', 'indoors', { roof: true, fire: 90 }));
rows.push(run('indoors, standing IN the fire', 'indoors', { roof: true, fire: 0 }));
rows.push(run('outdoors, clear day', 'outdoors', { sky: sky('clear') }));
rows.push(run('outdoors, clear day, nothing on', 'outdoors', { sky: sky('clear'), wear: [] }));
rows.push(run('outdoors, clear night', 'outdoors', { sky: sky('clear'), night: true }));
rows.push(run('outdoors, rain', 'rain', { sky: sky('rain') }));
rows.push(run('outdoors, snow', 'snow', { sky: sky('snow') }));
rows.push(run('outdoors, the windiest weather there is', 'outdoors', { sky: sky('windy') }));
rows.push(run('outdoors, overcast', 'outdoors', { sky: sky('cloud') }));
rows.push(run('outdoors, snow falling on you', 'outdoors', { sky: sky('snow') }));
rows.push(run('outdoors, rain falling on you', 'outdoors', { sky: sky('rain') }));
rows.push(run('high up, 12,000 units', 'outdoors', { sky: sky('clear'), high: 12000 }));
rows.push(run('wading, shallow water', 'shallow', { sky: sky('clear') }));
rows.push(run('swimming', 'water', { sky: sky('clear') }));
rows.push(run('swimming at night in snow', 'water', { sky: sky('snow'), night: true }));
// A forge is a fire at their feet, in a room (#4940, #8321).
rows.push(run('at a forge', 'indoors', { roof: true, fire: 0 }));
if (furBody && furFeet) {
  rows.push(run('snow, nothing on', 'snow', { sky: sky('snow'), wear: [] }));
  rows.push(run('snow, fur body and boots', 'snow', { sky: sky('snow'), wear: [furBody, furFeet] }));
  if (furHead && furHands) {
    const furs = [furBody, furFeet, furHead, furHands];
    rows.push(run('snow, fur head to toe', 'snow', { sky: sky('snow'), wear: furs }));
    rows.push(run('indoors, fur head to toe', 'indoors', { roof: true, wear: furs }));
    rows.push(run('at a forge, fur head to toe', 'indoors', { roof: true, fire: 0, wear: furs }));
  }
}
if (steelBody && steelFeet) {
  rows.push(run('snow, steel cuirass and boots', 'snow', { sky: sky('snow'), wear: [steelBody, steelFeet] }));
}
if (clothBody) {
  rows.push(run('snow, a cloth shirt', 'snow', { sky: sky('snow'), wear: [clothBody] }));
}

// ------------------------------------------------------------------- report
console.log('');
console.log('TEMPERATURE, AS THE SHIPPED CODE COMPUTES IT');
console.log('comfort is 50. target is where it is heading; the four numbers are');
console.log('what the meter reads after 10s, 30s, 1m and 3m from a fresh 50.');
console.log('everybody wears the starting farm clothes and boots unless it says.');
console.log('');
console.log('  ' + 'situation'.padEnd(38) + 'target   10s  30s   1m   3m  clothes band');
console.log('  ' + '-'.repeat(84));
for (const r of rows) {
  console.log('  ' + r.what.padEnd(38) +
              String(r.target).padStart(5) + '   ' +
              r.at.map((n) => String(n).padStart(4)).join(' ') + '   ' +
              String(r.clothes).padStart(6) + '  ' + r.band);
}
console.log('');

// What the tables actually hold, since a table that resolved nothing looks
// exactly like every input being worth zero.
console.log('the tables the gamemode reads:');
console.log('  warmth  ' + Object.keys(WARMTH.items || {}).length + ' wearables');
console.log('  weather ' + Object.keys(WEATHER.items || {}).length + ' records, ' +
            'middle wind ' + WEATHER.mid + ', windiest ' + WEATHER.most);
console.log('  waters  ' + Object.keys(WATERS.items || {}).length + ' cells and worldspaces');
console.log('');
