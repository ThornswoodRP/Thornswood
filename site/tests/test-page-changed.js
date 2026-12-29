// test-page-changed.js
//
// The terms, privacy and rules pages say when they last changed, and a
// SHA-256 of the text /api/page serves can be read back to that day.
// The day is the last change to the wording on main, not the day the line
// was added. No server and no VPS: this reads the files.

const path = require('path');
const fs = require('fs');
const siteFiles = require('../../tests/site-files');
// The privacy page's day is put in from the history that landed when the
// site is packed (#8195), by the same code main's build runs on the landed
// commit (#6537): the cross-midnight test merge and squash are in
// tests/test-6537-landed-privacy.js. The page here says PENDING.
const { PRIVACY, PENDING, wording, sha, longDate, forMode, gitIn, treeErrors, check } =
  require('../../scripts/dev/Check-PrivacyDay.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGES = ['terms', 'privacy', 'rules'];
const EXPECT = {
  terms: '2026-12-23',
  rules: '2026-12-28'
};

// The site's own forMode, out of site/lib/config.js: what it answers is what
// /api/page serves and hashes.
const config = siteFiles.source();
const from = config.indexOf('function forMode(md, open) {');
const served = new Function(config.slice(from, config.indexOf('\n}\n', from) + 2) + '\nreturn forMode;')();

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const git = gitIn(ROOT);

const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'site', 'public', 'page-versions.json'), 'utf8'));
const server = siteFiles.source();

yes('the site looks a hash up at /api/page-version',
    server.indexOf('page-version') >= 0 && server.indexOf('function findPageVersion') >= 0);
yes('and /api/page sends the hash and the day',
    server.indexOf('sha256: sha') >= 0 && server.indexOf('changed: ver ? ver.changed : null') >= 0);

for (const name of PAGES) {
  const raw = fs.readFileSync(path.join(ROOT, 'site', 'data', 'site', name + '.md'), 'utf8');
  if (name === 'privacy') {
    yes('privacy says ' + PENDING + ' and no day of its own', !treeErrors(raw).length);
    yes('privacy wording matches the commit whose history is checked',
      wording(raw) === wording(git('show', 'HEAD:' + PRIVACY)));
    const r = check(ROOT, 'HEAD');
    yes('privacy as packed says its wording day ' + r.day + ', and every served hash is listed with it', !r.errors.length);
    for (const error of r.errors) console.log('      ' + error);
    yes('privacy keeps earlier wordings too', r.stamped.rows.some(row => row.changed < r.day));
    continue;
  }
  const day = EXPECT[name];
  const line = 'Last changed: ' + longDate(day) + '.';
  yes(name + ' shows its own day: ' + line, raw.indexOf(line) >= 0);
  yes(name + ' says that once', raw.split(line).length === 2);
  const rows = list.pages[name] || [];
  const bySha = {};
  rows.forEach(function (row) { bySha[row.sha256] = row.changed; });
  // Both line ends are made here, so a machine whose checkout has LF checks
  // the CRLF copy too: 10696's page passed on Linux and failed on Windows.
  const lf = raw.replace(/\r\n/g, '\n');
  [false, true].forEach(function (open) {
    const which = open ? 'open' : 'alpha';
    const digest = sha(served(lf, open));
    yes(name + ' as served (' + which + ') is listed as ' + day, bySha[digest] === day);
    // The row a new wording needs, so whoever changed the page can add it.
    if (bySha[digest] !== day) console.log('      add to page-versions.json under ' + name + ': { "sha256": "' + digest + '", "changed": "' + day + '" }');
    yes('  and a copy with Windows line ends has the same hash', sha(served(lf.replace(/\n/g, '\r\n'), open)) === digest);
    yes('  and so has what Check-PrivacyDay.js takes it from', sha(forMode(lf.replace(/\n/g, '\r\n'), open)) === digest);
  });
  const days = {};
  rows.forEach(function (row) { days[row.changed] = true; });
  yes(name + ' keeps earlier wordings too', Object.keys(days).length >= 2);
  yes(name + ' does not stamp today on the current text', bySha[sha(forMode(raw, false))] !== '2026-10-02');
}

const sample = (list.pages.terms || [])[0];
yes('a listed hash is 64 hex characters', sample && /^[0-9a-f]{64}$/.test(sample.sha256));
yes('an unknown hash is absent', JSON.stringify(list).indexOf('0000000000000000000000000000000000000000000000000000000000000000') < 0);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
