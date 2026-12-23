'use strict';
/*
  test-9612-mod-tomes.js

  #9612. Patrick, 20 December 2026, on his page: Odin's own spells are in the
  College book at the rank of their tome's level, and their tomes are written
  at the writing desk and found in the dungeon pile like the base game's.
  game/data/mod-tomes.json is the list. Thornswood-Content.esp keeps its five
  masters, so each recipe there is a shell that makes nothing, and
  Thornswood-Last.esp, which can name Odin, fills it.

    1  the list: 93 tomes, each a spell in the book at the rank its level
       gives and in its school, none of the spells Patrick left out
    2  the loot hands out exactly those tomes, each at its level
    3  every row is the Mage's, of its school, at its rank, and kept
    4  the content plugin writes each as a disabled shell, named in its
       description
    5  the last plugin fills each shell with paper, ink and the rank's soul
       gem at the writing desk, making the tome, and refuses a shell that is
       not the disabled one or a tome the load order lacks
    6  the recipe table reads the shells the same way before Last is built

  Synthetic records only; no game data. Read only.

      node game\tests\test-9612-mod-tomes.js
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const REPO = path.join(__dirname, '..', '..');
// A Windows checkout can hold Windows line ends, which no check here is about.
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

const TOMES = JSON.parse(read('game/data/mod-tomes.json')).tomes;
const RANK_OF_LEVEL = { 0: 'novice', 25: 'advanced', 50: 'advanced', 75: 'expert', 100: 'master' };
const LOOT_KEY = { 0: 'novice', 25: 'apprentice', 50: 'adept', 75: 'expert', 100: 'master' };
const LEFT_OUT = ['Mark and Recall', 'Leaguestep', 'Buried Storage', 'Create Object', 'Command Rune',
                  'Command', 'Subjugate', 'Dominate', 'Captivate', 'Propaganda'];
const ODIN = 'Odin - Skyrim Magic Overhaul.esp';

// --------------------------------------------------------------- 1. the list
const prog = read('game/gamemode/progression.ts');
const book = new Function('return ' + prog.slice(prog.indexOf('var SPELLS = {') + 'var SPELLS = '.length,
  prog.indexOf('\n  };', prog.indexOf('var SPELLS = {')) + 4))();
function inBook(name) {
  for (const school in book) for (const rank in book[school]) {
    if (book[school][rank].indexOf(name) >= 0) return { school: school, rank: rank };
  }
  return null;
}
yes('1 the list holds 93 tomes', TOMES.length === 93);
const odd = TOMES.filter(function (t) {
  const b = inBook(t.spell);
  return !b || b.school !== t.school || b.rank !== t.rank || RANK_OF_LEVEL[t.level] !== t.rank ||
    t.name !== 'Spell Tome: ' + t.spell || !t.tome.endsWith(':' + ODIN);
});
odd.forEach(function (t) { console.log('      ' + t.spell); });
yes('1 each is a spell in the book, in its school, at the rank its tome\'s level gives (0 novice, 25 and 50 advanced, 75 expert, 100 master)',
    odd.length === 0);
yes('1 none of the spells Patrick left out is in the list or the book',
    LEFT_OUT.every(function (n) { return !TOMES.some(function (t) { return t.spell === n; }) && !inBook(n); }));
const recipes = TOMES.map(function (t) { return parseInt(t.recipe, 16); });
// A tome that left the list leaves its shell's id unused (the 18 Odin spells
// that moved to the faction lists on 23 December 2026, q-9569-tradition-spells).
yes('1 the shells are Content\'s, between 24052 and 240ff, once each, in order',
    TOMES.every(function (t, i) {
      return /^[0-9a-f]+:Thornswood-Content\.esp$/.test(t.recipe) && recipes[i] >= 0x24052 && recipes[i] <= 0x240ff &&
        (i === 0 || recipes[i] > recipes[i - 1]);
    }) && new Set(recipes).size === 93);
yes('1 each editor id is a tome recipe\'s, once each',
    TOMES.every(function (t) { return /^ThornswoodRecipeTomeOdin\w+$/.test(t.editorId); }) &&
    new Set(TOMES.map(function (t) { return t.editorId; })).size === 93);

// --------------------------------------------------------------- 2. the loot
const loot = read('game/gamemode/dungeon-loot.ts');
const at = loot.indexOf('var TOMES = {');
const block = loot.slice(at, loot.indexOf('\n  };', at));
const lootOdin = {};
Object.keys(LOOT_KEY).forEach(function (lvl) {
  const key = LOOT_KEY[lvl];
  const m = new RegExp('\\n    ' + key + ': \\[\\n([\\s\\S]*?)\\n    \\]').exec(block);
  const re = /\{ desc: '([0-9a-f]+:Odin - Skyrim Magic Overhaul\.esp)', name: '((?:[^'\\]|\\.)+)' \}/g;
  let e;
  while (m && (e = re.exec(m[1]))) lootOdin[e[1]] = { key: key, name: e[2].replace(/\\(.)/g, '$1') };
});
yes('2 the loot hands out 93 of Odin\'s tomes', Object.keys(lootOdin).length === 93);
yes('2 exactly the list\'s, each named as it is and in the pile of its level',
    TOMES.every(function (t) {
      const l = lootOdin[t.tome];
      return l && l.name === t.name && l.key === LOOT_KEY[t.level];
    }));

// ------------------------------------------------- 3. owners, ranks, kept
const owners = JSON.parse(read('records/recipe-owners.json'));
yes('3 every row is the Mage\'s, its half its school, its rank its rank',
    TOMES.every(function (t) {
      const o = owners.owner[t.editorId], r = owners.rank[t.editorId];
      return o && o.Owner === 'Mage' && o.Half === t.school.charAt(0).toUpperCase() + t.school.slice(1) &&
        r && r.Rank === t.rank;
    }));
const kept = new Set(JSON.parse(read('game/data/cut-kept.json')).ids);
const cut = JSON.parse(read('game/data/cut-items.json')).items.map(function (r) { return r.id; });
yes('3 every recipe is kept, none cut', TOMES.every(function (t) { return kept.has(t.recipe) && cut.indexOf(t.recipe) < 0; }));

// ------------------------------------------- 4 and 5. the two plugin builders
function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', cwd: REPO });
    if (!p.error) { return p; }
  }
  return { stdout: '', stderr: 'no python on this machine' };
}
const dump = python(['-I', '-c', [
  'import importlib.util, json, struct, sys',
  'from types import SimpleNamespace',
  'def module(name, rel):',
  '    spec = importlib.util.spec_from_file_location(name, rel)',
  '    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m',
  'sys.path.insert(0, "scripts/mods")',
  'C = module("content_9612", "scripts/mods/Add-ContentRecords.py")',
  'L = module("last_9612", "scripts/mods/Build-LastPlugin.py")',
  'out = {"shells": []}',
  'for r in C.mod_tome_shells():',
  '    f = {}',
  '    for t, b in C.subrecords(r.bytes()[24:]): f.setdefault(t.decode(), []).append(b.hex())',
  '    out["shells"].append({"tag": r.tag.decode(), "fid": r.fid, "edid": r.editor_id(), "f": f})',
  'out["unnamed"] = C.description_of(["COBJ " + s["edid"] for s in out["shells"]])[1]',
  'out["neverTrue"] = C.NEVER_TRUE.hex()',
  'out["same"] = C.NEVER_TRUE == L.NEVER_TRUE and C.PAPER == L.MOD_TOME_PAPER[1] and C.INKWELL == L.MOD_TOME_INK[1] and \\',
  '    all(C.TOME_SOUL_GEM[k] == L.MOD_TOME_GEM[k][1] for k in C.TOME_SOUL_GEM) and \\',
  '    C.WRITING_DESK_KEYWORD & 0xFFFFFF == L.MOD_TOME_DESK[1]',
  'class Plugin:',
  '    def __init__(self, name, masters, index):',
  '        self.name, self.masters, self.index, self.records = name, masters, index, {}',
  '    def owner(self, fid): return (self.masters + [self.name])[fid >> 24]',
  '    def gid(self, fid): return (self.owner(fid).lower(), fid & 0xffffff)',
  '    def data(self, e): return self.records[e.fid]',
  '    def add(self, tag, fid, data):',
  '        self.records[fid] = data',
  '        return SimpleNamespace(fid=fid, pi=self.index, tag=tag, flags=0)',
  'doc = json.load(open("game/data/mod-tomes.json", encoding="utf-8"))',
  'def fixture():',
  '    odin = Plugin("' + ODIN + '", list(C.PLUGIN_MASTERS), 0)',
  '    content = Plugin(C.PLUGIN, list(C.PLUGIN_MASTERS), 1)',
  '    win = {}',
  '    for r in C.mod_tome_shells():',
  '        e = content.add(b"COBJ", r.fid, r.bytes()[24:])',
  '        win[(b"COBJ", (C.PLUGIN.lower(), r.fid & 0xFFFFFF))] = e',
  '    for t in doc["tomes"]:',
  '        obj = int(t["tome"].split(":")[0], 16)',
  '        e = odin.add(b"BOOK", (5 << 24) | obj, b"")',
  '        win[(b"BOOK", L.ref_key(t["tome"]))] = e',
  '    return [odin, content], win',
  'plugins, win = fixture()',
  'rows = L.mod_tome_entries(doc, plugins, win)',
  'rn = L.Renumber(); rn.masters = ["skyrim.esm", "update.esm", "dawnguard.esm", "hearthfires.esm", "dragonborn.esm",',
  '                                 "' + ODIN.toLowerCase() + '", C.PLUGIN.lower()]',
  'out["filled"] = []',
  'for row in rows:',
  '    pairs = L.mod_tome_pairs(row, rn)',
  '    out["filled"].append({"recipe": row["recipe"], "pairs": [[t.decode(), b.hex()] for t, b in pairs]})',
  'out["odin"] = rn.masters.index("' + ODIN.toLowerCase() + '")',
  'out["content"] = rn.masters.index(C.PLUGIN.lower())',
  'refused = []',
  'plugins, win = fixture()',
  'first = doc["tomes"][0]',
  'del win[(b"BOOK", L.ref_key(first["tome"]))]',
  'try: L.mod_tome_entries(doc, plugins, win)',
  'except ValueError: refused.append("no tome")',
  'plugins, win = fixture()',
  'e = win[(b"COBJ", L.ref_key(first["recipe"]))]',
  'plugins[1].records[e.fid] = L.pack_subrecords([(t, b) for t, b in L.subrecords(plugins[1].records[e.fid]) if t != b"CTDA"])',
  'try: L.mod_tome_entries(doc, plugins, win)',
  'except ValueError: refused.append("enabled shell")',
  'out["refused"] = refused',
  // The read-back after the build (verify) makes the same plan from the
  // record types it loads itself, so the plan is made here from those alone.
  'import ast',
  'tree = ast.parse(open("scripts/mods/Build-LastPlugin.py", encoding="utf-8").read())',
  'back = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "verify")',
  'loads = next(n.value.args[1] for n in ast.walk(back) if isinstance(n, ast.Assign) and',
  '             getattr(n.targets[0], "id", "") == "source_win")',
  'types = eval(compile(ast.Expression(loads), "verify", "eval"), vars(L))',
  'plugins, win = fixture()',
  'try: out["readBack"] = len(L.mod_tome_entries(doc, plugins, {k: e for k, e in win.items() if k[0] in types}))',
  'except ValueError as e: out["readBack"] = str(e)',
  'print(json.dumps(out))'
].join('\n')]);
let D = null;
try { D = JSON.parse(dump.stdout); } catch (e) { D = null; }
yes('4 the content and last builders load and write the tome records', !!D);
if (!D) { console.log(dump.stderr); done(); return; }

function u32(hex, at) { return Buffer.from(hex, 'hex').readUInt32LE(at || 0); }
yes('4 the content plugin writes 93 shells, one per row, at its form ids',
    D.shells.length === 93 && D.shells.every(function (s, i) {
      return s.tag === 'COBJ' && s.edid === TOMES[i].editorId && s.fid === (0x5000000 | parseInt(TOMES[i].recipe, 16));
    }));
yes('4 each makes nothing: no input, no bench, no output, and the condition that is never true',
    D.shells.every(function (s) {
      return !s.f.CNTO && u32(s.f.COCT[0]) === 0 && u32(s.f.CNAM[0]) === 0 && u32(s.f.BNAM[0]) === 0 &&
        (s.f.CTDA || []).length === 1 && s.f.CTDA[0] === D.neverTrue;
    }));
yes('4 every shell is named in the plugin\'s description', D.unnamed.length === 0);
yes('5 the last plugin uses the content plugin\'s paper, ink, soul gems, desk and never-true condition', D.same === true);

const GEM = { novice: 0x2E4E2, advanced: 0x2E4E4, expert: 0x2E4F4, master: 0x2E4FC };
let fillOk = D.filled.length === 93;
D.filled.forEach(function (f, i) {
  const t = TOMES[i];
  const tags = f.pairs.map(function (p) { return p[0]; }).join(' ');
  const cnto = f.pairs.filter(function (p) { return p[0] === 'CNTO'; }).map(function (p) {
    const b = Buffer.from(p[1], 'hex'); return b.readUInt32LE(0) + 'x' + b.readInt32LE(4);
  }).join(',');
  const get = function (tag) { return (f.pairs.filter(function (p) { return p[0] === tag; })[0] || [])[1]; };
  const ok = f.recipe === t.recipe && tags === 'EDID COCT CNTO CNTO CNTO CNAM BNAM NAM1' &&
    Buffer.from(get('EDID'), 'hex').toString('latin1') === t.editorId + '\0' && u32(get('COCT')) === 3 &&
    cnto === [0x33761 + 'x1', 0x4C3C6 + 'x1', GEM[t.rank] + 'x1'].join(',') &&
    u32(get('CNAM')) === ((D.odin << 24) | parseInt(t.tome, 16)) >>> 0 &&
    u32(get('BNAM')) === ((D.content << 24) | 0x24000) >>> 0 && get('NAM1') === '0100';
  if (!ok) { fillOk = false; console.log('      ' + t.editorId); }
});
yes('5 each shell is filled as the College tomes\' recipes are: paper, ink and its rank\'s soul gem at the writing desk, making its tome',
    fillOk);
yes('5 a tome the load order lacks stops the build', D.refused.indexOf('no tome') >= 0);
yes('5 and so does a shell that is not disabled', D.refused.indexOf('enabled shell') >= 0);
yes('5 the read-back loads every record the tome plan reads (#9902)', D.readBack === 93);
const last = read('scripts/mods/Build-LastPlugin.py');
yes('5 the build writes the override for every row and checks each against the list afterwards',
    /for row in mod_tomes:\n[\s\S]*?pack_subrecords\(mod_tome_pairs\(row, rn\)\)/.test(last) &&
    /mod tome recipe %s is not paper, ink and its soul gem at the writing desk/.test(last));

// -------------------------------------------------- 6. the recipe table
const rb = read('scripts/dev/Build-RecipeTable.ps1');
const fnAt = rb.indexOf('$MOD_TOME_GEM = @{');
const fnEnd = rb.indexOf('\nOk ("{0} tomes of a mod', fnAt);
yes('6 the recipe table reads the shells before Last is built', fnAt > 0 && fnEnd > fnAt);
if (fnAt > 0 && fnEnd > fnAt) {
  const script = [
    "$ErrorActionPreference = 'Stop'",
    rb.slice(fnAt, fnEnd),
    "$modTomes = ([IO.File]::ReadAllText('" + path.join(REPO, 'game', 'data', 'mod-tomes.json').replace(/'/g, "''") + "') | ConvertFrom-Json -AsHashtable).tomes",
    '$recipes = [ordered]@{}',
    'foreach ($t in $modTomes) { $recipes[[string]$t.recipe] = [pscustomobject]@{ Edid = [string]$t.editorId; OutDesc = ""; BenchDesc = ""; Count = 1; InputList = @(); Inputs = 0; Coct = 0; Conditions = @("never") } }',
    '$n = Use-ModTomeRecipes $recipes $modTomes',
    '$rows = foreach ($k in $recipes.Keys) { $r = $recipes[$k]; [pscustomobject]@{ recipe = $k; out = $r.OutDesc; bench = $r.BenchDesc; count = $r.Count; coct = $r.Coct; conds = @($r.Conditions).Count; inputs = @($r.InputList | ForEach-Object { $_.Desc + "x" + $_.Count }) -join "," } }',
    '@{ n = $n; rows = @($rows) } | ConvertTo-Json -Depth 4 -Compress'
  ].join('\n');
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'tw-9612-'));
  const file = path.join(tmp, 'use-mod-tomes.ps1');
  fs.writeFileSync(file, script);
  const p = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', file], { encoding: 'utf8' });
  fs.rmSync(tmp, { recursive: true, force: true });
  let R = null;
  try { R = JSON.parse(p.stdout); } catch (e) { R = null; }
  if (!R) { console.log(p.stderr || p.stdout); }
  const gemDesc = { novice: '2e4e2:Skyrim.esm', advanced: '2e4e4:Skyrim.esm', expert: '2e4f4:Skyrim.esm', master: '2e4fc:Skyrim.esm' };
  yes('6 and gives each the tome, paper, ink and its soul gem at the writing desk, with no condition',
      !!R && R.n === 93 && R.rows.every(function (r, i) {
        const t = TOMES[i];
        return r.recipe === t.recipe && r.out === t.tome && r.bench === '24000:Thornswood-Content.esp' &&
          r.count === 1 && r.coct === 3 && r.conds === 0 &&
          r.inputs === ['33761:Skyrim.esm', '4c3c6:Skyrim.esm', gemDesc[t.rank]].map(function (d) { return d + 'x1'; }).join(',');
      }));
}
done();
