// Build-TentTable.js
//
// Builds the gamemode's TENT_SPOTS table: where every placed tent of the load
// order stands, turned and scaled, with the box its model fills, so the
// server can say whether somebody is standing inside one. And
// game\data\tents.json, which says which records were taken as tents and why.
//
// WHY (#6479)
//
// Patrick, 7 December 2026, yes to "wind makes it colder, and a wall or a
// tent gives shelter from it". A wall is a town's (the furniture block's
// inTown, out of TOWN_CELLS). A tent is a thing placed in the world, and the
// server cannot see one: tents are statics, and the engine loads no static
// into its world (WorldState::AttachEspmRecord skips the type), the same
// reason FIRE_SPOTS exists (Build-FireTable.js). So the placed references are
// read out of the plugins here, the way the fires are.
//
// WHAT A TENT IS, MEASURED
//
// Read on 7 December 2026 out of every plugin of the build on One (read
// only): every STAT, MSTT, ACTI, FURN or SCOL whose editor id or model has
// "tent" in it, with its model, its OBND bounds and how many are placed. The
// tents are these families, all statics, and these needles are the start of
// their editor ids:
//
//   NorTent           SmallNordicTent01.nif, LargeNordicTent01.nif (and the
//                     Snow, LightSnow and ASH copies); 170 small placed
//   ImperialTent      SmallImperialTent.nif, LargeImperialTent01.nif
//   FalmerTent        Falmer Hut\LargeHut.nif
//   FalmerChiefTent   Dawnguard's FalmerChiefTentCharus and Scorp
//   DLC2RieklingTent  Dragonborn's DLC2RieklingTent02
//   DLC2NorTent       Dragonborn's ash-covered DLC2NorTentSmallASH, one
//                     placed on Solstheim
//   DLC2ImperialTent  Dragonborn's DLC2ImperialTentSmallASH, none placed
//
// The builder was run over the build on One, read only, the same day: 105
// plugins, 18 tent records, 616 placed tents in 54 cells and worldspaces,
// 328 of them in Tamriel. That run named the two ash tents, whose editor
// ids begin DLC2 and so matched no needle until they had their own.
//
// What else that search found is not a tent and the needles leave it out:
// Dragonborn's Apocrypha tentacles (DLC2ApocTenticle*, DLC2ApocEnvTenticle*),
// RiftenTempleofMaraBowl01, the farmhouse basement entrances
// (FarmInt*BasementEnt01), Dawnguard's secret entrance (CasSecEntrance*) and
// ApoFakeWater. Every needle must match a record or the build fails: a needle
// that matches nothing is a renamed record and a silently missing tent.
//
// THE BOX. A record's OBND is the box its model fills, in the model's own
// units, the six numbers least x, y, z then most x, y, z. A small Nordic tent
// is [-133, -131, -20, 136, 137, 161]: about 270 units square and 160 high.
// Every tent read has one; a tent record with none fails the build, since a
// box of nothing shelters nobody and that would be silent.
//
// The last plugin to touch a record or a reference decides it, as in the
// game: an override moves a reference, and one that deletes it, starts it
// disabled or puts another base on it takes it out.
//
// THE TABLE. TENT_SPOTS.items: for each cell or worldspace, as the server's
// worldOrCellDesc names it, its tents, each
//
//   [x, y, z, turn x, turn y, turn z, scale, least x, least y, least z,
//    most x, most y, most z]
//
// the position to a tenth of a unit, the turn in radians as the reference
// holds it (to a thousandth), and the box from the base's OBND. The server
// turns where somebody stands back into the tent's own units and asks
// whether that is inside the box (needs.ts, tentHere).
//
// Read only. It opens the plugins of the build and writes game\data\tents.json
// and game\gamemode-tables\TENT_SPOTS.json. It touches nothing in the game
// folder and nothing on the VPS.
//
// Usage:
//   node scripts\dev\Build-TentTable.js
//   node scripts\dev\Build-TentTable.js --data "C:\Thornswood\Game\Data"
//   node scripts\dev\Build-TentTable.js --tables <folder>   TENT_SPOTS there
//
// Exit code 1 if a plugin will not parse, if any needle matches nothing, if a
// tent has no box, or if no tent is placed anywhere. Nothing is written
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
const OUT = opt('out', path.join(__dirname, '..', '..', 'game', 'data', 'tents.json'));
const TABLES_DIR = opt('tables', '');
const PLUGINS_TXT = opt('plugins', 'C:\\Thornswood\\Profile\\Default\\plugins.txt');

const PLUGINS = loadedOrder(PLUGINS_TXT, DATA);
if (!PLUGINS) { return; }

const TENT_NEEDLES = ['NorTent', 'ImperialTent', 'FalmerTent', 'FalmerChiefTent', 'DLC2RieklingTent',
  'DLC2NorTent', 'DLC2ImperialTent'];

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

function baseSubs(rec) {
  const got = { EDID: '', MODL: '', OBND: null };
  let k = 0, over = 0;
  while (k + 6 <= rec.length) {
    const sub = rec.toString('ascii', k, k + 4);
    let sz = rec.readUInt16LE(k + 4);
    k += 6;
    if (over > 0) { sz = over; over = 0; }
    if (sub === 'XXXX') { over = rec.readUInt32LE(k); k += sz; continue; }
    if (k + sz > rec.length) { break; }
    if ((sub === 'EDID' || sub === 'MODL') && sz > 1) { got[sub] = rec.toString('latin1', k, k + sz - 1); }
    else if (sub === 'OBND' && sz >= 12) {
      got.OBND = [0, 1, 2, 3, 4, 5].map(function (i) { return rec.readInt16LE(k + i * 2); });
    }
    k += sz;
  }
  return got;
}

// ------------------------------------------------ the first walk: the bases
// 'local:file' (as descOf names it, lower case) -> the base's row.
const tents = {};
const here = { file: '', masters: [] };

function walkBases(b, start, end) {
  let j = start;
  while (j + 24 <= end) {
    const type = b.toString('ascii', j, j + 4);
    const dataSize = b.readUInt32LE(j + 4);
    if (type === 'GRUP') {
      if (dataSize < 24) { return; }
      // Only the top group of statics holds bases of this kind.
      const label = b.toString('ascii', j + 8, j + 12);
      const groupType = b.readUInt32LE(j + 12);
      if (groupType !== 0 || label === 'STAT') { walkBases(b, j + 24, Math.min(j + dataSize, end)); }
      j += dataSize;
      continue;
    }
    if (type === 'STAT') {
      const flags = b.readUInt32LE(j + 8);
      const rec = recordBytes(b, j, flags, dataSize);
      if (rec) {
        const s = baseSubs(rec);
        const needle = TENT_NEEDLES.filter(function (p) { return s.EDID.toLowerCase().indexOf(p.toLowerCase()) === 0; })[0];
        const key = descOf(b.readUInt32LE(j + 12), here.masters, here.file).toLowerCase();
        if (needle) {
          // The last plugin's copy decides the box, as in the game.
          tents[key] = { base: descOf(b.readUInt32LE(j + 12), here.masters, here.file), edid: s.EDID,
                         modl: s.MODL, needle: needle, box: s.OBND, from: here.file, placed: 0 };
        } else if (tents[key]) {
          // A later plugin made it something else.
          delete tents[key];
        }
      }
    }
    j += 24 + dataSize;
  }
}

const bytes = {};
for (const pl of PLUGINS) {
  const p = pluginPath(DATA, pl);
  const b = fs.readFileSync(p);
  if (b.toString('ascii', 0, 4) !== 'TES4') { fail('not a plugin: ' + p); continue; }
  bytes[pl] = b;
  here.file = pl;
  here.masters = mastersOf(b);
  walkBases(b, 24 + b.readUInt32LE(4), b.length);
}

const rows = Object.keys(tents).sort().map(function (k) { return tents[k]; });
for (const needle of TENT_NEEDLES) {
  if (!rows.some(function (r) { return r.needle === needle; })) { fail('nothing matched the tent needle ' + needle); }
}
for (const r of rows) {
  const x = r.box;
  if (!x || !(x[3] > x[0] && x[4] > x[1] && x[5] > x[2])) {
    fail('the tent ' + r.edid + ' (' + r.base + ') has no box: OBND ' + JSON.stringify(x));
  }
}

// ------------------------------------- the second walk: where each is placed
// The engine's own reasons to leave a reference out (AttachEspmRecord).
const REF_DELETED = 0x20;
const REF_DISABLED = 0x800;

function refSubs(rec) {
  const got = { NAME: null, DATA: null, ROT: null, XSCL: null };
  let k = 0, over = 0;
  while (k + 6 <= rec.length) {
    const sub = rec.toString('ascii', k, k + 4);
    let sz = rec.readUInt16LE(k + 4);
    k += 6;
    if (over > 0) { sz = over; over = 0; }
    if (sub === 'XXXX') { over = rec.readUInt32LE(k); k += sz; continue; }
    if (k + sz > rec.length) { break; }
    if (sub === 'NAME' && sz >= 4) { got.NAME = rec.readUInt32LE(k); }
    else if (sub === 'DATA' && sz >= 12) {
      got.DATA = [rec.readFloatLE(k), rec.readFloatLE(k + 4), rec.readFloatLE(k + 8)];
      got.ROT = sz >= 24 ? [rec.readFloatLE(k + 12), rec.readFloatLE(k + 16), rec.readFloatLE(k + 20)] : [0, 0, 0];
    }
    else if (sub === 'XSCL' && sz >= 4) { got.XSCL = rec.readFloatLE(k); }
    k += sz;
  }
  return got;
}

// reference desc -> [place, x, y, z, rx, ry, rz, scale, base key]
const spots = {};
let refsRead = 0;

function walkRefs(b, start, end, masters, self, world, cell) {
  let j = start;
  while (j + 24 <= end) {
    const type = b.toString('ascii', j, j + 4);
    const dataSize = b.readUInt32LE(j + 4);
    if (type === 'GRUP') {
      if (dataSize < 24) { return; }
      const label = b.toString('ascii', j + 8, j + 12);
      const groupType = b.readUInt32LE(j + 12);
      const id = b.readUInt32LE(j + 8);
      // Only the cells and the worldspaces hold references.
      if (groupType !== 0 || label === 'CELL' || label === 'WRLD') {
        let w = world, c = cell;
        if (groupType === 1) { w = descOf(id, masters, self); }
        if (groupType === 6 || groupType === 8 || groupType === 9 || groupType === 10) { c = descOf(id, masters, self); }
        walkRefs(b, j + 24, Math.min(j + dataSize, end), masters, self, w, c);
      }
      j += dataSize;
      continue;
    }
    if (type === 'REFR') {
      refsRead++;
      const flags = b.readUInt32LE(j + 8);
      const key = descOf(b.readUInt32LE(j + 12), masters, self);
      const rec = recordBytes(b, j, flags, dataSize);
      if (rec) {
        const s = refSubs(rec);
        const baseKey = s.NAME === null ? '' : descOf(s.NAME, masters, self).toLowerCase();
        const place = world || cell;
        if (!baseKey || !tents[baseKey] || !s.DATA || !place || (flags & (REF_DELETED | REF_DISABLED)) ||
            !s.DATA.concat(s.ROT).every(isFinite)) {
          delete spots[key];
        } else {
          const scale = (s.XSCL && isFinite(s.XSCL) && s.XSCL > 0) ? s.XSCL : 1;
          spots[key] = [place, s.DATA[0], s.DATA[1], s.DATA[2], s.ROT[0], s.ROT[1], s.ROT[2], scale, baseKey];
        }
      }
    }
    j += 24 + dataSize;
  }
}

for (const pl of PLUGINS) {
  const b = bytes[pl];
  if (!b) { continue; }
  walkRefs(b, 24 + b.readUInt32LE(4), b.length, mastersOf(b), pl, '', '');
}

const r1 = function (v) { return Math.round(v * 10) / 10; };
const r3 = function (v) { return Math.round(v * 1000) / 1000; };
const byPlace = {};
let spotCount = 0;
Object.keys(spots).forEach(function (k) {
  const s = spots[k];
  const t = tents[s[8]];
  t.placed++;
  (byPlace[s[0]] = byPlace[s[0]] || []).push(
    [r1(s[1]), r1(s[2]), r1(s[3]), r3(s[4]), r3(s[5]), r3(s[6]), Math.round(s[7] * 100) / 100].concat(t.box));
  spotCount++;
});
const placed = {};
Object.keys(byPlace).sort().forEach(function (p) {
  placed[p] = byPlace[p].sort(function (a, b) {
    for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { return a[i] - b[i]; } }
    return 0;
  });
});
if (!spotCount) { fail('no placed reference of any tent was found, so REFR NAME is not being read'); }

console.log(PLUGINS.length + ' plugins in the order');
console.log(rows.length + ' tent records, ' + refsRead + ' placed references read, ' + spotCount +
            ' of them tents, in ' + Object.keys(placed).length + ' cells and worldspaces');
rows.forEach(function (r) {
  console.log('  ' + String(r.placed).padStart(5) + '  ' + r.edid.padEnd(34) + r.base + '  box ' + JSON.stringify(r.box));
});

if (process.exitCode === 1) {
  console.error('nothing written');
} else {
  const doc = {
    builtFrom: PLUGINS,
    rule: 'a static whose editor id begins one of ' + TENT_NEEDLES.join(', ') +
          '; its box is the record\'s OBND, the last plugin\'s copy.',
    tents: rows.map(function (r) {
      return { base: r.base, edid: r.edid, modl: r.modl, box: r.box, from: r.from, placed: r.placed };
    }),
    placed: spotCount
  };
  fs.writeFileSync(OUT, JSON.stringify(doc, null, 2) + '\n');
  console.log('wrote ' + OUT);
  const changed = TABLES.write('TENT_SPOTS', { items: placed }, TABLES_DIR || undefined);
  console.log((changed ? 'wrote ' : 'already current: ') + spotCount + ' tents in ' +
              TABLES.file('TENT_SPOTS', TABLES_DIR || undefined));
}
