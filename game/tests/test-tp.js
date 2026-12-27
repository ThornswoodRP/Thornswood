// test-tp.js
//
// /tp to anywhere that is named, not just the nine holds.
//
// Patrick, 22 September: "let's add it so we can tp to any city, town,
// stronghold, anwyehre that is nnamed and not just the main holds."
//
// The names and the positions both already existed: BUILDING_NAME is 852
// named places read out of the load order and BUILDING_BY_DOOR is the 4,891
// doors into them. A door is a placed reference, so at run time it has a
// position and a cell, which is the one thing a cell descriptor cannot give.
//
// What this checks is the MATCHING, because that is where a command somebody
// types goes wrong: the whole rest of the line has to be taken, an exact name
// has to beat a partial one, and an ambiguous word has to ask rather than
// guess. Sending somebody to the wrong Hall of the Dead is worse than asking.
//
// #7172: "/tp Mixwater Mill" found nothing. A village is no building, so no
// row of BUILDING_NAME names it, and it is none of the towns. S10 checks the
// carriage and ferry stops: by name, by part of it, landing where a ride
// lands, and never in a town's place.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const tables = require('../../tests/gamemode-tables.js');
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const NAME = tables.inGamemode(src, 'BUILDING_NAME');
// The code a newer site goes by after its name (#8931).
const CODE = tables.inGamemode(src, 'BUILDING_CODE');
/* What staff ask /tp for: the name, and a newer site's code after it. */
function asked(k) {
  return CODE && Object.prototype.hasOwnProperty.call(CODE, k) ? NAME[k] + ', site ' + CODE[k] : NAME[k];
}
const BYDOOR = tables.inGamemode(src, 'BUILDING_BY_DOOR');
const DATA = tables.inGamemode(src, 'DATA');
// The dungeon loot block hands /tp the places with a pick of tiers and their
// copies (#8100), as it does on a server.
const TIERS = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'dungeon-tiers.json'), 'utf8'));
const LOOT = { __thornswoodDungeonLoot: { TIER_PLACES: TIERS.places } };
yes('the named building table is in the gamemode', NAME !== null);
yes('and the doors that lead into them', BYDOOR !== null);

/*
  The real functions, over a pretend world.

  idOf and mp.get are the two things that only exist on a live server, so they
  are supplied: every door resolves, and each one is given a cell and a
  position. One door of each pair is put INSIDE the building so the preference
  for the street door can be checked.
*/
function rig(opts) {
  opts = opts || {};
  // The teleport block's lookup: its places() is the last one before its
  // round1(). Other blocks have a places() of their own (the dungeon
  // rumours, #8113), so the first one in the file is not always teleport's.
  const b = src.indexOf('\n  function round1(v)');
  const a = b >= 0 ? src.lastIndexOf('  function places() {', b) : -1;
  const block = (a >= 0 && b >= 0) ? src.slice(a, b) : null;
  if (!block) { return null; }

  const inside = {};
  let n = 0;
  for (const door in BYDOOR) {
    // Every other door is the inside one.
    inside[door] = (n++ % 2 === 1);
  }

  /*
    DATA is passed in, and leaving it out was a real failure of this harness.

    holdTownOf reads DATA.cellToHold and DATA.capitals to tell six Halls of
    the Dead apart by hold. Without it every call threw, every duplicate fell
    to the unnamed branch, and the test reported the feature broken when what
    was broken was the rig. A harness that does not supply what the code reads
    is measuring itself.
  */
  const fn = new Function(
    'PASSAGES', 'HALL', 'BUILDING_BY_DOOR', 'BUILDING_NAME', 'BUILDING_CODE', 'DATA',
    'g', 'idOf', 'mp', 'log', 'Object', 'String',
    block + '\nreturn { places: places, findPlace: findPlace, namedPlace: namedPlace,' +
            ' index: buildNamedDoors };');

  return fn(
    { 'x:Y.esp': { key: 'whiterun', town: 'Whiterun',
                   start: { desc: '3c:Skyrim.esm', pos: [19189.1, -12006.5, -4558.4], rot: [0, 0, 309.9] },
                   arrival: { desc: '1605e:Skyrim.esm', pos: [1, 2, 3], rot: [0, 0, 0] } } },
    { desc: 'hall:Y.esp', pos: [0, 0, 0], rot: [0, 0, 0] },
    BYDOOR, NAME, CODE, DATA, Object.assign({}, LOOT, opts.globals || {}),
    function (desc) { return opts.noDoors ? 0 : idFor(desc); },
    standInEngine({
      get: function (id, key) {
        if (key === 'pos') { return [10, 20, 30]; }
        // The door's own cell: the building itself for an inside door, a
        // street cell for an outside one.
        if (key === 'worldOrCellDesc') { return CELL_OF[DESC_OF[id]] || rigCell; }
        return undefined;
      },
      // Every door has a pair whose teleport carries the spot in front of it
      // (#8306): [10, 120, 30], or what the game's records hold for the doors
      // in MEASURED.
      lookupEspmRecordById: function (id) {
        const desc = DESC_OF[id];
        let to = 0, pos = [0, 0, 0], rot = 0;
        if (desc && MEASURED[desc]) {
          to = idFor(MEASURED[desc].to); pos = MEASURED[desc].pos; rot = MEASURED[desc].rot;
        } else if (desc) {
          to = id + PAIR;
        } else if (id > PAIR) {
          to = id - PAIR; pos = [10, 120, 30];
        } else {
          throw new Error('no record');
        }
        // A marker has no teleport, only the place its record stands it on (#9767).
        if (desc && MARKERS[desc]) {
          const m = new DataView(new ArrayBuffer(24));
          MARKERS[desc].pos.forEach(function (n, i) { m.setFloat32(4 * i, n, true); });
          m.setFloat32(20, MARKERS[desc].rot * Math.PI / 180, true);
          return { record: { type: 'REFR', fields: [{ type: 'NAME', data: new Uint8Array(4) },
                                                    { type: 'DATA', data: new Uint8Array(m.buffer) }] },
                   toGlobalRecordId: function (x) { return x; } };
        }
        const v = new DataView(new ArrayBuffer(32));
        v.setUint32(0, to, true);
        for (let i = 0; i < 3; i++) { v.setFloat32(4 + 4 * i, pos[i], true); }
        v.setFloat32(24, rot * Math.PI / 180, true);
        return { record: { type: 'REFR', fields: [{ type: 'XTEL', data: new Uint8Array(v.buffer) }] },
                 toGlobalRecordId: function (x) { return x; } };
      }
    }),
    function () { }, Object, String);
}

// The cell the fake mp hands back for a door not in CELL_OF.
let rigCell = '3c:Skyrim.esm';
// Every door its own id, as a live server gives it.
const PAIR = 0x40000000;
const ID_OF = {}, DESC_OF = {};
let nextId = 0x100;
function idFor(desc) {
  if (!ID_OF[desc]) { ID_OF[desc] = nextId; DESC_OF[nextId] = desc; nextId++; }
  return ID_OF[desc];
}
/*
  Doors whose teleports were read out of Skyrim.esm, the spot each one's pair
  puts a person on in front of it, as staff travel copied them in by hand
  for Bleak Falls (#8558), Labyrinthian (#8712) and Redbelly Mine (#8585)
  before /tp read every door's pair (#8306). Facing in degrees.
*/
const MEASURED = {
  '37603:Skyrim.esm': { to: '15da5:Skyrim.esm', pos: [-2966.176513671875, -43330.66796875, 6141.13330078125], rot: 104.6127 },
  '15da5:Skyrim.esm': { to: '37603:Skyrim.esm', pos: [0, 0, 0], rot: 0 },
  'cd66d:Skyrim.esm': { to: '354cd:Skyrim.esm', pos: [-23556.646484375, 40878.578125, -6417.04052734375], rot: 5.2481 },
  '354cd:Skyrim.esm': { to: 'cd66d:Skyrim.esm', pos: [0, 0, 0], rot: 0 },
  '17525:Skyrim.esm': { to: '60c5f:Skyrim.esm', pos: [160720.890625, -60713.30859375, 7526.70458984375], rot: 85.72582 },
  '60c5f:Skyrim.esm': { to: '17525:Skyrim.esm', pos: [0, 0, 0], rot: 0 },
  // The door in Morvunskar to the Misty Grove, and the Grove's own (#9767).
  '3dc45:Skyrim.esm': { to: '3dc3f:Skyrim.esm', pos: [1405.970703125, 543.5809936523438, -578.9304809570312], rot: -71.436 },
  '3dc3f:Skyrim.esm': { to: '3dc45:Skyrim.esm', pos: [666.6171264648438, -1323.0211181640625, 598.3553466796875], rot: -46.615 },
  // The Hall of Valor's door out to Sovngarde, and the one back in (#9175).
  '16f0:Solitude Arena.esp': { to: '23e6:Solitude Arena.esp', pos: [3801, 2919, 1496], rot: 90 },
  '227c9:Skyrim.esm': { to: 'bd061:Skyrim.esm', pos: [63392, 93568, 8866.9775390625], rot: -180 },
  'bd061:Skyrim.esm': { to: '227c9:Skyrim.esm', pos: [-592, -512, -296.95263671875], rot: 0 }
};
// The arrival marker in Pelagius' Mind (#9767), where it stands; the facing is this fixture's.
const MARKERS = {
  '16e2e:Dragonborn.esm': { pos: [2617.95, 33.91, 1192.59], rot: 15 },
  '1a18d:Dawnguard.esm': { pos: [-9381.98, -9707.95, 8770.67], rot: 80 },
  '85c53:Skyrim.esm': { pos: [1326.1, 1250.4, 1024.0], rot: 40 }
};
const CELL_OF = {
  '15da5:Skyrim.esm': '3c:Skyrim.esm', '37603:Skyrim.esm': '371de:Skyrim.esm',
  '354cd:Skyrim.esm': '3c:Skyrim.esm', 'cd66d:Skyrim.esm': '83559:Skyrim.esm',
  '60c5f:Skyrim.esm': '3c:Skyrim.esm', '17525:Skyrim.esm': '1382e:Skyrim.esm',
  '3dc45:Skyrim.esm': '15239:Skyrim.esm', '3dc3f:Skyrim.esm': '3d62b:Skyrim.esm',
  '227c9:Skyrim.esm': '95c44:Skyrim.esm', 'bd061:Skyrim.esm': '2ee41:Skyrim.esm'
};

const api = rig();
yes('the /tp lookup block runs', api !== null);

if (api && NAME && BYDOOR) {
  const ruins = api.findPlace("serpent's bluff ruins");
  const shortBluff = api.findPlace("serpent's bluff");
  const redoubt = api.findPlace("Serpent’s Bluff Redoubt");
  // A tier copy's room carries the original's name; it is no place of its own.
  const copyRooms = new Set();
  for (const place of TIERS.places) {
    for (const t of Object.keys(place.copies || {})) {
      for (const c of Object.values(place.copies[t].cells || {})) { copyRooms.add(String(c).toLowerCase()); }
    }
  }
  const indexed = Object.values(api.index()).filter(e => (e.doors || []).some(d => copyRooms.has(String(BYDOOR[d] || '').toLowerCase())));
  yes('S0 no room of a dungeon tier copy (' + copyRooms.size + ') is a /tp place of its own' +
      (indexed.length ? ': ' + indexed.map(e => e.name).join(', ') : ''), copyRooms.size > 0 && indexed.length === 0);
  yes('S0 Serpent’s Bluff Redoubt and its shorthand use the published Ruins entrance',
    !!ruins.where && !!redoubt.where && !!shortBluff.where &&
    JSON.stringify(ruins.where) === JSON.stringify(redoubt.where) &&
    JSON.stringify(ruins.where) === JSON.stringify(shortBluff.where));

  // S1: the towns still work exactly as they did.
  {
    const r = api.findPlace('whiterun');
    yes('S1 a hold still resolves', !!r.where && r.where.town === 'Whiterun');
    // #2622: the town is where a new character arrives, the inn is "<town> inn".
    yes('S1 /tp whiterun goes to the start spot, not the inn', !!r.where && r.where.desc === '3c:Skyrim.esm');
    const inn = api.findPlace('whiterun inn');
    yes('S1 /tp whiterun inn goes to the inn spot', !!inn.where && inn.where.desc === '1605e:Skyrim.esm' &&
        JSON.stringify(inn.where.pos) === '[1,2,3]');
    const h = api.findPlace('hall');
    yes('S1 and so does the creation hall', !!h.where);
  }

  const cairnArrival = { desc: '1c:Y.esp', pos: [10, 20, 30], rot: [0, 0, 90] };
  const cairn = rig({ globals: { __thornswoodSoulCairn: { ARRIVAL: cairnArrival } } }).findPlace('soul cairn');
  yes('S1 the Soul Cairn goes to the arrival provided by the Soul Cairn block',
    !!cairn.where && cairn.where.desc === cairnArrival.desc &&
      JSON.stringify(cairn.where.pos) === JSON.stringify(cairnArrival.pos));

  // S2: a named building resolves.
  {
    const names = Object.keys(NAME).map(asked);
    const one = names.find(function (n) { return n.indexOf(' ') !== -1; }) || names[0];
    const r = api.findPlace(one.toLowerCase());
    yes('S2 a named building resolves by its full name (' + one + ')',
        !!r.where && r.where.town === one);
    yes('S2 and comes back with a cell and a position to stand in',
        !!r.where && !!r.where.desc && Array.isArray(r.where.pos) && r.where.pos.length === 3);
  }

  // S3: part of a name is enough, which is the point of the feature.
  {
    let uniqueWord = null, expect = null;
    const counts = {};
    for (const k in NAME) {
      const words = String(NAME[k]).toLowerCase().split(/[^a-z0-9]+/);
      words.forEach(function (w) { if (w.length >= 6) { counts[w] = (counts[w] || 0) + 1; } });
    }
    for (const w in counts) {
      if (counts[w] === 1) {
        uniqueWord = w;
        for (const k in NAME) {
          if (String(NAME[k]).toLowerCase().indexOf(w) !== -1) { expect = asked(k); break; }
        }
        break;
      }
    }
    yes('S3 there is a word that names exactly one place to test with', !!uniqueWord);
    if (uniqueWord) {
      const r = api.findPlace(uniqueWord);
      yes('S3 part of a name finds it (' + uniqueWord + ' -> ' + expect + ')',
          !!r.where && r.where.town === expect);
    }
  }

  // S4: AMBIGUITY ASKS. This is the one that matters.
  {
    // 'hall of the dead' exists in several holds in any normal load order.
    const many = {};
    for (const k in NAME) {
      const low = String(NAME[k]).toLowerCase();
      if (low.indexOf('hall of the dead') !== -1) { many[NAME[k]] = true; }
    }
    const count = Object.keys(many).length;
    if (count > 1) {
      const r = api.findPlace('hall of the dead');
      yes('S4 a word matching several places asks instead of guessing (' + count + ' of them)',
          !r.where && /Which one/.test(r.why || ''));
      yes('S4 and names the candidates so the next try can be exact',
          !r.where && Object.keys(many).some(function (n) { return (r.why || '').indexOf(n) !== -1; }));
    } else {
      yes('S4 skipped: this load order has no repeated name to be ambiguous about', true);
      yes('S4 skipped', true);
    }
  }

  // S5: an exact name beats a partial one. A place whose whole name is inside
  // another place's name must still be reachable by typing it exactly.
  {
    let shortName = null;
    const all = Object.keys(NAME).map(function (k) { return NAME[k]; });
    for (let i = 0; i < all.length && !shortName; i++) {
      const s = all[i].toLowerCase();
      for (let j = 0; j < all.length; j++) {
        if (all[j] !== all[i] && all[j].toLowerCase().indexOf(s) !== -1) { shortName = all[i]; break; }
      }
    }
    if (shortName) {
      const r = api.findPlace(shortName.toLowerCase());
      yes('S5 an exact name wins over a longer one containing it (' + shortName + ')',
          !!r.where && r.where.town === shortName);
    } else {
      yes('S5 skipped: no name is a substring of another here', true);
    }
  }

  // S6: nonsense is refused, and helpfully.
  {
    const r = api.findPlace('qzxwv nowhere');
    yes('S6 a place that does not exist is refused', !r.where && !!r.why);
    yes('S6 and the refusal suggests how to search', /part of/i.test(r.why));
  }

  // S7: the street door is preferred over the one inside.
  {
    // Ask for a building and make every door report the building's own cell,
    // which is the inside case. It must still resolve rather than refuse.
    const first = Object.keys(NAME)[0];
    rigCell = first;
    const r2 = rig().findPlace(String(asked(first)).toLowerCase());
    yes('S7 a building whose doors all read as inside still resolves', !!r2.where);
    rigCell = '3c:Skyrim.esm';
    const r3 = rig().findPlace(String(asked(first)).toLowerCase());
    yes('S7 and an outside door is used when there is one',
        !!r3.where && r3.where.desc === '3c:Skyrim.esm');
  }

  // S8: a load order missing the plugin answers nothing rather than throwing.
  {
    const none = rig({ noDoors: true });
    const first = Object.keys(NAME)[0];
    const r = none.findPlace(String(NAME[first]).toLowerCase());
    yes('S8 a building whose plugin is not loaded is refused, not crashed',
        !r.where && !!r.why);
  }

  // S9: the command takes the whole line, not the first word.
  {
    const cmd = src.slice(src.indexOf("word === '/tp'"), src.indexOf("log('command: /tp'"));
    yes('S9 /tp reads the rest of the line, because place names have spaces',
        /parts\.slice\(1\)\.join\(' '\)/.test(cmd));
  }
}

// S10 (#7172): every carriage and ferry stop by its name, out of the real
// carriages block, which the server loads beside this one.
{
  const vm = require('vm');
  const a = src.indexOf('// ==== thornswood carriages ====');
  const b = src.indexOf('// ==== end thornswood carriages ====');
  const box = { mp: standInEngine({ get() { return undefined; } }), console: { log() { } }, Date: Date };
  box.globalThis = box;
  let C = null;
  try { if (a >= 0 && b > a) { vm.runInNewContext(src.slice(a, b), box); C = box.__thornswoodCarriages; } } catch (e) { C = null; }
  yes('S10 the carriages block loads and holds its stops', !!C && Array.isArray(C.STOPS) && C.STOPS.length > 0);
  const before = rig();
  yes('S10 with no carriages loaded the towns still resolve', !!before && !!before.findPlace('whiterun').where);
  globalThis.__thornswoodCarriages = C;
  const api2 = rig();
  const mill = C ? C.STOPS.find(function (st) { return st.name === 'Mixwater Mill'; }) : null;
  if (api2 && mill) {
    const r = api2.findPlace('mixwater mill');
    yes('S10 /tp mixwater mill finds the carriage stop', !!r.where && r.where.town === 'Mixwater Mill');
    yes('S10 and lands where a ride there lands: its world, its spot, its facing',
        !!r.where && r.where.desc === mill.world && JSON.stringify(r.where.pos) === JSON.stringify(mill.pos) &&
        JSON.stringify(r.where.rot) === JSON.stringify([0, 0, mill.rot]));
    const part = api2.findPlace('mixwater');
    yes('S10 part of the name is enough, as for a building', !!part.where && part.where.town === 'Mixwater Mill');
    const ferry = api2.findPlace('heartwood mill');
    yes('S10 a ferry landing is a stop too', !!ferry.where && ferry.where.town === 'Heartwood Mill');
    const town = api2.findPlace('whiterun');
    yes('S10 a town keeps its own spot: a stop of the same name never takes it',
        !!town.where && town.where.town === 'Whiterun' && JSON.stringify(town.where.pos) === '[19189.1,-12006.5,-4558.4]');
    let every = true;
    const missing = [];
    const seen = {};
    C.STOPS.forEach(function (st) {
      const k = st.name.toLowerCase();
      if (seen[k]) { return; }
      seen[k] = true;
      const got = api2.findPlace(k);
      if (!got.where) { every = false; missing.push(st.name); }
    });
    yes('S10 every stop\'s name takes a staff member somewhere' + (missing.length ? ': not ' + missing.join(', ') : ''), every);
  } else {
    yes('S10 Mixwater Mill is a stop of the carriages block', false);
  }
  delete globalThis.__thornswoodCarriages;
}

// #8306: the three places whose spot was copied in by hand now come out of
// their doors' teleports like every other, to the same spots.
function near(a, b) { return Array.isArray(a) && a.every(function (v, i) { return Math.abs(v - b[i]) < 0.001; }); }
{
  const full = api.findPlace('bleak falls barrow');
  const temple = api.findPlace('bleak falls temple');
  const marker = [-2966.176513671875, -43330.66796875, 6141.13330078125];
  yes('Bleak Falls Barrow uses the Temple exit marker outside its real front door',
    full.where?.desc === '3c:Skyrim.esm' && near(full.where.pos, marker) && Math.abs(full.where.rot[2] - 104.6127) < 0.001);
  yes('Bleak Falls Temple lands on the same front porch',
    temple.where?.desc === '3c:Skyrim.esm' && near(temple.where.pos, marker));
  const barrow = api.index()['bleak falls barrow'];
  yes('the demo cell is not exposed under the principal Bleak Falls name: the name leads to the Temple\'s doors',
    !!barrow && barrow.doors.indexOf('15da5:Skyrim.esm') !== -1 &&
    barrow.doors.every(function (d) { return BYDOOR[d] === '371de:Skyrim.esm'; }));
  yes('the same porch is offered for a unique partial Barrow search', api.findPlace('falls barrow').where?.town === 'Bleak Falls Barrow');
  yes('the adjacent Sanctum remains a separately searchable place', !!api.index()['bleak falls sanctum']);
}

{
  const marker = [-23556.646484375, 40878.578125, -6417.04052734375];
  rigCell = '1cdd9:Skyrim.esm';
  const named = api.findPlace('labyrinthian');
  yes('Labyrinthian lands at the main gate’s return marker in Tamriel',
    named.where?.desc === '3c:Skyrim.esm' && near(named.where.pos, marker));
  yes('the main Labyrinthian entry and the Thoroughfare stay two places',
    !!api.index().labyrinthian && !!api.index()['labyrinthian thoroughfare']);
  yes('a partial name still asks which Labyrinthian destination',
    /Labyrinthian Thoroughfare/.test(api.findPlace('labyrinth').why || ''));
  rigCell = '3c:Skyrim.esm';
}

{
  const marker = [160720.890625, -60713.30859375, 7526.70458984375];
  const redbelly = api.findPlace('redbelly mine');
  yes('Redbelly Mine uses the interior exit return marker in Tamriel',
    redbelly.where?.desc === '3c:Skyrim.esm' && near(redbelly.where.pos, marker) &&
    Math.abs(redbelly.where.rot[2] - 85.725820386) < 0.001);
  yes('both the full and partial Redbelly names resolve to the same marker',
    JSON.stringify(api.findPlace('redbelly').where) === JSON.stringify(redbelly.where));
  yes('the exterior door mesh is not where anybody lands',
    !!redbelly.where && !near(redbelly.where.pos, [10, 20, 30]));
}

// #9767: the two realms only a quest carries somebody into. Misty Grove was
// known by its door in Morvunskar, which is switched off, so /tp stood people
// in Morvunskar; Pelagius' Mind has no door at all, so no name found it.
{
  const grove = api.findPlace('misty grove');
  yes('the Misty Grove is entered, not the room its switched off door stands in (' + JSON.stringify(grove.where || grove.why) + ')',
    grove.where?.desc === '3d62b:Skyrim.esm' && near(grove.where.pos, MEASURED['3dc45:Skyrim.esm'].pos));
  yes('facing as the game faces somebody who walks in', !!grove.where && Math.abs(grove.where.rot[2] + 71.436) < 0.01);
  yes('part of its name is enough, and there is one Misty Grove to find',
    JSON.stringify(api.findPlace('misty').where) === JSON.stringify(grove.where) && !api.index()['misty grove']);
  const mind = api.findPlace('pelagius\u2019 mind');
  yes('Pelagius\' Mind is a place, at its arrival marker (' + JSON.stringify(mind.where || mind.why) + ')',
    mind.where?.desc === '34240:Skyrim.esm' && near(mind.where.pos, MARKERS['85c53:Skyrim.esm'].pos) &&
    Math.abs(mind.where.rot[2] - MARKERS['85c53:Skyrim.esm'].rot) < 0.01);
  const which = api.findPlace('pelagius').why || '';
  yes('Pelagius alone asks between the Blue Palace\'s wing and the realm (' + which + ')',
    /Which one/.test(which) && /Pelagius' Mind/.test(which) && /Pelagius Wing/.test(which));
  yes('/tp with no place lists both', ['misty grove', "pelagius' mind"].every(function (k) { return !!api.places()[k]; }));
  const none = rig({ noDoors: true });
  yes('a load order without the records offers neither, and says so', !none.findPlace('misty grove').where &&
    !!none.findPlace('misty grove').why && !none.findPlace("pelagius' mind").where);
}

// #9175: Sovngarde is a world of its own with no door into it from Skyrim, so
// no name found it. It is the spot the Hall of Valor's door leads out onto.
{
  const sov = api.findPlace('sovngarde');
  yes('Sovngarde is a place, on the steps the Hall of Valor\'s door leads out onto (' + JSON.stringify(sov.where || sov.why) + ')',
    sov.where?.desc === '2ee41:Skyrim.esm' && near(sov.where.pos, MEASURED['227c9:Skyrim.esm'].pos) &&
    Math.abs(Math.abs(sov.where.rot[2]) - 180) < 0.01);
  yes('/tp with no place lists Sovngarde', !!api.places()['sovngarde']);
  const none = rig({ noDoors: true });
  yes('a load order without the hall\'s door offers no Sovngarde, and says so', !none.findPlace('sovngarde').where && !!none.findPlace('sovngarde').why);
}

{
  const none = rig({ noDoors: true });
  for (const [key, desc, ref] of [
    ['apocrypha', '1c0b2:Dragonborn.esm', '16e2e:Dragonborn.esm'],
    ['forgotten vale', 'bb5:Dawnguard.esm', '1a18d:Dawnguard.esm'],
    ['solitude arena floor', '1a654:Solitude Arena.esp', '16f0:Solitude Arena.esp']
  ]) {
    const spot = api.findPlace(key.toUpperCase()).where;
    const record = MARKERS[ref] || MEASURED[ref];
    yes(key + ' reads the placement and facing in its own world',
      spot?.desc === desc && near(spot.pos, record.pos) && Math.abs(spot.rot[2] - record.rot) < 0.01);
    yes(key + ' is absent without the placement', !none.places()[key]);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
