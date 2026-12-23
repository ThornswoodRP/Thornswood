'use strict';
/*
  test-6245-saved-form-ids.js

      node tests/test-6245-saved-form-ids.js

  #6245. A form id the gamemode saves in a property is saved by plugin, the
  descriptor ("3a4b:Skyrim.esm"), never the raw runtime id, whose top byte is
  its plugin's place in the load order. docs/SAVED-FORM-IDS.md lists every
  property the gamemode makes and what it keeps. This holds that:

    - every property a part of game/gamemode makes is a row of that list,
      and every row is a property the gamemode makes, so a new property is
      written down with what it keeps before it can merge, and no row
      keeps a raw id;
    - no owner's or neighbour's script hands a value it was sent straight to
      Game.getFormEx, which is how a raw id reached a client: a script finds
      what it was sent with the form ids by plugin block's helpers;
    - the helpers themselves (small-helpers.ts): a form saved under one load
      order is the same record under another that put a plugin in front of
      its own, a server-made id comes back as itself, a word a page sends
      back survives a plugin name with spaces, and the client's helper turns
      a full, a light and a server-made descriptor into that game's ids;
    - whole pack entries (packIds, packText): a merchant's state, a stall
      book's text and its prices come back under a load order with a plugin
      put in front as the same records, a brewed bottle by what it carries,
      a plain number as itself, a forgotten plugin's piece dropped with its
      row, a missing plugin as a stop naming what was read; and the merchant
      ledger, the traders' copies, a trade's terms and the stall, ship and
      cart registers go through them.

  Nothing leaves this machine.
*/
const fs = require('fs');
const path = require('path');
const standInEngine = require('./stand-in-engine');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// ------------------------------------------------- 1. the list is whole
const dir = path.join(ROOT, 'game', 'gamemode');
const made = new Map();   // property name -> part
const parts = fs.readdirSync(dir).filter((x) => x.endsWith('.ts'));
// The parts are one file when built, so a name may be set in another part.
const all = parts.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
for (const f of parts) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  const re = /\b(?:mp|api)\.makeProperty\(\s*([^,]+?)\s*,/g;
  let m;
  while ((m = re.exec(s))) {
    const a = m[1].trim();
    if (/^'[^']+'$/.test(a)) { made.set(a.slice(1, -1), f); continue; }
    const id = a.split(/\s*\+\s*/)[0];
    const suffix = (a.match(/\+\s*'([^']+)'/) || [])[1] || '';
    if (!/^[A-Za-z_$][\w$]*$/.test(id)) { made.set('?' + a, f); continue; }
    const r = new RegExp('\\b' + id + '\\s*=\\s*\'([^\']+)\'', 'g');
    let k, found = false;
    while ((k = r.exec(s))) { made.set(k[1] + suffix, f); found = true; }
    if (!found) {
      const top = new RegExp('^(?:const|var|let) ' + id + '\\s*=\\s*\'([^\']+)\'', 'gm');
      while ((k = top.exec(all))) { made.set(k[1] + suffix, f); found = true; }
    }
    // A name handed in by its caller (furniture's and property's marker
    // fields, the spoilage clocks): the literal is in the call that names it.
    if (!found) { made.set('?' + a, f); }
  }
}
// The names handed in, read where they are given.
const handedIn = { };
for (const [n, f] of [...made]) {
  if (n[0] !== '?') { continue; }
  made.delete(n);
  handedIn[n + ' (' + f + ')'] = true;
}
const docPath = path.join(ROOT, 'docs', 'SAVED-FORM-IDS.md');
const doc = fs.existsSync(docPath) ? fs.readFileSync(docPath, 'utf8') : '';
yes('docs/SAVED-FORM-IDS.md is there', doc.length > 0);
const rows = new Map();
for (const line of doc.split('\n')) {
  const m = /^\|\s*`([A-Za-z]+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/.exec(line);
  if (m) { rows.set(m[1], { part: m[2], keeps: m[3] }); }
}
const missing = [...made.keys()].filter((n) => !rows.has(n));
yes('every property the gamemode makes is a row of the list (' + made.size + ' made' +
    (missing.length ? '; not listed: ' + missing.join(', ') : '') + ')', made.size > 40 && missing.length === 0);
const gm = fs.readFileSync(path.join(ROOT, 'game', 'gamemode.js'), 'utf8');
const stray = [...rows.keys()].filter((n) => gm.indexOf("'" + n + "'") < 0 && gm.indexOf('"' + n + '"') < 0 &&
  !made.has(n));
yes('and every row is a property the gamemode has' + (stray.length ? ' (not found: ' + stray.join(', ') + ')' : ''),
    rows.size > 0 && stray.length === 0);
yes('the names handed in by their callers are rows too (' + Object.keys(handedIn).length + ')',
    ['thornswoodFurnitureDebit', 'thornswoodFurniturePlacement', 'thornswoodPropertyDebit',
     'thornswoodSpoilPack', 'thornswoodSpoilChest', 'thornswoodMerchantView', 'thornswoodMerchant',
     'thornswoodNpcActivity', 'thornswoodResourceStock'].every((n) => rows.has(n)));

// ------------------------------------- 2. no script hands on a raw id
/*
  Every updateOwner and updateNeighbor script is a string in gamemode.js.
  One that gave Game.getFormEx a value it was sent was reading a raw id: the
  value is a descriptor now, found with the helpers' formOf.
*/
const sent = /getFormEx\(\s*(?:v|ctx\.value|value)(?:\.|\[)/g;
const hits = [];
let h;
while ((h = sent.exec(gm))) { hits.push(gm.slice(Math.max(0, h.index - 40), h.index + 40).replace(/\s+/g, ' ')); }
yes('no client script gives Game.getFormEx a value the server sent' + (hits.length ? ' (' + hits[0] + ')' : ''),
    hits.length === 0);

// ---------------------------------------------------- 3. the helpers
const helpers = require('./fixtures/form-desc-helpers');
/*
  A fake engine over a load order, giving ids the way the game does: a full
  plugin's index in the top byte, a light plugin 0xFE and its slot.
*/
function engine(full, light) {
  function desc(id) {
    id = id >>> 0;
    if (id >= 0xff000000) { return (id - 0xff000000).toString(16); }
    if ((id >>> 24) === 0xfe) {
      const f = light[(id >>> 12) & 0xfff];
      if (!f) { throw new Error('no light plugin for ' + id.toString(16)); }
      return (id & 0xfff).toString(16) + ':' + f;
    }
    const f = full[id >>> 24];
    if (!f) { throw new Error('no plugin for ' + id.toString(16)); }
    return (id & 0xffffff).toString(16) + ':' + f;
  }
  function idOfDesc(d) {
    d = String(d);
    const c = d.indexOf(':');
    const n = parseInt(c < 0 ? d : d.slice(0, c), 16);
    if (c < 0) { return (0xff000000 + n) >>> 0; }
    const file = d.slice(c + 1);
    const i = full.indexOf(file);
    if (i >= 0) { return ((i << 24) | n) >>> 0; }
    const l = light.indexOf(file);
    if (l >= 0) { return (0xfe000000 | (l << 12) | n) >>> 0; }
    throw new Error(file + ' not found in loaded files');
  }
  return standInEngine({ getDescFromId: desc, getIdFromDesc: idOfDesc });
}
function load(mp) {
  return new Function('mp', helpers +
    'return { descOfForm: descOfForm, descWord: descWord, idOfWord: idOfWord, rowsByWord: rowsByWord,' +
    ' hexOfWord: hexOfWord, idOf: idOf, clientIdOfDesc: clientIdOfDesc, clientFormOfDesc: clientFormOfDesc,' +
    ' clientHexOfDesc: clientHexOfDesc };')(mp);
}
const before = load(engine(['Skyrim.esm', 'Update.esm', 'Populated Cities Towns Villages Legendary.esp'], ['Light.esp']));
// A plugin added in front: every full plugin after Skyrim.esm moves a slot, and the light one too.
const after = load(engine(['Skyrim.esm', 'New.esp', 'Update.esm', 'Populated Cities Towns Villages Legendary.esp'],
                          ['NewLight.esp', 'Light.esp']));
const leek = 0x0200b4a3;   // b4a3 in the third full plugin
const lamp = 0xfe000812;   // 812 in the first light plugin
const saved = [before.descOfForm(leek), before.descOfForm(lamp), before.descOfForm(0xff00abcd)];
yes('H1 a saved form keeps its plugin and its own id', JSON.stringify(saved) ===
    JSON.stringify(['b4a3:Populated Cities Towns Villages Legendary.esp', '812:Light.esp', 'abcd']));
yes('H2 under the new load order the saved desc is the same record at its new id',
    after.idOf(saved[0]) === 0x0300b4a3 && after.idOf(saved[1]) === 0xfe001812);
yes('H3 a server-made id comes back as itself', after.idOf(saved[2]) === 0xff00abcd);
yes('H4 nothing saves as nothing', before.descOfForm(0) === '' && before.descWord(0) === '' && before.idOfWord('') === 0);
const word = before.descWord(leek);
yes('H5 a page\'s word is one word, a plugin name with spaces and all', !/\s/.test(word) && /%20/.test(word));
yes('H6 and it comes back as the new load order\'s id, and as its hex',
    after.idOfWord(word) === 0x0300b4a3 && after.hexOfWord(word) === '300b4a3');
yes('H7 a word that is not a descriptor names nothing',
    after.idOfWord('%E0%A4%A') === 0 && after.idOfWord('zz:Skyrim.esm') === 0 && after.idOfWord('a b') === 0);
const rowsSaved = before.rowsByWord([{ base: leek.toString(16), nth: 0 }, { base: leek, nth: 1 }, { base: '', nth: 2 }]);
yes('H8 a view\'s rows keep their item as the word, whether it came as hex or a number',
    rowsSaved[0].base === word && rowsSaved[1].base === word && rowsSaved[2].base === '' && rowsSaved[1].nth === 1);

// The client's helpers, as a script runs them, over a game with this load order.
const game = { Game: {
  getModByName: function (f) { return ['Skyrim.esm', 'New.esp', 'Update.esm'].indexOf(f) >= 0 ? ['Skyrim.esm', 'New.esp', 'Update.esm'].indexOf(f) : 255; },
  getLightModByName: function (f) { return f === 'Light.esp' ? 1 : 0xffff; },
  getFormEx: function (id) { return { id: id }; }
} };
const idIn = new Function('return ' + after.clientIdOfDesc())();
const formIn = new Function('return ' + after.clientFormOfDesc())();
const hexIn = new Function('return ' + after.clientHexOfDesc())();
yes('C1 a full plugin\'s form is that game\'s id', idIn(game, '1d4:Update.esm') === 0x020001d4);
yes('C2 a light plugin\'s, with its light slot', idIn(game, '812:Light.esp') === 0xfe001812);
yes('C3 a form the server made keeps the server\'s id', idIn(game, 'abcd') === 0xff00abcd);
yes('C4 a plugin the game does not have is none, and so is nonsense',
    idIn(game, '1:Gone.esp') === 0 && idIn(game, '') === 0 && idIn(game, 'x:Skyrim.esm') === 0 &&
    idIn(game, '1812:Light.esp') === 0);
yes('C5 the form and the hex are of that id', formIn(game, '1d4:Update.esm').id === 0x020001d4 &&
    formIn(game, '1:Gone.esp') === null && hexIn(game, '812:Light.esp') === 'fe001812' && hexIn(game, '1:Gone.esp') === '');

// ------------------------------------- 4. whole pack entries (part two)
/*
  A fake of the engine's encodeInventory and decodeInventory (StableIds in the
  fork, whose own unit test holds the real one): an id a plugin owns becomes
  its descriptor, a brewed bottle whose baseId is the hash of what it carries
  becomes "made", and back; a plain number reads as itself; a forgotten
  plugin's entry is dropped; a plugin neither loaded nor forgotten throws.
*/
const hash = (made) => {
  const h = made.effects.reduce((a, x) => Math.imul(a ^ (Number(x.effectId) >>> 0), 16777619) >>> 0, 2166136261);
  return (0xff800000 | ((h ^ (h >>> 23)) & 0x7fffff)) >>> 0;
};
function stable(full, light, forget) {
  const e = engine(full, light);
  const out = (id) => (typeof id !== 'number' || !id || id >= 0xff000000) ? id : e.getDescFromId(id);
  const back = (v, where) => {
    if (typeof v === 'number') { return v; }
    const file = v.slice(v.indexOf(':') + 1);
    if (full.indexOf(file) < 0 && light.indexOf(file) < 0) {
      if ((forget || []).indexOf(file) >= 0) { return null; }
      throw new Error(where + ' is ' + v + ', but ' + file + ' is not in the server\'s load order');
    }
    return e.getIdFromDesc(v);
  };
  return standInEngine({
    encodeInventory(inv) {
      return { entries: inv.entries.map((x) => {
        const y = JSON.parse(JSON.stringify(x));
        const made = y.made && y.baseId === hash(y.made);
        if (y.made) { y.made.effects.forEach((f) => { f.effectId = out(f.effectId); }); }
        y.baseId = made ? 'made' : out(y.baseId);
        if (y.poisonId) { y.poisonId = out(y.poisonId); }
        return y;
      }) };
    },
    decodeInventory(inv, where) {
      const kept = [];
      inv.entries.forEach((x, i) => {
        const y = JSON.parse(JSON.stringify(x));
        if (y.made) {
          y.made.effects.forEach((f) => { f.effectId = back(f.effectId, where); });
          if (y.made.effects.some((f) => f === null || f.effectId === null)) { return; }
        }
        y.baseId = y.baseId === 'made' ? hash(y.made) : back(y.baseId, where + ' entry ' + i + ' baseId');
        if (y.baseId === null) { return; }
        if (y.poisonId) {
          y.poisonId = back(y.poisonId, where + ' entry ' + i + ' poisonId');
          if (y.poisonId === null) { delete y.poisonId; delete y.poisonCount; }
        }
        kept.push(y);
      });
      return { entries: kept };
    }
  });
}
const packed = new Function(helpers + 'return { packIds: packIds, packText: packText, migratePackText: migratePackText };')();
const oldOrder = [['Skyrim.esm', 'Update.esm', 'Sword.esp'], ['Light.esp']];
const newOrder = [['Skyrim.esm', 'New.esp', 'Update.esm', 'Sword.esp'], ['NewLight.esp', 'Light.esp']];
const was = stable(oldOrder[0], oldOrder[1]), now = stable(newOrder[0], newOrder[1]);
const sword = 0x02000801, lantern = 0xfe000812;
const brew = (order) => ({ name: 'Sword Oil', effects: [{ effectId: order === newOrder ? 0x03000900 : 0x02000900, magnitude: 1 }] });
const bottleEntry = (order) => { const made = brew(order); return { baseId: hash(made), count: 1, made: made }; };
const bottleOld = bottleEntry(oldOrder), bottleNew = bottleEntry(newOrder);
// A trader's state as the ledger keeps it: stock rows that name their entry's
// baseId beside it, a waiting trade with an inventory in it, gold.
const trader = {
  version: 1, purse: 250, revision: 3,
  stock: [
    { baseId: sword, count: 2, name: 'Sword', entry: { baseId: sword, count: 2 } },
    { baseId: bottleOld.baseId, count: 1, name: 'Sword Oil', entry: bottleOld },
    { baseId: lantern, count: 1, name: 'Lamp', entry: { baseId: lantern, count: 1, poisonId: sword, poisonCount: 2 } }
  ],
  pending: { credit: [{ baseId: 15, count: 40 }], creditAttempt: { expected: { entries: [{ baseId: sword, count: 1 }] } } },
  commissions: { held: {}, cool: {} }
};
const kept = packed.packIds(was, trader, 'out', 'the merchant ledger');
const keptText = JSON.stringify(kept);
yes('P1 a trader kept by plugin names plugins, and a brewed bottle as made',
    keptText.indexOf('"801:Sword.esp"') >= 0 && keptText.indexOf('"812:Light.esp"') >= 0 &&
    kept.stock[1].entry.baseId === 'made' && kept.stock[1].baseId === 'made' && kept.pending.credit[0].baseId === 'f:Skyrim.esm' &&
    kept.stock[2].entry.poisonId === '801:Sword.esp');
const back = packed.packIds(now, kept, 'in', 'the merchant ledger');
yes('P2 read under a load order with a plugin put in front, every piece is the same record at its new id',
    back.stock[0].entry.baseId === 0x03000801 && back.stock[0].baseId === 0x03000801 &&
    back.stock[2].entry.baseId === 0xfe001812 && back.stock[2].entry.poisonId === 0x03000801 &&
    back.pending.creditAttempt.expected.entries[0].baseId === 0x03000801);
yes('P3 a stock row follows its brewed bottle, whose id is worked out again from what it carries',
    back.stock[1].entry.baseId === bottleNew.baseId && back.stock[1].baseId === bottleNew.baseId &&
    bottleNew.baseId !== bottleOld.baseId && back.stock[1].name === 'Sword Oil');
yes('P4 the rest of the trader is as it was, keys in their order',
    back.purse === 250 && back.revision === 3 && JSON.stringify(Object.keys(back.stock[2])) === JSON.stringify(Object.keys(trader.stock[2])) &&
    JSON.stringify(back.commissions) === JSON.stringify(trader.commissions));
yes('P5 a trader kept before this, in plain numbers, reads as itself',
    JSON.stringify(packed.packIds(was, trader, 'in', 'the merchant ledger')) === JSON.stringify(trader));
const forgot = stable(['Skyrim.esm', 'Update.esm'], ['Light.esp'], ['Sword.esp']);
const without = packed.packIds(forgot, kept, 'in', 'the merchant ledger');
yes('P6 a forgotten plugin\'s piece is dropped, with the row that holds it, and the rest stays',
    without.stock.length === 1 && without.stock[0].name === 'Lamp' && without.stock[0].entry.poisonId === undefined &&
    without.pending.creditAttempt.expected.entries.length === 0);
let threw = '';
try { packed.packIds(stable(['Skyrim.esm', 'Update.esm'], ['Light.esp']), kept, 'in', 'the merchant ledger'); } catch (e) { threw = String(e.message); }
yes('P7 a plugin neither loaded nor forgotten stops the read, naming what was read', /merchant ledger/.test(threw) && /Sword\.esp/.test(threw));
const book = JSON.stringify({ version: 1, state: { stalls: { a: { lines: [{ n: 1, entry: { baseId: sword }, count: 1, price: { goods: { base: lantern, count: 2, name: 'Lamp' } } }] } }, out: [], next: 2 } });
const bookKept = packed.packText(was, book, 'out', 'market-stalls.json', ['base']);
const bookBack = JSON.parse(packed.packText(now, bookKept, 'in', 'market-stalls.json', ['base']));
yes('P8 a register\'s text keeps its pieces and a price\'s goods base by plugin',
    /"812:Light\.esp"/.test(bookKept) && /"801:Sword\.esp"/.test(bookKept) &&
    bookBack.state.stalls.a.lines[0].entry.baseId === 0x03000801 && bookBack.state.stalls.a.lines[0].price.goods.base === 0xfe001812 &&
    packed.packText(now, null, 'in', 'x') === null);
const migrations = [];
packed.migratePackText(was, book, 'market-stalls.json', (text) => migrations.push(text), ['base']);
packed.migratePackText(now, bookKept, 'market-stalls.json', (text) => migrations.push(text), ['base']);
packed.migratePackText(now, null, 'market-stalls.json', (text) => migrations.push(text), ['base']);
yes('P10 opening an old register schedules one migration and reopening a stable register does not write again',
    migrations.length === 1 && migrations[0] === bookKept);
let noEngine = '';
try { packed.packIds({}, trader, 'out', 'the merchant ledger'); } catch (e) { noEngine = String(e.message); }
yes('P9 an engine without the converter is said, never written raw', /no encodeInventory/.test(noEngine));

// Where the gamemode keeps whole pack entries, it goes through them.
const src = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
yes('W1 the merchant ledger and the traders\' copies are given the engine',
    /createPrivateMerchantLedger\([\s\S]{0,400}writePrivateEconomyLedger\.bind\(mp\) : null,mp\),mp\)/.test(src('npc-server-startup.ts')));
yes('W2 a trade\'s terms are hashed over its pieces by plugin',
    /stableForm: function \(value\) \{ return packIds\(mp, value, 'out'/.test(src('npc-server-startup.ts')) &&
    /stableForm:deps\.stableForm/.test(fs.readFileSync(path.join(ROOT, 'game', 'merchant-trading.js'), 'utf8')) &&
    /stableForm: env\.stableForm/.test(fs.readFileSync(path.join(ROOT, 'game', 'merchant-trading.js'), 'utf8')));
yes('W3 the stall, ship and cart registers are read and written through packText',
    ['market-stalls-bundle.ts', 'trade-dock-bundle.ts', 'trade-carts-bundle.ts'].every((f) =>
      /openRegister\(packText\(mp, t, 'in', FILE/.test(src(f)) && /packText\(mp, [A-Z_]+\.saveRegister\(next\), 'out', FILE/.test(src(f))));
const rawRows = [...rows].filter(([, r]) => /\braw\b/.test(r.keeps)).map(([n]) => n);
yes('W4 no row of the list keeps a raw id' + (rawRows.length ? ' (' + rawRows.join(', ') + ')' : ''), rawRows.length === 0);

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
