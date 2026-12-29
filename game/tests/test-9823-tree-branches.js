'use strict';
/*
  test-9823-tree-branches.js

  #9823. The skill tree's Combat, Magic and Stealth branches, as Patrick
  approved the drawing on 16 Dec and set 5 points a skill on 18 Dec. The whole
  of game/gamemode.js over the stand-in server, and the rules read straight
  from it:

    A  The tree has the drawing's four branches in its order, Body's fifteen
       skills and the eighteen of Combat, Magic and Stealth, each with the
       drawing's words and a cap of 5.
    B  What a point gives is named by the engine's own actor values, so the
       server's hits (valueAdds) and the client both take it.
    C  The gates: an unlock bought first, a school held, and a skill whose
       point the game cannot give yet takes none and says why.
    D  What the points add up to, and a perk that is not in the game yet is
       not counted held.
    E  The view the menu draws carries the tree, with this character's points.
    F  What the tree does to a hit the server works out (hitMods, the engine
       fork's HitMods.h): the points in Backstab, Mounted and Dual wield, and
       every perk of a hit, written on the character with every write.
    G  A point in Conjuration makes a summon last a twentieth longer
       (summonLengthOf, which summons.ts reads when it makes the summon).

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-9823-tree-branches.js
*/
const standIn = require('../../tests/stand-in-server.js');
const fs = require('fs'), path = require('path');
const t = standIn.checks(), yes = t.yes;

const w = standIn.world({ name: 'tree-branches' });
const who = w.person(0xff009823, { profileId: 9823, name: 'Brenna' });
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { t.done(w); return; }
w.arrive(who);
w.run(5000);
const box = w.box(), P = box.__thornswoodProgression, C = box.__thornswoodCharacter;

// ---- A -----------------------------------------------------------------
const DRAWN = {
  Body: ['vitality', 'fortitude', 'might', 'resilience', 'toughness', 'capacity', 'clarity', 'potency',
         'ward', 'efficiency', 'endurance', 'vigor', 'agility', 'burden', 'precision'],
  Combat: ['onehanded', 'twohanded', 'archery', 'dualwield', 'block', 'lightarmour', 'heavyarmour',
           'unarmed', 'mounted'],
  Magic: ['destruction', 'restoration', 'alteration', 'conjuration', 'illusion'],
  Stealth: ['sneak', 'lockpicking', 'pickpocket', 'backstab']
};
const tree = P.treeBranches(P.fresh());
yes('A the branches are the drawing\'s, in its order',
  JSON.stringify(tree.map(b => b.name)) === JSON.stringify(['Body', 'Combat', 'Magic', 'Stealth']));
for (const b of tree) {
  const keys = [].concat(...b.groups.map(gr => gr.skills.map(k => k.key)));
  yes('A ' + b.name + ' has the drawing\'s skills', JSON.stringify(keys) === JSON.stringify(DRAWN[b.name]), keys.join(','));
}
const all = [].concat(...tree.map(b => [].concat(...b.groups.map(gr => gr.skills))));
yes('A every skill has what a point gives, a perk and what it does, and a cap of 5',
  all.every(k => k.perPoint && k.perk && k.perk.name && k.perk.does && k.cap === 5),
  all.filter(k => !(k.perPoint && k.perk.name && k.perk.does && k.cap === 5)).map(k => k.key).join(','));
const one = all.find(k => k.key === 'onehanded');
yes('A One-handed reads as drawn', one.name === 'One-handed' && one.perPoint === '+5% one-handed damage' &&
  one.perk.name === 'Riposte' && one.perk.does === 'A hit straight after a block deals 30% more');

// ---- B -----------------------------------------------------------------
/*
  The engine's names, libespm ActorValue.h in the fork. Read from the engine
  checkout when it is there; this list is what that file says for the values
  used, so the check holds without one.
*/
let engineNames = ['OneHandedMod', 'TwoHandedMod', 'MarksmanMod', 'BlockMod', 'LightArmorMod', 'HeavyArmorMod',
  'UnarmedDamage', 'DestructionPowerMod', 'RestorationPowerMod', 'IllusionPowerMod', 'SneakMod',
  'LockpickingMod', 'PickPocketMod'];
const header = path.join(__dirname, '..', '..', 'engine', 'skymp', 'libespm', 'include', 'libespm', 'ActorValue.h');
if (fs.existsSync(header)) {
  const text = fs.readFileSync(header, 'utf8');
  engineNames = engineNames.filter(n => new RegExp('\\b' + n + '\\b').test(text));
  yes('B every name is in the engine\'s ActorValue.h', engineNames.length === 13, engineNames.join(','));
} else {
  console.log('SKIP  B the engine checkout is not here, so its ActorValue.h is not read');
}
const newKeys = [].concat(DRAWN.Combat, DRAWN.Magic, DRAWN.Stealth);
const gives = newKeys.filter(k => P.TUNING.perPoint[k]);
// Backstab's point is a hit mod (F), not a value the game sets.
yes('B each new skill that takes a point gives an engine value, and those that wait and Backstab give none',
  gives.every(k => Object.keys(P.TUNING.perPoint[k]).every(n => engineNames.indexOf(n) >= 0)) &&
  JSON.stringify(newKeys.filter(k => !P.TUNING.perPoint[k]).sort()) ===
    JSON.stringify(['alteration', 'backstab', 'conjuration', 'dualwield', 'mounted']));

// ---- C -----------------------------------------------------------------
function withPoints(s, n) { s = P.clone(s); s.points = n; return s; }
const plain = withPoints(P.pickClass(P.fresh(), 'miner').state, 10);
let r = P.spendPoint(plain, 'onehanded');
yes('C a point goes in One-handed with nothing needed', r.ok && r.state.tree.onehanded === 1 && r.state.points === 9);
r = P.spendPoint(plain, 'lockpicking');
yes('C Lockpicking needs Pick locks first', !r.ok && /Pick locks first/.test(r.why), r.why);
const locks = P.buyUnlock(plain, 'locks');
r = locks.ok ? P.spendPoint(locks.state, 'lockpicking') : locks;
yes('C with Pick locks bought, a point goes in Lockpicking', r.ok && r.state.tree.lockpicking === 1, r.why);
r = P.spendPoint(plain, 'destruction');
yes('C Destruction is for somebody who holds the school', !r.ok && /holds the Destruction school/.test(r.why), r.why);
const mage = withPoints(P.pickProfession(P.fresh(), 'mage', ['destruction', 'restoration']).state, 4);
r = P.spendPoint(mage, 'destruction');
yes('C a mage who holds Destruction puts a point in it', r.ok && r.state.tree.destruction === 1, r.why);
r = P.spendPoint(mage, 'illusion');
yes('C and not in Illusion, a school they do not hold', !r.ok);
const dual = P.buyUnlock(plain, 'dual');
r = P.spendPoint(plain, 'backstab');
yes('C Backstab needs Sneak attacks first', !r.ok && /Sneak attacks first/.test(r.why), r.why);
const stabber = P.buyUnlock(plain, 'sneak');
r = stabber.ok ? P.spendPoint(stabber.state, 'backstab') : stabber;
yes('C with Sneak attacks bought, a point goes in Backstab', r.ok && r.state.tree.backstab === 1, r.why);
const shut = [].concat(...P.treeBranches(plain).map(b => [].concat(...b.groups.map(gr => gr.skills)))).filter(k => /not set|does not|in the game|count/.test(String(k.why || '')));
yes('C no skill waits for a part of the game any more', shut.length === 0, shut.map(k => k.key + ': ' + k.why).join(', '));
yes('C Dual wield and Mounted need their unlock first', /Dual wield first/.test(P.spendPoint(plain, 'dualwield').why) &&
  /Fight from the saddle first/.test(P.spendPoint(plain, 'mounted').why));
const rider = withPoints(plain, 10);
rider.unlocks = Object.assign({}, rider.unlocks, { ride: true, saddle: true });
yes('C and take a point with it', dual.ok && P.spendPoint(dual.state, 'dualwield').ok && P.spendPoint(rider, 'mounted').ok);
const view = P.treeBranches(plain);
const lp = [].concat(...view.map(b => [].concat(...b.groups.map(gr => gr.skills)))).find(k => k.key === 'lockpicking');
yes('C the tree says why a point cannot go in', !lp.open && /Pick locks/.test(lp.why) && lp.needs.unlock === 'locks');

// ---- D -----------------------------------------------------------------
let s = withPoints(plain, 10);
for (let i = 0; i < 5; i++) s = P.spendPoint(s, 'onehanded').state;
s = P.spendPoint(s, 'unarmed').state;
const sums = P.treeApplies(s);
yes('D five in One-handed is OneHandedMod 25, one in Unarmed is UnarmedDamage 3',
  sums.OneHandedMod === 25 && sums.UnarmedDamage === 3, JSON.stringify(sums));
yes('D five in One-handed holds Riposte, which is in the game', P.perks(s).indexOf('riposte') >= 0);
const filled = P.treeBranches(s)[1].groups[0].skills[0];
yes('D the tree says Riposte is held', filled.key === 'onehanded' && filled.points === 5 && filled.perk.inGame === true &&
  filled.perk.held === true && filled.open === false);
let s2 = withPoints(plain, 10);
for (let i = 0; i < 5; i++) s2 = P.spendPoint(s2, 'sneak').state;
yes('D a full skill whose perk is not in the game yet is not counted held',
  s2.tree.sneak === 5 && P.perks(s2).indexOf('lightstep') < 0);
const step = [].concat(...P.treeBranches(s2)[3].groups.map(gr => gr.skills)).find(k => k.key === 'sneak');
yes('D the tree says the perk is not in the game yet', step.points === 5 &&
  step.perk.inGame === false && step.perk.held === false && step.open === false);
yes('D all five Magic perks are in the game',
  [].concat(...P.treeBranches(plain)[2].groups.map(gr => gr.skills)).every(k => k.perk.inGame));
yes('D all nine Combat perks are in the game',
  [].concat(...P.treeBranches(plain)[1].groups.map(gr => gr.skills)).every(k => k.perk.inGame));

// ---- E -----------------------------------------------------------------
const panel = C.forPanel(s, false, who);
yes('E the view the menu draws carries the tree with this character\'s points',
  panel && Array.isArray(panel.treeBranches) && panel.treeBranches.length === 4 &&
  panel.treeBranches[1].groups[0].skills[0].points === 5);

// ---- F -----------------------------------------------------------------
// Each kind of weapon is good at one thing in anybody's hands (27 Dec 2026).
const EVERYBODY = { swordCriticalChance: 20, bluntArmourMult: 0.75 };
const mods = (own) => JSON.stringify(Object.assign({}, EVERYBODY, own));
yes('F nothing in the tree is what everybody has: a sword\'s criticals and a mace\'s quarter of the armour',
  JSON.stringify(P.hitModsOf(plain)) === mods());
let archer = withPoints(plain, 10);
for (let i = 0; i < 5; i++) archer = P.spendPoint(archer, 'precision').state;
yes('F Lethal Aim: an arrow ignores half the armour', JSON.stringify(P.hitModsOf(archer)) === mods({ bowArmourMult: 0.5 }),
  JSON.stringify(P.hitModsOf(archer)));
let st = withPoints(stabber.state, 10);
for (let i = 0; i < 3; i++) st = P.spendPoint(st, 'backstab').state;
yes('F three in Backstab is a sneak attack three tenths more',
  JSON.stringify(P.hitModsOf(st)) === mods({ sneakAttackMult: 1.3 }), JSON.stringify(P.hitModsOf(st)));
for (let i = 0; i < 2; i++) st = P.spendPoint(st, 'backstab').state;
yes('F five in Backstab holds Assassin: half again on a sneak attack, and a dagger\'s three times that',
  JSON.stringify(P.hitModsOf(st)) === mods({ sneakAttackMult: 1.5, daggerSneakAttackMult: 3 }), JSON.stringify(P.hitModsOf(st)));
let tank = withPoints(plain, 20);
for (const k of ['onehanded', 'block', 'heavyarmour']) for (let i = 0; i < 5; i++) tank = P.spendPoint(tank, k).state;
yes('F Riposte, Shield Wall and Juggernaut each write their names',
  JSON.stringify(P.hitModsOf(tank)) === mods({ afterBlockMult: 1.3, afterBlockSeconds: 2, blockStopsShots: 1, heavySetIncomingMult: 0.9 }),
  JSON.stringify(P.hitModsOf(tank)));
let fighter = withPoints(plain, 20);
for (const k of ['twohanded', 'archery', 'lightarmour', 'unarmed']) for (let i = 0; i < 5; i++) fighter = P.spendPoint(fighter, k).state;
let flesh = P.pickProfession(P.fresh(), 'mage', ['alteration', 'conjuration']).state;
flesh = withPoints(flesh, 10);
for (let i = 0; i < 5; i++) flesh = P.spendPoint(flesh, 'alteration').state;
yes('F Stoneskin is 20 more on an armour spell',
  JSON.stringify(P.hitModsOf(flesh)) === mods({ armourSpellAdd: 20 }), JSON.stringify(P.hitModsOf(flesh)));
yes('F Cleave is a quarter turn to either side, Deadeye a quarter more, and Fleet Foot and Iron Fist nothing here',
  JSON.stringify(P.hitModsOf(fighter)) === mods({ powerSweepAngle: 90, fullDrawMult: 1.25 }), JSON.stringify(P.hitModsOf(fighter)));
let two = withPoints(dual.state, 10), ride = rider;
for (let i = 0; i < 3; i++) { two = P.spendPoint(two, 'dualwield').state; ride = P.spendPoint(ride, 'mounted').state; }
yes('F three in Dual wield is 15% faster, three in Mounted 15% more from the saddle',
  JSON.stringify(P.hitModsOf(two)) === mods({ dualWieldSpeedMult: 1 + 0.05 * 3 }) &&
  JSON.stringify(P.hitModsOf(ride)) === mods({ mountedMult: 1 + 0.05 * 3 }));
let thief = P.buyUnlock(withPoints(plain, 20), 'rob').state;
for (let i = 0; i < 5; i++) thief = P.spendPoint(thief, 'pickpocket').state;
yes('F Light Fingers tells the engine a worn ring may be taken',
  JSON.stringify(P.hitModsOf(thief)) === mods({ pickpocketWornJewellery: 1 }), JSON.stringify(P.hitModsOf(thief)));
yes('F the view carries the speed for the person\'s own game to swing at',
  C.forPanel(two, false, who).swingSpeed === 1 + 0.05 * 3 && C.forPanel(plain, false, who).swingSpeed === 1);
C.writeState(who, tank, true);
yes('F a write puts them on the character for the server\'s hits',
  JSON.stringify(w.prop(who, 'hitMods')) === JSON.stringify(P.hitModsOf(tank)), JSON.stringify(w.prop(who, 'hitMods')));
C.writeState(who, plain, true);
yes('F and a write with none takes them off', JSON.stringify(w.prop(who, 'hitMods')) === mods());

// ---- G -----------------------------------------------------------------
yes('G nothing in Conjuration is a summon of its own length', P.summonLengthOf(plain) === 1);
r = P.spendPoint(plain, 'conjuration');
yes('G Conjuration is for somebody who holds the school', !r.ok && /holds the Conjuration school/.test(r.why), r.why);
let conj = withPoints(P.pickProfession(P.fresh(), 'mage', ['conjuration', 'destruction']).state, 6);
r = P.spendPoint(conj, 'conjuration');
yes('G a mage who holds Conjuration puts a point in it', r.ok && r.state.tree.conjuration === 1, r.why);
for (let i = 0; i < 3; i++) conj = P.spendPoint(conj, 'conjuration').state;
yes('G three in Conjuration is a summon 1.15 times as long',
  Math.abs(P.summonLengthOf(conj) - 1.15) < 1e-9, String(P.summonLengthOf(conj)));
for (let i = 0; i < 2; i++) conj = P.spendPoint(conj, 'conjuration').state;
yes('G five, the cap, is a quarter longer', conj.tree.conjuration === 5 && Math.abs(P.summonLengthOf(conj) - 1.25) < 1e-9);
const conjView = [].concat(...P.treeBranches(conj).map(b => [].concat(...b.groups.map(gr => gr.skills)))).find(k => k.key === 'conjuration');
yes('G the tree draws Conjuration with its points and nothing it waits for',
  conjView.points === 5 && !/not set|not in the game/.test(String(conjView.why || '')), JSON.stringify(conjView.why));
const summonsSrc = fs.readFileSync(path.join(__dirname, '..', 'gamemode', 'summons.ts'), 'utf8');
yes('G summons.ts makes the summon for the caster\'s summonLengthOf',
  /P\.summonLengthOf\(C\.stateOf\(casterId\)\)/.test(summonsSrc) && /summon\.seconds \* lengthOf\(casterId\)/.test(summonsSrc));

// ---- H -----------------------------------------------------------------
// Alteration (#9823): a point is a twentieth more of the time an Alteration
// spell that holds holds. The engine fork gives your own machine the number
// (setCastDurationSchool) and the skill perks block answers every cast with
// it (test-1385-perks.js holds that half).
r = P.spendPoint(plain, 'alteration');
yes('H Alteration is for somebody who holds the school', !r.ok && /holds the Alteration school/.test(r.why), r.why);
let alt = withPoints(P.pickProfession(P.fresh(), 'mage', ['alteration', 'destruction']).state, 6);
yes('H no point in Alteration is its spells\' own time', P.spellLengthOf(alt) === 1);
r = P.spendPoint(alt, 'alteration');
yes('H a mage who holds Alteration puts a point in it', r.ok && r.state.tree.alteration === 1, r.why);
for (let i = 0; i < 4; i++) alt = P.spendPoint(alt, 'alteration').state;
yes('H four in Alteration is 1.2 times as long', alt.tree.alteration === 4 && Math.abs(P.spellLengthOf(alt) - 1.2) < 1e-9,
  String(P.spellLengthOf(alt)));
const charSrc = fs.readFileSync(path.join(__dirname, '..', 'gamemode', 'character.ts'), 'utf8');
const frontSrc = fs.readFileSync(path.join(__dirname, '..', 'plugins', 'thornswood-front.js'), 'utf8');
yes('H the panel view sends spellLength and the front plugin gives it to Alteration (18)',
  /spellLength: P\.spellLengthOf \? P\.spellLengthOf\(s\) : 1/.test(charSrc) &&
  /view\.spellLength/.test(frontSrc) && /sp\.setCastDurationSchool\(0x14, ALTERATION, spellLength\)/.test(frontSrc) &&
  /const ALTERATION = 18;/.test(frontSrc));

t.done(w);
