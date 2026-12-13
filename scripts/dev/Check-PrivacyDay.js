#!/usr/bin/env node
// scripts/dev/Check-PrivacyDay.js
//
// The privacy page's "Last changed" line and its rows in
// site/public/page-versions.json must give the UTC day its current wording
// reached main (#5021). That day is the committer date of the newest
// first-parent commit on main that changed the wording (a commit that only
// fixes the date line does not count), so it belongs to the commit that
// landed, not to its tree.
//
// WHY ITS OWN JOB ON MAIN (#6537). A pull request's checks, and the merge
// queue's, run on GitHub's test merge of it. A squash merge gives main the
// same tree in a new commit with a new date, and build.yml's "tested" job
// lets main skip every check when a pull request already passed that tree
// (#3182). So a wording change checked before midnight UTC and landed after
// it passed with yesterday's date, and main's build never looked again.
// build.yml runs this on the commit that landed, whatever "tested" says;
// tests/test-6537-landed-privacy.js holds both halves.
//
//     node scripts/dev/Check-PrivacyDay.js [--repo DIR] [--revision REV]
//
// Reads the page and the rows as REV has them (default HEAD) from the
// repository at DIR (default this one), and needs REV's whole first-parent
// history of the page: a shallow clone stops with that said. Exit 0 when
// the line and every served hash agree with the day, 1 when not.
// site/tests/test-page-changed.js uses the same functions on the checkout.
'use strict';
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');
const PRIVACY = 'site/data/site/privacy.md';
const VERSIONS = 'site/public/page-versions.json';
const MONTHS = [null, 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const DATE_LINE = /^Last changed: [^\n]*\n?/gm;

const lfText = text => String(text).replace(/\r\n/g, '\n');
const wording = text => lfText(text).replace(DATE_LINE, '');
const sha = s => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');

function longDate(iso) {
  const parts = iso.split('-');
  return Number(parts[2]) + ' ' + MONTHS[Number(parts[1])] + ' ' + parts[0];
}

// The text the site serves in one mode: the other mode's blocks dropped and
// the markers taken out.
function forMode(md, open) {
  const drop = open === true ? 'alpha' : 'open';
  return String(md)
    .replace(new RegExp('^<!-- ' + drop + ' -->[ \\t]*\\r?\\n[\\s\\S]*?^<!-- /' + drop +
                        ' -->[ \\t]*(?:\\r?\\n|$)', 'gm'), '')
    .replace(/^<!-- \/?(?:alpha|open) -->[ \t]*(?:\r?\n|$)/gm, '');
}

function gitIn(dir) {
  return (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

// The UTC day of the newest first-parent commit at revision that changed
// the page's wording. On main that is the history that landed, not the pull
// request's or the queue's.
function lastWordingDay(readGit, revision = 'HEAD') {
  const commits = readGit('log', '--first-parent', '--format=%H %ct', revision, '--', PRIVACY).trim().split('\n');
  for (let i = 0; i + 1 < commits.length; i++) {
    const [head, seconds] = commits[i].split(' ');
    const [before] = commits[i + 1].split(' ');
    if (wording(readGit('show', head + ':' + PRIVACY)) !== wording(readGit('show', before + ':' + PRIVACY))) {
      return new Date(Number(seconds) * 1000).toISOString().slice(0, 10);
    }
  }
  throw new Error('Cannot establish the privacy wording date from this checkout history');
}

// What is wrong with the page and its rows for that day: the line, a
// repeated hash, and each served hash (both modes, both line endings) that
// is not listed with that day.
function privacyErrors(raw, rows, day) {
  const errors = [];
  const line = 'Last changed: ' + longDate(day) + '.';
  const lf = lfText(raw);
  if ((lf.match(DATE_LINE) || []).map(x => x.trimEnd()).join('\n') !== line) {
    errors.push('the page must say ' + line + ' exactly once');
  }
  const known = new Map(rows.map(row => [row.sha256.toLowerCase(), row.changed]));
  if (known.size !== rows.length) errors.push('duplicate privacy hashes');
  const hashes = new Set();
  for (const text of [lf, lf.replace(/\n/g, '\r\n')]) {
    for (const open of [false, true]) hashes.add(sha(forMode(text, open)));
  }
  for (const digest of hashes) {
    if (known.get(digest) !== day) errors.push(JSON.stringify({ sha256: digest, changed: day }));
  }
  return errors;
}

// The page and its rows as revision has them, against that revision's
// wording day.
function check(dir = REPO, revision = 'HEAD') {
  const readGit = gitIn(dir);
  const day = lastWordingDay(readGit, revision);
  const raw = readGit('show', revision + ':' + PRIVACY);
  const rows = (JSON.parse(readGit('show', revision + ':' + VERSIONS)).pages || {}).privacy || [];
  return { day, errors: privacyErrors(raw, rows, day) };
}

function cli(argv) {
  let dir = REPO, revision = 'HEAD';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') dir = argv[++i];
    else if (argv[i] === '--revision') revision = argv[++i];
    else { console.error('usage: node scripts/dev/Check-PrivacyDay.js [--repo DIR] [--revision REV]'); return 2; }
  }
  if (gitIn(dir)('rev-parse', '--is-shallow-repository').trim() === 'true') {
    console.error('STOP: this is a shallow clone, so the day the privacy wording reached main cannot be read: check out the whole history (fetch-depth: 0).');
    return 1;
  }
  let r;
  try { r = check(dir, revision); } catch (e) { console.error('STOP: ' + e.message); return 1; }
  const commit = gitIn(dir)('rev-parse', revision).trim();
  if (!r.errors.length) {
    console.log('The privacy page at ' + commit.slice(0, 12) + ' says ' + longDate(r.day) + ', the day its wording reached main, and every served hash is listed with that day.');
    return 0;
  }
  console.log('The privacy wording at ' + commit.slice(0, 12) + ' reached main on ' + r.day + ', and the page or its rows say otherwise:');
  for (const e of r.errors) console.log('  ' + e);
  console.log('Fix the "Last changed" line and the rows in ' + VERSIONS + ' to that day.');
  return 1;
}

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
module.exports = { PRIVACY, VERSIONS, DATE_LINE, lfText, wording, sha, longDate, forMode, gitIn, lastWordingDay, privacyErrors, check, cli };
