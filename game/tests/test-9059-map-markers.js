// test-9059-map-markers.js
//
// #9059. Found map markers are kept across logins:
//
//   * The cause: every spawn starts from a throwaway save, and Skyrim keeps
//     which map markers were found on the save, so the map forgot them at
//     every login.
//   * The front plugin hears the game's locationDiscovery event, takes the
//     marker reference the engine names (markerRefId), and sends /mapfound
//     with its desc. The server keeps it on the character only when it is a
//     map marker in its load order (a REFR with XMRK) and the character
//     stands in its world within FOUND_REACH of it now.
//   * At arrival the owner's game is shown every kept marker, once per stamp,
//     through AddToMap.
//
// This runs the real map markers block out of game/gamemode.js over a fake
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

const BLOCK = slice(gm, '// ==== thornswood map markers ====', '// ==== end thornswood map markers ====');
const helpers = ['function clientIdOfDesc() {', 'function clientFormOfDesc() {'].map(function (head) {
  return slice(gm, head, '\n}\n');
});
yes('the map markers block and the client form helpers are in the gamemode', !!BLOCK && helpers.every(Boolean));
if (!BLOCK || !helpers.every(Boolean)) { done(); } else {

// ------------------------------------------------------- a fake load order --
function float32(v) { const b = Buffer.alloc(4); b.writeFloatLE(v, 0); return Array.from(b); }
function refr(x, y, z, marker) {
  const fields = [{ type: 'NAME', data: [0x10, 0, 0, 0] }];
  if (marker) { fields.push({ type: 'XMRK', data: [] }); }
  fields.push({ type: 'DATA', data: float32(x).concat(float32(y), float32(z), float32(0), float32(0), float32(0)) });
  return { type: 'REFR', editorId: '', fields: fields };
}
const WHITERUN = 0x16e2a;     // a map marker
const RIVERWOOD = 0x16e2b;    // another, far from Whiterun
const CHAIR = 0x5000;         // a reference that is no map marker
const RECORDS = {};
const TAMRIEL = '3c:Skyrim.esm';
const SOLSTHEIM = '800:Dragonborn.esm';
const INTERIOR = 'abc:Skyrim.esm';
RECORDS[WHITERUN] = { ...refr(20000, -10000, -2000, true), parentCellOrWorldId: 0x3c };
RECORDS[RIVERWOOD] = { ...refr(-60000, -80000, 1000, true), parentCellOrWorldId: 0x3c };
RECORDS[CHAIR] = refr(20010, -10010, -2000, false);

const PERSON = 0xff000a01, NPC = 0xff000a02;
function descOf(n) { return n >= 0xff000000 ? (n - 0xff000000).toString(16) : n.toString(16) + ':Skyrim.esm'; }
function idOf(d) {
  d = String(d);
  if (d.indexOf(':') === -1) { return 0xff000000 + parseInt(d, 16); }
  if (d === SOLSTHEIM) { return 0x04000800; }
  return d.split(':')[1] === 'Skyrim.esm' ? parseInt(d.split(':')[0], 16) : 0;
}

function server(store, where) {
  const logs = [], made = {};
  const mp = standInEngine({
    makeProperty: function (name, info) { made[name] = info; },
    get: function (id, prop) {
      if (prop === 'profileId') { return id === NPC ? 0 : 7; }
      if (prop === 'pos') { return where.pos; }
      if (id === PERSON && prop === 'locationalData') {
        return { cellOrWorldDesc: where.cell, pos: where.pos };
      }
      if(id===0x5010&&prop==='locationalData')return {cellOrWorldDesc:'3c:Skyrim.esm',pos:[10,20,30]};
      if(id===0x5010&&prop==='isDisabled')return false;
      if(id===0x5011&&prop==='isDisabled')return true;
      if(id===0x5012&&prop==='locationalData')return {cellOrWorldDesc:'3c:Skyrim.esm',pos:[90,80,70]};
      if(id===0x5012&&prop==='isDisabled')return false;
      const row = store[id] || {};
      return Object.prototype.hasOwnProperty.call(row, prop) ? JSON.parse(row[prop]) : undefined;
    },
    set: function (id, prop, v) {
      if (!made[prop]) { throw new Error("Property '" + prop + "' doesn't exist"); }
      (store[id] = store[id] || {})[prop] = JSON.stringify(v);
    },
    getDescFromId: descOf,
    getIdFromDesc: idOf,
    lookupEspmRecordById: function (id) { return RECORDS[id] ? { record: RECORDS[id] } : {}; }
  });
  const box = { console: { log: function () { logs.push(Array.prototype.join.call(arguments, ' ')); } }, mp: mp,
                Date: Date, Uint8Array: Uint8Array, DataView: DataView,
    DATA:{capitals:{rift:{town:'Riften',pos:[110,20]}}},
    WORLDSPACES:new Set(['3c:Skyrim.esm','800:Dragonborn.esm']),
    BUILDING_NAME:{'abc:Skyrim.esm':'Inn','def:Skyrim.esm':'Burrow','cab:Skyrim.esm':'Wrong door'},
    BUILDING_BY_DOOR:{'5010:Skyrim.esm':'abc:Skyrim.esm','5011:Skyrim.esm':'def:Skyrim.esm','5012:Skyrim.esm':'cab:Skyrim.esm'},
    WAY_OUT:{'5012:Skyrim.esm':1},
    ownWorldOf:function(cell){return cell==='800:Dragonborn.esm'?[{cell:'Harbour',door:[-70,20]}]:undefined;}
  };
  box.globalThis = box;
  vm.runInNewContext(helpers.join('\n') + '\n' + BLOCK, box);
  return { location:box.__thornswoodMapLocation,M: box.__thornswoodMapMarkers, made: made, logs: logs, store: store };
}

const store = {};
const where = { cell: TAMRIEL, pos: [20500, -10300, -2000] };   // by Whiterun's marker
let s = server(store, where);
let map=s.location('abc:Skyrim.esm',[9000,7000,12]);
yes('destination map moves an interior coordinate to its verified exterior entrance',map.world==='3c:Skyrim.esm'&&map.entrance==='Inn'&&map.pos.join(',')==='10,20,30'&&map.landmarks[0].name==='Riften');
map=s.location('800:Dragonborn.esm',[-80,10,3]);
yes('another world keeps its own verified frame and landmarks',map.world==='800:Dragonborn.esm'&&map.name==='Solstheim'&&map.landmarks.length===1&&map.landmarks[0].name==='Harbour');
map=s.location('def:Skyrim.esm',[10,40,99]);
yes('disabled exterior entrance does not project an interior onto a world map',map.interior&&map.pos.join(',')==='10,40,99'&&map.landmarks.length===0);
map=s.location('cab:Skyrim.esm',[12,44,95]);
yes('a way out is never mistaken for an exterior entrance',map.interior&&map.pos.join(',')==='12,44,95');
yes('invalid destination coordinates are refused',s.location('3c:Skyrim.esm',[0,NaN,3])===null);

yes('the block says it is ready', s.logs.some(function (l) { return /\[map markers\] ready/.test(l); }));
yes('the record is the server\'s own: no client reads it',
    s.made.thornswoodMapMarkers && !s.made.thornswoodMapMarkers.isVisibleByOwner && !s.made.thornswoodMapMarkers.isVisibleByNeighbors);
yes('what the map is shown goes to its owner only',
    s.made.thornswoodMapMarkersShow && s.made.thornswoodMapMarkersShow.isVisibleByOwner && !s.made.thornswoodMapMarkersShow.isVisibleByNeighbors);

// ------------------------------------------------------------ what is kept --
const other = { cell: SOLSTHEIM, pos: [20000, -10000, -2000] };
const fresh = server({}, other);
const marker = descOf(WHITERUN);
yes('matching coordinates in Solstheim do not keep a Tamriel marker',
    fresh.M.found(PERSON, marker) === 'wrong world or cell' && !fresh.store[PERSON]);
other.cell = INTERIOR;
yes('matching coordinates indoors do not keep an exterior marker',
    fresh.M.found(PERSON, marker) === 'wrong world or cell' && !fresh.store[PERSON]);
other.cell = undefined;
yes('coordinates without a known location do not keep a marker',
    fresh.M.found(PERSON, marker) === 'nowhere' && !fresh.store[PERSON]);
other.cell = TAMRIEL;
other.pos = where.pos;
yes('the same report keeps the marker when the character is nearby in its own world',
    fresh.M.found(PERSON, marker) === 'kept' && Object.keys(fresh.M.read(PERSON).found).join() === marker);
yes('A1 a map marker the character stands by is kept', s.M.found(PERSON, descOf(WHITERUN)) === 'kept');
yes('A2 and it is on the character', Object.keys(s.M.read(PERSON).found).join() === descOf(WHITERUN));
yes('A3 the same one again is already known, and kept once', s.M.found(PERSON, descOf(WHITERUN)) === 'known' &&
    Object.keys(s.M.read(PERSON).found).length === 1);
yes('A4 a map marker across the map is refused: a typed line cannot fill the map',
    s.M.found(PERSON, descOf(RIVERWOOD)) === 'too far' && !s.M.read(PERSON).found[descOf(RIVERWOOD)]);
yes('A5 and the refusal is logged', s.logs.some(function (l) { return /too far away; not kept/.test(l); }));
yes('A6 a reference that is no map marker is refused, even next to it', s.M.found(PERSON, descOf(CHAIR)) === 'not a map marker');
yes('A7 a desc from no plugin of this load order is refused', s.M.found(PERSON, '16e2a:Elsewhere.esp') === 'not a map marker');
yes('A8 rubbish is refused', s.M.found(PERSON, 'zz') === 'not a map marker' && s.M.found(PERSON, '') === 'not a map marker');
yes('A9 nobody\'s line (an NPC) keeps nothing', s.M.found(NPC, descOf(WHITERUN)) === 'nobody' && !store[NPC]);
s.store[PERSON] = {};
where.pos = [20000 + s.M.FOUND_REACH + 1, -10000, -2000];
yes('A10 one unit past the reach is refused', s.M.found(PERSON, descOf(WHITERUN)) === 'too far');
where.pos = [20000 + s.M.FOUND_REACH, -10000, -2000];
yes('A11 at the reach it is kept', s.M.found(PERSON, descOf(WHITERUN)) === 'kept');

// ------------------------------------------------------------ the arrival --
where.pos = [-60100, -80100, 1000];
s.M.found(PERSON, descOf(RIVERWOOD));
s = server(store, where);   // a restart over the same store
s.M.arrival(PERSON);
const shown = JSON.parse(store[PERSON].thornswoodMapMarkersShow);
yes('B1 after a restart, arrival shows the owner every marker kept',
    shown.at > 0 && shown.show.slice().sort().join() === [descOf(WHITERUN), descOf(RIVERWOOD)].sort().join());
s.M.arrival(NPC);
yes('B2 an NPC is shown nothing', !store[NPC] || !store[NPC].thornswoodMapMarkersShow);

// ------------------------------------------------------- the owner's game --
function fakeGame() {
  const added = [];
  const visible = {};
  visible[RIVERWOOD] = true;   // already on this map
  return {
    added: added,
    sp: {
      Game: { getPlayer: function () { return {}; }, getFormEx: function (id) { return RECORDS[id] ? { id: id } : null; },
              getModByName: function (f) { return f === 'Skyrim.esm' ? 0 : 255; }, getLightModByName: function () { return 0xffff; } },
      ObjectReference: { from: function (f) {
        if (!f) { return null; }
        return { isMapMarkerVisible: function () { return !!visible[f.id]; },
                 addToMap: function (travel) { added.push([f.id, travel]); visible[f.id] = true; } };
      } }
    }
  };
}
const script = s.made.thornswoodMapMarkersShow.updateOwner;
const game = fakeGame();
const state = {};
new Function('ctx', script)({ value: shown, state: state, sp: game.sp });
yes('C1 the script puts each kept marker back on the map, found, and leaves one already shown alone',
    game.added.length === 1 && game.added[0][0] === WHITERUN && game.added[0][1] === true);
new Function('ctx', script)({ value: shown, state: state, sp: game.sp });
yes('C2 it runs once per stamp, though updateOwner runs every frame', game.added.length === 1);
const early = fakeGame();
early.sp.Game.getPlayer = function () { return null; };
const earlyState = {};
new Function('ctx', script)({ value: shown, state: earlyState, sp: early.sp });
yes('C3 before the character is there, nothing is done and the stamp is not kept',
    early.added.length === 0 && earlyState.thornswoodMapMarkersAt === undefined);
const broken = fakeGame();
const said = [];
broken.sp.printConsole = function (line) { said.push(line); };
const from = broken.sp.ObjectReference.from;
broken.sp.ObjectReference.from = function (f) {
  if (f && f.id === WHITERUN) { throw new Error('no such marker'); }
  return from(f);
};
new Function('ctx', script)({ value: { at: 5, show: [descOf(WHITERUN), descOf(RIVERWOOD)] }, state: {}, sp: broken.sp });
yes('C4 a marker the game cannot show is said in its console, and the rest are still shown',
    said.length === 1 && said[0].indexOf(descOf(WHITERUN)) !== -1);

// ------------------------------------------------------------ the wiring --
yes('D1 the block is built into the gamemode', order.parts.indexOf('map-markers.ts') > order.parts.indexOf('alchemy.ts'));
yes('D2 arrival shows the map the markers', /__thornswoodMapMarkers;\s*if \(markers && markers\.arrival\)/.test(gm));
const mapfound = slice(gm, "if (word === '/mapfound') {\n", 'return true;');
yes('D3 /mapfound goes to the block with the character the server found', !!mapfound && /mm\.found\(actorId, /.test(mapfound));
yes('D4 /mapfound is a moment: never held for later', /var MOMENTS = \[[^\]]*'\/mapfound'/.test(gm));
yes('D5 /mapfound is a word this server answers, and nobody types it', /'\/mapfound',/.test(gm) &&
    !/const PLAYER_WORDS = \[[^\]]*'\/mapfound'/.test(gm));
const plugin = slice(front, '// ---------------------------------------------- found map markers (#9059)',
                     '// ---------------------------------------------- end found map markers');
yes('E1 the front plugin hears the game\'s discovery', !!plugin && /sp\.on\('locationDiscovery'/.test(plugin));
yes('E2 and sends the marker the engine names, not the nearest one', !!plugin && /e\.markerRefId/.test(plugin) &&
    !/findClosestReferenceOfType/.test(plugin) && /tellServer\('\/mapfound ' \+ desc\)/.test(plugin));
}
done();
