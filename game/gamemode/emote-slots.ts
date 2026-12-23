// ==== thornswood emote slots ====
/*
  THE WHEEL'S SIXTEEN SLOTS ARE THE CHARACTER'S.

  They were a file on the machine, so a bard and a guard on one machine shared
  one wheel, and the same character on another machine had the slots it came
  with. They are kept on the character here and read by the emote plugin
  (game/plugins/thornswood-emotes.js) off its own character's model, so the
  next character on the machine never keeps the last one's.

  The wheel sends /emoteslot <1 to 16> <name> when a name is put on a slot;
  nobody types it. The names themselves are the plugin's list: a name it does
  not have is an empty slot there, so only the shape is checked here. A
  character who has never set one has no list, and the plugin draws the slots
  it comes with.
*/
(function () {
  'use strict';
  var g = globalThis;
  var PROPERTY = 'thornswoodEmoteSlots';
  var COUNT = 16;

  function elog() {
    console.log('[thornswood emote slots] ' + Array.prototype.slice.call(arguments).join(' '));
  }

  function listOf(actorId) {
    var had = mp.get(actorId, PROPERTY);
    var out = [];
    for (var i = 0; i < COUNT; i++) {
      out.push(Array.isArray(had) && typeof had[i] === 'string' ? had[i] : '');
    }
    return out;
  }

  /** Puts one emote on one slot. False when the line is not one the wheel sends. */
  function put(actorId, slot, name) {
    var n = Number(slot);
    if (!Number.isSafeInteger(n) || n < 1 || n > COUNT) { return false; }
    if (!/^[A-Z][a-z]*(?: [a-z]+){0,3}$/.test(name) || name.length > 24) { return false; }
    var list = listOf(actorId);
    if (list[n - 1] === name) { return true; }
    list[n - 1] = name;
    mp.set(actorId, PROPERTY, list);
    return true;
  }

  try {
    mp.makeProperty(PROPERTY, {
      isVisibleByOwner: true, isVisibleByNeighbors: false, updateOwner: '', updateNeighbor: ''
    });
  } catch (e) { elog('could not register the slots:', e); }

  g.__thornswoodEmoteSlots = { put: put, listOf: listOf, COUNT: COUNT };
  elog('ready');
})();
// ==== end thornswood emote slots ====
