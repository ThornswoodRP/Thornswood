'use strict';
/*
  test-7518-feed-launcher-names.js

      node tests/test-7518-feed-launcher-names.js

  #7518. docs/FEED.md walked through the feed reader #5608 took out of the
  launcher, in three forms: a citation (`GitHub.cs:AssetUrl`), which
  tests/test-1075-script-citations.js holds to launcher/app; the file and the
  name apart (`Updater.cs` `Pending`), which the page's top note calls
  history; and a dotted name (`Updater.Pending`), which was neither, so it
  rotted with no test failing. Current code was also written apart, so a
  reader could not tell which names are live.

    A  FEED.md writes no launcher name dotted (`Class.Member`); .NET's own
       names on the list below are the only dotted spans;
    B  every name written apart (`X.cs` `Name`) is gone from launcher/app/X.cs,
       so current code is always a citation that test-1075 checks;
    C  every launcher\app\ path the page names is a file in launcher/app;
    D  each section that tells what a launcher did with the feed opens with
       its History line;
    E  FEED.md stays in test-1075's WIDE list, so its citations are checked.

  Then teeth: A, B and C each catch a made-up case. Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// .NET's own names, which are not launcher code.
const DOTNET = ['File.Replace'];

// Whether a .cs text declares a class, method, field or property of that name
// (the same reading as test-1075's).
function declares(text, name) {
  return new RegExp('\\b(?:class|struct|enum|interface)\\s+' + esc(name) + '\\b').test(text) ||
    new RegExp('^[ \\t]*(?:\\[[^\\]\\n]*\\][ \\t]*)*(?:(?:public|private|internal|protected|static|readonly|volatile|const|override|virtual|abstract|async|new)\\s+)*[\\w.<>\\[\\],?]+\\s+' + esc(name) + '\\s*[(={;]', 'm').test(text) ||
    new RegExp('^[ \\t]*(?:(?:public|private|internal|protected|static|readonly|override|virtual|abstract)\\s+)+[\\w.<>\\[\\],?]+\\s+' + esc(name) + '\\s*$\\s*\\{', 'm').test(text);
}

// Every problem with a page's launcher names, given the launcher's files.
function problems(page, app) {
  const out = [];
  const line = (i) => page.slice(0, i).split('\n').length;
  let m;
  const dotted = /`([A-Z][A-Za-z0-9]*\.[A-Z][A-Za-z0-9]*)`/g;
  while ((m = dotted.exec(page)) !== null) {
    if (DOTNET.indexOf(m[1]) < 0) out.push('A ' + line(m.index) + ' `' + m[1] + '` is dotted: cite it as `File.cs:Name` if it is code now, or write it apart if it is gone');
  }
  const apart = /`([A-Za-z]+\.cs)`[ \t\n]+`([A-Za-z_]\w*)`/g;
  while ((m = apart.exec(page)) !== null) {
    const text = app[m[1]];
    if (text !== undefined && declares(text, m[2])) out.push('B ' + line(m.index) + ' `' + m[1] + '` `' + m[2] + '` is written as history, but ' + m[1] + ' declares ' + m[2] + ': cite it as `' + m[1] + ':' + m[2] + '`');
  }
  const paths = /launcher\\app\\([\w.-]+\.\w+)/g;
  while ((m = paths.exec(page)) !== null) {
    if (app[m[1]] === undefined) out.push('C ' + line(m.index) + ' launcher\\app\\' + m[1] + ' is not a file in launcher/app');
  }
  return out;
}

// The launcher's files, by name.
const app = {};
const dir = path.join(ROOT, 'launcher', 'app');
for (const f of fs.readdirSync(dir)) {
  if (fs.statSync(path.join(dir, f)).isFile()) app[f] = fs.readFileSync(path.join(dir, f), 'utf8');
}
yes('launcher/app has its .cs files to read against, ' + Object.keys(app).filter((f) => /\.cs$/.test(f)).length + ' of them',
  Object.keys(app).filter((f) => /\.cs$/.test(f)).length > 10);

const page = read('docs/FEED.md');
const found = problems(page, app);
for (const k of ['A', 'B', 'C']) {
  const mine = found.filter((f) => f[0] === k);
  yes(k + '  ' + { A: 'no launcher name is dotted', B: 'no current launcher name is written as history', C: 'every launcher\\app\\ path is a file there' }[k] + (mine.length ? ': ' + mine.length : ''), mine.length === 0);
  mine.forEach((f) => console.log('      ' + f.slice(2)));
}

// D: the History lines.
const SECTIONS = ['## Where it is and how a launcher reads it', '### A pack entry',
  '## How a launcher decides what is new', '## Syncing to the release record (#1050)',
  '## version.json in two (#1050)'];
for (const s of SECTIONS) {
  const at = page.indexOf('\n' + s + '\n');
  const first = at < 0 ? '' : page.slice(at + s.length + 2).replace(/^\n+/, '').split('\n')[0];
  yes('D  "' + s.replace(/^#+ /, '') + '" opens with its History line', /^\*\*History\b/.test(first));
}
yes('D  the page\'s top note still says it was retired from the launcher by #5608',
  /\*\*Retired from the launcher by #5608/.test(page.split('\n## ')[0]));

// E: test-1075 checks the page's citations.
const t1075 = read('tests/test-1075-script-citations.js');
const wide = (t1075.match(/const WIDE = \[([^\]]*)\]/) || [, ''])[1];
yes('E  FEED.md is in test-1075\'s WIDE list', wide.indexOf("'docs/FEED.md'") >= 0);

// Teeth.
{
  const fake = { 'Thing.cs': 'static class Thing\n{\n    public static void Live(int a) { }\n}\n' };
  const got = (s) => problems(s, fake).map((f) => f[0]);
  yes('teeth: a dotted launcher name is caught', got('a `Thing.Live` b').join() === 'A');
  yes('teeth: .NET\'s File.Replace passes', got('a `File.Replace` b').length === 0);
  yes('teeth: current code written apart is caught', got('a `Thing.cs` `Live` b').join() === 'B');
  yes('teeth: a gone name written apart passes', got('a `Thing.cs` `Gone` b').length === 0);
  yes('teeth: a launcher\\app\\ path to no file is caught', got('a `launcher\\app\\Gone.cs` b').join() === 'C');
  yes('teeth: a launcher\\app\\ path to a file passes', got('a `launcher\\app\\Thing.cs` b').length === 0);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
