'use strict';
/*
  test-4521-fisher-water.js

      node tests/test-4521-fisher-water.js

  #4521. The Fisher page said none of the new water is placed. The content
  plugin makes six new water records (histcarp, river betty, slaughterfish
  scales, silverside perch, Cyrodilic spadetail and Abecean longfin), and
  places the longfin at its eight quest sites and none of the other five.

    A  Add-ContentRecords.py makes the six catch records, and the only places
       it writes are the station sites and the quest sites, whose bases are a
       station or the longfin (and the ledger's);
    B  quest-content.json's sites are the eight longfin spots and the ledger,
       each longfin one on the longfin record, and station-sites.json places
       no catch;
    C  the Fisher page says six records are the new water, that the longfin
       stands at eight spots and the other five have none, and no longer says
       none of the new water is placed.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (t) => t.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// A: the records and where the plugin places anything.
const add = read('scripts/mods/Add-ContentRecords.py');
const catches = (add.match(/^\s+catch\(CATCH_\w+, '(ThornswoodFish\w+)'/gm) || []).map((l) => /'(\w+)'/.exec(l)[1]);
const want = ['ThornswoodFishHistcarp', 'ThornswoodFishRiverBetty', 'ThornswoodFishSlaughterfishScales',
  'ThornswoodFishSilversidePerch', 'ThornswoodFishCyrodilicSpadetail', 'ThornswoodFishAbeceanLongfin'];
yes('A  the content plugin makes the six new water records', JSON.stringify(catches) === JSON.stringify(want), catches.join(', '));
const longfin = /^CATCH_LONGFIN = 0x5(0154A5)$/m.exec(add);
yes('A  the longfin record is 154a5', !!longfin);
yes('A  a quest site may stand only on the longfin or the ledger, a station site only on a station',
  /allowed_bases = \{CATCH_LONGFIN, 0x5017100\} if name in quest_sites else STATION_BASES/.test(add));
yes('A  and the stations are no water', /STATION_NAMES = \{KILN: 'charcoal kilns', SALT_QUARRY: 'salt quarries', BEEHIVE: 'beehives',/.test(add) && !/CATCH_\w+: '/.test(add));

// B: the sites.
const quest = JSON.parse(read('game/data/quest-content.json'));
const sites = Object.keys(quest.sites);
const fins = sites.filter((k) => /^longfin\d$/.test(k));
yes('B  quest-content.json places eight longfin spots and the ledger', fins.length === 8 && sites.length === 9 && sites.includes('ledger'));
yes('B  each longfin spot stands on the longfin record', fins.every((k) => quest.sites[k].base === '154a5:Thornswood-Content.esp'));
const stations = JSON.parse(read('game/data/station-sites.json'));
yes('B  station-sites.json places none of the six', !Object.values(stations.sites || {}).some((r) => /^154a[0-5]:/.test(String(r.base))));

// C: the page.
const page = flat(read('docs/systems/classes/fisher.md'));
yes('C  the page leaves the count of water records to the list, which is built (#9902)',
  !/\d+ water records/.test(page) && /\[fisher's list\]\(\.\.\/lists\/fisher\.md\)/.test(page));
yes('C  it says six of them are the new water and only the longfin stands, at eight spots',
  /Six of the records are the new water\. Of those, only the Abecean longfin stands in the world, at eight spots on Haafingar's northern coast\./.test(page));
yes('C  and names the five with no spot', /Histcarp, river betty, slaughterfish scales, silverside perch and Cyrodilic spadetail have their records and no spot yet\./.test(page));
yes('C  it no longer says none of the new water is placed', !/None of the new water is placed/.test(page));
yes('C  Where this is says the longfin spots are placed as quest sites',
  /Of the new water, the eight longfin spots are placed, as quest sites in Thornswood-Content\.esp, and the other five catches are records with no placement\./.test(page));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
