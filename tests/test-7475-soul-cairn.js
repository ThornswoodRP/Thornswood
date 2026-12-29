/*
  test-7475-soul-cairn.js

      node .\tests\test-7475-soul-cairn.js

  #7475, Patrick, 28 Nov 2026: "We will use Soul Cairn as the place for
  PKs". A character staff kill for good (/pk, #1010) is played on in the
  Soul Cairn and nowhere else. This runs the REAL staff block and the REAL
  Soul Cairn block of game/gamemode.js over a pretend world with its own
  clock, the door's allowed.json in a scratch folder, and checks:

    - the Soul Cairn is read out of the load order data: its two
      worldspaces and the four rooms whose only doors open onto them, and
      the arrival is a spot Dawnguard places a soul at the start of it;
    - a dead character in the world is taken to the arrival once, told, and
      the place it was taken from is kept on it; one already in the Soul
      Cairn is told and not moved; the living are left alone; somebody still
      making a character is left alone;
    - a second tick and a hot reload move nobody again;
    - a dead one moved out by something that does not ask is written in the
      log once and not moved back;
    - refuseMove: the dead may go anywhere in the Soul Cairn and nowhere
      else; the living anywhere;
    - an /unpk puts the character back where it was taken from, once, and
      clears the record; one undone while away goes back when it next joins;
    - the death wake, the dead-at-login wake, /stuck, /tp, /tpto and every
      staff move ask the block (read in the source), and /tp knows the
      Soul Cairn as a place;
    - the staff block's sweep no longer ends a dead character's session.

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
function block(open, close) {
  const a = src.indexOf(open);
  const b = a < 0 ? -1 : src.indexOf(close, a);
  return (a >= 0 && b > a) ? src.slice(a, b) : null;
}
const STAFF_SRC = block('// ==== thornswood staff ====', '// ==== end thornswood staff ====');
const CAIRN_SRC = block('// ==== thornswood soul cairn ====', '// ==== end thornswood soul cairn ====');
yes('the staff block and the Soul Cairn block are in the gamemode', !!STAFF_SRC && !!CAIRN_SRC);
if (!STAFF_SRC || !CAIRN_SRC) { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = 1; return; }

const TEMP = process.env.THORNSWOOD_TEMP || os.tmpdir();
const dir = fs.mkdtempSync(path.join(TEMP, 'ts-7475-'));
const PRIV = path.join(dir, 'private');
fs.mkdirSync(PRIV, { recursive: true });

// ---- 1. where the Soul Cairn is, against the load order data ----------------
console.log('\nwhere the Soul Cairn is:');
const CAIRN_WORLD = '1408:Dawnguard.esm', BONEYARD_WORLD = '528d:Dawnguard.esm';
const TAMRIEL = '3c:Skyrim.esm';
const pop = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'npc-population.json'), 'utf8'));
const worldOf = (re) => {
  const seen = {};
  for (const n of pop.npcs) if (re.test(String(n.locationName || '')) && n.world) seen[n.world] = (seen[n.world] || 0) + 1;
  return Object.keys(seen);
};
const holds = JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', 'building-holds.json'), 'utf8'));
const rooms = Object.keys(holds.refused || {}).filter((k) => {
  const on = (holds.refused[k].opensOnto || []).map((o) => String(o.place || ''));
  return on.length && on.every((p) => /^DLC01(SoulCairn|Boneyard) /.test(p));
}).sort();
const soul = pop.npcs.find((n) => n.ref === '6346:Dawnguard.esm');

// ---- the pretend world ------------------------------------------------------
function rig() {
  const w = { said: [], logs: [], kicked: [], timeouts: [], intervals: [], sets: [], clock: Date.now() };
  w.world = {};
  w.props = {};
  w.creating = {};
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
      if (Object.prototype.hasOwnProperty.call(w.props, id + ':' + key)) return w.props[id + ':' + key];
      return undefined;
    },
    set(id, key, value) {
      w.sets.push({ id, key, value });
      if (key === 'locationalData') {
        const a = w.world[id];
        a.desc = value.cellOrWorldDesc; a.pos = value.pos.slice(); a.rot = value.rot.slice();
        return;
      }
      w.props[id + ':' + key] = value;
    },
    makeProperty() { },
    getServerSettings() { return { privDir: PRIV }; },
    getUserByActor(a) { return w.world[a] ? 70 + w.world[a].pid : -1; },
    kick(u) { w.kicked.push(u); }
  });
  class Clock extends Date { static now() { return w.clock; } }
  w.g = {
    __thornswoodToProfile(pid, text) { w.said.push({ pid, text: String(text) }); },
    __thornswoodPassSeen: { passes: {} },
    __thornswoodChargen: { inCreation(a) { return !!w.creating[a]; } },
    __thornswoodStuck: { resetTrail(a) { w.trail = (w.trail || []).concat([a]); } }
  };
  w.load = function (body, ret) {
    const run = new Function('mp', 'require', 'globalThis', 'console', 'URL', 'Buffer', 'log', 'guard',
      'voicePort', 'setInterval', 'clearInterval', 'setTimeout', 'addItem', 'idOf', 'placeActors', 'Date',
      body + '\nreturn globalThis.' + ret + ';');
    return run(mp, require, w.g, { log() { } }, URL, Buffer,
      function () { w.logs.push(Array.prototype.join.call(arguments, ' ')); },
      function (n, fn) { return fn; }, function () { return 1; },
      function (fn, ms) { w.intervals.push({ fn, ms }); return w.intervals.length; }, function () { },
      function (fn, ms) { w.timeouts.push({ fn, ms }); return 0; },
      function () { return false; }, function () { return 0; }, function () { return { made: 0 }; },
      Clock);
  };
  w.staff = w.load(require('./fixtures/character-number-source')(src) + '\n' + STAFF_SRC, '__thornswoodStaff');
  w.cairn = w.load(CAIRN_SRC, '__thornswoodSoulCairn');
  w.to = (pid) => w.said.filter((s) => s.pid === pid).map((s) => s.text);
  w.moves = (id) => w.sets.filter((s) => s.id === id && s.key === 'locationalData');
  // The door's list, written newer than anything before it; the staff block
  // reads it every ten seconds.
  w.door = function (pk) {
    w.clock += 11000;
    fs.writeFileSync(path.join(PRIV, 'allowed.json'), JSON.stringify({ at: new Date(w.clock).toISOString(), profiles: [], bans: [], pk }));
    w.clock += 1;
  };
  return w;
}

(function () {
  const C = rig().cairn;
  yes('its worldspaces are the Soul Cairn and the Boneyard, as the load order places them',
      JSON.stringify(C.WORLDS) === JSON.stringify([CAIRN_WORLD, BONEYARD_WORLD]) &&
      worldOf(/SoulCairn/).length === 1 && worldOf(/SoulCairn/)[0] === CAIRN_WORLD &&
      worldOf(/Boneyard/).length === 1 && worldOf(/Boneyard/)[0] === BONEYARD_WORLD);
  yes('its rooms are the four whose only doors open onto them (building-holds.json): ' + rooms.join(', '),
      JSON.stringify(C.ROOMS.slice().sort()) === JSON.stringify(rooms) && rooms.length === 4);
  yes('the arrival is where Dawnguard places a soul at the start of the Soul Cairn (ref 6346)',
      !!soul && soul.world === CAIRN_WORLD && soul.locationName === 'DLC01SoulCairnStart' &&
      C.ARRIVAL.desc === CAIRN_WORLD && JSON.stringify(C.ARRIVAL.pos) === JSON.stringify(soul.pos) &&
      C.ARRIVAL.rot[2] === soul.rot[2]);
  yes('inIt knows both worlds and every room, without case, and not Tamriel',
      C.inIt(CAIRN_WORLD) && C.inIt('528D:DAWNGUARD.ESM') && rooms.every((r) => C.inIt(r)) && !C.inIt(TAMRIEL) && !C.inIt(''));
  const wk = C.wake();
  yes('the wake is the arrival, in the shape the death respawn logs',
      wk.desc === CAIRN_WORLD && JSON.stringify(wk.pos) === JSON.stringify(C.ARRIVAL.pos) && wk.reason === 'dead-for-good' &&
      wk.via === 'soul-cairn' && wk.cell === CAIRN_WORLD && wk.slot === 'arrival');
})();

// ---- 2. a dead one in the world ---------------------------------------------
console.log('\nthe dead, in the world:');
const BJORN = 0xff000003, HREFNA = 0xff000004, CARA = 0xff000005, NEW = 0xff000006;
let w = rig();
w.world[BJORN] = { pid: 2002, name: 'Bjorn', desc: TAMRIEL, pos: [1000, 2000, 300], rot: [0, 0, 90] };
w.world[HREFNA] = { pid: 3003, name: 'Hrefna', desc: CAIRN_WORLD, pos: [5, 6, 7], rot: [0, 0, 0] };
w.world[CARA] = { pid: 4004, name: 'Cara', desc: TAMRIEL, pos: [1, 2, 3], rot: [0, 0, 0] };
w.world[NEW] = { pid: 5005, name: 'Nobody yet', desc: 'hall:1', pos: [0, 0, 0], rot: [0, 0, 0] };
w.creating[NEW] = true;
w.door([]);
w.cairn.tick();
yes('nobody dead for good: nobody moves and nothing is said', w.sets.length === 0 && w.said.length === 0);
w.door([2002, 3003, 5005]);
yes('the staff block counts the door\'s dead', !!w.staff.pkNow(w.clock)[2002] && !!w.staff.pkNow(w.clock)[3003]);
w.cairn.tick();
yes('a dead one in Tamriel is taken to the arrival', w.moves(BJORN).length === 1 &&
    w.world[BJORN].desc === CAIRN_WORLD && JSON.stringify(w.world[BJORN].pos) === JSON.stringify(w.cairn.ARRIVAL.pos));
const from = w.props[BJORN + ':' + w.cairn.FROM_PROPERTY];
yes('and where it was taken from is kept on the character, before the move',
    from && from.desc === TAMRIEL && JSON.stringify(from.pos) === '[1000,2000,300]' && JSON.stringify(from.rot) === '[0,0,90]' &&
    w.sets.findIndex((s) => s.key === w.cairn.FROM_PROPERTY) < w.sets.findIndex((s) => s.key === 'locationalData'));
yes('and told, once, that it is bound there and a new one can be made',
    w.to(2002).length === 1 && /^Your character has died for good, and the dead are bound to the Soul Cairn\./.test(w.to(2002)[0]) &&
    /new character can be made in the slot it freed/.test(w.to(2002)[0]));
yes('the stuck trail starts again from the arrival', (w.trail || []).indexOf(BJORN) >= 0);
yes('and the log says from where', w.logs.some((l) => /profile 2002 is dead for good: taken from 3c:Skyrim\.esm 1000,2000,300 to the Soul Cairn/.test(l)));
yes('one already in the Soul Cairn is told and not moved',
    w.moves(HREFNA).length === 0 && w.to(3003).length === 1 && /bound to the Soul Cairn/.test(w.to(3003)[0]));
yes('the living are left alone', w.moves(CARA).length === 0 && w.to(4004).length === 0);
yes('somebody still making a character is left alone', w.moves(NEW).length === 0 && w.to(5005).length === 0);
yes('and nobody else hears a word: quiet', w.said.every((s) => s.pid === 2002 || s.pid === 3003));

w.cairn.tick(); w.cairn.tick();
yes('more ticks move nobody and say nothing more', w.moves(BJORN).length === 1 && w.to(2002).length === 1 && w.to(3003).length === 1);
w.cairn = w.load(CAIRN_SRC, '__thornswoodSoulCairn');
w.cairn.tick();
yes('nor does a hot reload of the block', w.moves(BJORN).length === 1 && w.to(2002).length === 1);

// ---- 3. moved out by something that does not ask ----------------------------
console.log('\nsomething that does not ask:');
w.world[BJORN].desc = TAMRIEL; w.world[BJORN].pos = [7, 8, 9];
w.cairn.tick(); w.cairn.tick();
const outside = w.logs.filter((l) => /profile 2002 is dead for good and stands outside the Soul Cairn at 3c:Skyrim\.esm 7,8,9/.test(l));
yes('a dead one found outside after its arrival is written in the log, once', outside.length === 1);
yes('and is not moved back: the cause is found where it was moved', w.moves(BJORN).length === 1);
w.world[BJORN].desc = CAIRN_WORLD; w.world[BJORN].pos = w.cairn.ARRIVAL.pos.slice();

// ---- 4. refuseMove ----------------------------------------------------------
console.log('\nwhere the dead may go:');
yes('the dead may not be moved to Tamriel, and the line says why',
    w.cairn.refuseMove(2002, TAMRIEL) === 'That character is dead for good, and the dead stay in the Soul Cairn.');
yes('the dead may go anywhere in the Soul Cairn, the Boneyard and its rooms',
    w.cairn.refuseMove(2002, CAIRN_WORLD) === '' && w.cairn.refuseMove(2002, BONEYARD_WORLD) === '' &&
    rooms.every((r) => w.cairn.refuseMove(2002, r) === ''));
yes('the living may go anywhere, the Soul Cairn too', w.cairn.refuseMove(4004, TAMRIEL) === '' && w.cairn.refuseMove(4004, CAIRN_WORLD) === '');
yes('holds is the staff block\'s PK list', w.cairn.holds(2002) && w.cairn.holds(3003) && !w.cairn.holds(4004) && !w.cairn.holds(0));

// ---- 5. the sweep no longer ends the dead -----------------------------------
console.log('\nthe staff sweep:');
w.said.length = 0;
w.staff.banSweep();
w.timeouts.forEach((t) => t.fn());
yes('the sweep ends no dead character\'s session and says nothing to them',
    w.kicked.length === 0 && w.to(2002).length === 0 && w.to(3003).length === 0);

// ---- 6. /unpk ---------------------------------------------------------------
console.log('\nback to the living:');
w.door([3003, 5005]);
w.cairn.tick();
yes('an /unpk puts the character back where it was taken from',
    w.moves(BJORN).length === 2 && w.world[BJORN].desc === TAMRIEL && JSON.stringify(w.world[BJORN].pos) === '[1000,2000,300]');
yes('clears the record and says so',
    w.props[BJORN + ':' + w.cairn.FROM_PROPERTY] === null && w.to(2002).length === 1 &&
    /^An admin has undone your character's death\./.test(w.to(2002)[0]));
w.cairn.tick();
yes('once', w.moves(BJORN).length === 2 && w.to(2002).length === 1);
yes('and one who was never taken there (already in it) has no record, so nothing moves it',
    w.props[HREFNA + ':' + w.cairn.FROM_PROPERTY] === undefined);

// Undone while away: the record waits on the character.
w = rig();
w.door([2002]);
w.world[BJORN] = { pid: 2002, name: 'Bjorn', desc: TAMRIEL, pos: [11, 12, 13], rot: [0, 0, 0] };
w.cairn.tick();
delete w.world[BJORN];
w.cairn.tick();
w.door([]);
w.world[BJORN] = { pid: 2002, name: 'Bjorn', desc: CAIRN_WORLD, pos: w.cairn.ARRIVAL.pos.slice(), rot: [0, 0, 0] };
w.cairn.tick();
yes('one undone while away goes back when it next joins',
    w.moves(BJORN).length === 2 && w.world[BJORN].desc === TAMRIEL && JSON.stringify(w.world[BJORN].pos) === '[11,12,13]');
// Killed again while away: placed again at the next join.
w.door([2002]);
delete w.world[BJORN];
w.cairn.tick();
w.world[BJORN] = { pid: 2002, name: 'Bjorn', desc: TAMRIEL, pos: [11, 12, 13], rot: [0, 0, 0] };
w.cairn.tick();
yes('and one killed for good while away is taken there when it joins', w.moves(BJORN).length === 3 && w.world[BJORN].desc === CAIRN_WORLD);
// Not in the world yet: no place to read, so its arrival is the first tick it has one.
w.said.length = 0;
w.world[CARA] = { pid: 2002, name: 'Bjorn again', desc: '', pos: [0, 0, 0], rot: [0, 0, 0] };
w.cairn.tick();
yes('one with no place yet is not moved or told', w.moves(CARA).length === 0 && w.to(2002).length === 0);
w.world[CARA].desc = TAMRIEL;
w.cairn.tick();
yes('and is taken there the first tick it is in the world', w.moves(CARA).length === 1 && w.world[CARA].desc === CAIRN_WORLD &&
    w.to(2002).length === 1);

// ---- 7. who asks the block, read in the source -------------------------------
console.log('\nwho asks:');
// Everything that moves people asks where somebody is bound (banish.ts, #9812),
// which answers for the dead for good before anything else.
{
  const BANISH_SRC = block('// ==== thornswood banish ====', '// ==== end thornswood banish ====');
  const b = rig();
  b.world[BJORN] = { pid: 2002, name: 'Bjorn', desc: TAMRIEL, pos: [1, 2, 3], rot: [0, 0, 0] };
  b.door([2002]);
  const banish = b.load(BANISH_SRC, '__thornswoodBanish');
  const bound = b.g.__thornswoodBoundTo(2002);
  yes('a dead one is bound to the Soul Cairn, at its arrival', !!bound && bound.arrival === b.cairn.ARRIVAL &&
      bound.inIt(CAIRN_WORLD) && !bound.inIt(TAMRIEL) && bound.wake().via === 'soul-cairn' && b.g.__thornswoodBoundTo(4004) === null);
  yes('and refused a move out of it with the same line', banish.refuseMove(2002, TAMRIEL) === b.cairn.REFUSED &&
      banish.refuseMove(2002, CAIRN_WORLD) === '' && banish.refuseMove(4004, TAMRIEL) === '');
}
const part = (name) => fs.readFileSync(path.join(ROOT, 'game', 'gamemode', name), 'utf8').split(String.fromCharCode(13)).join('');
const order = JSON.parse(part('order.json')).parts;
yes('the block is a part of the gamemode, after the staff block', order.indexOf('soul-cairn.ts') === order.indexOf('staff.ts') + 1);
const ev = part('event-handlers.ts');
yes('a death wakes the dead for good at the arrival',
    /const bound = boundTo \? boundTo\(pid\) : null;\s*const arrival = rises \|\| \(bound \? bound\.wake\(\) : resolveArrival\(site\)\);/.test(ev));
const cc = part('character-creation.ts');
yes('and so does a death that happened while away',
    /const bound = boundTo \? boundTo\(pidBack\) : null;\s*const back = bound \? bound\.wake\(\) : resolveArrival\(where\);/.test(cc));
const st = part('stuck.ts');
yes('/stuck keeps the dead in the Soul Cairn: back a few steps only inside it, else the arrival',
    /var bound = g\.__thornswoodBoundTo \? g\.__thornswoodBoundTo\(pid\) : null;\s*if \(bound && back && !bound\.inIt\(back\.desc\)\) \{ back = null; \}/.test(st) &&
    /if \(bound && !back\) \{\s*dest = \{ desc: bound\.arrival\.desc/.test(st));
const tp = part('teleport.ts');
const tpAt = tp.indexOf("banishTp.refuseMove(profileId, where.desc)");
yes('/tp to a place asks before it moves', tpAt > 0 && tp.indexOf("mp.set(actorId, 'locationalData'", tpAt) > tpAt);
yes('and /tp knows the Soul Cairn, at the arrival', /out\['soul cairn'\] = \{ desc: cairn\.ARRIVAL\.desc/.test(tp));
const tt = part('staff-teleport.ts');
yes('/tpto asks before it moves', tt.indexOf('banish.refuseMove(pid,to.desc)') > 0 &&
    tt.indexOf("mp.set(actor,'locationalData'") > tt.indexOf('banish.refuseMove(pid,to.desc)'));
const sf = part('staff.ts');
const mvAt = sf.indexOf('function moveStaffPerson(');
const askAt = sf.indexOf('banish.refuseMove(movedPid, dest.desc)', mvAt);
yes('every staff move of a person (/tp <person>, /bring, /goto) asks before it moves',
    askAt > mvAt && sf.indexOf("mp.set(mover, 'locationalData'", mvAt) > askAt);
yes('the staff block no longer ends a dead character\'s session', sf.indexOf('function endPk(') < 0 && sf.indexOf('endPk(') < 0);

setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { } }, 100).unref();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
