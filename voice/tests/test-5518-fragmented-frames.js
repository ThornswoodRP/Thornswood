/*
  test-5518-fragmented-frames.js

      node voice\tests\test-5518-fragmented-frames.js

  #5518. RFC 6455 section 5.4 lets a message be sent as several frames: a
  first frame with FIN clear, then continuation frames (opcode 0), the last
  with FIN set, with control frames allowed between them. The voice
  service's frame reader (Sock.feed in voice/voice-server.js) never read FIN:
  the first piece was parsed as JSON on its own and dropped when that failed,
  and the continuations were read past as not text, so the message was lost
  without a word and the connection stayed open. A frame with an RSV bit set
  or a reserved opcode was read past the same way, and a frame over the
  1,000,000 byte limit closed the socket with no close frame.

  This starts the real service in a temp folder, talks to it over raw
  sockets that write their own frames, and proves:

    a join split across two frames is welcomed;
    a chat line split across three frames, with a ping between two of them,
    reaches the room whole, and the ping is answered;
    a continuation with no message part way in, a new text frame while one
    is, an RSV bit set, the reserved opcodes 3 and 11, and a pong with FIN
    clear are each answered with a close frame carrying 1002, and the
    socket closes;
    a frame that says it is over 1,000,000 bytes, and a message whose two
    pieces add up to over it, are each answered with 1009, message too big,
    before their bytes are sent;
    and a message split into two pieces that add up to just under the limit
    is still read, and its line reaches the room.

  VOICE points it at another copy of voice-server.js, which is how it was
  shown to fail on the code before the change. Writes only to a temp folder,
  on a loopback port the system hands out.
*/
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');

const VOICE = process.env.VOICE || path.join(REPO_DIR, 'voice', 'voice-server.js');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

/*
  How long any one answer is waited for before the wait gives up and says
  what did not come. Each check waits for the thing it reads (#1926), so this
  only ends a wait on a service that is stuck, as listening() does.
*/
const BOUND_MS = 15000;

/*
  Waits on what a socket has been sent (#1926). me.until(test, what)
  resolves '' once test() holds, checked again as each frame and the close
  come in, or else why it never will: the socket closed without it, or
  BOUND_MS went by. Each check here used to read 200 or 300 ms after
  sending, so on a busy machine an answer that came later read as missing.
  me.heard() is called on every frame and on the close.
*/
function waiter(me) {
  const waits = [];
  me.heard = () => { for (const w of waits.slice()) { w(); } };
  me.until = (test, what) => new Promise((ok) => {
    let bound = null;
    const check = () => {
      if (test()) { end(''); } else if (me.closed) { end('the socket closed without ' + what); }
    };
    const end = (why) => {
      clearTimeout(bound);
      const i = waits.indexOf(check);
      if (i >= 0) { waits.splice(i, 1); }
      ok(why);
    };
    bound = setTimeout(() => end('no ' + what + ' within ' + BOUND_MS / 1000 + ' s'), BOUND_MS);
    waits.push(check);
    check();
  });
  return me;
}

/*
  A page's own ping, answered once the service has handled everything that
  socket sent before it, and written after everything it sent that socket
  before it (#519). So once the pong is in, nothing the service sent this
  socket before it is still to come.
*/
function settle(me, who) {
  const mark = me.msgs.length;
  me.send({ t: 'ping' });
  return me.until(() => me.msgs.slice(mark).some((m) => m.t === 'pong'), 'pong to a ping from ' + who);
}

/* Waits for srv's own "listening on ...:port" line and gives the port it
   names. Each copy starts on port 0, so the system gives it a port as it
   binds and no other process can take that port first (#7364). Given another
   port, it waits for that one. If the service stops first, the error says
   why, with what it printed. It keeps no clock of its own (#7859): the
   harness's clock stops a service that never speaks. */
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => {
      out += d;
      const m = /\[voice\] listening on \S+:(\d+)/.exec(out);
      if (m && (port === 0 || Number(m[1]) === port)) { end(null, Number(m[1])); }
    };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') +
                                         'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    function end(err, got) {
      srv.stdout.removeListener('data', said);
      srv.stderr.removeListener('data', more);
      srv.removeListener('exit', gone);
      if (err) { bad(err); } else { ok(got); }
    }
    srv.stdout.on('data', said);
    srv.stderr.on('data', more);
    srv.on('exit', gone);
  });
}

/*
  One frame as a browser sends it, masked: b0 is the first byte as it goes
  (FIN, the RSV bits and the opcode), data its bytes. The length is written
  in the shortest form, or as the 8 byte form when long is given, whatever
  data holds, which is how a frame that only says it is big is sent.
*/
function frame(b0, data, long) {
  let head;
  if (long !== undefined) {
    head = Buffer.alloc(10); head[0] = b0; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(long), 2);
  } else if (data.length < 126) {
    head = Buffer.from([b0, 0x80 | data.length]);
  } else if (data.length < 65536) {
    head = Buffer.from([b0, 0x80 | 126, data.length >> 8, data.length & 255]);
  } else {
    head = Buffer.alloc(10); head[0] = b0; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(data.length), 2);
  }
  const key = crypto.randomBytes(4);
  const body = Buffer.from(data);
  for (let i = 0; i < body.length; i++) { body[i] ^= key[i & 3]; }
  return Buffer.concat([head, key, body]);
}
const FIN = 0x80;
const textFrame = (obj) => frame(FIN | 0x1, Buffer.from(JSON.stringify(obj), 'utf8'));
/* A message's JSON cut into pieces at the given byte offsets. */
function pieces(obj, cuts) {
  const data = Buffer.from(JSON.stringify(obj), 'utf8');
  const out = [];
  let from = 0;
  for (const at of cuts.concat([data.length])) { out.push(data.subarray(from, at)); from = at; }
  return out;
}

/* A raw socket that has done the handshake as pid, with every frame it is
   sent. */
async function raw(port, pid) {
  const token = await joinToken(port, pid);
  return new Promise((ok, bad) => {
    const s = net.connect(port, '127.0.0.1');
    const me = waiter({ sock: s, frames: [], msgs: [], closed: false,
                        send: (o) => s.write(textFrame(o)) });
    let buf = Buffer.alloc(0), up = false;
    const shake = setTimeout(() => bad(new Error('no answer to the handshake for ' + pid + ' within ' + BOUND_MS / 1000 + ' s')), BOUND_MS);
    s.on('connect', () => {
      s.write('GET / HTTP/1.1\r\nHost: 127.0.0.1:' + port + '\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
              'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ' + crypto.randomBytes(16).toString('base64') + '\r\n' +
              'Sec-WebSocket-Protocol: thornswood, ' + token + '\r\n\r\n');
    });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!up) {
        const i = buf.indexOf('\r\n\r\n');
        if (i < 0) { return; }
        clearTimeout(shake);
        if (!/^HTTP\/1\.1 101/.test(buf.slice(0, i).toString())) { bad(new Error('no 101')); return; }
        buf = buf.slice(i + 4); up = true; ok(me);
      }
      const had = me.frames.length;
      for (;;) {
        if (buf.length < 2) { break; }
        let len = buf[1] & 0x7f, off = 2;
        if (len === 126) { if (buf.length < 4) { break; } len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) { break; } len = Number(buf.readBigUInt64BE(2)); off = 10; }
        if (buf.length < off + len) { break; }
        const op = buf[0] & 0x0f;
        const body = buf.slice(off, off + len);
        buf = buf.slice(off + len);
        me.frames.push({ op: op, body: body });
        if (op === 1) { try { me.msgs.push(JSON.parse(body.toString('utf8'))); } catch (e) { } }
      }
      if (me.frames.length > had) { me.heard(); }
    });
    s.on('close', () => {
      clearTimeout(shake);
      if (!up) { bad(new Error('the socket for ' + pid + ' closed before the handshake was answered')); }
      me.closed = true;
      me.heard();
    });
    s.on('error', () => { });
  });
}
const closeCode = (c) => {
  const f = c.frames.find((x) => x.op === 8);
  return f && f.body.length >= 2 ? f.body.readUInt16BE(0) : 0;
};

/*
  Every join proves itself with a token (#1303). One token opens one
  connection and goes with the handshake, after 'thornswood' (#1337, #1322).
*/
/*
  The site, as far as the service asks it anything: every ticket owns its
  profile. So the service mints each join token itself (joinToken).
*/
function siteThatSaysYes() {
  return new Promise((ok) => {
    const site = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.method === 'POST' && req.url === '/api/play/owns') {
          res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
        } else {
          res.writeHead(404).end();
        }
      });
    });
    // Once it is up it holds nothing open, so a harness that ends by letting
    // its loop drain still ends; before that the listen itself keeps it alive.
    site.listen(0, '127.0.0.1', () => { site.unref(); ok('http://127.0.0.1:' + site.address().port); });
  });
}
let SITE = '';

/*
  A join token as the launcher gets one: asked of the service, which mints
  it on its own clock once the site says the ticket owns the profile. It was
  signed here with this process's Date.now(), and the service refuses a
  token minted before it started by its own clock; on Windows two node
  processes can read the wall clock a few ms apart (#1867).
*/
function joinToken(port, pid) {
  return new Promise((ok, bad) => {
    const body = JSON.stringify({ profileId: pid, ticket: 'a ticket the stand-in site takes' });
    const req = http.request({ host: '127.0.0.1', port: port, path: '/token', method: 'POST', agent: false,
                               headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => {
        let doc = null;
        try { doc = JSON.parse(b); } catch (e) { }
        if (res.statusCode === 200 && doc && typeof doc.token === 'string') { ok(doc.token); return; }
        bad(new Error('the service minted no token for profile ' + pid + ': ' + res.statusCode + ' ' + b.slice(0, 200)));
      });
    });
    req.on('error', bad);
    req.end(body);
  });
}

/* The gamemode's position feed, stood in for: these profiles are in the world. */
async function inWorld(port, pids) {
  const body = JSON.stringify({ who: pids.map((pid) => ({ profileId: pid, pos: [0, 0, 0], angleZ: 0, cell: 'a room' })) });
  const r = await fetch('http://127.0.0.1:' + port + '/positions', { method: 'POST', body: body });
  if (r.status !== 204) throw new Error('/positions answered ' + r.status);
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-5518-'));
  fs.copyFileSync(VOICE, path.join(dir, 'voice-server.js'));
  fs.copyFileSync(path.join(path.dirname(VOICE), 'headlines.js'), path.join(dir, 'headlines.js'));
  SITE = await siteThatSaysYes();
  const srv = spawn(process.execPath, ['voice-server.js'], { cwd: dir,
    env: Object.assign({}, process.env, { THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_VOICE_BIND: '127.0.0.1',
                                          THORNSWOOD_SITE: SITE,
                                          THORNSWOOD_CHAT_DIR: path.join(dir, 'chat') }) });
  let srvLog = '';
  srv.stdout.on('data', (d) => { srvLog += d; });
  srv.stderr.on('data', (d) => { srvLog += d; });
  const PORT = await listening(srv, 0);
  const pids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  await inWorld(PORT, pids);

  console.log('a join split across two frames:');
  const a = await raw(PORT, 1);
  const [j1, j2] = pieces({ t: 'join', profileId: 1, name: 'Alva' }, [10]);
  a.sock.write(frame(0x1, j1));
  a.sock.write(frame(FIN | 0x0, j2));
  let why = await a.until(() => a.msgs.some((m) => m.t === 'welcome'), 'welcome');
  yes('is welcomed', !why, why);

  console.log('\na chat line split across three frames, a ping between two of them:');
  const b = await raw(PORT, 2);
  b.send({ t: 'join', profileId: 2, name: 'Brand' });
  why = await b.until(() => b.msgs.some((m) => m.t === 'welcome'), 'welcome') ||
        await a.until(() => a.msgs.some((m) => m.t === 'peers' && m.peers.some((p) => p.profileId === 2)),
                      'roster with Brand in it, to Alva');
  yes('Brand joins whole', !why, why);
  const words = 'a line sent in three pieces';
  const [c1, c2, c3] = pieces({ t: 'chat', text: words }, [7, 20]);
  b.sock.write(frame(0x1, c1));
  b.sock.write(frame(0x0, c2));
  b.sock.write(frame(FIN | 0x9, Buffer.from('between')));
  b.sock.write(frame(FIN | 0x0, c3));
  why = await a.until(() => a.msgs.some((m) => m.t === 'chat' && m.text === words), 'the line, to Alva');
  yes('the line reaches the room whole', !why, why);
  const pong = b.frames.find((f) => f.op === 0xa);
  yes('the ping between its pieces is answered with its own bytes', !!pong && pong.body.toString() === 'between');
  yes('and Brand is still connected', !b.closed);

  /* Each refused frame: sent on its own socket, after a whole join. */
  async function refused(what, pid, bytes, code) {
    const s = await raw(PORT, pid);
    s.send({ t: 'join', profileId: pid, name: 'Tester' + pid });
    let w = await s.until(() => s.msgs.some((m) => m.t === 'welcome'), 'welcome');
    if (w) { yes(what + ': joins first', false, w); return; }
    for (const f of bytes) { s.sock.write(f); }
    w = await s.until(() => s.closed, 'close');
    yes(what + ': closed with ' + code + ' (' + closeCode(s) + ')', !w && closeCode(s) === code, w);
  }

  console.log('\nframes that are not read:');
  await refused('a continuation with no message part way in', 3, [frame(FIN | 0x0, Buffer.from('{"t":"ping"}'))], 1002);
  const [n1] = pieces({ t: 'chat', text: 'never finished' }, [8]);
  await refused('a new text frame while a message is part way in', 4,
                [frame(0x1, n1), textFrame({ t: 'chat', text: 'cut in' })], 1002);
  await refused('a text frame with RSV1 set', 5, [frame(FIN | 0x40 | 0x1, Buffer.from('{"t":"ping"}'))], 1002);
  await refused('a frame with the reserved opcode 3', 6, [frame(FIN | 0x3, Buffer.from('x'))], 1002);
  await refused('a frame with the reserved opcode 11', 7, [frame(FIN | 0xb, Buffer.alloc(0))], 1002);
  await refused('a pong with FIN clear', 8, [frame(0xa, Buffer.alloc(0))], 1002);
  // Only the header and mask go: the service answers before any body.
  await refused('a frame that says it is 1,000,001 bytes', 9, [frame(FIN | 0x1, Buffer.alloc(0), 1000001)], 1009);
  await refused('a message whose two pieces come to 1,000,001 bytes', 10,
                [frame(0x2, Buffer.alloc(600000)), frame(FIN | 0x0, Buffer.alloc(0), 400001)], 1009);

  console.log('\na message in two pieces just under the limit:');
  const e = await raw(PORT, 11);
  e.send({ t: 'join', profileId: 11, name: 'Eir' });
  why = await e.until(() => e.msgs.some((m) => m.t === 'welcome'), 'welcome');
  // A short line carried in a message made big by a field the service does
  // not read, so the chat limits leave it be and only its size is tested.
  const big = { t: 'chat', text: 'a big message in two pieces', pad: 'x'.repeat(999000) };
  const [f1, f2] = pieces(big, [500000]);
  e.sock.write(frame(0x1, f1));
  e.sock.write(frame(FIN | 0x0, f2));
  why = why || await a.until(() => a.msgs.some((m) => m.t === 'chat' && m.text === big.text), 'the big line, to Alva');
  yes('is read, and its line reaches the room', !why && !e.closed, why);

  try { a.sock.destroy(); b.sock.destroy(); e.sock.destroy(); } catch (x) { }
  await new Promise((ok) => { srv.once('exit', ok); srv.kill(); });
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log('FAIL  the harness itself: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
