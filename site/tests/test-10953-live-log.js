'use strict';
/*
  test-10953-live-log.js

      node site\tests\test-10953-live-log.js

  The live log on the staff site's live page (#9079) is the game server's
  log after a place in it, read by serverLogTail in site\lib\serverlogs.js
  every few seconds. Before #10953 it lost lines two ways: more than 500
  lines between two asks kept the last 500 and moved the page past them all,
  and a line longer than one read (256 KB) sent the page back to the same
  place on every ask, so the log stopped there.

  What it proves, against a scratch log, with the real function lifted out
  of the module (requiring it reads the site's config and asks GitHub):
    - every line appended after the page's place reaches it, once and in
      order, when 600 arrive between two asks
    - a line longer than one read goes out cut at 2000 characters, and the
      lines after it still come
    - a long line still being written sends nothing yet and keeps the place
    - opening the page shows the last 500 whole lines of the end of the file
    - a roll (a file shorter than the place) starts the page on the new file
*/
const fs = require('fs');
const path = require('path');
const os = require('os');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'lib', 'serverlogs.js'), 'utf8').split('\r\n').join('\n');
function grab(name) {
  const at = SRC.indexOf('function ' + name + '(');
  if (at < 0) throw new Error('site/lib/serverlogs.js has no function ' + name);
  const b = SRC.indexOf('{', at);
  let d = 0;
  for (let i = b; i < SRC.length; i++) {
    if (SRC[i] === '{') d++;
    else if (SRC[i] === '}') { d--; if (d === 0) return SRC.slice(at, i + 1); }
  }
  throw new Error('unbalanced braces reading ' + name);
}
function grabLine(name) {
  const m = SRC.match(new RegExp('^const ' + name + ' = [^;]+;', 'm'));
  if (!m) throw new Error('site/lib/serverlogs.js has no const ' + name);
  return m[0];
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-livelog-'));
process.on('exit', function () { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { /* gone already */ } });
const LOG = path.join(TMP, 'server.log');
const SERVER_LOGS = { main: LOG, dev: path.join(TMP, 'server-dev.log') };
// The log's length, read from its bytes: the harness writes the file itself
// between looks, so a stat before a write would only be a stat of then.
function logBytes() { return fs.readFileSync(LOG).length; }
void SERVER_LOGS;
const lifted = ['TAIL_FIRST', 'TAIL_MOST', 'TAIL_LINES', 'LINE_MOST'].map(grabLine)
  .concat([grab('serverLogTail'), grab('lineAfter')]).join('\n') + '\n({ serverLogTail })';
const { serverLogTail } = eval(lifted);

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
// The page's own loop: ask from next a few times and keep what comes.
function follow(from, asks) {
  const got = [];
  let next = from;
  for (let i = 0; i < asks; i++) {
    const r = serverLogTail('main', next);
    if (!r.ok) return { got, next, why: r.why };
    got.push(...r.lines);
    next = r.next;
  }
  return { got, next };
}

// ---- a busy stretch ---------------------------------------------------------
fs.writeFileSync(LOG, 'start\n');
let open = serverLogTail('main', -1);
yes('the page opens on the last line', open.ok && open.lines.join('|') === 'start' && open.next === 6);
let body = '';
for (let i = 1; i <= 600; i++) body += 'line ' + i + '\r\n';
fs.appendFileSync(LOG, body);
let r = serverLogTail('main', open.next);
yes('one answer holds at most 500 lines, the first ones', r.lines.length === 500 && r.lines[0] === 'line 1' && r.lines[499] === 'line 500');
let f = follow(open.next, 3);
yes('every one of 600 lines reaches the page, in order',
    f.got.length === 600 && f.got.every((l, i) => l === 'line ' + (i + 1)));
yes('and the place ends at the end of the file', f.next === logBytes());

// ---- a line longer than one read ------------------------------------------
fs.writeFileSync(LOG, 'first line\n');
open = serverLogTail('main', -1);
fs.appendFileSync(LOG, 'x'.repeat(300 * 1024));
r = serverLogTail('main', open.next);
yes('a long line still being written sends nothing yet and keeps the place', r.ok && r.lines.length === 0 && r.next === open.next);
fs.appendFileSync(LOG, '\nafter the long line\n');
f = follow(open.next, 3);
yes('a line longer than one read goes out cut at 2000 characters',
    f.got.length === 2 && f.got[0] === 'x'.repeat(2000) + '...');
yes('and the line after it still comes', f.got[1] === 'after the long line');
yes('and the place ends at the end of the file after it', f.next === logBytes());

// ---- opening the page ------------------------------------------------------
body = 'a half line from before the window\n';
for (let i = 1; i <= 3000; i++) body += 'entry ' + String(i).padStart(5, '0') + '\n';
fs.writeFileSync(LOG, body);
open = serverLogTail('main', -1);
yes('opening shows the last 500 whole lines', open.lines.length === 500 && open.lines[499] === 'entry 03000' && open.lines[0] === 'entry 02501');
yes('and the place is the end of the file', open.next === logBytes());
fs.writeFileSync(LOG, 'y'.repeat(100 * 1024));
r = serverLogTail('main', -1);
yes('an end of file with no line end yet sends nothing and opens again next time', r.ok && r.lines.length === 0 && r.next === -1);

// ---- a roll ---------------------------------------------------------------
fs.writeFileSync(LOG, 'new day\n');
r = serverLogTail('main', 999999);
yes('a file shorter than the place was rolled, so the page starts on the new one', r.lines.join('|') === 'new day');
r = serverLogTail('dev', -1);
yes('no log on this box says so', !r.ok && r.why === 'no server log on this box');

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
