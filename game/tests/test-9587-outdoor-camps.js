'use strict';
/*
  test-9587-outdoor-camps.js

  #9587. The designer's sixteen outdoor dungeons, as Patrick settled them on
  27 Dec 2026: coming near an active camp opens the dungeon panel, the tier is
  picked there, there are no copies, and an inactive camp is empty.

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), at Robber's Gorge (tiers 1 to 3) and Hamvir's
  Rest (tiers 1 to 4), with the real spots of game/data/dungeon-camps.json.

    A  The table: every camp has one end chest, each tier somebody to fight,
       and every spot in a tier of the camp. The camps' enemies are stood up a
       few a second, once, each at its spot; the easiest tier's are on, the
       rest off.
    B  Ann walks up: nothing at 130 m, the panel at the camp's edge, once. It
       offers all three tiers, and Turn back leaves the first tier's enemies.
    C  She goes off and comes back and picks tier 2: more enemies, and those
       who stood there already are the same ones, at tier 2's strength.
    D  Bob comes while she fights: his panel offers tier 2 alone, and Enter
       makes him one of those fighting. Somebody who walks in without a word
       is one too.
    E  Bodies and chests pay by the camp's tier; the end chest waits for the
       boss, and wears its tier's lock.
    F  All dead and the end chest open: the camp is inactive at once, but Ann
       and Bob keep the bodies and the other chest until they leave. Cid, who
       comes now, gets no panel, no body and no chest, and nothing stands up
       round them.
    G  When both have left, the bodies are gone. The camp turns active after
       its cooldown, at tier 1, with everybody alive and the chests full.
    H  A camp somebody only passed does not run its clock down or change, and
       keeps every tier on offer.
    I  Tier 4 needs three: a party of two is refused, and may join once three
       are fighting.
    J  A restart makes nobody twice, and keeps the tier a fight runs at.
    Q  The guild's work there (#10510): each tier's is its own, kills and the
       end chest count only while the camp runs at it, the map marks the camp,
       and the work says so while the camp is quiet.
    K  Staff, Content, Dungeons: all sixteen camps by name, hold and tiers,
       with who is at each and how many of its chests are opened. An admin
       closes one, which empties it and takes the panel down, and opens it
       again. Where Teleport puts staff no panel is up yet, and twenty metres
       on toward the camp it comes. The boards and the traders of its hold
       tell of a camp that is active, and none has an omen.
    Z  Nothing threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-9587-outdoor-camps.js
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const DOC = JSON.parse(fs.readFileSync(path.join(standIn.REPO_DIR, 'game', 'data', 'dungeon-camps.json'), 'utf8'));
const TIERS = JSON.parse(fs.readFileSync(path.join(standIn.REPO_DIR, 'game', 'data', 'dungeon-tiers.json'), 'utf8'));
const own = fs.mkdtempSync(path.join(os.tmpdir(), 'outdoor-camps-gm-'));
process.on('exit', function () { fs.rmSync(own, { recursive: true, force: true }); });
const GM = path.resolve(process.env.GM || path.join(__dirname, '..', 'gamemode.js'));
fs.cpSync(path.join(path.dirname(GM), 'gamemode-tables'), path.join(own, 'gamemode-tables'), { recursive: true });
// Every place on its own clock: how many are active at once is test-10367's.
fs.writeFileSync(path.join(own, 'gamemode.js'), fs.readFileSync(GM, 'utf8').replace(/"activeAtOnce": \d+/, '"activeAtOnce": 1000'));

const w = standIn.world({ name: 'outdoor-camps', gm: path.join(own, 'gamemode.js'), settings: { thornswoodAdmins: [1101] } });
const MIN = 60 * 1000, WORLD = '3c:Skyrim.esm';
// The two times a camp turns by. Each wait runs the whole server's clock, so it is these and little more.
const COOLDOWN = TIERS.rest.restMinutes * MIN, ACTIVE = TIERS.rest.activeMinutes * MIN;
const text = function (s) { return Array.from(Buffer.from(s + '\0', 'latin1')); };
Object.values(DOC.kinds).forEach(function (k) { k.base.forEach(function (b) { w.record(b, 'NPC_', { editorId: 'Enc' + b.split(':')[0], fields: [{ type: 'EDID', data: text('EncBandit' + b.split(':')[0]) }] }); }); });
['20671:Skyrim.esm', '20670:Skyrim.esm', '3ac21:Skyrim.esm'].forEach(function (d, i) {
  const name = ['TreasDraugrChestBoss', 'TreasDraugrChest', 'TreasBanditChest'][i];
  w.record(d, 'CONT', { editorId: name, fields: [{ type: 'EDID', data: text(name) }] });
});
const camp = function (id) { return DOC.camps.find(function (c) { return c.id === id; }); };
const GORGE = camp('robbers-gorge'), REST = camp('hamvirs-rest');
const endOf = function (c) { return Object.keys(c.chests).find(function (r) { return c.chests[r] === 'end'; }); };
DOC.camps.forEach(function (c) {
  Object.keys(c.chests).forEach(function (r) { w.ref(w.idOf(r), { base: c.chests[r] === 'end' ? '20671:Skyrim.esm' : '20670:Skyrim.esm', cell: WORLD, pos: c.at.slice() }); });
});

// The two pedestals whose gates a claw opens (dragon-claws.ts): their rooms are put back when they turn.
for (const [desc, cell] of [['18328:Skyrim.esm', '1529d:Skyrim.esm'], ['93cde:Skyrim.esm', '22f52:Skyrim.esm']]) {
  w.record(desc, 'REFR', { fields: [{ type: 'NAME', data: [0x2b, 0x5d, 0x07, 0x00] }] });
  w.ref(w.idOf(desc), { base: '75d2b:Skyrim.esm', cell: cell, pos: [0, 0, 0] });
}

const FAR = [40000, -40000, 0];
let next = 0xff002000;
function someone(name, profileId) {
  const id = w.person(next++, { profileId: profileId, name: name, cell: WORLD, pos: FAR.slice(), inventory: { entries: [] } });
  w.row(id).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() };
  return id;
}
const ANN = someone('Ann', 2000), BOB = someone('Bob', 2001), CID = someone('Cid', 2002), DOT = someone('Dot', 2003), EVE = someone('Eve', 2004);
const ALL = [ANN, BOB, CID, DOT, EVE];
yes('A0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
ALL.forEach(w.arrive);

const C = function () { return w.box().__thornswoodDungeonCamps; };
const R = function () { return w.box().__thornswoodDungeonRest; };
const L = function () { return w.box().__thornswoodDungeonLoot; };
const panel = function (a) { return w.prop(a, 'thornswoodDungeonView') || {}; };
const tiers = function (a) { return (panel(a).offered || []).map(function (o) { return o.tier; }).join(); };
const GOLD = w.idOf('f:Skyrim.esm');
function castOf(c) {
  const out = {};
  w.online();
  for (const id of w.mp().getLoadedNpcIds()) {
    const m = w.prop(id, 'thornswoodNpcCamp');
    if (m && m.camp === c.id) { (out[m.spot] = out[m.spot] || []).push(id); }
  }
  return out;
}
const idOfSpot = function (c, s) { return castOf(c)[s.key][0]; };
const on = function (c) { const cast = castOf(c); return c.spots.filter(function (s) { return w.row(cast[s.key][0]).isDisabled !== true; }); };
const wants = function (c, tier) { return c.spots.filter(function (s) { return s.tiers.indexOf(tier) >= 0; }); };
const same = function (a, b) { return a.map(function (s) { return s.key; }).sort().join() === b.map(function (s) { return s.key; }).sort().join(); };
/* A spot this far west of every spot of the camp. */
function west(c, off) {
  const x = Math.min.apply(null, c.spots.map(function (s) { return s.pos[0]; }));
  const s = c.spots.find(function (p) { return p.pos[0] === x; });
  return [x - off, s.pos[1], s.pos[2]];
}
function go(a, pos) { w.moveTo(a, WORLD, pos); w.run(2000); }
const byEnd = function (c) { return [c.at[0] + 30, c.at[1], c.at[2]]; };

// ----------------------------------------------------------------- A --
yes('A1 sixteen camps, each with a name, a hold, a theme and one end chest', DOC.camps.length === 16 && DOC.camps.every(function (c) {
  return c.name && c.hold && L().THEMES.indexOf(c.theme) >= 0 && Object.values(c.chests).filter(function (k) { return k === 'end'; }).length === 1;
}));
yes('A2 every tier a camp offers has somebody to fight, and every spot is in a tier of its camp', DOC.camps.every(function (c) {
  return Object.keys(c.wants).every(function (n) { return wants(c, Number(n)).length > 0; }) &&
    c.spots.every(function (s) { return s.tiers.length && s.tiers.every(function (n) { return !!c.wants[n]; }) && DOC.kinds[s.kind].base.indexOf(s.base) >= 0; });
}));
yes('A3 a spot\'s key is its own', new Set([].concat.apply([], DOC.camps.map(function (c) { return c.spots.map(function (s) { return s.key; }); }))).size ===
  DOC.camps.reduce(function (n, c) { return n + c.spots.length; }, 0));
w.run(3000);
const early = DOC.camps.reduce(function (n, c) { return n + Object.keys(castOf(c)).length; }, 0);
yes('A4 they are stood up a few a second (' + early + ' after three)', early > 0 && early <= 16);
w.run(2 * MIN);
yes('A5 every spot has one of its own, at its spot, of its NPC', DOC.camps.every(function (c) {
  const cast = castOf(c);
  return c.spots.every(function (s) { return cast[s.key] && cast[s.key].length === 1 && w.row(cast[s.key][0]).baseDesc === s.base &&
    Math.hypot(w.row(cast[s.key][0]).pos[0] - s.pos[0], w.row(cast[s.key][0]).pos[1] - s.pos[1]) < 1; });
}));
// npc-fight-moves.ts and npc-boss-moves.ts go by these: who comes to a friend's call, who runs and what a boss can do.
const strays = [].concat.apply([], DOC.camps.map(function (c) {
  const cast = castOf(c), box = w.box();
  return c.spots.filter(function (s) {
    const id = cast[s.key][0], p = box.__thornswoodNpcPopulation.configure(id, w.mp().getNpcAIState(id));
    return !p || p.kind !== 'enemy' || !s.species || p.species !== s.species || p.boss !== (s.boss === true) || p.swims !== (DOC.kinds[s.kind].swims === true);
  }).map(function (s) { return s.key; });
}));
yes('A6 each fights as what it is, and a camp\'s boss as a boss (' + strays.slice(0, 3).join() + ')', strays.length === 0);
yes('A6 the camps are active, and the easiest tier\'s enemies stand there and nobody else', DOC.camps.every(function (c) {
  return R().isActive(endOf(c)) && same(on(c), wants(c, Math.min.apply(null, Object.keys(c.wants).map(Number))));
}));

// ----------------------------------------------------------------- B --
go(ANN, west(GORGE, 130 * 70));
yes('B1 at 130 m nothing asks', panel(ANN).open !== true);
go(ANN, west(GORGE, 118 * 70));
const first = panel(ANN);
yes('B2 at 118 m the panel is up, with the camp\'s name and all three tiers (' + first.name + ', ' + tiers(ANN) + ')',
    first.open === true && first.name === 'Robber\'s Gorge' && tiers(ANN) === '1,2,3' && first.canEnter === true);
yes('B3 it says who may be there and what stands there (' + first.enemyKinds + ' ' + first.access + ')',
    first.enemyKinds === 'Possible enemies: bandits.' && /tier 1 enemies are there now/.test(first.access));
w.say(ANN, '/dungeon back');
w.run(3000);
yes('B4 Turn back: it is gone and does not come up again while she is there', panel(ANN).open === false);
yes('B5 and the first tier\'s enemies stand there still', same(on(GORGE), wants(GORGE, 1)));

// ----------------------------------------------------------------- C --
go(ANN, west(GORGE, 180 * 70));
go(ANN, west(GORGE, 118 * 70));
yes('C1 180 m off is not away: it does not ask again', panel(ANN).open === false);
go(ANN, west(GORGE, 230 * 70));
go(ANN, west(GORGE, 118 * 70));
yes('C2 230 m off is: it asks again', panel(ANN).open === true);
const stood = wants(GORGE, 1).filter(function (s) { return s.tiers.indexOf(2) >= 0; }).map(function (s) { return idOfSpot(GORGE, s); });
const where = w.row(stood[0]).pos.slice();
w.say(ANN, '/dungeon tier 2');
w.run(200);
yes('C3 picking tier 2 changes nothing yet', panel(ANN).tier === 2 && same(on(GORGE), wants(GORGE, 1)));
w.say(ANN, '/dungeon enter');
w.run(200);
yes('C4 Enter brings tier 2\'s enemies (' + on(GORGE).length + ' for ' + wants(GORGE, 1).length + ') and closes the panel, and moves nobody',
    same(on(GORGE), wants(GORGE, 2)) && on(GORGE).length > wants(GORGE, 1).length && panel(ANN).open === false && w.row(ANN).worldOrCellDesc === WORLD);
yes('C5 those who stood there are the same, where they were, and all fight at tier 2',
    stood.length > 0 && w.row(stood[0]).pos.join() === where.join() && on(GORGE).every(function (s) { return w.row(idOfSpot(GORGE, s)).difficultyTier === 2; }));
yes('C6 the end chest wears tier 2\'s lock', w.row(w.idOf(endOf(GORGE))).isLocked === (TIERS.enemies.endChestLock['2'] > 0));

// ----------------------------------------------------------------- D --
go(BOB, west(GORGE, 118 * 70));
yes('D1 Bob comes: his panel offers tier 2 alone (' + tiers(BOB) + ')', panel(BOB).open === true && tiers(BOB) === '2');
w.say(BOB, '/dungeon enter');
w.run(200);
yes('D2 Enter makes him one of those fighting there', C().roomIn(BOB) === endOf(GORGE).toLowerCase() && panel(BOB).open === false);
go(ANN, byEnd(GORGE));
go(BOB, byEnd(GORGE));

// ----------------------------------------------------------------- E --
w.dice(0.5);
function chest(ref, a) {
  const refr = w.idOf(ref);
  w.row(refr).isLocked = false;
  w.moveTo(a, WORLD, w.row(refr).pos);
  if (w.row(refr).isOpen) { w.activate(refr, a); }
  const before = w.count(a, GOLD);
  w.activate(refr, a);
  L().take(a, 'all', '');
  w.activate(refr, a);
  return w.count(a, GOLD) - before;
}
const boss = GORGE.spots.find(function (s) { return s.boss && s.tiers.indexOf(2) >= 0; });
yes('E1 the end chest stays shut while the boss stands', chest(endOf(GORGE), ANN) === 0);
const foes = on(GORGE), firstBody = idOfSpot(GORGE, foes.find(function (s) { return !s.boss; }));
w.die(firstBody, ANN, null);
const ledger = function () { return w.readPrivate('dungeon-rewards-ledger.json').entries; };
const search = function (a, id) { w.moveTo(a, WORLD, w.row(id).pos); return L().onBody(a, id); };
yes('E2 a body there is searched', search(ANN, firstBody) === '');
yes('E3 at the camp\'s tier: it is a dungeon\'s, not the wild\'s', L().tierOf(endOf(GORGE)) === 2);
const ran = idOfSpot(GORGE, foes.filter(function (s) { return !s.boss && s.tiers.indexOf(1) >= 0 && !w.row(idOfSpot(GORGE, s)).isDead; }).pop());
foes.forEach(function (s) { const id = idOfSpot(GORGE, s); if (!s.boss && id !== ran && !w.row(id).isDead) { w.die(id, ANN, null); } });
// One that got away counts as beaten (npc-fight-world.ts).
w.box().__thornswoodNpcFight.options.gone(ran);
yes('E4 all but the boss dead: still active', R().isActive(endOf(GORGE)));
w.die(idOfSpot(GORGE, boss), ANN, null);
yes('E5 the boss too, and the end chest shut: still active', R().isActive(endOf(GORGE)));
yes('E6 the chest glows for her now', L().chestsPaying({ id: ANN, cell: WORLD, pos: w.row(ANN).pos }, w.now()).indexOf(endOf(GORGE)) >= 0);
yes('E7 and pays', chest(endOf(GORGE), ANN) > 0);

// ----------------------------------------------------------------- F --
yes('F1 cleared: it is inactive at once', !R().isActive(endOf(GORGE)));
const bodies = foes.map(function (s) { return idOfSpot(GORGE, s); }).filter(function (id) { return id !== ran; });
yes('F2 the dead lie there still', bodies.every(function (id) { return w.row(id).isDead && w.row(id).isDisabled !== true; }));
yes('F3 and Bob, who fought, may search them', search(BOB, bodies[1]) === '');
go(CID, west(GORGE, 118 * 70));
yes('F4 Cid comes: no panel', panel(CID).open !== true);
yes('F5 and nothing on a body', search(CID, bodies[2]) === null);
w.run(COOLDOWN + 5 * MIN);
yes('F6 its cooldown over, with Ann and Bob there: nobody has stood up, and it has not turned', bodies.every(function (id) { return w.row(id).isDead; }) && !R().isActive(endOf(GORGE)));

// ----------------------------------------------------------------- G --
go(ANN, FAR);
w.run(20000);
yes('G1 Ann gone, Bob there: his dead stay', bodies.every(function (id) { return w.row(id).isDisabled !== true; }));
go(BOB, FAR);
w.run(20000);
yes('G2 Bob gone: the camp is empty, though Cid stands there', on(GORGE).length === 0);
go(CID, FAR);
// Its turn comes after those of the places that wait longer.
w.run(5 * MIN);
yes('G3 nobody there and its cooldown over: active again, at tier 1, everybody alive', R().isActive(endOf(GORGE)) && C().tier(endOf(GORGE)) === 1 &&
    same(on(GORGE), wants(GORGE, 1)) && on(GORGE).every(function (s) { return !w.row(idOfSpot(GORGE, s)).isDead; }));
yes('G3b the one that got away is there again too', w.row(ran).isDead !== true && w.row(ran).isDisabled !== true && !w.box().__thornswoodNpcFight.isGone(ran));
yes('G4 its chest is full again', !ledger()[endOf(GORGE)]);

// ----------------------------------------------------------------- H --
const left = function () { return R().state(endOf(GORGE)).left; };
w.run(16000);
go(CID, west(GORGE, 118 * 70));
w.run(16000);
const had = left();
w.run(ACTIVE + 5 * MIN);
yes('H1 longer beside it than it stays active, without a fight: active, its clock where it was, not visited', R().isActive(endOf(GORGE)) && left() === had && R().state(endOf(GORGE)).visited === false);
go(CID, FAR);
w.run(20000);
yes('H2 gone again: still active, and every tier on offer', R().isActive(endOf(GORGE)) && C().offered(endOf(GORGE)).join() === '1,2,3');
go(CID, GORGE.spots[3].pos);
yes('H3 walking straight in is joining at the tier that stands there, and nobody may raise it round them',
    C().roomIn(CID) === endOf(GORGE).toLowerCase() && C().offered(endOf(GORGE)).join() === '1');
go(CID, FAR);

// ----------------------------------------------------------------- I --
let party = [ANN, BOB];
const social = w.box().__thornswoodSocial, realParty = social.partyOf;
const pidOf = function (a) { return w.row(a).profileId; };
social.partyOf = function (pid) { const m = party.map(pidOf); return m.indexOf(Number(pid)) >= 0 ? { leader: m[0], members: m } : null; };
if (!R().isActive(endOf(REST))) { R().staffTurn(endOf(REST).toLowerCase(), true); }
const edge = west(REST, 118 * 70);
[ANN, BOB].forEach(function (a) { go(a, edge); });
yes('I1 Hamvir\'s Rest offers four tiers to the leader, and Bob waits for her (' + tiers(ANN) + '; ' + panel(BOB).note + ')',
    tiers(ANN) === '1,2,3,4' && panel(BOB).canPick === false && /wait for them here/.test(panel(BOB).note));
w.say(ANN, '/dungeon tier 4');
w.run(200);
w.say(BOB, '/dungeon ready');
w.run(200);
w.say(ANN, '/dungeon enter');
w.run(200);
yes('I2 two are refused at tier 4 (' + panel(ANN).note + ')', C().tier(endOf(REST)) === 1 && /needs 3 or more/.test(panel(ANN).note));
go(ANN, FAR); go(BOB, FAR);
party = [CID, DOT, EVE];
[CID, DOT, EVE].forEach(function (a) { go(a, edge); });
w.say(CID, '/dungeon tier 4');
w.run(200);
[DOT, EVE].forEach(function (a) { w.say(a, '/dungeon ready'); });
w.run(200);
w.say(CID, '/dungeon enter');
w.run(200);
yes('I3 three go in at tier 4, all together', C().tier(endOf(REST)) === 4 && [CID, DOT, EVE].every(function (a) { return !!C().roomIn(a); }) && same(on(REST), wants(REST, 4)));
party = [ANN, BOB];
go(ANN, edge);
yes('I4 with three fighting, the panel says she can join them (' + panel(ANN).group + ')', tiers(ANN) === '4' && /3 are fighting there now, so you can join/.test(panel(ANN).group));
w.say(ANN, '/dungeon enter');
w.run(200);
yes('I5 and she does, on her own', !!C().roomIn(ANN));
social.partyOf = realParty;

// ----------------------------------------------------------------- J --
const count = function () { return DOC.camps.reduce(function (n, c) { return n + Object.values(castOf(c)).reduce(function (m, l) { return m + l.length; }, 0); }, 0); };
const before = count();
yes('J1 the server restarts', w.restart().loaded);
ALL.forEach(w.arrive);
w.run(MIN);
yes('J2 nobody is made twice (' + before + ', ' + count() + ')', count() === before);
yes('J3 the fight runs at its tier still', C().tier(endOf(REST)) === 4 && same(on(REST), wants(REST, 4)));
yes('J4 they are of the population, a camp\'s, and staff may clear them', w.box().__thornswoodNpcPopulation.staffKillable(idOfSpot(REST, REST.spots[0])) === true);
yes('J5 staff see the camps by name, hold and tiers', R().staffRows().rows.some(function (r) { return r.name === 'Hamvir\'s Rest' && r.tiers.join() === '1,2,3,4' && r.active; }));

// ----------------------------------------------------------------- Q --
// The site says which characters are one account's, and the trade window which trader is spoken to: both are test-1621's.
w.box().__thornswoodAccountProfiles = function (pid) { return [pid]; };
w.box().__thornswoodMerchantTrade.questAdmission = function () { return function () { return true; }; };
const Q = w.box().__thornswoodQuests, SIGNET = w.idOf('17002:Thornswood-Content.esp');
const traderOf = function (id) { return w.idOf(Q.delves().find(function (r) { return r.id === id; }).merchantRef); };
const work = function (a, id) { return Q.describe(a, traderOf(id)).find(function (o) { return o.id === id; }) || {}; };
const act = function (a, verb, id) { return Q.act(a, verb, id, null, traderOf(id)); };
const GRAVES = 'd-hamvir-4', WEBS = 'd-hamvir-3';
yes('Q1 the guild offers the work of each tier of Hamvir\'s Rest, and says what guards the chest (' + work(CID, GRAVES).check + ')',
    work(CID, GRAVES).canTake && work(DOT, WEBS).canTake && /Go to Hamvir's Rest at tier 4 with your party, defeat what guards its end chest, a draugr overlord, and open the chest\. The Guild Signet is in it/.test(work(CID, GRAVES).check));
yes('Q2 Cid and Eve take tier 4\'s, and Dot takes tier 3\'s', act(CID, 'take', GRAVES).ok && act(EVE, 'take', GRAVES).ok && act(DOT, 'take', WEBS).ok);
const mark = Q.activeView(CID).find(function (r) { return r.id === GRAVES; });
yes('Q3 the map marks the camp (' + mark.position + ')', mark.position.join() === w.row(w.idOf(endOf(REST))).pos.join());
[CID, DOT, EVE].forEach(function (a) { go(a, byEnd(REST)); });
on(REST).forEach(function (s) { w.die(idOfSpot(REST, s), DOT, null); });
yes('Q4 twenty dead at tier 4 are none of tier 3\'s work (' + work(DOT, WEBS).kills + ')', work(DOT, WEBS).kills === 0 && !work(DOT, WEBS).canReturn);
w.box().__thornswoodSocial.partyOf = function (pid) { const m = [CID, DOT, EVE].map(pidOf); return m.indexOf(Number(pid)) >= 0 ? { leader: m[0], members: m } : null; };
chest(endOf(REST), CID);
w.run(5000);
yes('Q5 the end chest gives Cid the Guild Signet, and Eve of the same party beside them (' + w.count(CID, SIGNET) + ', ' + w.count(EVE, SIGNET) + ')', w.count(CID, SIGNET) === 1 && w.count(EVE, SIGNET) === 1 && work(CID, GRAVES).canReturn);
yes('Q6 and Dot, whose work is tier 3\'s, nothing', w.count(DOT, SIGNET) === 0 && !work(DOT, WEBS).canReturn);
yes('Q7 cleared, the camp is quiet, and the work Dot holds says it waits', !R().isActive(endOf(REST)) && /Hamvir's Rest is quiet now/.test(work(DOT, WEBS).check));
yes('Q8 but not the work Cid has done', !/quiet now/.test(work(CID, GRAVES).check));
// The stand-in lacks records of some of what the chest paid, and the turn-in checks the whole pack. One it has stays as it is: the merchants read theirs again at a restart.
w.row(CID).inventory.entries.forEach(function (e) {
  const has = w.mp().lookupEspmRecordById(e.baseId);
  if (!has || !has.record) { w.record(w.mp().getDescFromId(e.baseId), 'MISC', {}); }
});
const purse = w.count(CID, GOLD), paid = act(CID, 'return', GRAVES);
yes('Q9 turned in: the signet goes and 150 gold comes (' + JSON.stringify(paid) + ')', paid.ok && w.count(CID, SIGNET) === 0 && w.count(CID, GOLD) === purse + 150);
w.box().__thornswoodSocial.partyOf = realParty;
[ANN, CID, DOT, EVE].forEach(function (a) { go(a, FAR); });
w.run(20000);
R().staffTurn(endOf(REST).toLowerCase(), true);
go(DOT, west(REST, 118 * 70));
yes('Q10 active again, it says so no more', !/quiet now/.test(work(DOT, WEBS).check) && tiers(DOT) === '1,2,3,4');
w.say(DOT, '/dungeon tier 3');
w.run(200);
w.say(DOT, '/dungeon enter');
w.run(200);
on(REST).slice(0, 8).forEach(function (s) { w.die(idOfSpot(REST, s), DOT, null); });
yes('Q11 eight dead at tier 3 are the work done (' + work(DOT, WEBS).kills + ')', C().tier(endOf(REST)) === 3 && work(DOT, WEBS).kills === 8 && work(DOT, WEBS).canReturn);

// ----------------------------------------------------------------- K --
for (let m = 0; m < 60 && R().staffRows().finding; m++) { w.run(MIN); }
ALL.forEach(function (a) { go(a, FAR); });
const ADA = w.person(0xff001601, { profileId: 1101, name: 'Ada', cell: WORLD, pos: FAR.slice(), inventory: { entries: [] } });
w.arrive(ADA);
const wire = function (v) { return encodeURIComponent(JSON.stringify(v)); };
let answer = {};
function ask(line) {
  answer = {};
  w.say(ADA, line);
  for (let i = 0; i < 6; i++) { w.run(50); const v = w.row(ADA).thornswoodStaffWorld; if (v && v.dungeons) { answer = v.said || !answer.said ? v : answer; } }
  return answer;
}
const rowOf = function (c) { return (ask('/staffworld dungeons query ' + wire([c.name, 0])).dungeons || { rows: [] }).rows.find(function (r) { return r.key === endOf(c).toLowerCase(); }); };
ask('/staffworld dungeons view');
const HOLDS = { 'the Reach': 'The Reach', 'the Pale': 'The Pale', 'the Rift': 'The Rift' };
const wrong = DOC.camps.filter(function (c) {
  const r = rowOf(c);
  return !r || r.name !== c.name || r.hold.replace(/^the /, 'The ') !== (HOLDS[c.hold] || c.hold) || r.tiers.join() !== Object.keys(c.wants).map(Number).sort().join() ||
      typeof r.active !== 'boolean' || r.inside !== 0 || r.built;
}).map(function (c) { return c.name + ' ' + JSON.stringify(rowOf(c) || null); });
yes('K1 staff see all sixteen camps, each with its name, hold and tiers (' + wrong.join('; ') + ')', DOC.camps.length === 16 && wrong.length === 0);
yes('K2 and the page is done looking', answer.dungeons.finding === false);
const gorge = endOf(GORGE).toLowerCase();
if (!R().isActive(gorge)) { ask('/staffworld dungeons open ' + wire(gorge)); }
go(ANN, west(GORGE, 100 * 70)); go(BOB, west(GORGE, 100 * 70));
yes('K3 two at the gorge are counted (' + JSON.stringify(rowOf(GORGE)) + ')', rowOf(GORGE).inside === 2 && rowOf(GORGE).active === true);
const panels = [ANN, BOB].map(function (a) { return panel(a).open === true; });
ask('/staffworld dungeons cooldown ' + wire(gorge));
yes('K4 an admin closes it, with people there: it is empty and on its cooldown (' + answer.said + ')', answer.ok && /^Robber's Gorge/.test(answer.said) &&
    on(GORGE).length === 0 && rowOf(GORGE).active === false && rowOf(GORGE).until > w.now());
w.run(5000);
yes('K5 and the panel they had up is gone (' + JSON.stringify(panels) + ')', panels.join() === 'true,true' && !panel(ANN).open && !panel(BOB).open);
ask('/staffworld dungeons open ' + wire(gorge));
yes('K6 and opens it again at its first tier (' + answer.said + ')', answer.ok && rowOf(GORGE).active === true && same(on(GORGE), wants(GORGE, 1)));
w.run(2000);
yes('K6b and those who stand there are asked', panel(ANN).open === true && panel(BOB).open === true);
go(ANN, FAR); go(BOB, FAR);
const lost = [];
DOC.camps.forEach(function (c) {
  const key = endOf(c).toLowerCase();
  if (!R().isActive(key)) { R().staffTurn(key, true); }
  const spot = w.box().__thornswoodDungeonEntry.frontOf(R().placeFor(key).rooms);
  // The way staff.ts moves somebody: cell or world, spot and turn.
  w.moveTo(ADA, spot.desc, spot.pos);
  w.run(2500);
  const pos = spot.pos, there = spot.desc === WORLD && pos.length === 3 && spot.rot.length === 3;
  const quiet = !C().roomAt(ADA);
  // Twenty metres on, toward the camp.
  const a = c.front.rot[2] * Math.PI / 180;
  go(ADA, [pos[0] + Math.sin(a) * 1400, pos[1] + Math.cos(a) * 1400, pos[2]]);
  if (!there || !quiet || C().roomAt(ADA) !== key || !tiers(ADA)) { lost.push([c.name, there, quiet, C().roomAt(ADA), tiers(ADA)].join(' ')); }
  go(ADA, FAR);
});
yes('K7 staff are put before each camp with no panel up, and twenty metres toward it the panel comes (' + lost.join('; ') + ')', lost.length === 0);
yes('K8 a place that is no camp has no such spot', C().frontOf({ '1529d:skyrim.esm': true }) === null && C().frontOf(null) === null);
ask('/staffworld dungeons view');
yes('K8b and the page offers Teleport for each camp', DOC.camps.every(function (c) { return rowOf(c).go === true; }));

// Staff open, close and shut down every dungeon there is: the camps with them.
const standing = function () { return DOC.camps.filter(function (c) { return on(c).length > 0; }).length; };
// Whoever left one uncleared left it over five minutes ago, so its own rule has closed it.
w.run(6 * MIN);
const opened = function () { return DOC.camps.filter(function (c) { return rowOf(c).active; }).length; };
ask('/staffworld dungeons openall ' + wire(''));
w.run(2 * MIN);
ask('/staffworld dungeons view');
yes('K9 Open All opens every camp, each with its first tier there (' + answer.said + ' ' + [opened(), standing()] + ')', opened() === 16 && standing() === 16);
// Traders and boards tell of what is active (Patrick, 27 Dec 2026), a camp too.
const RUM = function () { return w.box().__thornswoodDungeonRumours; };
const TOWN = { Hjaalmarch: 'morthal', 'The Pale': 'dawnstar', Falkreath: 'falkreath', Whiterun: 'whiterun' };
const paper = function (c) { return RUM().trouble(TOWN[c.hold]).find(function (r) { return r.name === c.name; }); };
const untold = DOC.camps.filter(function (c) { const r = paper(c); return !r || / hold$/.test(r.where) || r.tiers.join() !== Object.keys(c.wants).sort().join() || r.omen; });
yes('K9b each hold\'s board names its camps, where they are and their tiers (' + untold.map(function (c) { return c.name + ' ' + JSON.stringify(paper(c)); }).join('; ') + ')', untold.length === 0);
const refs = require('../gamemode-tables/MERCHANT_TRADERS.json').byRef;
const talk = {};
Object.keys(refs).filter(function (r) { return refs[r].hold === 'Hjaalmarch'; }).slice(0, 1).forEach(function (r) { for (let d = 0; d < 60; d++) { talk[RUM().rumour(r, d * 24 * 60 * MIN)] = true; } });
const told = Object.keys(talk).filter(function (x) { return x.indexOf(' of ' + GORGE.name + ', ') > 0; });
yes('K9c and a trader tells of one (' + told + ')', told.length === 1 && /It can be taken on at tiers 1, 2 and 3\./.test(told[0]));
yes('K9d a camp has no omens', DOC.camps.every(function (c) { return rowOf(c).omens.length === 0 && !rowOf(c).omen; }));
ask('/staffworld dungeons closeall ' + wire(''));
w.run(2 * MIN);
ask('/staffworld dungeons view');
yes('K10 Close All closes and empties them (' + [opened(), standing()] + ')', opened() === 0 && standing() === 0);
ask('/staffworld dungeons shut ' + wire(gorge));
yes('K11 a camp is shut down (' + answer.said + ')', answer.ok && rowOf(GORGE).shut === true);
w.run(COOLDOWN + 5 * MIN);
const ASK_GORGE = Q.delves().find(function (r) { return r.delve.place === GORGE.name; });
const gorgeWork = function () { return w.box().__thornswoodQuests.describe(DOT, traderOf(ASK_GORGE.id)).find(function (o) { return o.id === ASK_GORGE.id; }); };
yes('K11b and its work is not given, and says why (' + gorgeWork().check.slice(-60) + ')', gorgeWork().state === 'unavailable' && /is closed for now/.test(gorgeWork().check));
yes('K12 and stays empty whoever is at it, its cooldown over', on(GORGE).length === 0 && !R().isActive(gorge));
go(ANN, west(GORGE, 100 * 70));
yes('K13 with no panel', !panel(ANN).open);
yes('K14 the server restarts', w.restart().loaded);
ALL.concat(ADA).forEach(w.arrive);
w.run(MIN);
yes('K15 and it is shut down still', on(GORGE).length === 0 && !R().isActive(gorge) && R().isShut(gorge));
ask('/staffworld dungeons open ' + wire(gorge));
yes('K16 until staff open it (' + answer.said + ')', answer.ok && same(on(GORGE), wants(GORGE, 1)));
ask('/staffworld dungeons shutall ' + wire(''));
w.run(2 * MIN);
yes('K17 Shut Down All empties every camp', standing() === 0);

// ----------------------------------------------------------------- Z --
yes('Z no handler threw (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
const said = w.logged(/\[dungeon (camps|rest|door)\] .*(could not (be |save|switch|bring)|threw|refused, so)/);
yes('Z the camps, the rest and the door logged no fault (' + said.slice(0, 3).join(' | ') + ')', said.length === 0);
t.done(w);
