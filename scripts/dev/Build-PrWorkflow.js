#!/usr/bin/env node
// scripts/dev/Build-PrWorkflow.js
//
// #1306 (Patrick, 11 Oct 2026, option C): a pull request builds on GitHub's
// hosted windows-latest runner, in a file of its own,
// .github/workflows/build-pr.yml, and build.yml keeps a push to main and a
// manual run. The VPS fallback both had went at the flip (#4983).
//
// build-pr.yml is GENERATED from build.yml so the two can never test
// different things. Edit build.yml, then run:
//
//     node scripts/dev/Build-PrWorkflow.js
//
// With --check it writes nothing and exits 1 if build-pr.yml is stale;
// tests/test-1306-pr-workflow.js runs that in the Launcher builds check.
'use strict';
const fs = require('fs');
const path = require('path');

const REPO = path.join(__dirname, '..', '..');
const SRC = path.join(REPO, '.github', 'workflows', 'build.yml');
const OUT = path.join(REPO, '.github', 'workflows', 'build-pr.yml');

function fail(why) { throw new Error('Build-PrWorkflow: ' + why); }
function code(t) { return t.replace(/^\s*#.*$/gm, ''); }
function swap(text, from, to, what) {
  if (text.indexOf(from) < 0) { fail('build.yml no longer has ' + what + ' (' + JSON.stringify(from) + ')'); }
  return text.replace(from, to);
}

// The two steps that ask Queue-Hold.js about the queue's pull request. In a
// folder of its own, so a checkout of the tree after it starts clean.
function holdSteps(name) {
  return [
      '      - name: Check out the queue hold',
      "        if: ${{ github.event_name == 'merge_group' }}",
      '        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
      '        with:',
      '          ref: ${{ github.event.merge_group.base_sha }}',
      '          persist-credentials: false',
      '          path: queue-hold',
      '          sparse-checkout: |',
      '            scripts/dev/Queue-Hold.js',
      '            scripts/ops/Auto-Merge.js',
      '            scripts/vps/gate/verbs.json',
      '            scripts/release/nexus-verbs.json',
      '            records/remote-commands.json',
      '          sparse-checkout-cone-mode: false',
      '      - name: ' + name,
      "        if: ${{ github.event_name == 'merge_group' }}",
      '        env:',
      '          GH_TOKEN: ${{ github.token }}',
      '          QUEUE_REF: ${{ github.event.merge_group.head_ref }}',
      '        run: node queue-hold/scripts/dev/Queue-Hold.js',
  ];
}

function build(src) {
  src = src.split('\r\n').join('\n');
  const at = src.indexOf('\nname: Build check\n');
  if (at < 0) { fail('build.yml no longer starts its body with "name: Build check"'); }
  let body = src.slice(at + 1);
  body = swap(body, 'name: Build check\n', 'name: Build check (pull requests)\n', 'its name');
  const on = /\non:\n(?:  .*\n|    .*\n)+?(?=permissions:)/.exec(body);
  if (!on || on[0].indexOf('  push:') < 0) { fail('build.yml no longer has its push and manual triggers'); }
  /*
    A PIN PULL REQUEST'S OWN RUN (#5148). engine-pin.yml pushes the rolling
    engine pin branch with the run's own token, and GitHub starts no
    pull_request run for a push made with that token. A manual run is the one
    event that token may start, so engine-pin.yml starts this workflow on the
    branch after each push, and its checks land on the pull request's head.
    A manual run needs write access, which a push already needs.
  */
  /*
    THE MERGE QUEUE'S RUN (#5182, the redesign's part 5). Main's ruleset puts
    a pull request in GitHub's merge queue, and the queue lands it only once
    every check the ruleset requires has passed on the queue's own merge of
    it onto the newest main, a merge_group event. Without this trigger
    "Build check result" is never reported there and nothing merges. The
    pick runs the whole gate on it (it narrows only a pull_request run), and
    build.yml's tested job finds this run when that merge lands on main.
  */
  body = body.replace(on[0], '\non:\n  pull_request:\n  merge_group:\n    types: [checks_requested]\n  workflow_dispatch:\n');
  body = swap(body, 'group: build-${{ github.ref }}', 'group: build-pr-${{ github.ref }}', 'its concurrency group');
  /*
    A PULL REQUEST'S NEWER PUSH CANCELS ITS OLDER RUN (#3874). Main's builds
    wait for each other, because each one traces the gate for the pull
    requests after it; nothing reads a pull request's trace, so its older run
    is a commit nobody wants.
  */
  const conc = /(\nconcurrency:\n(?:#.*\n|  .*\n)*?)  cancel-in-progress: false\n/.exec(body);
  if (!conc) { fail('build.yml no longer has cancel-in-progress: false in its concurrency'); }
  body = body.replace(conc[0], conc[1] + '  cancel-in-progress: true\n');
  /*
    NO "tested" JOB ON A PULL REQUEST (#3182). build.yml's first job asks
    whether a pull request build already passed main's tree; a pull request
    is what makes that note, so its build has no such job and the launcher
    job needs nothing.
  */
  const tested = /\n  # ALREADY TESTED \(#3182[\s\S]*?\n  tested:\n[\s\S]*?\n\n(?=  # )/.exec(body);
  if (!tested) { fail('build.yml no longer has its "tested" job before the gate and launcher jobs'); }
  body = body.replace(tested[0], '\n');
  // The pick and bot harnesses wait for it in build.yml (#5292, #5958),
  // the gate's shares and the tree checks wait for it and the pick (#5183,
  // #7115), and the launcher job waits for it and the pick's path rule (#5292).
  const waits = "    needs: tested\n    if: ${{ !cancelled() && needs.tested.outputs.run == '' }}\n";
  if (body.split(waits).length !== 3) { fail('build.yml no longer has the tested condition on exactly the pick and bot jobs'); }
  body = body.split(waits).join('');
  // The tree checks lay the build the pick laid (#7115), so they run once
  // the pick passed, as they do on main.
  const treeWaits = "    needs: [tested, pick]\n    if: ${{ !cancelled() && needs.tested.outputs.run == '' && needs.pick.result == 'success' }}\n";
  if (body.split(treeWaits).length !== 2) { fail('build.yml no longer has the tree checks waiting for the tested and pick jobs, and running only when the pick passed'); }
  body = body.replace(treeWaits, "    needs: pick\n");
  const shareWaits = "    needs: [tested, pick]\n    if: ${{ !cancelled() && needs.tested.outputs.run == '' && needs.pick.result == 'success' && needs.pick.outputs.shares != '[]' }}\n";
  if (body.split(shareWaits).length !== 2) { fail('build.yml no longer has the gate\'s shares waiting for the tested and pick jobs, and skipped when the pick gave none'); }
  body = body.replace(shareWaits, "    needs: pick\n    if: ${{ needs.pick.outputs.shares != '[]' }}\n");
  // The gate's Linux shares the same way (#5293).
  const linuxWaits = "    needs: [tested, pick]\n    if: ${{ !cancelled() && needs.tested.outputs.run == '' && needs.pick.result == 'success' && needs.pick.outputs.linux_shares != '[]' }}\n";
  if (body.split(linuxWaits).length !== 2) { fail('build.yml no longer has the gate\'s Linux shares waiting for the tested and pick jobs, and skipped when the pick gave none'); }
  body = body.replace(linuxWaits, "    needs: pick\n    if: ${{ needs.pick.outputs.linux_shares != '[]' }}\n");
  // The Windows run of what said a new SKIP on Linux waits for those shares
  // to pass, and starts only when one named a harness (#10783).
  const againWaits = /    needs: \[tested, pick, gate-linux\]\n    if: \$\{\{ !cancelled\(\) && needs\.tested\.outputs\.run == '' && needs\.gate-linux\.result == 'success' && (\(needs\.gate-linux\.outputs\.again_1 .*\) != '') \}\}\n/;
  if (body.split(againWaits).length !== 3) { fail('build.yml no longer has the job "again" waiting for the tested job and the gate\'s Linux shares, and skipped when they named no harness'); }
  body = body.replace(againWaits, (all, named) => '    needs: [pick, gate-linux]\n    if: ${{ ' + named + ' }}\n');
  // The new harnesses' own trace the same way (#9702).
  const homesWaits = "    needs: [tested, pick]\n    if: ${{ !cancelled() && needs.tested.outputs.run == '' && needs.pick.result == 'success' && needs.pick.outputs.added != '' }}\n";
  if (body.split(homesWaits).length !== 2) { fail('build.yml no longer has the job "homes" waiting for the tested and pick jobs, and skipped when the change adds no harness to tests/'); }
  body = body.replace(homesWaits, "    needs: pick\n    if: ${{ needs.pick.outputs.added != '' }}\n");
  const launcherWaits = "    needs: [tested, pick]\n    if: ${{ !cancelled() && needs.tested.outputs.run == '' }}\n    runs-on: ${{ needs.pick.outputs.launcher == 'false' && 'ubuntu-24.04-arm' || 'windows-latest' }}\n";
  if (body.split(launcherWaits).length !== 2) { fail('build.yml no longer has the launcher job waiting for the tested job, and on Linux when the pick\'s path rule says it has nothing to build'); }
  // In the queue it also waits for the pick to pass, since a pick that failed
  // has refused the merge (A HELD PULL REQUEST IS REFUSED FIRST, below).
  body = body.replace(launcherWaits, "    needs: pick\n    if: ${{ !cancelled() && (github.event_name != 'merge_group' || needs.pick.result == 'success') }}\n    runs-on: ${{ needs.pick.outputs.launcher == 'false' && 'ubuntu-24.04-arm' || 'windows-latest' }}\n");
  if (/needs\.tested|needs: \[?tested|^  tested:/m.test(code(body))) { fail('the pull request build still names the tested job'); }
  /*
    NO "landed" JOB ON A PULL REQUEST (#6537). build.yml's job "landed"
    checks the privacy date against the commit that landed on main. A pull
    request's commit, and the merge queue's, is GitHub's test merge, whose
    date is not the landed one; the gate's site/tests/test-page-changed.js
    checks the page there.
  */
  const landed = /\n  # THE LANDED PRIVACY DATE \(#6537[\s\S]*?\n  landed:\n[\s\S]*?\n\n(?=  # )/.exec(body);
  if (!landed) { fail('build.yml no longer has its "landed" job after the tested job'); }
  body = body.replace(landed[0], '\n');
  if (/^  landed:/m.test(code(body)) || code(body).indexOf('Check-PrivacyDay') >= 0) { fail('the pull request build still has the landed job'); }
  // A derivation change can use the retained Dev measurements after checking
  // their original catalogue. Only the PR gates need its ancestor commit.
  const treeJob = /\n  checks:\n[\s\S]*?(?=\n  \w[\w-]*:\n|$)/.exec(body);
  if (!treeJob) { fail('build.yml no longer has its tree checks job'); }
  let tree = swap(treeJob[0], '          persist-credentials: false\n',
    '          persist-credentials: false\n          fetch-depth: 0\n          filter: blob:none\n',
    'the tree checkout without persisted credentials');
  tree = swap(tree, '          & python tests/test-merchant-role-data.py\n',
    '          & python tests/test-merchant-role-candidate.py\n' +
    '          if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }\n' +
    '          & python scripts/dev/Check-MerchantRoleCandidate.py --allow-candidate\n',
    'the exact merchant role tests');
  tree = swap(tree,
    '          & python scripts/dev/Build-MerchantRoleTables.py --check\n' +
    '          if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }\n',
    '', 'the exact role catalogue check covered by the candidate checker');
  body = body.replace(treeJob[0], () => tree);
  // Takes a job of build.yml out of the body and gives its steps back, each
  // under the job's own condition and continuing on error, to end the job
  // "result" with. It refuses a job that waits for other jobs, or runs on
  // another condition, than the one given here.
  function fold(id, when, waits) {
    const job = new RegExp('\\n(?:  #.*\\n)*  ' + id + ':\\n[\\s\\S]*?\\n(?=\\n  [#\\w]|$)').exec(body);
    if (!job || job[0].split(waits).length !== 2 || job[0].split('\n    steps:\n').length !== 2) {
      fail('build.yml no longer has the job "' + id + '" waiting as the last job\'s steps are written to');
    }
    body = body.replace(job[0], () => '');
    const steps = job[0].split('\n    steps:\n')[1].match(/(?:^ {6}#.*\n)*^ {6}- .*\n(?:^ {8}.*\n)*/gm);
    return steps.map((step) => {
      const own = /^ {8}if: \$\{\{ (.+) \}\}\n/m.exec(step);
      const cond = own && own[1] !== '!cancelled()' ? when + ' && ' + own[1] : when;
      const bare = step.replace(/^ {8}if: .*\n/m, '').replace(/^ {8}continue-on-error: .*\n/m, '');
      const out = bare.replace(/^( {6}- name: .*\n)/m, (m) => m + '        if: ${{ ' + cond + ' }}\n        continue-on-error: true\n');
      if (out === bare) { fail('a step of the job "' + id + '" has no name'); }
      return out;
    }).join('');
  }
  /*
    ONE OF THE THREE CHECKS MAIN'S RULESET REQUIRES (#3683, Patrick's A on
    q-3683-required-check, 27 Oct 2026; the other two are test-tasks.yml's
    and pr-body.yml's). Main's ruleset names "Build check
    result", not "Launcher builds", because GitHub counts a skipped required
    check as passed. While the box built there were two builds and either
    could be skipped; since #4983 there is one, and this passes only when it
    succeeded, so a skipped or cancelled build still cannot merge. Since
    31 Oct 2026 the gate runs in shares beside it, in the job "gate", and
    this needs both: a matrix job's result is success only when every share
    succeeded.

    It runs on GitHub's ubuntu-latest: it is a pull request's job, and a
    fork's pull request brings its own copy of this file.

    THE PATH RULE (#5292). When the pick says the change reaches nothing the
    launcher job checks (launcher=false), that job still runs, on Linux, and
    passes with a step that says why; it is never skipped for the path rule,
    so its result here has to be success like the tree checks' (Magpie's
    finding of 1 Nov 2026: a skipped check is not a pass). The gate's shares
    are skipped when the change reaches no harness (shares=[]), and that skip
    counts as passed only when the pick said exactly that and the pick itself
    passed; any other skip, a failure or a cancel cannot merge. The tree
    checks and the complete bot suite (#5958) always run and must pass. The gate's Linux shares (#5293) the same
    way: skipped counts only when the pick gave none (linux_shares=[]). The
    job "homes" (#9702) too: skipped counts only when the pick named no
    harness the change adds to tests/ (added empty). And the job "again"
    (#10783): skipped counts only when no Linux share named a harness that
    said a new SKIP, read here from the same names the job is given.

    A PULL REQUEST HELD IN THE QUEUE (#7111). GitHub's merge queue lands a
    pull request that was made a draft, or had auto-merge turned off, after
    it entered the queue. On the queue's run this job first runs
    scripts/dev/Queue-Hold.js, which fails it for such a pull request, so
    the queue lets it go. It reads the pull request when this job runs, the
    last of the build, and its header says why that is enough. It also fails
    a Claude session's branch that changes what runs on the box and has no
    Main card for its head (#6392), judging by main's verb lists and
    records/remote-commands.json, so it checks those out at the queue's base
    with the script and Auto-Merge.js, whose rules it uses.

    THE LAST SMALL JOBS ARE STEPS OF THIS ONE. build.yml keeps the gate's
    map (#5961) in a job "map" and merges the shares' reports (#5295) in a
    job "report". Here both are this job's last steps. A job waits for a
    runner of its own at the back of the org's one line, and the map's had to
    end before this one could ask. On 27 Dec 2026, with the 60 runners full,
    the queue's build of #10201 (run 52154941512) spent 6.5 minutes after its
    last share on 27 seconds of work in the two, and the one of #7621 half an
    hour later (run 52156129950) had its last share done at 12:12 PM
    Mountain, a runner for its map at 12:19 and one for this job at 12:33.
    Now the whole tail waits once.

    They come after the verdict, so nothing the pull request's own scripts do
    in them can change it, and each continues on error: a map or a merged
    report that is lost costs no merge, and the share it is missing from has
    already said its own result. The queue still lands its pull requests only
    once the map is kept, because it reads this job when the job has ended.
  */
  if (/\n  result:\n/.test(body)) { fail('build.yml already has a job named result'); }
  // The names the job "again" runs, as build.yml gives them to it (#10783).
  const given = /\n  again:\n[\s\S]*?\n          AGAIN: (.+)\n/.exec(body);
  if (!given) { fail('build.yml no longer has its job "again" with the names it runs'); }
  const newSkips = given[1];
  // Either platform's shares may be none, and their job skipped (#8975).
  const traced = "needs.pick.outputs.trace == 'true' && (needs.gate.result == 'success' || needs.gate.result == 'skipped') && (needs.gate-linux.result == 'success' || needs.gate-linux.result == 'skipped')";
  const map = fold('map', traced,
    "    needs: [pick, gate, gate-linux]\n    # Either platform's shares may be none, and their job skipped.\n    if: ${{ !cancelled() && " + traced + ' }}\n');
  const report = fold('report', "!cancelled() && (needs.gate.result != 'skipped' || needs['gate-linux'].result != 'skipped')",
    "    needs: [pick, gate, gate-linux]\n    if: ${{ !cancelled() && (needs.gate.result != 'skipped' || needs['gate-linux'].result != 'skipped') }}\n");
  body = body.replace(/\n*$/, '\n') + [
    '',
    '  # One of the three checks main\'s ruleset requires (#3683): passes only',
    '  # when the build and every share of the gate above succeeded. Written by',
    '  # Build-PrWorkflow.js, which says why.',
    '  result:',
    '    name: Build check result',
    '    needs: [pick, checks, launcher, gate, gate-linux, again, homes, bot]',
    '    if: ${{ !cancelled() }}',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 15',
    '    # Queue-Hold.js reads the pull request, its timeline, files and',
    '    # comments (#7111, #6392).',
    '    permissions:',
    '      contents: read',
    '      pull-requests: read',
    '      issues: read',
    '    steps:',
    ...holdSteps('Nobody held the pull request after it entered the queue'),
    '      - name: The tree checks, bot harnesses, launcher build and gate passed',
    '        env:',
    '          PICK: ${{ needs.pick.result }}',
    '          CHECKS: ${{ needs.checks.result }}',
    '          BOT: ${{ needs.bot.result }}',
    '          BUILD: ${{ needs.launcher.result }}',
    '          GATE: ${{ needs.gate.result }}',
    "          GATE_LINUX: ${{ needs['gate-linux'].result }}",
    '          AGAIN: ${{ needs.again.result }}',
    "          NEW_SKIPS: " + newSkips,
    '          HOMES: ${{ needs.homes.result }}',
    '          REACHES_LAUNCHER: ${{ needs.pick.outputs.launcher }}',
    '          SHARES: ${{ needs.pick.outputs.shares }}',
    '          LINUX_SHARES: ${{ needs.pick.outputs.linux_shares }}',
    '          ADDED: ${{ needs.pick.outputs.added }}',
    '        run: |',
    '          echo "Pick the gate harnesses: $PICK"',
    '          echo "Tree checks: $CHECKS"',
    '          echo "Bot harnesses: $BOT"',
    '          echo "Launcher builds: $BUILD (the change reaches it: $REACHES_LAUNCHER)"',
    '          echo "Gate harnesses, every share: $GATE (shares: $SHARES)"',
    '          echo "Gate harnesses on Linux, every share: $GATE_LINUX (shares: $LINUX_SHARES)"',
    '          echo "New Linux SKIPs run on Windows: $AGAIN (harnesses: $NEW_SKIPS)"',
    '          echo "New harnesses are in the right folder: $HOMES (new in tests/: $ADDED)"',
    '          ok=1',
    '          [ "$PICK" = success ] || ok=0',
    '          [ "$CHECKS" = success ] || ok=0',
    '          [ "$BOT" = success ] || ok=0',
    '          [ "$BUILD" = success ] || ok=0',
    '          if [ "$GATE" != success ]; then',
    '            if [ "$GATE" = skipped ] && [ "$PICK" = success ] && [ "$SHARES" = "[]" ]; then echo "The gate was skipped: the change reaches no gate harness (#5292)"; else ok=0; fi',
    '          fi',
    '          if [ "$GATE_LINUX" != success ]; then',
    '            if [ "$GATE_LINUX" = skipped ] && [ "$PICK" = success ] && [ "$LINUX_SHARES" = "[]" ]; then echo "The gate on Linux was skipped: the change reaches no harness that runs there (#5293)"; else ok=0; fi',
    '          fi',
    '          if [ "$AGAIN" != success ]; then',
    '            if [ "$AGAIN" = skipped ] && [ -z "${NEW_SKIPS// /}" ]; then echo "No harness said a new SKIP on Linux, so none ran on Windows for it (#10783)"; else ok=0; fi',
    '          fi',
    '          if [ "$HOMES" != success ]; then',
    '            if [ "$HOMES" = skipped ] && [ "$PICK" = success ] && [ -z "$ADDED" ]; then echo "No new harness to place: the change adds none to tests/ (#9702)"; else ok=0; fi',
    '          fi',
    '          if [ "$ok" = 1 ]; then exit 0; fi',
    '          echo "::error::the pick, the tree checks, the bot harnesses, the launcher build, a share of the gate, the Windows run of new SKIPs or the new harnesses\' folder check did not pass, so this pull request may not merge"',
    '          exit 1',
    '',
  ].join('\n') + map + report;
  /*
    A HELD PULL REQUEST IS REFUSED FIRST. The hold above runs in the build's
    last job, for a pull request held while its build ran. One already held
    when it entered went through the whole build before it was refused, and
    every group built on top of it was thrown away with it: on 27 Dec 2026
    #10201, a held path without Bramble's note, was built from 11:48 AM to
    12:10 PM Mountain and took the builds of #7621 and #9044 with it. So the
    pick, the first job, asks the same question before it does anything else.
    When the answer is no the gate, the tree checks and the launcher build
    never start, and the last job says so as soon as the bot harnesses,
    which start beside the pick, have ended.
  */
  const pickJob = /\n  pick:\n[\s\S]*?(?=\n  \w[\w-]*:\n)/.exec(body);
  if (!pickJob) { fail('build.yml no longer has its pick job'); }
  let pick = swap(pickJob[0], '      actions: read\n', '      actions: read\n      pull-requests: read\n      issues: read\n', "the pick's permissions");
  pick = swap(pick, '\n    steps:\n', '\n    steps:\n' + holdSteps('Nobody holds the pull request').join('\n') + '\n', "the pick's steps");
  body = body.replace(pickJob[0], () => pick);
  /*
    A GROUP THE QUEUE LET GO STOPS ITS BUILD (#8906). When the merge queue
    lets a group go (its check_response_timeout, or an entry ahead of it
    dropped), GitHub deletes the group's gh-readonly-queue branch and starts
    a new group with a new branch, but it does not stop the old group's
    build. The concurrency group above is keyed on github.ref, which is new
    for every group, so no later run cancels it either, and a merge_group
    event has no pull request number to key it on instead. So the old build
    went on: on 13 Dec 2026 the group for #8441 made at 11:37 AM Mountain
    was let go at 12:07 PM, and its Launcher builds job still ran from 12:18
    to 12:22 PM, on the same 60 hosted runners the next groups waited for.
    Each rebuild every 30 minutes left four such builds running.

    So every job's first step, on a merge_group run, asks GitHub whether the
    group's branch is still there, and when it is gone (git ls-remote's exit
    2, "no matching ref") the job stops before it checks anything out. The
    jobs still waiting for a runner each stop the same way when they get one,
    in seconds. Any other answer from git (no network) is not a "gone": the
    job says so and goes on, because a build of a live group must not fail
    on this step. Nothing here waits or tries again.

    The last job keeps the queue's gate map (#5961), so it stops the same
    way: a map from a group the queue let go would name a tree that never
    lands.
  */
  const stepsAt = body.split('\n    steps:\n').length - 1;
  if (stepsAt !== 9) { fail('expected the nine jobs pick, bot, gate, gate-linux, again, homes, checks, launcher and result to each have one "steps:", found ' + stepsAt); }
  body = body.split('\n    steps:\n').join('\n    steps:\n' + [
    '      # A group the queue let go stops its build (#8906, Build-PrWorkflow.js).',
    '      - name: The merge queue still holds this group',
    "        if: ${{ github.event_name == 'merge_group' }}",
    '        shell: bash',
    '        env:',
    '          QUEUE_REF: ${{ github.event.merge_group.head_ref }}',
    '        run: |',
    '          set +e',
    '          git ls-remote --exit-code "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY.git" "$QUEUE_REF" > /dev/null',
    '          code=$?',
    '          if [ "$code" = 0 ]; then echo "The merge queue still holds $QUEUE_REF"; exit 0; fi',
    '          if [ "$code" = 2 ]; then echo "::error::the merge queue let this group go: $QUEUE_REF is gone, so nothing reads this build and it stops here (#8906)"; exit 1; fi',
    '          echo "git could not say whether $QUEUE_REF is still there (exit $code), so the build goes on"',
    '',
  ].join('\n'));
  if (/self-hosted/.test(code(body))) { fail('a job asks for a runner of our own'); }
  // A job's own condition, four spaces in. A step may use it: its job is
  // running already, so it holds no runner back (#10477).
  if (/^    if:.*always\(\)/m.test(code(body))) { fail('a job uses always(), which a newer run cannot cancel'); }
  const head =
    '# GENERATED from build.yml by scripts/dev/Build-PrWorkflow.js. Do not edit:\n' +
    '# change build.yml and run  node scripts/dev/Build-PrWorkflow.js\n' +
    '#\n' +
    '# Every pull request runs the same checks as build.yml, on GitHub\'s hosted\n' +
    '# runners, Windows and Linux (#1306, #4983), and again on the merge queue\'s\n' +
    '# merge of it onto the newest main (#5182). No secrets, no live folders: every\n' +
    '# scratch path is under RUNNER_TEMP. The job keeps the name "Launcher builds",\n' +
    '# and the gate runs beside it in shares, "Gate harnesses (n of 5)", after\n' +
    '# the job "Pick the gate harnesses" says what each runs, and the harnesses\n' +
    '# that need nothing from Windows in "Gate harnesses on Linux (n of 4)".\n' +
    '# Main\'s ruleset requires three checks: "Build check result", the last job\n' +
    '# here, "Test tasks in the pull request" and "Release note"\n' +
    '# (records\\github-repo-settings.json). build.yml\'s header says the rest.\n';

  return head + body;
}
if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
}
// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  const want = build(fs.readFileSync(SRC, 'utf8'));
  const have = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').split('\r\n').join('\n') : '';
  if (process.argv.indexOf('--check') >= 0) {
    if (have !== want) { console.error('build-pr.yml is stale: run node scripts/dev/Build-PrWorkflow.js'); return 1; }
    console.log('build-pr.yml matches build.yml');
  } else {
    fs.writeFileSync(OUT, want);
    console.log('wrote ' + path.relative(REPO, OUT));
  }
}
module.exports = { build: build };
