// test-7857-fork-release-note.js
//
// The engine fork's ruleset requires its Release note check.
//
// WHY THIS EXISTS. #7857. The fork has auto-merge on, and its ruleset on
// thornswood/engine-changes required only build-pr and save-directory-linux.
// The job "Release note" in thornswood-pr-body.yml was not required, so a fork
// pull request could merge with that check red or not run, and its broken
// script went unseen from 1 to 12 Nov (#5706). The github-admin verb applies
// records/github-repo-settings.json, so this checks the record: the fork's
// engine-changes ruleset requires "Release note" from GitHub Actions beside
// the build checks, and engine/README.md says the check is required.
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function yes(what, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (ok) passed++; else failed++; }

const rec = JSON.parse(fs.readFileSync(path.join(root, 'records', 'github-repo-settings.json'), 'utf8'));
const fork = (rec.repositories || []).find(r => r.repository === 'ThornswoodRP/skymp');
yes('the record has an entry for ThornswoodRP/skymp', !!fork);

const sets = (fork && fork.rulesets) || [];
const set = sets.find(s => JSON.stringify(((s.conditions || {}).ref_name || {}).include || []).includes('refs/heads/thornswood/engine-changes'));
yes('the fork has a ruleset on thornswood/engine-changes', !!set);

const checks = [];
for (const r of (set && set.rules) || []) {
  if (r.type === 'required_status_checks') checks.push(...((r.parameters || {}).required_status_checks || []));
}
const note = checks.find(c => c.context === 'Release note');
yes('that ruleset requires the check "Release note"', !!note);
yes('  from GitHub Actions (integration 15368)', !!note && note.integration_id === 15368);
for (const c of ['build-pr', 'save-directory-linux']) yes('  and still requires ' + c, checks.some(x => x.context === c));

const why = JSON.stringify(set || {});
yes('the ruleset says why the Release note check is required (#7857)', why.includes('#7857'));

const readme = fs.readFileSync(path.join(root, 'engine', 'README.md'), 'utf8').replace(/\r\n/g, '\n').replace(/\s+/g, ' ');
yes('engine/README.md says the fork\'s ruleset requires that check', readme.includes("The fork's ruleset requires that check (#7857)"));

console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
