'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const front = fs.readFileSync(path.join(__dirname, '../plugins/thornswood-front.js'), 'utf8').replace(/\r\n/g, '\n');
const start = front.indexOf('  const COMBAT_CUE_SAMPLE_MS = ');
const end = front.indexOf("  sp.on('update', guard('pulse'", start);
assert.ok(start >= 0 && end > start, 'combat tracing is next to the game-thread pulse');
assert.match(front.slice(end), /const now = Date\.now\(\);\n    traceCombatCue\(now\);/);

const lines = [];
const handlers = {};
let connected = true;
let fighting = false;
let havePlayer = true;
let reads = 0;
const box = vm.createContext({
  __thornswoodInWorld: true,
  sp: {
    on: (event, run) => { handlers[event] = run; },
    mpClientPlugin: { isConnected: () => connected },
    Game: {
      getPlayer: () => havePlayer ? {
        isInCombat: () => { reads++; return fighting; },
      } : null,
    },
  },
  log: (line) => { lines.push(line); },
});
vm.runInContext(front.slice(start, end), box);

box.traceCombatCue(1000);
fighting = true;
box.traceCombatCue(1250);
assert.deepEqual(lines, []);
assert.equal(reads, 1, 'no native reads between samples');
box.traceCombatCue(1500);
box.traceCombatCue(2000);
box.traceCombatCue(2500);
fighting = false;
box.traceCombatCue(3000);
box.traceCombatCue(3500);
assert.deepEqual(lines, [
  'combat cue: native player combat entered',
  'combat cue: native player combat cleared after 1500 ms',
]);

fighting = true;
box.traceCombatCue(4000);
box.__thornswoodInWorld = false;
box.traceCombatCue(4001);
assert.equal(reads, 7, 'the native flag was not read out of world');
box.__thornswoodInWorld = true;
box.traceCombatCue(4500);
assert.equal(lines.at(-1), 'combat cue: native player combat already active at first sample');

connected = false;
box.traceCombatCue(5000);
connected = true;
fighting = false;
box.traceCombatCue(5500);
assert.equal(lines.length, 4, 'a lost connection is not a measured clear');

fighting = true;
box.traceCombatCue(6000);
havePlayer = false;
box.traceCombatCue(6500);
havePlayer = true;
box.traceCombatCue(7000);
assert.equal(lines.at(-1), 'combat cue: native player combat already active at first sample');

handlers.loadGame();
fighting = false;
box.traceCombatCue(7100);
assert.equal(lines.length, 6, 'a native reload is not a measured clear');

fighting = true;
box.traceCombatCue(7600);
box.traceCombatCue(1000);
assert.equal(lines.at(-1), 'combat cue: native player combat already active at first sample');
fighting = false;
box.traceCombatCue(1500);
assert.equal(lines.at(-1), 'combat cue: native player combat cleared after 500 ms');

console.log('PASS  Native combat cue tracing respects sampling, world boundaries and clock changes');
console.log('1 passed, 0 failed');
