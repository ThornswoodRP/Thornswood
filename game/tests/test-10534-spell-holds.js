// test-10534-spell-holds.js
//
//     node game/tests/test-10534-spell-holds.js
//
// #10534: Calm, Fear, Frenzy and Paralyze did nothing on the server. The
// engine keeps what holds somebody and asks the gamemode how long it may
// (mp.onSpellHold, game/gamemode/spell-holds.ts). This runs that block with a
// fake engine and checks Patrick's answers of 27 Dec 2026: a person is held
// still for 3 seconds and is then safe for 30, an enemy's spell holds a person
// for 2, a boss is held for 1, and calm, fear and frenzy fail on bosses,
// giants, mammoths and dragons and only tell a person how it feels. Then what
// the NPC runtime asks, what the screen shows, and the staff numbers.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { stripTypeScriptTypes } = require('module');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why === undefined ? '' : '\n      ' + JSON.stringify(why))); }
}

const source = stripTypeScriptTypes(read('game', 'gamemode', 'spell-holds.ts'));
const PEOPLE = { 0xff000030: 7, 0xff000031: 8 };
const MAGE = 0xff000030, OTHER = 0xff000031, WOLF = 0x100, BOSS = 0x101, GIANT = 0x102, PRIEST = 0x103, ENEMY_MAGE = 0x104, RUN_BOSS = 0x105;
const RACE = { [WOLF]: 'WolfRace', [BOSS]: 'NordRace', [GIANT]: 'GiantRace', [PRIEST]: 'DragonPriestRace', [ENEMY_MAGE]: 'BretonRace', [RUN_BOSS]: 'DraugrRace' };
const PARALYZE = 0x5ad5f, FEAR = 0x4deea, TURN = 0x5dd5d;

function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; }
function effect(archetype) { const b = Buffer.alloc(0x98); b.writeUInt32LE(archetype, 0x40); return { type: 'MGEF', fields: [{ type: 'DATA', data: b }] }; }
const spell = (id) => ({ type: 'SPEL', fields: [{ type: 'EFID', data: u32(id) }] });
const RECORDS = { [FEAR]: spell(0x1ea77), 0x1ea77: effect(7), [TURN]: spell(0x5dd5b), 0x5dd5b: effect(24), [PARALYZE]: spell(0x73f30), 0x73f30: effect(21) };

function world(magic) {
  let clock = 1000000, asked = null, interval = null, online = Object.keys(PEOPLE).map(Number);
  const props = new Map(), said = [], held = new Map(), logs = [];
  const mp = standInEngine({
    get(id, prop) {
      if (id === 0 && prop === 'onlinePlayers') { return online.slice(); }
      if (prop === 'profileId') { return PEOPLE[id] || -1; }
      if (prop === 'worldOrCellDesc') { return '15255:Skyrim.esm'; }
      if (prop === 'mark') { return id === RUN_BOSS ? { runId: 'r1', slotId: 'p2' } : null; }
      return props.get(id + ':' + prop);
    },
    set(id, prop, value) {
      if (prop === 'spellHoldSeconds') { asked = value; return; }
      props.set(id + ':' + prop, value);
    },
    getDescFromId: id => id.toString(16) + ':Skyrim.esm',
    getNpcAIState: id => ({ id, spellHold: '', spellHoldFrom: 0, ...(held.get(id) || {}) }),
    lookupEspmRecordById: id => ({ record: RECORDS[id] || null, toGlobalRecordId: local => local })
  });
  const ctx = {
    mp, Map, Math, Number, String, JSON, Date: { now: () => clock }, console,
    guard: (name, fn) => fn, log: text => logs.push(text),
    say: (id, text) => said.push([id, text]),
    raceEdidOf: id => RACE[id] || '',
    setInterval: fn => { interval = fn; return 1; }, clearInterval() {}
  };
  ctx.globalThis = ctx;
  if (magic) { ctx.__thornswoodProgression = { TUNING: { magic } }; }
  ctx.__thornswoodDungeonLoot = { bossesIn: cell => cell === '15255:Skyrim.esm' ? ['101:skyrim.esm'] : [] };
  ctx.__thornswoodDungeons = { ACTOR_MARK: 'mark', engine: { runs: new Map([['d', { id: 'r1',
    definition: { slots: [{ id: 'p1', role: 'normal' }, { id: 'p2', role: 'boss' }] } }]]) } };
  vm.createContext(ctx);
  vm.runInContext(source, ctx);
  return {
    ctx, props, said, held,
    // What the engine does: asks, then holds them for what it was told.
    cast(target, causer, kind, seconds, source) {
      asked = null;
      mp.onSpellHold(target, causer, kind, seconds, source || 0);
      const lasts = asked === null ? seconds : asked;
      if (lasts > 0) { held.set(target, { spellHold: kind, spellHoldFrom: causer }); }
      return lasts;
    },
    shows: id => (props.get(id + ':thornswoodSpellFeel') || {}).text || '',
    npc: ctx.__thornswoodNpcMagic,
    leave(id) { online = online.filter(o => o !== id); },
    tick(ms) { clock += ms; interval(); }
  };
}

{
  const w = world();
  yes('a person is held still for 3 seconds of Paralyze\'s ten', w.cast(OTHER, MAGE, 'frozen', 10, PARALYZE) === 3);
  yes('and reads it, on their screen and in their chat', w.shows(OTHER) === "You can't move." &&
    w.said.length === 1 && w.said[0][0] === OTHER, w.said);
  w.held.delete(OTHER);
  w.tick(3000);
  yes('the line goes when the hold does', w.shows(OTHER) === '');
  w.tick(29000);
  yes('nobody holds them still again for 30 seconds, and whoever tries is told',
    w.cast(OTHER, MAGE, 'frozen', 10, PARALYZE) === 0 && w.said[w.said.length - 1][0] === MAGE, w.said);
  w.tick(1001);
  yes('after that somebody can', w.cast(OTHER, MAGE, 'frozen', 10, PARALYZE) === 3);
  yes('a shorter spell keeps its own time', world().cast(OTHER, MAGE, 'frozen', 1, PARALYZE) === 1);
  yes('an enemy\'s spell holds a person for 2', world().cast(OTHER, ENEMY_MAGE, 'frozen', 10, PARALYZE) === 2);
}
{
  const w = world();
  yes('fear lasts a person as long as the spell says', w.cast(OTHER, MAGE, 'fear', 30, FEAR) === 30);
  yes('they read how it feels', /^A terror you can't explain/.test(w.shows(OTHER)));
  yes('a calm after it changes the line', w.cast(OTHER, MAGE, 'calm', 30, FEAR) === 30 && /^A calm/.test(w.shows(OTHER)));
  w.held.delete(OTHER);
  w.tick(1000);
  yes('a blow that ends the calm takes the line away', w.shows(OTHER) === '');
  yes('Turn Undead does nothing to a person, and whoever cast it is told',
    w.cast(OTHER, MAGE, 'fear', 30, TURN) === 0 && w.said[w.said.length - 1][0] === MAGE && w.shows(OTHER) === '');
  const s = w.said.length;
  yes('courage is not a line', w.cast(OTHER, MAGE, 'rally', 60) === 60 && w.said.length === s);
}
{
  const w = world();
  yes('an enemy is held as long as the spell says', w.cast(WOLF, MAGE, 'frozen', 10, PARALYZE) === 10 && w.cast(WOLF, MAGE, 'fear', 30, FEAR) === 30);
  yes('and is told nothing', w.said.length === 0 && !w.props.has(WOLF + ':thornswoodSpellFeel'));
  yes('the NPC runtime hears by what and by whom', w.npc.heldBy(WOLF) === 'fear' && w.npc.heldFrom(WOLF) === MAGE);
  yes('and nothing of one nobody cast at', w.npc.heldBy(GIANT) === '' && w.npc.heldFrom(GIANT) === 0);
  w.held.delete(WOLF);
  yes('nor of one the engine let go', w.npc.heldBy(WOLF) === '');
  yes('all five things the NPC runtime asks are answered',
    ['rangeOf', 'act', 'heldBy', 'heldFrom', 'unseen'].every(k => typeof w.npc[k] === 'function') &&
    w.npc.rangeOf(WOLF) === 0 && w.npc.act(WOLF, MAGE, {}) === 0 && w.npc.unseen(MAGE) === false);
}
[['the boss of a room', BOSS], ['the boss of a built dungeon\'s run', RUN_BOSS], ['a dragon priest', PRIEST], ['a giant', GIANT]].forEach(([what, id]) => {
  const w = world();
  yes(what + ' is held still for a second', w.cast(id, MAGE, 'frozen', 10, PARALYZE) === 1);
  yes('  and calm, fear and frenzy fail on it', ['calm', 'fear', 'frenzy'].every(k => w.cast(id, MAGE, k, 30, FEAR) === 0));
  yes('  and whoever cast one is told', w.said.length === 3 && w.said.every(s => s[0] === MAGE), w.said);
});
{
  // Rooted, blinded and commanded (#10588).
  const w = world();
  yes('a person\'s feet are held as long as Paralyze holds them, and then not for 30 seconds',
    w.cast(OTHER, MAGE, 'rooted', 15) === 3 && w.shows(OTHER) === "Your feet won't move." && w.cast(OTHER, MAGE, 'frozen', 10, PARALYZE) === 0);
  yes('blinded or commanded, a person reads how it feels', world().cast(OTHER, MAGE, 'blind', 10) === 10 &&
    ['blind', 'command'].every(k => { const o = world(); o.cast(OTHER, MAGE, k, 10); return o.shows(OTHER) !== ''; }));
  yes('neither works on a boss, whose feet are held for a second',
    ['blind', 'command'].every(k => w.cast(BOSS, MAGE, k, 10) === 0) && w.cast(BOSS, MAGE, 'rooted', 15) === 1);
  const heard = kind => { const o = world(); o.cast(WOLF, MAGE, kind, 10); return o.npc.heldBy(WOLF); };
  yes('a blinded enemy runs, a commanded one is commanded and a rooted one fights on',
    heard('blind') === 'fear' && heard('command') === 'command' && heard('rooted') === '');
  const o = world(), ended = [];
  o.ctx.mp.endSpellHold = (id, kind) => { ended.push([id, kind]); o.held.delete(id); };
  o.cast(WOLF, MAGE, 'command', 60);
  o.tick(1000);
  yes('a commanded enemy stays commanded while whoever did it is here', ended.length === 0 && o.npc.heldBy(WOLF) === 'command');
  o.leave(MAGE);
  o.tick(1000);
  yes('and is free within a second of them leaving', JSON.stringify(ended) === JSON.stringify([[WOLF, 'command']]) && o.npc.heldBy(WOLF) === '');
}
{
  // The races as the load order names them.
  const names = Object.values(JSON.parse(read('game', 'gamemode-tables', 'RACES.json')).items).map(r => String(r.e || ''));
  const big = new RegExp(/var TOO_BIG = \/(.+)\/i;/.exec(source)[1], 'i');
  const hit = names.filter(n => big.test(n));
  yes('giants, mammoths and dragons are the too big ones', ['DragonRace', 'GiantRace', 'MammothRace', 'UndeadDragonRace'].every(n => hit.includes(n)), hit);
  yes('and a mudcrab, a spider or a person is not', !hit.some(n => /crab|spider|nord|breton|orc|priest/i.test(n)), hit);
}
{
  const w = world({ freezePerson: 5, freezeSafe: 10, freezeByEnemy: 0, freezeBoss: 2 });
  yes('the numbers staff set are the ones used', w.cast(OTHER, MAGE, 'frozen', 10, PARALYZE) === 5 &&
    w.cast(MAGE, ENEMY_MAGE, 'frozen', 10, PARALYZE) === 0 && w.cast(BOSS, MAGE, 'frozen', 10, PARALYZE) === 2);
  const page = read('game', 'ui', 'thornswood-menu-rule-tables.js'), menu = read('game', 'gamemode', 'server-menu.ts');
  yes('each is on the XP tab and in the progression block',
    ['freezePerson', 'freezeSafe', 'freezeByEnemy', 'freezeBoss', 'enemyFreezeEvery'].every(k => page.includes("'magic." + k + "'") && menu.includes("'" + k + "'")) &&
    /magic: \{ freezePerson: 3, freezeSafe: 30, freezeByEnemy: 2, freezeBoss: 1, enemyFreezeEvery: 20 \}/.test(read('game', 'gamemode', 'progression.ts')));
}
{
  // A ward that a spell came at (#10535).
  const w = world(), staggered = [];
  w.ctx.__thornswoodBlows = { stagger: (id, by) => staggered.push([id, by]) };
  w.ctx.mp.onWardHit(OTHER, MAGE, PARALYZE, 25, 25);
  yes('a ward that holds staggers nobody', staggered.length === 0 && w.said.length === 0);
  w.ctx.mp.onWardHit(OTHER, MAGE, PARALYZE, 25, 0);
  yes('a broken one staggers whoever held it, and they are told', staggered.length === 1 && staggered[0][0] === OTHER &&
    staggered[0][1] === MAGE && w.said.length === 1 && w.said[0][0] === OTHER, [staggered, w.said]);
  w.ctx.mp.onWardHit(WOLF, MAGE, PARALYZE, 25, 0);
  yes('an enemy\'s too', staggered.length === 2 && staggered[1][0] === WOLF && w.said.length === 1);
  const value = w.props.get(OTHER + ':thornswoodWardBroke'), state = {};
  let ended = 0;
  const frame = v => new Function('ctx', w.ctx.__thornswoodSpellHolds.wardScript())({ value: v, state,
    sp: { Game: { getPlayer: () => ({ interruptCast: () => { ended++; } }) }, printConsole: t => { throw new Error(t); } } });
  frame(undefined); frame(value); frame(value);
  yes('and their own game ends the cast, once', ended === 1);
  frame({ at: value.at + 1 });
  yes('the next broken one ends the next cast', ended === 2);
}
{
  // Somebody a spell or a potion hides (#10550).
  const w = world(), hidden = new Set(), ended = [];
  w.ctx.mp.isActorInvisible = id => hidden.has(id);
  w.ctx.mp.endSpellHold = (id, kind) => { ended.push([id, kind]); hidden.delete(id); };
  yes('Invisibility lasts what the spell says, on a person and a boss', w.cast(MAGE, MAGE, 'invisible', 30) === 30 &&
    w.cast(BOSS, BOSS, 'invisible', 30) === 30 && w.said.length === 0);
  yes('and no enemy is told of somebody who can be seen', w.npc.unseen(MAGE) === false);
  hidden.add(MAGE);
  yes('nor of somebody who can\'t', w.npc.unseen(MAGE) === true);
  const blind = new Map([['d' + WOLF, 100], ['d' + BOSS, 900]]);
  w.ctx.mp.getDescFromId = id => 'd' + id;
  w.ctx.mp.callPapyrusFunction = (how, type, name, self, args) =>
    type === 'Actor' && name === 'GetActorValue' && args[0] === 'Blindness' ? blind.get(self.desc) || 0 : null;
  yes('Crying Eye and Elevram\'s Sty take a fifth of an enemy\'s sight', w.npc.sight(WOLF) === 0.8);
  yes('no enemy sees less than nothing', w.npc.sight(BOSS) === 0);
  yes('and one nobody blinded sees as far as ever', w.npc.sight(MAGE) === 1);
  w.ctx.__thornswoodSpellHolds.spoke([8]);
  yes('somebody else speaking changes nothing', ended.length === 0);
  w.tick(1000);
  yes('nothing is said while it lasts', w.said.length === 0);
  w.ctx.__thornswoodSpellHolds.spoke([8, 7]);
  yes('their own word ends it', ended.length === 1 && ended[0][0] === MAGE && ended[0][1] === 'invisible', ended);
  w.tick(1000); w.tick(1000);
  yes('and they read once that they can be seen', w.said.length === 1 && w.said[0][0] === MAGE &&
    w.said[0][1] === 'You can be seen again.', w.said);
  w.ctx.__thornswoodSpellHolds.spoke([7]);
  yes('a word later ends nothing more', ended.length === 1);
}
{
  // The line on the screen, run as each game runs it, every frame.
  let now = 5000;
  const ran = [], state = {};
  const frame = value => new Function('ctx', 'Date', world().ctx.__thornswoodSpellHolds.ownerScript())(
    { value, state, sp: { browser: { executeJavaScript: js => ran.push(js) }, printConsole: t => ran.push('ERROR ' + t) } }, { now: () => now });
  const v = { text: "You can't move.", seconds: 3, at: 1 };
  frame(v); frame(v);
  yes('the screen is written once, not every frame', ran.length === 1 && ran[0].includes("You can't move."), ran);
  let el = null;
  const page = { document: { getElementById: () => el, createElement: () => ({ style: {} }), body: { appendChild(d) { el = d; } } } };
  vm.runInNewContext(ran[0], page);
  yes('and shows the words, sized by the screen', el && el.textContent === "You can't move." && /--p/.test(el.style.cssText), el);
  now += 3000;
  frame(v);
  vm.runInNewContext(ran[1], page);
  yes('it goes by itself when the time is up', ran.length === 2 && el.textContent === '');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
