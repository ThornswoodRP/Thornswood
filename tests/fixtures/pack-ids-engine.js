'use strict';
// The engine's encodeInventory and decodeInventory (#6245, StableIds in the
// fork), for a harness whose fake engine keeps no load order: what goes out
// comes back as it went. tests/test-6245-saved-form-ids.js holds packIds to
// a real load order, and the fork's StableIds unit test holds the engine.
function same(inventory) { return JSON.parse(JSON.stringify(inventory)); }
module.exports = { encodeInventory: same, decodeInventory: same };
