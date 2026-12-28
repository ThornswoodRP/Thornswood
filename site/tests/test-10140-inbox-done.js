/*
 test-10140-inbox-done.js

     node site/tests/test-10140-inbox-done.js

 #10140: every row in the hub's staff inbox read new for ever. A row held
 nothing about the ticket or issue it came from, nothing told the site when
 that closed, and there was no Done.

 This runs a real copy of the site on a scratch folder, asks it what the bot
 asks it, and presses the hub's own buttons (tests/fixtures/hub-page.js):

   A. a ticket's row keeps its thread; the thread closing marks it done and
      opening again puts it back; a note about the Member role never waits.
   B. a problem's row takes its issue, and is done when the issue closes.
   C. what staff press stands: a row put back stays new until the ticket
      moves again, and one done by hand is not opened by an open ticket.
   D. only the bot may say so, and only as a list.
   E. the hub: Done moves a row to the Done tab with who did it, Not doing
      asks and then deletes it, and a row somebody has taken still waits.

 Nothing leaves this machine. Scratch files go under THORNSWOOD_TEMP when it
 is set. The site takes a free port (#1756).
*/
'use strict';
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const hubPage = require('../../tests/fixtures/hub-page');
const siteFiles = require('../../tests/site-files');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const TEMP = process.env.THORNSWOOD_TEMP || os.tmpdir();
fs.mkdirSync(TEMP, { recursive: true });
const ADMIN = '222222222222222222', THREAD = '1553000000000000001';
const KEY = crypto.randomBytes(24).toString('hex'), SECRET = crypto.randomBytes(32).toString('hex');
const dir = fs.mkdtempSync(path.join(TEMP, 'ts-10140-'));
const INBOX = path.join(dir, 'data', 'for-bot', 'inbox.json');
const rows = () => JSON.parse(fs.readFileSync(INBOX, 'utf8'));
const row = (id) => rows().find((r) => r.id === id);
const titled = (title) => rows().find((r) => r.title === title);

(async function main() {
  siteFiles.copy(dir, path.join(__dirname, '..', 'server.js'));
  fs.mkdirSync(path.dirname(INBOX), { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({
    password: crypto.randomBytes(12).toString('hex'), botKey: KEY, admins: [ADMIN], secret: SECRET,
    discord: { clientId: 'harness-client', clientSecret: 'harness-secret', botToken: '', guildId: '', invite: '' },
    gameCheckPort: 1, onlineFile: path.join(dir, 'online.json')
  }));
  const at = Date.now();
  fs.writeFileSync(INBOX, JSON.stringify([
    { id: 'iproblem', kind: 'problem', title: 'a stuck gate', state: 'new', at: at - 1 },
    { id: 'itaken', kind: 'report', title: 'a quarrel in Riften', state: 'taken', claimedBy: 'Halvard', at: at - 2 },
    { id: 'ibug', kind: 'bug', title: 'a door in Whiterun', state: 'new', at: at - 3 },
    { id: 'iidea', kind: 'idea', title: 'more lanterns', state: 'new', at: at - 4 }
  ]));
  const srv = spawn(process.execPath, [path.join(dir, 'server.js')], {
    cwd: dir, stdio: ['ignore', 'pipe', 'pipe'],
    env: Object.assign({}, process.env, { THORNSWOOD_DOCS_PORT: '0', THORNSWOOD_GITHUB_API: 'http://127.0.0.1:1', THORNSWOOD_DOCS_LOCAL: '1' })
  });
  try {
    const { port } = await siteFiles.listening(srv);
    const site = 'http://127.0.0.1:' + port;
    const ask = async (method, where, headers, body) => {
      const r = await fetch(site + where, { method, headers: Object.assign({ 'content-type': 'application/json' }, headers),
        body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, body: await r.json().catch(() => undefined) };
    };
    const bot = { 'x-thornswood-key': KEY };
    const follow = (changes, headers) => ask('POST', '/api/inbox/follow', headers || bot, { changes });
    const ticket = (body) => ask('POST', '/api/ticket', bot, Object.assign({ key: KEY, by: 'Bjorn', discordId: '333333333333333333' }, body));

    const cookieAt = String(Date.now());
    const sig = crypto.createHmac('sha256', SECRET).update(ADMIN + '|Aela|' + cookieAt).digest('hex').slice(0, 32);
    const staff = { cookie: 'twa=' + encodeURIComponent(ADMIN + '|Aela|' + cookieAt + '|' + sig), origin: site };

    console.log('A. a ticket:');
    await ticket({ kind: 'help', title: 'I need help: Bjorn', thread: THREAD });
    const inbox = await ask('GET', '/api/all', staff);
    const t = inbox.body.inbox.find((item) => item.thread === THREAD);
    yes('its row is new and keeps its thread', t.state === 'new' && t.thread === THREAD);
    await ticket({ kind: 'help', title: 'no thread opened', thread: '' });
    yes('one with no thread says so', titled('no thread opened').thread === '');
    await ticket({ kind: 'help', title: 'from the bot as it was' });
    yes('one from a bot that sends none holds no thread field', !('thread' in titled('from the bot as it was')));
    let r = await follow([{ id: t.id, open: false }]);
    yes('its thread closing marks it done, and says why', r.status === 200 && r.body.changed === 1 &&
        row(t.id).state === 'closed' && /ticket closed/.test(row(t.id).closedHow));
    await follow([{ thread: THREAD, open: true }]);
    yes('opening the ticket again puts it back as new', row(t.id).state === 'new' && !row(t.id).closedHow && !row(t.id).closedAt);
    yes('  and no other row moved', row('ibug').state === 'new' && row('itaken').state === 'taken');
    await ticket({ kind: 'member', title: 'Took Member: Bjorn' });
    yes('a Member role note is a record from the start', titled('Took Member: Bjorn').state === 'closed');

    console.log('\nB. a problem:');
    await follow([{ id: 'iproblem', issue: 4321, open: true }]);
    yes('its row takes its issue and stays new', row('iproblem').issue === 4321 && row('iproblem').state === 'new');
    await follow([{ id: 'iproblem', issue: 4321, open: false }]);
    yes('the issue closing marks it done', row('iproblem').state === 'closed' && /issue/.test(row('iproblem').closedHow));

    console.log('\nC. what staff press stands:');
    const act = (id, a) => ask('PUT', '/api/inbox', staff, { id, act: a });
    await act('iproblem', 'reopen');
    r = await follow([{ id: 'iproblem', issue: 4321, open: false }]);
    yes('a row put back stays new while its issue stays closed', row('iproblem').state === 'new' && r.body.changed === 0);
    await act(t.id, 'done');
    await follow([{ id: t.id, open: true }]);
    yes('a row marked done stays done while its ticket is open', row(t.id).state === 'closed' && row(t.id).closedBy === 'Aela');
    yes('the old act is refused', (await act('ibug', 'dismiss')).status === 400);

    console.log('\nD. who may say so:');
    yes('nobody without the key', (await follow([{ id: 'ibug', open: false }], {})).status === 401 && row('ibug').state === 'new');
    yes('staff neither', (await follow([{ id: 'ibug', open: false }], staff)).status === 401);
    yes('not without a list', (await ask('POST', '/api/inbox/follow', bot, { changes: 'all' })).status === 400);
    r = await follow([null, 7, { id: 'ibug' }, { id: 'ibug', open: 'no' }, { open: false }, { id: 'gone', open: false }]);
    yes('and a change that says nothing changes nothing', r.status === 200 && r.body.changed === 0 && row('ibug').state === 'new');

    console.log('\nE. the hub:');
    const hub = await hubPage({ path: '/inbox', answer: (p, o) => ask(o.method || 'GET', p, staff, o.body ? JSON.parse(o.body) : undefined) }).ready();
    const tab = (name) => hub.one('[data-inboxtab="' + name + '"]').textContent;
    const waiting = rows().filter((x) => x.state !== 'closed').length, done = rows().length - waiting;
    yes('the tabs count what waits and what is done (' + tab('new') + ', ' + tab('done') + ')', tab('new') === 'New ' + waiting && tab('done') === 'Done ' + done);
    yes('a row somebody has taken still waits', !!hub.one('[data-done="itaken"]') && /taken by Halvard/.test(hub.text('inboxlist')));
    hub.press('[data-done="ibug"]');
    await hub.settle();
    yes('Done marks it done, with who did it', row('ibug').state === 'closed' && row('ibug').closedBy === 'Aela' && !hub.one('[data-done="ibug"]'));
    hub.press('[data-forget="iidea"]');
    yes('Not doing asks first (' + hub.text('boxhead') + ')', !!hub.popup() && /^Not doing "more lanterns"/.test(hub.text('boxhead')) && !!row('iidea'));
    hub.press('#boxgo');
    await hub.settle();
    yes('  and then the row is gone, not on a tab', !row('iidea') && !/more lanterns/.test(hub.text('inboxlist')));
    hub.press('[data-inboxtab="done"]');
    yes('the Done tab has it, and why each is done', !!hub.one('[data-reopen="ibug"]') && /Done, by Aela/.test(hub.text('inboxlist')) && !/more lanterns/.test(hub.text('inboxlist')));
    hub.press('[data-reopen="ibug"]');
    await hub.settle();
    yes('Put it back makes it new again', row('ibug').state === 'new');
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false);
  } finally {
    await new Promise((ok) => { srv.once('close', ok); srv.kill(); });
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
