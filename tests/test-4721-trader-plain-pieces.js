'use strict';
/*
  test-4721-trader-plain-pieces.js

      node tests/test-4721-trader-plain-pieces.js

  #4721. A guild trader took the first piece of an item in the pack,
  whatever its condition, quality tier or enchantment, paid the one price
  the book lists for the plain item, and shelved it as it was. A later buyer
  paid the plain price and got whichever piece sat first on the shelf. The
  price book prices a record, the plain piece; everything else an entry
  carries (a name holding its condition or tier, an enchantment, a temper,
  a soul, a poison, being worn) makes it another piece.

  This runs game/merchant-trading.js (createMerchantTrading) over a pack
  and a shelf that keep every entry's extras, the way the engine does:

    P  plainPiece: which entries are the plain piece;
    V  the panel counts only plain pieces to sell and to buy, and says which
       pieces stay in the pack;
    S  selling takes only plain pieces, says which stayed, and refuses with
       a sentence naming them when there are too few plain ones; a worn
       (85%) piece, an enchanted one, a masterwork one and one being worn
       are never taken;
    B  buying hands out only plain pieces, even when a piece that is not
       plain sits first on the shelf;
    (food's days left on its name are the spoilage block's, and leave it
    plain: game/tests/test-scenario-merchant-spoilage.js sells and buys it,
    #8118);
    C  a commission turn-in takes only plain pieces too.

  No game, no files; everything is in memory.
*/
const path = require('path');
const ROOT = path.join(__dirname, '..');
const trading = require(path.join(ROOT, 'game', 'merchant-trading.js'));
const SETTLEMENT = require(path.join(ROOT, 'game', 'merchant-settlement.js'));
const COMMISSIONS = require(path.join(ROOT, 'game', 'merchant-commissions.js'));

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}
const copy = (v) => JSON.parse(JSON.stringify(v));

const GOLD = 15, SWORD = 0x12eb7, ANNA = 10, TRADER = 1;
const WORN = {baseId:SWORD, count:1, name:'Iron Sword (85%)'};
const ENCHANTED = {baseId:SWORD, count:1, enchantmentId:0xff800010, maxCharge:500, chargePercent:100};
const MASTERWORK = {baseId:SWORD, count:1, name:'Iron Sword (Masterwork)'};
const ON_BODY = {baseId:SWORD, count:1, worn:true};

function purses(stock) {
  const states = new Map([[TRADER, {version:1, reference:'1:Skyrim.esm', base:'a:Skyrim.esm', purse:500, stock:stock || [], supply:{}}]]);
  return {
    namespace:'dev:test-4721', callerGuard:true,
    read(id) { return this.prepare(id); },
    prepare(id) { return states.has(id) ? copy(states.get(id)) : null; },
    pendingRecords() { return Array.from(states).filter(([, s]) => s.pending).map(([merchantId, s]) => ({merchantId, reference:s.reference, state:copy(s)})); },
    compareAndCommit(id, rev, next, caller) {
      if ((states.get(id).revision || 0) !== rev || caller && !caller()) return null;
      states.set(id, copy({...next, revision:rev + 1}));
      return copy(states.get(id));
    }
  };
}

// A pack that keeps each entry whole, extras and all, and saves at once.
function world(entries) {
  const pack = {entries:copy(entries)};
  let receipt = 'null';
  const actors = {
    [ANNA]: {pos:[0, 0, 0], cell:'whiterun', profileId:7, isHuman:true},
    [TRADER]: {pos:[100, 0, 0], cell:'whiterun', profileId:0, isHuman:false}
  };
  const local = (id) => id.toString(16);
  return {
    pack,
    actor(id) { return actors[id] ? {desc:local(id) + (actors[id].profileId > 0 ? '' : ':Skyrim.esm'), lifeGeneration:0, runtimeIdentity:'100', isDead:false, isDisabled:false, ...actors[id]} : null; },
    carry(id, baseId) { return pack.entries.filter((e) => e.baseId === baseId).reduce((n, e) => n + e.count, 0); },
    transfer: {
      available() { return true; }, validate() { return true; },
      identity(id) { const a = actors[id]; return a && a.profileId > 0 ? {desc:local(id), profileId:a.profileId} : null; },
      resolve(desc) { return parseInt(desc.split(':')[0], 16); },
      inventory() { return copy(pack); },
      receipt() { return receipt; }, saved() { return receipt; },
      cas(id, expected, was, next, sequence, profile) {
        if (was !== receipt || JSON.stringify(pack) !== JSON.stringify(expected) || profile !== 7) return false;
        pack.entries = copy(next.entries);
        receipt = JSON.stringify({actor:local(id), profile, sequence});
        return true;
      }
    }
  };
}

const prices = {
  quote: (hold, item) => String(item).toLowerCase() === 'iron sword' ? {buy:20, sell:30} : {buy:null, sell:null},
  catalog: () => [{name:'Iron Sword', buy:20, sell:30}]
};
const resolve = (name) => String(name).toLowerCase() === 'iron sword' ? {name:'Iron Sword', baseId:SWORD} : null;
const places = {'1:Skyrim.esm': {name:'Eorlund', locationName:'Whiterun', hold:'Whiterun', bookHold:'whiterun'}};

function service(entries, stock, extra) {
  const w = world(entries), p = purses(stock);
  const api = trading.createMerchantTrading(Object.assign({purses:p, prices, transfer:w.transfer, world:w, places, resolve,
    isTrader:(id) => id === TRADER, now:() => 1700000000000}, extra || {}));
  api.command({actorId:ANNA, profileId:7, parts:['/merchant', '1']});
  return {api, w, p,
    trade(verb, count) { return api.command({actorId:ANNA, profileId:7, parts:['/merchant', verb, String(count), 'Iron', 'Sword']}); },
    view() { return api.command({actorId:ANNA, profileId:7, parts:['/merchant', '1']}).view; },
    swords() { return w.pack.entries.filter((e) => e.baseId === SWORD); },
    gold() { return w.pack.entries.filter((e) => e.baseId === GOLD).reduce((n, e) => n + e.count, 0); }
  };
}
const has = (list, entry) => list.some((e) => JSON.stringify(e) === JSON.stringify(entry));

// ---- P  which entries are the plain piece
yes('P  a bare entry is plain', SETTLEMENT.plainPiece({baseId:SWORD, count:3}));
yes('P  an entry taken off after being worn is plain', SETTLEMENT.plainPiece({baseId:SWORD, count:1, worn:false, wornLeft:false}));
yes('P  a worn (85%) piece is not', !SETTLEMENT.plainPiece(WORN));
yes('P  a masterwork piece is not', !SETTLEMENT.plainPiece(MASTERWORK));
yes('P  an enchanted piece is not', !SETTLEMENT.plainPiece(ENCHANTED));
yes('P  a tempered piece is not', !SETTLEMENT.plainPiece({baseId:SWORD, count:1, health:1.2}));
yes('P  a piece being worn is not', !SETTLEMENT.plainPiece(ON_BODY));
// Food's days left are the spoilage block's own name, and travel with the
// food onto the shelf (#8118); the block's ownName says which names it wrote.
const ownName = (e) => e.baseId === 0x669a2 && / \((\d{1,3} days? left|salted|smoked)\)$/.test(e.name);
yes('P  food with its days left is plain when the spoilage block wrote the name',
  SETTLEMENT.plainPiece({baseId:0x669a2, count:3, name:'Venison (2 days left)'}, ownName));
yes('P  preserved food is plain the same way', SETTLEMENT.plainPiece({baseId:0x669a2, count:1, name:'Venison (salted)'}, ownName));
yes('P  a name the spoilage block did not write is still another piece',
  !SETTLEMENT.plainPiece(WORN, ownName) && !SETTLEMENT.plainPiece(MASTERWORK, ownName));
yes('P  and food\'s days left with an enchantment beside them is not plain',
  !SETTLEMENT.plainPiece({baseId:0x669a2, count:1, name:'Venison (2 days left)', poisonId:7}, ownName));
yes('P  the trader asks the spoilage block\'s ownName for food\'s names',
  /spoil\.ownName\(entry\)/.test(require('fs').readFileSync(path.join(ROOT, 'game', 'merchant-trading.js'), 'utf8')));

// ---- V  the panel
{
  const s = service([{baseId:GOLD, count:100}, WORN, ENCHANTED, {baseId:SWORD, count:2}, MASTERWORK, ON_BODY],
    [{baseId:SWORD, count:1, name:'Iron Sword', entry:copy(ENCHANTED)}, {baseId:SWORD, count:2, name:'Iron Sword', entry:{baseId:SWORD, count:2}}]);
  const offer = s.view().offers.find((o) => o.name === 'Iron Sword');
  yes('V  only the two plain swords count as carried', offer.carried === 2 && offer.maxSell === 2, JSON.stringify(offer));
  yes('V  only the two plain swords on the shelf are for sale', offer.stock === 2, JSON.stringify(offer));
  const note = s.view().keptNote;
  yes('V  the panel names each piece that stays in the pack',
    /only plain pieces/.test(note) && ['Iron Sword (85%)', 'Iron Sword (enchanted)', 'Iron Sword (Masterwork)', 'Iron Sword (worn on you)']
      .every((w) => note.includes(w)), note);
}
{
  const s = service([{baseId:GOLD, count:100}, WORN]);
  const view = s.view();
  yes('V  with no plain piece, nothing is offered to sell and the panel says why',
    view.offers[0].maxSell === 0 && view.sellReason === 'You carry no plain piece this trader buys.', view.sellReason);
}

// ---- S  selling
{
  const s = service([{baseId:GOLD, count:100}, WORN, ENCHANTED, {baseId:SWORD, count:2}, MASTERWORK, ON_BODY]);
  const sold = s.trade('sell', 2);
  yes('S  two plain swords sell, and the line says which pieces stayed',
    /^Sold 2 Iron Sword for 40\./.test(sold.text) && /Only plain pieces were taken; your .*Iron Sword \(85%\).* stayed with you\./.test(sold.text), sold.text);
  yes('S  the gold is paid', s.gold() === 140, String(s.gold()));
  yes('S  the worn, enchanted, masterwork and worn-on-you pieces are still in the pack',
    [WORN, ENCHANTED, MASTERWORK, ON_BODY].every((e) => has(s.swords(), e)) && s.swords().length === 4, JSON.stringify(s.swords()));
  const shelf = s.p.read(TRADER).stock;
  yes('S  the shelf holds only the two plain swords',
    shelf.length === 1 && shelf[0].count === 2 && SETTLEMENT.plainPiece(shelf[0].entry), JSON.stringify(shelf));
  const more = s.trade('sell', 1);
  yes('S  with no plain sword left, a sale is refused and names what stayed',
    /takes only plain pieces at the book price, and you carry 0 plain Iron Sword\./.test(more.text) &&
    /Iron Sword \(enchanted\)/.test(more.text) && /Nothing moved\./.test(more.text), more.text);
  yes('S  and nothing moved', s.gold() === 140 && s.swords().length === 4 && s.p.read(TRADER).stock[0].count === 2);
}
{
  const s = service([{baseId:GOLD, count:100}, {baseId:SWORD, count:3}]);
  const sold = s.trade('sell', 1);
  yes('S  a pack of only plain swords sells with the plain line', sold.text === 'Sold 1 Iron Sword for 20. Purse 480.', sold.text);
}

// ---- B  buying
{
  // A piece that is not plain sits first on the shelf, as an earlier sale left it.
  const shelf = [{baseId:SWORD, count:1, name:'Iron Sword', entry:copy(WORN)},
    {baseId:SWORD, count:1, name:'Iron Sword', entry:copy(ENCHANTED)},
    {baseId:SWORD, count:2, name:'Iron Sword', entry:{baseId:SWORD, count:2}}];
  const s = service([{baseId:GOLD, count:100}], shelf);
  const bought = s.trade('buy', 2);
  yes('B  two swords are bought', /^Bought 2 Iron Sword for 60\./.test(bought.text), bought.text);
  yes('B  the buyer gets two plain swords, not the worn or the enchanted one',
    s.swords().length === 1 && JSON.stringify(s.swords()[0]) === JSON.stringify({baseId:SWORD, count:2}), JSON.stringify(s.swords()));
  const left = s.p.read(TRADER).stock;
  yes('B  the worn and enchanted pieces are not handed out', left.length === 2 && left.every((r) => !SETTLEMENT.plainPiece(r.entry)), JSON.stringify(left));
  const none = s.trade('buy', 1);
  yes('B  with no plain piece left the shelf is empty to a buyer', /shelf is empty/i.test(none.text), none.text);
  yes('B  and the panel shows none for sale', s.view().offers[0].stock === 0);
}

// ---- C  commission turn-ins
{
  const deps = {offShelf:(e) => !SETTLEMENT.plainPiece(e)};
  const fromPack = (entries) => SETTLEMENT.takeEntries({entries}, SWORD, 1, deps.offShelf);
  const taken = fromPack([WORN, ENCHANTED, {baseId:SWORD, count:1}]);
  yes('C  the turn-in skip takes the plain piece past a worn and an enchanted one',
    taken.entries.length === 1 && JSON.stringify(taken.entries[0]) === JSON.stringify({baseId:SWORD, count:1}), JSON.stringify(taken.entries));
  let refused = null;
  try { fromPack([WORN, ENCHANTED]); } catch (e) { refused = e; }
  yes('C  and refuses when only pieces that are not plain are carried', refused && refused.refusal === true, String(refused));
  const src = require('fs').readFileSync(path.join(ROOT, 'game', 'merchant-commissions.js'), 'utf8');
  yes('C  the commission turn-in passes its skip to takeEntries and counts with it',
    /takeEntries\(debit,good\.item\.baseId,good\.count,offShelf,deps\.baseDish\)/.test(src) && /items?=>matchesGood\(item,good\.item\.baseId\)/.test(src) && /if\(offShelf\(entry\)\)return false;/.test(src));
  yes('C  with no skip given, a turn-in still takes only plain pieces', /deps\.offShelf:entry=>!INVENTORY\.plainPiece\(entry\)/.test(src));
  yes('C  the trader hands its own rule to the commissions', typeof COMMISSIONS.createCommissions === 'function' &&
    /offShelf:offShelf/.test(require('fs').readFileSync(path.join(ROOT, 'game', 'merchant-trading.js'), 'utf8')));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
