'use strict';
/*
  test-7023-launcher-code.js

      node site/tests/test-7023-launcher-code.js

  The site half of keeping the launcher's sign-in out of every address
  (#7023, for #4701).

  1. A launcher that starts the Discord sign in with hand=code gets, on its
     loopback, a one-time code and its nonce and nothing else: no ticket, no
     name, no avatar. A launcher that does not ask still gets its ticket
     there, until every launcher on Main asks for a code.
  2. POST /api/launcher/exchange gives the ticket, name and avatar for that
     code and nonce once. A second ask, a wrong nonce (which spends the
     code), a code older than 60 seconds and a made-up code are one answer,
     400 why 'code'.
  3. The gallery doors take the ticket in an Authorization header, under
     Ticket or Bearer, /up/<name> too. A header that is not a good ticket is not topped up
     from ?ticket=.
  4. Nothing the site wrote, on its output or in its folder, holds a code or
     a ticket.

  It drives the real site on a copy in a scratch folder on a spare
  127.0.0.1 port, with the Discord stub test-4882-callback-guards.js uses:
  it answers Discord's token exchange, @me, the guild, its members and its
  roles, and lets nothing else leave the machine. The site's clock is the
  real one plus what the harness writes to a file, so a code can be aged
  without waiting a minute. The scratch folder is removed at the end.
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-7023-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const OUTBOUND = path.join(dir, 'outbound.txt');
const SKEW = path.join(dir, 'skew.txt');

siteFiles.copy(dir, SITE_SRC);
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret',
             botToken: 'harness-bot', guildId: '7023', invite: '' },
  botKey: crypto.randomBytes(24).toString('hex'), admins: [], secret: SECRET,
  gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
}, null, 2));
fs.writeFileSync(path.join(dir, 'data', 'linked.json'), '{}');
fs.writeFileSync(SKEW, '0');
// One picture waiting on staff, for the /up door.
fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
fs.writeFileSync(path.join(dir, 'uploads', 'a-shot.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
fs.writeFileSync(path.join(dir, 'uploads', 'uploads.json'), JSON.stringify({
  'a-shot.png': { orig: 'a-shot.png', by: 'Tester', note: '', at: Date.now() }
}));
fs.writeFileSync(path.join(dir, 'data', 'gallery-pending.json'), JSON.stringify([
  { name: 'a-shot.png', by: 'Tester', note: '', at: Date.now(), from: 'launcher' }
]));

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
      if (host === 'discord.com' && where === '/api/v10/guilds/7023') body = { id: '7023', name: 'Harness' };
      if (host === 'discord.com' && where.indexOf('/api/v10/guilds/7023/members?') === 0) body = members;
      if (host === 'discord.com' && where === '/api/v10/guilds/7023/roles') body = roles;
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
const whereTo = (r) => String(r.headers.location || '');
const loopback = (r) => { try { return new URL(whereTo(r)); } catch (e) { return null; } };
const outbound = () => { try { return fs.readFileSync(OUTBOUND, 'utf8'); } catch (e) { return ''; } };
// The ticket the launcher keeps, the same shape makeTicket writes.
function ticket(id, name) {
  const b = Buffer.from(JSON.stringify({ d: String(id), n: String(name || 'x'), x: Date.now() + 3600000 })).toString('base64url');
  return 'tk1.' + b + '.' + sign('ticket:' + b);
}
const header = (t) => ({ Authorization: 'Ticket ' + t });

/* The callback with a state made the way /auth/discord makes one, and the
   attempt cookie that matches. hand goes where /auth/discord puts it. */
function callback(fields) {
  const f = Object.assign({ back: '/', port: '53120', nonce: 'n7023', hand: '',
                            attempt: crypto.randomBytes(16).toString('hex') }, fields);
  const raw = Buffer.from(f.back + '\u0000' + f.port + '\u0000' + f.nonce + '\u0000' +
                          f.attempt + '\u0000' + Date.now() + (f.hand === null ? '' : '\u0000' + f.hand)).toString('base64url');
  return ask('GET', '/auth/discord/callback?code=ok&state=' + encodeURIComponent(raw + '.' + sign(raw)),
             { Cookie: 'twst_' + f.attempt.slice(0, 8) + '=' + f.attempt });
}
const exchange = (code, nonce) => ask('POST', '/api/launcher/exchange', {}, { code, nonce });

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

    console.log('THE START');
    let r = await ask('GET', '/auth/discord?port=53120&nonce=n7023&hand=code');
    let state = '';
    try { state = new URL(whereTo(r)).searchParams.get('state') || ''; } catch (e) { }
    const bits = Buffer.from(state.split('.')[0] || '', 'base64url').toString().split('\u0000');
    yes('/auth/discord with hand=code signs it into the state beside the port and nonce',
        r.status === 302 && bits[1] === '53120' && bits[2] === 'n7023' && bits[5] === 'code' &&
        state.split('.')[1] === sign(state.split('.')[0]));
    r = await ask('GET', '/auth/discord?port=53120&nonce=n7023&hand=ticket');
    try { state = new URL(whereTo(r)).searchParams.get('state') || ''; } catch (e) { state = ''; }
    yes('any other hand is no hand', Buffer.from(state.split('.')[0] || '', 'base64url').toString().split('\u0000')[5] === '');

    console.log('\nTHE LOOPBACK REDIRECT');
    r = await callback({ hand: 'code' });
    let u = loopback(r);
    const code = u ? u.searchParams.get('code') || '' : '';
    if (code) handed.push(code);
    yes('hand=code lands on the launcher\'s port with a code and the nonce',
        r.status === 302 && !!u && u.host === '127.0.0.1:53120' && u.pathname === '/thornswood' &&
        u.searchParams.get('nonce') === 'n7023' && /^[A-Za-z0-9_-]{43}$/.test(code));
    yes('and nothing else: no ticket, name or avatar in the address',
        !!u && [...u.searchParams.keys()].sort().join(',') === 'code,nonce' && whereTo(r).indexOf('tk1.') < 0);
    r = await callback({ hand: null });
    u = loopback(r);
    yes('a launcher that did not ask for a code still gets its ticket there, until the cutover',
        !!u && /^tk1\./.test(u.searchParams.get('ticket') || '') && !u.searchParams.get('code'));
    if (u && u.searchParams.get('ticket')) handed.push(u.searchParams.get('ticket'));

    console.log('\nTHE EXCHANGE');
    r = await exchange(code, 'n7023');
    let o = json(r);
    if (o.ticket) handed.push(o.ticket);
    yes('the code and its nonce give the ticket, the name and the avatar',
        r.status === 200 && /^tk1\./.test(o.ticket || '') && o.name === 'Tester' && o.avatar === 'abc123');
    const whoIs = await ask('POST', '/api/play/who', {}, { ticket: o.ticket });
    yes('and the ticket is one the site takes: /api/play/who reads it as that account',
        whoIs.status === 200 && String(json(whoIs).id) === '111');
    r = await exchange(code, 'n7023');
    yes('the same code a second time is 400 why code', r.status === 400 && json(r).why === 'code' && !json(r).ticket);

    r = await callback({ hand: 'code' });
    const code2 = (loopback(r) || { searchParams: new URLSearchParams() }).searchParams.get('code') || '';
    handed.push(code2);
    r = await exchange(code2, 'other');
    yes('a wrong nonce is 400 why code', r.status === 400 && json(r).why === 'code');
    r = await exchange(code2, 'n7023');
    yes('and it spent the code: the right nonce after it is refused too', r.status === 400 && json(r).why === 'code');

    r = await callback({ hand: 'code' });
    const code3 = (loopback(r) || { searchParams: new URLSearchParams() }).searchParams.get('code') || '';
    handed.push(code3);
    fs.writeFileSync(SKEW, String(61000));
    r = await exchange(code3, 'n7023');
    fs.writeFileSync(SKEW, '0');
    yes('a code older than 60 seconds is 400 why code', r.status === 400 && json(r).why === 'code');

    r = await callback({ hand: 'code' });
    const code4 = (loopback(r) || { searchParams: new URLSearchParams() }).searchParams.get('code') || '';
    handed.push(code4);
    fs.writeFileSync(SKEW, String(59000));
    r = await exchange(code4, 'n7023');
    fs.writeFileSync(SKEW, '0');
    if (json(r).ticket) handed.push(json(r).ticket);
    yes('one 59 seconds old is still taken', r.status === 200 && /^tk1\./.test(json(r).ticket || ''));

    r = await exchange(crypto.randomBytes(32).toString('base64url'), 'n7023');
    yes('a made-up code is 400 why code', r.status === 400 && json(r).why === 'code');
    r = await exchange('', '');
    yes('and so is an empty ask', r.status === 400 && json(r).why === 'code');
    r = await ask('POST', '/api/launcher/exchange', {}, 'not json');
    yes('and one that is not JSON', r.status === 400 && json(r).why === 'code');

    console.log('\nTHE GALLERY DOORS');
    const staff = ticket('444', 'Lore');
    const player = ticket('111', 'Tester');
    handed.push(staff, player);
    r = await ask('GET', '/api/gallery/pending', header(staff));
    yes('a staff ticket in the header opens the queue', r.status === 200 && Array.isArray(json(r).pending));
    r = await ask('GET', '/api/gallery/pending', header(player));
    yes('a ticket that only plays, in the header, is refused as not staff', r.status === 403 && json(r).why === 'role');
    r = await ask('GET', '/api/gallery/pending', header('tk1.nope.nope'));
    yes('a header that is not a good ticket is staff only', r.status === 403 && json(r).error === 'staff only');
    r = await ask('GET', '/api/gallery/pending?ticket=' + encodeURIComponent(staff), header('tk1.nope.nope'));
    yes('and is not topped up from the query', r.status === 403 && json(r).error === 'staff only');
    r = await ask('GET', '/api/gallery/pending?ticket=' + encodeURIComponent(staff));
    yes('the query alone is still read until the cutover', r.status === 200);
    r = await ask('GET', '/api/gallery/pending', { Authorization: 'ticket  ' + staff });
    yes('the word Ticket is read in any case, with any run of spaces', r.status === 200);
    r = await ask('GET', '/api/gallery/pending', { Authorization: 'Bearer ' + staff });
    yes('and Bearer, the scheme the launcher half sends, is read the same way', r.status === 200);
    r = await ask('GET', '/api/gallery/pending', { Authorization: 'Basic ' + staff });
    yes('another scheme is no ticket', r.status === 403 && json(r).error === 'staff only');
    r = await ask('GET', '/up/a-shot.png', header(staff));
    yes('/up/<name> shows a waiting picture to a staff ticket in the header', r.status === 200);
    r = await ask('GET', '/up/a-shot.png', header(player));
    yes('and not to one that only plays', r.status === 403);
    r = await ask('GET', '/up/a-shot.png');
    yes('and asks somebody with neither to sign in', r.status === 401);
    r = await ask('POST', '/api/gallery/report', header(player), { name: 'nothing-here.png' });
    yes('the report door takes the header from somebody who plays (no such picture, so 404)', r.status === 404);
    r = await ask('POST', '/api/gallery/report', {}, { name: 'nothing-here.png' });
    yes('and without it asks for a link', r.status === 401 && json(r).why === 'link');

    console.log('\nNOTHING WRITES A CODE OR A TICKET DOWN');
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
    yes('no code or ticket handed out is in the site\'s output or any file it wrote (' + handed.length + ' looked for)',
        handed.length >= 8 && leaked.length === 0);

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
