#!/usr/bin/env node
// scripts/dev/Affected-Harnesses.js
//
// Issue #3114. Says which gate harnesses a change can affect, from a read
// map: for each harness, every path inside the checkout it opened, looked
// at, failed to find or listed when it ran on the base commit.
// .github/workflows/gate-map.yml traces main's whole gate every night on
// GitHub's hosted Windows runner (scripts/dev/Trace-Gate-Here.ps1,
// traces.jsonl.gz, one line a harness) and builds the map with "build"
// below; since #5961 the merge queue's build keeps a map of each tree it
// lands too, its own traces joined to its base map's ("compose" below);
// scripts/dev/Run-Gate.ps1 picks a pull request's harnesses from the newest
// with "pick"; and scripts/dev/Trace-HarnessReads.js traces on Linux (one
// file a harness).
//
// WHY THAT IS ENOUGH. A harness's result here can only differ between two
// trees through what its system calls return. When no path it touched is
// changed, added or removed, and no folder it listed gains or loses an
// entry (or, on Windows, where a listing gives sizes and times, has one
// changed in place), every one of those calls returns what it returned on
// the base, so it touches the same paths again and ends the same way. That holds for the
// run that was traced. A Windows trace is of the gate's own run, so it holds
// there; a harness that asks git, or did not pass, or that something outside
// the harnesses opened the checkout beside, always runs. A Linux trace holds
// only for Linux, so a harness whose run on Windows can go another way (it
// asks which system it is on, names a Windows path, or fails or skips on
// Linux) always runs as well. So does a harness the map does not name.
//
//   build:  node scripts/dev/Affected-Harnesses.js build <traces> <map.json> [commit]
//           <traces> a folder of Linux traces with its _commit.txt, or a
//           Windows traces.jsonl.gz and the commit it traced
//   select: node scripts/dev/Affected-Harnesses.js select <map.json> <head> [gate.txt]
//   tree:   node scripts/dev/Affected-Harnesses.js tree <rev> <tree.gz>
//           every path in <rev>'s tree with its mode and object, gzipped
//           (git ls-tree -r -z), so a change can be measured from that tree
//           where the commit itself is not fetched; first, the gate's shape
//           in <rev>'s two build workflows (gateShape below)
//   pick:   node scripts/dev/Affected-Harnesses.js pick <traces.jsonl.gz> <tree.gz> <commit> <gate.txt> <out.txt>
//           build and select in one, measuring the change from the traced
//           tree's listing to HEAD's tree; writes the harnesses to run to
//           <out.txt> and prints why each one runs
//   compose: node scripts/dev/Affected-Harnesses.js compose <base dir|-> <traces.jsonl.gz> <commit> <gate.txt> <out dir> <key>
//           the merge queue's map of HEAD (#5961): its own traces, and its
//           base map's entries for the harnesses the change cannot reach;
//           writes the folder Gate-Map.ps1 -Fetch reads
//   linux:  node scripts/dev/Affected-Harnesses.js linux <platforms.json> <tree.gz> <commit> <out.txt> <map.json> <skips.json>
//           the harnesses whose Linux verdict is about the file HEAD has
//           (#10718), one a line to <out.txt>; prints each one it leaves out
//           because its file changed since. To <skips.json>, for each that
//           can load a test helper changed since, the SKIP lines its
//           measured run said (#10734)
//
// The change is every difference between the tree the map was traced on
// (its commit) and <head>; on a pull request <head> is GitHub's merge
// commit. The argument above needs only those two trees, so the map may be
// of any commit, the pull request's base or an older one, and is never
// stale, only wider.
// select prints the harnesses to run, one a line, in gate order; with
// FULL on its first line of standard error when a forcing rule hit, and
// then every gate harness. The gate list is gate.txt, or
// scripts/dev/Gate-Harnesses.ps1 run on the head checkout.
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const REPO = path.join(__dirname, '..', '..');

// A change to any of these runs the whole gate. Each is something the
// gate's own result rests on outside any one harness's reads.
const FORCE = [
  // Only the workflow that runs the gate. Any other workflow is a file like
  // any other: a harness that reads it has it in its map. Only its gate
  // part forces (#3874): see gateShape. A change to the rest of it, which
  // cannot reach a harness's run, leaves it a file like any other.
  [/^\.github\/workflows\/(build|build-pr)\.yml$/, 'the workflow that runs the gate, its steps and its environment', 'shape'],
  [/^scripts\/dev\/(Run-Gate\.ps1|Gate-Map\.ps1|Nightly-Harnesses\.ps1|Gate-Harnesses\.ps1|Harness-Files\.ps1|Affected-Harnesses\.js|Trace-HarnessReads\.js)$/, 'the scripts that list, choose and run the harnesses'],
  [/^tests\/gate-excluded\.txt$/, 'the gate list'],
  // The tools every harness runs with, which every job that runs harnesses
  // sets up with this action (#8259): until then they were steps in the
  // gate's part of build.yml and build-pr.yml, which force by their shape.
  [/^\.github\/actions\/harness-tools\/action\.yml$/, 'the tools every harness runs with'],
  // Belt and braces: a helper is read by the harnesses that use it, so it is
  // in their maps already. The rule costs little (measured) and covers a
  // helper reached in a way no trace sees, such as one only Windows loads.
  [/^tests\/(?!test-)[^/]+\.(ps1|psm1|js|cjs|mjs|py|c)$/, 'a shared test helper in tests'],
  // And one beside a product's harnesses, in its own tests folder (plan
  // line 42), should a product's harnesses ever share one of their own.
  [/^[^/]+\/tests\/(?!test-)[^/]+\.(ps1|psm1|js|cjs|mjs|py|c)$/, 'a test helper in a product\'s tests folder'],
  // The runner records forced once, for Run-Gate.ps1 counted One's offBox
  // runners in them for its share of the cores (#4293). That count went
  // with One's runners (#9098, #9159), so a runner record is a file like any
  // other: the harnesses that read one are in its map.
  [/^\.gitattributes$/, 'line endings of every file a Windows checkout writes'],
  [/^\.gitmodules$/, 'the submodules a checkout has'],
];

// What makes a Linux trace no promise about the Windows run. A code file the
// harness read that asks which system it is on, or reaches for something
// only Windows has, can take another path there.
const PLATFORM = /\$IsWindows|\$IsLinux|\$IsMacOS|\$OnWindows|\$env:OS\b|Windows_NT|PSEdition|PSVersionTable|OSVersion|RuntimeInformation|process\.platform|os\.platform\(|os\.type\(|['"]win32['"]|sys\.platform|os\.name\b|platform\.system|powershell\.exe|cmd\.exe|Get-WindowsPath|\$env:(SystemRoot|WINDIR|windir|LOCALAPPDATA|APPDATA|USERPROFILE|ProgramFiles|ProgramData|ComSpec)|process\.env\.(SystemRoot|WINDIR|LOCALAPPDATA|APPDATA|USERPROFILE|ProgramFiles|ProgramData|ComSpec)/;
const CODE = /\.(ps1|psm1|psd1|js|cjs|mjs|py|cmd|bat|sh)$/i;
// Which program runs a code file. "python3.12" and "pwsh.exe" count as
// python and pwsh.
const RUNS_IN = [
  [/\.(ps1|psm1|psd1)$/i, ['pwsh', 'powershell']],
  [/\.(js|cjs|mjs)$/i, ['node']],
  [/\.py$/i, ['python']],
  [/\.sh$/i, ['sh', 'bash', 'dash']],
  [/\.(cmd|bat)$/i, ['cmd']],
];

function lower(p) { return p.toLowerCase(); }
// A harness reads its own file before anything else it does: node or pwsh
// opens it to run it. A trace that holds no read of it lost the harness's
// process, so its reads are not what it read, and the map cannot clear it.
// Main's map traced on 30 Nov 2026 held six harnesses with no reads at all,
// test-1713-bench-table.js and test-quest-harvest-sources.js among them:
// each reads every gamemode table, and with nothing to show it read one
// they were no content checks, so a pull request that added a table ran
// them over the older build without it, and they stopped on the missing
// file (#4722, PR #7804). Read where a map is built, and where one built
// before this is read, so the map already kept says it too.
function ownPath(name) { return lower(name.indexOf('/') >= 0 ? name : 'tests/' + name); }
function lostTrace(name, reads) {
  const own = ownPath(name);
  return reads.some(r => lower(r) === own) ? '' : 'the trace holds no read of its own file, so the tracer lost its run';
}
// The map's entry for a harness, with always set for a lost trace.
function entryOf(map, name) {
  const h = map && map.harnesses ? map.harnesses[name] : null;
  if (!h || h.always) { return h; }
  const lost = lostTrace(name, h.reads || []);
  return lost ? { always: lost, seconds: h.seconds } : h;
}

// ---- the gate's shape in the build workflows (#3874) ------------------------

// What of the two build workflows a gate harness's run can depend on: the
// top-level permissions, env and defaults, and the build job, less
// their name, needs and if, cut after the gate step (id: gate), all without
// comments, blank lines or trailing spaces. The rest (the triggers, the
// concurrency, the tested jobs, a job's condition, the steps after the gate)
// decides whether and when the gate runs, never what a harness in it sees.
// On 26 and 27 Oct 2026 three of five changes to build.yml (2dd37857,
// 49f4dae9, ebdb9d0c) were all outside it, and each one sent every pull
// request to the whole gate (611 harnesses) until a main build traced again.
// A workflow that cannot be read this way (no gate step found, or a gate job
// without its gate step) has no shape, and a change to it runs the whole
// gate as before.
// The box's fallback job, launcher-vps, went with #4983. The gate step left
// the launcher job for a job of its own, "gate", run in shares, on 31 Oct 2026.
// "gate-linux" runs the gate's Linux shares through its own gate step the
// same way, so it is part of the shape too (#5674): until it was, a change to
// how the Linux shares run ran only the harnesses that read build.yml.
const GATE_JOBS = ['gate', 'gate-linux'];
const WORKFLOWS = ['.github/workflows/build.yml', '.github/workflows/build-pr.yml'];
function gatePart(text) {
  const lines = String(text).split('\r\n').join('\n').split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l && !/^\s*#/.test(l));
  const out = [];
  let inJobs = false, sawGate = false, lost = false;
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (/^\S/.test(l)) {
      inJobs = l === 'jobs:';
      let j = i + 1;
      while (j < lines.length && /^\s/.test(lines[j])) { j++; }
      if (/^(permissions|env|defaults):/.test(l)) { out.push(...lines.slice(i, j)); }
      i = inJobs ? i + 1 : j;
      continue;
    }
    const job = /^  ([A-Za-z0-9_-]+):$/.exec(l);
    if (!inJobs || !job) { i++; continue; }
    let j = i + 1;
    while (j < lines.length && !/^ {0,2}\S/.test(lines[j])) { j++; }
    if (GATE_JOBS.indexOf(job[1]) >= 0) {
      let body = lines.slice(i, j).filter(x => !/^    (name|needs|if):/.test(x));
      const g = body.indexOf('        id: gate');
      if (g >= 0) {
        sawGate = true;
        let k = g + 1;
        while (k < body.length && !/^      - /.test(body[k])) { k++; }
        body = body.slice(0, k);
      } else {
        lost = true;
      }
      out.push(...body);
    }
    i = j;
  }
  return sawGate && !lost ? out.join('\n') + '\n' : null;
}
// texts: the two workflows' text, in WORKFLOWS order. null when either has
// no gate part.
function gateShape(texts) {
  const parts = texts.map(t => (t === null || t === undefined ? null : gatePart(t)));
  if (parts.some(x => x === null)) { return null; }
  return require('crypto').createHash('sha256').update(parts.join('\0')).digest('hex');
}

// ---- build: traces to one map ----------------------------------------------

// The traces in a folder (Linux, one file each, with _commit.txt) or in one
// traces.jsonl.gz (Windows, one line each).
function readTraces(from, commit) {
  if (fs.statSync(from).isDirectory()) {
    return {
      commit: fs.readFileSync(path.join(from, '_commit.txt'), 'utf8').trim(),
      traces: fs.readdirSync(from).filter(x => x.endsWith('.json')).sort().map(f => JSON.parse(fs.readFileSync(path.join(from, f), 'utf8'))),
    };
  }
  let text = fs.readFileSync(from);
  if (from.endsWith('.gz')) { text = require('zlib').gunzipSync(text); }
  const traces = text.toString('utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
  traces.sort((a, b) => (a.harness < b.harness ? -1 : a.harness > b.harness ? 1 : 0));
  return { commit: commit, traces: traces };
}

// Several shares' traces in one file (#8060). gate-map.yml traces the gate
// in shares, each on a runner of its own, since the whole of it no longer
// fits one runner's budget, and the map is built from all of them at once.
// The shares split one list, so a harness traced in two of them, or a share
// that traced none, means they did not, and nothing is written.
function joinTraces(out, files) {
  const zlib = require('zlib');
  const seen = new Map(), lines = [];
  for (const f of files) {
    let text = fs.readFileSync(f);
    if (f.endsWith('.gz')) { text = zlib.gunzipSync(text); }
    const mine = text.toString('utf8').split('\n').filter(l => l.trim());
    if (!mine.length) { throw new Error(f + ' holds no trace'); }
    for (const l of mine) {
      const t = JSON.parse(l);
      if (typeof t.harness !== 'string' || !t.harness) { throw new Error(f + ' holds a trace that names no harness'); }
      if (seen.has(t.harness)) { throw new Error(t.harness + ' is traced in both ' + seen.get(t.harness) + ' and ' + f); }
      seen.set(t.harness, f);
      lines.push(l);
    }
  }
  const body = Buffer.from(lines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(out, out.endsWith('.gz') ? zlib.gzipSync(body) : body);
  return { files: files.length, harnesses: seen.size };
}

function build(from, root, commitArg) {
  const got = readTraces(from, commitArg);
  const commit = got.commit;
  if (!/^[0-9a-f]{40}$/.test(commit || '')) { throw new Error('the traces name no full commit (' + commit + ')'); }
  const harnesses = {};
  let windows = false, enumerated = true, ebpf = false;
  const codeCache = new Map();
  function platformLine(rel) {
    if (codeCache.has(rel)) { return codeCache.get(rel); }
    let hit = null;
    const file = path.join(root, rel);
    if (CODE.test(rel) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      for (let i = 0; i < lines.length; i++) {
        const m = PLATFORM.exec(lines[i]);
        if (m) { hit = rel + ':' + (i + 1) + ' ' + m[0]; break; }
      }
    }
    codeCache.set(rel, hit);
    return hit;
  }
  for (const t of got.traces) {
    const onWindows = t.platform === 'windows';
    if (onWindows) { windows = true; if (t.listings !== 'enumerated') { enumerated = false; } }
    // A Linux share of the merge queue's gate traced with eBPF (#8975,
    // scripts/dev/Trace-GateLinux.js): its entries say so, since the map
    // they join is a Windows one and a Linux entry is read by Linux rules
    // (select below).
    const onEbpf = t.platform === 'linux' && t.tracer === 'eBPF';
    if (onEbpf) { ebpf = true; }
    const reads = [], lists = [];
    // What a tracer refused to vouch for (the Windows trace's, or the eBPF
    // reader's) always runs.
    let why = t.always ? t.always : '';
    for (const [p, kinds] of Object.entries(t.paths)) {
      if (p === '.git' || p.startsWith('.git/')) {
        // Finding the repository is a look at .git and its HEAD and config;
        // anything past that is a question to git about this tree.
        if (!/^\.git(\/(HEAD|config|commondir|gitdir))?$/.test(p) && !why) { why = 'asks git about the tree (' + p + ')'; }
        continue;
      }
      if (!onWindows && /\\|^[A-Za-z]:/.test(p) && !why) { why = 'looks for a Windows path (' + p + ')'; }
      if (kinds.indexOf('list') >= 0) { lists.push(p); }
      reads.push(p);
    }
    if (t.exit !== 0 && !why) { why = 'did not pass when traced (exit ' + t.exit + ')'; }
    if (!why) { why = lostTrace(t.harness, reads); }
    if (!onWindows) {
      if ((t.windowsPaths || []).length && !why) { why = 'looks for a Windows path (' + t.windowsPaths[0] + ')'; }
      if (t.blind && !why) { why = 'set up an io_uring, whose file work no trace sees'; }
      if (t.skipped && !why) { why = 'says SKIP or NOT RUN on Linux, so part of it was not traced'; }
    }
    if (!why && !onWindows) {
      // A code file can run only when its language's program ran: a .js
      // harness that greps a .ps1 and starts no pwsh runs none of it. The
      // programs are the harness's own and every one it started.
      const ran = new Set(t.execs.map(e => e.split(' ')[0].replace(/\.exe$/i, '').replace(/[0-9.]+$/, '')));
      ran.add(t.harness.endsWith('.js') ? 'node' : 'pwsh');
      for (const p of reads) {
        const lang = RUNS_IN.find(x => x[0].test(p));
        if (!lang || !lang[1].some(x => ran.has(x))) { continue; }
        const hit = platformLine(p);
        if (hit) { why = 'can run another way on Windows: ' + hit; break; }
      }
    }
    harnesses[t.harness] = why
      ? { always: why, seconds: t.seconds }
      : { seconds: t.seconds, reads: reads.sort(), lists: lists.sort() };
    if (onEbpf) { harnesses[t.harness].platform = 'linux'; }
  }
  const tracers = [];
  if (windows) { tracers.push('ETW on Windows, scripts/dev/Trace-Gate-Box.ps1'); }
  if (ebpf) { tracers.push('eBPF on Linux, scripts/dev/Trace-GateLinux.js'); }
  if (!tracers.length) { tracers.push('strace on Linux, scripts/dev/Trace-HarnessReads.js'); }
  const map = { format: 1, commit: commit, tracer: tracers.join('; '), harnesses: harnesses };
  if (windows) { map.platform = 'windows'; }
  // A Windows trace reads each folder's enumerations, so a folder in lists was
  // listed and one only in reads was opened and never listed.
  if (windows && enumerated) { map.listings = 'enumerated'; }
  return map;
}

// ---- select: a change to the harnesses it can affect -------------------------

// changes: [{status: 'A'|'M'|'D'|'T'|..., path}] with renames as D plus A.
// baseFiles, headFiles: every tracked path in each tree.
function select(opts) {
  const map = opts.map, gate = opts.gate, changes = opts.changes;
  const out = { full: false, reasons: [], run: [], skipped: [], why: {} };
  function full(reason) { out.full = true; out.reasons.push(reason); }
  // The change is measured from the tree the map was traced on, which need
  // not be the pull request's base: any traced tree will do, and an older
  // one only means a longer change and more harnesses run.
  if (!map || map.format !== 1) { full('no read map'); }
  else if (opts.base && map.commit !== opts.base) { full('the change was not measured from the map\'s own commit ' + map.commit.slice(0, 8)); }
  // opts.shape: {base, head}, the gate's shape (gateShape) in the traced
  // tree's workflows and in the head's; either null when unknown.
  const shape = opts.shape || {};
  const sameShape = !!shape.base && shape.base === shape.head;
  out.notes = [];
  for (const c of changes) {
    if (!/^[AMD]$/.test(c.status)) { full(c.path + ' changed as ' + c.status + ' (a type change, copy or unmerged path)'); continue; }
    for (const [re, what, kind] of FORCE) {
      if (!re.test(c.path)) { continue; }
      if (kind === 'shape' && sameShape && c.status === 'M') { out.notes.push(c.path + ' changed outside the gate\'s part (its gate steps, jobs\' runners and environment are as traced), so it is a file like any other'); continue; }
      full(c.path + ': ' + what + (kind === 'shape' ? (shape.base ? ', changed from the traced one' : ', and the traced tree carries no gate shape to compare') : ''));
    }
  }
  if (out.full) { out.run = gate.slice(); for (const n of gate) { out.why[n] = 'full gate'; } return out; }

  // Every path whose existence or contents differ, and every folder whose
  // entries differ. Lower case, as a Windows checkout reads names.
  const dirsOf = (files) => {
    const s = new Set(['']);
    for (const f of files) { const parts = f.split('/'); for (let i = 1; i < parts.length; i++) { s.add(parts.slice(0, i).join('/')); } }
    return s;
  };
  const baseSet = new Set(opts.baseFiles.map(lower)), headSet = new Set(opts.headFiles.map(lower));
  const baseDirs = new Set([...dirsOf(opts.baseFiles)].map(lower)), headDirs = new Set([...dirsOf(opts.headFiles)].map(lower));
  const touched = new Set(); // paths whose answer to open or stat differs
  const relisted = new Set(); // folders whose listing differs
  // On Windows a folder's listing carries each entry's size and times, so a
  // file changed in place changes what a harness that listed its folder was
  // told. A map whose trace saw no enumerations has to take every folder
  // opened as listed.
  const restated = new Map(); // folder to a file in it changed in place
  for (const c of changes) {
    const p = lower(c.path);
    touched.add(p);
    if (c.status === 'M') {
      const parent = p.split('/').slice(0, -1).join('/') || '.';
      if (!restated.has(parent)) { restated.set(parent, c.path); }
      continue;
    }
    // An added or removed path: it and every folder above it that came or
    // went, and the folder that holds the topmost of those.
    const had = (q) => baseSet.has(q) || baseDirs.has(q);
    const has = (q) => headSet.has(q) || headDirs.has(q);
    const parts = p.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const q = parts.slice(0, i).join('/');
      if (had(q) !== has(q)) {
        const parent = parts.slice(0, i - 1).join('/');
        relisted.add(parent === '' ? '.' : parent);
        for (let j = i; j <= parts.length; j++) { touched.add(parts.slice(0, j).join('/')); }
        break;
      }
    }
  }
  // The old trace cannot list a newly added case. Select its owner even
  // when the earlier run did not enumerate the folder (#11156).
  const cases = caseOwners(changes, opts.headFiles, opts.textOf);
  for (const n of gate) {
    const h = entryOf(map, n);
    if (!h) { out.run.push(n); out.why[n] = 'not in the read map (new to the gate)'; continue; }
    if (h.always) { out.run.push(n); out.why[n] = 'always: ' + h.always; continue; }
    const ownCase = cases.get(n.includes('/') ? n : 'tests/' + n);
    let hit = ownCase ? 'its case file ' + ownCase + ' changed' : null;
    for (const r of h.reads) {
      const l = lower(r);
      if (touched.has(l)) { hit = 'reads ' + r; break; }
    }
    // A folder it listed gains or loses an entry. With dirStat 'listing' (the
    // default) a folder it only opened or looked at counts the same, since on
    // Linux a folder's size and link count move with its entries. Not on a
    // Windows map that saw the enumerations: there a folder only opened tells
    // nothing of its entries (NTFS gives a folder size 0 and one link,
    // whatever it holds), and its times move on every checkout anyway, since
    // the runner writes every file again (#3029), so no result can lean on
    // them.
    // An entry a Linux share traced in a Windows map (#8975) is read as a
    // Linux map's: its trace saw a folder's listing as getdents, and a
    // Linux listing carries no sizes or times.
    const onWindows = map.platform === 'windows' && h.platform !== 'linux';
    const enumerated = onWindows && map.listings === 'enumerated';
    const folders = enumerated || opts.dirStat === 'existence' ? h.lists : h.reads;
    for (const r of folders) {
      if (hit) { break; }
      if (relisted.has(lower(r))) { hit = 'looks at the folder ' + r + ', which gains or loses an entry'; }
    }
    // opts.restat false: only what a listing names counts, not the size and
    // times it gives beside a name (staleChecks says why).
    if (onWindows && opts.restat !== false) {
      for (const r of enumerated ? h.lists : h.reads) {
        if (hit) { break; }
        const f = restated.get(lower(r));
        if (f) { hit = (enumerated ? 'listed' : 'opened') + ' the folder ' + r + ', whose listing gives ' + f + '\'s size and times'; }
      }
    }
    if (hit) { out.run.push(n); out.why[n] = hit; } else { out.skipped.push(n); }
  }
  return out;
}

// ---- trees -------------------------------------------------------------------

// git ls-tree -r -z: "<mode> <type> <object>\t<path>" entries, NUL ended, to
// a Map of path to "<mode> <object>".
// A tree file as the tree command writes it: optional '#gate-shape <hex>'
// entries first, then the listing. {tree: parseTree's Map, shape: hex or
// null}. A file written before #3874 has no shape, and a change to a build
// workflow measured from it runs the whole gate.
function readTreeFile(buf) {
  let shape = null, at = 0;
  for (;;) {
    if (buf[at] !== 0x23) { break; }
    const end = buf.indexOf(0, at);
    if (end < 0) { throw new Error('a tree file header has no end'); }
    const m = /^#gate-shape ([0-9a-f]{64})$/.exec(buf.slice(at, end).toString('utf8'));
    if (!m) { throw new Error('a tree file header is not "#gate-shape <sha256>": ' + JSON.stringify(buf.slice(at, Math.min(end, at + 80)).toString('utf8'))); }
    shape = m[1];
    at = end + 1;
  }
  return { tree: parseTree(buf.slice(at)), shape: shape };
}

function parseTree(buf) {
  const out = new Map();
  for (const e of buf.toString('utf8').split('\0')) {
    if (!e) { continue; }
    const tab = e.indexOf('\t');
    const f = e.slice(0, tab).split(' ');
    if (tab < 0 || f.length !== 3) { throw new Error('a tree listing line is not "<mode> <type> <object>\\t<path>": ' + JSON.stringify(e.slice(0, 80))); }
    out.set(e.slice(tab + 1), f[0] + ' ' + f[2]);
  }
  return out;
}

// The change from one tree's listing to another's, the way git diff
// --name-status --no-renames gives it: A added, D removed, M its object or
// its executable bit changed, T a file became a link or a submodule or the
// other way round.
function changesBetween(base, head) {
  const out = [];
  const kind = m => m.slice(0, 3);
  for (const [p, b] of base) {
    const h = head.get(p);
    if (h === undefined) { out.push({ status: 'D', path: p }); continue; }
    if (h === b) { continue; }
    out.push({ status: kind(h) === kind(b) ? 'M' : 'T', path: p });
  }
  for (const p of head.keys()) { if (!base.has(p)) { out.push({ status: 'A', path: p }); } }
  return out.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
}

// ---- command line ------------------------------------------------------------

function git(args) { return cp.execFileSync('git', ['-C', REPO].concat(args), { maxBuffer: 1 << 28 }); }
function treeFiles(sha) { return git(['ls-tree', '-r', '-z', '--name-only', sha]).toString().split('\0').filter(Boolean); }
function diff(base, head) {
  const parts = git(['diff', '--name-status', '--no-renames', '-z', base, head]).toString().split('\0').filter(Boolean);
  const out = [];
  for (let i = 0; i + 1 < parts.length; i += 2) { out.push({ status: parts[i][0], path: parts[i + 1] }); }
  return out;
}
function showAt(rev, file) {
  try { return cp.execFileSync('git', ['-C', REPO, 'show', rev + ':' + file], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8'); } catch (e) { return null; }
}
function shapeAt(rev) { return gateShape(WORKFLOWS.map(f => showAt(rev, f))); }
// The tree command's file for <rev>: the gate's shape first, then the listing.
function treeBytes(rev) {
  const shape = shapeAt(rev);
  const head = shape ? Buffer.from('#gate-shape ' + shape + '\0') : Buffer.alloc(0);
  return { shape: shape, gz: require('zlib').gzipSync(Buffer.concat([head, git(['ls-tree', '-r', '-z', '--full-tree', rev])])) };
}
function readGate(file) {
  const text = file ? fs.readFileSync(file, 'utf8') : cp.execFileSync('pwsh', ['-NoProfile', '-File', path.join(REPO, 'scripts', 'dev', 'Gate-Harnesses.ps1')]).toString();
  return text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

// pick: what scripts/dev/Run-Gate.ps1 runs on a pull request. The map is
// built from the traces here, by this checkout's own build, and the change
// is measured from the traced tree's listing, so nothing is fetched. The
// traced workflows' gate shape comes with the listing (the tree command).
// tracesFile is a gate trace's traces, or a map already built from them
// (a .json, what gate-map.yml keeps for pull requests, #4009).
function pick(tracesFile, treeFile, commit, gate) {
  const map = /\.json$/.test(tracesFile) ? JSON.parse(fs.readFileSync(tracesFile, 'utf8')) : build(tracesFile, REPO, commit);
  if (map.commit !== commit) { throw new Error('the map is of ' + map.commit + ', not ' + commit); }
  const read = readTreeFile(require('zlib').gunzipSync(fs.readFileSync(treeFile)));
  const base = read.tree;
  const head = parseTree(git(['ls-tree', '-r', '-z', '--full-tree', 'HEAD']));
  const shape = { base: read.shape, head: shapeAt('HEAD') };
  const r = select({ map: map, gate: gate, base: map.commit, changes: changesBetween(base, head), baseFiles: [...base.keys()], headFiles: [...head.keys()], shape: shape });
  r.map = map;
  return r;
}

// ---- the content checks (#5191, stage 4) -------------------------------------

/*
  Nothing the content build writes is committed (Patrick's B on #5191): the
  content plugin and the tables out of the load order are the box's build,
  laid over each checkout by scripts/release/Get-ContentBuild.ps1, and git
  does not see them. So a change between two builds is no change between two
  trees, and select above cannot see it.

  checks: the gate harnesses a new build can affect, as if every file it
  writes changed in place (select, with those as the change). Every harness
  that cannot be cleared by its reads, one that always runs or that the map
  does not name, is one. The merge release runs these over the build of the
  merge before anything carries it.

  stale: on a checkout whose content inputs are not the newest build's (a
  pull request that changes a source, a builder or a script a builder
  loads), the content checks whose result there says nothing about the
  change: each reads the build, which is of the old inputs, and a changed
  input beside it, so one that holds a table to its source fails until the
  box builds the new one. The map says so for a harness it traced. For one
  it cannot clear (always run, or not in the map) its own text decides,
  with the text of each file of this repository it requires: naming a
  file the build writes, or a folder the build writes into that git holds
  nothing in, or such a folder by its own name as a part of a path.join.
  The merge release runs them all over the merge's own build before
  anything carries it.

  A LISTING IS NO READ (#10173). A harness is held back only when it opens
  something of the build and something of the changed inputs, or a table
  came or went beside what it reads (builtWrites below). A folder it only
  listed counts for the names in it, never for the size and times a file in
  it now has. By the argument at the top of this file such a harness ends
  the same way over either build, or over either version of the input, so
  over this one it judges the rest of the change as it always does. Until
  then the listing counted as a read: test-temp-folder.ps1 opens no built
  file, but it listed tests/fixtures, where one lies, and scripts/dev, where
  an input had changed, so it was left out of the queue's run of #10136 and
  first failed, on the script that change added in scripts/ops, for the
  next pull request.

  A TABLE OF AN OLDER SOURCE (#9569). When the gate hands the build's tables
  that are of an older source (Get-ThornswoodStaleWrites: what a game step
  builds from a changed tool, read or load order, and what reads it), a
  harness that opens one of those and reads anything the change changed is
  held back too, input or not. A game step reads the plugins in the load
  order the records make, so a harness holding the gamemode to its table
  reads no input itself: PR 10739 took 36 plugins out of
  records/collection-dropped.json and changed the gamemode's crops, and
  test-3141-world-produce.js and test-milk.js ran over main's harvests.json
  and hunts.json, which still had theirs. Held back here, they still run in
  the merge queue, over the build of the merge itself (queue-content.yml).

  The files it requires count because a harness reads the build through
  them, and so does test code it names by its path and runs or compiles
  itself, not by require (#7819). test-merchant-role-stage.js reads the tables through
  tests/gamemode-tables.js, which loads scripts/dev/GamemodeTables.js, and
  only that one names game/gamemode-tables. It did not pass when main's map
  was traced, so the map could not clear it, and on its own text it ran over
  the old build in the queue and stopped there on commission rows that build
  did not have yet.

  writes: the files and folders the build writes; inputs: the paths its key
  is made of (scripts/mods/ContentPaths.ps1), a folder for all under it. The
  change in them is measured from the commit the build was made of
  (content-build.json names it) to this checkout's HEAD, so a change main
  made since the map was traced, which the build already carries, is none.
*/
function under(p, roots) { const l = lower(p); return roots.some(r => { const q = lower(r); return l === q || l.startsWith(q + '/'); }); }
function writtenFiles(writes, files) {
  const out = [];
  for (const w of writes) {
    const inside = files.filter(f => lower(f).startsWith(lower(w) + '/'));
    if (inside.length) { out.push(...inside); } else { out.push(w); }
  }
  return [...new Set(out)];
}
function contentChecks(map, gate, files, writes) {
  const paths = new Set(writtenFiles(writes, files));
  // Git has no list of books in a generated folder. Include the ones a
  // trace read even when it never opened the folder itself (#10068).
  const folders = writes.filter(w => !path.extname(w));
  if (folders.length) {
    for (const n of gate) {
      const h = entryOf(map, n);
      if (!h || h.always) { continue; }
      for (const p of h.reads.concat(h.lists || [])) {
        if (under(p, folders)) { paths.add(p); }
      }
    }
  }
  return select({ map: map, gate: gate, changes: [...paths].map(p => ({ status: 'M', path: p })), baseFiles: files, headFiles: files });
}
function harnessFile(name) { return name.indexOf('/') >= 0 ? path.join(REPO, name) : path.join(REPO, 'tests', name); }
// The code files of this repository a file names: by a relative require, and
// by its path when the file is test code, in a tests folder, the way a
// harness runs another's fixture in a sandbox or compiles it itself (#7819).
// test-merchant-roster-runtime.js runs test-merchant-trading.js's fixture in
// a vm, and test-6869-board-submission-intent.js compiles
// test-6869-board-submission-page.js; neither requires what it runs, so
// until #7819 their text named nothing the build writes, and over the older
// build in the queue both stopped on the FIRE_SPOTS table the gamemode they
// boot reads as it loads. Product code named by its path is not followed:
// game/gamemode.js names its tables' folder, and a harness that reads the
// gamemode as text, or lifts a block out of it, reads no table (measured on
// 30 Nov 2026: following it held 131 more of the 1073 .js harnesses). A
// path is a path.join of __dirname and string parts, or one string, from the
// file's folder. Only a .js file that is there counts.
function namedCode(file, text) {
  const dir = path.dirname(file), out = [];
  const add = (to) => { if (/\.(c|m)?js$/i.test(to) && out.indexOf(to) < 0) { out.push(to); } };
  const testCode = (to) => /(^|[\\/])tests[\\/][^\\/]+$/.test(path.relative(REPO, to));
  const re = /require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
  let r;
  while ((r = re.exec(text))) {
    const to = path.resolve(dir, r[1]);
    const hit = [to, to + '.js', path.join(to, 'index.js')].find(x => { try { return fs.statSync(x).isFile(); } catch (e) { return false; } });
    if (hit) { add(hit); }
  }
  const named = [];
  const joined = /join\(\s*__dirname((?:\s*,\s*'[^'\n]*'|\s*,\s*"[^"\n]*")+)\s*\)/g;
  while ((r = joined.exec(text))) {
    named.push(path.resolve(dir, ...[...r[1].matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)].map(m => (m[1] !== undefined ? m[1] : m[2]))));
  }
  const one = /['"]((?:\.{1,2}\/)?[\w.\/-]+\.(?:c|m)?js)['"]/g;
  while ((r = one.exec(text))) { named.push(path.resolve(dir, r[1])); }
  for (const to of named) { if (testCode(to)) { add(to); } }
  return out.filter(x => { try { return fs.statSync(x).isFile(); } catch (e) { return false; } });
}
// The test code a .ps1 file runs, a harness or a helper (#9569, #10856):
// called with & or a dot, or given to -File or node, where it is named or by
// the variable its path was put in. test-4233-tests-cannot-pass-blind.ps1
// runs test-collection-revision-2.ps1, and only the child names what the
// build writes, so until 28 Dec 2026 the queue held the child back over an
// older build and ran the parent, which ran the child there and stopped. One
// that is only read as text, or named in a list, is no run. The path is the
// quoted parts of its line, from the file's folder or the repository's root.
// Only a file that is there, in a tests folder, counts.
function ranHarnesses(file, text) {
  const out = [], roots = [path.dirname(file), REPO];
  const code = text.replace(/<#[\s\S]*?#>/g, '').split('\n').filter(l => !/^\s*#/.test(l));
  const runsVariable = (v) => code.some(l => new RegExp('(?:&|-File\\b|\\bnode\\b|^\\s*\\.\\s)[\\s\'",+(]*\\$' + v + '\\b', 'i').test(l));
  for (const line of code) {
    const parts = [];
    for (const m of line.matchAll(/'([^']*)'|"([^"]*)"/g)) {
      const part = (m[1] !== undefined ? m[1] : m[2]).replace(/\\/g, '/');
      parts.push(part);
      if (!/(^|\/)[\w.-]+\.(ps1|js)$/.test(part)) { continue; }
      const put = /^\s*\$(\w+)\s*=/.exec(line);
      if (!/(?:&\s*\(|-File\s|\bnode\s|^\s*\.\s)[^;|]*$/i.test(line.slice(0, m.index)) && !(put && runsVariable(put[1]))) { continue; }
      const tried = roots.map(r => path.resolve(r, part)).concat(roots.map(r => path.resolve(r, parts.join('/'))));
      const hit = tried.find(x => { try { return fs.statSync(x).isFile(); } catch (e) { return false; } });
      if (hit && /(^|[\\/])tests[\\/][^\\/]+$/.test(path.relative(REPO, hit)) && out.indexOf(hit) < 0) { out.push(hit); }
    }
  }
  return out;
}
// A harness's file and every code file of this repository it names, by
// namedCode, or runs, by ranHarnesses, and each of theirs: the files that say
// what it reads.
function requiredFiles(file) {
  const seen = [], todo = [path.resolve(file)];
  const root = path.resolve(REPO) + path.sep;
  while (todo.length && seen.length < 200) {
    const f = todo.shift();
    if (seen.indexOf(f) >= 0) { continue; }
    let text;
    try { text = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    seen.push(f);
    // Code only: a data file a harness requires is what it reads, not what
    // says where it reads, and plugin names stand in its rows.
    const hits = /\.(c|m)?js$/i.test(f) ? namedCode(f, text) : /\.ps1$/i.test(f) ? ranHarnesses(f, text) : [];
    for (const hit of hits) {
      if (hit.startsWith(root) && seen.indexOf(hit) < 0 && todo.indexOf(hit) < 0) { todo.push(hit); }
    }
  }
  return seen.length ? seen : [path.resolve(file)];
}
// The files a chain of content-tables.json says its steps write, each once,
// as ContentPaths.ps1 lists them.
function chainWrites(text) {
  const out = [];
  for (const s of (JSON.parse(text).steps || [])) {
    for (const w of (s.writes || [])) { if (out.indexOf(String(w)) < 0) { out.push(String(w)); } }
  }
  return out;
}
/*
  builtWrites: what the build holds, as the chain of its own commit writes
  it. A table this change's chain writes and that one did not is missing
  from the build, and one it no longer writes is still there: the folder
  of tables over the build is not the one this change's code reads. The
  gamemode reads a table by the name its code asks for, and refuses to
  load without it, so with this change's CLIMATE_CELLS.json missing every
  harness that boots the gamemode or reads its tables stopped over the old
  build ("is not there", ENOENT), though each read only tables that were
  there when it was traced (#8984). Until #9036 (19 Dec) a step of the
  chain read game/gamemode.js, and a new table's pull request changes that
  file, so the rule above held them back by that read; now nothing did. So
  a traced content check that reads anything in, or lists, a folder that
  gains or loses a table is held back too.
*/
function staleChecks(map, gate, base, head, writes, inputs, builtWrites, staleWrites) {
  const files = [...head.keys()];
  const checks = contentChecks(map, gate, files, writes);
  const all = changesBetween(base, head);
  const changed = all.filter(c => under(c.path, inputs));
  const out = { run: [], why: {}, changed: changed.length };
  if (!changed.length) { return out; }
  const opens = new Set(select({ map: map, gate: checks.run, restat: false, changes: writtenFiles(writes, files).map(p => ({ status: 'M', path: p })), baseFiles: files, headFiles: files }).run);
  const reach = select({ map: map, gate: checks.run, restat: false, changes: changed, baseFiles: [...base.keys()], headFiles: files });
  // A table of an older source (staleWrites, Get-ThornswoodStaleWrites) held
  // to anything this change changed, input or not: the gamemode's lists of
  // what grows against harvests.json, where the old build still has the 36
  // plugins revision 7 took out (#9569). Such a harness need read no input
  // itself, as the plugins come to the step by the load order.
  const opensOld = staleWrites ? select({ map: map, gate: checks.run, restat: false, changes: writtenFiles(staleWrites, files).map(p => ({ status: 'M', path: p })), baseFiles: files, headFiles: files }) : { run: [], why: {} };
  const reachAll = staleWrites ? select({ map: map, gate: checks.run, restat: false, changes: all, baseFiles: [...base.keys()], headFiles: files }) : { run: [], why: {} };
  const named = (list) => (list || []).filter(w => path.extname(w));
  const among = (list, w) => list.some(x => lower(x) === lower(w));
  const had = named(builtWrites), has = named(writes);
  const moved = builtWrites ? has.filter(w => !among(had, w)).map(w => [w, 'adds'])
    .concat(had.filter(w => !among(has, w)).map(w => [w, 'no longer writes'])) : [];
  // A step that writes a whole folder does not name its individual files.
  // A new recipe can add a book there without changing the chain. A page
  // can link it, and the old trace saw only the old books (#10068).
  // In a folder that is all build (game/gamemode-tables) a read of any
  // table is a read of the set; in one git holds files in (game/data) only
  // the folder's listing, or the file itself, is.
  const allBuild = (d) => !files.some(f => lower(f).startsWith(lower(d) + '/'));
  const whole = writes.filter(w => !path.extname(w) && allBuild(w));
  const beside = (h) => {
    const reads = h.reads.concat(h.lists || []);
    for (const d of whole) {
      const read = reads.find(p => under(p, [d]));
      if (read) { return 'reads ' + read + ', and the build writes all of ' + d; }
    }
    for (const [w, how] of moved) {
      const d = w.split('/').slice(0, -1).join('/');
      const r = allBuild(d) ? reads.find(x => under(x, [d]))
        : (h.lists || []).concat(h.reads || []).find(x => lower(x) === lower(d) && (h.lists || []).indexOf(x) >= 0) ||
          (h.reads || []).find(x => lower(x) === lower(w));
      if (r) { return 'reads ' + r + ', and this change ' + how + ' ' + w + ' beside it, which the build ' + (how === 'adds' ? 'has not got' : 'still holds'); }
    }
    return '';
  };
  // A folder the build writes into and git holds nothing in, such as
  // game/gamemode-tables, is all build: a harness that names it reads the
  // build though it names no one file in it. test-5191-gamemode-tables.js
  // lists that folder and holds it to the gamemode's table() calls, so a
  // pull request that adds a table failed it over the old build (#6893).
  // A folder the chain writes whole, docs/systems/lists, is one too, by its
  // own path. Until #10028 only the folders round a named file counted, so
  // test-4443-profession-counts.js, which joins 'lists' to a path and had
  // not passed when main was traced, ran over a build with no Wardweaver
  // book and stopped the merge queue.
  const folders = [...new Set(writes.map(w => (path.extname(w) ? w.split('/').slice(0, -1).join('/') : w)))]
    .filter(d => d && !files.some(f => lower(f).startsWith(lower(d) + '/')));
  // And such a folder by its own name as a part of a path.join, as a harness
  // lays it beside the gamemode it boots: test-server-tick-cost.js copies
  // path.join(path.dirname(SRC), 'gamemode-tables'), the tables the gamemode
  // reads as it loads, and names no other path of the build (#7819).
  // A statement ends at its line in anything but JavaScript, where nothing
  // else marks the end of the join the name has to be in, and Python's
  // ', '.join(...) puts words together, not a path.
  const segments = folders.map(d => d.split('/').pop());
  const inJoin = (text, file) => segments.find(s => new RegExp('(?<![\'"]\\.)join\\([^;' + (/\.(c|m)?js$/i.test(file) ? '' : '\\n') + ']*?[\'"]' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\'"]').test(text));
  const marks = writes.map(w => (path.extname(w) ? path.basename(w) : w)).concat(folders);
  for (const n of checks.run) {
    const h = entryOf(map, n);
    if (h && !h.always) {
      const old = opensOld.run.indexOf(n) >= 0 && reachAll.run.indexOf(n) >= 0
        ? 'the build made that table of an older source, beside what this change changed (' + reachAll.why[n] + ')' : '';
      const by = opens.has(n) && reach.run.indexOf(n) >= 0 ? reach.why[n] : old || beside(h);
      if (by) { out.run.push(n); out.why[n] = checks.why[n] + ', and ' + by; }
      continue;
    }
    let m = null, by = '';
    for (const f of requiredFiles(harnessFile(n))) {
      let text = '';
      try { text = fs.readFileSync(f, 'utf8'); } catch (e) { text = ''; }
      m = marks.find(k => text.indexOf(k) >= 0 || text.indexOf(k.split('/').join('\\')) >= 0);
      if (!m) { const s = inJoin(text, f); if (s) { m = s + ' in a path'; } }
      if (m) { by = f === path.resolve(harnessFile(n)) ? '' : ' through ' + path.relative(REPO, f).split(path.sep).join('/'); break; }
    }
    if (m) { out.run.push(n); out.why[n] = (h ? 'the map cannot clear it (' + h.always + ')' : 'not in the read map') + ', and it names ' + m + by + ', which the build writes'; }
  }
  return out;
}
function readList(file) { return fs.readFileSync(file, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean); }
function loadMap(tracesFile, commit) {
  // '-': no map, so every harness is one the map cannot clear.
  if (tracesFile === '-') { return null; }
  const map = /\.json$/.test(tracesFile) ? JSON.parse(fs.readFileSync(tracesFile, 'utf8')) : build(tracesFile, REPO, commit);
  if (map.commit !== commit) { throw new Error('the map is of ' + map.commit + ', not ' + commit); }
  return map;
}

// ---- compose: a merge queue build's map, from its base's and its own trace (#5961)

/*
  THE QUEUE'S MAP (#5961). Until 7 Dec 2026 main's map came only from
  gate-map.yml, at night and after a merge that forces the whole gate, while
  main took about four merges an hour. A pull request measures its change
  from the traced tree, so every merge since the map counted as its own, and
  its pick ran 1,533 of 1,785 harnesses for two site files (run
  47763933919). So the merge queue's build, which runs the whole gate on the
  tree that lands, keeps a map of that tree too.

  It traces only what it has to. Its pick measures the group's change from
  the newest map (base), as a pull request's does, and every harness that
  change reaches, every one that always runs and every one the base does not
  name runs on a share under the trace (Run-Gate.ps1 -Pick): ETW on Windows,
  eBPF on Linux since #8975, whose entries say platform linux. The rest
  read nothing the change touched, so by the argument at the top of this
  file each makes the same calls on this tree as on the base's and reads the
  same paths: its base entry is its entry here, unchanged. compose puts the two together: a traced harness's new
  entry, else its base entry when the change cannot reach it. A harness
  neither traced nor carried (a content check the run left out, since the
  content build is not of this tree, Run-Gate.ps1 -Content) always runs,
  saying why. When every gate harness was traced no base is needed.

  base: a Windows map that saw the enumerations, and readTreeFile of its
  tree; traced: build of this run's traces; headTree, headShape: this tree.
*/
function compose(opts) {
  const traced = opts.traced, gate = opts.gate, base = opts.base;
  const enumerated = m => !!m && m.format === 1 && m.platform === 'windows' && m.listings === 'enumerated';
  // This run's traces: a Windows trace that saw the enumerations, eBPF
  // traces of Linux shares (#8975), or both; every entry not a Linux one is
  // then of a Windows trace that saw them.
  const linuxOnly = !!traced && traced.format === 1 && traced.platform === undefined && Object.values(traced.harnesses).every(h => h.platform === 'linux');
  if (!enumerated(traced) && !linuxOnly) { throw new Error('this run\'s traces are not a Windows trace that saw the enumerations, nor eBPF traces of Linux shares'); }
  const untraced = gate.filter(n => !traced.harnesses[n]);
  let r = null;
  if (untraced.length) {
    if (!enumerated(base)) { throw new Error(untraced.length + ' gate harnesses were not traced, and there is no Windows base map that saw the enumerations to carry their reads from'); }
    r = select({ map: base, gate: gate, base: base.commit, changes: changesBetween(opts.baseTree.tree, opts.headTree), baseFiles: [...opts.baseTree.tree.keys()], headFiles: [...opts.headTree.keys()], shape: { base: opts.baseTree.shape, head: opts.headShape } });
    if (r.full) { throw new Error(untraced.length + ' gate harnesses were not traced, and the change from the base map\'s tree reaches the whole gate (' + r.reasons.join('; ') + '), so no reads carry'); }
  }
  const skipped = new Set(r ? r.skipped : []);
  const harnesses = {};
  const counts = { traced: 0, carried: 0, always: 0 };
  for (const n of gate) {
    if (traced.harnesses[n]) { harnesses[n] = traced.harnesses[n]; counts.traced++; continue; }
    const was = base.harnesses[n];
    if (skipped.has(n)) { harnesses[n] = was; counts.carried++; continue; }
    harnesses[n] = { always: 'not traced on ' + opts.commit.slice(0, 8) + ', and the change from the map of ' + base.commit.slice(0, 8) + ' reaches it (' + r.why[n] + ')', seconds: was ? was.seconds : undefined };
    counts.always++;
  }
  const map = { format: 1, commit: opts.commit, tracer: traced.tracer, platform: 'windows', listings: 'enumerated', harnesses: harnesses };
  if (r) { map.from = base.commit; }
  return { map: map, counts: counts };
}

// The folder Gate-Map.ps1 -Fetch writes, as gate-map.yml keeps it, for this
// run's commit: <key>.map.json from compose, <key>.tree.gz, the base's
// platforms file carried (which harnesses Linux runs as fully as Windows is
// measured at night, beside gate-map.yml's trace, and a pull request has
// read the night's since #5293) less the verdicts of harnesses whose own
// file changed since (#10718), and latest.json. baseDir '-' when every gate
// harness was traced.
function composeFolder(baseDir, tracesFile, commit, gate, outDir, key) {
  if (!/^[0-9a-f]{40}$/.test(commit || '')) { throw new Error('no full commit to name the map by (' + commit + ')'); }
  if (!/^\d+-\d+$/.test(key || '')) { throw new Error('no run key to name the map by (' + key + ')'); }
  const head = git(['rev-parse', 'HEAD']).toString().trim();
  if (head !== commit) { throw new Error('the checkout is ' + head + ', not ' + commit); }
  let base = null, baseTree = null, plat = null;
  if (baseDir !== '-') {
    const latest = JSON.parse(fs.readFileSync(path.join(baseDir, 'latest.json'), 'utf8'));
    base = JSON.parse(fs.readFileSync(path.join(baseDir, latest.key + '.map.json'), 'utf8'));
    if (base.commit !== latest.commit) { throw new Error('the base map is of ' + base.commit + ', and its latest.json names ' + latest.commit); }
    baseTree = readTreeFile(require('zlib').gunzipSync(fs.readFileSync(path.join(baseDir, latest.key + '.tree.gz'))));
    const pf = path.join(baseDir, latest.key + '.platforms.json');
    if (fs.existsSync(pf)) {
      const p = JSON.parse(fs.readFileSync(pf, 'utf8'));
      if (p.commit === base.commit) { plat = p; }
    }
  }
  const headTree = parseTree(git(['ls-tree', '-r', '-z', '--full-tree', 'HEAD']));
  const r = compose({ base: base, baseTree: baseTree, traced: build(tracesFile, REPO, commit), gate: gate, commit: commit,
    headTree: headTree, headShape: shapeAt('HEAD') });
  if (plat) { plat = heldPlatforms(plat, baseTree.tree, headTree).platforms; }
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, key + '.map.json'), JSON.stringify(r.map, null, 1) + '\n');
  fs.writeFileSync(path.join(outDir, key + '.tree.gz'), treeBytes('HEAD').gz);
  if (plat) { fs.writeFileSync(path.join(outDir, key + '.platforms.json'), JSON.stringify(Object.assign({}, plat, { commit: commit, measured: plat.measured || plat.commit }), null, 1) + '\n'); }
  const read = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify({ commit: commit, key: key, read: read }) + '\n');
  return { counts: r.counts, from: base ? base.commit : '', platforms: !!plat };
}

// ---- platforms: which harnesses Linux runs as fully as Windows (#5293) -----

/*
  The gate map's nightly run (gate-map.yml) runs the whole gate twice, on
  GitHub's Windows runner under the trace and on its Linux runner, each with
  Nightly-Harnesses.ps1 -StartLog. A harness may run on Linux in a pull
  request's checks only when, that night, it passed on both, every SKIP or
  NOT RUN line it said on Linux it said on Windows too, and it printed at
  least as many passing lines (PASS or ok) on Linux as on Windows: then Linux
  ran all of what Windows ran, and a check that quietly does less off
  Windows, printing no SKIP, still shows as fewer passes. Anything else stays on Windows, and says why: it failed on
  either, it was not in both runs, or it skipped on Linux something it ran on
  Windows (a Windows PowerShell 5.1 run, a compiler, a Windows API). A harness
  the map has no line for (a new one) runs on Windows.
*/
function readEnds(file) {
  const out = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) { continue; }
    let o;
    try { o = JSON.parse(line); } catch (e) { throw new Error(file + ' has a line that is not JSON: ' + line.slice(0, 80)); }
    if (o && typeof o.name === 'string' && Object.prototype.hasOwnProperty.call(o, 'code')) { out.set(o.name, o); }
  }
  return out;
}
function platforms(windowsStarts, linuxStarts, commit) {
  const win = readEnds(windowsStarts), lin = readEnds(linuxStarts);
  const harnesses = {};
  for (const name of [...new Set([...win.keys(), ...lin.keys()])].sort()) {
    const w = win.get(name), l = lin.get(name);
    let why = '';
    if (!w) { why = 'did not run on Windows that night'; }
    else if (!l) { why = 'did not run on Linux that night'; }
    else if (w.code !== 0) { why = 'did not pass on Windows that night (exit ' + w.code + ')'; }
    else if (l.code !== 0) { why = 'did not pass on Linux (exit ' + l.code + ')'; }
    else if (!Array.isArray(l.skips) || !Array.isArray(w.skips)) { why = 'its runs did not say which SKIP lines it printed'; }
    else if (typeof l.passes !== 'number' || typeof w.passes !== 'number') { why = 'its runs did not count their passing lines'; }
    else {
      const more = l.skips.filter(x => w.skips.indexOf(x) < 0);
      if (more.length) { why = 'says on Linux what it does not on Windows: ' + more[0]; }
      else if (l.passes < w.passes) { why = 'passed ' + l.passes + ' checks on Linux and ' + w.passes + ' on Windows'; }
    }
    // The SKIP lines the verdict was measured with (both runs said them), for
    // a later run to be held to when a helper changed (measuredSkips below).
    harnesses[name] = why ? { linux: false, why: why } : { linux: true, skips: l.skips };
  }
  const all = Object.values(harnesses);
  return { format: 1, commit: commit || '', linux: all.filter(h => h.linux).length, windows: all.filter(h => !h.linux).length, harnesses: harnesses };
}
/*
  WHOSE CASE FILES CHANGED (#11156): each harness that is the only test code
  to name the folder of a changed file, with that file. The folder lies under
  a tests folder (launcher/tests/voice-page, tests/fixtures/8986), so a
  helper beside the harnesses, such as tests/Launcher-Csc.ps1, is in none. A
  file deeper than the folder that is named belongs to that folder. One that
  two harnesses name, or a helper does, is shared and is nobody's own.

  The code says it and not the map: the map cannot clear every harness, and
  a check that reads the whole tree is in it as a reader of every folder.
  Compare the path from the test's folder or the repository root. Two
  products can both have a folder named turn. Read test code just once
  even if many cases changed in the same folder.
*/
function readTestCode(file) {
  try { return fs.readFileSync(path.join(REPO, file), 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') { return ''; } throw e; }
}
function caseOwners(changes, headFiles, textOf = readTestCode) {
  const out = new Map(), folders = new Map(), cases = [];
  for (const { path: file } of changes) {
    const test = /^((?:[^/]+\/)?tests)\/.+\/[^/]+$/.exec(file);
    if (!test) { continue; }
    const dirs = [];
    for (let d = path.posix.dirname(file); d !== test[1]; d = path.posix.dirname(d)) {
      const key = lower(d);
      if (!folders.has(key)) { folders.set(key, new Set()); }
      dirs.push(folders.get(key));
    }
    cases.push({ file, dirs });
  }
  if (!cases.length) { return out; }
  const names = [...new Set([...folders.keys()].map(d => path.posix.basename(d)))];
  function record(from, target) {
    for (let d = lower(target); d.includes('/'); d = path.posix.dirname(d)) {
      const readers = folders.get(d);
      if (readers && !lower(from).startsWith(d + '/')) { readers.add(from); }
    }
  }
  for (const p of headFiles) {
    if (!CODE.test(p) || !/^(?:[^/]+\/)?tests\//.test(p)) { continue; }
    const text = textOf(p);
    const folded = lower(text);
    if (!names.some(n => folded.includes(n))) { continue; }
    const code = /\.(c|m)?js$/i.test(p) ? text.replace(/^[ \t]*\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm, '') : text.replace(/<#[\s\S]*?#>|^[ \t]*#.*$/gm, '');
    const dir = path.posix.dirname(p);
    // Join parts in path.join, Combine and nested Join-Path calls.
    // The Python fixture loader takes a module name before its path.
    const joined = code.replace(/\bmodule\(\s*['"][^'"\n]+['"]\s*,/g, 'module(').replace(/['"]\s*[),]\s*['"]/g, '/');
    for (const match of joined.matchAll(/['"]([\w.\\/-]+)['"]/g)) {
      const part = lower(match[1]).replace(/\\/g, '/').replace(/^\/+/, '');
      record(p, path.posix.join(dir, part));
      if (part.includes('tests/')) { record(p, path.posix.normalize(part)); }
    }
  }
  for (const { file, dirs } of cases) {
    for (const readers of dirs) {
      if (!readers.size) { continue; }
      const [reader] = readers;
      if (readers.size === 1 && /^test-/.test(path.posix.basename(reader)) && !out.has(reader)) { out.set(reader, file); }
      break;
    }
  }
  return out;
}
/*
  A VERDICT IS ABOUT ONE FILE (#10718). It says what the harness's own file
  did on Linux the night it was measured. A change to that file can add a
  check only Windows can run, which says SKIP on a Linux share, and the
  harness counts as passed: test-9863-dev-install.ps1 gained one that way and
  ran on no Windows share (run 52322878295). So a harness keeps its verdict
  only while its file is the one in the tree the verdict is for, and runs on
  Windows from the change until the gate map measures the new file. Both a
  pick (this change's HEAD) and the queue's map (the tree that lands, below)
  hold the verdicts to that, so one that is kept is always about the file in
  its map's own tree.

  Its own case files count as its own file (#11156): #11147 changed only
  launcher/tests/turn-permission-refresh/TurnPermissionCases.cs, for a loss
  on Windows, and the harness that compiles it ran on Linux alone and passed.
  Which files are its own, caseOwners says. Other code it loads does not
  count here: a changed helper is held another way (measuredSkips below).

  base: the tree of the file's commit; head: the tree to hold it to, which
  is the checkout's; textOf: a file of it as text, for a harness to stand in.
*/
function heldPlatforms(plat, base, head, textOf) {
  const harnesses = {}, changed = [];
  const cases = caseOwners(changesBetween(base, head), head.keys(), textOf);
  for (const [name, h] of Object.entries(plat.harnesses)) {
    const file = name.indexOf('/') >= 0 ? name : 'tests/' + name;
    const was = base.get(file);
    const same = was !== undefined && was === head.get(file);
    if (!h.linux || (same && !cases.has(file))) { harnesses[name] = h; continue; }
    harnesses[name] = { linux: false, why: (same ? 'its case file ' + cases.get(file) : 'its file') + ' is not the one its Linux run was measured on' };
    changed.push(name);
  }
  const all = Object.values(harnesses);
  return { platforms: Object.assign({}, plat, { linux: all.filter(h => h.linux).length, windows: all.filter(h => !h.linux).length, harnesses: harnesses }), changed: changed };
}

/*
  A CHANGED HELPER (#10734). A harness can also lose a check on Linux through
  code it loads: a helper that now skips a part there. Sending every harness
  that loads a changed helper to Windows would hold that, but about 100 load
  tests/Launcher-Csc.ps1 and about 100 tests/Windows.ps1. So they stay on
  Linux, and the share holds each to the SKIP and NOT RUN lines its measured
  run said: one that says another fails there (Nightly-Harnesses.ps1
  -MeasuredSkips), since nothing ran that part.

  A helper is code in a tests folder that is no harness. Which harnesses load
  a changed one is what the map says they read; one the map cannot clear
  (it always runs, or is not named) counts as loading it. One whose platforms
  file does not say its lines (from before they were kept) has nothing to be
  held to, so it runs on Windows.

  A helper that quietly checks less and says no SKIP is not seen here. The
  gate map sees it, by its count of passing lines.
*/
function measuredSkips(plat, map, base, head) {
  const helpers = new Set(changesBetween(base, head).map(c => c.path)
    .filter(p => CODE.test(p) && /^([^/]+\/)?tests\//.test(p) && !/^test-/.test(path.posix.basename(p))).map(lower));
  const out = { helpers: helpers.size, skips: {}, unknown: [] };
  if (!helpers.size) { return out; }
  for (const [name, v] of Object.entries(plat.harnesses)) {
    if (!v.linux) { continue; }
    const h = entryOf(map, name);
    if (h && !h.always && !h.reads.some(r => helpers.has(lower(r)))) { continue; }
    if (Array.isArray(v.skips)) { out.skips[name] = v.skips; } else { out.unknown.push(name); }
  }
  return out;
}

if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
}
// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  const [cmd, a, b, c, d, e] = process.argv.slice(2);
  if (cmd === 'build' && a && b) {
    const map = build(a, REPO, c);
    fs.writeFileSync(b, JSON.stringify(map, null, 1) + '\n');
    const all = Object.values(map.harnesses);
    console.log(`wrote ${b}: ${all.length} harnesses, ${all.filter(h => !h.always).length} mapped, ${all.filter(h => h.always).length} always run`);
  } else if (cmd === 'join' && a && b) {
    const from = process.argv.slice(4);
    let r;
    try { r = joinTraces(a, from); } catch (err) { console.error('no joined traces: ' + err.message); return 1; }
    console.log(`wrote ${a}: ${r.harnesses} harnesses traced, from ${r.files} shares`);
  } else if (cmd === 'platforms' && a && b && c) {
    const p = platforms(a, b, d);
    fs.writeFileSync(c, JSON.stringify(p, null, 1) + '\n');
    console.log(`wrote ${c}: ${p.linux} harnesses run on Linux as fully as on Windows, ${p.windows} stay on Windows`);
    for (const [n, h] of Object.entries(p.harnesses)) { if (!h.linux) { console.log('  Windows: ' + n + ': ' + h.why); } }
  } else if (cmd === 'linux' && a && b && c && d && e && process.argv[8]) {
    // linux <platforms.json> <tree.gz> <commit> <out.txt> <map.json> <skips.json>
    const p = JSON.parse(fs.readFileSync(a, 'utf8'));
    if (p.commit !== c) { throw new Error('the platforms file is of ' + p.commit + ', not ' + c); }
    const base = readTreeFile(require('zlib').gunzipSync(fs.readFileSync(b))).tree;
    const head = parseTree(git(['ls-tree', '-r', '-z', '--full-tree', 'HEAD']));
    const r = heldPlatforms(p, base, head);
    const m = measuredSkips(r.platforms, loadMap(e, c), base, head);
    fs.writeFileSync(d, Object.entries(r.platforms.harnesses).filter(x => x[1].linux && m.unknown.indexOf(x[0]) < 0).map(x => x[0] + '\n').join(''));
    fs.writeFileSync(process.argv[8], JSON.stringify(m.skips) + '\n');
    for (const n of r.changed) { console.log('  Windows: ' + n + ': ' + r.platforms.harnesses[n].why); }
    for (const n of m.unknown) { console.log('  Windows: ' + n + ': a test helper it can load changed, and its platforms file does not say what it skipped on Linux'); }
    if (m.helpers) { console.log(`${m.helpers} test helper(s) changed: ${Object.keys(m.skips).length} harnesses that can load one are held on Linux to the SKIP lines their measured runs said.`); }
  } else if (cmd === 'select' && a && b) {
    const map = JSON.parse(fs.readFileSync(a, 'utf8'));
    const base = git(['rev-parse', map.commit]).toString().trim(), head = git(['rev-parse', b]).toString().trim();
    const gate = readGate(c);
    const r = select({ map: map, gate: gate, base: base, changes: diff(base, head), baseFiles: treeFiles(base), headFiles: treeFiles(head), shape: { base: shapeAt(base), head: shapeAt(head) } });
    if (r.full) { console.error('FULL ' + r.reasons.join('; ')); }
    for (const n of r.notes) { console.error(n); }
    console.error(`${r.run.length} of ${gate.length} gate harnesses to run`);
    for (const n of r.run) { console.log(n); }
  } else if (cmd === 'tree' && a && b) {
    const t = treeBytes(a);
    fs.writeFileSync(b, t.gz);
    console.log('the gate\'s shape in ' + a + '\'s build workflows: ' + (t.shape || 'none, so a pull request that changes them runs the whole gate'));
  } else if (cmd === 'pick' && a && b && c && d && e) {
    const gate = readGate(d);
    const r = pick(a, b, c, gate);
    fs.writeFileSync(e, r.run.map(n => n + '\n').join(''));
    for (const n of r.notes) { console.log(n); }
    if (r.full) { console.log('The whole gate runs: ' + r.reasons.join('; ')); } else {
      console.log(`${r.run.length} of ${gate.length} gate harnesses can be affected by this change, measured from the gate traced on ${c.slice(0, 8)}; ${r.skipped.length} cannot and do not run.`);
      for (const n of r.run) { console.log('  runs ' + n + ': ' + r.why[n]); }
    }
  } else if (cmd === 'compose' && a && b && c && d && e && process.argv[8]) {
    // compose <base dir|-> <traces.jsonl.gz> <commit> <gate.txt> <out dir> <key>
    let r;
    try { r = composeFolder(a, b, c, readGate(d), e, process.argv[8]); } catch (err) { console.error('no map of ' + c.slice(0, 8) + ': ' + err.message); return 1; }
    console.log(`wrote the map of ${c.slice(0, 8)} into ${e}: ${r.counts.traced} harnesses traced here, ${r.counts.carried} carried from the map of ${r.from ? r.from.slice(0, 8) : 'nothing'} (the change cannot reach them), ${r.counts.always} always run (reached and not traced here)` + (r.platforms ? '; its platforms file carried' : '; no platforms file, so a pull request runs every harness on Windows'));
  } else if ((cmd === 'checks' || cmd === 'stale') && a && b && c && d && e && process.argv[8] && (cmd === 'checks' || process.argv[9])) {
    // checks <map> - <commit> <gate.txt> <writes.txt> <out.txt>
    // stale  <map> <built> <commit> <gate.txt> <writes.txt> <inputs.txt> <out.txt> [<stale writes.txt>]
    //   <built> the commit the newest content build was built from, fetched
    //   <stale writes.txt> the build's tables of an older source (Get-ThornswoodStaleWrites)
    const map = loadMap(a, c);
    const gate = readGate(d), writes = readList(e);
    const head = parseTree(git(['ls-tree', '-r', '-z', '--full-tree', 'HEAD']));
    let r;
    if (cmd === 'checks') {
      r = contentChecks(map, gate, [...head.keys()], writes);
      console.log(`${r.run.length} of ${gate.length} gate harnesses can be affected by a content build of ${writes.length} paths, measured on the gate traced on ${c.slice(0, 8)}.`);
    } else {
      const built = parseTree(git(['ls-tree', '-r', '-z', '--full-tree', b]));
      // What the build holds: these writes with the chain's part as the
      // build's own commit says it (the plugin and the catalogue are in both).
      // A tree with no chain (the harness's own small repositories) writes none.
      const CHAIN = 'scripts/mods/content-tables.json';
      const chainAt = (rev) => (git(['ls-tree', '--name-only', rev, '--', CHAIN]).toString().trim()
        ? chainWrites(git(['show', rev + ':' + CHAIN]).toString()) : []);
      const ours = chainAt('HEAD');
      const builtWrites = writes.filter(w => ours.indexOf(w) < 0).concat(chainAt(b));
      r = staleChecks(map, gate, built, head, writes, readList(process.argv[8]), builtWrites, process.argv[10] ? readList(process.argv[10]) : undefined);
      console.log(`${r.run.length} content checks read a content input changed since the build's ${b.slice(0, 8)} (${r.changed} changed), measured on the gate traced on ${c.slice(0, 8)}.`);
    }
    fs.writeFileSync(cmd === 'checks' ? process.argv[8] : process.argv[9], r.run.map(n => n + '\n').join(''));
    for (const n of r.run) { console.log('  ' + n + ': ' + r.why[n]); }
  } else {
    console.error('usage: Affected-Harnesses.js build <traces> <map.json> [commit] | join <out.jsonl.gz> <traces.jsonl.gz>... | select <map.json> <head> [gate.txt] | tree <rev> <tree.gz> | platforms <windows-starts.jsonl> <linux-starts.jsonl> <out.platforms.json> [commit] | linux <platforms.json> <tree.gz> <commit> <out.txt> <map.json> <skips.json> | pick <traces.jsonl.gz|map.json> <tree.gz> <commit> <gate.txt> <out.txt> | compose <base dir|-> <traces.jsonl.gz> <commit> <gate.txt> <out dir> <key> | checks <map> - <commit> <gate.txt> <writes.txt> <out.txt> | stale <map> <built> <commit> <gate.txt> <writes.txt> <inputs.txt> <out.txt>');
    return 2;
  }
}
module.exports = { compose: compose, composeFolder: composeFolder, contentChecks: contentChecks, staleChecks: staleChecks, chainWrites: chainWrites, platforms: platforms, heldPlatforms: heldPlatforms, measuredSkips: measuredSkips, build: build, joinTraces: joinTraces, readTraces: readTraces, select: select, parseTree: parseTree, readTreeFile: readTreeFile, changesBetween: changesBetween, pick: pick, gatePart: gatePart, gateShape: gateShape, WORKFLOWS: WORKFLOWS, FORCE: FORCE, PLATFORM: PLATFORM };
