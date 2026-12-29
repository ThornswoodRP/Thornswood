'use strict';
/*
  test-10548-rituals.js

  Thornswood #10548 (Patrick, 27 Dec 2026, page answer A): three mages stand
  in a circle and spend filled soul gems for two minutes. The Circle of
  Mending cures disease and closes wounds for everybody inside. The Warding
  keeps summons and raised dead out of one building for a day. Each works
  once a day, and fails when a mage leaves the circle.

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js). The page's button and the prompt's Accept are
  the lines they send (/ritual begin, /request-answer-v1).

    A  Who may begin one: a mage, with a filled soul gem, with two more like
       that near. An empty gem, Azura's Star or somebody of another trade is
       not enough.
    B  The Circle of Mending: two accept, each gives one gem (the smallest
       filled one), and after two minutes everybody inside is cured, closed
       and back on their feet, and somebody outside is not.
    C  Once a day: refused until 24 hours after.
    D  It fails when a mage steps out, falls or goes offline; the gems are
       gone and the day is not used. Too few answers begin nothing.
    E  The Warding: only in a named building that is no dungeon. It sends the
       standing summon away, a cast in there makes none, one led in goes, a
       raised body is laid down, a restart keeps it, and a day later it is over.
    F  The Rituals page: a mage's, with both, what waits, the circle and the ward.
    Z  No handler threw, no engine call the engine does not have was made.

      node game\tests\test-10548-rituals.js
*/
const fs = require('fs');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;
const w = standIn.world({ name: 'rituals' });

function gem(desc, editorId, soul) {
  w.record(desc, 'SLGM', { editorId: editorId, fields: [{ type: 'SOUL', data: [soul] }, { type: 'SLCP', data: [1] }] });
  return w.idOf(desc);
}
const EMPTY = gem('2e4e2:Skyrim.esm', 'SoulGemPetty', 0);
const PETTY = gem('2e4e3:Skyrim.esm', 'SoulGemPettyFilled', 1);
const GRAND = gem('2e4ff:Skyrim.esm', 'SoulGemGrandFilled', 5);
const STAR = gem('63b27:Skyrim.esm', 'DA01SoulGemAzurasStar', 5);

const WILD = '3c:Skyrim.esm';
// A summoning spell and a raising one, shaped as the game's: archetype 18 and 22.
function bytes(size, at) { const b = Buffer.alloc(size); Object.keys(at).forEach(function (k) { b.writeUInt32LE(at[k] >>> 0, Number(k)); }); return Array.from(b); }
function castable(desc, effect, archetype, creature) {
  w.record(effect, 'MGEF', { editorId: 'TestEffect' + archetype, fields: [{ type: 'DATA', data: bytes(0x98, { 0x08: creature, 0x40: archetype }) }] });
  w.record(desc, 'SPEL', { editorId: 'TestSpell' + archetype, fields: [{ type: 'EFID', data: bytes(4, { 0: w.idOf(effect) }) }, { type: 'EFIT', data: bytes(12, { 8: 60 }) }] });
  return desc;
}
w.record('b623b:Skyrim.esm', 'NPC_');
const SUMMON = castable('204c5:Skyrim.esm', '204c3:Skyrim.esm', 18, w.idOf('b623b:Skyrim.esm'));
const RAISE = castable('7e8e1:Skyrim.esm', '7e8df:Skyrim.esm', 22, 0);
let id = 0xff001500, pid = 1000;
function person(name, x, pack) {
  const a = w.person(id++, { profileId: pid++, name: name, cell: WILD, pos: [x, 0, 0], inventory: { entries: pack || [] } });
  w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() };
  return a;
}
function filled(n) { return [{ baseId: GRAND, count: 1 }, { baseId: PETTY, count: n }]; }
const AELA = person('Aela', 0, filled(6)), BRYN = person('Bryn', 100, filled(6)), CATO = person('Cato', 200, filled(6));
const HURT = person('Hrolf', 150, []), FAR = person('Farkas', 900, []);
const ALL = [AELA, BRYN, CATO, HURT, FAR], MAGES = [AELA, BRYN, CATO];

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
const g = function () { return w.box(); };
ALL.forEach(w.arrive);
w.run(5000);
// A day is a million ticks of the whole gamemode, so what was kept is made older instead.
function older(ms) {
  MAGES.forEach(function (a) {
    const kept = Object.assign({}, w.prop(a, 'thornswoodRituals'));
    Object.keys(kept).forEach(function (k) { kept[k] -= ms; });
    w.row(a).thornswoodRituals = kept;
  });
}
function trade(a, prof) { const C = g().__thornswoodCharacter, s = C.stateOf(a); s.prof = prof; C.writeState(a, s); }
MAGES.forEach(function (a) { trade(a, 'mage'); });

const MINUTE = 60 * 1000, HOUR = 60 * MINUTE;
function count(a, b) { return w.count(a, b); }
function begin(a, kind) { const n = w.heard(a).length; w.say(a, '/ritual begin ' + kind); w.run(600); return w.heardSince(a, n).join(' | '); }
function answer(a, how) {
  const o = g().__thornswoodSocial.standingOffer(w.row(a).profileId);
  if (!o || o.kind !== 'ritual') { return 'no offer'; }
  const n = w.heard(a).length;
  w.say(a, '/request-answer-v1 ' + (how || 'yes') + ' ' + o.id);
  w.run(600);
  return w.heardSince(a, n).join(' | ');
}
function held(kind) { const said = begin(AELA, kind); answer(BRYN); answer(CATO); return said; }
function runs() { const c = g().__thornswoodRituals.circleOf(AELA); return !!(c && c.ends); }
function stand(cell, from) { MAGES.forEach(function (a, i) { w.moveTo(a, cell, [(from || 0) + 100 * i, 0, 0]); }); }
function injure(a, bleeds) {
  const H = g().__thornswoodHurt, rec = H.read(a);
  rec.ills = [{ k: 'fever', at: w.now(), cold: false, told: '' }];
  rec.wounds = [{ k: 'cut', at: w.now(), bleed: !!bleeds }, { k: 'break', limb: 'arm', at: w.now() }];
  H.write(a, rec);
}

// ------------------------------------------------------ A. who may begin one --
yes('A1 somebody of another trade cannot (' + begin(HURT, 'mending') + ')', /Only a mage/.test(begin(HURT, 'mending')));
w.row(AELA).inventory = { entries: [{ baseId: EMPTY, count: 3 }, { baseId: STAR, count: 1 }] };
yes('A2 an empty gem and Azura\'s Star are no filled gem to give', /You need a filled soul gem/.test(begin(AELA, 'mending')));
w.row(AELA).inventory = { entries: [{ baseId: EMPTY, count: 1, soul: 1 }, { baseId: GRAND, count: 1 }, { baseId: PETTY, count: 5 }] };
w.moveTo(CATO, WILD, [9000, 0, 0]);
yes('A3 two mages are not three (' + begin(AELA, 'mending') + ')', /takes three mages/.test(begin(AELA, 'mending')));
w.moveTo(CATO, WILD, [200, 0, 0]);

// ------------------------------------------------- B. the Circle of Mending --
injure(HURT); injure(FAR); injure(BRYN);
const b1 = begin(AELA, 'mending');
yes('B1 the leader is told who has to answer (' + b1 + ')', /You begin the Circle of Mending/.test(b1));
yes('B1 and nobody but a mage is asked', answer(HURT) === 'no offer');
answer(BRYN);
yes('B2 two are not enough yet', !runs() && count(AELA, PETTY) === 5);
answer(CATO);
yes('B3 the third begins it, and each gives the smallest filled gem', runs() && count(AELA, EMPTY) === 0 && count(BRYN, PETTY) === 5 &&
    count(CATO, PETTY) === 5 && MAGES.every(function (a) { return count(a, GRAND) === 1; }));
w.moveTo(FAR, WILD, [900, 0, 0]);
w.run(110 * 1000);
injure(HURT, true);
yes('B4 nothing is cured before the two minutes are up', runs() && g().__thornswoodHurt.read(HURT).ills.length === 1);
const heardAt = w.heard(HURT).length;
w.run(11 * 1000);
let rec = g().__thornswoodHurt.read(HURT);
yes('B5 then somebody inside is cured and closed, and a break is not set (' + w.heardSince(HURT, heardAt).join(' | ') + ')',
    rec.ills.length === 0 && rec.wounds.filter(function (x) { return x.k === 'cut'; }).every(function (x) { return x.closed && !x.bleed; }) &&
    rec.wounds.some(function (x) { return x.k === 'break' && !x.set; }));
yes('B5 a mage of the circle too', g().__thornswoodHurt.read(BRYN).ills.length === 0);
yes('B6 and somebody outside it is as they were', g().__thornswoodHurt.read(FAR).ills.length === 1);

// ----------------------------------------------------------- C. once a day --
yes('C1 not again today (' + begin(AELA, 'mending') + ')', /again in 24 hours/.test(begin(AELA, 'mending')));
yes('C2 the other ritual is its own', !/again in/.test(begin(AELA, 'warding')));
older(23 * HOUR);
yes('C3 nor 23 hours later', /again in/.test(begin(AELA, 'mending')));
older(HOUR);

// ------------------------------------------------------------- D. it fails --
held('mending');
yes('D0 a day later it begins again', runs());
let gems = count(BRYN, PETTY);
let at = w.heard(AELA).length;
w.moveTo(BRYN, WILD, [2000, 0, 0]);
w.run(1500);
yes('D1 a mage who leaves the circle breaks it, and the gems are gone (' + w.heardSince(AELA, at).join(' | ') + ')',
    !g().__thornswoodRituals.circleOf(AELA) && /left the circle.*fails/.test(w.heardSince(AELA, at).join(' ')) && count(BRYN, PETTY) === gems);
w.moveTo(BRYN, WILD, [100, 0, 0]);
held('mending');
yes('D2 a failed one does not use up the day', runs());
w.leave(CATO);
w.run(1500);
yes('D3 one who goes offline breaks it', !g().__thornswoodRituals.circleOf(AELA));
w.arrive(CATO);
w.run(3000);
held('mending');
yes('D4 it begins once more', runs());
const down = g().__thornswoodHurt.read(BRYN); down.down = { at: w.now(), until: w.now() + 5 * MINUTE, by: 0, byName: '' }; g().__thornswoodHurt.write(BRYN, down);
w.run(1500);
yes('D4 and one who falls breaks it', !g().__thornswoodRituals.circleOf(AELA));
g().__thornswoodHurt.standUp(BRYN, 'the test');
const up = g().__thornswoodHurt.read(BRYN); up.down = null; g().__thornswoodHurt.write(BRYN, up);
gems = count(AELA, PETTY);
begin(AELA, 'mending');
answer(BRYN);
answer(CATO, 'no');
w.run(50 * 1000);
yes('D5 too few answers begin nothing and cost nothing', !g().__thornswoodRituals.circleOf(AELA) && count(AELA, PETTY) === gems);

// ---------------------------------------------------------- E. the Warding --
MAGES.forEach(function (a) { w.give(a, PETTY, 10); });
yes('E1 not under the sky', /inside a building/.test(begin(AELA, 'warding')));
const named = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'gamemode-tables', 'BUILDING_NAME.json'), 'utf8')));
const HOUSE = named.find(function (b) { return !g().__thornswoodProperty.nobodysPlace(b) && !g().__thornswoodProperty.buildingOf(b); });
const CLOSED = named.find(function (b) { return g().__thornswoodDungeonLoot.tierOf(b) > 0 && g().__thornswoodProperty.nobodysPlace(b); });
stand(CLOSED);
yes('E2 nor in a public dungeon (' + CLOSED + ')', /does not hold in a place like this/.test(begin(AELA, 'warding')));
stand(HOUSE);
w.run(1000);
const S = g().__thornswoodSummons;
const beast = w.ref(0xff300001, { base: 'b623b:Skyrim.esm', type: 'NPC_', cell: HOUSE, pos: [50, 0, 0] });
Object.assign(w.row(beast), { profileId: -1, percentages: { health: 1, magicka: 1, stamina: 1 } });
S.called.set(beast, { id: beast, caster: AELA, creature: w.idOf('b623b:Skyrim.esm'), until: w.now() + HOUR, cell: HOUSE });
w.run(2000);
yes('E3 a summon stands there before', S.isSummon(beast));
const body = w.ref(0xff300002, { base: 'b623b:Skyrim.esm', type: 'NPC_', cell: HOUSE, pos: [80, 0, 0] });
Object.assign(w.row(body), { profileId: -1, isDead: true });
g().__thornswoodRituals.noteRaised(body);
held('warding');
yes('E4 the Warding begins in ' + HOUSE, runs());
w.run(LAST());
function LAST() { return g().__thornswoodRituals.LASTS_MS + 2000; }
yes('E5 it holds, and the summon is sent away', g().__thornswoodRituals.warded(HOUSE) > w.now() && !S.isSummon(beast));
yes('E6 a body raised before it is laid down', !!(w.prop(body, 'thornswoodLaidDown') || {}).at);
const beast2 = w.ref(0xff300003, { base: 'b623b:Skyrim.esm', type: 'NPC_', cell: WILD, pos: [50, 0, 0] });
Object.assign(w.row(beast2), { profileId: -1, percentages: { health: 1, magicka: 1, stamina: 1 } });
w.moveTo(FAR, WILD, [0, 0, 0]);
S.called.set(beast2, { id: beast2, caster: FAR, creature: w.idOf('b623b:Skyrim.esm'), until: w.now() + HOUR, cell: WILD });
w.run(1500);
yes('E8 a summon outside is left alone', S.isSummon(beast2));
at = w.heard(FAR).length;
w.moveTo(FAR, HOUSE, [0, 0, 0]);
w.run(1500);
yes('E8 and one led inside goes, and its caster is told why (' + w.heardSince(FAR, at).join(' | ') + ')',
    !S.isSummon(beast2) && /Warding holds/.test(w.heardSince(FAR, at).join(' ')));
at = w.heard(FAR).length;
w.fire('onSpellCast', [FAR, w.idOf(SUMMON), 1]);
yes('E7 a summoning cast in there makes nothing and says why', S.calledBy(FAR).length === 0 && /Warding holds/.test(w.heardSince(FAR, at).join(' ')));
const corpse = w.ref(0xff300004, { base: 'b623b:Skyrim.esm', type: 'NPC_', cell: HOUSE, pos: [80, 0, 0] });
Object.assign(w.row(corpse), { profileId: -1, isDead: true });
at = w.heard(FAR).length;
w.hit(corpse, FAR, RAISE);
yes('E7 nor does a body rise in there', !!(w.prop(corpse, 'thornswoodLaidDown') || {}).at && /the body stays down/.test(w.heardSince(FAR, at).join(' ')));
const corpse2 = w.ref(0xff300005, { base: 'b623b:Skyrim.esm', type: 'NPC_', cell: WILD, pos: [80, 0, 0] });
Object.assign(w.row(corpse2), { profileId: -1, isDead: true });
w.moveTo(FAR, WILD, [0, 0, 0]);
w.hit(corpse2, FAR, RAISE);
w.fire('onSpellCast', [FAR, w.idOf(SUMMON), 1]);
w.run(1500);
yes('E7 and outside both work as they did', !w.prop(corpse2, 'thornswoodLaidDown') && S.calledBy(FAR).length === 1);
yes('E9 the building is not warded twice', /warded for another|again in/.test(begin(AELA, 'warding')));
w.restart();
ALL.forEach(w.arrive);
w.run(3000);
yes('E10 a restart keeps it', g().__thornswoodRituals.warded(HOUSE) > w.now());
const v = g().__thornswoodRituals.view(AELA, g().__thornswoodCharacter.stateOf(AELA));

// --------------------------------------------------------------- F. the page --
yes('F1 a mage\'s page has both, the wait on the one done today, and the ward', v.rows.length === 2 && v.rows[1].id === 'warding' && v.rows[1].ready > w.now() && v.rows[0].ready === 0 && v.ward > w.now() && v.circle === null);
yes('F2 nobody else has it', g().__thornswoodRituals.view(HURT, g().__thornswoodCharacter.stateOf(HURT)) === null);
const file = path.join(w.dir, 'private', 'rituals.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
doc.wards[HOUSE] -= 24 * HOUR;
fs.writeFileSync(file, JSON.stringify(doc));
w.restart();
yes('E11 a day later it is over', g().__thornswoodRituals.warded(HOUSE) === 0);

t.done(w);
