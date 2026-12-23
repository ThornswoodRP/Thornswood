'use strict';
/*
  test-9534-death-lines.js

  #9534: on Main a tester killed two draugr in Bleak Falls Barrow, both run
  by the server, and neither fell over. Nothing in the game's logs said how
  this game's copy died. The front plugin (game/plugins/thornswood-front.js)
  now writes two lines to thornswood-front.log for each death near this
  character: when the game starts it (what the actor was doing and how high
  its pelvis stood), and three seconds later (dead or not, whether the game
  finished the death, and how high the pelvis is now).

  The block is lifted from the plugin and run against a stand-in for
  Skyrim Platform:
  A. a server NPC's death writes the start line with every field, and three
     seconds later the after line, with the death finished and the pelvis
     fallen;
  B. a death the game never finishes, with the body held up, says so;
  C. this character's own death, and one far away, write nothing;
  D. a read the game refuses shows as "?" and the line is still written;
  E. an actor gone from this game by then says so.
*/
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const FRONT = fs.readFileSync(path.join(ROOT, 'game/plugins/thornswood-front.js'), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

const from = FRONT.indexOf('  const enemiesSeen = new Set();');
const mark = FRONT.indexOf('    A BODY THAT DOES NOT FALL (#9534).');
const to = FRONT.indexOf("  sp.on('activate', guard('activate'");
yes('0 the death block is in the front plugin, after the enemy line and before the activate handler',
    from > 0 && mark > from && to > mark);
const block = FRONT.slice(from, to);

function form(id, name) { return { getFormID: () => id, getName: () => name }; }
const player = { getFormID: () => 0x14 };

function draugr(id, state) {
  return {
    getFormID: () => id,
    getBaseObject: () => form(0x2240a, 'Restless Draugr'),
    getRace: () => form(0xd53, 'Draugr'),
    getDistance: () => state.distance,
    getPositionZ: () => 783,
    getSitState: () => 0,
    getSleepState: () => 0,
    isInKillMove: () => false,
    getFlyingState: () => 0,
    getCurrentPackage: () => (state.refuse ? (() => { throw new Error('no'); })() : form(0x1e8f3, '')),
    getAnimationVariableBool: (n) => n === 'IsAttacking',
    isDead: () => state.dead,
  };
}

function run(views, actors) {
  const lines = [];
  const handlers = {};
  const waits = [];
  const pelvis = {};
  const sp = {
    on: (name, fn) => { handlers[name] = fn; },
    Game: { getPlayer: () => player, getFormEx: (id) => actors[id] || null },
    Actor: { from: (x) => x },
    NetImmerse: { getNodeWorldPositionZ: (ac, node) => (node === 'NPC Pelvis [Pelv]' ? pelvis[ac.getFormID()] : 0) },
    Utility: { wait: () => ({ then: (fn) => waits.push(fn) }) },
    storage: { view: {
      getFormViews: () => ({
        getFormViewsArrayLength: () => views.length,
        getNthFormView: (i) => views[i],
      }),
    } },
  };
  const box = { sp, Set, Math, String, log: (...a) => lines.push(a.join(' ')), guard: (n, f) => f };
  vm.runInNewContext(block, box);
  return {
    lines, pelvis,
    start: (e) => handlers.deathStart(e),
    end: (e) => handlers.deathEnd(e),
    later: () => { const w = waits.splice(0); w.forEach((f) => f()); },
  };
}

// A
const sa = { distance: 300, dead: false };
const aAc = draugr(0xad772, sa);
const a = run([{ getLocalRefrId: () => 0xad772, getRemoteRefrId: () => 0xad772 }], { [0xad772]: aAc });
a.pelvis[0xad772] = 783 + 68;
a.start({ actorDying: aAc, actorKiller: player });
yes('A1 the start line names the actor, race, server form, killer, state and pelvis',
    a.lines[0] === 'death start: ref ad772 base 2240a "Restless Draugr" race d53 "Draugr"; server form ad772; killer 14; sit 0 sleep 0 kill move no flying 0 package 1e8f3; animation driven no staggering no attacking yes; pelvis 68 over its feet');
a.end({ actorDying: aAc, actorKiller: player });
sa.dead = true;
a.pelvis[0xad772] = 783 + 12;
a.later();
yes('A2 three seconds later: dead, finished, the pelvis fell from where it stood',
    a.lines[1] === 'death after 3 s: ref ad772 dead yes, the game finished the death yes; pelvis 12 over its feet (was 68)');
const a2Ac = draugr(0xad794, { distance: 300, dead: false });
const a2 = run([], { [0xad794]: a2Ac });
a2.start({ actorDying: a2Ac, actorKiller: null });
yes('A3 no killer reads as none', /; killer none;/.test(a2.lines[0] || ''));

// B
const sb = { distance: 300, dead: false };
const bAc = draugr(0xad7a0, sb);
const b = run([], { [0xad7a0]: bAc });
b.pelvis[0xad7a0] = 783 + 69;
b.start({ actorDying: bAc, actorKiller: player });
b.later();
yes('B1 a death never finished, body held up, is told apart',
    b.lines[1] === 'death after 3 s: ref ad7a0 dead no, the game finished the death no; pelvis 69 over its feet (was 69)');
yes('B2 an actor no server form holds reads as made here', /; made here; /.test(b.lines[0] || ''));

// C
const c = run([], {});
c.start({ actorDying: player, actorKiller: null });
c.start({ actorDying: draugr(0xad7b0, { distance: 9000, dead: false }), actorKiller: null });
c.later();
yes('C1 this character, or a death far away, writes nothing', c.lines.length === 0);

// D
const sd = { distance: 300, dead: false, refuse: true };
const dAc = draugr(0xad7c0, sd);
const d = run([], { [0xad7c0]: dAc });
d.start({ actorDying: dAc, actorKiller: null });
yes('D1 a refused read shows as ? and the line is still written',
    /package \?;/.test(d.lines[0] || '') && /pelvis none over its feet$/.test(d.lines[0] || ''));

// E
const e = run([], {});
const eAc = draugr(0xad7d0, { distance: 300, dead: false });
e.start({ actorDying: eAc, actorKiller: null });
e.later();
yes('E1 an actor gone by then says so', e.lines[1] === 'death after 3 s: ref ad7d0 is gone from this game');

// The plugin's other lines are untouched: the enemy line test runs the same slice.
yes('F1 it only reads: no call that changes the game in the block',
    !/\.(kill|resurrect|setActorValue|moveTo|translateTo|disable|enable|pushActorAway)\(/.test(
      FRONT.slice(mark, to)));

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
