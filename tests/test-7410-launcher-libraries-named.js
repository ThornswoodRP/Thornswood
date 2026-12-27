// test-7410-launcher-libraries-named.js
//
//     node tests\test-7410-launcher-libraries-named.js
//
// Two places say which libraries the launcher carries, and why each is
// watched: .github\dependabot.yml's paragraph on the launcher and the header
// of tests\test-3683-launcher-advisories.js. Both had fallen behind
// launcher\app\Thornswood.csproj (#7410): dependabot.yml left out NLayer,
// ProtectedData and Velopack, and the advisories header still said Dependabot
// had no nuget entry, which it has had since #4161. This holds both to the
// project: every PackageReference in it is named there by its full package
// name, and the header gives no reason that is no longer true. Read only, no
// network.
'use strict';
const fs = require('fs');
const path = require('path');
// The one way to take XML and HTML comments out (#5641): strip until
// nothing changes, then cut at an opener left with no end.
const { noComments } = require('./html-comments');

const REPO = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
let passed = 0;
let failed = 0;
function yes(what, ok) {
  if (ok) { passed++; console.log('PASS  ' + what); } else { failed++; console.log('FAIL  ' + what); }
}

// Every PackageReference the project names, comments left out.
function packages(xml) {
  const live = noComments(xml);
  const out = [];
  for (const m of live.matchAll(/<PackageReference\b[^>]*\bInclude="([^"]+)"/g)) {
    if (out.indexOf(m[1]) < 0) out.push(m[1]);
  }
  return out;
}
// The comment paragraph of dependabot.yml that starts with the given words,
// up to the next bare '#' line.
function paragraph(yml, start) {
  const lines = yml.split('\n');
  const at = lines.findIndex((l) => l.startsWith('# ' + start));
  if (at < 0) return '';
  const out = [];
  for (let i = at; i < lines.length && lines[i] !== '#' && lines[i].startsWith('#'); i++) out.push(lines[i].replace(/^#\s?/, ''));
  return out.join(' ');
}
// The comment lines at the top of a harness, before its code.
function header(js) {
  const lines = js.split('\n');
  const out = [];
  for (const l of lines) { if (!l.startsWith('//')) break; out.push(l.replace(/^\/\/\s?/, '')); }
  return out.join(' ');
}
// A name is named when it stands as a word, not as part of a longer name
// (Avalonia inside Avalonia.Desktop does not count for Avalonia).
function names(text, name) {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('(^|[^A-Za-z0-9.])' + esc + '(?![A-Za-z0-9]|\\.[A-Za-z0-9])').test(text);
}

const pkgs = packages(read('launcher/app/Thornswood.csproj'));
yes('the launcher project names its libraries (' + pkgs.join(', ') + ')', pkgs.length >= 5);
const dep = paragraph(read('.github/dependabot.yml'), 'The launcher is C# in launcher/app/Thornswood.csproj');
yes('dependabot.yml has its paragraph on the launcher', dep.length > 0);
const head = header(read('tests/test-3683-launcher-advisories.js'));
yes('the advisories harness has a header', head.length > 0);
for (const p of pkgs) {
  yes('dependabot.yml names ' + p + ' among the launcher\'s libraries', names(dep, p));
  yes('the advisories header names ' + p, names(head, p));
}
yes('the advisories header no longer says Dependabot has no nuget entry (#4161 gave it one)',
  !/has no nuget entry/i.test(head));
yes('and it says why it still asks beside Dependabot', /beside Dependabot/.test(head));

// The readers over planted text, so one that finds nothing cannot pass.
yes('planted: a commented PackageReference is not read',
  packages('<ItemGroup>\n<PackageReference Include="A" Version="1" />\n<!-- <PackageReference Include="B" Version="2" /> -->\n</ItemGroup>').join() === 'A');
yes('planted: Avalonia inside Avalonia.Desktop does not name Avalonia', !names('Avalonia.Desktop only', 'Avalonia'));
yes('planted: a name at the end of a sentence is named', names('and Velopack.', 'Velopack'));
yes('planted: the paragraph stops at the bare # line',
  paragraph('# The launcher is here\n# NLayer\n#\n# Velopack\n', 'The launcher is').indexOf('Velopack') < 0);

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
