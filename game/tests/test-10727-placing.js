'use strict';
/*
  test-10727-placing.js

  Scenario: systems/noticeboards.md

  #10727. On Dev on 28 Dec a notice board that was told to turn slid to its
  mover's feet and faced somewhere else: it was put where they stood, and its
  turn was counted from the way they looked. Now it is carried to where it is
  put down.

  The whole gamemode runs over the stand-in server, with what the server
  writes handed to the plugin's own placing code (thornswood-front.js) over a
  game that records what it is asked, and the plugin's lines sent back.

    A  Windhelm's Court picks its board up at the board: the board stands
       where it did, and their game is handed the board and its box at the
       angle they have.
    B  The plugin shuts the panel, holds the four controls the keys are of,
       draws both at the aim and hides the ones that stand. Walking about and
       looking round turn nothing; a tap of Q or E is 5 degrees, held is 90 a
       second.
    C  A click puts the board and its box down exactly there, whichever way
       they look, and the plugin lets go of the controls.
    D  Escape leaves the board where it was.
    E  Too far from them, or no number: refused, and still in their hands.
    F  Somebody who holds no office of the hold cannot pick it up; staff can,
       with a reason, and are on the staff record once it is put down.
    G  A place the server knows nothing of (it restarted) is let go of, and so
       is one in a game too old to draw it.
    I  Staff on Dev send that board's place to the live server: what the game
       asks the site, what it tells them, and what the live server does with
       it: its own check of who asked, its own record, no other thing moved.
    J  The same on Dev: the button, the ask and the answer.
    H  The panel: one press for the Court, a reason first for staff, no button
       for anybody else.

  Read only, apart from its temp folders, which it removes.

      node game/tests/test-10727-placing.js
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standIn = require('../../tests/stand-in-server.js');
const makePage = require('../../tests/fixtures/panel-page.js');
const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');
const t = standIn.checks(), yes = t.yes;

const CITY = '1691d:Skyrim.esm', SPOT = [134265.1, 35842.3, -12397.5];
const BOARD = '593b:Thornswood-Content.esp', BOX = '154d0:Thornswood-Content.esp';
const START = Date.UTC(2026, 11, 28, 16, 0, 0);
const by = (x, y, z) => [SPOT[0] + x, SPOT[1] + y, SPOT[2] + (z || 0)];
const w = standIn.world({
  name: 'placing', start: START,
  files: { 'private/allowed.json': {
    profiles: [1000, 1001], accounts: { 1000: 'acct-brenna', 1001: 'acct-aldis' }, offices: { 1000: { court: ['windhelm'] } }
  } }
});
const ROOM = '1677a:Skyrim.esm';
w.record(BOARD, 'ACTI'); w.record(BOX, 'CONT'); w.record(CITY, 'WRLD'); w.record('3c:Skyrim.esm', 'WRLD'); w.record(ROOM, 'CELL');
w.ref(w.idOf('23592:Skyrim.esm'), { base: '1a2b3:Skyrim.esm', cell: CITY, pos: by(876, 0) });
const BRENNA = w.person(0xff000800, { profileId: 1000, name: 'Brenna', town: 'windhelm', cell: CITY, pos: by(100, 0) });
const ALDIS = w.person(0xff000801, { profileId: 1001, name: 'Aldis', town: 'windhelm', cell: CITY, pos: by(-100, 50) });
yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
[BRENNA, ALDIS].forEach(w.arrive);
w.run(30000);
w.say(BRENNA, '/office hold court windhelm'); w.run(1000);

const board = () => w.box().__thornswoodProperty.boards().windhelm;
const near = (a, b, e) => a.every((v, i) => Math.abs(v - b[i]) <= (e || 0.011));
const at = (ref) => ({ pos: w.prop(ref, 'pos'), turn: w.prop(ref, 'angle')[2] });
const told = (a, line) => { const n = w.heard(a).length; w.say(a, line); w.run(200); return w.heardSince(a, n).join(' '); };

/* The plugin's placing code, over a game that says what it is asked. */
const front = read('game/plugins/thornswood-front.js');
const cut = (from, to) => { const a = front.indexOf(from), b = front.indexOf(to, a); if (a < 0 || b < 0) { throw new Error('not in the front: ' + from); } return front.slice(a, b); };
function game(who, old) {
  const g = { calls: [], ended: [], controls: [], page: '', aim: by(300, 0), dead: false, claims: {}, tick: null };
  g.sp = {
    storage: { thornswoodControlsHeld: { fighting: 'cuffs' } },
    Game: { getPlayer: () => ({ isDead: () => g.dead }), disablePlayerControls: (...a) => g.controls.push(['off'].concat(a)), enablePlayerControls: (...a) => g.controls.push(['on'].concat(a)) },
    on: (name, fn) => { g.tick = fn; }
  };
  if (!old) {
    g.sp.updatePlacement = (session, parts, angle, reach, hidden) => { g.calls.push({ session, parts, angle, reach, hidden }); return { then: (ok) => ok({ status: 'preview', position: g.aim.slice() }) }; };
    g.sp.endPlacement = (session) => g.ended.push(session);
  }
  g.T = { js: (s) => { g.page = s; return true; } };
  const box = vm.createContext({
    sp: g.sp, T: g.T, claims: g.claims, guard: (n, f) => f, say: () => {}, ESC: 1, PIECE_CSS: '', WORLD_WINDOWS: { board: 'thornswoodBoard' },
    CONTROLS: ['movement', 'fighting', 'camera', 'looking', 'sneaking', 'menus', 'activate', 'journal'].map((c) => [c]),
    anyClaim: () => Object.values(g.claims).some(Boolean), closeWindows: (names) => { g.closed = names; names.forEach((n) => { g.claims[n] = false; }); },
    tellServer: (line) => { w.say(who, line); w.run(200); }, designerBase: (d) => (d === BOARD ? 11 : 22),
    localRef: (id) => ({ getFormID: () => id + 1 }), plainWords: String, lockRow: (k, words) => '[' + k + '] ' + words
  });
  vm.runInContext(cut('  /* Rows of keys on the page under this id', '  function drawPiece(now)') +
    cut('  const PLACE_LEFT', '  /* The cell you stand in, so walking into another') + '\nthis.key = placingKey;', box);
  // The property's own script, as the client runs it each frame.
  const state = {}, script = new vm.Script(w.propertyDefinition('thornswoodPlacing').updateOwner);
  g.frame = () => { script.runInContext(vm.createContext({ ctx: { value: w.prop(who, 'thornswoodPlacing'), state, sp: g.sp }, Thornswood: g.T })); g.tick(); };
  g.tap = (code) => { box.key({ code, isDown: true, heldDuration: 0 }); box.key({ code, isUp: true }); };
  g.hold = (code, s) => { box.key({ code, isDown: true, heldDuration: 0 }); for (let h = 0.05; h <= s + 0.001; h += 0.05) { box.key({ code, isHeld: true, heldDuration: h }); } };
  g.takes = (code) => box.key({ code, isDown: true, heldDuration: 0 });
  g.last = () => g.calls[g.calls.length - 1];
  return g;
}

// ------------------------------------------------------------ A. picked up
const first = at(board().ref), turn = first.turn;
const g = game(BRENNA);
g.claims.board = true;
g.frame();
yes('A0 with nothing in hand the plugin asks the game for nothing and takes no key', !g.calls.length && !g.controls.length && !g.takes(16));
yes('A1 the Court picks it up, with nothing said', told(BRENNA, '/board move') === '');
const thing = w.prop(BRENNA, 'thornswoodPlacing');
yes('A2 their game is handed the board and its box, at the angle they have', !!thing && thing.parts.map((p) => p.base).join() === [BOARD, BOX].join() &&
    Math.abs(thing.angle - turn) < 0.01 && thing.hide.join() === [board().ref, board().boxRef].join());
yes('A3 and the board has not moved', near(at(board().ref).pos, first.pos));

// ------------------------------------------------------------- B. carried
g.frame();
yes('B1 the panel is shut', g.closed.join() === 'board');
yes('B2 fighting, the menus, activate and the journal are held off, and nothing else', g.controls.length === 1 &&
    g.controls[0].join() === 'off,false,true,false,false,false,true,true,true,0' && g.sp.storage.thornswoodControlsHeld.fighting === 'cuffs,placing');
yes('B3 both are drawn and the ones that stand are hidden', g.last().parts.map((p) => p.baseId).join() === '11,22' && near(g.last().parts[1].offset, [-134.52, 4, 80]) &&
    g.last().hidden.join() === [board().ref + 1, board().boxRef + 1].join() && Math.abs(g.last().angle - turn) < 0.01);
yes('B4 the keys are on the screen', /\[Left click\] Put it here.*\[Q\].*\[E\].*\[Esc\] Leave it where it was/.test(g.page));
w.moveTo(BRENNA, CITY, by(200, 60)); w.row(BRENNA).angle = [0, 0, 77]; g.frame();
yes('B5 walking and looking round turn nothing', Math.abs(g.last().angle - turn) < 0.01);
const from = g.last().angle, turned = () => { g.frame(); return ((g.last().angle - from) % 360 + 540) % 360 - 180; };
g.tap(18); yes('B6 a tap of E turns it 5 degrees clockwise', near([turned()], [5]));
g.tap(16); g.tap(16); yes('B7 and of Q the other way', near([turned()], [-5]));
g.hold(18, 1.25); yes('B8 held for a second and a quarter it turns 5 and then 90 (' + turned() + ')', near([turned()], [90]));
g.claims.chat = true; yes('B9 while they type the keys are the chat\'s', !g.takes(16)); g.claims.chat = false;

// ------------------------------------------------------------ C. put down
g.aim = by(260, 90, -12); g.frame();
g.tap(256);
const now = at(board().ref), want = (turn + 90) % 360;
yes('C1 the board stands where it was drawn (' + now.pos.map(Math.round) + ')', near(now.pos, by(260, 90, -12)));
yes('C2 turned as it was drawn, not as they look (' + now.turn + ')', near([now.turn], [want]));
const off = w.box().__thornswoodProperty.boxOffset(want);
yes('C3 and its box on it', near(at(board().boxRef).pos, by(260 + off[0], 90 + off[1], -12 + off[2])) && near([at(board().boxRef).turn], [want]));
yes('C4 the register keeps it', near(w.readPrivate('property.json').boards.windhelm.pos, by(260, 90, -12)) && board().placedBy === 'Brenna');
g.frame(); g.frame();
yes('C5 the drawing ends, the controls come back but the one the cuffs hold, and the rows go', g.ended.length === 1 && g.controls.length === 2 &&
    g.controls[1].join() === 'on,false,false,false,false,false,true,true,true,0' && g.sp.storage.thornswoodControlsHeld.fighting === 'cuffs' && /display="none"/.test(g.page) && !g.takes(256));

// -------------------------------------------------------------- D. Escape
told(BRENNA, '/board move'); g.aim = by(0, 0); g.frame(); g.tap(1); g.frame();
yes('D1 Escape leaves it where it was', near(at(board().ref).pos, now.pos) && !w.prop(BRENNA, 'thornswoodPlacing') && g.ended.length === 2);

// ------------------------------------------------------------- E. refused
told(BRENNA, '/board move'); g.frame();
const id = () => (w.prop(BRENNA, 'thornswoodPlacing') || {}).id;
let said = told(BRENNA, '/place-v1 put ' + id() + ' ' + by(2000, 0).join(' ') + ' 0');
yes('E1 too far from them (' + said + ')', said === 'That is too far from you.' && !!id());
said = told(BRENNA, '/place-v1 put ' + id() + ' NaN 0 0 0') + told(BRENNA, '/place-v1 put ' + id() + ' 1 2 3');
yes('E2 or no place at all', said === 'That is not a place.That is not a place.' && !!id());
yes('E3 and nothing moved', near(at(board().ref).pos, now.pos));
g.aim = by(240, 60); g.frame(); g.tap(256); g.frame();
yes('E4 still in their hands, it can be put down', near(at(board().ref).pos, by(240, 60)) && !id());
told(BRENNA, '/board move'); g.frame(); g.dead = true; g.frame(); g.frame();
yes('E5 and dying lets go of it', !id() && near(at(board().ref).pos, by(240, 60)));

// ---------------------------------------------------------------- F. who
w.moveTo(ALDIS, CITY, by(200, 60));
said = told(ALDIS, '/board move');
yes('F1 somebody of no office does not (' + said + ')', /Its Court, its Steward or its Jarl moves it\./.test(said) && !w.prop(ALDIS, 'thornswoodPlacing'));
w.box().__thornswoodStaffPermissions.allows = (pid) => pid === 1001;
const log = () => { try { return fs.readFileSync(path.join(w.dir, 'for-bot', 'moderation.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.did === 'boardmove'); } catch (e) { return []; } };
w.box().__thornswoodStaff.unproven = () => '';
said = told(ALDIS, '/board move');
yes('F2 staff say why first (' + said + ')', /reason/.test(said) && !w.prop(ALDIS, 'thornswoodPlacing'));
told(ALDIS, '/board move it blocked the door');
const s = game(ALDIS); s.aim = by(180, 20); s.frame();
yes('F3 then carry it, with nothing on the staff record yet', !!w.prop(ALDIS, 'thornswoodPlacing') && log().length === 0);
s.tap(256);
yes('F4 and it is once it is put down', near(at(board().ref).pos, by(180, 20)) && log().length === 1 && /it blocked the door/.test(log()[0].why) && board().placedBy === 'staff');

// ----------------------------------------------------------- G. let go of
w.moveTo(BRENNA, CITY, by(200, 60));
told(BRENNA, '/board move');
const o = game(BRENNA, true);
const before = w.heard(BRENNA).length; o.frame();
yes('G1 a game too old to draw it says so and lets go', /Restart it from the launcher/.test(w.heardSince(BRENNA, before).join(' ')) && !id());
told(BRENNA, '/board move'); const held = id();
w.restart(); [BRENNA, ALDIS].forEach(w.arrive); w.run(30000);
w.mp().set(BRENNA, 'thornswoodPlacing', { id: held, at: 1 });
told(BRENNA, '/place-v1 stop ' + held);
yes('G2 what the server knows nothing of is let go of', !id() && near(at(board().ref).pos, by(180, 20)));

// -------------------------------------------------------------- H. the panel
function panel(extra) {
  const p = makePage();
  ['kit', 'bridge', 'board'].forEach((n) => p.run(n, read('game/ui/thornswood-' + n + '.js')));
  p.win.thornswoodBoard.open();
  p.win.thornswoodBoard.setData({ me: 7, board: Object.assign({ here: true, hold: 'whiterun', where: 'Whiterun', x: 0, y: 0, z: 0, wall: [], jobs: [], posted: [], dests: [], fees: {},
    letterTo: [], pack: [], submit: [], takings: [], road: [], arrivals: [], mover: '' }, extra), boardSubmissions: { owner: { profileId: 7, actorDesc: 'one', runtime: '1' }, results: [] } });
  p.press = (q) => { const e = p.doc.querySelector(q); if (e) { e.click(); } return !!e; };
  return p;
}
const MOVE = '[data-do="moveboard"]', SHEET = '[data-section="move"]';
let p = panel({ court: true, mover: 'office' });
yes('H1 the Court moves it in one press', !p.doc.querySelector(SHEET) && p.press(MOVE) && p.sent.join() === '/board move');
p = panel({ staff: true, mover: 'staff' });
yes('H2 staff say why', p.press(SHEET) && p.press(MOVE) && p.sent.length === 0 && /Give a reason/.test(p.doc.getElementById('ts-board-said').textContent));
p.doc.getElementById('ts-board-move-reason').value = 'in the way'; p.press(MOVE);
yes('H3 and then it is in their hands', p.sent.join() === '/board move in the way');
p = panel({ guard: true });
yes('H4 nobody else has the button', !p.doc.querySelector(SHEET) && !p.doc.querySelector(MOVE));

const LIVE = '[data-section="live"]', SEND = '[data-do="liveboard"]';
p = panel({ staff: true, mover: 'office', live: true, where: 'Whiterun' });
yes('H5 staff on Dev have a second button, which says what it does', p.press(LIVE) && /Whiterun's board on the live server moves to exactly where this one stands/.test(p.doc.body.textContent));
yes('H6 and asks why', p.press(SEND) && p.sent.length === 0 && /Give a reason/.test(p.doc.getElementById('ts-board-said').textContent));
p.doc.getElementById('ts-board-live-reason').value = 'it stood in the road'; p.press(SEND);
yes('H7 and sends it', p.sent.join() === '/board live it stood in the road');
p = panel({ court: true, steward: true, mover: 'office', live: false });
yes('H8 a Court has no such button', !p.doc.querySelector(LIVE));

// ------------------------------------------------- I. the live server's own
said = told(ALDIS, '/board live why not');
yes('I1 the live server sends nothing anywhere (' + said + ')', /Only staff on the Dev server/.test(said));
{
  const G = w.box(), LV = G.__thornswoodStaffLive, STAFF = '588888888888888888', NOBODY = '544444444444444444';
  G.__thornswoodStaffPermissions.siteActive = () => true;
  G.__thornswoodStaffPermissions.siteAllows = (account, key) => account === STAFF && key === 'claims';
  let n = 0;
  const ask = (board, by, why) => LV.doAsk({ id: 'b' + (++n), act: 'board', byId: by || STAFF, byName: 'Lore', byRank: 'staff', why: why === undefined ? 'it stood in the road' : why, board });
  const was = board(), wasAt = at(was.ref), logged = log().length, to = [was.pos[0] + 700, was.pos[1] - 300, was.pos[2] + 5];
  const good = { hold: 'windhelm', cell: CITY, pos: to, facing: 90 };
  yes('I2 somebody the live server does not list as staff is refused by it', ask(good, NOBODY).ok === false);
  yes('I3 so is a hold with no board, a place it does not have, or no numbers',
    [{ ...good, hold: 'nowhere' }, { ...good, cell: 'abc:NotHere.esp' }, { ...good, pos: [1, 2] }, { ...good, facing: 'east' }, undefined].every((b) => ask(b).ok === false) && ask(good, STAFF, '').ok === false);
  const far = ask({ ...good, cell: ROOM });
  yes('I4 and a room it has nothing in to put a board beside (' + far.said + ')', !far.ok && /Move it at the board itself/.test(far.said));
  yes('I5 none of which moved it or was written down', near(at(board().ref).pos, wasAt.pos) && log().length === logged);
  const others = JSON.stringify(Object.entries(w.box().__thornswoodProperty.boards()).filter((e) => e[0] !== 'windhelm'));
  const done = ask(good), box = at(board().boxRef);
  yes('I6 staff move it to that place, that way round (' + done.said + ')', done.ok && near(at(board().ref).pos, to) && Math.abs(at(board().ref).turn - 270) < 0.01);
  yes('I7 its box with it, and no other board', near(box.pos, [to[0] - 4, to[1] - 134.52, to[2] + 80], 1) && JSON.stringify(Object.entries(w.box().__thornswoodProperty.boards()).filter((e) => e[0] !== 'windhelm')) === others);
  const row = log().at(-1);
  yes('I8 and the live server\'s staff record says who and why', log().length === logged + 1 && row.byName === 'Lore' && row.byId === STAFF && row.from === 'site' && /it stood in the road/.test(row.why));
  const standing = (ref) => { try { return w.mp().get(ref, 'baseDesc') === BOARD; } catch (e) { return false; } };
  const old = board().ref, tam = ask({ ...good, cell: '3c:Skyrim.esm', pos: [1000, 2000, 30] });
  yes('I9 out of the city to open country it is a new board, and the old one is gone', tam.ok && board().ref !== old && near(at(board().ref).pos, [1000, 2000, 30]) && !standing(old));
}

// ------------------------------------------------------ J. the Dev server
{
  const d = standIn.world({ name: 'placing-dev', start: START, settings: { thornswoodServer: 'dev' }, files: { 'private/allowed.json': {
    profiles: [1000, 1001], accounts: { 1000: 'acct-brenna', 1001: 'acct-aldis' }, offices: { 1000: { court: ['windhelm'] } } } } });
  d.record(BOARD, 'ACTI'); d.record(BOX, 'CONT');
  d.ref(d.idOf('23592:Skyrim.esm'), { base: '1a2b3:Skyrim.esm', cell: CITY, pos: by(876, 0) });
  const C = d.person(0xff000800, { profileId: 1000, name: 'Brenna', town: 'windhelm', cell: CITY, pos: by(100, 0) });
  const S = d.person(0xff000801, { profileId: 1001, name: 'Aldis', town: 'windhelm', cell: CITY, pos: by(-100, 50) });
  yes('J0 the gamemode loads as Dev', d.boot());
  [C, S].forEach(d.arrive); d.run(30000);
  const G = d.box(), calls = [], P = G.__thornswoodProperty, B = P.boards().windhelm;
  G.__thornswoodStaffPermissions.allows = (pid) => pid === 1001;
  G.__thornswoodStaff.unproven = () => '';
  let answers = [];
  G.__thornswoodStaff.boardCall = (row, done) => { calls.push(row); const a = answers.shift(); done(...a); };
  const says = (who, line, ms) => { const n = d.heard(who).length; d.say(who, line); d.run(ms || 200); return d.heardSince(who, n).join(' '); };
  yes('J1 staff see the button there and the Court does not', P.boardPanel(S, 1001).live === true && P.boardPanel(C, 1000).live === false);
  yes('J2 the Court cannot send it by hand either', /Only staff/.test(says(C, '/board live please')) && !calls.length);
  yes('J3 staff say why', /reason/.test(says(S, '/board live')) && !calls.length);
  answers = [[true, { id: 'x1', state: 'waiting' }], [true, { id: 'x1', state: 'waiting' }], [true, { id: 'x1', state: 'done', said: 'Windhelm\'s board stands there now.' }]];
  const end = says(S, '/board live it stood in the road', 6000);
  yes('J4 the ask is which board, where, which way it faces and why, and nothing else', JSON.stringify(calls[0]) === JSON.stringify({ byProfileId: 1001, act: 'place', hold: 'windhelm', cell: B.cell, pos: B.pos, facing: calls[0].facing, why: 'it stood in the road' }) && Number.isFinite(calls[0].facing));
  yes('J5 it asks how that went until it has an answer, and says it once (' + end + ')', calls.length === 3 && calls[2].act === 'status' && calls[2].id === 'x1' && end === 'The live server: Windhelm\'s board stands there now.');
  answers = [[false, 'the site answered 403', { error: 'You are not staff who may do that on both servers.' }]];
  const refused = says(S, '/board live again', 6000);
  yes('J6 a refusal is said and not asked again (' + refused + ')', calls.length === 4 && /not staff who may do that on both servers/.test(refused));
  yes('J7 nothing threw there', d.faults.length === 0 && d.threw.length === 0);
}

yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
t.done(w);
