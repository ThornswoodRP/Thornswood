// test-10552-npc-fight-world.js
//
//     node game/tests/test-10552-npc-fight-world.js
//
// #10552: what an enemy's fight asks the rest of the server
// (game/gamemode/npc-fight-world.ts). Runs that block out of the built
// game/gamemode.js, with the real mp.onRespawn and the real switchOff and
// wake of dungeon-rest.ts, against a small world, and checks:
//
//   the light somebody is in: day and night by the UTC hour, a room's ambient
//   colour, its lighting template's where the record takes that, a place whose
//   lamps are out, and a torch;
//   that one that ran away is off and dead with nobody as its killer, is on
//   again when it comes back, and is not kept off by its dungeon's rest;
//   that one a boss raises stands up at half its health though its dungeon
//   keeps its dead down, and its body's loot is not cleared for it;
//   that everything another block answers may be missing.
//
// What the runtime does with the answers is in test-npc-shared-runtime.js.
'use strict';

const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why === undefined ? '' : '\n      ' + JSON.stringify(why))); }
}

const built = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8').replace(/\r\n/g, '\n');
function cut(from, to) {
  const at = built.indexOf(from), end = built.indexOf(to, at);
  if (at < 0 || end < 0) throw new Error('not in the built gamemode: ' + from);
  return built.slice(at, end + to.length);
}
const BLOCK = cut('// ==== thornswood npc fight world ====', '// ==== end thornswood npc fight world ====');
const RESPAWN = cut("mp.onRespawn = guard('onRespawn', ", '\n});\n');
const SWITCH = cut('  function switchOff(place, bodies) {', '\n  }\n') + cut('  function wake(place, now) {', '\n  }\n') + cut('  function puzzlesBack(place, s) {', '\n  }\n');

const TORCH = 0x1d4ec, SWORD = 0x12eb7, ROOM = '165a8:Skyrim.esm', WORLD = '3c:Skyrim.esm';
function world() {
  const props = new Map(), records = new Map(), events = [], loot = {cleared:[]};
  const key = (id, name) => id + ':' + name;
  const g = {__thornswoodNeeds:{NEEDS:{weather:{nightFrom:20, nightUntil:6}}}, __thornswoodDungeonLoot:{onStand:id => loot.cleared.push(id), opened() {}}};
  const mp = standInEngine({
    get:(id, name) => props.get(key(id, name)),
    set(id, name, value) {
      if (name === 'isDead' && value === false && props.get(key(id, name)) === true) {
        // MpActor::Respawn: the event first, and false from it keeps the body.
        if (mp.onRespawn(id) === false) return;
        props.set(key(id, 'percentages'), {health:1, magicka:1, stamina:1});
      }
      if (name === 'isDead' && value === true) events.push({died:id, off:props.get(key(id, 'isDisabled'))});
      props.set(key(id, name), value);
    },
    getIdFromDesc:desc => parseInt(desc, 16), getDescFromId:id => id.toString(16) + ':Skyrim.esm',
    callPapyrusFunction:(kind, cls, name, self) => props.get(key(parseInt(self.desc, 16), 'sneaking')) === true,
    lookupEspmRecordById:id => records.has(id) ? {record:records.get(id), toGlobalRecordId:local => local} : {record:undefined}
  });
  const clock = {now:Date.UTC(2026, 11, 28, 12)};
  const FakeDate = {now:() => clock.now};
  const names = ['globalThis', 'mp', 'WORLDSPACES', 'Date', 'guard', 'log', 'isTemporarySpawn', 'removeSpawned', 'setTimeout'];
  const values = [g, mp, new Set([WORLD]), FakeDate, (name, fn) => fn, () => {}, () => false, () => {}, () => {}];
  new Function(...names, BLOCK + '\n' + RESPAWN)(...values);
  // The two functions of the dungeons' rest, with what they reach in its block.
  const rest = new Function('g', 'mp', 'eachFighter', 'MARK', 'stateOf', 'legendDone', 'loot', 'save', 'forgetPaid', 'dlog', 'SETTINGS', 'roomsBack',
    SWITCH + '\nreturn {switchOff:switchOff, wake:wake};')(g, mp, (rooms, fn) => fn(7, {cell:ROOM, pos:[1,2,3]}), 'private.thornswoodDungeonRested',
    () => ({}), () => false, () => g.__thornswoodDungeonLoot, () => {}, () => {}, () => {}, {activeMs:1}, () => true);
  return {props, records, events, loot, g, mp, clock, rest, fight:g.__thornswoodNpcFight, put:(id, o) => Object.keys(o).forEach(n => props.set(key(id, n), o[n]))};
}
const colour = (r, g, b, inherits, size = 92) => {const d = Buffer.alloc(size); d[0] = r; d[1] = g; d[2] = b; if (size >= 92) d.writeUInt32LE(inherits || 0, 88); return d;};
const id4 = v => {const d = Buffer.alloc(4); d.writeUInt32LE(v); return d;};
const near = (a, b) => Math.abs(a-b) < 0.001;

{
  const w = world(), lightOf = () => w.fight.options.stealth(100).light;
  w.put(100, {worldOrCellDesc:WORLD});
  yes('at noon out of doors somebody is in full light', lightOf() === 1, lightOf());
  w.clock.now = Date.UTC(2026, 11, 28, 23);
  yes('at night they are seen from six tenths as far', lightOf() === 0.6, lightOf());
  w.clock.now = Date.UTC(2026, 11, 28, 5, 59);
  yes('and until the morning', lightOf() === 0.6, lightOf());
  w.records.set(TORCH, {type:'LIGH', fields:[]}); w.records.set(SWORD, {type:'WEAP', fields:[]});
  w.put(100, {equipment:{inv:{entries:[{baseId:TORCH, count:1}]}}});
  yes('a torch in the bag lights nothing', lightOf() === 0.6, lightOf());
  w.put(100, {equipment:{inv:{entries:[{baseId:SWORD, count:1, worn:true}, {baseId:TORCH, count:1, wornLeft:true}]}}});
  yes('a torch in the hand does', lightOf() === 1, lightOf());
}
{
  const at = (fields, template) => {
    const w = world();
    w.put(100, {worldOrCellDesc:ROOM});
    w.records.set(0x165a8, {type:'CELL', fields}); if (template) w.records.set(0x300e2, {type:'LGTM', fields:[{type:'DATA', data:template}]});
    return w.fight.options.stealth(100).light;
  };
  yes('a lit room is full light', at([{type:'XCLL', data:colour(80, 80, 80)}]) === 1);
  yes('a dim one less', near(at([{type:'XCLL', data:colour(35, 35, 35)}]), 0.857), at([{type:'XCLL', data:colour(35, 35, 35)}]));
  yes('a black one half, no less', at([{type:'XCLL', data:colour(0, 0, 0)}]) === 0.5);
  yes('a room that takes its template\'s ambient colour has that light',
    at([{type:'XCLL', data:colour(0, 0, 0, 1)}, {type:'LTMP', data:id4(0x300e2)}], colour(90, 90, 90)) === 1);
  yes('and one that names a template and keeps its own colour has its own',
    at([{type:'XCLL', data:colour(0, 0, 0, 2)}, {type:'LTMP', data:id4(0x300e2)}], colour(90, 90, 90)) === 0.5);
  yes('a room with only a template has the template\'s', at([{type:'LTMP', data:id4(0x300e2)}], colour(0, 0, 0)) === 0.5);
  yes('and a room that says nothing is lit', at([]) === 1);
  const w = world();
  w.put(100, {worldOrCellDesc:ROOM}); w.records.set(0x165a8, {type:'CELL', fields:[{type:'XCLL', data:colour(80, 80, 80)}]});
  w.g.__thornswoodDungeonOmens = {isDark:cell => cell === ROOM, bossOf:id => id === 9 && 8};
  yes('a place whose lamps are all out is dark', w.fight.options.stealth(100).light === 0.5);
  yes('and the omen\'s second boss is a boss', w.fight.options.bossToo(9) && !w.fight.options.bossToo(8));
}
{
  const w = world();
  w.put(100, {worldOrCellDesc:WORLD, valueAdds:{SneakMod:40}});
  yes('points in Sneak do nothing upright', w.fight.options.stealth(100).ease === 1);
  w.put(100, {sneaking:true});
  yes('and shorten sight and hearing crouched', near(w.fight.options.stealth(100).ease, 0.6));
  yes('with no perk their steps are heard', w.fight.options.stealth(100).quiet === false);
  w.g.__thornswoodPerks = {holds:(id, key) => id === 100 && key === 'lightstep'};
  yes('Light Step makes no sound crouched', w.fight.options.stealth(100).quiet === true);
  w.put(100, {sneaking:false});
  yes('and is nothing upright', w.fight.options.stealth(100).quiet === false);
  w.put(100, {sneaking:true});
}
{
  const w = world();
  w.put(7, {isDead:false, isDisabled:false});
  w.fight.options.gone(7);
  yes('one that got away dies after it is off, so no game sees it fall', w.events.length === 1 && w.events[0].off === true, w.events);
  yes('and is marked', w.fight.isGone(7));
  w.mp.set(7, 'isDead', false);
  yes('when its time comes it stands, on again', w.mp.get(7, 'isDead') === false && w.mp.get(7, 'isDisabled') === false && !w.fight.isGone(7));
  yes('with its body\'s loot let go as any other\'s', w.loot.cleared.join() === '7');
}
{
  const w = world(), place = {rooms:{}};
  w.put(7, {isDead:false, isDisabled:false});
  w.fight.options.gone(7);
  w.rest.switchOff(place);
  w.rest.wake(place, 0);
  yes('one that got away is back when its dungeon opens again', w.mp.get(7, 'isDead') === false && w.mp.get(7, 'isDisabled') === false);
  w.put(7, {isDisabled:true});
  w.rest.switchOff(place); w.rest.wake(place, 0);
  yes('and one that was off before for another reason stays off', w.mp.get(7, 'isDisabled') === true);
}
{
  const w = world();
  w.g.__thornswoodDungeonRest = {holdsDown:() => true};
  w.put(7, {isDead:true, isDisabled:false});
  w.mp.set(7, 'isDead', false);
  yes('a dungeon keeps its dead down', w.mp.get(7, 'isDead') === true);
  yes('and its boss raises one all the same', w.fight.options.raise(7) === true && w.mp.get(7, 'isDead') === false);
  yes('at half its health', w.mp.get(7, 'percentages').health === 0.5, w.mp.get(7, 'percentages'));
  yes('its body\'s loot kept, so nothing is found on it twice', w.loot.cleared.length === 0);
  yes('and nobody else is let up by it', !w.fight.isRaising(7));
}
{
  const w = world(), o = w.fight.options;
  yes('without the combat, omen and magic blocks nothing is thrown, cast, held or hidden',
    o.throwDown(1, 2) === false && o.bossToo(1) === false && o.casting.rangeOf(1) === 0 && o.casting.act(1, 2, {}) === 0 &&
    o.heldBy(1) === '' && o.heldFrom(1) === 0 && o.unseen(1) === false && o.sight(1) === 1);
  const asked = [];
  w.g.__thornswoodBlows = {throwDown:(id, by) => {asked.push([id, by]); return true;}};
  w.g.__thornswoodNpcMagic = {rangeOf:() => 900, act:() => 1500, heldBy:() => 'fear', heldFrom:() => 100, unseen:() => true, sight:() => 0.8};
  yes('and with them they are asked', o.throwDown(1, 2) && asked[0].join() === '1,2' && o.casting.rangeOf(1) === 900 && o.casting.act(1, 2, {}) === 1500 &&
    o.heldBy(1) === 'fear' && o.heldFrom(1) === 100 && o.unseen(1) && o.sight(1) === 0.8);
  yes('without the social block nobody is in a party', o.party(100, 101) === false);
  w.g.__thornswoodSocial = {profileOf:id => id === 103 ? 0 : id-90, partyOf:pid => pid === 10 || pid === 11 ? {members:[10, 11]} : null};
  yes('two of one party are, and nobody else', o.party(100, 101) && !o.party(100, 102) && !o.party(102, 100) && !o.party(100, 103) && !o.party(103, 100));
  yes('a Bulwark\'s blow with no runtime holds nobody', w.g.__thornswoodNpcHold.hit(1, 100) === false);
  w.g.__thornswoodNpcRuntime = {hold:(npc, person) => npc === 1 && person === 100};
  yes('and with one, the enemy it struck', w.g.__thornswoodNpcHold.hit(1, 100) === true);
}
{
  const order = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'order.json'), 'utf8')).parts;
  yes('the block is there before the start that reads it', order.indexOf('npc-fight-world.ts') >= 0 && order.indexOf('npc-fight-world.ts') < order.indexOf('npc-server-startup.ts'));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
