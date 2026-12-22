'use strict';
/*
  test-scenario-hair-dye.js

  Scenario: systems/hair-dye.md

  #5198. Hair dye, end to end: the WHOLE of game/gamemode.js over the
  stand-in server (tests/stand-in-server.js), every step a message the engine
  sends in the order it sends them. A press on the cooking spot is
  onActivate; the client reports the fire with its /place line, which is what
  finishes or loses a steep; K's and P's buttons send /hairdye, and the
  offer's prompt sends /yes or /no. The dyes are the staff's list,
  game/data/hair-dyes.json. Every roll is made with the dice held at the
  middle, so the colour a dye gives is the list's sum with no wander.

  Dagny is a Haberdasher, Corvin a smith, Brenna a smith with brown hair.
  They are in Windhelm, by a cooking spot.

    A  Corvin, carrying the Copper dye's makings, presses the cooking spot:
       he is told it is a Haberdasher's or Liverywright's work, and nothing
       is taken.
    B  Dagny presses it at the fire: the Copper dye is set to steep for its
       minute, and the cooking menu stays shut without a line saying nothing
       can be made there. Her client reports the fire after the minute: it has steeped,
       the makings and the bottle are gone, and the dye is in her pack as a
       Bowl named for it.
    C  A second steep, and she walks away from the fire before it is done:
       the steep is lost and nothing is taken.
    D  She dyes her own hair: each channel goes the dye's strength of the way
       to the dye's colour, and the dye is used up.
    E  She offers to dye Brenna's hair from across the street: stand closer.
       Beside her: Brenna is asked, and nothing is used or changed until she
       answers. She refuses: nothing. Asked again, she accepts: her hair
       changes, the dye is gone from Dagny's pack, and both are told.
    F  The Hair Wash takes Brenna's hair the wash's strength of the way back
       to the colour she was made with, kept from her first dye.
    G  The server restarts: the colours and the colour Brenna was made with
       are where they were.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-hair-dye.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const LIST = require('../../game/data/hair-dyes.json');
const COPPER = LIST.dyes.filter(function (d) { return d.id === 'copper'; })[0];
const WASH = LIST.dyes.filter(function (d) { return d.id === 'hair-wash'; })[0];
yes('P0 the staff\'s list has the Copper dye and the Hair Wash', !!COPPER && !!WASH);
if (!COPPER || !WASH) { t.done(); }

const w = standIn.world({ name: 'hair-dye', tables: { FIRE_SPOTS: { reach: 300, inside: 90, items: { '1691d:Skyrim.esm': [[20000, 0, 0, 1, 0]] } } } });
// The server measures the fire (#4722, #4940): one flame at 20000, 0, 0 in the city (CITY, below),
// far from everybody, and fireAt walks somebody to it, that far from it, or
// back home with null, and says the client's /place as they arrive.
const FIRE_AT = [20000, 0, 0];
function fireAt(who, away) {
  if (!fireAt.home) { fireAt.home = {}; }
  if (!fireAt.home[who]) { fireAt.home[who] = w.row(who).pos.slice(); }
  w.moveTo(who, CITY, away === null ? fireAt.home[who] : [FIRE_AT[0] + away, FIRE_AT[1], FIRE_AT[2]]);
  w.say(who, '/place indoors - 0 1 0 -');
}

const CITY = '1691d:Skyrim.esm';
const POT_BASE = '1a2ae:Skyrim.esm';
const BENCHES = require('../../game/gamemode-tables/BENCH_BY_BASE.json');
const COOKPOT = Object.keys(BENCHES).filter(function (b) { return BENCHES[b] === LIST.steepAt; })[0];
w.record(COOKPOT, 'FURN');
w.record(LIST.item, 'MISC');
COPPER.inputs.concat(WASH.inputs).forEach(function (x) { w.record(x.item, 'INGR'); });
w.record('18042:Thornswood-Content.esp', 'ALCH');
w.record('18040:Thornswood-Content.esp', 'ALCH'); // River Water, a bottle of its own (#4790)
const id = w.idOf;
const POT = w.ref(0xff200070, { base: COOKPOT, cell: CITY, pos: [2000, 0, 0] });
function makings(dye, times) { return dye.inputs.map(function (x) { return { baseId: id(x.item), count: x.count * times }; }); }
function hair(name, c) { return { name: name, raceId: 0x13746, isFemale: true, hairColor: c, weight: 50, headpartIds: [] }; }
const BROWN = 0x5a3a22, FAIR = 0xc8b088;

const DAGNY = w.person(0xff001100, { profileId: 1004, name: 'Dagny', prof: 'tailor', half: 'haberdasher', cell: CITY, pos: [2050, 0, 0],
  inventory: { entries: makings(COPPER, 2).concat(makings(WASH, 1)) }, appearance: hair('Dagny', FAIR) });
const CORVIN = w.person(0xff001101, { profileId: 1002, name: 'Corvin', prof: 'smith', cell: CITY, pos: [2080, 0, 0],
  inventory: { entries: makings(COPPER, 1) } });
const BRENNA = w.person(0xff001102, { profileId: 1000, name: 'Brenna', prof: 'smith', cell: CITY, pos: [2600, 0, 0], appearance: hair('Brenna', BROWN) });
const EVERYONE = [DAGNY, CORVIN, BRENNA];

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
EVERYONE.forEach(w.arrive);
EVERYONE.forEach(function (a) { w.say(a, '/place indoors - 0 1 0 -'); });
w.run(30000);

function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
function say(a, text) { w.say(a, text); w.run(300); return last(a); }
function hex(a) { return a.toString(16); }
function colour(a) { return w.row(a).appearance.hairColor; }
function c6(c) { return '#' + ('000000' + (c >>> 0).toString(16)).slice(-6); }
function dyesIn(a, dye) { return (w.row(a).inventory.entries || []).filter(function (e) { return e.baseId === id(LIST.item) && e.name === dye.name; })
  .reduce(function (n, e) { return n + e.count; }, 0); }
function held(a, dye) { return dye.inputs.map(function (x) { return w.count(a, id(x.item)); }).join(','); }
/* The list's sum with the wander at its middle: each channel the strength of the way from old to the target. */
function mixed(old, to, s) {
  let out = 0;
  for (let shift = 16; shift >= 0; shift -= 8) {
    const o = (old >> shift) & 255, tt = (to >> shift) & 255;
    out = out * 256 + Math.max(0, Math.min(255, Math.round(o + (tt - o) * s)));
  }
  return out;
}
const COPPER_RGB = parseInt(COPPER.colour.slice(1), 16);
let answer = '', heardAt = 0;

// ------------------------------------------------------------ A. not his --
const corvinHad = held(CORVIN, COPPER);
heardAt = w.heard(CORVIN).length;
w.activate(POT, CORVIN);
w.run(LIST.steepSeconds * 1000 + 1000);
const notHis = w.heardSince(CORVIN, heardAt).filter(function (l) { return /Haberdasher/.test(l) && /Liverywright/.test(l); });
yes('A1 Corvin, a smith, is told dye is a Haberdasher\'s or Liverywright\'s work, and nothing is taken (' + w.heardSince(CORVIN, heardAt).join(' | ') + ')',
  notHis.length === 1 && held(CORVIN, COPPER) === corvinHad && !dyesIn(CORVIN, COPPER));

// --------------------------------------------------------------- B. steep --
fireAt(DAGNY, 50);
w.run(1000);
heardAt = w.heard(DAGNY).length;
w.activate(POT, DAGNY);
w.run(300);
yes('B1 Dagny presses the cooking spot at the fire: the Copper dye steeps for its minute (' + w.heardSince(DAGNY, heardAt).join(' | ') + ')',
  w.heardSince(DAGNY, heardAt).indexOf('You set Copper Hair Dye to steep. Stay by the fire for 1 minute.') >= 0);
yes('B1 and the cooking menu, which is not hers, stays shut without telling her nothing can be made there (#5465)',
  !w.heardSince(DAGNY, heardAt).some(function (l) { return /^There is nothing you can make here/.test(l); }));
const dagnyHad = COPPER.inputs.map(function (x) { return w.count(DAGNY, id(x.item)); });
function less(times) { return COPPER.inputs.map(function (x, i) { return dagnyHad[i] - times * x.count; }).join(','); }
w.run(LIST.steepSeconds * 1000 + 1000);
heardAt = w.heard(DAGNY).length;
fireAt(DAGNY, 40);
w.run(1000);
yes('B2 after the minute her client reports the fire: it has steeped (' + w.heardSince(DAGNY, heardAt).join(' | ') + ')',
  w.heardSince(DAGNY, heardAt).indexOf('Copper Hair Dye has steeped. It is in your pack.') >= 0);
yes('B2 the makings and the bottle are gone, and it is a Bowl named for the dye (' + dagnyHad + ' -> ' + held(DAGNY, COPPER) + ')',
  held(DAGNY, COPPER) === less(1) && dyesIn(DAGNY, COPPER) === 1);

// --------------------------------------------------------- C. walked off --
w.activate(POT, DAGNY);
w.run(20000);
heardAt = w.heard(DAGNY).length;
fireAt(DAGNY, null);
w.run(1000);
yes('C1 she leaves the fire before it is done: the steep is lost and nothing is taken (' + w.heardSince(DAGNY, heardAt).join(' | ') + ')',
  w.heardSince(DAGNY, heardAt).indexOf('You left the fire, and Copper Hair Dye did not steep.') >= 0 &&
  held(DAGNY, COPPER) === less(1) && dyesIn(DAGNY, COPPER) === 1);

// ----------------------------------------------------------- D. her own --
w.dice(0.5);
answer = say(DAGNY, '/hairdye self copper');
w.dice(null);
const dagnyWant = mixed(FAIR, COPPER_RGB, COPPER.strength);
yes('D1 she dyes her own hair: ' + c6(FAIR) + ' goes ' + COPPER.strength + ' of the way to ' + COPPER.colour + ' (' + answer + ', ' + c6(colour(DAGNY)) + ')',
  answer === 'You dye your hair with Copper Hair Dye.' && colour(DAGNY) === dagnyWant && dyesIn(DAGNY, COPPER) === 0);

// ------------------------------------------------------------- E. offer --
fireAt(DAGNY, 50);
w.run(1000);
w.activate(POT, DAGNY);
w.run(LIST.steepSeconds * 1000 + 1000);
fireAt(DAGNY, 40);
w.run(1000);
yes('E0 she steeps another', dyesIn(DAGNY, COPPER) === 1);
fireAt(DAGNY, null);   // and walks back from the fire
answer = say(DAGNY, '/hairdye offer ' + hex(BRENNA) + ' copper');
yes('E1 from across the street she is told to stand closer (' + answer + ')', answer === 'Stand closer to Stranger to dye their hair.');
w.moveTo(BRENNA, CITY, [2100, 0, 0]);
heardAt = w.heard(BRENNA).length;
answer = say(DAGNY, '/hairdye offer ' + hex(BRENNA) + ' copper');
yes('E2 beside her, Brenna is asked, and nothing is used or changed yet (' + answer + ', ' + w.heardSince(BRENNA, heardAt).join(' | ') + ')',
  /^Asked Stranger\./.test(answer) && w.heardSince(BRENNA, heardAt).indexOf('A stranger offers to dye your hair with Copper Hair Dye. Accept or refuse on the prompt.') >= 0 &&
  colour(BRENNA) === BROWN && dyesIn(DAGNY, COPPER) === 1);
say(BRENNA, '/no');
yes('E3 she refuses: nothing changes and nothing is used', colour(BRENNA) === BROWN && dyesIn(DAGNY, COPPER) === 1);
say(DAGNY, '/hairdye offer ' + hex(BRENNA) + ' copper');
heardAt = w.heard(DAGNY).length;
w.dice(0.5);
answer = say(BRENNA, '/yes');
w.dice(null);
const brennaWant = mixed(BROWN, COPPER_RGB, COPPER.strength);
yes('E4 asked again, she accepts: her hair changes and the dye leaves Dagny\'s pack (' + answer + ', ' + c6(colour(BRENNA)) + ')',
  answer === 'Stranger dyes your hair with Copper Hair Dye.' && colour(BRENNA) === brennaWant && dyesIn(DAGNY, COPPER) === 0);
yes('E4 and Dagny is told (' + w.heardSince(DAGNY, heardAt).join(' | ') + ')', w.heardSince(DAGNY, heardAt).indexOf('You dye Stranger\'s hair with Copper Hair Dye.') >= 0);

// --------------------------------------------------------------- F. wash --
fireAt(DAGNY, 50);
w.run(1000);
w.activate(POT, DAGNY);
w.run(LIST.steepSeconds * 1000 + 1000);
fireAt(DAGNY, 40);
w.run(1000);
yes('F0 she steeps the Hair Wash', dyesIn(DAGNY, WASH) === 1);
fireAt(DAGNY, null);   // and walks back from the fire
say(DAGNY, '/hairdye offer ' + hex(BRENNA) + ' hair-wash');
const dyed = colour(BRENNA);
w.dice(0.5);
say(BRENNA, '/yes');
w.dice(null);
const washed = mixed(dyed, BROWN, WASH.strength);
yes('F1 the wash takes Brenna\'s hair ' + WASH.strength + ' of the way back to the brown she was made with (' + c6(dyed) + ' -> ' + c6(colour(BRENNA)) + ')',
  colour(BRENNA) === washed && dyesIn(DAGNY, WASH) === 0);

// #4692: the actual activation route must ask the shared craft gate, both
// before the wait and before spending inputs. Cooking remains one-handed.
const H = w.box().__thornswoodHurt, HD = w.box().__thornswoodHairDye;
function fitness(rest, injury) {
  H.staff(DAGNY, ['clear'], 'fixture');
  if (injury) { H.staff(DAGNY, injury, 'fixture'); }
  const n = w.prop(DAGNY, 'thornswoodNeeds'); n.rest = rest; n.at = w.now();
  w.mp().set(DAGNY, 'thornswoodNeeds', n);
}
COPPER.inputs.forEach(x => w.give(DAGNY, id(x.item), x.count * 5));
for (const state of [
  { name: 'low Rest', rest: 5, line: /too exhausted|too tired/i },
  { name: 'bad disease', rest: 100, injury: ['fever'], line: /too sick to work/ }
]) {
  fitness(state.rest, state.injury);
  if (state.injury) {
    const hurt = w.prop(DAGNY, 'thornswoodHurt'); hurt.ills[0].at = w.now() - 31 * 60000;
    w.mp().set(DAGNY, 'thornswoodHurt', hurt);
  }
  const had = held(DAGNY, COPPER), count = dyesIn(DAGNY, COPPER), at = w.heard(DAGNY).length;
  w.activate(POT, DAGNY);
  yes('fitness: ' + state.name + ' refuses the actual press with the craft reason',
    w.heardSince(DAGNY, at).some(line => state.line.test(line)));
  yes('fitness: ' + state.name + ' starts no steep and keeps all dye inputs',
    !HD.steeps[DAGNY] && held(DAGNY, COPPER) === had && dyesIn(DAGNY, COPPER) === count);
  delete HD.steeps[DAGNY]; // isolate the counterfactual on unfixed source
}
const RIVER = id('18040:Thornswood-Content.esp'), CLEAN = id('18042:Thornswood-Content.esp');
w.give(DAGNY, RIVER, 1);
const cleanBefore = w.count(DAGNY, CLEAN);
const beforeBoil = COPPER.inputs.filter(x => id(x.item) !== CLEAN).map(x => w.count(DAGNY, id(x.item))).join(',');
w.activate(POT, DAGNY);
yes('fitness: refused dye still starts the carried river-water boil',
  typeof w.prop(DAGNY, 'thornswoodNeeds').boilFrom === 'number');
w.run(LIST.steepSeconds * 1000 + 1000);
fireAt(DAGNY, 40); w.run(1000);
yes('fitness: water boils after dye refusal without spending dye ingredients',
  w.count(DAGNY, RIVER) === 0 && w.count(DAGNY, CLEAN) === cleanBefore + 1 &&
  COPPER.inputs.filter(x => id(x.item) !== CLEAN).map(x => w.count(DAGNY, id(x.item))).join(',') === beforeBoil);
fitness(100, ['break', 'arm']);
let benchSeen;
const craftRefusal = H.craftRefusal;
H.craftRefusal = function (actor, bench) { benchSeen = bench; return craftRefusal(actor, bench); };
w.activate(POT, DAGNY);
yes('fitness: injury policy receives the actual cooking reference', benchSeen === POT);
yes('fitness: a broken arm still permits the one-handed cooking spot', !!HD.steeps[DAGNY]);
H.craftRefusal = craftRefusal;
fitness(5);
const heldBeforeFinish = held(DAGNY, COPPER), dyesBeforeFinish = dyesIn(DAGNY, COPPER);
w.run(LIST.steepSeconds * 1000 + 1000);
heardAt = w.heard(DAGNY).length;
fireAt(DAGNY, 40); w.run(1000);
yes('fitness: becoming exhausted during the wait refuses completion',
  w.heardSince(DAGNY, heardAt).some(line => /too exhausted|too tired/i.test(line)));
yes('fitness: refused completion consumes no dye inputs and makes no dye',
  !HD.steeps[DAGNY] && held(DAGNY, COPPER) === heldBeforeFinish && dyesIn(DAGNY, COPPER) === dyesBeforeFinish);
fitness(100);
w.activate(POT, DAGNY);
yes('fitness: a fresh fit press can restart after refused completion', !!HD.steeps[DAGNY]);
H.staff(DAGNY, ['fever'], 'fixture');
const bad = w.prop(DAGNY, 'thornswoodHurt'); bad.ills[0].at = w.now() - 31 * 60000;
w.mp().set(DAGNY, 'thornswoodHurt', bad);
benchSeen = undefined;
H.craftRefusal = function (actor, bench) { benchSeen = bench; return craftRefusal(actor, bench); };
const beforeIll = held(DAGNY, COPPER), dyesBeforeIll = dyesIn(DAGNY, COPPER);
w.run(LIST.steepSeconds * 1000 + 1000); heardAt = w.heard(DAGNY).length;
fireAt(DAGNY, 40); w.run(1000);
yes('fitness: completion rechecks severe illness using the original cooking reference',
  benchSeen === POT && w.heardSince(DAGNY, heardAt).some(line => /too sick to work/.test(line)));
yes('fitness: illness during the wait clears the slot and keeps every dye input',
  !HD.steeps[DAGNY] && held(DAGNY, COPPER) === beforeIll && dyesIn(DAGNY, COPPER) === dyesBeforeIll);
H.craftRefusal = craftRefusal;
fitness(100);

// ------------------------------------------------------------ G. restart --
const before = { dagny: colour(DAGNY), brenna: colour(BRENNA), made: JSON.stringify(w.prop(BRENNA, 'thornswoodHairMade') || null) };
const r = w.restart();
yes('G1 the server comes back up', r.loaded);
EVERYONE.forEach(w.arrive);
w.run(30000);
yes('G2 the colours, and the colour Brenna was made with, are where they were (' + c6(colour(DAGNY)) + ', ' + c6(colour(BRENNA)) + ')',
  colour(DAGNY) === before.dagny && colour(BRENNA) === before.brenna &&
  before.made !== 'null' && JSON.stringify(w.prop(BRENNA, 'thornswoodHairMade') || null) === before.made);

t.done(w);
