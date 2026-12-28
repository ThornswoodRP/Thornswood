/*
  test-4908-gamemode-routes.js

      node voice\tests\test-4908-gamemode-routes.js

  Issue #4908. Six guards on the routes only the gamemode calls, over
  loopback, could each be taken out with every voice test still passing:

    A  POST /positions takes a body of at most 200000 characters: a larger
       one is answered 413, and one under it is still taken;
    B  POST /commands/ack takes out only the commands it names: of two
       queued, acknowledging one leaves the other on offer;
    C  POST /silenced keeps only silences that have not ended: one whose end
       has passed is not counted and the person is not hushed, and one still
       running is;
    D  POST /say to one person reaches that person and nobody else, and to
       nobody reaches everybody;
    E  a /say line comes from nobody: from 0 and profileId 0, so it is never
       read as a line the person in the room said;
    F  a /say line is cut at 400 characters.

  Against the real service spawned in a temp folder on a loopback port of its
  own. VOICE points it at another copy of voice-server.js, which is how each
  guard was shown to be held. Read only apart from its own temp folder.
*/
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const REPO_DIR = path.join(__dirname, '..', '..');
const VOICE = process.env.VOICE || path.join(REPO_DIR, 'voice', 'voice-server.js');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + String(why).slice(0, 1500).split('\n').join('\n      ') : '')); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms) {
  const end = Date.now() + (ms || 3000);
  while (Date.now() < end) { if (await cond()) return true; await wait(25); }
  return false;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-4908-'));
fs.copyFileSync(VOICE, path.join(dir, 'voice-server.js'));
fs.copyFileSync(path.join(path.dirname(VOICE), 'headlines.js'), path.join(dir, 'headlines.js'));
const KEY = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(dir, 'token-key.txt'), KEY);
const CHAT_DIR = path.join(dir, 'chat');
function tokenFor(pid) {
  const body = 'v2.' + pid + '.' + Date.now() + '.' + crypto.randomBytes(16).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return body + '.' + crypto.createHmac('sha256', KEY).update(body).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/* Waits for srv's own "listening on ...:port" line and gives the port it
   names. Each copy starts on port 0, so the system gives it a port as it
   binds and no other process can take that port first (#7364). Given another
   port, it waits for that one. If the service stops first, the error says
   why, with what it printed. It keeps no clock of its own (#7859): the
   harness's clock stops a service that never speaks. */
function listening(srv, port) {
  return new Promise((ok, bad) => {
    let out = '';
    const said = (d) => { out += d; const m = /\[voice\] listening on \S+:(\d+)/.exec(out); if (m && (port === 0 || Number(m[1]) === port)) { end(null, Number(m[1])); } };
    const more = (d) => { out += d; };
    const gone = (code) => end(new Error((/EADDRINUSE/.test(out) ? 'something else already holds port ' + port + ', so ' : '') +
                                         'the voice service stopped (exit ' + code + ') before it was listening. It printed:\n' + out));
    function end(err, got) {
      srv.stdout.removeListener('data', said); srv.stderr.removeListener('data', more); srv.removeListener('exit', gone);
      if (err) { bad(err); } else { ok(got); }
    }
    srv.stdout.on('data', said); srv.stderr.on('data', more); srv.on('exit', gone);
  });
}

let PORT = 0, srv = null, srvLog = '';
const sockets = [];
/* Join the room as somebody, and keep everything the service sends them. */
function join(profileId, name) {
  return new Promise((done, bad) => {
    const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/', ['thornswood', tokenFor(profileId)]);
    const got = [];
    sockets.push(ws);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', profileId: profileId, name: name }));
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      got.push(m);
      if (m.t === 'welcome') { done({ got: got, send: (o) => ws.send(JSON.stringify(o)) }); }
    };
    ws.onerror = () => bad(new Error('could not join'));
    ws.addEventListener('close', (ev) => bad(new Error('the socket closed (code ' + ev.code + ') before its welcome')));
  });
}
/* The gamemode's side: a request to the service over loopback. */
function ask(method, route, body) {
  return new Promise((done) => {
    const text = body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({ host: '127.0.0.1', port: PORT, method: method, path: route, agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } }, (res) => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', (d) => { b += d; });
      res.on('end', () => { let json = null; try { json = JSON.parse(b); } catch (e) { } done({ status: res.statusCode, json: json, body: b }); });
    });
    req.on('error', (e) => done({ status: 0, json: null, body: String(e) }));
    req.setTimeout(10000, () => req.destroy(new Error('timed out')));
    req.end(text);
  });
}

(async function main() {
  try {
    srv = spawn(process.execPath, ['voice-server.js'], {
      cwd: dir,
      env: Object.assign({}, process.env, { THORNSWOOD_VOICE_PORT: '0', THORNSWOOD_SITE: '', THORNSWOOD_CHAT_DIR: CHAT_DIR })
    });
    srv.stdout.on('data', (d) => { srvLog += d; });
    srv.stderr.on('data', (d) => { srvLog += d; });
    PORT = await listening(srv, 0);

    // ------------------------------------------------------------------ A --
    console.log('A. POST /positions takes at most 200000 characters:');
    const row = (pid, name) => ({ profileId: pid, pos: [0, 0, 0], angleZ: 0, cell: '0x3c', name: name, actor: 0 });
    const big = JSON.stringify({ who: [row(4901, 'x'.repeat(200100))] });
    let r = await ask('POST', '/positions', big);
    yes('a body of ' + big.length + ' characters is answered 413 (' + r.status + ')', r.status === 413, r.body);
    r = await ask('POST', '/positions', { who: [row(4901, 'Aela')] });
    yes('and one under the cap is still taken (' + r.status + ')', r.status === 204, r.body);

    // ------------------------------------------------------------------ B --
    console.log('\nB. POST /commands/ack takes out only the commands it names:');
    const b = await join(4902, 'Brynja');
    b.send({ t: 'chat', text: '/xyzzy one' });
    b.send({ t: 'chat', text: '/xyzzy two' });
    let offered = [];
    await until(async () => {
      const got = await ask('GET', '/commands?ack=1');
      offered = (got.json && got.json.commands || []).filter((c) => c.profileId === 4902);
      return offered.length >= 2;
    }, 3000);
    yes('two commands are on offer (' + offered.map((c) => c.text).join(', ') + ')', offered.length === 2);
    const one = offered.find((c) => c.text === '/xyzzy one');
    r = await ask('POST', '/commands/ack', { ids: [one ? one.id : 'none'] });
    yes('acknowledging the first removes one (' + JSON.stringify(r.json) + ')', r.status === 200 && r.json && r.json.removed === 1);
    const left = await ask('GET', '/commands?ack=1');
    const still = (left.json && left.json.commands || []).filter((c) => c.profileId === 4902).map((c) => c.text);
    yes('and the other is still on offer (' + still.join(', ') + ')', still.length === 1 && still[0] === '/xyzzy two');

    // ------------------------------------------------------------------ C --
    console.log('\nC. POST /silenced keeps only silences that have not ended:');
    const ended = await join(4903, 'Cicero');
    const running = await join(4904, 'Delphine');
    const now = Date.now();
    r = await ask('POST', '/silenced', { profiles: { 4903: now - 60000, 4904: now + 600000 } });
    yes('one ended and one running: one is counted (' + JSON.stringify(r.json) + ')', r.status === 200 && r.json && r.json.silenced === 1);
    const hushed = (who, pid) => who.got.some((m) => m.t === 'hush' && m.profileId === pid && m.on === true);
    // The marker: the service sends every hush inside its /silenced answer,
    // before it answers, and a socket keeps its order, so a /say to the
    // room sent after that answer reaches each socket after any hush did.
    await ask('POST', '/say', { profileId: 0, name: 'Steward', text: 'MARK C' });
    const marked = (who) => who.got.some((m) => m.t === 'chat' && m.name === 'Steward' && m.text === 'MARK C');
    yes('the marker after the silences reaches both', await until(() => marked(ended) && marked(running), 3000));
    yes('the running silence hushes its person', hushed(running, 4904));
    yes('the ended one does not', !hushed(ended, 4903) && !hushed(running, 4903));

    // ---------------------------------------------------------- D, E and F --
    console.log('\nD, E and F. POST /say:');
    const e = await join(4905, 'Erandur');
    const f = await join(4906, 'Faendal');
    const said = (who, text) => who.got.filter((m) => m.t === 'chat' && m.name === 'Steward' && String(m.text).indexOf(text) === 0);
    const LONG = 'TO ERANDUR ' + 'y'.repeat(489);
    r = await ask('POST', '/say', { profileId: 4905, name: 'Steward', text: LONG });
    yes('a line to one person is taken (' + r.status + ')', r.status === 204, r.body);
    await until(() => said(e, 'TO ERANDUR').length > 0, 2000);
    await ask('POST', '/say', { profileId: 0, name: 'Steward', text: 'TO THE ROOM' });
    // The marker: the room's line is sent after the one to Erandur, so once
    // Faendal has it, a line to Erandur that reached Faendal is there too.
    await until(() => said(e, 'TO THE ROOM').length > 0 && said(f, 'TO THE ROOM').length > 0, 3000);
    const toE = said(e, 'TO ERANDUR');
    yes('D the person it names hears it', toE.length === 1);
    yes('D and nobody else does', said(f, 'TO ERANDUR').length === 0);
    yes('D a line to nobody in particular reaches both', said(e, 'TO THE ROOM').length === 1 && said(f, 'TO THE ROOM').length === 1);
    const m = toE[0] || {};
    yes('E it comes from nobody: from 0 and profileId 0 (' + m.from + ', ' + m.profileId + ')', m.from === 0 && m.profileId === 0);
    yes('F it is cut at 400 characters (' + String(m.text || '').length + ' of ' + LONG.length + ')', String(m.text || '').length === 400);

    // --------------------------------------------------------------- G --
    console.log('\nG. POST /speak, somebody of a world event (#10494):');
    const spoke = (who) => who.got.filter((x) => x.t === 'chat' && x.name === 'Old Vigilant');
    r = await ask('POST', '/speak', { actor: 0xff000123, name: 'Old Vigilant', lines: ['Two came back.', 'I am one.'], to: [4905] });
    yes('G it is taken (' + r.status + ')', r.status === 204, r.body);
    await until(() => spoke(e).length > 1, 2000);
    await ask('POST', '/say', { profileId: 0, name: 'Steward', text: 'AFTER THE SPEECH' });
    await until(() => said(f, 'AFTER THE SPEECH').length > 0, 3000);
    yes('G who is near enough gets every line, in their name', spoke(e).map((x) => x.text).join('|') === 'Two came back.|I am one.' && spoke(e).every((x) => x.actor === 0xff000123 && x.from === 0));
    yes('G the first carries what stands above the head', JSON.stringify(spoke(e)[0].heads) === '["Two came back.","I am one."]' && !spoke(e)[1].heads);
    yes('G and nobody else hears it', spoke(f).length === 0);
    r = await ask('POST', '/speak', { actor: 0, name: 'Old Vigilant', lines: ['x'], to: [4905] });
    yes('G nobody is no speaker (' + r.status + ')', r.status === 400);
  } catch (e) {
    yes('the harness ran to the end: ' + (e && e.stack || e), false, srvLog);
  } finally {
    for (const s of sockets) { try { s.close(); } catch (e) { } }
    // The folder goes once the service has exited, so nothing it still holds
    // open is in the way, and a folder that will not go is a failure.
    if (srv && srv.exitCode === null && srv.signalCode === null) {
      await new Promise((done) => { srv.once('exit', done); srv.kill(); });
    }
    try { fs.rmSync(dir, { recursive: true, force: true }); }
    catch (e) { yes('the temp folder is removed (' + (e.code || e.message) + ')', false); }
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})();
