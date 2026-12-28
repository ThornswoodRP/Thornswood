#!/usr/bin/env node
'use strict';
/*
  Build-StaffData.js (#2873)

      node scripts/dev/Build-StaffData.js           write the STAFF_DATA block
      node scripts/dev/Build-StaffData.js --check   fail when it is stale

  The server runs gamemode.js from a copy in its own temp folder
  (requireTemp, the header of game/gamemode.js), and the gamemode artifact is
  that one file. So game/data/<file>.json beside the repository's gamemode is
  never beside the server's copy, and a reader that opens
  path.join(__dirname, 'data', ...) on the server finds nothing. Measured on
  dev, 19 Oct: "game/data/thalmor-patrols.json would not read ... ENOENT
  ... Temp\skymp5-serveramfj1k\data\thalmor-patrols.json", and the same for
  property-word.json and furniture.json.

  This carries those staff files inside gamemode.js, each one line for line as
  game/data has it,

      const STAFF_DATA = {
      "furniture.json":{
        "_about": [
        ...
      },
      ...
      };

  JSON is JavaScript as it stands, so the file's own text is the value. Line
  for line and not each file on one line of its own (#9899): git merges by
  lines, so with a file on one line any two pull requests that changed
  different rows of it, or of the file beside it, conflicted here and in
  gamemode.js, though game/data merged cleanly. Now the copy merges whenever
  the file it copies does, and what comes out is what this would write. It is
  also what #8494 asked for: a change is as big here as it is in its file. A
  line that big made GitHub send no patch for gamemode.js, and CodeQL then
  counted the whole of it as changed.

  Each reader takes its file out of STAFF_DATA when the block is there, and
  opens game/data only when it is not (a harness that runs one block of the gamemode on its own). The files in
  game/data stay the place staff change them: edit the file, run this, commit
  both, and deploy the gamemode.

  The block must already be in gamemode.js exactly once. It is replaced in
  place, never added or moved: a gamemode without it is an error, not a place
  to guess.
*/
const fs = require('node:fs');
const path = require('node:path');
const gamemodeSource = require('./gamemode-source.js');

const ROOT = path.join(__dirname, '..', '..');
const GAMEMODE = path.join(ROOT, 'game', 'gamemode');
// The files carried are the ones the gamemode's own source takes out of
// STAFF_DATA by name, so there is no list to keep: a reader that asks for
// another file has it carried by running this. test-2873-staff-data.js fails
// when the gamemode opens a game/data file that nothing carries.
// guild-sites.json is not one of them: Build-MerchantTables.js carries it.
// merchant-traders.json is (#5137): that bundle carries the traders only
// inside MERCHANT_TRADING, for its own install, and first steps reads them at
// load to find the start town's Cook, so on a server it found nothing.
const FILES = [...new Set([...gamemodeSource.read(GAMEMODE).matchAll(/STAFF_DATA\['([^'\]]+\.json)'\]/g)].map((m) => m[1]))].sort();
// The block: its first line, the files, and its last line. No line of a JSON
// file is "};", so the first one after the start is the block's own.
const BLOCK = /^const STAFF_DATA = \{\n(?:(?!\};$).*\n)*\};$/m;

// One file's own text, with nothing changed but the line breaks at its end.
function read(name) {
  const text = fs.readFileSync(path.join(ROOT, 'game', 'data', name), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  JSON.parse(text);
  return text;
}

function block() {
  return 'const STAFF_DATA = {\n' + FILES.map((name) => JSON.stringify(name) + ':' + read(name)).join(',\n') + '\n};';
}

function build(gamemodeText) {
  const found = gamemodeText.match(new RegExp(BLOCK.source, 'gm')) || [];
  if (found.length !== 1) {
    throw new Error('gamemode.js needs exactly one "const STAFF_DATA = {...};" block, found ' + found.length);
  }
  return gamemodeText.replace(BLOCK, () => block());
}

if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
}
// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  const now = gamemodeSource.read(GAMEMODE);
  const next = build(now);
  if (process.argv.includes('--check')) {
    if (next !== now) {
      console.log('STAFF_DATA in game/gamemode.js is stale: run node scripts/dev/Build-StaffData.js');
      return 1;
    }
    console.log('PASS STAFF_DATA matches game/data/' + FILES.join(', game/data/'));
    return 0;
  }
  if (next === now) { console.log('STAFF_DATA is already up to date'); return 0; }
  gamemodeSource.write(GAMEMODE, next);
  console.log('wrote STAFF_DATA into game/gamemode.js');
}

module.exports = { build, block, BLOCK, FILES };
