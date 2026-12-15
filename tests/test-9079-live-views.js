'use strict';
/*
  test-9079-live-views.js

      node tests/test-9079-live-views.js

  #9079, the live page in the site's staff area. Patrick, 13 Dec 2026 (page
  answer A on upstream SkyMP's admin panel): who is on with their pack and
  profile; kick, mute, warn, private message and an announcement from the web
  page; the live server log; who is speaking. Every action recorded like the
  other staff actions.

  Three parts, each the real code:
    A  the staff block and the staff live block of game\gamemode.js over a
       pretend world: a turn tells the site who is in the world (account,
       place, health, silenced, frozen); each ask the site hands over is done
       by the same doers as the in-game words, says the same words to the
       person, and writes the same moderation.log row, marked from the site
       with the staff member's Discord account; a silence from the site is
       kept in the restraint book with that account; a look answers the pack
       and profile and records nothing; an ask handed again is not done
       twice; answers are kept when the site cannot be asked; the turn comes
       back when the site says;
    B  site\lib\live.js on its own, with the clock in the harness's hands: an
       ask nobody answered in a minute is closed as not answered and never
       handed later;
    C  a copy of the site on a port of the system's choosing, with a stand-in
       voice service: only staff read and ask (a Playtester and nobody
       cannot), only admins get the server log, the log is read on from where
       the last answer left it, a game server's turn needs the door key and
       gets only its own server's asks, an ask on your own account is
       refused, a look's pack goes only to whoever asked, the turn is told to
       come back sooner while the page is open, and who is speaking comes
       from the voice service on this machine.

  Nothing leaves the machine and every copy is under the temp folder.
*/
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('./site-files');

const ROOT = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(p, 'utf8').split(CR).join('');
const GM = read(path.join(ROOT, 'game', 'gamemode.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return null;
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

// ---- A: the blocks, over a pretend world --------------------------------------
const STAFF = slice(GM, '// ==== thornswood staff ====', '// ==== end thornswood staff ====');
const LIVE = slice(GM, '// ==== thornswood staff live ====', '// ==== end thornswood staff live ====');
const CHARACTER_NUMBER = require('./fixtures/character-number-source')(GM);
yes('A the staff block and the staff live block are in gamemode.js between their markers', !!STAFF && !!LIVE);

const STAFFER = 1001, BJORN = 2002, SERA = 4004;
const A_STAFF = 0xff000001, A_BJORN = 0xff000002, A_SERA = 0xff000004;
const GOLD = 0xf, SWORD = 0x12eb7;
const w = {
  online: [A_STAFF, A_BJORN, A_SERA],
  pid: { [A_STAFF]: STAFFER, [A_BJORN]: BJORN, [A_SERA]: SERA },
  name: { [A_STAFF]: 'Aela', [A_BJORN]: 'Bjorn Iron-Hand', [A_SERA]: 'Sera' },
  where: { [A_STAFF]: 'Whiterun:1', [A_BJORN]: '1a26f:Skyrim.esm', [A_SERA]: 'Markarth:4' },
  inv: { [A_BJORN]: { entries: [{ baseId: GOLD, count: 120 }, { baseId: SWORD, count: 1, worn: true }] } },
  kicked: [], said: [], silencedPosts: [], records: [], timeouts: [], files: {}, asked: [], logged: []
};
let siteSays = { why: '', doc: { waiting: [], next: 10000 } };
const mp = {
  get: function (id, key) {
    if (id === 0 && key === 'onlinePlayers') { return w.online.slice(); }
    if (key === 'profileId') { return w.pid[id]; }
    if (key === 'appearance') { return { name: w.name[id] }; }
    if (key === 'worldOrCellDesc') { return w.where[id]; }
    if (key === 'pos') { return [100.4, 200.6, 300]; }
    if (key === 'angle') { return [0, 0, 0]; }
    if (key === 'percentages') { return { health: 0.756, magicka: 1, stamina: 0.5 }; }
    if (key === 'inventory') { return JSON.parse(JSON.stringify(w.inv[id] || { entries: [] })); }
    if (key === 'thornswoodCharacter') { return id === A_BJORN ? { v: 1, cls: 'warrior', prof: 'smith', ranks: {} } : null; }
    if (key === 'thornswoodNeeds') { return { food: 80, drink: 70, rest: 60, temp: 50 }; }
    return undefined;
  },
  set: function () { },
  writeFileWhole: function (file, text) { w.files[file] = text; },
  getServerSettings: function () { return { privDir: 'private', thornswoodServer: 'main' }; },
  getUserByActor: function (a) { return w.online.indexOf(a) >= 0 ? 70 + w.online.indexOf(a) : -1; },
  kick: function (u) { w.kicked.push(u); },
  makeProperty: function () { },
  getDescFromId: function (id) { return id.toString(16) + ':Skyrim.esm'; }
};
const fakeHttp = {
  request: function (opts, cb) {
    const req = {
      on: function () { return req; }, destroy: function () { },
      end: function (body) {
        let doc = null;
        try { doc = JSON.parse(body); } catch (e) { doc = body; }
        if (opts.path === '/say') { w.said.push({ to: doc.profileId, text: doc.text }); }
        if (opts.path === '/silenced') { w.silencedPosts.push(doc); }
        if (cb) { cb({ resume: function () { }, on: function () { } }); }
      }
    };
    return req;
  }
};
const fakeFs = {
  readFileSync: function (file, encoding) {
    if (Object.prototype.hasOwnProperty.call(w.files, file)) { return encoding ? w.files[file] : Buffer.from(w.files[file], 'utf8'); }
    const e = new Error('not here'); e.code = 'ENOENT'; throw e;
  },
  existsSync: function (file) { return Object.prototype.hasOwnProperty.call(w.files, file); },
  appendFileSync: function (p, text) { w.records.push(JSON.parse(text)); },
  mkdirSync: function () { }, writeFileSync: function () { }, unlinkSync: function () { }
};
const box = {
  mp: mp,
  require: function (n) { return n === 'http' ? fakeHttp : n === 'fs' ? fakeFs : n === 'path' ? path : require(n); },
  console: { log: function () { w.logged.push(Array.prototype.join.call(arguments, ' ')); }, error: function () { } },
  Buffer: Buffer,
  log: function () { w.logged.push(Array.prototype.join.call(arguments, ' ')); },
  voicePort: function () { return 7778; },
  guard: function (name, fn) { return fn; },
  setInterval: function () { return 1; },
  clearInterval: function () { },
  setTimeout: function (fn, ms) { w.timeouts.push({ fn: fn, ms: ms }); return w.timeouts.length; },
  clearTimeout: function () { }
};
vm.createContext(box);
box.__thornswoodAccountOf = function (p) { return { [STAFFER]: '511111111111111111', [BJORN]: '544444444444444444' }[p] || ''; };
box.__thornswoodPlaceName = function (desc) { return desc === '1a26f:Skyrim.esm' ? 'Dragonsreach' : ''; };
box.__thornswoodProperty = { itemName: function (e) { return { 15: 'Gold', 77495: 'Iron Sword' }[Number(e.baseId)] || ''; } };
box.__thornswoodProgression = { TABLE: { classes: { warrior: { name: 'Warrior' } }, professions: { smith: { name: 'Smith' } } } };
box.__thornswoodToProfile = function (pid, text) { w.said.push({ to: pid, text: String(text) }); };
box.__thornswoodAskSite = function (route, body, done) {
  w.asked.push({ route: route, body: JSON.parse(JSON.stringify(body)) });
  done(siteSays.why, siteSays.doc);
};
let loaded = true;
try {
  vm.runInContext((CHARACTER_NUMBER || '') + '\n' + STAFF + '\n' + LIVE, box, { filename: 'gamemode.js (staff and staff live)' });
} catch (e) { loaded = false; console.log('      ' + String(e && e.stack || e)); }
const L = box.__thornswoodStaffLive;
const S = box.__thornswoodStaff;
yes('A the blocks load and put their calls on globalThis', loaded && !!L && !!S && typeof S.fromSite === 'function');
const first = w.timeouts.filter((t) => t.ms === 10000);
yes('A the first turn is ten seconds after the load', first.length >= 1);

if (loaded && L && S) {
  const heard = (pid, n) => w.said.slice(n || 0).filter((l) => l.to === pid).map((l) => l.text);
  const BY = { byName: 'Patrick', byId: '599999999999999999' };
  L.turn();
  const people = w.asked[0] && w.asked[0].body.people;
  const bj = (people || []).find((p) => p.pid === BJORN);
  yes('A a turn asks the site /api/live with who is in the world', w.asked.length === 1 && w.asked[0].route === '/api/live' &&
      Array.isArray(people) && people.length === 3);
  yes('A each person with their account, place, health, and no silence or freeze', !!bj && bj.name === 'Bjorn Iron-Hand' &&
      bj.account === '544444444444444444' && bj.place === 'Dragonsreach' && bj.cell === '1a26f:Skyrim.esm' &&
      bj.health === 76 && bj.silenced === 0 && bj.frozen === false && bj.actor === 'ff000002');
  yes('A a person with no place name shows the cell it is', people.find((p) => p.pid === SERA).place === 'Markarth:4');

  const before = w.said.length;
  const recBefore = w.records.length;
  siteSays = { why: '', doc: { next: 2000, waiting: [
    Object.assign({ id: 'w1', act: 'warn', pid: BJORN, why: 'blocking the gate' }, BY),
    Object.assign({ id: 'm1', act: 'message', pid: BJORN, text: 'come to the gate' }, BY),
    Object.assign({ id: 's1', act: 'silence', pid: SERA, minutes: 15, why: 'shouting' }, BY),
    Object.assign({ id: 'a1', act: 'announce', text: 'restart at 9 PM' }, BY),
    Object.assign({ id: 'l1', act: 'look', pid: BJORN }, BY),
    Object.assign({ id: 'u1', act: 'unsilence', pid: BJORN }, BY),
    Object.assign({ id: 'w2', act: 'warn', pid: BJORN, why: '' }, BY),
    Object.assign({ id: 'k2', act: 'kick', pid: 7007, name: 'Gone' }, BY),
    Object.assign({ id: 'k1', act: 'kick', pid: SERA, why: 'griefing' }, BY)
  ] } };
  L.turn();
  const answers = L.answers();
  const byId = {};
  answers.forEach((a) => { byId[a.id] = a; });
  yes('A every ask handed over is answered', answers.length === 9);
  yes('A a warning says the in-game words to the person and is recorded from the site',
      byId.w1.ok && byId.w1.said === 'Warned Bjorn Iron-Hand.' &&
      heard(BJORN, before).some((t) => t === 'A warning from staff: blocking the gate. Read the rules on thornswood.net; the next step is being removed from the world.'));
  const recs = w.records.slice(recBefore);
  const rec = (did) => recs.filter((r) => r.did === did);
  yes('A its moderation.log row is the in-game one, by 0 with the staff member\'s name, from the site, with their account',
      rec('warn').length === 1 && rec('warn')[0].by === 0 && rec('warn')[0].byName === 'Patrick' &&
      rec('warn')[0].from === 'site' && rec('warn')[0].byId === '599999999999999999' &&
      rec('warn')[0].who === BJORN && rec('warn')[0].whoName === 'Bjorn Iron-Hand' && rec('warn')[0].why === 'blocking the gate' &&
      rec('warn')[0].server === 'main');
  yes('A a message reaches the person by name of who sent it, and is recorded',
      byId.m1.ok && heard(BJORN, before).indexOf('A message from staff, Patrick: come to the gate') >= 0 &&
      rec('message').length === 1 && rec('message')[0].why === 'come to the gate' && rec('message')[0].from === 'site');
  const book = JSON.parse(w.files[path.join('private', 'staff-restraints.json')] || '{}');
  yes('A a silence from the site is kept in the restraint book with the staff member\'s account',
      byId.s1.ok && book.silenced && book.silenced[SERA] && book.silenced[SERA].by === 0 &&
      book.silenced[SERA].byAccount === '599999999999999999' &&
      book.silenced[SERA].until - Date.now() > 14 * 60000 && book.silenced[SERA].until - Date.now() <= 15 * 60000);
  yes('A and the voice service is told, the person hears the in-game words, and it is recorded with its minutes',
      w.silencedPosts.length > 0 && !!w.silencedPosts[w.silencedPosts.length - 1].profiles[SERA] &&
      heard(SERA, before).some((t) => /^Staff have silenced you for 15 minutes: shouting\./.test(t)) &&
      rec('silence').length === 1 && rec('silence')[0].minutes === 15 && rec('silence')[0].from === 'site');
  yes('A the announcement reaches everybody in the world and is recorded once',
      byId.a1.ok && byId.a1.said === 'Said to the 3 people in the world.' &&
      [STAFFER, BJORN, SERA].every((p) => heard(p, before).indexOf('Announcement from staff: restart at 9 PM') >= 0) &&
      rec('announce').length === 1 && rec('announce')[0].who === 0 && rec('announce')[0].why === 'restart at 9 PM');
  const look = byId.l1.look;
  yes('A a look answers the pack, with names, records, what is worn and the gold',
      byId.l1.ok && !!look && look.gold === 120 && look.pack.length === 2 &&
      look.pack[0].name === 'Gold' && look.pack[0].record === 'f:Skyrim.esm' && look.pack[0].count === 120 &&
      look.pack[1].name === 'Iron Sword' && look.pack[1].worn === true);
  yes('A and the profile: where, health, needs, class and profession',
      !!look && look.place === 'Dragonsreach' && look.health === 76 && look.magicka === 100 && look.food === 80 &&
      look.cls === 'Warrior' && look.prof === 'Smith' && look.pos.join(',') === '100,201,300');
  yes('A a look records nothing', recs.every((r) => r.did !== 'look'));
  yes('A lifting a silence nobody has is not done, and says so', byId.u1.ok === false && byId.u1.said === 'Bjorn Iron-Hand is not silenced.');
  yes('A a warning with no reason is not done', byId.w2.ok === false && rec('warn').length === 1);
  yes('A a kick of somebody not in the world is not done, and says why', byId.k2.ok === false && /7007/.test(byId.k2.said) && w.kicked.length === 0);
  const kickLater = w.timeouts.filter((t) => t.ms === 4000);
  yes('A a kick tells them the in-game words, ends their session a few seconds on, and is recorded',
      byId.k1.ok && heard(SERA, before).some((t) => t === 'Staff have ended your session: griefing. Read the rules on thornswood.net before you come back.') &&
      kickLater.length === 1 && (kickLater[0].fn(), w.kicked.length === 1) && rec('kick').length === 1 && rec('kick')[0].from === 'site');
  const soon = w.timeouts[w.timeouts.length - 1];
  yes('A with answers to hand over, the next turn is a second away', !!soon && soon.ms === 1000);

  // The same asks handed again, as if the site had not had the answers yet.
  const again = w.said.length, recAgain = w.records.length;
  siteSays = { why: 'the site could not be reached', doc: null };
  L.turn();
  yes('A a turn the site misses keeps the answers for the next', w.asked[w.asked.length - 1].body.done.length === 9 && L.answers().length === 9);
  siteSays = { why: '', doc: { next: 2000, waiting: [Object.assign({ id: 'w1', act: 'warn', pid: BJORN, why: 'blocking the gate' }, BY)] } };
  L.turn();
  yes('A the next hands them over, and an ask handed again is not done twice',
      w.asked[w.asked.length - 1].body.done.length === 9 && L.answers().length === 0 &&
      w.said.length === again && w.records.length === recAgain);
  yes('A with nothing to hand over, the turn comes back when the site says', w.timeouts[w.timeouts.length - 1].ms === 2000);
  siteSays = { why: '', doc: { next: 999999, waiting: [] } };
  L.turn();
  yes('A and never later than 30 seconds, whatever it says', w.timeouts[w.timeouts.length - 1].ms === 30000);

  // The in-game words still go through the same doers.
  const p2 = L.people(Date.now()).find((p) => p.pid === SERA);
  yes('A a person the site silenced shows as silenced in the next turn', !!p2 && p2.silenced === 15);
  const lifted = S.fromSite(Object.assign({ act: 'unsilence', pid: SERA }, BY));
  yes('A lifting it from the site lets them speak, and is recorded', lifted.ok && lifted.said === 'Sera can speak again.' &&
      w.records[w.records.length - 1].did === 'unsilence' && w.records[w.records.length - 1].from === 'site');
}

// ---- B: site\lib\live.js, with the clock in the harness's hands ----------------
{
  const live = require(path.join(ROOT, 'site', 'lib', 'live.js'));
  const t0 = 1000000;
  const ask = live.cleanLiveAsk({ server: 'dev', act: 'kick', pid: 42, why: 'x' });
  const row = live.askLive(ask, { id: '511111111111111111', name: 'Owner' }, t0);
  let turn = live.liveTurn('dev', { people: [], done: [] }, t0 + 1000);
  yes('B an ask is handed to its server while it waits', turn.waiting.length === 1 && turn.waiting[0].id === row.id && turn.waiting[0].byId === '511111111111111111');
  turn = live.liveTurn('dev', { people: [], done: [] }, t0 + live.ASK_LATE_MS + 1);
  yes('B an ask nobody answered in a minute is never handed again', turn.waiting.length === 0);
  const shown = live.liveAsksFor('dev', { id: '511111111111111111' }, t0 + live.ASK_LATE_MS + 2).find((a) => a.id === row.id);
  yes('B and the page says it was not answered and where to look', !!shown && shown.state === 'late' && /staff channel/.test(shown.said));
  turn = live.liveTurn('dev', { people: [], done: [{ id: row.id, ok: true, said: 'late answer' }] }, t0 + live.ASK_LATE_MS + 3);
  yes('B a late answer does not turn it into done', turn.waiting.length === 0 && live.liveAsksFor('dev', { id: '' }, t0 + live.ASK_LATE_MS + 4).find((a) => a.id === row.id).state === 'late');
  yes('B asks are held to their shape', !!live.cleanLiveAsk({ server: 'main', act: 'silence', pid: 1, minutes: 0 }).error &&
      !!live.cleanLiveAsk({ server: 'main', act: 'warn', pid: 1, why: '' }).error &&
      !!live.cleanLiveAsk({ server: 'main', act: 'ban', pid: 1 }).error &&
      !!live.cleanLiveAsk({ server: 'x', act: 'kick', pid: 1 }).error &&
      !!live.cleanLiveAsk({ server: 'main', act: 'announce', text: '' }).error &&
      !live.cleanLiveAsk({ server: 'main', act: 'announce', text: 'hello' }).error);
}

// ---- C: a copy of the site ------------------------------------------------------
const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-9079-site-'));
const SECRET = crypto.randomBytes(32).toString('hex');
const BOTKEY = crypto.randomBytes(16).toString('hex');
const GUILD = '900000000000000000';
const OWNER_ID = '511111111111111111';
const LORE_ID = '522222222222222222';
const TESTER_ID = '533333333333333333';
siteFiles.copy(sdir);
fs.mkdirSync(path.join(sdir, 'public'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'site', 'public', 'index.html'), path.join(sdir, 'public', 'index.html'));
fs.mkdirSync(path.join(sdir, 'data'), { recursive: true });
fs.writeFileSync(path.join(sdir, 'data', 'roster.json'), JSON.stringify({ who: { 2002: { name: 'Bjorn' } } }));
fs.writeFileSync(path.join(sdir, 'data', 'linked.json'), JSON.stringify({
  [LORE_ID]: { name: 'Lore', profiles: [555] }, '544444444444444444': { name: 'Bjorn\'s owner', profiles: [2002] }
}));
const LOG = path.join(sdir, 'server.log');
fs.writeFileSync(LOG, 'old line one\n[2026-12-14T05:00:00.000Z] the server started\n');
fs.writeFileSync(path.join(sdir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret', botToken: 'harness-bot', guildId: GUILD, invite: '' },
  botKey: BOTKEY, admins: [], secret: SECRET, gameCheckPort: 1, onlineFile: path.join(sdir, 'online.json')
}, null, 2));
/* The stub test-6271-take-back.js loads ahead of the site: Discord answers
   from here, and nothing else leaves the machine. */
function stub() {
  const https = require('https');
  const { EventEmitter } = require('events');
  const GUILD = process.env.TS_STUB_GUILD;
  const ROLES = [{ id: 'r1', name: 'Owner' }, { id: 'r2', name: 'Loremaster' }, { id: 'r3', name: 'Playtester' }];
  const member = (id, name, roles) => ({ nick: name, roles: roles, user: { id: id, username: name.toLowerCase(), global_name: name } });
  const MEMBERS = [member(process.env.TS_STUB_OWNER, 'Owner', ['r1']), member(process.env.TS_STUB_LORE, 'Lore', ['r2']),
                   member(process.env.TS_STUB_TESTER, 'Tester', ['r3'])];
  function answer(where) {
    if (where === '/api/v10/guilds/' + GUILD) return { id: GUILD, name: 'Thornswood (harness)' };
    if (where === '/api/v10/guilds/' + GUILD + '/roles') return ROLES;
    if (where === '/api/v10/guilds/' + GUILD + '/members?limit=1000') return MEMBERS;
    return null;
  }
  function fake(a, b, c) {
    const cb = typeof b === 'function' ? b : c;
    let host = '', where = '';
    if (typeof a === 'string' || a instanceof URL) { const u = new URL(String(a)); host = u.hostname; where = u.pathname + (u.search || ''); }
    else { host = String(a.hostname || a.host || ''); where = String(a.path || ''); }
    const req = new EventEmitter();
    let ended = false;
    req.setTimeout = () => req; req.destroy = () => { }; req.write = () => true;
    req.end = () => {
      if (ended) return;
      ended = true;
      const body = host === 'discord.com' ? answer(where) : null;
      setImmediate(() => {
        if (!body) { req.emit('error', new Error('the harness lets no request leave this machine')); return; }
        const res = new EventEmitter();
        res.statusCode = 200; res.headers = {}; res.setEncoding = () => { }; res.resume = () => { };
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
fs.writeFileSync(path.join(sdir, 'stub.js'), '(' + stub.toString() + ')();\n');

const sign = (v) => crypto.createHmac('sha256', SECRET).update(String(v)).digest('hex').slice(0, 32);
const cookieFor = (id, name) => {
  const at = Date.now();
  const raw = id + '|' + name + '|' + at + '|' + sign(id + '|' + name + '|' + at);
  return 'twa=' + encodeURIComponent(raw);
};
let PORT = 0;
function ask(method, where, headers, bodyText) {
  return new Promise((done) => {
    const data = bodyText === undefined ? null : Buffer.from(bodyText);
    const h = Object.assign({}, headers || {});
    if (data) h['content-length'] = data.length;
    const req = http.request({ host: '127.0.0.1', port: PORT, method: method, path: where, headers: h, agent: false }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { text += d; });
      res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch (e) { json = null; } done({ status: res.statusCode, body: text, json: json }); });
    });
    req.on('error', (e) => done({ status: 0, body: String(e), json: null }));
    req.setTimeout(10000, () => req.destroy(new Error('timed out')));
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  // A stand-in for the main server's voice service on this machine.
  const voiceAsked = [];
  const voice = http.createServer((req, res) => {
    voiceAsked.push(req.method + ' ' + req.url);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ speakers: [{ profileId: 2002, name: 'Bjorn Iron-Hand', mode: 'shout', silenced: false }] }));
  });
  await new Promise((ok) => voice.listen(0, '127.0.0.1', ok));
  // And a port where nothing answers, for the dev server's.
  const nobody = http.createServer();
  await new Promise((ok) => nobody.listen(0, '127.0.0.1', ok));
  const NOBODY_PORT = nobody.address().port;
  await new Promise((ok) => nobody.close(ok));

  const srv = spawn(process.execPath, ['-r', path.join(sdir, 'stub.js'), 'server.js'], {
    cwd: sdir,
    env: Object.assign({}, process.env, {
      THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1',
      THORNSWOOD_CHAT_DIR: path.join(sdir, 'chat'), THORNSWOOD_SERVER_LOG: LOG,
      THORNSWOOD_DEV_SERVER_LOG: path.join(sdir, 'no-such-dev.log'),
      THORNSWOOD_VOICE_PORT_MAIN: String(voice.address().port), THORNSWOOD_VOICE_PORT_DEV: String(NOBODY_PORT),
      TS_STUB_GUILD: GUILD, TS_STUB_OWNER: OWNER_ID, TS_STUB_LORE: LORE_ID, TS_STUB_TESTER: TESTER_ID
    })
  });
  let out = '';
  srv.stdout.on('data', (d) => { out += d; });
  srv.stderr.on('data', (d) => { out += d; });
  try {
    let up = false;
    try { PORT = (await siteFiles.listening(srv)).port; up = true; } catch (e) { /* it stopped first, and out says why */ }
    if (!up) throw new Error('the scratch site never came up:\n' + out);
    const origin = 'http://127.0.0.1:' + PORT;
    const asAdmin = { cookie: cookieFor(OWNER_ID, 'Owner'), 'content-type': 'application/json', origin: origin };
    const asLore = { cookie: cookieFor(LORE_ID, 'Lore'), 'content-type': 'application/json', origin: origin };
    const asTester = { cookie: cookieFor(TESTER_ID, 'Tester'), 'content-type': 'application/json', origin: origin };
    const key = { 'content-type': 'application/json', 'x-thornswood-key': BOTKEY };

    let r = await ask('POST', '/api/live', { 'content-type': 'application/json', 'x-thornswood-key': 'wrong' }, JSON.stringify({ people: [] }));
    yes('C a game server\'s turn without the door key is refused (' + r.status + ')', r.status === 401);
    r = await ask('POST', '/api/live', key, JSON.stringify({ people: [
      { pid: 2002, name: 'Bjorn Iron-Hand', actor: 'ff000002', account: '544444444444444444', place: 'Dragonsreach', cell: '1a26f:Skyrim.esm', health: 76, silenced: 0, frozen: false },
      { pid: 555, name: 'Lore\'s own', actor: 'ff000009', account: LORE_ID, place: 'Riften', health: 100 },
      { pid: 'x', name: 'not a person' }
    ], done: [] }));
    yes('C with it, the main server\'s turn is taken, and with nobody watching it comes back in ten seconds',
        r.status === 200 && r.json.waiting.length === 0 && r.json.next === 10000);

    r = await ask('GET', '/api/staff/live?server=main', { cookie: cookieFor(TESTER_ID, 'Tester') });
    yes('C a Playtester cannot read the live page (' + r.status + ')', r.status === 401 || r.status === 403);
    r = await ask('GET', '/api/staff/live?server=main', {});
    yes('C nor can somebody signed in to nothing (' + r.status + ')', r.status === 401);
    r = await ask('GET', '/api/staff/live?server=main', { cookie: cookieFor(LORE_ID, 'Lore') });
    const bj = r.json && r.json.people.find((p) => p.pid === 2002);
    yes('C a Loremaster, staff but not an admin, reads who is on, with the account\'s name',
        r.status === 200 && r.json.fresh === true && r.json.people.length === 2 && !!bj && bj.place === 'Dragonsreach' &&
        bj.accountName === 'Bjorn\'s owner' && bj.health === 76);
    yes('C but not the server log, which is the admins\'', r.status === 200 && r.json.log === undefined && r.json.admin === false);
    yes('C who is speaking comes from the voice service on this machine',
        r.status === 200 && r.json.speakersOk === true && r.json.speakers.length === 1 && r.json.speakers[0].pid === 2002 &&
        r.json.speakers[0].mode === 'shout' && voiceAsked.indexOf('GET /speakers') >= 0);

    r = await ask('POST', '/api/live', key, JSON.stringify({ people: [], done: [] }));
    yes('C with the page open, the game server is told to come back in two seconds', r.status === 200 && r.json.next === 2000);

    r = await ask('GET', '/api/staff/live?server=main', { cookie: cookieFor(OWNER_ID, 'Owner') });
    yes('C an admin gets the server log\'s whole lines, and where to read on from',
        r.status === 200 && r.json.admin === true && r.json.log && r.json.log.ok === true &&
        r.json.log.lines.join('|') === 'old line one|[2026-12-14T05:00:00.000Z] the server started' &&
        r.json.log.next === fs.statSync(LOG).size);
    const next = r.json.log.next;
    fs.appendFileSync(LOG, '[2026-12-14T05:00:02.000Z] Bjorn joined\n[2026-12-14T05:00:03.000Z] half a li');
    r = await ask('GET', '/api/staff/live?server=main&log=' + next, { cookie: cookieFor(OWNER_ID, 'Owner') });
    yes('C read on from there, only the new whole lines come, and the half-written one waits',
        r.status === 200 && r.json.log.lines.join('|') === '[2026-12-14T05:00:02.000Z] Bjorn joined' &&
        r.json.log.next === next + '[2026-12-14T05:00:02.000Z] Bjorn joined\n'.length);
    fs.writeFileSync(LOG, 'rolled\n');
    r = await ask('GET', '/api/staff/live?server=main&log=' + next, { cookie: cookieFor(OWNER_ID, 'Owner') });
    yes('C a log that rolled since is read from the top of the new one', r.status === 200 && r.json.log.lines.join('|') === 'rolled');
    r = await ask('GET', '/api/staff/live?server=dev', { cookie: cookieFor(OWNER_ID, 'Owner') });
    yes('C a server with no log and no voice service says so, rather than showing nothing',
        r.status === 200 && r.json.log.ok === false && /no server log/.test(r.json.log.why) &&
        r.json.speakersOk === false && /could not be asked/.test(r.json.speakersWhy) && r.json.at === 0);

    r = await ask('POST', '/api/staff/live', asTester, JSON.stringify({ server: 'main', act: 'kick', pid: 2002 }));
    yes('C a Playtester cannot ask (' + r.status + ')', r.status === 401 || r.status === 403);
    r = await ask('POST', '/api/staff/live', asLore, JSON.stringify({ server: 'main', act: 'warn', pid: 2002, why: '' }));
    yes('C a warning with no reason is refused in words (' + r.status + ')', r.status === 400 && /says what they did/.test(r.json.error));
    r = await ask('POST', '/api/staff/live', asLore, JSON.stringify({ server: 'main', act: 'silence', pid: 555, minutes: 10 }));
    yes('C an ask on a character of your own account is refused (' + r.status + ')', r.status === 400 && /your own account/.test(r.json.error));
    r = await ask('POST', '/api/staff/live', { cookie: cookieFor(LORE_ID, 'Lore'), 'content-type': 'application/json', origin: 'https://elsewhere.invalid' },
      JSON.stringify({ server: 'main', act: 'kick', pid: 2002 }));
    yes('C an ask from another site is refused (' + r.status + ')', r.status === 403);
    r = await ask('POST', '/api/staff/live', asLore, JSON.stringify({ server: 'main', act: 'warn', pid: 2002, why: 'blocking the gate' }));
    yes('C a Loremaster\'s warning is kept, waiting, with the character\'s name from the roster',
        r.status === 200 && r.json.row.state === 'waiting' && r.json.row.act === 'warn');
    const warnId = r.json.row.id;
    r = await ask('POST', '/api/staff/live', asLore, JSON.stringify({ server: 'main', act: 'look', pid: 2002 }));
    const lookId = r.json && r.json.row.id;
    r = await ask('POST', '/api/staff/live', asAdmin, JSON.stringify({ server: 'dev', act: 'announce', text: 'restart soon' }));
    const devId = r.json && r.json.row.id;

    r = await ask('POST', '/api/live', key, JSON.stringify({ people: [], done: [] }));
    const handed = (r.json && r.json.waiting) || [];
    const w1 = handed.find((a) => a.id === warnId);
    yes('C the main server gets its own asks and not dev\'s', r.status === 200 && handed.length === 2 && !handed.some((a) => a.id === devId));
    yes('C each with who asked, by name and Discord account, and the name of whom', !!w1 && w1.byName === 'Lore' &&
        w1.byId === LORE_ID && w1.name === 'Bjorn' && w1.why === 'blocking the gate' && w1.pid === 2002);
    r = await ask('POST', '/dev/api/live', key, JSON.stringify({ people: [], done: [{ id: warnId, ok: true, said: 'Warned Bjorn.' }] }));
    yes('C the dev server cannot close main\'s ask, and gets its own', r.status === 200 && r.json.waiting.length === 1 && r.json.waiting[0].id === devId);
    r = await ask('POST', '/api/live', key, JSON.stringify({ people: [], done: [
      { id: warnId, ok: true, said: 'Warned Bjorn Iron-Hand.' },
      { id: lookId, ok: true, said: '', look: { pid: 2002, name: 'Bjorn Iron-Hand', gold: 120, pack: [{ name: 'Gold', record: 'f:Skyrim.esm', count: 120, worn: false }] } }
    ] }));
    yes('C the main server closes its asks, and nothing waits after', r.status === 200 && r.json.waiting.length === 0);
    r = await ask('GET', '/api/staff/live?server=main', { cookie: cookieFor(LORE_ID, 'Lore') });
    const mineWarn = r.json && r.json.asks.find((a) => a.id === warnId);
    const mineLook = r.json && r.json.asks.find((a) => a.id === lookId);
    yes('C the page shows each ask as done with what the game server said', !!mineWarn && mineWarn.state === 'done' && mineWarn.said === 'Warned Bjorn Iron-Hand.');
    yes('C a look\'s pack goes to whoever asked for it', !!mineLook && !!mineLook.look && mineLook.look.gold === 120 && mineLook.look.pack[0].name === 'Gold');
    r = await ask('GET', '/api/staff/live?server=main', { cookie: cookieFor(OWNER_ID, 'Owner') });
    const theirLook = r.json && r.json.asks.find((a) => a.id === lookId);
    yes('C and to nobody else', !!theirLook && theirLook.look === undefined && theirLook.state === 'done');
    yes('C no em dash in anything this change wrote', ![
      'site/lib/live.js', 'game/gamemode/staff-live.ts', 'site/public/hub.js', 'voice/voice-server.js', 'bot/bot_moderation.py'
    ].some((f) => /—/.test(read(path.join(ROOT, f)))));
  } finally {
    if (srv.exitCode === null && srv.signalCode === null) { await new Promise((ok) => { srv.once('exit', ok); srv.kill(); }); }
    await new Promise((ok) => voice.close(ok));
    fs.rmSync(sdir, { recursive: true, force: true });
  }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch((e) => {
  console.log('FAIL  the harness itself stopped: ' + String(e && e.stack || e).replace(/\n/g, '\n      '));
  process.exitCode = 1;
});
