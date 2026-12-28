
// ==== thornswood property start ====
/*
  What the property block does at a server start once every block it asks is
  there: whether a place is a dungeon is answered by the dungeon loot, the
  legends and the population tables, which all load after it.
*/
(function () {
  const property = globalThis.__thornswoodProperty;
  try {
    property.emptiedAtStart();
    // The step of this release alone: it goes, with claimRulesOnce, in the next one.
    property.claimRulesOnce();
    // A cleared dungeon somebody holds has nothing fighting in it (dungeon-claims.ts).
    globalThis.__thornswoodDungeonClaims.settle();
  } catch (e) { log('property: the claims could not be settled at the start:', e); }
})();
// ==== end thornswood property start ====
