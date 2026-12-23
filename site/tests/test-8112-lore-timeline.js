// test-8112-lore-timeline.js
//
//     node site/tests/test-8112-lore-timeline.js
//
// #8112. Patrick's dungeon design, 6 Dec 2026: "Whatever happens in these
// dungeons is added to the lore timeline." The game server writes the
// timeline of the tier 5 dungeons, the Legends, into its data folder as
// lore-timeline.json (the gamemode's legends block); the world page shows it
// above the Accord, newest first.
//
// 1. The writer between its markers in site/lib/pages.js, on planted files:
//    no file, a file that will not read, an empty one, and two entries.
// 2. The real world page with it: above the Accord, which keeps its anchor.
// 3. Where it is read: pageMarkdown('world'), and the setting with its
//    default beside online.json in config.js and config.example.json.
// 4. The gamemode writes the same file name and shape.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, cond) { if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }

const pages = read('site/lib/pages.js');
const cut = /\/\/ ==== thornswood lore timeline ====([\s\S]*?)\/\/ ==== end thornswood lore timeline ====/.exec(pages);
yes('the lore timeline writer sits between its markers in pages.js', !!cut);
const W = cut ? new Function(cut[1] + '\nreturn { loreMarkdown, worldWithLore };')() : null;

if (W) {
  const none = W.loreMarkdown(null);
  yes('1: no file yet says no Legend has opened', /^## Legends of the age\n/.test(none) && /No Legend has opened yet\./.test(none));
  const bad = W.loreMarkdown('{not json');
  yes('1: a file that will not read is said as not read, never an empty timeline',
    /could not be read from the game server/.test(bad) && !/No Legend has opened/.test(bad));
  yes('1: an empty timeline says no Legend has opened', /No Legend has opened yet\./.test(W.loreMarkdown('{"at":1,"entries":[]}')));
  const two = W.loreMarkdown(JSON.stringify({ at: 3, entries: [
    { at: 1, date: '7th of Evening Star, 4E 205', line: 'Labyrinthian, in Hjaalmarch, opened as a Legend.' },
    { at: 2, date: '9th of Evening Star, 4E 205', line: 'Labyrinthian, in Hjaalmarch, was cleared by a party of 3, *who* became its champions.' }
  ] }));
  const rows = two.split('\n').filter(l => /^- /.test(l));
  yes('1: each entry is a line with its date, newest first',
    rows.length === 2 && rows[0] === '- **9th of Evening Star, 4E 205.** Labyrinthian, in Hjaalmarch, was cleared by a party of 3, who became its champions.' &&
    rows[1] === '- **7th of Evening Star, 4E 205.** Labyrinthian, in Hjaalmarch, opened as a Legend.');
  yes('1: and no markup from the file reaches the page', rows.every(l => !/[<>`\[\]]/.test(l)) && !/\*who\*/.test(two));

  const world = read('site/data/site/world.md');
  const page = W.worldWithLore(world, W.loreMarkdown(null));
  const lore = page.indexOf('## Legends of the age'), accord = page.indexOf("<a id='accord'></a>");
  yes('2: the timeline sits on the world page above the Accord, whose anchor stays',
    lore > 0 && accord > lore && page.indexOf('# The White Harbour Accord') > accord && page.slice(accord) === world.slice(world.indexOf("<a id='accord'></a>")));
  yes('2: and everything above it is the page as written', page.slice(0, lore) === world.slice(0, world.indexOf("<a id='accord'></a>")));
}

yes('3: pageMarkdown puts the timeline into the world page',
  /if \(name === 'world'\) md = worldWithLore\(md, loreMarkdown\(readLore\(\)\)\);/.test(pages));
yes('3: the file is read from cfg.loreFile, and only a missing one is no file',
  /function readLore\(\) \{\s*try \{ return fs\.readFileSync\(cfg\.loreFile, 'utf8'\); \}\s*catch \(e\) \{\s*if \(e && e\.code === 'ENOENT'\) return null;/.test(pages));
const config = read('site/lib/config.js');
const example = JSON.parse(read('site/config.example.json'));
yes('3: its default is beside online.json, on the same server',
  /loreFile: 'C:\/Thornswood-Server\/data\/lore-timeline\.json'/.test(config) && example.loreFile === 'C:/Thornswood-Server/data/lore-timeline.json');

const legends = read('game/gamemode/legends.ts');
yes('4: the gamemode writes lore-timeline.json in its data folder, with at and entries of at, date and line',
  /path\.join\(dir, 'lore-timeline\.json'\)/.test(legends) && /cfg\.dataDir/.test(legends) &&
  /JSON\.stringify\(\{ at: Date\.now\(\), entries: entries \}\)/.test(legends) &&
  /return \{ at: t\.at, date: gameDate\(t\.at\), line: entryLine\(t\) \};/.test(legends));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
