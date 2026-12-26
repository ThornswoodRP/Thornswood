'use strict';
/*
  test-8100-tier-enemies-laid.js

      node game/tests/test-8100-tier-enemies-laid.js

  Every tier the dungeon tier table (game/data/dungeon-tiers.json) offers has
  somebody to fight in the built catalogue of NPCs (game/data/npc-population.json,
  scripts/dev/Build-NpcPopulation.py):

    E1  each tier of each place keeps at least one enemy or beast in its rooms
    E2  each tier the table names a boss for keeps a boss, whose fall opens the
        end chest
    E3  the table the server reads (NPC_POPULATION_DATA) holds the same NPCs in
        the tier copies' rooms as the catalogue keeps

  WHY. On 23 Dec 2026 the build of 1.3.273 cut every NPC in every tier copy:
  the catalogue keeps an NPC only where a door leads in, and no door leads into
  a copy, since the door panel puts people there. No check looked at the built
  table, so every dungeon was empty from its second tier up.

  The catalogue is not committed (#5191): it is the box's build of the content
  inputs, the tier table among them. So this is a gate content check
  (scripts/dev/Run-Gate.ps1 -Content): left out where the newest build is of
  older inputs, run by the merge release over the merge's own build.

  Prints a PASS or FAIL line per check and exits 1 when any fails.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const POPULATION = path.join(ROOT, 'game', 'data', 'npc-population.json');
const SERVER_TABLE = path.join(ROOT, 'game', 'gamemode-tables', 'NPC_POPULATION_DATA.json');
const TIERS = path.join(ROOT, 'game', 'data', 'dungeon-tiers.json');

let fail = 0;
function yes(name, wrong) {
  if (wrong.length) { fail++; }
  console.log((wrong.length ? 'FAIL  ' : 'PASS  ') + name + (wrong.length ? ': ' + wrong.join('; ') : ''));
}
const low = (v) => String(v || '').toLowerCase();

// Ends by setting process.exitCode, never by node's exit call (#6036).
function main() {
  for (const file of [POPULATION, SERVER_TABLE]) {
    if (!fs.existsSync(file)) {
      console.log('FAIL  the content build is not laid: no ' + path.relative(ROOT, file) + ' (scripts/release/Get-ContentBuild.ps1 lays it)');
      return 1;
    }
  }
  const places = JSON.parse(fs.readFileSync(TIERS, 'utf8')).places;
  // A room is an interior cell, or a worldspace, whose NPCs name it as theirs.
  const kept = new Map();
  for (const row of JSON.parse(fs.readFileSync(POPULATION, 'utf8')).npcs) {
    if (!row.keep || (row.role !== 'enemy' && row.role !== 'animal')) { continue; }
    const room = low(row.world || row.cell);
    if (!kept.has(room)) { kept.set(room, []); }
    kept.get(room).push(row);
  }
  const served = new Set(JSON.parse(fs.readFileSync(SERVER_TABLE, 'utf8')).keep.map((row) => low(row[0])));
  const empty = [], noBoss = [], notServed = [];
  let tiers = 0, bosses = 0, inCopies = 0;
  for (const place of places) {
    for (const tier of place.tiers) {
      const copy = (place.copies || {})[tier];
      const rooms = tier === place.tiers[0] ? place.cells : copy ? Object.values(copy.cells) : [];
      const here = rooms.flatMap((room) => kept.get(low(room)) || []);
      const name = place.name + ' tier ' + tier;
      tiers++;
      if (!here.length) { empty.push(name); }
      if ((place.bosses || {})[tier]) {
        bosses++;
        if (!here.some((row) => row.boss)) { noBoss.push(name); }
      }
      if (!copy) { continue; }
      inCopies += here.length;
      const gone = here.filter((row) => !served.has(low(row.ref))).length;
      if (gone) { notServed.push(name + ' lacks ' + gone + ' of ' + here.length); }
    }
  }
  const bronze = places.find(place => place.name === 'Bronze Water Cave');
  const residents = cells => cells.flatMap(cell => kept.get(low(cell)) || []);
  const skeletons = residents(bronze.cells);
  const trolls = residents(Object.values(bronze.copies['2'].cells));
  yes('#9580 the first tier has one to three skeletons per occupied room and at most fourteen total',
    skeletons.length >= 1 && skeletons.length <= 14 && skeletons.every(row => row.species === 'skeleton') &&
      bronze.cells.every(cell => residents([cell]).length <= 3) ? [] : ['found ' + skeletons.length + ': ' + skeletons.map(row => row.ref).join(', ')]);
  yes('#9580 a single frost troll guards the second tier chest',
    trolls.length === 1 && trolls[0].boss && low(trolls[0].base) === '23abb:skyrim.esm' ? [] : ['found ' + trolls.length + ': ' + trolls.map(row => row.ref).join(', ')]);
  yes('E1 each of the ' + tiers + ' tiers the table offers keeps somebody to fight', empty);
  yes('E2 each of the ' + bosses + ' tiers with a boss keeps one', noBoss);
  yes('E3 the server holds all ' + inCopies + ' NPCs of the tier copies', notServed);
  return fail ? 1 : 0;
}
process.exitCode = main();
