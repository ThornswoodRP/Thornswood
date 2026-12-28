'use strict';
/*
  test-10549-odd-spells.js

  Thornswood #10549 (Patrick, 27 Dec 2026, page answer A): Alter Body is a
  disguise for 30 minutes and friends see a stranger, while staff can still
  see who it is. Gonar's Greed takes only from enemies you or your party
  killed. (Clairvoyance, the third, is the fork's: misc/tests/guide_mark_patch_test.cpp.)

  The WHOLE of game/gamemode.js over the stand-in server
  (tests/stand-in-server.js). A cast is mp.onSpellCast, as the engine raises
  it before the spell's script opens the menu; a menu closing is the face
  stored and then mp.onUpdateAppearanceAttempt, as ActionListener.cpp
  OnUpdateAppearance does it.

    A  Alter Body: the menu's face goes on, held to the character's own
       race, sex and name; friends lose the name over the head, in the look
       prompt, the party and the chat; staff's list still says who it is and
       marks them Disguised; a dye is refused; a friend request does not drop
       the friendship.
    B  It ends at 30 minutes with the own face back and the name known again.
       A restart inside the 30 minutes keeps it, one after them ends it. Cast
       again while worn, the face kept is still the own one.
    C  A face with no cast before it, and a face closed on unchanged, are no
       disguise.
    D  Gonar's Greed: takes from what the caster and their party killed, and a
       summoned creature's kill for its caster; not from what somebody else
       killed, what lies out of reach or what stood up again. It says what
       came, and that nothing is near.
    Z  No handler threw, no engine call the engine does not have was made.

      node game\tests\test-10549-odd-spells.js
*/
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const w = standIn.world({ name: 'odd-spells', settings: { thornswoodAdmins: [1002] } });
const CAVE = '151fb:Skyrim.esm';           // tier 2, so no run rules
function person(id, pid, name, x) {
  const a = w.person(id, { profileId: pid, name: name, cell: CAVE, pos: [x, 0, 0], inventory: { entries: [] } });
  w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() };
  w.row(a).appearance = face(name, 40);
  return a;
}
function face(name, weight) {
  return { name: name, raceId: 0x13746, isFemale: false, weight: weight, skinColor: 1, hairColor: 2, headpartIds: [0x51000, 0x52000],
    headTextureSetId: 0x53000, options: [0.5], presets: [1], tints: [] };
}
const MAEL = person(0xff001500, 1000, 'Mael', 0);
const FREYA = person(0xff001501, 1001, 'Freya', 60);
const OSRIC = person(0xff001502, 1002, 'Osric', 120);
const ALL = [MAEL, FREYA, OSRIC];

const BANDIT_BASE = 'b623b:Skyrim.esm';
w.record(BANDIT_BASE, 'NPC_');
const bodies = ['15a56', '1006ac', '10de80', '9ff20', '9ff21', '9ff22'].map(function (id, i) {
  const n = w.ref(w.idOf(id + ':Skyrim.esm'), { base: BANDIT_BASE, type: 'NPC_', cell: CAVE, pos: [0, 200 + 10 * i, 0] });
  Object.assign(w.row(n), { profileId: -1, percentages: { health: 1, magicka: 1, stamina: 1 } });
  return n;
});

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
function stopRest() { const r = w.box().__thornswoodDungeonRest; if (r && r.shutdown) { r.shutdown(); } }
stopRest();
ALL.forEach(w.arrive);
w.run(5000);

const ALTER = w.idOf('163d41:Odin - Skyrim Magic Overhaul.esp');
const GREED = w.idOf('dd9e7:Odin - Skyrim Magic Overhaul.esp');
const MINUTE = 60 * 1000;
const hex = function (a) { return (a >>> 0).toString(16); };
function cast(a, spell) { const n = w.heard(a).length; w.fire('onSpellCast', [a, spell, 1]); return w.heardSince(a, n).join(' | '); }
function closeMenu(a, sent) {
  const n = w.heard(a).length;
  w.row(a).appearance = JSON.parse(JSON.stringify(sent));
  w.fire('onUpdateAppearanceAttempt', [a, sent, true]);
  return w.heardSince(a, n).join(' | ');
}
function nearName(a, b) { w.run(2000); const r = ((w.prop(a, 'thornswoodNear') || {}).w || {})[hex(b)]; return r ? r.n : undefined; }
function knownTo(a) { return Array.from(w.names.known.get(a >>> 0) || []); }
function knowsRow(pid) {
  const posts = w.toVoice.filter(function (x) { return x.path === '/positions'; });
  const row = posts.length ? (posts[posts.length - 1].body.who || []).find(function (r) { return r.profileId === pid; }) : null;
  return row ? row.knows : null;
}
const social = function () { return w.box().__thornswoodSocial; };
const DISGUISE = Object.assign(face('Somebody Else', 90), { raceId: 0x13740, isFemale: true, headpartIds: [0x54000], hairColor: 77 });
const own = JSON.stringify(face('Mael', 40));

// ----------------------------------------------------------- A. Alter Body --
social().befriend(MAEL, FREYA);
social().joinParty(1001, 1000);
yes('A1 friends know each other first', nearName(FREYA, MAEL) === 'Mael' && knownTo(FREYA).indexOf(MAEL) >= 0);
cast(MAEL, ALTER);
yes('A2 nothing changes until the menu closes', nearName(FREYA, MAEL) === 'Mael' && JSON.stringify(w.row(MAEL).appearance) === own);
const said = closeMenu(MAEL, DISGUISE);
let now = w.row(MAEL).appearance;
yes('A3 the face goes on, with their own race, sex and name (' + said + ')',
    now.weight === 90 && now.hairColor === 77 && now.raceId === 0x13746 && now.isFemale === false && now.name === 'Mael' && /30 minutes/.test(said));
yes('A4 a friend sees a stranger: the look prompt', nearName(FREYA, MAEL) === 'Stranger');
yes('A4 and the name over the head', knownTo(FREYA).indexOf(MAEL) < 0);
yes('A4 and the chat', !!knowsRow(1001) && knowsRow(1001).indexOf(1000) < 0);
const party = ((w.prop(FREYA, 'thornswoodPartyAt') || {}).m || []).find(function (r) { return r.id === 1000; });
yes('A4 and the party\'s marker', !!party && party.n === 'Stranger');
yes('A5 they still know their friend', nearName(MAEL, FREYA) === 'Freya');
yes('A6 the saved name, which staff read, is still theirs', w.box().__thornswoodSocial.nameOfPerson(MAEL) === 'Mael');
const onList = (social().view(OSRIC).staffOnline || []).find(function (r) { return r.p === 1000; });
yes('A6 and staff\'s list says who it is and marks them Disguised (' + JSON.stringify(onList) + ')', !!onList && onList.name === 'Mael' && JSON.stringify(onList).indexOf('Disguised') >= 0);
w.box().__thornswoodSocial.offer('friend', FREYA, MAEL);
yes('A7 asking the stranger to be friends keeps the friendship', (function () {
  const n = w.heard(FREYA).length;
  w.say(FREYA, '/friend ' + hex(MAEL));
  w.run(500);
  return social().isFriend(FREYA, 1000) && w.heardSince(FREYA, n).join(' ').indexOf('Mael') < 0;
})());

// ------------------------------------------------------------- B. it ends --
w.run(10 * MINUTE);
cast(MAEL, ALTER);
closeMenu(MAEL, Object.assign(face('x', 70), { hairColor: 5 }));
w.run(25 * MINUTE);
yes('B1 cast again starts another 30 minutes', w.row(MAEL).appearance.hairColor === 5 && nearName(FREYA, MAEL) === 'Stranger');
w.restart();
stopRest();
ALL.forEach(w.arrive);
w.run(2000);
yes('B2 a restart inside them keeps it', w.row(MAEL).appearance.hairColor === 5 && knownTo(FREYA).indexOf(MAEL) < 0);
const n0 = w.heard(MAEL).length;
w.run(6 * MINUTE);
yes('B3 then their own face is back, the first one (' + w.heardSince(MAEL, n0).join(' | ') + ')',
    JSON.stringify(w.row(MAEL).appearance) === JSON.stringify(Object.assign({}, w.row(MAEL).appearance, face('Mael', 40))) &&
    w.row(MAEL).appearance.weight === 40 && w.row(MAEL).appearance.headpartIds.length === 2 && /own face is back/.test(w.heardSince(MAEL, n0).join(' ')));
yes('B3 and the friend knows them again', nearName(FREYA, MAEL) === 'Mael' && knownTo(FREYA).indexOf(MAEL) >= 0);
cast(MAEL, ALTER);
closeMenu(MAEL, DISGUISE);
w.leave(MAEL);
w.run(31 * MINUTE);
w.arrive(MAEL);
w.run(2000);
yes('B4 away past the end, it is over at arrival', w.row(MAEL).appearance.weight === 40 && nearName(FREYA, MAEL) === 'Mael');

// ------------------------------------------------------- C. no disguise --
closeMenu(MAEL, Object.assign(face('Mael', 55)));
yes('C1 a face with no cast before it is no disguise', nearName(FREYA, MAEL) === 'Mael' && !w.prop(MAEL, 'thornswoodDisguise'));
cast(MAEL, ALTER);
closeMenu(MAEL, face('Mael', 55));
yes('C2 nor is one closed on unchanged', nearName(FREYA, MAEL) === 'Mael' && !w.prop(MAEL, 'thornswoodDisguise'));

// ------------------------------------------------------- D. Gonar's Greed --
const GOLD = w.idOf('f:Skyrim.esm');
yes('D0 the party stands', (social().partyOf(1000) || social().joinParty(1001, 1000), !!social().partyOf(1000)));
yes('D1 nothing lies near: said (' + cast(MAEL, GREED) + ')', /Nothing you or your party killed/.test(cast(MAEL, GREED)));
w.dice(0.01);
w.die(bodies[0], MAEL, null);
w.die(bodies[1], FREYA, null);
w.die(bodies[2], OSRIC, null);
w.die(bodies[3], MAEL, null);
w.moveTo(bodies[3], CAVE, [0, 1400, 0]);
w.die(bodies[4], MAEL, null);
w.respawn(bodies[4]);
const summon = bodies[5];
w.box().__thornswoodSummonsByCaster.set(MAEL, { id: summon, creature: 1, until: w.now() + 100000, cell: CAVE });
yes('D2 a summon\'s caster is known', w.box().__thornswoodSummons.casterOf(summon) === MAEL && w.box().__thornswoodSummons.casterOf(FREYA) === 0);
w.dice(null);
const loot = w.box().__thornswoodDungeonLoot;
const before = w.count(MAEL, GOLD);
const line = cast(MAEL, GREED);
yes('D3 it takes from their own kill and their party\'s, in one line (' + line + ')', /^Greed draws .* out of 2 bodies\.$/.test(line) && w.count(MAEL, GOLD) > before);
function left(body, by) { w.moveTo(by, CAVE, w.row(body).pos); return w.loot(body, by).took.length > 0; }
yes('D4 what somebody else killed is untouched', left(bodies[2], OSRIC));
yes('D5 and what lies beyond 60 feet', left(bodies[3], OSRIC));
yes('D6 and the emptied ones are empty', !left(bodies[0], OSRIC) && !left(bodies[1], OSRIC) && /Nothing you/.test(cast(MAEL, GREED)));
w.dice(0.01);
w.row(bodies[4]).pos = [0, 100, 0];
w.die(bodies[4], summon, null);
w.dice(null);
// Somebody has the body open in Skyrim's own window (#10249) as the spell empties it.
w.moveTo(OSRIC, CAVE, w.row(bodies[4]).pos);
w.activate(bodies[4], OSRIC);
const win = w.idOf(Object.values(w.readPrivate('dungeon-rewards-ledger.json').entries).filter(function (e) { return e.kind === 'body' && w.hasOpen(w.idOf(e.window), OSRIC); })[0].window);
const seen = w.sees(win, OSRIC);
yes('D7 a summoned creature\'s kill is its caster\'s', /out of one body\.$/.test(cast(MAEL, GREED)));
yes('D7 and whoever had that body open is refused what the spell took', seen.length > 0 && seen.every(function (e) {
  const had = w.count(OSRIC, e.baseId);
  return !w.take(win, OSRIC, e.baseId, e.count).moved && w.count(OSRIC, e.baseId) === had;
}));
yes('D8 and there is a greed to call', typeof loot.greed === 'function');

t.done(w);
