// test-9618-killall-hostility.js
//
//     node game/tests/test-9618-killall-hostility.js
//
// #9618: staff's /killall ended only NPCs of aggression 2 or 3. A wolf is
// Unaggressive (0) and fights a person through its aggro radius, so the
// wolf that downed a character at Chillwind Depths' door on 20 Dec was left
// standing. /killall now asks the NPC runtime's hostileTo(id, person), the
// same judgment the runtime uses to start and keep a fight.
//
// This takes hostileTo() and what it calls (factionData, hostile,
// validState, and oneSide with its own) out of
// game/gamemode/npc-server-runtime.ts and runs them over states shaped as
// getNpcAIState gives them.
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
  part(/  function factionData\(s\) \{[\s\S]*?\n  \}\n/, 'factionData(s)'),
  part(/  const SIGHT=\d+;\n  function hostile\(a,b,d,held\) \{[\s\S]*?\n  \}\n/, 'hostile(a,b,d,held)'),
  part(/  function spares\(a,person\) \{[\s\S]*?\n  \}\n/, 'spares(a,person)'),
  part(/  function hostileTo\(id,person\) \{[\s\S]*?\n  \}\n/, 'hostileTo(id,person)'),
  part(/  function validState\(s\) \{[\s\S]*?\n  \}\n/, 'validState(s)'),
  part(/  const summonOf=.*\n/, 'summonOf(a)'),
  part(/  function topOf\(id\) \{[\s\S]*?\n  \}\n/, 'topOf(id)'),
  part(/  function oneSide\(a,id\) \{[\s\S]*?\n  \}\n/, 'oneSide(a,id)')
];
yes('and hands hostileTo out with the runtime', /return \{stop,start,enroll,forget,handover,hostileTo,/.test(source));
const staff = fs.readFileSync(path.join(ROOT, 'game', 'gamemode', 'staff-tools.ts'), 'utf8');
yes('/killall asks the runtime whether each NPC is hostile to the staff member who uses it',
    /runtime\.hostileTo\(id, actor\) !== true/.test(staff) &&
    /killable\(id, cell, here\.pos, actor\)/.test(staff) && /killable\(target\.id,cell,here\.pos,actor\)/.test(staff));
yes('and no longer judges by aggression alone', !/s\.aggression < 2/.test(staff));

function run() {
  const PLAYER = 0xdb1, PREDATOR = 0x2e893, BANDIT = 0x1bcc0, GUARD = 0x2bf9a;
  const table = [
    {source: BANDIT, target: PLAYER, reaction: 1},
    {source: GUARD, target: PLAYER, reaction: 2}
  ];
  const states = new Map(), actors = new Map();
  const base = {rot: [0, 0, 0], cellOrWorld: 60, confidence: 2, meleeReach: 128, meleeAllowance: 32,
    isDead: false, isDisabled: false, combatTarget: 0};
  const put = (id, s, a) => { states.set(id, Object.assign({}, base, s)); if (a) actors.set(id, Object.assign({id, target: 0}, a)); };
  const STAFF = 0x14, OTHER = 0x15;
  put(STAFF, {isHuman: true, pos: [0, 0, 0], aggression: 0, aggroRadius: [0, 0, 0], factions: [{id: PLAYER, rank: 0}]});
  put(OTHER, {isHuman: true, pos: [0, 0, 0], aggression: 0, aggroRadius: [0, 0, 0], factions: [{id: PLAYER, rank: 0}]});
  // The Chillwind Depths wolf: Unaggressive, aggro radius on.
  put(0x7a912, {isHuman: false, pos: [900, 0, 0], aggression: 0, aggroRadius: [0, 2000, 1500], factions: [{id: PREDATOR, rank: 0}]}, {});
  put(0x50, {isHuman: false, pos: [3000, 0, 0], aggression: 0, aggroRadius: [0, 2000, 1500], factions: [{id: PREDATOR, rank: 0}]}, {});
  put(0x51, {isHuman: false, pos: [3000, 0, 0], aggression: 0, aggroRadius: [0, 2000, 1500], factions: [{id: PREDATOR, rank: 0}]}, {target: STAFF});
  put(0x52, {isHuman: false, pos: [3000, 0, 0], aggression: 0, aggroRadius: [0, 0, 0], factions: [], combatTarget: STAFF}, {});
  put(0x53, {isHuman: false, pos: [500, 0, 0], aggression: 1, aggroRadius: [0, 0, 0], factions: [{id: BANDIT, rank: 0}]}, {});
  put(0x54, {isHuman: false, pos: [500, 0, 0], aggression: 2, aggroRadius: [0, 0, 0], factions: [{id: GUARD, rank: 0}]}, {});
  put(0x55, {isHuman: false, pos: [500, 0, 0], aggression: 0, aggroRadius: [0, 0, 0], factions: []}, {});
  put(0x56, {isHuman: false, pos: [500, 0, 0], aggression: 2, aggroRadius: [0, 0, 0], factions: []});
  put(0x57, {isHuman: false, pos: [500, 0, 0], aggression: 2, aggroRadius: [0, 0, 0], factions: [], cellOrWorld: 61}, {});
  // #10588: the same bandit, while a spell of OTHER's has it under command.
  put(0x58, {isHuman: false, pos: [500, 0, 0], aggression: 1, aggroRadius: [0, 0, 0], factions: [{id: BANDIT, rank: 0}]}, {command: {caster: OTHER}});
  const calls = [];
  const nativeCall = (method, ...args) => {
    calls.push(method);
    if (method === 'getNpcAIState') return JSON.parse(JSON.stringify(states.get(args[0])));
    if (method === 'getFactionReactions') return table.filter(r => args[0].includes(r.source));
    throw new Error('unexpected native ' + method);
  };
  const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const hostileTo = new Function('actors', 'nativeCall', 'distance', 'reactions', 'knownFactions', 'party',
    pieces.join('') + '\n  return hostileTo;')(actors, nativeCall, distance, new Map(), new Set(), () => false);

  yes('the Unaggressive wolf 900 away, inside its warn or attack radius, is hostile to the staff member (the cause)',
      hostileTo(0x7a912, STAFF) === true);
  yes('the same wolf 3000 away, outside its radius and fighting nobody, is not', hostileTo(0x50, STAFF) === false);
  yes('one that holds a fight with the staff member is, outside its radius', hostileTo(0x51, STAFF) === true);
  yes('  and not toward somebody else it is not fighting', hostileTo(0x51, OTHER) === false);
  yes('one the staff member struck (its remembered blow) is, whatever its aggression', hostileTo(0x52, STAFF) === true);
  yes('an Aggressive bandit whose faction names people an Enemy is, within sight', hostileTo(0x53, STAFF) === true);
  yes('a Very Aggressive NPC whose faction is a friend of people is not', hostileTo(0x54, STAFF) === false);
  yes('an Unaggressive NPC with no radius and no fight is not', hostileTo(0x55, STAFF) === false);
  yes('an NPC this runtime does not run is not, since nothing here chose a fight for it', hostileTo(0x56, STAFF) === false);
  yes('an NPC in another cell is not', hostileTo(0x57, STAFF) === false);
  yes('a bandit under command is not hostile to who commands it, and is to anybody else', hostileTo(0x58, OTHER) === false && hostileTo(0x58, STAFF) === true);
  yes('and it reads the faction reactions it needs from the engine', calls.includes('getFactionReactions'));
}
if (pieces.every(Boolean)) { run(); }
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
