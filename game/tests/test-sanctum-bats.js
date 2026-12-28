'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const src = fs.readFileSync(path.resolve(__dirname, '../plugins/thornswood-front.js'), 'utf8');
const body = src.slice(src.indexOf('  const SANCTUM_BAT_CELL'), src.indexOf("  sp.on('update', guard('place'"));
const handlers = {};
const played = [];
let cell = 1;
let distance = 351;
let loaded = false;
let available = true;
let now = 1;
const references = new Map([0x37b0d, 0x37b0e].map(id => [id, {
  id, is3DLoaded: () => loaded,
  playAnimation(name) { played.push([id, name]); return available; }
}]));
const context = {
  __thornswoodInWorld: true,
  Date: { now: () => now },
  sp: {
    Game: { getPlayer: () => ({ getParentCell: () => ({getFormID: () => cell}), getDistance: () => distance }),
      getFormEx: id => references.get(id) },
    ObjectReference: { from: ref => ref },
    on(name, fn) { handlers[name] = fn; }
  },
  guard: (_name, handler) => handler
};
vm.runInNewContext(body, context);
function tick() {
  handlers.update();
  now += 320;
}

tick();
assert.equal(played.length, 0, 'other cells never play the bats');
cell = 0x371dd;
tick();
assert.equal(played.length, 0, 'bats wait until their 3D is loaded');
loaded = true;
distance = 751;
tick();
assert.equal(played.length, 0, 'bats wait until the player is nearby');
distance = 750;
available = false;
tick();
assert.equal(played.length, 2, 'both groups are tried in range');
available = true;
tick();
assert.equal(played.length, 4, 'failed animation requests are retried');
tick();
assert.equal(played.length, 4, 'a successful group plays only once per visit');
assert.deepEqual(played.slice(-2), [[0x37b0d, 'MothTakeoff'], [0x37b0e, 'MothTakeoff']]);
cell = 1;
tick();
cell = 0x371dd;
tick();
assert.equal(played.length, 6, 'bats are ready on a second visit');
handlers.preLoadGame();
tick();
assert.equal(played.length, 8, 'loading the cell again resets the effect');
context.__thornswoodInWorld = false;
tick();
assert.equal(played.length, 8, 'bats stay off after leaving the online world');
console.log('PASS  the Sanctum bats play only in range, once loaded, and stop when the world goes');
console.log('10 passed, 0 failed');
