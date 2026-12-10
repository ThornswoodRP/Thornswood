'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const front = fs.readFileSync(path.join(__dirname, '../plugins/thornswood-front.js'), 'utf8').replace(/\r\n/g, '\n');
const source = front.split('// Lockpicking combat guard (#8548).')[1]?.split('// End lockpicking combat guard.')[0];
const pickEvent = front.split("  sp.on('containerChanged', guard('picks', (e) => {")[1]?.split('\n  }));')[0];
assert.ok(source && pickEvent, 'test the installed menu state and item event together');

const listeners = {};
const spent = [];
const form = (id) => ({ getFormID: () => id });
const player = form(0x14);
const sp = {
  on: (event, handler) => { listeners[event] = handler; },
  Game: { getPlayer: () => player },
};
new Function('sp', 'guard', 'say', 'tellServer',
  source + '\nconst LOCKPICK = 0xa;\n' +
    "sp.on('containerChanged', guard('picks', (e) => {" + pickEvent + '\n}));')(
  sp, (_name, handler) => handler, () => {}, (line) => { spent.push(line); });

const lockMenu = { name: 'Lockpicking Menu' };
const pickGone = { baseObj: form(0xa), oldContainer: player, newContainer: null, numItems: 1 };
for (let i = 0; i < 100; i++) { listeners.containerChanged(pickGone); }
assert.deepEqual(spent, [], 'ordinary owner inventory reconciliation cannot spend server lockpicks');

listeners.menuOpen(lockMenu);
listeners.containerChanged({ ...pickGone, newContainer: form(0x48) });
listeners.containerChanged({ ...pickGone, oldContainer: form(0x48) });
listeners.containerChanged({ ...pickGone, baseObj: form(0x51) });
assert.deepEqual(spent, [], 'moving a pick, removing another character’s pick, or other items does not spend one');
listeners.containerChanged(pickGone);
listeners.menuClose({ name: 'MapMenu' });
listeners.containerChanged(pickGone);
listeners.menuClose(lockMenu);
listeners.containerChanged(pickGone);
assert.deepEqual(spent, ['/tspicks 1', '/tspicks 1'], 'real breaks, including one immediately before close, report once each');

listeners.menuOpen(lockMenu);
listeners.loadGame();
listeners.containerChanged(pickGone);
assert.equal(spent.length, 2, 'loading clears the old lockpicking lifetime');

console.log('PASS lockpick accounting reports only picks broken during the active lockpicking menu');
