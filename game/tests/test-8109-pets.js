// test-8109-pets.js
//
// #8109. Pets are found and tamed in a few tier 4 and tier 5 dungeons, follow
// their owner and are kept with the character (docs/systems/pets.md).
//
// Three parts, each run from the built game/gamemode.js:
// - R: the shared NPC runtime walks a pet after its owner on the navmesh,
//   sets it down beside them after a door or a long way, waits where no
//   navmesh is read (also when it came out or was tamed there), stays when
//   told, and keeps it (and a stray) out of every fight both ways.
// - P: the NPC population makes a marked pet or stray docile, names whom a
//   pet follows, and keeps both off staff's kill and despawn lists.
// - B: the pets block against a stand-in engine: dens in the right tier
//   copy, the panel's conditions, food taken, the pet out beside its owner
//   and back at login, back after it falls, freed, and the E route.
// Plus the shipped table, the page and the wiring (W).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8').split('\r\n').join('\n');
const plain = v => JSON.parse(JSON.stringify(v));

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS ' + name); passed++; }
  catch (e) { console.log('FAIL ' + name + ': ' + (e && e.message)); failed++; }
}
function between(a, b) {
  const i = gm.indexOf(a), j = i < 0 ? -1 : gm.indexOf(b, i + a.length);
  assert.ok(i >= 0 && j > i, a + ' is in the gamemode');
  return gm.slice(i, j);
}
const RUNTIME = between('// NPC SERVER RUNTIME BEGIN', '// NPC SERVER RUNTIME END');
const POLICY = between('// NPC POPULATION POLICY BEGIN', '// NPC POPULATION POLICY END');
const PETS = between('// ==== thornswood pets ====', '// ==== end thornswood pets ====');

// ------------------------------------------------------------ the runtime --

// Valid TES5 NVNM geometry, as test-npc-shared-runtime.js builds it.
function geometry(vertices, triangles) {
  const b = Buffer.alloc(24 + vertices.length * 12 + triangles.length * 16);
  b.writeUInt32LE(12, 0);
  b.writeUInt32LE(vertices.length, 16);
  vertices.forEach((v, i) => v.forEach((n, j) => b.writeFloatLE(n, 20 + i * 12 + j * 4)));
  const offset = 20 + vertices.length * 12;
  b.writeUInt32LE(triangles.length, offset);
  triangles.forEach((t, i) => {
    const at = offset + 4 + i * 16;
    t.forEach((n, j) => b.writeUInt16LE(n, at + j * 2));
    for (let j = 0; j < 3; j++) {
      const edge = [t[j], t[(j + 1) % 3]];
      b.writeInt16LE(triangles.findIndex((o, k) => k !== i && edge.every(v => o.includes(v))), at + 6 + j * 2);
    }
  });
  return { data: b, vertices, triangles };
}
// A hall 3200 long and 600 wide: far enough to run, short of lost.
const hall = () => geometry([[0,0,0],[3200,0,0],[0,600,0],[3200,600,0]], [[0,1,2],[1,3,2]]);
function onMesh(mesh, p) {
  return mesh.triangles.some(t => {
    const [a, b, c] = t.map(i => mesh.vertices[i]);
    const area = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    const u = ((p[0]-a[0])*(c[1]-a[1])-(p[1]-a[1])*(c[0]-a[0]))/area;
    const v = ((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/area;
    return u >= -0.001 && v >= -0.001 && u + v <= 1.001 && Math.abs(p[2]) < 0.01;
  });
}
function actor(o = {}) {
  return Object.assign({ pos:[10,10,0], rot:[0,0,0], cellOrWorld:60, isDead:false, isDisabled:false,
    aggression:0, confidence:3, factions:[], combatTarget:0, canSwim:false, canFly:false, immobile:false,
    aggroRadius:[0,0,0], meleeReach:128, meleeAllowance:32, walkSpeed:80.1, runSpeed:370 }, o);
}
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

function world(options) {
  const ctx = { Buffer, Math, Date, Number, Map, Set, JSON };
  vm.createContext(ctx);
  vm.runInContext(RUNTIME, ctx);
  let time = 0, seq = 0;
  const pending = new Map(), states = new Map(), props = new Map();
  const ids = options.ids, humans = options.humans || [];
  ids.forEach(id => states.set(id, actor(options.npc && options.npc[id])));
  humans.forEach(id => states.set(id, actor(Object.assign({ isHuman:true, isConnected:true, profileId:1 },
    options.human && options.human[id]))));
  let online = humans.slice();
  const meshes = options.meshes || new Map([[60, hall()]]);
  const controlled = new Set(), moves = [], teleports = [], attacks = [], logs = [];
  const api = standInEngine({
    getLoadedNpcIds: () => ids.slice(),
    loadNpcBatch: (cursor, limit) => ({ nextCursor:Math.min(cursor + limit, ids.length), total:ids.length,
      actorIds:ids.slice(cursor, cursor + limit) }),
    makeProperty() {}, setNpcPlacementExclusions() {},
    getNpcAIState: id => { if (!states.has(id)) throw new Error('no actor ' + id); return plain(states.get(id)); },
    getFactionReactions: () => [],
    get(id, prop) {
      if (id === 0 && prop === 'onlinePlayers') return online.slice();
      const s = states.get(id);
      if (prop === 'locationalData') return { pos:s.pos.slice(), rot:s.rot.slice(), cellOrWorldDesc:s.cellOrWorld.toString(16) + ':Skyrim.esm' };
      if (prop === 'isDead' || prop === 'isDisabled') return s[prop];
      if (prop === 'baseDesc') return 'a:Skyrim.esm';
      return props.has(id + ':' + prop) ? plain(props.get(id + ':' + prop)) : null;
    },
    set(id, prop, value) {
      props.set(id + ':' + prop, plain(value));
      if (prop === 'locationalData') {
        const s = states.get(id);
        s.pos = value.pos.slice(); s.rot = value.rot.slice();
        s.cellOrWorld = parseInt(value.cellOrWorldDesc.split(':')[0], 16);
        teleports.push({ id, pos:value.pos.slice(), cell:s.cellOrWorld, at:time });
      }
    },
    getIdFromDesc: d => parseInt(d.split(':')[0], 16),
    getDescFromId: id => id.toString(16) + ':Skyrim.esm',
    getNavmeshRecords: cell => meshes.has(cell) ? [cell + 1000000] : [],
    lookupEspmRecordById(id) {
      const mesh = meshes.get(id - 1000000);
      if (!mesh) throw new Error('missing mesh record');
      return { record:{ fields:[{ type:'NVNM', data:mesh.data }] } };
    },
    setNpcServerControlled(id, on) { if (on) controlled.add(id); else controlled.delete(id); },
    updateNpcMovement(id, pos, rot, speed) {
      const s = states.get(id), mesh = meshes.get(s.cellOrWorld);
      assert.ok(controlled.has(id), 'movement needs authority');
      assert.ok(speed >= 0 && speed <= s.runSpeed, 'no faster than its run');
      assert.ok(mesh && onMesh(mesh, pos), 'a move stays on the navmesh of the room it is in');
      moves.push({ id, from:s.pos.slice(), pos:pos.slice(), speed, cell:s.cellOrWorld, at:time });
      s.pos = pos.slice(); s.rot = rot.slice();
    },
    stopNpcMovement() {},
    sheatheNpcWeapon(id) { states.get(id).isWeapDrawn = false; },
    serverNpcAttack(id, target) {
      attacks.push({ id, target, at:time });
      states.get(id).isWeapDrawn = true;
      return dist(states.get(id).pos, states.get(target).pos) <= 160;
    },
    place() { throw new Error('no cast changes'); },
    destroyActor() { throw new Error('no cast changes'); }
  });
  const timers = {
    setTimeout(fn, delay) { const h = ++seq; pending.set(h, { fn, at:time + delay }); return h; },
    clearTimeout(h) { pending.delete(h); }
  };
  const population = { configure: (id, state) => options.population(id, plain(state)) };
  const runtime = ctx.startSharedNpcServerRuntime(api, timers, () => time, t => logs.push(t), population);
  function advance(ms) {
    const until = time + ms;
    let runs = 0;
    while (pending.size) {
      const [h, task] = [...pending].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (task.at > until) break;
      time = task.at; pending.delete(h); task.fn();
      assert.ok(++runs < 60000, 'each turn yields');
    }
    time = until;
  }
  return { runtime, states, moves, teleports, attacks, logs, advance,
    status: id => plain(runtime.getActorStatus(id)), all: () => plain(runtime.getStatus()),
    disconnect(id) { online = online.filter(o => o !== id); states.get(id).isConnected = false; },
    stop() { runtime.stop(); } };
}
const OWNER = 100;
const petPolicy = (follow, extra) => (id, state) => Object.assign({ home:state.pos.slice(), cell:state.cellOrWorld,
  leash:384, swims:false, ambush:false, docile:true, follow }, extra && extra(id, state));

test('R1 a pet walks the navmesh to its owner, runs while they are far, and stops beside them', () => {
  const w = world({ ids:[1], humans:[OWNER], human:{ [OWNER]:{ pos:[1500,300,0] } }, population:petPolicy(OWNER) });
  w.advance(10000);
  const mine = w.moves.filter(m => m.id === 1 && m.speed > 0);
  assert.ok(mine.length > 0, 'it moved');
  assert.equal(w.teleports.length, 0, 'it was not set down: there is a route');
  assert.ok(mine[0].speed === 370, 'it runs while its owner is more than 640 away');
  const at = w.states.get(1).pos;
  assert.ok(dist(at, [1500,300,0]) <= 192 + 1, 'it ended beside its owner: ' + at.map(Math.round));
  assert.ok(dist(at, [1500,300,0]) > 50, 'beside, not on top of them');
  assert.equal(w.status(1).mode, 'follow');
  // The owner steps 300 away: it walks after them.
  w.states.get(OWNER).pos = [1800,300,0];
  const n = w.moves.length;
  w.advance(5000);
  const later = w.moves.slice(n).filter(m => m.id === 1 && m.speed > 0);
  assert.ok(later.length && later.every(m => m.speed === 80.1), 'a short way it walks');
  assert.ok(dist(w.states.get(1).pos, [1800,300,0]) <= 193);
  w.stop();
});

test('R2 through a door into another room, the pet is set down beside its owner and follows on there', () => {
  const w = world({ ids:[1], humans:[OWNER], human:{ [OWNER]:{ pos:[200,200,0] } }, population:petPolicy(OWNER),
    meshes:new Map([[60, hall()], [61, hall()]]) });
  w.advance(3000);
  w.states.get(OWNER).cellOrWorld = 61; w.states.get(OWNER).pos = [2000,400,0];
  w.advance(3000);
  const t = w.teleports.find(x => x.id === 1);
  assert.ok(t && t.cell === 61 && dist(t.pos, [2000,400,0]) < 1, 'set down where its owner stands');
  w.states.get(OWNER).pos = [1200,400,0];
  w.advance(8000);
  assert.equal(w.states.get(1).cellOrWorld, 61);
  assert.equal(w.status(1).cell, 61, 'the runtime has it in the new room');
  assert.ok(w.moves.some(m => m.id === 1 && m.cell === 61 && m.speed > 0), 'it walks there');
  assert.ok(dist(w.states.get(1).pos, [1200,400,0]) <= 193);
  assert.equal(w.all().unavailable, 0, 'nothing faulted');
  w.stop();
});

test('R3 an owner further than 2048 away in the same room has the pet set down beside them', () => {
  const w = world({ ids:[1], humans:[OWNER], human:{ [OWNER]:{ pos:[200,200,0] } }, population:petPolicy(OWNER) });
  w.advance(3000);
  w.states.get(OWNER).pos = [3100,500,0];
  w.advance(1000);
  assert.ok(w.teleports.some(t => t.id === 1 && dist(t.pos, [3100,500,0]) < 1));
  assert.ok(w.status(1).arrivals >= 1);
  w.stop();
});

test('R4 where no navmesh is read the pet stands where it was set, and goes to its owner again when they move on', () => {
  const w = world({ ids:[1], humans:[OWNER], human:{ [OWNER]:{ pos:[200,200,0] } }, population:petPolicy(OWNER) });
  w.advance(3000);
  w.states.get(OWNER).cellOrWorld = 0x62; w.states.get(OWNER).pos = [50,50,0];
  w.advance(1000);
  assert.ok(w.teleports.some(t => t.id === 1 && t.cell === 0x62), 'set down beside the owner in the room with no navmesh');
  const n = w.moves.length, sets = w.teleports.length;
  w.advance(10000);
  assert.ok(!w.moves.slice(n).some(m => m.id === 1 && m.speed > 0), 'it stands');
  assert.equal(w.teleports.length, sets, 'and is not set down over and over while its owner stays near');
  assert.equal(w.all().unavailable, 0, 'a room with no navmesh is not a fault');
  w.states.get(OWNER).cellOrWorld = 60; w.states.get(OWNER).pos = [900,300,0];
  w.advance(6000);
  assert.ok(w.teleports.some(t => t.id === 1 && t.cell === 60 && t.at > 13000), 'back beside its owner');
  assert.ok(dist(w.states.get(1).pos, [900,300,0]) <= 193);
  w.stop();
});

test('R5 a pet told to stay keeps to where it stood, and follows again when told', () => {
  const w = world({ ids:[1], humans:[OWNER], human:{ [OWNER]:{ pos:[300,300,0] } }, population:petPolicy(OWNER) });
  w.advance(4000);
  const stood = w.states.get(1).pos.slice();
  assert.equal(w.runtime.follow(1, 0), true);
  w.states.get(OWNER).pos = [2000,300,0];
  w.advance(20000);
  assert.ok(dist(w.states.get(1).pos, stood) <= 256 + 1, 'it stays within 256 of where it was told');
  assert.equal(w.teleports.length, 0);
  assert.equal(w.runtime.follow(1, OWNER), true);
  w.advance(10000);
  assert.ok(dist(w.states.get(1).pos, [2000,300,0]) <= 193, 'follows again');
  assert.equal(w.runtime.follow(999, OWNER), false, 'an actor it holds no policy for is refused');
  w.stop();
});

test('R6 a pet picks no fight and nobody picks one with it; the frenzied NPC still sees the owner', () => {
  const w = world({ ids:[1, 2], humans:[OWNER], human:{ [OWNER]:{ pos:[2500,300,0] } },
    npc:{ 1:{ pos:[100,100,0], combatTarget:OWNER, aggression:2 }, 2:{ pos:[150,100,0], aggression:2 } },
    population:(id, state) => id === 1 ? petPolicy(0)(id, state) :
      { home:state.pos.slice(), cell:60, leash:384, swims:false, ambush:false } });
  w.advance(15000);
  assert.ok(!w.attacks.some(a => a.id === 1), 'the pet swung at nobody, not even whom it was told to fight');
  assert.ok(!w.attacks.some(a => a.target === 1), 'nobody swung at the pet');
  w.stop();
  // Without docile the same NPC goes for it: the skip is what holds.
  const v = world({ ids:[1, 2], humans:[OWNER], human:{ [OWNER]:{ pos:[2500,300,0] } },
    npc:{ 1:{ pos:[100,100,0] }, 2:{ pos:[150,100,0], aggression:2 } },
    population:(id, state) => ({ home:state.pos.slice(), cell:60, leash:384, swims:false, ambush:false }) });
  v.advance(15000);
  assert.ok(v.attacks.some(a => a.id === 2 && a.target === 1), 'control: an ordinary NPC is attacked');
  v.stop();
});

test('R7 an owner who is not connected leaves the pet standing', () => {
  const w = world({ ids:[1], humans:[OWNER], human:{ [OWNER]:{ pos:[1500,300,0] } }, population:petPolicy(OWNER) });
  w.advance(500);
  w.disconnect(OWNER);
  const n = w.moves.length;
  w.advance(10000);
  assert.ok(!w.moves.slice(n).some(m => m.id === 1 && m.speed > 0));
  assert.equal(w.teleports.length, 0);
  w.stop();
});

test('R8 a pet brought out where no navmesh is read stands, and is set down beside its owner once they move on', () => {
  const w = world({ ids:[1], humans:[OWNER], npc:{ 1:{ cellOrWorld:0x62, pos:[50,50,0] } },
    human:{ [OWNER]:{ cellOrWorld:0x62, pos:[60,60,0] } }, population:petPolicy(OWNER) });
  w.advance(10000);
  assert.equal(w.all().unavailable, 0, 'not given up on');
  assert.equal(w.teleports.length, 0, 'its owner is beside it, so it stands');
  w.states.get(OWNER).cellOrWorld = 60; w.states.get(OWNER).pos = [900,300,0];
  w.advance(8000);
  assert.ok(w.teleports.some(t => t.id === 1 && t.cell === 60), 'set down beside its owner');
  assert.ok(w.status(1) && w.status(1).cell === 60, 'and walking in the runtime there');
  w.stop();
});

test('R9 a stray tamed where it found no floor becomes a pet waiting for its owner, not one given up on', () => {
  const w = world({ ids:[1], humans:[OWNER], npc:{ 1:{ cellOrWorld:0x62, pos:[50,50,0] } },
    human:{ [OWNER]:{ cellOrWorld:0x62, pos:[60,60,0] } }, population:petPolicy(0) });
  w.advance(10000);
  assert.equal(w.all().unavailable, 1, 'control: a stray with no floor is given up on');
  assert.equal(w.runtime.follow(1, OWNER), true);
  assert.equal(w.all().unavailable, 0);
  w.states.get(OWNER).cellOrWorld = 60; w.states.get(OWNER).pos = [900,300,0];
  w.advance(8000);
  assert.ok(w.status(1) && w.status(1).cell === 60, 'it came to its owner');
  w.stop();
});

// --------------------------------------------------------- the population --

test('P1 the pet marker makes a commanded spawn docile, names its owner, and keeps it off staff\'s lists', () => {
  const ctx = { Map, Set, Math, Number, JSON, Reflect, Error, Array, Object, String };
  vm.createContext(ctx);
  vm.runInContext(POLICY, ctx);
  const props = new Map();
  const api = standInEngine({ makeProperty() {}, setNpcPlacementExclusions() {}, setServerMadeNpcPlacements() {},
    getIdFromDesc: d => parseInt(String(d).split(':')[0], 16), getDescFromId: id => id.toString(16) + ':Skyrim.esm',
    get: (id, p) => p === 'baseDesc' ? 'a:Skyrim.esm' : props.has(id + ':' + p) ? props.get(id + ':' + p) : null,
    set: (id, p, v) => props.set(id + ':' + p, v) });
  const data = { version:1, plugins:['Skyrim.esm'], cut:[], keep:[] };
  const pop = ctx.createNpcPopulation(api, data, ['Skyrim.esm'], null, { run:'run-now' });
  const state = { pos:[10,20,30], cellOrWorld:0x99, isHuman:false };
  const PET = 0xff000060, STRAY = 0xff000061, SPAWN = 0xff000062, OLD = 0xff000063;
  for (const id of [PET, STRAY, SPAWN, OLD]) props.set(id + ':thornswoodNpcCommanded', { run:'run-now' });
  props.set(PET + ':thornswoodNpcPet', { run:'run-now', owner:0xff000a01 });
  props.set(STRAY + ':thornswoodNpcPet', { run:'run-now', den:'bleak-falls-dog' });
  props.set(OLD + ':thornswoodNpcCommanded', { run:'run-before' });
  props.set(OLD + ':thornswoodNpcPet', { run:'run-before', owner:0xff000a01 });
  const pet = plain(pop.configure(PET, state)), stray = plain(pop.configure(STRAY, state)), spawn = plain(pop.configure(SPAWN, state));
  assert.equal(pet.docile, true); assert.equal(pet.follow, 0xff000a01);
  assert.equal(pet.leash, 384);
  assert.equal(stray.docile, true); assert.equal(stray.follow, 0, 'a stray follows nobody');
  assert.ok(!spawn.docile && !spawn.follow, 'an ordinary spawn is not');
  assert.equal(pop.configure(OLD, state), null, 'a pet left from an earlier run is not admitted');
  const STAY = 0xff000064;
  props.set(STAY + ':thornswoodNpcCommanded', { run:'run-now' });
  props.set(STAY + ':thornswoodNpcPet', { run:'run-now', owner:0xff000a01, stay:true });
  const stay = plain(pop.configure(STAY, state));
  assert.equal(stay.docile, true); assert.equal(stay.follow, 0, 'a pet told to stay follows nobody after a reload');
  assert.equal(pop.isTemporary(PET), true, 'a pet goes when it dies, like a spawn nobody kept');
  assert.equal(pop.staffKillable(PET), false); assert.equal(pop.staffKillable(STRAY), false);
  assert.equal(pop.staffKillable(SPAWN), true, 'control: a spawn is staff\'s to kill');
  assert.deepEqual(plain(pop.spawned()).map(s => s.id), [SPAWN], 'only the spawn is on /despawn\'s list');
});

// ------------------------------------------------------------ the block --

const TIERS = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'dungeon-tiers.json'), 'utf8'));
const SHIPPED = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'pets.json'), 'utf8'));
const SELF = 0xff000a01, OTHER = 0xff000a02;
const BEEF = 0x65c99, VENISON = 0x669a2, BREAD = 0x65c97;

function engine(opts = {}) {
  const props = new Map(), actors = new Map(), said = [], logs = [], removed = [], placed = [], follows = [];
  let next = 0xff100000, clock = 1000000;
  const admitted = new Set();
  function put(id, a) { actors.set(id, Object.assign({ isDead:false }, a)); }
  put(SELF, { cell:'234001:Thornswood-Content.esp', pos:[1208,-10900,-2660], profileId:7,
    inventory:{ entries:[{ baseId:BEEF, count:2 }, { baseId:VENISON, count:4 }, { baseId:BREAD, count:1 }] } });
  put(OTHER, { cell:'234001:Thornswood-Content.esp', pos:[1250,-10950,-2660], profileId:8, inventory:{ entries:[] } });
  let online = [SELF, OTHER];
  const mp = standInEngine({
    makeProperty() {},
    getIdFromDesc: d => parseInt(String(d).split(':')[0], 16),
    getDescFromId: id => id.toString(16) + ':Skyrim.esm',
    getNpcAIState: id => { const a = actors.get(id); return { pos:a.pos, cellOrWorld:1, isHuman:false }; },
    place(base) {
      if (opts.placeFails) throw new Error('no such record');
      const id = next++; put(id, { base, cell:'', pos:[0,0,0] }); placed.push(id); return id;
    },
    destroyActor(id) { actors.delete(id); },
    get(id, p) {
      if (id === 0 && p === 'onlinePlayers') return online.slice();
      const a = actors.get(id);
      if (!a) throw new Error('Form ' + id.toString(16) + ' not found');
      if (p === 'isDead') return a.isDead;
      if (p === 'profileId') return a.profileId || -1;
      if (p === 'worldOrCellDesc') return a.cell;
      if (p === 'pos') return a.pos.slice();
      if (p === 'angle') return [0, 0, 90];
      if (p === 'locationalData') return { cellOrWorldDesc:a.cell, pos:a.pos.slice(), rot:[0,0,0] };
      if (p === 'inventory') return plain(a.inventory || { entries:[] });
      return props.has(id + ':' + p) ? plain(props.get(id + ':' + p)) : undefined;
    },
    set(id, p, v) {
      const a = actors.get(id);
      if (!a) throw new Error('Form ' + id.toString(16) + ' not found');
      if (p === 'locationalData') { a.cell = v.cellOrWorldDesc; a.pos = v.pos.slice(); return; }
      if (p === 'inventory') { a.inventory = plain(v); return; }
      props.set(id + ':' + p, plain(v));
    }
  });
  const population = {
    admit(id) { if (opts.admitFails) return false; admitted.add(id); return true; },
    release(id) { admitted.delete(id); }
  };
  const runtime = { enroll() {}, forget() {}, follow(id, owner) { follows.push({ id, owner }); return admitted.has(id); } };
  const intervals = [];
  const g = { __thornswoodNpcPopulation:population, __thornswoodNpcRuntime:runtime,
    __thornswoodToProfile: (pid, line) => said.push({ pid, line }) };
  const ctx = {
    mp, console:{ log: t => logs.push(t) },
    STAFF_DATA:{ 'pets.json':opts.table || SHIPPED, 'dungeon-tiers.json':TIERS },
    require: n => require(n), __dirname: path.join(ROOT, 'game'),
    Date:{ now: () => clock }, Math, JSON, Number, Object, Array, String, Error, Infinity,
    setInterval(fn, ms) { intervals.push({ fn, ms }); return intervals.length; }, clearInterval() {},
    guard: (name, fn) => fn,
    serverRunId: () => 'run-now',
    removeSpawned(id) { removed.push(id); population.release(id); actors.delete(id); return true; },
    withinResourceReach(a, b) {
      const x = actors.get(a), y = actors.get(b);
      return !!x && !!y && x.cell === y.cell && dist(x.pos, y.pos) <= 400;
    },
    idOf: d => parseInt(String(d).split(':')[0], 16),
    mintedEntry: e => !!(e && e.npcEquipment)
  };
  ctx.globalThis = Object.assign(ctx, g);
  vm.createContext(ctx);
  vm.runInContext(PETS, ctx);
  const api = ctx.__thornswoodPets;
  const lines = [];
  return { mp, ctx, api, actors, props, said, logs, removed, placed, follows, intervals, admitted,
    say: (parts, who = SELF) => api.command(parts, who, actors.get(who).profileId, (pid, line) => lines.push({ pid, line })),
    lines, panel: who => props.get(who + ':thornswoodPetView'),
    tick: ms => { clock += ms || 0; api.tick(); },
    offline(id) { online = online.filter(o => o !== id); },
    online(id) { if (!online.includes(id)) online.push(id); },
    clock: () => clock, put };
}

test('B1 the shipped table: every den stood up in its tier\'s room, a tier copy where the tier is not the place\'s own', () => {
  const t = engine();
  const table = t.api.petTable(SHIPPED, TIERS);
  assert.deepEqual(plain(table.refused), [], 'no den refused');
  assert.equal(table.dens.length, 3);
  const bleak = table.dens.find(d => d.key === 'bleak-falls-dog');
  const place = TIERS.places.find(p => p.name === 'Bleak Falls Barrow');
  assert.equal(bleak.cell, place.copies['4'].cells[bleak.room], 'tier 4 of Bleak Falls is its copy of the room');
  assert.match(bleak.cell, /Thornswood-Content\.esp$/);
  // Labyrinthian has tiers 1 to 5 since #9583 (Patrick, C, 20 Dec 2026), so
  // its tier 5 husky is in the tier 5 copy, as Bleak Falls' dog is in its
  // tier 4 copy. Ysgramor's Tomb is tier 5 only: the room itself.
  const husky = table.dens.find(x => x.key === 'labyrinthian-husky');
  const lab = TIERS.places.find(x => x.name === husky.place);
  assert.notEqual(Math.min(...lab.tiers), husky.tier, 'tier 5 is not Labyrinthian\'s own tier');
  assert.equal(husky.cell, lab.copies['5'].cells[husky.room], 'tier 5 of Labyrinthian is its copy of the room');
  assert.match(husky.cell, /Thornswood-Content\.esp$/);
  {
    const d = table.dens.find(x => x.key === 'ysgramors-tomb-wolf');
    const p = TIERS.places.find(x => x.name === d.place);
    assert.equal(Math.min(...p.tiers), d.tier, 'ysgramors-tomb-wolf is in its place\'s own tier');
    assert.equal(d.cell, d.room, 'ysgramors-tomb-wolf stands in the room itself');
  }
  assert.equal(t.placed.length, 3, 'a stray per den at load');
  const strays = t.placed.map(id => t.props.get(id + ':thornswoodNpcPet'));
  assert.deepEqual(strays.map(m => m.den).sort(), ['bleak-falls-dog', 'labyrinthian-husky', 'ysgramors-tomb-wolf']);
  assert.ok(strays.every(m => m.run === 'run-now' && !m.owner));
  assert.ok(t.placed.every(id => t.props.get(id + ':thornswoodNpcCommanded').run === 'run-now'), 'a spawn of this run, temporary');
  const dog = t.placed.find(id => t.props.get(id + ':thornswoodNpcPet').den === 'bleak-falls-dog');
  assert.equal(t.actors.get(dog).cell, bleak.cell);
  assert.equal(t.actors.get(dog).base, 0x23a92, 'a dog from Skyrim.esm');
  assert.deepEqual(t.intervals.map(i => i.ms), [2000]);
});

test('B2 a den the tiers file cannot place is refused by itself, said once, and not stood up', () => {
  const doc = plain(SHIPPED);
  doc.dens.push(Object.assign(plain(doc.dens[0]), { key:'nowhere', place:'Nowhere Barrow' }));
  doc.dens.push(Object.assign(plain(doc.dens[0]), { key:'low', tier:3 }));
  doc.dens.push(Object.assign(plain(doc.dens[0]), { key:'unoffered', tier:5 }));
  doc.dens.push(Object.assign(plain(doc.dens[0]), { key:'odd-room', room:'1:Skyrim.esm' }));
  const t = engine({ table:doc });
  const refused = plain(t.api.petTable(doc, TIERS).refused).map(r => r.key);
  assert.deepEqual(refused, ['nowhere', 'low', 'unoffered', 'odd-room']);
  assert.equal(t.placed.length, 3);
  assert.equal(t.logs.filter(l => /den nowhere/.test(l)).length, 1);
  assert.throws(() => t.api.petTable(Object.assign(plain(SHIPPED), { version:2 }), TIERS));
  const cc = plain(SHIPPED); cc.kinds.dog.base = 'not a record';
  assert.throws(() => t.api.petTable(cc, TIERS), /kind dog/);
});

function dogOf(t) { return t.placed.find(id => (t.props.get(id + ':thornswoodNpcPet') || {}).den === 'bleak-falls-dog'); }

test('B3 E on the stray opens its panel with the three conditions; Tame is off until they are all met', () => {
  const t = engine();
  const dog = dogOf(t);
  t.actors.get(SELF).inventory = { entries:[{ baseId:BEEF, count:1 }, { baseId:VENISON, count:1, npcEquipment:true }] };
  assert.equal(t.api.pressed(SELF, dog), true);
  let v = t.panel(SELF);
  assert.equal(v.open, true);
  assert.deepEqual(v.meets.map(m => m.ok), [true, true, false], 'one piece is not three, and NPC gear is not food');
  assert.match(v.meets[2].text, /You carry 1 of the 3/);
  assert.equal(v.buttons.find(b => b.do === 'tame').off, true);
  t.say(['/pet', 'tame']);
  assert.equal(t.props.get(SELF + ':thornswoodPet'), undefined, 'nothing tamed');
  assert.match(t.panel(SELF).note, /It wants 3 pieces/);
  t.actors.get(SELF).inventory = { entries:[{ baseId:BEEF, count:2 }, { baseId:VENISON, count:4 }, { baseId:BREAD, count:1 }] };
  t.api.pressed(SELF, dog);
  v = t.panel(SELF);
  assert.deepEqual(v.meets.map(m => m.ok), [true, true, true]);
  assert.equal(v.buttons.find(b => b.do === 'tame').off, false);
  // Too far away: nothing opens.
  t.actors.get(OTHER).pos = [5000, 5000, 0];
  const before = t.panel(OTHER);
  assert.equal(t.api.pressed(OTHER, dog), true, 'still theirs to answer');
  assert.equal(t.panel(OTHER), before);
});

test('B4 Tame takes the food, writes the pet on the character, and the stray follows; the den fills again later', () => {
  const t = engine();
  const dog = dogOf(t);
  t.api.pressed(SELF, dog);
  t.say(['/pet', 'tame']);
  const rec = t.props.get(SELF + ':thornswoodPet');
  assert.equal(rec.kind, 'dog'); assert.equal(rec.from, 'Bleak Falls Barrow');
  const inv = t.actors.get(SELF).inventory.entries;
  assert.deepEqual(inv, [{ baseId:VENISON, count:3 }, { baseId:BREAD, count:1 }], 'two beef and one venison eaten, the bread kept');
  assert.deepEqual(t.props.get(dog + ':thornswoodNpcPet'), { run:'run-now', owner:SELF });
  assert.deepEqual(t.follows.at(-1), { id:dog, owner:SELF });
  assert.match(t.lines.at(-1).line, /It is yours now/);
  assert.equal(t.panel(SELF).open, false);
  // A second tame at the same den: the den is empty until restMinutes.
  t.tick(1000);
  assert.equal(t.placed.length, 3, 'no new stray yet');
  t.tick(SHIPPED.restMinutes * 60000);
  assert.equal(t.placed.length, 4, 'a new stray in the den');
  assert.equal(t.actors.get(t.placed[3]).cell, '234001:Thornswood-Content.esp');
  // One pet a character.
  t.api.pressed(SELF, t.placed[3]);
  assert.equal(t.panel(SELF).meets[1].ok, false);
  t.say(['/pet', 'tame']);
  assert.equal(t.props.get(SELF + ':thornswoodPet').at, rec.at, 'the first pet is kept, no second');
});

test('B5 the pet leaves the world with its owner and comes back beside them', () => {
  const t = engine();
  const dog = dogOf(t);
  t.api.pressed(SELF, dog); t.say(['/pet', 'tame']);
  t.offline(SELF);
  t.tick(2000);
  assert.deepEqual(t.removed, [dog], 'gone with its owner');
  t.actors.get(SELF).cell = '1a26f:Skyrim.esm'; t.actors.get(SELF).pos = [100, 200, 300];
  t.online(SELF);
  t.tick(2000);
  const back = t.placed.at(-1);
  assert.notEqual(back, dog);
  assert.equal(t.actors.get(back).cell, '1a26f:Skyrim.esm');
  assert.deepEqual(t.actors.get(back).pos, [100, 200, 300]);
  assert.deepEqual(t.props.get(back + ':thornswoodNpcPet'), { run:'run-now', owner:SELF });
  assert.ok(t.admitted.has(back));
  t.tick(2000);
  assert.equal(t.placed.at(-1), back, 'one pet, not one a tick');
});

test('B6 a pet that falls comes back backMinutes later and its owner is told', () => {
  const t = engine();
  const dog = dogOf(t);
  t.api.pressed(SELF, dog); t.say(['/pet', 'tame']);
  t.actors.get(dog).isDead = true;
  t.tick(2000);
  assert.ok(t.said.some(s => s.pid === 7 && /has fallen.*30 minutes/.test(s.line)));
  const count = t.placed.length;
  t.tick(60000);
  assert.equal(t.placed.length, count, 'not yet');
  t.tick(SHIPPED.backMinutes * 60000);
  assert.equal(t.placed.length, count + 1, 'back');
  assert.equal(t.props.get(SELF + ':thornswoodPet').back, undefined, 'the wait is wiped once it is back');
  assert.equal(t.api.isPet(dog) || t.api.isPet(t.placed.at(-1)), true);
});

test('B7 Stay, Follow and Let it go are buttons on the pet\'s own panel; somebody else\'s pet only says whose it is', () => {
  const t = engine();
  const dog = dogOf(t);
  t.api.pressed(SELF, dog); t.say(['/pet', 'tame']);
  assert.equal(t.api.pressed(OTHER, dog), true);
  assert.ok(t.said.some(s => s.pid === 8 && /somebody's pet/.test(s.line)));
  assert.equal(t.panel(OTHER), undefined, 'no panel for them');
  t.api.pressed(SELF, dog);
  assert.deepEqual(t.panel(SELF).buttons.map(b => b.do), ['close', 'free', 'stay']);
  t.say(['/pet', 'stay']);
  assert.deepEqual(t.follows.at(-1), { id:dog, owner:0 });
  assert.equal(t.props.get(dog + ':thornswoodNpcPet').stay, true, 'staying is on its marker, for a reload');
  t.api.pressed(SELF, dog);
  assert.deepEqual(t.panel(SELF).buttons.map(b => b.do), ['close', 'free', 'follow']);
  t.say(['/pet', 'follow']);
  assert.deepEqual(t.follows.at(-1), { id:dog, owner:SELF });
  assert.equal(t.props.get(dog + ':thornswoodNpcPet').stay, undefined);
  t.api.pressed(SELF, dog);
  t.say(['/pet', 'free']);
  assert.deepEqual(t.panel(SELF).buttons.map(b => b.do), ['close', 'freeyes'], 'asked twice');
  t.say(['/pet', 'freeyes']);
  assert.equal(t.props.get(SELF + ':thornswoodPet'), null);
  assert.ok(t.removed.includes(dog));
  t.tick(2000);
  assert.ok(!t.placed.slice(3).length, 'and it does not come back');
  assert.equal(t.api.pressed(SELF, 0x1234), false, 'anybody else is not a pet');
});

test('B8 a pet that cannot come out is said once for that room, and tried again elsewhere', () => {
  const t = engine({ admitFails:false });
  const dog = dogOf(t);
  t.api.pressed(SELF, dog); t.say(['/pet', 'tame']);
  t.offline(SELF); t.tick(2000);
  t.ctx.__thornswoodNpcPopulation.admit = () => false;
  t.online(SELF);
  const before = t.placed.length;
  t.tick(2000); t.tick(2000); t.tick(2000);
  assert.equal(t.placed.length, before + 1, 'one try in this room, not one a tick');
  assert.equal(t.logs.filter(l => /could not come out/.test(l)).length, 1);
  assert.ok(t.removed.includes(t.placed.at(-1)), 'nothing is left of the try');
  t.actors.get(SELF).cell = '1a26f:Skyrim.esm';
  t.tick(2000);
  assert.equal(t.placed.length, before + 2, 'tried again in the next room');
});

test('B9 a server with no NPC population stands nothing up and says so', () => {
  const t = engine({ placeFails:true });
  assert.equal(t.placed.length, 0);
  assert.ok(t.logs.some(l => /could not stand a stray up: no such record/.test(l)));
  const n = t.logs.length;
  t.tick(SHIPPED.restMinutes * 60000 * 2);
  assert.equal(t.logs.length, n, 'not tried on a timer');
});

// ------------------------------------------------------------- the wiring --

const src = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
test('W1 the shipped kinds are Special Edition animals with no name of their own, and their food is meat', () => {
  for (const [key, k] of Object.entries(SHIPPED.kinds)) {
    assert.match(k.base, /:(Skyrim|Dawnguard|Dragonborn|HearthFires)\.esm$/, key + ' is from the game\'s own masters');
    assert.ok(['Dog', 'Husky', 'Wolf'].includes(k.name), key + ' is a plain kind of animal');
    assert.ok(k.food.every(f => /:Skyrim\.esm$/.test(f[0])));
  }
  assert.ok(SHIPPED.dens.every(d => d.tier >= 4 && d.tier <= 5), 'dens only in tier 4 and 5');
});
test('W2 E reaches the pets first, the panel is a button page with no typed line, and /pet is never typed', () => {
  const teleport = src('game/gamemode/teleport.ts');
  assert.match(teleport, /petsApi\.pressed\(actorId/);
  assert.match(teleport, /word === '\/pet'/);
  const page = src('game/ui/thornswood-pet.js');
  assert.match(page, /window\.thornswoodPet\s*=/);
  assert.match(page, /'\/pet ' \+/);
  const front = src('game/plugins/thornswood-front.js');
  assert.match(front, /'thornswood-pet\.js'/);
  assert.match(front, /pet: 'thornswoodPet'/);
  assert.ok(require('../../scripts/dev/Build-StaffData.js').FILES.includes('pets.json'));
  const events = src('game/gamemode/event-handlers.ts');
  assert.match(events, /deadIsPet/);
  assert.match(src('game/gamemode/scripted-activators.ts'), /Nothing is taken from a pet/);
  assert.ok(fs.existsSync(path.join(ROOT, 'docs', 'systems', 'pets.md')), 'the page');
});

console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
