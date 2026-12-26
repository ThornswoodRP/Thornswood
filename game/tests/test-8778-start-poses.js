// test-8778-start-poses.js
//
// #8778. Skyrim stands each gate, pole and bridge that runs
// default2StateActivator in its start pose from that script's OnLoad, which
// neither the client nor the server runs. So a gate Skyrim places open stood
// shut. Done when every gate Skyrim places open stands open for everybody the
// first time anybody comes near it, with bridges and the server's own
// puzzles left as they are.
//
// A. The start poses block from game/gamemode.js, after the dungeon puzzles
//    block (whose record readers it uses), in a box of placements as
//    Skyrim.esm writes them:
//    - nothing is played while nobody is online, or nobody is near;
//    - a gate whose own default2StateActivator sets isOpen plays its base's
//      startOpenAnim, or "opened" when there is none, once, for everybody;
//    - the same with isOpen set on the base instead;
//    - a gate placed shut, a thing without the script, and a bridge whose
//      start pose raises it are left alone;
//    - a thing the dungeon puzzles block has already posed is left alone;
//    - a thing the server made is never looked at;
//    - each thing is looked at once, however many players are near it.
// B. The dungeon puzzles block records every pose it plays.
// C. The block is in the gamemode's order right after the pressure plates.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').replace(/\r/g, ''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  const b = a < 0 ? -1 : src.indexOf(end, a);
  return (a >= 0 && b > a) ? src.slice(a, b + end.length) : null;
}

const gm = read('game/gamemode.js');
const PUZZLES = slice(gm, '// ==== thornswood dungeon puzzles ====', '// ==== end thornswood dungeon puzzles ====');
const POSES = slice(gm, '// ==== thornswood start poses ====', '// ==== end thornswood start poses ====');
yes('the start poses block is in the built gamemode', !!POSES);
yes('the dungeon puzzles block is in the built gamemode', !!PUZZLES);
if (!POSES || !PUZZLES) { done(); return; }

// ------------------------------------------------------------- the records
function u16(v) { return [v & 255, (v >> 8) & 255]; }
function u32(v) { v = v >>> 0; return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]; }
function wstr(s) { return u16(s.length).concat([...s].map(c => c.charCodeAt(0))); }
// VMAD version 5, object format 2. props: [name, type, value]: 1 object,
// 2 string, 3 int, 5 bool.
function vmad(scripts) {
  let b = u16(5).concat(u16(2), u16(scripts.length));
  for (const s of scripts) {
    b = b.concat(wstr(s.name), [0], u16(s.props.length));
    for (const [n, t, v] of s.props) {
      b = b.concat(wstr(n), [t], [1]);
      if (t === 1) { b = b.concat(u16(0), u16(0xffff), u32(v)); }
      else if (t === 2) { b = b.concat(wstr(v)); }
      else if (t === 5) { b = b.concat([v ? 1 : 0]); }
      else { b = b.concat(u32(v)); }
    }
  }
  return Uint8Array.from(b);
}
const R = {};
function base(id, props) {
  R[id] = { type: 'ACTI', fields: props ? [{ type: 'VMAD', data: vmad([{ name: 'default2StateActivator', props }]) }] : [] };
}
function place(id, baseId, props) {
  const fields = [{ type: 'NAME', data: Uint8Array.from(u32(baseId)) }];
  if (props) { fields.push({ type: 'VMAD', data: vmad([{ name: 'default2StateActivator', props }]) }); }
  R[id] = { type: 'REFR', fields };
}
// Bases, as the masters write them: the gate pole and the portcullis set no
// start animation of their own, the bridge raises, and one base sets isOpen
// itself (none in Skyrim.esm does; a mod's could).
const POLE = 0x587ca, PORT = 0x3e726, BRIDGE = 0x42ec6, OPENBASE = 0x77001, PLAIN = 0x21513;
base(POLE, []);
base(PORT, [['openAnim', 2, 'open'], ['closeAnim', 2, 'close']]);
base(BRIDGE, [['openAnim', 2, 'raise'], ['startOpenAnim', 2, 'startRaised'], ['closeAnim', 2, 'lower']]);
base(OPENBASE, [['isOpen', 5, true], ['startOpenAnim', 2, 'opened2']]);
base(PLAIN, null);
const OPEN_POLE = 0xb975b, OPEN_PORT = 0xe365a, SHUT_PORT = 0xd07b8, RAISED = 0xad7d0, BASE_OPEN = 0x77002, LEVER = 0x6a9e2, OWNED = 0x8c3f2;
place(OPEN_POLE, POLE, [['isOpen', 5, true]]);
place(OPEN_PORT, PORT, [['isOpen', 5, true]]);
place(SHUT_PORT, PORT, [['isOpen', 5, false]]);
place(RAISED, BRIDGE, [['isOpen', 5, true]]);
place(BASE_OPEN, OPENBASE, null);
place(LEVER, PLAIN, null);
place(OWNED, POLE, [['isOpen', 5, true]]);
const NEAR = [OPEN_POLE, OPEN_PORT, SHUT_PORT, RAISED, BASE_OPEN, LEVER, OWNED, 0xff000123];

function box() {
  const calls = [], logs = [];
  const world = { players: [] };
  let timer = null;
  const mp = standInEngine({
    lookupEspmRecordById(id) {
      const r = R[id >>> 0];
      if (!r) { return { record: null }; }
      return { record: { type: r.type, fields: r.fields }, toGlobalRecordId(local) { return local; } };
    },
    getDescFromId(id) { return (id >>> 0).toString(16) + ':Skyrim.esm'; },
    getIdFromDesc(desc) { return parseInt(desc, 16); },
    callPapyrusFunction(kind, cls, fn, self, args) { calls.push({ fn, self: self.desc, args }); },
    get(id, key) {
      if (id === 0 && key === 'onlinePlayers') { return world.players.slice(); }
      if (key === 'worldOrCellDesc') { return 'dc4e7:Skyrim.esm'; }
      if (key === 'pos') { return [0, 0, 0]; }
      return undefined;
    },
    set() {},
    getNeighborsByPosition() { world.asked = (world.asked || 0) + 1; return NEAR.slice(); }
  });
  const g = {};
  new Function('globalThis', 'mp', 'say', 'console', 'withinResourceReach', 'FOLGUNTHUR_CATA_LEVERS',
    'YSGRAMOR_EXIT_CHAINS', 'FOLGUNTHUR_SHAFT_CONTROLS', 'FOLGUNTHUR_BRIDGE_KEYHOLE', 'FOLGUNTHUR_CLAW_GATES', 'FOLGUNTHUR_ENTRY_PULLS',
    'FOLGUNTHUR_ROTATING_LEVERS', 'GEIRMUND_EXIT_LEVER', 'HARMUGSTAHL_LEVERS', 'PILLAR_PUZZLE_PULLS', 'idOf', 'setTimeout', PUZZLES)(
    g, mp, () => {}, { log: () => {} }, () => true, [], [], [], 0, [], [], [], 0, [], [], desc => parseInt(desc, 16), () => {});
  // Harmugstahl's last gate: Skyrim places it open, and its puzzle stands it
  // shut until solved. Here a pose the puzzles block played stands for that.
  g.__thornswoodPosed[OWNED] = true;
  new Function('globalThis', 'mp', 'console', 'setInterval', 'clearInterval', POSES)(
    g, mp, { log: l => logs.push(String(l)) }, (f) => { timer = f; return 1; }, () => {});
  return { g, calls, logs, world, tick() { timer(); } };
}
const posesOf = (calls, id) => calls.filter(c => c.fn === 'PlayAnimation' && c.self === id.toString(16) + ':Skyrim.esm').map(c => c.args[0]);

// ===================================================================== A
{
  const w = box();
  w.tick(); w.tick();
  yes('A: with nobody online nothing is looked at or played', w.calls.length === 0 && !w.world.asked);
  w.world.players = [0xff000001];
  w.tick();
  yes('A: a gate pole placed open stands "opened", its base naming no start animation', posesOf(w.calls, OPEN_POLE).join() === 'opened');
  yes('A: so does a portcullis placed open', posesOf(w.calls, OPEN_PORT).join() === 'opened');
  yes('A: a base that sets isOpen itself plays its own start animation', posesOf(w.calls, BASE_OPEN).join() === 'opened2');
  yes('A: a portcullis placed shut is left alone', posesOf(w.calls, SHUT_PORT).length === 0);
  yes('A: a bridge whose start pose raises it is left alone, walkable', posesOf(w.calls, RAISED).length === 0);
  yes('A: a thing without the script is left alone', posesOf(w.calls, LEVER).length === 0);
  yes('A: a gate a puzzle of the server\'s has posed is left alone', posesOf(w.calls, OWNED).length === 0);
  yes('A: a thing the server made is never looked at', !w.calls.some(c => c.self.startsWith('ff000123')));
  w.world.players = [0xff000001, 0xff000002];
  w.tick(); w.tick();
  yes('A: each thing is looked at once, however many players come near', w.calls.length === 3);
  yes('A: and the gates it stood are now posed for the puzzles to see',
    w.g.__thornswoodPosed[OPEN_POLE] === true && w.g.__thornswoodPosed[OPEN_PORT] === true);
  yes('A: the log names each gate it stood', w.logs.filter(l => /stood/.test(l)).length === 3);
}

// ===================================================================== B
{
  const src = read('game/gamemode/dungeon-puzzles.ts');
  const at = src.indexOf('function play(refrId, animation) {');
  const body = at > 0 ? src.slice(at, src.indexOf('\n  }\n', at)) : '';
  yes('B: the dungeon puzzles block records every pose it plays', /posed\[Number\(refrId\) >>> 0\] = true/.test(body) &&
    /var posed = g\.__thornswoodPosed \|\| \{\};/.test(src.slice(0, at)));
}

// ===================================================================== C
{
  const order = JSON.parse(read('game/gamemode/order.json')).parts;
  yes('C: the block loads after the dungeon puzzles block, whose record readers it uses',
    order.indexOf('start-poses.ts') > order.indexOf('dungeon-puzzles.ts') &&
    order.indexOf('dungeon-puzzles.ts') >= 0);
}

done();
