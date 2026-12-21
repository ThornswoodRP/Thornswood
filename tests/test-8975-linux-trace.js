// #8975: scripts/dev/Trace-GateLinux.js reads an eBPF trace of a Linux share
// of the gate (scripts/dev/Trace-GateLinux.bt) into one trace a harness, for
// the merge queue's gate map. Offline, against planted trace lines; no
// bpftrace runs.
//
// What is held here:
//   1. a call is the harness's when its process is the one the start log
//      names or one it started; a relative name is resolved against the
//      folder the process went to, and a name relative to a descriptor
//      against the folder that descriptor opened; a folder opened and
//      listed is listed, a name not found is missing, a rename writes the
//      new name, and nothing outside the checkout is kept.
//   2. a descriptor opened outside the checkout is known to be outside, so
//      a listing of it is no refusal.
//   3. a name with a line break in it reads whole, and bpftrace's own empty
//      lines at the end are no line of the trace.
//   4. a file in the temp folder one harness made and another read carries
//      what the maker read to the reader; and a reader of a file a refused
//      harness made is refused too.
//   5. what it cannot vouch for makes the harness always run, saying why: a
//      relative name from a folder it never saw the process go to, a name
//      as long as the trace's string limit (cut short).
//   6. a trace that lost a line, by a processor's line number missing or by
//      bpftrace's own "Lost N events", is refused whole.
//   7. the command writes the traces gzipped and says how many it read, and
//      ends 1 with the reason when it refuses the trace.
//   8. the trace script reads every name-reading call's entry from
//      raw_syscalls:sys_enter by its number, never a syscalls:sys_enter_*
//      tracepoint (on the runners' kernel those ran on processor 0 only),
//      and numbers each processor's lines; the step script sets the string
//      limit by its current name, BPFTRACE_MAX_STRLEN, and tells the reader
//      the same number.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const cp = require('child_process');
const REPO = path.join(__dirname, '..');
const T = require(path.join(REPO, 'scripts', 'dev', 'Trace-GateLinux.js'));

let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const ROOT = '/w/checkout';
// Lines as the trace script prints them, each processor numbering its own.
function lines(rows, cpus) {
  const seq = new Map();
  let ts = 1000;
  return rows.map((r, i) => {
    const cpu = cpus ? cpus[i % cpus.length] : 0;
    seq.set(cpu, (seq.get(cpu) || 0) + 1);
    ts += 10;
    return ts + ':' + cpu + ':' + seq.get(cpu) + '\t' + r.join('\t');
  }).join('\n') + '\n';
}
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'linux-trace-'));
function read(rows, starts, o) {
  const ev = path.join(d, 'events-' + Math.random().toString(36).slice(2) + '.tsv');
  const st = path.join(d, 'starts-' + Math.random().toString(36).slice(2) + '.jsonl');
  fs.writeFileSync(ev, typeof rows === 'string' ? rows : lines(rows, [0, 1, 2, 3]));
  fs.writeFileSync(st, starts.map(x => JSON.stringify(x)).join('\n') + '\n');
  const log = path.join(d, 'log-' + Math.random().toString(36).slice(2) + '.txt');
  fs.writeFileSync(log, (o && o.logText) || 'Attached 53 probes\n');
  const got = T.read({ events: ev, log: log, starts: st, root: ROOT, temp: '/tmp', strlen: (o && o.strlen) || 200 });
  const by = {};
  for (const t of got) { by[t.harness] = t; }
  return by;
}
const ended = (name, pid) => [{ name: name, pid: pid, start: 'x' }, { name: name, end: 'x', code: 0, secs: 1.5, skipped: false }];

try {
  // 1, 2, 3
  {
    const rows = [
      ['100', '100', 'chdir', '0', '-100', '0', ROOT],
      ['100', '100', 'openat', '3', '-100', '0', 'tests/test-a.js'],
      ['100', '100', 'fork', '101'],
      ['101', '101', 'chdir', '0', '-100', '0', ROOT + '/tools'],
      ['101', '101', 'openat', '4', '-100', '65536', 'Agent'],
      ['101', '101', 'getdents64', '96', '4', '0'],
      ['101', '101', 'newfstatat', '-2', '4', '0', 'Gone.cs'],
      ['101', '101', 'outside', '5', '-100', '65536'],
      ['101', '101', 'getdents64', '200', '5', '0'],
      ['101', '101', 'newfstatat', '0', '-100', '0', '/usr/lib/x'],
      ['101', '101', 'rename', '0', '-100', '0', ROOT + '/out/a.tmp', '-100', ROOT + '/out/a.json'],
      ['101', '101', 'stat', '-2', '-100', '0', ROOT + '/using A;\nusing B;\n'],
      ['101', '101', 'exit'],
      ['999', '999', 'openat', '3', '-100', '0', ROOT + '/not-a-harness.txt'],
    ];
    const by = read(lines(rows, [0, 1, 2, 3]) + '\n\n\n', ended('test-a.js', 100));
    const p = (by['test-a.js'] || {}).paths || {};
    yes('a harness\'s own read, relative to the folder it went to', p['tests/test-a.js'] === 'read');
    yes('  its child\'s folder (' + p['tools'] + ') and a folder it opened and listed (' + p['tools/Agent'] + ')', p['tools'] === 'stat' && p['tools/Agent'] === 'list,stat');
    yes('  a name relative to that folder\'s descriptor, not found (' + p['tools/Agent/Gone.cs'] + ')', p['tools/Agent/Gone.cs'] === 'missing');
    yes('  a rename writes the new name', p['out/a.json'] === 'write');
    yes('  a listing of a descriptor outside the checkout is no refusal, and nothing outside is kept', !by['test-a.js'].always && !Object.keys(p).some(k => k.startsWith('/') || k.startsWith('..')));
    yes('a name with line breaks in it reads whole, and the trace\'s own empty lines at the end are no line', p['using A;\nusing B;\n'] === 'missing');
    yes('a process no harness started is no harness\'s', !Object.keys(p).includes('not-a-harness.txt'));
    yes('the trace says it is eBPF on Linux, with the start log\'s end', by['test-a.js'].platform === 'linux' && by['test-a.js'].tracer === 'eBPF' && by['test-a.js'].exit === 0 && by['test-a.js'].seconds === 1.5);
  }
  // 4
  {
    const rows = [
      ['100', '100', 'chdir', '0', '-100', '0', ROOT],
      ['100', '100', 'openat', '3', '-100', '0', 'tests/test-maker.js'],
      ['100', '100', 'openat', '4', '-100', '0', ROOT + '/voice/Driver.cs'],
      ['100', '100', 'mkdir', '0', '-100', '0', '/tmp/driver/.building-1'],
      ['100', '100', 'openat', '5', '-100', '577', '/tmp/driver/.building-1/Driver.dll'],
      ['100', '100', 'rename', '0', '-100', '0', '/tmp/driver/.building-1', '-100', '/tmp/driver/out'],
      ['200', '200', 'chdir', '0', '-100', '0', ROOT],
      ['200', '200', 'openat', '3', '-100', '0', 'tests/test-user.js'],
      ['200', '200', 'openat', '4', '-100', '0', '/tmp/driver/out/Driver.dll'],
      ['300', '300', 'openat', '3', '-100', '0', 'tests/test-refused.js'],
      ['300', '300', 'openat', '4', '-100', '577', '/tmp/made-by-refused.txt'],
      ['400', '400', 'chdir', '0', '-100', '0', ROOT],
      ['400', '400', 'openat', '3', '-100', '0', 'tests/test-late.js'],
      ['400', '400', 'openat', '4', '-100', '0', '/tmp/made-by-refused.txt'],
    ];
    const by = read(rows, [].concat(ended('test-maker.js', 100), ended('test-user.js', 200), ended('test-refused.js', 300), ended('test-late.js', 400)));
    const u = by['test-user.js'].paths;
    yes('a build one harness made in the temp folder and renamed into place carries what the maker read to the harness that used it', u['voice/Driver.cs'] === 'read' && !by['test-user.js'].always);
    yes('  but not what the maker wrote', u['tests/test-maker.js'] === 'read' && Object.values(u).every(k => k.indexOf('write') < 0));
    yes('a relative name from a folder the trace never saw the process go to always runs it, saying why', /a name from a folder the trace never saw it go to/.test(by['test-refused.js'].always || ''));
    yes('  and a harness that read a file it made is refused too, naming it', /read a file test-refused\.js made, whose own trace is refused/.test(by['test-late.js'].always || ''));
  }
  // 5
  {
    const long = ROOT + '/' + 'n'.repeat(199 - ROOT.length - 1);
    const rows = [
      ['100', '100', 'chdir', '0', '-100', '0', ROOT],
      ['100', '100', 'openat', '3', '-100', '0', 'tests/test-long.js'],
      ['100', '100', 'newfstatat', '-2', '-100', '0', long],
    ];
    const by = read(rows, ended('test-long.js', 100));
    yes('a name as long as the trace\'s string limit was cut short, and always runs its harness', /a name the trace cut short/.test(by['test-long.js'].always || ''));
    const by2 = read(rows, ended('test-long.js', 100), { strlen: 1024 });
    yes('  under a longer limit it is a name like any other', !by2['test-long.js'].always);
  }
  // 6
  {
    const rows = [
      ['100', '100', 'chdir', '0', '-100', '0', ROOT],
      ['100', '100', 'openat', '3', '-100', '0', 'tests/test-a.js'],
      ['100', '100', 'openat', '4', '-100', '0', ROOT + '/b'],
    ];
    const gap = lines(rows, [2]).replace('2:2\t', '2:7\t');
    let threw = '';
    try { read(gap, ended('test-a.js', 100)); } catch (e) { threw = e.message; }
    yes('a processor\'s line number missing is a lost line, and the whole trace is refused (' + threw + ')', /lost 4 lines \(numbers missing\)/.test(threw));
    threw = '';
    try { read(rows, ended('test-a.js', 100), { logText: 'Attached 53 probes\nLost 12 events\n' }); } catch (e) { threw = e.message; }
    yes('  and so is one bpftrace says lost lines', /lost 12 lines/.test(threw));
  }
  // 7
  {
    const ev = path.join(d, 'cli.tsv'), st = path.join(d, 'cli.jsonl'), log = path.join(d, 'cli.log'), out = path.join(d, 'cli.jsonl.gz');
    fs.writeFileSync(ev, lines([['100', '100', 'chdir', '0', '-100', '0', ROOT], ['100', '100', 'openat', '3', '-100', '0', 'tests/test-a.js']]));
    fs.writeFileSync(st, ended('test-a.js', 100).map(x => JSON.stringify(x)).join('\n') + '\n');
    fs.writeFileSync(log, 'Attached 53 probes\n');
    const script = path.join(REPO, 'scripts', 'dev', 'Trace-GateLinux.js');
    const ok = cp.spawnSync(process.execPath, [script, 'read', '--events', ev, '--log', log, '--starts', st, '--root', ROOT, '--out', out], { encoding: 'utf8' });
    const back = ok.status === 0 ? zlib.gunzipSync(fs.readFileSync(out)).toString('utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
    yes('the command writes one trace a harness, gzipped, and says how many (exit ' + ok.status + ')', ok.status === 0 && back.length === 1 && back[0].harness === 'test-a.js' && /1 harnesses traced on Linux, 0 of them/.test(ok.stdout));
    fs.writeFileSync(log, 'Lost 3 events\n');
    const bad = cp.spawnSync(process.execPath, [script, 'read', '--events', ev, '--log', log, '--starts', st, '--root', ROOT, '--out', out + '.bad'], { encoding: 'utf8' });
    yes('  and ends 1, saying why, when it refuses the trace (exit ' + bad.status + ')', bad.status === 1 && /the Linux trace is refused: the trace lost 3 lines/.test(bad.stdout) && !fs.existsSync(out + '.bad'));
  }
  // 8
  {
    const bt = fs.readFileSync(path.join(REPO, 'scripts', 'dev', 'Trace-GateLinux.bt'), 'utf8');
    const code = bt.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    yes('the trace script takes every call\'s entry from raw_syscalls:sys_enter, by its number', /tracepoint:raw_syscalls:sys_enter /.test(code) && /args->id == 257/.test(code));
    yes('  and no syscalls:sys_enter_* tracepoint', !/syscalls:sys_enter_/.test(code));
    yes('  and numbers each processor\'s lines', (code.match(/@q\[cpu\]\+\+; printf\("%llu:%d:%llu/g) || []).length >= 5 && !/printf\("%llu\\t/.test(code));
    const ps = fs.readFileSync(path.join(REPO, 'scripts', 'dev', 'Trace-Gate-Linux.ps1'), 'utf8');
    yes('the step script sets the string limit by its current name and tells the reader the same number', /BPFTRACE_MAX_STRLEN=/.test(ps) && !/BPFTRACE_STRLEN=/.test(ps) && /--strlen \$strlen/.test(ps));
  }
} finally { fs.rmSync(d, { recursive: true, force: true }); }

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
