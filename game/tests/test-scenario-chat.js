'use strict';
/*
  test-scenario-chat.js

  Scenario: systems/chat.md

  #5198. The lines the game server says for people, end to end: the WHOLE
  of game/gamemode.js over the stand-in server (tests/stand-in-server.js),
  every step a message the engine sends in the order it sends them. A typed
  /roll reaches the gamemode through the voice queue, and what each person
  is told comes back from it, as on the live server. A plain line, /me,
  /do, /w, /s and /ooc never reach the game server: the voice service says
  them, /ooc's reach, brackets, cut, usage line and silence included
  (voice/voice-server.js, voice/tests/test-local-chat.js, #4238), and the
  line above the head is the game's.

  Brenna and Aldis stand 15 metres apart in Whiterun's square. Corvin is 70
  metres off across it. Dagny is in the house beside them, at the same
  spot, in another cell. Sam is staff.

    D  /roll: the server rolls it, and the same people /ooc reaches see it,
       Aldis as "A stranger", since they are not friends (#10662):
       Brenna and Aldis, not Corvin, out of reach, nor Dagny, in another
       cell. /roll alone is a twenty; d6x3 is three six sided dice, each
       shown, with the total; past 12 dice only the total. 1001 sides is
       refused.
    E  Staff silence Brenna: her /roll reaches nobody, and she is told how
       long is left. After the minutes run out she is heard again.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-chat.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const w = standIn.world({ name: 'chat', settings: { thornswoodDevs: [1006] } });
const CITY = '1a26f:Skyrim.esm';         // Whiterun
const HOUSE = '165a7:Skyrim.esm';        // a house off the square
const BRENNA = w.person(0xff001100, { profileId: 1000, name: 'Brenna', cell: CITY, pos: [20000, -8000, -3500] });
const ALDIS = w.person(0xff001101, { profileId: 1001, name: 'Aldis', cell: CITY, pos: [21000, -8000, -3500] });
const CORVIN = w.person(0xff001102, { profileId: 1002, name: 'Corvin', cell: CITY, pos: [26000, -8000, -3500] });
const DAGNY = w.person(0xff001103, { profileId: 1003, name: 'Dagny', cell: HOUSE, pos: [20000, -8000, -3500] });
const SAM = w.person(0xff001104, { profileId: 1006, name: 'Sam', cell: '3c:Skyrim.esm', pos: [0, 0, 0] });
const ALL = [BRENNA, ALDIS, CORVIN, DAGNY, SAM];

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
ALL.forEach(w.arrive);
w.run(30000);

function last(a) { const h = w.heard(a); return h.length ? h[h.length - 1] : ''; }
/* Who heard exactly this line since the marks were taken. */
function marks() { const m = {}; ALL.forEach(function (a) { m[a] = w.heard(a).length; }); return m; }
/*
  Who heard Brenna's roll whose words follow her name: she reads her own name,
  and Aldis, who is not her friend, reads "A stranger" (#10662).
*/
function rolledTo(m, rest) {
  return ALL.filter(function (a) {
    const got = w.heardSince(a, m[a]);
    return got.indexOf((a === BRENNA ? 'Brenna' : 'A stranger') + rest) >= 0;
  }).map(function (a) { return w.row(a).appearance.name; }).join(',');
}
function heardBy(m, line) {
  return ALL.filter(function (a) { return w.heardSince(a, m[a]).indexOf(line) >= 0; })
    .map(function (a) { return w.row(a).appearance.name; }).join(',');
}

// ------------------------------------------------------------ D. the dice --
w.dice(0.5);
let m = marks();
w.say(BRENNA, '/roll');
yes('D1 /roll alone is a twenty, rolled by the server, to the same people /ooc reaches (' + rolledTo(m, ' rolls 20: 11') + ')',
    rolledTo(m, ' rolls 20: 11') === 'Brenna,Aldis' && heardBy(m, 'Brenna rolls 20: 11') === 'Brenna');
m = marks();
w.say(BRENNA, '/r d6x3');
yes('D2 d6x3 is three six sided dice, each shown, with the total (' + last(BRENNA) + ')',
    rolledTo(m, ' rolls 3x6: 4 + 4 + 4 = 12') === 'Brenna,Aldis');
m = marks();
w.say(BRENNA, '/roll 10x13');
yes('D3 past 12 dice only the total (' + last(BRENNA) + ')', rolledTo(m, ' rolls 13x10: 78') === 'Brenna,Aldis');
m = marks();
w.say(BRENNA, '/roll 1001');
yes('D4 1001 sides is refused, and nobody sees a roll (' + last(BRENNA) + ')',
    /^The number is the sides/.test(last(BRENNA)) && w.heardSince(ALDIS, m[ALDIS]).length === 0);
w.dice(null);

// --------------------------------------------------------- E. silence --
w.say(SAM, '/silence Brenna 5 shouting over a scene');
yes('E1 Sam silences Brenna for 5 minutes, and she is told (' + last(BRENNA) + ')',
    /^Silenced by staff: 5 min\. Reason: shouting over a scene\.$/.test(last(BRENNA)));
m = marks();
w.say(BRENNA, '/roll');
yes('E2 her /roll reaches nobody, and she is told how long is left (' + last(BRENNA) + ')',
    w.heardSince(ALDIS, m[ALDIS]).length === 0 && /^Silenced: [45]:\d\d left\. Not sent\.$/.test(last(BRENNA)));
w.run(5 * 60 * 1000);
w.dice(0.5);
m = marks();
w.say(BRENNA, '/roll');
yes('E4 once the minutes run out she is heard again (' + rolledTo(m, ' rolls 20: 11') + ')', rolledTo(m, ' rolls 20: 11') === 'Brenna,Aldis');
w.dice(null);

// ---------------------------------------------------------------- Party --
const social = w.box().__thornswoodSocial;
social.joinParty(1000, 1002);
social.joinParty(1000, 1003);
let sent = w.said.length;
w.say(BRENNA, '/p Meet at the gate');
let partyLines = w.said.slice(sent).filter(line => line.channel === 'party');
yes('party text is private across cells, uses known names and echoes to the sender',
  partyLines.length === 3 && partyLines.some(line => line.profileId === 1000 && line.text === 'Brenna: Meet at the gate') &&
  partyLines.some(line => line.profileId === 1002 && line.text === 'Stranger: Meet at the gate') &&
  partyLines.some(line => line.profileId === 1003 && line.text === 'Stranger: Meet at the gate'));
social.toggleText(CORVIN, 1000, 'Brenna');
sent = w.said.length;
w.say(BRENNA, '/p Keep moving');
partyLines = w.said.slice(sent).filter(line => line.channel === 'party');
yes('a member who muted the sender receives no party text', partyLines.length === 2 &&
  !partyLines.some(line => line.profileId === 1002));
social.leaveParty(1003);
sent = w.said.length;
w.say(BRENNA, '/p Still here');
partyLines = w.said.slice(sent).filter(line => line.channel === 'party');
yes('a former member no longer receives party text', partyLines.length === 1 && partyLines[0].profileId === 1000);
sent = w.said.length;
w.say(ALDIS, '/p No party');
yes('a non-member receives only their own explanation', w.said.slice(sent).filter(line => line.channel === 'party').length === 0 &&
  last(ALDIS) === 'You are not in a party.');
sent = w.said.length;
w.relayCommand({profileId:1000, text:'/p Forged', proven:false});
yes('unproven commands never send party text', w.said.slice(sent).filter(line => line.channel === 'party').length === 0);
w.say(SAM, '/silence Brenna 1m30s abusing party chat');
sent = w.said.length;
w.say(BRENNA, '/p Silenced');
yes('staff silence stops party text', w.said.slice(sent).filter(line => line.channel === 'party').length === 0);

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error (' + w.logged(/\] on[A-Z][A-Za-z]+ threw/).slice(0, 2).join(' | ') + ')',
    w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
t.done(w);
