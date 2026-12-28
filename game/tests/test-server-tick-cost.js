// test-server-tick-cost.js
//
// Where the game server's own time goes, per timer, with the real gamemode.
// Issue #385: "Dev is laggy". The two suspects are the NPCs the server keeps
// alive and the position traffic it sends about every actor. Both of those
// live in the engine, not in this file, so the first thing to settle is
// whether the gamemode's own timers are a third cost hiding under them.
//
// This loads the WHOLE of game/gamemode.js in a sandbox with a stand-in mp:
// a set of people online, each with a position, a cell, a finished character
// and an appearance the size of a real one. Every setInterval the gamemode
// starts is caught, run many times, and timed. Every mp.get it makes is
// counted by property, because the count is exact whatever machine runs this,
// and on the real server each mp.get is a trip into the engine (an
// appearance is a JSON document the engine hands back parsed, every time).
//
// It prints one row per timer: how often it runs, milliseconds per run, the
// share of one core that comes to, and engine reads a second. Then it checks
// the voice feed, the one timer that runs five times a second:
//   - it reads each person's appearance and profile id once a second, not on
//     every 200 ms pass (it read the appearance twice a pass, ten times a
//     second a person, before #385, and both once a pass before #5431);
//   - what it sends the voice service is unchanged: the same rows, the same
//     fields, the same values, name and party included, and a new name is
//     picked up within a second.
//
// Issue #963 (NPCs stay on, less lag): the stand-in also holds NPCS actors
// (6,000 unless told otherwise, the count on each server since #879). Every
// timer is run with them and without them and must make the same engine reads,
// the whole set must stay under 3% of one core, and an NPC's death or a press
// on one is timed per call. PEOPLE=5, 20 and 50 are the sizes the issue asks
// about; the table prints sets a second beside reads, since a set on a visible
// property is a message to somebody's game.
//
// Issue #8152: every person carries journals (JOURNALS=journals,pages,chars,
// 3,10,1500 unless told otherwise; 12,60,4000 is a full set), the first one
// shared with everybody. The engine hands a property back as a new copy on
// every read, so the social tick reads nobody's social record on a pass where
// nothing in it changed: it reads one only for somebody who has come back on,
// or whose last write failed. A page saved between passes still reaches its
// owner and the people it is shared with on the next pass, and nothing but the
// social block's write() sets the record.
//
// Issue #5283: the fire tick and the social tick read where each person stands
// once a pass, the social tick reads each injury record once, and who drives a
// trade cart is worked out once a pass for every Near you list.
//
// Read only. Nothing leaves the machine: http is a fake that records bodies.
// Files the gamemode writes (online.json and the like) land in a scratch
// folder, TICK_TMP or the system temp folder.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

const SRC = path.resolve(process.env.GM || path.join(__dirname, '..', '..', 'game', 'gamemode.js'));
const PEOPLE = Math.max(3, Number(process.env.PEOPLE || 20));
const QUIET = !process.env.VERBOSE;
const JOURNALS = String(process.env.JOURNALS || '3,10,1500').split(',').map(Number);

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------------------ the scratch dir
const scratch = fs.mkdtempSync(path.join(process.env.TICK_TMP || os.tmpdir(), 'tick-cost-'));
['data', 'private', 'world'].forEach(function (d) { fs.mkdirSync(path.join(scratch, d)); });
fs.writeFileSync(path.join(scratch, 'server-settings.json'), JSON.stringify({
  dataDir: 'data', privDir: 'private', port: 7777, name: 'tick cost', loadOrder: []
}));
// The tables the server reads from <root>\gamemode-tables as it loads (#5191, #5427).
fs.cpSync(path.join(path.dirname(SRC), 'gamemode-tables'), path.join(scratch, 'gamemode-tables'), { recursive: true });
const home = process.cwd();
process.chdir(scratch);

// ----------------------------------------------------------- a real appearance
// The shape skymp5-client/src/sync/appearance.ts sends, at a size taken from a
// vanilla race: six head parts, nineteen morphs, four presets, forty tints.
function appearance(i) {
  const tints = [];
  for (let t = 0; t < 40; t++) {
    tints.push({ texturePath: 'Actors\\Character\\Character Assets\\TintMasks\\HumanTint' + t + '.dds',
                 argb: 0x40000000 + t * 977, type: t % 14 });
  }
  const options = []; for (let o = 0; o < 19; o++) { options.push(o / 19); }
  return JSON.stringify({ isFemale: !!(i % 2), raceId: 0x13746, weight: 50, skinColor: 0xffc0a080,
    hairColor: 0xff302010, headpartIds: [0x1f6c2, 0x1f6c3, 0x51622, 0x5c2c1, 0x6e6f5, 0x7a2bd],
    headTextureSetId: 0x2c3a1, options: options, presets: [1, 2, 3, 4], tints: tints,
    name: 'Person ' + i });
}

// ------------------------------------------------------- a social record
// Friends with everybody, JOURNALS[0] journals of JOURNALS[1] pages of
// JOURNALS[2] characters, the first journal shared with every friend (#8152).
function socialOf(i) {
  const friends = {};
  for (let k = 0; k < PEOPLE; k++) { if (k !== i) { friends[1000 + k] = { name: 'Person ' + k, since: 1 }; } }
  const journals = [];
  for (let j = 0; j < JOURNALS[0]; j++) {
    const pages = [];
    for (let q = 0; q < JOURNALS[1]; q++) {
      pages.push({ id: 'p' + j + '_' + q, title: 'Page ' + q, text: 'x'.repeat(JOURNALS[2]), at: 1, shared: {} });
    }
    const shared = {};
    if (j === 0) { for (let k = 0; k < PEOPLE; k++) { if (k !== i) { shared[1000 + k] = true; } } }
    journals.push({ id: 'j' + i + '_' + j, title: 'Journal ' + j, pages: pages, shared: shared, at: 1 });
  }
  return { friends: friends, muted: {}, textOff: {}, namesOff: {}, namesAll: false, journals: journals, at: 1 };
}

// ------------------------------------------------------------- the stand-in mp
const ids = [];
const store = new Map();
for (let i = 0; i < PEOPLE; i++) {
  const id = 0xff000800 + i;
  ids.push(id);
  store.set(id, {
    profileId: 1000 + i,
    pos: [1000 + i * 150, 2000, 64],
    angle: [0, 0, i * 10],
    worldOrCellDesc: i % 4 === 0 ? '165a7:Skyrim.esm' : '1a26f:Skyrim.esm',
    appearanceDump: appearance(i),
    isDead: false,
    thornswoodChargen: { stage: 'done', at: 1, legacy: true },
    thornswoodCharacter: { prof: 'smith', v: 1 },
    inventory: { entries: [] },
    baseDesc: '7:Skyrim.esm',
    thornswoodSocial: socialOf(i)
  });
}

// THE NPCS, issue #963. About 6,000 actors are on each server since #879, and
// Patrick wants them on. They are in the store the way the engine holds them:
// a position, a cell and a base, never online. hideNpcs takes them out again,
// so every timer can be run twice and its engine reads compared: a timer whose
// reads move with the number of NPCs is a cost that grows with the world.
const NPCS = Math.max(0, Number(process.env.NPCS === undefined ? 6000 : process.env.NPCS));
const npcIds = [];
for (let i = 0; i < NPCS; i++) {
  const id = 0x00100000 + i;
  npcIds.push(id);
  store.set(id, {
    pos: [(i % 80) * 512, Math.floor(i / 80) * 512, 0], angle: [0, 0, 0],
    worldOrCellDesc: '3c:Skyrim.esm', baseDesc: (0x13bbf + (i % 40)).toString(16) + ':Skyrim.esm',
    isDead: false, inventory: { entries: [] }
  });
}
let hideNpcs = false;

const reads = {};           // property -> count
let counting = false;
function count(k) { if (counting) { reads[k] = (reads[k] || 0) + 1; } }

let away = -1;              // an id left off the online list (#8152)
const unanswered = new Set();   // the calls answered only quietly, named at the end
const mp = standInEngine({
  get: function (id, k) {
    count(k);
    if (id === 0 && k === 'onlinePlayers') { return ids.filter(function (a) { return a !== away; }); }
    if (hideNpcs && id >= 0x00100000 && id < 0x00100000 + NPCS) { return undefined; }
    const row = store.get(id);
    if (!row) { return undefined; }
    // The engine hands an appearance back parsed, a fresh object each time.
    if (k === 'appearance') { return row.appearanceDump ? JSON.parse(row.appearanceDump) : null; }
    if (k === 'locationalData') { return { cellOrWorldDesc: row.worldOrCellDesc, pos: row.pos.slice(), rot: row.angle.slice() }; }
    const v = row[k];
    return (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
  },
  set: function (id, k, v) {
    count('set:' + k);
    const row = store.get(id) || {};
    row[k] = v;
    store.set(id, row);
  },
  makeProperty: function () { },
  makeEventSource: function () { },
  // The engine answers with everything in the grid squares around a position,
  // NPCs included; a town square holds a few hundred. The first 300 stand in.
  getNeighborsByPosition: function () { return hideNpcs ? ids.slice() : ids.concat(npcIds.slice(0, 300)); },
  callPapyrusFunction: function () { return undefined; },
  getDescFromId: function (id) { return (id >>> 0).toString(16) + ':Skyrim.esm'; },
  getIdFromDesc: function () { return 0; },
  getNpcAIState: function (id) {
    const row = store.get(id);
    if (!row) { throw new Error('Form with id ' + id + " doesn't exist"); }
    return { isHuman: row.profileId > 0, profileId: row.profileId || -1, lifeGeneration: 0, isDead: !!row.isDead, isDisabled: false };
  },
  sendCustomPacket: function () { },
  findFormsByPropertyValue: function () { return []; },
  place: function () { return 0; },
  lookupEspmRecordById: function () { return { record: null }; },
  getEspmLoadOrder: function () { return ['Skyrim.esm', 'Update.esm']; },
  clear: function () { }
}, { quiet: function (name) { unanswered.add(name); } });

// -------------------------------------------------------- timers and requires
const intervals = [];
let lineOf = function () { return 0; };
function where() {
  const s = String(new Error().stack).split('\n');
  for (let i = 0; i < s.length; i++) {
    const m = /gamemode\.js:(\d+)/.exec(s[i]);
    if (m) { return Number(m[1]); }
  }
  return 0;
}
function fakeSetInterval(fn, ms) {
  const row = { fn: fn, ms: Number(ms) || 0, line: where(), cleared: false };
  intervals.push(row);
  return row;
}
function fakeClearInterval(row) { if (row && typeof row === 'object') { row.cleared = true; } }

const sent = [];            // bodies the gamemode posted, by path
function fakeHttp() {
  return {
    request: function (opts, cb) {
      const chunks = [];
      const req = {
        on: function () { return req; }, setTimeout: function () { return req; },
        destroy: function () { }, write: function (b) { chunks.push(String(b)); },
        end: function (b) {
          if (b) { chunks.push(String(b)); }
          sent.push({ path: (opts && opts.path) || '', body: chunks.join('') });
          // Answer at once, so a sender that waits for the answer (the voice
          // feed never has two in flight) sends again on its next pass.
          if (typeof cb === 'function') {
            const res = { statusCode: 200, resume: function () { },
                          on: function (ev, fn) { if (ev === 'end') { fn(); } return res; },
                          setEncoding: function () { } };
            try { cb(res); } catch (e) { }
          }
        }
      };
      return req;
    },
    get: function () { const r = { on: function () { return r; }, setTimeout: function () { return r; }, destroy: function () { } }; return r; },
    createServer: function () { return { listen: function () { }, on: function () { } }; }
  };
}
// THE LOOP'S CLOCK (#5438). The minute line's busy share is Node's own count of
// the time the event loop waited and the time it did not. For its check below
// the test moves both counts (loopAt, in ms), with no real work and no real
// wait: a real 100 ms timer was already due when a busy runner held the
// process up, so the loop never waited and the line rightly read 100%. Off
// that check (loopAt null) the gamemode gets Node's real count.
const perfHooks = require('perf_hooks');
let loopAt = null;
function loopUse(prev) {
  if (loopAt === null) { return perfHooks.performance.eventLoopUtilization(prev); }
  const idle = loopAt.idle - (prev ? prev.idle : 0), active = loopAt.active - (prev ? prev.active : 0);
  return { idle: idle, active: active, utilization: active / (idle + active) };
}
function fakeRequire(name) {
  if (name === 'http' || name === 'https') { return fakeHttp(); }
  if (name === 'perf_hooks') {
    return { performance: { eventLoopUtilization: loopUse }, monitorEventLoopDelay: perfHooks.monitorEventLoopDelay };
  }
  if (name === 'child_process') { return { exec: function () { }, spawn: function () { return { on: function () { } }; } }; }
  return require(name);
}

// THE CLOCK (#5431). A timer is measured as it runs on the server: each run
// is its own interval later than the one before, so whatever a timer does
// once a second, or once a minute, counts as often as it really happens and
// no more. Off the measurement (clockAt null) the gamemode reads the real
// clock, which the minute line's checks below need. Frozen, two passes see
// the same time, so the NPC comparison compares the NPCs and nothing else
// (needsTick read 141 one run and 140 the next as its bands moved with the
// real clock between the two passes).
let clockAt = null;
class Clock extends Date {
  constructor(...a) { if (a.length) { super(...a); } else { super(clockAt === null ? Date.now() : clockAt); } }
  static now() { return clockAt === null ? Date.now() : clockAt; }
}

// THE TIMER CLOCK. guard() and counted() time a handler with process.hrtime.
// For the minute line's own checks below, a handler "takes 5 ms" by moving
// this clock 5 ms (hrAt, in ms), not by spinning for 5 ms of wall time: on
// a machine busy with other harnesses a spin of 5 ms was timed at more, and
// slowOne read over 70 ms for 10 runs (the gate runs four at once). Off those
// checks (hrAt null) the gamemode gets the real hrtime.
let hrAt = null;
function fakeHrtime(prev) {
  if (hrAt === null) { return prev ? process.hrtime(prev) : process.hrtime(); }
  const ns = BigInt(Math.round(hrAt * 1e6));
  const now = [Number(ns / 1000000000n), Number(ns % 1000000000n)];
  if (!prev) { return now; }
  let ds = now[0] - prev[0], dn = now[1] - prev[1];
  if (dn < 0) { ds--; dn += 1e9; }
  return [ds, dn];
}
fakeHrtime.bigint = function () { return hrAt === null ? process.hrtime.bigint() : BigInt(Math.round(hrAt * 1e6)); };
const sandboxProcess = new Proxy(process, {
  get: function (t, k) {
    if (k === 'hrtime') { return fakeHrtime; }
    const v = t[k];
    return typeof v === 'function' ? v.bind(t) : v;
  }
});

const quiet = { log: function () { }, error: function () { }, warn: function () { }, info: function () { } };
const sandbox = {
  mp: mp, require: fakeRequire, console: QUIET ? quiet : console, process: sandboxProcess, Buffer: Buffer,
  setInterval: fakeSetInterval, clearInterval: fakeClearInterval,
  setTimeout: function () { return { unref: function () { } }; }, clearTimeout: function () { },
  setImmediate: function () { }, Date: Clock, URL: URL, TextEncoder: TextEncoder, TextDecoder: TextDecoder
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');
let loadErr = null;
try { vm.runInContext(src, sandbox, { filename: 'gamemode.js' }); }
catch (e) { loadErr = e; }
yes('the whole gamemode loads against the stand-in' + (loadErr ? ' (it threw: ' + loadErr.message + ')' : ''), !loadErr);

// Each timer's name: the guard name if it has one, else the nearest block
// marker above its line.
const lines = src.split('\n');
function nameOf(row) {
  const at = row.line - 1;
  const own = /guard\('([A-Za-z]+)'/.exec(lines[at] || '');
  if (own) { return own[1]; }
  const g = /__thornswood([A-Za-z]+)\s*=\s*(\{\s*timer:\s*)?setInterval/.exec(lines[at] || '');
  if (g) { return g[1]; }
  for (let i = at; i > 0 && i > at - 4000; i--) {
    const m = /^\/\/ ==== thornswood ([a-z0-9 ,'-]+?) ====$/.exec(lines[i]);
    if (m && !/^end /.test(m[1])) { return m[1]; }
  }
  return 'line ' + row.line;
}

// ------------------------------------------------------------------- measure
function time(fn, runs, every) {
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < runs; i++) { clockAt += every; try { fn(); } catch (e) { } }
  return Number(process.hrtime.bigint() - t0) / 1e6;
}

const live = intervals.filter(function (r) { return !r.cleared && r.ms > 0; });
yes('the gamemode starts its timers (' + live.length + ' found)', live.length >= 10);

const table = [];
clockAt = Date.now();
live.forEach(function (row) {
  for (let w = 0; w < 5; w++) { clockAt += row.ms; try { row.fn(); } catch (e) { } }   // warm
  for (const k in reads) { delete reads[k]; }
  const runs = Math.max(20, Math.min(400, Math.round(20000 / row.ms)));
  counting = true;
  const ms = time(row.fn, runs, row.ms);
  counting = false;
  let got = 0, wrote = 0;
  for (const k in reads) { if (/^set:/.test(k)) { wrote += reads[k]; } else { got += reads[k]; } }
  const perSec = 1000 / row.ms;
  table.push({ name: nameOf(row), line: row.line, every: row.ms, msRun: ms / runs,
               coreShare: (ms / runs) * perSec / 10, readsSec: got / runs * perSec,
               setsSec: wrote / runs * perSec,
               reads: Object.assign({}, reads), runs: runs, row: row });
});
table.sort(function (a, b) { return b.coreShare - a.coreShare; });

console.log('');
console.log('The gamemode\'s timers with ' + PEOPLE + ' people on and ' + NPCS + ' NPCs, costliest first:');
console.log('  ' + 'timer'.padEnd(26) + 'every'.padStart(8) + 'ms/run'.padStart(9) +
            '% core'.padStart(8) + 'reads/s'.padStart(9) + 'sets/s'.padStart(8) + '   line');
table.forEach(function (t) {
  console.log('  ' + t.name.slice(0, 25).padEnd(26) + (t.every + 'ms').padStart(8) +
              t.msRun.toFixed(3).padStart(9) + t.coreShare.toFixed(2).padStart(8) +
              Math.round(t.readsSec).toString().padStart(9) +
              (Math.round(t.setsSec * 10) / 10).toString().padStart(8) + '   ' + t.line);
});
const total = table.reduce(function (s, t) { return s + t.coreShare; }, 0);
const totalReads = table.reduce(function (s, t) { return s + t.readsSec; }, 0);
const totalSets = table.reduce(function (s, t) { return s + t.setsSec; }, 0);
console.log('  ' + 'all of them'.padEnd(26) + ''.padStart(17) + total.toFixed(2).padStart(8) +
            Math.round(totalReads).toString().padStart(9) + (Math.round(totalSets * 10) / 10).toString().padStart(8));
const heaviest = table.slice().sort(function (a, b) { return b.readsSec - a.readsSec; })[0];
console.log('  most engine reads: ' + heaviest.name + ', ' + Math.round(heaviest.readsSec) +
            ' a second: ' + Object.keys(heaviest.reads).sort(function (a, b) {
              return heaviest.reads[b] - heaviest.reads[a];
            }).map(function (k) {
              return k + ' ' + Math.round(heaviest.reads[k] / heaviest.runs * 1000 / heaviest.every) + '/s';
            }).join(', '));
if (unanswered.size) { console.log('  (stand-in answered quietly for: ' + Array.from(unanswered).join(', ') + ')'); }
console.log('');

// --------------------------------------------------------------- the NPCs
// Issue #963. The timers only ever walk the people online, so the NPCs cost
// the gamemode nothing a tick: every timer makes the same engine reads with
// the 6,000 in the world as with none. A timer that starts walking the world
// fails here, by name.
// Issue #1983: the share of a core above is wall time on a shared machine, so it
// is printed, not checked (it read 3.74% on main and passed on a branch with no
// change, on One on 5 Oct, while other builds ran). What is checked is the work
// a tick does: engine reads and sets a second. Measured on One, 10 Oct 2026,
// origin/main 2d9a64e, 6,000 NPCs: PEOPLE=5 234/s, PEOPLE=20 887/s,
// PEOPLE=50 2193/s (about 43.5 a person plus 16). The bound is 45 a person
// plus 20, so one more read a person on the voice feed's 200 ms pass fails it.
// Issue #5431, 12 Nov 2026: this harness had not loaded the gamemode since
// #5280, and main had grown to 1106 with 20 people: the P panel's cart check
// read every near person's profile id again (228 a pass), the bleed asked
// everybody whether they were dead before whether they bled, and the voice
// feed read who everybody is five times a second. Fixed, and measured on the
// clock above (timers that act once a second or a minute now count as often
// as they do on the server): PEOPLE=5 224/s, 20 844/s, 50 2084/s.
// Issue #5283, 7 Dec 2026: main had grown back to 282, 1065 and 2632. The fire
// tick read where somebody stands four times a pass (once a pass since #8321),
// and the social tick read it three times (the Near you list, the party list,
// the board panel) and the injury record twice. Measured 13 Dec on origin/main
// e959017: 222, 822 and 2022; with the social tick's once a pass: 202, 742
// and 1822.
const workSec = totalReads + totalSets, workBound = 45 * PEOPLE + 20;
console.log('  (share of a core is wall time, shown only: ' + total.toFixed(2) + '%)');
yes('the whole of the gamemode\'s timers make at most ' + workBound + ' engine reads and sets a second with ' +
    PEOPLE + ' people and ' + NPCS + ' NPCs (' + Math.round(workSec) + ')', workSec <= workBound);
if (NPCS) {
  const moved = [];
  table.forEach(function (t) {
    function one() {
      for (const k in reads) { delete reads[k]; }
      counting = true; try { t.row.fn(); } catch (e) { } counting = false;
      let n = 0; for (const k in reads) { n += reads[k]; }
      return n;
    }
    one();                                  // settle anything a first pass does once
    const withNpcs = one();
    hideNpcs = true;
    const without = one();
    hideNpcs = false;
    if (withNpcs !== without) { moved.push(t.name + ' ' + without + ' -> ' + withNpcs); }
  });
  yes('no timer reads more of the engine because the NPCs are on' + (moved.length ? ' (' + moved.join(', ') + ')' : ''),
      moved.length === 0);

  // The handlers the NPCs can set off by themselves: a death (an NPC killed in
  // a fight nobody started), and a press on one. Timed per call.
  function perCall(name, fn, n) {
    const f = sandbox.mp[name];
    if (typeof f !== 'function') { return -1; }
    for (const k in reads) { delete reads[k]; }
    counting = true;
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < n; i++) { try { fn(f, i); } catch (e) { } }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6 / n;
    counting = false;
    let work = 0; for (const k in reads) { work += reads[k]; }
    perCallWork[name] = work / n;
    return ms;
  }
  const perCallWork = {};
  const deathMs = perCall('onDeath', function (f, i) { f(npcIds[i % npcIds.length], 0); }, 2000);
  const pressMs = perCall('onActivate', function (f, i) { f(npcIds[i % npcIds.length], ids[i % ids.length]); }, 2000);
  console.log('  an NPC dying costs ' + deathMs.toFixed(3) + ' ms, a press on one ' + pressMs.toFixed(3) + ' ms');
  // Issue #1983: the milliseconds above are wall time, shown only. Checked is
  // the work per call: engine reads and sets. Measured 22 Dec 2026, main
  // bf78c26f1: 10 a death, 2 a press, and a death's bound is that plus one. A
  // death read as 4 before #9753 because the stand-in answered nothing for
  // getServerSettings and getNpcAIState, so the dungeon body roll never
  // started and the record of the death stopped halfway.
  const deathWork = perCallWork.onDeath, pressWork = perCallWork.onActivate;
  console.log('  engine reads and sets: ' + deathWork + ' a death, ' + pressWork + ' a press');
  yes('an NPC\'s death makes at most 11 engine reads and sets (' + deathWork + ')',
      deathMs >= 0 && deathWork <= 11);
  yes('a press on an NPC makes at most 2 engine reads and sets (' + pressWork + ')',
      pressMs >= 0 && pressWork <= 2);
}

// ------------------------------------------------------------ one timer's pass
function passOf(row) {
  for (const k in reads) { delete reads[k]; }
  sent.length = 0;
  counting = true; try { row.fn(); } catch (e) { } counting = false;
  return Object.assign({}, reads);
}
function byName(n) { return table.filter(function (t) { return t.name === n; })[0]; }
function rowFor(n) {
  return live.filter(function (r) { return nameOf(r) === n; })[0];
}

// ------------------------------------------------------------- the fire tick
// #5283: each of the fire tick's four measures (the fire, the HUD's square,
// the band somebody moves in, the tent) read where they stand by itself:
// four positions and four cells a person, every second, until #8321 read it
// once a pass. Held here.
const fire = rowFor('fireTick');
yes('the fire tick is found', !!fire);
if (fire) {
  passOf(fire);
  const f = passOf(fire);
  yes('the fire tick reads where each person stands once a pass (' + (f.pos || 0) + ' positions, ' +
      (f.worldOrCellDesc || 0) + ' cells for ' + PEOPLE + ')', (f.pos || 0) <= PEOPLE && (f.worldOrCellDesc || 0) <= PEOPLE);
}

// ----------------------------------------------------------- the social tick
// The costliest timer before #385: every person's panel asked the engine for
// every other person's name, profile id and journals, each pass.
const social = rowFor('socialTick');
yes('the social tick is found', !!social);
if (social) {
  const r = passOf(social);
  console.log('  social tick, one pass: ' + (r.appearance || 0) + ' appearance, ' +
              (r.profileId || 0) + ' profile id, ' + (r.thornswoodSocial || 0) + ' journal reads, ' +
              (r.onlinePlayers || 0) + ' online lists');
  yes('it reads each person\'s appearance once a pass (' + (r.appearance || 0) + ' for ' + PEOPLE + ')',
      (r.appearance || 0) <= PEOPLE);
  yes('and each profile id once (' + (r.profileId || 0) + ')', (r.profileId || 0) <= PEOPLE);
  yes('a pass where nobody\'s record changed reads nobody\'s social record, journals and all (' +
      (r.thornswoodSocial || 0) + ' for ' + PEOPLE + ' with ' + JOURNALS.join(',') + ')', (r.thornswoodSocial || 0) === 0);
  yes('and the online list once (' + (r.onlinePlayers || 0) + ')', (r.onlinePlayers || 0) <= 1);
  // #5283: the Near you list, the party list and the notice board panel each
  // read where everybody stands, and the look prompt read the injury record
  // once for the scar and once for the care: three of each a person a pass.
  yes('it reads where each person stands once a pass (' + (r.pos || 0) + ' positions, ' +
      (r.worldOrCellDesc || 0) + ' cells for ' + PEOPLE + ')', (r.pos || 0) <= PEOPLE && (r.worldOrCellDesc || 0) <= PEOPLE);
  yes('and each injury record once (' + (r.thornswoodHurt || 0) + ')', (r.thornswoodHurt || 0) <= PEOPLE);
  // #5283: who drives a trade cart was worked out again for every pair on
  // every Near you list; it is worked out once a pass.
  const carts = sandbox.__thornswoodTradeCarts;
  let driversAsked = 0, drivingAsked = 0, nearRows = 0;
  if (carts) {
    const drivers0 = carts.drivers, driving0 = carts.driving;
    carts.drivers = function () { driversAsked++; return drivers0.apply(this, arguments); };
    carts.driving = function () { drivingAsked++; return driving0.apply(this, arguments); };
    try { passOf(social); } finally { carts.drivers = drivers0; carts.driving = driving0; }
    ids.forEach(function (a) { const n = mp.get(a, 'thornswoodNear'); nearRows += Object.keys((n && n.w) || {}).length; });
  }
  yes('who drives a cart is worked out once a pass, not once for each of the ' + nearRows +
      ' rows on the Near you lists (' + driversAsked + ' lists, ' + drivingAsked + ' single asks)',
      !!carts && nearRows > 0 && driversAsked === 1 && drivingAsked === 0);
  const t = byName('socialTick');
  yes('its engine reads a second stay under ten a person (' + Math.round(t.readsSec) + ' for ' + PEOPLE + ')',
      t.readsSec < PEOPLE * 10);
  yes('nor in any of the timed runs (' + (t.reads.thornswoodSocial || 0) + ' in ' + t.runs + ' passes)',
      (t.reads.thornswoodSocial || 0) === 0);

  // #8152: what changes the record reaches the next pass without the tick
  // reading it back.
  const S0 = sandbox.__thornswoodSocial;
  const sets = {};
  const setBefore = mp.set;
  function passSeeing() {
    for (const k in sets) { delete sets[k]; }
    mp.set = function (id, k, v) { if (k === 'thornswoodSocialJournals') { sets[id] = JSON.stringify(v); } return setBefore(id, k, v); };
    try { return passOf(social); } finally { mp.set = setBefore; }
  }
  const saved = S0 && S0.writePage ? S0.writePage(ids[1], 'j1_0', 'p0_0', 'Saved', 'a page saved between passes') : 'no writePage';
  const r2 = passSeeing();
  yes('a page saved between passes reaches its owner on the next pass (' + JSON.stringify(saved) + ')',
      saved === '' && /a page saved between passes/.test(sets[ids[1]] || ''));
  yes('and everybody it is shared with', ids.every(function (a) { return /a page saved between passes/.test(sets[a] || ''); }));
  yes('with no social record read back (' + (r2.thornswoodSocial || 0) + ')', (r2.thornswoodSocial || 0) === 0);

  away = ids[2];
  passOf(social);
  away = -1;
  const r3 = passOf(social);
  yes('somebody who comes back on is read once, fresh (' + (r3.thornswoodSocial || 0) + ')', (r3.thornswoodSocial || 0) === 1);

  mp.set = function (id, k, v) { if (id === ids[1] && k === 'thornswoodSocial') { setBefore(id, k, v); throw new Error('refused'); } return setBefore(id, k, v); };
  try { S0.toggleNamesAll(ids[1]); } finally { mp.set = setBefore; }
  const r4 = passOf(social);
  yes('a write that failed is read back fresh on the next pass, once (' + (r4.thornswoodSocial || 0) + ')',
      (r4.thornswoodSocial || 0) === 1);
  yes('and then held again (' + (passOf(social).thornswoodSocial || 0) + ')', (passOf(social).thornswoodSocial || 0) === 0);

  // Held is only right while nothing else sets the record.
  const setsOfIt = [];
  fs.readdirSync(path.join(path.dirname(SRC), 'gamemode')).forEach(function (f) {
    if (!/\.ts$/.test(f)) { return; }
    const text = fs.readFileSync(path.join(path.dirname(SRC), 'gamemode', f), 'utf8');
    const re = /mp\.set\([^;]*?(SOCIAL_PROPERTY|'thornswoodSocial')\s*,/g;
    let m;
    while ((m = re.exec(text))) { setsOfIt.push(f + ': ' + m[0]); }
    if (f !== 'social.ts' && /['"]thornswoodSocial['"]/.test(text)) { setsOfIt.push(f + ' names the property'); }
  });
  yes('nothing but the social block\'s write() sets the social record (' + setsOfIt.join('; ') + ')',
      setsOfIt.length === 1 && /^social\.ts: mp\.set\(actorId, SOCIAL_PROPERTY,$/.test(setsOfIt[0]));

  // A name is not held between passes: a rename shows on the next pass, and a
  // command between passes (outside the tick) reads fresh. Person 2 is a
  // friend of person 0, so person 0's panel names them.
  const S = sandbox.__thornswoodSocial;
  const target = store.get(ids[2]);
  const d = JSON.parse(target.appearanceDump); d.name = 'Newname';
  target.appearanceDump = JSON.stringify(d);
  const was = {};
  const origSet = mp.set;
  mp.set = function (id, k, v) { if (k === 'thornswoodSocialView') { was[id] = v; } return origSet(id, k, v); };
  try { social.fn(); } finally { mp.set = origSet; }
  const panel = was[ids[0]];
  const named = panel && panel.friends && panel.friends.filter(function (f) { return f.name === 'Newname'; })[0];
  yes('a renamed friend shows by the new name on the next pass', !!named && named.on === true);
  const found = S && S.findPerson ? S.findPerson('Newname') : null;
  yes('outside the tick, finding somebody by name reads fresh', !S || !S.findPerson || (found && found.actorId === ids[2]));
}

// ---------------------------------------------------------- the voice feed
const feed = live.filter(function (r) { return r.ms === 200; })[0];
yes('the voice feed is a 200 ms timer', !!feed);
if (feed) {
  function pass1() {
    const r = passOf(feed);
    const last = sent.filter(function (s) { return s.path === '/positions'; }).pop();
    return { reads: r, body: last ? JSON.parse(last.body) : null };
  }
  const p = pass1();
  console.log('  voice feed, one pass: ' + (p.reads.appearance || 0) + ' appearance and ' +
              (p.reads.profileId || 0) + ' profile id reads for ' + PEOPLE + ' people');
  yes('the voice feed reads each appearance once a pass, not twice (' + (p.reads.appearance || 0) + ')',
      (p.reads.appearance || 0) <= PEOPLE);
  yes('and each profile id once, not twice (' + (p.reads.profileId || 0) + ')',
      (p.reads.profileId || 0) <= PEOPLE);
  const b = p.body;
  yes('it still sends a row for every person', !!b && b.who && b.who.length === PEOPLE);
  const r1 = b && b.who && b.who[1];
  const want = store.get(ids[1]);
  yes('each row carries profile id, position, facing, cell, name and party',
      !!r1 && r1.profileId === want.profileId && JSON.stringify(r1.pos) === JSON.stringify(want.pos) &&
      r1.angleZ === want.angle[2] && r1.cell === want.worldOrCellDesc &&
      r1.name === 'Person 1' && r1.party === '');
  want.pos = [9, 8, 7];
  const q = pass1();
  const moved = q.body && q.body.who && q.body.who[1];
  yes('the position is read fresh on every pass', !!moved && JSON.stringify(moved.pos) === '[9,8,7]');

  // #5431: who somebody is (profile id and name) is read once a second a
  // person, not on every 200 ms pass; the appearance is a whole document.
  // Five passes on the clock are one second.
  const second = { appearance: 0, profileId: 0 };
  for (let i = 0; i < 5; i++) {
    clockAt += 200;
    const r = pass1().reads;
    second.appearance += r.appearance || 0; second.profileId += r.profileId || 0;
  }
  yes('the voice feed reads each appearance and profile id once a second (' + second.appearance + ' and ' +
      second.profileId + ' in five passes for ' + PEOPLE + ')',
      second.appearance === PEOPLE && second.profileId === PEOPLE);
  const d1 = JSON.parse(want.appearanceDump); d1.name = 'Renamed';
  want.appearanceDump = JSON.stringify(d1);
  let renamedBy = -1;
  for (let i = 1; i <= 5 && renamedBy < 0; i++) {
    clockAt += 200;
    const b2 = pass1().body;
    const row1 = b2 && b2.who && b2.who.filter(function (w) { return w.actor === ids[1]; })[0];
    if (row1 && row1.name === 'Renamed') { renamedBy = i; }
  }
  yes('and a new name is sent within a second (pass ' + renamedBy + ' of 5)', renamedBy >= 1 && renamedBy <= 5);
}

// ------------------------------------------------------------ the minute line
// The real clock again: the checks below wait on it.
clockAt = null;
const beat = sandbox.__thornswoodServerBeat;
yes('the server\'s minute line is running', !!beat && typeof beat.beat === 'function');
if (beat) {
  const logged = [];
  const logFile = path.join(scratch, 'thornswood.log');
  let before = '';
  try { before = fs.readFileSync(logFile, 'utf8'); } catch (e) { before = ''; }
  // A handler that takes 5 ms on the timer clock, run ten times through
  // guard(), shows as 50 ms.
  hrAt = 0;
  sandbox.__tickSpend = function (ms) { hrAt += ms; };
  const slow = vm.runInContext("guard('slowOne', function () { __tickSpend(5); })", sandbox);
  for (let i = 0; i < 10; i++) { slow(); }
  beat.beat();
  let after = '';
  try { after = fs.readFileSync(logFile, 'utf8'); } catch (e) { after = ''; }
  const line = after.slice(before.length).split('\n').filter(function (l) { return / server: /.test(l); })[0] || '';
  console.log('  ' + line.replace(/^\S+ \S+ /, ''));
  yes('it says how many are on and the process\'s share of a core', /\d+ on, process \d+(\.\d)?% of one core/.test(line));
  yes('and how busy the event loop was, from Node\'s real count', /, busy \d+\.\d%, gamemode /.test(line));
  yes('and how late the event loop ran', /loop late p50 [\d.]+ms p99 [\d.]+ms worst \d+ms/.test(line));
  const m = /slowOne (\d+)ms\/10 worst ([\d.]+)ms/.exec(line);
  yes('and the costliest handlers: slowOne took 50 ms over 10 runs, worst 5',
      !!m && Number(m[1]) === 50 && Number(m[2]) === 5);
  const handler = vm.runInContext("guard('answers', function (a) { return a * 2; })", sandbox);
  yes('guard still hands back what the handler returns', handler(21) === 42);
  const thrower = vm.runInContext("guard('throws', function () { throw new Error('x'); })", sandbox);
  let escaped = false;
  try { yes('and undefined when it throws, never letting it out', thrower() === undefined); }
  catch (e) { escaped = true; }
  yes('nothing a handler throws escapes guard', !escaped);

  // #385, 20 Oct: the shared NPC runtime's own timers are counted too, under
  // "npc <task>", through the timers the startup hands it.
  const npcStep = vm.runInContext("counted('npc backgroundTick', function (a) { __tickSpend(5); return a + 1; })", sandbox);
  let gave = 0;
  for (let i = 0; i < 4; i++) { gave = npcStep(i); }
  const npcThrows = vm.runInContext("counted('npc throws', function () { throw new Error('y'); })", sandbox);
  let handedOn = false;
  try { npcThrows(); } catch (e) { handedOn = e && e.message === 'y'; }
  let before2 = '';
  try { before2 = fs.readFileSync(logFile, 'utf8'); } catch (e) { before2 = ''; }
  beat.beat();
  let after2 = '';
  try { after2 = fs.readFileSync(logFile, 'utf8'); } catch (e) { after2 = ''; }
  const line2 = after2.slice(before2.length).split('\n').filter(function (l) { return / server: /.test(l); })[0] || '';
  console.log('  ' + line2.replace(/^\S+ \S+ /, ''));
  const n = /npc backgroundTick (\d+)ms\/4 worst ([\d.]+)ms/.exec(line2);
  yes('an NPC runtime step shows on the minute line: 20 ms over 4 runs, worst 5',
      !!n && Number(n[1]) === 20 && Number(n[2]) === 5);
  yes('and counts in the gamemode share, not the engine\'s', /gamemode (\d+\.\d)%/.test(line2) &&
      Number(/gamemode (\d+\.\d)%/.exec(line2)[1]) > 0);
  yes('a counted step still hands back what it returned', gave === 4);
  yes('and hands on what it throws, as the runtime\'s own timer did', handedOn);
  hrAt = null;   // the real timer clock again
  const startup = fs.readFileSync(SRC, 'utf8');
  yes('the NPC startup hands the runtime counted timers',
      /startSharedNpcServerRuntime\(\s*mp, \{setTimeout:\(fn,delay\)=>setTimeout\(counted\('npc '\+\(fn\.npcRuntimeTask\|\|'task'\),fn\),delay\), clearTimeout\}/.test(startup));
}

// #5053: one "net:" line a person a minute, from the engine's transport. The
// stand-in hands back what the fork's mp.getConnectionStats gives: byte counts
// that run from the connect, so the line's rates are the minute's difference.
if (beat) {
  const logFile = path.join(scratch, 'thornswood.log');
  const netLinesOf = function () {
    let before = '';
    try { before = fs.readFileSync(logFile, 'utf8'); } catch (e) { before = ''; }
    beat.beat();
    let after = '';
    try { after = fs.readFileSync(logFile, 'utf8'); } catch (e) { after = ''; }
    return after.slice(before.length).split('\n').filter(function (l) { return / net: /.test(l); });
  };
  const stats = {};
  ids.forEach(function (id, i) {
    stats[i] = { lastPingMs: 80 + i, averagePingMs: 75, lowestPingMs: 40, bytesSent: 1000000 * (i + 1),
                 bytesResent: 1000, bytesReceived: 200000, messagesWaiting: 0, messagesToResend: 2,
                 packetLoss: 0, limitedByCongestion: false, createsSent: 40, placedAsPluginsNotSent: 300 };
  });
  const before = { getUserByActor: mp.getUserByActor, getActorRuntimeIdentity: mp.getActorRuntimeIdentity,
                   getConnectionStats: mp.getConnectionStats };
  mp.getUserByActor = function (id) { return ids.indexOf(id); };
  const runtime = ids.map(function (id, i) { return String(100 + i); });
  mp.getActorRuntimeIdentity = function (id) { return runtime[ids.indexOf(id)]; };
  mp.getConnectionStats = function (user) {
    if (!stats[user]) { throw new Error('User with id ' + user + " doesn't exist"); }
    return JSON.parse(JSON.stringify(stats[user]));
  };
  const first = netLinesOf();
  yes('#5053: a net line for each person on, ' + PEOPLE + ' of them', first.length === PEOPLE);
  yes('it says where they stand and their ping, and that the first minute has no rate yet',
      /net: ff000800 in 165a7:Skyrim\.esm at 1000,2000: ping 80ms \(average 75, lowest 40\), its first minute, 0 waiting to send, 2 unacknowledged, loss 0\.0%$/.test(first[0] || ''));
  // A minute later the first person was sent 60 KiB a second and resent 1,
  // their link queued 37 messages and the transport held back.
  stats[0].bytesSent += 60 * 1024 * 60;
  stats[0].bytesResent += 1024 * 60;
  stats[0].bytesReceived += 2 * 1024 * 60;
  stats[0].messagesWaiting = 37;
  stats[0].packetLoss = 0.031;
  stats[0].limitedByCongestion = true;
  // #6253: they walked into a city: 12 creates and 316 references their own
  // plugins already place.
  stats[0].createsSent += 12;
  stats[0].placedAsPluginsNotSent += 316;
  // The beat measures its minute from the clock; hold it to 60 seconds.
  let netNow = Date.now();
  const second = (function () {
    const was = sandbox.Date.now;
    sandbox.Date.now = function () { return netNow; };
    try { netNow += 60000; return netLinesOf(); } finally { sandbox.Date.now = was; }
  })();
  console.log('  ' + (second[0] || '').replace(/^\S+ \S+ /, ''));
  yes('a minute later it gives the minute\'s rates, the queue, the loss and the congestion hold',
      /ping 80ms \(average 75, lowest 40\), sent [\d.]+ KiB\/s, resent [\d.]+ KiB\/s, received [\d.]+ KiB\/s, creates 12 sent and 316 left as placed, 37 waiting to send, 2 unacknowledged, loss 3\.1%, held back by congestion control$/.test(second[0] || ''));
  const rate = /sent ([\d.]+) KiB\/s, resent ([\d.]+) KiB\/s, received ([\d.]+) KiB\/s/.exec(second[0] || '');
  yes('and the rates are the minute\'s difference: 60 KiB/s sent, 1 resent, 2 received (' + (rate ? rate.slice(1).join(', ') : 'none') + ')',
      !!rate && Math.abs(Number(rate[1]) - 60) <= 1.5 && Math.abs(Number(rate[2]) - 1) <= 0.1 && Math.abs(Number(rate[3]) - 2) <= 0.1);
  // Reconnecting to the same actor and user slot can keep the same peer GUID.
  // If the new counters already exceed the old sample they must not be subtracted.
  runtime[0] = "9001";
  stats[0].bytesSent += 200 * 1024;
  stats[0].bytesReceived += 400 * 1024;
  const rejoined = netLinesOf();
  yes('one reconnect starts fresh while everybody else stays online',
      /its first minute/.test(rejoined[0] || '') &&
      /sent 0\.0 KiB\/s/.test(rejoined[1] || ''));
  yes('the runtime identity only selects the sample and never appears in the log',
      rejoined.length === PEOPLE && !rejoined.some(function (line) { return line.includes("9001"); }));

  const get = mp.get;
  mp.get = function (id, key) {
    if (id === 0 && key === 'onlinePlayers') return [];
    return get.apply(this, arguments);
  };
  const empty = netLinesOf();
  mp.get = get;
  const afterEmpty = netLinesOf();
  yes('an idle tick clears cached connection samples without logging a connection',
      empty.length === 0 && afterEmpty.length === PEOPLE &&
      afterEmpty.every(function (line) { return line.includes('its first minute'); }));

  mp.getActorRuntimeIdentity = before.getActorRuntimeIdentity;
  const unknown = netLinesOf();
  yes('without a runtime identity the server still reports ping but cannot compare counters',
      unknown.length === PEOPLE && unknown.every(function (line) {
        return line.includes('rate not measured') && line.includes('ping');
      }));

  // A person the transport no longer knows is left out, never a broken line.
  delete stats[1];
  const third = netLinesOf();
  yes('a person the engine no longer knows is left out', third.length === PEOPLE - 1 &&
      !third.some(function (l) { return / net: ff000801 /.test(l); }));
  // An engine without the call says so once, instead of a line per person.
  mp.getConnectionStats = undefined;
  const fourth = netLinesOf();
  yes('an engine without getConnectionStats is named once', fourth.length === 1 &&
      / net: not measured; this engine has no getConnectionStats$/.test(fourth[0]));
  Object.assign(mp, before);
}

function finish() {
  process.chdir(home);
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { }
  // #5431 put this harness on the gate. The move to game\tests (#5976) was
  // branched before that and merged after it, and git took the moved line as a
  // new one, so the harness went back to the nightly only. This check holds it on.
  const excluded = fs.readFileSync(path.join(__dirname, '..', '..', 'tests', 'gate-excluded.txt'), 'utf8');
  yes('this harness is on the build gate (not in tests/gate-excluded.txt, #3009)',
      !/^game\/tests\/test-server-tick-cost\.js\s/m.test(excluded));
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

// #385, 20 Oct: process time undercounts timer work on Windows, so the
// minute line also gives the loop's busy share, read from the clock. The
// loop's clock above is moved by hand, so the share is exact however fast the
// machine is (#5438). Two beats in a row, so a share that is not counted
// afresh from the last beat reads wrong.
if (beat) {
  const logFile = path.join(scratch, 'thornswood.log');
  const busyAfter = function (active, idle) {
    loopAt.active += active; loopAt.idle += idle;
    const before = fs.readFileSync(logFile, 'utf8');
    beat.beat();
    const said = fs.readFileSync(logFile, 'utf8').slice(before.length).split('\n')
      .filter(function (l) { return / server: /.test(l); })[0] || '';
    console.log('  ' + said.replace(/^\S+ \S+ /, ''));
    return (/, busy ([^,]+), gamemode /.exec(said) || [])[1];
  };
  loopAt = { active: 7000, idle: 1000 };
  beat.beat();   // the next beat counts from here
  const quarter = busyAfter(50, 150), most = busyAfter(180, 20);
  loopAt = null;
  yes('the minute line says how busy the event loop was since the last one: 50 ms of 200 is 25.0% (' + quarter + ')',
      quarter === '25.0%');
  yes('and the next one 180 ms of 200, 90.0% (' + most + ')', most === '90.0%');
}
finish();
