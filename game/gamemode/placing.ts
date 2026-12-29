// ==== thornswood placing ====
/*
  PUTTING SOMETHING WHERE YOU PLACE IT, NOT WHERE YOU STAND (#10727).

  Patrick, 28 Dec 2026, of a notice board: "it free's you from the board and it
  let's you physical see moving the board and it gets placed where you place it
  instead of stand and you can use q and e to turn it before placing it down".

  A block that lets somebody move a thing starts it here, with what the thing is
  made of and the angle it has now. Their own game then draws it on the ground
  they aim at while they walk (game/plugins/thornswood-front.js, over the
  fork's updatePlacement), and hides the one that still stands. Nothing in the
  world changes until they put it down: then the point and the angle come back
  on /place-v1 and the block that started it decides, as it did at the start.

    start(actorId, thing)   thing: { name, parts: [{ base, at }], angle, hide,
                            put(at, cmd) }. base is a record's descriptor, at
                            its offset from the thing's point before it is
                            turned; angle is degrees, clockwise from north;
                            hide is the references that are the thing now.
                            put is given { cell, pos, angle } and answers '' or
                            why it may not stand there.

  The page's lines, never typed:
    /place-v1 put <id> <x> <y> <z> <angle>
    /place-v1 stop <id> [why]

  One thing a person at a time, held in memory: a restart puts nobody back to
  carrying something.
*/
(function () {
  'use strict';
  var g = globalThis;
  var PROPERTY = 'thornswoodPlacing';
  // How far from the person a thing may be put. Their game draws it within 512 units of where they look from.
  var REACH = 1024;
  var carrying = {};
  var lastId = Date.now();

  function show(actorId, thing) {
    mp.set(actorId, PROPERTY, thing ? { id: thing.id, at: ++lastId, name: thing.name, parts: thing.parts, angle: thing.angle, hide: thing.hide } : null);
  }

  function start(actorId, thing) {
    carrying[actorId] = { id: ++lastId, name: thing.name, parts: thing.parts, angle: thing.angle, hide: thing.hide, put: thing.put };
    show(actorId, carrying[actorId]);
  }

  function stop(actorId) {
    delete carrying[actorId];
    show(actorId, null);
  }

  function dead(actorId) {
    var hurt = g.__thornswoodHurt;
    return mp.get(actorId, 'isDead') === true || !!(hurt && hurt.read && (hurt.read(actorId) || {}).down);
  }

  /* Why it may not be put here, or ''. */
  function put(actorId, thing, words, cmd) {
    var n = words.map(Number);
    if (n.length !== 4 || !n.every(isFinite)) { return 'That is not a place.'; }
    if (dead(actorId)) { return 'You cannot do that now.'; }
    var from = mp.get(actorId, 'pos'), cell = mp.get(actorId, 'worldOrCellDesc');
    if (!from || !cell) { return 'The server cannot tell where you are.'; }
    if (Math.hypot(n[0] - from[0], n[1] - from[1], n[2] - from[2]) > REACH) { return 'That is too far from you.'; }
    return thing.put({ cell: cell, pos: n.slice(0, 3), angle: ((n[3] % 360) + 360) % 360 }, cmd);
  }

  function command(parts, actorId, profileId, toProfile, cmd) {
    var thing = carrying[actorId];
    // Nothing here by that number: the server restarted since. Their game lets go of it too.
    if (!thing || String(thing.id) !== parts[2]) { if (!thing) { show(actorId, null); } return; }
    if (parts[1] === 'put') {
      var no = put(actorId, thing, parts.slice(3), cmd);
      // Said again, so their game knows this press was answered and shows it at their aim once more.
      if (no) { toProfile(profileId, no); show(actorId, thing); return; }
      stop(actorId);
    } else if (parts[1] === 'stop') {
      if (parts[3] === 'old') { toProfile(profileId, 'Your game is older than the server. Restart it from the launcher, then move this.'); }
      stop(actorId);
    }
  }

  try {
    mp.makeProperty(PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, isSession: true,
      updateOwner: [
        '(function(){',
        '  try {',
        '    var v = ctx.value, st = ctx.state, T = globalThis.Thornswood, at = v ? v.at : 0;',
        '    if (!st || !T || !T.placing || (st.thornswoodPlacingAt || 0) === at) { return; }',
        '    st.thornswoodPlacingAt = at;',
        '    T.placing(v || null);',
        '  } catch (e) { /* an owner script has nowhere to say it; the plugin logs what it draws */ }',
        '})();'
      ].join('\n'),
      updateNeighbor: ''
    });
  } catch (e) { /* made by an earlier load: a property is made once a server run */ }

  g.__thornswoodPlacing = { start: start, command: command, carrying: function (actorId) { return !!carrying[actorId]; } };
})();
// ==== end thornswood placing ====
