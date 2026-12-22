// test-1633-help-panel.js
//
// The help in the game is a page of the Esc menu, and nothing tells people
// to type a command (#1633).
//
// Patrick, 4 October: "no more commands for things [people] do, only for dev
// and staff commands; everything else takes buttons and GUI". /help was a
// menu and six topics typed into the chat, each written as commands. His
// answer on #1633: the suggested one, a help panel with its own key on the
// launcher's Controls page (on Settings in the game since #3126), and a Help
// button on the K, P and J panels. And
// later the same day: /stuck, /helpme and /report stay commands (#1682), and
// so do the ways of saying a line, /me, /do, /w, /s, /y and /ooc, and /roll
// (#1639). Those are what the help names, and nothing else.
//
// What is held here, each half run where it can be:
//
//   A. NO KEY OF ITS OWN. Help is a tab of the Esc menu (Patrick's round 7
//      answers, 18 Dec 2026: F7 is unbound, and any tab can be given a key on
//      Settings, Panel keys), so no HelpKey is left anywhere.
//   B. THE PLUGIN. The page is one of the overlays, and it is handed every
//      key name it mentions, as bound.
//   C. THE PAGE, run in a stand-in document: six topics, the guides and
//      Report a problem, Escape closes it on its own, a rebind is what it
//      says, a line whose key is not set is not there, and every slash word it
//      names is one that stays.
//   D. HELP ON THE PANELS: each opens the help and puts itself down; the character panel's is
//      not there while creating.
//   E. THE SERVER. The list named to everybody is exactly the commands that
//      stay; /help and a word nobody has say where the panel is; /where
//      answers dev and testers only.
//   F. THE PAGES THAT SAY SO: the site's help (the launcher's Help page
//      until #3146 cut it), Thornswood.ini, and
//      docs/systems/commands.md row by row.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..'); // the tests are in tests\, the repository is one folder up
const fs = require('fs');
const path = require('path');
const CR = String.fromCharCode(13);
function read(...bits) { return fs.readFileSync(path.join(REPO_DIR, ...bits), 'utf8').split(CR).join(''); }

const gm = process.env.GM ? fs.readFileSync(process.env.GM, 'utf8').split(CR).join('') : read('game', 'gamemode.js');
const front = read('game', 'plugins', 'thornswood-front.js');
const page = read('game', 'ui', 'thornswood-help.js');
const themed = require('./fixtures/esc-menu.js').themed('thornswood-help.js');
const makePage = require('./fixtures/panel-page.js');
const names = require('./fixtures/front-keys.js')(front);
const party = read('game', 'ui', 'thornswood-party.js');
const journal = read('game', 'ui', 'thornswood-journal.js');
const skills = read('game', 'ui', 'thornswood-skills.js');
const ini = read('launcher', 'Thornswood.ini');
const helpMd = read('site', 'data', 'help.md');
const commandsMd = read('docs', 'systems', 'commands.md');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function attempt(what, fn) {
  try { fn(); } catch (e) { yes(what + ' ran without throwing (' + e.message + ')', false); }
}

/* One function by its whole first line, only if that line is there once. */
function liftFrom(src, first, indent) {
  const from = '\n' + indent + first;
  const a = src.indexOf(from);
  if (a < 0 || src.indexOf(from, a + 1) >= 0) { return null; }
  const end = '\n' + indent + '}\n';
  const b = src.indexOf(end, a + 1);
  return b < 0 ? null : src.slice(a + 1, b + end.length);
}
function between(src, a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i + a.length);
  return (i >= 0 && j >= 0) ? src.slice(i, j) : null;
}
function arrayOf(name) {
  const m = new RegExp('^const ' + name + ' = (\\[[\\s\\S]*?\\]);$', 'm').exec(gm);
  try { return m ? new Function('return ' + m[1])() : null; } catch (e) { return null; }
}

// The commands that stay, as Patrick decided them on 4 October, and /needs,
// the needs bars as text, on 11 October (#2267).
const STAY = ['/stuck', '/helpme', '/report', '/me', '/do', '/w', '/s', '/y', '/ooc', '/p', '/roll', '/needs'];
const PLAYER_WORDS = arrayOf('PLAYER_WORDS') || [];
const WORDS = arrayOf('WORDS') || [];

// ===================================================== A. no key of its own
attempt('A', function () {
  yes('A1 no HelpKey is left in the plugin, its table of keys, Thornswood.ini or Settings',
      !/HelpKey|HELP_KEY|HELP_NAME|helpKeyPressed/.test(front) && names.keys().HelpKey === undefined && !/HelpKey/.test(ini) &&
      !/HelpKey/.test(read('game', 'ui', 'thornswood-settings.js')));
  yes('A2 Help is a tab of the Esc menu, for everybody',
      /if \(window\.thornswoodHelp\) add\('help','Help','Help','Help','help',''\);/.test(read('game', 'ui', 'thornswood-menu-tabs.js')));
  const keyName = new Function(names.name + '\nreturn keyName;')();
  yes('A3 the plugin calls 28 Enter, 53 / and 25 P, so the help names them, and a key that is off "not set"',
      keyName(28) === 'Enter' && keyName(53) === '/' && keyName(25) === 'P' && keyName(0) === 'not set');
});

// ================================================================ B. the plugin
/* helpKeys and helpToPage, with every key read out of a Thornswood.ini. */
function helpRig(iniText) {
  const pieces = ['function readKeys(text) {', 'function lookKey(id) {', 'function helpKeys() {', 'function helpToPage() {']
    .map(function (f) { return liftFrom(front, f, '  '); });
  if (pieces.slice(2).some(function (x) { return !x; }) || !pieces[0]) { return null; }
  const vars = [];
  pieces[0].replace(/^\s+([A-Z_]+) = /gm, function (all, v) { if (vars.indexOf(v) < 0) { vars.push(v); } return all; });
  const w = { js: [] };
  w.api = new Function('T', 'iniText', "'use strict';\nlet ini = iniText;\nlet " + vars.join(', ') + ';\n' +
    'function chatFadeOf() { return 10; } function needsBarsOf() { return true; } function partyStripOf() { return true; } function textSizeOf() { return 100; }\n' +
    'function deliverName() { return "E"; }\n' +
    names.read + names.name + names.table + names.second + require('./fixtures/look-actions')(front).bindings +
    pieces[0] + pieces[2] + pieces[3] + '\nreadKeys(iniText);\nreturn { keys: helpKeys, hand: helpToPage };')(
    { js: function (s) { w.js.push(s); } }, iniText || '');
  return w;
}
attempt('B', function () {
  yes('B1 the look and the help page are two of the overlays the plugin fetches, the look first',
      /const OVERLAYS = \['thornswood-theme\.js',[\s\S]*?'thornswood-help\.js'[\s\S]*?\];/.test(front));
  yes('B2 the page\'s opened and closed move the help claim, and ready hands it the keys',
      /if \(what === 'help:opened'\) \{ T\.claimFocus\('help', true\); return; \}/.test(front) &&
      /if \(what === 'help:closed'\) \{ T\.claimFocus\('help', false\); return; \}/.test(front) &&
      /if \(what === 'help:ready'\) \{ log\('the help panel is in'\); helpToPage\(\); return; \}/.test(front));

  const w = helpRig(ini);
  yes('B3 the pieces that name the keys are in the plugin', !!w);
  if (!w) { return; }
  const k = w.api.keys();
  const own = /var keys = (\{[\s\S]*?\});/.exec(page);
  const fresh = own ? new Function('return ' + own[1])() : {};
  const mentioned = (page.match(/\{(\w+)\}/g) || []).map(function (x) { return x.slice(1, -1); });
  yes('B4 the page has a name for every key it mentions (' + mentioned.join(', ') + ')',
      mentioned.length > 15 && mentioned.every(function (n) { return !!fresh[n]; }));
  const off = Object.keys(fresh).filter(function (n) { return fresh[n] !== k[n]; });
  yes('B4 and what it says before the plugin has told it is what a fresh install has' +
      (off.length ? ' (not: ' + off.map(function (n) { return n + ' ' + fresh[n] + ', really ' + k[n]; }).join('; ') + ')' : ''), off.length === 0);
  yes('B4 as people know them: Enter, /, P, Y, H, L, X, 9, V, B, G, N and O',
      k.chat === 'Enter' && k.command === '/' && k.invite === 'P' && k.friend === 'Y' && k.trade === 'H' && k.mute === 'L' &&
      k.lock === 'X' && k.maneuver === '9' && k.talk === 'V' && k.voiceMode === 'B' && k.wheel === 'G' && k.stop === 'N' && k.voiceLock === 'O');
  const moved = helpRig('WheelKey = 67\nLookActionTrade = 1040\nStopKey = 44\nVoiceLockKey = 0\n');
  moved.api.hand();
  const kj = /setKeys\((\{[^)]*\})\)/.exec(moved.js.join('\n'));
  const told = kj ? JSON.parse(kj[1]) : {};
  yes('B5 a rebind in Thornswood.ini is the name the page is given (F9, Shift+Q, Z, not set)',
      told.wheel === 'F9' && told.trade === 'Shift+Q' && told.stop === 'Z' && told.voiceLock === 'not set');
});

// ------------------------------------------------------ a page to run it in
/*
  The stand-in document test-party-trade-theme.js uses: elements made from
  the markup the page writes, found again by id or by tag and attribute.
*/
function unesc(s) {
  return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}
function makeEl(tag) {
  const e = {
    tagName: String(tag).toLowerCase(), attrs: {}, kids: [], children: [], html: '', style: {},
    id: '', className: '', textContent: '', value: '', onclick: null,
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
    appendChild(c) { this.children.push(c); return c; },
    getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; },
    setAttribute(n, value) { this.attrs[n] = String(value); },
    removeAttribute(n) { delete this.attrs[n]; },
    focus() { },
    querySelectorAll(sel) {
      const tests = sel.split(',').map(function (s) { return matcher(s.trim()); });
      const out = [];
      (function walk(list) {
        list.forEach(function (k) {
          if (tests.some(function (t) { return t(k); })) { out.push(k); }
          walk(k.kids);
        });
      })(this.kids.concat(this.children));
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  };
  Object.defineProperty(e, 'innerHTML', {
    get() { return this.html; },
    set(h) { this.html = h; this.kids = parse(h); }
  });
  return e;
}
function matcher(sel) {
  const cls = /^\.([\w-]+)$/.exec(sel);
  if (cls) return function (el) { return el.className.split(/\s+/).indexOf(cls[1]) !== -1; };
  const m = /^([a-z0-9]*)(?:#([\w-]+))?(?:\[([\w-]+)\])?$/i.exec(sel);
  if (!m) { throw new Error('the stand-in page cannot read the selector ' + sel); }
  return function (el) {
    if (m[1] && el.tagName !== m[1].toLowerCase()) { return false; }
    if (m[2] && el.attrs.id !== m[2]) { return false; }
    if (m[3] && !Object.prototype.hasOwnProperty.call(el.attrs, m[3])) { return false; }
    return true;
  };
}
function parse(html) {
  const out = [];
  const tag = /<([a-z0-9]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*\/?>/gi;
  let m;
  while ((m = tag.exec(html))) {
    const el = makeEl(m[1]);
    const attr = /([a-z-]+)(?:="([^"]*)")?/gi;
    let a;
    while ((a = attr.exec(m[2]))) { el.attrs[a[1]] = a[2] == null ? '' : unesc(a[2]); }
    el.id = el.attrs.id || '';
    el.className = el.attrs['class'] || '';
    const shut = html.indexOf('</' + m[1] + '>', tag.lastIndex);
    if ((el.tagName === 'button' || el.tagName === 'p') && shut > 0) { el.textContent = unesc(html.slice(tag.lastIndex, shut)); }
    out.push(el);
  }
  return out;
}
function load(src, initial) {
  const pg = { told: [], sent: [], keys: {} };
  const doc = {
    head: makeEl('head'), body: makeEl('body'), activeElement: null, createElement: makeEl,
    addEventListener(type, fn) { pg.keys[type] = fn; }
  };
  const win = {
    skyrimPlatform: { sendMessage(to, what) { pg.told.push(to + ' ' + what); } },
    thornswoodNet: { say(line) { pg.sent.push(line); return true; } },
    innerWidth: 1920, innerHeight: 1080,
    addEventListener() { }
  };
  Object.assign(win, initial || {});
  new Function('window', 'document', src)(win, doc);
  pg.win = win;
  pg.doc = doc;
  pg.root = doc.body.children[0];
  return pg;
}
function key(pg, k) { pg.keys.keydown({ key: k, preventDefault() { } }); }

const selectorControl = makeEl('div');
selectorControl.innerHTML = '<div class="card ask"></div><div class="asking"></div>';
yes('the fixture class selector matches whole class names, not prefixes',
    selectorControl.querySelectorAll('.ask').length === 1 &&
    selectorControl.querySelector('.ask').className === 'card ask' && !selectorControl.querySelector('.missing'));

// =================================================================== C. the page
let allText = '';
attempt('C', function () {
  const h = makePage();
  h.run('thornswood-theme.js and thornswood-help.js', themed);
  const help = h.win.thornswoodHelp;
  yes('C1 the page loads and says it is ready', !!help && h.told.indexOf('thornswood-front help:ready') !== -1);
  const root = h.doc.getElementById('ts-help');
  yes('C1 and is shut until something opens it', !!root && !help.isOpen() && root.className === '');
  help.open();
  yes('C2 opening shows it and tells the plugin, which takes the keyboard for it',
      root.className === 'on' && help.isOpen() && h.told.indexOf('thornswood-front help:opened') !== -1);
  const nav = root.querySelector('#ts-help-nav').querySelectorAll('button[data-topic]');
  const titles = nav.map(function (b) { return b.textContent; });
  yes('C2 six topics, the ones /help had, then the guides and Report a problem: ' + titles.join(', '),
      titles.join('|') === 'Talking|People|Living|Work|Land|Getting help|Profession guides|Report a problem');
  function body() { return root.querySelector('#ts-help-body').querySelectorAll('p').map(function (p) { return p.textContent; }).join(' '); }
  yes('C2 it opens on Talking', /Hold V to talk/.test(body()) && /Enter opens chat/.test(body()) && /\/roll dice/.test(body()));
  const texts = {};
  nav.forEach(function (b) {
    b.onclick.call(b);
    if (['guides', 'report'].indexOf(b.getAttribute('data-topic')) < 0) { texts[b.getAttribute('data-topic')] = body(); }
  });
  yes('C3 a topic\'s button shows that topic',
      /X at a door claims it/.test(texts.land) && /\/stuck frees you/.test(texts.help) && /9 opens a warrior's maneuvers/.test(texts.work));
  allText = Object.keys(texts).map(function (t) { return texts[t]; }).join(' ');
  nav[5].onclick.call(nav[5]);
  const currentTopic = nav.filter(function (b) { return b.getAttribute('aria-current') === 'page'; });
  yes('C3 and the one shown is marked visually and as current', currentTopic.length === 1 &&
      currentTopic[0].getAttribute('data-topic') === 'help' && currentTopic[0].className === 'on');
  yes('C3 Talking names the voice lock as a fresh install has it, O (#4548)', /\bO keeps the microphone open\b/.test(texts.talking));
  yes('C3 Living names the stop key as a fresh install has it, N (#4548)', /\bN stands you up\b/.test(texts.living));

  const named = (allText.match(/(^|[\s(])\/[a-z]+\b/g) || []).map(function (w) { return w.trim().replace(/^\(/, ''); })
    .filter(function (w, i, all) { return all.indexOf(w) === i; });
  const other = named.filter(function (w) { return STAY.indexOf(w) === -1; });
  yes('C4 every command the help names is one that stays (' + named.join(', ') + ')' +
      (other.length ? ' (not: ' + other.join(', ') + ')' : ''), named.length > 0 && other.length === 0);
  const unnamed = STAY.filter(function (w) { return named.indexOf(w) === -1; });
  yes('C4 and it names every one of them' + (unnamed.length ? ' (not: ' + unnamed.join(', ') + ')' : ''),
      unnamed.length === 0);
  yes('C4 nobody is told to type /help', !/\/help\b(?!me)/.test(allText));
  yes('C5 the words: no em dash, and never the word the house rules forbid',
      allText.indexOf(String.fromCharCode(0x2014)) === -1 && !/\bplayers?\b/i.test(page));

  h.key('Escape');
  yes('C6 Escape closes it and tells the plugin', !help.isOpen() && root.className === '' &&
      h.told.indexOf('thornswood-front help:closed') !== -1);
  help.open('land');
  yes('C6 open(topic) opens on that topic', /at a door claims it/.test(body()));
  h.key('k');
  h.key('F7');
  yes('C6 another key leaves it up, F7 among them', help.isOpen());

  help.setKeys({ lock: 'Z', nonsense: 'x' });
  yes('C7 a rebind is what it says at once: Z for X', /Z at a door claims it/.test(body()) && !/X at a door/.test(body()));
  help.setKeys({ stop: 'Z', voiceLock: 'M' });
  help.open('talking');
  const talkMoved = body();
  help.open('living');
  const livingMoved = body();
  yes('C7 a moved stop key and voice lock are what Living and Talking say (Z, M)',
      /\bM keeps the microphone open\b/.test(talkMoved) && !/\bO keeps\b/.test(talkMoved) &&
      /\bZ stands you up\b/.test(livingMoved) && !/\bN stands\b/.test(livingMoved));
  help.setKeys({ stop: 'not set' });
  yes('C7 and with no key on it, the line is not there', !/stands you up/.test(body()) && !/not set/.test(body()));
  const close = root.querySelector('#ts-help-close');
  close.onclick.call(close);
  yes('C8 Close closes it', !help.isOpen());
  yes('C8 and it sends the server nothing at all', h.sent.length === 0);

  // In the menu it is the menu's: one Escape, one Close, one look.
  const host = h.doc.createElement('div');
  h.doc.body.appendChild(host);
  let asked = 0;
  h.win.thornswoodMenu = { requestClose() { asked++; }, openExisting() { return true; } };
  help.attachEsc(host, 'work');
  h.key('Escape');
  yes('C9 in the Esc menu it opens on the topic asked for, wears the menu\'s look, and leaves Escape to the menu',
      help.isOpen() && root.className === 'on esc-embedded themed' && /warrior's maneuvers/.test(body()) && asked === 0);
  help.close();
  yes('C9 and closing it is closing the menu', asked === 1 && help.isOpen());
  const css = h.doc.head.querySelectorAll('style').map(function (s) { return s.textContent; }).join('\n');
  yes('C9 like every panel, no :hover and no transitions', css.length > 1000 && !/:hover|transition/.test(css));
});

// ================================================== D. Help on the panels
attempt('D', function () {
  function fakeHelp() {
    const asked = [];
    return { asked: asked, api: { open: function (t) { asked.push(t); }, isOpen: function () { return false; } } };
  }
  {
    const f = fakeHelp();
    const p = load(party, { thornswoodHelp: f.api });
    p.win.thornswoodParty.open();
    const b = p.root.querySelector('#ts-party-help');
    yes('D1 the P panel has Help beside Close', !!b && b.textContent === 'Help' &&
        p.root.html.indexOf('ts-party-help') < p.root.html.indexOf('ts-party-close'));
    if (b) { b.onclick.call(b); }
    yes('D1 and it opens the help on People and puts the P panel down',
        f.asked.join() === 'people' && !p.win.thornswoodParty.isOpen() &&
        p.told.indexOf('thornswood-front party:closed') !== -1);
  }
  {
    const f = fakeHelp();
    const j = load(journal, { thornswoodHelp: f.api });
    j.win.thornswoodJournal.open();
    const b = j.root.querySelector('#ts-journal-help');
    yes('D2 the J panel has Help beside Close', !!b && b.textContent === 'Help');
    if (b) { b.onclick.call(b); }
    yes('D2 and it opens the help on People, which has journals, and puts J down',
        f.asked.join() === 'people' && !j.win.thornswoodJournal.isOpen() &&
        j.told.indexOf('thornswood-front journal:closed') !== -1);
  }
  {
    yes('D3 the K panel has Help and Settings with navigation beside Close',
        skills.indexOf("'<button type=\"button\" class=\"tsbtn ghost\" data-act=\"help\">Help</button>' +\n        '<button type=\"button\" class=\"tsbtn ghost\" data-act=\"settings\">Settings</button>' +\n        '<button type=\"button\" class=\"tsbtn ghost\" data-act=\"back\">Back</button>' +\n        '<button type=\"button\" class=\"tsbtn ghost\" data-act=\"next\">Next</button>' +\n        '<button type=\"button\" class=\"tsbtn ghost\" data-act=\"close\">") !== -1);
    yes('D3 and hides it while creating, where this panel is all there is to do',
        /elHelp\.style\.display = cr \? 'none' : '';/.test(between(skills, '  function drawFoot() {', '\n  }\n') || ''));
    const click = between(skills, '  elHelp.onclick = function () {', '\n  };\n');
    function press(isCreating) {
      const f = fakeHelp();
      const api = { closed: 0, close: function () { this.closed++; } };
      const elHelp = {};
      new Function('creating', 'api', 'window', 'elHelp', (click || '') + '\n  };')(
        function () { return isCreating; }, api, { thornswoodHelp: f.api }, elHelp);
      if (elHelp.onclick) { elHelp.onclick(); }
      return { asked: f.asked, closed: api.closed };
    }
    const inWorld = press(false), making = press(true);
    yes('D3 pressed, it opens the help on Work and puts K down',
        !!click && inWorld.asked.join() === 'work' && inWorld.closed === 1);
    yes('D3 and while creating it does nothing', making.asked.length === 0 && making.closed === 0);
  }
});

// ================================================================ E. the server
attempt('E', function () {
  const sorted = function (a) { return a.slice().sort().join(' '); };
  yes('E1 the list named to everybody is exactly the commands that stay (' + PLAYER_WORDS.join(' ') + ')',
      sorted(PLAYER_WORDS) === sorted(STAY));
  yes('E1 /help, /where and /merchant are out of it, and still answered',
      ['/help', '/where', '/merchant'].every(function (w) { return PLAYER_WORDS.indexOf(w) === -1 && WORDS.indexOf(w) !== -1; }));
  yes('E1 the help panel names every word on the list', allText.length > 0 &&
      PLAYER_WORDS.every(function (w) { return allText.indexOf(w + ' ') !== -1 || allText.indexOf(w + ',') !== -1; }));

  const helpLine = liftFrom(gm, 'function helpLine(profileId) {', '  ');
  const helpBranch = between(gm, "    if (word === '/help' || word === '/commands') {", '\n    // Anything else beginning with a slash');
  const fallback = between(gm, "    toProfile(profileId, 'No command called ' + word", '\n');
  yes('E2 helpLine, the /help branch and the reply to a word nobody has are in the gamemode',
      !!helpLine && !!helpBranch && !!fallback);
  function say(body, word, tester) {
    const out = [];
    const tools = { command: (_, name) => out.push(name) };
    new Function('word', 'parts', 'toProfile', 'isPlaytester', 'roleOf', 'profileId', 'PLAYER_WORDS',
      'commandTools', 'actorId', 'isAdmin', 'isStaff', 'cmd',
      helpLine + '\n' + body)(
      word, [word], function (p, t) { out.push(t); }, function () { return tester; },
      function () { return 'playtester'; }, 7, PLAYER_WORDS, tools, 8,
      function () { return false; }, function () { return false; }, {});
    return out;
  }
  const plain = say(helpBranch, '/help', false)[0] || '';
  yes('E2 /help says where the panel is: "' + plain.slice(0, 70) + '..."', /^Help is in the Esc menu: press Escape, then Help\./.test(plain));
  const fishes = say(fallback, '/fish', false)[0] || '';
  yes('E2 a word nobody has gets the same, after saying so', fishes === 'No command called /fish. ' + plain);
  const said = (plain.match(/\/[a-z]+/g) || []);
  yes('E2 and neither names a command to a person beyond the list',
      said.length > 0 && said.every(function (w) { return PLAYER_WORDS.indexOf(w) !== -1; }));
  const testerLines = say(helpBranch, '/help', true);
  const tester = testerLines[0] || '';
  yes('E2 a tester is told /tp, /give, /spawn and /where as well', /\/tp <place>/.test(tester) &&
      /\/give and \/spawn/.test(tester) && /\/where says where you stand/.test(tester));
  yes('E2 a tester also gets the command catalog', testerLines[1] === '/testhelp');
  const lits = (gm.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').match(/'[^'\n]*\/help(?!me|-me)[^'\n]*'/g) || [])
    .filter(function (l, i, all) { return all.indexOf(l) === i && l !== "'/help'"; });
  yes('E3 no line in the gamemode tells anybody to type /help' + (lits.length ? ' (' + lits.join(', ') + ')' : ''),
      lits.length === 0);

  // /where: a dev's and a tester's tool, refused to everybody else.
  const where = between(gm, "    if (word === '/where') {", "\n    /*\n      Staff: /kick");
  yes('E4 the /where branch is in handle()', !!where);
  function whereFor(isTester) {
    const out = [];
    const refused = [];
    let asked = false;
    const say = function (p, t) { out.push(t); };
    // refuseTool (#4267) answers the person as toProfile does, then writes the
    // staff log row; its own harness is test-4267-tester-tools-refused.js.
    new Function('cmd', 'word', 'profileId', 'actorId', 'toProfile', 'isPlaytester', 'refuseTool', 'needCharacter',
      'mp', 'round1', 'log', 'g', 'parts', where)(
      { profileId: 7 }, '/where', 7, 0xff000001, say, function () { return isTester; },
      function (c, p, w, t) { refused.push(w); say(p, t); },
      function () { asked = true; return true; },
      { get: function (id, k) { return k === 'pos' ? [1.04, 2, 3] : k === 'angle' ? [0, 0, 90] : 'WhiterunBanneredMare'; } },
      function (v) { return Math.round(Number(v) * 10) / 10; }, function () { }, {}, ['/where']);
    return { out: out, asked: asked, refused: refused };
  }
  const nobody = whereFor(false), them = whereFor(true);
  yes('E4 /where is refused to somebody who is not dev or a tester, before anything is looked up',
      nobody.out.length === 1 && /^\/where is not yours to run\./.test(nobody.out[0]) && !nobody.asked &&
      nobody.refused.join() === '/where');
  yes('E4 and answers a tester with where they stand',
      them.out.length === 1 && /^WhiterunBanneredMare  pos 1, 2, 3  facing 90$/.test(them.out[0]) &&
      them.refused.length === 0);
});

// ======================================================= F. the pages that say so
attempt('F', function () {
  // The site's Keys, Talking and Getting staff in game, as a person reads
  // them: a link's address is not words anybody is told to type.
  function mdSection(title) {
    const a = helpMd.indexOf('\n## ' + title + '\n');
    if (a < 0) { return ''; }
    const b = helpMd.indexOf('\n## ', a + 5);
    return helpMd.slice(a, b < 0 ? undefined : b);
  }
  const chat = ['Keys', 'Talking', 'Getting staff in game'].map(mdSection).join('\n').replace(/\]\([^)]*\)/g, ']');
  const named = (chat.match(/(^|[\s(,;*`])\/[a-z]+\b/g) || []).map(function (w) { return w.replace(/^[\s(,;*`]/, ''); })
    .filter(function (w, i, all) { return all.indexOf(w) === i; });
  const other = named.filter(function (w) { return STAY.indexOf(w) === -1; });
  yes('F1 the site help\'s keys, talking and staff sections name no command but the ones that stay' +
      (other.length ? ' (not: ' + other.join(', ') + ')' : ''), named.length >= 5 && other.length === 0);
  yes('F1 and send people to Help in the Esc menu, not to /help',
      /\*\*Escape\*\*, then Help, is the help in the game/.test(chat) && !/\/help\b(?!me)/.test(chat) && !/\bF7\b/.test(helpMd));
  yes('F2 Thornswood.ini says what is still typed after /, and that the rest is staff\'s and dev\'s', /^; \/ooc\), \/roll, \/needs for the needs bars as text, and staff and dev$/m.test(ini) &&
      /^; commands\. The game's skill tree/m.test(ini));

  // docs/systems/commands.md, row by row: a row says "The list" where
  // people are told exactly when it stays a command.
  const at = commandsMd.indexOf('## Commands for people');
  const end = commandsMd.indexOf('\n## ', at + 5);
  const rows = commandsMd.slice(at, end).split('\n').filter(function (l) { return /^\| `/.test(l); })
    .map(function (l) { return l.split(' | '); });
  const listed = rows.filter(function (r) { return /^The list\b/.test(r[4] || ''); });
  const stays = rows.filter(function (r) { return /Stays a command/.test(r[5] || ''); });
  yes('F3 commands.md: the rows that say the list are the rows that stay (' + listed.length + ' rows)',
      listed.length > 0 && listed.length === stays.length &&
      listed.every(function (r) { return stays.indexOf(r) !== -1; }));
  const words = listed.map(function (r) { return r[0]; }).join(' ');
  const missing = STAY.filter(function (w) { return words.indexOf('`' + w) === -1; });
  yes('F3 and between them they name every word on the list' + (missing.length ? ' (not: ' + missing.join(', ') + ')' : ''),
      missing.length === 0);
  yes('F3 /where is with the testers\' commands now, and /help says where the panel is',
      !rows.some(function (r) { return /^\| `\/where`/.test(r[0]); }) &&
      /^\| `\/where` \| Testers and dev/m.test(commandsMd) &&
      rows.some(function (r) { return /^\| `\/help`, `\/commands`/.test(r[0]) && /^Nowhere\./.test(r[4]); }));
});

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
