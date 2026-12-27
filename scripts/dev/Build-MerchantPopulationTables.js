'use strict';
// The three merchant proofs tied to placed NPCs share the population input.
// Parcel evidence and prices need no NPC positions, so the other step can
// rebuild those with new publication pins even over an older hunt list.
const fs = require('node:fs');
const path = require('node:path');
const TABLES = require(path.join(__dirname, 'GamemodeTables.js'));
const opts = TABLES.options(process.argv.slice(2), ['--tables'], ['--check']);
if (!opts) return;
const tablesDir = opts['--tables'] || TABLES.DIR;
const root = path.join(__dirname, '../..');
const scarceGeodes=require(path.join(root,'scripts/dev/MerchantScarceGeodeSources.js')).validateScarceGeodes(
 require(path.join(root,'game/data/merchant-scarce-geodes.json')),require(path.join(root,'game/data/npc-population.json')));
const scarceHarvest=require(path.join(root,'scripts/dev/MerchantScarceHarvestSources.js')).validateScarceHarvest(
 require(path.join(root,'game/data/merchant-scarce-harvest.json')),require(path.join(root,'game/data/npc-population.json')));
const retrievalData=require(path.join(root,'scripts/dev/MerchantRetrievalSources.js')).validateRetrievalSources(
 require(path.join(root,'game/data/merchant-retrievals.json')),require(path.join(root,'game/data/npc-population.json')),
 fs.readFileSync(path.join(root,'game/content/Thornswood-Content.esp')),require(path.join(root,'game/data/merchant-roster.json')));
const tables = {
  MERCHANT_SCARCE_GEODES: scarceGeodes,
  MERCHANT_SCARCE_HARVEST: scarceHarvest,
  MERCHANT_RETRIEVALS: retrievalData,
};
if (opts['--check']) {
  const stale = Object.keys(tables).filter(name => !TABLES.isCurrent(name, tables[name], tablesDir));
  if (stale.length) throw new Error('Merchant tables ' + stale.join(', ') + ' are stale. Run scripts/dev/Build-MerchantTables.js.');
  console.log('PASS merchant tables match their sources');
} else {
  for (const name of Object.keys(tables)) TABLES.write(name, tables[name], tablesDir);
}
