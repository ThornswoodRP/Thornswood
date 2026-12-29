'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const source = fs.readFileSync(path.join(__dirname, '../../game/gamemode.js'), 'utf8');
const begin = source.indexOf('// NPC SERVER RUNTIME BEGIN');
const end = source.indexOf('// NPC SERVER RUNTIME END');
assert.ok(begin >= 0 && end > begin, 'Test the production runtime block');
const plain = value => JSON.parse(JSON.stringify(value));

// Valid TES5 NVNM geometry; flags and reciprocal links are independent.
// doors: [triangle, door] pairs, after the (absent) links to other meshes.
function geometry(vertices, triangles, flags = [], reciprocal = true, doors = []) {
  const b = Buffer.alloc(24 + vertices.length * 12 + triangles.length * 16 + (doors.length && 8+doors.length*10));
  doors.forEach(([triangle, door], i) => {
    const at = b.length-doors.length*10+i*10;
    b.writeUInt16LE(triangle, at); b.writeUInt32LE(door, at+6);
  });
  if (doors.length) b.writeUInt32LE(doors.length, b.length-doors.length*10-4);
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
      const neighbor = reciprocal ? triangles.findIndex((other, k) =>
        k !== i && edge.every(v => other.includes(v))) : -1;
      b.writeInt16LE(neighbor, at + 6 + j * 2);
    }
    b.writeUInt16LE(flags[i] || 0, at + 12);
  });
  return { data: b, vertices, triangles };
}
const square = () => geometry([[0,0,0],[600,0,0],[0,600,0],[600,600,0]], [[0,1,2],[1,3,2]]);
const isolated = flags => geometry([[0,0,0],[300,0,0],[0,300,0]], [[0,1,2]], flags);
function inside(points, p, lift = 0) {
  const signs = points.map((a, i) => {
    const b = points[(i + 1) % 3];
    return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  });
  const [a,b,c] = points;
  const area = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  if (Math.abs(area) < 0.01) return false;
  const u = ((p[0]-a[0])*(c[1]-a[1])-(p[1]-a[1])*(c[0]-a[0]))/area;
  const v = ((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))/area;
  const height = a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]);
  return Math.abs(p[2]-height-lift) < 0.01 &&
    (signs.every(v => v >= -0.01) || signs.every(v => v <= 0.01));
}
function contains(mesh, p, lift = 0) {
  if (Array.isArray(mesh)) return mesh.some(part => contains(part, p, lift));
  return mesh.triangles.some(t => inside(t.map(i => mesh.vertices[i]), p, lift));
}
function actor(overrides = {}) {
  return Object.assign({ pos:[10,10,0], rot:[0,0,0], cellOrWorld:60,
    isDead:false, isDisabled:false, aggression:0, confidence:3,
    factions:[], combatTarget:0, canSwim:false, canFly:false, immobile:false,
    aggroRadius:[0,0,0],meleeReach:128,meleeAllowance:32,
    // getNpcAIState's walk and run (#7312): NPC_Default_MT, every playable race's.
    walkSpeed:80.1,runSpeed:370 }, overrides);
}

function fixture(options = {}) {
  const context = { Buffer, Math, Date, Number, Map, Set, JSON, __thornswoodRisen:options.risen };
  vm.createContext(context);
  vm.runInContext(source.slice(begin, end), context);
  assert.equal(typeof context.startSharedNpcServerRuntime, 'function',
    'A shared production entry must replace the single-actor deployed entry');
  let time = options.start || 0, sequence = 0, callback = null;
  const pending = new Map(), states = new Map(), persisted = new Map(), writes = [];
  // A spawn made in this run of the server (#2623); kept and temporary are
  // checked in test-npc-population-runtime.js.
  for(const id of options.commanded || []) persisted.set(id+':thornswoodNpcCommanded',{run:'run-now'});
  const ids = options.ids || Array.from({length:options.count || 3}, (_, i) => i + 1);
  ids.forEach(id => states.set(id, actor(options.npc && options.npc[id])));
  const humanIds = options.humans || [];
  humanIds.forEach(id => states.set(id, actor(options.human && options.human[id])));
  // An NPC has to see or hear a person (#10552). One whose test says nothing
  // of the way it faces faces the first of the people, so each test here is
  // about what it is about; the tests of sight say where everybody looks.
  if (humanIds.length) for (const id of ids) {
    if (options.npc && options.npc[id] && options.npc[id].rot) continue;
    const s = states.get(id), p = states.get(humanIds[0]).pos;
    s.rot = [0, 0, Math.atan2(p[0]-s.pos[0], p[1]-s.pos[1])*180/Math.PI];
  }
  let online = humanIds.slice();
  const originalIds = [...states.keys()], moved = new Set(), controlled = new Set();
  const moves = [], setDowns = [], attacks = [], attackAttempts = [], logs = [], controlEvents = [], snapshots = [], swaps = [], teleports = [], sheathes = [], shots = [], guards = [];
  const meshes = options.meshes || new Map([[60, square()]]);
  const navLookedUp = new Set();
  const budgetViolations = [];
  const mappingCalls = [], policyEvents = [];
  let loadedLookups = 0;
  let runtime;
  function spend(key, amount = 1) {
    assert.ok(callback, 'API work must run inside a scheduled callback');
    callback[key] = (callback[key] || 0) + amount;
    const limits = { load:8, prepare:4, background:64, near:32 };
    const message = `${key} budget exceeded: ${callback[key]}`;
    if (callback[key] > limits[key]) budgetViolations.push(message);
    assert.ok(callback[key] <= limits[key], message);
  }
  const timers = {
    setTimeout(fn, delay) {
      assert.ok(Number.isFinite(delay) && delay >= 0);
      const handle = ++sequence;
      pending.set(handle, {fn, at:time + delay});
      return handle;
    },
    clearTimeout(handle) { pending.delete(handle); }
  };
  const api = standInEngine({
    getLoadedNpcIds() { loadedLookups++; return ids.slice().sort((a,b) => a-b); },
    loadNpcBatch(cursor, limit) {
      assert.ok(Number.isInteger(limit) && limit > 0 && limit <= 8);
      spend('load', Math.min(limit, ids.length - cursor));
      return {nextCursor:Math.min(cursor + limit, ids.length), total:ids.length,
        actorIds:ids.slice(cursor, cursor + limit)};
    },
    makeProperty() {},
    setServerMadeNpcPlacements() {},
    setNpcPlacementExclusions() {},
    getNpcAIState(id) {
      if (options.badState === id) throw new Error('one malformed actor');
      assert.ok(states.has(id), `unknown actor ${id}`);
      const state = plain(states.get(id));
      // A blow is as old as the read that first showed it, unless a test says.
      if (state.combatTarget && states.get(id).struckAt === undefined) state.struckAt = states.get(id).struckAt = time;
      if (state.struckAt !== undefined) state.combatTargetAge = time-state.struckAt;
      if (options.swing && state.swungAt !== undefined) {
        state.swingEndsIn = Math.max(0, state.swungAt+options.swing.length-time);
        state.swingHitsIn = Math.max(0, state.swungAt+options.swing.hit-time);
      }
      return state;
    },
    getFactionReactions() { return plain(options.reactions || []); },
    get(id, prop) {
      // A gate's live state (#9536): disabled, and the last animation played.
      if (options.gateState && options.gateState.has(id)) return options.gateState.get(id)[prop] ?? null;
      if (options.doors && options.doors.has(id)) return prop === 'isOpen' ? !!options.doors.get(id).open : false;
      if (id === 0 && prop === 'onlinePlayers') {
        if (options.onlineFails && options.onlineFails()) throw new Error('observer list unreadable');
        return online.slice();
      }
      assert.ok(states.has(id), `unknown property actor ${id}`);
      const state = states.get(id);
      if (prop === 'locationalData') return {pos:state.pos.slice(), rot:state.rot.slice(),
        cellOrWorldDesc:state.cellOrWorld.toString(16) + ':Skyrim.esm'};
      if (prop === 'isDead' || prop === 'isDisabled') return state[prop];
      if (prop === 'baseDesc') return 'a:Skyrim.esm';
      if (prop === 'percentages') return {health:state.health === undefined ? 1 : state.health, magicka:1, stamina:1};
      if (options.badProfile === id) throw new Error('one corrupt routine profile');
      return persisted.has(id + ':' + prop) ? plain(persisted.get(id + ':' + prop)) : null;
    },
    set(id, prop, value) {
      persisted.set(id + ':' + prop, plain(value));
      writes.push({id, prop, at:time, value:plain(value)});
      // The engine teleports an actor whose locationalData is written.
      if (prop === 'locationalData') {
        const state = states.get(id);
        state.pos = value.pos.slice(); state.rot = value.rot.slice();
        teleports.push({id, pos:value.pos.slice(), at:time});
      }
    },
    getIdFromDesc(desc) { return parseInt(desc.split(':')[0], 16); },
    getDescFromId(id) { return id.toString(16)+':Skyrim.esm'; },
    getNavmeshRecords(cell) {
      if (options.badNavCell === cell) throw new Error('one unreadable navmesh');
      if (options.records) return [...options.records].filter(([,record]) => record.cell === cell)
        .map(([id]) => id);
      return meshes.has(cell) ? [cell + 1000000] : [];
    },
    lookupEspmRecordById(id) {
      if (options.doors && options.doors.has(id)) return {record:{fields:options.doors.get(id).load ? [{type:'XTEL'}] : []}};
      if (options.gateScripts && options.gateScripts.has(id))
        return {record:{fields:[{type:'VMAD',data:Buffer.from(options.gateScripts.get(id),'latin1')}]}};
      if (options.records) {
        const record = options.records.get(id);
        if (!record) throw new Error('missing mesh record');
        navLookedUp.add(record.cell);
        return {record:{fields:[{type:'NVNM',data:record.mesh.data}]},
          toGlobalRecordId(local) {
            mappingCalls.push({id,local});
            return record.mapping.get(local) || 0;
          }};
      }
      const mesh = meshes.get(id - 1000000);
      if (!mesh) throw new Error('missing mesh record');
      navLookedUp.add(id - 1000000);
      return {record:{fields:[{type:'NVNM', data:mesh.data}]}};
    },
    setNpcServerControlled(id, on) {
      assert.ok(ids.includes(id), 'Authority must preserve loaded NPC identities');
      controlEvents.push({id, on, at:time});
      policyEvents.push({kind:"control",id,on,at:time,spawnDelay:persisted.get(id+":spawnDelay")});
      if (on) {
        spend('prepare');
        const state = states.get(id);
        if (state.isHuman || state.profileId >= 0) throw new Error('Native authority rejects human identities');
        controlled.add(id);
      } else controlled.delete(id);
    },
    updateNpcMovement(id, pos, rot, speed, direction = 0) {
      assert.ok(controlled.has(id), 'Movement requires server authority');
      const state = states.get(id), mesh = meshes.get(state.cellOrWorld);
      assert.ok(!state.isDead && !state.isDisabled && !state.immobile, 'Inactive NPCs pause');
      assert.ok(pos.length === 3 && pos.every(Number.isFinite));
      assert.ok(rot.length === 3 && rot.every(Number.isFinite));
      // MpActor::UpdateServerMovement: no faster than its run (#7312).
      assert.ok(Number.isFinite(speed) && speed >= 0 && speed <= state.runSpeed);
      const nearby = online.some(h => states.get(h).cellOrWorld === state.cellOrWorld &&
        Math.hypot(...states.get(h).pos.map((v,i) => v-state.pos[i])) <= 4096);
      spend(nearby ? 'near' : 'background');
      // A walker found off its navmesh is set down onto it where it stands
      // (#6474): a move in place, straight down or up onto the surface.
      const setDown = speed === 0 && pos[0] === state.pos[0] && pos[1] === state.pos[1] &&
        pos[2] !== state.pos[2] && contains(mesh, pos);
      if (setDown) setDowns.push({id, from:state.pos.slice(), pos:pos.slice(), at:time});
      const lift = 0;
      // Ids in options.free are held to their own test's rule instead.
      if (!setDown && !(options.free && options.free.has(id))) {
        assert.ok(contains(mesh, pos, lift), 'Movement stays in a walkable triangle');
        for (let fraction = 0; fraction <= 1; fraction += 0.1) {
          assert.ok(contains(mesh, state.pos.map((v,i) => v+(pos[i]-v)*fraction), lift),
            'Every movement segment must stay on the local surface');
        }
      }
      if (Math.hypot(...pos.map((v,i) => v-state.pos[i])) > 0.001) moved.add(id);
      moves.push({id, pos:pos.slice(), from:state.pos.slice(), at:time, speed, rot:rot.slice(), direction});
      snapshots.push({id,pos:pos.slice(),at:time,speed,
        runMode:speed > state.walkSpeed ? 'Running' : speed > 0 ? 'Walking' : 'Standing',reliable:false});
      state.pos = pos.slice(); state.rot = rot.slice();
    },
    stopNpcMovement(id) {
      assert.ok(controlled.has(id),'Stopping movement requires retained server authority');
      const state = states.get(id);
      snapshots.push({id,pos:state.pos.slice(),at:time,speed:0,runMode:'Standing',reliable:true});
    },
    // MpActor::SheatheServerWeapon (#7312); serverNpcAttack draws.
    sheatheNpcWeapon(id) {
      assert.ok(controlled.has(id),'Sheathing requires server authority');
      const state = states.get(id);
      assert.ok(!state.isDead && !state.isDisabled,'Only a living NPC sheathes');
      sheathes.push({id,at:time,drawn:!!state.isWeapDrawn});
      state.isWeapDrawn = false;
    },
    getServerNpcMoves(id) {
      return Object.assign({power:false, bash:false, shield:false}, states.get(id).moves);
    },
    // MpActor::SetServerBlocking (#10552).
    setNpcBlocking(id, up) {
      assert.ok(controlled.has(id));
      const state = states.get(id);
      state.isBlocking = up && !!(state.moves && state.moves.shield) && !!state.isWeapDrawn;
      guards.push({id, up:state.isBlocking, at:time});
      return state.isBlocking;
    },
    serverNpcAttack(id, target, blow = 'swing') {
      assert.ok(controlled.has(id));
      const attacker = states.get(id),victim = states.get(target);
      const attack = {id,target,at:time,blow,distance:Math.hypot(...attacker.pos.map((v,i) =>
        v-victim.pos[i]))};
      attackAttempts.push(attack);
      attacker.isWeapDrawn = true;
      if(!Number.isFinite(attacker.meleeReach) || attacker.meleeReach <= 0 ||
          attack.distance > Math.min(300,attacker.meleeReach+victim.meleeAllowance)) return false;
      // A swing lasts as long as its test says (swingEndsIn counts down).
      if (options.swing) {
        if (time < (attacker.swungAt ?? -Infinity)+options.swing.length) return false;
        attacker.swungAt = time;
      }
      if (blow !== 'bash') attacker.isBlocking = false;
      attacks.push(attack);
      return true;
    },
    // ActionListener::ServerNpcShoot (#10192): how long the shot keeps it busy.
    serverNpcShoot(id, target) {
      assert.ok(controlled.has(id));
      const archer = states.get(id);
      assert.ok(Math.hypot(...archer.pos.map((v,i) => v-states.get(target).pos[i])) <= archer.shotRange);
      shots.push({id,target,at:time,from:archer.pos.slice()});
      return 2500;
    },
    // ActionListener::ServerNpcSwapWeapon (#10192): the bow for the blade in
    // the pack, or back. An archer here carries both when it has spareBlade.
    serverNpcSwapWeapon(id) {
      assert.ok(controlled.has(id));
      const archer = states.get(id), range = archer.shotRange;
      if (!archer.spareBlade && !(archer.spareShotRange > 0)) return false;
      archer.shotRange = archer.spareShotRange || 0;
      archer.spareShotRange = archer.spareBlade ? range : 0;
      archer.spareBlade = !archer.spareBlade;
      swaps.push({id,at:time,to:archer.spareBlade ? 'bow' : 'blade'});
      return true;
    },
    place() { assert.fail('No new cast members'); },
    // The engine's Obstacle placements by place (#9536).
    ...(options.gates ? {getNavmeshObstacles(cell) { return plain(options.gates.filter(g => g.cell === cell)); }} : {}),
    destroyActor() { assert.fail('No cast removals'); }
  });
  let population = options.population ? {
    configure(id,state) {
      policyEvents.push({kind:"configure",id,at:time});
      return options.population(id,plain(state),api);
    }
  } : undefined;
  if(options.populationData) {
    const policyBegin=source.indexOf('// NPC POPULATION POLICY BEGIN');
    const policyEnd=source.indexOf('// NPC POPULATION POLICY END');
    vm.runInContext(source.slice(policyBegin,policyEnd),context);
    population=context.createNpcPopulation(api,options.populationData,['Skyrim.esm'],null,{run:'run-now'});
  }
  if(options.purses) {
    population={...population,configure:() => null,merchantStats:() => options.purses};
    context.__thornswoodMerchantTrade={nativeReady:() => true};
  }
  // How often each of the runtime's tasks reads the clock (#3181): a read
  // per NPC it looks at, so it counts how many a pass looks at.
  const reads = new Map();
  // How many times each of the runtime's tasks ran (#7738).
  const ran = new Map();
  let task = '';
  runtime = context.startSharedNpcServerRuntime(api, timers, () => { reads.set(task, (reads.get(task) || 0) + 1); return time; },
    text => logs.push(text), population, Object.assign({startPose:options.startPose,fightBegan:options.fightBegan,stealth:options.stealth}, options.fight));
  function advance(ms) {
    const until = time + ms;
    let runs = 0;
    while (pending.size) {
      const [handle, task] = [...pending].sort((a,b) => a[1].at-b[1].at || a[0]-b[0])[0];
      if (task.at > until) break;
      time = task.at; pending.delete(handle); callback = {};
      const named = task.fn.npcRuntimeTask || '';
      ran.set(named, (ran.get(named) || 0) + 1);
      try { taskName(named); task.fn(); } finally { callback = null; taskName(''); }
      assert.ok(++runs < 30000, 'Each turn must yield rather than reschedule endlessly');
    }
    time = until;
    // The runtime deliberately catches individual failures. It must not hide
    // an exceeded scheduling budget by treating our assertion as an NPC fault.
    assert.deepEqual(budgetViolations, [], 'No callback may exceed its budget');
    assert.deepEqual([...states.keys()], originalIds, 'The current cast is preserved');
  }
  function taskName(name) { task = name; }
  function stop() { runtime.stop(); assert.equal(pending.size, 0, 'Stop cancels every timer'); }
  return {api, states, ids, moved, controlled, moves, setDowns, attacks,attackAttempts,logs,controlEvents,mappingCalls,snapshots,teleports,writes,sheathes,shots,swaps,guards,runtime:() => runtime,
    timers, policyEvents, loadedLookups:() => loadedLookups,
    addNpc(id, overrides = {}) {
      assert.ok(!states.has(id)); ids.push(id); states.set(id,actor(overrides));
      originalIds.push(id);
    },
    time:() => time, status:() => plain(runtime.getStatus()), reads, ran,
    advance, stop, disconnect(id) { online = online.filter(other => other !== id); },
    forget(id) { runtime.forget(id); }, activity:() => runtime.activity()};
}

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); console.log('PASS ' + name); passed++; }
  catch (error) { console.error('FAIL ' + name + ': ' + error.message); failed++; }
}

test('All eligible loaded identities move unattended, with no cast changes', () => {
  const f = fixture({ids:[11,42,103,9001]});
  f.advance(30000);
  assert.deepEqual([...f.moved].sort((a,b) => a-b), f.ids);
  assert.equal(f.controlled.size, f.ids.length);
  f.stop();
});
// #6620: a coach driver's game sits him on his carriage's seat, so the server
// holds him where the seat puts him and never walks him off it.
test('A seated NPC is put on its seat once and never walked', () => {
  const seat = {pos:[200,200,132.35], rot:[0,0,188.1]};
  const f = fixture({ids:[1,2], free:new Set([1]), population:id =>
    Object.assign({home:[10,10,0], cell:60, leash:512, swims:false, ambush:false}, id === 1 ? {seat} : {})});
  f.advance(61000);
  const seated = f.moves.filter(m => m.id === 1);
  assert.equal(seated.length, 1, 'one move, onto the seat');
  assert.deepEqual(seated[0].pos, seat.pos);
  assert.equal(seated[0].speed, 0);
  assert.deepEqual(plain(f.states.get(1).rot), seat.rot);
  assert.ok(f.moved.has(2), 'the one without a seat still walks');
  assert.match(f.activity(), / 1 seated,/, 'the server\'s line counts it');
  f.stop();
});
// #4641: a guild trader keeps shop hours on the server's game clock, the UTC
// hour (GameClock.h), so the fixture's clock starts at a time of day.
const HOUR = 3600000;
// An 8 by 8 grid of 75-unit squares, two triangles each, over 0 to 600.
function grid() {
  const vertices = [], triangles = [];
  for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) vertices.push([x * 75, y * 75, 0]);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const a = y * 9 + x, b = a + 1, c = a + 9, d = c + 1;
    triangles.push([a, b, c], [b, d, c]);
  }
  return geometry(vertices, triangles);
}
test('Madena faces into White Hall at rest and follows her route while walking (#9511)', () => {
  const id=0x1a6c3, home=[300,300,0], cell=0x13a80;
  const f=fixture({ids:[id],start:12*HOUR,meshes:new Map([[cell,grid()]]),
    humans:[100],human:{100:{pos:[310,310,0],cellOrWorld:cell}},
    npc:{[id]:{cellOrWorld:cell,pos:home.slice(),rot:[0,0,260]}},
    populationData:{version:1,plugins:['Skyrim.esm'],cut:[],
      merchantRoles:{'1a6c3:Skyrim.esm':'Enchanter'},
      keep:[['1a6c3:Skyrim.esm','a:Skyrim.esm','13a80:Skyrim.esm',home,512,360,
        'trader','city',null,null,null,4,'breton','Enchanter']]}});
  f.advance(30000);
  const pauses=f.moves.filter(m=>m.speed===0), walks=f.moves.filter(m=>m.speed>0);
  assert.ok(pauses.length && walks.length,JSON.stringify(f.errors));
  assert.ok(pauses.every(m=>m.rot[2]===90));
  for(const m of walks)
    assert.equal(m.rot[2],Math.atan2(m.pos[0]-m.from[0],m.pos[1]-m.from[1])*180/Math.PI);
  f.stop();
});

const POST = [300, 300, 0];
const trader = work => () => Object.assign({home:POST.slice(), cell:60, leash:512, swims:false, ambush:false},
  work ? {work:{from:8, to:20, radius:128}} : {});
const fromPost = p => Math.hypot(p[0] - POST[0], p[1] - POST[1]);
test('Traders examine their wares between walks and stop before a fight (#9034)', () => {
  const f=fixture({ids:[7],start:12*HOUR,meshes:new Map([[60,grid()]]),
    npc:{7:{pos:POST.slice()}},humans:[100],human:{100:{pos:POST.slice()}},population:trader(true)});
  const events=[];
  f.api.playNpcIdle=(id,name)=>events.push({id,name,at:f.time(),move:f.moves.at(-1)});
  f.advance(45000);
  assert.ok(events.length>=4,JSON.stringify(events));
  for(const [i,event] of events.entries()) {
    assert.equal(event.id,7);
    assert.equal(event.name,i%2 ? 'IdleForceDefaultState' : 'IdleExamine');
    assert.equal(event.move.speed,0);
    assert.ok(fromPost(event.move.pos)<=128);
  }
  for(let i=0;i<250 && events.at(-1).name!=='IdleExamine';i++) f.advance(100);
  assert.equal(events.at(-1).name,'IdleExamine');
  f.states.get(7).combatTarget=100;
  f.advance(1000);
  assert.equal(events.at(-1).name,'IdleForceDefaultState');
  assert.ok(f.attacks.length && f.attacks[0].at>=events.at(-1).at);
  f.stop();
});
test('When the engine declines a shop animation the trader still walks and tries again on another break (#9034)', () => {
  const f=fixture({ids:[7],start:12*HOUR,meshes:new Map([[60,grid()]]),
    npc:{7:{pos:POST.slice()}},humans:[100],human:{100:{pos:POST.slice()}},population:trader(true)});
  const attempts=[];
  f.api.playNpcIdle=(id,name)=>{
    attempts.push(f.time());
    if(attempts.length===1) throw new Error('An idle needs the weapon away');
  };
  f.advance(45000);
  assert.ok(attempts.length>1 && attempts[1]-attempts[0]>2000,'no retry on the same pause');
  assert.ok(f.moves.some(m=>m.speed && m.at>attempts[0] && m.at<attempts[1]));
  f.stop();
});
test('Off duty, off the job or unseen, a trader has no shop gesture (#9034)', () => {
  for(const [start,seen,work] of [[2,true,true],[12,false,true],[12,true,false]]) {
    const f=fixture({ids:[7],start:start*HOUR,meshes:new Map([[60,grid()]]),
      npc:{7:{pos:POST.slice()}},humans:seen ? [100] : [],population:trader(work)});
    const events=[];
    f.api.playNpcIdle=(id,name)=>events.push(name);
    f.advance(50000);
    assert.deepEqual(events,[]);
    f.stop();
  }
});
test('A trader in its shop hours walks back to its post and stays there', () => {
  const f = fixture({ids:[7], start:12 * HOUR, meshes:new Map([[60, grid()]]),
    npc:{7:{pos:[40, 40, 0]}}, population:trader(true)});
  // Nobody is near, so it takes one leg of its way every 15 s (#3181).
  f.advance(600000);
  const moves = f.moves.filter(m => m.id === 7);
  const arrived = moves.findIndex(m => fromPost(m.pos) <= 128);
  assert.ok(arrived >= 0, 'it reaches its post');
  assert.ok(moves.slice(arrived).every(m => fromPost(m.pos) <= 128), 'and never leaves it in its hours');
  assert.ok(moves.slice(arrived + 1).some(m => m.speed > 0), 'it still moves about at its post');
  assert.ok(fromPost(f.states.get(7).pos) <= 128);
  f.stop();
});
// Out of its hours nothing sends it to its post: from the same corner it
// keeps to wherever its wander takes it, inside its home range.
const neverAtPost = f => f.moves.filter(m => m.id === 7).every(m => fromPost(m.pos) > 128);
test('Outside its shop hours a trader is not sent to its post, at 2 AM and from 8 PM', () => {
  for (const start of [2 * HOUR, 20 * HOUR]) {
    const f = fixture({ids:[7], start, meshes:new Map([[60, grid()]]),
      npc:{7:{pos:[40, 40, 0]}}, population:trader(true)});
    f.advance(600000);
    assert.ok(f.moved.has(7), 'it walks');
    assert.ok(neverAtPost(f), 'and is not walked to its post from ' + start / HOUR);
    f.stop();
  }
});
test('A trader is walked to its post once 8 AM comes', () => {
  const f = fixture({ids:[7], start:8 * HOUR - 300000, meshes:new Map([[60, grid()]]),
    npc:{7:{pos:[40, 40, 0]}}, population:trader(true)});
  f.advance(1200000);
  const moves = f.moves.filter(m => m.id === 7);
  assert.ok(moves.filter(m => m.at < 8 * HOUR).every(m => fromPost(m.pos) > 128), 'not before 8 AM');
  assert.ok(fromPost(f.states.get(7).pos) <= 128, 'at its post after');
  f.stop();
});
test('An NPC with no work hours is not sent to the same post at noon', () => {
  const f = fixture({ids:[7], start:12 * HOUR, meshes:new Map([[60, grid()]]),
    npc:{7:{pos:[40, 40, 0]}}, population:trader(false)});
  f.advance(600000);
  assert.ok(f.moved.has(7) && neverAtPost(f));
  f.stop();
});
test('A trader whose post no verified edge reaches walks its home range and is reported once', () => {
  // Two squares with no shared edge: the post is on the other one.
  const apart = geometry([[0,0,0],[200,0,0],[0,200,0],[200,200,0],[250,250,0],[450,250,0],[250,450,0],[450,450,0]],
    [[0,1,2],[1,3,2],[4,5,6],[5,7,6]]);
  const f = fixture({ids:[7], start:12 * HOUR, meshes:new Map([[60, apart]]),
    npc:{7:{pos:[40, 40, 0]}}, population:() => ({home:[350, 350, 0], cell:60, leash:512, swims:false, ambush:false,
      work:{from:8, to:20, radius:64}})});
  f.advance(120000);
  assert.ok(f.moved.has(7), 'it keeps walking where it is');
  assert.equal(f.logs.filter(line => /7 is in its work hours and has no verified route back to its post/.test(line)).length, 1);
  f.stop();
});
test('A single isolated triangle supports safe background activity', () => {
  const f = fixture({count:2, meshes:new Map([[60, isolated()]])});
  f.advance(15000); assert.equal(f.moved.size, 2); f.stop();
});
test('An external-edge flag does not prevent movement inside its own triangle', () => {
  const f = fixture({count:2, meshes:new Map([[60, isolated([1])]])});
  f.advance(15000); assert.equal(f.moved.size, 2); f.stop();
});
test('Dead and disabled actors pause and resume after becoming active', () => {
  const f = fixture({count:3});
  f.advance(3000);
  const first = f.states.get(1), second = f.states.get(2);
  first.isDead = true; second.isDisabled = true;
  const paused = [first.pos.slice(), second.pos.slice()];
  f.advance(3000);
  assert.deepEqual([first.pos, second.pos], paused);
  const count = f.moves.length;
  first.isDead = false; second.isDisabled = false;
  f.advance(15000);
  assert.ok(f.moves.slice(count).some(m => m.id === 1 && m.speed > 0));
  assert.ok(f.moves.slice(count).some(m => m.id === 2 && m.speed > 0));
  f.stop();
});
for (const fault of ['badState', 'badProfile', 'badNavCell']) {
  test('One ' + fault + ' does not stop healthy actors', () => {
    const options = {count:3, [fault]:fault === 'badNavCell' ? 61 : 1,
      npc:{1:{cellOrWorld:61}}, meshes:new Map([[60,square()],[61,square()]])};
    const f = fixture(options);
    f.advance(15000);
    assert.ok(f.moved.has(2) && f.moved.has(3));
    assert.ok(f.controlled.has(1),'An unavailable routine cannot return an existing NPC to client authority');
    assert.ok(!f.moves.some(move => move.id === 1),'Faulted navigation or state must stay stationary');
    const status = f.status();
    assert.equal(status.controlled,3);
    assert.equal(status.active,2);
    assert.equal(status.unavailable,1);
    assert.equal(status.active+status.unavailable,status.loaded);
    assert.ok(f.logs.length, 'Individual failures must be observable');
    f.stop();
  });
}
for (const aggression of [0, 1]) {
  test('Aggression ' + aggression + ' does not proximity-attack neutral humans', () => {
    const f = fixture({count:1, humans:[100], npc:{1:{aggression}},
      human:{100:{pos:[20,20,0]}}});
    f.advance(15000); assert.equal(f.attacks.length, 0); assert.ok(f.moved.has(1)); f.stop();
  });
}
test('Enemy reaction value 1 allows hostility and value 0 remains neutral', () => {
  for (const reaction of [0,1,2,3]) {
    const f = fixture({count:1, humans:[100], npc:{1:{aggression:1, factions:[{id:7,rank:0}]}},
      human:{100:{pos:[20,20,0], factions:[{id:8,rank:0}]}},
      reactions:[{source:7,target:8,reaction}]});
    f.advance(15000);
    assert.equal(f.attacks.length > 0, reaction === 1, 'reaction ' + reaction);
    f.stop();
  }
});
test('Negative-rank faction entries cannot introduce hostility', () => {
  for (const negativeActor of ['npc','human']) {
    const npc = {aggression:1,factions:[{id:7,rank:negativeActor === 'npc' ? -1 : 0}]};
    const human = {pos:[20,20,0],factions:[{id:8,rank:negativeActor === 'human' ? -1 : 0}]};
    const f = fixture({count:1,humans:[100],npc:{1:npc},human:{100:human},
      reactions:[{source:7,target:8,reaction:1}]});
    f.advance(15000); assert.equal(f.attacks.length,0); f.stop();
  }
});
test('A live friendly faction change cancels spontaneous attacks before the observer snapshot refreshes', () => {
  const f = fixture({count:1,humans:[100],
    npc:{1:{aggression:1,factions:[{id:7,rank:0}]}},
    human:{100:{pos:[20,20,0],factions:[{id:8,rank:0}]}},
    reactions:[{source:7,target:8,reaction:1}]});
  f.advance(1100);
  assert.ok(f.attacks.length > 0,'The initial enemy relation must drive spontaneous combat');
  f.attacks.length = 0;
  f.states.get(100).factions = [{id:7,rank:0}];
  f.advance(500);
  assert.equal(f.attacks.length,0,'Fresh common faction membership must suppress cached hostility');
  assert.ok(f.controlled.has(1)); f.stop();
});
// A corridor 1200 long and 200 wide, a gate standing across it at x 600 (#9536).
function corridor() {
  const vertices = [], triangles = [];
  for (let i = 0; i <= 6; i++) vertices.push([200*i,0,0],[200*i,200,0]);
  for (let i = 0; i < 6; i++) triangles.push([2*i,2*i+2,2*i+1],[2*i+2,2*i+3,2*i+1]);
  return geometry(vertices, triangles);
}
function gated(state, extra = {}) {
  return fixture(Object.assign({count:1, humans:[100], meshes:new Map([[60, corridor()]]),
    npc:{1:{aggression:2, pos:[100,100,0]}}, human:{100:{pos:[1100,100,0]}},
    gates:[{cell:60, id:500, base:501, pos:[600,100,0], rot:[0,0,0], scale:1, bounds:[-10,-100,0,10,100,300]}],
    gateScripts:new Map([[501, '..default2StateActivator..isOpen..']]),
    gateState:new Map([[500, Object.assign({isDisabled:false, lastAnimEvent:null}, state)]])}, extra));
}
test('A shut gate is a wall: an NPC behind it never reaches the person beyond it', () => {
  const f = gated({lastAnimEvent:'close'});
  f.advance(30000);
  assert.equal(f.attacks.length, 0, 'no blow lands through a shut gate');
  const furthest = Math.max(...f.moves.filter(m => m.id === 1).map(m => m.pos[0]));
  assert.ok(furthest <= 400.01, 'it never steps onto the floor under the gate, furthest x ' + furthest);
  f.stop();
});
test('A gate opened by the server lets the NPC through to the person beyond it', () => {
  const f = gated({lastAnimEvent:'open'});
  f.advance(30000);
  assert.ok(f.attacks.length > 0, 'it reaches the person once the gate stands open');
  f.stop();
});
test('A gate Skyrim places open and the server never moved stands open', () => {
  const placed = gated({}, {startPose:id => id === 500 ? 'opened' : ''});
  placed.advance(30000);
  assert.ok(placed.attacks.length > 0, 'its start pose opens it');
  placed.stop();
  const shut = gated({});
  shut.advance(30000);
  assert.equal(shut.attacks.length, 0, 'with no start pose it stands shut');
  shut.stop();
});
test('A disabled gate is no wall, and a bridge is never a gate', () => {
  const disabled = gated({isDisabled:true, lastAnimEvent:'close'});
  disabled.advance(30000);
  assert.ok(disabled.attacks.length > 0, 'a disabled gate stands nowhere');
  disabled.stop();
  const bridge = gated({lastAnimEvent:'close'}, {gateScripts:new Map([[501, '..default2StateActivator..raised..']])});
  bridge.advance(30000);
  assert.ok(bridge.attacks.length > 0, 'a retractable bridge stands lowered and walkable');
  bridge.stop();
});
test('A gate is turned the engine\'s way, clockwise from above, before it walls anything', () => {
  // Its bounds run from -500 to 0 along its own x, standing at y -150 beside
  // the corridor. Unturned it lies along the world's x, off the corridor.
  // Turned 90 degrees clockwise its own x runs along the world's -y, so -500
  // to 0 reaches from y -150 to 350, across the corridor.
  const gate = rot => [{cell:60, id:500, base:501, pos:[600,-150,0], rot:[0,0,rot], scale:1,
    bounds:[-500,-10,0,0,10,300]}];
  const unturned = gated({lastAnimEvent:'close'}, {gates:gate(0)});
  unturned.advance(30000);
  assert.ok(unturned.attacks.length > 0, 'unturned it walls nothing');
  unturned.stop();
  const turned = gated({lastAnimEvent:'close'}, {gates:gate(Math.PI/2)});
  turned.advance(30000);
  assert.equal(turned.attacks.length, 0, 'turned it stands across the corridor');
  turned.stop();
});
test('Retaliation approaches a distant target through connected triangles before attacking', () => {
  const f = fixture({count:1,humans:[100],npc:{1:{combatTarget:100}},
    human:{100:{pos:[500,500,0]}}});
  f.advance(30000);
  assert.ok(f.attacks.length > 0, 'Received hits can drive server retaliation');
  assert.ok(f.moves.some(m => m.id === 1 && m.pos[0]+m.pos[1] > 600),
    'Chase reaches the target triangle through the shared local region');
  assert.ok(f.attacks.every(a => a.distance <= 160), 'Attack requires approach, not distant hits');
  f.stop();
});
test('A short melee reach approaches within native range before accepted attacks', () => {
  const f = fixture({count:1,humans:[100],
    npc:{1:{combatTarget:100,meleeReach:32}},
    human:{100:{pos:[160,10,0],meleeAllowance:16}}});
  f.advance(15000);
  assert.ok(f.attacks.length > 0,'A target inside the old 160-unit threshold still requires a native-range approach');
  assert.ok(f.attacks.every(attack => attack.distance <= 48));
  assert.ok(f.moves.some(move => move.id === 1 &&
    Math.hypot(...move.pos.map((v,i) => v-f.states.get(100).pos[i])) <= 48));
  assert.ok(f.controlled.has(1)); f.stop();
});
test('A target above short melee reach cannot freeze ambient movement on the NPC surface', () => {
  const f = fixture({count:1,humans:[100],
    npc:{1:{combatTarget:100,meleeReach:32}},
    human:{100:{pos:[30,30,60],meleeAllowance:16}}});
  f.advance(15000);
  assert.equal(f.attacks.length,0,'A 60-unit vertical gap exceeds the native 48-unit reach');
  assert.ok(f.moves.some(move => move.id === 1 && move.at >= 10000 && move.speed > 0),
    'An unreachable vertical target must leave ambient activity running');
  assert.ok(f.moves.every(move => Math.abs(move.pos[2]) < 0.01),'NPC movement must stay on its own floor');
  assert.ok(f.controlled.has(1)); f.stop();
});
test('An NPC with zero melee reach keeps ambient activity instead of waiting for rejected hits', () => {
  const f = fixture({count:1,humans:[100],
    npc:{1:{combatTarget:100,meleeReach:0}},human:{100:{pos:[20,20,0]}}});
  f.advance(15000);
  assert.equal(f.attackAttempts.length,0,'Invalid native melee reach cannot authorize an attack attempt');
  assert.ok(f.moves.some(move => move.at >= 10000 && move.speed > 0));
  assert.ok(f.controlled.has(1)); f.stop();
});
test('Confidence-zero retaliation can flee without any melee reach', () => {
  const f = fixture({count:1,humans:[100],
    npc:{1:{confidence:0,combatTarget:100,meleeReach:0}},human:{100:{pos:[20,20,0]}}});
  f.advance(15000);
  assert.equal(f.attackAttempts.length,0);
  assert.ok(f.moves.some(move => move.speed > 0));
  assert.ok(f.moves.some(move => Math.hypot(move.pos[0]-20,move.pos[1]-20) > 150),
    'Melee capability cannot suppress confidence-driven flight');
  assert.ok(f.controlled.has(1)); f.stop();
});
for (const invalid of ['disconnected','cross-cell','dead']) {
  test('A ' + invalid + ' retaliation target clears and local activity resumes', () => {
    const f = fixture({count:1,humans:[100],npc:{1:{combatTarget:100}},
      human:{100:{pos:[500,500,0]}}});
    if (invalid === 'disconnected') f.disconnect(100);
    if (invalid === 'cross-cell') f.states.get(100).cellOrWorld = 61;
    if (invalid === 'dead') f.states.get(100).isDead = true;
    f.advance(15000);
    assert.equal(f.attacks.length,0);
    assert.ok(f.moved.has(1), 'Invalid target cannot freeze the NPC');
    f.stop();
  });
}
test('Nearby enemies separated by unlinked triangles cannot be attacked through a wall', () => {
  const mesh = geometry([[0,0,0],[90,0,0],[0,90,0],[90,90,0]], [[0,1,2],[1,3,2]], [], false);
  const f = fixture({count:1,humans:[100],meshes:new Map([[60,mesh]]),
    npc:{1:{combatTarget:100}},human:{100:{pos:[80,80,0]}}});
  f.advance(15000);
  assert.equal(f.attacks.length,0);
  assert.ok(f.moves.every(m => inside(mesh.triangles[0].map(i => mesh.vertices[i]),m.pos)),
    'Shared vertices cannot replace reciprocal triangle links');
  f.stop();
});
test('A reciprocal shared edge with tiny surface noise cannot freeze reachable combat', () => {
  const mesh = geometry([[0,0,0],[600,0,0],[0,600,0],[600,600,30]],
    [[0,1,2],[1,3,2]]);
  // The point is within navigation's edge tolerance on both triangles. Their
  // surface heights differ by 0.0001, so independent nearest-floor lookups
  // choose different triangles although every route point is within 0.01.
  const f = fixture({count:1,humans:[100],meshes:new Map([[60,mesh]]),
    npc:{1:{pos:[300.001,300.001,0],combatTarget:100}},
    human:{100:{pos:[300.001,300.001,0.0001]}}});
  f.advance(15000);
  assert.ok(f.attacks.length > 0 || f.moved.has(1),
    'Coincident portal points must resolve reachable combat or make actual movement progress');
  assert.ok(f.controlled.has(1),'Shared-edge precision cannot revoke server authority');
  assert.ok(!f.logs.some(line => line.includes('Movement crossed an unverified navigation edge')));
  f.stop();
});
test('An NPC standing on a shared edge beside its target attacks instead of waiting for a step it never takes', () => {
  // #2032: 526e9 stood on the middle of the edge its triangle shares with
  // its target's, and the target's position, the same point as 32-bit floats,
  // fell 1.3e-5 outside its triangle. Here the target is 0.0057 units over
  // the diagonal of the square: inside navigation's 0.01 arrival distance,
  // outside triangle 0's edge tolerance, so the route is all behind the NPC.
  const f = fixture({count:1,humans:[100],
    npc:{1:{pos:[300,300,0],combatTarget:100}},
    human:{100:{pos:[300.004,300.004,0]}}});
  f.advance(15000);
  assert.ok(f.attacks.length > 0,'An NPC that has arrived beside its target attacks it');
  assert.ok(f.controlled.has(1));
  f.stop();
});
test('An overlapping unlinked triangle cannot displace a verified movement neighbor', () => {
  const mesh = geometry([[0,0,0],[600,0,0],[0,600,0],[600,600,0]],
    [[0,1,2],[1,3,2],[1,3,2]],[],false);
  const offset = 24+mesh.vertices.length*12;
  mesh.data.writeInt16LE(2,offset+8);
  mesh.data.writeInt16LE(0,offset+2*16+10);
  const f = fixture({count:1,meshes:new Map([[60,mesh]])});
  // Nobody sees it, so it takes a step every 15 seconds (#3181).
  for (let i = 0; i < 9; i++) f.advance(10000);
  assert.ok(f.moves.some(m => m.pos[0]+m.pos[1] > 600),
    'Traversal must choose the reciprocal neighbor among overlapping surfaces');
  assert.ok(f.controlled.has(1),'Overlapping unrelated navigation cannot revoke authority');
  assert.ok(!f.logs.some(line => line.includes('Movement crossed an unverified navigation edge')));
  f.stop();
});
test('Malformed geometry stays server owned and stationary while valid cast members remain active', () => {
  const broken = square(); broken.data = broken.data.subarray(0,21);
  const f = fixture({count:3,npc:{1:{cellOrWorld:61}},meshes:new Map([[60,square()],[61,broken]])});
  f.advance(15000); assert.ok(f.controlled.has(1));
  assert.ok(!f.moves.some(move => move.id === 1),'Malformed geometry cannot authorize movement');
  assert.ok(f.moved.has(2) && f.moved.has(3)); f.stop();
});
test('An NPC with no local navigation remains stationary under server authority', () => {
  const f = fixture({count:3,npc:{1:{cellOrWorld:61}},meshes:new Map([[60,square()]])});
  f.advance(15000);
  assert.equal(f.controlled.size,3,'The entire existing cast remains server owned');
  assert.ok(!f.moves.some(move => move.id === 1),'No navigation means no movement');
  assert.ok(f.moved.has(2) && f.moved.has(3));
  const status = f.status();
  assert.equal(status.active,2); assert.equal(status.unavailable,1);
  assert.equal(status.active+status.unavailable,status.loaded); f.stop();
});
test('A displaced actor loses unsafe movement while retaining server ownership', () => {
  const f = fixture({count:2});
  f.advance(1000);
  assert.ok(f.moved.has(1),'The displaced actor must have published walking movement first');
  f.states.get(1).pos = [1000,1000,0];
  const count = f.moves.length;
  // Nobody sees either, so each is stepped once every 15 seconds (#3181).
  f.advance(16000);
  assert.ok(f.controlled.has(1),'Movement failure cannot return authority to clients');
  assert.ok(!f.moves.slice(count).some(move => move.id === 1));
  assert.ok(f.moves.slice(count).some(move => move.id === 2));
  const last = f.snapshots.filter(snapshot => snapshot.id === 1).at(-1);
  assert.equal(last.speed,0,'Parking must overwrite the last walking speed');
  assert.equal(last.runMode,'Standing');
  assert.equal(last.reliable,true,'Observers must receive a reliable terminal movement snapshot');
  assert.deepEqual(last.pos,[1000,1000,0],'Stopping cannot translate an actor onto assumed geometry');
  assert.deepEqual(f.states.get(1).pos,[1000,1000,0]);
  assert.equal(f.status().active,1); assert.equal(f.status().unavailable,1); f.stop();
});
for (const humanState of [{isHuman:true},{profileId:0}]) {
  test('Native human authority guards reject identity ' + JSON.stringify(humanState), () => {
    const f = fixture({count:2,npc:{1:humanState}});
    f.advance(3000);
    assert.ok(!f.controlled.has(1),'Human identities cannot become server controlled');
    assert.ok(!f.moves.some(move => move.id === 1));
    assert.ok(f.controlled.has(2) && f.moved.has(2)); f.stop();
  });
}
for (const near of [false,true]) {
  test('1200 ' + (near ? 'nearby' : 'background') + ' NPCs receive fair bounded activity within 30 seconds', () => {
    const f = fixture({count:1200,humans:near ? [100000] : [],
      human:{100000:{pos:[20,20,0]}}});
    f.advance(30000);
    assert.equal(f.moved.size,1200,'Every eligible identity must receive activity');
    assert.equal(f.controlled.size,1200);
    f.stop();
  });
}
test('A fleeing NPC does not turn back through the same portal toward a stationary target', () => {
  const target = [20,20,0];
  const f = fixture({count:1,humans:[100],npc:{1:{confidence:0,combatTarget:100}},
    human:{100:{pos:target}}});
  f.advance(15000);
  assert.equal(f.attacks.length,0,'Flight does not attack');
  const distances = f.moves.filter(move => move.id === 1)
    .map(move => Math.hypot(move.pos[0]-target[0],move.pos[1]-target[1]));
  assert.ok(Math.max(...distances)>500, 'The actor reaches safety across the portal');
  const afterPortal = distances.slice(distances.findIndex(distance => distance>500));
  assert.ok(Math.min(...afterPortal)>490, 'The actor stays away from its threat');
  assert.ok(f.controlled.has(1));
  f.stop();
});
// #8641, #8783: open ground of squares `size` across, `n` to a side.
function openGround(n, size) {
  const v = [], t = [], at = (x, y) => y * (n + 1) + x;
  for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) v.push([x * size, y * size, 0]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    t.push([at(x, y), at(x + 1, y), at(x, y + 1)]);
    t.push([at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)]);
  }
  return geometry(v, t);
}
// A cowardly animal with an attack radius of 500 and a person standing 400
// away from it, still: it flees once, and never turns back into the radius.
function radiusFlight(n, size) {
  const person = [1900,1500,0];
  const f = fixture({count:1,humans:[100],meshes:new Map([[60,openGround(n,size)]]),
    npc:{1:{pos:[1500,1500,0],confidence:0,aggression:0,aggroRadius:[0,0,500],meleeReach:0}},
    human:{100:{pos:person,isHuman:true,isConnected:true}}});
  // It has them in sight or lost them less than ten seconds ago (#10552).
  f.advance(10000);
  const modes = f.writes.filter(w => w.id === 1 && w.prop === 'thornswoodNpcActivity').map(w => w.value.mode);
  const steps = f.moves.filter(m => m.id === 1 && m.speed > 0);
  const away = steps.map(m => Math.hypot(m.pos[0]-person[0],m.pos[1]-person[1]));
  return {f,modes,steps,away};
}
for (const [n,size] of [[30,100],[60,50]]) {
  test('A flight the aggro radius started is not ended at the radius on navmesh ' + size + ' across', () => {
    const {f,modes,steps,away} = radiusFlight(n,size);
    assert.deepEqual(modes, ['ambient','flee'],
      'one flight, never back to wandering beside the person: ' + modes.join(' '));
    assert.ok(steps.length > 0 && steps.every(m => m.speed === 370), 'it runs the whole way');
    for (let i = 1; i < away.length; i++)
      assert.ok(away[i] >= away[i-1] - 0.01, 'it never steps back toward the person: ' + away[i-1] + ' then ' + away[i]);
    assert.ok(away.at(-1) > 1000, 'it gets well clear: ' + away.at(-1));
    f.stop();
  });
}
test('An elevated retaliation target is approached on the NPC floor without authority loss', () => {
  const f = fixture({count:1,humans:[100],npc:{1:{combatTarget:100}},
    human:{100:{pos:[500,500,40]}}});
  f.advance(30000);
  assert.ok(f.moves.some(m => m.pos[0]+m.pos[1] > 600));
  assert.ok(f.moves.every(m => Math.abs(m.pos[2]) < 0.01));
  assert.ok(f.controlled.has(1));
  assert.ok(f.attacks.length > 0);
  f.stop();
});
test('A live NPC target displaced across an unlinked wall is revalidated before attack', () => {
  const mesh = geometry([[0,0,0],[90,0,0],[0,90,0],[90,90,0]],
    [[0,1,2],[1,3,2]],[],false);
  const f = fixture({count:2,meshes:new Map([[60,mesh]]),
    npc:{1:{combatTarget:2},2:{pos:[20,20,0],immobile:true}}});
  f.advance(100);
  f.attacks.length = 0;
  f.states.get(2).pos = [80,80,0];
  f.advance(20);
  assert.equal(f.attacks.length,0,'Cached target state cannot authorize a hit across the wall');
  f.stop();
});
test('Immobile NPCs pause while other cast members move, then resume when mobile', () => {
  const f = fixture({count:2,npc:{1:{immobile:true}}});
  f.advance(5000);
  assert.ok(!f.moved.has(1)); assert.ok(f.moved.has(2));
  f.states.get(1).immobile = false;
  // Nobody sees it, so its next step is within 15 seconds (#3181).
  f.advance(16000); assert.ok(f.moved.has(1)); f.stop();
});
test('A moving NPC becoming immobile publishes a reliable stop and resumes safely when mobile', () => {
  const f = fixture({count:1});
  f.advance(1000);
  assert.ok(f.moved.has(1));
  const position = f.states.get(1).pos.slice(),count = f.moves.length;
  f.states.get(1).immobile = true;
  // Nobody sees it, so its next step, the one that stops it, is within 15 seconds (#3181).
  f.advance(16000);
  assert.ok(f.controlled.has(1));
  assert.deepEqual(f.states.get(1).pos,position,'An immobile actor cannot translate');
  assert.equal(f.moves.length,count,'An immobile actor cannot submit walking updates');
  const last = f.snapshots.filter(snapshot => snapshot.id === 1).at(-1);
  assert.equal(last.speed,0); assert.equal(last.runMode,'Standing'); assert.equal(last.reliable,true);
  assert.deepEqual(last.pos,position);
  f.states.get(1).immobile = false;
  f.advance(16000);
  assert.ok(f.moves.slice(count).some(move => move.id === 1 && move.speed > 0));
  assert.ok(f.controlled.has(1)); f.stop();
});
// #6474: the game moves a server's NPC with translateTo, which neither falls
// nor collides, so a walker kept at its placement's height over the navmesh
// floated that far wherever it went. It is set down once and walks on it.
for (const lift of [0,40,-30]) {
  test('A walker placed ' + lift + ' units off its sloped navmesh is set down once and walks on it', () => {
    const mesh = geometry([[0,0,0],[600,0,120],[0,600,0],[600,600,120]],
      [[0,1,2],[1,3,2]]);
    const f = fixture({count:1,meshes:new Map([[60,mesh]]),
      npc:{1:{pos:[10,10,2+lift]}}});
    f.advance(65000); assert.ok(f.moved.has(1)); assert.ok(f.controlled.has(1));
    assert.ok(!f.logs.some(l => /activity unavailable/.test(l)),'Never stopped: '+f.logs.filter(l => /unavailable/.test(l)).join(' | '));
    assert.equal(f.setDowns.length, lift ? 1 : 0, 'Set down once, and only when off it');
    if (lift) assert.equal(JSON.stringify(f.setDowns[0].pos.map(v => Math.round(v*100)/100)), '[10,10,2]');
    assert.ok(f.moves.every(m => Math.abs(m.pos[2]-m.pos[0]*0.2) < 0.01), 'Every move is on the surface');
    f.stop();
  });
}

function externalPair(reciprocal) {
  const a = geometry([[0,0,0],[600,0,0],[0,600,0]],[[0,1,2]],[2],false);
  const b = geometry([[600,0,0],[600,600,0],[0,600,0]],[[0,1,2]],[4],false);
  function append(mesh, edge, local) {
    const links = Buffer.alloc(14);
    links.writeUInt32LE(1,0); // one external connection, type 0
    links.writeUInt32LE(0,4);
    links.writeUInt32LE(local,8);
    links.writeInt16LE(0,12);
    mesh.data = Buffer.concat([mesh.data,links]);
    mesh.data.writeInt16LE(0,24+mesh.vertices.length*12+6+edge*2);
  }
  append(a,1,0x102); append(b,2,0x101);
  const records = new Map([
    [1000060,{cell:60,mesh:a,mapping:new Map([[0x102,1000061]])}],
    [1000061,{cell:60,mesh:b,mapping:new Map([[0x101,reciprocal ? 1000060 : 1000999]])}]
  ]);
  return {a,b,records};
}
for (const reciprocal of [true,false]) {
  test('External mapped NAVM links ' + (reciprocal ? 'allow reciprocal traversal' : 'reject a missing return link'), () => {
    const {a,b,records} = externalPair(reciprocal);
    const f = fixture({count:1,humans:[100],records,meshes:new Map([[60,[a,b]]]),
      npc:{1:{combatTarget:100}},human:{100:{pos:[500,500,0]}}});
    f.advance(30000);
    assert.ok(f.mappingCalls.some(call => call.id === 1000060 && call.local === 0x102));
    assert.ok(f.mappingCalls.some(call => call.id === 1000061 && call.local === 0x101));
    assert.equal(f.attacks.length > 0,reciprocal);
    if (reciprocal) assert.ok(f.moves.some(m => m.pos[0]+m.pos[1] > 600));
    else assert.ok(f.moves.every(m => inside(a.triangles[0].map(i => a.vertices[i]),m.pos)),
      'A one-way external connection cannot cross the boundary');
    assert.ok(f.controlled.has(1)); f.stop();
  });
}

// #2032: rereading every triangle's links at each finished mesh made one
// background route search cost 20 to 47 ms while the cast was prepared.
test('A triangle\'s links are read again only when a mesh they lead to arrives', () => {
  const {records} = externalPair(true);
  records.set(1000062,{cell:60,mesh:isolated(),mapping:new Map()});
  const context = {Buffer,Math,Date,Number,Map,Set,JSON};
  vm.createContext(context);
  vm.runInContext(source.slice(begin,end),context);
  let ids = [1000060];
  const nav = context.createNpcNavigation(standInEngine({
    getNavmeshRecords: () => ids.slice(),
    lookupEspmRecordById(id) {
      const record = records.get(id);
      return {record:{fields:[{type:'NVNM',data:record.mesh.data}]},toGlobalRecordId:local => record.mapping.get(local) || 0};
    }}),() => 0,() => {},() => {});
  const load = (list,pos) => { ids = list; nav.ensureBank(60,pos); while(nav.pending()) nav.work(); };
  load([1000060],[100,100,0]);
  const node = context.npcTriangleAt(nav.meshes.get(1000060),0);
  assert.equal(nav.nodeLinks(node).length,0,'The mesh across its external edge has not arrived');
  load([1000061],[5000,5000,0]);
  const links = nav.nodeLinks(node);
  assert.equal(links.length,1,'Once it arrives the link is read');
  assert.equal(links[0].node.mesh,1000061);
  load([1000062],[9000,9000,0]);
  assert.ok(nav.nodeLinks(node) === links,'A mesh the triangle does not lead to leaves its links unread');
});
function largeMesh(corrupt) {
  const mesh = geometry([[0,0,0],[300,0,0],[0,300,0]],
    Array.from({length:2200},() => [0,1,2]),[],false);
  if (corrupt) {
    const lastTriangle = 24+mesh.vertices.length*12+(mesh.triangles.length-1)*16;
    mesh.data.writeUInt16LE(65535,lastTriangle);
  }
  return mesh;
}
test('Large mesh preparation yields to marker and heartbeat callbacks before movement', () => {
  const f = fixture({count:1,meshes:new Map([[60,largeMesh(false)]])});
  let marker = false, heartbeats = 0;
  f.timers.setTimeout(() => {
    marker = true;
    assert.equal(f.moves.length,0,'Geometry must finish before any movement');
  },20);
  function heartbeat() {
    if (!f.moved.has(1)) {
      heartbeats++; f.timers.setTimeout(heartbeat,5);
    }
  }
  f.timers.setTimeout(heartbeat,5);
  f.advance(1000);
  assert.ok(marker); assert.ok(heartbeats >= 3,'Parsing must yield beyond a single callback');
  assert.ok(f.controlled.has(1)); assert.ok(f.moved.has(1)); f.stop();
});
test('A late corrupt triangle preserves stationary ownership without movement on partial geometry', () => {
  const f = fixture({count:1,meshes:new Map([[60,largeMesh(true)]])});
  f.advance(1000);
  assert.equal(f.controlled.size,1);
  assert.ok(!f.controlEvents.some(event => !event.on),'A parse failure cannot relinquish server ownership');
  assert.equal(f.moves.length,0);
  assert.ok(f.logs.some(line => /rejected|unavailable/.test(line)));
  f.stop();
});
test('An actor displaced outside navigation while its mesh is preparing remains stationary and server owned', () => {
  const f = fixture({count:1,meshes:new Map([[60,largeMesh(false)]])});
  f.timers.setTimeout(() => { f.states.get(1).pos = [1000,1000,0]; },20);
  f.advance(1000);
  assert.ok(f.controlled.has(1));
  assert.equal(f.moves.length,0); f.stop();
});
test('An actor changing cells while waiting prepares its new cell before moving', () => {
  const f = fixture({count:1,meshes:new Map([[60,largeMesh(false)],[61,isolated()]])});
  f.timers.setTimeout(() => {
    f.states.get(1).cellOrWorld = 61;
    f.states.get(1).pos = [20,20,0];
  },20);
  f.advance(5000);
  assert.ok(f.controlled.has(1)); assert.ok(f.moved.has(1));
  assert.equal(f.states.get(1).cellOrWorld,61); f.stop();
});


const homePolicy = (home,cell,leash) => () => ({home:home.slice(),cell,leash});
function checkLeash(moves,home,leash) {
  assert.ok(moves.length > 0,'A home leash must still permit local activity');
  assert.ok(moves.every(move => Math.hypot(...move.pos.map((v,i) => v-home[i])) <= leash+0.01),
    'Every emitted movement endpoint remains within its authored home leash');
}
test('Population exclusion prevents preparation and movement for excluded identities', () => {
  const f = fixture({ids:[1,2,3],population:(id,state) => id === 2 ? null :
    {home:state.pos.slice(),cell:state.cellOrWorld,leash:80}});
  f.advance(15000);
  assert.ok(f.controlled.has(1) && f.controlled.has(3));
  assert.ok(!f.controlEvents.some(event => event.id === 2),'Excluded IDs are never prepared');
  assert.ok(!f.moves.some(move => move.id === 2));
  assert.ok(f.policyEvents.some(event => event.kind === 'configure' && event.id === 2));
  f.stop();
});
test('Population return interval is configured before native ownership', () => {
  const f = fixture({count:1,population:(id,state,api) => {
    api.set(id,'spawnDelay',1800);
    return {home:state.pos.slice(),cell:state.cellOrWorld,leash:80};
  }});
  f.advance(1000);
  const events = f.policyEvents.filter(event => event.id === 1);
  assert.ok(events.findIndex(event => event.kind === 'configure') >= 0);
  assert.ok(events.findIndex(event => event.kind === 'configure') <
    events.findIndex(event => event.kind === 'control' && event.on));
  assert.equal(events.find(event => event.kind === 'control' && event.on).spawnDelay,1800,
    'The configured interval is already present when native ownership begins');
  assert.equal(f.api.get(1,'spawnDelay'),1800);
  f.stop();
});
test('Fresh loaded identities enroll after pagination without duplicate preparation', () => {
  const f = fixture({count:1,population:homePolicy([100,100,0],60,80),
    npc:{1:{pos:[100,100,0]}}});
  f.advance(30000);
  f.addNpc(9001,{pos:[100,100,0]});
  f.advance(30000);
  assert.ok(f.loadedLookups() > 1,'Periodic discovery uses the fresh native enumeration');
  assert.ok(f.controlled.has(9001) && f.moved.has(9001));
  for (const id of [1,9001]) {
    assert.equal(f.controlEvents.filter(event => event.id === id && event.on).length,1,
      'Previously enrolled IDs retain one native ownership preparation');
  }
  f.stop();
});
test('Ambient routine remains active inside a narrow authored home leash', () => {
  const home = [300,300,0], leash = 25;
  const f = fixture({count:1,npc:{1:{pos:home.slice()}},population:homePolicy(home,60,leash)});
  f.advance(30000); checkLeash(f.moves,home,leash);
  assert.ok(f.moved.has(1)); f.stop();
});
// #8985: trolls shot from 1,800 units away, outside their 1,536-unit home
// circle, stood still until they died. Somebody who hurt an NPC is followed
// anywhere in its cell; afterwards it walks back into its circle.
const outside = (move,home,leash) => Math.hypot(...move.pos.map((v,i) => v-home[i])) > leash+0.01;
test('Somebody who hurt it is followed out of the home circle and fought (#8985)', () => {
  const home = [100,100,0], leash = 40;
  const f = fixture({count:1,npc:{1:{pos:home.slice(),combatTarget:100}},
    humans:[100],human:{100:{pos:[500,500,0]}},population:homePolicy(home,60,leash)});
  f.advance(30000);
  assert.ok(f.moves.some(move => move.id === 1 && outside(move,home,leash)),'It leaves its circle after them');
  assert.ok(f.attacks.some(attack => attack.id === 1 && attack.target === 100),'It fights back');
  f.stop();
});
test('After the fight it walks back into its home circle and stays there (#8985)', () => {
  const home = [100,100,0], leash = 40;
  const f = fixture({count:1,npc:{1:{pos:home.slice(),combatTarget:100}},
    humans:[100],human:{100:{pos:[500,500,0]}},population:homePolicy(home,60,leash)});
  f.advance(30000);
  assert.ok(f.attacks.length > 0);
  f.states.get(100).isDead = true; f.states.get(1).combatTarget = 0;
  const from = f.moves.length;
  f.advance(30000);
  const after = f.moves.slice(from).filter(move => move.id === 1);
  assert.ok(f.sheathes.some(s => s.id === 1),'The weapon goes away');
  assert.ok(after.filter(move => outside(move,home,leash)).every(move => move.speed <= f.states.get(1).walkSpeed),
    'It walks back, not runs');
  const back = after.findIndex(move => !outside(move,home,leash));
  assert.ok(back >= 0,'It reaches its circle');
  checkLeash(after.slice(back),home,leash);
  assert.ok(!outside({pos:f.states.get(1).pos},home,leash));
  f.stop();
});
test('A fight never starts with somebody outside the home circle', () => {
  const home = [100,100,0], leash = 40;
  const f = fixture({count:1,npc:{1:{pos:home.slice(),aggression:3}},
    humans:[100],human:{100:{pos:[500,500,0]}},population:homePolicy(home,60,leash)});
  f.advance(30000); checkLeash(f.moves,home,leash);
  assert.equal(f.attackAttempts.length,0); f.stop();
});
test('A fight started inside the home circle follows them out of it (#8985)', () => {
  const home = [100,100,0], leash = 40;
  const f = fixture({count:1,npc:{1:{pos:home.slice(),aggression:3}},
    humans:[100],human:{100:{pos:[120,120,0]}},population:homePolicy(home,60,leash)});
  f.advance(5000);
  assert.ok(f.attackAttempts.length > 0,'The fight starts');
  f.states.get(100).pos = [500,500,0];
  const from = f.attacks.length;
  f.advance(30000);
  assert.ok(f.attacks.slice(from).some(attack => attack.id === 1 && attack.target === 100),'It goes after them');
  f.stop();
});
test('Nobody is followed into another cell', () => {
  const home = [100,100,0], leash = 40;
  const f = fixture({count:1,npc:{1:{pos:home.slice(),combatTarget:100}},
    humans:[100],human:{100:{pos:[500,500,0],cellOrWorld:61}},population:homePolicy(home,60,leash)});
  f.advance(30000); checkLeash(f.moves,home,leash);
  assert.equal(f.attackAttempts.length,0); f.stop();
});
test('Cowardly retaliation flees without exceeding the authored home leash', () => {
  const home = [300,300,0], leash = 35;
  const f = fixture({count:1,npc:{1:{pos:home.slice(),combatTarget:100,confidence:0}},
    humans:[100],human:{100:{pos:[310,300,0]}},population:homePolicy(home,60,leash)});
  f.advance(15000); checkLeash(f.moves,home,leash);
  assert.equal(f.attackAttempts.length,0); f.stop();
});
test('An actor displaced into another cell cannot run a routine outside its home cell', () => {
  const home = [100,100,0];
  const f = fixture({count:1,npc:{1:{pos:home.slice()}},population:homePolicy(home,60,80),
    meshes:new Map([[60,square()],[61,square()]])});
  f.advance(3000);
  assert.ok(f.moved.has(1));
  const before = f.moves.length;
  f.states.get(1).cellOrWorld = 61;
  f.advance(5000);
  assert.equal(f.moves.length,before,'A cell change cannot silently replace the authored home');
  assert.ok(f.controlled.has(1)); f.stop();
});

test('A within-home displacement onto an adjacent face cannot exhaust ambient movement', () => {
  const home=[310,310,0],leash=50;
  const f=fixture({count:1,npc:{1:{pos:[290,290,0]}},population:homePolicy(home,60,leash)});
  f.advance(30000);f.moves.length=0;
  f.advance(30000);
  assert.ok(f.moves.some(m=>m.speed>0),'Unattended movement continues in the second activity window');
  checkLeash(f.moves,home,leash);f.stop();
});

test('A sloped face keeps an in-home actor moving when vertical home projection exceeds its leash', () => {
  const home=[1200,1200,0],leash=560;
  const mesh=geometry([[0,0,0],[4800,0,2400],[0,4800,0]],[[0,1,2]]);
  const f=fixture({count:1,meshes:new Map([[60,mesh]]),npc:{1:{pos:[960,1200,480]}},
    population:homePolicy(home,60,leash)});
  f.advance(30000);
  assert.ok(f.moves.some(move=>move.speed>0),'An in-home actor must keep moving on slopes');
  checkLeash(f.moves,home,leash);f.stop();
});

test('A forgotten actor is let go of at once, before it is destroyed (#2623)', () => {
  const gone=0xff000040,stays=0xff000041;
  // Somebody is near both, so each is stepped every near pass (#3181).
  const f=fixture({ids:[gone,stays],commanded:[gone,stays],humans:[100],human:{100:{pos:[500,500,0], aggression:0}},
    populationData:{version:1,plugins:['Skyrim.esm'],keep:[],cut:[]}});
  f.advance(3000);
  assert.ok(f.moves.some(move=>move.id===gone),'Both are active before');
  const at=f.time();f.forget(gone);
  f.advance(1500);
  assert.ok(!f.moves.some(move=>move.id===gone && move.at>at),'A forgotten actor is never stepped again');
  assert.ok(f.moves.some(move=>move.id===stays && move.at>at),'The rest carry on');
  f.stop();
});

test('A commanded actor survives five-second discovery under the real population policy', () => {
  const commanded=0xff000040,ordinary=0xff000041;
  const f=fixture({ids:[commanded,ordinary],commanded:[commanded],
    populationData:{version:1,plugins:['Skyrim.esm'],keep:[],cut:[]}});
  // Nobody sees it, so its second step is 15 seconds after its first (#3181).
  f.advance(11000);f.advance(11000);
  assert.ok(f.loadedLookups()>=2,'Exercise repeated native identity discovery');
  assert.ok(f.controlled.has(commanded),'The commanded NPC retains authority');
  assert.ok(!f.controlled.has(ordinary),'Uncommanded actors still need a habitat');
  assert.ok(!f.api.get(commanded,'isDisabled'),'The command stays visible');
  assert.ok(f.moves.some(move=>move.id===commanded && move.at>=5000),
    'The actor remains active after delayed rediscovery');
  f.stop();
});

// #2067: an actor placed off walkable ground is set down on the nearest
// walkable point out of everybody's sight; an ambush steps out when somebody
// comes near; a race that swims and cannot walk keeps to water.
const onSquare = p => p[0] >= -0.01 && p[0] <= 600.01 && p[1] >= -0.01 && p[1] <= 600.01;
test('An actor off walkable ground is set down on the nearest walkable point when nobody is near', () => {
  const f = fixture({count:1,npc:{1:{pos:[800,300,0]}},meshes:new Map([[60,square()]])});
  f.advance(1500);
  assert.equal(f.teleports.length,1,'Set down once');
  const at = f.teleports[0].pos;
  assert.ok(onSquare(at) && Math.hypot(at[0]-600,at[1]-300) < 2 && Math.abs(at[2]) < 0.01,
    'On the walkable point nearest its placement: '+JSON.stringify(at));
  f.advance(15000);
  assert.ok(f.moved.has(1),'It moves like the rest of the cast afterwards');
  assert.equal(f.status().held,0); assert.equal(f.status().unavailable,0); f.stop();
});
test('Nobody is set down while a person is within sight; it happens once they leave', () => {
  const f = fixture({count:1,npc:{1:{pos:[800,300,0]}},humans:[50],human:{50:{pos:[3000,300,0]}},
    meshes:new Map([[60,square()]])});
  f.advance(10000);
  assert.equal(f.teleports.length,0,'Not while somebody is within 4096 units');
  assert.equal(f.status().held,1);
  assert.ok(!f.moves.some(m => m.id === 1),'It waits where the game put it');
  f.disconnect(50); f.advance(2000);
  assert.equal(f.teleports.length,1,'Set down once nobody can see it'); f.stop();
});
test('An unreadable observer list sets nobody down that tick', () => {
  let failing = true;
  const f = fixture({count:1,npc:{1:{pos:[800,300,0]}},meshes:new Map([[60,square()]]),onlineFails:() => failing});
  f.advance(5000);
  assert.equal(f.teleports.length,0,'Not without knowing where everybody is');
  failing = false; f.advance(2000);
  assert.equal(f.teleports.length,1); f.stop();
});
test('Set down further than its leash, an actor takes the walkable point as its home and keeps moving', () => {
  const f = fixture({count:1,npc:{1:{pos:[800,300,0]}},meshes:new Map([[60,square()]]),
    population:homePolicy([800,300,0],60,100)});
  f.advance(20000);
  assert.equal(f.teleports.length,1);
  const home = f.teleports[0].pos;
  assert.ok(f.moves.some(m => m.id === 1 && m.speed > 0),'Not paused outside its leash');
  checkLeash(f.moves,home,100); f.stop();
});
test('An ambush waits in its alcove, then steps out onto the floor when somebody comes near', () => {
  const f = fixture({count:1,npc:{1:{pos:[640,300,0]}},humans:[50],human:{50:{pos:[2000,300,0]}},
    meshes:new Map([[60,square()]]),free:new Set([1]),
    population:() => ({home:[640,300,0],cell:60,leash:2000,ambush:true})});
  f.advance(10000);
  assert.ok(!f.moves.some(m => m.id === 1),'Still while nobody is within 1024 units');
  assert.equal(f.teleports.length,0,'An ambush is never set down unseen');
  assert.equal(f.status().held,1);
  f.states.get(50).pos = [900,300,0];
  f.advance(6000);
  const mine = f.moves.filter(m => m.id === 1);
  assert.ok(mine.length > 0,'It comes out');
  const out = mine.findIndex(m => onSquare(m.pos));
  assert.ok(out >= 0,'It reaches the floor');
  // One straight line from the alcove to the floor point it steps onto.
  const start = [640,300,0], end = mine[out].pos, line = end.map((v,j) => v-start[j]);
  const length = Math.hypot(...line);
  for (let i = 0; i <= out; i++) {
    const p = mine[i].pos.map((v,j) => v-start[j]), along = p.reduce((n,v,j) => n+v*line[j],0)/length;
    const off = Math.hypot(...p.map((v,j) => v-line[j]*along/length));
    assert.ok(off < 0.01 && along >= -0.01 && along <= length+0.01,'Straight out of the alcove toward the floor');
  }
  assert.ok(mine.slice(out).every(m => onSquare(m.pos)),'On the floor from then on');
  assert.equal(f.status().held,0); f.stop();
});
test('An ambush more than a step from any floor stays where the game put it', () => {
  const f = fixture({count:1,npc:{1:{pos:[1000,300,0]}},humans:[50],human:{50:{pos:[900,300,0]}},
    meshes:new Map([[60,square()]]),population:() => ({home:[1000,300,0],cell:60,leash:2000,ambush:true})});
  f.advance(10000);
  assert.ok(!f.moves.some(m => m.id === 1) && f.teleports.length === 0);
  assert.ok(f.logs.some(l => /Ambush placement with no floor within a step/.test(l)));
  assert.equal(f.status().unavailable,1); f.stop();
});
// Water on the left, land on the right, linked along x = 600.
function shore(bedAt600 = 0) {
  return geometry([[0,0,0],[600,0,bedAt600],[0,600,0],[600,600,bedAt600],[1200,0,bedAt600],[1200,600,bedAt600]],
    [[0,1,2],[1,3,2],[1,4,3],[4,5,3]],[512,512,0,0]);
}
const fish = top => () => ({home:[300,300,top],cell:60,leash:5000,swims:true,top});
test('A swimmer keeps to water, at its height over the bed and never above its depth', () => {
  const f = fixture({count:1,npc:{1:{pos:[300,300,200],canSwim:true}},meshes:new Map([[60,shore()]]),
    free:new Set([1]),population:fish(200)});
  for (let i = 0; i < 4; i++) f.advance(15000);
  const mine = f.moves.filter(m => m.id === 1);
  assert.ok(mine.some(m => m.speed > 0),'It swims');
  assert.ok(mine.every(m => m.pos[0] <= 600.01 && m.pos[2] <= 200.0001 && m.pos[2] >= 0),
    'Over the water triangles, between the bed and its depth');
  assert.equal(f.teleports.length,0); f.stop();
});
test('A swimmer over a rising bed stays below the depth it was placed at', () => {
  const bed = x => x/600*150;
  const f = fixture({count:1,npc:{1:{pos:[50,300,190],canSwim:true}},meshes:new Map([[60,shore(150)]]),
    free:new Set([1]),population:fish(190)});
  for (let i = 0; i < 8; i++) f.advance(15000);
  const mine = f.moves.filter(m => m.id === 1);
  assert.ok(mine.some(m => m.speed > 0));
  assert.ok(mine.every(m => m.pos[2] <= 190.0001 && m.pos[2] >= bed(m.pos[0])-0.01 && m.pos[0] <= 600.01),
    'Never above its depth, never under the bed, never over land');
  f.stop();
});
test('A swimmer placed off the water is set down in the water, not on land', () => {
  const f = fixture({count:1,npc:{1:{pos:[300,-150,120],canSwim:true}},meshes:new Map([[60,shore()]]),
    free:new Set([1]),population:() => ({home:[300,-150,120],cell:60,leash:5000,swims:true,top:120})});
  f.advance(1500);
  assert.equal(f.teleports.length,1);
  const at = f.teleports[0].pos;
  assert.ok(at[0] <= 600 && at[1] >= 0 && Math.abs(at[2]-120) < 0.01,'Into the water at its depth: '+JSON.stringify(at));
  f.stop();
});
test('A walker that can swim still treats a swimmer-only rule as not its own', () => {
  const f = fixture({count:1,npc:{1:{pos:[900,300,0],canSwim:false}},meshes:new Map([[60,shore()]])});
  f.advance(30000);
  assert.ok(f.moves.filter(m => m.id === 1).every(m => m.pos[0] >= 599.99),'A walker that cannot swim stays on land');
  f.stop();
});

// #2072: two ways an NPC used to stop for good mid walk, measured in the
// population harness (47954 and 45b7e).
test('A wall face in the navmesh is never a step: an NPC beside one keeps walking', () => {
  // The floor shares its x = 0 edge with a triangle standing upright on it,
  // all three corners at x = 0, so it has no ground seen from above.
  const wall = geometry([[0,0,0],[300,0,0],[0,300,0],[0,150,200]], [[0,1,2],[0,2,3]]);
  const f = fixture({count:1,npc:{1:{pos:[60,60,0]}},meshes:new Map([[60,wall]])});
  for (let i = 0; i < 4; i++) f.advance(15000);
  assert.ok(!f.logs.some(l => /activity unavailable/.test(l)),'Never stopped: '+f.logs.filter(l => /unavailable/.test(l)).join(' | '));
  assert.ok(f.moves.filter(m => m.id === 1 && m.speed > 0).length > 3,'It keeps walking on the floor');
  f.stop();
});
test('A raised NPC near the edge of its leash only steps where it would stand inside the leash', () => {
  // Small triangles; the NPC stands 60 above the floor. Its only neighbour's
  // center is 75 across from home, inside an 80 leash on the floor and 96
  // away where the NPC would stand.
  const grid = geometry([[0,0,0],[100,0,0],[0,100,0],[100,100,0],[200,0,0],[200,100,0]],
    [[1,3,2],[1,4,3],[4,5,3]]);
  const home = [200/3,200/3,0];
  const f = fixture({count:1,npc:{1:{pos:[200/3,200/3,60]}},meshes:new Map([[60,grid]]),
    population:homePolicy(home,60,80)});
  for (let i = 0; i < 4; i++) f.advance(15000);
  assert.ok(!f.logs.some(l => /activity unavailable/.test(l)),'Never stopped: '+f.logs.filter(l => /unavailable/.test(l)).join(' | '));
  checkLeash(f.moves,home,80); f.stop();
});

// #3180: each write of the activity record saves the actor's whole record
// durably on the server. Every NPC used to be written every 30 seconds as it
// wandered, about 5,000 files every 32 seconds on each server with nobody on.
test('An NPC that only wanders is written once, when it is taken on, not as it walks', () => {
  const f = fixture({ids:[11,42,103]});
  for (let i = 0; i < 10; i++) f.advance(30000);
  for (const id of f.ids) {
    const own = f.writes.filter(w => w.id === id && w.prop === 'thornswoodNpcActivity');
    assert.ok(f.moves.some(m => m.id === id && m.speed > 0), 'It walks for the five minutes');
    assert.equal(own.length, 1, id + ' is written once in five minutes, not every 30 seconds: ' + own.length);
    assert.equal(own[0].value.mode, 'ambient');
  }
  f.stop();
});
test('A fight starting is written, with its mode, and the walk around it is not', () => {
  const f = fixture({count:1,humans:[100],npc:{1:{combatTarget:100}},
    human:{100:{pos:[500,500,0]}}});
  for (let i = 0; i < 4; i++) f.advance(30000);
  assert.ok(f.attacks.length > 0, 'It fights');
  const own = f.writes.filter(w => w.id === 1 && w.prop === 'thornswoodNpcActivity');
  assert.ok(own.some(w => w.value.mode === 'combat'), 'The fight starting is written');
  for (let i = 1; i < own.length; i++) assert.notEqual(own[i].value.mode, own[i-1].value.mode, 'Each write is a change of mode');
  f.stop();
});

// #3181, Patrick's C on his report page (22 Oct 2026): NPCs nobody can see
// are updated less often, never paused. On 21 Oct, with nobody on dev, the
// JavaScript thread was busy 0.187 of a core, nearly all of it this runtime
// stepping NPCs nobody was near, each on every pass over the cast.
function gaps(moves, id) {
  const at = moves.filter(m => m.id === id).map(m => m.at), out = [];
  for (let i = 1; i < at.length; i++) out.push(at[i] - at[i-1]);
  return out;
}
test('An NPC nobody can see that only wanders is stepped once every 15 seconds, and keeps walking', () => {
  const f = fixture({count:40});
  for (let i = 0; i < 6; i++) f.advance(10000);
  const from = f.moves.length;
  for (let i = 0; i < 12; i++) f.advance(10000);
  const later = f.moves.slice(from);
  for (const id of f.ids) {
    const g = gaps(later, id);
    assert.ok(g.length >= 6, id + ' is still stepped: ' + g.length + ' steps in two minutes');
    assert.ok(Math.min(...g) >= 15000, id + ' is stepped at most once every 15 seconds: ' + Math.min(...g) + ' ms');
    assert.ok(later.some(m => m.id === id && m.speed > 0), id + ' still walks');
  }
  assert.match(f.activity(), / [1-9]\d* background steps/, 'The server\'s line counts the background steps');
  assert.match(f.activity(), / 0 background steps/, 'since it was last asked for');
  assert.ok(!f.logs.some(l => /background steps/.test(l)), 'and no line of its own is written (#10742)');
  f.stop();
});
test('An NPC somebody can see is stepped as often as before', () => {
  const f = fixture({count:1, humans:[100], human:{100:{pos:[500,500,0], aggression:0}}});
  f.advance(30000);
  const g = gaps(f.moves.slice(5), 1);
  assert.ok(g.length > 50 && Math.max(...g) <= 1000, 'Stepped on every near pass: ' + g.length + ' steps, longest gap ' + Math.max(...g));
  f.stop();
});
test('A pass looks only at the NPCs that are due, not the whole cast', () => {
  const f = fixture({count:400});
  for (let i = 0; i < 12; i++) f.advance(10000);
  const before = f.reads.get('backgroundTick') || 0, from = f.moves.length;
  for (let i = 0; i < 6; i++) f.advance(10000);
  const looked = (f.reads.get('backgroundTick') || 0) - before;
  const stepped = f.moves.slice(from).length;
  assert.ok(stepped >= 400 * 3, 'Each of the 400 is still stepped about every 15 s: ' + stepped + ' steps in a minute');
  // A minute is 3,000 passes. Walking the cast read the clock at least once for
  // every NPC looked at, up to 256 a pass: about 1.5 million reads a minute.
  assert.ok(looked < 3000 * 2 + stepped * 8, 'The clock is read about twice a pass and a few times a step: ' + looked + ' reads for ' + stepped + ' steps');
  f.stop();
});
test('A forgotten NPC loses its turn, and the rest keep theirs', () => {
  const f = fixture({count:40});
  for (let i = 0; i < 6; i++) f.advance(10000);
  f.forget(7);
  const from = f.moves.length;
  for (let i = 0; i < 12; i++) f.advance(10000);
  const later = f.moves.slice(from);
  assert.ok(!later.some(m => m.id === 7), '7 is never stepped again');
  for (const id of f.ids.filter(id => id !== 7)) {
    const g = gaps(later, id);
    assert.ok(g.length >= 6 && Math.min(...g) >= 15000 && Math.max(...g) <= 15100, id + ' keeps its turn: ' + JSON.stringify([g.length, Math.min(...g), Math.max(...g)]));
  }
  f.stop();
});
test('An NPC is stepped in the background again within a second or two of being left alone', () => {
  const f = fixture({count:1, humans:[100], human:{100:{pos:[500,500,0], aggression:0}}});
  f.advance(30000);
  f.disconnect(100);
  const left = f.time(), from = f.moves.length;
  f.advance(10000);
  const next = f.moves.slice(from).find(m => m.id === 1);
  assert.ok(next && next.at - left <= 2100, 'Its first background step comes ' + (next ? next.at - left : 'never') + ' ms after');
  f.stop();
});
test('The mesh, search, prepare and near tasks sleep while they have nothing to do', () => {
  // #3181: on dev with nobody on, meshTick still woke every 2 ms with no mesh
  // work, and searchTick, prepareTick and nearTick every 10 or 100 ms.
  const idle = ['meshTick', 'searchTick', 'prepareTick', 'nearTick'];
  // A population, so the runtime looks for NPCs found later (discover).
  const f = fixture({count:3, humans:[100], human:{100:{pos:[500,500,0]}},
    population:(id, state) => ({home:state.pos.slice(), cell:state.cellOrWorld, leash:400}),
    meshes:new Map([[60, square()], [61, square()]])});
  f.advance(30000);
  assert.equal(f.status().active, 3, 'The cast is ready');
  const runs = () => Object.fromEntries(idle.map(name => [name, f.reads.get(name) || 0]));
  let before = runs();
  f.advance(60000);
  assert.ok(runs().nearTick > before.nearTick, 'Somebody is near, so nearTick runs');
  for (const name of ['meshTick', 'searchTick', 'prepareTick'])
    assert.equal(runs()[name], before[name], name + ' sleeps with nothing to do');
  f.disconnect(100);
  f.advance(2000);
  before = runs();
  f.advance(60000);
  assert.deepEqual(runs(), before, 'With nobody on and the cast ready, none of them runs');
  // An NPC found later, in a cell whose mesh is not loaded yet, wakes the
  // tasks that load the mesh and prepare it, and then walks.
  f.addNpc(9001, {cellOrWorld:61, pos:[100,100,0]});
  const from = f.moves.length;
  f.advance(30000);
  assert.ok(runs().meshTick > before.meshTick && runs().prepareTick > before.prepareTick,
    'The new NPC woke the mesh and prepare tasks: ' + JSON.stringify(runs()));
  assert.ok(f.moves.slice(from).some(m => m.id === 9001 && m.speed > 0), 'The new NPC walks');
  before = runs();
  f.advance(60000);
  for (const name of ['meshTick', 'searchTick', 'prepareTick'])
    assert.equal(runs()[name], before[name], name + ' sleeps again once its work is done');
  f.stop();
});
test('The background task runs only when an NPC or the minute\'s look at the purses is due', () => {
  // #7738: backgroundTick ran every 20 ms whatever was due, 3,000 times a
  // minute with every NPC stationary and nobody near.
  const background = f => f.ran.get('backgroundTick') || 0;
  // Three NPCs with no navigation: all stationary, none ever due.
  const still = fixture({count:3, meshes:new Map()});
  still.advance(30000);
  assert.equal(still.status().unavailable, 3, 'The whole cast is stationary');
  let runs = background(still);
  still.advance(180000);
  assert.ok(background(still) - runs >= 3 && background(still) - runs <= 4, 'About once a minute, not 3,000 times: ' + (background(still) - runs));
  still.stop();
  // Three wandering NPCs nobody can see: a turn each every 15 seconds.
  const walking = fixture({count:3});
  walking.advance(30000);
  assert.equal(walking.status().active, 3);
  runs = background(walking);
  const from = walking.moves.length;
  walking.advance(60000);
  assert.ok(background(walking) - runs <= 3 * 4 + 2, 'One run per turn due, about 13 a minute: ' + (background(walking) - runs));
  for (const id of [1, 2, 3]) assert.ok(walking.moves.slice(from).some(m => m.id === id), 'NPC ' + id + ' still walks');
  walking.stop();
});
test('The merchant purses are said when they are not well, and once when they are again (#10742)', () => {
  const purses = {verified:2, catalogue:2, initialized:0};
  const f = fixture({ids:[1], purses});
  const said = () => f.logs.filter(l => l.startsWith('NPC merchant purses'));
  f.advance(180000);
  assert.equal(said().length, 0, 'All verified: nothing is said');
  purses.verified = 1;
  f.advance(300000);
  assert.deepEqual(said(), ['NPC merchant purses: 1/2 verified; 0 first-time purses; native transfer present'], 'One is not: said once');
  purses.verified = 0;
  f.advance(120000);
  assert.equal(said().length, 2, 'Worse: said again');
  purses.verified = 2;
  f.advance(300000);
  assert.equal(said().length, 3, 'Well again: said once');
  assert.match(said()[2], /2\/2 verified/);
  f.stop();
});
test('A fight nobody can see keeps its pace: the less frequent steps are for wandering only', () => {
  const f = fixture({count:2, npc:{1:{aggression:3, pos:[100,100,0]}, 2:{aggression:0, pos:[150,150,0]}}});
  for (let i = 0; i < 6; i++) f.advance(10000);
  const hits = f.attacks.filter(a => a.id === 1);
  assert.ok(hits.length > 15, 'Unseen, 1 still attacks 2 at its usual pace: ' + hits.length + ' attacks in a minute');
  f.stop();
});

// #7312: a Damphall Mine miner walked up to a tester and killed them. Every
// server NPC moved at 60 in every mode, every game played a walk, and after
// its first fight it wandered with its weapon out.
test('A wandering NPC walks at its race\'s walk, and is sent a walk', () => {
  const f = fixture({count:1, npc:{1:{walkSpeed:77,runSpeed:339}}, humans:[100], human:{100:{pos:[300,300,0]}}});
  f.advance(30000);
  const walking = f.moves.filter(m => m.id === 1 && m.speed > 0);
  assert.ok(walking.length > 0, 'it wanders');
  assert.ok(walking.every(m => m.speed === 77), 'at its walk: ' + [...new Set(walking.map(m => m.speed))]);
  assert.ok(f.snapshots.filter(s => s.id === 1 && s.speed > 0).every(s => s.runMode === 'Walking'));
  f.stop();
});
test('A chase runs at the race\'s run, and is sent a run', () => {
  const f = fixture({count:1,humans:[100],npc:{1:{combatTarget:100}},
    human:{100:{pos:[500,500,0]}}});
  f.advance(30000);
  assert.ok(f.attacks.length > 0, 'it reaches the target and attacks');
  const chase = f.moves.filter(m => m.id === 1 && m.speed > 0 && m.at < f.attacks[0].at);
  assert.ok(chase.length > 0 && chase.every(m => m.speed === 370), 'the chase is at 370: ' + [...new Set(chase.map(m => m.speed))]);
  assert.ok(f.snapshots.filter(s => s.id === 1 && s.speed > 0 && s.at < f.attacks[0].at).every(s => s.runMode === 'Running'));
  // It covers the 693 units to its target in under three seconds, not the
  // eleven and a half a walk at 60 took.
  assert.ok(f.attacks[0].at < 3000, 'first attack at ' + f.attacks[0].at + ' ms');
  f.stop();
});
test('A flight runs at the race\'s run', () => {
  const f = fixture({count:1, humans:[100],
    npc:{1:{confidence:0,combatTarget:100,meleeReach:0}},human:{100:{pos:[20,20,0]}}});
  f.advance(3000);
  const flight = f.moves.filter(m => m.id === 1 && m.speed > 0);
  assert.ok(flight.length > 0 && flight.every(m => m.speed === 370), 'flees at 370: ' + [...new Set(flight.map(m => m.speed))]);
  f.stop();
});
test('A fight that ends puts the weapon away, and wandering does not draw it again', () => {
  const f = fixture({count:1,humans:[100],npc:{1:{combatTarget:100}},
    human:{100:{pos:[60,60,0]}}});
  f.advance(3000);
  assert.ok(f.attacks.length > 0, 'it fights');
  assert.ok(f.states.get(1).isWeapDrawn, 'the swing drew its weapon');
  assert.equal(f.sheathes.length, 0, 'nothing is put away mid fight');
  // The fight is over: the target falls and nobody else is hostile.
  f.states.get(1).combatTarget = 0;
  f.states.get(100).isDead = true;
  f.advance(1000);
  assert.equal(f.sheathes.length, 1, 'one sheathe when it ends: ' + JSON.stringify(f.sheathes));
  assert.equal(f.sheathes[0].drawn, true);
  assert.equal(f.states.get(1).isWeapDrawn, false);
  f.advance(30000);
  assert.equal(f.sheathes.length, 1, 'wandering asks for nothing more');
  const after = f.moves.filter(m => m.id === 1 && m.speed > 0 && m.at > f.sheathes[0].at);
  assert.ok(after.length > 0 && after.every(m => m.speed === 80.1), 'and it walks again');
  f.stop();
});

// #10192: enemy archers never shot. The server had no ranged attack, so an
// archer ran up to whoever it fought and hit them with its bow.
const archer = (overrides = {}) => Object.assign({combatTarget:100,shotRange:2000}, overrides);
test('An archer with a clear shot stands, faces its target and shoots, a shot at a time', () => {
  const f = fixture({count:1,humans:[100],npc:{1:archer()},human:{100:{pos:[500,10,0]}}});
  f.advance(10000);
  assert.ok(f.shots.length >= 3, 'it shoots again and again: ' + f.shots.length);
  assert.ok(f.shots.every(s => s.target === 100));
  assert.ok(f.shots.slice(1).every((s,i) => s.at-f.shots[i].at >= 2500), 'never before the last shot is over');
  assert.ok(f.shots.slice(1).every((s,i) => s.at-f.shots[i].at < 3000), 'and soon after it');
  assert.ok(f.moves.filter(m => m.id === 1 && m.at >= f.shots[0].at).every(m => m.speed === 0), 'it stands');
  assert.ok(Math.abs(f.states.get(1).rot[2]-90) < 1, 'facing them: ' + f.states.get(1).rot);
  assert.equal(f.attackAttempts.length, 0, 'it hits nobody with the bow');
  // They step round it: it turns with them, also while it draws.
  f.states.get(100).pos = [10,500,0];
  f.advance(300);
  assert.ok(Math.abs(f.states.get(1).rot[2]) < 2, 'it turns to them: ' + f.states.get(1).rot);
  f.stop();
});
test('Within reach of a blow an archer uses its bow for one, and without a bow nobody shoots', () => {
  const near = fixture({count:1,humans:[100],npc:{1:archer()},human:{100:{pos:[60,60,0]}}});
  near.advance(5000);
  assert.equal(near.shots.length, 0);
  assert.ok(near.attacks.length > 0);
  near.stop();
  const none = fixture({count:1,humans:[100],npc:{1:archer({shotRange:0})},human:{100:{pos:[500,10,0]}}});
  none.advance(5000);
  assert.equal(none.shots.length, 0);
  assert.ok(none.attacks.length > 0, 'it runs up to them as before');
  none.stop();
});
// #10192: with a blade in its pack it struck with the bow all the same.
test('An archer in reach of its target takes its blade, and its bow again once they are away', () => {
  const f = fixture({count:1,humans:[100],npc:{1:archer({spareBlade:true,spareShotRange:0,walkSpeed:80,runSpeed:100})},
    human:{100:{pos:[60,60,0]}}});
  f.advance(3000);
  assert.deepEqual(f.swaps.map(s => s.to), ['blade'], 'one swap');
  assert.ok(f.attacks.length > 0 && f.attacks.every(a => a.at > f.swaps[0].at), 'and no blow with the bow before it');
  // A step out of reach: it goes after them with the blade.
  const [x,y] = f.states.get(1).pos;
  f.states.get(100).pos = [x+200,y,0];
  f.advance(500);
  assert.equal(f.swaps.length, 1, 'no swap back for a step: ' + JSON.stringify(f.swaps));
  assert.equal(f.shots.length, 0);
  assert.ok(f.states.get(1).pos[0] > x, 'it follows');
  // Away: further than it runs in the time the bow takes to come out.
  f.states.get(100).pos = [f.states.get(1).pos[0]+500,y,0];
  f.advance(3000);
  assert.deepEqual(f.swaps.map(s => s.to), ['blade','bow']);
  assert.ok(f.shots.length > 0, 'and it shoots');
  f.stop();
});
test('An archer that took its blade has its bow in hand again after the fight', () => {
  const f = fixture({count:1,humans:[100],npc:{1:archer({spareBlade:true,spareShotRange:0})},human:{100:{pos:[60,60,0]}}});
  f.advance(3000);
  f.states.get(1).combatTarget = 0;
  f.states.get(100).isDead = true;
  f.advance(5000);
  assert.deepEqual(f.swaps.map(s => s.to), ['blade','bow']);
  assert.equal(f.shots.length, 0);
  f.stop();
});
test('An archer whose target is out of its range walks until they are in it', () => {
  const f = fixture({count:1,humans:[100],npc:{1:archer({shotRange:300,walkSpeed:80,runSpeed:100})},human:{100:{pos:[500,10,0]}}});
  f.advance(4000);
  assert.ok(f.shots.length > 0);
  assert.ok(f.shots[0].from[0] > 190, 'it came closer first: ' + f.shots[0].from);
  f.stop();
});
test('A cowardly archer flees, as before', () => {
  const f = fixture({count:1,humans:[100],npc:{1:archer({confidence:0})},human:{100:{pos:[300,10,0]}}});
  f.advance(5000);
  assert.equal(f.shots.length, 0);
  assert.ok(f.moved.has(1));
  f.stop();
});
// Three rooms in a U: the way from one end to the other goes round a wall.
const bend = height => geometry(
  [[0,0,0],[200,0,0],[400,0,0],[600,0,0],[0,200,0],[200,200,height],[400,200,height],[600,200,0],[0,400,0],[200,400,height],[400,400,height],[600,400,0]],
  [[0,1,4],[1,5,4],[4,5,8],[5,9,8],[2,3,6],[3,7,6],[6,7,10],[7,11,10],
    ...(height ? [[5,6,9],[6,10,9],[1,2,5],[2,6,5]] : [[5,6,9],[6,10,9]])]);
test('A wall between an archer and its target is walked round, not shot through', () => {
  // The floor between x 200 and 400 is missing below y 200.
  const f = fixture({count:1,humans:[100],meshes:new Map([[60,bend(0)]]),
    npc:{1:archer({pos:[100,20,0]})},human:{100:{pos:[500,20,0]}}});
  f.advance(6000);
  assert.ok(f.shots.length > 0, 'it finds a clear shot');
  const from = f.shots[0].from;
  const gapY = x => from[1]+(20-from[1])*(x-from[0])/(500-from[0]);
  assert.ok((from[0] >= 200 || gapY(200) >= 199) && gapY(400) >= 199 || from[0] >= 400,
    'the line of the first shot clears the wall: ' + from);
  f.stop();
});
test('A rise in the floor higher than the line between them hides the target', () => {
  const low = fixture({count:1,humans:[100],meshes:new Map([[60,bend(40)]]),
    npc:{1:archer({pos:[100,300,20]})},human:{100:{pos:[500,300,20]}}});
  low.advance(1500);
  assert.ok(low.shots.length > 0 && low.shots[0].from[0] < 200, 'over a low rise it shoots from where it stood');
  low.stop();
  const high = fixture({count:1,humans:[100],meshes:new Map([[60,bend(160)]]),
    npc:{1:archer({pos:[100,300,80]})},human:{100:{pos:[500,300,80]}}});
  high.advance(8000);
  assert.ok(high.shots.length === 0 || high.shots[0].from[2] > 95, 'over a high one it climbs first: ' + JSON.stringify(high.shots[0]));
  assert.ok(high.moved.has(1));
  high.stop();
});
test('A shut gate stops a shot as it stops a walk', () => {
  const gates = [{cell:60,id:700,base:800,pos:[300,300,0],rot:[0,0,0],scale:1,bounds:[-400,-8,0,400,8,200]}];
  const make = open => fixture({count:1,humans:[100],npc:{1:archer({pos:[100,50,0]})},human:{100:{pos:[500,550,0]}},
    meshes:new Map([[60,grid()]]),gates,gateScripts:new Map([[800,'default2StateActivator'],[700,'']]),
    gateState:new Map([[700,{isDisabled:false,lastAnimEvent:open ? 'opening' : 'close'}]])});
  const shut = make(false);shut.advance(4000);
  assert.equal(shut.shots.length, 0);
  shut.stop();
  const open = make(true);open.advance(4000);
  assert.ok(open.shots.length > 0, 'open, it shoots through');
  open.stop();
});
test('An archer over a drawn shot stands until it is loosed, and puts the bow away when the fight ends', () => {
  const f = fixture({count:1,humans:[100],npc:{1:archer()},human:{100:{pos:[500,10,0]}}});
  f.advance(1500);
  assert.equal(f.shots.length, 1);
  // They run in close: it finishes the shot, then strikes.
  f.states.get(100).pos = [60,60,0];
  f.advance(f.shots[0].at+2400-f.time());
  assert.equal(f.attackAttempts.length, 0, 'no blow over a drawn bow');
  f.advance(500);
  assert.ok(f.attacks.length > 0);
  f.states.get(1).combatTarget = 0;f.states.get(100).isDead = true;
  f.advance(1000);
  assert.equal(f.sheathes.length, 1);
  f.stop();
});
// #9538: a summoned creature is a server actor that keeps to its caster and
// fights what fights them, never its caster, never a person unprovoked.
const summonPolicy = (summons, caster = 100) => (id, state) =>
  Object.assign({home:state.pos.slice(), cell:60, leash:summons.has(id) ? 2048 : 4096, swims:false, ambush:false},
    summons.has(id) ? {summon:{caster}, follow:caster} : {});
const near = (f, a, b) => Math.hypot(...f.states.get(a).pos.map((v,i) => v-f.states.get(b).pos[i]));
test('A summon walks after its caster and stops beside them', () => {
  const f = fixture({ids:[1], humans:[100], population:summonPolicy(new Set([1])),
    npc:{1:{pos:[20,20,0]}}, human:{100:{isConnected:true, pos:[560,560,0]}}});
  f.advance(15000);
  assert.ok(near(f,1,100) <= 200, 'ends beside its caster: ' + near(f,1,100));
  assert.equal(f.attackAttempts.length, 0, 'and attacks nobody');
  f.states.get(100).pos = [30,560,0];
  f.advance(15000);
  assert.ok(near(f,1,100) <= 200, 'and follows when its caster moves on: ' + near(f,1,100));
  f.stop();
});
test('A summon never turns on its caster, even after a blow from them', () => {
  const f = fixture({ids:[1], humans:[100], population:summonPolicy(new Set([1])),
    npc:{1:{combatTarget:100, aggression:3, factions:[{id:7,rank:0}]}},
    human:{100:{isConnected:true, pos:[60,60,0], factions:[{id:8,rank:0}]}},
    reactions:[{source:7,target:8,reaction:1}]});
  f.advance(15000);
  assert.deepEqual(f.attackAttempts.filter(a => a.target === 100), []);
  f.stop();
});
test('A summon fights the NPC that fights its caster', () => {
  const f = fixture({ids:[1,2], humans:[100], population:summonPolicy(new Set([1])),
    npc:{1:{pos:[20,20,0]}, 2:{pos:[330,330,0], combatTarget:100}},
    human:{100:{isConnected:true, pos:[300,300,0]}}});
  f.advance(15000);
  assert.ok(f.attacks.some(a => a.id === 1 && a.target === 2), 'it strikes the attacker: ' + JSON.stringify(f.attackAttempts.slice(0,3)));
  assert.ok(!f.attackAttempts.some(a => a.id === 1 && a.target === 100));
  f.stop();
});
test('A summon leaves an NPC alone that has no quarrel with its caster', () => {
  const f = fixture({ids:[1,2], humans:[100], population:summonPolicy(new Set([1])),
    npc:{1:{pos:[20,20,0]}, 2:{pos:[330,330,0]}},
    human:{100:{isConnected:true, pos:[300,300,0]}}});
  f.advance(15000);
  assert.equal(f.attackAttempts.filter(a => a.id === 1).length, 0);
  f.stop();
});
test('An NPC hostile to the caster fights their summon as it would the caster', () => {
  const f = fixture({ids:[1,2], humans:[100], population:summonPolicy(new Set([1])),
    npc:{1:{pos:[300,300,0]}, 2:{pos:[330,330,0], aggression:1, factions:[{id:7,rank:0}]}},
    human:{100:{isConnected:true, pos:[280,280,0], factions:[{id:8,rank:0}]}},
    reactions:[{source:7,target:8,reaction:1}]});
  f.advance(15000);
  assert.ok(f.attackAttempts.some(a => a.id === 2 && a.target === 1), 'the hostile NPC goes for the summon too');
  assert.ok(f.attacks.some(a => a.id === 1 && a.target === 2), 'and the summon fights it');
  f.stop();
});
// #10494: a world event's members are one side, and say when one of them starts a fight with a person.
const eventPolicy = sides => id => ({home:[300,300,0],leash:1024,cell:60,...(sides[id] ? {side:sides[id]} : {})});
test('Two members of one world event leave each other alone, whatever their factions', () => {
  const run = sides => {
    const f = fixture({ids:[1,2], population:eventPolicy(sides),
      npc:{1:{pos:[300,300,0], aggression:2}, 2:{pos:[330,330,0], aggression:2}}});
    f.advance(15000);
    const n = f.attackAttempts.length;
    f.stop();
    return n;
  };
  assert.equal(run({1:'event:a',2:'event:a'}), 0);
  assert.ok(run({1:'event:a',2:'event:b'}) > 0, 'two events are two sides');
  assert.ok(run({1:'event:a'}) > 0, 'and a creature of the wild is on neither');
});
test('A member that starts a fight with a person says so once', () => {
  const seen = [];
  const f = fixture({ids:[1,2], humans:[100], population:eventPolicy({1:'event:a'}), fightBegan:(id,person) => seen.push([id,person]),
    npc:{1:{pos:[300,300,0], aggression:2}, 2:{pos:[60,60,0], aggression:2}}, human:{100:{isConnected:true, pos:[280,280,0]}}});
  f.advance(15000);
  assert.ok(f.attackAttempts.some(a => a.id === 1 && a.target === 100));
  assert.deepEqual(seen.filter(s => s[1] === 100), [[1,100]]);
  assert.equal(seen.length, 1, 'nobody but a member, and only about a person');
  f.stop();
});
/*
  SIGHT AND HEARING (#10552).
  A hall 3000 long, its floor in strips of 200, with or without a wall across.
*/
function hall(wallAt) {
  const v = [], t = [];
  for (let x = 0; x <= 3000; x += 200) v.push([x,0,0],[x,400,0]);
  for (let i = 0; i < 15; i++) if (i !== wallAt) t.push([i*2,i*2+2,i*2+1],[i*2+2,i*2+3,i*2+1]);
  return new Map([[60, geometry(v,t)]]);
}
const FOE = {aggression:1, factions:[{id:7,rank:0}]}, THEM = {isHuman:true, isConnected:true, factions:[{id:8,rank:0}]};
function seeingHall(o) {
  return fixture(Object.assign({ids:[1], humans:[100], meshes:hall(o.wall), reactions:[{source:7,target:8,reaction:1}],
    npc:{1:Object.assign({pos:[1000,200,0], rot:[0,0,o.faces === undefined ? 90 : o.faces]}, FOE)},
    human:{100:Object.assign({pos:[o.at,200,0]}, THEM)},
    population:() => ({home:[1000,200,0], cell:60, leash:2500, swims:false}),
    stealth:() => ({crouched:!!o.crouched, ease:o.ease || 1, quiet:!!o.lightStep})}, o.more || {}));
}
// It is held facing one way until it runs: a guard turns as it wanders.
const HELD = {1:Object.assign({pos:[1000,200,0], rot:[0,0,90], walkSpeed:0}, FOE)};
const goesForThem = o => { const f = seeingHall(Object.assign({more:{npc:HELD}}, o)); f.advance(3000); f.stop(); return f.attackAttempts.length > 0 || f.moves.some(m => m.speed > 100); };
test('An enemy fights somebody upright in front of it', () => assert.equal(goesForThem({at:1900}), true));
test('and not somebody standing behind its back', () => assert.equal(goesForThem({at:300}), false));
test('It hears somebody close behind it', () => assert.equal(goesForThem({at:920}), true));
test('With Light Step nobody crouched is heard, only seen (#9823)', () => {
  assert.equal(goesForThem({at:920, crouched:true}), true);
  assert.equal(goesForThem({at:920, crouched:true, lightStep:true}), false);
  assert.equal(goesForThem({at:1400, crouched:true, lightStep:true}), true);
});
test('Crouched, somebody is seen from near and not from afar', () => {
  assert.equal(goesForThem({at:1900, crouched:true}), false);
  assert.equal(goesForThem({at:1400, crouched:true}), true);
});
test('Points in Sneak bring that nearer still', () => assert.equal(goesForThem({at:1400, crouched:true, ease:0.75}), false));
test('A wall hides somebody it would have seen', () => assert.equal(goesForThem({at:1900, wall:7}), false));
test('It hears somebody run behind it and not somebody walk', () => {
  for (const [pace, heard] of [[300,true],[90,false]]) {
    const f = seeingHall({at:100, more:{npc:HELD}});
    for (let i = 0; i < 40 && f.states.get(100).pos[0] < 500; i++) { f.advance(250); f.states.get(100).pos[0] += pace/4; }
    assert.equal(f.moves.some(m => m.id === 1 && m.speed > 100), heard, 'at ' + pace);
    f.stop();
  }
});

/*
  WHAT ENEMIES DO IN A FIGHT (#10552, #10553; Patrick's picks of 27 Dec 2026).
  arena() is an open floor of squares 100 across with walls (squares left
  out) and doors; foes are of one species unless a test says otherwise.
*/
const OPEN = 30;
function arena(o = {}) {
  const n = o.wide || OPEN, m = o.deep || n, v = [], t = [], doors = [], at = (x, y) => y*(n+1)+x;
  for (let y = 0; y <= m; y++) for (let x = 0; x <= n; x++) v.push([x*100, y*100, 0]);
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
    if (o.wall && o.wall(x, y)) continue;
    const door = o.door && o.door(x, y);
    for (const corners of [[at(x,y),at(x+1,y),at(x,y+1)], [at(x+1,y),at(x+1,y+1),at(x,y+1)]]) {
      if (door) doors.push([t.length, door]);
      t.push(corners);
    }
  }
  return new Map([[60, geometry(v, t, [], true, doors)]]);
}
const BANDIT = {aggression:1, confidence:2, factions:[{id:7,rank:0}], shotRange:0};
function fight(o = {}) {
  const npc = {}, foes = o.foes || {1:{}};
  for (const id of Object.keys(foes)) npc[id] = Object.assign({pos:[1550,1550,0]}, BANDIT, foes[id]);
  const people = o.people || {100:{pos:[1550,1950,0]}}, human = {};
  for (const id of Object.keys(people)) human[id] = Object.assign({}, THEM, people[id]);
  return fixture(Object.assign({ids:Object.keys(foes).map(Number), humans:Object.keys(people).map(Number), meshes:o.meshes || arena(o),
    reactions:[{source:7,target:8,reaction:1}], npc, human, doors:o.doors,
    population:id => Object.assign({home:npc[id].pos.slice(), cell:60, leash:3000, swims:false, kind:'enemy', species:'nord', boss:false}, (o.policy || {})[id]),
    stealth:id => Object.assign({crouched:false, ease:1, light:1}, (o.stealth || {})[id]),
    swing:o.swing, fight:Object.assign({random:() => 0.5}, o.fight)}, o.more || {}));
}
const strikes = (f, id, target, from = 0) => f.attacks.some(m => m.id === id && (!target || m.target === target) && m.at >= from);
const stands = {walkSpeed:0, runSpeed:0};

test('An enemy does not see somebody through a shut door, and does through an open one or one to another room', () => {
  const door = {wall:(x,y) => y === 17 && x !== 15, door:(x,y) => y === 17 && x === 15 && 777};
  for (const [what, state, sees] of [['shut',{},false], ['open',{open:true},true], ['to another room',{load:true},true]]) {
    const f = fight(Object.assign({foes:{1:stands}, doors:new Map([[777,state]])}, door));
    f.advance(5000);
    assert.equal(f.runtime().getActorStatus(1).target === 100, sees, what);
    f.stop();
  }
});
test('In the dark somebody is seen from nearer', () => {
  for (const [light, sees] of [[1,true],[0.5,false]]) {
    const f = fight({foes:{1:stands}, people:{100:{pos:[1550,2400,0]}}, stealth:{100:{light}}});
    f.advance(5000);
    assert.equal(f.runtime().getActorStatus(1).target === 100, sees, 'light ' + light);
    f.stop();
  }
});
test('A blinded enemy sees less far and hears as well as ever, and is asked about once a step', () => {
  for (const [sight, y, sees] of [[1,2400,true],[0.8,2400,true],[0.5,2400,false],[0,2400,false],[0,1640,true]]) {
    const asked = [];
    const f = fight({foes:{1:stands}, people:{100:{pos:[1550,y,0]}, 101:{pos:[1600,2700,0]}}, fight:{sight:id => { asked.push(id+' '+f.time()); return sight; }}});
    f.advance(5000);
    assert.equal(f.runtime().getActorStatus(1).target === 100, sees, sight + ' at ' + y);
    assert.equal(new Set(asked).size, asked.length);
    f.stop();
  }
});
test('Nobody notices somebody unseen, and an enemy loses them at once and looks where they were', () => {
  let hidden = false;
  const f = fight({fight:{unseen:id => hidden && id === 100}});
  f.advance(3000);
  assert.ok(strikes(f, 1, 100), 'it fights them first');
  hidden = true;
  f.states.get(100).pos = [2850,2850,0];
  const from = f.time();
  f.advance(3000);
  assert.ok(!f.attacks.some(m => m.at > from+200), 'no blow at nobody');
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  f.stop();
});

const corner = {wall:(x,y) => y === 20 && x > 2};
test('An enemy that loses somebody comes to where it last saw them, looks about for 20 seconds and goes back', () => {
  const f = fight(Object.assign({}, corner, {people:{100:{pos:[350,1950,0]}}, foes:{1:{pos:[1550,1550,0], rot:[0,0,-90]}}}));
  f.states.get(1).combatTarget = 100;
  f.advance(1500);
  f.states.get(1).combatTarget = 0;
  // Round the end of the wall and away behind it.
  for (const p of [[150,2050,0],[350,2250,0],[850,2550,0],[1550,2850,0],[2850,2850,0]]) {f.states.get(100).pos = p; f.advance(800);}
  f.advance(6000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat', 'it has not given up yet');
  const last = f.states.get(1).pos.slice();
  assert.ok(Math.hypot(last[0]-350, last[1]-2150) < 500, 'it is where it saw them last: ' + last);
  f.advance(4000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  assert.equal(f.sheathes.length, 0, 'weapon in hand');
  f.advance(15000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  assert.ok(Math.hypot(f.states.get(1).pos[0]-last[0], f.states.get(1).pos[1]-last[1]) < 500, 'about there');
  f.advance(8000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'ambient');
  assert.equal(f.sheathes.length, 1);
  assert.equal(f.attacks.length, 0);
  f.stop();
});
test('Found again while it looks, they fight on', () => {
  const f = fight({});
  f.advance(2000);
  f.states.get(100).pos = [2950,2950,0];
  f.states.get(1).walkSpeed = f.states.get(1).runSpeed = 1;
  f.advance(12000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  Object.assign(f.states.get(1), {walkSpeed:80.1, runSpeed:370, rot:[0,0,0]});
  const p = f.states.get(1).pos;
  f.states.get(100).pos = [p[0],p[1]+60,0];
  const from = f.time();
  f.advance(3000);
  assert.ok(strikes(f, 1, 100, from));
  f.stop();
});

const CAMP = {1:{pos:[1550,1550,0],rot:[0,0,180]}, 2:{pos:[1250,1550,0],rot:[0,0,180]}, 3:{pos:[1850,1550,0],rot:[0,0,180]},
  4:{pos:[1550,1250,0],rot:[0,0,180]}, 5:{pos:[1150,1250,0],rot:[0,0,180]}, 6:{pos:[1950,1250,0],rot:[0,0,180]}};
const still = foes => Object.fromEntries(Object.entries(foes).map(([k,v]) => [k, Object.assign({}, v, stands)]));
const cameFor = f => f.ids.filter(id => id !== 1 && ['combat'].includes(f.runtime().getActorStatus(id).mode));
test('A blow brings three friends of its kind and no more, and none that call in turn', () => {
  const f = fight({foes:still(CAMP), people:{100:{pos:[1550,2500,0]}}, policy:{2:{species:'wolf'}}});
  f.advance(1000);
  assert.deepEqual(cameFor(f), [], 'nobody sees somebody behind them');
  f.states.get(1).combatTarget = 100;
  f.advance(500);
  assert.equal(cameFor(f).length, 3);
  assert.ok(!cameFor(f).includes(2), 'the wolf stays');
  f.stop();
});
test('A quiet kill brings nobody', () => {
  const f = fight({foes:still(CAMP), people:{100:{pos:[1550,2500,0]}}});
  f.advance(1000);
  Object.assign(f.states.get(1), {combatTarget:100, isDead:true});
  f.advance(1000);
  assert.deepEqual(cameFor(f), []);
  f.stop();
});
test('Friends do not come through a shut door, nor from too far away', () => {
  for (const [what, o, comes] of [['shut',{doors:new Map([[777,{}]])},0], ['open',{doors:new Map([[777,{open:true}]])},1]]) {
    const f = fight(Object.assign({wall:(x,y) => y === 14 && x !== 15, door:(x,y) => y === 14 && x === 15 && 777,
      foes:still({1:CAMP[1], 4:CAMP[4]}), people:{100:{pos:[1550,2500,0]}}}, o));
    f.advance(1000);
    f.states.get(1).combatTarget = 100;
    f.advance(500);
    assert.equal(cameFor(f).length, comes, what);
    f.stop();
  }
  const f = fight({foes:still({1:CAMP[1], 4:{pos:[1550,350,0],rot:[0,0,180]}}), people:{100:{pos:[1550,2500,0]}}});
  f.advance(1000);
  f.states.get(1).combatTarget = 100;
  f.advance(500);
  assert.deepEqual(cameFor(f), []);
  f.stop();
});

const room = {wall:(x,y) => y === 10 && x !== 1};
test('A bandit left alone and bleeding runs out of sight and is gone', () => {
  const gone = [];
  const f = fight(Object.assign({}, room, {foes:{1:{pos:[1550,1550,0]}}, people:{100:{pos:[1550,1700,0]}}, fight:{gone:id => {gone.push(id); f.states.get(id).isDisabled = true;}}}));
  f.advance(2500);
  assert.ok(strikes(f, 1));
  f.states.get(1).health = 0.45;
  const from = f.time()+200;
  f.advance(20000);
  assert.ok(!strikes(f, 1, 100, from), 'it strikes nobody as it runs');
  assert.deepEqual(gone, [1]);
  assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
  f.stop();
});
test('With friends about it fights on until it is nearly dead', () => {
  for (const [health, runs] of [[0.45,false],[0.15,true]]) {
    const f = fight(Object.assign({}, room, {foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1750,1550,0]}}, people:{100:{pos:[1550,1700,0]}}, fight:{gone(id) {f.states.get(id).isDisabled = true;}}}));
    f.advance(1000);
    f.states.get(1).health = health;
    f.advance(1000);
    assert.equal(f.runtime().getActorStatus(1).mode === 'flee', runs, 'health ' + health);
    f.stop();
  }
});
test('The undead, a boss, the rallied and somebody with nowhere to run fight to the end', () => {
  for (const [what, o] of [['undead',{policy:{1:{species:'draugr'}}}], ['boss',{policy:{1:{boss:true}}}], ['second boss',{fight:{bossToo:() => true}}], ['rallied',{}],
    ['cornered',{wide:5, deep:5, wall:undefined, foes:{1:{pos:[250,250,0]}}, people:{100:{pos:[250,350,0]}}}]]) {
    const f = fight(Object.assign({}, room, {foes:{1:{pos:[1550,1550,0]}}, people:{100:{pos:[1550,1700,0]}}}, o,
      {fight:Object.assign({gone() {assert.fail('gone');}}, o.fight)}));
    f.advance(1000);
    f.states.get(1).health = 0.05;
    f.states.get(1).isRallied = what === 'rallied';
    f.advance(1500);
    const from = f.time();
    f.advance(3000);
    assert.ok(strikes(f, 1, 100, from), what);
    f.stop();
  }
});

// #10536: a creature an enemy's spell summoned: 2, and its caster is 1.
const called = {2:{species:'', kind:'', summon:{caster:1}, follow:1}};
test('An enemy\'s creature fights whoever its caster fights, and goes with it otherwise', () => {
  const f = fight({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1500,0], factions:[{id:9,rank:0}], aggression:0}}, people:{100:{pos:[1550,1950,0]}}, policy:called});
  f.advance(4000);
  assert.ok(strikes(f, 2, 100), 'it strikes the person its caster fights');
  assert.ok(!f.attacks.some(m => m.target === 1 || m.target === 2));
  f.states.get(100).pos = [2850,2850,0]; f.states.get(100).isDisabled = true;
  f.advance(1000);
  const from = f.time();
  f.states.get(1).pos = [450,450,0];
  f.advance(20000);
  assert.ok(!strikes(f, 2, 0, from));
  assert.ok(near(f, 1, 2) <= 400, 'it follows its caster: ' + near(f, 1, 2));
  assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
  f.stop();
});
test('Neither it, its caster nor their own kind turns on another after a stray blow, whatever their factions', () => {
  const f = fight({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1550,0], factions:[{id:8,rank:0}], aggression:3}, 3:{pos:[1550,1650,0]}}, people:{100:{pos:[2900,2900,0]}}, policy:called});
  f.advance(1000);
  f.states.get(1).combatTarget = 2; f.states.get(2).combatTarget = 3; f.states.get(3).combatTarget = 2;
  f.advance(5000);
  assert.deepEqual(f.attacks, []);
  f.stop();
});
test('It answers whoever strikes it, and a Bulwark holds it', () => {
  const f = fight({foes:{1:Object.assign({pos:[450,450,0]}, stands), 2:{pos:[450,650,0], aggression:0}}, people:{100:{pos:[450,1000,0], factions:[]}, 101:{pos:[850,650,0], factions:[]}}, policy:called});
  f.advance(1000);
  assert.deepEqual(f.attacks, []);
  f.states.get(2).combatTarget = 100;
  f.advance(3000);
  assert.ok(strikes(f, 2, 100));
  const from = f.time();
  assert.equal(f.runtime().hold(2, 101), true);
  f.advance(5000);
  assert.ok(strikes(f, 2, 101, from));
  f.stop();
});
test('It fights nobody once its caster has fallen', () => {
  const f = fight({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1500,0]}}, policy:called});
  f.advance(3000);
  f.states.get(1).isDead = true;
  f.advance(1000);
  const from = f.time();
  f.advance(4000);
  assert.ok(!strikes(f, 2, 0, from));
  f.stop();
});

// #10588: 1 is under the command of the person 100 while `on`.
function commanded(o = {}) {
  const spell = {on:true, by:100};
  const f = fight(Object.assign({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1550,2350,0]}}, people:{100:{pos:[1550,1850,0]}}}, o,
    {fight:Object.assign({heldBy:id => id === 1 && spell.on ? 'command' : '', heldFrom:() => spell.by,
      party:(p, q) => p !== q && p !== 102 && q !== 102}, o.fight)}));
  return {f, spell, struck:(id, by) => Object.assign(f.states.get(id), {combatTarget:by, struckAt:f.time()})};
}
const clean = f => assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
test('An enemy under command fights its own kind for whoever commands it, and is their enemy again after', () => {
  const {f, spell, struck} = commanded();
  f.advance(6000);
  assert.ok(strikes(f, 1, 2), 'it strikes the one that comes for them');
  assert.ok(!strikes(f, 1, 100));
  assert.ok(strikes(f, 2), 'and that one fights on');
  // The engine still remembers the blows between the two.
  struck(1, 2); struck(2, 1);
  f.advance(500);
  spell.on = false;
  f.advance(300);
  const from = f.time();
  f.advance(6000);
  assert.ok(!strikes(f, 1, 2, from) && !strikes(f, 2, 1, from), 'the two are friends again');
  assert.ok(strikes(f, 1, 100, from), 'and it goes for the person');
  clean(f); f.stop();
});
test('It turns on nobody in their party, whatever blow it took, and answers anybody else', () => {
  const {f, struck} = commanded({foes:{1:{pos:[1550,1550,0]}}, people:{100:{pos:[1550,1850,0]}, 101:{pos:[1550,1700,0]}, 102:{pos:[1700,1550,0], factions:[]}}});
  for (const id of [100, 101]) { struck(1, id); f.advance(3000); }
  assert.deepEqual(f.attacks, []);
  assert.equal(f.runtime().hold(1, 101), false, 'and no Bulwark holds it');
  assert.equal(f.runtime().hostileTo(1, 101), false);
  struck(1, 102);
  f.advance(3000);
  assert.ok(strikes(f, 1, 102));
  clean(f); f.stop();
});
test('It drops the fight it was in, and their own creature and their party\'s leave it alone', () => {
  const mine = caster => ({species:'', kind:'', summon:{caster}, follow:caster});
  const {f, spell} = commanded({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1550,0], factions:[]}, 3:{pos:[1450,1550,0], factions:[]}},
    people:{100:{pos:[1550,1700,0]}, 101:{pos:[1700,1700,0]}}, policy:{2:mine(100), 3:mine(101)}});
  spell.on = false;
  f.advance(3000);
  assert.ok(strikes(f, 1) && strikes(f, 2, 1) && strikes(f, 3, 1), 'they fight before it');
  spell.on = true;
  f.advance(300);
  const from = f.time();
  f.advance(4000);
  assert.deepEqual(f.attacks.filter(m => m.at > from), []);
  clean(f); f.stop();
});
test('A commanded mage\'s creature is on the same side', () => {
  const {f} = commanded({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1550,0]}, 3:{pos:[1550,2350,0]}}, policy:{2:{species:'', kind:'', summon:{caster:1}, follow:1}}});
  f.advance(6000);
  assert.ok(strikes(f, 2, 3) && !strikes(f, 2, 100) && !strikes(f, 2, 1) && !strikes(f, 1, 2));
  clean(f); f.stop();
});
test('It follows on foot past its home circle, never out of its cell, and walks home after', () => {
  const {f, spell} = commanded({foes:{1:{pos:[250,250,0]}}, policy:{1:{leash:500}}, people:{100:{pos:[250,2650,0]}}});
  let last = f.states.get(1).pos.slice(), leap = 0;
  const go = ms => { for (let t = 0; t < ms; t += 250) { f.advance(250); const p = f.states.get(1).pos; leap = Math.max(leap, Math.hypot(p[0]-last[0], p[1]-last[1])); last = p.slice(); } };
  go(30000);
  assert.ok(near(f, 1, 100) <= 200, 'beside them: ' + near(f, 1, 100));
  assert.ok(leap < 200, 'on foot: ' + leap);
  f.states.get(100).cellOrWorld = 61;
  go(3000);
  assert.equal(f.states.get(1).cellOrWorld, 60);
  assert.equal(f.runtime().getActorStatus(1).mode, 'follow');
  spell.on = false;
  go(90000);
  const p = f.states.get(1).pos;
  assert.ok(Math.hypot(p[0]-250, p[1]-250) <= 500, 'home: ' + p);
  assert.ok(leap < 200);
  clean(f); f.stop();
});
test('A coward fights for them too', () => {
  const {f} = commanded({foes:{1:{pos:[1550,1550,0], confidence:0}, 2:{pos:[1550,2350,0]}}});
  f.advance(6000);
  assert.ok(strikes(f, 1, 2));
  clean(f); f.stop();
});

// A rock: four squares with no floor, somebody on top of it.
const rock = {wall:(x,y) => x >= 14 && x <= 16 && y >= 18 && y <= 20 || y === 12 && x > 11};
// #8546: the search for a way spread to every side and stopped at 128 pieces
// of floor, so an enemy gave up on somebody who had walked a room away.
test('Somebody who walks a room away is still chased, however much floor lies between', () => {
  const f = fight({foes:{1:{pos:[250,250,0], combatTarget:100}}, people:{100:{pos:[450,250,0]}}, swing:{length:1000, hit:500}});
  f.advance(1200);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  f.states.get(100).pos = [2050,1850,0];
  const seen = new Set();
  for (let i = 0; i < 40; i++) { f.advance(500); seen.add(f.runtime().getActorStatus(1).mode); }
  assert.deepEqual([...seen], ['combat'], 'it never leaves the fight');
  assert.ok(Math.hypot(f.states.get(1).pos[0]-2050, f.states.get(1).pos[1]-1850) < 200, 'and gets there');
  f.stop();
});
test('An enemy that cannot reach somebody faces them for three seconds, then gets out of their sight', () => {
  const f = fight(Object.assign({}, rock, {people:{100:{pos:[1550,1950,200]}}}));
  f.advance(2500);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  assert.ok(!f.sheathes.length);
  f.advance(20000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'cover');
  const p = f.states.get(1).pos;
  assert.ok(p[1] < 1200, 'behind the wall: ' + p);
  assert.equal(f.attacks.length, 0);
  // It stays there, and is back once they are down.
  f.advance(20000);
  assert.deepEqual(f.states.get(1).pos, p);
  f.states.get(100).pos = [1350,1950,0];
  f.advance(15000);
  assert.ok(strikes(f, 1, 100), 'back in the fight');
  assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
  f.stop();
});
test('With its blade out it takes its bow again for somebody up there', () => {
  const f = fight(Object.assign({}, rock, {people:{100:{pos:[1550,1950,200]}}, foes:{1:{pos:[1550,1350,0], shotRange:0, spareShotRange:2000}}}));
  f.advance(12000);
  assert.deepEqual(f.swaps.map(m => m.to), ['bow']);
  assert.ok(f.shots.length > 1);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  f.stop();
});
test('A member of a world event that starts with a shot says so too, once', () => {
  const seen = [];
  const f = fight({foes:{1:{pos:[1550,1350,0], shotRange:2000}}, policy:{1:{side:'event:a'}}, people:{100:{pos:[1550,1950,0]}},
    more:{fightBegan:(id,person) => seen.push([id,person])}});
  f.advance(8000);
  assert.ok(f.shots.length > 1);
  assert.deepEqual(seen, [[1,100]]);
  f.stop();
});
test('A friend on whose side somebody has risen does not come against them (#10494)', () => {
  for (const [risen, comes] of [[null,true],[{eventOf:() => ({id:7})},false]]) {
    const f = fight({foes:{1:{rot:[0,0,0]}, 2:{pos:[1550,950,0], rot:[0,0,180]}}, policy:{2:{side:'event:7'}}, more:{risen}});
    Object.assign(f.states.get(1), {combatTarget:100, struckAt:f.time()});
    f.advance(2500);
    assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
    assert.equal(f.runtime().getActorStatus(2).mode === 'combat', comes);
    assert.ok(!f.sheathes.some(m => m.id === 2 || m === 2), 'nor turns to them for a moment');
    f.stop();
  }
});
test('An archer shoots back at them instead', () => {
  const f = fight(Object.assign({}, rock, {people:{100:{pos:[1550,1950,200]}}, foes:{1:{pos:[1550,1350,0], shotRange:2000}}}));
  f.advance(12000);
  assert.ok(f.shots.length > 2);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  f.stop();
});

const ALL = {power:true, bash:true, shield:true};
const melee = (tier, o = {}) => fight(Object.assign({swing:{length:1000, hit:500}, foes:{1:Object.assign({difficultyTier:tier, moves:ALL}, o.foe)},
  people:{100:Object.assign({pos:[1550,1640,0]}, o.person)}}, o));
const blows = f => new Set(f.attacks.map(m => m.blow));
function dice(...rolls) { let i = 0; return () => rolls[i++ % rolls.length]; }
test('In the open world and tier 1 an enemy swings, and now and then its shield goes up', () => {
  for (const tier of [0,1]) {
    const f = melee(tier, {fight:{random:dice(0.05,0.5,0.99,0.9)}, person:{isBlocking:true}});
    f.advance(20000);
    assert.deepEqual([...blows(f)], ['swing']);
    assert.ok(f.guards.some(g => g.up), 'tier ' + tier);
    f.stop();
  }
});
test('From tier 2 there are power attacks, from tier 4 a raised shield is bashed', () => {
  for (const [tier, seen] of [[2,['power','swing']],[3,['power','swing']],[4,['bash']]]) {
    const f = melee(tier, {fight:{random:dice(0.99,0.5)}, person:{isBlocking:true}});
    f.advance(15000);
    assert.deepEqual([...blows(f)].sort(), seen, 'tier ' + tier);
    f.stop();
  }
  const f = melee(4, {fight:{random:dice(0.99,0.5)}});
  f.advance(15000);
  assert.deepEqual([...blows(f)].sort(), ['power','swing']);
  f.stop();
});
test('Nobody makes a blow their race or their hands have not got', () => {
  const f = melee(4, {foe:{moves:{}}, fight:{random:dice(0.01,0.99,0.5)}, person:{isBlocking:true}});
  f.advance(10000);
  assert.deepEqual([...blows(f)], ['swing']);
  assert.equal(f.guards.length, 0);
  f.stop();
});
test('A raised shield comes down again, in a fight and at its end', () => {
  const f = melee(1, {fight:{random:dice(0.05)}});
  for (let i = 0; i < 300 && !f.states.get(1).isBlocking; i++) f.advance(100);
  assert.ok(f.states.get(1).isBlocking);
  const n = f.attacks.length;
  f.advance(4000);
  assert.ok(f.attacks.length > n, 'it strikes again');
  f.stop();
});

test('An enemy a Bulwark struck stays on them for six seconds, whoever else hits it', () => {
  const f = fight({foes:{1:{}}, people:{100:{pos:[1550,1640,0]}, 101:{pos:[1640,1550,0]}}});
  f.advance(1000);
  f.states.get(1).combatTarget = 101;
  f.advance(500);
  assert.equal(f.runtime().getActorStatus(1).target, 101);
  assert.equal(f.runtime().hold(1, 100), true);
  const from = f.time();
  f.advance(5500);
  assert.ok(f.attacks.filter(m => m.at > from+100).every(m => m.target === 100));
  assert.ok(strikes(f, 1, 100, from));
  f.advance(1500);
  assert.equal(f.runtime().getActorStatus(1).target, 101, 'then it goes for who hurt it');
  assert.equal(f.runtime().hold(1, 999), false, 'nobody there');
  f.stop();
});

test('A mage casts from where it has them clear, and backs off facing somebody who comes close', () => {
  const casts = [];
  const f = fight({people:{100:{pos:[1550,2300,0]}}, fight:{casting:{rangeOf:() => 900,
    act(id, target, info) {casts.push(Object.assign({at:f.time()}, info)); return info.clear && info.sinceCast > 2000 ? 1000 : 0;}}}});
  f.advance(8000);
  assert.ok(casts.some(c => c.clear && c.distance > 700), 'from afar');
  assert.ok(casts.some(c => c.sinceCast >= 1000 && c.sinceCast < Infinity));
  assert.equal(f.attacks.length, 0);
  const p = f.states.get(1).pos;
  f.states.get(100).pos = [p[0],p[1]+200,0];
  const from = f.time();
  f.advance(5000);
  const back = f.moves.filter(m => m.at > from+1000 && m.speed > 0);
  assert.ok(back.length > 0, 'it moves');
  assert.ok(back.every(m => m.speed <= 80.1 && Math.abs(m.direction) > 90 && Math.abs(m.direction) < 270), 'backwards, at a walk');
  assert.ok(Math.hypot(f.states.get(1).pos[0]-p[0], f.states.get(1).pos[1]-p[1]) > 50);
  f.stop();
});
test('Frozen it does nothing, calmed it fights nobody, in fear it runs and in a frenzy it strikes its friends', () => {
  let spell = '';
  const f = fight({foes:{1:{}, 2:Object.assign({pos:[1550,1450,0]}, stands)}, people:{100:{pos:[1550,1700,0]}},
    fight:{heldBy:id => id === 1 ? spell : '', heldFrom:() => 100}});
  f.advance(2500);
  assert.ok(strikes(f, 1, 100));
  const during = (what, ms) => {spell = what; const from = f.time(); f.advance(ms); return f.attacks.filter(m => m.id === 1 && m.at > from+100);};
  const p = f.states.get(1).pos;
  assert.equal(during('frozen', 3000).length, 0);
  assert.deepEqual(f.states.get(1).pos, p);
  assert.equal(during('calm', 3000).length, 0);
  assert.notEqual(f.runtime().getActorStatus(1).mode, 'combat');
  assert.equal(during('fear', 3000).length, 0);
  assert.equal(f.runtime().getActorStatus(1).mode, 'flee');
  f.states.get(1).pos = [1550,1500,0]; f.states.get(100).pos = [2850,2850,0];
  assert.ok(during('frenzy', 3000).every(m => m.target === 2));
  assert.ok(strikes(f, 1, 2));
  f.stop();
});

function bossFight(species, o = {}) {
  const thrown = [], raised = [];
  const f = fight({swing:{length:1000, hit:500}, policy:Object.assign({1:{species, boss:true}}, o.policy), people:o.people || {100:{pos:[1550,1640,0]}},
    foes:Object.assign({1:Object.assign({difficultyTier:4, moves:ALL}, o.foe)}, o.others),
    fight:{random:() => 0.5, throwDown(id, by) {thrown.push({id, by, at:f.time()}); return true;}, raise(id) {raised.push(id); f.states.get(id).isDead = false; return true;}}});
  return {f, thrown, raised};
}
test('A draugr lord slams, and everybody close goes down as the blow lands', () => {
  const {f, thrown} = bossFight('draugr', {people:{100:{pos:[1550,1640,0]}, 101:{pos:[1700,1550,0]}, 102:{pos:[1550,2200,0]}}});
  f.advance(9000);
  assert.deepEqual([...new Set(thrown.map(t => t.id))].sort(), [100,101], 'not who stands off');
  const slam = f.attacks.find(m => m.blow === 'power');
  assert.ok(thrown[0].at >= slam.at+500 && thrown[0].at <= slam.at+800, 'when it lands, not before');
  assert.equal(thrown[0].by, 1);
  f.advance(7000);
  assert.equal(f.attacks.filter(m => m.blow === 'power').length, 1, 'not again for a while');
  f.stop();
});
test('A stagger breaks the slam', () => {
  const {f, thrown} = bossFight('draugr');
  for (let i = 0; i < 100 && !f.attacks.some(m => m.blow === 'power'); i++) f.advance(100);
  f.states.get(1).swungAt = -5000;
  f.advance(1500);
  assert.deepEqual(thrown, []);
  f.stop();
});
test('At half its health it raises two of its dead, once', () => {
  const dead = {isDead:true}, others = {2:Object.assign({pos:[1250,1550,0]}, dead), 3:Object.assign({pos:[1850,1550,0]}, dead), 4:Object.assign({pos:[1550,1250,0]}, dead), 5:Object.assign({pos:[1350,1250,0]}, dead)};
  const {f, raised} = bossFight('draugr', {others, policy:{2:{species:'draugr'},3:{species:'skeleton'},4:{species:'draugr'},5:{species:'nord'}}});
  f.advance(2000);
  // They died in this fight, as the runtime saw.
  assert.deepEqual(raised, []);
  f.states.get(1).health = 0.5;
  f.advance(4000);
  assert.equal(raised.length, 2);
  assert.ok(!raised.includes(5), 'not a bandit');
  f.stop();
});
test('A bandit chief at half health calls friends of the whole room, and in the last quarter strikes without a pause', () => {
  const {f} = bossFight('nord', {others:{2:Object.assign({pos:[350,350,0],rot:[0,0,180]}, stands), 3:Object.assign({pos:[2850,1250,0],rot:[0,0,180]}, stands)}});
  f.advance(2000);
  assert.deepEqual(cameFor(f), []);
  f.states.get(1).health = 0.5;
  f.advance(1000);
  assert.deepEqual(cameFor(f), [2,3]);
  f.states.get(1).health = 0.2;
  f.advance(1500);
  const from = f.time();
  f.advance(4000);
  assert.deepEqual([...new Set(f.attacks.filter(m => m.id === 1 && m.at > from).map(m => m.blow))], ['power']);
  f.stop();
});
test('A chief leaves the shield in front of it for the archer far off, and throws them', () => {
  const {f, thrown} = bossFight('nord', {foe:{moves:{power:true}}, people:{100:{pos:[1550,1640,0]}, 101:{pos:[1550,2500,0]}}});
  f.advance(20000);
  assert.ok(strikes(f, 1, 101), 'it goes for them');
  assert.deepEqual([...new Set(thrown.map(t => t.id))], [101]);
  f.stop();
});
test('With a shield it stands behind it for a while and bashes out of it', () => {
  const {f} = bossFight('nord');
  f.advance(12000);
  const up = f.guards.find(g => g.up), next = f.attacks.find(m => up && m.at > up.at);
  assert.ok(up && next.blow === 'bash' && next.at-up.at >= 2500, JSON.stringify([up,next]));
  f.stop();
});
test('A dragon priest throws everybody back from it, seen coming', () => {
  const {f, thrown} = bossFight('dragonpriest', {foe:{moves:{}}, people:{100:{pos:[1550,1640,0]}, 101:{pos:[1800,1550,0]}}});
  f.advance(8000);
  assert.deepEqual([...new Set(thrown.map(t => t.id))].sort(), [100,101]);
  const before = f.attacks.filter(m => m.at < thrown[0].at).at(-1);
  assert.ok(!before || thrown[0].at-before.at >= 1000, 'it stands still before it');
  f.stop();
});
test('A boss of tier 3 has none of them', () => {
  const {f, thrown} = bossFight('draugr', {foe:{difficultyTier:3}});
  f.states.get(1).health = 0.4;
  f.advance(15000);
  assert.deepEqual(thrown, []);
  f.stop();
});

test('A fight ends when the target leaves the cell, or stands where no route leads', () => {
  for (const [npc,leave] of [[{aggression:2},t => { t.cellOrWorld = 61; }],
    [{combatTarget:100},(t,n) => { n.combatTarget = 0; t.pos = [5000,5000,0]; }]]) {
    const f = fixture({count:1,humans:[100],npc:{1:npc},human:{100:{pos:[500,500,0]}}});
    f.advance(3000);
    assert.ok(f.moves.some(m => m.id === 1), 'the fight started');
    leave(f.states.get(100),f.states.get(1));
    f.advance(3000);
    const attacks = f.attackAttempts.length;
    f.advance(10000);
    assert.equal(f.attackAttempts.length, attacks, 'and nothing is swung at after it');
    f.stop();
  }
});

/*
  SIGHT AND HEARING (#10552).
  A hall 3000 long, its floor in strips of 200, with or without a wall across.
*/
function hall(wallAt) {
  const v = [], t = [];
  for (let x = 0; x <= 3000; x += 200) v.push([x,0,0],[x,400,0]);
  for (let i = 0; i < 15; i++) if (i !== wallAt) t.push([i*2,i*2+2,i*2+1],[i*2+2,i*2+3,i*2+1]);
  return new Map([[60, geometry(v,t)]]);
}
const FOE = {aggression:1, factions:[{id:7,rank:0}]}, THEM = {isHuman:true, isConnected:true, factions:[{id:8,rank:0}]};
function seeingHall(o) {
  return fixture(Object.assign({ids:[1], humans:[100], meshes:hall(o.wall), reactions:[{source:7,target:8,reaction:1}],
    npc:{1:Object.assign({pos:[1000,200,0], rot:[0,0,o.faces === undefined ? 90 : o.faces]}, FOE)},
    human:{100:Object.assign({pos:[o.at,200,0]}, THEM)},
    population:() => Object.assign({home:[1000,200,0], cell:60, leash:2500, swims:false}, o.round ? {round:o.round} : {}),
    stealth:() => ({crouched:!!o.crouched, ease:o.ease || 1, quiet:!!o.lightStep})}, o.more || {}));
}
// It is held facing one way until it runs: a guard turns as it wanders.
const HELD = {1:Object.assign({pos:[1000,200,0], rot:[0,0,90], walkSpeed:0}, FOE)};
const goesForThem = o => { const f = seeingHall(Object.assign({more:{npc:HELD}}, o)); f.advance(3000); f.stop(); return f.attackAttempts.length > 0 || f.moves.some(m => m.speed > 100); };
test('An enemy fights somebody upright in front of it', () => assert.equal(goesForThem({at:1900}), true));
test('and not somebody standing behind its back', () => assert.equal(goesForThem({at:300}), false));
test('It hears somebody close behind it', () => assert.equal(goesForThem({at:920}), true));
test('With Light Step nobody crouched is heard, only seen (#9823)', () => {
  assert.equal(goesForThem({at:920, crouched:true}), true);
  assert.equal(goesForThem({at:920, crouched:true, lightStep:true}), false);
  assert.equal(goesForThem({at:1400, crouched:true, lightStep:true}), true);
});
test('Crouched, somebody is seen from near and not from afar', () => {
  assert.equal(goesForThem({at:1900, crouched:true}), false);
  assert.equal(goesForThem({at:1400, crouched:true}), true);
});
test('Points in Sneak bring that nearer still', () => assert.equal(goesForThem({at:1400, crouched:true, ease:0.75}), false));
test('A wall hides somebody it would have seen', () => assert.equal(goesForThem({at:1900, wall:7}), false));
test('It hears somebody run behind it and not somebody walk', () => {
  for (const [pace, heard] of [[300,true],[90,false]]) {
    const f = seeingHall({at:100, more:{npc:HELD}});
    for (let i = 0; i < 40 && f.states.get(100).pos[0] < 500; i++) { f.advance(250); f.states.get(100).pos[0] += pace/4; }
    assert.equal(f.moves.some(m => m.id === 1 && m.speed > 100), heard, 'at ' + pace);
    f.stop();
  }
});

/*
  WHAT ENEMIES DO IN A FIGHT (#10552, #10553; Patrick's picks of 27 Dec 2026).
  arena() is an open floor of squares 100 across with walls (squares left
  out) and doors; foes are of one species unless a test says otherwise.
*/
const OPEN = 30;
function arena(o = {}) {
  const n = o.wide || OPEN, m = o.deep || n, v = [], t = [], doors = [], at = (x, y) => y*(n+1)+x;
  for (let y = 0; y <= m; y++) for (let x = 0; x <= n; x++) v.push([x*100, y*100, 0]);
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
    if (o.wall && o.wall(x, y)) continue;
    const door = o.door && o.door(x, y);
    for (const corners of [[at(x,y),at(x+1,y),at(x,y+1)], [at(x+1,y),at(x+1,y+1),at(x,y+1)]]) {
      if (door) doors.push([t.length, door]);
      t.push(corners);
    }
  }
  return new Map([[60, geometry(v, t, [], true, doors)]]);
}
const BANDIT = {aggression:1, confidence:2, factions:[{id:7,rank:0}], shotRange:0};
function fight(o = {}) {
  const npc = {}, foes = o.foes || {1:{}};
  for (const id of Object.keys(foes)) npc[id] = Object.assign({pos:[1550,1550,0]}, BANDIT, foes[id]);
  const people = o.people || {100:{pos:[1550,1950,0]}}, human = {};
  for (const id of Object.keys(people)) human[id] = Object.assign({}, THEM, people[id]);
  return fixture(Object.assign({ids:Object.keys(foes).map(Number), humans:Object.keys(people).map(Number), meshes:o.meshes || arena(o),
    reactions:[{source:7,target:8,reaction:1}], npc, human, doors:o.doors,
    population:id => Object.assign({home:npc[id].pos.slice(), cell:60, leash:3000, swims:false, kind:'enemy', species:'nord', boss:false}, (o.policy || {})[id]),
    stealth:id => Object.assign({crouched:false, ease:1, light:1}, (o.stealth || {})[id]),
    swing:o.swing, fight:Object.assign({random:() => 0.5}, o.fight)}, o.more || {}));
}
const strikes = (f, id, target, from = 0) => f.attacks.some(m => m.id === id && (!target || m.target === target) && m.at >= from);
const stands = {walkSpeed:0, runSpeed:0};

test('An enemy does not see somebody through a shut door, and does through an open one or one to another room', () => {
  const door = {wall:(x,y) => y === 17 && x !== 15, door:(x,y) => y === 17 && x === 15 && 777};
  for (const [what, state, sees] of [['shut',{},false], ['open',{open:true},true], ['to another room',{load:true},true]]) {
    const f = fight(Object.assign({foes:{1:stands}, doors:new Map([[777,state]])}, door));
    f.advance(5000);
    assert.equal(f.runtime().getActorStatus(1).target === 100, sees, what);
    f.stop();
  }
});
test('In the dark somebody is seen from nearer', () => {
  for (const [light, sees] of [[1,true],[0.5,false]]) {
    const f = fight({foes:{1:stands}, people:{100:{pos:[1550,2400,0]}}, stealth:{100:{light}}});
    f.advance(5000);
    assert.equal(f.runtime().getActorStatus(1).target === 100, sees, 'light ' + light);
    f.stop();
  }
});
test('A blinded enemy sees less far and hears as well as ever, and is asked about once a step', () => {
  for (const [sight, y, sees] of [[1,2400,true],[0.8,2400,true],[0.5,2400,false],[0,2400,false],[0,1640,true]]) {
    const asked = [];
    const f = fight({foes:{1:stands}, people:{100:{pos:[1550,y,0]}, 101:{pos:[1600,2700,0]}}, fight:{sight:id => { asked.push(id+' '+f.time()); return sight; }}});
    f.advance(5000);
    assert.equal(f.runtime().getActorStatus(1).target === 100, sees, sight + ' at ' + y);
    assert.equal(new Set(asked).size, asked.length);
    f.stop();
  }
});
test('Nobody notices somebody unseen, and an enemy loses them at once and looks where they were', () => {
  let hidden = false;
  const f = fight({fight:{unseen:id => hidden && id === 100}});
  f.advance(3000);
  assert.ok(strikes(f, 1, 100), 'it fights them first');
  hidden = true;
  f.states.get(100).pos = [2850,2850,0];
  const from = f.time();
  f.advance(3000);
  assert.ok(!f.attacks.some(m => m.at > from+200), 'no blow at nobody');
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  f.stop();
});

const corner = {wall:(x,y) => y === 20 && x > 2};
test('An enemy that loses somebody comes to where it last saw them, looks about for 20 seconds and goes back', () => {
  const f = fight(Object.assign({}, corner, {people:{100:{pos:[350,1950,0]}}, foes:{1:{pos:[1550,1550,0], rot:[0,0,-90]}}}));
  f.states.get(1).combatTarget = 100;
  f.advance(1500);
  f.states.get(1).combatTarget = 0;
  // Round the end of the wall and away behind it.
  for (const p of [[150,2050,0],[350,2250,0],[850,2550,0],[1550,2850,0],[2850,2850,0]]) {f.states.get(100).pos = p; f.advance(800);}
  f.advance(6000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat', 'it has not given up yet');
  const last = f.states.get(1).pos.slice();
  assert.ok(Math.hypot(last[0]-350, last[1]-2150) < 500, 'it is where it saw them last: ' + last);
  f.advance(4000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  assert.equal(f.sheathes.length, 0, 'weapon in hand');
  f.advance(15000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  assert.ok(Math.hypot(f.states.get(1).pos[0]-last[0], f.states.get(1).pos[1]-last[1]) < 500, 'about there');
  f.advance(8000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'ambient');
  assert.equal(f.sheathes.length, 1);
  assert.equal(f.attacks.length, 0);
  f.stop();
});
test('Found again while it looks, they fight on', () => {
  const f = fight({});
  f.advance(2000);
  f.states.get(100).pos = [2950,2950,0];
  f.states.get(1).walkSpeed = f.states.get(1).runSpeed = 1;
  f.advance(12000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'search');
  Object.assign(f.states.get(1), {walkSpeed:80.1, runSpeed:370, rot:[0,0,0]});
  const p = f.states.get(1).pos;
  f.states.get(100).pos = [p[0],p[1]+60,0];
  const from = f.time();
  f.advance(3000);
  assert.ok(strikes(f, 1, 100, from));
  f.stop();
});

const CAMP = {1:{pos:[1550,1550,0],rot:[0,0,180]}, 2:{pos:[1250,1550,0],rot:[0,0,180]}, 3:{pos:[1850,1550,0],rot:[0,0,180]},
  4:{pos:[1550,1250,0],rot:[0,0,180]}, 5:{pos:[1150,1250,0],rot:[0,0,180]}, 6:{pos:[1950,1250,0],rot:[0,0,180]}};
const still = foes => Object.fromEntries(Object.entries(foes).map(([k,v]) => [k, Object.assign({}, v, stands)]));
const cameFor = f => f.ids.filter(id => id !== 1 && ['combat'].includes(f.runtime().getActorStatus(id).mode));
test('A blow brings three friends of its kind and no more, and none that call in turn', () => {
  const f = fight({foes:still(CAMP), people:{100:{pos:[1550,2500,0]}}, policy:{2:{species:'wolf'}}});
  f.advance(1000);
  assert.deepEqual(cameFor(f), [], 'nobody sees somebody behind them');
  f.states.get(1).combatTarget = 100;
  f.advance(500);
  assert.equal(cameFor(f).length, 3);
  assert.ok(!cameFor(f).includes(2), 'the wolf stays');
  f.stop();
});
test('A quiet kill brings nobody', () => {
  const f = fight({foes:still(CAMP), people:{100:{pos:[1550,2500,0]}}});
  f.advance(1000);
  Object.assign(f.states.get(1), {combatTarget:100, isDead:true});
  f.advance(1000);
  assert.deepEqual(cameFor(f), []);
  f.stop();
});
test('Friends do not come through a shut door, nor from too far away', () => {
  for (const [what, o, comes] of [['shut',{doors:new Map([[777,{}]])},0], ['open',{doors:new Map([[777,{open:true}]])},1]]) {
    const f = fight(Object.assign({wall:(x,y) => y === 14 && x !== 15, door:(x,y) => y === 14 && x === 15 && 777,
      foes:still({1:CAMP[1], 4:CAMP[4]}), people:{100:{pos:[1550,2500,0]}}}, o));
    f.advance(1000);
    f.states.get(1).combatTarget = 100;
    f.advance(500);
    assert.equal(cameFor(f).length, comes, what);
    f.stop();
  }
  const f = fight({foes:still({1:CAMP[1], 4:{pos:[1550,350,0],rot:[0,0,180]}}), people:{100:{pos:[1550,2500,0]}}});
  f.advance(1000);
  f.states.get(1).combatTarget = 100;
  f.advance(500);
  assert.deepEqual(cameFor(f), []);
  f.stop();
});

const room = {wall:(x,y) => y === 10 && x !== 1};
test('A bandit left alone and bleeding runs out of sight and is gone', () => {
  const gone = [];
  const f = fight(Object.assign({}, room, {foes:{1:{pos:[1550,1550,0]}}, people:{100:{pos:[1550,1700,0]}}, fight:{gone:id => {gone.push(id); f.states.get(id).isDisabled = true;}}}));
  f.advance(2500);
  assert.ok(strikes(f, 1));
  f.states.get(1).health = 0.45;
  const from = f.time()+200;
  f.advance(20000);
  assert.ok(!strikes(f, 1, 100, from), 'it strikes nobody as it runs');
  assert.deepEqual(gone, [1]);
  assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
  f.stop();
});
test('With friends about it fights on until it is nearly dead', () => {
  for (const [health, runs] of [[0.45,false],[0.15,true]]) {
    const f = fight(Object.assign({}, room, {foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1750,1550,0]}}, people:{100:{pos:[1550,1700,0]}}, fight:{gone(id) {f.states.get(id).isDisabled = true;}}}));
    f.advance(1000);
    f.states.get(1).health = health;
    f.advance(1000);
    assert.equal(f.runtime().getActorStatus(1).mode === 'flee', runs, 'health ' + health);
    f.stop();
  }
});
test('The undead, a boss, the rallied and somebody with nowhere to run fight to the end', () => {
  for (const [what, o] of [['undead',{policy:{1:{species:'draugr'}}}], ['boss',{policy:{1:{boss:true}}}], ['second boss',{fight:{bossToo:() => true}}], ['rallied',{}],
    ['cornered',{wide:5, deep:5, wall:undefined, foes:{1:{pos:[250,250,0]}}, people:{100:{pos:[250,350,0]}}}]]) {
    const f = fight(Object.assign({}, room, {foes:{1:{pos:[1550,1550,0]}}, people:{100:{pos:[1550,1700,0]}}}, o,
      {fight:Object.assign({gone() {assert.fail('gone');}}, o.fight)}));
    f.advance(1000);
    f.states.get(1).health = 0.05;
    f.states.get(1).isRallied = what === 'rallied';
    f.advance(1500);
    const from = f.time();
    f.advance(3000);
    assert.ok(strikes(f, 1, 100, from), what);
    f.stop();
  }
});

// #10536: a creature an enemy's spell summoned: 2, and its caster is 1.
const called = {2:{species:'', kind:'', summon:{caster:1}, follow:1}};
test('An enemy\'s creature fights whoever its caster fights, and goes with it otherwise', () => {
  const f = fight({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1500,0], factions:[{id:9,rank:0}], aggression:0}}, people:{100:{pos:[1550,1950,0]}}, policy:called});
  f.advance(4000);
  assert.ok(strikes(f, 2, 100), 'it strikes the person its caster fights');
  assert.ok(!f.attacks.some(m => m.target === 1 || m.target === 2));
  f.states.get(100).pos = [2850,2850,0]; f.states.get(100).isDisabled = true;
  f.advance(1000);
  const from = f.time();
  f.states.get(1).pos = [450,450,0];
  f.advance(20000);
  assert.ok(!strikes(f, 2, 0, from));
  assert.ok(near(f, 1, 2) <= 400, 'it follows its caster: ' + near(f, 1, 2));
  assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
  f.stop();
});
test('Neither it, its caster nor their own kind turns on another after a stray blow, whatever their factions', () => {
  const f = fight({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1550,0], factions:[{id:8,rank:0}], aggression:3}, 3:{pos:[1550,1650,0]}}, people:{100:{pos:[2900,2900,0]}}, policy:called});
  f.advance(1000);
  f.states.get(1).combatTarget = 2; f.states.get(2).combatTarget = 3; f.states.get(3).combatTarget = 2;
  f.advance(5000);
  assert.deepEqual(f.attacks, []);
  f.stop();
});
test('It answers whoever strikes it, and a Bulwark holds it', () => {
  const f = fight({foes:{1:Object.assign({pos:[450,450,0]}, stands), 2:{pos:[450,650,0], aggression:0}}, people:{100:{pos:[450,1000,0], factions:[]}, 101:{pos:[850,650,0], factions:[]}}, policy:called});
  f.advance(1000);
  assert.deepEqual(f.attacks, []);
  f.states.get(2).combatTarget = 100;
  f.advance(3000);
  assert.ok(strikes(f, 2, 100));
  const from = f.time();
  assert.equal(f.runtime().hold(2, 101), true);
  f.advance(5000);
  assert.ok(strikes(f, 2, 101, from));
  f.stop();
});
test('It fights nobody once its caster has fallen', () => {
  const f = fight({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1500,0]}}, policy:called});
  f.advance(3000);
  f.states.get(1).isDead = true;
  f.advance(1000);
  const from = f.time();
  f.advance(4000);
  assert.ok(!strikes(f, 2, 0, from));
  f.stop();
});

// #10588: 1 is under the command of the person 100 while `on`.
function commanded(o = {}) {
  const spell = {on:true, by:100};
  const f = fight(Object.assign({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1550,2350,0]}}, people:{100:{pos:[1550,1850,0]}}}, o,
    {fight:Object.assign({heldBy:id => id === 1 && spell.on ? 'command' : '', heldFrom:() => spell.by,
      party:(p, q) => p !== q && p !== 102 && q !== 102}, o.fight)}));
  return {f, spell, struck:(id, by) => Object.assign(f.states.get(id), {combatTarget:by, struckAt:f.time()})};
}
const clean = f => assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
test('An enemy under command fights its own kind for whoever commands it, and is their enemy again after', () => {
  const {f, spell, struck} = commanded();
  f.advance(6000);
  assert.ok(strikes(f, 1, 2), 'it strikes the one that comes for them');
  assert.ok(!strikes(f, 1, 100));
  assert.ok(strikes(f, 2), 'and that one fights on');
  // The engine still remembers the blows between the two.
  struck(1, 2); struck(2, 1);
  f.advance(500);
  spell.on = false;
  f.advance(300);
  const from = f.time();
  f.advance(6000);
  assert.ok(!strikes(f, 1, 2, from) && !strikes(f, 2, 1, from), 'the two are friends again');
  assert.ok(strikes(f, 1, 100, from), 'and it goes for the person');
  clean(f); f.stop();
});
test('It turns on nobody in their party, whatever blow it took, and answers anybody else', () => {
  const {f, struck} = commanded({foes:{1:{pos:[1550,1550,0]}}, people:{100:{pos:[1550,1850,0]}, 101:{pos:[1550,1700,0]}, 102:{pos:[1700,1550,0], factions:[]}}});
  for (const id of [100, 101]) { struck(1, id); f.advance(3000); }
  assert.deepEqual(f.attacks, []);
  assert.equal(f.runtime().hold(1, 101), false, 'and no Bulwark holds it');
  assert.equal(f.runtime().hostileTo(1, 101), false);
  struck(1, 102);
  f.advance(3000);
  assert.ok(strikes(f, 1, 102));
  clean(f); f.stop();
});
test('It drops the fight it was in, and their own creature and their party\'s leave it alone', () => {
  const mine = caster => ({species:'', kind:'', summon:{caster}, follow:caster});
  const {f, spell} = commanded({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1550,0], factions:[]}, 3:{pos:[1450,1550,0], factions:[]}},
    people:{100:{pos:[1550,1700,0]}, 101:{pos:[1700,1700,0]}}, policy:{2:mine(100), 3:mine(101)}});
  spell.on = false;
  f.advance(3000);
  assert.ok(strikes(f, 1) && strikes(f, 2, 1) && strikes(f, 3, 1), 'they fight before it');
  spell.on = true;
  f.advance(300);
  const from = f.time();
  f.advance(4000);
  assert.deepEqual(f.attacks.filter(m => m.at > from), []);
  clean(f); f.stop();
});
test('A commanded mage\'s creature is on the same side', () => {
  const {f} = commanded({foes:{1:{pos:[1550,1550,0]}, 2:{pos:[1650,1550,0]}, 3:{pos:[1550,2350,0]}}, policy:{2:{species:'', kind:'', summon:{caster:1}, follow:1}}});
  f.advance(6000);
  assert.ok(strikes(f, 2, 3) && !strikes(f, 2, 100) && !strikes(f, 2, 1) && !strikes(f, 1, 2));
  clean(f); f.stop();
});
test('It follows on foot past its home circle, never out of its cell, and walks home after', () => {
  const {f, spell} = commanded({foes:{1:{pos:[250,250,0]}}, policy:{1:{leash:500}}, people:{100:{pos:[250,2650,0]}}});
  let last = f.states.get(1).pos.slice(), leap = 0;
  const go = ms => { for (let t = 0; t < ms; t += 250) { f.advance(250); const p = f.states.get(1).pos; leap = Math.max(leap, Math.hypot(p[0]-last[0], p[1]-last[1])); last = p.slice(); } };
  go(30000);
  assert.ok(near(f, 1, 100) <= 200, 'beside them: ' + near(f, 1, 100));
  assert.ok(leap < 200, 'on foot: ' + leap);
  f.states.get(100).cellOrWorld = 61;
  go(3000);
  assert.equal(f.states.get(1).cellOrWorld, 60);
  assert.equal(f.runtime().getActorStatus(1).mode, 'follow');
  spell.on = false;
  go(90000);
  const p = f.states.get(1).pos;
  assert.ok(Math.hypot(p[0]-250, p[1]-250) <= 500, 'home: ' + p);
  assert.ok(leap < 200);
  clean(f); f.stop();
});
test('A coward fights for them too', () => {
  const {f} = commanded({foes:{1:{pos:[1550,1550,0], confidence:0}, 2:{pos:[1550,2350,0]}}});
  f.advance(6000);
  assert.ok(strikes(f, 1, 2));
  clean(f); f.stop();
});

// A rock: four squares with no floor, somebody on top of it.
const rock = {wall:(x,y) => x >= 14 && x <= 16 && y >= 18 && y <= 20 || y === 12 && x > 11};
// #8546: the search for a way spread to every side and stopped at 128 pieces
// of floor, so an enemy gave up on somebody who had walked a room away.
test('Somebody who walks a room away is still chased, however much floor lies between', () => {
  const f = fight({foes:{1:{pos:[250,250,0], combatTarget:100}}, people:{100:{pos:[450,250,0]}}, swing:{length:1000, hit:500}});
  f.advance(1200);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  f.states.get(100).pos = [2050,1850,0];
  const seen = new Set();
  for (let i = 0; i < 40; i++) { f.advance(500); seen.add(f.runtime().getActorStatus(1).mode); }
  assert.deepEqual([...seen], ['combat'], 'it never leaves the fight');
  assert.ok(Math.hypot(f.states.get(1).pos[0]-2050, f.states.get(1).pos[1]-1850) < 200, 'and gets there');
  f.stop();
});
test('An enemy that cannot reach somebody faces them for three seconds, then gets out of their sight', () => {
  const f = fight(Object.assign({}, rock, {people:{100:{pos:[1550,1950,200]}}}));
  f.advance(2500);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  assert.ok(!f.sheathes.length);
  f.advance(20000);
  assert.equal(f.runtime().getActorStatus(1).mode, 'cover');
  const p = f.states.get(1).pos;
  assert.ok(p[1] < 1200, 'behind the wall: ' + p);
  assert.equal(f.attacks.length, 0);
  // It stays there, and is back once they are down.
  f.advance(20000);
  assert.deepEqual(f.states.get(1).pos, p);
  f.states.get(100).pos = [1350,1950,0];
  f.advance(15000);
  assert.ok(strikes(f, 1, 100), 'back in the fight');
  assert.deepEqual(f.logs.filter(l => /unavailable|failed|Error/i.test(l)), []);
  f.stop();
});
test('With its blade out it takes its bow again for somebody up there', () => {
  const f = fight(Object.assign({}, rock, {people:{100:{pos:[1550,1950,200]}}, foes:{1:{pos:[1550,1350,0], shotRange:0, spareShotRange:2000}}}));
  f.advance(12000);
  assert.deepEqual(f.swaps.map(m => m.to), ['bow']);
  assert.ok(f.shots.length > 1);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  f.stop();
});
test('A member of a world event that starts with a shot says so too, once', () => {
  const seen = [];
  const f = fight({foes:{1:{pos:[1550,1350,0], shotRange:2000}}, policy:{1:{side:'event:a'}}, people:{100:{pos:[1550,1950,0]}},
    more:{fightBegan:(id,person) => seen.push([id,person])}});
  f.advance(8000);
  assert.ok(f.shots.length > 1);
  assert.deepEqual(seen, [[1,100]]);
  f.stop();
});
test('A friend on whose side somebody has risen does not come against them (#10494)', () => {
  for (const [risen, comes] of [[null,true],[{eventOf:() => ({id:7})},false]]) {
    const f = fight({foes:{1:{rot:[0,0,0]}, 2:{pos:[1550,950,0], rot:[0,0,180]}}, policy:{2:{side:'event:7'}}, more:{risen}});
    Object.assign(f.states.get(1), {combatTarget:100, struckAt:f.time()});
    f.advance(2500);
    assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
    assert.equal(f.runtime().getActorStatus(2).mode === 'combat', comes);
    assert.ok(!f.sheathes.some(m => m.id === 2 || m === 2), 'nor turns to them for a moment');
    f.stop();
  }
});
test('An archer shoots back at them instead', () => {
  const f = fight(Object.assign({}, rock, {people:{100:{pos:[1550,1950,200]}}, foes:{1:{pos:[1550,1350,0], shotRange:2000}}}));
  f.advance(12000);
  assert.ok(f.shots.length > 2);
  assert.equal(f.runtime().getActorStatus(1).mode, 'combat');
  f.stop();
});

const ALL = {power:true, bash:true, shield:true};
const melee = (tier, o = {}) => fight(Object.assign({swing:{length:1000, hit:500}, foes:{1:Object.assign({difficultyTier:tier, moves:ALL}, o.foe)},
  people:{100:Object.assign({pos:[1550,1640,0]}, o.person)}}, o));
const blows = f => new Set(f.attacks.map(m => m.blow));
function dice(...rolls) { let i = 0; return () => rolls[i++ % rolls.length]; }
test('In the open world and tier 1 an enemy swings, and now and then its shield goes up', () => {
  for (const tier of [0,1]) {
    const f = melee(tier, {fight:{random:dice(0.05,0.5,0.99,0.9)}, person:{isBlocking:true}});
    f.advance(20000);
    assert.deepEqual([...blows(f)], ['swing']);
    assert.ok(f.guards.some(g => g.up), 'tier ' + tier);
    f.stop();
  }
});
test('From tier 2 there are power attacks, from tier 4 a raised shield is bashed', () => {
  for (const [tier, seen] of [[2,['power','swing']],[3,['power','swing']],[4,['bash']]]) {
    const f = melee(tier, {fight:{random:dice(0.99,0.5)}, person:{isBlocking:true}});
    f.advance(15000);
    assert.deepEqual([...blows(f)].sort(), seen, 'tier ' + tier);
    f.stop();
  }
  const f = melee(4, {fight:{random:dice(0.99,0.5)}});
  f.advance(15000);
  assert.deepEqual([...blows(f)].sort(), ['power','swing']);
  f.stop();
});
test('Nobody makes a blow their race or their hands have not got', () => {
  const f = melee(4, {foe:{moves:{}}, fight:{random:dice(0.01,0.99,0.5)}, person:{isBlocking:true}});
  f.advance(10000);
  assert.deepEqual([...blows(f)], ['swing']);
  assert.equal(f.guards.length, 0);
  f.stop();
});
test('A raised shield comes down again, in a fight and at its end', () => {
  const f = melee(1, {fight:{random:dice(0.05)}});
  for (let i = 0; i < 300 && !f.states.get(1).isBlocking; i++) f.advance(100);
  assert.ok(f.states.get(1).isBlocking);
  const n = f.attacks.length;
  f.advance(4000);
  assert.ok(f.attacks.length > n, 'it strikes again');
  f.stop();
});

test('An enemy a Bulwark struck stays on them for six seconds, whoever else hits it', () => {
  const f = fight({foes:{1:{}}, people:{100:{pos:[1550,1640,0]}, 101:{pos:[1640,1550,0]}}});
  f.advance(1000);
  f.states.get(1).combatTarget = 101;
  f.advance(500);
  assert.equal(f.runtime().getActorStatus(1).target, 101);
  assert.equal(f.runtime().hold(1, 100), true);
  const from = f.time();
  f.advance(5500);
  assert.ok(f.attacks.filter(m => m.at > from+100).every(m => m.target === 100));
  assert.ok(strikes(f, 1, 100, from));
  f.advance(1500);
  assert.equal(f.runtime().getActorStatus(1).target, 101, 'then it goes for who hurt it');
  assert.equal(f.runtime().hold(1, 999), false, 'nobody there');
  f.stop();
});

test('A mage casts from where it has them clear, and backs off facing somebody who comes close', () => {
  const casts = [];
  const f = fight({people:{100:{pos:[1550,2300,0]}}, fight:{casting:{rangeOf:() => 900,
    act(id, target, info) {casts.push(Object.assign({at:f.time()}, info)); return info.clear && info.sinceCast > 2000 ? 1000 : 0;}}}});
  f.advance(8000);
  assert.ok(casts.some(c => c.clear && c.distance > 700), 'from afar');
  assert.ok(casts.some(c => c.sinceCast >= 1000 && c.sinceCast < Infinity));
  assert.equal(f.attacks.length, 0);
  const p = f.states.get(1).pos;
  f.states.get(100).pos = [p[0],p[1]+200,0];
  const from = f.time();
  f.advance(5000);
  const back = f.moves.filter(m => m.at > from+1000 && m.speed > 0);
  assert.ok(back.length > 0, 'it moves');
  assert.ok(back.every(m => m.speed <= 80.1 && Math.abs(m.direction) > 90 && Math.abs(m.direction) < 270), 'backwards, at a walk');
  assert.ok(Math.hypot(f.states.get(1).pos[0]-p[0], f.states.get(1).pos[1]-p[1]) > 50);
  f.stop();
});
test('Frozen it does nothing, calmed it fights nobody, in fear it runs and in a frenzy it strikes its friends', () => {
  let spell = '';
  const f = fight({foes:{1:{}, 2:Object.assign({pos:[1550,1450,0]}, stands)}, people:{100:{pos:[1550,1700,0]}},
    fight:{heldBy:id => id === 1 ? spell : '', heldFrom:() => 100}});
  f.advance(2500);
  assert.ok(strikes(f, 1, 100));
  const during = (what, ms) => {spell = what; const from = f.time(); f.advance(ms); return f.attacks.filter(m => m.id === 1 && m.at > from+100);};
  const p = f.states.get(1).pos;
  assert.equal(during('frozen', 3000).length, 0);
  assert.deepEqual(f.states.get(1).pos, p);
  assert.equal(during('calm', 3000).length, 0);
  assert.notEqual(f.runtime().getActorStatus(1).mode, 'combat');
  assert.equal(during('fear', 3000).length, 0);
  assert.equal(f.runtime().getActorStatus(1).mode, 'flee');
  f.states.get(1).pos = [1550,1500,0]; f.states.get(100).pos = [2850,2850,0];
  assert.ok(during('frenzy', 3000).every(m => m.target === 2));
  assert.ok(strikes(f, 1, 2));
  f.stop();
});

function bossFight(species, o = {}) {
  const thrown = [], raised = [];
  const f = fight({swing:{length:1000, hit:500}, policy:Object.assign({1:{species, boss:true}}, o.policy), people:o.people || {100:{pos:[1550,1640,0]}},
    foes:Object.assign({1:Object.assign({difficultyTier:4, moves:ALL}, o.foe)}, o.others),
    fight:{random:() => 0.5, throwDown(id, by) {thrown.push({id, by, at:f.time()}); return true;}, raise(id) {raised.push(id); f.states.get(id).isDead = false; return true;}}});
  return {f, thrown, raised};
}
test('A draugr lord slams, and everybody close goes down as the blow lands', () => {
  const {f, thrown} = bossFight('draugr', {people:{100:{pos:[1550,1640,0]}, 101:{pos:[1700,1550,0]}, 102:{pos:[1550,2200,0]}}});
  f.advance(9000);
  assert.deepEqual([...new Set(thrown.map(t => t.id))].sort(), [100,101], 'not who stands off');
  const slam = f.attacks.find(m => m.blow === 'power');
  assert.ok(thrown[0].at >= slam.at+500 && thrown[0].at <= slam.at+800, 'when it lands, not before');
  assert.equal(thrown[0].by, 1);
  f.advance(7000);
  assert.equal(f.attacks.filter(m => m.blow === 'power').length, 1, 'not again for a while');
  f.stop();
});
test('A stagger breaks the slam', () => {
  const {f, thrown} = bossFight('draugr');
  for (let i = 0; i < 100 && !f.attacks.some(m => m.blow === 'power'); i++) f.advance(100);
  f.states.get(1).swungAt = -5000;
  f.advance(1500);
  assert.deepEqual(thrown, []);
  f.stop();
});
test('At half its health it raises two of its dead, once', () => {
  const dead = {isDead:true}, others = {2:Object.assign({pos:[1250,1550,0]}, dead), 3:Object.assign({pos:[1850,1550,0]}, dead), 4:Object.assign({pos:[1550,1250,0]}, dead), 5:Object.assign({pos:[1350,1250,0]}, dead)};
  const {f, raised} = bossFight('draugr', {others, policy:{2:{species:'draugr'},3:{species:'skeleton'},4:{species:'draugr'},5:{species:'nord'}}});
  f.advance(2000);
  // They died in this fight, as the runtime saw.
  assert.deepEqual(raised, []);
  f.states.get(1).health = 0.5;
  f.advance(4000);
  assert.equal(raised.length, 2);
  assert.ok(!raised.includes(5), 'not a bandit');
  f.stop();
});
test('A bandit chief at half health calls friends of the whole room, and in the last quarter strikes without a pause', () => {
  const {f} = bossFight('nord', {others:{2:Object.assign({pos:[350,350,0],rot:[0,0,180]}, stands), 3:Object.assign({pos:[2850,1250,0],rot:[0,0,180]}, stands)}});
  f.advance(2000);
  assert.deepEqual(cameFor(f), []);
  f.states.get(1).health = 0.5;
  f.advance(1000);
  assert.deepEqual(cameFor(f), [2,3]);
  f.states.get(1).health = 0.2;
  f.advance(1500);
  const from = f.time();
  f.advance(4000);
  assert.deepEqual([...new Set(f.attacks.filter(m => m.id === 1 && m.at > from).map(m => m.blow))], ['power']);
  f.stop();
});
test('A chief leaves the shield in front of it for the archer far off, and throws them', () => {
  const {f, thrown} = bossFight('nord', {foe:{moves:{power:true}}, people:{100:{pos:[1550,1640,0]}, 101:{pos:[1550,2500,0]}}});
  f.advance(20000);
  assert.ok(strikes(f, 1, 101), 'it goes for them');
  assert.deepEqual([...new Set(thrown.map(t => t.id))], [101]);
  f.stop();
});
test('With a shield it stands behind it for a while and bashes out of it', () => {
  const {f} = bossFight('nord');
  f.advance(12000);
  const up = f.guards.find(g => g.up), next = f.attacks.find(m => up && m.at > up.at);
  assert.ok(up && next.blow === 'bash' && next.at-up.at >= 2500, JSON.stringify([up,next]));
  f.stop();
});
test('A dragon priest throws everybody back from it, seen coming', () => {
  const {f, thrown} = bossFight('dragonpriest', {foe:{moves:{}}, people:{100:{pos:[1550,1640,0]}, 101:{pos:[1800,1550,0]}}});
  f.advance(8000);
  assert.deepEqual([...new Set(thrown.map(t => t.id))].sort(), [100,101]);
  const before = f.attacks.filter(m => m.at < thrown[0].at).at(-1);
  assert.ok(!before || thrown[0].at-before.at >= 1000, 'it stands still before it');
  f.stop();
});
test('A boss of tier 3 has none of them', () => {
  const {f, thrown} = bossFight('draugr', {foe:{difficultyTier:3}});
  f.states.get(1).health = 0.4;
  f.advance(15000);
  assert.deepEqual(thrown, []);
  f.stop();
});

/*
  ROUNDS in the places made for stealth (Patrick, 6 Dec 2026: "Some enemies
  patrol rather than immediately attack").
*/
test('An enemy with a round walks from point to point of it, at a walk', () => {
  const round = [[1000,200,0],[2200,200,0],[400,200,0]];
  const f = seeingHall({at:2990, crouched:true, round});
  const seen = [];
  for (let i = 0; i < 480; i++) {
    f.advance(250);
    const p = f.states.get(1).pos, n = round.findIndex(q => Math.hypot(p[0]-q[0],p[1]-q[1]) < 5);
    if (n >= 0 && seen[seen.length-1] !== n) seen.push(n);
  }
  // The first point lies on the way from the second to the third.
  assert.deepEqual(seen.slice(0,6), [0,1,0,2,0,1]);
  assert.ok(f.moves.every(m => m.speed <= 80.1), 'never faster than a walk');
  f.stop();
});
test('With nobody near it stands on its round, and a point it cannot reach is passed over', () => {
  const far = seeingHall({at:2990, round:[[1000,200,0],[2200,200,0]], more:{human:{100:Object.assign({pos:[9000,200,0]}, THEM)}}});
  far.advance(20000);
  assert.ok(!far.moved.has(1));
  far.stop();
  const cut = seeingHall({at:200, crouched:true, wall:9, round:[[1000,200,0],[2600,200,0],[1500,200,0]]});
  let most = 0;
  for (let i = 0; i < 200; i++) { cut.advance(250); most = Math.max(most, cut.states.get(1).pos[0]); }
  assert.ok(most > 1490 && most < 1510, 'as far as ' + most);
  assert.deepEqual(cut.logs.filter(l => /unavailable|failed/i.test(l)), []);
  cut.stop();
});

console.log(JSON.stringify({passed,failed}));
process.exitCode = failed ? 1 : 0;
