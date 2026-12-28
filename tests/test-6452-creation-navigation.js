'use strict';
// Creation's Back and Next follow the same steps as its list, and hold a step
// until it has what it needs or it was left for later (#6452). The real panel
// (game/ui/thornswood-creation.js) in the stand-in document. Read only.
const assert = require('assert');
const m = require('./fixtures/esc-pages')();
const who = require('./fixtures/esc-character').creating(Date.now());
who.points = 0;
m.feed(who);
m.win.thornswoodCreation.open();
const c = m.creation();
const next = () => c.foot.button('Next'), back = () => c.foot.button('Back');
const pick = (name) => assert(c.content.press(new RegExp('^' + name)), name + ' is there to pick');

assert.equal(c.at(), 'Profession');
assert.equal(back(), null, 'no Back on the first step');
assert.equal(next().disabled, true, 'Next waits until profession is chosen or left for later');
c.foot.press('Next'); assert.equal(c.at(), 'Profession', 'and a disabled one goes nowhere');
pick('Warrior'); assert.equal(next().disabled, true, 'profession without its half is not enough');
pick('Mage'); pick('Destruction'); assert.equal(next().disabled, true, 'a mage needs both schools');
assert(c.steps().includes('Spells'), 'and has a step for spells');
pick('Restoration'); assert.equal(next().disabled, false);
c.foot.press('Next'); assert.equal(c.at(), 'Spells', 'which Next visits too');
assert.equal(next().disabled, true, 'two spells, or the points kept');
c.content.press('Keep both points for later'); assert.equal(next().disabled, false);
c.go('Profession'); pick('Choose later'); assert(!c.steps().includes('Spells'));
c.foot.press('Next'); assert.equal(c.at(), 'Class');
assert(back(), 'Back is there after the first step');
assert.equal(next().disabled, true, 'class needs a choice or to be left for later');
pick('Hunter'); assert.equal(next().disabled, false);
pick('Choose later'); assert.equal(next().disabled, false);
c.foot.press('Next'); assert.equal(c.at(), 'Skill tree'); assert.equal(next().disabled, false, 'every point is placed');
m.feed(Object.assign({}, who, { points: 2 })); assert.equal(next().disabled, true, 'and with points left it waits');
m.feed(who);
c.foot.press('Next'); assert.equal(c.at(), 'Profession guides'); assert.equal(next().disabled, false);
// Where to start is a door of the creation cellar (Patrick, 20 Dec 2026), not a step.
c.foot.press('Next'); assert.equal(c.at(), 'Review');
assert.equal(next(), null, 'Review has Go to the doors, or Confirm once one was opened, instead of Next');
assert(c.foot.button('Go to the doors'));
for (const step of ['Profession guides', 'Skill tree', 'Class', 'Profession']) { c.foot.press('Back'); assert.equal(c.at(), step); }
assert.equal(back(), null);
m.feed(require('./fixtures/esc-character')(Date.now()));
assert.equal(c.up(), false, 'and there is no panel once the character is made');
console.log('PASS creation navigation: ordered steps, what each waits for, left for later, and the ends');
console.log('1 passed, 0 failed');
