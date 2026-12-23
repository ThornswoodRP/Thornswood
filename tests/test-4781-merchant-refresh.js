'use strict';
/*
  test-4781-merchant-refresh.js

      node tests/test-4781-merchant-refresh.js

  #4781. The once-a-second merchant refresh walked every open trade session
  in one unguarded loop, so the first session whose refresh threw ended the
  walk for every session after it, every second, and was never closed. Once
  the settlement failed closed, the loop stopped and every open panel stayed
  up until a restart. A failed trade showed the server's own error text.

  This runs game/merchant-trading.js the way the gamemode installs it
  (installMerchantTrading, its one-second timer and its panel property),
  over a stand-in server with two people at one trader:

    S  one session that fails is closed, its person told in a plain
       sentence, and its error logged once, while the other session is
       still refreshed, still closed when its person walks away, and the
       timer keeps running;
    F  when the settlement fails closed, every open panel is closed and
       each person told, the log says why, the controller shuts down with
       no timer left, and opening a panel again is refused;
    T  a trade the server fails gives the person a plain sentence and puts
       the server's own error in the log; a refusal written for the person
       is still said as it is.

  No game, no files; everything is in memory.
*/
const path = require('path');
const ROOT = path.join(__dirname, '..');
const standInEngine = require('./stand-in-engine');
const { installMerchantTrading } = require(path.join(ROOT, 'game', 'merchant-trading.js'));

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const TRADER = 1, ANNA = 10, BORIS = 11, IRON = 100, GOLD = 15;

function memoryPurses() {
  const states = new Map([[TRADER, {version:1, reference:'1:Skyrim.esm', base:'a:Skyrim.esm', purse:250, stock:[], supply:{}}]]);
  const copy = (v) => JSON.parse(JSON.stringify(v));
  return {
    namespace: 'dev:test-4781', callerGuard: true, durable: true, broken: false,
    read(id) { return this.prepare(id); },
    prepare(id) { return states.has(id) ? copy(states.get(id)) : null; },
    pendingRecords() {
      if (this.broken) throw new Error('Pending merchant records cannot be verified.');
      return Array.from(states).filter(([, s]) => s.pending)
        .map(([merchantId, s]) => ({merchantId, reference:s.reference, state:copy(s)}));
    },
    compareAndCommit(id, rev, next, caller) {
      if ((states.get(id).revision || 0) !== rev || caller && !caller()) return null;
      states.set(id, copy({...next, revision:rev + 1}));
      return copy(states.get(id));
    }
  };
}

function world() {
  const actors = {
    [ANNA]:   {human:true, profile:7, pos:[0, 0, 0], cell:'whiterun'},
    [BORIS]:  {human:true, profile:8, pos:[50, 0, 0], cell:'whiterun'},
    [TRADER]: {human:false, profile:0, pos:[100, 0, 0], cell:'whiterun'}
  };
  const packs = {
    [ANNA]: {entries:[{baseId:GOLD, count:40}, {baseId:IRON, count:8}]},
    [BORIS]: {entries:[{baseId:GOLD, count:40}, {baseId:IRON, count:8}]}
  };
  const sets = [], timers = new Map(), logged = [], heard = [];
  let serial = 0;
  const mp = standInEngine({
    getIdFromDesc: (d) => d === '1:Skyrim.esm' ? TRADER : 0,
    makeProperty() {},
    getNpcAIState(id) {
      const a = actors[id];
      return a ? {isHuman:a.human, profileId:a.profile, pos:a.pos, cellOrWorld:a.cell, lifeGeneration:0, isDead:false, isDisabled:false} : null;
    },
    getDescFromId: (id) => id.toString(16) + (actors[id] && actors[id].human ? '' : ':Skyrim.esm'),
    getActorRuntimeIdentity: () => '100',
    get(id, key) {
      if (key === 'pos') return actors[id].pos.slice();
      if (key === 'worldOrCellDesc') return actors[id].cell;
      if (key === 'inventory') return JSON.parse(JSON.stringify(packs[id]));
      return null;
    },
    set(id, key, value) { sets.push({id, key, value}); },
    validateInventoryTransaction() { return mp.validate; },
    compareAndSetInventory() { return false; },
    getInventoryReceipt: () => 'null',
    getSavedInventoryReceipt: () => 'null'
  });
  mp.validate = true;   // the harness's own switch: what the engine says of a pack
  const quests = {broken:new Set(), describe(actorId) {
    if (quests.broken.has(actorId)) throw new Error('quest board read failed for ' + actorId);
    return [];
  }};
  const g = {
    __thornswoodBooks: {
      guildPrice: (hold, item) => String(item).toLowerCase() === 'iron ingot' ? {buy:3, sell:5} : {buy:null, sell:null},
      catalog: () => [{name:'Iron Ingot', buy:3, sell:5}]
    },
    __thornswoodResolveItem: (name) => String(name).toLowerCase() === 'iron ingot' ? {name:'Iron Ingot', baseId:IRON} : null,
    __thornswoodQuests: quests,
    __thornswoodSpoilage: {DAY_MS:86400000, storageTime:() => ({turned:0}), aged:(entries) => ({entries})},
    __thornswoodToProfile: (profileId, line) => heard.push({profileId, line})
  };
  const purses = memoryPurses();
  const trading = installMerchantTrading({
    mp, g, purses, suspended:true,
    catalog: {byRef:{'1:Skyrim.esm':{name:'Belethor', locationName:'Whiterun', hold:'Whiterun', bookHold:'whiterun'}}},
    timers: {setTimeout(fn) { timers.set(++serial, fn); return serial; }, clearTimeout(id) { timers.delete(id); }},
    log: (line) => logged.push(line)
  });
  trading.start();
  function tick() {
    const due = Array.from(timers.values());
    timers.clear();
    due.forEach((fn) => fn());
  }
  const lastView = (id) => {
    const mine = sets.filter((s) => s.id === id && s.key === 'thornswoodMerchantView');
    return mine.length ? mine[mine.length - 1].value : null;
  };
  function open(id) {
    const result = trading.activate(id, TRADER);
    if (result && result.view) trading.push(id, result.view);
    return result;
  }
  return {actors, mp, quests, purses, trading, timers, logged, heard, tick, lastView, open};
}

// ---- S  one failing session
{
  const w = world();
  w.open(ANNA); w.open(BORIS);
  yes('S  both panels open, Anna first, so her session is walked first',
    w.lastView(ANNA).open === true && w.lastView(BORIS).open === true);
  w.quests.broken.add(ANNA);
  w.actors[BORIS].pos = [60, 0, 0];
  let threw = null;
  try { w.tick(); } catch (e) { threw = e; }
  yes('S  the refresh does not throw', threw === null, threw && threw.stack);
  yes('S  Anna\'s panel is closed', w.lastView(ANNA).open === false);
  yes('S  Anna is told in a plain sentence, not the server\'s error',
    w.heard.some((h) => h.profileId === 7 && h.line === 'This trader cannot be shown right now. Nothing moved.') &&
    !w.heard.some((h) => /quest board/.test(h.line)));
  const failures = () => w.logged.filter((l) => /quest board read failed/.test(l));
  yes('S  the log names the error and the trader', failures().length === 1 && /trader 1 closed: Error: quest board read failed/.test(failures()[0]),
    JSON.stringify(w.logged));
  yes('S  the timer runs on', w.timers.size === 1);
  w.tick(); w.tick();
  yes('S  the failure is logged once, not every second', failures().length === 1, JSON.stringify(w.logged));
  w.actors[BORIS].pos = [5000, 0, 0];
  w.tick();
  yes('S  Boris walking away still closes his panel', w.lastView(BORIS).open === false);
  w.actors[BORIS].pos = [50, 0, 0];
  w.open(BORIS);
  yes('S  Boris can open the trader again and the controller is still up',
    w.lastView(BORIS).open === true && w.trading.nativeReady() === true && w.timers.size === 1);
}

// ---- F  the settlement fails closed
{
  const w = world();
  w.open(ANNA); w.open(BORIS);
  w.purses.broken = true;
  let threw = null;
  try { w.tick(); } catch (e) { threw = e; }
  yes('F  the refresh does not throw', threw === null, threw && threw.stack);
  yes('F  every open panel is closed', w.lastView(ANNA).open === false && w.lastView(BORIS).open === false);
  yes('F  each person is told trading has stopped',
    [7, 8].every((p) => w.heard.some((h) => h.profileId === p && /Trading has stopped until the server restarts/.test(h.line))));
  yes('F  the log says the settlement failed closed and why',
    w.logged.some((l) => /settlement failed closed: Error: Pending merchant records cannot be verified/.test(l)) &&
    w.logged.some((l) => /merchant trading stopped/.test(l)), JSON.stringify(w.logged));
  yes('F  the controller is shut down with no timer left', w.trading.nativeReady() === false && w.timers.size === 0);
  yes('F  opening a panel again is refused', /unavailable/i.test(w.trading.activate(ANNA, TRADER).text));
}

// ---- T  the words of a failed trade
{
  const w = world();
  w.open(ANNA);
  w.mp.validate = false;
  const result = w.trading.command({actorId:ANNA, profileId:7, parts:['/merchant', 'sell', '1', 'Iron', 'Ingot']});
  yes('T  a trade the server fails gives a plain sentence',
    result.text === 'The trade did not go through. Nothing moved.', JSON.stringify(result.text));
  yes('T  and the server\'s own error goes to the log',
    w.logged.some((l) => /merchant sell at trader 1: Error: Native inventory validation failed/.test(l)), JSON.stringify(w.logged));
  yes('T  the settlement stays up after a trade it refused', w.trading.nativeReady() === true && w.timers.size === 1);
  w.mp.validate = true;
  const empty = w.trading.command({actorId:ANNA, profileId:7, parts:['/merchant', 'buy', '1', 'Iron', 'Ingot']});
  yes('T  a refusal written for the person is said as it is', /shelf is empty/i.test(empty.text), JSON.stringify(empty.text));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
