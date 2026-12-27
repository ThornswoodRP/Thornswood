// test-4940-fire-spots.js
//
// #4722, #4940: the server measures the fire itself. scripts/dev/Build-FireTable.js
// writes the gamemode's FIRE_SPOTS table, every placed reference of a lit fire
// base under the cell or worldspace the server names it by, and this runs it
// over a small Data folder made here: the five masters, written by this file,
// with fire bases, one of every craft heat, and placed references in an
// interior cell and in a worldspace.
//
// Checks:
//   1. A flame placed in an interior cell is a spot of that cell, at its
//      position and scale, kind 0; a forge placed in a worldspace's exterior
//      cell is a spot of the worldspace, kind 1.
//   2. The last plugin to touch a reference decides it: an override moves it,
//      one that deletes it or starts it disabled takes it out, and one that
//      puts another base on it takes it out. A later plugin's own reference
//      of a master's fire base is a spot of the master's cell.
//   3. A reference of a base that is out (an Off model) or no fire at all is
//      no spot.
//   4. The table carries the client's reach and catch (300 and 90), and
//      nothing is written outside the folders named.
//   5. #7483: a forge whose model draws its fire away from the smith's spot
//      adds that fire as a flame, turned and scaled with the reference; the
//      smith's spot stays a working heat, and fires.json says where the
//      model's fire is.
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
function floats(list) { const b = Buffer.alloc(list.length * 4); list.forEach(function (v, i) { b.writeFloatLE(v, i * 4); }); return b; }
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
function base(type, id, edid, modl) { return record(type, id, 0, [sub('EDID', z(edid)), sub('MODL', z(modl))]); }
function refr(id, flags, baseId, pos, scale, rot) {
  const s = [sub('NAME', u32(baseId))];
  if (scale !== undefined) { s.push(sub('XSCL', floats([scale]))); }
  s.push(sub('DATA', floats(pos.concat(rot || [0, 0, 0]))));
  return record('REFR', id, flags, s);
}
// An interior cell and its temporary references.
function interior(cellId, refs) {
  return group('CELL', 0, [group(0, 2, [group(0, 3, [
    record('CELL', cellId, 0, [sub('EDID', z('Room' + cellId.toString(16)))]),
    group(cellId, 6, [group(cellId, 9, refs)])
  ])])]);
}
// A worldspace, one exterior cell in it, and that cell's references.
function exterior(worldId, cellId, refs, withWorld) {
  return group('WRLD', 0, (withWorld ? [record('WRLD', worldId, 0, [sub('EDID', z('World'))])] : []).concat([
    group(worldId, 1, [group(0, 4, [group(0, 5, [
      record('CELL', cellId, 0, []),
      group(cellId, 6, [group(cellId, 9, refs)])
    ])])])
  ]));
}

// Skyrim.esm's own ids.
const FLAME = 0x13b40, OUT = 0x35f4b, ROCK = 0x999;
const CRAFT = ['CraftingBlackSmithForge', 'CraftingSmelterMarker', 'CraftingBlacksmithForgeSTATIC',
  'CraftingCookingFireSpit', 'DLC1DawnguardCraftingBlackSmithForge', 'DLC2CraftingBlackSmithForge',
  'DLC2CraftingBlackSmithSkaalForge', 'CraftingNKPBlackSmithForge', 'ThornswoodCraftingCharcoalKilnMarker'];
const FORGE = 0x20000;
// A skyforge, whose model draws its fire 177 units in front of the smith.
const SKYFORGE = 0x20100;
const ROOM = 0x100, WORLD = 0x3c, OUTSIDE = 0x300;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4940-'));
try {
  const data = path.join(tmp, 'Data');
  const tables = path.join(tmp, 'tables');
  fs.mkdirSync(data);
  fs.mkdirSync(tables);
  fs.writeFileSync(path.join(data, 'Skyrim.esm'), plugin([], [
    group('MSTT', 0, [base('MSTT', FLAME, 'FXFire01', 'Effects\\FXFire01.nif')]),
    group('STAT', 0, [base('STAT', OUT, 'Campfire01Off', 'Clutter\\WoodFires\\Campfire01Off.nif'),
                      base('STAT', ROCK, 'RockPile01', 'Landscape\\Rocks\\RockPile01.nif')]),
    group('FURN', 0, CRAFT.map(function (e, i) { return base('FURN', FORGE + i, e, 'Furniture\\' + e + '.nif'); })
      .concat([base('FURN', 0x1010b3, 'CraftingCookingPotSm','Furniture\\SmallCookingPot.nif'),base('FURN', SKYFORGE, 'CraftingBlackSmithForgeSkyforge', 'Furniture\\BlackSmithingSkyforgeMarker.nif')])),
    interior(ROOM, [
      refr(0x200, 0, FLAME, [10, 20, 30], 0.5),       // moved by Update.esm
      refr(0x208, 0, 0x1010b3, [44,45,46]), // measured pot, separate from heat
      refr(0x201, 0, ROCK, [0, 0, 0]),                 // no fire
      refr(0x206, 0, OUT, [5, 5, 5]),                  // a fire that is out
      refr(0x205, 0, FLAME, [40, 40, 40])              // given a rock by Update.esm
    ]),
    exterior(WORLD, OUTSIDE, [
      refr(0x202, 0, FLAME, [1000, 2000, -50]),        // deleted by Update.esm
      refr(0x203, 0x800, FLAME, [1100, 2000, -50]),    // starts disabled
      refr(0x204, 0, FORGE, [5000.04, 5000, 0]),       // a forge in the open
      refr(0x207, 0, SKYFORGE, [6000, 6000, 10], 2, [0, 0, Math.PI / 2])   // turned a quarter, drawn twice as large
    ], true)
  ]));
  fs.writeFileSync(path.join(data, 'Update.esm'), plugin(['Skyrim.esm'], [
    interior(ROOM, [refr(0x200, 0, FLAME, [11, 21, 31], 0.5), refr(0x205, 0, ROCK, [40, 40, 40])]),
    exterior(WORLD, OUTSIDE, [refr(0x202, 0x20, FLAME, [1000, 2000, -50])], false)
  ]));
  // Dawnguard's own reference (index 1, its own) of Skyrim's flame, in Skyrim's room.
  fs.writeFileSync(path.join(data, 'Dawnguard.esm'), plugin(['Skyrim.esm'], [
    interior(ROOM, [refr(0x01000500, 0, FLAME, [-7, -8, 9], 2)])
  ]));
  fs.writeFileSync(path.join(data, 'HearthFires.esm'), plugin(['Skyrim.esm'], []));
  fs.writeFileSync(path.join(data, 'Dragonborn.esm'), plugin(['Skyrim.esm'], []));
  const pluginsTxt = path.join(tmp, 'plugins.txt');
  fs.writeFileSync(pluginsTxt, '# none past the masters\r\n');
  const out = path.join(tmp, 'fires.json');

  const r = cp.spawnSync(process.execPath, [path.join(REPO, 'scripts', 'dev', 'Build-FireTable.js'),
    '--data', data, '--plugins', pluginsTxt, '--out', out, '--tables', tables], { encoding: 'utf8', timeout: 120000 });
  const said = String(r.stdout || '') + String(r.stderr || '');
  yes('the builder runs to the end over the made folder (exit ' + r.status + ')', r.status === 0);
  if (r.status !== 0) { console.log(said.split('\n').slice(-12).join('\n')); }
  const file = path.join(tables, 'FIRE_SPOTS.json');
  yes('it writes FIRE_SPOTS into the folder named', fs.existsSync(file));
  const t = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { items: {} };
  const items = t.items || {};

  // 1
  const room = items['100:Skyrim.esm'] || [];
  yes('1a the flame in the room is a spot of the room, where Update.esm moved it, at its scale, a flame',
    room.some(function (s) { return JSON.stringify(s) === JSON.stringify([11, 21, 31, 0.5, 0]); }));
  const world = items['3c:Skyrim.esm'] || [];
  yes('1b the forge in the open is a spot of the worldspace, kind 1 (a working heat)',
    world.some(function (s) { return JSON.stringify(s) === JSON.stringify([5000, 5000, 0, 1, 1]); }));
  yes('1c the actual cooking pot is measured separately from warmth', JSON.stringify(t.cookingPots['100:Skyrim.esm'])===JSON.stringify([[44,45,46]]));
  // 2
  yes('2a the moved flame is not also where it was', !room.some(function (s) { return s[0] === 10; }));
  yes('2b Dawnguard\'s own flame stands in Skyrim\'s room, at scale 2',
    room.some(function (s) { return JSON.stringify(s) === JSON.stringify([-7, -8, 9, 2, 0]); }));
  yes('2c a deleted and a disabled flame are no spots, and a flame given a rock is none',
    !(items['3c:Skyrim.esm'] || []).some(function (s) { return s[0] === 1000 || s[0] === 1100; }) &&
    !room.some(function (s) { return s[0] === 40; }));
  // 3
  yes('3 a fire that is out and a rock are no spots, so the room holds exactly two',
    room.length === 2 && !room.some(function (s) { return s[0] === 5 || s[0] === 0; }));
  // 4
  yes('4a the table carries the client\'s reach and catch', t.reach === 300 && t.inside === 90);
  yes('4b the places are the server\'s descriptors, and nothing else is in the table',
    JSON.stringify(Object.keys(items)) === JSON.stringify(['100:Skyrim.esm', '3c:Skyrim.esm']));
  yes('4c it wrote only fires.json and the one table', fs.existsSync(out) &&
    JSON.stringify(fs.readdirSync(tables)) === JSON.stringify(['FIRE_SPOTS.json']));
  const doc = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
  yes('4d fires.json counts the spots, the skyforge\'s fire among them', doc.placed === 5 && doc.stationFires === 1);
  // 5
  const row = (doc.fires || []).filter(function (f) { return f.edid === 'CraftingBlackSmithForgeSkyforge'; })[0] || {};
  yes('5a fires.json gives the skyforge the fire its model draws (' + JSON.stringify(row.fire) + ')',
    JSON.stringify(row.fire) === JSON.stringify([-2.5, 177.2, 7.7, 0.63]));
  yes('5b a forge whose model draws no fire of its own gets none',
    (doc.fires || []).filter(function (f) { return f.kind === 'craft' && f.edid !== 'CraftingBlackSmithForgeSkyforge'; })
      .every(function (f) { return f.fire === undefined; }));
  yes('5c the smith\'s spot at the skyforge stays a working heat, at its scale',
    world.some(function (s) { return JSON.stringify(s) === JSON.stringify([6000, 6000, 10, 2, 1]); }));
  // Turned a quarter about z, +x goes to -y and +y to +x: the model's
  // (-2.5, 177.2, 7.7) at scale 2 is (354.4, 5, 15.4) from the marker, and
  // the fire's size, 0.63, is drawn twice as large too.
  const want = [6354.4, 6005, 25.4, 1.26, 0];
  yes('5d its fire is a flame of the worldspace where the model draws it, turned and scaled (' + JSON.stringify(want) + ')',
    world.some(function (s) { return JSON.stringify(s) === JSON.stringify(want); }));
  yes('5e and the worldspace holds those three spots and no more', world.length === 3);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
