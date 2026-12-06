// test-page-changed.js
//
// The terms, privacy and rules pages say when they last changed, and a
// SHA-256 of the text /api/page serves can be read back to that day.
// The day is the last change to the wording on main, not the day the line
// was added. No server and no VPS: this reads the files.

const path = require('path');
const fs = require('fs');
const siteFiles = require('../../tests/site-files');
// The privacy page's day is read from the history that landed, by the same
// code main's build runs on the landed commit (#6537): the cross-midnight
// test merge and squash are in tests/test-6537-landed-privacy.js.
const { PRIVACY, wording, sha, longDate, forMode, gitIn, lastWordingDay, privacyErrors } =
  require('../../scripts/dev/Check-PrivacyDay.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGES = ['terms', 'privacy', 'rules'];
const EXPECT = {
  terms: '2026-10-26',
  rules: '2026-12-04'
};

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
    const day = lastWordingDay(git);
    yes('privacy wording matches the commit whose history is checked',
      wording(raw) === wording(git('show', 'HEAD:' + PRIVACY)));
    const errors = privacyErrors(raw, list.pages.privacy, day);
    yes('privacy date and all served hashes agree with the wording day ' + day, !errors.length);
    for (const error of errors) console.log('      ' + error);
    yes('privacy keeps earlier wordings too', list.pages.privacy.some(row => row.changed < day));
    continue;
  }
  const day = EXPECT[name];
  const line = 'Last changed: ' + longDate(day) + '.';
  yes(name + ' shows its own day: ' + line, raw.indexOf(line) >= 0);
  yes(name + ' says that once', raw.split(line).length === 2);
  const rows = list.pages[name] || [];
  const bySha = {};
  rows.forEach(function (row) { bySha[row.sha256] = row.changed; });
  [false, true].forEach(function (open) {
    const lf = raw.replace(/\r\n/g, '\n');
    [raw, lf].forEach(function (text) {
      const digest = sha(forMode(text, open));
      const which = open ? 'open' : 'alpha';
      yes(name + ' as served (' + which + ') is listed as ' + day, bySha[digest] === day);
      // The row a new wording needs, so whoever changed the page can add it.
      if (bySha[digest] !== day) console.log('      add to page-versions.json under ' + name + ': { "sha256": "' + digest + '", "changed": "' + day + '" }');
    });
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
