// ==== thornswood pressure plates ====
/*
  A PRESSURE PLATE THAT HOLDS A GATE OPEN (#8589).

  In Serpent's Bluff Redoubt the way on is a small portcullis (d2815) behind
  the altar, and the round plate on the altar (26460) holds it open. The
  plate's game script, dunSerpentsBluffPressurePlate, counts what stands in
  the plate's trigger (GetTriggerObjectCount) and checks once a second: with
  anything on the plate it plays "Down" on the plate and activates the
  portcullis, whose NorPortcullisSCRIPT plays "open"; with the plate clear
  again it plays "Up" and the portcullis plays "close". The portcullis is
  the plate's activate child (its XAPR).

  This server runs no game scripts (docs/systems/quests.md), and it has no
  trigger volume to read: the trigger is collision inside the plate's model.
  So on 9 December nothing could open the gate, and the testers went on only
  with staff movement.

  The server counts what stands on the plate itself, the same way, once a
  second, and plays the same four animations for everybody (PlayAnimation on
  the server, which every client with the room loaded plays, and which a
  client that loads the room later plays on arrival as the thing's last
  animation). What stands on it:
    - an actor (a player, an NPC or a body) whose feet are within
      ACTOR_REACH of the plate's centre across and up to ABOVE above it;
    - a thing a player dropped (a form the server made, 0xff000000 and up)
      within ITEM_REACH across and up to ABOVE above it.
  Measured on the model on 11 Dec 2026 (List-ModelNodes.py,
  Traps\PressurePlateMetal\TrapPressurePlateMetal01.nif): the moving plate's
  bound has a radius of 24 and the frame's 32.9, and this one is placed at
  scale 0.75, so 18 and 24.7. ITEM_REACH is the frame, and ACTOR_REACH adds
  an actor's own half width (20) to it. The server places a dropped thing at
  the feet of the one who dropped it, not where the game's physics later
  rolls it, so a thing dropped by somebody standing on the plate holds it.

  WHICH PLATES. Read off the records, not assumed: a plate is run when its
  own script is dunSerpentsBluffPressurePlate, its portcullis property is the
  gate, the gate's only activate parent is the plate, and the gate's base
  runs NorPortcullisSCRIPT. Anything else is left alone and the log says why.
  The wall button in the same room is its own activate parent of another
  gate, and the three trap plates in the corridor are trap plates; neither
  is touched here.

  WHAT IS KEPT. Nothing: the gate follows the plate. After a restart the gate
  stands shut, as the Creation Kit set it, until something stands on the
  plate again.
*/
(function () {
  'use strict';
  var g = globalThis;

  function plog() {
    console.log('[thornswood plates] ' + Array.prototype.slice.call(arguments).join(' '));
  }
  function hex(id) { return (Number(id) >>> 0).toString(16); }

  var EVERY_MS = 1000;
  var ITEM_REACH = 25;
  var ACTOR_REACH = 45;
  var BELOW = 10;
  var ABOVE = 60;
  // A gate takes about a second to move; it is not asked again before then.
  var SETTLE_MS = 1500;

  var PLATES = [{ plate: '26460:Skyrim.esm', gate: 'd2815:Skyrim.esm' }];

  var run = g.__thornswoodPlates || { plates: {} };
  g.__thornswoodPlates = run;

  function play(refrId, animation) {
    mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimation',
      { type: 'form', desc: mp.getDescFromId(refrId) }, [animation]);
  }

  // The plate and its gate as the records have them, or why not.
  function resolve(spec) {
    var R = g.__thornswoodPuzzles && g.__thornswoodPuzzles.records;
    if (!R) { return { why: 'the puzzle block has not loaded its record readers' }; }
    var plate = mp.getIdFromDesc(spec.plate) >>> 0;
    var gate = mp.getIdFromDesc(spec.gate) >>> 0;
    var plateRes = R.lookup(plate), gateRes = R.lookup(gate);
    if (!plateRes || !gateRes) { return { why: 'no record for the plate or the gate' }; }
    var vm = R.fieldsOf(plateRes, 'VMAD');
    var scripts = vm.length ? R.readVmad(plateRes, vm[0]) : {};
    var own = scripts.dunserpentsbluffpressureplate;
    if (!own) { return { why: 'the plate does not run dunSerpentsBluffPressurePlate' }; }
    if ((Number(own.portcullis) >>> 0) !== gate) { return { why: 'the plate names portcullis ' + hex(own.portcullis) }; }
    var parents = R.fieldsOf(gateRes, 'XAPR');
    var parentIds = [];
    parents.forEach(function (data) {
      for (var p = 0; p + 4 <= data.length; p += 8) { parentIds.push(R.globalOf(gateRes, R.u32(data, p))); }
    });
    if (parentIds.length !== 1 || parentIds[0] !== plate) { return { why: 'the gate\'s activate parents are ' + parentIds.map(hex).join(' ') }; }
    var names = R.fieldsOf(gateRes, 'NAME');
    var base = names.length && names[0].length >= 4 ? R.globalOf(gateRes, R.u32(names[0], 0)) : 0;
    var baseRes = base && R.lookup(base);
    var bvm = baseRes ? R.fieldsOf(baseRes, 'VMAD') : [];
    var baseScripts = bvm.length ? R.readVmad(baseRes, bvm[0]) : {};
    if (!baseScripts.norportcullisscript) { return { why: 'the gate\'s base ' + hex(base) + ' does not run NorPortcullisSCRIPT' }; }
    return { plate: plate, gate: gate };
  }

  function stateOf(spec) {
    var s = run.plates[spec.plate];
    if (!s) {
      s = run.plates[spec.plate] = { open: false, movedAt: 0 };
      var r;
      try { r = resolve(spec); } catch (e) { r = { why: String(e) }; }
      s.plate = r.plate || 0; s.gate = r.gate || 0;
      if (r.why) { plog('not running plate', spec.plate + ':', r.why); }
      else { plog('running plate', hex(s.plate), 'for gate', hex(s.gate)); }
    }
    return s;
  }

  // Somebody is in the plate's room, so it is worth counting.
  function someoneIn(cellDesc) {
    var online = [];
    try { online = mp.get(0, 'onlinePlayers') || []; } catch (e) { online = []; }
    for (var i = 0; i < online.length; i++) {
      try { if (mp.get(online[i], 'worldOrCellDesc') === cellDesc) { return true; } } catch (e) { /* gone */ }
    }
    return false;
  }

  // How many things stand on the plate, as its trigger would count them.
  function onPlate(s, cellDesc, at) {
    var near = mp.getNeighborsByPosition(cellDesc, at) || [];
    var count = 0;
    for (var i = 0; i < near.length; i++) {
      var id = Number(near[i]) >>> 0;
      if (id === s.plate || id === s.gate) { continue; }
      var actor = false, made = id >= 0xff000000;
      try { actor = mp.get(id, 'type') === 'MpActor'; } catch (e) { continue; }
      if (!actor && !made) { continue; }
      try { if (mp.get(id, 'isDisabled')) { continue; } } catch (e) { /* not a reference */ }
      var p;
      try { p = mp.get(id, 'pos'); } catch (e) { continue; }
      if (!p || mp.get(id, 'worldOrCellDesc') !== cellDesc) { continue; }
      var dz = p[2] - at[2];
      if (dz < -BELOW || dz > ABOVE) { continue; }
      var across = Math.sqrt((p[0] - at[0]) * (p[0] - at[0]) + (p[1] - at[1]) * (p[1] - at[1]));
      if (across <= (actor ? ACTOR_REACH : ITEM_REACH)) { count++; }
    }
    return count;
  }

  function check(spec, now) {
    var s = stateOf(spec);
    if (!s.plate) { return; }
    if (now - s.movedAt < SETTLE_MS) { return; }
    var cellDesc = mp.get(s.plate, 'worldOrCellDesc');
    if (!someoneIn(cellDesc)) { return; }
    var count = onPlate(s, cellDesc, mp.get(s.plate, 'pos'));
    if (count > 0 && !s.open) {
      s.open = true; s.movedAt = now;
      play(s.plate, 'Down');
      play(s.gate, 'open');
      plog('plate', hex(s.plate), 'pressed by', count, '- gate', hex(s.gate), 'opens');
    } else if (count === 0 && s.open) {
      s.open = false; s.movedAt = now;
      play(s.plate, 'Up');
      play(s.gate, 'close');
      plog('plate', hex(s.plate), 'clear - gate', hex(s.gate), 'closes');
    }
  }

  function tick() {
    var now = Date.now();
    for (var i = 0; i < PLATES.length; i++) {
      try { check(PLATES[i], now); } catch (e) { plog('plate', PLATES[i].plate, 'check failed:', e); }
    }
  }

  if (g.__thornswoodPlateTimer) { clearInterval(g.__thornswoodPlateTimer); }
  g.__thornswoodPlateTimer = setInterval(tick, EVERY_MS);
  run.tick = tick;
  plog('ready');
})();
// ==== end thornswood pressure plates ====
