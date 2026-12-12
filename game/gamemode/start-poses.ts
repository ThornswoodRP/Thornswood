// ==== thornswood start poses ====
/*
  GATES SKYRIM PLACES OPEN STAND OPEN (#8778).

  Skyrim stands every gate, pole and bridge that runs default2StateActivator
  in its start pose from that script's OnLoad: "close", or its startOpenAnim
  ("opened" for a gate) when the placement sets isOpen. The client blocks
  Papyrus events (blockPapyrusEvents), and the server runs no world scripts,
  so that never happened. A gate Skyrim places open therefore stood in its
  model's own pose, which is shut: 70 gates and poles in Skyrim.esm, among
  them Saarthal's, Mzinchaleft's and Japhet's Folly's, measured on One on
  11 Dec 2026.

  The server now plays that start pose for everybody, the first time anybody
  comes near the gate. Once a second it looks at the placed things near each
  player (getNeighborsByPosition), each thing once: a thing whose
  default2StateActivator (its base's properties, then its own) has isOpen
  plays its startOpenAnim. A thing the server made is not looked at. Every
  copy of a room is covered the same way, as its placements carry the same
  script data.

  WHAT IS LEFT ALONE.
  - Bridges. Their start animation raises them (startRaised), and raised is
    shut. A bridge stands lowered, walkable, until the server runs the
    lever that lowers it; the Daynas bridge in Folgunthur is run that way
    (#8746).
  - Anything a puzzle of the server's has already put in a pose
    (globalThis.__thornswoodPosed, kept by the dungeon puzzles block). Its
    puzzle knows better: Harmugstahl's last gate, which Skyrim places open
    and shuts when you walk in, stands shut until its puzzle is solved.

  Nothing is saved. A gate that stands open from its start pose was never
  moved; a puzzle that moves one keeps its own state.
*/
(function () {
  'use strict';
  var g = globalThis;

  function plog() {
    console.log('[thornswood start poses] ' + Array.prototype.slice.call(arguments).join(' '));
  }
  function hex(id) { return (Number(id) >>> 0).toString(16); }

  var EVERY_MS = 1000;
  var run = g.__thornswoodStartPoses || { seen: {}, stood: 0 };
  g.__thornswoodStartPoses = run;
  var posed = g.__thornswoodPosed || {};
  g.__thornswoodPosed = posed;

  function scriptsOf(R, res) {
    var vm = res ? R.fieldsOf(res, 'VMAD') : [];
    return vm.length ? R.readVmad(res, vm[0]) : {};
  }

  // The animation that stands this placement as Skyrim places it, or ''.
  function startPose(id) {
    var R = g.__thornswoodPuzzles && g.__thornswoodPuzzles.records;
    if (!R) { return ''; }
    var res = R.lookup(id);
    if (!res || String(res.record.type) !== 'REFR') { return ''; }
    var names = R.fieldsOf(res, 'NAME');
    var base = names.length && names[0].length >= 4 ? R.globalOf(res, R.u32(names[0], 0)) : 0;
    var onBase = base ? scriptsOf(R, R.lookup(base)).default2stateactivator : null;
    var own = scriptsOf(R, res).default2stateactivator;
    if (!onBase && !own) { return ''; }
    var props = Object.assign({}, onBase || {}, own || {});
    if (props.isopen !== true) { return ''; }
    var animation = String(props.startopenanim || 'opened');
    if (/raise/i.test(animation)) { return ''; }
    return animation;
  }

  function look(id) {
    if (run.seen[id]) { return; }
    run.seen[id] = true;
    if (posed[id]) { return; }
    var animation = '';
    try { animation = startPose(id); } catch (e) { plog('could not read', hex(id) + ':', e); return; }
    if (!animation) { return; }
    mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimation',
      { type: 'form', desc: mp.getDescFromId(id) }, [animation]);
    posed[id] = true;
    run.stood++;
    plog('stood', hex(id), animation);
  }

  function tick() {
    if (!(g.__thornswoodPuzzles && g.__thornswoodPuzzles.records)) { return; }
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      var cell, pos;
      try { cell = mp.get(online[i], 'worldOrCellDesc'); pos = mp.get(online[i], 'pos'); } catch (e) { continue; }
      if (!cell || !pos) { continue; }
      var near = mp.getNeighborsByPosition(cell, pos) || [];
      for (var j = 0; j < near.length; j++) {
        var id = Number(near[j]) >>> 0;
        if (id && id < 0xff000000) { look(id); }
      }
    }
  }

  if (g.__thornswoodStartPoseTimer) { clearInterval(g.__thornswoodStartPoseTimer); }
  g.__thornswoodStartPoseTimer = setInterval(function () {
    try { tick(); } catch (e) { plog('tick failed:', e); }
  }, EVERY_MS);
  run.tick = tick;
  run.startPose = startPose;
  plog('ready');
})();
// ==== end thornswood start poses ====
