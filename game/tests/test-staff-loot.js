'use strict';
/*
  test-staff-loot.js

  Themes and loot under Staff, World on the Esc menu (staff-loot.ts): what an
  admin sets there is what dungeon-loot.ts pays from the next chest on, is kept
  over a restart, and never makes the reward ledger refuse a pile it reserved
  before. The WHOLE of game/gamemode.js over the stand-in server.

  Jordis is an admin. Brill is staff and no admin.

    A  Who gets the page, and what it shows.
    B  A tier: saved, paid, refused when it is wrong, put back.
    C  A theme: a good in and out, a new one, a place moved into it, its end.
    D  A restart keeps it, and a pile reserved before a cut is still good.
    E  A file that cannot be read stops the rewards and every change.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-staff-loot.js
*/
const fs = require('fs');
const path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;

const w = standIn.world({ name: 'staff-loot', settings: { thornswoodDevs: [2000, 4000], thornswoodServer: 'dev' } });
w.record('20671:Skyrim.esm', 'CONT', { editorId: 'TreasDraugrChest', fields: [{ type: 'EDID', data: Array.from(Buffer.from('TreasDraugrChest\0', 'latin1')) }] });
const T4 = '142f6:Dragonborn.esm', CHEST = w.ref(w.idOf('3a104:Skyrim.esm'), { base: '20671:Skyrim.esm', cell: T4, pos: [0, 0, 0] });
const BRILL = w.person(0xff000802, { profileId: 2000, name: 'Brill', town: 'whiterun', pos: [40, 40, 0] });
const JORDIS = w.person(0xff000804, { profileId: 4000, name: 'Jordis', cell: T4, pos: [40, 0, 0], inventory: { entries: [] } });
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[BRILL, JORDIS].forEach(w.arrive);
w.run(30000);
function onlyJordisIsAdmin() {
  const policy = w.box().__thornswoodStaffPermissions, was = policy.allows;
  policy.allows = (pid, key, tier) => (tier === 'admin' ? Number(pid) === 4000 : was(pid, key, tier));
}
onlyJordisIsAdmin();
const L = () => w.box().__thornswoodDungeonLoot;
const view = a => w.row(a).thornswoodStaffPeople || null;
const send = (a, what) => { w.say(a, '/staffpage ' + encodeURIComponent(JSON.stringify(what))); return view(a); };
const act = (what, fields, who) => { const v = send(who || JORDIS, Object.assign({ do: 'loot', what: what }, fields)); return (v && v.said) || { ok: null, text: '' }; };
const FILE = path.join(String(w.box().mp.getServerSettings().privDir), 'dungeon-loot-set.json');
const kept = () => JSON.parse(fs.readFileSync(FILE, 'utf8'));
const lastLog = () => JSON.parse(fs.readFileSync(w.box().__thornswoodStaff.recordFile(), 'utf8').trim().split('\n').pop());
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// --------------------------------------------------------- A. who, and what --
let v = send(BRILL, { do: 'open', page: 'loot', pick: {} });
yes('A1 staff who are no admin are not shown it', v && v.data.error === 'You may not open this page now.' && !v.data.tiers);
send(BRILL, { do: 'loot', what: 'tier', tier: '1' });
yes('A2 and cannot change it', fs.readdirSync(path.dirname(FILE)).indexOf(path.basename(FILE)) === -1);
v = send(JORDIS, { do: 'open', page: 'loot', pick: {} });
yes('A3 an admin has the five tiers, as they began', v && Object.keys(v.data.tiers).join() === '1,2,3,4,5' && same(v.data.tiers[1].end.gold, [5, 10]) && !v.data.tiers[1].changed);
yes('A4 and only tiers 3 to 5 have spell tomes', Object.keys(v.data.tiers).filter(k => v.data.tiers[k].tomes).join() === '3,4,5');
v = send(JORDIS, { do: 'open', page: 'loot', pick: { view: 'themes', theme: 'barrow' } });
const places = v.data.themes.reduce((n, x) => n + x.places, 0);
yes('A5 every place with a tier is in one theme (' + places + ')', places === L().tuning().rooms.length && places > 100);
yes('A6 the places sent are the picked theme\'s', v.data.rooms.length > 0 && v.data.rooms.every(r => r.theme === 'barrow' && L().themeOf(r.cell) === 'barrow'));
const barrow = v.data.rooms[0].cell;

// ------------------------------------------------------------- B. a tier --
const tier4 = { tier: '4', urn: { gold: [7, 7], items: [1, 1] }, chest: { gold: [33, 33], items: [2, 2] }, end: { gold: [900, 900], items: [1, 1] }, tome: 0, rare: 0 };
let r = act('tier', tier4);
yes('B1 a tier is saved (' + r.text + ')', r.ok && same(kept().tiers[4].end.gold, [900, 900]));
yes('B2 and the next pile is paid by it', L().rollPile(4, 'end').gold === 900 && L().rollPile(4, 'chest').gold === 33 && L().rollPile(4, 'urn').gold === 7);
yes('B3 the door panel reads the same numbers', same(L().PILES[4].chest.gold, [33, 33]));
yes('B4 no other tier moved', same(L().PILES[3].end.gold, [20, 40]) && same(L().PILES[5].end.gold, [100, 250]));
yes('B5 the end chest still holds a piece of gear and one sure rare piece', (() => { const i = L().rollPile(4, 'end').items; return i.some(x => x.exclusive) && i.length >= 2; })());
yes('B6 the change is in the staff log (' + lastLog().why + ')', lastLog().did === 'settings' && /tier 4/.test(lastLog().why) && /900/.test(lastLog().why));
const before = fs.readFileSync(FILE, 'utf8');
[['the low gold over the high', { chest: { gold: [9, 3], items: [1, 1] } }], ['half a coin', { chest: { gold: [1.5, 3], items: [1, 1] } }], ['gold under nothing', { urn: { gold: [-1, 3], items: [1, 1] } }],
  ['more gold than there may be', { end: { gold: [1, 10001], items: [1, 1] } }], ['a chance over a hundred', { rare: 101 }], ['no chance at all in words', { rare: 'often' }],
  ['a pile left out', { end: null }], ['a tier there is not', { tier: '6' }], ['a tome at tier 1', { tier: '1', tome: 5 }]].forEach(([what, change]) => {
  r = act('tier', Object.assign({}, tier4, change));
  yes('B7 refused: ' + what + ' (' + r.text + ')', r.ok === false && fs.readFileSync(FILE, 'utf8') === before && L().rollPile(4, 'chest').gold === 33);
});

// ------------------------------------------------------------ C. a theme --
const T = key => L().tuning().themes.filter(x => x.key === key)[0];
const ore = L().tuning().goods.filter(x => x.name === 'iron ore')[0].desc;
r = act('good', { theme: 'barrow', desc: ore, on: true });
yes('C1 a good goes into a theme (' + r.text + ')', r.ok && L().goodsFor(5, 'barrow').some(x => x.desc === ore) && T('barrow').changed);
yes('C2 and stays in the ones it was in', L().goodsFor(5, 'mine').some(x => x.desc === ore));
r = act('good', { theme: 'barrow', desc: ore, on: false });
yes('C3 and comes out again', r.ok && !L().goodsFor(5, 'barrow').some(x => x.desc === ore));
yes('C4 a thing that is no dungeon good is refused', act('good', { theme: 'barrow', desc: 'f:Skyrim.esm', on: true }).ok === false);
r = act('themenew', { name: 'Giant camp' });
yes('C5 a theme is added (' + r.text + ')', r.ok && T('giantcamp').name === 'Giant camp' && T('giantcamp').goods.length === 0 && L().goodsFor(1, 'giantcamp').length > 0);
yes('C6 not twice, and not with no name', act('themenew', { name: 'giant CAMP' }).ok === false && act('themenew', { name: ' -- ' }).ok === false);
r = act('place', { cell: barrow, theme: 'giantcamp' });
yes('C7 a place goes into it (' + r.text + ')', r.ok && L().themeOf(barrow) === 'giantcamp');
yes('C8 a room that has no tier is no place', act('place', { cell: '3c:skyrim.esm', theme: 'giantcamp' }).ok === false);
yes('C9 a theme with places cannot go', act('themegone', { theme: 'giantcamp' }).ok === false && !!T('giantcamp'));
act('good', { theme: 'giantcamp', desc: ore, on: true });
const falmerGoods = T('falmer').goods.slice();
falmerGoods.forEach(desc => act('good', { theme: 'falmer', desc, on: false }));
const bodies = Array.from({ length: 300 }, (_, i) => i % 2 ? L().rollBody(false, Math.random, null, 'falmer') : L().rollDrop('falmer', 1, Math.random));
yes('C11 a theme emptied for its places leaves no body of its kind empty, or with goods that do not fit it (#8604)', falmerGoods.length > 0 && T('falmer').goods.length === 0 &&
  bodies.every(b => (b.gold > 0 || b.items.length > 0) && b.items.every(x => falmerGoods.indexOf(x.desc) >= 0)));
act('themegone', { theme: 'falmer' });

// ---------------------------------------------------------- D. a restart --
// Which places are open this hour is the rest clock's (#9570), not what a
// chest pays, so it is stopped here as a reload stops it.
w.box().__thornswoodDungeonRest.shutdown();
const coins = () => ((w.row(JORDIS).inventory || {}).entries || []).filter(e => e.baseId === 0xf).reduce((n, e) => n + e.count, 0);
// More than any world event's chest holds, which is in the same count (#9581).
act('tier', Object.assign({}, tier4, { chest: { gold: [3000, 3000], items: [0, 0] } }));
const had = coins();
w.activate(CHEST, JORDIS); w.run(1000);
w.say(JORDIS, '/loot all'); w.run(1000); // what the pick list's Take all sends (#8989)
yes('D1 a chest in a tier 4 place pays what was set (' + (coins() - had) + ' gold)', coins() - had === 3000);
r = act('tier', Object.assign({}, tier4, { chest: { gold: [50, 50], items: [1, 1] }, end: { gold: [60, 60], items: [1, 1] } }));
yes('D2 the tier is cut, and the most a chest was ever set to is kept', r.ok && L().rollPile(4, 'chest').gold === 50 && kept().most.chest === 3000);
yes('D3 the gamemode loads again after a restart', w.restart().loaded);
[BRILL, JORDIS].forEach(w.arrive);
w.run(30000);
onlyJordisIsAdmin();
yes('D4 with the tier, the theme and the place as they were set', L().rollPile(4, 'chest').gold === 50 && L().rollPile(3, 'end').gold >= 20 &&
  L().themeOf(barrow) === 'giantcamp' && L().goodsFor(5, 'giantcamp').some(x => x.desc === ore));
yes('D5 and the pile that paid 3000 did not stop the rewards', L().runsRemaining(JORDIS) === 3);
send(JORDIS, { do: 'open', page: 'loot', pick: {} });
r = act('tierstart', { tier: '4' });
yes('D6 a tier goes back to its first numbers (' + r.text + ')', r.ok && same(L().PILES[4].end.gold, [50, 100]) && same(L().PILES[4].chest.gold, [10, 20]) && !kept().tiers[4] && kept().most.chest === 3000);
act('place', { cell: barrow, theme: 'barrow' });
yes('C10 an empty theme goes, and a changed one goes back to its first goods', act('themegone', { theme: 'giantcamp' }).ok && !T('giantcamp') &&
  act('themegone', { theme: 'barrow' }).ok && !T('barrow').changed && act('themegone', { theme: 'barrow' }).ok === false);

// ------------------------------------------------ E. a file nobody can read --
fs.writeFileSync(FILE, '{"version":1,"tiers":{"4":');
yes('E1 the gamemode loads with a broken file', w.restart().loaded);
[BRILL, JORDIS].forEach(w.arrive);
w.run(30000);
onlyJordisIsAdmin();
yes('E2 and pays no rewards', L().runsRemaining(JORDIS) === null);
v = send(JORDIS, { do: 'open', page: 'loot', pick: {} });
yes('E3 the page says so (' + (v && v.data.error) + ')', v && /could not be read/.test(v.data.error));
yes('E4 and a change is refused and leaves the file', act('tierstart', { tier: '4' }).ok === false && fs.readFileSync(FILE, 'utf8') === '{"version":1,"tiers":{"4":');

yes('Z no handler threw (' + w.faults.slice(0, 3).join(' | ') + ')', w.loaded() && w.faults.length === 0);
t.done(w);
