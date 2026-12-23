'use strict';
// published-swaps.js
//
//     node scripts/release/published-swaps.js <collection-published.json> <swaps.json>
//
// Runs the swaps a merge would draft on the published revision's
// collection.json that records\collection-published.json keeps, with
// nexus-collection.js's own applySwaps and applyPage, as a draft runs them,
// and writes nothing (#9906). Check-CollectionRecord.ps1 builds the swaps
// (PublishedRevision.ps1) and calls it, so a pull request stops on what the
// publish would stop on, with no Nexus key. Prints the publisher's lines and
// exits 0, or prints its stop and exits 1.
const fs = require('fs');
const path = require('path');
const publisher = require(path.join(__dirname, 'nexus-collection.js'));

function read(file, what) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, '')); }
  catch (e) { throw new Error(file + ' is not ' + what + ' this can read: ' + e.message); }
}

function main(argv) {
  if (argv.length !== 2) throw new Error('usage: node published-swaps.js <collection-published.json> <swaps.json>');
  const kept = read(argv[0], 'JSON');
  if (!kept || typeof kept.published !== 'object' || kept.published === null) throw new Error(argv[0] + ' keeps no "published", the published revision\'s collection.json.');
  let swaps = read(argv[1], 'JSON');
  if (!Array.isArray(swaps)) swaps = [swaps];
  const collection = kept.published;
  const lines = publisher.applySwaps(collection, swaps);
  publisher.applyPage(collection, swaps);
  publisher.payloadOf(collection);
  return lines;
}

if (require.main === module) {
  try {
    const lines = main(process.argv.slice(2));
    process.stdout.write(lines.join('\n') + (lines.length ? '\n' : ''));
  } catch (e) {
    process.stderr.write((e && e.message ? e.message : String(e)) + '\n');
    process.exitCode = 1;
  }
}
module.exports = { main };
