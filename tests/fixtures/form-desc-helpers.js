'use strict';
// The gamemode's form ids by plugin block (#6245, small-helpers.ts), as source
// a harness runs in front of the part it lifts: descOfForm, descWord,
// rowsByWord, hexOfWord, idOfWord and the client script helpers. They call
// mp and idOf by name, which the harness already provides to its part.
const fs = require('fs');
const path = require('path');
const code = fs.readFileSync(path.join(__dirname, '..', '..', 'game', 'gamemode.js'), 'utf8');
const a = code.indexOf('// ==== thornswood form ids by plugin ====');
const b = code.indexOf('// ==== end thornswood form ids by plugin ====');
if (a < 0 || b < a) { throw new Error('the form ids by plugin block is not in game/gamemode.js'); }
module.exports = code.slice(a, b) + '\n';
// The block reads idOf, the gamemode's own (small-helpers.ts), which some
// harnesses hand their part and some do not; the real one when they do not.
module.exports = "var idOf = (typeof idOf === 'function') ? idOf : function (d) {\n" +
  "  try { return mp.getIdFromDesc(d); } catch (e) { return 0; }\n};\n" + module.exports;
