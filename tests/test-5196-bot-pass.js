// test-5196-bot-pass.js
//
//     node .\tests\test-5196-bot-pass.js
//
// #5196. scripts/bot/Bot-Pass.js, the pass a dev deploy waits on, against a
// stand-in server: a process that prints what the engine prints as it loads
// a gamemode, and a stand-in for the engine's createBotClient that answers as
// the fork and the gamemode do. A new character comes with the race menu
// open and creation already open in its first packet (the thornswoodChargen
// property at stage appearance, and the plain clothes in its pack), because
// gamemode.js opens creation before the engine hands the character over
// (spawn.ts, __thornswoodChargen.created). A face then moves creation on to
// choosing, which comes as an UpdateProperty, and the character is written
// to the world. The race menu's close is never sent after a face: the engine
// closes the menu as it takes the face, so the gamemode's closeRaceMenu sends
// nothing (PartOne::SetRaceMenuOpen). After a restart the character comes
// as the world holds it.
//
// The voice service is the real voice/voice-server.js, run by the pass in a
// folder of its own on a port the system hands out, and the bot joins it
// with a join token from its /token (scripts/bot/relay.js). The stand-in
// gamemode collects the relay's commands from it as gamemode.js does
// (GET /commands?ack=1, POST /commands/ack) and answers over it (POST /say):
// it takes a join pass signed with the key in the copy's private/door.json
// for this server; puts a new character in the creation cellar and, on E
// at a hold's door there from beside it, marks that hold in its creation
// record (doorTown, #9614); ends creation on "/pick town <hold>" only once
// that door was opened (sent to that town's start spot, thornswoodChargen at stage done over the game
// connection, the welcome over the relay), and
// answers "/needs" with the needs line. Then the stables: E on their door
// writes the line at the door (Claim while nobody holds them) and sends the
// bot through it; /claim puts the claim in the copy's private/property.json
// and the deed and master key in the pack (SetInventory); /lock locks it
// in the engine, which tells the bot's game (isLocked, #9062), and the door
// offers Unlock; and after the restart the claim is still on disk and the
// engine still keeps the lock, so the door offers Unlock again and the
// engine does not take the bot through it. Everything about the
// stables, at the forge after them (shut to somebody with no trade, a
// hammer for Smith, open to a smith), at Valga Vinicia in Dead Man's Drink
// (her trade opens to somebody beside her, "Trading with Cook in Falkreath.
// Purse 250.", and not from across the room), and in Falkreath Jail (the Guard of
// Falkreath role in allowed.json, /office hold, the barracks and jail doors,
// the cell's line and its lock in private/law.json, kept over a restart),
// was first run against the whole of gamemode.js on
// tests/stand-in-server.js: the same door ids, lines and register.
//
// Then the same with each part broken, one at a time, and the pass has to
// FAIL on that step and name it:
//
//  - the gamemode does not load, or a different one loads;
//  - the bot part carries no voice service;
//  - the gamemode does not take the join pass; the home pick does not end
//    creation; /needs is not answered with the needs;
//  - the server holds logins for a join pass (not a bot pass copy);
//  - the character is not new; creation is not opened for it; the gamemode
//    takes it for a returning one; creation does not move on after a face;
//  - the stables' door offers no Claim, or does not open; /claim is not
//    taken; no deed, or no claim in the register; no master key with the
//    deed; the lock not in the register; the claim gone after the restart;
//    tables that no longer give both doors to the stables;
//  - the forge opens for somebody with no trade; Smith is not taken; the
//    forge stays shut to a smith with a hammer;
//  - the copy has no merchant ledger; the engine sends no trader in Dead
//    Man's Drink; the step up beside her does not land, so she is out of
//    reach;
//  - the guard's office is not taken; the door down into the jail does not
//    take the bot through; the cell door offers its guard nothing; a turn of
//    the cell not in the law register; the office, or the cell as the guard
//    left it, gone after the restart; tables that no longer give the cell
//    or the way in to Falkreath Jail;
//  - the server ends as a character starts in one of the other towns, or
//    sends it to another town's start;
//  - nothing is written to the world;
//  - after the restart the character comes back somewhere else, or nameless.
//
// Read only, apart from a temp folder it deletes. Nothing connects anywhere
// but loopback, on ports the system hands out.
'use strict';
const crypto = require('crypto');
const EventEmitter = require('events');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const botPass = require(path.join(ROOT, 'scripts', 'bot', 'Bot-Pass.js'));
const character = require(path.join(ROOT, 'scripts', 'bot', 'character.js'));
const relay = require(path.join(ROOT, 'scripts', 'bot', 'relay.js'));

let pass = 0, fail = 0;
// The passes run() made since the last check. A FAIL prints their lines
// under it, so a check that fails on a gate runner and not here says which
// step the pass stopped at and what it said there (#6050: on the Linux gate
// two checks failed with nothing to say why, and they pass on every run
// here, under Node 22 and 24 and four copies at once on a loaded machine).
let ran = [];
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else {
    fail++; console.log('FAIL  ' + what);
    for (const x of ran) {
      console.log('      the pass "' + x.name + '" said:');
      for (const l of (x.r && x.r.lines) || []) { console.log('        ' + (l.ok ? 'PASS  ' : 'FAIL  ') + l.step + ': ' + l.detail); }
    }
  }
  ran = [];
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-5196p-'));
process.on('exit', () => { fs.rmSync(TMP, { recursive: true, force: true }); });

const SPAWN = [133857, -61130, 14662];
// The creation cellar and its Whiterun door, as game/data/chargen.json has
// them and the copy's gamemode.js carries them (CHARGEN), with
// Thornswood-Content.esp at full index 6 of the stand-in's load order.
const CHARGEN_DATA = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'game', 'data', 'chargen.json'), 'utf8'));
const CELLAR = 0x06000000 + parseInt(CHARGEN_DATA.hall.desc.split(':')[0], 16);
// Each hold's door there, by its reference: the town's key and its place.
const CELLAR_DOORS = {};
for (const [key, d] of Object.entries(CHARGEN_DATA.hallDoors)) { CELLAR_DOORS[0x06000000 + parseInt(d.ref.split(':')[0], 16)] = { key, pos: d.pos }; }
const TOWNS = {};
for (const t of Object.values(CHARGEN_DATA.towns)) { TOWNS[t.key] = t; }
const OTHER_TOWNS = Object.keys(TOWNS).filter((k) => k !== 'whiterun');
// What each of them sends over the relay: its join pass, its home and /needs.
const TOWN_LINES = OTHER_TOWNS.map(() => ',/joinpass,/pick,/needs').join('');
const WHITERUN = [20000, -5000, -2000];

// A server folder: settings, a gamemode, an empty world, a run folder of its
// own (the server copy in server, the voice copy beside it in voice).
async function folder(name, settings) {
  const root = path.join(TMP, name, 'server');
  fs.mkdirSync(path.join(root, 'world', 'changeForms'), { recursive: true });
  fs.writeFileSync(path.join(root, 'gamemode.js'), '// the gamemode under test ' + name + '\n' +
    'const CHARGEN = ' + JSON.stringify({ hall: CHARGEN_DATA.hall, hallDoors: CHARGEN_DATA.hallDoors, towns: CHARGEN_DATA.towns }) + ';\n');
  // The tables beside the gamemode (#5191) that name the stables' doors.
  fs.mkdirSync(path.join(root, 'gamemode-tables'));
  fs.writeFileSync(path.join(root, 'gamemode-tables', 'BUILDING_BY_DOOR.json'), JSON.stringify(
    { '1a81e:Skyrim.esm': '165a0:Skyrim.esm', '16729:Skyrim.esm': '165a0:Skyrim.esm', 'd58de:Skyrim.esm': '165a0:Skyrim.esm',
      'ef443:Skyrim.esm': 'ef325:Skyrim.esm', 'ef3a2:Skyrim.esm': 'ef325:Skyrim.esm', 'ef43a:Skyrim.esm': 'ef325:Skyrim.esm',
      'ef3a1:Skyrim.esm': 'ef324:Skyrim.esm', 'ef434:Skyrim.esm': 'ef324:Skyrim.esm' }));
  fs.writeFileSync(path.join(root, 'gamemode-tables', 'BUILDING_NAME.json'), JSON.stringify({ '165a0:Skyrim.esm': 'Whiterun Stables' }));
  // And Falkreath Jail's (Build-JailTable.py): unlocked by default since #7102.
  fs.writeFileSync(path.join(root, 'gamemode-tables', 'JAIL_DOOR.json'), JSON.stringify({ 'ef434:Skyrim.esm': 'falkreath', 'ef3a1:Skyrim.esm': 'falkreath' }));
  // Dev's merchant ledger and its mark, which the agent copies in (BotPass.cs).
  fs.mkdirSync(path.join(root, 'private'), { recursive: true });
  fs.writeFileSync(path.join(root, 'private', 'merchant-ledger.json'), '{"version":1}');
  fs.writeFileSync(path.join(root, 'private', 'merchant-ledger.initialized'), '1');
  fs.writeFileSync(path.join(root, 'server-settings.json'), JSON.stringify(Object.assign({
    port: 7801, password: 'pw-' + name, thornswoodRequirePass: false, databaseName: 'world',
    // 0: the voice service binds a free port and says it, and the pass
    // writes it here before the server starts (#6050). A port taken from
    // freePort() and let go was taken by another socket in between.
    thornswoodVoicePort: 0, thornswoodServer: 'dev'
  }, settings || {})));
  return root;
}

function ask(port, method, route, body) {
  return new Promise((ok) => {
    const data = body === undefined ? '' : JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path: route, method, agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), connection: 'close' } }, (res) => {
      let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, text: t }));
    });
    req.on('error', () => ok({ status: 0, text: '' }));
    req.end(data);
  });
}

// gamemode.js's join pass block, readPass: the signature, the profile and
// the server, nothing more.
function passOk(raw, key, profileId, server) {
  const parts = String(raw || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'jp1') { return 'not a join pass'; }
  const want = crypto.createHmac('sha256', key).update('jp1.' + parts[1]).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (want !== parts[2]) { return 'a signature that does not check out'; }
  const o = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
  if (Number(o.p) !== profileId) { return 'a pass for profile ' + o.p; }
  if (String(o.s) !== server) { return 'a pass for the ' + o.s + ' server'; }
  if (!(Number(o.x) > Date.now())) { return 'an expired pass'; }
  return '';
}

// What the pass opens while the server is replacing it (#10942). Windows
// refuses to replace a file somebody has open, so the pass may open the law
// register only once the server has saved it and drawn the line at the cell,
// and the world's files only once the server has ended. The stand-in
// reads its own files with readFileSync; watched is the one now running.
let watched = null;
const readFileSync = fs.readFileSync;
fs.readFileSync = function (file) {
  const w = watched;
  if (w) {
    if (path.basename(String(file)) === 'law.json') { w.state.lawReads.push(w.state.saving ? 'while it was saved' : 'after'); }
    if (w.state.up && path.basename(path.dirname(String(file))) === 'changeForms') { w.state.worldReads++; }
  }
  return readFileSync.apply(fs, arguments);
};

// The stand-in. break_ names the one thing it gets wrong; shipsLocked, a
// cell door the plugins place locked (the engine reads it, #9062).
function standIn(root, break_, shipsLocked) {
  const state = { up: false, runs: 0, moved: false, commands: [], current: null, firstPress: -1, moves: [], jailAt: null, saving: false, lawReads: [], worldReads: 0 };
  // The property block's register and its door memory (property.ts save, here()).
  const register = path.join(root, 'private', 'property.json');
  const STABLES = '165a0:Skyrim.esm';
  function held() { try { return JSON.parse(fs.readFileSync(register, 'utf8')).claims[STABLES] || null; } catch (e) { return null; } }
  function hold(c) { fs.mkdirSync(path.dirname(register), { recursive: true }); fs.writeFileSync(register, JSON.stringify({ claims: { [STABLES]: c } })); }
  // The law register (property.ts saveLaw) and the roles the door read
  // (allowed.json, door.ts load): a guard holds the role and has taken the
  // office; a cell is as a guard left it, or as the game ships it (locked).
  const lawFile = path.join(root, 'private', 'law.json');
  const CELL = 'ef434:Skyrim.esm';
  function law() { try { return JSON.parse(readFileSync(lawFile, 'utf8')); } catch (e) { return { cells: {}, held: {} }; } }
  function setLaw(l) { fs.writeFileSync(lawFile, JSON.stringify(l)); }
  function roleOf(pid) {
    try { const o = JSON.parse(fs.readFileSync(path.join(root, 'private', 'allowed.json'), 'utf8')).offices[pid]; return !!(o && o.guard.indexOf('falkreath') !== -1); }
    catch (e) { return false; }
  }
  function isGuard(pid) { const h = law().held['guard:falkreath']; return roleOf(pid) && !!(h && h['p:' + pid] && h['p:' + pid].pid === pid); }
  const defaultCellLocked = shipsLocked === true;
  // The engine's own locks, kept in the world's change forms over a restart
  // (#9062): the stables' pair of doors is one lock, and the cell its own,
  // as the game ships it until a guard turns it.
  // Like the engine, the running server holds what it turned and writes it
  // only once it is asked to stop (stop.json, #9056, serverStop.ts): a
  // server ended by its process being killed loses it, as the real one
  // lost the cell's lock on 22 Dec.
  const locksFile = path.join(root, 'world', 'locks.json');
  let unwritten = {};
  function written() { try { return JSON.parse(fs.readFileSync(locksFile, 'utf8')); } catch (e) { return {}; } }
  function locks() { return Object.assign(written(), unwritten); }
  function setLock(k, on) { unwritten[k] = on; }
  function writeLocks() {
    fs.mkdirSync(path.dirname(locksFile), { recursive: true });
    fs.writeFileSync(locksFile, JSON.stringify(Object.assign(written(), unwritten)));
    unwritten = {};
  }
  function stablesLocked() { return locks().stables === true; }
  function cellLocked() { const l = locks(); return Object.prototype.hasOwnProperty.call(l, 'cell') ? l.cell === true : defaultCellLocked; }
  // The voice port, as the gamemode reads it: from server-settings.json once
  // the pass has written the port the voice service took (#6050).
  let vportRead = 0;
  function vport() {
    if (!vportRead) { vportRead = Number(JSON.parse(fs.readFileSync(path.join(root, 'server-settings.json'), 'utf8')).thornswoodVoicePort) || 0; }
    return vportRead;
  }
  // The gamemode's end of the relay: collect, acknowledge, run, answer.
  let polling = false;
  async function poll() {
    if (polling || !state.up) { return; }
    polling = true;
    try {
      const r = await ask(vport(), 'GET', '/commands?ack=1');
      let doc = null;
      try { doc = JSON.parse(r.text); } catch (e) { doc = null; }
      const list = doc && Array.isArray(doc.commands) ? doc.commands : [];
      if (list.length) { await ask(vport(), 'POST', '/commands/ack', { ids: list.map((c) => c.id) }); }
      for (const c of list) { await command(c); }
    } finally { polling = false; }
  }
  async function command(c) {
    state.commands.push(c.text.split(' ')[0]);
    const parts = c.text.split(/\s+/);
    const pid = Number(c.profileId);
    const cur = state.current;
    if (parts[0] === '/joinpass') {
      const key = JSON.parse(fs.readFileSync(path.join(root, 'private', 'door.json'), 'utf8')).passKey;
      const why = break_ === 'no pass' ? 'a signature that does not check out' : passOk(parts[1], key, pid, 'dev');
      child0.stdout.emit('data', why ? '[thornswood] join pass from profile ' + pid + ' not taken: ' + why + '\n'
                                     : '[thornswood] join pass for profile ' + pid + ', launcher bot pass\n');
      return;
    }
    if (parts[0] === '/pick' && parts[1] === 'town') {
      if (break_ === 'no home' || !cur || cur.stage() !== 'choosing' || !TOWNS[parts[2]]) {
        await ask(vport(), 'POST', '/say', { profileId: pid, text: 'No: there is no town called ' + parts[2] + '.' });
        return;
      }
      // character.ts: the town only for the cellar door opened (#9614).
      if (cur.doorTown() !== parts[2]) {
        await ask(vport(), 'POST', '/say', { profileId: pid, text: 'No: open the door of the hold you want to start in first.' });
        return;
      }
      if (break_ === 'windhelm ends it' && parts[2] === 'windhelm') { state.crash(); return; }
      cur.arrive(parts[2]);
      await ask(vport(), 'POST', '/say', { profileId: pid, text: 'Welcome to ' + TOWNS[parts[2]].hold + ', Safe Travels.' });
      return;
    }
    if (parts[0] === '/claim') {
      if (break_ === 'no claim' || !cur || !cur.atDoor()) {
        await ask(vport(), 'POST', '/say', { profileId: pid, text: 'Open the door of the building you mean first. That is how the server knows which one it is.' });
        return;
      }
      if (break_ !== 'no register') { hold({ by: pid, name: 'Bot' }); }
      const pack = [{ baseId: 0xf, count: 40 }];
      if (break_ !== 'no deed') { pack.push({ baseId: 0x2015493, count: 1, name: 'Deed to Whiterun Stables, Whiterun' }); }
      if (break_ !== 'no master') { pack.push({ baseId: 0x20154e0, count: 1, name: 'Master key to Whiterun Stables, no. 1' }); }
      cur.push({ t: 28, inventory: { entries: pack } });
      await ask(vport(), 'POST', '/say', { profileId: pid, text: 'You claim Whiterun Stables. The deed is in your pack.' });
      return;
    }
    if ((parts[0] === '/lock' || parts[0] === '/unlock') && parts[1] === 'ef434') {
      const on = parts[0] === '/lock';
      if (!cur || !cur.atCell() || !isGuard(pid)) { await ask(vport(), 'POST', '/say', { profileId: pid, text: 'A cell is a guard\'s to lock.' }); return; }
      // property.ts lockCell: the server's lock first, then the law register,
      // and the line at the door last. The save takes a while here.
      state.saving = true;
      if (break_ !== 'cell unturned') { setLock('cell', on); cur.lockNews(0xef434, on); }
      await new Promise((r) => setTimeout(r, 100));
      if (break_ !== 'cell unsaved') { const l = law(); l.cells[CELL] = on; setLaw(l); }
      state.saving = false;
      cur.cellLine();
      return;
    }
    // The front's crosshair at a door (property.ts lookedAtDoor): within the
    // lock key's reach (400) it notes the door and writes its line.
    if (parts[0] === '/doorlook' && parts[1] === 'ef434') {
      if (cur && cur.nearCell()) { cur.lookAt(0xef434); cur.cellLine(); }
      return;
    }
    // property.ts deeds: what this profile holds, from the register.
    if (parts[0] === '/deeds') {
      const c = held();
      await ask(vport(), 'POST', '/say', { profileId: pid, text: c && c.by === pid ? 'You hold Whiterun Stables, Whiterun. Go in at least once every 14 days.'
        : 'You hold nothing. Open the door of a building nobody holds and press the key the line under the crosshair names: it costs nothing.' });
      return;
    }
    if (parts[0] === '/office' && parts[1] === 'hold') {
      if (break_ === 'no office' || !roleOf(pid) || parts[2] !== 'guard' || parts[3] !== 'falkreath') {
        await ask(vport(), 'POST', '/say', { profileId: pid, text: 'Your account does not hold the Guard of Falkreath role in Discord.' });
        return;
      }
      // Taken without a word, as the Office page shows it (#10757); asked again, it says so.
      const l = law(), had = (l.held['guard:falkreath'] || {})['p:' + pid];
      if (had) { await ask(vport(), 'POST', '/say', { profileId: pid, text: 'This character holds Guard of Falkreath already.' }); return; }
      l.held['guard:falkreath'] = { ['p:' + pid]: { pid, name: 'Bot' } }; setLaw(l);
      return;
    }
    if (parts[0] === '/lock') {
      const c = held();
      if (!c || !cur || !cur.atDoor()) { await ask(vport(), 'POST', '/say', { profileId: pid, text: 'Open the door of the building you mean first.' }); return; }
      // property.ts lockBuilding: the engine locks the pair and tells each
      // half's listeners, the games that have that door's cell
      // (MpObjectReference::SendLockProperty, SendMessageToActorListeners):
      // a game outside hears of the outside door only.
      if (break_ !== 'lock unsaved') { setLock('stables', true); cur.lockNews(cur.inStables() ? 0x16729 : 0x1a81e, true); }
      cur.line();
      return;
    }
    if (parts[0] === '/pick' && parts[1] === 'profession') {
      const took = break_ !== 'no hammer' && parts[2] === 'smith' && parts[3] === 'platewright';
      if (took && cur) { cur.trade(); }
      await ask(vport(), 'POST', '/say', { profileId: pid, text: took ? 'You are handed a hammer. Keep it in your pack: the work needs it there.'
        : 'No: there is no such profession.' });
      return;
    }
    if (parts[0] === '/needs') {
      await ask(vport(), 'POST', '/say', { profileId: pid, text: break_ === 'no needs' ? 'That is not running on this server.'
        : 'Hunger 100% (full), Thirst 100% (quenched), Rest 100% (rested), Temp comfortable 50. The Body page on K says what sets each one.' });
    }
  }
  // Every message the stand-in sent a bot.
  const sent = [];
  // The running server, so the stand-in engine can print the gamemode's lines.
  let child0 = null;
  const blob = botPass.gitBlob(path.join(root, 'gamemode.js'));
  // Named as the engine names a form made on the server: its local id in hex
  // (FormDesc::FromFormId takes 0xff000000 off, ToString writes %x), so the
  // refrId it sends, 0xff000801, is 801.json (#4341).
  const formFile = path.join(root, 'world', 'changeForms', '801.json');

  function spawn() {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    state.runs++;
    child0 = child;
    if (state.runs === 2 && break_ === 'forgets') { fs.rmSync(register, { force: true }); }
    if (state.runs === 2 && break_ === 'jail forgets') { fs.rmSync(lawFile, { force: true }); }
    if (state.runs === 2 && break_ === 'cell forgets') { const l = written(); delete l.cell; fs.writeFileSync(locksFile, JSON.stringify(l)); }
    if (state.runs === 2 && break_ === 'lock forgets') { const l = written(); delete l.stables; fs.writeFileSync(locksFile, JSON.stringify(l)); }
    child.pid = 50000 + state.runs;
    const stopFile = path.join(root, 'data', 'stop.json');
    let ended = false;
    const end = (code, signal) => { if (ended) { return; } ended = true; clearInterval(poller); state.up = false; child.emit('exit', code, signal); };
    // serverStop.ts: stop.json naming this process ends it between two ticks,
    // 0 once every save is written, 1 when they could not all be.
    const asked = () => {
      let pid = null;
      try { pid = JSON.parse(fs.readFileSync(stopFile, 'utf8')).pid; } catch (e) { return; }
      if (pid !== child.pid || break_ === 'stop ignored') { return; }
      state.stopsAsked = (state.stopsAsked || 0) + 1;
      fs.rmSync(stopFile, { force: true });
      child.stdout.emit('data', '[thornswood] stopping (stop.json asked): no more ticks, writing every save first\n');
      if (break_ === 'saves unwritten') {
        unwritten = {};
        child.stderr.emit('data', '[thornswood] stop: the saves could not all be written after 3 ms: the disk is full; the process ends\n');
        setTimeout(() => end(1, null), 5);
        return;
      }
      writeLocks();
      child.stdout.emit('data', '[thornswood] stop: every save written in 3 ms (WritesCompleted, durable true); the process ends\n');
      setTimeout(() => end(0, null), 5);
    };
    const poller = setInterval(() => { asked(); if (!ended) { poll(); } }, 50);
    // Ending the process: what was not written yet is gone.
    // An access violation, as the dev server ended on 23 Dec (#10228).
    state.crash = () => { unwritten = {}; end(3221225477, null); };
    child.kill = () => { unwritten = {}; setTimeout(() => end(null, 'SIGTERM'), 5); };
    setTimeout(() => {
      child.stdout.emit('data', 'Using data dir \'data\'\n');
      if (break_ === 'no load') { child.stdout.emit('data', '[thornswood] gamemode did not load; the error is above\n'); return; }
      if (break_ === 'closed') {
        child.stdout.emit('data', '[thornswood] the NPCs did not start, so the server is closed to everybody until a load starts them: ' +
          'Saved merchant ledger manifest cannot be verified\n');
      }
      const said = break_ === 'other gamemode' ? 'f'.repeat(40) : blob;
      child.stdout.emit('data', 'gamemode.js is git blob ' + said + ', 40 bytes\r\n[thornswood] gamemode client scripts ab');
      child.stdout.emit('data', 'cd (3), the first load in this process\n');
      state.up = true;
    }, 5);
    return child;
  }

  const addon = {
    createBotClient(host, port, password) {
      const out = [];
      let actor = null;
      let open = true;
      // gamemode.js's chargen stage: 'appearance' from creation, 'choosing'
      // once a face lands in it.
      let stage = '';
      // The cellar door this character opened (character-creation.ts
      // activateInHall, doorTown), and where it stands in the cellar.
      let doorTown = '';
      let cellarAt = null;
      const settings = JSON.parse(fs.readFileSync(path.join(root, 'server-settings.json'), 'utf8'));
      if (!state.up) { out.push({ type: 'connectionFailed' }); }
      else if (password !== settings.password) { out.push({ type: 'connectionDenied', error: 'Invalid password' }); }
      else { out.push({ type: 'connectionAccepted' }); }
      // Where the character stands now: arriving moves it to the town.
      let at = SPAWN.slice();
      // The door last pressed, which /claim and /lock read back.
      let door = 0;
      // Where the engine holds the bot in the inn, as its moves land, and
      // the newest teleport's number, which a move has to echo.
      let innAt = null;
      let seq = 0;
      const VALGA = [-348.8, -99.9, 0];
      // Where it stands in the jail, once it is there, and the number of the
      // teleport that took it in, which a move has to echo.
      let jailAt = null;
      let jailSeq = 0;
      // The trade, which the forge's gate reads (the-benches.ts benchGate).
      let smith = false;
      let me = 0;
      const line = () => {
        const c = held();
        const x = !c ? (break_ === 'no line' ? '' : 'claim') : (stablesLocked() ? 'unlock' : 'lock');
        out.push({ type: 'message', message: { t: 7, idx: actor.idx, refrId: 0xff000801, propName: 'thornswoodDoorLine',
          dataDump: JSON.stringify({ at: Date.now(), x, n: x ? 'Whiterun Stables' : '', d: x ? ['16729', '1a81e', 'd58de'] : [], left: 60000 }) } });
      };
      // The line at the cell door (property.ts doorLine): its lock, to a
      // guard of the hold, and nothing to anybody else.
      const cellLine = () => {
        const x = isGuard(me) && break_ !== 'no cell line' ? (cellLocked() ? 'unlock' : 'lock') : '';
        out.push({ type: 'message', message: { t: 7, idx: actor.idx, refrId: 0xff000801, propName: 'thornswoodDoorLine',
          dataDump: JSON.stringify({ at: Date.now(), x, n: x ? 'the cell' : '', d: x ? ['ef434'] : [], left: 60000 }) } });
      };
      state.current = {
        atDoor: () => door !== 0,
        atCell: () => door === 0xef434,
        // Where it stands in the jail, as its moves land: the cell door is at
        // 1568, 223, -1.
        nearCell: () => !!jailAt && Math.hypot(jailAt[0] - 1568, jailAt[1] - 223, jailAt[2] + 1) <= 400,
        lookAt: (refrId) => { door = refrId; },
        // Whether the engine last sent it into the stables, through their
        // outside door, rather than out of them.
        inStables: () => door === 0x1a81e,
        cellLine,
        // The engine's isLocked to the game (SendLockProperty).
        lockNews: (refrId, on) => out.push({ type: 'message', message: { t: 7, idx: 77, refrId, propName: 'isLocked', dataDump: on ? 'true' : 'false' } }),
        trade: () => { smith = true; },
        push: (m) => out.push({ type: 'message', message: m }),
        line,
        stage: () => stage,
        doorTown: () => doorTown,
        arrive(town) {
          stage = 'done';
          // The engine sends it to the town's start spot (MpActor::Teleport).
          const start = TOWNS[break_ === 'riften for solitude' && town === 'solitude' ? 'riften' : town].start;
          out.push({ type: 'message', message: { t: 20, idx: actor.idx, pos: start.pos.slice(), rot: start.rot.slice(), teleportSeq: 1,
                                                worldOrCell: parseInt(start.desc, 16) } });
          state.started = (state.started || []).concat(town);
          at = WHITERUN.slice();
          let form = null;
          try { form = JSON.parse(readFileSync(formFile, 'utf8')); } catch (e) { form = null; }
          if (form) { form.position = at.slice(); fs.writeFileSync(formFile, JSON.stringify(form)); }
          out.push({ type: 'message', message: { t: 7, idx: actor.idx, refrId: 0xff000801, propName: 'thornswoodChargen',
                                                dataDump: JSON.stringify({ stage, at: 3 }) } });
        }
      };
      return {
        tick() { const got = out.splice(0); for (const e of got) { if (e.message) { sent.push(e.message); } } return got; },
        isConnected() { return true; },
        destroy() { },
        send(m) {
          if (m.t === 1) {
            const c = JSON.parse(m.contentJsonDump);
            if (c.customPacketType !== 'loginWithSkympIo') { return; }
            const pid = c.gameData.profileId;
            me = pid;
            // The engine's tick throws while it takes the login (ts/index.ts,
            // the tick's catch), and a flood of script warnings follows, as
            // the world loads (#6346): no character comes.
            // A throw the engine's custom packet handler caught and wrote out
            // whole (index.ts, console.error(e)), as the login's is: no "in
            // server.tick" line, a stack ending in the tick's own frame (#6346).
            if (break_ === 'login caught') {
              child0.stdout.emit('data', '[2026-11-16 00:28:42.100] [console] [error] Error: the spawn went wrong here\n' +
                '    at Spawn.listenerFn (C:\\skymp5-server\\dist_back\\skymp5-server.js:9:9)\n    at EventEmitter.emit (node:events:518:28)\n' +
                '    at C:\\skymp5-server\\ts\\index.ts:192:16\n    at runNextTicks (node:internal/process/task_queues:64:5)\n' +
                Array.from({ length: 90 }, () => '[console] [warning] Script \'CWThreatTriggerScript\' not found in the script storage\n').join(''));
              return;
            }
            if (break_ === 'tick throws') {
              child0.stdout.emit('data', '[2026-11-16 00:28:42.100] [console] [error] in server.tick:\n' +
                'Error: the login went wrong here\n    at PartOne::Login (C:\\skymp5-server\\x.cpp:1:1)\n' +
                '    at C:\\skymp5-server\\ts\\index.ts:192:16\n' +
                Array.from({ length: 90 }, () => '[console] [warning] Script \'CWThreatTriggerScript\' not found in the script storage\n').join(''));
              return;
            }
            let form = null;
            try { form = JSON.parse(readFileSync(formFile, 'utf8')); } catch (e) { form = null; }
            if (form && form.profileId === pid) {
              let pos = form.position.slice();
              if (break_ === 'moved') { pos[0] += 500; }
              let ap = JSON.parse(form.appearanceDump);
              if (break_ === 'nameless') { ap = null; }
              actor = { t: 33, idx: 5, isMe: true, transform: { pos, rot: [0, 0, 90], worldOrCell: 0x3c },
                        appearance: ap, props: {} };
              // Back where the world saved it: beside the cell door, when the
              // first one stepped there (the stand-in keeps no other place).
              jailAt = state.jailAt ? state.jailAt.slice() : null;
            } else {
              // spawn.ts: the gamemode's created() runs before the owner gets
              // anything, so the first packet carries creation and the clothes.
              stage = break_ === 'no creation' ? '' : break_ === 'returning' ? 'done' : 'appearance';
              if (break_ === 'no creation') {
                child0.stdout.emit('data', '[thornswood] chargen ff000801 profile 5 already has a character and is carrying nothing, not in the hall, no face, so creation is skipped for them\n');
              }
              const custom = stage ? [{ propName: 'thornswoodChargen', propValueJsonDump: JSON.stringify({ stage, at: 1 }) }] : [];
              // A new character starts in the creation cellar (#9614),
              // unless this run breaks that.
              cellarAt = CHARGEN_DATA.hall.pos.slice();
              const startCell = break_ === 'not in cellar' ? 0x3c : CELLAR;
              actor = { t: 33, idx: 4, isMe: true, transform: { pos: break_ === 'not in cellar' ? SPAWN.slice() : cellarAt.slice(), rot: [0, 0, 0], worldOrCell: startCell },
                        props: Object.assign(break_ === 'not new' ? {} : { isRaceMenuOpen: true },
                          { inventory: { entries: [{ baseId: 0x12eb7, count: 1, worn: true }, { baseId: 0xf, count: 40 }] } }),
                        customPropsJsonDumps: custom };
            }
            out.push({ type: 'message', message: actor });
            return;
          }
          // The engine takes one face per race menu, stores it and closes
          // the menu itself; the gamemode moves creation on when the face
          // lands in it. No race menu message is sent either way.
          // A step in the cellar, as the engine takes it.
          if (m.t === 2 && actor && m.idx === actor.idx && m.data && m.data.worldOrCell === CELLAR && Array.isArray(m.data.pos)) {
            cellarAt = m.data.pos.slice();
            return;
          }
          // E on a hold's door in the cellar, from within 240 of it, while
          // choosing: the creation record names that hold.
          if (m.t === 6 && actor && m.data && m.data.caster === 0x14 && CELLAR_DOORS[m.data.target]) {
            const hold = CELLAR_DOORS[m.data.target];
            if (break_ !== 'no door' && stage === 'choosing' && cellarAt &&
                Math.hypot(cellarAt[0] - hold.pos[0], cellarAt[1] - hold.pos[1], cellarAt[2] - hold.pos[2]) <= 240) {
              doorTown = hold.key;
              out.push({ type: 'message', message: { t: 7, idx: actor.idx, refrId: 0xff000801, propName: 'thornswoodChargen',
                                                    dataDump: JSON.stringify({ stage, at: 2, doorTown, doorChoice: 1 }) } });
            }
            return;
          }
          // E on a stables door: the line at it, then through it.
          if (m.t === 6 && actor && m.data && m.data.caster === 0x14 && (m.data.target === 0x1a81e || m.data.target === 0x16729)) {
            if (state.firstPress < 0) { state.firstPress = sent.length; }
            // The engine refuses a press on a locked door before onActivate,
            // and tells the game it is locked; the inside half is latched,
            // so it goes through (#9062, LockLetsPress).
            if (stablesLocked() && m.data.target === 0x1a81e) {
              if (break_ !== 'lock unsaid') { out.push({ type: 'message', message: { t: 7, idx: 77, refrId: 0x1a81e, propName: 'isLocked', dataDump: 'true' } }); }
              return;
            }
            door = m.data.target;
            line();
            if (break_ !== 'shut') {
              out.push({ type: 'message', message: { t: 20, idx: actor.idx, pos: [0, 0, 0], rot: [0, 0, 0], teleportSeq: 1,
                worldOrCell: door === 0x1a81e ? 0x165a0 : 0x3c } });
            }
            return;
          }
          // The inn: its door in, with Valga sent (an actor of a plugin, its
          // id above 2^32); a move that echoes the teleport; E on her, a
          // trade within 400 units; its door out.
          if (m.t === 6 && actor && m.data && m.data.target === 0x17762) {
            door = m.data.target;
            seq = 7;
            // The inn's door, across the room from her.
            innAt = [-1200, 300, 0];
            if (break_ !== 'no trader') {
              out.push({ type: 'message', message: { t: 33, idx: 9, isMe: false, refrId: 0x3a198 + 0x100000000, baseId: 0x13655,
                transform: { pos: VALGA.slice(), rot: [0, 0, 98], worldOrCell: 0x3a184 } } });
            }
            out.push({ type: 'message', message: { t: 20, idx: actor.idx, pos: innAt.slice(), rot: [0, 0, 0], teleportSeq: seq, worldOrCell: 0x3a184 } });
            return;
          }
          if (m.t === 2 && actor && m.idx === actor.idx && innAt && m.data && m.data.teleportSeq === seq && m.data.worldOrCell === 0x3a184) {
            state.moves.push(m.data);
            if (break_ !== 'no step') { innAt = m.data.pos.slice(); }
            return;
          }
          if (m.t === 6 && actor && m.data && m.data.target === 0x3a198) {
            const near = innAt && Math.hypot(innAt[0] - VALGA[0], innAt[1] - VALGA[1], innAt[2] - VALGA[2]) <= 400;
            ask(vport(), 'POST', '/say', { profileId: me, text: near ? 'Trading with Cook in Falkreath. Purse 250.' : 'You are not close enough to trade.' });
            return;
          }
          if (m.t === 6 && actor && m.data && m.data.target === 0x3a196) {
            innAt = null;
            out.push({ type: 'message', message: { t: 20, idx: actor.idx, pos: [0, 0, 0], rot: [0, 0, 0], teleportSeq: ++seq, worldOrCell: 0x3c } });
            return;
          }
          // E on a door of Falkreath Barracks or its jail: through it, to
          // where its other half stands (doors.json, to); E on the cell
          // door opens it where it stands, with the line at it.
          const JAIL_TO = { 0xef443: 0xef325, 0xef3a1: 0xef324, 0xef43a: 0xef325, 0xef3a2: 0x3c };
          if (m.t === 6 && actor && m.data && m.data.caster === 0x14 && (JAIL_TO[m.data.target] || m.data.target === 0xef434)) {
            // The cell door, locked: refused before onActivate (#9062).
            if (m.data.target === 0xef434 && cellLocked()) {
              out.push({ type: 'message', message: { t: 7, idx: 77, refrId: 0xef434, propName: 'isLocked', dataDump: 'true' } });
              return;
            }
            door = m.data.target;
            if (door === 0xef434) { cellLine(); return; }
            if (!(break_ === 'barred' && door === 0xef3a1)) {
              // Down into the jail it comes out at the door up, and the
              // engine sends it the cell door with its lock, when it has one.
              jailAt = door === 0xef3a1 ? [1566.4, -569.4, 0] : null;
              jailSeq = door === 0xef3a1 ? ++seq : jailSeq;
              out.push({ type: 'message', message: { t: 20, idx: actor.idx, pos: jailAt ? jailAt.slice() : [0, 0, 0], rot: [0, 0, 0],
                teleportSeq: door === 0xef3a1 ? jailSeq : 1, worldOrCell: JAIL_TO[door] } });
              if (door === 0xef3a1) {
                const l = locks();
                const has = Object.prototype.hasOwnProperty.call(l, 'cell') || defaultCellLocked;
                out.push({ type: 'message', message: { t: 33, idx: 78, refrId: 0xef434, baseId: 0xec563, isMe: false,
                  transform: { pos: [1568.1, 223.4, -1], rot: [0, 0, 0], worldOrCell: 0xef324 }, props: has ? { isLocked: cellLocked() } : {} } });
              }
            }
            return;
          }
          // A step in the jail, echoing the teleport that took it in.
          if (m.t === 2 && actor && m.idx === actor.idx && jailAt && m.data && m.data.teleportSeq === jailSeq && m.data.worldOrCell === 0xef324) {
            if (break_ !== 'no jail step') { jailAt = m.data.pos.slice(); state.jailAt = jailAt.slice(); }
            return;
          }
          // E on the forge: the bench gate, then the bench.
          if (m.t === 6 && actor && m.data && m.data.target === 0xd6987) {
            // 'open to all': the gate says no, and the bench opens anyway.
            if (!smith) { ask(vport(), 'POST', '/say', { profileId: me, text: 'You have not chosen a profession yet, so there is nothing you can make here. Press K and choose one.' }); }
            if ((smith || break_ === 'open to all') && break_ !== 'stays shut') { out.push({ type: 'message', message: { t: 21, target: 0xd6987 } }); }
            return;
          }
          if (m.t === 4 && actor && open && m.idx === actor.idx) {
            open = false;
            if (break_ !== 'not saved') {
              fs.writeFileSync(formFile, JSON.stringify({ profileId: actor ? lastPid(m) : 0, position: at.map((x) => x + 0.25),
                                                          appearanceDump: JSON.stringify(m.data) }));
            }
            if (stage !== 'appearance' || break_ === 'stays') { return; }
            stage = 'choosing';
            out.push({ type: 'message', message: { t: 7, idx: actor.idx, refrId: 0xff000801, propName: 'thornswoodChargen',
                                                  dataDump: JSON.stringify({ stage, at: 2 }) } });
          }
        }
      };
    }
  };
  // The profile is in the name the bot sends ("Bot Pass <id>").
  function lastPid(m) { return Number(String(m.data.name).replace('Bot Pass ', '')); }
  return { spawn, addon, state, sent };
}

// The voice files the bot part carries, as merge-release.yml puts them in.
const VOICE = path.join(ROOT, 'voice');
// The voice service's start is a process coming up, as slow as the runner
// is busy: a gate share's 4 cores at 100% once took it past the 4 s step
// clock these cases use for what they break (the queue run of 22 Dec,
// 06:50 UTC). Its wait ends at its listening line; this only bounds a hang.
const VOICE_MS = 60000;
const NO_VOICE = path.join(TMP, 'a bot part with no voice');
fs.mkdirSync(NO_VOICE);

async function run(name, break_, settings) {
  const root = await folder(name, settings);
  const s = standIn(root, break_);
  const said = [];
  watched = s;
  const r = await botPass.pass({ root, spawn: s.spawn, addon: s.addon, loadMs: 2000, stepMs: 4000, voiceMs: VOICE_MS, log: (l) => said.push(l),
                                 voiceFrom: break_ === 'no voice' ? NO_VOICE : VOICE });
  watched = null;
  const one = { name, r, s, said, root, voiceDir: path.join(path.dirname(root), 'voice') };
  ran.push(one);
  return one;
}

// Whether anything still answers on the copy's voice port.
async function voiceUp(root) {
  const port = JSON.parse(fs.readFileSync(path.join(root, 'server-settings.json'), 'utf8')).thornswoodVoicePort;
  return (await ask(port, 'GET', '/health')).status !== 0;
}

function failedAt(r, step) {
  const bad = r.lines.filter((l) => !l.ok);
  return !r.ok && bad.length === 1 && bad[0].step === step;
}

(async () => {
  // ------------------------------------------------------------------ whole
  // #11233. Observe the actual waits on every connection, including the
  // restart and the other towns. A listening port is not yet a joined bot.
  const until = relay.Relay.prototype.until;
  const joins = [], replies = [];
  let good;
  try {
    relay.Relay.prototype.until = function (test, ms, what) {
      (this.welcome ? replies : joins).push(ms);
      return until.call(this, test, ms, what);
    };
    good = await run('good');
  } finally { relay.Relay.prototype.until = until; }
  yes('the first, restarted and town bots use the voice clock through welcome (' + joins.join(', ') + ')',
    joins.length === 2 + OTHER_TOWNS.length && joins.every((ms) => ms === VOICE_MS));
  yes('gameplay replies still use the short step clock',
    replies.length > 0 && replies.every((ms) => ms === 4000));
  yes('a good server passes the whole pass', good.r.ok === true);
  // Both runs asked to stop by stop.json naming their own process (#9056):
  // the restart's, and the pass's end. A run whose process was killed would
  // have lost the cell lock turned just before, and kept would fail.
  yes('  and both of its server runs were asked to stop by stop.json, as the box asks, not ended (' + (good.s.state.stopsAsked || 0) + ')',
    good.s.state.stopsAsked === 2);
  yes('every step is a line: loads, login, relay, new, face, home, needs, claim, keys, stations, merchants, jail, saved, restart, loads back, kept, towns',
    good.r.lines.map((l) => l.step).join(',') === 'loads,login,relay,new,face,home,needs,claim,keys,stations,merchants,jail,saved,restart,loads back,kept,towns');
  yes('  and the merchants line says what the trader said', /Trading with Cook in Falkreath\. Purse 250\./.test((good.r.lines.find((l) => l.step === 'merchants') || {}).detail || ''));
  if (!good.r.ok) { console.log(JSON.stringify(good.r.lines, null, 1)); }
  yes('the relay carried the join pass, the home pick, /needs, /claim, /lock, the trade, the office asked for twice, the look at the cell and its three turns, ' +
      'then the second join pass, the look at the cell and /deeds, then a join pass, a home and /needs for each other town, in that order',
    good.s.state.commands.join(',') === '/joinpass,/pick,/needs,/claim,/lock,/pick,/office,/office,/doorlook,/lock,/unlock,/lock,/joinpass,/doorlook,/deeds' + TOWN_LINES);
  yes('  and a character started in every town the creation data has, Windhelm among them (#10230): ' + (good.s.state.started || []).join(', '),
    OTHER_TOWNS.indexOf('windhelm') >= 0 && (good.s.state.started || []).slice().sort().join(',') === Object.keys(TOWNS).sort().join(','));
  yes('  and the copy\'s allowed.json gives the bot\'s profile alone the Guard of Falkreath role, the door watching only',
    (() => { const a = JSON.parse(fs.readFileSync(path.join(good.root, 'private', 'allowed.json'), 'utf8'));
      return a.enforce === false && JSON.stringify(a.profiles) === JSON.stringify([good.r.profileId]) &&
        JSON.stringify(a.offices) === JSON.stringify({ [good.r.profileId]: { guard: ['falkreath'] } }); })());
  yes('  and the pass opened the law register once a turn, each after the server had saved it (#10942): ' + good.s.state.lawReads.join(', '),
    good.s.state.lawReads.join(',') === 'after,after,after');
  yes('  and none of the world\'s files while the server ran: ' + good.s.state.worldReads, good.s.state.worldReads === 0);
  yes('  and the law register holds the cell as the guard left it, locked', botPass.cellOn(good.root, {}) === true);
  yes('  and the kept line says the office and the cell came back with the claim',
    /cell door still offers its guard Unlock.*says it holds Whiterun Stables.*the office, the cell as it was left, the claim and its lock came back/.test((good.r.lines.find((l) => l.step === 'kept') || {}).detail || ''));
  yes('  and the claim is in the register the copy keeps on disk, and the lock in the engine\'s world',
    JSON.stringify(botPass.claimOn(good.root, {}, '165a0:Skyrim.esm')) === JSON.stringify({ by: good.r.profileId, name: 'Bot' }) &&
    JSON.parse(fs.readFileSync(path.join(good.root, 'world', 'locks.json'), 'utf8')).stables === true);
  yes('  and the claim line says what the gamemode said, and the kept line that the lock came back',
    /You claim Whiterun Stables/.test((good.r.lines.find((l) => l.step === 'claim') || {}).detail || '') &&
    /claim and its lock came back/.test((good.r.lines.find((l) => l.step === 'kept') || {}).detail || ''));
  yes('  and the home line says what the gamemode said back over it',
    /Welcome to Whiterun Hold/.test((good.r.lines.find((l) => l.step === 'home') || {}).detail || ''));
  yes('the voice service ran from its own folder beside the copy, with its log there',
    relay.VOICE_FILES.every((n) => fs.existsSync(path.join(good.voiceDir, n))) && /\[voice\] listening on 127\.0\.0\.1:/.test(fs.readFileSync(path.join(good.voiceDir, 'bot-pass-voice.log'), 'utf8')));
  yes('  and it is stopped at the end, with its site', !(await voiceUp(good.root)));
  yes('the copy\'s join pass key is its own, in its private folder',
    /^[0-9a-f]{64}$/.test(JSON.parse(fs.readFileSync(path.join(good.root, 'private', 'door.json'), 'utf8')).passKey));
  yes('the character came back where the home put it', good.r.ok && /came back where it was saved/.test((good.r.lines.find((l) => l.step === 'loads back') || {}).detail || ''));
  yes('the server was started twice (once, then after the restart)', good.s.state.runs === 2);
  yes('the server is stopped at the end', good.s.state.up === false);
  yes('the result names the gamemode\'s git blob', good.r.blob === botPass.gitBlob(path.join(good.root, 'gamemode.js')));
  yes('the server\'s output went to bot-pass-server.log', /gamemode client scripts abcd/.test(fs.readFileSync(path.join(good.root, 'bot-pass-server.log'), 'utf8')));
  yes('a line split across two reads is read whole', good.r.tail.some((l) => l === '[thornswood] gamemode client scripts abcd (3), the first load in this process'));
  yes('the git blob is git\'s (blob <size>\\0<bytes>)',
    botPass.gitBlob(path.join(good.root, 'gamemode.js')) ===
    crypto.createHash('sha1').update('blob ' + fs.statSync(path.join(good.root, 'gamemode.js')).size + '\0' + fs.readFileSync(path.join(good.root, 'gamemode.js'), 'utf8')).digest('hex'));
  yes('the face is a Nord with the engine\'s 19 morphs and 4 presets',
    (() => { const f = botPass.face('X'); return f.raceId === 0x13746 && f.options.length === 19 && f.presets.length === 4 && f.name === 'X'; })());

  // ------------------------------------- where a pass that runs on got to
  // The pass says each step as it starts, before it waits on it, so the
  // last line of bot-pass.log names the wait a pass that never ends is in.
  const order = ['loading the engine', 'the server started; it has 2 s', 'PASS  loads', 'a bot connects to port 7801',
    'PASS  login', 'the bot sends a face', 'PASS  face', 'the bot presses E on the stables\' outside door', 'the bot presses Claim',
    'PASS  claim', 'the bot presses E on the stables\' inside door', 'the bot presses Lock', 'PASS  keys', 'the bot presses E on the forge, d6987, with no trade',
    'the bot picks Smith, Platewright', 'the bot presses E on the forge again', 'PASS  stations',
    'the bot presses E on the door of Dead Man\'s Drink, 17762', 'the bot steps up beside the trader, at -249,-100,0',
    'the bot presses E on the trader, 3a198', 'the bot presses E on the inn\'s door out, 3a196', 'PASS  merchants',
    'the bot takes the office its role gives, Guard of Falkreath', 'the bot presses E on the barracks\' outside door, ef443',
    'the bot presses E on the door down into the jail, ef3a1', 'the bot steps up beside the cell door, at 1568,150,0',
    'the bot looks at the cell door, ef434', 'the bot presses lock at the cell',
    'the bot presses unlock at the cell', 'PASS  jail', 'the server is stopped', 'PASS  saved',
    'the server started again', 'PASS  restart', 'a second bot connects', 'PASS  loads back',
    'the bot looks at the cell door, ef434', 'the bot presses E on the door up out of the jail, ef43a', 'the bot presses E on the barracks\' door out, ef3a2',
    'the bot presses E on the stables\' outside door, 1a81e', 'the bot asks what it holds', 'PASS  kept', 'the pass ends'];
  // Each looked for after the one before it: a door pressed twice is two lines.
  let from = 0;
  const at = order.map((o) => { const i = good.said.findIndex((l, j) => j >= from && l.startsWith(o)); from = i + 1; return i; });
  yes('the pass says each step as it starts, in order, before its PASS line', at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])));
  {
    const cp = require('child_process');
    const root = await folder('mainlog', { thornswoodRequirePass: true });
    const out = path.join(TMP, 'mainlog-run', 'result.json');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const ran = cp.spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'bot', 'Bot-Pass.js'), '--root', root, '--out', out], { encoding: 'utf8' });
    const logAt = path.join(path.dirname(out), 'bot-pass.log');
    const text = fs.existsSync(logAt) ? fs.readFileSync(logAt, 'utf8') : '';
    yes('run as the task runs it, the pass writes bot-pass.log beside its result as it goes, each line timed',
      ran.status === 1 && fs.existsSync(out) && /^\d{4}-\d\d-\d\dT[\d:.]+Z  the bot pass starts in /.test(text) &&
      /FAIL  loads: .*not a bot pass copy/.test(text) && /BOT PASS FAILED\n$/.test(text));
  }

  // ------------------------------------------------------------- broken
  yes('the gamemode does not load: FAIL on loads', failedAt((await run('noload', 'no load')).r, 'loads'));
  const closed = await run('closed', 'closed');
  yes('the gamemode closes the server because its NPCs did not start: FAIL on loads, with the reason, before a bot joins',
    failedAt(closed.r, 'loads') && /closed the server: the NPCs did not start.*merchant ledger manifest/.test(closed.r.lines[0].detail) &&
    closed.r.lines.length === 1);
  const novoice = await run('novoice', 'no voice');
  yes('a bot part with no voice service: FAIL on loads, before the server is started, saying so',
    failedAt(novoice.r, 'loads') && novoice.s.state.runs === 0 && /carries no voice service/.test(novoice.r.lines[0].detail));
  // Drop the real welcome on one socket. Once it has arrived we can
  // expire the wait without holding up the test or racing a busy runner.
  let silent;
  try {
    relay.Relay.prototype.until = async function (test, ms, what) {
      let dropped = false;
      const receive = this.ws.onmessage;
      this.ws.onmessage = (ev) => {
        if (JSON.parse(String(ev.data)).t === 'welcome') { dropped = true; return; }
        receive(ev);
      };
      await until.call(this, () => dropped, ms, 'the test socket to receive its welcome');
      return until.call(this, test, 0, what);
    };
    silent = await run('silent');
  } finally { relay.Relay.prototype.until = until; }
  yes('a missing welcome fails at relay before a join pass and the voice service stops',
    failedAt(silent.r, 'relay') && /welcome from the voice service/.test(silent.r.lines.find((l) => !l.ok).detail) &&
    !silent.s.state.commands.length && !(await voiceUp(silent.root)));
  const nopass = await run('nopass', 'no pass');
  yes('the gamemode does not take the join pass: FAIL on relay, with what it said',
    failedAt(nopass.r, 'relay') && /The gamemode said: \[thornswood\] join pass from profile \d+ not taken: a signature/.test(nopass.r.lines.find((l) => !l.ok).detail));
  const nohome = await run('nohome', 'no home');
  yes('the home pick does not end creation: FAIL on home, with what came back over the relay',
    failedAt(nohome.r, 'home') && /Over the relay it was told: No: there is no town/.test(nohome.r.lines.find((l) => !l.ok).detail));
  const nodoor = await run('nodoor', 'no door');
  yes('the cellar door does not mark the home: FAIL on home, saying what it waited for',
    failedAt(nodoor.r, 'home') && /the whiterun door marking that hold in the creation record/.test(nodoor.r.lines.find((l) => !l.ok).detail));
  const outside = await run('outside', 'not in cellar');
  yes('a new character not started in the creation cellar: FAIL on home, naming where it stood',
    failedAt(outside.r, 'home') && /not in the creation cellar/.test(outside.r.lines.find((l) => !l.ok).detail));
  const noneeds = await run('noneeds', 'no needs');
  yes('/needs is not answered with the needs: FAIL on needs, with what came back',
    failedAt(noneeds.r, 'needs') && /That is not running on this server/.test(noneeds.r.lines.find((l) => !l.ok).detail));
  yes('a failed pass stops its voice service too', !(await voiceUp(noneeds.root)) && !(await voiceUp(nopass.root)));
  const other = await run('other', 'other gamemode');
  yes('another gamemode loads: FAIL on loads, naming both blobs',
    failedAt(other.r, 'loads') && /a different gamemode loaded, git blob f{40}, not [0-9a-f]{40}/.test(other.r.lines[0].detail));
  const held = await run('held', null, { thornswoodRequirePass: true });
  yes('a server that holds logins for a pass is refused before it is started',
    failedAt(held.r, 'loads') && held.s.state.runs === 0 && /not a bot pass copy/.test(held.r.lines[0].detail));
  const unset = await run('unset', null, { thornswoodRequirePass: undefined });
  yes('a server that does not say it holds no pass is refused too', failedAt(unset.r, 'loads') && unset.s.state.runs === 0);
  const threw = await run('threw', 'tick throws');
  yes('the server\'s tick throws as it takes the login: FAIL on login, carrying what it threw though the last lines are warnings (#6346)',
    failedAt(threw.r, 'login') && /The server threw: Error: the login went wrong here at PartOne::Login .* at C:.*index\.ts:192:16/.test(threw.r.lines.find((l) => !l.ok).detail) &&
    !threw.r.tail.some((l) => /in server\.tick/.test(l)));
  const caught = await run('caught', 'login caught');
  const caughtLine = (caught.r.lines.find((l) => !l.ok) || {}).detail || '';
  yes('a throw caught inside the tick as it takes the login: FAIL on login, carrying its message and first frames, once (#6346)',
    failedAt(caught.r, 'login') && /The server threw: Error: the spawn went wrong here at Spawn\.listenerFn .* at EventEmitter\.emit/.test(caughtLine) &&
    (caughtLine.match(/the spawn went wrong/g) || []).length === 1);
  yes('  and a FAIL with no throw in its step says nothing of one', nopass.r.lines.every((l) => !/server threw/.test(l.detail)));
  yes('not new: FAIL on new', failedAt((await run('notnew', 'not new')).r, 'new'));
  const stays = await run('stays', 'stays');
  yes('creation does not move on after the face: FAIL on face, saying what it waited for',
    failedAt(stays.r, 'face') && /creation moving on to choosing/.test(stays.r.lines.find((l) => !l.ok).detail));
  const nocreate = await run('nocreate', 'no creation');
  yes('creation is not opened for it: FAIL on new, saying so',
    failedAt(nocreate.r, 'new') && /no creation stage/.test(nocreate.r.lines.find((l) => !l.ok).detail));
  yes('  and the FAIL carries what the gamemode said about creating it',
    /The gamemode said: \[thornswood\] chargen ff000801 profile 5 .*not in the hall/.test(nocreate.r.lines.find((l) => !l.ok).detail));
  yes('  and a PASS line carries none of it', nocreate.r.lines.filter((l) => l.ok).every((l) => !/gamemode said/.test(l.detail)));
  const returning = await run('returning', 'returning');
  yes('taken for a returning character: FAIL on new, saying so',
    failedAt(returning.r, 'new') && /at stage done, not appearance/.test(returning.r.lines.find((l) => !l.ok).detail));
  yes('  and a FAIL where the gamemode said nothing says that',
    /The gamemode said nothing about creating it/.test(returning.r && returning.r.lines.find((l) => !l.ok).detail || ''));

  const unsaved = await run('unsaved', 'not saved');
  yes('nothing written to the world: FAIL on saved', failedAt(unsaved.r, 'saved') && /holds no character/.test(unsaved.r.lines.find((l) => !l.ok).detail));
  const moved = await run('moved', 'moved');
  yes('back somewhere else: FAIL on loads back, with both places', failedAt(moved.r, 'loads back') && /stands at/.test(moved.r.lines.find((l) => !l.ok).detail));
  const nameless = await run('nameless', 'nameless');
  yes('back with no name: FAIL on loads back', failedAt(nameless.r, 'loads back') && /its name is/.test(nameless.r.lines.find((l) => !l.ok).detail));
  // ------------------------------------------------------- the stables
  const noline = await run('noline', 'no line');
  yes('the door offers no Claim to a building nobody holds: FAIL on claim, with what it offered',
    failedAt(noline.r, 'claim') && /offers "" at "", not claim at Whiterun Stables/.test(noline.r.lines.find((l) => !l.ok).detail));
  const shut = await run('shut', 'shut');
  yes('the door does not open and take the bot through: FAIL on claim, saying so',
    failedAt(shut.r, 'claim') && /the door opening and taking it through/.test(shut.r.lines.find((l) => !l.ok).detail));
  const noclaim = await run('noclaim', 'no claim');
  yes('/claim is not taken: FAIL on claim, with what came back over the relay',
    failedAt(noclaim.r, 'claim') && /Over the relay it was told: Open the door/.test(noclaim.r.lines.find((l) => !l.ok).detail));
  yes('  and a FAIL there says the gamemode said nothing about the stables when it did not',
    /The gamemode said nothing about the stables/.test(noclaim.r.lines.find((l) => !l.ok).detail));
  yes('no deed in the pack: FAIL on claim', failedAt((await run('nodeed', 'no deed')).r, 'claim'));
  const noreg = await run('noreg', 'no register');
  yes('the claim not in the register on disk: FAIL on claim, naming the file',
    failedAt(noreg.r, 'claim') && /property\.json/.test(noreg.r.lines.find((l) => !l.ok).detail));
  const nomaster = await run('nomaster', 'no master');
  yes('no master key with the deed: FAIL on keys, with what the pack holds',
    failedAt(nomaster.r, 'keys') && /no master key came with the deed: its pack holds \["Deed to Whiterun Stables, Whiterun"\]/.test(nomaster.r.lines.find((l) => !l.ok).detail));
  const unlocked = await run('unlocked', 'lock unsaved');
  yes('the engine does not lock the door: FAIL on keys', failedAt(unlocked.r, 'keys') && /engine telling its game the stables' outside door is locked/.test(unlocked.r.lines.find((l) => !l.ok).detail));
  const unwritten = await run('unwritten', 'saves unwritten');
  yes('a server that cannot write its saves when asked to stop: FAIL on restart, with its exit code and what it said',
    failedAt(unwritten.r, 'restart') && /ended with \{"code":1,"signal":null\}, not 0 with every save written: .*the saves could not all be written after 3 ms: the disk is full/.test(unwritten.r.lines.find((l) => !l.ok).detail));
  const ignored = await run('ignored', 'stop ignored');
  yes('a server that does not stop when asked: FAIL on restart, saying it was ended and what it held was lost',
    failedAt(ignored.r, 'restart') && /did not end within 4 s of being asked to stop by .*stop\.json, so it was ended, and the saves it held were lost/.test(ignored.r.lines.find((l) => !l.ok).detail));
  const lockforgets = await run('lockforgets', 'lock forgets');
  yes('the lock gone after the restart: FAIL on kept, saying the door opened',
    failedAt(lockforgets.r, 'kept') && /the stables' door opened, or the engine said it is unlocked, so its lock was lost/.test(lockforgets.r.lines.find((l) => !l.ok).detail));
  const lockunsaid = await run('lockunsaid', 'lock unsaid');
  yes('the engine refusing the locked door without saying so: FAIL on kept, naming the wait',
    failedAt(lockunsaid.r, 'kept') && /the engine refusing the stables' outside door or opening it/.test(lockunsaid.r.lines.find((l) => !l.ok).detail));
  const forgets = await run('forgets', 'forgets');
  yes('the claim gone after the restart: FAIL on kept, with what the gamemode says it holds',
    failedAt(forgets.r, 'kept') && /the gamemode says "You hold nothing.*not Whiterun Stables, so the claim was lost/.test(forgets.r.lines.find((l) => !l.ok).detail));
  {
    const root = await folder('movedtables');
    fs.writeFileSync(path.join(root, 'gamemode-tables', 'BUILDING_BY_DOOR.json'), JSON.stringify({ '1a81e:Skyrim.esm': '165a0:Skyrim.esm' }));
    yes('tables that no longer give both doors to the stables are named, not pressed',
      /no longer give door 16729:Skyrim\.esm to 165a0:Skyrim\.esm/.test(botPass.stablesIn(root).why || ''));
    yes('  and the stables are named from the tables when they do', botPass.stablesIn(await folder('tablesok')).name === 'Whiterun Stables');
  }

  // ------------------------------------------------------- the forge
  const opentoall = await run('opentoall', 'open to all');
  yes('the forge opens for somebody with no trade: FAIL on stations, with what the gamemode said',
    failedAt(opentoall.r, 'stations') && /opened for somebody with no trade, though the gamemode said: You have not chosen/.test(opentoall.r.lines.find((l) => !l.ok).detail));
  const nohammer = await run('nohammer', 'no hammer');
  yes('Smith not taken or no hammer handed: FAIL on stations, with what came back over the relay',
    failedAt(nohammer.r, 'stations') && /the hammer a new smith is handed.*Over the relay it was told: No: there is no such profession/.test(nohammer.r.lines.find((l) => !l.ok).detail));
  const shutforge = await run('shutforge', 'stays shut');
  yes('the forge stays shut to a smith: FAIL on stations', failedAt(shutforge.r, 'stations') && /the forge opening for a smith/.test(shutforge.r.lines.find((l) => !l.ok).detail));

  // ------------------------------------------------------- the trader
  {
    const root = await folder('noledger');
    fs.rmSync(path.join(root, 'private', 'merchant-ledger.initialized'));
    const s = standIn(root, null);
    const r = await botPass.pass({ root, spawn: s.spawn, addon: s.addon, loadMs: 2000, stepMs: 4000, voiceMs: VOICE_MS, log: () => {}, voiceFrom: VOICE });
    yes('a copy with no merchant ledger mark: FAIL on merchants, naming the file and who copies it, before any door is pressed',
      failedAt(r, 'merchants') && /no merchant-ledger\.initialized in its private folder, so the NPC runtime does not start; the deploy agent copies them/.test(r.lines.find((l) => !l.ok).detail) &&
      !s.sent.some((m) => m.t === 20 && m.worldOrCell === 0x3a184));
  }
  const notrader = await run('notrader', 'no trader');
  yes('the engine sends no trader in the inn: FAIL on merchants, naming her',
    failedAt(notrader.r, 'merchants') && /had no Valga Vinicia, the trader in Dead Man's Drink, sent to it by the engine/.test(notrader.r.lines.find((l) => !l.ok).detail));
  const nostep = await run('nostep', 'no step');
  yes('the move beside her does not land: FAIL on merchants, with what the trader said',
    failedAt(nostep.r, 'merchants') && /pressing E beside her was answered: You are not close enough to trade\./.test(nostep.r.lines.find((l) => !l.ok).detail));
  yes('  and the move echoed the inn door\'s teleport, in the inn, 100 units from her',
    good.s.state.moves.length === 1 && good.s.state.moves[0].teleportSeq === 7 && good.s.state.moves[0].worldOrCell === 0x3a184 &&
    Math.round(Math.hypot(good.s.state.moves[0].pos[0] + 348.8, good.s.state.moves[0].pos[1] + 99.9)) === 100);

  // ------------------------------------------------------- the jail
  const nooffice = await run('nooffice', 'no office');
  yes('the guard\'s office not taken: FAIL on jail, with what came back over the relay',
    failedAt(nooffice.r, 'jail') && /an answer to \/office hold.*Over the relay it was told: Your account does not hold the Guard of Falkreath role/.test(nooffice.r.lines.find((l) => !l.ok).detail));
  const barred = await run('barred', 'barred');
  yes('the door down into the jail does not take the bot through: FAIL on jail, naming the door',
    failedAt(barred.r, 'jail') && /the door down into the jail opening and taking it through \(to ef324\)/.test(barred.r.lines.find((l) => !l.ok).detail));
  const nojailstep = await run('nojailstep', 'no jail step');
  yes('the bot not let up beside the cell door: FAIL on jail, naming the line it waited for',
    failedAt(nojailstep.r, 'jail') && /the line at the cell door after looking at it/.test(nojailstep.r.lines.find((l) => !l.ok).detail));
  const nocell = await run('nocell', 'no cell line');
  yes('the cell door offers its guard nothing: FAIL on jail, with what it offered',
    failedAt(nocell.r, 'jail') && /offers "" at "", not lock at the cell/.test(nocell.r.lines.find((l) => !l.ok).detail));
  const cellunsaved = await run('cellunsaved', 'cell unsaved');
  yes('the cell\'s lock not in the law register: FAIL on jail, saying so',
    failedAt(cellunsaved.r, 'jail') && /law register saying the cell is locked/.test(cellunsaved.r.lines.find((l) => !l.ok).detail));
  const cellunturned = await run('cellunturned', 'cell unturned');
  yes('the engine does not turn the cell\'s lock: FAIL on jail, saying so',
    failedAt(cellunturned.r, 'jail') && /engine telling its game the cell is locked/.test(cellunturned.r.lines.find((l) => !l.ok).detail));
  const jailforgets = await run('jailforgets', 'jail forgets');
  yes('the office gone after the restart: FAIL on kept, saying the office was lost',
    failedAt(jailforgets.r, 'kept') && /offers "", not unlock, so the guard's office was lost/.test(jailforgets.r.lines.find((l) => !l.ok).detail));
  const cellforgets = await run('cellforgets', 'cell forgets');
  yes('the cell back as the game ships it after the restart: FAIL on kept, saying the guard\'s turn was lost',
    failedAt(cellforgets.r, 'kept') && /as the game ships it and the guard's turn of it was lost/.test(cellforgets.r.lines.find((l) => !l.ok).detail));
  const windhelm = await run('windhelm', 'windhelm ends it');
  yes('the server ends as a character starts in one town: FAIL on towns, naming the town and how the server ended (#10228)',
    failedAt(windhelm.r, 'towns') && /^windhelm, starting there: the server ended \(\{"code":3221225477,"signal":null\}\)/.test(windhelm.r.lines.find((l) => !l.ok).detail));
  const astray = await run('astray', 'riften for solitude');
  yes('a town that sends its character to another\'s start: FAIL on towns, saying where it was sent',
    failedAt(astray.r, 'towns') && /^solitude, starting there: it was sent to \[172220,-100514,11136\] in 3c, not to its start spot/.test(astray.r.lines.find((l) => !l.ok).detail));
  {
    // A cell door the plugins place locked also works: the engine says so as
    // the bot comes in, and it turns unlock -> lock -> unlock, leaving it
    // unlocked across the restart.
    const root = await folder('shippedlocked');
    const s = standIn(root, null, true);
    const r = await botPass.pass({ root, spawn: s.spawn, addon: s.addon, loadMs: 2000, stepMs: 4000, voiceMs: VOICE_MS, log: () => {}, voiceFrom: VOICE });
    yes('a cell door the plugins place locked passes too, leaving it unlocked across restart',
      r.ok === true && s.state.commands.join(',') === '/joinpass,/pick,/needs,/claim,/lock,/pick,/office,/office,/doorlook,/unlock,/lock,/unlock,/joinpass,/doorlook,/deeds' + TOWN_LINES &&
      botPass.cellOn(root, {}) === false &&
      /cell door still offers its guard Lock/.test((r.lines.find((l) => l.step === 'kept') || {}).detail || ''));
  }
  {
    const root = await folder('movedjail');
    fs.writeFileSync(path.join(root, 'gamemode-tables', 'JAIL_DOOR.json'), JSON.stringify({}));
    yes('tables where the cell is no longer in Falkreath Jail are named, not pressed',
      /no longer give cell door ef434:Skyrim\.esm to falkreath's jail/.test(botPass.jailIn(root).why || ''));
    const root2 = await folder('movedjail2');
    fs.writeFileSync(path.join(root2, 'gamemode-tables', 'BUILDING_BY_DOOR.json'), JSON.stringify({}));
    yes('  and tables where the way in no longer leads there are named too',
      /no longer give ef443:Skyrim\.esm to ef325:Skyrim\.esm.*way into Falkreath Jail/.test(botPass.jailIn(root2).why || ''));
    const jailOk = botPass.jailIn(await folder('jailok'));
    yes('  and the jail is taken when the tables still say it', !jailOk.why);
  }

  yes('a failed pass still stops its server', [other, held, nocreate, returning, stays, unsaved, moved, nameless].every((x) => x.s.state.up === false));

  // ------------------- what the first two passes on the box waited for
  // Neither comes from the engine and gamemode: no inventory message after
  // the first packet, and no race menu close after a face.
  yes('the good pass got no inventory message and no race menu message before the stables, and did not need one',
    good.r.ok && good.s.state.firstPress > 0 && !good.s.sent.slice(0, good.s.state.firstPress).some((m) => m.t === 28 || m.t === 29));

  // ---------------------------------------- the world folder is the engine's
  const w = await folder('worldname', { databaseName: 'saves' });
  fs.mkdirSync(path.join(w, 'saves', 'changeForms'), { recursive: true });
  fs.writeFileSync(path.join(w, 'saves', 'changeForms', '7.json'), JSON.stringify({ profileId: 77, position: [1, 2, 3] }));
  yes('Bot-Pass reads the world where databaseName says', !!botPass.formOf(w, { databaseName: 'saves' }, 77));
  fs.writeFileSync(path.join(w, 'saves', 'changeForms', 'a3c.json'), JSON.stringify({ profileId: 78, position: [1, 2, 3] }));
  fs.writeFileSync(path.join(w, 'saves', 'changeForms', '14_Skyrim.esm.json'), JSON.stringify({ profileId: 79 }));
  yes('Bot-Pass finds a character whose file the engine named in hex, as a made one is (#5379)', !!botPass.formOf(w, { databaseName: 'saves' }, 78));
  yes('and not a plugin\'s form, which is no character', botPass.formOf(w, { databaseName: 'saves' }, 79) === null);
  yes('and none when the world folder is not there', botPass.formOf(path.join(TMP, 'no-world'), {}, 78) === null);
  yes('character.js reads it there too (not a worldDir setting the engine does not have)',
    character.characters(w, { databaseName: 'saves' }).some((c) => c.profileId === 77));

  done();
})().catch((err) => { console.log('FAIL  ' + String(err && err.stack || err).replace(/\n/g, '\n      ')); fail++; done(); });
