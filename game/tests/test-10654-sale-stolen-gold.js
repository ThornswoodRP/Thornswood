// test-10654-sale-stolen-gold.js
//
// #10654. A sale to the Trading Company pays the seller their share in gold.
// It used to add the share onto the seller's first gold stack by rebuilding
// that stack as a bare form and count, which dropped everything else on it,
// the mark that says whose stolen coin it is (owner, which the engine stacks
// apart, #9080) among them. The share is plain coin now, put down the way a
// trade puts any piece down: onto a plain gold stack, or a stack of its own.
//
// Driven out of the real trade block in game/gamemode.js over the stand-in
// engine, whose packs keep the fields the fork's Inventory::Entry keeps,
// owner included.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const observedOfferVersion = require('../../tests/fixtures/trade-version');
const standInEngine = require('../../tests/stand-in-engine');
const gm = fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
const a = gm.indexOf('// ==== thornswood trade ===='), b = gm.indexOf('// ==== end thornswood trade ====');
yes('the trade block is in the gamemode', a >= 0 && b > a);
if (a >= 0 && b > a) {
  const TRADE = gm.slice(a, b + '// ==== end thornswood trade ===='.length);
  const FIELDS = ['baseId', 'count', 'health', 'enchantmentId', 'maxCharge', 'removeEnchantmentOnUnequip', 'chargePercent',
    'name', 'soul', 'poisonId', 'poisonCount', 'worn', 'wornLeft', 'owner'];
  const keep = inv => ({ entries: (inv.entries || []).map(e => {
    const o = {}; FIELDS.forEach(f => { if (e[f] !== undefined && e[f] !== null) { o[f] = e[f]; } }); return o; }) });
  const SHOP = 0x1a69b, SWORD = 0x12eb7, GOLD = 15;
  const SELLER = 0xff000001, WORKER = 0xff000002;

  // One sale of a sword for 100 gold; the stand-in cuts are 10 to the worker,
  // 10 gone and 80 to the seller, as the company's terms do at that price.
  function sell(sellerGold, price) {
    const store = {}, g = {};
    g.__thornswoodProperty = { inCompany: pid => pid === 2,
      saleCuts: p => { const c = p >= 10 ? Math.floor(p / 10) : 0; return { price: p, worker: c, gone: c, seller: p - 2 * c }; } };
    const mp = standInEngine({
      get: (id, p) => p === 'onlinePlayers' ? Object.keys(store).map(Number)
        : p === 'inventory' ? JSON.parse(JSON.stringify(keep(store[id].inventory))) : (store[id] || {})[p],
      set: (id, p, v) => { if (p === 'inventory') { store[id].inventory = keep(JSON.parse(JSON.stringify(v))); } else { store[id][p] = v; } },
      setInventoriesTogether: (x, px, y, py) => { mp.set(x, 'inventory', px); mp.set(y, 'inventory', py); return true; },
      makeProperty: () => {},
      lookupEspmRecordById: id => ({ record: { type: id === GOLD ? 'MISC' : 'WEAP', editorId: id === GOLD ? 'Gold' : 'IronSword', fields: [] } })
    });
    new Function('require', 'globalThis', 'mp', 'console', 'setInterval', 'clearInterval', 'guard', 'say', 'notify',
      require('../../tests/fixtures/ordinary-quest-items') + require('../../tests/fixtures/form-desc-helpers') + TRADE)(
      require, g, mp, { log: () => {} }, () => 1, () => {}, (n, f) => f, () => {}, () => {});
    const T = g.__thornswoodTrade;
    store[SELLER] = { worldOrCellDesc: 'town:X.esm', pos: [0, 0, 0], profileId: 1,
      inventory: { entries: sellerGold.concat([{ baseId: SWORD, count: 1 }]) } };
    store[WORKER] = { worldOrCellDesc: 'town:X.esm', pos: [0, 0, 0], profileId: 2, inventory: { entries: [{ baseId: GOLD, count: 500 }] } };
    T.begin(SELLER, WORKER);
    T.sale(WORKER);
    T.add(SELLER, SWORD.toString(16), 1);
    T.gold(WORKER, price);
    T.confirm(SELLER, observedOfferVersion(T, SELLER));
    const said = T.confirm(WORKER, observedOfferVersion(T, WORKER));
    return { said, open: !!T.tradeOf(SELLER), gold: store[SELLER].inventory.entries.filter(e => e.baseId === GOLD),
      sword: store[SELLER].inventory.entries.some(e => e.baseId === SWORD) };
  }
  const show = x => JSON.stringify(x);

  let r = sell([{ baseId: GOLD, count: 40, owner: SHOP }], 100);
  yes('the sale goes through and the sword leaves the seller (' + show(r.said) + ')', r.said === '' && !r.open && !r.sword);
  yes('stolen gold keeps its mark, and the share is a plain stack beside it (' + show(r.gold) + ')',
    show(r.gold) === show([{ baseId: GOLD, count: 40, owner: SHOP }, { baseId: GOLD, count: 80 }]));

  r = sell([{ baseId: GOLD, count: 40, owner: SHOP }, { baseId: GOLD, count: 7 }], 100);
  yes('with plain gold too, the share goes onto the plain stack (' + show(r.gold) + ')',
    show(r.gold) === show([{ baseId: GOLD, count: 40, owner: SHOP }, { baseId: GOLD, count: 87 }]));

  r = sell([{ baseId: GOLD, count: 12 }], 100);
  yes('plain gold alone takes the share onto it, as before (' + show(r.gold) + ')', show(r.gold) === show([{ baseId: GOLD, count: 92 }]));

  r = sell([], 100);
  yes('no gold at all gets a stack of the share (' + show(r.gold) + ')', show(r.gold) === show([{ baseId: GOLD, count: 80 }]));

  r = sell([{ baseId: GOLD, count: 40, owner: SHOP }], 0);
  yes('a share of nothing leaves the gold as it was and makes no stack of 0 (' + show(r.gold) + ')',
    show(r.gold) === show([{ baseId: GOLD, count: 40, owner: SHOP }]));
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
