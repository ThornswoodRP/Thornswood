'use strict';
/*
  test-9215-scrimshaw.js

  #9215. Hunterborn's Scrimshaw, where a Hunter makes bone goods, stands
  beside the tanning rack of each of the nine towns (Patrick's scrimshaw A on
  his page, 21 Dec 2026). Its record is Hunterborn.esp's, which is not a
  master of Thornswood-Content.esp, so the content plugin cannot place it and
  the server stands it, the way it stands North Keep's cooking pot (#6893).

    A  scripts/dev/Build-StationSites.py has the scrimshaw kind (Hunterborn's
       _DS_FURN_Scrimshaw, 25c08), one site at each of the nine forges the
       woodworking benches stand at, each stood by the server.
    B  The anchor rule, run on a stand-in world: the tanning rack nearest the
       forge, in the forge's worldspace, within 2,000 units; a rack in
       another worldspace, one too far, one switched off and furniture that
       is no tanning rack are passed over.
    C  The server-stand rule takes a station whose record the content plugin
       cannot place, in a cell it could; and Build-WoodworkingBenches.py
       writes an outdoor row with its worldspace, as the server names it.

  Read only. Needs python3.

      node game\tests\test-9215-scrimshaw.js
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const station = read('scripts/dev/Build-StationSites.py');
const benches = read('scripts/dev/Build-WoodworkingBenches.py');

// ------------------------------------------------------------- A. the kind --
yes('A1 the scrimshaw kind is Hunterborn\'s _DS_FURN_Scrimshaw (25c08)',
  /'scrimshaw': \{'base': 0x25C08, 'plugin': 'Hunterborn\.esp', 'edid': '_DS_FURN_Scrimshaw'/.test(station));
const FORGES = { whiterun: 'c430a:Skyrim.esm', solitude: '4e3e9:Skyrim.esm', windhelm: 'f7798:Skyrim.esm',
  markarth: '514d8:Skyrim.esm', riften: '53481:Skyrim.esm', falkreath: '99b8a:Skyrim.esm',
  dawnstar: 'cadf6:Skyrim.esm', morthal: '24588:JKs Skyrim.esp', riverwood: 'd6987:Skyrim.esm' };
const missing = Object.keys(FORGES).filter((t) => !new RegExp("'scrimshaw-" + t + "': \\{'kind': 'scrimshaw', 'where': '[A-Za-z]+', 'point': '" +
  FORGES[t].replace(/\./g, '\\.') + "', 'ref': None, 'stand': 'server'\\}").test(station));
yes('A2 one site at each of the nine forges, stood by the server' + (missing.length ? ' (not ' + missing.join(', ') + ')' : ''),
  missing.length === 0 && (station.match(/'scrimshaw-[a-z]+': \{/g) || []).length === 9);
let tables = '';
try { tables = read('game/gamemode-tables/WOODWORKING_BENCHES.json'); } catch (e) { tables = ''; }
if (tables) {
  const forges = Object.values(JSON.parse(tables)).map((v) => v.forge).sort();
  yes('A3 those are the forges the woodworking benches stand at', JSON.stringify(forges) === JSON.stringify(Object.values(FORGES).sort()));
}
yes('A4 the kind has its rule, which names Patrick\'s answer', /'scrimshaw': \('One beside the tanning rack nearest the public forge/.test(station) &&
  /scrimshaw A on his page, #9215/.test(station));

// --------------------------------------------- B and C, on a stand-in world --
const driver = `
import importlib.util, json, sys
sys.argv = ['x']
spec = importlib.util.spec_from_file_location('st', 'scripts/dev/Build-StationSites.py')
st = importlib.util.module_from_spec(spec); spec.loader.exec_module(st)
RACK_KW, FORGE_KW = ('skyrim.esm', 0x10), ('skyrim.esm', 0x11)
WR, TAM = ('world', ('skyrim.esm', 0x1A26F)), ('world', ('skyrim.esm', 0x3C))
class World:
    kywd = {RACK_KW: 'CraftingTanningRack', FORGE_KW: 'CraftingSmithingForge'}
    bases = {('skyrim.esm', 0x100): ('FURN', 'CraftingTanningRackMarker', None, [RACK_KW]),
             ('skyrim.esm', 0x101): ('FURN', 'CraftingSmithingForge', None, [FORGE_KW]),
             ('skyrim.esm', 0x102): ('STAT', 'TanningRackStatic', None, [])}
    def desc(self, k): return '%x:%s' % (k[1], {'skyrim.esm': 'Skyrim.esm'}[k[0]])
def ref(base, x, y, space=WR, flags=0):
    return {'base': ('skyrim.esm', base), 'pos': (x, y, 0.0), 'space': space, 'flags': flags, 'xesp': None, 'rot': (0, 0, 0)}
class First: pass
first = First()
first.refs = {('skyrim.esm', 0xc430a): ref(0x101, 0, 0)}
first.pool = {('skyrim.esm', 0xa1): ref(0x100, 900, 0), ('skyrim.esm', 0xa2): ref(0x100, 300, 0),
              ('skyrim.esm', 0xa3): ref(0x100, 100, 0, space=TAM), ('skyrim.esm', 0xa4): ref(0x100, 2500, 0),
              ('skyrim.esm', 0xa5): ref(0x100, 50, 0, flags=0x800), ('skyrim.esm', 0xa6): ref(0x101, 10, 0),
              ('skyrim.esm', 0xa7): ref(0x102, 20, 0)}
s = dict(st.SITES['scrimshaw-whiterun'])
got = st.anchors_for('scrimshaw-whiterun', s, World(), first, {})
out = {'anchors': [World().desc(k) for k, r in got] if isinstance(got, list) else got}
first.pool = {('skyrim.esm', 0xa4): ref(0x100, 2500, 0)}
out['none'] = st.anchors_for('scrimshaw-whiterun', s, World(), first, {})
print(json.dumps(out))
`;
const run = spawnSync('python3', ['-I', '-c', driver], { cwd: ROOT, encoding: 'utf8' });
let got = null;
try { got = JSON.parse(String(run.stdout).trim().split('\n').pop()); } catch (e) { got = null; }
yes('B0 the anchor rule runs on a stand-in world' + (got ? '' : ': ' + String(run.stderr).trim().split('\n').slice(-2).join(' / ')), !!got);
if (got) {
  yes('B1 the tanning racks within 2,000 units of the forge in its worldspace, nearest first (' + JSON.stringify(got.anchors) + ')',
    JSON.stringify(got.anchors) === JSON.stringify(['a2:Skyrim.esm', 'a1:Skyrim.esm']));
  yes('B2 none within reach says so (' + got.none + ')', got.none === 'no tanning rack stands within 2000 units of the forge');
}
yes('C1 a station whose record the content plugin cannot place is stood by the server in any cell',
  /if s\.get\('stand'\) == 'server' and kind\.get\('plugin', CONTENT\) not in MASTERS \+ \[CONTENT\]:\s*\n[^\n]*\n[^\n]*\n\s*ok, words = True, \('stood by the server at start: its record is in %s/.test(station));
yes('C2 an outdoor row the server stands names its worldspace, as the server does',
  /cell, want = \(world\.desc\(r\['world'\]\) if r and r\['world'\] else ''\), row\['space'\]\s*\n\s*right = bool\(r\) and not r\['interior'\]/.test(benches) &&
  /'cell': want, 'pos': row\['pos'\]/.test(benches));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
