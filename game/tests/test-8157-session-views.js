'use strict';
/*
  test-8157-session-views.js

      node game/tests/test-8157-session-views.js

  #8157. The journals view copies the title and text of every page a friend
  shares with you onto a property of your character, and every property the
  gamemode made was saved with the character. The view is rebuilt only while
  you are on, so after a logoff the saved copy kept a friend's page through an
  unshare, an unfriend or the friend's deletion request.

  The engine now has session properties (skymp #270): sent like any other,
  never saved, forgotten when the person disconnects or moves to another
  character. This lifts the real social block out of game/gamemode.js and
  runs its tick over a stand-in engine that keeps session properties apart
  from what it saves and forgets them at a disconnect, as the fork does, and
  checks:

    A  the four views (near list, party list, P panel, journals) are made as
       session properties the owner sees, and the record of friends, mutes
       and journals is not;
    B  while the reader is on, the shared page reaches their game, and
       nothing saved on the reader's character holds a word of it, then or
       after they log off;
    C  a reader back on a new connection, even one no pass saw them leave,
       is sent all four views again on the first pass, and the same
       connection is sent nothing that did not change.

  GM points it at another copy of gamemode.js. Read only.
*/
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');

const SRC = process.env.GM || path.join(__dirname, '..', '..', 'game', 'gamemode.js');
const gm = fs.readFileSync(SRC, 'utf8').replace(/\r/g, '');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const SOCIAL = (function () {
  const i = gm.indexOf('// ==== thornswood social:');
  const j = gm.indexOf('// ==== end thornswood social ====', i);
  return (i >= 0 && j > i) ? gm.slice(i, j) : null;
})();
yes('the social block is where this reads it', !!SOCIAL);
if (!SOCIAL) { done(); } else {

// ---------------------------------------------------- the stand-in engine --
const made = {};        // property name -> options
const saved = {};       // form id -> { name: value }: what a save writes
const session = {};     // form id -> { name: value }: never saved
const sent = [];        // [form id, name] for each value sent to a game
const connection = {};  // form id -> { user, guid } while on
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const STANDARD = { profileId: true, appearance: true, pos: true, worldOrCellDesc: true, angle: true };

const mp = standInEngine({
  makeProperty(name, options) { made[name] = options; },
  get(id, key) {
    if (id === 0 && key === 'onlinePlayers') { return Object.keys(connection).map(Number); }
    if (made[key] && made[key].isSession) { return copy((session[id] || {})[key]); }
    return copy((saved[id] || {})[key]);
  },
  set(id, key, v) {
    if (!made[key] && !STANDARD[key]) { throw new Error('Property \'' + key + '\' doesn\'t exist'); }
    const where = made[key] && made[key].isSession ? session : saved;
    if (!where[id]) { where[id] = {}; }
    const before = JSON.stringify(where[id][key]);
    where[id][key] = copy(v);
    if (before !== JSON.stringify(v) && made[key] && made[key].isVisibleByOwner && connection[id]) {
      sent.push([id, key]);
    }
  },
  getUserByActor(id) { return connection[id] ? connection[id].user : -1; },
  getUserGuid(user) {
    for (const id in connection) { if (connection[id].user === user) { return connection[id].guid; } }
    return '';
  },
  setNamesKnownOnly() { },
  setKnownNames() { }
});
// The fork's PartOne: a disconnect forgets the actor's session properties.
function connect(id, user, guid) { connection[id] = { user, guid }; }
function disconnect(id) { delete connection[id]; delete session[id]; }

const A = 0xff000001, B = 0xff000002;   // A shares a page with B
const PA = 101, PB = 102;
const WORDS = 'the words only a friend may read';
saved[A] = {
  profileId: PA, appearance: { name: 'Ash', raceId: 7 }, worldOrCellDesc: 'town:X.esm', pos: [0, 0, 0],
  thornswoodSocial: {
    friends: { [PB]: { name: 'Birch', since: 1 } }, muted: {},
    journals: [{ id: 'j1', title: 'Diary', shared: {},
      pages: [{ id: 'p1', title: 'Kept close', text: WORDS, at: 1, shared: { [PB]: true } }] }],
    at: 1
  }
};
saved[B] = {
  profileId: PB, appearance: { name: 'Birch', raceId: 7 }, worldOrCellDesc: 'town:X.esm', pos: [10, 0, 0],
  thornswoodSocial: { friends: { [PA]: { name: 'Ash', since: 1 } }, muted: {}, journals: [], at: 1 }
};
connect(A, 1, 'guid-a');
connect(B, 2, 'guid-b1');

const g = {};
let clock = 1700000000000;
new Function('globalThis', 'mp', 'Date', 'console', 'setInterval', 'clearInterval', 'guard', 'say', 'notify', SOCIAL)(
  g, mp, { now: () => clock }, { log() { } },
  () => 1, () => { }, (n, f) => f, () => { }, () => { });
const S = g.__thornswoodSocial;
yes('the social block loads and hands out its tick', !!(S && S.tick));
if (!(S && S.tick)) { done(); } else {
function pass1() { sent.length = 0; S.tick(); clock += S.SOCIAL.nearEvery; return sent.slice(); }

// A: what is a session property.
const VIEWS = ['thornswoodNear', 'thornswoodPartyAt', 'thornswoodSocialView', 'thornswoodSocialJournals', 'thornswoodSocialCommands'];
for (const name of VIEWS) {
  yes('A  ' + name + ' is a session property its owner sees, and nobody else',
    !!made[name] && made[name].isSession === true && made[name].isVisibleByOwner === true &&
    made[name].isVisibleByNeighbors === false);
}
yes('A  the record of friends, mutes and journals (thornswoodSocial) is saved',
  !!made.thornswoodSocial && !made.thornswoodSocial.isSession);

// B: the reader is on, then logs off.
const savedHasWords = (id) => JSON.stringify(saved[id] || {}).indexOf(WORDS) >= 0;
pass1();
const view = (session[B] || {}).thornswoodSocialJournals;
const reached = !!view && JSON.stringify(view.shared || []).indexOf(WORDS) >= 0;
yes('B  while the reader is on, the shared page reaches their game', reached &&
  sent.some((x) => x[0] === B && x[1] === 'thornswoodSocialJournals'));
yes('B  and nothing saved on the reader\'s character holds a word of it', !savedHasWords(B));
disconnect(B);
pass1();
yes('B  after the reader logs off, still nothing saved on their character holds it', !savedHasWords(B));
// The sharer takes it back while the reader is away.
const rec = S.stateOf(A);
rec.journals[0].pages[0].shared = {};
S.write(A, rec);
pass1();
yes('B  nor anything the engine keeps for them while they are away',
  JSON.stringify(session[B] || {}).indexOf(WORDS) < 0 && !savedHasWords(B));

// C: back on a new connection.
connect(B, 3, 'guid-b2');
let out = pass1();
const toB = new Set(out.filter((x) => x[0] === B).map((x) => x[1]));
yes('C  a reader back on is sent the journals, the P panel and the near list on the first pass (' +
    [...toB].join(', ') + ')',
  toB.has('thornswoodSocialJournals') && toB.has('thornswoodSocialView') && toB.has('thornswoodNear'));
yes('C  and the page taken back is not in what they are sent',
  JSON.stringify(((session[B] || {}).thornswoodSocialJournals || {}).shared || []).indexOf(WORDS) < 0);
out = pass1();
yes('C  the same connection is sent nothing that did not change', !out.some((x) => x[0] === B));
// A relog no pass saw: the engine forgot, the reader is on again before the next pass.
disconnect(B);
connect(B, 4, 'guid-b3');
out = pass1();
const again = new Set(out.filter((x) => x[0] === B).map((x) => x[1]));
yes('C  a relog between two passes is sent all its views again (' + [...again].join(', ') + ')',
  again.has('thornswoodSocialJournals') && again.has('thornswoodSocialView') && again.has('thornswoodNear'));

done();
}
}
