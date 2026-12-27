'use strict';
/*
  test-4405-signout-ends-session.js

      node site\tests\test-4405-signout-ends-session.js

  #4405. Signing out of the site only told the browser to drop its twa
  cookie. The cookie is the account's id, name and the time it was made,
  signed by the site, and identity() in site\lib\auth.js took any copy whose
  signature checked out and that was under thirty days old. So a copy taken
  from a shared machine or a browser backup kept working for the rest of the
  thirty days after its owner signed out, and for staff it carries bans,
  deletions and gallery approval.

  Against a real copy of the site in a scratch folder on a spare port:
    1. a staff sign in reaches the hub;
    2. a copy of that cookie is taken, and the owner signs out;
    3. the copy is refused afterwards;
    4. a fresh sign in by the same account still works;
    5. another account's sign in, made before, is untouched;
    6. after the site restarts, the copy is still refused and the fresh
       sign in still works, so the end of the sign in is kept, not held in
       memory only;
    7. what the site keeps of the sign out names no Discord id.

  Nothing leaves the machine and the scratch folder is removed at the end.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const SITE_SRC = path.join(siteFiles.APP, 'server.js');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-4405-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const AELA = '111111111111111111';
const BJORN = '222222222222222222';
siteFiles.copy(dir, SITE_SRC);
fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: '', clientSecret: '', botToken: '', guildId: '', invite: '' },
  botKey: crypto.randomBytes(16).toString('hex'),
  admins: [AELA, BJORN],
  secret: SECRET,
  gameCheckPort: 1,
  onlineFile: path.join(dir, 'online.json')
}, null, 2));

const sign = (v) => crypto.createHmac('sha256', SECRET).update(String(v)).digest('hex').slice(0, 32);
// The cookie the site's Discord sign in sets: id|name|made|signature.
function signIn(id, name, made) {
  const at = String(made === undefined ? Date.now() : made);
  return 'twa=' + encodeURIComponent(id + '|' + name + '|' + at + '|' + sign(id + '|' + name + '|' + at));
}

let PORT = 0;
function ask(method, where, cookie) {
  return new Promise((done) => {
    const headers = { cookie: cookie };
    // A sign out is a write, and the site refuses a write that names no page
    // of its own (#1367).
    if (method !== 'GET') headers.origin = 'http://127.0.0.1:' + PORT;
    const req = http.request({ host: '127.0.0.1', port: PORT, method: method, path: where, headers: headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (e) { json = null; }
        done({ status: res.statusCode, json: json, headers: res.headers });
      });
    });
    req.setTimeout(15000, () => req.destroy());
    req.on('error', (e) => done({ status: 0, json: null, headers: {}, error: String(e) }));
    req.end();
  });
}
// Signed in as staff: the hub's whole answer comes back.
const reachesHub = async (cookie) => {
  const r = await ask('GET', '/api/all', cookie);
  return r.status === 200 && !!r.json;
};

async function start() {
  PORT = 0;
  const srv = spawn(process.execPath, ['server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1',
                                          THORNSWOOD_DOCS_LOCAL: '1', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat') })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  // Until it says ready or stops, with no clock of its own: the harness
  // clock stops a copy that never comes up (#5882).
  try {
    await siteFiles.saying(srv, (o) => /\[thornswood-docs\] (ready|NOT READY): /.test(o), 'ready');
    PORT = siteFiles.saidPort(out); return { srv, out: () => out };
  } catch (e) { /* it stopped first, and out says why */ }
  throw new Error('the scratch site never came up:\n' + out);
}
function stop(s) {
  return new Promise((ok) => {
    if (!s || s.srv.exitCode !== null) return ok();
    s.srv.on('exit', ok);
    s.srv.kill();
    setTimeout(ok, 3000).unref();
  });
}

(async () => {
  let site = null;
  try {
    site = await start();

    // 1 and 2
    const aela = signIn(AELA, 'Aela');
    const copy = aela;
    const bjorn = signIn(BJORN, 'Bjorn');
    yes('1 a staff sign in reaches the hub', await reachesHub(aela));
    yes('  and so does another account\'s', await reachesHub(bjorn));
    const out = await ask('POST', '/api/logout', aela);
    const cleared = [].concat(out.headers['set-cookie'] || []).some((c) => /^twa=;.*Max-Age=0/.test(c));
    yes('2 signing out answers ok and clears the cookie in that browser (' + out.status + ')',
        out.status === 200 && !!out.json && out.json.ok === true && cleared);

    // 3, 4 and 5
    yes('3 a copy of the cookie made before the sign out is refused after it', !(await reachesHub(copy)));
    // Made one millisecond after the time the site kept for the sign out,
    // read from what it wrote. On Windows two Node processes' Date.now() can
    // be milliseconds apart either way, and the site's ran up to 3 ms ahead
    // of this one's in every round of a measured run, so a cookie dated by
    // this process's clock could be at or before the sign out (#8061).
    const keptFile = path.join(dir, 'data', 'signouts.json');
    let ended = NaN;
    try { ended = Number(JSON.parse(fs.readFileSync(keptFile, 'utf8'))[sign('signout|' + AELA)]); } catch (e) { ended = NaN; }
    const fresh = signIn(AELA, 'Aela', ended + 1);
    yes('4 a fresh sign in by the same account still works', Number.isFinite(ended) && await reachesHub(fresh),
        Number.isFinite(ended) ? '' : keptFile + ' holds no sign out time for the account');
    yes('5 another account\'s sign in, made before the sign out, is untouched', await reachesHub(bjorn));

    // 6
    await stop(site);
    site = await start();
    yes('6 after the site restarts the copy is still refused', !(await reachesHub(copy)));
    yes('  and the fresh sign in still works', await reachesHub(fresh));

    // 7
    const named = [];
    for (const f of fs.readdirSync(path.join(dir, 'data'))) {
      const p = path.join(dir, 'data', f);
      if (!/^signouts/i.test(f) || !fs.statSync(p).isFile()) continue;
      if (fs.readFileSync(p, 'utf8').indexOf(AELA) >= 0) named.push(f);
    }
    yes('7 what the site keeps of the sign out names no Discord id' + (named.length ? ' (' + named.join(', ') + ' does)' : ''),
        named.length === 0);
  } catch (err) {
    fail++;
    console.log('FAIL  the harness itself threw: ' + String(err && err.stack ? err.stack : err).replace(/\n/g, '\n      '));
  }
  await stop(site);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
