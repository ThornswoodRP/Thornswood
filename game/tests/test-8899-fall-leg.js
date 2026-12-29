'use strict';

// #8899. Start at the engine's receipt for one confirmed fall, then apply
// the loss in the engine's order, including onDying for a lethal fall.
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;
const w = standIn.world({ name: '8899-fall-leg' });
const people = ['Edda', 'Thora', 'Inga', 'Erik', 'Olaf', 'Tora', 'Tove', 'Rune', 'Runa', 'Kari'].map((name, i) =>
  w.person(0xff008900 + i, { profileId: 860 + i, name }));
const [small, half, lethal, other, protectedActor, invalid, treated, full, boosted, low] = people;
const npc = w.person(0xff008999, { profileId: 0 });
yes('the gamemode loads', w.boot());
if (w.loaded()) {
  people.forEach(w.arrive);
  const mp = w.mp();
  const hurt = w.box().__thornswoodHurt;
  const record = id => w.prop(id, 'thornswoodHurt') || {};
  const wounds = id => record(id).wounds || [];
  const broken = id => wounds(id).length === 1 && wounds(id)[0].k === 'break' && wounds(id)[0].limb === 'leg';
  function fall(id, loss) {
    w.fire('onFallDamage', [id, loss]);
    w.hurtBy(id, loss * 100);
  }

  yes('the server receives a confirmed fall', typeof mp.onFallDamage === 'function');
  // The client can only send custom events whose names start with '_'.
  yes('no client custom event registered for a fall', !('_onFallDamage' in mp));
  fall(small, 0.49);
  fall(small, 0.25);
  fall(small, 0.25);
  yes('49% and two separate 25% falls never add up to a broken leg', !wounds(small).length);
  w.fire('onFallDamage', [half, 0.49999999]);
  yes('a loss below half never rounds up', !wounds(half).length);
  fall(half, 0.5);
  yes('one fall taking exactly half breaks the leg without taking more health',
    w.health(half) === 0.5 && broken(half) && !record(half).down);
  yes('the existing care and movement rules see the break',
    record(half).care === 1 && record(half).limbs.leg === 1 && hurt.forNeeds(half).add.speedMult === -8);

  hurt.wound(treated, 'break', 'leg', w.now());
  const rec = hurt.read(treated);
  rec.wounds[0].splint = true;
  rec.wounds[0].set = w.now();
  hurt.write(treated, rec);
  const before = JSON.stringify(record(treated));
  w.run(100);
  fall(treated, 0.5);
  yes('a fall preserves an existing splint and healing clock', before === JSON.stringify(record(treated)));
  w.fire('onFallDamage', [half, 0.5]);
  yes('the duplicate receipt adds no second break or repeated notice',
    broken(half) && w.heard(half).filter(line => line === 'Your leg is broken.').length === 1);

  w.hurtBy(lethal, 50);
  yes('health loss with no confirmed fall does not break a leg', !wounds(lethal).length);
  fall(lethal, 0.5);
  yes('a lethal fall counts the full half before the downed health floor',
    broken(lethal) && record(lethal).down && w.health(lethal) === hurt.DOWN.keep);
  w.hurtBy(low, 60);
  fall(low, 0.4);
  yes('a lethal fall taking only the last 40 percent downs without a fracture',
    !wounds(low).length && record(low).down && w.health(low) === hurt.DOWN.keep);
  w.hurtBy(other, 100);
  w.fire('onFallDamage', [other, 1]);
  yes('an unrelated down and a late receipt cannot add a fracture', record(other).down && !wounds(other).length);

  mp.set(protectedActor, 'isGodMode', true);
  w.fire('onFallDamage', [protectedActor, 1]);
  w.fire('onFallDamage', [npc, 1]);
  yes('protected characters and actors without profiles get no break',
    !wounds(protectedActor).length && !wounds(npc).length);
  for (const loss of [0, -1, 1.01, null, true, '0.5', [0.5], {}]) w.fire('onFallDamage', [invalid, loss]);
  w.fire('onFallDamage', [String(invalid), 0.75]);
  yes('malformed fractions and actor identifiers cannot open a wound', !wounds(invalid).length);
  w.row(invalid).isDead = true;
  w.fire('onFallDamage', [invalid, 0.75]);
  w.row(invalid).isDead = false;
  yes('a late event on a dead character opens no wound', !wounds(invalid).length);
  fall(invalid, 1);
  yes('a full-health lethal fall opens one leg fracture', broken(invalid) && record(invalid).down);
  mp.set(protectedActor, 'isGodMode', false);
  hurt.wound(protectedActor, 'break', 'arm', w.now());
  fall(protectedActor, 0.75);
  yes('a fall above half adds one leg break alongside an existing arm break',
    wounds(protectedActor).length === 2 && record(protectedActor).limbs.arm === 1 && record(protectedActor).limbs.leg === 1);
  // Follow the real owner script through the same path used for a break
  // from any other cause. The front plugin reads this value to stop sprint.
  const shown = {};
  const updateOwner = new Function('ctx', 'globalThis', w.propertyDefinition('thornswoodHurt').updateOwner);
  const draw = id => updateOwner({ state: {}, value: record(id), sp: { browser: { executeJavaScript() {} } } }, shown);
  draw(half);
  yes('the long fall shuts the existing sprint gate', shown.thornswoodBrokenLimbs.leg === 1);
  draw(small);
  yes('no sprint restriction from two short falls', shown.thornswoodBrokenLimbs.leg === 0);

  w.row(boosted).maxHealth = 220;
  w.fire('onFallDamage', [boosted, 110 / 220]);
  w.hurtBy(boosted, 110);
  yes('the share of maximum health works above 100', broken(boosted) && w.health(boosted) === .5);

  for (let i = 0; i < hurt.HURT.most; ++i) hurt.wound(full, 'break', 'arm', w.now());
  const oldWounds = JSON.stringify(wounds(full));
  fall(full, .5);
  yes('a full wound record still allows the leg to break without displacing care',
    record(full).limbs.leg === 1 && JSON.stringify(wounds(full).slice(0, hurt.HURT.most)) === oldWounds);
  w.fire('onFallDamage', [full, .5]);
  yes('the extra space is bounded to one leg fracture', wounds(full).length === hurt.HURT.most + 1);
  yes('the world restarts', w.restart().loaded);
  const injury = w.box().__thornswoodHurt;
  yes('both breaks survive a save and fresh read', injury.limbsOf(injury.read(full)).leg === 1 &&
    injury.limbsOf(injury.read(boosted)).leg === 1);
  yes('no event or handler failed', !w.faults.length && !w.logged(/onFallDamage threw/).length);
}
t.done(w);
