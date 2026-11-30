// test-7859-voice-listening-clock.js
//
//     node tests\test-7859-voice-listening-clock.js
//
// #7859. Every voice harness gave the voice service 15 s to say
// "[voice] listening on". That is the wait #5882 found failing healthy site
// copies on Windows gate shares: with the runner's system disk saturated by
// the builds beside them, node.exe is slow to start, and a copy that was not
// broken failed with nothing printed. Each harness's wait for the service now
// keeps no clock of its own; it ends on the service's own line or its exit,
// and the harness's clock stops a service that never speaks. This checks:
//   1. no voice harness gives the service a time to say it is listening,
//      and no listening() in one sets a timer;
//   2. the wait that test-most.js uses resolves with the port the service
//      said, and stops listening to it;
//   3. it rejects, with what the service printed, when the service stops
//      first.
// Reads files and runs no service, so it changes nothing.
'use strict';
const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 400) : '')); }
}

// The text of function name(...) { ... } in src, '' when there is none. A
// Windows checkout ends its lines \r\n, so they are read as \n first.
function body(src, name) {
  src = String(src).replace(/\r\n/g, '\n');
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) return '';
  const end = src.indexOf('\n}\n', at);
  return end < 0 ? '' : src.slice(at, end + 2);
}

// A stand-in for the service's child process: stdout, stderr and exit.
function child() {
  const c = new EventEmitter();
  c.stdout = new EventEmitter();
  c.stderr = new EventEmitter();
  c.exitCode = null;
  return c;
}

(async function main() {
  // ---- 1 --------------------------------------------------------------
  const timed = [], ticking = [];
  let seen = 0;
  for (const dir of [path.join('voice', 'tests'), 'tests']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => /\.js$/.test(n))) {
      if (f === path.basename(__filename)) continue;
      const src = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      if (!/\[voice\\?\] listening on/.test(src)) continue;
      seen++;
      if (/did not say it was listening/.test(src)) timed.push(path.join(dir, f));
      const b = body(src, 'listening');
      if (b && /\bset(Timeout|Interval)\s*\(/.test(b)) ticking.push(path.join(dir, f));
    }
  }
  yes('the voice harnesses that wait for the service are found (' + seen + ')', seen >= 40);
  yes('none gives the service a time to say it is listening (' + timed.join(', ') + ')', timed.length === 0);
  yes('no listening() in one sets a timer (' + ticking.join(', ') + ')', ticking.length === 0);

  // ---- 2 --------------------------------------------------------------
  const src = body(fs.readFileSync(path.join(ROOT, 'voice', 'tests', 'test-most.js'), 'utf8'), 'listening');
  yes('voice/tests/test-most.js has listening()', src.length > 0);
  const listening = new Function(src + '\nreturn listening;')();
  let c = child();
  let p = listening(c, 0);
  c.stderr.emit('data', '[voice] chat kept in a folder\n');
  c.stdout.emit('data', '[voice] listening on 127.0.0.1:');
  c.stdout.emit('data', '45678\n');
  let r = await p.then((v) => ({ port: v }), (e) => ({ error: e.message }));
  yes('it resolves with the port the service said (' + r.port + ')', r.port === 45678, JSON.stringify(r));
  yes('and stops listening to the service', c.stdout.listenerCount('data') === 0 && c.stderr.listenerCount('data') === 0 &&
      c.listenerCount('exit') === 0);

  // ---- 3 --------------------------------------------------------------
  c = child();
  p = listening(c, 0);
  c.stderr.emit('data', 'Error: Cannot find module headlines.js\n');
  c.emit('exit', 1);
  r = await p.then((v) => ({ port: v }), (e) => ({ error: e.message }));
  yes('a service that stops first is a rejection that says so, with what it printed',
      /stopped \(exit 1\) before it was listening/.test(r.error || '') && /headlines\.js/.test(r.error || ''), JSON.stringify(r));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
