// ==== thornswood dungeon puzzles ====
/*
  THE PUZZLES THE SERVER RUNS (#8106).

  Skyrim's claw doors and pillar puzzles are game scripts on placed things,
  and this server runs no game scripts (docs/systems/quests.md). What a press
  on one did before this block, measured on the records and the client on
  7 Dec 2026: a ring of a claw door or a puzzle pillar is an activator, so
  the client's own front plugin pressed it again on that one machine, the
  game's script there turned it for the presser alone, and nobody else saw it
  move; the pillar puzzle's lever in Bleak Falls Barrow is furniture, which
  the front plugin never presses again, so pulling it did nothing at all; and
  nothing anywhere opened the gate or the claw door for everybody. So every
  puzzle was a private one, and the door it guarded stayed shut.

  The server holds each puzzle now, and shows it to everybody.

  WHICH THINGS ARE PIECES. Read off the records, not out of a list: a placed
  thing is a piece when the scripts the game would have run on it (its own and
  its base's, the placed thing's values over the base's, as the game reads
  them) include one of the puzzle scripts below. Their Creation Kit values
  (where each ring and pillar starts and where it is right,
  which rings a keyhole asks, which claw it wants, what a lever opens) are
  read from the same records. So a tier copy of a room (#8100), whose placed
  things carry their scripts with every form id moved to the copy's own, is
  run by the same code as the room Skyrim made, and so is every other claw
  door and pillar puzzle in the five masters: 17 claw doors and 4 pillar
  puzzles, measured over the masters on 7 Dec 2026 (issues/8106.md in Ops).

    defaultPuzzlePillarScript   a pillar: positions 1, 2 and 3 (eagle, snake,
                                whale), initialState and solveState; it
                                names its lever by its linked reference.
    defaultPillarPuzzleLever    the lever: pillarCount, refActOnSuccess01
                                (the gate it opens).
    defaultPuzzlePillarNoFurn and defaultPillarPuzzleLeverNoFurn
                                Geirmund's Hall's activator variants. The
                                lever also moves between pull and push poses.
    HallofStoriesDiskScript     a ring of a claw door: positions 1, 2 and 3
                                counted from the top the other way from a
                                clock, initialState and solveState.
    HallofStoriesKeyholeScript  the keyhole: largeRing, mediumRing and
                                smallRing, doorBase (the door), doorFX (the
                                dust as it opens), myMiscObject (the claw),
                                activationAlwaysSucceeds.

  A press does what the game's script did, by the same rules:
    - a pillar or a ring turns one place on, 3 back round to 1. The game
      plays "Trigger0" + the position it leaves, which ends in the next one
      (RotatePillarToState and RotateRingToState take the new position and
      that number apart);
    - the lever opens its gate when every pillar linked to it stands right,
      and otherwise opens nothing and sets off what the record names to set
      off at a wrong pull, the room's dart traps (#8493, below);
    - the keyhole needs the claw it names in the presser's pack (the game's
      GetItemCount), and opens its door when every ring stands right; with the
      claw and the rings wrong it sets off the same way. A
      keyhole with activationAlwaysSucceeds needs neither.
  An opened gate or door stays open and its pieces stop turning, as the
  game's scripts go to their done state.

  HOW EVERYBODY SEES IT. Each move is ObjectReference.PlayAnimation called on
  the server (the fork's PapyrusObjectReference): it plays the animation on
  every client that has the thing loaded, and keeps it as the thing's last
  animation, which a client that loads the room later plays on it when it
  arrives (remoteServer.ts, lastAnimation). The last turn of a piece always
  ends in the position the server holds, and "open" and "Open" end open. The
  names are the game's own, read out of the scripts: "Trigger01" to
  "Trigger03" for a turn, "open" for a gate (default2StateActivator),
  "Open" for a claw door, "FXDoorOpen" for its dust.

  NO PRESS IS ANSWERED TWICE. The front plugin presses an activator again so
  its own script runs, unless the server answers for its base
  (server-bases.json, published by the scripted activators block). PUZZLE_BASES
  (kept in that block, which publishes them before this one loads) are every
  base a ring, a pillar or a keyhole stands on in the masters, so the game's own script no longer turns a
  ring on one machine as well. A lever is not on it: the Bleak Falls and Yngol
  levers are furniture, which the front plugin never presses again, and the
  pull chain and pull bar two other puzzles use stand all over Skyrim on
  chains that are no puzzle's. Those two (Kolbjorn Barrow's first puzzle and
  one out on the tundra) wait for the server by their placed references
  instead (PILLAR_PUZZLE_PULLS, #8491): until then the game's own script ran
  on the presser's machine as well as here, and fired the room's traps on
  that one screen whenever its own copy of the pillars was wrong. The server
  plays the pull itself, so everybody sees the chain or the bar move.

  WHAT IS KEPT. The positions and what is open are held here, for the life of
  the server, the way the engine keeps a last animation (MpObjectReference
  SetLastAnimation, never saved). After a restart every puzzle stands as the
  Creation Kit set it, shut, on the server and in every game that loads it.
*/
(function () {
  'use strict';
  var g = globalThis;

  function plog() {
    console.log('[thornswood puzzles] ' + Array.prototype.slice.call(arguments).join(' '));
  }
  function hex(id) { return (Number(id) >>> 0).toString(16); }

  var KINDS = {
    defaultpuzzlepillarscript: 'pillar',
    defaultpuzzlepillarnofurn: 'pillar',
    defaultpillarpuzzlelever: 'lever',
    defaultpillarpuzzlelevernofurn: 'lever',
    hallofstoriesdiskscript: 'ring',
    hallofstorieskeyholescript: 'keyhole'
  };
  // Scripts that may stand beside a piece's own and change nothing it does:
  // the lever's trap trigger, and the game's no-favour flag.
  var BESIDE = { traplever: true, defaultnofavoronload: true, defaultblockfolloweractivation: true,
                 norpullbar01script: true, norlever01script: true };


  // ---------------------------------------------------------------- records
  function u16(b, p) { return b[p] | (b[p + 1] << 8); }
  function u32(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16)) + b[p + 3] * 0x1000000; }
  function i32(b, p) { return b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24); }
  function f32(b, p) { return new DataView(b.buffer, b.byteOffset + p, 4).getFloat32(0, true); }

  function lookup(id) {
    var res = mp.lookupEspmRecordById(Number(id) >>> 0);
    return (res && res.record) ? res : null;
  }
  function globalOf(res, local) {
    if (!local) { return 0; }
    return Number(res.toGlobalRecordId(local)) >>> 0;
  }

  /*
    VMAD, as the game writes it on a placed thing or a base (version 5, object
    format 2; neither carries fragments). The scripts by lower-case name,
    each property by lower-case name; an object is its runtime form id, 0 for
    none. A property type this does not know stops the read with a throw,
    because a guess at its length would misread every value after it.
  */
  function readVmad(res, b) {
    var p = 0;
    var version = u16(b, p); p += 2;
    var format = u16(b, p); p += 2;
    var count = u16(b, p); p += 2;
    function str() { var n = u16(b, p); p += 2; var s = ''; for (var k = 0; k < n; k++) { s += String.fromCharCode(b[p + k]); } p += n; return s; }
    function one(type) {
      var v;
      if (type === 1) {
        if (format === 2) { p += 4; v = globalOf(res, u32(b, p)); p += 4; }
        else { v = globalOf(res, u32(b, p)); p += 8; }
        return v;
      }
      if (type === 2) { return str(); }
      if (type === 3) { v = i32(b, p); p += 4; return v; }
      if (type === 4) { v = f32(b, p); p += 4; return v; }
      if (type === 5) { v = b[p] !== 0; p += 1; return v; }
      throw new Error('a script property of type ' + type);
    }
    var out = {};
    for (var i = 0; i < count; i++) {
      var name = str().toLowerCase();
      if (version >= 4) { p += 1; }
      var props = {};
      var n = u16(b, p); p += 2;
      for (var j = 0; j < n; j++) {
        var pn = str().toLowerCase();
        var type = b[p]; p += 1;
        if (version >= 4) { p += 1; }
        if (type >= 11 && type <= 15) {
          var c = u32(b, p); p += 4;
          var arr = [];
          for (var k = 0; k < c; k++) { arr.push(one(type - 10)); }
          props[pn] = arr;
        } else {
          props[pn] = one(type);
        }
      }
      out[name] = props;
    }
    return out;
  }

  function fieldsOf(res, type) {
    var out = [];
    var fields = res.record.fields || [];
    for (var i = 0; i < fields.length; i++) {
      if (fields[i] && String(fields[i].type) === type) { out.push(fields[i].data); }
    }
    return out;
  }

  /*
    What a placed thing is, read once: null when it is no piece. A piece is
    { kind, props, link, base }, link being its linked reference with no
    keyword (the game's GetLinkedRef()), which is how a pillar names its
    lever and a ring its keyhole.
  */
  var pieces = {};
  function pieceOf(refrId) {
    refrId = Number(refrId) >>> 0;
    if (!refrId || refrId >= 0xff000000) { return null; }
    if (Object.prototype.hasOwnProperty.call(pieces, refrId)) { return pieces[refrId]; }
    var piece = null;
    try {
      piece = readPiece(refrId);
    } catch (e) {
      // A record this cannot read is no piece it can run: the press goes on
      // down the chain as it did before this block, and the log says why.
      plog('could not read', hex(refrId) + ':', e);
      piece = null;
    }
    pieces[refrId] = piece;
    return piece;
  }
  function readPiece(refrId) {
    var res = lookup(refrId);
    if (!res) { return null; }
    var type = String(res.record.type);
    if (type !== 'REFR') { return null; }
    var names = fieldsOf(res, 'NAME');
    var base = names.length && names[0].length >= 4 ? globalOf(res, u32(names[0], 0)) : 0;
    var own = {};
    var ownV = fieldsOf(res, 'VMAD');
    if (ownV.length) { own = readVmad(res, ownV[0]); }
    var onBase = {};
    var bres = base ? lookup(base) : null;
    if (bres) {
      var baseV = fieldsOf(bres, 'VMAD');
      if (baseV.length) { onBase = readVmad(bres, baseV[0]); }
    }
    var kind = '', script = '', stranger = '';
    var all = {};
    var k;
    for (k in onBase) { if (Object.prototype.hasOwnProperty.call(onBase, k)) { all[k] = true; } }
    for (k in own) { if (Object.prototype.hasOwnProperty.call(own, k)) { all[k] = true; } }
    for (k in all) {
      if (!Object.prototype.hasOwnProperty.call(all, k)) { continue; }
      if (Object.prototype.hasOwnProperty.call(KINDS, k)) { kind = KINDS[k]; script = k; }
      else if (!Object.prototype.hasOwnProperty.call(BESIDE, k)) { stranger = k; }
    }
    if (!kind) { return null; }
    if (stranger) {
      // Kolbjorn Barrow's second puzzle: a pillar or a lever that another
      // script of its own decides for (two right answers). It is not this
      // puzzle, so it is left as it was.
      plog(hex(refrId), 'is a', kind, 'that', stranger, 'also decides for, so the server leaves it');
      return null;
    }
    var props = {};
    var from = [onBase[script] || {}, own[script] || {}];
    for (var f = 0; f < from.length; f++) {
      for (k in from[f]) { if (Object.prototype.hasOwnProperty.call(from[f], k)) { props[k] = from[f][k]; } }
    }
    var link = 0;
    var links = fieldsOf(res, 'XLKR');
    for (var l = 0; l < links.length; l++) {
      if (links[l].length >= 8 && u32(links[l], 0) === 0) { link = globalOf(res, u32(links[l], 4)); }
    }
    // A pull chain or pull bar (NorPullBar01SCRIPT on it or its base) shows a
    // pull with its own "Pull", which the game's script would have played.
    var pullBar = Object.prototype.hasOwnProperty.call(all, 'norpullbar01script');
    return { kind: kind, script: script, props: props, link: link, base: base, pullBar: pullBar };
  }

  // ------------------------------------------------------------------ state
  var at = {};      // refrId -> the position the server holds
  var opened = {};  // lever or keyhole refrId -> true once its door is open
  var leverPulled = {}; // activator lever refrId -> true in its pulled pose

  function startOf(piece) {
    var n = Number(piece.props.initialstate);
    return (n >= 1 && n <= 3) ? n : 1;
  }
  function positionOf(refrId, piece) {
    return Object.prototype.hasOwnProperty.call(at, refrId) ? at[refrId] : startOf(piece);
  }
  function right(refrId, piece) {
    return positionOf(refrId, piece) === Number(piece.props.solvestate);
  }

  // What this block has put in a pose. The start poses block leaves those
  // alone: a puzzle knows better than the pose Skyrim places it in (#8778).
  var posed = g.__thornswoodPosed || {};
  g.__thornswoodPosed = posed;
  function play(refrId, animation) {
    mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimation',
      { type: 'form', desc: mp.getDescFromId(refrId) }, [animation]);
    posed[Number(refrId) >>> 0] = true;
  }

  function placementBase(ref) {
    var name = ref && fieldsOf(ref, 'NAME')[0];
    return name && name.length >= 4 ? globalOf(ref, u32(name, 0)) : 0;
  }

  // Either chain can operate the same portcullis in Ysgramor's Tomb.
  // The gate names both chains as activation parents in the placed record.
  var ysgramorExit = 0;
  var ysgramorExitOpen = false;
  var ysgramorExitMoving = false;

  function pullYsgramorExit(actorId, chainId) {
    if (ysgramorExitMoving || !withinResourceReach(actorId, chainId)) { return; }
    if (!ysgramorExit) {
      var gate = idOf('dbdbc:Skyrim.esm');
      var record = lookup(gate);
      var parents = record ? fieldsOf(record, 'XAPR')
        .filter(field => field.length >= 4).map(field => globalOf(record, u32(field, 0))) : [];
      if (parents.length !== 2 || !YSGRAMOR_EXIT_CHAINS.every(id => id > 0 && parents.includes(id))) {
        throw new Error('Ysgramor exit gate does not match its two activation parents');
      }
      ysgramorExit = gate;
    }
    var animation = ysgramorExitOpen ? 'close' : 'open';
    play(chainId, 'Pull');
    var completion = mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimationAndWait',
      { type: 'form', desc: mp.getDescFromId(ysgramorExit) },
      [animation, ysgramorExitOpen ? 'closed' : 'opened']);
    ysgramorExitOpen = !ysgramorExitOpen;
    if (completion && typeof completion.then === 'function') {
      ysgramorExitMoving = true;
      completion.then(() => { ysgramorExitMoving = false; }, error => {
        ysgramorExitMoving = false;
        plog('Ysgramor exit gate animation failed:', error);
      });
    }
  }

  /*
    THE WAY OUT OF GEIRMUND'S HALL (#8607). Past the boss, the way back to
    the entrance is a cave wall that is a secret door (CaveGSecretDoor01,
    a5ada), and the lever beside it (a5df2) is its activate parent. On a
    client the lever's own script runs, but a door waits for the server, so
    nothing ever told the server and the wall stayed shut: the December 9
    tester was sent back round the hall. The server answers the lever now,
    checks the door still names it as its one activate parent, and opens
    the door for everybody. It stays open, so nobody on the far side is
    shut in by a second pull.
  */
  var geirmundExitDoor = 0;
  var geirmundLeverDown = false;
  var geirmundLeverMoving = false;

  function pullGeirmundExit(actorId, leverId) {
    if (geirmundLeverMoving || !withinResourceReach(actorId, leverId)) { return; }
    if (!geirmundExitDoor) {
      var door = idOf('a5ada:Skyrim.esm');
      var record = lookup(door);
      var parents = record ? fieldsOf(record, 'XAPR')
        .filter(field => field.length >= 4).map(field => globalOf(record, u32(field, 0))) : [];
      var base = record ? lookup(placementBase(record)) : null;
      if (parents.length !== 1 || parents[0] !== leverId || !base || String(base.record.type) !== 'DOOR') {
        throw new Error('Geirmund\'s Hall way out does not match its lever');
      }
      geirmundExitDoor = door;
    }
    var wasOpen = false;
    try { wasOpen = mp.get(geirmundExitDoor, 'isOpen') === true; } catch (e) { wasOpen = false; }
    mp.set(geirmundExitDoor, 'isOpen', true);
    var down = geirmundLeverDown;
    geirmundLeverDown = !down;
    var completion = mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimationAndWait',
      { type: 'form', desc: mp.getDescFromId(leverId) },
      down ? ['FullPush', 'FullPushedUp'] : ['FullPull', 'FullPulledDown']);
    if (completion && typeof completion.then === 'function') {
      geirmundLeverMoving = true;
      completion.then(() => { geirmundLeverMoving = false; }, error => {
        geirmundLeverMoving = false;
        plog('Geirmund lever animation failed:', error);
      });
    }
    if (!wasOpen) { say(actorId, 'The lever drops, and the cave wall beside it grinds open on the way out.'); }
  }

  /*
    HARMUGSTAHL'S FOUR LEVERS (#8609). Past the first gate, four levers
    stand before four gate poles, with a gate of twelve poles behind them
    and an invisible collision box in front of that gate. In Skyrim the
    puzzle is a script on an XMarker (8c3f0) that the four levers are the
    activate parents of: each lever flips a set of the four poles, and when
    all four stand open the script lowers the last gate and disables the
    collision box. The server loads no statics, so it never loads that
    marker, never runs its script, and nothing ever took the box away: the
    December 9 tester needed staff movement to get past it.

    The server runs the puzzle now. Which lever and which pole is which is
    read from the marker's own script properties; the sets each lever flips
    are the script's code, written here. Solved, the server disables the
    last gate's activator (8c3f1). The Last plugin makes that activator the
    collision box's enable parent, so the box goes with it for everybody.
    That change is saved, so a solved gate stays open across restarts.
  */
  var HARMUGSTAHL_ROUTES = [[0, 1], [0, 1, 2], [1, 2, 3], [2, 3]];
  var harmugstahl = null;
  var harmugstahlOpen = [false, false, false, false];
  var harmugstahlLeverUp = new Set();
  var harmugstahlLeverMoving = false;

  function resolveHarmugstahl() {
    if (harmugstahl) { return harmugstahl; }
    var marker = lookup(idOf('8c3f0:Skyrim.esm'));
    if (!marker) { return null; }
    var vmad = fieldsOf(marker, 'VMAD')[0];
    var props = vmad && readVmad(marker, vmad).dunharmugstahlleverscript;
    var parents = fieldsOf(marker, 'XAPR').filter(field => field.length >= 4)
      .map(field => globalOf(marker, u32(field, 0)));
    if (!props || HARMUGSTAHL_LEVERS.length !== 4 ||
        !HARMUGSTAHL_LEVERS.every((id, i) => id > 0 && props['lever0' + (i + 1)] === id && parents.includes(id))) {
      throw new Error('The Harmugstahl lever puzzle does not match its four levers');
    }
    var poles = [props.door01, props.door02, props.door03, props.door04];
    if (new Set(poles).size !== 4 || !poles.every(id => id > 0 && lookup(id))) {
      throw new Error('The Harmugstahl lever puzzle does not name four known gate poles');
    }
    var gate = props.door05;
    var collision = idOf('d45e7:Skyrim.esm');
    if (!gate || !lookup(gate) || !collision || props.collision !== collision) {
      throw new Error('The Harmugstahl lever puzzle does not name its last gate and collision box');
    }
    // The last gate's poles: every placed thing near it that names it as its
    // activate parent.
    var near = mp.getNeighborsByPosition(mp.get(gate, 'worldOrCellDesc'), mp.get(gate, 'pos')) || [];
    var gatePoles = near.map(id => Number(id) >>> 0).filter(id => {
      if (!id || id >= 0xff000000 || id === gate) { return false; }
      var record = lookup(id);
      return !!record && fieldsOf(record, 'XAPR').some(field => field.length >= 4 && globalOf(record, u32(field, 0)) === gate);
    }).sort((a, b) => a - b);
    if (!gatePoles.length) { throw new Error('The last Harmugstahl gate has no poles'); }
    harmugstahl = { poles: poles, gate: gate, gatePoles: gatePoles };
    return harmugstahl;
  }

  function harmugstahlSolved(h) {
    return mp.get(h.gate, 'isDisabled') === true;
  }

  // Put the gates as the puzzle stands: SkyMP replays each reference's latest
  // animation to whoever streams it in later.
  function showHarmugstahl() {
    var h = resolveHarmugstahl();
    if (!h) { return; }
    var solved = harmugstahlSolved(h);
    if (solved) { harmugstahlOpen = [true, true, true, true]; }
    h.poles.forEach((id, i) => play(id, harmugstahlOpen[i] ? 'open' : 'close'));
    h.gatePoles.forEach(id => play(id, solved ? 'open' : 'close'));
  }

  function pullHarmugstahlLever(actorId, leverId, index) {
    if (harmugstahlLeverMoving || !withinResourceReach(actorId, leverId)) { return; }
    var h = resolveHarmugstahl();
    if (!h) { throw new Error('The Harmugstahl lever puzzle is not in the records'); }
    if (harmugstahlSolved(h)) {
      say(actorId, 'The gates stand open, and the lever no longer moves them.');
      return;
    }
    HARMUGSTAHL_ROUTES[index].forEach(i => {
      harmugstahlOpen[i] = !harmugstahlOpen[i];
      play(h.poles[i], harmugstahlOpen[i] ? 'open' : 'close');
    });
    var up = harmugstahlLeverUp.has(leverId);
    if (up) { harmugstahlLeverUp.delete(leverId); } else { harmugstahlLeverUp.add(leverId); }
    var completion = mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimationAndWait',
      { type: 'form', desc: mp.getDescFromId(leverId) },
      up ? ['FullPush', 'FullPushedUp'] : ['FullPull', 'FullPulledDown']);
    if (completion && typeof completion.then === 'function') {
      harmugstahlLeverMoving = true;
      completion.then(() => { harmugstahlLeverMoving = false; }, error => {
        harmugstahlLeverMoving = false;
        plog('Harmugstahl lever animation failed:', error);
      });
    }
    if (harmugstahlOpen.every(Boolean)) {
      mp.set(h.gate, 'isDisabled', true);
      h.gatePoles.forEach(id => play(id, 'open'));
      say(actorId, 'The four poles stand open, and the gate beyond them sinks into the floor.');
    }
  }

  try { showHarmugstahl(); }
  catch (error) { plog('Could not set the Harmugstahl gates:', error); }

  /*
    What a lever opens. A gate is an activator the game's default2StateActivator
    script opens with its "open" animation (Bleak Falls Barrow's portcullis,
    Yngol Barrow's, Kolbjorn Barrow's). One puzzle out on the tundra opens a
    trap door, which is a door, and a door the engine opens itself for
    everybody (isOpen).
  */
  function openGate(gate) {
    var res = lookup(gate);
    var names = res ? fieldsOf(res, 'NAME') : [];
    var base = names.length && names[0].length >= 4 ? globalOf(res, u32(names[0], 0)) : 0;
    var bres = base ? lookup(base) : null;
    if (bres && String(bres.record.type) === 'DOOR') {
      mp.set(gate, 'isOpen', true);
      return;
    }
    play(gate, 'open');
  }

  function hasItem(actorId, itemId) {
    var inv = mp.get(actorId, 'inventory');
    var entries = (inv && inv.entries) || [];
    for (var i = 0; i < entries.length; i++) {
      if ((Number(entries[i].baseId) >>> 0) === itemId && Number(entries[i].count) > 0) { return true; }
    }
    return false;
  }

  /*
    The pillars of a lever: every piece near it whose linked reference is
    the lever. The pillars of every puzzle in the masters stand within one
    grid square (4096 units) of their lever, and getNeighborsByPosition
    hands back the nine squares around it, reading them in from the records
    if nobody has been there yet. Read once per lever.
  */
  var pillarsOf = {};
  function pillars(leverId) {
    if (Object.prototype.hasOwnProperty.call(pillarsOf, leverId)) { return pillarsOf[leverId]; }
    var cell = mp.get(leverId, 'worldOrCellDesc');
    var pos = mp.get(leverId, 'pos');
    var near = mp.getNeighborsByPosition(cell, pos) || [];
    var out = [];
    for (var i = 0; i < near.length; i++) {
      var id = Number(near[i]) >>> 0;
      if (id === leverId) { continue; }
      var p = pieceOf(id);
      if (p && p.kind === 'pillar' && p.link === leverId) { out.push(id); }
    }
    out.sort(function (a, b) { return a - b; });
    pillarsOf[leverId] = out;
    plog('lever', hex(leverId), 'has', out.length, 'pillars:', out.map(hex).join(' '));
    return out;
  }

  /*
    A WRONG TRY SETS OFF THE ROOM'S TRAPS (#8493). The game's lever scripts
    (defaultPillarPuzzleLever and its NoFurn and PullBarNoFurn variants) and
    the claw door's HallofStoriesKeyholeScript carry refActOnFailure01 to
    refActOnFailure04: placed things the script activates, with itself as
    the activator, when it is pulled or tried and the puzzle does not stand
    right (doorOrDarts and checkSuccess). Bleak Falls Barrow's lever names
    four dart traps there (39fdd, 3720f, 2ad49, 2ad43; issues/8106.md in Ops).
    A keyhole gets that far only with its claw in the pack; without it the
    game shows its message and activates nothing.

    The server does the same: it activates each one the record names, as the
    game's script would. ObjectReference.Activate on the server activates the
    trap for everybody: its activate children, and the trap's own script once
    game scripts run on the server. One that the engine refuses is named in
    the log, and the rest are still set off.
  */
  var FAILURES = ['refactonfailure01', 'refactonfailure02', 'refactonfailure03', 'refactonfailure04'];
  function setOffFailures(sourceId, props) {
    var fired = [];
    for (var i = 0; i < FAILURES.length; i++) {
      var trap = Number(props && props[FAILURES[i]]) >>> 0;
      if (!trap) { continue; }
      try {
        mp.callPapyrusFunction('method', 'ObjectReference', 'Activate',
          { type: 'form', desc: mp.getDescFromId(trap) },
          [{ type: 'form', desc: mp.getDescFromId(sourceId) }, false]);
        fired.push(trap);
      } catch (e) {
        plog(hex(sourceId), 'could not set off', hex(trap) + ':', e);
      }
    }
    if (fired.length) { plog(hex(sourceId), 'set off', fired.map(hex).join(' ')); }
    return fired;
  }

  // ------------------------------------------------------------------ moves
  function turn(refrId, piece, owner) {
    if (owner && opened[owner]) {
      return piece.kind === 'ring' ? 'The door is open; the rings no longer turn.'
        : 'The gate is open; the pillar no longer turns.';
    }
    var from = positionOf(refrId, piece);
    at[refrId] = from === 3 ? 1 : from + 1;
    play(refrId, 'Trigger0' + from);
    return '';
  }

  function pull(leverId, piece) {
    if (piece.pullBar) { play(leverId, 'Pull'); }
    if (opened[leverId]) { return 'The gate is already open.'; }
    if (piece.script === 'defaultpillarpuzzlelevernofurn') {
      var wasPulled = !!leverPulled[leverId];
      play(leverId, wasPulled ? 'FullPush' : 'FullPull');
      leverPulled[leverId] = !wasPulled;
    }
    var list = pillars(leverId);
    var need = Number(piece.props.pillarcount) || list.length;
    var set = 0;
    for (var i = 0; i < list.length; i++) { if (right(list[i], pieceOf(list[i]))) { set++; } }
    if (list.length < need || set < need) {
      if (list.length < need) { plog('lever', hex(leverId), 'wants', need, 'pillars and has', list.length); }
      setOffFailures(leverId, piece.props);
      return 'The lever moves, but the pillars do not stand right, and the gate stays shut.';
    }
    var gate = Number(piece.props.refactonsuccess01) >>> 0;
    if (!gate) {
      plog('lever', hex(leverId), 'names no gate to open');
      return 'The lever moves, but nothing answers it.';
    }
    opened[leverId] = true;
    openGate(gate);
    plog('lever', hex(leverId), 'opened', hex(gate));
    return 'The pillars stand right. The gate grinds open.';
  }

  function unlock(actorId, keyholeId, piece) {
    if (opened[keyholeId]) { return 'The door is already open.'; }
    var always = piece.props.activationalwayssucceeds === true;
    var claw = Number(piece.props.mymiscobject) >>> 0;
    if (!always) {
      if (!claw) { return 'The keyhole takes a claw, and none is shaped for this one.'; }
      if (!hasItem(actorId, claw)) { return 'The keyhole is shaped for a dragon claw you do not carry.'; }
    }
    var rings = ['largering', 'mediumring', 'smallring'];
    if (!always) {
      for (var i = 0; i < rings.length; i++) {
        var ringId = Number(piece.props[rings[i]]) >>> 0;
        var ring = ringId ? pieceOf(ringId) : null;
        if (!ring || ring.kind !== 'ring') {
          plog('keyhole', hex(keyholeId), 'names', rings[i], hex(ringId), 'which is no ring');
          return 'The claw fits, but the door does not answer it.';
        }
        if (!right(ringId, ring)) {
          setOffFailures(keyholeId, piece.props);
          return 'The claw fits, but the rings do not show its carving, and the door stays shut.';
        }
      }
    }
    var door = (Number(piece.props.doorbase) >>> 0) || piece.link;
    if (!door) {
      plog('keyhole', hex(keyholeId), 'names no door to open');
      return 'The claw fits, but the door does not answer it.';
    }
    opened[keyholeId] = true;
    play(keyholeId, 'Trigger01');
    play(door, 'Open');
    var dust = Number(piece.props.doorfx) >>> 0;
    if (dust) { play(dust, 'FXDoorOpen'); }
    plog('keyhole', hex(keyholeId), 'opened', hex(door), 'for', hex(actorId));
    return 'The claw turns in the lock, and the door sinks into the floor.';
  }

  /*
    A press, from the scripted activators block's onActivate before anything
    else there. Answers whether this was a piece (the press is then the
    server's alone and the engine does nothing more with it) and says the
    line to the presser.
  */
  function pressed(actorId, refrId) {
    refrId = Number(refrId) >>> 0;
    if (refrId && YSGRAMOR_EXIT_CHAINS.includes(refrId)) {
      pullYsgramorExit(actorId, refrId);
      return true;
    }
    if (refrId && refrId === GEIRMUND_EXIT_LEVER) {
      pullGeirmundExit(actorId, refrId);
      return true;
    }
    var harmugstahlLever = refrId ? HARMUGSTAHL_LEVERS.indexOf(refrId) : -1;
    if (harmugstahlLever >= 0) {
      pullHarmugstahlLever(actorId, refrId, harmugstahlLever);
      return true;
    }
    var piece = pieceOf(refrId);
    if (!piece) { return false; }
    var line = '';
    if (piece.kind === 'pillar') { line = turn(refrId, piece, piece.link); }
    else if (piece.kind === 'ring') { line = turn(refrId, piece, piece.link); }
    else if (piece.kind === 'lever') { line = pull(refrId, piece); }
    else if (piece.kind === 'keyhole') { line = unlock(actorId, refrId, piece); }
    if (line) { say(actorId, line); }
    return true;
  }

  // Each pull chain and pull bar the server answers by its reference is a
  // puzzle lever this block runs (#8491). One that is not would wait for the
  // server and be answered by nothing, so the log names it.
  PILLAR_PUZZLE_PULLS.forEach(function (pullId) {
    var piece = pieceOf(pullId);
    if (!piece || piece.kind !== 'lever' || !piece.pullBar) {
      plog('pull', hex(pullId), 'waits for the server but is no puzzle pull chain or pull bar here');
    }
  });

  g.__thornswoodPuzzles = {
    pressed: pressed, pieceOf: pieceOf, pillars: pillars, positionOf: positionOf, at: at, opened: opened,
    // The record readers, for the pressure plate block below (#8589).
    records: { lookup: lookup, globalOf: globalOf, fieldsOf: fieldsOf, readVmad: readVmad, u32: u32 }
  };
  plog('ready');
})();
// ==== end thornswood dungeon puzzles ====
