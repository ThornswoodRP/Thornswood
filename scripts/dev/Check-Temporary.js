// Holds a temporary test, log line or one-time change to the issue it was
// made for, so it comes out with it (#10723).
//
// WHY. Patrick, 28 Dec 2026: tests and logging come out once we don't need
// them any more. That day 38 of them still ran in the game, the launcher and
// the servers for problems solved up to three months before, 84% of the
// game's own log in one session. Each was right when it was added. Nothing
// said it was temporary, and nothing read that its issue was finished.
//
// THE MARKS. A line of a comment, in whatever form the language has:
//
//     TEMPORARY #1234: what it looks for
//     ...the test, the counter or the log lines...
//     END TEMPORARY #1234
//
//     ONE-TIME #1234: what it changes in the saved data
//     ...
//     END ONE-TIME #1234
//
// Several issues: "TEMPORARY #1234, #1235:". In the engine fork the number is
// Thornswood's own, "TEMPORARY Thornswood #1234:".
//
// WHAT IT CHECKS.
//   With nothing after it: every mark in the tree names an issue, says what it
//     is for and has its end.
//   --pr, on a pull request and in the merge queue: that too, and
//     - no TEMPORARY mark is left that names an issue this pull request
//       finishes, which it says with "Closes #N", "Test task for #N:" or "No
//       test task for #N:". One that is still needed after the merge means the
//       issue is not finished: "More to come on #N:".
//     - a log line it adds is in a TEMPORARY mark, or its body says why it
//       stays: "New log lines: <why>". Counted for each file, so a line that
//       only moved or changed its words is not new. A line in a catch, on
//       the catch's own line or the one after it, reports a failure and is
//       not counted.
//   --nightly: no mark, of either kind, names an issue that is closed. A
//     one-time change's issue closes when Main has run it, and that is when
//     the change comes out.
// It cannot see a test that nobody marked and that writes no log line.
//
// .github/workflows/pr-body.yml runs --pr in the required job "Release note",
// and nightly.yml runs --nightly, over the engine at its pin too.
//
//     node scripts/dev/Check-Temporary.js [--tree <dir>]
//     --pr       needs REPO, GH_TOKEN and PR_NUMBER, QUEUE_REF or HEAD_REF
//     --nightly  needs ISSUES_REPO and GH_TOKEN
//     --from N   new log lines are read on pull requests numbered N and up
//     --marked N,N  checks nothing: says which of these issues a TEMPORARY
//                mark still names, one "#N" a line. The engine pin asks it
//                (scripts/release/EnginePin.ps1, #11127).
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

// What runs on somebody's PC or on the server, and the scripts beside it. The
// fork's folders are named from its own root.
const TREES = ['game/plugins', 'game/gamemode', 'game/ui', 'launcher', 'voice', 'bot', 'site', 'scripts', 'deploy', 'installer', 'tools',
  'skyrim-platform/src', 'skymp5-client/src', 'skymp5-server', 'skymp5-front/src', 'serialization', 'savefile'];
const KINDS = /\.(?:js|ts|tsx|cs|ps1|py|cpp|h|hpp|psc)$/i;
const NOT = /(?:^|\/)(?:node_modules|tests?|bin|obj|\.venv|venv)\/|\.min\.js$|(?:^|\/)test-[^/]*$|\.Tests\/|scripts\/dev\/Check-Temporary\.js$/i;
const read = (f) => KINDS.test(f) && !NOT.test(f) && TREES.some((t) => f.startsWith(t + '/'));

// A mark is the first thing in a comment's line.
const LEAD = String.raw`^\s*(?:\/\/+|\/\*+|\*|#+|;+|<!--)?\s*`;
const START = new RegExp(LEAD + String.raw`(TEMPORARY|ONE-TIME)((?:[\s,]*(?:Thornswood )?#\d+)*)\s*:\s*(.*?)\s*(?:\*\/|-->)?\s*$`);
const END = new RegExp(LEAD + String.raw`END (TEMPORARY|ONE-TIME)((?:[\s,]*(?:Thornswood )?#\d+)*)\s*\.?\s*(?:\*\/|-->)?\s*$`);
const numbers = (s) => [...String(s).matchAll(/#(\d+)/g)].map((m) => Number(m[1]));

// The marks of one file's text: [{ kind, issues, from, to, what }] and what is
// wrong with them: [{ line, why }].
function marksOf(text) {
  const marks = [], bad = [], open = [];
  String(text).split(/\r?\n/).forEach((l, i) => {
    let m = END.exec(l);
    if (m) {
      const key = numbers(m[2]).join();
      const at = open.map((o) => o.kind + o.issues.join()).lastIndexOf(m[1] + key);
      if (at < 0) bad.push({ line: i + 1, why: `ends a ${m[1]} mark that nothing above it starts with the same issue` });
      else open.splice(at, 1)[0].to = i + 1;
      return;
    }
    m = START.exec(l);
    if (!m) return;
    const mark = { kind: m[1], issues: numbers(m[2]), from: i + 1, to: 0, what: m[3] };
    if (!mark.issues.length) bad.push({ line: i + 1, why: `a ${m[1]} mark with no issue: write "${m[1]} #<issue>: what it is for"` });
    if (!/[a-z]{3}/i.test(m[3])) bad.push({ line: i + 1, why: `a ${m[1]} mark that does not say what it is for` });
    marks.push(mark);
    open.push(mark);
  });
  for (const o of open) bad.push({ line: o.from, why: `a ${o.kind} mark with no end: write "END ${o.kind} ${o.issues.map((n) => '#' + n).join(', ')}" under it` });
  return { marks, bad };
}

// Every mark in a checkout's own files, those not checked out left alone.
function marksIn(tree) {
  const marks = [], bad = [];
  let files = 0;
  for (const f of git(tree, ['ls-files', '-z']).split('\0').filter(read)) {
    const full = path.join(tree, f);
    if (!fs.existsSync(full)) continue;
    files++;
    const got = marksOf(fs.readFileSync(full, 'utf8'));
    for (const m of got.marks) marks.push(Object.assign({ file: f }, m));
    for (const b of got.bad) bad.push(Object.assign({ file: f }, b));
  }
  return { marks, bad, files };
}

function git(tree, args) {
  const r = spawnSync('git', ['-C', tree, ...args], { encoding: 'utf8', maxBuffer: 1 << 29 });
  if (r.status !== 0) throw new Error(`git ${args[0]} stopped: ${(r.stderr || String(r.error)).trim()}`);
  return r.stdout;
}

// A pull request's body without its HTML comments and fenced blocks, as
// bot/pr_tasks.py reads it.
function plain(body) {
  let fenced = false;
  return String(body || '').replace(/\r\n/g, '\n').replace(/<!--[\s\S]*?(?:-->|$)/g, '').split('\n').filter((l) => {
    if (/^\s*(?:```|~~~)/.test(l)) { fenced = !fenced; return false; }
    return !fenced;
  });
}
// The issues a body says are finished at the merge. The same lines
// bot/pr_tasks.py and done-on-merge.yml read; the fork writes "Thornswood #N".
function finished(body) {
  const out = new Set();
  for (const l of plain(body)) {
    const task = /^\s*(?:no )?test task for (?:Thornswood )?#(\d+)\s*:/i.exec(l);
    if (task) out.add(Number(task[1]));
    for (const m of l.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:Thornswood ?)?#(\d+)\b/gi)) out.add(Number(m[1]));
  }
  return out;
}
const says = (body) => plain(body).some((l) => /^\s*New log lines\s*:\s*\S.{9,}$/i.test(l));

// Does a line of code write to a log? By the names each part uses.
const JS = /(?:^|[^\w.$])(?:console\.(?:log|info|debug)|log|slog|logTrace)\s*\(|\bprintConsole\s*\(/;
const LOGS = [
  [/^game\/plugins\/.*\.js$/, new RegExp(JS.source + String.raw`|(?:^|[^\w.$])say\s*\(`)],
  [/\.(?:js|tsx?)$/, JS],
  [/\.cs$/, /\b(?:LauncherLog\.Line|Swallow\.Say|LogOnly|Quiet)\s*\(|(?:^|[^\w.])Log\s*\(/],
  [/\.py$/, /(?:^|[^\w.])print\s*\(|\blog(?:ger)?\.(?:info|debug)\s*\(/],
  [/\.(?:cpp|h|hpp)$/, /\bspdlog::(?:info|debug|trace)\s*\(|\blogger->(?:info|debug|trace)\s*\(/],
];
// Scripts print to whoever runs them, so only what runs by itself counts.
const RUNS = /^(?:game\/(?:plugins|gamemode)|launcher\/app|voice|bot|site|skyrim-platform|skymp5-client|skymp5-server|serialization|savefile)\//;
function logs(file, line) {
  if (/^\s*(?:\/\/|\/?\*|#)/.test(line) || /\bfunction\s+\w+\s*\(|\bvoid\s+\w+\s*\(/.test(line)) return false;
  const kind = LOGS.find(([name]) => name.test(file));
  return !!kind && kind[1].test(line);
}

const CATCH = /\bcatch\b|^.\s*except\b/;
// The log lines a diff adds outside every TEMPORARY mark, for each file that
// has more of them than it had: [{ file, line, text }].
function newLogs(diff, marks) {
  const files = new Map();
  let file = '', at = 0, inCatch = false;
  for (const l of diff.split('\n')) {
    let m = /^\+\+\+ (?:b\/)?(.*?)\r?$/.exec(l);
    if (m) { file = m[1]; continue; }
    if (/^(?:---|diff |index )/.test(l)) { if (l.startsWith('--- a/')) file = l.slice(6).trim(); continue; }
    m = /^@@ -\S+ \+(\d+)/.exec(l);
    if (m) { at = Number(m[1]); inCatch = false; continue; }
    if (l[0] !== '+' && l[0] !== '-') continue;
    const caught = inCatch || CATCH.test(l);
    inCatch = CATCH.test(l);
    const n = l[0] === '+' ? at++ : 0;
    if (!read(file) || !RUNS.test(file) || !logs(file, l.slice(1)) || caught) continue;
    const of = files.get(file) || files.set(file, { gone: 0, added: [] }).get(file);
    if (l[0] === '-') { of.gone++; continue; }
    if (marks.some((k) => k.kind === 'TEMPORARY' && k.file === file && k.from < n && n < k.to)) continue;
    of.added.push({ file, line: n, text: l.slice(1).trim().slice(0, 100) });
  }
  return [...files.values()].filter((f) => f.added.length > f.gone).flatMap((f) => f.added);
}

// What is wrong with a pull request: [{ file, line, why }].
function judge(body, marks, diff, readLogs) {
  const bad = [], done = finished(body);
  for (const m of marks) {
    if (m.kind !== 'TEMPORARY') continue;
    const n = m.issues.find((i) => done.has(i));
    if (n) bad.push({ file: m.file, line: m.from, why: `this pull request finishes #${n}, and what was added to find it is still here (${m.what}). Take it out. If another issue on the mark still needs it, take #${n} off the mark. If #${n} still needs it, the body says "More to come on #${n}: <what is left>" instead` });
  }
  if (readLogs && !says(body)) {
    for (const l of newLogs(diff, marks)) bad.push({ file: l.file, line: l.line, why: `a new log line: ${l.text}. If it is there to find a fault, put it in a mark ("TEMPORARY #<issue>: what it looks for" and "END TEMPORARY #<issue>"). If it is there to stay, the body says "New log lines: <who reads them and why they stay>"` });
  }
  return bad;
}

async function pull(api, env) {
  let number = env.PR_NUMBER;
  if (env.QUEUE_REF) {
    const m = /^(?:refs\/heads\/)?gh-readonly-queue\/.+\/pr-(\d+)-[0-9a-f]{40}$/.exec(env.QUEUE_REF);
    if (!m) throw new Error("the merge queue's branch names no pull request: " + env.QUEUE_REF);
    number = m[1];
  }
  if (!number) {
    const head = encodeURIComponent(env.REPO.split('/')[0] + ':' + env.HEAD_REF);
    const open = await api(`/repos/${env.REPO}/pulls?state=open&head=${head}`);
    if (open.length !== 1) throw new Error(`${env.HEAD_REF} heads ${open.length} open pull requests, not one`);
    return open[0];
  }
  return api(`/repos/${env.REPO}/pulls/${number}`);
}

// The marks whose issue is closed or gone.
async function stale(api, repo, marks) {
  const state = new Map();
  for (const n of new Set(marks.flatMap((m) => m.issues))) state.set(n, await api(`/repos/${repo}/issues/${n}`));
  const over = (n) => !state.get(n) || state.get(n).state !== 'open';
  return marks.filter((m) => m.issues.some(over)).map((m) => {
    const n = m.issues.find(over);
    return { file: m.file, line: m.from, why: `#${n} is ${state.get(n) ? 'closed' : 'no longer on GitHub'}, and ${m.kind === 'TEMPORARY' ? 'what was added to find it' : 'its one-time change'} is still here (${m.what}). Take it out${m.issues.length > 1 ? ', or take that number off the mark if another issue on it still needs it' : ''}` };
  });
}

function github(token) {
  return async (where) => {
    const r = await fetch('https://api.github.com' + where, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'thornswood-temporary' },
    });
    const text = await r.text();
    if ((r.status === 404 || r.status === 410) && /\/issues\/\d+$/.test(where)) return null;
    if (r.status >= 300) throw new Error('HTTP ' + r.status + ': ' + text.slice(0, 300));
    return JSON.parse(text);
  };
}

async function check(args, env, api, say) {
  const arg = (n, or) => (args.includes(n) ? args[args.indexOf(n) + 1] : or);
  const tree = path.resolve(arg('--tree', '.'));
  const { marks, bad, files } = marksIn(tree);
  // A folder nobody checked out would pass with nothing read.
  if (!files) throw new Error('no file to read in ' + tree);
  if (args.includes('--marked')) {
    const named = new Set(marks.filter((m) => m.kind === 'TEMPORARY').flatMap((m) => m.issues));
    for (const n of String(arg('--marked', '')).split(',').map(Number)) if (named.has(n)) say('#' + n);
    return 0;
  }
  if (args.includes('--pr')) {
    const pr = await pull(api, env);
    const from = Number(arg('--from', 0));
    const readLogs = pr.number >= from;
    bad.push(...judge(pr.body, marks, readLogs ? git(tree, ['diff', '-U0', '--no-color', '--no-ext-diff', 'HEAD^1', 'HEAD', '--', ...TREES]) : '', readLogs));
  }
  if (args.includes('--nightly')) bad.push(...await stale(api, env.ISSUES_REPO, marks));
  for (const b of bad) say(`::error file=${b.file},line=${b.line}::${b.file}:${b.line} ${b.why}`);
  say(`${files} files read, ${marks.length} temporary marks, ${bad.length} problems`);
  if (bad.length) say('docs/guide/rules.md, "Temporary tests and logs", has the rule.');
  return bad.length ? 1 : 0;
}

module.exports = { marksOf, finished, newLogs, judge, stale, pull, check };

if (require.main === module) {
  check(process.argv.slice(2), process.env, github(process.env.GH_TOKEN), (l) => console.log(l))
    .then((code) => { process.exitCode = code; })
    .catch((e) => { console.log('::error::the temporary tests could not be checked: ' + e.message); process.exitCode = 1; });
}
