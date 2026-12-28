'use strict';
/*
  test-2351-release-registers.js

      node game/tests/test-2351-release-registers.js

  #2351, Patrick's A of 16 October: "Delete-Person.ps1 writes a list, and the
  gamemode releases those entries at its next start." This starts the real
  blocks of game\gamemode.js that keep a register naming a character, in the
  order the server loads them, in a scratch server folder with a stand-in of
  every register and a stand-in list (private\deleted-characters.json), the
  way a game server starts after a deletion:

    R  the release of deleted characters: the list read once, each part let
       go as its block loads, marked done, the list gone at the end
    F  farming: their farm claim and seed are gone, the others' stay
    P  property: their claim is free, a master key record cut for them comes
       off another's claim, their office is let go, before rolesRead could
       name them; their posts come down with their words off; a job they took
       goes back on the board; gold owed to them stops being held; the drop
       box keeps every coin with their name off; their bed nights end; what
       was owed into their pack goes; the holders' word to them goes, and
       a word they were in names them no more
    B  the books stay balanced: every hold's ledger (funds) is the same coin
       for coin, never less than what is still held, and the drop box holds
       the same gold
    E  the embassy and remnant rolls, by profile and by form id
    D  the dungeon chests' record: the character off, the reservation kept,
       the file still verifies and loads again
    K  the books: a book they own is disbanded with its ledger entries, their
       membership and their chat lines go, and when they last left
    O  the social block (#7835): their profile comes off every other
       character's friends, muted, textOff and namesOff, and every journal
       share with them ends; somebody else's stay, and a character holding
       nothing of theirs is not written
    M  the guild traders' ledger, as the NPC startup reads the purses
       (#2652): their supply waits go and a trade waiting on them is cleared,
       somebody else's stay, and every purse and shelf is the same
       A trader the guild no longer places is not in the world: they are
       passed by with nothing asked of them, so no error is written for one
       (#10195), the traders after them are still checked, and a refusal
       stops the part (#9884)
    L  the log says counts and nothing else
    W  a part that cannot write waits, alone, for the next start; a list that
       is not one releases nothing and is left; settings that will not read
       release nothing and leave the list and the ships' manifest (#2871)
    C  a list naming characters only, no profile, as Reset-Character.ps1 and
       Wipe-Saves.ps1 write it (#2668): what a character held goes (an
       embassy row with no profile, a dungeon chest's reservation, a trader's
       supply waits and a trade waiting on it) and nothing a profile holds is
       touched: every claim, office, bed, farm, book and roll place held by a
       profile stays; a market stall, kept by the character who claimed it,
       ends, and its goods go into the drop box for the profile (#3160)
    S  the trade ships' manifest (#511): the character off every line and
       hand out, by form id or by profile, every piece where it was; on a
       list of characters only, a profile's other character stays
    V  the market stalls (#3160): the stall they kept is free, its goods in
       the hold's drop box with no name on them, somebody else's stays
    T  the trade carts' manifest (#3158): the character off every line and
       off the cart they drive, which stays on the road with every piece
    U  the furniture register (#10906): a room they held goes with its list
       of who may arrange it, and they are off the list of a room somebody
       else holds
    X  a wipe's list, every part but the merchants' marked done: only the
       merchant ledger lets go, and the list is gone

  Nothing leaves this machine. The scratch folder goes at the end.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const standInEngine = require('../../tests/stand-in-engine');

const REPO = path.join(__dirname, '..', '..');
const gm = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(path.join(REPO, 'game', 'gamemode.js'), 'utf8')).split(String.fromCharCode(13)).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function slice(start, end, withEnd) {
  const a = gm.indexOf(start);
  if (a < 0) { return null; }
  const b = gm.indexOf(end, a + start.length);
  if (b < 0) { return null; }
  return gm.slice(a, withEnd ? b + end.length : b);
}

const parts = {
  release: slice('// ==== thornswood release of deleted characters ====', '// ==== end thornswood release of deleted characters ====', true),
  crops: slice('var CROPS_BY_BASE = ', 'var CROPS = mergeCrops();', true),
  farming: slice('// ==== thornswood farming ====', '// ==== end thornswood farming ===='),
  property: slice('// ==== thornswood property ====', '// ==== end thornswood property ===='),
  embassy: slice('// ==== thornswood embassy and remnant ====', '// ==== end thornswood embassy and remnant ===='),
  ledger: slice('function createPrivateMerchantLedger(', 'function npcMerchantManifest('),
  dungeon: slice('// ==== thornswood dungeon loot ====', '// ==== end thornswood dungeon loot ===='),
  ships: slice('// ==== thornswood trade ships ====', '// ==== end thornswood trade ships ===='),
  stalls: slice('// ==== thornswood market stalls ====', '// ==== end thornswood market stalls ===='),
  carts: slice('// ==== thornswood trade carts ====', '// ==== end thornswood trade carts ===='),
  books: slice('/* BOOKS-START */', '// ==== thornswood chat commands ===='),
  social: slice('// ==== thornswood social:', '// ==== end thornswood social ====', true),
  // The contracts ledger (#10504), by profile.
  contracts: slice('// ==== thornswood contracts ====', '// ==== end thornswood contracts ===='),
  // The furniture register (#10906): who may arrange each room, by profile.
  furniture: slice('// ==== thornswood furniture ====', '// ==== end thornswood furniture ===='),
  // The staff block asks for the restraints part (#6845): freezes and
  // silences of a released character. It loads on the chat commands and the
  // actor placing helpers, as test-4932-no-self-lift.js loads it.
  places: slice('\nfunction serverRunId(', '\n  return { made: made, why: why };\n}', true),
  commands: slice('const WORDS = [', '// ==== end thornswood chat commands ====', true),
  staff: slice('// ==== thornswood staff ====', '// ==== end thornswood staff ====', true),
  purses: slice('function npcMerchantManifest(', '// NPC MERCHANT PURSES END'),
  // The gifts waiting on the Council (#10493), let go by profile.
  gifts: slice('// ==== thornswood staff gifts ====', '// ==== end thornswood staff gifts ===='),
  events: slice('// ==== thornswood events register ====', '// ==== end thornswood events register ===='),
  yes: slice('// ==== thornswood event for good ====', '// ==== end thornswood event for good ===='),
  prayer: slice('// ==== thornswood event crash prayer ====', '// ==== end thornswood event crash prayer ===='),
  lich: slice('// ==== thornswood lich ====', '// ==== end thornswood lich ===='),
  startup: slice('// NPC SERVER STARTUP BEGIN', '// NPC SERVER STARTUP END', true),
  waiting: slice('// NPC SERVER STARTUP END', '// ==== thornswood custom quests ====')
};
for (const k of Object.keys(parts)) { yes('R0 ' + k + ' is in gamemode.js where this harness looks', !!parts[k]); }
// Every block's part is one the release block knows (#10493): a part it does
// not know was dropped without a word, and that block's register kept the
// deleted characters.
{
  const known = (/var PARTS = \[([^\]]*)\];/.exec(gm) || [])[1] || '';
  const names = (known.match(/'[^']*'/g) || []).map(function (s) { return s.slice(1, -1); });
  const srcDir = path.join(__dirname, '..', 'gamemode');
  const asked = [];
  for (const f of fs.readdirSync(srcDir).filter(function (f) { return /\.ts$/.test(f); })) {
    const re = /__thornswoodRelease\(\s*'([^']*)'/g, text = fs.readFileSync(path.join(srcDir, f), 'utf8');
    let m;
    while ((m = re.exec(text))) { asked.push(f + ': ' + m[1]); }
  }
  for (const m of gm.match(/__thornswoodRelease\(\s*'[^']*'/g) || []) { asked.push('gamemode.js: ' + m.split("'")[1]); }
  const unknown = asked.filter(function (a) { return names.indexOf(a.split(': ')[1]) < 0; });
  yes('R0b every block lets go under a part the release block knows (' + (unknown.join(', ') || asked.length + ' asked') + ')',
      names.length > 6 && asked.length > 6 && unknown.length === 0);
}
if (Object.keys(parts).some(function (k) { return !parts[k]; })) { console.log(''); console.log(pass + ' passed, ' + fail + ' failed'); process.exitCode = 1; } else {

// The release block comes before the first register block, and every block asks it.
yes('R1 the release block loads before farming, the first register block',
    gm.indexOf('// ==== thornswood release of deleted characters ====') < gm.indexOf('// ==== thornswood farming ===='));
for (const [part, where] of [['farms', parts.farming], ['property', parts.property], ['embassy', parts.embassy], ['dungeon', parts.dungeon]]) {
  yes('R2 the ' + part + ' block asks for its part once, as it loads',
      where.indexOf("g.__thornswoodRelease('" + part + "', release)") >= 0);
}
yes('R2 the trade ships block asks for its part once, as it loads (#511)', parts.ships.indexOf("g.__thornswoodRelease('cargo', release)") >= 0 &&
    gm.indexOf('// ==== thornswood trade ships ====') > gm.indexOf('// ==== end thornswood dungeon loot ====') &&
    gm.indexOf('// ==== end thornswood trade ships ====') < gm.indexOf('/* BOOKS-START */'));
yes('R2 the market stalls block asks for its part once, as it loads, after the ships (#3160)',
    parts.stalls.split("g.__thornswoodRelease('stalls', release)").length === 2 &&
    gm.indexOf('// ==== thornswood market stalls ====') > gm.indexOf('// ==== end thornswood trade ships ====') &&
    gm.indexOf('// ==== end thornswood market stalls ====') < gm.indexOf('/* BOOKS-START */'));
yes('R2 the trade carts block asks for its part once, as it loads, after the ships (#3158)', parts.carts.indexOf("g.__thornswoodRelease('carts', release)") >= 0 &&
    gm.indexOf('// ==== thornswood trade carts ====') > gm.indexOf('// ==== end thornswood trade ships ====') &&
    gm.indexOf('// ==== end thornswood trade carts ====') < gm.indexOf('/* BOOKS-START */'));
yes('R2 the books ask for theirs as they start', parts.books.indexOf("g.__thornswoodRelease('books', api.release)") >= 0);
yes('R2 the social block asks for its part once, as it loads, after the books and before the staff block (#7835)',
    parts.social.split("g.__thornswoodRelease('social', releaseDeleted)").length === 2 &&
    gm.indexOf('// ==== thornswood social:') > gm.indexOf('/* BOOKS-START */') &&
    gm.indexOf('// ==== end thornswood social ====') < gm.indexOf('// ==== thornswood staff ===='));
yes('R2 and before its tick, which would read a record first', parts.social.indexOf("g.__thornswoodRelease('social', releaseDeleted)") <
    parts.social.indexOf("g.__thornswoodSocialTimer = setInterval("));
yes('R3 property lets go before rolesRead, which would name the character in the log',
    parts.property.indexOf("g.__thornswoodRelease('property', release)") < parts.property.lastIndexOf('rolesRead();'));
yes('R2 the NPC startup asks for the merchants\' part once the purses are read (#2652)',
    parts.startup.indexOf("globalThis.__thornswoodRelease('merchants',merchants.release)") > parts.startup.indexOf('merchants=createNpcMerchantPurses('));
yes('R4 and every part waiting is said once, after the NPC startup, the last block that asks',
    parts.waiting.indexOf('__thornswoodReleaseWaiting();') > 0 && parts.books.indexOf('__thornswoodReleaseWaiting();') < 0);

// ------------------------------------------------------------- stand-ins --
const [CELL_A, CELL_B] = Object.keys(require('../gamemode-tables/JAIL_DOOR.json'));
const ME = '111111111111111111', YOU = '222222222222222222';
const P1 = 5001, P2 = 5002, PY = 6001, PZ = 6002;     // P1 and P2 are theirs; PY and PZ are not
const A1 = 0xff000a01, A2 = 0xff000a02, AY = 0xff000a09;  // form ids: theirs, theirs, yours
const NOW = Date.now();
const GOLD = 15;
// One shape (#2870): a supply key and a list actor are the same full runtime form id.
const MKEY_1 = JSON.stringify([A1, P1, 'iron ore']), MKEY_2 = JSON.stringify([A2, 77, 'wheat']);
const MKEY_Y = JSON.stringify([AY, PY, 'iron ore']);
const runtimeDesc = function (id) { return (id - 0xff000000).toString(16); };   // formDesc of a runtime form

function checksum(doc) {
  return crypto.createHash('sha256').update(JSON.stringify(doc.bodyJournal === undefined ? [doc.version, doc.entries] : [doc.version, doc.entries, doc.bodyJournal])).digest('hex');
}

/*
  The trade ships' register (#511): one hold at Windhelm, three lines and a
  hand out. A1 (P1) loaded line 1 for AY and received 2 of it; AY loaded
  line 2 for A2 (P2); A3, another character on P1, loaded line 3 for AY.
  The real module writes it, so it verifies as the server's would.
*/
const A3 = 0xff000a03;
function cargoRegister() {
  const T = require(path.join(REPO, 'game', 'trade-cargo.js'));
  const ports = [{ key: 'solitude', name: 'Solitude', hold: 'solitude', world: '3c:Skyrim.esm', pos: [0, 0, 0] },
                 { key: 'windhelm', name: 'Windhelm', hold: 'windhelm', world: '3c:Skyrim.esm', pos: [1, 1, 1] }];
  const reg = T.adoptRoutes(T.openRegister(null), { v: 1, ports: ports, routes: [{ from: 'solitude', to: 'windhelm', minutes: 60 }] });
  const s = reg.state, sh = reg.ships;
  const me = { actor: A1, profile: P1 }, you = { actor: AY, profile: PY }, mine2 = { actor: A2, profile: P2 }, other = { actor: A3, profile: P1 };
  sh.open(s, 'ship-1', 'solitude');
  sh.load(s, 'ship-1', { by: me, for: you, receipt: 'debit:1', entry: { baseId: 0x5ace4, count: 5 } });
  sh.load(s, 'ship-1', { by: you, for: mine2, receipt: 'debit:2', entry: { baseId: 0x34cdf, count: 4 } });
  sh.load(s, 'ship-1', { by: other, for: you, receipt: 'debit:3', entry: { baseId: 0x5ace4, count: 6 } });
  sh.depart(s, 'ship-1', 'windhelm', 1, 2);
  sh.arrive(s, 2);
  const b = sh.begin(s, 'ship-1', 1, 2, 'taken', me, 3);
  sh.finish(s, 'ship-1', b.out, 'credit:1');
  return T.saveRegister(reg);
}

/*
  The trade carts' register (#3158): one cart on the road from Whiterun to
  Riften, driven by A1 (P1). A1 loaded line 1 for AY; AY loaded line 2 for
  A2 (P2). The real module writes it, driven.
*/
function cartsRegister() {
  const T = require(path.join(REPO, 'game', 'trade-cargo.js'));
  const stops = [{ key: 'whiterun', name: 'Whiterun', hold: 'whiterun', world: '3c:Skyrim.esm', pos: [0, 0, 0] },
                 { key: 'riften', name: 'Riften', hold: 'riften', world: '3c:Skyrim.esm', pos: [1, 1, 1] }];
  const reg = T.adoptRoutes(T.openRegister(null, { driven: true }), { v: 1, ports: stops, routes: [{ from: 'whiterun', to: 'riften', minutes: 30 }] });
  const s = reg.state, sh = reg.ships;
  const me = { actor: A1, profile: P1 }, you = { actor: AY, profile: PY }, mine2 = { actor: A2, profile: P2 };
  sh.open(s, 'cart-1', 'whiterun');
  sh.load(s, 'cart-1', { by: me, for: you, receipt: 'cart-debit:1', entry: { baseId: 0x5ace4, count: 5 } });
  sh.load(s, 'cart-1', { by: you, for: mine2, receipt: 'cart-debit:2', entry: { baseId: 0x34cdf, count: 4 } });
  sh.depart(s, 'cart-1', 'riften', 1, 2, me);
  return T.saveRegister(reg);
}

/*
  The world's characters and what the social block keeps on each (#7835),
  as the engine holds them: a property comes back as a new copy on every
  read. AY (PY) has P1 and PZ as friends, mutes P2's voice and PZ's, hides
  P1's chat and P2's name, and shares a journal with P1 and PZ and a page
  of it with P2. AZ (PZ) has only PY. AT is a placed thing with no profile.
  The deleted characters themselves are gone: server-log.js took their
  saves before the engine started.
*/
const AZ = 0xff000a0a, AT = 0xff000b01;
const worlds = {};
function world() {
  const w = {};
  const put = function (id, props) { w[id] = {}; for (const k of Object.keys(props)) { w[id][k] = JSON.stringify(props[k]); } };
  put(AY, { profileId: PY, thornswoodSocial: {
    friends: { [P1]: { name: 'Mine', since: NOW }, [PZ]: { name: 'Theirs', since: NOW } },
    muted: { [P2]: 'Also mine', [PZ]: 'Theirs' }, textOff: { [P1]: 'Mine' }, namesOff: { [P2]: true }, namesAll: false,
    journals: [{ id: 'j1', title: 'Days', shared: { [P1]: true, [PZ]: true }, pages: [{ id: 'p1', text: 'one', shared: { [P2]: true, [PZ]: true } }] }],
    at: NOW } });
  put(AZ, { profileId: PZ, thornswoodSocial: {
    friends: { [PY]: { name: 'Yours', since: NOW } }, muted: {}, textOff: {}, namesOff: {}, namesAll: false, journals: [], at: NOW } });
  put(AT, {});
  return { props: w, writes: {} };
}

function registers(dir) {
  worlds[dir] = world();
  const P = path.join(dir, 'private');
  fs.mkdirSync(P, { recursive: true });
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'server-settings.json'), JSON.stringify({ dataDir: 'data', privDir: 'private', thornswoodServer: 'dev' }));
  const w = function (f, v) { fs.writeFileSync(path.join(P, f), JSON.stringify(v, null, 1)); };
  w('property.json', {
    claims: {
      'b1:Skyrim.esm': { by: P1, name: 'Mine', at: NOW, touched: NOW, rent: { amount: 10, everyDays: 7, owed: 10, since: NOW } },
      'b2:Skyrim.esm': { by: PY, name: 'Yours', at: NOW, touched: NOW, master: { for: P1, no: 3 } },
      'b3:Skyrim.esm': { by: PZ, name: 'Theirs', at: NOW, touched: NOW, master: { for: PZ, no: 4 } }
    },
    // Rent still owed on a place by somebody who no longer holds it (#3893).
    arrears: { 'b2:Skyrim.esm': [{ by: P1, name: 'Mine', owed: 25, at: NOW }, { by: PY, name: 'Yours', owed: 5, at: NOW }] },
    funds: { whiterun: 200, riften: 50 },
    notices: {
      whiterun: [
        { by: P1, name: 'Mine', title: 'Lost cat', text: 'Grey and old.', at: NOW, job: false, taken: 0 },
        { by: P1, name: 'Mine', title: 'Fetch water', text: 'From the well.', at: NOW, job: true, pay: 20, taken: PY, takenName: 'Yours' },
        { by: PY, name: 'Yours', text: 'Meet me at dusk.', at: NOW, job: true, letter: true, to: 'Lydia', pay: 15, taken: P1, takenName: 'Mine' },
        { by: PY, name: 'Yours', text: 'a crate of iron', at: NOW, job: true, haul: true, dest: 'riften', pay: 0, taken: P1,
          takenName: 'Mine', down: NOW, downBy: PY, done: NOW, doneBy: PY, owed: 40, owedTo: P1, owedFor: 'hauled', paid: 40, kept: 4 },
        { by: PY, name: 'Yours', text: 'For you.', at: NOW, job: true, letter: true, to: 'Mine', pay: 0, taken: PZ,
          takenName: 'Theirs', down: NOW, downBy: P1, delivered: NOW, deliveredTo: P1 },
        { by: PZ, name: 'Theirs', title: 'Selling a horse', text: 'A good one.', at: NOW, job: false, taken: 0 }
      ]
    },
    dropbox: {
      whiterun: {
        items: [
          { n: 1, by: P1, name: 'Mine', kind: 'gold', baseId: GOLD, count: 30, what: 'Gold', at: NOW, rent: [{ building: 'b1:Skyrim.esm', amount: 10 }] },
          { n: 2, by: PY, name: 'Yours', kind: 'gold', baseId: GOLD, count: 7, what: 'Gold', at: NOW }
        ],
        log: [
          { act: 'in', n: 1, who: P1, whoName: 'Mine', by: P1, byName: 'Mine', what: 'Gold', count: 30, at: NOW },
          { act: 'out', n: 3, who: PY, whoName: 'Yours', by: P1, byName: 'Mine', what: 'Gold', count: 5, at: NOW },
          { act: 'in', n: 2, who: PY, whoName: 'Yours', by: PY, byName: 'Yours', what: 'Gold', count: 7, at: NOW }
        ],
        next: 4
      }
    },
    // Gold owed into a pack and not yet in it (#4258), theirs and somebody else's.
    owing: { [P1]: [{ id: 'owed-1', entries: [{ baseId: GOLD, count: 10 }], line: '' }],
             [PY]: [{ id: 'owed-2', entries: [{ baseId: GOLD, count: 4 }], line: '' }] },
    // What they had in a city that fell (#10494), theirs and somebody else's.
    lost: { seq: 2, falls: { 'held-falkreath': '0123456789abcdef' }, rows: [
      { n: 1, event: 'held-falkreath', name: 'Falkreath', at: NOW, by: P1, who: 'Mine', kind: 'farm', id: String(P1), label: 'a farm', claim: { cell: '3c:Skyrim.esm' }, chests: [], told: true, ended: true },
      { n: 2, event: 'held-falkreath', name: 'Falkreath', at: NOW, by: PY, who: 'Yours', kind: 'farm', id: String(PY), label: 'a farm', claim: { cell: '3c:Skyrim.esm' }, chests: [], told: true, ended: true }
    ] },
    // The holders' word (#2680, #4786): a pick of their door, a pick they were
    // in with somebody else, a deed one of their characters presented, and
    // a word that is nothing of theirs.
    word: { list: [
      { kind: 'pick', building: 'b1:Skyrim.esm', holder: P1, by: [PY], at: NOW, last: NOW, count: 1, due: NOW + 60000, looks: ['an Orc man'], sent: 0 },
      { kind: 'pick', building: 'b2:Skyrim.esm', holder: PY, by: [P1, PZ], at: NOW, last: NOW, count: 2, due: NOW + 60000, looks: ['a Breton woman', 'a Nord man'], sent: 0 },
      { kind: 'deed', building: 'b3:Skyrim.esm', holder: PZ, by: [P2], at: NOW, last: NOW, count: 1, due: NOW + 60000, looks: ['a Khajiit woman'], sent: NOW },
      { kind: 'pick', building: 'b3:Skyrim.esm', holder: PZ, by: [PY], at: NOW, last: NOW, count: 1, due: NOW + 60000, looks: ['an Imperial man'], sent: 0 }
    ] },
    // The jail rule ran long ago, as on every server, so a start writes nothing of its own.
    steps: { jailRule: NOW },
    boards: {
      whiterun: { cell: '3c:Skyrim.esm', pos: [0, 0, 0], where: 'Whiterun', placed: true },
      riften: { cell: '3c:Skyrim.esm', pos: [100000, 0, 0], where: 'Riften', placed: true }
    }
  });
  w('law.json', { cells: { [CELL_A]: true, [CELL_B]: true },
    cellBy: { [CELL_A]: { pid: P1, name: 'Mine' }, [CELL_B]: { pid: PY, name: 'Yours' } },
    cellIn: { [CELL_A]: { side: 1, people: [{ pid: P2, name: 'Also mine' }, { pid: PZ, name: 'Theirs' }] }, [CELL_B]: { side: -1, people: [{ pid: PZ, name: 'Theirs' }] } }, held: {
    'jarl:whiterun': { [ME]: { pid: P1, name: 'Mine', at: NOW } },
    'guard:riften': { [YOU]: { pid: PY, name: 'Yours', at: NOW } },
    'court:solitude': { [ME]: { pid: P2, name: 'Also mine', at: NOW }, [YOU]: { pid: PY, name: 'Yours', at: NOW } }
  } });
  w('beds.json', {
    guests: {
      'b2:Skyrim.esm': { [P1]: { by: PY, at: NOW, name: 'Mine' }, [PZ]: { by: PY, at: NOW, name: 'Theirs' } },
      'b1:Skyrim.esm': { [PY]: { by: P1, at: NOW, name: 'Yours' } }
    }
  });
  w('farm-claims.json', { at: NOW, claims: {
    [P1]: { by: P1, name: 'Mine', at: NOW, cell: '3c:Skyrim.esm', x: 0, y: 0 },
    [PY]: { by: PY, name: 'Yours', at: NOW, cell: '3c:Skyrim.esm', x: 9000, y: 0 }
  }, seeded: { [P1]: NOW, [PY]: NOW } });
  // The furniture register (#10906): a room they held, with the list of who
  // may arrange it, and their place on the list of a room somebody else holds.
  w('furniture.json', { pieces: {}, debits: {}, rooms: {
    'b1:Skyrim.esm': { generation: P1 + ':' + NOW, grants: { [PY]: 'Yours' }, layouts: {}, undo: [], redo: [] },
    'b2:Skyrim.esm': { generation: PY + ':' + NOW, grants: { [P1]: 'Mine', [PZ]: 'Theirs' }, layouts: {}, undo: [], redo: [] }
  } });
  // The College (#10546): a deleted Master Wizard, and a member who stays.
  w('college.json', { version: 1, members: { [P1]: { name: 'Mine', at: NOW }, [PY]: { name: 'Yours', at: NOW } }, wizards: { restoration: P1, alteration: PY } });
  w('embassy.json', {
    embassy: [
      { actor: A1, profile: 0, name: 'Mine', at: NOW, armed: true },
      { actor: AY, profile: PY, name: 'Yours', at: NOW, armed: false }
    ],
    remnant: [
      { actor: A2, profile: P2, name: 'Also mine', at: NOW },
      { actor: A1 + 100, profile: PY, name: 'Yours too', at: NOW }
    ]
  });
  const dungeon = { version: 1, entries: {
    '1a2b3:Skyrim.esm': { at: NOW, actor: A1, tier: 1, gold: 9, items: [], cell: '1382e:skyrim.esm' },
    '1a2b4:Skyrim.esm': { at: NOW, actor: AY, tier: 2, gold: 20, items: [], cell: '151fb:skyrim.esm' },
    '1a2b5:Skyrim.esm': { kind: 'body', at: NOW, taken: false, gold: 3, items: [], camp: false },
    // Tier 1 runs (#8103): theirs and yours.
    ['runs:' + A1.toString(16)]: { kind: 'runs', actor: A1, runs: [{ place: '1382e:skyrim.esm', at: NOW, over: false }] },
    ['runs:' + AY.toString(16)]: { kind: 'runs', actor: AY, runs: [{ place: '1382e:skyrim.esm', at: NOW, over: false }] }
  } };
  fs.writeFileSync(path.join(P, 'dungeon-rewards-ledger.json'), JSON.stringify({ version: dungeon.version, entries: dungeon.entries, sha256: checksum(dungeon) }));
  fs.writeFileSync(path.join(P, 'dungeon-rewards-ledger.initialized'), '1');
  w('books.json', {
    books: [
      { id: 'b1', kind: 'faction', name: 'The Grey Cloaks', account: ME, owner: P1,
        members: [{ pid: P1, name: 'Mine', role: 'Member' }, { pid: PY, name: 'Yours', role: 'Member' }],
        roles: [{ name: 'Member', perms: ['Read'] }], chat: [{ pid: PY, name: 'Yours', text: 'hi', at: NOW }], prices: [] },
      { id: 'b2', kind: 'business', name: 'Iron and Oak', account: YOU, owner: PY,
        members: [{ pid: PY, name: 'Yours', role: 'Member' }, { pid: P1, name: 'Mine', role: 'Member' }, { pid: PZ, name: 'Theirs', role: 'Member' }],
        roles: [{ name: 'Member', perms: ['Read'] }],
        chat: [{ pid: P1, name: 'Mine', text: 'my words', at: NOW }, { pid: PZ, name: 'Theirs', text: 'theirs', at: NOW }],
        prices: [{ name: 'Iron Ingot', buy: 5, sell: 8 }] }
    ],
    ledgers: {
      whiterun: {
        b1: { book: 'b1', kind: 'faction', name: 'The Grey Cloaks', at: NOW, prices: [] },
        b2: { book: 'b2', kind: 'business', name: 'Iron and Oak', at: NOW, prices: [{ name: 'Iron Ingot', buy: 5, sell: 8 }] }
      }
    }
  });
  w('last-left.json', { [P1]: NOW, [PY]: NOW });
  w('benches.json', { whiterun: 4278190081 });
  const merchants = { version: 2, entries: {
    '9:Skyrim.esm': { version: 1, reference: '9:Skyrim.esm', base: 'a:Skyrim.esm', purse: 280, stock: [{ baseId: 4096, count: 3 }], revision: 4,
      supply: { [MKEY_1]: NOW, [MKEY_2]: NOW, [MKEY_Y]: NOW },
      pending: { version: 3, id: 'dev:9:4', human: { desc: runtimeDesc(A1), profileId: P1 }, kind: 'supply', phase: 'credit',
                 previous: { supply: { [MKEY_2]: NOW, [MKEY_Y]: NOW } }, next: { purse: 280, stock: [{ baseId: 4096, count: 3 }], supply: {} } } },
    '8:Skyrim.esm': { version: 1, reference: '8:Skyrim.esm', base: 'a:Skyrim.esm', purse: 300, stock: [], revision: 2, supply: {},
      pending: { version: 3, id: 'dev:8:2', human: { desc: runtimeDesc(AY), profileId: PY }, kind: 'sell', phase: 'debit',
                 previous: { purse: 300, stock: [], supply: {} }, next: { purse: 290, stock: [{ baseId: 4096, count: 1 }], supply: {} } } },
    // Two the guild no longer places, so the world does not hold them (#9884):
    // one nobody ever traded with, and one with a supply wait of theirs.
    '7:Skyrim.esm': null,
    '6:Skyrim.esm': { version: 1, reference: '6:Skyrim.esm', base: 'a:Skyrim.esm', purse: 250, stock: [], revision: 1, supply: { [MKEY_1]: NOW, [MKEY_Y]: NOW } }
  } };
  fs.writeFileSync(path.join(P, 'merchant-ledger.json'), JSON.stringify({ version: merchants.version, entries: merchants.entries, sha256: checksum(merchants) }));
  fs.writeFileSync(path.join(P, 'merchant-ledger.initialized'), '1');
  w('trade-cargo.json', JSON.parse(cargoRegister()));
  // The market stalls (#3160): A1 (P1) keeps a Riften stall with a sword laid
  // out, AY (PY) keeps one in Windhelm.
  w('market-stalls.json', { version: 1, state: { next: 3, out: [], stalls: {
    'riften-cc524': { keeper: { actor: A1, profile: P1 }, hold: 'riften', since: NOW, last: NOW,
                     lines: [{ n: 1, entry: { baseId: 0x12eb7 }, count: 1, price: { gold: 30 } }] },
    'windhelm-383a6': { keeper: { actor: AY, profile: PY }, hold: 'windhelm', since: NOW, last: NOW,
                        lines: [{ n: 2, entry: { baseId: 0x5ace4 }, count: 4, price: { gold: 2 } }] } } } });
  w('trade-carts.json', JSON.parse(cartsRegister()));
  // Its saves already taken by server-log.js before the engine started (#2758).
  // The staff block's restraint book (#6845): a freeze and a silence of theirs, and of somebody else's.
  w('staff-restraints.json', { version: 1, revision: 3, clearedWipes: [],
    frozen: { [P1]: { desc: '3c:Skyrim.esm', pos: [1, 2, 3], rot: [0, 0, 0], by: PZ }, [PY]: { desc: '3c:Skyrim.esm', pos: [4, 5, 6], rot: [0, 0, 0], by: PZ } },
    silenced: { [P2]: { until: NOW + 3600000, by: PZ }, [PY]: { until: NOW + 3600000, by: PZ } } });
  // The gifts waiting on the Council (#10493): one for them, one they asked
  // for somebody else, and one that is neither's.
  const ask = function (id, pid, by, byName) {
    return { id: id, at: NOW, by: by, byName: byName, pid: pid, account: '', name: 'N' + pid, item: 'Gold', desc: 'f:Skyrim.esm',
             count: 2000, value: 2000, why: '', back: false };
  };
  w('staff-gifts.json', { version: 1, limit: 1000, next: 4, asks: [ask(1, P1, PZ, 'Staff'), ask(2, PY, P2, 'Theirs'), ask(3, PY, PZ, 'Staff')] });
  // The contracts ledger (#10504): offers they wrote or were written, signed
  // contracts with one of them, both of them, and neither, and the numbers.
  const deal = function (n, from, to, signed, marks) {
    const c = { n: n, fromNumber: 1, toNumber: 1, from: from, fromName: 'N' + from, to: to, toName: 'N' + to, terms: 'Ten ingots', at: NOW };
    if (signed) { c.signedAt = NOW; }
    if (marks) { c.marks = marks; }
    return c;
  };
  w('contracts.json', { version: 1, next: 8, numbers: { [P1]: 3, [P2]: 2, [PY]: 5, [PZ]: 3 },
    offers: [deal(1, P1, PY), deal(2, PY, P2), deal(3, PY, PZ)],
    signed: [deal(4, P1, PY, true, { [P1]: 'kept', [PY]: 'broken' }), deal(5, PZ, P2, true), deal(6, P1, P2, true), deal(7, PY, PZ, true, { [PZ]: 'kept' })] });
  w('deleted-characters.json', { profiles: [P1, P2], actors: [A1, A2], done: { saves: NOW } });
  return P;
}

/*
  One start of the server's blocks, in their order in gamemode.js, in one
  context, from the scratch folder, as the game server would. Answers the
  context and the log.
*/
function start(dir, opt) {
  opt = opt || {};
  const logged = [];
  const W = worlds[dir];
  const mp = standInEngine({
    // The engine's pack entry converter (#6245): this fake keeps no load order.
    ...require('../../tests/fixtures/pack-ids-engine'),
    makeProperty: function () { },
    get: function (id, key) {
      if (id === 0 && key === 'onlinePlayers') { return []; }
      const f = W.props[id];
      if (f) { return Object.prototype.hasOwnProperty.call(f, key) ? JSON.parse(f[key]) : undefined; }
      // The engine throws for a form it does not hold (WorldState::GetFormAt)
      // and writes the throw to the server's log (#10195).
      throw new Error('Form with id 0x' + (Number(id) >>> 0).toString(16) + " doesn't exist");
    },
    hasForm: function (id) { return !!W.props[id]; },
    set: function (id, key, value) {
      if (!W.props[id]) { return; }
      W.props[id][key] = JSON.stringify(value);
      W.writes[id + ' ' + key] = (W.writes[id + ' ' + key] || 0) + 1;
    },
    // Every form the server made (WorldState::GetAllForms(0xff)).
    getAllForms: function (modIndex) { return modIndex === 0xff ? Uint32Array.from(Object.keys(W.props).map(Number)) : new Uint32Array(0); },
    getDescFromId: function (id) { return Number(id).toString(16) + ':Skyrim.esm'; },
    getIdFromDesc: function () { return 0; },
    lookupEspmRecordById: function () { return null; },
    getNeighborsByPosition: function () { return []; },
    callPapyrusFunction: function () { return null; },
    getServerSettings: function () { return { thornswoodServer: 'dev', privDir: 'private', dataDir: 'data' }; },
    // WholeFileWrite.h: the whole file is written beside it and renamed over it.
    writeFileWhole: function (file, text) { fs.writeFileSync(file + '.whole', text); fs.renameSync(file + '.whole', file); },
    getUserByActor: function () { return -1; }, kick: function () { }, place: function () { return 0; },
    destroyActor: function () { }
  });
  const tstart = gm.indexOf('    farming: {');
  const tend = gm.indexOf('\n    }', tstart);
  const farmingTuning = eval('({' + gm.slice(tstart, tend + 6) + '})').farming;
  const box = {
    standInEngine: standInEngine,
    console: { log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); } },
    require: require, mp: mp, Buffer: Buffer, MERCHANT_TRADING: require('../quest-transactions'),
    setInterval: function () { return 1; }, clearInterval: function () { },
    setTimeout: function () { return 1; }, clearTimeout: function () { },
    log: function () { logged.push(Array.prototype.join.call(arguments, ' ')); },
    BUILDING_BY_DOOR: {}, BUILDING_NAME: {}, WAY_OUT: {}, BENCH_BY_BASE: {}, RECIPES_BY_ID: {}, ADMIN_ITEMS: {},
    idOf: function () { return 0; }, notify: function () { }, say: function () { },
    guard: function (n, f) { return f; },
    toolGate: function () { return null; }, wearTool: function () { return null; }, rankStep: function () { return 0; },
    creditWork: function () { return null; }, addItem: function () { return true; }, takeItem: function () { return true; },
    classGate: function () { return null; }, wornNow: function () { return []; },
    isCarcass: function () { return false; }, withinResourceReach: function () { return true; },
    addItemsAtomic: function () { return true; },
    __thornswoodProgression: { has: function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); },
                               TABLE: { tuning: { farming: farmingTuning } } },
    __thornswoodDungeonClaims: require('../../tests/no-claim-rules'),
    __thornswoodCharacter: { stateOf: function () { return null; }, writeState: function () { } },
    // The door has read its list, and no account holds any role: rolesRead at
    // this start ends every office held, and says each one in the log.
    __thornswoodRolesKnown: function () { return true; },
    __thornswoodOffices: function () { return { jarl: [], court: [], steward: [], guard: [] }; },
    __thornswoodOfficesOnRecord: function (pid) {
      return pid === PY ? { jarl: [], court: ['solitude'], steward: [], guard: ['riften'] } : { jarl: [], court: [], steward: [], guard: [] };
    },
    __thornswoodAccountOf: function (pid) { return pid === PY ? YOU : (pid === P1 || pid === P2 ? ME : ''); }
  };
  // What the chat commands and the staff block read as they load, as
  // test-4932-no-self-lift.js gives them.
  Object.assign(box, {
    voicePort: function () { return 7778; },
    ORES_BY_BASE: {}, HARVESTS_BY_BASE: {}, CROPS_BY_BASE: {}, FISH_BY_BASE: {}, HUNTS_BY_BASE: {}, GAME_BY_BASE: {},
    ITEM_NAMES: {}, ITEMS: {}, ADMIN_ACTORS: {}, HALL: { desc: 'Hall:0', pos: [0, 0, 0], rot: [0, 0, 0] },
    PASSAGES: {}, DATA: { cellToHold: {}, capitals: {} },
    __thornswoodIsDev: function () { return false; }, __thornswoodIsAdmin: function () { return false; },
    __thornswoodIsAllowed: function () { return true; }, __thornswoodPassSeen: { passes: {}, online: {}, said: {} },
    __thornswoodSocial: { findPerson: function () { return { actorId: 0, why: 'Nobody here by that name.' }; } },
    // The furniture block reads its catalog beside the gamemode (#10906).
    __dirname: path.join(__dirname, '..'),
    // What the built gamemode carries for the dungeon block (Build-StaffData.js, #8101).
    STAFF_DATA: { 'dungeon-tiers.json': JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'dungeon-tiers.json'), 'utf8')),
      'dungeon-people.json':JSON.parse(fs.readFileSync(path.join(__dirname,'../data/dungeon-people.json'),'utf8')),
      'world-events.json':JSON.parse(fs.readFileSync(path.join(__dirname,'../data/world-events.json'),'utf8')),
      'dungeon-plans.json': JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'dungeon-plans.json'), 'utf8')) }
  });
  if (opt.before) { opt.before(box); }
  box.globalThis = box;
  vm.createContext(box);
  // The form ids by plugin block, which the registers go through (#6245).
  vm.runInContext(require('../../tests/fixtures/form-desc-helpers'), box, { filename: 'gamemode.js (form ids by plugin)' });
  const was = process.cwd();
  process.chdir(dir);
  try {
    for (const k of ['release', 'crops', 'farming', 'property', 'embassy', 'ledger', 'dungeon', 'ships', 'stalls', 'carts', 'books', 'social', 'contracts', 'furniture']) {
      vm.runInContext(parts[k], box, { filename: 'gamemode.js (' + k + ')' });
    }
    vm.runInContext(parts.places + '\n' + parts.commands.split('const WORDS').join('var WORDS').split('const PLAYER_WORDS').join('var PLAYER_WORDS') +
                    '\n' + require('../../tests/fixtures/character-number-source')(gm) + '\n' + parts.staff, box, { filename: 'gamemode.js (commands and staff)' });
    vm.runInContext(parts.purses, box, { filename: 'gamemode.js (purses)' });
    vm.runInContext(parts.gifts, box, { filename: 'gamemode.js (staff gifts)' });
    vm.runInContext(parts.events, box, { filename: 'gamemode.js (events)' });
    vm.runInContext(parts.yes, box, { filename: 'gamemode.js (event for good)' });
    vm.runInContext(parts.prayer, box, { filename: 'gamemode.js (event crash prayer)' });
    vm.runInContext(parts.lich, box, { filename: 'gamemode.js (lich)' });
    clearInterval(box.__thornswoodEventForGoodTimer);
    // The NPC startup as far as its part (#2652): the real purse service on
    // the real ledger file, asking as the startup does (R2 checks the line).
    vm.runInContext(MERCHANT_START, box, { filename: 'NPC startup (merchant purses)' });
    vm.runInContext(parts.waiting, box, { filename: 'gamemode.js (after the NPC startup)' });
  } finally { process.chdir(was); }
  return { box: box, logged: logged };
}

const MERCHANT_START = '(function () {' +
  "  var cfg = { privDir: 'private', dataDir: 'data', thornswoodServer: 'dev' };" +
  // The history's order, the two no longer placed first, so what stops at one
  // of them never reaches the copy of the trader after it (#9884).
  "  var refs = ['7:Skyrim.esm', '6:Skyrim.esm', '9:Skyrim.esm', '8:Skyrim.esm'];" +
  "  var copies = globalThis.__thornswoodTestCopies = globalThis.__thornswoodTestCopies || {};" +
  "  var api = standInEngine({ getIdFromDesc: function (d) { return parseInt(d, 16); }," +
  "    getNpcAIState: function () { return { isHuman: false }; }," +
  "    hasForm: function (id) { return id !== 7 && id !== 6; }," +
  "    get: function (id, k) {" +
  "      if (globalThis.__thornswoodTestRefuse) { throw new Error(globalThis.__thornswoodTestRefuse); }" +
  "      if (id === 7 || id === 6) { globalThis.__thornswoodTestMissed = (globalThis.__thornswoodTestMissed || 0) + 1; throw new Error('Form with id 0x' + id.toString(16) + \" doesn't exist\"); }" +
  "      return k === 'baseDesc' ? 'a:Skyrim.esm' : copies[id]; }," +
  "    set: function (id, k, v) { if (id === 7 || id === 6) { throw new Error('written to a trader who is not in the world'); } copies[id] = v; } });" +
  "  var merchants = createNpcMerchantPurses(api, { merchantHistory: refs.map(function (r) { return [r, 'a:Skyrim.esm']; })," +
  "    keep: refs.slice(2).map(function (r) { return [r, 'a:Skyrim.esm', null, null, null, null, 'trader']; }) }," +
  "    createPrivateMerchantLedger(require('fs'), require('path'), cfg, refs, null));" +
  "  globalThis.__thornswoodTestMerchants = merchants;" +
  "  if (typeof globalThis.__thornswoodRelease === 'function') globalThis.__thornswoodRelease('merchants', merchants.release);" +
  '})();';

function j(dir, f) { return JSON.parse(fs.readFileSync(path.join(dir, 'private', f), 'utf8')); }
function held(n) {
  if (!n || !n.job) { return 0; }
  const owed = Math.floor(Number(n.owed)) || 0;
  if (owed > 0) { return owed; }
  if (n.down) { return 0; }
  return Math.max(0, Math.floor(Number(n.pay)) || 0);
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-2351-release-'));
function done() {
  try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (e) { }
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

try {
  // ============================================================ one start
  const dir = path.join(scratch, 'server');
  registers(dir);
  const before = {};
  for (const f of fs.readdirSync(path.join(dir, 'private'))) { before[f] = fs.readFileSync(path.join(dir, 'private', f), 'utf8'); }
  // The saved copy of the trader after the two not in the world, from before
  // the ledger was cleaned.
  const run = start(dir, { before: function (b) {
    b.__thornswoodTestCopies = { 9: { supply: { [MKEY_1]: NOW, [MKEY_Y]: NOW } }, 8: { supply: { [MKEY_Y]: NOW } } };
  } });
  const L = run.logged.filter(function (l) { return /^release: /.test(l); });

  // The line a part says, by its name.
  const part = function (name) { return L.filter(function (l) { return l.indexOf('release: ' + name + ': ') === 0; })[0] || ''; };
  yes('R5 the list is read once and every part is let go at this start (' + L.length + ' lines)',
      L.length === 23 && /a list of 2 profile\(s\) and 2 character\(s\) to let go$/.test(L[0]));
  yes('R6 in the order the blocks load', ['farms', 'property', 'embassy', 'dungeon', 'cargo', 'stalls', 'carts', 'books', 'office', 'courts', 'college', 'social', 'contracts', 'furniture', 'restraints', 'gifts', 'events', 'event yes', 'event prayers', 'event lich', 'merchants'].every(function (p, i) {
    return new RegExp('^release: ' + p + ': ').test(L[i + 1]);
  }));
  yes('R7 and then the list is gone, taken and all (#4920)', /every part is done, and the list is gone/.test(L[L.length - 1]) &&
      !fs.existsSync(path.join(dir, 'private', 'deleted-characters.json')) &&
      !fs.existsSync(path.join(dir, 'private', 'deleted-characters.taken.json')));

  // ---- Q, the staff restraints (#6845)
  const book = j(dir, 'staff-restraints.json');
  yes('Q1 their freeze and silence are let go, somebody else\'s stay',
      !book.frozen[P1] && !book.silenced[P2] && !!book.frozen[PY] && !!book.silenced[PY] && book.revision === 4);
  yes('Q2 the log says counts: ' + part('restraints').replace('release: restraints: ', ''), part('restraints') === 'release: restraints: freezes 1, silences 1');

  // ---- the College (#10546)
  const col = j(dir, 'college.json');
  yes('C0 the College lets go of their membership and title, and keeps somebody else\'s',
      !col.members[P1] && !!col.members[PY] && !col.wizards.restoration && col.wizards.alteration === PY && part('college') === 'release: college: members 1');

  // ---- the furniture register (#10906)
  const furn = j(dir, 'furniture.json');
  yes('U1 the room they held goes with its list, and they are off the list of a room somebody else holds, who stays on it',
      !!furn.rooms && !furn.rooms['b1:Skyrim.esm'] && !!furn.rooms['b2:Skyrim.esm'] &&
      JSON.stringify(furn.rooms['b2:Skyrim.esm'].grants) === JSON.stringify({ [PZ]: 'Theirs' }) &&
      part('furniture') === 'release: furniture: grants 1, rooms 1');

  // ---- G, the gifts waiting on the Council (#10493)
  const gifts = j(dir, 'staff-gifts.json');
  yes('G1 the gift waiting for them goes, the ones for somebody else stay',
      JSON.stringify(gifts.asks.map(function (a) { return a.id; })) === JSON.stringify([2, 3]) && gifts.next === 4);
  yes('G2 a gift they asked for somebody else stays, with them off it', gifts.asks[0].by === 0 && gifts.asks[1].by === PZ);
  yes('G3 the log says counts: ' + part('gifts').replace('release: gifts: ', ''), part('gifts') === 'release: gifts: gifts 1');

  // ---- J, the contracts ledger (#10504)
  const ct = j(dir, 'contracts.json');
  const kept = function (n) { return ct.signed.filter(function (c) { return c.n === n; })[0]; };
  yes('J1 an offer they wrote or were written goes, somebody else\'s waits',
      JSON.stringify(ct.offers.map(function (c) { return c.n; })) === JSON.stringify([3]) && ct.next === 8);
  yes('J2 a signed contract with somebody still here stays for them, with them off it',
      !!kept(4) && kept(4).from === 0 && kept(4).fromName === 'somebody' && kept(4).to === PY && kept(4).toName === 'N' + PY &&
      JSON.stringify(kept(4).marks) === JSON.stringify({ [PY]: 'broken' }) && kept(4).terms === 'Ten ingots' &&
      !!kept(5) && kept(5).to === 0 && kept(5).toName === 'somebody' && kept(5).from === PZ);
  yes('J3 one they both signed goes, and somebody else\'s is as it was',
      !kept(6) && JSON.stringify(kept(7)) === JSON.stringify(JSON.parse(before['contracts.json']).signed[3]));
  yes('J4 their contract numbers go, the others\' stay',
      JSON.stringify(ct.numbers) === JSON.stringify({ [PY]: 5, [PZ]: 3 }));
  const K = run.box.__thornswoodContracts;
  yes('J5 the running block reads the same: PY sees what is left',
      !!K && JSON.stringify(K.viewFor(PY).sent.map(function (r) { return r.n; })) === JSON.stringify([3]) &&
      JSON.stringify(K.viewFor(PY).signed.map(function (r) { return r.n; })) === JSON.stringify([4, 7]) && K.viewFor(P1) === null);
  yes('J6 the log says counts: ' + part('contracts').replace('release: contracts: ', ''), part('contracts') === 'release: contracts: offers 2, signed 2, ended 1, numbers 2');

  // ---- F
  const farm = j(dir, 'farm-claims.json');
  yes('F1 their farm claim is free and the other stays', !farm.claims[P1] && !!farm.claims[PY]);
  yes('F2 when they were handed seed is forgotten, the other is kept', !farm.seeded[P1] && !!farm.seeded[PY]);

  // ---- P
  const prop = j(dir, 'property.json');
  yes('P1 the building they held is free', !prop.claims['b1:Skyrim.esm']);
  yes('P2 the master key record cut for them comes off another\'s claim, which stays',
      !!prop.claims['b2:Skyrim.esm'] && prop.claims['b2:Skyrim.esm'].by === PY && !prop.claims['b2:Skyrim.esm'].master);
  yes('P3 a claim and master key of somebody else\'s are as they were',
      JSON.stringify(prop.claims['b3:Skyrim.esm'].master) === JSON.stringify({ for: PZ, no: 4 }));
  const law = j(dir, 'law.json');
  yes('P4 the offices their characters held are let go, the others\' stay',
      !law.held['jarl:whiterun'] && !!law.held['guard:riften'] && !!law.held['guard:riften'][YOU] &&
      !law.held['court:solitude'][ME] && !!law.held['court:solitude'][YOU]);
  yes('P4b their name is off the cell they locked and they are in none, the locks and everybody else stay',
      law.cells[CELL_A] === true && law.cells[CELL_B] === true && !law.cellBy[CELL_A] && law.cellBy[CELL_B].pid === PY &&
      law.cellIn[CELL_A].people.map(function (p) { return p.pid; }).join() === String(PZ) && law.cellIn[CELL_B].people.length === 1);
  yes('P5 rolesRead found nothing of theirs to end and name', !run.logged.some(function (l) { return /no longer on the account of/.test(l) && /Mine/.test(l); }));
  const wr = prop.notices.whiterun;
  yes('P6 every post keeps its number (the board\'s numbers do not move)', wr.length === 6);
  yes('P7 their notice comes down with their name and words off it',
      !!wr[0].down && wr[0].by === 0 && wr[0].name === 'somebody' && wr[0].title === undefined && wr[0].text === undefined);
  yes('P8 their job comes down too, with its words off, though somebody had taken it',
      !!wr[1].down && wr[1].by === 0 && wr[1].title === undefined && wr[1].text === undefined && wr[1].takenName === 'Yours');
  yes('P9 a letter of somebody else\'s they had taken goes back on the board, untaken, its pay still held',
      !wr[2].down && wr[2].taken === 0 && wr[2].takenName === null && wr[2].pay === 15 && wr[2].to === 'Lydia');
  yes('P10 gold owed to them stops being held for them, and the haul\'s record keeps its numbers',
      wr[3].owed === 0 && wr[3].owedTo === 0 && wr[3].taken === 0 && wr[3].takenName === 'somebody' && wr[3].paid === 40 && wr[3].kept === 4);
  yes('P11 a letter delivered to them, and taken down by them, names them no more',
      wr[4].deliveredTo === 0 && wr[4].downBy === 0 && wr[4].to === 'Mine' && wr[4].by === PY);
  yes('P12 somebody else\'s notice is as it was', JSON.stringify(wr[5]) === JSON.stringify(JSON.parse(before['property.json']).notices.whiterun[5]));
  const box = prop.dropbox.whiterun;
  yes('P13 their gold stays in the drop box with their name and the rent it paid off it',
      box.items[0].count === 30 && box.items[0].by === 0 && box.items[0].name === 'somebody' && box.items[0].rent === undefined);
  yes('P14 somebody else\'s gold in the box is as it was', box.items[1].by === PY && box.items[1].count === 7);
  yes('P15 the box\'s record keeps every line, with their name off each',
      box.log.length === 3 && box.log[0].who === 0 && box.log[0].whoName === 'somebody' && box.log[0].byName === 'somebody' &&
      box.log[1].who === PY && box.log[1].whoName === 'Yours' && box.log[1].by === 0 && box.log[1].byName === 'somebody' &&
      box.log[2].byName === 'Yours' && box.log.every(function (l, i) { return l.count === JSON.parse(before['property.json']).dropbox.whiterun.log[i].count; }));
  const beds = j(dir, 'beds.json');
  yes('P16 their night, and the guests of the building they held, end; somebody else\'s guest stays',
      !beds.guests['b2:Skyrim.esm'][P1] && !!beds.guests['b2:Skyrim.esm'][PZ] && !beds.guests['b1:Skyrim.esm']);
  yes('P17 what was owed into their pack goes, the others\' stays (#4258)',
      !!prop.owing && prop.owing[P1] === undefined && !!prop.owing[PY] && prop.owing[PY].length === 1 &&
      prop.owing[PY][0].entries[0].count === 4);
  const word = (prop.word && prop.word.list) || [];
  const wordWas = JSON.parse(before['property.json']).word.list;
  yes('P19 a word to them goes, and nothing left in the word book names them (#4786)',
      word.length === 3 && word.every(function (w) { return w.holder !== P1 && w.holder !== P2 && w.by.indexOf(P1) === -1 && w.by.indexOf(P2) === -1; }));
  yes('P20 a pick they were in keeps its count and times for its holder, with them out and its looks cleared',
      word[0].holder === PY && JSON.stringify(word[0].by) === JSON.stringify([PZ]) && word[0].count === 2 &&
      word[0].at === NOW && word[0].due === NOW + 60000 && word[0].looks.length === 0 && word[0].sent === 0);
  yes('P21 a deed they presented, already sent, keeps its time and names nobody',
      word[1].kind === 'deed' && word[1].holder === PZ && word[1].by.length === 0 && word[1].looks.length === 0 && word[1].sent === NOW);
  yes('P22 a word that is nothing of theirs is as it was', JSON.stringify(word[2]) === JSON.stringify(wordWas[3]));
  yes('P18 rent they still owed on a place they no longer held goes; somebody else\'s stays (#3893)',
      JSON.stringify(prop.arrears) === JSON.stringify({ 'b2:Skyrim.esm': [{ by: PY, name: 'Yours', owed: 5, at: NOW }] }));

  yes('P19 what they had in a city that fell goes; somebody else\'s stays (#10494)', prop.lost.rows.length === 1 && prop.lost.rows[0].by === PY && prop.lost.seq === 2);

  // ---- B
  const was = JSON.parse(before['property.json']);
  const heldBefore = was.notices.whiterun.reduce(function (s, n) { return s + held(n); }, 0);
  const heldAfter = wr.reduce(function (s, n) { return s + held(n); }, 0);
  yes('B1 every hold\'s ledger is the same, coin for coin', JSON.stringify(prop.funds) === JSON.stringify(was.funds));
  yes('B2 what is held for somebody drops by what was held for them, the job\'s 20 and the 40 owed (' + heldBefore + ' to ' + heldAfter + ')',
      heldBefore === 75 && heldAfter === 15);
  yes('B3 the ledger is never less than what it still holds', prop.funds.whiterun >= heldAfter);
  const gold = function (b) { return b.items.reduce(function (s, it) { return s + (it.baseId === GOLD ? it.count : 0); }, 0); };
  yes('B4 the drop box holds the same gold', gold(box) === gold(was.dropbox.whiterun));
  yes('B5 the in-memory register is what was written', JSON.stringify(run.box.__thornswoodProperty.funds()) === JSON.stringify(prop.funds) &&
      !run.box.__thornswoodProperty.claims()['b1:Skyrim.esm']);

  // ---- E
  const rolls = j(dir, 'embassy.json');
  yes('E1 a row of theirs from before rows kept a profile goes by its form id', rolls.embassy.length === 1 && rolls.embassy[0].actor === AY);
  yes('E2 a row of theirs goes by its profile', !rolls.remnant.some(function (r) { return r.profile === P2; }));
  yes('E3 a row whose form id is not theirs, on another profile, stays', rolls.remnant.length === 1 && rolls.remnant[0].profile === PY);

  // ---- D
  const raw = j(dir, 'dungeon-rewards-ledger.json');
  yes('D1 the chest their character opened keeps its reservation with the character off it',
      raw.entries['1a2b3:Skyrim.esm'].actor === 0 && raw.entries['1a2b3:Skyrim.esm'].gold === 9 && raw.entries['1a2b3:Skyrim.esm'].at === NOW);
  yes('D2 somebody else\'s and a body\'s are as they were',
      raw.entries['1a2b4:Skyrim.esm'].actor === AY && raw.entries['1a2b5:Skyrim.esm'].kind === 'body');
  yes('D4 their tier 1 runs go with them, and somebody else\'s stay (#8103)',
      !raw.entries['runs:' + A1.toString(16)] && raw.entries['runs:' + AY.toString(16)].actor === AY);
  yes('D3 the record still verifies', raw.sha256 === checksum(raw));

  // ---- K
  const books = j(dir, 'books.json');
  yes('K1 the book they own is disbanded, with its ledger entry', books.books.length === 1 && books.books[0].id === 'b2' &&
      !books.ledgers.whiterun.b1 && !!books.ledgers.whiterun.b2);
  yes('K2 they are off the other book, its owner and the rest stay',
      JSON.stringify(books.books[0].members.map(function (m) { return m.pid; })) === JSON.stringify([PY, PZ]));
  yes('K3 the lines they wrote in its chat go, the others\' stay',
      books.books[0].chat.length === 1 && books.books[0].chat[0].pid === PZ);
  const left = j(dir, 'last-left.json');
  yes('K4 when they last left goes', left[P1] === undefined && left[PY] === NOW);

  // ---- untouched
  yes('R8 a register that names nobody is not written', fs.readFileSync(path.join(dir, 'private', 'benches.json'), 'utf8') === before['benches.json']);

  // ---- M (#2652)
  const ml = j(dir, 'merchant-ledger.json');
  const m9 = ml.entries['9:Skyrim.esm'];
  const mWas = JSON.parse(before['merchant-ledger.json']);
  yes('M1 their supply waits go, by profile and by form id, and somebody else\'s stays',
      JSON.stringify(Object.keys(m9.supply)) === JSON.stringify([MKEY_Y]) && m9.supply[MKEY_Y] === NOW);
  yes('M2 the trade waiting on them is cleared, the trader keeping what it already held',
      m9.pending === null && m9.purse === 280 && JSON.stringify(m9.stock) === JSON.stringify([{ baseId: 4096, count: 3 }]) && m9.revision === 5);
  yes('M3 a trade waiting on somebody else is as it was',
      JSON.stringify(ml.entries['8:Skyrim.esm']) === JSON.stringify(mWas.entries['8:Skyrim.esm']));
  const m6 = ml.entries['6:Skyrim.esm'];
  yes('M3b a trader the guild no longer places is let go in the ledger, and one nobody traded with stays empty (#9884)',
      JSON.stringify(Object.keys(m6.supply)) === JSON.stringify([MKEY_Y]) && m6.revision === 2 && ml.entries['7:Skyrim.esm'] === null);
  const copies = run.box.__thornswoodTestCopies;
  yes('M3c past the traders who are not in the world, the next trader\'s own copy is the ledger\'s, and one naming nobody is left',
      JSON.stringify(copies[9]) === JSON.stringify(m9) && JSON.stringify(copies[8]) === JSON.stringify({ supply: { [MKEY_Y]: NOW } }) &&
      copies[7] === undefined && copies[6] === undefined);
  yes('M4 the ledger still verifies', ml.sha256 === checksum(ml));
  yes('M5 the log says counts: ' + part('merchants').replace('release: merchants: ', ''), part('merchants') === 'release: merchants: merchants 2, supply 3, trades 1, copies 1');

  yes('M3d and no trader who is not in the world is asked for a copy, which the engine would write as an error (#10195)',
      !run.box.__thornswoodTestMissed);

  // Only a trader who is not in the world is passed by.
  const dirR = path.join(scratch, 'refused');
  registers(dirR);
  const refused = start(dirR, { before: function (b) { b.__thornswoodTestRefuse = 'Form with id 0x9 is not an Actor'; } });
  const doneR = Object.keys(j(dirR, 'deleted-characters.taken.json').done);
  yes('M6 a refusal still stops the traders\' part, which waits on the list with every other part done',
      refused.logged.some(function (l) { return /^release: merchants/.test(l) && /is not an Actor/.test(l); }) &&
      doneR.length === 21 && doneR.indexOf('merchants') < 0);

  // ---- V (#3160)
  const st = j(dir, 'market-stalls.json').state;
  yes('V1 the stall they kept is free, and somebody else\'s stays with its goods',
      !st.stalls['riften-cc524'] && !!st.stalls['windhelm-383a6'] && st.stalls['windhelm-383a6'].keeper.profile === PY &&
      st.stalls['windhelm-383a6'].lines.length === 1 && st.out.length === 0);
  const rb = prop.dropbox.riften;
  yes('V2 the sword on it is in Riften\'s drop box with no name on it, for the hold\'s officers',
      !!rb && rb.items.length === 1 && rb.items[0].baseId === 0x12eb7 && rb.items[0].count === 1 && rb.items[0].by === 0 && rb.items[0].kind === 'stall');
  yes('V3 the log says counts: ' + part('stalls').replace('release: stalls: ', ''), part('stalls') === 'release: stalls: stalls 1');

  // ---- S
  const sc = j(dir, 'trade-cargo.json'), sh = sc.cargo.holds['ship-1'];
  yes('S1 their character comes off the lines they loaded and the line for them, by form id and by profile',
      sh.lines['1'].by === null && sh.lines['1'].for.actor === AY && sh.lines['2'].for === null && sh.lines['3'].by === null);
  yes('S2 and off the hand out they received, which keeps its count and receipt',
      sh.outs[0].who === null && sh.outs[0].count === 2 && sh.outs[0].receipt === 'credit:1');
  yes('S3 every piece is where it was: aboard, out and the receipts the same',
      sh.lines['1'].aboard === 3 && sh.lines['2'].aboard === 4 && sh.lines['3'].aboard === 6 &&
      JSON.stringify(sc.cargo.receipts) === JSON.stringify(JSON.parse(cargoRegister()).cargo.receipts));
  yes('S4 the log says counts: ' + part('cargo').replace('release: cargo: ', ''), part('cargo') === 'release: cargo: loaders 2, recipients 1, receivers 1');

  // ---- T (#3158)
  const tc = j(dir, 'trade-carts.json'), tk = tc.cargo.holds['cart-1'];
  yes('T1 their character comes off the line they loaded, the line for them and the cart they drive',
      tk.lines['1'].by === null && tk.lines['1'].for.actor === AY && tk.lines['2'].for === null && tk.lines['2'].by.actor === AY &&
      tk.sailing.driver === null);
  yes('T2 and the cart stays on the road with every piece aboard',
      tk.sailing.from === 'whiterun' && tk.sailing.to === 'riften' && tk.lines['1'].aboard === 5 && tk.lines['2'].aboard === 4);
  yes('T3 the log says counts: ' + part('carts').replace('release: carts: ', ''), part('carts') === 'release: carts: loaders 1, recipients 1, drivers 1');

  // ---- O, the social block (#7835)
  const sy = JSON.parse(worlds[dir].props[AY].thornswoodSocial);
  yes('O1 their profiles come off the friends, muted, textOff and namesOff of a character who had them',
      JSON.stringify(Object.keys(sy.friends)) === JSON.stringify([String(PZ)]) && JSON.stringify(Object.keys(sy.muted)) === JSON.stringify([String(PZ)]) &&
      JSON.stringify(sy.textOff) === '{}' && JSON.stringify(sy.namesOff) === '{}');
  yes('O2 and every share with them ends, of the journal and of its page; the share with somebody else stays',
      JSON.stringify(sy.journals[0].shared) === JSON.stringify({ [PZ]: true }) && JSON.stringify(sy.journals[0].pages[0].shared) === JSON.stringify({ [PZ]: true }) &&
      sy.journals[0].pages[0].text === 'one' && sy.friends[PZ].name === 'Theirs' && sy.muted[PZ] === 'Theirs');
  yes('O3 the character who had them is written once, and one holding nothing of theirs, or a thing with no profile, not at all',
      worlds[dir].writes[AY + ' thornswoodSocial'] === 1 && !worlds[dir].writes[AZ + ' thornswoodSocial'] &&
      Object.keys(worlds[dir].writes).length === 1);
  yes('O4 the log says counts: ' + part('social').replace('release: social: ', ''),
      part('social') === 'release: social: characters 1, friends 1, muted 1, textOff 1, namesOff 1, shares 2');

  // ---- L
  const all = run.logged.join('\n');
  yes('L1 the log says counts: property ' + part('property').replace('release: property: ', ''),
      /^release: property: claims 1, masterKeys 1, offices 2, posts 2, handedBack 1, owed 1, lines 5, box 1, boxRecord 2, guests 2, owing 1, arrears 1, words 3, cells 2, lost 1$/.test(L[2] || ''));
  yes('L2 and never a name, a profile id or a form id of theirs, in any line of this start',
      !/Mine|Also mine|my words/.test(all) &&
      [P1, P2, A1, A2].every(function (n) { return !new RegExp('\\b(' + n + '|' + n.toString(16) + ')\\b', 'i').test(all); }));

  // ---- the next start, with no list
  const again = start(dir);
  yes('R9 the next start has no list and lets go of nothing', !again.logged.some(function (l) { return /^release: /.test(l); }));
  const D2 = again.logged.filter(function (l) { return /^\[dungeon\]/.test(l); });
  yes('R10 the dungeon record with a released character loads again', !D2.some(function (l) { return /unavailable/.test(l); }) &&
      typeof again.box.__thornswoodDungeonLoot.onChest === 'function');
  yes('R11 so do the books, the rolls and the register', !!again.box.__thornswoodBooks && again.box.__thornswoodEmbassy.rolls().embassy.length === 1 &&
      !again.box.__thornswoodProperty.claims()['b1:Skyrim.esm']);

  // ============================================================ W: a part waits
  const dir2 = path.join(scratch, 'waits');
  registers(dir2);
  fs.writeFileSync(path.join(dir2, 'private', 'embassy.json'), 'not a roll file');
  const w1 = start(dir2);
  // The server keeps its marks in the list it took (#4920).
  const list1 = j(dir2, 'deleted-characters.taken.json');
  yes('W1 a roll file that cannot be read keeps the embassy\'s part waiting, said in the log',
      w1.logged.some(function (l) { return l === 'release: embassy could not write what it let go, so its part runs again on the next turn'; }) &&
      w1.logged.some(function (l) { return l === 'release: embassy did not let go at this start, so the list runs again on the next turn'; }));
  yes('W2 the list stays with every other part marked done',
      JSON.stringify(Object.keys(list1.done).sort()) === JSON.stringify(['books', 'cargo', 'carts', 'college', 'contracts', 'courts', 'dungeon', 'event lich', 'event prayers', 'event yes', 'events', 'farms', 'furniture', 'gifts', 'merchants', 'office', 'property', 'restraints', 'saves', 'social', 'stalls']) &&
      JSON.stringify(list1.profiles) === JSON.stringify([P1, P2]));
  // A claim made by a listed profile after the first start is not a released one.
  const p2 = j(dir2, 'property.json');
  p2.claims['b9:Skyrim.esm'] = { by: P1, name: 'New', at: NOW, touched: NOW };
  fs.writeFileSync(path.join(dir2, 'private', 'property.json'), JSON.stringify(p2));
  fs.writeFileSync(path.join(dir2, 'private', 'embassy.json'), before['embassy.json']);
  const w2 = start(dir2);
  const W = w2.logged.filter(function (l) { return /^release: /.test(l); });
  yes('W3 at the next start only the embassy runs, and then the list is gone',
      W.length === 3 && /^release: embassy: embassy 1, remnant 1$/.test(W[1]) && /the list is gone/.test(W[2]) &&
      !fs.existsSync(path.join(dir2, 'private', 'deleted-characters.json')) &&
      !fs.existsSync(path.join(dir2, 'private', 'deleted-characters.taken.json')));
  yes('W4 a part done once never runs again: the claim made since stays', !!j(dir2, 'property.json').claims['b9:Skyrim.esm']);

  // ============================================================ W: not a list
  const dir3 = path.join(scratch, 'not-a-list');
  registers(dir3);
  fs.writeFileSync(path.join(dir3, 'private', 'deleted-characters.json'), '{"profiles":[5001,"x"]}');
  const keep = {};
  for (const f of fs.readdirSync(path.join(dir3, 'private'))) { keep[f] = fs.readFileSync(path.join(dir3, 'private', f), 'utf8'); }
  // The door knows no roles here, so rolesRead ends nothing and only the list is measured.
  const n1 = start(dir3, { before: function (b) { b.__thornswoodRolesKnown = function () { return false; }; } });
  let same = true;
  for (const f of Object.keys(keep)) {
    if (f === 'dungeon-rewards-ledger.json' || f === 'dungeon-rewards-ledger.initialized') { continue; }
    if (fs.readFileSync(path.join(dir3, 'private', f), 'utf8') !== keep[f]) { same = false; console.log('      changed: ' + f); }
  }
  yes('W5 a list that is not one lets go of nothing and is left as it is, said in the log',
      same && n1.logged.some(function (l) { return /is not a list of deleted characters, so nothing was let go and it is left as it is/.test(l); }));

  // ============================================================ W: settings that will not read (#2871)
  // Until 22 Oct 2026 the release and the trade ships read privDir inside an
  // empty catch, so a settings file that would not parse sent both to the
  // default folder without a word. Now each says so and touches nothing.
  const dir5 = path.join(scratch, 'settings-unread');
  registers(dir5);
  fs.writeFileSync(path.join(dir5, 'server-settings.json'), '{ "privDir": "private", ');
  const keep5 = {};
  for (const f of fs.readdirSync(path.join(dir5, 'private'))) { keep5[f] = fs.readFileSync(path.join(dir5, 'private', f), 'utf8'); }
  const u1 = start(dir5, { before: function (b) { b.__thornswoodRolesKnown = function () { return false; }; } });
  const U = u1.logged.filter(function (l) { return /^release: /.test(l); });
  yes('W6 settings that will not parse: the release says so and lets go of nothing (' + U.join(' / ') + ')',
      U.length === 1 && /^release: server-settings\.json could not be read \(.+\), so where the list is is not known and nothing was let go$/.test(U[0]));
  yes('W7 and the list is left as it was',
      fs.readFileSync(path.join(dir5, 'private', 'deleted-characters.json'), 'utf8') === keep5['deleted-characters.json']);
  yes('W8 the trade ships say so too, and their manifest is left as it was',
      u1.logged.some(function (l) { return /^\[ships\] server-settings\.json could not be read \(.+\), so where the manifest is is not known/.test(l); }) &&
      fs.readFileSync(path.join(dir5, 'private', 'trade-cargo.json'), 'utf8') === keep5['trade-cargo.json']);
  yes('W9 and the trade carts say so, with their manifest left as it was (#3158)',
      u1.logged.some(function (l) { return /^\[carts\] server-settings\.json could not be read \(.+\), so where the carts' register is is not known/.test(l); }) &&
      fs.readFileSync(path.join(dir5, 'private', 'trade-carts.json'), 'utf8') === keep5['trade-carts.json']);

  // The server's folder is its working folder, as start() runs the blocks.
  const inDir = function (d, f) { const was = process.cwd(); process.chdir(d); try { return f(); } finally { process.chdir(was); } };
  // ============================================================ S: the saves, here (#9567)
  // A list Delete-Person.ps1 wrote, its saves not done: the registers go as
  // the blocks load, then at the end of the start the gamemode lets go of the
  // characters themselves (until #9567 server-log.js deleted their records
  // before the engine started).
  const sMade = function (name, online) {
    const d = path.join(scratch, name);
    registers(d);
    const SW = worlds[d];
    SW.props[A1] = { profileId: JSON.stringify(P1), thornswoodPurse: JSON.stringify(true) };
    SW.props[A2] = { profileId: JSON.stringify(P2) };
    const seen = { gone: [], deleted: [], purses: [], roster: [], takes: [], online: online };
    const before = function (b) {
      b.mp.getActorsByProfileId = function (pid) {
        return Object.keys(SW.props).map(Number).filter(function (id) { const f = SW.props[id]; return f && f.profileId && JSON.parse(f.profileId) === pid; });
      };
      const get = b.mp.get;
      b.mp.get = function (id, key) { return id === 0 && key === 'onlinePlayers' ? seen.online.slice() : get(id, key); };
      b.mp.callPapyrusFunction = function (kind, cls, fn, self) { if (cls === 'ObjectReference' && fn === 'Delete') { seen.deleted.push(self.desc); } return null; };
      b.mp.destroyActor = function (id) { seen.gone.push(id); delete SW.props[id]; };
      b.__thornswoodSpoils = { PURSE_PROPERTY: 'thornswoodPurse', purseGone: function (pids) { seen.purses.push.apply(seen.purses, pids); return true; } };
      b.__thornswoodRosterForget = function (pid) { seen.roster.push(pid); return true; };
      b.__thornswoodTakeLimit = { forget: function (pid) { seen.takes.push(pid); return true; } };
    };
    return { dir: d, world: SW, seen: seen, before: before };
  };
  const s4 = sMade('saves-here', []);
  fs.writeFileSync(path.join(s4.dir, 'private', 'deleted-characters.json'), JSON.stringify({ profiles: [P1, P2], actors: [A1, A2] }));
  const s1 = start(s4.dir, { before: s4.before });
  yes('S1 with the saves not done, every part is let go at this start, the saves last, and the list is gone',
      s1.logged.some(function (l) { return l === 'release: saves: 2 character form(s) deleted and taken out of the world'; }) &&
      /every part is done, and the list is gone/.test(s1.logged.filter(function (l) { return /^release: /.test(l); }).pop() || '') &&
      !fs.existsSync(path.join(s4.dir, 'private', 'deleted-characters.taken.json')));
  yes('S2 their records are marked deleted and the characters taken out of the world, roster rows, take counts first, without keeping a purse mark',
      JSON.stringify(s4.seen.deleted) === JSON.stringify([A1.toString(16) + ':Skyrim.esm', A2.toString(16) + ':Skyrim.esm']) &&
      JSON.stringify(s4.seen.gone) === JSON.stringify([A1, A2]) &&
      JSON.stringify(s4.seen.roster) === JSON.stringify([P1, P2]) && JSON.stringify(s4.seen.takes) === JSON.stringify([P1, P2]) &&
      s4.seen.purses.length === 0);
  // A list written while the server runs is let go on the next live turn,
  // and waits while one of its characters is in the world.
  const s5 = sMade('saves-live', [A2]);
  fs.unlinkSync(path.join(s5.dir, 'private', 'deleted-characters.json'));
  const s5run = start(s5.dir, { before: s5.before });
  fs.writeFileSync(path.join(s5.dir, 'private', 'deleted-characters.json'), JSON.stringify({ profiles: [P1, P2], actors: [A1, A2] }));
  inDir(s5.dir, function () { s5run.box.__thornswoodReleaseList(); });
  inDir(s5.dir, function () { s5run.box.__thornswoodReleaseList(); });
  const s5wait = s5run.logged.filter(function (l) { return /a character on the list is in the world/.test(l); }).length;
  yes('S3 a list written while the server runs waits while one of its characters is in the world, said once',
      s5wait === 1 && !!j(s5.dir, 'farm-claims.json').claims[P1] && !!s5.world.props[A1]);
  s5.seen.online = [];
  inDir(s5.dir, function () { s5run.box.__thornswoodReleaseList(); });
  yes('S4 and is let go on the first turn after they leave: registers, then the characters, and the list is gone',
      !j(s5.dir, 'farm-claims.json').claims[P1] && !s5.world.props[A1] && !s5.world.props[A2] &&
      !fs.existsSync(path.join(s5.dir, 'private', 'deleted-characters.json')) &&
      !fs.existsSync(path.join(s5.dir, 'private', 'deleted-characters.taken.json')));
  const s5lines = s5run.logged.filter(function (l) { return /^release: /.test(l); }).length;
  fs.writeFileSync(path.join(s5.dir, 'private', 'deleted-characters.json'), JSON.stringify({ profiles: [P1], actors: [] }));
  inDir(s5.dir, function () { s5run.box.__thornswoodReleaseList(); });
  yes('S5 a later list is taken on the turn after it lands, and finds nothing left of them',
      !fs.existsSync(path.join(s5.dir, 'private', 'deleted-characters.json')) &&
      !fs.existsSync(path.join(s5.dir, 'private', 'deleted-characters.taken.json')) &&
      s5run.logged.filter(function (l) { return /^release: /.test(l); }).length > s5lines);
  // ============================================================ C: characters only (#2668)
  // Reset-Character.ps1 and Wipe-Saves.ps1 name the characters they throw
  // away by form id and never a profile, which keeps its id and what it holds.
  // The door knows no roles here, so rolesRead ends nothing and only the list
  // is measured (as W5).
  const quiet = { before: function (b) { b.__thornswoodRolesKnown = function () { return false; }; } };
  function charactersOnly(name, list) {
    const d = path.join(scratch, name);
    registers(d);
    fs.writeFileSync(path.join(d, 'private', 'deleted-characters.json'), JSON.stringify(list));
    const k = {};
    for (const f of fs.readdirSync(path.join(d, 'private'))) { k[f] = fs.readFileSync(path.join(d, 'private', f), 'utf8'); }
    const r = start(d, quiet);
    const changed = Object.keys(k).filter(function (f) {
      if (f === 'deleted-characters.json' || /^dungeon-rewards-ledger\./.test(f)) { return false; }
      return !fs.existsSync(path.join(d, 'private', f)) || fs.readFileSync(path.join(d, 'private', f), 'utf8') !== k[f];
    }).sort();
    return { dir: d, run: r, keep: k, changed: changed, lines: r.logged.filter(function (l) { return /^release: /.test(l); }) };
  }
  // As Release-List.ps1 writes it: naming no profile, it has 'saves' done.
  const c = charactersOnly('characters-only', { profiles: [], actors: [A1, A2], done: { saves: NOW } });
  yes('C1 the list of characters only is read and every part runs (' + c.lines.length + ' lines)',
      /a list of 0 profile\(s\) and 2 character\(s\) to let go$/.test(c.lines[0] || '') &&
      /every part is done, and the list is gone/.test(c.lines[c.lines.length - 1] || '') &&
      !fs.existsSync(path.join(c.dir, 'private', 'deleted-characters.json')) &&
      !fs.existsSync(path.join(c.dir, 'private', 'deleted-characters.taken.json')));
  yes('C2 only the rolls, the merchant ledger, the trade ships\' and carts\' manifests, the stall book and the drop box are written (' + c.changed.join(', ') + ')',
      JSON.stringify(c.changed) === JSON.stringify(['embassy.json', 'market-stalls.json', 'merchant-ledger.json', 'property.json', 'trade-cargo.json', 'trade-carts.json']));
  // A stall is kept by the character who claimed it (#3160): it ends, and its
  // sword goes into Riften's drop box for the person, whose profile stays.
  const cp = j(c.dir, 'property.json'), cpWas = JSON.parse(c.keep['property.json']);
  const crb = cp.dropbox.riften;
  yes('C9 the character\'s stall ends, and its sword is in Riften\'s drop box for the person, under their profile',
      !j(c.dir, 'market-stalls.json').state.stalls['riften-cc524'] && !!crb && crb.items.length === 1 && crb.items[0].by === P1 &&
      crb.items[0].baseId === 0x12eb7);
  delete cp.dropbox.riften;
  // Writing the register fills in its defaults (a claim's locked, Raven Rock's
  // board), so what a person holds is compared, not the bytes.
  const holdings = function (q) {
    return JSON.stringify([Object.keys(q.claims).sort().map(function (k) { return [k, q.claims[k].by, q.claims[k].master || null, q.claims[k].rent || null]; }),
                           q.notices, q.funds, q.dropbox]);
  };
  yes('C10 and nothing else a person holds in property.json moves: claims, keys, rent, posts, the other drop boxes and the funds',
      holdings(cp) === holdings(cpWas));
  const profileHeld = ['law.json', 'beds.json', 'farm-claims.json', 'books.json', 'last-left.json'];
  yes('C3 nothing else a profile holds is touched: offices, beds, the farm, books and when they last left, byte for byte',
      profileHeld.every(function (f) { return fs.readFileSync(path.join(c.dir, 'private', f), 'utf8') === c.keep[f]; }));
  yes('C4 the parts that keep those say they found nothing of the characters\', and so does the social block, which keeps profiles only',
      ['farms', 'property', 'books', 'social'].every(function (p) { return c.lines.indexOf('release: ' + p + ': nothing of theirs') >= 0; }));
  const cr = j(c.dir, 'embassy.json');
  yes('C5 an embassy row with no profile goes by its form id; a row a profile holds stays, though its character is named',
      cr.embassy.length === 1 && cr.embassy[0].actor === AY &&
      cr.remnant.length === 2 && cr.remnant.some(function (r) { return r.actor === A2 && r.profile === P2; }));
  const cd = j(c.dir, 'dungeon-rewards-ledger.json');
  yes('C6 the chest the character opened keeps its reservation with the character off it, and the record verifies',
      cd.entries['1a2b3:Skyrim.esm'].actor === 0 && cd.entries['1a2b4:Skyrim.esm'].actor === AY && cd.sha256 === checksum(cd));
  const cm = j(c.dir, 'merchant-ledger.json'), cm9 = cm.entries['9:Skyrim.esm'];
  yes('C7 the characters\' supply waits go by form id, the trade waiting on one is cleared, somebody else\'s stay',
      JSON.stringify(Object.keys(cm9.supply)) === JSON.stringify([MKEY_Y]) && cm9.pending === null &&
      JSON.stringify(cm.entries['8:Skyrim.esm']) === JSON.stringify(JSON.parse(c.keep['merchant-ledger.json']).entries['8:Skyrim.esm']) &&
      cm.sha256 === checksum(cm));
  const cc = j(c.dir, 'trade-cargo.json').cargo.holds['ship-1'];
  yes('C8 the listed characters come off the manifest, and another character on a listed character\'s profile stays',
      cc.lines['1'].by === null && cc.lines['2'].for === null && cc.outs[0].who === null &&
      !!cc.lines['3'].by && cc.lines['3'].by.actor === A3 && cc.lines['3'].by.profile === P1);

  // ============================================================ X: a wipe's list (#2668)
  const x = charactersOnly('wipe-list', { profiles: [], actors: [A1],
    done: { saves: NOW, farms: NOW, property: NOW, embassy: NOW, dungeon: NOW, cargo: NOW, stalls: NOW, carts: NOW, books: NOW, office: NOW, courts: NOW, college: NOW, contracts: NOW, furniture: NOW } });
  // Wipe-Saves.ps1 leaves restraints undone (#6845): its part runs and, with
  // no freeze or silence of the character's, writes nothing.
  // The social block's records are on the characters, in the world the wipe
  // set aside, so it is not marked done: it runs and finds nothing (#7835).
  // The gifts waiting on the Council are by profile, and a wipe keeps them
  // (#10493): its part runs and, with no profile on the list, finds nothing.
  yes('X1 only the social, restraints\', gifts\', events, event yes, event prayers, event lich and merchants\' parts run, and then the list is gone (' + x.lines.join(' / ') + ')',
      x.lines.length === 10 && x.lines[1] === 'release: social: nothing of theirs' && x.lines[2] === 'release: restraints: nothing of theirs' &&
      x.lines[3] === 'release: gifts: nothing of theirs' &&
      x.lines[4] === 'release: events: nothing of theirs' && x.lines[5] === 'release: event yes: nothing of theirs' &&
      x.lines[6] === 'release: event prayers: nothing of theirs' && x.lines[7] === 'release: event lich: nothing of theirs' &&
      /^release: merchants: /.test(x.lines[8]) && /the list is gone/.test(x.lines[9]) &&
      !fs.existsSync(path.join(x.dir, 'private', 'deleted-characters.json')) &&
      !fs.existsSync(path.join(x.dir, 'private', 'deleted-characters.taken.json')));
  yes('X2 only the merchant ledger is written (' + x.changed.join(', ') + ')', JSON.stringify(x.changed) === JSON.stringify(['merchant-ledger.json']));
  const xm9 = j(x.dir, 'merchant-ledger.json').entries['9:Skyrim.esm'];
  yes('X3 the wiped character\'s supply wait and waiting trade go; another character\'s stays',
      xm9.pending === null && !(MKEY_1 in xm9.supply) && (MKEY_2 in xm9.supply) && (MKEY_Y in xm9.supply));

  // ============================================================ N: a delete at the character choice, at once (#9567)
  /*
    No list on disk: the server started long ago, every block is running,
    and the site hands over P1 on the live turn. P1's character A1 is in the
    world, offline, with a starting purse; P2's A2 is in the world and its
    person is in it now.
  */
  const n = path.join(scratch, 'at-once');
  registers(n);
  fs.unlinkSync(path.join(n, 'private', 'deleted-characters.json'));
  const NW = worlds[n];
  NW.props[A1] = { profileId: JSON.stringify(P1), thornswoodPurse: JSON.stringify(true) };
  NW.props[A2] = { profileId: JSON.stringify(P2) };
  const nGone = [], nDeleted = [], nPurses = [], nRoster = [], nTakes = [];
  let nOnline = [A2];
  const nRun = start(n, { before: function (b) {
    b.mp.getActorsByProfileId = function (pid) {
      return Object.keys(NW.props).map(Number).filter(function (id) { const f = NW.props[id]; return f && f.profileId && JSON.parse(f.profileId) === pid; });
    };
    const get = b.mp.get;
    b.mp.get = function (id, key) { return id === 0 && key === 'onlinePlayers' ? nOnline.slice() : get(id, key); };
    b.mp.callPapyrusFunction = function (kind, cls, fn, self) { if (cls === 'ObjectReference' && fn === 'Delete') { nDeleted.push(self.desc); } return null; };
    b.mp.destroyActor = function (id) { nGone.push(id); delete NW.props[id]; };
    b.__thornswoodSpoils = { PURSE_PROPERTY: 'thornswoodPurse', purseGone: function (pids) { nPurses.push.apply(nPurses, pids); return true; } };
    b.__thornswoodRosterForget = function (pid) { nRoster.push(pid); return true; };
    b.__thornswoodTakeLimit = { forget: function (pid) { nTakes.push(pid); return true; } };
  } });
  yes('N0 with no list, nothing is let go as the server starts',
      !nRun.logged.some(function (l) { return /^release: (farms|property|social): /.test(l); }) && !!j(n, 'farm-claims.json').claims[P1]);
  const nFirst = inDir(n, function () { return nRun.box.__thornswoodReleaseNow([P1, P2]); });
  yes('N1 the character nobody is in is let go at once, and the one somebody is in the world as is not (' + JSON.stringify(nFirst) + ')',
      JSON.stringify(nFirst) === JSON.stringify([P1]));
  yes('N2 its farm claim and seed and its building are let go in the running world, on disk, somebody else\'s stay',
      !j(n, 'farm-claims.json').claims[P1] && !j(n, 'farm-claims.json').seeded[P1] && !!j(n, 'farm-claims.json').claims[PY] &&
      !j(n, 'property.json').claims['b1:Skyrim.esm'] && !!j(n, 'property.json').claims['b3:Skyrim.esm']);
  yes('N3 its friends and mutes on other characters go, P2\'s stay',
      !(P1 in JSON.parse(NW.props[AY].thornswoodSocial).friends) && (P2 in JSON.parse(NW.props[AY].thornswoodSocial).muted));
  const nBook = j(n, 'staff-restraints.json');
  yes('N4 its freeze is let go, and P2\'s silence stays while P2 is in the world', !nBook.frozen[P1] && !!nBook.silenced[P2]);
  yes('N5 the book it owned is disbanded, and when it last left is forgotten',
      !j(n, 'books.json').books.some(function (b) { return b.id === 'b1'; }) && !(P1 in j(n, 'last-left.json')));
  yes('N6 its roster row and take counts go, and no purse mark is kept',
      JSON.stringify(nRoster) === JSON.stringify([P1]) && JSON.stringify(nTakes) === JSON.stringify([P1]) && nPurses.length === 0);
  yes('N7 the character itself is marked deleted for the next load and taken out of the world',
      JSON.stringify(nDeleted) === JSON.stringify([A1.toString(16) + ':Skyrim.esm']) &&
      JSON.stringify(nGone) === JSON.stringify([A1]) && !NW.props[A1] && !!NW.props[A2]);
  const nWait = nRun.logged.filter(function (l) { return /is in the world, so it is let go once they leave/.test(l); }).length;
  inDir(n, function () { return nRun.box.__thornswoodReleaseNow([P2]); });
  yes('N8 the one somebody is in is said once, not on every turn',
      nWait === 1 && nRun.logged.filter(function (l) { return /is in the world, so it is let go once they leave/.test(l); }).length === 1);
  nOnline = [];
  const nSecond = inDir(n, function () { return nRun.box.__thornswoodReleaseNow([P2]); });
  yes('N9 once they leave, it is let go on the next turn',
      JSON.stringify(nSecond) === JSON.stringify([P2]) && !NW.props[A2] && !j(n, 'staff-restraints.json').silenced[P2]);
  yes('N10 the log says counts and nothing else: no profile, form id or name',
      !nRun.logged.filter(function (l) { return /deleted character/.test(l); }).some(function (l) {
        return l.indexOf(String(P1)) >= 0 || l.indexOf(String(P2)) >= 0 || /a0[12]/.test(l) || /Mine/.test(l);
      }));
  // A part whose block is not running leaves the profile waiting, said once,
  // and only that part runs on a later turn.
  const m = path.join(scratch, 'at-once-missing');
  registers(m);
  fs.unlinkSync(path.join(m, 'private', 'deleted-characters.json'));
  let mRoster = false;
  const mRun = start(m, { before: function (b) {
    b.mp.getActorsByProfileId = function () { return []; };
    b.__thornswoodSpoils = { PURSE_PROPERTY: 'thornswoodPurse', purseGone: function () { return true; } };
    b.__thornswoodTakeLimit = { forget: function () { return true; } };
  } });
  const mFirst = inDir(m, function () { return mRun.box.__thornswoodReleaseNow([P1]); });
  yes('N11 with the roster not running, the delete waits and says on what', mFirst.length === 0 &&
      mRun.logged.some(function (l) { return /a deleted character waits on the roster$/.test(l); }) && !j(m, 'farm-claims.json').claims[P1]);
  const farmWrites = fs.statSync(path.join(m, 'private', 'farm-claims.json')).mtimeMs;
  mRun.box.__thornswoodRosterForget = function () { mRoster = true; return true; };
  const mSecond = inDir(m, function () { return mRun.box.__thornswoodReleaseNow([P1]); });
  yes('N12 and once it is, the delete finishes, the parts already done not run again',
      JSON.stringify(mSecond) === JSON.stringify([P1]) && mRoster && fs.statSync(path.join(m, 'private', 'farm-claims.json')).mtimeMs === farmWrites);
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
done();
}
