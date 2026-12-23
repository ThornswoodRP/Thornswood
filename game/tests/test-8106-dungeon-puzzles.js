// test-8106-dungeon-puzzles.js
//
// #8106. The tier design wants puzzles from tier 2 up, and Skyrim's claw
// doors and pillar puzzles are game scripts, which this server does not run.
// Done when the server runs at least the claw door and the pillar puzzle in a
// tier copy, and solving one opens what it guards.
//
// A. The dungeon puzzles block from game/gamemode.js, in a box holding Bleak
//    Falls Barrow's two puzzles as a tier copy holds them: the records the
//    masters carry (measured on One on 7 Dec 2026, issues/8106.md in Ops),
//    every form id moved into the copy's own plugin, scripts and all:
//    - the pillar puzzle: each pillar turns one place on, for everybody,
//      with the game's own animation; the lever opens nothing until all three
//      stand right, then opens the portcullis for everybody, once; the
//      pillars stop turning;
//    - the claw door: no claw, no turn; with the claw and the rings wrong,
//      no door; the rings set as the claw is carved, it opens, with its dust,
//      and the rings stop turning;
//    - a keyhole the game marks always-succeeds opens with neither;
//    - a lever whose gate is a door opens it the engine's way (isOpen);
//    - anything else, a piece another script decides for, and a record that
//      cannot be read are not pieces, and say so where it matters.
// B. Where it is asked: first in the scripted activators' onActivate after
//    the character hall door, where a piece's press is refused to the engine;
//    no list of server answered bases is published, as the client presses
//    nothing a second time (#8189, #9022); the block loads after the scripted
//    activators block.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const REPO_DIR = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').replace(/\r/g, ''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  const b = a < 0 ? -1 : src.indexOf(end, a);
  return (a >= 0 && b > a) ? src.slice(a, b + end.length) : null;
}

const gm = read('game/gamemode.js');
const BLOCK = slice(gm, '// ==== thornswood dungeon puzzles ====', '// ==== end thornswood dungeon puzzles ====');
yes('the dungeon puzzles block is in the built gamemode', !!BLOCK);
if (!BLOCK) { done(); return; }

// ------------------------------------------------------------- the records
// A tier copy's own plugin sits at 0x05 in this load order; inside its
// records it calls itself 0x01 (Skyrim.esm is its master 0x00).
const COPY = 0x05000000, LOCAL = 0x01000000;
const C = (n) => COPY | n;          // a copy's thing, as the server knows it
const L = (n) => LOCAL | n;         // the same, as its own records spell it
function u16(v) { return [v & 255, (v >> 8) & 255]; }
function u32(v) { v = v >>> 0; return [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]; }
function wstr(s) { return u16(s.length).concat([...s].map(c => c.charCodeAt(0))); }
// VMAD version 5, object format 2. props: [name, type, value]; type 1 object, 3 int, 5 bool, 99 a type the game never wrote.
function vmad(scripts) {
  let b = u16(5).concat(u16(2), u16(scripts.length));
  for (const s of scripts) {
    b = b.concat(wstr(s.name), [0], u16(s.props.length));
    for (const [n, t, v] of s.props) {
      b = b.concat(wstr(n), [t], [1]);
      if (t === 1) { b = b.concat(u16(0), u16(0xffff), u32(v)); }
      else if (t === 3) { b = b.concat(u32(v)); }
      else if (t === 5) { b = b.concat([v ? 1 : 0]); }
      else { b = b.concat(u32(v)); }
    }
  }
  return Uint8Array.from(b);
}
function field(type, bytes) { return { type, data: Uint8Array.from(bytes) }; }
const records = {};   // global id -> { type, fields, owner: 'copy' | 'master' }
function ref(id, base, opts) {
  const fields = [field('NAME', u32(base))];
  if (opts && opts.vmad) { fields.push(field('VMAD', opts.vmad)); }
  if (opts && opts.link) { fields.push(field('XLKR', u32(0).concat(u32(opts.link)))); }
  records[id] = { type: 'REFR', fields, copy: (id >>> 24) === 5 };
}
function base(id, type, scripts) {
  const fields = [];
  if (scripts) { fields.push(field('VMAD', vmad(scripts))); }
  records[id] = { type, fields, copy: false };
}
const pillarScript = (i, s) => [{ name: 'defaultPuzzlePillarScript', props: [['initialState', 3, i], ['solveState', 3, s]] }];
const ringScript = (i, s) => [{ name: 'HallofStoriesDiskScript', props: [['initialState', 3, i], ['solveState', 3, s]] }];

// Bases, as the masters have them.
base(0xaa8ce, 'ACTI', [{ name: 'defaultPuzzlePillarScript', props: [['solveState', 3, 1], ['initialState', 3, 2]] }]);
base(0xb7db4, 'FURN', [{ name: 'TrapLever', props: [['TriggerType', 3, 2]] }]);
base(0x3e726, 'ACTI', [{ name: 'default2StateActivator', props: [] }]);
base(0x4e2b2, 'ACTI', [{ name: 'HallofStoriesKeyholeScript', props: [['ringCount', 3, 3], ['ActivateWithoutObjMessage', 1, 0x50962]] }]);
base(0x50553, 'ACTI'); base(0x50554, 'ACTI'); base(0x50555, 'ACTI');
base(0x4e2b3, 'ACTI'); base(0x52172, 'MSTT'); base(0x173fc, 'ACTI');
base(0x68930, 'DOOR');
base(0x21513, 'ACTI', [{ name: 'TrapLever', props: [['TriggerType', 3, 2]] }, { name: 'NorLever01SCRIPT', props: [] }]);

// The tier copy of the Temple: the lever, its three pillars, the portcullis.
const LEVER = C(0x200101), P1 = C(0x200102), P2 = C(0x200103), P3 = C(0x200104), GATE = C(0x200105), DART = C(0x200106);
ref(LEVER, 0xb7db4, { vmad: vmad([{ name: 'defaultPillarPuzzleLever', props: [
  ['pillarCount', 3, 3], ['refActOnSuccess01', 1, L(0x200105)], ['refActOnFailure01', 1, L(0x200106)], ['puzzleDoorActivator', 1, L(0x200107)]] },
  { name: 'traplever', props: [] }]) });
ref(P1, 0xaa8ce, { vmad: vmad(pillarScript(1, 3)), link: L(0x200101) });
ref(P2, 0xaa8ce, { vmad: vmad(pillarScript(3, 2)), link: L(0x200101) });
ref(P3, 0xaa8ce, { vmad: vmad(pillarScript(1, 2)), link: L(0x200101) });
ref(GATE, 0x3e726);
ref(DART, 0x173fc);
// The tier copy of the Sanctum: keyhole, three rings, door, dust.
const KEY = C(0x200201), LR = C(0x200202), MR = C(0x200203), SR = C(0x200204), DOOR = C(0x200205), DUST = C(0x200206);
const CLAW = 0x39647;
ref(KEY, 0x4e2b2, { link: L(0x200205), vmad: vmad([{ name: 'HallofStoriesKeyholeScript', props: [
  ['doorFX', 1, L(0x200206)], ['smallRing', 1, L(0x200204)], ['mediumRing', 1, L(0x200203)], ['largeRing', 1, L(0x200202)],
  ['myMiscObject', 1, CLAW], ['myQuest', 1, 0x39645], ['myQuestStageSuccess', 3, 50], ['doorBase', 1, L(0x200205)],
  ['refActOnFailure01', 1, L(0x200207)], ['refActOnFailure02', 1, L(0x200208)]] }]) });
ref(LR, 0x50553, { vmad: vmad(ringScript(3, 2)), link: L(0x200201) });
ref(MR, 0x50554, { vmad: vmad(ringScript(1, 3)), link: L(0x200201) });
ref(SR, 0x50555, { vmad: vmad(ringScript(2, 1)), link: L(0x200201) });
ref(DOOR, 0x4e2b3);
ref(DUST, 0x52172);
// The flame traps the copy's keyhole sets off at a wrong try (#8493).
const FLAME1 = C(0x200207), FLAME2 = C(0x200208);
ref(FLAME1, 0x173fc); ref(FLAME2, 0x173fc);
// A keyhole the game marks always-succeeds (Reachwater Rock's inner doors).
const KEY2 = C(0x200301), DOOR2 = C(0x200302), R2 = [C(0x200303), C(0x200304), C(0x200305)];
ref(KEY2, 0x4e2b2, { link: L(0x200302), vmad: vmad([{ name: 'HallofStoriesKeyholeScript', props: [
  ['activationAlwaysSucceeds', 5, true], ['allowNonPlayerActivation', 5, true], ['myMiscObject', 1, 0xed417],
  ['largeRing', 1, L(0x200303)], ['mediumRing', 1, L(0x200304)], ['smallRing', 1, L(0x200305)], ['doorBase', 1, L(0x200302)]] }]) });
ref(DOOR2, 0x4e2b3);
R2.forEach(r => ref(r, 0x50553, { vmad: vmad(ringScript(1, 3)), link: L(0x200301) }));
// The tundra's pull bar, whose pillars open a trap door (a DOOR).
const BAR = 0xdb5cd, TP = [0xdb5a4, 0xdb5c7, 0xdb5c9], TRAPDOOR = 0xdb5a5;
ref(BAR, 0x98668, { vmad: vmad([{ name: 'defaultPillarPuzzleLever', props: [['pillarCount', 3, 3], ['refActOnSuccess01', 1, TRAPDOOR]] },
  { name: 'TrapLever', props: [] }, { name: 'defaultBlockFollowerActivation', props: [] }]) });
base(0x98668, 'ACTI', [{ name: 'NorPullBar01SCRIPT', props: [] }, { name: 'TrapLever', props: [['TriggerType', 3, 2]] }]);
ref(TP[0], 0xaa8ce, { link: BAR });                                   // the base's values: 2, right at 1
ref(TP[1], 0xaa8ce, { vmad: vmad(pillarScript(1, 3)), link: BAR });
ref(TP[2], 0xaa8ce, { vmad: vmad(pillarScript(3, 2)), link: BAR });
ref(TRAPDOOR, 0x68930);
// Geirmund's Hall uses the activator variants of the lever and pillars.
const GEIRMUND_LEVER = 0xf13af, GEIRMUND_GATE = 0xa5bfb;
const GEIRMUND_PILLARS = [[0xa5ce2, 2, 1], [0xa5ce5, 1, 3], [0xa5ce7, 3, 3], [0xa5ce9, 1, 2]];
base(0xf13ac, 'ACTI', [{ name: 'defaultPillarPuzzleLeverNoFurn', props: [] }]);
base(0xf13ae, 'ACTI', [{ name: 'defaultPuzzlePillarNoFurn', props: [] }]);
base(0x23a32, 'ACTI');
ref(GEIRMUND_LEVER, 0xf13ac, { vmad: vmad([{ name: 'defaultPillarPuzzleLeverNoFurn', props: [
  ['pillarCount', 3, 3], ['refActOnSuccess01', 1, GEIRMUND_GATE], ['puzzleDoorActivator', 1, GEIRMUND_GATE],
] }, { name: 'defaultBlockFollowerActivation', props: [] }]) });
ref(GEIRMUND_GATE, 0x23a32, { vmad: vmad([{ name: 'default2StateActivator', props: [] }]) });
for (const [refId, start, solution] of GEIRMUND_PILLARS) {
  ref(refId, 0xf13ae, { vmad: vmad([{ name: 'defaultPuzzlePillarNoFurn', props: [
    ['initialState', 3, start], ['solveState', 3, solution],
  ] }]), link: GEIRMUND_LEVER });
}
// Kolbjorn Barrow's second puzzle: a pillar another script decides for.
const KOLB = 0x03020b75;
ref(KOLB, 0xaa8ce, { vmad: vmad([{ name: 'DLC2dunKolbjornPuzzlePillarScript', props: [['initialState', 3, 1]] },
  { name: 'defaultPuzzlePillarScript', props: [] }, { name: 'defaultNoFavorOnLoad', props: [] }]), link: 0x03020b86 });
// An ordinary lever, and a placed thing whose script data the game never wrote.
const PLAIN = 0x6a9e2, BAD = C(0x200401);
ref(PLAIN, 0x21513);
ref(BAD, 0xaa8ce, { vmad: vmad([{ name: 'defaultPuzzlePillarScript', props: [['initialState', 99, 1]] }]), link: LEVER });

let HARM_NEAR = [];
// Traps whose activation the engine refuses, by descriptor (#8493).
const REFUSE = new Set();
function box(reachable = true, waitForLever, saved = {}, existingGlobal = {}, pulls = [BAR]) {
  const calls = [], said = [], logs = [], sets = [];
  const packs = {};
  const timers = [];
  const mp = standInEngine({
    lookupEspmRecordById(id) {
      const r = records[id >>> 0];
      if (!r) { return { record: null }; }
      return {
        record: { type: r.type, fields: r.fields },
        toGlobalRecordId(local) { return r.copy && (local >>> 24) === 1 ? (COPY | (local & 0xffffff)) : local; }
      };
    },
    getDescFromId(id) { return (id >>> 0).toString(16) + ((id >>> 24) === 5 ? ':Thornswood-Content.esp' : ':Skyrim.esm'); },
    callPapyrusFunction(kind, cls, fn, self, args) {
      calls.push({ kind, cls, fn, self: self.desc, args });
      if (fn === 'Activate' && REFUSE.has(self.desc)) { throw new Error('Only activation parents can activate this object'); }
      if (fn === 'PlayAnimationAndWait') return waitForLever;
    },
    get(id, key) {
      if (key === 'inventory') { return { entries: packs[id] || [] }; }
      if (key === 'worldOrCellDesc') {
        if (id === BAR) { return 'd74:Skyrim.esm'; }
        if (id === GEIRMUND_LEVER) { return 'a5a71:Skyrim.esm'; }
        if (id === 0x8c3f1) { return '5f536:Skyrim.esm'; }
        return '22c001:Thornswood-Content.esp';
      }
      if (key === 'pos') { return [5002, -902, -753]; }
      if (key === 'isDisabled') { return saved['disabled:' + id]; }
      return undefined;
    },
    set(id, key, v) {
      sets.push({ id, key, v });
      if (key === 'isDisabled') saved['disabled:' + id] = v;
    },
    getNeighborsByPosition(cell, pos) {
      if (cell === 'd74:Skyrim.esm') { return [BAR, TRAPDOOR].concat(TP); }
      if (cell === 'a5a71:Skyrim.esm') { return [GEIRMUND_LEVER, GEIRMUND_GATE, ...GEIRMUND_PILLARS.map(([refId]) => refId)]; }
      if (cell === '5f536:Skyrim.esm') { return HARM_NEAR; }
      return [LEVER, P1, P2, P3, GATE, DART, BAD, PLAIN, 0xff000123];
    }
  });
  const g = existingGlobal;
  new Function('globalThis', 'mp', 'say', 'console', 'withinResourceReach', 'FOLGUNTHUR_CATA_LEVERS',
    'YSGRAMOR_EXIT_CHAINS', 'FOLGUNTHUR_SHAFT_CONTROLS', 'FOLGUNTHUR_BRIDGE_KEYHOLE', 'FOLGUNTHUR_CLAW_GATES', 'FOLGUNTHUR_ENTRY_PULLS', 'FOLGUNTHUR_ROTATING_LEVERS', 'GEIRMUND_EXIT_LEVER',
    'HARMUGSTAHL_LEVERS', 'PILLAR_PUZZLE_PULLS', 'idOf', 'setTimeout', BLOCK)(
    g, mp, (id, line) => said.push({ id, line }), { log: l => logs.push(String(l)) }, () => reachable,
    [0xadba3, 0x85659, 0x85658, 0x85657], [0x10f995, 0xdbdbd],
    [0x85f8c, 0x85dd7, 0x85dd8, 0x85dd9], 0xe6cd3, [0xab7bd, 0xab7ec, 0xad647, 0xad650, 0xad653], [0x85643, 0x85644, 0x85646], [0x85d9f, 0x85da0], 0xa5df2, [0x5f86e, 0x5f86f, 0x5f86d, 0x5f86c], pulls,
    desc => parseInt(desc, 16), (f, ms) => timers.push({f, ms}));
  return { g, calls, said, logs, sets, packs, timers, P: g.__thornswoodPuzzles };
}
const A = 0xff000001, B = 0xff000002;
function anims(calls, id) {
  const desc = (id >>> 0).toString(16);
  return calls.filter(c => c.fn.startsWith('PlayAnimation') && c.self.startsWith(desc + ':')).map(c => c.args[0]);
}
// What the server activated, as "trap<by" (#8493): ObjectReference.Activate
// on the trap, with the lever or keyhole as the activator and the game's
// own processing as well (abDefaultProcessingOnly false).
const short = desc => desc.split(':')[0];
function activations(calls) {
  return calls.filter(c => c.fn === 'Activate')
    .map(c => short(c.self) + '<' + short(c.args[0].desc) + (c.args[1] === false ? '' : '!'));
}
const hx = id => (id >>> 0).toString(16);

// ===================================================================== A
{
  const w = box();
  const P = w.P;
  yes('A: the block hands out its press', !!(P && P.pressed));
  yes('A: the pillars of the copy\'s lever are found by their link, nothing else', P.pillars(LEVER).join() === [P1, P2, P3].join());
  yes('A: a thing that is no piece is not taken', P.pressed(A, PLAIN) === false && P.pressed(A, GATE) === false);
  yes('A: nor anything the server made', P.pressed(A, 0xff000123) === false);

  w.said.length = 0;
  yes('A: the lever is taken', P.pressed(A, LEVER) === true);
  yes('A: pulled with the pillars wrong, the gate stays shut, and the presser is told', anims(w.calls, GATE).length === 0 &&
    w.said.length === 1 && w.said[0].id === A && /pillars do not stand right/.test(w.said[0].line));
  yes('A: a wrong pull sets off the trap the lever\'s record names, with the lever as the activator (#8493)',
    activations(w.calls).join() === hx(DART) + '<' + hx(LEVER));

  // Pillar 1: 1 -> 3, two turns; pillar 2: 3 -> 2, two turns; pillar 3: 1 -> 2, one.
  P.pressed(A, P1); P.pressed(B, P1);
  yes('A: a pillar turns one place each press, playing the turn out of the place it leaves',
    anims(w.calls, P1).join() === 'Trigger01,Trigger02' && P.positionOf(P1, P.pieceOf(P1)) === 3);
  yes('A: the turn is the server\'s, played on the server, so every client in the room sees it',
    w.calls.every(c => c.kind === 'method' && c.cls === 'ObjectReference'));
  P.pressed(A, P2);
  yes('A: from the third place it goes round to the first', anims(w.calls, P2).join() === 'Trigger03' && P.positionOf(P2, P.pieceOf(P2)) === 1);
  P.pressed(A, P2); P.pressed(A, P3);
  yes('A: the copy\'s pillars read their places from its own records', P.positionOf(P2, P.pieceOf(P2)) === 2 && P.positionOf(P3, P.pieceOf(P3)) === 2);
  yes('A: a pillar turn says nothing', w.said.length === 1);

  P.pressed(B, LEVER);
  yes('A: all three right, the lever opens the copy\'s portcullis with the game\'s "open"', anims(w.calls, GATE).join() === 'open');
  yes('A: and says so to whoever pulled it', /gate grinds open/.test(w.said[w.said.length - 1].line) && w.said[w.said.length - 1].id === B);
  P.pressed(A, LEVER);
  yes('A: pulled again, it opens nothing more', anims(w.calls, GATE).length === 1 && /already open/.test(w.said[w.said.length - 1].line));
  const before = anims(w.calls, P1).length;
  P.pressed(A, P1);
  yes('A: an opened puzzle\'s pillars no longer turn', anims(w.calls, P1).length === before && P.positionOf(P1, P.pieceOf(P1)) === 3);
  yes('A: the dart trap is not fired', anims(w.calls, DART).length === 0);
  yes('A: neither the right pull nor a pull on the open gate sets off the trap again (#8493)',
    activations(w.calls).length === 1);
}
{
  const w = box();
  const P = w.P;
  P.pressed(A, KEY);
  yes('A: the keyhole without its claw does nothing, and says why', anims(w.calls, DOOR).length === 0 && /dragon claw you do not carry/.test(w.said[0].line));
  yes('A: and without the claw it sets off nothing, as the game only shows its message (#8493)', activations(w.calls).length === 0);
  w.packs[A] = [{ baseId: CLAW, count: 1 }];
  P.pressed(A, KEY);
  yes('A: with the claw and the rings as they start, the door stays shut', anims(w.calls, DOOR).length === 0 && /rings do not show its carving/.test(w.said[1].line));
  yes('A: and the keyhole sets off both traps its record names, with itself as the activator (#8493)',
    activations(w.calls).join() === [hx(FLAME1) + '<' + hx(KEY), hx(FLAME2) + '<' + hx(KEY)].join());
  // Large 3 -> 2, medium 1 -> 3, small 2 -> 1.
  P.pressed(B, LR); P.pressed(B, LR);
  P.pressed(B, MR); P.pressed(B, MR);
  P.pressed(B, SR); P.pressed(B, SR);
  yes('A: each ring turns with the game\'s own animations',
    anims(w.calls, LR).join() === 'Trigger03,Trigger01' && anims(w.calls, MR).join() === 'Trigger01,Trigger02' && anims(w.calls, SR).join() === 'Trigger02,Trigger03');
  P.pressed(B, KEY);
  yes('A: somebody else without the claw still cannot open it', anims(w.calls, DOOR).length === 0);
  P.pressed(A, KEY);
  yes('A: the claw and the rings as carved: the door opens for everybody', anims(w.calls, DOOR).join() === 'Open');
  yes('A: the keyhole turns and the dust rises', anims(w.calls, KEY).join() === 'Trigger01' && anims(w.calls, DUST).join() === 'FXDoorOpen');
  yes('A: the presser is told', /door sinks into the floor/.test(w.said[w.said.length - 1].line));
  P.pressed(A, LR);
  yes('A: the rings of an open door no longer turn', anims(w.calls, LR).length === 2 && /rings no longer turn/.test(w.said[w.said.length - 1].line));
  P.pressed(A, KEY);
  yes('A: the keyhole opens nothing twice', anims(w.calls, DOOR).length === 1);
  yes('A: the right try and a try at the open door set off nothing more (#8493)', activations(w.calls).length === 2);
}
{
  // #8493: a trap the engine refuses to activate is named in the log, and
  // the next one is still set off.
  REFUSE.add(hx(FLAME1) + ':Thornswood-Content.esp');
  const w = box();
  w.packs[A] = [{ baseId: CLAW, count: 1 }];
  w.P.pressed(A, KEY);
  REFUSE.clear();
  yes('A: a refused trap is named in the log and the other is still set off',
    activations(w.calls).length === 2 && w.logs.some(l => l.includes('could not set off ' + hx(FLAME1))) &&
    w.logs.some(l => l.includes('set off ' + hx(FLAME2))) && /rings do not show its carving/.test(w.said[0].line));
}
{
  const w = box();
  w.P.pressed(A, KEY2);
  yes('A: an always-succeeds keyhole sets off nothing (#8493)', activations(w.calls).length === 0);
}
{
  const w = box();
  w.P.pressed(A, KEY2);
  yes('A: a keyhole the game marks always-succeeds opens with no claw and the rings anywhere', anims(w.calls, DOOR2).join() === 'Open');
}
{
  const w = box();
  const P = w.P;
  P.pressed(A, TP[0]);                 // 2 -> 3
  P.pressed(A, TP[0]); P.pressed(A, TP[1]); P.pressed(A, TP[1]); P.pressed(A, TP[2]); P.pressed(A, TP[2]);
  yes('A: a pillar whose values are its base\'s reads them there', P.positionOf(TP[0], P.pieceOf(TP[0])) === 1);
  P.pressed(A, BAR);
  yes('A: a lever whose gate is a door opens it the engine\'s way, for everybody',
    w.sets.length === 1 && w.sets[0].id === TRAPDOOR && w.sets[0].key === 'isOpen' && w.sets[0].v === true && anims(w.calls, TRAPDOOR).length === 0);
  yes('A: the tundra\'s pull bar is pulled by the server, for everybody (#8491)', anims(w.calls, BAR).join() === 'Pull');
  P.pressed(A, BAR);
  yes('A: pulled again once the trap door is open, the bar still moves and nothing opens twice',
    anims(w.calls, BAR).join() === 'Pull,Pull' && w.sets.length === 1);
  yes('A: a pull the server answers by its reference is a puzzle pull bar, so nothing is logged against it',
    !w.logs.some(l => /waits for the server but is no puzzle/.test(l)));
}
{
  const w = box(true, undefined, {}, {}, [BAR, PLAIN, 0x12345]);
  yes('A: a listed pull that is an ordinary lever, or no record, is named in the log (#8491)',
    w.logs.filter(l => /waits for the server but is no puzzle pull chain or pull bar here/.test(l)).length === 2 &&
    w.logs.some(l => l.includes('pull ' + PLAIN.toString(16) + ' waits')) && w.logs.some(l => l.includes('pull 12345 waits')));
  w.P.pressed(A, LEVER);
  yes('A: a furniture lever plays no pull of its own', anims(w.calls, LEVER).length === 0);
}
{
  const w = box();
  const P = w.P;
  yes('A: Geirmund\'s activator lever discovers all four authored pillars',
    P.pillars(GEIRMUND_LEVER).join() === GEIRMUND_PILLARS.map(([refId]) => refId).join());
  yes('A: the first pull leaves Geirmund\'s gate shut and animates its lever',
    P.pressed(A, GEIRMUND_LEVER) && anims(w.calls, GEIRMUND_GATE).length === 0 &&
    anims(w.calls, GEIRMUND_LEVER).join() === 'FullPull');
  P.pressed(A, GEIRMUND_PILLARS[0][0]);
  P.pressed(A, GEIRMUND_PILLARS[0][0]);
  P.pressed(A, GEIRMUND_PILLARS[3][0]);
  yes('A: three right pillars open Geirmund\'s gate, with the fourth left unchanged',
    P.pressed(B, GEIRMUND_LEVER) && anims(w.calls, GEIRMUND_GATE).join() === 'open' &&
    anims(w.calls, GEIRMUND_LEVER).join() === 'FullPull,FullPush' &&
    P.positionOf(GEIRMUND_PILLARS[1][0], P.pieceOf(GEIRMUND_PILLARS[1][0])) === 1);
  P.pressed(A, GEIRMUND_LEVER);
  yes('A: Geirmund\'s solved gate only opens once', anims(w.calls, GEIRMUND_GATE).length === 1);
}
{
  const w = box();
  yes('A: a pillar another script decides for is left to it', w.P.pressed(A, KOLB) === false && w.logs.some(l => /dlc2dunkolbjornpuzzlepillarscript also decides/.test(l)));
  yes('A: a placed thing whose script data cannot be read is no piece, and the log says so',
    w.P.pressed(A, BAD) === false && w.logs.some(l => /could not read/.test(l)));
  yes('A: it is read once', w.P.pressed(A, BAD) === false && w.logs.filter(l => /could not read/.test(l)).length === 1);
}

{
  const frontChain = 0x10f995, backChain = 0xdbdbd, exit = 0xdbdbc;
  const animatedBase = 0x23a32, chainBase = 0x98665;
  ref(frontChain, chainBase);
  ref(backChain, chainBase);
  ref(exit, animatedBase);
  records[exit].fields.push(field('XAPR', u32(frontChain).concat(u32(0))),
    field('XAPR', u32(backChain).concat(u32(0))));

  const w = box();
  yes('either Ysgramor chain can raise its shared exit gate',
    w.P.pressed(A, frontChain) && anims(w.calls, exit).join() === 'open' && anims(w.calls, frontChain).join() === 'Pull');
  yes('a chain on the other side toggles the same exit gate',
    w.P.pressed(B, backChain) && anims(w.calls, exit).join() === 'open,close' && anims(w.calls, backChain).join() === 'Pull');
  const distant = box(false);
  yes('an out-of-reach exit chain cannot be used', distant.P.pressed(A, frontChain) && distant.calls.length === 0);
  const wrong = records[exit].fields.pop();
  const bad = box();
  try {
    bad.P.pressed(A, frontChain);
    yes('both published activation parent links are required', bad.calls.length === 0);
  } catch (error) {
    yes('both published activation parent links are required', bad.calls.length === 0 && /activation parents/.test(error.message));
  }
  records[exit].fields.push(wrong);
}

// Geirmund's Hall's way out (#8607): its lever opens a secret cave door for everybody.
{
  const lever = 0xa5df2, door = 0xa5ada, leverBase = 0x21513, doorBase = 0x6fd4d;
  base(doorBase, 'DOOR');
  ref(lever, leverBase);
  ref(door, doorBase);
  records[door].fields.push(field('XAPR', u32(lever).concat(u32(0))));
  const w = box();
  const opens = (calls) => calls.filter(c => c.id === door && c.key === 'isOpen').map(c => c.v);
  w.said.length = 0;
  yes('G1 the Geirmund lever is the server\'s press', w.P.pressed(A, lever) === true);
  yes('G1 it opens the secret door for everybody and pulls the lever down',
    opens(w.sets).join() === 'true' && anims(w.calls, lever).join() === 'FullPull');
  yes('G1 and tells the presser the way out is open',
    w.said.length === 1 && w.said[0].id === A && /grinds open on the way out/.test(w.said[0].line));
  w.P.pressed(B, lever);
  yes('G2 a second pull pushes the lever back up and leaves the door open, so nobody is shut in',
    opens(w.sets).join() === 'true,true' && anims(w.calls, lever).join() === 'FullPull,FullPush');
  const distant = box(false);
  yes('G3 out of reach, the lever does nothing', distant.P.pressed(A, lever) === true && distant.calls.length === 0 &&
    !distant.sets.some(c => c.id === door));
  const busy = box(true, new Promise(() => {}));
  busy.P.pressed(A, lever); busy.P.pressed(B, lever);
  yes('G4 while the lever moves another pull is ignored', anims(busy.calls, lever).join() === 'FullPull');
  const link = records[door].fields.pop();
  const bad = box();
  let threw = '';
  try { bad.P.pressed(A, lever); } catch (error) { threw = error.message; }
  yes('G5 a door that no longer names the lever as its activate parent is not opened',
    !bad.sets.some(c => c.id === door) && (threw === '' || /does not match its lever/.test(threw)));
  records[door].fields.push(link);
}

// ===================================================================== B
{
  const SA = read('game/gamemode/scripted-activators.ts');
  const on = SA.indexOf('mp.onActivate = guard(');
  const hall = SA.indexOf('chargen.activateInHall', on);
  const ask = SA.indexOf('puzzles.pressed(casterRefrId, refrId)', on);
  const desk = SA.indexOf('collegeDesk.deskActivated', on);
  yes('B: onActivate asks the puzzles block after the creation cellar, before the rest of the chain', on > 0 && hall > on && ask > hall && desk > ask);
  const after = SA.slice(ask, ask + 400);
  yes('B: a piece\'s press ends there, refused to the engine', /if \(piece\) return false;/.test(after));
  // No list of server answered bases is published any more: the client
  // presses nothing a second time now that the server runs the game's
  // scripts, and a piece's press is refused above (#8189, #9022).
  yes('B: no list of server answered bases is published', SA.indexOf('server-bases.json') < 0 && SA.indexOf('PUZZLE_BASES') < 0);
  const order = JSON.parse(read('game/gamemode/order.json')).parts;
  yes('B: the block loads after the scripted activators block', order.indexOf('dungeon-puzzles.ts') > order.indexOf('scripted-activators.ts'));
}


// ===================================================================== H
// Harmugstahl's four levers (#8609): the script's toggle sets, run by the server.
{
  const L = [0x5f86e, 0x5f86f, 0x5f86d, 0x5f86c];          // lever01..lever04
  const D = [0x65592, 0x65591, 0x65590, 0x6558f];          // door01..door04
  const marker = 0x8c3f0, gate = 0x8c3f1, collision = 0xd45e7, gatePoles = [0x8c3ef, 0x8c3f2];
  const props = [['door01', 1, D[0]], ['door02', 1, D[1]], ['door03', 1, D[2]], ['door04', 1, D[3]],
    ['door05', 1, gate], ['lever01', 1, L[0]], ['lever02', 1, L[1]], ['lever03', 1, L[2]], ['lever04', 1, L[3]],
    ['startTrigger', 1, 0x8c407], ['doorStart', 1, 0x70340], ['Collision', 1, collision]];
  const writeMarker = (p) => {
    ref(marker, 0x3b, { vmad: vmad([{ name: 'dunHarmugstahlLeverScript', props: p }]) });
    for (const id of L.concat([0x8c407])) { records[marker].fields.push(field('XAPR', u32(id).concat(u32(0)))); }
  };
  writeMarker(props);
  base(0x8c409, 'ACTI');
  for (const id of L) { ref(id, 0x21513); }
  for (const id of D) { ref(id, 0x3e726, { vmad: vmad([{ name: 'default2StateActivator', props: [['isOpen', 5, true]] }]) }); }
  ref(gate, 0x8c409);
  for (const id of gatePoles) {
    ref(id, 0x3e726);
    records[id].fields.push(field('XAPR', u32(gate).concat(u32(0))));
  }
  ref(0x8c3fa, 0x3e726);  // a pole of another gate, beside it
  records[0x8c3fa].fields.push(field('XAPR', u32(0x70340).concat(u32(0))));
  HARM_NEAR = [gate, ...gatePoles, 0x8c3fa, 0xff000777];
  const last = (calls, id) => anims(calls, id).slice(-1)[0];
  const gateOpen = (w) => w.sets.some(s => s.id === gate && s.key === 'isDisabled' && s.v === true);

  const saved = {};
  const w = box(true, undefined, saved);
  yes('H1 at load the four poles and the last gate are shut for everybody, as the puzzle starts',
    D.every(id => anims(w.calls, id).join() === 'close') && gatePoles.every(id => anims(w.calls, id).join() === 'close') &&
    anims(w.calls, 0x8c3fa).length === 0);
  w.said.length = 0;
  yes('H2 lever01 is the server\'s press, and flips poles 1 and 2 only',
    w.P.pressed(A, L[0]) === true && last(w.calls, D[0]) === 'open' && last(w.calls, D[1]) === 'open' &&
    anims(w.calls, D[2]).join() === 'close' && anims(w.calls, D[3]).join() === 'close' &&
    anims(w.calls, L[0]).join() === 'FullPull' && !gateOpen(w) && w.said.length === 0);
  w.P.pressed(B, L[3]);
  yes('H3 lever04 flips poles 3 and 4; all four open lowers the last gate and saves it solved',
    D.every(id => last(w.calls, id) === 'open') && gatePoles.every(id => last(w.calls, id) === 'open') &&
    gateOpen(w) && saved['disabled:' + gate] === true);
  yes('H3 and the one who solved it is told', w.said.length === 1 && w.said[0].id === B && /sinks into the floor/.test(w.said[0].line));
  const before = w.calls.length;
  w.P.pressed(A, L[1]);
  yes('H4 solved, a lever moves nothing and says why', w.calls.length === before &&
    /no longer moves them/.test(w.said[w.said.length - 1].line));

  const restart = box(true, undefined, saved);
  yes('H5 after a restart a solved gate comes back open, poles and all',
    D.every(id => anims(restart.calls, id).join() === 'open') && gatePoles.every(id => anims(restart.calls, id).join() === 'open'));

  const fresh = box();
  fresh.P.pressed(A, L[1]);
  const afterTwo = D.map(id => last(fresh.calls, id)).join();
  fresh.P.pressed(B, L[2]);
  yes('H6 lever02 flips poles 1, 2 and 3, and lever03 flips 2, 3 and 4, as the script does',
    afterTwo === 'open,open,open,close' && D.map(id => last(fresh.calls, id)).join() === 'open,close,close,open' &&
    !gateOpen(fresh));
  fresh.P.pressed(A, L[1]);
  yes('H6 a lever pulled again goes back up', anims(fresh.calls, L[1]).join() === 'FullPull,FullPush');

  const far = box(false);
  const atLoad = far.calls.length;
  yes('H7 out of reach, a lever does nothing', far.P.pressed(A, L[0]) === true && far.calls.length === atLoad);
  const busy = box(true, new Promise(() => {}));
  busy.P.pressed(A, L[0]); busy.P.pressed(B, L[3]);
  yes('H8 while a lever moves another pull is ignored', anims(busy.calls, L[3]).length === 0 && !gateOpen(busy));

  writeMarker(props.map(([n, t, v]) => n === 'lever01' ? [n, t, L[1]] : [n, t, v]));
  const bad = box();
  let threw = '';
  try { bad.P.pressed(A, L[0]); } catch (error) { threw = error.message; }
  yes('H9 a marker that names other levers moves nothing',
    D.every(id => anims(bad.calls, id).length === 0) && !gateOpen(bad) && /four levers/.test(threw) &&
    bad.logs.some(l => /Could not set the Harmugstahl gates/.test(l)));
  writeMarker(props);
}

done();
