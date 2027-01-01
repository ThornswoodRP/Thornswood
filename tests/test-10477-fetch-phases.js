#!/usr/bin/env node
/*
  test-10477-fetch-phases.js

      node tests/test-10477-fetch-phases.js

  On 27 Dec 2026 the jobs "Pick the gate harnesses" and "Pick the content
  checks" each used up their five minutes in one git fetch that logged
  nothing (#10477). Their checkout now keeps git's own trace, and the step
  after it says how long each phase of the fetch took, also when the job's
  limit cut the fetch off.

  This takes that step's script out of the workflows and runs it with pwsh
  over real fetches, from a git server of its own on 127.0.0.1 that stops
  answering at a chosen point. Git is still running and waiting when the
  script reads its trace, as it was in the jobs that were cut off. Whether
  GitHub starts the step after a job's limit is GitHub's to do and is not
  shown here.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, ok, saw) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (saw === undefined ? '' : '\n      saw: ' + String(saw).trim().split('\n').join('\n           '))); }
}

// ---- the two jobs ----------------------------------------------------------
const STEP = '      - name: Say where the fetch spent its time\n';
function job(file, key) {
  const t = fs.readFileSync(path.join(REPO, '.github', 'workflows', file), 'utf8').split('\r\n').join('\n');
  const m = new RegExp('\\n  ' + key + ':\\n[\\s\\S]*?(?=\\n  [a-z][\\w-]*:\\n|$)').exec(t);
  return m ? m[0] : '';
}
function stepOf(text) {
  const at = text.indexOf(STEP);
  if (at < 0) { return ''; }
  const rest = text.slice(at + STEP.length);
  const end = rest.search(/\n      (?:- |# )/);
  return end < 0 ? rest : rest.slice(0, end + 1);
}
const JOBS = [['build.yml', 'pick'], ['build-pr.yml', 'pick'], ['merge-release.yml', 'checks-pick']];
const steps = [];
for (const [file, key] of JOBS) {
  const text = job(file, key);
  const before = text.slice(0, Math.max(0, text.indexOf(STEP)));
  const checkout = before.slice(before.lastIndexOf('        uses: actions/checkout@'));
  yes(file + ': the job ' + key + ' traces its checkout, and never the HTTP headers the token travels in',
    ['GIT_TRACE', 'GIT_TRACE_PACKET', 'GIT_TRACE_PERFORMANCE'].every((n) => checkout.includes('\n          ' + n + ': ${{ runner.temp }}/fetch-trace.txt\n')) &&
    !/GIT_TRACE_CURL:|GIT_CURL_VERBOSE/.test(text));
  const step = stepOf(text);
  yes('  and the step right after it runs however the checkout ended, and cannot fail the job',
    step.startsWith('        if: ${{ always() }}\n        continue-on-error: true\n        shell: pwsh\n        run: |\n') &&
    !/\n      - /.test(checkout.replace(/\n+$/, '')), step.slice(0, 160));
  // The fetch is held to five minutes: by the job's limit, or, where the
  // merge queue lengthens the job to wait for the box's build of the merge
  // (#6879), by the checkout step's own.
  const stepLimit = /\n        timeout-minutes: 5\n/.test(checkout);
  const queueLimit = /\n    timeout-minutes: \$\{\{ github\.event_name == 'merge_group' && 60 \|\| 5 \}\}\n/.test(text);
  yes('  with the fetch\'s limit still five minutes', /\n    timeout-minutes: 5\n/.test(text) || (queueLimit && stepLimit));
  steps.push(step);
}
yes('the step is the same in all three', !!steps[0] && steps.every((s) => s === steps[0]));
const script = steps[0].slice(steps[0].indexOf('run: |\n') + 7).replace(/^ {10}/gm, '');

// ---- a git server that can stop answering ----------------------------------
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-10477-'));
const env = Object.assign({}, process.env, {
  HOME: T, USERPROFILE: T, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1',
  GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com',
});
for (const k of Object.keys(env)) { if (/^GIT_(TRACE|DIR|WORK_TREE|INDEX_FILE)/.test(k)) { delete env[k]; } }
function git(args, cwd) {
  const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
  if (r.status !== 0) { throw new Error('git ' + args.join(' ') + ': ' + (r.stderr || r.error)); }
  return r.stdout;
}
const SIZE = 3 * 1024 * 1024, HALF = 1024 * 1024;
const src = path.join(T, 'src');
function makeSource() {
  fs.mkdirSync(src);
  git(['init', '-q'], src);
  // Nothing in it packs smaller, so half of it is half the pack.
  fs.writeFileSync(path.join(src, 'big'), require('crypto').randomBytes(SIZE));
  git(['add', '.'], src);
  git(['commit', '-q', '-m', 'one'], src);
}
// Resolves once a process has ended and nothing holds its output any more: a
// process it started holds that too, so then those have ended as well.
function gone(p) {
  for (const out of [p.stdout, p.stderr]) { if (out) { out.resume(); } }
  return new Promise((r) => p.on('close', r));
}
// Each git the server starts works inside the scratch folder, and Windows
// deletes no folder a process works in, so `kids` gets the end of each one.
function serve(stop, reached, kids) {
  const start = (args, e, stdin) => {
    const p = spawn('git', args, { env: e, stdio: [stdin, 'pipe', 'ignore'] });
    kids.push(new Promise((r) => p.on('close', r)));
    return p;
  };
  return http.createServer((q, s) => {
    if (stop === 'connection') { reached(); return; }
    const e = Object.assign({}, env, { GIT_PROTOCOL: q.headers['git-protocol'] || '' });
    if (q.method === 'GET') {
      s.setHeader('content-type', 'application/x-git-upload-pack-advertisement');
      s.write('001e# service=git-upload-pack\n0000');
      const refs = start(['upload-pack', '--stateless-rpc', '--advertise-refs', src], e, 'ignore');
      refs.stdout.on('data', (d) => s.write(d));
      refs.stdout.on('end', () => s.end());
      return;
    }
    const parts = [];
    q.on('data', (d) => parts.push(d));
    q.on('end', () => {
      const body = Buffer.concat(parts), fetching = body.includes('command=fetch');
      if (stop === (fetching ? 'server wait' : 'list of refs')) { reached(); return; }
      if (stop === 'refused' && fetching) { s.statusCode = 500; s.end(); return; }
      s.setHeader('content-type', 'application/x-git-upload-pack-result');
      const p = start(['upload-pack', '--stateless-rpc', src], e, 'pipe');
      const half = fetching && stop === 'pack transfer';
      let sent = 0;
      p.stdout.on('data', (d) => {
        if (!half) { s.write(d); return; }
        if (sent < HALF) { s.write(d.subarray(0, HALF - sent)); sent += d.length; if (sent >= HALF) { reached(); } }
      });
      p.stdout.on('end', () => { if (!half) { s.end(); } });
      p.stdin.end(body);
    });
  });
}
function stopTree(p) {
  if (p.exitCode !== null) { return; }
  if (process.platform === 'win32') { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F']); }
  else { process.kill(-p.pid, 'SIGKILL'); }
}
function read(temp, work) {
  const file = path.join(T, 'step.ps1');
  fs.writeFileSync(file, script);
  const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', file],
    { cwd: work, env: Object.assign({}, env, { RUNNER_TEMP: temp, GITHUB_WORKSPACE: work }), encoding: 'utf8' });
  return { code: r.status, out: String(r.stdout || '').split('\r\n').join('\n'), err: String(r.stderr || r.error || '') };
}
function packSoFar(work) {
  const dir = path.join(work, '.git', 'objects', 'pack');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.startsWith('tmp_pack_')).reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0) : 0;
}
// One fetch as actions/checkout runs it, and what the step says of it: once
// the fetch has ended, or while it waits on a server that stopped answering.
const ALL = ['origin', '+refs/heads/*:refs/remotes/origin/*'];
async function run(name, stop, what) {
  const work = path.join(T, name), temp = path.join(T, name + '-temp');
  fs.mkdirSync(work); fs.mkdirSync(temp);
  let reached;
  const there = new Promise((r) => { reached = r; });
  const kids = [];
  const server = serve(stop, () => reached(), kids);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  git(['init', '-q'], work);
  // As a pack of the real repository's size is taken: by index-pack.
  git(['config', 'fetch.unpackLimit', '1'], work);
  git(['remote', 'add', 'origin', 'http://127.0.0.1:' + server.address().port + '/r'], work);
  const trace = path.join(temp, 'fetch-trace.txt');
  const p = spawn('git', ['-c', 'protocol.version=2', 'fetch', '--no-tags', '--prune', '--no-recurse-submodules'].concat(what || ALL),
    { cwd: work, env: Object.assign({}, env, { GIT_TRACE: trace, GIT_TRACE_PACKET: trace, GIT_TRACE_PERFORMANCE: trace }), stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' });
  const ended = new Promise((r) => p.on('exit', r)), allEnded = gone(p);
  try {
    await Promise.race([ended, there]);
    // What the server sent has to reach the disk before a size can be read.
    while (stop === 'pack transfer' && p.exitCode === null && packSoFar(work) < HALF / 2) { await new Promise((r) => setTimeout(r, 20)); }
    const running = p.exitCode === null;
    const said = read(temp, work);
    return Object.assign(said, { running: running && p.exitCode === null, fetch: p.exitCode, temp, work, trace: fs.readFileSync(trace, 'utf8') });
  } finally {
    stopTree(p);
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await Promise.all([allEnded].concat(kids));
  }
}

const PHASES = ['connection', 'list of refs', 'server wait', 'pack transfer', 'local pack processing'];
const took = (p) => new RegExp('^fetch phases: ' + p + ': [\\d.,]+ s$', 'm');
const cut = (p) => new RegExp('^fetch phases: ' + p + ': NOT FINISHED after [\\d.,]+ s; git wrote its last trace line [\\d.,]+ s ago$', 'm');

async function main() {
  makeSource();
  const whole = await run('whole', '');
  yes('a fetch that ends has all five phases timed, and the whole of it',
    whole.code === 0 && whole.fetch === 0 && PHASES.every((p) => took(p).test(whole.out)) && took('the whole fetch').test(whole.out) && !/NOT FINISHED|so far/.test(whole.out), whole.out + whole.err);
  yes('  and no line of the trace is printed', whole.out.trim().split('\n').every((l) => l.startsWith('fetch phases: ')) && !/packet:|refs\/|http/.test(whole.out), whole.out);

  for (const phase of PHASES.slice(0, 4)) {
    const r = await run('cut-' + phase.replace(/ /g, '-'), phase);
    const n = PHASES.indexOf(phase);
    yes('cut off in the ' + phase + ', with git still running: that phase is named as not finished',
      r.code === 0 && r.running && cut(phase).test(r.out), 'git running: ' + r.running + '\n' + r.out + r.err);
    yes('  the ones before it are timed and the ones after it are not named',
      PHASES.slice(0, n).every((p) => took(p).test(r.out)) && PHASES.slice(n + 1).every((p) => !r.out.includes(p + ':')) && !r.out.includes('the whole fetch'), r.out);
    const mb = /^fetch phases: pack received so far: ([\d.,]+) MB, the last of it [\d.,]+ s ago$/m.exec(r.out);
    if (phase === 'pack transfer') {
      const size = mb && Number(mb[1].replace(',', '.'));
      yes('  and it says how much of the pack came, and when the last of it did', size > 0.4 && size < 1.1, r.out);
    }
    else { yes('  and no pack is spoken of', !mb && !/so far/.test(r.out), r.out); }
  }

  // merge-release.yml's job fetches one commit by its id, with no history.
  const one = ['--depth=1', 'origin', git(['rev-parse', 'HEAD'], src).trim()];
  const shallow = await run('shallow', '', one);
  yes('a shallow fetch of one commit has all five phases timed too',
    shallow.code === 0 && shallow.fetch === 0 && PHASES.every((p) => took(p).test(shallow.out)) && took('the whole fetch').test(shallow.out) && !/NOT FINISHED/.test(shallow.out), shallow.out + shallow.err);
  for (const phase of ['connection', 'server wait', 'pack transfer']) {
    const r = await run('shallow-' + phase.replace(/ /g, '-'), phase, one);
    yes('  and cut off in the ' + phase + ', it names that phase',
      r.code === 0 && r.running && cut(phase).test(r.out) && PHASES.slice(0, PHASES.indexOf(phase)).every((p) => took(p).test(r.out)), 'git running: ' + r.running + '\n' + r.out + r.err);
  }

  // Git cannot be held in its own work on the pack, so the whole fetch's
  // trace is cut where the transfer ended.
  const again = (name, text) => {
    const temp = path.join(T, name);
    fs.mkdirSync(temp);
    if (text !== null) { fs.writeFileSync(path.join(temp, 'fetch-trace.txt'), text); }
    return read(temp, whole.work);
  };
  const lines = whole.trace.split('\n');
  const sent = lines.findIndex((l) => / sideband< 0000$/.test(l));
  // #10596: Windows can keep the length and time from before the writer
  // opened the pack in the directory listing. A later closed file should
  // lose to the pack that is still growing, even if both entries look old.
  const packs = path.join(whole.work, '.git', 'objects', 'pack');
  const live = path.join(packs, 'tmp_pack_writing'), old = path.join(packs, 'tmp_pack_previous');
  const now = Date.now() / 1000;
  fs.writeFileSync(live, '');
  fs.utimesSync(live, now - 600, now - 600);
  fs.writeFileSync(old, Buffer.alloc(HALF / 4));
  fs.utimesSync(old, now - 300, now - 300);
  const writer = fs.openSync(live, 'r+');
  try {
    fs.writeFileSync(writer, Buffer.alloc(HALF));
    const open = again('open-pack', lines.slice(0, sent).join('\n') + '\n');
    const sample = /^fetch phases: pack received so far: 1[.,]0 MB, the last of it ([\d.,]+) s ago$/m.exec(open.out);
    yes('a pack being written has its current length and write time and is chosen over an older pack',
      open.code === 0 && !!sample && Number(sample[1].replace(',', '.')) < 300, open.out + open.err);
  } finally {
    fs.closeSync(writer);
    fs.unlinkSync(live);
    fs.unlinkSync(old);
  }

  const work = again('processing', lines.slice(0, sent + 1).filter((l) => !/ (index-pack|unpack-objects) .*$/.test(l) || !/performance:/.test(l)).join('\n') + '\n');
  yes('cut off after the transfer: the local pack processing is named as not finished',
    sent > 0 && work.code === 0 && PHASES.slice(0, 4).every((p) => took(p).test(work.out)) && cut(PHASES[4]).test(work.out), work.out + work.err);

  const refused = await run('refused', 'refused');
  yes('a fetch the server refused is said to have ended, not to have been cut off',
    refused.code === 0 && refused.fetch !== 0 && /^fetch phases: server wait: git ended [\d.,]+ s into it, without finishing it$/m.test(refused.out) && !/NOT FINISHED/.test(refused.out), refused.out + refused.err);
  const second = again('second', refused.trace + whole.trace);
  yes('when the action tried again, the last try is the one told, and it says so',
    second.code === 0 && /^fetch phases: try 2, the last one$/m.test(second.out) && PHASES.every((p) => took(p).test(second.out)) && !/git ended/.test(second.out), second.out + second.err);

  const line = (at, text) => at + ' git.c:479               ' + text + '\n';
  const night = again('night', line('23:59:58.000000', 'trace: built-in: git fetch origin') + line('00:00:03.000000', 'packet:          git< version 2') +
    line('00:00:04.000000', 'performance: 6.0 s: git command: git -c protocol.version=2 fetch origin'));
  yes('a fetch over midnight counts on', /^fetch phases: connection: 5\.0 s$/m.test(night.out) && /^fetch phases: the whole fetch: 6\.0 s$/m.test(night.out), night.out + night.err);
  const none = again('none', null);
  yes('no trace at all is said, and passes', none.code === 0 && none.out.trim() === 'fetch phases: git left no trace', none.out + none.err);
}
// rmSync names only the folder it was given. This names what in it would not
// go, and on Windows the git and pwsh processes there are, so a delete that
// fails says what held it.
function held() {
  const said = [];
  const take = (p) => {
    const dir = fs.lstatSync(p).isDirectory();
    if (dir) { fs.readdirSync(p).forEach((n) => take(path.join(p, n))); }
    try { if (dir) { fs.rmdirSync(p); } else { fs.unlinkSync(p); } }
    catch (e) { said.push(e.code + ' ' + (path.relative(T, p) || 'the folder itself')); }
  };
  take(T);
  if (process.platform === 'win32') {
    const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(git|pwsh|sh|conhost)' } | ForEach-Object { '{0} {1}, started by {2}' -f $_.Name, $_.ProcessId, $_.ParentProcessId }"], { encoding: 'utf8' });
    said.push('this harness is ' + process.pid + '; running now:', String(r.stdout || r.stderr || r.error).trim());
  }
  return said.join('\n');
}
main().catch((e) => { fail++; console.log('FAIL  the harness itself stopped: ' + (e.stack || e)); }).finally(() => {
  let kept = '';
  try { fs.rmSync(T, { recursive: true, force: true, maxRetries: 0 }); } catch (e) { kept = e.message + '\n' + held(); }
  yes('nothing the harness started still has its scratch folder open, so it deletes', kept === '', kept);
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
});
