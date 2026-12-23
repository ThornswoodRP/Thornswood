// test-8583-hagraven-altar.js
//
// #8583, the Forsworn's place. Patrick, 13 December 2026, A on
// q-8583-teachers: a faction's own place is its semester and teaches its
// list's master spells without their tomes, as the College's study desks
// are the College's. The Volkihar Clan's is the Blood Chalice in Volkihar
// Keep and the Daedric Cults' are the Daedric shrines, both already in the
// world. The Forsworn's is a hagraven altar in Druadach Redoubt Cave, and
// nothing in the load order was one: read on the box on 21 December, no
// editor id matches HagravenAltar, HagravenShrine, HagravenTotem and the
// like, and in the cave only its chests, a Shrine of Arkay and a map can be
// pressed. Skyrim's hagraven dressing is all statics.
//
// Root cause: no object at the Forsworn's den raised a press the server could
// answer as their place, so their semester and their tome-free master spells
// could not be reached there.
//
// This proves:
//   1. the content builder writes the altar: an activator wearing Skyrim's
//      HagravenBloodbowl01 with that mesh's bounds, its crosshair saying
//      Study, at its own form id, named by a row of the plugin's
//      description, which still fits its 512 bytes; and the placements
//      writer knows it for a station; and nothing the plugin makes itself
//      wears a body model Patrick had taken out of the world (#8646), which
//      Build-LastPlugin.py stops on once it is placed (#9902)
//   2. the station builder has the kind and the one site, in Druadach
//      Redoubt Cave, anchored on the hagravens' own dressing there, under a
//      placement id no other site uses
//   3. the server answers a press of that base as the Forsworn's altar
//      (the client presses it once, #9022, so no list tells it so)
//   4. once the stations are measured, the table places it or says why not
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..', '..');
const CR = String.fromCharCode(13);
function read(rel) { return fs.readFileSync(path.join(REPO, rel), 'utf8').split(CR).join(''); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8' });
    if (!p.error) { return p; }
  }
  return { stdout: '', stderr: 'no python on this machine' };
}

// ------------------------------------------------- 1. the content record
const dump = python(['-I', '-c', [
  'import importlib.util, json, sys',
  'spec = importlib.util.spec_from_file_location("content", sys.argv[1])',
  'c = importlib.util.module_from_spec(spec); spec.loader.exec_module(c)',
  'out, worn = [], []',
  'for r in c.needs_records():',
  '    f = {}',
  '    for t, b in c.subrecords(r.bytes()[24:]): f.setdefault(t.decode(), []).append(b.hex())',
  '    if "MODL" in f: worn.append([r.editor_id(), f["MODL"][0]])',
  '    if r.tag != b"ACTI": continue',
  '    out.append({"fid": r.fid, "edid": r.editor_id(), "f": f})',
  'print(json.dumps({"acti": out, "worn": worn, "unnamed": c.description_of(["ACTI ThornswoodActivatorHagravenAltar"])[1],',
  '                  "widest": len(c.longest_description()), "most": c.DESCRIPTION_MOST,',
  '                  "altar": c.HAGRAVEN_ALTAR, "station": c.HAGRAVEN_ALTAR in c.STATION_BASES}))'
].join('\n'), path.join(REPO, 'scripts', 'mods', 'Add-ContentRecords.py')]);
let C = null;
try { C = JSON.parse(dump.stdout); } catch (e) { C = null; }
yes('1 the content builder loads and writes its activators', !!C);
if (!C) { console.log(dump.stderr); done(); return; }

function text(hex) { return hex ? Buffer.from(hex, 'hex').toString('latin1').replace(/\0+$/, '') : ''; }
const altar = C.acti.filter(function (r) { return r.edid === 'ThornswoodActivatorHagravenAltar'; })[0];
yes('1 the altar is an activator at its own form id, 18033 of the content plugin',
    !!altar && C.altar === 0x5018033 && altar.fid === C.altar &&
    C.acti.filter(function (r) { return r.fid === C.altar; }).length === 1);
yes('1 it wears Skyrim\'s HagravenBloodbowl01, is called Hagraven Altar, and the crosshair says Study',
    !!altar && text(altar.f.MODL[0]) === 'Clutter\\Hagraven\\HagravenBloodbowl01.nif' &&
    text(altar.f.FULL[0]) === 'Hagraven Altar' && text(altar.f.RNAM[0]) === 'Study');
const ob = altar && altar.f.OBND ? Buffer.from(altar.f.OBND[0], 'hex') : null;
const obnd = ob ? [0, 2, 4, 6, 8, 10].map(function (i) { return ob.readInt16LE(i); }) : [];
yes('1 with the bounds Skyrim\'s own static of that mesh carries (STAT acafc): ' + obnd.join(' '),
    obnd.join(',') === '-24,-24,-6,24,24,68');
const bodies = new Set(JSON.parse(read('game/data/last-plugin-policy.json')).corpses.models.map(function (m) { return m.toLowerCase(); }));
const wearing = C.worn.filter(function (w) { return bodies.has(text(w[1]).replace(/\\/g, '/').toLowerCase()); });
yes('1 none of the ' + C.worn.length + ' records with a model that the plugin makes itself wears a body (' + bodies.size + ' models)' +
    wearing.map(function (w) { return ' ' + w[0]; }).join(''), C.worn.length > 0 && bodies.size > 0 && wearing.length === 0);
yes('1 the plugin\'s description has words for it, and the widest description still fits (' + C.widest + ' of ' + C.most + ')',
    C.unnamed.length === 0 && C.widest + 1 <= C.most);
yes('1 the placements writer counts it a station, so a row of the table places it', C.station === true);

// ------------------------------------------------- 2. the station builder
const builder = read('scripts/dev/Build-StationSites.py');
yes('2 the kind: base 18033, its editor id, a rule naming Patrick\'s A',
    /'altar': \{'base': 0x18033, 'edid': 'ThornswoodActivatorHagravenAltar', 'name': 'hagraven altar',/.test(builder) &&
    /'altar': \('One in Druadach Redoubt Cave[^]*?A on q-8583-teachers, #8583/.test(builder));
const site = /'altar-forsworn': \{'kind': 'altar', 'where': '([^']+)', 'room': '([^']+)',\s*'anchors': \[([^\]]+)\], 'ref': (0x[0-9A-Fa-f]+)\}/.exec(builder);
yes('2 one site, in Druadach Redoubt Cave (4401b of Skyrim.esm), on the skeever\'s head and the hut\'s bones the hagravens set out',
    !!site && site[2] === '4401b:Skyrim.esm' && site[3] === "'83b9b:Skyrim.esm', '78700:Skyrim.esm'");
const refs = [];
builder.replace(/'ref': (0x[0-9A-Fa-f]+)/g, function (m, n) { refs.push(parseInt(n, 16)); return m; });
yes('2 its placement id is its own: no other site has ' + (site ? site[4] : '?'),
    !!site && refs.filter(function (n) { return n === parseInt(site[4], 16); }).length === 1);
yes('2 an anchor must be placed, in the room, and the hagravens\' own dressing',
    /if kind == 'altar':[^]*?not b\[1\]\.startswith\('Hagraven'\)[^]*?r\['space'\] != \('cell', key_of\(s\['room'\]\)\)/.test(builder));

// ------------------------------------------------- 3. the server's press
const acts = read('game/gamemode/scripted-activators.ts');
yes('3 the server answers the altar as the Forsworn\'s',
    /'18033:Thornswood-Content\.esp': \{ title: 'The Hagraven Altar', tradition: 'forsworn' \}/.test(acts) &&
    /else if \(FACTION_ALTARS\[baseDesc\]\)/.test(acts));
const prog = read('game/gamemode/progression.ts');
yes('3 the Forsworn are a tradition with their own list', /forsworn: \{\s*name: 'the Forsworn', leader: 'Forsworn Leader'/.test(prog));

// ------------------------------------------------- 4. the measured table
const table = JSON.parse(read('game/data/station-sites.json'));
if (!table.kinds || !table.kinds.altar) {
  // The stations are measured on the box over a build that holds the altar
  // (Build-Content -Stations); until then the table has no altar kind and
  // the plugin places none.
  yes('4 the table has not been measured with the altar yet, and places none',
      !Object.keys(table.sites || {}).some(function (k) { return table.sites[k].kind === 'altar'; }));
} else {
  const placed = Object.keys(table.sites).filter(function (k) { return table.sites[k].kind === 'altar'; });
  const left = Object.keys(table.skipped || {}).filter(function (k) { return table.skipped[k].kind === 'altar'; });
  yes('4 the table has the kind at base 18033, and the one site placed or left out with why',
      table.kinds.altar.base === '18033:Thornswood-Content.esp' && placed.length + left.length === 1);
  placed.forEach(function (k) {
    const r = table.sites[k];
    yes('4 it stands in Druadach Redoubt Cave, under 18158', r.space === '4401b:Skyrim.esm' && r.interior === true &&
        r.ref === '18158:Thornswood-Content.esp');
  });
}

done();
