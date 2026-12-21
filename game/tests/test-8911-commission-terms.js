// test-8911-commission-terms.js
//
// #8911: on the guild trader's panel every commission's terms line read like
// "Deliver 2 Glass Shield; 2 Iron Arrow. Payment 120 gold.": a count before
// each good's singular record name, with a variant in brackets, under a work
// line that already names the same goods in plain English. The terms line
// now says only what is paid and where the work goes, and the one
// hand-written line that did not name its goods exactly now does.
//
// Checks:
//   1. A commission's terms line names no good: it holds the payment, the
//      return and the rest, and the work line under it names the goods.
//   2. With no staff reward set, the terms say so and still name no good.
//   3. Every commission's work line names each good it asks for, by its
//      count in words (or "a"/"an" for one): the line is the only place
//      the panel names them now.
//   4. The three hand-written Whiterun lines that did not give every count
//      now do, and each is pinned again: the Smith's ebony seam account
//      ("an ebony and silver parcel ... with a spare pick": four Ebony Ore,
//      four Silver Ore and a Pickaxe), the Carpenter's outfitter reserve
//      ("a full bundle of ebony arrows": twenty-four) and the Smith's glass
//      defence ("and matching glass helmet": a matching glass helmet).
//      Since #9572 the first two are re-issued under new ids (the Smith's
//      names the Woodcutter as the class its firewood rests on, and the
//      Woodworker is the Carpenter), so they are checked under those.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
const ranked = require(path.join(root, 'game/data/merchant-ranked-quests.json')).quests;
const activation = require(path.join(root, 'game/data/merchant-quest-activation.json')).commissions;
const { publication } = require(path.join(root, 'game/merchant-commissions.js'));
const hash = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (error) { failed++; console.log('FAIL ' + name + '\n  ' + error.message); }
}

function panel(quests) {
  const nodes = new Map();
  const node = () => ({ style: {}, querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, node()); return nodes.get(selector);
  }, querySelectorAll: () => [], appendChild() {} });
  const ui = { document: { head: node(), body: node(), createElement: node, addEventListener() {} },
    window: { skyrimPlatform: { sendMessage() {} } } };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'game/ui/thornswood-merchant.js'), 'utf8'), ui);
  ui.window.thornswoodMerchant.setData({ trader: 'Adrianne', place: 'Whiterun', purse: 500, quests });
  return nodes.get('#ts-merchant-body').innerHTML;
}
const glass = {
  id: 'q-whiterun-smith-glass-defence', name: 'Expert: Glass defence', kind: 'commission', who: 'Smith',
  check: 'The Smith needs a glass shield and matching glass helmet. Bring both pieces for the defence set. ',
  locations: 'Whiterun; return to this Smith.', exactMerchant: true, state: 'available', hours: 6, count: 1,
  item: 'Glass Shield', gold: 120, goods: [{ count: 1, name: 'Glass Shield' }, { count: 1, name: 'Glass Helmet' }],
  quoteToken: null, quotedUnit: null, token: null, waiting: false, waitMinutes: 0, canTake: true,
  canReturn: false, canAbandon: false };

check('1. a commission\'s terms name the payment and not the goods', () => {
  const html = panel([glass]);
  assert.match(html, /<p>Payment 120 gold\. Return to this specialist\. This work rests for 6 hours after the trade settles\.<\/p>/);
  assert.doesNotMatch(html, /Deliver|1 Glass Shield|Glass Shield;/);
  assert.match(html, /<p>The Smith needs a glass shield and matching glass helmet\./);
});

check('2. with no reward set, the terms say so and still name no good', () => {
  const html = panel([Object.assign({}, glass, { gold: null, state: 'unavailable' })]);
  assert.match(html, /<p>No submitted payment is available\. Return to this specialist\./);
  assert.doesNotMatch(html, /Deliver|1 Glass Shield/);
});

const ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const inWords = (n) => n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? '-' + ones[n % 10] : '');
check('3. every commission\'s work line gives each good\'s count in words', () => {
  assert.equal(ranked.length, 242);   // 232, and the Joiner's ten furniture jobs (#9572)
  const short = [];
  for (const row of ranked) {
    const text = row.text.toLowerCase();
    let at = 0;
    for (const good of row.goods) {
      const said = good.count === 1 ? [' a ', ' an ', ' one '] : [' ' + inWords(good.count) + ' '];
      const next = Math.min(...said.map((w) => { const i = text.indexOf(w, at); return i < 0 ? Infinity : i; }));
      if (next === Infinity) { short.push(row.id + ' (' + good.count + ' of ' + good.item + ')'); break; }
      at = next + 1;
    }
  }
  assert.deepEqual(short, []);
});

check('4. the three hand-written lines give every count and are pinned again', () => {
  const row = ranked.find((r) => r.id === 'q-whiterun-smith-ebony-seam-hafted-account');
  assert.ok(row);
  assert.deepEqual(row.goods.map((g) => [g.item, g.count]),
    [['5acdc:Skyrim.esm', 4], ['5acdf:Skyrim.esm', 4], ['e3c16:Skyrim.esm', 1]]);
  assert.equal(row.text, 'The Smith needs four Ebony Ore, four Silver Ore and a spare Pickaxe for the next furnace run and the mine. Bring the complete parcel.');
  assert.match(ranked.find((r) => r.id === 'q-whiterun-carpenter-outfitter-reserve').text,
    /needs a master fishing pole and twenty-four ebony arrows for/);
  assert.match(ranked.find((r) => r.id === 'q-whiterun-smith-glass-defence').text,
    /needs a glass shield and a matching glass helmet\./);
  for (const id of ['q-whiterun-smith-ebony-seam-hafted-account', 'q-whiterun-carpenter-outfitter-reserve', 'q-whiterun-smith-glass-defence']) {
    const pinned = ranked.find((r) => r.id === id);
    assert.equal(activation.find((p) => p.id === id).sha256, hash(pinned), id);
    assert.equal(publication[id], hash(pinned), id);
  }
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
