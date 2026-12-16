'use strict';
/*
  test-4768-ui-channels.js

      node game/tests/test-4768-ui-channels.js

  Every channel the game's page says something on has a plugin that hears
  it (#4768).

  WHY THIS EXISTS. The page talks to the plugins in one way only:
  window.skyrimPlatform.sendMessage(channel, ...), which every plugin hears
  as a browserMessage whose first argument is the channel. A plugin answers
  only the channels it compares that first argument to. The bridge used to
  make a window.skymp whose send posted on 'thornswood-ui', and no plugin
  compared anything to 'thornswood-ui', so everything sent that way was
  dropped with no line anywhere. A channel nobody hears looks exactly like
  one somebody does from the page's side, so it is caught here instead.

  A. Every sendMessage call in game/ui/*.js names its channel as a written
     string, so the channel can be read here (comments are not calls).
  B. So does every sendMessage in page code a plugin puts into the page
     (the strings in game/plugins/*.js that the plugins run in the browser).
  C. Every one of those channels is compared to the first argument inside
     some plugin's browserMessage handler.
  D. The bridge makes no window.skymp: the front guards its absence itself,
     and a stand-in is how the unheard channel came about.
  E. The check itself: the bridge as it was on main before #4768 (its send
     on 'thornswood-ui') is caught by C.

  BRIDGE=<file> reads another copy of the bridge in place of
  game/ui/thornswood-bridge.js, which is how this was shown to fail on main.
  Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const UI = path.join(ROOT, 'game', 'ui');
const PLUGINS = path.join(ROOT, 'game', 'plugins');
const BRIDGE = process.env.BRIDGE || path.join(UI, 'thornswood-bridge.js');

let pass = 0, fail = 0;
function yes(what, ok) { console.log((ok ? 'PASS  ' : 'FAIL  ') + what); if (ok) pass++; else fail++; }

/*
  Two copies of a JavaScript file, both the same length as it, so a place in
  one is the same place in the others:
  - code: comments blanked, strings kept as written;
  - bare: comments, strings, template literals and regular expressions all
    blanked, so brackets in it are only the code's own.
  Newlines are kept in both. A regular expression starts where a '/' cannot
  be a division: after an operator, an opening bracket, a comma or a keyword.
*/
function split(src) {
  const code = src.split('');
  const bare = src.split('');
  const n = src.length;
  const blank = (arr, from, to) => { for (let k = from; k < to; k++) if (arr[k] !== '\n') arr[k] = ' '; };
  let i = 0;
  let last = '';          // the last code character that was not white space
  let lastWord = '';      // the last word, to tell `return /x/` from `a / b`
  const REGEX_AFTER = '(,=:[!&|?{};+-*%<>~^';
  const REGEX_WORDS = ['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw'];

  function quoted(q) {           // i is on the opening quote; returns the end
    let j = i + 1;
    while (j < n && src[j] !== q) {
      if (src[j] === '\\') j++;
      else if (src[j] === '\n') break;   // a broken string; stop at the line
      j++;
    }
    return j + 1;
  }
  function template() {          // i is on the backtick; returns the end
    let j = i + 1;
    while (j < n && src[j] !== '`') {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === '$' && src[j + 1] === '{') {
        // A ${...} with only plain code, strings and nested braces inside.
        let depth = 1; j += 2;
        while (j < n && depth > 0) {
          const c = src[j];
          if (c === '{') depth++;
          else if (c === '}') depth--;
          else if (c === '\'' || c === '"') { const save = i; i = j; j = quoted(c) - 1; i = save; }
          j++;
        }
        continue;
      }
      j++;
    }
    return j + 1;
  }
  function regex() {             // i is on the opening slash; returns the end
    let j = i + 1, inClass = false;
    while (j < n) {
      const c = src[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '\n') break;
      if (inClass) { if (c === ']') inClass = false; }
      else if (c === '[') inClass = true;
      else if (c === '/') break;
      j++;
    }
    j++;
    while (j < n && /[a-z]/i.test(src[j])) j++;   // flags
    return j;
  }

  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      let j = i; while (j < n && src[j] !== '\n') j++;
      blank(code, i, j); blank(bare, i, j); i = j; continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let j = src.indexOf('*/', i + 2); j = j === -1 ? n : j + 2;
      blank(code, i, j); blank(bare, i, j); i = j; continue;
    }
    if (c === '\'' || c === '"') {
      const j = quoted(c); blank(bare, i + 1, j - 1); i = j; last = c; lastWord = ''; continue;
    }
    if (c === '`') {
      const j = template(); blank(bare, i + 1, j - 1); i = j; last = c; lastWord = ''; continue;
    }
    if (c === '/' && (last === '' || REGEX_AFTER.indexOf(last) !== -1 || REGEX_WORDS.indexOf(lastWord) !== -1)) {
      const j = regex(); blank(bare, i + 1, j); i = j; last = '/'; lastWord = ''; continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < n && /[\w$]/.test(src[j])) j++;
      lastWord = src.slice(i, j); last = src[j - 1]; i = j; continue;
    }
    if (!/\s/.test(c)) { last = c; lastWord = ''; }
    i++;
  }
  return { code: code.join(''), bare: bare.join('') };
}

function lineAt(src, at) { return src.slice(0, at).split('\n').length; }

// Each sendMessage( in some text: the channel it names, or null when it
// names none that can be read. In page code inside a plugin's string the
// quotes around the channel may be escaped.
const CALL = /\bsendMessage\s*\(/g;
const CHANNEL = /^\s*\\?(['"`])([^'"`\\]+)\\?\1/;
function sends(text) {
  const out = [];
  let m;
  CALL.lastIndex = 0;
  while ((m = CALL.exec(text))) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 200);
    const c = CHANNEL.exec(after);
    out.push({ at: m.index, channel: c ? c[2] : null });
  }
  return out;
}

// The channels a plugin hears: inside each `.on('browserMessage', ...)`, the
// strings its handler compares the first argument to.
function heard(file, src) {
  const { code, bare } = split(src);
  const out = new Set();
  const handlers = [];
  const ON = /\.on\(\s*['"]browserMessage['"]\s*,/g;
  let m;
  while ((m = ON.exec(code))) {
    const open = code.indexOf('(', m.index);
    let depth = 0, end = -1;
    for (let k = open; k < bare.length; k++) {
      if (bare[k] === '(') depth++;
      else if (bare[k] === ')') { depth--; if (depth === 0) { end = k; break; } }
    }
    if (end === -1) { handlers.push({ file, ok: false, line: lineAt(src, m.index) }); continue; }
    const body = code.slice(open, end + 1);
    let compiles = true;
    try { new vm.Script('void ' + body); } catch (e) { compiles = false; }
    handlers.push({ file, ok: compiles, line: lineAt(src, m.index) });
    // The name the handler gives the message's arguments, then only that
    // name's [0], so another list's first entry compared in the same handler
    // is not taken for a channel.
    const bound = /(?:const|let|var)\s+(\w+)\s*=\s*\(?\s*(?:\w+\s*&&\s*)?\w+\.arguments\b/.exec(body);
    const names = bound ? [bound[1]] : [];
    const param = /^\(\s*['"]browserMessage['"]\s*,\s*(?:\w+\(\s*['"][^'"]*['"]\s*,\s*)?(?:function\s*)?\(?\s*(\w+)/.exec(body);
    if (param) names.push(param[1] + '.arguments');
    for (const name of names) {
      const v = name.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
      const CMP = new RegExp('\\b' + v + '\\[0\\]\\s*[!=]==?\\s*([\'"])([^\'"]+)\\1|([\'"])([^\'"]+)\\3\\s*[!=]==?\\s*' + v + '\\[0\\]', 'g');
      let c;
      while ((c = CMP.exec(body))) out.add(c[2] || c[4]);
    }
  }
  return { channels: out, handlers };
}

// ------------------------------------------------------------ the plugins --
const pluginFiles = fs.readdirSync(PLUGINS).filter((f) => f.endsWith('.js')).sort();
const hearers = new Map();      // channel -> plugin files that hear it
const pageSends = [];           // sends in page code the plugins put in
const allHandlers = [];
for (const f of pluginFiles) {
  const src = fs.readFileSync(path.join(PLUGINS, f), 'utf8');
  const h = heard(f, src);
  allHandlers.push(...h.handlers);
  for (const ch of h.channels) { if (!hearers.has(ch)) hearers.set(ch, []); hearers.get(ch).push(f); }
  for (const s of sends(split(src).code)) pageSends.push({ file: 'game/plugins/' + f, line: lineAt(src, s.at), channel: s.channel });
}
yes('the plugins have browserMessage handlers (' + allHandlers.length + ' in ' +
    new Set(allHandlers.map((h) => h.file)).size + ' files)', allHandlers.length >= 4);
const brokenHandlers = allHandlers.filter((h) => !h.ok);
yes('each handler was read whole (it compiles on its own)' +
    (brokenHandlers.length ? ': not ' + brokenHandlers.map((h) => h.file + ':' + h.line).join(', ') : ''),
    brokenHandlers.length === 0);
yes('the channels they hear are read (' + Array.from(hearers.keys()).sort().join(', ') + ')',
    hearers.has('thornswood-front') && hearers.has('thornswood') && hearers.has('thornswood-emote'));

// ------------------------------------------------------------------ the page --
const uiFiles = fs.readdirSync(UI).filter((f) => f.endsWith('.js')).sort();
const uiSends = [];
for (const f of uiFiles) {
  const file = f === 'thornswood-bridge.js' ? BRIDGE : path.join(UI, f);
  const src = fs.readFileSync(file, 'utf8');
  for (const s of sends(split(src).code)) uiSends.push({ file: 'game/ui/' + f, line: lineAt(src, s.at), channel: s.channel });
}

const unreadUi = uiSends.filter((s) => s.channel === null);
yes('A. every sendMessage in game/ui names its channel as a written string (' + uiSends.length + ' calls)' +
    (unreadUi.length ? ': not ' + unreadUi.map((s) => s.file + ':' + s.line).join(', ') : ''),
    uiSends.length >= 20 && unreadUi.length === 0);

const unreadPage = pageSends.filter((s) => s.channel === null);
yes('B. every sendMessage in page code the plugins put in names its channel (' + pageSends.length + ' calls)' +
    (unreadPage.length ? ': not ' + unreadPage.map((s) => s.file + ':' + s.line).join(', ') : ''),
    pageSends.length >= 5 && unreadPage.length === 0);

const byChannel = new Map();
for (const s of uiSends.concat(pageSends)) {
  if (s.channel === null) continue;
  if (!byChannel.has(s.channel)) byChannel.set(s.channel, []);
  byChannel.get(s.channel).push(s);
}
/*
  The Server Mechanics package's requests (the Esc menu's panels, 16 Dec
  2026) are heard by no plugin of ours: the game's client hears them, in the
  package's OwnerPanelService (skymp5-client/src/services/services/
  ownerPanelService.ts, its REQUESTS list), which the engine port brings.
  When the engine's client source is in this checkout, each must be in that
  list; when it is not, each says so as a SKIP.
*/
const PACKAGE_REQUESTS = ['ownerPanelGameplayQuery', 'ownerPanelGameplaySave', 'ownerPanelSpellDamageQuery', 'ownerPanelSpellDamageSave',
  'ownerPanelDungeonQuery', 'ownerPanelDungeonManage', 'ownerPanelEquipmentQuery', 'ownerPanelEquipmentSave',
  'ownerPanelCraftingQuery', 'ownerPanelCraftingSave'];
const OWNER_PANEL = path.join(ROOT, 'engine', 'skymp', 'skymp5-client', 'src', 'services', 'services', 'ownerPanelService.ts');
const ownerPanel = fs.existsSync(OWNER_PANEL) ? fs.readFileSync(OWNER_PANEL, 'utf8') : null;
let skip = 0;
for (const ch of Array.from(byChannel.keys()).sort()) {
  const where = byChannel.get(ch);
  const first = where[0];
  const who = hearers.get(ch);
  if (!who && PACKAGE_REQUESTS.indexOf(ch) >= 0) {
    if (ownerPanel === null) {
      skip++;
      console.log('SKIP  C. ' + ch + ' (first ' + first.file + ':' + first.line + ') is the package\'s request, heard by the client\'s ' +
                  'OwnerPanelService, and the engine\'s client source is not in this checkout');
    } else {
      const req = /const REQUESTS\s*=\s*\[([\s\S]*?)\]/.exec(ownerPanel);
      yes('C. ' + ch + ' (first ' + first.file + ':' + first.line + ') is heard by the client\'s OwnerPanelService',
          !!req && new RegExp('[\'"]' + ch + '[\'"]').test(req[1]));
    }
    continue;
  }
  yes('C. ' + ch + ' (' + where.length + ' send' + (where.length === 1 ? '' : 's') + ', first ' +
      first.file + ':' + first.line + ') is heard by ' + (who ? who.join(', ') : 'no plugin'), !!who);
}

// ---------------------------------------------------------------- the bridge --
const bridge = split(fs.readFileSync(BRIDGE, 'utf8')).code;
yes('D. the bridge makes no window.skymp', !/window\.skymp\s*=[^=]/.test(bridge));

// ------------------------------------------------------------- the check --
// main's bridge before #4768, the part of it that sent: C must catch it.
const OLD = [
  "  if (!window.skymp) {",
  "    var handlers = {};",
  "    window.skymp = {",
  "      send: function (obj) {",
  "        try { sp.sendMessage('thornswood-ui', JSON.stringify(obj)); }",
  "        catch (e) { }",
  "      }",
  "    };",
  "  }"
].join('\n');
const old = sends(split(OLD).code);
yes('E. the old bridge\'s send is read as the channel thornswood-ui',
    old.length === 1 && old[0].channel === 'thornswood-ui');
yes('   and no plugin hears thornswood-ui, so C fails it', !hearers.has('thornswood-ui'));
yes('   and D fails it', /window\.skymp\s*=/.test(split(OLD).code));
// A send that is only described in a comment is not a call.
yes('   a sendMessage written in a comment is not read as a send',
    sends(split("// sp.sendMessage('nobody', x)\n/* sendMessage('nobody') */ var a = 1;").code).length === 0);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed' + (skip ? ', ' + skip + ' skipped' : ''));
process.exitCode = fail ? 1 : 0;
