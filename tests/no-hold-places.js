'use strict';
/*
  Whose gate, wall, temple or Hall of the Dead a site is (HOLD_PLACE, #9586),
  for a harness that lifts functions out of the property block: the real
  readers over a table with nothing in it, so every site is a building of its
  own. What the table does is game/tests/test-10371-claim-rules.js.
*/
module.exports = function (gamemode) {
  const from = gamemode.indexOf('  var HOLDS_OWN = ');
  const site = gamemode.indexOf('  function siteOf(site) {', from);
  const cut = function (at) { return gamemode.slice(at, gamemode.indexOf('\n  }\n', at) + 5); };
  if (from < 0 || site < 0) { throw new Error('no-hold-places.js: the readers of HOLD_PLACE are not in the gamemode'); }
  const is = gamemode.indexOf('  function placeIs(site) {', from);
  return 'var HOLD_PLACE = {};\n' + gamemode.slice(from, is) + cut(is) + cut(site) +
    // And which lock a door turns, a gate's or its building's (A GATE HAS A LOCK OF ITS OWN).
    ['lockAt(doorDesc)', 'lockOf(building, at)', 'lockName(building, at)', 'shutDoor(desc)', 'isGate(site)'].map(function (f) {
      const at = gamemode.indexOf('  function ' + f + ' {');
      if (at < 0) { throw new Error('no-hold-places.js: ' + f + ' is not in the gamemode'); }
      const end = gamemode.indexOf('\n', at);
      return gamemode[end - 1] === '}' ? gamemode.slice(at, end + 1) : cut(at);
    }).join('') +
    'function gateCalled() { return ""; }\n';
};
