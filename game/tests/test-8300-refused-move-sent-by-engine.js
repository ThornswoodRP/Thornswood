'use strict';
/*
  test-8300-refused-move-sent-by-engine.js

      node game/tests/test-8300-refused-move-sent-by-engine.js

  #8300, #4916. The client moves an item on its own screen first and asks the
  server after. A put, take or drop the gamemode refuses is undone on the
  client by the engine: every client put, take and drop is answered in
  ActionListener's AnswerMove, which sends the mover their inventory on any
  refusal (skymp #273, then #290; unit/RefusedMoveTest.cpp in the fork). So the locked cuffs and a quest item stay in the pack on the
  mover's screen, and the take limit's refused item leaves it, with no resend
  in the gamemode.

    E  the move handlers and the take limit write no pack of their own: the
       refusal answers false and the engine sends the pack back
    C  a bound prisoner's drop and put of the locked pair still answer false

  Reads the built game/gamemode.js.
*/
const fs = require('fs');
const path = require('path');

let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'game', 'gamemode.js'), 'utf8').replace(/\r\n/g, '\n');
function handler(name) {
  const m = source.match(new RegExp('^mp\\.' + name + " = guard\\('" + name + "',[\\s\\S]*?^\\}\\);", 'm'));
  return m ? m[0] : '';
}

try {
  const put = handler('onPutItem'), take = handler('onTakeItem'), drop = handler('onDropItem');
  yes('the put, take and drop handlers are in the gamemode', !!put && !!take && !!drop);

  // ================================================================== E
  const from = source.indexOf('THE TAKE LIMIT: A FEW THINGS');
  const to = source.indexOf('// end of the take limit');
  const limit = from !== -1 && to > from ? source.slice(from, to) : '';
  yes('E0 the take limit is in the gamemode', limit !== '');
  const packWrite = /mp\.set\(\s*[A-Za-z_$][\w$]*\s*,\s*'inventory'/;
  yes('E1 no move handler writes a pack: a refusal answers false and the engine sends the pack back',
      !packWrite.test(put) && !packWrite.test(take) && !packWrite.test(drop));
  yes('E2 nor does the take limit: its refusal says why and answers, with no resend of its own',
      !packWrite.test(limit) && limit.indexOf('packAsServerHasIt') === -1 &&
      /function refuse\(actorId, text, why\) \{\s*say\(actorId, text\);\s*return why;\s*\}/.test(limit));
  yes('E3 and the take limit says where the pack is sent back from (ActionListener\'s AnswerMove)',
      limit.indexOf("ActionListener's AnswerMove") !== -1);

  // ================================================================== C
  yes('C1 a drop of the locked pair is refused',
      /if \(cuffsDrop && !cuffsDrop\.mayLetGo\(actorId, baseId, count\)\) \{ return false; \}/.test(drop));
  yes('C2 and so is a put of it',
      /if \(cuffsPut && !cuffsPut\.mayLetGo\(actorId, baseId, count\)\) \{ return false; \}/.test(put));
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
