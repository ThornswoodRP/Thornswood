'use strict';
/*
  test-6409-staff-down.js

  #6409, staff see who is down and settle it, on the Office tab of the Esc menu
  (the K panel's Office page until Patrick's 14 Dec 2026 answer)
  (buttons, not commands: docs/GAME-SYSTEMS.md). What it holds to:
    - /downstaff is a staff word: somebody who is not staff is told "That one
      is not yours to run.", staff need the proven chat, and the Office page
      carries the card for staff and nobody else.
    - The list: everybody down in the world now, with where they are, the
      time left, and the world or the person who put them down, by name.
    - A person putting somebody down tells the staff in the world at once
      (death.md: that minute is when the question is asked); the world
      putting somebody down does not.
    - Hold the clock stops it: the tick passes a held clock by, their own
      panel says it is held and by whom, and Let the clock run starts it
      again from what it had.
    - Stand up stands them up at a quarter; Wake now lets the death through
      now, the same wake the clock gives. Each is in the staff log, and the
      person is told. Nobody settles their own down.
    - The downed minutes are a staff setting the server keeps: a change sets
      the next person's clock, not a clock already running, is written to
      down-minutes.json and read back at the next load, and a value outside
      1 to 30 whole minutes changes nothing.
    - The K panel draws the card and every button sends the line the server
      reads, Wake now asking twice.

  The real chat command block, staff block, injury and disease block and
  staff down block run over a pretend world, as in test-3167-staff-crafting.js.
  The real K panel runs in a stand-in document. Read only.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };
const src = require('../../tests/gamemode-tables.js').joined(read(process.env.GM || path.join(ROOT, 'game', 'gamemode.js')));
const ui = read(path.join(ROOT, 'game', 'ui', 'thornswood-skills.js'));
// The K view's officePage is the Esc menu's Office tab since 14 Dec 2026: the K panel hands it to the menu.
const menuUi = require('../../tests/fixtures/esc-menu').source();
const treatUi = read(path.join(ROOT, 'game', 'ui', 'thornswood-treat.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(from, to) {
  const a = src.indexOf(from);
  const b = a < 0 ? -1 : src.indexOf(to, a);
  return (a < 0 || b < 0) ? null : src.slice(a, b + to.length);
}

const COMMANDS = slice('const WORDS = [', '// ==== end thornswood chat commands ====');
const STAFF = slice('// ==== thornswood staff ====', '// ==== end thornswood staff ====');
const HURT = slice('// ==== thornswood injury and disease ====', '// ==== end thornswood injury and disease ====');
const DOWN = slice('// ==== thornswood staff down ====', '// ==== end thornswood staff down ====');
const PLACE_ACTORS = slice('\nfunction serverRunId(', '\n  return { made: made, why: why };\n}');
const officeMatch = /^  function officeView\(actorId, profileId\) \{[\s\S]*?^  \}/m.exec(src);
const OFFICE_VIEW = officeMatch && officeMatch[0];
[['the chat command block', COMMANDS], ['the staff block', STAFF], ['the injury and disease block', HURT],
 ['the staff down block', DOWN], ['placeActors', PLACE_ACTORS], ['the Office page\'s view', OFFICE_VIEW]]
  .forEach(function (x) { yes(x[0] + ' is in gamemode.js', !!x[1]); });

if (!COMMANDS || !STAFF || !HURT || !DOWN || !PLACE_ACTORS || !OFFICE_VIEW) {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = 1;
} else {

/* ------------------------------------------------------------- the wiring */
const arrayOf = function (name) {
  const m = new RegExp('const ' + name + ' = \\[([\\s\\S]*?)\\];').exec(COMMANDS);
  return m ? (m[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').match(/'[^']+'/g) || []).map(function (q) { return q.slice(1, -1); }) : null;
};
const WORDS = arrayOf('WORDS'), PLAYER = arrayOf('PLAYER_WORDS');
yes('W1 /downstaff is a word the server answers, and no help names it',
    !!WORDS && WORDS.indexOf('/downstaff') !== -1 && !!PLAYER && PLAYER.indexOf('/downstaff') === -1);
yes('W2 it is in the staff block\'s WORDS_STAFF, so the staff gate is asked first',
    /var WORDS_STAFF = \[[^\]]*'\/downstaff'[^\]]*\]/.test(STAFF));
const cmdAt = STAFF.indexOf("if (word === '/downstaff') {");
yes('W3 and the staff block hands it on only after the staff and proof checks',
    cmdAt > STAFF.indexOf('tell(pid, REFUSED);') && cmdAt > STAFF.indexOf('var why = unproven(cmd, pid);'));
{
  let officeStaff = true;
  const calls = [];
  const office = vm.runInNewContext(OFFICE_VIEW + '\nofficeView;', {
    officesOfProfile: () => ({ jarl: [], court: [], steward: [], guard: [] }),
    jarlClashOf: () => [], stewardHoldsOf: () => [], officesToHold: () => [],
    officeBuildings: () => [], isStaffHere: () => officeStaff, mp: { get: () => [] }, here: () => '',
    LEDGER_HOLDS: [], OFFICE_PEOPLE_MAX: 40, HOLD_TOWN: {}, g: { __thornswoodStaffDown: { staffView: (pid) => { calls.push(pid); return { people: [] }; } } }
  });
  yes('W4 the Office page calls Who is down with the staff profile', !!office(100, 23).down && calls.join(',') === '23');
  officeStaff = false;
  yes('W4 somebody who is not staff has no Office page, so no Who is down', office(100, 23) === null && calls.join(',') === '23');
}

/* -------------------------------------------------------- a pretend world */
const STAFFER = 1001, BJORN = 2002, SERA = 4004, OTHER = 5005, NOBODY = 3003;
const A_STAFF = 0xff000001, A_BJORN = 0xff000002, A_SERA = 0xff000004, A_OTHER = 0xff000005, A_NOBODY = 0xff000003;
const FAR = 1e15;

function world() {
  return {
    online: [A_STAFF, A_BJORN, A_SERA, A_OTHER, A_NOBODY],
    pid: { [A_STAFF]: STAFFER, [A_BJORN]: BJORN, [A_SERA]: SERA, [A_OTHER]: OTHER, [A_NOBODY]: NOBODY },
    name: { [A_STAFF]: 'Aela', [A_BJORN]: 'Bjorn Iron-Hand', [A_SERA]: 'Sera', [A_OTHER]: 'Ulfric', [A_NOBODY]: 'Nobody Special' },
    cell: { [A_STAFF]: 'a:Skyrim.esm', [A_BJORN]: 'a:Skyrim.esm', [A_SERA]: 'a:Skyrim.esm', [A_OTHER]: 'b:Skyrim.esm', [A_NOBODY]: 'a:Skyrim.esm' },
    health: {}, dead: {}, staff: { [STAFFER]: true, [OTHER]: true },
    props: {}, files: {}, writes: [], said: [], hurtSaid: [], records: [], queue: [], timers: [],
    clock: { now: 1800000000000 }
  };
}

function load(w, again) {
  const mp = {
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return w.online.slice(); }
      if (key === 'profileId') { return w.pid[id]; }
      if (key === 'appearance') { return { name: w.name[id] }; }
      if (key === 'isDead') { return !!w.dead[id]; }
      if (key === 'worldOrCellDesc') { return w.cell[id]; }
      if (key === 'pos') { return [0, 0, 0]; }
      if (key === 'angle') { return [0, 0, 0]; }
      if (key === 'percentages') { return { health: w.health[id] === undefined ? 1 : w.health[id], magicka: 0.5, stamina: 0.5 }; }
      const v = (w.props[id] || {})[key];
      return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    },
    set: function (id, key, v) {
      if (key === 'percentages') {
        w.health[id] = v.health;
        // The engine's death once health reaches nothing: the injury block's died().
        if (!(v.health > 0)) { w.dead[id] = true; if (w.box.__thornswoodHurt) { w.box.__thornswoodHurt.died(id); } }
        return;
      }
      (w.props[id] = w.props[id] || {})[key] = JSON.parse(JSON.stringify(v));
    },
    getServerSettings: function () { return { privDir: 'private' }; },
    getUserByActor: function (a) { return w.online.indexOf(a) >= 0 ? 70 + w.online.indexOf(a) : -1; },
    makeProperty: function () { },
    callPapyrusFunction: function () { },
    getDescFromId: function (id) { return id.toString(16) + ':Skyrim.esm'; },
    writeFileWhole: function (p, text) { if (w.refuseWrites) { throw new Error('refused'); } w.files[p] = String(text); }
  };
  const http = {
    request: function (opts, cb) {
      const req = {
        on: function () { return req; }, destroy: function () { },
        end: function (body) {
          if (opts.method === 'GET' && String(opts.path).indexOf('/commands') === 0) {
            const out = JSON.stringify({ commands: w.queue.splice(0, w.queue.length) });
            const h = {};
            const res = { on: function (ev, fn) { h[ev] = fn; return res; }, resume: function () { } };
            cb(res);
            if (h.data) { h.data(out); }
            if (h.end) { h.end(); }
            return;
          }
          let doc = null;
          try { doc = JSON.parse(body); } catch (e) { doc = body; }
          if (opts.path === '/say') { w.said.push({ to: doc.profileId, text: doc.text }); }
          if (cb) { cb({ resume: function () { }, on: function () { } }); }
        }
      };
      return req;
    }
  };
  const fakeFs = {
    readFileSync: function (p) {
      if (Object.prototype.hasOwnProperty.call(w.files, p)) { return w.files[p]; }
      const e = new Error('ENOENT: ' + p); e.code = 'ENOENT'; throw e;
    },
    existsSync: function (p) { return Object.prototype.hasOwnProperty.call(w.files, p); },
    appendFileSync: function (p, text) { w.records.push(JSON.parse(text)); },
    mkdirSync: function () { }, writeFileSync: function () { }, unlinkSync: function () { }
  };
  class FakeDate extends Date { static now() { return w.clock.now; } }
  const box = w.box = (again && w.box) || {
    mp: mp, console: { log: function () { }, error: function () { } }, Buffer: Buffer, Date: FakeDate, Math: Math,
    require: function (n) { return n === 'http' ? http : n === 'fs' ? fakeFs : n === 'path' ? path : require(n); },
    log: function () { }, voicePort: function () { return 7778; },
    guard: function (name, fn) { return fn; },
    setInterval: function (fn, ms) { w.timers.push({ fn: fn, ms: ms }); return w.timers.length; },
    clearInterval: function () { }, setTimeout: function () { return 0; }, clearTimeout: function () { },
    notify: function () { }, say: function (id, line) { w.hurtSaid.push({ id: id, line: line }); },
    idOf: function () { return 0; }, BENCH_BY_BASE: {}, packCount: function () { return 0; }, takeItem: function () { return false; },
    mintedEntry: function () { return false; }, addItem: function () { return false; },
    ORES_BY_BASE: {}, HARVESTS_BY_BASE: {}, CROPS_BY_BASE: {}, FISH_BY_BASE: {},
    HUNTS_BY_BASE: {}, GAME_BY_BASE: {}, ITEM_NAMES: {}, ITEMS: {}, ADMIN_ITEMS: {}, ADMIN_ACTORS: {},
    HALL: { desc: 'Hall:0', pos: [0, 0, 0], rot: [0, 0, 0] },
    PASSAGES: {}, BUILDING_BY_DOOR: {}, BUILDING_NAME: {}, DATA: { cellToHold: {}, capitals: {} }
  };
  if (!again) {
    vm.createContext(box);
    box.globalThis = box;
    box.__thornswoodIsDev = function (p) { return !!w.staff[p]; };
    box.__thornswoodIsAdmin = function () { return false; };
    box.__thornswoodIsAllowed = function () { return true; };
    box.__thornswoodPassSeen = { passes: {}, online: {}, said: {} };
    box.__thornswoodSocial = { findPerson: function () { return { actorId: 0, why: 'Nobody here by that name.' }; },
                               nameOfPerson: function (a) { return w.name[a]; } };
    box.__thornswoodPlaceName = function (desc) { return desc === 'a:Skyrim.esm' ? 'Whiterun, the Whiterun Hold' : 'Riverwood, the Whiterun Hold'; };
    box.__thornswoodCharacter = {
      stateOf: function () { return {}; },
      writeState: function (a, s, redraw) { w.writes.push({ actor: a, redraw: !!redraw }); return s; }
    };
    vm.runInContext(PLACE_ACTORS + '\n' +
                    COMMANDS.split('const WORDS').join('var WORDS').split('const PLAYER_WORDS').join('var PLAYER_WORDS') +
                    '\n' + require('../../tests/fixtures/character-number-source')(src) + '\n' + STAFF, box,
                    { filename: 'gamemode.js (commands, staff)' });
  }
  vm.runInContext(HURT, box, { filename: 'gamemode.js (injury and disease)' });
  vm.runInContext(DOWN, box, { filename: 'gamemode.js (staff down)' });
  w.H = box.__thornswoodHurt;
  w.D = box.__thornswoodStaffDown;
  w.tick = w.timers.filter(function (t) { return t.ms === 1500; })[0];
  w.hurtTick = w.timers.filter(function (t) { return t.ms === 10000; }).slice(-1)[0];
  return w;
}

let nextId = 1;
function run(w, pid, text, proven) {
  const before = w.said.length;
  w.queue.push({ id: 't:' + (nextId++), profileId: pid, name: '', text: text, at: w.clock.now, proven: proven !== false });
  w.tick.fn();
  return w.said.slice(before);
}
function to(lines, pid) { return lines.filter(function (l) { return l.to === pid; }).map(function (l) { return l.text; }).join('\n'); }
function passFor(w, pid) { w.box.__thornswoodPassSeen.passes[pid] = { at: w.clock.now, x: FAR, v: '1.1.102' }; }
function view(w, staffPid) { return w.D.staffView(staffPid); }
function row(v, pid) { return ((v && v.people) || []).filter(function (p) { return p.pid === pid; })[0] || null; }
function minutes(w, m) { w.clock.now += m * 60000; }

const w = load(world());
yes('L1 the blocks load, and the staff down block is on globalThis', !!w.tick && !!w.hurtTick && !!w.D && !!w.H);
[STAFFER, OTHER, NOBODY, BJORN, SERA].forEach(function (p) { passFor(w, p); });

/* -------------------------------------------------------------- the list */
let v = view(w, STAFFER);
yes('V1 nobody is down: the card says so, and the clock is 1 minute', !!v && v.people.length === 0 && v.minutes === 1 &&
    v.least === 1 && v.most === 30);
w.said.length = 0;
w.writes.length = 0;
w.H.goDown(A_SERA, A_BJORN);
yes('V2 Bjorn putting Sera down tells the staff in the world at once, where she is and who did it, and nobody else (' +
    to(w.said, STAFFER) + ')',
    /^Sera is down at Whiterun, the Whiterun Hold, put down by Bjorn Iron-Hand\. This is when the question is asked: Who is down, on the Office tab of the Esc menu/.test(to(w.said, STAFFER)) &&
    /Silence is the temple in 1 minute\./.test(to(w.said, OTHER)) &&
    to(w.said, BJORN) === '' && to(w.said, SERA) === '' && to(w.said, NOBODY) === '');
yes('V2 and the staff in the world have their K panel drawn again, nobody else',
    w.writes.some(function (x) { return x.actor === A_STAFF && x.redraw; }) &&
    w.writes.some(function (x) { return x.actor === A_OTHER; }) &&
    !w.writes.some(function (x) { return x.actor === A_BJORN || x.actor === A_NOBODY; }));
w.said.length = 0;
w.H.goDown(A_BJORN, 0);
yes('V3 the world putting somebody down tells nobody', w.said.length === 0);
minutes(w, 0.25);
v = view(w, STAFFER);
const sera = row(v, SERA), bjorn = row(v, BJORN);
yes('V4 the card lists both, with where, time left and who put them down',
    v.people.length === 2 && !!sera && !!bjorn &&
    sera.name === 'Sera' && sera.where === 'Whiterun, the Whiterun Hold' && sera.left === 45000 && sera.person === true &&
    sera.by === 'Bjorn Iron-Hand' && sera.held === false &&
    bjorn.by === 'the world' && bjorn.person === false && bjorn.left === 45000);

/* ------------------------------------------------------------- the gate */
let got = run(w, NOBODY, '/downstaff hold ' + SERA);
yes('G1 somebody who is not staff is told the line is not theirs, and the clock runs',
    to(got, NOBODY) === 'That one is not yours to run.' && !w.H.read(A_SERA).down.held);
got = run(w, STAFFER, '/downstaff hold ' + SERA, false);
yes('G2 staff on a chat that has not proved who they are are told so, and the clock runs',
    /proved who you are/.test(to(got, STAFFER)) && !w.H.read(A_SERA).down.held);

/* ---------------------------------------------------------- hold and run */
w.hurtSaid.length = 0;
got = run(w, STAFFER, '/downstaff hold ' + SERA);
let rec = w.H.read(A_SERA);
yes('H1 Hold the clock holds it with the time it had, by the staff member (' + to(got, STAFFER) + ')',
    !!rec.down && rec.down.held === true && rec.down.left === 45000 && rec.down.heldBy === 'Aela' &&
    /^Sera's clock is held at 0:45\./.test(to(got, STAFFER)));
yes('H1 Sera is told, and it is in the staff log',
    /^Staff are holding your clock at 0:45 while they ask what happens\./.test(to(got, SERA)) &&
    w.records.some(function (r) { return r.did === 'downhold' && r.who === SERA && r.by === STAFFER; }));
const own = (w.props[A_SERA] || {}).thornswoodTreatView || {};
yes('H2 her own panel says the clock is held and by whom', !!own.down && own.down.held === true &&
    own.down.left === 45000 && own.down.heldBy === 'Aela');
minutes(w, 5);
w.hurtTick.fn();
yes('H3 five minutes on, a held clock has not let the wake through', !!w.H.read(A_SERA).down && !w.dead[A_SERA]);
yes('H3 while Bjorn, whose clock ran, woke at the temple', !w.H.read(A_BJORN).down && !!w.dead[A_BJORN]);
v = view(w, STAFFER);
yes('H4 the card says Sera\'s clock is held, by whom, with what it had',
    row(v, SERA).held === true && row(v, SERA).heldBy === 'Aela' && row(v, SERA).left === 45000 && !row(v, BJORN));
got = run(w, OTHER, '/downstaff hold ' + SERA);
yes('H5 holding a held clock again says who holds it, nothing changed', /held already, by Aela/.test(to(got, OTHER)));
got = run(w, OTHER, '/downstaff run ' + SERA);
rec = w.H.read(A_SERA);
yes('H6 Let the clock run starts it again from what it had (' + to(got, OTHER) + ')',
    !!rec.down && !rec.down.held && rec.down.until === w.clock.now + 45000 &&
    /^Staff let your clock run again: 0:45 until you wake at the temple\./.test(to(got, SERA)) &&
    w.records.some(function (r) { return r.did === 'downrun' && r.who === SERA && r.by === OTHER; }));
minutes(w, 1);
w.hurtTick.fn();
yes('H7 and it runs out as a clock does', !w.H.read(A_SERA).down && !!w.dead[A_SERA]);

/* ------------------------------------------------------ stand up and wake */
w.dead[A_SERA] = false; w.health[A_SERA] = 0.2;
w.dead[A_BJORN] = false; w.health[A_BJORN] = 0.2;
w.H.goDown(A_SERA, A_BJORN);
w.H.goDown(A_BJORN, 0);
got = run(w, STAFFER, '/downstaff up ' + SERA);
yes('U1 Stand up stands her up at a quarter, and she is told (' + to(got, SERA) + ')',
    !w.H.read(A_SERA).down && !w.dead[A_SERA] && w.health[A_SERA] >= 0.25 &&
    to(got, SERA) === 'Staff stood you up. You are back on your feet, still hurt.' &&
    w.records.some(function (r) { return r.did === 'downup' && r.who === SERA; }));
w.health[A_SERA] = 0.2;
w.H.goDown(A_SERA, A_BJORN);
got = run(w, STAFFER, '/downstaff up ' + SERA + ' Reconnected after a fault');
yes('U1 staff reason is sent to the character and kept in the staff record',
    to(got, SERA).indexOf('Reason: Reconnected after a fault.') >= 0 &&
    w.records.some(function (r) { return r.did === 'downup' && r.who === SERA && JSON.stringify(r).indexOf('Reconnected after a fault') >= 0; }));
got = run(w, STAFFER, '/downstaff wake ' + BJORN);
yes('U2 Wake now lets the death through now, the same wake the clock gives (' + to(got, BJORN) + ')',
    !w.H.read(A_BJORN).down && !!w.dead[A_BJORN] && to(got, BJORN) === 'Staff let the wake happen: you wake at the temple.' &&
    w.records.some(function (r) { return r.did === 'downwake' && r.who === BJORN; }));
got = run(w, STAFFER, '/downstaff up ' + SERA);
yes('U3 somebody not down: nothing changed', /Sera is not down, so nothing changed/.test(to(got, STAFFER)));
w.health[A_STAFF] = 0.2;
w.H.goDown(A_STAFF, 0);
const before = JSON.stringify(w.H.read(A_STAFF).down);
['up', 'wake', 'hold'].forEach(function (verb) {
  got = run(w, STAFFER, '/downstaff ' + verb + ' ' + STAFFER);
  yes('U4 nobody settles their own down: ' + verb, /^Not on yourself/.test(to(got, STAFFER)) &&
      JSON.stringify(w.H.read(A_STAFF).down) === before);
});
yes('U4 and their own row on the card has no buttons', row(view(w, STAFFER), STAFFER).self === true &&
    row(view(w, OTHER), STAFFER).self === false);
got = run(w, STAFFER, '/downstaff up 7777');
yes('U5 somebody not in the world: nothing changed', /not in the world now, so nothing changed/.test(to(got, STAFFER)));

/* ------------------------------------------------------- the downed minutes */
const runningUntil = w.H.read(A_STAFF).down.until;
['0', '31', '2.5', 'three', ''].forEach(function (bad) {
  got = run(w, OTHER, '/downstaff minutes ' + bad);
  yes('M1 "' + bad + '" is not a downed clock, nothing changed', /whole number of minutes from 1 to 30\. Nothing changed\./.test(to(got, OTHER)) &&
      w.H.DOWN.minutes === 1 && !w.files['private/down-minutes.json']);
});
got = run(w, OTHER, '/downstaff minutes 3');
yes('M2 3 minutes is set, kept by the server, and in the staff log (' + to(got, OTHER) + ')',
    w.H.DOWN.minutes === 3 && JSON.parse(w.files['private/down-minutes.json'] || '{}').minutes === 3 &&
    /^The downed clock is 3 minutes for the next person to go down\. Anybody down now keeps the clock they have\./.test(to(got, OTHER)) &&
    w.records.some(function (r) { return r.did === 'downminutes' && r.from === 1 && r.to === 3; }));
yes('M3 a clock already running keeps its own', w.H.read(A_STAFF).down.until === runningUntil);
w.dead[A_SERA] = false; w.health[A_SERA] = 0.2;
w.said.length = 0;
w.H.goDown(A_SERA, A_BJORN);
yes('M4 the next person to go down gets 3 minutes, and is told so',
    w.H.read(A_SERA).down.until === w.clock.now + 3 * 60000 &&
    w.hurtSaid.some(function (s) { return s.id === A_SERA && /If nobody comes in 3 minutes,/.test(s.line); }) &&
    /Silence is the temple in 3 minutes\./.test(to(w.said, STAFFER)));
yes('M5 the card shows the new minutes', view(w, STAFFER).minutes === 3);
load(w, true);
yes('M6 a reload reads the kept setting back', w.H.DOWN.minutes === 3);
const priorSeconds = w.H.DOWN.minutes;
got = run(w, OTHER, '/downstaff seconds 75');
yes('M7 the staff seconds setting persists exactly and is included in the view', w.H.DOWN.minutes===1.25 && JSON.parse(w.files['private/down-minutes.json']).seconds===75 && view(w,STAFFER).seconds===75);
got = run(w, OTHER, '/downstaff seconds 0');
yes('M8 invalid second durations are refused', w.H.DOWN.minutes===1.25 && /Nothing changed/.test(to(got,OTHER)));
run(w, OTHER, '/downstaff minutes '+priorSeconds);

w.files['private/down-minutes.json'] = JSON.stringify({ minutes: 999 });
load(w, true);
yes('M7 a kept setting out of range is refused at load, and the 1 minute stands', w.H.DOWN.minutes === 1);
w.refuseWrites = true;
got = run(w, OTHER, '/downstaff minutes 5');
yes('M8 a setting the server could not keep changes nothing, and says so', w.H.DOWN.minutes === 1 &&
    /could not keep the setting, so nothing changed/.test(to(got, OTHER)));
w.refuseWrites = false;

/* -------------------------------------------------------- the K panel's card */
{
  const lines = [];
  function node(tag) {
    const n = { tag: tag, children: [], style: {}, className: '', _text: '', id: '', onclick: null, title: '' };
    const attrs = {};
    n.setAttribute = function (name, value) { attrs[name] = String(value); };
    n.getAttribute = function (name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; };
    Object.defineProperty(n, 'textContent', {
      get: function () { return n._text + n.children.map(function (c) { return c.textContent; }).join(''); },
      set: function (x) { n._text = String(x); n.children = []; }
    });
    n.appendChild = function (c) { n.children.push(c); return c; };
    n.querySelector = function (sel) { return (n._q && n._q[sel]) || node('div'); };
    n.querySelectorAll = function () { return []; };
    n.addEventListener = function () { };
    n.focus = function () { };
    return n;
  }
  const docu = {
    head: node('head'), body: node('body'),
    createElement: function (tag) {
      const n = node(tag);
      Object.defineProperty(n, 'innerHTML', { set: function () {
        const close = node('div'); close._q = { span: node('span'), '.key': node('span') };
        n._q = { '.title': node('div'), '.who': node('div'), '.nav': node('div'), '.body': node('div'),
                 '.status': node('div'), '[data-act="confirm"]': node('div'), '[data-act="close"]': close, '.panel': node('div') };
      } });
      return n;
    },
    createTextNode: function (t) { const n = node('#text'); n._text = String(t); return n; },
    addEventListener: function () { }
  };
  const win = { innerWidth: 1920, innerHeight: 1080, addEventListener: function () { },
                skyrimPlatform: { sendMessage: function () { } },
                thornswoodNet: { say: function (l) { lines.push(l); } } };
  const box = { window: win, document: docu, setTimeout: function () { }, Date: Date, JSON: JSON, console: console };
  vm.createContext(box);
  let ran = true;
  try { vm.runInContext(ui, box, { filename: 'thornswood-skills.js' }); } catch (e) { ran = false; console.log(e); }
  try { vm.runInContext(menuUi, box, { filename: 'thornswood-menu.js' }); } catch (e) { ran = false; console.log(e); }
  const menu = win.thornswoodMenu;
  const api = win.thornswoodSkills;
  yes('K0 the K panel runs in a stand-in document', ran && !!api);
  if (api) {
    // The Esc menu, built the first time it opens; goOffice opens it again as Escape would.
    menu.setOffice({ staff: true });
    menu.open();
    const mroot = docu.body.children.filter(function (x) { return x.id === 'ts-menu'; })[0].children[0];
    const groupNav = mroot.children[1], nav = mroot.children[3], body = mroot.children[4], status = mroot.children[5].children[0];
    const all = function (x, out) { out = out || []; out.push(x); (x.children || []).forEach(function (c) { all(c, out); }); return out; };
    const buttons = function (re) { return all(body).filter(function (x) { return x.className === 'stop' && re.test(x.textContent); }); };
    const inputs = function () { return all(body).filter(function (x) { return x.tag === 'input'; }); };
    const goOffice = function () {
      if (!menu.isOpen()) { menu.open(); }
      const staff = groupNav.children.filter(function (x) { return x._text === 'Staff'; })[0];
      if (staff) staff.onclick();
      const rules = mroot.children[2].children.filter(function (x) { return x._text === 'Rules'; })[0];
      if (rules) rules.onclick();
      const r = nav.children.filter(function (x) { return x._text === 'Death'; })[0];
      if (r) r.onclick();
      return r;
    };
    const show = function (down) {
      api.setData(null, { panel: { 'class': 'hunter', profession: 'smith', half: 'edgewright', ranks: {}, tree: {}, points: 0,
                                   officePage: { staff: true, down: down } } });
    };
    api.open();
    // Sera down with 2:30 left, Ulfric held by Aela, Aela down herself.
    w.dead[A_OTHER] = false; w.health[A_OTHER] = 0.2;
    w.H.goDown(A_OTHER, 0);
    run(w, STAFFER, '/downstaff hold ' + OTHER);
    minutes(w, 0.5);
    const oldView = Object.assign({},view(w, STAFFER));
    delete oldView.seconds; delete oldView.leastSeconds; delete oldView.mostSeconds;
    show(oldView);
    goOffice();
    const text = body.textContent;
    yes('K1 staff see Who is down with each person, where, who put them down and the time left (' + text.slice(0, 400) + ')',
        /Who is down/.test(text) && /Sera at Whiterun, the Whiterun Hold, put down by Bjorn Iron-Hand\. 2:30 left\.Stand up/.test(text) &&
        /Ulfric at Riverwood, the Whiterun Hold, put down by the world\. Clock held at 1:00 by Aela\.Stand up/.test(text) &&
        /Aela at Whiterun, the Whiterun Hold, put down by the world\. 0:30 left\. You: another staff member settles your down\./.test(text));
    yes('K1 their own row has no buttons', /You: another staff member settles your down\./.test(text) &&
        buttons(/^Stand up$/).length === 2 && buttons(/^Wake now$/).length === 2 &&
        buttons(/^Hold the clock$/).length === 1 && buttons(/^Let the clock run$/).length === 1);
    lines.length = 0;
    const seraRow = all(body).filter(function (x) { return /guest/.test(x.className) && /^Sera at/.test(x.textContent); })[0];
    const seraButtons = seraRow ? seraRow.children.filter(function (c) { return c.className === 'stop'; }) : [];
    seraButtons.forEach(function (b) {
      if (b.textContent === 'Stand up') { b.onclick({}); b.onclick({}); }
      else if (b.textContent === 'Hold the clock') { b.onclick({}); }
    });
    yes('K2 Stand up (asked twice) and Hold the clock (once) send Sera\'s lines (' + lines.join(' | ') + ')',
        lines.join(' | ') === '/downstaff up ' + SERA + ' | /downstaff hold ' + SERA);
    lines.length = 0;
    const wake = seraButtons.filter(function (b) { return b.textContent === 'Wake now'; })[0];
    if (wake) { wake.onclick({}); }
    yes('K3 Wake now asks first', lines.length === 0 && !!wake && wake.textContent === 'Press again to wake Sera at the temple');
    if (wake) { wake.onclick({}); }
    yes('K3 and the second press sends it', lines.join() === '/downstaff wake ' + SERA);
    lines.length = 0;
    const run1 = buttons(/^Let the clock run$/)[0];
    if (run1) { run1.onclick({}); }
    yes('K4 Let the clock run sends Ulfric\'s line', lines.join() === '/downstaff run ' + OTHER);
    yes('K5 the downed clock card says the minutes now and that a change is for the next person',
        /The downed clock/.test(text) && /goes down has 1 minute before they wake at the temple/.test(text) &&
        /next person to go down; anybody down now keeps their clock/.test(text));
    lines.length = 0;
    const ins = inputs();
    const set = buttons(/^Set$/)[0];
    ins[0].value = '40';
    if (set) { set.onclick({}); }
    yes('K6 a value outside 1 to 30 sends nothing and says why (' + status.textContent + ')',
        lines.length === 0 && /whole number of minutes from 1 to 30/.test(status.textContent));
    ins[0].value = '2';
    if (set) { set.onclick({}); }
    yes('K6 2 sends the setting', lines.join() === '/downstaff minutes 2');
    show({ minutes: 1, least: 1, most: 30, people: [] });
    yes('K7 nobody down: the card says so', /Nobody is down now\./.test(body.textContent));
    show(null);
    yes('K8 no Who is down without the server\'s view', !/Who is down/.test(body.textContent));
  }
}

/* -------------------------------------------------------- the own panel */
{
  const docu = { head: { appendChild: function () { } }, body: { appendChild: function () { } },
                 addEventListener: function () { },
                 createElement: function () { return { style: {}, setAttribute: function () { }, appendChild: function () { } }; } };
  const win = { skyrimPlatform: { sendMessage: function () { } } };
  const box = { window: win, document: docu, setTimeout: function () { }, setInterval: function () { return 1; },
                clearInterval: function () { }, Date: Date, console: console };
  vm.createContext(box);
  let ran = true;
  try { vm.runInContext(treatUi, box, { filename: 'thornswood-treat.js' }); } catch (e) { ran = false; }
  yes('T0 the treatment panel reads a held clock', ran && /downHeld/.test(treatUi) &&
      /Staff' \+ by \+ ' are holding the clock at '/.test(treatUi));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
}
