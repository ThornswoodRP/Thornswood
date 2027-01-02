// test-1627-board-panel.js
//
// #1627. Reading a board and your own jobs are a panel, not /board and /jobs,
// and nobody is told to type the lines the board panel sends. Patrick, 4 Oct:
// "no more commands for things [people] do, only for dev and staff commands;
// everything else takes buttons and GUI".
//
// #10715. A board is read standing at it, by everybody (Patrick, 28 Dec): no
// line and nothing the server sends has another town's papers. Staff read and
// write on every board from Notice boards under Staff, and the jobs somebody
// took are on Quests in the Esc menu, from every town. The board panel shows
// them too, with Hand it back on the rows of the board you stand at, and the
// line that counts the older ones.
//
// Done when: nobody types anything to read a board or
// their own jobs, or to post, take, take down or hand back a job; the words
// are gone from the list named to everybody, the /help topics and the pages;
// and the server's own answers stop telling people to type one.
//
// The real functions, lifted out of the property block in game/gamemode.js
// and run over a pretend engine. Read only.
'use strict';
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').split(CR).join(''); };
const gm = process.env.GM ? fs.readFileSync(process.env.GM, 'utf8').split(CR).join('') : read('game/gamemode.js');
const helpTopic = require('../../tests/fixtures/help-topics.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function attempt(what, f) {
  try { f(); } catch (e) { yes(what + ' threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e), false); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}
/* Code with its comments taken out, so a word in a comment is not a word said to anybody. */
function code(src) {
  return String(src || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1 ');
}

// The board words this issue takes out of everybody's sight.
const BOARD_WORDS = ['/board', '/jobs', '/notice', '/job', '/take', '/unpin', '/dropjob'];
const NAMES_A_WORD = /\/(board|jobs|notice|job|take|unpin|dropjob)\b/;

const prop = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
const social = slice(gm, '// ==== thornswood social:', '// ==== end thornswood social ====');
const chat = slice(gm, '// ==== thornswood chat commands ====', '// ==== end thornswood chat commands ====');
const character = slice(gm, '// ==== thornswood character ====', '// ==== end thornswood character ====');
yes('the property, social, chat and character blocks are in the gamemode', !!prop && !!social && !!chat && !!character);
if (!prop || !social || !chat || !character) { done(); return; }

/* One function out of the property block, by name, once. */
function fn(name) {
  const head = '\n  function ' + name + '(';
  const a = prop.indexOf(head);
  if (a < 0 || prop.indexOf(head, a + 1) >= 0) { return null; }
  const b = prop.indexOf('\n  }\n', a + 1);
  return b < 0 ? null : prop.slice(a + 1, b + 4);
}

const NAMES = ['payHeld', 'sealed', 'letterAddressee', 'letterAddressees', 'letterToPid', 'validLetterWords',
               'submitBoard', 'boardOwnerMatches', 'boardSubmissionCut', 'postWords', 'post', 'board', 'take',
               'jobsOf', 'dropJob', 'takedown', 'unpin', 'postLetter', 'deliver', 'letterReach',
               'boardHere', 'nearestBoard', 'boardPlace', 'boardTakings', 'postedOf', 'haulsOnRoad', 'postsFor', 'wallOf', 'boardPanel', 'staffWall', 'moveBoard', 'command',
               'haulTenth', 'haulText',
               // Who is in the world, for the tick that pays what is owed into a pack (#4258).
               'profileOf', 'onlineActorOf'];
const lifted = {};
const missing = [];
NAMES.forEach(function (n) { lifted[n] = fn(n); if (!lifted[n]) { missing.push(n); } });
yes('every piece of the board is in the property block, once' +
    (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''), missing.length === 0);
yes('the typed /jobs reader is gone: there is no function jobs( in the property block',
    prop.indexOf('\n  function jobs(') === -1);

const fees = slice(prop, '  var NOTICE_FEE = ', 'var LETTER_REACH = 700;');
const holds = slice(prop, '  var LEDGER_HOLDS = [', '];');
// The company's cut of a haul is its terms now (#512, #2695), read by the company terms block.
const COMPANY = require('../../tests/fixtures/company-block').companyApi(gm);
const PACK_FIRST = require('../../tests/fixtures/pack-first');
const seeding = (function () {
  const a = prop.indexOf('  var BOARD_REACH = 400;');
  const b = prop.indexOf('  /** The hold whose board somebody is standing at', a);
  return (a < 0 || b < 0) ? null : prop.slice(a, b);
})();
yes('the fees, the ten ledgers and the board seeding are in the block', !!fees && !!holds && !!COMPANY && !!seeding);
const chargenLine = gm.split('\n').find(function (l) { return l.indexOf('const CHARGEN = ') === 0; });
const PASSAGES = chargenLine ? JSON.parse(chargenLine.slice('const CHARGEN = '.length).replace(/;$/, '')).towns : null;
yes('the chargen town table reads', !!PASSAGES);
if (missing.length || !fees || !holds || !COMPANY || !seeding || !PASSAGES) { done(); return; }

const GOLD = 15;
const TAMRIEL = '3c:Skyrim.esm';
// Whiterun's and Riften's boards stand inside their walled cities (#2516).
const WHITERUN_WORLD = '1a26f:Skyrim.esm';
const RIFTEN_WORLD = '16bb4:Skyrim.esm';
const WHITERUN = [23139.4, -7891.7, -3494.4];

/* The engine: packs, names and places, kept across a restart. */
function world() {
  const people = {};
  return {
    people: people,
    add: function (p) {
      people[p.actor] = { pid: p.pid, name: p.name, cell: p.cell || WHITERUN_WORLD,
                          pos: (p.pos || WHITERUN).slice(), pack: [{ baseId: GOLD, count: p.gold }] };
      return p;
    },
    move: function (p, cell, pos) { people[p.actor].cell = cell; people[p.actor].pos = pos.slice(); },
    gold: function (p) {
      return people[p.actor].pack.reduce(function (s, e) { return s + (e.baseId === GOLD ? e.count : 0); }, 0);
    },
    mp: PACK_FIRST.receipts({
      get: function (id, key) {
        const p = people[id];
        if (!p) { return undefined; }
        if (key === 'inventory') { return { entries: JSON.parse(JSON.stringify(p.pack)) }; }
        if (key === 'appearance') { return { name: p.name }; }
        if (key === 'worldOrCellDesc') { return p.cell; }
        if (key === 'pos') { return p.pos.slice(); }
        if (key === 'profileId') { return p.pid; }
        return undefined;
      },
      set: function (id, key, v) {
        if (key === 'inventory') { people[id].pack = JSON.parse(JSON.stringify(v.entries)); }
      }
    })
  };
}

/* One boot of the board over a register object. A restart is a second boot over the same register. */
function boot(reg, w) {
  const pushed = [];
  const body = [
    'var boxes = {}, dropbox = loadPart("dropbox", {});',
    'function dropboxOf(h){return dropbox[h]||(dropbox[h]={items:[],next:1});} function boxLog(){}',
    'var funds = loadPart("funds", {});',
    'var notices = loadPart("notices", {});',
    'var GOLD_ID = ' + GOLD + ';',
    holds,
    fees,
    seeding,
    'function save() { reg.funds = JSON.parse(JSON.stringify(funds)); ' +
    'reg.notices = JSON.parse(JSON.stringify(notices)); reg.boards = JSON.parse(JSON.stringify(boards)); }',
    'function refreshPanel(actorId) { pushed.push(actorId); }',
    // Nobody guards these boards; a guard's take down (#502) is
    // game/tests/test-502-guard-board.js. Nobody is a Jarl here either, and the
    // stewards given are stewards of every board here (#2551, a steward is
    // of one hold: tests/test-2551-hold-offices.js).
    'function isGuard() { return false; }',
    'function isStaffHere() { return false; }',
    'function isCourtOf() { return false; }',
    'function boardFee(hold, type, fallback) { return fallback; }',
    'function isJarlOf() { return false; }',
    'function isStewardOf(pid) { return isSteward(pid); }',
    'function cancelHaul() { return true; }',
    'function haulCmd() { return true; }',
    ['deeds', 'setLock', 'mold', 'moldHere', 'cutKey', 'here', 'claim', 'officeCmd',
     'evict', 'boxCmd', 'rentCmd', 'sleepHere'].map(function (n) { return 'function ' + n + '() { return true; }'; }).join('\n')
  ];
  NAMES.forEach(function (n) { body.push(lifted[n]); });
  // A post takes out of the pack through packFirst (#4901): tests/fixtures/pack-first.js.
  body.push(PACK_FIRST.pieces(prop));
  body.push('return { packTick: packTick, boards: boards, funds: function () { return funds; }, ' +
            'notices: function () { return notices; }, command: command, boardPanel: boardPanel, ' +
            'staffWall: staffWall, wallOf: wallOf, jobsOf: jobsOf };');
  const g = { __thornswoodSocial: {}, __thornswoodTrade: { TRADE: { reach: 700 } }, __thornswoodCompany: COMPANY };
  const make = new Function('reg', 'mp', 'plog', 'loadPart', 'PASSAGES', 'g', 'isSteward', 'pushed', body.join('\n'));
  const api = make(reg, w.mp, function () { },
                   function (key, fallback) {
                     return Object.prototype.hasOwnProperty.call(reg, key)
                       ? JSON.parse(JSON.stringify(reg[key])) : fallback;
                   },
                   PASSAGES, g, function () { return false; }, pushed);
  api.pushed = pushed;
  api.every = [];
  api.say = function (p, line) {
    const parts = line.trim().split(/\s+/);
    const said = [];
    const to = function (pid, m) { api.every.push(m); if (pid === p.pid) { said.push(m); } };
    const answered = api.command(parts[0].toLowerCase(), parts, p.actor, p.pid, to);
    // What a word owes into a pack lands on the server's next tick (#4258).
    api.packTick();
    return answered ? said.join('\n') : null;
  };
  return api;
}

const ALICE = { actor: 0xff000101, pid: 101, name: 'Alice', gold: 1000 };
const BOB = { actor: 0xff000102, pid: 102, name: 'Bob', gold: 100 };
const CYRUS = { actor: 0xff000104, pid: 104, name: 'Cyrus', gold: 100 };
const FAR = [WHITERUN[0] + 50000, WHITERUN[1] + 50000, WHITERUN[2]];

// ------------------------------------------------------------ the words
attempt('the words', function () {
  function arrayOf(name) {
    const m = new RegExp('^const ' + name + ' = (\\[[\\s\\S]*?\\]);$', 'm').exec(gm);
    if (!m) { return null; }
    try { return new Function('return ' + m[1])(); } catch (e) { return null; }
  }
  const WORDS = arrayOf('WORDS');
  const PLAYER_WORDS = arrayOf('PLAYER_WORDS');
  yes('W1 the list named to everybody, which /help reads, names no board word',
      !!PLAYER_WORDS && BOARD_WORDS.every(function (x) { return PLAYER_WORDS.indexOf(x) === -1; }));
  yes('W2 the server still answers the lines the board panel sends',
      !!WORDS && ['/notice', '/job', '/board', '/take', '/dropjob', '/unpin'].every(function (x) { return WORDS.indexOf(x) !== -1; }));
  yes('W3 /jobs is gone: nothing sends it, so nothing answers it', !!WORDS && WORDS.indexOf('/jobs') === -1 &&
      code(character).indexOf("'/jobs'") === -1 && code(prop).indexOf("'/jobs'") === -1);
  const s = boot({}, world());
  yes('W3 and the property block does not take /jobs', s.say(ALICE, '/jobs') === null);
  yes('W4 the character block still hands the board panel\'s lines to the property block',
      /word === '\/notice' \|\| word === '\/job' \|\|\s*word === '\/board' \|\| word === '\/take' \|\|/.test(character) &&
      /word === '\/dropjob' \|\| word === '\/unpin'\) \{/.test(character));

  // The help is a panel since #1633: every topic, as a fresh install reads it.
  const helpText = ['talking', 'people', 'living', 'work', 'land', 'help'].map(helpTopic).join(' ');
  yes('W5 the help panel names no board word', helpText.length > 1000 && !NAMES_A_WORD.test(helpText));

  const pages = ['docs/systems/noticeboards.md', 'docs/systems/trading-company.md', 'docs/systems/gold.md'];
  let named = '';
  pages.forEach(function (p) {
    read(p).split('\n').forEach(function (line, i) {
      // A steward's /board move and /board here are #1638's, and stay until then.
      const left = line.replace(/`\/board (move|here)[^`]*`/g, '');
      if (NAMES_A_WORD.test(left)) { named += ' ' + p + ':' + (i + 1); }
    });
  });
  yes('W6 the pages name no board word for people' + named, named === '');
  const commands = read('docs/systems/commands.md');
  yes('W8 the commands page says nobody is told of them now',
      /\| `\/jobs` \| Nobody \| Gone\./.test(commands) &&
      !/\| `\/board <hold>` \|/.test(commands));
});

// ------------------------------------------------------ the server's lines
attempt('the server\'s lines', function () {
  const own = ['post', 'board', 'take', 'jobsOf', 'dropJob', 'unpin', 'wallOf', 'boardPanel'];
  let told = '';
  own.forEach(function (n) {
    const strings = code(lifted[n]).match(/'(?:[^'\\]|\\.)*'/g) || [];
    strings.forEach(function (str) {
      // A steward's /board here and /board move are #1638's.
      if (/\/board (here|move)/.test(str)) { return; }
      if (NAMES_A_WORD.test(str)) { told += ' ' + n + ': ' + str; }
    });
  });
  yes('S1 no line the board functions say names a board word' + told, told === '');
  yes('S2 "as /board lists them" is gone from the server',
      gm.indexOf('as /board lists them') === -1 && gm.indexOf('/take uses the numbers') === -1);
});

// ------------------------------------------------------ away from a board
attempt('away from a board', function () {
  const w = world();
  [ALICE, BOB, CYRUS].forEach(w.add);
  const s = boot({}, w);

  // A wall in Whiterun: twelve notices, a job, a letter, one taken down.
  // A post has a title and a body, and a job a reward (#2554).
  for (let i = 1; i <= 11; i++) { s.say(ALICE, '/notice Notice ' + i + ' :: Notice number ' + i + '.'); }
  s.say(ALICE, '/job 5 Clear the cellar :: Rats, and a lot of them.');
  s.say(ALICE, '/unpin 11');
  yes('J1 the wall was put up at the board', s.notices().whiterun.length === 12 && !!s.notices().whiterun[10].down);
  s.say(BOB, '/take 12');

  const wall = s.boardPanel(CYRUS.actor, CYRUS.pid).wall;
  yes('J2 at the board it is everything still up, newest first, numbered by its real place, with the gap kept',
      wall.map(function (r) { return r.n; }).join(',') === '12,10,9,8,7,6,5,4,3,2,1');
  yes('J3 a job shows Taken without exposing names', wall[0].job === true && wall[0].taken === 'Taken' &&
      wall[0].title === 'Clear the cellar' && wall[0].text === 'Rats, and a lot of them.' &&
      wall[0].reward === 5 && wall[0].name === 'Alice');

  // Cyrus is in sight of Whiterun's board and out of reach of it, then nowhere near one, then at Riften's.
  w.move(CYRUS, WHITERUN_WORLD, [WHITERUN[0] + 700, WHITERUN[1], WHITERUN[2]]);
  yes('J4 in sight of the board and out of its reach, no paper of it is sent',
      (function (p) { return !!p && p.here === false && p.wall.length === 0 && p.older === 0; })(s.boardPanel(CYRUS.actor, CYRUS.pid)));
  w.move(CYRUS, TAMRIEL, FAR);
  const pushedBefore = s.pushed.length;
  const asked = s.say(CYRUS, '/board whiterun');
  yes('J5 asking for Whiterun\'s board from far away opens nothing and says where a board is read',
      asked === 'Stand at a notice board and click it to read it.' && s.pushed.length === pushedBefore &&
      s.boardPanel(CYRUS.actor, CYRUS.pid) === null);
  yes('J5 and the same is said for no town, a wrong one and the object\'s own names',
      ['/board', '/board whiterum', '/board __proto__', '/board constructor'].every(function (l) { return s.say(CYRUS, l) === asked; }));
  w.move(CYRUS, RIFTEN_WORLD, s.boards.riften.pos);
  s.say(CYRUS, '/board whiterun');
  yes('J6 at Riften\'s board, only Riften\'s is read',
      (function (p) { return p.hold === 'riften' && p.here === true && p.wall.length === 0; })(s.boardPanel(CYRUS.actor, CYRUS.pid)));
  yes('J7 nothing else the server sends everybody has a board on it',
      !/\bboards:/.test(code(social)) && code(prop).indexOf('boardReads') === -1 && code(prop).indexOf('boardsView') === -1);

  // Bob's jobs, from every town, wherever he is: what Quests in the Esc menu lists.
  w.move(BOB, RIFTEN_WORLD, s.boards.riften.pos);
  w.move(ALICE, RIFTEN_WORLD, s.boards.riften.pos);
  s.say(ALICE, '/job 5 Guard the gate :: Until the bells.');
  s.say(BOB, '/take 1');
  w.move(BOB, TAMRIEL, FAR);
  yes('J8 every job taken in every town is on the list, with the town and the number',
      s.jobsOf(BOB.pid).map(function (j) { return j.hold + ' ' + j.n + ' ' + j.where; }).sort().join(',') === 'riften 1 Riften,whiterun 12 Whiterun');
  yes('J8 and that list is what Quests is sent', /view\.activeQuests=\{board:property&&property\.jobsOf\?property\.jobsOf\(pid,true\):\[\]/.test(character));
  yes('J9 nobody else\'s jobs are on somebody\'s list', s.jobsOf(CYRUS.pid).length === 0);

  const seen = s.staffWall('whiterun');
  yes('J10 staff\'s wall has every paper from anywhere, with what a job pays and who took it',
      seen.length === 11 && seen[0].n === 12 && seen[0].pays === 5 && seen[0].taken === 'Bob' && seen[1].pays === 0);
});

// --------------------------------------------------------- the board panel
attempt('the board panel', function () {
  const w = world();
  [ALICE, BOB, CYRUS].forEach(w.add);
  const s = boot({}, w);
  s.say(ALICE, '/job 5 Fetch firewood :: Ten logs, split.');
  s.say(BOB, '/take 1');
  for (let i = 1; i <= 41; i++) { s.say(ALICE, '/notice Notice ' + i + ' :: Notice number ' + i + '.'); }
  w.move(ALICE, RIFTEN_WORLD, s.boards.riften.pos);
  s.say(ALICE, '/job 5 Guard the gate :: Until the bells.');
  w.move(BOB, RIFTEN_WORLD, s.boards.riften.pos);
  s.say(BOB, '/take 1');
  w.move(BOB, WHITERUN_WORLD, WHITERUN);

  const panel = s.boardPanel(BOB.actor, BOB.pid);
  yes('P1 the job Bob took is older than the newest forty, so it is not on the wall',
      panel.wall.length === 40 && panel.wall.every(function (r) { return r.n !== 1; }) && panel.older === 2);
  const mine = panel.jobs.map(function (j) { return j.hold + ' ' + j.n; }).sort().join(',');
  yes('P2 Your jobs on the panel still has it, and Riften\'s too, with where each one is',
      mine === 'riften 1,whiterun 1' &&
      panel.jobs.some(function (j) {
        return j.hold === 'riften' && j.where === 'Riften' && j.title === 'Guard the gate' &&
               j.text === 'Until the bells.' && j.reward === 5;
      }));
  const back = s.say(BOB, '/dropjob 1');
  yes('P3 Put it back on that row hands it back at this board', !back &&
      !s.notices().whiterun[0].taken);
  yes('P4 and the one in Riften goes back only at Riften\'s board',
      /Stand at the board you took it from/.test((w.move(BOB, TAMRIEL, FAR), s.say(BOB, '/dropjob 1'))) &&
      s.notices().riften[0].taken === BOB.pid);
  yes('P5 away from a board the panel is not drawn', s.boardPanel(BOB.actor, BOB.pid) === null);

  w.move(CYRUS, WHITERUN_WORLD, WHITERUN);
  const refusals = [s.say(CYRUS, '/take 99'), s.say(CYRUS, '/dropjob 99'), s.say(CYRUS, '/unpin 99'), s.say(CYRUS, '/take x')];
  yes('P6 a number that is not on the board is refused in words that name no command',
      refusals.every(function (r) { return r === 'That one is not on the board.'; }));
  yes('P7 nothing anybody was told names a board word',
      s.every.length > 10 && s.every.every(function (m) { return !NAMES_A_WORD.test(String(m)) || /\/deliver/.test(m); }));
});

// ------------------------------------------------------------- the panels
attempt('the panels', function () {
  const page = read('game/ui/thornswood-board.js');
  let parses = true;
  try { new vm.Script(page); } catch (e) { parses = false; }
  yes('U1 the page parses', parses);
  // The board's own page, run: what is on it and what each button sends.
  const board = require('../../tests/fixtures/panel-page')();
  board.run('board', page);
  const paper = function (n, more) {
    return Object.assign({ n: n, at: 1000 + n, name: 'Alice', title: 'Paper ' + n, text: 'Words ' + n, reward: 0, taken: '' }, more || {});
  };
  board.win.thornswoodBoard.setData({ me: 7, board: { here: true, hold: 'whiterun', where: 'Whiterun', x: 1, y: 2, z: 3, older: 3,
    wall: [paper(5, { job: true, reward: 9 }), paper(4, { mine: true })], dests: [], arrivals: [], submit: [],
    jobs: [{ hold: 'whiterun', where: 'Whiterun', n: 2, title: 'Near', text: 'Here', name: 'Alice', reward: 5 },
      { hold: 'riften', where: 'Riften', n: 1, title: 'Far', text: 'There', name: 'Alice', reward: 5 }] } });
  board.win.thornswoodBoard.open();
  const at = function (sel) { return board.doc.querySelector(sel); };
  const lastSent = function () { return board.sent[board.sent.length - 1]; };
  yes('U3 the wall counts the older ones it does not show', /3 older/.test(board.doc.body.textContent));
  at('[data-section="jobs"]').click();
  const handBack = board.doc.querySelectorAll('[data-do="drop"]');
  yes('U2 My jobs lists every job taken, with Hand it back only on this board\'s rows',
      handBack.length === 1 && handBack[0].getAttribute('data-n') === '2' && /At Riften/.test(board.doc.body.textContent));
  handBack[0].click();
  yes('U2 and it hands that one back', lastSent() === '/dropjob 2');
  at('[data-do="back"]').click();
  at('[data-read="w5"]').click();
  at('[data-do="take"]').click();
  yes('U4 a job is read and taken on its own paper', lastSent() === '/take 5');
  at('[data-read="w4"]').click();
  at('[data-do="unpin"]').click();
  const once = lastSent();
  at('[data-do="unpin"]').click();
  yes('U4 a paper of your own comes down on the second press, by its hold, number and time',
      once === '/take 5' && lastSent() === '/board-unpin-v1 ' + JSON.stringify(['whiterun', 4, 1004]));
  at('[data-do="back"]').click();
  at('[data-do="compose"]').click();
  at('[data-kind="job"]').click();
  [['title', 'Chop wood'], ['text', 'Ten logs.'], ['reward', '12']].forEach(function (f) {
    const box = board.doc.getElementById('ts-board-' + f[0]);
    box.value = f[1]; board.fire(box, 'input');
  });
  at('[data-do="send"]').click();
  yes('U4 a job is pinned with its pay, title, words and board',
      lastSent() === '/board-post-v1 ' + JSON.stringify(['job', 12, 'Chop wood', 'Ten logs.', 'whiterun']));
  const room = require('../../tests/fixtures/panel-page')();
  room.run('board', page);
  const show = function (hold, testRoom) {
    room.win.thornswoodBoard.setData({ me: 7, board: { here: true, hold, testRoom, where: hold,
      x: 1, y: 2, z: 3, wall: [], jobs: [] } });
    room.win.thornswoodBoard.open();
  };
  const has = section => !!room.doc.querySelector('[data-section="' + section + '"]');
  show('testroom', true);
  yes('the test wall offers notes and jobs without town deliveries', has('jobs') &&
    !!room.doc.querySelector('[data-do="compose"]') && !has('letter') && !has('parcel') && !has('haul'));
  room.win.thornswoodBoard.close();
  show('whiterun');
  yes('a town board still offers each delivery after leaving', has('letter') && has('parcel') && has('haul'));
  // Notice boards is a page under Staff, and there is no other (U24, #10715).
  const m = require('../../tests/fixtures/esc-pages')();
  m.show('identity', {});
  yes('U5 nobody but staff has a page of boards', !m.tabs().some(t => /boards/.test(t)));
  m.menu.setOffice({ staff: true, pages: ['boards'] });
  yes('U5 staff have one, under Staff', m.tabs().filter(t => /boards/.test(t)).join() === 'staff-boards' &&
      m.menu.availableTabs().find(t => t.key === 'staff-boards').group === 'Staff');
  // A job taken off a board is on Quests, with what it asks and where it came from.
  m.menu.setCharacter({ creating: false, identity: { name: 'Bob', profile: 102 }, activeQuests: { guild: [], finished: [], board: [
    { hold: 'whiterun', where: 'Whiterun', n: 12, at: 501, name: 'Alice', title: 'Clear the cellar', reward: 5, text: 'Rats, and a lot of them.', active: true }] } });
  m.open('quests');
  yes('U6 Quests shows a job taken off a board: its title, words, pay, who posted it and at which board',
      ['Clear the cellar', 'Rats, and a lot of them.', 'Alice, Whiterun', '5'].every(t => m.text().indexOf(t) >= 0) && !!m.button('Hand It Back'));
});

done();
