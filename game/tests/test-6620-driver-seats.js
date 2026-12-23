// test-6620-driver-seats.js
//
// #6620. Carriage drivers floated beside their carriages in a sitting pose.
// Each game sits a coach driver on his carriage's driver seat (CFTO's
// CartDriverOnCart package targets his linked seat), while the server took him
// as a walker at his placed spot and moved him there. Now the carriages block
// says where each driver's seat puts him, the population policy gives that
// driver a seat, and the NPC runtime holds him on it (its own check is in
// test-npc-shared-runtime.js, "A seated NPC is put on its seat once").
//
// Checks: every carriage stop's driver has a seat; the spot is the seat's
// placement with the seat model's furniture marker (132.35 up) turned the way
// the seat is turned; every coach driver the population data keeps has one;
// the policy gives a coach driver his seat and stops one with none.
//
// Read only.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const gm = fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}
const near = (a, b, within) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= within);

// ------------------------------------------------------------ the seats
const block = slice(gm, '// ==== thornswood carriages ====', '// ==== end thornswood carriages ====');
yes('the carriages block is in the gamemode', block !== null);
let C = null;
try {
  const box = { mp: standInEngine({}), console: { log: function () { } }, Date: Date };
  box.globalThis = box;
  vm.runInNewContext(block, box);
  C = box.__thornswoodCarriages;
} catch (e) { console.log('the block would not run: ' + e); }
yes('the carriages block hands out DRIVER_SEATS', !!C && !!C.DRIVER_SEATS);

if (C && C.DRIVER_SEATS) {
  const carriages = C.STOPS.filter(function (s) { return s.line === 'carriage' && s.seat; });
  yes('there are nine seated carriage drivers, one in every hold', carriages.length === 9);
  yes('each capital carriage driver has a seat, while village drivers stand',
    carriages.every(function (s) { return !!C.DRIVER_SEATS[s.ref]; }) &&
    Object.keys(C.DRIVER_SEATS).length === carriages.length);
  yes('each seat is in his own world, within 300 units of where he is placed',
    carriages.every(function (s) {
      const d = C.DRIVER_SEATS[s.ref];
      return d.world === s.world && Math.hypot(d.pos[0] - s.pos[0], d.pos[1] - s.pos[1]) < 300;
    }));
  // Whiterun's seat stands level (read 7 Dec 2026): the marker is straight up.
  const w = C.DRIVER_SEATS['bbf6d:CFTO.esp'];
  yes('Whiterun: Bjorlam sits 132.35 over his level seat, facing the way it faces',
    !!w && near(w.pos, [17740, -12438.1, -4740.5 + 132.35], 0.01) && near(w.rot, [0, 0, 188.1], 1e-9));
  // Falkreath's seat leans 8 degrees about y (rot 1, 352, 256.9): the marker
  // leans with it, the turn Build-FireTable.js's modelPointAt takes.
  const f = C.DRIVER_SEATS['bbf90:CFTO.esp'];
  const rx = 1 * Math.PI / 180, ry = 352 * Math.PI / 180;
  const lean = [-Math.sin(ry), Math.sin(rx) * Math.cos(ry), Math.cos(rx) * Math.cos(ry)].map(function (v) { return v * 132.35; });
  yes('Falkreath: the marker leans with the seat',
    !!f && near(f.pos, [-34690.6 + lean[0], -90293.9 + lean[1], -2963.7 + lean[2]], 0.01) &&
    Math.abs(f.pos[0] - (-34690.6) - 18.42) < 0.05);
  yes('every spot and heading is a finite number',
    Object.keys(C.DRIVER_SEATS).every(function (k) {
      const d = C.DRIVER_SEATS[k];
      return d.pos.length === 3 && d.pos.every(Number.isFinite) && d.rot.length === 3 && d.rot.every(Number.isFinite);
    }));

  // Every coach driver the catalogue keeps has a seat here, so a driver the
  // collection adds is not walked off his carriage again.
  const popPath = path.join(REPO_DIR, 'game', 'data', 'npc-population.json');
  if (fs.existsSync(popPath)) {
    const pop = JSON.parse(fs.readFileSync(popPath, 'utf8'));
    const drivers = pop.npcs.filter(function (n) { return n.keep && n.role === 'transport' && n.displayName === 'Coach Driver'; });
    yes('every coach driver the population keeps has a seat (' + drivers.length + ')',
      drivers.length > 0 && drivers.every(function (n) { return !!C.DRIVER_SEATS[n.ref]; }));
  } else {
    yes('game/data/npc-population.json is laid (Get-ContentBuild)', false);
  }
}

// ------------------------------------------------------------ the policy
const pb = gm.indexOf('// NPC POPULATION POLICY BEGIN'), pe = gm.indexOf('// NPC POPULATION POLICY END');
yes('the population policy is in the gamemode', pb >= 0 && pe > pb);
if (pb >= 0 && pe > pb) {
  const context = { Map: Map, Set: Set, Math: Math, Number: Number, JSON: JSON };
  vm.createContext(context);
  vm.runInContext(gm.slice(pb, pe), context);
  function policyWith(seats) {
    const props = new Map();
    const api = standInEngine({
      makeProperty: function () { },
      setServerMadeNpcPlacements: function () { },
      getIdFromDesc: function (d) { return d === 'bbf6d:CFTO.esp' ? 7 : d === '3c:Skyrim.esm' ? 60 : parseInt(String(d).split(':')[0], 16); },
      getDescFromId: function (id) { return id.toString(16) + ':Skyrim.esm'; },
      get: function (id, p) { return props.get(id + ':' + p); },
      set: function (id, p, v) { props.set(id + ':' + p, v); },
      callPapyrusFunction: function () { }
    });
    const data = { version: 1, plugins: ['Skyrim.esm'], keep: [
      ['bbf6d:CFTO.esp', '6ae98:CFTO.esp', '3c:Skyrim.esm', [17527.8, -12395.6, -4753.2], 512, 45, 'transport', 'city', null, 4, null, 0, 'nord', 'Coach Driver']] };
    const p = context.createNpcPopulation(api, data, ['Skyrim.esm'], null, { seats: function () { return seats; } });
    p.commit();
    return p;
  }
  const seat = { world: '3c:Skyrim.esm', pos: [17740, -12438.1, -4608.15], rot: [0, 0, 188.1] };
  const state = { pos: [17527.8, -12395.6, -4753.2], cellOrWorld: 60, isHuman: false };
  let given = null;
  try { given = policyWith({ 'bbf6d:CFTO.esp': seat }).configure(7, state); } catch (e) { given = 'threw ' + e.message; }
  yes('a coach driver with a seat is given it', !!given && !!given.seat &&
    near(given.seat.pos, seat.pos, 0) && near(given.seat.rot, seat.rot, 0));
  let refused = '';
  try { policyWith({}).configure(7, state); } catch (e) { refused = e.message; }
  yes('a coach driver with no seat stops, and says so', /has no seat/.test(refused));
  let wrongWorld = '';
  try { policyWith({ 'bbf6d:CFTO.esp': Object.assign({}, seat, { world: '800:Dragonborn.esm' }) }).configure(7, state); } catch (e) { wrongWorld = e.message; }
  yes('a seat in another world is no seat', /has no seat/.test(wrongWorld));
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
