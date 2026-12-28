'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const front = fs.readFileSync(path.join(__dirname, '../plugins/thornswood-front.js'), 'utf8');
const guardSource = front.split('// Lockpicking combat guard (#8548).')[1]?.split('// End lockpicking combat guard.')[0];
assert.ok(guardSource, 'The front plugin installs the lockpicking guard');

const hookScripts = require('../../tests/hook-scripts'); // the fork's hook scripts (#9057)
const listeners = new Map();
const reports = [];
const hook = hookScripts.newHook();
const sp = {
  on(name, handler) { listeners.set(name, handler); },
  hooks: { sendAnimationEvent: hook.target },
  hooksStorage: hook.storage
};
new Function('sp', 'guard', 'say', guardSource)(sp, (_name, fn) => fn, line => reports.push(line));
assert.equal(hook.adds.length, 1);
assert.equal(typeof hook.adds[0].what, 'string', 'A hook script, run on the game thread');
assert.equal(hook.adds[0].first, 0x14);
assert.equal(hook.adds[0].last, 0x14);
const anim = animEventName => hook.send(0x14, animEventName, true);
const open = name => listeners.get('menuOpen')({ name });
const close = name => listeners.get('menuClose')({ name });

assert.equal(anim('WeaponDraw'), 'WeaponDraw');
open('ContainerMenu');
assert.equal(anim('attackStart'), 'attackStart');
open('Lockpicking Menu');
for (const name of ['weaponDraw', 'attackStartLeft', 'AttackPowerStartInPlace', 'bowDraw',
                    'bowAttackStart', 'crossbowAttackStart', 'attackRelease', 'bashStart',
                    'blockStart', 'CastStart', 'ShoutStart']) {
  assert.equal(anim(name), '', name);
}
for (const name of ['attackStop', 'blockStop', 'CastStop', 'WeaponSheathe', 'staggerStart',
                    'BleedoutStart', 'IdleLockpick', 'IdleStop']) {
  assert.equal(anim(name), name);
}
close('MapMenu');
assert.equal(anim('WeaponDraw'), '', 'Closing some other menu leaves combat held');
listeners.get('update')();
assert.equal(reports.length, 1, 'A combat leak records one diagnostic per menu');
assert.equal(reports[0], 'lockpicking: blocked local combat animation weaponDraw', 'The first name held is the one said');
listeners.get('update')();
assert.equal(reports.length, 1, 'Said once, not again on the next frame');
assert.equal(hook.send(0x15, 'attackStart', true), 'attackStart', 'Another character is not held');
close('Lockpicking Menu');
assert.equal(anim('attackStart'), 'attackStart');
open('Lockpicking Menu');
listeners.get('loadGame')();
assert.equal(anim('WeaponDraw'), 'WeaponDraw', 'Loading invalidates the old menu lifetime');
assert.equal(hook.errors.length, 0, 'The hook script never threw');
console.log('PASS lockpicking holds local combat starts and releases only its own guard');
console.log('1 passed, 0 failed');
