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
//    the character hall door, and its bases are published so the client does
//    not turn a ring a second time; the block loads after the scripted
//    activators block.
// C. The bases on the list are every base a ring, a pillar or a keyhole
//    stands on in the masters, as measured.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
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
// Folgunthur's two gates of poles behind the claw keyholes (#8594).
const CLAW_POLES_A = [0xab791, 0xab793, 0xab7b6], CLAW_POLES_B = [0xab7c2, 0xab7c4, 0xab7e7];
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
  const mp = {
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
        if (id === 0xab709 || id === 0xab7eb) { return 'ab531:Skyrim.esm'; }
        if (id === 0xad654) { return '15280:Skyrim.esm'; }
        if (id === 0x8c3f1) { return '5f536:Skyrim.esm'; }
        return '22c001:Thornswood-Content.esp';
      }
      if (key === 'pos') { return [5002, -902, -753]; }
      if (key === 'private.thornswoodFolgunthurBridge') { return saved[id]; }
      if (key === 'private.thornswoodFolgunthurClawGate') { return saved['claw' + id]; }
      if (key === 'private.thornswoodFolgunthurRotating') { return saved['turn' + id]; }
      if (key === 'isDisabled') { return saved['disabled:' + id]; }
      return undefined;
    },
    set(id, key, v) {
      sets.push({ id, key, v });
      if (key === 'private.thornswoodFolgunthurBridge') saved[id] = v;
      if (key === 'private.thornswoodFolgunthurClawGate') saved['claw' + id] = v;
      if (key === 'private.thornswoodFolgunthurRotating') saved['turn' + id] = v;
      if (key === 'isDisabled') saved['disabled:' + id] = v;
    },
    getNeighborsByPosition(cell, pos) {
      if (cell === 'd74:Skyrim.esm') { return [BAR, TRAPDOOR].concat(TP); }
      if (cell === '15280:Skyrim.esm') { return [0xad654, 0xad653, 0xad641, 0xad642, 0xad643, 0xad644, 0xad648, 0xad64e]; }
      if (cell === 'ab531:Skyrim.esm') { return [0xab709, 0xab7eb, 0xe6d26, 0xe6d27, 0xab7bd, 0xab7ec].concat(CLAW_POLES_A, CLAW_POLES_B, [0xff000777]); }
      if (cell === 'a5a71:Skyrim.esm') { return [GEIRMUND_LEVER, GEIRMUND_GATE, ...GEIRMUND_PILLARS.map(([refId]) => refId)]; }
      if (cell === '5f536:Skyrim.esm') { return HARM_NEAR; }
      return [LEVER, P1, P2, P3, GATE, DART, BAD, PLAIN, 0xff000123];
    }
  };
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

// Exact Skyrim records from Folgunthur's first gate room.
{
  const controller = 0xae74e;
  const levers = [0xadba3, 0x85659, 0x85658, 0x85657];
  const gates = [0xadaab, 0xadaac, 0xadaad, 0xadaae];
  const routes = [[0, 2, 3], [1, 2], [2], [0, 3]];
  const props = levers.map((id, i) => ['Lever' + (i + 1), 1, id])
    .concat(gates.map((id, i) => ['Gate' + (i + 1), 1, id]));
  ref(controller, 0x79986, { vmad: vmad([{ name: 'dunFolgunthurCataLeverPuzzle', props }]) });
  for (const id of levers) ref(id, 0x21513);
  for (const id of gates) ref(id, 0x23a32);
  base(0x23a32, 'ACTI', [{ name: 'default2StateActivator', props: [] }]);

  for (const [index, lever] of levers.entries()) {
    const w = box();
    yes('Folgunthur lever ' + (index + 1) + ' opens the gates linked to it',
      w.P.pressed(A, lever) && gates.every((gate, k) => anims(w.calls, gate).join() === (routes[index].includes(k) ? 'open' : '')));
    yes('Folgunthur lever ' + (index + 1) + ' closes the same gates for another character',
      w.P.pressed(B, lever) && gates.every((gate, k) => anims(w.calls, gate).join() === (routes[index].includes(k) ? 'open,close' : '')) &&
      anims(w.calls, lever).join() === 'FullPush,FullPull');
  }
  const w = box();
  for (const lever of [levers[0], levers[1], levers[2]]) w.P.pressed(A, lever);
  yes('the first room can be solved with all four gates raised', gates.every(gate => anims(w.calls, gate).at(-1) === 'open'));
  const distant = box(false);
  yes('a faraway press cannot operate a Folgunthur lever', distant.P.pressed(A, levers[0]) && distant.calls.length === 0);
  let finish;
  const busy = box(true, { then: done => { finish = done; } });
  busy.P.pressed(A, levers[0]);
  yes('another character cannot change the room while the first lever moves',
    busy.P.pressed(B, levers[1]) && anims(busy.calls, levers[1]).length === 0);
  finish();
  busy.P.pressed(B, levers[1]);
  yes('the next lever works after the first completes', anims(busy.calls, levers[1]).join() === 'FullPush');
  yes('an ordinary lever of the same base is left alone', !w.P.pressed(A, PLAIN));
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

// The persistent chain beyond Folgunthur's two rotating doors opens a shaft.
{
  const lever = 0x85f8c, pieces = [0x85dd7, 0x85dd8, 0x85dd9], trapdoor = 0x85ddc;
  const placement = 'defaultPillarPuzzlePullBarNoFurn';
  base(0xf13b4, 'ACTI');
  base(0xf13b5, 'ACTI');
  ref(lever, 0xf13b4, { vmad: vmad([{ name: placement, props: [
    ['pillarCount', 3, 3], ['refActOnSuccess01', 1, trapdoor], ['puzzleDoorActivator', 1, trapdoor]
  ] }]) });
  [[1, 1], [2, 3], [3, 2]].forEach(([start, goal], i) => {
    ref(pieces[i], 0xf13b5, { link: lever, vmad: vmad([{
      name: 'defaultPuzzlePillarPullBarNoFurn', props: [['initialState', 3, start], ['solveState', 3, goal]]
    }]) });
  });
  ref(trapdoor, 0x68930);
  const w = box();
  yes('the lower Folgunthur chain leaves the shaft closed with unsolved pillars',
    w.P.pressed(A, lever) && !w.sets.length && w.said.some(row => row.id === A && /do not stand right/.test(row.line)));
  w.P.pressed(A, pieces[1]);
  w.P.pressed(B, pieces[2]);
  w.P.pressed(A, pieces[2]);
  yes('the lower Folgunthur pillars use their placed starting angles before wrapping',
    w.P.positionOf(pieces[1], w.P.pieceOf(pieces[1])) === 3 &&
    w.P.positionOf(pieces[2], w.P.pieceOf(pieces[2])) === 2);
  yes('a second player can open the same solved shaft trapdoor', w.P.pressed(B, lever) &&
    w.sets.some(s => s.id === trapdoor && s.key === 'isOpen' && s.v === true) &&
    w.calls.some(c => c.fn === 'PlayAnimationAndWait' && c.self === '85f8c:Skyrim.esm' && c.args.join() === 'Pull,Reset'));
  yes('turning a correct pillar can close the open shaft again', w.P.pressed(A, pieces[0]) &&
    w.sets.at(-1)?.id === trapdoor && w.sets.at(-1)?.v === false);
  const far = box(false);
  yes('a distant player cannot change a Folgunthur shaft pillar', far.P.pressed(A, pieces[0]) && !far.calls.length);
  let finish;
  const moving = box(true, { then: complete => { finish = complete; } });
  moving.P.pressed(A, pieces[1]);
  yes('a moving shaft pillar cannot turn twice or let the chain read a mid-turn position',
    moving.P.pressed(B, pieces[1]) && moving.P.pressed(B, lever) && moving.calls.length === 1);
  finish();
  yes('another player can turn a shaft pillar when it finishes',
    moving.P.pressed(B, pieces[1]) && moving.calls.length === 2);
}

{
  const keyhole = 0xe6cd3, link = 0xe6cd6, bridge = 0xab5a4, claw = 0xab7bb;
  base(0xabaa5, 'ACTI');
  base(0x79986, 'ACTI');
  base(0x42ec6, 'ACTI', [{ name: 'default2StateActivator', props: [
    ['openAnim', 2, 'raise'], ['startOpenAnim', 2, 'startRaised'], ['closeAnim', 2, 'lower']
  ] }]);
  ref(keyhole, 0xabaa5, { vmad: vmad([{ name: 'dunFolgunthurDragonKeyholeActivator', props: [
    ['myClawObject', 1, claw], ['MainActivationLink', 1, 0x5d5e7], ['InitialActivationLink', 1, 0x5d5e6]
  ] }]) });
  records[keyhole].fields.push(field('XLKR', u32(0x5d5e7).concat(u32(bridge))),
    field('XLKR', u32(0x5d5e6).concat(u32(link))));
  ref(0xad6ff, 0xabaa5);
  ref(link, 0x79986);
  ref(bridge, 0x42ec6, { vmad: vmad([{ name: 'default2StateActivator', props: [['isOpen', 5, true]] }]) });

  const saved = {};
  const w = box(true, undefined, saved);
  yes('the bridge starts raised before any character touches the keyhole', anims(w.calls, bridge).join() === 'StartRaised');
  yes('the original claw is required at the bridge keyhole', w.P.pressed(A, keyhole) && w.timers.length === 0 &&
    w.said.some(({line}) => /Ivory Dragon Claw/.test(line)));
  yes('other exact placements of the same keyhole base are left alone', !w.P.pressed(A, 0xad6ff));
  const far = box(false);
  far.packs[A] = [{baseId: claw, count: 1}];
  yes('a distant character cannot use the pedestal even with the claw', far.P.pressed(A, keyhole) && far.timers.length === 0);
  w.packs[A] = [{baseId: claw, count: 1}];
  w.packs[B] = [{baseId: claw, count: 1}];
  yes('the claw first activates its authored linker and animates the pedestal', w.P.pressed(A, keyhole) &&
    w.calls.some(call => call.fn === 'Activate' && call.self === 'e6cd6:Skyrim.esm') &&
    anims(w.calls, keyhole).join() === 'Trigger01' && w.timers.length === 1 && w.timers[0]?.ms === 3000 &&
    anims(w.calls, bridge).join() === 'StartRaised');
  const reloadMoving = box(true, undefined, saved, w.g);
  reloadMoving.packs[B] = w.packs[B];
  yes('a reload preserves the pending pedestal transition against another press', reloadMoving.P.pressed(B, keyhole) &&
    reloadMoving.timers.length === 0 && anims(reloadMoving.calls, bridge).length === 0);
  if (w.timers[0]) w.timers[0].f();
  yes('the server latches the bridge down for everyone, without spending the claw',
    anims(w.calls, bridge).join() === 'StartRaised,Lower' && saved[bridge] === true && w.packs[A][0].count === 1);
  const reloadLowered = box(true, undefined, saved, w.g);
  yes('a hot reload never raises an already lowered bridge', anims(reloadLowered.calls, bridge).length === 0);
  const restart = box(true, undefined, JSON.parse(JSON.stringify(saved)));
  yes('a cold restart restores a previously lowered bridge without raising it', anims(restart.calls, bridge).join() === 'Lower');
  restart.packs[B] = w.packs[B];
  yes('another character cannot reset or retrigger the lowered bridge', restart.P.pressed(B, keyhole) && restart.timers.length === 0);
  const unreadable = box(true, undefined, { [bridge]: 'broken' });
  yes('an invalid saved latch is never interpreted as a raised bridge',
    anims(unreadable.calls, bridge).length === 0 && unreadable.logs.some(line => /saved.*latch/.test(line)));
  const authoredLink = records[keyhole].fields.pop();
  const malformed = box();
  malformed.packs[A] = w.packs[A];
  yes('changed authored links fail closed without touching another reference', malformed.P.pressed(A, keyhole) &&
    malformed.calls.length === 0 && malformed.timers.length === 0);
  records[keyhole].fields.push(authoredLink);
}

// ===================================================================== F
// The claw keyholes past Folgunthur's first room (#8594), as Skyrim.esm has
// them (read on One on 11 Dec 2026): the claw and the two link keywords are
// on the keyhole's base, abaa5; each keyhole's LinkCustom02 (5d5e7) is a
// TrapLinker with defaultActivateActivateLinkedRefOnce, whose plain link is
// the TrapLinker every pole of its gate names as activate parent. Neither
// keyhole has a LinkCustom01 (5d5e6).
{
  const claw = 0xab7bb;
  base(0xabaa5, 'ACTI', [{ name: 'dunFolgunthurDragonKeyholeActivator', props: [
    ['MainActivationLink', 1, 0x5d5e7], ['ActivateWithoutObjMessage', 1, 0xe6d28], ['myClawObject', 1, claw],
    ['InitialActivationLink', 1, 0x5d5e6]] }]);
  for (const [keyhole, first, last, poles] of [[0xab7bd, 0xe6d26, 0xab709, CLAW_POLES_A], [0xab7ec, 0xe6d27, 0xab7eb, CLAW_POLES_B]]) {
    ref(keyhole, 0xabaa5, { vmad: vmad([{ name: 'defaultBlockFollowerActivation', props: [] }]) });
    records[keyhole].fields.push(field('XLKR', u32(0x5d5e7).concat(u32(first))));
    ref(first, 0x79986, { vmad: vmad([{ name: 'defaultActivateActivateLinkedRefOnce', props: [] }]), link: last });
    ref(last, 0x79986);
    for (const pole of poles) { ref(pole, 0x587ca); records[pole].fields.push(field('XAPR', u32(last).concat(u32(0)))); }
  }
  // A pole of the other gate standing nearby must never move with this one.
  const KA = 0xab7bd, KB = 0xab7ec;
  const saved = {};
  const w = box(true, undefined, saved);
  yes('F1 a claw keyhole is the server\'s press, and without the claw it says what it takes',
    w.P.pressed(A, KA) === true && w.timers.length === 0 && anims(w.calls, KA).length === 0 &&
    w.said.some(({ line }) => /takes the Ivory Dragon Claw/.test(line)));
  w.packs[A] = [{ baseId: claw, count: 1 }];
  w.P.pressed(A, KA);
  yes('F2 with the claw it turns, and the poles wait the game\'s three seconds',
    anims(w.calls, KA).join() === 'Trigger01' && w.timers.length === 1 && w.timers[0].ms === 3000 &&
    CLAW_POLES_A.every(p => anims(w.calls, p).length === 0));
  w.P.pressed(A, KA);
  yes('F3 a press while it turns does nothing more', anims(w.calls, KA).length === 1 && w.timers.length === 1);
  w.timers[0].f();
  yes('F4 then every pole of its own gate opens for everybody, and no pole of the other gate',
    CLAW_POLES_A.every(p => anims(w.calls, p).join() === 'open') && CLAW_POLES_B.every(p => anims(w.calls, p).length === 0));
  yes('F5 the claw is kept, and the open gate is saved on the keyhole',
    w.packs[A].length === 1 && saved['claw' + KA] === true && saved['claw' + KB] === undefined);
  w.P.pressed(B, KA);
  yes('F6 after that the keyhole moves nothing and says the way stands open',
    anims(w.calls, KA).length === 1 && w.timers.length === 1 && w.said.some(({ id, line }) => id === B && /stands open/.test(line)));
  const restart = box(true, undefined, saved);
  yes('F7 after a restart the opened gate is put back open, and only that one',
    CLAW_POLES_A.every(p => anims(restart.calls, p).join() === 'open') && CLAW_POLES_B.every(p => anims(restart.calls, p).length === 0));
  const far = box(false);
  far.packs[A] = [{ baseId: claw, count: 1 }];
  yes('F8 out of reach nothing happens', far.P.pressed(A, KB) === true && anims(far.calls, KB).length === 0 && far.timers.length === 0);
  const plainLink = records[0xe6d27].fields.pop();
  const broken = box();
  broken.packs[A] = [{ baseId: claw, count: 1 }];
  let threw = false;
  try { broken.P.pressed(A, KB); } catch (e) { threw = /links on to nothing/.test(String(e)); }
  yes('F9 a linker that no longer links on opens nothing and says why', threw && anims(broken.calls, KB).length === 0 &&
    broken.timers.length === 0 && CLAW_POLES_B.every(p => anims(broken.calls, p).length === 0));
  records[0xe6d27].fields.push(plainLink);
}

// ===================================================================== P
// Folgunthur's pillar room past the entrance (#8594), as Skyrim.esm has it
// (read on One on 11 Dec 2026). The keyholes ad647, ad650 and ad653 share
// the claw keyhole base abaa5 (set up in F). ad647 links to the portcullis
// ad648, ad653 to the pillar control ad654, ad650 to the secret door ad649.
// Both portcullises are NorPortcullis (3e726 stands in), authored open;
// the four pillars stand at their solve state. The secret door's
// NorPortcullisSCRIPT is on its base, as in the game.
{
  const claw = 0xab7bb, G1 = 0xad648, G2 = 0xad64e, DOOR = 0xad649, CTRL = 0xad654;
  const K1 = 0xad647, K2 = 0xad650, K3 = 0xad653, C1 = 0x85643, C2 = 0x85644, BAR = 0x85646;
  const PILLARS = [[0xad641, 1], [0xad642, 2], [0xad643, 2], [0xad644, 3]];
  for (const [k, to] of [[K1, G1], [K2, DOOR], [K3, CTRL]]) {
    ref(k, 0xabaa5, { vmad: vmad([{ name: 'defaultBlockFollowerActivation', props: [] }]) });
    records[k].fields.push(field('XLKR', u32(0x5d5e7).concat(u32(to))));
  }
  for (const [gate, chain] of [[G1, C1], [G2, C2]]) {
    ref(gate, 0x3e726, { vmad: vmad([{ name: 'default2StateActivator', props: [['isOpen', 5, true]] }]) });
    records[gate].fields.push(field('XAPR', u32(chain).concat(u32(0))));
    ref(chain, 0x98665);
  }
  ref(DOOR, 0xad6fe, { vmad: vmad([{ name: 'defaultOnActivateDisableLinkedRef', props: [] }]), link: 0x109dbc });
  base(0xad6fe, 'ACTI', [{ name: 'NorPortcullisSCRIPT', props: [] }]);
  records[DOOR].fields.push(field('XAPR', u32(BAR).concat(u32(0))));
  ref(BAR, 0x21513);
  ref(CTRL, 0x79986, { vmad: vmad([{ name: 'BFBPuzzle01Control', props: [['pillarCount', 3, 4], ['refActOnSuccess01', 1, G2],
    ['refActOnFailure01', 1, 0xad724], ['puzzleDoorActivator', 1, G2]] }]) });
  for (const [pillar, at] of PILLARS) {
    ref(pillar, 0xad6fd, { vmad: vmad([{ name: 'BFBPuzzle01Pillar', props: [['initialState', 3, at], ['solveState', 3, at]] }]), link: CTRL });
  }
  base(0xad6fd, 'ACTI', [{ name: 'dunHalldirPuzzlePillar', props: [] }]);
  const saved = {};
  const w = box(true, undefined, saved);
  yes('P1 at load both portcullises the game places open stand open for everybody',
    anims(w.calls, G1).join() === 'opened' && anims(w.calls, G2).join() === 'opened' && anims(w.calls, DOOR).length === 0);
  w.packs[A] = [{ baseId: claw, count: 1 }];
  yes('P2 the keyhole before a portcullis, and the pillar keyhole, say the way stands open and shut nothing',
    w.P.pressed(A, K1) && w.P.pressed(A, K3) && w.timers.length === 0 && anims(w.calls, K1).length === 0 &&
    anims(w.calls, G1).join() === 'opened' && anims(w.calls, G2).join() === 'opened' &&
    w.said.filter(({ line }) => /stands open/.test(line)).length === 2);
  w.P.pressed(B, C1);
  yes('P3 a chain is pulled for everybody, and its portcullis stays open',
    anims(w.calls, C1).join() === 'Pull' && anims(w.calls, G1).join() === 'opened');
  w.packs[B] = [];
  w.P.pressed(B, K2);
  yes('P4 the secret door\'s keyhole asks for the claw', anims(w.calls, DOOR).length === 0 &&
    w.said.some(({ id, line }) => id === B && /takes the Ivory Dragon Claw/.test(line)));
  w.P.pressed(A, K2);
  yes('P5 with the claw it turns, and three seconds later the secret door opens for everybody',
    anims(w.calls, K2).join() === 'Trigger01' && w.timers.length === 1 && w.timers[0].ms === 3000 &&
    (w.timers[0].f(), anims(w.calls, DOOR).join() === 'open') && saved['claw' + K2] === true);
  w.P.pressed(A, BAR);
  yes('P6 then its pull bar moves and the door stays as it is', anims(w.calls, BAR).join() === 'Pull' && anims(w.calls, DOOR).join() === 'open');
  const restart = box(true, undefined, saved);
  yes('P7 after a restart the secret door is open again', anims(restart.calls, DOOR).join() === 'open');
  const fresh = {};
  const byBar = box(true, undefined, fresh);
  byBar.P.pressed(A, BAR);
  yes('P8 the pull bar alone opens the secret door, and that is saved too',
    anims(byBar.calls, DOOR).join() === 'open' && fresh['claw' + K2] === true);
  records[0xad643].fields[1] = field('VMAD', vmad([{ name: 'BFBPuzzle01Pillar', props: [['initialState', 3, 1], ['solveState', 3, 2]] }]));
  const wrong = box(true, undefined, {});
  yes('P9 with a pillar placed wrong the pillar keyhole stands nothing and says why',
    anims(wrong.calls, G2).length === 0 && anims(wrong.calls, G1).join() === 'opened' &&
    wrong.logs.some(l => /not a solved puzzle/.test(l)));
  records[0xad643].fields[1] = field('VMAD', vmad([{ name: 'BFBPuzzle01Pillar', props: [['initialState', 3, 2], ['solveState', 3, 2]] }]));
}

// ===================================================================== R
// The rotating doors beside Folgunthur's shaft (#8594), as Skyrim.esm has
// them (read on One on 11 Dec 2026): the controller 85da1 is a TrapLinker
// with dunFolgunthurRotatingDoorPuzzle, whose two levers are its activate
// parents. Door01 85d9d and Door02 85d9e are both NorRotatingDoor (85da2
// stands in for that base here); the collision marker e6ceb starts off.
{
  const CTRL = 0x85da1, L1 = 0x85da0, L2 = 0x85d9f, D1 = 0x85d9d, D2 = 0x85d9e;
  base(0x85da2, 'ACTI');
  ref(D1, 0x85da2); ref(D2, 0x85da2);
  ref(CTRL, 0x79986, { vmad: vmad([{ name: 'dunFolgunthurRotatingDoorPuzzle', props: [
    ['Lever01', 1, L1], ['Lever02', 1, L2], ['Door02', 1, D2], ['Door01', 1, D1], ['InvisibleCollision', 1, 0xe6ceb]] }]) });
  records[CTRL].fields.push(field('XAPR', u32(L1).concat(u32(0))), field('XAPR', u32(L2).concat(u32(0))));
  const saved = {};
  const w = box(true, undefined, saved);
  yes('R1 at load Door01 stands open and Door02 shut, as the script\'s OnInit has them',
    anims(w.calls, D1).join() === 'SnapOpen' && anims(w.calls, D2).join() === 'SnapClosed');
  yes('R2 a rotating door lever is the server\'s press', w.P.pressed(A, L2) === true);
  yes('R3 a pull turns both doors the other way and moves both levers, for everybody',
    anims(w.calls, D1).join() === 'SnapOpen,RotateClosed' && anims(w.calls, D2).join() === 'SnapClosed,RotateOpen' &&
    anims(w.calls, L1).join() === 'FullPush' &&
    w.calls.some(c => c.fn === 'PlayAnimationAndWait' && c.self === '85d9f:Skyrim.esm' && c.args.join() === 'FullPush,FullPushedUp'));
  yes('R4 the way the doors stand is saved on the controller', saved['turn' + CTRL] === true);
  w.P.pressed(B, L1);
  yes('R5 the other lever turns them back',
    anims(w.calls, D1).join() === 'SnapOpen,RotateClosed,RotateOpen' && anims(w.calls, D2).join() === 'SnapClosed,RotateOpen,RotateClosed' &&
    anims(w.calls, L1).join() === 'FullPush,FullPull' && saved['turn' + CTRL] === false);
  w.P.pressed(A, L2);
  const restart = box(true, undefined, saved, {});
  yes('R6 after a restart the doors stand the way they were left',
    anims(restart.calls, D1).join() === 'SnapClosed' && anims(restart.calls, D2).join() === 'SnapOpen');
  const far = box(false, undefined, {});
  yes('R7 out of reach the doors do not move', far.P.pressed(A, L1) === true &&
    anims(far.calls, D1).join() === 'SnapOpen' && anims(far.calls, D2).join() === 'SnapClosed');
  const parent = records[CTRL].fields.pop();
  const broken = box(true, undefined, {});
  yes('R8 a controller that no longer names both levers stands nothing and says why',
    anims(broken.calls, D1).length === 0 && broken.logs.some(l => /rotating doors do not match/.test(l)));
  records[CTRL].fields.push(parent);
}

// ===================================================================== B
{
  const SA = read('game/gamemode/scripted-activators.ts');
  const on = SA.indexOf('mp.onActivate = guard(');
  const hall = SA.indexOf('chargen.activateHallDoor', on);
  const ask = SA.indexOf('puzzles.pressed(casterRefrId, refrId)', on);
  const desk = SA.indexOf('collegeDesk.deskActivated', on);
  yes('B: onActivate asks the puzzles block after the character hall door, before the rest of the chain', on > 0 && hall > on && ask > hall && desk > ask);
  const after = SA.slice(ask, ask + 400);
  yes('B: a piece\'s press ends there, refused to the engine', /if \(piece\) return false;/.test(after));
  const pub = SA.indexOf('(function publishServerBases()');
  yes('B: the puzzle bases are published with the rest the server answers for',
    pub > 0 && SA.indexOf('add(PUZZLE_BASES[pb])', pub) > pub && SA.indexOf('const PUZZLE_BASES', 0) < pub);
  const order = JSON.parse(read('game/gamemode/order.json')).parts;
  yes('B: the block loads after the scripted activators block', order.indexOf('dungeon-puzzles.ts') > order.indexOf('scripted-activators.ts'));
}

// ===================================================================== C
{
  const SA = read('game/gamemode/scripted-activators.ts');
  const list = new Function(slice(SA, 'const PUZZLE_BASES = [', '];') + '\nreturn PUZZLE_BASES;')();
  // Every base a ring, a pillar or a keyhole stood on, read over the five
  // masters on 7 Dec 2026 (issues/8106.md in Ops).
  const MEASURED = ['4e2b2', '4dac6', '4dac7', '4dac8', '4dac9', '4daca', '4dacb', '4dacc', '8cdcc', '95576',
    '4e2ae', '4e2b0', '4e2b1', '50553', '50554', '50555', '5b35b', '5b35c', '5b35d', '66b21', '66b22', '66b23',
    '7122f', '71231', '71233', '977e6', 'aa8ce', 'f13ae', 'f13ac'].map(x => x + ':Skyrim.esm').concat(['38d44:Dragonborn.esm']);
  yes('C: every measured base is on the list', MEASURED.every(d => list.includes(d)));
  yes('C: and nothing else', list.length === MEASURED.length && new Set(list).size === list.length);
  yes('C: no pull chain, pull bar or lever base, which stand on chains that are no puzzle\'s',
    !list.includes('98665:Skyrim.esm') && !list.includes('98668:Skyrim.esm') && !list.includes('21513:Skyrim.esm'));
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
