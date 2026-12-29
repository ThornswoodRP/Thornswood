// test-1595-deliver.js
//
// #1595. A letter is written on the board panel and handed over from the
// look prompt, never typed. Patrick, 4 Oct: "no more commands for things
// [people] do"; on the issue, /deliver "becomes a key on the look prompt,
// shown while you carry a letter for the person under the crosshair, and
// posting a letter moves into the board panel".
//
// Which key was not said. The question is on the issue, and its suggested
// answer is built: E, Skyrim's own Activate, on the person, because every
// letter is already taken and U on a person is Let sleep here (#1603),
// which can be up at the same time. DELIVER_KEY in the front plugin moves it.
//
// What is checked: the server marks the person you carry a letter for on
// the near list (`d`, from lettersCarried); the prompt draws Hand over the
// letter only then, and its key sends /deliver with their form id; Write a
// letter on the board panel sends the private submission with the profile
// id of the friend picked (#4834); the server's own lines and every help
// list stop naming /letter and /deliver; and the lines the panel and the
// prompt send still post and deliver. The mark and the hand over follow the
// character the letter is for, by profile: another with the same name is
// never marked (#4834).
//
// The real functions, lifted out of game/gamemode.js and
// game/plugins/thornswood-front.js, over a pretend engine. Read only.
'use strict';
const REPO_DIR = require('path').join(__dirname, '..');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').split(CR).join(''); };
const gm = process.env.GM ? fs.readFileSync(process.env.GM, 'utf8').split(CR).join('') : read('game/gamemode.js');
const front = read('game/plugins/thornswood-front.js');
const page = read('game/ui/thornswood-board.js');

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
function code(src) {
  return String(src || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1 ');
}
const NAMES_A_LETTER_WORD = /\/(letter|deliver)\b/;

const prop = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
const SOCIAL = slice(gm, '// ==== thornswood social:', '// ==== end thornswood social ====');
const character = slice(gm, '// ==== thornswood character ====', '// ==== end thornswood character ====');
yes('the property, social and character blocks are in the gamemode', !!prop && !!SOCIAL && !!character);
if (!prop || !SOCIAL || !character) { done(); return; }

function fn(name) {
  const head = '\n  function ' + name + '(';
  const a = prop.indexOf(head);
  if (a < 0 || prop.indexOf(head, a + 1) >= 0) { return null; }
  const b = prop.indexOf('\n  }\n', a + 1);
  return b < 0 ? null : prop.slice(a + 1, b + 4);
}
const NAMES = ['payHeld', 'sealed', 'letterAddressee', 'letterAddressees', 'letterToPid', 'validLetterWords',
               'submitBoard', 'boardOwnerMatches', 'boardSubmissionCut', 'postWords', 'post', 'board', 'take',
               'jobsOf', 'dropJob', 'takedown', 'unpin', 'postLetter', 'deliver', 'letterReach', 'lettersCarried',
               'boardHere', 'nearestBoard', 'wallOf', 'boardPanel', 'moveBoard', 'command',
               'haulTenth', 'haulText',
               // The letters somebody was handed, for the inbox (#9817).
               'lettersOf', 'letterKept', 'lettersView',
               // Who is in the world, for the tick that pays what is owed into a pack (#4258).
               'profileOf', 'onlineActorOf'];
const lifted = {};
const missing = [];
NAMES.forEach(function (n) { lifted[n] = fn(n); if (!lifted[n]) { missing.push(n); } });
yes('every piece of the letter is in the property block, once' +
    (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''), missing.length === 0);
const fees = slice(prop, '  var NOTICE_FEE = ', 'var LETTER_REACH = 700;');
const holds = slice(prop, '  var LEDGER_HOLDS = [', '];');
// The company's cut of a haul is its terms now (#512, #2695), read by the company terms block.
const COMPANY = require('./fixtures/company-block').companyApi(gm);
const PACK_FIRST = require('./fixtures/pack-first');
const seeding = (function () {
  const a = prop.indexOf('  var BOARD_REACH = 400;');
  const b = prop.indexOf('  /** The hold whose board somebody is standing at', a);
  return (a < 0 || b < 0) ? null : prop.slice(a, b);
})();
const chargenLine = gm.split('\n').find(function (l) { return l.indexOf('const CHARGEN = ') === 0; });
const PASSAGES = chargenLine ? JSON.parse(chargenLine.slice('const CHARGEN = '.length).replace(/;$/, '')).towns : null;
yes('the fees, the ledgers, the seeding and the town table read', !!fees && !!holds && !!COMPANY && !!seeding && !!PASSAGES);
if (missing.length || !fees || !holds || !COMPANY || !seeding || !PASSAGES) { done(); return; }

const GOLD = 15;
const TAMRIEL = '3c:Skyrim.esm';
// Whiterun's and Riften's boards stand inside their walled cities (#2516).
const WHITERUN_WORLD = '1a26f:Skyrim.esm';
const RIFTEN_WORLD = '16bb4:Skyrim.esm';
const WHITERUN = [23139.4, -7891.7, -3494.4];
const WORDS_OF_IT = 'Meet me at the Drunken Huntsman at dusk.';

/* The engine: packs, names, places, who is online and the properties written to a person. */
function world() {
  const people = {};
  const online = [];
  const props = {};
  const w = {
    people: people, online: online, props: props,
    add: function (p) {
      people[p.actor] = { pid: p.pid, name: p.name, cell: p.cell || WHITERUN_WORLD,
                          pos: (p.pos || WHITERUN).slice(), pack: [{ baseId: GOLD, count: p.gold }] };
      online.push(p.actor);
      return p;
    },
    move: function (p, pos) { people[p.actor].pos = pos.slice(); },
    gold: function (p) {
      return people[p.actor].pack.reduce(function (s, e) { return s + (e.baseId === GOLD ? e.count : 0); }, 0);
    },
    mp: standInEngine({
      makeProperty: function () { },
      get: function (id, key) {
        if (id === 0 && key === 'onlinePlayers') { return online.slice(); }
        const p = people[id];
        if (!p) { return undefined; }
        if (key === 'inventory') { return { entries: JSON.parse(JSON.stringify(p.pack)) }; }
        if (key === 'appearance') { return { name: p.name }; }
        if (key === 'worldOrCellDesc') { return p.cell; }
        if (key === 'pos') { return p.pos.slice(); }
        if (key === 'profileId') { return p.pid; }
        const k = id + ':' + key;
        return Object.prototype.hasOwnProperty.call(props, k) ? JSON.parse(props[k]) : undefined;
      },
      set: function (id, key, v) {
        if (key === 'inventory') { people[id].pack = JSON.parse(JSON.stringify(v.entries)); return; }
        props[id + ':' + key] = JSON.stringify(v);
      }
    })
  };
  // A post takes out of the pack through packFirst, with receipts (#4901).
  PACK_FIRST.receipts(w.mp);
  return w;
}

/* The real social block in a sandbox over the engine. */
function social(w) {
  const ctx = {
    mp: w.mp, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, Math: Math, Date: Date,
    isFinite: isFinite, parseInt: parseInt, isNaN: isNaN,
    console: { log: function () { }, error: function () { } },
    guard: function (name, f) { return f; },
    setInterval: function () { return 1; }, clearInterval: function () { },
    notify: function () { }, say: function () { }, log: function () { }
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  ctx.__thornswoodCompany = COMPANY;
  vm.runInContext(SOCIAL, ctx, { filename: 'gamemode.js social' });
  return ctx;
}

/* One boot of the board, over the real social block. */
function boot(w) {
  const reg = {};
  const ctx = social(w);
  const body = [
    'var boxes = {};', 'var funds = {};', 'var notices = {};', 'var GOLD_ID = ' + GOLD + ';',
    holds, fees, seeding,
    'var dropbox = {}; var BOX_LOG_KEEP = 100;', 'var keptLetters = null; var letterReads = {};', fn('dropboxOf'), fn('boxLog'),
    'function save() { }',
    'function refreshPanel() { }',
    (/  var BOARD_OWNER_CHANGED = [^\n]*\n/.exec(prop) || [''])[0],
    'function cancelHaul() { return true; }', 'function haulCmd() { return true; }',
    ['deeds', 'setLock', 'mold', 'moldHere', 'cutKey', 'here', 'claim', 'officeCmd',
     'evict', 'boxCmd', 'rentCmd', 'sleepHere'].map(function (n) { return 'function ' + n + '() { return true; }'; }).join('\n')
  ];
  NAMES.forEach(function (n) { body.push(lifted[n]); });
  // A post takes out of the pack through packFirst (#4901): tests/fixtures/pack-first.js.
  body.push(PACK_FIRST.pieces(prop));
  body.push('return { packTick: packTick, boards: boards, notices: function () { return notices; }, command: command, ' +
            'lettersCarried: lettersCarried, submitBoard: submitBoard, lettersView: lettersView, funds: function () { return funds; } };');
  const make = new Function('reg', 'mp', 'plog', 'loadPart', 'PASSAGES', 'g', 'isSteward', body.join('\n'));
  const api = make(reg, w.mp, function () { }, function (k, fb) { return fb; }, PASSAGES, ctx, function () { return false; });
  ctx.__thornswoodProperty = { lettersCarried: api.lettersCarried };
  api.ctx = ctx;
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
  /* Write a letter on the panel (#4834): the submission with the profile id the pick sends. */
  let request = 0;
  api.letter = function (p, to, words) {
    const said = [];
    const tell = function (pid, m) { api.every.push(m); if (pid === p.pid) { said.push(m); } };
    request++;
    const id = ('0'.repeat(32) + request.toString(16)).slice(-32);
    const owner = [p.pid, w.mp.getDescFromId(p.actor), w.mp.getActorRuntimeIdentity(p.actor)];
    api.submitBoard(['letter', id, 'whiterun', owner, String(to.pid), words], p.actor, p.pid, tell);
    api.packTick();
    return said.join('\n');
  };
  /* Two people become friends, through the real social block (#7476). */
  api.befriend = function (a, b) { ctx.__thornswoodSocial.befriend(a.actor, b.actor); };
  /* What the near list tells `p` about `them`, after one tick. */
  api.near = function (p, them) {
    ctx.__thornswoodSocial.nearTick();
    const v = w.mp.get(p.actor, 'thornswoodNear');
    return (v && v.w && v.w[them.actor.toString(16)]) || null;
  };
  return api;
}

const ALICE = { actor: 0xff000101, pid: 101, name: 'Alice', gold: 200 };
const BOB = { actor: 0xff000102, pid: 102, name: 'Bob', gold: 10 };
const LYDIA = { actor: 0xff000103, pid: 103, name: 'Lydia Stormblade', gold: 0 };
const CYRUS = { actor: 0xff000104, pid: 104, name: 'Cyrus', gold: 50 };
const LYLE = { actor: 0xff000105, pid: 105, name: 'Lyle', gold: 0 };
// Another character with Lydia's name (#4834).
const TWIN = { actor: 0xff000106, pid: 106, name: 'Lydia Stormblade', gold: 0 };

// ------------------------------------------------- what the server marks
attempt('who carries a letter for whom', function () {
  const w = world();
  [ALICE, BOB, LYDIA, CYRUS, LYLE, TWIN].forEach(w.add);
  const s = boot(w);
  [LYDIA, CYRUS, LYLE].forEach(function (p) { s.befriend(ALICE, p); });
  yes('M1 nobody carries anything on an empty board', !s.lettersCarried().carries(BOB.pid, LYDIA.pid) &&
      !s.near(BOB, LYDIA).d);

  // What Write a letter sends: the profile id of the friend picked (#4834).
  const posted = s.letter(ALICE, LYDIA, WORDS_OF_IT);
  yes('M2 the panel\'s submission posts the letter, for the friend picked', /Your letter for Lydia Stormblade is on the board/.test(posted) &&
      s.notices().whiterun[0].to === 'Lydia Stormblade' && s.notices().whiterun[0].toPid === LYDIA.pid &&
      s.notices().whiterun[0].text === WORDS_OF_IT && w.gold(ALICE) === 165);
  s.say(ALICE, '/job 5 Clear the cellar :: Rats, and a lot of them.');
  yes('M3 a letter on the board that nobody has taken is carried by nobody',
      !s.lettersCarried().carries(BOB.pid, LYDIA.pid) && !s.near(BOB, LYDIA).d);

  s.say(BOB, '/take 1');
  s.say(CYRUS, '/take 2');
  const c = s.lettersCarried();
  yes('M4 the courier carries it for Lydia Stormblade, by her profile', c.carries(BOB.pid, LYDIA.pid));
  yes('M4 and for nobody else: not Cyrus, not Lyle, not another Lydia Stormblade (#4834)',
      !c.carries(BOB.pid, CYRUS.pid) && !c.carries(BOB.pid, LYLE.pid) && !c.carries(BOB.pid, TWIN.pid) &&
      !c.carries(BOB.pid, 'Lydia Stormblade'));
  yes('M5 somebody carrying a plain job carries no letter', !c.carries(CYRUS.pid, LYDIA.pid) &&
      !c.carries(CYRUS.pid, ALICE.pid));
  yes('M6 the near list marks Lydia for the courier with d, and nobody else for anybody, her namesake included',
      s.near(BOB, LYDIA).d === 1 && !s.near(BOB, CYRUS).d && !s.near(BOB, LYLE).d && !s.near(BOB, TWIN).d &&
      !s.near(CYRUS, LYDIA).d && !s.near(LYDIA, BOB).d && !s.near(ALICE, LYDIA).d);

  s.say(BOB, '/dropjob 1');
  yes('M7 handed back, it is not carried and the mark goes', !s.lettersCarried().carries(BOB.pid, LYDIA.pid) &&
      !s.near(BOB, LYDIA).d);
  s.say(BOB, '/take 1');
  yes('M7 and taken again, the mark comes back', s.near(BOB, LYDIA).d === 1);

  // The line the prompt's key sends: their form id.
  w.move(BOB, [WHITERUN[0] + 300, WHITERUN[1], WHITERUN[2]]);
  w.move(LYDIA, [WHITERUN[0] + 900, WHITERUN[1], WHITERUN[2]]);
  w.move(TWIN, [WHITERUN[0] + 800, WHITERUN[1], WHITERUN[2]]);
  const twin = s.say(BOB, '/deliver ' + TWIN.actor.toString(16));
  yes('D0 her namesake within reach is refused: nothing handed, nothing paid, the words unread (#4834)',
      /A stranger is not who it is for\. What you carry is for Lydia Stormblade\. Nothing was handed over\./.test(twin) &&
      w.gold(BOB) === 10 && !s.notices().whiterun[0].delivered &&
      s.every.join(' ').indexOf('Huntsman') === -1);
  const said = s.say(BOB, '/deliver ' + LYDIA.actor.toString(16));
  yes('D1 the prompt\'s line hands the letter over with her form id, and pays the courier',
      /You hand Lydia Stormblade the letter\. 15 gold is yours\./.test(said) && w.gold(BOB) === 25 &&
      !!s.notices().whiterun[0].delivered);
  const read = s.every.filter(function (m) { return /^A letter from Alice/.test(String(m)); }).join(' ');
  yes('D1 Lydia, who is not the courier\'s friend, reads the letter as handed over by a stranger (' + read.slice(0, 50) + ')',
      /^A letter from Alice, handed to you by a stranger:/.test(read) && read.indexOf('Bob') === -1);
  yes('D1 her inbox keeps it as brought by a stranger', s.lettersView(LYDIA.pid, LYDIA.actor).list.map(function (l) { return l.by; }).join() === 'a stranger');
  s.befriend(LYDIA, BOB);
  yes('D1 and once she and the courier are friends, by his name', s.lettersView(LYDIA.pid, LYDIA.actor).list.map(function (l) { return l.by; }).join() === 'Bob');
  yes('D2 delivered, it is carried no more and the prompt loses the row',
      !s.lettersCarried().carries(BOB.pid, LYDIA.pid) && !s.near(BOB, LYDIA).d);
  yes('D3 a delivered letter cannot be handed over again',
      /You are not carrying a letter/.test(s.say(BOB, '/deliver ' + LYDIA.actor.toString(16))) && w.gold(BOB) === 25);

  // Taken down by the sender: carried by nobody.
  s.letter(ALICE, CYRUS, 'again');
  s.say(BOB, '/take 3');
  yes('D4 a second letter, for Cyrus, marks Cyrus', s.near(BOB, CYRUS).d === 1);
  s.say(BOB, '/dropjob 3');
  s.say(ALICE, '/unpin 3');
  yes('D5 taken down, it is carried by nobody', !s.near(BOB, CYRUS).d);

  yes('S1 nothing anybody was told names /letter or /deliver',
      s.every.length > 8 && s.every.every(function (m) { return !NAMES_A_LETTER_WORD.test(String(m)); }));
  yes('S2 the courier taking a letter is told to use the prompt\'s key',
      (function () {
        s.letter(ALICE, LYLE, 'hello');
        const t = s.say(CYRUS, '/take 4');
        return /look at them within about 10 metres, and hand it over with the key the prompt shows/.test(t);
      })());
  yes('S3 /deliver with nobody names no command, and a typed /letter is no line the server answers (#4834)',
      s.say(CYRUS, '/deliver') === 'Look at the person the letter is for, and use the key the prompt shows.' &&
      s.say(ALICE, '/letter "Lyle" hello') === null);
});

// ---------------------------------------------------------------- the words
attempt('the words', function () {
  function arrayOf(name) {
    const m = new RegExp('^const ' + name + ' = (\\[[\\s\\S]*?\\]);$', 'm').exec(gm);
    if (!m) { return null; }
    try { return new Function('return ' + m[1])(); } catch (e) { return null; }
  }
  const WORDS = arrayOf('WORDS');
  const PLAYER_WORDS = arrayOf('PLAYER_WORDS');
  yes('W1 the server answers /deliver, the line the prompt sends, and no typed /letter (#4834)',
      !!WORDS && WORDS.indexOf('/letter') === -1 && WORDS.indexOf('/letter-post-v1') === -1 &&
      WORDS.indexOf('/deliver') !== -1 && /word === '\/deliver' \|\|/.test(character) && !/'\/letter/.test(character));
  yes('W2 and the list named to everybody names neither', !!PLAYER_WORDS &&
      PLAYER_WORDS.indexOf('/letter') === -1 && PLAYER_WORDS.indexOf('/deliver') === -1);
  let told = '';
  ['take', 'postLetter', 'deliver', 'lettersCarried'].forEach(function (n) {
    (code(lifted[n]).match(/'(?:[^'\\]|\\.)*'/g) || []).forEach(function (str) {
      if (NAMES_A_LETTER_WORD.test(str)) { told += ' ' + n + ': ' + str; }
    });
  });
  yes('W3 no line the letter functions say names /letter or /deliver' + told, told === '');
  const pages = read('docs/systems/noticeboards.md');
  yes('W4 the page names the form and the key, and tells nobody to type a letter\'s line',
      /Write a letter, with who it is for and the\s+words/.test(pages) &&
      /E, Hand over a letter/.test(pages) && !/`\/letter|`\/deliver/.test(pages));
  const commands = read('docs/systems/commands.md');
  yes('W5 the commands page says nobody is told of /deliver, and has no /letter row',
      /\| `\/deliver <id>` \| Anybody \|[^\n]*\| Nowhere\.[^\n]*Never in the list or the help\. \| #1595 \|/.test(commands) &&
      !/`\/letter/.test(commands));
  yes('W7 the systems page lists E on the look prompt',
      /E to hand over a letter you carry for\s+them/.test(read('docs/GAME-SYSTEMS.md')));
});

// ------------------------------------------------------------ the look prompt
attempt('the look prompt', function () {
  const deliverPress = slice(front, '  function deliverPress(e) {', '\n  }\n');
  const lookVerb = slice(front, '  function lookVerb(cmd) {', '\n  }\n');
  const deliverName = slice(front, '  function deliverName() {', '\n  }\n');
  const keyName = slice(front, '  function keyName(code) {', '\n  }\n');
  const keyM = /\n  const DELIVER_KEY = (\d+);\n/.exec(front);
  yes('P1 the pieces are in the front plugin, and the key is Activate (0) as the suggested answer',
      !!deliverPress && !!lookVerb && !!deliverName && !!keyName && !!keyM && keyM[1] === '0');
  if (!deliverPress || !lookVerb || !deliverName || !keyName) { return; }

  function rig(opts) {
    const sent = [];
    const T = { ready: true, js: function (src) { const m = /say\(("[^"]*")\)/.exec(src); if (m) { sent.push(JSON.parse(m[1])); } return true; } };
    const sp = { Input: { getMappedKey: function (name) { return name === 'Activate' ? (opts.activate || 18) : 0; } } };
    const make = new Function('T', 'sp', 'near', 'lookingAt', 'claims', 'busy',
      'const DELIVER_KEY = 0; const ini = '+JSON.stringify('LookActionLetter='+(opts.key||18))+';\n' +
      slice(front, '  function iniNumber(text, key, fallback) {', '\n  }\n') + require('./fixtures/look-actions')(front).bindings +
      'function nearList() { return near; }\n' +
      'function busyMenuOpenNow() { return busy; }\n' +
      'function note() { }\nfunction say() { }\n' +
      keyName + deliverName + lookVerb + deliverPress +
      'return { press: deliverPress, name: function(){return lookKey("Letter");} };');
    const api = make(T, sp, opts.near || null, opts.looking || '', opts.claims || {}, opts.busy || '');
    api.sent = sent;
    return api;
  }
  const HEX = 'ff000103';
  const withLetter = {}; withLetter[HEX] = { n: 'Lydia Stormblade', d: 1 };
  const without = {}; without[HEX] = { n: 'Lydia Stormblade' };
  const ACT = { userEventName: 'Activate', code: 18 };

  let r = rig({ near: withLetter, looking: HEX });
  yes('P2 E on the person you carry a letter for sends /deliver with their form id',
      r.press(ACT) === true && r.sent.length === 1 && r.sent[0] === '/deliver ' + HEX);
  r = rig({ near: without, looking: HEX });
  yes('P3 E on somebody you carry nothing for falls through to the board, the driver and the trader',
      r.press(ACT) === false && r.sent.length === 0);
  r = rig({ near: withLetter, looking: '' });
  yes('P4 E with nobody under the crosshair falls through', r.press(ACT) === false && r.sent.length === 0);
  r = rig({ near: withLetter, looking: HEX });
  yes('P5 any other key does nothing here', r.press({ userEventName: 'Jump', code: 57 }) === false &&
      r.press({ code: 22 }) === false && r.sent.length === 0);
  r = rig({ near: withLetter, looking: HEX, claims: { chat: true } });
  yes('P6 not while the chat has the keyboard', r.press(ACT) === false && r.sent.length === 0);
  r = rig({ near: withLetter, looking: HEX, busy: 'InventoryMenu' });
  yes('P7 not over a menu', r.press(ACT) === false && r.sent.length === 0);
  r = rig({ near: withLetter, looking: HEX, key: 22 });
  yes('P8 the saved Letter binding moves it to that key',
      r.press(ACT) === false && r.press({ code: 22 }) === true && r.sent[0] === '/deliver ' + HEX && r.name() === 'U');
  yes('P9 the action key is independent of Skyrim Activate, E by default', rig({}).name() === 'E' &&
      rig({ activate: 19 }).name() === 'E');

  const drawPrompt = slice(front, '  function drawPrompt(row) {', '\n  }\n');
  yes('P10 the prompt draws Hand over a letter only for a row the server marked, and redraws when the mark moves',
      !!drawPrompt && /\(row\.d \? keyRow\('Letter', LOOK_LABELS\.Letter, false\) : ''\)/.test(drawPrompt) &&
      /'\|' \+ \(row\.d \|\| 0\)/.test(drawPrompt));
  const keys = slice(front, "  sp.on('buttonEvent', guard('keys', (e) => {", '\n  }));\n');
  const at = keys ? keys.indexOf('if (lookActionPress(e)) return;') : -1;
  yes('P11 the key handler asks it before the board, the driver and the trader take E',
      at > 0 && at < keys.indexOf('if (driverPress(e)) return;') && at < keys.indexOf('if (merchantPress(e)) return;'));
});

// -------------------------------------------------------------- the board panel
attempt('Write a letter', function () {
  let parses = true;
  try { new vm.Script(page); new vm.Script(front); } catch (e) { parses = false; }
  yes('B1 the board panel and the front plugin parse', parses);
  yes('B2 the panel has Write a letter: who it is for, picked from your friends, and the words, held to 600',
      page.includes("heading('Write a letter')") && /addressee\('to', 'Letter recipient', v\.to, to\)/.test(page) &&
      /var LETTER_CHARS = 600;/.test(page) && /area\('letter', 'Letter text', v\.letter, LETTER_CHARS/.test(page) &&
      /doing\('letter', 'Send it'/.test(page));
  const branch = slice(page, "    if (verb === 'letter') {", '\n    }\n');
  yes('B3 the panel sends the private letter request with the profile picked', !!branch &&
      /sendSubmission\('letter', \[to, letter\]\)/.test(branch));
  const voice = read('voice/voice-server.js');
  const cap = Number((/const COMMAND_CHARS = (\d+);/.exec(voice) || [])[1]);
  const carry=require('./fixtures/chat-relay-cut')(voice);
  const privateLongest='/board-submit-v1 '+JSON.stringify(['letter','a'.repeat(32),'windhelm',[1000,'delivery-fixture','1'],'9'.repeat(16),'雪'.repeat(600)]);
  yes('B4 the private JSON letter fits the unchanged relay bound ('+cap+')',privateLongest.length<=cap&&carry(privateLongest)===privateLongest);
  if (branch) {
    const mounted=require('./fixtures/panel-page')();
    mounted.win.crypto={getRandomValues:a=>require('node:crypto').randomFillSync(a)};
    mounted.run('bridge',read('game/ui/thornswood-bridge.js'));
    mounted.run('board',page);
    mounted.win.thornswoodBoard.setData({me:1000,boardSubmissions:{owner:{profileId:1000,actorDesc:'delivery-fixture',runtime:'1'},results:[]},board:{hold:'windhelm',where:'Windhelm',here:true,
      x:1,y:2,z:3,wall:[],jobs:[],dests:[],arrivals:[],submit:[],
      letterTo:[{pid:103,name:'Lydia Stormblade'},{pid:106,name:'Lydia Stormblade'}]}});
    mounted.win.thornswoodBoard.open();
    mounted.doc.querySelector('[data-section="letter"]').click();
    const pick=mounted.doc.getElementById('ts-board-to');
    const shown=pick?pick.innerHTML:'';
    yes('B5 the pick lists each friend once, by profile, and names the profile when two share a name',
      !!pick&&pick.tagName==='SELECT'&&/<option value=""[^>]*>Who it is for<\/option>/.test(shown)&&
      /<option value="103">Lydia Stormblade, profile 103<\/option>/.test(shown)&&
      /<option value="106">Lydia Stormblade, profile 106<\/option>/.test(shown));
    const recipient='106';
    pick.value=recipient;
    mounted.doc.getElementById('ts-board-letter').value=WORDS_OF_IT;
    const button=mounted.doc.querySelector('[data-do="letter"]');
    yes('B5 the actual open board owns its mounted letter control',
      !!button&&mounted.doc.getElementById('ts-board').contains(button)&&typeof button.onclick==='function');
    if(button){
      const event=mounted.fire(button,'click','');
      if(!event.defaultPrevented&&button.onclick)button.onclick.call(button,event);
    }
    const sent=mounted.sent.length===1&&mounted.sent[0].startsWith('/board-submit-v1 ')?JSON.parse(mounted.sent[0].slice('/board-submit-v1 '.length)):null;
    yes('B5 the private request carries the profile picked and the words as written',!!sent&&sent[0]==='letter'&&/^[0-9a-f]{32}$/.test(sent[1])&&sent[2]==='windhelm'&&JSON.stringify(sent[3])===JSON.stringify([1000,'delivery-fixture','1'])&&sent[4]===recipient&&sent[5]===WORDS_OF_IT);
  }
});

done();
