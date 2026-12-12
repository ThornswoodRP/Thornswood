// test-8596-sneak-eye.js
//
// #8596. Patrick: Skyrim's sneak meter stops answering to other people's
// characters. This lifts the stealth block and localRef out of
// game/plugins/thornswood-front.js and drives them against a fake game:
//   S  every person the near list names is left off the meter, through the
//      game's own NotShowOnStealthMeter;
//   T  it runs once in two seconds, and again after that, so a character
//      placed again after a loading screen is caught too;
//   N  an NPC (not in the near list), a person whose character is not placed
//      here, and a call the game refuses change nothing else;
//   R  the update loop runs it.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');

const FRONT = fs.readFileSync(path.join(__dirname, '..', 'game', 'plugins', 'thornswood-front.js'), 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const START = '    NO SNEAK EYE FOR PEOPLE (#8596).';
const END = "  sp.on('update', guard('stealth-people', () => { markPeopleOffStealthMeter(Date.now()); }));";
const a = FRONT.indexOf(START), b = FRONT.indexOf(END, a);
const r0 = FRONT.indexOf('  function localRef(serverId) {'), r1 = FRONT.indexOf('\n  }\n', r0);
yes('the stealth block is in the front, and localRef that it calls', a >= 0 && b > a && r0 > 0 && r1 > r0);
if (a < 0 || b < 0 || r0 < 0 || r1 < 0) { done(); } else {
  // Server id -> this machine's id, and the actors this machine placed.
  const clientIdOf = { 0xff000101: 0xff100001, 0xff000102: 0xff100002, 0xff000103: 0 };
  const actors = {};
  function placeActor(local, refuses) {
    actors[local] = { local: local, hidden: [], refuses: !!refuses };
    return actors[local];
  }
  const ann = placeActor(0xff100001);
  const bo = placeActor(0xff100002);
  const npc = placeActor(0xff100009);
  let near = { ff000101: { n: 'Ann' }, ff000102: { n: 'Bo' }, ff000103: { n: 'Cy' } };
  let update = null;
  const said = [], logged = [];
  const sp = {
    on(ev, fn) { if (ev === 'update') { update = fn; } },
    Game: { getFormEx(id) { return actors[id >>> 0] || null; } },
    ObjectReference: { from(f) { return f || null; } },
    Actor: {
      from(r) {
        if (!r) { return null; }
        return {
          setNotShowOnStealthMeter(v) {
            if (r.refuses) { throw new Error('not now'); }
            r.hidden.push(v);
          }
        };
      }
    },
  };
  const g = { thornswoodSocialClientId(id) { return Object.prototype.hasOwnProperty.call(clientIdOf, id) ? clientIdOf[id] : 0; } };
  const api = new Function('sp', 'globalThis', 'guard', 'say', 'log', 'nearList',
    '/*\n' + FRONT.slice(a, b + END.length) + '\n' + FRONT.slice(r0, r1 + 4) + '\nreturn { mark: markPeopleOffStealthMeter };')(
    sp, g, (name, fn) => fn, (l) => said.push(l), function () { logged.push([].slice.call(arguments).join(' ')); },
    () => near);

  // ---------------------------------------------------------------- S --
  const n1 = api.mark(10000);
  yes('S1 both people placed here are left off the meter', n1 === 2 &&
    ann.hidden.length === 1 && ann.hidden[0] === true && bo.hidden.length === 1 && bo.hidden[0] === true);
  yes('S2 and the client log says how many', said[said.length - 1] === 'stealth meter leaves out 2 people');

  // ---------------------------------------------------------------- T --
  yes('T1 a second later it does nothing', api.mark(11000) === 0 && ann.hidden.length === 1);
  const n2 = api.mark(12000);
  yes('T2 two seconds on it marks them again, so a character placed again is caught', n2 === 2 && ann.hidden.length === 2);
  yes('T3 the same count is not written to the log twice', said.length === 1);

  // ---------------------------------------------------------------- N --
  yes('N1 an NPC is never touched: the meter still answers to it', npc.hidden.length === 0);
  delete near.ff000102;
  api.mark(14000);
  yes('N2 somebody who walked away is not marked again', bo.hidden.length === 2 && ann.hidden.length === 3 &&
    said[said.length - 1] === 'stealth meter leaves out 1 person');
  ann.refuses = true;
  yes('N3 a call the game refuses is logged and counts nobody', api.mark(16000) === 0 &&
    logged.some((l) => /stealth meter: could not leave out ff000101/.test(l)));
  ann.refuses = false;
  near = null;
  yes('N4 with no near list yet it does nothing', api.mark(18000) === 0);

  // ---------------------------------------------------------------- R --
  near = { ff000101: { n: 'Ann' } };
  const before = ann.hidden.length;
  update();
  yes('R1 the update loop runs it', ann.hidden.length === before + 1);
  done();
}
