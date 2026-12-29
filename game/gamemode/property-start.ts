
// ==== thornswood property start ====
/*
  What the property block does at a server start once every block it asks is
  there: whether a place is a dungeon is answered by the dungeon loot, the
  legends and the population tables, which all load after it. It goes
  before the world events: a city that falls at this start counts what lies in
  its chests, and one given back before the stop has to be empty by then.
*/
(function () {
  const property = globalThis.__thornswoodProperty;
  try {
    property.emptiedAtStart();
    // ONE-TIME #10723: goes with claimRulesOnce, once Main has run it.
    property.claimRulesOnce();
    // END ONE-TIME #10723
    // ONE-TIME #10717: goes with shutCellsOnce, once Main has run it.
    property.shutCellsOnce();
    // END ONE-TIME #10717
    // A cleared dungeon somebody holds has nothing fighting in it (dungeon-claims.ts).
    globalThis.__thornswoodDungeonClaims.settle();
  } catch (e) { log('property: the claims could not be settled at the start:', e); }
})();
// ==== end thornswood property start ====
