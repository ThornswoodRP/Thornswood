// test-9538-summons.js
//
//     node game/tests/test-9538-summons.js
//
// #9538: a dremora summoned with the Sanguine Rose flashed and went. A
// summon was only ever each game's own, and the engine's world cleaner takes
// every actor the server does not own out of each game. The server now makes
// the creature (game/gamemode/summons.ts). This runs that block against a
// fake mp with records shaped as the game's: a staff enchantment and a spell
// whose effect summons (archetype SummonCreature, or Script naming a
// creature, as Thornswood-Last.esp leaves it), and checks that a cast places
// the creature beside its caster as a temporary commanded spawn marked with
// its caster, one a caster, for the effect's duration, and that the sweep
// sends it away when its time is up, when it falls, or when its caster
// leaves, and moves it after a caster who went through a door.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const source = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'summons.ts'), 'utf8');
const order = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'order.json'), 'utf8'));
const list = Array.isArray(order) ? order : (order.parts || order.order || []);
yes('summons.ts is built into the gamemode, after the NPC startup it uses',
  list.indexOf('summons.ts') > list.indexOf('npc-server-startup.ts') && list.indexOf('npc-server-startup.ts') >= 0,
  JSON.stringify(list.slice(-6)));
const perks = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'skill-perks.ts'), 'utf8');
yes('mp.onSpellCast hands every accepted cast to the summons block',
  /mp\.onSpellCast = guard\('onSpellCast'[\s\S]*?__thornswoodSummons[\s\S]*?sm\.cast\(casterId, spell\)[\s\S]*?\n\}\);/.test(perks));

function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }
function mgefData(archetype, assoc) {
  const b = Buffer.alloc(0x98);
  b.writeUInt32LE(assoc, 0x08);
  b.writeUInt32LE(archetype, 0x40);
  return b;
}
function efit(magnitude, area, duration) {
  const b = Buffer.alloc(12);
  b.writeFloatLE(magnitude, 0); b.writeUInt32LE(area, 4); b.writeUInt32LE(duration, 8);
  return b;
}

// Global ids as the server sees them; every record's locals are its globals.
const DREMORA = 0x10ddec, ATRONACH = 0x204c0, BANDIT = 0x39cfe;
const SUMMON_DREMORA = 0x1cea8, SCRIPTED_ATRONACH = 0x204c3, FIRE_DAMAGE = 0x13cab, SCRIPT_NO_CREATURE = 0x50000;
const ROSE_ENCH = 0x1cb36 + 1, CONJURE_ATRONACH = 0x204c5, FIREBALL = 0x1c789, ODD = 0x60000;
const records = new Map([
  [DREMORA, { type: 'NPC_', fields: [] }],
  [ATRONACH, { type: 'NPC_', fields: [] }],
  [BANDIT, { type: 'NPC_', fields: [] }],
  [SUMMON_DREMORA, { type: 'MGEF', fields: [{ type: 'DATA', data: mgefData(18, DREMORA) }] }],
  [SCRIPTED_ATRONACH, { type: 'MGEF', fields: [{ type: 'DATA', data: mgefData(1, ATRONACH) }] }],
  [FIRE_DAMAGE, { type: 'MGEF', fields: [{ type: 'DATA', data: mgefData(0, 0) }] }],
  [SCRIPT_NO_CREATURE, { type: 'MGEF', fields: [{ type: 'DATA', data: mgefData(1, 0) }] }],
  // The Sanguine Rose's enchantment: one effect, Summon Dremora, 60 s.
  [ROSE_ENCH, { type: 'ENCH', fields: [{ type: 'EFID', data: u32(SUMMON_DREMORA) }, { type: 'EFIT', data: efit(0, 0, 60) }] }],
  // A spell whose first effect is not a summon and whose second is.
  [CONJURE_ATRONACH, { type: 'SPEL', fields: [
    { type: 'EFID', data: u32(FIRE_DAMAGE) }, { type: 'EFIT', data: efit(10, 0, 0) },
    { type: 'EFID', data: u32(SCRIPTED_ATRONACH) }, { type: 'EFIT', data: efit(0, 0, 90) }] }],
  [FIREBALL, { type: 'SPEL', fields: [{ type: 'EFID', data: u32(FIRE_DAMAGE) }, { type: 'EFIT', data: efit(40, 15, 0) }] }],
  // A Script effect that names nothing is not a summon.
  [ODD, { type: 'SPEL', fields: [{ type: 'EFID', data: u32(SCRIPT_NO_CREATURE) }, { type: 'EFIT', data: efit(0, 0, 30) }] }]
]);

function world() {
  const props = new Map(), removed = [], admitted = [], enrolled = [], logs = [];
  let online = [0xff000030], next = 0xff100000, interval = null, clock = 1000000;
  const actors = new Map([[0xff000030, { cell: '3c:Skyrim.esm', pos: [1000, 2000, 300], angle: [0, 0, 90], dead: false }]]);
  const mp = standInEngine({
    lookupEspmRecordById(id) {
      const r = records.get(id);
      return r ? { record: r, toGlobalRecordId: local => local } : { record: null };
    },
    get(id, prop) {
      if (id === 0 && prop === 'onlinePlayers') { return online.slice(); }
      const a = actors.get(id);
      if (!a) { throw new Error('no actor ' + id.toString(16)); }
      if (prop === 'worldOrCellDesc') { return a.cell; }
      if (prop === 'pos') { return a.pos.slice(); }
      if (prop === 'angle') { return a.angle.slice(); }
      if (prop === 'isDead') { return a.dead; }
      return props.get(id + ':' + prop);
    },
    set(id, prop, value) {
      const a = actors.get(id);
      if (!a) { throw new Error('no actor ' + id.toString(16)); }
      if (prop === 'locationalData') { a.cell = value.cellOrWorldDesc; a.pos = value.pos.slice(); a.angle = value.rot.slice(); return; }
      props.set(id + ':' + prop, JSON.parse(JSON.stringify(value)));
    },
    place(base) { const id = next++; actors.set(id, { base, cell: '3c:Skyrim.esm', pos: [0, 0, 0], angle: [0, 0, 0], dead: false }); return id; },
    getNpcAIState(id) { return { id }; }
  });
  const ctx = {
    mp, Map, Math, Number, String, Array, Date: { now: () => clock },
    console: { log: line => logs.push(String(line)) },
    guard: (name, fn) => fn,
    serverRunId: () => 'run-now',
    removeSpawned: id => { removed.push(id); actors.delete(id); return true; },
    setInterval: fn => { interval = fn; return 1; }, clearInterval: () => {}
  };
  ctx.globalThis = ctx;
  ctx.__thornswoodNpcPopulation = { admit: (id, state) => { admitted.push(id); return true; } };
  ctx.__thornswoodNpcRuntime = { enroll: id => enrolled.push(id) };
  vm.createContext(ctx);
  vm.runInContext(require('module').stripTypeScriptTypes ? require('module').stripTypeScriptTypes(source) : source, ctx);
  return { ctx, mp, props, actors, removed, admitted, enrolled, logs,
    summons: ctx.__thornswoodSummons, tick: ms => { clock += ms; interval(); },
    leave: id => { online = online.filter(o => o !== id); } };
}

const CASTER = 0xff000030;
{
  const w = world();
  yes('the Sanguine Rose summons a dremora for its 60 seconds',
    JSON.stringify(w.summons.summonOf(ROSE_ENCH)) === JSON.stringify({ creature: DREMORA, seconds: 60 }));
  yes('a spell finds its summon past a first effect that is not one, Script effect naming a creature',
    JSON.stringify(w.summons.summonOf(CONJURE_ATRONACH)) === JSON.stringify({ creature: ATRONACH, seconds: 90 }));
  yes('a fireball summons nothing', w.summons.summonOf(FIREBALL) === null);
  yes('a Script effect that names no creature summons nothing', w.summons.summonOf(ODD) === null);

  w.summons.cast(CASTER, FIREBALL);
  yes('a cast that summons nothing places nothing', w.summons.byCaster.size === 0 && w.admitted.length === 0);

  w.summons.cast(CASTER, ROSE_ENCH);
  const s = w.summons.byCaster.get(CASTER);
  yes('a staff cast places one dremora for its caster', !!s && w.actors.get(s.id).base === DREMORA);
  const d = s && w.actors.get(s.id);
  yes('beside the caster, in front of the way they face, turned to them',
    d && d.cell === '3c:Skyrim.esm' && Math.abs(d.pos[0] - 1100) < 0.01 && Math.abs(d.pos[1] - 2000) < 0.01 && d.angle[2] === 270,
    d && JSON.stringify(d));
  yes('as a temporary commanded spawn of this run, marked with its caster, then admitted and enrolled',
    s && JSON.stringify(w.props.get(s.id + ':thornswoodNpcCommanded')) === '{"run":"run-now"}' &&
    JSON.stringify(w.props.get(s.id + ':thornswoodNpcSummon')) === JSON.stringify({ caster: CASTER }) &&
    w.admitted[0] === s.id && w.enrolled[0] === s.id);

  const first = s.id;
  w.summons.cast(CASTER, CONJURE_ATRONACH);
  const t = w.summons.byCaster.get(CASTER);
  yes('a second summon sends the first away: one a caster',
    w.removed.indexOf(first) !== -1 && t.id !== first && w.actors.get(t.id).base === ATRONACH && w.summons.byCaster.size === 1);

  w.tick(30000);
  yes('it stays while its time runs', w.actors.has(t.id));
  const caster = w.actors.get(CASTER);
  caster.cell = '1a26f:Skyrim.esm'; caster.pos = [10, 20, 30]; caster.angle = [0, 0, 0];
  w.tick(1000);
  const moved = w.actors.get(t.id);
  yes('a caster who goes through a door has it moved beside them, the same creature',
    moved && moved.cell === '1a26f:Skyrim.esm' && Math.abs(moved.pos[1] - 120) < 0.01 && w.summons.byCaster.get(CASTER).id === t.id,
    JSON.stringify(moved));
  caster.pos = [2500, 20, 30];
  w.tick(1000);
  yes('and one who walks past its leash', Math.abs(w.actors.get(t.id).pos[0] - 2500) < 0.01);
  w.tick(60000);
  yes('it is sent away when its time is up', !w.actors.has(t.id) && w.summons.byCaster.size === 0);
}
{
  const w = world();
  w.summons.cast(CASTER, ROSE_ENCH);
  const id = w.summons.byCaster.get(CASTER).id;
  w.actors.get(id).dead = true;
  w.tick(1000);
  yes('it is sent away when it falls', w.removed.indexOf(id) !== -1 && w.summons.byCaster.size === 0);

  w.summons.cast(CASTER, ROSE_ENCH);
  const id2 = w.summons.byCaster.get(CASTER).id;
  w.leave(CASTER);
  w.tick(1000);
  yes('and when its caster leaves', w.removed.indexOf(id2) !== -1 && w.summons.byCaster.size === 0);

  w.summons.cast(CASTER, ROSE_ENCH);
  yes('a caster who is not online summons nothing', w.summons.byCaster.size === 0);
}

console.log((fail ? 'FAIL' : 'PASS') + '  test-9538-summons: ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
