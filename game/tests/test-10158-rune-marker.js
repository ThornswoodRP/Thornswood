// #10158. Run the front's marker against a loaded cell and a delayed scale.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const front = fs.readFileSync(path.join(__dirname, '..', 'plugins', 'thornswood-front.js'), 'utf8');
const start = front.indexOf('  function createDungeonRune() {');
const end = front.indexOf('  const dungeonRune = createDungeonRune()', start);
assert(start > 0 && end > start);
const actions = [];
const room = { getFormID: () => 0x52ec002 };
const model = { getFormID: () => 0x58b897b, getType: () => 34 };
let now = 100000, current = null, release, loaded = false, nearby = false;
const cell = { isInterior: () => false, isAttached: () => loaded };
const ref = {
  getBaseObject: () => model, getFormID: () => 0xff001111, is3DLoaded: () => true,
  setScale: n => { actions.push(n); return new Promise(done => { release = done; }); },
  enableNoWait: () => actions.push('show'),
  disableNoWait: () => actions.push('hide'),
  delete: () => { actions.push('delete'); current = null; return Promise.resolve(); }
};
const player = {
  is3DLoaded: () => true,
  getParentCell: () => cell, getWorldSpace: () => room,
  getPositionX: () => nearby ? -27200 : -24000,
  getPositionY: () => 37156, getPositionZ: () => -196,
  placeAtMe: (base, count, permanent, hidden) => {
    assert.deepEqual([base, count, permanent, hidden], [model, 1, false, true]);
    actions.push('place');
    current = ref;
    return ref;
  }
};
const sp = {
  storage: {}, mpClientPlugin: { isConnected: () => true },
  Ui: { isMenuOpen: () => false },
  Game: { getPlayer: () => player,
    getFormFromFile: id => id === 0x2ec002 ? room : id === 0x8b897b ? model : null,
    getFormEx: id => id === ref.getFormID() ? current : null },
  ObjectReference: { from: ref => ref },
  TESModPlatform: { moveRefrToPosition: (...args) => {
    assert.deepEqual(args, [ref, cell, room, -27119, 37156, -196, 1.57, 1.32, 3.14]);
    actions.push('move');
  } },
  setCollision: (id, on) => { assert.equal(id, ref.getFormID()); assert.equal(on, false); actions.push('quiet'); }
};
const build = new Function('sp', 'Date', 'log', front.slice(start, end) + '\nreturn createDungeonRune();');
const visual = build(sp, { now: () => now }, console.error);
const data = { room: 0x2ec002, model: 0x8b897b, xyz: [-27119, 37156, -196], angles: [1.57, 1.32, 3.14], scale: 0.73 };
function tick(value) {
  now += 250;
  sp.storage.thornswoodDungeonRune = { value, seen: now };
  visual.draw();
}
(async () => {
  tick(data);
  loaded = true;
  tick(data);
  nearby = true;
  tick({ ...data, room: 0x2f0002 });
  assert.deepEqual(actions, [], 'an unloaded room, another exterior cell or another world draws nothing');
  tick(data);
  assert.deepEqual(actions, ['place', 'move', 0.73]);
  tick({});
  release();
  await Promise.resolve();
  assert.deepEqual(actions.slice(3), ['hide', 'delete'], 'a late scale cannot show a spent mark');
  tick(data);
  release();
  await Promise.resolve();
  tick(data);
  tick(data);
  assert.deepEqual(actions.slice(-5), ['place', 'move', 0.73, 'show', 'quiet']);
  assert.equal(actions.filter(a => a === 'place').length, 2, 'only one mark at a time');
  nearby = false;
  tick(data);
  assert.deepEqual(actions.slice(-2), ['hide', 'delete']);
  console.log('PASS #10158 loaded room, late scale, shared blast, collision and departure');
  console.log('1 passed, 0 failed');
})().catch(e => { console.error(e); process.exitCode = 1; });
