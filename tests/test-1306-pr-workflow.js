// #1306: pull requests build on GitHub's hosted runner, in their own workflow
// file. Since #4983 (the repository is public and GitHub's runners are free)
// every build runs there alone: no fallback on the box, no runner choice.
// build-pr.yml is generated from build.yml and must match it.
'use strict';
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..');
const WF = path.join(REPO, '.github', 'workflows');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what); } }
function read(f) { try { return fs.readFileSync(f, 'utf8').split('\r\n').join('\n'); } catch (e) { return ''; } }
function code(t) { return t.replace(/^\s*#.*$/gm, ''); }
function triggers(t) {
  const m = /\non:\n((?:  .*\n)+)/.exec(t);
  return m ? m[1].split('\n').filter(l => /^  [a-z_]+:/.test(l)).map(l => l.trim().replace(':', '')) : [];
}
const build = read(path.join(WF, 'build.yml'));
const pr = read(path.join(WF, 'build-pr.yml'));

yes('build.yml no longer runs on a pull request', build && triggers(build).indexOf('pull_request') < 0);
yes('build.yml still runs a push to main and a manual run', /push:\n    branches: \[main\]/.test(build) && triggers(build).indexOf('workflow_dispatch') >= 0);
// #5292: on Windows unless the pick says the change reaches nothing it
// checks; on main the pick always says it does (Launcher-Reach.ps1).
yes('main builds on GitHub\'s hosted runner, unless its pull request already passed the tree (#3182)', /\n  launcher:\n    name: Launcher builds\n    needs: \[tested, pick\]\n    if: \$\{\{ !cancelled\(\) && needs\.tested\.outputs\.run == '' \}\}\n    runs-on: \$\{\{ needs\.pick\.outputs\.launcher == 'false' && 'ubuntu-24\.04-arm' \|\| 'windows-latest' \}\}\n/.test(build));
yes('  with no fallback job and nothing on a self-hosted runner (#4983)', !/\n  launcher-vps:\n|\n  tested-vps:\n/.test(build) && code(build).indexOf('self-hosted') < 0);
yes('  and no runner to pick on a manual run', !/\n    inputs:\n/.test(build) && !/inputs\.runner|vars\.BUILD_RUNNER/.test(code(build)));
yes('build-pr.yml exists', !!pr);
// #5148: and a manual run, which engine-pin.yml starts on the pin branch it
// pushes, since a push with the run's own token starts no pull_request run.
// #5182: and in the merge queue, which lands a pull request only once the
// checks main's ruleset requires passed on the queue's merge of it.
yes('build-pr.yml runs on a pull request, in the merge queue and on a manual run, nothing else', JSON.stringify(triggers(pr)) === '["pull_request","merge_group","workflow_dispatch"]' &&
    /\n  merge_group:\n    types: \[checks_requested\]\n/.test(pr));
yes('on GitHub\'s hosted windows-latest', /\n    runs-on: windows-latest\n/.test(pr));
yes('no pull request job is on a self-hosted runner (#4983)', !!pr && code(pr).indexOf('self-hosted') < 0 && !/\n  launcher-vps:\n/.test(pr));
yes('it takes no secrets', !!pr && !/\$\{\{\s*secrets\./.test(pr));
yes('its check keeps the name Launcher builds', /\n    name: Launcher builds\n/.test(pr));
// #5292: its job always runs and reports a result: on Windows, building,
// unless the pick said the change reaches nothing it checks, and then on
// Linux, saying so. A failed pick still builds, but not in the queue, where
// it has refused the merge.
yes('a pull request build has no "tested" job, and its launcher job always runs but for a queue merge the pick refused, on Windows unless the pick says the change cannot reach it (#3182, #5292)',
    !/\n  tested:\n|needs\.tested|needs: \[?tested/.test(code(pr)) && /\n  launcher:\n    name: Launcher builds\n    needs: pick\n    if: \$\{\{ !cancelled\(\) && \(github\.event_name != 'merge_group' \|\| needs\.pick\.result == 'success'\) \}\}\n    runs-on: \$\{\{ needs\.pick\.outputs\.launcher == 'false' && 'ubuntu-24\.04-arm' \|\| 'windows-latest' \}\}\n/.test(pr));
yes('  and the tree checks always run, on Linux, once the pick laid their content build (#5292, #7115)', /\n  checks:\n    name: Tree checks\n    needs: pick\n    runs-on: ubuntu-latest\n/.test(pr));
const prTree = (/\n  checks:\n[\s\S]*?(?=\n  \w[\w-]*:\n|$)/.exec(pr) || [''])[0];
yes('PR role derivation checks can read the retained commit without persisting credentials',
    /persist-credentials: false\n\s+fetch-depth: 0\n\s+filter: blob:none/.test(prTree) &&
    /python scripts\/dev\/Check-MerchantRoleCandidate\.py --allow-candidate/.test(prTree) &&
    !/secrets\.|GH_TOKEN:|GITHUB_TOKEN:/.test(code(prTree)));
yes('the Main build still checks exact generated merchant role data',
    /python tests\/test-merchant-role-data\.py/.test(build) &&
    /python scripts\/dev\/Build-MerchantRoleTables\.py --check/.test(build) &&
    !/Check-MerchantRoleCandidate\.py/.test(build));
// No workflow runs a pull request on the VPS, and none runs on
// pull_request_target, but the two bells (#8339, #10168): GitHub starts no
// pull_request run for a pull request with a merge conflict, so pr-events.yml
// rings the board and pr-dropped.yml rings drop-branch.yml on
// pull_request_target, and each is held here to having nothing to give a pull
// request: no permission, no checkout, no action, no secret, no token, and
// nothing of the event pasted into a script.
// It names no environment either (#9482), so the watch environment's secrets,
// which only main may use, are out of its reach although its run is on main.
// The names and the limits are in records/runner-isolation.json, which
// Check-RunnerIsolation.ps1 holds the same files to (#5111).
const target = JSON.parse(read(path.join(REPO, 'records', 'runner-isolation.json'))).pullRequestTarget;
const found = (text, pattern) => new RegExp(pattern, 'im').test(text);
const BELLS = ['pr-events.yml', 'pr-dropped.yml'];
yes('the record allows pull_request_target to those two and no other', JSON.stringify(target.names) === JSON.stringify(BELLS));
yes('  and gives all eight limits, each with a pattern', target.limits.length === 8 && target.limits.every(l => l.what && (l.must || l.never)));
for (const f of BELLS) {
  const bell = read(path.join(WF, f));
  yes(f + ' is on pull_request_target alone (#8339)', JSON.stringify(triggers(bell)) === '["pull_request_target"]');
  for (const l of target.limits) {
    yes('  ' + f + ' ' + l.what, (!l.must || found(bell, l.must)) && (!l.never || !found(bell, l.never)));
  }
}
const others = fs.readdirSync(WF).filter(f => /\.ya?ml$/.test(f)).filter(f => {
  const t = read(path.join(WF, f));
  const tr = triggers(t);
  if (tr.indexOf('pull_request_target') >= 0 || found(t, target.event)) { return !BELLS.includes(f); }
  if (tr.indexOf('pull_request') < 0 || !/thornswood-vps/.test(code(t))) { return false; }
  return true;
});
yes('no workflow runs a pull request on the VPS, and no other on pull_request_target (' + (others.join(', ') || 'none') + ')', others.length === 0);
// A workflow's header that says none runs on pull_request_target is wrong
// since #8339, and a security review leans on such a sentence (#9482).
const saysNone = fs.readdirSync(WF).filter(f => /\.ya?ml$/.test(f)).filter(f =>
  /no[\s#]+workflow(?:[\s#]+here)?[\s#]+runs[\s#]+on[\s#]+pull_request_target\s*[.,;)]/i.test(read(path.join(WF, f))));
yes('no workflow header says none runs on pull_request_target (' + (saysNone.join(', ') || 'none') + ')', saysNone.length === 0);
// #3683, Patrick's A on q-3683-required-check: the one name main's ruleset
// requires passes only when the build succeeded on GitHub's runner. The
// repository is public since 30 Oct, so it no longer waits for that.
const result = /\n  result:\n([\s\S]*)$/.exec(code(pr));
const rj = result ? result[1] : '';
yes('a "Build check result" job needs the pick, the tree checks, the build, the gate\'s shares on both platforms, the Windows run of new SKIPs and the new harnesses\' folder check (#3683, #5292, #5293, #9702, #10783)', /^    name: Build check result\n    needs: \[pick, checks, launcher, gate, gate-linux, again, homes, bot\]\n/.test(rj));
yes('  runs unless cancelled', /\n    if: \$\{\{ !cancelled\(\) \}\}\n/.test(rj));
yes('  on GitHub\'s ubuntu-latest, never the box', /\n    runs-on: ubuntu-latest\n/.test(rj) && !/self-hosted|thornswood/.test(rj));
// On the queue's run it also reads whether the pull request was held after
// it entered the queue (#7111), and whether a Claude branch that changes the
// box has its Main card (#6392): one checkout, at the queue's base, of that
// script, Auto-Merge.js and the files that say what is the box's.
const rjSteps = rj.split(/\n(?=      - name: )/).map((st) => st + '\n');
const verdict = rjSteps.findIndex((st) => /^      - name: The tree checks, bot harnesses, launcher build and gate passed\n/.test(st));
const hold = rjSteps.slice(0, verdict).filter((st) => /^      - name: /.test(st) && /checkout|Queue-Hold/.test(st));
// What it does after the verdict: the queue's map (#5961) and the merged
// report (#5295), which were jobs of their own, each asking for a runner.
const after = rjSteps.slice(verdict + 1);
yes('  after its verdict it keeps the queue\'s map and the merged report, every step continuing on error, and no job "map" or "report" waits for a runner of its own (' + after.length + ' steps)',
  verdict > 0 && after.length === 10 && after.every((st) => /^      - name: .*\n        if: \$\{\{ .+ \}\}\n        continue-on-error: true\n/.test(st)) &&
  /name: gate-map\n/.test(after.join('')) && /name: gate-report\n/.test(after.join('')) && !/github\.token|GH_TOKEN/.test(after.join('')) &&
  !/\n  (?:map|report):\n/.test(code(pr)));
yes('  on the queue\'s run only, it checks out Queue-Hold.js, Auto-Merge.js, the verb lists and the remote-command record at the queue\'s base, keeps no credential, and runs it with the run\'s own token (#7111, #6392)',
  hold.length === 2 && hold.every((st) => /\n        if: \$\{\{ github\.event_name == 'merge_group' \}\}\n/.test(st)) &&
  /\n        uses: actions\/checkout@[0-9a-f]{40} # v[\d.]+\n        with:\n          ref: \$\{\{ github\.event\.merge_group\.base_sha \}\}\n          persist-credentials: false\n          path: queue-hold\n          sparse-checkout: \|\n            scripts\/dev\/Queue-Hold\.js\n            scripts\/ops\/Auto-Merge\.js\n            scripts\/vps\/gate\/verbs\.json\n            scripts\/release\/nexus-verbs\.json\n            records\/remote-commands\.json\n          sparse-checkout-cone-mode: false\n/.test(hold[0]) &&
  /\n          GH_TOKEN: \$\{\{ github\.token \}\}\n/.test(hold[1]) && /\n        run: node queue-hold\/scripts\/dev\/Queue-Hold\.js\n/.test(hold[1]) &&
  /\n    permissions:\n      contents: read\n      pull-requests: read\n      issues: read\n/.test(rj) && !/: write/.test(rj));
// The first job asks the same before anything else, so a pull request already
// held when it enters the queue is refused before the rest of the build.
const pickSteps = ((/\n  pick:\n[\s\S]*?(?=\n  \w[\w-]*:\n)/.exec(code(pr)) || [''])[0].split('\n    steps:\n')[1] || '').split(/\n(?=      - name: )/).map((st) => st + '\n');
const pickHold = pickSteps.findIndex((st) => /Queue-Hold\.js\n$/.test(st.trimEnd() + '\n') && /run: node /.test(st));
const tree = pickSteps.findIndex((st) => /^      - name: Check out the code\n/.test(st));
yes('  and the pick asks it first, the same way, before it checks out the tree', pickHold > 0 && tree === pickHold + 1 && pickSteps[pickHold - 1] === hold[0] &&
  pickSteps[pickHold].replace(/- name: .*\n/, '') === hold[1].replace(/- name: .*\n/, ''));
const rjRest = rjSteps.slice(0, verdict + 1).filter((st) => hold.indexOf(st) < 0).join('');
yes('  and apart from that, up to its verdict no checkout, action or secret: it reads only their results', !/uses:|secrets\.|actions\/checkout/.test(rjRest) && !/secrets\./.test(rj) &&
    /BUILD: \$\{\{ needs\.launcher\.result \}\}/.test(rj) && /GATE: \$\{\{ needs\.gate\.result \}\}/.test(rj) &&
    /BOT: \$\{\{ needs\.bot\.result \}\}/.test(rj) && /CHECKS: \$\{\{ needs\.checks\.result \}\}/.test(rj) && /PICK: \$\{\{ needs\.pick\.result \}\}/.test(rj) &&
    /GATE_LINUX: \$\{\{ needs\['gate-linux'\]\.result \}\}/.test(rj) && /LINUX_SHARES: \$\{\{ needs\.pick\.outputs\.linux_shares \}\}/.test(rj));
// Which results pass is run, not read: tests\test-5292-path-rule.ps1 runs
// this step's script for every result and output it can be given.
yes('  and passes only when the tree checks passed, and the build and the gate passed or the pick skipped them (#5292)',
    /\[ "\$CHECKS" = success \] \|\| ok=0/.test(rj) && /if \[ "\$ok" = 1 \]; then exit 0; fi\n[\s\S]*exit 1/.test(rj));
// 31 Oct 2026: the gate runs in five shares beside the launcher job, each on
// a hosted runner of its own, and both builds have the same shares.
for (const [what, t] of [['main\'s build', build], ['the pull request build', pr]]) {
  // The gate job runs from its key to the next line at the jobs' indent.
  const at = t.indexOf('\n  gate:\n');
  const rest = at < 0 ? '' : t.slice(at + '\n  gate:\n'.length);
  const end = rest.search(/\n  \S/);
  const g = end < 0 ? rest : rest.slice(0, end + 1);
  // windows-2022, where the trace sees node's stats (#5961, #5183).
  yes(what + ' runs the gate in its own job on GitHub\'s hosted Windows Server 2022 runner', /\n    runs-on: windows-2022\n/.test(g) && !/self-hosted/.test(code(g)));
  // How many is the pick job's SHARES (#5183), handed on as its output.
  const p = t.indexOf('\n  pick:\n');
  const pick = p < 0 || p > at ? '' : t.slice(p, at);
  yes('  in shares, every one running to its end, as many as the pick says', /\n      fail-fast: false\n      matrix:\n        shard: \$\{\{ fromJSON\(needs\.pick\.outputs\.shares\) \}\}\n/.test(g) &&
      /\n          SHARES: '([2-9]|\d\d)'\n/.test(pick) && /\n    runs-on: ubuntu-latest\n/.test(pick));
}
yes('  main\'s own build has no such job: only a pull request is held to it', !/\n  result:\n/.test(code(build)));
let gen = null;
try { gen = require(path.join(REPO, 'scripts', 'dev', 'Build-PrWorkflow.js')); } catch (e) { gen = null; }
yes('the generator is there', !!gen);
let want = '';
try { want = gen ? gen.build(build) : ''; } catch (e) { console.log('  ' + e.message); }
yes('build-pr.yml is exactly what build.yml generates (run node scripts/dev/Build-PrWorkflow.js)', !!want && want === pr);
// #1306, 12 Oct: always() ignores a cancelled run, so a new push could not
// cancel an older run whose job waited for a runner. The older run held the
// concurrency group and the new run sat pending behind it. !cancelled() lets
// cancel-in-progress take the waiting job down with its run.
// Only a job's own condition does that, four spaces in. The one step that
// says always() reads the timings of a fetch the job's limit cut off (#10477).
const jobAlways = (t) => /^    if:.*always\(\)/m.test(code(t));
yes('no job of main\'s build uses always(), so a newer run cancels it', !!build && !jobAlways(build));
yes('no job of the pull request build does either', !!pr && !jobAlways(pr));
yes('  and a job that did would be caught', jobAlways(build.replace('\n  pick:\n', '\n  pick:\n    if: ${{ always() }}\n')));
yes('one step alone says always(): the one that times the pick\'s fetch (#10477)', [build, pr].every((t) =>
  code(t).split('always()').length === 2 && t.includes('\n      - name: Say where the fetch spent its time\n        if: ${{ always() }}\n')));
// #3874: main's build traces the gate for the pull requests after it, so a
// newer push to main waits for the build in progress rather than cancelling
// it; a pull request's newer push still cancels its older run.
yes('main waits for the build in progress, one group a ref', /\nconcurrency:\n(?:#.*\n)*  group: build-\$\{\{ github\.ref \}\}\n  cancel-in-progress: false\n/.test(build));
yes('a pull request cancels its older run', /\nconcurrency:\n(?:#.*\n)*  group: build-pr-\$\{\{ github\.ref \}\}\n  cancel-in-progress: true\n/.test(pr));
// #5958: an independent job, outside the JS/PS gate's path selection. The
// runner's real process behavior is exercised by test-5958-bot-runner.ps1.
for (const [what, workflow] of [['main', build], ['pull request', pr], ['nightly', read(path.join(WF, 'nightly.yml'))]]) {
  const match = /\n  bot:\n([\s\S]*?)(?=\n  [a-z][\w-]*:\n|$)/.exec(workflow);
  const bot = match ? match[1] : '';
  yes(what + ' runs the same complete bot suite on hosted Windows with Python 3.12',
    /name: Bot harnesses/.test(bot) && /runs-on: windows-latest/.test(bot) &&
    /python-version: '3.12'/.test(bot) && /& \.\/scripts\/dev\/Run-BotHarnesses\.ps1 -Python \$py/.test(bot));
  yes(what + ' installs the bot lock with hashes and refuses installation failures',
    /--require-hashes --only-binary :all: -r bot\\requirements\.txt/.test(bot) &&
    /if \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}/.test(bot));
  if (what === 'pull request') {
    yes('the bot job has no path-selection or conditional skip on a pull request',
      !/^    (needs|if):/m.test(bot));
  }
}
// #5961: GitHub refuses a workflow file in which one job gives two steps the
// same id (case ignored) and starts no run of it at all, so the pull request
// shows no build and no failure either. A merge of main into PR 8382 on
// 20 Dec 2026 put the queue's trace step in its job twice: build.yml and
// build-pr.yml were refused on its head and no Main card could be opened.
for (const f of fs.readdirSync(WF).filter(n => /\.ya?ml$/.test(n))) {
  const t = read(path.join(WF, f));
  const jobs = /\njobs:\n([\s\S]*)$/.exec(t);
  if (!jobs) { continue; }
  const twice = [];
  for (const job of jobs[1].split(/\n(?=  [\w-]+:\n)/)) {
    const name = (/^  ([\w-]+):/.exec(job) || [, '?'])[1];
    const seen = new Set();
    for (const m of job.matchAll(/^      (?:- |  )id: *['"]?([\w-]+)/gm)) {
      const id = m[1].toLowerCase();
      if (seen.has(id)) { twice.push(name + ': ' + m[1]); }
      seen.add(id);
    }
  }
  yes(f + ' gives no two steps of one job the same id' + (twice.length ? ' (' + twice.join(', ') + ')' : ''), twice.length === 0);
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
