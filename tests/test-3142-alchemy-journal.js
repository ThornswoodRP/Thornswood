// test-3142-alchemy-journal.js
//
//     node tests/test-3142-alchemy-journal.js
//
// #3142. The Alchemy journal: an in-game page of the mixes a character has
// brewed and the ingredients they have eaten, built on what #3134 keeps on
// the character (the alchemy block's eaten, known and recipes).
//
// J: THE PAGE'S VIEW. The alchemy block's page(actorId) names every eaten
//    ingredient with its effects in their places, by name where they are
//    known and empty where they are not, names every mix brewed with what it made and how many times, and is null while there is
//    nothing on it, for an NPC, and never throws for an ingredient whose
//    record is gone from the load order.
// W: THE WIRING. The character block's writeState puts it on the panel as
//    alchemy, in the world only, beside the Hair dye page.
// U: THE PAGE. The Alchemy journal page of the Esc menu, over the server's own
//    view, shows the ingredients and the mixes, and finds either by a word.
// D: THE PAGES a person reads say where the journal is.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('./stand-in-engine');
const REPO = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const read = (p) => fs.readFileSync(path.join(REPO, p), 'utf8').split(CR).join('');
const gm = require('./gamemode-tables.js').joined(read('game/gamemode.js'));

let pass = 0, fail = 0;
function yes(what, cond, why) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '  (' + why + ')' : '')); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function lift(from, to, src) {
  src = src || gm;
  const a = src.indexOf(from);
  if (a < 0) { return null; }
  const b = src.indexOf(to, a + from.length);
  return b < 0 ? null : src.slice(a, b + to.length);
}

const ALCHEMY = lift('// ==== thornswood alchemy ====', '// ==== end thornswood alchemy ====');
const listsSrc = (function () {
  const a = gm.indexOf('var MIXTURES = {');
  const b = gm.indexOf('function recipelessCraft(');
  return (a >= 0 && b > a) ? gm.slice(a, b) : null;
})();
yes('J0 the alchemy block and the mixtures list are in the gamemode', !!ALCHEMY && !!listsSrc);
if (fail) { done(); return; }

// ------------------------------------------------------- a fake load order --
function put32(v) { v = v >>> 0; return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
const MGEF = {
  damageHealth: 0x3eb42, ravageStamina: 0x73f23, weaknessPoison: 0x90042, slow: 0x73f25,
  damageMagickaRegen: 0x3a2b9, lingeringStamina: 0x10fe6c, fortifyDestruction: 0x3eb03,
  fortifyConjuration: 0x3eaf2
};
// Nightshade and Deathbell in their Skyrim.esm slot order; the root is made
// up, with a first effect the mixtures list does not name.
const INGR = {
  0x2f44c: [MGEF.damageHealth, MGEF.damageMagickaRegen, MGEF.lingeringStamina, MGEF.fortifyDestruction],
  0x516c8: [MGEF.damageHealth, MGEF.ravageStamina, MGEF.slow, MGEF.weaknessPoison],
  0x5f0001: [MGEF.fortifyConjuration, MGEF.fortifyDestruction, MGEF.weaknessPoison, MGEF.ravageStamina]
};
const NIGHTSHADE = 0x2f44c, DEATHBELL = 0x516c8, ROOT = 0x5f0001;
const PERSON = 0xff000058, NPC = 0x1a67c;
const NAMES = { '2f44c:skyrim.esm': 'Nightshade', '516c8:skyrim.esm': 'Deathbell', '5f0001:skyrim.esm': 'Test Root' };
function descOf(n) { return n.toString(16) + ':Skyrim.esm'; }
function idOf(d) { return parseInt(String(d).split(':')[0], 16); }

// A server over a store of properties that outlives it (a second server over
// the same store is a restart) and a load order missing the records in gone.
function server(store, gone) {
  store = store || {};
  gone = gone || {};
  const said = [];
  const mp = standInEngine({
    makeProperty: function () {},
    get: function (id, prop) {
      if (prop === 'profileId') { return id === NPC ? 0 : 7; }
      const row = store[id] || {};
      return Object.prototype.hasOwnProperty.call(row, prop) ? JSON.parse(row[prop]) : undefined;
    },
    set: function (id, prop, v) { (store[id] = store[id] || {})[prop] = JSON.stringify(v); },
    getDescFromId: descOf,
    getIdFromDesc: idOf,
    lookupEspmRecordById: function (id) {
      if (!INGR[id] || gone[id]) { return null; }
      return {
        record: { type: 'INGR', editorId: 'I' + id, fields: INGR[id].map(function (e) { return { type: 'EFID', data: put32(e) }; }) },
        toGlobalRecordId: function (local) { return local; }
      };
    }
  });
  const T = {};
  new Function('T', 'mp', 'log', 'globalThis', 'holdsPerk', listsSrc + '\nT.MIXTURES = MIXTURES;')(
    T, standInEngine({ makeProperty: function () {} }), function () {}, {}, function () { return false; });
  const box = {
    console: { log: function () {} }, mp: mp, MIXTURES: T.MIXTURES,
    say: function (id, line) { said.push([id, line]); },
    __thornswoodProperty: { itemName: function (e) { return NAMES[descOf(Number(e && e.baseId) || 0).toLowerCase()] || 'something'; } }
  };
  box.globalThis = box;
  vm.runInNewContext(ALCHEMY, box);
  return { A: box.__thornswoodAlchemy, store: store };
}

// ------------------------------------------------------------- J: the view
const s = server();
yes('J1 the alchemy block hands out page', !!s.A && typeof s.A.page === 'function');
yes('J1 nothing eaten and nothing brewed is no page at all', s.A.page(PERSON) === null);
s.A.ate(NPC, DEATHBELL);
yes('J1 an NPC gets no page', s.A.page(NPC) === null);

s.A.ate(PERSON, NIGHTSHADE);
let p = s.A.page(PERSON);
yes('J2 a first taste puts the page up, with the ingredient by name',
    !!p && p.eaten.length === 1 && p.eaten[0].name === 'Nightshade' && p.recipes.length === 0);
yes('J2 eating teaches the first effect: 1 of 4 known, named Damage Health',
    !!p && p.eaten[0].of === 4 && p.eaten[0].slots.join('|') === 'Damage Health|||', JSON.stringify(p));

s.A.ate(PERSON, ROOT);
p = s.A.page(PERSON);
const root = p && p.eaten.filter(function (r) { return r.name === 'Test Root'; })[0];
yes('J3 a known effect the mixtures list does not name says so, and is not named as a desc',
    !!root && root.slots.join('|') === 'No mix uses it|||' &&
    JSON.stringify(p).indexOf(':Skyrim.esm') === -1, JSON.stringify(root));
yes('J3 eaten is in name order', !!p && p.eaten.map(function (r) { return r.name; }).join('|') === 'Nightshade|Test Root');

s.A.ate(PERSON, DEATHBELL);
const nd = [{ baseId: NIGHTSHADE, count: 1 }, { baseId: DEATHBELL, count: 1 }];
s.A.brewed(PERSON, nd, [MGEF.damageHealth]);
s.A.brewed(PERSON, nd, [MGEF.damageHealth]);
s.A.brewed(PERSON, [{ baseId: DEATHBELL, count: 1 }, { baseId: ROOT, count: 1 }], [MGEF.ravageStamina, MGEF.weaknessPoison]);
p = s.A.page(PERSON);
yes('J4 every mix brewed, with its ingredients, what it made and how many times',
    !!p && p.recipes.length === 2 &&
    p.recipes[0].with.join('|') === 'Nightshade|Deathbell' && p.recipes[0].makes.join('|') === 'Damage Health' && p.recipes[0].times === 2 &&
    p.recipes[1].makes.join('|') === 'Ravage Stamina|Weakness to Poison' && p.recipes[1].times === 1, JSON.stringify(p && p.recipes));
const bell = p && p.eaten.filter(function (r) { return r.name === 'Deathbell'; })[0];
yes('J4 a brew\'s effects show on each ingredient: Deathbell knows 3 of 4, all named',
    !!bell && bell.of === 4 && bell.slots.join('|') === 'Damage Health|Ravage Stamina||Weakness to Poison', JSON.stringify(bell));
yes('J4 the record itself is not changed by reading the page',
    JSON.stringify(s.A.read(PERSON)) === JSON.stringify(s.A.read(PERSON)) && s.A.read(PERSON).recipes.length === 2);

// Nightshade eaten, then a restart with its plugin out of the load order.
const kept = {};
server(kept).A.ate(PERSON, NIGHTSHADE);
const s2 = server(kept, { [NIGHTSHADE]: true });
let lost = null, threw = null;
try { lost = s2.A.page(PERSON); } catch (e) { threw = e; }
yes('J5 an ingredient whose record is gone stays on the page, with no effects, and nothing throws',
    !threw && !!lost && lost.eaten.length === 1 && lost.eaten[0].of === 0 && lost.eaten[0].slots.length === 0 && lost.eaten[0].name === 'Nightshade',
    threw ? String(threw) : JSON.stringify(lost));

// ------------------------------------------------------------- W: wiring
{
  const ws = lift('  function writeState(', '\n  }\n') || '';
  const world = ws.slice(ws.indexOf('if (view && !view.creating) {'), ws.indexOf('var sig = drawn(view);'));
  yes('W1 writeState puts the alchemy block\'s page on the panel as alchemy, in the world only',
      /var AJ = g\.__thornswoodAlchemy;/.test(world) && /AJ\.page\(actorId\)/.test(world) &&
      /if \(alchemyPage\) \{ view\.alchemy = alchemyPage; \}/.test(world));
  yes('W2 and before the signature, so a new taste or mix sends the panel',
      ws.indexOf('view.alchemy = alchemyPage') > 0 && ws.indexOf('view.alchemy = alchemyPage') < ws.indexOf('var sig = drawn(view);'));
  yes('W3 a throw in the page leaves the page off, not the panel',
      /try \{ alchemyPage = \(AJ && AJ\.page\) \? AJ\.page\(actorId\) : null; \} catch \(eAlch\) \{ alchemyPage = null; \}/.test(world));
}

// ------------------------------------------------------------- U: the page
{
  const m = require('./fixtures/esc-pages')(), TAB = 'skill-alchemy';
  let words = m.show(TAB, { alchemy: p });
  yes('U1 every ingredient eaten is a row, with a mark for each effect not known yet',
      /DeathbellDamage HealthRavage Stamina\?Weakness to Poison/.test(words) && /NightshadeDamage Health\?\?\?/.test(words), words);
  yes('U2 and every mix, with what it made, of what, and how often',
      /MakesOfTimesDamage HealthNightshade, Deathbell2Ravage Stamina, Weakness to PoisonDeathbell, Test Root1/.test(words), words);
  const box = m.all('input')[0];
  box.value = 'ravage'; box.oninput(); m.at(Date.now() + 1000);
  words = m.text();
  yes('U3 the search finds an effect as well as a name', /Deathbell/.test(words) && !/Nightshade/.test(words), words);
  box.value = ''; box.oninput(); m.at(Date.now() + 2000);
  words = m.show(TAB, { alchemy: lost });
  yes('U4 an ingredient the server cannot find still has its row', /Nightshade/.test(words), words);
  m.feed(Object.assign(require('./fixtures/esc-character')(Date.now()), { alchemy: null }));
  yes('U5 no page while there is nothing on it', m.tabs().indexOf(TAB) < 0);
  yes('U6 nothing on it is sent', !m.lines.some(function (l) { return /alchem/i.test(l); }));
}

// ------------------------------------------------------------- D: the docs
{
  const alch = read('docs/systems/professions/alchemist.md');
  const classes = read('site/data/site/classes.md');
  yes('D1 the Alchemist page says where the journal is', /Alchemy journal page of the Esc menu/.test(alch) && /#3142/.test(alch));
  yes('D2 the classes page on the site says it too', /Alchemy journal page of the Esc menu/.test(classes));
}

done();
