#!/usr/bin/env node
// scripts/dev/Harness-Home.js
//
// Issue #6107. A harness that reads only one product (the site, the
// launcher, voice or the game) belongs in that product's own tests folder,
// beside its code (plan line 42; tests/README.md). Any harness put in tests/
// goes on the gate by itself, so nothing held the move but each author's
// memory: tests/test-4406-signin-failure-line.js and
// tests/test-5033-hub-current-page.js landed in tests/ on 11 Nov 2026, ten
// days after the site's harnesses moved to site/tests/.
//
// WHAT A HARNESS READS. Only the gate map says (Affected-Harnesses.js build,
// from gate-map.yml's trace of the whole gate): every path in the checkout a
// harness opened, looked at, failed to find or listed. A scan of a
// harness's source cannot tell. Measured on main on 30 Nov 2026, one found
// 281 of 714 harnesses in tests/ reading one product, counted
// test-feed-serve.js and test-play-join.js as site-only though both load
// tests/site-files.js, and missed reads under records/ and docs/.
//
// THE RULE. A harness in tests/ reads only one product when its map entry
// has reads, holds a read of its own file (a trace without one lost the
// harness's process, as Affected-Harnesses.js lostTrace says), and every
// path it read or listed, less what every harness touches to start (the
// checkout's root, package.json, tests/, tests/package.json and its own
// file), is that product's folder or under it. A read of anything else, a
// shared helper in tests/ among them, keeps it where it is. A harness the map
// names as always (no map it can be held to) is not judged.
//
// ONLY WHAT IS NEW. The harnesses in tests/ that read one product before
// this check are listed and left where they are: moving them all would touch
// files open pull requests change. A harness added to tests/ after SINCE,
// by git's own record of the commits since, fails the check.
//
//   node scripts/dev/Harness-Home.js <map.json>
//
// Prints one ::error:: line for each new one, naming its product, and the
// older ones as plain lines. Exit 1 when a new one reads only one product, 2
// when the map or the history cannot be read, 0 otherwise. gate-map.yml runs
// it on the map it has just built.
//
// BEFORE THE MERGE (#9702). A map is of what main holds, so that check named
// a harness in the wrong place only once it had landed: it turned main's
// gate map red on 16 and 21 Dec 2026, seven harnesses in all, until somebody
// moved each one. A pull request's own harness has no map, so build.yml's job
// "homes" traces the harnesses the change adds to tests/, those alone, on the
// pull request and again in the merge queue, and holds them by the same rule:
//
//   node scripts/dev/Harness-Home.js --added <base commit> <plan.json>
//   node scripts/dev/Harness-Home.js --judge <map.json> <name> [<name> ...]
//
// --added prints the harnesses in tests/ that are in HEAD and not in the base
// commit, one a line, a harness moved into tests/ among them, less those the
// pick's plan (Run-Gate.ps1 -Pick) does not run: one off the gate has no map
// on main either, and a content check the laid build cannot check would stop
// before it had read what it reads. --judge reads the map of their trace.
// Exit 1 when one reads only one product, and when one did not pass or the
// trace lost its run, since what it reads is then not known.
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const REPO = path.join(__dirname, '..', '..');
// The commit this check came in on top of: a harness added to tests/ after
// it is new. The ones before it are listed, never failed.
const SINCE = '44e029de09979964aa6a65068ba6a17faa3cfb38';
// The products with a tests folder of their own (tests/README.md).
const PRODUCTS = ['site', 'launcher', 'voice', 'game'];
// What a harness touches to start, whatever it tests.
const STARTUP = new Set(['.', 'package.json', 'tests', 'tests/package.json']);

// A path as the map holds it, less an NTFS stream name (the Windows trace
// records tests/x.ps1:Zone.Identifier beside tests/x.ps1).
function plain(p) {
  const slash = p.lastIndexOf('/');
  const colon = p.indexOf(':', slash + 1);
  return colon >= 0 ? p.slice(0, colon) : p;
}
function productOf(p) {
  for (const prod of PRODUCTS) {
    if (p === prod || p.startsWith(prod + '/')) { return prod; }
  }
  return '';
}

// The one product a harness in tests/ reads, or '' when it reads none, more
// than one, or anything outside the products.
function oneProduct(name, entry, root) {
  if (name.indexOf('/') >= 0 || !entry || entry.always) { return ''; }
  const own = 'tests/' + name;
  const reads = (entry.reads || []).map(plain);
  if (!reads.some(r => r.toLowerCase() === own.toLowerCase())) { return ''; }
  const found = new Set();
  for (const p of reads.concat((entry.lists || []).map(plain))) {
    if (STARTUP.has(p) || p.toLowerCase() === own.toLowerCase()) { continue; }
    const prod = productOf(p);
    if (!prod) { return ''; }
    found.add(prod);
  }
  if (found.size !== 1) { return ''; }
  const prod = [...found][0];
  return fs.existsSync(path.join(root, prod, 'tests')) ? prod : '';
}

function git(root, words) {
  return cp.spawnSync('git', ['-C', root].concat(words), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

// The harnesses added to tests/ since SINCE, by name, as the map keys them.
function addedSince(root, since) {
  const anc = git(root, ['merge-base', '--is-ancestor', since, 'HEAD']);
  if (anc.status !== 0) {
    throw new Error(since + ' is not in this checkout\'s history of HEAD, so what is new in tests/ cannot be told (check out with fetch-depth 0)');
  }
  const log = git(root, ['log', '--no-renames', '--diff-filter=A', '--name-only', '--format=', since + '..HEAD', '--', 'tests']);
  if (log.status !== 0) { throw new Error('git log could not list what was added to tests/: ' + (log.stderr || '').trim()); }
  const out = new Set();
  for (const l of log.stdout.split('\n')) {
    const m = /^tests\/(test-[^/]+\.(?:js|ps1|py))$/.exec(l.trim());
    if (m) { out.add(m[1]); }
  }
  return out;
}

function check(map, root, since) {
  const added = addedSince(root, since);
  const fresh = [], older = [];
  for (const name of Object.keys(map.harnesses || {}).sort()) {
    const prod = oneProduct(name, map.harnesses[name], root);
    if (!prod) { continue; }
    (added.has(name) ? fresh : older).push({ name: name, product: prod });
  }
  return { fresh: fresh, older: older };
}

// The harnesses HEAD has in tests/ and the base commit does not, by name, less
// those the pick's plan does not run.
function addedBy(root, base, plan) {
  const d = git(root, ['diff', '--name-only', '--no-renames', '--diff-filter=A', base, 'HEAD', '--', 'tests']);
  if (d.status !== 0) { throw new Error('git could not list what the change adds to tests/ against ' + base + ': ' + (d.stderr || '').trim()); }
  const run = new Set([].concat(...(plan.shares || []), ...((plan.linux || {}).shares || [])));
  return d.stdout.split('\n').map(l => /^tests\/(test-[^/\s]+\.(?:js|ps1))$/.exec(l.trim()))
    .filter(m => m && run.has(m[1])).map(m => m[1]).sort();
}

// The traced harnesses named, by the rule: {wrong: [{name, product}],
// unknown: [{name, why}], fine: [{name, why}]}. One that did not pass, or
// whose run the trace lost, was not read, so what it reads is not known. One
// that always runs for another reason is not judged, as main's map does not
// judge it: it asks git about the tree, or it started a window, whose files
// Windows itself (csrss.exe) opened from the build in out/, which is no
// product's.
const NOT_KNOWN = /^did not pass when traced|^the trace holds no read of its own file/;
function judge(map, root, names) {
  const out = { wrong: [], unknown: [], fine: [] };
  for (const name of names) {
    const entry = (map.harnesses || {})[name];
    if (!entry) { out.unknown.push({ name: name, why: 'the trace has no entry for it' }); continue; }
    if (entry.always && NOT_KNOWN.test(entry.always)) { out.unknown.push({ name: name, why: entry.always }); continue; }
    const prod = oneProduct(name, entry, root);
    if (prod) { out.wrong.push({ name: name, product: prod }); }
    else { out.fine.push({ name: name, why: entry.always ? 'not judged, as main\'s map does not judge it: ' + entry.always : 'does not read one product alone' }); }
  }
  return out;
}

module.exports = { oneProduct: oneProduct, check: check, addedBy: addedBy, judge: judge, SINCE: SINCE, PRODUCTS: PRODUCTS };

function added(base, file) {
  if (!base || !file) { console.error('give the base commit and the plan: node scripts/dev/Harness-Home.js --added <base commit> <plan.json>'); return 2; }
  try {
    for (const n of addedBy(REPO, base, JSON.parse(fs.readFileSync(file, 'utf8')))) { console.log(n); }
  } catch (e) { console.error(e.message); return 2; }
  return 0;
}

function judged(file, names) {
  if (!file || !names.length) { console.error('give the map and the harnesses: node scripts/dev/Harness-Home.js --judge <map.json> <name> [<name> ...]'); return 2; }
  let got;
  try { got = judge(JSON.parse(fs.readFileSync(file, 'utf8')), REPO, names); } catch (e) {
    console.log('::error::the new harnesses in tests/ were not held to their homes: ' + e.message);
    return 2;
  }
  for (const h of got.fine) { console.log('tests/' + h.name + ' stays in tests/: ' + h.why); }
  for (const h of got.wrong) {
    console.log('::error file=tests/' + h.name + '::tests/' + h.name + ' reads only ' + h.product + '/, so it belongs in ' + h.product + '/tests/ (#6107). Move it there: git mv tests/' + h.name + ' ' + h.product + '/tests/, and find the repository two folders up from it.');
  }
  for (const h of got.unknown) { console.log('::error file=tests/' + h.name + '::what tests/' + h.name + ' reads is not known, so whether it belongs in tests/ is not either: ' + h.why); }
  return got.wrong.length || got.unknown.length ? 1 : 0;
}

function main(argv) {
  if (argv[2] === '--added') { return added(argv[3], argv[4]); }
  if (argv[2] === '--judge') { return judged(argv[3], argv.slice(4)); }
  const file = argv[2];
  if (!file) { console.error('give the map: node scripts/dev/Harness-Home.js <map.json>'); return 2; }
  let got;
  try {
    got = check(JSON.parse(fs.readFileSync(file, 'utf8')), REPO, SINCE);
  } catch (e) {
    console.log('::error::the harnesses in tests/ were not held to their homes: ' + e.message);
    return 2;
  }
  if (got.older.length) {
    console.log(got.older.length + ' harness(es) in tests/ from before ' + SINCE.slice(0, 8) + ' read only one product; they stay where they are (#6107):');
    for (const h of got.older) { console.log('  tests/' + h.name + '  reads only ' + h.product + '/'); }
  }
  for (const h of got.fresh) {
    console.log('::error file=tests/' + h.name + '::tests/' + h.name + ' reads only ' + h.product + '/, by the gate map, so it belongs in ' + h.product + '/tests/ (#6107). Move it there.');
  }
  if (got.fresh.length) { return 1; }
  console.log('No harness added to tests/ since ' + SINCE.slice(0, 8) + ' reads only one product.');
  return 0;
}

if (require.main === module) { process.exitCode = main(process.argv); }
