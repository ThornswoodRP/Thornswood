// test-10522-npc-leave-downed.js
//
//     node game/tests/test-10522-npc-leave-downed.js
//
// #10522: on Main on 24 Dec two server NPCs put a person down and went on
// swinging at them, 36 blows in 20 seconds. A person whose health would reach
// nothing goes down instead of dying, so the engine's isDead never names them;
// the down is the thornswoodDown property injury-and-disease.ts keeps. The NPC
// runtime now reads it: a downed person is a lost target, and no NPC picks one
// as a new target.
//
// This takes downOf() and lostTarget() out of game/gamemode/npc-server-runtime.ts
// and runs them over states shaped as getNpcAIState gives them, then reads the
// three places the runtime asks them: the person list each second, the live
// read before each step of a fight, and the search for a new target.
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const source = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'npc-server-runtime.ts'), 'utf8');
const part = (re, what) => { const m = re.exec(source); yes('the runtime has ' + what, !!m); return m && m[0]; };
const pieces = [
  part(/  function downOf\(id\) \{[\s\S]*?\n  \}\n/, 'downOf(id)'),
  part(/  function lostTarget\(a,t,room,live\) \{[\s\S]*?\n  \}\n/, 'lostTarget(a,t,room,live)')
];

if (pieces.every(Boolean)) {
  const props = new Map();
  const nativeCall = (method, id, name) => {
    if (method !== 'get') throw new Error('unexpected ' + method);
    return props.get(id + ':' + name);
  };
  const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const withinHome = () => true;
  const { downOf, lostTarget } = new Function('nativeCall', 'distance', 'withinHome',
    pieces.join('') + '\n  return {downOf,lostTarget};')(nativeCall, distance, withinHome);

  const PERSON = 0xff000030;
  yes('somebody who has never gone down is not down (nobody has the property until their first down)',
      downOf(PERSON) === false);
  props.set(PERSON + ':thornswoodDown', { down: true, at: 1, actorId: PERSON });
  yes('a person whose thornswoodDown says down is down', downOf(PERSON) === true);
  props.set(PERSON + ':thornswoodDown', { down: false, at: 2, actorId: PERSON });
  yes('and is not once they are stood up again', downOf(PERSON) === false);

  const npc = { cell: 0x3c, pos: [0, 0, 0] };
  const person = (extra) => Object.assign({ isHuman: true, isConnected: true, isDead: false, isDisabled: false,
    cellOrWorld: 0x3c, pos: [100, 0, 0] }, extra);
  yes('a person standing beside the NPC is not a lost target', lostTarget(npc, person({ isDown: false }), withinHome, true) === '');
  yes('a person who is down is (the fault on Main on 24 Dec)',
      lostTarget(npc, person({ isDown: true }), withinHome, true) === 'the target is down');
  yes('a dead target is still named as dead first',
      lostTarget(npc, person({ isDown: true, isDead: true }), withinHome, true) === 'the target died');
  yes('the down is read only of people: an NPC state carrying the word changes nothing',
      lostTarget(npc, person({ isHuman: false, isDown: true }), withinHome, false) === '');
}

yes('the person list each second marks who is down',
    /if\(validState\(s\) && !s\.isDead && !s\.isDisabled\) \{\s*s\.isDown=downOf\(id\);[\s\S]{0,600}?next\.set\(id,s\);\s*\}/.test(source));
yes('the live read before each step of a fight marks it too, so a fresh down ends the fight that step',
    /const live=nativeCall\('getNpcAIState',target\);\n\s*if\(validState\(live\) && live\.isHuman\) live\.isDown=downOf\(target\);\n\s*why=!validState\(live\) \? 'its state did not read' : lostTarget\(a,live,room,true\);/.test(source));
yes('and the search for a new target passes a downed person by',
    /if\(d<best && !h\.isDown && hostile\(s,h,d\) && !spares\(a,id\) && \(!quiet \|\| notices\(a,id,h\)\)\) \{target=id;targetState=h;best=d;\}/.test(source));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
