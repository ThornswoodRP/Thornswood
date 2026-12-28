'use strict';
// Run the actual server tool module and its native property scripts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const standInEngine = require('../../tests/stand-in-engine');
const source = fs.readFileSync(path.join(__dirname, '../gamemode/staff-tools.ts'), 'utf8');
const parseNumber = require('../../tests/fixtures/character-number-source')(fs.readFileSync(path.join(__dirname, '../gamemode/small-helpers.ts'), 'utf8'));
const staffSource = parseNumber + '\n' + fs.readFileSync(path.join(__dirname, '../gamemode/staff.ts'), 'utf8');
const wordsSource = fs.readFileSync(path.join(__dirname, '../gamemode/chat-commands.ts'), 'utf8');
const catalogSource = fs.readFileSync(path.join(__dirname, '../gamemode/command-tools.ts'), 'utf8');
let checks = 0;
function test(name, run) { run(); checks++; console.log('PASS  ' + name); }
// Tests of the owner's script wait on the game's answers, so they run in turn
// after the others.
const waiting = [];
function later(name, run) { waiting.push([name, run]); }
function setup() {
  const rows = new Map([[10, {profileId: 123, pos: [0,0,0], angle: [0,0,0], worldOrCellDesc: '3c:Skyrim.esm', isDead: false,
    isGodMode: false,npc:{runtimeLifeIdentity:'actor-10-life-1'}}], [20, {profileId: 456}]]);
  const writes = [], said = [], records = [], properties = {}, natives = [], timers = [], teleports = [];
  let staff = true, tester = true, admin = true, cuffed = false, jailed = false, clearCount = 0, online = [10,20];
  const context = {console, Date, Math, Number, Object, Array, JSON, String, serverRunId:()=> 'test-run',
    log: (...args) => said.push(args.join(' ')), guard: (_, fn) => fn,
    setInterval: fn => { timers.push(fn); return timers.length; }, clearInterval: () => {},
    __thornswoodPassSeen: {passes: {123: {x: Date.now() + 60000}}},
    __thornswoodStaffState: {frozen: {}},
    __thornswoodIsStaff: () => staff,
    __thornswoodCommandRoles:{playtester:()=>tester,staff:()=>staff,admin:()=>admin},
    __thornswoodCuffs: {cuffedBy: () => cuffed},
    __thornswoodProperty: {lockedJailHere: () => jailed},
    __thornswoodNeeds: {clearIntoxication: () => { clearCount++; },settle:()=>{},godmodeChanged:()=>{},refreshEffects:()=>{}},
    __thornswoodNpcPopulation: {staffKillable: () => true},
    // The NPC runtime's judgment of a fight toward the person asking (#9618).
    // It keeps each question it was asked in asked.
    __thornswoodNpcRuntime: (() => {
      const asked = [];
      return {asked, hostileTo: (id, person) => { asked.push([id, person]); return rows.get(id).npc.hostileTo === person; }};
    })(),
    __thornswoodStuck: {teleported:(pid,actor)=>teleports.push([pid,actor])},
    __thornswoodStaff: {
      unproven: (cmd, pid) => !cmd || cmd.proven !== true ? 'unproven' :
        !(context.__thornswoodPassSeen.passes[pid]?.x > Date.now()) ? 'expired' : '',
      record: (...args) => records.push(args)
    },
    __thornswoodToProfile: (_, text) => said.push(text),
    mp: standInEngine({
      get: (id, name) => { if (id === 0 && name === 'onlinePlayers') return online;
        // A saved private value nobody wrote reads null, as in the engine.
        if (rows.has(id) && name.startsWith('private.') && !(name in rows.get(id))) return null;
        if (!rows.has(id) || !(name in rows.get(id))) throw Error('unreadable ' + name);
        return rows.get(id)[name]; },
      set: (id, name, value) => {
        writes.push({id, name, value});
        if(name==='locationalData') {
          const row=rows.get(id);row.worldOrCellDesc=value.cellOrWorldDesc;row.pos=value.pos;row.angle=value.rot;
        } else rows.get(id)[name] = value;
      },
      makeProperty: (name, spec) => { properties[name] = spec; },
      getIdFromDesc: () => 60,
      // As the engine's binding (ScampServer::GetNeighborsByPosition): the
      // first argument is the cell's desc, and anything else throws (#9000).
      getNeighborsByPosition: desc => {
        if (typeof desc !== 'string') throw new Error("Expected 'cellOrWorldDesc' to be string, but got '" + desc + "'");
        return Array.from(rows.keys()); },
      getNpcAIState: id => rows.get(id).npc,
      getActorRuntimeIdentity:id=>rows.get(id).npc.runtimeLifeIdentity
    })
  };
  vm.createContext(context); vm.runInContext(wordsSource,context); vm.runInContext(catalogSource,context); vm.runInContext(source, context); vm.runInContext(staffSource,context);
  context.__thornswoodStaff.record = (...args) => records.push(args);
  const tools = context.__thornswoodStaffTools;
  const run = (word, args = [], cmd = {proven:true}, pid = 123, actor = 10) =>
    context.__thornswoodCommandTools.command(cmd, word, [word].concat(args), pid, actor);
  return {context, tools, rows, writes, said, records, properties, natives, timers, teleports, run,
    staff: v => {staff = v;}, tester:v=>{tester=v;}, online:v=>{online=v;}, admin:v=>{admin=v;}, cuffs: v => {cuffed = v;}, jail: v => {jailed = v;}, cleared: () => clearCount};
}
test('only a proven, currently admitted playtest actor can use tools', () => {
  const w = setup();
  w.tester(false); w.run('/godmode', ['on']);
  w.tester(true); w.run('/godmode', ['on'], {proven:false});
  w.run('/godmode', ['on'], {proven:true}, 123, 20);
  w.context.__thornswoodPassSeen.passes[123].x = 1; w.run('/godmode', ['on']);
  assert.equal(w.writes.length, 0); assert.equal(w.records.length, 0);
});
test('a playtester can use self tools on either channel, but killall is admin only', () => {
  const w = setup(); w.staff(false); w.admin(false);
  w.run('/godmode',['on']); assert.equal(w.rows.get(10).isGodMode,true);
  w.run('/killall'); assert.equal(w.records.filter(r=>r[0]==='killall').length,0);
});
test('tool names and arguments cannot select arbitrary targets or native calls', () => {
  const w = setup(); assert.equal(w.run('/notatool'), false);
  w.run('/godmode', ['on', 'somebody']); w.run('/fly', ['whatever']);
  assert.equal(w.writes.length, 0);
});
test('god mode changes the native server protection before publishing the owner mode', () => {
  const w = setup(); w.run('/godmode', ['on']);
  assert.equal(w.rows.get(10).isGodMode, true);
  assert.equal(w.writes[0].name, 'isGodMode');
  assert.equal(w.rows.get(10).thornswoodStaffTools.godmode, true);
  assert.equal(w.rows.get(10).thornswoodStaffTools.fly, true);
  w.run('/godmode', ['off']); assert.equal(w.rows.get(10).isGodMode, false);
});
test('god mode speed is opt-in and ends when god mode, authority, or free movement ends', () => {
  const w = setup();
  w.run('/godmode', ['speed', 'on']);
  assert.equal(w.writes.length, 0);
  w.run('/godmode', ['on']);
  assert.equal(w.tools.speedBonus(10), 0);
  w.run('/godmode', ['speed', 'on']);
  assert.equal(w.tools.speedBonus(10), 50);
  w.cuffs(true);
  w.tools.tick();
  assert.equal(w.tools.speedBonus(10), 0);
  w.cuffs(false);
  w.tools.tick();
  assert.equal(w.tools.speedBonus(10), 0);
  w.run('/godmode', ['speed', 'on']);
  w.run('/godmode', ['speed', 'off']);
  assert.equal(w.tools.speedBonus(10), 0);
  w.run('/godmode', ['speed', 'on']);
  w.run('/godmode', ['off']);
  assert.equal(w.tools.speedBonus(10), 0);
  w.run('/godmode', ['on']);
  w.run('/godmode', ['speed', 'on']);
  w.tester(false);
  w.tools.tick();
  assert.equal(w.tools.speedBonus(10), 0);
});
test('god mode refuses a missing native binding and never revives the dead', () => {
  const w = setup(); delete w.rows.get(10).isGodMode;
  w.run('/godmode', ['on']); assert.equal(w.writes.length, 0);
  w.rows.get(10).isGodMode = false; w.rows.get(10).isDead = true;
  w.run('/godmode', ['on']); assert.equal(w.writes.length, 0);
});
test('flight and phasing respect freezes, cuffs and locked jails', () => {
  for (const kind of ['freeze','cuffs','jail']) {
    const w = setup();
    if (kind === 'freeze') w.context.__thornswoodStaffState.frozen[123] = {};
    if (kind === 'cuffs') w.cuffs(true);
    if (kind === 'jail') w.jail(true);
    w.run('/fly', ['on']); w.run('/phase'); assert.equal(w.writes.length, 0);
  }
});
test('phase is a fixed short server move in the same cell', () => {
  const w = setup(); w.run('/phase');
  const move = w.writes.find(x => x.name === 'locationalData');
  assert.equal(move.value.cellOrWorldDesc, '3c:Skyrim.esm');
  assert.deepEqual(Array.from(move.value.pos), [0,256,0]);
  assert.equal(w.records[0][0], 'phase');
  assert.deepEqual(w.teleports,[[123,10]]);
});

test('a silent native phase refusal cannot reset history or audit success',()=>{
  const w=setup(),set=w.context.mp.set;
  w.context.mp.set=(id,key,value)=>key==='locationalData'?undefined:set(id,key,value);
  w.run('/phase');
  assert.equal(w.records.length,0);assert.equal(w.teleports.length,0);
  assert.match(w.said.join(' '),/could not complete/);
});

test('unreadable movement or restraint state cannot enable collision-free movement', () => {
  const missing = setup(); delete missing.context.__thornswoodStaffState;
  missing.run('/fly',['on']);
  assert.equal(missing.writes.length,0);
  const unknown = setup(); delete unknown.rows.get(10).worldOrCellDesc;
  unknown.run('/fly',['on']);
  assert.equal(unknown.writes.length,0);
});
test('clear effects delegates to authoritative intoxication state once', () => {
  const w = setup(); w.run('/cleareffects'); assert.equal(w.cleared(), 1);
  assert.equal(w.records[0][0], 'cleareffects');
});
test('role loss and an expiring pass revoke protection and visibility', () => {
  for (const reason of ['role','pass','actor']) {
    const w = setup(); w.run('/godmode', ['on']); w.run('/invisible', ['on']);
    if (reason === 'role') w.tester(false);
    if (reason === 'pass') w.context.__thornswoodPassSeen.passes[123].x = 1;
    if (reason === 'actor') w.rows.get(10).profileId = 789;
    w.tools.tick();
    assert.equal(w.rows.get(10).isGodMode, false);
    assert.equal(w.rows.get(10).thornswoodStaffVisible.invisible, false);
  }
});
test('a new freeze revokes active flight', () => {
  const w = setup(); w.run('/fly', ['on']);
  w.context.__thornswoodStaffState.frozen[123] = {};
  w.tools.tick(); assert.equal(w.rows.get(10).thornswoodStaffTools.fly, false);
});
test('redraw failure after granting god mode revokes rather than orphaning privilege', () => {
  const w=setup();w.context.__thornswoodNeeds.godmodeChanged=()=>{throw Error('redraw unavailable');};
  w.run('/godmode',['on']);assert.equal(w.rows.get(10).isGodMode,false);
});
test('unreadable needs cannot prevent authority revocation', () => {
  const w=setup();w.run('/godmode',['on']);w.tester(false);
  w.context.__thornswoodNeeds.settle=()=>{throw Error('needs unavailable');};
  w.tools.tick();assert.equal(w.rows.get(10).isGodMode,false);
});
test('actor runtime reassignment and renewed passes have explicit mode lifecycles',()=>{
  const w=setup();w.run('/fly',['on']);
  w.context.__thornswoodPassSeen.passes[123].x+=60000;w.tools.tick();
  assert.equal(w.rows.get(10).thornswoodStaffTools.until,w.context.__thornswoodPassSeen.passes[123].x);
  w.rows.get(10).npc.runtimeLifeIdentity='actor-10-life-2';w.tools.tick();
  assert.equal(w.rows.get(10).thornswoodStaffTools.fly,false);
});
function npc(pos, extra = {}) {
  return {profileId: -1, pos, worldOrCellDesc:'3c:Skyrim.esm', isDead:false,
    npc: Object.assign({profileId:-1,isHuman:false,isConnected:false,isServerControlled:true,
      isEssential:false,isProtected:false,isUnique:false,isDead:false,isDisabled:false,
      aggression:2,pos,cellOrWorld:60,hostileTo:10},extra)};
}
test('killall excludes people, protected, unique, distant, peaceful and unreadable actors', () => {
  const w = setup();
  w.rows.set(30,npc([100,0,0]));
  w.rows.set(31,npc([100,0,0],{isEssential:true}));
  w.rows.set(32,npc([100,0,0],{isProtected:true}));
  w.rows.set(33,npc([100,0,0],{isUnique:true}));
  w.rows.set(34,npc([2000,0,0]));
  w.rows.set(35,npc([100,0,0],{hostileTo:0}));
  w.rows.set(36,npc([100,0,0],{profileId:99}));
  w.rows.set(37,npc([100,0,0],{isHuman:true}));
  w.rows.set(38,npc([100,0,0],{isServerControlled:false}));
  w.rows.set(39,npc([100,0,0],{isUnique:undefined}));
  w.run('/killall');
  assert.deepEqual(w.writes.filter(x => x.name === 'isDead').map(x => x.id), [30]);
  assert.equal(w.records[0][0], 'killall');
});
test('killall ends an Unaggressive NPC the runtime judges hostile to the staff member, and asks about that member (#9618)', () => {
  const w = setup();
  w.rows.set(30,npc([100,0,0],{aggression:0}));
  w.rows.set(31,npc([100,0,0],{aggression:3,hostileTo:20}));
  w.run('/killall');
  assert.deepEqual(w.writes.filter(x => x.name === 'isDead').map(x => x.id), [30]);
  const asked = w.context.__thornswoodNpcRuntime.asked;
  assert.ok(asked.length > 0 && asked.every(([, person]) => person === 10), JSON.stringify(asked));
});
test('killall ends nothing while the NPC runtime is not there to judge (#9618)', () => {
  const w = setup();
  w.rows.set(30,npc([100,0,0]));
  delete w.context.__thornswoodNpcRuntime;
  w.run('/killall');
  assert.equal(w.writes.filter(x => x.name === 'isDead').length, 0);
});
test('god mode on somebody down stands them up the way a stabilize does (#8995)', () => {
  const w = setup(), stood = [];
  let down = true;
  w.context.__thornswoodHurt = {read: () => ({down: down ? {at: 1} : null}),
    standUp: (actor, how) => { stood.push([actor, how]); down = false; return 'You are back on your feet, still hurt.'; }};
  w.run('/godmode', ['on']);
  assert.deepEqual(stood, [[10, 'god mode']]);
  assert.ok(w.said.includes('You are back on your feet, still hurt.'));
  w.run('/godmode', ['off']); w.run('/godmode', ['on']);
  assert.equal(stood.length, 1, 'somebody up is not stood up again');
});

test('a failed tool says which modes it ended (#9000)', () => {
  const w = setup();
  w.run('/godmode', ['on']);
  w.context.mp.getNeighborsByPosition = () => { throw new Error('nearby read failed'); };
  w.run('/killall');
  assert.equal(w.rows.get(10).isGodMode, false);
  assert.ok(w.said.some(t => /could not complete\..*\/godmode is off now\./.test(t)), w.said.join(' | '));
});
test('killall processes at most forty eligible targets in deterministic range order', () => {
  const w = setup(); for(let i=0;i<45;i++) w.rows.set(100+i,npc([i+1,0,0]));
  w.run('/killall'); assert.equal(w.writes.filter(x => x.name === 'isDead').length, 40);
});
// The owner's game as the flight script meets it: a collision switch that
// flips, a body with a place, and sp.checkDungeonGeometry over a world drawn
// here. fits(pos) answers the ground's height, or null where no body fits.
function ownerGame(w, fits) {
  const calls = [], asked = [], game = {pos:[0,0,0], place:60, outdoors:false, loading:false, busy:false, answer:null};
  const me = {getWorldSpace:()=>game.outdoors?{getFormID:()=>game.place}:null, getParentCell:()=>({getFormID:()=>game.place}),
    getPositionX:()=>game.pos[0], getPositionY:()=>game.pos[1], getPositionZ:()=>game.pos[2],
    setPosition:(x,y,z)=>Promise.resolve().then(()=>{calls.push('move');game.pos=[x,y,z];})};
  const sp = {storage: require('../../tests/fixtures/engine-storage')(),printConsole:msg=>calls.push(msg),Game:{getPlayer:()=>me},Ui:{isMenuOpen:n=>n==='Loading Menu'&&game.loading},
    Debug:{toggleCollisions:()=>calls.push('collision'),setGodMode:v=>calls.push('god:'+v)},
    checkDungeonGeometry:(cell,points)=>{
      if(game.busy) throw new Error('A dungeon geometry request is already queued');
      assert.equal(cell,game.place); assert.ok(points.length>=1&&points.length<=6);
      asked.push(points);
      if(game.answer) return game.answer(points);
      return Promise.resolve(points.map(p=>{const z=fits(p.pos,p.height);
        return z===null?{status:'blocked',reason:'blocked_body_space'}:{status:'valid',reason:'checked',groundZ:z};}));
    }};
  const ctx = {value:undefined,state:{},sp}; let seq = 0;
  const script = new vm.Script(w.properties.thornswoodStaffTools.updateOwner);
  const update = async () => { script.runInNewContext({ctx}); await new Promise(setImmediate); };
  const mode = (fly,godmode) => { ctx.value={fly,godmode,seq:++seq,run:'test-run',until:Date.now()+60000}; };
  const fly = async (...path) => { for(const pos of path){game.pos=pos;await update();} };
  const settle = async () => { for(let i=0;i<60&&sp.storage.thornswoodStaffFlight;i++) await update(); };
  return {calls,asked,game,sp,ctx,update,mode,fly,settle};
}
// A room with its floor at 0 whose wall starts at x = 100, and nothing past it.
const room = p => p[0] < 70 && Math.abs(p[2]) <= 64 ? 0 : null;
later('native property changes run once, with no browser-message/native-name bridge', async () => {
  const w = setup(), o = ownerGame(w, room);
  o.mode(true,true); await o.update(); await o.update();
  assert.deepEqual(o.calls,['god:true','collision']);
  o.mode(false,false); await o.settle(); await o.update();
  assert.deepEqual(o.calls,['god:true','collision','god:false','collision'],'standing where the body fits, it is not moved');
  const alpha = [], neighbor = {value:{invisible:true,seq:1,run:'test-run',until:Date.now()+60000},state:{},
    sp:{Actor:{from:x=>x},printConsole:()=>{}},refr:{setAlpha:v=>alpha.push(v)}};
  vm.runInNewContext(w.properties.thornswoodStaffVisible.updateNeighbor,{ctx:neighbor});
  vm.runInNewContext(w.properties.thornswoodStaffVisible.updateNeighbor,{ctx:neighbor});
  assert.deepEqual(alpha,[0]);
});
later('saved modes from another server run and expired passes cannot grant native modes', async () => {
  const w = setup(), o = ownerGame(w, room);
  o.ctx.value = {fly:true,godmode:true,seq:10,run:'previous-run',until:Date.now()+60000};
  await o.update(); assert.deepEqual(o.calls,['god:false']);
  o.mode(true,true); await o.update(); assert.deepEqual(o.calls,['god:false','god:true','collision']);
  o.ctx.value.until = 1; await o.settle();
  assert.deepEqual(o.calls,['god:false','god:true','collision','god:false','collision']);
});
// #9533. Main, 17 Dec 2026: god mode, which is flight, shut a tester in a wall.
later('a flight that ends inside a wall lands where it last had room, before collisions return', async () => {
  const w = setup(), o = ownerGame(w, room);
  o.mode(true,true); await o.fly([-200,0,0],[-100,0,0],[0,0,0],[64,0,0],[128,0,0],[192,0,0]);
  o.mode(false,false); await o.settle();
  assert.deepEqual(o.calls,['god:true','collision','god:false','move','collision'],'moved first, then solid');
  assert.deepEqual(o.game.pos,[64,0,0],'the nearest place on its way that had room');
  assert.equal(o.sp.storage.thornswoodStaffFlight,false);
});
later('a flight that ends in a floor or in the air comes down on the ground there', async () => {
  const w = setup(), o = ownerGame(w, p => Math.abs(p[2]) <= 64 ? 0 : null);
  o.mode(true,false); await o.fly([0,0,0],[600,0,-60]);
  o.mode(false,false); await o.settle(); assert.deepEqual(o.game.pos,[600,0,0]);
  o.mode(true,false); await o.fly([600,0,0],[2000,0,1500]);
  o.mode(false,false); await o.settle(); assert.deepEqual(o.game.pos,[2000,0,0],'the ground below is nearer than the takeoff');
});
later('outdoors, a flight that ends in a hollow house comes out from under its roof', async () => {
  const w = setup(), level = p => Math.abs(p[2]) <= 64 ? 0 : null;
  // Ground and room everywhere; from x = 200 to 900 a roof at 400 is over it.
  const o = ownerGame(w, (p,height) => p[0]>200&&p[0]<900&&height>400 ? null : level(p)); o.game.outdoors = true;
  o.mode(true,false); await o.fly([0,0,0],[150,0,0],[300,0,0],[500,0,0]);
  o.mode(false,false); await o.settle(); assert.deepEqual(o.game.pos,[150,0,0]);
  // With no open sky close by, where it is has room and is where it stays.
  const u = ownerGame(setup(), (p,height) => height>400 ? null : level(p)); u.game.outdoors = true;
  u.mode(true,false); await u.fly([0,0,0],[500,0,0]);
  u.mode(false,false); await u.settle(); assert.deepEqual(u.game.pos,[500,0,0]); assert.ok(!u.calls.includes('move'));
});
later('flight stays on while the game loads, while a dungeon asks its own question, and until physics answers', async () => {
  const w = setup(), o = ownerGame(w, room);
  o.mode(true,false); await o.fly([0,0,0],[160,0,0]); o.mode(false,false);
  o.game.loading = true; await o.update(); await o.update(); assert.equal(o.asked.length,0);
  o.game.loading = false; o.game.busy = true; await o.update(); await o.update();
  o.game.busy = false; o.game.answer = ps => Promise.resolve(ps.map(()=>({status:'unloaded',reason:'physics_not_ready'})));
  await o.update(); await o.update(); assert.deepEqual(o.calls,['god:false','collision']);
  o.game.answer = null; await o.settle();
  assert.deepEqual(o.calls,['god:false','collision','move','collision']); assert.deepEqual(o.game.pos,[0,0,0]);
});
later('turning flight on again while it lands keeps it on', async () => {
  const w = setup(), o = ownerGame(w, room);
  let say; o.mode(true,false); await o.fly([0,0,0],[160,0,0]);
  o.game.answer = ps => new Promise(r => { say = () => r(ps.map(()=>({status:'valid',groundZ:0}))); });
  o.mode(false,false); await o.update(); o.mode(true,false); await o.update(); say(); await o.update(); await o.update();
  assert.deepEqual(o.calls,['god:false','collision']); assert.equal(o.sp.storage.thornswoodStaffFlight,true);
  assert.deepEqual(o.game.pos,[160,0,0]);
});
later('a flight through a door asks only about the place it ends in', async () => {
  const w = setup(), o = ownerGame(w, room);
  o.mode(true,false); await o.fly([-500,0,0],[-300,0,0]); o.game.place = 61; await o.fly([0,0,0],[160,0,0]);
  o.mode(false,false); await o.settle(); assert.deepEqual(o.game.pos,[0,0,0]);
  assert.ok(!o.asked.flat().some(p=>p.pos[0]<-100));
});
later('with no place in reach, or no answer to be had, flight still ends and says so', async () => {
  for (const answer of [null, () => Promise.reject(new Error('no answer')), () => { throw new Error('interface is unavailable'); }]) {
    const w = setup(), o = ownerGame(w, () => null); o.game.answer = answer;
    o.mode(true,false); await o.fly([0,0,0],[160,0,9000]); o.mode(false,false); await o.settle();
    assert.equal(o.sp.storage.thornswoodStaffFlight,false); assert.deepEqual(o.game.pos,[160,0,9000]);
    assert.ok(o.calls.some(c=>/flight ends where it is/.test(c)));
  }
});
test('reload withdraws every reachable mode before surfacing an unreadable actor', () => {
  const w=setup();
  w.rows.set(20,{profileId:456,pos:[0,0,0],angle:[0,0,0],worldOrCellDesc:'3c:Skyrim.esm',
    isDead:false,isGodMode:false,npc:{runtimeLifeIdentity:'actor-20-life-1'}});
  w.context.__thornswoodPassSeen.passes[456]={x:Date.now()+60000};
  w.run('/godmode',['on']);w.run('/godmode',['on'],{proven:true},456,20);
  assert.equal(w.rows.get(20).isGodMode,true);
  w.rows.delete(10);
  assert.throws(()=>w.tools.shutdown());
  assert.equal(w.rows.get(20).isGodMode,false);
});
// #8935. Main, 13 Dec 2026: a character in god mode ended 60 units under
// Jorrvaskr's floor, quit and joined again, and loaded under the floor.
const TAKEOFF = 'private.thornswoodStaffTakeoff';
// Values made in the module's context compare by their saved form.
const plain = v => JSON.parse(JSON.stringify(v));
test('flight saves where it took off, and the owner\'s game ending it forgets that', () => {
  const w = setup(); w.rows.get(10).pos = [539,-115,64]; w.rows.get(10).worldOrCellDesc = '165b5:Skyrim.esm';
  w.run('/fly', ['on']);
  assert.deepEqual(plain(w.rows.get(10)[TAKEOFF]), {desc:'165b5:Skyrim.esm', pos:[539,-115,64], rot:[0,0,0]});
  w.rows.get(10).pos = [551,-80,4.5]; w.tools.tick();
  assert.deepEqual(plain(w.rows.get(10)[TAKEOFF].pos), [539,-115,64], 'a flight keeps its first takeoff');
  w.run('/fly', ['off']);
  assert.equal(w.rows.get(10)[TAKEOFF], null);
  w.run('/godmode', ['on']);
  assert.deepEqual(plain(w.rows.get(10)[TAKEOFF].pos), [551,-80,4.5], 'god mode flies, so it saves a takeoff too');
  w.run('/godmode', ['off']); assert.equal(w.rows.get(10)[TAKEOFF], null);
  w.run('/fly', ['on']); w.context.__thornswoodPassSeen.passes[123].x = 1; w.tools.tick();
  assert.equal(w.rows.get(10)[TAKEOFF], null, 'a pass running out in the game lands there');
});
test('a session that ends in flight loads where the flight took off', () => {
  const w = setup(); w.rows.get(10).pos = [539,-115,64]; w.rows.get(10).worldOrCellDesc = '165b5:Skyrim.esm';
  w.run('/godmode', ['on']); w.rows.get(10).pos = [551,-80,4.5];
  w.online([20]); w.tools.tick();
  assert.equal(w.rows.get(10).isGodMode, false);
  assert.deepEqual(plain(w.rows.get(10)[TAKEOFF].pos), [539,-115,64], 'nobody came down, so the takeoff stays');
  w.online([10,20]); w.tools.loading(10);
  assert.deepEqual(plain(w.rows.get(10).pos), [539,-115,64]);
  assert.equal(w.rows.get(10).worldOrCellDesc, '165b5:Skyrim.esm');
  assert.equal(w.rows.get(10)[TAKEOFF], null);
  assert.deepEqual(plain(w.teleports.at(-1)), [123,10]);
  const moves = w.writes.filter(x => x.name === 'locationalData').length;
  w.tools.loading(10);
  assert.equal(w.writes.filter(x => x.name === 'locationalData').length, moves, 'a load with no flight moves nothing');
});
test('joining again before the old session ends loads at the takeoff, then ends the flight', () => {
  const w = setup(); w.rows.get(10).pos = [539,-115,64];
  w.run('/fly', ['on']); w.rows.get(10).pos = [551,-80,4.5];
  // The engine hands the character to the new connection first (spawn.ts
  // asks loading before setUserActor); the staff tick then sees a new life.
  w.tools.loading(10); w.rows.get(10).npc.runtimeLifeIdentity = 'actor-10-life-2'; w.tools.tick();
  assert.deepEqual(plain(w.rows.get(10).pos), [539,-115,64]);
  assert.equal(w.rows.get(10).thornswoodStaffTools.fly, false);
  assert.equal(w.rows.get(10)[TAKEOFF], null);
});
test('a reload ends flight in the owner\'s game, so it lands there', () => {
  const w = setup(); w.run('/fly', ['on']);
  w.tools.shutdown();
  assert.equal(w.rows.get(10)[TAKEOFF], null);
});
(async () => {
  for (const [name, run] of waiting) { await run(); checks++; console.log('PASS  ' + name); }
  console.log(checks + ' behavioral checks passed');
})().catch(e => { console.log('FAIL  ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
