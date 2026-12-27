'use strict';
// test-4172-vortex-setup-steps.js
//
//     node tests/test-4172-vortex-setup-steps.js
//
// #4172. The install steps named Vortex with a free Nexus Mods account as a
// need, then started from "Install the collection in Vortex" and "Vortex
// takes it from there": nothing said where to get Vortex, to log it in to the
// Nexus account, or which button on the collection's page hands the
// collection to Vortex. Each place that gives the install steps (join.md's
// collection step, help.md's first install, the Downloads page's collection
// step) now says all three, before the adult-content stop, in words that do
// not depend on where things sit on the screen. The Downloads page's steps
// are a line each since #9206: it links Vortex and the join page.
//
// The button is the one the launcher's own comment names (Checks.cs, the
// nxm link Nexus's "Add to Vortex" hands Windows, #5200). The download page
// is Vortex's own mod page on Nexus Mods, site/mods/1.
//
// READ ME FIRST.txt, the third text the issue named, is no longer carried
// (scripts/release/Build-SetupFiles.ps1), so it has nothing to fix.
//
// Read only.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
  catch (e) { return null; }
}
// From a heading to the next heading of its level, flattened to one line.
function section(text, heading) {
  const at = text.indexOf(heading);
  if (at < 0) return '';
  const rest = text.slice(at + heading.length);
  const end = rest.search(/\n## /);
  return (end < 0 ? rest : rest.slice(0, end)).replace(/\s+/g, ' ');
}

const join = read('site/data/site/join.md') || '';
const help = read('site/data/help.md') || '';
const dl = read('site/lib/downloads.js') || '';
// The Downloads page is short on purpose (#9206): its step is a line and its
// buttons, and "The long version" under the steps is the join page, whose
// step is held in full below. Read as downloads.js writes it, comments out.
const code = dl.split('\n').filter(function (l) { return !/^\s*\/\//.test(l); }).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
const at = code.indexOf("step('Install the collection in Vortex'");
const next = at < 0 ? -1 : code.indexOf('out += step(', at);
const dlStep = at < 0 ? '' : code.slice(at, next < 0 ? undefined : next);
// The link itself, as markdown or as an href, to exactly that address.
const LINK = /(?:\]\(|href=")https:\/\/www\.nexusmods\.com\/site\/mods\/1(?:\)|")/;
const steps = [
  ['join.md, 4. Install the collection in Vortex', section(join, '## 4. Install the collection in Vortex'), section(join, '## 4. Install the collection in Vortex')],
  ['help.md, Installing it the first time', section(help, '## Installing it the first time'), section(help, '## Installing it the first time')]
];

steps.forEach(function (s) {
  const where = s[0], t = s[1], raw = s[2];
  yes(where + ': the step is there', t.length > 0);
  yes(where + ': says where to download Vortex, and links its page on Nexus Mods',
      /Download it from \[?its page on Nexus Mods/.test(t) && LINK.test(raw));
  yes(where + ': says to log Vortex in to the same Nexus Mods account',
      /log in to Nexus Mods in it with the same account/.test(t));
  yes(where + ': names the button on the collection\'s page that hands it to Vortex',
      /press \**Add to Vortex\** on the collection's page/.test(t));
  const setup = t.indexOf('No Vortex yet?');
  yes(where + ': says it before the adult-content stop', setup >= 0 && setup < t.search(/turn on adult content/i));
  yes(where + ': gives no screen position for any of it', !/(top|bottom|left|right)[- ](?:corner|of the|side|hand)/i.test(t.slice(setup, setup + 400)));
});
yes('the Downloads page has the step', dlStep.length > 0);
yes('  with a button to Vortex\'s own page on Nexus Mods', /button\('https:\/\/www\.nexusmods\.com\/site\/mods\/1', 'Vortex'\)/.test(dlStep));
yes('  and under the steps, the way to the join page, which says the rest', /button\('\/join', 'The long version'\)/.test(code.slice(next)));
yes('  and never that Vortex takes it from there', !/Vortex takes it from there/.test(code));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
