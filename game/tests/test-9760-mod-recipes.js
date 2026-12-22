'use strict';
/*
  test-9760-mod-recipes.js

  #9760. Patrick, 22 December 2026, A on q-9760-missing-ingredients: the
  Tailor makes More Craftable Equipment's three unfitted giant pieces from
  hides, which its Giant Clothes, Boots and Bracers ask for and nothing made.
  game/data/mod-recipes.json is the list. Thornswood-Content.esp keeps its
  five masters, so each recipe there is a shell that makes nothing, and
  Thornswood-Last.esp, which can name the mod, fills it, as the tomes of a
  mod's spells are (test-9612-mod-tomes.js).

    1  the list: three rows, each the form id its editor id gives, each made
       of Leather and Leather Strips at the tanning rack, making its piece
    2  every row is the Haberdasher's, at a rank, and not cut
    3  the content plugin writes each as a disabled shell, named in its
       description
    4  the last plugin fills each shell with its row, and refuses a shell
       that is not the disabled one or an output the load order lacks
    5  the recipe table reads the shells the same way before Last is built

  Synthetic records only; no game data. Read only.

      node game\tests\test-9760-mod-recipes.js
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const REPO = path.join(__dirname, '..', '..');
function read(rel) { return fs.readFileSync(path.join(REPO, rel), 'utf8'); }

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

const ROWS = JSON.parse(read('game/data/mod-recipes.json')).recipes;
const MCE = 'MoreCraftableEquipment.esp';
const LEATHER = 'db5d2:Skyrim.esm', STRIPS = '800e4:Skyrim.esm', TANNING_RACK = '7866a:Skyrim.esm';

function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', cwd: REPO });
    if (!p.error) { return p; }
  }
  return { stdout: '', stderr: 'no python on this machine' };
}

// --------------------------------------------------------------- 1. the list
yes('1 the list holds the three unfitted giant pieces',
    ROWS.length === 3 && ROWS.map(function (r) { return r.out; }).join(',') ===
      ['889', '88a', '88b'].map(function (o) { return o + ':' + MCE; }).join(','));
yes('1 each is Leather and Leather Strips at the tanning rack',
    ROWS.every(function (r) {
      return r.bench === TANNING_RACK && r.inputs.length === 2 && r.inputs[0].item === LEATHER &&
        r.inputs[1].item === STRIPS && r.inputs.every(function (i) { return i.count >= 1; });
    }));
const ids = python(['-I', 'scripts/mods/content_ids.py'].concat(ROWS.map(function (r) { return r.editorId; })));
yes('1 each recipe is the form id its editor id gives',
    ROWS.every(function (r) {
      const id = r.recipe.split(':')[0];
      return r.recipe.endsWith(':Thornswood-Content.esp') && new RegExp('\\b0*' + id + '\\b', 'i').test(ids.stdout);
    }));

// ------------------------------------------------- 2. owners, ranks and cuts
const owners = JSON.parse(read('records/recipe-owners.json'));
yes('2 every row is the Haberdasher\'s, at a rank',
    ROWS.every(function (r) {
      const o = owners.owner[r.editorId], k = owners.rank[r.editorId];
      return o && o.Owner === 'Tailor' && o.Half === 'Haberdasher' && k && ['novice', 'advanced', 'expert', 'master'].indexOf(k.Rank) >= 0;
    }));
// New rows are kept by the content build that first makes them, so a laid
// build from before them has not heard of them yet; none may be on the cut list.
const cut = JSON.parse(read('game/data/cut-items.json')).items.map(function (r) { return r.id; });
yes('2 no recipe is on the cut list', ROWS.every(function (r) { return cut.indexOf(r.recipe) < 0; }));

// ------------------------------------------- 3 and 4. the two plugin builders
const dump = python(['-I', '-c', [
  'import importlib.util, json, struct, sys',
  'from types import SimpleNamespace',
  'def module(name, rel):',
  '    spec = importlib.util.spec_from_file_location(name, rel)',
  '    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m',
  'sys.path.insert(0, "scripts/mods")',
  'C = module("content_9760", "scripts/mods/Add-ContentRecords.py")',
  'L = module("last_9760", "scripts/mods/Build-LastPlugin.py")',
  'made = C.topics()["mod_recipe_shells"].records(C.helpers())',
  'out = {"shells": []}',
  'for r in made:',
  '    f = {}',
  '    for t, b in C.subrecords(r.bytes()[24:]): f.setdefault(t.decode(), []).append(b.hex())',
  '    out["shells"].append({"tag": r.tag.decode(), "fid": r.fid, "edid": r.editor_id(), "f": f})',
  'out["unnamed"] = C.description_of(["COBJ " + s["edid"] for s in out["shells"]])[1]',
  'out["neverTrue"] = C.NEVER_TRUE.hex()',
  'out["same"] = C.NEVER_TRUE == L.NEVER_TRUE',
  'class Plugin:',
  '    def __init__(self, name, masters, index):',
  '        self.name, self.masters, self.index, self.records = name, masters, index, {}',
  '    def owner(self, fid): return (self.masters + [self.name])[fid >> 24]',
  '    def gid(self, fid): return (self.owner(fid).lower(), fid & 0xffffff)',
  '    def data(self, e): return self.records[e.fid]',
  '    def add(self, tag, fid, data):',
  '        self.records[fid] = data',
  '        return SimpleNamespace(fid=fid, pi=self.index, tag=tag, flags=0)',
  'doc = json.load(open("game/data/mod-recipes.json", encoding="utf-8"))',
  'def fixture():',
  '    mce = Plugin("' + MCE + '", list(C.PLUGIN_MASTERS), 0)',
  '    content = Plugin(C.PLUGIN, list(C.PLUGIN_MASTERS), 1)',
  '    win = {}',
  '    for r in made:',
  '        e = content.add(b"COBJ", r.fid, r.bytes()[24:])',
  '        win[(b"COBJ", (C.PLUGIN.lower(), r.fid & 0xFFFFFF))] = e',
  '    for row in doc["recipes"]:',
  '        obj = int(row["out"].split(":")[0], 16)',
  '        e = mce.add(b"MISC", (5 << 24) | obj, b"")',
  '        win[(b"MISC", L.ref_key(row["out"]))] = e',
  '    return [mce, content], win',
  'plugins, win = fixture()',
  'rows = L.mod_recipe_entries(doc, plugins, win)',
  'rn = L.Renumber(); rn.masters = ["skyrim.esm", "update.esm", "dawnguard.esm", "hearthfires.esm", "dragonborn.esm",',
  '                                 "' + MCE.toLowerCase() + '", C.PLUGIN.lower()]',
  'out["filled"] = []',
  'for row in rows:',
  '    pairs = L.mod_recipe_pairs(row, rn)',
  '    out["filled"].append({"recipe": row["recipe"], "pairs": [[t.decode(), b.hex()] for t, b in pairs]})',
  'out["mce"] = rn.masters.index("' + MCE.toLowerCase() + '")',
  'refused = []',
  'plugins, win = fixture()',
  'first = doc["recipes"][0]',
  'del win[(b"MISC", L.ref_key(first["out"]))]',
  'try: L.mod_recipe_entries(doc, plugins, win)',
  'except ValueError: refused.append("no output")',
  'plugins, win = fixture()',
  'e = win[(b"COBJ", L.ref_key(first["recipe"]))]',
  'plugins[1].records[e.fid] = L.pack_subrecords([(t, b) for t, b in L.subrecords(plugins[1].records[e.fid]) if t != b"CTDA"])',
  'try: L.mod_recipe_entries(doc, plugins, win)',
  'except ValueError: refused.append("enabled shell")',
  'plugins, win = fixture()',
  'empty = json.loads(json.dumps(doc)); empty["recipes"][0]["inputs"] = []',
  'try: L.mod_recipe_entries(empty, plugins, win)',
  'except ValueError: refused.append("no inputs")',
  'out["refused"] = refused',
  'print(json.dumps(out))'
].join('\n')]);
let D = null;
try { D = JSON.parse(dump.stdout); } catch (e) { D = null; }
yes('3 the content and last builders load and write the recipe records', !!D);
if (!D) { console.log(dump.stderr); done(); return; }

function u32(hex, at) { return Buffer.from(hex, 'hex').readUInt32LE(at || 0); }
yes('3 the content plugin writes three shells, one per row, at its form ids',
    D.shells.length === 3 && D.shells.every(function (s, i) {
      return s.tag === 'COBJ' && s.edid === ROWS[i].editorId && (s.fid & 0xFFFFFF) === parseInt(ROWS[i].recipe, 16);
    }));
yes('3 each makes nothing: no input, no bench, no output, and the condition that is never true',
    D.shells.every(function (s) {
      return !s.f.CNTO && u32(s.f.COCT[0]) === 0 && u32(s.f.CNAM[0]) === 0 && u32(s.f.BNAM[0]) === 0 &&
        (s.f.CTDA || []).length === 1 && s.f.CTDA[0] === D.neverTrue;
    }));
yes('3 every shell is named in the plugin\'s description', D.unnamed.length === 0);
yes('4 the last plugin uses the content plugin\'s never-true condition', D.same === true);

let fillOk = D.filled.length === 3;
D.filled.forEach(function (f, i) {
  const r = ROWS[i];
  const tags = f.pairs.map(function (p) { return p[0]; }).join(' ');
  const cnto = f.pairs.filter(function (p) { return p[0] === 'CNTO'; }).map(function (p) {
    const b = Buffer.from(p[1], 'hex'); return b.readUInt32LE(0).toString(16) + 'x' + b.readInt32LE(4);
  }).join(',');
  const get = function (tag) { return (f.pairs.filter(function (p) { return p[0] === tag; })[0] || [])[1]; };
  const ok = f.recipe === r.recipe && tags === 'EDID COCT CNTO CNTO CNAM BNAM NAM1' &&
    Buffer.from(get('EDID'), 'hex').toString('latin1') === r.editorId + '\0' && u32(get('COCT')) === 2 &&
    cnto === r.inputs.map(function (x) { return x.item.split(':')[0] + 'x' + x.count; }).join(',') &&
    u32(get('CNAM')) === ((D.mce << 24) | parseInt(r.out, 16)) >>> 0 &&
    u32(get('BNAM')) === parseInt(TANNING_RACK, 16) && get('NAM1') === '0100';
  if (!ok) { fillOk = false; console.log('      ' + r.editorId + ' ' + JSON.stringify(f.pairs)); }
});
yes('4 each shell is filled with its row: Leather and Leather Strips at the tanning rack, making its piece', fillOk);
yes('4 an output the load order lacks stops the build', D.refused.indexOf('no output') >= 0);
yes('4 and so does a shell that is not disabled', D.refused.indexOf('enabled shell') >= 0);
yes('4 and so does a row that takes nothing', D.refused.indexOf('no inputs') >= 0);
const last = read('scripts/mods/Build-LastPlugin.py');
yes('4 the build writes the override for every row and checks each against the list afterwards',
    /for row in mod_recipes:\n[\s\S]*?pack_subrecords\(mod_recipe_pairs\(row, rn\)\)/.test(last) &&
    /mod recipe %s is not its inputs at its bench, making its item/.test(last));

// -------------------------------------------------- 5. the recipe table
const rb = read('scripts/dev/Build-RecipeTable.ps1');
const fnAt = rb.indexOf('function Use-ModRecipes(');
const fnEnd = rb.indexOf('\nOk ("{0} of Thornswood\'s own recipes that make a mod', fnAt);
yes('5 the recipe table reads the shells before Last is built', fnAt > 0 && fnEnd > fnAt);
if (fnAt > 0 && fnEnd > fnAt) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    rb.slice(fnAt, fnEnd),
    "$modRecipes = ([IO.File]::ReadAllText('" + path.join(REPO, 'game', 'data', 'mod-recipes.json').replace(/'/g, "''") + "') | ConvertFrom-Json -AsHashtable).recipes",
    '$recipes = [ordered]@{}',
    'foreach ($t in $modRecipes) { $recipes[[string]$t.recipe] = [pscustomobject]@{ Edid = [string]$t.editorId; OutDesc = ""; BenchDesc = ""; Count = 1; InputList = @(); Inputs = 0; Coct = 0; Conditions = @("never") } }',
    '$n = Use-ModRecipes $recipes $modRecipes',
    '$rows = foreach ($k in $recipes.Keys) { $r = $recipes[$k]; [pscustomobject]@{ recipe = $k; out = $r.OutDesc; bench = $r.BenchDesc; count = $r.Count; coct = $r.Coct; conds = @($r.Conditions).Count; inputs = @($r.InputList | ForEach-Object { $_.Desc + "x" + $_.Count }) -join "," } }',
    '$refused = $false',
    'try { Use-ModRecipes ([ordered]@{}) $modRecipes | Out-Null } catch { $refused = $true }',
    '@{ n = $n; rows = @($rows); refused = $refused } | ConvertTo-Json -Depth 4 -Compress'
  ].join('\n');
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tw-9760-'));
  const file = path.join(tmp, 'use-mod-recipes.ps1');
  fs.writeFileSync(file, script);
  const p = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', file], { encoding: 'utf8' });
  fs.rmSync(tmp, { recursive: true, force: true });
  let R = null;
  try { R = JSON.parse(p.stdout); } catch (e) { R = null; }
  if (!R) { console.log(p.stderr || p.stdout); }
  yes('5 and gives each its inputs, bench and piece, one, with no condition',
      !!R && R.n === 3 && R.rows.every(function (r, i) {
        const t = ROWS[i];
        return r.recipe === t.recipe && r.out === t.out && r.bench === TANNING_RACK &&
          r.count === 1 && r.coct === 2 && r.conds === 0 &&
          r.inputs === t.inputs.map(function (x) { return x.item + 'x' + x.count; }).join(',');
      }));
  yes('5 a shell the load order lacks stops the table', !!R && R.refused === true);
}
done();
