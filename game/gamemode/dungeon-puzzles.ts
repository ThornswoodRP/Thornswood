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
      and otherwise opens nothing. The game fired the room's dart traps at a
      wrong pull; traps are game scripts too and are not run here (#8493);
    - the keyhole needs the claw it names in the presser's pack (the game's
      GetItemCount), and opens its door when every ring stands right. A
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
  chains that are no puzzle's. So on those two (Kolbjorn Barrow and one out
  on the tundra) the game's own script still runs on the presser's machine
  as well as here: #8491.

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
    if (FOLGUNTHUR_SHAFT_CONTROLS.indexOf(refrId) > 0) {
      var shaftPillar = own.defaultpuzzlepillarpullbarnofurn;
      var shaftLink = fieldsOf(res, 'XLKR').find(field => field.length >= 8 && u32(field, 0) === 0);
      if (shaftPillar && shaftLink && globalOf(res, u32(shaftLink, 4)) === FOLGUNTHUR_SHAFT_CONTROLS[0]) {
        return { kind: 'shaftPillar', props: shaftPillar, link: FOLGUNTHUR_SHAFT_CONTROLS[0], base: base };
      }
      return null;
    }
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
    return { kind: kind, script: script, props: props, link: link, base: base };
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

  function play(refrId, animation) {
    mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimation',
      { type: 'form', desc: mp.getDescFromId(refrId) }, [animation]);
  }

  // The placed bridge at Daynas has a raised start pose. Its original
  // OnLoad initializes that pose in Skyrim, but the multiplayer client
  // blocks the vanilla script. Load the saved latch before putting it back.
  var bridgeLatch = 'private.thornswoodFolgunthurBridge';
  var bridgeRuntime = g.__thornswoodFolgunthurBridge || { initialized: false, moving: false };
  g.__thornswoodFolgunthurBridge = bridgeRuntime;

  function linkedWith(ref, keyword) {
    var matches = fieldsOf(ref, 'XLKR').filter(data => data.length >= 8 && globalOf(ref, u32(data, 0)) === keyword);
    return matches.length === 1 ? globalOf(ref, u32(matches[0], 4)) : 0;
  }

  function placementBase(ref) {
    var name = ref && fieldsOf(ref, 'NAME')[0];
    return name && name.length >= 4 ? globalOf(ref, u32(name, 0)) : 0;
  }

  function initializeFolgunthurBridge() {
    if (bridgeRuntime.initialized) { return true; }
    var pedestal = lookup(FOLGUNTHUR_BRIDGE_KEYHOLE);
    var bridge = idOf('ab5a4:Skyrim.esm');
    var initialLink = idOf('e6cd6:Skyrim.esm');
    var claw = idOf('ab7bb:Skyrim.esm');
    var vmad = pedestal && fieldsOf(pedestal, 'VMAD')[0];
    var props = vmad && readVmad(pedestal, vmad).dunfolgunthurdragonkeyholeactivator;
    if (!props || !claw || props.myclawobject !== claw ||
        placementBase(pedestal) !== idOf('abaa5:Skyrim.esm') ||
        !bridge || linkedWith(pedestal, props.mainactivationlink) !== bridge ||
        placementBase(lookup(bridge)) !== idOf('42ec6:Skyrim.esm') ||
        !initialLink || linkedWith(pedestal, props.initialactivationlink) !== initialLink ||
        placementBase(lookup(initialLink)) !== idOf('79986:Skyrim.esm')) {
      return false;
    }
    var savedLatch = mp.get(bridge, bridgeLatch);
    if (savedLatch != null && typeof savedLatch !== 'boolean') {
      throw new Error('The saved Folgunthur bridge latch is invalid');
    }
    var lowered = savedLatch === true;
    // SkyMP reapplies the reference's latest named animation on stream-in.
    // A late client is already lowered by default, so Lower is safe there too.
    play(bridge, lowered ? 'Lower' : 'StartRaised');
    Object.assign(bridgeRuntime, { initialized: true, bridge: bridge, initialLink: initialLink,
      claw: claw, lowered: lowered });
    return true;
  }

  function operateFolgunthurBridge(actorId, pedestalId) {
    if (!withinResourceReach(actorId, pedestalId)) { return; }
    if (!initializeFolgunthurBridge()) { return; }
    if (bridgeRuntime.moving || bridgeRuntime.lowered) { return; }
    if (!hasItem(actorId, bridgeRuntime.claw)) {
      say(actorId, 'The pedestal takes the Ivory Dragon Claw.');
      return;
    }
    bridgeRuntime.moving = true;
    try {
      var form = id => ({ type: 'form', desc: mp.getDescFromId(id) });
      mp.callPapyrusFunction('method', 'ObjectReference', 'Activate', form(bridgeRuntime.initialLink),
        [form(actorId), false]);
      play(pedestalId, 'Trigger01');
      setTimeout(() => {
        try {
          mp.set(bridgeRuntime.bridge, bridgeLatch, true);
          bridgeRuntime.lowered = true;
          play(bridgeRuntime.bridge, 'Lower');
        } catch (error) {
          // If animation failed after persisting the latch, reapply the
          // saved state at the next interaction or gamemode load.
          bridgeRuntime.initialized = false;
          plog('Folgunthur bridge could not lower:', error);
        } finally {
          bridgeRuntime.moving = false;
        }
      }, 3000);
    } catch (error) {
      bridgeRuntime.moving = false;
      throw error;
    }
  }

  try { initializeFolgunthurBridge(); }
  catch (error) { plog('Could not restore the Folgunthur bridge:', error); }

  /*
    The two claw keyholes past Folgunthur's first room (#8594), ab7bd and
    ab7ec, each before a gate of poles. They run the same game script as the
    bridge pedestal, dunFolgunthurDragonKeyholeActivator: with the Ivory
    Dragon Claw in the pack (GetItemCount, so the claw is kept) it plays
    "Trigger01", waits three seconds and activates its MainActivationLink
    (LinkCustom02). That is a TrapLinker whose
    defaultActivateActivateLinkedRefOnce activates, once, the TrapLinker
    linked from it, and that one is the activate parent of every pole of
    the gate. Neither keyhole names an InitialActivationLink, so the game
    skips that step. The poles run default2StateActivator, whose "open"
    lowers them.

    The server does it the same way for everybody: the claw, "Trigger01",
    and three seconds later "open" on every pole whose activate parent is
    that last linker. The chain is read off the records and checked first.
    Once open a gate stays open (the "Once"), across restarts too: the
    latch is saved on the keyhole, and the poles are put back open at load.
  */
  var clawGateLatch = 'private.thornswoodFolgunthurClawGate';
  var clawGates = g.__thornswoodFolgunthurClawGates || {};
  g.__thornswoodFolgunthurClawGates = clawGates;

  function resolveClawGate(keyholeId) {
    if (clawGates[keyholeId] && clawGates[keyholeId].poles) { return clawGates[keyholeId]; }
    var keyhole = lookup(keyholeId);
    var base = placementBase(keyhole);
    var baseRes = base && lookup(base);
    var vmad = baseRes && fieldsOf(baseRes, 'VMAD')[0];
    var props = vmad && readVmad(baseRes, vmad).dunfolgunthurdragonkeyholeactivator;
    var claw = idOf('ab7bb:Skyrim.esm');
    if (!props || !claw || props.myclawobject !== claw) {
      throw new Error('keyhole ' + hex(keyholeId) + ' does not ask for the Ivory Dragon Claw');
    }
    if (props.initialactivationlink && linkedWith(keyhole, props.initialactivationlink)) {
      throw new Error('keyhole ' + hex(keyholeId) + ' names an initial link this does not run');
    }
    var first = linkedWith(keyhole, props.mainactivationlink);
    var firstRes = first && lookup(first);
    var firstVmad = firstRes && fieldsOf(firstRes, 'VMAD')[0];
    if (!firstVmad || !readVmad(firstRes, firstVmad).defaultactivateactivatelinkedrefonce) {
      throw new Error('keyhole ' + hex(keyholeId) + ' main link ' + hex(first) + ' is not a once linker');
    }
    var plain = fieldsOf(firstRes, 'XLKR').filter(data => data.length >= 8 && u32(data, 0) === 0);
    var last = plain.length === 1 ? globalOf(firstRes, u32(plain[0], 4)) : 0;
    if (!last || !lookup(last)) {
      throw new Error('linker ' + hex(first) + ' links on to nothing known');
    }
    var near = mp.getNeighborsByPosition(mp.get(last, 'worldOrCellDesc'), mp.get(last, 'pos')) || [];
    var poles = near.map(id => Number(id) >>> 0).filter(id => {
      if (id >= 0xff000000) { return false; }
      var record = lookup(id);
      return !!record && fieldsOf(record, 'XAPR').some(field => field.length >= 4 && globalOf(record, u32(field, 0)) === last);
    }).sort((a, b) => a - b);
    if (!poles.length) { throw new Error('linker ' + hex(last) + ' has no poles'); }
    var saved = mp.get(keyholeId, clawGateLatch);
    if (saved != null && typeof saved !== 'boolean') { throw new Error('the saved claw gate latch is invalid'); }
    var gate = clawGates[keyholeId] = { poles: poles, claw: claw, open: saved === true, moving: false };
    plog('claw keyhole', hex(keyholeId), 'opens', poles.length, 'poles through', hex(first), hex(last));
    return gate;
  }

  function operateClawGate(actorId, keyholeId) {
    if (!withinResourceReach(actorId, keyholeId)) { return; }
    var gate = resolveClawGate(keyholeId);
    if (gate.moving) { return; }
    if (gate.open) { say(actorId, 'The gate beyond stands open.'); return; }
    if (!hasItem(actorId, gate.claw)) {
      say(actorId, 'The keyhole takes the Ivory Dragon Claw.');
      return;
    }
    gate.moving = true;
    play(keyholeId, 'Trigger01');
    setTimeout(() => {
      try {
        mp.set(keyholeId, clawGateLatch, true);
        gate.open = true;
        gate.poles.forEach(id => play(id, 'open'));
        plog('claw keyhole', hex(keyholeId), 'opened its gate for', hex(actorId));
      } catch (error) {
        plog('claw keyhole', hex(keyholeId), 'could not open its gate:', error);
      } finally {
        gate.moving = false;
      }
    }, 3000);
  }

  // A gate opened before a restart is put back open for everybody.
  (FOLGUNTHUR_CLAW_GATES || []).forEach(function (keyholeId) {
    try {
      if (mp.get(keyholeId, clawGateLatch) === true) {
        resolveClawGate(keyholeId).poles.forEach(id => play(id, 'open'));
      }
    } catch (error) { plog('Could not restore claw keyhole', hex(keyholeId) + ':', error); }
  });

  // The Catacombs controller in Folgunthur toggles a different set of
  // portcullises with each press. It has no server Papyrus script.
  var cataGateRoutes = [[0, 2, 3], [1, 2], [2], [0, 3]];
  var cataGates = null;
  var cataRaised = new Set();
  var cataLeverUp = new Set();
  var cataLeverMoving = false;

  function pullCataLever(actorId, leverId, index) {
    if (cataLeverMoving || !withinResourceReach(actorId, leverId)) { return; }
    if (!cataGates) {
      var controller = lookup(idOf('ae74e:Skyrim.esm'));
      var vmad = controller && fieldsOf(controller, 'VMAD')[0];
      var props = vmad && readVmad(controller, vmad).dunfolgunthurcataleverpuzzle;
      if (!props || !FOLGUNTHUR_CATA_LEVERS.every((id, i) => props['lever' + (i + 1)] === id)) {
        throw new Error('Folgunthur gate controller does not match its levers');
      }
      var gates = [props.gate1, props.gate2, props.gate3, props.gate4];
      if (new Set(gates).size !== gates.length || !gates.every(id => id > 0 && lookup(id))) {
        throw new Error('Folgunthur gate controller does not name four known gates');
      }
      cataGates = gates;
    }
    for (var offset of cataGateRoutes[index]) {
      var gate = cataGates[offset];
      var raised = cataRaised.has(gate);
      play(gate, raised ? 'close' : 'open');
      if (raised) { cataRaised.delete(gate); } else { cataRaised.add(gate); }
    }
    var up = cataLeverUp.has(leverId);
    if (up) { cataLeverUp.delete(leverId); } else { cataLeverUp.add(leverId); }
    // The lever room rejects another press while its current lever moves.
    var completion = mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimationAndWait',
      { type: 'form', desc: mp.getDescFromId(leverId) },
      up ? ['FullPull', 'FullPulledDown'] : ['FullPush', 'FullPushedUp']);
    if (completion && typeof completion.then === 'function') {
      cataLeverMoving = true;
      completion.then(() => { cataLeverMoving = false; }, error => {
        cataLeverMoving = false;
        plog('Folgunthur lever animation failed:', error);
      });
    }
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

  var shaftPillarMoving = new Set();
  var shaftLeverMoving = false;
  var shaftRoom;

  function resolveShaftRoom() {
    var lever = FOLGUNTHUR_SHAFT_CONTROLS[0];
    var shaftPillars = FOLGUNTHUR_SHAFT_CONTROLS.slice(1);
    var record = lookup(lever);
    var vmad = record && fieldsOf(record, 'VMAD')[0];
    var props = vmad && readVmad(record, vmad).defaultpillarpuzzlepullbarnofurn;
    var trapdoor = idOf('85ddc:Skyrim.esm');
    var target = lookup(trapdoor);
    var names = target ? fieldsOf(target, 'NAME') : [];
    var base = names.length && names[0].length >= 4 ? lookup(globalOf(target, u32(names[0], 0))) : null;
    if (!props || props.pillarcount !== shaftPillars.length || props.refactonsuccess01 !== trapdoor ||
        props.puzzledooractivator !== trapdoor || !base || String(base.record.type) !== 'DOOR' ||
        !shaftPillars.every(id => {
          var p = pieceOf(id);
          return p && p.kind === 'shaftPillar' && p.props.solvestate >= 1 && p.props.solvestate <= 3;
        })) {
      throw new Error('Folgunthur shaft controls do not match their placed room');
    }
    return { lever: lever, pillars: shaftPillars, trapdoor: trapdoor };
  }

  function playShaftControl(refrId, animation, event, finish) {
    var completion;
    try {
      completion = mp.callPapyrusFunction('method', 'ObjectReference', 'PlayAnimationAndWait',
        { type: 'form', desc: mp.getDescFromId(refrId) }, [animation, event]);
    } catch (error) {
      finish();
      throw error;
    }
    if (completion && typeof completion.then === 'function') {
      completion.then(finish, error => {
        finish();
        plog('Folgunthur shaft control animation failed:', error);
      });
    } else {
      finish();
    }
  }

  function operateShaftControl(actorId, control) {
    if (!withinResourceReach(actorId, control)) { return; }
    if (!shaftRoom) { shaftRoom = resolveShaftRoom(); }
    var room = shaftRoom;
    if (control === room.lever) {
      if (shaftLeverMoving || shaftPillarMoving.size) { return; }
      var solved = room.pillars.every(id => right(id, pieceOf(id)));
      if (solved) {
        opened[room.lever] = !opened[room.lever];
        mp.set(room.trapdoor, 'isOpen', opened[room.lever]);
      }
      shaftLeverMoving = true;
      playShaftControl(control, 'Pull', 'Reset', () => { shaftLeverMoving = false; });
      if (!solved) { say(actorId, 'The pillars do not stand right, and the shaft stays shut.'); }
      return;
    }
    if (shaftPillarMoving.has(control)) { return; }
    var piece = pieceOf(control);
    var from = positionOf(control, piece);
    at[control] = from === 3 ? 1 : from + 1;
    if (opened[room.lever] && !right(control, piece)) {
      mp.set(room.trapdoor, 'isOpen', false);
      opened[room.lever] = false;
    }
    shaftPillarMoving.add(control);
    playShaftControl(control, 'Trigger0' + from, 'Turned0' + from, () => { shaftPillarMoving.delete(control); });
  }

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
    var cataLever = FOLGUNTHUR_CATA_LEVERS.indexOf(refrId);
    if (cataLever >= 0) {
      pullCataLever(actorId, refrId, cataLever);
      return true;
    }
    if (refrId && YSGRAMOR_EXIT_CHAINS.includes(refrId)) {
      pullYsgramorExit(actorId, refrId);
      return true;
    }
    if (refrId && FOLGUNTHUR_SHAFT_CONTROLS.includes(refrId)) {
      operateShaftControl(actorId, refrId);
      return true;
    }
    if (refrId && refrId === FOLGUNTHUR_BRIDGE_KEYHOLE) {
      operateFolgunthurBridge(actorId, refrId);
      return true;
    }
    if (refrId && FOLGUNTHUR_CLAW_GATES.includes(refrId)) {
      operateClawGate(actorId, refrId);
      return true;
    }
    if (refrId && refrId === GEIRMUND_EXIT_LEVER) {
      pullGeirmundExit(actorId, refrId);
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

  g.__thornswoodPuzzles = {
    pressed: pressed, pieceOf: pieceOf, pillars: pillars, positionOf: positionOf, at: at, opened: opened,
    // The record readers, for the pressure plate block below (#8589).
    records: { lookup: lookup, globalOf: globalOf, fieldsOf: fieldsOf, readVmad: readVmad, u32: u32 }
  };
  plog('ready');
})();
// ==== end thornswood dungeon puzzles ====
