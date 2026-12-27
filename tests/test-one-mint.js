const observedOfferVersion = require('./fixtures/trade-version');
// test-one-mint.js
//
// Authorized coin sources are explicit and bounded. A character gets forty
// once; dungeon rewards use fixed tier ranges and durable return reservations.
// An event of staff's own makes the gold it gives, up to 1,000 each without the
// Council; a group's event is paid out of its host's pack
// (game/tests/test-events-register.js counts every coin of both).
// Merchant NPC starting purses are checked by test-npc-merchant-purses.js and
// test-merchant-ledger-storage.js; receipt-based trading conservation is checked
// by test-merchant-trading.js and test-merchant-settlement.js.
//
// Entry 326 on the To Do List is the economy with a bottom: traders who start
// with a purse and buy and sell against it, "so coin moves between people
// rather than appearing". The traders wait on a design Patrick and Djinn have
// not settled. The bottom is already built. Patrick, 21 September, as the
// spoils block in gamemode.js records it: "all weapons, armour, tools, and
// gold are not spawned in the world at all", and "everyone starts with 40
// gold, and we can add a job for gold later but that's just to start." So
// today the one mint is purse() in the spoils block: forty gold for each of
// an account's character slots on each server, with the mark on the
// character (#4670, #8982).
//
// An economy with a floor is only as good as that staying true, and nothing
// checked it. The entry's own check was Select-String for 'f:Skyrim\.esm'.
// Measured on 24 September, that pattern matches 1,099 descriptors on 228
// lines, frost salts (3ad5f:Skyrim.esm) among them, and not one of them is
// gold, because gold is not written as a descriptor anywhere in the file. So
// this reads the file properly instead:
//
//   1. purse() hands over forty once, and still says no after a restart. The
//      entry names the trap: a purse held in a Map "resets to full on every
//      server update, which is a money printer on a schedule".
//   2. Every write into a pack is in a function on the list below, with the
//      reason it cannot make a coin. A new one fails here until somebody has
//      read it and put it on the list.
//   3. No descriptor in the file names Gold001, so addItem, the shift, the
//      deed, the key, the mold and the testers' /give can never hand gold
//      over, and every addItem caller takes its descriptor out of a table.
//   4. A trade moves coin and never makes it: the total is the same after.
//   5. No recipe in the load order makes gold, and the gamemode never asks
//      Papyrus to AddItem.
//
// WHAT THIS CANNOT SEE. A mod that hands out gold on somebody's own machine
// loses the gold, which known.md says for Tavern Games; that is the engine's
// business and not this file's. And a recipe added to the collection after
// game/data/recipes.json was last built is not in it until Build-RecipeTable.ps1
// runs again.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..'); // the tests are in tests\, the repository is one folder up
const fs = require('fs');
const path = require('path');
const standInEngine = require('./stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const RECIPES = process.env.RECIPES || path.join(REPO_DIR, 'game', 'data', 'recipes.json');
const CR = String.fromCharCode(13);
const src = require('./gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

/* A check that throws is a failed check, not a harness that stops halfway. */
function attempt(what, f) {
  try { f(); } catch (e) { yes(what + ' threw: ' + (e && e.message ? e.message : e), false); }
}

function lift(from, to) {
  const a = src.indexOf(from);
  if (a < 0) { return null; }
  const b = src.indexOf(to, a);
  return b < 0 ? null : src.slice(a, b + to.length);
}

/* Gold001. The same number in every load order, which is why the spoils block
   writes it as a number rather than as a descriptor. */
const GOLD = 0x0000000F;

function goldIn(pack) {
  let n = 0;
  const entries = (pack && pack.entries) || [];
  for (let i = 0; i < entries.length; i++) {
    if (entries[i] && entries[i].baseId === GOLD) { n += entries[i].count; }
  }
  return n;
}

/*
  A fake mp over a plain store. mp.get hands back a COPY, the way the real
  server does: it converts the property into a fresh JavaScript value on every
  read. A rig that handed back the stored object would let a function change a
  pack without ever writing it, and pass tests the server would fail.
*/
function fakeMp(store, extra) {
  const mp = standInEngine({
    makeProperty: function () { },
    get: function (id, key) {
      const row = store[id];
      if (!row) { return undefined; }
      if (row.broken === key) { throw new Error('cannot read ' + key); }
      const v = row[key];
      return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
    },
    set: function (id, key, v) {
      if (!store[id]) { store[id] = {}; }
      store[id][key] = JSON.parse(JSON.stringify(v));
    },
    // The fork's two-pack write (#5814): both packs, as set writes each.
    setInventoriesTogether: function (a, packA, b, packB) {
      if (a === b) { throw new Error('setInventoriesTogether needs two forms'); }
      mp.set(a, 'inventory', packA);
      mp.set(b, 'inventory', packB);
      return true;
    },
    lookupEspmRecordById: function () { return null; }
  });
  for (const k in (extra || {})) { mp[k] = extra[k]; }
  return mp;
}

// ------------------------------------------------------ reading the file
/*
  TWO COPIES OF THE FILE, EACH THE SAME LENGTH AS IT, so a position in one is
  the same position in the other and the same line.

    code  comments blanked and strings kept, because 'inventory' is a string.
    bare  comments, strings and regular expressions blanked, so every brace
          left is a brace in the code and a function's body can be matched
          from its first brace to its last.

  A reader that lost its place would put a function's end in the wrong place,
  and every answer below would be about the wrong function. So the first check
  is that what is left balances.
*/
function blankOut(s) {
  const n = s.length;
  const code = s.split('');
  const bare = s.split('');
  function wipe(arr, a, b) {
    for (let k = a; k < b && k < n; k++) { if (arr[k] !== '\n') { arr[k] = ' '; } }
  }
  const WORD = /[A-Za-z0-9_$]/;
  const BEFORE_REGEX = '(,=:[!&|?{};+-*%<>~^';
  const KEYWORD = /^(return|typeof|case|in|of|new|delete|void|throw|instanceof|do|else|yield|await)$/;
  let prev = '', word = '';
  let i = 0;
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (c === '/' && d === '/') {
      let j = s.indexOf('\n', i);
      if (j < 0) { j = n; }
      wipe(code, i, j); wipe(bare, i, j);
      i = j;
      continue;
    }
    if (c === '/' && d === '*') {
      let j = s.indexOf('*/', i + 2);
      j = (j < 0) ? n : j + 2;
      wipe(code, i, j); wipe(bare, i, j);
      i = j;
      continue;
    }
    if (c === '\'' || c === '"' || c === '`') {
      let j = i + 1;
      while (j < n && s[j] !== c) { j += (s[j] === '\\') ? 2 : 1; }
      wipe(bare, i + 1, j);
      i = j + 1; prev = c; word = '';
      continue;
    }
    if (c === '/' && (word ? KEYWORD.test(word)
                           : (prev === '' || BEFORE_REGEX.indexOf(prev) !== -1))) {
      let j = i + 1, inClass = false;
      while (j < n && s[j] !== '\n') {
        if (s[j] === '\\') { j += 2; continue; }
        if (s[j] === '[') { inClass = true; }
        else if (s[j] === ']') { inClass = false; }
        else if (s[j] === '/' && !inClass) { break; }
        j++;
      }
      j++;
      while (j < n && /[a-z]/i.test(s[j])) { j++; }
      wipe(bare, i + 1, j);
      i = j; prev = '/'; word = '';
      continue;
    }
    if (c === ' ' || c === '\n' || c === '\t') { i++; continue; }
    if (WORD.test(c)) {
      let j = i;
      while (j < n && WORD.test(s[j])) { j++; }
      word = s.slice(i, j); prev = s[j - 1]; i = j;
      continue;
    }
    prev = c; word = ''; i++;
  }
  return { code: code.join(''), bare: bare.join('') };
}

const read = blankOut(src);
const code = read.code;
const bare = read.bare;
{
  const count = function (ch) { return bare.split(ch).length - 1; };
  yes('the reader kept its place: braces, brackets and parentheses balance',
      code.length === src.length && bare.length === src.length &&
      count('{') === count('}') && count('(') === count(')') &&
      count('[') === count(']'));
}

const lineStarts = [0];
for (let i = 0; i < src.length; i++) {
  if (src.charCodeAt(i) === 10) { lineStarts.push(i + 1); }
}
function lineOf(p) {
  let lo = 0, hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= p) { lo = mid; } else { hi = mid - 1; }
  }
  return lo + 1;
}

/* Every named function, from its first brace to its last. */
const fns = [];
{
  const re = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = re.exec(bare)) !== null) {
    let k = m.index + m[0].length - 1, depth = 0;
    for (; k < bare.length; k++) {
      if (bare[k] === '(') { depth++; }
      else if (bare[k] === ')') { depth--; if (depth === 0) { break; } }
    }
    const open = bare.indexOf('{', k);
    let end = -1;
    depth = 0;
    for (let q = open; q >= 0 && q < bare.length; q++) {
      if (bare[q] === '{') { depth++; }
      else if (bare[q] === '}') { depth--; if (depth === 0) { end = q; break; } }
    }
    fns.push({ name: m[1], open: open, end: end });
  }
}

/* Every hand written block between its ==== markers, by its short name. */
const blocks = [];
{
  const re = /^\/\/ ==== thornswood ([a-z ]+?)(?:[:,][^\n]*)? ====$/gm;
  let m;
  while ((m = re.exec(src)) !== null) {
    const endAt = src.indexOf('// ==== end thornswood ' + m[1] + ' ====', m.index);
    blocks.push({ name: m[1], start: m.index, end: endAt < 0 ? src.length : endAt });
  }
}

/* Where a position is: the block, then the innermost named function. */
function where(p) {
  let block = 'outer';
  for (const b of blocks) { if (p >= b.start && p < b.end) { block = b.name; } }
  let fn = null;
  for (const f of fns) {
    if (f.open <= p && p <= f.end && (!fn || f.open > fn.open)) { fn = f; }
  }
  return block + '/' + (fn ? fn.name : '(top)');
}

/* A function's body, out of code by default or out of bare when a check must
   not be fooled by a word inside a string. */
function bodyOf(key, text) {
  for (const f of fns) {
    if (f.end > f.open && where(f.open) === key) { return (text || code).slice(f.open, f.end + 1); }
  }
  return null;
}

// ------------------------------------------------------------ 1. the mint
/*
  purse(), driven out of the real spoils block over a fake mp.

  THE RESTART IS THE CHECK THAT MATTERS. A fresh copy of the block over the
  same store is what the server coming back up looks like, and a deploy of the
  gamemode is the same thing. A purse that remembered who had been paid in a
  Map would pay everybody again every time; the mark on the character is what
  stops it.
*/
const spoils = lift('// ==== thornswood spoils ====', '// ==== end thornswood spoils ====');
yes('the spoils block is in the gamemode', spoils !== null);

// The door list's accounts (#4670): profile -> every profile of its account
// on this server, forgotten ones included, as __thornswoodAccountProfiles
// answers; the account's slots (#8982) as __thornswoodAccountSlots answers;
// and the engine's profile -> actors.
function accountsOver(store, kin, slots) {
  const acctOf = (pid) => { for (const acct in kin) if (kin[acct].indexOf(Number(pid)) >= 0) return acct; return null; };
  return {
    __thornswoodAccountProfiles: function (pid) { const a = acctOf(pid); return a ? kin[a].slice() : null; },
    __thornswoodAccountSlots: function (pid) { const a = acctOf(pid); return (a && slots && slots[a] > 0) ? slots[a] : null; }
  };
}
function spoilsOver(store, kin, said, slots, removed) {
  try {
    const fn = new Function(
      'globalThis', 'mp', 'console', 'idOf', 'TOOLS', 'setTimeout', 'require',
      spoils + '\nreturn globalThis.__thornswoodSpoils;');
    const actorsOf = function (pid) {
      return Object.keys(store).map(Number).filter(function (id) { return store[id].profileId === pid; });
    };
    const api = fn(accountsOver(store, kin || {}, slots || {}), fakeMp(store, { getActorsByProfileId: actorsOf }),
                   { log: function () { if (said) said.push([].slice.call(arguments).join(' ')); } },
                   function () { return 0; }, {}, function () { }, function (name) {
                     if (name === 'path') return path;
                     if (name === 'fs') return {
                       readFileSync: function (file) {
                         if (file === 'server-settings.json') return '{}';
                         return JSON.stringify(removed || []);
                       }
                     };
                     throw new Error('unexpected require ' + name);
                   });
    return (api && typeof api.purse === 'function') ? api : null;
  } catch (e) {
    return null;
  }
}

const packs = {};
// Account one holds profiles 501 (A), 502 (B) and 503, forgotten (C), and
// has one slot; 600 is on no account the door list names.
const KIN = { one: [501, 502, 503] };
const SLOTS = { one: 1 };
const first = spoils !== null ? spoilsOver(packs, KIN, null, SLOTS) : null;
yes('and it hands out a purse', first !== null);
if (first !== null) {
  const A = 0xff000058, B = 0xff000059;
  packs[A] = { inventory: { entries: [] }, profileId: 501 };

  yes('the purse is forty, the number Patrick gave', first.PURSE === 40);
  yes('a character nobody has paid is handed it', first.purse(A) === true);
  yes('and it is forty gold, as Gold001', goldIn(packs[A].inventory) === 40);
  yes('a second time they are handed nothing',
      first.purse(A) === false && goldIn(packs[A].inventory) === 40);

  const afterRestart = spoilsOver(packs, KIN, null, SLOTS);
  yes('AFTER A RESTART they are still handed nothing, because the mark is on the character',
      afterRestart !== null && afterRestart.purse(A) === false &&
      goldIn(packs[A].inventory) === 40);

  packs[B] = { inventory: { entries: [] }, profileId: 502, broken: first.PURSE_PROPERTY };
  yes('when the mark cannot be read, nothing is handed over',
      first.purse(B) === false && goldIn(packs[B].inventory) === 0);

  // #4670: forget a character and make the next one on the same account.
  const C = 0xff00005a;
  packs[C] = { inventory: { entries: [] }, profileId: 503 };
  yes('FORGET AND REMAKE: an account whose one slot was paid hands its next character nothing (#4670)',
      first.purse(C) === false && goldIn(packs[C].inventory) === 0);

  const replaced = { [C]: { inventory: { entries: [] }, profileId: 503 } };
  const afterDelete = spoilsOver(replaced, KIN, null, SLOTS, [501]);
  yes('permanent deletion cannot reset the starter purse allowance',
      afterDelete !== null && afterDelete.purse(C) === false && goldIn(replaced[C].inventory) === 0);

  // #8982, Patrick's B: each character gets forty while fewer of the
  // account's characters were paid than it has slots.
  const said = [];
  const KIN2 = { two: [701, 702, 703, 704] };
  const second = spoilsOver(packs, KIN2, said, { two: 3 });
  const D = 0xff00005b, E = 0xff00005c, G = 0xff00005e, H = 0xff00005f;
  packs[D] = { inventory: { entries: [] }, profileId: 701 };
  packs[E] = { inventory: { entries: [] }, profileId: 702 };
  packs[G] = { inventory: { entries: [] }, profileId: 703 };
  packs[H] = { inventory: { entries: [] }, profileId: 704 };
  yes('the first character of a three slot account is handed forty',
      second !== null && second.purse(D) === true && goldIn(packs[D].inventory) === 40);
  yes('A SECOND CHARACTER ON THE ACCOUNT IS HANDED FORTY TOO (#8982)',
      second.purse(E) === true && goldIn(packs[E].inventory) === 40);
  yes('and the third, the last slot',
      second.purse(G) === true && goldIn(packs[G].inventory) === 40);
  yes('a fourth, made after one was forgotten, is handed nothing: the forgotten one\'s purse counts',
      second.purse(H) === false && goldIn(packs[H].inventory) === 0);
  const F = 0xff00005d;
  packs[F] = { inventory: { entries: [] }, profileId: 600 };
  yes('a profile the door list names no account for is handed nothing',
      second.purse(F) === false && goldIn(packs[F].inventory) === 0);
  const noSlots = spoilsOver(packs, { three: [801] }, said, {});
  const J = 0xff000060;
  packs[J] = { inventory: { entries: [] }, profileId: 801 };
  yes('an account the door list gives no slots for is handed nothing',
      noSlots.purse(J) === false && goldIn(packs[J].inventory) === 0);

  // Why none is said, once per character, so the log tells the slots rule
  // from an account that cannot be told.
  const refused = (id) => said.filter((l) => l.indexOf((id >>> 0).toString(16) + ' was not handed a starting purse') >= 0);
  yes('WHY NONE (#8982): the fourth is said to be refused with the slots and who had them',
      refused(H).length === 1 && /3 slot\(s\) and 3 of its characters had one \(ff00005b, ff00005c, ff00005e\)/.test(refused(H)[0]));
  yes('and a profile with no account is said to be one the door list names no account for',
      refused(F).length === 1 && /names no account for profile 600/.test(refused(F)[0]));
  yes('and an account with no slots is said to be one the door list names no slots for',
      refused(J).length === 1 && /names no slots for the account of profile 801/.test(refused(J)[0]));
  second.purse(H); second.purse(F);
  yes('and each is said once, though purse() runs for them every tick',
      refused(H).length === 1 && refused(F).length === 1);
  yes('a character that was paid has no refusal line',
      refused(D).length === 0 && refused(E).length === 0);
}

// ---------------------------------------------- 2. every write into a pack
/*
  Every mp.set of 'inventory' in the file, by the function it is in, and the
  number of them there. Each is here with the reason it cannot make a coin.

  THIS LIST IS THE CHECK. Measured on 24 September: thirteen functions write a
  pack, fourteen writes between them. A function that is not on it fails until
  somebody has read it and added it with its reason, and one that has stopped
  writing a pack fails too, so that a new function which happens to take its
  name is read rather than waved through.
*/
const WRITERS = {
  'outer/addItem': [1, 'adds by descriptor, and section 3 says no descriptor in this file is gold'],
  'outer/addItemsAtomic': [1, 'adds verified fish, hanging-game and carcass descriptor bundles; the caller audit below pins those paths'],
  'outer/takeItem': [1, 'only takes things away'],
  'outer/takeItemById': [1, 'only takes things away'],
  'outer/wearTool': [1, 'writes back the pack it has just read with one tool of a stack renamed for its uses left, or taken away when it breaks. No base is added and no count grows (test-scenario-4906-tool-wear.js)'],
  'needs/boilCarried': [1, 'a finished boil turns the River Water a pack holds into the same count of Clean Water (#4790): bottles of water, never gold'],
  'outer/giveShift': [1, 'the shift, out of CHARGEN.shift'],
  'outer/rieklingShift': [1, 'a new riekling\'s shift taken back and its own plain clothes, out of CHARGEN.rieklingShift, put in (#614): clothing descriptors, never gold'],
  'outer/giveItems': [1, 'descriptor pairs, and nothing calls it (checked below)'],
  'staff spells/(top)': [1, 'a refused spell tome sends back the pack the server already holds (#2261), so it adds nothing'],
  'property/giveDeed': [1, 'one deed, DEED'],
  'property/giveNamed': [1, 'one named key or mold, KEY or MOLD'],
  'property/takeBlankMold': [1, 'only takes a mold away'],
  'property/courtPour': [1, 'a court\'s gold into its coffer\'s chest (#9846): the gold is what fares, board fees and taxes took out of packs or sales first, counted in courtBook, and how much of it a chest was given is written on that chest in the same turn (test-scenario-courts.js)'],
  'outer/moveGold': [1, 'gold between a group\'s coffer and a pack (#9838): the same count off one pile and onto the other, refused when the first holds less, both set in one mp.setInventoriesTogether or neither, so none is made (test-scenario-office.js)'],
  // Skyrim's own window on the server's records (#10249). What is written here is a
  // container, never a pack, and nothing leaves it that its record has not let go of:
  // the checks on takeShown, onTake and reserve below.
  'pack window/show': [1, 'what is left of a dungeon chest\'s roll in the ledger, put into that chest as it is opened'],
  'pack window/unshow': [1, 'only takes away what show put in and nobody took'],
  'pack window/fill': [1, 'what a drop box or a body\'s ledger entry holds, shown in a container whose every take is asked of that record'],
  'pack window/adjust': [1, 'the same window after a take or a put its record has answered'],
  'pack window/closed': [1, 'empties the window as it shuts'],
  'spoils/purse': [1, 'THE MINT: forty gold a character, no more characters paid than the account has slots'],
  'trade/moveById': [1, 'moves a pile from one pack to the other, both packs in one bothPacks (section 4)'],
  'trade/saleById': [1, 'a company sale (#1393): the things out of the seller\'s pack and out of the world with the seller\'s share in, and the price less the worker\'s cut out of the worker\'s pack, which is never less than the share; both packs in one bothPacks (section 4)'],
  'trade/bothPacks': [1, 'sets the two packs moveById or saleById worked out, both or neither, through mp.setInventoriesTogether (#5814); it adds nothing of its own, and a new caller of it is a new writer this list fails on'],
  'durability/writePack': [1, 'writes back a pack or chest it has just read: a stack renamed for its condition, or a kit or a broken piece taken away. No base is added and no count grows (test-1384-condition.js)'],
  'spoilage/writeInventory': [1, 'writes back a pack or chest it has just read: food renamed for its days left or its salting or smoking, food that went off turned into as many Spoiled Food (19100:Thornswood-Content.esp, never gold) named for it, and the Salt Pile or Firewood a cook used. A preserved stack is split off the stack it came from, so no count grows (#3163, test-3163-spoilage.js)'],
  'farming/compost': [2, 'one Spoiled Food taken off the pack it has just read to work into a plot, and that same pack put back as it was when the plot will not take the write; it never adds (#3526, test-3526-compost.js)'],
  'hair dye/setPack': [1, 'writes back the pack it has just read: a hair dye\'s inputs taken and one entry named for the dye added to the list\'s item (a Bowl, never gold), or one dye taken away, or the pack it read put back when the hair would not take (#2675, test-2675-hair-dye-wiring.js)'],
  'trade ships/packGive': [1, 'the dock\'s hand out (#2700) and a cart\'s collect, take back and raid (#3158, the same function through __thornswoodCargoHands): only a piece the manifest begin() hands back, each first debited off a pack (a load takes through packFirst since #5908), so never coin (trade-cargo refuses base 0xF aboard) and never more than was loaded (test-2700-trade-ship-dock.js, test-3158-trade-carts.js)'],
  'dungeons/rewardCommand': [2, 'the package dungeons\' reward chest (#9179), a dungeon reward like the checked one (header): prepare empties the chest, apply puts in the rolled entries of an admin\'s loot tier, which may name gold. Bounded by each item\'s max count (validateContent), at most 64 entries, one grant per run and chest by its marker, so a retry never pays twice'],
  'pets/takeFood': [1, 'taming a stray (#8109): writes back the pack it has just read with the kind\'s raw meat counts lowered by what it eats, the emptied stacks left out and minted entries passed over; no base is added and no count grows (test-8109-pets.js)'],
  'take back/doAsk': [1, 'an admin\'s take back (#6271): writes back the pack it has just read with the asked record\'s counts lowered, never below 0, and the emptied stacks left out; no base is added and no count grows (test-6271-take-back.js)']
};

const writes = {};
{
  // A pack is written by mp.set of 'inventory', by mp.setInventoriesTogether
  // (both packs, #5814), or by a call to the trade block's bothPacks, which
  // makes that one and is counted where it is called.
  const res = [/\bmp\.set\(\s*[^,()]+,\s*(['"])inventory\1/g, /\bmp\.setInventoriesTogether\(/g,
               /(?<!function )\bbothPacks\(/g];
  for (const re of res) {
    let m;
    while ((m = re.exec(code)) !== null) {
      const at = where(m.index);
      (writes[at] = writes[at] || []).push(lineOf(m.index));
    }
  }
}
yes('the writes into a pack were found at all', Object.keys(writes).length >= 10);
for (const at of Object.keys(writes).sort()) {
  const lines = writes[at];
  const known = WRITERS[at];
  if (!known) {
    yes(at + ' writes a pack at line ' + lines.join(', ') + ' and is not on the list. Read it for ' +
        'whether it can put a coin in a pack, then add it to WRITERS with the reason', false);
  } else if (known[0] !== lines.length) {
    yes(at + ' writes a pack ' + lines.length + ' time(s), at line ' + lines.join(', ') +
        ', and the list says ' + known[0] + '. Read the new one', false);
  } else {
    yes(at + ' writes a pack: ' + known[1], true);
  }
}
for (const at of Object.keys(WRITERS)) {
  if (!writes[at]) {
    yes(at + ' is on the list and no longer writes a pack. Take it off', false);
  }
}

{
  // Every 'inventory' in the code is read or written through mp.get or
  // mp.set by name, so no pack is written under a name the list cannot see.
  const re = /(['"])inventory\1/g;
  const loose = [];
  let m;
  while ((m = re.exec(code)) !== null) {
    const before = code.slice(Math.max(0, m.index - 80), m.index);
    if (!/\bmp\.(get|set)\(\s*[^,()]+,\s*$/.test(before)) { loose.push(lineOf(m.index)); }
  }
  yes('every inventory in the code goes through mp.get or mp.set by name' +
      (loose.length ? ', and line ' + loose.join(', ') + ' does not' : ''), loose.length === 0);
}

{
  /*
    The merchant and mold CAS writers and the property-bound quest and pack
    writers are each counted here. packFirst (#4901) uses the same text in the
    property and furniture blocks and the cargo loads (#5908),
    which writes only the entries a cut made out of the pack it read. Its
    cuts only take: goldCut takes a count of gold out of one stack,
    furniture's cutOne takes one item, and the drop box's lays a stack out
    and refuses gold.
  */
  const calls = code.match(/\b\w+\.compareAndSetInventory\(/g) || [];
  const markedCalls = code.match(/\b\w+\.compareAndSetInventoryAndProperty\(/g) || [];
  // One packFirst per block that takes through it: property, furniture, the cargo loads (#5908), and any later one.
  const packFirstBlocks = (src.match(/\/\/ -- pack first \(#4901\), begin --/g) || []).length;
  const packDebit = /mp\.compareAndSetInventoryAndProperty\(actorId, \{ entries: before \}, receipt, \{ entries: out\.entries \},\s*sequence, who\.profileId, \{ name: markerField, expected: previousMarker, replacement: marker,/g;
  yes('merchant and mold CAS writers remain profile-bound and pack debit/reservation writers save private operation markers',
    calls.length === 2 && calls.every(call => call === 'mp.compareAndSetInventory(') &&
    /mp\.compareAndSetInventory\(id, expected, receipt, next, sequence, profile\)/.test(code) &&
    /mp\.compareAndSetInventory\(s.actor, s.inventory, s.receipt, next, s.sequence, s.profile\)/.test(code) &&
    markedCalls.length === packFirstBlocks + 3 && (code.match(packDebit) || []).length === packFirstBlocks && packFirstBlocks >= 3 &&
    /mp\.compareAndSetInventoryAndProperty\(actor,before,receipt,next,sequence,human\.profileId,/.test(code) &&
    /mp\.compareAndSetInventoryAndProperty\(id,expected,receipt,next,sequence,human\.profileId,\s*\{name:property,expected:before==null\?null:before,replacement:record,/.test(code) &&
    /mp\.compareAndSetInventoryAndProperty\(id,expected,receipt,next,sequence,human\.profileId,\s*\{name:\x27thornswoodBowReservation\x27,expected:debit\?null:sequence-1,replacement:debit\?sequence:null,\s*expectedLifeGeneration:owner\.life,expectedRuntimeIdentity:owner\.runtime\}/.test(code));
  yes('the mold writer adds only one named mold after selecting a blank, and refunds its original snapshot',
    /debit = blankMoldAfter\(source.inventory\)/.test(code) &&
    /named.entries.push\(\{baseId:idOf\(MOLD\),count:1,name:moldLabel\(building, no\)\}\)/.test(code) &&
    /replace\(taken.snapshot, source.inventory, alive\)/.test(code));
  const goldCut = lift('  function goldCut(amount, refusal) {', '\n  }\n') || '';
  const cutOne = lift('  function cutOne(entries, itemDesc) {', '\n  }\n') || '';
  yes('packFirst\'s cuts only take: goldCut lowers one stack of gold, cutOne one furniture item, and the drop box\'s stacks refuse gold',
    /e\.count -= amount;/.test(goldCut) && !/\+=|\+ amount/.test(goldCut) &&
    /e\.count = Number\(e\.count\) - 1;/.test(cutOne) && !/\+=|\+ 1/.test(cutOne) &&
    /\nfunction stackAt\(entries, mark, count\) \{(?:(?!\n\})[\s\S])*Number\(it\.baseId\) === 0xF \|\|[^\n]*\{ continue; \}/.test(code) &&
    /at = stackAt\(list, things\[i\]\.mark, n\);\s*\n\s*if \(at < 0\) \{ return 'Your pack changed\. Nothing was put in the box\.'; \}/.test(bodyOf('property/boxLeave') || ''));
  /*
    And three cuts give. The first (#4258): giveCut, which payOwed hands packFirst, adds
    to a pack exactly the rows the register owes that profile, and nothing
    else. A row is owed only by owe, and owe's callers are checked in the
    ledger section: each takes the same count off a record in the same
    function. landOwed takes the rows off once the pack was saved with them.
    The second is furniture's putOne (#7016): one item for a piece picked up,
    which pick hands packFirst only after the piece is off the register in
    the same write as the debit, and never gold.
    The third is a parcel handed over (#4560). It pushes the one stack its
    notice holds, which landParcel took off the sender's pack, and takes
    nothing; the notice comes down in the same landing, so the stack is
    handed over once.
  */
  const giveCut = lift('  function giveCut(rows) {', '\n  }\n') || '';
  const payOwed = lift('  function payOwed() {', '\n  }\n') || '';
  const landOwed = lift('  function landOwed(row, landed) {', '\n  }\n') || '';
  yes('giveCut adds only the rows owed, payOwed hands it only what owing holds for that profile, and landOwed takes those rows off',
    /rows\[r\]\.entries\[j\]/.test(giveCut) && (giveCut.match(/\+=|\+ |\.push\(/g) || []).length === 2 && /\+ give\.count;/.test(giveCut) && /entries\.push\(give\);/.test(giveCut) &&
    /var list = owing\[keys\[k\]\];/.test(payOwed) && /packs\.begin\(to, giveCut\(rows\), 'owed'/.test(payOwed) &&
    /if \(!landed\) \{ return ''; \}/.test(landOwed) && /return !paid\[r\.id\];/.test(landOwed));
  const putOne = lift('  function putOne(entries, itemDesc) {', '\n  }\n') || '';
  const pickFn = lift('    function pick(actorId, refHex, cmd, editor, history, withContents, anywhere) {', '\n    }\n') || '';
  yes('furniture\'s putOne adds one item and refuses gold, and pick hands it to packFirst after taking the piece off the register',
    /baseId === 0xF\) \{ return null; \}/.test(putOne) && (putOne.match(/\+ 1|\.push\(/g) || []).length === 2 &&
    /count: 1 \}\);/.test(putOne) && /taken: \[\]/.test(putOne) &&
    pickFn.indexOf('delete pieces[k];') > 0 && pickFn.indexOf('delete pieces[k];') < pickFn.indexOf('packs.begin(actorId, function (entries) {') &&
    /var put = api\.putOne\(entries, row\.itemDesc\);/.test(pickFn) &&
    (code.match(/api\.putOne\(/g) || []).length === 2 && /function loadLayout[\s\S]*?packs\.begin\(actorId[\s\S]*?api\.putOne\(entries,rows\[plan\.remove\[i\]\.key\]\.itemDesc\)/.test(code));
  const hand = lift('  function handParcel(', '\n  }\n') || '';
  const handLand = lift('  function landParcelHand(row, landed) {', '\n  }\n') || '';
  const parcelLand = lift('  function landParcel(row, landed) {', '\n  }\n') || '';
  yes('a parcel\'s hand over puts in only the stack its notice holds, which a saved pack gave up, and the notice comes down with it',
    /var give = recoverPropertyItem\(Object\.assign\(\{\}, p\.entry, \{ count: Number\(p\.count\) \}\)\);/.test(hand) &&
    /if \(!give\) \{ return 'The parcel holds something unavailable/.test(hand) &&
    /entries\.push\(give\);\s*\n\s*return \{ entries: entries, taken: \[\] \};/.test(hand) &&
    (hand.match(/entries\.push\(/g) || []).length === 1 &&
    /var kept = JSON\.parse\(JSON\.stringify\(row\.taken\[1\] \|\| \{\}\)\);/.test(parcelLand) &&
    /made\.parcel = \{ entry: kept, count: count, what: what \};/.test(parcelLand) &&
    /if \(!right \|\| n\.delivered\)/.test(handLand) && /n\.down = n\.delivered;/.test(handLand));
  yes('merchant credit comes from durable finite stock or its debited purse, checked by the settlement and trading regressions',
    /nextPurse = npcBuys \? state\.purse - gold : state\.purse \+ gold/.test(code) &&
    /credit = gold > tax \? \[\{baseId:GOLD_BASE,count:gold - tax\}\] : \[\]/.test(code) &&
    /saved !== pending\.debitReceipt/.test(code) && /pending\.phase !== 'credit'/.test(code));
}

{
  // Of all the writers, only these name gold: the mint that hands it out,
  // a court's coffer and a company sale. The fees and the fare once had their own (takeGold);
  // they take through packFirst now. The ledger paying a letter's held pay back out
  // (#1374), and a company sale (#1393), which puts the seller's share in
  // and takes more than that out of the worker's pack in the same step,
  // driven in section 4. A group's coffer (#9838) moves it between a chest and
  // a pack, driven just below. A sixth one naming gold is a second mint until
  // somebody has read it.

  const namesGold = /\b(GOLD|GOLD_ID|goldId)\b|\b0x0*[fF]\b/;
  const naming = [];
  for (const at of Object.keys(WRITERS)) {
    const body = bodyOf(at, bare);
    if (body !== null && namesGold.test(body)) { naming.push(at); }
  }
  naming.sort();
  // Payouts write no pack since #4258: they are owed, and packFirst pays them (above).
  // moveById checks the existing offer for gold solely to select which
  // successful atomic sale counts in the private record. Its inventory math is unchanged.
  // The fees and the fare take through packFirst's goldCut (#4901, #5908), which writes no pack itself.
  // A court's coffer is given the gold its register says it has and has not been given yet.
  yes('of the writers, only purse, the two trade paths, a group\'s coffer and a court\'s name gold' +
      (naming.length ? ' (' + naming.join(', ') + ')' : ''),
      naming.join(',') === 'outer/moveGold,property/courtPour,spoils/purse,trade/moveById,trade/saleById');
}

{
  // giveItems adds whatever pairs it is handed, with a sign. Nothing calls it
  // today; the day something does, what it is handed has to be read.
  const calls = (code.match(/\bgiveItems\(/g) || []).length;
  yes('nothing calls giveItems', calls === 1);
}

{
  const re = /\baddItemsAtomic\(/g;
  const callers = [];
  let match;
  while ((match = re.exec(code)) !== null) {
    if (/function\s+$/.test(code.slice(Math.max(0, match.index - 20), match.index))) { continue; }
    callers.push(where(match.index));
  }
  callers.sort();
  // A fish trap taken up hands back the trap and its water's catch, a
  // FISH_BY_BASE row, in one write (#4655). A body's parts come off one step
  // of the carcass panel at a time, each step one write (carcassPart, #9215).
  // A warrior who destroys a Dwemer machine takes its plates as scrap, in one
  // write (warriorSpoilsFor, #8415).
  yes('atomic item bundles are limited to harvests, the fish trap, a destroyed machine\'s scrap and starter supplies, and one hand-over of a Fisher\'s catch',
      callers.join(',') === 'character/command,outer/beginAppearance,outer/carcassPart,outer/collectFishTrap,outer/game,outer/warriorSpoilsFor' &&
      (code.match(/\bgive: addItemsAtomic\b/g) || []).length === 1);
  // A dungeon chest's or a body's gold leaves its container only after the ledger has
  // counted it out (#10249): the engine moves what takeShown lets go of, takeShown asks
  // the hook first, and the hook is reserve, which refuses what is not left and saves.
  const reserved = bodyOf('dungeon loot/reserve') || '', shown = bodyOf('pack window/takeShown') || '';
  yes('a dungeon reward\'s gold is counted down in the ledger, and saved, before the engine may move it',
      /want -= Math\.min\(want, keptLeft\.gold\);/.test(reserved) && /if \(want\) return \{ ok: false,/.test(reserved) &&
      reserved.indexOf('storage.save') > reserved.indexOf('if (want)') && reserved.indexOf('return { ok: true') > reserved.indexOf('storage.save') &&
      /return done\.ok \? undefined : false;/.test(bodyOf('dungeon loot/taking') || '') &&
      /if \(w\.take\(key, n\) === false\) \{ return false; \}/.test(shown) &&
      /var MOST_GOLD = PILES\[TOP_TIER\]\.end\.gold\[1\];/.test(code));
}

{
  /*
    A FARE (#1394) takes through packFirst's goldCut since #5908, like the
    fees: payFare refuses a fare of 0 or less before goldCut is reached, and
    its one caller, a ride, passes its fare, which is one of four and is
    refused at 0 or less first. All are checked here rather than trusted.
  */
  const callers = [];
  const re = /\bpayFare\(\s*[^,()]+,\s*[^,()]+,\s*([^,()]+?),/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    if (code.slice(Math.max(0, m.index - 9), m.index) === 'function ') { continue; }
    callers.push(m[1].trim());
  }
  yes('the fare taker is in the gamemode and refuses a fare of nothing',
      /function payFare\(actorId, hold, amount, reason\) \{\s*\n\s*var key = [^\n]*\n\s*var n = Number\(amount\);\s*\n\s*if \(!Number\.isInteger\(n\) \|\| n <= 0\) \{ return \{ why:/.test(code));
  const notice = /\bvar NOTICE_FEE = (\d+);/.exec(code);
  const job = /\bvar JOB_FEE = (\d+);/.exec(code);
  const letterFee = /\bvar LETTER_FEE = (\d+);/.exec(code);
  const letterPay = /\bvar LETTER_PAY = (\d+);/.exec(code);
  /*
    A HAUL (#1393). Posting a haul takes the company's haul fee (its terms,
    #512, #2695, apart from JOB_FEE) and the pay, a whole number
    above nothing, onto the ledger. It takes; it puts none in. A company
    sale is the trade block's saleById, section 4. A night in a bed was a
    caller too (#1392) until #1603: a night is paid in a trade now, and the
    server takes no price for one.
  */
  // And gold put in the drop box (#2298): n, a whole number above nothing, or refused first.
  // A post's cost (#2554) is its fee, NOTICE_FEE or JOB_FEE, and a job's reward, a whole number above nothing.
  // Since #4901 those four take through packFirst's goldCut, and since #5908 the fare does too.
  const cuts = [];
  const reCut = /\bgoldCut\(\s*([^,()]+),/g;
  let mc;
  while ((mc = reCut.exec(code)) !== null) {
    if (code.slice(Math.max(0, mc.index - 9), mc.index) === 'function ') { continue; }
    cuts.push(mc[1].trim());
  }
  yes('both journey paths pass a ride fare to payFare', callers.join(',') === 'price,price');
  // A parcel's cost (#4560): LETTER_FEE and the pay the sender names, never under PARCEL_PAY_MIN.
  const leave = bodyOf('property/boxLeave') || '';
  const landLeft = bodyOf('property/landBoxLeft') || '';
  yes('goldCut\'s seven callers take only the posting and delivery fees, the drop box deposit and its 20 gold fee for each thing, and a fare',
      cuts.slice().sort().join(',') === 'BOX_LEAVE_FEE * things.length,cost,cost,cost,cost,n,n' && /\bvar BOX_LEAVE_FEE = 20;/.test(code) &&
      /goldCut\(BOX_LEAVE_FEE \* things\.length,/.test(leave) && /fee: BOX_LEAVE_FEE \* things\.length,/.test(leave) &&
      /if \(row\.data\.fee\) funds\[hold\] = \(Number\(funds\[hold\]\) \|\| 0\) \+ row\.data\.fee;/.test(landLeft) &&
      /var n = Math\.floor\(Number\(amount\)\);\s*\n\s*if \(!\(n > 0\)/.test(code) &&
      /\bvar fee = isJob \? boardFee\(hold, 'job', JOB_FEE\) : boardFee\(hold, 'notice', NOTICE_FEE\);\s*\n\s*var cost = fee \+ \(wanted \? 0 : reward\);/.test(code) &&
      /reward = \/\^\\d\+\$\/\.test\(first\) \? Number\(first\) : 0;\s*\n\s*if \(!\(reward > 0\)/.test(code) &&
      /\bvar fee\s*=\s*boardFee\(hold,\s*'letter',\s*LETTER_FEE\);\s*\n\s*var cost = fee \+ LETTER_PAY;/.test(code) &&
      /if \(!Number\.isSafeInteger\(pay\) \|\| pay < PARCEL_PAY_MIN\) \{/.test(code) && /\bvar PARCEL_PAY_MIN = 15;/.test(code) &&
      /\bvar fee\s*=\s*boardFee\(hold,\s*'parcel',\s*LETTER_FEE\);\s*\n\s*var cost = fee \+ pay;/.test(code) &&
      /\bvar fee\s*=\s*boardFee\(hold,\s*'haul',\s*co\.haulFee\(\)\);\s*\n\s*var cost = fee \+ pay;/.test(code) &&
      /return Number\.isSafeInteger\(value\) && value >= 0 \? value : fallback;/.test(bodyOf('property/boardFee') || ''));
  const fares = ['FARE_FERRY', 'FARE_CARRIAGE_IN_HOLD', 'FARE_CARRIAGE', 'FARE_CROSSING'].map(function (n) {
    const m = new RegExp('\\bvar ' + n + ' = (\\d+);').exec(code);
    return m ? Number(m[1]) : 0;
  });
  yes('the fare is fare(), refused at 0 or less, and all four fares are more than nothing',
      /\bvar price = fare\(from, to\);\s*\n(\s*\/\/[^\n]*\n)*\s*if \(!\(price > 0\)\) \{ return /.test(code) &&
      fares.every(function (n) { return n > 0; }));
  yes('and every one of those is more than nothing',
      !!notice && !!job && Number(notice[1]) > 0 && Number(job[1]) > 0 &&
      !!letterFee && !!letterPay && Number(letterFee[1]) > 0 && Number(letterPay[1]) > 0);
  /*
    A NIGHT IN A BED moves no gold since #1603: it is paid in a trade between
    two people, and the server keeps no price. What #1392's book kept for a
    holder who was away is not read since #4258: it was paid into a pack from
    a second file with nothing tying the two, and nothing had added to it.
  */
  const load = lift('  function loadBedBook() {', '\n  }\n');
  yes('nothing takes a price for a night any more',
      code.indexOf('function payNight(') === -1 && code.indexOf('function bedCmd(') === -1);
  yes('and nothing reads or pays the takings #1392 kept',
      load !== null && load.indexOf('takings') === -1 && code.indexOf('function payTakings(') === -1 &&
      !/bedBook\.takings/.test(code));
}

{
  /*
    owe is what a payout makes since #4258: a row owed into a pack, in the
    register, that packFirst pays once the pack is saved. So it is read the
    way takeGold is (#1374). payHeld pays a letter's own held pay, never more
    than that hold's ledger holds, takes the same count off the ledger, and
    zeroes the pay so it is paid once. Driven here: packs plus ledger plus
    what is owed add up to the same after a payout, and a ledger short of
    the pay owes nothing.
  */
  const calls = [];
  const re = /\bowe\(/g;
  let m2;
  while ((m2 = re.exec(code)) !== null) {
    if (code.slice(Math.max(0, m2.index - 9), m2.index) === 'function ') { continue; }
    calls.push(where(m2.index));
  }
  /*
    And the company (#1393). handHaul pays a haul's held gold, the hauler's
    pay less the tenth or the poster's pay back, and haulTick what a haul
    held for somebody who was away, each taking the same off the ledger
    through withdraw, which never takes more than that haul holds, in the
    same function as it owes it (#4258). Posting a
    haul takes through packFirst (#4901) and counts the coin only once the
    pack is saved, so it never has anything to give back (test-1393-company.js).
  */
  // And the drop box (#2298): boxTake owes back what a row holds, gold a
  // pack or a fare put in, and takes the row down by the same.
  yes('owe\'s callers are payHeld, the haul, the drop box and its direct letter collection refund',
      calls.slice().sort().join(',') ===
      'property/boxLetter,property/boxTake,property/handHaul,property/haulTick,property/payHeld');
  const collect = bodyOf('property/boxLetter') || '';
  yes('direct letter collection refunds only held delivery pay once, debits the same ledger, and rolls both back on a failed save',
      /var refund = Math\.floor\(Number\(letter\.pay\) \|\| 0\);/.test(collect) &&
      /priorFunds < refund \|\| !owe\(sender, \{ baseId: GOLD_ID, count: refund \}/.test(collect) &&
      /funds\[hold\] = priorFunds - refund;\s*letter\.pay = 0;/.test(collect) &&
      /if \(!save\(true\)\) \{\s*owing = priorOwing; funds\[hold\] = priorFunds; notices\[hold\]\[letterAt\] = before;/.test(collect));

  /*
    THE LEDGER GOES DOWN ONLY BY A PAYOUT (#1393). Coin comes off a ledger
    in two places: payHeld, for a letter's 15, and withdraw. withdraw's
    callers are handHaul and haulTick, and each owes the same count into a
    pack, first, in the same function, and writes the register once after
    both (#4258). So a ledger never goes down without the same gold owed
    into a pack, and packs plus ledgers plus what is owed add up after.
  */
  const down = [];
  const reDown = /\bfunds\[[^\]]+\] = \(Number\(funds\[[^\]]+\]\) \|\| 0\) - /g;
  let m3;
  while ((m3 = reDown.exec(code)) !== null) { down.push(where(m3.index)); }
  yes('a ledger is counted down in payHeld and withdraw, and nowhere else',
      down.slice().sort().join(',') === 'property/payHeld,property/withdraw');
  const wd = [];
  const reWd = /\bwithdraw\(/g;
  while ((m3 = reWd.exec(code)) !== null) {
    if (code.slice(Math.max(0, m3.index - 9), m3.index) === 'function ') { continue; }
    wd.push(where(m3.index));
  }
  const hand = bodyOf('property/handHaul');
  const tick = bodyOf('property/haulTick');
  const owesHand = 'owe(toPid, { baseId: GOLD_ID, count: amount }';
  const owesTick = 'owe(Number(n.owedTo), { baseId: GOLD_ID, count: owed }';
  yes('withdraw\'s callers are handHaul and haulTick, and each owes the same count into a pack before it, and saves after both',
      wd.slice().sort().join(',') === 'property/handHaul,property/haulTick' &&
      !!hand && hand.indexOf(owesHand) > 0 && hand.indexOf(owesHand) < hand.indexOf('withdraw(hold, amount,') &&
      hand.indexOf('save();', hand.indexOf('withdraw(hold, amount,')) > 0 &&
      !!tick && tick.indexOf(owesTick) > 0 && tick.indexOf(owesTick) < tick.indexOf('withdraw(hold, owed,') &&
      tick.indexOf('save();', tick.indexOf('withdraw(hold, owed,')) > 0);
  const drive = ['noticeHolds', 'heldOn', 'mayWithdraw', 'withdraw', 'handHaul'].map(function (n) {
    return lift('  function ' + n + '(', '\n  }\n');
  });
  const holds = lift('  var LEDGER_HOLDS = [', ';\n');
  yes('the ledger\'s withdrawal and the haul\'s hand over are in the gamemode', drive.every(Boolean) && !!holds);
  const propertyBase = lift('  function propertyBase(base) {', '\n  }\n');
  if (drive.every(Boolean) && holds && propertyBase) {
    attempt('driving a haul\'s payout', function () {
      const A = 0xff000058;
      const store = {};
      store[A] = { inventory: { entries: [{ baseId: GOLD, count: 5 }] }, profileId: 7 };
      const funds = { riften: 110 };
      const notices = { riften: [
        { haul: true, job: true, pay: 80, dest: 'whiterun', taken: 7 },
        { letter: true, job: true, pay: 15 }
      ] };
      funds.riften += 15;
      const owing = {};
      let ids = 0;
      const api = new Function('mp', 'GOLD_ID', 'funds', 'notices', 'plog', 'save', 'onlineActorOf', 'owing', 'newId',
        holds + '\n' + propertyBase + '\n' + lift('  function owe(profileId, entry, line) {', '\n  }\n') + '\n' + drive.join('\n') + '\nreturn { handHaul: handHaul, withdraw: withdraw };')(
        fakeMp(store), GOLD, funds, notices, function () { }, function () { },
        function (pid) { return pid === 7 ? A : 0; }, owing, function () { return 'id-' + (++ids); });
      const owedTo = function (pid) {
        return (owing[pid] || []).reduce(function (n, r) { return n + goldIn({ entries: r.entries }); }, 0);
      };
      const before = goldIn(store[A].inventory) + funds.riften;
      const r = api.handHaul('riften', notices.riften[0], 7, 72, 'test', 'hauled');
      yes('a haul\'s 72 goes from the ledger to what is owed into the pack, and packs plus the ledger plus what is owed add up the same',
          !r.why && !r.owed && goldIn(store[A].inventory) === 5 && owedTo(7) === 72 && funds.riften === 53 &&
          goldIn(store[A].inventory) + owedTo(7) + funds.riften === before && notices.riften[0].pay === 0);
      yes('what is left is the fee, the tenth and the letter\'s held 15, and the 15 cannot be withdrawn',
          api.withdraw('riften', 39, 'x') === false && api.withdraw('riften', 38, 'x') === true && funds.riften === 15);
      const away = { haul: true, job: true, pay: 40, dest: 'whiterun', taken: 9 };
      notices.riften.push(away);
      funds.riften += 40;
      const r2 = api.handHaul('riften', away, 9, 40, 'test', 'back');
      yes('to somebody away nothing leaves the ledger, and it stays held as owed',
          !r2.why && r2.owed === true && funds.riften === 55 && away.owed === 40 && away.pay === 0 &&
          api.withdraw('riften', 1, 'x') === false);
    });
  }
  const owe = lift('  function owe(profileId, entry, line) {', '\n  }\n');
  const pay = propertyBase && owe ? propertyBase + '\n' + owe : null;
  const held = lift('  function payHeld(hold, n, actorId) {', '\n  }\n');
  const who = lift('  function profileOf(actorId) {', '\n  }\n');
  yes('what is owed and the held pay are in the gamemode', pay !== null && held !== null && who !== null);
  if (pay !== null && held !== null && who !== null) {
    attempt('driving payHeld', function () {
      const A = 0xff000058;
      const store = {};
      store[A] = { inventory: { entries: [{ baseId: GOLD, count: 5 }] }, profileId: 7 };
      const ledger = { riften: 35 };
      const owing = {};
      let ids = 0;
      const newId = function () { return 'id-' + (++ids); };
      const owed = function () { return (owing[7] || []).reduce(function (n, r) { return n + goldIn({ entries: r.entries }); }, 0); };
      const api = new Function('mp', 'GOLD_ID', 'funds', 'plog', 'owing', 'newId',
        pay + '\n' + who + '\n' + held + '\nreturn { payHeld: payHeld, owe: owe };')(
        fakeMp(store), GOLD, ledger, function () { }, owing, newId);
      const api2 = api.payHeld;
      const letter = { letter: true, job: true, pay: 15 };
      const before = goldIn(store[A].inventory) + ledger.riften;
      yes('a letter\'s 15 goes from the ledger to what is owed into the pack, and the total is the same',
          api2('riften', letter, A) === 15 && owed() === 15 && goldIn(store[A].inventory) === 5 &&
          ledger.riften === 20 && goldIn(store[A].inventory) + owed() + ledger.riften === before);
      yes('and it is paid once', api2('riften', letter, A) === 0 && owed() === 15);
      const short = { riften: 10 };
      const api3 = new Function('mp', 'GOLD_ID', 'funds', 'plog', 'owing', 'newId',
        pay + '\n' + who + '\n' + held + '\nreturn payHeld;')(fakeMp(store), GOLD, short, function () { }, owing, newId);
      yes('a ledger short of the pay owes nothing',
          api3('riften', { letter: true, job: true, pay: 15 }, A) === -1 &&
          owed() === 15 && short.riften === 10);
      yes('a notice holds nothing to pay', api2('riften', { pay: 15 }, A) === 0 && owed() === 15);
      // A job's reward (#2554) is held the same way and comes back the same way; a haul's is handHaul's.
      yes('a haul\'s pay is not payHeld\'s to pay', api2('riften', { haul: true, job: true, pay: 15 }, A) === 0 &&
          owed() === 15 && ledger.riften === 20);
      const job = { job: true, title: 'Clear the cellar', pay: 12 };
      yes('a job\'s 12 reward goes from the ledger to what is owed, once, and the total is the same',
          api2('riften', job, A) === 12 && owed() === 27 && ledger.riften === 8 &&
          api2('riften', job, A) === 0 && owed() === 27);
      yes('owe refuses a count that is not more than nothing, and nobody',
          api.owe(7, { baseId: GOLD, count: 0 }, '') === false && api.owe(7, { baseId: GOLD, count: -5 }, '') === false &&
          api.owe(0, { baseId: GOLD, count: 5 }, '') === false && owed() === 27);
    });
  }
}

// ------------------------------------- 3. no descriptor in the file is gold
/*
  addItem, giveShift, giveDeed and giveNamed take a descriptor and hand over
  that form. Every descriptor they are ever given is a string in this file:
  the ore, plant, crop, fish, game and hunt tables, the recipe outputs, ITEMS,
  CHARGEN, TOOLS, and the deed, key and mold. So if no string in the file
  names Gold001, none of them can hand gold over.

  PARSED, NOT MATCHED. A descriptor is a hex number, a colon and a plugin.
  Gold is the number fifteen in Skyrim.esm however it is written: f, F, 0f,
  0000000F. Frost salts are 3ad5f and are not gold, which is the difference
  between this and the entry's Select-String.
*/
function goldDescriptors(text) {
  const re = /(["'])([0-9a-f]{1,8}):([^"'\n]+?\.es[mpl])\1/gi;
  const out = { seen: 0, all: new Set(), gold: [] };
  let m;
  while ((m = re.exec(text)) !== null) {
    out.seen++;
    out.all.add(m[2] + ':' + m[3]);
    if (parseInt(m[2], 16) === GOLD && m[3].toLowerCase() === 'skyrim.esm') { out.gold.push(m[0]); }
  }
  return out;
}

{
  const planted = goldDescriptors('a = "f:Skyrim.esm"; b = \'0000000F:skyrim.esm\'; c = "3ad5f:Skyrim.esm";');
  yes('the reader finds gold however it is written, and does not take frost salts for it',
      planted.seen === 3 && planted.gold.length === 2);

  /*
    EXCEPT THE TESTERS' TWO TABLES. Patrick, 27 September: "/give is an
    admin/tester command I should be able /give any item I like". So
    ITEM_NAMES and ADMIN_NAMES, which only /give and /spawn read, name gold
    like any other item. That is a tester's tool behind the playtester gate,
    not a mint anybody playing can reach, and the checks after this one hold
    both halves of that: nothing else reads those tables, and /give stays
    behind the gate. Everything outside them still names no gold.
  */
  function cut(text, start, end) {
    const a = text.indexOf(start);
    const b = a < 0 ? -1 : text.indexOf(end, a);
    return a < 0 || b < 0 ? null : text.slice(0, a) + text.slice(b + end.length);
  }
  const noItems = cut(src, '  var ITEM_NAMES = ', ';\n');
  const noAdminItems = noItems && cut(noItems, '  var ADMIN_ITEMS = ', ';\n');
  const noAdmin = noAdminItems && cut(noAdminItems, '  var ADMIN_ACTORS = ', ';\n');
  const noDungeon = noAdmin && cut(noAdmin,'// ==== thornswood dungeon loot ====','// ==== end thornswood dungeon loot ====');
  /*
    AND THE RECIPES SET IN EACH GAME (#613, #3115). RECIPES_SET_IN_GAME names
    gold only as a recipe input it takes to 0: Patrick, q-3115 B, a forge
    recipe costs no coins. A count of 0 takes nothing and mints nothing, and
    the check below holds that every gold row there asks 0.
  */
  const setInGame = lift('var RECIPES_SET_IN_GAME = ', ';\n') || '';
  const setRows = (/var RECIPES_SET_IN_GAME = (\{.*\});/.exec(setInGame) || [])[1];
  let setTable = null;
  try { setTable = JSON.parse(setRows); } catch (e) { setTable = null; }
  yes('a recipe set in each game names gold only to take it to 0',
      !!setTable && Object.keys(setTable).every(function (k) {
        return setTable[k].inputs.every(function (i) { return goldDescriptors('"' + i[0] + '"').gold.length === 0 || i[2] === 0; });
      }));
  /*
    AND THE RECIPES MOVED IN EACH GAME (#3120). RECIPES_MOVED_IN_GAME names a
    moved recipe's inputs as its mod's record asks them, so the eyepatch moved
    to the loom names its one gold coin there. Its counts are also set in each
    game, where that coin goes to 0, and recipeMovedInGame leaves a recipe set
    in game to recipeSetInGame. So gold may stand in that block only as an
    input of a recipe RECIPES_SET_IN_GAME takes it to 0 in.
  */
  const movedInGame = lift('var RECIPES_MOVED_IN_GAME = ', ';\n') || '';
  const movedRows = (/var RECIPES_MOVED_IN_GAME = (\{.*\});/.exec(movedInGame) || [])[1];
  let movedTable = null;
  try { movedTable = JSON.parse(movedRows); } catch (e) { movedTable = null; }
  yes('a recipe moved in each game names gold only where the recipes set in each game take it to 0',
      !!movedTable && !!setTable && Object.keys(movedTable).every(function (k) {
        return movedTable[k].inputs.every(function (i) {
          if (goldDescriptors('"' + i[0] + '"').gold.length === 0) { return true; }
          return !!setTable[k] && setTable[k].inputs.some(function (s) { return s[0] === i[0] && s[1] === i[1] && s[2] === 0; });
        });
      }));
  const noFishing = noDungeon && cut(noDungeon,'// FISHING BEGIN','// FISHING END');
  const noSet = noFishing && cut(noFishing, 'var RECIPES_SET_IN_GAME = ', ';\n');
  const outside = noSet && cut(noSet, 'var RECIPES_MOVED_IN_GAME = ', ';\n');
  /*
    AND A FISHER'S CATCH. Patrick took the Server Mechanics package's fishing
    in place of ours on 21 Dec 2026 (q-ui-fishing C), with its treasure chest
    of 5 to 15 gold; B on that card was the same without any gold from
    fishing. So the fishing block names gold once, in the chest's row, and
    these are all the amounts it may hand over. A spot gives five catches an
    hour whoever fishes it.
  */
  const fishing=lift('// FISHING BEGIN','// FISHING END') || '';
  yes('the fishing block names gold once, in the treasure chest: 5 to 15',
      goldDescriptors(fishing).gold.length===1 &&
      /\{ item: 'f:Skyrim\.esm', name: 'gold', min: 5, max: 15 \}/.test(fishing));
  yes('its two skills give 3 to 8 on one catch in five and 5 for a perfect one, and a spot five catches an hour',
      /goldChance: 20,/.test(fishing) && /goldMin: 3,/.test(fishing) && /goldMax: 8,/.test(fishing) &&
      /perfectGold: 5,/.test(fishing) && /catches: 5,/.test(fishing) && /renewMs: 3600000,/.test(fishing));
  yes('and a catch hands gold over in one place, inside the count its spot has left',
      (fishing.match(/item: FISHING_CHEST\[0\]\.item/g) || []).length===1 &&
      (fishing.match(/env\.give\(/g) || []).length===1);
  const dungeon=lift('// ==== thornswood dungeon loot ====','// ==== end thornswood dungeon loot ====');
  const dungeonGold=goldDescriptors(dungeon || '');
  yes('the checked dungeon reward names exactly one gold descriptor as GOLD_DESC',
      dungeonGold.gold.length===1 && /var GOLD_DESC = 'f:Skyrim.esm';/.test(dungeon || ''));
  const sceneQuest = lift('// ==== thornswood custom quests ====','// ==== end thornswood custom quests ====');
  const sceneGold = goldDescriptors(sceneQuest || '');
  yes('quest rewards use the named GOLD_DESC row and each payout stays in the scan',
      !!sceneQuest && sceneGold.gold.length === 0 &&
      (sceneQuest.match(/\bitem:\s*GOLD_DESC\b/g) || []).length === 5 &&
      (sceneQuest.match(/\{item: GOLD_DESC, count: (?:row\.gold|reward)\}/g) || []).length === 2 &&
      (sceneQuest.match(/\{item:GOLD_DESC,count:reward\}/g) || []).length === 1 &&
      /changes\.push\(\{item:GOLD_DESC,count:row\.gold\}\);[\s\S]+?keep\(actor,b,changes,eligible\)/.test(sceneQuest) &&
      /const changes=\[\{item:GOLD_DESC,count:row\.gold\}\];\s*if\(row\.claw\)changes\.push\(\{item:row\.claw,count:1\}\);[\s\S]+?return keep\(actor,b,changes,eligible\)/.test(sceneQuest) &&
      /!paid\.ok \|\| paid\.gold!==reward/.test(sceneQuest) &&
      !/addItem\(actor, GOLD_DESC/.test(sceneQuest) &&
      /if \(!keep\(actor, b, changes,eligible\)\)/.test(sceneQuest) &&
      /var GOLD_DESC = deps\.goldDesc;/.test(sceneQuest));
  const events = lift('// ==== thornswood events register ====','// ==== end thornswood events register ====') || '';
  yes('an event names gold as the dungeon reward\'s row, takes a host\'s before it holds it, and pays only what its register owes',
      goldDescriptors(events).gold.length === 0 && /var GOLD = g\.__thornswoodDungeonLoot\.GOLD_DESC,/.test(events) &&
      (events.match(/\{ item: GOLD, count: [^}]+\}/g) || []).join('|') === '{ item: GOLD, count: p.gold }|{ item: GOLD, count: -stake }' &&
      /var stake = own \? 0 : /.test(events));
  yes('the testers\' two tables were found and set aside', !!outside);
  const inside = goldDescriptors(src);
  yes('and they do name gold, so /give gold works for a tester', inside.gold.length > 0);
  const real = goldDescriptors(outside || src);
  yes('it read ' + real.seen + ' descriptors out of the gamemode', real.seen > 10000);
  yes('including the tables that hand things over: the wolf pelt a body gives, corundum ore, ' +
      'a salt pile, the shift and an armour recipe\'s output',
      real.all.has('3ad74:Skyrim.esm') && real.all.has('5acdb:Skyrim.esm') &&
      real.all.has('34cdf:Skyrim.esm') && real.all.has('1be1a:Skyrim.esm') &&
      real.all.has('d62:Hothtrooper44_ArmorCompilation.esp'));
  yes('and outside the testers\' tables and checked dungeon reward not one of them is gold' +
      (real.gold.length ? ': ' + real.gold.slice(0, 5).join(', ') : ''),
      real.gold.length === 0);
  if (outside) {
    const outCode = blankOut(outside).code;
    const refs = function (name) { return (outCode.match(new RegExp('\\b' + name + '\\b', 'g')) || []).length; };
    const build = bodyOf('chat commands/buildThings') || '';
    const beasts = bodyOf('chat commands/buildBeasts') || '';
    /*
      And the drop box's names (#2298): itemName reads the two tables for the
      name the box's panel and records show, by the record a row already
      holds. It turns a record into a name, never a name into a thing, and
      writes nothing. The same decoded base lookup names Trade's pieces.
    */
    const names = (bodyOf('property/itemName') || '') + (bodyOf('property/baseItemName') || '');
    /*
      And the hold economy's names (#3164): recordNames reads the two tables
      to name a counted record on staff's page, the same one way round as the
      drop box, and hands nothing out. And a market stall's Find (#3160): the
      names a goods price can ask for, so the buyer pays with something out of
      their own pack. It hands back names and records, coin left out, never a
      thing, and writes nothing.
    */
    const counted = bodyOf('hold economy/recordNames') || '';
    const stallFind = bodyOf('market stalls/find') || '';
    const staffSearch = bodyOf('chat commands/searchThings') || '';
    const inNames = function (name) {
      const re = new RegExp('\\b' + name + '\\b', 'g');
      return (names.match(re) || []).length + (counted.match(re) || []).length +
        (stallFind.match(re) || []).length + (staffSearch.match(re) || []).length;
    };
    yes('ITEM_NAMES and ADMIN_ITEMS are read by the /give index, and by the drop box, the hold economy and a stall\'s Find, plus authorized staff item search, only for a name',
        refs('ITEM_NAMES') === (build.match(/\bITEM_NAMES\b/g) || []).length + inNames('ITEM_NAMES') &&
        refs('ADMIN_ITEMS') === (build.match(/\bADMIN_ITEMS\b/g) || []).length + inNames('ADMIN_ITEMS') &&
        refs('ADMIN_ITEMS') > 0 && !!names && !!counted && !!stallFind && !!staffSearch &&
        !/\bmp\.set\(|\baddItem\(|\bpayOut\(|\bpackGive\(|\bwritePack\(/.test(staffSearch) &&
        !/\bmp\.set\(|\baddItem\(|\bpayOut\(/.test(names) && !/\bmp\.set\(|\baddItem\(|\bpayOut\(/.test(counted) &&
        !/\bmp\.set\(|\baddItem\(|\bpayOut\(|\bpackGive\(|\bwritePack\(/.test(stallFind) && /BOOK\.isCoin\(base\)/.test(stallFind));
    yes('ADMIN_ACTORS is read by the /spawn index and nothing else',
        refs('ADMIN_ACTORS') > 0 && refs('ADMIN_ACTORS') === (beasts.match(/\bADMIN_ACTORS\b/g) || []).length);
    yes('and /give and /spawn still refuse anybody who is not a playtester',
        /if \(word === '\/give' \|\| word === '\/spawn'\) \{\s*if \(g\.__thornswoodStaffPermissions \? !g\.__thornswoodStaffPermissions\.allows\(profileId,g\.__thornswoodStaffPermissions\.forCommand\(word,parts\),'playtester'\) : !isPlaytester\(profileId\)\) \{/.test(src));
  }
}

{
  /*
    Every addItem caller, by what it hands over. Each is a row out of a table
    or a constant in this file, which section 3 has already read. A caller
    handing over something worked out at runtime, a form id turned back into
    a descriptor for instance, could name anything, gold included, so a new
    one fails here until somebody has read where its descriptor comes from.
  */
  const ADD_FROM = {
    'tool.give': 'a starting tool, TOOLS',
    'ITEMS.saltPile': 'a salt pile, ITEMS',
    'ITEMS.fishTrap': 'a fish trap refund, ITEMS',
    'rare': 'fire, frost or void salts, ITEMS',
    'seam.ore': 'ore, ORES_BY_BASE',
    'extra.ore': 'the chance of one more ore off a swing, a row of ORES_BY_BASE (#1380)',
    'ITEMS.firewood': 'firewood, ITEMS',
    'ITEMS[grade]': 'charcoal, ITEMS',
    'ITEMS.butter': 'butter off the churn, ITEMS',
    'ITEMS.milk': 'milk off a living cow, ITEMS (#396)',
    'ITEMS.chickenEgg': 'an egg off a chicken nest, ITEMS (#628)',
    'ITEMS.honeycomb': 'honeycomb off a placed hive, ITEMS (#1377)',
    'plant.produce': 'a plant, HARVESTS_BY_BASE',
    'caught.produce': 'a fish, FISH_BY_BASE',
    'hung.produce': 'game, GAME_BY_BASE',
    'g.item': 'what a body gives, HUNTS_BY_BASE',
    'crop.produce': 'a crop, CROPS',
    'CROPS[d].produce': 'starting seeds, CROPS',
    'hit.desc': 'the testers\' /give, out of the index built from these same tables',
    'row.desc': 'a gift the Council said yes to (staff-gifts.ts), the item /give found out of that same index when it was asked for',
    'GOLD_DESC': 'scene finish gold, the same named GOLD_DESC row the checked dungeon reward uses',
    'open.itemDesc': 'puts back the retrieval good the place row already handed over; not a coin',
    'place.item': 'the unbound scene container good on the place row; not a coin',
    'row.out': 'Grand Chef\'s second batch, the output of a Cook row of RECIPES_BY_ID (#1398), and section 5 says no recipe makes gold',
    'KEY_INGOT': 'puts back the iron ingot a key at a forge took a line before, when the key could not be handed over (#1637); an iron ingot, not a coin',
    'NEEDS.waterItems.full': 'a bottle of water for the empty bottle a well took a line before, a constant of the needs block (#1382); Clean Water, not a coin',
    'fullDesc': 'the bottle of water fillBottle hands over for the empty bottle it took a line before, NEEDS.waterItems.full at a well or NEEDS.waterItems.river at the water bucket (#4790); water, not a coin',
    'NEEDS.waterItems.empty': 'puts back the empty bottle a well took, when the water could not be handed over (#1382); not a coin',
    'CUFFS_DESC': 'one pair of Prisoner\'s Cuffs (10e039:Skyrim.esm, clothing), a constant of the cuffs block (#2573): issued to a guard with none at most once a day, or moved from guard to prisoner and back, never gold'
  };
  const re = /\baddItem\(\s*[^,()]+,\s*([^,]+?),/g;
  const unknown = [];
  // A failed recovery returns one of the same treatment it just removed.
  const treatmentRefund = 'injury and disease/treat';
  const treatment = bodyOf(treatmentRefund) || '';
  const treatmentUsesSameItem = /takeItem\(doerId, TREAT\[p\.item\]\.item, 1\)/.test(treatment) &&
    /if \(!write\(targetId, rec\) && p\.rise\) \{\s*if \(p\.item\) \{\s*try \{ if \(!addItem\(doerId, TREAT\[p\.item\]\.item, 1\)\)/.test(treatment);
  let calls = 0;
  let m;
  while ((m = re.exec(code)) !== null) {
    if (code.slice(Math.max(0, m.index - 9), m.index) === 'function ') { continue; }
    calls++;
    const arg = m[1].trim();
    if (arg === 'TREAT[p.item].item' && treatmentUsesSameItem && where(m.index) === treatmentRefund) { continue; }
    if (!Object.prototype.hasOwnProperty.call(ADD_FROM, arg)) {
      unknown.push(arg + ' at line ' + lineOf(m.index));
    }
  }
  yes('every one of the ' + calls + ' addItem calls hands over a row of a table in this file' +
      (unknown.length ? ', and these do not: ' + unknown.join('; ') : ''),
      calls > 10 && unknown.length === 0);

  // The testers' /give can only hand over what its index holds, and the index
  // is built out of this file's own tables and nothing the engine is asked.
  // Patrick decided on 27 September that /give reaches every item, gold
  // included; section 3 says where that is allowed and holds the gate.
  const build = bodyOf('chat commands/buildThings');
  yes('the /give index is built out of this file\'s tables and never asks the engine for a form',
      build !== null && /ORES_BY_BASE/.test(build) && /RECIPES_BY_ID/.test(build) &&
      !/\bmp\./.test(build));
}

// --------------------------------------------- 4. a trade moves, never makes
/*
  Driven out of the real trade block over a fake mp. The total gold across
  the two packs is the same after a trade as before it, whichever way the
  coin goes, and a trade that can no longer be paid moves nothing.

  A TRADE WITH YOURSELF. moveById reads both packs before it writes either,
  so a pile moved from somebody to themselves is written back with the pile
  added and nothing taken away. Measured on 24 September: moveById(A, A) with
  forty gold turned a pack of 100 into 140, and begin(A, A) opens a trade.
  Two things stop that ever reaching a pack, and both are checked here: the
  command refuses to offer a trade to yourself ("That is you."), and a trade
  whose two sides are the same person can never have both sides agreed,
  because the second agreement lands on the first side.
*/
const tradeBlock = lift('// ==== thornswood trade ====', '// ==== end thornswood trade ====');
yes('the trade block is in the gamemode', tradeBlock !== null);

function tradeWorld() {
  const store = { 0: { onlinePlayers: [] } };
  const g = {};
  const mp = fakeMp(store, {
    lookupEspmRecordById: function (baseId) {
      const name = baseId === GOLD ? 'Gold' : 'Leek';
      return { record: { type: 'MISC', editorId: name, fields: [{ type: 'FULL', data: name }] } };
    }
  });
  new Function(
    'require', 'globalThis', 'mp', 'console', 'setInterval', 'clearInterval', 'guard', 'say', 'notify',
    require('./fixtures/ordinary-quest-items') + require('./fixtures/form-desc-helpers') + tradeBlock)(
    require, g, mp, { log: function () { } }, function () { return 1; }, function () { },
    function (n, f) { return f; }, function () { }, function () { });
  return {
    trade: g.__thornswoodTrade,
    store: store,
    person: function (id, pack) {
      store[0].onlinePlayers.push(id);
      store[id] = { worldOrCellDesc: 'town:X.esm', pos: [0, 0, 0], inventory: { entries: pack } };
      return id;
    },
    gold: function (id) { return goldIn(store[id].inventory); }
  };
}

const LEEK = 0x901;
if (tradeBlock !== null) {
  attempt('a trade both ways', function () {
    const w = tradeWorld();
    const A = w.person(0xff000001, [{ baseId: GOLD, count: 100 }]);
    const B = w.person(0xff000002, [{ baseId: GOLD, count: 5 }, { baseId: LEEK, count: 3 }]);
    w.trade.begin(A, B);
    w.trade.gold(A, 40);
    w.trade.gold(B, 5);
    w.trade.add(B, 'Leek', 3);
    w.trade.confirm(A, observedOfferVersion(w.trade, A));
    w.trade.confirm(B, observedOfferVersion(w.trade, B));
    yes('coin going both ways in one trade lands where it was sent',
        w.gold(A) === 65 && w.gold(B) === 40);
    yes('and there is exactly as much gold after the trade as before it',
        w.gold(A) + w.gold(B) === 105);
  });
  attempt('a trade that can no longer be paid', function () {
    const w = tradeWorld();
    const A = w.person(0xff000001, [{ baseId: GOLD, count: 100 }]);
    const B = w.person(0xff000002, [{ baseId: LEEK, count: 1 }]);
    w.trade.begin(A, B);
    w.trade.gold(A, 40);
    w.trade.add(B, 'Leek', 1);
    w.trade.confirm(A, observedOfferVersion(w.trade, A));
    w.store[A].inventory = { entries: [{ baseId: GOLD, count: 10 }] };   // spent it meanwhile
    w.trade.confirm(B, observedOfferVersion(w.trade, B));
    yes('coin that is gone by the time both agree moves nothing at all',
        w.gold(A) === 10 && w.gold(B) === 0);
  });
  attempt('moving a pile', function () {
    const w = tradeWorld();
    const A = w.person(0xff000001, [{ baseId: GOLD, count: 30 }, { baseId: GOLD, count: 30 }]);
    const B = w.person(0xff000002, []);
    yes('a pile taken across two stacks arrives whole and the total holds',
        w.trade.moveById(A, B, [[GOLD, 50]]) === true &&
        w.gold(A) === 10 && w.gold(B) === 50);
    yes('and a pile bigger than the pack is refused with nothing written',
        w.trade.moveById(A, B, [[GOLD, 500]]) === false &&
        w.gold(A) === 10 && w.gold(B) === 50);
  });
  /*
    A SALE OUT OF SKYRIM (#1393). saleById is the trade block's other
    writer: the seller's share in, the price less the worker's cut out. The
    worker's pack loses more than the seller's gains, by the 10% that leaves
    the server, so the total goes down and never up.
  */
  attempt('a company sale', function () {
    const w = tradeWorld();
    const A = w.person(0xff000001, [{ baseId: GOLD, count: 100 }]);
    const B = w.person(0xff000002, [{ baseId: LEEK, count: 2 }]);
    yes('a sale of 50: 40 to the seller, the worker pays 45, 5 leaves, the leek is gone, and nothing is made',
        w.trade.saleById(B, A, [{ id: LEEK, c: 1, n: 'Leek' }], 40, 45) === true &&
        w.gold(B) === 40 && w.gold(A) === 55 && w.gold(A) + w.gold(B) === 95 &&
        w.store[B].inventory.entries.some(function (e) { return e.baseId === LEEK && e.count === 1; }));
    yes('a share bigger than what the worker pays is refused with nothing written',
        w.trade.saleById(B, A, [{ id: LEEK, c: 1, n: 'Leek' }], 30, 20) === false && w.gold(B) === 40 && w.gold(A) === 55);
    yes('and a price bigger than the worker\'s pack is refused with nothing written',
        w.trade.saleById(B, A, [{ id: LEEK, c: 1, n: 'Leek' }], 400, 500) === false && w.gold(B) === 40 && w.gold(A) === 55);
  });
  attempt('a trade with yourself', function () {
    const w = tradeWorld();
    const A = w.person(0xff000001, [{ baseId: GOLD, count: 100 }]);
    // Refusing it outright would be better still, and passes too. What may
    // never happen is that it opens and then swaps, which closes it.
    const opened = w.trade.begin(A, A) === '';
    if (opened) {
      w.trade.gold(A, 40);
      w.trade.confirm(A, observedOfferVersion(w.trade, A));
      w.trade.confirm(A, observedOfferVersion(w.trade, A));
    }
    yes('a trade with yourself can never have both sides agreed, so nothing moves',
        w.gold(A) === 100 && (!opened || !!w.trade.tradeOf(A)));
  });
}
{
  const guard = code.indexOf('if (them === actorId) { toProfile(profileId, \'That is you.\'); return true; }');
  const offer = code.indexOf('var refused = soc.offer(kind, actorId, them);');
  yes('and nobody can offer a trade to themselves in the first place',
      guard !== -1 && offer !== -1 && guard < offer);
}

// ---------------------------------------------- 5. and nothing else makes it
{
  /*
    CRAFTING IS THE ENGINE'S, AND IT IS THE ONE WAY IN THIS FILE CANNOT SEE.
    A recipe hands over its output without the gamemode writing anything, and
    a recipe nobody owns may be made by anybody. game/data/recipes.json is every
    COBJ record in the load order, so a recipe that made gold would be a mint
    open to everybody. None does. Twenty one take gold as an input, measured
    on 24 September, Immersive Armors and Immersive Weapons, and that is coin
    leaving the world rather than coin coming into it.
  */
  let book = null;
  try { book = JSON.parse(fs.readFileSync(RECIPES, 'utf8')); } catch (e) { book = null; }
  yes('game/data/recipes.json is there to read', book !== null);
  if (book !== null) {
    let rows = 0;
    const makes = [];
    for (const part of ['recipes', 'unowned', 'refused']) {
      const table = book[part] || {};
      for (const k of Object.keys(table)) {
        rows++;
        const out = String((table[k] && table[k].out) || '');
        const hit = /^([0-9a-f]{1,8}):(.+)$/i.exec(out);
        if (hit && parseInt(hit[1], 16) === GOLD && hit[2].toLowerCase() === 'skyrim.esm') {
          makes.push(k + ' ' + (table[k].editorId || ''));
        }
      }
    }
    yes('it holds every recipe in the load order, ' + rows + ' of them', rows > 4000);
    yes('and not one of them makes gold' + (makes.length ? ': ' + makes.slice(0, 5).join(', ') : ''),
        makes.length === 0);
  }
}

yes('the gamemode never asks Papyrus to AddItem', !/(['"])AddItem\1/.test(code));

{
  // The world hands no gold over, and nothing in the gamemode has to refuse
  // it: no container holds what the world put there (forbiddenBaseContainer,
  // #3078), and Thornswood-Last.esp switches off every placed MISC, which
  // Gold001 is, and every coin purse (#3077).
  const builder = fs.readFileSync(path.join(REPO_DIR, 'scripts', 'mods', 'Build-LastPlugin.py'), 'utf8');
  const deploy = fs.readFileSync(path.join(REPO_DIR, 'scripts', 'deploy', 'Deploy-Gamemode.ps1'), 'utf8');
  yes('and the world does not hand gold over: no container is filled, and no coin or coin purse lies on the floor',
      /forbiddenBaseContainer -NotePropertyValue @\('CONT'\)/.test(deploy) &&
      /FLOOR_TYPES = \([^)]*b'MISC'/.test(builder) && /COIN_PURSES = \(/.test(builder));
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
