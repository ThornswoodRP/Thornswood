// #5022: the guide listed the build check's steps by hand, and the list
// drifted from the workflow: a check that had moved out stayed on it, steps
// that came in never reached it, and the Build check result line left out
// jobs it waits on. This holds the guide to the workflow both ways.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what); } }
function read(f) { try { return fs.readFileSync(path.join(REPO, f), 'utf8').split('\r\n').join('\n'); } catch (e) { return ''; } }

// The pull request's build check, which build.yml generates (test-1306).
const build = read('.github/workflows/build-pr.yml');
const guide = read('docs/guide/how-work-moves.md');
const devGuide = read('Developer-Guide.md');

// One job's block: from its key at two spaces to the next job key.
function job(wf, key) {
  const lines = wf.split('\n');
  const at = lines.indexOf('  ' + key + ':');
  if (at < 0) return '';
  let end = at + 1;
  while (end < lines.length && !/^  [A-Za-z0-9_-]+:\s*$/.test(lines[end]) && !/^[A-Za-z]/.test(lines[end])) end++;
  return lines.slice(at + 1, end).join('\n') + '\n';
}
function jobName(wf, key) {
  const m = /^    name: (.+)$/m.exec(job(wf, key));
  return m ? m[1].replace(/ \(\$\{\{.*$/, '').trim() : '';
}
// The steps that check something, not the ones that set the runner up, nor
// the merge queue's first step in every job, which only stops the build of a
// group the queue let go (#8906).
const SETUP = /^(Check out |Fetch |Lay |Set up |The merge queue still holds this group$)/;
const steps = (job(build, 'checks').match(/^      - name: .+$/gm) || [])
  .map((l) => l.replace(/^      - name: /, '').trim())
  .filter((n) => !SETUP.test(n));
yes('build-pr.yml has a Tree checks job with steps to compare (' + steps.length + ')',
    jobName(build, 'checks') === 'Tree checks' && steps.length > 5);

const at = guide.indexOf('list to the workflow):');
const listed = [];
if (at >= 0) {
  const lines = guide.slice(at).split('\n').slice(1);
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  for (; i < lines.length && /^  - /.test(lines[i]); i++) listed.push(lines[i].slice(4).trim());
}
yes('how-work-moves.md lists the Tree checks steps after "list to the workflow):"', listed.length > 0);
const missing = steps.filter((n) => listed.indexOf(n) < 0);
const extra = listed.filter((n) => steps.indexOf(n) < 0);
yes('every Tree checks step is on the guide\'s list' + (missing.length ? ': missing ' + missing.join('; ') : ''), missing.length === 0);
yes('the guide lists no step the workflow does not run' + (extra.length ? ': ' + extra.join('; ') : ''), extra.length === 0);
yes('and in the workflow\'s order', JSON.stringify(listed) === JSON.stringify(steps));

// The jobs Build check result waits on, by the names people see.
const needs = (/^    needs: \[([^\]]+)\]$/m.exec(job(build, 'result')) || [])[1];
const waited = (needs || '').split(',').map((k) => k.trim())
  .filter((k) => k && k !== 'pick' && k !== 'tested')
  .map((k) => jobName(build, k)).filter(Boolean);
yes('Build check result waits on named jobs (' + waited.join(', ') + ')', waited.length >= 4);
const row = (/^\| Build check result \|(.*)$/m.exec(devGuide) || [])[1] || '';
const notInRow = waited.filter((n) => row.indexOf(n) < 0);
yes('Developer-Guide.md\'s Build check result row names every job it waits on' + (notInRow.length ? ': missing ' + notInRow.join(', ') : ''), !!row && notInRow.length === 0);
const are = (/\n- The checks are ([\s\S]*?)\n- /.exec(guide) || [])[1] || '';
const notInAre = waited.filter((n) => are.replace(/\s+/g, ' ').indexOf('**' + n + '**') < 0);
yes('how-work-moves.md\'s "The checks are" names every job it waits on' + (notInAre.length ? ': missing ' + notInAre.join(', ') : ''), !!are && notInAre.length === 0);

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
