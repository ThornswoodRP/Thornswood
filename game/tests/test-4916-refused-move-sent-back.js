'use strict';
/*
  test-4916-refused-move-sent-back.js

      node game/tests/test-4916-refused-move-sent-back.js

  #4916. The client moves an item first and asks the server after. The take
  limit's refusal sent the person's pack back, so the item left it again, but
  the quest item refusal in put, take and drop only answered false: a quest
  token put in a chest looked gone from the pack, and one taken from a chest
  looked carried, until something else sent the pack.

    Q  put, take and drop each refuse a bound quest token, say why to that
       person once, and send that person's pack back once, as the server has it
    O  an ordinary item is not refused and nothing is sent back
    S  one function sends a refused move back, and the take limit uses it too:
       no second copy of the resend among the move handlers and the limit

  Reads the built game/gamemode.js and runs the handlers in a sandbox.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createQuestItemPolicy } = require('../../game/quest-items');

let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'game', 'gamemode.js'), 'utf8').replace(/\r\n/g, '\n');
function handler(name) {
  const m = source.match(new RegExp('^mp\\.' + name + " = guard\\('" + name + "',[\\s\\S]*?^\\}\\);", 'm'));
  return m ? m[0] : '';
}

const TOKEN = 0x05017000, ORE = 0x71cf3, ACTOR = 0xff000101, CHEST = 0xff000900;
const PACK = { entries: [{ baseId: TOKEN, count: 1 }, { baseId: ORE, count: 3 }] };

function sandbox() {
  const said = [], sets = [], reads = [];
  const mp = {
    getDescFromId: function (id) { return id === TOKEN ? '17000:Thornswood-Content.esp' : (id >>> 0).toString(16) + ':Skyrim.esm'; },
    get: function (id, prop) { reads.push([id, prop]); return prop === 'inventory' && id === ACTOR ? JSON.parse(JSON.stringify(PACK)) : undefined; },
    set: function (id, prop, value) { sets.push([id, prop, value]); }
  };
  const policy = createQuestItemPolicy(mp);
  const ctx = {
    mp: mp, Number: Number, String: String, JSON: JSON, console: { log: function () { } },
    globalThis: {}, guard: function (n, fn) { return fn; },
    questItemBlocked: function (id) { return policy.blocked(id); },
    say: function (id, text) { said.push({ id: id, text: text }); },
    log: function () { }, auditPerson: function () { return ''; }, auditItem: function () { return ''; },
    auditSource: function () { return ''; }, auditCell: function () { return ''; }
  };
  vm.createContext(ctx);
  const shared = source.match(/^function packAsServerHasIt\([\s\S]*?^var QUEST_ITEM_STAYS[^\n]*$/m);
  if (shared) { vm.runInContext(shared[0], ctx); }
  ['onPutItem', 'onTakeItem', 'onDropItem'].forEach(function (n) { const s = handler(n); if (s) { vm.runInContext(s, ctx); } });
  return { mp: mp, said: said, sets: sets, reads: reads };
}

try {
  yes('the three handlers are in the gamemode', !!handler('onPutItem') && !!handler('onTakeItem') && !!handler('onDropItem'));

  // ================================================================== Q
  const cases = [
    ['put into a chest', function (w) { return w.mp.onPutItem(CHEST, ACTOR, TOKEN, 1); }],
    ['take from a chest', function (w) { return w.mp.onTakeItem(CHEST, ACTOR, TOKEN, 1); }],
    ['drop', function (w) { return w.mp.onDropItem(ACTOR, TOKEN, 1); }]
  ];
  cases.forEach(function (c, i) {
    const w = sandbox();
    const out = c[1](w);
    const sent = w.sets.filter(function (s) { return s[0] === ACTOR && s[1] === 'inventory'; });
    yes('Q' + (i + 1) + ' a quest token\'s ' + c[0] + ' is refused, said once to that person, and their pack sent back once as the server has it (' +
        JSON.stringify({ out: out, said: w.said, sent: sent.length }) + ')',
        out === false && w.said.length === 1 && w.said[0].id === ACTOR && /Quest items stay with their assigned work\./.test(w.said[0].text) &&
        sent.length === 1 && w.sets.length === 1 && JSON.stringify(sent[0][2]) === JSON.stringify(PACK));
  });

  // ================================================================== O
  const o = sandbox();
  const outs = [o.mp.onPutItem(CHEST, ACTOR, ORE, 1), o.mp.onTakeItem(CHEST, ACTOR, ORE, 1), o.mp.onDropItem(ACTOR, ORE, 1)];
  yes('O1 an ordinary item is not refused, nothing is said and no pack is sent (' + JSON.stringify(outs) + ')',
      outs.every(function (x) { return x !== false; }) && o.said.length === 0 && o.sets.length === 0);

  // ================================================================== S
  // The span of the move handlers and the take limit. A refused spell tome
  // (staff-spells.ts) is its own path, on a timer, and #4618's.
  const moves = source.slice(source.indexOf('// ==== end thornswood cuffs ===='), source.indexOf('// end of the take limit'));
  const resends = moves.match(/mp\.set\(\s*actorId,\s*'inventory',\s*mp\.get\(\s*actorId,\s*'inventory'\s*\)\s*\)/g) || [];
  const limit = source.slice(source.indexOf('THE TAKE LIMIT: A FEW THINGS'), source.indexOf('// end of the take limit'));
  yes('S1 the move handlers and the take limit send a refused move back in one place, packAsServerHasIt (' + resends.length + ')',
      resends.length === 1 && /^function packAsServerHasIt\(actorId\) \{\n  try \{ mp\.set\(actorId, 'inventory', mp\.get\(actorId, 'inventory'\)\); \}/m.test(source));
  yes('S2 and the take limit refuses through the same refuseMove, with no copy of its own',
      /function refuse\(actorId, text, why\) \{\s*refuseMove\(actorId, text\);\s*return why;\s*\}/.test(limit) && limit.indexOf('packAsServerHasIt') === -1);
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
