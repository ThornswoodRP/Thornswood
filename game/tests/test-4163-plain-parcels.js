// test-4163-plain-parcels.js
//
// #4163: the 210 generated parcel commissions read "needs 2 Fur Cloak (White)
// and 2 Green Robes": a count before each good's singular record name, with
// a variant in brackets. Their lines are pinned inside each published
// definition, so Patrick's answer (dec_8FzYKRdn6WnvL9dqIZZdpw, 6 Dec 2026)
// was to rewrite them in plain English under new IDs and retire the old IDs.
// The rewritten parcels end in -pack where the old ones ended in -parcel.
// The 34 whose specialist was a person of a world addition the collection
// lost on 20 Dec 2026 (#9569) moved to Skyrim's own people of the same town
// and trade, a new definition, so they are offered again under -goods IDs
// and their -pack IDs are retired the same way.
//
// Checks:
//   1. There are 210 generated parcels, every one under a -pack ID, and no
//      ID that ends in -parcel names one of them any more: not in the
//      definitions, the activation manifest or the published list.
//   2. Every -pack parcel is pinned: its definition hashes to the pin in
//      both the activation manifest and the published list.
//   3. No line or title holds a digit or a bracket.
//   4. Each good in the line opens with "a" or "an" when one is asked for,
//      and with the number in words otherwise, in the order of the goods.
//   5. More than one of a good reads as plural: the good's name ends in s,
//      or it is counted in pairs, sets, suits, bowls, loaves and the like.
//   6. The rest of each line is as it was: who asks, the hold, the purpose
//      and the two closing sentences.
//   7. Two variants of one good are told apart in words: a line never asks
//      for the same words twice.
//   8. The trader's panel shows work held under a retired ID as retired:
//      the server's line that it is no longer offered, no payment, no
//      Turn in, and Leave work. (game/tests/test-merchant-commissions.js
//      leaves it through the trader and checks nothing is paid or taken.)
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const root = path.join(__dirname, '..', '..');
const ranked = require(path.join(root, 'game/data/merchant-ranked-quests.json')).quests;
const activation = require(path.join(root, 'game/data/merchant-quest-activation.json')).commissions;
const { publication } = require(path.join(root, 'game/merchant-commissions.js'));
const hash = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log('PASS  ' + name); }
  catch (error) { failed++; console.log('FAIL  ' + name + '\n      ' + error.message); }
}

const LINE = /^The (Smith|Woodworker|Tailor|Enchanter|Cook|Alchemist) in ((?:the )?[A-Z][a-z]+) needs (.+) for ([a-z -]+) supplies\. Bring the complete parcel back to this specialist\. Existing or traded goods qualify\.$/;
const packs = ranked.filter((row) => /-(?:pack|goods)$/.test(row.id));
const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function inWords(n) { return n < 20 ? words[n] : tens[Math.floor(n / 10)] + (n % 10 ? '-' + words[n % 10] : ''); }
const COUNTED = /^(?:a|an|[a-z]+(?:-[a-z]+)?) /;
const MEASURES = ['pairs', 'sets', 'suits', 'bowls', 'loaves', 'plates', 'portions', 'pieces', 'clumps', 'sprigs', 'tufts', 'clusters'];
// The goods, in order: each part opens with its count, and a name never
// does, so a split before " and " or ", " followed by a count word is safe
// even for a dish called Cabbage and Tomato Soup.
function goodsOf(row) {
  const line = LINE.exec(row.text);
  assert.ok(line, row.id + ' keeps the shape of its line: ' + row.text);
  const counts = 'a|an|' + words.slice(2).join('|') + '|' + tens.slice(2).join('|');
  return line[3].split(new RegExp('(?:, | and )(?=(?:' + counts + ')(?:-[a-z]+)? )'));
}

check('1. 210 generated parcels, all under -pack or -goods IDs, and no retired ID names one any more', () => {
  assert.equal(packs.length, 210);
  assert.equal(ranked.filter((row) => LINE.test(row.text)).length, 210, 'every generated line is a -pack parcel');
  for (const row of packs) {
    const base = row.id.replace(/-(?:pack|goods)$/, '');
    for (const old of [base + '-parcel'].concat(row.id.endsWith('-goods') ? [base + '-pack'] : [])) {
      assert.ok(!ranked.some((other) => other.id === old), old + ' is retired from the definitions');
      assert.ok(!activation.some((pin) => pin.id === old), old + ' is off the activation manifest');
      assert.ok(!Object.prototype.hasOwnProperty.call(publication, old), old + ' is off the published list');
    }
  }
});

check('2. every -pack parcel is pinned in the activation manifest and the published list', () => {
  for (const row of packs) {
    const pin = activation.find((entry) => entry.id === row.id);
    assert.ok(pin, row.id + ' is activated');
    assert.equal(pin.sha256, hash(row), row.id + ' hashes to its activation pin');
    assert.equal(publication[row.id], pin.sha256, row.id + ' is published under the same pin');
  }
});

check('3. no line or title holds a digit or a bracket', () => {
  for (const row of packs) {
    assert.doesNotMatch(row.text, /[0-9()[\]]/, row.id + ': ' + row.text);
    assert.doesNotMatch(row.name, /[0-9()[\]]/, row.id + ': ' + row.name);
  }
});

check('4. each good opens with a or an for one, and its number in words for more, in order', () => {
  for (const row of packs) {
    const parts = goodsOf(row);
    assert.equal(parts.length, row.goods.length, row.id + ' names each good once: ' + row.text);
    parts.forEach((part, i) => {
      const count = row.goods[i].count;
      assert.match(part, COUNTED, row.id + ': ' + part);
      if (count === 1) assert.match(part, /^an? /, row.id + ' asks for one with a or an: ' + part);
      else assert.ok(part.startsWith(inWords(count) + ' '), row.id + ' asks for ' + count + ' in words: ' + part);
      if (/^an? /.test(part)) assert.equal(/^an /.test(part), /^an [AEIOUaeiou]/.test(part), row.id + ' uses an before a vowel: ' + part);
    });
  }
});

check('5. more than one of a good reads as plural', () => {
  for (const row of packs) {
    goodsOf(row).forEach((part, i) => {
      if (row.goods[i].count === 1) return;
      const rest = part.split(' ').slice(1);
      assert.ok(MEASURES.includes(rest[0]) && rest[1] === 'of' || /s$/.test(rest[rest.length - 1]), row.id + ': ' + part);
    });
  }
});

check('6. who asks, the hold, the purpose and the closing sentences are as they were', () => {
  const holds = new Set(), purposes = new Set();
  for (const row of packs) {
    const line = LINE.exec(row.text);
    assert.equal(line[1], row.merchant.role, row.id + ' names its own trade');
    assert.equal(line[2], row.merchant.hold, row.id + ' names its own hold');
    holds.add(line[2]); purposes.add(line[4]);
  }
  assert.equal(holds.size, 9, 'the nine holds outside Whiterun, whose parcels are hand-written');
  assert.equal(purposes.size, 9, 'the nine purposes');
});

check('7. two variants of one good are told apart in words', () => {
  for (const row of packs) {
    const names = goodsOf(row).map((part) => part.replace(COUNTED, ''));
    assert.equal(new Set(names).size, names.length, row.id + ': ' + row.text);
  }
  const both = packs.find((row) => row.id === 'q-solitude-tailor-master-pack');
  assert.ok(both, 'the Solitude Tailor\'s Master parcel is a -pack parcel');
  assert.match(both.text, /needs three white Fur Cloaks and three snowy sabre Fur Cloaks for/);
  assert.equal(both.name, 'White and Snowy Sabre Fur Cloaks');
});

check('8. the panel shows retired work with Leave work and no payment or Turn in', () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const nodes = new Map();
  const node = () => ({ style: {}, querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, node()); return nodes.get(selector);
  }, querySelectorAll: () => [], appendChild() {} });
  const ui = { document: { head: node(), body: node(), createElement: node, addEventListener() {} },
    window: { skyrimPlatform: { sendMessage() {} } } };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'game/ui/thornswood-merchant.js'), 'utf8'), ui);
  ui.window.thornswoodMerchant.setData({ trader: 'Brenna', place: 'Eastmarch', purse: 250, quests: [{
    id: 'q-windhelm-smith-novice-parcel', name: 'Retired work', kind: 'commission', who: '', state: 'open', retired: true,
    check: 'That work is no longer offered. You can leave it without payment.', locations: 'Leave it with this trader.',
    exactMerchant: true, hours: 6, count: 1, item: 'Fur Boots', gold: null, token: 3, waiting: false, waitMinutes: 0,
    goods: [{ count: 1, name: 'Fur Boots' }, { count: 1, name: 'Stormcloak Officer Bracers' }],
    canTake: false, canReturn: false, canAbandon: true }] });
  const html = nodes.get('#ts-merchant-body').innerHTML;
  assert.match(html, /<strong>Retired work<\/strong>/);
  assert.match(html, /That work is no longer offered\. You can leave it without payment\./);
  assert.match(html, /It is not turned in or paid\./);
  assert.match(html, /Accepted before this work was retired\./);
  assert.doesNotMatch(html, /Payment [0-9]|gold|payment reserved|Deliver/i);
  assert.match(html, /data-action="return" data-token="3" disabled>Turn in work/);
  assert.match(html, /data-action="abandon" data-token="3">Leave work/);
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
