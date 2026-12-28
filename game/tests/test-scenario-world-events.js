'use strict';
/*
  Scenario: systems/world-events.md
  #9721, Patrick 21 Dec 2026: the undead uprising and the held cities ship
  with everything in, every one off, and an admin switches each on and off
  from the Staff World panel. This runs the whole gamemode over the stand-in
  server and switches them through the real queued command path: who may,
  what stands up while one is on, the claim lock and the shut cellar door
  while a city is held, a member killed staying gone, the switch kept over a
  restart, and everything taken down and claimable again when it is off.
  And the houses of a held city are locked (#10494, Patrick 28 Dec 2026).
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({ name: '9721-world-events', settings: {
  thornswoodAdmins: [101], thornswoodDevs: [102]
} });
const ADMIN = w.person(0xff009721, { profileId: 101, name: 'Admin', cell: '3c:Skyrim.esm', pos: [1000, 0, 0] });
const STAFF = w.person(0xff009722, { profileId: 102, name: 'Staff', cell: '3c:Skyrim.esm', pos: [1100, 0, 0] });
// Load doors as the plugins place them, each with its far half (#10494).
const TAMRIEL = '3c:Skyrim.esm', FALKREATH = 'held-falkreath';
const HALL = ['17766:Skyrim.esm', '14227:Skyrim.esm'];       // the Hall of the Dead, no lock on it
const LOD = ['1776e:Skyrim.esm', '141d5:Skyrim.esm'];        // Lod's House, locked by the game
const INN = ['17762:Skyrim.esm', '3a196:Skyrim.esm'];        // Dead Man's Drink, where the event stands somebody
const FLAGON = ['105ce4:Skyrim.esm', '105ce6:Skyrim.esm'];   // out of the Ratway, a dungeon under Riften
w.record('2e:Skyrim.esm', 'DOOR');
function doors(pair, from, into) {
  [[pair[0], pair[1], from, into], [pair[1], pair[0], into, from]].forEach(function (d) {
    w.ref(w.idOf(d[0]), { base: '2e:Skyrim.esm', cell: d[2], pos: [0, 0, 0], teleport: { door: w.idOf(d[1]), cell: d[3], pos: [0, 0, 0] } });
    w.record(d[0], 'REFR', { fields: [{ type: 'XTEL', data: { bytes: Array(32).fill(0), refs: { 0: d[1] } } }] });
  });
}
doors(HALL, TAMRIEL, '13a71:Skyrim.esm');
const BARRACKS = ['ef443:Skyrim.esm', 'ef3a2:Skyrim.esm'];
doors(BARRACKS, TAMRIEL, 'ef325:Skyrim.esm');
doors(LOD, TAMRIEL, '13a73:Skyrim.esm');
doors(INN, TAMRIEL, '3a184:Skyrim.esm');
doors(FLAGON, '3b698:Skyrim.esm', '16bcf:Skyrim.esm');
LOD.forEach(d => Object.assign(w.row(w.idOf(d)), { isLocked: true, lockLevel: 25 }));
const locked = d => w.prop(w.idOf(d), 'isLocked') === true;
const level = d => Number(w.row(w.idOf(d)).lockLevel) || 0;
const opens = (d, who) => w.activate(w.idOf(d), who).opened;
const asBefore = () => !locked(HALL[0]) && level(HALL[0]) === 0 && !w.prop(w.idOf(HALL[1]), 'lockLatch') &&
  locked(LOD[0]) && level(LOD[0]) === 25 && !w.prop(w.idOf(LOD[1]), 'lockLatch');
yes('the whole gamemode loads', w.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
[ADMIN, STAFF].forEach(w.arrive);
w.run(30000);

const events = () => w.box().__thornswoodWorldEvents;
const rows = () => events().view().rows;
const row = id => rows().find(r => r.id === id);
const rev = () => events().view().revision;
// The panel answers on its own view (thornswoodStaffWorld), not in chat.
// What a page sends in one go is JSON, escaped so the chat line keeps it whole (staff-world.ts sent()).
function wire(v) { return encodeURIComponent(JSON.stringify(v)); }
function ask(actor, command) {
  const before = (w.prop(actor, 'thornswoodStaffWorld') || {}).at || 0;
  w.say(actor, command);
  w.run(2000);
  const view = w.prop(actor, 'thornswoodStaffWorld') || {};
  return view.at > before ? String(view.said || '') : '';
}
const MARKARTH = 'held-markarth', A_BUILDING = '15237:Skyrim.esm';
// A death in the Reach (#10494): any room the load order puts in that hold.
const DATA = require('../gamemode-tables/DATA.json');
const REACH_ROOM = Object.keys(DATA.cellToHold).find(c => DATA.cellToHold[c] === 'ReachHoldLocation');
const spot = (desc, pos) => desc + ' ' + JSON.stringify(pos);
const markarthWakes = Object.values(DATA.destinations.markarth).map(p => spot(p.desc, p.pos));
function wakesInMarkarth() {
  w.moveTo(STAFF, REACH_ROOM, [0, 0, 0]); w.run(500);
  w.die(STAFF, 0, null); w.run(500);
  const at = w.prop(STAFF, 'spawnPoint');
  w.run(26000); w.respawn(STAFF); w.run(500);
  return at ? markarthWakes.includes(spot(at.cellOrWorldDesc, at.pos)) : null;
}

yes('the events block is there and its table read', !!events() && !events().view().error);
yes('every event ships off', rows().length === 13 && rows().every(r => !r.on && r.standing === 0));
yes('with nothing on, nothing is locked and no cellar door is shut',
  events().claimRefusal(A_BUILDING) === null && events().heldBy('markarth') === null);

yes('staff without the admin role cannot switch an event',
  /Only an authorized admin/.test(ask(STAFF, '/staffworld worldevents switch ' + wire([rev(), MARKARTH, true]))) && !events().isOn(MARKARTH));
yes('a switch on an old revision is refused',
  /could not be switched/.test(ask(ADMIN, '/staffworld worldevents switch ' + wire([rev() + 5, MARKARTH, true]))) && !events().isOn(MARKARTH));

yes('an admin switches Markarth on', /The event is on/.test(ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), MARKARTH, true]))));
w.run(5000);
const on = row(MARKARTH);
yes('its occupiers stand (' + on.standing + ' of ' + on.slots + ')', on.on && on.standing === on.slots && on.slots > 0);
yes('its buildings cannot be claimed while it is held', /nobody can claim this until it is over/.test(events().claimRefusal(A_BUILDING) || ''));
yes('its creation cellar door is shut while it is held', !!events().heldBy('markarth'));
yes('a death in the Reach wakes somewhere else while Markarth is held', wakesInMarkarth() === false);
yes('the other events stay off', rows().filter(r => r.id !== MARKARTH).every(r => !r.on && r.standing === 0));

const state = w.readPrivate('world-events.json');
const firstKey = Object.keys(state.slots).find(k => k.indexOf(MARKARTH + '/') === 0);
const member = parseInt(state.slots[firstKey], 16) >>> 0;
const loot = () => w.box().__thornswoodDungeonLoot;
// The engine asks onRespawn when the actor's time down is up (w.die runs it).
w.die(member, 0);
w.moveTo(ADMIN, w.row(member).worldOrCellDesc, w.row(member).pos);
yes('its body has something on it', loot().onBody(ADMIN, member) === '' && /^You take /.test(loot().take(ADMIN, 'all', '').line));
yes('once', loot().onBody(ADMIN, member) === null);
w.run(5000);
yes('a member killed is not stood up again while the event is on', row(MARKARTH).fallen === 1 && row(MARKARTH).standing === on.slots - 1);

yes('the server restarts', w.restart().loaded);
[ADMIN, STAFF].forEach(w.arrive);
w.run(30000);
yes('the switch and the fallen member are kept over a restart',
  events().isOn(MARKARTH) && row(MARKARTH).fallen === 1 && row(MARKARTH).standing === on.slots - 1);

// What the record of rewards holds of a member's body is read back at every start.
yes('and the dungeons still pay after it', w.logged(/rewards unavailable/).length === 0);
const second = parseInt(state.slots[Object.keys(state.slots).filter(k => k.indexOf(MARKARTH + '/') === 0)[1]], 16) >>> 0;
w.die(second, ADMIN, null);
w.moveTo(ADMIN, w.row(second).worldOrCellDesc, w.row(second).pos);
yes('Gonar\'s Greed empties a member\'s body for whoever killed it', /^Greed draws/.test(loot().greed(ADMIN)) && loot().onBody(ADMIN, second) === null);

yes('an admin switches Markarth off', /The event is off/.test(ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), MARKARTH, false]))));
w.run(5000);
yes('every occupier is taken down', row(MARKARTH).standing === 0 && row(MARKARTH).fallen === 0);
yes('its buildings can be claimed again and the door opens',
  events().claimRefusal(A_BUILDING) === null && events().heldBy('markarth') === null);
yes('and a death in the Reach wakes in Markarth again', wakesInMarkarth() === true);

// ------------------------------------------- the houses of a held city --
const flip = on => ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), FALKREATH, on]));
yes('before Falkreath is held its houses are as the game has them', asBefore() && opens(HALL[0], STAFF));
flip(true); w.run(5000);
yes('held, a house is locked with a lock no pick opens', locked(HALL[0]) && level(HALL[0]) === 255 && !opens(HALL[0], STAFF));
yes('and so is one the game had locked, whose own lock could be picked', locked(LOD[0]) && level(LOD[0]) === 255);
yes('somebody inside walks out, and it stays locked behind them', opens(HALL[1], STAFF) && opens(LOD[1], STAFF) && locked(HALL[0]) && locked(LOD[0]));
yes('the inn the event stands somebody in stays open', !locked(INN[0]) && opens(INN[0], STAFF));
yes('what each door was is kept on disk', w.readPrivate('world-events.json').events[FALKREATH].shut.length === 3);
yes('the server restarts with the houses shut', w.restart().loaded);
[ADMIN, STAFF].forEach(w.arrive); w.run(30000);
yes('and they stay shut, what they were still kept',
  level(HALL[0]) === 255 && locked(HALL[0]) && w.readPrivate('world-events.json').events[FALKREATH].shut.find(r => r.door === LOD[0]).level === 25);
flip(false); w.run(5000);
yes('freed, every door is as it was before', asBefore() && opens(HALL[0], STAFF) && !('shut' in w.readPrivate('world-events.json').events[FALKREATH]));

// An event that was on before its houses were locked: the start shuts them.
flip(true); w.run(5000);
const older = w.readPrivate('world-events.json');
delete older.events[FALKREATH].shut;
HALL.concat(BARRACKS).forEach(d => Object.assign(w.row(w.idOf(d)), { isLocked: false, lockLevel: 0, lockLatch: false }));
LOD.forEach(d => Object.assign(w.row(w.idOf(d)), { lockLevel: 25, lockLatch: false }));
w.writePrivate('world-events.json', older);
yes('the server starts with an event that was on before this', w.restart().loaded);
[ADMIN, STAFF].forEach(w.arrive); w.run(30000);
yes('its houses are locked at that start', locked(HALL[0]) && level(HALL[0]) === 255 && opens(HALL[1], STAFF));
flip(false); w.run(5000);
yes('and are as they were once it is off', asBefore());

// A story takes the town over from the plain hold, and leaves open what it uses.
flip(true); w.run(5000);
ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), 'falkreath-cleansing', true])); w.run(5000);
yes('the story takes Falkreath over from the plain hold in one press', events().isOn('falkreath-cleansing') && !events().isOn(FALKREATH) && row(FALKREATH).standing === 0);
yes('the temple and the houses it uses are open again', asBefore());
yes('and the barracks, where one of its ways in is', !locked(BARRACKS[0]));
yes('and the plain hold cannot take it back', !!ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), FALKREATH, true])) && !events().isOn(FALKREATH));
ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), 'falkreath-cleansing', false])); w.run(5000);
yes('over, the town is as it was', asBefore() && !locked(BARRACKS[0]));
flip(true); w.run(5000);
yes('the plain hold locks the barracks too', locked(BARRACKS[0]));
flip(false); w.run(5000);
const rooms = w.box().__thornswoodOwnRooms;
yes('the Lich-King keeps the temple and the inn open, where the hidden ways come out',
  ['13a71:Skyrim.esm', '3a184:Skyrim.esm'].every(c => rooms.hallsOf('falkreath-lich-king').includes(c)));

ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), 'held-riften', true])); w.run(5000);
yes('a door out of a dungeon under a held city is left alone', !locked(FLAGON[0]) && opens(FLAGON[0], STAFF));
ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), 'held-riften', false])); w.run(5000);

yes('an admin switches every event on at once', /Every event is on/.test(ask(ADMIN, '/staffworld worldevents all ' + wire([rev(), true]))));
w.run(5000);
yes('every event is on, its groups standing, but the ones that only go on by their own switch',
  rows().every(r => r.apart ? !r.on && r.standing === 0 : r.on && r.standing === r.slots) && rows().filter(r => r.apart).length === 4);
yes('and the houses are locked', locked(HALL[0]) && level(LOD[0]) === 255);
yes('an admin switches every event off at once', /Every event is off/.test(ask(ADMIN, '/staffworld worldevents all ' + wire([rev(), false]))));
w.run(5000);
yes('every event is off and nothing it stood up is left', rows().every(r => !r.on && r.standing === 0));
yes('and the houses are as they were', asBefore());
t.done(w);
