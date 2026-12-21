#!/usr/bin/env node
// scripts/dev/Trace-GateLinux.js (#8975)
//
// Reads an eBPF trace of a Linux share of the gate (Trace-GateLinux.bt,
// taken by scripts/dev/Trace-Gate-Linux.ps1 around Run-Gate.ps1 -StartLog)
// into one trace a harness, in the shape scripts/dev/Affected-Harnesses.js
// builds a map from: every path inside the checkout each harness and
// everything it started opened, looked at, failed to find, listed, wrote or
// ran.
//
// WHY THIS AND NOT STRACE. strace stops every traced process at every call
// it traces, and on a GitHub runner 200 Linux gate harnesses took 66% longer
// under it; under eBPF, which reads the calls in the kernel and stops
// nothing, they took 278 s against 289 s and 260 s untraced (run
// 49210816225), and strace saw no path the eBPF trace missed. So a Linux
// share of the merge queue's gate is traced as it runs, for the map of the
// commit that lands (#8975).
//
// HOW A LINE BECOMES A PATH. The trace holds every call of the processes
// started under the one it was started from (the runner's Runner.Worker in
// the gate, so every later step's); a call belongs to a harness when its process is the one the start log names
// or was started by one that is, at the time it was started. Each process
// keeps its own folder and descriptor table, as the kernel does: a child
// starts with a copy of its parent's (a thread shares them), chdir and
// fchdir move the folder, open and dup give descriptors their paths. A name
// is resolved against the folder or the descriptor the call names.
//
// WHAT IT REFUSES. Whatever it cannot be sure of makes the harness always
// run, never a narrower map: a relative name from a folder or descriptor it
// never saw opened, a name cut short at the trace's string length, a line it
// cannot read, an io_uring (blind, as Trace-HarnessReads.js says), a file it
// read that a refused harness made. A trace that lost a line (bpftrace's
// "Lost N events", or a processor's line number missing), or a start log pid
// that two processes had, is refused whole: nothing is written and it exits 1.
//
//   node scripts/dev/Trace-GateLinux.js read --events <file> --log <bpftrace's own output>
//        --starts <starts.jsonl> --root <checkout> --out <traces.jsonl.gz> [--temp <dir>] [--strlen n]
//   --strlen is the trace's BPFTRACE_MAX_STRLEN (1024 when not given).
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const AT_FDCWD = -100;
// A descriptor or folder outside the checkout (an open the trace kept only
// the number of).
const OUTSIDE = '\u0000outside';
const AT_EMPTY_PATH = 0x1000;
const O_WRONLY = 1, O_RDWR = 2, O_CREAT = 0x40, O_DIRECTORY = 0x10000;
const CLONE_FS = 0x200, CLONE_FILES = 0x400, CLONE_THREAD = 0x10000;
const WRITE_CALLS = /^(unlink|unlinkat|rmdir|mkdir|mkdirat|rename|renameat|renameat2|link|linkat|truncate|chmod|fchmodat|fchownat|utimensat|mknodat|symlinkat|creat)$/;
const READ_CALLS = /^(openat|openat2|inotify_add_watch|readlink|readlinkat)$/;

// ---- the lines -------------------------------------------------------------

// One line of the trace to its fields, or null when it is no line of the
// trace (bpftrace's own "Attaching N probes"); throws on a line that starts
// like one and cannot be read.
function parseLine(raw) {
  const lost = /^Lost (\d+) events/.exec(raw);
  if (lost) { throw new Error('the trace lost ' + lost[1] + ' lines'); }
  if (!/^\d+:\d+:\d+\t/.test(raw)) { return null; }
  const f = raw.split('\t');
  const head = f[0].split(':');
  const ev = { ts: BigInt(head[0]), cpu: +head[1], seq: +head[2], tgid: +f[1], tid: +f[2], call: f[3] };
  if (ev.call === 'fork') { if (f.length !== 5) { throw new Error('a fork line of ' + f.length + ' fields'); } ev.child = +f[4]; return ev; }
  if (ev.call === 'exit') { if (f.length !== 4) { throw new Error('an exit line of ' + f.length + ' fields'); } return ev; }
  if (f.length !== 7 && f.length !== 8 && f.length !== 10) { throw new Error('a ' + ev.call + ' line of ' + f.length + ' fields'); }
  ev.ret = +f[4]; ev.dfd = +f[5]; ev.flags = Number(BigInt.asUintN(64, BigInt(f[6])) & 0xffffffffn);
  if (f.length >= 8) { ev.name = f[7]; }
  if (f.length === 10) { ev.dfd2 = +f[8]; ev.name2 = f[9]; }
  return ev;
}

// ---- reading -----------------------------------------------------------------

function read(o) {
  const root = path.posix.normalize(o.root).replace(/\/$/, '');
  // bpftrace 0.25's own max_strlen when none is set (src/config.h).
  const strlen = o.strlen || 1024;
  const log = o.log ? fs.readFileSync(o.log, 'utf8') : '';
  const lost = /Lost (\d+) events/.exec(log);
  if (lost) { throw new Error('the trace lost ' + lost[1] + ' lines, so no harness\'s reads can be trusted'); }

  // The start log: each harness's process, and how it ended.
  const harness = new Map(); // name -> {pid, exit, seconds, skipped}
  const rootOf = new Map(); // pid -> name
  for (const l of fs.readFileSync(o.starts, 'utf8').split('\n')) {
    if (!l.trim()) { continue; }
    const s = JSON.parse(l);
    if (!harness.has(s.name)) { harness.set(s.name, { pid: 0, exit: null, seconds: 0, skipped: false }); }
    const h = harness.get(s.name);
    if (s.pid !== undefined) {
      if (rootOf.has(s.pid)) { throw new Error('process ' + s.pid + ' is named for both ' + rootOf.get(s.pid) + ' and ' + s.name); }
      h.pid = s.pid; rootOf.set(s.pid, s.name);
    }
    if (s.end !== undefined) { h.exit = s.code; h.seconds = s.secs; h.skipped = !!s.skipped; }
  }

  const events = [];
  const text = fs.readFileSync(o.events, 'utf8');
  // A name with a line break in it goes on over the next lines: bpftrace
  // writes each line whole, so a line that does not start as a line of the
  // trace belongs to the name that ended the one before (run 49200809071:
  // MSBuild looks up names such as "{CandidateAssemblyFiles};" with breaks).
  const rows = [];
  // bpftrace ends its output with empty lines of its own.
  for (const raw of text.replace(/\n+$/, '').split('\n')) {
    const prev = rows.length ? rows[rows.length - 1] : null;
    // Only a line that ends in a name (eight fields or more) can go on.
    const named = prev !== null && /^\d+:\d+:\d+\t/.test(prev) && prev.split('\t').length >= 8;
    if (/^\d+:\d+:\d+\t/.test(raw) || /^Lost \d+ events/.test(raw) || !named) { if (raw !== '' || named) { rows.push(raw); } } else { rows[rows.length - 1] += '\n' + raw; }
  }
  for (const raw of rows) {
    let ev;
    try { ev = parseLine(raw); } catch (e) { throw new Error('a line of the trace cannot be read (' + e.message + '): ' + raw.slice(0, 200)); }
    if (ev) { events.push(ev); }
  }
  events.sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  // Each processor numbers its lines 1, 2, 3 as it writes them, so a number
  // missing is a line the buffer had no room for, whether or not bpftrace
  // said so: in run 49188409298 whole stretches of lines were gone (no line
  // at all from six running harnesses for 35 ms) and bpftrace said nothing.
  const perCpu = new Map();
  for (const ev of events) { if (!perCpu.has(ev.cpu)) { perCpu.set(ev.cpu, []); } perCpu.get(ev.cpu).push(ev.seq); }
  let missing = 0;
  for (const seqs of perCpu.values()) {
    seqs.sort((a, b) => a - b);
    for (let i = 0; i < seqs.length; i++) {
      if (seqs[i] === seqs[i - 1]) { throw new Error('two lines carry number ' + seqs[i] + ' of one processor'); }
      missing += seqs[i] - (i === 0 ? 0 : seqs[i - 1]) - 1;
    }
  }
  if (missing > 0) { throw new Error('the trace lost ' + missing + ' lines (numbers missing), so no harness\'s reads can be trusted'); }

  // Per harness: what it touched, what it ran, and why it must always run.
  const seen = new Map(); // name -> {touched: Map rel -> Set kinds, execs: Set, always: '', blind: false, windowsPaths: Set}
  for (const name of harness.keys()) { seen.set(name, { touched: new Map(), all: new Map(), execs: new Set(), always: '', blind: false, windowsPaths: new Set() }); }

  // Processes by tgid: owner (a harness name or null), cwd {path|null}, fds Map fd -> path.
  const procs = new Map();
  const forked = new Set();
  function proc(tgid) {
    if (!procs.has(tgid)) { procs.set(tgid, { owner: rootOf.get(tgid) || null, cwd: { path: null }, fds: new Map() }); }
    return procs.get(tgid);
  }
  function rel(abs) {
    const n = path.posix.normalize(abs);
    if (n === root) { return '.'; }
    if (n.startsWith(root + '/')) { return n.slice(root.length + 1); }
    return null;
  }
  function refuse(h, why) { if (!h.always) { h.always = why; } }
  // Every path in the checkout or the temp folder, by its absolute name, so
  // a file one harness made there and another read can be followed.
  const temp = o.temp ? path.posix.normalize(o.temp).replace(/\/$/, '') : null;
  function note(h, abs, kind) {
    const n = path.posix.normalize(abs);
    if (rel(n) !== null || (temp && n.startsWith(temp + '/'))) {
      if (!h.all.has(n)) { h.all.set(n, new Set()); }
      h.all.get(n).add(kind);
    }
    const r = rel(abs);
    if (r === null) { return; }
    if (!h.touched.has(r)) { h.touched.set(r, new Set()); }
    h.touched.get(r).add(kind);
  }
  // The absolute path a call's name names, or null (and the harness refused).
  function resolve(h, p, dfd, name) {
    if (name.length >= strlen - 1 || Buffer.byteLength(name, 'utf8') >= strlen - 1) { refuse(h, 'a name the trace cut short (' + name.slice(0, 60) + '...)'); return null; }
    if (/^[A-Za-z]:[\\/]|\\/.test(name)) { h.windowsPaths.add(name); }
    if (name.startsWith('/')) { return path.posix.normalize(name); }
    let base;
    if (dfd === AT_FDCWD) {
      base = p.cwd.path;
      if (base === null) { refuse(h, 'a name from a folder the trace never saw it go to (' + name.slice(0, 80) + ')'); return null; }
    } else {
      base = p.fds.get(dfd);
      if (base === undefined) { refuse(h, 'a name from a descriptor the trace never saw opened (' + name.slice(0, 80) + ')'); return null; }
    }
    if (base === OUTSIDE) {
      // Only a name that climbs out of that folder could reach the checkout.
      if (name.split('/').includes('..')) { refuse(h, 'a name climbing out of a folder outside the checkout (' + name.slice(0, 80) + ')'); }
      return null;
    }
    return path.posix.normalize(name ? path.posix.join(base, name) : base);
  }

  for (const ev of events) {
    if (ev.call === 'fork') {
      const parent = proc(ev.tgid);
      if (forked.has(ev.child) && rootOf.has(ev.child)) { throw new Error('process ' + ev.child + ' was started twice, so which was ' + rootOf.get(ev.child) + ' is not known'); }
      forked.add(ev.child);
      // A thread's calls come under its process's tgid; this entry is only
      // ever used when the child is a process. The clone's own line, which
      // can come later, says whether it shares the folder or descriptors.
      const child = { owner: rootOf.get(ev.child) || parent.owner, cwd: { path: parent.cwd.path }, fds: new Map(parent.fds), parent: ev.tgid };
      procs.set(ev.child, child);
      continue;
    }
    if (ev.call === 'exit') { continue; }
    const p = proc(ev.tgid);
    if (!p.owner) { continue; }
    const h = seen.get(p.owner);
    const ok = ev.ret >= 0;
    switch (ev.call) {
      case 'clone': {
        if (ok && ev.ret > 0 && !(ev.flags & CLONE_THREAD)) {
          const c = procs.get(ev.ret);
          if (c && c.parent === ev.tgid) {
            if (ev.flags & CLONE_FS) { c.cwd = p.cwd; }
            if (ev.flags & CLONE_FILES) { c.fds = p.fds; }
          }
        }
        break;
      }
      case 'outside': if (ok) { p.fds.set(ev.ret, OUTSIDE); } break;
      case 'io_uring_setup': if (ok) { h.blind = true; } break;
      case 'dup': {
        if (!ok) { break; }
        if (p.fds.has(ev.dfd)) { p.fds.set(ev.ret, p.fds.get(ev.dfd)); } else { p.fds.delete(ev.ret); }
        break;
      }
      case 'getdents64': {
        const d = p.fds.get(ev.dfd);
        if (d === undefined) { refuse(h, 'listed a folder by a descriptor the trace never saw opened'); break; }
        if (d !== OUTSIDE) { note(h, d, 'list'); }
        break;
      }
      case 'fchdir': {
        const d = p.fds.get(ev.dfd);
        if (d === undefined) { refuse(h, 'went to a folder by a descriptor the trace never saw opened'); p.cwd.path = null; break; }
        if (ok) { p.cwd.path = d; if (d !== OUTSIDE) { note(h, d, 'stat'); } }
        break;
      }
      default: {
        // utimensat with no name sets the times of the descriptor's own file.
        if (ev.name === undefined && ev.call === 'utimensat') {
          const d = p.fds.get(ev.dfd);
          if (d === undefined) { refuse(h, 'set the times of a descriptor the trace never saw opened'); } else if (ok && d !== OUTSIDE) { note(h, d, 'write'); }
          break;
        }
        if (ev.name === undefined) { refuse(h, 'a ' + ev.call + ' line with no name'); break; }
        // A call on the descriptor itself (fstatat with AT_EMPTY_PATH) names it.
        const empty = ev.name === '' && (ev.flags & AT_EMPTY_PATH);
        if (ev.name === '' && !empty) { if (ok) { refuse(h, 'a ' + ev.call + ' with no name that did not fail'); } break; }
        const abs = resolve(h, p, ev.dfd, ev.name);
        if (abs === null) {
          if (ev.call === 'chdir' && ok) { p.cwd.path = null; }
          break;
        }
        if (ev.call === 'chdir') { if (ok) { p.cwd.path = abs; } note(h, abs, ok ? 'stat' : 'missing'); break; }
        if (ev.call === 'execve' || ev.call === 'execveat') {
          note(h, abs, ok ? 'exec' : 'missing');
          if (ok) { h.execs.add(path.posix.basename(abs)); }
          break;
        }
        let kind = ok ? 'stat' : 'missing';
        if (ok && WRITE_CALLS.test(ev.call)) { kind = 'write'; }
        if (ok && READ_CALLS.test(ev.call)) {
          const opens = ev.call === 'openat';
          kind = opens && (ev.flags & 3) === O_WRONLY ? 'write' : 'read';
          // A folder opened to list it or to start names from is not a file read.
          if (opens && (ev.flags & O_DIRECTORY)) { kind = 'stat'; }
          // Read and write, or made: the file is written as well as read.
          if (opens && ((ev.flags & 3) === O_RDWR || (ev.flags & O_CREAT))) { note(h, abs, 'write'); }
        }
        note(h, abs, kind);
        if (ok && (ev.call === 'openat' || ev.call === 'openat2' || ev.call === 'creat')) { p.fds.set(ev.ret, abs); }
        if (ev.name2 !== undefined) {
          const abs2 = resolve(h, p, ev.dfd2, ev.name2);
          if (abs2 !== null) { note(h, abs2, ok ? 'write' : 'missing'); }
          // A renamed folder takes what this harness made in it along: a
          // build made in a folder of its own and renamed into place
          // (tests/voice-launcher.js) is the same build under the new name.
          if (ok && abs2 !== null && /^rename/.test(ev.call)) {
            const from = path.posix.normalize(abs);
            for (const [q, kinds] of [...h.all]) {
              if (kinds.has('write') && (q === from || q.startsWith(from + '/'))) { note(h, abs2 + q.slice(from.length), 'write'); }
            }
          }
        }
      }
    }
  }

  // A file in the checkout or the temp folder that one harness made and
  // another read carries what the maker read: the gate runs six at once over
  // one checkout and one temp folder, so a build one harness makes (under
  // out/, or the voice driver under the temp folder) is read by the next
  // with no build of its own (run 49203586269: voice/tests/test-urls.js
  // used the driver another harness built; run 49200809071: test-4575-gallery-alt read the launcher dll
  // test-voice-dtls-shutdown's dotnet build made). Repeated until nothing
  // more is added, since a maker can read what a third harness made.
  const makers = new Map(); // absolute path -> Set of harness names that wrote it
  for (const [name, s] of seen) {
    for (const [q, kinds] of s.all) { if (kinds.has('write')) { if (!makers.has(q)) { makers.set(q, new Set()); } makers.get(q).add(name); } }
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, s] of seen) {
      for (const [r, kinds] of [...s.all.entries()]) {
        // Only a file whose bytes it took in: a folder or a name looked at is
        // not something the maker's reads went into.
        if (!kinds.has('read') && !kinds.has('exec')) { continue; }
        for (const m of makers.get(r) || []) {
          if (m === name) { continue; }
          const ms = seen.get(m);
          if (ms.always) { if (!s.always) { s.always = 'read a file ' + m + ' made, whose own trace is refused (' + ms.always + ')'; grew = true; } continue; }
          for (const [mr, mk] of ms.touched) {
            if (!s.touched.has(mr)) { s.touched.set(mr, new Set()); }
            const t = s.touched.get(mr);
            for (const k of mk) { if (k !== 'write' && !t.has(k)) { t.add(k); grew = true; } }
          }
        }
      }
    }
  }

  const out = [];
  for (const [name, h] of harness) {
    const s = seen.get(name);
    if (!h.pid) { s.always = s.always || 'the start log names no process for it'; }
    const paths = {};
    for (const [r, kinds] of [...s.touched.entries()].sort()) { paths[r] = [...kinds].sort().join(','); }
    const t = {
      harness: name, platform: 'linux', tracer: 'eBPF', exit: h.exit === null ? -1 : h.exit, seconds: h.seconds,
      skipped: h.skipped, blind: s.blind, windowsPaths: [...s.windowsPaths].sort().slice(0, 20),
      execs: [...s.execs].sort(), paths: paths,
    };
    if (s.always) { t.always = s.always; }
    out.push(t);
  }
  out.sort((a, b) => (a.harness < b.harness ? -1 : a.harness > b.harness ? 1 : 0));
  return out;
}

function cli() {
  const a = process.argv.slice(2);
  if (a[0] !== 'read') { console.error('usage: Trace-GateLinux.js read --events <f> --log <f> --starts <f> --root <dir> --out <traces.jsonl.gz> [--temp <dir>] [--strlen n]'); process.exitCode = 2; return; }
  const o = {};
  for (let i = 1; i < a.length; i += 2) { o[a[i].replace(/^--/, '')] = a[i + 1]; }
  if (o.strlen) { o.strlen = parseInt(o.strlen, 10); }
  let traces;
  try { traces = read(o); } catch (e) { console.log('::error::the Linux trace is refused: ' + e.message); process.exitCode = 1; return; }
  const body = Buffer.from(traces.map(t => JSON.stringify(t)).join('\n') + '\n', 'utf8');
  fs.writeFileSync(o.out, o.out.endsWith('.gz') ? zlib.gzipSync(body) : body);
  const always = traces.filter(t => t.always);
  console.log(traces.length + ' harnesses traced on Linux, ' + always.length + ' of them with reads the trace cannot vouch for.');
  for (const t of always) { console.log('  always ' + t.harness + ': ' + t.always); }
}

module.exports = { parseLine: parseLine, read: read };
if (require.main === module) { cli(); }
