// Build-GroundTable.js
//
// Builds the gamemode's GROUND table: the snow on the ground of every
// exterior cell of the load order, every water plane a cell or a worldspace
// has, and every placed water, so the server measures the snow underfoot and
// the water somebody stands in itself (#8318). And game\data\ground.json,
// what was read and the counts.
//
// WHY THERE IS ANYTHING TO BUILD
//
// Until #8318 the snow and the water were the client's word. Its /place line
// said "snow" when the land under its feet was a snow texture and "water" or
// "shallow" when it was swimming or wading, and anybody can type the line: a
// typed "/place outdoors" standing in a Pale blizzard got the open air's 40
// instead of the snow's 16, and in the sea it got 40 instead of the water's
// 8. Both are facts the plugins hold, and the server has the position.
//
// WHAT IS MEASURED
//
//   SNOW. The client asks the game for the land's material under its feet
//   (Papyrus Extender's GetLandMaterialType) and takes "Snow" and
//   "SnowStairs" as snow (SNOW_GROUND in thornswood-front.js). The land's
//   texture is in the LAND record of each exterior cell: four quadrants, each
//   a base texture (BTXT) and layers over it (ATXT), each layer with an
//   opacity at the points it covers (VTXT) of the quadrant's 17 by 17 grid,
//   128 units apart. A texture is a landscape texture (LTEX), whose MNAM is a
//   material type (MATT), whose MNAM is the material's name. So each point of
//   the grid is snow when the texture that shows most there is a snow
//   material: the base, then each layer over what is below it by its opacity,
//   in the order of the layers. A quadrant with no base texture has the
//   game's default, which is not snow.
//
//   WATER. Three kinds, the three the client measures:
//   - an exterior cell's plane: the cell's XCLW, or its worldspace's default
//     (WRLD DNAM, a parent's when the worldspace uses its parent's water)
//     when the cell gives none, and none at all when the cell's record does
//     not have the Has Water flag (TESObjectCELL::GetExteriorWaterHeight);
//     a worldspace's default over the highest point of all its land and of
//     everything placed in it is none (Moss Mother Cavern's 9999999 over
//     land the game is walked on);
//   - a room's plane: its XCLW, only when its record has the Has Water flag
//     (#8168: The Winking Skeever has XCLW 0 and no water);
//   - a placed water: an activator with a WNAM (Build-WaterTable.js says
//     which), placed by a reference, with the footprint of its OBND, turned
//     and scaled with the reference (#2302).
//
// The last plugin to touch a record decides it, as in the game: an override
// of a cell, a LAND or a reference replaces it, and a reference that is
// deleted, starts disabled or is given another base is no water.
//
// THE TABLE. GROUND:
//   snow:   { <worldspace>: { "<x>|<y>": 1 | "<base64>" } }  for every
//           exterior cell with any snow: 1 when all of it is, else its 1156
//           points, quadrant by quadrant (0 bottom left, 1 bottom right,
//           2 top left, 3 top right), row by row from the bottom, a bit each,
//           lowest bit first.
//   water:  worlds: { <worldspace>: <default height> }
//           cells:  { <worldspace>: { "<x>|<y>": <height> | null } }  each
//                   exterior cell whose plane is not its worldspace's
//                   default, null when it has none
//           rooms:  { <cell>: <height> }  each room with water
//   placed: { <cell or worldspace>: [[x, y, z, rx, ry, rz, scale, x1, y1, x2, y2]] }
// Cells and worldspaces are named the way the server's worldOrCellDesc names
// them, "<local id hex>:<plugin>".
//
// Read only. It opens the plugins of the build and writes game\data\ground.json
// and game\gamemode-tables\GROUND.json. It touches nothing in the game folder
// and nothing on the VPS.
//
// Usage:
//   node scripts\dev\Build-GroundTable.js
//   node scripts\dev\Build-GroundTable.js --data "C:\Thornswood\Game\Data" --plugins <plugins.txt>
//   node scripts\dev\Build-GroundTable.js --tables <folder>   GROUND there
//   node scripts\dev\Build-GroundTable.js --at <world>,<x>,<y>[,<z>][;...]   what spots read
//   node scripts\dev\Build-GroundTable.js --map <world>[,<cells a letter>]   its snow as a map
//
// Exit code 1 if a plugin will not parse, if no material is named Snow or no
// landscape texture is one, if no land is read, if the quadrants' shared
// edges agree less read row by row than column by column (the points are
// read in the wrong order), if no worldspace
// has a water height, or if no placed water is found. Nothing is written
// unless every check passed.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { pluginPath, loadedOrder } = require('./OwnPlugins.js');
const TABLES = require('./GamemodeTables.js');

const args = process.argv.slice(2);
function opt(name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const DATA = opt('data', 'C:\\Thornswood\\Game\\Data');
const OUT = opt('out', path.join(__dirname, '..', '..', 'game', 'data', 'ground.json'));
const TABLES_DIR = opt('tables', '');
const PLUGINS_TXT = opt('plugins', 'C:\\Thornswood\\Profile\\Default\\plugins.txt');
const AT = opt('at', '');

// The material names the client takes as snow (SNOW_GROUND in
// game/plugins/thornswood-front.js); test-8318-ground-table.js holds the two
// lists together.
const SNOW_GROUND = ['Snow', 'SnowStairs'];

// A cell is 4096 units, a quadrant half that, a quadrant's grid 17 by 17
// points 128 units apart.
const CELL = 4096;
const SIDE = 17;
const POINTS = SIDE * SIDE;
const BITS = 4 * POINTS;

// XCLW at or over this is "use the worldspace's" (the engine's own cut).
const NO_HEIGHT = 2147483600;

// CELL DATA flags, WRLD PNAM's "use the parent's water".
const CELL_INTERIOR = 0x0001;
const CELL_HAS_WATER = 0x0002;
const WORLD_PARENT_WATER = 0x0008;

// The engine's own reasons to leave a reference out (AttachEspmRecord).
const REF_DELETED = 0x20;
const REF_DISABLED = 0x800;

const PLUGINS = loadedOrder(PLUGINS_TXT, DATA);
if (!PLUGINS) { return; }

function fail(msg) {
  console.error('FAIL  ' + msg);
  process.exitCode = 1;
}

/* The masters a plugin declares, in order (Build-FireTable.js says why). */
function mastersOf(b) {
  const out = [];
  let k = 24;
  const end = 24 + b.readUInt32LE(4);
  while (k + 6 <= end) {
    const sub = b.toString('ascii', k, k + 4);
    const sz = b.readUInt16LE(k + 4);
    k += 6;
    if (sub === 'MAST' && sz > 1) { out.push(b.toString('latin1', k, k + sz - 1)); }
    k += sz;
  }
  return out;
}

function descOf(formId, masters, self) {
  const idx = (formId >>> 24) & 0xff;
  return (formId & 0x00ffffff).toString(16) + ':' + (idx < masters.length ? masters[idx] : self);
}

function recordBytes(b, j, flags, dataSize) {
  try {
    return (flags & 0x00040000)
      ? zlib.inflateSync(b.slice(j + 28, j + 24 + dataSize))
      : b.slice(j + 24, j + 24 + dataSize);
  } catch (e) { return null; }
}

/* Every subrecord of a record, in order, as [type, offset, size]. */
function subsOf(rec) {
  const out = [];
  let k = 0, over = 0;
  while (k + 6 <= rec.length) {
    const sub = rec.toString('ascii', k, k + 4);
    let sz = rec.readUInt16LE(k + 4);
    k += 6;
    if (over > 0) { sz = over; over = 0; }
    if (sub === 'XXXX') { over = rec.readUInt32LE(k); k += sz; continue; }
    if (k + sz > rec.length) { break; }
    out.push([sub, k, sz]);
    k += sz;
  }
  return out;
}
function firstOf(rec, subs, type) {
  for (const s of subs) { if (s[0] === type) { return rec.slice(s[1], s[1] + s[2]); } }
  return null;
}
function zstring(buf) {
  if (!buf || !buf.length) { return ''; }
  const end = buf.indexOf(0);
  return buf.toString('latin1', 0, end < 0 ? buf.length : end);
}

// --------------------------------------------- the first walk: the records
const materials = {};   // MATT desc -> its name
const textures = {};    // LTEX desc -> its MATT desc
const waterBases = {};  // ACTI desc -> its OBND footprint [x1, y1, x2, y2]
const worlds = {};      // WRLD desc -> { water, parent, flags }
const rooms = {};       // interior CELL desc -> { wet, height }
const cells = {};       // exterior CELL desc -> { world, x, y, wet, height }
const here = { file: '', masters: [] };

function cellFlags(rec, subs) {
  const d = firstOf(rec, subs, 'DATA');
  return d && d.length >= 1 ? d[0] | (d.length >= 2 ? d[1] << 8 : 0) : 0;
}
function cellHeight(rec, subs) {
  const w = firstOf(rec, subs, 'XCLW');
  if (!w || w.length < 4) { return null; }
  const h = w.readFloatLE(0);
  return isFinite(h) && h < NO_HEIGHT ? h : null;
}

function walkRecords(b, start, end, world) {
  let j = start;
  while (j + 24 <= end) {
    const type = b.toString('ascii', j, j + 4);
    const dataSize = b.readUInt32LE(j + 4);
    if (type === 'GRUP') {
      if (dataSize < 24) { return; }
      const label = b.toString('ascii', j + 8, j + 12);
      const groupType = b.readUInt32LE(j + 12);
      // A cell's own children are references and its land: the second walk.
      const children = groupType === 6 || groupType === 8 || groupType === 9 || groupType === 10;
      if (!children && (groupType !== 0 || ['MATT', 'LTEX', 'ACTI', 'WRLD', 'CELL'].indexOf(label) >= 0)) {
        const w = groupType === 1 ? descOf(b.readUInt32LE(j + 8), here.masters, here.file) : world;
        walkRecords(b, j + 24, Math.min(j + dataSize, end), w);
      }
      j += dataSize;
      continue;
    }
    if (type === 'MATT' || type === 'LTEX' || type === 'ACTI' || type === 'WRLD' || type === 'CELL') {
      const flags = b.readUInt32LE(j + 8);
      const desc = descOf(b.readUInt32LE(j + 12), here.masters, here.file);
      const rec = recordBytes(b, j, flags, dataSize);
      if (rec) {
        const subs = subsOf(rec);
        if (type === 'MATT') {
          materials[desc] = zstring(firstOf(rec, subs, 'MNAM'));
        } else if (type === 'LTEX') {
          const m = firstOf(rec, subs, 'MNAM');
          textures[desc] = m && m.length >= 4 ? descOf(m.readUInt32LE(0), here.masters, here.file) : '';
        } else if (type === 'ACTI') {
          const w = firstOf(rec, subs, 'WNAM'), o = firstOf(rec, subs, 'OBND');
          if (w && w.length >= 4 && o && o.length >= 12) {
            waterBases[desc] = [o.readInt16LE(0), o.readInt16LE(2), o.readInt16LE(6), o.readInt16LE(8)];
          } else {
            delete waterBases[desc];
          }
        } else if (type === 'WRLD') {
          const d = firstOf(rec, subs, 'DNAM'), p = firstOf(rec, subs, 'WNAM'), f = firstOf(rec, subs, 'PNAM');
          const h = d && d.length >= 8 ? d.readFloatLE(4) : null;
          const wt = firstOf(rec, subs, 'NAM2'), ed = firstOf(rec, subs, 'EDID');
          worlds[desc] = {
            name: ed ? zstring(ed) : '',
            type: wt && wt.length >= 4 && wt.readUInt32LE(0) ? descOf(wt.readUInt32LE(0), here.masters, here.file) : '',
            water: h !== null && isFinite(h) && h < NO_HEIGHT ? h : null,
            parent: p && p.length >= 4 && p.readUInt32LE(0) ? descOf(p.readUInt32LE(0), here.masters, here.file) : '',
            flags: f && f.length >= 1 ? f[0] | (f.length >= 2 ? f[1] << 8 : 0) : 0
          };
        } else {
          const cf = cellFlags(rec, subs);
          if (cf & CELL_INTERIOR) {
            rooms[desc] = { wet: !!(cf & CELL_HAS_WATER), height: cellHeight(rec, subs) };
            delete cells[desc];
          } else {
            const c = firstOf(rec, subs, 'XCLC');
            const was = cells[desc];
            cells[desc] = {
              world: world || (was ? was.world : ''),
              x: c && c.length >= 8 ? c.readInt32LE(0) : (was ? was.x : null),
              y: c && c.length >= 8 ? c.readInt32LE(4) : (was ? was.y : null),
              wet: !!(cf & CELL_HAS_WATER),
              height: cellHeight(rec, subs),
              typed: !!firstOf(rec, subs, 'XCWT')
            };
            delete rooms[desc];
          }
        }
      }
    }
    j += 24 + dataSize;
  }
}

const bytes = {};
for (const pl of PLUGINS) {
  const p = pluginPath(DATA, pl);
  let b;
  try { b = fs.readFileSync(p); } catch (e) { fail('could not read ' + pl); continue; }
  if (b.length < 24 || b.toString('ascii', 0, 4) !== 'TES4') { fail('not a plugin: ' + p); continue; }
  bytes[pl] = b;
  here.file = pl;
  here.masters = mastersOf(b);
  try { walkRecords(b, 24 + b.readUInt32LE(4), b.length, ''); }
  catch (e) { fail(pl + ' would not walk: ' + e.message); }
}

// Which landscape textures are snow.
const snowMaterials = Object.keys(materials).filter(function (d) { return SNOW_GROUND.indexOf(materials[d]) >= 0; });
const snowTextures = {};
Object.keys(textures).forEach(function (t) { if (snowMaterials.indexOf(textures[t]) >= 0) { snowTextures[t] = true; } });
if (!snowMaterials.length) { fail('no material type is named ' + SNOW_GROUND.join(' or ') + ', so MATT MNAM is not being read'); }
if (!Object.keys(snowTextures).length) { fail('no landscape texture is a snow material, so LTEX MNAM is not being read'); }

// --------------------------- the second walk: the land and the placed water
const lands = {};   // LAND desc -> { cell, snow: Buffer of BITS bits | 'all' | 'none' }
const placedRefs = {};  // REFR desc -> [place, x, y, z, rx, ry, rz, scale, base]
const refHeights = new Map();  // REFR desc -> [worldspace, z], every reference placed in one
let landsRead = 0, refsRead = 0;

/*
  The lowest and the highest point of one LAND, in units, or null with no
  heights: VHGT is a starting height and 33 by 33 steps, each point a step
  from the one before it in its row and each row's first point a step from
  the row below's first, all in eighths of a unit's worth of 8.
*/
function heightsOf(rec) {
  const v = firstOf(rec, subsOf(rec), 'VHGT');
  if (!v || v.length < 4 + 33 * 33) { return null; }
  let row = v.readFloatLE(0), low = Infinity, high = -Infinity;
  for (let y = 0; y < 33; y++) {
    row += v.readInt8(4 + y * 33);
    let h = row;
    for (let x = 0; x < 33; x++) {
      if (x) { h += v.readInt8(4 + y * 33 + x); }
      low = Math.min(low, h * 8); high = Math.max(high, h * 8);
    }
  }
  return [low, high];
}

/*
  Which points of one LAND are snow: for each quadrant, the texture that
  shows most at each point, the base first and each layer over what is
  below it by its opacity there, in the order of the layers.
*/
function snowOf(rec, masters, self) {
  const subs = subsOf(rec);
  const base = [null, null, null, null];          // quadrant -> texture desc ('' for the default)
  const layers = [[], [], [], []];                // quadrant -> [{ tex, layer, alpha }]
  let last = null;
  for (const s of subs) {
    const at = s[1], sz = s[2];
    if ((s[0] === 'BTXT' || s[0] === 'ATXT') && sz >= 8) {
      const id = rec.readUInt32LE(at);
      const q = rec[at + 4];
      if (q > 3) { last = null; continue; }
      const tex = id ? descOf(id, masters, self) : '';
      if (s[0] === 'BTXT') { base[q] = tex; last = null; }
      else {
        last = { tex: tex, layer: rec.readUInt16LE(at + 6), alpha: new Float32Array(POINTS) };
        layers[q].push(last);
      }
    } else if (s[0] === 'VTXT' && last) {
      for (let k = at; k + 8 <= at + sz; k += 8) {
        const p = rec.readUInt16LE(k);
        const a = rec.readFloatLE(k + 4);
        if (p < POINTS && isFinite(a)) { last.alpha[p] = Math.max(0, Math.min(1, a)); }
      }
      last = null;
    }
  }
  const bits = Buffer.alloc(Math.ceil(BITS / 8));
  let count = 0;
  for (let q = 0; q < 4; q++) {
    const b0 = base[q] || '';
    const list = layers[q].slice().sort(function (a, b) { return a.layer - b.layer; });
    const all = [b0].concat(list.map(function (l) { return l.tex; }));
    const anySnow = all.some(function (t) { return snowTextures[t]; });
    const allSnow = all.every(function (t) { return snowTextures[t]; });
    for (let p = 0; p < POINTS; p++) {
      let snow = false;
      if (allSnow) { snow = true; }
      else if (anySnow) {
        const w = {};
        w[b0] = 1;
        for (const l of list) {
          const a = l.alpha[p];
          if (!(a > 0)) { continue; }
          for (const t in w) { w[t] *= (1 - a); }
          w[l.tex] = (w[l.tex] || 0) + a;
        }
        let best = '', most = -1;
        for (const t in w) { if (w[t] > most) { most = w[t]; best = t; } }
        snow = !!snowTextures[best];
      }
      if (snow) {
        const bit = q * POINTS + p;
        bits[bit >> 3] |= 1 << (bit & 7);
        count++;
      }
    }
  }
  return count === 0 ? 'none' : (count === BITS ? 'all' : bits);
}

function walkChildren(b, start, end, masters, self, world, cell) {
  let j = start;
  while (j + 24 <= end) {
    const type = b.toString('ascii', j, j + 4);
    const dataSize = b.readUInt32LE(j + 4);
    if (type === 'GRUP') {
      if (dataSize < 24) { return; }
      const label = b.toString('ascii', j + 8, j + 12);
      const groupType = b.readUInt32LE(j + 12);
      const id = b.readUInt32LE(j + 8);
      if (groupType !== 0 || label === 'CELL' || label === 'WRLD') {
        let w = world, c = cell;
        if (groupType === 1) { w = descOf(id, masters, self); }
        if (groupType === 6 || groupType === 8 || groupType === 9 || groupType === 10) { c = descOf(id, masters, self); }
        walkChildren(b, j + 24, Math.min(j + dataSize, end), masters, self, w, c);
      }
      j += dataSize;
      continue;
    }
    if (type === 'LAND' && cell) {
      landsRead++;
      const flags = b.readUInt32LE(j + 8);
      const desc = descOf(b.readUInt32LE(j + 12), masters, self);
      const rec = (flags & REF_DELETED) ? null : recordBytes(b, j, flags, dataSize);
      if (rec) { lands[desc] = { cell: cell, snow: snowOf(rec, masters, self), heights: heightsOf(rec) }; }
      else { delete lands[desc]; }
    } else if (type === 'REFR') {
      refsRead++;
      const flags = b.readUInt32LE(j + 8);
      const key = descOf(b.readUInt32LE(j + 12), masters, self);
      const rec = recordBytes(b, j, flags, dataSize);
      let row = null;
      if (rec && !(flags & (REF_DELETED | REF_DISABLED))) {
        const subs = subsOf(rec);
        const n = firstOf(rec, subs, 'NAME'), d = firstOf(rec, subs, 'DATA'), s = firstOf(rec, subs, 'XSCL');
        const baseDesc = n && n.length >= 4 ? descOf(n.readUInt32LE(0), masters, self) : '';
        const place = world || cell;
        if (world && d && d.length >= 12 && isFinite(d.readFloatLE(8))) { refHeights.set(key, [world, d.readFloatLE(8)]); }
        else { refHeights.delete(key); }
        if (baseDesc && waterBases[baseDesc] && d && d.length >= 12 && place) {
          const rot = d.length >= 24 ? [d.readFloatLE(12), d.readFloatLE(16), d.readFloatLE(20)] : [0, 0, 0];
          const scale = s && s.length >= 4 && isFinite(s.readFloatLE(0)) && s.readFloatLE(0) > 0 ? s.readFloatLE(0) : 1;
          row = [place, d.readFloatLE(0), d.readFloatLE(4), d.readFloatLE(8), rot[0], rot[1], rot[2], scale, baseDesc];
        }
      }
      if (!rec || (flags & (REF_DELETED | REF_DISABLED))) { refHeights.delete(key); }
      if (row && row.slice(1, 8).every(isFinite)) { placedRefs[key] = row; } else { delete placedRefs[key]; }
    }
    j += 24 + dataSize;
  }
}

for (const pl of PLUGINS) {
  const b = bytes[pl];
  if (!b) { continue; }
  try { walkChildren(b, 24 + b.readUInt32LE(4), b.length, mastersOf(b), pl, '', ''); }
  catch (e) { fail(pl + ' would not walk its cells: ' + e.message); }
}

// --------------------------------------------------------------- the snow
const snow = {};
let snowCells = 0, allSnowCells = 0, landCells = 0, landNoCell = 0;
const landOf = {};   // worldspace desc -> [its lowest land, its highest]
function bitOf(buf, i) { return buf === 'all' ? 1 : (buf === 'none' ? 0 : (buf[i >> 3] >> (i & 7)) & 1); }
// The quadrants share their edges: the last column of a left quadrant is the
// first of the right one, and the top row of a bottom one is the bottom row of
// the top one. Painted land agrees with itself across them, so the order the
// points are read in is checked against the other order a grid could be laid
// in, across before up: the edges must agree at least as often read this way
// as read that way, or the points are not where this puts them.
let edgeSame = 0, edgeAll = 0, crossSame = 0, crossAll = 0;
function edgeCount(buf, at) {
  let same = 0, all = 0;
  for (let k = 0; k < SIDE; k++) {
    [[0, 1], [2, 3]].forEach(function (pair) {
      const a = bitOf(buf, pair[0] * POINTS + at(16, k)), b = bitOf(buf, pair[1] * POINTS + at(0, k));
      if (a || b) { all++; if (a === b) { same++; } }
    });
    [[0, 2], [1, 3]].forEach(function (pair) {
      const a = bitOf(buf, pair[0] * POINTS + at(k, 16)), b = bitOf(buf, pair[1] * POINTS + at(k, 0));
      if (a || b) { all++; if (a === b) { same++; } }
    });
  }
  return [same, all];
}
const upFirst = function (x, y) { return y * SIDE + x; };
const acrossFirst = function (x, y) { return x * SIDE + y; };
Object.keys(lands).sort().forEach(function (d) {
  const l = lands[d];
  const c = cells[l.cell];
  if (!c || !c.world || c.x === null || c.y === null) { landNoCell++; return; }
  landCells++;
  if (l.heights) {
    const r = landOf[c.world] = landOf[c.world] || [Infinity, -Infinity];
    r[0] = Math.min(r[0], l.heights[0]); r[1] = Math.max(r[1], l.heights[1]);
  }
  if (l.snow !== 'all' && l.snow !== 'none') {
    const up = edgeCount(l.snow, upFirst), across = edgeCount(l.snow, acrossFirst);
    edgeSame += up[0]; edgeAll += up[1];
    crossSame += across[0]; crossAll += across[1];
  }
  if (l.snow === 'none') { return; }
  snowCells++;
  if (l.snow === 'all') { allSnowCells++; }
  (snow[c.world] = snow[c.world] || {})[c.x + '|' + c.y] = l.snow === 'all' ? 1 : l.snow.toString('base64');
});
if (!landsRead) { fail('no LAND record was read, so the cells\' children are not being walked'); }
const share = function (a, b) { return b ? a / b : 1; };
if (share(crossSame, crossAll) > share(edgeSame, edgeAll)) {
  fail('the quadrants\' shared edges agree at only ' + Math.round(share(edgeSame, edgeAll) * 100) +
       '% of their snowy points read row by row, and at ' + Math.round(share(crossSame, crossAll) * 100) +
       '% read column by column, so the points are not read in the order the game lays them');
}

// -------------------------------------------------------------- the water
function worldWater(d, seen) {
  const w = worlds[d];
  if (!w) { return null; }
  seen = seen || {};
  if ((w.flags & WORLD_PARENT_WATER) && w.parent && worlds[w.parent] && !seen[w.parent]) {
    seen[d] = true;
    return worldWater(w.parent, seen);
  }
  return w.water;
}
const water = { worlds: {}, cells: {}, rooms: {} };
Object.keys(worlds).sort().forEach(function (d) { water.worlds[d] = worldWater(d); });
/*
  A PLANE OVER EVERYTHING IN A WORLD IS NO WATER. Moss Mother Cavern's
  worldspace gives 9999999 as its default water height, with the Has Water
  flag on every cell, and the game is walked there, by its people and by
  anybody on the quest, not swum: the engine makes no water of it. A
  worldspace whose default plane is over the highest point of its land and
  over every reference placed in it has nowhere above the water to stand,
  so its default is none, and only a cell that gives its own height has
  water. Over the land alone is not enough: Apocrypha's sea of ink is over
  all its land, and its walkways are placed over the sea.
*/
const topOf = {};    // worldspace desc -> the highest reference placed in it
refHeights.forEach(function (r) { if (!(topOf[r[0]] >= r[1])) { topOf[r[0]] = r[1]; } });
const drowned = [];
Object.keys(water.worlds).forEach(function (d) {
  const h = water.worlds[d], land = landOf[d];
  if (h !== null && land && h > land[1] && !(topOf[d] >= h)) { water.worlds[d] = null; drowned.push(d); }
});
let cellsOwnPlane = 0, cellsDry = 0;
Object.keys(cells).sort().forEach(function (d) {
  const c = cells[d];
  if (!c.world || c.x === null || c.y === null) { return; }
  const fallback = Object.prototype.hasOwnProperty.call(water.worlds, c.world) ? water.worlds[c.world] : null;
  const plane = !c.wet ? null : (c.height !== null ? c.height : fallback);
  if (plane === fallback) { return; }
  if (plane === null) { cellsDry++; } else { cellsOwnPlane++; }
  (water.cells[c.world] = water.cells[c.world] || {})[c.x + '|' + c.y] = plane === null ? null : Math.round(plane * 10) / 10;
});
let wetRoomsNoHeight = 0;
Object.keys(rooms).sort().forEach(function (d) {
  const r = rooms[d];
  if (!r.wet) { return; }
  if (r.height === null) { wetRoomsNoHeight++; return; }
  water.rooms[d] = Math.round(r.height * 10) / 10;
});
if (!Object.keys(water.worlds).some(function (d) { return water.worlds[d] !== null; })) {
  fail('no worldspace has a default water height, so WRLD DNAM is not being read');
}

// ------------------------------------------------------- the placed water
const r1 = function (v) { return Math.round(v * 10) / 10; };
const r3 = function (v) { return Math.round(v * 1000) / 1000; };
const placed = {};
let placedCount = 0;
Object.keys(placedRefs).forEach(function (k) {
  const s = placedRefs[k];
  const box = waterBases[s[8]];
  if (!box || !(box[0] < box[2] && box[1] < box[3])) { return; }
  (placed[s[0]] = placed[s[0]] || []).push(
    [r1(s[1]), r1(s[2]), r1(s[3]), r3(s[4]), r3(s[5]), r3(s[6]), Math.round(s[7] * 100) / 100].concat(box));
  placedCount++;
});
const placedSorted = {};
Object.keys(placed).sort().forEach(function (p) {
  placedSorted[p] = placed[p].sort(function (a, b) {
    for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return a[i] - b[i]; } }
    return 0;
  });
});
if (!Object.keys(waterBases).length) { fail('no activator has a WNAM and a footprint, so ACTI WNAM is not being read'); }
if (!placedCount) { fail('no placed water was found, so REFR NAME is not being read'); }

// ------------------------------------------------------------- the report
console.log(PLUGINS.length + ' plugins in the order');
console.log('snow: ' + snowMaterials.length + ' snow materials (' +
            snowMaterials.map(function (d) { return materials[d] + ' ' + d; }).join(', ') + '), ' +
            Object.keys(snowTextures).length + ' of ' + Object.keys(textures).length + ' landscape textures');
console.log('land: ' + landsRead + ' LAND records read, ' + landCells + ' exterior cells with land, ' +
            snowCells + ' with snow (' + allSnowCells + ' all snow), ' + landNoCell + ' with no exterior cell');
console.log('  the quadrants\' shared edges agree at ' + edgeSame + ' of ' + edgeAll + ' snowy points read row by row, ' +
            crossSame + ' of ' + crossAll + ' read column by column');
Object.keys(snow).sort().forEach(function (w) {
  console.log('  ' + String(Object.keys(snow[w]).length).padStart(6) + ' snowy cells in ' + w);
});
console.log('water: ' + Object.keys(water.worlds).length + ' worldspaces, ' + cellsOwnPlane +
            ' exterior cells with a plane of their own, ' + cellsDry + ' with none, ' +
            Object.keys(water.rooms).length + ' rooms with water (' + wetRoomsNoHeight + ' more with no XCLW, left out)');
// Each worldspace's plane, with its name, its water form (NAM2) and how many
// of its cells have water and give a water form of their own (XCWT).
const wetCells = {};
Object.keys(cells).forEach(function (d) {
  const c = cells[d];
  if (!c.world) { return; }
  const t = wetCells[c.world] = wetCells[c.world] || [0, 0, 0];
  t[0]++; if (c.wet) { t[1]++; } if (c.typed) { t[2]++; }
});
Object.keys(water.worlds).sort().forEach(function (w) {
  const r = worlds[w] || {}, t = wetCells[w] || [0, 0, 0];
  const land = landOf[w];
  console.log('  ' + String(water.worlds[w]).padStart(10) + '  ' + w + '  ' + (r.name || '?') +
              (drowned.indexOf(w) >= 0 ? ' (its plane, ' + worldWater(w) + ', is over all its land: none)' : '') +
              ', land ' + (land ? Math.round(land[0]) + ' to ' + Math.round(land[1]) : 'none') +
              ', placed up to ' + (topOf[w] !== undefined ? Math.round(topOf[w]) : 'none') +
              ', water form ' + (r.type || 'none') + (r.flags & WORLD_PARENT_WATER ? ', the parent\'s water (' + r.parent + ')' : '') +
              ', cells ' + t[0] + ', with water ' + t[1] + ', own water form ' + t[2]);
});
console.log('placed water: ' + Object.keys(waterBases).length + ' water activators, ' + refsRead +
            ' references read, ' + placedCount + ' placed, in ' + Object.keys(placedSorted).length + ' cells and worldspaces');

// What spots read, the way the server reads them: --at <world>,<x>,<y>[,<z>],
// several split by ';'.
function spot(text) {
  const bits = text.split(',');
  const w = bits[0], x = Number(bits[1]), y = Number(bits[2]), zz = bits.length > 3 ? Number(bits[3]) : NaN;
  const gx = Math.floor(x / CELL), gy = Math.floor(y / CELL);
  const lx = x - gx * CELL, ly = y - gy * CELL;
  const qx = lx >= CELL / 2 ? 1 : 0, qy = ly >= CELL / 2 ? 1 : 0;
  const vx = Math.max(0, Math.min(16, Math.round((lx - qx * CELL / 2) / 128)));
  const vy = Math.max(0, Math.min(16, Math.round((ly - qy * CELL / 2) / 128)));
  const code = snow[w] && snow[w][gx + '|' + gy];
  const bit = (qy * 2 + qx) * POINTS + vy * SIDE + vx;
  const isSnow = code === 1 ? true : (code ? !!bitOf(Buffer.from(code, 'base64'), bit) : false);
  const own = water.cells[w] && Object.prototype.hasOwnProperty.call(water.cells[w], gx + '|' + gy);
  const plane = own ? water.cells[w][gx + '|' + gy] : water.worlds[w];
  console.log('at ' + text + ': cell ' + gx + ',' + gy + ', quadrant ' + (qy * 2 + qx) + ' point ' + vx + ',' + vy +
              ', ' + (isSnow ? 'snow' : 'no snow') + ', water plane ' + plane +
              (isFinite(zz) && typeof plane === 'number' ? ' (' + Math.round(plane - zz) + ' over these feet)' : ''));
}
if (AT) { AT.split(';').filter(Boolean).forEach(spot); }

// A worldspace's snow as a map, north up, one letter for each square of
// cells: '#' all snow, '+' most, '.' some, '-' land with none, and a space
// no land at all. --map <world>[,<cells a letter>].
const MAP = opt('map', '');
if (MAP) {
  const bits = MAP.split(',');
  const w = bits[0], step = Math.max(1, Number(bits[1]) || 2);
  const mine = {};
  Object.keys(lands).forEach(function (d) {
    const c = cells[lands[d].cell];
    if (c && c.world === w && c.x !== null) { mine[c.x + '|' + c.y] = lands[d].snow; }
  });
  const keys = Object.keys(mine).map(function (k) { return k.split('|').map(Number); });
  if (keys.length) {
    const xs = keys.map(function (k) { return k[0]; }), ys = keys.map(function (k) { return k[1]; });
    const x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    const y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    console.log('map of ' + w + ', cells ' + x0 + ' to ' + x1 + ' across, ' + y0 + ' to ' + y1 + ' up, ' + step + ' cells a letter');
    for (let y = y1 - ((y1 - y0) % step); y >= y0; y -= step) {
      let line = '';
      for (let x = x0; x <= x1; x += step) {
        let on = 0, all = 0;
        for (let a = 0; a < step; a++) {
          for (let b = 0; b < step; b++) {
            const l = mine[(x + a) + '|' + (y + b)];
            if (l === undefined) { continue; }
            all += BITS;
            if (l === 'all') { on += BITS; }
            else if (l !== 'none') { for (let i = 0; i < BITS; i++) { on += bitOf(l, i); } }
          }
        }
        line += !all ? ' ' : (on === all ? '#' : (on * 2 > all ? '+' : (on ? '.' : '-')));
      }
      console.log('  |' + line + '|');
    }
  }
}

if (process.exitCode === 1) {
  console.error('nothing written');
} else {
  const doc = {
    builtFrom: PLUGINS,
    rule: 'snow: at each point of a LAND quadrant\'s 17 by 17 grid, the texture that shows most ' +
          '(the base, then each layer over it by its opacity) is a landscape texture whose material ' +
          'type is named ' + SNOW_GROUND.join(' or ') + '. water: an exterior cell\'s XCLW, else its ' +
          'worldspace\'s DNAM (none when that is over all the worldspace\'s land and references), none without the Has Water flag; a room\'s XCLW with the flag; every ' +
          'placed activator with a WNAM, by its OBND.',
    snowMaterials: snowMaterials.map(function (d) { return { material: d, name: materials[d] }; }),
    snowTextures: Object.keys(snowTextures).sort(),
    lands: landsRead,
    snowCells: snowCells,
    allSnowCells: allSnowCells,
    edges: { same: edgeSame, of: edgeAll, columnFirst: { same: crossSame, of: crossAll } },
    worlds: water.worlds,
    drowned: drowned.sort(),
    cellsOwnPlane: cellsOwnPlane,
    cellsDry: cellsDry,
    rooms: Object.keys(water.rooms).length,
    wetRoomsNoHeight: wetRoomsNoHeight,
    placed: placedCount
  };
  fs.writeFileSync(OUT, JSON.stringify(doc, null, 2) + '\n');
  console.log('wrote ' + OUT);
  const changed = TABLES.write('GROUND', { snow: snow, water: water, placed: placedSorted }, TABLES_DIR || undefined);
  console.log((changed ? 'wrote ' : 'already current: ') + 'the ground of ' + snowCells + ' snowy cells and ' +
              placedCount + ' placed waters in ' + TABLES.file('GROUND', TABLES_DIR || undefined));
}
