'use strict';
/*
  test-7477-new-seams.js

  #7477. Patrick: "We don't have enough ores in the world, many caves and
  mines even have 0 ores". scripts/dev/Measure-NewSeams.js measures where
  new seams go (a Bethesda seam's place on a cave kit piece, put on another
  placement of the same piece), game/data/new-seams.json holds them, and
  scripts/mods/Build-LastPlugin.py (step 10c) places them.

  This runs the measurement on a plugin it writes itself, so it needs no
  game:

    R  the turn it writes back is the turn it read (rot3 and angles); rot3
       is the game's turn, the pinned CommonLib's SetEulerAnglesXYZ, for a
       turn on all three axes; and the seam by Movarth's Lair door (#9521),
       tilted on two axes, keeps its turn in its host's frame when copied
       into a host with another heading
    S  a seam on a kit piece in a cave gives the same seam on the same piece
       turned and moved, in the cave next door that had none, as many as
       the floor of 3, each far enough from the others; the seam's shape is
       read from its editor id and its Ore property
    N  a piece whose place has no navmesh near it gets no seam, and a cave
       no door leads into gets none
    I  measured again with its own table, every seam keeps its id
    T  the committed table, when there is one: ids in a light plugin's own
       range and none twice, every row with its cell, host, template, shape
       and place
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'dev', 'Measure-NewSeams.js');
const m = require(SCRIPT);

let failed = 0, passed = 0;
function check(ok, what, more) {
  if (ok) { passed++; }
  console.log((ok ? 'PASS  ' : 'FAIL  ') + what + (ok || !more ? '' : '\n      ' + more));
  if (!ok) { failed++; }
}

// ------------------------------------------------------------ R
{
  let worst = 0;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 500; i++) {
    const r = [rnd() * 6.28, rnd() * 3 - 1.5, rnd() * 6.28];
    const A = m.rot3(...r), B = m.rot3(...m.angles(A));
    for (let x = 0; x < 3; x++) { for (let y = 0; y < 3; y++) { worst = Math.max(worst, Math.abs(A[x][y] - B[x][y])); } }
  }
  check(worst < 1e-9, 'R  angles() gives back the turn rot3 made, for 500 turns (worst ' + worst.toExponential(1) + ')');
  const R = m.rot3(0, 0, Math.PI / 2);
  check(Math.abs(R[0][1] - 1) < 1e-9, 'R  a heading of a quarter turn turns north to east (clockwise, Skyrim\'s)');

  // CharmedBaryon CommonLibSSE b93280e8, src/RE/N/NiMatrix3.cpp, SetEulerAnglesXYZ,
  // written out entry by entry: the matrix the game takes a model point out by.
  const game = (x, y, z) => {
    const sx = Math.sin(x), cx = Math.cos(x), sy = Math.sin(y), cy = Math.cos(y), sz = Math.sin(z), cz = Math.cos(z);
    return [[cy * cz, cy * sz, -sy],
            [sx * sy * cz - cx * sz, sx * sy * sz + cx * cz, sx * cy],
            [cx * sy * cz + sx * sz, cx * sy * sz - sx * cz, cx * cy]];
  };
  let off = 0;
  for (const r of [[0.5, 0, 0], [0, 0.5, 0], [1.08, 6.08, 2.87], [5.9, 0.3, 4.1]]) {
    const A = m.rot3(...r), G = game(...r);
    for (let x = 0; x < 3; x++) { for (let y = 0; y < 3; y++) { off = Math.max(off, Math.abs(A[x][y] - G[x][y])); } }
  }
  check(off < 1e-9, 'R  rot3 is the game\'s turn for turns on one, two and three axes (worst ' + off.toExponential(1) + ')');

  // The template: the seam 10e09f at (62.03, -11.44, 354.2) degrees in a hall
  // entrance turned 99.8; the copy goes into the same piece turned 270.
  const deg = (v) => v * Math.PI / 180;
  const mm = (A, B) => A.map((row, i) => B[0].map((_, j) => row.reduce((s2, _, k) => s2 + A[i][k] * B[k][j], 0)));
  const T = (A) => A[0].map((_, j) => A.map(r => r[j]));
  const src = m.rot3(deg(62.03), deg(-11.44), deg(354.2)), hs = m.rot3(0, 0, deg(99.8)), hn = m.rot3(0, 0, deg(270));
  const copy = m.rot3(...m.angles(mm(hn, mm(T(hs), src))));
  const inHost = (H, V) => mm(T(H), V);
  let drift = 0;
  const a = inHost(hs, src), b = inHost(hn, copy);
  for (let x = 0; x < 3; x++) { for (let y = 0; y < 3; y++) { drift = Math.max(drift, Math.abs(a[x][y] - b[x][y])); } }
  check(drift < 1e-9, 'R  a seam tilted on two axes keeps its turn in its host\'s frame in a host with another heading');
  const oldTurn = m.rot3(deg(62.03), deg(-11.44), deg(164.41));
  const tr = (A, B) => { const P = mm(T(A), B); return Math.acos(Math.max(-1, Math.min(1, (P[0][0] + P[1][1] + P[2][2] - 1) / 2))) * 180 / Math.PI; };
  check(tr(oldTurn, copy) > 90, 'R  adding the heading change to the seam\'s own heading (the table before #9521) is not that turn (' + tr(oldTurn, copy).toFixed(0) + ' degrees off)');
}

// ------------------------------------------------------------ the plugin
function sub(tag, data) {
  const h = Buffer.alloc(6);
  h.write(tag, 0, 'latin1');
  h.writeUInt16LE(data.length, 4);
  return Buffer.concat([h, data]);
}
const z = (s) => Buffer.from(s + '\0', 'latin1');
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; };
const f32s = (...v) => { const b = Buffer.alloc(4 * v.length); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
const i16s = (...v) => { const b = Buffer.alloc(2 * v.length); v.forEach((x, i) => b.writeInt16LE(x, i * 2)); return b; };
function rec(tag, fid, subs, flags) {
  const data = Buffer.concat(subs);
  const h = Buffer.alloc(24);
  h.write(tag, 0, 'latin1');
  h.writeUInt32LE(data.length, 4);
  h.writeUInt32LE(flags || 0, 8);
  h.writeUInt32LE(fid, 12);
  return Buffer.concat([h, data]);
}
function grup(label, type, parts) {
  const body = Buffer.concat(parts);
  const h = Buffer.alloc(24);
  h.write('GRUP', 0, 'latin1');
  h.writeUInt32LE(24 + body.length, 4);
  if (typeof label === 'string') { h.write(label, 8, 'latin1'); } else { h.writeUInt32LE(label, 8); }
  h.writeInt32LE(type, 12);
  return Buffer.concat([h, body]);
}
function wstr(s) { const b = Buffer.alloc(2); b.writeUInt16LE(s.length); return Buffer.concat([b, Buffer.from(s, 'latin1')]); }
function vmad(ore) {
  // version 5, object format 2, one script with one object property Ore.
  const head = Buffer.concat([i16s(5, 2), Buffer.from([1, 0])]);
  const prop = Buffer.concat([wstr('Ore'), Buffer.from([1, 1]), i16s(0, -1), u32(ore)]);
  return Buffer.concat([head, wstr('MineOreScript'), Buffer.from([0]), Buffer.from([1, 0]), prop]);
}
function refr(fid, base, pos, rot, extra) {
  return rec('REFR', fid, [sub('NAME', u32(base))].concat(extra || [], [sub('DATA', f32s(...pos, ...rot))]));
}
function navm(fid, cell, verts) {
  const n = Buffer.concat([u32(12), u32(0xA5E9A03C), u32(0), u32(cell), u32(verts.length)].concat(verts.map(v => f32s(...v))));
  return rec('NAVM', fid, [sub('NVNM', n)]);
}

const HALL = 0x300, VEIN_IRON = 0x200, VEIN_GOLD = 0x201, DOOR = 0x600;
const hallAt = (i, turn) => ({ pos: [i * 1000, 0, 0], rot: [0, 0, turn] });
// The seam sits on the hall's east wall, in its frame.
const SEAM_LOCAL = [200, 0, 100];
function interior(cellFid, edid, opts) {
  let next = cellFid + 1;
  const refs = [], verts = [];
  for (let i = 0; i < 25; i++) {
    const h = hallAt(i, opts.turn);
    refs.push(refr(next++, HALL, h.pos, h.rot));
    if (opts.nav(i)) {
      for (let x = -150; x <= 150; x += 100) { for (let y = -150; y <= 150; y += 100) { verts.push([h.pos[0] + x, h.pos[1] + y, 0]); } }
    }
  }
  if (opts.seam) {
    const R = m.rot3(...hallAt(0, opts.turn).rot);
    const p = R.map(r => r[0] * SEAM_LOCAL[0] + r[1] * SEAM_LOCAL[1] + r[2] * SEAM_LOCAL[2]);
    refs.push(refr(next++, VEIN_IRON, p, [0, 0, opts.turn + 0.3]));
  }
  if (opts.door) { refs.push(refr(opts.door, DOOR, [12000, 0, 0], [0, 0, 0], [sub('XTEL', Buffer.concat([u32(0x710), f32s(0, 0, 0, 0, 0, 0), u32(0)]))])); }
  refs.push(navm(next++, cellFid, verts));
  return Buffer.concat([rec('CELL', cellFid, [sub('EDID', z(edid)), sub('DATA', Buffer.from([1, 0]))]),
                   grup(cellFid, 6, [grup(cellFid, 9, refs)])]);
}

function plugin() {
  const tops = [];
  tops.push(grup('STAT', 0, [rec('STAT', HALL, [sub('EDID', z('MineHallTest01')), sub('OBND', i16s(-256, -256, 0, 256, 256, 300)),
    sub('MODL', z('Dungeons\\Mines\\Test\\MineHallTest01.nif'))])]));
  tops.push(grup('MISC', 0, [rec('MISC', 0x100, [sub('EDID', z('OreIron'))]), rec('MISC', 0x101, [sub('EDID', z('OreGold'))])]));
  tops.push(grup('DOOR', 0, [rec('DOOR', DOOR, [sub('EDID', z('TestDoor'))])]));
  tops.push(grup('ACTI', 0, [
    rec('ACTI', VEIN_IRON, [sub('EDID', z('MineOreIron01_Wall')), sub('VMAD', vmad(0x100)), sub('OBND', i16s(-40, -40, -40, 40, 40, 40))]),
    rec('ACTI', VEIN_GOLD, [sub('EDID', z('MineOreGold01_Wall')), sub('VMAD', vmad(0x101)), sub('OBND', i16s(-40, -40, -40, 40, 40, 40))])]));
  const cells = [
    interior(0x1000, 'SourceCave', { turn: 0, seam: true, nav: () => true, door: 0x1fff }),
    interior(0x2000, 'EmptyCave', { turn: Math.PI / 2, nav: (i) => i !== 3, door: 0x2fff }),
    interior(0x3000, 'ShutCave', { turn: 0, nav: () => true }),
  ];
  tops.push(grup('CELL', 0, [grup(0, 2, [grup(0, 3, cells)])]));
  // A world whose persistent cell holds the doors into the first two.
  const outside = [0x1fff, 0x2fff].map((d, i) => refr(0x710 + i, DOOR, [i * 100, 0, 0], [0, 0, 0],
    [sub('XTEL', Buffer.concat([u32(d), f32s(0, 0, 0, 0, 0, 0), u32(0)]))]));
  tops.push(grup('WRLD', 0, [rec('WRLD', 0x700, [sub('EDID', z('TestWorld'))]),
    grup(0x700, 1, [rec('CELL', 0x701, [sub('DATA', Buffer.from([2, 0]))]), grup(0x701, 6, [grup(0x701, 8, outside)])])]));
  const hedr = sub('HEDR', Buffer.concat([f32s(1.71), u32(0), u32(0x800)]));
  return Buffer.concat([rec('TES4', 0, [hedr]), ...tops]);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seams-7477-'));
try {
  const data = path.join(tmp, 'Data');
  fs.mkdirSync(data);
  const esm = plugin();
  fs.writeFileSync(path.join(data, 'Test.esm'), esm);
  const order = path.join(tmp, 'order.json');
  fs.writeFileSync(order, JSON.stringify([{ name: 'Test.esm', sha256: crypto.createHash('sha256').update(esm).digest('hex') }]));
  const table = path.join(tmp, 'new-seams.json');
  const run = (before) => execFileSync(process.execPath, [SCRIPT, '--data', data, '--order', order, '--out', table,
    '--table', before || path.join(tmp, 'none.json')],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  try { out = run(); } catch (e) { out = String(e.stdout || '') + String(e.stderr || ''); }
  const t = fs.existsSync(table) ? JSON.parse(fs.readFileSync(table, 'utf8')) : { seams: [] };
  const by = (edid) => t.seams.filter(s => s.cell === (edid === 'EmptyCave' ? '2000:Test.esm' : edid === 'SourceCave' ? '1000:Test.esm' : '3000:Test.esm'));
  const empty = by('EmptyCave');
  check(empty.length === 3, 'S  the cave with no seam gets the floor of 3', out);
  check(by('SourceCave').length === 2, 'S  the cave with one seam gets 2 more on its other halls');
  check(by('ShutCave').length === 0, 'N  a cave no door leads into gets none');
  check(t.seams.every(s => s.shape === '01_Wall'), 'S  each takes the shape its editor id and Ore property give (01_Wall)');
  // Each new seam in EmptyCave is the source seam on a hall turned a quarter.
  const R = m.rot3(0, 0, Math.PI / 2);
  const local = R.map(r => r[0] * SEAM_LOCAL[0] + r[1] * SEAM_LOCAL[1] + r[2] * SEAM_LOCAL[2]);
  const at = empty.map(s => {
    const i = Math.round((s.pos[0] - local[0]) / 1000);
    return { i, off: Math.hypot(s.pos[0] - (i * 1000 + local[0]), s.pos[1] - local[1], s.pos[2] - local[2]) };
  });
  check(at.every(a => a.off < 0.05), 'S  each stands on its hall where the seam stood on its own, turned with the hall',
    JSON.stringify(empty.map(s => s.pos)));
  const turn = empty.map(s => m.rot3(...s.rot));
  const want = m.rot3(0, 0, Math.PI / 2 + 0.3);
  check(turn.every(A => A.every((r, x) => r.every((v, y) => Math.abs(v - want[x][y]) < 1e-5))),
    'S  and is turned as the hall is turned');
  check(at.every(a => a.i !== 3), 'N  the hall with no navmesh near it gets none');
  const gaps = [];
  for (let a = 0; a < empty.length; a++) { for (let b = a + 1; b < empty.length; b++) { gaps.push(Math.hypot(empty[a].pos[0] - empty[b].pos[0], empty[a].pos[1] - empty[b].pos[1])); } }
  check(gaps.every(g => g >= 400), 'S  no two are closer than 400 units');
  check(t.seams.every(s => s.host && s.hostBase === '300:Test.esm' && s.from && s.hostAt.length === 7),
    'S  each names its host, where the host stood, and the seam it was copied from');
  const ids = t.seams.map(s => s.id);
  check(ids.length && ids[0] === 0x100000 && new Set(ids).size === ids.length, 'I  a new seam\'s id is from 0x100000 up, none twice (#10186)');
  // A row with one of the first ids keeps it, and the ids after it stay the
  // creature copies' (#10186).
  const own = table + '.first';
  fs.copyFileSync(table, own);
  const low = JSON.parse(fs.readFileSync(table, 'utf8'));
  low.seams[0].id = 0x800;
  low.seams.length = 1;
  fs.writeFileSync(table + '.low', JSON.stringify(low));
  try { run(table + '.low'); } catch (e) { void e; }
  const past = JSON.parse(fs.readFileSync(table, 'utf8')).seams.map(s => s.id);
  check(past.length === ids.length && past.every((id, i) => id === (i ? 0x100000 + i - 1 : 0x800)),
    'I  a seam measured before keeps 0x800, and the new ones are 0x100000 and up');
  fs.copyFileSync(own, table);
  const blocks = /NEW_SEAM_IDS = \(\((\w+), (\w+)\), \((\w+), (\w+)\)\)/.exec(
    fs.readFileSync(path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'), 'utf8'));
  check(!!blocks && blocks.slice(1).map(Number).join() === [0x800, 0xDFF, 0x100000, 0x1FFFFF].join(),
    'I  and the builder takes the same ids');
  // Measured again with the table beside it: every id stays.
  fs.copyFileSync(table, table + '.before');
  const before = JSON.parse(fs.readFileSync(table + '.before', 'utf8'));
  try { run(table + '.before'); } catch (e) { void e; }
  const after = JSON.parse(fs.readFileSync(table, 'utf8'));
  const key = (s) => s.cell + '|' + s.host + '|' + s.from;
  const kept = before.seams.every(s => after.seams.some(x => key(x) === key(s) && x.id === s.id));
  check(kept, 'I  measured again with its own table, every seam keeps its id');

  const corrected = after.seams.find(s => s.cell === '2000:Test.esm');
  corrected.pos[0] += 10;
  corrected.surveyed = true;
  const surveyedTable = table + '.surveyed';
  fs.writeFileSync(surveyedTable, JSON.stringify(after));
  run(surveyedTable);
  const measured = JSON.parse(fs.readFileSync(table, 'utf8')).seams.find(s => s.id === corrected.id);
  check(measured?.surveyed === true && JSON.stringify(measured.pos) === JSON.stringify(corrected.pos),
    'I  measuring again keeps the surveyed position and id');
  corrected.hostAt[0] += 1;
  fs.writeFileSync(surveyedTable, JSON.stringify(after));
  run(surveyedTable);
  const moved = JSON.parse(fs.readFileSync(table, 'utf8')).seams.find(s => key(s) === key(corrected));
  check(moved && !moved.surveyed && moved.pos[0] !== corrected.pos[0],
    'I  a changed host placement clears the old survey');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ------------------------------------------------------------ T
const committed = path.join(ROOT, 'game', 'data', 'new-seams.json');
if (!fs.existsSync(committed)) {
  console.log('SKIP  T  game/data/new-seams.json is not committed yet');
} else {
  const t = JSON.parse(fs.readFileSync(committed, 'utf8'));
  const ids = t.seams.map(s => s.id);
  check(ids.every(i => Number.isInteger(i) && ((i >= 0x800 && i <= 0xDFF) || (i >= 0x100000 && i <= 0x1FFFFF))) && new Set(ids).size === ids.length,
    'T  every id is one of the seams\' own (0x800 to 0xDFF, 0x100000 up), none twice');
  check(!(t.retired || []).some(i => ids.includes(i)), 'T  no retired id is in use');
  const gidRe = /^[0-9a-f]+:.+\.(esm|esp|esl)$/i;
  check(t.seams.every(s => gidRe.test(s.cell) && gidRe.test(s.host) && gidRe.test(s.hostBase) && gidRe.test(s.from) &&
    typeof s.shape === 'string' && s.pos.length === 3 && s.rot.length === 3 && s.hostAt.length === 7 && s.scale > 0),
    'T  every row has its cell, host, host base, template, shape, place, turn and scale');
}

console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
