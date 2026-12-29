// test-2679-furniture.js
//
// Furniture a holder sets down, moves and picks up in a held building
// (#2679, split from #507). The design is on the issue (comment 6246616411).
//
// What this holds:
//   - the catalog, game/data/furniture.json, is staff data with every number
//     in it; each category has a bench, a maker, a rank and what it takes, and
//     each row an item and a recipe whose form ids are their editor ids' own
//     (content-ids.json holds the first fifteen's);
//   - the content records and the recipes exist for every row that is on, at
//     its category's bench, owned by its maker at its rank (its own rank,
//     where it names one: the Joiner's furniture climbs by size and finish);
//   - the furniture block's core, driven with a pretend world: who may
//     arrange (the holder and whoever they put on the list, #9255; not the
//     deed, not a key, not a stranger, and to them there is no panel at all),
//     the cap, placing in front of you and facing you, moving, turning,
//     picking up (a chest empty, or into the pack with what it holds by
//     somebody its lock opens for), the register naming nobody, standing
//     pieces again at start, and the pieces staying with the building when a
//     claim lapses;
//   - staff in a home that is not theirs: every change proved and in the log;
//   - nothing is typed: /furniture is registered, dispatched and not in
//     PLAYER_WORDS, and the plugin's keys, lines and panel send it;
//   - a bedroll on the road (#8129): laid out of doors outside the towns
//     (the TOWN_CELLS table), never in a town and never another piece; its
//     owner's to move and pick up, staff's to pick up with a proved press
//     written in the staff log, nobody else's; gone at a server's start and
//     kept through a gamemode loaded again; the inventory line says Lay a
//     bedroll down;
//   - a wipe takes the register with the world (Wipe-Saves.ps1);
//   - each base in the built Content plugin and in the available game files
//     (THORNSWOOD_DATA) is the kind its row says. A container base neither
//     respawns nor carries contents.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) { return fs.readFileSync(path.join(REPO_DIR, rel), 'utf8').split('\r\n').join('\n'); }

const gm = require('./gamemode-tables.js').joined(read('game/gamemode.js'));
const front = read('game/plugins/thornswood-front.js');
const doc = JSON.parse(read('game/data/furniture.json'));
const records = read('scripts/mods/content_records/furniture.py');

// ------------------------------------------------------------ the catalog
{
  const L = doc.limits || {};
  ['perBuilding', 'reach', 'pickReach', 'carryMs', 'turnStep'].forEach(function (k) {
    yes('limits.' + k + ' is a number in the catalog', typeof L[k] === 'number' && L[k] > 0);
  });
  yes('limits.buildings is a table of per-building caps', L.buildings && typeof L.buildings === 'object');
  yes('FURN, CONT and staged STAT are on', L.types && L.types.FURN === true &&
      L.types.CONT === true && L.types.STAT === true);
  yes('limits.smithReach is how near a Smith must stand to a station being made', typeof L.smithReach === 'number' && L.smithReach > 0);
  const masters = /^[0-9a-f]+:(Skyrim|Update|Dawnguard|HearthFires|Dragonborn)\.esm$/;
  const cats = doc.categories || {};
  // Patrick, 21 Dec 2026, on his page (#9896): crafters can make the fishing plugin's fish tanks.
  const FISH_TANKS = ['d6c:ccBGSSSE001-Fish.esm', 'd6d:ccBGSSSE001-Fish.esm'];
  const inputsOk = (list) => Array.isArray(list) && list.length > 0 && list.every(function (i) {
    return masters.test(i[0]) && Number.isInteger(i[1]) && i[1] > 0;
  });
  const badCats = Object.keys(cats).filter(function (n) {
    const c = cats[n], by = c.inputs;
    return ['woodworking', 'loom', 'forge'].indexOf(c.bench) < 0 || !c.maker || ['Storage', 'Functional', 'Decoration'].indexOf(c.kind) < 0 ||
      ['novice', 'advanced', 'expert', 'master'].indexOf(c.rank) < 0 ||
      !(by === undefined || (Array.isArray(by) ? inputsOk(by) : Object.keys(by).every(function (k) { return inputsOk(by[k]); })));
  });
  yes('every category has a bench, a maker, a rank, a kind and what it takes' + (badCats.length ? ': ' + badCats.join(', ') : ''),
    Object.keys(cats).length > 0 && !badCats.length);
  // A form id is its editor id's own (scripts/mods/content_ids.py), or the one content-ids.json holds for it.
  const held = JSON.parse(read('scripts/mods/content-ids.json')).ids;
  const ownId = function (edid) {
    if (Object.prototype.hasOwnProperty.call(held, edid)) { return parseInt(String(held[edid]), 16) & 0xffffff; }
    const h = BigInt('0x' + require('crypto').createHash('sha256').update(edid).digest('hex').slice(0, 16));
    return Number(BigInt(0x600000) + h % BigInt(0xDAFFFF - 0x600000 + 1));
  };
  const said = { shape: [], id: [], twice: [], cost: [] };
  const seen = {};
  const once = function (what, r) { if (seen[what]) { said.twice.push(r.key + ' and ' + seen[what]); } seen[what] = r.key; };
  (doc.pieces || []).forEach(function (r) {
    const cat = cats[r.category];
    if (!/^[a-z0-9]+$/.test(r.key || '') || !/^ThornswoodFurniture[A-Za-z0-9]+$/.test(r.edid || '') || !r.name || !cat ||
        !(r.own ? /^[0-9a-f]+:Thornswood-Content\.esp$/.test(r.base) && masters.test(r.like || '') && r.type === 'CONT'
                : masters.test(r.base) || FISH_TANKS.includes(r.base) || (cat.smith && /^[0-9a-f]+:(Thornswood-Content|MoreCraftableEquipment)\.esp$/.test(r.base))) ||
        ['FURN', 'CONT', 'STAT'].indexOf(r.type) < 0 || !(r.value > 0) || !(r.weight > 0)) { said.shape.push(r.key); }
    const inputs = r.inputs || (cat && (Array.isArray(cat.inputs) ? cat.inputs : (cat.inputs || {})[r.size]));
    if (!inputsOk(inputs)) { said.cost.push(r.key); }
    if (parseInt(r.item, 16) !== ownId(r.edid) ||
        parseInt(r.recipe, 16) !== ownId(r.edid.replace('ThornswoodFurniture', 'ThornswoodRecipeFurniture')) ||
        (r.own && parseInt(r.base, 16) !== ownId(r.edid + 'Placed'))) { said.id.push(r.key); }
    once('key ' + r.key, r); once('name ' + String(r.name).toLowerCase(), r); once('id ' + r.item, r); once('id ' + r.recipe, r);
    once('base ' + r.base, r);
  });
  yes('every row has its key, editor id, name, category, base, type, value and weight' + (said.shape.length ? ': ' + said.shape.join(', ') : ''), !said.shape.length);
  yes('every row knows what it takes' + (said.cost.length ? ': ' + said.cost.join(', ') : ''), !said.cost.length);
  yes('every form id is its editor id\'s own' + (said.id.length ? ': ' + said.id.join(', ') : ''), !said.id.length);
  yes('no key, name, id or base is used twice' + (said.twice.length ? ': ' + said.twice.join(', ') : ''), !said.twice.length);
  const cc = (doc.pieces || []).filter(function (r) { return /:cc/i.test(r.base + ' ' + (r.like || '')); });
  yes('the only Creation Club pieces are the fishing plugin\'s two fish tanks, made at the forge',
    JSON.stringify(cc.map(function (r) { return r.base; })) === JSON.stringify(FISH_TANKS) &&
    cc.every(function (r) { return !r.like && cats[r.category].bench === 'forge'; }));
  const stations = (doc.pieces || []).filter(function (r) { return cats[r.category] && cats[r.category].smith; });
  yes('the crafting stations are made at the forge by a Master with a Smith there (' + stations.length + ')', stations.length > 10 &&
    stations.every(function (r) { return cats[r.category].bench === 'forge' && cats[r.category].rank === 'master' && r.maker; }));
  // Patrick, 20 Dec 2026 (#9572): the Carpenter makes the furniture, and its
  // Joiner half the wood of it, climbing by size and finish.
  const WOOD = ['Seating', 'Tables and desks', 'Shelves and cupboards', 'Beds', 'Chests and containers', 'Small odds and ends'];
  yes('the wood categories are the Joiner\'s, at the woodworking bench', WOOD.every(function (n) {
    return cats[n] && cats[n].maker === 'Joiner' && cats[n].bench === 'woodworking';
  }));
  yes('a piece\'s own rank, where it has one, is one of the four', (doc.pieces || []).every(function (r) {
    return r.rank === undefined || ['novice', 'advanced', 'expert', 'master'].indexOf(r.rank) >= 0;
  }));
  const ANSWERED = { stool: 'novice', chair: 'novice', bench: 'novice', finechair: 'advanced', finebench: 'expert',
    bed: 'expert', doublebed: 'master', finedoublebed: 'master', chest: 'advanced', largechest: 'expert',
    roundtable: 'novice', squaretable: 'novice', shelf: 'advanced', fineroundtable: 'advanced' };
  const wrongRank = Object.keys(ANSWERED).filter(function (k) {
    const r = (doc.pieces || []).filter(function (p) { return p.key === k; })[0];
    return !r || (r.rank || cats[r.category].rank) !== ANSWERED[k];
  });
  yes('the small plain pieces are novice, the chests, the shelf and the fine small pieces advanced, the fine bench, the large chest and the bed expert, and the double beds master' +
    (wrongRank.length ? ': not ' + wrongRank.join(', ') : ''), !wrongRank.length);
  yes('at least one chair, one bed and one chest are on', ['chair', 'bed', 'chest'].every(function (k) {
    return (doc.pieces || []).some(function (r) { return r.key === k && L.types[r.type]; });
  }));
}

// ------------------------------------------------ the records and recipes
{
  yes('the furniture has a topic file of its own, which Add-ContentRecords.py no longer writes itself',
      /^def records\(c\):/m.test(records) && /^def master_records\(c, masters_dir, plugin_masters\):/m.test(records) &&
      read('scripts/mods/Add-ContentRecords.py').indexOf('furniture_records') < 0);
  yes('a row is written only while its type is on', /if not types\.get\(row\.get\('type'\)\):\s*\n\s*continue/.test(records));
  let offs = true;
  const short = [];
  // The gamemode reads RECIPES_BY_ID from game/gamemode-tables (#5191).
  const BOOK = require('./gamemode-tables.js').table('RECIPES_BY_ID');
  (doc.pieces || []).forEach(function (r) {
    const row = BOOK[r.recipe + ':Thornswood-Content.esp'];
    const at = row && row.out === r.item + ':Thornswood-Content.esp' ? row : null;
    const cat = doc.categories[r.category] || {};
    if (doc.limits.types[r.type]) {
      if (!at || at.half !== (r.maker || cat.maker) || at.rank !== (r.rank || cat.rank)) { short.push(r.key); }
    } else if (at) { offs = false; }
  });
  yes('RECIPES_BY_ID has its maker\'s row, at its rank, for every piece that is on' + (short.length ? ': ' + short.length + ' short, ' + short.slice(0, 5).join(', ') : ''), !short.length);
  yes('RECIPES_BY_ID has no row for a piece that is off', offs);
  const recipes = JSON.parse(read('game/data/recipes.json'));
  const flat = JSON.stringify(recipes);
  yes('game/data/recipes.json names the furniture recipes', flat.indexOf('16081:Thornswood-Content.esp') >= 0);
}

// -------------------------------------------- the core, in a pretend world
const a = gm.indexOf('// ==== thornswood furniture ====');
const b = gm.indexOf('// ==== end thornswood furniture ====');
yes('the furniture block is in the gamemode', a > 0 && b > a);
const block = gm.slice(a, b);
const box = { require: require, console: console };
vm.createContext(box);
vm.runInContext(block, box);
const create = box.__thornswoodFurnitureCreate;
yes('the block hands its core out for tests', typeof create === 'function');

/*
  The block's own packFirst (#4901), run over each world's pretend engine:
  a piece is set down once its item is saved out of the pack, and here the
  save keeps up with every write (tests/fixtures/pack-first.js). A held
  back save and a restart are tests/test-4901-pack-first.js.
*/
const PF_A = block.indexOf('  // -- pack first (#4901), begin --');
const PF_B = block.indexOf('  // -- pack first (#4901), end --');
const packFirst = (PF_A > 0 && PF_B > PF_A) ? new Function(block.slice(PF_A, PF_B) + '\nreturn packFirst;')() : null;
yes('the block carries packFirst', typeof packFirst === 'function');
const PACK_FIRST = require('./fixtures/pack-first');

const GEM = '63b45:Skyrim.esm';

function world() {
  const W = {
    t: 1000000, logs: [], lines: {}, shows: {}, book: null, nextRef: 0xff000001,
    refs: {}, actors: {}, claims: {}, deeds: {}, masters: {}, keys: {}, online: [], refuse: '', throwPlace: false,
    staff: {}, staffLog: [], arrangeLog: [],
    // Who knows whose name, by profile, each way (#7476): nobody, until a check makes two friends.
    friends: {},
    // Out of doors is Tamriel; its town is the square of ground at 0..4096 (#8129).
    outdoors: { '3c:Skyrim.esm': true },
    townAt: function (w, pos) { return w === '3c:Skyrim.esm' && pos[0] >= 0 && pos[0] < 4096 && pos[1] >= 0 && pos[1] < 4096; },
    doors: { 'b1:Skyrim.esm': 0x500, 'b2:Skyrim.esm': 0x501 }
  };
  const cat = JSON.parse(JSON.stringify(doc));
  cat.pieces.forEach(function (r) { r.itemDesc = r.item + ':Thornswood-Content.esp'; });
  W.catalog = cat;
  W.refs[0x500] = { base: 'door', cell: 'b1:Skyrim.esm', pos: [0, 0, 0], angle: 0 };
  W.refs[0x501] = { base: 'door', cell: 'b2:Skyrim.esm', pos: [0, 0, 0], angle: 0 };
  W.api = {
    catalog: cat,
    now: function () { return W.t; },
    log: function () { W.logs.push(Array.prototype.join.call(arguments, ' ')); },
    readRegister: function () { return W.book ? JSON.parse(JSON.stringify(W.book)) : null; },
    writeRegister: function (bk) { W.book = JSON.parse(JSON.stringify(bk)); },
    writePackRegister: function (bk) { W.book = JSON.parse(JSON.stringify(bk)); return true; },
    cellOf: function (id) { const o = W.actors[id] || W.refs[id]; return o ? o.cell : ''; },
    posOf: function (id) { const o = W.actors[id] || W.refs[id]; return o ? o.pos.slice() : null; },
    angleOf: function (id) { const o = W.actors[id] || W.refs[id]; return o ? [0, 0, o.angle] : null; },
    isBuilding: function (cell) { return Object.prototype.hasOwnProperty.call(W.doors, cell); },
    holderOf: function (bd) { return W.claims[bd] || null; },
    nameOf: function (bd) { return bd === 'b1:Skyrim.esm' ? 'Breezehome' : 'The Shack'; },
    // Who a chest in the building opens for: the holder, a key, the deed or its master key.
    opensStorage: function (id, bd) {
      const held = W.claims[bd];
      return !!held && (held.by === W.actors[id].pid || W.keys[id] === bd || W.deeds[id] === bd || W.masters[id] === bd);
    },
    whereIs: function (w) { return 'near ' + w; },
    who: function (id) { return 'p' + id; },
    nameOfPerson: function (id) { return 'n' + id; },
    nameSeenBy: function (v, id) { return W.api.knowsProfile(v, W.actors[id] ? W.actors[id].pid : 0) ? 'n' + id : 'Stranger'; },
    knowsProfile: function (v, pid) { return !!(W.actors[v] && (W.friends[W.actors[v].pid] || []).indexOf(Number(pid)) >= 0); },
    profileOf: function (id) { return W.actors[id] ? W.actors[id].pid : 0; },
    isOutdoors: function (d) { return !!W.outdoors[d]; },
    inTown: function (w, pos) { return W.townAt(w, pos); },
    isStaff: function (id) { return !!W.staff[id]; },
    staffMay: function (id, cmd) {
      if (!W.staff[id]) { return 'That bedroll is somebody else\'s.'; }
      return cmd && cmd.proven === true ? '' : 'Staff commands need the chat to have proved who you are.';
    },
    staffRecord: function (id, piece, name) { W.staffLog.push({ by: W.actors[id].pid, owner: piece.owner, name: name }); },
    arrangeRecord: function (id, bd, held, what) { W.arrangeLog.push({ by: W.actors[id].pid, building: bd, holder: held.by, what: what }); },
    online: function () { return W.online; },
    pack: function (id) { return Object.assign({}, W.actors[id].pack); },
    count: function (id, desc) { return (W.actors[id].pack[desc] || 0); },
    originalInfo: function(building,desc){return building==='b1:Skyrim.esm'&&desc==='abc:Skyrim.esm'?{desc:desc,name:'Round Table',base:'2ec1f:Skyrim.esm',pos:[120,100,0]}:null;},
    baseRefusal: function () { return W.refuse; },
    place: function (base) {
      if (W.throwPlace) { throw new Error('no'); }
      const id = W.nextRef++; W.refs[id] = { base: base, cell: '3c:Skyrim.esm', pos: [0, 0, 0], angle: 0, inv: 0 }; return id;
    },
    turn: function (id, ang) { W.refs[id].angle = ang; },
    moveNear: function (id, anchor, pos) {
      const an = W.actors[anchor] || W.refs[anchor];
      W.refs[id].cell = an.cell; W.refs[id].pos = pos.slice();
    },
    remove: function (id) { delete W.refs[id]; },
    hidePiece: function (id) { W.refs[id].isDisabled = true; },
    // A chest here holds so many gems, one stack.
    containerEmpty: function (id) { return !(W.refs[id].inv > 0); },
    containerCount: function (id) { return W.refs[id].inv || 0; },
    contentsOf: function (id) { return W.refs[id].inv > 0 ? [{ baseId: GEM, count: W.refs[id].inv }] : []; },
    putAll: function (entries, contents) {
      contents.forEach(function (add) {
        const e = entries.find(function (x) { return x.baseId === add.baseId; });
        if (e) { e.count += add.count; } else { entries.push(Object.assign({}, add)); }
      });
      return { entries: entries, taken: [] };
    },
    refStands: function (id, base) { return !!W.refs[id] && W.refs[id].base === base; },
    refAt: function (id, base, cell, pos, ang) {
      const r = W.refs[id];
      return !!r && r.base === base && r.cell === cell && Math.abs(r.pos[0] - pos[0]) <= 1 &&
        Math.abs(r.pos[1] - pos[1]) <= 1 && Math.abs(r.angle - ang) < 0.5;
    },
    anchorIn: function (bd) { return W.doors[bd] && W.refs[W.doors[bd]] ? W.doors[bd] : 0; },
    line: function (id, v) { W.lines[id] = v; },
    show: function (id, v) { W.shows[id] = v; },
    packFirst: function (book, keep, landers, commit) {
      return packFirst(W.mp, book, keep, landers, function () {}, 'thornswoodFurnitureDebit', commit,
                       require('crypto').randomUUID, W.mp.admitPackDebit);
    },
    placementReady: function () { return true; },
    placementMarker: function (id) { return W.refs[id].marker; },
    placementEnabled: function (id) { return W.refs[id].isDisabled === false; },
    stagePlacement: function (base, marker) {
      const prior = Object.keys(W.refs).find(function (id) { return W.refs[id].marker === marker; });
      if (prior) { return Number(prior); }
      const id = W.api.place(base);
      W.refs[id].marker = marker;
      W.refs[id].isDisabled = true;
      return id;
    },
    enablePlacement: function (id) { W.refs[id].isDisabled = false; },
    // A pack here is a count by item; its entries carry the item as baseId.
    cutOne: function (entries, desc) {
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].baseId === desc && entries[i].count > 0) {
          entries[i].count--;
          if (!entries[i].count) { entries.splice(i, 1); }
          return { entries: entries, taken: [{ baseId: desc, count: 1 }] };
        }
      }
      return null;
    },
    putOne: function (entries, desc) {
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].baseId === desc) { entries[i].count++; return { entries: entries, taken: [] }; }
      }
      entries.push({ baseId: desc, count: 1 });
      return { entries: entries, taken: [] };
    },
    actorOf: function (desc) { return W.mp.getIdFromDesc(desc); }
  };
  W.mp = PACK_FIRST.receipts({
    get: function (id, key) {
      const o = W.actors[id];
      if (!o) { return undefined; }
      if (key === 'profileId') { return o.pid; }
      if (key === 'inventory') {
        return { entries: Object.keys(o.pack).filter(function (d) { return o.pack[d] > 0; })
          .map(function (d) { return { baseId: d, count: o.pack[d] }; }) };
      }
      return undefined;
    },
    set: function (id, key, v) {
      if (key !== 'inventory') { return; }
      const o = W.actors[id];
      Object.keys(o.pack).forEach(function (d) { o.pack[d] = 0; });
      v.entries.forEach(function (e) { o.pack[e.baseId] = (o.pack[e.baseId] || 0) + e.count; });
    }
  });
  return W;
}

function actor(W, id, pid, cell, pos, angle, pack) {
  W.actors[id] = { pid: pid, cell: cell, pos: pos, angle: angle || 0, pack: pack || {} };
  W.online.push(id);
}

const CHAIR = '16001:Thornswood-Content.esp';
const CHEST = '16009:Thornswood-Content.esp';
const B1 = 'b1:Skyrim.esm';

{
  const W = world();
  W.claims[B1] = { by: 1, name: 'Holder' };
  actor(W, 0x14, 1, B1, [100, 100, 0], 0, { [CHAIR]: 2, [CHEST]: 1 });
  actor(W, 0x15, 2, B1, [110, 110, 0], 90, { [CHAIR]: 1 });   // a stranger
  actor(W, 0x16, 3, B1, [120, 100, 0], 0, { [CHAIR]: 1 });   // carries the deed, and is on the list
  actor(W, 0x17, 4, B1, [100, 120, 0], 0, { [CHAIR]: 1 });   // carries the master key, and is on the list
  actor(W, 0x18, 5, 'b2:Skyrim.esm', [0, 0, 0], 0, { [CHAIR]: 1 });   // nobody holds b2
  actor(W, 0x19, 6, '3c:Skyrim.esm', [0, 0, 0], 0, { [CHAIR]: 1 });   // outdoors
  W.deeds[0x16] = B1;
  W.masters[0x17] = B1;
  const F = create(W.api);

  F.command(0x14, []);
  const v = W.shows[0x14];
  yes('the holder\'s panel opens with the building, the cap and the pieces they carry',
      v && v.open && v.n === 'Breezehome' && v.cap === doc.limits.perBuilding && !v.why &&
      v.rows.some(function (r) { return r.key === 'chair' && r.carried === 2; }));
  yes('the panel lists only the pieces they carry, each with its category (#9255)', v.rows.length === 2 &&
      v.rows.every(function (r) { return r.carried > 0 && !!doc.categories[r.cat]; }));
  yes('opening the panel writes the line too', W.lines[0x14] && W.lines[0x14].may === true);

  yes('a stranger may not arrange', /held by Holder/.test(F.command(0x15, ['place', 'chair'])) && W.actors[0x15].pack[CHAIR] === 1);
  yes('the stranger\'s line says no', F.lineFor(0x15).may === false && F.lineFor(0x15).p.length === 0);
  yes('to a stranger there is no panel, whatever they carry (R91)', /held by Holder/.test(F.command(0x15, ['open'])) && !W.shows[0x15] &&
      F.lineFor(0x15).a === '');
  yes('neither the deed nor its master key arranges: only the holder\'s list does (R91)', /held by Holder/.test(F.command(0x16, ['open'])) &&
      /held by Holder/.test(F.command(0x17, ['place', 'chair'])) && !W.shows[0x16] && !W.shows[0x17]);
  yes('the inventory line is there while a piece is carried and gone when none is', F.lineFor(0x14).a === 'Arrange furniture in Breezehome' &&
      (function () { const was = W.actors[0x14].pack; W.actors[0x14].pack = {}; const a = F.lineFor(0x14).a; W.actors[0x14].pack = was; return a === ''; })());
  ['3', '4'].forEach(function (pid) { F.command(0x14, ['edit', 'grant', '1:0', pid]); });
  yes('nobody may arrange a building nobody holds', /Nobody holds/.test(F.command(0x18, ['place', 'chair'])));
  yes('nobody may arrange outdoors', /inside a building/.test(F.command(0x19, ['place', 'chair'])));

  const said = F.command(0x14, ['place', 'chair']);
  const refs = Object.keys(F.pieces());
  const p = F.pieces()[refs[0]];
  yes('the holder sets a chair down', said === '' && refs.length === 1 && W.actors[0x14].pack[CHAIR] === 1);
  yes('it stands in front of them, at the reach, in the building',
      W.refs[p.ref].cell === B1 && Math.abs(W.refs[p.ref].pos[0] - 100) < 0.01 &&
      Math.abs(W.refs[p.ref].pos[1] - (100 + doc.limits.reach)) < 0.01);
  yes('it faces them', W.refs[p.ref].angle === 180 && p.angle === 180);
  yes('the panel shuts after a Place that worked', W.shows[0x14].open === false);
  yes('everybody in the building who may arrange has the piece on their line',
      W.lines[0x16].p.indexOf(refs[0]) >= 0 && W.lines[0x17].p.indexOf(refs[0]) >= 0 && W.lines[0x15].p.length === 0);
  yes('the register names nobody', JSON.stringify(W.book).indexOf('"by"') < 0 &&
      JSON.stringify(W.book).indexOf('pid') < 0 && W.book.pieces[refs[0]].building === B1);
  yes('the register keeps the row, base, place and angle', W.book.pieces[refs[0]].key === 'chair' &&
      W.book.pieces[refs[0]].base === '2ec1c:Skyrim.esm' && W.book.pieces[refs[0]].pos.length === 3);
  yes('setting it down is logged with who did it', W.logs.some(function (l) { return /p20 set down a Wooden Chair/.test(l); }));

  yes('somebody on the list may arrange', F.command(0x16, ['place', 'chair']) === '');
  yes('and so may the next', F.command(0x17, ['place', 'chair']) === '');
  yes('nothing carried, nothing placed', /You carry no Bar Stool/.test(F.command(0x14, ['place', 'stool'])));
  yes('a static requires its actual item in the pack', /You carry no Round Table/.test(F.command(0x14, ['place', 'roundtable'])));
  W.refuse = 'respawns';
  yes('a base the server refuses is not set down and the item stays', /cannot be set down/.test(F.command(0x14, ['place', 'chest'])) &&
      W.actors[0x14].pack[CHEST] === 1);
  W.refuse = '';
  // The item is saved out of the pack before the piece stands (#4901), so a
  // stand that fails never hands it back: the piece is kept in the register
  // and stands on retry once it can be placed.
  W.throwPlace = true;
  const failed = F.command(0x14, ['place', 'chest']);
  const waiting = Object.keys(F.pieces()).filter(function (k) { return F.pieces()[k].key === 'chest' && !F.pieces()[k].ref; });
  yes('a piece that will not stand is kept, and nothing comes back to the pack (' + failed + ')',
      /kept in the register/.test(failed) && !W.actors[0x14].pack[CHEST] && waiting.length === 1 && !!W.book.pieces[waiting[0]] &&
      Object.keys(F.pieces()).length === 4);
  yes('and it is on nobody\'s line until it stands', W.lines[0x16].p.indexOf('0') < 0 && W.lines[0x16].p.length === 3);
  W.throwPlace = false;
  const stoodNow = F.standAll();
  const chestNow = Object.keys(F.pieces()).filter(function (k) { return F.pieces()[k].key === 'chest'; });
  yes('the next start stands it, kept under its own reference', stoodNow.stood === 1 && chestNow.length === 1 &&
      !!W.refs[F.pieces()[chestNow[0]].ref] && !W.book.pieces[waiting[0]] && !!W.book.pieces[chestNow[0]]);
  W.actors[0x14].pos = W.refs[F.pieces()[chestNow[0]].ref].pos.slice();
  yes('and it is picked up like any piece', F.command(0x14, ['pick', chestNow[0]]) === '' && W.actors[0x14].pack[CHEST] === 1 &&
      Object.keys(F.pieces()).length === 3);
  W.actors[0x14].pos = [100, 100, 0];

  // The cap, from staff data.
  W.catalog.limits.buildings[B1] = 3;
  yes('a building\'s own cap overrides the default', F.capOf(B1) === 3);
  yes('the cap refuses one more and keeps the item', /all it takes/.test(F.command(0x14, ['place', 'chest'])) &&
      W.actors[0x14].pack[CHEST] === 1);
  W.catalog.limits.buildings[B1] = 10;
  yes('a chest goes down under the cap', F.command(0x14, ['place', 'chest']) === '');
  const chestHex = Object.keys(F.pieces()).filter(function (k) { return F.pieces()[k].key === 'chest'; })[0];

  // Move, set down, turn.
  W.actors[0x14].pos = [5000, 5000, 0];
  yes('too far to move', /closer/.test(F.command(0x14, ['move', refs[0]])));
  W.actors[0x14].pos = [100, 100, 0];
  yes('a stranger cannot move it', /held by/.test(F.command(0x15, ['move', refs[0]])));
  yes('the holder takes it up', F.command(0x14, ['move', refs[0]]) === '' && W.lines[0x14].c === refs[0] &&
      W.lines[0x14].left === doc.limits.carryMs);
  yes('nobody else can take the same piece meanwhile', /Somebody else/.test(F.command(0x16, ['move', refs[0]])));
  yes('turn turns it by the step, where it stands', F.command(0x14, ['turn']) === '' &&
      W.refs[p.ref].angle === (180 + doc.limits.turnStep) % 360);
  W.actors[0x14].pos = [300, 300, 0];
  W.actors[0x14].angle = 90;
  yes('set it down here: in front of them, keeping its turn', F.command(0x14, ['down']) === '' &&
      Math.abs(W.refs[p.ref].pos[0] - (300 + doc.limits.reach)) < 0.01 && Math.abs(W.refs[p.ref].pos[1] - 300) < 0.01 &&
      W.refs[p.ref].angle === (180 + doc.limits.turnStep) % 360 && W.book.pieces[refs[0]].pos[0] === 300 + doc.limits.reach);
  yes('the hands are empty after', W.lines[0x14].c === '' && /not carrying/.test(F.command(0x14, ['down'])));
  W.actors[0x14].pos = W.refs[p.ref].pos.slice();
  F.command(0x14, ['move', refs[0]]);
  W.t += doc.limits.carryMs + 1;
  yes('after the carry time it is let go where it stands', /not carrying/.test(F.command(0x14, ['down'])) &&
      W.book.pieces[refs[0]].pos[0] === 300 + doc.limits.reach);
  let wrapped = true;
  F.command(0x14, ['move', refs[0]]);
  for (let i = 0; i < 20; i++) { F.command(0x14, ['turn']); if (!(W.refs[p.ref].angle >= 0 && W.refs[p.ref].angle < 360)) { wrapped = false; } }
  yes('turning goes round and stays between 0 and 360', wrapped);
  F.command(0x14, ['down']);

  // Pick up.
  W.actors[0x14].pos = W.refs[F.pieces()[chestHex].ref].pos.slice();
  W.refs[F.pieces()[chestHex].ref].inv = 2;
  yes('a chest with something in it is not picked up', /Empty the Chest/.test(F.command(0x14, ['pick', chestHex])) &&
      !!F.pieces()[chestHex]);
  W.refs[F.pieces()[chestHex].ref].inv = 0;
  const chestRef = F.pieces()[chestHex].ref;
  yes('an empty chest is picked up into the pack', F.command(0x14, ['pick', chestHex]) === '' &&
      !W.refs[chestRef] && !F.pieces()[chestHex] && W.actors[0x14].pack[CHEST] === 1 && !W.book.pieces[chestHex]);
  yes('a piece nobody set down is not touched', /not a piece/.test(F.command(0x14, ['pick', '500'])) && !!W.refs[0x500]);

  // What a chest holds comes with it, for somebody its lock opens for (#9255).
  F.command(0x14, ['open']);
  const edit = function (id, verb) { return F.command(id, ['edit', verb, '1:0'].concat([].slice.call(arguments, 2))); };
  W.actors[0x14].pos = [100, 100, 0];
  edit(0x14, 'place', 'chest', '150', '150', '0', '0');
  const full = Object.values(F.pieces()).find(function (q) { return q.key === 'chest'; });
  W.refs[full.ref].inv = 3;
  yes('the panel says how much a chest holds and that it can be emptied', (function () {
    F.command(0x14, ['open']);
    const row = W.shows[0x14].placed.find(function (q) { return q.id === full.designId; });
    return row.holds === 3 && !row.empty && row.mayEmpty === true;
  })());
  actor(W, 0x1a, 9, B1, [100, 100, 0], 0, { [CHAIR]: 1 });
  edit(0x14, 'grant', '9');
  F.command(0x1a, ['open']);
  yes('somebody on the list the lock does not open for cannot empty it', /has the key/.test(edit(0x1a, 'pick', full.designId, 'empty')) &&
      W.refs[full.ref].inv === 3 && !W.actors[0x1a].pack[GEM]);
  yes('the holder picks it up with what it holds in one press', edit(0x14, 'pick', full.designId, 'empty') === '' &&
      W.actors[0x14].pack[CHEST] === 1 && W.actors[0x14].pack[GEM] === 3 && !W.refs[full.ref]);

  // Staff in a home that is not theirs (#9255).
  actor(W, 0x1b, 20, B1, [100, 100, 0], 0, { [CHAIR]: 1 });
  W.staff[0x1b] = true;
  yes('staff are offered the panel there, and no key on a piece they walk past', F.lineFor(0x1b).a === 'Staff: arrange this building' && !F.lineFor(0x1b).p.length);
  F.command(0x1b, ['open']);
  yes('a staff change the chat did not prove is refused', /proved/.test(edit(0x1b, 'place', 'chair', '160', '160', '0', '0')) &&
      W.actors[0x1b].pack[CHAIR] === 1 && !W.arrangeLog.length);
  yes('a proved one is done and is in the staff log, with whose home it is',
      F.command(0x1b, ['edit', 'place', '1:0', 'chair', '160', '160', '0', '0'], { proven: true }) === '' && !W.actors[0x1b].pack[CHAIR] &&
      W.arrangeLog.length === 1 && W.arrangeLog[0].by === 20 && W.arrangeLog[0].holder === 1 && /^place chair/.test(W.arrangeLog[0].what));
  const staffs = Object.values(F.pieces()).find(function (q) { return q.pos[0] === 160; });
  F.command(0x1b, ['edit', 'pick', '1:0', staffs.designId], { proven: true });
  delete W.actors[0x1a]; delete W.actors[0x1b];
  W.online = W.online.filter(function (id) { return id !== 0x1a && id !== 0x1b; });

  // A claim lapses: the pieces stay, and the next holder may arrange them.
  delete W.claims[B1];
  yes('a claim that ends leaves the pieces in the register', Object.keys(F.pieces()).length === 3);
  yes('with nobody holding it, nobody arranges', /Nobody holds/.test(F.command(0x14, ['move', refs[0]])));
  W.claims[B1] = { by: 2, name: 'Next' };
  W.actors[0x15].pos = W.refs[p.ref].pos.slice();
  yes('the next holder may pick up what the last one set down', F.command(0x15, ['pick', refs[0]]) === '' &&
      W.actors[0x15].pack[CHAIR] === 2);

  // A restart.
  const book = W.book;
  const left = Object.keys(book.pieces);
  const one = book.pieces[left[0]], two = book.pieces[left[1]];
  delete W.refs[two.ref];
  W.refs[one.ref].pos = [0, 0, 0];
  W.logs = [];
  const F2 = create(W.api);
  const r = F2.standAll();
  yes('at start a piece that wandered is moved back and a missing one is stood again', r.stood === 2 && r.kept === 0);
  const after = Object.keys(F2.pieces()).map(function (k) { return F2.pieces()[k]; });
  yes('every piece stands where the register says, in its building', after.every(function (q) {
    return W.refs[q.ref] && W.refs[q.ref].cell === B1 && Math.abs(W.refs[q.ref].pos[0] - q.pos[0]) < 0.01 &&
      W.refs[q.ref].angle === q.angle;
  }));
  yes('a piece placed again is kept under its new reference', Object.keys(W.book.pieces).length === 2 &&
      Object.keys(W.book.pieces).every(function (k) { return parseInt(k, 16) === W.book.pieces[k].ref; }));
  const r2 = create(W.api).standAll();
  yes('a second start finds every piece where it was', r2.kept === 2 && r2.stood === 0);
  delete W.refs[0x500];
  const k0 = Object.keys(W.book.pieces)[0];
  delete W.refs[W.book.pieces[k0].ref];
  const r3 = create(W.api).standAll();
  yes('with nothing to stand next to, a piece is said and kept for the next start',
      r3.stood === 0 && !!W.book.pieces[k0] && W.logs.some(function (l) { return /nothing to stand/.test(l); }));
}

// ------------------------------------------------ a bedroll on the road (#8129)
{
  const W = world();
  const ROLL = '16005:Thornswood-Content.esp';
  const T = '3c:Skyrim.esm';
  actor(W, 0x30, 10, T, [50000, 50000, 0], 0, { [ROLL]: 2, [CHAIR]: 1 });   // lays it
  actor(W, 0x31, 11, T, [50010, 50010, 0], 0, { [ROLL]: 1 });               // somebody else
  actor(W, 0x32, 12, T, [50020, 50000, 0], 0, {});                          // staff
  actor(W, 0x33, 13, T, [100, 100, 0], 0, { [ROLL]: 1 });                   // in the town
  W.staff[0x32] = true;
  const F = create(W.api);
  const row = doc.pieces.filter(function (r) { return r.key === 'bedroll'; })[0];
  yes('R0 the catalog lets the bedroll, and only the bedroll, be laid on the road', row && row.road === true &&
      doc.pieces.every(function (r) { return r.key === 'bedroll' || !r.road; }));

  yes('R1 out of doors outside the towns, carrying one, the inventory line says Lay a bedroll down',
      F.lineFor(0x30).a === 'Lay a bedroll down' && F.lineFor(0x30).may === true);
  yes('R1 in a town it says nothing, and nothing is laid there', F.lineFor(0x33).a === '' &&
      /This is a town/.test(F.command(0x33, ['place', 'bedroll'])) && W.actors[0x33].pack[ROLL] === 1 &&
      !Object.keys(F.pieces()).length);
  yes('R2 any other piece is not laid out of doors', /inside a building/.test(F.command(0x30, ['place', 'chair'])) &&
      W.actors[0x30].pack[CHAIR] === 1);
  F.command(0x30, ['open']);
  yes('R2 out of doors the panel lists what they carry and says which may be laid there', !W.shows[0x30].why &&
      W.shows[0x30].rows.every(function (r) { return r.road === (r.key === 'bedroll'); }) &&
      W.shows[0x30].rows.some(function (r) { return r.key === 'bedroll' && r.carried === 2; }));
  W.outdoors[T] = false;
  yes('R2 a room nobody holds takes no bedroll either', /outdoors, outside the towns/.test(F.command(0x30, ['place', 'bedroll'])));
  W.outdoors[T] = true;

  const said = F.command(0x30, ['place', 'bedroll']);
  const k = Object.keys(F.pieces())[0];
  const p = k ? F.pieces()[k] : null;
  yes('R3 a bedroll is laid in front of its owner, who is told it stays theirs until its time expires (' + said + ')',
      /stays yours until you pick it up/.test(said) && /time runs out/.test(said) && !!p && p.road === T && p.owner === 10 &&
      W.actors[0x30].pack[ROLL] === 1 && W.refs[p.ref] && W.refs[p.ref].cell === T &&
      Math.abs(W.refs[p.ref].pos[1] - (50000 + doc.limits.reach)) < 0.01 && W.refs[p.ref].angle === 180);
  yes('R3 the register keeps its owner and its worldspace, and no building', W.book.pieces[k].owner === 10 &&
      W.book.pieces[k].road === T && !('building' in W.book.pieces[k]));
  yes('R3 laying it is logged', W.logs.some(function (l) { return /p48 laid a Bedroll down on the road/.test(l); }));
  yes('R4 its owner and staff have it on their line, nobody else', F.lineFor(0x30).p.indexOf(k) >= 0 &&
      F.lineFor(0x32).p.indexOf(k) >= 0 && F.lineFor(0x31).p.length === 0);

  yes('R5 somebody else may not pick it up or move it', /somebody else's/.test(F.command(0x31, ['pick', k])) &&
      /somebody else's/.test(F.command(0x31, ['move', k])) && !!F.pieces()[k] && W.actors[0x31].pack[ROLL] === 1);
  yes('R5 staff may not move it', /Only its owner moves/.test(F.command(0x32, ['move', k])));

  yes('R6 its owner takes it up to move it', F.command(0x30, ['move', k]) === '' && F.lineFor(0x30).c === k);
  W.actors[0x30].pos = [200, 200, 0];
  yes('R6 and it is not set down in a town', /stays where it was\. This is a town/.test(F.command(0x30, ['down'])) &&
      Math.abs(W.refs[p.ref].pos[1] - (50000 + doc.limits.reach)) < 0.01);
  W.actors[0x30].pos = [60000, 60000, 0];
  F.command(0x30, ['move', k]);
  W.actors[0x30].pos = [50000, 50000, 0];
  F.command(0x30, ['move', k]);
  W.actors[0x30].pos = [60000, 60000, 0];
  yes('R6 out of the towns it is set down where they stand now', F.command(0x30, ['down']) === '' &&
      Math.abs(W.refs[p.ref].pos[0] - 60000) < 0.01 && W.book.pieces[k].pos[0] === 60000);

  W.actors[0x32].pos = W.refs[p.ref].pos.slice();
  yes('R7 a staff pick up the chat did not prove is refused', /proved/.test(F.command(0x32, ['pick', k])) &&
      !!F.pieces()[k] && !W.staffLog.length);
  yes('R7 a proved staff press picks it up into their pack and is in the staff log',
      F.command(0x32, ['pick', k], { proven: true }) === '' && !F.pieces()[k] && !W.refs[p.ref] &&
      W.actors[0x32].pack[ROLL] === 1 && W.staffLog.length === 1 && W.staffLog[0].owner === 10 && W.staffLog[0].by === 12);

  W.actors[0x30].pos = [50000, 50000, 0];
  F.command(0x30, ['place', 'bedroll']);
  const far = Object.keys(F.pieces())[0];
  W.actors[0x32].pos = [0, 90000, 0];
  F.command(0x32, ['open']);
  yes('R7 staff see every bedroll laid out of doors: whose, where and until when', W.shows[0x32].rolls.length === 1 &&
      W.shows[0x32].rolls[0].ref === far && W.shows[0x32].rolls[0].who === 'n48' && !!W.shows[0x32].rolls[0].where && W.shows[0x32].rolls[0].expires > W.t);
  yes('R7 nobody else picks one up from the list', /somebody else's/.test(F.command(0x31, ['roll', far], { proven: true })) && !!F.pieces()[far]);
  yes('R7 and staff pick one up from it, proved and logged, wherever it lies', F.command(0x32, ['roll', far], { proven: true }) === '' && !F.pieces()[far] &&
      W.staffLog.length === 2 && W.actors[0x32].pack[ROLL] === 2);
  W.actors[0x30].pack[ROLL] = 1;
  F.command(0x30, ['place', 'bedroll']);
  const k2 = Object.keys(F.pieces())[0];
  W.actors[0x30].pos = W.refs[F.pieces()[k2].ref].pos.slice();
  yes('R8 its owner picks it up into their pack', F.command(0x30, ['pick', k2]) === '' && !F.pieces()[k2] &&
      W.actors[0x30].pack[ROLL] === 1);

  W.actors[0x30].pos = [50000, 50000, 0];
  F.command(0x30, ['place', 'bedroll']);
  const k3 = Object.keys(F.pieces())[0];
  const ref3 = F.pieces()[k3].ref;
  const kept = create(W.api).standAll(false);
  yes('R9 a gamemode loaded again into the running server leaves it', kept.gone === 0 && !!W.book.pieces[k3] && !!W.refs[ref3]);
  const restarted = create(W.api);
  yes('R9 a restart preserves an unexpired bedroll', restarted.standAll(true).gone === 0 && !!W.book.pieces[k3]);
  yes('R9 ordinary characters cannot change bedroll lifetime', /somebody else/.test(F.command(0x30, ['hours','4'])));
  yes('R9 staff can persist a lifetime of four hours', F.command(0x32, ['hours','4'], {proven:true}) === '' && W.book.bedrollHours === 4);
  W.t = W.book.pieces[k3].expires + 1;
  const gone = create(W.api).standAll(true);
  yes('R9 an expired bedroll is removed at the next startup',
      gone.gone === 1 && !W.book.pieces[k3] && !W.refs[ref3] && !W.actors[0x30].pack[ROLL]);
  yes('R9 the restart is told apart from a reload by a mark on globalThis',
      block.indexOf('var restart = !g.__thornswoodFurnitureStartedAt;') >= 0 &&
      block.indexOf('g.__thornswoodFurniture.standAll(restart);') >= 0);
  yes('R10 the server reads the towns from the TOWN_CELLS table', read('game/gamemode.js').indexOf("var TOWN_CELLS = table('TOWN_CELLS');") >= 0);
  yes('R10 the dispatcher hands the line to the block, for the staff proof',
      gm.indexOf('var arranged = arrange.command(actorId, parts.slice(1), cmd);') >= 0);
}

// --------------------------------------------------- the wiring on the server
{
  const list = gm.indexOf("               '/furniture',");
  yes('/furniture is registered with the commands', list > 0);
  const pw = gm.indexOf('const PLAYER_WORDS = [');
  const pwEnd = gm.indexOf('];', pw);
  yes('/furniture is not in PLAYER_WORDS', pw > 0 && gm.slice(pw, pwEnd).indexOf('/furniture') < 0);
  yes('the dispatcher hands /furniture to the furniture block', /if \(word === '\/furniture'\) \{\s*\n\s*if \(!needCharacter\(\)\) \{ return; \}\s*\n\s*var arrange = g\.__thornswoodFurniture;/.test(gm));
  yes('the server reads the catalog from game/data', block.indexOf("path.join(root, 'data', 'furniture.json')") >= 0);
  yes('the register is private/furniture.json, beside property.json', block.indexOf("path.join(dir, 'furniture.json')") >= 0 &&
      block.indexOf('privDir') >= 0);
  yes('a full chest is emptied by whoever its lock opens for: the holder, a key, the deed or its master key',
      /held\.by === pid\) \|\| P\.holdsKey\(actorId, building\) \|\| P\.holdsDeed\(actorId, building\) \|\|\s*\n\s*P\.holdsMasterKey\(actorId, building\)/.test(block));
  yes('a container base that respawns or brings contents is refused', block.indexOf("t === 'CNTO'") >= 0 &&
      block.indexOf('& 0x02') >= 0);
  yes('the angle is set before the move, the boards\' way', /turn: function \(id, angle\) \{ refCall\('SetAngle'/.test(block) &&
      /api\.turn\(id, angle\);\s*\n\s*api\.moveNear\(id, anchor, pos\);/.test(block));
  yes('the pieces are stood when the server starts', block.indexOf('g.__thornswoodFurniture.standAll(restart);') >= 0);
  yes('every action is logged under [property]', block.indexOf("var a = ['[property]'];") >= 0);
}

// --------------------------------------------------- the plugin and the page
{
  yes('the panel is one of the overlays', /const OVERLAYS = \[[^\]]*'thornswood-furniture\.js'/.test(front));
  yes('the keys reach furniturePress and arrangePress before the mold key\'s other uses',
      /furniturePress\(code\)\) \{ return; \}\s*\n\s*if \(code === LOCK_KEY && arrangePress\(\)\) \{ return; \}\s*\n\s*if \(lookMatches\('Mold',e\) && moldPress\(\)\)/.test(front));
  yes('the inventory line is the server\'s words on the lock key, Arrange furniture by default',
      front.indexOf("lockRow(LOCK_NAME, (v && v.a) || 'Arrange furniture')") >= 0);
  yes('the inventory line shows only when the server gives it words (#8129)',
      front.indexOf('drawArrangeLine(!!(v && v.a));') >= 0 && front.indexOf("if (!v || !v.a) { drawArrangeLine(false); return false; }") >= 0);
  yes('a piece offers Move and Pick up', front.indexOf("lockRow(MOLD_NAME, 'Move it'), lockRow(LOCK_NAME, 'Pick it up')") >= 0);
  yes('a piece in hand offers Set it down here and Turn it', front.indexOf("lockRow(MOLD_NAME, 'Set it down here'), lockRow(LOCK_NAME, 'Turn it')") >= 0);
  yes('the plugin asks for the line on a new cell and on the inventory', front.indexOf("tellServer('/furniture look')") >= 0);
  yes('a placed piece is found by its server id', /pieceLookedAt[\s\S]{0,700}thornswoodSocialServerId/.test(front));
  yes('focus follows the panel', front.indexOf("what === 'furniture:opened'") >= 0 && front.indexOf("what === 'furniture:closed'") >= 0);
  const page = read('game/ui/thornswood-furniture.js');
  yes('the page keeps the contract', page.includes('window.thornswoodFurniture = {') && /net\('place '\s*\+\s*r.key\)/.test(page) && /'furniture:'\s*\+\s*verb/.test(page));
  yes('nothing on the page tells anybody to type', !/type \/|\/furniture</.test(page));
  yes('the UI README names the panel', read('game/ui/README.md').indexOf('thornswood-furniture.js') >= 0);
}

// The approved room editor uses the same real receipt and staged placement.
{
  const W=world();
  W.claims[B1]={by:1,name:'Holder',at:1};
  actor(W,0x14,1,B1,[100,100,0],0,{[CHAIR]:2,'16040:Thornswood-Content.esp':1});
  actor(W,0x15,2,B1,[110,110,0],0,{[CHAIR]:1});
  const F=create(W.api), action=(id,verb,...args)=>F.command(id,['edit',verb,'1:1',...args]);
  F.command(0x14, ['open']);
  const near = JSON.stringify((W.shows[0x14] || {}).nearby);
  yes('the holder reads a guest they do not know as Stranger under Nearby, not by name (' + near + ')', near === '[{"id":2,"name":"Stranger"}]');
  yes('owner can grant nearby characters furniture rights', action(0x14,'grant','2')==='' && F.lineFor(0x15).may);
  F.command(0x14, ['open']);
  yes('and the list of who may place reads her as Stranger too', JSON.stringify(W.shows[0x14].grants) === '{"2":"Stranger"}');
  W.friends[1] = [2];
  F.command(0x14, ['open']);
  yes('once they are friends it names her', JSON.stringify(W.shows[0x14].grants) === '{"2":"n21"}');
  W.friends[1] = [];
  F.command(0x15,['open']);
  yes('guest cannot grant further edit rights', /Only the holder/.test(action(0x15,'grant','3')));
  yes('editor rejects out-of-room-radius positions', /valid position/.test(action(0x14,'place','chair','99999','0','0','0')));
  yes('somebody taken off the list has no panel any more', action(0x14,'revoke','2')==='' && !F.lineFor(0x15).may && (F.settle(), W.shows[0x15].open === false));
  action(0x14,'grant','2');F.command(0x15,['open']);
  yes('editor accepts a static from pack and saves its pose', action(0x14,'place','roundtable','150','200','0','45')===''&& !W.actors[0x14].pack['16040:Thornswood-Content.esp']);
  let p=Object.values(F.pieces()).find(p=>p.key==='roundtable');
  yes('static native staged reference at exact selected transform',p&&W.refs[p.ref].pos.join(',')==='150,200,0'&&p.angle===45);
  const id=p.designId;
  yes('guest moves registered piece in same room',action(0x15,'move',id,'180','230','1','90')===''&&F.pieces()[p.ref.toString(16)].pos.join(',')==='180,230,1');
  yes('undo restores transform',action(0x14,'undo')===''&&F.pieces()[p.ref.toString(16)].angle===45);
  yes('redo restores moved transform',action(0x14,'redo')===''&&F.pieces()[p.ref.toString(16)].angle===90);
  yes('owner saves a real layout',action(0x14,'save','Work room')===''&&W.shows[0x14].layouts.length===1);
  const layout=W.shows[0x14].layouts[0].id;
  yes('layout applies only owned real pieces',action(0x14,'move',id,'210','230','0','0')===''&&action(0x14,'load',layout)===''&&F.pieces()[p.ref.toString(16)].angle===90);
  yes('layout placement first removes and returns an extra chair',action(0x14,'place','chair','150','220','0','45')===''&&action(0x14,'load',layout)===''&&Object.values(F.pieces()).length===1&&W.actors[0x14].pack[CHAIR]===2);
  yes('layout undo restores furniture from pack',action(0x14,'undo')===''&&Object.values(F.pieces()).length===2&&W.actors[0x14].pack[CHAIR]===1);
  yes('layout redo returns extra furniture to pack',action(0x14,'redo')===''&&Object.values(F.pieces()).length===1&&W.actors[0x14].pack[CHAIR]===2);
  yes('pickup uses pack receipt',action(0x14,'pick',id)===''&&W.actors[0x14].pack['16040:Thornswood-Content.esp']===1);
  yes('undo pickup uses pack receipt and stable identity',action(0x14,'undo')===''&&Object.values(F.pieces()).some(p=>p.designId===id)&&!W.actors[0x14].pack['16040:Thornswood-Content.esp']);
  yes('layout recreates missing saved pieces only from the actual pack',action(0x14,'pick',id)===''&&action(0x14,'load',layout)===''&&Object.values(F.pieces()).some(p=>p.designId===id)&&!W.actors[0x14].pack['16040:Thornswood-Content.esp']);
  W.actors[0x14].pack[CHEST]=1;
  action(0x14,'place','chest','150','240','0','0');
  const filled=Object.values(F.pieces()).find(p=>p.key==='chest'); W.refs[filled.ref].inv=1;
  yes('loading a saved layout preserves a filled chest and its inventory',/already matches/.test(action(0x14,'load',layout))&&F.pieces()[filled.ref.toString(16)]&&W.refs[filled.ref].inv===1);
  W.refs[filled.ref].inv=0;
  const realRemove=W.api.remove; W.api.remove=function(){throw new Error('temporarily unavailable');};
  yes('a credited pickup keeps its retirement intent on a failed native delete',action(0x14,'pick',filled.designId)===''&&W.book.retired[filled.ref.toString(16)]&&W.actors[0x14].pack[CHEST]===1);
  W.api.remove=realRemove; F.settle();
  yes('retirement recovery deletes the original and does not credit the pack twice',!W.refs[filled.ref]&&!W.book.retired[filled.ref.toString(16)]&&W.actors[0x14].pack[CHEST]===1);
  yes('decorations cannot target arbitrary objects', /not available/.test(action(0x14,'removeoriginal','fff:Skyrim.esm')));
  yes('built-in decoration removed in durable room and visible to all visitors',action(0x14,'removeoriginal','abc:Skyrim.esm')===''&&W.book.originals[B1]['abc:Skyrim.esm'].hidden&&W.lines[0x15].originals[0].hidden);
  yes('restore and undo update durable projection',action(0x14,'restoreoriginal','abc:Skyrim.esm')===''&&!W.book.originals[B1]['abc:Skyrim.esm'].hidden&&action(0x14,'undo')===''&&W.book.originals[B1]['abc:Skyrim.esm'].hidden);
  W.claims[B1]={by:3,name:'New holder',at:2};
  yes('claim transfer invalidates grants and stale commands',!F.lineFor(0x15).may&&/held by New holder/.test(action(0x15,'pick',id)));
}

// --------------------------------------------------------- docs and the wipe
{
  const wipe = read('scripts/ops/Wipe-Saves.ps1');
  const lists = wipe.split('\n').filter(function (l) { return l.indexOf("@('world', 'private\\characters.json'") >= 0; });
  yes('Wipe-Saves.ps1\'s one list of what a wipe moves aside, $Moves, takes private\\furniture.json', lists.length === 1 &&
      /^\$Moves = @\(/.test(lists[0]) && lists[0].indexOf("'private\\furniture.json'") >= 0);
  const pm = read('docs/systems/property.md');
  yes('property.md has the furniture section', pm.indexOf('## Furniture') >= 0 && pm.indexOf('game/data/furniture.json') >= 0);
  yes('commands.md has the /furniture row', read('docs/systems/commands.md').indexOf('| `/furniture`') >= 0);
  yes('this harness runs in both workflows (it is not in tests/gate-excluded.txt, #3009)', !/^test-2679-furniture\.js\s/m.test(read('tests/gate-excluded.txt')));
}

// ------------------------------------------------------------- the bases
const { pluginPath } = require('../scripts/dev/OwnPlugins.js');
const { readPlugins, walk, gid, body, subs } = require('../scripts/dev/Measure-NewSeams.js');

// #9835 added pieces from other plugins. The number before the colon is
// local to that file. Read one file at a time and resolve the record's high
// byte against its masters before matching the full descriptor (#10024).
function checkBases(pieces, load, check, skip) {
  const byPlugin = new Map();
  for (const row of pieces) {
    const name = row.base.split(':')[1];
    if (!byPlugin.has(name)) { byPlugin.set(name, []); }
    byPlugin.get(name).push(row);
  }
  for (const [name, rows] of byPlugin) {
    const plugin = load(name);
    if (!plugin) { skip(name, rows.length); continue; }
    const { buf, start, masters } = plugin;
    const wanted = new Set(rows.map(r => r.base));
    const found = new Map();
    walk(plugin, start, buf.length, {}, {
      group: c => ['FURN', 'CONT', 'STAT'].includes(c.top),
      record(type, offset) {
        const id = buf.readUInt32LE(offset + 12);
        const base = gid(plugin, id);
        if (!wanted.has(base) || (id >>> 24) > masters.length || (buf.readUInt32LE(offset + 8) & 0x20)) { return; }
        let safe = true;
        if (type === 'CONT') {
          for (const [tag, data] of subs(body(buf, offset))) {
            if (tag === 'CNTO' || (tag === 'DATA' && (data[0] & 2))) { safe = false; }
          }
        }
        found.set(base, { type, safe });
      }
    });
    for (const r of rows) {
      const f = found.get(r.base);
      check(r.key + ': ' + r.base + ' is a ' + r.type, !!f && f.type === r.type);
      if (r.type === 'CONT') {
        check(r.key + ': the container neither respawns nor carries contents', !!f && f.type === 'CONT' && f.safe);
      }
    }
  }
}

// #10024. Two files can both own object 801. An override in the second
// file still belongs to its master, even when it has the type we want.
{
  function group(type, id, field, flag) {
    const buf = Buffer.alloc(field ? 59 : 48);
    buf.write('GRUP'); buf.writeUInt32LE(buf.length, 4); buf.write(type, 8);
    buf.write(type, 24); buf.writeUInt32LE(buf.length - 48, 28); buf.writeUInt32LE(id, 36);
    if (field) { buf.write(field, 48); buf.writeUInt16LE(5, 52); buf[54] = flag; }
    return buf;
  }
  function file(name, masters, groups) {
    const header = Buffer.alloc(24);
    header.write('TES4');
    return { name, masters, buf: Buffer.concat([header, ...groups]), start: 24 };
  }
  const files = {
    'Skyrim.esm': file('Skyrim.esm', [], [group('FURN', 0x801)]),
    'Other.esp': file('Other.esp', ['Skyrim.esm'], [
      group('STAT', 0x1000801), group('STAT', 0x802),
      group('CONT', 0x1000803, 'DATA', 0), group('CONT', 0x1000804, 'DATA', 2),
      group('CONT', 0x1000805, 'CNTO', 1)
    ])
  };
  function trial(...rows) {
    const seen = [];
    checkBases(rows.map(([base, type]) => ({ key: base, base, type })), name => files[name],
      (_, ok) => seen.push(ok ? 'pass' : 'fail'), (name, count) => seen.push('skip ' + count + ' in ' + name));
    return seen.join(', ');
  }
  yes('a chair and a static with the same number are found in their own files',
      trial(['801:Skyrim.esm', 'FURN'], ['801:Other.esp', 'STAT']) === 'pass, pass');
  yes('a record in the wrong file, an override and a wrong type all fail',
      trial(['801:Other.esp', 'FURN'], ['802:Other.esp', 'STAT'], ['801:Skyrim.esm', 'STAT']) === 'fail, fail, fail');
  yes('a missing plugin skips only its own rows and a missing base in a present file still fails',
      trial(['801:Absent.esp', 'STAT'], ['802:Absent.esp', 'FURN'], ['812:Other.esp', 'STAT']) === 'skip 2 in Absent.esp, fail');
  yes('only the empty container that never refills is safe',
      trial(['803:Other.esp', 'CONT'], ['804:Other.esp', 'CONT'], ['805:Other.esp', 'CONT']) === 'pass, pass, pass, fail, pass, fail');
}

// The laid Content plugin is available even on a runner with no game.
// A PC can have just the masters. A file present but unreadable must fail.
const data = process.env.THORNSWOOD_DATA || 'C:\\Thornswood\\Game\\Data';
checkBases(doc.pieces, name => {
  if (!/^[\w.-]+\.es[mp]$/i.test(name)) { throw new Error('Bad furniture plugin name'); }
  const file = pluginPath(data, name);
  if (!fs.statSync(file, { throwIfNoEntry: false })) { return null; }
  return readPlugins(path.dirname(file), [{ name, sha256: null }])[0];
}, yes, (name, count) => console.log('SKIP  no ' + name + ' here, so ' + count + ' furniture base(s) are not read'));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
