// test-8168-dry-rooms.js
//
// #8168: a room whose record has no water never reads as wading.
//
// WHAT WAS MEASURED. A tester's Main session on 3 Dec 2026 stood on the floor
// of The Winking Skeever (CELL 16a0e in Skyrim.esm) and the place tick said
// "standing in shallow" every few seconds, its line reading "water level 0,
// feet at 0, so 0 deep, wading". The cell's DATA is 0x00a1 (Interior, Public,
// Show Sky) in all ten plugins of that load order that edit it, so no Has
// Water flag (0x0002), but its XCLW is 0, and getWaterLevel answers XCLW
// whether or not the room has water. The floor is at z 0, so a foot a hair
// under 0 counted as water over the feet.
//
// So Build-WaterTable.js writes WET_ROOMS, every interior whose winning record
// has the flag, and the front plugin takes a room's plane only when the room
// is in it. This runs the real builder over a small load order made here, and
// the real lookup out of the front plugin over a stand-in of Skyrim Platform.
//
// Nothing outside a temporary folder is written.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const REPO = path.join(__dirname, '..', '..');
const FRONT_FILE = process.env.FRONT || path.join(REPO, 'game', 'plugins', 'thornswood-front.js');
const FRONT = fs.readFileSync(FRONT_FILE, 'utf8').split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------------ plugin bytes --
function sub(type, data) {
  const h = Buffer.alloc(6);
  h.write(type, 0, 'ascii');
  h.writeUInt16LE(data.length, 4);
  return Buffer.concat([h, data]);
}
function zs(text) { return Buffer.from(text + '\0', 'latin1'); }
function u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0, 0); return b; }
function f32(v) { const b = Buffer.alloc(4); b.writeFloatLE(v, 0); return b; }
function u16s(vals) { const b = Buffer.alloc(vals.length * 2); vals.forEach((v, i) => b.writeInt16LE(v, i * 2)); return b; }
function record(type, formId, subs) {
  const data = Buffer.concat(subs);
  const h = Buffer.alloc(24);
  h.write(type, 0, 'ascii');
  h.writeUInt32LE(data.length, 4);
  h.writeUInt32LE(formId >>> 0, 12);
  return Buffer.concat([h, data]);
}
function group(label, type, children) {
  const data = Buffer.concat(children);
  const h = Buffer.alloc(24);
  h.write('GRUP', 0, 'ascii');
  h.writeUInt32LE(24 + data.length, 4);
  if (typeof label === 'string') { h.write(label, 8, 'ascii'); } else { h.writeUInt32LE(label, 8); }
  h.writeUInt32LE(type, 12);
  return Buffer.concat([h, data]);
}
function plugin(masters, groups) {
  const hedr = Buffer.alloc(12);
  hedr.writeFloatLE(1.7, 0);
  const head = Buffer.concat([sub('HEDR', hedr)].concat(masters.map((m) => Buffer.concat([sub('MAST', zs(m)), sub('DATA', Buffer.alloc(8))]))));
  return Buffer.concat([record('TES4', 0, [head])].concat(groups));
}
function cell(formId, edid, flags, xclw) {
  const subs = [sub('EDID', zs(edid)), sub('DATA', Buffer.from([flags & 0xff, (flags >> 8) & 0xff]))];
  if (xclw !== undefined) { subs.push(sub('XCLW', f32(xclw))); }
  return record('CELL', formId, subs);
}
function cells(list) { return group('CELL', 0, [group(0, 2, [group(0, 3, list)])]); }

// The Winking Skeever exactly as its records are: 0x00a1, XCLW 0. A cave
// with water, and a room dry in Skyrim.esm that a later plugin makes wet.
function skyrim(skeeverFlags) {
  return plugin([], [
    group('WATR', 0, [record('WATR', 0x100, [sub('EDID', zs('DefaultWater'))])]),
    group('ACTI', 0, [record('ACTI', 0x200, [sub('EDID', zs('PoolWater')), sub('OBND', u16s([-512, -512, 0, 512, 512, 0])), sub('WNAM', u32(0x100))])]),
    cells([cell(0x16a0e, 'SolitudeWinkingSkeever', skeeverFlags, 0),
           cell(0x1234, 'WetCave', 0x0003, -40),
           cell(0x1235, 'DryThenWet', 0x0001, 0)]),
    group('WRLD', 0, [record('WRLD', 0x3c, [sub('EDID', zs('Tamriel')), sub('NAM2', u32(0x100))])])
  ]);
}
function onOne() {
  return plugin(['Skyrim.esm'], [cells([
    cell(0x00001235, 'DryThenWet', 0x0003, 0),
    cell(0x01000800, 'OwnWetRoom', 0x0003, 0),
    cell(0x01000801, 'OwnDryRoom', 0x0001, 0)
  ])]);
}

// A copy of the builder and what it requires, so the tables it installs land
// in the temporary folder and not in this checkout.
function lay(root, skeeverFlags) {
  const dev = path.join(root, 'scripts', 'dev');
  fs.mkdirSync(dev, { recursive: true });
  for (const f of ['Build-WaterTable.js', 'OwnPlugins.js', 'GamemodeTables.js', 'ClientTables.js']) {
    fs.copyFileSync(path.join(REPO, 'scripts', 'dev', f), path.join(dev, f));
  }
  fs.mkdirSync(path.join(root, 'game', 'gamemode-tables'), { recursive: true });
  fs.mkdirSync(path.join(root, 'game', 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(root, 'game', 'data'), { recursive: true });
  const data = path.join(root, 'Data');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'Skyrim.esm'), skyrim(skeeverFlags));
  for (const m of ['Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']) { fs.writeFileSync(path.join(data, m), plugin([], [])); }
  fs.writeFileSync(path.join(data, 'On One.esp'), onOne());
  const txt = path.join(root, 'plugins.txt');
  fs.writeFileSync(txt, '*On One.esp\r\n');
  const r = cp.spawnSync(process.execPath, [path.join(dev, 'Build-WaterTable.js'), '--data', data, '--plugins', txt], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || ''), table: path.join(root, 'game', 'plugins', 'thornswood-table-wet-rooms.js'), dev: dev };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-8168-'));
try {
  // --------------------------------------------------------- 1. the builder
  const good = lay(path.join(tmp, 'good'), 0x00a1);
  yes('the builder reads the small load order and stops on nothing (exit ' + good.code + ')', good.code === 0);
  if (good.code !== 0) { console.log(good.out.split('\n').slice(-10).join('\n')); }
  yes('it says how many rooms there are and how many have water', good.out.indexOf('interiors: 5, 3 of them with water in their record') >= 0);
  let rows = null;
  try { rows = require(path.join(good.dev, 'ClientTables.js')).read('WET_ROOMS', path.dirname(good.table)); } catch (e) { rows = null; }
  yes('it writes the client table WET_ROOMS (' + JSON.stringify(rows) + ')', Array.isArray(rows));
  const has = (p, id) => (rows || []).some((r) => r[0] === p && r[1] === id);
  yes('The Winking Skeever, 0x00a1 with XCLW 0, is not a room with water', !has('Skyrim.esm', 0x16a0e));
  yes('a room with the Has Water flag is', has('Skyrim.esm', 0x1234));
  yes('a room is what its winning record says: dry in Skyrim.esm, wet in the plugin after it', has('Skyrim.esm', 0x1235));
  yes('a plugin\'s own room is named by that plugin', has('On One.esp', 0x800) && !has('On One.esp', 0x801));
  yes('the rows are [plugin, local id] and nothing else', (rows || []).length === 3 && rows.every((r) => r.length === 2));

  const bad = lay(path.join(tmp, 'bad'), 0x00a3);
  yes('a load order where The Winking Skeever reads wet stops the build, by name (exit ' + bad.code + ')',
      bad.code === 1 && bad.out.indexOf('The Winking Skeever (16a0e) reads as a room with water') >= 0);
  yes('and writes no table', !fs.existsSync(bad.table));

  // ------------------------------------------------- 2. the front plugin
  function lift(name) {
    const f = FRONT.indexOf('  function ' + name + '(');
    if (f < 0) { return null; }
    const b = FRONT.indexOf('\n  }\n', f);
    return b < 0 ? null : FRONT.slice(f, b + 5);
  }
  const key = lift('roomKey');
  const wet = lift('roomHasWater');
  yes('the front plugin has the room lookup', !!key && !!wet);
  yes('it reads the client table WET_ROOMS', /clientTable\('WET_ROOMS'\)/.test(FRONT));
  if (key && wet) {
    const mods = { 0: 'Skyrim.esm', 0x2a: 'On One.esp' };
    let throwOn = -1;
    const sp = { Game: {
      getModName: (i) => { if (i === throwOn) { throw new Error('no mod ' + i); } return mods[i] || ''; },
      getLightModName: (i) => (i === 3 ? 'GourmetTables.esp' : '')
    } };
    const table = [['Skyrim.esm', 0x1234], ['On One.esp', 0x800], ['GourmetTables.esp', 0x801]];
    let asked = 0;
    const api = new Function('sp', 'clientTable',
      'let wetRooms = null; const roomWet = {}; let roomWhy = "";\n' + key + wet +
      '\nreturn { wet: roomHasWater, why: function () { return roomWhy; } };')(sp, (n) => { asked++; return n === 'WET_ROOMS' ? table : []; });
    yes('The Winking Skeever (00016a0e) is a room with no water', api.wet(0x00016a0e) === false);
    yes('a Skyrim.esm room in the table has water', api.wet(0x00001234) === true);
    yes('a plugin\'s room is found by the plugin at its index (2a000800)', api.wet(0x2a000800) === true);
    yes('a light plugin\'s room is found by its light index (fe003801)', api.wet(0xfe003801) === true);
    yes('a made reference (ff...) is never a room with water', api.wet(0xff000123) === false);
    yes('the table is read once', asked === 1);
    throwOn = 0x2b;
    yes('a room whose plugin cannot be named has no water, and says why',
        api.wet(0x2b000001) === false && /could not be named: no mod 43/.test(api.why()));
  }
  // The place tick: indoors, the plane counts only in a room with water, and
  // its line says so; outdoors it counts as it did.
  yes('the place tick asks for the room only indoors', /const wetRoom = !indoors \|\| roomHasWater\(cell\.getFormID\(\)\);/.test(FRONT));
  const gate = FRONT.indexOf('if (!wetRoom) {');
  const wade = FRONT.indexOf('wading = deep > 0 && deep < WADE_DEEP;');
  yes('a dry room is said as one and never reaches the wading sum', gate > 0 && wade > gate &&
      /planeSaid = 'a room with no water in its record'/.test(FRONT.slice(gate, wade)) &&
      /\} else if \(isFinite\(level\)\) \{/.test(FRONT.slice(gate, wade)));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
