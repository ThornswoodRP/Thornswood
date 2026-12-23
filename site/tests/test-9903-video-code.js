'use strict';
/*
  test-9903-video-code.js

      node site/tests/test-9903-video-code.js

  #9903. The launcher plays a waiting gallery video in a video element, which
  cannot send a header, so its address carried the 30-day sign-in as
  /up/<name>?ticket=. Now staff ask POST /api/gallery/video-code with the
  sign-in in the Authorization header, and the address carries only that code.

  1. Only staff, with the sign-in in the header, get a code, only for a video
     that is waiting, and the code holds no part of the sign-in.
  2. The code opens its own file at /up/<name>?code=, ranges too, and no other
     file. A changed code or the sign-in in its place is refused.
  3. /up refuses ?ticket= on a video outright. A waiting picture still takes
     it until every launcher on Main sends the header (#7023).
  4. The code runs out after fifteen minutes, and opens nothing once the video
     has left the queue.
  5. Nothing the site wrote holds a code or a sign-in.

  It drives the real site on a copy in a scratch folder, with the Discord stub
  test-7023-launcher-code.js uses, and the same clock file to age a code.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const SITE_SRC = process.argv[2] || path.join(__dirname, '..', '..', 'site', 'server.js');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-9903-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const OUTBOUND = path.join(dir, 'outbound.txt');
const SKEW = path.join(dir, 'skew.txt');

siteFiles.copy(dir, SITE_SRC);
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret',
             botToken: 'harness-bot', guildId: '9903', invite: '' },
  botKey: crypto.randomBytes(24).toString('hex'), admins: [], secret: SECRET,
  gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
}, null, 2));
fs.writeFileSync(path.join(dir, 'data', 'linked.json'), '{}');
fs.writeFileSync(SKEW, '0');
// Waiting on staff: two videos and a picture. Removed and accepted names
// are not here, so a code cannot open them.
fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
const MP4 = Buffer.concat([Buffer.from('0000001866747970', 'hex'), Buffer.alloc(40, 7)]);
fs.writeFileSync(path.join(dir, 'uploads', 'road.mp4'), MP4);
fs.writeFileSync(path.join(dir, 'uploads', 'other.mp4'), MP4);
fs.writeFileSync(path.join(dir, 'uploads', 'a-shot.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
const now = Date.now();
fs.writeFileSync(path.join(dir, 'uploads', 'uploads.json'), JSON.stringify({
  'road.mp4': { orig: 'road.mp4', by: 'Tester', note: '', at: now },
  'other.mp4': { orig: 'other.mp4', by: 'Tester', note: '', at: now },
  'a-shot.png': { orig: 'a-shot.png', by: 'Tester', note: '', at: now }
}));
const PENDING = path.join(dir, 'data', 'gallery-pending.json');
function waiting(names) {
  fs.writeFileSync(PENDING, JSON.stringify(names.map((n) => ({ name: n, by: 'Tester', note: '', at: now, from: 'launcher' }))));
}
waiting(['road.mp4', 'other.mp4', 'a-shot.png']);

/* The guild: 111 holds Playtester, which opens the game, and 444 holds
   Loremaster, a staff role that works the gallery queue. The token
   exchange's code picks who @me is. The clock is the real one plus the
   milliseconds in TS_SKEW, so the harness can age a code without waiting. */
function stub() {
  const https = require('https');
  const { EventEmitter } = require('events');
  const realNow = Date.now;
  Date.now = () => { let skew = 0; try { skew = Number(require('fs').readFileSync(process.env.TS_SKEW, 'utf8')) || 0; } catch (e) { } return realNow() + skew; };
  const say = (line) => { try { require('fs').appendFileSync(process.env.TS_STUB_LOG, line + '\n'); } catch (e) { } };
  const roles = [{ id: 'r-play', name: 'Playtester' }, { id: 'r-lore', name: 'Loremaster' }];
  const members = [
    { user: { id: '111', username: 'tester', global_name: 'Tester' }, roles: ['r-play'] },
    { user: { id: '444', username: 'lore', global_name: 'Lore' }, roles: ['r-lore'] }
  ];
  let lastCode = '';
  function fake(a, b, c) {
    const cb = typeof b === 'function' ? b : c;
    let host = '', where = '';
    if (typeof a === 'string' || a instanceof URL) { const u = new URL(String(a)); host = u.hostname; where = u.pathname + u.search; }
    else { host = String(a.hostname || a.host || ''); where = String(a.path || ''); }
    const req = new EventEmitter();
    let sent = '', ended = false;
    req.setTimeout = () => req; req.destroy = () => { };
    req.write = (d) => { sent += String(d); return true; };
    req.end = (d) => {
      if (ended) return; ended = true;
      if (d) sent += String(d);
      let body = null;
      if (host === 'discord.com' && where === '/api/oauth2/token') {
        const m = /code=([A-Za-z0-9-]+)/.exec(sent) || /"code":"([A-Za-z0-9-]+)"/.exec(sent);
        lastCode = m ? m[1] : '';
        body = { access_token: 'harness-token' };
      }
      if (host === 'discord.com' && where === '/api/users/@me') {
        body = { id: '111', username: 'tester', global_name: 'Tester', avatar: 'abc123' };
      }
      if (host === 'discord.com' && where === '/api/v10/guilds/9903') body = { id: '9903', name: 'Harness' };
      if (host === 'discord.com' && where.indexOf('/api/v10/guilds/9903/members?') === 0) body = members;
      if (host === 'discord.com' && where === '/api/v10/guilds/9903/roles') body = roles;
      say((body ? 'STUBBED ' : 'OUTBOUND ') + host + where);
      setImmediate(() => {
        if (!body) { req.emit('error', new Error('the harness lets no request leave this machine')); return; }
        const res = new EventEmitter();
        res.statusCode = 200; res.headers = {}; res.complete = true;
        res.setEncoding = () => { }; res.resume = () => { };
        if (cb) cb(res);
        res.emit('data', Buffer.from(JSON.stringify(body)));
        res.emit('end');
      });
    };
    return req;
  }
  https.request = fake;
  https.get = function (a, b, c) { const r = fake(a, b, c); r.end(); return r; };
}
fs.writeFileSync(path.join(dir, 'stub.js'), '(' + stub.toString() + ')();\n');

let PORT = 0;
function ask(method, where, headers, body) {
  return new Promise((done) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const h = Object.assign({}, headers || {});
    if (data) { h['content-type'] = 'application/json'; h['content-length'] = data.length; }
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: where, headers: h, agent: false }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (d) => { b += d; });
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: b }));
    });
    r.on('error', (e) => done({ status: 0, headers: {}, body: String(e) }));
    r.setTimeout(5000, () => r.destroy(new Error('timed out')));
    r.end(data || undefined);
  });
}
const json = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };
const sign = (v) => crypto.createHmac('sha256', SECRET).update(String(v)).digest('hex').slice(0, 32);
const outbound = () => { try { return fs.readFileSync(OUTBOUND, 'utf8'); } catch (e) { return ''; } };
// The ticket the launcher keeps, the same shape makeTicket writes.
function ticket(id, name) {
  const b = Buffer.from(JSON.stringify({ d: String(id), n: String(name || 'x'), x: Date.now() + 3600000 })).toString('base64url');
  return 'tk1.' + b + '.' + sign('ticket:' + b);
}
const header = (t) => ({ Authorization: 'Ticket ' + t });

const codeFor = (t, name) => ask('POST', '/api/gallery/video-code', t ? header(t) : {}, { name });
/* Whether a code's body holds the file's name and the time it runs out, and
   nothing else. The fields are read, not searched for the account's number:
   the time is in milliseconds, and its digits can hold any number (#10043). */
function onlyFileAndTime(body, name) {
  const o = json({ body: Buffer.from(body, 'base64url').toString() });
  return !!o && Object.keys(o).sort().join() === 'n,x' && o.n === name && typeof o.x === 'number';
}
const bodyOf = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

(async () => {
  const srv = spawn(process.execPath, ['-r', path.join(dir, 'stub.js'), 'server.js'], {
    cwd: dir, env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1',
                                                    THORNSWOOD_DOCS_LOCAL: '1', TS_STUB_LOG: OUTBOUND, TS_SKEW: SKEW })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  const handed = [];
  try {
    await siteFiles.listening(srv).then((r) => (PORT = r.port, r));
    const staff = ticket('444', 'Lore');
    const player = ticket('111', 'Tester');
    handed.push(staff, player);

    console.log('THE CODE');
    let r = await codeFor(staff, 'road.mp4');
    const code = json(r).code || '';
    handed.push(code);
    yes('staff, with the sign-in in the header, get a code for a waiting video',
        r.status === 200 && /^vc1\.[A-Za-z0-9_-]+\.[0-9a-f]+$/.test(code));
    yes('and the code is not the sign-in, and holds no part of it',
        code.indexOf(staff) < 0 && code.indexOf(staff.split('.')[1]) < 0 && code.indexOf(staff.split('.')[2]) < 0);
    yes('and names no account', onlyFileAndTime(code.split('.')[1] || '', 'road.mp4'));
    yes('whatever digits the time holds', onlyFileAndTime(bodyOf({ n: 'road.mp4', x: 1798444444444 }), 'road.mp4'));
    yes('and a body with the account in it would be caught',
        !onlyFileAndTime(bodyOf({ n: 'road.mp4', x: 1798000000000, d: '444' }), 'road.mp4') &&
        !onlyFileAndTime(bodyOf({ n: '444', x: 1798000000000 }), 'road.mp4'));
    r = await ask('POST', '/api/gallery/video-code?ticket=' + encodeURIComponent(staff), {}, { name: 'road.mp4' });
    yes('the sign-in in the query is refused at that door', r.status === 400 && !json(r).code);
    r = await codeFor(player, 'road.mp4');
    yes('a sign-in that only plays gets no code', r.status === 403 && !json(r).code);
    r = await codeFor(null, 'road.mp4');
    yes('and nobody signed in gets none', r.status === 403 && !json(r).code);
    r = await codeFor(staff, 'a-shot.png');
    yes('a picture gets no code: it is fetched with the header', r.status === 404 && !json(r).code);
    r = await codeFor(staff, 'gone.mp4');
    yes('a video that is not waiting gets none', r.status === 404 && !json(r).code);
    r = await codeFor(staff, '../road.mp4');
    yes('and nor does a name that is not a file name', r.status === 404 && !json(r).code);

    console.log('\nTHE VIDEO AT /up');
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent(code));
    yes('the code plays its own file, with nothing else asked', r.status === 200 && /^video\/mp4/.test(String(r.headers['content-type'])));
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent(code), { Range: 'bytes=0-9' });
    yes('and seeks in it (a range answers 206)', r.status === 206);
    r = await ask('GET', '/up/other.mp4?code=' + encodeURIComponent(code));
    yes('it opens no other waiting video', r.status === 403);
    r = await ask('GET', '/up/a-shot.png?code=' + encodeURIComponent(code));
    yes('and no waiting picture', r.status === 403);
    const parts = code.split('.');
    const longer = Buffer.from(JSON.stringify({ n: 'road.mp4', x: Date.now() + 365 * 86400000 })).toString('base64url');
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent('vc1.' + longer + '.' + parts[2]));
    yes('a code whose body was changed is refused', r.status === 403);
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent(staff));
    yes('the sign-in put where the code goes is refused', r.status === 403);
    r = await ask('GET', '/up/road.mp4?ticket=' + encodeURIComponent(staff));
    yes('the old ?ticket= form is refused for a video, even with a good staff sign-in', r.status === 400);
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent(code) + '&ticket=' + encodeURIComponent(staff));
    yes('and with a good code beside it', r.status === 400);
    r = await ask('GET', '/up/a-shot.png?ticket=' + encodeURIComponent(staff));
    yes('a waiting picture still takes ?ticket= until every launcher on Main sends the header', r.status === 200);
    r = await ask('GET', '/up/a-shot.png', header(staff));
    yes('and the header', r.status === 200);
    r = await ask('GET', '/up/road.mp4');
    yes('the video with neither code nor sign-in is sign in first', r.status === 401);

    console.log('\nHOW LONG IT LASTS');
    fs.writeFileSync(SKEW, String(14 * 60000));
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent(code));
    yes('fourteen minutes on, the code still plays it', r.status === 200);
    fs.writeFileSync(SKEW, String(16 * 60000));
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent(code));
    yes('sixteen minutes on, it has run out', r.status === 403);
    fs.writeFileSync(SKEW, '0');
    waiting(['other.mp4', 'a-shot.png']);
    r = await ask('GET', '/up/road.mp4?code=' + encodeURIComponent(code));
    yes('a video that left the queue is not opened by a code still in time', r.status === 404);
    waiting(['road.mp4', 'other.mp4', 'a-shot.png']);

    console.log('\nNOTHING WRITES A CODE OR A SIGN-IN DOWN');
    const kept = [];
    (function walk(d) {
      for (const n of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, n.name);
        if (n.isDirectory()) { if (n.name !== 'node_modules' && n.name !== 'public' && n.name !== 'lib') walk(f); }
        else if (/\.(log|json|txt|jsonl)$/.test(n.name)) kept.push(fs.readFileSync(f, 'utf8'));
      }
    })(dir);
    const said = out + '\n' + kept.join('\n');
    const leaked = handed.filter((x) => x && said.indexOf(x) >= 0);
    yes('no code or sign-in is in the site\'s output or any file it wrote (' + handed.length + ' looked for)',
        handed.length >= 3 && leaked.length === 0);
    yes('nothing tried to leave the machine', outbound().indexOf('OUTBOUND') < 0);
  } catch (e) {
    fail++; console.log('FAIL  ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
  } finally {
    srv.removeAllListeners('close'); srv.kill();
    await new Promise((ok) => setTimeout(ok, 300));
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  }
  if (fail) console.log('\nserver said:\n' + out.slice(-2000));
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
