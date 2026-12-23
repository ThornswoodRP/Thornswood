'use strict';
/*
  test-5030-miner-page.js

      node tests/test-5030-miner-page.js

  #5030. The Miner page gave the rare seams "1, and a chance of one more",
  said no trader offers the rare seam quests, and called smelting anybody's
  work. The server hands 1 ore and no extra at a rare place (giveRare in
  game/gamemode/custom-quests.ts), the trader panel offers all four miner
  quests at their appointed specialists (LEGACY_OFFER_REF), and an ingot is
  a novice Platewright row (KEPT_SMELT in game/gamemode/crafting.ts).

    A  the server: giveRare keeps one ore, the four miner quests have their
       specialists, and the kept smelt is the Platewright's;
    B  the Miner page's rare rows say 1, with no extra;
    C  it names the specialists that offer the four quests, as
       merchant-legacy-offers.md does, and no longer says none does;
    D  its smelting line says smith work, not anybody's.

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
const give = (/function giveRare\([\s\S]*?\n    \}/.exec(cq) || [''])[0];
yes('A  giveRare keeps one ore of the seam, the flawless gem on the roll (#4674), and nothing else',
  /keep\(actor, b, \[\{item: flawless \|\| seam\.ore, count: 1\}\]/.test(give) && !/extra/i.test(give));
const refs = {};
((/var LEGACY_OFFER_REF = \{([\s\S]*?)\};/.exec(cq) || [])[1] || '').replace(/(\w+):'([^']+)'/g, (_, k, v) => { refs[k] = v; });
yes('A  the ebony, stalhrim and heart stone quests share one specialist, and the gem quest has its own',
  refs.ebony && refs.ebony === refs.stalhrim && refs.ebony === refs.heartstone && refs.gem && refs.gem !== refs.ebony, JSON.stringify(refs));
const kept = read('game/gamemode/crafting.ts');
yes('A  the kept smelt is novice Platewright work', /"name":"Dwarven Metal Ingot"[^}]*"half":"Platewright"[^}]*"rank":"novice"/.test(kept));

// B: the rare rows.
const miner = read('docs/systems/classes/miner.md');
const rare = ['Ebony', 'Stalhrim', 'Heart stone'];
rare.forEach((ore) => {
  yes('B  ' + ore + ' gives 1, with no extra', miner.includes('| ' + ore + ' | Master | One place | 1, with no extra |'));
});
['Amethyst', 'Diamond', 'Emerald', 'Garnet', 'Ruby', 'Sapphire'].forEach((ore) => {
  yes('B  ' + ore + ' gives 1, with no extra, flawless one swing in five (#4674, #9760)',
    miner.includes('| ' + ore + ' | Master | One place | 1, with no extra; flawless one swing in five |'));
});
yes('B  and the page says a rare place gives no extra', /A swing at a rare seam's one place gives 1 and never an extra\./.test(flat(miner)));

// C: who offers the quests.
const offers = read('docs/systems/merchant-legacy-offers.md');
const row = (name) => (new RegExp('^\\| ' + name + ' \\| ([^|]+) \\| `([^`]+)` \\|$', 'm').exec(offers) || []).slice(1).map((s) => s.trim());
const smith = row('Ebony'), ench = row('Chosen gem');
yes('C  merchant-legacy-offers.md names the same references (' + smith.join(', ') + '; ' + ench.join(', ') + ')',
  smith[1] === refs.ebony && row('Stalhrim')[1] === refs.stalhrim && row('Heart stone')[1] === refs.heartstone && ench[1] === refs.gem);
const fm = flat(miner);
yes('C  the Miner page names the ' + smith[0] + ' for ebony, stalhrim and heart stone and the ' + ench[0] + ' for the gem',
  fm.includes('the ' + smith[0] + ' offers the ebony, stalhrim and heart stone quests, and the ' + ench[0] + ' offers the gem quest') &&
  fm.includes('[appointed specialists](../merchant-legacy-offers.md)'));
yes('C  and says the trader panel offers all four, as the quests page does',
  fm.includes('trader panel offers all four miner quests') && /The trader panel implements the four miner offers/.test(flat(read('docs/systems/quests.md'))));
yes('C  and no longer says no trader offers them, or that any guild trader does', !/No trader offers the quest/.test(fm) && !/A guild trader gives the scarce quest/.test(fm));

// D: smelting.
yes('D  smelting is smith work, a novice Platewright row', fm.includes('Smelting the ore into an ingot is smith work, not the miner\'s. Each ingot is a novice Platewright row'));
yes('D  and no longer anybody\'s work', !/Smelting the ore into an ingot is anybody's work/.test(fm));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
