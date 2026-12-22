'use strict';
/*
  test-4504-trader-places.js

      node tests/test-4504-trader-places.js

  #4504. The Fisher and Hunter pages did not say which of their places
  open only through a trader's work. The pearl bed on the Raven Rock coast
  gives a pearl only while the Solstheim Enchanter's pearl-bed work is held,
  and the three mammoths at Bleakwind Basin are dressed only through the
  Whiterun Cook's mammoth-ground work. (The Miner part is #5030, the
  longfin part #4114.)

    A  the server: the pearl bed and the mammoth ground are scarce work for
       an Expert Fisher and a Master Hunter, held by those two traders, three
       draws to a taking, and a press without the work is refused;
    B  the pages say so, name the trader and link the work's page.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// A: the server.
const q = read('game/gamemode/custom-quests.ts');
yes('A  the pearl bed is Expert Fisher work that holds 3',
  /id: 'pearl', name: 'The pearl bed', who: 'Fisher, expert', classKey: 'fisher', rank: 'expert', ask: 1, holds: 3/.test(q));
yes('A  the mammoth ground is Master Hunter work that holds 3',
  /id: 'mammoth', name: 'The mammoth ground', who: 'Hunter, master', classKey: 'hunter', rank: 'master', ask: 1, holds: 3/.test(q));
yes('A  the pearl bed is the Enchanter\'s work and the mammoth ground the Cook\'s',
  /pearl:'Enchanter'/.test(q) && /mammoth:'Cook'/.test(q));
yes('A  a pearl press without the work is refused, naming the Solstheim Enchanter',
  /closed:'Take the pearl-bed work from the Solstheim Enchanter first\.'/.test(q));
yes('A  a mammoth press without the work is refused, naming the Whiterun Cook',
  /if\(!entry\)return \{ok:false,text:'Take the mammoth-ground work from the Whiterun Cook first\.'\}/.test(q));
yes('A  the work gives three pearls and three mammoths at most',
  /all three pearls/.test(q) && /if\(before\.drawn>=3\)/.test(q));
const act = read('game/gamemode/scripted-activators.ts');
yes('A  dressing routes the three Bleakwind mammoths, and only them, to the work',
  /if\(\[0x33fa6,0x846ea,0x846eb\]\.includes\(refrId\)\) \{\s*const quests=globalThis\.__thornswoodQuests;/.test(act));
yes('A  the pearl bed has three sources on the Raven Rock coast',
  (() => { const d = JSON.parse(read('game/data/merchant-scarce-fishing.json')); return d.quest === 'pearl' && d.label === 'Raven Rock coast' && d.sources.length === 3; })());
yes('A  the mammoth ground is at Bleakwind Basin', /mammoth:'Bleakwind Basin/.test(q));

// B: the pages.
const fish = flat(read('docs/systems/classes/fisher.md'));
yes('B  the Fisher page says the pearl bed gives a pearl only while the work is held',
  /The pearl bed is not ordinary water either\. Its three oysters on the Raven Rock coast give a pearl only while you hold the \[pearl-bed work\]\(\.\.\/merchant-pearl-bed\.md\)/.test(fish));
yes('B  and names the Solstheim Enchanter, Expert Fisher, one a press and three a taking',
  /which the Solstheim Enchanter offers an Expert Fisher with a suitable pole\. One press gives one pearl, and one taking of the work gives three at most\./.test(fish));
yes('B  and that a press before the work is refused', /A press there before the work is taken is refused/.test(fish));
const hunt = flat(read('docs/systems/classes/hunter.md'));
yes('B  the Hunter page says the Bleakwind mammoths are dressed only through the work',
  /The three at Bleakwind Basin are dressed only through the \[mammoth-ground work\]\(\.\.\/merchant-mammoth-work\.md\), which the Whiterun Cook offers a Master Hunter\./.test(hunt));
yes('B  and that a press before the work is refused, three a taking',
  /Pressing one before the work is taken is refused, and one taking of the work dresses three at most\./.test(hunt));
yes('B  and that the other mammoths are ordinary', /The other mammoths are dressed the ordinary way, at master\./.test(hunt));
for (const f of ['docs/systems/merchant-pearl-bed.md', 'docs/systems/merchant-mammoth-work.md', 'docs/systems/quests.md']) {
  yes('B  ' + f + ' exists for the link', fs.existsSync(path.join(ROOT, f)));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
