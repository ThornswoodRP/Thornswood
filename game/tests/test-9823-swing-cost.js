// test-9823-swing-cost.js
//
// #9823, Patrick's answer of 27 Dec 2026: an ordinary swing takes a little
// stamina, 3 for the lightest weapon and 8 for the heaviest, about 25 sword
// swings from 100. The game itself charges a power attack, a sprinting attack
// and a bash, so those cost nothing more here.
//
// It lifts the swing cost block out of game/plugins/thornswood-front.js and
// runs its real hook script and frame over a fake skyrimPlatform. Read only.
// FRONT=<path> runs it on another copy of the plugin.
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r/g, '');
const FR = read(process.env.FRONT || path.join(root, 'game', 'plugins', 'thornswood-front.js'));
const gm = read(path.join(root, 'game', 'gamemode.js'));
let pass = 0, fail = 0;
function yes(what, cond, got) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (got === undefined ? '' : '  got ' + JSON.stringify(got))); }
}
const A = '  // >>> swing cost: begin >>>', Z = '  // <<< swing cost: end <<<';
const block = FR.indexOf(A) < 0 ? '' : FR.slice(FR.indexOf(A), FR.indexOf(Z));
yes('the front plugin has the swing cost block', !!block);

function rig(perks) {
  const hook = require(path.join(root, 'tests', 'hook-scripts.js')).newHook();
  const w = { stamina: 100, right: null, left: null, updates: [], hook, takes: [] };
  const weapon = (type) => type === null ? null : { getWeaponType: () => type };
  const pc = {
    getEquippedWeapon: (left) => weapon(left ? w.left : w.right),
    getActorValue: (n) => n === 'Stamina' ? w.stamina : 0,
    damageActorValue: (n, v) => { if (n !== 'Stamina') { throw new Error(n); } w.takes.push(v); w.stamina -= v; }
  };
  const sp = { hooks: { sendAnimationEvent: hook.target }, hooksStorage: hook.storage,
               on: (ev, f) => { if (ev === 'update') { w.updates.push(f); } }, Game: { getPlayer: () => pc } };
  new Function('sp', 'guard', 'log', 'perksHeld', 'dualWields', block)(sp, (n, f) => f, (...a) => { throw new Error(a.join(' ')); }, perks || {},
    new Function(FR.slice(FR.indexOf('  function dualWields(pc) {'), FR.indexOf('  /* What Fleet Foot and Dual wield follow')) + 'return dualWields;')());
  w.frame = () => w.updates.forEach((f) => f());
  w.event = (name, played, who) => { const was = w.stamina; hook.send(who || 0x14, name, played !== false); w.frame(); return was - w.stamina; };
  return w;
}

if (block) {
  const w = rig();
  const swing = (type) => { w.stamina = 100; w.right = type; return w.event('attackStart'); };
  yes('fists 3, dagger 3, sword 4, war axe 5, mace 5, greatsword 6, battleaxe and warhammer 8',
    [0, 2, 1, 3, 4, 5, 6].map(swing).join() === '3,3,4,5,5,6,8');
  yes('empty hands are fists', swing(null) === 3);
  yes('a bow, a staff and a crossbow take nothing', [7, 8, 9].map(swing).join() === '0,0,0');
  w.stamina = 100; w.right = 1;
  let n = 0; while (w.stamina >= 4) { w.event('attackStart'); n++; }
  yes('100 stamina is 25 sword swings', n === 25);
  w.stamina = 2;
  yes('a swing with 2 left takes 2, and stamina never goes under nothing', w.event('attackStart') === 2 && w.stamina === 0);
  w.takes.length = 0; w.event('attackStart');
  yes('with nothing left there is nothing to take', w.takes.length === 0);

  w.stamina = 100; w.right = 1; w.left = 2;
  yes('the left hand\'s swing is the left weapon\'s', w.event('attackStartLeftHand') === 3 && w.event('AttackStartH2HLeft') === 3);
  yes('the right fist\'s is the right hand\'s, however the game writes the event', w.event('AttackStartH2HRight') === 4);
  yes('both weapons at once cost both', w.event('attackStartDualWield') === 7);

  yes('a power attack, a sprinting attack and a bash are the game\'s own to charge',
    ['attackPowerStartInPlace', 'attackPowerStartDualWield', 'attackStartSprint', 'attackStartSprintLeftHand', 'bashStart', 'bashPowerStart']
      .every((e) => w.event(e) === 0));
  yes('a press the game refused costs nothing', w.event('attackStart', false) === 0);
  yes('nor does somebody else\'s swing', w.event('attackStart', true, 0x15) === 0);
  w.hook.send(0x14, 'attackStart', true); w.hook.send(0x14, 'attackStart', true);
  const was = w.stamina; w.frame(); w.frame();
  yes('two in one frame are taken once each', was - w.stamina === 8);
  yes('the hook script never threw', w.hook.errors.length === 0);

  const t = rig({ tireless: true }); t.right = 6;
  yes('Tireless halves it', t.event('attackStart') === 4);

  // Flurry: with a weapon in each hand every fourth swing is free.
  const f = rig({ flurry: true }); f.stamina = 100; f.right = 1; f.left = 1;
  const eight = (w2) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => w2.event(i % 2 ? 'attackStartLeftHand' : 'attackStart')).join();
  yes('Flurry: every fourth swing with a weapon in each hand takes nothing', eight(f) === '4,4,4,0,4,4,4,0');
  f.left = null; f.stamina = 100;
  yes('with one weapon every swing takes its own', eight(f).indexOf('0') < 0);
  f.right = f.left = 5; f.stamina = 100;
  yes('and so does a greatsword, whatever the game says the other hand holds', f.event('attackStart') + f.event('attackStart') + f.event('attackStart') + f.event('attackStart') === 24);

  const list = (text, name) => { const m = new RegExp(name + '\\s*[:=]\\s*\\[([^\\]]+)\\]').exec(text); return m ? m[1].replace(/\s/g, '') : name; };
  yes('the server judges a tired swing by the same numbers', list(block, 'SWING_COST') === list(gm, 'swingCost'));
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
