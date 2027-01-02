// test-1374-letters.js
//
// #1374. Notice-board letters and the Raven Rock board, as
// docs/systems/noticeboards.md has them.
//
// A letter is a job with one character at the other end, written at the
// board. It costs 35 up front: 20 is the board's fee and stays on the hold's
// ledger, 15 is the courier's pay, held on the same ledger. The courier does
// not read it: the wall, the panels, Your jobs and the taking line name who it is
// for, never the words. /deliver, within the trade reach of 700, to that
// character, hands them the words and pays the courier the 15 out of the ledger.
// Who it is for is picked from the sender's friends and kept by profile
// (#4834), so another character with the same name is refused and the courier
// is paid nothing for handing it to them.
// The 15 is the sender's gold moved, never created, so packs plus ledger add
// up to the same through the whole of it. /unpin before delivery gives the 15
// back and keeps the fee. There is no courier cooldown.
//
// Ten boards, one per town: Raven Rock's starts at its inn, The Retching
// Netch, until a steward walks it, and a later seeding never puts a walked
// board back.
//
// The real functions, lifted out of the property block in game/gamemode.js
// and run over a pretend engine. Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').split(CR).join(''); };
const gm = read('game/gamemode.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function attempt(what, f) {
  try { f(); } catch (e) { yes(what + ' threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e), false); }
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

const prop = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
yes('the property block is in the gamemode', prop !== null);

/* One function out of the property block, by name, once. */
function fn(name) {
  if (!prop) { return null; }
  const head = '\n  function ' + name + '(';
  const a = prop.indexOf(head);
  if (a < 0 || prop.indexOf(head, a + 1) >= 0) { return null; }
  const b = prop.indexOf('\n  }\n', a + 1);
  return b < 0 ? null : prop.slice(a + 1, b + 4);
}

const NAMES = ['payHeld', 'sealed', 'letterAddressee', 'letterAddressees', 'letterToPid', 'validLetterWords',
               'submitBoard', 'boardOwnerMatches', 'boardSubmissionCut', 'postWords', 'post', 'board', 'take',
               'jobsOf', 'dropJob', 'takedown', 'unpin', 'postLetter', 'deliver', 'letterReach', 'release', 'parcelToBox', 'parcelBusy',
               'boardHere', 'nearestBoard', 'boardPlace', 'boardTakings', 'postedOf', 'haulsOnRoad', 'postsFor', 'wallOf', 'boardPanel', 'moveBoard', 'command',
               // The panel also lists the towns a haul can go to and the hauls that came here (#1393).
               'haulTenth',
               // Who is in the world, for the tick that pays what is owed into a pack (#4258).
               'profileOf', 'onlineActorOf',
               // Who moved a board, for the staff log.
               'personName'];
const lifted = {};
const missing = [];
NAMES.forEach(function (n) { lifted[n] = fn(n); if (!lifted[n]) { missing.push(n); } });
yes('every piece of the board and the letter is in the property block, once' +
    (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''), missing.length === 0);

const fees = prop ? slice(prop, '  var NOTICE_FEE = ', 'var LETTER_REACH = 700;') : null;
yes('the fees and the letter numbers sit together', fees !== null);
const seeding = prop ? (function () {
  const a = prop.indexOf('  var BOARD_REACH = 400;');
  const b = prop.indexOf('  /** The hold whose board somebody is standing at', a);
  return (a < 0 || b < 0) ? null : prop.slice(a, b);
})() : null;
yes('the board seeding is in the property block', seeding !== null);
const holds = prop ? slice(prop, '  var LEDGER_HOLDS = [', '];') : null;
// The company's cut of a haul is its terms now (#512, #2695), read by the company terms block.
const COMPANY = require('../../tests/fixtures/company-block').companyApi(gm);
const PACK_FIRST = require('../../tests/fixtures/pack-first');
yes('the ten ledgers are in the property block, and the company\'s terms are in the gamemode', holds !== null && !!COMPANY);

// The real chargen town table, which is where nine of the boards come from.
const chargenLine = gm.split('\n').find(function (l) { return l.indexOf('const CHARGEN = ') === 0; });
const PASSAGES = chargenLine ? JSON.parse(chargenLine.slice('const CHARGEN = '.length).replace(/;$/, '')).towns : null;
yes('the chargen town table reads', !!PASSAGES && Object.keys(PASSAGES).length === 9);

function num(re) { const m = re.exec(gm); return m ? Number(m[1]) : NaN; }
const NOTICE_FEE = num(/var NOTICE_FEE = (\d+);/);
const JOB_FEE = num(/var JOB_FEE = (\d+);/);
const LETTER_FEE = num(/var LETTER_FEE = (\d+);/);
const LETTER_PAY = num(/var LETTER_PAY = (\d+);/);
yes('the fees are the page\'s: 20 for a notice, 30 for a job, 35 for a letter with its 15 courier pay',
    NOTICE_FEE === 20 && JOB_FEE === 30 && LETTER_FEE + LETTER_PAY === 35 && LETTER_PAY === 15);
yes('the letter is 600 characters, as a notice is, and the delivery reach is the trade\'s 700',
    /var LETTER_CHARS = 600;/.test(gm) && /var LETTER_REACH = 700;/.test(gm) &&
    /reach: 700,/.test(slice(gm, '// ==== thornswood trade ====', '// ==== end thornswood trade ====') || ''));

const GOLD = 15;
const TAMRIEL = '3c:Skyrim.esm';
// Whiterun's and Riften's boards stand inside their walled cities (#2516).
const WHITERUN_WORLD = '1a26f:Skyrim.esm';
const RIFTEN_WORLD = '16bb4:Skyrim.esm';
const NETCH = '17ec0:Dragonborn.esm';
const WHITERUN = [23139.4, -7891.7, -3494.4];

/* The engine: packs, names and places, kept across a restart. */
function world() {
  const people = {};
  return {
    people: people,
    add: function (p) {
      people[p.actor] = { pid: p.pid, name: p.name, cell: p.cell || WHITERUN_WORLD,
                          pos: (p.pos || WHITERUN).slice(), pack: [{ baseId: GOLD, count: p.gold }],
                          friends: {} };
      return p;
    },
    move: function (p, cell, pos) { people[p.actor].cell = cell; people[p.actor].pos = pos.slice(); },
    // Friends, as the social block keeps them (#7476): by profile, with the name they had then.
    befriend: function (p, them) { people[p.actor].friends[them.pid] = { name: them.name, since: 1 }; },
    gold: function (p) {
      return people[p.actor].pack.reduce(function (s, e) { return s + (e.baseId === GOLD ? e.count : 0); }, 0);
    },
    mp: PACK_FIRST.receipts({
      get: function (id, key) {
        // Everybody added is in the world, for the tick that pays what is owed (#4258).
        if (id === 0 && key === 'onlinePlayers') { return Object.keys(people).map(Number); }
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

/* The social block's three answers, the way it gives them: a hex form id is exact, a name is a prefix. */
function social(w) {
  return {
    findPerson: function (want) {
      const ids = Object.keys(w.people).map(Number);
      const hex = parseInt(want, 16);
      if (isFinite(hex) && hex > 0 && ids.indexOf(hex) !== -1) { return { actorId: hex, why: '' }; }
      const low = String(want).toLowerCase();
      const hit = ids.filter(function (id) { return w.people[id].name.toLowerCase().indexOf(low) === 0; });
      if (hit.length === 1) { return { actorId: hit[0], why: '' }; }
      return { actorId: 0, why: hit.length ? 'More than one person here answers to that.' : 'Nobody here by that name.' };
    },
    nameOfPerson: function (id) { return w.people[id] ? w.people[id].name : 'somebody'; },
    profileOf: function (id) { return w.people[id] ? w.people[id].pid : 0; },
    read: function (id) { return w.people[id] ? { friends: w.people[id].friends } : null; },
    actorForProfile: function (pid) {
      const ids = Object.keys(w.people).map(Number);
      for (let i = 0; i < ids.length; i++) { if (w.people[ids[i]].pid === pid) { return ids[i]; } }
      return 0;
    },
    nameInLine: function (viewer, other, first) {
      const v = w.people[viewer], o = w.people[other];
      if (viewer === other || (v && o && v.friends[o.pid])) { return o ? o.name : 'somebody'; }
      return first ? 'A stranger' : 'a stranger';
    }
  };
}

/* One boot of the board over a register object. A restart is a second boot over the same register. */
function boot(reg, w, opts) {
  opts = opts || {};
  const block = opts.seeding || seeding;
  const body = [
    'var boxes = {}, dropbox = loadPart("dropbox", {});',
    'function dropboxOf(h){return dropbox[h]||(dropbox[h]={items:[],next:1});} function boxLog(){}',
    'var funds = loadPart("funds", {});',
    // The release hook visits other registers too; this fixture has no rows in them.
    'var rideJourneys={}, claims={}, arrears={}, law={held:{},cellBy:{},cellIn:{}}, bedBook={guests:{}}, lostBook={rows:[],dead:{}}, storage={}, wordBook={list:[]};',
    'var notices = loadPart("notices", {});',
    'var GOLD_ID = ' + GOLD + ';',
    holds,
    fees,
    block,
    'function isStaffHere(){return false;}function isCourtOf(){return false;}function isTradingCompany(){return true;}function save() { reg.funds = JSON.parse(JSON.stringify(funds)); ' +
    'reg.notices = JSON.parse(JSON.stringify(notices)); reg.boards = JSON.parse(JSON.stringify(boards)); reg.boardFees = JSON.parse(JSON.stringify(boardFees)); reg.dropbox=JSON.parse(JSON.stringify(dropbox)); reg.courtBook=JSON.parse(JSON.stringify(courtBook)); return true; }',
    'function refreshPanel() { }',
    // The line a changed owner hears (#6869), beside the letter's own pieces.
    (/  var BOARD_OWNER_CHANGED = [^\n]*\n/.exec(prop) || [''])[0],
    // Nobody guards these boards; a guard's take down (#502) is
    // game/tests/test-502-guard-board.js. Nobody is a Jarl here either, and the
    // stewards given are stewards of every board here (#2551, a steward is
    // of one hold: tests/test-2551-hold-offices.js).
    'function isGuard() { return false; }',
    'function isStaffHere() { return false; }',
    'function isCourtOf() { return false; }',
    'function isJarlOf() { return false; }',
    'function isStewardOf(pid) { return isSteward(pid); }',
    // Every word the property block answers that is not a board's.
    ['deeds', 'setLock', 'mold', 'moldHere', 'cutKey', 'here', 'claim', 'officeCmd',
     'evict', 'boxCmd', 'rentCmd',
     // The server stands the board where a steward moves it (#2516): test-2516-server-boards.js.
     'standBoard'].map(function (n) { return 'function ' + n + '() { return true; }'; }).join('\n')
  ];
  NAMES.forEach(function (n) { body.push(lifted[n]); });
  // A post takes out of the pack through packFirst (#4901): tests/fixtures/pack-first.js.
  body.push(PACK_FIRST.pieces(prop));
  body.push('if (pending) debits.push(JSON.parse(JSON.stringify(pending)));');
  const repair = fn('restoreOrphanedPost');
  if (repair) { body.push(repair, fn('clearPostAddressee'), 'restoreOrphanedPost();'); }
  body.push('return { packTick: packTick, courts: function () { return courtBook; }, boards: boards, funds: function () { return funds; }, dropbox: function () { return dropbox; }, ' +
            'notices: function () { return notices; }, command: command, boardPanel: boardPanel, ' +
            'jobsOf: jobsOf, release: release, debits: debits, ' +
            'submitBoard: submitBoard, letterAddressees: letterAddressees, seed: BOARD_SEED };');
  const g = { __thornswoodSocial: social(w), __thornswoodTrade: { TRADE: { reach: 700 } }, __thornswoodCompany: COMPANY };
  const make = new Function('reg', 'mp', 'plog', 'loadPart', 'PASSAGES', 'g', 'isSteward', 'pending', body.join('\n'));
  const api = make(reg, w.mp, function () { },
                   function (key, fallback) {
                     return Object.prototype.hasOwnProperty.call(reg, key)
                       ? JSON.parse(JSON.stringify(reg[key])) : fallback;
                   },
                   PASSAGES, g, function (pid) { return (opts.stewards || []).indexOf(pid) !== -1; }, opts.pending);
  api.told = {};
  api.say = function (p, line) {
    const parts = line.trim().split(/\s+/);
    const said = [];
    const to = function (pid, m) {
      (api.told[pid] = api.told[pid] || []).push(m);
      if (pid === p.pid) { said.push(m); }
    };
    const answered = api.command(parts[0].toLowerCase(), parts, p.actor, p.pid, to);
    // What a word owes into a pack lands on the server's next tick (#4258).
    api.packTick();
    return answered ? said.join('\n') : null;
  };
  /*
    Write a letter on the panel (#4834): the board-submit line with the
    profile id the pick sends, or whatever `to` is when a test sends
    something the pick never would.
  */
  let request = 0;
  api.letter = function (p, to, words, hold) {
    const said = [];
    const tell = function (pid, m) {
      (api.told[pid] = api.told[pid] || []).push(m);
      if (pid === p.pid) { said.push(m); }
    };
    request++;
    const id = ('0'.repeat(32) + request.toString(16)).slice(-32);
    const owner = [p.pid, w.mp.getDescFromId(p.actor), w.mp.getActorRuntimeIdentity(p.actor)];
    const pick = to && typeof to === 'object' ? String(to.pid) : String(to);
    api.submitBoard(['letter', id, hold || 'whiterun', owner, pick, words], p.actor, p.pid, tell);
    api.packTick();
    return said.join('\n');
  };
  return api;
}

const ALICE = { actor: 0xff000101, pid: 101, name: 'Alice', gold: 200 };
const BOB = { actor: 0xff000102, pid: 102, name: 'Bob', gold: 10 };
const LYDIA = { actor: 0xff000103, pid: 103, name: 'Lydia Stormblade', gold: 0 };
const CYRUS = { actor: 0xff000104, pid: 104, name: 'Cyrus', gold: 50 };
// Another character with the same name as Lydia (#4834): the server says two can share one.
const TWIN = { actor: 0xff000105, pid: 105, name: 'Lydia Stormblade', gold: 0 };
const WORDS = 'Meet me at the Drunken Huntsman at dusk. Bring the ring.';

function total(w, s) {
  let n = 0;
  [ALICE, BOB, LYDIA, CYRUS, TWIN].forEach(function (p) { if (w.people[p.actor]) { n += w.gold(p); } });
  const f = s.funds();
  for (const k in f) { n += Number(f[k]) || 0; }
  // A fee's share is the court's (#9846).
  for (const court of Object.values(s.courts().holds)) { n += court.total; }
  return n;
}

if (missing.length === 0 && fees && seeding && PASSAGES) {
  // ------------------------------------------------------------ ten boards
  attempt('the ten boards', function () {
    const w = world();
    const s = boot({}, w);
    const keys = Object.keys(s.boards).sort();
    yes('B1 a fresh server has ten boards, one per town',
        keys.join(',') === 'dawnstar,falkreath,markarth,morthal,ravenrock,riften,solitude,whiterun,windhelm,winterhold');
    const rr = s.boards.ravenrock;
    yes('B1 Raven Rock\'s is at its inn, The Retching Netch, at Geldis Sadri\'s spot',
        rr.cell === NETCH && Math.abs(rr.pos[0] + 39) < 1 && Math.abs(rr.pos[1] + 178.2) < 1 && rr.pos[2] === 0 &&
        rr.where === 'Raven Rock' && rr.seed === s.seed);
    yes('B1 and the nine mainland boards are still Djinn\'s outdoor spots',
        s.boards.whiterun.cell === WHITERUN_WORLD && s.boards.whiterun.pos[0] === 23139.4);

    // A server that has been played on, with the nine already saved and no Raven Rock.
    const nine = JSON.parse(JSON.stringify(s.boards));
    delete nine.ravenrock;
    const s2 = boot({ boards: nine }, w);
    yes('B2 a server with nine saved boards gains Raven Rock\'s on the next start',
        !!s2.boards.ravenrock && s2.boards.ravenrock.cell === NETCH && Object.keys(s2.boards).length === 10);
  });

  attempt('a steward walks Raven Rock\'s board', function () {
    const w = world();
    const STEW = w.add({ actor: 0xff000110, pid: 110, name: 'Steward', gold: 0,
                         cell: '800:Dragonborn.esm', pos: [-1000, 2000, 50] });
    const reg = {};
    let s = boot(reg, w, { stewards: [110] });
    const nobody = w.add({ actor: 0xff000111, pid: 111, name: 'Nobody', gold: 0,
                           cell: '800:Dragonborn.esm', pos: [-1000, 2000, 50] });
    const refused = s.say(nobody, '/board move ravenrock');
    yes('W1 somebody who is not a steward cannot move it', /Only a steward/.test(refused) &&
        s.boards.ravenrock.cell === NETCH);
    const typo = s.say(STEW, '/board move ravenrok');
    yes('W2 a name that is not one of the ten boards is refused, and no eleventh board appears',
        /No board in ravenrok/.test(typo) && Object.keys(reg.boards || s.boards).length === 10 &&
        !Object.prototype.hasOwnProperty.call(s.boards, 'ravenrok'));
    const moved = s.say(STEW, '/board move ravenrock');
    yes('W3 a steward moves it to where they stand', !moved &&
        reg.boards.ravenrock.cell === '800:Dragonborn.esm' && reg.boards.ravenrock.pos[0] === -1000 &&
        !!reg.boards.ravenrock.placed && reg.boards.ravenrock.where === 'Raven Rock');

    s = boot(reg, w);
    yes('W4 a restart keeps the walked spot', s.boards.ravenrock.cell === '800:Dragonborn.esm' &&
        s.boards.ravenrock.pos[0] === -1000);

    // The next seeding: the number goes up, every seeded board follows, a walked one does not.
    const next = seeding.replace(/var BOARD_SEED = (\d+);/, function (m, n) { return 'var BOARD_SEED = ' + (Number(n) + 1) + ';'; });
    const s3 = boot(JSON.parse(JSON.stringify(reg)), w, { seeding: next });
    yes('W5 a later seeding does not put a walked board back',
        s3.seed === s.seed + 1 && s3.boards.ravenrock.cell === '800:Dragonborn.esm' &&
        s3.boards.ravenrock.pos[0] === -1000);
    yes('W5 while the boards nobody walked take the new seeding',
        s3.boards.whiterun.seed === s3.seed && s3.boards.riften.seed === s3.seed);
    const unwalked = JSON.parse(JSON.stringify(reg));
    unwalked.boards.ravenrock = { cell: NETCH, pos: [5, 5, 5], where: 'Raven Rock', seed: s.seed };
    const s4 = boot(unwalked, w, { seeding: next });
    yes('W6 and an unwalked Raven Rock board does follow a new seeding back to the inn spot',
        s4.boards.ravenrock.cell === NETCH && s4.boards.ravenrock.pos[0] === -39 &&
        s4.boards.ravenrock.seed === s4.seed);
  });

  attempt('a letter at Raven Rock\'s inn', function () {
    const w = world();
    const at = { actor: 0xff000120, pid: 120, name: 'Neloth', gold: 100, cell: NETCH, pos: [-60, -150, 0] };
    w.add(at);
    w.befriend(at, LYDIA);
    const s = boot({}, w);
    const said = s.letter(at, LYDIA, WORDS, 'ravenrock');
    yes('R1 a letter can be written at Raven Rock\'s board',
        /on the board in ravenrock/.test(said) && w.gold(at) === 65 && s.funds().ravenrock === 15);
    w.move(at, '16a0e:Skyrim.esm', [-60, -150, 0]);
    yes('R2 the same coordinates in another interior are not Raven Rock\'s board',
        /Stand at a hold's notice board/.test(s.letter(at, LYDIA, 'hello', 'ravenrock')) && w.gold(at) === 65);
  });

  // ------------------------------------------------------------- a letter
  attempt('a letter, start to finish', function () {
    const w = world();
    [ALICE, BOB, LYDIA, CYRUS, TWIN].forEach(w.add);
    w.befriend(ALICE, LYDIA);
    w.befriend(ALICE, CYRUS);
    const reg = {};
    let s = boot(reg, w);
    const start = total(w, s);

    w.move(ALICE, TAMRIEL, [0, 0, 0]);
    let said = s.letter(ALICE, LYDIA, WORDS);
    yes('P1 away from a board a letter is refused and nothing is taken',
        /Stand at a hold's notice board/.test(said) && w.gold(ALICE) === 200);
    w.move(ALICE, WHITERUN_WORLD, WHITERUN);

    said = s.letter(ALICE, '', WORDS);
    yes('P2 a letter with nobody picked is refused', /invalid. Nothing was posted or taken/.test(said) && w.gold(ALICE) === 200);
    said = s.letter(ALICE, 'Lydia', WORDS);
    yes('P2 and so is a name typed where the pick sends a profile', /invalid. Nothing was posted or taken/.test(said) &&
        w.gold(ALICE) === 200);
    said = s.letter(ALICE, LYDIA, '');
    yes('P2 and one with no words', /invalid. Nothing was posted or taken/.test(said) && w.gold(ALICE) === 200);
    said = s.letter(ALICE, LYDIA, 'x'.repeat(601));
    yes('P3 a letter over 600 characters is refused before any gold is taken',
        /invalid. Nothing was posted or taken/.test(said) && w.gold(ALICE) === 200 && !(s.notices().whiterun || []).length);
    said = s.letter(ALICE, TWIN, WORDS);
    yes('P3 a character who is not the sender\'s friend cannot be picked, even one with a friend\'s name (#4834)',
        /Pick who the letter is for from your friends/.test(said) && w.gold(ALICE) === 200 &&
        !(s.notices().whiterun || []).length);

    const offer = s.boardPanel(ALICE.actor, ALICE.pid);
    yes('P3 the panel offers the sender\'s friends to pick from, by profile, and nobody else (#4834)',
        !!offer && JSON.stringify(offer.letterTo) ===
          JSON.stringify([{ pid: CYRUS.pid, name: 'Cyrus' }, { pid: LYDIA.pid, name: 'Lydia Stormblade' }]));
    yes('P3 and somebody with no friends is offered nobody',
        JSON.stringify(s.boardPanel(BOB.actor, BOB.pid).letterTo) === '[]');

    said = s.letter(ALICE, LYDIA, WORDS);
    yes('P4 a letter goes up for 35, 20 for the board and 15 held for the courier',
        /That cost 35 gold: 20 for the board, and 15 held/.test(said) && w.gold(ALICE) === 165);
    yes('P4 only the courier\'s 15 is held on the ledger', s.funds().whiterun === 15);
    const n = s.notices().whiterun[0];
    yes('P4 it is a job with one character at the other end, by profile and by the name it has',
        n.job === true && n.letter === true && n.to === 'Lydia Stormblade' && n.toPid === LYDIA.pid &&
        n.pay === 15 && n.text === WORDS);
    yes('P4 only the 10 deleted fee leaves circulation', total(w, s) === start - 10);

    // The wall, on the panel.
    const where = s.say(CYRUS, '/board');
    yes('P5 /board on its own puts nothing in the chat but where a board is read',
        where === 'Stand at a notice board and click it to read it.');
    const panel = s.boardPanel(CYRUS.actor, CYRUS.pid);
    yes('P6 the panel marks it a letter for Lydia Stormblade and does not carry the words',
        panel && panel.wall.length === 1 && panel.wall[0].letter === true && panel.wall[0].job === true &&
        panel.wall[0].text === 'A sealed letter for Lydia Stormblade' && JSON.stringify(panel).indexOf('Drunken') === -1);

    // Taking it.
    said = s.say(ALICE, '/take 1');
    yes('T1 the sender cannot carry their own letter', /your own/.test(said) && !s.notices().whiterun[0].taken);
    said = s.say(BOB, '/take 1');
    yes('T2 a courier takes it, and is not told the words',
        /You take the letter for Lydia Stormblade, from Alice. It is sealed/.test(said) && said.indexOf('Drunken') === -1 &&
        s.notices().whiterun[0].taken === BOB.pid);
    said = s.say(CYRUS, '/take 1');
    yes('T3 one taker', /already been taken/.test(said)&&!said.includes('Bob'));
    const list = s.jobsOf(BOB.pid);
    yes('T4 the courier\'s jobs, for Quests in the Esc menu, name who it is for and from whom, not the words',
        list.length === 1 && list[0].letter === true && list[0].text === 'A sealed letter for Lydia Stormblade' &&
        list[0].name === 'Alice' && list[0].hold === 'whiterun' && JSON.stringify(list).indexOf('Drunken') === -1);
    const held = s.boardPanel(BOB.actor, BOB.pid);
    yes('T4 and so does the panel\'s list of what they carry',
        held.jobs.length === 1 && held.jobs[0].text === 'A sealed letter for Lydia Stormblade' &&
        JSON.stringify(held).indexOf('Drunken') === -1);
    said = s.say(ALICE, '/unpin 1');
    yes('T5 the sender cannot take it down while it is being carried',
        /That job is taken/.test(said) && !s.notices().whiterun[0].down && w.gold(ALICE) === 165);

    // A restart in the middle.
    s = boot(reg, w);
    yes('T6 after a restart the letter is still carried and the 15 still held',
        s.notices().whiterun[0].taken === BOB.pid && s.notices().whiterun[0].pay === 15 &&
        s.funds().whiterun === 15);

    // Delivering it.
    const LYD = LYDIA.actor.toString(16);
    yes('D1 somebody carrying nothing has nothing to deliver',
        /not carrying a letter/.test(s.say(CYRUS, '/deliver ' + LYD)));
    w.move(BOB, WHITERUN_WORLD, [WHITERUN[0] + 300, WHITERUN[1], WHITERUN[2]]);
    w.move(LYDIA, WHITERUN_WORLD, [WHITERUN[0] + 1200, WHITERUN[1], WHITERUN[2]]);
    w.move(CYRUS, WHITERUN_WORLD, [WHITERUN[0] + 400, WHITERUN[1], WHITERUN[2]]);
    w.move(TWIN, WHITERUN_WORLD, [WHITERUN[0] + 450, WHITERUN[1], WHITERUN[2]]);
    yes('D2 /deliver with nobody named points at the look prompt',
        /Look at the person the letter is for, and use the key the prompt shows/.test(s.say(BOB, '/deliver')));
    said = s.say(BOB, '/deliver ' + CYRUS.actor.toString(16));
    yes('D3 a wrong person is refused, and the letter stays with the courier, who is not told a stranger\'s name',
        /A stranger is not who it is for. What you carry is for Lydia Stormblade. Nothing was handed over/.test(said) &&
        said.indexOf('Cyrus') === -1 && !s.notices().whiterun[0].down &&
        w.gold(BOB) === 10 && (s.told[CYRUS.pid] || []).join(' ').indexOf('Drunken') === -1);
    w.befriend(BOB, CYRUS);
    yes('D3 a friend of the courier\'s is named in the refusal',
        /^Cyrus is not who it is for/.test(s.say(BOB, '/deliver ' + CYRUS.actor.toString(16))));
    // The issue itself (#4834): another character with the same name, within reach.
    said = s.say(BOB, '/deliver ' + TWIN.actor.toString(16));
    yes('D3 another Lydia Stormblade is not the one it is for: refused, nothing paid, the words unread',
        /A stranger is not who it is for/.test(said) && !s.notices().whiterun[0].down &&
        w.gold(BOB) === 10 && s.funds().whiterun === 15 &&
        (s.told[TWIN.pid] || []).join(' ').indexOf('Drunken') === -1);
    yes('D3 and the typed name that finds two of them finds neither',
        /More than one person/.test(s.say(BOB, '/deliver Lydia')) && w.gold(BOB) === 10);
    yes('D4 handing it to yourself is refused', /That is you/.test(s.say(BOB, '/deliver ' + BOB.actor.toString(16))));
    said = s.say(BOB, '/deliver ' + LYD);
    yes('D5 the character it is for 900 units away is out of reach, and nothing moves',
        /Stand closer/.test(said) && w.gold(BOB) === 10 && !s.notices().whiterun[0].down);
    w.move(LYDIA, '1605e:Skyrim.esm', [WHITERUN[0] + 400, WHITERUN[1], WHITERUN[2]]);
    yes('D6 so is somebody with the same coordinates in another cell',
        /Stand closer/.test(s.say(BOB, '/deliver ' + LYD)) && w.gold(BOB) === 10);
    w.move(LYDIA, WHITERUN_WORLD, [WHITERUN[0] + 990, WHITERUN[1], WHITERUN[2]]);
    said = s.say(BOB, '/deliver ' + LYDIA.actor.toString(16));
    yes('D7 within 700 the character it is for, by the form id the crosshair gives, gets the letter',
        /You hand Lydia Stormblade the letter. 15 gold is yours./.test(said));
    const heard = (s.told[LYDIA.pid] || []).join('\n');
    // She does not know him, so no name (#10666).
    yes('D7 she is handed the words, who wrote them and that a stranger brought them',
        heard.indexOf(WORDS) !== -1 && heard.indexOf('from Alice') !== -1 && heard.indexOf('handed to you by a stranger') !== -1 &&
        heard.indexOf('Bob') === -1);
    yes('D8 the courier is paid the 15 the sender put up', w.gold(BOB) === 25);
    yes('D8 the court has its fee share and the held 15 has left the ledger', s.funds().whiterun === 0);
    yes('D8 the sender paid 35 and nothing more', w.gold(ALICE) === 165);
    yes('D9 courier pay moved, the 10 fee share stayed deleted', total(w, s) === start - 10);
    const done = s.notices().whiterun[0];
    yes('D10 the letter comes off the wall, delivered, and its pay is spent',
        !!done.down && !!done.delivered && done.deliveredTo === LYDIA.pid && done.pay === 0);
    yes('D10 and nobody reads it on the wall afterwards', s.boardPanel(CYRUS.actor, CYRUS.pid).wall.length === 0);
    yes('D11 it cannot be delivered twice', /not carrying a letter/.test(s.say(BOB, '/deliver ' + LYD)) &&
        w.gold(BOB) === 25);
    yes('D11 nor handed back, nor taken down for a refund',
        /not one of yours/.test(s.say(BOB, '/dropjob 1')) &&
        /already down/.test(s.say(ALICE, '/unpin 1')) && w.gold(ALICE) === 165 && s.funds().whiterun === 0);
    yes('D12 the courier\'s list is empty again', s.jobsOf(BOB.pid).length === 0);
    s = boot(reg, w);
    yes('D13 after a restart the delivery and the ledger stand',
        !!s.notices().whiterun[0].delivered && s.funds().whiterun === 0 && s.notices().whiterun[0].pay === 0);
  });

  attempt('the sender takes it back down', function () {
    const w = world();
    [ALICE, BOB, LYDIA, CYRUS].forEach(w.add);
    w.befriend(ALICE, LYDIA);
    w.befriend(ALICE, CYRUS);
    // A friend who is not in the world, kept with the name they had (#4834).
    w.people[ALICE.actor].friends[140] = { name: 'Brynjolf', since: 1 };
    const s = boot({}, w);
    const start = total(w, s);
    s.letter(ALICE, LYDIA, WORDS);
    s.letter(ALICE, CYRUS, 'A second one, straight after.');
    yes('U1 the letter carries the whole name of the friend picked',
        s.notices().whiterun[0].to === 'Lydia Stormblade' && s.notices().whiterun[0].text === WORDS);
    yes('U2 there is no cooldown: a second letter goes straight up',
        s.notices().whiterun.length === 2 && w.gold(ALICE) === 130 && s.funds().whiterun === 30);
    s.say(BOB, '/take 1');
    const back = s.say(BOB, '/dropjob 1');
    yes('U3 /dropjob puts the letter back on the board',
        !back && !s.notices().whiterun[0].taken);
    yes('U4 only the sender takes it down', /not yours/.test(s.say(CYRUS, '/unpin 1')));
    const down = s.say(ALICE, '/unpin 1');
    yes('U5 /unpin before delivery returns the 15 and keeps the fee',
        /The 15 gold for the courier comes back to you. The fee is not refunded/.test(down) &&
        w.gold(ALICE) === 145 && s.funds().whiterun === 15);
    yes('U5 and the letter is down with nothing left held', !!s.notices().whiterun[0].down &&
        s.notices().whiterun[0].pay === 0);
    yes('U6 a second /unpin pays nothing', /already down/.test(s.say(ALICE, '/unpin 1')) && w.gold(ALICE) === 145);
    yes('U7 only the two deleted fee shares leave circulation', total(w, s) === start - 20);
    const away = s.letter(ALICE, { pid: 140 }, 'For when you are back.');
    yes('U7 a friend who is not in the world can be written to, under the name the friends list keeps',
        /Your letter for Brynjolf is on the board/.test(away) && s.notices().whiterun[2].toPid === 140 &&
        s.notices().whiterun[2].to === 'Brynjolf');
    yes('U8 a notice taken down still pays nothing back',
        (function () {
          s.say(ALICE, '/notice Room to let :: Above the smithy.');
          const before = w.gold(ALICE);
          s.say(ALICE, '/unpin 4');
          return w.gold(ALICE) === before && !!s.notices().whiterun[3].down;
        })());
  });

  attempt('deleting the addressee of open and carried post', function () {
    const w = world();
    [ALICE, BOB, LYDIA, TWIN].forEach(w.add);
    w.befriend(ALICE, LYDIA);
    w.befriend(ALICE, TWIN);
    const reg = {};
    let s = boot(reg, w);
    s.letter(ALICE, LYDIA, WORDS);
    s.letter(ALICE, TWIN, 'For the other Lydia.');
    // A settled parcel has already had its goods and pay taken from the pack.
    s.notices().whiterun.push({ by: ALICE.pid, name: ALICE.name, job: true, letter: true,
      to: LYDIA.name, toPid: LYDIA.pid, at: Date.now(), pay: 19,
      parcel: { what: 'Bread', entry: { baseId: 11 }, count: 2 } });
    s.funds().whiterun += 19;
    s.say(BOB, '/take 3');
    yes('the parcel is carried and cannot yet be taken down by its sender',
      s.notices().whiterun[2].taken === BOB.pid && /already|job is taken/.test(s.say(ALICE, '/unpin 3')));
    const pending = { kind: 'letter', data: { made: { letter: true, to: LYDIA.name, toPid: LYDIA.pid } } };
    s.debits.push(pending);
    yes('release saves the register', s.release({ profile: pid => pid === LYDIA.pid }).saved);
    yes('release clears the recipient on a post whose pack save is still pending', !pending.data.made.to && pending.data.made.toPid === 0);
    s = boot(reg, w);
    const [letter, twin, parcel] = s.notices().whiterun;
    yes('the deleted name is gone on reload, not the namesake’s',
      !letter.to && letter.toPid === 0 && !parcel.to && parcel.toPid === 0 && twin.to === TWIN.name && twin.toPid === TWIN.pid);
    yes('the open letter and returned parcel are not offered as jobs',
      [1, 3].every(n => s.boardPanel(BOB.actor, BOB.pid).wall.some(p =>
        p.n === n && !p.job && !p.taken && !p.text.includes(LYDIA.name))));
    yes('the courier no longer holds the parcel', !parcel.taken && !parcel.takenName && !parcel.takenAt && !parcel.down);
    s.say(BOB, '/take 1');
    s.say(BOB, '/take 3');
    yes('the take command cannot claim either paper', !letter.taken && !parcel.taken);
    const before = w.gold(ALICE), courierBefore = w.gold(BOB);
    s.say(ALICE, '/unpin 3');
    yes('the sender gets only the nineteen courier gold and the parcel contents back in their box',
      parcel.down && w.gold(ALICE) === before + 19 && w.gold(BOB) === courierBefore &&
      (s.dropbox().whiterun?.items || []).some(it => it.forPid === ALICE.pid && it.count === 2 && it.entry.baseId === 11));
    s.say(ALICE, '/unpin 1');
    s.say(ALICE, '/unpin 3');
    yes('the open letter returns its fifteen and the parcel does not pay twice',
      letter.down && w.gold(ALICE) === before + 19 + 15);
  });

  attempt('loading post already cleared by the old deletion hook', function () {
    const w = world();
    [ALICE, BOB, TWIN].forEach(w.add);
    const stamp = Date.now();
    const base = { by: ALICE.pid, name: ALICE.name, job: true, letter: true,
      to: LYDIA.name, toPid: 0, at: stamp, pay: 15 };
    const contents = { what: 'Bread', entry: { baseId: 11 }, count: 2 };
    const carried = { taken: BOB.pid, takenName: BOB.name, takenAt: stamp };
    const reg = { funds: { whiterun: 87 }, notices: { whiterun: [
      { ...base, ...carried },
      { ...base, ...carried, parcel: contents, pay: 19 },
      { ...base, toPid: TWIN.pid },
      { ...base, ...carried, parcel: contents, pay: 19, at: stamp + 1 },
      { ...base, down: stamp, delivered: stamp },
      { ...base, toPid: undefined }
    ] } };
    const receipt = { kind: 'parcel-hand', data: { hold: 'whiterun', at: 3, stamp: stamp + 1, courier: BOB.pid } };
    let s = boot(reg, w, { pending: receipt });
    const [letter, parcel, twin, pending, delivered, unbound] = s.notices().whiterun;
    yes('old open post is saved without the stale addressee or courier',
      [0, 1, 3].every(i => { const n = reg.notices.whiterun[i]; return !n.to && !n.taken && !n.takenName && !n.takenAt; }));
    yes('the namesake, historical delivery and older unbound post are untouched',
      twin.to === TWIN.name && twin.toPid === TWIN.pid && delivered.to === LYDIA.name && unbound.to === LYDIA.name);
    yes('old post stays visible without the deleted name or a carry action',
      [1, 2].every(n => s.boardPanel(BOB.actor, BOB.pid).wall.some(p =>
        p.n === n && !p.job && !p.taken && !p.text.includes(LYDIA.name))));
    const before = w.gold(ALICE);
    const attemptDown = [];
    s.command('/unpin', ['/unpin', '4'], ALICE.actor, ALICE.pid, (_pid, line) => attemptDown.push(line));
    yes('an in-flight parcel keeps its receipt and cannot be refunded or boxed',
      attemptDown.some(line => /on its way/.test(line)) && JSON.stringify(s.debits) === JSON.stringify([receipt]) &&
      pending.at === receipt.data.stamp && pending.pay === 19 && !pending.down && !pending.parcel.boxed && w.gold(ALICE) === before);
    s = boot(reg, w);
    s.say(BOB, '/take 1'); s.say(BOB, '/take 2');
    yes('ordinary pickup refuses both old papers without assigning a courier',
      s.notices().whiterun.slice(0, 2).every(n => !n.taken));
    s.say(ALICE, '/unpin 1'); s.say(ALICE, '/unpin 2');
    s = boot(reg, w);
    s.say(ALICE, '/unpin 1'); s.say(ALICE, '/unpin 2');
    const returned = s.dropbox().whiterun?.items || [];
    yes('both papers refund only their held pay once and the parcel is boxed once for the sender',
      s.notices().whiterun.slice(0, 2).every(n => n.down && n.pay === 0) &&
      w.gold(ALICE) === before + letter.pay + parcel.pay && w.gold(BOB) === BOB.gold &&
      returned.length === 1 && returned[0].forPid === ALICE.pid && returned[0].count === 2 && returned[0].entry.baseId === 11);
  });

  attempt('the fee is the same for everybody', function () {
    const w = world();
    const poor = w.add({ actor: 0xff000130, pid: 130, name: 'Poor', gold: 34 });
    w.add(LYDIA);
    w.befriend(poor, LYDIA);
    const s = boot({}, w);
    yes('F1 34 gold does not buy a letter, and nothing is taken or posted',
        /A letter costs 35 gold and you do not have it/.test(s.letter(poor, LYDIA, 'hi')) &&
        w.gold(poor) === 34 && !(s.notices().whiterun || []).length && !s.funds().whiterun);
    yes('F2 a notice is 20',
        /cost 20 gold/.test(s.say(poor, '/notice hi :: hello')) && w.gold(poor) === 14);
    // A job is 30 and its reward (#2554): 14 gold buys neither, and nothing is taken.
    yes('F3 a job is 30 and its reward, and 14 gold does not buy one',
        /costs 31 gold, 30 for the board and the 1 reward/.test(s.say(poor, '/job 1 a job :: do it')) && w.gold(poor) === 14);
  });

}

// ------------------------------------------------------- where it is wired
{
  function list(name) {
    const m = new RegExp('const ' + name + ' = \\[([\\s\\S]*?)\\];').exec(gm);
    return m ? m[1] : '';
  }
  yes('the server answers /deliver, which the look prompt sends, and no help names it (#1595)',
      /'\/deliver'/.test(list('WORDS')) && list('PLAYER_WORDS').indexOf("'/deliver'") === -1);
  yes('a letter is written only through the board panel\'s submission, with no typed /letter left (#4834)',
      !/'\/letter'|'\/letter-post-v1'/.test(list('WORDS')) && !/word === '\/letter/.test(gm));
  yes('the chat hands /deliver to the property block with the other board words',
      /word === '\/deliver' \|\|\s*word === '\/dropjob' \|\| word === '\/unpin'\) \{/.test(gm));
  yes('the property block answers it',
      /if \(word === '\/deliver'\) \{ return deliver\(/.test(prop || ''));
}

// ------------------------------------------------------------- the data
{
  const doors = JSON.parse(read('game/data/doors.json'));
  const cell = doors.cells && doors.cells[NETCH];
  yes('the inn is vanilla Raven Rock\'s one inn, The Retching Netch, in doors.json',
      !!cell && cell.name === 'The Retching Netch' && cell.edid === 'DLC2RRTheRetchingNetch' && cell.interior === true);
  const traders = JSON.parse(read('game/data/merchant-traders.json'));
  const geldis = traders.byRef['18291:Dragonborn.esm'];
  const source = JSON.parse(read('game/data/npc-population.json')).npcs.find(row => row.ref === '18291:Dragonborn.esm');
  yes('the spot is the retained Cook, originally Geldis Sadri, at the same inn coordinates',
      !!geldis && !!source && source.name === 'Geldis Sadri' && geldis.name === 'Cook' &&
      geldis.cell === NETCH && Math.round(Number(geldis.pos[0])) === -39 && Math.round(Number(geldis.pos[1])) === -178);
  const sites = JSON.parse(read('game/data/guild-sites.json')).sites;
  const rr = sites.filter(function (x) { return x.bookHold === 'ravenrock'; })[0];
  yes('and it is the spot Raven Rock\'s guild site already names', !!rr && rr.cell === NETCH &&
      Math.round(rr.x) === -39 && Math.round(rr.y) === -178);
}

{
  const w=world(), reg={};
  [ALICE,LYDIA].forEach(w.add);
  w.befriend(ALICE,LYDIA);
  const api=boot(reg,w,{stewards:[ALICE.pid]});
  w.move(ALICE,WHITERUN_WORLD,WHITERUN);
  yes('steward sets the letter fee at the physical hold board',!api.say(ALICE,'/board fees whiterun 20,30,7,20,30')&&reg.boardFees.whiterun.letter===7);
  const said=api.letter(ALICE,LYDIA,'A short note.');
  yes('actual letter debit and receipt use the hold-specific fee',/That cost 22 gold: 7 for the board/.test(said)&&reg.boardFees.whiterun.letter===7);
}

// ------------------------------------------------------ the client's half
{
  const front = read('game/plugins/thornswood-front.js');
  const press = slice(front, '  function boardPress(e) {', '\n  }\n') || '';
  // Since #2298 only the board object itself opens the board, so a person or
  // an NPC under the crosshair (Geldis Sadri) answers E themselves.
  // Since #2516 the server answers E on its own board reference, so a person
  // or an NPC beside it (Geldis Sadri) answers E themselves.
  const gmAll = read('game/gamemode.js');
  yes('pressing E on a person or an NPC by a board answers them, so Geldis Sadri still trades',
      press === '' && gmAll.indexOf('propBoard.boardActivated(refrId, casterRefrId)') > 0);
  const page = read('game/ui/thornswood-board.js');
  yes('the board panel calls a letter a letter', /row\.letter \? 'Letter'/.test(page));
}

// ------------------------------------------------------------- the page
{
  const doc = read('docs/systems/noticeboards.md');
  yes('the page no longer says letters do not exist',
      doc.indexOf('do not exist') === -1 && doc.indexOf('A courier is not paid') === -1);
  yes('the page names Raven Rock\'s inn and says ten boards are seeded',
      doc.indexOf('The Retching Netch') !== -1 && doc.indexOf('Ten boards are seeded') !== -1);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
