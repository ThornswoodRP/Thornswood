// test-5882-listening-clock.js
//
//     node tests\test-5882-listening-clock.js
//
// #5882. On a Windows gate share, copies of the site that were not broken
// failed "did not say it was listening within 15 seconds", with nothing
// printed: the runner's system disk was saturated by the harnesses beside
// them, and node.exe was slow to start. listening() in tests\site-files.js
// now keeps no clock of its own; the harness's own clock stops a copy that
// never speaks, and every site harness waits on it, or on saying(), the same
// way (#5831 was the same failure in test-3147-lines). This checks:
//   1. listening() and saying() set no timer, no harness hands listening() a
//      time to give up, no harness counts its own way to a copy's port or
//      ready line, and no PowerShell harness's Wait-OwnLine keeps a clock
//      (#7874);
//   2. it resolves with the port a copy said, and what it printed;
//   3. it rejects, with what the copy printed, when the copy stops first,
//      and when the copy had already stopped.
// Reads files and runs no site, so it changes nothing.
'use strict';
const EventEmitter = require('events');
const fs = require('fs');
const path = require('path');
const siteFiles = require('./site-files');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 400) : '')); }
}

// A stand-in child process: stdout, stderr and exit, as listening() reads them.
function child(exitCode) {
  const c = new EventEmitter();
  c.stdout = new EventEmitter();
  c.stderr = new EventEmitter();
  c.exitCode = exitCode === undefined ? null : exitCode;
  return c;
}

(async function main() {
  // ---- 1 --------------------------------------------------------------
  const src = fs.readFileSync(path.join(__dirname, 'site-files.js'), 'utf8');
  const at = src.indexOf('function listening(');
  const body = at < 0 ? '' : src.slice(at, src.indexOf('\n}\n', at));
  yes('tests/site-files.js has listening()', body.length > 0);
  yes('listening() sets no timer of its own', body && !/\bset(Timeout|Interval)\s*\(/.test(body), body.slice(0, 200));
  yes('listening() takes the child and nothing else', /^function listening\(child\)/.test(body));
  const handed = [];
  for (const dir of ['tests', path.join('site', 'tests')]) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => /\.js$/.test(n))) {
      const text = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      if (/siteFiles\.listening\([^()]*,/.test(text)) handed.push(path.join(dir, f));
    }
  }
  yes('no harness hands listening() a time to give up (' + handed.join(', ') + ')', handed.length === 0);
  const at2 = src.indexOf('function saying(');
  const body2 = at2 < 0 ? '' : src.slice(at2, src.indexOf('\n}\n', at2));
  yes('tests/site-files.js has saying(), and it sets no timer of its own', body2.length > 0 && !/\bset(Timeout|Interval)\s*\(/.test(body2));
  // A harness that counts its own way to a copy's port or ready line gives
  // the copy a clock all the same (#5831, #5882).
  const counted = [];
  const clock = /(for \(let \w+ = 0; \w+ < \d+[^)]*\)\s*\{?[^}]{0,240}?|while \([^)]*Date\.now\(\)[^{;]{0,160}?|until\([^;]{0,160}?)(saidPort\(|\(ready\|NOT READY\))/;
  for (const dir of ['tests', path.join('site', 'tests')]) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => /\.js$/.test(n))) {
      if (clock.test(fs.readFileSync(path.join(ROOT, dir, f), 'utf8'))) counted.push(path.join(dir, f));
    }
  }
  yes('no harness waits for a copy to start on a clock of its own (' + counted.join(', ') + ')', counted.length === 0);
  // The PowerShell harnesses' Wait-OwnLine is the same wait, and kept a
  // 20 s clock of its own (#7874).
  const owned = [], timedPs = [];
  for (const dir of ['tests', path.join('site', 'tests'), path.join('scripts', 'tests')]) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => /\.ps1$/.test(n))) {
      const text = fs.readFileSync(path.join(ROOT, dir, f), 'utf8').replace(/\r\n/g, '\n');
      const at3 = text.indexOf('function Wait-OwnLine(');
      if (at3 < 0) continue;
      owned.push(path.join(dir, f));
      const own = text.slice(at3, text.indexOf('\n}\n', at3));
      if (/AddSeconds|AddMilliseconds|\.Wait\(\$|did not say it was listening within/.test(own)) timedPs.push(path.join(dir, f));
    }
  }
  yes('the PowerShell harnesses with a Wait-OwnLine are found (' + owned.length + ')', owned.length >= 4);
  yes('no Wait-OwnLine keeps a clock of its own (' + timedPs.join(', ') + ')', timedPs.length === 0);

  // ---- 2 --------------------------------------------------------------
  let c = child();
  let p = siteFiles.listening(c);
  c.stderr.emit('data', '[thornswood-docs] setup programs: none\n');
  c.stdout.emit('data', '[thornswood-docs] listening on 127.0.0.1:');
  c.stdout.emit('data', '45678\n');
  let r = await p.then((v) => v, (e) => ({ error: e.message }));
  yes('it resolves with the port the copy said (' + r.port + ')', r.port === 45678, JSON.stringify(r));
  yes('and with what the copy printed before it', /setup programs: none/.test(r.out || ''), JSON.stringify(r));
  yes('and stops listening to the copy', c.stdout.listenerCount('data') === 0 && c.listenerCount('exit') === 0);

  // ---- 3 --------------------------------------------------------------
  c = child();
  p = siteFiles.listening(c);
  c.stderr.emit('data', 'Error: listen EADDRINUSE\n');
  c.emit('exit', 1);
  r = await p.then((v) => ({ port: v.port }), (e) => ({ error: e.message }));
  yes('a copy that stops first is a rejection that says so, with what it printed',
      /^the site stopped \(exit 1\) before it was listening/.test(r.error || '') && /EADDRINUSE/.test(r.error || ''), JSON.stringify(r));
  c = child(3);
  r = await siteFiles.listening(c).then((v) => ({ port: v.port }), (e) => ({ error: e.message }));
  yes('a copy that had already stopped is a rejection too', /^the site stopped \(exit 3\)/.test(r.error || ''), JSON.stringify(r));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
