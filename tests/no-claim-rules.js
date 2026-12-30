'use strict';
/*
  The dungeon claims block (game/gamemode/dungeon-claims.ts) for a harness
  that loads the property block without it: no place has a claim rule. What
  the real block answers is game/tests/test-9586-dungeon-claims.js.
*/
module.exports = {
  placeOf: function () { return null; },
  wholeOf: function (building) { return building; },
  isCamp: function () { return false; },
  groundAt: function () { return null; },
  heldRoom: function () { return false; },
  doorLine: function () { return ''; },
  take: function () { return ''; },
  takeable: function () { return false; },
  ended: function () { }
};
