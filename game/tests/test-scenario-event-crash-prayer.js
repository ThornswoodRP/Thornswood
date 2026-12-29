'use strict';
/*
  Scenario: systems/world-events.md
  #9581 and #10494, Patrick 27 Dec 2026: somebody who dropped out where a
  death is for good can be prayed for and given back, and nobody dies because
  our own server stopped. The whole gamemode over the stand-in server, in the
  Siege of Markarth.

    A  dropping out while standing, and while down: the minute runs on
    B  back before it runs out, stood up or not
    C  our own server stopped under somebody who was down
    D  the prayer: at Arkay's shrine alone, with who it is for and the time
    E  given back with one press: the temple, the home, the pack where it fell
    F  who cannot: no prayer, did not drop out, not staff, the site says no
    G  a deleted character leaves the book
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;

const TAMRIEL = '3c:Skyrim.esm', INN = '16dfe:Skyrim.esm', CAIRN = '1408:Dawnguard.esm';
const ROAD = [-172000, 5400, -3500], FELL = [10, 20, 30], EVENT = 'markarth-siege';
const HOME = '13a73:Skyrim.esm', GOLD = 0xf, SACK = '7bba7e:Thornswood-Content.esp';

/* Every line somebody was told, as text. */
const said = (w, who) => w.heard(who).map(l => typeof l === 'string' ? l : JSON.stringify(l));

function world(name) {
  const c = { pk: [], undone: [], prayed: [], no: '' };
  const w = c.w = standIn.world({ name: name, settings: { thornswoodAdmins: [101] }, site: (where, body) => {
    if (where === '/api/staff/game/pk') { if (c.pk.indexOf(body.profileId) < 0) c.pk.push(body.profileId); return { ok: true, was: false, at: w.now() }; }
    if (where === '/api/staff/game/unpk') {
      c.undone.push(body);
      if (c.no) return { ok: false, error: 'no', message: c.no };
      const was = c.pk.indexOf(body.characterProfileId) >= 0;
      c.pk = c.pk.filter(p => p !== body.characterProfileId);
      return { ok: true, was: was, profileId: body.characterProfileId, name: 'Kesh' };
    }
    if (where === '/api/prayer/game') { c.prayed.push(body); return { ok: true }; }
    return { ok: false };
  } });
  w.record(SACK, 'CONT');
  c.ADMIN = w.person(0xff000101, { profileId: 101, name: 'Admin', cell: TAMRIEL, pos: [0, 0, 0] });
  const pack = { entries: [{ baseId: GOLD, count: 40 }] };
  c.KESH = w.person(0xff000800, { profileId: 1000, name: 'Kesh Ironhand', cell: TAMRIEL, pos: ROAD, inventory: pack });
  c.ALDIS = w.person(0xff000801, { profileId: 1001, name: 'Aldis', cell: TAMRIEL, pos: ROAD, inventory: pack });
  c.IMANI = w.person(0xff000802, { profileId: 1002, name: 'Imani', cell: TAMRIEL, pos: ROAD });
  c.SHRINES = {};
  ['Arkay', 'Kyne'].forEach((god, i) => { c.SHRINES[god] = w.ref(0xff000900 + i, { base: '71854:Skyrim.esm', type: 'ACTI', cell: TAMRIEL, pos: ROAD }); });
  w.writePrivate('property.json', { claims: { [HOME]: { by: 1000, name: 'Kesh Ironhand', at: Date.now(), touched: Date.now() } } });
  c.all = [c.ADMIN, c.KESH, c.ALDIS, c.IMANI];
  c.list = () => { w.writePrivate('allowed.json', { at: new Date(w.now()).toISOString(), bans: [], pk: c.pk.slice() }); w.run(20000); };
  c.E = () => w.box().__thornswoodWorldEvents;
  c.on = () => { w.say(c.ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([c.E().view().revision, EVENT, true]))); w.run(3000); };
  c.staff = (who, act, sent) => { w.say(who, '/staffworld worldevents ' + act + (sent ? ' ' + encodeURIComponent(JSON.stringify(sent)) : '')); w.run(1500); };
  c.P = () => w.box().__thornswoodEventPrayer;
  c.inside = who => { w.moveTo(who, INN, FELL); w.run(1500); w.say(who, '/foreverdeath yes'); w.run(1500); };
  c.down = who => { w.hurtBy(who, 1000, 0); w.run(500); };
  c.isDown = who => !!w.box().__thornswoodHurt.read(who).down;
  c.at = who => w.row(who).worldOrCellDesc;
  c.back = who => { w.arrive(who); w.run(3000); };
  c.pray = (who, god, words) => {
    w.box().__thornswoodAskStaff.offerPrayer(who, c.SHRINES[god], god, '71854:Skyrim.esm', '');
    w.say(who, '/shrine-prayer ' + w.prop(who, 'thornswoodShrinePrayer').id + ' ' + words); w.run(2000);
  };
  c.start = () => { const ok = w.boot(); c.all.forEach(w.arrive); w.run(20000); c.list(); c.on(); return ok; };
  c.gold = who => w.count(who, GOLD);
  return c;
}

// ------------------------------------------------- A. dropping out --
const a = world('event-crash'), w = a.w;
yes('A0 the whole gamemode loads and the siege is on', a.start() && a.E().isOn(EVENT));
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
[a.KESH, a.ALDIS].forEach(a.inside);
yes('A1 both said yes', a.E() && [1000, 1001].every(p => w.box().__thornswoodEventForGood.saidYes(EVENT, p)));
w.leave(a.ALDIS); w.run(180000);
a.back(a.ALDIS);
yes('A2 somebody who drops out standing comes back where they stood', a.at(a.ALDIS) === INN && JSON.stringify(w.row(a.ALDIS).pos) === JSON.stringify(FELL) && a.pk.length === 0);
a.down(a.KESH);
yes('A3 somebody goes down', a.isDown(a.KESH) && a.pk.length === 0);
w.run(20000);
w.leave(a.KESH); const dropped = w.now();
w.run(20000);
yes('A4 dropped out, the minute still runs', a.isDown(a.KESH) && a.pk.length === 0);
w.run(30000);
yes('A5 and when it runs out they are dead for good', !a.isDown(a.KESH) && a.pk.join() === '1000');
const lost = a.P().waiting();
yes('A6 with the time they dropped out', lost.length === 1 && lost[0].pid === 1000 && lost[0].who === 'Kesh Ironhand' && Math.abs(lost[0].droppedAt - dropped) <= 1500 && lost[0].at > lost[0].droppedAt);
const sack = w.readPrivate('property.json').lost.dead[1000];
yes('A7 their pack lies where they fell and their home is free, before they are back', sack.cell === INN && w.row(sack.ref).inventory.entries[0].count === 40 && !w.box().__thornswoodProperty.holderOf(HOME));
a.back(a.KESH);
yes('A8 they come back in the Soul Cairn, on their feet, and are told of the prayer', a.at(a.KESH) === CAIRN && !a.isDown(a.KESH) && w.health(a.KESH) > 0.05 && said(w, a.KESH).some(l => /shrine of Arkay/.test(l)));

// ------------------------------------------------------ D. the prayer --
a.pray(a.IMANI, 'Kyne', 'Kyne, bring Kesh home.');
yes('D1 a prayer to another god is only a prayer', a.prayed.length === 1 && !a.prayed[0].dropped && a.P().prayers().length === 0);
a.pray(a.IMANI, 'Arkay', 'Arkay, the line fell and Kesh fell with it. Bring them home.');
const kept = a.P().prayers();
yes('D2 one to Arkay is kept, with who it is for and when they dropped out', kept.length === 1 && kept[0].name === 'Imani' && /line fell/.test(kept[0].said) && kept[0].about[0].pid === 1000 && kept[0].about[0].droppedAt === lost[0].droppedAt);
yes('D3 and it goes to the staff channel with them', a.prayed[1].dropped.length === 1 && a.prayed[1].dropped[0].name === 'Kesh Ironhand' && a.prayed[1].dropped[0].at === lost[0].droppedAt);
yes('D4 staff in the world are told', said(w, a.ADMIN).some(l => /\[Prayer\] Imani prays to Arkay for Kesh Ironhand/.test(l)));
a.staff(a.ADMIN, 'view');
const page = w.prop(a.ADMIN, 'thornswoodStaffWorld') || {};
yes('D5 it is on the World events page, with the button', JSON.stringify(page).indexOf('line fell') > 0 && JSON.stringify(page).indexOf('"mayGive":true') > 0);
a.list();
yes('D6 a restart keeps it', w.restart().loaded && (a.all.forEach(w.arrive), w.run(20000), a.P().prayers().length === 1));

// ------------------------------------------------------ F. who cannot --
a.staff(a.IMANI, 'giveback', [1000]);
yes('F1 somebody who is no staff cannot give anybody back', a.undone.length === 0 && a.pk.join() === '1000');
a.inside(a.ALDIS);
a.down(a.ALDIS); w.run(75000);
yes('F2 Aldis dies for good without dropping out', a.pk.indexOf(1001) >= 0 && a.P().waiting().every(r => r.pid !== 1001));
a.staff(a.ADMIN, 'giveback', [1001]);
yes('F3 and cannot be given back here', a.undone.length === 0);
a.no = 'Every character slot on that account is taken.';
a.staff(a.ADMIN, 'giveback', [1000]);
yes('F4 the site says no: nothing changes, and staff see why', a.undone.length === 1 && a.at(a.KESH) === CAIRN && JSON.stringify(w.prop(a.ADMIN, 'thornswoodStaffWorld')).indexOf('slot on that account is taken') > 0);
a.no = '';

// ------------------------------------------------------ E. given back --
a.staff(a.ADMIN, 'giveback', [1000]); w.run(3000);
yes('E1 one press gives them back, by who pressed, as an event\'s', a.undone.length === 2 && a.undone[1].event === true && a.undone[1].byProfileId === 101 && a.undone[1].characterProfileId === 1000 && /Imani prayed/.test(a.undone[1].why));
yes('E2 they wake in a temple, and not in the held city', a.at(a.KESH) !== CAIRN && a.at(a.KESH) !== INN && said(w, a.KESH).some(l => /You wake in a temple/.test(l)));
a.list(); w.run(5000);
yes('E3 what they carried lies where they fell', a.gold(a.KESH) === 0 && w.row(sack.ref).inventory.entries[0].count === 40);
const holder = w.box().__thornswoodProperty.holderOf(HOME);
yes('E4 their home is theirs again', !!holder && Number(holder.by || holder.pid || holder) === 1000);
yes('E5 nothing waits any more', a.P().prayers().length === 0 && a.P().waiting().length === 0);
yes('E6 they are asked again before they go back in', !w.box().__thornswoodEventForGood.saidYes(EVENT, 1000));
w.done();

// ---------------------------------------- B. back before it runs out --
const b = world('event-crash-back'), bw = b.w;
b.start(); [b.KESH, b.ALDIS].forEach(b.inside);
b.down(b.KESH); bw.run(10000); bw.leave(b.KESH); const left = bw.now(); bw.run(20000); b.back(b.KESH);
yes('B1 back in time they are still down', b.isDown(b.KESH) && b.pk.length === 0);
bw.run(45000);
yes('B2 and when nobody comes they die, with the time they dropped out', b.pk.join() === '1000' && b.P().waiting().length === 1 && Math.abs(b.P().waiting()[0].droppedAt - left) <= 1500);
b.down(b.ALDIS); bw.run(5000); bw.leave(b.ALDIS); bw.run(5000); b.back(b.ALDIS);
bw.box().__thornswoodHurt.standUp(b.ALDIS, 'a friend'); bw.run(3000);
b.down(b.ALDIS); bw.run(75000);
yes('B3 stood up, a later death in the same evening is not a drop', b.pk.length === 2 && b.P().waiting().every(r => r.pid !== 1001));
bw.done();

// ---------------------------------------- C. our own server stopped --
const c = world('event-crash-stop'), cw = c.w;
c.start(); [c.KESH, c.ALDIS].forEach(c.inside);
c.down(c.KESH); c.down(c.ALDIS); cw.run(5000); cw.leave(c.ALDIS); cw.run(3000);
cw.restart(); cw.run(300000);
yes('C1 nobody dies while they are away', c.pk.length === 0);
c.all.forEach(cw.arrive); cw.run(25000);
yes('C2 both are on their feet where they were', c.pk.length === 0 && [c.KESH, c.ALDIS].every(x => !c.isDown(x) && c.at(x) === INN && !cw.row(x).isDead));
c.down(c.KESH); cw.run(75000);
yes('C3 and a death after that is a death', c.pk.join() === '1000');
cw.done();

// ---------------------------------------------- G. a deleted character --
const d = world('event-crash-gone'), dw = d.w;
d.start(); d.inside(d.KESH); d.down(d.KESH); dw.leave(d.KESH); dw.run(80000);
d.pray(d.IMANI, 'Arkay', 'Bring them home.');
yes('G1 a prayer that names nobody is for everybody waiting', d.P().prayers().length === 1 && d.P().prayers()[0].about[0].pid === 1000);
const gone = d.P().release({ profile: p => p === 1000 });
yes('G2 a deleted character takes their prayer with them', gone.saved && gone.counts.rows === 1 && dw.readPrivate('event-prayers.json').rows.length === 0);
t.done(dw);
