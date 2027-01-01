'use strict';
/*
  test-staff-people-pages.js

  The people pages under Staff on the Esc menu (the approved drawings of
  18 Dec 2026): staff-people.ts sends a page what it shows while it is open,
  and makes the changes its buttons ask for; staff-gifts.ts holds a gift over
  1,000 gold for the Council. The WHOLE of game/gamemode.js over the stand-in
  server.

  Hulda holds things and is nobody's staff. Brill and Jon are staff. Jordis is
  on the Council. Lucan is a character who is not in the world.

    A  Who gets a page, and that nothing is sent once nothing changed.
    B  Claims: renamed, longer, new locks, given to somebody else, ended.
    C  The debt left on a claim is forgiven.
    D  A farm: named, ripened, cleared, given away.
    E  A gift over the limit waits, a yes hands it over, a no does not, and
       the Council's own goes through.
    F  Record: the whole staff log, and a character who is not in the world.
    G  Every hold's board: read, written and taken down.
    I  Progression: a rank down, work, a secondary, points and a perk.
    J  Contracts, the trade log and its flag, a look at somebody, a message.
    L  Pending, failed and reordered trade searches, and the same search refreshed.
    K  What the site answers late is not shown once the right to it ended.
    Z  No handler threw and no missing server method was called.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-staff-people-pages.js
*/
const fs = require('fs');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks(), yes = t.yes;
const BY_DOOR = require('../gamemode-tables/BUILDING_BY_DOOR.json');

const HOUSE = '165a8:Skyrim.esm', CELL = '3c:Skyrim.esm', DOOR_BASE = '1a6f4:Skyrim.esm';
const w = standIn.world({ name: 'staff-people', settings: { thornswoodDevs: [2000, 3000, 4000] } });
[[DOOR_BASE, 'DOOR'], ['15493:Thornswood-Content.esp', 'BOOK'], ['15494:Thornswood-Content.esp', 'KEYM'], ['154e0:Thornswood-Content.esp', 'KEYM'], ['15495:Thornswood-Content.esp', 'MISC']]
  .forEach(r => w.record(r[0], r[1]));
const DOOR = w.idOf(Object.keys(BY_DOOR).filter(d => BY_DOOR[d] === HOUSE).sort()[0]);
w.ref(DOOR, { base: DOOR_BASE, cell: CELL, pos: [0, 0, 0] });
const HULDA = w.person(0xff000801, { profileId: 1000, name: 'Hulda', town: 'whiterun', cell: CELL, pos: [40, 0, 0] });
const BRILL = w.person(0xff000802, { profileId: 2000, name: 'Brill', town: 'whiterun', cell: CELL, pos: [40, 40, 0] });
const JON = w.person(0xff000803, { profileId: 3000, name: 'Jon', town: 'whiterun', cell: CELL, pos: [80, 0, 0] });
const JORDIS = w.person(0xff000804, { profileId: 4000, name: 'Jordis', town: 'whiterun', cell: CELL, pos: [80, 40, 0] });
const LUCAN = w.person(0xff000805, { profileId: 5000, name: 'Lucan', town: 'riverwood', cell: CELL, pos: [90, 40, 0] });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[HULDA, BRILL, JON, JORDIS].forEach(w.arrive);
w.run(30000);
const policy = w.box().__thornswoodStaffPermissions, was = policy.council;
policy.council = pid => Number(pid) === 4000 || was(pid);
const P = () => w.box().__thornswoodProperty;
const view = a => w.row(a).thornswoodStaffPeople || null;
const send = (a, what) => { w.say(a, '/staffpage ' + encodeURIComponent(JSON.stringify(what))); return view(a); };
const last = a => { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; };
const logFile = () => w.box().__thornswoodStaff.recordFile();
const logged = () => fs.readFileSync(logFile(), 'utf8').trim().split('\n').map(JSON.parse);
const lastLog = () => logged().pop();

// ---------------------------------------------------------- A. who gets one --
send(HULDA, { do: 'open', page: 'claims', pick: {} });
yes('A1 somebody who is not staff is refused (' + last(HULDA) + ')', !view(HULDA) && /not yours to run/.test(last(HULDA)));
let v = send(BRILL, { do: 'open', page: 'claims', pick: { kind: 'property' } });
yes('A2 staff are sent the page', v && v.page === 'claims' && Array.isArray(v.data.rows) && v.data.rows.length === 0);
const at = v.at;
w.run(6000);
yes('A3 nothing more is sent while nothing changes', view(BRILL).at === at);
w.activate(DOOR, HULDA); w.say(HULDA, '/claim');
yes('A4 Hulda claims Breezehome (' + last(HULDA) + ')', (P().holderOf(HOUSE) || {}).by === 1000);
w.run(3000);
v = view(BRILL);
yes('A5 and the open page has it by itself', v.data.rows.length === 1 && v.data.rows[0].by === 'Hulda' && v.data.rows[0].hold === 'whiterun');
yes('A6 the pages staff may open are on their Office view, and nobody else has any',
    P().officeView(BRILL, 2000).pages.indexOf('claims') >= 0 && !(P().officeView(HULDA, 1000) || {}).pages);
send(BRILL, { do: 'nonsense' });
yes('A7 a change it does not know does nothing', w.faults.length === 0);

// ----------------------------------------------------------- B. the claims --
v = send(BRILL, { do: 'rename', kind: 'property', id: HOUSE, to: 'The Old House' });
yes('B1 renamed (' + (v.said || {}).text + ')', v.said.ok && P().nameOf(HOUSE) === 'The Old House' && /renamed Breezehome to The Old House/.test(last(HULDA)));
yes('B2 in the staff log with both names', lastLog().did === 'rename claim' && lastLog().who === 1000 && lastLog().by === 2000);
yes('B3 a name that is too long is refused', !send(BRILL, { do: 'rename', kind: 'property', id: HOUSE, to: 'x'.repeat(41) }).said.ok && P().nameOf(HOUSE) === 'The Old House');
const lapses = view(BRILL).data.rows[0].lapses;
v = send(BRILL, { do: 'days', id: HOUSE, n: 5 });
yes('B4 five more days', v.said.ok && v.data.rows[0].lapses === lapses + 5 * 86400000);
yes('B5 no days, or a year and more, is refused', !send(BRILL, { do: 'days', id: HOUSE, n: 0 }).said.ok && !send(BRILL, { do: 'days', id: HOUSE, n: 400 }).said.ok);
w.run(1000);
v = send(BRILL, { do: 'open', page: 'claims', pick: { kind: 'property', id: HOUSE } });
yes('B6 the one picked says who carries a key (' + JSON.stringify(v.data.more) + ')', v.data.more && Array.isArray(v.data.more.keys));
const keys = () => w.row(HULDA).inventory.entries.map(e => e.name || '').filter(n => /key/i.test(n));
const before = keys();
v = send(BRILL, { do: 'locks', id: HOUSE });
yes('B7 new locks, and the holder has a new master key (' + keys().join(' | ') + ')', v.said.ok && keys().length === before.length + 1 && /no. 2/.test(keys().join()));
yes('B8 unclaiming asks why', !send(BRILL, { do: 'unclaim', kind: 'property', id: HOUSE }).said.ok && !!P().holderOf(HOUSE));
v = send(BRILL, { do: 'assign', kind: 'property', id: HOUSE, to: 3000 });
yes('B9 given to Jon, with a deed (' + v.said.text + ')', v.said.ok && P().holderOf(HOUSE).by === 3000 &&
    w.row(JON).inventory.entries.some(e => /deed/i.test(e.name || '')));
yes('B10 Hulda is told, and Jon is a stranger to them (' + last(HULDA) + ')', /gave your claim on The Old House to a stranger\./.test(last(HULDA)));

// ------------------------------------------------------------- C. the rent --
w.say(BRILL, '/rent building ' + HOUSE + ' 50 it was free too long');
v = send(BRILL, { do: 'open', page: 'rents', pick: {} });
yes('C1 the rent is on Doors and rent', v.data.rows.length === 1 && v.data.rows[0].rent === 50 && v.data.rows[0].due > w.now());
P().holderOf(HOUSE).rent.since -= 8 * 86400000;
v = send(BRILL, { do: 'open', page: 'rents', pick: {} });
yes('C2 a week on Jon owes 50 (' + JSON.stringify(v.data.rows[0].owing) + ')', v.data.rows[0].owing.length === 1 && v.data.rows[0].owing[0].owed === 50);
v = send(BRILL, { do: 'evict', id: HOUSE, why: 'moved away' });
yes('C3 evicted with a reason he is told (' + last(JON) + ')', v.said.ok && !P().holderOf(HOUSE) && /Reason: moved away/.test(last(JON)));
yes('C4 and still owes it', v.data.rows.length === 1 && !v.data.rows[0].by && v.data.rows[0].owing[0].owed === 50);
v = send(BRILL, { do: 'forgive', id: HOUSE, pid: 3000, why: 'the roof fell in' });
yes('C5 forgiven, and the row is gone', v.said.ok && v.data.rows.length === 0 && /reason: the roof fell in/.test(lastLog().why));

// ------------------------------------------------------------- D. the farm --
const FARM = w.box().__thornswoodFarming, crop = 'bb952:Skyrim.esm';
w.record(crop, 'FLOR');
const PLOT = w.idOf('900001:Skyrim.esm') || 0x900001;
w.ref(PLOT, { base: crop, cell: CELL, pos: [20000, 20000, 0] });
w.box().__thornswoodFarmClaims['1000'] = { by: 1000, name: 'Hulda', at: w.now(), cell: CELL, x: 20000, y: 20000 };
w.row(PLOT).thornswoodPlot = { by: 1000, crop: crop, at: w.now(), ms: 3000000, step: 0 };
v = send(BRILL, { do: 'open', page: 'claims', pick: { kind: 'farms' } });
yes('D1 the farm and what is sown in it (' + JSON.stringify(v.data.rows) + ')', v.data.rows.length === 1 && v.data.rows[0].plots === 1 && v.data.rows[0].sown[0].left > 0 && !!v.data.rows[0].hold);
v = send(BRILL, { do: 'rename', kind: 'farms', id: 1000, to: 'Battle-Born Farm' });
yes('D2 named', v.said.ok && v.data.rows[0].label === 'Battle-Born Farm');
v = send(BRILL, { do: 'ripen', id: 1000, plot: PLOT });
yes('D3 ripe now', v.said.ok && v.data.rows[0].sown[0].left === 0);
v = send(BRILL, { do: 'clear', id: 1000, plot: PLOT });
yes('D4 cleared', v.said.ok && v.data.rows[0].sown.length === 0 && FARM.readPlot(PLOT) === null);
v = send(BRILL, { do: 'assign', kind: 'farms', id: 1000, to: 3000 });
yes('D5 given to Jon, name and all', v.said.ok && v.data.rows[0].pid === 3000 && v.data.rows[0].label === 'Battle-Born Farm');
v = send(BRILL, { do: 'unclaim', kind: 'farms', id: 3000, why: 'nobody works it' });
yes('D6 ended', v.said.ok && v.data.rows.length === 0);

// The staff log is read off the disk, so a page that shows it comes a moment later.
const wait = async ready => { for (let n = 0; n < 200 && !ready(); n++) { await new Promise(r => setTimeout(r, 10)); } return ready(); };
/* Sends a change and waits for its answer. */
// The page is also redrawn by itself when something on it changes, with nothing said, so a change waits for the view that answers it.
const ask = async (a, what) => { const was = (view(a) || {}).at; send(a, what); await wait(() => { const now = view(a) || {}; return now.at !== was && (what.do === 'open' || !!now.said); }); return view(a); };

(async function () {
// ------------------------------------------------------------- E. the gifts --
const GOLD = 15, gold = a => w.row(a).inventory.entries.filter(e => e.baseId === GOLD).reduce((n, e) => n + e.count, 0);
const G = w.box().__thornswoodStaffGifts;
const data = Buffer.alloc(8); data.writeUInt32LE(1, 0);
w.record('f:Skyrim.esm', 'MISC', { fields: [{ type: 'DATA', data: Array.from(data) }] });
yes('E1 gold is worth 1 (' + G.worth('f:Skyrim.esm') + ')', G.worth('f:Skyrim.esm') === 1);
v = (await ask(BRILL, { do: 'open', page: 'give', pick: {} }));
const had = gold(HULDA);
w.say(BRILL, '/craftstaff give 1000 1000 gold | lost in the river');
yes('E2 1,000 gold goes through (' + last(BRILL) + ')', gold(HULDA) === had + 1000 && /Reason: lost in the river/.test(last(HULDA)));
w.say(BRILL, '/craftstaff give 1000 1001 gold | lost in the lake');
yes('E3 1,001 waits (' + last(BRILL) + ')', gold(HULDA) === had + 1000 && /waits for a yes from the Council/.test(last(BRILL)));
yes('E4 the Council is told', /asks for a Council yes: 1001/.test(last(JORDIS)));
w.run(3000);
await wait(() => view(BRILL).data.waits.asks.length > 0);
const one = view(BRILL).data.waits.asks[0];
yes('E5 it is on the page with its reason', one && one.why === 'lost in the lake' && one.by === 'Brill' && one.here === true && view(BRILL).data.council === false);
yes('E6 Brill cannot say yes', !(await ask(BRILL, { do: 'yes', id: one.id })).said.ok && gold(HULDA) === had + 1000);
v = (await ask(JORDIS, { do: 'open', page: 'give', pick: {} }));
v = (await ask(JORDIS, { do: 'yes', id: one.id }));
yes('E7 the Council\'s yes hands it over once (' + v.said.text + ')', v.said.ok && gold(HULDA) === had + 2001 && !(await ask(JORDIS, { do: 'yes', id: one.id })).said.ok && gold(HULDA) === had + 2001);
yes('E8 both names are in the staff log', lastLog().did === 'craftgive' && lastLog().by === 4000 && /asked by Brill/.test(lastLog().why));
w.say(BRILL, '/give #1000 gold 5000');
yes('E9 /give at a person waits too (' + last(BRILL) + ')', gold(HULDA) === had + 2001 && G.view().asks.length === 1);
v = (await ask(JORDIS, { do: 'no', id: G.view().asks[0].id }));
yes('E10 a no gives nothing', v.said.ok && gold(HULDA) === had + 2001 && G.view().asks.length === 0 && lastLog().did === 'refuse gift');
w.say(JORDIS, '/give #1000 gold 5000');
yes('E11 the Council\'s own goes through', gold(HULDA) === had + 7001);
yes('E12 only the Council changes the limit', !(await ask(BRILL, { do: 'limit', n: 5 })).said.ok && (await ask(JORDIS, { do: 'limit', n: 200 })).said.ok && G.view().limit === 200);
w.say(BRILL, '/craftstaff give 1000 201 gold | again');
yes('E13 and it holds at once', gold(HULDA) === had + 7001 && G.view().asks.length === 1);

// ------------------------------------------------------------ F. the record --
v = await ask(BRILL, { do: 'open', page: 'record', pick: { days: 365, did: 'forgive rent' } });
yes('F1 the staff log, by what was done', v.page === 'record' && v.data.found === 1 && v.data.rows[0].who === 'Jon' && v.data.dids.indexOf('craftgive') >= 0);
v = await ask(BRILL, { do: 'open', page: 'record', pick: { days: 365, pid: 5000 } });
yes('F2 a character who is not in the world (' + JSON.stringify(v.data.person).slice(0, 90) + ')', v.data.person.name === 'Lucan' && v.data.person.on === false && Number.isFinite(v.data.person.data.deaths));
v = await ask(BRILL, { do: 'open', page: 'record', pick: { pid: 987654 } });
yes('F3 a number nobody has says so', /No character has the number 987654/.test(v.data.person.error));

v = await ask(BRILL, { do: 'open', page: 'online', pick: {} });
yes('F4 Online has where each stands (' + JSON.stringify(v.data.more[1000]) + ')', Object.keys(v.data.more).length === 4 && !!v.data.more[1000].where && v.data.more[1000].warns === 0);
w.say(BRILL, '/warn #1000 mind the cart');
w.run(3000);
await wait(() => view(BRILL).data.more[1000].warns === 1);
yes('F5 and a warning counts by itself', view(BRILL).data.more[1000].warns === 1);

// --------------------------------------------------------- G. the boards --
v = send(BRILL, { do: 'open', page: 'boards', pick: { hold: 'riften' } });
yes('G1 every hold has its board', v.data.rows.length === 10 && v.data.hold === 'riften');
const posts = v.data.wall.length;
v = send(BRILL, { do: 'post', hold: 'riften', from: 'Staff', title: 'The canal is shut', text: 'Until the bridge is mended.' });
yes('G2 staff write on one from anywhere (' + v.said.text + ')', v.said.ok && v.data.wall.length === posts + 1 && v.data.wall[0].title === 'The canal is shut');
const post = v.data.wall[0];
yes('G3 taking one down asks why', !send(BRILL, { do: 'takedown', hold: 'riften', n: post.n, at: post.at }).said.ok);
v = send(BRILL, { do: 'takedown', hold: 'riften', n: post.n, at: post.at, why: 'it is mended' });
yes('G4 and down it comes (' + v.said.text + ')', v.said.ok && v.data.wall.length === posts);
/* TP to it: in front of the board, looking at it, and near enough to click it, at all ten. */
const wrong = v.data.rows.filter(b => {
  const said = send(BRILL, { do: 'go', kind: 'board', id: b.hold, name: 'the board in ' + b.where }).said;
  const board = w.readPrivate('property.json').boards[b.hold], me = w.row(BRILL), off = board.pos.map((n, i) => n - me.pos[i]), far = Math.hypot(...off);
  const look = Math.atan2(off[0], off[1]) * 180 / Math.PI - me.angle[2];
  const entry = lastLog();
  return !(said.ok && me.worldOrCellDesc === board.cell && far > 60 && far < 200 && Math.abs(((look % 360) + 540) % 360 - 180) < 1 && JSON.stringify(entry).indexOf('the board in ' + b.where) >= 0);
}).map(b => b.hold);
yes('G5 TP to it puts staff in front of every board, facing it, with a line in the staff log' + wrong.map(h => ' ' + h).join(''), wrong.length === 0);
send(BRILL, { do: 'close' });
const closed = view(BRILL).at;
w.activate(DOOR, HULDA); w.say(HULDA, '/claim'); w.run(6000);
yes('H1 a page that was closed is sent nothing', view(BRILL).at === closed);

// ----------------------------------------------------- I. the progression --
policy.council = was;
const could = policy.allows; policy.allows = (pid, key, tier) => Number(pid) === 2000 || could(pid, key, tier);
w.say(BRILL, '/setclass gatherer for #1000'); w.say(BRILL, '/setprofession alchemist blightbrewer for #1000');
v = await ask(BRILL, { do: 'open', page: 'progression', pick: { pid: 1000 } });
const lane = key => view(BRILL).data.person.lanes.filter(l => l.key === key)[0];
yes('I1 her class and profession', v.data.may && v.data.person.cls === 'gatherer' && lane('gatherer').kind === 'class' && lane('blightbrewer').kind === 'profession' && lane('gatherer').need > 0);
w.say(BRILL, '/craftstaff raise 1000 gatherer'); w.run(3000);
yes('I2 a rank up shows by itself', lane('gatherer').rank === 'advanced');
const points = view(BRILL).data.person.points;
const progress = changes => ask(BRILL, { do: 'progress', pid: 1000, changes });
v = await progress([{ what: 'work', key: 'gatherer', n: 42 }, { what: 'points', n: 5 }]);
yes('I3 work and points at once (' + v.said.text + ')', v.said.ok && lane('gatherer').work === 42 && v.data.person.points === points + 5);
v = await progress([{ what: 'lower', key: 'gatherer' }]);
yes('I4 a rank down takes the point it gave', v.said.ok && lane('gatherer').rank === 'novice' && v.data.person.points === points + 4);
yes('I5 and says so to both, and in the staff log', /rank in Gatherer from Advanced to Novice/.test(last(HULDA)) && lastLog().did === 'change progression' && lastLog().who === 1000);
const skill = v.data.person.tree[0].key, cap = v.data.person.cap;
v = await progress([{ what: 'skill', key: skill, n: cap }]);
yes('I6 a skill filled gives its perk', v.said.ok && v.data.person.perks.some(p => p.skill === skill && p.has));
yes('I7 more than fills it is refused', !(await progress([{ what: 'skill', key: skill, n: cap + 1 }])).said.ok);
const other = v.data.person.secondaries[0].key;
v = await progress([{ what: 'teach', key: other }]);
yes('I8 a secondary (' + v.said.text + ')', v.said.ok && lane(other).kind === 'secondary' && lane(other).rank === 'novice');
yes('I9 nobody changes themselves', !(await ask(BRILL, { do: 'progress', pid: 2000, changes: [{ what: 'points', n: 5 }] })).said.ok);

// ------------------------------------- J. contracts, trades, and a look --
w.say(HULDA, '/contract offer Jon :: Ten draughts by Fredas.');
v = await ask(BRILL, { do: 'open', page: 'contracts', pick: {} });
yes('J1 a contract nobody has signed yet is there (' + JSON.stringify(v.data.rows).slice(0, 120) + ')', v.data.rows.length === 1 && v.data.rows[0].fromPid === 1000 && v.data.rows[0].toPid === 3000 && !v.data.rows[0].signedAt);
const S = w.box().__thornswoodStaff, site = S.tradeLogCall, calls = [];
S.tradeLogCall = (row, done) => { calls.push(row); done(true, { rows: [{ at: w.now(), kind: 'trade', gold: 5 }], more: false }); };
v = await ask(BRILL, { do: 'open', page: 'trades', pick: { kind: 'trade', days: 7, q: 'Hulda' } });
yes('J2 the trade log is asked for as it was picked', calls.length === 1 && calls[0].byProfileId === 2000 && calls[0].kind === 'trade' && calls[0].days === 7 && calls[0].q === 'Hulda' && v.data.rows.length === 1 && v.data.flag === 1000);
const now = pick => w.box().__thornswoodStaffPeople.command([encodeURIComponent(JSON.stringify({ do: 'open', page: 'trades', pick: pick }))], 2000, BRILL, 'Brill');
w.run(2000); calls.length = 0; now({ kind: 'sale' }); now({ kind: 'drop' });
yes('J3 the site is asked once a second at most', calls.length === 1 && view(BRILL).data.rows === null);
w.run(3000);
yes('J4 and what was picked last is what comes', calls.length === 2 && calls[1].kind === 'drop' && view(BRILL).data.rows.length === 1);
v = await ask(BRILL, { do: 'flag', n: 300 });
S.tradeLogCall = site;
yes('J5 the flag is changed and kept (' + v.said.text + ')', v.said.ok && w.box().__thornswoodLedger.flagFrom() === 300 && lastLog().did === 'settings');
w.box().__thornswoodCharacter.recordActivity(HULDA, 'fish', 3);
v = await ask(BRILL, { do: 'open', page: 'record', pick: { days: 365, pid: 1000 } });
yes('J9 the record of somebody in the world, what they did in it with it', v.data.person.pid === 1000 && v.data.person.data.fish === 3 && v.data.rows.length > 0);
yes('J10 only its owner is sent a page', w.propertyDefinition('thornswoodStaffPeople').isVisibleByOwner === true && w.propertyDefinition('thornswoodStaffPeople').isVisibleByNeighbors === false);
{
  // A site read finishes after the command returned. The server pushes the page both times (#10786).
  const pending = [], data = () => view(BRILL).data;
  const reply = gold => ({ rows: [{ kind: 'sale', gold }], more: true });
  const first = { kind: 'sale', q: 'Hulda', search: 1 };
  const second = { kind: 'sale', q: 'Jon', search: 2 };
  const again = { kind: 'sale', q: 'Hulda', search: 3 };
  S.tradeLogCall = (request, done) => pending.push({ request, done });
  now(first);
  pending.shift().done(true, reply(31));
  w.run(1100);
  now(second);
  yes('L1 a new search has no rows or more marker from the last result while the site reads',
      pending.length === 1 && pending[0].request.q === 'Jon' && data().rows === null && !data().more && !data().error);
  pending.shift().done(false, 'second search refused');
  yes('L2 a failure belongs to the current search', /second search refused/.test(data().error) && !data().rows.length);
  w.run(1100);
  now(again);
  yes('L3 a new request clears the previous failure immediately', pending.length === 1 && !data().error && data().rows === null);
  pending.shift().done(true, reply(42));
  now(again);
  yes('L4 the same search keeps its result without a second read', !pending.length && data().rows[0].gold === 42);
  w.run(7100);
  yes('L5 a periodic refresh of the same search keeps the table in place', pending.length === 1 && data().rows[0].gold === 42);
  now({ q: 'Lucan', search: 4 });
  pending.shift().done(false, 'late failure');
  yes('L6 an old refresh cannot put an error on new filters', !data().error && data().rows === null);
  w.run(2100);
  const abandoned = pending.shift();
  send(BRILL, { do: 'close' });
  now({ q: 'Lucan', search: 5 });
  pending.shift().done(true, reply(54));
  abandoned.done(true, reply(13));
  yes('L7 a closed search cannot replace the newer answer after reopening', data().rows[0].gold === 54 && view(BRILL).pick.search === 5);
  send(BRILL, { do: 'close' });
  S.tradeLogCall = null;
  now({ q: 'Jon', search: 6 });
  yes('L8 the current search hears when no ledger service is available', /not running/.test(data().error));
  send(BRILL, { do: 'close' });
  S.tradeLogCall = site;
}
{
  // The site's answer comes after the right to it has ended, then after somebody else is on that actor.
  const trades = S.tradeLogCall, reports = S.reportCall, allows = policy.allows, row = w.row(BRILL);
  let late = [];
  const secret = { rows: [{ at: w.now(), kind: 'sale', gold: 777 }], more: false };
  const lastSent = () => JSON.stringify(view(BRILL) || null);
  S.tradeLogCall = (_row, done) => { late.push(done); }; S.reportCall = (_row, done) => { late.push(done); };
  const fresh = () => { send(BRILL, { do: 'close' }); late = []; };
  fresh(); now({ kind: 'sale' }); policy.allows = (pid, key, tier) => key !== 'trade' && allows.call(policy, pid, key, tier);
  late.forEach(done => done(true, secret));
  yes('K1 a trade log answer that comes after the right ended is not shown (' + lastSent().slice(0, 90) + ')', late.length === 1 && !/777/.test(lastSent()) && /may not open/.test(lastSent()));
  policy.allows = allows; fresh(); now({ kind: 'take' }); row.profileId = 6000;
  late.forEach(done => done(true, secret));
  yes('K2 nor to somebody else on the same actor', late.length === 1 && !/777/.test(lastSent()));
  row.profileId = 2000; fresh();
  send(BRILL, { do: 'open', page: 'reports', pick: {} }); policy.allows = (pid, key, tier) => key !== 'reports' && allows.call(policy, pid, key, tier);
  late.forEach(done => done(true, { rows: [{ id: 'iabc1', title: 'private evidence' }] }));
  yes('K3 and a report is held to the same', late.length === 1 && !/private evidence/.test(lastSent()));
  policy.allows = allows; S.tradeLogCall = trades; S.reportCall = reports;
  const asked = []; S.reportCall = r => { asked.push(r); };
  send(HULDA, { do: 'open', page: 'reports', pick: {} }); send(HULDA, { do: 'report', act: 'detail', id: 'iabc1' });
  send(HULDA, { do: 'open', page: 'record', pick: { days: 365, pid: 2000 } });
  yes('K4 somebody who is not staff never reaches the site, and is sent nobody\'s record', asked.length === 0 && !(view(HULDA) || { data: {} }).data.rows);
  S.reportCall = reports;
}
{
  const reports = S.reportCall;
  const rows = Array.from({length: 25}, (_, i) => ({id: 'iclosed' + i, state: 'closed', targetProfile: 1000}));
  rows.push({id: 'iolderopen', state: 'new', targetProfile: 1000}, {id: 'ioldertaken', state: 'taken', targetProfile: 1000});
  S.reportCall = (_request, done) => done(true, {rows});
  send(BRILL, { do: 'close' });
  const reportsPage = await ask(BRILL, { do: 'open', page: 'reports', pick: {} });
  yes('Reports keeps active rows after 25 closed rows from the site', reportsPage.data.rows.slice(-2).map(r => r.id).join(',') === 'iolderopen,ioldertaken');
  const onlinePage = await ask(BRILL, { do: 'open', page: 'online', pick: {} });
  yes('Online counts open and taken reports for the character, but not closed reports', onlinePage.data.more[1000].reports === 2);
  send(BRILL, { do: 'close' });
  S.reportCall = reports;
}
v = await ask(BRILL, { do: 'open', page: 'online', pick: { pid: 1000, look: 'inspect' } });
yes('J6 how somebody is', v.data.look.pid === 1000 && v.data.look.cls === 'Gatherer' && v.data.look.prof === 'Alchemist');
v = await ask(BRILL, { do: 'open', page: 'online', pick: { pid: 1000, look: 'pack' } });
yes('J7 and what they carry', v.data.look.items.some(x => /gold/i.test(x.name) || x.count > 1000));
v = await ask(BRILL, { do: 'message', pid: 1000, text: 'come to the gate' });
yes('J8 a message reaches them', v.said.ok && /Message from staff, Brill: come to the gate/.test(last(HULDA)));
send(BRILL, { do: 'close' });
yes('Z the gamemode stayed loaded and no handler threw (' + w.faults.slice(0, 3).join(' | ') + ')', w.loaded() && w.faults.length === 0);
t.done(w);
})();
