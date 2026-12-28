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
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const w = standIn.world({ name: '9721-world-events', settings: {
  thornswoodAdmins: [101], thornswoodDevs: [102]
} });
const ADMIN = w.person(0xff009721, { profileId: 101, name: 'Admin', cell: '3c:Skyrim.esm', pos: [1000, 0, 0] });
const STAFF = w.person(0xff009722, { profileId: 102, name: 'Staff', cell: '3c:Skyrim.esm', pos: [1100, 0, 0] });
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
yes('every event ships off', rows().length === 9 && rows().every(r => !r.on && r.standing === 0));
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
// The engine asks onRespawn when the actor's time down is up (w.die runs it).
w.die(member, 0);
w.moveTo(ADMIN, w.row(member).worldOrCellDesc, w.row(member).pos);
const searched = w.loot(member, ADMIN);
yes('its body opens in a window with something in it', searched.took.length > 0 && searched.took.every(e => e.moved));
yes('and what was taken is not in it again', w.loot(member, ADMIN).took.length === 0);
w.run(5000);
yes('a member killed is not stood up again while the event is on', row(MARKARTH).fallen === 1 && row(MARKARTH).standing === on.slots - 1);
yes('and its window goes with its body', !!searched.opened && !w.row(searched.opened));

yes('the server restarts', w.restart().loaded);
[ADMIN, STAFF].forEach(w.arrive);
w.run(30000);
yes('the switch and the fallen member are kept over a restart',
  events().isOn(MARKARTH) && row(MARKARTH).fallen === 1 && row(MARKARTH).standing === on.slots - 1);

// What the record of rewards holds of a member's body is read back at every start.
yes('and the dungeons still pay after it', w.logged(/rewards unavailable/).length === 0);
const second = parseInt(state.slots[Object.keys(state.slots).filter(k => k.indexOf(MARKARTH + '/') === 0)[1]], 16) >>> 0;
const press = () => {
  w.moveTo(ADMIN, w.row(second).worldOrCellDesc, w.row(second).pos);
  w.activate(second, ADMIN);
  const held = w.opened(ADMIN), sees = held ? w.sees(held, ADMIN) : [];
  if (held) { w.activate(held, ADMIN); }
  return { held, sees: JSON.stringify(sees), any: sees.length > 0 };
};
w.die(second, 0, null);
const before = press();
// The window was not in the world's last save when the server stopped.
w.mp().callPapyrusFunction('method', 'ObjectReference', 'Delete', { type: 'form', desc: w.descOf(before.held) }, []);
yes('the server restarts without the window of a body', w.restart().loaded && !w.row(before.held));
[ADMIN, STAFF].forEach(w.arrive);
w.run(5000);
const after = press();
yes('the body has a window again, with the same in it', before.any && !!after.held && after.sees === before.sees);

const third = parseInt(state.slots[Object.keys(state.slots).filter(k => k.indexOf(MARKARTH + '/') === 0)[2]], 16) >>> 0;
w.die(third, ADMIN, null);
w.moveTo(ADMIN, w.row(third).worldOrCellDesc, w.row(third).pos);
yes('Gonar\'s Greed empties a member\'s body for whoever killed it', /^Greed draws/.test(w.box().__thornswoodDungeonLoot.greed(ADMIN)) && w.loot(third, ADMIN).took.length === 0);

yes('an admin switches Markarth off', /The event is off/.test(ask(ADMIN, '/staffworld worldevents switch ' + wire([rev(), MARKARTH, false]))));
w.run(5000);
yes('every occupier is taken down', row(MARKARTH).standing === 0 && row(MARKARTH).fallen === 0);
yes('its buildings can be claimed again and the door opens',
  events().claimRefusal(A_BUILDING) === null && events().heldBy('markarth') === null);
yes('and a death in the Reach wakes in Markarth again', wakesInMarkarth() === true);

yes('an admin switches every event on at once', /Every event is on/.test(ask(ADMIN, '/staffworld worldevents all ' + wire([rev(), true]))));
w.run(5000);
yes('every event is on, its groups standing', rows().every(r => r.on && r.standing === r.slots));
yes('an admin switches every event off at once', /Every event is off/.test(ask(ADMIN, '/staffworld worldevents all ' + wire([rev(), false]))));
w.run(5000);
yes('every event is off and nothing it stood up is left', rows().every(r => !r.on && r.standing === 0));
t.done(w);
