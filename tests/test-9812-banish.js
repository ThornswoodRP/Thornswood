/*
  test-9812-banish.js

      node .\tests\test-9812-banish.js

  #9812, Patrick, 21 Dec 2026: staff hold somebody in the Misty Grove or
  Pelagius' Mind for a set time, on the real clock like /ban. This runs the
  REAL staff, Soul Cairn and banish blocks of game/gamemode.js over a
  pretend world with its own clock and a restraint book in a scratch folder,
  and checks the command, the arrival, what keeps somebody there (death,
  /stuck, staff moves, the way out), a restart, the end, an early end, and
  what refuses it.

  Read only. Nothing leaves the process.
*/
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const standInEngine = require('./stand-in-engine');

const ROOT = path.join(__dirname, '..');
const GM = process.env.GM || path.join(ROOT, 'game', 'gamemode.js');
const src = require('./gamemode-tables.js').joined(fs.readFileSync(GM, 'utf8')).split(String.fromCharCode(13)).join('');
let pass = 0, fail = 0;
function yes(name, ok) {
  if (ok) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name); }
}
function block(name) {
  const a = src.indexOf('// ==== thornswood ' + name + ' ====');
  const b = a < 0 ? -1 : src.indexOf('// ==== end thornswood ' + name + ' ====', a);
  return b > a && a >= 0 ? src.slice(a, b) : '';
}
const NUMBER_SRC = require('./fixtures/character-number-source')(src);
const [STAFF_SRC, CAIRN_SRC, BANISH_SRC] = ['staff', 'soul cairn', 'banish'].map(block);
yes('the staff, Soul Cairn and banish blocks are in the gamemode', !!STAFF_SRC && !!CAIRN_SRC && !!BANISH_SRC);

const TEMP = fs.mkdtempSync(path.join(process.env.THORNSWOOD_TEMP || os.tmpdir(), 'ts-9812-'));
const TAMRIEL = '3c:Skyrim.esm', GROVE = '3d62b:Skyrim.esm', MIND = '34240:Skyrim.esm';
const DOOR_OUT = 0x3dc3f;
const GROVE_SPOT = { pos: [1405, 543, -578], rot: [0, 0, -71] }, MIND_SPOT = { pos: [1326, 1250, 1024], rot: [0, 0, 40] };
const TEMPLE = { desc: 'temple:1', pos: [9, 9, 9], rot: [0, 0, 0] };
const STAFFER = 0xff000001, BJORN = 0xff000002;
const HOUR = 3600000;
let rigs = 0;

function rig() {
  const dir = path.join(TEMP, String(++rigs));
  fs.mkdirSync(dir);
  const w = { clock: Date.UTC(2026, 11, 22), dir, world: {}, dead: {}, creating: {}, said: [], logs: [], sets: [], posts: [], refuseWrite: false, siteDown: false };
  fs.writeFileSync(path.join(dir, 'door.json'), JSON.stringify({ site: 'http://site.test', key: 'k' }));
  class Clock extends Date {
    constructor(...a) { if (a.length) super(...a); else super(w.clock); }
    static now() { return w.clock; }
  }
  const mp = standInEngine({
    get(id, key) {
      if (id === 0 && key === 'onlinePlayers') return Object.keys(w.world).map(Number);
      const a = w.world[id];
      if (!a) throw new Error('no such actor');
      if (key === 'profileId') return a.pid;
      if (key === 'appearance') return { name: a.name };
      if (key === 'worldOrCellDesc') return a.desc;
      if (key === 'pos') return a.pos.slice();
      if (key === 'angle') return a.rot.slice();
      if (key === 'isDead') return !!w.dead[id];
      return undefined;
    },
    set(id, key, value) {
      w.sets.push({ id, key, value });
      if (key === 'locationalData') Object.assign(w.world[id], { desc: value.cellOrWorldDesc, pos: value.pos.slice(), rot: value.rot.slice() });
    },
    makeProperty() { },
    getServerSettings() { return { privDir: dir, forBotDir: path.join(dir, 'for-bot') }; },
    getUserByActor() { return 1; },
    kick() { },
    writeFileWhole(file, text) { if (w.refuseWrite) throw new Error('refused'); fs.writeFileSync(file, text); }
  });
  const http = {
    request(url, opts, cb) {
      const req = { on() { return req; }, setTimeout() { }, destroy() { }, end(body) {
        if (typeof cb !== 'function') return;
        w.posts.push({ path: String(url.pathname || ''), body: JSON.parse(body) });
        const on = {};
        cb({ statusCode: w.siteDown ? 500 : 200, on(k, f) { on[k] = f; } });
        on.data(JSON.stringify(w.siteDown ? { error: 'down' } : { ok: true })); on.end();
      } };
      return req;
    }
  };
  // The voice service's pushes give no second callback argument of ours; the site's do.
  http.request = ((real) => (a, b, c) => (a instanceof URL ? real(a, b, c) : real({}, {}, null)))(http.request);
  const start = function (g) {
    w.g = Object.assign(g, {
      __thornswoodToProfile(pid, text) { w.said.push({ pid, text: String(text) }); },
      __thornswoodPassSeen: { passes: { 1001: { x: w.clock + 1e12 } } },
      __thornswoodChargen: { inCreation(a) { return !!w.creating[a]; } },
      __thornswoodStuck: { resetTrail() { } },
      __thornswoodRealms: {
        list: [{ key: 'misty grove', name: 'the Misty Grove', desc: GROVE }, { key: "pelagius' mind", name: "Pelagius' Mind", desc: MIND }],
        spot(r) { return w.noSpot ? null : r.desc === GROVE ? GROVE_SPOT : MIND_SPOT; }
      }
    });
    w.load = function (body, ret) {
      return new Function('mp', 'require', 'globalThis', 'log', 'guard', 'voicePort', 'setInterval', 'clearInterval',
        'setTimeout', 'addItem', 'idOf', 'placeActors', 'Date', 'resolveArrival', 'cameInOf',
        body + '\nreturn globalThis.' + ret + ';')(
        mp, (n) => (n === 'http' ? http : require(n)), w.g, (...a) => w.logs.push(a.join(' ')), (n, fn) => fn, () => 1, () => 1, () => { },
        () => 0, () => false, (d) => parseInt(d, 16), () => ({ made: 0 }), Clock, () => TEMPLE, () => null);
    };
    w.staff = w.load(NUMBER_SRC + '\n' + STAFF_SRC, '__thornswoodStaff');
    w.cairn = w.load(CAIRN_SRC, '__thornswoodSoulCairn');
    w.banish = w.load(BANISH_SRC, '__thornswoodBanish');
  };
  w.restart = () => start({});
  w.start = start;
  w.world[STAFFER] = { pid: 1001, name: 'Sigrid', desc: TAMRIEL, pos: [0, 0, 0], rot: [0, 0, 0] };
  w.world[BJORN] = { pid: 2002, name: 'Bjorn', desc: TAMRIEL, pos: [100, 200, 300], rot: [0, 0, 90] };
  w.restart();
  w.type = function (line, isStaff) {
    const parts = line.split(' ');
    w.said.length = 0;
    return w.staff.command({ text: line, proven: true }, parts[0], parts, 1001, STAFFER, () => isStaff !== false, { findPlace: () => ({ why: 'no' }) });
  };
  w.to = (pid) => w.said.filter((s) => s.pid === pid).map((s) => s.text).join(' | ');
  w.book = () => JSON.parse(fs.readFileSync(path.join(dir, 'staff-restraints.json'), 'utf8')).banished;
  w.moves = () => w.sets.filter((s) => s.id === BJORN && s.key === 'locationalData').length;
  w.at = () => w.world[BJORN].desc;
  return w;
}
// Finding by name is the social block's; this rig names people by number.
const HIM = '#2002';

// ---- the command and the arrival --------------------------------------------
console.log('\nbanished:');
let w = rig();
w.g.__thornswoodAccountOf = () => 'acct';
w.type('/banish ' + HIM + ' misty grove 3d spamming the market');
yes('/banish takes them to the realm\'s arrival at once', w.at() === GROVE && JSON.stringify(w.world[BJORN].pos) === JSON.stringify(GROVE_SPOT.pos) && w.moves() === 1);
yes('the book keeps the realm, the end on the real clock, the reason and where they were',
    JSON.stringify(w.book()['2002']) === JSON.stringify({ realm: 'misty grove', until: w.clock + 72 * HOUR, by: 1001, why: 'spamming the market',
      from: { desc: TAMRIEL, pos: [100, 200, 300], rot: [0, 0, 90] } }));
yes('staff are told where, until when and how to end it', /^Banished Bjorn to the Misty Grove until 2026-12-25 00:00 UTC\..*\/unbanish Bjorn/.test(w.to(1001)));
yes('and they are told once: where, until when, why, and what does not get them out',
    /banished this character to the Misty Grove until 2026-12-25 00:00 UTC: spamming the market\./.test(w.to(2002)) && /\/helpme still reaches staff/.test(w.to(2002)) &&
    w.said.filter((s) => s.pid === 2002).length === 1);
const log = fs.readFileSync(path.join(w.dir, 'for-bot', 'moderation.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
yes('one line goes in the staff log', log.length === 1 && log[0].did === 'banish' && /^to the Misty Grove until .*: spamming the market$/.test(log[0].why));
yes('and the reason on their record on the site', w.posts.length === 1 && /\/note$/.test(w.posts[0].path) && w.posts[0].body.profileId === 2002 &&
    /^Banished to the Misty Grove until .*: spamming the market$/.test(w.posts[0].body.text));
w.banish.tick(); w.banish.tick();
yes('more ticks neither move nor tell them again', w.moves() === 1 && w.said.filter((s) => s.pid === 2002).length === 1);

// ---- what keeps them there --------------------------------------------------
console.log('\nkept there:');
let bound = w.g.__thornswoodBoundTo(2002);
yes('a death wakes them at the arrival', bound.wake().desc === GROVE && JSON.stringify(bound.wake().pos) === JSON.stringify(GROVE_SPOT.pos) && bound.wake().via === 'banish');
yes('steps outside the realm are no way back for /stuck, steps in it are', !bound.inIt(TAMRIEL) && bound.inIt(GROVE) && bound.arrival.desc === GROVE);
yes('a move out is refused and says until when; a move inside is not', /banished to the Misty Grove until/.test(w.banish.refuseMove(2002, TAMRIEL)) && w.banish.refuseMove(2002, GROVE) === '');
w.type('/bring ' + HIM);
yes('staff cannot bring them out by accident', w.at() === GROVE && /stays there until then or until staff end it/.test(w.to(1001)));
yes('the way out does not open for them', /This way does not open for you/.test(w.banish.refuseDoor(DOOR_OUT, BJORN)));
yes('it opens for anybody else, and other doors open for them', w.banish.refuseDoor(DOOR_OUT, STAFFER) === '' && w.banish.refuseDoor(0x1234, BJORN) === '');
yes('nobody else is bound', w.g.__thornswoodBoundTo(1001) === null && w.banish.refuseMove(1001, TAMRIEL) === '');
w.world[BJORN].desc = TAMRIEL;
w.banish.tick(); w.banish.tick();
yes('one moved out by something that does not ask is written in the log once, not moved back',
    w.moves() === 1 && w.logs.filter((l) => /stands outside it at 3c:Skyrim\.esm/.test(l)).length === 1);
w.world[BJORN].desc = GROVE;

// ---- a restart, logging out, and the end ------------------------------------
console.log('\nacross a restart, and over:');
w.restart();
w.said.length = 0;
w.banish.tick();
yes('a restart keeps them held, where they are', w.moves() === 1 && w.at() === GROVE && /banished this character/.test(w.to(2002)) && !!w.g.__thornswoodBoundTo(2002));
const him = w.world[BJORN];
delete w.world[BJORN]; w.banish.tick();
w.clock += 72 * HOUR + 1;
w.banish.tick();
yes('one whose time runs out while away keeps the way back until they join', !!w.book()['2002'] && w.g.__thornswoodBoundTo(2002) === null);
w.world[BJORN] = him; w.said.length = 0;
w.banish.tick();
yes('and is then taken back to where they were taken from', w.at() === TAMRIEL && JSON.stringify(him.pos) === '[100,200,300]' && JSON.stringify(him.rot) === '[0,0,90]');
yes('told so, and the row is gone', /is over\. You have been taken back\./.test(w.to(2002)) && !w.book()['2002']);
const after = w.moves();
w.banish.tick();
yes('once', w.moves() === after);

// ---- an early end -----------------------------------------------------------
console.log('\n/unbanish:');
w = rig();
w.type("/banish " + HIM + " pelagius' mind forever griefing");
yes('Pelagius\' Mind works the same, and forever has no end', w.at() === MIND && w.book()['2002'].until === 0 && /for good/.test(w.to(1001)));
w.clock += 1000 * 24 * HOUR; w.banish.tick();
yes('forever still holds years later', w.at() === MIND && !!w.g.__thornswoodBoundTo(2002));
w.type('/banish ' + HIM + ' misty grove 1h second thoughts');
yes('banished again: the new realm and length, and still the first way back', w.at() === GROVE && w.book()['2002'].until === w.clock + HOUR && w.book()['2002'].from.desc === TAMRIEL);
w.type('/unbanish ' + HIM);
yes('/unbanish takes them back at once', w.at() === TAMRIEL && !w.book()['2002'] && /no longer banished/.test(w.to(1001)));
w.type('/unbanish ' + HIM);
yes('and says so when there is nothing to end', /is not banished/.test(w.to(1001)));

// ---- away, still creating, dead, already there ------------------------------
console.log('\nwho is not standing in the world:');
w = rig();
w.g.__thornswoodAccountOf = () => 'acct';
const away = w.world[BJORN]; delete w.world[BJORN];
w.type('/banish ' + HIM + ' misty grove 2h left before we could talk');
yes('somebody who has left is banished and staff are told when it takes them', w.book()['2002'].from === null && /when that character next comes into the world/.test(w.to(1001)));
w.world[BJORN] = away; w.creating[BJORN] = true; w.banish.tick();
yes('somebody still making the character is left alone', w.moves() === 0);
delete w.creating[BJORN]; w.dead[BJORN] = true; w.banish.tick();
yes('and so is a dead one, until they wake', w.moves() === 0);
delete w.dead[BJORN]; w.banish.tick();
yes('then they are taken there, and the way back is saved', w.at() === GROVE && w.book()['2002'].from.desc === TAMRIEL);
w = rig();
w.g.__thornswoodAccountOf = () => 'acct';
delete w.world[BJORN];
w.type('/banish ' + HIM + ' misty grove 2h never came back');
w.clock += 3 * HOUR; w.banish.tick();
yes('one that ran out before they were ever taken there is simply gone', !w.book()['2002']);
w = rig();
w.world[BJORN].desc = GROVE;
w.type('/banish ' + HIM + ' grove 1h already there');
yes('one already in the realm is not moved', w.moves() === 0 && /banished this character/.test(w.to(2002)));
w.type('/unbanish ' + HIM);
yes('and goes back to where a death there would wake them, not into the realm', w.at() === TEMPLE.desc);

// ---- what refuses it --------------------------------------------------------
console.log('\nrefused:');
w = rig();
const none = (line, re) => { w.type(line); return re.test(w.to(1001)) && !Object.keys(w.book()).length && w.moves() === 0; };
yes('no realm, no length or no reason: nothing happens, and it says how', none('/banish ' + HIM + ' whiterun 3d why', /Say where, how long and why/) &&
    none('/banish ' + HIM + ' misty grove spamming', /Say where/) && none('/banish ' + HIM + ' misty grove 3d', /Say where/));
yes('a length no date can hold is refused, and the book stays readable', none('/banish ' + HIM + ' misty grove 99999999999999w x', /Use forever/) && w.staff.restraintAdmission(2002));
yes('yourself is refused', none('/banish #1001 misty grove 3d why', /That is you/));
w.type('/banish ' + HIM + ' misty grove 3d why', false);
yes('somebody who is not staff is refused', /not yours to run/.test(w.to(1001)) && w.moves() === 0);
w.type('/freeze ' + HIM);
yes('somebody frozen has to be let go first', none('/banish ' + HIM + ' misty grove 3d why', /is frozen in place/));
w.type('/unfreeze ' + HIM);
w.noSpot = true;
yes('a load order without the realm\'s arrival is said, and nothing done', none('/banish ' + HIM + ' misty grove 3d why', /does not say where somebody arrives/));
w.noSpot = false; w.refuseWrite = true;
yes('one that cannot be saved is not done, and staff are told', none('/banish ' + HIM + ' misty grove 3d why', /could not be saved/));
w.refuseWrite = false; w.siteDown = true;
w.type('/banish ' + HIM + ' misty grove 3d why');
yes('a site that does not keep the note is said; they are banished all the same', w.at() === GROVE && /the site did not keep the note/.test(w.to(1001)));
w.refuseWrite = true;
const own = { desc: TAMRIEL };
w.clock += 73 * HOUR; w.banish.tick(); w.banish.tick(); w.banish.tick();
yes('an end that cannot be saved still takes them back, once', w.at() === own.desc && w.moves() === 2);
yes('and is not tried again every second', w.logs.filter((l) => /the row stays for now/.test(l)).length === 1);
w.refuseWrite = false; w.restart(); w.banish.tick();
yes('the row goes the next time the block starts', !w.book()['2002'] && w.moves() === 2);

// ---- frozen while banished --------------------------------------------------
w = rig();
w.type('/banish ' + HIM + ' misty grove 1h why');
w.type('/freeze ' + HIM);
w.clock += 2 * HOUR; w.banish.tick();
yes('one frozen in the realm when it ends waits for staff to let go', w.at() === GROVE);
w.type('/unfreeze ' + HIM); w.banish.tick();
yes('then goes back', w.at() === TAMRIEL);

// ---- the book from before, and the words ------------------------------------
const f = path.join(w.dir, 'staff-restraints.json');
const old = JSON.parse(fs.readFileSync(f, 'utf8')); delete old.banished; fs.writeFileSync(f, JSON.stringify(old));
w.restart();
yes('a book written before this is read, and names nobody', w.staff.restraintAdmission(2002) && !Object.keys(w.staff.state.banished).length);
const part = (n) => fs.readFileSync(path.join(ROOT, 'game', 'gamemode', n), 'utf8');
yes('both words need the ban permission and are known commands', /'\/banish':'ban','\/unbanish':'ban'/.test(part('staff-permissions.ts')) &&
    /'\/banish', '\/unbanish'/.test(part('chat-commands.ts')) && /syntax: '\/banish <person>/.test(part('command-tools.ts')));
yes('a door press asks before it opens', /banish\.refuseDoor\(refrId, casterRefrId\)/.test(part('scripted-activators.ts')));
yes('the realms are the ones /tp knows, by the same keys', /key: 'misty grove'/.test(part('teleport.ts')) && /key: "pelagius' mind"/.test(part('teleport.ts')) &&
    /__thornswoodRealms = \{ list: REALMS, spot: realmSpot \}/.test(part('teleport.ts')));

fs.rmSync(TEMP, { recursive: true, force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
