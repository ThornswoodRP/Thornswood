'use strict';
/*
  test-10471-founding.js

  Scenario: systems/factions.md

  A party founds a faction of its own (game/gamemode/founding.ts), end to end:
  the WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js). A button on the pages is a /group-v1 line, the
  answer to a prompt is /yes or /no, and what the pages draw is what the
  server writes into thornswoodOfficeView. What is kept is private/books.json.

  Corvus leads a party of six at Whiterun: Imani, Kesh, Selene, Torvald and
  Uthgar. Sam is a Gamemaster, Mod a Discord Moderator and Uthgar a Loremaster.

    A  Asking: only a party's leader, only with five in it, with a kind, a
       name nobody has and what it is for. Each one standing with the leader
       gets the prompt; one who is far off is not asked.
    B  Agreeing: a no, a yes, a yes from somebody who walked off meanwhile,
       and one that ran out. It goes to staff only with five who agreed and
       stand together; other words are agreed to anew.
    C  Staff: only a Gamemaster, a Loremaster or the Council, nobody who is
       part of it; a refusal says why, the leader is told, changes the name
       and sends it again without asking the five; another kind needs them.
    D  Approved: a faction with the five in it, its leader's, with no Discord
       role; somebody who joined another meanwhile is not in it. With fewer
       than five left it is not approved.
    E  The people of a cult hold the Daedric Cults' magic, a gang's do not.
    F  A new name waits for staff and the rest of the look does not.
    G  Handing over: the member says yes. Staff cannot be given it.
    H  A restart keeps the requests, and somebody who was away is told once.
    I  Thirty days with nobody of it in the world ends it.
    J  A deleted character is out of the requests.
    K  A saved register that is not right is refused.
    Z  Nothing threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-10471-founding.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const NAMES = { 1000: 'Corvus', 1001: 'Imani', 1002: 'Kesh', 1003: 'Selene', 1004: 'Torvald', 1005: 'Uthgar', 1006: 'Ysolda', 1008: 'Mod', 1009: 'Sam' };
const accounts = {};
Object.keys(NAMES).forEach(function (p) { accounts[p] = 'acct-' + NAMES[p].toLowerCase(); });
const w = standIn.world({ name: 'founding', files: { 'private/allowed.json': {
  profiles: Object.keys(NAMES).map(Number), accounts: accounts,
  businessOwnerProfiles: [1006], staffRoleProfiles: [1005, 1008, 1009],
  people: Object.keys(NAMES).map(function (p) {
    return { id: accounts[p], name: NAMES[p].toLowerCase() + '_dc', profiles: [Number(p)], roles: { 1005: ['Loremaster'], 1008: ['Discord Moderator'], 1009: ['Gamemaster'] }[p] || [] };
  })
} } });
const CITY = '1a26f:Skyrim.esm';
function at(dx) { return [20000 + dx, -8000, -3500]; }
const who = {};
Object.keys(NAMES).forEach(function (p, i) {
  who[p] = w.person(0xff001700 + i, { profileId: Number(p), name: NAMES[p], cell: CITY, pos: at(40 * i) });
  w.row(who[p]).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() };
});
const CORVUS = who[1000], IMANI = who[1001], KESH = who[1002], SELENE = who[1003], TORVALD = who[1004], UTHGAR = who[1005], YSOLDA = who[1006], MOD = who[1008], SAM = who[1009];

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
Object.keys(who).forEach(function (p) { w.arrive(who[p]); });
w.run(30000);

let LAST = '';
function send(a) {
  const before = w.heard(a).length;
  w.say(a, '/group-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments, 1)));
  return (LAST = w.heardSince(a, before).join(' '));
}
function say(a, line) { const before = w.heard(a).length; w.say(a, line); w.run(300); return (LAST = w.heardSince(a, before).join(' ')); }
function view(a) { w.run(6000); return w.prop(a, 'thornswoodOfficeView') || { rows: [], can: {} }; }
function founding(a) { return view(a).founding || {}; }
function state(pid) { return ((founding(CORVUS).people || []).find(function (p) { return p.pid === pid; }) || {}).state; }
function kept() { return w.readPrivate('books.json'); }
function book(name) { return kept().books.find(function (b) { return b.name === name; }); }
function ask(name) { return (kept().asks || []).find(function (a) { return a.name === name; }); }
function prompt(a) { return (w.prop(a, 'thornswoodSocialView') || {}).offer || {}; }
function join(a) { say(CORVUS, '/party ' + a.toString(16)); say(a, '/yes'); }
const NAME = 'The Red Lantern Band', ABOUT = 'We hold the road north of Whiterun.';

// ------------------------------------------------------------- A. asking --
yes('A1 somebody in no party has nothing to found (' + send(CORVUS, 'gather', 'bandits', NAME, ABOUT) + ')', LAST === 'The leader of a party founds a faction.' && !view(CORVUS).founding);
[IMANI, KESH, SELENE].forEach(join);
yes('A2 four are not enough (' + send(CORVUS, 'gather', 'bandits', NAME, ABOUT) + ')', LAST === 'A faction needs 5 in the party.' && founding(CORVUS).count === 4 && founding(CORVUS).need === 5);
[TORVALD, UTHGAR].forEach(join);
yes('A3 a member does not ask, and is shown nothing (' + send(IMANI, 'gather', 'bandits', NAME, ABOUT) + ')', LAST === 'The leader of a party founds a faction.' && !view(IMANI).founding);
yes('A4 three kinds: ' + founding(CORVUS).kinds.map(function (k) { return k[1]; }).join(', '), founding(CORVUS).kinds.map(function (k) { return k[1]; }).join() === 'Bandit Gang,Daedric Cult,Other');
yes('A5 a kind that is none (' + send(CORVUS, 'gather', 'pirates', NAME, ABOUT) + ')', LAST === 'Pick what kind of faction it is.');
yes('A6 no name (' + send(CORVUS, 'gather', 'bandits', ' ', ABOUT) + ')', LAST === 'A name is needed.');
yes('A7 nothing it is for (' + send(CORVUS, 'gather', 'bandits', NAME, '') + ')', LAST === 'Say what it is for.');
send(YSOLDA, 'found', 'business', 'The Bee');
yes('A8 a name a business has (' + send(CORVUS, 'gather', 'bandits', 'the bee', ABOUT) + ')', LAST === 'Another faction or business has that name.');
w.moveTo(TORVALD, CITY, at(9000));
yes('A9 the ones there are asked (' + send(CORVUS, 'gather', 'bandits', NAME, ABOUT) + ')', LAST === '' && state(1001) === 'asked' && state(1004) === 'far' && state(1000) === 'leader');
yes('A10 the prompt says what they are asked (' + JSON.stringify(prompt(IMANI)) + ')', prompt(IMANI).kind === 'found' && prompt(IMANI).about === 'a bandit gang called ' + NAME && !prompt(TORVALD).kind);

// ----------------------------------------------------------- B. agreeing --
yes('B1 Imani agrees (' + say(IMANI, '/yes') + ')', LAST === 'You agreed to found ' + NAME + '.' && state(1001) === 'yes');
yes('B2 Kesh does not', say(KESH, '/no') === '' && state(1002) === 'no');
w.moveTo(SELENE, CITY, at(9000));
yes('B3 Selene walked off meanwhile, so her yes is not one (' + say(SELENE, '/yes') + ')', LAST === 'You have to stand together. Ask them to send it again.' && state(1003) === 'far');
w.moveTo(SELENE, CITY, at(120)); w.moveTo(TORVALD, CITY, at(160));
yes('B4 two who agreed are not five (' + send(CORVUS, 'sendask') + ')', LAST === '5 of you have to agree, and stand together.' && !(kept().asks || []).length);
w.run(46000);
yes('B5 Uthgar let it run out', state(1005) === 'late' && say(UTHGAR, '/yes') === 'Nobody has asked you anything.');
send(CORVUS, 'gather', 'bandits', NAME, ABOUT);
yes('B6 asked again, whoever agreed is not asked twice', !prompt(IMANI).kind && prompt(KESH).kind === 'found' && prompt(TORVALD).kind === 'found');
[KESH, SELENE, TORVALD].forEach(function (a) { say(a, '/yes'); });
yes('B7 five agreed and are there', founding(CORVUS).ready === true);
w.moveTo(TORVALD, CITY, at(9000));
yes('B8 one of them leaves, and it is four again (' + send(CORVUS, 'sendask') + ')', /^5 of you/.test(LAST) && founding(CORVUS).ready === false);
w.moveTo(TORVALD, CITY, at(160));
send(CORVUS, 'gather', 'bandits', NAME, ABOUT + ' Merchants pay us.');
yes('B9 other words are agreed to anew', state(1001) === 'asked' && founding(CORVUS).ready === false);
[IMANI, KESH, SELENE, TORVALD, UTHGAR].forEach(function (a) { say(a, '/yes'); });
yes('B10 it goes to staff (' + send(CORVUS, 'sendask') + ')', LAST === NAME + ' is with staff.' && ask(NAME).state === 'staff' && ask(NAME).people.length === 6);
yes('B11 the leader sees that it is, and asks for no other (' + send(CORVUS, 'gather', 'bandits', 'Another', ABOUT) + ')',
    founding(CORVUS).ask.state === 'staff' && LAST === 'You are on a request that is with staff.');
yes('B12 the staff channel and a Gamemaster in the world hear of it (' + w.heard(SAM).slice(-1)[0] + ')',
    /Corvus asks to found The Red Lantern Band, a bandit gang\. It is on Businesses and Factions, under Staff\./.test(w.heard(SAM).slice(-1)[0]) &&
    !/Lantern/.test(w.heard(MOD).join()) && w.logged(/Corvus \(profile 1000\) factionask/).length === 1);

// -------------------------------------------------------------- C. staff --
function waiting(a) { return (view(a).asks || []).find(function (r) { return r.name === NAME; }) || {}; }
const seen = waiting(SAM);
yes('C1 a Gamemaster sees who, what and their Discord names (' + JSON.stringify(seen.people[0]) + ')',
    seen.may === true && seen.kindName === 'Bandit Gang' && seen.about === ABOUT + ' Merchants pay us.' && seen.by === 'Corvus' && seen.people[0].discord === 'corvus_dc' && seen.stops === '');
yes('C2 a Discord Moderator sees it and does not answer it (' + send(MOD, 'approve', seen.id) + ')', waiting(MOD).may === false && LAST === 'A Gamemaster, a Loremaster or the Council answers it.');
yes('C3 the Loremaster who is one of them does not either (' + send(UTHGAR, 'approve', seen.id) + ')', waiting(UTHGAR).own === true && /You are part of that request/.test(LAST));
yes('C4 nor somebody who is not staff (' + send(YSOLDA, 'approve', seen.id) + ')', !view(YSOLDA).asks && /^A Gamemaster/.test(LAST) && !book(NAME));
yes('C5 a refusal needs a reason (' + send(SAM, 'refuse', seen.id, ' ') + ')', LAST === 'Say why, so they can change it.');
yes('C6 it is refused, and Corvus is told why (' + w.heard(CORVUS).slice(-1)[0] + ')', send(SAM, 'refuse', seen.id, 'The name is taken in the lore.') === '' &&
    w.heard(CORVUS).slice(-1)[0] === 'Staff refused ' + NAME + ': The name is taken in the lore.');
yes('C7 his page says why too', founding(CORVUS).ask.state === 'refused' && founding(CORVUS).ask.why === 'The name is taken in the lore.' && founding(CORVUS).ask.stands === true);
yes('C8 another kind needs the five again (' + send(CORVUS, 'askagain', 'cult', NAME, ABOUT) + ')', LAST === 'Another kind of faction needs 5 of you to agree again.');
w.moveTo(IMANI, CITY, at(9000));
yes('C9 another name does not, wherever they are (' + send(CORVUS, 'askagain', 'bandits', 'The Lantern Road', ABOUT) + ')', LAST === 'The Lantern Road is with staff.' && !ask(NAME) && ask('The Lantern Road').people.length === 6);
w.moveTo(IMANI, CITY, at(40));

// ----------------------------------------------------------- D. approved --
const id = ask('The Lantern Road').id;
yes('D1 Sam approves it (' + send(SAM, 'approve', id) + ')', LAST === '' && !(kept().asks || []).length);
const gang = book('The Lantern Road'), KEY = 'book:' + gang.id;
yes('D2 it is Corvus\'s, with everybody who agreed, and has no Leader role', gang.owner === 1000 && gang.founded === 'bandits' && gang.leader === undefined && gang.members.length === 6 && Object.keys(kept().told).length === 0);
yes('D3 they are told (' + w.heard(KESH).slice(-1)[0] + ')', w.heard(KESH).slice(-1)[0] === 'Staff approved The Lantern Road, and you are in it.' && /under Office/.test(w.heard(CORVUS).slice(-1)[0]));
const mine = view(CORVUS).rows.find(function (r) { return r.key === KEY; });
yes('D4 it is on his Office pages, and Discord Officer is not among what he can give', mine.owner === true && mine.founded === 'Bandit Gang' && mine.canHand === true && mine.grant.indexOf('Officer') < 0);
yes('D5 nobody outside it is shown it', !view(YSOLDA).rows.some(function (r) { return r.key === KEY; }));
yes('D6 he founds no second one (' + founding(CORVUS).why + ')', founding(CORVUS).why === 'You are in a faction already.');

// Fewer than five are free when staff look: a cult asked for by five, one of whom joins the gang meanwhile.
say(CORVUS, '/party disband');
[IMANI, KESH, SELENE, TORVALD].forEach(function (a) { send(a, 'leave', KEY); });
function joinTo(lead, a) { say(lead, '/party ' + a.toString(16)); say(a, '/yes'); }
[KESH, SELENE, TORVALD, YSOLDA].forEach(function (a) { joinTo(IMANI, a); });
function cult() {
  send(IMANI, 'gather', 'cult', 'The Dusk Circle', 'We serve Vaermina.');
  [KESH, SELENE, TORVALD, YSOLDA].forEach(function (a) { say(a, '/yes'); });
  return send(IMANI, 'sendask');
}
yes('D7 Imani asks for a cult (' + cult() + ')', LAST === 'The Dusk Circle is with staff.');
send(CORVUS, 'invite', KEY, YSOLDA.toString(16)); say(YSOLDA, '/yes');
yes('D8 one of the five joined the gang, so it cannot be approved (' + send(SAM, 'approve', ask('The Dusk Circle').id) + ')',
    LAST === 'Fewer than 5 of them are still free to join.' && !book('The Dusk Circle'));
const short = view(SAM).asks[0];
yes('D9 and the page says who', short.stops === LAST && short.people.filter(function (p) { return !p.free; }).map(function (p) { return p.name; }).join() === 'Ysolda');
send(YSOLDA, 'leave', KEY);
yes('D10 free again, it is (' + send(SAM, 'approve', ask('The Dusk Circle').id) + ')', LAST === '' && !(ask('The Dusk Circle') || {}).id);

// -------------------------------------------------------------- E. magic --
const books = function () { return w.box().__thornswoodBooks; };
yes('E1 the cult\'s people hold the Daedric Cults\' magic, the gang\'s none', books().factionsOf(1002).join() === 'Daedric Cults Leader' && books().factionsOf(1000).length === 0);
yes('E2 and learn it: the college reads them as cultists', w.box().__thornswoodCollege.traditionsOf(KESH).join() === 'daedric' && w.box().__thornswoodCollege.traditionsOf(CORVUS).length === 0);

// --------------------------------------------------------------- F. name --
const CULT = 'book:' + book('The Dusk Circle').id, LOOK = { short: 'Dusk', motto: 'Sleep', letter: '', sigil: 'moon', colours: ['#d9b25f', '#8a6a34', '#1b1408'], hall: '', taking: 'invite' };
yes('F1 a new name waits for staff, the rest does not (' + send(IMANI, 'look', CULT, Object.assign({ name: 'The Bee' }, LOOK)) + ')', LAST === 'Another faction or business has that name.' && !book('The Dusk Circle').look);
yes('F2 (' + send(IMANI, 'look', CULT, Object.assign({ name: 'The Long Dream' }, LOOK)) + ')', LAST === 'Saved. The name is with staff.' && book('The Dusk Circle').look.motto === 'Sleep' && ask('The Long Dream').what === 'name');
yes('F3 her Overview says so', view(IMANI).rows.find(function (r) { return r.key === CULT; }).newName.state === 'staff');
yes('F4 staff refuse it, with the old name kept (' + send(SAM, 'refuse', ask('The Long Dream').id, 'Too close to another.') + ')', !!book('The Dusk Circle') && ask('The Long Dream').state === 'refused' && /refused the name The Long Dream: Too close/.test(w.heard(IMANI).slice(-1)[0]));
send(IMANI, 'look', CULT, Object.assign({ name: 'The Waking Dream' }, LOOK));
yes('F5 another is asked for in its place, and approved (' + send(SAM, 'approve', ask('The Waking Dream').id) + ')', !!book('The Waking Dream') && !kept().asks.length);

// ----------------------------------------------------- G. handing it over --
yes('G1 a member does not hand it over (' + send(KESH, 'handover', CULT, 1003) + ')', LAST === 'Its owner hands it over.');
yes('G2 Imani offers it to Kesh (' + send(IMANI, 'handover', CULT, 1002) + ')', LAST === 'You asked Kesh. They have 45 seconds.' && prompt(KESH).kind === 'hand' && prompt(KESH).about === 'The Waking Dream' && book('The Waking Dream').owner === 1001);
yes('G3 Kesh takes it (' + say(KESH, '/yes') + ')', LAST === 'The Waking Dream is yours now.' && book('The Waking Dream').owner === 1002 && book('The Waking Dream').account === 'acct-kesh');
yes('G4 Imani is a member who may leave now', view(IMANI).rows.find(function (r) { return r.key === CULT; }).leave === true);
yes('G5 nobody on staff is given one (' + send(CORVUS, 'handover', KEY, 1005) + ')', LAST === 'Nobody on staff leads a faction.');
yes('G6 staff hand one on (' + send(SAM, 'hand', CULT, 1001) + ')', LAST === 'Imani owns The Waking Dream now.' && book('The Waking Dream').owner === 1001);

// ------------------------------------------------------------- H. restart --
send(IMANI, 'look', CULT, Object.assign({ name: 'The Last Dream' }, LOOK));
yes('H1 the server restarts', w.restart().loaded);
w.arrive(SAM); w.run(30000);
yes('H2 the request is still there', view(SAM).asks.length === 1 && send(SAM, 'approve', view(SAM).asks[0].id) === '');
w.arrive(IMANI); w.run(30000);
yes('H3 Imani, who was away, is told once (' + w.heard(IMANI).filter(function (l) { return /The Last Dream now/.test(l); }).length + ')',
    w.heard(IMANI).filter(function (l) { return l === 'Staff approved the name. The Waking Dream is The Last Dream now.'; }).length === 1 && !kept().word.length);
yes('H4 when somebody of it was last in the world moves on with the clock', (function () { w.run(3700000); return w.now() - book('The Last Dream').seen < 3700000 && w.now() - book('The Lantern Road').seen > 3600000; })());

// --------------------------------------------------------- I. thirty days --
const DAY = 86400000;
function aged(days) {
  const doc = kept();
  doc.books.forEach(function (b) { if (b.founded === 'bandits') { b.seen = w.now() - days * DAY; } });
  w.writePrivate('books.json', doc); w.restart(); w.run(15000);
}
aged(29.9);
yes('I1 a day short of thirty it stands', !!book('The Lantern Road'));
aged(30);
yes('I2 thirty days with nobody of it in the world, and it is over', !book('The Lantern Road') && !!book('The Last Dream') && !!book('The Bee'));
w.arrive(CORVUS); w.run(30000);
yes('I3 its owner is told when he is back (' + w.heard(CORVUS).slice(-1)[0] + ')', w.heard(CORVUS).some(function (l) { return l === 'The Lantern Road is over: none of its people was in the world for 30 days.'; }));

// ------------------------------------------------------------ J. deletion --
w.arrive(IMANI); w.arrive(SAM); w.run(20000);
send(IMANI, 'look', CULT, Object.assign({ name: 'Nightfall' }, LOOK));
const gone = books().release({ profile: function (p) { return Number(p) === 1003; } });
yes('J1 a deleted member is out of the faction, and it goes on', gone.saved && !book('The Last Dream').members.some(function (m) { return m.pid === 1003; }));
const owner = books().release({ profile: function (p) { return Number(p) === 1001; } });
yes('J2 a deleted owner\'s faction goes with its request', owner.saved && !book('The Last Dream') && !kept().asks.length);

// ------------------------------------------------------------- K. the file --
const good = kept();
[['a kind that is none', function (d) { d.books[0] = Object.assign({}, d.books[0], { kind: 'faction', founded: 'pirates', seen: 1 }); }],
 ['a founded faction with no last day', function (d) { d.books[0] = Object.assign({}, d.books[0], { kind: 'faction', founded: 'other' }); }],
 ['a request with no people', function (d) { d.asks = [{ id: 'x', what: 'found', state: 'staff', why: '', at: 1, pid: 1, by: 'A', account: 'a', kind: 'other', name: 'B', about: 'c', people: [] }]; }],
 ['a refusal with no reason', function (d) { d.asks = [{ id: 'x', what: 'found', state: 'refused', why: '', at: 1, pid: 1, by: 'A', account: 'a', kind: 'other', name: 'B', about: 'c', people: [{ pid: 1, name: 'A' }] }]; }],
 ['a request for a faction that is gone', function (d) { d.asks = [{ id: 'x', what: 'name', state: 'staff', why: '', at: 1, pid: 1, by: 'A', account: 'a', book: 'gone', name: 'B', about: '', people: [] }]; }]
].forEach(function (c, i) {
  const doc = JSON.parse(JSON.stringify(good));
  c[1](doc); w.writePrivate('books.json', doc); w.restart();
  yes('K' + (i + 1) + ' ' + c[0] + ' is refused', !w.box().__thornswoodBooks);
});

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error (' + w.logged(/\] on[A-Z][A-Za-z]+ threw/).slice(0, 2).join(' | ') + ')', w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
t.done(w);
