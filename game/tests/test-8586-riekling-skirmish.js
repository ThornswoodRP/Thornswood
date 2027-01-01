'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const standInEngine = require('../../tests/stand-in-engine');

const source = fs.readFileSync(path.join(__dirname, '../gamemode/character.ts'), 'utf8');
const start = source.indexOf('  function withSkirmish(');
const end = source.indexOf('  /*', source.indexOf('  function skirmishTick(', start));
const race = new Map([[17, '1rieklingbluerace'], [18, '1rieklingpurplerace'], [19, 'nordrace']]);
const sprinting = new Set();
const down = new Set();
const skirmishing = new Set();
const saved = new Map();
const writes = [];
const mp = standInEngine({
  get(id, key) {
    if (key === 'thornswoodDown') { return { down: down.has(id) }; }
    if (key === 'isDead') { return false; }
    return saved.get(id);
  },
  set(id, key, times) {
    assert.equal(key, 'thornswoodRieklingSkirmish');
    saved.set(id, times);
  },
  getDescFromId: String,
  callPapyrusFunction(kind, owner, name, form, args) {
    assert.deepEqual([kind, owner, name, args], ['method', 'ObjectReference', 'GetAnimationVariableBool', ['IsSprinting']]);
    return sprinting.has(Number(form.desc));
  }
});
const g = { __thornswoodCharacter: { writeSucceeded: () => true } };
const kit = new Function('g', 'mp', 'raceOf', 'skirmishing', 'stateOf', 'writeState',
  'SKIRMISH_PROPERTY', 'SKIRMISH_SPEED', 'SKIRMISH_DURATION', 'SKIRMISH_COOLDOWN',
  source.slice(start, end) + '\nreturn { skirmishTick, withSkirmish };')(
  g, mp, id => race.get(id), skirmishing, id => id, id => writes.push(id),
  'thornswoodRieklingSkirmish', 15, 8000, 90000);
const online = new Set([17, 18, 19]);
const tick = now => kit.skirmishTick(online, now);
const speed = id => kit.withSkirmish(id, { speedMult: 4 }).speedMult;

sprinting.add(17).add(19);
tick(100);
assert.deepEqual(saved.get(17), { until: 8100, readyAt: 90100 });
assert.equal(speed(17), 19);
assert.equal(speed(19), 4);
assert.deepEqual(writes, [17]);
tick(101);
assert.deepEqual(writes, [17], 'ongoing movement does not republish the character');
sprinting.delete(17);
tick(3100);
assert.equal(speed(17), 4);
sprinting.add(17).add(18);
tick(7100);
assert.equal(speed(17), 19);
assert.equal(speed(18), 19);
tick(8100);
assert.equal(speed(17), 4);
assert.equal(speed(18), 19);
down.add(18);
tick(8200);
assert.equal(speed(18), 4, 'the sprint ends when a character is down');
online.delete(17);
tick(8500);
online.add(17);
tick(90099);
assert.equal(speed(17), 4, 'reconnecting does not reset the saved cooldown');
tick(90100);
assert.equal(speed(17), 19);
assert.equal(saved.get(17).readyAt, 180100);
console.log('PASS Riekling speed, timing, cooldown, race isolation and reconnect');
console.log('1 passed, 0 failed');
