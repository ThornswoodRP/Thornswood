'use strict';
/*
  Scenario: systems/death.md
  #10494, Patrick 27 Dec 2026: when a character dies for good, what they
  carried stays where they fell and their home is free at once, with
  everything in it for whoever comes first; and an admin's undo gives back
  what is left. The whole gamemode over the stand-in server, the dead read
  from the door's own list as the site writes it.

    A  what a dead character leaves, in the world and out of it
    B  a restart, before and after the two packs were saved
    C  the undo: the pack, the free home, and the one somebody took
    D  whoever was dead before the rule keeps what they have
    E  a register that cannot be written, and a list that has not been read

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-dead-for-good.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;

const TAMRIEL = '3c:Skyrim.esm', FELL = [40000, 40000, 100], FARM = [90000, 90000, 0];
const HOUSE = '13a73:Skyrim.esm', OTHER = '115c21:WindhelmSSE.esp', BASE = '13a78:Skyrim.esm';
const GOLD = 0xf, SWORD = 0x12eb7, IRON = 0x5ace4, SACK = '7bba7e:Thornswood-Content.esp';
const CHEST_BASE = '1a6f3:Skyrim.esm', DOOR_BASE = '1a6f4:Skyrim.esm';

function world(name) {
  const w = standIn.world({ name: name, settings: { thornswoodAdmins: [101] } }), at = Date.now() - 86400000;
  w.record(CHEST_BASE, 'CONT'); w.record(DOOR_BASE, 'DOOR'); w.record(SACK, 'CONT');
  w.ref(w.idOf('1776e:Skyrim.esm'), { base: DOOR_BASE, cell: HOUSE, pos: [0, 0, 0] });
  w.ref(w.idOf('141d5:Skyrim.esm'), { base: DOOR_BASE, cell: TAMRIEL, pos: [0, 0, 0] });
  const c = {
    w: w,
    home: w.ref(w.idOf('d0001:Skyrim.esm'), { base: CHEST_BASE, cell: HOUSE, pos: [100, 0, 0], inventory: { entries: [{ baseId: IRON, count: 7 }] } }),
    KESH: w.person(0xff000800, { profileId: 1000, name: 'Kesh', cell: TAMRIEL, pos: FELL,
      inventory: { entries: [{ baseId: GOLD, count: 400 }, { baseId: SWORD, count: 1, health: 1.2, name: 'Oathkeeper', worn: true }] } }),
    ALDIS: w.person(0xff000801, { profileId: 1001, name: 'Aldis', cell: TAMRIEL, pos: FELL })
  };
  w.writePrivate('property.json', { claims: {
    [HOUSE]: { by: 1000, name: 'Kesh', at: at, touched: at }, [OTHER]: { by: 1000, name: 'Kesh', at: at, touched: at, granted: { by: 7, name: 'A Steward', at: at } },
    [BASE]: { by: 1000, name: 'the Dawnguard', faction: 'dawnguard', at: at, touched: at }
  }, storage: { 'd0005:Skyrim.esm': { by: 1000, name: 'Kesh', at: at, touched: at, cell: TAMRIEL, label: 'Storage in the open' } } });
  w.writePrivate('farm-claims.json', { claims: { 1000: { by: 1000, name: 'Kesh', at: at, cell: TAMRIEL, x: FARM[0], y: FARM[1] } } });
  c.list = pk => { w.writePrivate('allowed.json', { at: new Date(w.now()).toISOString(), bans: [], pk: pk }); w.run(20000); };
  c.boot = () => { const ok = w.loaded() ? w.restart().loaded : w.boot(); if (ok) { w.arrive(c.ALDIS); w.run(20000); } return ok; };
  c.P = () => w.box().__thornswoodProperty;
  c.book = () => (w.readPrivate('property.json') || {}).lost || { rows: [], dead: {} };
  c.sack = () => { const d = (c.book().dead || {})[1000]; return d && d.ref && w.row(d.ref) ? w.row(d.ref) : null; };
  c.count = id => w.row(id).inventory.entries.reduce((n, e) => n + e.count, 0);
  c.farm = () => w.box().__thornswoodFarming.farmOf(1000);
  return c;
}

// ----------------------------------------------------- A. what is left --
const a = world('10494-dead'), w = a.w;
yes('A0 the whole gamemode loads', a.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
a.list([]);
w.arrive(a.KESH); w.run(5000);
yes('A0 the living keep everything', !!a.P().holderOf(HOUSE) && a.count(a.KESH) === 401 && !!a.farm());
a.list([1000]);
const sack = a.sack();
yes('A1 what Kesh carried lies in a knapsack where they fell', !!sack && sack.worldOrCellDesc === TAMRIEL && JSON.stringify(sack.pos) === JSON.stringify(FELL) &&
  sack.inventory.entries.length === 2 && sack.inventory.entries.some(e => e.name === 'Oathkeeper' && e.health === 1.2 && !e.worn));
yes('A2 and Kesh is in the Soul Cairn with nothing', a.count(a.KESH) === 0 && w.row(a.KESH).worldOrCellDesc === '1408:Dawnguard.esm');
yes('A3 the home, the granted house, the storage and the farm are nobody\'s', !a.P().holderOf(HOUSE) && !a.P().holderOf(OTHER) && !a.P().storage()['d0005:Skyrim.esm'] && !a.farm());
yes('A3 the faction\'s base stays the faction\'s', (a.P().holderOf(BASE) || {}).faction === 'dawnguard');
yes('A4 what is in the home stays in it for whoever comes first', a.count(a.home) === 7);
yes('A5 staff see it under Lost, and can\'t give it to the dead', a.P().staff.lost().length === 5 && a.P().staff.lost().every(r => r.died) &&
  /dead for good/.test(a.P().staff.returnLost(a.P().staff.lost().find(r => r.kind === 'property').id, { pid: 101, name: 'Admin' }).said));

// --------------------------------------------------------- B. restarts --
yes('B1 a restart does none of it again', a.boot() && a.count(a.KESH) === 0 && a.sack().inventory.entries.length === 2 && a.book().rows.length === 5);
w.give(a.KESH, IRON, 2);
yes('B2 and leaves alone what they find in the Soul Cairn', a.boot() && a.count(a.KESH) === 2);
const b = world('10494-dead-stopped');
b.boot(); b.list([]);
const pack = JSON.stringify(b.w.row(b.KESH));
b.list([1000]);
yes('B3 somebody who was not in the world leaves theirs where they were last', b.count(b.KESH) === 0 && JSON.stringify(b.sack().pos) === JSON.stringify(FELL));
const ref = b.book().dead[1000].ref, row = b.w.row(b.KESH);
Object.keys(row).forEach(k => delete row[k]); Object.assign(row, JSON.parse(pack)); b.w.row(ref).inventory = { entries: [] };
const doc = b.w.readPrivate('property.json'); doc.lost.dead[1000].packed = false; doc.lost.rows = doc.lost.rows.filter(r => r.kind !== 'pack'); b.w.writePrivate('property.json', doc);
yes('B4 a stop before the packs were saved: the pack is in the one knapsack after the next start', b.boot() && b.count(b.KESH) === 0 && b.count(ref) === 401 && b.book().dead[1000].ref === ref);
b.w.done();

// --------------------------------------------------------- C. the undo --
a.P().claims()[HOUSE] = { by: 1001, name: 'Aldis', at: Date.now(), touched: Date.now() };
const left = a.sack().inventory.entries, sackRef = a.book().dead[1000].ref;
left.splice(left.findIndex(e => e.baseId === GOLD), 1);
w.run(60000); a.list([]);
yes('C1 what was still in the knapsack is Kesh\'s again, and the gold somebody took is not', w.count(a.KESH, SWORD) === 1 && w.count(a.KESH, GOLD) === 0 && w.count(a.KESH, IRON) === 2);
yes('C2 the knapsack is gone', !w.row(sackRef) || w.row(sackRef).isDisabled === true || w.row(sackRef).inventory.entries.length === 0);
yes('C3 the granted house, the storage and the farm are Kesh\'s again', (a.P().holderOf(OTHER) || {}).by === 1000 && a.P().holderOf(OTHER).granted.name === 'A Steward' && !!a.P().storage()['d0005:Skyrim.esm'] && !!a.farm());
yes('C4 the home Aldis claimed since stays Aldis\'s', a.P().holderOf(HOUSE).by === 1001);
a.list([1000]);
yes('C5 dying for good again leaves it again', !a.P().holderOf(OTHER) && a.count(a.KESH) === 0 && a.sack().inventory.entries.some(e => e.name === 'Oathkeeper'));

// ------------------------------------------- D. dead before the rule --
const d = world('10494-dead-before');
d.w.writePrivate('allowed.json', { at: new Date(d.w.now()).toISOString(), bans: [], pk: [1000] });
yes('D1 whoever was dead already keeps the pack and the claims', d.boot() && d.count(d.KESH) === 401 && !!d.P().holderOf(HOUSE) && d.book().rows.length === 0 && d.book().dead[1000].before === true);
d.w.done();

// ------------------------------- E. what cannot be written or read --
const e = world('10494-dead-unwritten');
e.boot(); e.list([]);
const mp = e.w.box().mp, whole = mp.writeFileWhole;
mp.writeFileWhole = function (file, text) { if (/property\.json$/.test(file)) { throw new Error('the disk is full'); } return whole.call(mp, file, text); };
e.list([1000]);
yes('E1 a register that cannot be written takes nothing', !!e.P().holderOf(HOUSE) && e.count(e.KESH) === 401);
mp.writeFileWhole = whole; e.w.run(3000);
yes('E2 and it is done once it can be', !e.P().holderOf(HOUSE) && e.count(e.KESH) === 0 && e.count(e.book().dead[1000].ref) === 401);
e.w.writePrivate('allowed.json', 'not json'); e.w.run(60000);
yes('E3 a list that will not read brings nobody back', !e.P().holderOf(HOUSE) && e.count(e.KESH) === 0);
yes('E4 no handler threw in any of it', [w, e.w].every(x => x.faults.length === 0));
e.w.done();
t.done(w);
