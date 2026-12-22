// Trial for #9702, never merged: reads the game and the docs, so tests/ is right.
'use strict';
const fs = require('fs'), path = require('path');
const at = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').length;
const ok = at('game', 'gamemode', 'alchemy.ts') && at('docs', 'GAMEMODE.md');
console.log((ok ? 'PASS' : 'FAIL') + '  the gamemode has its pages');
process.exit(ok ? 0 : 1);
