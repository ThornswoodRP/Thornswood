'use strict';
// The gamemode's form ids by plugin block (#6245, small-helpers.ts), as source
// a harness runs in front of the part it lifts: descOfForm, descWord,
// rowsByWord, hexOfWord, idOfWord and the client script helpers. They call
// mp and idOf by name, which the harness already provides to its part.
const { buildParts } = require('../../scripts/dev/gamemode-source.js');
const code = buildParts(null, ['small-helpers.ts']);
const a = code.indexOf('// ==== thornswood form ids by plugin ====');
const b = code.indexOf('// ==== end thornswood form ids by plugin ====');
if (a < 0 || b < a) { throw new Error('the form ids by plugin block is not in game/gamemode/small-helpers.ts'); }
module.exports = code.slice(a, b) + '\n';
// The block reads idOf, the gamemode's own (small-helpers.ts), which some
// harnesses hand their part and some do not; the real one when they do not.
module.exports = "var idOf = (typeof idOf === 'function') ? idOf : function (d) {\n" +
  "  try { return mp.getIdFromDesc(d); } catch (e) { return 0; }\n};\n" + module.exports;
