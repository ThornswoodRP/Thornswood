'use strict';
/*
  test-9586-camp-claims.js

  Scenario: systems/property.md, "Dungeons and camps that may be claimed", for
  the outdoor camps with tiers (#9587): what is cleared there is the camp's
  own enemies, at the tier the camp runs at.

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), at Robber's Gorge (anybody, one clear),
  Falkreath Watchtower (a party of two, one clear at tier 3), Riverside Bandit
  Camp (one Bandit, one clear) and Kjenstag Ruins (the chest alone).

    A  Robber's Gorge: the panel says the rule under the tier, and its door
       is refused before a clear. All but one dead is no clear. The last one
       runs from the fight, which is one.
    B  Claimed at its door at once: the camp rests, nothing alive stands
       there, the loot is Ann's until she leaves, and the tier's lock is off.
    C  It gets no turn, no panel and no work while it is held, over a restart
       too, and staff cannot open it.
    D  Given up: it waits for its turn, its enemies are back with it, and it
       has to be cleared again.
    E  Falkreath Watchtower: a clear of tier 2 does not count. Tier 3 does, and
       somebody on their own is refused where a party of two is not.
    F  Riverside Bandit Camp: refused to somebody who is no Bandit, and one
       Bandit's own once cleared, not the faction's.
    G  Kjenstag Ruins: the chest is refused while its loot is in it, then
       claimed as storage. The draugr rise again, it pays nobody, and its lock
       stays as its holder left it.
    Z  Nothing threw.

  Read only, apart from its temp folders, which it removes.

      node game/tests/test-9586-camp-claims.js
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const DOC = require('../data/dungeon-camps.json');
const TIERS = require('../data/dungeon-tiers.json');
const own = fs.mkdtempSync(path.join(os.tmpdir(), 'camp-claims-gm-'));
process.on('exit', function () { fs.rmSync(own, { recursive: true, force: true }); });
const GM = path.resolve(process.env.GM || path.join(__dirname, '..', 'gamemode.js'));
fs.cpSync(path.join(path.dirname(GM), 'gamemode-tables'), path.join(own, 'gamemode-tables'), { recursive: true });
// Every place on its own clock: how many are active at once is test-10367's.
fs.writeFileSync(path.join(own, 'gamemode.js'), fs.readFileSync(GM, 'utf8').replace(/"activeAtOnce": \d+/, '"activeAtOnce": 1000'));

const MIN = 60000, WORLD = '3c:Skyrim.esm', COOLDOWN = TIERS.rest.restMinutes * MIN;
const w = standIn.world({ name: 'camp-claims', gm: path.join(own, 'gamemode.js'), files: { 'private/allowed.json': {
  profiles: [2000, 2001, 2002], accounts: { 2000: 'a', 2001: 'b', 2002: 'c' }, factionProfiles: { Bandits: [2002] }, factionLeaderProfiles: {} } } });
const text = s => Array.from(Buffer.from(s + '\0', 'latin1'));
const named = (desc, type, name) => w.record(desc, type, { editorId: name, fields: [{ type: 'EDID', data: text(name) }] });
Object.values(DOC.kinds).forEach(k => k.base.forEach(b => named(b, 'NPC_', 'EncBandit' + b.split(':')[0])));
named('20671:Skyrim.esm', 'CONT', 'TreasDraugrChestBoss');
named('20670:Skyrim.esm', 'CONT', 'TreasDraugrChest');
const camp = id => DOC.camps.find(c => c.id === id);
const endOf = c => Object.keys(c.chests).find(r => c.chests[r] === 'end');
DOC.camps.forEach(c => Object.keys(c.chests).forEach(r => {
  w.ref(w.idOf(r), { base: c.chests[r] === 'end' ? '20671:Skyrim.esm' : '20670:Skyrim.esm', cell: WORLD, pos: c.at.slice(), inventory: { entries: [] } });
}));
// The two pedestals whose gates a claw opens (dragon-claws.ts): their rooms are put back when they turn.
[['18328:Skyrim.esm', '1529d:Skyrim.esm'], ['93cde:Skyrim.esm', '22f52:Skyrim.esm']].forEach(p => {
  w.record(p[0], 'REFR', { fields: [{ type: 'NAME', data: [0x2b, 0x5d, 0x07, 0x00] }] });
  w.ref(w.idOf(p[0]), { base: '75d2b:Skyrim.esm', cell: p[1], pos: [0, 0, 0] });
});
const GORGE = camp('robbers-gorge'), TOWER = camp('falkreath-watchtower'), RIVER = camp('riverside-bandit-camp'), RUINS = camp('kjenstag-ruins');

const DOORS = require('../gamemode-tables/BUILDING_BY_DOOR.json'), WAY_OUT = require('../gamemode-tables/WAY_OUT.json'), HUT = '778f1:Skyrim.esm';
named('1a6f4:Skyrim.esm', 'DOOR', 'Door');
const DOOR = w.ref(w.idOf(Object.keys(DOORS).sort().find(d => DOORS[d] === HUT && !WAY_OUT[d])), { base: '1a6f4:Skyrim.esm', cell: WORLD, pos: [GORGE.at[0] + 60, GORGE.at[1], GORGE.at[2]] });

const FAR = [40000, -40000, 0];
let next = 0xff002000;
const someone = (name, pid) => {
  const id = w.person(next++, { profileId: pid, name: name, cell: WORLD, pos: FAR.slice(), inventory: { entries: [] } });
  w.row(id).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() };
  return id;
};
const ANN = someone('Ann', 2000), BOB = someone('Bob', 2001), CID = someone('Cid', 2002), ALL = [ANN, BOB, CID];
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
ALL.forEach(w.arrive);
w.run(2 * MIN);

const box = () => w.box(), C = () => box().__thornswoodDungeonCamps, R = () => box().__thornswoodDungeonRest, L = () => box().__thornswoodDungeonLoot;
const P = () => box().__thornswoodProperty, K = () => box().__thornswoodDungeonClaims;
const last = a => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
const go = (a, pos) => { w.moveTo(a, WORLD, pos); w.run(2000); };
const by = c => [c.at[0] + 30, c.at[1], c.at[2]];
// From the east, where no other of these camps is nearer.
const edge = c => { const x = Math.max(...c.spots.map(s => s.pos[0])), s = c.spots.find(p => p.pos[0] === x); return [x + 118 * 70, s.pos[1], s.pos[2]]; };
const panel = a => w.prop(a, 'thornswoodDungeonView') || {};
const foes = c => C().fighters(endOf(c)).map(f => f.id);
const alive = c => C().fighters(endOf(c), true).filter(f => w.row(f.id).isDisabled !== true && w.row(f.id).isDead !== true).length;
const times = slug => (K().state()[slug] || { times: 0 }).times;
const chestId = c => w.idOf(endOf(c));
const line = (a, c) => { w.moveTo(a, WORLD, w.row(chestId(c)).pos); w.say(a, '/storagelook ' + chestId(c).toString(16)); return w.row(a).thornswoodStorageLine; };
const claim = (a, c) => { line(a, c); w.say(a, '/storage claim ' + chestId(c).toString(16)); return last(a); };
const door = a => { w.moveTo(a, WORLD, w.row(DOOR).pos); w.say(a, '/doorlook ' + (DOOR >>> 0).toString(16)); w.say(a, '/claim'); return last(a); };
const wake = c => { if (!R().isActive(endOf(c))) { R().staffTurn(endOf(c).toLowerCase(), true); } };
const enter = (a, c, tier) => { go(a, edge(c)); w.say(a, '/dungeon tier ' + tier); w.run(200); w.say(a, '/dungeon enter'); w.run(200); };
const empty = (a, c) => { const id = chestId(c); w.row(id).isLocked = false; w.moveTo(a, WORLD, w.row(id).pos); w.activate(id, a); L().take(a, 'all', ''); w.activate(id, a); };

// ------------------------------------------------------- A. Robber's Gorge --
const RULE = 'Robber\'s Gorge is claimed by anybody once it has been cleared. It has not been cleared yet.';
go(ANN, edge(GORGE));
yes('A1 the panel says the rule under the tier (' + panel(ANN).access + ')', panel(ANN).open === true && /^Its tier 1 enemies are there now\./.test(panel(ANN).access) && panel(ANN).access.endsWith(' ' + RULE));
w.say(ANN, '/dungeon enter');
w.run(200);
go(ANN, by(GORGE));
yes('A2 its door is refused before a clear (' + door(ANN) + ')', last(ANN) === RULE);
const gang = foes(GORGE);
gang.slice(1).forEach(id => w.die(id, ANN, null));
yes('A3 all but one of ' + gang.length + ' dead is no clear', gang.length > 3 && times('robber-s-gorge') === 0);
box().__thornswoodNpcFight.options.gone(gang[0]);
yes('A4 the last one ran from the fight, which clears it', times('robber-s-gorge') === 1);

// -------------------------------------------------------------- B. claimed --
yes('B0 the end chest is locked by its tier or open, and the camp is active', R().isActive(endOf(GORGE)));
w.row(chestId(GORGE)).isLocked = true;
yes('B1 Ann claims it at its door (' + door(ANN) + ')', /^You claim Robber's Gorge\./.test(last(ANN)) && P().holderOf(HUT).by === 2000);
yes('B2 it rests at once and nothing alive stands there', !R().isActive(endOf(GORGE)) && alive(GORGE) === 0);
yes('B3 the bodies are there for Ann, who cleared it', gang.slice(1).every(id => w.row(id).isDisabled !== true) && R().pays(endOf(GORGE).toLowerCase(), ANN) && !R().pays(endOf(GORGE).toLowerCase(), BOB));
yes('B4 the tier\'s lock is off her chest', w.row(chestId(GORGE)).isLocked === false);
go(ANN, FAR);
w.run(20000);
yes('B5 and once she has left they are gone', gang.every(id => w.row(id).isDisabled === true));

// ----------------------------------------------------------------- C. held --
w.run(COOLDOWN + 5 * MIN);
yes('C1 its cooldown over, it gets no turn', !R().isActive(endOf(GORGE)) && alive(GORGE) === 0 && R().isShut(endOf(GORGE)));
go(BOB, edge(GORGE));
yes('C2 Bob comes: no panel', panel(BOB).open !== true);
let said = '';
try { said = R().staffTurn(endOf(GORGE).toLowerCase(), true); } catch (e) { said = e.message; }
w.run(MIN);
yes('C3 staff cannot open it (' + said + ')', /^Somebody holds /.test(said) && alive(GORGE) === 0);
yes('C4 the server restarts', w.restart().loaded);
ALL.forEach(w.arrive);
w.run(2 * MIN);
yes('C5 and it is Ann\'s and empty still', P().holderOf(HUT).by === 2000 && alive(GORGE) === 0 && !R().isActive(endOf(GORGE)));
go(BOB, FAR);

// ------------------------------------------------------------- D. given up --
w.say(ANN, '/giveup property 778f1:Skyrim.esm');
for (let i = 0; i < 24 && !R().isActive(endOf(GORGE)); i++) { w.run(COOLDOWN / 4); }
yes('D1 given up, its turn comes and its enemies are back (' + alive(GORGE) + ')', !P().holderOf(HUT) && R().isActive(endOf(GORGE)) && alive(GORGE) === foes(GORGE).length);
yes('D2 and it has to be cleared again (' + door(ANN) + ')', last(ANN) === RULE);
go(ANN, FAR);

// ------------------------------------------------- E. Falkreath Watchtower --
wake(TOWER);
enter(ANN, TOWER, 2);
foes(TOWER).forEach(id => w.die(id, ANN, null));
yes('E1 a clear of tier 2 does not count for tier 3', C().tier(endOf(TOWER)) === 2 && times('falkreath-watchtower') === 0);
w.run(20000);
go(ANN, FAR);
w.run(COOLDOWN + 5 * MIN);
wake(TOWER);
enter(ANN, TOWER, 3);
foes(TOWER).forEach(id => w.die(id, ANN, null));
yes('E2 one of tier 3 does (tier ' + C().tier(endOf(TOWER)) + ')', times('falkreath-watchtower') === 1);
yes('E3 Ann on her own is refused (' + claim(ANN, TOWER) + ')', /party of 2 or more, and you lead no party\.$/.test(last(ANN)));
box().__thornswoodSocial.joinParty(2000, 2001);
w.moveTo(BOB, WORLD, by(TOWER));
yes('E4 with Bob beside her it is hers (' + claim(ANN, TOWER) + ')', (P().holderOf('camp:falkreath-watchtower') || {}).by === 2000 && alive(TOWER) === 0);
go(ANN, FAR); go(BOB, FAR);

// ------------------------------------------------ F. Riverside Bandit Camp --
wake(RIVER);
go(CID, by(RIVER));
foes(RIVER).forEach(id => w.die(id, CID, null));
yes('F1 cleared, it is refused to somebody who is no Bandit (' + claim(BOB, RIVER) + ')', last(BOB) === 'Riverside Bandit Camp is claimed by anybody of the Bandits, and you are not one of them.');
yes('F2 and one Bandit claims it, for themselves (' + claim(CID, RIVER) + ')', P().holderOf('camp:riverside-bandit-camp').by === 2002 && !P().holderOf('camp:riverside-bandit-camp').faction);
go(BOB, FAR); go(CID, FAR);

// -------------------------------------------------------- G. Kjenstag Ruins --
wake(RUINS);
go(BOB, by(RUINS));
w.dice(0.5);
foes(RUINS).forEach(id => w.die(id, BOB, null));
w.row(chestId(RUINS)).isLocked = false;
yes('G1 the chest is refused while its loot is in it (' + claim(BOB, RUINS) + ')', /^This chest still holds what is to be won here\./.test(last(BOB)) && !P().storageHolder(endOf(RUINS)));
empty(BOB, RUINS);
yes('G2 emptied, it is Bob\'s storage (' + claim(BOB, RUINS) + ')', (P().storageHolder(endOf(RUINS)) || {}).by === 2001 && w.row(chestId(RUINS)).isLocked === true);
w.say(BOB, '/storage unlock ' + chestId(RUINS).toString(16));
go(BOB, FAR);
w.run(COOLDOWN + 5 * MIN);
wake(RUINS);
yes('G3 the draugr rise again (' + alive(RUINS) + ')', R().isActive(endOf(RUINS)) && alive(RUINS) === foes(RUINS).length);
yes('G4 and the lock is as Bob left it, not the tier\'s', w.row(chestId(RUINS)).isLocked === false);
go(CID, by(RUINS));
foes(RUINS).forEach(id => w.die(id, CID, null));
yes('G5 it pays nobody, for it is Bob\'s', L().onChest(CID, chestId(RUINS)) === null && !L().holdsLoot(CID, chestId(RUINS)));

yes('Z0 no handler threw (' + w.faults.concat(w.threw).slice(0, 3).join(' | ') + ')', w.faults.length === 0 && w.threw.length === 0);
const faults = w.logged(/\[dungeon (camps|rest|door|claims)\] .*(could not (be |save|switch|bring)|threw|refused, so)/);
yes('Z1 the camps, the rest and the claims logged no fault (' + faults.slice(0, 3).join(' | ') + ')', faults.length === 0);
t.done(w);
