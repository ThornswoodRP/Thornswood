'use strict';
/*
  Scenario: systems/world-events.md
  #10494, Patrick 27 Dec 2026: when Falkreath falls, everybody who holds
  property, storage or a farm there loses it, nobody can claim there until it
  is over, each of them is told to speak with staff with a list of what was in
  their storage, their free claims come back at once, and staff can give all
  of it back. The whole gamemode over the stand-in server, the event switched
  through the staff panel's own command.

    A  what it takes, what it leaves, what is written down, and the notices
    B  the claims nobody can make while the city is held
    C  staff give the things and the place back, once
    D  a restart after the switch and before the taking: it takes then
    E  a restart after the taking and before the chests were saved: the
       chests are emptied then, and nothing is there twice
    F  a chest filled again after the city is free is left alone
    G  a register that cannot be written takes nothing
    H  a chest that cannot be read is left alone, and its owner is told
    I  an inn's cellar and yard go with the inn, a chest past the yard
       does not, and one given back before a stop is not taken as well

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-fallen-city.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;

const TAMRIEL = '3c:Skyrim.esm', TOWN = [-7 * 4096 + 500, -22 * 4096 + 500, 0], ROAD = [60000, 60000, 0];
const HOUSE = '13a73:Skyrim.esm', SHOP = '3a183:Skyrim.esm', AWAY = '115c21:WindhelmSSE.esp';
const FELL = 'held-falkreath', IRON = 0x5ace4, SWORD = 0x12eb7, GOLD = 0xf;
const CHEST_BASE = '1a6f3:Skyrim.esm', DOOR_BASE = '1a6f4:Skyrim.esm';

function world(name) {
  const w = standIn.world({ name: name, settings: { thornswoodAdmins: [101] } });
  const at = Date.now() - 86400000;
  w.record(CHEST_BASE, 'CONT'); w.record(DOOR_BASE, 'DOOR');
  w.ref(w.idOf('1776e:Skyrim.esm'), { base: DOOR_BASE, cell: HOUSE, pos: [0, 0, 0] });
  w.ref(w.idOf('141d5:Skyrim.esm'), { base: DOOR_BASE, cell: TAMRIEL, pos: TOWN });
  const c = {
    w: w,
    home: w.ref(w.idOf('d0001:Skyrim.esm'), { base: CHEST_BASE, cell: HOUSE, pos: [100, 0, 0], inventory: { entries: [{ baseId: GOLD, count: 250 }, { baseId: SWORD, count: 1, health: 1.2, name: 'Oathkeeper' }] } }),
    far: w.ref(w.idOf('d0002:Skyrim.esm'), { base: CHEST_BASE, cell: HOUSE, pos: [9000, 0, 0], inventory: { entries: [{ baseId: IRON, count: 7 }] } }),
    shop: w.ref(w.idOf('d0003:Skyrim.esm'), { base: CHEST_BASE, cell: SHOP, pos: [0, 0, 0], inventory: { entries: [{ baseId: IRON, count: 12 }] } }),
    between: w.ref(w.idOf('d0007:Skyrim.esm'), { base: CHEST_BASE, cell: HOUSE, pos: [5000, 0, 0] }),
    street: w.ref(w.idOf('d0004:Skyrim.esm'), { base: CHEST_BASE, cell: TAMRIEL, pos: TOWN, inventory: { entries: [] } }),
    away: w.ref(w.idOf('d0005:Skyrim.esm'), { base: CHEST_BASE, cell: TAMRIEL, pos: ROAD, inventory: { entries: [{ baseId: IRON, count: 3 }] } }),
    ADMIN: w.person(0xff000101, { profileId: 101, name: 'Admin', cell: TAMRIEL, pos: ROAD }),
    BRENNA: w.person(0xff000800, { profileId: 1000, name: 'Brenna', cell: TAMRIEL, pos: ROAD }),
    ALDIS: w.person(0xff000801, { profileId: 1001, name: 'Aldis', cell: TAMRIEL, pos: TOWN }),
    CORVIN: w.person(0xff000802, { profileId: 1002, name: 'Corvin', prof: 'farmer', cell: TAMRIEL, pos: TOWN }),
    DAGNY: w.person(0xff000803, { profileId: 1003, name: 'Dagny', cell: TAMRIEL, pos: ROAD })
  };
  const store = { by: 1001, name: 'Aldis', at: at, touched: at, cell: SHOP, label: 'Storage in Grave Concoctions, Falkreath' };
  w.writePrivate('property.json', { claims: {
    [HOUSE]: { by: 1000, name: 'Brenna', at: at, touched: at }, [AWAY]: { by: 1003, name: 'Dagny', at: at, touched: at }
  }, storage: { 'd0003:Skyrim.esm': store, 'd0005:Skyrim.esm': { by: 1003, name: 'Dagny', at: at, touched: at, cell: TAMRIEL, label: 'Storage in the open' } } });
  w.writePrivate('farm-claims.json', { claims: { 1002: { by: 1002, name: 'Corvin', at: at, cell: TAMRIEL, x: TOWN[0], y: TOWN[1] } } });
  // The engine answers for the nine grid squares round the spot; the stand-in for the whole room.
  const near = () => { const mp = w.box().mp, all = mp.getNeighborsByPosition, sq = v => Math.floor(v / 4096); mp.getNeighborsByPosition = (cell, pos) =>
    all(cell, pos).filter(id => { const p = w.row(id).pos; return Math.abs(sq(p[0]) - sq(pos[0])) < 2 && Math.abs(sq(p[1]) - sq(pos[1])) < 2; }); };
  c.boot = () => { const ok = w.loaded() ? w.restart().loaded : w.boot(); if (ok) { near(); [c.ADMIN, c.ALDIS, c.CORVIN].forEach(w.arrive); w.run(30000); } return ok; };
  c.P = () => w.box().__thornswoodProperty;
  c.events = () => w.box().__thornswoodWorldEvents;
  c.flip = on => { w.say(c.ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([c.events().view().revision, FELL, on]))); w.run(5000); };
  c.staff = line => { w.say(c.ADMIN, '/staffpage ' + encodeURIComponent(JSON.stringify(line))); w.run(3000); return w.prop(c.ADMIN, 'thornswoodStaffPeople') || {}; };
  c.lost = () => (w.readPrivate('property.json') || {}).lost || { rows: [] };
  c.notices = a => ((w.prop(a, 'thornswoodCharacter') || {}).notices || []).filter(n => /^lost-/.test(n.id));
  c.items = ref => w.row(ref).inventory.entries.reduce((n, e) => n + e.count, 0);
  return c;
}

// ------------------------------------------------ A. what it takes --
const c = world('10494-fallen-city'), w = c.w;
yes('A0 the whole gamemode loads', c.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
yes('A0 before the fall all of them hold what they hold', !!c.P().holderOf(HOUSE) && c.P().staff.storage().length === 2 && !!w.box().__thornswoodFarming.farmOf(1002));
yes('A1 the Events tab says how many claims the switch ends (3), and every event that holds a city takes', c.events().view().rows.find(r => r.id === FELL).losing === 3 && c.events().view().rows.every(r => r.takes === r.holds.length > 0));
c.flip(true);
yes('A2 the event is on', c.events().isOn(FELL));
yes('A3 the home, the storage and the farm in Falkreath are nobody\'s',
  !c.P().holderOf(HOUSE) && !c.P().storage()['d0003:Skyrim.esm'] && !w.box().__thornswoodFarming.farmOf(1002) && !(w.readPrivate('farm-claims.json').claims || {})[1002]);
yes('A4 what stands elsewhere is untouched', !!c.P().holderOf(AWAY) && !!c.P().storage()['d0005:Skyrim.esm'] && c.items(c.away) === 3);
yes('A5 their chests there are empty, both of the home\'s', [c.home, c.far, c.shop].every(id => c.items(id) === 0));
const rows = c.lost().rows, home = rows.find(r => r.kind === 'property'), shop = rows.find(r => r.kind === 'storage');
yes('A6 three rows are on disk, with every stack as the engine kept it', rows.length === 3 && home.by === 1000 && home.chests.length === 2 &&
  home.chests.some(x => x.entries.some(e => e.name === 'Oathkeeper' && e.health === 1.2)) && shop.chests[0].entries[0].count === 12);
const told = c.notices(c.BRENNA)[0];
yes('A7 Brenna, out of the world, has one notice with every item and staff to speak to (' + (told && told.text) + ')',
  c.notices(c.BRENNA).length === 1 && /Speak with staff/.test(told.text) && /250 Gold/.test(told.text) && /1 Oathkeeper/.test(told.text) && /7 Iron Ingot/.test(told.text));
yes('A7 Aldis, in it, has theirs, Corvin one for the farm, Dagny none',
  /12 Iron Ingot/.test((c.notices(c.ALDIS)[0] || {}).text) && /a farm/.test((c.notices(c.CORVIN)[0] || {}).text) && c.notices(c.DAGNY).length === 0);

// ------------------------------------------- B. nobody claims there --
w.moveTo(c.ALDIS, TAMRIEL, TOWN);
w.say(c.ALDIS, '/storage claim ' + c.street.toString(16)); w.run(1000);
yes('B1 a chest in the held town cannot be claimed', !c.P().storage()['d0004:Skyrim.esm'] && w.heard(c.ALDIS).some(l => /nobody can claim this until it is over/.test(l)));
w.moveTo(c.ALDIS, TAMRIEL, ROAD);
w.row(c.away).pos = [ROAD[0] + 9000, ROAD[1], 0];
const spare = w.ref(w.idOf('d0006:Skyrim.esm'), { base: CHEST_BASE, cell: TAMRIEL, pos: ROAD });
w.say(c.ALDIS, '/storage claim ' + spare.toString(16)); w.run(1000);
yes('B2 and Aldis is free to claim a chest somewhere else at once (' + w.heard(c.ALDIS).slice(-1) + ')', !!c.P().storage()['d0006:Skyrim.esm']);

// ------------------------------------------------ C. giving it back --
const page = c.staff({ do: 'open', page: 'claims', pick: { kind: 'lost', id: String(home.n) } });
yes('C1 staff see the three under Lost, and what was in the one picked', page.data && page.data.rows.length === 3 && page.data.more.chests.length === 2);
c.staff({ do: 'givelost', id: String(shop.n) });
w.run(20000);
yes('C2 Aldis has the ingots in their pack', w.count(c.ALDIS, IRON) === 12);
c.staff({ do: 'givelost', id: String(shop.n) });
w.run(20000);
yes('C2 and a second press gives nothing more', w.count(c.ALDIS, IRON) === 12);
c.staff({ do: 'givelost', id: String(home.n) });
yes('C3 Brenna is not in the world, so hers is owed to them', !(c.lost().rows.find(r => r.n === home.n).chests[0].entries) && w.readPrivate('property.json').owing['1000'].length === 3);
w.arrive(c.BRENNA); w.run(60000);
yes('C3 and in their pack once they are, the sword as it was', w.count(c.BRENNA, IRON) === 7 && w.count(c.BRENNA, GOLD) === 290 &&
  w.row(c.BRENNA).inventory.entries.some(e => e.name === 'Oathkeeper' && e.health === 1.2));
const refused = c.staff({ do: 'returnlost', id: String(home.n) });
yes('C4 the home cannot go back while the city is held', /until it is over/.test((refused.said || {}).text) && !c.P().holderOf(HOUSE));
c.flip(false);
c.staff({ do: 'returnlost', id: String(home.n) });
yes('C5 once it is free the home is Brenna\'s again', (c.P().holderOf(HOUSE) || {}).by === 1000 && !!c.P().holderOf(HOUSE).granted);

// ------------------------- F. a chest filled again is left alone --
w.row(c.home).inventory = { entries: [{ baseId: IRON, count: 5 }] };
yes('F1 a restart leaves what was put in since', c.boot() && c.items(c.home) === 5);
yes('F2 and writes the chests down as done', c.lost().rows.every(r => r.chests.every(x => x.done === true)));
delete w.row(c.home).thornswoodLostMark;
yes('F3 so a chest that loses its mark later keeps its things', c.boot() && c.items(c.home) === 5);
w.arrive(c.BRENNA);
c.flip(true);
yes('F4 a second fall takes the home again, with what was in it', !c.P().holderOf(HOUSE) && c.items(c.home) === 0 && c.lost().rows.some(r => r.n > 3 && r.chests.some(x => x.entries && x.entries[0].count === 5)));
yes('F5 no handler threw in any of it', w.faults.length === 0);
w.done();

// --------------------- D. stopped before the taking was written --
const d = world('10494-stopped-before');
d.boot();
const was = d.w.readPrivate('property.json'), farms = d.w.readPrivate('farm-claims.json');
const chests = [d.home, d.far, d.shop], full = chests.map(id => JSON.stringify(d.w.row(id)));
d.flip(true);
d.w.writePrivate('property.json', was); d.w.writePrivate('farm-claims.json', farms);
chests.forEach((id, i) => { const row = d.w.row(id); Object.keys(row).forEach(k => delete row[k]); Object.assign(row, JSON.parse(full[i])); });
yes('D1 the next start takes, once', d.boot() && d.lost().rows.length === 3 && chests.every(id => d.items(id) === 0) && !d.P().holderOf(HOUSE));
yes('D2 and the start after that takes nothing more', d.boot() && d.lost().rows.length === 3);

// ---------------- E. stopped after it, before the chests were saved --
const e1 = world('10494-stopped-after');
e1.boot();
const held = [e1.home, e1.far, e1.shop], before = held.map(id => JSON.stringify(e1.w.row(id)));
e1.flip(true);
held.forEach((id, i) => { const row = e1.w.row(id); Object.keys(row).forEach(k => delete row[k]); Object.assign(row, JSON.parse(before[i])); });
yes('E1 the chests came back full from the stop', held.every(id => e1.items(id) > 0));
yes('E2 and the start empties them, with the one record of each thing', e1.boot() && held.every(id => e1.items(id) === 0) && e1.lost().rows.length === 3 &&
  e1.lost().rows.reduce((n, r) => n + r.chests.reduce((m, x) => m + x.entries.reduce((k, y) => k + y.count, 0), 0), 0) === 270);
yes('E3 each of them was told once', [e1.BRENNA, e1.ALDIS, e1.CORVIN].every(a => e1.notices(a).length === 1));
e1.w.done(); d.w.done();

// ----------------------------- G. a register that cannot be written --
const f = world('10494-no-register');
f.boot();
const mp = f.w.box().mp, whole = mp.writeFileWhole;
mp.writeFileWhole = function (file, text) { if (/property\.json$/.test(file)) { throw new Error('the disk is full'); } return whole.call(mp, file, text); };
f.flip(true);
yes('G1 nobody lost anything', !!f.P().holderOf(HOUSE) && f.items(f.home) === 251 && f.items(f.shop) === 12 && f.lost().rows.length === 0 && f.notices(f.BRENNA).length === 0);
mp.writeFileWhole = whole;
yes('G2 and the next start takes it', f.boot() && f.lost().rows.length === 3 && f.items(f.home) === 0);
f.w.done();

// -------------------------------- H. a chest that cannot be read --
const h = world('10494-unread');
h.boot();
const hmp = h.w.box().mp, get = hmp.get;
hmp.get = function (id, key) { if (key === 'inventory' && id === h.far) { throw new Error('not read'); } return get.apply(hmp, arguments); };
h.flip(true);
const left = h.lost().rows.find(r => r.kind === 'property');
yes('H1 the chest that could not be read keeps its things, the other is taken', h.items(h.far) === 7 && h.items(h.home) === 0 && left.unread === true && left.chests.length === 1);
yes('H2 and Brenna is told to ask staff about it', /Not every chest in Lod.s House, Falkreath could be read/.test((h.notices(h.BRENNA)[0] || {}).text));
h.w.done();

// ---------------- I. what goes with a house: its cellar and its yard --
// Winterhold's inn: a cellar behind it, whose only door goes up into the inn, and a street door.
const HEARTH = '13814:Skyrim.esm', CELLAR = '5d01d:Skyrim.esm', STREET = [150000, 0, 0];
const i = world('10494-cellar'), iw = i.w, INN_FELL = 'held-winterhold';
iw.ref(iw.idOf('177fb:Skyrim.esm'), { base: DOOR_BASE, cell: TAMRIEL, pos: STREET });
iw.ref(iw.idOf('1759e:Skyrim.esm'), { base: DOOR_BASE, cell: HEARTH, pos: [0, 0, 0] });
iw.ref(iw.idOf('5d58a:Skyrim.esm'), { base: DOOR_BASE, cell: HEARTH, pos: [500, 0, 0] });
iw.ref(iw.idOf('5d044:Skyrim.esm'), { base: DOOR_BASE, cell: CELLAR, pos: [6000, 0, 0] });
const put = (id, cell, pos, count) => iw.ref(iw.idOf(id + ':Skyrim.esm'), { base: CHEST_BASE, cell: cell, pos: pos, inventory: { entries: [{ baseId: IRON, count: count }] } });
const inn = { room: put('d0011', HEARTH, [100, 0, 0], 2), cellar: put('d0012', CELLAR, [6100, 0, 0], 3), back: put('d0013', HEARTH, [900, 0, 0], 4),
  porch: put('d0014', TAMRIEL, [150200, 100, 20], 5), across: put('d0015', TAMRIEL, [150000, 3000, 0], 6) };
const reg = iw.readPrivate('property.json');
reg.claims = { [HEARTH]: { by: 1000, name: 'Brenna', at: Date.now(), touched: Date.now() } }; reg.storage = {};
iw.writePrivate('property.json', reg);
i.boot();
const standing = iw.readPrivate('property.json'), innChests = Object.values(inn), wasIn = innChests.map(id => JSON.stringify(iw.row(id)));
const fall = () => { iw.say(i.ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([i.events().view().revision, INN_FELL, true]))); iw.run(5000); };
fall();
const counts = () => i.lost().rows.reduce((out, r) => out.concat(r.chests.map(x => x.entries.reduce((n, y) => n + y.count, 0))), []).sort().join(' ');
yes('I1 the inn\'s own chests, the cellar\'s and the yard\'s are taken and written down (' + counts() + ')',
  counts() === '2 3 4 5' && [inn.room, inn.cellar, inn.back, inn.porch].every(id => i.items(id) === 0));
yes('I2 the chest past the yard is left', i.items(inn.across) === 6);
yes('I3 every room could be looked through', i.lost().rows.length === 1 && i.lost().rows[0].unread === false);
// The same fall, stopped before it was written, with the inn's back chest given back to somebody just before and not kept empty.
standing.emptied = { 'd0013:Skyrim.esm': 'given-back' };
iw.writePrivate('property.json', standing);
innChests.forEach((id, n) => { const row = iw.row(id); Object.keys(row).forEach(k => delete row[k]); Object.assign(row, JSON.parse(wasIn[n])); });
yes('I4 the next start takes, and not what was given back already (' + (i.boot() && counts()) + ')', counts() === '2 3 5' && i.items(inn.back) === 0);
// Aldis lost storage in the inn's yard. While somebody holds the inn, that chest is the inn's.
iw.say(i.ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([i.events().view().revision, INN_FELL, false]))); iw.run(5000);
const yard = iw.readPrivate('property.json');
yard.lost.rows.push({ n: 90, kind: 'storage', id: 'd0014:Skyrim.esm', by: 1001, who: 'Aldis', label: 'Storage in the yard', at: Date.now(), event: INN_FELL, chests: [],
  claim: { by: 1001, name: 'Aldis', at: Date.now(), touched: Date.now(), cell: TAMRIEL, label: 'Storage in the yard' } });
yard.claims[HEARTH] = { by: 1000, name: 'Brenna', at: Date.now(), touched: Date.now() };
iw.writePrivate('property.json', yard);
i.boot();
i.staff({ do: 'open', page: 'claims', pick: { kind: 'lost', id: '90' } });
const refusedYard = i.staff({ do: 'returnlost', id: '90' });
yes('I5 storage in the yard of a house somebody holds is not given back over them (' + (refusedYard.said || {}).text + ')', /Brenna holds it now/.test((refusedYard.said || {}).text) && i.P().staff.storage().length === 0);
yes('I6 no handler threw in any of it', iw.faults.length === 0);
t.done(iw);
