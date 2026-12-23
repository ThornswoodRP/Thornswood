'use strict';
/*
  test-4338-oneoff-readme.js

      node tests/test-4338-oneoff-readme.js

  #4338. scripts\oneoff\README.md said nothing in the repository calls its
  scripts, while harnesses run four of them and read more, so a sweep that
  took the folder at its word would have broken them. #6665 named most of
  them; test-4346-secrets-one-reader.ps1 (which reads Undo-DiscordBuild.ps1
  and Add-SkyrimUnbound.ps1) and test-5165-checkout-moves-engine.ps1 (which
  holds Reset-History.ps1 to its exemption) were still left out.

    A  every harness whose code, not only its comments, names a script in
       scripts\oneoff is named on the folder's README;
    B  the README no longer says nothing calls them, and says what taking
       one out means;
    C  the check sees the old state: a harness that reads one, missing from
       the page, fails it, and a script named only in a comment does not.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// A harness's code with its comments taken out, so a script named only in a
// note of why does not count as one it runs or reads.
function code(name, text) {
  if (/\.js$/.test(name)) {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  }
  if (/\.ps1$/.test(name)) {
    return text.replace(/<#[\s\S]*?#>/g, '').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  }
  if (/\.py$/.test(name)) {
    return text.replace(/("""|''')[\s\S]*?\1/g, '').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  }
  return text;
}

// Every harness: tests\test-* and each top folder's own tests\test-*, the
// bot's Python ones included.
const SKIP = new Set(['tests', 'node_modules', 'worktrees', 'temp', 'local', '.git']);
const HARNESS = /^test-.*\.(js|ps1|py)$/;
const harnesses = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => HARNESS.test(f)).map((f) => 'tests/' + f);
for (const d of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (!d.isDirectory() || SKIP.has(d.name) || !fs.existsSync(path.join(ROOT, d.name, 'tests'))) continue;
  for (const f of fs.readdirSync(path.join(ROOT, d.name, 'tests'))) if (HARNESS.test(f)) harnesses.push(d.name + '/tests/' + f);
}

const scripts = fs.readdirSync(path.join(ROOT, 'scripts', 'oneoff')).filter((f) => f !== 'README.md');
const readme = read('scripts/oneoff/README.md');

function unnamed(files, page) {
  const out = [];
  for (const h of files) {
    const body = code(h.name, h.text);
    const uses = scripts.filter((s) => body.includes(s));
    if (uses.length && !page.includes(path.basename(h.name))) out.push(h.name + ' (' + uses.join(', ') + ')');
  }
  return out;
}

// ---- A ----------------------------------------------------------------------
const all = harnesses.map((h) => ({ name: h, text: read(h) }));
const users = all.filter((h) => scripts.some((s) => code(h.name, h.text).includes(s)));
const left = unnamed(all, readme);
yes('A  every harness that names a script in scripts/oneoff in its code is on the README (' + users.length + ' of ' + all.length + ' harnesses)',
  scripts.length > 20 && users.length >= 15 && left.length === 0, left.join('; '));
for (const h of ['test-4346-secrets-one-reader.ps1', 'test-5165-checkout-moves-engine.ps1']) {
  yes('A  ' + h + ' is one of them, and named', users.some((u) => u.name === 'tests/' + h) && readme.includes(h));
}

// ---- B ----------------------------------------------------------------------
yes('B  the README does not say nothing calls its scripts', !/nothing in the repository calls/i.test(readme));
yes('B  it says what taking a script out means', /Taking a script out of this folder means taking it out of each test named for\s+it above or in the table, in the same change\./.test(readme));

// ---- C ----------------------------------------------------------------------
const reads = { name: 'tests/test-x-reads.ps1', text: "$t = Get-Content (Join-Path $Repo 'scripts\\oneoff\\" + scripts[0] + "')\n" };
const notes = { name: 'tests/test-y-notes.ps1', text: '<#\n  ' + scripts[0] + ' once did this.\n#>\n# As ' + scripts[0] + ' made it.\n$x = 1\n' };
yes('C  the check fails a harness that reads one and is not on the page', unnamed([reads], readme).length === 1);
yes('C  and passes one that names it only in comments', unnamed([notes], readme).length === 0);
yes('C  and the page before this change left two harnesses out',
  unnamed(all, readme.replace(/test-4346-secrets-one-reader\.ps1|test-5165-checkout-moves-engine\.ps1/g, '')).length === 2);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
