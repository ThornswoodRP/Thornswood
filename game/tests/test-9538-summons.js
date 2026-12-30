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
//
// #9889: and that what an effect's own script placed (Simulacrum's copy,
// Exhume Wolf's body, the werewolf howl's wolves), which the engine reports
// through mp.onEffectPlacedActor, is its caster's for the effect's time.
// #10536: and that an enemy mage's creature is made the same way, at the
// mage's tier, and goes when the mage falls.
// #9919: and that a Banish (mp.onEffectBanish) sends either home.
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
      if (prop === 'isDeleted') { return a.deleted === true; }
      return props.get(id + ':' + prop);
    },
    set(id, prop, value) {
      const a = actors.get(id);
      if (!a) { throw new Error('no actor ' + id.toString(16)); }
      if (prop === 'locationalData') { a.cell = value.cellOrWorldDesc; a.pos = value.pos.slice(); a.angle = value.rot.slice(); return; }
      props.set(id + ':' + prop, JSON.parse(JSON.stringify(value)));
    },
    place(base) { const id = next++; actors.set(id, { base, cell: '3c:Skyrim.esm', pos: [0, 0, 0], angle: [0, 0, 0], dead: false }); return id; },
    getNpcAIState(id) {
      const a = actors.get(id);
      if (!a) { throw new Error('no actor ' + id.toString(16)); }
      return { id, isHuman: !a.tier, isDead: a.dead, isDisabled: false, difficultyTier: a.tier || 0 };
    },
    setNpcDifficultyTier(id, tier) { actors.get(id).tier = tier; }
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
  // The engine: a script placed an actor, already in the world.
  const scriptPlaced = (casterId, targetId, effectId, seconds) => {
    const id = next++, at = actors.get(targetId) || { cell: '3c:Skyrim.esm', pos: [500, 500, 0] };
    actors.set(id, { base: 0x9889, cell: at.cell, pos: at.pos.slice(), angle: [0, 0, 0], dead: false });
    mp.onEffectPlacedActor(id, casterId, targetId, effectId, seconds);
    return id;
  };
  return { ctx, mp, scriptPlaced, props, actors, removed, admitted, enrolled, logs,
    summons: ctx.__thornswoodSummons, tick: ms => { clock += ms; interval(); },
    leave: id => { online = online.filter(o => o !== id); } };
}

const CASTER = 0xff000030;
{
  const w = world(), MAGE = 0x500;
  w.actors.set(MAGE, { cell: '1a26f:Skyrim.esm', pos: [0, 0, 0], angle: [0, 0, 0], dead: false, tier: 4 });
  w.summons.cast(MAGE, CONJURE_ATRONACH);
  const s = w.summons.calledBy(MAGE)[0], made = s && w.actors.get(s.id);
  yes('an enemy mage\'s cast makes its creature, marked with that mage and as strong',
    made && made.base === ATRONACH && made.tier === 4 && w.props.get(s.id + ':thornswoodNpcSummon').caster === MAGE, w.logs.join(' | '));
  w.tick(30000);
  yes('it stays while the mage stands', w.actors.has(s.id));
  w.actors.get(MAGE).dead = true;
  w.tick(1000);
  yes('and goes when the mage falls', !w.actors.has(s.id));
}
{
  const w = world();
  yes('the Sanguine Rose summons a dremora for its 60 seconds',
    JSON.stringify(w.summons.summonOf(ROSE_ENCH)) === JSON.stringify({ creature: DREMORA, seconds: 60 }));
  yes('a spell finds its summon past a first effect that is not one, Script effect naming a creature',
    JSON.stringify(w.summons.summonOf(CONJURE_ATRONACH)) === JSON.stringify({ creature: ATRONACH, seconds: 90 }));
  yes('a fireball summons nothing', w.summons.summonOf(FIREBALL) === null);
  yes('a Script effect that names no creature summons nothing', w.summons.summonOf(ODD) === null);

  w.summons.cast(CASTER, FIREBALL);
  yes('a cast that summons nothing places nothing', w.summons.called.size === 0 && w.admitted.length === 0);

  w.summons.cast(CASTER, ROSE_ENCH);
  const s = w.summons.calledBy(CASTER)[0];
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
  const t = w.summons.calledBy(CASTER)[0];
  yes('a second summon sends the first away: one a caster',
    w.removed.indexOf(first) !== -1 && t.id !== first && w.actors.get(t.id).base === ATRONACH && w.summons.called.size === 1);

  w.tick(30000);
  yes('it stays while its time runs', w.actors.has(t.id));
  const caster = w.actors.get(CASTER);
  caster.cell = '1a26f:Skyrim.esm'; caster.pos = [10, 20, 30]; caster.angle = [0, 0, 0];
  w.tick(1000);
  const moved = w.actors.get(t.id);
  yes('a caster who goes through a door has it moved beside them, the same creature',
    moved && moved.cell === '1a26f:Skyrim.esm' && Math.abs(moved.pos[1] - 120) < 0.01 && w.summons.calledBy(CASTER)[0].id === t.id,
    JSON.stringify(moved));
  caster.pos = [2500, 20, 30];
  w.tick(1000);
  yes('and one who walks past its leash', Math.abs(w.actors.get(t.id).pos[0] - 2500) < 0.01);
  w.tick(60000);
  yes('it is sent away when its time is up', !w.actors.has(t.id) && w.summons.called.size === 0);
}
{
  const w = world();
  w.summons.cast(CASTER, ROSE_ENCH);
  const id = w.summons.calledBy(CASTER)[0].id;
  w.actors.get(id).dead = true;
  w.tick(1000);
  yes('it is sent away when it falls', w.removed.indexOf(id) !== -1 && w.summons.called.size === 0);

  w.summons.cast(CASTER, ROSE_ENCH);
  const id2 = w.summons.calledBy(CASTER)[0].id;
  w.leave(CASTER);
  w.tick(1000);
  yes('and when its caster leaves', w.removed.indexOf(id2) !== -1 && w.summons.called.size === 0);

  w.summons.cast(CASTER, ROSE_ENCH);
  yes('a caster who is not online summons nothing', w.summons.called.size === 0);
}

// #9823: Binder, the skill tree's perk, is a second summon at once.
{
  const w = world();
  let binder = true;
  w.ctx.__thornswoodPerks = { holds: (id, key) => id === CASTER && key === 'binder' && binder };
  const ids = () => w.summons.calledBy(CASTER).map(s => s.id);
  const at = id => w.actors.get(id).pos;
  w.summons.cast(CASTER, ROSE_ENCH);
  w.tick(10000);
  w.summons.cast(CASTER, CONJURE_ATRONACH);
  const [one, two] = ids();
  yes('with Binder a second summon stands beside the first', ids().length === 2 && w.removed.length === 0 && w.summons.isSummon(two));
  yes('and not where the first stands', Math.hypot(at(one)[0] - at(two)[0], at(one)[1] - at(two)[1]) > 100,
    JSON.stringify([at(one), at(two)]));
  w.summons.cast(CASTER, CONJURE_ATRONACH);
  yes('a third sends the oldest away, and only that one', w.removed.join() === String(one) && ids().length === 2 && ids()[0] === two);
  const three = ids()[1];
  yes('and stands where that one stood', at(three)[0] === 1100 && at(three)[1] === 2000, JSON.stringify(at(three)));
  const caster = w.actors.get(CASTER);
  caster.pos = [9000, 9000, 0];
  w.tick(1000);
  yes('both follow a caster past their leash, apart from each other',
    Math.hypot(at(two)[0] - 9000, at(two)[1] - 9000) < 200 && Math.hypot(at(three)[0] - 9000, at(three)[1] - 9000) < 200 &&
    Math.hypot(at(two)[0] - at(three)[0], at(two)[1] - at(three)[1]) > 100);
  w.mp.onEffectBanish(two, 0xff000077, 0x6d22b);
  yes('a Banish on one leaves the other', w.actors.has(three) && ids().join() === String(three));
  w.summons.cast(CASTER, ROSE_ENCH);
  binder = false;
  w.summons.cast(CASTER, ROSE_ENCH);
  yes('without the perk the next one is the only one', ids().length === 1 && !w.actors.has(three));
}

const TARGET = 0xff000050, SHADOW_LEGION = 0x21a2ea, EXHUME_WOLF = 0x1bf04e;
{
  const w = world();
  w.actors.set(TARGET, { cell: '3c:Skyrim.esm', pos: [1500, 2000, 300], angle: [0, 0, 0], dead: false });
  w.summons.cast(CASTER, ROSE_ENCH);
  const dremora = w.summons.calledBy(CASTER)[0].id;

  const a = w.scriptPlaced(CASTER, TARGET, SHADOW_LEGION, 20), b = w.scriptPlaced(CASTER, TARGET, SHADOW_LEGION, 20);
  yes('what an effect\'s script placed is a temporary commanded spawn marked with its caster, admitted and enrolled',
    JSON.stringify(w.props.get(a + ':thornswoodNpcCommanded')) === '{"run":"run-now"}' &&
    JSON.stringify(w.props.get(a + ':thornswoodNpcSummon')) === JSON.stringify({ caster: CASTER }) &&
    w.admitted.indexOf(a) !== -1 && w.enrolled.indexOf(a) !== -1);
  yes('it stays where the script put it', JSON.stringify(w.actors.get(a).pos) === '[1500,2000,300]');
  yes('a script may place several, beside a conjured creature',
    w.actors.has(a) && w.actors.has(b) && w.actors.has(dremora) && w.summons.placed.size === 2);
  yes('each is a summon, and nobody else is', w.summons.isSummon(a) && w.summons.isSummon(dremora) && !w.summons.isSummon(TARGET));

  w.actors.get(a).deleted = true;
  w.tick(1000);
  yes('one its script deleted is let go of within a second', w.removed.indexOf(a) !== -1 && w.actors.has(b));
  w.tick(20000);
  yes('one whose script left it goes when the effect\'s time is up, and the conjured one stays',
    w.removed.indexOf(b) !== -1 && w.summons.placed.size === 0 && w.actors.has(dremora));
}
{
  const w = world();
  const body = w.scriptPlaced(CASTER, CASTER, EXHUME_WOLF, 90);
  w.actors.get(body).dead = true;
  yes('a body it placed lies for the effect\'s time', w.summons.bodySeconds(body) === 90 && w.summons.bodySeconds(TARGET) === 0);
  w.tick(60000);
  yes('and is not taken for being dead', w.actors.has(body) && w.summons.bodySeconds(body) === 30);
  w.tick(30000);
  yes('until that time is up', w.removed.indexOf(body) !== -1);

  const wolf = w.scriptPlaced(CASTER, CASTER, EXHUME_WOLF, 0);
  w.tick(59000);
  yes('an effect with no duration leaves its creature the usual minute', w.actors.has(wolf));
  w.leave(CASTER);
  w.tick(500);
  yes('it goes when its caster leaves', w.removed.indexOf(wolf) !== -1);

  const nobodys = w.scriptPlaced(0xff000099, TARGET, SHADOW_LEGION, 20);
  yes('one no person cast is nobody\'s summon, and still goes in its time',
    !w.props.has(nobodys + ':thornswoodNpcSummon') && (w.tick(1000), w.actors.has(nobodys)) && (w.tick(20000), !w.actors.has(nobodys)));

  w.ctx.__thornswoodNpcPopulation.admit = () => false;
  const refused = w.scriptPlaced(CASTER, TARGET, SHADOW_LEGION, 20);
  yes('one the NPC population refuses is sent away, with a line in the log',
    w.removed.indexOf(refused) !== -1 && w.summons.placed.size === 0 && w.logs.some(l => /could not be kept/.test(l)));
}
{
  // #9919: a Banish the engine says landed sends the creature home, whoever's.
  const w = world();
  w.summons.cast(CASTER, ROSE_ENCH);
  const dremora = w.summons.calledBy(CASTER)[0].id;
  const copy = w.scriptPlaced(CASTER, TARGET, SHADOW_LEGION, 20);
  w.mp.onEffectBanish(TARGET, 0xff000077, 0x6d22b);
  yes('a Banish on what is no summon sends nobody away', w.removed.length === 0 && w.summons.called.size === 1 && w.summons.placed.size === 1);
  w.mp.onEffectBanish(dremora, 0xff000077, 0x6d22b);
  yes('a banished creature goes at once, and only that one',
    w.removed.join() === String(dremora) && w.summons.called.size === 0 && w.actors.has(copy));
  w.mp.onEffectBanish(copy, 0xff000077, 0x6d22b);
  yes('and so does one a script placed', w.removed.indexOf(copy) !== -1 && w.summons.placed.size === 0);
}
// #9823: a point in Conjuration makes the summon last a twentieth longer.
// The character and progression blocks are stood in here; the tree's own
// harness (test-9823-tree-branches.js) checks summonLengthOf itself.
{
  const w = world();
  w.summons.cast(CASTER, ROSE_ENCH);
  yes('with no character blocks the summon lasts its effect\'s own time, and the log says why',
    w.summons.calledBy(CASTER)[0].until === 1000000 + 60000 && w.logs.some(l => /character blocks are not running/.test(l)));
  const asked = [];
  w.ctx.__thornswoodCharacter = { stateOf: id => { asked.push(id); return { tree: { conjuration: 3 } }; } };
  w.ctx.__thornswoodProgression = { summonLengthOf: s => 1 + 0.05 * s.tree.conjuration };
  w.summons.cast(CASTER, ROSE_ENCH);
  const held = w.summons.calledBy(CASTER)[0];
  yes('three points in Conjuration: the Sanguine Rose\'s 60 seconds last 69',
    asked.join() === String(CASTER) && held.until === 1000000 + 69000, String(held.until - 1000000));
  w.tick(68000);
  yes('the summon still stands at 68 seconds', w.summons.calledBy(CASTER).length > 0 && w.actors.has(held.id));
  w.tick(2000);
  yes('and is sent away once the 69 are up', w.summons.calledBy(CASTER).length === 0 && w.removed.indexOf(held.id) !== -1);
  w.ctx.__thornswoodCharacter = { stateOf: () => { throw new Error('no character'); } };
  w.summons.cast(CASTER, ROSE_ENCH);
  yes('a character that cannot be read gives the effect\'s own time, and the log says why',
    w.summons.calledBy(CASTER)[0].until === w.ctx.Date.now() + 60000 && w.logs.some(l => /could not be read, so their summon lasts its own time/.test(l)));
}
{
  const events = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'event-handlers.ts'), 'utf8');
  yes('mp.onDeath gives such a body the effect\'s time and no loot',
    /const summoned = summons && summons\.bodySeconds\(actorId\) \|\| omens && omens\.bodySeconds\(actorId\) \|\| 0;\s+if \(summoned > 0\) \{\s+mp\.set\(actorId, 'spawnDelay', summoned\);/.test(events) &&
    /!\(spellMade && spellMade\.isSummon\(actorId\)\)\) bodyLoot\.onDeath\(actorId, killerId\);/.test(events));
}

console.log((fail ? 'FAIL' : 'PASS') + '  test-9538-summons: ' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
