'use strict';
/*
  Scenario: systems/world-events.md
  #10494 and #9581, Patrick 27 Dec 2026: dying inside one of the designer's
  two great Legends ends the character for good, and only somebody who said
  yes on a panel before going in can end. The whole gamemode over the
  stand-in server, with a held city's event marked forGood: Markarth's own,
  whose gate is the door it asks at and whose walls are where a death counts.

    A  the gate asks, No keeps them out, Yes lets them in, and once is enough
    B  a death there: the site, the Soul Cairn, the pack and the home
    C  who cannot end: no yes, outside the walls, an event that is off, a new run
    D  whoever is inside without an answer is asked there, and No takes them out
    E  the site away: the death holds, over a restart, and it is told later
    F  an event that settles its fallen when it is over
    G  a book that cannot be read asks nobody and ends nobody
    H  a file with a forGood that does not hold together is not used
*/
const fs = require('fs'), path = require('path'), os = require('os');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;

const TAMRIEL = '3c:Skyrim.esm', CITY = '16d71:Skyrim.esm', INN = '16dfe:Skyrim.esm', CAIRN = '1408:Dawnguard.esm';
const GATE = '1c389:Skyrim.esm', GATE_AT = [-173272.1, 5440.9, -3337.4], IN = [-173399.5, 5407.9, -3347.9], ROAD = [-172000, 5400, -3500];
const OUT = { world: TAMRIEL, pos: [-173158, 5467.8, -3348.7], turn: 76 };
const EVENT = 'held-markarth', HOME = '13a73:Skyrim.esm', GOLD = 0xf, SACK = '7bba7e:Thornswood-Content.esp';
const BASE = path.join(__dirname, '..'), made = [];
/* The built gamemode, with forGood on Markarth's event. */
function gamemode(ends) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'for-good-')), was = fs.readFileSync(path.join(BASE, 'gamemode.js'), 'utf8');
  const row = JSON.stringify({ ends: ends, cells: [CITY, INN], doors: [GATE], outside: OUT, words: ['Whoever dies inside the walls is dead for good.', 'Do you accept that?'] });
  const at = '"id": "' + EVENT + '",';
  if (was.split(at).length !== 2) throw new Error('the event is not in the build once');
  fs.writeFileSync(path.join(dir, 'gamemode.js'), was.replace(at, at + ' "forGood": ' + row + ','));
  fs.symlinkSync(path.join(BASE, 'gamemode-tables'), path.join(dir, 'gamemode-tables'), 'junction');
  made.push(dir);
  return path.join(dir, 'gamemode.js');
}
const DEATH = gamemode('death'), OVER = gamemode('over');

function world(name, gm, files) {
  const c = { up: true, asked: [], pk: [] };
  const w = c.w = standIn.world({ name: name, gm: gm, files: files, settings: { thornswoodAdmins: [101] }, site: (where, body) => {
    if (!c.up) return null;
    if (where === '/api/staff/game/pk') { c.asked.push(body); if (c.pk.indexOf(body.profileId) < 0) c.pk.push(body.profileId); return { ok: true, was: false, at: w.now() }; }
    return { ok: false };
  } });
  w.record('6597b:Skyrim.esm', 'DOOR'); w.record(SACK, 'CONT');
  c.gate = w.ref(w.idOf(GATE), { desc: GATE, base: '6597b:Skyrim.esm', type: 'DOOR', cell: TAMRIEL, pos: GATE_AT });
  w.row(c.gate).teleport = { cell: CITY, pos: IN };
  c.ADMIN = w.person(0xff000101, { profileId: 101, name: 'Admin', cell: TAMRIEL, pos: [0, 0, 0] });
  const pack = { entries: [{ baseId: GOLD, count: 40 }] };
  c.KESH = w.person(0xff000800, { profileId: 1000, name: 'Kesh', cell: TAMRIEL, pos: ROAD, inventory: pack });
  c.ALDIS = w.person(0xff000801, { profileId: 1001, name: 'Aldis', cell: TAMRIEL, pos: ROAD, inventory: pack });
  c.INGA = w.person(0xff000802, { profileId: 1002, name: 'Inga', cell: INN, pos: [0, 0, 0], inventory: pack });
  w.writePrivate('property.json', { claims: { [HOME]: { by: 1000, name: 'Kesh', at: Date.now(), touched: Date.now() } } });
  c.list = () => { w.writePrivate('allowed.json', { at: new Date(w.now()).toISOString(), bans: [], pk: c.pk.slice() }); w.run(20000); };
  c.boot = () => { const ok = w.loaded() ? w.restart().loaded : w.boot(); if (ok) { [c.ADMIN, c.KESH, c.ALDIS, c.INGA].forEach(w.arrive); w.run(20000); } return ok; };
  c.flip = on => { const E = w.box().__thornswoodWorldEvents; w.say(c.ADMIN, '/staffworld worldevents switch ' + encodeURIComponent(JSON.stringify([E.view().revision, EVENT, on]))); w.run(3000); };
  c.F = () => w.box().__thornswoodEventForGood;
  c.panel = who => { const v = w.prop(who, 'thornswoodDungeonView'); return v && v.open ? v : null; };
  c.at = who => w.row(who).worldOrCellDesc;
  c.press = who => { w.moveTo(who, TAMRIEL, GATE_AT); return w.activate(c.gate, who); };
  c.answer = (who, word) => { w.say(who, '/foreverdeath ' + word); w.run(1500); };
  // Down first, then the minute runs out and the death goes through.
  c.dies = who => { w.die(who, 0, null); w.run(2000); };
  c.wakes = who => { if (w.row(who).isDead) w.respawn(who); w.run(2000); };
  c.book = () => w.readPrivate('event-yes.json') || { runs: {}, ending: {} };
  return c;
}

// ------------------------------------------------------ A. the gate --
const a = world('for-good', DEATH), w = a.w;
yes('A0 the whole gamemode loads', a.boot());
if (!w.loaded()) { console.log(w.loadError()); t.done(w); }
a.list();
yes('A1 with the event off the gate asks nothing', a.press(a.ALDIS).allowed && a.at(a.ALDIS) === CITY && !a.panel(a.ALDIS));
w.moveTo(a.ALDIS, TAMRIEL, ROAD);
w.moveTo(a.INGA, TAMRIEL, ROAD);
a.flip(true);
yes('A2 with it on, the gate stays shut and the panel is up with its words', !a.press(a.KESH).allowed && a.at(a.KESH) === TAMRIEL && a.panel(a.KESH).ask.words.length === 2 && /Markarth/.test(a.panel(a.KESH).name));
w.run(3000);
yes('A3 it stays up while they stand there', !!a.panel(a.KESH));
a.answer(a.KESH, 'no');
yes('A4 No shuts it and they are where they were', !a.panel(a.KESH) && a.at(a.KESH) === TAMRIEL && !a.F().saidYes(EVENT, 1000));
a.press(a.KESH);
w.moveTo(a.KESH, TAMRIEL, ROAD); w.run(2000);
yes('A5 walking off shuts it too', !a.panel(a.KESH));
a.answer(a.KESH, 'yes');
yes('A6 and a yes with no panel up is nothing', !a.F().saidYes(EVENT, 1000));
a.press(a.KESH);
a.answer(a.KESH, 'yes');
yes('A7 Yes is on disk and the gate has let them in', a.at(a.KESH) === CITY && a.book().runs[EVENT].yes[1000] > 0 && !a.panel(a.KESH));
yes('A8 the next press asks nothing', a.press(a.KESH).allowed && a.at(a.KESH) === CITY);
yes('A9 a restart asks them nothing either', a.boot() && !a.panel(a.KESH) && a.F().saidYes(EVENT, 1000));

// ----------------------------------------------------- B. the death --
yes('B1 they are at risk inside and not outside', a.F().atRisk(a.KESH) && (w.moveTo(a.KESH, TAMRIEL, ROAD), !a.F().atRisk(a.KESH)));
a.list();
w.moveTo(a.KESH, INN, [10, 20, 30]);
a.dies(a.KESH);
yes('B2 the site is told once, by the event, with who and why', a.asked.length === 1 && a.asked[0].profileId === 1000 && a.asked[0].name === 'Kesh' && a.asked[0].event === 'Markarth held by the Forsworn' && !a.asked[0].byProfileId && /said yes/.test(a.asked[0].why));
a.wakes(a.KESH);
yes('B3 they are in the Soul Cairn with nothing', a.at(a.KESH) === CAIRN && w.count(a.KESH, GOLD) === 0);
const dead = w.readPrivate('property.json').lost.dead[1000];
yes('B4 what they carried lies where they fell', dead.cell === INN && w.row(dead.ref).inventory.entries[0].count === 40 && JSON.stringify(dead.pos) === '[10,20,30]');
yes('B5 their home is free', !w.box().__thornswoodProperty.holderOf(HOME));
yes('B6 it is in the staff log as a PK by the event', fs.readFileSync(path.join(w.dir, 'for-bot', 'moderation.log'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).some(r => r.did === 'pk' && r.who === 1000 && r.byName === 'Markarth held by the Forsworn'));
yes('B7 the site has it, so nothing waits', Object.keys(a.book().ending).length === 0);
w.run(60000); a.list();
yes('B8 and it stays so off the door\'s own list', a.at(a.KESH) === CAIRN);

// ------------------------------------------------- C. who cannot end --
w.moveTo(a.ALDIS, INN, [0, 0, 0]);
a.dies(a.ALDIS); a.wakes(a.ALDIS);
yes('C1 a death inside with no yes is an ordinary one', a.asked.length === 1 && a.at(a.ALDIS) !== CAIRN && w.count(a.ALDIS, GOLD) === 40);
a.press(a.ALDIS); a.answer(a.ALDIS, 'yes');
w.moveTo(a.ALDIS, TAMRIEL, ROAD); w.run(1500);
a.dies(a.ALDIS); a.wakes(a.ALDIS);
yes('C2 so is one outside the walls, with a yes', a.F().saidYes(EVENT, 1001) && a.asked.length === 1);
a.flip(false);
w.moveTo(a.ALDIS, INN, [0, 0, 0]); w.run(1500);
a.dies(a.ALDIS); a.wakes(a.ALDIS);
yes('C3 so is one once it is over', a.asked.length === 1);
w.moveTo(a.ALDIS, TAMRIEL, ROAD); w.run(1500);
a.flip(true);
yes('C4 and a new run asks again', !a.F().saidYes(EVENT, 1001) && !a.press(a.ALDIS).allowed);

// ------------------------------------- D. inside without an answer --
a.answer(a.ALDIS, 'no');
w.moveTo(a.ALDIS, TAMRIEL, ROAD); w.run(2000);
w.moveTo(a.ALDIS, CITY, IN); w.run(2000);
yes('D1 somebody who got in another way is asked there', !!a.panel(a.ALDIS));
a.answer(a.ALDIS, 'no');
yes('D2 and No takes them to where they came from', a.at(a.ALDIS) === TAMRIEL && JSON.stringify(w.row(a.ALDIS).pos) === JSON.stringify(ROAD));
w.leave(a.INGA); w.moveTo(a.INGA, INN, [0, 0, 0]); w.run(2000); w.arrive(a.INGA); w.run(3000);
yes('D3 somebody who comes back into the game inside is asked', !!a.panel(a.INGA));
a.answer(a.INGA, 'no');
yes('D4 and No takes them outside the gate', a.at(a.INGA) === TAMRIEL && JSON.stringify(w.row(a.INGA).pos) === JSON.stringify(OUT.pos));
w.moveTo(a.INGA, INN, [0, 0, 0]); w.run(2000);
a.answer(a.INGA, 'yes');
yes('D5 Yes leaves them where they stand', a.at(a.INGA) === INN && a.F().saidYes(EVENT, 1002));

// -------------------------------------------------- E. the site away --
a.up = false;
a.dies(a.INGA); a.wakes(a.INGA);
yes('E1 with the site away they are dead for good here', a.at(a.INGA) === CAIRN && !!a.book().ending[1002] && a.asked.length === 1);
yes('E2 a restart keeps it', a.boot() && a.at(a.INGA) === CAIRN && !!a.book().ending[1002]);
a.up = true; w.run(60000);
yes('E3 nothing is sent while the site has not been heard from', a.asked.length === 1);
a.list();
yes('E4 the door\'s list comes from it, and the death goes', a.asked.length === 2 && a.asked[1].profileId === 1002 && Object.keys(a.book().ending).length === 0);
w.done();

// ----------------------------------------------- F. settled at the end --
const f = world('for-good-over', OVER), fw = f.w;
f.boot(); f.list(); fw.moveTo(f.INGA, TAMRIEL, ROAD); f.flip(true);
[f.KESH, f.ALDIS, f.INGA].forEach(who => { f.press(who); f.answer(who, 'yes'); });
f.dies(f.KESH); f.wakes(f.KESH); f.dies(f.ALDIS); f.wakes(f.ALDIS);
yes('F1 the fallen are not dead for good yet', f.asked.length === 0 && f.F().fallen(EVENT).join() === '1000,1001' && f.at(f.KESH) !== CAIRN && !f.F().atRisk(f.KESH));
yes('F2 a restart keeps them', f.boot() && f.F().fallen(EVENT).length === 2);
yes('F3 the story settles it: one ends, one lives, and one who never fell cannot end', f.F().settle(EVENT, [1000, 1002], [1001]) && f.asked.length === 1 && f.asked[0].profileId === 1000 && f.F().fallen(EVENT).length === 0);
fw.run(3000);
yes('F4 the one who ends is in the Soul Cairn, and nobody else', f.at(f.KESH) === CAIRN && f.at(f.ALDIS) !== CAIRN && f.at(f.INGA) !== CAIRN);
f.press(f.ALDIS); f.dies(f.ALDIS); f.wakes(f.ALDIS);
f.flip(false);
yes('F5 an event switched off with nothing settled ends nobody', f.F().settle(EVENT, [1001], []) === false && f.asked.length === 1);
fw.done();

// ------------------------------------------------ G. a broken book --
const g = world('for-good-broken', DEATH, { 'private/event-yes.json': '{"version":1,"runs":[' }), gw = g.w;
g.boot(); g.list(); g.flip(true);
gw.moveTo(g.KESH, INN, [0, 0, 0]); gw.run(2000);
g.dies(g.KESH); g.wakes(g.KESH);
yes('G1 nobody is asked and nobody ends', !g.panel(g.KESH) && g.asked.length === 0);
yes('G2 and the file is left as it is', fs.readFileSync(path.join(gw.dir, 'private', 'event-yes.json'), 'utf8') === '{"version":1,"runs":[');
const table = gw.box().__thornswoodWorldEvents.worldEventsTable;

// ----------------------------------------------- H. the staff's file --
const DOC = JSON.parse(fs.readFileSync(path.join(BASE, 'data', 'world-events.json'), 'utf8'));
const refused = change => { const d = JSON.parse(JSON.stringify(DOC)), e = d.events.find(x => x.id === EVENT);
  e.forGood = { ends: 'death', words: ['Yes?'], outside: OUT }; change(e.forGood, e); try { table(d); return false; } catch (err) { return /forGood/.test(err.message); } };
yes('H1 a whole one is used', !refused(() => {}));
yes('H2 no words, no place outside, another ending and a room of nobody\'s are refused',
  refused(x => { x.words = []; }) && refused(x => { delete x.outside; }) && refused(x => { x.ends = 'soon'; }) && refused(x => { x.cells = ['13a73:Skyrim.esm']; }) && refused(x => { x.doors = ['a gate']; }));
made.forEach(d => fs.rmSync(d, { recursive: true, force: true }));
t.done(gw);
