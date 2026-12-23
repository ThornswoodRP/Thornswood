'use strict';
/*
  tests/fixtures/stack-mark.js

  The mark the drop box and the board name a stack of the pack by (#9826),
  worked out by the gamemode's own stackMark, for the harnesses that send
  '/dropbox leave <mark> <count> <name>', a parcel, or a load or a lay-out
  without reading a view.
*/
const fs = require('fs'), path = require('path');
const gm = fs.readFileSync(process.env.GM || path.join(__dirname, '..', '..', 'game', 'gamemode.js'), 'utf8').split(String.fromCharCode(13)).join('');
const at = gm.indexOf('\nfunction stackMark(entry) {'), end = gm.indexOf('\n}', at);
if (at < 0 || end < 0) { throw new Error('gamemode.js has no stackMark'); }
module.exports = new Function('require', gm.slice(at, end + 2) + '\nreturn stackMark;')(require);
