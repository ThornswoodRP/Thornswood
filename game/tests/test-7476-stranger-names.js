'use strict';
/*
  test-7476-stranger-names.js

  Thornswood #7476, Patrick's suggestion on 29 Nov 2026: "have it show as
  stranger until than, let's just use the friend system for that if you get
  accepted you both learn each others name. If a request is sent to you it
  says what there name is so you can tell the difference and not all
  requests say stranger, it's like if they were to introduce themselves to
  you."

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js), the lines sent as the look prompt and the P
  panel send them. Brenna, Aldis and Corvin stand together in Whiterun's
  square, and none of them knows another.

    E  The engine: the gamemode turns known-only names on as it loads, and
       hands it each character's set of known actors, empty for strangers.
    S  Strangers: the look prompt's near list and the P panel's Near you
       call each other Stranger.
    P  A party invite from a stranger says "A stranger", and so do the
       asker's own lines and the answer.
    F  A friend request says the asker's name, the introduction; Accept
       makes them friends, and both learn the other's name: the look prompt,
       the P panel, the engine's sets (the name over the head) and the voice
       feed (the chat).
    R  Remove friend is one sided: the one who removed them forgets the
       name, the other still knows it.
    T  A trade with a stranger names the other Stranger in its lines and its
       window.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  What the engine does with the sets is the fork's (unit/KnownNamesTest.cpp),
  and what the voice service does with knows is
  voice/tests/test-7476-stranger-chat.js.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-7476-stranger-names.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const w = standIn.world({ name: 'stranger-names' });
const CITY = '1a26f:Skyrim.esm';         // Whiterun
function at(n) { return [20000 + 100 * n, -8000, -3500]; }
const BRENNA = w.person(0xff001e00, { profileId: 2000, name: 'Brenna', cell: CITY, pos: at(0) });
const ALDIS = w.person(0xff001e01, { profileId: 2001, name: 'Aldis', cell: CITY, pos: at(1) });
const CORVIN = w.person(0xff001e02, { profileId: 2002, name: 'Corvin', cell: CITY, pos: at(2) });
const ALL = [BRENNA, ALDIS, CORVIN];
ALL.forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
ALL.forEach(w.arrive);
w.run(30000);

const hex = function (a) { return (a >>> 0).toString(16); };
function said(a, line) { const n = w.heard(a).length; w.say(a, line); return w.heardSince(a, n).join(' | '); }
function heardSince(a, n) { return w.heardSince(a, n).join(' | '); }
function nearName(a, b) { const v = w.prop(a, 'thornswoodNear') || {}; const r = (v.w || {})[hex(b)]; return r ? r.n : undefined; }
function view(a) { w.run(1500); return w.prop(a, 'thornswoodSocialView') || {}; }
function panelName(a, b) { const r = (view(a).near || []).find(function (x) { return x.id === hex(b); }); return r ? r.name : undefined; }
function knownBy(a) { return Array.from(w.names.known.get(a >>> 0) || []); }
function feedRow(pid) {
  const posts = w.toVoice.filter(function (x) { return x.path === '/positions'; });
  const last = posts.length ? posts[posts.length - 1].body : null;
  return last ? (last.who || []).find(function (r) { return r.profileId === pid; }) : null;
}

// ------------------------------------------------------------- E. engine --
yes('E1 the gamemode turns known-only names on as it loads', w.names.onlyKnown === true);
yes('E2 and hands the engine each stranger\'s set, empty (' + JSON.stringify(knownBy(BRENNA)) + ')',
    w.names.known.has(BRENNA >>> 0) && knownBy(BRENNA).length === 0 && knownBy(ALDIS).length === 0);

// ---------------------------------------------------------- S. strangers --
yes('S1 the look prompt calls a stranger Stranger, both ways',
    nearName(BRENNA, ALDIS) === 'Stranger' && nearName(ALDIS, BRENNA) === 'Stranger');
yes('S2 and so does Near you on P', panelName(BRENNA, ALDIS) === 'Stranger');
const f0 = feedRow(2000);
yes('S3 the voice feed says Brenna knows nobody (' + JSON.stringify(f0 && f0.knows) + ')',
    !!f0 && Array.isArray(f0.knows) && f0.knows.length === 0);

// ------------------------------------------------------- P. a party ask --
let n = w.heard(ALDIS).length;
let line = said(BRENNA, '/party ' + hex(ALDIS));
yes('P1 the asker is told they asked a stranger (' + line + ')', /^Asked a stranger\./.test(line));
yes('P2 the one asked is told a stranger asks (' + heardSince(ALDIS, n) + ')',
    /A stranger is asking you to join their party/.test(heardSince(ALDIS, n)) && !/Brenna/.test(heardSince(ALDIS, n)));
const po = view(ALDIS).offer;
yes('P3 the prompt names the asker Stranger (' + JSON.stringify(po) + ')', !!po && po.kind === 'party' && po.name === 'Stranger');
n = w.heard(BRENNA).length;
said(ALDIS, '/no');
yes('P4 and the no comes back from a stranger (' + heardSince(BRENNA, n) + ')',
    /A stranger said no/.test(heardSince(BRENNA, n)) && !/Aldis/.test(heardSince(BRENNA, n)));

// ---------------------------------------------------- F. a friend request --
n = w.heard(ALDIS).length;
line = said(BRENNA, '/friend ' + hex(ALDIS));
yes('F1 a friend request introduces the asker by name (' + heardSince(ALDIS, n) + ')',
    /Brenna wants to be friends/.test(heardSince(ALDIS, n)));
const fo = view(ALDIS).offer;
yes('F2 and the prompt says the name, so not every ask says Stranger (' + JSON.stringify(fo) + ')',
    !!fo && fo.kind === 'friend' && fo.name === 'Brenna');
yes('F3 the asker still knows only that they asked a stranger (' + line + ')', /^Asked a stranger\./.test(line));
n = w.heard(BRENNA).length;
line = said(ALDIS, '/yes');
yes('F4 Accept: Aldis is told they are friends with Brenna (' + line + ')', /You and Brenna are friends/.test(line));
yes('F5 and Brenna learns his name (' + heardSince(BRENNA, n) + ')', /Aldis accepted\. You are friends\./.test(heardSince(BRENNA, n)));
w.run(3000);
yes('F6 both look prompts say the other\'s name',
    nearName(BRENNA, ALDIS) === 'Aldis' && nearName(ALDIS, BRENNA) === 'Brenna');
yes('F7 and Near you on P', panelName(BRENNA, ALDIS) === 'Aldis' && panelName(ALDIS, BRENNA) === 'Brenna');
yes('F8 the engine is told each knows the other, for the name over the head (' +
    JSON.stringify(knownBy(BRENNA)) + ', ' + JSON.stringify(knownBy(ALDIS)) + ')',
    knownBy(BRENNA).length === 1 && knownBy(BRENNA)[0] === (ALDIS >>> 0) &&
    knownBy(ALDIS).length === 1 && knownBy(ALDIS)[0] === (BRENNA >>> 0));
yes('F9 Corvin is still a stranger to both, and they to him',
    nearName(BRENNA, CORVIN) === 'Stranger' && nearName(CORVIN, BRENNA) === 'Stranger' && knownBy(CORVIN).length === 0);
const f1 = feedRow(2000), f2 = feedRow(2001);
yes('F10 the voice feed says each knows the other, for the chat (' + JSON.stringify(f1 && f1.knows) + ')',
    !!f1 && JSON.stringify(f1.knows) === '[2001]' && !!f2 && JSON.stringify(f2.knows) === '[2000]');

// ------------------------------------------------------- R. remove friend --
said(BRENNA, '/friend remove 2001');
w.run(3000);
yes('R1 the one who removed a friend is back to Stranger for them',
    nearName(BRENNA, ALDIS) === 'Stranger' && knownBy(BRENNA).length === 0);
yes('R2 and the other still knows the name, as unfriending is one sided',
    nearName(ALDIS, BRENNA) === 'Brenna' && knownBy(ALDIS).length === 1);

// -------------------------------------------------------------- T. trade --
said(BRENNA, '/trade ' + hex(CORVIN));
n = w.heard(BRENNA).length;
const cn = w.heard(CORVIN).length;
said(CORVIN, '/yes');
yes('T1 a trade with a stranger says Stranger to each (' + heardSince(BRENNA, n) + ' / ' + heardSince(CORVIN, cn) + ')',
    /Trading with Stranger\./.test(heardSince(BRENNA, n)) && /Trading with Stranger\./.test(heardSince(CORVIN, cn)));
const tv = w.prop(BRENNA, 'thornswoodTrade') || {};
yes('T2 and the trade window names them Stranger (' + JSON.stringify(tv.them) + ')', tv.them === 'Stranger');
n = w.heard(CORVIN).length;
said(BRENNA, '/trade cancel');
yes('T3 and calling it off is said by a stranger (' + heardSince(CORVIN, n) + ')',
    /Stranger called the trade off/.test(heardSince(CORVIN, n)));

t.done(w);
