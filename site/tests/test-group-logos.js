'use strict';
/*
  test-group-logos.js

      node site/tests/test-group-logos.js

  A group's logo picture between the game and the bot (#9838,
  site/lib/logos.js). A copy of the site runs on a spare port and is asked
  what a game server and the bot ask it:

    L1 nothing without the bot's key, on any of the three doors
    L2 a press in the game is waiting for that account, and only theirs
    L3 the newest press is the one the bot gets, a second in one group
       replaces the first, and Dev and Main are apart
    L4 staff decide only a picture they have, and only once; an approved one
       is the kind of picture the bot makes and nothing else
    L5 the door's list says what became of it, without the picture or the
       account, and only the server it is for takes it
    L6 a row staff never answer goes after 90 days

  Nothing leaves the machine and every copy is under the temp folder.
*/
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');
const siteFiles = require('../../tests/site-files');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) { if (cond) { pass++; } else { fail++; } console.log((cond ? 'PASS  ' : 'FAIL  ') + what); }

const KEY = crypto.randomBytes(16).toString('hex');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-logos-'));
const LOGOS = path.join(dir, 'data', 'logos.json');
const YSOLDA = '100000000000000001', KODLAK = '100000000000000002';
const PICTURE = 'data:image/webp;base64,' + Buffer.alloc(300, 7).toString('base64');
const DAY = 86400000;
siteFiles.copy(dir);
fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'site', 'public', 'index.html'), path.join(dir, 'public', 'index.html'));
fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'), discord: {}, botKey: KEY, admins: [],
  secret: crypto.randomBytes(16).toString('hex'), gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
}));
fs.writeFileSync(path.join(dir, 'data', 'linked.json'), JSON.stringify({ [YSOLDA]: { profiles: [1000] }, [KODLAK]: { profiles: [1001] } }));
fs.writeFileSync(LOGOS, JSON.stringify([
  { id: 'aaaaaaaaaaaaaaaa', server: 'main', key: 'book:old', name: 'Old', account: KODLAK, state: 'sent', at: Date.now() - 91 * DAY, picture: '' },
  { id: 'bbbbbbbbbbbbbbbb', server: 'main', key: 'book:new', name: 'New', account: KODLAK, state: 'sent', at: Date.now() - 89 * DAY, picture: '' }]));
const rows = () => JSON.parse(fs.readFileSync(LOGOS, 'utf8'));

(async () => {
  const env = Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1',
    THORNSWOOD_DOCS_LOCAL: '1', THORNSWOOD_CHAT_DIR: path.join(dir, 'chat') });
  const srv = spawn(process.execPath, ['server.js'], { cwd: dir, env });
  try {
    const port = (await siteFiles.listening(srv)).port;
    const ask = async (where, body, key) => {
      const r = await fetch('http://127.0.0.1:' + port + where, body
        ? { method: 'POST', headers: { 'content-type': 'application/json', 'x-thornswood-key': key === undefined ? KEY : key }, body: JSON.stringify(body) }
        : { headers: { 'x-thornswood-key': KEY } });
      return Object.assign({ status: r.status }, await r.json());
    };
    const game = (o) => ask('/api/logo', o), dev = (o) => ask('/dev/api/logo', o), bot = (o) => ask('/api/logo/bot', o);

    const shut = [];
    for (const where of ['/api/logo', '/dev/api/logo', '/api/logo/bot']) {
      shut.push((await ask(where, { do: 'mine', account: YSOLDA }, '')).status, (await ask(where, { do: 'mine', account: YSOLDA }, 'wrong')).status);
    }
    yes('L1 without the key, or with a wrong one, every door is shut (' + shut.join() + ')', shut.every((s) => s === 401));
    yes('L6 a row staff did not answer in 90 days went as the site started, a newer one did not', rows().map((r) => r.name).join() === 'New');

    yes('L2 a character linked to nobody asks for nothing', (await game({ do: 'ask', key: 'book:bee', name: 'The Bee', who: 77 })).ok === false);
    yes('L2 nor does a key that is none', (await game({ do: 'ask', key: '../x', name: 'x', who: 1000 })).ok === false);
    const first = await game({ do: 'ask', key: 'book:bee', name: 'The Bee', who: 1000 });
    const mine = await bot({ do: 'mine', account: YSOLDA });
    yes('L2 a press is waiting for the account of whoever pressed it (' + JSON.stringify(mine) + ')', first.ok && mine.id === first.id && mine.name === 'The Bee' && mine.server === 'main');
    yes('L2 and for nobody else', (await bot({ do: 'mine', account: KODLAK })).ok === false);

    const second = await game({ do: 'ask', key: 'book:bee', name: 'The Bee', who: 1000 });
    const other = await dev({ do: 'ask', key: 'book:bee', name: 'The Bee', who: 1000 });
    yes('L3 a second press in a group replaces its first, and Dev is its own', rows().filter((r) => r.key === 'book:bee').map((r) => r.id).join() === [second.id, other.id].join());
    yes('L3 the bot gets the newest', (await bot({ do: 'mine', account: YSOLDA })).id === other.id);
    await dev({ do: 'done', id: other.id });
    yes('L3 and the one before it once that is gone', (await bot({ do: 'mine', account: YSOLDA })).id === second.id);

    yes('L4 staff decide nothing they have not seen', (await bot({ do: 'yes', id: second.id, picture: PICTURE })).ok === false);
    yes('L4 nor one that was replaced', (await bot({ do: 'sent', id: first.id })).ok === false);
    yes('L4 the bot says staff have it', (await bot({ do: 'sent', id: second.id })).ok === true && (await bot({ do: 'mine', account: YSOLDA })).ok === false);
    const bad = [];
    for (const picture of ['', 'https://example.com/x.webp', 'data:image/svg+xml;base64,AAAAAAAAAAAAAAAAAAAA', PICTURE + '"onerror=', 'data:image/webp;base64,' + 'A'.repeat(40001)]) {
      bad.push((await bot({ do: 'yes', id: second.id, picture })).ok);
    }
    yes('L4 anything but a small WebP is no picture (' + bad.join() + ')', bad.every((b) => b === false));
    yes('L4 staff approve it', (await bot({ do: 'yes', id: second.id, picture: PICTURE })).ok === true);
    yes('L4 and nobody refuses it afterwards', (await bot({ do: 'no', id: second.id })).ok === false);

    const list = (await ask('/api/allowed')).logos, onDev = (await ask('/dev/api/allowed')).logos;
    yes('L5 the door\'s list says so, and carries neither the picture nor the account (' + JSON.stringify(list) + ')',
      list.some((l) => l.id === second.id && l.key === 'book:bee' && l.state === 'yes') && !JSON.stringify(list).includes(YSOLDA) && !JSON.stringify(list).includes('base64'));
    yes('L5 the other server\'s does not', Array.isArray(onDev) && onDev.length === 0 && (await dev({ do: 'take', id: second.id })).ok === false);
    yes('L5 its own server takes it', (await game({ do: 'take', id: second.id })).picture === PICTURE);
    yes('L5 and lets it go', (await game({ do: 'done', id: second.id })).ok && !rows().some((r) => r.key === 'book:bee') && (await game({ do: 'take', id: second.id })).ok === false);
  } catch (e) {
    yes('the harness threw: ' + (e && e.stack || e), false);
  } finally {
    if (srv.exitCode === null && srv.signalCode === null) { await new Promise((ok) => { srv.once('exit', ok); srv.kill(); }); }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
