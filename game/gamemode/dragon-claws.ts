// ==== thornswood dragon claws ====
/*
  THE DRAGON CLAWS PEOPLE TAKE WHERE THEY LIE (#8492).

  A claw door opens only for somebody carrying its claw.
  In Skyrim each claw lies loose near its door. The last plugin switches off
  every loose item in the world (#3077), the claws with them, so seven claw
  doors had no key: Valthume's, Korvanjund's, Dead Men's Respite's, Reachwater
  Rock's, Forelhost's, Yngol Barrow's and Shroud Hearth Barrow's (read from
  Skyrim.esm on 27 Dec 2026). Folgunthur's was put back the same way before
  them (#8742), and the Golden Claw is a guild trader's to give (#8108).

  WHAT LIES THERE NOW is an activator that looks like the claw
  (scripts/mods/content_records/dragon_claws.py), at the spot and in the pose
  Skyrim gives the claw. It stays, and gives each character the claw once
  (custom-quests.ts, takeClaw). The server stands them when it starts, the way
  it stands the stations a plugin cannot (property.ts, standStation), and in
  every tier copy of the room too. The Ivory Claw's stands in the last plugin,
  so only the one in Folgunthur's tier 2 copy is stood here.

  TAKING ONE SETS OFF ITS PEDESTAL. Three claws lie on a pressure pedestal,
  which Skyrim's script (PressureReleasePlate) activates when the claw comes
  off it. In Valthume that is four flamethrowers. In Dead Men's Respite and
  Forelhost it also opens the only gate on, so with no claw to lift, nobody
  could pass either gate. An activator never comes off, so the server
  activates the pedestal's children itself when somebody takes the claw.

  A gate that a claw has opened stays open, after a restart too: the engine
  saves what a gate's own script holds, and the gate stands open again when
  somebody comes near. So the server keeps beside it, on the pedestal, that its
  gate was opened, until the dungeon rests and its puzzles are put back
  (dungeon-rest.ts). Activating the gate again would shut it: Forelhost's poles
  turn round with every activation. The gate opens at the first press of
  anybody who has the claw, not only the press that gives it.

  DRAGON_CLAWS (scripted-activators.ts) names, for each: claw, the item given;
  base, what lies there; kept, the field of the quest record that says it was
  taken; cell, pos and angle, Skyrim's own; beside, a thing of the same room
  the server moves it in next to; pedestal and gate, where it has them; and
  placed, when a plugin places the original's.
*/
(function () {
  'use strict';
  var g = globalThis;

  function plog() {
    console.log('[thornswood claws] ' + Array.prototype.slice.call(arguments).join(' '));
  }
  function hex(id) { return (Number(id) >>> 0).toString(16); }

  // On a pedestal: true once its gate was opened. Saved with the pedestal, as
  // the gate's own script is with the gate.
  var OPENED = 'thornswoodClawGateOpened';
  try {
    mp.makeProperty(OPENED, { isVisibleByOwner: false, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: '' });
  } catch (e) {
    // Made already by an earlier load of the gamemode; making it twice throws.
  }

  /* The tier copies of a claw's room: [{tier, cell, beside}], in the tiers' order. */
  function copiesOf(row) {
    var loot = g.__thornswoodDungeonLoot, out = [];
    ((loot && loot.TIER_PLACES) || []).forEach(function (place) {
      if (place.cells.indexOf(row.cell) < 0) { return; }
      Object.keys(place.copies || {}).sort().forEach(function (tier) {
        var refs = DUNGEON_COPY_REFS[row.beside.toLowerCase()] || {};
        out.push({ tier: tier, cell: place.copies[tier].cells[row.cell], beside: refs[tier] || '' });
      });
    });
    return out;
  }

  /* Every claw where it lies, and in each tier copy of its room: {name: row for standStation}. */
  function spots() {
    var out = {};
    Object.keys(DRAGON_CLAWS).forEach(function (key) {
      var row = DRAGON_CLAWS[key];
      function spot(name, cell, beside) {
        out[name] = { kind: row.name, base: row.base, cell: cell, pos: row.pos, angle: row.angle, beside: beside };
      }
      if (!row.placed) { spot('claw:' + key, row.cell, row.beside); }
      copiesOf(row).forEach(function (copy) { spot('claw:' + key + ':' + copy.tier, copy.cell, copy.beside); });
    });
    return out;
  }

  /* All of them, once, when the server starts. */
  function stand() {
    var property = g.__thornswoodProperty, all = spots(), stood = 0;
    if (!property || typeof property.standStation !== 'function') {
      plog('the property block is not here, so no claw was stood');
      return 0;
    }
    Object.keys(all).forEach(function (name) { if (property.standStation(name, all[name])) { stood++; } });
    plog('ready,', stood, 'of', Object.keys(all).length, 'claws stand');
    return stood;
  }

  /*
    The placed thing that is desc's in the room the claw lies in: desc itself,
    or in a tier copy the thing of the same base at the same spot, since a
    copy is the same rooms with the same things at the same spots. 0 for none.
  */
  function inRoom(clawRef, desc) { return inCell(mp.get(clawRef, 'worldOrCellDesc'), desc); }
  function inCell(cell, desc) {
    var R = g.__thornswoodPlacedScripts, id = idOf(desc);
    if (mp.get(id, 'worldOrCellDesc') === cell) { return id; }
    var at = mp.get(id, 'pos'), base = R.globalOf(R.lookup(id), R.u32(R.fieldsOf(R.lookup(id), 'NAME')[0], 0));
    var near = mp.getNeighborsByPosition(cell, at) || [];
    for (var i = 0; i < near.length; i++) {
      var other = Number(near[i]) >>> 0, pos = mp.get(other, 'pos');
      if (other >= 0xff000000 || !pos || Math.hypot(pos[0] - at[0], pos[1] - at[1], pos[2] - at[2]) > 1) { continue; }
      if (idOf(mp.get(other, 'baseDesc')) === base) { return other; }
    }
    return 0;
  }

  /*
    What the claw's pedestal does when the claw is lifted. given: this press
    gave the claw. With a gate, the first press by somebody who has the claw
    opens it, and no later one touches it, since a second activation would
    shut Forelhost's again.
  */
  function lift(row, clawRef, given) {
    if (!row.pedestal || (!row.gate && !given)) { return false; }
    var pedestal = inRoom(clawRef, row.pedestal);
    if (!pedestal) {
      plog('the', row.name, hex(clawRef), 'has no pedestal in its room, so nothing was set off');
      return false;
    }
    if (row.gate && mp.get(pedestal, OPENED) === true) { return false; }
    // Its children only (abDefaultProcessingOnly): the pedestal's own script
    // waits for something to leave it.
    mp.callPapyrusFunction('method', 'ObjectReference', 'Activate',
      { type: 'form', desc: mp.getDescFromId(pedestal) },
      [{ type: 'form', desc: mp.getDescFromId(clawRef) }, true]);
    if (row.gate) { mp.set(pedestal, OPENED, true); }
    plog('the', row.name, 'set off its pedestal', hex(pedestal));
    return true;
  }

  /* A press on any thing, from onActivate. Answers whether it was a claw, whose press is the server's alone. */
  function pressed(actorId, refrId, baseDesc) {
    var base = String(baseDesc || '').toLowerCase(), row = null;
    for (var key in DRAGON_CLAWS) { if (DRAGON_CLAWS[key].base.toLowerCase() === base) { row = DRAGON_CLAWS[key]; } }
    if (!row) { return false; }
    var quests = g.__thornswoodQuests;
    var inReach = function () { return withinResourceReach(actorId, refrId); };
    if (!inReach() || !quests || typeof quests.takeClaw !== 'function') { return true; }
    var took = quests.takeClaw(actorId, row, inReach);
    var opened = took.held && lift(row, refrId, took.given) && row.gate;
    say(actorId, took.line + (opened ? ' Somewhere near, a gate grinds open.' : ''));
    return true;
  }

  /* These rooms' gates stand as Skyrim places them again (dungeon-rest.ts), so their claws open them again. */
  function roomsBack(rooms) {
    Object.keys(DRAGON_CLAWS).forEach(function (key) {
      var row = DRAGON_CLAWS[key];
      if (!row.gate) { return; }
      [{ cell: row.cell }].concat(copiesOf(row)).forEach(function (room) {
        if (rooms.indexOf(room.cell.toLowerCase()) < 0) { return; }
        var pedestal = inCell(room.cell, row.pedestal);
        if (pedestal && mp.get(pedestal, OPENED) === true) { mp.set(pedestal, OPENED, false); }
      });
    });
  }

  g.__thornswoodClaws = { pressed: pressed, spots: spots, stand: stand, roomsBack: roomsBack };
  stand();
})();
// ==== end thornswood dragon claws ====

