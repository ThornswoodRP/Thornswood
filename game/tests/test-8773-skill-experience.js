'use strict';
/*
  #8773: on every login Skyrim raised each of its own skills by one level, one
  notice after another for a minute. The client's save is the engine's
  template with the character's player record swapped in, so each skill starts
  again from the race's value while the template's stored experience stays.

  The front plugin's block between "// Skyrim's own skill experience (#8773)."
  and "// End Skyrim's own skill experience." is lifted out and driven here
  with a stand-in skyrimPlatform:

    A  On load, every skill holding experience is set to 0, and one that
       already holds 0 is left alone.
    B  What each skill held is logged before it is cleared: its level, its
       experience and what the next level takes.
    C  A skill whose info cannot be read is counted and said, and the others
       are still cleared.
    D  A skill increase the game makes is logged by the skill's name.
    E  The levels are logged again 10, 30 and 60 seconds after the load, once
       each, and not before.
    F  A second load starts the looks again.
*/
const fs = require('node:fs');
const path = require('node:path');

let failed = 0, passed = 0;
function yes(name, ok) {
  if (ok) { passed++; console.log('PASS  ' + name); } else { failed++; console.log('FAIL  ' + name); }
}

const front = fs.readFileSync(path.join(__dirname, '../plugins/thornswood-front.js'), 'utf8');
const START = "// Skyrim's own skill experience (#8773).";
const END = "// End Skyrim's own skill experience.";
const a = front.indexOf(START), b = front.indexOf(END);
yes('the front plugin holds the block once', a > 0 && b > a && front.indexOf(START, a + 1) < 0);
const source = front.slice(a, b);

function rig(opts) {
  opts = opts || {};
  const listeners = {};
  const said = [];
  let clock = 1000000;
  // OneHanded (6) to Enchanting (23); level 15, experience 40 unless set.
  const skills = {};
  for (let id = 6; id <= 23; id++) { skills[id] = { level: 15, xp: 40, sets: 0 }; }
  (opts.zero || []).forEach((id) => { skills[id].xp = 0; });
  const player = { name: 'player' };
  const sp = {
    on(name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
    Game: { getPlayer() { return opts.noPlayer ? null : player; } },
    ActorValueInfo: {
      getActorValueInfoByID(id) {
        if ((opts.missing || []).indexOf(id) >= 0) { return null; }
        const s = skills[id];
        if (!s) { return null; }
        return {
          getBaseValue(pc) { return pc === player ? s.level : 0; },
          getSkillExperience() { return s.xp; },
          getExperienceForLevel(level) { return level * 2; },
          setSkillExperience(v) { s.xp = v; s.sets++; }
        };
      }
    }
  };
  const FakeDate = { now() { return clock; } };
  new Function('sp', 'guard', 'say', 'Date', source)(sp, (_n, fn) => fn, (t) => said.push(String(t)), FakeDate);
  return {
    skills, said,
    fire(name, e) { (listeners[name] || []).forEach((fn) => fn(e)); },
    advance(ms) { clock += ms; }
  };
}

// A, B
const r = rig({ zero: [7] });
r.fire('loadGame');
yes('A every skill holding experience is set to 0',
  Object.keys(r.skills).every((id) => r.skills[id].xp === 0));
yes('A the skill already at 0 is not set again', r.skills[7].sets === 0 && r.skills[6].sets === 1);
yes('A the count says 17 of 18 were set', r.said.some((l) => /stored experience set to 0 on 17 of 18 skills$/.test(l)));
const atLoad = r.said.find((l) => l.indexOf('skills: at load') === 0) || '';
yes('B what each skill held is logged before it is cleared (' + atLoad.slice(0, 90) + ')',
  /OneHanded 15 \(40\.0 of 30\.0\)/.test(atLoad) && /TwoHanded 15 \(0\.0 of 30\.0\)/.test(atLoad) &&
  /Enchanting 15 \(40\.0 of 30\.0\)/.test(atLoad));
yes('B the load line comes before the count', r.said.indexOf(atLoad) === 0);

// C
const c = rig({ missing: [9] });
c.fire('loadGame');
yes('C a skill that cannot be read is said, and the rest are cleared',
  c.said.some((l) => /set to 0 on 17 of 18 skills, 1 could not be read or set$/.test(l)) &&
  c.skills[6].xp === 0 && c.skills[23].xp === 0);
const none = rig({ noPlayer: true });
none.fire('loadGame');
yes('C with no player yet nothing is touched or said', none.said.length === 0 && none.skills[6].xp === 40);

// D
const d = rig();
d.fire('skillIncrease', { actorValue: 12 });
d.fire('skillIncrease', { actorValue: 99 });
yes('D a skill increase is logged by name', d.said[0] === 'skills: the game raised LightArmor');
yes('D an unknown actor value is logged by number', d.said[1] === 'skills: the game raised actor value 99');

// E
const e = rig();
e.fire('loadGame');
const base = e.said.length;
e.fire('update');
e.advance(9999); e.fire('update');
yes('E nothing more is logged before 10 seconds', e.said.length === base);
e.advance(1); e.fire('update'); e.fire('update');
yes('E at 10 seconds the levels are logged once', e.said.length === base + 1 &&
  /^skills: 10 s after load: OneHanded 15, TwoHanded 15, /.test(e.said[base]));
e.advance(20000); e.fire('update');
e.advance(30000); e.fire('update');
e.advance(60000); e.fire('update');
yes('E then at 30 and 60 seconds, and no more', e.said.length === base + 3 &&
  /^skills: 30 s after load/.test(e.said[base + 1]) && /^skills: 60 s after load/.test(e.said[base + 2]));

// F
e.fire('loadGame');
const again = e.said.length;
e.advance(10000); e.fire('update');
yes('F a second load starts the looks again', e.said.length === again + 1 && /^skills: 10 s after load/.test(e.said[again]));

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
