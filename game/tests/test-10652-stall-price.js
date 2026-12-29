// test-10652-stall-price.js
//
// #10652. A stall's buy line used to carry only the line and the count, and
// the sale charged whatever the line's price was when Buy was pressed. A
// keeper who changed a 5 gold sword to 9000 just before the press took 9000.
// Now the buy carries the price the buyer was shown, as a short key, and the
// book sells only at that price; one changed since is refused with the new
// price, and nothing comes off the stall.
//
// The book (game/market-stalls.js) is driven directly. The stall page and the
// gamemode block are read for the key going out and coming in; the whole
// panel over a pretend engine is tests/test-3160-market-stalls.js, which
// needs the content build.
//
// Read only.
const path = require('path');
const fs = require('fs');
const REPO_DIR = path.join(__dirname, '..', '..');
const BOOK = require(path.join(REPO_DIR, 'game', 'market-stalls.js'));
const CR = String.fromCharCode(13);
const read = p => fs.readFileSync(path.join(REPO_DIR, p), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function refusal(f) { try { f(); return ''; } catch (e) { return String(e && e.message || e); } }

const SWORD = 0x00012EB7, INGOT = 0x0005ACE4;
const T = BOOK.checkTable([{ id: 'whiterun-1', hold: 'whiterun', place: 'Whiterun market', world: '3c:Skyrim.esm', pos: [0, 0, 0], reach: 200 }]);
const KEEPER = { actor: 0xff000303, profile: 303 };
const s = BOOK.emptyState();
BOOK.claim(s, T['whiterun-1'], KEEPER, 1000, 'The Steward');
const n = BOOK.lay(s, 'whiterun-1', KEEPER, { baseId: SWORD, count: 3 }, { gold: 5 });
const view = () => BOOK.stallView({ stall: T['whiterun-1'], state: s, viewer: { actor: 0xff000404, profile: 404 },
  keeperHere: true, itemName: () => 'Iron Sword', now: 2000 }).lines[0];

const shown = view();
yes('the wares carry each line\'s price key beside its words (' + shown.key + ', ' + shown.words + ')', shown.key === 'g5' && shown.words === '5 gold');
yes('the panel\'s buy reads the key it was shown', BOOK.parse(['/stall', 'buy', String(n), '1', shown.key]).seen === 'g5');
yes('  and a buy without one is not read', !!BOOK.parse(['/stall', 'buy', String(n), '1']).why);

BOOK.setPrice(s, 'whiterun-1', KEEPER, n, { gold: 9000 });
let why = refusal(() => BOOK.sell(s, 'whiterun-1', n, 1, shown.key));
yes('a buy at 5 gold after the keeper set 9000 is refused with the new price (' + why + ')', /price is 9000 gold now/.test(why));
yes('  and nothing comes off the stall', s.stalls['whiterun-1'].lines[0].count === 3);

BOOK.setPrice(s, 'whiterun-1', KEEPER, n, { goods: { base: INGOT, count: 2, name: 'Iron Ingot' } });
why = refusal(() => BOOK.sell(s, 'whiterun-1', n, 1, 'g9000'));
yes('a switch to a goods price is refused too (' + why + ')', /price is 2 Iron Ingot now/.test(why));

const now = view();
const sale = BOOK.sell(s, 'whiterun-1', n, 2, now.key);
yes('at the price shown now (' + now.key + ') the sale goes through, for that price', now.key === INGOT.toString(16) + 'x2' &&
  sale.piece.count === 2 && sale.cost.goods && sale.cost.goods.count === 4 && s.stalls['whiterun-1'].lines[0].count === 1);

const page = read('game/ui/thornswood-stall.js');
yes('the stall page sends the price key of the line it shows with every buy',
  /net\('\/stall buy ' \+ n \+ ' ' \+ \(num\(field\(ID \+ '-buy-' \+ n\)\) \|\| '1'\) \+ ' ' \+ shownLine\.key\)/.test(page) &&
  !/net\('\/stall buy ' \+ n \+ ' ' \+ \(num\(field\(ID \+ '-buy-' \+ n\)\) \|\| '1'\)\);/.test(page));
const gm = read('game/gamemode.js');
const buyAt = gm.indexOf('  function buy(w, actorId) {');
const buyFn = buyAt < 0 ? '' : gm.slice(buyAt, gm.indexOf('\n  }\n', buyAt));
yes('the gamemode checks the key on the look and again on the sale itself',
  (buyFn.match(/BOOK\.sell\(.*?, w\.line, w\.count, w\.seen\)/g) || []).length === 2 && !/w\.count\)/.test(buyFn));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
