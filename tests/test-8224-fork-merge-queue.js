// test-8224-fork-merge-queue.js
//
// The engine fork's branch lands through a merge queue.
//
// WHY THIS EXISTS. #8224. Fork pull requests 263 and 264 sat green with
// auto-merge on from 4:49 PM and 4:59 PM Mountain on 6 Dec 2026 until they
// were merged through the API at 7:21 PM, and the fork's rule log has no
// merge attempt for either: GitHub never acted on them, and nothing in the
// fork merges a green pull request by itself. Patrick chose a merge queue on
// thornswood/engine-changes, as main has here, over a timed sweep (13 Dec
// 2026). The github-admin verb applies records/github-repo-settings.json, so
// this checks the record:
//   - the fork's engine-changes ruleset keeps its name (admin.js matches a
//     ruleset by name, and stops the run on one GitHub has that the record
//     does not name), and has a merge_queue rule;
//   - the queue merges with a merge commit, the fork's one merge method
//     (engine/README.md "One engine"), each entry passing on its own and
//     merging as soon as one passes, with every setting GitHub needs;
//   - the queue waits longer for a check than build-pr may run (its
//     timeout-minutes, 135, which the fork's test-merge-queue-runs.js holds
//     it to), so a build within its own limit is never dropped by the queue;
//   - the required checks are still the three the fork's workflows run on a
//     merge_group event (fork #344);
//   - engine/README.md says a fork pull request lands through the queue.
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
function yes(what, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (ok) passed++; else failed++; }

// build-pr's timeout-minutes in the fork's thornswood-pr-windows.yml.
const BUILD_PR_MINUTES = 135;
const NAME = 'thornswood/engine-changes: pull request, green build, no force push or deletion';

const rec = JSON.parse(fs.readFileSync(path.join(root, 'records', 'github-repo-settings.json'), 'utf8'));
const fork = (rec.repositories || []).find(r => r.repository === 'ThornswoodRP/skymp');
yes('the record has an entry for ThornswoodRP/skymp', !!fork);
yes('  the fork merges with merge commits only', !!fork && fork.allow_merge_commit === true && fork.allow_squash_merge === false && fork.allow_rebase_merge === false);
yes('  and has auto-merge on, which puts a pull request in the queue', !!fork && fork.allow_auto_merge === true);

const set = ((fork && fork.rulesets) || []).find(s => JSON.stringify(((s.conditions || {}).ref_name || {}).include || []).includes('refs/heads/thornswood/engine-changes'));
yes('the fork has a ruleset on thornswood/engine-changes', !!set);
yes('  under the name GitHub has it by', !!set && set.name === NAME);
yes('  with nobody past it', !!set && Array.isArray(set.bypass_actors) && set.bypass_actors.length === 0);

const rules = (set && set.rules) || [];
const mq = rules.find(r => r && r.type === 'merge_queue');
const p = (mq && mq.parameters) || {};
yes('that ruleset has a merge queue (#8224)', !!mq);
yes('  merging with a merge commit', p.merge_method === 'MERGE');
yes('  each entry passing on its own, merging as soon as one passes',
  p.grouping_strategy === 'ALLGREEN' && p.min_entries_to_merge === 1 && p.min_entries_to_merge_wait_minutes === 0);
yes('  with every setting GitHub needs given',
  ['max_entries_to_build', 'max_entries_to_merge', 'check_response_timeout_minutes'].every(k => Number.isInteger(p[k]) && p[k] > 0));
yes('  waiting longer for a check than build-pr may run (' + BUILD_PR_MINUTES + ' minutes), and no longer than GitHub allows (360)',
  Number.isInteger(p.check_response_timeout_minutes) && p.check_response_timeout_minutes > BUILD_PR_MINUTES && p.check_response_timeout_minutes <= 360);

const checks = [];
for (const r of rules) if (r && r.type === 'required_status_checks') checks.push(...((r.parameters || {}).required_status_checks || []));
const names = checks.map(c => c.context).sort();
yes('the required checks are the three the fork runs in the queue (' + names.join(', ') + ')',
  JSON.stringify(names) === JSON.stringify(['Release note', 'build-pr', 'save-directory-linux']) && checks.every(c => c.integration_id === 15368));
yes('the ruleset says why it has a queue (#8224)', JSON.stringify(set || {}).includes('#8224'));

const readme = fs.readFileSync(path.join(root, 'engine', 'README.md'), 'utf8').replace(/\r\n/g, '\n').replace(/\s+/g, ' ');
yes('engine/README.md says a fork pull request lands through the merge queue', readme.includes("It lands through the branch's merge queue (#8224)"));

console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
