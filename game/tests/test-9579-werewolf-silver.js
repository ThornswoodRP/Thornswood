// test-9579-werewolf-silver.js
//
// #9579. A werewolf the server runs heals from any blow that is not silver:
// a blow from a weapon carrying Skyrim's WeapMaterialSilver keyword never
// heals, every other blow mends once no blow has landed for a few seconds,
// and a steady fight with iron still kills it in its 14 blows. A person, and
// a creature of another race, are left alone, and a new body at the same ID
// starts whole.
//
// Read only. Drives the real block and the real OnHit handler out of
// gamemode.js over a fake mp, with the race read through the real raceEdidOf.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const gm = fs.readFileSync(path.join(root, 'game', 'gamemode.js'), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}
function near(a, b) { return Math.abs(a - b) < 1e-6; }

const block = slice(gm, '// ==== thornswood werewolf wounds ====', '// ==== end thornswood werewolf wounds ====');
const onHit = slice(gm, "mp['onPapyrusEvent:OnHit'] = guard(", '\n});');
const raceEdidOf = slice(gm, 'function raceEdidOf(actorId) {', '\n}');
const order = JSON.parse(fs.readFileSync(path.join(root, 'game', 'gamemode', 'order.json'), 'utf8')).parts;
yes('the werewolf wounds block, the OnHit handler and raceEdidOf are in the gamemode', !!block && !!onHit && !!raceEdidOf);
yes('order.json builds the block from werewolf-wounds.ts', order.indexOf('werewolf-wounds.ts') > 0);
yes('the OnHit handler hands every hit to the block, on its own', !!onHit &&
  /var wolf = globalThis\.__thornswoodWerewolf;\s*if \(wolf && wolf\.hit\) \{\s*try \{ wolf\.hit\(targetId, aggressor, source\); \} catch/.test(onHit));

if (!(block && onHit && raceEdidOf)) {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = 1;
} else {

// ------------------------------------------------------------ the world --
const clock = { t: 1700000000000 };
const world = { actors: new Map(), timers: [], ticks: [], logs: [], writes: 0 };
const WEREWOLF_RACE = 0xcdd84, WOLF_RACE = 0x1320a, NORD_RACE = 0x13746;
const RACE_NAMES = {};
RACE_NAMES[WEREWOLF_RACE] = 'WerewolfBeastRace';
RACE_NAMES[WOLF_RACE] = 'WolfRace';
RACE_NAMES[NORD_RACE] = 'NordRace';
// Skyrim.esm's own ids, and a mod's: its file index is 0x05, and its master
// list puts Update.esm first and Skyrim.esm second, so it names the silver
// keyword as local id 0x0110aa1a, which only the record's own master list
// turns into 0x0010aa1a.
const SILVER_KW = 0x10aa1a, SILVER_SWORD = 0x10aa19, IRON_SWORD = 0x12eb7, IRON_MACE = 0x13982, MOD_SILVER = 0x05000801;
const SPELL = 0x12fcd;
function kwda(ids) {
  const out = [];
  ids.forEach(function (n) { out.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255); });
  return { type: 'KWDA', data: out };
}
const RECORDS = {};
RECORDS[SILVER_SWORD] = { type: 'WEAP', fields: [kwda([0x1e711, SILVER_KW, 0x8f958])] };
RECORDS[IRON_SWORD] = { type: 'WEAP', fields: [kwda([0x1e711, 0x1e718])] };
RECORDS[IRON_MACE] = { type: 'WEAP', fields: [] };
RECORDS[MOD_SILVER] = { type: 'WEAP', fields: [kwda([0x0110aa1a])], masters: [0x02000000, 0x00000000] };
RECORDS[SPELL] = { type: 'SPEL', fields: [kwda([SILVER_KW])] };

function desc(id) {
  const a = world.actors.get(id);
  if (a) { return id.toString(16) + ':Thornswood.esp'; }
  if (id >= 0x05000000) { return (id & 0xffffff).toString(16) + ':SomeMod.esp'; }
  return id.toString(16) + ':Skyrim.esm';
}
function actor(id, o) {
  world.actors.set(id, Object.assign({ pid: -1, life: 0, body: 0, dead: false, race: WEREWOLF_RACE, base: 'wolfbase:Skyrim.esm',
    p: { health: 1, magicka: 0.5, stamina: 0.75 } }, o || {}));
  return id;
}

const mpFake = {
  getNpcAIState: function (id) {
    const a = world.actors.get(id);
    return a ? { isHuman: a.pid > 0, profileId: a.pid, lifeGeneration: a.life, runtimeLifeIdentity: String(1 + a.body) } : null;
  },
  getActorRuntimeIdentity: function (id) { return String(1 + world.actors.get(id).body); },
  get: function (id, prop) {
    const a = world.actors.get(id);
    if (!a) { throw new Error('no actor ' + id); }
    if (prop === 'percentages') { return Object.assign({}, a.p); }
    if (prop === 'isDead') { return a.dead; }
    if (prop === 'profileId') { return a.pid; }
    if (prop === 'baseDesc') { return a.base; }
    throw new Error('no ' + prop);
  },
  set: function (id, prop, v) {
    const a = world.actors.get(id);
    if (prop === 'percentages') {
      world.writes++;
      a.p = { health: v.health, magicka: v.magicka, stamina: v.stamina };
      if (v.health <= 0) { a.dead = true; }
      return;
    }
    throw new Error('no ' + prop);
  },
  getDescFromId: desc,
  getIdFromDesc: function (d) {
    const parts = String(d).split(':');
    const n = parseInt(parts[0], 16);
    return parts[1] === 'SomeMod.esp' ? (0x05000000 | n) : n;
  },
  lookupEspmRecordById: function (id) {
    const r = RECORDS[id];
    if (!r) { return null; }
    // A record names other ids through its own master list (Skyrim.esm's
    // records through none).
    return { record: r, toGlobalRecordId: function (local) {
      const m = r.masters;
      return m ? ((m[local >>> 24] >>> 0) | (local & 0xffffff)) >>> 0 : local;
    } };
  },
  callPapyrusFunction: function (type, cls, fn, self) {
    if (cls === 'Actor' && fn === 'GetRace') {
      const a = world.actors.get(parseInt(String(self.desc), 16));
      return a ? { type: 'form', desc: a.race.toString(16) + ':Skyrim.esm' } : null;
    }
    return null;
  }
};

const RACES = { items: {} };
Object.keys(RACE_NAMES).forEach(function (k) { RACES.items[Number(k).toString(16) + ':Skyrim.esm'] = { e: RACE_NAMES[k] }; });

const box = {
  MERCHANT_TRADING: require('../../game/merchant-trading'),
  console: { log: function () {} },
  mp: mpFake,
  RACES: RACES,
  guard: function (n, fn) { return fn; },
  log: function () { world.logs.push(Array.prototype.slice.call(arguments).join(' ')); },
  setTimeout: function (fn, ms) { world.timers.push({ fn: fn, at: clock.t + (ms || 0) }); return world.timers.length; },
  setInterval: function (fn, ms) { world.ticks.push({ fn: fn, every: ms, next: clock.t + ms }); return world.ticks.length; },
  clearInterval: function () {}
};
box.globalThis = box;
vm.createContext(box);
box.__clock = clock;
vm.runInContext('Date.now = function () { return __clock.t; };', box);
vm.runInContext(raceEdidOf, box);
vm.runInContext(block, box);
vm.runInContext(onHit, box);
const W = box.__thornswoodWerewolf;
yes('the block registered, with its tick on a one second timer', !!W && !!W.hit && !!W.tick &&
  world.ticks.length === 1 && world.ticks[0].every === 1000);
yes('the rule: WerewolfBeastRace, the silver keyword 10aa1a, 4 seconds alone, then 2% a second',
  W.RULE.race === 'WerewolfBeastRace' && W.RULE.silver === '10aa1a:Skyrim.esm' &&
  W.RULE.PAUSE_MS === 4000 && W.RULE.PER_SECOND === 0.02);
yes('the logged ready line says it', world.logs.some(function (l) { return /werewolf: ready: silver wounds stay/.test(l); }));

// Time passes: next-turn timers first, then each second's tick.
function later(ms) {
  const end = clock.t + ms;
  for (;;) {
    world.timers.sort(function (a, b) { return a.at - b.at; });
    const nextTimer = world.timers.length ? world.timers[0].at : Infinity;
    const nextTick = world.ticks[0].next;
    const at = Math.min(nextTimer, nextTick);
    if (at > end) { break; }
    clock.t = at;
    if (nextTimer <= nextTick) { world.timers.shift().fn(); }
    else { world.ticks[0].next += world.ticks[0].every; world.ticks[0].fn(); }
  }
  clock.t = end;
}
// A blow as the engine lands it: OnHit first, then the health it takes.
function strike(target, weapon, took) {
  box.mp['onPapyrusEvent:OnHit'](target, { type: 'form', desc: '14:Skyrim.esm' }, { type: 'espm', desc: desc(weapon) },
    null, false, false, false, false);
  const a = world.actors.get(target);
  a.p.health = Math.max(0, a.p.health - took);
  if (a.p.health <= 0) { a.dead = true; }
}
function health(id) { return Math.round(world.actors.get(id).p.health * 1e6) / 1e6; }

// ---------------------------------------------------------- the weapons --
yes('the silver sword carries the silver keyword', W.isSilver(SILVER_SWORD) === true);
yes('a mod\'s silver weapon, naming the keyword through its masters, is silver too', W.isSilver(MOD_SILVER) === true);
yes('an iron sword is not silver, and a weapon with no keywords is not', W.isSilver(IRON_SWORD) === false && W.isSilver(IRON_MACE) === false);
yes('only a weapon can be silver: a spell record is not, whatever it carries', W.isSilver(SPELL) === false);

// ------------------------------------------------------- iron heals back --
const A = actor(0xff800001);
strike(A, IRON_SWORD, 0.3);
later(0);
yes('an iron blow takes its health', near(health(A), 0.7));
later(3000);
yes('nothing mends while the fight is on (3 seconds after the blow)', near(health(A), 0.7));
later(2000);
yes('once alone 4 seconds it mends, 2% a second: one second of it is 72%', near(health(A), 0.72));
later(20000);
yes('and closes all the way up', near(health(A), 1));
yes('magicka and stamina are left as they were', near(world.actors.get(A).p.magicka, 0.5) && near(world.actors.get(A).p.stamina, 0.75));
yes('a werewolf back to whole with no silver wound is let go', !Object.prototype.hasOwnProperty.call(W.state.wolves, A));

// --------------------------------------------------- silver never heals --
const B = actor(0xff800002);
strike(B, SILVER_SWORD, 0.2);
later(500);
strike(B, IRON_SWORD, 0.3);
later(0);
yes('a silver blow and an iron one take their health', near(health(B), 0.5));
yes('the silver wound is counted at what it took', near(W.state.wolves[B].silver, 0.2));
yes('and logged', world.logs.some(function (l) { return /werewolf: silver wound on ff800002: 20%, 20% that will not heal/.test(l); }));
later(60000);
yes('only the iron wound mends: it stops at 80%', near(health(B), 0.8));
later(60000);
yes('and stays there', near(health(B), 0.8));
strike(B, MOD_SILVER, 0.1);
later(60000);
yes('a second silver blow lowers how far it mends, to 70%', near(health(B), 0.7));

// Two blows on one werewolf before the next turn are measured one by one.
const C = actor(0xff800003);
box.mp['onPapyrusEvent:OnHit'](C, null, { type: 'espm', desc: desc(SILVER_SWORD) });
world.actors.get(C).p.health -= 0.25;
box.mp['onPapyrusEvent:OnHit'](C, null, { type: 'espm', desc: desc(IRON_SWORD) });
world.actors.get(C).p.health -= 0.15;
later(0);
yes('two blows in one turn: the silver one counted alone', near(W.state.wolves[C].silver, 0.25));
later(60000);
yes('and the iron one mends', near(health(C), 0.75));

// ----------------------------------------------- 14 iron blows still kill --
const D = actor(0xff800004);
const writesBefore = world.writes;
for (let i = 0; i < 14; i++) {
  strike(D, IRON_SWORD, 1 / 14 + 1e-9);
  later(2500);
}
yes('fourteen iron blows two and a half seconds apart kill it: it never got 4 seconds alone', world.actors.get(D).dead === true && health(D) === 0);
yes('and nothing mended it on the way', world.writes === writesBefore);
later(10000);
yes('a dead werewolf is never mended, and is let go', health(D) === 0 && !Object.prototype.hasOwnProperty.call(W.state.wolves, D));

// ------------------------------------------------- whom it does not touch --
const person = actor(0xff800005, { pid: 12 });
strike(person, IRON_SWORD, 0.4);
later(60000);
yes('a person in a werewolf\'s race is left to their own game', near(health(person), 0.6) && !W.state.wolves[person]);
const wolf = actor(0xff800006, { race: WOLF_RACE, base: 'realwolf:Skyrim.esm' });
strike(wolf, IRON_SWORD, 0.4);
later(60000);
yes('a wolf is not a werewolf: it does not mend', near(health(wolf), 0.6) && !W.state.wolves[wolf]);

// ----------------------------------------------- a new body starts whole --
const E = actor(0xff800007);
strike(E, SILVER_SWORD, 0.5);
later(0);
yes('a silver wound on the first body', near(W.state.wolves[E].silver, 0.5));
const e = world.actors.get(E);
e.body = 1; e.p = { health: 0.6, magicka: 1, stamina: 1 };
later(1000);
yes('another body loaded at the ID drops the old record', !Object.prototype.hasOwnProperty.call(W.state.wolves, E));
strike(E, IRON_SWORD, 0.2);
later(60000);
yes('and its own iron wound mends past where the old silver wound stopped', near(health(E), 1));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
}
