'use strict';
/*
  test-6894-one-property.js

  Scenario: systems/property.md, "A claim" and "Stewards and rent".

  #6894 (Patrick, 26 Nov): one character claimed two Whiterun farm plots
  and a tavern. A character claims one property of their own, and a
  steward of the hold grants any more. The WHOLE of game/gamemode.js over
  the stand-in server (tests/stand-in-server.js).

  Ysolda is Steward of Windhelm. Brenna and Aldis hold nothing.
  Atheron Residence, Aretino Residence, Belyn Hlaalu's House and Hjerim
  are Windhelm's.

    A  Brenna claims Atheron Residence. At Aretino Residence her claim is
       refused, naming the one she holds and the steward, and nothing is
       written.
    B  Ysolda, at Aretino Residence, sees Grant beside Brenna and Aldis on the
       Office page, and not beside herself. She grants it to Brenna: the
       register has it as Brenna's, granted by Ysolda, with its own deed
       number, and the deed is in Brenna's pack. Both are told.
    C  The grant is not Brenna's own claim: she still cannot claim a third.
       Aldis, holding nothing, claims Belyn Hlaalu's House.
    D  Nobody but a steward of the hold grants: Aldis's grant is refused,
       and a steward cannot grant a building somebody holds or grant to
       herself.
    F  The farm is the ground outside a house's door, and plots are not
       claims of their own: Brenna, a farmer, holds every plot by Atheron
       Residence and by the Aretino Residence she was granted, and claiming
       one adds no claim. Aldis's plot is refused to her, and hers to Aldis.
    E  A restart keeps the grant, and the limit: Brenna cannot claim Hjerim.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-6894-one-property.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const w = standIn.world({
  name: 'one-property',
  files: {
    'private/allowed.json': {
      profiles: [1000, 1001, 3000],
      accounts: { 1000: 'acct-brenna', 1001: 'acct-aldis', 3000: 'acct-ysolda' },
      offices: { 3000: { steward: ['windhelm'] } }
    }
  }
});

const WINDHELM = '3c:Skyrim.esm';
const DOOR_BASE = '1a6f4:Skyrim.esm';
w.record(DOOR_BASE, 'DOOR');
w.record('15493:Thornswood-Content.esp', 'BOOK');
w.record('15494:Thornswood-Content.esp', 'KEYM');
w.record('15495:Thornswood-Content.esp', 'MISC');
const DEED = w.idOf('15493:Thornswood-Content.esp');
// Three Windhelm buildings, each by one of its doors (BUILDING_BY_DOOR).
const ATHERON = { door: w.idOf('16969:Skyrim.esm'), building: '16781:Skyrim.esm' };
const ARETINO = { door: w.idOf('16966:Skyrim.esm'), building: '16784:Skyrim.esm' };
const BELYN = { door: w.idOf('1696a:Skyrim.esm'), building: '16780:Skyrim.esm' };
const HJERIM = { door: w.idOf('1028ed:Skyrim.esm'), building: '16778:Skyrim.esm' };
const STREET = [130000, -9000, 9000];
// The doors stand further apart than a farm reaches (claimRadius, 1200), so
// each house has ground of its own.
const APART = 5000;
function at(dx, dy) { return [STREET[0] + dx, STREET[1] + dy, STREET[2]]; }
[ATHERON, ARETINO, BELYN, HJERIM].forEach(function (b, i) { w.ref(b.door, { base: DOOR_BASE, cell: WINDHELM, pos: at(i * APART, 0) }); });

const BRENNA = w.person(0xff000800, { profileId: 1000, name: 'Brenna', town: 'windhelm', cell: WINDHELM, pos: at(40, 0) });
const ALDIS = w.person(0xff000801, { profileId: 1001, name: 'Aldis', town: 'windhelm', cell: WINDHELM, pos: at(2 * APART, 40) });
const YSOLDA = w.person(0xff000802, { profileId: 3000, name: 'Ysolda', town: 'windhelm', cell: WINDHELM, pos: at(APART, 40) });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[BRENNA, ALDIS, YSOLDA].forEach(w.arrive);
w.run(30000);
const P = () => w.box().__thornswoodProperty;
function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
function deeds(a) { return w.row(a).inventory.entries.filter(function (e) { return e.baseId === DEED; }); }
yes('P1 the four are Windhelm buildings nobody holds',
    [ATHERON, ARETINO, BELYN, HJERIM].every(function (b) { return !P().holderOf(b.building); }));

// ------------------------------------------------------- A. one of her own --
w.activate(ATHERON.door, BRENNA);
yes('A1 her first unheld building offers the claim', w.row(BRENNA).thornswoodDoorLine.x === 'claim');
w.say(BRENNA, '/claim');
yes('A1 Brenna claims Atheron Residence (' + last(BRENNA) + ')', (P().holderOf(ATHERON.building) || {}).by === 1000);
w.activate(ARETINO.door, BRENNA);
yes('A2 an unheld second building does not offer a claim', w.row(BRENNA).thornswoodDoorLine.x === '');
w.say(BRENNA, '/claim');
yes('A2 at Aretino Residence her claim is refused, naming the one she holds and the steward (' + last(BRENNA) + ')',
    /You hold Atheron Residence already, and a character claims one property of their own\. The Steward of Windhelm can grant you Aretino Residence instead\./.test(last(BRENNA)) &&
    !P().holderOf(ARETINO.building) && deeds(BRENNA).length === 1);

// ------------------------------------------------------------ B. a grant --
w.say(YSOLDA, '/office hold steward windhelm');
yes('B0 Ysolda holds Steward of Windhelm', P().isStewardOf(3000, 'windhelm'));
w.activate(ARETINO.door, YSOLDA);
yes('B1 nobody is near her, so nobody is offered', ((P().officeView(YSOLDA, 3000) || {}).door || {}).grant.length === 0);
[BRENNA, ALDIS].forEach(function (a) { w.moveTo(a, WINDHELM, at(APART + 200, 40)); });
const view = P().officeView(YSOLDA, 3000) || {};
const grant = ((view.door || {}).grant || []).map(function (p) { return p.name; });
yes('B1 at Aretino Residence the Office page offers Grant beside Brenna and Aldis, not beside her (' + grant.join(', ') + ')',
    grant.join(',') === 'Aldis,Brenna');
w.say(YSOLDA, '/office grant 1000');
const granted = P().holderOf(ARETINO.building) || {};
const claim = P().claims()[ARETINO.building] || {};
yes('B2 she grants it to Brenna: hers, granted by Ysolda, with its own deed number (' + last(YSOLDA) + ')',
    granted.by === 1000 && claim.granted && claim.granted.by === 3000 && claim.deed > 0 &&
    claim.deed !== (P().claims()[ATHERON.building] || {}).deed);
yes('B2 the deed is in Brenna\'s pack', deeds(BRENNA).length === 2 &&
    deeds(BRENNA).some(function (e) { return /Aretino Residence/.test(e.name || ''); }));
yes('B2 both are told', /You grant Aretino Residence to Brenna\. The deed is in their pack\./.test(last(YSOLDA)) &&
    w.heard(BRENNA).some(function (l) { return /^Ysolda grants you Aretino Residence\. The deed is in your pack\./.test(l); }));
const after = P().officeView(YSOLDA, 3000) || {};
yes('B3 the held one is on the list of the hold\'s places with its holder, to give or to take back (#9586)',
    (after.buildings || []).some(function (b) { return b.id === ARETINO.building && b.by === 'Brenna' && b.give && b.take && !b.free; }));

// ---------------------------------------------- C. the grant is not hers --
w.activate(BELYN.door, BRENNA);
w.say(BRENNA, '/claim');
yes('C1 Brenna still cannot claim a third: Atheron Residence is her own (' + last(BRENNA) + ')',
    /You hold Atheron Residence already/.test(last(BRENNA)) && !P().holderOf(BELYN.building));
w.activate(BELYN.door, ALDIS);
w.say(ALDIS, '/claim');
yes('C2 Aldis, holding nothing, claims Belyn Hlaalu\'s House (' + last(ALDIS) + ')', (P().holderOf(BELYN.building) || {}).by === 1001);

// -------------------------------------------------------- D. who grants --
w.activate(ATHERON.door, ALDIS);
w.say(ALDIS, '/office grant 1000');
yes('D1 Aldis is no steward, and her grant is refused (' + last(ALDIS) + ')',
    /Only the Steward of Windhelm or its Jarl/.test(last(ALDIS)) && (P().holderOf(ATHERON.building) || {}).by === 1000);
w.activate(BELYN.door, YSOLDA);
w.say(YSOLDA, '/office grant 1000');
yes('D2 a building somebody holds is given to somebody else in one step (#9586) (' + last(YSOLDA) + ')',
    /You grant Belyn Hlaalu's House to Brenna\. Aldis no longer holds it\./.test(last(YSOLDA)) &&
    (P().holderOf(BELYN.building) || {}).by === 1000);
yes('D2 and Aldis is told', w.heard(ALDIS).some(function (l) { return /ends your claim on Belyn Hlaalu's House/.test(l); }));
w.say(YSOLDA, '/office grant 1001');
yes('D2 and given back (' + last(YSOLDA) + ')', (P().holderOf(BELYN.building) || {}).by === 1001);
w.say(YSOLDA, '/office grant 3000');
yes('D3 a steward grants nothing to herself (' + last(YSOLDA) + ')', /Pick somebody near you/.test(last(YSOLDA)));

// ------------------------------------------------------- F. farm plots --
const CARROT = "1503ff:JK's Whiterun's Outskirts.esp";
w.record(CARROT, 'FLOR');
const PLOTS = { atheron: [0xff100001, 0xff100002], aretino: [0xff100003], belyn: [0xff100004] };
[[PLOTS.atheron[0], 0], [PLOTS.atheron[1], 0], [PLOTS.aretino[0], APART], [PLOTS.belyn[0], 2 * APART]].forEach(function (p, i) {
  w.ref(p[0], { base: CARROT, cell: WINDHELM, pos: at(p[1] + 200 + i * 30, 300) });
});
const PR = w.box().__thornswoodProgression, CH = w.box().__thornswoodCharacter;
[BRENNA, ALDIS].forEach(function (a) { CH.writeState(a, PR.pickClass(PR.fresh(), 'farmer').state, true); });
const farms = () => JSON.stringify([1000, 1001].map(function (pid) { return w.box().__thornswoodFarming.farmOf(pid); }));
function plotClaim(actor, ref, dx) {
  w.moveTo(actor, WINDHELM, at(dx + 200, 260));
  w.say(actor, '/claim ' + (ref >>> 0).toString(16));
  return last(actor);
}
const farmsBefore = farms();
const f1 = [plotClaim(BRENNA, PLOTS.atheron[0], 0), plotClaim(BRENNA, PLOTS.atheron[1], 0), plotClaim(BRENNA, PLOTS.aretino[0], APART)];
yes('F1 Brenna holds both plots by Atheron Residence and the one by the Aretino Residence she was granted (' + f1.join(' | ') + ')',
    f1.every(function (l) { return /You already hold this ground/.test(l); }));
yes('F1 and claiming them made no claim of their own', farms() === farmsBefore &&
    (P().holderOf(ATHERON.building) || {}).by === 1000 && (P().holderOf(ARETINO.building) || {}).by === 1000);
const f2 = plotClaim(BRENNA, PLOTS.belyn[0], 2 * APART);
yes('F2 the plot by Aldis\'s house is refused to Brenna (' + f2 + ')', /This ground is already held by Aldis/.test(f2));
const f3 = plotClaim(ALDIS, PLOTS.atheron[0], 0);
yes('F3 and Brenna\'s to Aldis (' + f3 + ')', /This ground is already held by Brenna/.test(f3) && farms() === farmsBefore);
const f4 = plotClaim(ALDIS, PLOTS.belyn[0], 2 * APART);
yes('F4 Aldis holds the one by her own (' + f4 + ')', /You already hold this ground/.test(f4));

// ------------------------------------------------------------ E. restart --
const r = w.restart();
yes('E1 the server restarts and the gamemode loads again', r.loaded);
[BRENNA, ALDIS, YSOLDA].forEach(w.arrive);
w.run(30000);
yes('E1 the grant is kept', ((P().claims()[ARETINO.building] || {}).granted || {}).by === 3000 &&
    (P().holderOf(ARETINO.building) || {}).by === 1000);
w.activate(HJERIM.door, BRENNA);
w.say(BRENNA, '/claim');
yes('E2 and so is the limit (' + last(BRENNA) + ')', /You hold Atheron Residence already/.test(last(BRENNA)));

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error (' + w.logged(/\] on[A-Z][A-Za-z]+ threw/).slice(0, 2).join(' | ') + ')',
    w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
w.done();

// The winning load order has eight city entrance properties. Verify each
// pair through the gamemode, with a real office role and an ordinary deed.
const sites = [
  ['gate:whiterun-main', 'whiterun', ['1b1f1', '1b1f3']],
  ['gate:riften-main', 'riften', ['42283', '42284', '42285', '42286']],
  ['101d9d:Skyrim.esm', 'solitude', ['101d9d', '101d9e']],
  ['1c389:Skyrim.esm', 'markarth', ['1c389', '1c38b']],
  ['3be8b:Skyrim.esm', 'solitude', ['3be8b', '52551']],
  ['422ac:Skyrim.esm', 'riften', ['422ac', '422ad']],
  ['55fca:Skyrim.esm', 'windhelm', ['55fca', '55fcb']],
  ['78eda:Skyrim.esm', 'riften', ['78eda', '78edb']]
];
const world = standIn.world({ name: 'city-entrances', files: {
  'private/allowed.json': {
    profiles: [1000, 2000, 3000, 4000],
    accounts: { 2000: 'solitude-steward', 3000: 'riften-steward', 4000: 'solitude-jarl' },
    offices: { 2000: { steward: ['solitude'] }, 3000: { steward: ['riften'] }, 4000: { jarl: ['solitude'] } }
  }
}});
const cell = '3c:Skyrim.esm';
const base = '1a6f4:Skyrim.esm';
const deedForm = '15493:Thornswood-Content.esp';
world.record(base, 'DOOR');
world.record(deedForm, 'BOOK');
const deed = world.idOf(deedForm);
const citizen = world.person(0xff000801, { profileId: 1000, name: 'Citizen', cell });
const steward = world.person(0xff000802, { profileId: 2000, name: 'Steward', cell });
const otherSteward = world.person(0xff000803, { profileId: 3000, name: 'Other Steward', cell });
const jarl = world.person(0xff000804, { profileId: 4000, name: 'Jarl', cell });

function doors(ids) {
  return ids.map(id => world.idOf(id + ':Skyrim.esm'));
}
for (const [, , ids] of sites) {
  for (const door of doors(ids)) world.ref(door, { base, cell });
}
yes('the whole gamemode loads', world.boot());
if (!world.loaded()) t.done(world);
[citizen, steward, otherSteward, jarl].forEach(world.arrive);
world.run(30000);
world.say(steward, '/office hold steward solitude');
world.say(otherSteward, '/office hold steward riften');
world.say(jarl, '/office hold jarl solitude');
const CityProperty = world.box().__thornswoodProperty;
const holds = require('../gamemode-tables/BUILDING_HOLD.json');
const entrance = sites[2][0];
const [outside, inside] = doors(sites[2][2]);
for (const [building, hold, ids] of sites) {
  yes(building + ' maps both sides to the ' + hold + ' property',
      ids.every(id => CityProperty.buildingOf(id + ':Skyrim.esm') === building) && holds[building] === hold);
  for (const side of doors(ids)) {
    world.activate(side, citizen);
    yes('an ordinary character sees no Claim action on ' + building, world.row(citizen).thornswoodDoorLine.x === '');
    world.say(citizen, '/claim');
    yes('the server refuses the ordinary character at ' + building, !CityProperty.holderOf(building));
    if (CityProperty.holderOf(building)) CityProperty.unclaimFor(1000, 'property');
  }
}
for (const actor of [otherSteward, jarl]) {
  world.activate(outside, actor);
  yes('another office sees no Claim action at the Solitude gate', world.row(actor).thornswoodDoorLine.x === '');
  world.say(actor, '/claim');
  yes('another office cannot claim the Solitude gate', !CityProperty.holderOf(entrance));
  world.say(actor, '/office grant 1000');
  yes('nor give it to somebody', !CityProperty.holderOf(entrance));
  if (CityProperty.holderOf(entrance)) CityProperty.unclaimFor(world.row(actor).profileId, 'property');
}
world.activate(inside, steward);
yes('the local steward gets Claim from the inside', world.row(steward).thornswoodDoorLine.x === 'claim');
world.say(steward, '/claim');
yes('the local steward claims the gate', CityProperty.holderOf(entrance)?.by === 2000);
world.activate(doors(sites[4][2])[0], steward);
world.say(steward, '/claim');
yes('the local steward can also claim the city’s other entrance', CityProperty.holderOf(sites[4][0])?.by === 2000);

const pack = world.row(steward).inventory.entries;
const deedIndex = pack.findIndex(e => e.baseId === deed && e.name && /^Deed to A gate, site [0-9A-F]+, Solitude \(deed 1\)$/.test(e.name));
yes('the entrance has a numbered deed', deedIndex >= 0);
if (deedIndex >= 0) {
  const [entry] = pack.splice(deedIndex, 1);
  world.give(citizen, deed, 1, { name: entry.name });
  world.activate(outside, citizen);
  yes('a recipient without the office can take ownership with the deed', CityProperty.holderOf(entrance)?.by === 1000);
}
yes('the gamemode stayed loaded without missing server methods', world.loaded() && Object.keys(world.missing).length === 0);
t.done(world);
