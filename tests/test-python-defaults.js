// test-python-defaults.js
//
// Every path a Python script under scripts\ builds from its own folder lands
// inside this repository, and the table builders' defaults are this
// repository's game\ files.
//
// WHY THIS EXISTS. Issue #1139. The Python table builders moved from tools\ to
// scripts\dev\, one folder deeper, and four of them kept defaults that climbed
// three levels: from scripts\dev that is the folder that CONTAINS the
// repository. Run with no arguments, Build-DoorTable.py wrote doors.json and
// the gamemode blocks outside the repo, or stopped because game\gamemode.js was
// not there, so nothing in the repo changed and the table stayed stale without
// a word. Build-BenchTable.py, Build-CastTable.py and Measure-MineBuildings.py
// had the same climb.
//
// HOW. Read, not run. A script names its own folder, or a folder above it,
// in three forms, and this reads all of them (#4951):
//   os.path.dirname(os.path.abspath(__file__)), one dirname or several;
//   Path(__file__).resolve().parent, then .parent again or .parents[N];
//   a name given one of those, and that name with .parent or dirname after it.
// Every os.path.join whose first argument is one of those and whose other
// arguments are plain strings, and every `folder / 'a' / 'b'`, is resolved
// from where the script sits and must stay inside the repository. The same
// reader is run first over made-up scripts that climb one level too far in
// each form, which it must find. The four builders' defaults must be exactly
// the game\ files they build.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..'); // the tests are in tests\, the repository is one folder up
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p, out); }
    else if (/\.py$/.test(e.name)) { out.push(p); }
  }
  return out;
}

const scripts = walk(path.join(REPO_DIR, 'scripts'), []);
yes('there are Python scripts under scripts to read (' + scripts.length + ')', scripts.length > 5);

const inside = REPO_DIR.replace(/[\\/]+$/, '') + path.sep;

// The text from an opening parenthesis at `at` to its partner, and where it
// ends; strings are stepped over.
function group(src, at) {
  let depth = 0, q = null;
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; } else if (c === q) { q = null; } continue; }
    if (c === '\'' || c === '"') { q = c; continue; }
    if (c === '(') { depth++; }
    else if (c === ')') { depth--; if (!depth) { return { inner: src.slice(at + 1, i), end: i + 1 }; } }
  }
  return null;
}
// Split at the commas that are not inside parentheses or a string.
function args(text) {
  const out = []; let depth = 0, q = null, from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '\\') { i++; } else if (c === q) { q = null; } continue; }
    if (c === '\'' || c === '"') { q = c; } else if (c === '(' || c === '[') { depth++; } else if (c === ')' || c === ']') { depth--; }
    else if (c === ',' && !depth) { out.push(text.slice(from, i)); from = i + 1; }
  }
  out.push(text.slice(from));
  return out.map(function (x) { return x.trim(); }).filter(function (x) { return x.length; });
}
function literal(text) { const m = /^(?:'([^'\\]*)'|"([^"\\]*)")$/.exec(text.trim()); return m ? (m[1] !== undefined ? m[1] : m[2]) : null; }

// The folder or file an expression names, or null when it is not one of the
// forms above. `file` is the script; `names` the names it gave such paths.
function where(expr, file, names) {
  let e = expr.trim();
  if (e === '__file__') { return file; }
  if (Object.prototype.hasOwnProperty.call(names, e)) { return names[e]; }
  // .parent, .parents[N], .resolve(), .absolute() at the end.
  let m = /^(.*)\.parent$/s.exec(e);
  if (m) { const w = where(m[1], file, names); return w === null ? null : path.dirname(w); }
  m = /^(.*)\.parents\[(\d+)\]$/s.exec(e);
  if (m) { let w = where(m[1], file, names); if (w === null) { return null; } for (let i = 0; i <= Number(m[2]); i++) { w = path.dirname(w); } return w; }
  m = /^(.*)\.(resolve|absolute)\(\)$/s.exec(e);
  if (m) { return where(m[1], file, names); }
  m = /^(os\.path\.(?:dirname|abspath|realpath|normpath)|(?:pathlib\.)?Path|str)\(/.exec(e);
  if (m) {
    const g = group(e, m[0].length - 1);
    if (!g || g.end !== e.length) { return null; }
    const a = args(g.inner);
    if (a.length !== 1) { return null; }
    const w = where(a[0], file, names);
    if (w === null) { return null; }
    return m[1] === 'os.path.dirname' ? path.dirname(w) : w;
  }
  if (/^os\.path\.join\(/.test(e)) {
    const g = group(e, 'os.path.join'.length);
    if (!g || g.end !== e.length) { return null; }
    const a = args(g.inner);
    const base = where(a[0], file, names);
    const parts = a.slice(1).map(literal);
    if (base === null || parts.some(function (x) { return x === null; })) { return null; }
    return path.resolve(base, ...parts);
  }
  return null;
}

// Every path one script builds from its own folder. The script is read top
// to bottom, so a name means what it was given last above where it is used.
function pathsIn(file, src) {
  const names = {};
  const out = [];
  const steps = [];
  let m;
  // Names given a path: NAME = <expr>, the whole of one statement.
  const assignRx = /^[ \t]*([A-Za-z_]\w*)[ \t]*=[ \t]*([^\n=].*)$/gm;
  while ((m = assignRx.exec(src)) !== null) {
    const at = m.index + m[0].indexOf(m[2]);
    let rhs = m[2];
    // A statement that goes on to the next lines inside parentheses.
    const open = rhs.indexOf('(');
    if (open >= 0) {
      const g = group(src, at + open);
      if (g) { rhs = src.slice(at, g.end) + (src.slice(g.end).match(/^(?:\.\w+(?:\(\)|\[\d+\])?)*/) || [''])[0]; }
    }
    steps.push({ at: m.index, name: m[1], rhs: rhs.replace(/\s+#.*$/, '') });
  }
  // os.path.join(<a path>, 'a', 'b').
  const joinRx = /os\.path\.join\(/g;
  while ((m = joinRx.exec(src)) !== null) {
    const g = group(src, m.index + m[0].length - 1);
    if (g) { steps.push({ at: m.index, join: args(g.inner) }); }
  }
  // <a path> / 'a' / 'b', where <a path> is a name with .parent or
  // .parents[N] after it, or Path(__file__)... written out.
  const slashRx = /((?:(?:pathlib\.)?Path\(__file__\)(?:\.resolve\(\))?|\b[A-Za-z_]\w*)(?:\.parent|\.parents\[\d+\]|\.resolve\(\))*)((?:\s*\/\s*(?:'[^'\\]*'|"[^"\\]*"))+)/g;
  while ((m = slashRx.exec(src)) !== null) {
    steps.push({ at: m.index + 0.5, slash: m[1], parts: (m[2].match(/'[^']*'|"[^"]*"/g) || []).map(function (q) { return q.slice(1, -1); }) });
  }
  steps.sort(function (x, y) { return x.at - y.at; });
  for (const st of steps) {
    if (st.name) {
      const w = where(st.rhs, file, names);
      if (w !== null) { names[st.name] = w; } else { delete names[st.name]; }
    } else if (st.join) {
      if (st.join.length < 2) { continue; }
      const base = where(st.join[0], file, names);
      const parts = st.join.slice(1).map(literal);
      if (base === null || parts.some(function (x) { return x === null; })) { continue; }
      out.push({ parts: parts.join('/'), to: path.resolve(base, ...parts) });
    } else {
      const base = where(st.slash, file, names);
      if (base === null) { continue; }
      out.push({ parts: st.parts.join('/'), to: path.resolve(base, ...st.parts.join('/').split('/')) });
    }
  }
  return out;
}
function isInside(to) { return (to + path.sep).startsWith(inside) || to === REPO_DIR; }

// The reader first, over made-up scripts in scripts\dev that climb one level
// too far, each in its own form (#1139's bug), and the same climbs right.
const fake = path.join(REPO_DIR, 'scripts', 'dev', 'Made-Up.py');
const TOO_FAR = {
  'os.path.join on a dirname name': "HERE = os.path.dirname(os.path.abspath(__file__))\nOUT = os.path.join(HERE, '..', '..', '..', 'game', 'data', 'x.json')\n",
  'nested dirname': "ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))\nOUT = os.path.join(ROOT, 'game', 'data', 'x.json')\n",
  'dirname of a name': "here = os.path.dirname(os.path.abspath(__file__))\nroot = os.path.dirname(os.path.dirname(os.path.dirname(here)))\nOUT = os.path.join(root, 'game', 'data', 'x.json')\n",
  'pathlib .parent chain': "HERE = pathlib.Path(__file__).resolve().parent\nOUT = HERE.parent.parent.parent / 'game/data/x.json'\n",
  'pathlib root name': "HERE = Path(__file__).resolve().parent\nROOT = HERE.parent.parent.parent\nOUT = ROOT / 'game' / 'data' / 'x.json'\n",
  'pathlib .parents[N]': "ROOT = Path(__file__).resolve().parents[3]\nOUT = ROOT / 'game' / 'data' / 'x.json'\n",
  'a join written over two lines': "OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..',\n    'game', 'data', 'x.json')\n"
};
for (const form of Object.keys(TOO_FAR)) {
  const bad = pathsIn(fake, TOO_FAR[form]);
  const right = pathsIn(fake, TOO_FAR[form].replace(/'\.\.', '\.\.', '\.\.',/, "'..', '..',").replace('.parent.parent.parent', '.parent.parent')
    .replace('os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath', 'os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath')
    .replace('os.path.dirname(os.path.dirname(os.path.dirname(here)))', 'os.path.dirname(os.path.dirname(here))').replace('parents[3]', 'parents[2]'));
  yes('the reader finds a climb one level too far by ' + form + ' (' + bad.map(function (p) { return path.relative(REPO_DIR, p.to); }).join(', ') + ')',
      bad.length > 0 && bad.every(function (p) { return !isInside(p.to); }));
  yes('   and the same climb right lands on game/data/x.json (' + right.map(function (p) { return path.relative(REPO_DIR, p.to); }).join(', ') + ')',
      right.length > 0 && right.every(function (p) { return path.relative(REPO_DIR, p.to).split(path.sep).join('/') === 'game/data/x.json'; }));
}

const found = {};     // file -> [resolved paths]
const outside = [];
let joins = 0;
for (const file of scripts) {
  const src = fs.readFileSync(file, 'utf8').split('\r').join('');
  for (const p of pathsIn(file, src)) {
    joins++;
    (found[file] = found[file] || []).push(p.to);
    if (!isInside(p.to)) { outside.push(path.relative(REPO_DIR, file) + ': ' + p.parts + ' is ' + p.to); }
  }
}
// The scripts #4951 named, which build their paths with pathlib.
for (const name of ['Build-NpcPopulation.py', 'Build-ResourceLocations.py']) {
  const got = (found[path.join(REPO_DIR, 'scripts', 'dev', name)] || []).length;
  yes(name + '\'s pathlib paths are read (' + got + ')', got > 0);
}
yes('the paths built from a script\'s own folder were found to check (' + joins + ')', joins >= 10);
for (const o of outside) { console.log('      outside the repository: ' + o); }
yes('every one of them lands inside this repository', outside.length === 0);

// The four builders #1139 named, by their defaults, and where they write the
// gamemode's tables.
const WANT = {
  'Build-BenchTable.py': ['game/data/recipes.json'],
  'Build-CastTable.py': ['game/data/cast.json'],
  'Build-DoorTable.py': ['game/data/doors.json'],
  'Measure-MineBuildings.py': ['game/data/doors.json'],
  // The tables the gamemode reads, one file each since #5191: every builder
  // takes its folder from here unless --tables names another.
  'gamemode_tables.py': ['game/gamemode-tables']
};
for (const name of Object.keys(WANT)) {
  const file = path.join(REPO_DIR, 'scripts', 'dev', name);
  const got = (found[file] || []).map(function (p) { return path.relative(REPO_DIR, p).split(path.sep).join('/'); });
  const missing = WANT[name].filter(function (w) { return got.indexOf(w) < 0; });
  yes(name + '\'s defaults are this repository\'s ' + WANT[name].join(' and ') +
      (missing.length ? ' (not found: ' + missing.join(', ') + '; it builds ' + got.join(', ') + ')' : ''),
      missing.length === 0);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
