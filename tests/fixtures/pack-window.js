'use strict';
/*
  The gamemode's pack window block (#10249) for a harness that runs one block
  over a small stand-in and not the whole gamemode (tests/stand-in-server.js
  does that, and its w.loot is this for a scenario).

    const window = require('../../tests/fixtures/pack-window.js');
    window.block(src)            the block, to run before the one under test
    window.engine(store, idOf)   the engine's half for the harness's mp:
                                 place, callPapyrusFunction and take
    window.stand()               for a harness about the drop box's records and
                                 not its window: what the property block finds
                                 as __thornswoodPackWindow, whose visit() is a
                                 press on the box, one move, and the window shut

  store is the harness's rows by id, each { baseDesc, inventory, ... }.
*/
function block(src) {
  const a = src.indexOf('// ==== thornswood pack window ===='), end = '// ==== end thornswood pack window ====';
  const b = src.indexOf(end, a);
  if (a < 0 || b < 0) { throw new Error('the pack window block is not in the gamemode'); }
  return src.slice(a, b + end.length);
}

function stackIn(row, baseId, name) {
  return row.inventory.entries.find(function (x) { return x.baseId === baseId && (name === undefined || x.name === name); });
}
/* The stack as the event names it (Inventory::EntryToGamemodeJson): with the count that moves. */
function moving(e, count) {
  const out = Object.assign({}, e, { count: count });
  delete out.worn; delete out.wornLeft;
  return out;
}

function engine(store, idOf, descOf) {
  let next = 0xff100000;
  const self = {
    // The container the last press opened and who holds it.
    held: 0,
    place: function (baseId) {
      const id = next++;
      store[id] = { baseDesc: descOf(baseId), inventory: { entries: [] }, pos: [0, 0, 0] };
      return id;
    },
    papyrus: function (kind, cls, fn, ref, args) {
      const id = idOf(ref.desc);
      if (fn === 'MoveTo') { const to = store[idOf(args[0].desc)] || {}; store[id].worldOrCellDesc = to.worldOrCellDesc; }
      if (fn === 'SetDisplayName') { store[id].displayName = args[0]; }
      if (fn === 'Delete') { delete store[id]; }
      if (fn === 'Activate') { self.held = id; }
    },
    /*
      A take or a put of count of one stack, the one with this name on it when
      it has one, asked of the block the way mp.onTakeItem and mp.onPutItem
      ask it. Answers whether the engine moved it; to and from a pack is the
      harness's own business.
    */
    take: function (windows, id, actorId, baseId, count, name) {
      const e = stackIn(store[id], baseId, name);
      if (!e || e.count < count) { return false; }
      if (windows.onTake(id, actorId, baseId, count, moving(e, count)) === false) { return false; }
      // onTake may have written the container; the engine moves what is there now.
      const now = store[id].inventory.entries;
      stackIn(store[id], baseId, name).count -= count;
      store[id].inventory = { entries: now.filter(function (x) { return x.count > 0; }) };
      return true;
    },
    put: function (windows, id, actorId, baseId, count, name) {
      const e = stackIn(store[actorId], baseId, name);
      if (!e || e.count < count) { throw new Error('that is not in the pack, so no game would ask'); }
      return windows.onPut(id, actorId, baseId, count, moving(e, count)) !== false;
    }
  };
  return self;
}

function stand() {
  let entries = [], hooks = null;
  return {
    fill: function (ref, actorId, held, on) { entries = JSON.parse(JSON.stringify(held)); hooks = on; return true; },
    adjust: function () { },
    /*
      who is { a, pid }. what is { put: entry, count, to } or { take: base,
      count }, to being the name the sheet is given. Answers the stacks the
      window held as it opened.
    */
    visit: function (W, hold, who, what) {
      const board = W.boards()[hold];
      if (!board.boxRef) { board.boxRef = 0xff00b0c5; }
      if (W.boardActivated(board.boxRef, who.a) !== 'box') { throw new Error('the box did not open'); }
      const held = entries, now = hooks;
      if (what && what.put) { now.put(Object.assign({}, what.put, { count: what.count }), what.count); }
      if (what && what.take) {
        const e = held.find(function (x) { return x.baseId === what.take; });
        if (!e) { throw new Error('the box shows none of ' + what.take.toString(16)); }
        now.take(Object.assign({}, e, { count: what.count || e.count }), what.count || e.count);
      }
      now.closed();
      if (what && what.to) { W.command('/dropbox', ['/dropbox', 'for'].concat(what.to.split(' ')), who.a, who.pid, function () { }); }
      return held;
    }
  };
}
module.exports = { block: block, engine: engine, stand: stand };
