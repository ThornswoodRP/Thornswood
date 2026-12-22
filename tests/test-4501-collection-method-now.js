'use strict';
/*
  test-4501-collection-method-now.js

      node tests/test-4501-collection-method-now.js

  #4501. docs/COLLECTION-METHOD.md said the Content plugin goes in the
  collection as a bundled mod, that three mods were left before the
  collection was published, and kept a "Still open" question the own folder
  settled; its note at the top covered only the game folder half. Each of
  those lines is now history or what is true, and this holds the page to the
  records it rests on:

    A  the collection is published: records/collection.json names 7essxf and
       a revision, and the page says step 1 is done and points at
       COLLECTION-REVISIONS.md for the newest, naming no revision itself;
    B  THIRD-PARTY.md has Thornswood Content as its own Nexus mod, 192001,
       and the page says so and no longer says it goes in as a bundled mod;
    C  the-system.md says the launcher ignores which profile Vortex has on,
       and the page calls the question settled, with no "Still open";
    D  the note at the top names every half that was overtaken.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const page = flat(read('docs/COLLECTION-METHOD.md'));
const record = JSON.parse(read('records/collection.json'));
const third = flat(read('THIRD-PARTY.md'));
const system = flat(read('docs/guide/the-system.md'));

// A: published.
yes('A  records/collection.json names the collection 7essxf and a revision',
  record.collection === '7essxf' && Number(record.revision) > 0);
yes('A  the page says step 1 is done and names 7essxf',
  /Step 1 is done/.test(page) && /Done: it is `7essxf` on Nexus Mods/.test(page));
yes('A  and points at COLLECTION-REVISIONS.md for the newest revision',
  page.includes('(COLLECTION-REVISIONS.md)'));
yes('A  the page does not say mods are left before publishing',
  !/mods left, then publish/i.test(page));
yes('A  the page names no revision as the newest, so it cannot go stale',
  !/\brevision \d+\b/i.test(page));

// B: the content plugin is its own mod.
yes('B  THIRD-PARTY.md has Thornswood Content as Nexus mod 192001',
  /## Thornswood Content, Thornswood's other mod on Nexus Mods/.test(read('THIRD-PARTY.md')) &&
  /Nexus Mods mod 192001/.test(third));
yes('B  the page says it is its own Nexus mod, 192001, which the collection pins',
  /its own Nexus mod, Thornswood Content \(mod 192001\), which the collection pins/.test(page));
yes('B  the page no longer says it goes in as a bundled mod, except as the plan',
  !/It goes in the collection as a bundled mod/.test(page) &&
  /The plan was that it would go in the collection as a bundled mod\. It did not/.test(page));

// C: the question is settled.
yes('C  the-system.md says the launcher ignores which profile Vortex has on',
  /ignores which profile Vortex has on/.test(system));
yes('C  the page has no "Still open" section',
  !/^## Still open/m.test(read('docs/COLLECTION-METHOD.md')));
yes('C  the page calls the active profile question settled, citing One Skyrim of its own',
  /## Settled: the active Vortex profile/.test(read('docs/COLLECTION-METHOD.md')) &&
  page.includes('(guide/the-system.md#one-skyrim-of-its-own)'));

// D: the top note.
const top = flat(read('docs/COLLECTION-METHOD.md').split('\n## ')[0]);
yes('D  the top note says the game folder half was reversed', /game folder half was reversed/.test(top));
yes('D  and that the collection is published', /collection is published/.test(top));
yes('D  and that the content plugin is its own Nexus mod', /its own Nexus mod/.test(top));
yes('D  and that the open question is settled', /still open is settled/.test(top));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
