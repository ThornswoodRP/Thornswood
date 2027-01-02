'use strict';

// #11026 and #11027. Exercise the register's deletion hook after real board,
// courier and drop box moves. Read both the saved register and what people see.
const standIn = require('../../tests/stand-in-server');
const t = standIn.checks(), yes = t.yes;
const hold = 'windhelm', city = '1691d:Skyrim.esm', spot = [134265.1, 35842.3, -12397.5];
const w = standIn.world({
  name: '11026-delivery', settings: { thornswoodServer: 'main' },
  files: { 'private/allowed.json': {
    profiles: [1000, 1001, 1002, 3000], accounts: { 1000: 'a', 1001: 'b', 1002: 'c', 3000: 'd' },
    offices: { 3000: { steward: [hold] } }
  } }
});
w.record('593b:Thornswood-Content.esp', 'ACTI');
w.record('154d0:Thornswood-Content.esp', 'CONT');
w.record('65c97:Skyrim.esm', 'ALCH', { editorId: 'FoodBread01A', name: 'Bread' });
w.ref(w.idOf('23592:Skyrim.esm'), { base: '1a2b3:Skyrim.esm', cell: city, pos: [spot[0] + 876, spot[1], spot[2]] });
const bread = w.idOf('65c97:Skyrim.esm');
function person(profileId, name) {
  return w.person(0xff000000 + profileId, {
    profileId, name, town: hold, cell: city, pos: spot.slice(),
    inventory: { entries: [{ baseId: 15, count: 500 }, { baseId: bread, count: 6 }] }
  });
}
const sender = person(1000, 'Alice'), courier = person(1001, 'Corvin');
const reader = person(1002, 'Freya'), steward = person(3000, 'Hroki');
yes('the gamemode loads', w.boot());
if (!w.loaded()) { t.done(w); }
[sender, courier, reader, steward].forEach(w.arrive);
w.run(30000);
const property = () => w.box().__thornswoodProperty;
const register = () => w.readPrivate('property.json');
const box = () => register().dropbox[hold];
const view = () => property().boxView(steward, 3000, hold, '', true);
const letters = () => property().lettersView(1002, reader).list;
const release = id => property().release({ profile: pid => pid === id });
function say(actor, line) { w.say(actor, line); w.run(2200); }
let serial = 0;
function post(kind, fields) {
  const mp = w.mp(), id = (++serial).toString(16).padStart(32, '0');
  const author = [1000, mp.getDescFromId(sender), mp.getActorRuntimeIdentity(sender)];
  say(sender, '/board-submit-v1 ' + JSON.stringify([kind, id, hold, author].concat(fields)));
  return register().notices[hold].length;
}
say(steward, '/office hold steward ' + hold);
w.box().__thornswoodSocial.befriend(sender, reader);
w.run(8000);

const carried = post('letter', ['1002', 'I left at noon.']);
say(courier, '/take ' + carried);
say(courier, '/deliver ' + reader.toString(16));
const collected = post('letter', ['1002', 'Meet me at the inn.']);
say(reader, '/dropbox letter ' + collected);
const brought = letters().find(l => l.by === 'a stranger');
yes('the courier is a stranger and the second letter was collected in person',
  letters().length === 2 && brought && letters().some(l => l.by === ''));
w.box().__thornswoodSocial.befriend(courier, reader);
w.run(2200);
yes('becoming friends reveals the courier before deletion', letters().some(l => l.by === 'Corvin'));
yes('the courier leaves the register', release(1001).saved);
function checkLetters(when) {
  const list = letters();
  yes('only the hand delivery credits somebody ' + when, list.length === 2 && brought &&
    list.every(l => l.from === 'Alice' && l.by === (l.id === brought.id ? 'somebody' : '')));
}
checkLetters('after deleting the courier');

const mark = property().boardPanel(sender, 1000).pack.find(p => /Bread/.test(p.what)).mark;
const parcel = post('parcel', ['1002', 'For the road.', '15', String(mark), '2']);
say(sender, '/unpin ' + parcel);
const returned = register().notices[hold][parcel - 1].parcel.boxed;
yes('the sender takes a parcel down into the box', returned > 0 && box().items.some(it =>
  it.n === returned && it.forPid === 1000 && it.forName === 'Alice' && it.count === 2));
say(sender, '/dropbox take ' + returned + ' 1');
const ship = pid => property().boxShipped(hold, { baseId: bread, count: 1 }, 'Alice', 'A trade ship', pid);
const waiting = ship(1000), taken = ship(1000), namesake = ship(1002), unbound = ship(0);
// Older records have no recipient id. Cover the return (linked by its
// notice), a waiting stack and an item collected after the upgrade.
const old = property().dropbox()[hold];
for (const row of old.log) { delete row.forPid; }
delete old.items.find(it => it.n === returned).forPid;
const otherHold = property().boxShipped('riften', { baseId: bread, count: 1 }, 'Alice', 'A trade ship');
yes('the same item number exists in another hold', otherHold === returned);
for (const row of property().dropbox().riften.log) { delete row.forPid; }
say(steward, '/dropbox take ' + taken);
yes('the steward has emptied one row and left the partial return', !box().items.some(it => it.n === taken) &&
  box().items.some(it => it.n === returned && it.count === 1) && view().records.length >= 7);
const slot = property().boxView(reader, 1002, hold).pack.find(p => /Bread/.test(p.what));
w.holdSaves(true);
say(reader, '/dropbox leave ' + slot.mark + ' 1 Alice');
yes('another delivery is waiting on the pack save', register().debits.some(d => d.kind === 'box-left' && d.data.toPid === 1000));
yes('the sender leaves the register', release(1000).saved);
w.holdSaves(false);
w.run(6000);
function checkBox(when) {
  const d = box(), own = n => n !== namesake && n !== unbound;
  const items = d.items.filter(it => own(it.n)), rows = d.log.filter(l => own(l.n));
  yes('the returned parcel and pending delivery keep their goods without the name ' + when,
    items.length === 3 && items.every(it => !it.forPid && it.forName === 'somebody' && it.count === 1) &&
    items.some(it => it.n === returned && it.by === 0) && items.some(it => it.by === 1002) && items.some(it => it.n === waiting));
  yes('both directions in the record lose the recipient, even after the last item went ' + when,
    rows.length === 6 && rows.every(l => !l.forPid && l.forName === 'somebody' && l.byName !== 'Alice' && l.whoName !== 'Alice'));
  yes('a different recipient and an unbound name stay untouched ' + when,
    d.items.some(it => it.n === namesake && it.forPid === 1002 && it.forName === 'Alice') &&
    d.items.some(it => it.n === unbound && !it.forPid && it.forName === 'Alice') &&
    d.log.filter(l => !own(l.n) && l.forName === 'Alice').length === 2 &&
    register().dropbox.riften.log[0].forName === 'Alice');
  const panel = view();
  yes('the steward sees anonymous stacks and records without private ids ' + when,
    panel.rows.filter(it => it.forName === 'somebody').length === 3 &&
    panel.records.filter(l => l.forName === 'somebody').length === 6 && !JSON.stringify(panel).includes('forPid'));
  yes('a returning profile inherits nothing and the depositor can still reclaim the goods ' + when,
    !property().boxView(sender, 1000, hold).rows.length &&
    property().boxView(reader, 1002, hold).rows.some(it => it.mine && it.forName === 'somebody'));
}
checkBox('after deletion');
yes('the register reloads', w.reload());
checkBox('after reload');
checkLetters('after reload');
const repeated = release(1000);
yes('replaying deletion leaves the box alone', repeated.saved && !repeated.counts.box && !repeated.counts.boxRecord);
t.done(w);
