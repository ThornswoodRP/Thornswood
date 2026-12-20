'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const front = fs.readFileSync(path.join(__dirname, '../plugins/thornswood-front.js'), 'utf8');
const guardSource = front.split('// Lockpicking combat guard (#8548).')[1]?.split('// End lockpicking combat guard.')[0];
assert.ok(guardSource, 'The front plugin installs the lockpicking guard');

const listeners = new Map();
const reports = [];
let installed;
const sp = {
  on(name, handler) { listeners.set(name, handler); },
  hooks: { sendAnimationEvent: { add(hook, first, last) { installed = { hook, first, last }; } } }
};
new Function('sp', 'guard', 'say', guardSource)(sp, (_name, fn) => fn, line => reports.push(line));
assert.equal(installed.first, 0x14);
assert.equal(installed.last, 0x14);
const anim = animEventName => {
  const ctx = { animEventName };
  installed.hook.enter(ctx);
  return ctx.animEventName;
};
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
close('Lockpicking Menu');
assert.equal(anim('attackStart'), 'attackStart');
open('Lockpicking Menu');
listeners.get('loadGame')();
assert.equal(anim('WeaponDraw'), 'WeaponDraw', 'Loading invalidates the old menu lifetime');
console.log('PASS lockpicking holds local combat starts and releases only its own guard');
