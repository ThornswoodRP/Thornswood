/*
  test-3683-security-setup.js

      node .\tests\test-3683-security-setup.js

  #3683 (part of #3721, getting the repository ready to go public), with
  #3642, #3650 and #2759. Holds the parts of GitHub's security setup that
  live in files, so none of them can drift from the others:

    A. CodeQL (.github/workflows/codeql.yml) reads the four languages here
       from source, on GitHub's runners only, and only when the event says
       the repository is not private. Code scanning results cannot be
       uploaded from a private personal repository without paid Advanced
       Security, so until the flip each run is skipped rather than red. It
       runs pull request code, so it must never ask for a self-hosted runner,
       which is the VPS (#3685). A schedule trigger carries no repository in
       its event, so the gate would read nothing there; the scan never runs
       on one, and only the sweep below does. It
       reads with the security-extended suite (Patrick, 12 Nov 2026). Every
       push to main and every pull request reads all four, so code scanning
       can say what a pull request adds and main's ruleset can hold it on a
       new alert of high or above (#5638; Patrick, 6 Dec 2026, A on
       q-5638-codeql-every-language). A pull request whose last push came
       before a language was added is scanned without a push: a run by hand
       with pr set reads its head, and the sweep walks every open pull
       request that misses one at its head, one at a time, by itself every
       hour and when the workflow changes on main (#8279), so a scan GitHub
       never started is made without a push too (22 Dec 2026).
    B. The issue chooser's "A security hole" link opens SECURITY.md, never
       GitHub's advisory form, which a private repository cannot use (#3650).
    C. SECURITY.md gives the three routes security.txt and it share (the
       Security tab's button, a Discord message to the owner, the site's
       report page; Patrick, 26 Oct, q-3683-report-route A), a reply time, and
       no head count that goes stale (#3642). site\tests\test-3216-site-security.js
       holds security.txt's half.
    E. OpenSSF Scorecard (.github/workflows/scorecard.yml, the redesign's
       part 20) runs weekly and by hand, on GitHub's runner only, in this
       repository alone by its id, with no workflow-wide permission and the
       job's write limited to the Security tab, publishing nothing outside
       it, and uploads with CodeQL's upload-sarif at the SHA codeql.yml runs.
    D. Dependabot watches every manifest this repository has, and only those:
       GitHub Actions reads the workflows from a root entry. A
       go.mod, package.json or pip requirements file means an entry for
       its folder is owed (#4161: the linter's pin in
       .github/ruff-requirements.txt was not watched). The npm lockfiles
       that ship are the engine's, watched in the fork (#2759). Every entry
       sets rebase-strategy: disabled, so Dependabot does not push a new
       head each time main moves and turn a head-pinned yes stale (#5327).

  The same readers are then driven over planted text, so a reader that finds
  nothing wrong anywhere cannot pass by accident.

  Read only. Nothing here reaches GitHub or the network.
*/
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ---- A. the CodeQL workflow -------------------------------------------------
const LANGS = ['actions', 'csharp', 'javascript-typescript', 'python'];
// The workflow without its comments, which talk about what it must not do.
const code = (t) => t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
function codeqlFaults(text) {
  const t = code(text);
  const bad = [];
  const on = (/\non:\n([\s\S]*?)\n(?=[a-z])/.exec(t) || [])[1] || '';
  const analyzeIf = (/\n  analyze:\n(?:    .*\n)*?    if: (.*)\n/.exec(t) || [])[1] || '';
  if (/^\s*schedule:/m.test(on) && !/github\.event_name != 'schedule'/.test(analyzeIf)) { bad.push('scans on a schedule, whose event carries no repository to gate on'); }
  if (!/^\s*pull_request:/m.test(on)) { bad.push('does not scan pull requests'); }
  if (/self-hosted|thornswood-vps/.test(t)) { bad.push('asks for a self-hosted runner'); }
  const runsOn = t.match(/^\s*runs-on:.*$/gm) || [];
  if (!runsOn.length || runsOn.some((l) => !/runs-on:\s*ubuntu-latest\s*$/.test(l))) { bad.push('runs on something other than ubuntu-latest'); }
  const jobIfs = t.match(/^    if: .*$/gm) || [];
  if (!jobIfs.length || jobIfs.some((l) => !/^    if: \$\{\{ [^|]*github\.event\.repository\.private == false[ }]/.test(l))) { bad.push('is not gated on the repository being public'); }
  if (!/security-events: write/.test(t)) { bad.push('cannot upload its results'); }
  if (/\$\{\{\s*secrets\./.test(t)) { bad.push('reads a secret'); }
  // Every run reads all four (#5638): one fixed matrix, nothing that picks.
  if (!/^\s*language: \[actions, csharp, javascript-typescript, python\]\s*$/m.test(t)) { bad.push('does not read all four languages on every run'); }
  if (/needs\.\w+\.outputs|fromJSON/.test(t)) { bad.push('takes its languages from another job'); }
  if (!/build-mode: none/.test(t)) { bad.push('builds before it reads'); }
  if (!/^\s*queries: security-extended\s*$/m.test(t)) { bad.push('does not read with the security-extended suite'); }
  return bad;
}
// A pull request scanned before a language was added (#8279): a run by hand
// with pr set reads that pull request's head and uploads to its ref at that
// commit, saving no overlay database; the sweep walks the open pull requests
// one at a time, reading each at its head, handing the rest of its queue on,
// by itself every hour and on the push to main that changes the workflow.
// tests\test-8279-codeql-sweep.ps1 runs the sweep's script.
function backfillFaults(text) {
  const t = code(text);
  const bad = [];
  const on = (/\non:\n([\s\S]*?)\n(?=[a-z])/.exec(t) || [])[1] || '';
  if (!/workflow_dispatch:\n\s+inputs:\n\s+pr:\n[\s\S]*?type: number/.test(on)) { bad.push('takes no pull request number by hand'); }
  const head = "${{ inputs.pr && format('refs/pull/{0}/head', inputs.pr) || '' }}";
  if (t.split('ref: ' + head).length - 1 !== 2) { bad.push('does not check out and upload to the pull request\'s head ref'); }
  if (!/^\s*sha: \$\{\{ steps\.head\.outputs\.sha \}\}\s*$/m.test(t)) { bad.push('does not upload at the head it read'); }
  if (t.split("CODEQL_OVERLAY_DATABASE_MODE: ${{ inputs.pr && 'none' || '' }}").length - 1 !== 2) { bad.push('saves an overlay database from a pull request run'); }
  if (!/group: codeql-\$\{\{ \(inputs\.sweep \|\| inputs\.pr \|\| github\.event_name == 'schedule'\) && 'sweep' \|\| github\.ref \}\}/.test(t)) { bad.push('does not keep the sweep and its scans in one concurrency group of their own'); }
  const sweep = (/\n  sweep:\n([\s\S]*?)(?=\n  [a-z-]+:\n|$)/.exec(t) || [])[1] || '';
  if (!sweep) { bad.push('has no sweep job'); }
  else {
    if (!/needs: analyze/.test(sweep) || !/needs\.analyze\.result == 'success'/.test(sweep)) { bad.push('sweeps before main\'s own scan'); }
    if (!/contains\(toJSON\(github\.event\.commits\.\*\.modified\), '\.github\/workflows\/codeql\.yml'\)/.test(sweep)) { bad.push('does not sweep on the push that changes the workflow'); }
    if (!/^\s*schedule:\n\s*- cron: '17 \* \* \* \*'/m.test(on) || !/github\.event_name == 'schedule'/.test(sweep)) { bad.push('does not sweep every hour'); }
    if (!/actions\/workflows\/codeql\.yml\/dispatches/.test(sweep) || !/inputs\[pr\]=/.test(sweep)) { bad.push('does not start a scan for the pull request'); }
    if (!/ref=refs\/heads\/main/.test(sweep)) { bad.push('does not hold each pull request\'s results to main\'s'); }
    if (!/commits\/\$head\/check-runs/.test(sweep) || !/"ref=refs\/pull\/\$n\/head", "sha=\$head"/.test(sweep) || !/\$a\.commit_sha -eq \$head/.test(sweep)) { bad.push('counts a result made at an older head'); }
    if (!/inputs\[head\]=\$head/.test(sweep) || !/^run-name: "\$\{\{ inputs\.pr && format\('CodeQL scan of #\{0\} at \{1\}', inputs\.pr, inputs\.head\) \|\| '' \}\}"$/m.test(t) || !/display_title -eq \$title/.test(sweep)) { bad.push('can start the scan of one head more than once'); }
    if (!/inputs\[queue\]=\$rest/.test(sweep) || !/inputs\.pr && inputs\.queue/.test(sweep)) { bad.push('does not hand the rest of the queue on, one pull request at a time'); }
    if (/actions\/checkout@/.test(sweep)) { bad.push('checks code out in the sweep'); }
  }
  return bad;
}
const WF = '.github/workflows/codeql.yml';
const cq = fs.existsSync(path.join(ROOT, WF)) ? read(WF) : '';
yes('A  ' + WF + ' is there', !!cq);
const cqBad = codeqlFaults(cq);
yes('A  it reads ' + LANGS.join(', ') + ' from source with security-extended, on GitHub\'s runners, only while public' +
    (cqBad.length ? ' (' + cqBad.join('; ') + ')' : ''), !!cq && cqBad.length === 0);
const bfBad = backfillFaults(cq);
yes('A  a pull request whose last push came before a language was added gets that scan without a push (#8279)' +
    (bfBad.length ? ' (' + bfBad.join('; ') + ')' : ''), !!cq && bfBad.length === 0);
yes('A  and the reader fails a workflow with no sweep, or one that uploads to main\'s ref',
    backfillFaults(cq.replace(/\n  sweep:\n[\s\S]*$/, '\n')).length >= 1 &&
    backfillFaults(cq.split("format('refs/pull/{0}/head', inputs.pr)").join("''")).length >= 1);
yes('A  and the reader fails a sweep that counts a result at an older head, or scans one head twice',
    backfillFaults(cq.replace('if ($a.commit_sha -eq $head) { ', '{ ')).length >= 1 &&
    backfillFaults(cq.replace('display_title -eq $title', 'display_title -eq $null')).length >= 1);
// In a plain YAML value " #" starts a comment, so an unquoted run-name
// holding "#{0}" is cut short and GitHub refuses the workflow (22 Dec 2026).
yes('A  and the reader fails a run-name that YAML cuts at its #',
    backfillFaults(cq.replace(/^run-name: "(.*)"$/m, 'run-name: $1')).length >= 1);
yes('A  and the reader fails a schedule that reaches the scan',
    codeqlFaults(cq.replace(" && github.event_name != 'schedule' }}", ' }}')).length >= 1);
yes('A  and the gate reader fails a job that runs while private',
    codeqlFaults(cq.replace("if: ${{ github.event.repository.private == false && !inputs.sweep && github.event_name != 'schedule' }}", "if: ${{ !inputs.sweep && github.event_name != 'schedule' }}")).length >= 1);
yes('A  and the reader fails a run that picks its languages',
    codeqlFaults(cq.replace(/language: \[actions, csharp, javascript-typescript, python\]/, 'language: ${{ fromJSON(needs.languages.outputs.list) }}')).length >= 1);
// Main's ruleset holds a pull request with a new CodeQL alert of high or
// above (#5638), which works only because every pull request reads all four.
const settings = JSON.parse(read('records/github-repo-settings.json'));
const mainRules = ((settings.repositories || []).filter((r) => r.repository === 'ThornswoodRP/Thornswood')[0] || { rulesets: [] })
  .rulesets.filter((r) => r.name === 'main')[0] || { rules: [] };
const cs = mainRules.rules.filter((r) => r.type === 'code_scanning')[0];
const tools = (cs && cs.parameters && cs.parameters.code_scanning_tools) || [];
yes('A  main\'s ruleset holds a pull request on a new CodeQL alert of high or above, and on nothing else',
    tools.length === 1 && tools[0].tool === 'CodeQL' && tools[0].security_alerts_threshold === 'high_or_higher' && tools[0].alerts_threshold === 'none');
yes('A  and the reader fails a scheduled one on the VPS with no gate',
    codeqlFaults('on:\n  schedule:\n    - cron: x\njobs:\n  a:\n    runs-on: [self-hosted, Windows, thornswood-vps]\n').length >= 4);
// The other workflows: none of them runs CodeQL's analysis. Scorecard (E)
// only uploads its own results with CodeQL's upload-sarif.
yes('A  CodeQL runs from this one workflow only',
    fs.readdirSync(path.join(ROOT, '.github', 'workflows')).filter((f) => f !== 'codeql.yml' && /\.ya?ml$/.test(f))
      .every((f) => !/github\/codeql-action\/(?!upload-sarif@)/.test(read('.github/workflows/' + f)) &&
        (f === 'scorecard.yml' || !/github\/codeql-action\//.test(read('.github/workflows/' + f)))));

// ---- B. the issue chooser --------------------------------------------------
function chooserFaults(t) {
  const bad = [];
  if (/\/security\/advisories\//.test(t)) { bad.push('links to the advisory form'); }
  const hole = /- name: A security hole\n\s*url: (\S+)/.exec(t);
  if (!hole) { bad.push('has no security link'); }
  else if (!/\/blob\/main\/SECURITY\.md$/.test(hole[1])) { bad.push('its security link is not SECURITY.md (' + hole[1] + ')'); }
  return bad;
}
const chooser = read('.github/ISSUE_TEMPLATE/config.yml');
const chBad = chooserFaults(chooser);
yes('B  the issue chooser\'s security link opens SECURITY.md' + (chBad.length ? ' (' + chBad.join('; ') + ')' : ''), chBad.length === 0);
yes('B  and the reader fails the advisory form it used to open',
    chooserFaults('  - name: A security hole\n    url: https://github.com/x/y/security/advisories/new\n').length === 2);

// ---- C. SECURITY.md ---------------------------------------------------------
function securityFaults(t) {
  const bad = [];
  if (!/Report a vulnerability/.test(t) || !/Security tab/.test(t)) { bad.push('does not name the Security tab\'s button'); }
  if (!/public\s+repositories only/.test(t)) { bad.push('does not say the button is there only on a public repository'); }
  if (!/direct message to the owner/.test(t)) { bad.push('does not give the Discord route'); }
  if (!/\(https:\/\/thornswood\.net\/report\)/.test(t)) { bad.push('does not give the report page, which security.txt names first'); }
  if (!/\*\*72 hours\*\*/.test(t)) { bad.push('gives no reply time'); }
  if (/\b(two|three|four) person\b/i.test(t)) { bad.push('counts the people, which goes stale'); }
  if (/repository is private/i.test(t)) { bad.push('says the repository is private, which stops being true at the flip'); }
  return bad;
}
const sec = read('SECURITY.md');
const secBad = securityFaults(sec);
yes('C  SECURITY.md gives the three routes and a reply time, and no head count' + (secBad.length ? ' (' + secBad.join('; ') + ')' : ''), secBad.length === 0);
yes('C  and the reader fails the text it replaced',
    securityFaults('The repository is private, so the Security tab is there only for people with access. This is a two person project.').length >= 4);

// ---- D. Dependabot ----------------------------------------------------------
// The manifest each ecosystem reads, by the names this repository could have.
// The grouped NuGet directories are checked by test-4161-package-notices.ps1.
const MANIFEST = { pip: /requirements[^/]*\.(txt|in)$|^pyproject\.toml$/, npm: /^package\.json$/, gomod: /^go\.mod$/ };
function entries(t) {
  return entryBlocks(t).flatMap(({ eco, text }) => {
    const dir = /^    directory: "?([^"\n]+)"?$/m.exec(text);
    return dir ? [{ eco, dir: dir[1].trim() }] : [];
  });
}
function dependabotFaults(list, files) {
  const bad = [];
  const folder = (e) => e.dir.replace(/^\/+|\/+$/g, '') || '.';
  // One root entry covers all workflows, not one for their folder (#4161).
  const hasWorkflows = files.some((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f));
  if (hasWorkflows && !list.some((e) => e.eco === 'github-actions')) {
    bad.push('tracked workflows have no github-actions entry at /');
  }
  for (const e of list) {
    if (e.eco === 'github-actions') {
      if (e.dir !== '/') { bad.push('github-actions must watch / instead of ' + e.dir); }
      if (!hasWorkflows) { bad.push('github-actions has no workflows to watch'); }
      continue;
    }
    const dir = folder(e);
    if (!(e.eco in MANIFEST)) { bad.push(e.eco + ' is an ecosystem this reader does not know'); continue; }
    const here = files.filter((f) => path.posix.dirname(f) === dir && MANIFEST[e.eco].test(path.posix.basename(f)));
    if (!here.length) { bad.push(e.eco + ' ' + e.dir + ' holds no manifest'); }
  }
  // Start from tracked files too, so a missing ecosystem cannot pass (#4161).
  for (const [eco, manifest] of Object.entries(MANIFEST)) {
    for (const f of files) {
      if (!manifest.test(path.posix.basename(f)) || (eco === 'npm' && /(^|\/)node_modules\//.test(f))) { continue; }
      const dir = path.posix.dirname(f);
      if (!list.some((e) => e.eco === eco && folder(e) === dir)) { bad.push(f + ' has no ' + eco + ' entry'); }
    }
  }
  return bad;
}
let tracked = [];
try {
  tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 }).split('\n').filter(Boolean);
} catch (e) { console.log('  git ls-files: ' + e.message); }
// The submodule's own files are the fork's, watched there.
tracked = tracked.filter((f) => !/^engine\//.test(f));
yes('D  git lists the tracked files (' + tracked.length + ')', tracked.length > 100);
const dep = entries(read('.github/dependabot.yml'));
yes('D  dependabot.yml has entries to read (' + dep.map((e) => e.eco + ' ' + e.dir).join(', ') + ')', dep.length >= 2);
const depBad = dependabotFaults(dep, tracked);
yes('D  tracked manifests and their update directories match' + (depBad.length ? ' (' + depBad.join('; ') + ')' : ''), depBad.length === 0);
const actions = (dir) => entries('  - package-ecosystem: github-actions\n    directory: ' + dir + '\n');
const workflows = ['.github/workflows/build.yml', '.github/workflows/check.yaml'];
yes('D  the root Actions entry covers both workflow extensions (#4161)',
    workflows.every((f) => dependabotFaults(actions('/'), [f]).length === 0));
yes('D  tracked workflows need an Actions entry even when another ecosystem watches the root',
    dependabotFaults([{ eco: 'npm', dir: '/' }], [...workflows, 'package.json']).length === 1);
yes('D  an Actions entry moved to the workflow folder misses the required root',
    dependabotFaults(actions('/.github/workflows'), workflows).length === 1);
yes('D  nested files and other YAML do not count as workflows',
    dependabotFaults(actions('/'), ['.github/workflows/sub/job.yml', '.github/dependabot.yml']).length === 1);
yes('D  and the reader fails an npm entry with no package.json and a package.json with no entry',
    dependabotFaults([{ eco: 'npm', dir: '/site' }], ['site/server.js', 'voice/package.json']).length === 2);
yes('D  and a pip manifest with no entry for its folder, the linter\'s among them (#4161)',
    dependabotFaults([{ eco: 'pip', dir: '/bot' }], ['bot/requirements.txt', '.github/ruff-requirements.txt']).length === 1);
yes('D  moving a Go module leaves the old directory empty and the new one unwatched (#4161)',
    dependabotFaults([{ eco: 'gomod', dir: '/old' }], ['old/go.sum', 'new/go.mod']).length === 2);
const relay = entryBlocks(read('.github/dependabot.yml')).filter((b) => b.eco === 'gomod' && /^    directory: \/tools\/turn-relay$/m.test(b.text));
yes('D  the relay gets one grouped weekly update away from the other checks',
    relay.length === 1 && /^    schedule:\n      interval: weekly\n      day: thursday\n      time: "15:32"\n      timezone: "Etc\/UTC"$/m.test(relay[0].text) &&
    /^    groups:\n      [a-z-]+:\n        patterns: \["\*"\]$/m.test(relay[0].text) && /^    open-pull-requests-limit: 1$/m.test(relay[0].text));
yes('D  the relay uses its existing Voice label', relay.length === 1 && /^    labels:\n      - "area: Voice"\n(?!      -)/m.test(relay[0].text));
yes('D  the npm lockfiles that ship are named as watched in the fork',
    ['skymp5-server', 'skymp5-client', 'skymp5-front', 'thornswood/engine-changes'].every((w) => read('.github/dependabot.yml').indexOf(w) >= 0));
// Each entry, as its own block of text, from its "- package-ecosystem:" line
// to the next one. Comments are dropped so the file's own words about the
// setting cannot stand in for it.
function entryBlocks(t) {
  const body = code(t);
  const at = [];
  const re = /^  - package-ecosystem: "?([a-z-]+)"?$/gm;
  let m;
  while ((m = re.exec(body))) { at.push({ eco: m[1], start: m.index }); }
  return at.map((e, i) => ({ eco: e.eco, text: body.slice(e.start, i + 1 < at.length ? at[i + 1].start : body.length) }));
}
function rebaseFaults(t) {
  const blocks = entryBlocks(t);
  if (!blocks.length) { return ['has no entries to read']; }
  return blocks.filter((b) => !/^    rebase-strategy: "?disabled"?\s*$/m.test(b.text)).map((b) => b.eco + ' does not set rebase-strategy: disabled');
}
const rbBad = rebaseFaults(read('.github/dependabot.yml'));
yes('D  every entry sets rebase-strategy: disabled, so main moving does not push a new head (#5327)' + (rbBad.length ? ' (' + rbBad.join('; ') + ')' : ''), rbBad.length === 0);
yes('D  and the reader fails an entry with no setting, one with it only in a comment, and one set to auto',
    rebaseFaults('version: 2\nupdates:\n  - package-ecosystem: github-actions\n    directory: /\n' +
      '  - package-ecosystem: pip\n    directory: /bot\n    # rebase-strategy: disabled\n' +
      '  - package-ecosystem: npm\n    directory: /x\n    rebase-strategy: auto\n' +
      '  - package-ecosystem: npm\n    directory: /y\n    rebase-strategy: disabled\n').length === 3);

// ---- E. OpenSSF Scorecard ---------------------------------------------------
function scorecardFaults(text, codeqlText) {
  const t = code(text);
  const bad = [];
  const on = (/\non:\n([\s\S]*?)\n(?=[a-z])/.exec(t) || [])[1] || '';
  if (!/^\s*schedule:/m.test(on)) { bad.push('has no schedule'); }
  if (/^\s*(pull_request|pull_request_target|push):/m.test(on)) { bad.push('runs on a push or a pull request'); }
  if (/self-hosted|thornswood-vps/.test(t)) { bad.push('asks for a self-hosted runner'); }
  if (!/^permissions: \{\}$/m.test(t)) { bad.push('gives the workflow a permission of its own'); }
  if (!/if: github\.repository_id == '1365246621'/.test(t)) { bad.push('is not held to this repository by its id'); }
  if (/id-token|secrets\./.test(t)) { bad.push('holds an OIDC token or a secret'); }
  if (!/publish_results: false/.test(t)) { bad.push('publishes its results outside the repository'); }
  const writes = t.match(/^\s+[a-z-]+: write$/gm) || [];
  if (writes.length !== 1 || !/security-events: write/.test(writes[0])) { bad.push('writes more than the Security tab'); }
  const sarif = (/github\/codeql-action\/upload-sarif@([0-9a-f]{40})/.exec(t) || [])[1];
  const init = (/github\/codeql-action\/init@([0-9a-f]{40})/.exec(codeqlText) || [])[1];
  if (!sarif || sarif !== init) { bad.push('does not upload with CodeQL\'s upload-sarif at codeql.yml\'s SHA'); }
  return bad;
}
const sc = fs.existsSync(path.join(ROOT, '.github/workflows/scorecard.yml')) ? read('.github/workflows/scorecard.yml') : '';
yes('E  .github/workflows/scorecard.yml is there', !!sc);
const scBad = scorecardFaults(sc, read('.github/workflows/codeql.yml'));
yes('E  Scorecard runs weekly on GitHub\'s runner, here only, writing only the Security tab' + (scBad.length ? ' (' + scBad.join('; ') + ')' : ''), scBad.length === 0);
yes('E  and the reader fails one on the VPS that runs on pull requests and publishes',
    scorecardFaults(sc.replace('runs-on: ubuntu-latest', 'runs-on: [self-hosted, thornswood-vps]').replace('  workflow_dispatch:', '  pull_request:').replace('publish_results: false', 'publish_results: true'), read('.github/workflows/codeql.yml')).length === 3);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
