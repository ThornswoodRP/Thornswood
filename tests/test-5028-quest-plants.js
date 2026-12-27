'use strict';
/*
  test-5028-quest-plants.js

      node tests/test-5028-quest-plants.js

  #5028. The Fisher page called Abecean longfin ordinary master water, the
  Gatherer page said any gatherer may pick every red nirnroot, and the
  generated fisher list said nothing. The server answers the longfin markers
  and eight Blackreach red nirnroot only through the Alchemists' longfin and
  crimson work (game/gamemode/custom-quests.ts, scripted-activators.ts).

    A  the server: both works refuse a draw until they are taken, and the
       harvest verb sends the eight crimson references to the crimson work;
    B  fisher.md says longfin is the longfin work, refused until taken, and
       links it and the quests page;
    C  gatherer.md says the eight Blackreach red nirnroot are the crimson
       work, refused until taken, and links it and the quests page;
    D  Write-SystemLists.js gives the fisher list a note that longfin is
       quest work, with a link that resolves from docs/systems/lists;
    E  the quests page lists both, so the links land on them.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}
const flat = (s) => s.replace(/\s+/g, ' ');

// A: the server.
const cq = read('game/gamemode/custom-quests.ts');
yes('A  a longfin draw is refused until the Haafingar Alchemist\'s work is taken',
  cq.includes("closed:'Take the longfin work from the Haafingar Alchemist first.'"));
yes('A  a crimson draw is refused until the Winterhold Alchemist\'s work is taken',
  cq.includes("closed:'Take the crimson work from the Winterhold Alchemist first.'"));
const sa = read('game/gamemode/scripted-activators.ts');
const route = (/function harvest\(actorId, refrId, baseDesc\) \{\n\s*if\(\[([^\]]+)\]\.includes\(refrId\)\)return harvestCrimson/.exec(sa) || [])[1] || '';
const refs = route.split(',').map((s) => s.trim().replace(/^0x/, '')).filter(Boolean);
yes('A  harvest sends ' + refs.length + ' red nirnroot references to the crimson work', refs.length === 8);
const crimson = read('docs/systems/merchant-crimson-work.md');
yes('A  and they are the eight the crimson work page lists', refs.every((r) => crimson.includes('`' + r + ':Skyrim.esm`')));

// B: the Fisher page.
const fisher = flat(read('docs/systems/classes/fisher.md'));
yes('B  fisher.md says longfin is not ordinary water and links the longfin work',
  /Abecean longfin is not ordinary water\. Its eight markers on Haafingar's northern coast are the \[longfin work\]\(\.\.\/merchant-longfin-work\.md\)/.test(fisher));
yes('B  and that a cast is refused until that work is taken, with the quests page linked',
  /A cast there is refused until that work is taken, and the \[quests page\]\(\.\.\/quests\.md\) lists it\./.test(fisher));
yes('B  and no longer calls it master water scarce the way salmon is', !/Abecean longfin is master, eight spots on the sea/.test(fisher));

// C: the Gatherer page.
const gatherer = flat(read('docs/systems/classes/gatherer.md'));
yes('C  gatherer.md says eight Blackreach red nirnroot are the crimson work',
  /Eight of them in Blackreach are the \[crimson work\]\(\.\.\/merchant-crimson-work\.md\), which the Winterhold Alchemist offers a Gatherer/.test(gatherer));
yes('C  and that a press on them is refused until it is taken, with the quests page linked',
  /a press on one of those eight is refused until that work is taken, and the \[quests page\]\(\.\.\/quests\.md\) lists it\./.test(gatherer));
yes('C  and gives the no-rank hand row only to the other red nirnroot', /Any other red nirnroot is answered by hand, with no rank/.test(gatherer) &&
  !/It is answered by hand, with no rank: any gatherer, 1 red nirnroot/.test(gatherer));

// D: the generated fisher list.
const lists = read('scripts/dev/Write-SystemLists.js');
const line = (/\['fisher\.md', 'Fisher',[^\n]*\n\s*'((?:[^'\\]|\\.)*)'/.exec(lists) || [])[1] || '';
yes('D  the fisher list note says longfin is quest work and links the longfin work',
  /Abecean longfin is quest work/.test(line) && /\[longfin work\]\(\.\.\/merchant-longfin-work\.md\)/.test(line), line);
yes('D  and the link resolves from docs/systems/lists',
  /const OUT = path\.join\(ROOT, 'docs', 'systems', 'lists'\)/.test(lists) && fs.existsSync(path.join(ROOT, 'docs', 'systems', 'merchant-longfin-work.md')));

// E: the quests page.
const quests = read('docs/systems/quests.md');
yes('E  the quests page lists the longfin and the crimson', /^\| The longfin \| Fisher, master \|/m.test(quests) && /^\| The crimson \| Gatherer \|/m.test(quests));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
