const observedOfferVersion = require('../../tests/fixtures/trade-version');
// test-4520-trade-whole.js
//
// #4520, #5814. A trade moves both sides or neither, and a failure says what
// happened. Each side's pile used to move in its own pair of pack writes,
// one side after the other, so a failure on the second side came after the
// first side's pile had moved, and the trade still said "Nothing was taken."
// Then each person's pack had one mp.set, but two mp.set calls could still
// leave half a trade: the fork's SetInventory sets a pack before it queues
// its save and tells its owner, so a throw there from the first left that
// pack written and the second never set (#5814). Now both packs go in one
// mp.setInventoriesTogether, which the fork sets both or neither.
//
// Driven out of the real trade block in game/gamemode.js over a stand-in
// engine that does what the fork's setInventoriesTogether does
// (ScampServer::SetInventoriesTogether, MpObjectReference::
// SetInventoriesTogether): a count it cannot hold throws, false sets
// nothing, and true has set both.
//
//   A  the second side's things would take a stack past its limit: refused,
//      both packs as they were, and the message says why
//   B  the same for a sale to a worker: the seller's gold
//   C  the engine sets neither pack (false): refused, nothing taken, the
//      trade stays open
//   D  the engine refuses with a throw: the same, and the server log says why
//   E  an ordinary trade moves both piles in one engine call
//   F  a sale to a worker sets both packs in one engine call
//   G  the trade block writes no pack on its own and has no half trade left
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const CR = String.fromCharCode(13);
const gm = fs.readFileSync(path.join(REPO_DIR, 'game', 'gamemode.js'), 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function attempt(what, f) {
  try { f(); } catch (e) { yes(what + ' threw: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e), false); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

const TRADE = slice(gm, '// ==== thornswood trade ====', '// ==== end thornswood trade ====');
yes('the trade block is in the gamemode', TRADE !== null);
if (TRADE === null) { done(); } else {

const ENTRY_FIELDS = ['baseId', 'count', 'health', 'enchantmentId', 'maxCharge',
  'removeEnchantmentOnUnequip', 'chargePercent', 'name', 'soul', 'poisonId',
  'poisonCount', 'worn', 'wornLeft'];
// What the engine keeps of a pack it is given: its fields, and each count
// narrowed to Inventory::Entry's uint32_t.
function asEngineKeeps(inv) {
  const entries = (inv && inv.entries) || [];
  return {
    entries: entries.map(function (e) {
      const out = {};
      ENTRY_FIELDS.forEach(function (f) {
        if (e[f] !== undefined && e[f] !== null) { out[f] = e[f]; }
      });
      if (typeof out.count === 'number') { out.count = out.count % 4294967296; }
      return out;
    })
  };
}

const GOLD = 0xf;
const SWORD = 0x12eb7;
const LEEK = 0x64b3f;
const RECORDS = {};
RECORDS[GOLD] = { type: 'MISC', name: 'Gold' };
RECORDS[SWORD] = { type: 'WEAP', name: 'Iron Sword' };
RECORDS[LEEK] = { type: 'INGR', name: 'Leek' };
const MAX = 4294967295;

function tradeWorld(company) {
  const store = {};
  // Each together write, [first, second]; and any pack set on its own.
  const writes = [];
  const lone = [];
  // The engine's next together write: refuse returns false, throws throws
  // with why; neither sets anything.
  const engine = { refuse: false, throws: false, why: '' };
  const g = {};
  // The social block's names, which is where the trade block asks for one.
  // Everybody here knows everybody (#7476): the names a stranger is told
  // are in game/tests/test-7476-stranger-names.js.
  const realName = function (id) { return (store[id] && store[id].name) || 'somebody'; };
  g.__thornswoodSocial = { nameOfPerson: realName, nameSeenBy: function (viewer, id) { return realName(id); } };
  if (company) {
    g.__thornswoodProperty = {
      inCompany: function (pid) { return company.indexOf(pid) !== -1; },
      saleCuts: function (price) {
        const cut = price >= 10 ? Math.floor(price / 10) : 0;
        return { price: price, worker: cut, gone: cut, seller: price - cut - cut };
      }
    };
  }
  const mp = standInEngine({
    get: function (id, prop) {
      if (prop === 'onlinePlayers') { return Object.keys(store).map(Number); }
      const p = store[id];
      if (!p) { return undefined; }
      if (prop === 'inventory') { return JSON.parse(JSON.stringify(p.inventory)); }
      return p[prop];
    },
    set: function (id, prop, value) {
      if (prop === 'inventory') { lone.push(id); }
      if (store[id]) { store[id][prop] = value; }
    },
    setInventoriesTogether: function (a, packA, b, packB) {
      if (a === b) { throw new Error('setInventoriesTogether needs two forms'); }
      [packA, packB].forEach(function (pack) {
        (pack.entries || []).forEach(function (e) {
          if (!(e.count >= 1 && e.count <= MAX && e.count === Math.floor(e.count))) {
            throw new Error('Inventory integer is outside its native range');
          }
        });
      });
      if (engine.refuse) { engine.refuse = false; return false; }
      if (engine.throws) { engine.throws = false; throw new Error(engine.why); }
      writes.push([a, b]);
      store[a].inventory = asEngineKeeps(JSON.parse(JSON.stringify(packA)));
      store[b].inventory = asEngineKeeps(JSON.parse(JSON.stringify(packB)));
      return true;
    },
    makeProperty: function () { },
    lookupEspmRecordById: function (baseId) {
      const r = RECORDS[baseId];
      if (!r) { return { record: null }; }
      return { record: { type: r.type, editorId: r.name.replace(/ /g, ''), fields: [{ type: 'FULL', data: r.name }] } };
    }
  });
  const said = [];
  const logged = [];
  new Function(
    'require', 'globalThis', 'mp', 'console', 'setInterval', 'clearInterval', 'guard', 'say', 'notify',
    require('../../tests/fixtures/ordinary-quest-items') + require('../../tests/fixtures/form-desc-helpers') + TRADE)(
    require, g, mp, { log: function (s) { logged.push(String(s)); } }, function () { return 1; }, function () { },
    function (n, f) { return f; },
    function (id, line) { said.push([id, line]); }, function () { });
  const tr = g.__thornswoodTrade;
  return {
    trade: tr, store: store, writes: writes, lone: lone, said: said, engine: engine, logged: logged,
    person: function (id, pack, pid, name) {
      store[id] = { worldOrCellDesc: 'town:X.esm', pos: [0, 0, 0], profileId: pid || 0, name: name,
                    inventory: asEngineKeeps({ entries: pack }) };
      return id;
    },
    pack: function (id) { return JSON.stringify(store[id].inventory.entries); },
    count: function (id, baseId) {
      return store[id].inventory.entries.filter(function (e) { return e.baseId === baseId; })
        .reduce(function (s, e) { return s + (e.count || 1); }, 0);
    },
    line: function (id, name) {
      return tr.view(tr.tradeOf(id), id).pack.filter(function (l) { return l.n === name; })[0];
    }
  };
}
const A = 0xff000001, B = 0xff000002;

// ------------------------------------- A. the second side cannot be held --
attempt('A: the second side\'s gold would pass a stack\'s limit', function () {
  const w = tradeWorld();
  w.person(A, [{ baseId: SWORD, count: 1 }, { baseId: GOLD, count: MAX - 10 }]);
  w.person(B, [{ baseId: GOLD, count: 50 }]);
  const packA = w.pack(A), packB = w.pack(B);
  w.trade.begin(A, B);
  w.trade.add(A, '#' + w.line(A, 'Iron Sword').p, 1);
  w.trade.gold(B, 50);
  w.trade.confirm(A, observedOfferVersion(w.trade, A));
  const r = w.trade.confirm(B, observedOfferVersion(w.trade, B));
  yes('A1 the trade is refused: "' + r + '"', r !== '');
  yes('A2 the first side\'s sword did not move: both packs are as they were',
      w.pack(A) === packA && w.pack(B) === packB);
  yes('A3 nothing was written at all', w.writes.length === 0);
  yes('A4 the message says why, and that nothing was taken',
      /a stack holds at most 4294967295\. Nothing was taken\.$/.test(r));
  yes('A5 the trade stays open with both agreements taken back',
      !!w.trade.tradeOf(A) && !w.trade.tradeOf(A).okA && !w.trade.tradeOf(A).okB);
});

// ------------------------------------------------- B. a sale to a worker --
attempt('B: a sale whose share would pass the seller\'s gold stack', function () {
  const w = tradeWorld([7]);
  w.person(A, [{ baseId: GOLD, count: 100 }], 7);
  w.person(B, [{ baseId: LEEK, count: 1 }, { baseId: GOLD, count: MAX - 5 }], 8);
  const packA = w.pack(A), packB = w.pack(B);
  w.trade.begin(A, B);
  yes('B0 the worker buys for the company', w.trade.sale(A) === '');
  w.trade.add(B, '#' + w.line(B, 'Leek').p, 1);
  w.trade.gold(A, 50);
  w.trade.confirm(A, observedOfferVersion(w.trade, A));
  const r = w.trade.confirm(B, observedOfferVersion(w.trade, B));
  yes('B1 the sale is refused: "' + r + '"', r !== '');
  yes('B2 both packs are as they were', w.pack(A) === packA && w.pack(B) === packB && w.writes.length === 0);
  yes('B3 the message says why', /a stack holds at most 4294967295\. Nothing was taken\.$/.test(r));
});

// ------------------------------------- C. the engine sets neither pack --
attempt('C: the engine answers false and sets neither pack', function () {
  const w = tradeWorld();
  w.person(A, [{ baseId: SWORD, count: 1 }]);
  w.person(B, [{ baseId: GOLD, count: 50 }]);
  const packA = w.pack(A), packB = w.pack(B);
  w.trade.begin(A, B);
  w.trade.add(A, '#' + w.line(A, 'Iron Sword').p, 1);
  w.trade.gold(B, 50);
  w.trade.confirm(A, observedOfferVersion(w.trade, A));
  w.engine.refuse = true;
  const r = w.trade.confirm(B, observedOfferVersion(w.trade, B));
  yes('C1 the trade is refused and says nothing was taken: "' + r + '"', /Nothing was taken\.$/.test(r));
  yes('C2 both packs are as they were', w.pack(A) === packA && w.pack(B) === packB && w.writes.length === 0);
  yes('C3 the trade stays open with both agreements taken back',
      !!w.trade.tradeOf(A) && !w.trade.tradeOf(A).okA && !w.trade.tradeOf(A).okB);
  yes('C4 nobody is told it traded', !w.said.some(function (s) { return /^Traded\./.test(s[1]); }));
});

// --------------------------------- D. the engine refuses with a throw --
attempt('D: the engine throws and sets neither pack', function () {
  const w = tradeWorld();
  w.person(A, [{ baseId: SWORD, count: 1 }], 0, 'Aldis');
  w.person(B, [{ baseId: GOLD, count: 50 }], 0, 'Sera');
  const packA = w.pack(A), packB = w.pack(B);
  w.trade.begin(A, B);
  w.trade.add(A, '#' + w.line(A, 'Iron Sword').p, 1);
  w.trade.gold(B, 50);
  w.trade.confirm(A, observedOfferVersion(w.trade, A));
  w.engine.throws = true;
  w.engine.why = 'setInventoriesTogether - form 4278190081 is not an object reference';
  const r = w.trade.confirm(B, observedOfferVersion(w.trade, B));
  yes('D1 the trade is refused and says nothing was taken: "' + r + '"', /Nothing was taken\.$/.test(r));
  yes('D2 both packs are as they were', w.pack(A) === packA && w.pack(B) === packB && w.writes.length === 0);
  yes('D3 the server log names both people and the engine\'s refusal',
      w.logged.some(function (l) { return /PACKS NOT SET: Aldis and Sera: setInventoriesTogether - form 4278190081/.test(l); }));
  yes('D4 the trade stays open', !!w.trade.tradeOf(A));
});

// ------------------------------------------- E. an ordinary trade, whole --
attempt('E: both piles move in one engine call', function () {
  const w = tradeWorld();
  w.person(A, [{ baseId: SWORD, count: 1 }, { baseId: GOLD, count: 5 }]);
  w.person(B, [{ baseId: GOLD, count: 50 }, { baseId: LEEK, count: 3 }]);
  w.trade.begin(A, B);
  w.trade.add(A, '#' + w.line(A, 'Iron Sword').p, 1);
  w.trade.add(B, '#' + w.line(B, 'Leek').p, 2);
  w.trade.gold(B, 50);
  w.trade.confirm(A, observedOfferVersion(w.trade, A));
  yes('E1 it trades', w.trade.confirm(B, observedOfferVersion(w.trade, B)) === '' && !w.trade.tradeOf(A));
  yes('E2 each pack holds its new things',
      w.count(A, GOLD) === 55 && w.count(A, LEEK) === 2 && w.count(A, SWORD) === 0 &&
      w.count(B, SWORD) === 1 && w.count(B, LEEK) === 1 && w.count(B, GOLD) === 0);
  yes('E3 one together write, of both packs, and no pack set on its own',
      w.writes.length === 1 && w.writes[0][0] === A && w.writes[0][1] === B && w.lone.length === 0);
  yes('E4 the completed trade stays out of chat and goes to the server log',
      !w.said.some(function (s) { return /^Traded\./.test(s[1]); }) &&
      w.logged.some(function (line) { return /traded: .*Iron Sword.*for.*50 gold/i.test(line); }));
});

// ------------------------------------------- F. a sale to a worker, whole --
attempt('F: a sale sets both packs in one engine call', function () {
  const w = tradeWorld([7]);
  w.person(A, [{ baseId: GOLD, count: 100 }], 7, 'Brenna');
  w.person(B, [{ baseId: LEEK, count: 1 }], 8, 'Thora');
  w.trade.begin(A, B);
  w.trade.sale(A);
  w.trade.add(B, '#' + w.line(B, 'Leek').p, 1);
  w.trade.gold(A, 50);
  w.trade.confirm(A, observedOfferVersion(w.trade, A));
  const r = w.trade.confirm(B, observedOfferVersion(w.trade, B));
  yes('F1 it sells: "' + r + '"', r === '' && !w.trade.tradeOf(A));
  yes('F2 one together write, the seller\'s pack first, and no pack set on its own',
      w.writes.length === 1 && w.writes[0][0] === B && w.writes[0][1] === A && w.lone.length === 0);
  yes('F3 the leek left the seller, who got their share; the worker paid the price less their cut',
      w.count(B, LEEK) === 0 && w.count(B, GOLD) === 40 && w.count(A, GOLD) === 55);
});

// ---------------------------------------- G. no lone write, no half trade --
attempt('G: the trade block sets no pack on its own and has no half trade', function () {
  yes('G1 no mp.set of an inventory in the trade block', !/mp\.set\([^)]*'inventory'/.test(TRADE));
  yes('G2 both packs go through mp.setInventoriesTogether', /mp\.setInventoriesTogether\(/.test(TRADE));
  yes('G3 nothing is left that says a trade or sale went half through',
      !/half through|HALF A|halftrade|whatLanded/.test(TRADE));
});

done();
}
