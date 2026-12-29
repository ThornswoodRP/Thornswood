'use strict';
/*
  Scenario: systems/disease.md
  "The plague".
  #10494: Peryite's plague, over the whole gamemode on the stand-in server. It
  is caught from the event's own by their blows, on the event's ground without
  the right party, and from somebody at the worst stage who stays near for a
  minute. It has three stages that climb by themselves, it never kills, a potion
  or a temple clears it, a temple keeps it off for a while, and it is gone from
  everybody once the event is off.
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({ name: '10494-plague', settings: { thornswoodAdmins: [101] } });
const SKY = '3c:Skyrim.esm', TOWN = [-30300, -86700, -3111], FAR = [60000, 60000, 0], CURE = 'ae723:Skyrim.esm', TALOS = '100780:Skyrim.esm';
const TEMPLE = { desc: '16785:Skyrim.esm', pos: [-1, -1510, 149.8] };
w.record(CURE, 'ALCH'); w.record(TALOS, 'ACTI');
const man = (n, pid, name, x, more) => w.person(0xff010500 + n, Object.assign({ profileId: pid, name: name, cell: SKY, pos: [FAR[0] + x, FAR[1], FAR[2]] }, more));
const ADMIN = man(0, 101, 'Admin', 0), BRAM = man(1, 102, 'Bram', 5000), IMANI = man(2, 103, 'Imani', 6000, { inventory: { entries: [{ baseId: w.idOf(CURE), count: 2 }] } });
const KESH = man(3, 104, 'Kesh', 7000), SELENE = man(4, 105, 'Selene', 8000), DAGNY = man(5, 106, 'Dagny', 9000, { character: { tree: { toughness: 5 } } }), ODA = man(6, 107, 'Oda', 10000);
const ALTAR = w.ref(0xff200132, { base: TALOS, cell: TEMPLE.desc, pos: [TEMPLE.pos[0] + 50, TEMPLE.pos[1], TEMPLE.pos[2]] });
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'world-events.json'), 'utf8')).events.find(e => e.id === 'falkreath-cleansing');
DATA.groups.forEach(g => g.bases.forEach(b => w.record(b, 'NPC_')));
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
const ALL = [ADMIN, BRAM, IMANI, KESH, SELENE, DAGNY, ODA];
ALL.forEach(w.arrive);
const factions = () => { w.box().__thornswoodFactionsOf = pid => pid === 105 ? ['Vigilants of Stendarr'] : []; };
factions();
w.run(30000);
const E = () => w.box().__thornswoodWorldEvents, H = () => w.box().__thornswoodHurt, P = () => w.box().__thornswoodPlague, S = () => w.box().__thornswoodSocial;
const flip = on => { w.say(ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([E().view().revision, DATA.id, on]))); w.run(5000); };
const level = who => H().plagueOf(who), has = who => H().read(who).ills.some(i => i.k === 'plague');
const go = (who, pos, cell) => w.moveTo(who, cell || SKY, pos), away = who => go(who, [FAR[0] + 5000 + (who & 15) * 1000, FAR[1], 0]);
const minutes = n => w.run(n * 60000), told = (who, re) => w.heard(who).filter(l => re.test(l)).length;
const member = key => parseInt(w.readPrivate('world-events.json').slots[DATA.id + '/' + key], 16) >>> 0;
const struck = (by, who) => { const row = w.row(who); H().blow(who, by, 0, 0, false, false, false, false); row.percentages = Object.assign({}, row.percentages, { health: row.percentages.health - 0.01 }); w.run(1000); };

// ------------------------------------------------- A. no event, no plague --
go(BRAM, TOWN); minutes(5);
yes('A1 with the event off, Falkreath makes nobody sick', !has(BRAM));
yes('A2 and staff cannot give it', H().staff(BRAM, ['plague'], '').staff.indexOf('no plague') > 0 && !has(BRAM));
away(BRAM);
flip(true);

// ---------------------------------------------------------- B. the ground --
go(BRAM, TOWN); w.run(11000);
yes('B1 somebody alone in town is told at once', told(BRAM, /sickness hangs in the air/) >= 1);
w.run(39000); away(BRAM);
yes('B2 a ride through leaves nothing to feel', has(BRAM) && level(BRAM) === 0 && Object.keys(H().forNeeds(BRAM).add).length === 0);
minutes(11);
yes('B3 and it fades', !has(BRAM));
go(BRAM, TOWN); minutes(2);
yes('B4 two minutes there and they are sick, and told', level(BRAM) === 1 && told(BRAM, /You have the plague/) >= 1);
yes('B5 the first stage slows what comes back, and takes no health off', H().forNeeds(BRAM).add.healRateMult === -25 && H().forNeeds(BRAM).add.health === undefined);
minutes(14);
yes('B6 a quarter of an hour there is the worst of it', level(BRAM) === 3 && told(BRAM, /at its worst/) >= 1);
minutes(180);
yes('B7 three hours at the worst of it, and they live', w.row(BRAM).isDead !== true && w.row(BRAM).percentages.health > 0);
yes('B8 no bench at the worst of it', /too sick to work/.test(H().craftRefusal(BRAM, 0)));
go(DAGNY, TOWN); minutes(5);
yes('B9 Purified Blood: none of it takes', !has(DAGNY));
away(DAGNY);

// ----------------------------------------------------- C. the right party --
S().joinParty(105, 103); S().joinParty(105, 104);
[IMANI, KESH, SELENE].forEach((who, i) => go(who, [TOWN[0] + 4500 + i * 600, TOWN[1], TOWN[2]]));
[IMANI, KESH, SELENE].forEach((who, i) => go(who, [TOWN[0] - 1500 - i * 600, TOWN[1], TOWN[2]]));
minutes(5);
yes('C1 three with a Vigilant among them do not sicken from the ground', !has(IMANI) && !has(KESH) && !has(SELENE));
yes('C2 the Vigilant feels it', told(SELENE, /your kind knows its like/) >= 1 && told(IMANI, /your kind/) === 0);
S().leaveParty(104); minutes(2);
yes('C3 two of them do', level(IMANI) === 1 && level(SELENE) === 1);
[IMANI, KESH, SELENE].forEach(away);

// ---------------------------------------------------------- D. the blows --
const cultist = member('forest-camp-2#0'), vampire = member('temple-vampires#0');
struck(vampire, ODA); struck(ADMIN, ODA);
yes('D1 neither a vampire\'s blow nor a person\'s carries it', !has(ODA));
struck(cultist, ODA);
yes('D2 one blow from a cultist does not show', has(ODA) && level(ODA) === 0);
struck(cultist, ODA);
yes('D3 two do', level(ODA) === 1);
H().blow(ODA, cultist, 0, 0, false, false, false, false); const before = H().read(ODA).ills[0].dose; w.run(1000);
yes('D4 a blow that took nothing gives nothing', H().read(ODA).ills[0].dose === before);

// ---------------------------------------------------- E. stages and cures --
minutes(62);
yes('E1 an hour on, it is worse by itself', level(ODA) === 2 && H().forNeeds(ODA).add.health === -15 && told(ODA, /The plague is worse/) === 1);
minutes(75);
yes('E2 and at its worst after another', level(ODA) === 3);
w.eat(IMANI, w.idOf(CURE)); w.run(1000);
yes('E3 a potion of cure disease clears it', !has(IMANI));
go(SELENE, TEMPLE.pos, TEMPLE.desc); w.run(1000); w.activate(ALTAR, SELENE); w.run(1000); w.say(SELENE, '/shrine-blessing ' + w.row(SELENE).thornswoodShrinePrayer.id);
yes('E4 a temple clears it, and keeps it off', !has(SELENE) && told(SELENE, /keeps the plague off you for 30 minutes/) === 1);
go(SELENE, TOWN); minutes(10);
yes('E5 so they can stay in town', !has(SELENE));
away(SELENE);

// ---------------------------------------------------- F. from one to another --
const kesh = [FAR[0], FAR[1] + 9000, 0];
go(ODA, kesh); go(KESH, [kesh[0] + 300, kesh[1], 0]); w.run(40000);
H().staff(KESH, ['clear'], '');
yes('F1 forty seconds near somebody at the worst stage is nothing', !has(KESH));
go(KESH, [kesh[0] + 3000, kesh[1], 0]); w.run(15000);
go(KESH, [kesh[0] + 300, kesh[1], 0]); w.run(40000);
yes('F2 nor another forty after going away', !has(KESH));
w.run(40000);
yes('F3 a minute in one go is', level(KESH) === 1);
go(DAGNY, [kesh[0] + 100, kesh[1] + 200, 0]); go(ODA, FAR); go(IMANI, [kesh[0] + 200, kesh[1] + 100, 0]); minutes(3);
yes('F4 somebody at the first stage passes it to nobody', !has(IMANI) && !has(DAGNY));

// ------------------------------------------------------ G. a restart, the end --
yes('G1 the server restarts', w.restart().loaded);
factions(); ALL.forEach(w.arrive); w.run(30000);
yes('G2 who had it has it still', level(ODA) === 3 && level(KESH) === 1);
w.leave(KESH);
flip(false); w.run(15000);
yes('G3 Falkreath free, it is gone, and they are told', !has(ODA) && told(ODA, /The plague has passed/) === 1);
w.arrive(KESH); w.run(15000);
yes('G4 also from somebody who was away', !has(KESH));
t.done(w);
