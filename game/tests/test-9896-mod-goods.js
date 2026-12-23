'use strict';
/*
  test-9896-mod-goods.js

  #9896. Patrick, 21 December 2026, on his page: crafters can make the fishing
  plugin's outfit. The plugin has no recipe for it, and Thornswood-Content.esp
  keeps its five masters, so each recipe there is a shell that makes nothing,
  and Thornswood-Last.esp, which can name the plugin, fills it from
  game/data/mod-goods.json. A mod's tomes are the same (test-9612-mod-tomes.js).

    1  the list: the hat, the clothes and the boots, of the fishing plugin, at
       the loom, for thread and leather (its other rows are #9760's giant
       pieces, test-9760-mod-recipes.js); 2 to 4 hold every row
    2  the content plugin writes each as a disabled shell, and the topic
       refuses a row whose id is not its editor id's own
    3  the last plugin fills each shell, checks it on the read-back, and
       refuses a shell that is not disabled, a good the load order lacks and an
       input that is not the game's own
    4  the recipe table reads the shells the same way before Last is built

  Synthetic records only; no game data. Read only.

      node game\tests\test-9896-mod-goods.js
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const REPO = path.join(__dirname, '..', '..');
function read(rel) { return fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n'); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

// --------------------------------------------------------------- 1. the list
const FISH = 'ccBGSSSE001-Fish.esm';
const THREAD = '6ce001:Update.esm', LEATHER = 'db5d2:Skyrim.esm', LOOM = '6ce000:Update.esm';
const MCE = 'MoreCraftableEquipment.esp';
const GOODS = JSON.parse(read('game/data/mod-goods.json')).goods;
// The fishing plugin's rows; the list has More Craftable Equipment's giant
// pieces too (#9760, test-9760-mod-recipes.js), and the builders below are
// held to every row.
const FISHING = GOODS.filter(function (g) { return g.makes.endsWith(':' + FISH); });
const seen = FISHING.map(function (g) {
  return g.name + ' ' + g.makes + ' ' + g.inputs.map(function (i) { return i[0] + 'x' + i[1]; }).join('+');
});
yes('1 the fishing plugin\'s rows are its hat, clothes and boots, each for what a plain one takes',
    JSON.stringify(seen) === JSON.stringify([
      'Fishing Hat 8e4:' + FISH + ' ' + THREAD + 'x2',
      'Fishing Clothes 8e2:' + FISH + ' ' + THREAD + 'x4',
      'Fishing Boots 8e1:' + FISH + ' ' + LEATHER + 'x1+' + THREAD + 'x1']));
yes('1 each of those is made at the loom', FISHING.every(function (g) { return g.bench === LOOM; }));

// ------------------------------------------- 2 and 3. the two plugin builders
function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', cwd: REPO });
    if (!p.error) { return p; }
  }
  return { stdout: '', stderr: 'no python on this machine' };
}
const dump = python(['-I', '-c', `
import ast, copy, importlib.util, json, os, sys, tempfile
from types import SimpleNamespace
def module(name, rel):
    spec = importlib.util.spec_from_file_location(name, rel)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
sys.path.insert(0, "scripts/mods")
C = module("content_9896", "scripts/mods/Add-ContentRecords.py")
T = module("goods_9896", "scripts/mods/content_records/mod_goods.py")
L = module("last_9896", "scripts/mods/Build-LastPlugin.py")
doc = json.load(open("game/data/mod-goods.json", encoding="utf-8"))
out = {"shells": [], "refused": []}
for r in T.records(C):
    f = {}
    for t, b in C.subrecords(r.bytes()[24:]): f.setdefault(t.decode(), []).append(b.hex())
    out["shells"].append({"tag": r.tag.decode(), "fid": r.fid, "edid": r.editor_id(), "f": f})
out["neverTrue"] = C.NEVER_TRUE.hex()
bad = copy.deepcopy(doc); bad["goods"][0]["recipe"] = "800:Thornswood-Content.esp"
h, p = tempfile.mkstemp(); os.close(h)
with open(p, "w", encoding="utf-8") as f: json.dump(bad, f)
try: T.rows(C, p)
except SystemExit: out["refused"].append("id")
os.unlink(p)
class Plugin:
    def __init__(self, name, masters, index):
        self.name, self.masters, self.index, self.records = name, masters, index, {}
    def data(self, e): return self.records[e.fid]
    def add(self, tag, fid, data):
        self.records[fid] = data
        return SimpleNamespace(fid=fid, pi=self.index, tag=tag, flags=0)
def fixture():
    content = Plugin(C.PLUGIN, list(C.PLUGIN_MASTERS), 0)
    mods = {}
    win = {}
    for r in T.records(C):
        win[(b"COBJ", (C.PLUGIN.lower(), r.fid & 0xFFFFFF))] = content.add(b"COBJ", r.fid, r.bytes()[24:])
    for g in doc["goods"]:
        name = g["makes"].split(":")[1]
        mod = mods.setdefault(name, Plugin(name, list(C.PLUGIN_MASTERS), len(mods) + 1))
        win[(g["type"].encode(), L.ref_key(g["makes"]))] = mod.add(g["type"].encode(), (5 << 24) | int(g["makes"].split(":")[0], 16), b"")
    return [content] + list(mods.values()), win
rn = L.Renumber()
rn.masters = ["skyrim.esm", "update.esm", "dawnguard.esm", "hearthfires.esm", "dragonborn.esm", "${FISH.toLowerCase()}", "${MCE.toLowerCase()}", C.PLUGIN.lower()]
plugins, win = fixture()
out["filled"] = [[[t.decode(), b.hex()] for t, b in L.mod_good_pairs(row, rn)] for row in L.mod_good_entries(doc, plugins, win)]
first = doc["goods"][0]
def refuses(what, d, plugins, win):
    try: L.mod_good_entries(d, plugins, win)
    except ValueError: out["refused"].append(what)
plugins, win = fixture(); del win[(first["type"].encode(), L.ref_key(first["makes"]))]
refuses("good", doc, plugins, win)
plugins, win = fixture(); e = win[(b"COBJ", L.ref_key(first["recipe"]))]
plugins[0].records[e.fid] = L.pack_subrecords([(t, b) for t, b in L.subrecords(plugins[0].records[e.fid]) if t != b"CTDA"])
refuses("enabled", doc, plugins, win)
bad = copy.deepcopy(doc); bad["goods"][0]["inputs"] = [["8a2:${FISH}", 1]]
plugins, win = fixture()
refuses("input", bad, plugins, win)
# The build and its read-back each make the plan from the record types they
# load themselves, so it is made here from those alone.
tree = ast.parse(open("scripts/mods/Build-LastPlugin.py", encoding="utf-8").read())
def loaded(fn, name):
    f = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == fn)
    e = next(n.value.args[1] for n in ast.walk(f) if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") == name)
    return eval(compile(ast.Expression(e), fn, "eval"), vars(L))
for fn, name in (("build", "win"), ("verify", "source_win")):
    types = loaded(fn, name)
    plugins, win = fixture()
    try: out[fn] = len(L.mod_good_entries(doc, plugins, {k: e for k, e in win.items() if k[0] in types}))
    except ValueError as e: out[fn] = str(e)
print(json.dumps(out))
`]);
let D = null;
try { D = JSON.parse(dump.stdout); } catch (e) { D = null; }
yes('2 the content and last builders load and write the goods', !!D);
if (!D) { console.log(dump.stderr); done(); return; }

function u32(hex) { return Buffer.from(hex, 'hex').readUInt32LE(0); }
yes('2 the content plugin writes one shell per row, at its form id',
    D.shells.length === GOODS.length && D.shells.every(function (s, i) {
      return s.tag === 'COBJ' && s.edid === GOODS[i].editorId && (s.fid & 0xFFFFFF) === parseInt(GOODS[i].recipe, 16);
    }));
yes('2 each makes nothing: no input, no bench, no output, and the condition that is never true',
    D.shells.every(function (s) {
      return !s.f.CNTO && u32(s.f.COCT[0]) === 0 && u32(s.f.CNAM[0]) === 0 && u32(s.f.BNAM[0]) === 0 &&
        (s.f.CTDA || []).length === 1 && s.f.CTDA[0] === D.neverTrue;
    }));
yes('2 a row whose id is not its editor id\'s own stops the build', D.refused.includes('id'));

const MASTER = { 'Skyrim.esm': 0, 'Update.esm': 1 };
MASTER[FISH] = 5;
MASTER[MCE] = 6;
function gid(desc) { const p = desc.split(':'); return ((MASTER[p[1]] << 24) | parseInt(p[0], 16)) >>> 0; }
yes('3 each shell is filled with the row\'s inputs, making one of its good at its bench',
    D.filled.length === GOODS.length && D.filled.every(function (pairs, i) {
      const g = GOODS[i];
      const get = function (tag) { return pairs.filter(function (p) { return p[0] === tag; }).map(function (p) { return p[1]; }); };
      const inputs = get('CNTO').map(function (h) { const b = Buffer.from(h, 'hex'); return b.readUInt32LE(0) + 'x' + b.readInt32LE(4); });
      return JSON.stringify(inputs) === JSON.stringify(g.inputs.map(function (n) { return gid(n[0]) + 'x' + n[1]; })) &&
        u32(get('COCT')[0]) === g.inputs.length && u32(get('CNAM')[0]) === gid(g.makes) &&
        u32(get('BNAM')[0]) === gid(g.bench) && get('NAM1')[0] === '0100' && !get('CTDA').length &&
        Buffer.from(get('EDID')[0], 'hex').toString('latin1') === g.editorId + '\0';
    }));
yes('3 a good the load order lacks stops the build', D.refused.includes('good'));
yes('3 so does a shell that is not disabled', D.refused.includes('enabled'));
yes('3 and an input that is not the game\'s own', D.refused.includes('input'));
yes('3 the build loads every record the goods need', D.build === GOODS.length);
yes('3 and so does its read-back', D.verify === GOODS.length);
const last = read('scripts/mods/Build-LastPlugin.py');
yes('3 the build writes the override for every row and checks each against the list afterwards',
    /for row in mod_goods:\n[\s\S]*?pack_subrecords\(mod_good_pairs\(row, rn\)\)/.test(last) &&
    /mod good recipe %s is not what game\/data\/mod-goods\.json gives it/.test(last));

// -------------------------------------------------- 4. the recipe table
const rb = read('scripts/dev/Build-RecipeTable.ps1');
const at = rb.indexOf('function Use-ModGoodRecipes'), end = rb.indexOf('\nOk ("{0} goods of a mod', at);
yes('4 the recipe table reads the shells before Last is built', at > 0 && end > at);
if (at > 0 && end > at) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-9896-'));
  const file = path.join(tmp, 'use-mod-goods.ps1');
  fs.writeFileSync(file, [
    "$ErrorActionPreference = 'Stop'",
    rb.slice(at, end),
    "$goods = ([IO.File]::ReadAllText('" + path.join(REPO, 'game', 'data', 'mod-goods.json').replace(/'/g, "''") + "') | ConvertFrom-Json -AsHashtable).goods",
    '$recipes = [ordered]@{}',
    'foreach ($g in $goods) { $recipes[[string]$g.recipe] = [pscustomobject]@{ Edid = [string]$g.editorId; OutDesc = ""; BenchDesc = ""; Count = 0; InputList = @(); Inputs = 0; Coct = 0; Conditions = @("never") } }',
    '$n = Use-ModGoodRecipes $recipes $goods',
    '$rows = foreach ($k in $recipes.Keys) { $r = $recipes[$k]; [pscustomobject]@{ recipe = $k; out = $r.OutDesc; bench = $r.BenchDesc; count = $r.Count; coct = $r.Coct; conds = @($r.Conditions).Count; inputs = @($r.InputList | ForEach-Object { $_.Desc + "x" + $_.Count }) -join "," } }',
    '$recipes[[string]$goods[0].recipe].Edid = "SomethingElse"',
    '$refused = $false; try { [void](Use-ModGoodRecipes $recipes $goods) } catch { $refused = $true }',
    '@{ n = $n; rows = @($rows); refused = $refused } | ConvertTo-Json -Depth 4 -Compress'
  ].join('\n'));
  const p = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', file], { encoding: 'utf8' });
  fs.rmSync(tmp, { recursive: true, force: true });
  let R = null;
  try { R = JSON.parse(p.stdout); } catch (e) { R = null; }
  if (!R) { console.log(p.stderr || p.stdout); }
  yes('4 and gives each its good, inputs and bench, with no condition',
      !!R && R.n === GOODS.length && R.rows.every(function (r, i) {
        const g = GOODS[i];
        return r.recipe === g.recipe && r.out === g.makes && r.bench === g.bench && r.count === 1 &&
          r.coct === g.inputs.length && r.conds === 0 &&
          r.inputs === g.inputs.map(function (n) { return n[0] + 'x' + n[1]; }).join(',');
      }));
  yes('4 a shell under another name stops it', !!R && R.refused === true);
}
done();
