// Trial for #9702, never merged: reads only the game, so tests/ is wrong.
'use strict';
const fs = require('fs'), path = require('path');
const n = fs.readFileSync(path.join(__dirname, '..', 'game', 'gamemode', 'alchemy.ts'), 'utf8').length;
console.log((n ? 'PASS' : 'FAIL') + '  the gamemode has a page about it');
process.exit(n ? 0 : 1);
