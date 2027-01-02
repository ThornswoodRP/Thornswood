// #3114, prototype: scripts/dev/Affected-Harnesses.js says which gate
// harnesses a change can affect, from each harness's read map, and
// scripts/dev/Trace-HarnessReads.js turns strace's lines into those maps.
// Offline, against a planted map and planted strace lines; nothing runs.
//
// What is held here:
//   1. a harness runs when the change edits, adds or removes a path it read
//      or failed to find, or adds or removes an entry in a folder it listed,
//      names compared without case as a Windows checkout reads them; it is
//      left out when the change touches nothing it read.
//   2. a harness with no map, or one marked always, runs on any change.
//   3. the forcing rules run every harness: a workflow, the scripts that
//      list and run the gate, a test helper that is not a harness, a type
//      change, a change not measured from the map's own commit, or no map.
//   4. the trace parser follows each process's folder through chdir and
//      fork, even when a child's first calls are printed before its
//      parent's clone returns, joins a call strace split in two, counts a
//      folder listing, does not take readlink's answer for a path, and
//      marks a trace blind when an io_uring was set up.
//   5. a map built from a Windows trace (scripts/dev/Trace-Gate-Box.ps1) holds
//      a harness to what it opened on the box, whatever its code says about
//      Windows, and always runs one that asked git, did not pass, or that
//      the box script marked (something else opened the checkout beside it);
//      and runs a harness when a file changes in place in a folder it
//      opened there, since a Windows listing gives each entry's size; or,
//      when the trace saw the directory enumerations, only in a folder it
//      listed, a folder it only opened rerunning it only when the folder
//      itself comes or goes.
//   6. a change measured from a traced tree's listing, as a pull request
//      measures it (pick), is what git diff --name-status gives.
//   7. a change to a build workflow runs the whole gate only when the gate's
//      part of it differs from the traced tree's (#3874): its gate steps,
//      the build jobs' runners and the environment, never its triggers,
//      concurrency, tested jobs, conditions or the steps after the gate; a
//      traced tree with no shape runs the whole gate as before.
//   8. over a content build of other inputs (stale), a harness the map
//      cannot clear is held back when its text names a file the build
//      writes, or a folder the build writes into that git holds nothing in
//      (#6893: test-5191-gamemode-tables.js lists game/gamemode-tables and
//      ran over the old build when a pull request added a table); a folder
//      git holds files in, such as game/data, is not enough. The text is the
//      harness's and that of each code file it requires (test-merchant-role-
//      stage.js names the tables only through tests/gamemode-tables.js);
//      a data file it requires is not read for names.
//      A folder the build writes whole, docs/systems/lists, counts the same
//      way, by its own path or its name in a path.join (#10028:
//      test-4443-profession-counts.js ran over a build with no Wardweaver
//      book and stopped the merge queue). In a file that is not JavaScript
//      the name has to stand on the join's own line: Python ends no
//      statement with a semicolon, so any join above the word counted. Nor
//      does a ', '.join(...) there, which puts no path together.
//      One held back is a content check too, which the release runs.
//      One the map can clear is held back only when it opens a built file
//      and a changed input, or a name came or went beside what it reads: a
//      folder it only listed tells it a file's size and times, which is no
//      read (#10173: test-temp-folder.ps1 was left out of the queue's run of
//      the change that broke it).
//   9. a trace that holds no read of the harness's own file lost its run
//      (#4722: main's map of 30 Nov held six harnesses with no reads at
//      all): a map built from one always runs it, and an entry like that in
//      a map built before is read the same way, so it is a content check,
//      and over a build of other inputs it is held back when its text
//      names the tables.
//  10. the text is also that of test code a harness loads by its path and
//      not by require, and a folder all of build counts when a path.join
//      names it by its own name (#7819: test-server-tick-cost.js lays
//      gamemode-tables beside the gamemode it boots, and
//      test-6869-board-submission-intent.js and
//      test-merchant-roster-runtime.js run another harness's fixture; all
//      three stopped over the older build in the queue). Product code read
//      by its path is not followed: reading the gamemode as text reads no
//      table. Nor is a .ps1 harness's text all it reads: one that runs
//      other test code is held back with it (#10856).
//  11. the traces of the gate's shares are joined into one file (#8060:
//      gate-map.yml traces the gate in shares, since the whole of it left up
//      to 585 harnesses unrun on one runner), and the map built from that
//      file is the map built from every trace in one; a harness traced in
//      two shares, or a share that traced none, writes nothing and says why.
//  12. the merge queue's map (#5961) is its own traces joined to its base
//      map: a harness traced here takes its new entry, one the change from
//      the base's tree cannot reach keeps its base entry, and one reached and
//      not traced here always runs, saying why. A change that reaches the
//      whole gate, untraced harnesses with no Windows base, or traces that
//      are not Windows ones that saw the enumerations make no map; with every
//      harness traced no base is needed.
//  13. a Linux share of the queue's gate traced with eBPF (#8975) joins that
//      map: each of its entries is marked Linux and read by Linux rules (a
//      folder only looked at counts as listed, and a file changed in place
//      reruns no harness that listed its folder, a Linux listing carrying
//      no sizes), the reader's refusals always run, and the queue's map is
//      made from Linux shares' traces alone or with Windows ones, never from
//      strace's.
'use strict';
const path = require('path');
const REPO = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const A = require(path.join(REPO, 'scripts', 'dev', 'Affected-Harnesses.js'));
const T = require(path.join(REPO, 'scripts', 'dev', 'Trace-HarnessReads.js'));

const BASE = 'a'.repeat(40);
const baseFiles = ['game/gamemode.js', 'game/data/food.json', 'docs/a.md', 'scripts/vps/X.ps1',
  'tests/test-food.js', 'tests/test-list.ps1', 'tests/test-win.ps1', 'tests/Windows.ps1', '.github/workflows/build.yml'];
const map = {
  format: 1, commit: BASE, harnesses: {
    'test-food.js': { reads: ['game/data/food.json', 'game/gamemode.js', 'tests/test-food.js', 'package.json'], lists: [] },
    'test-list.ps1': { reads: ['scripts', 'scripts/vps', 'scripts/vps/X.ps1', 'tests/test-list.ps1'], lists: ['scripts', 'scripts/vps'] },
    'test-win.ps1': { always: 'can run another way on Windows' },
  },
};
const gate = ['test-food.js', 'test-list.ps1', 'test-new.js', 'test-win.ps1'];
function pick(changes, o) {
  const head = baseFiles.filter(f => !changes.some(c => c.status === 'D' && c.path === f))
    .concat(changes.filter(c => c.status === 'A').map(c => c.path));
  return A.select(Object.assign({ map: map, gate: gate, base: BASE, changes: changes, baseFiles: baseFiles, headFiles: head }, o || {}));
}
const runs = (r, n) => r.run.indexOf(n) >= 0;

// 1. what a harness read
let r = pick([{ status: 'M', path: 'docs/a.md' }]);
yes('a change nobody read runs only the harnesses with no map or always', !r.full && r.run.join(' ') === 'test-new.js test-win.ps1');
r = pick([{ status: 'M', path: 'game/data/food.json' }]);
yes('a change to a file a harness read runs it', runs(r, 'test-food.js') && !runs(r, 'test-list.ps1'));
r = pick([{ status: 'M', path: 'GAME/Data/Food.json' }]);
yes('names are compared without case', runs(r, 'test-food.js'));
r = pick([{ status: 'A', path: 'package.json' }]);
yes('adding a file a harness looked for and did not find runs it', runs(r, 'test-food.js'));
r = pick([{ status: 'A', path: 'scripts/vps/Y.ps1' }]);
yes('adding a file in a folder a harness listed runs it', runs(r, 'test-list.ps1') && !runs(r, 'test-food.js'));
r = pick([{ status: 'A', path: 'scripts/new/deep/Z.ps1' }]);
yes('adding a folder inside a listed folder runs it', runs(r, 'test-list.ps1'));
r = pick([{ status: 'D', path: 'scripts/vps/X.ps1' }]);
yes('removing a file a harness read runs it', runs(r, 'test-list.ps1'));
r = pick([{ status: 'A', path: 'game/data/new.json' }]);
yes('adding a file beside one read, in a folder nobody listed, runs nothing more', !runs(r, 'test-food.js') && !runs(r, 'test-list.ps1'));
r = pick([{ status: 'M', path: 'tests/test-food.js' }]);
yes('a change to a harness itself runs it, and is not a helper change', !r.full && runs(r, 'test-food.js'));

// 2 and 3. always, unmapped and the forcing rules
yes('a harness the map does not name runs', runs(pick([]), 'test-new.js'));
yes('an always harness runs', runs(pick([]), 'test-win.ps1'));
for (const [what, c] of [
  ['a workflow', { status: 'M', path: '.github/workflows/build.yml' }],
  ['the harness runner', { status: 'M', path: 'scripts/dev/Nightly-Harnesses.ps1' }],
  ['the gate list', { status: 'M', path: 'tests/gate-excluded.txt' }],
  ['a test helper', { status: 'M', path: 'tests/Windows.ps1' }],
  ['a type change', { status: 'T', path: 'docs/a.md' }],
]) {
  r = pick([c]);
  yes(what + ' runs the whole gate', r.full && r.run.length === gate.length);
}
// The runner records forced while Run-Gate.ps1 counted One's offBox runners
// in them for its share of the cores (#4293). The count went with One's
// runners (#9098, #9159): a runner record runs the harnesses that read it.
{
  const forced = (p) => A.FORCE.some(f => f[0].test(p));
  for (const p of ['records/build-runners.json', 'records/pr-build-runners.json', 'records/sign-runners.json']) {
    yes(p + ' no longer runs the whole gate', !forced(p));
  }
  const rg = require('fs').readFileSync(path.join(REPO, 'scripts', 'dev', 'Run-Gate.ps1'), 'utf8');
  yes('  for Run-Gate.ps1 reads no runner record', !/runners\.json|Get-MachineBuilds/.test(rg));
}
r = pick([{ status: 'M', path: '.github/workflows/board-status.yml' }, { status: 'M', path: 'tests/README.md' }]);
yes('another workflow, or the tests README, is a file like any other', !r.full);
yes('a change not measured from the map\'s commit runs the whole gate', pick([], { base: 'b'.repeat(40) }).full);
yes('no map runs the whole gate', pick([], { map: null }).full);

// 4. the trace parser
const P = T.makeParser('/r', []);
[
  '100 openat(AT_FDCWD, "game/a.js", O_RDONLY|O_CLOEXEC) = 3</r/game/a.js>',
  '100 clone(child_stack=NULL, flags=CLONE_CHILD_SETTID|SIGCHLD) = 101',
  '101 chdir("scripts") = 0',
  '101 newfstatat(AT_FDCWD, "x.ps1", 0x7ffd, 0) = -1 ENOENT (No such file or directory)',
  '100 statx(AT_FDCWD, "docs/b.md", AT_STATX_SYNC_AS_STAT, STATX_ALL, 0x1) = 0',
  '100 openat(AT_FDCWD, "tests", O_RDONLY|O_DIRECTORY) = 4</r/tests>',
  '100 getdents64(4</r/tests>, 0x55 /* 3 entries */, 32768) = 80',
  '100 readlink("/proc/self", "100", 1023) = 3',
  '100 openat(5</r/site>, "index.html", O_RDONLY <unfinished ...>',
  '101 openat(AT_FDCWD, "/etc/hosts", O_RDONLY) = 3</etc/hosts>',
  '100 <... openat resumed>) = 6</r/site/index.html>',
  '100 openat(AT_FDCWD, "out/log.txt", O_WRONLY|O_CREAT|O_TRUNC, 0666) = 7</r/out/log.txt>',
  '101 newfstatat(AT_FDCWD, "C:\\\\Thornswood\\\\Game", 0x7ffd, 0) = -1 ENOENT (No such file or directory)',
  '100 io_uring_setup(256, {flags=IORING_SETUP_NO_SQARRAY}) = -1 ENOSYS (Function not implemented) (INJECTED)',
  // a child whose first calls are printed before its parent's clone returns
  '102 chdir("/r/docs") = 0',
  '102 openat(AT_FDCWD, "c.md", O_RDONLY) = 3</r/docs/c.md>',
  '100 vfork() = 102',
  '102 openat(AT_FDCWD, "d.md", O_RDONLY) = 4</r/docs/d.md>',
].forEach(P.line);
P.end();
const k = (p) => [...(P.touched.get(p) || [])].sort().join(',');
yes('a relative open is under the process folder', k('game/a.js') === 'read');
yes('a forked process keeps its own folder after chdir', k('scripts/x.ps1') === 'missing' && !P.touched.has('x.ps1'));
yes('a stat is a stat', k('docs/b.md') === 'stat');
yes('a listing names its folder', k('tests') === 'list,read');
yes('a call strace split in two is joined and read at its folder', k('site/index.html') === 'read');
yes('readlink\'s answer is not a path', !P.touched.has('100'));
yes('a path outside the checkout is not kept', ![...P.touched.keys()].some(p => p.indexOf('etc') >= 0));
yes('a file opened for writing is a write', k('out/log.txt') === 'write');
yes('a child seen before its parent\'s clone returns keeps the folder it moved to', k('docs/c.md') === 'read' && k('docs/d.md') === 'read' && !P.touched.has('c.md'));
yes('a Windows path is kept wherever it was looked for', P.windowsPaths.has('C:\\Thornswood\\Game'));
yes('a refused io_uring leaves the trace trusted', P.blind.length === 0);
const Q = T.makeParser('/r', []);
Q.line('100 io_uring_setup(256, {flags=0}) = 3');
yes('a ring that was set up marks the trace blind', Q.blind.length === 1);

// 5. a map from a Windows trace
const fs = require('fs'), os = require('os'), zlib = require('zlib');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'affected-win-'));
try {
  const line = (o) => JSON.stringify(Object.assign({ platform: 'windows', exit: 0, seconds: 1, skipped: false, execs: ['pwsh.exe'], paths: {} }, o));
  const gz = path.join(dir, 'traces.jsonl.gz');
  fs.writeFileSync(gz, zlib.gzipSync([
    line({ harness: 'test-b.ps1', paths: { 'tests/test-b.ps1': 'read', 'scripts/vps/Vps.ps1': 'read', 'C:\\x': 'read' } }),
    line({ harness: 'test-a.js', skipped: true, paths: { 'tests/test-a.js': 'read' } }),
    line({ harness: 'test-git.ps1', paths: { '.git/objects/pack': 'read', 'tests/test-git.ps1': 'read' } }),
    line({ harness: 'test-red.js', exit: 1, paths: { 'tests/test-red.js': 'read' } }),
    line({ harness: 'test-stray.js', always: 'another process (svchost.exe) opened docs/x.md in the checkout while it ran', paths: { 'tests/test-stray.js': 'read' } }),
  ].join('\n') + '\n'));
  const m = A.build(gz, REPO, 'c'.repeat(40));
  const h = m.harnesses;
  yes('a Windows map names its commit and its tracer', m.commit === 'c'.repeat(40) && /ETW/.test(m.tracer));
  yes('  holds a harness to what it opened, in name order', h['test-b.ps1'] && !h['test-b.ps1'].always && h['test-b.ps1'].reads.join(' ') === 'C:\\x scripts/vps/Vps.ps1 tests/test-b.ps1' && Object.keys(h)[0] === 'test-a.js');
  yes('  a harness that said SKIP on the box is held to what it opened there', h['test-a.js'] && !h['test-a.js'].always);
  yes('  one that asked git always runs', h['test-git.ps1'] && /asks git/.test(h['test-git.ps1'].always));
  yes('  so does one that did not pass when traced', h['test-red.js'] && /did not pass when traced/.test(h['test-red.js'].always));
  yes('  and one the box marked, with the box\'s reason', h['test-stray.js'] && /svchost/.test(h['test-stray.js'].always));
  let threw = '';
  try { A.build(gz, REPO, ''); } catch (e) { threw = e.message; }
  yes('  traces that name no full commit build no map', /no full commit/.test(threw));
  yes('  says it is of Windows', m.platform === 'windows');
  yes('  and, its traces having no word of enumerations, takes every folder opened as listed', m.listings === undefined);
  const gz2 = path.join(dir, 'enum.jsonl.gz');
  fs.writeFileSync(gz2, zlib.gzipSync(line({ harness: 'test-e.ps1', listings: 'enumerated', paths: { 'tests': 'read', 'tests/test-e.ps1': 'read', 'scripts': 'list' } }) + '\n'));
  const m2 = A.build(gz2, REPO, 'c'.repeat(40));
  yes('  a map from traces that saw the enumerations says so, and lists only what was listed', m2.listings === 'enumerated' && m2.harnesses['test-e.ps1'].lists.join(' ') === 'scripts');
  const wm = { format: 1, commit: BASE, platform: 'windows', harnesses: { 'test-list.ps1': map.harnesses['test-list.ps1'], 'test-food.js': map.harnesses['test-food.js'] } };
  const win = (changes) => A.select({ map: wm, gate: ['test-food.js', 'test-list.ps1'], base: BASE, changes: changes, baseFiles: baseFiles, headFiles: baseFiles });
  r = win([{ status: 'M', path: 'scripts/dev/Z.ps1' }]);
  yes('  a file changed in place in a folder it did not open leaves it out', r.run.length === 0);
  baseFiles.push('scripts/vps/W.ps1');
  r = win([{ status: 'M', path: 'scripts/vps/W.ps1' }]);
  yes('  one changed in place in a folder it opened runs it, on Windows', r.run.join(' ') === 'test-list.ps1' && /size and times/.test(r.why['test-list.ps1']));
  yes('  and not on a Linux map, where a listing gives no sizes', !runs(pick([{ status: 'M', path: 'scripts/vps/W.ps1' }]), 'test-list.ps1'));
  // A trace that saw the enumerations: test-open.ps1 opened scripts/vps and
  // never listed it, test-list.ps1 listed it.
  const em = { format: 1, commit: BASE, platform: 'windows', listings: 'enumerated', harnesses: {
    'test-list.ps1': { reads: ['scripts/vps', 'tests/test-list.ps1'], lists: ['scripts/vps'] },
    'test-open.ps1': { reads: ['scripts/vps', 'tests/test-open.ps1'], lists: [] },
  } };
  const en = (changes, files) => A.select({ map: em, gate: ['test-list.ps1', 'test-open.ps1'], base: BASE, changes: changes, baseFiles: baseFiles, headFiles: files || baseFiles });
  r = en([{ status: 'M', path: 'scripts/vps/W.ps1' }]);
  yes('  with the enumerations seen, a file changed in place reruns only the harness that listed its folder', r.run.join(' ') === 'test-list.ps1');
  r = en([{ status: 'A', path: 'scripts/vps/New.ps1' }], baseFiles.concat(['scripts/vps/New.ps1']));
  yes('  and so does an entry added there', r.run.join(' ') === 'test-list.ps1');
  r = en([{ status: 'D', path: 'scripts/vps/X.ps1' }, { status: 'D', path: 'scripts/vps/W.ps1' }], baseFiles.filter(f => !f.startsWith('scripts/vps/')));
  yes('  while the folder itself going reruns the one that only opened it too', r.run.join(' ') === 'test-list.ps1 test-open.ps1');
  baseFiles.pop();
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// 6. a change measured from a tree's listing (pick on a pull request, which
// has the traced commit's listing and not the commit), the way git diff
// --name-status --no-renames measures it.
{
  const tree = (entries) => Buffer.from(entries.map(e => e[0] + ' ' + (e[0] === '160000' ? 'commit' : 'blob') + ' ' + e[1] + '\t' + e[2] + '\0').join(''));
  const b = A.parseTree(tree([['100644', 'a'.repeat(40), 'docs/a.md'], ['100644', 'b'.repeat(40), 'game/x.js'], ['100644', 'c'.repeat(40), 'gone.txt'],
    ['100644', 'd'.repeat(40), 'run.sh'], ['100644', 'e'.repeat(40), 'link'], ['160000', 'f'.repeat(40), 'engine/skymp'], ['100644', '1'.repeat(40), 'same.txt']]));
  const h = A.parseTree(tree([['100644', 'a'.repeat(40), 'docs/a.md'], ['100644', '2'.repeat(40), 'game/x.js'], ['100755', 'd'.repeat(40), 'run.sh'],
    ['120000', 'e'.repeat(40), 'link'], ['160000', '3'.repeat(40), 'engine/skymp'], ['100644', '1'.repeat(40), 'same.txt'], ['100644', '4'.repeat(40), 'new/n.txt']]));
  const c = A.changesBetween(b, h).map(x => x.status + ' ' + x.path).join(', ');
  yes('a listing reads into paths with their mode and object', b.size === 7 && b.get('engine/skymp') === '160000 ' + 'f'.repeat(40));
  yes('the change between two listings is git\'s: a new object or executable bit M, a file become a link T, A and D (' + c + ')',
      c === 'M engine/skymp, M game/x.js, D gone.txt, T link, A new/n.txt, M run.sh');
  let threw = false;
  try { A.parseTree(Buffer.from('not a listing\0')); } catch (e) { threw = true; }
  yes('a listing that is not one is refused, so the whole gate runs', threw);
  yes('a change to Run-Gate.ps1, the gate step\'s script, runs the whole gate', A.select({ map: map, gate: gate, base: BASE, changes: [{ status: 'M', path: 'scripts/dev/Run-Gate.ps1' }], baseFiles: baseFiles, headFiles: baseFiles }).full);
  yes('so does a change to Gate-Map.ps1, which fetches the map off the box (#4009)', A.select({ map: map, gate: gate, base: BASE, changes: [{ status: 'M', path: 'scripts/dev/Gate-Map.ps1' }], baseFiles: baseFiles, headFiles: baseFiles }).full);
}

// 7. the gate's shape in the build workflows (#3874)
{
  const WF = [
    'name: Build check', 'on:', '  push:', '    branches: [main]', 'permissions:', '  contents: read',
    'concurrency:', '  group: build-${{ github.ref }}', '  cancel-in-progress: false', 'jobs:',
    '  tested:', '    runs-on: ubuntu-latest', '    steps:', '      - run: echo look',
    '  gate:', '    name: Gate harnesses (${{ matrix.shard }} of ${{ strategy.job-total }})', '    needs: tested', "    if: ${{ !cancelled() }}",
    '    runs-on: windows-latest', '    timeout-minutes: 60', '    steps:',
    '      - uses: actions/checkout@x # v7', '      # why the checks run', '      - name: Scan', '        run: |', '          .\\scripts\\dev\\Check-Secrets.ps1',
    '      - name: Run the gate harnesses', '        id: gate', '        run: |', '          .\\scripts\\dev\\Run-Gate.ps1 -Throttle 6',
    '      - name: Lint', '        run: echo lint', '      - name: Write down the tree', '        run: echo note',
    '  gate-linux:', '    name: Gate harnesses on Linux', '    needs: tested', '    runs-on: ubuntu-latest', '    steps:',
    '      - uses: actions/checkout@x # v7', '      - name: Set up Node', '        run: echo node 22',
    '      - name: Run the gate harnesses', '        id: gate', '        run: |', '          pwsh ./scripts/dev/Run-Gate.ps1 -Throttle 4 -Linux',
    '      - name: Keep the report', '        run: echo keep', ''].join('\n');
  const PR = WF.replace('name: Build check', 'name: Build check (pull requests)');
  const sh = (a, b) => A.gateShape([a, b === undefined ? PR : b]);
  const base = sh(WF);
  yes('the two build workflows have a gate shape', /^[0-9a-f]{64}$/.test(base || ''));
  yes('  the same in CRLF', sh(WF.split('\n').join('\r\n')) === base);
  for (const [what, text] of [
    ['a comment', WF.replace('      # why the checks run', '      # why the checks run, and when')],
    ['the triggers', WF.replace('    branches: [main]', '    branches: [main, dev]')],
    ['the concurrency', WF.replace('cancel-in-progress: false', 'cancel-in-progress: true')],
    ['the tested job', WF.replace('      - run: echo look', '      - run: echo look again')],
    ['the gate job\'s condition and needs', WF.replace("    if: ${{ !cancelled() }}", "    if: ${{ !cancelled() && 1 }}").replace('    needs: tested\n', '    needs: [tested, other]\n')],
    ['a step after the gate', WF.replace('        run: echo note', '        if: runner.environment == \'github-hosted\'\n        run: echo note')],
    ['a new job beside the gate job', WF.replace('  gate:\n', '  launcher:\n    runs-on: windows-latest\n  gate:\n')],
    ['a step after the Linux shares\' gate step (#5674)', WF.replace('        run: echo keep', '        run: echo keep it all')],
  ]) { yes('  a change to ' + what + ' keeps it', sh(text) === base); }
  for (const [what, text] of [
    ['the gate step', WF.replace('-Throttle 6', '-Throttle 4')],
    ['a step before the gate', WF.replace('Check-Secrets.ps1', 'Check-Secrets.ps1 -Binary')],
    ['a new step before the gate', WF.replace('      - name: Run the gate harnesses', '      - name: Plant\n        run: echo x > game/x.js\n      - name: Run the gate harnesses')],
    ['the gate job\'s runner', WF.replace('runs-on: windows-latest', 'runs-on: windows-2025')],
    ['the permissions', WF.replace('  contents: read', '  contents: read\n  actions: read')],
    ['an env for every job', WF.replace('concurrency:', 'env:\n  X: 1\nconcurrency:')],
    ['the Linux shares\' gate step (#5674)', WF.replace('-Throttle 4 -Linux', '-Throttle 2 -Linux')],
    ['a step before the Linux shares\' gate step', WF.replace('echo node 22', 'echo node 24')],
    ['the Linux shares\' runner', WF.replace('    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@x # v7\n      - name: Set up Node', '    runs-on: ubuntu-24.04-arm\n    steps:\n      - uses: actions/checkout@x # v7\n      - name: Set up Node')],
  ]) { yes('  a change to ' + what + ' changes it', sh(text) !== base); }
  yes('  so does one to the pull request workflow alone', sh(WF, PR.replace('-Throttle 6', '-Throttle 5')) !== base);
  yes('  a workflow with no gate step has none', sh(WF.split('        id: gate\n').join('')) === null && sh(WF, null) === null);
  yes('  nor one whose Windows or Linux gate job has lost its gate step (#5674)', sh(WF.replace('        id: gate\n', '')) === null && sh(WF.replace(/(  gate-linux:[\s\S]*?)        id: gate\n/, '$1')) === null);

  const files = baseFiles.concat(['tests/test-1306-pr-workflow.js']);
  const m2 = JSON.parse(JSON.stringify(map));
  m2.harnesses['test-1306-pr-workflow.js'] = { reads: ['.github/workflows/build.yml', 'tests/test-1306-pr-workflow.js'], lists: [] };
  const g2 = gate.concat(['test-1306-pr-workflow.js']);
  const sel = (shape) => A.select({ map: m2, gate: g2, base: BASE, changes: [{ status: 'M', path: '.github/workflows/build.yml' }], baseFiles: files, headFiles: files, shape: shape });
  r = sel({ base: base, head: base });
  yes('a build.yml change outside the gate\'s part runs only what reads it', !r.full && r.run.indexOf('test-1306-pr-workflow.js') >= 0 && r.run.indexOf('test-food.js') < 0 && r.notes.length === 1);
  yes('one inside it runs the whole gate', sel({ base: base, head: sh(WF.replace('-Throttle 6', '-Throttle 4')) }).full);
  yes('so does any, measured from a traced tree with no shape', sel({ base: null, head: base }).full && sel(undefined).full);
  yes('and an added or removed build workflow, whatever the shapes', A.select({ map: m2, gate: g2, base: BASE, changes: [{ status: 'D', path: '.github/workflows/build-pr.yml' }], baseFiles: files, headFiles: files, shape: { base: base, head: base } }).full);

  const listing = Buffer.from('100644 blob ' + 'a'.repeat(40) + '\tdocs/a.md\0');
  const withShape = A.readTreeFile(Buffer.concat([Buffer.from('#gate-shape ' + base + '\0'), listing]));
  yes('a tree file carries the shape before its listing', withShape.shape === base && withShape.tree.get('docs/a.md') === '100644 ' + 'a'.repeat(40));
  const old = A.readTreeFile(listing);
  yes('  and one written before it reads with none', old.shape === null && old.tree.size === 1);
  let threw = false;
  try { A.readTreeFile(Buffer.concat([Buffer.from('#gate-shape nope\0'), listing])); } catch (e) { threw = true; }
  yes('  a header that is not a shape is refused, so the whole gate runs', threw);
  const gm = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'gate-map.yml'), 'utf8');
  yes('gate-map.yml writes the traced tree with the tree command, which carries the shape', /node scripts\/dev\/Affected-Harnesses\.js tree HEAD /.test(gm));
  yes('the repository\'s own two build workflows have a shape', A.gateShape(A.WORKFLOWS.map(f => fs.readFileSync(path.join(REPO, f), 'utf8'))) !== null);
}

// ---- platforms (#5293): which harnesses Linux runs as fully as Windows ----
{
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'platforms-'));
  try {
    const end = (name, code, skips, passes) => JSON.stringify({ name: name, end: '2026-11-01T00:00:00Z', code: code, secs: 1, skipped: !!(skips && skips.length), skips: skips, passes: passes });
    const start = name => JSON.stringify({ name: name, pid: 42, start: '2026-11-01T00:00:00Z' });
    const win = [start('test-a.js'), end('test-a.js', 0, [], 5), end('test-b.ps1', 0, [], 3), end('test-c.ps1', 0, ['SKIP  no box here'], 4),
      end('test-d.js', 1, [], 2), end('test-e.js', 0, [], 2), end('test-f.js', 0, [], 6), end('test-g.js', 0, undefined, 1), end('test-h.js', 0, [], 1)];
    const lin = [start('test-a.js'), end('test-a.js', 0, [], 5), end('test-b.ps1', 0, ['SKIP  needs Windows PowerShell 5.1'], 2), end('test-c.ps1', 0, ['SKIP  no box here'], 4),
      end('test-d.js', 0, [], 2), end('test-e.js', 2, [], 1), end('test-f.js', 0, [], 4), end('test-g.js', 0, [], 1), end('test-i.js', 0, [], 1)];
    const wf = path.join(dir, 'w.jsonl'), lf = path.join(dir, 'l.jsonl');
    fs.writeFileSync(wf, win.join('\n') + '\n'); fs.writeFileSync(lf, lin.join('\n') + '\n');
    const p = A.platforms(wf, lf, 'c'.repeat(40));
    const h = p.harnesses;
    yes('platforms: one that passed on both with the same lines runs on Linux', h['test-a.js'].linux === true);
    yes('  as does one whose SKIP lines on Linux it said on Windows too', h['test-c.ps1'].linux === true);
    yes('  not one that skips on Linux what it ran on Windows: ' + h['test-b.ps1'].why, h['test-b.ps1'].linux === false && /says on Linux what it does not on Windows: SKIP  needs Windows PowerShell 5\.1/.test(h['test-b.ps1'].why));
    yes('  nor one that failed on Windows that night: ' + h['test-d.js'].why, h['test-d.js'].linux === false && /did not pass on Windows/.test(h['test-d.js'].why));
    yes('  nor one that failed on Linux: ' + h['test-e.js'].why, h['test-e.js'].linux === false && /did not pass on Linux \(exit 2\)/.test(h['test-e.js'].why));
    yes('  nor one that passed fewer checks on Linux, saying no SKIP: ' + h['test-f.js'].why, h['test-f.js'].linux === false && /passed 4 checks on Linux and 6 on Windows/.test(h['test-f.js'].why));
    yes('  nor one whose run did not list its SKIP lines', h['test-g.js'].linux === false && /did not say which SKIP lines/.test(h['test-g.js'].why));
    yes('  nor one in only one of the runs', h['test-h.js'].linux === false && /did not run on Linux/.test(h['test-h.js'].why) && h['test-i.js'].linux === false && /did not run on Windows/.test(h['test-i.js'].why));
    yes('  and it counts them and names the commit', p.format === 1 && p.commit === 'c'.repeat(40) && p.linux === 2 && p.windows === 7);
    // #10718: a verdict is about the file it was measured on.
    const was = new Map([['tests/test-a.js', '100644 1'], ['tests/test-b.ps1', '100644 2'], ['tests/test-c.ps1', '100644 3']]);
    const same = A.heldPlatforms(p, was, was);
    yes('  every verdict stands for a tree with the same harness files', same.changed.length === 0 && same.platforms.linux === 2 && same.platforms.harnesses['test-a.js'].linux === true);
    const edited = A.heldPlatforms(p, was, new Map([...was, ['tests/test-a.js', '100644 9'], ['tests/test-b.ps1', '100644 9']]));
    yes('  one whose own file changed goes to Windows, and the others keep theirs', edited.changed.join(' ') === 'test-a.js' && edited.platforms.harnesses['test-a.js'].linux === false &&
        /its file is not the one its Linux run was measured on/.test(edited.platforms.harnesses['test-a.js'].why) && edited.platforms.harnesses['test-c.ps1'].linux === true && edited.platforms.linux === 1 && edited.platforms.windows === 8);
    yes('  one that stays on Windows anyway keeps its own reason', edited.platforms.harnesses['test-b.ps1'].why === h['test-b.ps1'].why);
    yes('  and one whose file the measured tree does not hold has no verdict', A.heldPlatforms(p, new Map(), was).platforms.linux === 0);
    const product = { commit: 'c'.repeat(40), harnesses: { 'game/tests/test-x.js': { linux: true } } };
    yes('  a harness in a product\'s tests folder is found by its own path', A.heldPlatforms(product, new Map([['game/tests/test-x.js', '100644 1']]), new Map([['game/tests/test-x.js', '100644 1']])).platforms.linux === 1);
    // #11156: a harness's own case files, in a folder no other test code
    // names, are held as its own file is. #11147 changed TurnPermissionCases.cs
    // for a loss on Windows, and its harness ran on Linux only.
    const texts = {
      'launcher/tests/test-turn.ps1': ". (Join-Path $PSScriptRoot '../../tests/Launcher-Csc.ps1')\n$driver=Join-Path $PSScriptRoot 'turn/TurnCases.cs'\n",
      'launcher/tests/test-other.ps1': "<#\n  Not launcher\\tests\\turn\\TurnCases.cs.\n#>\n# nor 'turn/TurnCases.cs'\n. (Join-Path $PSScriptRoot '../../tests/Launcher-Csc.ps1')\n$p = Join-Path 'window' 'W.csproj'\n",
      'launcher/tests/test-window.ps1': "$p = Join-Path $PSScriptRoot (Join-Path 'window' 'W.csproj')\n",
      'tests/test-made.js': "/*\n  Reads 'voice/A.cs' no more.\n*/\n// 'voice/A.cs'\nconst F = path.join(__dirname, 'fixtures', '2791');\n",
      'tests/test-voice.js': "const VL = require('./voice');\nconst L = 'fixtures/loose.json';\n",
      'tests/voice.js': "const own = path.join(__dirname, 'voice');\n",
      'tests/Launcher-Csc.ps1': "$csc = 'x'\n",
    };
    const cp = { harnesses: {} };
    for (const f of Object.keys(texts)) { if (/\/test-/.test(f)) { cp.harnesses[f.replace(/^tests\//, '')] = { linux: true, skips: [] }; } }
    const caseTree = new Map(Object.keys(texts).concat('launcher/tests/turn/TurnCases.cs', 'launcher/tests/window/W.csproj', 'tests/fixtures/2791/deep/made.py', 'tests/fixtures/loose.json', 'tests/voice/A.cs', 'docs/turn/a.md').map(f => [f, '100644 1']));
    const textOf = f => texts[f] || '';
    const caseHeld = (change) => A.heldPlatforms(cp, caseTree, new Map([...caseTree, ...change]), textOf);
    // An earlier run never opened a case added since, and may not have
    // listed the folder. Dropping its Linux verdict alone would skip it.
    const unseen = 'launcher/tests/turn/More.cs';
    const seen = Object.fromEntries(Object.keys(cp.harnesses).map(n => [n, { reads: [n.includes('/') ? n : 'tests/' + n], lists: [] }]));
    const changed = A.select({ map: { format: 1, commit: BASE, harnesses: seen }, gate: Object.keys(seen), base: BASE,
      changes: [{ status: 'A', path: unseen }], baseFiles: [...caseTree.keys()], headFiles: [...caseTree.keys(), unseen], textOf });
    yes('  an added case selects only its owner even before a trace lists it', changed.run.join(' ') === 'launcher/tests/test-turn.ps1');
    const turn = caseHeld([['launcher/tests/turn/TurnCases.cs', '100644 9']]);
    yes('  a change to a case file only one harness names sends that one to Windows, and no other (#11156)', turn.changed.join(' ') === 'launcher/tests/test-turn.ps1' && turn.platforms.linux === 4);
    yes('    and says which file: ' + turn.platforms.harnesses['launcher/tests/test-turn.ps1'].why, /its case file launcher\/tests\/turn\/TurnCases\.cs is not the one its Linux run was measured on/.test(turn.platforms.harnesses['launcher/tests/test-turn.ps1'].why));
    yes('    so does one added there, and one removed', caseHeld([['launcher/tests/turn/More.cs', '100644 9']]).changed.length === 1 &&
        A.heldPlatforms(cp, caseTree, new Map([...caseTree].filter(x => x[0] !== 'launcher/tests/turn/TurnCases.cs')), textOf).changed.join(' ') === 'launcher/tests/test-turn.ps1');
    yes('    a folder named in parts, and one under it, count the same', caseHeld([['tests/fixtures/2791/deep/made.py', '100644 9']]).changed.join(' ') === 'test-made.js');
    yes('  a change to tests/Launcher-Csc.ps1 sends none of the harnesses that share it', caseHeld([['tests/Launcher-Csc.ps1', '100644 9']]).changed.length === 0);
    yes('  nor does one in a folder two harnesses name, or a helper does', caseHeld([['launcher/tests/window/W.csproj', '100644 9'], ['tests/voice/A.cs', '100644 9']]).changed.length === 0);
    yes('  nor one two name the folder of, one nothing names, or one outside the tests folders', caseHeld([['tests/fixtures/loose.json', '100644 9'], ['tests/nobody/a.cs', '100644 9'], ['docs/turn/a.md', '100644 9']]).changed.length === 0);
    texts['game/tests/test-turn.js'] = "const cases = './turn/OtherCases.js';";
    caseTree.set('game/tests/test-turn.js', '100644 1');
    cp.harnesses['game/tests/test-turn.js'] = { linux: true, skips: [] };
    yes('  a different product can have its own folder of the same name', caseHeld([['launcher/tests/turn/TurnCases.cs', '100644 9']]).changed.join(' ') === 'launcher/tests/test-turn.ps1' &&
        caseHeld([['game/tests/turn/OtherCases.js', '100644 9']]).changed.join(' ') === 'game/tests/test-turn.js');
    texts['game/tests/test-turn.js'] += "\nconst shared = '../../launcher/tests/turn/TurnCases.cs';";
    yes('  a relative path from the other product into that folder makes it shared', caseHeld([['launcher/tests/turn/TurnCases.cs', '100644 9']]).changed.length === 0);
    texts['launcher/tests/test-other.ps1'] += "\n$f = Join-Path (Join-Path $repo 'tests') 'fixtures\\alpha'\n";
    yes('  a test can name a repository fixture from another folder', caseHeld([['tests/fixtures/alpha/new.py', '100644 9']]).changed.join(' ') === 'launcher/tests/test-other.ps1');
    texts['tests/test-fixture.py'] = "F = module('fixture', 'tests', 'fixtures', 'alpha', 'new.py')";
    caseTree.set('tests/test-fixture.py', '100644 1');
    yes('  the Python fixture loader shares the same case folder', caseHeld([['tests/fixtures/alpha/new.py', '100644 9']]).changed.length === 0);
    // Use the actual two drivers and their common helper. Reading the whole
    // test tree here would make the map select this test on every test edit.
    const real = 'launcher/tests/test-turn-permission-refresh.ps1', other = 'launcher/tests/test-default-endpoints.ps1';
    const caseFile = real.replace(/test-([^/]+)\.ps1$/, '$1/TurnPermissionCases.cs');
    const here = new Map([real, other, caseFile, 'tests/Launcher-Csc.ps1'].map(f => [f, '100644 1']));
    const rp = { harnesses: { [real]: { linux: true }, [other]: { linux: true } } };
    const realHeld = f => A.heldPlatforms(rp, here, new Map([...here, [f, '100644 9']])).changed;
    yes('  here, TurnPermissionCases.cs sends its harness to Windows', realHeld(caseFile).join(' ') === real);
    yes('  here, tests/Launcher-Csc.ps1 sends neither harness to Windows', realHeld('tests/Launcher-Csc.ps1').length === 0);
    // #10734: a changed helper. The harnesses that can load it stay on Linux
    // and are held to the SKIP lines their verdict was measured with.
    yes('  a verdict keeps the SKIP lines it was measured with', JSON.stringify(h['test-c.ps1'].skips) === '["SKIP  no box here"]' && JSON.stringify(h['test-a.js'].skips) === '[]');
    const hp = { harnesses: { 'test-loads.js': { linux: true, skips: ['SKIP  x'] }, 'test-not.js': { linux: true, skips: [] }, 'test-always.js': { linux: true, skips: [] }, 'test-new.js': { linux: true, skips: [] }, 'test-old.js': { linux: true }, 'test-win.js': { linux: false, why: 'x' } } };
    const hm = { harnesses: { 'test-loads.js': { reads: ['tests/test-loads.js', 'tests/Helper.js'] }, 'test-not.js': { reads: ['tests/test-not.js'] }, 'test-always.js': { always: 'asks git' }, 'test-old.js': { reads: ['tests/test-old.js', 'tests/Helper.js'] }, 'test-win.js': { reads: ['tests/test-win.js', 'tests/Helper.js'] } } };
    const t0 = new Map([['tests/Helper.js', '100644 1'], ['tests/test-not.js', '100644 2'], ['docs/a.md', '100644 3']]);
    const ms = A.measuredSkips(hp, hm, t0, new Map([...t0, ['tests/Helper.js', '100644 9']]));
    yes('  a changed helper holds the harnesses that load it, always run or are not in the map, and no other', JSON.stringify(ms.skips) === '{"test-loads.js":["SKIP  x"],"test-always.js":[],"test-new.js":[]}');
    yes('  and names one whose lines were not kept, to run on Windows', ms.unknown.join(' ') === 'test-old.js');
    const none = A.measuredSkips(hp, hm, t0, new Map([...t0, ['tests/test-not.js', '100644 9'], ['docs/a.md', '100644 9']]));
    yes('  a change to no helper holds none', none.helpers === 0 && Object.keys(none.skips).length === 0 && none.unknown.length === 0);
    const noCount = [end('test-a.js', 0, [], undefined)];
    fs.writeFileSync(lf, noCount.join('\n') + '\n');
    yes('  a run from before the passing lines were counted keeps it on Windows', A.platforms(wf, lf, '').harnesses['test-a.js'].linux === false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// 8. the content checks over a build of other inputs (#6893)
{
  const tables = 'game/tests/test-5191-gamemode-tables.js';
  const other = 'game/tests/test-1374-letters.js'; // names game/data, and no file the build below writes
  const cmap = { format: 1, commit: BASE, harnesses: {} };
  cmap.harnesses[tables] = { always: 'asks git about the tree' };
  cmap.harnesses[other] = { always: 'asks git about the tree' };
  const tree = (o) => new Map(Object.entries(Object.assign({ 'game/gamemode.js': '100644 1', 'game/data/food.json': '100644 2', 'scripts/dev/Build-X.py': '100644 3' }, o || {})));
  const base = tree(), head = tree({ 'scripts/dev/Build-X.py': '100644 4' });
  const r = A.staleChecks(cmap, [tables, other], base, head, ['game/gamemode-tables/NEW_TABLE.json', 'game/data/food.json'], ['scripts/dev']);
  yes('a harness that names a folder all of build is held back over a build of other inputs (' + (r.why[tables] || 'not held') + ')',
      r.run.indexOf(tables) >= 0 && /names game\/gamemode-tables, which the build writes/.test(r.why[tables]));
  yes('  one that names only a folder git holds files in is not (' + (r.why[other] || 'not held') + ')', r.run.indexOf(other) < 0);
  fs.mkdirSync(path.join(REPO, 'temp'), { recursive: true });
  const tmp = fs.mkdtempSync(path.join(REPO, 'temp', '3114-'));
  try {
    const rel = path.relative(REPO, tmp).split(path.sep).join('/');
    fs.writeFileSync(path.join(tmp, 'tables.js'), "module.exports = require('path').join(__dirname, 'game/gamemode-tables');\n");
    fs.writeFileSync(path.join(tmp, 'rows.json'), '{"where": "game/gamemode-tables"}\n');
    fs.writeFileSync(path.join(tmp, 'test-through.js'), "const dir = require('./tables');\n");
    fs.writeFileSync(path.join(tmp, 'test-data.js'), "const rows = require('./rows.json');\n");
    const through = rel + '/test-through.js', data = rel + '/test-data.js';
    cmap.harnesses[through] = { always: 'did not pass when traced (exit 1)' };
    cmap.harnesses[data] = { always: 'did not pass when traced (exit 1)' };
    const req = A.staleChecks(cmap, [through, data], base, head, ['game/gamemode-tables/NEW_TABLE.json'], ['scripts/dev']);
    yes('  one whose required code names that folder is held back too (' + (req.why[through] || 'not held') + ')',
        req.run.indexOf(through) >= 0 && new RegExp('names game/gamemode-tables through ' + rel + '/tables\\.js').test(req.why[through]));
    yes('  one that requires only a data file naming it is not', req.run.indexOf(data) < 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  // #7244: these three load the gamemode through joined(). A table added
  // since the last content build is read even by an unrelated perks test.
  const joined = ['game/tests/test-1385-perks.js', 'game/tests/test-513-world-stage.js', 'game/tests/test-1398-weaver.js'];
  for (const file of joined) { cmap.harnesses[file] = { always: 'did not pass when traced (exit 1)' }; }
  const output = ['game/gamemode-tables/STATIONS_THE_SERVER_STANDS.json'];
  const stale = A.staleChecks(cmap, joined.concat(other), base, head, output, ['scripts/dev']);
  const fresh = A.contentChecks(cmap, joined.concat(other), [...head.keys()], output);
  for (const file of joined) {
    yes(file + ' is left for the release when a table is missing through joined()',
      stale.run.includes(file) && stale.why[file].includes('through tests/gamemode-tables.js') && fresh.run.includes(file));
  }
  yes('the older build can still judge the letters check', !stale.run.includes(other));
  // #11037: the gate map predates the charcoal check's return to the
  // gate. Its joined() reads HOLD_PLACE even before it reads the fuel.
  const smith = 'game/tests/test-smith-charcoal.js';
  const withHold = output.concat('game/gamemode-tables/HOLD_PLACE.json');
  const older = A.staleChecks(cmap, [smith], base, head, withHold, ['scripts/dev'], output);
  yes('the nightly leaves charcoal unjudged over the older build even before its first trace',
      older.run.includes(smith) && older.why[smith].includes('through tests/gamemode-tables.js'));
  yes('the matching build runs and judges charcoal',
      A.contentChecks(cmap, [smith], [...head.keys()], withHold).run.includes(smith) &&
      !A.staleChecks(cmap, [smith], head, head, withHold, ['scripts/dev'], withHold).run.includes(smith));
  // A folder the chain writes whole names no file of its own (#10028).
  const books = 'tests/test-4443-profession-counts.js';
  cmap.harnesses[books] = { always: 'did not pass when traced (exit 1)' };
  const whole = A.staleChecks(cmap, [books, other], base, head, ['docs/systems/lists'], ['scripts/dev']);
  yes('a harness that joins a folder the build writes whole to a path is held back too (' + (whole.why[books] || 'not held') + ')',
      whole.run.indexOf(books) >= 0 && /names lists in a path, which the build writes/.test(whole.why[books]));
  yes('  and it is a content check, so the release runs it', A.contentChecks(cmap, [books, other], [...head.keys()], ['docs/systems/lists']).run.indexOf(books) >= 0);
  yes('  one that names no such folder is not', whole.run.indexOf(other) < 0);
  // The trace saw yesterday's books. A new page can link a new one
  // without changing any of the files that made those books (#10068).
  const lists = 'docs/systems/lists', page = 'docs/systems/professions/wardweaver.md';
  const traced = { format: 1, commit: BASE, harnesses: {} };
  traced.harnesses[books] = { seconds: 1, reads: [books, lists + '/cook.md'], lists: [] };
  traced.harnesses[other] = { seconds: 1, reads: [other, lists + '-old/cook.md'], lists: [] };
  const linked = tree({ 'scripts/dev/Build-X.py': '100644 4', [page]: '100644 6' });
  const link = A.staleChecks(traced, [books, other], base, linked, [lists], ['scripts/dev'], [lists]);
  yes('a passing check that read a generated book waits when a page can link a new one (' + (link.why[books] || 'not held') + ')',
      link.run.includes(books) && link.why[books].includes(lists));
  yes('  a similarly named neighbour stays in the gate', !link.run.includes(other));
  yes('  the release runs that passing check over its own books', A.contentChecks(traced, [books], [...linked.keys()], [lists]).run.includes(books));
  yes('  a page change alone can still use books built from the same inputs',
      !A.staleChecks(traced, [books], base, linked, [lists], ['scripts/mods'], [lists]).run.includes(books));
  const held = A.staleChecks(cmap, [books], tree({ 'docs/systems/lists/a.md': '100644 5' }), tree({ 'scripts/dev/Build-X.py': '100644 4', 'docs/systems/lists/a.md': '100644 5' }), ['docs/systems/lists'], ['scripts/dev']);
  yes('  nor is it when git holds files in that folder', held.run.indexOf(books) < 0);
  const says = ['tests/test-9531-movie-actions.py', 'bot/tests/test-testing-channels.py'];
  for (const n of says) { cmap.harnesses[n] = { always: 'did not pass when traced (exit 1)' }; }
  yes('  nor is a Python one that has the word below a join, or joins it into a line of text', A.staleChecks(cmap, says, base, head, ['docs/systems/lists'], ['scripts/dev']).run.length === 0);
  const same = A.staleChecks(cmap, [tables], base, base, ['game/gamemode-tables/NEW_TABLE.json'], ['scripts/dev']);
  yes('  and with no input changed nothing is held', same.run.length === 0 && same.changed === 0);
  // A traced harness that lists the tables' folder, as every scenario that
  // boots the gamemode does, over a build whose chain wrote one table fewer
  // (#8984: CLIMATE_CELLS.json was not there and the gamemode would not load).
  const boots = 'game/tests/test-scenario-boots.js', plain = 'game/tests/test-scenario-plain.js';
  const tmap = { format: 1, commit: BASE, harnesses: {} };
  tmap.harnesses[boots] = { seconds: 1, reads: [boots, 'game/gamemode.js', 'game/gamemode-tables', 'game/gamemode-tables/DATA.json'], lists: ['game/gamemode-tables'] };
  tmap.harnesses[plain] = { seconds: 1, reads: [plain, 'game/data/food.json'], lists: [] };
  const built = ['game/gamemode-tables/DATA.json', 'game/data/food.json'];
  const more = built.concat(['game/gamemode-tables/NEW_TABLE.json']);
  const added = A.staleChecks(tmap, [boots, plain], base, head, more, ['scripts/dev'], built);
  yes('a traced harness that lists the tables is held back when the change adds a table the build has not got (' + (added.why[boots] || 'not held') + ')',
      added.run.indexOf(boots) >= 0 && /this change adds game\/gamemode-tables\/NEW_TABLE\.json beside it, which the build has not got/.test(added.why[boots]));
  yes('  one that reads no table is not', added.run.indexOf(plain) < 0);
  const kept = A.staleChecks(tmap, [boots, plain], base, head, built, ['scripts/dev'], built);
  yes('  nor is it when both chains write the same tables', kept.run.indexOf(boots) < 0);
  const fewer = A.staleChecks(tmap, [boots, plain], base, head, built, ['scripts/dev'], more);
  yes('  and it is when the change stops writing one the build still has', fewer.run.indexOf(boots) >= 0);
  const lister = 'game/tests/test-scenario-lister.js';
  tmap.harnesses[lister] = { seconds: 1, reads: [lister, 'game/data', 'game/data/food.json'], lists: ['game/data'] };
  const beside = A.staleChecks(tmap, [plain, lister], base, head, built.concat(['game/data/new-cells.json']), ['scripts/dev'], built);
  yes('  in a folder git holds files in, a read of another file there is not held back by a new one', beside.run.indexOf(plain) < 0);
  yes('  but a listing of that folder is (' + (beside.why[lister] || 'not held') + ')', beside.run.indexOf(lister) >= 0);
  // A folder listed on Windows gives the size and times of each file in it,
  // which is no read of the file (#10173: test-temp-folder.ps1).
  const fix = 'tests/fixtures/built-records.json', ops = 'tests/test-ops-folder.ps1', holds = 'tests/test-holds-table.js', names = 'tests/test-names.js', source = 'tests/test-source.js';
  const wmap = { format: 1, commit: BASE, platform: 'windows', listings: 'enumerated', harnesses: {} };
  wmap.harnesses[ops] = { seconds: 1, reads: [ops, 'scripts/dev', 'scripts/ops', 'tests/fixtures'], lists: ['scripts/dev', 'scripts/ops', 'tests/fixtures'] };
  wmap.harnesses[holds] = { seconds: 1, reads: [holds, 'scripts/dev/Build-X.py', fix], lists: [] };
  wmap.harnesses[names] = { seconds: 1, reads: [names, fix, 'scripts/dev'], lists: ['scripts/dev'] };
  wmap.harnesses[source] = { seconds: 1, reads: [source, 'scripts/dev/Build-X.py', 'tests/fixtures'], lists: ['tests/fixtures'] };
  const wall = [ops, holds, names, source];
  const listed = A.staleChecks(wmap, wall, base, head, [fix], ['scripts/dev'], [fix]);
  yes('a harness that only listed the folder of a built file, and the folder of a changed input, runs over a build of other inputs (' + (listed.why[ops] || 'not held') + ')', listed.run.indexOf(ops) < 0);
  yes('  as does one that opens the built file and only lists the inputs, and one that opens the input and only lists the built file\'s folder',
      listed.run.indexOf(names) < 0 && listed.run.indexOf(source) < 0);
  yes('  one that opens both is held back (' + (listed.why[holds] || 'not held') + ')', listed.run.indexOf(holds) >= 0);
  yes('  and the release still runs all four over its own build, where a listing counts',
      A.contentChecks(wmap, wall, [...head.keys(), fix], [fix]).run.length === 4);
  const newer = tree({ 'scripts/dev/Build-X.py': '100644 4', 'scripts/dev/Build-Y.py': '100644 5' });
  const grown = A.staleChecks(wmap, wall, base, newer, [fix], ['scripts/dev'], [fix]);
  yes('  an input added to the folder it lists is a new name, so one that opens the built file is held back (' + (grown.why[names] || 'not held') + ')', grown.run.indexOf(names) >= 0 && grown.run.indexOf(ops) < 0);
  const tabled = A.staleChecks(wmap, wall, base, head, [fix, 'tests/fixtures/new-records.json'], ['scripts/dev'], [fix]);
  yes('  and a built file the change adds to the folder it lists holds it back (' + (tabled.why[ops] || 'not held') + ')', tabled.run.indexOf(ops) >= 0);
  // A change to the load order leaves every table a game step builds of the
  // old plugins, and a harness holding the gamemode to one of them reads no
  // input itself (#9569: revision 7 took 36 plugins out, and the gamemode's
  // crops were held to the old harvests.json, which still had theirs).
  const produce = 'game/tests/test-produce.js', quiet = 'game/tests/test-quiet.js', beside2 = 'game/tests/test-other-table.js';
  const harvests = 'game/data/harvests.json', ts = 'game/gamemode/scripted-activators.ts', dropped = 'records/collection-dropped.json';
  const omap = { format: 1, commit: BASE, platform: 'windows', listings: 'enumerated', harnesses: {} };
  omap.harnesses[produce] = { seconds: 1, reads: [produce, harvests, ts], lists: [] };
  omap.harnesses[quiet] = { seconds: 1, reads: [quiet, harvests], lists: [] };
  omap.harnesses[beside2] = { seconds: 1, reads: [other, 'game/data/doors.json', ts], lists: [] };
  const otree = (o) => new Map(Object.entries(Object.assign({ [ts]: '100644 1', [dropped]: '100644 2' }, o || {})));
  const obase = otree(), ohead = otree({ [ts]: '100644 3', [dropped]: '100644 4' });
  const owrites = [harvests, 'game/data/doors.json'], oall = [produce, quiet, beside2];
  const before = A.staleChecks(omap, oall, obase, ohead, owrites, ['records']);
  yes('without the stale tables a harness that holds a changed gamemode part to a table of the old load order runs (as on 28 Dec)', before.run.indexOf(produce) < 0);
  const order = A.staleChecks(omap, oall, obase, ohead, owrites, ['records'], undefined, [harvests]);
  yes('  with them it is held back, saying why (' + (order.why[produce] || 'not held') + ')',
      order.run.indexOf(produce) >= 0 && /older source/.test(order.why[produce]) && /scripted-activators\.ts/.test(order.why[produce]));
  yes('  one that reads the old table and nothing the change changed runs', order.run.indexOf(quiet) < 0);
  yes('  as does one that reads a changed part beside a table the change leaves as it was', order.run.indexOf(beside2) < 0);
  yes('  the chain writes each file a step names, once',
      JSON.stringify(A.chainWrites('{"steps":[{"writes":["a/X.json","b"]},{"reads":["c"]},{"writes":["a/X.json","a/Y.json"]}]}')) === '["a/X.json","b","a/Y.json"]');
}

// 9. a trace that lost the harness's run (#4722)
{
  const fs9 = require('fs'), os9 = require('os'), zlib9 = require('zlib');
  const d9 = fs9.mkdtempSync(path.join(os9.tmpdir(), 'affected-lost-'));
  try {
    const gz = path.join(d9, 'traces.jsonl.gz');
    const one = (o) => JSON.stringify(Object.assign({ platform: 'windows', exit: 0, seconds: 0.5, skipped: false, execs: ['node.exe'], paths: {} }, o));
    fs9.writeFileSync(gz, zlib9.gzipSync([
      one({ harness: 'game/tests/test-lost.js', paths: {} }),
      one({ harness: 'game/tests/test-kept.js', paths: { 'game/tests/test-kept.js': 'read', 'game/gamemode.js': 'read' } }),
      one({ harness: 'test-root.js', paths: { 'tests/test-root.js': 'read' } }),
    ].join('\n') + '\n'));
    const m9 = A.build(gz, REPO, 'c'.repeat(40)).harnesses;
    yes('a trace with no read of the harness\'s own file always runs it (' + (m9['game/tests/test-lost.js'].always || 'mapped') + ')',
        /no read of its own file/.test(m9['game/tests/test-lost.js'].always || ''));
    yes('  one that read its own file is held to its reads, in a folder or in tests', !m9['game/tests/test-kept.js'].always && !m9['test-root.js'].always);
  } finally { fs9.rmSync(d9, { recursive: true, force: true }); }
  // A map built before, holding an entry with no reads (test-1713-bench-table.js on 30 Nov).
  const bench = 'game/tests/test-1713-bench-table.js', food = 'test-food.js';
  const old9 = { format: 1, commit: BASE, harnesses: {} };
  old9.harnesses[bench] = { seconds: 0.6, reads: [], lists: [] };
  old9.harnesses[food] = { reads: ['game/data/food.json', 'tests/test-food.js'], lists: [] };
  const r9 = A.select({ map: old9, gate: [bench, food], base: BASE, changes: [{ status: 'M', path: 'docs/a.md' }], baseFiles: baseFiles, headFiles: baseFiles });
  yes('  such an entry in a map built before runs on any change (' + (r9.why[bench] || 'left out') + ')', r9.run.indexOf(bench) >= 0 && /no read of its own file/.test(r9.why[bench]) && r9.run.indexOf(food) < 0);
  const c9 = A.contentChecks(old9, [bench, food], baseFiles, ['game/gamemode-tables/FIRE_SPOTS.json']);
  yes('  so it is a content check', c9.run.indexOf(bench) >= 0);
  const tree9 = (o) => new Map(Object.entries(Object.assign({ 'game/gamemode.js': '100644 1', 'scripts/dev/Build-X.js': '100644 3' }, o || {})));
  const s9 = A.staleChecks(old9, [bench, food], tree9(), tree9({ 'scripts/dev/Build-X.js': '100644 4' }), ['game/gamemode-tables/FIRE_SPOTS.json'], ['scripts/dev']);
  yes('  and over a build of other inputs it is held back, since it reads the tables (' + (s9.why[bench] || 'not held') + ')',
      s9.run.indexOf(bench) >= 0 && /names game\/gamemode-tables, which the build writes/.test(s9.why[bench]));
}

// 10. code a harness loads by its path, not by require (#7819)
{
  const fs10 = require('fs');
  const tree10 = (o) => new Map(Object.entries(Object.assign({ 'game/gamemode.js': '100644 1', 'scripts/dev/Build-X.js': '100644 3' }, o || {})));
  const base10 = tree10(), head10 = tree10({ 'scripts/dev/Build-X.js': '100644 4' });
  const writes10 = ['game/gamemode-tables/FIRE_SPOTS.json'];
  const m10 = { format: 1, commit: BASE, harnesses: {} };
  fs10.mkdirSync(path.join(REPO, 'temp'), { recursive: true });
  const tmp = fs10.mkdtempSync(path.join(REPO, 'temp', '7819-'));
  try {
    const rel = path.relative(REPO, tmp).split(path.sep).join('/');
    fs10.mkdirSync(path.join(tmp, 'game'));
    fs10.mkdirSync(path.join(tmp, 'tests'));
    // A gamemode that reads its tables as it loads, and harnesses that reach
    // the build the ways real ones do.
    fs10.writeFileSync(path.join(tmp, 'game', 'gm.js'), "const tried = [path.join(here, 'game', 'gamemode-tables')];\n");
    fs10.writeFileSync(path.join(tmp, 'game', 'rows.json'), '{"where": "game/gamemode-tables"}\n');
    // test-server-tick-cost.js: lays the tables beside the gamemode it boots.
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-boot.js'), "const SRC = path.join(__dirname, '..', 'game', 'gm.js');\nfs.cpSync(path.join(path.dirname(SRC), 'gamemode-tables'), path.join(scratch, 'gamemode-tables'), { recursive: true });\n");
    // test-6869-board-submission-page.js and -intent.js: one compiles the other.
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-page.js'), "// boots over game/gamemode-tables\n");
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-intent.js'), "const file = path.join(__dirname, 'test-page.js');\n");
    // test-merchant-roster-runtime.js: runs another's fixture from its path parts.
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-vm.js'), "const fixture = path.join(__dirname, '..', 'tests', 'test-page.js');\n");
    // test-1374-letters.js: reads the gamemode as text and lifts a block out.
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-text.js'), "const gm = fs.readFileSync(path.join(__dirname, '..', 'game', 'gm.js'), 'utf8');\n");
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-rows.js'), "const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'game', 'rows.json'), 'utf8'));\n");
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-missing.js'), "const file = path.join(__dirname, 'test-nowhere.js');\n");
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-said.js'), "// the gamemode-tables folder is the build's; this reads none of it\nconst t = 'gamemode-tables';\n");
    // test-4233-tests-cannot-pass-blind.ps1: runs another PowerShell harness (#9569).
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-tables.ps1'), "$generated = Join-Path $Repo 'game\\gamemode-tables'\n");
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-runs.ps1'), "$other = Join-Path $PSScriptRoot 'test-tables.ps1'\n& $Shell -File $other\n");
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-runs-js.ps1'), "node (Join-Path $PSScriptRoot 'test-page.js')\n");
    fs10.writeFileSync(path.join(tmp, 'tests', 'test-product.ps1'), "$gm = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '..\\game\\gm.js'))\n");
    const name = (n) => rel + '/tests/' + n;
    const all = ['test-boot.js', 'test-intent.js', 'test-vm.js', 'test-text.js', 'test-rows.js', 'test-missing.js', 'test-said.js', 'test-runs.ps1', 'test-runs-js.ps1', 'test-product.ps1'].map(name);
    for (const n of all) m10.harnesses[n] = { always: 'did not pass when traced (exit 1)' };
    const s10 = A.staleChecks(m10, all, base10, head10, writes10, ['scripts/dev']);
    const why = (n) => s10.why[name(n)] || 'not held', held = (n) => s10.run.indexOf(name(n)) >= 0;
    yes('a harness that lays the tables\' folder beside the gamemode it boots, by path.join, is held back over a build of other inputs (' + why('test-boot.js') + ')',
        held('test-boot.js') && /names gamemode-tables in a path, which the build writes/.test(why('test-boot.js')));
    yes('  as is one that compiles another harness that names the tables (' + why('test-intent.js') + ')',
        held('test-intent.js') && new RegExp('names game/gamemode-tables through ' + rel + '/tests/test-page\\.js').test(why('test-intent.js')));
    yes('  and one that runs another\'s fixture from its path parts (' + why('test-vm.js') + ')',
        held('test-vm.js') && new RegExp('through ' + rel + '/tests/test-page\\.js').test(why('test-vm.js')));
    yes('  and a PowerShell one that runs another that names them (' + why('test-runs.ps1') + ')',
        held('test-runs.ps1') && new RegExp('through ' + rel + '/tests/test-tables\\.ps1').test(why('test-runs.ps1')));
    yes('  or runs a JavaScript one that does (' + why('test-runs-js.ps1') + ')',
        held('test-runs-js.ps1') && new RegExp('through ' + rel + '/tests/test-page\\.js').test(why('test-runs-js.ps1')));
    yes('  a PowerShell one that reads product code as text is not (' + why('test-product.ps1') + ')', !held('test-product.ps1'));
    yes('  one that reads product code as text is not, though that code names the tables (' + why('test-text.js') + ')', !held('test-text.js'));
    yes('  nor one that reads only a data file by path (' + why('test-rows.js') + ')', !held('test-rows.js'));
    yes('  nor one whose named code file is not there', !held('test-missing.js'));
    yes('  nor one that says the folder\'s name outside a path (' + why('test-said.js') + ')', !held('test-said.js'));
  } finally { fs10.rmSync(tmp, { recursive: true, force: true }); }
  // The three that stopped on FIRE_SPOTS.json in the queue (run 46434847745):
  // each boots this repository's real gamemode.
  const real = ['game/tests/test-server-tick-cost.js', 'game/tests/test-merchant-roster-runtime.js', 'game/tests/test-6869-board-submission-intent.js'];
  const mr = { format: 1, commit: BASE, harnesses: {} };
  for (const n of real) mr.harnesses[n] = { always: 'did not pass when traced (exit 1)' };
  const sr = A.staleChecks(mr, real, base10, head10, writes10, ['scripts/dev']);
  for (const n of real) {
    yes('  ' + n + ' reaches the tables of the gamemode it boots, so it is held back over a build of other inputs (' + (sr.why[n] || 'not held') + ')',
        sr.run.indexOf(n) >= 0);
  }
  // The rule for the docs people write (#4336) judges no built page, so an
  // older build is no reason to leave it for the release. Until 28 Dec 2026
  // it held the built pages too and named one, so it was left out, and pages
  // that broke it merged and stopped the Dev release. The harness that holds
  // the built pages is still held back.
  const writesNow = A.chainWrites(fs10.readFileSync(path.join(REPO, 'scripts', 'mods', 'content-tables.json'), 'utf8'));
  const docs = ['test-4336-long-docs-contents.js', 'test-6103-built-contents.js'];
  const md = { format: 1, commit: BASE, harnesses: {} };
  for (const n of docs) md.harnesses[n] = { always: 'did not pass when traced (exit 1)' };
  const sd = A.staleChecks(md, docs, base10, head10, writesNow, ['scripts/dev']);
  yes('  the rule for the docs people write is not held back over a build of other inputs (' + (sd.why[docs[0]] || 'not held') + ')', sd.run.indexOf(docs[0]) < 0);
  yes('  and the one for the built pages is (' + (sd.why[docs[1]] || 'not held') + ')', sd.run.indexOf(docs[1]) >= 0);
}

// 10b. a .ps1 harness and the .ps1 harnesses it runs (#10856)
{
  const fsB = require('fs');
  const treeB = (o) => new Map(Object.entries(Object.assign({ 'game/gamemode.js': '100644 1', 'scripts/dev/Build-X.js': '100644 3' }, o || {})));
  const baseB = treeB(), headB = treeB({ 'scripts/dev/Build-X.js': '100644 4' });
  const mB = { format: 1, commit: BASE, harnesses: {} };
  fsB.mkdirSync(path.join(REPO, 'temp'), { recursive: true });
  const tmp = fsB.mkdtempSync(path.join(REPO, 'temp', '10856-'));
  try {
    const rel = path.relative(REPO, tmp).split(path.sep).join('/');
    fsB.mkdirSync(path.join(tmp, 'tests'));
    const files = {
      'test-child.ps1': "$generated = Join-Path $Repo 'game\\gamemode-tables'\n",
      // test-4233-tests-cannot-pass-blind.ps1: its path in a variable, then -File.
      'test-by-file.ps1': "$rev2 = Join-Path $PSScriptRoot 'test-child.ps1'\n$out = & $Shell -NoProfile -File $Rev2 -Offline 2>&1 | Out-String\n",
      // test-deploy-bot-swaps.ps1: called where it is named.
      'test-by-call.ps1': "& (Join-Path $PSScriptRoot 'test-child.ps1') -Part Bot\n",
      // test-5925-restore-said.ps1: from the repository's root, after -File.
      'test-by-root.ps1': "$said = @(& (Get-BoxPowerShell) -NoProfile -File (Join-Path $repo '" + rel.split('/').join('\\') + "\\tests\\test-child.ps1') 2>&1)\n",
      // test-4169-nexus-console-437.ps1: in the text of a command.
      'test-by-text.ps1': "$Nexus = Join-Path (Join-Path $Up 'tests') 'test-child.ps1'\n$child = \"exit 0; & '\" + $Nexus.Replace(\"'\", \"''\") + \"' -Only\"\n",
      // test-publish-server-build.ps1: loads a helper that names the build.
      'Rig.ps1': "$tables = 'game/gamemode-tables'\n",
      'test-by-dot.ps1': ". (Join-Path $PSScriptRoot 'Rig.ps1')\n",
      // test-4233-tests-cannot-pass-blind.ps1 runs test-third-party.js so.
      'test-page.js': "// boots over game/gamemode-tables\n",
      'test-by-node.ps1': "$third = Join-Path $PSScriptRoot 'test-page.js'\n$out = & node $third 2>&1\n",
      'test-twice.ps1': "& (Join-Path $PSScriptRoot 'test-by-call.ps1')\n",
      // test-6119-secrets-walk-scratch.ps1: reads it as text.
      'test-reads.ps1': "$path = Join-Path $PSScriptRoot 'test-child.ps1'\n$text = [IO.File]::ReadAllText($path)\n",
      'test-says.ps1': "<#\n  & (Join-Path $PSScriptRoot 'test-child.ps1')\n#>\n# & (Join-Path $PSScriptRoot 'test-child.ps1')\n$names = @('test-child.ps1')\n",
      'test-gone.ps1': "& (Join-Path $PSScriptRoot 'test-nowhere.ps1')\n",
    };
    for (const n of Object.keys(files)) { fsB.writeFileSync(path.join(tmp, 'tests', n), files[n]); }
    const name = (n) => rel + '/tests/' + n;
    const all = Object.keys(files).map(name);
    for (const n of all) mB.harnesses[n] = { always: 'did not pass when traced (exit 1)' };
    const sB = A.staleChecks(mB, all, baseB, headB, ['game/gamemode-tables/FIRE_SPOTS.json'], ['scripts/dev']);
    const why = (n) => sB.why[name(n)] || 'not held', held = (n) => sB.run.indexOf(name(n)) >= 0;
    const through = (n) => held(n) && why(n).indexOf('names game/gamemode-tables through ' + name('test-child.ps1') + ', which the build writes') >= 0;
    yes('a .ps1 harness that names the tables is held back over a build of other inputs (' + why('test-child.ps1') + ')', held('test-child.ps1'));
    yes('  and so is one that runs it with -File, by a variable (' + why('test-by-file.ps1') + ')', through('test-by-file.ps1'));
    yes('  one that calls it where it names it (' + why('test-by-call.ps1') + ')', through('test-by-call.ps1'));
    yes('  one that runs it by its path from the root (' + why('test-by-root.ps1') + ')', through('test-by-root.ps1'));
    yes('  one that runs it in the text of a command (' + why('test-by-text.ps1') + ')', through('test-by-text.ps1'));
    yes('  one that loads a helper that names them (' + why('test-by-dot.ps1') + ')', held('test-by-dot.ps1') && why('test-by-dot.ps1').indexOf(name('Rig.ps1')) >= 0);
    yes('  one that runs a JavaScript harness by a variable (' + why('test-by-node.ps1') + ')', held('test-by-node.ps1') && why('test-by-node.ps1').indexOf(name('test-page.js')) >= 0);
    yes('  and one that runs a harness that runs it (' + why('test-twice.ps1') + ')', through('test-twice.ps1'));
    yes('  one that reads it as text is not (' + why('test-reads.ps1') + ')', !held('test-reads.ps1'));
    yes('  nor one that only says its name or has the call in a comment (' + why('test-says.ps1') + ')', !held('test-says.ps1'));
    yes('  nor one whose child is not there', !held('test-gone.ps1'));
  } finally { fsB.rmSync(tmp, { recursive: true, force: true }); }
  // The one that stopped the queue on 28 Dec 2026: the pick held the child
  // back over an older build, and the parent ran it there.
  const pair = ['test-4233-tests-cannot-pass-blind.ps1', 'test-collection-revision-2.ps1'];
  for (const n of pair) mB.harnesses[n] = { always: 'did not pass when traced (exit 1)' };
  const sp = A.staleChecks(mB, pair, baseB, headB, ['game/gamemode-tables/FIRE_SPOTS.json'], ['scripts/dev']);
  yes('  ' + pair[0] + ' is held back with ' + pair[1] + ', which it runs (' + (sp.why[pair[0]] || 'not held') + ')', sp.run.length === 2);
}

// 11. the shares' traces joined (#8060)
{
  const fs11 = require('fs'), os11 = require('os'), zlib11 = require('zlib');
  const cp11 = require('child_process');
  const d11 = fs11.mkdtempSync(path.join(os11.tmpdir(), 'affected-join-'));
  try {
    const line = (o) => JSON.stringify(Object.assign({ platform: 'windows', listings: 'enumerated', exit: 0, seconds: 1, skipped: false, execs: ['pwsh.exe'], paths: {} }, o));
    const a = line({ harness: 'test-a.ps1', paths: { 'tests/test-a.ps1': 'read', 'scripts/vps/Vps.ps1': 'read' } });
    const b = line({ harness: 'test-b.js', paths: { 'tests/test-b.js': 'read', 'docs': 'list' } });
    const c = line({ harness: 'test-c.ps1', exit: 1, paths: { 'tests/test-c.ps1': 'read' } });
    const put = (name, lines) => { const f = path.join(d11, name); fs11.writeFileSync(f, zlib11.gzipSync(lines.map(l => l + '\n').join(''))); return f; };
    const one = put('one.jsonl.gz', [b, c]), two = put('two.jsonl.gz', [a]), all = put('all.jsonl.gz', [a, b, c]);
    const out = path.join(d11, 'joined.jsonl.gz');
    const r = A.joinTraces(out, [one, two]);
    yes('two shares\' traces join into one file, every harness once (' + r.harnesses + ' from ' + r.files + ')', r.harnesses === 3 && r.files === 2 && fs11.existsSync(out));
    const commit = 'd'.repeat(40);
    yes('  and the map built from it is the map built from every trace in one file',
        JSON.stringify(A.build(out, REPO, commit)) === JSON.stringify(A.build(all, REPO, commit)));
    const twice = put('twice.jsonl.gz', [a]), out2 = path.join(d11, 'twice-out.jsonl.gz');
    let threw = '';
    try { A.joinTraces(out2, [one, two, twice]); } catch (e) { threw = e.message; }
    yes('  a harness traced in two shares is refused, naming both, and nothing is written', /test-a\.ps1 is traced in both .*two\.jsonl\.gz and .*twice\.jsonl\.gz/.test(threw) && !fs11.existsSync(out2));
    const empty = path.join(d11, 'empty.jsonl.gz'), out3 = path.join(d11, 'empty-out.jsonl.gz');
    fs11.writeFileSync(empty, zlib11.gzipSync(''));
    threw = '';
    try { A.joinTraces(out3, [one, empty]); } catch (e) { threw = e.message; }
    yes('  so is a share that traced no harness', /empty\.jsonl\.gz holds no trace/.test(threw) && !fs11.existsSync(out3));
    const nameless = put('nameless.jsonl.gz', [JSON.stringify({ platform: 'windows', paths: {} })]);
    threw = '';
    try { A.joinTraces(path.join(d11, 'nameless-out.jsonl.gz'), [nameless]); } catch (e) { threw = e.message; }
    yes('  and a trace that names no harness', /names no harness/.test(threw));
    const script = path.join(REPO, 'scripts', 'dev', 'Affected-Harnesses.js');
    const ok = cp11.spawnSync(process.execPath, [script, 'join', path.join(d11, 'cli.jsonl.gz'), one, two], { encoding: 'utf8', windowsHide: true });
    yes('  as a command it writes the file and says how many it joined (exit ' + ok.status + ')', ok.status === 0 && /3 harnesses traced, from 2 shares/.test(ok.stdout) && fs11.existsSync(path.join(d11, 'cli.jsonl.gz')));
    const bad = cp11.spawnSync(process.execPath, [script, 'join', path.join(d11, 'cli-bad.jsonl.gz'), one, two, twice], { encoding: 'utf8', windowsHide: true });
    yes('  and ends 1 with the reason when it cannot (exit ' + bad.status + ')', bad.status === 1 && /no joined traces: test-a\.ps1 is traced in both/.test(bad.stderr) && !fs11.existsSync(path.join(d11, 'cli-bad.jsonl.gz')));
  } finally { fs11.rmSync(d11, { recursive: true, force: true }); }
}

// 12. the merge queue's map (#5961)
{
  const fs12 = require('fs'), os12 = require('os'), zlib12 = require('zlib');
  const d12 = fs12.mkdtempSync(path.join(os12.tmpdir(), 'affected-compose-'));
  try {
    const line = (o) => JSON.stringify(Object.assign({ platform: 'windows', listings: 'enumerated', exit: 0, seconds: 1, skipped: false, execs: ['pwsh.exe'], paths: {} }, o));
    const put = (name, lines) => { const f = path.join(d12, name); fs12.writeFileSync(f, zlib12.gzipSync(lines.map(l => l + '\n').join(''))); return f; };
    const was = 'b'.repeat(40), now = 'c'.repeat(40);
    const base = A.build(put('base.jsonl.gz', [
      line({ harness: 'test-a.ps1', seconds: 7, paths: { 'tests/test-a.ps1': 'read', 'scripts/vps/Vps.ps1': 'read' } }),
      line({ harness: 'test-b.js', paths: { 'tests/test-b.js': 'read', 'docs/b.md': 'read' } }),
      line({ harness: 'test-c.ps1', seconds: 3, paths: { 'tests/test-c.ps1': 'read', 'docs/c.md': 'read' } }),
      line({ harness: 'test-d.js', exit: 1, paths: { 'tests/test-d.js': 'read' } }),
    ]), REPO, was);
    const files = ['tests/test-a.ps1', 'tests/test-b.js', 'tests/test-c.ps1', 'tests/test-d.js', 'scripts/vps/Vps.ps1', 'docs/b.md', 'docs/c.md', '.gitattributes'];
    const tree = (over) => new Map(files.map(f => [f, '100644 ' + (over[f] || 'o-' + f)]));
    const baseTree = { tree: tree({}), shape: 's'.repeat(64) };
    const headTree = tree({ 'docs/b.md': 'o-new' });
    headTree.set('tests/test-e.js', '100644 o-e');
    const gate5 = ['test-a.ps1', 'test-b.js', 'test-c.ps1', 'test-d.js', 'test-e.js'];
    const here = (names) => A.build(put('here-' + names.length + '.jsonl.gz', names.map(n => line({ harness: n, seconds: 2, paths: { ['tests/' + n]: 'read', 'docs/b.md': 'read' } }))), REPO, now);
    const opts = (o) => Object.assign({ base: base, baseTree: baseTree, gate: gate5, commit: now, headTree: headTree, headShape: 's'.repeat(64) }, o);
    const r = A.compose(opts({ traced: here(['test-b.js', 'test-d.js', 'test-e.js']) }));
    const h = r.map.harnesses;
    yes('the queue\'s map takes the traced harnesses\' new entries (' + JSON.stringify(r.counts) + ')',
        r.counts.traced === 3 && r.counts.carried === 2 && r.counts.always === 0 && h['test-b.js'].reads.indexOf('docs/b.md') >= 0 && h['test-e.js'].seconds === 2 && !h['test-d.js'].always);
    yes('  and keeps the base entry, reads and seconds, of each one the change cannot reach',
        JSON.stringify(h['test-a.ps1']) === JSON.stringify(base.harnesses['test-a.ps1']) && JSON.stringify(h['test-c.ps1']) === JSON.stringify(base.harnesses['test-c.ps1']));
    yes('  named for this commit, from the base\'s, as a Windows map that saw the enumerations',
        r.map.commit === now && r.map.from === was && r.map.platform === 'windows' && r.map.listings === 'enumerated' && r.map.format === 1 && Object.keys(h).length === 5);
    const lost = A.compose(opts({ traced: here(['test-d.js', 'test-e.js']) }));
    yes('  one the change reaches and this run did not trace always runs, saying why (' + (lost.map.harnesses['test-b.js'].always || '') + ')',
        lost.counts.always === 1 && /not traced on cccccccc, and the change from the map of bbbbbbbb reaches it \(reads docs\/b\.md\)/.test(lost.map.harnesses['test-b.js'].always || '') && lost.map.harnesses['test-b.js'].seconds === 1);
    let threw = '';
    const forced = tree({ 'docs/b.md': 'o-new', '.gitattributes': 'o-new' });
    try { A.compose(opts({ traced: here(['test-b.js']), headTree: forced })); } catch (e) { threw = e.message; }
    yes('  a change that reaches the whole gate makes no map', /reaches the whole gate \(\.gitattributes/.test(threw));
    threw = '';
    try { A.compose(opts({ traced: here(['test-b.js']), base: null, baseTree: null })); } catch (e) { threw = e.message; }
    yes('  nor do untraced harnesses with no base to carry from', /4 gate harnesses were not traced, and there is no Windows base map/.test(threw));
    const all = A.compose(opts({ traced: here(gate5), base: null, baseTree: null }));
    yes('  with every harness traced, no base is needed', all.counts.traced === 5 && !all.map.from && all.map.commit === now);
    const linux = Object.assign({}, here(gate5)); delete linux.listings;
    threw = '';
    try { A.compose(opts({ traced: linux })); } catch (e) { threw = e.message; }
    yes('  and traces that are not a Windows trace that saw the enumerations make none', /not a Windows trace that saw the enumerations/.test(threw));
  } finally { fs12.rmSync(d12, { recursive: true, force: true }); }
}

// 13. Linux shares traced with eBPF in the queue's map (#8975)
{
  const fs13 = require('fs'), os13 = require('os'), zlib13 = require('zlib');
  const d13 = fs13.mkdtempSync(path.join(os13.tmpdir(), 'affected-ebpf-'));
  try {
    const win = (o) => JSON.stringify(Object.assign({ platform: 'windows', listings: 'enumerated', exit: 0, seconds: 1, skipped: false, execs: ['pwsh.exe'], paths: {} }, o));
    const lin = (o) => JSON.stringify(Object.assign({ platform: 'linux', tracer: 'eBPF', exit: 0, seconds: 1, skipped: false, blind: false, windowsPaths: [], execs: ['node'], paths: {} }, o));
    const put = (name, lines) => { const f = path.join(d13, name); fs13.writeFileSync(f, zlib13.gzipSync(lines.map(l => l + '\n').join(''))); return f; };
    const was = 'e'.repeat(40), now = 'f'.repeat(40);
    const mixed = A.build(put('mixed.jsonl.gz', [
      win({ harness: 'test-w.ps1', paths: { 'tests/test-w.ps1': 'read', 'docs/w.md': 'read', 'site': 'list' } }),
      lin({ harness: 'test-l.js', paths: { 'tests/test-l.js': 'read', 'docs/l.md': 'read', 'site': 'stat' } }),
      lin({ harness: 'test-r.js', always: 'a name the trace cut short (x...)', paths: { 'tests/test-r.js': 'read' } }),
    ]), REPO, now);
    const mh = mixed.harnesses;
    yes('a map of Windows and eBPF Linux traces marks each Linux entry, and stays a Windows map that saw the enumerations',
        mixed.platform === 'windows' && mixed.listings === 'enumerated' && mh['test-l.js'].platform === 'linux' && mh['test-w.ps1'].platform === undefined);
    yes('  names both tracers (' + mixed.tracer + ')', /ETW on Windows/.test(mixed.tracer) && /eBPF on Linux, scripts\/dev\/Trace-GateLinux\.js/.test(mixed.tracer));
    yes('  and a Linux trace the reader refused always runs, saying why', /^a name the trace cut short/.test(mh['test-r.js'].always || '') && mh['test-r.js'].platform === 'linux');
    const files = ['tests/test-w.ps1', 'tests/test-l.js', 'tests/test-r.js', 'docs/w.md', 'docs/l.md', 'site/a.md'];
    const gate = ['test-w.ps1', 'test-l.js', 'test-r.js'];
    const sel = (map, changes, head) => A.select({ map: map, gate: gate, base: map.commit, changes: changes, baseFiles: files, headFiles: head || files });
    const added = sel(mixed, [{ status: 'A', path: 'site/b.md' }], files.concat(['site/b.md']));
    yes('a folder a Linux entry only looked at, gaining an entry, runs it, as a Linux map reads it; the Windows entry ran because it listed it (' + added.run.join(' ') + ')',
        added.run.indexOf('test-l.js') >= 0 && added.run.indexOf('test-w.ps1') >= 0 && /looks at the folder site/.test(added.why['test-l.js'] || ''));
    const inPlace = sel(mixed, [{ status: 'M', path: 'site/a.md' }]);
    yes('  a file changed in place in that folder runs the Windows entry, whose listing gives sizes and times, and not the Linux one (' + inPlace.run.join(' ') + ')',
        inPlace.run.indexOf('test-w.ps1') >= 0 && inPlace.skipped.indexOf('test-l.js') >= 0);
    const baseMap = A.build(put('base13.jsonl.gz', [
      win({ harness: 'test-w.ps1', paths: { 'tests/test-w.ps1': 'read', 'docs/w.md': 'read' } }),
      win({ harness: 'test-l.js', paths: { 'tests/test-l.js': 'read', 'docs/l.md': 'read' } }),
      win({ harness: 'test-r.js', paths: { 'tests/test-r.js': 'read' } }),
    ]), REPO, was);
    const tree = (over) => new Map(files.map(f => [f, '100644 ' + (over[f] || 'o-' + f)]));
    const opts = (o) => Object.assign({ base: baseMap, baseTree: { tree: tree({}), shape: 's'.repeat(64) }, gate: gate, commit: now, headTree: tree({ 'docs/l.md': 'o-new' }), headShape: 's'.repeat(64) }, o);
    const onlyLinux = A.build(put('only-linux.jsonl.gz', [lin({ harness: 'test-l.js', paths: { 'tests/test-l.js': 'read', 'docs/l.md': 'read' } })]), REPO, now);
    const r = A.compose(opts({ traced: onlyLinux }));
    yes('the queue\'s map takes a Linux share\'s eBPF traces with no Windows share traced (' + JSON.stringify(r.counts) + ')',
        r.counts.traced === 1 && r.counts.carried === 2 && r.map.harnesses['test-l.js'].platform === 'linux' && r.map.platform === 'windows' && r.map.listings === 'enumerated');
    const both = A.compose(opts({ traced: mixed, base: null, baseTree: null }));
    yes('  and Windows and Linux shares\' traces together', both.counts.traced === 3 && both.map.harnesses['test-w.ps1'].platform === undefined && both.map.harnesses['test-l.js'].platform === 'linux');
    const strace = A.build(put('strace.jsonl.gz', [JSON.stringify({ harness: 'test-l.js', exit: 0, seconds: 1, skipped: false, blind: false, windowsPaths: [], execs: ['node'], paths: { 'tests/test-l.js': 'read' } })]), REPO, now);
    let threw = '';
    try { A.compose(opts({ traced: strace })); } catch (e) { threw = e.message; }
    yes('  but not strace traces, which are no share of the gate', /nor eBPF traces of Linux shares/.test(threw));
  } finally { fs13.rmSync(d13, { recursive: true, force: true }); }
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
