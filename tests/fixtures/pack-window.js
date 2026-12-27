'use strict';
/*
  The gamemode's pack window block (#10249) for a harness that runs one block
  over a small stand-in and not the whole gamemode (tests/stand-in-server.js
  does that, and its w.loot is this for a scenario).

    const window = require('../../tests/fixtures/pack-window.js');
    window.block(src)            the block, to run before the one under test
    window.engine(store, idOf, descOf)
                                 the engine's half for the harness's mp:
                                 place, papyrus and what each person is shown
                                 (goodsShown, through around); then press,
                                 sees, take, put and shut for one person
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

function stackIn(entries, baseId, name) {
  return entries.find(function (x) { return x.baseId === baseId && (name === undefined || x.name === name); });
}
/* The stack as the event names it (Inventory::EntryToGamemodeJson): with the count that moves. */
function moving(e, count) {
  const out = Object.assign({}, e, { count: count });
  delete out.worn; delete out.wornLeft;
  return out;
}
const copy = function (v) { return JSON.parse(JSON.stringify(v)); };

function engine(store, idOf, descOf) {
  let next = 0xff100000;
  // What each container shows each person besides what it holds: { id: { actorId: entries } }.
  const shown = {};
  function showTo(id, actorId, entries) { (shown[id] = shown[id] || {})[actorId] = entries.filter(function (e) { return e.count > 0; }); }
  function shownTo(id, actorId) { return (shown[id] && shown[id][actorId]) || []; }
  const self = {
    // The gamemode's block, once the harness has run it.
    windows: null,
    // The container the server last opened for somebody.
    held: 0,
    /* mp with goodsShown kept here, as GoodsShownBinding keeps it apart from the inventory. */
    around: function (mp) {
      const get = mp.get, set = mp.set;
      mp.get = function (id, key) {
        if (key !== 'goodsShown') { return get.apply(mp, arguments); }
        return Object.keys(shown[id] || {}).filter(function (a) { return shown[id][a].length; })
          .map(function (a) { return { actor: Number(a), entries: copy(shown[id][a]) }; });
      };
      mp.set = function (id, key, v) {
        if (key !== 'goodsShown') { return set.apply(mp, arguments); }
        showTo(id, v.actor, copy(v.entries));
      };
      return mp;
    },
    place: function (baseId) {
      const id = next++;
      store[id] = { baseDesc: descOf(baseId), inventory: { entries: [] }, pos: [0, 0, 0] };
      return id;
    },
    papyrus: function (kind, cls, fn, ref, args) {
      const id = idOf(ref.desc);
      if (fn === 'MoveTo') { const to = store[idOf(args[0].desc)] || {}; store[id].worldOrCellDesc = to.worldOrCellDesc; }
      if (fn === 'SetDisplayName') { store[id].displayName = args[0]; }
      if (fn === 'Delete') { delete store[id]; delete shown[id]; }
      if (fn === 'Activate' && self.press(id, idOf(args[0].desc)) !== false) { self.held = id; }
    },
    /* A press: what the last one showed them goes, and the block is asked, as mp.onActivate asks it first. */
    press: function (id, actorId) {
      showTo(id, actorId, []);
      return self.windows.pressed(id, actorId);
    },
    /* Everything this person sees in it: what it holds, and what it shows them. */
    sees: function (id, actorId) {
      const row = store[id] || {};
      return copy(((row.inventory || {}).entries || []).concat(shownTo(id, actorId)));
    },
    /*
      A take or a put of count of one stack, the one with this name on it when
      it has one, asked of the block the way mp.onTakeItem and mp.onPutItem
      ask it: something shown first, then what the container holds. Answers
      whether the engine moved it; to and from a pack is the harness's own
      business.
    */
    take: function (id, actorId, baseId, count, name) {
      const theirs = stackIn(shownTo(id, actorId), baseId, name);
      const entries = theirs ? shownTo(id, actorId) : store[id].inventory.entries;
      const e = theirs || stackIn(entries, baseId, name);
      if (!e || e.count < count) { return false; }
      if (self.windows.onTake(id, actorId, moving(e, count), count, !!theirs) === false) { return false; }
      e.count -= count;
      if (theirs) { showTo(id, actorId, entries); }
      else { store[id].inventory = { entries: entries.filter(function (x) { return x.count > 0; }) }; }
      return true;
    },
    put: function (id, actorId, baseId, count, name) {
      const e = stackIn(store[actorId].inventory.entries, baseId, name);
      if (!e || e.count < count) { throw new Error('that is not in the pack, so no game would ask'); }
      return self.windows.onPut(id, actorId, moving(e, count), count) !== false;
    },
    /* The window shut, or the person gone from it. */
    shut: function (id, actorId) { showTo(id, actorId, []); self.windows.closed(id, actorId); }
  };
  return self;
}

function stand() {
  let entries = [], hooks = null;
  return {
    show: function (ref, actorId, shown, on) { entries = copy(shown); hooks = on; },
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
