'use strict';
const counted = require('../../tests/count-lines');

// Run the service's own timer and socket with separate clocks. A system
// clock change must neither drop a live peer nor keep a silent peer alive.
const assert = require('assert/strict');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'voice-server.js'), 'utf8');
const start = source.indexOf('const live = new Set();');
const end = source.indexOf('// ------------------------------------------------------------- signalling --');
assert(start >= 0 && end > start);

function run(jump) {
  let elapsed = 0, wallOffset = 0, tick, uncork;
  const summaries = [];
  const Sock = vm.runInNewContext(source.slice(start, end) + '\nSock', {
    Buffer, process: { env: {} },
    performance: { now: () => elapsed },
    Date: { now: () => 1000000 + elapsed + wallOffset },
    setInterval(fn, ms) { assert.equal(ms, 25000); tick = fn; },
    setImmediate(fn) { uncork = fn; },
    console: { log(line) { if (line.startsWith('{')) summaries.push(JSON.parse(line)); } }
  });
  const transport = Object.assign(new EventEmitter(), {
    writableLength: 0, cork() {}, uncork() {}, destroy() {},
    write(buf, done) { assert.equal(buf[0], 0x89); done(); return true; }
  });
  const peer = new Sock(transport);
  function beat() {
    elapsed += 25000;
    tick();
    if (uncork) { uncork(); uncork = null; }
  }
  beat();
  transport.emit('data', Buffer.from([0x8a, 0x80, 0, 0, 0, 0])); // one masked control pong
  wallOffset = jump;
  beat(); beat(); beat();
  assert.equal(peer.closed, false, 'still open at exactly 75 seconds since the last read');
  beat();
  assert.equal(peer.closed, true, 'closed on the first tick beyond the deadline');
  assert.equal(summaries.length, 1);
  const s = summaries[0];
  assert.equal(s.reason, 'silent');
  assert.equal(s.ageMs, 125000);
  assert.equal(s.rxAgeMs, 100000);
  assert.equal(s.txAgeMs, 25000);
  assert.equal(s.pingTx, 4);
  assert.equal(s.heartbeat.controlPing.written, 4);
  assert.equal(s.pongRx, 1);
  assert.equal(s.heartbeat.controlPongReadAgeMs, s.rxAgeMs);
}

for (const jump of [0, 60000, -60000]) {
  try {
    run(jump);
    console.log('PASS  heartbeat deadlines and counters with wall clock adjustment of ' + jump + ' ms');
  } catch (e) {
    console.log('FAIL  wall clock adjustment of ' + jump + ' ms: ' + e.message);
    process.exitCode = 1;
  }
}
counted.end();
