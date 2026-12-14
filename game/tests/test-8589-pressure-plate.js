// test-8589-pressure-plate.js
//
// #8589. Serpent's Bluff Redoubt's way on is a small portcullis behind the
// altar, held open by the round plate on the altar. The plate's game script
// counts what is in the plate's trigger, which this server can neither run
// nor read, so the gate never opened and the 9 December testers went on only
// with staff movement. Done when standing on the plate, or leaving something
// on it, opens the gate for everybody, and it shuts again when the plate is
// clear, as the game's script does.
//
// A. The pressure plate block from game/gamemode.js, after the dungeon
//    puzzles block (whose record readers it uses), in a box holding the
//    plate (26460) and its gate (d2815) as Skyrim.esm has them (read on One
//    on 11 Dec 2026): the plate's own dunSerpentsBluffPressurePlate names
//    the gate as its portcullis, the gate's one activate parent is the plate,
//    and the gate's base runs NorPortcullisSCRIPT.
//    - with nobody in the room nothing is counted or played;
//    - a player standing on the plate plays "Down" on the plate and "open" on
//      the gate, once;
//    - stepping off plays "Up" and "close", but not before the gate has had
//      time to move;
//    - a thing dropped on the plate holds it, one dropped beside it does not;
//    - somebody on the floor beside the altar, below the plate, does not
//      press it;
//    - a plate naming another portcullis, a gate with another parent, or a
//      gate whose base runs another script is not run, and the log says why.
// B. The block is in the gamemode's order right after the dungeon puzzles.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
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
const PLATES = slice(gm, '// ==== thornswood pressure plates ====', '// ==== end thornswood pressure plates ====');
yes('the pressure plate block is in the built gamemode', !!PLATES);
yes('the dungeon puzzles block is in the built gamemode', !!PUZZLES);
if (!PLATES || !PUZZLES) { done(); return; }
yes('the pressure plate block comes after the dungeon puzzles block', gm.indexOf(PUZZLES) < gm.indexOf(PLATES));

// ------------------------------------------------------------- the records
function u16(v) { return [v & 255, (v >> 8) & 255]; }
function u32(v) { v = v >>> 0; return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]; }
function wstr(s) { return u16(s.length).concat([...s].map(c => c.charCodeAt(0))); }
// VMAD version 5, object format 2. props: [name, type, value]; type 1 object.
function vmad(scripts) {
  let b = u16(5).concat(u16(2), u16(scripts.length));
  for (const s of scripts) {
    b = b.concat(wstr(s.name), [0], u16(s.props.length));
    for (const [n, t, v] of s.props) {
      b = b.concat(wstr(n), [t], [1]);
      if (t === 1) { b = b.concat(u16(0), u16(0xffff), u32(v)); } else { b = b.concat(u32(v)); }
    }
  }
  return Uint8Array.from(b);
}

const PLATE = 0x26460, GATE = 0xd2815, PLATE_BASE = 0x6f8ec, GATE_BASE = 0x26461;
const CELL = '151fa:Skyrim.esm';
const PLATE_AT = [2657.25, 39.6, 368.29];

function records({ portcullis = GATE, parents = [PLATE], gateScript = 'NorPortcullisSCRIPT' } = {}) {
  const R = {};
  R[PLATE] = { type: 'REFR', fields: [
    { type: 'VMAD', data: vmad([{ name: 'PressurePlate', props: [] }, { name: 'PressurePlate', props: [] },
      { name: 'dunSerpentsBluffPressurePlate', props: [['portcullis', 1, portcullis]] }]) },
    { type: 'NAME', data: Uint8Array.from(u32(PLATE_BASE)) }] };
  R[GATE] = { type: 'REFR', fields: [
    { type: 'NAME', data: Uint8Array.from(u32(GATE_BASE)) },
    { type: 'XAPR', data: Uint8Array.from([].concat(...parents.map(p => u32(p).concat(u32(0))))) }] };
  R[GATE_BASE] = { type: 'ACTI', fields: [{ type: 'VMAD', data: vmad([{ name: gateScript, props: [] }]) }] };
  return R;
}

function box(opts = {}) {
  const R = records(opts);
  const calls = [], logs = [];
  const world = { players: [], things: {} };   // id -> { pos, cell, actor }
  let clock = 1000000;
  let timer = null;
  const mp = {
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
      if (id === PLATE || id === GATE) {
        if (key === 'worldOrCellDesc') { return CELL; }
        if (key === 'pos') { return PLATE_AT.slice(); }
        if (key === 'type') { return 'MpObjectReference'; }
        return undefined;
      }
      const t = world.things[id];
      if (!t) { throw new Error('no form ' + id); }
      if (key === 'worldOrCellDesc') { return t.cell; }
      if (key === 'pos') { return t.pos.slice(); }
      if (key === 'type') { return t.actor ? 'MpActor' : 'MpObjectReference'; }
      if (key === 'isDisabled') { return !!t.disabled; }
      return undefined;
    },
    set() {},
    getNeighborsByPosition(cell) {
      return [PLATE, GATE, 0x5cf0f].concat(Object.keys(world.things).map(Number).filter(id => world.things[id].cell === cell));
    }
  };
  const g = {};
  new Function('globalThis', 'mp', 'say', 'console', 'withinResourceReach', 'FOLGUNTHUR_CATA_LEVERS',
    'YSGRAMOR_EXIT_CHAINS', 'FOLGUNTHUR_SHAFT_CONTROLS', 'FOLGUNTHUR_BRIDGE_KEYHOLE', 'FOLGUNTHUR_CLAW_GATES', 'FOLGUNTHUR_ENTRY_PULLS', 'FOLGUNTHUR_ROTATING_LEVERS', 'GEIRMUND_EXIT_LEVER', 'HARMUGSTAHL_LEVERS', 'PILLAR_PUZZLE_PULLS', 'idOf', 'setTimeout', PUZZLES)(
    g, mp, () => {}, { log: () => {} }, () => true, [], [], [], 0, [], [], [], 0, [], [], desc => parseInt(desc, 16), () => {});
  // 0x5cf0f stands for every other placed thing near the plate: not an
  // actor, not something the server made, so never counted.
  world.things[0x5cf0f] = { pos: PLATE_AT.slice(), cell: CELL, actor: false };
  new Function('globalThis', 'mp', 'console', 'setInterval', 'clearInterval', 'Date', PLATES)(
    g, mp, { log: l => logs.push(String(l)) }, (f) => { timer = f; return 1; }, () => {}, { now: () => clock });
  return {
    g, calls, logs, world,
    tick(ms = 1000) { clock += ms; timer(); },
    anims(id) { const d = id.toString(16) + ':'; return calls.filter(c => c.fn === 'PlayAnimation' && c.self.startsWith(d)).map(c => c.args[0]); }
  };
}
const P1 = 0x14, P2 = 0x15, ITEM = 0xff000123;
function at(dx, dy, dz) { return [PLATE_AT[0] + dx, PLATE_AT[1] + dy, PLATE_AT[2] + dz]; }

// ===================================================================== A
{
  const w = box();
  w.tick();
  yes('A1 the plate is run, read off its records', w.logs.some(l => l.includes('running plate 26460 for gate d2815')));
  yes('A2 nobody in the room: nothing is played', w.calls.length === 0);

  w.world.players.push(P1);
  w.world.things[P1] = { pos: at(200, 0, 0), cell: CELL, actor: true };
  w.tick();
  yes('A3 somebody in the room, off the plate: nothing is played', w.calls.length === 0);

  w.world.things[P1].pos = at(30, 20, 6);
  w.tick();
  yes('A4 standing on the plate presses it and opens the gate', JSON.stringify(w.anims(PLATE)) === '["Down"]' && JSON.stringify(w.anims(GATE)) === '["open"]');
  w.tick(); w.tick();
  yes('A5 staying on it plays nothing more', w.anims(PLATE).length === 1 && w.anims(GATE).length === 1);

  w.world.things[P1].pos = at(120, 0, 0);
  w.tick(400);
  w.world.things[P1].pos = at(30, 20, 6);
  w.tick(400);
  w.world.things[P1].pos = at(120, 0, 0);
  w.tick(1000);
  yes('A6 stepping off shuts the gate again', JSON.stringify(w.anims(PLATE)) === '["Down","Up"]' && JSON.stringify(w.anims(GATE)) === '["open","close"]');

  const v = box();
  v.world.players.push(P1);
  v.world.things[P1] = { pos: at(0, 0, 4), cell: CELL, actor: true };
  v.tick();
  v.world.things[P1].pos = at(0, 0, 4);
  v.tick(200);
  yes('A7 a gate just asked to move is not asked again before it can', v.anims(GATE).length === 1);
  v.world.things[ITEM] = { pos: at(10, -10, 2), cell: CELL, actor: false };
  v.world.things[P1].pos = at(300, 0, 0);
  v.tick(2000); v.tick();
  yes('A8 a thing dropped on the plate holds the gate open', JSON.stringify(v.anims(GATE)) === '["open"]');
  v.world.things[ITEM].pos = at(30, 0, 2);
  v.tick();
  yes('A9 the thing just off the plate lets it shut', JSON.stringify(v.anims(GATE)) === '["open","close"]');

  const f = box();
  f.world.players.push(P1, P2);
  f.world.things[P1] = { pos: at(20, 0, -48), cell: CELL, actor: true };
  f.world.things[P2] = { pos: at(0, 0, 4), cell: '9a1e:Skyrim.esm', actor: true };
  f.tick();
  yes('A10 somebody on the floor beside the altar, below the plate, does not press it', f.calls.length === 0);
  f.world.things[0xff000222] = { pos: at(0, 0, 3), cell: CELL, actor: true, disabled: true };
  f.tick();
  yes('A11 a disabled body or thing on it does not press it', f.calls.length === 0);

  for (const [what, opts, why] of [
    ['A12 a plate naming another portcullis', { portcullis: 0xd2816 }, 'names portcullis d2816'],
    ['A13 a gate with another activate parent', { parents: [PLATE, 0x26402] }, 'activate parents are 26460 26402'],
    ['A14 a gate whose base runs another script', { gateScript: 'default2StateActivator' }, 'does not run NorPortcullisSCRIPT']]) {
    const b = box(opts);
    b.world.players.push(P1);
    b.world.things[P1] = { pos: at(0, 0, 4), cell: CELL, actor: true };
    b.tick();
    yes(what + ' is not run and the log says why', b.calls.length === 0 && b.logs.some(l => l.includes('not running plate') && l.includes(why)));
  }
}

// ===================================================================== B
{
  const order = JSON.parse(read('game/gamemode/order.json'));
  const parts = order.parts || order;
  const i = parts.indexOf('dungeon-puzzles.ts');
  yes('B1 the plate part is listed right after the dungeon puzzles part', i >= 0 && parts[i + 1] === 'pressure-plates.ts');
}

done();
