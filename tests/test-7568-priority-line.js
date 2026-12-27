// test-7568-priority-line.js
//
//     node .\tests\test-7568-priority-line.js
//
// Issue #7568. Patrick, 29 Nov: the Talos Worshiper and Thalmor Boot-Licker
// Patreon tiers have a priority line for the wait at the menu when the world
// is full. Before this the line had no priority at all: every place went to
// the end, in the order asked.
//
// THE GAME SERVER. The seats block is lifted out of game\gamemode.js between
// its markers and run in a vm with a stand-in mp and its own clock, as
// test-seats.js runs it. A priority place goes behind the other priority
// places and ahead of everybody else; the first seat that frees goes to it;
// two priority places keep the order they asked in; a place made before the
// tier counts is not moved; somebody moved out for being idle who holds a
// tier waits at the end of the priority places; without a join pass nobody
// is a priority place. Sweetroll Thief (#7593) goes to the front: behind the
// other Sweetroll Thief places, ahead of the other priority places.
//
// THE DOOR AND THE SITE. The door reads priorityProfiles out of allowed.json,
// keeps it for a profile Discord could not be asked about, writes it back,
// and hands it on proved by the join pass. The site sends it from
// access.priority, whose default is the two tiers, and a ban takes a
// profile off it.
//
// Read only. Nothing connects to anything.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const CR = String.fromCharCode(13);
const ROOT = path.join(__dirname, '..');
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8').split(CR).join(''); }
const src = read('game/gamemode.js');
const serve = read('site/lib/serve.js');
const members = read('site/lib/members.js');
const config = read('site/lib/config.js');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const a = src.indexOf('// ==== thornswood seats ====');
const b = src.indexOf('// ==== end thornswood seats ====');
yes('the seats block is in gamemode.js between its markers', a >= 0 && b > a);
if (!(a >= 0 && b > a)) { done(); return; }
const block = src.slice(a, b);

const ACTOR = 0xff000000;
function rig() {
  const r = { lines: [], logged: [], online: [], pri: {}, front: {}, now: 1000000 };
  const box = {};
  box.console = { log: function () { r.logged.push(Array.prototype.join.call(arguments, ' ')); } };
  box.Date = { now: function () { return r.now; } };
  box.Math = Math; box.Number = Number; box.String = String; box.Object = Object; box.Array = Array;
  box.setTimeout = function () { return 1; };
  box.setInterval = function (fn) { r.interval = fn; return 1; };
  box.clearInterval = function () { };
  box.mp = standInEngine({
    getServerSettings: function () { return { thornswoodMostOnline: 3, maxPlayers: 3 }; },
    getUserByActor: function (actorId) { return actorId - ACTOR; },
    get: function (id, what) {
      if (id === 0 && what === 'onlinePlayers') { return r.online.map(function (o) { return o.actorId; }); }
      for (let i = 0; i < r.online.length; i++) { if (r.online[i].actorId === id) { return r.online[i].profileId; } }
      throw new Error('no such actor');
    },
    kick: function () { }
  });
  box.__thornswoodToProfile = function () { };
  box.__thornswoodSayLine = function (p, what) { r.lines.push({ p: p, what: JSON.parse(JSON.stringify(what)) }); };
  box.__thornswoodHoldsStaffRole = function () { return false; };
  // The door's answer, which needs a join pass on hand, as the door's own does.
  box.__thornswoodHoldsPriority = function (p) {
    const seen = box.__thornswoodPassSeen.passes[p];
    return !!r.pri[p] && !!seen && seen.x > r.now;
  };
  box.__thornswoodHoldsFront = function (p) {
    const seen = box.__thornswoodPassSeen.passes[p];
    return !!r.front[p] && !!seen && seen.x > r.now;
  };
  box.__thornswoodCommandPoll = { okAt: 0, failAt: 0 };
  box.__thornswoodPassSeen = { passes: {}, online: {}, said: {} };
  vm.createContext(box);
  vm.runInContext(block, box);
  r.api = function () { return box.__thornswoodSeats; };
  r.tick = function (ms) { r.now += (ms || 2000); r.interval(); };
  r.join = function (pid) { r.online.push({ actorId: ACTOR + pid, profileId: pid }); };
  r.leave = function (pid) { r.online = r.online.filter(function (o) { return o.profileId !== pid; }); };
  r.pass = function (pid) { box.__thornswoodPassSeen.passes[pid] = { at: r.now, x: r.now + 600000, v: '1', d: '1' + pid }; };
  r.want = function (pid) { r.pass(pid); return r.api().want(pid, r.now, r.api().liveHow()); };
  r.order = function () { return r.api().status().line; };
  r.lineOf = function () { return r.logged.join('\n'); };
  r.lastLine = function (pid) { const l = r.lines.filter((x) => x.p === pid); return l.length ? l[l.length - 1].what : null; };
  return r;
}

// ---- three seats, full; 10 and 11 wait, then a tier holder asks
let r = rig();
r.tick();
for (let p = 1; p <= 3; p++) { r.join(p); r.tick(); }
yes('three seated, the world is full', r.api().status().full === true);
r.want(10); r.tick(1000);
r.want(11); r.tick(1000);
r.pri[20] = true;
yes('a tier holder asks and is put in line', r.want(20) === 'joined');
r.tick();
yes('the tier holder is told they are 1st of 3', r.lastLine(20).place === 1 && r.lastLine(20).of === 3);
yes('and the two who asked before them are 2nd and 3rd',
    r.lastLine(10).place === 2 && r.lastLine(11).place === 3);
yes('the log says it is the priority line',
    /line: profile 20 is waiting at the menu, 3 in line, 1 of them on the priority line for a Patreon tier/.test(r.lineOf()));
r.pri[21] = true;
r.want(21); r.tick();
yes('a second tier holder goes behind the first and ahead of the rest',
    r.lastLine(20).place === 1 && r.lastLine(21).place === 2 && r.lastLine(10).place === 3 && r.lastLine(11).place === 4);
r.pri[10] = true;
r.want(10); r.tick();
yes('a place made before its tier counted does not move', r.lastLine(10).place === 3);

// ---- a seat frees: the first priority place has it
r.leave(1); r.tick();
yes('the seat that frees goes to the first on the priority line', JSON.stringify(r.lastLine(20)).indexOf('"go":true') >= 0);
yes('and nobody without a tier has it', !r.lines.some((x) => (x.p === 11) && x.what.go));

// ---- no pass, no priority
let q = rig();
q.tick();
for (let p = 1; p <= 3; p++) { q.join(p); q.tick(); }
q.want(30); q.tick();
q.pri[31] = true;
q.api().want(31, q.now, q.api().liveHow()); q.tick();
yes('a tier holder whose pass is not on hand waits at the end like anybody', q.lastLine(31).place === 2);

// ---- moved out for being idle: the end of the priority places
let s = rig();
s.tick();
for (let p = 1; p <= 3; p++) { s.join(p); s.tick(); }
s.want(40); s.tick();
s.pri[41] = true; s.want(41); s.tick();
s.pri[2] = true; s.pass(2);
s.api().idleOut(2, s.now, s.api().liveHow(), ACTOR + 2);
yes('a tier holder moved out for being idle waits behind the other priority places, ahead of the rest',
    /line: profile 2 was moved out for being idle and waits at the menu, 3 in line, 2 of them on the priority line/.test(s.lineOf()));
s.leave(2); s.tick();
yes('the seat they left goes to the priority place ahead of them', s.lines.some((x) => x.p === 41 && x.what.go));
yes('and they are then 1st, ahead of the one without a tier',
    s.lastLine(2).place === 1 && s.lastLine(40).place === 2);

// ---- the front of the priority line (#7593)
let f = rig();
f.tick();
for (let p = 1; p <= 3; p++) { f.join(p); f.tick(); }
f.want(50); f.tick(1000);
f.pri[51] = true; f.want(51); f.tick(1000);
f.pri[52] = true; f.front[52] = true; f.want(52); f.tick(1000);
f.pri[53] = true; f.front[53] = true; f.want(53); f.tick();
yes('a Sweetroll Thief goes to the front, ahead of the other priority places',
    f.lastLine(52).place === 1 && f.lastLine(51).place === 3 && f.lastLine(50).place === 4);
yes('a second Sweetroll Thief goes behind the first and ahead of the rest', f.lastLine(53).place === 2);
f.leave(1); f.tick();
yes('the seat that frees goes to the first Sweetroll Thief', f.lines.some((x) => x.p === 52 && x.what.go));
yes('the door hands the front on proved by the join pass, and writes and keeps it',
    /\.__thornswoodHoldsFront = function \(profileId\) \{\s*var l = load\(\);\s*return passProved\(profileId\) && !!\(l && l\.frontIds && l\.frontIds\[Number\(profileId\)\]\);/.test(src) &&
    /frontProfiles: Array\.isArray\(doc\.frontProfiles\) \? doc\.frontProfiles : \[\]/.test(src) &&
    /frontProfiles: merged\(doc\.frontProfiles, had\.frontProfiles\)/.test(src) &&
    /doc\.frontProfiles = kept\.frontProfiles;/.test(src));
yes('the site sends frontProfiles from access.front, and a ban takes a profile off it',
    /out\.front = has\(cfg\.access\.front\);/.test(members) &&
    /if \(st\.front\) \{[\s\S]{0,200}out\.frontProfiles\.push\(n\)/.test(serve) &&
    /out\.frontProfiles = out\.frontProfiles\.filter\(\(n\) => !barred\.has\(Number\(n\)\)\);/.test(serve));

// ---- the door
yes('the door reads priorityProfiles out of allowed.json',
    /if \(Array\.isArray\(doc\.priorityProfiles\)\)/.test(src) && /priorityIds: priorityIds/.test(src));
yes('and hands it on proved by the join pass',
    /\.__thornswoodHoldsPriority = function \(profileId\) \{\s*var l = load\(\);\s*return passProved\(profileId\) && !!\(l && l\.priorityIds && l\.priorityIds\[Number\(profileId\)\]\);/.test(src));
yes('it writes it into allowed.json, and keeps it for a profile Discord could not be asked about',
    /priorityProfiles: Array\.isArray\(doc\.priorityProfiles\) \? doc\.priorityProfiles : \[\]/.test(src) &&
    /priorityProfiles: merged\(doc\.priorityProfiles, had\.priorityProfiles\)/.test(src) &&
    /doc\.priorityProfiles = kept\.priorityProfiles;/.test(src));
yes('the seats block asks the door and nothing else for it',
    /var f = g\.__thornswoodHoldsPriority;/.test(block) && /holdsPriority: holdsPriority/.test(block));

// ---- the site
yes('the site reads access.priority into the standing', /out\.priority = has\(cfg\.access\.priority\);/.test(members));
yes('access.priority is the three tiers from Talos Worshiper up unless config.json says otherwise',
    /cfg\.access\.priority = \['Talos Worshiper', 'Thalmor Boot-Licker', 'Sweetroll Thief'\];/.test(config));
yes('/api/allowed sends priorityProfiles from it',
    /priorityProfiles: \[\]/.test(serve) && /if \(st\.priority\) \{[\s\S]{0,200}out\.priorityProfiles\.push\(n\)/.test(serve));
yes('and a ban or a PK takes a profile off it',
    /out\.priorityProfiles = out\.priorityProfiles\.filter\(\(n\) => !barred\.has\(Number\(n\)\)\);/.test(serve));

done();
