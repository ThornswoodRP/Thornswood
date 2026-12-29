'use strict';
/*
  Scenario: systems/death.md
  "Rising as one of the dead".
  #10494: whoever dies in the Cleansing of Falkreath with a yes rises as one of
  the dead until it is over, and is gone for good then. The whole gamemode over
  the stand-in server, with the event's own row, a party of three with a
  Vigilant in it and somebody alone.

    A  only a party that may take the quest is asked, and the doors stay shut to others
    B  a death: they rise in the Hall, marked, slow, and bound to the room
    C  what heals burns, what is holy ends them
    D  a restart keeps them, and puts the engine's mark back
    E  once Tansing is down they go where they like
    F  switched off with nothing settled, they are alive again
    G  the ending: everybody who rose is dead for good
    H  Start Over: the place comes back, and people only when the admin says so
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'world-events.json'), 'utf8')).events.find(e => e.id === 'falkreath-cleansing');
const RISE = DATA.forGood.rise, HALL = RISE.room, SKY = '3c:Skyrim.esm', CAIRN = '1408:Dawnguard.esm', INN = '3a184:Skyrim.esm';
const TOWN = [-30300, -86700, -3111], DOOR = '17764:Skyrim.esm', DOOR_AT = [-29418, -87534, -2958], TALOS = '100780:Skyrim.esm', POTION = '3eadd:Skyrim.esm', SWORD = '4e4ee:Skyrim.esm';
const EXIT = RISE.exits[0];

const c = { pk: [], asked: [], given: [], full: false };
const w = standIn.world({ name: '10494-risen', settings: { thornswoodAdmins: [101] }, site: (where, body) => {
  if (where === '/api/staff/game/unpk') {
    if (c.full) return { ok: false, message: 'Corvus was not given back: every slot is taken.' };
    c.given.push(body); c.pk = c.pk.filter(p => p !== body.characterProfileId); return { ok: true, was: true, name: 'Corvus' };
  }
  if (where !== '/api/staff/game/pk') return { ok: false };
  c.asked.push(body); c.pk.push(body.profileId); return { ok: true, was: false, at: w.now() };
} });
DATA.groups.forEach(g => g.bases.forEach(b => w.record(b, 'NPC_')));
w.record(TALOS, 'ACTI'); w.record('6597b:Skyrim.esm', 'DOOR'); w.record(SWORD, 'WEAP'); w.record('7bba7e:Thornswood-Content.esp', 'CONT');
const man = (n, pid, name, more) => w.person(0xff010700 + n, Object.assign({ profileId: pid, name: name, cell: SKY, pos: [60000 + n * 1000, 60000, 0] }, more));
const ADMIN = man(0, 101, 'Admin'), KESH = man(1, 1000, 'Kesh'), ALDIS = man(2, 1001, 'Aldis'), INGA = man(3, 1002, 'Inga'), LONE = man(4, 1003, 'Oda');
const ALL = [ADMIN, KESH, ALDIS, INGA, LONE], PARTY = [KESH, ALDIS, INGA];
// Skyrim's own chests that the event locks as a run starts (lockThings, world-events.ts).
[DATA.loot.endChest].concat(Object.keys(DATA.loot.more || {})).filter(c => (DATA.loot.more || {})[c] ? DATA.loot.more[c].lock : DATA.loot.lock)
  .forEach(c => w.ref(w.idOf(c), { desc: c, base: '10e4b8:Skyrim.esm', type: 'CONT', cell: DATA.forGood.rise.room.cell || SKY, pos: [0, 0, 0] }));
const door = w.ref(w.idOf(DOOR), { desc: DOOR, base: '6597b:Skyrim.esm', type: 'DOOR', cell: SKY, pos: DOOR_AT });
w.row(door).teleport = { cell: '13a79:Skyrim.esm', pos: [0, 0, 0] };
const exit = w.ref(w.idOf(EXIT), { desc: EXIT, base: '6597b:Skyrim.esm', type: 'DOOR', cell: HALL, pos: [0, 300, -216] });
const altar = w.ref(0xff200133, { base: TALOS, cell: HALL, pos: [-97, -200, -216] });
const box = () => w.box(), F = () => box().__thornswoodEventForGood, R = () => box().__thornswoodRisen, E = () => box().__thornswoodWorldEvents, H = () => box().__thornswoodHurt;
const list = () => { w.writePrivate('allowed.json', { at: new Date(w.now()).toISOString(), bans: [], pk: c.pk.slice() }); w.run(20000); };
const setUp = () => { box().__thornswoodFactionsOf = pid => pid === 1002 ? ['Vigilants of Stendarr'] : []; const S = box().__thornswoodSocial; S.joinParty(1002, 1000); S.joinParty(1002, 1001); };
const flip = on => { w.say(ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([E().view().revision, DATA.id, on]))); w.run(5000); };
const panel = who => { const v = w.prop(who, 'thornswoodDungeonView'); return !!(v && v.open && v.ask); };
const at = who => w.row(who).worldOrCellDesc, answer = (who, word) => { w.say(who, '/foreverdeath ' + word); w.run(1500); };
const limb = who => w.prop(who, 'thornswoodHurt').limbs.leg;
const far = who => { w.moveTo(who, SKY, [60000 + (who & 15) * 1000, 60000, 0]); w.run(1500); };
const hp = who => w.row(who).percentages.health, full = who => { w.row(who).percentages = { health: 1, magicka: 1, stamina: 1 }; };
/* To the end of their minute, and to where they wake or rise. */
const dies = who => { w.die(who, 0, null); w.run(2000); if (w.row(who).isDead) w.respawn(who); w.run(2000); };
const told = (who, re) => w.heard(who).filter(l => re.test(l)).length;
const member = key => parseInt(w.readPrivate('world-events.json').slots[DATA.id + '/' + key], 16) >>> 0;

yes('A0 the whole gamemode loads', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
ALL.forEach(w.arrive); list(); setUp(); flip(true);

// ------------------------------------------------------ A. who is asked --
w.moveTo(LONE, SKY, TOWN); w.run(3000);
yes('A1 somebody alone in town is not asked', !panel(LONE));
w.moveTo(LONE, SKY, DOOR_AT);
yes('A2 and no door there opens for them, with why', !w.activate(door, LONE).allowed && !panel(LONE) && told(LONE, /Only a party of 3 or more/) === 1);
w.moveTo(LONE, SKY, TOWN); dies(LONE);
yes('A3 a death there is an ordinary one', at(LONE) !== HALL && !R().risen(LONE) && F().fallen(DATA.id).length === 0);
far(LONE);
PARTY.forEach(p => w.moveTo(p, SKY, TOWN)); w.run(2000);
yes('A4 a party with a Vigilant is asked as it comes to town', PARTY.every(panel));
answer(KESH, 'no');
yes('A5 No takes them out of it', !panel(KESH) && w.row(KESH).pos[0] === 61000);
w.moveTo(KESH, SKY, TOWN); w.run(2000);
PARTY.forEach(p => answer(p, 'yes'));
yes('A6 Yes keeps them there', PARTY.every(p => at(p) === SKY && !panel(p)) && F().accepted(DATA.id).length === 3);
w.moveTo(KESH, SKY, DOOR_AT);
yes('A7 and the doors open', w.activate(door, KESH).allowed === true);

// -------------------------------------------------------- B. they rise --
w.moveTo(KESH, SKY, TOWN); w.run(1500);
yes('B1 what the wound panel says a death would be', F().fate(KESH) === 'rises' && F().fate(LONE) === '');
dies(KESH);
yes('B2 they rise in the Hall, on its spot', at(KESH) === HALL && JSON.stringify(w.row(KESH).pos) === JSON.stringify(RISE.stand.pos));
yes('B3 fallen on the book, and not dead for good', F().fallen(DATA.id).join() === '1000' && c.asked.length === 0 && F().fate(KESH) === 'ends');
yes('B4 the engine has them as one of the dead, and nobody else', w.row(KESH).risen === true && !w.row(ALDIS).risen);
yes('B5 they are told', RISE.words.every(l => w.heard(KESH).some(h => h.indexOf(l) >= 0)));
yes('B6 no sprint, and slow', limb(KESH) === 1 && H().forNeeds(KESH).add.speedMult <= -45);
w.moveTo(KESH, HALL, [0, 280, -216]);
yes('B7 the way out stays shut to them', !w.activate(exit, KESH).allowed && told(KESH, /cannot leave the one who raised you/) === 1);
w.moveTo(ALDIS, HALL, [0, 280, -216]);
yes('B8 and not to the living', w.activate(exit, ALDIS).allowed === true);
yes('B9 they are bound to the room, as the Soul Cairn binds', box().__thornswoodBoundTo(1000).inIt(HALL) && !box().__thornswoodBoundTo(1000).inIt(SKY) && !box().__thornswoodBoundTo(1001));
yes('B10 no minute on the ground for them', H().goDown(KESH, 0) === 0);

// --------------------------------------------------------- C. the holy --
full(KESH);
yes('C1 a healing spell burns them', R().burnt(KESH) && (w.run(100), Math.abs(hp(KESH) - 0.7) < 1e-9) && !R().burnt(ALDIS));
yes('C2 a shrine is nothing to the living', !w.row(ALDIS).isDead && R().ashes(ALDIS, 'The shrine') === '');
dies(ALDIS);
yes('C3 whoever dies in the Hall rises where they fell', at(ALDIS) === HALL && w.row(ALDIS).pos[1] === 280 && R().risen(ALDIS));
w.moveTo(ALDIS, HALL, [-97, -200, -216]);
w.activate(altar, ALDIS); w.run(500); w.say(ALDIS, '/shrine-blessing ' + w.row(ALDIS).thornswoodShrinePrayer.id); w.run(500);
yes('C4 a shrine turns them to ashes', hp(ALDIS) === 0 && told(ALDIS, /turns you to ashes/) === 1);
dies(ALDIS);
yes('C5 and a second death is for good', c.asked.length === 1 && c.asked[0].profileId === 1001 && at(ALDIS) === CAIRN && !w.row(ALDIS).risen && !R().risen(ALDIS));
yes('C6 who ended is on the run\'s row', F().endedIn(DATA.id).length === 1 && F().endedIn(DATA.id)[0].pid === 1001 && F().endedIn(DATA.id)[0].who === 'Aldis' && F().endedIn(DATA.id)[0].droppedAt === 0);
full(KESH);
R().equipped(KESH, { inv: { entries: [{ baseId: w.idOf('12eb7:Skyrim.esm'), count: 1, worn: true }, { baseId: w.idOf(SWORD), count: 1 }] } }); w.run(100);
yes('C7 Dawnbreaker in the pack does nothing', hp(KESH) === 1);

// -------------------------------------------------------- D. a restart --
w.row(KESH).risen = false;
yes('D1 the server restarts', w.restart().loaded);
ALL.forEach(w.arrive); list(); setUp();
yes('D2 they are where they were, marked again', at(KESH) === HALL && w.row(KESH).risen === true && R().risen(KESH));

// ------------------------------------------------ E. the leader is down --
w.die(member('hall-tansing#0'), INGA, null); w.run(1000);
w.moveTo(KESH, HALL, [0, 280, -216]);
yes('E1 with Tansing down nothing binds them', !box().__thornswoodBoundTo(1000) && w.activate(exit, KESH).allowed === true && R().risen(KESH));
w.moveTo(INGA, SKY, TOWN); w.run(1500); dies(INGA);
yes('E2 and whoever falls now rises where they fell', at(INGA) === SKY && JSON.stringify(w.row(INGA).pos) === JSON.stringify(TOWN) && R().risen(INGA));

// ------------------------------------------------------ F. switched off --
flip(false);
yes('F1 off with nothing settled, they are alive again', !w.row(KESH).risen && !w.row(INGA).risen && !R().risen(KESH) && c.asked.length === 1 && limb(KESH) !== 1);

// -------------------------------------------------------- G. the ending --
flip(true);
[KESH, INGA, LONE].forEach(far);
box().__thornswoodSocial.joinParty(1002, 1003);
[KESH, INGA, LONE].forEach(p => w.moveTo(p, SKY, TOWN)); w.run(2000);
yes('G1 a new run asks everybody again', [KESH, INGA, LONE].every(panel));
[KESH, INGA, LONE].forEach(p => answer(p, 'yes'));
dies(KESH); dies(LONE);
yes('G2 two rise beside him', [KESH, LONE].every(p => at(p) === HALL && w.row(p).risen));
F().settle(DATA.id, F().fallen(DATA.id), []); w.run(3000);
yes('G3 settled, both are dead for good and Inga is not', c.asked.map(b => b.profileId).join() === '1001,1000,1003' && [KESH, LONE].every(p => at(p) === CAIRN && !w.row(p).risen) && at(INGA) === SKY);

// ----------------------------------------------------- H. Start Over --
const row = () => E().view().rows.find(r => r.id === DATA.id), all = row().standing;
const again = give => { w.say(ADMIN, '/staffworld worldevents again ' + encodeURIComponent(JSON.stringify([E().view().revision, DATA.id, give]))); w.run(5000); };
yes('H1 the Events tab counts this try\'s dead', row().died.count === 2);
w.die(member('hall-tansing#0'), INGA, null); w.run(1000);
yes('H2 Tansing is down', w.row(member('hall-tansing#0')).isDead === true);
const was = E().runOf(DATA.id);
again(false);
yes('H4 Start Over: a new run, all of them stand, and nobody has died in it', E().runOf(DATA.id) !== was && row().on && row().standing === all && row().fallen === 0 && row().died.count === 0 && !w.row(member('hall-tansing#0')).isDead);
yes('H5 and the dead stay dead', [KESH, LONE].every(p => at(p) === CAIRN) && c.asked.length === 3);
yes('H6 no yes is left of the last try', !F().saidYes(DATA.id, 1002));
const NEW = [w.person(0xff010710, { profileId: 1010, name: 'Torvald', cell: SKY, pos: [70000, 60000, 0] }), w.person(0xff010711, { profileId: 1011, name: 'Corvus', cell: SKY, pos: [71000, 60000, 0] })];
NEW.forEach(w.arrive); w.run(2000);
far(INGA); box().__thornswoodSocial.joinParty(1002, 1010); box().__thornswoodSocial.joinParty(1002, 1011);
const TRY = [INGA].concat(NEW);
TRY.forEach(p => w.moveTo(p, SKY, TOWN)); w.run(2000); TRY.forEach(p => answer(p, 'yes'));
dies(NEW[0]); dies(NEW[1]); dies(NEW[1]);
yes('H7 one has risen and one is dead for good', R().risen(NEW[0]) && c.asked.length === 4 && at(NEW[1]) === CAIRN && row().died.count === 2);
c.full = true;
again(true);
yes('H7b the site says no: the place is back, and staff read why', row().died.count === 0 && at(NEW[1]) === CAIRN && c.given.length === 0 && JSON.stringify(w.prop(ADMIN, 'thornswoodStaffWorld')).indexOf('every slot is taken') > 0);
c.full = false;
yes('H8 whoever had risen is alive again', !R().risen(NEW[0]) && !w.row(NEW[0]).risen && c.asked.length === 4);
TRY.slice(0, 2).forEach(p => w.moveTo(p, SKY, TOWN)); w.run(2000);
box().__thornswoodSocial.leaveParty(1011); box().__thornswoodSocial.joinParty(1002, 101); w.run(3000);
answer(NEW[0], 'yes'); dies(NEW[0]); dies(NEW[0]); w.run(2000);
yes('H9 another try, another dead', c.asked.length === 5 && at(NEW[0]) === CAIRN && row().died.count === 1);
again(true); w.run(5000);
yes('H9b given back: the site is asked once, by the admin, and they wake in a temple', c.given.length === 1 && c.given[0].characterProfileId === 1010 && c.given[0].byProfileId === 101 && c.asked.length === 5 && at(NEW[0]) !== CAIRN);
w.say(INGA, '/staffworld worldevents again ' + encodeURIComponent(JSON.stringify([E().view().revision, DATA.id, false]))); w.run(1000);
const last = E().runOf(DATA.id); w.run(1000);
yes('H10 only an admin can', E().runOf(DATA.id) === last && row().since < w.now() - 1500);
t.done(w);
