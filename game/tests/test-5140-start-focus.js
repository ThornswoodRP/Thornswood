// test-5140-start-focus.js
//
//     node game/tests/test-5140-start-focus.js
//
// The character choice at the game's start (#5140). On 31 Oct the engine
// showed and focused the page about 25 seconds before the plugins ran, with
// no cursor, so the menu looked frozen, and a click at the middle of the
// screen picked the character drawn there. The engine now gives the page a
// cursor of its own from its first picture and hands it a click only where
// that was drawn (#10410, fork misc/tests/node/test_browser_start_focus.js).
// This holds the page's half: until the front has said anything to it, the
// line under the slots says the game is still loading, and a pick is kept and
// said there; the first word from the front sends the pick, or clears the
// line. The page builds itself from innerHTML, so it is read, not drawn, as
// test-start-screen.js explains.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8').split(CR).join(''); }
// Its colours come from thornswood-theme.js, which index.html loads before it.
const page = read('game/ui/thornswood-theme.js') + '\n' + read('game/ui/thornswood-select.js');
const front = read('game/plugins/thornswood-front.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function body(src, sig) {
  const at = src.indexOf(sig);
  if (at < 0) return '';
  const open = src.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  return '';
}

const m = /var LOADING_WORDS = '([^']+)';/.exec(page);
const words = m ? m[1] : '';
yes('the page has a still-loading line', !!words);
yes("it says the game is still loading ('" + words + "')", /still loading/.test(words));
yes('it has no em dash and never the word the house rules forbid',
    words.indexOf(String.fromCharCode(0x2014)) < 0 && !new RegExp('pla' + 'yer', 'i').test(words));
yes('the page starts with the front out unless the front wrote the list',
    /var frontIn = LIST\.front === true;/.test(page));
yes('draw() shows the still-loading line while the front is out, and nothing once it is in',
    /if \(!sent\) \{ if \(early\) status\(earlyWords\(\), 'good'\); else status\(frontIn \? '' : LOADING_WORDS\); \}/.test(page) &&
    !/if \(!sent\) status\(''\);/.test(page));

const here = body(page, 'function frontHere()');
yes('frontHere marks the front in and clears only its own line', /frontIn = true;/.test(here) &&
    /if \(!sent && elStatus\.textContent === LOADING_WORDS\) status\(''\);/.test(here));
yes('the front\'s once a second keys() marks it in after recording focus',
    /keysHere = !!on;\s*keysSaidAt = Date\.now\(\);\s*frontHere\(\);/.test(body(page, 'function keysSay(on, ask)')));
yes('so do its go() and line()', /function go\(\) \{\s*frontHere\(\);/.test(page) &&
    /function lineSays\(what\) \{\s*frontHere\(\);/.test(page));
yes('play() sends no pick before the front is in',
    body(page, 'function play()').indexOf('if (!frontIn)') >= 0 &&
    body(page, 'function play()').indexOf('if (!frontIn)') < body(page, 'function play()').indexOf('picked = e.id'));

yes('the front marks a list it writes itself (a page it reloads or brings back)',
    /list\.front = true;\s*if \(has !== 'list' \|\| menuAgain\)/.test(front));
yes('the front still focuses the page when it shows the choice',
    /sp\.browser\.setVisible\(true\);\s*sp\.browser\.setFocused\(true\);/.test(front));
yes('and still says keys() once a second while the choice is up',
    /window\.thornswoodSelect&&window\.thornswoodSelect\.keys\(/.test(front));

// ------------------------------------------------------------ run the page
// The same stand-in page as test-1157-session-ends.js: enough for the page to
// build itself, draw the slots and say what it says.
const vm = require('vm');
function pageRun(list) {
  const made = [];
  const sent = [];
  function node(tag) {
    const kids = {};
    const n = {
      tag: tag, style: {}, textContent: '', innerHTML: '', className: '', dataset: {}, children: [], childNodes: [],
      classList: { add: function () { }, remove: function () { }, contains: function () { return false; }, toggle: function () { } },
      querySelector: function (sel) { return kids[sel] || (kids[sel] = node(sel)); },
      querySelectorAll: function () { return []; },
      addEventListener: function () { }, removeEventListener: function () { },
      appendChild: function (c) { return c; }, removeChild: function () { }, insertBefore: function (c) { return c; },
      setAttribute: function () { }, getAttribute: function () { return null; }, removeAttribute: function () { },
      focus: function () { }, blur: function () { }, play: function () { return Promise.resolve(); }, pause: function () { }, load: function () { },
      getBoundingClientRect: function () { return { left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }; },
      contains: function () { return false; }, parentNode: null, kids: kids
    };
    made.push(n);
    return n;
  }
  const win = {
    THORNSWOOD_SELECT: list,
    skyrimPlatform: { sendMessage: function () { sent.push(Array.prototype.slice.call(arguments)); } },
    addEventListener: function () { }, innerWidth: 1920, innerHeight: 1080,
    getComputedStyle: function () { return {}; },
    localStorage: { getItem: function () { return null; }, setItem: function () { } }
  };
  win.window = win;
  const doc = { createElement: function (t) { return node(t); }, createTextNode: function () { return node('#text'); },
                getElementById: function () { return null; },
                head: node('head'), body: node('body'), documentElement: node('html'),
                addEventListener: function () { }, querySelector: function (s) { return node(s); },
                querySelectorAll: function () { return []; } };
  const box = { window: win, document: doc, console: { log: function () { } },
                setInterval: function () { return 1; }, clearInterval: function () { },
                setTimeout: function () { return 1; }, clearTimeout: function () { },
                performance: { timeOrigin: Date.now(), now: function () { return 0; } },
                Date: Date, Math: Math, JSON: JSON, Number: Number, String: String, Array: Array, Object: Object,
                navigator: {}, location: { href: '' }, requestAnimationFrame: function () { } };
  vm.createContext(box);
  let threw = '';
  try { vm.runInContext(page, box); } catch (e) { threw = String(e && e.stack || e); }
  const holder = made.filter(function (n) { return n.kids['.status']; })[0];
  return { threw: threw, sent: sent, win: win, status: holder ? holder.kids['.status'] : null,
           quit: holder ? holder.kids['.quit'] : null,
           bins: function () { return made.filter(function (n) { return n.title === 'Forget this character'; }); },
           // Each card's own button, the only thing that picks it. draw() makes them again, the newest last.
           get plays() { return made.filter(function (n) { return /^btn2( main)?$/.test(n.className) && typeof n.onclick === 'function'; }); } };
}
function wants(r) {
  return r.sent.filter(function (m) { return m[0] === 'thornswood-front' && /^select:want /.test(String(m[1])); }).length;
}
function wanted(r) {
  return r.sent.filter(function (m) { return m[0] === 'thornswood-front' && /^select:want /.test(String(m[1])); })
    .map(function (m) { return Number(String(m[1]).slice(12)); });
}
const CHARS = [{ profileId: 858917097, name: 'Bjorn', slot: 1 }];
const TWO = CHARS.concat([{ profileId: 858917098, name: 'Runa', slot: 2 }]);

{
  // The page as the launcher wrote it, up before any plugin: 31 Oct's case.
  const P = pageRun({ characters: CHARS, intro: false });
  yes('the launcher\'s page runs' + (P.threw ? ': ' + P.threw : ''), !P.threw);
  yes('it says the game is still loading under the slots', !!P.status && P.status.textContent === words);
  const play = P.plays[0];
  yes('a character\'s Play button is drawn', !!play);
  // The front's first word, its once a second keys().
  P.win.thornswoodSelect.keys(true);
  yes('the front\'s first keys() takes the still-loading line away', P.status.textContent === '');
  yes('and picks nobody by itself', wants(P) === 0);
  if (play) { play.onclick(); }
  yes('and then a click picks, through the seat check', wants(P) === 1);
}
{
  // A pick made while the game loads (#10410).
  const P = pageRun({ characters: TWO, intro: false });
  P.plays[1].onclick();
  yes('a click before the front is in is not sent, since nobody is there to take it', wants(P) === 0);
  yes("the line says who will join ('" + P.status.textContent + "')",
      P.status.textContent === 'Joining as Runa once the game has loaded.');
  yes('and the page says so to the front log',
      P.sent.some(function (m) { return m[0] === 'thornswood-front' && String(m[1]) === 'select:picked before the front was in, kept until it is'; }));
  P.win.thornswoodSelect.keys(true);
  yes('the front\'s first word sends that pick, once', JSON.stringify(wanted(P)) === '[858917098]');
  P.win.thornswoodSelect.keys(true);
  yes('and its next word sends nothing more', wants(P) === 1);
}
{
  // A second thought before the game has loaded.
  const P = pageRun({ characters: TWO, intro: false });
  P.plays[1].onclick();
  // draw() builds the slots again, so the newest two are the ones up.
  P.plays[P.plays.length - 2].onclick();
  yes('another slot can be picked instead', P.status.textContent === 'Joining as Bjorn once the game has loaded.');
  P.win.thornswoodSelect.keys(true);
  yes('and only the last pick goes', JSON.stringify(wanted(P)) === '[858917097]');
}
{
  // Asking to close the game takes the pick back.
  const P = pageRun({ characters: TWO, intro: false });
  P.plays[0].onclick();
  P.quit.onclick();
  yes('asking to close the game takes the pick back', P.status.textContent === words);
  P.win.thornswoodSelect.keys(true);
  yes('so nobody joins under that question', wants(P) === 0);
}
{
  // So does asking to forget somebody.
  const P = pageRun({ characters: TWO, intro: false });
  P.plays[0].onclick();
  const bin = P.bins()[P.bins().length - 1];
  bin.onmousedown({}); bin.onclick({});
  yes('asking to forget somebody takes the pick back', P.status.textContent === words);
  P.win.thornswoodSelect.keys(true);
  yes('and nobody joins under that question either', wants(P) === 0);
}
{
  // A character staff banned is refused at once, loaded or not.
  const P = pageRun({ characters: [{ profileId: 858917097, name: 'Bjorn', slot: 1, banned: true }], intro: false });
  P.plays[0].onclick();
  yes('a banned character is refused while the game loads too', /Banned by staff/.test(P.status.textContent));
  P.win.thornswoodSelect.keys(true);
  yes('and is never sent', wants(P) === 0);
}
{
  // A page the front wrote itself: no still-loading line at all.
  const Q = pageRun({ characters: CHARS, intro: false, front: true });
  yes('a page the front wrote runs' + (Q.threw ? ': ' + Q.threw : ''), !Q.threw);
  yes('it never says still loading', !!Q.status && Q.status.textContent !== words);
  if (Q.plays[0]) { Q.plays[0].onclick(); }
  yes('and a click picks at once', wants(Q) === 1);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
