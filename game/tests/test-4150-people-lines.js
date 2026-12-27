// test-4150-people-lines.js
//
//     node game/tests/test-4150-people-lines.js
//
// #4150. Two lines people read named a file. The crafting book's line for a
// Bulwark or a Berserker said "classes.md gives it manoeuvres rather than
// recipes", a page of this repository, spelt unlike the K panel and the
// maneuver lines. The /tp refusal on a server with no playtester list said
// "private\door.json is missing", a file on the server, and in a string
// literal \d is no escape, so people read "privatedoor.json". Nothing held
// the lines people read to either, so each was written as the writer saw it.
//
//   B  the crafting book's lines for a half that makes nothing name no file
//      and say maneuvers, the K panel's word
//   T  every line the gamemode tells a person (the literals of each
//      toProfile, tell, say, toActor or whisper call) names no file
//   E  no string literal in the gamemode or the panels holds a backslash
//      that is no escape, so none loses it
//   S  "manoeuvre" is nowhere in the gamemode or the panels; the K panel
//      and the maneuver panel say maneuver
//
// Reads files only.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function sources() {
  const out = [];
  for (const d of ['game/gamemode', 'game/ui']) {
    for (const n of fs.readdirSync(path.join(ROOT, d)).sort()) {
      if (/\.(ts|js)$/.test(n)) { out.push(d + '/' + n); }
    }
  }
  return out;
}
const SOURCES = sources();
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }

// A file a person has no use for: a name with one of these endings.
const FILE = /\b[\w-]+\.(md|json|esp|esm|esl|ps1|txt|yml|yaml|cfg|ini|log|ts)\b/;

// The single and double quoted literals of a stretch of code, as written.
function literals(code) {
  const out = [];
  const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g;
  let m;
  while ((m = re.exec(code))) { out.push(m[1] !== undefined ? m[1] : m[2]); }
  return out;
}
// The escapes a literal may hold; any other character after a backslash is
// dropped by the language, and the backslash with it.
function uselessEscape(lit) {
  for (let i = 0; i < lit.length; i++) {
    if (lit[i] !== '\\') { continue; }
    const c = lit[i + 1];
    if (!/[nrtbfv0'"\\xu\n\/]/.test(c)) { return '\\' + c; }
    i++;
  }
  return '';
}
// Where a call that opens at src[open] closes, quotes and nesting followed.
function callEnd(src, open) {
  let depth = 0, q = null;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; } else if (c === q) { q = null; } continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '(') { depth++; }
    else if (c === ')') { depth--; if (depth === 0) { return i; } }
  }
  return src.length;
}
// Code without its comments, so a comment's words are not taken for a line.
function code(src) {
  return src.split('\n').map(function (ln) {
    const t = ln.trim();
    return (t.indexOf('//') === 0 || t.indexOf('*') === 0 || t.indexOf('/*') === 0) ? '' : ln;
  }).join('\n');
}

// ---- B. the crafting book ------------------------------------------------
const character = read('game/gamemode/character.ts');
const block = /var HALF_MAKES_NOTHING = \{([\s\S]*?)\n\s*\};/.exec(character);
const book = block ? literals(block[1]) : [];
yes('the crafting book has its lines for the halves that make nothing (' + book.length + ')', book.length >= 5);
const bookFiles = book.filter(function (s) { return FILE.test(s); });
yes('B1 none of them names a file' + (bookFiles.length ? ' (' + bookFiles.map(function (s) { return s.match(FILE)[0]; }).join(', ') + ')' : ''),
  bookFiles.length === 0);
const warrior = book.filter(function (s) { return /^Warriors do not craft/.test(s); });
yes('B2 the Bulwark and Berserker lines say maneuvers, as the K panel does',
  warrior.length === 2 && warrior.every(function (s) { return /\bmaneuvers\b/.test(s); }));

// ---- T. every line told to a person --------------------------------------
const CALL = /\b(toProfile|tell|say|sayTo|toActor|whisper|__thornswoodToProfile)\s*\(/g;
const told = [];
let calls = 0;
for (const f of SOURCES) {
  if (/(^|\/)gamemode\.js$/.test(f)) { continue; }
  const src = code(read(f));
  let m;
  CALL.lastIndex = 0;
  while ((m = CALL.exec(src))) {
    calls++;
    const open = src.indexOf('(', m.index);
    for (const s of literals(src.slice(open, callEnd(src, open) + 1))) {
      if (FILE.test(s)) { told.push(f + ':' + src.slice(0, m.index).split('\n').length + ' (' + s.match(FILE)[0] + ')'); }
    }
  }
}
yes('the gamemode and the panels tell people things through ' + calls + ' calls', calls > 200);
yes('T1 none of what they tell names a file' + (told.length ? ': ' + told.join(', ') : ''), told.length === 0);

// ---- E. no literal loses a backslash -------------------------------------
const lost = [];
for (const f of SOURCES) {
  const lines = code(read(f)).split('\n');
  lines.forEach(function (ln, i) {
    for (const s of literals(ln)) {
      const e = uselessEscape(s);
      if (e) { lost.push(f + ':' + (i + 1) + ' (' + e + ')'); }
    }
  });
}
yes('E1 no string literal holds a backslash that is no escape' + (lost.length ? ': ' + lost.join(', ') : ''),
  lost.length === 0);
yes('E2 and the check sees one: \'private\\door.json\' as it was written', uselessEscape('private\\door.json') === '\\d');
yes('E3 and passes an escaped backslash', uselessEscape('data\\\\merchant-traders.json') === '');

// ---- S. one spelling -----------------------------------------------------
const british = SOURCES.filter(function (f) { return !/(^|\/)gamemode\.js$/.test(f) && /manoeuvre/i.test(read(f)); });
yes('S1 "manoeuvre" is nowhere in the gamemode or the panels' + (british.length ? ' (' + british.join(', ') + ')' : ''),
  british.length === 0);
yes('S2 the Esc menu and the maneuver panel say maneuver',
  /maneuver/i.test(require('../../tests/fixtures/esc-menu').source()) && /maneuver/.test(read('game/ui/thornswood-maneuvers.js')));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
