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
w.record(BOARD, 'ACTI'); w.record(BOX, 'CONT');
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

yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
t.done(w);
