'use strict';
/*
  test-scenario-4906-tool-wear.js

  Scenario: systems/classes.md, Tools

  #4906. A tool's 50 uses were counted on the character, one count per kind
  of tool, and the tool carried nothing: a pick with one use left, handed to
  another miner, started again at 50 for them, and a new pick bought after a
  worn one was lost broke after the uses the old one had left. The count is
  on the tool now, on the end of its name. The WHOLE of game/gamemode.js over
  the stand-in server (tests/stand-in-server.js); each use is the gamemode's
  own wearTool, the one every seam, block, plot, pole and bench calls.

  Brenna and Ulf are Miners in Windhelm. Brenna carries a pickaxe.

    A  Brenna's pick takes 40 uses: it reads "Pickaxe (10 uses left)" in her
       pack, and nothing about it is kept on her.
    B  A second pick handed to her does not stack onto the worn one, and
       the next use comes off the worn one: the whole one stays whole.
    C  She trades the worn pick to Ulf. It reaches him with its count, and
       breaks after the uses it had left, not 50.
    D  Her whole pick, the one a person buys after losing a worn one, starts
       at 50: its first use leaves 49.
    E  A pick she is holding is renamed in her equipment record in the same
       step, so her game still finds it in her hands.
    F  A name can claim no more than a whole tool: "(999 uses left)" reads as
       50.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-4906-tool-wear.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const w = standIn.world({ name: '4906-tool-wear' });
const WINDHELM = '3c:Skyrim.esm';
const IRON_SEAM = '10dcc9:Skyrim.esm';
const PICKAXE = 'e3c16:Skyrim.esm';
w.record(IRON_SEAM, 'ACTI');
const id = w.idOf;
const STREET = [130000, -9000, 9000];
function at(dx, dy) { return [STREET[0] + dx, STREET[1] + dy, STREET[2]]; }
// A fresh iron seam for each spell of mining, so none is worked out under it.
let seams = 0;
function seam() { seams++; return w.ref(0xff2049c0 + seams, { base: IRON_SEAM, cell: WINDHELM, pos: at(0, seams * 2) }); }

const BRENNA = w.person(0xff004906, { profileId: 4906, name: 'Brenna', prof: 'smith', cls: 'miner', cell: WINDHELM, pos: at(40, 40),
  inventory: { entries: [{ baseId: 0xf, count: 40 }, { baseId: id(PICKAXE), count: 1 }] } });
const ULF = w.person(0xff004907, { profileId: 4907, name: 'Ulf', prof: 'smith', cls: 'miner', cell: WINDHELM, pos: at(20, 20),
  inventory: { entries: [{ baseId: 0xf, count: 40 }] } });
[BRENNA, ULF].forEach(function (a) {
  const c = w.row(a).thornswoodCharacter; c.ranks[c.cls] = 'novice';
  w.row(a).thornswoodNeeds = { food: 80, drink: 90, rest: 90, temp: 50, at: w.now() };
});

yes('the whole gamemode boots', w.boot());
if (!w.loaded()) { t.done(w); }
[BRENNA, ULF].forEach(w.arrive);
w.run(30000);

function picks(a) {
  return (w.row(a).inventory.entries || []).filter(function (e) { return e.baseId === id(PICKAXE) && e.count > 0; })
    .map(function (e) { return (e.name || 'Pickaxe') + ' x' + e.count; }).sort();
}
function heardSince(a, n) { return w.heard(a).slice(n); }
/*
  n strikes at a fresh seam, the way a person mines: a press puts the pick
  up, a strike lands 900 ms later and one every 3400 ms after it (the swing
  and the landing), and a second press puts it down. Answers what they heard.
*/
function use(a, n) {
  const was = w.heard(a).length;
  const s = seam();
  w.activate(s, a);
  w.run(900 + 3400 * (n - 1) + 300);
  w.activate(s, a);
  w.run(5000);
  return heardSince(a, was);
}
function said(lines, re) { return lines.filter(function (l) { return re.test(l); }); }

// ------------------------------------------------- A. the count is the pick's --
const toolsWas = JSON.stringify(w.prop(BRENNA, 'thornswoodTools') || null);
const warned = said(use(BRENNA, 10).concat(use(BRENNA, 10), use(BRENNA, 10), use(BRENNA, 10)), /worn thin/);
yes('A1 forty uses leave her pick reading 10 uses left (' + picks(BRENNA).join(', ') + ')',
  picks(BRENNA).join() === 'Pickaxe (10 uses left) x1');
yes('A2 she was told it is worn thin once, at 15 left (' + warned.join(' | ') + ')', warned.length === 1);
yes('A3 nothing about the wear is written on her (' + toolsWas + ' -> ' + JSON.stringify(w.prop(BRENNA, 'thornswoodTools') || null) + ')',
  JSON.stringify(w.prop(BRENNA, 'thornswoodTools') || null) === toolsWas);

// ------------------------------------------- B. a whole pick beside a worn one --
const minted = (w.box().__thornswoodMinted || {})['tool wear'];
yes('B1 a worn pick is not the plain item to the gamemode\'s readers (addItem, takeItem, merchants), a whole one is',
  typeof minted === 'function' && minted({ baseId: id(PICKAXE), count: 1, name: 'Pickaxe (10 uses left)' }) === true &&
  minted({ baseId: id(PICKAXE), count: 1 }) === false && minted({ baseId: 0xf, count: 1, name: 'Gold (10 uses left)' }) === false);
w.give(BRENNA, id(PICKAXE), 1);
yes('B1 a second pick handed to her lands as a whole one beside the worn one (' + picks(BRENNA).join(', ') + ')',
  picks(BRENNA).join() === ['Pickaxe (10 uses left) x1', 'Pickaxe x1'].join());
use(BRENNA, 1);
yes('B2 the next use comes off the worn one, and the whole one stays whole (' + picks(BRENNA).join(', ') + ')',
  picks(BRENNA).join() === ['Pickaxe (9 uses left) x1', 'Pickaxe x1'].join());

// ------------------------------------------- C. the worn pick changes hands --
function say(actor, line) { w.say(actor, line); w.run(300); }
function view(actor) { return w.prop(actor, 'thornswoodTrade') || {}; }
say(BRENNA, '/trade ' + ULF.toString(16));
say(ULF, '/yes');
const worn = (view(BRENNA).pack || []).find(function (e) { return e.id === PICKAXE && /\(9 uses left\)/.test(e.n || ''); });
yes('C1 the trade window shows her worn pick with its count (' + (worn ? worn.n : 'none') + ')', !!worn);
say(BRENNA, '/trade add #' + (worn ? worn.p : 0) + ' 1');
say(BRENNA, '/trade agree ' + view(BRENNA).offerVersion);
say(ULF, '/trade agree ' + view(ULF).offerVersion);
yes('C2 Ulf has the worn pick, count and all, and she kept the whole one (' + picks(ULF).join(', ') + ' / ' + picks(BRENNA).join(', ') + ')',
  picks(ULF).join() === 'Pickaxe (9 uses left) x1' && picks(BRENNA).join() === 'Pickaxe x1');
const ulfSaid = said(use(ULF, 8), /worn thin|breaks/);
yes('C3 eight uses later it is at its last (' + picks(ULF).join(', ') + ')',
  picks(ULF).join() === 'Pickaxe (1 use left) x1' && ulfSaid.length === 0);
const broke = said(use(ULF, 1), /breaks/);
yes('C4 and the ninth breaks it, nine uses after it reached him, not fifty (' + broke.join(' | ') + ')',
  picks(ULF).length === 0 && broke.length === 1 && /breaks/.test(broke[0]));

// ---------------------------------------------------- D. a new pick is whole --
use(BRENNA, 1);
yes('D1 her whole pick starts at 50: one use leaves 49 (' + picks(BRENNA).join(', ') + ')',
  picks(BRENNA).join() === 'Pickaxe (49 uses left) x1');

// ------------------------------------------------------ E. the pick in hand --
w.row(BRENNA).equipment = { inv: { entries: [{ baseId: id(PICKAXE), count: 1, worn: true, name: 'Pickaxe (49 uses left)' }] } };
use(BRENNA, 1);
const inHand = (w.row(BRENNA).equipment.inv.entries || [])[0] || {};
yes('E1 the pick in her hands is renamed in her equipment record with it (' + inHand.name + ')',
  picks(BRENNA).join() === 'Pickaxe (48 uses left) x1' && inHand.name === 'Pickaxe (48 uses left)' && inHand.worn === true);

// ------------------------------------------------ F. a name claims no more --
w.row(ULF).inventory.entries.push({ baseId: id(PICKAXE), count: 1, name: 'Pickaxe (999 uses left)' });
use(ULF, 1);
yes('F1 a pick whose name claims 999 uses reads as a whole one: 49 left after a use (' + picks(ULF).join(', ') + ')',
  picks(ULF).join() === 'Pickaxe (49 uses left) x1');

yes('Z no handler or timer threw', w.threw.length === 0 && w.faults.length === 0);
t.done(w);
