// test-9059-favourites.js
//
// #9059. Favourites are kept across logins:
//
//   * The cause: every spawn starts from a throwaway save, and Skyrim keeps
//     which items, spells and shouts are favourites on the save, so the
//     Favorites menu came up empty at every login.
//   * The front plugin reads the game's favourites (getFavorites, fork) as
//     the Inventory, Magic or Favorites menu opens and closes, and sends what
//     changed as /favs. The server keeps a "+" only for an item the pack it
//     keeps holds, or a spell or shout of its load order, and drops one on
//     "-".
//   * At arrival an item favourite whose item has left the pack is dropped,
//     and the owner's game is shown the rest under a new stamp; its script
//     marks each one as soon as the game takes it (setFavorited), never while
//     one of those menus is open.
//
// This runs the real favourites block out of game/gamemode.js over a fake
// mp that keeps properties as JSON the way the server does. A second block
// over the same store is a restart.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const CR = String.fromCharCode(13);
function read(p) { return fs.readFileSync(path.join(REPO_DIR, p), 'utf8').split(CR).join(''); }
const gm = read('game/gamemode.js');
const front = read('game/plugins/thornswood-front.js');
const voice = read('voice/voice-server.js');
const order = JSON.parse(read('game/gamemode/order.json'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}
function slice(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) { return null; }
  const b = src.indexOf(end, a + start.length);
  return b < 0 ? null : src.slice(a, b + end.length);
}

const BLOCK = slice(gm, '// ==== thornswood favourites ====', '// ==== end thornswood favourites ====');
const helpers = ['function clientIdOfDesc() {', 'function clientFormOfDesc() {'].map(function (head) {
  return slice(gm, head, '\n}\n');
});
yes('the favourites block and the client form helpers are in the gamemode', !!BLOCK && helpers.every(Boolean));
if (!BLOCK || !helpers.every(Boolean)) { done(); } else {

// ------------------------------------------------------- a fake load order --
const SWORD = 0x12eb7;        // an iron sword, a WEAP
const POTION = 0x3eade;       // a potion, an ALCH
const FLAMES = 0x12fcd;       // a spell, a SPEL
const UNRELENTING = 0x13e07;  // a shout, a SHOU
const CHAIR = 0x5000;         // no item, spell or shout: a REFR
const TYPES = {};
TYPES[SWORD] = 'WEAP'; TYPES[POTION] = 'ALCH'; TYPES[FLAMES] = 'SPEL'; TYPES[UNRELENTING] = 'SHOU'; TYPES[CHAIR] = 'REFR';
// A plugin whose name has a space, by its own desc.
const LAMP = 0xfe000812;
TYPES[LAMP] = 'MISC';

const PERSON = 0xff000a01, NPC = 0xff000a02;
function descOf(n) {
  if (n === LAMP) { return '812:Thornswood Light.esl'; }
  return n >= 0xff000000 ? (n - 0xff000000).toString(16) : n.toString(16) + ':Skyrim.esm';
}
function idOf(d) {
  d = String(d);
  if (d === '812:Thornswood Light.esl') { return LAMP; }
  if (d.indexOf(':') === -1) { return 0xff000000 + parseInt(d, 16); }
  return d.split(':')[1] === 'Skyrim.esm' ? parseInt(d.split(':')[0], 16) || 0 : 0;
}
const enc = function (n) { return encodeURIComponent(descOf(n)); };

function server(store, pack) {
  const logs = [], made = {};
  const mp = standInEngine({
    makeProperty: function (name, info) { made[name] = info; },
    get: function (id, prop) {
      if (prop === 'profileId') { return id === NPC ? 0 : 7; }
      if (prop === 'inventory') { return { entries: pack.entries }; }
      const row = store[id] || {};
      return Object.prototype.hasOwnProperty.call(row, prop) ? JSON.parse(row[prop]) : undefined;
    },
    set: function (id, prop, v) {
      if (!made[prop]) { throw new Error("Property '" + prop + "' doesn't exist"); }
      (store[id] = store[id] || {})[prop] = JSON.stringify(v);
    },
    getDescFromId: descOf,
    getIdFromDesc: idOf,
    lookupEspmRecordById: function (id) { return TYPES[id] ? { record: { type: TYPES[id], fields: [] } } : {}; }
  });
  const box = { console: { log: function () { logs.push(Array.prototype.join.call(arguments, ' ')); } }, mp: mp,
                Date: Date, decodeURIComponent: decodeURIComponent };
  box.globalThis = box;
  vm.runInNewContext(helpers.join('\n') + '\n' + BLOCK, box);
  return { F: box.__thornswoodFavourites, made: made, logs: logs, store: store };
}

const store = {};
const pack = { entries: [{ baseId: SWORD, count: 1 }, { baseId: LAMP, count: 2 }, { baseId: POTION, count: 0 }] };
let s = server(store, pack);
yes('the block says it is ready', s.logs.some(function (l) { return /\[favourites\] ready/.test(l); }));
yes('the record is the server\'s own: no client reads it',
    s.made.thornswoodFavorites && !s.made.thornswoodFavorites.isVisibleByOwner && !s.made.thornswoodFavorites.isVisibleByNeighbors);
yes('what the game is shown goes to its owner only',
    s.made.thornswoodFavoritesShow && s.made.thornswoodFavoritesShow.isVisibleByOwner && !s.made.thornswoodFavoritesShow.isVisibleByNeighbors);

// ------------------------------------------------------------ what is kept --
let said = s.F.changed(PERSON, ['+' + enc(SWORD), '+' + enc(FLAMES), '+' + enc(UNRELENTING), '+' + enc(LAMP)]);
yes('A1 an item in the pack, a spell, a shout and an item of a plugin with a space in its name are kept',
    said[descOf(SWORD)] === 'kept' && said[descOf(FLAMES)] === 'kept' && said[descOf(UNRELENTING)] === 'kept' &&
    said[descOf(LAMP)] === 'kept' && Object.keys(s.F.read(PERSON).favs).length === 4);
said = s.F.changed(PERSON, ['+' + enc(SWORD)]);
yes('A2 the same one again is already known, and kept once', said[descOf(SWORD)] === 'known' &&
    Object.keys(s.F.read(PERSON).favs).length === 4);
said = s.F.changed(PERSON, ['+' + enc(POTION)]);
yes('A3 an item the pack does not hold (none of it left) is refused: a typed line cannot mark it',
    said[descOf(POTION)] === 'not held' && !s.F.read(PERSON).favs[descOf(POTION)]);
yes('A4 and the refusal is logged', s.logs.some(function (l) { return /its pack does not hold it; not kept/.test(l); }));
said = s.F.changed(PERSON, ['+' + enc(CHAIR)]);
yes('A5 a form that is no item, spell or shout and not in the pack is refused', said[descOf(CHAIR)] === 'not held');
said = s.F.changed(PERSON, ['+' + encodeURIComponent('12eb7:Elsewhere.esp'), '+zz', '+%E0%A4%A', 'sword', '']);
yes('A6 a desc from no plugin of this load order, rubbish and a word with no sign keep nothing',
    said['12eb7:Elsewhere.esp'] === 'not a form here' && said.zz === 'not a form here' &&
    said['+%E0%A4%A'] === 'not a form here' && Object.keys(s.F.read(PERSON).favs).length === 4);
said = s.F.changed(PERSON, ['-' + enc(FLAMES), '-' + enc(POTION)]);
yes('A7 "-" drops a kept one, and says when there was none',
    said[descOf(FLAMES)] === 'dropped' && said[descOf(POTION)] === 'not kept' && !s.F.read(PERSON).favs[descOf(FLAMES)]);
yes('A8 nobody\'s line (an NPC) keeps nothing', Object.keys(s.F.changed(NPC, ['+' + enc(SWORD)])).length === 0 && !store[NPC]);

// ------------------------------------------------------------ the arrival --
pack.entries = [{ baseId: LAMP, count: 2 }];   // the sword has left the pack
s = server(store, pack);   // a restart over the same store
s.F.arrival(PERSON);
const shown = JSON.parse(store[PERSON].thornswoodFavoritesShow);
yes('B1 after a restart, arrival shows the owner every favourite kept, a shout and a held item',
    shown.at > 0 && shown.favs.slice().sort().join() === [descOf(UNRELENTING), descOf(LAMP)].sort().join());
yes('B2 an item favourite whose item left the pack is dropped, as the game drops it',
    !s.F.read(PERSON).favs[descOf(SWORD)] && !!s.F.read(PERSON).favs[descOf(UNRELENTING)]);
s.F.arrival(NPC);
yes('B3 an NPC is shown nothing', !store[NPC] || !store[NPC].thornswoodFavoritesShow);

// ------------------------------------------------------- the owner's game --
function fakeGame(takes) {
  const marked = [];
  const open = {};
  return {
    marked: marked, open: open, takes: takes,
    sp: {
      Game: { getPlayer: function () { return {}; },
              getFormEx: function (id) { return TYPES[id] ? { getFormID: function () { return id; } } : null; },
              getModByName: function (f) { return f === 'Skyrim.esm' ? 0 : 255; },
              getLightModByName: function (f) { return f === 'Thornswood Light.esl' ? 0 : 0xffff; } },
      Ui: { isMenuOpen: function (m) { return !!open[m]; } },
      setFavorited: function (id, on) { if (!takes[id]) { return false; } marked.push([id, on]); return true; },
      printConsole: function () {}
    }
  };
}
const script = s.made.thornswoodFavoritesShow.updateOwner;
const run = function (game, state, value) { new Function('ctx', script)({ value: value, state: state, sp: game.sp }); };
const takes = {};
takes[UNRELENTING] = true;   // known; the lamp is not in the game's pack yet
const game = fakeGame(takes);
const state = {};
run(game, state, shown);
yes('C1 the script marks what the game takes now, a known shout, and keeps the item its pack lacks for later',
    game.marked.length === 1 && game.marked[0][0] === UNRELENTING && game.marked[0][1] === true &&
    state.thornswoodFavoritesLeft.join() === descOf(LAMP));
run(game, state, shown);
yes('C2 a frame later the shout is not marked again, and the item is still waiting', game.marked.length === 1 &&
    state.thornswoodFavoritesLeft.length === 1);
game.open.InventoryMenu = true;
takes[LAMP] = true;   // the pack has it now
run(game, state, shown);
yes('C3 nothing is marked while the inventory is open, so a change there is the person\'s', game.marked.length === 1);
game.open.InventoryMenu = false;
run(game, state, shown);
yes('C4 once it is shut, the item the pack now holds is marked, by its id in this game', game.marked.length === 2 &&
    (game.marked[1][0] >>> 0) === (LAMP >>> 0) && state.thornswoodFavoritesLeft.length === 0);
run(game, state, shown);
yes('C5 and with nothing left the script does nothing more for that stamp', game.marked.length === 2);
const old = fakeGame(takes);
delete old.sp.setFavorited;
const oldState = {};
run(old, oldState, shown);
yes('C6 a game without the engine call does nothing and keeps no stamp', oldState.thornswoodFavoritesAt === undefined);
const early = fakeGame(takes);
early.sp.Game.getPlayer = function () { return null; };
const earlyState = {};
run(early, earlyState, shown);
yes('C7 before the character is there, nothing is done and the stamp is not kept',
    early.marked.length === 0 && earlyState.thornswoodFavoritesAt === undefined);

// ------------------------------------------------------------ the wiring --
yes('D1 the block is built into the gamemode', order.parts.indexOf('favourites.ts') > order.parts.indexOf('map-markers.ts'));
yes('D2 arrival gives the game its favourites', /__thornswoodFavourites;\s*if \(favourites && favourites\.arrival\)/.test(gm));
const favs = slice(gm, "if (word === '/favs') {\n", 'return true;');
yes('D3 /favs goes to the block with the character the server found', !!favs && /fv\.changed\(actorId, parts\.slice\(1\)\)/.test(favs));
yes('D4 /favs is a word this server answers, and nobody types it', /'\/favs',/.test(gm) &&
    !/const PLAYER_WORDS = \[[^\]]*'\/favs'/.test(gm));
const plugin = slice(front, '----------------------------------------------------- favourites (#9059)',
                     '// ----------------------------------------------------- end favourites');
yes('E1 the front plugin reads the game\'s favourites as one of the three menus opens and closes',
    !!plugin && /sp\.on\('menuOpen'/.test(plugin) && /sp\.on\('menuClose'/.test(plugin) && /sp\.getFavorites\(\)/.test(plugin) &&
    /'InventoryMenu', 'MagicMenu', 'FavoritesMenu'/.test(plugin));
yes('E2 and sends what changed, each desc URI encoded', !!plugin && /'\+' \+ encodeURIComponent\(d\)/.test(plugin) &&
    /'-' \+ encodeURIComponent\(d\)/.test(plugin) && /tellServer\(favsLine\)/.test(plugin));
const charsAt = /const COMMAND_CHARS = (\d+);/.exec(voice);
const lineAt = !!plugin && /const FAVS_LINE = (\d+);/.exec(plugin);
yes('E3 in lines under what the voice service keeps of a command', !!charsAt && !!lineAt && Number(lineAt[1]) < Number(charsAt[1]));
}
done();
