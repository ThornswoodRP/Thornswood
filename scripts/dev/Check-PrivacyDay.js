#!/usr/bin/env node
// scripts/dev/Check-PrivacyDay.js
//
// The privacy page's "Last changed" line and its rows in
// site/public/page-versions.json must give the UTC day its current wording
// reached main (#5021). That day is the committer date of the newest
// first-parent commit on main that changed the wording (a commit that only
// changes the date line does not count), so it belongs to the commit that
// landed, not to its tree.
//
// SO THE TREE HOLDS NO DAY (#8195). Nobody can write that day in a pull
// request: its checks run on GitHub's test merge, and the squash that lands
// is a new commit, often on a later UTC day (#6537). The page in the tree
// says PENDING ("Last changed: on the day this wording reaches main."), and
// the day is put in when the site is packed from main's history:
// App-Part.ps1 (each merge's Release, which the deploy agent puts on the
// box) and Deploy-Docs.ps1 (a box the agent does not hold the site on yet)
// both send stamp()'s page and rows instead of the tree's. The rows in the
// tree are the wordings that went out with a day written by hand, before
// #8195; every wording since gets its rows from its own landed commit, the
// same way each time, so an installer's accepted hash still reads back to
// its day. A wording change needs no new commit for its day.
//
//     node scripts/dev/Check-PrivacyDay.js [--repo DIR] [--revision REV] [--out DIR]
//
// Reads the page and the rows as REV has them (default HEAD) from the
// repository at DIR (default this one), and needs REV's whole first-parent
// history of the page: a shallow clone stops with that said. Exit 0 when
// the tree's page says PENDING and the stamped page and rows agree with the
// day, 1 when not. With --out it also writes the stamped privacy.md and
// page-versions.json into that folder. build.yml runs it on the commit that
// landed (#6537); site/tests/test-page-changed.js uses the same functions
// on the checkout; tests/test-6537-landed-privacy.js holds both halves.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');
const PRIVACY = 'site/data/site/privacy.md';
const VERSIONS = 'site/public/page-versions.json';
const MONTHS = [null, 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const DATE_LINE = /^Last changed: [^\n]*\n?/gm;
// What the page in the tree says in place of a day (#8195).
const PENDING = 'Last changed: on the day this wording reaches main.';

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

// Each text the site can serve from one copy of the page: both modes, LF
// and CRLF.
function servedHashes(raw) {
  const lf = lfText(raw);
  const hashes = new Set();
  for (const text of [lf, lf.replace(/\n/g, '\r\n')]) {
    for (const open of [false, true]) hashes.add(sha(forMode(text, open)));
  }
  return hashes;
}

// What is wrong with the page and its rows for that day: the line, a
// repeated hash, and each served hash (both modes, both line endings) that
// is not listed with that day.
function privacyErrors(raw, rows, day) {
  const errors = [];
  const line = 'Last changed: ' + longDate(day) + '.';
  if ((lfText(raw).match(DATE_LINE) || []).map(x => x.trimEnd()).join('\n') !== line) {
    errors.push('the page must say ' + line + ' exactly once');
  }
  const known = new Map(rows.map(row => [row.sha256.toLowerCase(), row.changed]));
  if (known.size !== rows.length) errors.push('duplicate privacy hashes');
  for (const digest of servedHashes(raw)) {
    if (known.get(digest) !== day) errors.push(JSON.stringify({ sha256: digest, changed: day }));
  }
  return errors;
}

// What is wrong with the page as the tree holds it: one date line, and it
// is PENDING, never a day somebody wrote (#8195).
function treeErrors(raw) {
  const lines = (lfText(raw).match(DATE_LINE) || []).map(x => x.trimEnd());
  if (lines.length === 1 && lines[0] === PENDING) return [];
  return ['the page in the tree must say ' + PENDING + ' exactly once, and no day: the day is put in when the site is packed from the history that landed (' +
    (lines.length ? 'it says ' + lines.join(' / ') : 'it has no Last changed line') + ')'];
}

// The page with its day in place of PENDING.
function stampText(raw, day) {
  return String(raw).replace(/^Last changed: on the day this wording reaches main\.[ \t]*(\r?\n|$)/m,
    (m, end) => 'Last changed: ' + longDate(day) + '.' + end);
}

// The page and the rows as revision has them, with the day put in. The
// rows are the tree's, then those of each wording since #8195 that landed
// saying PENDING, oldest first: that commit's page stamped with that
// commit's own day. A served hash the tree lists under another day stops it.
function stamp(readGit, revision = 'HEAD') {
  const day = lastWordingDay(readGit, revision);
  const raw = readGit('show', revision + ':' + PRIVACY);
  const doc = JSON.parse(readGit('show', revision + ':' + VERSIONS));
  const pages = doc.pages || (doc.pages = {});
  const rows = (pages.privacy || []).map(row => ({ sha256: String(row.sha256).toLowerCase(), changed: row.changed }));
  const known = new Map(rows.map(row => [row.sha256, row.changed]));
  const commits = readGit('log', '--first-parent', '--format=%H %ct', revision, '--', PRIVACY).trim().split('\n');
  const landed = [];
  for (let i = 0; i + 1 < commits.length; i++) {
    const [head, seconds] = commits[i].split(' ');
    const [before] = commits[i + 1].split(' ');
    const page = readGit('show', head + ':' + PRIVACY);
    if (treeErrors(page).length) continue;
    if (wording(page) === wording(readGit('show', before + ':' + PRIVACY))) continue;
    landed.unshift({ page, day: new Date(Number(seconds) * 1000).toISOString().slice(0, 10) });
  }
  for (const { page, day: when } of landed) {
    for (const digest of servedHashes(stampText(page, when))) {
      if (!known.has(digest)) { known.set(digest, when); rows.push({ sha256: digest, changed: when }); }
      else if (known.get(digest) !== when) throw new Error('the served hash ' + digest + ' is listed under ' + known.get(digest) + ' and landed again on ' + when);
    }
  }
  pages.privacy = rows;
  return { day, raw, privacy: stampText(raw, day), rows, versions: JSON.stringify(doc, null, 2) + '\n' };
}

// The page as revision has it, and the page and rows stamped from that
// revision's history.
function check(dir = REPO, revision = 'HEAD') {
  const s = stamp(gitIn(dir), revision);
  return { day: s.day, stamped: s, errors: treeErrors(s.raw).concat(privacyErrors(s.privacy, s.rows, s.day)) };
}

function cli(argv) {
  let dir = REPO, revision = 'HEAD', out = '';
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--repo') dir = argv[++i];
    else if (argv[i] === '--revision') revision = argv[++i];
    else if (argv[i] === '--out') out = argv[++i];
    else { console.error('usage: node scripts/dev/Check-PrivacyDay.js [--repo DIR] [--revision REV] [--out DIR]'); return 2; }
  }
  if (gitIn(dir)('rev-parse', '--is-shallow-repository').trim() === 'true') {
    console.error('STOP: this is a shallow clone, so the day the privacy wording reached main cannot be read: check out the whole history (fetch-depth: 0).');
    return 1;
  }
  let r;
  try { r = check(dir, revision); } catch (e) { console.error('STOP: ' + e.message); return 1; }
  const commit = gitIn(dir)('rev-parse', revision).trim();
  if (r.errors.length) {
    console.log('The privacy wording at ' + commit.slice(0, 12) + ' reached main on ' + r.day + ', and the page or its stamped rows say otherwise:');
    for (const e of r.errors) console.log('  ' + e);
    return 1;
  }
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'privacy.md'), r.stamped.privacy);
    fs.writeFileSync(path.join(out, 'page-versions.json'), r.stamped.versions);
  }
  console.log('The privacy page at ' + commit.slice(0, 12) + ' goes out saying ' + longDate(r.day) + ', the day its wording reached main, and every served hash is listed with that day' +
    (out ? ' (written to ' + out + ').' : '.'));
  return 0;
}

if (require.main === module) process.exitCode = cli(process.argv.slice(2));
module.exports = { PRIVACY, VERSIONS, DATE_LINE, PENDING, lfText, wording, sha, longDate, forMode, gitIn, lastWordingDay, servedHashes, privacyErrors, treeErrors, stampText, stamp, check, cli };
