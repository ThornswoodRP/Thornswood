'use strict';
// test-7168-creation-tree.js
//
//     node game/tests/test-7168-creation-tree.js
//
// The skill tree while making a character. Patrick, 17 Dec 2026 (R7: "make it
// so you start with 5 points that you can choose") and 23 Dec 2026, after
// making a character on Dev: everybody starts with just the 5 creation
// points. A class, a profession, a half or a school places none. On Dev a
// Fisher and an Enchanter started with Vigor, Capacity and Ward already
// filled. Every skill that needs an unlock said "needs Pick locks" or
// "needs Sneak attacks" with nowhere on the page to buy it, and Ride a horse
// could not be found at all.
//
//   A. No pick places a point: every class with every profession and half,
//      or pair of a mage's schools, leaves the tree empty and the 5 points
//      free. The server's view sends no table of placed points.
//   B. The creation points: spent, taken back, an unlock bought from the same
//      5 and taken back, rank points kept apart.
//   C. The real creation panel (game/ui/thornswood-creation.js) with a class
//      and profession picked draws nothing filled and 5 of 5 points left.
//   D. The panel has an Unlocks tab beside the branches. A skill's "Needs
//      Pick locks" is a button to it; Unlock there asks the server, a bought
//      one says Take back and counts as placed, and one the game does not
//      offer says why.
//   E. A character saved before this change, whose class and profession
//      placed Vigor, Capacity and Ward, keeps every point when the server
//      writes it again, and its old record of placed points is kept, so
//      those points can still be told apart until Patrick decides.
//
// Read only, apart from part E's stand-in server, which writes nothing to disk.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').split(CR).join('');
const escPages = require('../../tests/fixtures/esc-pages');

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '  (' + String(why).replace(/[\r\n]+/g, ' ') + ')' : '')); }
}
function done() { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0; }

// ------------------------------------------------------------ the server
const gm = require('../../tests/gamemode-tables.js').joined(read('game/gamemode.js'));
const a = gm.indexOf('// ==== thornswood progression ====');
const b = gm.indexOf('// ==== end thornswood progression ====');
const box = { console: { log() {} } };
box.globalThis = box;
if (a >= 0 && b > a) { vm.runInNewContext(gm.slice(a, b), box); }
const P = box.__thornswoodProgression;
yes('the progression rules load out of the gamemode', !!P && !!P.TUNING && !!P.TABLE);
if (!P || !P.TUNING) { done(); return; }

const SCHOOLS = ['destruction', 'restoration', 'alteration', 'conjuration', 'illusion'];
const combos = [];
for (const prof of Object.keys(P.TABLE.professions)) {
  if (prof === 'mage') {
    for (let i = 0; i < SCHOOLS.length; i++) for (let j = i + 1; j < SCHOOLS.length; j++) combos.push([prof, [SCHOOLS[i], SCHOOLS[j]]]);
  } else {
    for (const h of P.halvesOf(prof) || []) combos.push([prof, [h]]);
  }
}
const CLASSES = Object.keys(P.TABLE.classes);
{
  let checked = 0;
  const wrong = [];
  for (const cls of CLASSES) {
    for (const [prof, subs] of combos) {
      const start = P.creationPoints(P.fresh());
      const r1 = P.pickProfession(start, prof, prof === 'mage' ? subs : subs[0]);
      const r2 = r1.ok ? P.pickClass(r1.state, cls) : r1;
      if (!r2.ok) { wrong.push(prof + '/' + subs.join('+') + '/' + cls + ': refused, ' + r2.why); continue; }
      checked++;
      const filled = Object.keys(r2.state.tree || {}).filter((k) => r2.state.tree[k]);
      if (filled.length || r2.state.points !== 5) { wrong.push(prof + '/' + subs.join('+') + '/' + cls + ': ' + JSON.stringify(r2.state.tree) + ', ' + r2.state.points + ' points'); }
    }
  }
  yes('A every class with every profession and half or pair of schools (' + checked + ') places no point and leaves the 5 free',
      checked === CLASSES.length * combos.length && !wrong.length, wrong.slice(0, 3).join('; '));
  const mage = P.pickProfession(P.creationPoints(P.fresh()), 'mage', ['destruction', 'restoration']).state;
  const ranked = Object.assign(P.clone(mage), { ranks: Object.assign({}, mage.ranks, { destruction: 'master' }) });
  const third = P.pickThirdSchool(ranked, 'illusion');
  yes('A a Master mage\'s third school places no point either', third.ok && !Object.keys(third.state.tree).length, JSON.stringify(third.state && third.state.tree));
  yes('A the tuning holds no table of placed points', !('placed' in P.TUNING));
  yes('A a fresh character carries no placed map', !('placed' in P.fresh()));
}
const character = read('game/gamemode/character.ts');
yes('A the panel view sends no table of placed points', !/placing:/.test(character) && !/placed: s\.placed/.test(character));

{
  const s = P.creationPoints(P.fresh());
  yes('B creation grants five free points once', s.points === 5 && P.creationPoints(s).points === 5);
  const chosen = P.pickClass(s, 'miner').state;
  const spent = P.spendPoint(chosen, 'vitality').state;
  const refunded = P.refundCreationPoints(spent, 'vitality');
  yes('B creation returns a spent point', refunded.ok && refunded.state.points === 5 && !refunded.state.tree.vitality);
  yes('B taking all back with nothing spent says so', !P.refundCreationPoints(chosen, 'all').ok);
  const unlock = P.buyUnlock(chosen, 'locks');
  yes('B an unlock is paid from the same 5, once', unlock.ok && unlock.state.points === 3 && P.pointOrigins(unlock.state).creationLeft === 3 && !P.buyUnlock(unlock.state, 'locks').ok);
  yes('B an unlock bought at creation comes back whole', P.refundCreationPoints(unlock.state, 'unlock:locks').state.points === 5);
  const both = P.spendPoint(P.spendPoint(unlock.state, 'might').state, 'vigor').state;
  const all = P.refundCreationPoints(both, 'all');
  yes('B Take all back returns the points and the unlock', all.ok && all.state.points === 5 && !Object.keys(all.state.unlocks).length && !all.state.tree.might && !all.state.tree.vigor);
  yes('B a mounted unlock the server does not offer takes no point', !P.buyUnlock(unlock.state, 'ride').ok && !P.buyUnlock(unlock.state, 'saddle').ok);
  const rank = P.rankUp(chosen, 'miner');
  yes('B rank points are kept apart from the creation points', rank.ok && P.pointOrigins(rank.state).rankLeft === 1 && P.pointOrigins(rank.state).creationLeft === 5);
  const mixed = P.buyUnlock(P.buyUnlock(rank.state, 'locks').state, 'rob').state;
  yes('B a second unlock uses the same pool', mixed.points === 2 && P.pointOrigins(mixed).creationLeft === 1);
  yes('B a refund gives back what the creation points bought and never rank points', P.refundCreationPoints(P.spendPoint(mixed, 'vitality').state, 'vitality').state.creationLeft === 1);
  const choices = P.unlockChoices(chosen);
  yes('B every unlock says what it lets you do', choices.length && choices.every((u) => typeof u.lets === 'string' && u.lets.length > 5), JSON.stringify(choices.filter((u) => !u.lets).map((u) => u.id)));
}

// ------------------------------------------------------------ the panel
const plain = (v) => JSON.parse(JSON.stringify(v));
function rig(state, patch) {
  const m = escPages(), made = require('../../tests/fixtures/esc-character').creating(Date.now());
  const s = state || P.creationPoints(P.fresh());
  m.feed(Object.assign(made, { points: s.points, treeBranches: plain(P.treeBranches(s)), unlocks: plain(P.unlockChoices(s)) }, patch || {}));
  m.win.thornswoodCreation.open();
  const c = m.creation(), p = { m: m, c: c, content: c.content, go: c.go };
  p.choose = (name) => {
    const at = c.content.all('.choice').find((x) => x.querySelector('b').textContent === name);
    if (!at || at.disabled) { return false; }
    at.click();
    return true;
  };
  // Every skill with a point on it, by name, from each branch's table.
  p.tree = () => {
    c.go('Skill tree');
    const out = {};
    c.content.all('.chip').map((x) => x.textContent).filter((n) => n !== 'Unlocks').forEach((name) => {
      c.content.press(name);
      c.content.all('tr').forEach((row) => {
        if (!row.querySelector('.pips')) { return; }
        const says = Number(/(\d+) of \d+/.exec(row.textContent)[1]);
        const filled = row.querySelectorAll('i').filter((x) => x.className).length;
        if (says || filled) { out[row.querySelector('b').textContent.toLowerCase()] = [filled, says]; }
      });
    });
    return out;
  };
  return p;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
{
  const p = rig();
  p.choose('Warrior'); p.choose('Bulwark');
  p.go('Class'); p.choose('Fisher');
  const t = p.tree();
  yes('C a Warrior Bulwark Fisher sees nothing filled before placing', Object.keys(t).length === 0, JSON.stringify(t));
  yes('C and 5 of 5 points left', /5 of 5 points left/.test(p.c.text()), p.c.text().slice(0, 200));
  yes('C the step says 0 of 5 placed', /0 of 5 placed/.test(p.c.side.text()), p.c.side.text());
}
{
  const p = rig();
  p.choose('Mage'); p.choose(cap('destruction')); p.choose(cap('restoration'));
  yes('C a mage with two schools sees nothing filled either', Object.keys(p.tree()).length === 0);
}
{
  const p = rig();
  p.go('Skill tree');
  const chips = p.content.all('.chip').map((x) => x.textContent);
  yes('D the tree has an Unlocks tab beside the branches', chips.indexOf('Unlocks') === chips.length - 1 && chips.length >= 2, chips.join(', '));
  p.content.press('Stealth');
  yes('D Lockpicking\'s need is a button', !!p.content.button('Needs Pick locks'), p.content.buttons().join(', '));
  p.content.press('Needs Pick locks');
  const text = p.content.text();
  yes('D it opens the Unlocks tab with Pick locks on it', /Pick locks/.test(text) && /Try any lock with a lockpick/.test(text) && /Ride a horse/.test(text), text.slice(0, 300));
  yes('D an unlock the game does not offer says why and has no Unlock button',
      /Synchronized mounting is not available yet/.test(text) && p.content.buttons().filter((x) => x === 'Unlock').length === P.unlockChoices(P.creationPoints(P.fresh())).filter((u) => u.available && !u.blocked && !u.owned).length);
  const before = p.m.told.length;
  const pressed = p.content.press('Unlock', 0);
  const told = p.m.told.slice(before).join(' | ');
  yes('D Unlock asks the server for it', pressed && /skills:pick unlock locks/.test(told), told);
}
{
  const bought = P.buyUnlock(P.creationPoints(P.fresh()), 'locks').state;
  const p = rig(bought);
  p.go('Skill tree');
  yes('D a bought unlock counts as placed', /2 of 5 placed/.test(p.c.side.text()) && /3 of 5 points left/.test(p.c.text()), p.c.side.text());
  p.content.press('Stealth');
  yes('D and Lockpicking takes points with it held', !p.content.button('Needs Pick locks') && !!p.content.button('Put a point in Lockpicking'));
  p.content.press('Unlocks');
  const before = p.m.told.length;
  const pressed = p.content.press('Take back');
  yes('D a bought unlock can be taken back', pressed && /skills:pick refund unlock:locks/.test(p.m.told.slice(before).join(' | ')), p.m.told.slice(before).join(' | '));
}
// ------------------------------------------------------------ saved characters
// Patrick's answer B on q-placed-points-main (23 Dec 2026): the points a pick
// placed are taken back once, everybody has the same 5 starting points, and
// each changed character is told in the Esc menu's Inbox.
{
  // The rules alone first: a settled character is never settled again.
  const once = P.settleStartingPoints({ tree: { might: 2 }, placed: { might: 1 }, points: 0 }).state;
  const twice = P.settleStartingPoints(once);
  yes('E a character is settled once and never again', once.settled && !twice.ran && JSON.stringify(twice.state) === JSON.stringify(once));

  const standIn = require('../../tests/stand-in-server.js');
  const w = standIn.world({ name: 'creation-tree-saved' });
  const kinds = {
    // Main's build of 16 Dec: a pick's points and no 5 creation points.
    placedOnly: { id: 0xff00f101, pid: 701, character: { tree: { might: 1, burden: 1, precision: 1 }, placed: { might: 1, burden: 1, precision: 1 }, points: 0 } },
    boughtOnTop: { id: 0xff00f102, pid: 702, character: { tree: { might: 3, vitality: 2 }, placed: { might: 1 }, points: 1 } },
    // Dev since 20 Dec: the 5 had, and a full skill with a placed point in it.
    atFive: { id: 0xff00f103, pid: 703, character: { tree: { vigor: 5 }, placed: { vigor: 1 }, points: 0,
      creationPointsGranted: true, creationGrant: 5, creationLeft: 0 } },
    hadTheFive: { id: 0xff00f104, pid: 704, character: { tree: { sneak: 5, capacity: 1, ward: 1 }, placed: { capacity: 1, ward: 1 }, points: 0,
      creationPointsGranted: true, creationGrant: 5, creationLeft: 0 } },
    nothing: { id: 0xff00f105, pid: 705, character: { tree: { sneak: 5 }, points: 0, creationPointsGranted: true, creationGrant: 5, creationLeft: 0 } },
    creating: { id: 0xff00f106, pid: 706, chargen: { stage: 'face' }, character: { tree: { might: 1 }, placed: { might: 1 }, points: 0 } }
  };
  Object.keys(kinds).forEach(function (k) {
    const c = kinds[k], row = { profileId: c.pid, name: k, prof: 'smith', character: Object.assign({ settled: undefined }, c.character) };
    if (c.chargen) row.thornswoodChargen = c.chargen;
    w.person(c.id, row);
  });
  // Every saved character but one is in the register; that one only in the site's list.
  w.writePrivate('characters.json', { who: { 701: {}, 702: {}, 703: {}, 704: {}, 706: {} } });
  w.writePrivate('allowed.json', { profiles: [705] });
  yes('E the stand-in server boots', w.boot());
  const st = (k) => w.prop(kinds[k].id, 'thornswoodCharacter') || {};
  const notice = (k) => (st(k).notices || []).filter((n) => n.id === 'starting-points')[0] || null;
  // Nobody has arrived: the offline characters are settled at the start.
  yes('E placed points come out and the 5 come in, while offline',
    JSON.stringify(st('placedOnly').tree) === '{}' && st('placedOnly').points === 5 && st('placedOnly').creationPointsGranted === true && !('placed' in st('placedOnly')),
    JSON.stringify(st('placedOnly')));
  yes('E their notice says what changed and what there is to spend',
    !!notice('placedOnly') && /the 3 points your profession, half or class placed/.test(notice('placedOnly').text) && /You have 5 skill points to spend/.test(notice('placedOnly').text) &&
    /given the 5 starting points too/.test(notice('placedOnly').text), notice('placedOnly') && notice('placedOnly').text);
  yes('E what was bought on top of a placed point stays',
    JSON.stringify(st('boughtOnTop').tree) === JSON.stringify({ might: 2, vitality: 2 }) && st('boughtOnTop').points === 6, JSON.stringify(st('boughtOnTop')));
  yes('E a full skill with a placed point drops to 4, and the notice says its perk waits',
    st('atFive').tree.vigor === 4 && st('atFive').points === 0 && !!notice('atFive') && /Vigor is at 4 now, so its perk waits/.test(notice('atFive').text) && !/to spend/.test(notice('atFive').text),
    notice('atFive') && notice('atFive').text);
  yes('E a character that had the 5 keeps them and is not given them twice',
    JSON.stringify(st('hadTheFive').tree) === JSON.stringify({ sneak: 5 }) && st('hadTheFive').points === 0 && st('hadTheFive').settled.gave === 0 &&
    !!notice('hadTheFive') && !/to spend|given/.test(notice('hadTheFive').text), notice('hadTheFive') && notice('hadTheFive').text);
  yes('E a character with nothing to change is marked and gets no notice',
    !!st('nothing').settled && !notice('nothing') && st('nothing').points === 0 && st('nothing').tree.sneak === 5, JSON.stringify(st('nothing')));
  yes('E somebody still making their character loses the placed point and gets the 5 from the hall, not here',
    JSON.stringify(st('creating').tree) === '{}' && st('creating').points === 0 && !st('creating').creationPointsGranted && !notice('creating'), JSON.stringify(st('creating')));
  // At login the corner says the Inbox has something; read, it goes.
  w.arrive(kinds.placedOnly.id); w.run(30000);
  const alert = w.prop(kinds.placedOnly.id, 'thornswoodAlert');
  yes('E at login the corner points to the Inbox', !!alert && /Inbox/.test(alert.text), JSON.stringify(alert));
  w.say(kinds.placedOnly.id, '/pick notice starting-points'); w.run(1000);
  yes('E read in the Inbox, the notice goes', !notice('placedOnly') && st('placedOnly').points === 5, JSON.stringify(st('placedOnly').notices));
}
done();
