'use strict';
/*
  Scenario: systems/world-events.md
  #10494, the Cleansing of Falkreath told from its first word to both its ends,
  with the event, the people, the things and the chests it ships with. This runs
  the whole gamemode over the stand-in server: three people, a Vigilant among
  them, take the work off the women in the forest, find both hidden ways, bring
  in who will fight beside them, get people out, make the Vampire Master's deal,
  break the shrine, cleanse the town at the altar and open the last chest, with
  Dawnbreaker in it once for the whole server. Then the other end: somebody
  takes Peryite's offer, staff say yes, and Falkreath has a Lich until somebody
  kills them. And staff hand the work out themselves, and a try nobody is left
  in starts over after a day.
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({ name: '10494-cleansing-story', settings: { thornswoodAdmins: [101] } });
const J = n => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', n), 'utf8'));
const ID = 'falkreath-cleansing', KING = 'falkreath-lich-king', GUEST = 'volkihar-guest', SKY = '3c:Skyrim.esm', TEMPLE = '13a71:Skyrim.esm', GOLD = 0xf;
const EVENTS = J('world-events.json').events, DATA = EVENTS.find(e => e.id === ID), STORY = J('event-stories.json').stories.find(s => s.event === ID);
const AWAY = [-60000, -60000, 0], WOOD = [-38400, -91000, -3130];
EVENTS.forEach(e => { if ([ID, KING, GUEST].includes(e.id)) e.groups.forEach(g => g.bases.forEach(b => w.record(b, 'NPC_'))); });
const box = (desc, base, edid, type, cell, pos) => {
  w.record(base, type, { editorId: edid, fields: [{ type: 'EDID', data: Array.from(Buffer.from(edid + '\0', 'latin1')) }] });
  return w.ref(w.idOf(desc), { desc: desc, base: base, type: type, cell: cell, pos: pos });
};
// What its things stand beside, its altar and its four chests.
[...new Set(DATA.props.map(p => p.beside + ' ' + p.world))].forEach(b => { const [d, cell] = b.split(/ (?=[0-9a-f]+:)/); w.ref(w.idOf(d), { desc: d, base: '31897:Skyrim.esm', type: 'DOOR', cell: cell, pos: DATA.props.find(p => p.beside === d).pos }); });
DATA.props.forEach(p => w.record(p.base, 'ACTI'));
const altar = box('7185b:Skyrim.esm', '71854:Skyrim.esm', 'ShrineofArkay', 'ACTI', TEMPLE, [-2133, -98, 0]);
const last = box('9d1be:Skyrim.esm', '10e4b8:Skyrim.esm', 'PersonalChestSmall', 'CONT', TEMPLE, [-2000, 50, 0]);
const treasury = box('f4862:Skyrim.esm', '6b5b4:Skyrim.esm', 'StrongBox', 'CONT', '13a79:Skyrim.esm', [0, 0, 0]);
// A potion of healing, as the plugin has one.
w.record('3eb15:Skyrim.esm', 'MGEF', { editorId: 'AlchRestoreHealth', fields: [{ type: 'EDID', data: Array.from(Buffer.from('AlchRestoreHealth\0', 'latin1')) }] });
w.record('3eadd:Skyrim.esm', 'ALCH', { fields: [{ type: 'EFID', data: { ref: '3eb15:Skyrim.esm' } }] });
const ways = {};
J('own-rooms.json').ways.filter(h => h.event === ID).forEach(h => { ways[h.key] = w.ref(w.idOf(h.ref), { desc: h.ref, base: h.base, type: 'DOOR', cell: h.cell || h.world, pos: h.pos }); });

const ADMIN = w.person(0xff000801, { profileId: 101, name: 'Admin', cell: SKY, pos: AWAY });
const SELENE = w.person(0xff000802, { profileId: 1002, name: 'Selene', cell: SKY, pos: WOOD });
const KESH = w.person(0xff000803, { profileId: 1003, name: 'Kesh', cell: SKY, pos: WOOD });
const BRAM = w.person(0xff000804, { profileId: 1004, name: 'Bram', cell: SKY, pos: WOOD });
const ODA = w.person(0xff000805, { profileId: 1005, name: 'Oda', cell: SKY, pos: WOOD });
const PARTY = [SELENE, KESH, BRAM], ALL = [ADMIN, ODA].concat(PARTY);
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
const FACTIONS = { 1002: ['Vigilants of Stendarr'] };
const ready = () => { w.box().__thornswoodFactionsOf = pid => FACTIONS[pid] || []; w.box().__thornswoodFactionNames = () => ['Dawnguard', 'Silver Hand', 'The Companions', 'Vigilants of Stendarr']; ALL.forEach(w.arrive); w.run(20000); };
ready();
const E = () => w.box().__thornswoodWorldEvents, S = () => w.box().__thornswoodEventStory, L = () => w.box().__thornswoodLich;
const flip = (id, on) => { w.say(ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([E().view().revision, id, on]))); w.run(5000); };
const act = (what, v) => { w.say(ADMIN, '/staffworld worldevents ' + what + ' ' + encodeURIComponent(JSON.stringify(v))); w.run(1000); };
const slots = () => w.readPrivate('world-events.json').slots, member = (key, id) => parseInt(slots()[(id || ID) + '/' + key], 16) >>> 0, stands = (key, id) => !!slots()[(id || ID) + '/' + key];
const told = word => E().told(ID).indexOf(word) >= 0;
const thing = key => w.box().__thornswoodProperty.benchRefs()['event:' + ID + '/' + key];
const view = who => { const v = w.prop(who, 'thornswoodDungeonView'); return v && v.open ? v : null; };
const lastSaid = who => { const s = w.spokenTo(who); return s ? s.lines.join(' ') : ''; };
const press = (who, ref) => { if (view(who)) w.say(who, '/eventsay no'); w.moveTo(who, w.row(ref).worldOrCellDesc, w.row(ref).pos); w.activate(ref, who); return view(who); };
/* Presses, and takes the choice these words are in. The answer's words, true for none, or null when there is no such choice. */
const talk = (who, ref, re) => {
  const v = press(who, ref), n = v && v.ask ? v.ask.choices.findIndex(c => re.test(c)) : -1;
  if (n < 0) return null;
  w.say(who, '/eventsay ' + n); w.run(1000);
  return view(who) && view(who).ask.words.join(' ') || lastSaid(who) || true;
};
const speak = (who, key, re) => talk(who, member(key + '#0'), re);
const offered = (who, ref) => { const v = press(who, ref); return v && v.ask.choices ? v.ask.choices.join(' / ') : ''; };
const kill = (key, n) => { for (let i = 0; i < (n || 1); i++) { const id = member(key + '#' + i); w.die(id, SELENE, null); } w.run(1500); };
const everyone = key => DATA.groups.find(g => g.id === key).bases.length;
const together = () => { [1003, 1004].forEach(p => w.box().__thornswoodSocial.joinParty(1002, p)); w.run(1000); };
const journal = who => S().journal(who);

// ---------------------------------------------------- A. the forest --
flip(ID, true);
yes('A1 it is on, and its people are read', E().isOn(ID) && DATA.groups.filter(g => g.people && !g.when).every(g => stands(g.id + '#0')));
yes('A2 the women cannot speak while the dead are on them', !press(KESH, member('woman#0')) && /followed us/.test(lastSaid(KESH)));
kill('forest-chasers', everyone('forest-chasers'));
yes('A3 with the four down they can', told('women-safe'));
yes('A4 one alone, or three with nobody of the right kind, is told who to bring', /three or more/.test(speak(KESH, 'woman', /take Falkreath back/)) && !told('taken'));
together();
yes('A5 the right party gets the work, and hears what dying there is', /Whoever dies in Falkreath/.test(speak(KESH, 'woman', /take Falkreath back/)) && told('taken'));
yes('A6 it is in all three journals', PARTY.every(who => journal(who).length === 1 && journal(who)[0].title === STORY.work.name) && !journal(ODA).length);
const go = who => { w.moveTo(who, SKY, WOOD); return who; };
yes('A7 the hunter knows one hidden way', !!speak(KESH, 'hunter', /way into the town/) && told('forest-way') && told('way-known'));
yes('A8 only somebody of the trade sees what the pale woman has, and gets the other out of her', speak(KESH, 'sick-woman', /no cold/) === null && !!speak(SELENE, 'sick-woman', /no cold/) && told('crypt-way'));
yes('A9 the hunter and the old Vigilant take up arms, and stand by the road', !!speak(KESH, 'hunter', /your bow/) && !!speak(KESH, 'vigilant', /Fight beside/) && stands('hunter-fights#0') && stands('vigilant-fights#0') && !stands('hunter#0'));
const mate = member('hunter-fights#0');
yes('A10 they are no enemy of the event, and nobody\'s prey', E().personOf(mate) === null && !press(ODA, mate) && !told('alarm'));
yes('A11 the soldier needs a potion that heals', speak(BRAM, 'soldier', /Drink this/) === null && !!speak(BRAM, 'soldier', /nothing for that/));
w.give(BRAM, 0x3eadd, 2);
const had = w.count(BRAM, 0x3eadd);
yes('A12 gets one, and stands up', had === 2 && !!speak(BRAM, 'soldier', /Drink this/) && w.count(BRAM, 0x3eadd) === 1 && stands('soldier-fights#0'));

// ------------------------------------------------------ B. the town --
yes('B1 those at the farm will not move while the street is not clear', offered(KESH, member('farm#0')) === '');
kill('streets-east', 5); kill('streets-west', 5); kill('inn-cultists', 3); kill('jail-guard', 1);
yes('B2 and leave once it is', !!speak(KESH, 'farm', /Run for the trees/) && told('farm-safe') && !stands('farm#0'));
yes('B3 the inn, the shop with a potion, the clerk and the mill hand', !!speak(KESH, 'inn', /hatch behind the bar/) && !!speak(BRAM, 'woodcutter', /Drink this/) && w.count(BRAM, 0x3eadd) === 0 && !!speak(KESH, 'clerk', /Take the books/) && !told('survivors-safe') && !!speak(KESH, 'armed', /Stand with us/) && stands('armed-fights#0'));
yes('B4 five of the seven is enough', told('survivors-safe'));
yes('B5 the sick cannot go to the temple while the Vampire Master has it', offered(KESH, member('jail#0')) === '' && offered(KESH, member('goods#0')) === '');
yes('B6 the altar is only an altar till then', press(KESH, altar) === null);
E().fightBegan(member('perimeter-east#0'), KESH); w.run(1000);
yes('B7 seen, more guards come to the jail', told('alarm') && stands('jail-more#0') && !press(KESH, member('jail#0')) && /More of them/.test(lastSaid(KESH)));
kill('jail-more', 2);

// ------------------------------------------------ C. the Vampire Master --
yes('C1 only one of the Volkihar can take him home', !/Volkihar/.test(offered(KESH, member('temple-master#0'))));
const said = speak(KESH, 'temple-master', /Tell us where he is/);
yes('C2 for a good death he says where Tansing hides', /east end/.test(said) && told('master-deal'));
yes('C3 his own are gone, and he stands to fight with nobody beside him', !stands('temple-vampires#0') && !stands('temple-master#0') && stands('master-fights#0') && !stands('master-thrall#0'));
yes('C4 the journal says where to look', journal(KESH)[0].goals ? journal(KESH)[0].goals.some(g => /side room/.test(g.text || g)) : JSON.stringify(journal(KESH)).indexOf('side room') > 0);
kill('master-fights');
yes('C5 with him dead the sick go to the temple and wait there', told('master-settled') && !!speak(KESH, 'jail', /altar/) && !!speak(KESH, 'goods', /altar/) && stands('temple-jail#1') && stands('temple-goods#0') && !stands('jail#0'));
yes('C6 the altar makes them well', !!talk(KESH, altar, /sick trader/) && !!talk(KESH, altar, /sick prisoners/) && told('goods-cured') && told('jail-cured') && !stands('temple-jail#0'));
yes('C7 and does not cleanse the town before the shrine is broken', !/Cleanse/.test(offered(KESH, altar)));

// --------------------------------------------------- D. the shrine --
const shrine = thing('peryite-shrine');
yes('D1 the shrine stands in the Catacombs with the note on it', !!shrine && /living are mine to claim/.test(press(KESH, shrine).ask.words.join(' ')));
yes('D2 it is read once, and cannot be broken while its servants live', talk(KESH, shrine, /Remember/) !== null && told('shrine-read') && offered(KESH, shrine) === '');
['road-overlord', 'graveyard-overlord', 'longhouse-overlord', 'hall-tansing', 'catacombs-avatar'].forEach(b => kill(b));
yes('D3 the five bosses down are told', told('overlords-down') && told('bosses-down'));
const lootOf = who => { const v = w.row(who).thornswoodLootView; return v && v.open ? v : null; };
const open = (who, ref) => { w.say(who, '/loot close'); const seen = (w.row(who).thornswoodLootView || {}).at; w.moveTo(who, w.row(ref).worldOrCellDesc, w.row(ref).pos); w.activate(ref, who); const v = lootOf(who); return v && v.at !== seen ? v : null; };
yes('D4 the last chest is locked, and shut besides', w.row(last).isLocked === true);
w.row(last).isLocked = false;
yes('D5 picked too soon it does not open', !open(KESH, last) && w.heard(KESH).some(l => /while Falkreath is sick/.test(l)));
yes('D6 broken', !!talk(KESH, shrine, /Break the shrine/) && told('shrine-broken') && /split down the middle/.test(press(KESH, shrine).ask.words[0]));
yes('D7 a restart keeps all of it', w.restart().loaded && (ready(), together(), told('shrine-broken') && told('master-deal') && stands('hunter-fights#0') && !stands('farm#0') && !!thing('peryite-shrine')));

// ------------------------------------------------- E. it is cleansed --
const plague = thing('plague-hall');
yes('E1 cleansed at the altar, the dead of the town lie down and its pools are gone', !!talk(KESH, altar, /Cleanse Falkreath/) && told('cleansed') && !stands('perimeter-north#0') && !stands('alarm-west#0') && !stands('hunter-fights#0') && !!plague && !thing('plague-hall'));
w.row(last).isLocked = false;
const v = open(KESH, last);
yes('E2 the last chest opens, with Dawnbreaker and the Dawnguard\'s four in it', !!v && ['Dawnbreaker', 'Dawnguard Rune Axe', 'Dawnguard Rune Hammer', 'Dawnguard Heavy Armor of Peerless Health', 'Dawnguard Armor of Peerless Stamina'].every(n => JSON.stringify(v).indexOf(n) > 0));
w.say(KESH, '/loot all'); w.run(2000);
yes('E3 which ends it, reclaimed', !E().isOn(ID) && PARTY.every(who => w.heard(who).some(l => /graves of Falkreath are quiet/.test(l))) && w.count(KESH, 0x4e4ee) === 1 && w.count(KESH, GOLD) >= 500);
yes('E4 and the journal is done with it', !journal(KESH).length);

// ----------------------------------------------- F. staff, and a day --
flip(ID, true);
w.row(last).isLocked = false;
w.moveTo(ADMIN, SKY, WOOD); PARTY.concat([ODA]).forEach(go);
act('hand', [ID]);
yes('F1 staff give the work to the right party beside them, and to nobody else', told('taken') && PARTY.every(who => journal(who).length === 1) && !journal(ODA).length);
kill('road-overlord');
w.moveTo(ADMIN, SKY, AWAY); PARTY.concat([ODA]).forEach(who => w.moveTo(who, SKY, AWAY));
w.run(5000);
// The server is off for that long, which the book's own clock counts like any other hour.
const later = hours => { const book = w.readPrivate('world-events.json'); book.events[ID].quiet -= hours * 3600000; w.writePrivate('world-events.json', book); w.restart(); ready(); };
later(23);
yes('F2 a day less an hour with nobody in it changes nothing', told('taken') && told('road-dead'));
later(2);
yes('F3 after the day it has started over, and the women wait again', E().isOn(ID) && !told('taken') && !told('road-dead') && stands('road-overlord#0') && stands('forest-chasers#0') && !journal(KESH).length);

// ------------------------------------------------------ G. the offer --
together(); w.moveTo(ADMIN, SKY, WOOD); PARTY.forEach(go); act('hand', [ID]);
yes('G1 nobody can make Falkreath a Lich\'s by the switch', (flip(KING, true), !E().isOn(KING)));
['road-overlord', 'graveyard-overlord', 'longhouse-overlord', 'hall-tansing', 'catacombs-avatar'].forEach(b => kill(b));
const stone = thing('peryite-shrine');
yes('G2 the first yes asks staff', /Staff have to say yes/.test(talk(BRAM, stone, /Listen to the offer/)) && L().asking() && L().asking().pid === 1004);
yes('G3 till then it is nobody\'s', /What about the offer/.test(offered(KESH, stone)) && !/Take the offer/.test(offered(BRAM, stone)));
act('offer', [1004, true]);
yes('G4 staff said yes, and only Bram can take it', /Take the offer/.test(offered(BRAM, stone)) && !/Take the offer/.test(offered(KESH, stone)));
talk(BRAM, stone, /Take the offer/); w.run(6000);
yes('G5 the cleansing is over and Falkreath has its Lich-King', !E().isOn(ID) && E().isOn(KING) && L().isLich(BRAM) && E().heldBy('falkreath') === EVENTS.find(e => e.id === KING).name);
yes('G6 everybody hears which end it was', PARTY.every(who => w.heard(who).some(l => /has a king again/.test(l))));
yes('G7 the hatches are open to all, and the witness gives the work to the right party', Object.keys(ways).every(k => { w.moveTo(KESH, w.row(ways[k]).worldOrCellDesc, w.row(ways[k]).pos); return w.activate(ways[k], KESH).allowed !== false; }));
w.box().__thornswoodSocial.leaveParty(1004); w.box().__thornswoodSocial.joinParty(1002, 1005); w.run(1000);
yes('G8 it goes in the journal of those who took it, and not in the Lich\'s', !!talk(KESH, member('witness#0', KING), /end it/) && journal(KESH).length === 1 && journal(KESH)[0].title === 'The Lich-King of Falkreath' && !journal(BRAM).length);
w.moveTo(BRAM, SKY, WOOD); w.die(BRAM, SELENE, null); w.run(6000);
yes('G9 killed by somebody, the Lich is a living person again and Falkreath is free', !E().isOn(KING) && !L().isLich(BRAM) && E().heldBy('falkreath') === null && w.heard(KESH).some(l => /free/.test(l)));

// ------------------------------------------- H. a guest at Volkihar --
FACTIONS[1003] = ['Volkihar Clan'];
flip(ID, true);
yes('H1 one of the clan talks the Vampire Master into going', !!speak(KESH, 'temple-master', /Castle Volkihar/) && told('master-settled') && !stands('master-fights#0') && !stands('temple-vampires#0'));
yes('H2 and he stands in their hall', E().isOn(GUEST) && stands('master-guest#0', GUEST) && !press(KESH, member('master-guest#0', GUEST)) && lastSaid(KESH) !== '');
// Falkreath a second time, to its last chest.
w.moveTo(ADMIN, SKY, WOOD); PARTY.forEach(go); act('hand', [ID]);
['road-overlord', 'graveyard-overlord', 'longhouse-overlord', 'hall-tansing', 'catacombs-avatar'].forEach(b => kill(b));
talk(KESH, thing('peryite-shrine'), /Break the shrine/); talk(KESH, altar, /Cleanse Falkreath/);
w.row(last).isLocked = false;
const again = JSON.stringify(open(KESH, last) || '');
yes('H3 won again, the last chest pays, and there is still only one Dawnbreaker', told('cleansed') && /Dawnguard Rune Axe/.test(again) && !/Dawnbreaker/.test(again));

// ------------------------------------- I. who else fights the undead --
w.run(6000);
FACTIONS[1002] = ['The Companions'];
const fits = () => w.box().__thornswoodPlague.rightParty(1003, E().questOf(ID));
const tick = (name, on) => act('fighter', [E().view().revision, name, on]);
yes('I1 the Vigilants and the Dawnguard always count, and every other faction is there to tick', E().view().fighters.always.join() === 'Vigilants of Stendarr,Dawnguard' && E().view().fighters.others.map(f => f.name + f.on).join() === 'Silver Handfalse,The Companionsfalse');
yes('I2 a party with nobody of one is not the right one', !fits());
tick('The Companions', true);
yes('I3 ticked, the Companions\' party is', fits() && fs.readFileSync(path.join(w.dir, 'private', 'world-events.json'), 'utf8').includes('The Companions'));
yes('I4 a restart keeps the tick', w.restart().loaded && (ready(), together(), fits()));
tick('Dawnguard', false); tick('Nobody at All', true);
yes('I5 one that always counts cannot be taken off, nor one nobody knows put on', E().questOf(ID).factions.join() === 'Vigilants of Stendarr,Dawnguard,The Companions');
tick('The Companions', false);
yes('I6 and without the tick they do not count again', !fits());
// What was taken off an event's bodies is kept by their slots, and the record comes back whole (#10494).
yes('Z a restart keeps the bodies of an event, and chests and bodies still pay',
  Object.keys(w.readPrivate('dungeon-rewards-ledger.json').entries).some(k => /^event:.*#[0-7]$/.test(k)) &&
  w.restart().loaded && w.logged(/rewards unavailable/).length === 0);
t.done(w);
