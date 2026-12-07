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
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = require('../../tests/gamemode-tables.js').joined(fs.readFileSync(SRC, 'utf8')).split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

function table(name) {
  const re = new RegExp('^const ' + name + ' = (\\{.*\\});$', 'm');
  const m = re.exec(src);
  return m ? JSON.parse(m[1]) : null;
}

const NAME = table('BUILDING_NAME');
const BYDOOR = table('BUILDING_BY_DOOR');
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
  const a = src.indexOf('  function places() {');
  const b = src.indexOf('\n  function round1(', a);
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
  const dataLine = src.split('\n').find(function (l) { return l.indexOf('const DATA = ') === 0; });
  const DATA = JSON.parse(dataLine.slice('const DATA = '.length).replace(/;\s*$/, ''));

  const descs = [];
  const fn = new Function(
    'PASSAGES', 'HALL', 'BUILDING_BY_DOOR', 'BUILDING_NAME', 'DATA',
    'g', 'idOf', 'mp', 'log', 'Object', 'String',
    block + '\nreturn { places: places, findPlace: findPlace, namedPlace: namedPlace,' +
            ' index: buildNamedDoors };');

  const made = fn(
    { 'x:Y.esp': { key: 'whiterun', town: 'Whiterun',
                   start: { desc: '3c:Skyrim.esm', pos: [19189.1, -12006.5, -4558.4], rot: [0, 0, 309.9] },
                   arrival: { desc: '1605e:Skyrim.esm', pos: [1, 2, 3], rot: [0, 0, 0] } } },
    { desc: 'hall:Y.esp', pos: [0, 0, 0], rot: [0, 0, 0] },
    opts.byDoor || BYDOOR, opts.names || NAME, DATA, opts.globals || {},
    function (desc) {
      if (opts.noDoors) { return 0; }
      if (!opts.cellOf) { return 1; }
      descs.push(desc);
      return descs.length;
    },
    {
      get: function (id, key) {
        // With cellOf, each door answers its own cell, and its position
        // carries which door it is, so a check can say which one was used.
        if (opts.cellOf) {
          if (key === 'pos') { return [id, 0, 0]; }
          if (key === 'worldOrCellDesc') { return opts.cellOf(descs[id - 1]); }
          return undefined;
        }
        if (key === 'pos') { return [10, 20, 30]; }
        // The door's own cell: the building itself for an inside door, a
        // street cell for an outside one.
        if (key === 'worldOrCellDesc') { return rigCell; }
        return undefined;
      }
    },
    function () { }, Object, String);
  made.descs = descs;
  return made;
}

// The cell the fake mp hands back for the door currently being asked about.
let rigCell = '3c:Skyrim.esm';

const api = rig();
yes('the /tp lookup block runs', api !== null);

if (api && NAME && BYDOOR) {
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
    const names = Object.keys(NAME).map(function (k) { return NAME[k]; });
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
          if (String(NAME[k]).toLowerCase().indexOf(w) !== -1) { expect = NAME[k]; break; }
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
    const r2 = rig().findPlace(String(NAME[first]).toLowerCase());
    yes('S7 a building whose doors all read as inside still resolves', !!r2.where);
    rigCell = '3c:Skyrim.esm';
    const r3 = rig().findPlace(String(NAME[first]).toLowerCase());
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
  const box = { mp: { get() { return undefined; } }, console: { log() { } }, Date: Date };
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

// S11 (#8100, #8101): the dungeons with a pick of tiers, by their own names,
// outside their doors, and never into a tier copy. Over the real tier table,
// the real door table and the cells doors.json says each door stands in.
// Each copied room is added the way the content build adds it: a cell of
// Thornswood-Content.esp with its original room's name and a door of its own.
if (NAME && BYDOOR) {
  let tiers = null, doorsJson = null;
  try { tiers = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'dungeon-tiers.json'), 'utf8')); } catch (e) { tiers = null; }
  try { doorsJson = JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'game', 'data', 'doors.json'), 'utf8')); } catch (e) { doorsJson = null; }
  yes('S11 the tier table and doors.json are read', !!tiers && !!doorsJson);
  if (tiers && doorsJson) {
    const places = tiers.places;
    const names = Object.assign({}, NAME);
    const byDoor = Object.assign({}, BYDOOR);
    const copyRooms = {};
    let n = 0x300000;
    places.forEach(function (p) {
      Object.keys(p.copies || {}).forEach(function (t) {
        const cells = p.copies[t].cells;
        Object.keys(cells).forEach(function (orig) {
          names[cells[orig]] = NAME[orig];
          byDoor[(n++).toString(16) + ':Thornswood-Content.esp'] = cells[orig];
          copyRooms[cells[orig].toLowerCase()] = true;
        });
      });
    });
    const interior = {};
    Object.keys(doorsJson.cells).forEach(function (c) { interior[c.toLowerCase()] = !!doorsJson.cells[c].interior; });
    function cellOf(desc) {
      const d = doorsJson.doors[desc];
      if (d) { return d.cell; }
      // A copy's door stands in its copy.
      return byDoor[desc];
    }
    const loot = { TIER_PLACES: places };
    const api3 = rig({ byDoor: byDoor, names: names, cellOf: cellOf, globals: { __thornswoodDungeonLoot: loot } });
    const index = api3.index();
    const byCopy = Object.keys(index).filter(function (k) {
      return (index[k].doors || []).some(function (d) { return copyRooms[String(byDoor[d]).toLowerCase()]; });
    });
    yes('S11 no /tp name leads into a tier copy' + (byCopy.length ? ': ' + byCopy.join(', ') : ''), byCopy.length === 0);

    // Which door a found spot is: the rig's positions carry the door's number.
    function doorAt(where) {
      return where && where.pos ? api3.descs[where.pos[0] - 1] : '';
    }
    places.forEach(function (p) {
      const ways = Object.keys(p.waysIn || {});
      const rooms = [];
      ways.forEach(function (w) { if (rooms.indexOf(p.waysIn[w].room) === -1) rooms.push(p.waysIn[w].room); });
      const asks = [];
      const r = api3.findPlace(p.name.toLowerCase());
      if (rooms.length > 1 && !r.where) {
        const said = r.why || '';
        yes('S11 /tp ' + p.name + ' asks which room, naming each room its ways in open into',
          rooms.every(function (room) { return said.indexOf(NAME[room]) !== -1; }));
        rooms.forEach(function (room) { asks.push(NAME[room]); });
      } else {
        asks.push(p.name);
      }
      asks.forEach(function (ask) {
        const got = api3.findPlace(ask.toLowerCase());
        const door = doorAt(got.where);
        yes('S11 /tp ' + ask + ' lands outside, at ' + (door || got.why),
          !!got.where && !interior[String(got.where.desc).toLowerCase()]);
        if (ways.length) {
          yes('S11 and that door is a way into ' + p.name + ' that the tier table names', ways.indexOf(door) !== -1);
        } else {
          yes('S11 and that door opens into ' + p.name,
            !!doorsJson.doors[door] && p.cells.indexOf(BYDOOR[door]) !== -1);
        }
      });
    });
    // A room of another place with a place's name keeps a name of its own:
    // Skyrim.esm's E3demoBleakFallsBarrow is called Bleak Falls Barrow.
    places.forEach(function (p) {
      Object.keys(NAME).forEach(function (b) {
        if (String(NAME[b]).toLowerCase() !== p.name.toLowerCase() || p.cells.indexOf(b) !== -1) { return; }
        if (copyRooms[b.toLowerCase()] || !Object.keys(BYDOOR).some(function (d) { return BYDOOR[d] === b; })) { return; }
        const k = Object.keys(index).find(function (x) { return index[x].building === b; });
        yes('S11 ' + b + ', another room called ' + p.name + ', is still found, as ' + (k ? index[k].name : 'nothing'),
          !!k && k !== p.name.toLowerCase() && !!api3.findPlace(k).where);
      });
    });
    yes('S11 the copies are still in the door table, so their doors work', Object.keys(byDoor).length > Object.keys(BYDOOR).length);
    yes('S11 /tp redbelly mine is one place, not a list of its copies',
      !!api3.findPlace('redbelly mine').where);
    yes('S11 with no dungeon loot block a room is still found by its name',
      !!rig({ cellOf: cellOf }).findPlace('redbelly mine').where);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
