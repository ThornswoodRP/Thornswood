// test-10963-friend-name.js
//
//     node .\game\tests\test-10963-friend-name.js
//
// A friend request introduces the asker; the one asked is learned only when
// the two are friends (#7476). When the one asked presses Accept with their
// own friends list full, befriend refuses it and makes nobody a friend
// (#5428), so the line the asker is told must not name them (#10963).
//
// HOW. The shipped game\gamemode\social.ts runs in a vm with a stand-in mp,
// two people in the world, and befriend is called the way teleport.ts calls
// it on Accept: befriend(the one asked, the asker), whose theirs line goes to
// the asker.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');

let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }

const SRC = fs.readFileSync(path.join(__dirname, '..', 'gamemode', 'social.ts'), 'utf8');
const ASKER = 0xff000a01, ASKED = 0xff000a02;
const people = { [ASKER]: { pid: 101, name: 'Asker Realname' }, [ASKED]: { pid: 202, name: 'Valdis Secretname' } };

function world() {
  const props = {};
  const mp = standInEngine({
    get: (id, k) => {
      if (id === 0 && k === 'onlinePlayers') return [ASKER, ASKED];
      if (k === 'profileId') return people[id] ? people[id].pid : 0;
      if (k === 'appearance') return people[id] ? { name: people[id].name } : null;
      const v = props[id] && props[id][k];
      return v === undefined ? null : JSON.parse(JSON.stringify(v));
    },
    set: (id, k, v) => { (props[id] = props[id] || {})[k] = JSON.parse(JSON.stringify(v)); },
  });
  const g = { console: { log: () => {} }, require, setInterval: () => 0, clearInterval: () => {}, mp,
              guard: (n, f) => f, Date, JSON, Object, Math, String, Number, Array };
  g.globalThis = g;
  vm.runInContext(SRC, vm.createContext(g), { filename: 'social.ts' });
  return g.__thornswoodSocial;
}
function fill(soc, actor) {
  const s = soc.stateOf(actor);
  for (let i = 0; i < soc.SOCIAL.mostFriends; i++) s.friends[1000 + i] = { name: 'F' + i, since: 1 };
  soc.write(actor, s);
}

// ---- the one asked has a full list ----------------------------------------
let soc = world();
fill(soc, ASKED);
yes('the asker does not know the name of the one asked to begin with', !/Valdis/.test(soc.nameInLine(ASKER, ASKED, true)));
let r = soc.befriend(ASKED, ASKER);
yes('a full list refuses the accept', !!r && r.mine === 'Your friends list is full.');
yes('the asker is told the list is full without the real name of the one asked',
    !!r && !/Valdis|Secretname/.test(r.theirs) && r.theirs === "A stranger's friends list is full.");
yes('and nobody is a friend after it', !soc.isFriend(ASKER, 202) && !soc.isFriend(ASKED, 101));

// ---- the asker has a full list --------------------------------------------
soc = world();
fill(soc, ASKER);
r = soc.befriend(ASKED, ASKER);
yes('a full list on the asker\'s side is said to the asker as theirs', !!r && r.theirs === 'Your friends list is full.');
yes('and the one asked is told it by the name the request introduced', !!r && r.mine === "Asker Realname's friends list is full.");

// ---- room on both sides ----------------------------------------------------
soc = world();
r = soc.befriend(ASKED, ASKER);
yes('with room on both lists the two are friends', r === null && soc.isFriend(ASKER, 202) && soc.isFriend(ASKED, 101));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
