// test-6479-tent-spots.js
//
// #6479: a tent shelters you from the wind and from what falls. Patrick, 7
// December 2026, yes to "wind makes it colder, and a wall or a tent gives
// shelter from it". scripts/dev/Build-TentTable.js writes the gamemode's
// TENT_SPOTS table, every placed tent under the cell or worldspace the server
// names it by, with the box its model fills, and this runs it over a small
// Data folder made here: the five masters, written by this file, with one
// static of each tent family, a tentacle that is no tent, and placed
// references in an interior cell and in a worldspace.
//
// Checks:
//   1. A tent placed in a worldspace's exterior cell is a spot of the
//      worldspace: its position, its turn, its scale and its record's box.
//   2. The last plugin to touch a reference decides it: an override moves it,
//      one that deletes it or starts it disabled takes it out, one that puts
//      another base on it takes it out. A later plugin's own reference of a
//      master's tent is a spot of the master's cell. A later plugin's copy of
//      a tent record gives its box.
//   3. A tentacle and a rock are no tents.
//   4. tents.json names each family's record and how many are placed, and
//      nothing is written outside the folders named.
//   5. A tent family with no record at all fails the build, and so does a
//      tent with no box, and neither writes anything.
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
function shorts(list) { const b = Buffer.alloc(list.length * 2); list.forEach(function (v, i) { b.writeInt16LE(v, i * 2); }); return b; }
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
function stat(id, edid, modl, box) {
  const s = [sub('EDID', z(edid))];
  if (box) { s.push(sub('OBND', shorts(box))); }
  s.push(sub('MODL', z(modl)));
  return record('STAT', id, 0, s);
}
function refr(id, flags, baseId, pos, scale, rot) {
  const s = [sub('NAME', u32(baseId))];
  if (scale !== undefined) { s.push(sub('XSCL', floats([scale]))); }
  s.push(sub('DATA', floats(pos.concat(rot || [0, 0, 0]))));
  return record('REFR', id, flags, s);
}
function interior(cellId, refs) {
  return group('CELL', 0, [group(0, 2, [group(0, 3, [
    record('CELL', cellId, 0, [sub('EDID', z('Room' + cellId.toString(16)))]),
    group(cellId, 6, [group(cellId, 9, refs)])
  ])])]);
}
function exterior(worldId, cellId, refs, withWorld) {
  return group('WRLD', 0, (withWorld ? [record('WRLD', worldId, 0, [sub('EDID', z('World'))])] : []).concat([
    group(worldId, 1, [group(0, 4, [group(0, 5, [
      record('CELL', cellId, 0, []),
      group(cellId, 6, [group(cellId, 9, refs)])
    ])])])
  ]));
}

// Skyrim.esm's own ids, and the boxes read off One on 7 December.
const SMALL = 0x800e2, IMPERIAL = 0x800dc, FALMER = 0x6ae7f, CHIEF = 0x37de, RIEKLING = 0x18475;
const TENTACLE = 0x24743, ROCK = 0x999, ASH_NOR = 0x3a1a0, ASH_IMPERIAL = 0x3a1a1;
const SMALL_BOX = [-133, -131, -20, 136, 137, 161];
const IMPERIAL_BOX = [-164, -109, -4, 164, 109, 183];
const ROOM = 0x100, WORLD = 0x3c, OUTSIDE = 0x300;

function made(data, opts) {
  opts = opts || {};
  const statics = [
    stat(SMALL, 'NorTentSmall', 'Architecture\\Tents\\SmallNordicTent01.nif', opts.noBox ? null : SMALL_BOX),
    stat(IMPERIAL, 'ImperialTentSmall', 'Architecture\\Tents\\SmallImperialTent.nif', [-100, -100, 0, 100, 100, 100]),
    stat(FALMER, 'FalmerTentLarge', 'Architecture\\Falmer Hut\\LargeHut.nif', [-246, -231, -7, 246, 237, 396]),
    stat(TENTACLE, 'DLC2ApocTenticlePatchFar', 'DLC02\\Dungeons\\Apocrypha\\Clutter\\DLC2ApocTenticlePatchFar.nif', [-2565, -4021, -13, 3231, 1158, 457]),
    stat(ROCK, 'RockPile01', 'Landscape\\Rocks\\RockPile01.nif', [-10, -10, 0, 10, 10, 10])
  ];
  if (!opts.noChief) { statics.push(stat(CHIEF, 'FalmerChiefTentCharus', 'DLC01\\Architecture\\FalmerHuts\\FalmerChiefTentCharus.nif', [-318, -258, -1, 318, 220, 555])); }
  statics.push(stat(RIEKLING, 'DLC2RieklingTent02', 'DLC02\\Architecture\\Riekling\\DLC2RieklingTent02.nif', [-104, -92, -10, 104, 92, 155]));
  // Dragonborn's ash-covered tents, whose editor ids begin DLC2.
  statics.push(stat(ASH_NOR, 'DLC2NorTentSmallASH', 'Architecture\\Tents\\SmallNordicTent01.nif', SMALL_BOX));
  statics.push(stat(ASH_IMPERIAL, 'DLC2ImperialTentSmallASH', 'Architecture\\Tents\\SmallImperialTent.nif', IMPERIAL_BOX));
  fs.writeFileSync(path.join(data, 'Skyrim.esm'), plugin([], [
    group('STAT', 0, statics),
    interior(ROOM, [
      refr(0x200, 0, FALMER, [10, 20, 30]),            // moved by Update.esm
      refr(0x201, 0, ROCK, [0, 0, 0]),                 // no tent
      refr(0x205, 0, SMALL, [40, 40, 40])              // given a rock by Update.esm
    ]),
    exterior(WORLD, OUTSIDE, [
      refr(0x202, 0, SMALL, [1000, 2000, -50]),        // deleted by Update.esm
      refr(0x203, 0x800, SMALL, [1100, 2000, -50]),    // starts disabled
      refr(0x204, 0, SMALL, [5000.04, 5000, 0], 1.5, [0, 0, Math.PI / 2]),   // turned a quarter, half again as large
      refr(0x206, 0, TENTACLE, [7000, 7000, 0]),       // a tentacle, no tent
      refr(0x207, 0, IMPERIAL, [9000, 9000, 0]),       // Update.esm gives its record a new box
      refr(0x208, 0, ASH_NOR, [11000, 11000, 0])       // an ash tent
    ], true)
  ]));
  fs.writeFileSync(path.join(data, 'Update.esm'), plugin(['Skyrim.esm'], [
    group('STAT', 0, [stat(IMPERIAL, 'ImperialTentSmall', 'Architecture\\Tents\\SmallImperialTent.nif', IMPERIAL_BOX)]),
    interior(ROOM, [refr(0x200, 0, FALMER, [11, 21, 31]), refr(0x205, 0, ROCK, [40, 40, 40])]),
    exterior(WORLD, OUTSIDE, [refr(0x202, 0x20, SMALL, [1000, 2000, -50])], false)
  ]));
  // Dawnguard's own reference (index 1, its own) of Skyrim's Riekling tent, in Skyrim's room.
  fs.writeFileSync(path.join(data, 'Dawnguard.esm'), plugin(['Skyrim.esm'], [
    interior(ROOM, [refr(0x01000500, 0, RIEKLING, [-7, -8, 9], 2)])
  ]));
  fs.writeFileSync(path.join(data, 'HearthFires.esm'), plugin(['Skyrim.esm'], []));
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
  const out = path.join(dir, 'tents.json');
  const r = cp.spawnSync(process.execPath, [path.join(REPO, 'scripts', 'dev', 'Build-TentTable.js'),
    '--data', data, '--plugins', pluginsTxt, '--out', out, '--tables', tables], { encoding: 'utf8', timeout: 120000 });
  return { r: r, said: String(r.stdout || '') + String(r.stderr || ''), out: out, tables: tables };
}

const same = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-6479-tents-'));
try {
  const b = build(tmp, 'whole');
  yes('the builder runs to the end over the made folder (exit ' + b.r.status + ')', b.r.status === 0);
  if (b.r.status !== 0) { console.log(b.said.split('\n').slice(-12).join('\n')); }
  const file = path.join(b.tables, 'TENT_SPOTS.json');
  yes('it writes TENT_SPOTS into the folder named', fs.existsSync(file));
  const t = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { items: {} };
  const items = t.items || {};
  const world = items['3c:Skyrim.esm'] || [];
  const room = items['100:Skyrim.esm'] || [];

  // 1
  const turned = [5000, 5000, 0, 0, 0, 1.571, 1.5].concat(SMALL_BOX);
  yes('1 the turned tent in the open is a spot of the worldspace, with its turn, scale and box (' + JSON.stringify(turned) + ')',
    world.some(function (s) { return same(s, turned); }));
  // 2
  yes('2a the moved Falmer hut stands where Update.esm moved it, with its box',
    room.some(function (s) { return same(s, [11, 21, 31, 0, 0, 0, 1, -246, -231, -7, 246, 237, 396]); }) &&
    !room.some(function (s) { return s[0] === 10; }));
  yes('2b a deleted and a disabled tent are no spots, and a tent given a rock is none',
    !world.some(function (s) { return s[0] === 1000 || s[0] === 1100; }) && !room.some(function (s) { return s[0] === 40; }));
  yes('2c Dawnguard\'s own Riekling tent stands in Skyrim\'s room, at scale 2',
    room.some(function (s) { return same(s, [-7, -8, 9, 0, 0, 0, 2, -104, -92, -10, 104, 92, 155]); }));
  yes('2d the Imperial tent takes the box Update.esm\'s copy of its record gives',
    world.some(function (s) { return same(s, [9000, 9000, 0, 0, 0, 0, 1].concat(IMPERIAL_BOX)); }));
  // 3
  yes('3 the tentacle and the rock are no tents: the worldspace holds three spots and the room two',
    world.length === 3 && room.length === 2 && !world.some(function (s) { return s[0] === 7000; }));
  yes('3b an ash-covered tent, whose editor id begins DLC2, is a tent',
    world.some(function (s) { return same(s, [11000, 11000, 0, 0, 0, 0, 1].concat(SMALL_BOX)); }));
  // 4
  yes('4a the places are the server\'s descriptors, and nothing else is in the table',
    same(Object.keys(items), ['100:Skyrim.esm', '3c:Skyrim.esm']) && same(Object.keys(t), ['items']));
  yes('4b it wrote only tents.json and the one table', fs.existsSync(b.out) &&
    same(fs.readdirSync(b.tables), ['TENT_SPOTS.json']));
  const doc = fs.existsSync(b.out) ? JSON.parse(fs.readFileSync(b.out, 'utf8')) : {};
  const named = (doc.tents || []).map(function (r) { return r.edid; }).sort();
  yes('4c tents.json names the seven families\' records and no other (' + named.join(', ') + ')',
    same(named, ['DLC2ImperialTentSmallASH', 'DLC2NorTentSmallASH', 'DLC2RieklingTent02', 'FalmerChiefTentCharus',
      'FalmerTentLarge', 'ImperialTentSmall', 'NorTentSmall']));
  const small = (doc.tents || []).filter(function (r) { return r.edid === 'NorTentSmall'; })[0] || {};
  yes('4d it counts the placed spots, one small Nordic tent among them', doc.placed === 5 && small.placed === 1);

  // 5
  const noChief = build(tmp, 'no-chief', { noChief: true });
  yes('5a a tent family with no record fails the build and names it',
    noChief.r.status === 1 && /nothing matched the tent needle FalmerChiefTent/.test(noChief.said) &&
    !fs.existsSync(noChief.out) && fs.readdirSync(noChief.tables).length === 0);
  const noBox = build(tmp, 'no-box', { noBox: true });
  yes('5b a tent with no box fails the build and names it',
    noBox.r.status === 1 && /the tent NorTentSmall .* has no box/.test(noBox.said) &&
    !fs.existsSync(noBox.out) && fs.readdirSync(noBox.tables).length === 0);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
