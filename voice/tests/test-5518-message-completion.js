'use strict';
// Run only the production frame reader, with no network or service startup.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const src = fs.readFileSync(path.join(__dirname, '..', 'voice-server.js'), 'utf8');
const start = src.indexOf('class FrameInput {');
const end = src.indexOf('// ------------------------------------------------------------- signalling', start);
if (start < 0 || end < 0) throw new Error('cannot find the frame reader');
const Sock = vm.runInNewContext(src.slice(start, end) + '\nSock;', {
  Buffer, performance, live: new Set(), corked: new Set(), uncorkDue: false,
  setImmediate() {}, uncorkAll() {}, QUEUE_CEILING: 1048576,
  pingLoopLag: 0, pingTickAt: 0, console: { log() {} }, TextDecoder
});
class Transport extends EventEmitter {
  constructor() { super(); this.sent = []; this.writableLength = 0; this.ended = false; }
  cork() {}
  uncork() {}
  write(b) { this.sent.push(Buffer.from(b)); return true; }
  end(b) { this.write(b); this.ended = true; }
  destroySoon() {}
  destroy() {}
}
function receiver() {
  const transport = new Transport(), sock = new Sock(transport), text = [], audio = [];
  sock.onmessage = m => text.push(m);
  sock.onaudio = b => audio.push(...b);
  return { transport, sock, text, audio };
}
function frame(op, fin, input) {
  const body = Buffer.from(input), len = body.length;
  const head = len < 126 ? 2 : len < 65536 ? 4 : 10;
  const out = Buffer.alloc(head + 4 + len);
  out[0] = op | (fin ? 128 : 0);
  out[1] = 128 | (head === 2 ? len : head === 4 ? 126 : 127);
  if (head === 4) out.writeUInt16BE(len, 2);
  if (head === 10) out.writeBigUInt64BE(BigInt(len), 2);
  const mask = [11, 22, 33, 44];
  out.set(mask, head);
  for (let i = 0; i < len; i++) out[head + 4 + i] = body[i] ^ mask[i & 3];
  return out;
}
let pass = 0, fail = 0;
function yes(label, ok) {
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label);
  if (ok) pass++; else fail++;
}
{
  const { sock, text, transport } = receiver();
  const body = Buffer.from('{"text":"café"}');
  const split = body.indexOf(0xc3) + 1;
  const first = frame(1, false, body.subarray(0, split));
  sock.feed(first.subarray(0, 3));
  sock.feed(first.subarray(3));
  yes('no message before FIN', text.length === 0);
  sock.feed(Buffer.concat([frame(9, true, 'hi'), frame(0, true, body.subarray(split))]));
  yes('ping is answered between fragments', transport.sent[0]?.toString('hex') === '8a026869');
  yes('fragmented text arrives once with UTF-8 intact', text.length === 1 && text[0].text === 'café');
  sock.feed(frame(1, true, '{"text":"next"}'));
  yes('the next message starts fresh', text.length === 2 && text[1].text === 'next');
}
{
  const { sock, audio } = receiver();
  sock.feed(frame(2, false, [1, 2]));
  yes('audio waits for the complete binary message', audio.length === 0);
  sock.feed(frame(0, false, []));
  sock.feed(frame(0, true, [3]));
  yes('binary fragments form one audio packet', audio.join(',') === '1,2,3');
}
{
  const { sock, text } = receiver();
  const body = Buffer.from('"' + 'a'.repeat(999998) + '"');
  sock.feed(frame(1, false, body.subarray(0, 500000)));
  sock.feed(frame(0, true, body.subarray(500000)));
  yes('the existing one-million-byte limit accepts a complete message', text[0]?.length === 999998);
}
for (const body of [Buffer.alloc(0), Buffer.from([3, 233, 98, 121, 101])]) {
  const { sock, transport, text } = receiver();
  let closes = 0;
  sock.onclose = () => closes++;
  sock.feed(frame(1, false, '{"text":'));
  sock.feed(frame(8, true, body));
  yes('a valid close reply is flushed with the ' + (body.length ? 'received status and reason' : 'empty body'),
    transport.ended && transport.sent.length === 1 &&
    transport.sent[0].equals(Buffer.concat([Buffer.from([0x88, body.length]), body])));
  yes('closing abandons unfinished input and notifies once', sock.closed && text.length === 0 && closes === 1);
}
// Exercise the defensive close path directly, without malformed wire input.
for (const [code, reason] of [[1002, 'protocol'], [1007, 'invalid_utf8'], [1009, 'message_limit']]) {
  const { sock, transport } = receiver();
  let closes = 0;
  sock.onclose = () => closes++;
  sock.feed(frame(1, false, '{"text":'));
  sock.failFrame(code, reason);
  sock.feed(frame(0, true, '"discarded"}'));
  transport.emit('close');
  const reply = transport.sent[0];
  yes('defensive close ' + code + ' flushes once and releases input',
    transport.ended && transport.sent.length === 1 && reply.length === 4 &&
    reply[0] === 0x88 && reply[1] === 2 && reply.readUInt16BE(2) === code &&
    sock.fragment === null && sock.buf === null && closes === 1);
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
