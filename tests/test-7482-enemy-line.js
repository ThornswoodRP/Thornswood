'use strict';
/*
  test-7482-enemy-line.js

  #7482: a tester on Main met Falmer and other enemies near Helgen that the
  server never held, and nothing in the game's logs said what they were.
  The front plugin (game/plugins/thornswood-front.js) now writes one line
  to thornswood-front.log the first time each actor turns on this
  character: ref, base, name, race, cell, worldspace, position, and the
  server's form when a server form draws it, or "made here" when none does.

  The block is lifted from the plugin and run against a stand-in for
  Skyrim Platform:
  A. an enemy no server form holds is logged once, with every field, as
     made here;
  B. one a server form draws names that form;
  C. a second combat event for the same actor writes nothing more;
  D. combat aimed at somebody else, or ending, writes nothing;
  E. with no view to read, the line says the server forms were not readable.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const FRONT = fs.readFileSync(path.join(ROOT, 'game/plugins/thornswood-front.js'), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

const from = FRONT.indexOf('  const enemiesSeen = new Set();');
const to = FRONT.indexOf("  sp.on('activate', guard('activate'");
yes('0 the enemy block is in the front plugin, before the activate handler', from > 0 && to > from);
const block = FRONT.slice(from, to);

function form(id, name) { return { getFormID: () => id, getName: () => name }; }
function actor(id) {
  return {
    getFormID: () => id,
    getBaseObject: () => form(0x1e7b3, 'Falmer'),
    getRace: () => form(0x131f4, 'Falmer'),
    getParentCell: () => form(0x9a70, ''),
    getWorldSpace: () => form(0x3c, 'Skyrim'),
    getPositionX: () => 290.4, getPositionY: () => -73285.6, getPositionZ: () => 1012.2,
  };
}
const player = { getFormID: () => 0x14 };

function run(views) {
  const lines = [];
  const handlers = {};
  const sp = {
    on: (name, fn) => { handlers[name] = fn; },
    Game: { getPlayer: () => player },
    Actor: { from: (x) => x },
    storage: { view: views === null ? (() => undefined) : {
      getFormViews: () => ({
        getFormViewsArrayLength: () => views.length,
        getNthFormView: (i) => views[i],
      }),
    } },
  };
  const box = { sp, Set, Math, log: (...a) => lines.push(a.join(' ')), guard: (n, f) => f };
  vm.runInNewContext(block, box);
  return { lines, fire: (e) => handlers.combatState(e) };
}

// A
const a = run([{ getLocalRefrId: () => 0xff000aaa, getRemoteRefrId: () => 0xff0000bb }]);
a.fire({ isCombat: true, actor: actor(0xff001234), target: player });
yes('A1 one line for an enemy no server form holds', a.lines.length === 1);
yes('A2 it names ref, base, name, race, cell, world and position',
    a.lines[0] === 'enemy on you: ref ff001234 base 1e7b3 "Falmer" race 131f4 "Falmer" cell 9a70 world 3c at 290,-73286,1012; made here, no server form holds it');

// B
const b = run([{ getLocalRefrId: () => 0xff001234, getRemoteRefrId: () => 0xff0000bb }]);
b.fire({ isCombat: true, actor: actor(0xff001234), target: player });
yes('B1 an enemy a server form draws names that form', /; server form ff0000bb$/.test(b.lines[0] || ''));

// C
a.fire({ isCombat: true, actor: actor(0xff001234), target: player });
yes('C1 the same actor again writes nothing more', a.lines.length === 1);

// D
const d = run([]);
d.fire({ isCombat: true, actor: actor(0x50001), target: { getFormID: () => 0x777 } });
d.fire({ isCombat: false, actor: actor(0x50002), target: player });
yes('D1 combat aimed at somebody else, or ending, writes nothing', d.lines.length === 0);

// E
const e = run(null);
e.fire({ isCombat: true, actor: actor(0x50003), target: player });
yes('E1 with no view the line says the server forms were not readable', /; server forms not readable$/.test(e.lines[0] || ''));

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
