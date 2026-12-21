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
  const launcherWaits = "    needs: [tested, pick]\n    if: ${{ !cancelled() && needs.tested.outputs.run == '' }}\n    runs-on: ${{ needs.pick.outputs.launcher == 'false' && 'ubuntu-24.04-arm' || 'windows-latest' }}\n";
  if (body.split(launcherWaits).length !== 2) { fail('build.yml no longer has the launcher job waiting for the tested job, and on Linux when the pick\'s path rule says it has nothing to build'); }
  body = body.replace(launcherWaits, "    needs: pick\n    if: ${{ !cancelled() }}\n    runs-on: ${{ needs.pick.outputs.launcher == 'false' && 'ubuntu-24.04-arm' || 'windows-latest' }}\n");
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
    way: skipped counts only when the pick gave none (linux_shares=[]).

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

    THE QUEUE'S MAP (#5961). It also waits for the job "map", whose result
    it never reads: main's "tested" job takes only a run that has ended
    and passed, and the queue lands its pull requests when this job passes,
    so a run still keeping its map would cost main a whole build.
  */
  if (/\n  result:\n/.test(body)) { fail('build.yml already has a job named result'); }
  if (/\n  queue-content[\w-]*:\n/.test(body)) { fail('build.yml already has a job named queue-content'); }
  body = swap(body, '      left: ${{ steps.pick.outputs.left }}\n',
    '      left: ${{ steps.pick.outputs.left }}\n      queue_key: ${{ steps.queue_key.outputs.key }}\n', 'the pick output left');
  body = swap(body, '      - name: Hand the map it measured from to the job "map"\n', [
    '      - name: Read the exact queued checkout\'s content key',
    "        if: ${{ github.event_name == 'merge_group' && steps.pick.outputs.left == 'content' }}",
    '        id: queue_key',
    '        shell: pwsh',
    '        run: |',
    '          ./scripts/release/Get-ContentBuild.ps1 -Server dev -Queued $env:GITHUB_SHA -KeyOnly',
    '          exit $LASTEXITCODE',
    '      - name: Hand the map it measured from to the job "map"',
    '',
  ].join('\n'), 'the pick step that hands on its map');
  body = body.replace(/\n*$/, '\n') + queueContentJobs();
  body = body.replace(/\n*$/, '\n') + [
    '',
    '  # One of the three checks main\'s ruleset requires (#3683): passes only',
    '  # when the build and every share of the gate above succeeded. Written by',
    '  # Build-PrWorkflow.js, which says why.',
    '  result:',
    '    name: Build check result',
    '    needs: [pick, checks, launcher, gate, gate-linux, bot, map, queue-content, queue-content-pick, queue-content-checks, queue-content-checks-linux]',
    '    if: ${{ !cancelled() }}',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 5',
    '    # Queue-Hold.js reads the pull request, its timeline, files and',
    '    # comments (#7111, #6392).',
    '    permissions:',
    '      contents: read',
    '      pull-requests: read',
    '      issues: read',
    '    steps:',
    '      - name: Check out the queue hold',
    "        if: ${{ github.event_name == 'merge_group' }}",
    '        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    '        with:',
    '          ref: ${{ github.event.merge_group.base_sha }}',
    '          persist-credentials: false',
    '          sparse-checkout: |',
    '            scripts/dev/Queue-Hold.js',
    '            scripts/ops/Auto-Merge.js',
    '            scripts/vps/gate/verbs.json',
    '            scripts/release/nexus-verbs.json',
    '            records/remote-commands.json',
    '          sparse-checkout-cone-mode: false',
    '      - name: Nobody held the pull request after it entered the queue',
    "        if: ${{ github.event_name == 'merge_group' }}",
    '        env:',
    '          GH_TOKEN: ${{ github.token }}',
    '          QUEUE_REF: ${{ github.event.merge_group.head_ref }}',
    '        run: node scripts/dev/Queue-Hold.js',
    '      - name: The tree checks, bot harnesses, launcher build and gate passed',
    '        env:',
    '          PICK: ${{ needs.pick.result }}',
    '          CHECKS: ${{ needs.checks.result }}',
    '          BOT: ${{ needs.bot.result }}',
    '          BUILD: ${{ needs.launcher.result }}',
    '          GATE: ${{ needs.gate.result }}',
    "          GATE_LINUX: ${{ needs['gate-linux'].result }}",
    '          REACHES_LAUNCHER: ${{ needs.pick.outputs.launcher }}',
    '          SHARES: ${{ needs.pick.outputs.shares }}',
    '          LINUX_SHARES: ${{ needs.pick.outputs.linux_shares }}',
    '          EVENT: ${{ github.event_name }}',
    '          LEFT: ${{ needs.pick.outputs.left }}',
    "          QUEUE_BUILD: ${{ needs['queue-content'].result }}",
    "          QUEUE_PICK: ${{ needs['queue-content-pick'].result }}",
    "          QUEUE_CHECKS: ${{ needs['queue-content-checks'].result }}",
    "          QUEUE_CHECKS_LINUX: ${{ needs['queue-content-checks-linux'].result }}",
    "          QUEUE_SHARES: ${{ needs['queue-content-pick'].outputs.shares }}",
    "          QUEUE_LINUX_SHARES: ${{ needs['queue-content-pick'].outputs.linux_shares }}",
    '        run: |',
    '          echo "Pick the gate harnesses: $PICK"',
    '          echo "Tree checks: $CHECKS"',
    '          echo "Bot harnesses: $BOT"',
    '          echo "Launcher builds: $BUILD (the change reaches it: $REACHES_LAUNCHER)"',
    '          echo "Gate harnesses, every share: $GATE (shares: $SHARES)"',
    '          echo "Gate harnesses on Linux, every share: $GATE_LINUX (shares: $LINUX_SHARES)"',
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
    '          # The queued merge\'s content checks (#6879): when the pick left out',
    '          # content checks on the queue\'s run, the box\'s build of this merge',
    '          # and every content check over it must pass, or nothing lands.',
    '          if [ "$EVENT" = merge_group ] && [ "$LEFT" = content ]; then',
    '            echo "The box\'s content build of this queued merge: $QUEUE_BUILD"',
    '            echo "Pick its content checks: $QUEUE_PICK"',
    '            echo "Its content checks, every share: $QUEUE_CHECKS (shares: $QUEUE_SHARES)"',
    '            echo "Its content checks on Linux, every share: $QUEUE_CHECKS_LINUX (shares: $QUEUE_LINUX_SHARES)"',
    '            [ "$QUEUE_BUILD" = success ] || ok=0',
    '            [ "$QUEUE_PICK" = success ] || ok=0',
    '            if [ "$QUEUE_CHECKS" != success ]; then',
    '              if [ "$QUEUE_CHECKS" = skipped ] && [ "$QUEUE_PICK" = success ] && [ "$QUEUE_SHARES" = "[]" ]; then echo "No content check runs on Windows"; else ok=0; fi',
    '            fi',
    '            if [ "$QUEUE_CHECKS_LINUX" != success ]; then',
    '              if [ "$QUEUE_CHECKS_LINUX" = skipped ] && [ "$QUEUE_PICK" = success ] && [ "$QUEUE_LINUX_SHARES" = "[]" ]; then echo "No content check runs on Linux"; else ok=0; fi',
    '            fi',
    '          fi',
    '          if [ "$ok" = 1 ]; then exit 0; fi',
    "          echo \"::error::the pick, the tree checks, the bot harnesses, the launcher build, a share of the gate or the queued merge's content checks did not pass, so this pull request may not merge\"",
    '          exit 1',
    '',
  ].join('\n');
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

    The job "map" (#5961) keeps the queue's gate map, so it runs on queue
    builds too and stops the same way: a map from a group the queue let go
    would name a tree that never lands.
  */
  const stepsAt = body.split('\n    steps:\n').length - 1;
  if (stepsAt !== 15) { fail('expected the nine build jobs and six queued content jobs to have one "steps:" each, found ' + stepsAt); }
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
  if (code(body).indexOf('always()') >= 0) { fail('a job uses always(), which a newer run cannot cancel'); }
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
/*
  THE QUEUED MERGE'S CONTENT CHECKS (#6879, Patrick's A of 26 Nov 2026). A
  pull request that changes a content input ran no content check before it
  merged: the pick leaves out the content checks that read an input the
  newest content build is not of (Run-Gate.ps1, CONTENT_SAME no, left
  "content"), and only the merge release ran them, after the merge, so a red
  one landed on main and stopped Dev's releases. On the queue's run, when the
  pick left those out, these jobs ask the box for its build of this merge
  (Get-ContentBuild.ps1 -Queued -Ask, a Deployment to Content naming the
  merge), which the gate builds as the box's limited account (Build-Content
  -Queued; on 12 Dec that build matched the administrator's, every one of
  132 files, at d8e75ba), take it (-Take holds it to a queued, limited
  build), and run every content check over it, as merge-release.yml's
  content checks do. The job "result" needs them, so a red one fails
  "Build check result" and the queue drops the pull request. A pull request's
  own run, and a queue run whose content inputs are the newest build's, skip
  them: the newest build checks those already.

  THE WAIT. The box takes one limited build at a time; one took about seven
  minutes whole (29 Nov, Ops box run 46343582712, 7:52 to 7:59 PM). The
  queue waits 30 minutes for "Build check result" (records\github-repo-
  settings.json, check_response_timeout_minutes), and the content checks'
  shares take about five more after the build, so the build is waited for
  20 minutes at most, and the agent's own words end the job when it says
  failure or error sooner (Wait-Deployment.ps1).
*/
function queueContentJobs() {
  const checkout = [
    '      - name: Check out the code',
    '        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    '        with:',
    '          fetch-depth: 0',
    '          filter: blob:none',
    '          persist-credentials: false',
  ];
  const lay = [
    '      - name: Fetch the build of this merge',
    '        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2',
    '        with:',
    '          name: content-queued',
    '          path: ${{ runner.temp }}/content-queued',
    '      - name: Lay the build of this merge',
    '        shell: pwsh',
    '        run: |',
    "          ./scripts/release/Get-ContentBuild.ps1 -Server dev -Queued $env:GITHUB_SHA -Take -ArtifactDir (Join-Path $env:RUNNER_TEMP 'content-queued')",
    '          exit $LASTEXITCODE',
  ];
  const share = (platform) => [
    '      - name: Set up what the harnesses need',
    '        uses: ./.github/actions/harness-tools',
    '      - name: Run the content checks',
    '        shell: pwsh',
    '        env:',
    '          SHARD: ${{ matrix.shard }}',
    '          OF: ${{ strategy.job-total }}',
    "          GATE_PLAN: ${{ needs['queue-content-pick'].outputs.plan }}",
    '        run: |',
    '          ./scripts/dev/Run-Gate.ps1 -Shard $env:SHARD -Of $env:OF' + (platform === 'Linux' ? ' -Platform Linux' : '') + ' -Throttle 6 -BudgetSeconds 1200',
    '          exit $LASTEXITCODE',
  ];
  return [
    '',
    '  # The queued merge\'s content checks (#6879): the box\'s build of this',
    '  # merge as its limited account, and every content check over it, when',
    '  # the pick left content checks out. Written by Build-PrWorkflow.js,',
    '  # which says why.',
    '  queue-content-find:',
    '    name: Find the queued content draft',
    '    needs: pick',
    "    if: ${{ github.event_name == 'merge_group' && needs.pick.outputs.left == 'content' }}",
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 5',
    '    permissions:',
    '      # Only a token with Contents write can see a draft Release.',
    '      contents: write',
    '    outputs:',
    '      found: ${{ steps.find.outputs.found }}',
    '    steps:',
    '      - name: Find a whole draft, without checking out code',
    '        id: find',
    '        shell: bash',
    '        env:',
    '          GH_TOKEN: ${{ github.token }}',
    '          CONTENT_KEY: ${{ needs.pick.outputs.queue_key }}',
    '        run: |',
    '          [[ "$CONTENT_KEY" =~ ^[0-9a-f]{64}$ ]]',
    '          tag="content-queue-dev-$CONTENT_KEY"',
    '          draft=$(gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" | jq -s --arg tag "$tag" \'[.[][] | select(.draft == true and .tag_name == $tag and ([.assets[].name] | contains(["content.zip", "content-build.json"])))] | first // empty\')',
    '          if [[ -n "$draft" ]]; then echo found=yes; else echo found=no; fi >> "$GITHUB_OUTPUT"',
    '',
    '  queue-content-request:',
    '    name: Request the queued content build',
    '    needs: [pick, queue-content-find]',
    "    if: ${{ github.event_name == 'merge_group' && needs['queue-content-find'].outputs.found == 'no' }}",
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 25',
    '    permissions:',
    '      contents: read',
    '      deployments: write',
    '    steps:',
    '      - name: Request the exact queued merge',
    '        id: request',
    '        shell: bash',
    '        env:',
    '          GH_TOKEN: ${{ github.token }}',
    '          CONTENT_KEY: ${{ needs.pick.outputs.queue_key }}',
    '          QUEUED_COMMIT: ${{ github.event.merge_group.head_sha }}',
    '        run: |',
    '          [[ "$CONTENT_KEY" =~ ^[0-9a-f]{64}$ && "$QUEUED_COMMIT" =~ ^[0-9a-f]{40}$ && "$QUEUED_COMMIT" == "$GITHUB_SHA" ]]',
    '          json=$(jq -nc --arg key "$CONTENT_KEY" --arg sha "$QUEUED_COMMIT" \'{ref:"main",environment:"Content",task:"deploy",auto_merge:false,required_contexts:[],production_environment:false,transient_environment:false,payload:{content:$key,server:"dev",commit:$sha,queued:$sha}}\')',
    '          id=$(gh api --method POST "repos/$GITHUB_REPOSITORY/deployments" --input - --jq .id <<< "$json")',
    '          [[ "$id" =~ ^[0-9]+$ ]]',
    '          printf "deployment=%s\\n" "$id" >> "$GITHUB_OUTPUT"',
    '      - name: Check out only the wait script from main',
    '        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1',
    '        with:',
    '          ref: refs/heads/main',
    '          persist-credentials: false',
    '          sparse-checkout: scripts/release/Wait-Deployment.ps1',
    '          sparse-checkout-cone-mode: false',
    '      - name: The box built it',
    '        shell: pwsh',
    '        env:',
    '          GH_TOKEN: ${{ github.token }}',
    '          ID: ${{ steps.request.outputs.deployment }}',
    '        run: |',
    '          ./scripts/release/Wait-Deployment.ps1 -Repo $env:GITHUB_REPOSITORY -Id ([long]$env:ID) -Minutes 20',
    '          exit $LASTEXITCODE',
    '',
    '  queue-content:',
    '    name: Box content build of the queued merge',
    '    needs: [pick, queue-content-find, queue-content-request]',
    "    if: ${{ !cancelled() && github.event_name == 'merge_group' && needs['queue-content-find'].result == 'success' && ((needs['queue-content-find'].outputs.found == 'yes' && needs['queue-content-request'].result == 'skipped') || (needs['queue-content-find'].outputs.found == 'no' && needs['queue-content-request'].result == 'success')) }}",
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 5',
    '    permissions:',
    '      contents: write',
    '    steps:',
    '      - name: Fetch the two opaque draft assets without laying them',
    '        shell: bash',
    '        env:',
    '          GH_TOKEN: ${{ github.token }}',
    '          CONTENT_KEY: ${{ needs.pick.outputs.queue_key }}',
    '        run: |',
    '          [[ "$CONTENT_KEY" =~ ^[0-9a-f]{64}$ ]]',
    '          tag="content-queue-dev-$CONTENT_KEY"',
    '          draft=$(gh api --paginate "repos/$GITHUB_REPOSITORY/releases?per_page=100" | jq -es --arg tag "$tag" \'[.[][] | select(.draft == true and .tag_name == $tag)] | first\')',
    '          mkdir "$RUNNER_TEMP/content-queued"',
    '          for name in content.zip content-build.json; do',
    '            id=$(jq -er --arg name "$name" \'.assets | map(select(.name == $name)) | if length == 1 then .[0].id else error("missing or repeated draft asset") end\' <<< "$draft")',
    '            [[ "$id" =~ ^[0-9]+$ ]]',
    '            gh api -H "Accept: application/octet-stream" "repos/$GITHUB_REPOSITORY/releases/assets/$id" > "$RUNNER_TEMP/content-queued/$name"',
    '          done',
    '      - name: Hand the build to the content checks',
    '        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2',
    '        with:',
    '          name: content-queued',
    '          path: |',
    '            ${{ runner.temp }}/content-queued/content.zip',
    '            ${{ runner.temp }}/content-queued/content-build.json',
    '          if-no-files-found: error',
    '          retention-days: 1',
    '',
    '  queue-content-pick:',
    '    name: Pick the queued merge\'s content checks',
    '    needs: queue-content',
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 5',
    '    permissions:',
    '      contents: read',
    '      # Main\'s nightly gate map, an artifact of gate-map.yml.',
    '      actions: read',
    '    outputs:',
    '      plan: ${{ steps.pick.outputs.plan }}',
    '      shares: ${{ steps.pick.outputs.shares }}',
    '      linux_shares: ${{ steps.pick.outputs.linux_shares }}',
    '    steps:',
    ...checkout,
    ...lay,
    '      - name: Set up Node',
    '        uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0',
    '        with:',
    "          node-version: '24'",
    '      - name: Pick and split the content checks',
    '        id: pick',
    '        shell: pwsh',
    '        env:',
    '          GATE_MAP_TOKEN: ${{ github.token }}',
    '        run: |',
    '          ./scripts/dev/Run-Gate.ps1 -Pick 5 -LinuxShares 4 -Content',
    '          exit $LASTEXITCODE',
    '',
    '  queue-content-checks:',
    '    name: Queued merge\'s content checks (${{ matrix.shard }} of ${{ strategy.job-total }})',
    '    needs: [queue-content, queue-content-pick]',
    "    if: ${{ needs['queue-content-pick'].outputs.shares != '[]' }}",
    '    runs-on: windows-latest',
    '    timeout-minutes: 30',
    '    permissions:',
    '      contents: read',
    '    strategy:',
    '      fail-fast: false',
    '      matrix:',
    "        shard: ${{ fromJSON(needs['queue-content-pick'].outputs.shares) }}",
    '    steps:',
    ...checkout,
    ...lay,
    ...share('Windows'),
    '',
    '  queue-content-checks-linux:',
    '    name: Queued merge\'s content checks on Linux (${{ matrix.shard }} of ${{ strategy.job-total }})',
    '    needs: [queue-content, queue-content-pick]',
    "    if: ${{ needs['queue-content-pick'].outputs.linux_shares != '[]' }}",
    '    runs-on: ubuntu-latest',
    '    timeout-minutes: 30',
    '    permissions:',
    '      contents: read',
    '    strategy:',
    '      fail-fast: false',
    '      matrix:',
    "        shard: ${{ fromJSON(needs['queue-content-pick'].outputs.linux_shares) }}",
    '    steps:',
    ...checkout,
    ...lay,
    ...share('Linux'),
    '',
  ].join('\n');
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
