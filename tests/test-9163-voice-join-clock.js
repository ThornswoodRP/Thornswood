// test-9163-voice-join-clock.js
//
//     node tests\test-9163-voice-join-clock.js
//
// #9163. About twenty voice harnesses gave each join its own clock for the
// welcome, 4 s in most and 20 s in two, and four gave a raw socket 4 s for
// its handshake. The service sends the welcome the moment the join arrives,
// so the clock measured only the runner: on a Windows gate share stalled by
// the builds beside it, test-4356-profile-limits.js and
// test-4466-emote-limit.js failed "no welcome" in the same second against a
// healthy service. #7859 took the same kind of clock off the wait for
// "listening". Each wait now ends on the welcome, or on the socket closing
// first, which fails at once and says so, and the harness's clock stops a
// service that never answers. This checks:
//   1. no voice harness gives a join a time for its welcome or a socket a
//      time for its handshake;
//   2. the join in test-4356-profile-limits.js resolves on the welcome;
//   3. and rejects, naming the close code, when the socket closes first.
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

// A stand-in for the WebSocket global: open, message and close are driven
// by hand, and close goes to every listener as the real one does.
class FakeSocket extends EventEmitter {
  constructor() { super(); FakeSocket.last = this; this.sent = []; }
  send(d) { this.sent.push(d); }
  addEventListener(type, fn) { this.on(type, fn); }
  close() { }
  hear(o) { if (this.onmessage) this.onmessage({ data: JSON.stringify(o) }); }
  shut(code) {
    const ev = { code: code };
    if (this.onclose) this.onclose(ev);
    this.emit('close', ev);
  }
}

(async function main() {
  // ---- 1 --------------------------------------------------------------
  const timed = [];
  let seen = 0;
  for (const dir of [path.join('voice', 'tests'), 'tests']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => /\.js$/.test(n))) {
      if (f === path.basename(__filename)) continue;
      const src = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      if (!/'welcome'/.test(src)) continue;
      seen++;
      if (/setTimeout\([^\n]*new Error\('no (welcome|handshake|answer to the handshake)/.test(src)) timed.push(path.join(dir, f));
    }
  }
  yes('the harnesses that wait for a welcome are found (' + seen + ')', seen >= 20);
  yes('none gives a join a time for its welcome or a socket one for its handshake (' + timed.join(', ') + ')',
      timed.length === 0);

  // ---- 2 --------------------------------------------------------------
  const src = body(fs.readFileSync(path.join(ROOT, 'voice', 'tests', 'test-4356-profile-limits.js'), 'utf8'), 'join');
  yes('voice/tests/test-4356-profile-limits.js has join()', src.length > 0);
  const join = new Function('WebSocket', 'PORT', 'tokenFor', 'sockets', src + '\nreturn join;')(
    FakeSocket, 1, () => 't', []);
  let p = join(4356, 'Lydia');
  FakeSocket.last.hear({ t: 'chat', text: 'before' });
  FakeSocket.last.hear({ t: 'welcome', peer: 1, profileId: 4356 });
  let r = await p.then((v) => ({ got: v.got.length }), (e) => ({ error: e.message }));
  yes('it resolves on the welcome, with what came before it (' + r.got + ')', r.got === 2, JSON.stringify(r));

  // ---- 3 --------------------------------------------------------------
  p = join(4357, 'Jenassa');
  FakeSocket.last.shut(1008);
  r = await p.then((v) => ({ got: v }), (e) => ({ error: e.message }));
  yes('a socket that closes before its welcome is a rejection that names its close code',
      /closed \(code 1008\) before its welcome/.test(r.error || ''), JSON.stringify(r));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
