/*
  test-10150-roadmap.js

      node site/tests/test-10150-roadmap.js

  #10150 (Patrick, 23 Dec 2026): the Roadmap page is the team's own list, in
  two parts, and nothing on it comes from GitHub. The team changes it in
  site/data/site/roadmap.md and an admin on the hub's Roadmap page; the page
  shows whichever was changed last (site/lib/roadmap.js).

    A. The file in the repository: both parts read, every line of the lists an
       item, Mages right after Combat, no Done part, and none of the words no
       public page has.
    B. The page a real copy of the site sends for it, and what is left of the
       old one: no /api/roadmap for the public, nothing out of the bot's
       lists.
    C. The hub's Roadmap page (tests/fixtures/hub-page.js), signed in as an
       admin: add, edit, move, move to the other part and remove, each on the
       public page at once. A save made over a list somebody has changed since
       is refused, and theirs is shown. A list the site cannot take is refused
       in words. Staff who are not admins, and nobody signed in, get neither.
    D. A release that brings another roadmap.md: the file's list is the page.
       A restart with the same file keeps the hub's.

  Nothing leaves this machine. Scratch files go under THORNSWOOD_TEMP when it
  is set.
*/
'use strict';
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const hubPage = require('../../tests/fixtures/hub-page');
const siteFiles = require('../../tests/site-files');

const ROOT = path.join(__dirname, '..', '..');
const SITE = path.join(ROOT, 'site', 'server.js');
let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why === undefined ? '' : '\n      ' + JSON.stringify(why).slice(0, 600))); }
}

const TEMP = process.env.THORNSWOOD_TEMP || os.tmpdir();
fs.mkdirSync(TEMP, { recursive: true });
const ADMIN = '222222222222222222', STAFF = '333333333333333333';

const dir = fs.mkdtempSync(path.join(TEMP, 'ts-10150-'));
const secret = crypto.randomBytes(32).toString('hex');
siteFiles.copy(dir, SITE);
fs.cpSync(path.join(ROOT, 'site', 'public'), path.join(dir, 'public'), { recursive: true });
fs.mkdirSync(path.join(dir, 'data', 'from-bot'), { recursive: true });
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
  password: crypto.randomBytes(12).toString('hex'),
  discord: { clientId: 'harness-client', clientSecret: 'harness-secret', botToken: '', guildId: '', invite: '' },
  botKey: crypto.randomBytes(24).toString('hex'), admins: [ADMIN], secret,
  gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
}));
// What the bot wrote before #10150, still there on the box until its next pass.
fs.writeFileSync(path.join(dir, 'data', 'from-bot', 'lists.json'), JSON.stringify({
  at: '2026-12-23T19:00:00Z', known: [], roadmap: { lanes: [{ name: 'Next', rows: [{ title: 'From GitHub', text: 'An issue.' }] }] }
}));
const FILE = path.join(dir, 'data', 'site', 'roadmap.md');
fs.mkdirSync(path.dirname(FILE), { recursive: true });
const START = '# Roadmap\n\n## Working on now\n\n1. **Dungeons** *Rework / Bug Fixes* Tiers & loot.\n1. **Combat**\n\n## Later\n\n1. **Farming**\n1. **Classes**\n';
fs.writeFileSync(FILE, START);

let srv = null, port = 0;
async function start() {
  srv = spawn(process.execPath, [path.join(dir, 'server.js')], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1' }) });
  port = (await siteFiles.listening(srv)).port;
}
function stop() {
  return new Promise((ok) => { if (!srv) return ok(); srv.once('close', ok); srv.kill(); srv = null; });
}
function cookieFor(id, name) {
  const at = String(Date.now());
  return 'twa=' + encodeURIComponent(id + '|' + name + '|' + at + '|' +
    crypto.createHmac('sha256', secret).update(id + '|' + name + '|' + at).digest('hex').slice(0, 32));
}
function ask(method, where, cookie, body) {
  return new Promise((ok) => {
    const data = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const headers = Object.assign({ origin: 'http://127.0.0.1:' + port }, cookie ? { cookie } : {},
      data ? { 'content-type': 'application/json', 'content-length': data.length } : {});
    const r = http.request({ host: '127.0.0.1', port, method, path: where, headers, agent: false }, (res) => {
      let text = '';
      res.on('data', (d) => { text += d; });
      res.on('end', () => { let j = {}; try { j = JSON.parse(text); } catch (e) { } ok({ status: res.statusCode, j, text }); });
    });
    r.on('error', () => ok({ status: 0, j: {}, text: '' }));
    r.end(data || undefined);
  });
}
// The public page as somebody sees it: each part's name, then its items.
async function shown() {
  const t = (await ask('GET', '/roadmap')).text;
  return [...t.matchAll(/<section class="lane \w+">(?:<div class="view"><\/div>)?<h2>(.*?)<\/h2><ol start="(\d+)">(.*?)<\/ol>/g)].map((m) =>
    m[1] + ' ' + m[2] + ': ' + [...m[3].matchAll(/<b>(.*?)<\/b>/g)].map((x) => x[1]).join(', ')).join(' | ');
}

(async () => {
  // A. the repository's own list
  require(path.join(dir, 'lib', 'pages.js')); // first, as server.js loads it
  const { readRoadmap, roadmapMarkdown, checkRoadmap } = require(path.join(dir, 'lib', 'roadmap.js'));
  const md = fs.readFileSync(path.join(ROOT, 'site', 'data', 'site', 'roadmap.md'), 'utf8').replace(/\r\n/g, '\n');
  const list = readRoadmap(md);
  const heads = md.split('\n').filter((l) => /^#/.test(l));
  yes('A the file has its title and its two parts, and no other', heads.join('|') === '# Roadmap|## Working on now|## Later', heads);
  yes('A every line under them is an item the page shows', roadmapMarkdown(list) === md);
  yes('A it is a list the hub can save again', !checkRoadmap(list).why, checkRoadmap(list).why);
  const order = list.now.concat(list.later).map((r) => r.name);
  yes('A Mages is right after Combat', order.indexOf('Combat') >= 0 && order[order.indexOf('Combat') + 1] === 'Mages', order);
  yes('A every item says the kind of work it is and what it covers', list.now.concat(list.later).every((r) => r.kind && r.text));
  yes('A nothing on it says "player" or has an em dash', !/player|\u2014/i.test(md));

  try {
    await start();
    // B. the page
    yes('B the page shows the two parts in order, numbered on through both',
      await shown() === 'Working on now 1: Dungeons, Combat | Later 3: Farming, Classes', await shown());
    const page = (await ask('GET', '/roadmap')).text;
    yes('B with the words about an item, as text', page.includes('<b>Dungeons</b><em>Rework / Bug Fixes</em><span>Tiers &amp; loot.</span>'));
    yes('B and nothing from GitHub', !/From GitHub|issue board/.test(page));
    const open = await ask('GET', '/api/page/roadmap');
    yes('B /api/page/roadmap hands out the list in the file\'s own shape', open.j.md === START, open.j.md);

    // C. the hub
    const cookie = cookieFor(ADMIN, 'Aela');
    const opened = () => hubPage({ path: '/hub/roadmap', answer: async (p, o) => {
      const r = await ask(o.method || 'GET', p, cookie, o.body);
      return r.status ? { status: r.status, body: r.j } : 'down';
    } }).ready();
    const hub = await opened();
    const press = async (act, name) => {
      const b = hub.all('[data-road="' + act + '"]').filter((x) => x.dataset.name === name)[0];
      if (!b) throw new Error('no ' + act + ' button for ' + name + ' in ' + hub.html('rmlist'));
      hub.press(b);
      await hub.settle();
    };
    yes('C the hub\'s Roadmap page lists every item', ['Dungeons', 'Combat', 'Farming', 'Classes'].every((n) => hub.one('[data-road="edit"][data-name="' + n + '"]')));
    await press('up', 'Combat');
    yes('C Up moves it up, on the page at once', await shown() === 'Working on now 1: Combat, Dungeons | Later 3: Farming, Classes', await shown());
    yes('C and the focus stays on the button', (hub.focused().getAttribute('data-name') || '') === 'Combat' && /^Combat moved up\.$/.test(hub.spoken()), hub.spoken());
    await press('part', 'Farming');
    yes('C To Working on now puts it last there', await shown() === 'Working on now 1: Combat, Dungeons, Farming | Later 4: Classes', await shown());
    await press('part', 'Farming');
    yes('C and To Later puts it first there', await shown() === 'Working on now 1: Combat, Dungeons | Later 3: Farming, Classes', await shown());

    hub.press('#rmadd');
    hub.type('#rmname', 'Mages <b>'); hub.type('#rmtext', 'Spells & staves.'); hub.pick('#rmpart', 'now');
    hub.press('#boxgo'); await hub.settle();
    yes('C Add puts it on the part it names, its words as text',
      await shown() === 'Working on now 1: Combat, Dungeons, Mages &lt;b&gt; | Later 4: Farming, Classes', await shown());
    await press('edit', 'Mages <b>');
    hub.type('#rmname', 'Mages'); hub.press('#boxgo'); await hub.settle();
    yes('C Edit changes it in its place', await shown() === 'Working on now 1: Combat, Dungeons, Mages | Later 4: Farming, Classes', await shown());
    await press('remove', 'Classes');
    hub.press('#boxgo'); await hub.settle();
    yes('C Remove takes it off', await shown() === 'Working on now 1: Combat, Dungeons, Mages | Later 4: Farming', await shown());

    const now = (await ask('GET', '/api/roadmap', cookie)).j;
    const other = { now: now.list.now, later: [{ name: 'Rest', text: '' }].concat(now.list.later) };
    yes('C somebody else saves', (await ask('PUT', '/api/roadmap', cookie, { was: now.was, list: other })).status === 200);
    await press('down', 'Combat');
    yes('C a save over the list from before is refused, and theirs is kept', await shown() === 'Working on now 1: Combat, Dungeons, Mages | Later 4: Rest, Farming', await shown());
    yes('C and shown', !!hub.one('[data-road="edit"][data-name="Rest"]'));
    await press('down', 'Combat');
    yes('C the next press is made over theirs', await shown() === 'Working on now 1: Dungeons, Combat, Mages | Later 4: Rest, Farming', await shown());

    const is = (await ask('GET', '/api/roadmap', cookie)).j;
    const put = (l) => ask('PUT', '/api/roadmap', cookie, { was: is.was, list: l });
    yes('C an item with no name is refused in words', /needs a name/.test((await put({ now: [{ name: ' ' }], later: [] })).j.message));
    yes('C and the same name twice', /on the list already/.test((await put({ now: [{ name: 'A' }], later: [{ name: 'a' }] })).j.message));
    yes('C and a * in any of its words, which the file could not hold', (await put({ now: [{ name: 'A', text: '*b* c' }], later: [] })).status === 400);
    yes('C and a list with a part missing', (await put({ now: [] })).status === 400);
    yes('C and what is not JSON', (await ask('PUT', '/api/roadmap', cookie, 'not json')).status === 400);
    yes('C nobody signed in reads or saves it', (await ask('GET', '/api/roadmap')).status === 401 && (await ask('PUT', '/api/roadmap', '', { was: is.was, list: is.list })).status === 401);
    const staff = cookieFor(STAFF, 'Bjorn');
    yes('C nor does somebody who is not an admin', (await ask('PUT', '/api/roadmap', staff, { was: is.was, list: { now: [], later: [] } })).status !== 200 &&
      await shown() === 'Working on now 1: Dungeons, Combat, Mages | Later 4: Rest, Farming');

    // D. the file against the hub
    await stop(); await start();
    yes('D a restart with the same file keeps the hub\'s list', await shown() === 'Working on now 1: Dungeons, Combat, Mages | Later 4: Rest, Farming', await shown());
    fs.writeFileSync(FILE, START.replace('**Farming**', '**Fishing**'));
    yes('D another file from a release is the page', await shown() === 'Working on now 1: Dungeons, Combat | Later 3: Fishing, Classes', await shown());
    const after = (await ask('GET', '/api/roadmap', cookie)).j;
    yes('D and what the hub changes next', after.list.later[0].name === 'Fishing');
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch(async (e) => { await stop(); console.log('FAIL  the harness itself threw: ' + String(e && e.stack || e).replace(/\n/g, '\n      ')); process.exitCode = 1; });
