'use strict';
/*
  test-scenario-pets.js

  Scenario: systems/pets.md

  #8109. Pets, end to end: the WHOLE of game/gamemode.js over the stand-in
  server (tests/stand-in-server.js), every step a message the engine sends
  in the order it sends them. E on a stray or a pet is the front plugin's
  /merchant e <id> through the voice queue, as for anybody pressed; the
  panel's buttons are /pet and the button, as the panel sends them; what
  the panel draws is the thornswoodPetView property the server writes for
  the person who pressed. The stray is placed by the server (mp.place) and
  admitted by the NPC population like any spawn.

  Brenna went in at tier 4 of Bleak Falls Barrow and carries three raw beef.
  Aldis is beside her with nothing it eats.

    A  At start each den has a stray: the Bleak Falls dog stands in tier 4's
       copy of its room, at its spot, and the population holds it as a
       spawn of this run that staff cannot kill or despawn.
    B  Aldis presses E on it: the panel says what it wants and that he does
       not carry it, and Tame is off. Tame anyway is refused and nothing is
       taken.
    C  Brenna presses E: all three conditions are met. Tame takes the beef,
       writes the dog on her character, and the dog follows her: the NPC
       runtime holds it as hers.
    D  Aldis presses E on Brenna's dog: it is somebody's pet, and no panel.
    E  Brenna goes through a door into Whiterun: the dog is set down beside
       her.
    F  She leaves the world: the dog goes. She comes back: a dog comes out
       beside her, hers, and only one.
    G  A restart: the dog is still on her character and comes out beside
       her when she arrives; the den has a new stray.
    H  The dog dies: its body gives no kill and nothing to search; Brenna is
       told, and after the wait the dog comes back to her.
    I  Let it go, asked twice: the record is wiped and the dog is gone for
       good.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  How a pet walks after its owner on a navmesh, and the rules of the table,
  are driven in game/tests/test-8109-pets.js; the stand-in serves no navmesh,
  so here the dog is always set down beside its owner.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-pets.js
*/
const fs = require('fs');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const PETS = JSON.parse(fs.readFileSync(path.join(standIn.REPO_DIR, 'game', 'data', 'pets.json'), 'utf8'));
const TIERS = JSON.parse(fs.readFileSync(path.join(standIn.REPO_DIR, 'game', 'data', 'dungeon-tiers.json'), 'utf8'));
const DEN = PETS.dens.find(function (d) { return d.key === 'bleak-falls-dog'; });
const BLEAK = TIERS.places.find(function (p) { return p.name === DEN.place; });
const ROOM = BLEAK.copies[String(DEN.tier)].cells[DEN.room];
yes('P0 the Bleak Falls dog\'s den is in tier 4\'s copy of its room (' + ROOM + ')', /Thornswood-Content\.esp$/.test(ROOM));

const w = standIn.world({ name: 'pets' });
Object.keys(PETS.kinds).forEach(function (k) { w.record(PETS.kinds[k].base, 'NPC_'); });
const BEEF = w.idOf('65c99:Skyrim.esm');
const WHITERUN = '1a26f:Skyrim.esm';
const near = [DEN.pos[0] + 120, DEN.pos[1], DEN.pos[2]];
const BRENNA = w.person(0xff001500, { profileId: 1000, name: 'Brenna', cell: ROOM, pos: near,
  inventory: { entries: [{ baseId: BEEF, count: 3 }, { baseId: 0xf, count: 40 }] } });
const ALDIS = w.person(0xff001501, { profileId: 1001, name: 'Aldis', cell: ROOM, pos: [near[0] + 40, near[1], near[2]] });
const ALL = [BRENNA, ALDIS];
ALL.forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
ALL.forEach(w.arrive);
w.run(10000);

const hex = function (id) { return (id >>> 0).toString(16); };
function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
function view(a) { return w.prop(a, 'thornswoodPetView') || {}; }
function press(a, ref) { w.say(a, '/merchant e ' + hex(ref)); return view(a); }
function button(a, what) { w.say(a, '/pet ' + what); return view(a); }
function strayOf(key) {
  const out = [];
  w.online();
  for (const id of w.mp().getLoadedNpcIds()) {
    const m = w.prop(id, 'thornswoodNpcPet');
    if (m && m.den === key && !w.prop(id, 'isDead')) { out.push(id); }
  }
  return out;
}
function petsOf(owner) {
  const out = [];
  for (const id of w.mp().getLoadedNpcIds()) {
    const m = w.prop(id, 'thornswoodNpcPet');
    if (m && m.owner === owner && !w.prop(id, 'isDead')) { out.push(id); }
  }
  return out;
}
const pop = function () { return w.box().__thornswoodNpcPopulation; };

// ------------------------------------------------------------- A. the den --
let strays = strayOf('bleak-falls-dog');
const DOG = strays[0];
yes('A1 the den has one stray (' + strays.map(hex).join(', ') + ')', strays.length === 1);
yes('A1 a dog, in tier 4\'s copy of the room, at its spot (' + (DOG && w.row(DOG).worldOrCellDesc) + ')',
    !!DOG && w.row(DOG).baseDesc === PETS.kinds.dog.base && w.row(DOG).worldOrCellDesc === ROOM &&
    Math.hypot(w.row(DOG).pos[0] - DEN.pos[0], w.row(DOG).pos[1] - DEN.pos[1]) < 1);
yes('A2 every den has its stray (' + PETS.dens.map(function (d) { return d.key + ' ' + strayOf(d.key).length; }).join(', ') + ')',
    PETS.dens.every(function (d) { return strayOf(d.key).length === 1; }));
yes('A3 the population holds it as a spawn of this run, which staff cannot kill or despawn',
    !!DOG && pop().isTemporary(DOG) === true && pop().staffKillable(DOG) === false &&
    !pop().spawned().some(function (s) { return s.id === DOG; }));

// --------------------------------------------------------- B. not enough --
let v = press(ALDIS, DOG);
yes('B1 Aldis presses E: the panel opens on the stray (' + v.title + ')', v.open === true && v.title === 'A stray dog');
yes('B1 it says he carries none of what it wants, and Tame is off (' + JSON.stringify(v.meets) + ')',
    (v.meets || []).length === 3 && v.meets[2].ok === false && /You carry 0 of the 3/.test(v.meets[2].text) &&
    (v.buttons || []).some(function (b) { return b.do === 'tame' && b.off === true; }));
v = button(ALDIS, 'tame');
yes('B2 Tame anyway is refused with the reason, and nothing is written (' + v.note + ')',
    v.open === true && /It wants 3 pieces/.test(v.note) && !w.prop(ALDIS, 'thornswoodPet'));
button(ALDIS, 'close');
yes('B2 Leave closes the panel', view(ALDIS).open === false);

// ---------------------------------------------------------------- C. tame --
v = press(BRENNA, DOG);
yes('C1 Brenna presses E: all three conditions are met (' + JSON.stringify((v.meets || []).map(function (m) { return m.ok; })) + ')',
    (v.meets || []).length === 3 && v.meets.every(function (m) { return m.ok; }) &&
    (v.buttons || []).some(function (b) { return b.do === 'tame' && !b.off; }));
v = button(BRENNA, 'tame');
const rec = w.prop(BRENNA, 'thornswoodPet');
yes('C2 Tame takes the three beef (' + w.count(BRENNA, BEEF) + ' left)', w.count(BRENNA, BEEF) === 0);
yes('C2 writes the dog on her character (' + JSON.stringify(rec) + ')', !!rec && rec.kind === 'dog' && rec.from === 'Bleak Falls Barrow');
yes('C2 tells her it is hers, and the panel closes (' + last(BRENNA) + ')', /It is yours now\./.test(last(BRENNA)) && v.open === false);
yes('C3 the dog is marked hers', JSON.stringify(w.prop(DOG, 'thornswoodNpcPet')) === JSON.stringify({ run: w.prop(DOG, 'thornswoodNpcCommanded').run, owner: BRENNA }));

// ------------------------------------------------------- D. somebody's --
const aldisHeard = w.heard(ALDIS).length;
const aldisView = JSON.stringify(view(ALDIS));
press(ALDIS, DOG);
yes('D1 Aldis presses E on Brenna\'s dog: it is somebody\'s pet (' + w.heardSince(ALDIS, aldisHeard).join(' | ') + ')',
    w.heardSince(ALDIS, aldisHeard).some(function (l) { return /This dog is somebody's pet\./.test(l); }) &&
    JSON.stringify(view(ALDIS)) === aldisView);

// --------------------------------------------------------------- E. door --
w.moveTo(BRENNA, WHITERUN, [100, 200, 0]);
w.run(5000);
yes('E1 through a door into Whiterun, the dog is set down beside her (' + w.row(DOG).worldOrCellDesc + ' ' + w.row(DOG).pos.join(',') + ')',
    w.row(DOG).worldOrCellDesc === WHITERUN && Math.hypot(w.row(DOG).pos[0] - 100, w.row(DOG).pos[1] - 200) < 1);

// --------------------------------------------------------- F. away, back --
w.leave(BRENNA);
w.run(5000);
yes('F1 she leaves the world: the dog goes (' + petsOf(BRENNA).map(hex).join(', ') + ')', petsOf(BRENNA).length === 0);
w.moveTo(BRENNA, WHITERUN, [300, 200, 0]);
w.arrive(BRENNA);
w.run(5000);
let mine = petsOf(BRENNA);
yes('F2 she comes back: one dog comes out beside her (' + mine.map(hex).join(', ') + ')',
    mine.length === 1 && w.row(mine[0]).worldOrCellDesc === WHITERUN && Math.hypot(w.row(mine[0]).pos[0] - 300, w.row(mine[0]).pos[1] - 200) < 1 &&
    w.row(mine[0]).baseDesc === PETS.kinds.dog.base);
w.run(10000);
yes('F2 and only one, after a while', petsOf(BRENNA).length === 1);

// ------------------------------------------------------------ G. restart --
const petsBefore = petsOf(BRENNA);
const r = w.restart();
yes('G1 the server restarts', r.loaded);
ALL.forEach(w.arrive);
w.run(60000);
mine = petsOf(BRENNA);
const before = petsBefore;
yes('G1 the dog is still on her character and comes out beside her (' + JSON.stringify(w.prop(BRENNA, 'thornswoodPet')) + ', ' + mine.map(hex).join(', ') + ')',
    !!w.prop(BRENNA, 'thornswoodPet') && mine.length === 1 && w.row(mine[0]).worldOrCellDesc === WHITERUN);
yes('G1 the dog left standing by the last run is taken out of the world (' + before.map(hex).join(', ') + ')',
    before.length === 1 && before.every(function (id) { return !w.row(id); }) && mine[0] !== before[0]);
yes('G2 the den has a stray again (' + strayOf('bleak-falls-dog').map(hex).join(', ') + ')', strayOf('bleak-falls-dog').length === 1);

// --------------------------------------------------------- H. it falls --
const DOG2 = mine[0];
w.moveTo(ALDIS, WHITERUN, [320, 200, 0]);
const heardB = w.heard(BRENNA).length;
const credit = JSON.stringify(w.prop(ALDIS, 'thornswoodCharacter'));
w.die(DOG2, ALDIS, null);
w.run(5000);
yes('H1 the dog dies: Brenna is told it comes back in 30 minutes (' + w.heardSince(BRENNA, heardB).join(' | ') + ')',
    w.heardSince(BRENNA, heardB).some(function (l) { return /has fallen\. It finds its way back to you in 30 minutes\./.test(l); }));
yes('H1 and its death is nobody\'s kill', JSON.stringify(w.prop(ALDIS, 'thornswoodCharacter')) === credit);
w.run(31 * 60000);
mine = petsOf(BRENNA);
yes('H2 after the wait the dog comes back to her (' + mine.map(hex).join(', ') + ')', mine.length === 1 && mine[0] !== DOG2);

// ----------------------------------------------------------- I. let go --
v = press(BRENNA, mine[0]);
yes('I1 E on her dog: its own panel, with Stay here and Let it go (' + JSON.stringify((v.buttons || []).map(function (b) { return b.do; })) + ')',
    v.title === 'Your dog' && JSON.stringify(v.buttons.map(function (b) { return b.do; })) === '["close","free","stay"]');
v = button(BRENNA, 'free');
yes('I2 Let it go asks again', JSON.stringify((v.buttons || []).map(function (b) { return b.do; })) === '["close","freeyes"]');
button(BRENNA, 'freeyes');
w.run(5000);
yes('I3 then it is gone, and her character holds no pet', petsOf(BRENNA).length === 0 && w.prop(BRENNA, 'thornswoodPet') === null);
w.run(60 * 60000);
yes('I3 for good', petsOf(BRENNA).length === 0);

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error (' + w.logged(/\] on[A-Z][A-Za-z]+ threw|\[pets\].*threw/).slice(0, 2).join(' | ') + ')',
    w.logged(/\] on[A-Z][A-Za-z]+ threw|\[pets\].*threw/).length === 0);
t.done(w);
