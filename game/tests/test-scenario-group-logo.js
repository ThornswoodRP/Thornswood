'use strict';
/*
  test-scenario-group-logo.js

  Scenario: systems/factions.md

  A group's logo picture, from the button on Overview to the picture on the
  Office pages (#9838). Patrick, 21 Dec 2026: "a group's logo picture is sent
  to our bot in Discord, and staff press Approve or Refuse there." The WHOLE
  of game/gamemode.js over the stand-in server, with the site's own half of it
  (site/lib/logos.js, its files kept in memory) and the bot's questions asked
  the way bot/bot_logos.py asks them.

  Ysolda owns The Bee, and Vilkas is in it. Kodlak is not.

    A  Who may send one, and what each is told.
    B  Staff have it, staff approve it: the picture is on the pages of
       everybody in the group and nobody else's, and stays after a restart.
    C  A refused one leaves the picture there is. Taken off, it is gone.
    D  A picture nobody waits for any more is let go: one taken off before
       staff decided, and one whose group was disbanded.
    E  With the site down the button says so, and an approved picture is
       taken once it is back.
    Z  No handler threw, no engine call the engine does not have was made,
       and no timer threw.

  Read only, apart from its temp folders, which it removes.

      node game\tests\test-scenario-group-logo.js
*/
const fs = require('fs'), path = require('path');
const standIn = require('../../tests/stand-in-server.js');
const t = standIn.checks();
const yes = t.yes;

const LINKED = { ysolda: { profiles: [1000] }, vilkas: { profiles: [1002] } };
let kept = [], down = false;
const site = (function () {
  const m = { exports: {} };
  const parts = { './base': { DATA: 'data' }, './discord': { LINKED: 'linked.json' },
    './store': { jsonFile: function (p) { return JSON.parse(JSON.stringify(p === 'linked.json' ? LINKED : kept)); },
                 putJson: function (p, v) { kept = JSON.parse(JSON.stringify(v)); return true; } },
    './members': { accountOfProfile: function (l, pid) { return Object.keys(l).filter(function (id) { return l[id].profiles.indexOf(Number(pid)) >= 0; })[0] || ''; } } };
  new Function('require', 'module', fs.readFileSync(path.join(__dirname, '../../site/lib/logos.js'), 'utf8'))(function (n) { return parts[n] || require(n); }, m);
  return m.exports;
})();
const ONE = 'data:image/webp;base64,' + 'QUJD'.repeat(50), TWO = 'data:image/webp;base64,' + 'REVG'.repeat(50);

const w = standIn.world({ name: 'group-logo', site: function (where, body) {
  if (down) { return null; }
  if (where === '/api/allowed') { return { profiles: [1000, 1001, 1002], people: [], bans: [], businessOwnerProfiles: [1000], logos: site.logosForDoor('main') }; }
  if (where === '/api/logo') { return site.logoFromGame(body, 'main'); }
  return { ok: false, said: 'no such route' };
}, files: { 'private/allowed.json': { profiles: [1000, 1001, 1002], accounts: {}, businessOwnerProfiles: [1000] } } });
const CITY = '1a26f:Skyrim.esm';
function person(id, pid, name) { return w.person(id, { profileId: pid, name: name, cell: CITY, pos: [20000 + pid % 10 * 60, -8000, -3500] }); }
const YSOLDA = person(0xff001600, 1000, 'Ysolda'), KODLAK = person(0xff001601, 1001, 'Kodlak'), VILKAS = person(0xff001602, 1002, 'Vilkas');
const ALL = [YSOLDA, KODLAK, VILKAS];
ALL.forEach(function (a) { w.row(a).thornswoodNeeds = { food: 90, drink: 90, rest: 90, temp: 50, at: w.now() }; });

yes('P0 the whole gamemode loads over the stand-in', w.boot());
if (!w.loaded()) { t.done(w); }
ALL.forEach(w.arrive);
w.run(30000);

const LIST = 5 * 60 * 1000 + 1000;     // the door asks the site for its list every five minutes
let KEY = '', LAST = '';
function send(a) {
  const before = w.heard(a).length;
  w.say(a, '/group-v1 ' + JSON.stringify(Array.prototype.slice.call(arguments, 1)));
  w.run(6000);
  return (LAST = w.heardSince(a, before).join(' '));
}
function logo(a) { return ((w.prop(a, 'thornswoodOfficeView') || { rows: [] }).rows.find(function (r) { return r.key === KEY; }) || {}).logo; }
function picture(a) { return (w.prop(a, 'thornswoodLogos') || { logos: {} }).logos[KEY]; }
function bot(o) { return site.logoFromBot(o); }
/* The person sends it with /logo, and staff answer. */
function toStaff() { const m = bot({ do: 'mine', account: 'ysolda' }); return bot({ do: 'sent', id: m.id }).ok ? m.id : ''; }

send(YSOLDA, 'found', 'business', 'The Bee');
KEY = 'book:' + w.readPrivate('books.json').books[0].id;
send(YSOLDA, 'invite', KEY, VILKAS.toString(16)); w.say(VILKAS, '/yes'); w.run(6000);

// ------------------------------------------------------------- A. who may --
yes('A1 a member whose role has no Look sends none (' + send(VILKAS, 'logo', KEY) + ')', LAST === 'Your role may not change the name and look.' && kept.length === 0 && !logo(VILKAS));
yes('A2 nor does somebody outside the group (' + send(KODLAK, 'logo', KEY) + ')', LAST === 'You are not in that group.' && kept.length === 0);
yes('A3 the owner is told where to send it (' + send(YSOLDA, 'logo', KEY) + ')', LAST === 'Send the picture in the Thornswood Discord with /logo.' &&
    logo(YSOLDA).state === 'asked' && !logo(YSOLDA).has);
yes('A4 the same words are at the foot of the menu', (w.prop(YSOLDA, 'thornswoodOfficeView').said || {}).text === LAST);
yes('A5 the bot hears whose it is', bot({ do: 'mine', account: 'ysolda' }).name === 'The Bee' && !bot({ do: 'mine', account: 'vilkas' }).ok);

// ------------------------------------------------------------ B. approved --
let id = toStaff();
w.run(LIST);
yes('B1 the page says staff have it', logo(YSOLDA).state === 'sent');
bot({ do: 'yes', id: id, picture: ONE });
w.run(LIST);
yes('B2 approved, the owner and the member have the picture', picture(YSOLDA) === ONE && picture(VILKAS) === ONE && logo(YSOLDA).has && logo(YSOLDA).state === '');
yes('B3 nobody outside the group does', picture(KODLAK) === undefined);
yes('B4 and the site has let it go', kept.length === 0);
const at = w.prop(VILKAS, 'thornswoodLogos').at;
send(YSOLDA, 'say', KEY, 'We have a logo.');
yes('B5 it is not sent again when something else on the pages changes', w.prop(VILKAS, 'thornswoodLogos').at === at);
w.restart(); ALL.forEach(w.arrive); w.run(30000);
yes('B6 it is there after a restart', picture(VILKAS) === ONE);

// ------------------------------------------------- C. refused, taken off --
send(YSOLDA, 'logo', KEY);
bot({ do: 'no', id: toStaff() });
w.run(LIST);
yes('C1 refused, the page says so and the old picture stays', logo(YSOLDA).state === 'refused' && picture(VILKAS) === ONE && kept.length === 0);
yes('C2 a member without Look does not take it off (' + send(VILKAS, 'logooff', KEY) + ')', LAST === 'Your role may not change the name and look.' && picture(VILKAS) === ONE);
send(YSOLDA, 'logooff', KEY);
yes('C3 the owner does', picture(VILKAS) === undefined && !logo(YSOLDA).has && logo(YSOLDA).state === '');

// ------------------------------------------------------ D. nobody waits --
send(YSOLDA, 'logo', KEY);
id = toStaff();
send(YSOLDA, 'logooff', KEY);
yes('D1 taken off while staff have it, there is nothing for them to approve (' + bot({ do: 'yes', id: id, picture: ONE }).said + ')', kept.length === 0);
send(YSOLDA, 'logo', KEY);
id = toStaff();
down = true;
send(YSOLDA, 'logooff', KEY);
down = false;
bot({ do: 'yes', id: id, picture: ONE });
w.run(LIST);
yes('D2 approved after it was taken off with the site down, it is let go and never shown', kept.length === 0 && picture(YSOLDA) === undefined);

// ------------------------------------------------------- E. the site down --
down = true;
yes('E1 with the site down the button says so (' + send(YSOLDA, 'logo', KEY) + ')', LAST === 'That did not go through: the site could not be reached.' && logo(YSOLDA).state === '');
down = false;
send(YSOLDA, 'logo', KEY);
bot({ do: 'yes', id: toStaff(), picture: TWO });
down = true;
w.run(LIST);
yes('E2 an approved picture waits while the site is down', picture(YSOLDA) === undefined && kept.length === 1);
down = false;
w.run(LIST);
yes('E3 and is taken once it is back', picture(YSOLDA) === TWO && kept.length === 0);
send(YSOLDA, 'logo', KEY);
id = toStaff();
send(YSOLDA, 'disband', KEY);
yes('D3 a disbanded group\'s waits for nobody', kept.length === 0 && picture(YSOLDA) === undefined && w.prop(YSOLDA, 'thornswoodOfficeView').rows.length === 0);

// ------------------------------------------------------------- Z. clean --
yes('Z no handler threw and nothing the engine would refuse was done (' + w.faults.slice(0, 3).join(' | ') + ')', w.faults.length === 0);
yes('Z no timer threw (' + w.threw.slice(0, 2).join(' | ') + ')', w.threw.length === 0);
yes('Z the gamemode logged no handler error', w.logged(/\] on[A-Z][A-Za-z]+ threw/).length === 0);
t.done(w);
