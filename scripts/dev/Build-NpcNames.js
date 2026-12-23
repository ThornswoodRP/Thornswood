// Build-NpcNames.js
//
// Writes the gamemode's NPC_NAMES table (game\gamemode-tables, #5191): the
// name the game shows for the record of every NPC the world keeps, by record.
//
// WHY
//
// The server can't read these names itself. Skyrim.esm and the DLCs are
// localized: a FULL field holds a number into a strings file, and those files
// are not on the server. The population catalogue was made with them, so it
// has the names. A quest staff write (#9840) finds its creatures and NPCs by
// them, and counts a kill by them.
//
// Read only except for the NPC_NAMES table, which it writes. It needs no game.
//
// Usage:
//   node scripts\dev\Build-NpcNames.js
//   node scripts\dev\Build-NpcNames.js --population <file> --tables <folder>
'use strict';
const fs = require('fs');
const path = require('path');
const TABLES = require('./GamemodeTables.js');

function namesOf(npcs) {
  const names = {};
  npcs.filter(function (row) { return row.keep && row.base && row.name; }).forEach(function (row) {
    if (names[row.base] !== undefined && names[row.base] !== row.name) {
      throw new Error(row.base + ' has two names, ' + names[row.base] + ' and ' + row.name);
    }
    names[row.base] = row.name;
  });
  const out = {};
  Object.keys(names).sort().forEach(function (base) { out[base] = names[base]; });
  return out;
}
module.exports = { namesOf: namesOf };

if (require.main === module) {
  const opts = TABLES.options(process.argv.slice(2), ['--population', '--tables']);
  if (opts) {
    const from = opts['--population'] || path.join(__dirname, '..', '..', 'game', 'data', 'npc-population.json');
    const names = namesOf(JSON.parse(fs.readFileSync(from, 'utf8')).npcs);
    const changed = TABLES.write('NPC_NAMES', names, opts['--tables'] || TABLES.DIR);
    console.log('NPC_NAMES: ' + Object.keys(names).length + ' records; ' + (changed ? 'written' : 'already current'));
  }
}
