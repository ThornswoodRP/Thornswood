'use strict';
/*
  test-4497-quest-traders.js

      node tests/test-4497-quest-traders.js

  #4497. The custom quests page said a trader of the hold's guild gives the
  older quests, so anyone could ask any trader there. Each older scarce and
  scene quest has one appointed trader, and another trader offers nothing.
  The page now names that trader on every row.

    A  the server: custom-quests.ts binds each scarce and kill quest to one
       reference, and that reference is the one the appointed-specialists
       page gives for it;
    B  the quests page names, on each row, the trader the appointed-
       specialists page or the retrieval page gives for it;
    C  the page says each has one trader and that no other offers it, and
       links both pages; it no longer reads as if any guild trader would do.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

function rows(md, head) {
  const out = [];
  let on = false;
  md.split('\n').forEach((l) => {
    if (l.indexOf(head) === 0) { on = true; return; }
    if (!on) return;
    if (!l.startsWith('|')) { on = false; return; }
    if (l.startsWith('| ---')) return;
    out.push(l.split('|').slice(1, -1).map((c) => c.trim()));
  });
  return out;
}
const tick = (s) => s.replace(/`/g, '');

// What each quest is called on each page, by its id in custom-quests.ts.
const ids = {
  'The ebony': ['ebony', 'Ebony'], 'A gem': ['gem', 'Chosen gem'], 'The stalhrim': ['stalhrim', 'Stalhrim'],
  'The heart stone': ['heartstone', 'Heart stone'], 'The longfin': ['longfin', 'Longfin'],
  'The pearl bed': ['pearl', 'Pearl bed'], 'The crimson': ['crimson', 'Crimson'],
  'The mammoth ground': ['mammoth', 'Mammoth ground'], 'The orchard': ['orchard', 'Orchard'],
  'The geode': ['geode', 'Geode'],
  'A wolf': ['wolf', 'White River Watch wolf'], 'A sabre cat': ['sabre', 'Lost Knife sabre cat'],
  'The camp': ['camp', 'Halted Stream bandits'], 'A bear': ['bear', 'Pinepeak bear'],
  'The barrow': ['barrow', 'Bleak Falls draugr'], 'A giant': ['giant', 'Guldun Rock giants']
};
const retrievals = { 'The satchel': 'Satchel', 'The ledger': 'Ledger', 'The signet': 'Signet', 'The locket': 'Locket',
  'The case': 'Case', 'The dispatch': 'Dispatch', 'The seal': 'Seal' };

// A: the server binds each to the reference the appointed page gives.
const q = read('game/gamemode/custom-quests.ts');
const refs = {};
const m = /var LEGACY_OFFER_REF = \{([\s\S]*?)\};/.exec(q);
(m ? m[1] : '').replace(/(\w+):'([^']+)'/g, (_, id, ref) => { refs[id] = ref; });
const legacy = read('docs/systems/merchant-legacy-offers.md');
const appointed = {};
rows(legacy, '| Original work |').concat(rows(legacy, '| Scarce work |')).forEach((r) => { appointed[r[0]] = { who: r[1], ref: tick(r[2]) }; });
yes('A  custom-quests.ts binds 16 scarce and kill quests to one reference each', Object.keys(refs).length === 16);
for (const name of Object.keys(ids)) {
  const [id, label] = ids[name];
  const a = appointed[label];
  yes('A  ' + name + ': the server\'s reference is the appointed page\'s (' + (a ? a.who : '?') + ')', !!a && refs[id] === a.ref,
    'server ' + refs[id] + ', page ' + (a && a.ref));
}

// B: the quests page names the trader on every row.
const page = read('docs/systems/quests.md');
const scarce = rows(page, '| Quest | Who | Ask | The place holds | Cooldown | Trader |');
const scene = rows(page, '| Quest | What the server checks | Gold | Cooldown | Trader |');
yes('B  the scarce table has a Trader column, ten rows', scarce.length === 10 && scarce.every((r) => r.length === 6));
yes('B  the scene table has a Trader column, thirteen rows', scene.length === 13 && scene.every((r) => r.length === 5));
const rw = {};
rows(read('docs/systems/merchant-retrieval-work.md'), '| Work | Offering specialist |').forEach((r) => { rw[r[0]] = { who: r[1], back: r[3] }; });
scarce.concat(scene).forEach((r) => {
  const name = r[0], cell = r[r.length - 1];
  if (ids[name]) {
    const a = appointed[ids[name][1]];
    yes('B  ' + name + ' names ' + (a && a.who), !!a && cell === a.who, 'page says ' + cell);
  } else if (retrievals[name]) {
    const w = rw[retrievals[name]];
    const want = w && (w.back === 'Same' ? w.who : w.who + ', handed to the ' + w.back);
    yes('B  ' + name + ' names ' + want, !!w && cell === want, 'page says ' + cell);
  } else {
    yes('B  ' + name + ' is a quest this test knows', false);
  }
});

// C: the prose.
const text = flat(page);
yes('C  the page says each scarce and scene quest has one trader and no other offers it',
  /Each scarce and scene quest in the tables below has one trader, named in its Trader column, and no other trader offers it, not one of the same trade and not another in the same hold\./.test(text));
yes('C  and that a supply quest comes from any trader who buys the goods', /A supply quest comes from any trader who buys the goods\./.test(text));
yes('C  and links the appointed-specialists and retrieval pages',
  /\[Appointed specialists for original work\]\(merchant-legacy-offers\.md\) and \[Merchant retrieval work\]\(merchant-retrieval-work\.md\) give each one's exact reference\./.test(text));
yes('C  the old line that left it at any guild trader is gone',
  !/gives them\. Staff do not\. The traders are the actors/.test(text));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
