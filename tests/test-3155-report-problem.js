/*
  test-3155-report-problem.js

      node .\tests\test-3155-report-problem.js

  #3155. Patrick, 21 Oct: testers get a button that files an issue on the
  board with their log and where they are, in the game and in Discord. This
  is the game's half, end to end; bot\tests\test-3155-problems.py holds the bot's.

  1. THE BUTTON. thornswood-help.js in a stand-in document: Report a problem
     is a page of its own with Bug, A person and Stuck, a box and Send; Send
     says 'help:problem <words>' to the plugin, on one line, a report about a
     person and a call from somebody stuck go to staff instead; an empty box
     sends nothing; what is typed survives a redraw; a letter typed in the box
     never closes the panel.
  2. THE PLUGIN. thornswood-front.js sends it on as /problem, which nobody
     types: it is answered by the server and named nowhere as a command.
  3. THE SERVER. handle()'s branch and the asking staff block, lifted from
     game\gamemode.js and run against a fake world: the problem kind, its
     limits, that no staff in the world are pinged, and the answer.
  4. THE SITE. The real site\server.js in a scratch folder: the problem lands
     in inbox.json tied to the session the account's launcher has open on
     that server, which is what the issue links to.
  5. THE BOT. With the Python the bot runs on, bot.problem_issue turns that
     row into the issue, linking that session.
  6. THE HUB AND THE WORDS. /sessions?find= opens on the session; the rule
     "Buttons, not commands" carries Patrick's exception.

  Nothing leaves this machine. Scratch files go under THORNSWOOD_TEMP.
*/
const REPO_DIR = require('path').join(__dirname, '..');
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const siteFiles = require('./site-files');
const standInEngine = require('./stand-in-engine');

const GM = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const SITE = path.join(REPO_DIR, 'site', 'server.js');
const BOT = path.join(REPO_DIR, 'bot');
const CR = String.fromCharCode(13);
const read = (...p) => fs.readFileSync(path.join(REPO_DIR, ...p), 'utf8').split(CR).join('');
const src = fs.readFileSync(GM, 'utf8').split(CR).join('');
const page = require('./fixtures/esc-menu.js').themed('thornswood-help.js');
const makePage = require('./fixtures/panel-page.js');
const front = read('game', 'plugins', 'thornswood-front.js');
const hub = read('site', 'public', 'hub.js');
const rules = read('docs', 'GAME-SYSTEMS.md');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const EMDASH = String.fromCharCode(0x2014);
function fair(s) { return typeof s === 'string' && s.indexOf(EMDASH) < 0 && !new RegExp('\\bpla' + 'yers?\\b', 'i').test(s); }

// ------------------------------------------------------------ 1. the button
{
  const h = makePage();
  h.run('thornswood-help.js', page);
  const help = h.win.thornswoodHelp;
  help.open('report');
  const root = h.doc.getElementById('ts-help');
  const at = (id) => root.querySelector('#ts-help-' + id);
  const box = () => at('ptext');
  const send = () => at('psend');
  const said = () => at('psaid');
  const words = (node, text) => { node.value = text; node.oninput(); };
  const told = () => h.told.filter((t) => /help:(problem|report|staff) /.test(t)).map((t) => t.replace('thornswood-front ', ''));
  const kind = (id) => root.querySelector('[data-kind="' + id + '"]').onclick();
  yes('1 Report a problem is a page of the help, with its kinds, a box and Send',
      !!box() && send().textContent === 'Send' &&
      root.querySelectorAll('button[data-kind]').map((b) => b.textContent).join() === 'Bug,A Person,Stuck');
  yes('1 a bug says what goes with it before it is sent: the board is public', /Sent with where you are and this game's logs/.test(at('body').textContent));
  yes('1 and the box is only there', (help.open('talking'), !box()) && (help.open('report'), !!box()));
  send().onclick();
  yes('1 an empty box sends nothing and says why', told().length === 0 && said().textContent === 'Say what went wrong first.');
  words(box(), 'The door\n  to the   inn will not open');
  help.setKeys({ chat: 'F9' });
  yes('1 what is typed survives a redraw', /The door/.test(box().textContent));
  send().onclick();
  yes('1 Send says it to the plugin on one line', told().join('|') === 'help:problem The door to the inn will not open');
  yes('1 empties the box and says the chat has the answer',
      box().textContent === '' && said().textContent === 'Sent. The chat says when it arrives.');
  words(box(), 'x'.repeat(1500));
  send().onclick();
  yes('1 at most 1000 characters go', told()[1].length === 'help:problem '.length + 1000);

  h.told.length = 0;
  kind('person');
  yes('1 a report about a person asks who, and takes no logs', !!at('pwho') && !/logs/.test(at('body').textContent));
  words(box(), 'took my horse');
  send().onclick();
  yes('1 and is not sent until it says', told().length === 0 && said().textContent === 'Say who first.');
  words(at('pwho'), '1042');
  send().onclick();
  words(at('pwho'), 'Brenna Stone');
  words(box(), 'shouts at the gate');
  send().onclick();
  yes('1 it goes to staff alone, a bare number as a character\'s number',
      told().join('|') === 'help:report #1042 took my horse|help:report Brenna Stone shouts at the gate');
  h.told.length = 0;
  kind('stuck');
  words(box(), 'inside a wall in Riften');
  send().onclick();
  yes('1 and so does a call from somebody stuck', told().join('|') === 'help:staff inside a wall in Riften');
  kind('bug');

  box().focus();
  h.key('9', box());
  yes('1 a key typed in the box is a letter, not a close', help.isOpen());
  h.key('Escape', box());
  yes('1 Escape still closes it', !help.isOpen());
  h.doc.body.focus();
  yes('1 the page sends the server nothing itself', h.sent.length === 0);
  yes('1 its words are fair', fair(at('body').innerHTML));

  let prayer = { id: 'abcd'.repeat(8), deity: 'Kyne', until: Date.now() + 10000, result: '' };
  help.prayer(prayer);
  const prayerBox = () => root.querySelector('#ts-help-prayer');
  const pray = () => root.querySelector('#ts-help-pray');
  const blessing = () => root.querySelector('#ts-help-blessing');
  const write = () => root.querySelector('#ts-help-write-prayer');
  yes('the shrine offers a blessing and a private prayer without sending either',
    !!blessing() && !!write() && !prayerBox() && !h.told.some((line) => /help:(?:prayer|blessing) /.test(line)));
  blessing().onclick();
  yes('choosing the blessing disables both choices until the server answers',
    blessing().disabled && write().disabled && h.told.includes('thornswood-front help:blessing ' + prayer.id));
  help.prayer({ ...prayer, choice: 'blessing', result: 'You take the blessing of Kyne.' });
  yes('taking the blessing removes action buttons for the visit', !blessing() && !write() && !pray());
  prayer = { ...prayer, id: 'dcba'.repeat(8) };
  help.prayer(prayer);
  write().onclick();
  prayerBox().value = 'Guide my steps.';
  prayerBox().oninput();
  pray().onclick();
  yes('Send forwards the exact prayer and draft id once',
    pray().disabled && h.told.includes('thornswood-front help:prayer ' + prayer.id + ' Guide my steps.'));
  help.prayer({ ...prayer, result: 'Try again.' });
  yes('a failed response leaves the same draft available for retry',
    prayerBox().value === 'Guide my steps.' && !pray().disabled);
  help.prayer({ ...prayer, result: 'sent' });
  yes('a saved response disables resubmission', !pray() && !blessing());
  h.key('Escape', h.doc.body);
  yes('the prayer closes with Escape and the normal help page opens again',
    !help.isOpen() && (help.open('report'), !!box() && !prayerBox()));
}

// ------------------------------------------------------------ 2. the plugin
yes('2 the plugin sends help:problem on to the server as /problem, on one line',
    /if \(what\.indexOf\('help:problem '\) === 0\) \{\s*const text = what\.slice\(13\)\.replace\(\/\\s\+\/g, ' '\)\.trim\(\)\.slice\(0, 1000\);\s*if \(text\) \{[^}]*tellServer\('\/problem ' \+ text\); \}/.test(front));
{
  const a = front.indexOf("    if (what.indexOf('help:problem ') === 0) {");
  const b = front.indexOf("\n    }\n", front.indexOf("'help:staff '", a));
  const sent = [];
  const relay = new Function('log', 'tellServer', 'what', front.slice(a, b) + '\n    }\n');
  ['help:report #1042   took\nmy horse', 'help:staff  inside a wall', 'help:problem  the door', 'help:staff   ', 'help:report '].forEach(function (what) {
    relay(function () { }, function (line) { sent.push(line); }, what);
  });
  yes('2 a report about a person goes as /report and a call for staff as /helpme, and nothing goes with no words',
      a > 0 && b > a && sent.join('|') === '/report #1042 took my horse|/helpme inside a wall|/problem the door');
}

// ------------------------------------------------------------ 3. the server
const bA = src.indexOf("    if (word === '/problem') {");
const bB = bA < 0 ? -1 : src.indexOf("\n    /*", bA);
const branch = (bA >= 0 && bB > bA) ? src.slice(bA, bB) : null;
yes('3 handle() has a branch for /problem', branch !== null);
const kA = src.indexOf('// ==== thornswood asking staff ====');
const kB = kA < 0 ? -1 : src.indexOf('// ==== end thornswood asking staff ====', kA);
const block = (kA >= 0 && kB > kA) ? src.slice(kA, kB) : null;
const words = (name) => {
  const m = src.match(new RegExp('const ' + name + ' = (\\[[\\s\\S]*?\\]);'));
  try { return m ? new Function('return ' + m[1])() : []; } catch (e) { return []; }
};
yes('3 the server answers /problem, and nobody is told to type it',
    words('WORDS').indexOf('/problem') >= 0 && words('PLAYER_WORDS').indexOf('/problem') < 0 &&
    page.replace(/\/\*[\s\S]*?\*\//g, '').indexOf('/problem') < 0);

const WORLD = {
  0xff000011: { profileId: 11, name: 'Aela', cell: 'Whiterun, The Bannered Mare', pos: [1.26, 2, 3] },
  0xff000013: { profileId: 13, name: 'Farkas', cell: 'Whiterun', pos: [0, 0, 0] }
};
const STAFF = { 13: true };
const fakeMp = standInEngine({
  get(id, prop) {
    if (id === 0 && prop === 'onlinePlayers') return Object.keys(WORLD).map(Number);
    const a = WORLD[id];
    if (!a) throw new Error('no such actor');
    if (prop === 'profileId') return a.profileId;
    if (prop === 'appearance') return { name: a.name };
    if (prop === 'pos') return a.pos;
    if (prop === 'worldOrCellDesc') return a.cell;
    return undefined;
  }
});
const g = {};
const characterNumber = /^function characterNumberFromToken\(word\) \{[\s\S]*?^\}/m.exec(src)?.[0] || '';
const ask = block ? new Function('mp', 'require', 'globalThis', 'console', 'URL', 'Buffer', 'setInterval',
  characterNumber + '\n' + block + '\nreturn globalThis.__thornswoodAskStaff;')(fakeMp, require, g, { log() { } }, URL, Buffer, () => {}) : null;
const EVERY = [];
function collector() {
  const s = [];
  const fn = function (pid, text) { s.push({ pid: pid, text: String(text) }); EVERY.push(String(text)); };
  fn.said = s;
  fn.to = (pid) => s.filter((x) => x.pid === pid).map((x) => x.text);
  return fn;
}
function settle(fn, n, ms) {
  return new Promise((ok) => {
    const until = Date.now() + (ms || 10000);
    (function look() {
      if (fn.said.length >= n || Date.now() > until) return ok();
      setTimeout(look, 20);
    })();
  });
}
function handleLine(text, profileId, actorId) {
  const toProfile = collector();
  const parts = String(text).trim().split(/\s+/);
  const word = parts[0].toLowerCase();
  const fn = new Function('word', 'parts', 'profileId', 'actorId', 'toProfile', 'needCharacter', 'g', 'isDev',
    'return (function () {\n' + branch + '\n    return "fell through";\n  })();');
  const out = fn(word, parts, profileId, actorId, toProfile,
    function () { if (actorId) return true; toProfile(profileId, 'no character'); return false; },
    g, function (pid) { return !!STAFF[pid]; });
  return { toProfile, out };
}

// ------------------------------------------------------ the scratch site --
const TEMP = process.env.THORNSWOOD_TEMP || os.tmpdir();
fs.mkdirSync(TEMP, { recursive: true });
const dir = fs.mkdtempSync(path.join(TEMP, 'ts-3155-'));
const KEY = crypto.randomBytes(24).toString('hex');
siteFiles.copy(dir, SITE);
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret', botToken: '', guildId: '', invite: '' },
  botKey: KEY, admins: ['222'], secret: crypto.randomBytes(32).toString('hex'),
  gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
}, null, 2));
// Aela's account holds profile 11. Its launcher has a dev session open now,
// an older main one open (a machine that never said its end), and a dev one
// that ended; Farkas's account has one open too.
const ACCT = '555000111';
const NOW = Date.now();
fs.writeFileSync(path.join(dir, 'data', 'linked.json'), JSON.stringify({
  [ACCT]: { name: 'aela', profiles: [11] }, '555000999': { name: 'farkas', profiles: [13] },
  '555000014': { profiles: [14] }, '555000015': { profiles: [15] }, '555000016': { profiles: [16] }
}));
const S = (session, who, channel, start, end) => ({ session, who, name: '', profile: 0, channel, version: '1.2.3',
  start, end, minutes: 0, why: '', note: '' });
fs.writeFileSync(path.join(dir, 'data', 'sessions.json'), JSON.stringify([
  S('dev-ended-1', ACCT, 'dev', NOW - 7200000, NOW - 3600000),
  S('main-open-old', ACCT, 'main', NOW - 600000, 0),
  S('dev-open-now', ACCT, 'dev', NOW - 300000, 0),
  S('farkas-open', '555000999', 'dev', NOW - 100000, 0),
  // #9556. The end post was lost, but the logs reached the site.
  { ...S('crash-file', '555000014', 'dev', NOW - 60000, 0), troubleAt: 'bad', troubleFile: 'crash.log' },
  { ...S('crash-exit', '555000015', 'dev', NOW - 60000, 0), troubleAt: 'bad', troubleFile: 'launcher.log',
    troubleLine: 'Skyrim ended with Windows exception 0xC0000005.' },
  { ...S('script-error', '555000016', 'dev', NOW - 60000, 0), troubleAt: 'bad', troubleFile: 'launcher.log',
    troubleLine: 'TypeError: script error' }
]));
const gameDir = path.join(dir, 'game');
fs.mkdirSync(path.join(gameDir, 'private'), { recursive: true });
fs.writeFileSync(path.join(gameDir, 'server-settings.json'), JSON.stringify({ privDir: 'private' }));

function request(port, method, where, headers, body) {
  return new Promise((ok) => {
    const data = body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
  // A browser names the page that sent a signed in write, and the site
  // refuses one that names no page (#1367). These come from its own pages.
    const signed = method !== 'GET' && Object.keys(headers || {}).some((k) => k.toLowerCase() === 'cookie');
    const r = http.request({ host: '127.0.0.1', port, method, path: where,
      headers: Object.assign({ 'content-type': 'application/json',
                               'content-length': Buffer.byteLength(data) },
                             signed ? { origin: 'http://127.0.0.1:' + port } : {}, headers || {}) },
    (res) => {
      let buf = '';
      res.on('data', (d) => { buf += d; });
      res.on('end', () => { let j = null; try { j = JSON.parse(buf); } catch (e) { } ok({ status: res.statusCode, j }); });
    });
    r.on('error', () => ok({ status: 0, j: null }));
    r.end(data);
  });
}
const inbox = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'data', 'for-bot', 'inbox.json'), 'utf8')); } catch (e) { return []; } };

(async function main() {
  let port = 0;
  const site = spawn(process.execPath, [path.join(dir, 'server.js')], {
    cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1' })
  });
  const home = process.cwd();
  try {
    yes('the scratch site starts', await siteFiles.listening(site).then((r) => (port = r.port, r)).then(() => true));
    fs.writeFileSync(path.join(gameDir, 'private', 'door.json'),
      JSON.stringify({ site: 'http://127.0.0.1:' + port + '/dev', key: KEY }));
    process.chdir(gameDir);

    if (branch && ask) {
      let r = handleLine('/problem The door to the inn will not open', 11, 0xff000011);
      yes('3 /problem is handled by its branch', r.out === undefined);
      await settle(r.toProfile, 1);
      yes('3 nobody from staff in the world is pinged: a problem is for the board', r.toProfile.to(13).length === 0);
      const reply = r.toProfile.to(11);
      yes('3 the person is answered once the site has it, and told the logs go when the game closes',
          reply.length === 1 && /Your problem report reached the site and goes on the board/.test(reply[0]) &&
          /logs of this game once you close it/.test(reply[0]));
      r = handleLine('/problem The door to the inn will not open', 11, 0xff000011);
      yes('3 the same problem again inside the hour is not sent twice',
          r.toProfile.said.length === 1 && /You sent that problem/.test(r.toProfile.said[0].text));
      r = handleLine('/problem', 11, 0xff000011);
      yes('3 nothing said is asked for', r.toProfile.said.length === 1 && /Say what went wrong/.test(r.toProfile.said[0].text));
      r = handleLine('/problem ' + 'long '.repeat(400), 11, 0xff000011);
      await settle(r.toProfile, 1);
      const now = Date.now();
      ask.taken('help', 11, '', now); ask.taken('help', 11, '', now); ask.taken('help', 11, '', now);
      r = handleLine('/problem one more thing', 11, 0xff000011);
      yes('3 the sixth in an hour is refused, pointing at #test-findings',
          r.toProfile.said.length === 1 && /reports and calls to staff from you in the last hour/.test(r.toProfile.said[0].text) &&
          /#test-findings/.test(r.toProfile.said[0].text));
      g.__thornswoodAskSeen.by = {}; g.__thornswoodAskSeen.all = [];
      fs.writeFileSync(path.join(gameDir, 'private', 'door.json'), JSON.stringify({ site: 'http://127.0.0.1:1/dev', key: KEY }));
      r = handleLine('/problem site is down now', 11, 0xff000011);
      await settle(r.toProfile, 1);
      yes('3 with the site unreachable it says nothing was filed and where to post it',
          r.toProfile.to(11).length === 1 && /could not reach the site, so nothing was filed/.test(r.toProfile.to(11)[0]));
      fs.writeFileSync(path.join(gameDir, 'private', 'door.json'), JSON.stringify({ site: 'http://127.0.0.1:' + port + '/dev', key: KEY }));
      r = handleLine('/problem no character', 11, 0);
      yes('3 with no character in the world nothing goes out', r.toProfile.said.length === 1 && r.toProfile.said[0].text === 'no character');
      yes('3 every line it said is fair (' + EVERY.length + ')', EVERY.length >= 6 && EVERY.every(fair));
    }

    // ------------------------------------------------------- 4. the site --
    const rows = inbox();
    const p = rows.find((x) => x.kind === 'problem' && /door to the inn/.test(x.title));
    yes('4 the problem lands in the inbox as a problem, with what was said', !!p && p.title === 'The door to the inn will not open');
    yes('4 with who, where the server had them, and which server',
        p && p.by === 'Aela' && p.profileId === 11 && p.cell === 'Whiterun, The Bannered Mare' &&
        p.pos[0] === 1.3 && p.server === 'dev' && p.from === 'in game on the dev server');
    yes('4 tied to the account and the session its launcher has open on that server, not an older or ended one',
        p && p.discordId === ACCT && p.session === 'dev-open-now');
    yes('4 and no staff sentence, since none were told', p && !/staff in the world/.test(p.detail));
    const long = rows.find((x) => x.kind === 'problem' && /^long long/.test(x.title));
    yes('4 a long one is kept to 1000 characters (less the space the cut leaves at its end)',
        !!long && long.title.length <= 1000 && long.title.length >= 995 && long.title === long.title.trim());
    let r2 = await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': KEY }, { kind: 'problem', profileId: 13, said: '' });
    yes('4 a problem with nothing said is refused', r2.status === 400);
    r2 = await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': KEY }, { kind: 'problem', profileId: 13, said: 'main one' });
    yes('4 from the live server, a session open on dev is not taken for it',
        r2.status === 200 && inbox()[0].server === 'main' && inbox()[0].session === '');
    r2 = await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': KEY }, { kind: 'problem', profileId: 77, said: 'nobody' });
    yes('4 a profile no account holds has no session and no account', r2.status === 200 &&
        inbox()[0].discordId === '' && inbox()[0].session === '');
    r2 = await request(port, 'POST', '/api/report/game', {}, { kind: 'problem', profileId: 11, said: 'x' });
    yes('4 and the route still takes nothing without the key', r2.status === 401);

    const inboxPath = path.join(dir, 'data', 'for-bot', 'inbox.json');
    const keyed = { 'X-Thornswood-Key': KEY };
    const post = (route, profileId, kind, said) => request(port, 'POST', route, keyed,
      { kind, profileId, said, about: 'Somebody' });
    const mainRoute = '/api/report/game';
    const devRoute = '/dev/api/report/game';
    for (const [pid, expected] of [[14, ''], [15, ''], [16, 'script-error']]) {
      const reply = await post(devRoute, pid, 'problem', 'Check the session for ' + pid);
      const problem = inbox()[0];
      yes('a report skips a crashed game but keeps an unrelated script error (' + pid + ')',
          reply.status === 200 && problem.discordId === '5550000' + pid && problem.session === expected);
    }
    const accepted = new Array(5).fill(200);
    const statuses = async (limit, fn) => {
      const out = [];
      for (let i = 0; i < limit; i++) out.push((await fn(i)).status);
      return out.join();
    };
    yes('Main still shares one five-per-hour allowance for help and problems',
        await statuses(6, i => post(mainRoute, 41, i % 2 ? 'help' : 'problem', 'Main note ' + i)) ===
        [...accepted, 429].join());
    yes('Dev keeps a shared five-per-hour allowance for help and conduct reports',
        await statuses(6, i => post(devRoute, 43, i % 2 ? 'report' : 'help', 'Staff note ' + i)) ===
        [...accepted, 429].join());
    yes('the same Dev profile can file fifteen separate problems after five staff requests',
        await statuses(16, i => post(devRoute, 43, 'problem', 'Dev note ' + i)) ===
        [...new Array(15).fill(200), 429].join());
    yes('a repeat after a lost reply is acknowledged once without using another place',
        (await post(devRoute, 43, 'problem', '  dEv note 0 ')).status === 200 &&
        inbox().filter(row => row.profileId === 43 && row.kind === 'problem').length === 15);

    const now = Date.now();
    const saved = inbox();
    fs.writeFileSync(inboxPath, JSON.stringify([...saved, ...Array.from({ length: 15 }, (_, i) => ({
      id: 'persisted-dev-' + i, server: 'dev', kind: 'problem', profileId: 47,
      title: 'Already saved ' + i, at: now - 1000 * i
    }))]));
    yes('persisted Dev entries count without needing this process to have accepted them',
        (await post(devRoute, 47, 'problem', 'Another note')).status === 429);
    yes('a persisted entry can be retried without making a new row',
        (await post(devRoute, 47, 'problem', 'Already saved 3')).status === 200 &&
        inbox().filter(row => row.profileId === 47).length === 15);
    fs.writeFileSync(inboxPath, JSON.stringify([...saved, ...Array.from({ length: 20 }, (_, i) => ({
      id: 'day-dev-' + i, server: 'dev', kind: 'problem', profileId: 49,
      title: 'Earlier note ' + i, at: now - 2 * 60 * 60 * 1000 - 1000 * i
    }))]));
    const daily = await post(devRoute, 49, 'problem', 'One more today');
    yes('Dev problems retain the twenty-per-day backstop after the hour passes',
        daily.status === 429 && /last day/.test(daily.j?.error));
    fs.writeFileSync(inboxPath, JSON.stringify(saved));

    if (branch && ask) {
      const file = path.join(gameDir, 'server-settings.json');
      fs.writeFileSync(file, JSON.stringify({ privDir: 'private', thornswoodServer: 'dev' }));
      g.__thornswoodAskSeen.by = {}; g.__thornswoodAskSeen.all = [];
      for (let i = 0; i < 5; i++) ask.taken('report', 11, 'previous report ' + i, now);
      let reply = handleLine('/problem Separate from staff', 11, 0xff000011);
      await settle(reply.toProfile, 1);
      yes('the Dev game allows an F7 problem even after five staff requests',
          /reached the site/.test(reply.toProfile.to(11)[0]));
      const recent = () => (g.__thornswoodAskSeen.by[11] || []).filter(r => r.kind === 'problem');
      fs.writeFileSync(inboxPath, 'held incomplete');
      reply = handleLine('/problem Retry after the disk is available', 11, 0xff000011);
      await settle(reply.toProfile, 1);
      yes('a failed Dev write releases the game reservation', recent().length === 1 &&
          /could not reach the site/.test(reply.toProfile.to(11)[0]));
      fs.writeFileSync(inboxPath, JSON.stringify(saved));
      reply = handleLine('/problem Retry after the disk is available', 11, 0xff000011);
      await settle(reply.toProfile, 1);
      yes('retrying the same failed request works once the site can save',
          recent().length === 2 && /reached the site/.test(reply.toProfile.to(11)[0]));
      for (let i = 2; i < 15; i++) ask.taken('problem', 11, 'seed' + i, now);
      reply = handleLine('/problem This is the sixteenth', 11, 0xff000011);
      yes('the Dev game also refuses the sixteenth problem',
          /15 problem reports/.test(reply.toProfile.to(11)[0]) && recent().length === 15);
      yes('the separate Dev staff cap still has its own five prior requests',
          /5 calls to staff/.test(ask.refusal('help', 11, '', now)));
      g.__thornswoodAskSeen.by = {}; g.__thornswoodAskSeen.all = [];
      for (let i = 0; i < 30; i++) ask.taken('problem', 100 + i, 'seed', now);
      reply = handleLine('/problem Try the server limit', 11, 0xff000011);
      yes('the whole-server limit still applies on Dev',
          /taking a lot of calls/.test(reply.toProfile.to(11)[0]) && recent().length === 0);
    }

    // --------------------------------------------------------- 5. the bot --
    const botPython = require('./bot-python');
    const py = botPython.find();
    if (!py.cmd) {
      console.log('SKIP  no Python here loads the bot, so the issue is not made here ' +
                  '(bot\\tests\\test-3155-problems.py covers it): ' + py.why);
    } else {
      const probe = path.join(dir, 'probe.py');
      fs.writeFileSync(probe, [
        'import json, os, sys',
        'sys.path.insert(0, os.environ["BOT_DIR"])',
        'os.environ.setdefault("DISCORD_TOKEN", "not-a-real-token")',
        'import harness_bot',
        'bot = harness_bot.whole()',
        'rows = json.load(open(os.environ["INBOX"], encoding="utf-8"))',
        'out = [bot.problem_issue(r) for r in rows if r.get("kind") == "problem"]',
        'print(json.dumps(out))'
      ].join('\n'));
      const out = spawnSync(py.cmd, py.args.concat([probe]), { encoding: 'utf8',
        env: Object.assign({}, process.env, { BOT_DIR: BOT, INBOX: path.join(dir, 'data', 'for-bot', 'inbox.json'),
                                              THORNSWOOD_BOT_DATA: botPython.dataFolder(),
                                              PYTHONDONTWRITEBYTECODE: '1' }) });
      if (out.error || out.status !== 0) {
        console.error('The isolated bot probe failed:', out.error || String(out.stderr).trim());
      }
      let issues = [];
      try { issues = JSON.parse(String(out.stdout).trim().split('\n').pop()); } catch (e) { issues = []; }
      const it = issues.find((x) => x[0] === 'The door to the inn will not open');
      yes('5 the bot makes the issue from the row: its title is what was said', !!it);
      yes('5 its logs line links that game\'s session on the hub',
          !!it && it[1].indexOf('/sessions?find=dev-open-now') > 0 && /on the dev server/.test(it[1]));
      yes('5 and says nothing of who or where, only the inbox row by its id (#7820, #5505)', !!it &&
          !/Whiterun|Bannered Mare|1\.3, 2, 3|Aela|profile 11/.test(it[1]) && it[1].indexOf('555000111') < 0 &&
          /report ` i[0-9a-z]+ ` on the Inbox on the hub/.test(it[1]));
    }

    // -------------------------------------------- 6. the hub and the words --
    yes('6 /sessions?find= starts the page search with it, and a session id is searched',
        /var f = new URLSearchParams\(location\.search\)\.get\('find'\);\s*if \(f\) SFIND\.q = String\(f\)\.slice\(0, 80\);/.test(hub) &&
        /var hay = \[\s*s\.session, /.test(hub));
    yes('6 and its Logs button opens that session by its id', /data-logs="' \+ esc\(s\.session\) \+ '"/.test(hub) &&
        /openLogs\(b\.dataset\.logs, b\.dataset\.w\)/.test(hub));
    yes('6 the inbox calls it a problem', /n\.kind === 'ticket' \|\| n\.kind === 'problem'\) \? n\.kind : 'bug'/.test(hub));
    yes('6 and shows the problem\'s id, which its issue names (#5505)',
        /\(n\.kind === 'problem' \? ' · report ' \+ esc\(n\.id\) : ''\)/.test(hub));
    yes('6 "Buttons, not commands" carries the exception, with its date', /Report a problem/.test(rules) && /21 Oct/.test(rules) && /#3155/.test(rules));
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack ? e.stack : e), false);
  } finally {
    process.chdir(home);
    try { site.kill(); } catch (e) { }
    setTimeout(() => {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
      console.log('');
      console.log(pass + ' passed, ' + fail + ' failed');
      process.exitCode = fail ? 1 : 0;
    }, 300);
  }
})();
