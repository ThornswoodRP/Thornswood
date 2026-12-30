/*
  test-help-report.js

      node .\tests\test-help-report.js

  #414: there was no way to ask anybody for help from inside the game, and no
  way to report a person from anywhere. Now /helpme and /report in the game,
  a report-a-person box on the site's report page, and both land in the inbox
  the Discord bot reads into the staff channel.

  FOUR HALVES.

  1. handle(). The two new branches are lifted out of game\gamemode.js the way
     test-help.js lifts /help, and run with a fake character, a fake staff
     test and a toProfile that writes down every line. Both branches have to
     reach the asking staff block and answer through toProfile.

  2. The asking staff block, lifted whole from the end of the gamemode and run
     against a fake mp: the name parsing, the limits, who in the world is told
     (staff, never the person reported), and the reply once the site answers.

  3. The site. The real site\server.js is copied into a scratch folder and run
     on a spare port with a key made here, and the block's own post goes to it
     through a door.json written here, on the dev route the dev server uses.
     The rows have to land in inbox.json, which is what the admins read on the
     hub and what the bot reads into the staff channel. A wrong key, no key,
     an unsigned report about a person and the sixth report in an hour are all
     refused.

  4. The bot. With the Python the bot runs on (tests\bot-python.js: py -3.12
     first, then python, each only if it loads the bot's version check and
     discord.py), the rows the site wrote are handed to bot.report_text, the
     line the staff channel reads. With none, the bot half is a SKIP line
     saying why.

  Nothing leaves this machine and nothing touches the repository's data
  folder. Scratch files go under THORNSWOOD_TEMP when it is set.
*/
const REPO_DIR = require('path').join(__dirname, '..'); // the tests are in tests\, the repository is one folder up
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const siteFiles = require('./site-files');
const botPython = require('./bot-python');
const standInEngine = require('./stand-in-engine');

const GM = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const SITE = path.join(REPO_DIR, 'site', 'server.js');
const BOT = path.join(REPO_DIR, 'bot');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(GM, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
const EMDASH = String.fromCharCode(0x2014);
function fair(s) { return typeof s === 'string' && s.indexOf(EMDASH) < 0 && !/\bplayers?\b/i.test(s); }

// ------------------------------------------------------------ the sources --
const bA = src.indexOf("    if (word === '/helpme' || word === '/help-me' || word === '/report') {");
const bB = bA < 0 ? -1 : src.indexOf("\n    if (word === '/help' || word === '/commands') {", bA);
const branch = (bA >= 0 && bB > bA) ? src.slice(bA, bB) : null;
yes('handle() has a branch for /helpme and /report', branch !== null);

const kA = src.indexOf('// ==== thornswood asking staff ====');
const kB = kA < 0 ? -1 : src.indexOf('// ==== end thornswood asking staff ====', kA);
const block = (kA >= 0 && kB > kA) ? src.slice(kA, kB) : null;
yes('the asking staff block is in the gamemode', block !== null);

const words = (name) => {
  const m = src.match(new RegExp('const ' + name + ' = (\\[[\\s\\S]*?\\]);'));
  try { return m ? new Function('return ' + m[1])() : []; } catch (e) { return []; }
};
const W = words('WORDS'), PW = words('PLAYER_WORDS');
yes('the server answers /helpme, /help-me and /report',
    ['/helpme', '/help-me', '/report'].every((w) => W.indexOf(w) >= 0));
yes('and everybody is told about /helpme and /report',
    PW.indexOf('/helpme') >= 0 && PW.indexOf('/report') >= 0);

// ------------------------------------------------------------ a fake world --
/*
  Profiles 11 (Aela, asking), 12 (Brynjolf, staff, the one reported), 13
  (Farkas, staff), 14 (Lydia Stormblade, nobody in particular).
*/
const WORLD = {
  0xff000011: { profileId: 11, name: 'Aela', cell: 'Whiterun', pos: [1.26, 2, 3] },
  0xff000012: { profileId: 12, name: 'Brynjolf', cell: 'Riften', pos: [0, 0, 0] },
  0xff000013: { profileId: 13, name: 'Farkas', cell: 'Whiterun', pos: [0, 0, 0] },
  0xff000014: { profileId: 14, name: 'Lydia Stormblade', cell: 'Whiterun', pos: [0, 0, 0] }
};
const STAFF = { 12: true, 13: true };
const prayerViews = new Map();
let shrineInReach = true;
const properties = {};
const fakeMp = standInEngine({
  makeProperty(name, options) { properties[name] = options; },
  set(id, property, value) { if (property === 'thornswoodShrinePrayer') prayerViews.set(id, value); },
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

// The block, loaded into a context of its own so its globalThis is ours.
const g = {};
function loadBlock() {
  if (!block) return null;
  const characterNumber = /^function characterNumberFromToken\(word\) \{[\s\S]*?^\}/m.exec(src)?.[0] || '';
  const run = new Function('mp', 'require', 'globalThis', 'console', 'URL', 'Buffer', 'withinResourceReach', 'bless', 'setInterval',
    characterNumber + '\n' + block + '\nreturn globalThis.__thornswoodAskStaff;');
  return run(fakeMp, require, g, { log() { } }, URL, Buffer, () => shrineInReach,
    () => { shrineBlessings++; return 'You take the blessing of Kyne.'; },
    (visitSweep) => { leaveShrineVisit = visitSweep; });
}
let shrineBlessings = 0;
let leaveShrineVisit;
const ask = loadBlock();
yes('the block hands handle() its ask', !!(ask && typeof ask.ask === 'function'));

const EVERY = [];
// A reply collector. Each call to toProfile is written down with who got it.
function collector() {
  const said = [];
  const fn = function (pid, text) { said.push({ pid: pid, text: String(text) }); EVERY.push(String(text)); };
  fn.said = said;
  fn.to = (pid) => said.filter((s) => s.pid === pid).map((s) => s.text);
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

// ------------------------------------------------------ the scratch site --
const TEMP = process.env.THORNSWOOD_TEMP || os.tmpdir();
fs.mkdirSync(TEMP, { recursive: true });
const dir = fs.mkdtempSync(path.join(TEMP, 'ts-help-report-'));
const KEY = crypto.randomBytes(24).toString('hex');
const SECRET = crypto.randomBytes(32).toString('hex');
const ADMIN_ID = '222';
siteFiles.copy(dir, SITE);
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret', botToken: '', guildId: '', invite: '' },
  botKey: KEY, admins: [ADMIN_ID], secret: SECRET,
  gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
}, null, 2));
// The game server's side: server-settings.json names a private folder and the
// door.json in it names the scratch site, with /dev on the end like the dev
// server's does.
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

    // ---------------------------------------------- 1. handle()'s branches --
    function handleLine(text, profileId, actorId, withBlock) {
      const toProfile = collector();
      const parts = String(text).trim().split(/\s+/);
      const word = parts[0].toLowerCase();
      const fn = new Function('word', 'parts', 'profileId', 'actorId', 'toProfile',
        'needCharacter', 'g', 'isDev', 'cmd',
        'return (function () {\n' + branch + '\n    return "fell through";\n  })();');
      const out = fn(word, parts, profileId, actorId, toProfile,
        function () { if (actorId) return true; toProfile(profileId, 'no character'); return false; },
        withBlock === false ? {} : g, function (pid) { return !!STAFF[pid]; }, {proven:true,reportChat:[]});
      return { toProfile, out };
    }

    if (branch && ask) {
      // /helpme: the branch reaches the block, staff hear it at once, and the
      // person asking is answered through toProfile once the site has it.
      let r = handleLine('/helpme stuck in a rock by the gate', 11, 0xff000011);
      yes('/helpme is handled by the branch', r.out === undefined);
      await settle(r.toProfile, 3);
      yes('/helpme tells both members of staff in the world at once',
          r.toProfile.to(12).length === 1 && r.toProfile.to(13).length === 1 &&
          /^\[Help\] Aela: stuck in a rock by the gate \(Whiterun\)$/.test(r.toProfile.to(13)[0]));
      yes('nobody else in the world hears it', r.toProfile.to(14).length === 0);
      const helpReply = r.toProfile.to(11);
      yes('/helpme answers the person through toProfile, once, after the site took it',
          helpReply.length === 1 && /Your call for help reached staff/.test(helpReply[0]) &&
          /2 members of staff in the world have it now/.test(helpReply[0]) &&
          /staff channel in the Discord/.test(helpReply[0]));
      yes('and in plain words', fair(helpReply[0] || ''));

      // /help-me is the same command.
      r = handleLine('/help-me again', 14, 0xff000014);
      await settle(r.toProfile, 3);
      yes('/help-me is the same command',
          r.toProfile.to(14).some((t) => /Your call for help reached staff/.test(t)));

      // /helpme twice inside five minutes is the same call.
      r = handleLine('/helpme hello?', 11, 0xff000011);
      yes('/helpme again inside five minutes is refused at once, through toProfile',
          r.toProfile.said.length === 1 && r.toProfile.said[0].pid === 11 &&
          /already have your call for help/.test(r.toProfile.said[0].text));

      // /report: resolves a name with a space in it, never tells the person
      // reported, and answers through toProfile.
      r = handleLine('/report lydia stormblade shoved me off the bridge', 11, 0xff000011);
      yes('/report is handled by the branch', r.out === undefined);
      await settle(r.toProfile, 3);
      yes('/report tells staff who and what, with a two word name read whole',
          r.toProfile.to(13).length === 1 &&
          /^\[Report\] Aela: Lydia Stormblade: shoved me off the bridge/.test(r.toProfile.to(13)[0]));
      yes('and the person reported hears nothing', r.toProfile.to(14).length === 0);
      const repReply = r.toProfile.to(11);
      yes('/report answers the person through toProfile once the site took it',
          repReply.length === 1 && /Your report reached staff/.test(repReply[0]) &&
          /Nobody else was told/.test(repReply[0]));

      // A member of staff who is reported is not the one told about it.
      r = handleLine('/report Brynjolf took my sword', 11, 0xff000011);
      await settle(r.toProfile, 2);
      yes('staff who are reported are not told about their own report',
          r.toProfile.to(12).length === 0 && r.toProfile.to(13).length === 1);

      // Same person again inside the hour.
      r = handleLine('/report #12 took my shield too', 11, 0xff000011);
      yes('a name and the same character number share the report cooldown',
          r.toProfile.said.length === 1 && /You reported them/.test(r.toProfile.said[0].text));

      // Asked wrong, and about yourself.
      r = handleLine('/report', 11, 0xff000011);
      yes('/report on its own says how to use it',
          r.toProfile.said.length === 1 && /\/report #123456789 shoved me/.test(r.toProfile.said[0].text));
      r = handleLine('/report Lydia Stormblade', 11, 0xff000011);
      yes('/report with a name and no reason asks for the reason',
          r.toProfile.said.length === 1 && /Say what Lydia Stormblade did/.test(r.toProfile.said[0].text));
      r = handleLine('/report Aela did a thing', 11, 0xff000011);
      yes('reporting yourself is refused', r.toProfile.said.length === 1 && /That is you/.test(r.toProfile.said[0].text));

      // No character: needCharacter answers, nothing is sent.
      r = handleLine('/helpme', 11, 0);
      yes('with no character in the world, needCharacter answers and nothing goes out',
          r.toProfile.said.length === 1 && r.toProfile.said[0].text === 'no character');

      // No block loaded: the branch still answers.
      r = handleLine('/helpme', 11, 0xff000011, false);
      yes('with the block missing the branch still answers through toProfile',
          r.toProfile.said.length === 1 && /open a ticket|Open a ticket/.test(r.toProfile.said[0].text));

      // The per-hour limit: profile 11 has used three; two more and it stops.
      const now = Date.now();
      ask.taken('report', 11, 'x1', now); ask.taken('report', 11, 'x2', now);
      r = handleLine('/report Farkas was rude', 11, 0xff000011);
      yes('the sixth call in an hour from one profile is refused',
          r.toProfile.said.length === 1 && /5 calls to staff from you in the last hour/.test(r.toProfile.said[0].text));

      // The whole server's cap.
      const pids = [];
      for (let i = 0; i < ask.LIMIT.all; i++) { ask.taken('help', 900 + i, '', now); pids.push(900 + i); }
      r = handleLine('/helpme', 13, 0xff000013);
      yes('past the whole server\'s cap everybody is pointed at a ticket',
          r.toProfile.said.length === 1 && /taking a lot of calls/.test(r.toProfile.said[0].text));
      g.__thornswoodAskSeen.by = {}; g.__thornswoodAskSeen.all = [];

      // The site down: staff in the world were still told, and the reply says so.
      fs.writeFileSync(path.join(gameDir, 'private', 'door.json'),
        JSON.stringify({ site: 'http://127.0.0.1:1/dev', key: KEY }));
      r = handleLine('/helpme site is down', 14, 0xff000014);
      await settle(r.toProfile, 3);
      yes('with the site unreachable the reply says staff in the world have it and the Discord does not',
          r.toProfile.to(14).length === 1 && /reached staff in the world/.test(r.toProfile.to(14)[0]) &&
          /could not reach the staff channel/.test(r.toProfile.to(14)[0]));
      fs.writeFileSync(path.join(gameDir, 'private', 'door.json'),
        JSON.stringify({ site: 'http://127.0.0.1:' + port + '/dev', key: KEY }));
      g.__thornswoodAskSeen.by = {}; g.__thornswoodAskSeen.all = [];

      // Every reply the block can give, in plain words.
      yes('every line said in this run follows the words rules (' + EVERY.length + ' lines)',
          EVERY.length > 20 && EVERY.every(fair));

      r = handleLine('/report #123456789 pushed me by the bridge', 11, 0xff000011);
      await settle(r.toProfile, 3);
      yes('an offline number reaches staff by its displayed number',
          r.toProfile.to(13).some(line => line.includes('[Report] Aela: #123456789: pushed me by the bridge')));
    }

    // ------------------------------------------------------- 2. the site --
    const rows = inbox();
    const help = rows.find((x) => x.kind === 'help' && /stuck in a rock/.test(x.title));
    yes('the call for help landed in the inbox the admins read', !!help);
    yes('with who asked, from which server, and where',
        help && help.by === 'Aela' && help.profileId === 11 &&
        help.from === 'in game on the dev server' && help.cell === 'Whiterun' &&
        help.pos && help.pos[0] === 1.3);
    yes('and it says the profile id is a claim, not proof',
        help && /a claim, not proof/.test(help.detail));
    const rep = rows.find((x) => x.kind === 'report' && x.about === 'Lydia Stormblade');
    yes('the report landed in the inbox, naming who it is about',
        rep && rep.title === 'shoved me off the bridge' && rep.aboutProfileId === 14);
    const numberReport = rows.find(x => x.kind === 'report' && x.about === '#123456789');
    yes('the site preserves both the displayed number and the exact offline target',
        numberReport?.aboutProfileId === 123456789 && numberReport.title === 'pushed me by the bridge');

    let r2 = await request(port, 'POST', '/api/report/game', {}, { kind: 'help', profileId: 5 });
    yes('the game route refuses a post with no key', r2.status === 401);
    r2 = await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': 'nope' }, { kind: 'help', profileId: 5 });
    yes('and a post with the wrong key', r2.status === 401);
    r2 = await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': KEY }, { kind: 'report', profileId: 5, said: 'x' });
    yes('and a report that names nobody', r2.status === 400);
    r2 = await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': KEY }, { kind: 'help', profileId: 5, said: 'live' });
    yes('the live route takes one too, and says it came from the live game',
        r2.status === 200 && inbox()[0].from === 'in game');
    let codes = [];
    for (let i = 0; i < 5; i++) {
      const x = await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': KEY }, { kind: 'help', profileId: 6, said: 'n' + i });
      codes.push(x.status);
    }
    yes('the site holds one profile to five an hour whatever the game does',
        codes.slice(0, 5).join() === '200,200,200,200,200' &&
        (await request(port, 'POST', '/api/report/game', { 'X-Thornswood-Key': KEY }, { kind: 'help', profileId: 6 })).status === 429);

    // The public page: a report about a person needs a Discord sign in.
    const before = inbox().length;
    r2 = await request(port, 'POST', '/api/report', {}, { kind: 'report', about: 'Brynjolf', title: 'nobody signed in' });
    yes('the public page refuses an unsigned report about a person, and keeps nothing',
        r2.status === 401 && /Sign in with Discord/.test((r2.j || {}).error || '') && inbox().length === before);
    const at = String(Date.now());
    const sig = crypto.createHmac('sha256', SECRET).update(ADMIN_ID + '|Tester|' + at).digest('hex').slice(0, 32);
    const cookie = 'twa=' + encodeURIComponent(ADMIN_ID + '|Tester|' + at + '|' + sig);
    r2 = await request(port, 'POST', '/api/report', { 'X-Forwarded-For': '203.0.113.9', Cookie: cookie },
      { kind: 'report', about: 'Brynjolf', title: 'harassing people at the inn', by: 'somebody else' });
    const web = inbox()[0];
    yes('signed in, it lands as a report kept against that account',
        r2.status === 200 && web.kind === 'report' && web.about === 'Brynjolf' &&
        web.discordId === ADMIN_ID && web.by === 'Tester' && web.from === 'the public page, signed in');
    r2 = await request(port, 'POST', '/api/report', { 'X-Forwarded-For': '203.0.113.10' },
      { kind: 'bug', title: 'the launcher will not start' });
    yes('a problem still needs no account', r2.status === 200 && inbox()[0].kind === 'bug');

    // --------------------------------------------------------- 3. the bot --
    // The Python the bot itself runs on, not whichever is first on PATH
    // (#2437): on One that is 3.9, which bot\_pyguard.py refuses.
    const py = botPython.find();
    if (!py.cmd) {
      console.log('SKIP  no Python here loads the bot, so the staff channel line is not checked here ' +
                  '(bot\\tests\\test-reports.py covers it): ' + py.why);
    } else {
      const probe = path.join(dir, 'probe.py');
      fs.writeFileSync(probe, [
        'import json, os, sys',
        'sys.path.insert(0, os.environ["BOT_DIR"])',
        'os.environ.setdefault("DISCORD_TOKEN", "not-a-real-token")',
        'import harness_bot',
        'bot = harness_bot.whole()',
        'rows = json.load(open(os.environ["INBOX"], encoding="utf-8"))',
        'out = [bot.report_text(r) for r in rows if r.get("kind") != "ticket"]',
        'print(json.dumps(out))'
      ].join('\n'));
      const said = spawnSync(py.cmd, py.args.concat([probe]), { encoding: 'utf8',
        env: Object.assign({}, process.env, { BOT_DIR: BOT, INBOX: path.join(dir, 'data', 'for-bot', 'inbox.json'),
                                              THORNSWOOD_BOT_DATA: botPython.dataFolder(), PYTHONDONTWRITEBYTECODE: '1' }) });
      if (said.status !== 0) throw new Error(String(said.stderr || said.error || 'the bot probe failed').trim());
      let lines = [];
      try { lines = JSON.parse(String(said.stdout).trim().split('\n').pop()); } catch (e) { lines = []; }
      yes('the bot reads every one of those rows into a staff channel line', lines.length === inbox().length);
      yes('the call for help reads as one, from the dev server',
          lines.some((l) => /Aela asked for help in game on the dev server/.test(l) && /stuck in a rock/.test(l)));
      yes('the report from the game names both people',
          lines.some((l) => /Aela reported Lydia Stormblade in game/.test(l)));
      yes('the report from the site names the account that sent it',
          lines.some((l) => /Tester reported Brynjolf on the site/.test(l) && l.indexOf('<@' + ADMIN_ID + '>') >= 0));
      yes('and every staff line follows the words rules', lines.every(fair));
    }
    const actor = 0xff000014;
    const toProfile = collector();
    const prayerFile = path.join(dir, 'data', 'for-bot', 'prayers.json');
    ask.offerPrayer(actor, 22, 'Kyne', 'shrine:Test.esp');
    let draft = prayerViews.get(actor);
    yes('a shrine offers a prayer only to the character who touched it', !!draft && prayerViews.size === 1);
    {
      // The client's script runs every frame; each write is drawn once (#4785).
      const own = properties.thornswoodShrinePrayer;
      const script = own ? new Function('ctx', own.updateOwner) : null;
      const st = {};
      let drawn = 0;
      const frame = function () {
        script({ value: prayerViews.get(actor), state: st, sp: { browser: { executeJavaScript: function () { drawn++; } } } });
      };
      if (script) { for (let i = 0; i < 120; i++) { frame(); } }
      yes('the shrine\'s panel is drawn once for its write, not once a frame (' + drawn + ' in 120 frames)', drawn === 1);
      const firstId = draft.id;
      ask.offerPrayer(actor, 22, 'Kyne', 'shrine:Test.esp');
      if (script) { for (let i = 0; i < 120; i++) { frame(); } }
      yes('and the next write is drawn once more', drawn === 2);
      draft = prayerViews.get(actor);
      yes('reopening the shrine preserves its visit', draft.id === firstId);
    }
    ask.submitPrayer(actor, 14, 'different', 'Guide my steps.', toProfile);
    yes('a mismatched draft does not write a prayer', !fs.existsSync(prayerFile) &&
      toProfile.to(14).some((line) => line.includes('Come back to the shrine')));
    shrineInReach = false;
    ask.submitPrayer(actor, 14, draft.id, 'Guide my steps.', toProfile);
    yes('walking away from a shrine prevents a submission', !fs.existsSync(prayerFile));
    shrineInReach = true;
    ask.offerPrayer(actor, 22, 'Kyne', 'shrine:Test.esp');
    draft = prayerViews.get(actor);
    ask.submitPrayer(actor, 14, draft.id, 'Guide my steps.', toProfile);
    ask.takeShrineBlessing(actor, 14, draft.id, toProfile);
    yes('a prayer in flight excludes the blessing', shrineBlessings === 0);
    for (let i = 0; i < 50 && prayerViews.get(actor).result !== 'sent'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const prayers = JSON.parse(fs.readFileSync(prayerFile, 'utf8'));
    yes('a valid prayer is saved in the private Dev outbox',
      prayers.length === 1 && prayers[0].deity === 'Kyne' && prayers[0].said === 'Guide my steps.' &&
      prayers[0].dev === true && prayerViews.get(actor).result === 'sent');
    yes('and says nothing of anybody who dropped out when nobody did', !('dropped' in prayers[0]));
    yes('the regular staff report inbox never contains the prayer',
      !inbox().some((row) => row.id === draft.id || row.title === 'Guide my steps.'));
    const retry = await request(port, 'POST', '/dev/api/prayer/game', { 'X-Thornswood-Key': KEY },
      { id: draft.id, deity: 'Kyne', profileId: 14, name: 'Lydia Stormblade', said: 'Guide my steps.' });
    yes('repeating a saved request is safe and keeps one record',
      retry.status === 200 && JSON.parse(fs.readFileSync(prayerFile, 'utf8')).length === 1);
    ask.offerPrayer(actor, 22, 'Kyne', 'shrine:Test.esp');
    ask.takeShrineBlessing(actor, 14, draft.id, toProfile);
    yes('reopening a settled visit still excludes the blessing', shrineBlessings === 0);
    shrineInReach = false;
    leaveShrineVisit();
    shrineInReach = true;
    ask.offerPrayer(actor, 22, 'Kyne', 'shrine:Test.esp');
    const newVisit = prayerViews.get(actor);
    ask.takeShrineBlessing(actor, 14, draft.id, toProfile);
    yes('a stale prayer ticket cannot claim a blessing on a new visit', shrineBlessings === 0);
    ask.takeShrineBlessing(actor, 14, newVisit.id, toProfile);
    ask.takeShrineBlessing(actor, 14, newVisit.id, toProfile);
    ask.submitPrayer(actor, 14, newVisit.id, 'A second prayer.', toProfile);
    yes('the new visit grants the blessing only once and sends no prayer', shrineBlessings === 1 &&
      prayerViews.get(actor).choice === 'blessing' && JSON.parse(fs.readFileSync(prayerFile, 'utf8')).length === 1);
    {
      // A faction's semester at its shrine (#8583): offered to its members
      // only, beside the blessing and the prayer, once a visit.
      const member = {};
      const studied = [];
      g.__thornswoodProgression = { TRADITIONS: { daedric: { name: 'the Daedric Cults' } } };
      g.__thornswoodCollege = {
        traditionsOf: (id) => (member[id] || []).slice(),
        traditionStudy: (id, key, where) => { studied.push([id, key, where]); return 'A semester with the Daedric Cults, ' + where + ': 2 spell points.'; }
      };
      ask.offerPrayer(actor, 23, 'Azura', 'azura:Test.esp', 'daedric');
      yes('a Daedric shrine offers no semester to somebody outside the Daedric Cults',
        prayerViews.get(actor).study === '' && ask.atFactionPlace(actor, 'daedric') === false);
      ask.studyAtShrine(actor, 14, prayerViews.get(actor).id, toProfile);
      yes('and a study line from them takes no semester', studied.length === 0 &&
        toProfile.to(14).some((line) => line.includes('Nobody studies at this shrine')));
      member[actor] = ['daedric'];
      ask.offerPrayer(actor, 23, 'Azura', 'azura:Test.esp', 'daedric');
      const visit = prayerViews.get(actor);
      yes('a member is offered the Daedric Cults\' semester at it', visit.study === 'the Daedric Cults' && visit.studied === false);
      yes('and stands at their faction\'s place there, which is no other faction\'s',
        ask.atFactionPlace(actor, 'daedric') === true && ask.atFactionPlace(actor, 'volkihar') === false);
      ask.studyAtShrine(actor, 14, visit.id, toProfile);
      ask.studyAtShrine(actor, 14, visit.id, toProfile);
      yes('Study takes the semester once a visit, named by the shrine', studied.length === 1 &&
        studied[0][1] === 'daedric' && studied[0][2] === 'at the shrine of Azura' &&
        prayerViews.get(actor).studied === true && /A semester with the Daedric Cults/.test(prayerViews.get(actor).studyLine));
      shrineInReach = false;
      yes('walking away leaves the place', ask.atFactionPlace(actor, 'daedric') === false);
      shrineInReach = true;
      ask.offerPrayer(actor, 22, 'Kyne', 'shrine:Test.esp', '');
      yes('a shrine of the Nine offers no faction semester', prayerViews.get(actor).study === '' &&
        ask.atFactionPlace(actor, 'daedric') === false);
      const acts = fs.readFileSync(path.join(__dirname, '..', 'game', 'gamemode', 'scripted-activators.ts'), 'utf8');
      const daedric = (acts.match(/who: '(\w+)'[^\n]*tradition: 'daedric'/g) || []).map((m) => /who: '(\w+)'/.exec(m)[1]).sort();
      yes('the four Daedric shrines the server answers are the Daedric Cults\' places, and no shrine of the Nine (' + daedric.join(', ') + ')',
        daedric.join(',') === 'Azura,Boethiah,Mephala,Nocturnal' &&
        /offerPrayer\(casterRefrId, refrId, SHRINES\[baseDesc\]\.who, baseDesc, SHRINES\[baseDesc\]\.tradition \|\| ''\)/.test(acts));
      const helpUi = fs.readFileSync(path.join(__dirname, '..', 'game', 'ui', 'thornswood-help.js'), 'utf8');
      const front = fs.readFileSync(path.join(__dirname, '..', 'game', 'plugins', 'thornswood-front.js'), 'utf8');
      const route = fs.readFileSync(path.join(__dirname, '..', 'game', 'gamemode', 'teleport.ts'), 'utf8');
      yes('Study on the shrine panel reaches studyAtShrine: the page, the front plugin and the command',
        /tell\('study ' \+ prayerView\.id\)/.test(helpUi) &&
        /tellServer\('\/shrine-study ' \+ what\.slice\('help:study '\.length\)\)/.test(front) &&
        /word === '\/shrine-study'\) \{\s*prayers\.studyAtShrine\(actorId, profileId, parts\[1\], toProfile\)/.test(route));

      // A faction's altar (#8583): the Volkihar Clan's Blood Chalice. Its
      // window holds Study alone, for members only, and no blessing or prayer.
      g.__thornswoodProgression.TRADITIONS.volkihar = { name: 'the Volkihar Clan' };
      studied.length = 0;
      const shown = prayerViews.get(actor);
      const no = ask.offerAltar(actor, 24, 'The Blood Chalice', 'chalice:Test.esp', 'volkihar');
      yes('an altar refuses somebody outside its faction with a line and opens no window (' + no + ')',
        no === 'No: only members of the Volkihar Clan study here.' && prayerViews.get(actor) === shown &&
        ask.atFactionPlace(actor, 'volkihar') === false);
      member[actor] = ['volkihar'];
      const yesLine = ask.offerAltar(actor, 24, 'The Blood Chalice', 'chalice:Test.esp', 'volkihar');
      const altar = prayerViews.get(actor);
      yes('a member gets the altar\'s window: Study, headed with its name, marked an altar',
        yesLine === '' && altar.altar === true && altar.deity === 'The Blood Chalice' &&
        altar.study === 'the Volkihar Clan' && ask.atFactionPlace(actor, 'volkihar') === true);
      const blessedBefore = shrineBlessings;
      ask.takeShrineBlessing(actor, 14, altar.id, toProfile);
      ask.submitPrayer(actor, 14, altar.id, 'To the blood.', toProfile);
      yes('an altar gives no blessing and sends no prayer', shrineBlessings === blessedBefore &&
        prayerViews.get(actor).choice === '' && JSON.parse(fs.readFileSync(prayerFile, 'utf8')).length === 1);
      ask.studyAtShrine(actor, 14, altar.id, toProfile);
      ask.studyAtShrine(actor, 14, altar.id, toProfile);
      yes('Study at the altar takes the clan\'s semester once, named by the altar (' + (studied[0] || []).join(' | ') + ')',
        studied.length === 1 && studied[0][1] === 'volkihar' && studied[0][2] === 'at the Blood Chalice' &&
        prayerViews.get(actor).studied === true);
      // The client presses it once (#9022), so no list of bases tells it so.
      yes('the Blood Chalice in Volkihar Keep is the Volkihar Clan\'s altar, its press answered by offerAltar',
        /'1419f:Dawnguard\.esm': \{ title: 'The Blood Chalice', tradition: 'volkihar' \}/.test(acts) &&
        /altars\.offerAltar\(casterRefrId, refrId, altar\.title, baseDesc, altar\.tradition\)/.test(acts));
      yes('the panel draws an altar as its name and the Study row, with no blessing or prayer',
        /prayerView\.altar \? prayerView\.deity : 'Shrine of ' \+ prayerView\.deity/.test(helpUi) &&
        /if \(prayerView && prayerView\.altar\) \{[^}]*body\.innerHTML = '';[^}]*\} else \{\s*drawPrayerChoice\(body, foot\);/.test(helpUi));
      delete g.__thornswoodProgression;
      delete g.__thornswoodCollege;
    }
    const denied = await request(port, 'POST', '/dev/api/prayer/game', { 'X-Thornswood-Key': 'wrong' }, {});
    yes('the prayer endpoint requires the game server key', denied.status === 401);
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
