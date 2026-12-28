'use strict';
/*
  Scenario: systems/world-events.md
  #9581: the story of a world event, which the designer's great sieges need.
  The whole gamemode over the stand-in server, with an event of its own put
  into the build beside the real ones: a commander who gives the work, two
  chiefs, a hidden way in, a chest in a house and the end chest.

    A  the people: they stand as set, cannot be killed, start nothing
    B  what they say: the panel, the party, the choices, what is far away
    C  words: who stands and who leaves, the hidden way, the alarm, a restart
    D  the chiefs, the sums, and a thing that is used
    E  the chests: once a run, over a restart with an event's body in the book
    F  the end: the ending, the title, the event over, what is left is theirs
    G  a story that does not hold together is not used
*/
const fs = require('fs'), path = require('path'), os = require('os');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const BASE = path.join(__dirname, '..');
const TAMRIEL = '3c:Skyrim.esm', INN = '16dfe:Skyrim.esm', TREASURY = '16e00:Skyrim.esm', GOLD = 0xf;
const SOLDIER = '85faa8:Thornswood-Content.esp', BANDIT = '3df06:Skyrim.esm', ROAD = [-172000, 5400, -3500], FIELD = [-160000, 9000, -3500];
const ID = 'test-story', CHEST = '1:Skyrim.esm', END = '2:Skyrim.esm', PAPERS = '3:Skyrim.esm';
const EVENT = { id: ID, name: 'A siege for the test', about: 'For the test.', leash: 768, tier: 5, bodyMinutes: 5, apart: true, opens: ['6:Skyrim.esm', '7:Skyrim.esm'], gold: [50, 60],
  town: { worlds: ['16d71:Skyrim.esm', INN, TREASURY], squares: {} }, locks: { buildings: [], holds: ['markarth'] },
  forGood: { ends: 'over', words: ['Yes?'], cells: [INN, TREASURY], outside: { world: TAMRIEL, pos: ROAD, turn: 0 } },
  sums: [{ tell: 'both-dead', of: ['one-dead', 'two-dead'], least: 2 }],
  loot: { rooms: [INN, TREASURY], endChest: END, when: 'both-dead', tells: 'won', shut: 'It will not open while one of them lives.',
    chests: { [END]: { theme: 'forsworn', end: [500, 600], gear: [['Bloodthorn'], ['Eye of Melka']] } }, piles: { theme: 'forsworn', chest: [51, 60], end: [1, 1], things: { chest: [5, 5] } } },
  groups: [
    { id: 'commander', name: 'The commander', names: ['Army Commander'], people: true, turns: [90], world: TAMRIEL, points: [ROAD], bases: [SOLDIER] },
    { id: 'prisoner', name: 'A prisoner', people: true, until: 'freed', world: TAMRIEL, points: [FIELD], bases: [SOLDIER] },
    { id: 'one', name: 'The first chief', tells: 'one-dead', world: INN, points: [[0, 0, 0]], bases: [BANDIT] },
    { id: 'two', name: 'The second and a guard', tells: 'two-dead', world: INN, points: [[300, 0, 0], [400, 0, 0]], bases: [BANDIT, BANDIT] },
    { id: 'watch', name: 'A watch', watch: true, world: TAMRIEL, points: [[-150000, 9000, -3500]], bases: [BANDIT] },
    { id: 'more', name: 'More of them', when: 'alarm', world: TAMRIEL, points: [[-150000, 9500, -3500]], bases: [BANDIT] },
    { id: 'friends', name: 'Those who help', when: 'freed', world: TAMRIEL, points: [[-150000, 8500, -3500]], bases: [BANDIT] }] };
const STORY = { event: ID, work: { name: 'The work', place: 'Markarth', from: 'The Army', goals: [
    { text: 'Free the prisoner.', done: 'freed' }, { text: 'Defeat both chiefs.', done: 'both-dead' }, { text: 'Open the chest.', when: ['both-dead'], done: 'won' }] },
  people: {
    commander: [{ not: ['freed'], words: ['Five of you, no fewer.'], choices: [{ text: 'We accept.', party: 2, few: 'Bring somebody.', join: true, tell: ['sworn'], says: ['Good. Go.'] }, { text: 'Which way?', if: ['sworn'], says: ['North.'] }, { text: 'I know the sign.', if: ['sworn'], rule: 'test-sign', says: ['So you do.'] }] },
      { if: ['freed'], words: ['You found them.'] }],
    prisoner: [{ words: ['Help!'], choices: [{ text: 'Cut the ropes.', tell: ['freed'] }] }] },
  things: [{ name: 'Papers', refs: [PAPERS], rows: [{ not: ['papers'], words: ['A ledger.'], choices: [{ text: 'Take it.', tell: ['papers'] }] }], pass: true }],
  news: { freed: 'The prisoner is free.' },
  ends: [{ on: 'won', if: ['papers'], name: 'The whole of it', words: 'It is won, and it is known.', title: 'Tester of Sieges' }, { on: 'won', name: 'Won', words: 'It is won.' }] };
const WAYS = [{ key: 'test-in', ref: '4:Skyrim.esm', to: 'test-out', event: ID, when: 'freed', shut: 'It looks like bare rock.', world: TAMRIEL, pos: [-159000, 9000, -3500], turn: 0, stand: [-159000, 9080, -3500], face: 0 },
  { key: 'test-out', ref: '5:Skyrim.esm', to: 'test-in', event: ID, when: 'freed', cell: INN, pos: [0, 500, 0], turn: 0, stand: [0, 580, 0], face: 0 }];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'event-story-'));
const built = fs.readFileSync(path.join(BASE, 'gamemode.js'), 'utf8'), at = built.indexOf('\n};', built.indexOf('const STAFF_DATA = {')) + 3;
fs.writeFileSync(path.join(dir, 'gamemode.js'), built.slice(0, at) + '\nSTAFF_DATA["world-events.json"].events.push(' + JSON.stringify(EVENT) + '); STAFF_DATA["event-stories.json"].stories.push(' + JSON.stringify(STORY) + '); STAFF_DATA["own-rooms.json"].ways.push(...' + JSON.stringify(WAYS) + ');' + built.slice(at));
fs.symlinkSync(path.join(BASE, 'gamemode-tables'), path.join(dir, 'gamemode-tables'), 'junction');
const w = standIn.world({ name: 'event-story', gm: path.join(dir, 'gamemode.js'), settings: { thornswoodAdmins: [101] } });
function box(desc, base, edid, type, cell, pos) {
  w.record(base, type, { editorId: edid, fields: [{ type: 'EDID', data: Array.from(Buffer.from(edid + '\0', 'latin1')) }] });
  return w.ref(w.idOf(desc), { desc: desc, base: base, type: type, cell: cell, pos: pos });
}
const chest = box(CHEST, '20671:Skyrim.esm', 'TreasBanditChest', 'CONT', INN, [0, 100, 0]), end = box(END, 'c5f5f:Skyrim.esm', 'SafewithLock', 'CONT', TREASURY, [0, 0, 0]);
const papers = box(PAPERS, '10de07:Skyrim.esm', 'SomePapers', 'ACTI', INN, [0, 200, 0]);
const hatch = box('4:Skyrim.esm', '10de06:Skyrim.esm', 'HatchTest', 'DOOR', TAMRIEL, [-159000, 9000, -3500]);
const cell = box('6:Skyrim.esm', '10de08:Skyrim.esm', 'JailTest', 'DOOR', INN, [0, 300, 0]), openDoor = box('7:Skyrim.esm', '10de09:Skyrim.esm', 'DoorTest', 'DOOR', INN, [0, 350, 0]);
w.row(cell).isLocked = true;
[SOLDIER, BANDIT].forEach(b => w.record(b, 'NPC_'));
const ADMIN = w.person(0xff000101, { profileId: 101, name: 'Admin', cell: TAMRIEL, pos: [0, 0, 0] });
const KESH = w.person(0xff000800, { profileId: 1000, name: 'Kesh', cell: TAMRIEL, pos: ROAD });
const ALDIS = w.person(0xff000801, { profileId: 1001, name: 'Aldis', cell: TAMRIEL, pos: ROAD });
const INGA = w.person(0xff000802, { profileId: 1002, name: 'Inga', cell: TAMRIEL, pos: ROAD });
const everybody = [ADMIN, KESH, ALDIS, INGA];
yes('A0 the whole gamemode loads', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
everybody.forEach(w.arrive); w.run(20000);
const E = () => w.box().__thornswoodWorldEvents, view = who => { const v = w.prop(who, 'thornswoodDungeonView'); return v && v.open ? v : null; };
const flip = on => { w.say(ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([E().view().revision, ID, on]))); w.run(3000); };
const slots = () => w.readPrivate('world-events.json').slots, member = key => parseInt(slots()[ID + '/' + key], 16) >>> 0, stands = key => !!slots()[ID + '/' + key];
const go = (who, ref) => w.moveTo(who, w.row(ref).worldOrCellDesc, w.row(ref).pos);
const press = (who, ref) => { go(who, ref); return w.activate(ref, who); };
const pick = (who, n) => { w.say(who, '/eventsay ' + n); w.run(500); };
const told = word => E().told(ID).indexOf(word) >= 0;

// ----------------------------------------------------- A. the people --
flip(true);
yes('A1 the event is on', E().isOn(ID));
const commander = member('commander#0');
yes('A2 the commander stands as set, by name', JSON.stringify(w.row(commander).pos) === JSON.stringify(ROAD) && w.row(commander).displayName === 'Army Commander' && w.row(commander).angle[2] === 90);
yes('A3 and cannot be killed, while a chief can', w.box().__thornswoodNpcPopulation.keepsAlive(commander) === true && !w.box().__thornswoodNpcPopulation.keepsAlive(member('one#0')));
yes('A4 those who wait for a word do not stand yet', !stands('friends#0') && !stands('more#0'));

yes('A5 a door the game keeps shut is open', w.prop(cell, 'isLocked') === false);

// ------------------------------------------------- B. what they say --
const said = who => { const s = w.spokenTo(who); return s ? s.lines[0] : ''; }, speeches = () => w.toVoice.filter(s => s.path === '/speak').length;
w.moveTo(ALDIS, w.row(commander).worldOrCellDesc, w.row(commander).pos); w.moveTo(INGA, w.row(commander).worldOrCellDesc, [w.row(commander).pos[0] + 1100, w.row(commander).pos[1], w.row(commander).pos[2]]);
yes('B1 a press opens nothing, and what they say goes to the chat and over their head, in their name', !press(KESH, commander).allowed && said(KESH) === 'Five of you, no fewer.' && w.spokenTo(KESH).name === 'Army Commander' && w.spokenTo(KESH).actor === commander);
yes('B1 whoever stands by hears it too, and nobody further off', said(ALDIS) === 'Five of you, no fewer.' && said(INGA) === '');
yes('B1 the panel holds the answers and no words', view(KESH) && view(KESH).name === 'Army Commander' && view(KESH).ask.words.length === 0 && view(KESH).ask.choices.join() === 'We accept.' && !view(ALDIS));
const spoke = speeches(); press(KESH, commander);
yes('B1 pressed again while they speak, they do not start over', speeches() === spoke && !!view(KESH));
w.run(20000); press(KESH, commander);
yes('B1 and later they say it again', speeches() === spoke + 1);
go(ALDIS, papers); go(INGA, papers);
pick(KESH, 0);
yes('B2 alone they are told to bring somebody, and nothing is told', said(KESH) === 'Bring somebody.' && !view(KESH) && !told('sworn'));
w.box().__thornswoodSocial.joinParty(1000, 1001);
press(KESH, commander); pick(KESH, 3);
yes('B3 a button that is not there does nothing but shut it', !view(KESH) && !told('sworn'));
press(KESH, commander); w.moveTo(KESH, TAMRIEL, FIELD); pick(KESH, 0);
yes('B4 nor does one pressed from far away', !view(KESH) && !told('sworn'));
press(KESH, commander); pick(KESH, 0);
yes('B5 with a party the work is given, and answered', told('sworn') && said(KESH) === 'Good. Go.' && !view(KESH));
const journal = who => w.box().__thornswoodEventStory.journal(who);
yes('B6 it is in the journal of who took it and of their party, and of nobody else', [KESH, ALDIS].every(who => journal(who).length === 1 && journal(who)[0].title === 'The work' && journal(who)[0].progress === '0 / 2') && journal(INGA).length === 0);
press(KESH, commander);
yes('B7 a choice that waits for a word is there after it', view(KESH).ask.choices.length === 2);
w.box().__thornswoodEventStory.rules['test-sign'] = { shows: (who, party) => who === KESH && party.length === 2, done: who => { signed = who; } };
let signed = 0;
press(ALDIS, commander); press(KESH, commander);
yes('B8 a choice with a rule shows by its rule', view(KESH).ask.choices.length === 3 && view(ALDIS).ask.choices.length === 2);
pick(KESH, 2);
yes('B9 and its rule hears the press', signed === KESH && said(KESH) === 'So you do.');
pick(KESH, 'no');
yes('B10 and Leave shuts it', !view(KESH));

// --------------------------------------------------------- C. words --
yes('C1 the hidden way is shut and says nothing of a way', !press(KESH, hatch).allowed && w.heard(KESH).some(l => /bare rock/.test(l)));
press(KESH, member('prisoner#0')); press(ALDIS, member('prisoner#0'));
const heardBefore = w.heard(ALDIS).length, ingaBefore = w.heard(INGA).length;
pick(KESH, 0);
yes('C2 the prisoner freed leaves, and those who help stand up', told('freed') && !stands('prisoner#0') && stands('friends#0'));
yes('C3 the party hears of it, and a stranger does not', w.heardSince(ALDIS, heardBefore).some(l => /prisoner is free/.test(l)) && !w.heardSince(INGA, ingaBefore).some(l => /prisoner/.test(l)));
pick(ALDIS, 0);
yes('C4 the same words on somebody else\'s panel are over', !view(ALDIS));
yes('C5 the hidden way is open', press(KESH, hatch).allowed !== false);
E().fightBegan(member('watch#0'), KESH); w.run(500);
yes('C6 the alarm is one of the words', told('alarm') && stands('more#0') && w.readPrivate('world-events.json').events[ID].alarm === true);
yes('C7 a restart keeps every word', w.restart().loaded && (everybody.forEach(w.arrive), w.run(20000), told('sworn') && told('freed') && told('alarm') && stands('friends#0') && !stands('prisoner#0')));
yes('C8 and the journal', journal(KESH).length === 1 && journal(KESH)[0].progress === '1 / 2');

// ------------------------------------------ D. the chiefs, the thing --
const kill = key => { const id = member(key); go(KESH, id); w.die(id, KESH, null); w.run(500); return id; };
const one = kill('one#0');
yes('D1 a chief down is told at once', told('one-dead') && !told('both-dead'));
kill('two#0');
yes('D2 a group is down with its last', !told('two-dead'));
yes('D3 the thing speaks', !press(KESH, papers).allowed && view(KESH).ask.words[0] === 'A ledger.');
pick(KESH, 0);
yes('D4 once used it is only itself', told('papers') && press(ALDIS, papers).allowed !== false && !view(ALDIS));

// ----------------------------------------------------- E. the chests --
const L = () => w.box().__thornswoodDungeonLoot;
const list = who => { const v = w.row(who).thornswoodLootView; return v && v.open ? v : null; };
const open = (who, ref) => { const seen = (w.row(who).thornswoodLootView || {}).at; press(who, ref); const v = list(who); return v && v.at !== seen ? v : null; };
const takeAll = (who, ref) => { if (w.row(ref).isOpen) w.activate(ref, who); const n = w.count(who, GOLD); const v = open(who, ref); if (v) w.say(who, '/loot all'); return w.count(who, GOLD) - n; };
const body = takeAll(KESH, one);
yes('E1 a chief\'s body holds the event\'s gold (' + body + ')', body >= 50 && body <= 60);
const paid = takeAll(KESH, chest);
yes('E2 a chest in its rooms holds its pile (' + paid + ')', paid >= 51 && paid <= 60);
yes('E3 once', takeAll(ALDIS, chest) === 0);
const before = w.heard(KESH).length;
yes('E4 the end chest is shut while a chief lives', takeAll(KESH, end) === 0);
yes('E5 a restart keeps the book, with an event\'s body in it', w.restart().loaded && (everybody.forEach(w.arrive), w.run(20000), takeAll(ALDIS, chest) === 0 && L().active !== false));

// -------------------------------------------------------- F. the end --
w.moveTo(KESH, INN, [0, 0, 0]); w.run(3000); w.say(KESH, '/foreverdeath yes'); w.run(1500);
kill('two#1');
yes('F1 the sum is made', told('two-dead') && told('both-dead') && journal(KESH)[0].progress === '2 / 3');
const v = open(KESH, end);
yes('F2 the end chest opens', !!v);
w.run(2000);
yes('F3 which ends the event', !E().isOn(ID) && !stands('commander#0'));
yes('F4 with the ending its words make, and its title for who said yes', w.heard(KESH).some(l => /won, and it is known/.test(l)) && w.heard(KESH).some(l => /You are Tester of Sieges/.test(l)) && !w.heard(ALDIS).some(l => /You are Tester/.test(l)));
yes('F4b which counts as cleared: the world stage is asked for what comes next (#9737)', w.log.some(l => /test-story: cleared; nothing proposed: No stage comes after Peace/.test(l)));
yes('F5 the journal is done with it', journal(KESH).length === 0);
yes('F6 its door is locked again, and one that was open is not', w.prop(cell, 'isLocked') === true && w.prop(openDoor, 'isLocked') !== true);
const won = takeAll(ALDIS, end) || takeAll(KESH, end);
yes('F7 and what the end chest holds is still theirs (' + won + ')', won >= 500 && won <= 600);
yes('F8 once', takeAll(KESH, end) === 0);
flip(true);
yes('F9 a new run starts from nothing', E().told(ID).length === 0 && stands('prisoner#0') && !stands('friends#0') && journal(KESH).length === 0 && takeAll(ALDIS, chest) >= 51);

// ------------------------------------------------- G. a broken story --
const check = w.box().__thornswoodEventStory.eventStories, doc = { events: [EVENT] };
const refused = (change, re) => { const s = JSON.parse(JSON.stringify(STORY)); change(s); try { check({ version: 1, stories: [s] }, doc); return false; } catch (e) { return re.test(e.message); } };
yes('G1 a whole one is used', (() => { check({ version: 1, stories: [STORY] }, doc); return true; })());
yes('G2 a word nothing tells is refused', refused(s => { s.ends[0].if = ['never']; }, /waits for never/));
yes('G3 so are people with nothing to say, people who are enemies, and no end', refused(s => { delete s.people.prisoner; }, /nothing to say/) && refused(s => { s.people.one = s.people.prisoner; }, /no people group/) && refused(s => { s.ends = []; }, /no end/));
fs.rmSync(dir, { recursive: true, force: true });
t.done(w);
