// test-8318-ground-table.js
//
// #8318: the snow underfoot and the water somebody stands in are the server's
// measures, out of the load order's records. scripts/dev/Build-GroundTable.js
// writes the gamemode's GROUND table, and this runs it over a small Data
// folder made here: the five masters, written by this file, with material
// types, landscape textures, a water activator, five worldspaces, exterior
// cells with land and water, two rooms and placed references.
//
// Checks:
//   1. A point of land is snow when the texture that shows most there is a
//      snow material (Snow or SnowStairs): the base, then each layer over
//      what is below it by its opacity. A cell all of snow is 1, a cell with
//      none is left out, and the points are laid out quadrant by quadrant,
//      row by row from the bottom.
//   2. The last plugin's LAND decides a cell's snow.
//   3. An exterior cell's water plane is its XCLW, else its worldspace's
//      default (a parent's, when it uses its parent's water), and none
//      without the Has Water flag; a room has its XCLW only with the flag;
//      a worldspace whose default is over all its land and everything
//      placed in it has none.
//   4. A placed water is every reference of an activator with a WNAM, with
//      its turn, scale and footprint; the last plugin decides it.
//   5. The snow names the client takes are the builder's, and ground.json
//      counts what was read.
//   6. No material named Snow fails the build, and so does land whose
//      quadrants meet only when its points are read column by column, and
//      neither writes anything.
// Nothing outside a temporary folder is read or written.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

// ------------------------------------------------------ a plugin, by hand
function sub(type, data) {
  const h = Buffer.alloc(6);
  h.write(type, 0, 'ascii');
  h.writeUInt16LE(data.length, 4);
  return Buffer.concat([h, data]);
}
function z(text) { return Buffer.from(text + '\0', 'latin1'); }
function u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0, 0); return b; }
function i32s(list) { const b = Buffer.alloc(list.length * 4); list.forEach(function (v, i) { b.writeInt32LE(v, i * 4); }); return b; }
function floats(list) { const b = Buffer.alloc(list.length * 4); list.forEach(function (v, i) { b.writeFloatLE(v, i * 4); }); return b; }
function shorts(list) { const b = Buffer.alloc(list.length * 2); list.forEach(function (v, i) { b.writeInt16LE(v, i * 2); }); return b; }
function u16(v) { const b = Buffer.alloc(2); b.writeUInt16LE(v, 0); return b; }
function record(type, id, flags, subs) {
  const data = Buffer.concat(subs);
  const h = Buffer.alloc(24);
  h.write(type, 0, 'ascii');
  h.writeUInt32LE(data.length, 4);
  h.writeUInt32LE(flags >>> 0, 8);
  h.writeUInt32LE(id >>> 0, 12);
  return Buffer.concat([h, data]);
}
function group(label, type, children) {
  const body = Buffer.concat(children);
  const h = Buffer.alloc(24);
  h.write('GRUP', 0, 'ascii');
  h.writeUInt32LE(body.length + 24, 4);
  if (typeof label === 'string') { h.write(label, 8, 'ascii'); } else { h.writeUInt32LE(label >>> 0, 8); }
  h.writeUInt32LE(type, 12);
  return Buffer.concat([h, body]);
}
function plugin(masters, groups) {
  const hedr = Buffer.alloc(12);
  hedr.writeFloatLE(1.7, 0);
  const head = [sub('HEDR', hedr)];
  masters.forEach(function (m) { head.push(sub('MAST', z(m)), sub('DATA', Buffer.alloc(8))); });
  return Buffer.concat([record('TES4', 0, 0, head)].concat(groups));
}
function matt(id, name) { return record('MATT', id, 0, [sub('EDID', z('Material' + name)), sub('MNAM', z(name))]); }
function ltex(id, material) { return record('LTEX', id, 0, [sub('EDID', z('Tex' + id.toString(16))), sub('MNAM', u32(material))]); }
function acti(id, water) {
  const s = [sub('EDID', z('Water' + id.toString(16))), sub('OBND', shorts([-100, -50, 0, 100, 50, 10]))];
  if (water) { s.push(sub('WNAM', u32(0x777))); }
  return record('ACTI', id, 0, s);
}
function wrld(id, water, parent, useParentWater) {
  const s = [sub('EDID', z('World' + id.toString(16)))];
  if (parent) { s.push(sub('WNAM', u32(parent)), sub('PNAM', u16(useParentWater ? 0x08 : 0))); }
  s.push(sub('DNAM', floats([-2048, water])));
  return record('WRLD', id, 0, s);
}
// A cell's DATA flags: 1 interior, 2 has water.
function cell(id, flags, grid, height) {
  const s = [sub('DATA', u16(flags))];
  if (grid) { s.push(sub('XCLC', Buffer.concat([i32s(grid), Buffer.alloc(4)]))); }
  if (height !== undefined) { s.push(sub('XCLW', floats([height]))); }
  return record('CELL', id, 0, s);
}
function refr(id, flags, baseId, pos, scale, rot) {
  const s = [sub('NAME', u32(baseId))];
  if (scale !== undefined) { s.push(sub('XSCL', floats([scale]))); }
  s.push(sub('DATA', floats(pos.concat(rot || [0, 0, 0]))));
  return record('REFR', id, flags, s);
}
/*
  A LAND: quads is four quadrants, each { base, layers: [{ tex, layer,
  points: { point: opacity } }] }, a texture by its LTEX id (0 the default).
*/
function land(id, quads, heights) {
  const s = [sub('DATA', u32(0))];
  if (heights) {
    // VHGT: a starting height in eighths, then each row's first point a step
    // from the row below's first: heights is [start, the step of row 1].
    const v = Buffer.alloc(4 + 33 * 33 + 3);
    v.writeFloatLE(heights[0] / 8, 0);
    v.writeInt8(heights[1] / 8, 4 + 33);
    s.push(sub('VHGT', v));
  }
  quads.forEach(function (q, i) {
    if (!q) { return; }
    if (q.base !== undefined) {
      const b = Buffer.alloc(8);
      b.writeUInt32LE(q.base, 0); b[4] = i; b.writeInt16LE(-1, 6);
      s.push(sub('BTXT', b));
    }
    (q.layers || []).forEach(function (l) {
      const a = Buffer.alloc(8);
      a.writeUInt32LE(l.tex, 0); a[4] = i; a.writeUInt16LE(l.layer, 6);
      s.push(sub('ATXT', a));
      const keys = Object.keys(l.points);
      const v = Buffer.alloc(keys.length * 8);
      keys.forEach(function (p, k) { v.writeUInt16LE(Number(p), k * 8); v.writeFloatLE(l.points[p], k * 8 + 4); });
      s.push(sub('VTXT', v));
    });
  });
  return record('LAND', id, 0, s);
}
function interior(cells) {
  return group('CELL', 0, [group(0, 2, [group(0, 3, cells.reduce(function (out, c) {
    return out.concat([c.record, group(c.id, 6, [group(c.id, 9, c.refs || [])])]);
  }, []))])]);
}
function exterior(worldId, worldRecord, cells) {
  return group('WRLD', 0, (worldRecord ? [worldRecord] : []).concat([
    group(worldId, 1, [group(0, 4, [group(0, 5, cells.reduce(function (out, c) {
      return out.concat([c.record, group(c.id, 6, [group(c.id, 9, c.children || [])])]);
    }, []))])])
  ]));
}

// Skyrim.esm's ids here.
const SNOW = 0x900, DIRT = 0x901, STAIRS = 0x902;
const T_SNOW = 0xa00, T_DIRT = 0xa01, T_STAIRS = 0xa02;
const POOL = 0xb00, ROCK = 0xb01;
const WORLD = 0x3c, CITY = 0x50;
const OPEN = 0x300, OWN = 0x301, DRY = 0x302, SENT = 0x303;
const ROOM = 0x100, TAVERN = 0x101;
const POINTS = 17 * 17;
function pt(x, y) { return y * 17 + x; }

/*
  The open cell: its two left quadrants snow, its two right ones dirt with
  snow over their left column (where they meet the snow of their
  neighbours), and four points of the top right one's own: (5,5) snow at 0.8,
  (6,5) snow at 0.3, (7,5) snow at 0.8 under dirt at 0.5, and (9,9) snowy
  steps at 0.9. badEdges paints the snow along the bottom row instead, which
  meets the neighbours only when the points are read column by column.
*/
function openLand(badEdges) {
  const edge = function (own) {
    const o = {};
    for (let k = 0; k < 17; k++) { o[badEdges ? pt(k, 0) : pt(0, k)] = 1; }
    Object.keys(own || {}).forEach(function (p) { o[p] = own[p]; });
    return o;
  };
  const mine = {};
  mine[pt(5, 5)] = 0.8; mine[pt(6, 5)] = 0.3; mine[pt(7, 5)] = 0.8;
  return land(0x400, [
    { base: T_SNOW },
    { base: T_DIRT, layers: [{ tex: T_SNOW, layer: 0, points: edge() }] },
    { base: T_SNOW },
    { base: T_DIRT, layers: [
      { tex: T_SNOW, layer: 0, points: edge(mine) },
      { tex: T_DIRT, layer: 1, points: (function () { const o = {}; o[pt(7, 5)] = 0.5; return o; })() },
      { tex: T_STAIRS, layer: 2, points: (function () { const o = {}; o[pt(9, 9)] = 0.9; return o; })() }
    ] }
  ]);
}

function made(data, opts) {
  opts = opts || {};
  const all = function (t) { return [{ base: t }, { base: t }, { base: t }, { base: t }]; };
  fs.writeFileSync(path.join(data, 'Skyrim.esm'), plugin([], [
    group('MATT', 0, [matt(SNOW, opts.noSnow ? 'Ice' : 'Snow'), matt(DIRT, 'Dirt'), matt(STAIRS, opts.noSnow ? 'Stairs' : 'SnowStairs')]),
    group('LTEX', 0, [ltex(T_SNOW, SNOW), ltex(T_DIRT, DIRT), ltex(T_STAIRS, opts.noSnow ? DIRT : STAIRS)]),
    group('ACTI', 0, [acti(POOL, true), acti(ROCK, false)]),
    interior([
      { id: ROOM, record: cell(ROOM, 0x3, null, 50), refs: [
        refr(0x200, 0, POOL, [0, 0, 40], 2),
        refr(0x201, 0, ROCK, [0, 0, 0])
      ] },
      { id: TAVERN, record: cell(TAVERN, 0x1, null, 0) }
    ]),
    exterior(WORLD, wrld(WORLD, -14000), [
      { id: OPEN, record: cell(OPEN, 0x2, [0, 0]), children: [
        openLand(opts.badEdges),
        refr(0x202, 0, POOL, [1000, 1000, 0]),                       // deleted by Update.esm
        refr(0x203, 0, POOL, [2000, 2000, 0], undefined, [0, 0, Math.PI / 2])   // moved by Update.esm
      ] },
      { id: OWN, record: cell(OWN, 0x2, [1, 0], 100), children: [land(0x401, all(T_SNOW))] },
      { id: DRY, record: cell(DRY, 0x0, [2, 0]), children: [land(0x402, all(T_DIRT))] },
      { id: SENT, record: cell(SENT, 0x2, [-1, -1], 2147483648), children: [land(0x403, all(T_DIRT))] }
    ])
  ]));
  fs.writeFileSync(path.join(data, 'Update.esm'), plugin(['Skyrim.esm'], [
    exterior(WORLD, null, [
      { id: OWN, record: cell(OWN, 0x2, [1, 0], 200) },
      { id: DRY, record: cell(DRY, 0x0, [2, 0]), children: [land(0x402, [{ base: T_SNOW }, { base: T_DIRT }, { base: T_SNOW }, { base: T_DIRT }])] },
      { id: OPEN, record: cell(OPEN, 0x2, [0, 0]), children: [
        refr(0x202, 0x20, POOL, [1000, 1000, 0]),
        refr(0x203, 0, POOL, [5000, 5000, -100], 1.5, [0, 0, Math.PI / 2])
      ] }
    ])
  ]));
  // Dawnguard's city: its own water height, but it uses its parent's.
  fs.writeFileSync(path.join(data, 'Dawnguard.esm'), plugin(['Skyrim.esm'], [
    group('WRLD', 0, [wrld(0x01000000 | CITY, 500, WORLD, true), wrld(0x01000000 | 0x51, 700, WORLD, false)])
  ]));
  /*
    HearthFires' three worlds: a cave whose default plane, 9999999, is over
    all its land at 2000 and the rock placed on it (Moss Mother Cavern's), a
    cave whose plane at 2500 is under the top of its land, 2000 to 2800, and
    a sea at 750 over all its land at -2000 with a walkway placed over the
    sea at 900 (Apocrypha's).
  */
  fs.writeFileSync(path.join(data, 'HearthFires.esm'), plugin(['Skyrim.esm'], [
    exterior(0x01000800, wrld(0x01000800, 9999999), [
      { id: 0x01000810, record: cell(0x01000810, 0x2, [0, 0]), children: [land(0x01000820, all(T_DIRT), [2000, 0]),
        refr(0x01000830, 0, ROCK, [100, 100, 2100])] }
    ]),
    exterior(0x01000801, wrld(0x01000801, 2500), [
      { id: 0x01000811, record: cell(0x01000811, 0x2, [0, 0]), children: [land(0x01000821, all(T_DIRT), [2000, 800])] }
    ]),
    exterior(0x01000802, wrld(0x01000802, 750), [
      { id: 0x01000812, record: cell(0x01000812, 0x2, [0, 0]), children: [land(0x01000822, all(T_DIRT), [-2000, 0]),
        refr(0x01000832, 0, ROCK, [100, 100, 900])] }
    ])
  ]));
  fs.writeFileSync(path.join(data, 'Dragonborn.esm'), plugin(['Skyrim.esm'], []));
}

function build(tmp, name, opts) {
  const dir = path.join(tmp, name);
  const data = path.join(dir, 'Data');
  const tables = path.join(dir, 'tables');
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(tables);
  made(data, opts);
  const pluginsTxt = path.join(dir, 'plugins.txt');
  fs.writeFileSync(pluginsTxt, '# none past the masters\r\n');
  const out = path.join(dir, 'ground.json');
  const r = cp.spawnSync(process.execPath, [path.join(REPO, 'scripts', 'dev', 'Build-GroundTable.js'),
    '--data', data, '--plugins', pluginsTxt, '--out', out, '--tables', tables], { encoding: 'utf8', timeout: 120000 });
  return { r: r, said: String(r.stdout || '') + String(r.stderr || ''), out: out, tables: tables };
}

function bitsOf(code) {
  const out = [];
  if (code === 1) { for (let i = 0; i < 4 * POINTS; i++) { out.push(1); } return out; }
  const b = Buffer.from(String(code || ''), 'base64');
  for (let i = 0; i < 4 * POINTS; i++) { out.push(b.length ? (b[i >> 3] >> (i & 7)) & 1 : 0); }
  return out;
}

const same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-8318-ground-'));
try {
  const b = build(tmp, 'whole');
  yes('the builder runs to the end over the made folder (exit ' + b.r.status + ')', b.r.status === 0);
  if (b.r.status !== 0) { console.log(b.said.split('\n').slice(-12).join('\n')); }
  const file = path.join(b.tables, 'GROUND.json');
  yes('it writes GROUND into the folder named', fs.existsSync(file));
  const t = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const snow = (t.snow || {})['3c:Skyrim.esm'] || {};
  const water = t.water || { worlds: {}, cells: {}, rooms: {} };
  const placed = t.placed || {};

  // 1
  const open = bitsOf(snow['0|0']);
  const q = function (quad, x, y) { return open[quad * POINTS + pt(x, y)]; };
  yes('1a the two quadrants of snow are snow at every point',
    [0, 2].every(function (k) { return open.slice(k * POINTS, (k + 1) * POINTS).every(function (v) { return v === 1; }); }));
  yes('1b a dirt quadrant is snow where snow is laid over it whole, along the edge it shares with snow, row by row from the bottom',
    q(1, 0, 0) === 1 && q(1, 0, 16) === 1 && q(3, 0, 7) === 1 && q(1, 7, 0) === 0 && q(3, 16, 0) === 0);
  yes('1c and dirt where nothing is laid over it', q(3, 10, 3) === 0 && q(3, 16, 16) === 0);
  yes('1d snow at 0.8 over dirt shows most, and is snow', q(3, 5, 5) === 1);
  yes('1e snow at 0.3 over dirt is dirt', q(3, 6, 5) === 0);
  yes('1f snow at 0.8 under dirt at 0.5 is dirt (0.6 against 0.4)', q(3, 7, 5) === 0);
  yes('1g snowy steps at 0.9 are snow, SnowStairs being the client\'s snow too', q(3, 9, 9) === 1);
  yes('1h a cell all of snow is 1, and one with none is left out',
    snow['1|0'] === 1 && !Object.prototype.hasOwnProperty.call(snow, '-1|-1'));

  // 2
  const dry = bitsOf(snow['2|0']);
  yes('2 Update.esm\'s LAND of the dry cell, snow in its left quadrants alone, is the one read',
    [0, 2].every(function (k) { return dry.slice(k * POINTS, (k + 1) * POINTS).every(function (v) { return v === 1; }); }) &&
    [1, 3].every(function (k) { return dry.slice(k * POINTS, (k + 1) * POINTS).every(function (v) { return v === 0; }); }));

  // 3
  yes('3a the worldspace\'s default plane is its DNAM\'s water height (' + water.worlds['3c:Skyrim.esm'] + ')',
    water.worlds['3c:Skyrim.esm'] === -14000);
  yes('3b a worldspace that uses its parent\'s water has the parent\'s, one that does not has its own',
    water.worlds['50:Dawnguard.esm'] === -14000 && water.worlds['51:Dawnguard.esm'] === 700);
  const own = water.cells['3c:Skyrim.esm'] || {};
  yes('3c a cell\'s own XCLW is its plane, as the last plugin gives it (' + own['1|0'] + ')', own['1|0'] === 200);
  yes('3d a cell with no Has Water flag has no plane (' + JSON.stringify(own['2|0']) + ')',
    Object.prototype.hasOwnProperty.call(own, '2|0') && own['2|0'] === null);
  yes('3e a cell with water and no height of its own, or the engine\'s "none of its own", is the default, left out',
    !Object.prototype.hasOwnProperty.call(own, '0|0') && !Object.prototype.hasOwnProperty.call(own, '-1|-1'));
  yes('3f a room with water has its XCLW, and a room without the flag has none, whatever its XCLW',
    same(water.rooms, { '100:Skyrim.esm': 50 }));
  yes('3g a worldspace whose plane is over all its land has none, and its cells none (' +
      JSON.stringify(water.worlds['800:HearthFires.esm']) + ', ' + JSON.stringify(water.cells['800:HearthFires.esm']) + ')',
    water.worlds['800:HearthFires.esm'] === null && !water.cells['800:HearthFires.esm']);
  yes('3h one whose plane is under the top of its land keeps it (' + water.worlds['801:HearthFires.esm'] + ')',
    water.worlds['801:HearthFires.esm'] === 2500);
  yes('3i and so does one with something placed over its plane, though its land is all under it (' +
      water.worlds['802:HearthFires.esm'] + ')', water.worlds['802:HearthFires.esm'] === 750);

  // 4
  yes('4a a pool in a room is placed there, scaled, with its footprint',
    same(placed['100:Skyrim.esm'], [[0, 0, 40, 0, 0, 0, 2, -100, -50, 100, 50]]));
  yes('4b in the open: the deleted pool is gone and the moved one stands where Update.esm moved it, turned and scaled',
    same(placed['3c:Skyrim.esm'], [[5000, 5000, -100, 0, 0, 1.571, 1.5, -100, -50, 100, 50]]));
  yes('4c an activator with no water is no placed water', same(Object.keys(placed).sort(), ['100:Skyrim.esm', '3c:Skyrim.esm']));

  // 5
  const front = fs.readFileSync(path.join(REPO, 'game', 'plugins', 'thornswood-front.js'), 'utf8');
  const builder = fs.readFileSync(path.join(REPO, 'scripts', 'dev', 'Build-GroundTable.js'), 'utf8');
  const listOf = function (text) { const m = /const SNOW_GROUND = (\[[^\]]*\]);/.exec(text); return m ? m[1].replace(/\s/g, '') : ''; };
  yes('5a the builder\'s snow materials are the client\'s SNOW_GROUND (' + listOf(builder) + ')',
    listOf(builder) !== '' && listOf(builder) === listOf(front));
  const doc = fs.existsSync(b.out) ? JSON.parse(fs.readFileSync(b.out, 'utf8')) : {};
  yes('5b ground.json counts the lands, the snowy cells and the placed waters',
    doc.lands === 8 && same(doc.drowned, ['800:HearthFires.esm']) && doc.snowCells === 3 && doc.allSnowCells === 1 && doc.placed === 2 && doc.rooms === 1);
  yes('5c it wrote only ground.json and the one table', fs.existsSync(b.out) && same(fs.readdirSync(b.tables), ['GROUND.json']));
  yes('5d the table holds the snow, the water and the placed waters and nothing else', same(Object.keys(t), ['snow', 'water', 'placed']));

  // 6
  const noSnow = build(tmp, 'no-snow', { noSnow: true });
  yes('6a no material named Snow fails the build and says so',
    noSnow.r.status === 1 && /no material type is named Snow or SnowStairs/.test(noSnow.said) &&
    !fs.existsSync(noSnow.out) && fs.readdirSync(noSnow.tables).length === 0);
  const bad = build(tmp, 'bad-edges', { badEdges: true });
  yes('6b land whose quadrants meet only when read column by column fails the build and says so',
    bad.r.status === 1 && /shared edges agree at only .* read column by column/.test(bad.said) &&
    !fs.existsSync(bad.out) && fs.readdirSync(bad.tables).length === 0);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
