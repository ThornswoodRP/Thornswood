'use strict';
/*
  test-9586-dungeon-claims.js

  Scenario: systems/property.md, "Dungeons and camps that may be claimed" and
  "What nobody may hold".

  The designer's hold lists, 17 December 2026 (#9586), say which dungeons and
  camps may be claimed, by whom and after what: a party of so many, a
  faction, an Expert of a trade, once the place was cleared so many times.
  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), with the content build's tables and the placed
  cast of the real catalogue.

  Ada leads a party of six: Ada, Bor, Cid, Dag and Eir are of the Companions,
  Fen of none. Gro is on their own, of the Skyrim Army, and Hal leads it.

    T  The table: every room is a building of the door table, no room is in
       two rows, no rule names a trade, faction or tier the server does not
       know, and a rule that needs a clear has something to clear or is one
       of the places whose encounters are not built yet. The property page
       names every place.
    A  Fort Dunstad, which takes one clear at tier 4, 24 hours and five of one
       faction: refused with the rule before a clear; a clear of its lowest
       tier does not count; a clear of tier 4 does; it waits 24 hours; a
       person on their own, a member who does not lead, and a party with four
       of the faction there are each told why; the fifth there, the fort is
       the Companions'.
    B  Held: it is one claim for all its rooms, its people pass its doors, its
       enemies are off, its door opens with no panel, a chest in its prison is
       theirs. The Steward grants it to nobody, staff cannot open it, and
       nobody is sent there.
    C  Given up: its enemies come back when its turn comes, and it has to be cleared again.
    D  Halted Stream Camp (three Bandits), where one bandit killed twice is no
       clear. Cleared, it is refused to a party of no Bandits.
    E  Rockwallow Mine: an Expert Miner and nobody else. Silent Moons Camp: a
       party of four with an Expert Blacksmith among them.
    F  Bleakwind Basin has no door: Gro claims it at the giants' chest, all
       its chests are Gro's, its giants are gone, and it counts as the one
       property Gro claims. Blizzard Rest: the chest alone, once cleared, and
       the giants stay.
    G  Fort Snowhawk is a Leader's of the Skyrim Army; Fort Greymoor is
       nobody's.
    H  A cellar inside a held inn: refused to somebody else, to its holder and
       to the Steward who would grant it, with the reason each time.
    I  A claim from before the rules on a dungeon with a rule, or on one room
       of such a place, ends at the first start. One on a place that was open
       to anybody stays.
    R  A restart keeps the claims, the count and the enemies off.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folders, which it removes.

      node game/tests/test-9586-dungeon-claims.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const RULES = require('../data/dungeon-claims.json').places;
const TIERS = require('../data/dungeon-tiers.json').places;
const NAMES = require('../gamemode-tables/BUILDING_NAME.json');
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');
const WAY_OUT = require('../gamemode-tables/WAY_OUT.json');
const KEEP = require('../gamemode-tables/NPC_POPULATION_DATA.json').keep.filter(r => r[6] === 'enemy' || r[6] === 'animal');

const TAMRIEL = '3c:Skyrim.esm', HOUR = 3600000;
const rule = name => RULES.filter(r => r.name === name)[0];
const onGround = (r, k) => !!r.area && k[2] === r.area.world && Math.hypot(k[3][0] - r.area.at[0], k[3][1] - r.area.at[1]) <= r.area.reach;
const fight = r => KEEP.filter(k => (r.rooms || []).includes(k[2]) || onGround(r, k));
const copyOf = (r, tier) => { const p = TIERS.filter(q => q.cells.some(c => (r.rooms || []).includes(c)))[0]; return p && p.copies[tier] ? Object.values(p.copies[tier].cells) : []; };

// ------------------------------------------------------------ T. the table --
const rooms = [].concat.apply([], RULES.map(r => r.rooms || []));
// A home outdoors is in the table once the plugin that places it is in the load order the table was built of (#10801).
const LOADED = require('../data/last-plugin.json').loadOrder, away = r => !LOADED.includes(r.split(':')[1]);
const homes = [].concat.apply([], RULES.filter(r => r.home).map(r => r.rooms));
const lost = rooms.filter(r => !NAMES[r] && !(homes.includes(r) && away(r)));
yes('T1 every room is a building of the door table (' + lost.join(', ') + ')', rooms.length > 30 && lost.length === 0);
yes('T2 no room is in two rows', new Set(rooms).size === rooms.length);
yes('T3 every trade, tier, count and hold is one the server knows', RULES.every(r => (!r.expert || ['miner', 'blacksmith', 'mage'].includes(r.expert)) &&
  (!r.clear || (r.clear.times >= 1 && (r.clear.tier === undefined || (r.clear.tier >= 1 && r.clear.tier <= 5)))) && (!r.people || r.people <= 6) &&
  ['whiterun', 'morthal', 'dawnstar', 'falkreath'].includes(r.hold)));
const empty = RULES.filter(r => r.clear && !(r.clear.tier > 1 ? KEEP.some(k => copyOf(r, r.clear.tier).includes(k[2])) : fight(r).length)).map(r => r.name).sort();
yes('T4 the places nobody can clear for their rule yet are the ones not built (' + empty.join(', ') + ')',
    empty.join() === ['Bloodlet Throne', 'Dawnstar Sanctuary', 'Fellglow Keep', "Hela's Folly", 'Kjenstag Ruins', 'Knifepoint Ridge', 'Nightcaller Temple', 'Shrine of Mehrunes Dagon'].join());
const PAGE = require('fs').readFileSync(require('path').join(__dirname, '../../docs/systems/property.md'), 'utf8').split('## Dungeons and camps that may be claimed')[1].split('\n## ')[0];
yes('T5 the property page names every one (' + RULES.filter(r => !PAGE.includes(r.name)).map(r => r.name).join(', ') + ')', RULES.every(r => PAGE.includes(r.name)));

// ------------------------------------------------------------- the world --
const DUNSTAD = '15282:Skyrim.esm', PRISON = '52390:Skyrim.esm', HALTED = '43fab:Skyrim.esm', ROCKWALLOW = '2e760:Skyrim.esm', MOONS = '15211:Skyrim.esm';
const GREYMOOR = '1527c:Skyrim.esm', GREYMOOR_PRISON = '352c7:Skyrim.esm', SNOWHAWK = '15276:Skyrim.esm';
const HEARTH = '13814:Skyrim.esm', CELLAR = '5d01d:Skyrim.esm', CELLAR_DOOR = '5d58a:Skyrim.esm';
const DOOR_BASE = '1a6f4:Skyrim.esm', CHEST_BASE = '10fde4:Skyrim.esm';
const doorInto = b => Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === b && !WAY_OUT[d])[0];
const COMPANIONS = [1001, 1002, 1003, 1004, 1005];
const PEOPLE = { profiles: [1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009],
  accounts: { 1001: 'a', 1002: 'b', 1003: 'c', 1004: 'd', 1005: 'e', 1006: 'f', 1007: 'g', 1008: 'h', 1009: 'i' },
  factionProfiles: { Companions: COMPANIONS, 'Skyrim Army': [1007, 1008] }, factionLeaderProfiles: { 'Skyrim Army Leader': [1008] },
  offices: { 1009: { steward: ['dawnstar', 'winterhold'] } } };

function town(name, register) {
  const files = { 'private/allowed.json': PEOPLE };
  if (register) { files['private/property.json'] = register; }
  const w = standIn.world({ name: name, files: files });
  [[DOOR_BASE, 'DOOR'], [CHEST_BASE, 'CONT'], ['15493:Thornswood-Content.esp', 'BOOK'], ['15494:Thornswood-Content.esp', 'KEYM'], ['15495:Thornswood-Content.esp', 'MISC']]
    .forEach(r => w.record(r[0], r[1]));
  w.doorAt = (desc, cell, pos) => w.ref(w.idOf(desc), { base: DOOR_BASE, cell: cell, pos: pos });
  let next = 0x1ff000;
  w.chestAt = (cell, pos) => w.ref(w.idOf((next++).toString(16) + ':Skyrim.esm'), { base: CHEST_BASE, cell: cell, pos: pos || [0, 0, 0], inventory: { entries: [] } });
  return w;
}
const w = town('dungeon-claims');
const D = {
  dunstad: w.doorAt(doorInto(DUNSTAD), TAMRIEL, [300000, 0, 0]), prison: w.doorAt(doorInto(PRISON), TAMRIEL, [301000, 0, 0]),
  halted: w.doorAt(doorInto(HALTED), TAMRIEL, [310000, 0, 0]), rockwallow: w.doorAt(doorInto(ROCKWALLOW), TAMRIEL, [320000, 0, 0]),
  moons: w.doorAt(doorInto(MOONS), TAMRIEL, [330000, 0, 0]), greymoor: w.doorAt(doorInto(GREYMOOR), TAMRIEL, [340000, 0, 0]),
  snowhawk: w.doorAt(doorInto(SNOWHAWK), TAMRIEL, [350000, 0, 0]),
  hearth: w.doorAt(Object.keys(BY_DOOR).sort().filter(d => BY_DOOR[d] === HEARTH && d !== CELLAR_DOOR && !WAY_OUT[d])[0], TAMRIEL, [360000, 0, 0]),
  cellar: w.doorAt(CELLAR_DOOR, HEARTH, [500, 0, 0])
};
// Tier 4's people, whom the stand-in does not place.
KEEP.filter(k => copyOf(rule('Fort Dunstad'), 4).includes(k[2])).forEach(k => { if (!w.row(w.idOf(k[0]))) { w.ref(w.idOf(k[0]), { type: 'NPC_', base: k[1], cell: k[2], pos: k[3], isDead: false, isDisabled: false }); } });
const bleak = rule('Bleakwind Basin').area.at, blizzard = rule('Blizzard Rest').area.at;
const C = {
  prison: w.chestAt(PRISON), bleak: w.chestAt(TAMRIEL, [bleak[0] + 100, bleak[1], 0]), bleakTwo: w.chestAt(TAMRIEL, [bleak[0] - 900, bleak[1], 0]),
  blizzard: w.chestAt(TAMRIEL, [blizzard[0], blizzard[1], 0])
};
const who = (id, pid, name, more) => w.person(id, Object.assign({ profileId: pid, name: name, town: 'whiterun', cell: TAMRIEL, pos: [0, 0, 0] }, more || {}));
const EXPERT_SMITH = { prof: 'smith', half: 'platewright', rank: 'expert' };
const ADA = who(0xff000801, 1001, 'Ada'), BOR = who(0xff000802, 1002, 'Bor', EXPERT_SMITH), CID = who(0xff000803, 1003, 'Cid'), DAG = who(0xff000804, 1004, 'Dag'),
      EIR = who(0xff000805, 1005, 'Eir'), FEN = who(0xff000806, 1006, 'Fen'), GRO = who(0xff000807, 1007, 'Gro'), HAL = who(0xff000808, 1008, 'Hal'), IDA = who(0xff000809, 1009, 'Ida');
const ALL = [ADA, BOR, CID, DAG, EIR, FEN, GRO, HAL, IDA], PARTY = [ADA, BOR, CID, DAG, EIR, FEN];
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); return; }
ALL.forEach(w.arrive);
w.run(30000);
w.say(IDA, '/office hold steward dawnstar');
const P = () => w.box().__thornswoodProperty, R = () => w.box().__thornswoodDungeonClaims, S = () => w.box().__thornswoodSocial;
[1002, 1003, 1004, 1005, 1006].forEach(pid => S().joinParty(1001, pid));

const last = a => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
const at = (a, id, by) => { const r = w.row(id); w.moveTo(a, r.worldOrCellDesc, [r.pos[0] + (by || 0), r.pos[1], r.pos[2]]); };
const look = (a, ask, id) => { at(a, id); w.say(a, ask + ' ' + (id >>> 0).toString(16)); return w.row(a)[ask === '/doorlook' ? 'thornswoodDoorLine' : 'thornswoodStorageLine']; };
const claim = (a, id) => { look(a, '/doorlook', id); w.say(a, '/claim'); return last(a); };
const chest = (a, id) => { look(a, '/storagelook', id); w.say(a, '/storage claim ' + (id >>> 0).toString(16)); return last(a); };
const holder = b => P().holderOf(b);
const idsOf = rows => rows.map(r => w.idOf(r[0]));
const slay = ids => ids.forEach(id => w.die(id, ADA, null));
const raise = ids => ids.forEach(id => { w.row(id).isDead = false; });
const off = ids => ids.filter(id => w.row(id).isDisabled === true).length;
const times = slug => (R().state()[slug] || { times: 0 }).times;

// ------------------------------------------------------- A. Fort Dunstad --
const low = idsOf(fight(rule('Fort Dunstad'))), top = idsOf(KEEP.filter(k => copyOf(rule('Fort Dunstad'), 4).includes(k[2])));
const BEFORE = 'Fort Dunstad is claimed by the leader of a party of 5 or more of one faction once it has been cleared at tier 4 and 24 hours have passed. It has not been cleared yet.';
yes('A1 before a clear it is offered to nobody and refused with its rule (' + claim(ADA, D.dunstad) + ')', last(ADA) === BEFORE && look(ADA, '/doorlook', D.dunstad).x === '');
yes('A2 and the panel at its door says so', w.box().__thornswoodDungeonEntry.view(DUNSTAD, ADA, '', doorInto(DUNSTAD)).access === BEFORE);
slay(low);
yes('A3 a clear of its lowest tier (' + low.length + ' of them) does not count', low.length > 8 && times('fort-dunstad') === 0);
raise(low);
slay(top.slice(1));
yes('A4 one left standing in tier 4 is no clear', top.length > 5 && times('fort-dunstad') === 0);
slay(top.slice(0, 1));
yes('A5 the last of tier 4 is (' + claim(ADA, D.dunstad) + ')', times('fort-dunstad') === 1 && /^Fort Dunstad is cleared\. In 24 hours the leader of a party of 5/.test(last(ADA)));
yes('A5b it opens 24 hours after the clear', Math.abs(R().state()['fort-dunstad'].open - w.now() - 24 * HOUR) < 60000);
R().state()['fort-dunstad'].open = w.now();
yes('A6 a day on it is offered to anybody at its door', look(GRO, '/doorlook', D.dunstad).x === 'claim');
yes('A7 and at the door of its prison, the same place', look(GRO, '/doorlook', D.prison).x === 'claim' && w.row(GRO).thornswoodDoorLine.n === 'Fort Dunstad');
yes('A8 somebody who leads no party is told (' + claim(GRO, D.dunstad) + ')', /and you lead no party\.$/.test(last(GRO)) && !holder(DUNSTAD));
[ADA, BOR, CID, DAG, FEN].forEach(a => at(a, D.dunstad, 50));
at(EIR, D.dunstad, 5000);
yes('A9 so is a member who does not lead (' + claim(BOR, D.dunstad) + ')', /and you lead no party\.$/.test(last(BOR)) && !holder(DUNSTAD));
yes('A10 four of the faction and one of none are not five (' + claim(ADA, D.dunstad) + ')', /4 of you are here from the Companions\.$/.test(last(ADA)) && !holder(DUNSTAD));
at(EIR, D.dunstad, 60);
yes('A11 with the fifth there it is the Companions\' (' + claim(ADA, D.dunstad) + ')', holder(DUNSTAD).faction === 'Companions' && /^You claim Fort Dunstad for the Companions\./.test(last(ADA)));

// ------------------------------------------------------------- B. held --
yes('B1 one claim for every room', Object.keys(P().claims()).length === 1 && holder(PRISON) === holder(DUNSTAD));
yes('B2 its people pass its doors, and nobody else', P().mayPass(CID, 1003, DUNSTAD) && !P().mayPass(GRO, 1007, DUNSTAD));
yes('B3 its enemies are off, in its rooms and its yard (' + off(low) + ' of ' + low.length + ')', off(low) === low.length);
yes('B4 its door opens with no panel', w.box().__thornswoodDungeonEntry.pressed(GRO, D.dunstad, doorInto(DUNSTAD)) !== 'asked');
yes('B5 a chest in its prison goes with it', P().storageHouse(C.prison) === DUNSTAD && /belongs to Fort Dunstad/.test(chest(GRO, C.prison)));
yes('B6 its people take from that chest and rob nobody; anybody else robs the Companions (#9080)',
    P().ownerOfPlace(C.prison) === 0 && P().robbedFaction(C.prison, 1001) === '' && P().robbedFaction(C.prison, 1007) === 'the Companions');
w.run(HOUR / 20);
yes('B6 and minutes later they are off still', off(low) === low.length);
const rested = () => w.box().__thornswoodDungeonRest, FORT = rested().placeFor(DUNSTAD).key;
const fort = () => rested().staffRows().rows.filter(x => x.key === FORT)[0];
const told = act => { try { return act(); } catch (e) { return e.message; } };
const one = told(() => rested().staffTurn(FORT, true)), every = told(() => rested().staffAll(true));
w.run(HOUR / 60);
yes('B7 staff see it is claimed and cannot open it, and Open All leaves it closed (' + one + ' / ' + every + ')',
    fort().held && !fort().waiting && /^Somebody holds /.test(one) && /1 (is )?claimed/.test(every) && off(low) === low.length);
yes('B8 nobody is sent there for guild work or by a rumour', rested().isShut(DUNSTAD) && rested().isShut(copyOf(rule('Fort Dunstad'), 4)[0]));

// --------------------------------------------------------- C. given up --
w.say(ADA, '/giveup property ' + DUNSTAD);
yes('C1 given up (' + last(ADA) + ')', !holder(DUNSTAD));
at(GRO, D.dunstad);
yes('C2 it takes its turn among the active dungeons again', !fort().held && !rested().isShut(DUNSTAD));
for (let h = 0; h < 12 && !fort().active; h++) { w.run(HOUR / 2); }
yes('C2 and its enemies are back once it opens (' + off(low) + ' off)', fort().active && off(low) === 0);
yes('C3 and it has to be cleared again (' + claim(ADA, D.dunstad) + ')', last(ADA) === BEFORE);
look(IDA, '/doorlook', D.dunstad); w.say(IDA, '/office grant 1007');
yes('C4 the Steward grants it to nobody (' + last(IDA) + ')', !holder(DUNSTAD) && last(IDA) === BEFORE);

// ------------------------------------------------- D. Halted Stream Camp --
const camp = idsOf(fight(rule('Halted Stream Camp')));
yes('D0 it has bandits inside and out (' + camp.length + ')', camp.length >= 5);
for (let i = 0; i < 3; i++) { slay(camp.slice(0, 1)); raise(camp.slice(0, 1)); }
slay(camp.slice(0, -1));
yes('D1 one bandit killed again and again is no clear, nor is all but one', times('halted-stream-camp') === 0);
slay(camp.slice(-1));
yes('D2 all of them down is one', times('halted-stream-camp') === 1);
PARTY.forEach(a => at(a, D.halted, 40));
yes('D3 a party of no Bandits is told (' + claim(ADA, D.halted) + ')', /of the Bandits, and you are not one of them\.$/.test(last(ADA)) && !holder(HALTED));

// ------------------------------------------------------------ E. experts --
yes('E1 Rockwallow Mine is refused to somebody who is no Expert Miner (' + claim(FEN, D.rockwallow) + ')', last(FEN) === 'Rockwallow Mine is claimed by an Expert Miner. You are not one.' && !holder(ROCKWALLOW));
w.row(FEN).thornswoodCharacter = Object.assign({}, w.row(FEN).thornswoodCharacter, { cls: 'miner', ranks: { miner: 'expert' } });
yes('E2 and claimed by one (' + claim(FEN, D.rockwallow) + ')', holder(ROCKWALLOW).by === 1006);
slay(idsOf(fight(rule('Silent Moons Camp'))));
PARTY.forEach(a => at(a, D.moons, 40));
at(BOR, D.moons, 4000);
yes('E3 Silent Moons Camp is refused with no Expert Blacksmith there (' + claim(ADA, D.moons) + ')', /None of you here is one\.$/.test(last(ADA)) && !holder(MOONS));
at(BOR, D.moons, 40);
yes('E4 and claimed with one, by the party\'s leader (' + claim(ADA, D.moons) + ')', holder(MOONS).by === 1001 && !holder(MOONS).faction);

// -------------------------------------------------------------- F. camps --
const giants = idsOf(fight(rule('Bleakwind Basin'))), rest = idsOf(fight(rule('Blizzard Rest')));
yes('F1 the giants\' chest offers Bleakwind Basin (' + look(GRO, '/storagelook', C.bleak).x + ')', w.row(GRO).thornswoodStorageLine.x === 'Claim Bleakwind Basin');
yes('F2 and Gro claims it (' + chest(GRO, C.bleak) + ')', holder('camp:bleakwind-basin').by === 1007 && /^You claim Bleakwind Basin\./.test(last(GRO)));
yes('F3 its giants are gone (' + off(giants) + ' of ' + giants.length + ')', giants.length > 0 && off(giants) === giants.length);
const opens = (a, id) => { at(a, id); const r = w.activate(id, a); if (r.opened) { w.activate(id, a); } return r.opened; };
yes('F4 both chests open for Gro and not for Ada', opens(GRO, C.bleak) && opens(GRO, C.bleakTwo) && !opens(ADA, C.bleakTwo));
yes('F5 it is the one property Gro claims (' + claim(GRO, D.hearth) + ')', /^You hold Bleakwind Basin already/.test(last(GRO)) && !holder(HEARTH));
holder('camp:bleakwind-basin').touched -= 10 * 24 * HOUR; opens(GRO, C.bleak);
yes('F6 opening a chest there keeps it', holder('camp:bleakwind-basin').touched === w.now());
yes('F7 Blizzard Rest is refused until it is cleared (' + chest(ADA, C.blizzard) + ')', /^A chest at Blizzard Rest is claimed by anybody once it has been cleared\. It has not been cleared yet\.$/.test(last(ADA)));
slay(rest);
yes('F8 and then the chest is claimed as storage (' + chest(ADA, C.blizzard) + ')', P().storageHolder(w.descOf(C.blizzard)).by === 1001 && !holder('camp:blizzard-rest'));
yes('F9 the giants are not switched off, and the chest stays Ada\'s to lock', off(rest) === 0 && look(ADA, '/storagelook', C.blizzard).v === 'unlock');

// -------------------------------------------------------- G. the Army's --
yes('G1 Fort Greymoor is nobody\'s (' + claim(HAL, D.greymoor) + ')', last(HAL) === 'The Skyrim Army holds Fort Greymoor, so nobody claims it.');
yes('G2 Fort Snowhawk is refused to one of the Army who does not lead it (' + claim(GRO, D.snowhawk) + ')', /and you are no Leader of theirs\.$/.test(last(GRO)));
yes('G3 and its Leader claims it for the Army (' + claim(HAL, D.snowhawk) + ')', holder(SNOWHAWK).faction === 'Skyrim Army');

// ------------------------------------------------------- H. inner rooms --
claim(HAL, D.hearth);
yes('H0 Hal claims the Frozen Hearth (' + last(HAL) + ')', holder(HEARTH).by === 1008);
yes('H1 its cellar is offered to nobody and refused (' + claim(DAG, D.cellar) + ')', /which Hal holds\. Take it up/.test(last(DAG)) && !holder(CELLAR) && look(DAG, '/doorlook', D.cellar).x === '');
yes('H2 and Hal is told it is theirs already (' + claim(HAL, D.cellar) + ')', /which you hold, so it is yours already\.$/.test(last(HAL)));
w.say(IDA, '/office hold steward winterhold');
look(IDA, '/doorlook', D.cellar); w.say(IDA, '/office grant 1004');
yes('H3 the Steward cannot grant it (' + last(IDA) + ')', !holder(CELLAR) && /somebody holds, so it goes with that|answers to/.test(last(IDA)));

// ----------------------------------------------------------- R. a restart --
slay(low); raise(low);
slay(top);
const seen = times('fort-dunstad');
w.restart();
ALL.forEach(w.arrive);
w.run(30000);
yes('R1 the claims are kept', holder('camp:bleakwind-basin').by === 1007 && holder(SNOWHAWK).faction === 'Skyrim Army' && holder(MOONS).by === 1001);
yes('R2 so is the count (' + seen + ')', seen === 1 && times('fort-dunstad') === 1);
yes('R3 and the giants are off still', off(giants) === giants.length);
yes('Z0 the gamemode stayed loaded', w.loaded());
yes('Z1 no handler threw (' + w.faults.concat(w.threw).slice(0, 3).join(' | ') + ')', w.faults.length === 0 && w.threw.length === 0);
w.done();

// ------------------------------------- I. the register from before the rules --
const T0 = Date.UTC(2026, 9, 26, 11, 0, 0);
const row = (pid, name) => ({ by: pid, name: name, at: T0, touched: T0 });
const old = town('dungeon-claims-once', { claims: { [DUNSTAD]: row(1007, 'Gro'), [GREYMOOR]: row(1008, 'Hal'), [GREYMOOR_PRISON]: row(1006, 'Fen'), [ROCKWALLOW]: row(1001, 'Ada') },
  storage: {}, funds: {}, notices: {}, steps: { jailRule: T0 } });
yes('I0 a server with claims from before the rules starts', old.boot());
if (!old.loaded()) { console.log(old.loadError()); t.done(old); return; }
old.run(30000);
const Q = old.box().__thornswoodProperty;
yes('I1 the claim on a dungeon with a rule and the one on a single room of a fort ended', !Q.holderOf(DUNSTAD) && !Q.claims()[GREYMOOR_PRISON]);
yes('I2 the fort and the mine that were open to anybody stay their holders\'', Q.holderOf(GREYMOOR).by === 1008 && Q.holderOf(ROCKWALLOW).by === 1001);
yes('Z2 no handler threw (' + old.faults.concat(old.threw).slice(0, 3).join(' | ') + ')', old.faults.length === 0 && old.threw.length === 0);
t.done(old);
