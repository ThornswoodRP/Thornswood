'use strict';
/*
  Scenario: systems/world-events.md
  #9581, the Siege of Markarth, tier 5: the real event, its people and its
  story over the whole gamemode, from the commander to the end chest.

    A  it goes on only by its own switch; who stands, at which tier
    B  the work, the road, the camp and the stables: every word outside
    C  the hidden way, the city's people and the ones who turn
    D  the leaders, the ritual, and what Maeric will hear
    E  the treasury: shut until the city is won, and the end it makes
    F  every ending there is, and the talk each needs
    G  a death in the city is for good for who said yes, and only there
    H  Start Over: the city as on its first evening, and everybody asked again
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const read = n => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', n), 'utf8'));
const ID = 'markarth-siege', TAMRIEL = '3c:Skyrim.esm', CITY = '16d71:Skyrim.esm', TREASURY = '16e00:Skyrim.esm', GOLD = 0xf;
const DATA = read('world-events.json').events.find(e => e.id === ID);
const w = standIn.world({ name: 'siege-of-markarth', settings: { thornswoodAdmins: [101] } });
function box(desc, base, edid, type, cell, pos) {
  w.record(base, type, { editorId: edid, fields: [{ type: 'EDID', data: Array.from(Buffer.from(edid + '\0', 'latin1')) }] });
  return w.ref(w.idOf(desc), { desc: desc, base: base, type: type, cell: cell, pos: pos });
}
const safe = box('c5f60:Skyrim.esm', '800e0:Skyrim.esm', 'SafewithLock', 'CONT', TREASURY, [-5600, -860, 140]);
const cityChest = box('1:Skyrim.esm', '20671:Skyrim.esm', 'TreasBanditChest', 'CONT', TREASURY, [-5200, -1200, -16]);
const barrel = box('61854:Skyrim.esm', '10de07:Skyrim.esm', 'BarrelFood01', 'CONT', TAMRIEL, [-172459, 3152, -3477]);
const records = box('e7e8c:Skyrim.esm', '1d13c:Skyrim.esm', 'TreasUpperChestEMPTY', 'CONT', '16203:Skyrim.esm', [-5327, -1424, -170]);
const altar = box('c7b73:Skyrim.esm', 'ec970:Skyrim.esm', 'AltarOfMolagBalFurniture01', 'FURN', '18be9:Skyrim.esm', [-735, 2080, -599]);
const WAYS = read('own-rooms.json').ways.filter(h => h.event === ID).map(h => w.ref(w.idOf(h.ref), { desc: h.ref, base: h.base, type: 'DOOR', cell: h.cell || h.world, pos: h.pos }));
DATA.opens.forEach((d, i) => { if (d !== '18bf9:Skyrim.esm') w.ref(w.idOf(d), { desc: d, base: '64092:Skyrim.esm', type: 'DOOR', cell: CITY, pos: [-174000 - i, 5000, -3300] }); });
const house = w.ref(w.idOf('18bf9:Skyrim.esm'), { desc: '18bf9:Skyrim.esm', base: '64092:Skyrim.esm', type: 'DOOR', cell: '18be9:Skyrim.esm', pos: [-3120, -272, -10] });
w.row(house).isLocked = true;
DATA.groups.forEach(g => g.bases.forEach(b => w.record(b, 'NPC_')));
const ADMIN = w.person(0xff000101, { profileId: 101, name: 'Admin', cell: TAMRIEL, pos: [0, 0, 0] });
const FIVE = ['Kesh', 'Aldis', 'Inga', 'Borri', 'Runa'].map((n, i) => w.person(0xff000800 + i, { profileId: 1000 + i, name: n, cell: TAMRIEL, pos: [0, 0, 0] }));
const KESH = FIVE[0], ALDIS = FIVE[1], everybody = [ADMIN].concat(FIVE);
yes('A0 the whole gamemode loads', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
everybody.forEach(w.arrive); w.run(20000);
const E = () => w.box().__thornswoodWorldEvents, view = who => { const v = w.prop(who, 'thornswoodDungeonView'); return v && v.open ? v : null; };
const send = (action, v) => { w.say(ADMIN, '/staffworld worldevents ' + action + ' ' + encodeURIComponent(JSON.stringify([E().view().revision].concat(v)))); w.run(3000); };
const flip = on => send('switch', [ID, on]);
const slots = () => w.readPrivate('world-events.json').slots, member = key => parseInt(slots()[ID + '/' + key], 16) >>> 0, stands = id => !!slots()[ID + '/' + id + '#0'];
const press = (who, ref) => { w.moveTo(who, w.row(ref).worldOrCellDesc, w.row(ref).pos); return w.activate(ref, who); };
const pick = (who, n) => { w.say(who, '/eventsay ' + n); w.run(300); };
const told = word => E().told(ID).indexOf(word) >= 0;
const choices = () => view(KESH) ? view(KESH).ask.choices : [];
// Presses somebody (a group) or a thing (its reference) and the choice that begins so. False when there is none.
const say = (whom, begins) => { press(KESH, typeof whom === 'number' ? whom : member(whom + '#0')); const n = choices().findIndex(c => c.indexOf(begins) === 0); if (n < 0) return false; pick(KESH, n); return true; };
const offers = (whom, begins) => { press(KESH, typeof whom === 'number' ? whom : member(whom + '#0')); return choices().some(c => c.indexOf(begins) === 0); };
const group = id => DATA.groups.find(g => g.id === id), size = gs => gs.reduce((n, g) => n + g.bases.length, 0);
const fell = id => { group(id).bases.forEach((_, i) => { const a = member(id + '#' + i); w.moveTo(KESH, w.row(a).worldOrCellDesc, w.row(a).pos); w.die(a, KESH, null); w.run(200); }); };

// ------------------------------------------------- A. who stands --
send('all', [true]);
yes('A1 "every event on" leaves it off', !E().isOn(ID));
send('all', [false]); flip(true);
const foes = DATA.groups.filter(g => !g.people), waiting = DATA.groups.filter(g => g.when), first = foes.filter(g => !g.when);
yes('A2 its own switch puts it on, and Markarth is held', E().isOn(ID) && E().heldBy('markarth') === DATA.name);
yes('A3 the designer\'s 130 enemies (' + size(foes) + '), eight a group at most', size(foes) === 130);
yes('A4 everybody stands but those who wait for a word', E().view().rows.find(r => r.id === ID).standing === size(DATA.groups) - size(waiting) && !stands('alarm-north') && !stands('maeric-fight') && !stands('maeric-peace') && !stands('ready'));
const bad = first.filter(g => g.bases.some((_, i) => w.row(member(g.id + '#' + i)).difficultyTier !== 5));
yes('A5 every enemy fights at the fifth tier', bad.length === 0);
const people = DATA.groups.filter(g => g.people && !g.when), pop = w.box().__thornswoodNpcPopulation;
yes('A6 nobody of the ' + size(people) + ' people can be killed, and every enemy can', people.every(g => g.bases.every((_, i) => pop.keepsAlive(member(g.id + '#' + i)) === true)) && first.every(g => g.bases.every((_, i) => !pop.keepsAlive(member(g.id + '#' + i)))));
yes('A7 a house the game keeps shut is open', w.prop(house, 'isLocked') === false);
const mute = people.filter(g => { const ref = member(g.id + '#0'); press(KESH, ref); const s = w.spokenTo(KESH); pick(KESH, 'no'); return !s || s.actor !== ref || !s.lines.length; });
yes('A8 everybody has something to say', mute.length === 0);

// ------------------------------------------------- B. outside --
yes('B1 the commander gives the work', say('army-solitude', 'We will free') && told('sworn') && w.box().__thornswoodEventStory.journal(KESH).length === 1);
yes('B2 Suartez sends nobody alone', say('suartez', 'We are ready') && !told('band') && /five or more/.test(w.spokenTo(KESH).lines[0]));
FIVE.slice(1).forEach((_, i) => w.box().__thornswoodSocial.joinParty(1000, 1001 + i));
yes('B3 and gives a party of five the rest', say('suartez', 'We are ready') && told('band'));
yes('B4 his two go ahead, and wait at the hidden way', say('karth-hands', 'Go ahead') && !stands('karth-hands') && stands('ready'));
yes('B5 the prisoner on the road says nothing while the escort lives', !offers('road-prisoner', 'Cut'));
fell('road-escort');
yes('B6 and flees once freed', say('road-prisoner', 'Cut') && told('informed') && !stands('road-prisoner'));
yes('B7 the hidden way will not lift yet', WAYS.every(h => !press(KESH, h).allowed));
fell('stable-guard');
yes('B8 the stable-hand tells of it once the guard is dead', say('stable-hand', 'Is there another') && told('way-known') && stands('stable-hand'));
yes('B9 it asks for the yes first, as the gate does', !press(KESH, WAYS[0]).allowed && /gone for good/.test(view(KESH).ask.words.join(' ')));
w.say(KESH, '/foreverdeath yes'); w.run(1500);
yes('B9a and then opens, both ways', WAYS.every(h => press(KESH, h).allowed !== false));
yes('B10 the prisoner in the camp joins those who wait', say('camp-prisoner', 'Cut') && !stands('camp-prisoner') && stands('ready-prisoner'));
yes('B11 and turns the ballistas on the patrol', say('ready-prisoner', 'Turn them') && !stands('ballistas') && !stands('patrol-gate') && told('ballistas-quiet'));
yes('B12 the supplies burn, once, and are barrels again', say(barrel, 'Set it') && told('cache-burned') && !offers(barrel, 'Set it'));
fell('patrol-stables');
yes('B13 the patrol of six is told when its last falls', told('patrol-dead'));

// ------------------------------------------------- C. inside --
yes('C1 nobody turns before they know of the ritual', !offers('defector', 'Tell') && !offers('uneasy-sellsword', 'Then') && !offers('warrens-uneasy', 'Then'));
['knows-tavern', 'knows-temple', 'knows-house'].forEach((id, i) => say(id, ['Who holds', 'What happened', 'What is it'][i]));
yes('C2 the people who live there know who is where', told('clue-tavern') && told('clue-temple') && told('clue-house') && told('clues'));
yes('C3 Siora can be trusted', say('siora', 'We trust') && told('siora-trusted') && told('knows-ritual') && stands('siora'));
yes('C4 then the defector takes the foragers home', say('defector', 'Tell') && !stands('streets-south') && !stands('defector') && stands('streets-gate'));
E().fightBegan(member('streets-gate#0'), KESH); w.run(300);
yes('C5 so none of them answers the alarm', told('alarm') && !stands('alarm-north') && !stands('alarm-south'));
yes('C6 the mercenaries walk out, and their leader stays', say('uneasy-sellsword', 'Then') && !stands('mercenaries') && stands('gathrik'));
yes('C7 and the outlaws', say('warrens-uneasy', 'Then') && !stands('warrens-outlaws'));
yes('C8 the blacksmith is freed once the tower is clear', !offers('blacksmith', 'Cut') && (fell('tower-marauders'), say('blacksmith', 'Cut')) && !stands('blacksmith'));

// ------------------------------------------------- D. the leaders --
yes('D1 Maeric hears nobody while his leaders stand', offers('maeric', 'Kneel') && !offers('maeric', 'Your leaders') && !offers('maeric', 'Siora'));
yes('D2 the prisoners wait for the one who keeps them', !offers('mine-prisoners', 'Go.'));
yes('D3 the shrine waits for its Briarheart', !offers(altar, 'Tear'));
['claren', 'valthume', 'briarheart-two'].forEach(fell);
yes('D4 three are not enough', !told('leaders-broken') && !offers('maeric', 'Your leaders'));
fell('briarheart-three');
yes('D5 with four of them dead he will talk of leaving', told('leaders-broken') && offers('maeric', 'Your leaders') && !offers('maeric', 'Siora'));
yes('D6 the prisoners go, the shrine is broken, the ritual stops', say('mine-prisoners', 'Go.') && !stands('mine-prisoners') && say(altar, 'Tear') && told('ritual-stopped'));
yes('D7 a settlement needs the records too', !offers('maeric', 'Siora') && say(records, 'Take') && offers('maeric', 'Siora') && !offers(records, 'Take'));
yes('D8 a restart keeps every word', w.restart().loaded && (everybody.forEach(w.arrive), w.run(20000), told('ritual-stopped') && offers('maeric', 'Siora') && !stands('mercenaries')));
say('maeric', 'Siora');
yes('D9 it is made: he keeps the chair for a court, his people and Gathrik stand down, the hagravens do not', told('settlement') && stands('maeric-peace') && !stands('maeric') && !stands('maeric-fight') && !stands('keep-hall') && !stands('gathrik') && stands('hroldis') && stands('temple-witches'));

// ------------------------------------------------- E. the treasury --
const list = who => { const v = w.row(who).thornswoodLootView; return v && v.open ? v : null; };
const takeAll = (who, ref) => { if (w.row(ref).isOpen) w.activate(ref, who); const n = w.count(who, GOLD), seen = (w.row(who).thornswoodLootView || {}).at; press(who, ref); const v = list(who); if (v && v.at !== seen) w.say(who, '/loot all'); return w.count(who, GOLD) - n; };
const paid = takeAll(KESH, cityChest);
yes('E1 a chest in the city holds the designer\'s 50 to 100 gold (' + paid + ')', paid >= 50 && paid <= 100);
yes('E2 the safe is shut while a leader stands', takeAll(KESH, safe) === 0 && E().isOn(ID));
fell('rhorik'); fell('hroldis');
yes('E3 the city is won with the last of the six', told('leaders-dead') && told('city-won'));
const seen = w.heard(KESH).length, won = takeAll(KESH, safe); w.run(2000);
yes('E4 the safe pays 500 to 1000 gold (' + won + ')', won >= 500 && won <= 1000);
const held = desc => w.count(KESH, w.idOf(desc)) > 0;
yes('E5 with one of each thing the designer lists', ['a4dce', 'b3dfa', 'eafd0', 'eafd1', 'eafd2', 'eafd3', 'ae087'].every(x => held(x + ':Skyrim.esm')) && ['a2706', 'a2707', 'a2708'].filter(x => held(x + ':Skyrim.esm')).length === 1);
yes('E6 which ends the siege, with its ending and its title', !E().isOn(ID) && w.heardSince(KESH, seen).some(l => /made their peace in Markarth/.test(l)) && w.heardSince(KESH, seen).some(l => /Peacemaker of the Reach/.test(l)));
yes('E7 nobody of it is left, and the house is locked again', Object.keys(slots()).every(k => k.indexOf(ID) !== 0) && w.prop(house, 'isLocked') === true);

// ------------------------------------------------- F. every ending --
const SIX = ['claren', 'hroldis', 'valthume', 'rhorik', 'briarheart-two', 'briarheart-three'];
const run = (words, last) => { flip(true); SIX.forEach(fell); words(); const n = w.heard(KESH).length; takeAll(KESH, safe); w.run(2000); return !E().isOn(ID) && w.heardSince(KESH, n).some(l => last.test(l)); };
const stopIt = () => { say('mine-prisoners', 'Go.'); say(altar, 'Tear'); };
const fight = () => { say('maeric', 'Kneel'); fell('maeric-fight'); };
yes('F1 a surrender with the ritual broken', run(() => { stopIt(); say('maeric', 'Your leaders'); }, /left Markarth on their own feet, and the hired blades/));
yes('F2 a surrender with the cult alive', run(() => { say('maeric', 'Your leaders'); }, /somebody carried it away/));
yes('F3 total victory', run(() => { stopIt(); say(records, 'Take'); fight(); }, /its records are in your hands/));
yes('F4 the city taken and the cult alive', run(fight, /was not rooted out/));
flip(true);
yes('F5 Siora turned away is gone, and the city is warned', say('siora', 'We do not deal') && !stands('siora') && stands('alarm-north') && stands('alarm-south'));

// ------------------------------------------------- G. for good --
const G = () => w.box().__thornswoodEventForGood;
w.moveTo(ALDIS, CITY, [-173897, 5595, -3373]); w.run(3000);
yes('G1 somebody on the ground is asked', !!view(ALDIS) && /gone for good/.test(view(ALDIS).ask.words.join(' ')));
w.say(ALDIS, '/foreverdeath yes'); w.run(1500);
yes('G2 a yes puts them at risk in the city', G().atRisk(ALDIS) === true);
w.moveTo(ALDIS, TAMRIEL, [-168719, 6383, -4067]); w.run(1500);
yes('G3 and not outside its walls', !G().atRisk(ALDIS));

// ------------------------------------------------- H. Start Over --
say('army-solitude', 'We will free');
const before = E().runOf(ID), emptied = takeAll(KESH, cityChest) > 0 && takeAll(KESH, cityChest) === 0;
fell('claren');
w.moveTo(ALDIS, CITY, [-173897, 5595, -3373]); w.run(1500);
yes('H1 a try under way: words told, a leader dead, a chest empty', told('sworn') && told('claren-dead') && emptied && !view(ALDIS));
send('again', [ID, false]);
yes('H2 started over it stays on, as a new run with nothing told', E().isOn(ID) && E().runOf(ID) !== before && E().told(ID).length === 0);
yes('H3 who stood on the first evening stands again, and nobody else', E().view().rows.find(r => r.id === ID).standing === size(DATA.groups) - size(waiting) && stands('siora') && stands('claren') && !stands('alarm-north'));
yes('H4 the work is to be taken again', w.box().__thornswoodEventStory.journal(KESH).length === 0);
w.run(1500);
yes('H5 whoever is in the city is asked again', !!view(ALDIS) && /gone for good/.test(view(ALDIS).ask.words.join(' ')) && !G().atRisk(ALDIS));
yes('H6 its chests are full again', takeAll(KESH, cityChest) > 0);
yes('H7 the house is still open', w.prop(house, 'isLocked') === false);
flip(false);
yes('H8 and locked again once the event is off', w.prop(house, 'isLocked') === true);
// What was taken off an event's bodies is kept by their slots, and the record comes back whole (#10494).
yes('Z a restart keeps the bodies of an event, and chests and bodies still pay',
  Object.keys(w.readPrivate('dungeon-rewards-ledger.json').entries).some(k => /^event:.*#[0-7]$/.test(k)) &&
  w.restart().loaded && w.logged(/rewards unavailable/).length === 0);
t.done(w);
