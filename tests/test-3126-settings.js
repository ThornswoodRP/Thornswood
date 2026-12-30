// test-3126-settings.js
//
// The settings that belong to the game are set in the game, and take effect
// at once (#3126).
//
// Patrick's ask on #3126: every setting in the launcher that is really an
// in-game setting goes into the game's own settings, every key binding
// included. His answer on #3146: the launcher keeps Play, news, update,
// diagnostics, account and the display settings that need a restart, and
// everything else moves into the game. Until this, the field of view, how
// long the chat stays up, the needs bars and every Thornswood key were set on
// the launcher's Settings and Controls pages with Skyrim closed, and took
// effect at the next start.
//
// What is held here, each half run where it can be:
//
//   A. THE PAGE (game/ui/thornswood-settings.js), run in a stand-in
//      document: its seven pages, a press on a key listens for the next key or
//      thumb button and sends its scan code, Escape gives up, a key that is
//      something else already opens a box, and what it draws is the state the
//      front hands it.
//   B. THE FRONT'S WRITER (thornswood-front.js, SETTINGS_OFFERED to
//      resetSettings), run against a stand-in Thornswood.ini: what it refuses
//      and why, what it writes, that it writes nothing but Thornswood.ini, and
//      that every change is applied from the file as written.
//   C. LIVE: readKeys takes every key out of the new text with the template's
//      defaults, a second key is read as its first, the panels are handed the
//      new names, and the emote and voice plugins read their keys again.
//   D. WHERE IT OPENS: a tab of the Esc menu, and Settings on the P panel.
//   E. THE LAUNCHER: no Controls page, no field of view, chat or needs bars,
//      and nothing in it writes a key.
//
// Read only.
'use strict';
const REPO_DIR = require('path').join(__dirname, '..'); // the tests are in tests\, the repository is one folder up
const fs = require('fs');
const path = require('path');
const CR = String.fromCharCode(13);
function read(...bits) { return fs.readFileSync(path.join(REPO_DIR, ...bits), 'utf8').split(CR).join(''); }

const page = read('game', 'ui', 'thornswood-settings.js');
const theme = read('game', 'ui', 'thornswood-theme.js');
const front = read('game', 'plugins', 'thornswood-front.js');
const emotes = read('game', 'plugins', 'thornswood-emotes.js');
const voice = read('game', 'plugins', 'thornswood-voice.js');
const party = read('game', 'ui', 'thornswood-party.js');
const template = read('launcher', 'Thornswood.ini');
const xaml = read('launcher', 'app', 'MainWindow.axaml');
const shellCs = read('launcher', 'app', 'Shell.cs');
const pagesCs = read('launcher', 'app', 'Pages.cs');
const displayCs = read('launcher', 'app', 'Display.cs');
const keysCs = read('launcher', 'app', 'Keys.cs');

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

// The template's keys, by name.
const TEMPLATE = {};
template.replace(/^\s*(\w+)\s*=\s*(\d+)\s*$/gm, function (all, k, v) { TEMPLATE[k] = Number(v); return all; });

// ============================================================ a stand-in page
function makeEl(tag) {
  const e = {
    tagName: String(tag).toLowerCase(), attrs: {}, kids: [], children: [], html: '', style: {},
    id: '', className: '', textContent: '', value: '', onclick: null, scrollTop: 0,
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); },
    appendChild(c) { this.children.push(c); return c; },
    getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; },
    setAttribute(n, v) { this.attrs[n] = String(v); },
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
  const m = /^([a-z0-9]*)(?:#([\w-]+))?(?:\[([\w-]+)\])?$/i.exec(sel);
  if (!m) { throw new Error('the stand-in page cannot read the selector ' + sel); }
  return function (el) {
    if (m[1] && el.tagName !== m[1].toLowerCase()) { return false; }
    if (m[2] && el.attrs.id !== m[2]) { return false; }
    if (m[3] && !Object.prototype.hasOwnProperty.call(el.attrs, m[3])) { return false; }
    return true;
  };
}
function unesc(s) { return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'); }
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
    el.value = el.attrs.value || '';
    const shut = html.indexOf('</' + m[1] + '>', tag.lastIndex);
    if ((el.tagName === 'button' || el.tagName === 'p') && shut > 0) { el.textContent = unesc(html.slice(tag.lastIndex, shut)); }
    out.push(el);
  }
  return out;
}
function load(src, initial) {
  const pg = { told: [], on: {} };
  const doc = {
    head: makeEl('head'), body: makeEl('body'), activeElement: null, createElement: makeEl,
    addEventListener(type, fn) { (pg.on[type] = pg.on[type] || []).push(fn); }
  };
  const win = {
    skyrimPlatform: { sendMessage(to, what) { pg.told.push(to + ' ' + what); } },
    innerWidth: 1920, innerHeight: 1080,
    addEventListener() { }
  };
  Object.assign(win, initial || {});
  new Function('window', 'document', src)(win, doc);
  pg.win = win;
  pg.doc = doc;
  pg.root = doc.body.children[doc.body.children.length - 1];
  pg.fire = function (type, ev) {
    ev.preventDefault = ev.preventDefault || function () { };
    (pg.on[type] || []).forEach(function (fn) { fn(ev); });
  };
  return pg;
}

/* A press, a change and a key on the page, the way a browser delivers them. */
const makePage = require('./fixtures/panel-page.js');
const names = require('./fixtures/front-keys.js')(front);
const looks = require('./fixtures/look-actions')(front);
const SETTINGS_KEYS = names.keys();
const LOOK_ACTIONS = new Function(looks.bindings + 'return LOOK_ACTIONS;')();
const TABS_HERE = [
  { key: 'identity', label: 'Identity', group: 'You' }, { key: 'journal', label: 'Journal', group: 'You' },
  { key: 'online', label: 'Who is online', group: 'People' }, { key: 'office-members', label: 'Members', group: 'Office' }
];
function settingsPage() {
  const p = makePage();
  const row = { names: true, share: true, see: false };
  p.chosen = [];
  p.win.thornswoodParty = { choices() { return row; }, choose(which, on) { row[which] = on; p.chosen.push(which + ' ' + on); } };
  p.win.thornswoodChat = { takes: ['show', 'fade', 'times', 'lines', 'ooc', 'groups', 'staff', 'colours'], colours: { local: '#dddddd' } };
  p.steps = [];
  p.win.thornswoodMenu = {
    availableTabs() { return TABS_HERE; }, firstStepsState() { return 'shown'; },
    firstSteps(on) { p.steps.push(on); }, requestClose() { p.asked = (p.asked || 0) + 1; }
  };
  p.run('thornswood-theme.js', theme);
  p.run('thornswood-settings.js', page);
  p.api = p.win.thornswoodSettings;
  p.host = p.doc.createElement('div');
  p.doc.body.appendChild(p.host);
  p.root = p.doc.getElementById('ts-settings');
  p.html = function () { return p.root.querySelector('#ts-settings-page').innerHTML; };
  p.said = function () { return p.root.querySelector('#ts-settings-said').textContent; };
  p.find = function (does, what) {
    return p.root.querySelectorAll('[data-do]').filter(function (b) {
      return b.getAttribute('data-do') === does && (what === undefined || b.getAttribute('data-what') === what);
    })[0];
  };
  p.press = function (does, what) {
    const b = p.find(does, what);
    if (!b) { throw new Error('no ' + does + ' ' + what + ' on the page'); }
    p.fire(b, 'click');
  };
  p.change = function (attr, name, value) {
    const f = p.root.querySelector('[' + attr + '="' + name + '"]');
    if (!f) { throw new Error('no field ' + name + ' on the page'); }
    f.value = String(value);
    p.fire(f, 'change');
  };
  /* What the page has asked the front for since the last look. */
  p.asks = function () {
    const out = p.told.filter(function (t) { return t.indexOf('thornswood-front settings:') === 0; })
      .map(function (t) { return t.slice('thornswood-front settings:'.length); });
    p.told.length = 0;
    return out.join('; ');
  };
  return p;
}
/* The state as the front hands it over, every key where a fresh install has it. */
function freshState(more) {
  const keys = {}, look = {}, visible = {};
  Object.keys(SETTINGS_KEYS).forEach(function (k) { keys[k] = [SETTINGS_KEYS[k], 0]; });
  Object.keys(LOOK_ACTIONS).forEach(function (k) { look[k] = [LOOK_ACTIONS[k], 0]; visible[k] = true; });
  return Object.assign({
    keys: keys, look: { keys: look, visible: visible }, menuTabs: {}, mods: {}, needsBars: true, textSize: 100, textChoices: [100, 115, 130, 150],
    fov: { value: 65, min: 60, max: 140, def: 65 }, said: '', bad: false, taken: null
  }, more || {});
}

// ================================================================ A. the page
attempt('A', function () {
  const p = settingsPage();
  const s = p.api;
  yes('A1 the page loads and says it is ready', !!s && p.asks() === 'ready');
  yes('A1 and is shut until something opens it', !s.isOpen() && p.root.className === '');

  const rows = s.KEYS.map(function (r) { return r[0]; });
  yes('A2 every key of ours has a row, and every row is one of the front\'s (' + rows.length + ')',
      rows.length >= 15 && rows.slice().sort().join() === Object.keys(SETTINGS_KEYS).sort().join());
  const labels = new Function(names.table + 'return { words: SETTINGS_LABELS, one: ONE_KEY_ONLY };')();
  yes('A2 in the same words the front uses when it says what has a key',
      s.KEYS.every(function (r) { return r[1] === labels.words[r[0]]; }));
  yes('A2 and one key only for the rows the front takes one for',
      s.KEYS.every(function (r) { return !!r[2] === !!labels.one[r[0]]; }));
  yes('A2 the look prompt has a row for each thing it does, a key each',
      s.LOOK_KEYS.map(function (r) { return r[0]; }).sort().join() === Object.keys(LOOK_ACTIONS).sort().join());
  const modIds = [];
  (between(front, 'const MOD_KEYS = [', '];') || '').replace(/\['(\w+)', '/g, function (all, id) { modIds.push(id); return all; });
  yes('A2 the other mods\' rows are the ones the front reads (' + modIds.length + ')',
      modIds.length > 10 && s.MODS.map(function (m) { return m[0]; }).sort().join() === modIds.slice().sort().join());

  s.attachEsc(p.host);
  yes('A3 it opens in the Esc menu and tells the plugin', s.isOpen() && p.host.contains(p.root) && p.asks() === 'up');
  const tabs = p.root.querySelectorAll('[data-do="tab"]').map(function (b) { return b.textContent; });
  yes('A3 seven pages (' + tabs.join(', ') + ')', tabs.join('|') === 'Keys|Panel Keys|Look|Chat|Voice|Screen|Connection');

  s.setState(freshState({ mods: { search: 57 }, said: 'F is set.' }));
  s.setState({ keys: Object.assign(freshState().keys, { WheelKey: [33, 47] }) });
  const cell = function (place) { return (p.find('listen', place) || { textContent: '' }).textContent; };
  yes('A4 it draws the keys as the front says they are: the wheel on F, and V beside it', cell('WheelKey') === 'F' && cell('WheelKey2') === 'V');
  yes('A4 a look prompt key with Shift held says so, and a place with none says Not set',
      cell('LookActionRob') === 'Shift+E' && cell('LookActionRob2') === 'Not set');
  yes('A4 and the line the front said is shown', p.said() === 'F is set.');
  yes('A4 a mod whose files are here is shown with its key and no button, and one that is not is left off',
      /<td>Search an inventory<\/td><td class="end">Space<\/td>/.test(p.html()) && !/Lock on to a target/.test(p.html()));
  yes('A4 and nothing on the page names a mod settings menu (#9209)', !/Mod Configuration|mod settings window/i.test(p.html()));
  const places = p.root.querySelectorAll('[data-do="listen"]').length;
  yes('A5 two places to an action, one for the three heard in one spot (' + places + ')',
      places === s.KEYS.length * 2 - Object.keys(labels.one).length + s.LOOK_KEYS.length * 2);
  yes('A5 and no explanation text: nothing on it is a sentence (Patrick, 18 Dec)',
      !/<p[ >]/.test(p.html()) && !/[a-z]\. [A-Z]/.test(p.root.textContent));

  p.asks();
  p.press('listen', 'WheelKey');
  yes('A5 a press on a key listens, and says so, with Clear beside it', cell('WheelKey') === 'Press a key' && !!p.find('set', 'WheelKey 0'));
  p.key('h');
  yes('A5 the next key is the answer: H, scan code 35, is sent to the front', p.asks() === 'set WheelKey 35');
  yes('A5 and it stops listening', cell('WheelKey') === 'F' && s.isOpen());

  function pressWith(place, key, more, type) {
    p.press('listen', place);
    return p.fire(p.doc.body, type || 'keydown', key, more);
  }
  pressWith('LookActionRob', 'e', { shiftKey: true });
  yes('A6 a look prompt key takes what is held with it', p.asks() === 'set LookActionRob 1042');
  pressWith('LookActionHair', '', { button: 3, ctrlKey: true }, 'mousedown');
  yes('A6 and with a mouse button', p.asks() === 'set LookActionHair 2307');
  pressWith('ChatKey', 't', { shiftKey: true });
  yes('A6 one of the others is heard with or without Shift, so only the key is sent', p.asks() === 'set ChatKey 20');
  pressWith('PushToTalk', '', { button: 3 }, 'mousedown');
  yes('A6 a thumb button is taken: Mouse 4 is 259', p.asks() === 'set PushToTalk 259');
  p.press('listen', 'PushToTalk');
  s.captureThumbButton(258);
  s.captureThumbButton(260);
  p.fire(p.doc.body, 'mousedown', '', { button: 4 });
  yes('A6 Skyrim\'s own Mouse 5 sets the key once, with no second one from the browser', p.asks() === 'set PushToTalk 260');
  pressWith('PushToTalk', '', { button: 0 }, 'mousedown');
  yes('A6 the left button is never taken, and it keeps listening', p.asks() === '' && cell('PushToTalk') === 'Press a key');
  const gaveUp = p.fire(p.doc.body, 'keydown', 'Escape');
  yes('A6 Escape while listening leaves it as it was, and the menu never hears it',
      p.asks() === '' && s.isOpen() && cell('PushToTalk') === 'V' && gaveUp.stopped);
  pressWith('ChatKey', 'Enter');
  yes('A7 Enter is offered, so the chat key can go back to it (28)', p.asks() === 'set ChatKey 28');
  pressWith('ChatKey', 'Shift', { keyCode: 16, location: 1 });
  yes('A7 the left Shift is not: it is Skyrim\'s, and the page says so without sending anything',
      p.asks() === '' && /cannot be used here/.test(p.said()));
  p.fire(p.doc.body, 'keydown', 'Shift', { keyCode: 16, location: 2 });
  yes('A7 the right one is (54)', p.asks() === 'set ChatKey 54');
  pressWith('WheelKey2', 'F9', { keyCode: 120 });
  yes('A7 function keys come through by scan code, into the second place too: F9 is 67', p.asks() === 'set WheelKey2 67');
  p.press('listen', 'WheelKey');
  p.press('set', 'WheelKey 0');
  yes('A7 Clear takes the key away', p.asks() === 'set WheelKey 0');

  // A key that is something else already.
  const taken = function () { return p.root.querySelector('#ts-settings-taken').textContent; };
  s.setState({ taken: { name: 'WheelKey', code: 35, by: 'Trade', tab: '', mod: '', can: true } });
  yes('A8 a key that is something else opens a box that says what has it (' + taken() + ')', /^H is already Trade/.test(taken()));
  p.press('use', 'WheelKey 35');
  yes('A8 Use H anyway asks for it again, meant this time', p.asks() === 'use WheelKey 35' && taken() === '');
  s.setState({ taken: { name: 'WheelKey', code: 35, by: 'Trade', tab: '', mod: '', can: true } });
  p.press('again', 'WheelKey');
  yes('A8 and Pick another key listens again', p.asks() === '' && taken() === '' && cell('WheelKey') === 'Press a key');
  p.fire(p.doc.body, 'keydown', 'Escape');
  s.setState({ taken: { name: 'WheelKey', code: 59, by: 'the names over heads', tab: '', mod: '', can: false } });
  yes('A8 one of the game client\'s own cannot be used anyway', /^F1 is already the names over heads/.test(taken()) && !p.find('use'));
  yes('A8 and Escape puts the box away and not the menu', p.fire(p.doc.body, 'keydown', 'Escape').stopped && taken() === '');
  s.setState({ taken: { name: 'WheelKey', code: 24, by: '', tab: 'online', mod: '', can: true } });
  yes('A8 a panel\'s key is named by its tab', /^O is already Who is online/.test(taken()));
  s.setState({ taken: null });

  p.press('sure');
  yes('A9 Put every key back asks first', p.asks() === '' && !!p.find('unsure'));
  p.press('reset', 'keys');
  yes('A9 and then asks the front', p.asks() === 'reset keys');

  // Panel keys: any tab, any chord, none to begin with (Patrick, D1 and D2).
  p.press('tab', 'panels');
  yes('A10 every tab this character has is there, with no key on it',
      TABS_HERE.every(function (t) { return p.html().indexOf('<td>' + t.label + '</td>') >= 0; }) &&
      p.root.querySelectorAll('[data-do="listen"]').every(function (b) { return b.textContent === 'Not set'; }));
  pressWith('MenuTab_office_members_2', 'k', { shiftKey: true, ctrlKey: true });
  yes('A10 and takes one with Shift and Ctrl held', p.asks() === 'set MenuTab_office_members_2 3109');
  s.setState({ menuTabs: { identity: [37, 1059], 'office-members': [0, 0] } });
  yes('A10 the menu can ask which tab a key press is for',
      s.tabOfKey({ keyCode: 75 }) === 'identity' && s.tabOfKey({ keyCode: 72, shiftKey: true }) === 'identity' &&
      s.tabOfKey({ keyCode: 72 }) === '' && s.tabOfKey({ keyCode: 0 }) === '');

  // Look.
  p.press('tab', 'look');
  s.setState({ menuLook: { theme: 0 } });
  p.press('set', 'MenuTheme 2');
  p.press('set', 'MenuTextSize 17');
  p.change('data-set', 'MenuOpacity', 20);
  p.change('data-set', 'MenuOpens', 'journal');
  yes('A11 a theme, the text size, the transparency and the tab it opens at are sent as asked',
      p.asks() === 'set MenuTheme 2; set MenuTextSize 17; set MenuOpacity 80; set MenuOpens journal');
  // Scale, width, height and font size, each a row of its own (27 Dec 2026).
  s.setState({ menuLook: { width: 1180, height: 0, text: 15 }, textSize: 130 });
  yes('A11 each size is a row of choices, the one in use marked',
      ['TextSize 130', 'MenuWidth 1180', 'MenuHeight 0', 'MenuTextSize 15'].every(function (w) { return p.html().indexOf('aria-pressed="true" data-do="set" data-what="' + w + '"') >= 0; }) &&
      ['TextSize 85', 'TextSize 150', 'MenuWidth 980', 'MenuWidth 1840', 'MenuHeight 2', 'MenuTextSize 13', 'MenuTextSize 19'].every(function (w) { return !!p.find('set', w); }));
  p.press('set', 'TextSize 85'); p.press('set', 'MenuWidth 1840'); p.press('set', 'MenuHeight 2');
  yes('A11 and each is sent on its own', p.asks() === 'set TextSize 85; set MenuWidth 1840; set MenuHeight 2');
  s.setState({ menuLook: { width: 1100 } });
  yes('A11 a width written into the file by hand has a button of its own while it is in use', !!p.find('set', 'MenuWidth 1100'));
  p.press('colour', 'MenuAccent');
  p.press('paint', 'MenuAccent ' + 0x8fb2de);
  const first = p.asks();
  yes('A11 the first colour of your own takes the theme\'s other four with it (' + first + ')',
      /^many MenuTheme=3 MenuAccent=9417438 MenuBackground=\d+ MenuInk=\d+ MenuGood=\d+ MenuWarning=\d+$/.test(first));
  s.setState({ menuLook: { theme: 3, accent: 0x8fb2de } });
  p.change('data-hex', 'MenuAccent', '#010203');
  yes('A11 after that one colour is one change, typed as a number too', p.asks() === 'set MenuAccent ' + 0x010203);
  p.change('data-hex', 'MenuAccent', 'gold');
  yes('A11 and something that is not one is refused on the page', p.asks() === '' && p.said() === 'Six letters or numbers, as #d9b25f.');

  // Chat: only what the chat answers to.
  p.press('tab', 'chat');
  s.setState({ chat: { show: true, fade: 5, times: false, lines: 200, ooc: true, groups: true, staff: true, colours: {} } });
  p.change('data-set', 'ChatFade', 0);
  p.press('set', 'ChatTimes 1');
  yes('A12 the chat\'s settings are sent as asked', p.asks() === 'set ChatFade 0; set ChatTimes 1');
  p.win.thornswoodChat = { takes: ['fade'] };
  s.refresh();
  yes('A12 and one the chat does not answer to has no row', /Fade after/.test(p.html()) && !/Timestamps|Colours/.test(p.html()));

  // Voice: the launcher's rows wait for the launcher.
  p.press('tab', 'voice');
  yes('A13 with a launcher that follows none of them, the microphone, the volume and the noise filter are not offered',
      /Push to talk/.test(p.html()) && !/Microphone|Volume of others|Noise filter/.test(p.html()));
  s.setState({ voice: { push: true, starts: 1, marks: true, volume: 80, noise: true, takes: ['microphone', 'volume', 'noise'], microphone: '', microphones: ['Headset'] } });
  p.change('data-set', 'microphone', 'Headset');
  p.press('set', 'VoicePush 0');
  p.press('choose', 'share 0');
  yes('A13 with one that does they are, and what is said is asked for; speech to text goes to the server with the character',
      p.asks() === 'microphone "Headset"; set VoicePush 0' && p.chosen.join() === 'share false');

  // Screen.
  p.press('tab', 'screen');
  s.setState({ fov: { value: 65, min: 60, max: 140, def: 65 } });
  yes('A14 the reset position says Default instead of reporting a guessed angle',
      /data-set="Fov"[^>]*value="65"><span class="much">Default<\/span>/.test(p.html()));
  s.setState({ fov: { value: 90, min: 60, max: 140, def: 65 }, needsBars: false, ownName: false, partyStrip: true, textSize: 130 });
  const screen = p.html();
  yes('A14 the screen page shows the field of view the front said, 90', /data-set="Fov"[^>]*min="60" max="140"[^>]*value="90"/.test(screen));
  yes('A14 the needs bars hidden', /aria-label="Needs bars" aria-pressed="false">Hidden</.test(screen));
  yes('A14 your own name hidden, in the row under other people\'s names (#9832)',
      /aria-label="Names over other people"[\s\S]*aria-label="Your own name" aria-pressed="false">Hidden<[\s\S]*aria-label="Needs bars"/.test(screen));
  yes('A14 every row of the look prompt can be hidden, and all are shown to begin with',
      s.LOOK_KEYS.every(function (r) { return !!p.find('set', 'LookShow' + r[0] + ' 0'); }));
  p.change('data-set', 'Fov', 100);
  p.press('set', 'OwnName 1');
  p.press('set', 'NeedsBars 1');
  p.press('set', 'PartyStrip 0');
  p.press('set', 'LookShowMute 0');
  p.press('reset', 'rows');
  p.press('choose', 'names 0');
  p.press('first', 'hide');
  yes('A14 each is asked for as pressed',
      p.asks() === 'set Fov 100; set OwnName 1; set NeedsBars 1; set PartyStrip 0; set LookShowMute 0; reset rows');
  yes('A14 names over people and First steps go where they are kept', p.chosen.slice(-1)[0] === 'names false' && p.steps.join() === 'false');

  yes('A15 the menu\'s search finds a row by its words', s.find('hand over')[0].label === 'Hand over a letter' && /Settings . Keys/.test(s.find('hand over')[0].where));
  p.asks();
  s.detachEsc();
  yes('A15 leaving the menu shuts it and tells the plugin', !s.isOpen() && p.root.className === '' && p.asks() === 'down');

  // A character still being made has no Esc menu.
  p.win.thornswoodMenu = null;
  s.open();
  yes('A16 with no Esc menu it stands on its own, with the pages that need no menu',
      p.root.className === 'on' && p.asks() === 'opened' &&
      p.root.querySelectorAll('[data-do="tab"]').map(function (b) { return b.textContent; }).join('|') === 'Keys|Chat|Voice|Screen|Connection');
  p.fire(p.doc.body, 'keydown', 'Escape');
  yes('A16 and Escape closes it and tells the plugin', !s.isOpen() && p.asks() === 'closed');
  yes('A16 the words: no em dash, and never the word the house rules forbid',
      page.indexOf(String.fromCharCode(0x2014)) === -1 && !/\bplayers?\b/i.test(page));
});

// ======================================================= B. the front's writer
/*
  From SETTINGS_OFFERED to the end of resetSettings, run with the front's own
  tables and key names, a stand-in file and a stand-in game (getMappedKey).
  applySettings is replaced by one that records the text it was handed and
  reads it, so the next refusal sees it.
*/
function writerRig(fileText, mapped, fovApplied = true) {
  const block = between(front, '  const SETTINGS_OFFERED = ', '\n  /*\n    Thornswood.ini changed:');
  if (!block) { return null; }
  const w = { file: fileText, writes: [], applied: [], js: [], mods: {} };
  const fsStub = { writeFileSync(p, t) { w.writes.push(p); w.file = t; } };
  const sp = { Input: { getMappedKey(control, device) { return device === 0 && mapped[control] !== undefined ? mapped[control] : -1; } } };
  w.api = new Function('sp', 'T', 'readText', 'require', 'log', 'record', 'fovApplied',
    "'use strict';\n" +
    "const INI = 'Data/SKSE/Plugins/Thornswood.ini';\n" +
    'let ini = readText(INI);\n' +
    'const FOV_MIN = 60, FOV_MAX = 140, FOV_DEFAULT = 65, CHAT_FADE_MOST = 120;\n' +
    'const TEXT_SIZE_CHOICES = [100, 115, 130, 150];\n' +
    'let wantedFov = 0, NEEDS_BARS = true, OWN_NAME = true, PARTY_STRIP = true, TEXT_SIZE = 100, CHAT_FADE = 10, pingNow = null;\n' +
    'let escMenuIn = true, escMenuHas = true, manualFocusSince = 0;\n' +
    'function anyClaim() { return false; } function busyMenuOpenNow() { return ""; }\n' +
    'function personInFront() { return null; }\n' + liftFrom(front, 'function openOn(who, tab) {', '  ') +
    names.read + names.name + names.table + looks.bindings + block + '\n' +
    'function applySettings(text) { ini = text; record(text); return fovApplied; }\n' +
    'return { set: setSetting, many: setNumbers, reset: resetSettings, state: settingsState,' +
    ' tabs: function (list) { menuAvailableTabs = list; }, tabPress: menuTabKeyPress };')(
    sp, { js(code) { w.js.push(code); } },
    function (f) { return f === 'Data/SKSE/Plugins/Thornswood.ini' ? w.file : w.mods[f] || ''; },
    function (m) { if (m !== 'fs') { throw new Error('require ' + m); } return fsStub; },
    function () { }, function (text) { w.applied.push(text); }, fovApplied);
  function after(run) {
    w.js.length = 0;
    run();
    const m = /setState\(([\s\S]*)\);\}catch/.exec(w.js[w.js.length - 1] || '');
    return m ? JSON.parse(m[1]) : null;
  }
  w.set = function (name, raw, anyway) { return after(function () { w.api.set(name, String(raw), anyway); }); };
  w.many = function (list) { return after(function () { w.api.many(list); }); };
  w.reset = function (what) { return after(function () { w.api.reset(what); }); };
  return w;
}

attempt('B', function () {
  const FILE = '; Thornswood\r\n\r\n[Emotes]\r\nWheelKey = 34\r\nStopKey = 49\r\n\r\n[Chat]\r\nChatKey = 28\r\n';
  // Skyrim's own controls, as a fresh controlmap has them: W and the rest.
  const MAPPED = { Forward: 17, Back: 31, 'Strafe Left': 30, 'Strafe Right': 32, Activate: 18, Jump: 57, Sneak: 29, Sprint: 56 };
  const w = writerRig(FILE, MAPPED);
  yes('B0 the writer\'s pieces are in thornswood-front.js', !!w);
  if (!w) { return; }

  let st = w.set('WheelKey', 35);
  yes('B1 H is not put on the wheel at once: the page is told the two things that have it',
      w.writes.length === 0 && st.taken.by === 'Trade and Tend your own wounds' && st.taken.name === 'WheelKey' && st.taken.code === 35 && st.taken.can === true);
  st = w.set('WheelKey', 210);
  yes('B1 a free key is written in place, keeping the file\'s CRLF and every other line',
      w.file === FILE.replace('WheelKey = 34', 'WheelKey = 210') && w.writes.join() === 'Data/SKSE/Plugins/Thornswood.ini');
  yes('B1 applied from the file as written, at once', w.applied.length === 1 && w.applied[0] === w.file);
  yes('B1 and the page is handed the new state with what happened',
      !!st && st.keys.WheelKey[0] === 210 && st.said === 'Insert is set.' && !st.bad && !st.taken);

  // Taken anyway: it moves over, and what lost its first key keeps its second.
  const over = writerRig('', MAPPED);
  over.set('LookActionTrade2', 33);
  st = over.set('WheelKey', 35, true);
  yes('B2 used anyway, H is the wheel\'s, and Trade has its other key, F, in its place',
      st.keys.WheelKey[0] === 35 && st.look.keys.Trade.join() === '33,0' && /^LookActionTrade = 33$/m.test(over.file) && !/LookActionTrade2/.test(over.file));
  yes('B2 and tending your own wounds, heard only in the inventory, is off H too, since the wheel is heard everywhere',
      st.keys.TradeWithKey[0] === 0);
  yes('B2 F1 is the game client\'s, and cannot be used anyway',
      over.set('WheelKey', 59).taken.can === false && over.set('WheelKey', 59, true).keys.WheelKey[0] === 35);
  st = over.set('WheelKey', 17);
  yes('B2 a key Skyrim moves you with says so', st.taken.by === 'Forward' && st.taken.can === true);
  yes('B2 and used anyway, it is', over.set('WheelKey', 17, true).keys.WheelKey[0] === 17);
  over.mods['Data/MCM/Config/TrueDirectionalMovement/settings.ini'] = '[x]\nuTargetLockKey = 66\n';
  yes('B2 a key another mod is heard on in the world names that mod\'s row', over.set('StopKey', 66).taken.mod === 'lock');

  const places = writerRig('', MAPPED);
  yes('B3 two places never heard together may share a key: Preserve food and Tend your own wounds sit on Add friend\'s and Trade\'s',
      places.api.state('').keys.FriendKey[0] === places.api.state('').look.keys.Friend[0] &&
      places.set('LookActionMute', 22).taken.by === 'Cut a key from a mold' && !places.set('LockKey', 38).taken);
  yes('B3 the wheel\'s own two are heard only while it is up, so W is free to them', !places.set('PageKey', 17).taken);

  st = w.set('WheelKey', 57);
  yes('B4 a key the page never offers is refused', /cannot be used here/.test(st.said) && st.bad && w.writes.length === 1);
  yes('B4 so is Shift with a key that is heard with or without it', /cannot be used here/.test(w.set('WheelKey', 1024 + 33).said) && w.writes.length === 1);
  yes('B4 the key it already is changes nothing', w.set('StopKey', 49).said === '' && w.writes.length === 1);
  yes('B4 a name that is not one of the settings writes nothing', w.set('MuteKey', 22) === null && w.set('HelpKey', 65) === null && w.writes.length === 1);
  yes('B4 the three keys heard in one spot take no second one', w.set('CloseKey2', 33) === null && w.writes.length === 1);

  w.set('CloseKey', 211);
  st = w.set('CloseKey', 1);
  yes('B5 a key can always go back to its own default, even Escape, which the page does not offer, and has no line then',
      st.said === 'Escape is set.' && st.keys.CloseKey[0] === 1 && !/CloseKey/.test(w.file));
  w.set('MoldKey', 207);
  yes('B5 a key the file does not have yet is added at the end', /\r\nChatKey = 28\r\nMoldKey = 207\r\n$/.test(w.file));
  st = w.set('MoldKey', 0);
  yes('B5 cleared, it has none, which is not its default', st.keys.MoldKey[0] === 0 && st.said === 'Cleared.' && /MoldKey = 0\r\n/.test(w.file));

  const actions = writerRig('LookActionTrade = 35\nLookShowTrade = 1\n', {});
  yes('B6 a look prompt key takes Shift with it', actions.set('LookActionTrade', 1059).look.keys.Trade[0] === 1059 && actions.api.state('').said === '');
  st = actions.set('LookShowTrade', 0);
  yes('B6 and a hidden row keeps its key', st.look.visible.Trade === false && st.look.keys.Trade[0] === 1059);
  yes('B6 every row back', actions.reset('rows').look.visible.Trade === true && !/LookShow/.test(actions.file));

  w.set('Fov', 90);
  yes('B7 the field of view is written', /\r\nFov = 90\r\n/.test(w.file));
  const unavailableFov = writerRig(FILE, MAPPED, false);
  const savedFov = unavailableFov.set('Fov', 90);
  yes('B7 a failed camera update reports the preference was saved without claiming it applied',
      /Fov = 90/.test(unavailableFov.file) && savedFov.said === 'Saved. The camera could not be updated.');
  st = w.set('Fov', 200);
  yes('B7 one outside 60 to 140 is refused', /goes from 60 to 140/.test(st.said) && st.bad && /Fov = 90/.test(w.file));
  w.set('Fov', 65);
  yes('B7 Skyrim\'s own takes the line out, so the game is left alone', !/Fov/.test(w.file));

  // Every whole number: written, held to its ends, and gone at its default.
  const range = new Function(names.table + 'const CHAT_FADE_MOST = 120;' + between(front, '  const COLOUR = ', '\n  function setNumber(') + 'return NUMBER_SETTINGS;')();
  const nums = writerRig('', MAPPED);
  const wrong = Object.keys(range).filter(function (n) {
    const r = range[n], other = r[2] === r[0] ? r[1] : r[0];
    nums.set(n, other);
    const kept = new RegExp('^' + n + ' = ' + other + '$', 'm').test(nums.file);
    const high = nums.set(n, r[1] + 1).bad, low = nums.set(n, r[0] - 1).bad, half = nums.set(n, other + 0.5).bad, none = nums.set(n, '').bad;
    const still = new RegExp('^' + n + ' = ' + other + '$', 'm').test(nums.file);
    nums.set(n, r[2]);
    return !(kept && high && low && half && none && still && nums.file.indexOf(n + ' ') < 0);
  });
  yes('B8 every number of the look, the chat, the voice and the screen is written, held to its ends, and has no line at its default (' +
      Object.keys(range).length + (wrong.length ? ', not ' + wrong.join(', ') : '') + ')', Object.keys(range).length > 25 && !wrong.length);

  w.set('TextSize', 130);
  yes('B9 the text size is written', /\r\nTextSize = 130\r\n/.test(w.file));
  yes('B9 a size that is not a choice is refused', /not one of the choices/.test(w.set('TextSize', 120).said) && /TextSize = 130/.test(w.file));
  w.set('TextSize', 100);
  yes('B9 100, the usual size, takes the line out', !/TextSize/.test(w.file));

  const fresh = writerRig('', MAPPED);
  fresh.set('WheelKey', 33);
  yes('B10 an empty file gets the one line', fresh.file === 'WheelKey = 33\n');
  yes('B10 every write went to Thornswood.ini and nowhere else',
      w.writes.concat(fresh.writes, over.writes, nums.writes).every(function (p) { return p === 'Data/SKSE/Plugins/Thornswood.ini'; }));
  const save = liftFrom(front, 'function saveSettings(changes) {', '  ') || '';
  const block = between(front, '  const SETTINGS_OFFERED = ', '\n  function applySettings(') || '';
  yes('B10 one writeFileSync in all of it, to INI, and the file read again before it is changed',
      (block.match(/writeFileSync\(/g) || []).length === 1 && /let text = readText\(INI\);/.test(save) && /writeFileSync\(INI, text\)/.test(save));
  yes('B10 and nothing writes the other mods\' files: they are only read',
      !/writeFileSync\([^)]*MCM/.test(front) && !/writeFileSync\([^)]*SKSEMenuFramework/.test(front));

  // A panel's own keys: any tab of this character's, none until one is set.
  const panels = writerRig('', MAPPED);
  yes('B11 no panel has a key until somebody gives it one', Object.keys(panels.api.state('').menuTabs).length === 0);
  panels.api.tabs(['identity', 'office-members']);
  yes('B11 and every tab this character has can have two', JSON.stringify(panels.api.state('').menuTabs) === '{"identity":[0,0],"office-members":[0,0]}');
  panels.set('MenuTab_identity_1', 258);
  st = panels.set('MenuTab_office_members_2', 3109);
  yes('B11 one with Ctrl and Shift held is kept, in the first place when that one is empty, and says them',
      st.menuTabs['office-members'].join() === '3109,0' && st.said === 'Ctrl+Shift+K is set.' && /MenuTab_office_members_1 = 3109/.test(panels.file));
  yes('B11 another tab\'s key names the tab', panels.set('MenuTab_identity_2', 3109).taken.tab === 'office-members');
  panels.js.length = 0;
  const pressed = panels.api.tabPress({ code: 258 });
  yes('B11 and the key opens that tab', pressed === true && /thornswoodMenu\.inFront\(null,"identity"\)/.test(panels.js.join()));
  yes('B11 held down it does not, nor does a key that is nobody\'s', !panels.api.tabPress({ code: 258, isHeld: true }) && !panels.api.tabPress({ code: 37 }));
  panels.set('MenuTab_identity_1', 0);
  yes('B11 cleared, only that one goes', !/MenuTab_identity/.test(panels.file) && /MenuTab_office_members_1/.test(panels.file));
  const before = panels.writes.length;
  yes('B11 a tab this character does not have is refused', panels.set('MenuTab_unknown_1', 260) === null && panels.writes.length === before);
  yes('B11 the menu can open at any of them, and at no other',
      panels.set('MenuOpens', 'office-members').opensAt === 'office-members' && panels.set('MenuOpens', 'reports').bad === true &&
      panels.set('MenuOpens', 'last').opensAt === '' && !/MenuOpens/.test(panels.file));

  // Changes that go together, and the ways back.
  const look = writerRig('; mine\nWheelKey = 33\nStopKey2 = 66\n', MAPPED);
  st = look.many('MenuTheme=3 MenuAccent=66051 MenuInk=1');
  yes('B12 colours that change together are one write', look.writes.length === 1 && st.menuLook.theme === 3 && st.menuLook.accent === 66051 && st.menuLook.ink === 1);
  yes('B12 and one wrong number among them writes nothing',
      look.many('MenuTheme=1 MenuAccent=99999999').bad === true && look.many('MenuTheme=1 WheelKey=33').bad === true &&
      look.many('MenuTheme=1 toString=1').bad === true && look.writes.length === 1);
  st = look.reset('look');
  yes('B12 Back to default takes the look out and leaves the keys', st.menuLook.theme === 4 && !/Menu/.test(look.file) && st.keys.WheelKey[0] === 33);
  st = look.reset('keys');
  yes('B12 Put every key back takes the keys out, second ones too, and leaves the rest', look.file === '; mine\n' && st.said === 'Every key is back.' && st.keys.WheelKey[0] === 34);
  yes('B12 and a page that is none of them does nothing', look.reset('everything') === null);
});

// ============================================================== C. live
attempt('C', function () {
  // readKeys, run with every variable it sets declared, from the template.
  const rk = liftFrom(front, 'function readKeys(text) {', '  ');
  const pieces = [liftFrom(front, 'function chatFadeOf(text) {', '  '),
                  liftFrom(front, 'function textSizeOf(text) {', '  '),
                  // A one line function, so not liftFrom, which reads to the next closing brace.
                  (/function needsBarsOf\(text\) \{[^\n]*\}/.exec(front) || [''])[0], (/function partyMarkersOf\(text\) \{[^\n]*\}/.exec(front) || [''])[0],
                  (/function partyStripOf\(text\) \{[^\n]*\}/.exec(front) || [''])[0],
                   (/function ownNameOf\(text\) \{[^\n]*\}/.exec(front) || [''])[0]];
  yes('C1 readKeys is in the front', !!rk && pieces.every(Boolean));
  if (!rk) { return; }
  const vars = [];
  rk.replace(/^\s+([A-Z_]+) = /gm, function (all, v) { if (vars.indexOf(v) < 0) { vars.push(v); } return all; });
  const run = new Function("'use strict';\nlet ini = '';\nconst T = {}, CHAT_FADE_MOST = 120;\n" +
    'const TEXT_SIZE_CHOICES = [100, 115, 130, 150];\n' +
    'let ' + vars.join(', ') + ';\n' + pieces.join('\n') + '\n' + names.read + names.name + names.table + names.second + rk +
    '\nreturn function (text) { readKeys(text); return { main: mainKey, ' + vars.map(function (v) { return v + ': ' + v; }).join(', ') + ' }; };')();
  const blank = run('');
  yes('C1 with nothing in the file every key is the template\'s: wheel G, chat Enter, / commands, F10 closes at creation',
      blank.WHEEL_KEY === TEMPLATE.WheelKey && blank.CHAT_KEY === TEMPLATE.ChatKey && blank.COMMAND_KEY === TEMPLATE.CommandKey &&
      blank.CLOSE_GAME_KEY === TEMPLATE.CloseGameKey);
  yes('C1 and the template has every key the front does, at the same place, and none it does not',
      Object.keys(SETTINGS_KEYS).every(function (k) { return TEMPLATE[k] === SETTINGS_KEYS[k]; }) &&
      Object.keys(TEMPLATE).filter(function (k) { return /Key$/.test(k); }).every(function (k) { return SETTINGS_KEYS[k] !== undefined || k === 'MarkKey'; }));
  yes('C1 and the chat fades after ten seconds with the bars on', blank.CHAT_FADE === 10 && blank.NEEDS_BARS === true);
  const moved = run('MoldKey = 33\nLockKey=34\nTradeWithKey = 23\nFriendKey = 46\nCloseGameKey = 67\nChatFade = 0\nNeedsBars = 0\n');
  yes('C2 a moved key moves what rides on it: tending with TradeWithKey, preserving with FriendKey',
      moved.MOLD_KEY === 33 && moved.LOCK_KEY === 34 && moved.TREAT_SELF_KEY === 23 && moved.PRESERVE_KEY === 46);
  yes('C2 and the names the prompts show', moved.MOLD_NAME === 'F' && moved.LOCK_NAME === 'G' &&
      moved.TREAT_SELF_NAME === 'I' && moved.PRESERVE_NAME === 'C' && moved.CLOSE_GAME_NAME === 'F9');
  yes('C2 and the chat and the needs bars', moved.CHAT_FADE === 0 && moved.NEEDS_BARS === false);
  yes('C2 and the party strip, shown unless it is 0', blank.PARTY_STRIP === true && run('PartyStrip = 0\n').PARTY_STRIP === false);
  yes('C2 and the map markers, shown unless it is 0', blank.PARTY_MARKERS === true && run('PartyMarkers = 0\n').PARTY_MARKERS === false);
  yes('C2 and your own name over your head, shown unless OwnName is 0 (#9832)',
      blank.OWN_NAME === true && run('OwnName = 0\n').OWN_NAME === false && run('OwnName=1\n').OWN_NAME === true);
  // What the game client is told, from the real claims and the real rule.
  const own = liftFrom(front, 'function ownNameToClient() {', '  '), claim = liftFrom(front, 'T.claimFocus = function (who, on) {', '  ');
  const world = {};
  const names9832 = new Function('globalThis', "'use strict';\nconst T = {}, claims = {}; let OWN_NAME = true;\n" +
    'function say() { } function applyFocus() { }\n' + own + '\n' + claim + ';\nownNameToClient();\n' +
    'return { claim: T.claimFocus, set: function (on) { OWN_NAME = on; ownNameToClient(); } };')(world);
  const told = function () { return world.__thornswoodOwnName; };
  const seen = [told()];
  names9832.claim('chat', true); seen.push(told());
  names9832.claim('menu', true); seen.push(told());
  names9832.claim('chat', false); seen.push(told());
  names9832.claim('menu', false); seen.push(told());
  yes('C2 the name shows, also while you type in the chat, goes while a window is open over it, and comes back',
      seen.join() === 'true,true,false,false,true');
  names9832.set(false); seen.push(told());
  names9832.claim('menu', true); names9832.claim('menu', false); seen.push(told());
  yes('C2 and hidden in Settings it stays hidden', seen.slice(5).join() === 'false,false');
  yes('C2 the game is told as the plugin loads and after every change', /\n  ownNameToClient\(\);\n/.test(front) &&
      /const fovApplied = fovChanged\(text\);\n    ownNameToClient\(\);/.test(front.replace(/\r/g, '')));
  yes('C2 the chat stays any number of seconds up to 120, and ten past that', run('ChatFade = 47\n').CHAT_FADE === 47 && run('ChatFade = 500\n').CHAT_FADE === 10);
  yes('C2 and the text size, 100 when nothing or something not offered is there (#4474)',
      blank.TEXT_SIZE === 100 && run('TextSize = 130\n').TEXT_SIZE === 130 && run('TextSize = 120\n').TEXT_SIZE === 100);
  const second = run('WheelKey = 33\nWheelKey2 = 47\nStopKey = 0\nStopKey2 = 49\n');
  yes('C3 a second key is read as the first, a first one as itself, and beside one that is off it does nothing',
      second.main(47) === 33 && second.main(33) === 33 && second.main(49) === 49);
  yes('C3 and with it gone from the file it is itself again', run('WheelKey = 33\n').main(47) === 47);
  const missing = Object.keys(SETTINGS_KEYS).filter(function (k) {
    return ['PageKey', 'CloseKey'].indexOf(k) < 0 && rk.indexOf("'" + k + "'") < 0;
  });
  yes('C3 readKeys reads every key the front uses' + (missing.length ? ' (not ' + missing.join(', ') + ')' : ''), missing.length === 0);

  const apply = liftFrom(front, 'function applySettings(text) {', '  ') || '';
  yes('C4 a change goes to the field of view, the chat, the help, the maneuvers and the requests',
      /fovChanged\(text\);/.test(apply) && /chatSettingsToPage\(\);/.test(apply) && /helpToPage\(\);/.test(apply) &&
      /maneuversToPage\(\);/.test(apply) && /requestKeysToPage\(\);/.test(apply));
  yes('C4 and to every plugin that reads Thornswood.ini', /const others = T\.settingsListeners \|\| \[\];/.test(apply) &&
      /T\.settingsListeners = T\.settingsListeners \|\| \[\];/.test(front));
  yes('C5 the emote plugin reads its keys again', /\(T\.settingsListeners = T\.settingsListeners \|\| \[\]\)\.push\(function \(\) \{\n  ini = readIni\(INI\);\n  OPEN_KEY  = key\('WheelKey', 34\);/.test(emotes));
  yes('C5 and the voice plugin its three', /T\.settingsListeners = T\.settingsListeners \|\| \[\]\)\.push\(function \(text\) \{/.test(voice) &&
      /PTT_KEY = grab\('PushToTalk', 47\);/.test(voice) && /MODE_KEY = grab\('VoiceModeKey', 48\);/.test(voice) && /LOCK_KEY = grab\('VoiceLockKey', 24\);/.test(voice));
  yes('C5 and both ask the front which key a second one stands for', /T\.mainKey\(e\.code\)/.test(emotes) && /front\.mainKey\(e\.code\)/.test(voice));

  // Run the whole camera block. Saving a key must not touch the camera.
  const hudUp = liftFrom(front, 'function hudPageUp() {', '  ');
  const fovBlock = between(front, '  const FOV_MIN = ', '\n  /*\n    HOW FAR PEOPLE AND NPCS ARE DRAWN');
  function cameraFixture(text, available = true) {
    const on = {}, once = {}, writes = [], messages = [];
    let time = 30000, ready = true;
    const sp = {
      on(name, fn) { on[name] = fn; },
      once(name, fn) { once[name] = fn; },
      setCameraFOV(v) { writes.push(v); if (!ready) throw new Error('no camera'); },
      setCameraFOVPreference(v) { writes.push(v); if (!ready) throw new Error('no camera'); }
    };
    if (!available) delete sp.setCameraFOVPreference;
    const hooks = new Function('sp', 'guard', 'ini', 'say', 'log', 'Date', 'globalThis',
      "'use strict';\nlet hudPages = 0;\n" + fovBlock + '\n' + hudUp +
      '\nreturn { changed: fovChanged, wanted: () => wantedFov, arrived: hudPageUp };')(
      sp, (_, fn) => fn, text, t => messages.push(t), () => {}, { now: () => time }, {});
    return { writes, messages, ...hooks, ready(value) { ready = value; },
      emit(name) {
        time += 1500;
        const first = once[name];
        delete once[name];
        if (first) first({});
        if (on[name]) on[name]({});
      } };
  }
  const startup = cameraFixture('Fov = 94\n');
  startup.emit('update');
  yes('C6 startup applies the saved angle once', startup.writes.join() === '94');
  for (let k = 0; k < 6; k++) startup.emit('update');
  startup.emit('cameraStateChanged');
  startup.emit('menuClose');
  startup.emit('loadGame');
  yes('C6 an installed preference costs no timer, menu, state or load rewrites', startup.writes.length === 1);
  const noLoadJoin = cameraFixture('Fov = 96\n');
  noLoadJoin.ready(false);
  noLoadJoin.emit('update');
  noLoadJoin.ready(true);
  noLoadJoin.arrived();
  noLoadJoin.arrived();
  yes('C6 arrival without a load retries a pending preference only once', noLoadJoin.writes.join() === '96,96');
  const beforeSave = startup.writes.length;
  startup.changed('Fov = 94\nChatFade = 30\n');
  yes('C6 an unrelated save makes no camera call or announcement',
      startup.writes.length === beforeSave && startup.messages.length === 0);
  const noAngle = cameraFixture('Fov = \r\n99\r\n');
  const decimal = cameraFixture('\uFEFFfov = 91.5 ; own choice\r\n');
  noAngle.emit('update');
  decimal.emit('update');
  yes('C6 a setting stays on its own line, accepts a fraction and ignores an INI comment',
      !noAngle.writes.length && decimal.writes.join() === '91.5');
  const mixed = cameraFixture('');
  mixed.emit('update');
  const writer = writerRig('FOV = 90\r\n', {});
  writer.set('Fov', 100);
  mixed.changed(writer.file);
  mixed.changed('fov = 102\n');
  yes('C6 the camera reads the spelling preserved by the settings writer', mixed.writes.join() === '100,102');
  mixed.changed('Fov = 65\n');
  mixed.changed('');
  yes('C6 reset releases the preference once, leaving the configured defaults to the game',
      mixed.writes.length === 3 && mixed.writes[2] === null);

  const absentCamera = cameraFixture('', false);
  const rejected = cameraFixture('');
  rejected.ready(false);
  yes('C6 a missing or throwing native keeps the requested angle without announcing it',
      absentCamera.changed('Fov = 90\n') === false && absentCamera.wanted() === 90 &&
      rejected.changed('Fov = 90\n') === false && rejected.wanted() === 90 &&
      !absentCamera.messages.length && !rejected.messages.length);
  rejected.ready(true);
  rejected.emit('loadGame');
  rejected.emit('loadGame');
  yes('C6 an unavailable camera is retried at load until it accepts the preference',
      rejected.writes.join() === '90,90');
  const camera = cameraFixture('');
  camera.emit('update');
  camera.changed('Fov = -1\n');
  camera.changed('Fov = 141\n');
  camera.changed('Fov = NaN\n');
  camera.changed('Fov = 65\n');
  yes('C6 absent, invalid and default settings at rest leave the camera alone',
      !camera.writes.length && !camera.messages.length);
  yes('C6 settings apply immediately at the two ends of the slider',
      camera.changed('Fov = 60\n') && camera.changed('Fov = 140\n') &&
      camera.writes.join() === '60,140' && camera.messages.length === 2);
  camera.ready(false);
  const tried = camera.changed('Fov = 110\n');
  const reset = camera.changed('');
  camera.ready(true);
  camera.emit('update');
  camera.emit('loadGame');
  camera.emit('loadGame');
  camera.changed('');
  yes('C6 reset after a failed edit releases the last good preference and retries only a failed release',
      tried === false && reset === false && camera.messages.length === 2 && camera.wanted() === 0 &&
      JSON.stringify(camera.writes) === '[60,140,110,null,null]');
  yes('C7 the look and the page are two of the overlays, the look first',
      /const OVERLAYS = \['thornswood-theme\.js',[\s\S]*?'thornswood-settings\.js'[\s\S]*?\];/.test(front));
  yes('C7 opened and closed on its own move the settings claim, ready, opened and up hand it the state, and set, use, many and reset go to their writers',
      /if \(what === 'settings:opened'\) \{ settingsShown = true; T\.claimFocus\('settings', true\); settingsToPage\(''\); return; \}/.test(front) &&
      /if \(what === 'settings:closed'\) \{ settingsShown = false; T\.claimFocus\('settings', false\); return; \}/.test(front) &&
      /if \(what === 'settings:ready'\) \{[^\n]*settingsToPage\(''\); return; \}/.test(front) &&
      /what === 'settings:up'/.test(front) && /'settings:down'/.test(front) &&
      ['set', 'use', 'many', 'reset'].every(function (k) { return front.indexOf("'settings:" + k + " '") > 0; }));
  yes('C7 native thumb-button down is offered to Settings or its grouped menu',
      /if \(\(e\.code === 259 \|\| e\.code === 260\) && \(T\.hasFocus\('settings'\) \|\| T\.hasFocus\('menu'\)\)\)[\s\S]{0,250}captureThumbButton/.test(front));
});

// ============================================================ D. where it opens
attempt('D', function () {
  const menuTabs = read('game', 'ui', 'thornswood-menu-tabs.js');
  yes('D1 Settings and Help are tabs of the Esc menu', /'settings'/.test(menuTabs) && /'help'/.test(menuTabs));
  yes('D3 the party panel has Settings beside Help, and it opens Settings and puts the panel down',
      /'<button id="' \+ ID \+ '-help">Help<\/button>' \+\n\s*'<button id="' \+ ID \+ '-settings">Settings<\/button>'/.test(party) &&
      /root\.querySelector\('#' \+ ID \+ '-settings'\)\.onclick = settings;/.test(party) &&
      /function settings\(\) \{\n\s*try \{ if \(window\.thornswoodSettings\) \{ window\.thornswoodSettings\.open\(\); \} \} catch \(e\) \{ \}\n\s*close\(\);/.test(party));
});

// ============================================================ E. the launcher
attempt('E', function () {
  yes('E1 no Controls page and no rail button for it',
      !/x:Name="NavControls"/.test(xaml) && !/x:Name="PageControls"/.test(xaml) && !/PageControls/.test(shellCs) && !/BuildControls/.test(shellCs + pagesCs));
  yes('E1 no field of view, chat fade or needs bars on the launcher\'s Settings',
      !/x:Name="BoxFov"/.test(xaml) && !/x:Name="ChatFadeRow"/.test(xaml) && !/x:Name="ChkNeedsBars"/.test(xaml) &&
      !/static class (Fov|ChatFade|NeedsBars)\b/.test(displayCs));
  yes('E2 the launcher writes no key: Keys.cs only reads Thornswood.ini',
      !/Write(All)?(Lines|Text)|WriteIni|WriteJsonKey|static string Set\(/.test(keysCs) && /public static List<Binding> All\(\)/.test(keysCs));
  // The line on the launcher's Settings that said where they are changed went
  // with the rest of its explanations in the round seven look (#9224).
  yes('E3 resolution, the display mode, the frame limit and VSync stay on the launcher (#3146)',
      /x:Name="BoxResolution"/.test(xaml) && /x:Name="BoxFrameLimit"/.test(xaml) && /x:Name="ChkVSync"/.test(xaml) &&
      /x:Name="DisplayModeRow"/.test(xaml));
  // #3146 took the card off with the help pages, which Patrick had not asked
  // for; it came back on 30 Oct. Each row is read out of Thornswood.ini.
  yes('E4 the Play page\'s In game card names the menu, the emote wheel, trade, party and friend keys as bound',
      /<Border x:Name="QuickKeysCard"[^>]*>\s*<StackPanel>\s*<tw:CapsText Text="In game"/.test(xaml) && /<UniformGrid x:Name="QuickKeys"[^>]*\/>/.test(xaml) &&
      /keys = Keys\.All\(\);/.test(shellCs) &&
      /Id = "menu", Key = "", Value = DikName\(1\)/.test(keysCs) && /AddKeyFor\(keys, "menu",/.test(shellCs) &&
      ['emotewheel', 'tradewith', 'party', 'friendkey'].every(function (id) {
        return new RegExp('AddKeyFor\\(keys, "' + id + '",').test(shellCs) && new RegExp('Dx\\("' + id + '",').test(keysCs);
      }));
});

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
