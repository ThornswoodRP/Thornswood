'use strict';
/*
  test-4882-callback-guards.js

      node site/tests/test-4882-callback-guards.js

  The guards inside the Discord sign in callback (site/lib/serve.js,
  /auth/discord/callback) that no other site test reached (#4882): the
  launcher port is cut to five digits, the launcher nonce to letters and
  digits, an attempt shorter than 32 characters is refused, and somebody
  banned is not signed in.

  The banned refusal is held twice: standing() (site/lib/members.js) takes
  play away on the Banned role and inGuild away on the ban list, and the
  callback checks st.banned as well. Either one alone keeps the cases below
  refused, so these fail only when the callback's check and standing()'s
  are both gone.

  It drives the real callback on a copy of the site on a spare 127.0.0.1
  port. The states are signed with the copy's own secret, the way
  /auth/discord signs them, so the callback reads exactly what a state
  could carry. A stub loaded ahead of server.js answers Discord's token
  exchange, @me, the guild's members and its roles, and lets nothing else
  leave the machine. The scratch folder is removed at the end.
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

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4882-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const OUTBOUND = path.join(dir, 'outbound.txt');

siteFiles.copy(dir, SITE_SRC);
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  // A bot and a guild, so standing() reads the member's roles from the
  // stubbed guild rather than letting everybody in.
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret',
             botToken: 'harness-bot', guildId: '4882', invite: '' },
  botKey: crypto.randomBytes(24).toString('hex'), admins: [], secret: SECRET,
  gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
}, null, 2));
fs.writeFileSync(path.join(dir, 'data', 'linked.json'), '{}');
// 333 is on the site's own ban list and holds Playtester in the server.
fs.writeFileSync(path.join(dir, 'data', 'bans.json'), JSON.stringify({ '333': { why: 'harness' } }));

/* The guild: 111 holds Playtester, which opens the game. 222 holds
   Playtester and Banned, so they are still in the server and still hold the
   role that would let them in. 333 holds Playtester and is on the ban list.
   The token exchange's code picks who @me is. */
function stub() {
  const https = require('https');
  const { EventEmitter } = require('events');
  const say = (line) => { try { require('fs').appendFileSync(process.env.TS_STUB_LOG, line + '\n'); } catch (e) { } };
  const roles = [{ id: 'r-play', name: 'Playtester' }, { id: 'r-ban', name: 'Banned' }];
  const members = [
    { user: { id: '111', username: 'tester', global_name: 'Tester' }, roles: ['r-play'] },
    { user: { id: '222', username: 'banned', global_name: 'Banned One' }, roles: ['r-play', 'r-ban'] },
    { user: { id: '333', username: 'listed', global_name: 'Listed' }, roles: ['r-play'] }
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
        body = lastCode === 'banned' ? { id: '222', username: 'banned', global_name: 'Banned One' }
          : lastCode === 'listed' ? { id: '333', username: 'listed', global_name: 'Listed' }
          : { id: '111', username: 'tester', global_name: 'Tester' };
      }
      if (host === 'discord.com' && where === '/api/v10/guilds/4882') body = { id: '4882', name: 'Harness' };
      if (host === 'discord.com' && where.indexOf('/api/v10/guilds/4882/members?') === 0) body = members;
      if (host === 'discord.com' && where === '/api/v10/guilds/4882/roles') body = roles;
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
function ask(where, headers) {
  return new Promise((done) => {
    const r = http.get({ host: '127.0.0.1', port: PORT, path: where, headers: headers || {} }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (d) => { b += d; });
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body: b }));
    });
    r.on('error', (e) => done({ status: 0, headers: {}, body: String(e) }));
    r.setTimeout(5000, () => r.destroy(new Error('timed out')));
  });
}
const sign = (v) => crypto.createHmac('sha256', SECRET).update(String(v)).digest('hex').slice(0, 32);
const whereTo = (r) => String(r.headers.location || '');
const setCookies = (r) => [].concat(r.headers['set-cookie'] || []);
const signedIn = (r) => setCookies(r).some((c) => /^twa=[^;]/.test(c));
const outbound = () => { try { return fs.readFileSync(OUTBOUND, 'utf8'); } catch (e) { return ''; } };

/* The callback with a state made the way /auth/discord makes one, but
   carrying these fields as they are, and the attempt cookie that matches. */
function callback(code, fields) {
  const f = Object.assign({ back: '/', port: '', nonce: '', attempt: crypto.randomBytes(16).toString('hex') }, fields);
  const raw = Buffer.from(f.back + '\u0000' + f.port + '\u0000' + f.nonce + '\u0000' +
                          f.attempt + '\u0000' + Date.now()).toString('base64url');
  const cookie = 'twst_' + f.attempt.slice(0, 8) + '=' + f.attempt;
  return ask('/auth/discord/callback?code=' + code + '&state=' + encodeURIComponent(raw + '.' + sign(raw)),
             { Cookie: cookie });
}
const loopback = (r) => { try { return new URL(whereTo(r)); } catch (e) { return null; } };

(async () => {
  const srv = spawn(process.execPath, ['-r', path.join(dir, 'stub.js'), 'server.js'], {
    cwd: dir, env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1',
                                                    THORNSWOOD_DOCS_LOCAL: '1', TS_STUB_LOG: OUTBOUND })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  try {
    await siteFiles.listening(srv).then((r) => (PORT = r.port, r));

    console.log('THE HARNESS ITSELF');
    let r = await callback('ok', { port: '53120' });
    let u = loopback(r);
    yes('a clean state signs the member in and lands on the launcher\'s port',
        r.status === 302 && !!u && u.host === '127.0.0.1:53120' && u.pathname === '/thornswood' && signedIn(r));

    console.log('\nTHE LAUNCHER PORT');
    r = await callback('ok', { port: '7@evil.example' });
    u = loopback(r);
    yes('a port with more than digits in it is cut to its digits, so the ticket stays on the loopback',
        !!u && u.hostname === '127.0.0.1' && u.port === '7' && u.pathname === '/thornswood');
    r = await callback('ok', { port: '5312099' });
    u = loopback(r);
    yes('a port longer than five digits is cut to five', !!u && u.hostname === '127.0.0.1' && u.port === '53120');

    console.log('\nTHE LAUNCHER NONCE');
    r = await callback('ok', { port: '53120', nonce: 'ab-c&ticket=x' });
    u = loopback(r);
    yes('a nonce is cut to its letters and digits',
        !!u && u.searchParams.get('nonce') === 'abcticketx' && u.searchParams.getAll('ticket').length === 1);
    r = await callback('ok', { port: '53120', nonce: 'n'.repeat(80) });
    u = loopback(r);
    yes('a nonce longer than 64 is cut to 64', !!u && u.searchParams.get('nonce') === 'n'.repeat(64));

    console.log('\nTHE ATTEMPT');
    r = await callback('ok', { attempt: crypto.randomBytes(16).toString('hex').slice(0, 31) });
    yes('an attempt shorter than 32, with its own matching cookie, is refused before Discord is asked',
        r.status === 302 && whereTo(r) === '/?discord=expired' && !signedIn(r));

    console.log('\nSOMEBODY BANNED');
    const before = fs.readFileSync(path.join(dir, 'data', 'linked.json'), 'utf8');
    r = await callback('banned', {});
    yes('a banned member still in the server with a role that plays gets the page that says so',
        r.status === 200 && !whereTo(r) && /Not allowed in/.test(r.body) && /banned/i.test(r.body));
    yes('and no sign in cookie', !signedIn(r));
    yes('and is not written into linked.json',
        fs.readFileSync(path.join(dir, 'data', 'linked.json'), 'utf8') === before);
    r = await callback('banned', { port: '53120' });
    yes('and from the launcher gets no ticket either', r.status === 200 && !whereTo(r) && !signedIn(r));
    r = await callback('listed', { port: '53120' });
    yes('somebody on the ban list, still in the server with a role that plays, is refused too',
        r.status === 200 && !whereTo(r) && /Not allowed in/.test(r.body) && !signedIn(r));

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
