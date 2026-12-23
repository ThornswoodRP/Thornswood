'use strict';
// #6737: class replacement through the real queued command and progression
// record. Only the class changes; repeated choices cannot stack bonuses.
const standIn = require('../../tests/stand-in-server.js');
const fs = require('fs'), path = require('path');
const t = standIn.checks(), yes = t.yes;

for (const server of ['dev', 'main']) {
  const w = standIn.world({ name: 'setclass-' + server, settings: {
    thornswoodServer: server, thornswoodPlaytesters: [1000],
    thornswoodDevs: [1002], thornswoodAdmins: [1004]
  } });
  const tester = w.person(0xff006740, { profileId: 1000, name: 'Brenna' });
  const staff = w.person(0xff006741, { profileId: 1002, name: 'Sera' });
  const admin = w.person(0xff006742, { profileId: 1004, name: 'Alva' });
  const other = w.person(0xff006743, { profileId: 1006, name: 'Dagny Iron Hand' });
  yes(server + ': the whole gamemode loads', w.boot());
  if (!w.loaded()) { w.done(); break; }
  [tester, staff, admin, other].forEach(w.arrive);
  w.run(30000);
  const box = w.box(), P = box.__thornswoodProgression, C = box.__thornswoodCharacter;
  function seed(actor) {
    let s = P.pickClass(P.fresh(), 'miner').state;
    s = P.pickProfession(s, 'warrior', 'berserker').state;
    s.ranks.miner = 'expert'; s.work.miner = 13;
    s.ranks.berserker = 'advanced'; s.work.berserker = 17;
    s.tree.might += 2; s.points = 7;
    C.writeState(actor, s, true);
  }
  [tester, staff, admin, other].forEach(seed);
  let changes = P.pickClass(P.fresh(), 'miner').state;
  changes.points=12; changes.ranks.miner='expert';
  let firstChange=P.changeChoice(changes,'class','hunter');
  // #9573 (Patrick, 20 Dec 2026, q-prof-change-points-2 A): the old pick's placed
  // points come back as free points, and the new pick places none of its own.
  yes(server + ': ordinary class change is free once, loses old standing and frees the Miner\'s placed Might',
    firstChange.ok && firstChange.state.points===13 && firstChange.state.ranks.hunter==='novice' &&
    !firstChange.state.ranks.miner && P.changeCost(firstChange.state,'class')===5 &&
    !firstChange.state.tree.might && !firstChange.state.tree.precision && !Object.keys(firstChange.state.placed).length);
  let secondChange=P.changeChoice(firstChange.state,'class','gatherer');
  yes(server + ': second class change costs five and raises the next cost to ten',
    secondChange.ok && secondChange.state.points===8 && P.changeCost(secondChange.state,'class')===10 &&
    !secondChange.state.tree.burden);
  yes(server + ': insufficient points refuse a further class change without altering state',
    !P.changeChoice(secondChange.state,'class','miner').ok && secondChange.state.cls==='gatherer');
  let craft = P.pickProfession(P.fresh(),'warrior','berserker').state;
  craft.points=8;
  let profChange=P.changeChoice(craft,'profession','warrior','bulwark');
  yes(server + ': profession choice has its own independent free change, and frees the three points Warrior and Berserker placed',
    profChange.ok && profChange.state.points===11 && P.changeCost(profChange.state,'profession')===5 &&
    P.changeCost(profChange.state,'class')===0 && !profChange.state.tree.resilience && !profChange.state.tree.might &&
    !profChange.state.tree.vitality);
  let both = P.pickProfession(P.pickClass(P.fresh(),'miner').state,'smith','platewright').state;
  both.tree.might += 1; both.points = 0;
  let keepProf = P.changeChoice(both,'class','fisher');
  yes(server + ': a class change frees only the class\'s point; the profession\'s placed points and points spent from ranks stay',
    keepProf.ok && keepProf.state.points===1 && keepProf.state.tree.might===2 && keepProf.state.placed.might===1 &&
    keepProf.state.placed.burden===1 && keepProf.state.placed.resilience===1 && !keepProf.state.tree.vigor);

  // Patrick, 16 Dec 2026, U33 ("Secondary professions": "No Change"): a
  // change leaves the outside trades, their Masters and their count, and a
  // profession that owns one cannot be the new one. The staff test command
  // still asks for the teaching to end first.
  let master = P.pickProfession(P.fresh(), 'cook', 'hearthcook').state; master.ranks.hearthcook = 'master';
  let learner = P.pickProfession(P.fresh(), 'warrior', 'berserker').state;
  learner = P.teach(learner, master, 'hearthcook', { id: 7, name: 'Hilde', at: 1 }).state;
  let kept = P.changeChoice(learner, 'profession', 'smith', 'platewright');
  yes(server + ': a profession change keeps the outside trade, its Master and its count',
    kept.ok && kept.state.prof === 'smith' && kept.state.taught.join() === 'hearthcook' &&
    kept.state.ranks.hearthcook === 'novice' && kept.state.masters.hearthcook.id === 7 && !kept.state.ranks.berserker);
  let clash = P.changeChoice(learner, 'profession', 'cook', 'confectioner');
  yes(server + ': a profession that owns one of the outside trades cannot be the new one',
    !clash.ok && /Hearthcook is one of your outside trades/.test(clash.why));
  yes(server + ': the staff test command still asks for the teaching to end first',
    !P.setProfessionForTesting(learner, 'smith', 'platewright').ok);
  // U34 ("Recipes and spells from the old one": "Gone with it"): the old
  // profession's spells leave the kept history, a tome's stay, and its
  // unspent spell points wait for a change back as before.
  let oldMage = P.pickProfession(P.fresh(), 'mage', ['destruction', 'restoration']).state;
  oldMage.spells.known = ['Flames', 'Firebolt', 'Healing']; oldMage.spells.points = 2;
  oldMage.spellHistory = { spells: [], staffSpells: [], points: {}, otherSpells: ['Skyrim.esm:0x1234'] };
  let away = P.changeChoice(oldMage, 'profession', 'warrior', 'berserker');
  yes(server + ': changing away from Mage takes its spells out of the history and keeps the tome\'s',
    away.ok && away.state.spellHistory.spells.length === 0 && away.state.spellHistory.otherSpells.join() === 'Skyrim.esm:0x1234');
  away.state.points = 5;
  let back = P.changeChoice(away.state, 'profession', 'mage', ['destruction', 'alteration']);
  yes(server + ': changing back brings no old spell back, and the old unspent points, not new ones',
    back.ok && back.state.spellHistory.spells.length === 0 && back.state.spells.points === 2);
  let swap = P.changeChoice(oldMage, 'profession', 'mage', ['destruction', 'alteration']);
  yes(server + ': a Mage who swaps a school loses only that school\'s spells',
    swap.ok && swap.state.spellHistory.spells.join() === 'Flames,Firebolt');
  yes(server + ': the staff test command keeps the whole history',
    P.setProfessionForTesting(oldMage, 'warrior', 'berserker').state.spellHistory.spells.length === 3);

  function state(actor) { return w.prop(actor, 'thornswoodCharacter'); }
  function rules(actor) { const s = state(actor); delete s.panel; delete s.asked; return JSON.stringify(s); }
  function records() {
    const file = path.join(w.dir, 'for-bot', 'moderation.log');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  }
  function command(actor, text) { w.say(actor, text); }
  function denied(actor, text, target) {
    const before = rules(target), n = records().length;
    command(actor, text);
    return before === rules(target) && records().length === n;
  }
  const freeState=P.clone(C.stateOf(other)); freeState.choiceChanges={class:3,profession:2};
  C.writeState(other,freeState,true);
  command(admin,'/resetprogression class #1006');
  yes(server + ': an admin can restore free class change without touching profession',P.changeCount(state(other),'class')===0 &&
    P.changeCount(state(other),'profession')===2);
  yes(server + ': ordinary characters cannot reset progression',denied(tester,'/resetprogression tree #1006',other));
  const bought=P.clone(C.stateOf(other)); bought.tree.might=(bought.placed.might||0)+2; bought.points=3;
  C.writeState(other,bought,true);
  command(admin,'/resetprogression tree #1006');
  yes(server + ': admin tree reset returns spent points but preserves placed ones',state(other).points===5 &&
    state(other).tree.might===state(other).placed.might);
  const inventory = JSON.stringify(w.row(tester).inventory);
  const original = state(tester);
  command(tester, '/setclass hunter');
  yes(server + ': queued self class change selects the new class at novice',
    state(tester).cls === 'hunter' && state(tester).ranks.hunter === 'novice');
  if (state(tester).cls !== 'hunter') { w.done(); break; }
  yes(server + ': old class standing and work leave the saved record',
    !Object.hasOwn(state(tester).ranks, 'miner') && !Object.hasOwn(state(tester).work, 'miner'));
  yes(server + ': spent points and profession progress are preserved',
    state(tester).tree.might - state(tester).placed.might === 2 && state(tester).points === 7 &&
    state(tester).ranks.berserker === 'advanced' && state(tester).work.berserker === 17);
  yes(server + ': old class effects leave and the new class effect appears in the panel',
    state(tester).tree.might === 4 && state(tester).placed.might === 2 &&
    state(tester).tree.precision === 1 && state(tester).panel.class === 'hunter');
  yes(server + ': inventory is unchanged, with no repeat starter kit', JSON.stringify(w.row(tester).inventory) === inventory);
  yes(server + ': gathering permissions follow the new class immediately',
    P.canDo(state(tester), 'loot') && !P.canDo(state(tester), 'mine'));
  const roleHelp = box.__thornswoodCommandTools;
  yes(server + ': playtest help lists self setclass, and admin help adds targeting',
    roleHelp.help('playtester').filter(h => h.word === '/setclass').every(h => !h.syntax.includes('for <person>')) &&
    roleHelp.help('admin').some(h => h.word === '/setclass' && h.syntax.includes('for <person>')));
  command(tester, '/setclass miner');
  command(tester, '/setclass hunter');
  command(tester, '/setclass miner');
  yes(server + ': repeated A to B to A does not stack points or placement bonuses',
    state(tester).points === original.points && JSON.stringify(state(tester).tree) === JSON.stringify(original.tree) &&
    JSON.stringify(state(tester).placed) === JSON.stringify(original.placed) &&
    state(tester).ranks.miner === 'novice' && JSON.stringify(w.row(tester).inventory) === inventory);
  yes(server + ': the successful change is recorded with old and new classes',
    records().some(r => r.did === 'setclass' && r.by === 1000 && r.who === 1000 && r.from === 'miner' && r.to === 'hunter'));
  for (const actor of [tester, staff]) {
    yes(server + ': a non-admin cannot change another character\'s class', denied(actor, '/setclass hunter for Dagny Iron Hand', other));
  }
  yes(server + ': an ordinary account cannot change its own class', denied(other, '/setclass hunter', other));
  command(admin, '/setclass farmer for Dagny Iron Hand');
  yes(server + ': an admin can change another named character\'s class', state(other).cls === 'farmer');
  for (const text of ['/setclass', '/setclass constructor', '/setclass __proto__', '/setclass thief',
    '/setclass hunter extra', '/setclass hunter for', '/setclass hunter for Nobody']) {
    yes(server + ': invalid input changes nothing: ' + text, denied(tester, text, tester));
  }
  yes(server + ': selecting the current class does not grant anything', denied(tester, '/setclass miner', tester));

  const module = box.__thornswoodStaffProgression;
  const saved = rules(tester), count = records().length;
  module.command({ proven: false }, '/setclass', ['/setclass', 'hunter'], 1000, tester);
  yes(server + ': a missing connection proof cannot change class', rules(tester) === saved && records().length === count);
  const pass = box.__thornswoodPassSeen.passes[1000];
  delete box.__thornswoodPassSeen.passes[1000];
  module.command({ proven: true }, '/setclass', ['/setclass', 'hunter'], 1000, tester);
  yes(server + ': a missing launcher pass cannot change class', rules(tester) === saved && records().length === count);
  box.__thornswoodPassSeen.passes[1000] = pass;

  const set = box.mp.set;
  box.mp.set = function (id, key, value) {
    if (id === tester && key === 'thornswoodCharacter') throw new Error('fixture: character write refused');
    return set(id, key, value);
  };
  try { yes(server + ': a failed saved-property write leaves the class and audit unchanged', denied(tester, '/setclass hunter', tester)); }
  finally { box.mp.set = set; }
  const write = C.writeState;
  C.writeState = function () { throw new Error('fixture: atomic history save refused'); };
  try {
    const heard = w.heard(tester).length;
    yes(server + ': a thrown history save is refused before class feedback or audit',
      denied(tester, '/setclass hunter', tester) &&
      w.heardSince(tester, heard).some(line => /could not be saved/.test(line)));
  } finally { C.writeState = write; }

  let mage = P.pickClass(P.fresh(), 'miner').state;
  mage = P.pickProfession(mage, 'mage', ['destruction', 'restoration']).state;
  mage = P.creditWork(mage, 'destruction', null, 100).state;
  C.writeState(tester, mage, true);
  const spells = JSON.stringify(state(tester).spells), schools = JSON.stringify(state(tester).schools);
  command(tester, '/setclass gatherer');
  yes(server + ': class replacement preserves mage school ranks and spell points',
    state(tester).cls === 'gatherer' && state(tester).ranks.destruction === 'advanced' &&
    state(tester).ranks.restoration === 'novice' && JSON.stringify(state(tester).spells) === spells &&
    JSON.stringify(state(tester).schools) === schools);
  const persisted = rules(tester);
  yes(server + ': the saved class and effects survive restart', w.restart().loaded && rules(tester) === persisted);
  yes(server + ': no command, timer or missing engine method failed',
    w.faults.length === 0 && w.threw.length === 0 && Object.keys(w.missing).length === 0);
  w.done();
}
t.done();
