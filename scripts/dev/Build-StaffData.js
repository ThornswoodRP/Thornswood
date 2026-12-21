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

  This carries those staff files inside gamemode.js, one line for each file,

      const STAFF_DATA = {
      "furniture.json": {...},
      ...
      };

  the way Build-RaceTable.js carries RACES. One line for each file and not
  one line for all of them (#8494): a change to one file then changes only its
  own line. With one line of about 30 KB, every change to any of them took
  that whole line out and put it back, about 60 KB of the pull request's
  gamemode.js diff, and GitHub sent no patch for a diff that size, so CodeQL
  counted the whole of gamemode.js as changed and failed the pull request on
  alerts main already had. Each reader takes its file out of
  STAFF_DATA when the line is there, and opens game/data only when it is not
  (a harness that runs one block of the gamemode on its own). The files in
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
// Every game/data file a gamemode reader opens at run time with no copy of
// its own inside gamemode.js. guild-sites.json is not here: Build-MerchantTables.js
// carries it. merchant-traders.json is (#5137): that bundle carries the traders
// only inside MERCHANT_TRADING, for its own install, and first steps reads them
// at load to find the start town's Cook, so on a server it found nothing.
// dungeon-tiers.json (#8101): the dungeon loot block reads the places with a
// pick of tiers out of it, and the door panel reads them from there.
// world-events.json (#9721): the world events block reads its events out of it.
const FILES = ['dungeon-tiers.json', 'furniture.json', 'merchant-traders.json', 'mod-settings.json', 'pets.json', 'property-word.json', 'thalmor-patrols.json', 'world-events.json'];
// The block: its first line, one line for each file, and its last line.
const BLOCK = /^const STAFF_DATA = \{\n(?:"[^"\n]+":.*\n)*\};$/m;

function read(name) {
  const text = fs.readFileSync(path.join(ROOT, 'game', 'data', name), 'utf8').replace(/^﻿/, '');
  return JSON.parse(text);
}

function block() {
  const lines = FILES.map((name, i) => JSON.stringify(name) + ':' + JSON.stringify(read(name)) + (i < FILES.length - 1 ? ',' : ''));
  return 'const STAFF_DATA = {\n' + lines.join('\n') + '\n};';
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
