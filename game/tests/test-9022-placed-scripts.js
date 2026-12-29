// test-9022-placed-scripts.js
//
// #9022, #8994. Skyrim's own scripts work its claw doors, pillars, levers and
// gates on the server. The gamemode had a copy of its own of each, and both
// ran: two answers to one press. Done when no part of the gamemode moves a
// puzzle's piece, and what it still asks the records for is read right.
//
// A. The placed scripts block from game/gamemode.js, over placements as
//    Skyrim.esm writes them:
//    - readVmad gives each script's own values, by lower-case name;
//    - a script the place takes off its base (status 2 or 3) is null;
//    - an unknown kind of value stops the read;
//    - startPose names how Skyrim stands a gate it places open, from the
//      place's own isOpen or its base's, and nothing for a gate placed shut,
//      a raised bridge, a gate whose script is taken off, a thing without the
//      script, or one the server made.
// B. No part keeps a copy: no part plays a puzzle's animation, and no press is
//    taken from the engine for a puzzle. The levers, chains and keyholes the
//    client must leave to the server are still on the list it is sent.
//
// Read only.
//
//     node game/tests/test-9022-placed-scripts.js
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const REPO = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
const gm = read('game/gamemode.js');
const from = gm.indexOf('// ==== thornswood placed scripts ===='), to = gm.indexOf('// ==== end thornswood placed scripts ====');
yes('the placed scripts block is in the built gamemode', from >= 0 && to > from);

// ------------------------------------------------------------- the records
const u16 = (v) => [v & 255, (v >> 8) & 255];
const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
const wstr = (s) => u16(s.length).concat([...s].map((c) => c.charCodeAt(0)));
// VMAD version 5, object format 2. props: [name, type, value]: 2 string, 3 int, 5 bool. status 2 and 3: taken off.
function vmad(scripts) {
  let b = u16(5).concat(u16(2), u16(scripts.length));
  for (const s of scripts) {
    b = b.concat(wstr(s.name), [s.status || 0], u16((s.props || []).length));
    for (const [name, type, value] of s.props || []) {
      b = b.concat(wstr(name), [type, 1], type === 2 ? wstr(value) : type === 5 ? [value ? 1 : 0] : u32(value));
    }
  }
  return Uint8Array.from(b);
}
const records = {};
function put(id, type, base, scripts) {
  records[id] = { type, fields: (base ? [{ type: 'NAME', data: Uint8Array.from(u32(base)) }] : [])
    .concat(scripts ? [{ type: 'VMAD', data: vmad(scripts) }] : []) };
}
const GATE = 'default2StateActivator';
const gate = (props, status) => [{ name: GATE, props, status }];
put(0x587ca, 'ACTI', 0, gate([]));                                   // a gate of poles: no start animation of its own
put(0x42ec6, 'ACTI', 0, gate([['startOpenAnim', 2, 'startRaised']])); // a bridge
put(0x77001, 'ACTI', 0, gate([['isOpen', 5, true], ['startOpenAnim', 2, 'opened2']]));
put(0x21513, 'ACTI', 0, [{ name: 'NorLever01SCRIPT' }]);
put(0x101, 'REFR', 0x587ca, gate([['isOpen', 5, true]]));
put(0x102, 'REFR', 0x587ca, gate([['isOpen', 5, false]]));
put(0x103, 'REFR', 0x42ec6, gate([['isOpen', 5, true]]));
put(0x104, 'REFR', 0x77001);
put(0x105, 'REFR', 0x77001, [{ name: 'DEFAULT2stateactivator', status: 3 }]);
put(0x106, 'REFR', 0x21513);
put(0x107, 'REFR', 0x587ca, [{ name: GATE, props: [['isOpen', 99, 1]] }]);

const mp = standInEngine({
  lookupEspmRecordById: (id) => (records[id] ? { record: records[id], toGlobalRecordId: (local) => local } : { record: null })
});
const g = {};
new Function('globalThis', 'mp', gm.slice(from, to))(g, mp);
const P = g.__thornswoodPlacedScripts;

const vmadOf = (id) => P.readVmad(P.lookup(id), P.fieldsOf(P.lookup(id), 'VMAD')[0]);
yes('A1 a place\'s own values are read by lower-case name', vmadOf(0x101).default2stateactivator.isopen === true);
yes('A2 a script the place takes off its base is null, in any case', vmadOf(0x105).default2stateactivator === null);
let threw = false;
try { vmadOf(0x107); } catch (e) { threw = true; }
yes('A3 a kind of value the game never writes stops the read', threw);
yes('A4 a gate placed open stands "opened"', P.startPose(0x101) === 'opened');
yes('A5 one whose base sets it open plays the base\'s own start', P.startPose(0x104) === 'opened2');
yes('A6 a gate placed shut, a raised bridge, a gate without its script, a lever and a thing the server made have none',
  [0x102, 0x103, 0x105, 0x106, 0xff000123].every((id) => P.startPose(id) === ''));

// ------------------------------------------------------------- no copies
const parts = JSON.parse(read('game/gamemode/order.json')).parts.map((name) => ({ name, text: read('game/gamemode/' + name) }));
const plays = /['"](Trigger0[123]|FullPull|FullPush|FXDoorOpen|startRaised|opened)['"]/;
const players = parts.filter((p) => /PlayAnimation/.test(p.text) && plays.test(p.text)).map((p) => p.name);
yes('B1 no part of the gamemode turns a pillar, pulls a lever or stands a gate open' + (players.length ? ': ' + players.join(', ') : ''), !players.length);
const sa = parts.find((p) => p.name === 'scripted-activators.ts').text;
yes('B2 a press on a puzzle\'s piece goes on to the engine', !/__thornswoodPuzzles|puzzles\.pressed/.test(sa));
const list = /references: ([\s\S]*?)\}\);/.exec(sa);
yes('B3 the client still leaves the puzzles\' levers, chains and keyholes to the server', !!list &&
  ['FOLGUNTHUR_CATA_LEVERS', 'YSGRAMOR_EXIT_CHAINS', 'FOLGUNTHUR_SHAFT_CONTROLS', 'FOLGUNTHUR_BRIDGE_KEYHOLE', 'FOLGUNTHUR_CLAW_GATES',
    'FOLGUNTHUR_ENTRY_PULLS', 'FOLGUNTHUR_ROTATING_LEVERS', 'GEIRMUND_EXIT_LEVER', 'HARMUGSTAHL_LEVERS', 'PILLAR_PUZZLE_PULLS']
    .every((name) => list[1].includes(name)));
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
