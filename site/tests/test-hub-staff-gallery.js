'use strict';
/*
  test-hub-staff-gallery.js

      node .\site\tests\test-hub-staff-gallery.js
      node .\site\tests\test-hub-staff-gallery.js <an older server.js>

  The two halves of staff and the gallery, against a real copy of site\server.js
  in a scratch folder on a spare port, with a stub standing in for Discord so a
  Loremaster exists without anybody being in a real server.

  #742. LEVEL.uploads was 'admin' while every gallery door behind that page
  asked for w.dev, so a Gamemaster, Moderator or Loremaster could approve and
  delete by API and could not open the page that does it: the hub sent them to
  its home. The launcher's Manage on the site button opens that same address,
  /uploads, so for those roles it opened a page they were bounced off. The page
  is 'staff' now and matches the doors.

  #743. Those doors read the twa cookie only. The launcher never has one: the
  Discord callback mints the cookie on the browser and hands the launcher a
  signed ticket. So they take a ticket too now, checked the way
  /api/gallery/report checks its own, with st.dev asked of it rather than
  st.play.

  What it proves, live:
    - a Loremaster cookie opens /api/all, is told the Gallery page is 'staff',
      and gets none of the member or admin material with it;
    - a Playtester cookie is still 401 sign in first, so the hub did not open
      to everybody allowed into the game;
    - an Owner cookie still gets everything it got before;
    - the member and admin doors below the hub gate still refuse that
      Loremaster: the uploads door, the test marks and the sign-in log;
    - every staff gallery door takes the Loremaster cookie, takes a Loremaster
      ticket with no cookie at all, and refuses a Playtester ticket and a
      ticket for somebody who is not in the Discord;
    - the submit door refuses a ticket for somebody not in the Discord as
      'guild' and one for somebody in it with no role as 'role' (#4878).

  And, by reading the files, that the hub page draws the three tiers and that
  the launcher's Manage on the site button still points at /uploads.

  Nothing leaves the machine: a stub loaded ahead of the site answers the two
  Discord addresses standing() needs and makes any other request fail. Every
  copy is under the temp folder and removed at the end.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');
const hubPage = require('../../tests/fixtures/hub-page');

const ROOT = path.join(__dirname, '..', '..');
const APP = path.join(ROOT, 'site');
const SITE_SRC = process.argv[2] || path.join(APP, 'server.js');
// The hub as it reaches the browser: index.html and hub.js, where its script
// moved in #1479 (no inline script under the content security policy).
const HUB = fs.readFileSync(path.join(APP, 'public', 'index.html'), 'utf8') + '\n' +
            fs.readFileSync(path.join(APP, 'public', 'hub.js'), 'utf8');
const SERVER = siteFiles.source(SITE_SRC);
const GALLERY_CS = fs.readFileSync(path.join(ROOT, 'launcher', 'app', 'Gallery.cs'), 'utf8');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ---- what the files say ----------------------------------------------------
// Linked accounts became a staff page with #1010: every staff role bans and
// PKs there. Sessions and the inbox stay admin.
yes('the hub Gallery is a staff page and Linked accounts, Sessions and Inbox are admin',
    /uploads: 'staff', linked: 'admin', sessions: 'admin', inbox: 'admin'/.test(SERVER));
yes('the page gate reads admin as the admin pair and staff as w.dev',
    /LEVEL\[key\] === 'admin' \? !!w\.admin/.test(SERVER) &&
    /LEVEL\[key\] === 'staff' \? !!w\.dev/.test(SERVER));
yes('the hub api gate lets staff in as well as a member',
    /if \(!w\.member && !w\.dev && !\(sharedLive && p === '\/api\/all'\).*sign in first/.test(SERVER));
yes('the test marks stay a member door under it',
    /if \(!w\.member\) return sendJson\(res, 403, \{ error: 'hub members only' \}\);/.test(SERVER));
yes('the member lists in /api/all are held back from staff who are not members',
    /results: w\.member \?/.test(SERVER) && /files: w\.member \?/.test(SERVER) &&
    /uploads: w\.member \?/.test(SERVER));

yes('the uploads door sends a waiting shot through the one staff gate, not a second check of its own',
    /const gs = waiting \? await galleryStaff\(req, url, w\) : null;/.test(SERVER) &&
    (SERVER.match(/await galleryStaff\(req, url, w\)/g) || []).length === 7);

yes('the hub page knows a staff page from an admin one',
    /if \(S\.level\[k\] === 'staff'\) return !!\(S\.me\.dev \|\| S\.me\.admin\);/.test(HUB));
yes('and has one answer for who the hub opens for at all',
    /function inHub\(\) \{ return !!\(S\.me\.admin \|\| S\.me\.dev \|\| S\.me\.sharedLive\); \}/.test(HUB));
async function hubAsStaff() {
  const hub = await hubPage({ path: '/hub', me: { member: false, dev: true, admin: false, name: 'Lydia' },
    level: { uploads: 'staff', live: 'staff', linked: 'admin', sessions: 'admin', inbox: 'admin', economy: 'admin', ledger: 'admin', roadmap: 'admin' } }).ready();
  const tabs = hub.all('a.tab').map((t) => t.textContent.trim()), tiles = hub.all('a.tile').map((t) => t.querySelector('b').textContent.trim());
  yes('staff who are not an admin get Home\'s tiles, for the staff pages and no admin one (' + tiles.join(', ') + ')',
      tiles.length === 2 && tiles.every((t) => /^(Gallery|Live) *staff$/.test(t)));
  yes('and the same tabs, each saying it is a staff page (' + tabs.join(', ') + ')',
      tabs.length === 3 && tabs.filter((t) => /staff$/.test(t)).length === 2);
  yes('the corner says signed in for staff rather than offering them a sign in',
      /Signed in as Lydia *staff/.test(hub.text('whoami')) && !!hub.id('out'));
  const admin = await hubPage({ path: '/hub' }).ready();
  yes('an admin\'s pages say which level they are too', ['staff', 'admin'].every((l) =>
      admin.all('a.tab').some((t) => new RegExp(l + '$').test(t.textContent.trim()))) && admin.all('a.tile').length === 8);
}
yes('nothing in the hub page says admin where the server said staff',
    !/S\.level\[k\] === 'admin' \? '<span/.test(HUB) &&
    !/S\.level\[S\.at\] === 'admin' \?/.test(HUB));
yes('Manage on the site in the launcher still opens /uploads',
    /public static string StaffPage \{ get \{ return Discord\.Site \+ "\/uploads"; \} \}/.test(GALLERY_CS));
yes('no em dash in the site the hub page is written with',
    !/[\u2014]/.test(HUB) && !/[\u2014]/.test(SERVER));

// ---- the scratch site ------------------------------------------------------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-hub-staff-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const BOTKEY = crypto.randomBytes(16).toString('hex');
const GUILD = '900000000000000000';
const OWNER_ID = '111111111111111111';
const LORE_ID = '222222222222222222';
const TESTER_ID = '333333333333333333';
const STRANGER_ID = '444444444444444444';
const GUEST_ID = '555555555555555555';
const OUTBOUND = path.join(dir, 'outbound.txt');

siteFiles.copy(dir, SITE_SRC);
fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
// A client id and secret, so Discord sign in is on and the password door is
// off, the way the live site runs. A bot token and a guild, so standing()
// asks the stub for the roles and decides from them. Nobody on the hand
// written admin list, so no account is short circuited into being staff.
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret',
             botToken: 'harness-bot', guildId: GUILD, invite: '' },
  botKey: BOTKEY,
  admins: [],
  secret: SECRET,
  gameCheckPort: 1,
  onlineFile: path.join(dir, 'online.json')
}, null, 2));
// Two files in uploads, so "the member list came back" and "it came back empty"
// are two different answers, and so the shot waiting on a decision and a file
// that is nobody's business but a member's are two different names (#755).
fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
fs.writeFileSync(path.join(dir, 'uploads', 'a-shot.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
fs.writeFileSync(path.join(dir, 'uploads', 'a-log.txt'), 'a launcher log, not a gallery shot\n');
fs.writeFileSync(path.join(dir, 'uploads', 'uploads.json'), JSON.stringify({
  'a-shot.png': { orig: 'a-shot.png', by: 'Djinn', note: '', at: Date.now() },
  'a-log.txt': { orig: 'launcher.log', by: 'Djinn', note: '', at: Date.now() }
}));
fs.writeFileSync(path.join(dir, 'data', 'inbox.json'), JSON.stringify([{ id: 'report-test', kind: 'bug', title: 'Test report', at: Date.now(), state: 'new', discordId: TESTER_ID }]));
fs.writeFileSync(path.join(dir, 'data', 'gallery-pending.json'), JSON.stringify([
  { name: 'a-shot.png', by: 'Djinn', note: '', alt: 'A test picture', at: Date.now(), from: 'web' }
]));

/* Loaded into the site with -r, ahead of server.js, the way
   test-site-auth.js does it. Written out from this function's own text so it
   is plain code here rather than a string. It answers the two addresses
   standing() needs and nothing else, and writes down anything else that was
   tried so the last check can prove nothing left the machine. */
function stub() {
  const https = require('https');
  const { EventEmitter } = require('events');
  const say = (line) => { try { require('fs').appendFileSync(process.env.TS_STUB_LOG, line + '\n'); } catch (e) { } };
  const GUILD = process.env.TS_STUB_GUILD;
  const ROLES = [{ id: 'r1', name: 'Owner' }, { id: 'r2', name: 'Loremaster' },
                 { id: 'r3', name: 'Playtester' }];
  const member = (id, name, roles) =>
    ({ nick: name, roles: roles, user: { id: id, username: name.toLowerCase(), global_name: name } });
  const MEMBERS = [
    member(process.env.TS_STUB_OWNER, 'Owner', ['r1']),
    member(process.env.TS_STUB_LORE, 'Lore', ['r2']),
    member(process.env.TS_STUB_TESTER, 'Tester', ['r3']),
    // In the Discord with no role yet (#4878).
    member(process.env.TS_STUB_GUEST, 'Guest', [])
  ];
  function answer(where, data) {
    if (where === '/api/v10/users/@me/channels' && data.recipient_id === process.env.TS_STUB_TESTER) return { id: '828282828282828282' };
    if (where === '/api/v10/channels/828282828282828282/messages' && data.content.includes('Staff response') && data.enforce_nonce && data.allowed_mentions.parse.length === 0) return { id: '818181818181818181' };
    // The startup check, the roles and the whole member list: the three the
    // site asks for with a bot token set.
    if (where === '/api/v10/guilds/' + GUILD) return { id: GUILD, name: 'Thornswood (harness)' };
    if (where === '/api/v10/guilds/' + GUILD + '/roles') return ROLES;
    if (where === '/api/v10/guilds/' + GUILD + '/members?limit=1000&after=0') return MEMBERS;
    return null;
  }
  function fake(a, b, c) {
    const cb = typeof b === 'function' ? b : c;
    let host = '', where = '';
    if (typeof a === 'string' || a instanceof URL) {
      const u = new URL(String(a)); host = u.hostname; where = u.pathname + (u.search || '');
    } else {
      host = String(a.hostname || a.host || ''); where = String(a.path || '');
    }
    const req = new EventEmitter();
    let ended = false;
    req.setTimeout = () => req;
    req.destroy = () => { };
    req.write = () => true;
    req.end = (data) => {
      if (ended) return;
      ended = true;
      // GitHub is not asked here: the copy asks it at 127.0.0.1:1 (#5547).
      const body = host === 'discord.com' ? answer(where, data ? JSON.parse(data) : {}) : null;
      say((body ? 'STUBBED ' : 'OUTBOUND ') + host + where);
      setImmediate(() => {
        if (!body) { req.emit('error', new Error('the harness lets no request leave this machine')); return; }
        const res = new EventEmitter();
        res.statusCode = 200; res.headers = {};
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

const sign = (v) => crypto.createHmac('sha256', SECRET).update(String(v)).digest('hex').slice(0, 32);
// The twa cookie the Discord callback would set, built with this copy's secret.
const cookieFor = (id, name) => {
  const at = Date.now();
  const raw = id + '|' + name + '|' + at + '|' + sign(id + '|' + name + '|' + at);
  return 'twa=' + encodeURIComponent(raw);
};
// The ticket the launcher keeps, the same shape makeTicket writes.
function ticket(id, name) {
  const b = Buffer.from(JSON.stringify({ d: String(id), n: String(name || 'x'), x: Date.now() + 3600000 })).toString('base64url');
  return 'tk1.' + b + '.' + sign('ticket:' + b);
}
const q = (id, name) => '?ticket=' + encodeURIComponent(ticket(id, name));

function wait(ms) { return new Promise((ok) => setTimeout(ok, ms)); }

let PORT = 0;
function ask(method, where, headers, body) {
  return new Promise((done) => {
    const data = body === undefined ? null : Buffer.from(body);
    const h = Object.assign({}, headers || {});
    if (data && h['content-length'] === undefined) h['content-length'] = data.length;
    // A browser names the page that sent a signed in write, and the site
    // refuses one that names no page (#1367). These come from its own pages.
    if (method !== 'GET' && h.origin === undefined &&
        Object.keys(h).some((k) => k.toLowerCase() === 'cookie')) h.origin = 'http://127.0.0.1:' + PORT;
    const req = http.request({ host: '127.0.0.1', port: PORT, method: method, path: where, headers: h, agent: false },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { text += d; });
        res.on('end', () => {
          let json = null;
          try { json = JSON.parse(text); } catch (e) { json = null; }
          done({ status: res.statusCode, body: text, json: json });
        });
      });
    req.on('error', (e) => done({ status: 0, body: String(e), json: null }));
    req.setTimeout(10000, () => req.destroy(new Error('timed out')));
    if (data) req.write(data);
    req.end();
  });
}
const asJson = { 'content-type': 'application/json' };

(async () => {
  await hubAsStaff();
  PORT = 0;
  const srv = spawn(process.execPath, ['-r', path.join(dir, 'stub.js'), 'server.js'], {
    cwd: dir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_DOCS_PORT: '0',
      THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1',
      THORNSWOOD_DOCS_LOCAL: '1',
      THORNSWOOD_CHAT_DIR: path.join(dir, 'chat'),
      TS_STUB_LOG: OUTBOUND,
      TS_STUB_GUILD: GUILD,
      TS_STUB_OWNER: OWNER_ID,
      TS_STUB_LORE: LORE_ID,
      TS_STUB_TESTER: TESTER_ID,
      TS_STUB_GUEST: GUEST_ID
    })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });

  try {
    let up = false;
    // No clock of its own: the harness clock stops a copy that never speaks (#5882).
    try { PORT = (await siteFiles.listening(srv)).port; up = true; } catch (e) { /* it stopped first, and out says why */ }
    if (!up) throw new Error('the scratch site never came up:\n' + out);

    // The stub is answering and the roles are being read, or nothing below
    // means anything.
    let r = await ask('GET', '/api/hello', { cookie: cookieFor(LORE_ID, 'Lore') });
    yes('the stub stands in for Discord: a Loremaster cookie reads as staff and not as an admin',
        r.json && r.json.dev === true && r.json.admin === false && r.json.play === true);

    const linkedPath = path.join(dir, 'data', 'linked.json');
    const rosterPath = path.join(dir, 'data', 'roster.json');
    fs.writeFileSync(linkedPath, JSON.stringify({
      [TESTER_ID]: { chars: [{id: 7000}], dev: {chars: [{id: 7001}]} },
      [LORE_ID]: { chars: [{id: 7002}] },
      [OWNER_ID]: { chars: [{id: 7003}], profiles: [7003] }
    }));
    fs.writeFileSync(rosterPath, JSON.stringify({books: {main: {7000: {name: 'Main Character'}, 7002: {name: 'Someone Else'}}, dev: {7001: {name: 'Dev Character'}}}}));
    r = await ask('GET', '/api/gallery/who', { cookie: cookieFor(TESTER_ID, 'Tester') });
    yes('the signed-in reporter has their Discord name as credit', r.status === 200 && JSON.stringify(r.json.credits) === JSON.stringify(['Tester', 'Main Character', 'Dev Character']));
    r = await ask('POST', '/api/gallery/submit?by=Other&alt=Scene', { cookie: cookieFor(TESTER_ID, 'Tester') }, 'bad');
    yes('a web sender cannot claim another identity', r.status === 400 && r.json.why === 'credit');
    const testerBearer = {authorization:'Bearer ' + ticket(TESTER_ID, 'Tester')};
    r = await ask('GET', '/api/gallery/who', testerBearer);
    yes('launcher ticket receives the same gallery credit choices', r.status === 200 && JSON.stringify(r.json.credits) === JSON.stringify(['Tester', 'Main Character', 'Dev Character']));
    r = await ask('POST', '/api/gallery/submit?credit=1&by=Other&alt=Scene', testerBearer, 'bad');
    yes('strict launcher credit rejects any other name', r.status === 400 && r.json.why === 'credit');
    const legacy = await ask('POST', '/api/gallery/submit?by=Original%20Caption&alt=Scene', testerBearer, 'bad');
    yes('legacy clients retain their freeform credit and reach file validation', legacy.status === 415 && legacy.json.why !== 'credit');
    const selected = await ask('POST', '/api/gallery/submit?credit=1&by=Main%20Character&alt=Scene', testerBearer, 'bad');
    yes('a selected owned character credit reaches file validation', selected.status === 415 && selected.json.why !== 'credit');
    const forbidden = await ask('POST', '/api/gallery/submit?credit=1&by=Someone%20Else&alt=Scene', testerBearer, 'bad');
    yes('another account’s character is not a permitted credit', forbidden.status === 400 && forbidden.json.why === 'credit');
    const waitingName = 'tester-waiting.png';
    const pendingPath = path.join(dir, 'data', 'gallery-pending.json');
    const existing = JSON.parse(fs.readFileSync(pendingPath, 'utf8'));
    existing.push({name:waitingName, discordId:TESTER_ID, by:'Tester', alt:'Scene', at:Date.now()});
    fs.writeFileSync(pendingPath, JSON.stringify(existing));
    fs.writeFileSync(path.join(dir, 'uploads', waitingName), 'sample');
    r = await ask('GET', '/api/gallery/mine', testerBearer);
    yes('launcher sees only own waiting submission', r.status === 200 && r.json.pending.length === 1 && r.json.pending[0].name === waitingName && !r.json.pending[0].discordId);
    r = await ask('POST', '/api/gallery/withdraw', {authorization:'Bearer ' + ticket(LORE_ID, 'Lore'), ...asJson}, JSON.stringify({name:waitingName}));
    yes('other account including staff cannot withdraw from own pending route', r.status === 404);
    r = await ask('POST', '/api/gallery/withdraw', {...testerBearer, ...asJson}, JSON.stringify({name:waitingName}));
    yes('owner withdraw removes waiting entry and file', r.status === 200 && !fs.existsSync(path.join(dir, 'uploads', waitingName)) &&
      !JSON.parse(fs.readFileSync(pendingPath, 'utf8')).some(x => x.name === waitingName));
    const reportFile = path.join(dir, 'data', 'for-bot', 'inbox.json');
    const reportRows = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
    reportRows.push({id:'private-owner-report',kind:'report',title:'Private claim',at:Date.now(),state:'new',discordId:TESTER_ID,aboutProfileId:7003});
    fs.writeFileSync(reportFile, JSON.stringify(reportRows));
    const privateReply = JSON.stringify({id:'private-owner-report', reply:'Staff response'});
    r = await ask('POST', '/api/inbox/reply', Object.assign({cookie:cookieFor(OWNER_ID,'Owner')},asJson), privateReply);
    yes('the reported account cannot send a direct reply to its own case', r.status === 400 && !r.json.inbox);
    const reply = JSON.stringify({id:'report-test', reply:'Staff response'});
    r = await ask('POST', '/api/inbox/reply', Object.assign({ cookie: cookieFor(LORE_ID, 'Lore') }, asJson), reply);
    yes('ordinary staff cannot send an admin inbox reply', r.status === 403);
    r = await ask('POST', '/api/inbox/reply', Object.assign({ cookie: cookieFor(OWNER_ID, 'Owner') }, asJson), reply);
    yes('admin reply records the stubbed Discord delivery receipt', r.status === 200 && r.json.inbox.find(x=>x.id === 'report-test').replies[0].messageId === '818181818181818181');
    yes('reply outcome does not disclose a case about the requesting staff account', !r.json.inbox.some(x=>x.id === 'private-owner-report'));

    // ---- the hub gate (#742) -------------------------------------------------
    r = await ask('GET', '/api/all', { cookie: cookieFor(LORE_ID, 'Lore') });
    const lore = r.json || {};
    yes('a Loremaster opens the hub api (' + r.status + ')', r.status === 200);
    yes('and is told the Gallery page is a staff page',
        lore.level && lore.level.uploads === 'staff');
    yes('and that Linked accounts, Sessions and Inbox are admin',
        lore.level && lore.level.linked === 'admin' && lore.level.sessions === 'admin' &&
        lore.level.inbox === 'admin');
    yes('and is handed who the server says they are, staff and not admin',
        lore.me && lore.me.dev === true && lore.me.admin === false);
    yes('and none of the member material comes with it',
        JSON.stringify(lore.results) === '{}' &&
        Array.isArray(lore.files) && lore.files.length === 0 &&
        Array.isArray(lore.uploads) && lore.uploads.length === 0);
    yes('and none of the admin material either',
        Array.isArray(lore.sessions) && lore.sessions.length === 0 &&
        Array.isArray(lore.inbox) && lore.inbox.length === 0);
    yes('the linked accounts, bans, PKs and notes are withheld from a Loremaster',
        Array.isArray(lore.linked) && lore.linked.length === 0 && lore.records &&
        Object.keys(lore.records.bans).length === 0 && Object.keys(lore.records.pk).length === 0 &&
        Object.keys(lore.records.notes).length === 0);
    r = await ask('GET', '/api/staff/records', { cookie: cookieFor(LORE_ID, 'Lore') });
    yes('and a Loremaster cannot read the records directly (' + r.status + ')', r.status === 403);
    r = await ask('GET', '/api/staff/records', { cookie: cookieFor(TESTER_ID, 'Tester') });
    yes('a Playtester cannot read the records, notes included (' + r.status + ')', r.status === 401 || r.status === 403);
    yes('and no document or board is sent to them',
        JSON.stringify(lore.docs) === '{}' && !('boards' in lore));

    r = await ask('GET', '/api/all', { cookie: cookieFor(TESTER_ID, 'Tester') });
    yes('a Playtester is still turned away from the hub api (' + r.status + ')',
        r.status === 401 && r.json && r.json.error === 'sign in first');
    r = await ask('GET', '/api/all');
    yes('and so is nobody at all (' + r.status + ')',
        r.status === 401 && r.json && r.json.error === 'sign in first');

    r = await ask('GET', '/api/all', { cookie: cookieFor(OWNER_ID, 'Owner') });
    const owner = r.json || {};
    yes('an Owner still gets the whole hub (' + r.status + ')',
        r.status === 200 && owner.me && owner.me.admin === true);
    yes('the uploads list among it, the two this copy has on disk',
        Array.isArray(owner.uploads) && owner.uploads.length === 2 &&
        owner.uploads.some((u) => u.name === 'a-shot.png') &&
        owner.uploads.some((u) => u.name === 'a-log.txt'));

    // The doors under the hub gate that are not staff doors stay where they were.
    r = await ask('PUT', '/api/results', { cookie: cookieFor(LORE_ID, 'Lore'), 'content-type': 'application/json' },
                  JSON.stringify({ id: 'test-1', status: 'pass' }));
    yes('a Loremaster cannot write the test marks (' + r.status + ')',
        r.status === 403 && r.json && r.json.error === 'hub members only');
    r = await ask('PUT', '/api/results', { cookie: cookieFor(OWNER_ID, 'Owner'), 'content-type': 'application/json' },
                  JSON.stringify({ id: 'test-1', status: 'pass' }));
    yes('an Owner still can (' + r.status + ')', r.status === 200);
    r = await ask('POST', '/api/upload?name=x.log', { cookie: cookieFor(LORE_ID, 'Lore') }, 'hello');
    yes('the uploads door is still a member door (' + r.status + ')',
        r.status === 401 && r.json && r.json.error === 'sign in first');
    r = await ask('GET', '/api/signins', { cookie: cookieFor(LORE_ID, 'Lore') });
    yes('the sign-in log is still admins only (' + r.status + ')',
        r.status === 403 && r.json && r.json.error === 'admins only');

    // ---- the staff doors, cookie and ticket (#743) ---------------------------
    r = await ask('GET', '/api/gallery/pending', { cookie: cookieFor(LORE_ID, 'Lore') });
    yes('a Loremaster cookie reads the gallery queue (' + r.status + ')',
        r.status === 200 && r.json && r.json.pending.length === 1);
    r = await ask('GET', '/api/gallery/pending', { cookie: cookieFor(TESTER_ID, 'Tester') });
    yes('a Playtester cookie does not (' + r.status + ')',
        r.status === 403 && r.json && r.json.error === 'staff only');

    r = await ask('GET', '/api/gallery/pending' + q(LORE_ID, 'Lore'));
    yes('a Loremaster ticket with no cookie at all reads it (' + r.status + ')',
        r.status === 200 && r.json && r.json.pending.length === 1);
    r = await ask('GET', '/api/gallery/reports' + q(LORE_ID, 'Lore'));
    yes('and lists the reports (' + r.status + ')',
        r.status === 200 && r.json && Array.isArray(r.json.reports));
    r = await ask('GET', '/api/gallery/pending' + q(TESTER_ID, 'Tester'));
    yes('a Playtester ticket is refused, and told it is the role (' + r.status + ')',
        r.status === 403 && r.json && r.json.why === 'role');
    r = await ask('GET', '/api/gallery/pending' + q(STRANGER_ID, 'Stranger'));
    yes('a ticket for somebody the Discord has never heard of is refused (' + r.status + ')',
        r.status === 403 && r.json && r.json.why === 'guild');

    // ---- who may send a picture (#4878) --------------------------------------
    // A launcher ticket at the submit door is held to the join door's answers.
    // Somebody not in the Discord holds no role either, so with the guild
    // refusal gone the role refusal still says no, with the wrong reason: each
    // answer is checked for its own why.
    const send = (id, name) => ask('POST', '/api/gallery/submit' + q(id, name) +
      '&alt=' + encodeURIComponent('A test picture'), {}, '');
    r = await send(STRANGER_ID, 'Stranger');
    yes('a picture sent with the ticket of somebody not in the Discord is refused as not in it (' + r.status + ')',
        r.status === 403 && r.json && r.json.why === 'guild');
    r = await send(GUEST_ID, 'Guest');
    yes('a picture sent with the ticket of somebody in the Discord with no role is refused as the role (' + r.status + ')',
        r.status === 403 && r.json && r.json.why === 'role');

    // ---- the picture itself, /up (#755) --------------------------------------
    // The queue page draws every waiting shot as /up/<name>, and the launcher
    // asks for the same address with its ticket. Both were refused while this
    // door asked w.member alone.
    r = await ask('GET', '/up/a-shot.png', { cookie: cookieFor(LORE_ID, 'Lore') });
    yes('a Loremaster cookie loads the shot that is waiting (' + r.status + ')',
        r.status === 200 && r.body.indexOf('PNG') >= 0);
    r = await ask('GET', '/up/a-shot.png' + q(LORE_ID, 'Lore'));
    yes('a Loremaster ticket with no cookie at all loads it too (' + r.status + ')',
        r.status === 200 && r.body.indexOf('PNG') >= 0);
    r = await ask('GET', '/up/a-shot.png' + q(TESTER_ID, 'Tester'));
    yes('a Playtester ticket does not, and is told it is the role (' + r.status + ')',
        r.status === 403 && /staff role/.test(r.body));
    r = await ask('GET', '/up/a-shot.png' + q(STRANGER_ID, 'Stranger'));
    yes('nor a ticket for somebody the Discord has never heard of (' + r.status + ')',
        r.status === 403 && /not in the Thornswood Discord/.test(r.body));
    r = await ask('GET', '/up/a-shot.png');
    yes('nor nobody at all (' + r.status + ')',
        r.status === 401 && r.body === 'sign in first');
    r = await ask('GET', '/up/a-shot.png', { cookie: cookieFor(TESTER_ID, 'Tester') });
    yes('nor a Playtester cookie (' + r.status + ')',
        r.status === 401 && r.body === 'sign in first');

    // Only the queue opens. The rest of uploads is the member cookie it always
    // was, and a name nobody is waiting on tells a stranger nothing either.
    r = await ask('GET', '/up/a-log.txt', { cookie: cookieFor(LORE_ID, 'Lore') });
    yes('a Loremaster still cannot read a file that is not a waiting shot (' + r.status + ')',
        r.status === 401 && r.body === 'sign in first');
    r = await ask('GET', '/up/a-log.txt' + q(LORE_ID, 'Lore'));
    yes('and neither can that Loremaster ticket (' + r.status + ')',
        r.status === 401 && r.body === 'sign in first');
    r = await ask('GET', '/up/a-log.txt', { cookie: cookieFor(OWNER_ID, 'Owner') });
    yes('an Owner reads it the way it always did (' + r.status + ')',
        r.status === 200 && /launcher log/.test(r.body));
    r = await ask('GET', '/up/a-shot.png', { cookie: cookieFor(OWNER_ID, 'Owner') });
    yes('and the shot with it (' + r.status + ')', r.status === 200);

    r = await ask('POST', '/api/gallery/approve' + q(LORE_ID, 'Lore'), asJson,
                  JSON.stringify({ name: 'a-shot.png' }));
    yes('a Loremaster ticket approves what is waiting (' + r.status + ')',
        r.status === 200 && r.json && r.json.approved === true);
    let gal = [];
    try { gal = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'gallery.json'), 'utf8')); } catch (e) { }
    yes('and the shot is on the public gallery', gal.some((g) => g.name === 'a-shot.png'));
    // Off the queue, so /up closes behind it again and /shot is where it lives.
    r = await ask('GET', '/up/a-shot.png' + q(LORE_ID, 'Lore'));
    yes('once approved it is no longer a waiting shot, so /up closes again (' + r.status + ')',
        r.status === 401 && r.body === 'sign in first');
    r = await ask('GET', '/shot/a-shot.png');
    yes('and anybody at all reads it at /shot (' + r.status + ')', r.status === 200);
    r = await ask('DELETE', '/api/gallery/approved' + q(TESTER_ID, 'Tester'), asJson,
                  JSON.stringify({ name: 'a-shot.png' }));
    yes('a Playtester ticket cannot take it back down (' + r.status + ')', r.status === 403);
    r = await ask('DELETE', '/api/gallery/approved' + q(LORE_ID, 'Lore'), asJson,
                  JSON.stringify({ name: 'a-shot.png' }));
    yes('a Loremaster ticket can (' + r.status + ')', r.status === 200 && r.json && r.json.removed === 1);

    // The actual keyed game-door reply supplies the role catalogue and age.
    fs.writeFileSync(linkedPath, JSON.stringify({
      [TESTER_ID]: { profiles: [7000], chars: [{id:7000}] },
      [LORE_ID]: { profiles: [7002], chars: [{id:7002}] }
    }));
    const serverKey = {'x-thornswood-key': BOTKEY, ...asJson};
    r = await ask('GET', '/api/allowed', {});
    yes('role catalogue is not public', r.status === 401);
    r = await ask('GET', '/api/allowed', serverKey);
    const roles = r.json.staffRoleNames;
    const catalogAt = siteFiles.source().indexOf('function staffRoleCatalog(access) {');
    const catalogEnd = siteFiles.source().indexOf('function holdsStaffRole', catalogAt);
    const catalogFn = new Function(siteFiles.source().slice(catalogAt,catalogEnd) + '\nreturn staffRoleCatalog;')();
    const futureRoles = catalogFn({play:['Lead Community','Co Owner','Owner assistant','Member']});
    yes('every configured Lead and exact Co Owner belong to Council without promoting near-match names',
      futureRoles.some(r=>r.name==='Lead Community'&&r.council) && futureRoles.some(r=>r.name==='Co Owner'&&r.council) && !futureRoles.some(r=>r.name==='Owner assistant'));
    yes('role catalogue contains configured staff but omits ordinary playtester and patrons', r.status === 200 &&
      roles.some(x=>x.name === 'Owner' && x.tier === 'admin' && x.council) &&
      roles.some(x=>x.name === 'Loremaster' && x.tier === 'staff' && !x.council) &&
      roles.some(x=>x.name === 'Support' && x.tier === 'member') && !roles.some(x=>x.name === 'Playtester'));
    yes('role evidence time comes from the actual Discord read and is current', r.json.people.some(x=>x.id === LORE_ID &&
      x.roles.includes('Loremaster') && Number.isSafeInteger(x.roleCheckedAt) && Date.now()-x.roleCheckedAt < 30000));
    // The game uses these rows for both Reports and the per-character Online count.
    const reportDoor = '/api/staff/game/reports';
    const gameReport = (act, id, byProfileId = 7003, route = reportDoor) =>
      ask('POST', route, serverKey, JSON.stringify({act, id, byProfileId}));
    const reportAt = Date.now();
    const linkedBeforeReports = fs.readFileSync(linkedPath, 'utf8');
    const reportLinks = JSON.parse(linkedBeforeReports);
    reportLinks[OWNER_ID] = {profiles: [7003]};
    reportLinks[TESTER_ID].profiles.push(7001);
    fs.writeFileSync(linkedPath, JSON.stringify(reportLinks));
    const gameRow = (id, state, age, aboutProfileId = 7000, from = 'in game') => ({
      id, kind: 'report', title: 'A report', at: reportAt - age, state, from, aboutProfileId,
      profileId: 7002, nearbyChat: [{text: 'Words from the report'}], replies: [{text: 'An answer'}]
    });
    fs.writeFileSync(reportFile, JSON.stringify([
      ...Array.from({length: 26}, (_, i) => gameRow('iclosed' + i, 'closed', i)),
      gameRow('iopen', 'new', 30), gameRow('itaken', 'taken', 31),
      gameRow('iowncase', 'new', 32, 7003),
      gameRow('idevcase', 'new', 33, 7001, 'in game on the dev server'),
      ...JSON.parse(fs.readFileSync(reportFile, 'utf8'))
    ]));
    r = await gameReport('view');
    const gameRows = r.json.rows || [];
    yes('the queue keeps both older active reports and caps only closed reports', r.status === 200 &&
      gameRows.filter(row => row.state === 'closed').length === 25 && !gameRows.some(row => row.id === 'iclosed25') &&
      gameRows.some(row => row.id === 'iopen' && row.state === 'new') && gameRows.some(row => row.id === 'itaken' && row.state === 'taken'));
    yes('the rows for Online count both active reports against the character',
      gameRows.filter(row => row.targetProfile === 7000 && row.state !== 'closed' && row.state !== 'not doing this').length === 2);
    yes('the list omits the staff member’s own case, the other realm, and report conversations',
      !gameRows.some(row => row.id === 'iowncase' || row.id === 'idevcase' || row.nearbyChat.length || row.replies.length));
    for (const id of ['iopen', 'itaken', 'iclosed25']) {
      r = await gameReport('detail', id);
      const rows = r.json.rows || [];
      const found = rows.find(row => row.id === id);
      yes('direct lookup returns ' + id + ' outside the old list limit, without expanding closed history',
        r.status === 200 && rows.filter(row => row.state === 'closed').length === 25 &&
        found?.nearbyChat[0]?.text === 'Words from the report' && found?.replies[0]?.text === 'An answer' &&
        rows.every(row => row.id === id || (!row.nearbyChat.length && !row.replies.length)));
    }
    for (const id of ['imissing', 'iowncase', 'idevcase']) {
      r = await gameReport('detail', id);
      yes('direct Main lookup does not disclose ' + id, r.status === 404 && r.json.error === 'report unavailable' && !r.json.rows);
    }
    r = await gameReport('detail', 'idevcase', 7003, '/dev' + reportDoor);
    yes('the Dev route can open its own report', r.status === 200 && r.json.rows.some(row => row.id === 'idevcase'));
    r = await gameReport('detail', 'iopen', 7000);
    yes('a non-staff character cannot use direct lookup', r.status === 403 && !r.json.rows);
    fs.writeFileSync(linkedPath, linkedBeforeReports);

    const snapshot = {version:1,revision:1,roles,overrides:{Loremaster:{items:false,progression:true,record:false,trade:false,ban:false,reports:false},RetiredRole:{online:true}}};
    const turn = (server, rolePolicy) => ask('POST', (server==='dev'?'/dev':'')+'/api/live', serverKey,
      JSON.stringify({people:[],done:[],rolePolicy}));
    r = await turn('main', snapshot);
    yes('the actual keyed Main snapshot can install policy', r.status === 200);
    const liveAsk = (server, act, who=LORE_ID) => ask('POST','/api/staff/live',{...asJson,cookie:cookieFor(who,'Staff')},
      JSON.stringify({server,act,pid:7000,item:'iron ingot',count:1}));
    r = await liveAsk('main','give');
    yes('an explicit Main items denial blocks a direct forged site request', r.status===403);
    r = await liveAsk('dev','give');
    yes('Main policy does not affect the independent Dev legacy route', r.status===200);
    r = await liveAsk('main','heal');
    yes('an explicit progression grant does not open the admin-only heal to a staff role (#11010)', r.status===403);
    r = await liveAsk('main','look');
    yes('a staff role keeps its default staff actions beside its saved choices', r.status===200);
    r = await liveAsk('main','give',OWNER_ID);
    yes('Council retains access', r.status===200);
    r = await liveAsk('main','give',TESTER_ID);
    yes('ordinary Playtester never gains staff rights', r.status===403 || r.status===401);
    r = await ask('GET','/api/staff/records',{cookie:cookieFor(LORE_ID,'Lore')});
    yes('record denial applies to direct staff records API', r.status===403);
    r = await ask('POST','/api/staff/game/ban',serverKey,JSON.stringify({byProfileId:7002,profileId:7000,why:'test',minutes:1}));
    yes('the keyed in-game ban route checks role policy using its real profile account', r.status===403);
    r = await ask('POST','/api/staff/game/reports',serverKey,JSON.stringify({byProfileId:7002,act:'view'}));
    yes('the keyed in-game reports route also checks role policy', r.status===403);
    r = await ask('POST','/api/staff/game/note',serverKey,JSON.stringify({byProfileId:7002,profileId:7000,why:'test'}));
    yes('the keyed in-game note route applies record denial', r.status===403);
    r = await ask('GET','/api/ledger?server=main',{cookie:cookieFor(LORE_ID,'Lore')});
    yes('trade denial applies to Main ledger read', r.status===403);
    const rewritten = {...snapshot,overrides:{Loremaster:{items:true,progression:true,record:false,trade:false,ban:false,reports:false},RetiredRole:{online:true}}};
    r = await turn('main',rewritten);
    r = await liveAsk('main','give');
    yes('a repeated revision cannot overwrite a Council decision', r.status===403);
    r = await turn('main',snapshot);
    const corrupt = {...snapshot,revision:2,roles:roles.concat([{name:'Playtester',tier:'admin',council:true}])};
    r = await turn('main',corrupt);
    r = await liveAsk('main','look');
    yes('malformed or escalated policy closes access rather than reviving legacy rights', r.status===403);
    r = await turn('main',snapshot);
    r = await liveAsk('main','look');
    yes('a valid authoritative heartbeat restores access', r.status===200);
    r = await ask('POST','/api/live',serverKey,JSON.stringify({people:[],done:[]}));
    r = await liveAsk('main','heal');
    yes('omitted policy after installation is fail-closed', r.status===403);
    fs.writeFileSync(linkedPath, JSON.stringify({
      [TESTER_ID]: {profiles:[7000],dev:{chars:[{id:7000,slot:1}]}},
      [LORE_ID]: {profiles:[7002],chars:[{id:7002,slot:1}]},
      [OWNER_ID]: {profiles:[7003,7004],dev:{chars:[{id:7003,slot:1}]},chars:[{id:7004,slot:1}]}
    }));
    const copy = (body, headers=serverKey, route='/dev/api/staff/game/role-policy-copy') => ask('POST',route,headers,JSON.stringify(body));
    const withReceipt = (rolePolicy, policyCopyDone) => ask('POST','/api/live',serverKey,JSON.stringify({people:[],done:[],rolePolicy,policyCopyDone}));
    r = await turn('main',snapshot);
    r = await copy({byProfileId:7003,revision:1});
    yes('copy waits for a current source and target policy', r.status===403 || r.status===409);
    r = await turn('dev',rewritten);
    r = await copy({byProfileId:7003,revision:1},asJson);
    yes('copy needs the authenticated game door', r.status===401);
    r = await copy({byProfileId:7000,revision:1});
    yes('Dev member without Council is denied', r.status===403);
    r = await copy({byProfileId:7004,revision:1});
    yes('an account cannot request a Dev copy from its Main character',r.status===403);
    r = await copy({byProfileId:7003,revision:0});
    yes('stale source revision is denied',r.status===409);
    r = await copy({byProfileId:7003,revision:1});
    const id = r.json?.id;
    yes('real Dev Council creates immutable copy with exact Main revision',r.status===200 && r.json.state==='waiting' && r.json.mainRevision===1 && /^[a-f0-9]{32}$/.test(id));
    r = await copy({byProfileId:7003,revision:1});
    yes('retry returns the same pending id',r.status===200 && r.json.id===id);
    r = await turn('dev',rewritten);
    yes('Dev heartbeat receives no Main mutation',r.status===200 && r.json.policyCopy===null);
    r = await turn('main',snapshot);
    yes('only Main authenticated heartbeat receives immutable choices',r.status===200 && r.json.policyCopy?.id===id &&
      r.json.policyCopy?.byId===OWNER_ID && r.json.policyCopy?.expectedRevision===1 && r.json.policyCopy?.overrides.Loremaster.items===true);
    r = await withReceipt(snapshot,{id,ok:true,revision:2});
    r = await copy({byProfileId:7003,id});
    yes('claimed success without matching applied revision is withheld',r.status===200 && r.json.state==='waiting');
    r = await withReceipt({...rewritten,revision:2},{id,ok:true,revision:2});
    yes('a matching authenticated Main receipt retires the request',r.status===200 && r.json.policyCopy===null);
    r = await copy({byProfileId:7003,id});
    yes('Dev Council reads the proven actual applied revision', r.status===200 && r.json.state==='done' && r.json.revision===2);
    r = await withReceipt({...rewritten,revision:2},{id,ok:false,why:'late duplicate'});
    r = await copy({byProfileId:7003,id});
    yes('late duplicate receipt does not alter a finished request',r.status===200 && r.json.state==='done');
    r = await turn('dev',{...snapshot,revision:2});
    r = await copy({byProfileId:7003,revision:2});
    const changedId = r.json?.id;
    yes('a second Council request can follow a finished one',r.status===200 && changedId!==id);
    r = await turn('main',{...rewritten,revision:3,overrides:{Loremaster:{movement:false}}});
    r = await copy({byProfileId:7003,id:changedId});
    yes('an independent Main revision change refuses the outdated copy',r.status===200 && r.json.state==='failed');


    // Only fixture state is written. The bot is never contacted or run here.
    fs.writeFileSync(linkedPath,JSON.stringify({
      [TESTER_ID]:{profiles:[7000],chars:[{id:7000,slot:1}]},
      [LORE_ID]:{profiles:[7002],chars:[{id:7002,slot:1}]},
      [OWNER_ID]:{profiles:[7003,7004],chars:[{id:7003,slot:1}],dev:{chars:[{id:7004,slot:1}]}}
    }));
    const askLedger = (realm, body, headers=serverKey) => ask('POST',(realm==='dev'?'/dev':'')+'/api/staff/game/trade-log',headers,JSON.stringify(body));
    const pushLedger = (realm, n, flagged, kind='trade', at=Date.now(), things=[]) => ask('POST',(realm==='dev'?'/dev':'')+'/api/ledger',asJson,JSON.stringify({key:BOTKEY,rows:[{
      at,kind,from:{pid:7000,name:'Fixture A'},to:{pid:7002,name:'Fixture B'},gold:n,things,flagged
    }]}));
    r = await pushLedger('main',23,true);
    yes('Main fixture ledger accepted',r.status===200);
    r = await pushLedger('main',24,false);
    r = await pushLedger('dev',27,true);
    await pushLedger('dev',28,true,'sale',Date.now()-3*86400000,[{n:'Iron Ingot',desc:'1234:Skyrim.esm',c:2}]);
    yes('Dev fixture ledger accepted',r.status===200);
    r = await turn('main',{...snapshot,revision:4});
    r = await turn('dev',{...snapshot,revision:3});
    r = await askLedger('main',{byProfileId:7003},asJson);
    yes('game trade log cannot be read without the game key',r.status===401);
    r = await askLedger('main',{byProfileId:7000});
    yes('ordinary character denied by actual staff authority',r.status===403);
    r = await askLedger('main',{byProfileId:7002});
    yes('a trade denial applies to the game read',r.status===403);
    r = await askLedger('dev',{byProfileId:7003});
    yes('Dev refuses a Main-only profile even when it belongs to Council',r.status===403);
    r = await askLedger('main',{byProfileId:7003,limit:101});
    yes('unbounded game search is denied',r.status===400);
    r = await askLedger('main',{byProfileId:7003,q:'#7000',flagged:true,limit:1,server:'dev'});
    yes('game query returns only selected flags and the actual authenticated realm',r.status===200 && r.json.ok && r.json.rows.length===1 && r.json.rows[0].gold===23 && r.json.rows[0].server==='main');
    r = await askLedger('main',{byProfileId:7003});
    yes('rapid per-account searches are bounded',r.status===429);
    r = await askLedger('dev',{byProfileId:7004,limit:1,days:1,kind:'trade'});
    yes('Dev independently returns only current-day actual Dev trades',r.status===200 && r.json.rows.length===1 && r.json.rows[0].gold===27 && r.json.rows[0].server==='dev' && !r.json.more);
    await wait(1100);
    r=await askLedger('dev',{byProfileId:7004,q:'Iron Ingot',days:7,kind:'sale'});
    yes('item-name search combines with time and category filters',r.status===200 && r.json.rows.length===1 && r.json.rows[0].gold===28);
    // A theft is a kind of row (#9080), so the game's Trade log can pick it like any other.
    await pushLedger('dev',29,false,'theft',Date.now(),[{n:'Gold Ring',desc:'0003b9b8:Skyrim.esm',c:1}]);
    await wait(1100);
    r=await askLedger('dev',{byProfileId:7004,days:1,kind:'theft'});
    yes('the game\'s Trade log can pick thefts',r.status===200 && r.json.rows.length===1 && r.json.rows[0].kind==='theft' && r.json.rows[0].gold===29);
    r = await turn('main',{...snapshot,revision:5,overrides:{Loremaster:{trade:true}}});
    r = await askLedger('main',{byProfileId:7002,limit:1});
    yes('Council trade grant allows a lower staff rank, and the page sees more matches',r.status===200 && r.json.rows.length===1 && r.json.more===true);
    r = await turn('main',{...snapshot,revision:6});
    r = await askLedger('main',{byProfileId:7002});
    yes('revoked trade permission wins before rate status',r.status===403);

    const announce=(realm,body,headers=serverKey)=>ask('POST',(realm==='dev'?'/dev':'')+'/api/staff/game/announcements',headers,JSON.stringify(body));
    r=await turn('main',{...snapshot,revision:7});
    r=await turn('dev',{...snapshot,revision:4});
    r=await announce('main',{act:'list',byProfileId:7003},asJson);
    yes('game announcement read requires game key',r.status===401);
    r=await announce('main',{act:'list',byProfileId:7000});
    yes('ordinary character cannot read announcements',r.status===403);
    r=await announce('dev',{act:'list',byProfileId:7003});
    yes('wrong realm staff character cannot act',r.status===403);
    r=await announce('dev',{act:'list',byProfileId:7004,target:'moon'});
    yes('unknown target is rejected',r.status===400);
    r=await announce('dev',{act:'list',byProfileId:7003,target:'main'});
    yes('target cannot override authenticated origin character',r.status===403);
    r=await announce('dev',{act:'list',byProfileId:7004});
    yes('authorized Council sees both eligible destinations while still on Dev',r.status===200&&r.json.target==='dev'&&r.json.targets.includes('main'));
    const cross={act:'queue',byProfileId:7004,target:'main',id:'fixture-cross-route',text:'Explicit fixture destination',when:Date.now()+60000};
    r=await announce('dev',cross);
    yes('explicit cross realm request queues Main with exact channel and stable id',r.status===200&&r.json.target==='main'&&r.json.channel==='#announcements'&&r.json.id===cross.id);
    r=await announce('dev',{act:'status',byProfileId:7004,id:cross.id});
    yes('same id is isolated from other destination',r.status===404);
    r=await announce('main',{act:'list',byProfileId:7003});
    yes('destination queue includes the authorized cross realm request',r.json.rows.some(x=>x.id===cross.id));
    r=await announce('dev',{act:'cancel',byProfileId:7004,target:'main',id:cross.id});
    yes('explicit cross realm cancellation preserves its target receipt',r.status===200&&r.json.state==='cancelled'&&r.json.target==='main');
    const schedule={act:'queue',byProfileId:7003,id:'fixture-announcement-1',text:'Fixture only',when:Date.now()+60000};
    r=await announce('main',schedule);
    yes('Main schedule gives a queued receipt with exact channel',r.status===200 && r.json.state==='queued' && r.json.canCancel && r.json.channel==='#announcements');
    r=await announce('main',schedule);
    yes('request retry is idempotent',r.status===200 && r.json.id===schedule.id);
    r=await announce('main',{...schedule,text:'Changed fixture'});
    yes('existing event id cannot be reused with new text',r.status===409);
    r=await announce('dev',{act:'list',byProfileId:7004});
    yes('Dev listing never reads Main messages',r.status===200 && r.json.rows.length===0);
    r=await announce('main',{act:'cancel',byProfileId:7002,id:schedule.id});
    yes('other non-admin staff cannot cancel a scheduled announcement',r.status===409);
    r=await announce('main',{act:'cancel',byProfileId:7003,id:schedule.id});
    yes('owner can cancel a future schedule',r.status===200 && r.json.state==='cancelled');
    const instant={act:'queue',byProfileId:7004,id:'fixture-announcement-2',text:'Fixture only',when:0};
    r=await announce('dev',instant);
    yes('Dev send now queues only staff updates with no early cancellation',r.status===200 && r.json.state==='queued' && !r.json.canCancel && r.json.channel==='#staff-updates');
    const receipts=path.join(dir,'data','from-bot','staff-announcement-receipts.json');
    fs.mkdirSync(path.dirname(receipts),{recursive:true});
    fs.writeFileSync(receipts,JSON.stringify({['dev:'+instant.id]:{state:'sent',message:'12345',sentAt:Date.now()}}));
    r=await announce('dev',{act:'status',byProfileId:7004,id:instant.id});
    yes('only the bot receipt confirms a sent announcement',r.status===200 && r.json.state==='sent' && r.json.sentAt>0);
    r=await turn('main',{...snapshot,revision:8,overrides:{Loremaster:{world:false}}});
    r=await announce('main',{act:'list',byProfileId:7002});
    yes('world permission revocation stops private announcement requests',r.status===403);
    const gameTurn=(realm,revision,capability,announcementReceipts=[])=>ask('POST',(realm==='dev'?'/dev':'')+'/api/live',serverKey,JSON.stringify({people:[],done:[],rolePolicy:{...snapshot,revision},announcementCapability:capability,announcementReceipts}));
    const event={medium:'game',act:'queue',byProfileId:7004,target:'main',id:'a'.repeat(32),text:'Local fixture cross-game banner',when:0,banner:true};
    r=await announce('dev',event);
    yes('old destination game cannot receive a relay announcement',r.status===503);
    r=await gameTurn('main',9,true);r=await gameTurn('dev',5,true);
    r=await announce('dev',event);
    yes('authorized explicit relay queues only game, with both real capabilities',r.status===200&&r.json.target==='main'&&r.json.state==='queued'&&r.json.gameTargets.includes('dev'));
    r=await announce('dev',event);
    yes('retrying the exact game event does not add a second queue item',r.status===200&&r.json.id===event.id);
    r=await gameTurn('dev',5,true,[{id:event.id,state:'sent',targeted:1,dispatched:1}]);
    yes('wrong destination poll cannot receive or acknowledge target game event',!r.json.announcements.some(x=>x.id===event.id));
    r=await gameTurn('main',9,true);
    yes('authenticated destination receives exact stable event only when due',r.json.announcements.some(x=>x.id===event.id&&x.banner&&x.text===event.text));
    r=await gameTurn('main',9,true);
    yes('uncertain transport replays the same stable delivery id',r.json.announcements.some(x=>x.id===event.id));
    r=await gameTurn('main',9,true,[{id:event.id,state:'sent',targeted:2,dispatched:1}]);
    yes('inconsistent game delivery receipt leaves the event waiting',r.json.announcements.some(x=>x.id===event.id));
    r=await gameTurn('main',9,true,[{id:event.id,state:'sent',targeted:2,dispatched:2}]);
    yes('confirmed destination receipt removes it from the dispatch list',!r.json.announcements.some(x=>x.id===event.id));
    r=await announce('dev',{medium:'game',act:'list',target:'main',byProfileId:7004});
    yes('actual game publication counts are displayed from the saved receipt',r.json.rows.some(x=>x.id===event.id&&x.state==='sent'&&x.targeted===2&&x.dispatched===2));
    const futureGame={...event,id:'b'.repeat(32),when:Date.now()+60000};
    r=await announce('dev',futureGame);
    yes('future relay schedule is cancellable',r.status===200&&r.json.canCancel);
    r=await announce('dev',{medium:'game',act:'cancel',target:'main',byProfileId:7004,id:futureGame.id});
    yes('future relay cancellation persists',r.status===200&&r.json.state==='cancelled');
    r=await gameTurn('main',9,true);
    yes('cancelled and future events are never published early',!r.json.announcements.length);
    fs.writeFileSync(linkedPath,JSON.stringify({
      [TESTER_ID]:{profiles:[7000],chars:[{id:7000,slot:1}]},
      [LORE_ID]:{profiles:[7002,7005],chars:[{id:7002,slot:1}],dev:{chars:[{id:7005,slot:1}]}},
      [OWNER_ID]:{profiles:[7003,7004],chars:[{id:7003,slot:1}],dev:{chars:[{id:7004,slot:1}]}}
    }));
    r=await turn('main',{...snapshot,revision:10,overrides:{Loremaster:{world:false}}});
    r=await announce('dev',{act:'list',byProfileId:7005,target:'main'});
    yes('source staff permission cannot override revoked destination permission',r.status===403);
    // ---- nothing left the machine -------------------------------------------
    let log = '';
    try { log = fs.readFileSync(OUTBOUND, 'utf8'); } catch (e) { }
    yes('every Discord call went to the stub and nothing else was tried',
        log.indexOf('STUBBED ') >= 0 && log.indexOf('OUTBOUND ') < 0);
    if (log.indexOf('OUTBOUND ') >= 0) console.log('what was tried:\n' + log);

  } catch (e) {
    fail++;
    console.log('FAIL  the harness itself threw: ' + String(e && e.stack ? e.stack : e).replace(/\n/g, '\n      '));
  }

  await new Promise((ok) => {
    srv.on('exit', ok);
    try { srv.kill(); } catch (e) { ok(); }
    setTimeout(ok, 3000).unref();
  });
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
