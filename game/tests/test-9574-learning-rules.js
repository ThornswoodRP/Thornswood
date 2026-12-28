'use strict';
// #9574: what a Master teaches, after Patrick's answers of 20 Dec 2026
// (q-prof-learning-rules A on his report page):
//   1. the sister half: a Master of it takes it to Advanced and no further;
//   2. other professions: two halves at novice, taught by a Master (as before);
//   3. one extra class at novice, taught by a Master of that class, never past novice;
//   4. nothing else is taught past novice.
// The rules are checked on the progression record and through the real
// /apprentice offer and /yes, the line the look prompt's Take on sends.
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;

const w = standIn.world({ name: 'learning-rules-9574', settings: { thornswoodServer: 'dev' } });
const master = w.person(0xff009574, { profileId: 1100, name: 'Hroldan' });
const learner = w.person(0xff009575, { profileId: 1102, name: 'Ingrid' });
const third = w.person(0xff009576, { profileId: 1104, name: 'Sigrun' });
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { w.done(); t.done(); return; }
[master, learner, third].forEach(w.arrive);
w.run(30000);
const box = w.box(), P = box.__thornswoodProgression, C = box.__thornswoodCharacter;
function state(actor) { return w.prop(actor, 'thornswoodCharacter'); }

// The rules on the record.
yes('the limits say one extra class and a sister half that stops at Advanced',
  P.TABLE.limits.extraClasses === 1 && P.TABLE.limits.sisterCeiling === 'advanced' && P.TABLE.limits.secondaries === 2);

let fisherMaster = P.pickClass(P.fresh(), 'fisher').state;
fisherMaster.ranks.fisher = 'master';
let me = P.pickProfession(P.pickClass(P.fresh(), 'miner').state, 'smith', 'platewright').state;
let taught = P.teachClass(me, fisherMaster, 'fisher', { id: 1, name: 'Hroldan', at: 0 });
yes('a Master Fisher teaches a Miner novice Fisher', taught.ok && taught.state.ranks.fisher === 'novice' &&
  taught.state.classTaught.join() === 'fisher' && taught.state.cls === 'miner');
yes('the taught class opens its verb beside the own class', P.canDo(taught.state, 'fish') && P.canDo(taught.state, 'mine') &&
  !P.canDo(taught.state, 'loot'));
yes('the taught class never climbs past novice', P.nextRank(taught.state, 'fisher') === null &&
  !P.rankUp(taught.state, 'fisher', null).ok);
let worked = P.creditWork(taught.state, 'fish', null, 400);
yes('work in a taught class waits at the threshold and never raises it', worked.ok && worked.state.ranks.fisher === 'novice' &&
  P.workDone(worked.state, 'fisher') === 100 && !worked.raised);
let hunterMaster = P.pickClass(P.fresh(), 'hunter').state;
hunterMaster.ranks.hunter = 'master';
yes('one extra class in a life: a second is refused', !P.teachClass(taught.state, hunterMaster, 'hunter', null).ok);
yes('only a Master of the class teaches it', !P.teachClass(me, P.pickClass(P.fresh(), 'fisher').state, 'fisher', null).ok);
yes('nobody is taught their own class', !P.teachClass(me, (function () {
  const m = P.pickClass(P.fresh(), 'miner').state; m.ranks.miner = 'master'; return m; })(), 'miner', null).ok);
let ended = P.release(taught.state, 'fisher', 1);
yes('ending it takes the class away and still counts it', ended.ok && ended.ended === 'class' &&
  !P.canDo(ended.state, 'fish') && !ended.state.ranks.fisher && ended.state.classUntaught.join() === 'fisher' &&
  !P.teachClass(ended.state, hunterMaster, 'hunter', null).ok);
yes('a class a Master taught cannot be taken as your own class until it is ended',
  !P.changeChoice(taught.state, 'class', 'fisher').ok);

// The sister half stops at Advanced.
let plateMaster = P.pickProfession(P.fresh(), 'smith', 'platewright').state;
plateMaster.ranks.platewright = 'master';
let edge = P.pickProfession(P.pickClass(P.fresh(), 'miner').state, 'smith', 'edgewright').state;
let on = P.takeOn(edge, plateMaster, 'platewright', { id: 1 });
let climbed = P.creditWork(on.state, 'platewright', plateMaster, 100);
yes('a Master takes the sister half from novice to Advanced', climbed.ok && climbed.state.ranks.platewright === 'advanced');
let more = P.creditWork(climbed.state, 'platewright', plateMaster, 400);
yes('and no further: the count waits at the Expert threshold with the Master still there',
  more.state.ranks.platewright === 'advanced' && P.workDone(more.state, 'platewright') === 250 &&
  P.nextRank(more.state, 'platewright') === null);
let again = P.release(more.state, 'platewright', 1);
yes('at Advanced a Master cannot take the sister half on again', again.ok &&
  !P.takeOn(again.state, plateMaster, 'platewright', { id: 1 }).ok);
yes('the own half still climbs to Master', P.nextRank(more.state, 'edgewright') === 'advanced');

// Outside trades: two halves of other professions, novice, as before.
let chef = P.pickProfession(P.fresh(), 'cook', 'hearthcook').state; chef.ranks.hearthcook = 'master';
let out = P.teach(edge, chef, 'hearthcook', null);
yes('an outside trade is still taught at novice and never climbs', out.ok && out.state.ranks.hearthcook === 'novice' &&
  P.nextRank(out.state, 'hearthcook') === null);

// Through the server: the Master's offer and the learner's yes.
const ms = P.pickProfession(P.pickClass(P.fresh(), 'fisher').state, 'cook', 'hearthcook').state;
ms.ranks.fisher = 'master';
C.writeState(master, ms, true);
C.writeState(learner, P.pickProfession(P.pickClass(P.fresh(), 'miner').state, 'smith', 'platewright').state, true);
w.say(master, '/apprentice ' + learner.toString(16) + ' fisher');
w.run(2000);
w.say(learner, '/yes');
w.run(2000);
yes('the /apprentice offer and /yes teach a class through the server', (state(learner).classTaught || []).join() === 'fisher' &&
  state(learner).ranks.fisher === 'novice' && state(learner).masters.fisher.id === master &&
  (state(master).apprentices || []).some(function (r) { return r.id === learner && r.half === 'fisher' && r.kind === 'class'; }));
const appr = C.forPanel(C.stateOf(learner), false, learner).apprentice;
yes('the K panel lists the taught class and counts it', !!appr && appr.classUsed === 1 && appr.classOf === 1 &&
  appr.by.some(function (r) { return r.half === 'fisher' && r.kind === 'class' && r.stands; }));
const mappr = C.forPanel(C.stateOf(master), false, master).apprentice;
yes('the Master\'s K panel lists them, and Fisher among what they are a Master of', !!mappr &&
  mappr.took.some(function (r) { return r.half === 'fisher' && r.kind === 'class'; }) && mappr.mastered.indexOf('fisher') !== -1);
w.say(learner, '/apprentice leave fisher');
w.run(2000);
yes('the learner ends it, and both sides are cleared', !(state(learner).classTaught || []).length &&
  (state(learner).classUntaught || []).join() === 'fisher' && !(state(master).apprentices || []).length);
w.done();
t.done();
