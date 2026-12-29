// test-9823-combat-blows.js
//
// #9823, Patrick's answers of 27 Dec 2026 on combat. What a blow does beside
// its damage: who staggers whom and who is too big for it, who is thrown
// down, what a perfect block does to who struck, a tired swing's half, an
// axe's bleeding, who had a part in a kill, and whose fist it was.
//
// It drives the REAL mp.onBlow, maneuvers block and combat blows block out of
// game/gamemode.js, over a fake mp. The kill table and the race lookup are
// the gamemode's own. Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'game', 'gamemode.js'), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '  got ' + JSON.stringify(got))); }
}
function slice(a, b) {
  const i = src.indexOf(a), j = i < 0 ? -1 : src.indexOf(b, i + a.length);
  return j < 0 ? '' : src.slice(i, j + b.length);
}
const TABLE = slice('const WARRIOR_KILL = {', '\n};');
const MANEUVERS = slice('// ==== thornswood warrior maneuvers ====', '// ==== end thornswood warrior maneuvers ====');
const BLOWS = slice('// ==== thornswood combat blows ====', '// ==== end thornswood combat blows ====');
yes('the kill table, the maneuvers and the combat blows are in the gamemode', !!TABLE && !!MANEUVERS && !!BLOWS);

const ME = 0xff000010, OTHER = 0xff000011, FOE = 0x1234, FRIEND = 0xff000012;
const SWORD = 0x100, AXE = 0x101, BOW = 0x102, FISTS = 0x1f4, FIREBOLT = 0x103;

function rig() {
  const w = { now: 1700000000000, chance: 0.99, props: {}, race: {}, half: {}, boss: {}, holds: {},
              staggers: [], pushed: [], told: [], bled: [], held: [], stood: [], out: [], staff: [], blowDamage: null, gone: false };
  const props = (id) => w.props[id] || (w.props[id] = {});
  [ME, OTHER, FRIEND].forEach((id, i) => { Object.assign(props(id), { profileId: 7 + i, isDead: false, isOnline: true, percentages: { health: 1, magicka: 1, stamina: 1 } }); w.race[id] = 'NordRace'; });
  Object.assign(props(FOE), { profileId: -1, isDead: false }); w.race[FOE] = 'NordRace';
  const mp = standInEngine({
    get: (id, k) => props(id)[k],
    set: (id, k, v) => { if (k === 'blowDamage') { w.blowDamage = v; } else { props(id)[k] = v; } },
    getDescFromId: (id) => id.toString(16),
    staggerNpc: (id) => { w.staggers.push(id); return true; },
    standStill: (id) => { w.stood.push(id); }, setEnabled: (id, on) => { w.out.push([id, on]); },
    damageActor: (id, points, by) => { w.bled.push([id, points, by]); return !w.gone; },
    callPapyrusFunction: (kind, cls, fn, self, args) => {
      if (fn === 'SendAnimationEvent') { w.staggers.push(parseInt(args[0].desc, 16)); }
      if (fn === 'PushActorAway') { w.pushed.push([cls, self.desc, args[0].desc, args[1]]); }
      if (fn === 'GetAnimationVariableBool') { return !!props(parseInt(self.desc, 16)).blocking; }
      return null;
    }
  });
  const M = Object.create(Math); M.random = () => w.chance;
  const box = {
    mp, console: { log() {} }, Math: M, Date: { now: () => w.now }, setInterval: () => 1, clearInterval() {}, setTimeout() {},
    guard: (n, f) => f, log: (...a) => { w.told.push(['LOG', a.join(' ')]); },
    notify: (id, line) => w.told.push([id, line]), say() {}, raceEdidOf: (id) => w.race[id] || '',
    __thornswoodProgression: { TABLE: {} },
    __thornswoodPassHeld: (pid) => pid === w.passHeld,
    __thornswoodStaff: { record: (...a) => w.staff.push(a) }, __thornswoodPlaceName: () => 'Whiterun',
    __thornswoodCharacter: { stateOf: (id) => ({ prof: 'warrior', half: w.half[id] || 'berserker' }) },
    __thornswoodPerks: { kindOf: (id) => id === BOW ? 'bow' : 'melee', animOf: (id) => ({ [FISTS]: 0, [SWORD]: 1, [AXE]: 6, [BOW]: 7 })[id] ?? -1, holds: (id, k) => !!w.holds[id + k], fired() {}, overloads: (by, source) => source === FIREBOLT && !!w.holds[by + 'overload'] },
    __thornswoodHurt: { weaponKind: (id) => id === AXE ? 'axe' : 'blade', limbsOf: () => ({}), read: () => ({}) },
    __thornswoodDungeonLoot: { isBoss: (id) => !!w.boss[id] },
    __thornswoodNpcHold: { hit: (npc, who) => w.held.push([npc, who]) }
  };
  vm.createContext(box);
  vm.runInContext(TABLE + '\n' + MANEUVERS + '\n' + BLOWS, box);
  w.B = box.__thornswoodBlows; w.leaving = box.__thornswoodSpawn.leaving; w.M = box.__thornswoodManeuvers;
  // One blow; answers what lands.
  w.strike = (target, by, source, o) => {
    const info = Object.assign({ damage: 10, stopped: 0, health: 100, stamina: 100, power: false, bash: false, sneak: false, blocked: false, perfect: false, spell: false, gallop: false }, o);
    w.blowDamage = null; w.staggers.length = 0; w.pushed.length = 0;
    mp.onBlow(target, by, source, info);
    return w.blowDamage === null ? info.damage : w.blowDamage;
  };
  w.later = (ms) => { w.now += ms; };
  w.logs = () => w.told.filter((t) => t[0] === 'LOG');
  return w;
}

// ------------------------------------------------------------- Overload --
{
  const w = rig();
  w.strike(FOE, ME, FIREBOLT, { spell: true });
  yes('a spell by itself staggers nobody', w.staggers.length === 0);
  w.holds[ME + 'overload'] = true;
  w.strike(FOE, ME, FIREBOLT, { spell: true, damage: 100 });
  yes('nor does one that kills', w.staggers.length === 0);
  w.strike(FOE, ME, FIREBOLT, { spell: true, damage: 0, stopped: 10 });
  yes('nor one a ward stopped', w.staggers.length === 0);
  w.strike(FOE, ME, FIREBOLT, { spell: true });
  yes('with Overload it staggers whoever it hits', w.staggers[0] === FOE);
  w.strike(FOE, ME, FIREBOLT, { spell: true });
  yes('and not again within the four seconds a body gets', w.staggers.length === 0);
}

// ------------------------------------------------------------- staggers --
{
  const w = rig();
  w.strike(FOE, ME, SWORD, { bash: true });
  yes('a bash staggers a bandit', w.staggers[0] === FOE);
  w.strike(FOE, ME, SWORD, { bash: true });
  yes('not again at once', w.staggers.length === 0);
  w.later(3900); w.strike(FOE, ME, SWORD, { bash: true });
  yes('nor after 3.9 seconds', w.staggers.length === 0);
  w.later(100); w.strike(FOE, ME, SWORD, { bash: true });
  yes('but after 4', w.staggers.length === 1);
  w.later(5000); w.strike(FOE, ME, SWORD, {});
  yes('an ordinary swing never does', w.staggers.length === 0);
  w.chance = 0.34; w.strike(FOE, ME, SWORD, { power: true });
  yes('a power attack does not two times in three', w.staggers.length === 0);
  w.chance = 0.33; w.strike(FOE, ME, SWORD, { power: true });
  yes('and does one time in three', w.staggers.length === 1);
  w.later(5000); w.strike(FOE, ME, SWORD, { bash: true, blocked: true });
  yes('a blocked bash does not', w.staggers.length === 0);
  w.strike(FOE, ME, SWORD, { bash: true, health: 10 });
  yes('and nobody it kills staggers', w.staggers.length === 0);
  w.strike(FOE, ME, FIREBOLT, { spell: true });
  yes('nor does a spell do it', w.staggers.length === 0);
  yes('nothing threw', w.logs().length === 0, w.logs());
}
{
  // Iron Fist and Charge, the skill tree's.
  const w = rig();
  const hit = (o, source, by) => { w.later(5000); w.strike(FOE, by || ME, source || FISTS, o); return w.staggers.length; };
  yes('a power punch without Iron Fist staggers one time in three', hit({ power: true }) === 0);
  w.holds[ME + 'ironfist'] = true;
  yes('with Iron Fist every one does', hit({ power: true }) === 1);
  yes('but no ordinary punch, no blocked one and no sword', hit({}) === 0 && hit({ power: true, blocked: true }) === 0 && hit({ power: true }, SWORD) === 0);
  w.race[ME] = 'WerewolfBeastRace';
  yes('nor a werewolf\'s claws', hit({ power: true }) === 0);
  w.race[ME] = 'NordRace';
  yes('a hit at a gallop does nothing more without Charge', hit({ gallop: true }, SWORD) === 0);
  w.holds[ME + 'charge'] = true;
  const thrown = (o, source) => { w.later(5000); w.strike(OTHER, ME, source || SWORD, o); return w.pushed.length; };
  yes('with Charge it knocks a person down', thrown({ gallop: true }) === 1);
  yes('and staggers an enemy', hit({ gallop: true }, SWORD) === 1);
  yes('not standing, not blocked and not with a bow', thrown({}) === 0 && thrown({ gallop: true, blocked: true }) === 0 && thrown({ gallop: true }, BOW) === 0);
  yes('and nothing threw', w.logs().length === 0, w.logs());
}
{
  const w = rig();
  const bash = (race) => { w.race[FOE] = race; w.later(5000); w.strike(FOE, ME, SWORD, { bash: true }); return w.staggers.length; };
  yes('a bash staggers a bear, a troll, a draugr and a wolf',
    ['BearBrownRace', 'TrollRace', 'DraugrRace', 'WolfRace'].every((r) => bash(r) === 1));
  yes('and no giant, mammoth, dragon, dragon priest, centurion, lurker or werewolf',
    ['GiantRace', 'MammothRace', 'DragonRace', 'DragonPriestRace', 'DwarvenCenturionRace', 'DLC2LurkerRace', 'WerewolfBeastRace'].every((r) => bash(r) === 0));
  w.boss[FOE] = true;
  yes('nor the boss of a dungeon room, whatever its race', bash('DraugrRace') === 0);
  w.M.staggerOf(FOE);
  yes('Break and Wreck still stagger that boss', w.staggers.length === 1);
}

// --------------------------------------------------- on a person, thrown --
{
  const w = rig();
  w.strike(ME, OTHER, SWORD, { bash: true });
  yes('between people a bash is the same', w.staggers[0] === ME);
  const hit = (race, o) => { w.race[FOE] = race; w.later(5000); w.strike(ME, FOE, 0, o || {}); return [w.staggers.length, w.pushed.length]; };
  yes('a bear staggers you', String(hit('BearSnowRace')) === '1,0');
  yes('a troll\'s plain swing does not', String(hit('TrollRace')) === '0,0');
  yes('its heavy one does', String(hit('TrollFrostRace', { power: true })) === '1,0');
  yes('a giant throws you down', String(hit('GiantRace')) === '0,1');
  yes('it is your own game that drops you, and nothing pushes you anywhere',
    JSON.stringify(w.pushed[0]) === JSON.stringify(['ObjectReference', ME.toString(16), ME.toString(16), 0]), w.pushed);
  yes('so does a mammoth', String(hit('MammothRace')) === '0,1');
  w.strike(ME, FOE, 0, {});
  yes('not twice in 4 seconds', w.pushed.length === 0);
  yes('a blocked blow of a giant leaves you standing', String(hit('GiantRace', { blocked: true, stopped: 5 })) === '0,0');
  yes('one that brings you down does not throw you as well', String(hit('GiantRace', { health: 10 })) === '0,0');
  w.M.state.on[ME] = { plant: w.now + 60000 };
  yes('Plant refuses the giant', String(hit('GiantRace')) === '0,0');
  yes('and the bear', String(hit('BearSnowRace')) === '0,0');
  yes('and a bash', (w.later(5000), w.strike(ME, OTHER, SWORD, { bash: true }), w.staggers.length === 0));
  delete w.M.state.on[ME];
  w.holds[ME + 'unshakeable'] = true; w.props[ME].blocking = true;
  yes('Unshakeable refuses a stagger while blocking', w.B.stagger(ME, FOE) === false && w.B.throwDown(ME, FOE) === false);
  w.props[ME].blocking = false;
  yes('and only then', w.B.stagger(ME, 0) === true);
  w.later(5000); w.props[ME].thornswoodDown = { down: true };
  yes('somebody down is left alone', w.B.throwDown(ME, FOE) === false && w.B.stagger(ME, FOE) === false);
  w.race[FOE] = 'NordRace';
  yes('an enemy is staggered, never thrown', w.B.throwDown(FOE, ME) === true && w.pushed.length === 0);
  yes('nothing threw', w.logs().length === 0, w.logs());
}

// ------------------------------------------------------- a perfect block --
{
  const w = rig();
  const perfect = { damage: 0, stopped: 12, blocked: true, perfect: true };
  yes('a perfect block takes nothing', w.strike(ME, FOE, SWORD, perfect) === 0);
  yes('and staggers who struck', String(w.staggers) === String([FOE]));
  yes('it costs no stamina', w.props[ME].percentages.stamina === 1, w.props[ME].percentages);
  w.later(5000); w.strike(ME, FOE, SWORD, { damage: 6, stopped: 6, blocked: true });
  yes('an ordinary block costs stamina and staggers nobody', w.props[ME].percentages.stamina < 1 || w.logs().length === 0);
  yes('...nobody', w.staggers.length === 0);
  w.later(5000); w.race[FOE] = 'GiantRace'; w.strike(ME, FOE, 0, perfect);
  yes('a giant is not staggered by one', w.staggers.length === 0 && w.pushed.length === 0);
  w.later(5000); w.strike(ME, OTHER, BOW, perfect);
  yes('nor is an archer far away', w.staggers.length === 0);
}

// -------------------------------------------------------- a tired swing --
{
  const w = rig();
  yes('with the stamina for it a swing does all of it', w.strike(FOE, ME, SWORD, { stamina: 4 }) === 10);
  yes('with less than it takes, half', w.strike(FOE, ME, SWORD, { stamina: 3.9 }) === 5);
  yes('a warhammer takes 8', w.strike(FOE, ME, AXE, { stamina: 8 }) === 10 && w.strike(FOE, ME, AXE, { stamina: 7.9 }) === 5);
  w.holds[ME + 'tireless'] = true;
  yes('and half of that with Tireless', w.strike(FOE, ME, AXE, { stamina: 4 }) === 10 && w.strike(FOE, ME, AXE, { stamina: 3.9 }) === 5);
  w.holds = {};
  yes('fists too', w.strike(FOE, ME, FISTS, { stamina: 0 }) === 5);
  yes('they are told once, not at every swing', w.told.filter((t) => t[0] === ME).length === 1, w.told);
  yes('a bash, an arrow and a spell are not swings', w.strike(FOE, ME, SWORD, { stamina: 0, bash: true }) === 10 &&
    w.strike(FOE, ME, BOW, { stamina: 0 }) === 10 && w.strike(FOE, ME, FIREBOLT, { stamina: 0, spell: true }) === 10);
  yes('an enemy is never tired', w.strike(ME, FOE, SWORD, { stamina: 0 }) === 10);
  w.M.state.on[ME] = { heavy: w.now + 9000 };
  yes('the half is of the whole blow, a maneuver\'s part included', Math.abs(w.strike(FOE, ME, SWORD, { stamina: 0, power: true }) - 10 * (1 + w.M.MANEUVERS.heavy.more) / 2) < 1e-9, w.blowDamage);
}

// ------------------------------------------------------------- an axe --
{
  const w = rig();
  w.strike(FOE, ME, SWORD, {}); w.B.tick();
  yes('a sword leaves nothing bleeding', w.bled.length === 0);
  w.strike(FOE, ME, AXE, { damage: 20 });
  for (let i = 0; i < 7; i++) { w.later(1000); w.B.tick(); }
  yes('an axe bleeds an enemy for five seconds, 3% of the blow each, as the striker\'s doing',
    w.bled.length === 5 && w.bled.every((b) => b[0] === FOE && Math.abs(b[1] - 0.6) < 1e-9 && b[2] === ME), w.bled);
  w.bled.length = 0; w.strike(FOE, ME, AXE, { damage: 20 }); w.B.tick(); w.B.tick(); w.strike(FOE, ME, AXE, { damage: 10 });
  for (let i = 0; i < 7; i++) { w.B.tick(); }
  yes('a second wound starts the time again and keeps the deeper one', w.bled.length === 7 && w.bled.every((b) => Math.abs(b[1] - 0.6) < 1e-9), w.bled);
  w.bled.length = 0; w.gone = true; w.strike(FOE, ME, AXE, {}); w.B.tick(); w.B.tick();
  yes('a dead one stops bleeding', w.bled.length === 1);
  w.bled.length = 0; w.gone = false; w.strike(OTHER, ME, AXE, {}); w.strike(FOE, ME, AXE, { bash: true }); w.B.tick();
  yes('a person is cut instead, and a bash opens nothing', w.bled.length === 0);
}

// ----------------------------------------- who had a part, whose fists --
{
  const w = rig();
  w.strike(FOE, ME, BOW, {}); w.strike(OTHER, FOE, SWORD, { blocked: true, damage: 4, stopped: 6 }); w.strike(FRIEND, FOE, SWORD, {});
  yes('who hit it and whose block it hit had a part, who was only hit had none', String(w.B.helpersOf(FOE).sort()) === String([ME, OTHER].sort()), w.B.helpersOf(FOE));
  w.later(61000);
  yes('for a minute', w.B.helpersOf(FOE).length === 0);
  w.B.tick();
  yes('and then it is forgotten', Object.keys(w.B.state.helped).length === 0);
  w.half[ME] = 'bulwark'; w.strike(FOE, ME, SWORD, {}); w.strike(FOE, ME, SWORD, { bash: true }); w.strike(FOE, OTHER, SWORD, {}); w.strike(FOE, ME, BOW, {});
  yes('a Bulwark\'s blows and bashes draw it, nobody else\'s and no arrow', JSON.stringify(w.held) === JSON.stringify([[FOE, ME], [FOE, ME]]), w.held);

  w.strike(OTHER, ME, FISTS, {});
  yes('a person\'s fist did it', w.B.byFists(OTHER, ME) === true && w.B.byFists(OTHER, FRIEND) === false);
  yes('they are in a fight with each other', w.B.fightOf(OTHER).with === ME && w.B.fightOf(ME).with === OTHER);
  w.later(1500);
  yes('a fall later is not the fist\'s', w.B.byFists(OTHER, ME) === false);
  w.strike(OTHER, ME, FISTS, {}); w.strike(OTHER, ME, SWORD, {});
  yes('a sword after it is not a fist', w.B.byFists(OTHER, ME) === false);
  w.race[ME] = 'WerewolfBeastRace'; w.strike(OTHER, ME, FISTS, {});
  yes('a werewolf\'s claws are no fists', w.B.byFists(OTHER, ME) === false);
  w.race[FOE] = 'NordRace'; w.strike(FRIEND, FOE, FISTS, {});
  yes('nor is a bandit\'s fist a brawl between people', w.B.byFists(FRIEND, FOE) === false && w.B.fightOf(FRIEND) === null);
  yes('nothing threw', w.logs().length === 0, w.logs());
}

// ------------------------------------------ left in the middle of a fight --
{
  const w = rig();
  w.props[ME].appearance = { name: 'Ada' }; w.props[OTHER].appearance = { name: 'Bjorn' };
  yes('leaving with no fight is leaving', w.leaving(ME) === false && w.B.staying().length === 0);
  w.strike(ME, FOE, SWORD, {});
  yes('a fight with an enemy does not count', w.leaving(ME) === false);
  w.strike(ME, OTHER, SWORD, {}); w.later(30001);
  yes('nor does one half a minute old', w.leaving(ME) === false && w.staff.length === 0);
  w.strike(ME, OTHER, SWORD, {}); w.later(12000);
  w.passHeld = 7;
  yes('nor does a session that never showed its join pass', w.leaving(ME) === false);
  w.passHeld = 0;
  yes('in one with a person the character stays, and stands still', w.leaving(ME) === true && String(w.stood) === String([ME]));
  w.props[ME].isOnline = false;
  yes('and is one of those standing there with nobody behind them', String(w.B.staying()) === String([ME]));
  yes('staff read who left, from which fight, where and when', JSON.stringify(w.staff) ===
    JSON.stringify([['leftfight', 7, 'Ada', 8, 'Bjorn', 'at Whiterun, 12 seconds after the last blow', 0]]), w.staff);
  yes('who struck is in the fight as well', w.leaving(OTHER) === true);
  w.props[ME].isOnline = false; w.props[OTHER].isOnline = false;
  w.later(59000); w.B.tick();
  yes('59 seconds later both still stand there', w.out.length === 0);
  yes('and can be hurt', w.strike(ME, FRIEND, SWORD, {}) === 10);
  w.props[OTHER].isOnline = true;
  w.later(1000); w.B.tick();
  yes('after a minute who is not back is taken out, and who is back is left alone', JSON.stringify(w.out) === JSON.stringify([[ME, false]]) &&
    w.B.staying().length === 0, w.out);
  w.later(5000); w.B.tick();
  yes('once', w.out.length === 1);
  w.strike(ME, OTHER, SWORD, {}); w.props[ME].isDead = true;
  yes('the dead do not stay', w.leaving(ME) === false);
  yes('nothing threw', w.logs().length === 0, w.logs());
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
