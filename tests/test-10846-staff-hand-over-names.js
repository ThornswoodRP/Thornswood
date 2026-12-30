'use strict';
/*
  test-10846-staff-hand-over-names.js

      node tests/test-10846-staff-hand-over-names.js

  When staff hand a building, a storage or a farm to somebody else, the line
  each of the two is told names the other only while they know each other.
  Strangers stay strangers (#7476, #7722, #10846): a handover is not a way to learn
  whose a place was, or whose it is now.

  The real staffAssign, handOver, staffStorageAssign, nameToHolder and tellPid of the property block,
  and the real assign action of the staff People page, lifted out of
  game/gamemode.js and run over a pretend world. Read only.
*/

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const CR = String.fromCharCode(13);
const gm = fs.readFileSync(path.join(__dirname, '..', 'game', 'gamemode.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function done() { console.log(''); console.log(pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0; }
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}
const prop = slice(gm, '// ==== thornswood property ====', '// ==== end thornswood property ====');
const people = slice(gm, '// ==== thornswood staff people', '// ==== end thornswood staff people');
yes('the property and staff People blocks are in the gamemode', !!prop && !!people);
function fn(src, name) {
  const head = '\n  function ' + name + '(';
  const a = src.indexOf(head);
  if (a < 0 || src.indexOf(head, a + 1) >= 0) { return null; }
  const b = src.indexOf('\n  }\n', a + 1);
  const one = src.indexOf('\n', a + 1);
  // A function on one line ends on that line.
  if (/\}\s*$/.test(src.slice(a + 1, one)) && src.slice(a + 1, one).split('{').length === src.slice(a + 1, one).split('}').length) { return src.slice(a + 1, one + 1); }
  return b < 0 ? null : src.slice(a + 1, b + 4);
}
const lifted = prop ? ['staffAssign', 'handOver', 'staffStorageAssign', 'tellPid', 'nameToHolder'].map(function (n) { return fn(prop, n); }) : [];
const assign = people ? slice(people, '    assign: { needs: \'claims\'', '\n    } },') : null;
yes('staffAssign, handOver, staffStorageAssign, tellPid and nameToHolder are in the property block, once', lifted.length === 5 && lifted.every(Boolean));
yes('the assign action is on the staff People page', !!assign);
if (!(lifted.length === 5 && lifted.every(Boolean) && assign)) { done(); return; }

// Ann held Breezehome, a barrel and a farm; staff hand each to Bo.
const ANN = { a: 0xff000101, pid: 101, name: 'Ann Real' };
const BO = { a: 0xff000202, pid: 202, name: 'Bo Real' };
const CAL = { a: 0xff000303, pid: 303, name: 'Cal Real' };
const ALL = [ANN, BO, CAL];
const byPid = function (pid) { return ALL.filter(function (p) { return p.pid === pid; })[0]; };
const byActor = function (a) { return ALL.filter(function (p) { return p.a === a; })[0]; };

function run(friends) {
  const told = [];
  const friend = function (x, y) { return friends.some(function (f) { return (f[0] === x && f[1] === y) || (f[0] === y && f[1] === x); }); };
  const social = {
    STRANGER: 'Stranger',
    nameOfPerson: function (a) { return byActor(a).name; },
    knowsName: function (v, o) { return v === o || friend(byActor(v), byActor(o)); },
    nameSeenBy: function (v, o) { return social.knowsName(v, o) ? social.nameOfPerson(o) : 'Stranger'; },
    nameInLine: function (v, o, first) { return social.knowsName(v, o) ? social.nameOfPerson(o) : (first ? 'A stranger' : 'a stranger'); }
  };
  const box = {
    claims: { breezehome: { by: ANN.pid, name: ANN.name, at: 1, ground: false } },
    storage: { barrel: { by: ANN.pid, name: ANN.name, at: 1, cell: 'c', label: 'Barrel' } },
    arrears: {}, deedCut: 0, NOT_SAVED: 'not saved', STORAGE_PER_CHARACTER: 1,
    holderOf: function (b) { return box.claims[b] || null; },
    storageHolder: function (d) { return box.storage[d] || null; },
    onlineActorOf: function (pid) { const p = byPid(pid); return p ? p.a : 0; },
    isStewardsClaim: function () { return false; }, stewardsStorage: function () { return false; },
    personName: function (a) { return byActor(a).name; },
    keepOwed: function () { }, hallMoved: function () { }, houseTakesStorage: function () { }, upkeepUntil: function () { return 0; }, save: function () { return true; },
    pushAll: function () { }, giveDeed: function () { return true; }, issueMaster: function () { return 0; },
    nameOf: function (b) { return b === 'breezehome' ? 'Breezehome' : b; }, masterHandedLine: function () { return ''; },
    settleWhere: function () { return 'Whiterun'; }, ownStorageOf: function () { return []; },
    storagePlace: function () { return 'Whiterun'; }, containerPos: function () { return [0, 0, 0]; },
    redrawPanel: function () { },
    g: null
  };
  box.g = box;
  box.__thornswoodSocial = social;
  box.__thornswoodToProfile = function (pid, line) { told.push({ pid: pid, line: line }); };
  box.__thornswoodStaff = { tell: function (pid, line) { told.push({ pid: pid, line: line }); } };
  box.__thornswoodFarming = { staff: { assign: function (was, to, toName) { return { ok: true, said: 'The farm is ' + toName + '\'s now.', name: ANN.name }; } } };
  box.mp = standInEngine({ get: function (id, key) {
    if (id === 0 && key === 'onlinePlayers') { return ALL.map(function (p) { return p.a; }); }
    const p = byActor(id);
    if (key === 'profileId') { return p ? p.pid : 0; }
    if (key === 'appearance') { return p ? { name: p.name } : null; }
    return undefined;
  } });
  box.text = function (v) { return String(v); };
  box.W = function () { return { assign: box.staffAssign, storageAssign: box.staffStorageAssign }; };
  box.F = function () { return box.__thornswoodFarming.staff; };
  box.farm = function (result, pid) { return Object.assign({ who: pid, whoName: result.name || '' }, result); };
  vm.runInNewContext(lifted.join('\n') +
    '\nvar r1 = staffAssign("breezehome", ' + BO.pid + ', 9, "Staff");' +
    '\nvar r2 = staffStorageAssign("barrel", ' + BO.pid + ');\n', box, { filename: 'gamemode.js property' });
  // The staff People page, in a world of its own: its own tellPid and nameOf.
  const page = { g: null, mp: box.mp, text: box.text, W: box.W, F: box.F, farm: box.farm,
                 __thornswoodSocial: social, __thornswoodStaff: box.__thornswoodStaff, __thornswoodFarming: box.__thornswoodFarming };
  page.g = page;
  vm.runInNewContext([fn(people, 'online'), fn(people, 'profileOf'), fn(people, 'actorOf'), fn(people, 'nameOf'), fn(people, 'tellPid')].join('\n') +
    '\nvar ACTIONS = {\n' + assign + '\n};\nvar r3 = ACTIONS.assign.run({ kind: "farm", id: ' + ANN.pid + ', to: ' + BO.pid + ' }, { pid: 9, name: "Staff" });\n',
    page, { filename: 'gamemode.js staff people' });
  return { told: told, box: box };
}

function lines(r, p) { return r.told.filter(function (t) { return t.pid === p.pid; }).map(function (t) { return t.line; }); }
const NAMES = /Ann Real|Bo Real/;

let r;
try { r = run([]); } catch (e) { yes('the handover runs: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e), false); done(); return; }
yes('the three handovers went through', r.box.claims.breezehome.by === BO.pid && r.box.storage.barrel.by === BO.pid);
const annTold = lines(r, ANN), boTold = lines(r, BO);
yes('A1 Ann is told all three, and none names Bo, a stranger to her (' + annTold.join(' / ') + ')',
    annTold.length === 3 && annTold.every(function (l) { return !NAMES.test(l); }));
yes('A2 Bo is told all three, and none names Ann, a stranger to him (' + boTold.join(' / ') + ')',
    boTold.length === 3 && boTold.every(function (l) { return !NAMES.test(l); }));
yes('A3 the lines still say what happened', /^Staff gave your claim on Breezehome to a stranger\./.test(annTold[0] || '') &&
    /^Staff gave your storage Barrel to a stranger\./.test(annTold[1] || '') && /^Staff gave your farm to a stranger\./.test(annTold[2] || '') &&
    /^Staff gave you a farm\./.test(boTold[2] || ''));

r = run([[ANN, BO]]);
const annKnows = lines(r, ANN), boKnows = lines(r, BO);
yes('F1 friends are named to each other (' + annKnows.concat(boKnows).join(' / ') + ')',
    /to Bo Real\./.test(annKnows[0] || '') && /to Bo Real\./.test(annKnows[1] || '') && /to Bo Real\./.test(annKnows[2] || '') &&
    /Ann Real's farm\./.test(boKnows[2] || ''));

done();
