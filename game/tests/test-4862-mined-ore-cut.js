'use strict';
/*
  test-4862-mined-ore-cut.js

      node game/tests/test-4862-mined-ore-cut.js

  #4862. Cutting the two Immersive Weapons breakdowns that give Gold Ore made
  the role tables count Gold Ore as gone, while the public Gold Ingot smelt
  still asks for it, and every content build stopped. Build-MerchantRoleTables
  and Write-CutItems both took a cut recipe's output away unless a kept recipe
  made it, and neither read game/data/ores.json, where a gold seam gives it.

    W  Write-CutItems.js on a small cut table: a new row that asks for an ore
       stays in the open book when a seam gives that ore, and is cut when
       nothing gives it; without ores.json it stops and writes nothing
    C  the cut list holds the two Gold Ore breakdowns again, the gem
       breakdowns stay cut, and the page agrees
    R  the role builder reads the ore table, and the chain says both do

  Writes only in scratch folders, removed at the end.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const REPO = path.join(__dirname, '..', '..');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
const read = function (p) { return fs.readFileSync(path.join(REPO, p), 'utf8'); };

const GOLD = '5acde:Skyrim.esm';
const BREAKDOWN = '2731b:Immersive Weapons.esp';
const RING = '1a100:Thornswood-Content.esp';
const WHY = 'Breaks down a weapon this file cuts, so its input is never found or made.';

// A cut table: the breakdown that gives Gold Ore is refused and in the cut
// file, so the table counts as already cut. The ring is a row a plugin added
// since: in neither the cut file nor cut-kept.json, so the script sorts it.
function table() {
  return {
    recipes: {
      [RING]: { name: 'Gold Ring', owner: 'Smith', half: 'Edgewright', family: 'jewellery', rank: 'novice',
        fires: true, out: '1a101:Thornswood-Content.esp', benchName: 'CraftingSmithingForge',
        inputItems: [{ item: GOLD, name: 'Gold Ore', count: 1 }] }
    },
    refused: { [BREAKDOWN]: { name: 'Gold Ore', out: GOLD, benchName: 'CraftingSmelter', inputItems: [] } },
    unowned: {}
  };
}
const cutFile = {
  builtFrom: 'game/data/recipes.json', note: 'test',
  counts: { cut: 1, embassy: 0, thalmor: 0, kept: 0 }, rieklingKept: [],
  items: [{ id: BREAKDOWN, name: 'Gold Ore', plugin: '', half: '', owner: '', family: '', rank: '', fires: true, disposition: 'cut', why: WHY }]
};
const roots = [];
function sandbox(ores) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4862-'));
  roots.push(root);
  ['scripts/dev', 'game/data', 'docs/systems'].forEach(function (d) { fs.mkdirSync(path.join(root, d), { recursive: true }); });
  fs.copyFileSync(path.join(REPO, 'scripts', 'dev', 'Write-CutItems.js'), path.join(root, 'scripts', 'dev', 'Write-CutItems.js'));
  // The page's layout (#6103), and the College's book by spell record (#9612). No row here is a staff.
  ['DocSections.js', 'GamemodeTables.js'].forEach(function (n) { fs.copyFileSync(path.join(REPO, 'scripts', 'dev', n), path.join(root, 'scripts', 'dev', n)); });
  fs.mkdirSync(path.join(root, 'game', 'gamemode-tables'), { recursive: true });
  fs.writeFileSync(path.join(root, 'game', 'gamemode-tables', 'SPELL_IDS.json'), '{}\n');
  fs.writeFileSync(path.join(root, 'game', 'data', 'recipes.json'), JSON.stringify(table()));
  fs.writeFileSync(path.join(root, 'game', 'data', 'cut-items.json'), JSON.stringify(cutFile, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'game', 'data', 'cut-kept.json'), JSON.stringify({ ids: [] }, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'docs', 'systems', 'cut-items.md'), 'old\n');
  if (ores) { fs.writeFileSync(path.join(root, 'game', 'data', 'ores.json'), JSON.stringify(ores)); }
  const r = cp.spawnSync(process.execPath, [path.join(root, 'scripts', 'dev', 'Write-CutItems.js')], { encoding: 'utf8', timeout: 120000, windowsHide: true });
  const after = JSON.parse(fs.readFileSync(path.join(root, 'game', 'data', 'cut-items.json'), 'utf8'));
  return { code: r.status, out: String(r.stdout || '') + String(r.stderr || ''), cut: after.items.some(function (i) { return i.id === RING; }),
           md: fs.readFileSync(path.join(root, 'docs', 'systems', 'cut-items.md'), 'utf8') };
}
const seam = function (ore, yieldPairs) { return { ores: { 'b0001:Skyrim.esm': { ore: ore, name: 'Gold Ore', rank: 'expert', yield: yieldPairs } } }; };

try {
  // ================================================================== W
  const mined = sandbox(seam(GOLD, [[0, 0], [0, 0], [1, 2], [1, 2]]));
  yes('W1 a new row asking for Gold Ore stays in the open book when a gold seam gives it (exit ' + mined.code + ')',
      mined.code === 0 && !mined.cut && /1 new row\(s\) sorted: 0 into this file/.test(mined.out));
  const other = sandbox(seam('5acdb:Skyrim.esm', [[1, 2]]));
  yes('W2 and is cut, asking for a cut item, when no seam gives that ore (exit ' + other.code + ')',
      other.code === 0 && other.cut && /new row, cut: 1a100:Thornswood-Content\.esp/.test(other.out));
  const barren = sandbox(seam(GOLD, [[0, 0], [0, 0], [0, 0], [0, 0]]));
  yes('W3 a seam that gives nothing at any rank is not a source', barren.code === 0 && barren.cut);
  const none = sandbox(null);
  yes('W4 with no ores.json it stops and writes nothing (exit ' + none.code + ')',
      none.code === 1 && /STOP\. There is no game\/data\/ores\.json/.test(none.out) && !none.cut && none.md === 'old\n');

  // ================================================================== C
  const cut = JSON.parse(read('game/data/cut-items.json'));
  const byId = {};
  cut.items.forEach(function (i) { byId[i.id] = i; });
  yes('C1 both Gold Ore breakdowns are cut again', ['2731b:Immersive Weapons.esp', '42d58:Immersive Weapons.esp'].every(function (id) {
    return byId[id] && byId[id].disposition === 'cut' && byId[id].name === 'Gold Ore';
  }));
  yes('C2 the gem breakdowns stay cut', ['46dfb:Immersive Weapons.esp', '46dfc:Immersive Weapons.esp', '46dfa:Immersive Weapons.esp'].every(function (id) {
    return byId[id] && byId[id].disposition === 'cut';
  }));
  yes('C3 the count is the list (' + cut.counts.cut + ')', cut.counts.cut === cut.items.filter(function (i) { return i.disposition === 'cut'; }).length);
  const page = read('docs/systems/cut-items.md');
  yes('C4 the page names both and counts ' + cut.counts.cut,
      /\| Gold Ore \| `2731b:Immersive Weapons\.esp` \|/.test(page) && /\| Gold Ore \| `42d58:Immersive Weapons\.esp` \|/.test(page) &&
      page.indexOf('cut ' + cut.counts.cut + ',') >= 0 && page.indexOf(cut.counts.cut + ' references.') >= 0);

  // ================================================================== R
  const builder = read('scripts/dev/Build-MerchantRoleTables.py');
  const inputs = /^INPUTS\s*=\s*\(([^)]*)\)/m.exec(builder);
  yes('R1 the role builder takes the ore table as an input and counts mined ore as public',
      /ORES = 'game\/data\/ores\.json'/.test(builder) && inputs &&
      inputs[1].split(',').some(name => name.trim() === 'ORES') && /public_outputs\.update\(mined\(ores\)\)/.test(builder));
  const chain = JSON.parse(read('scripts/mods/content-tables.json'));
  const steps = chain.steps || chain.chain || [];
  const step = function (tool) { return steps.filter(function (s) { return s.tool === tool; })[0] || {}; };
  const reads = function (tool) { return step(tool).reads || []; };
  yes('R2 the chain says both read game/data/ores.json, which Build-OreTable.ps1 writes before them',
      reads('scripts/dev/Write-CutItems.js').indexOf('game/data/ores.json') >= 0 &&
      reads('scripts/dev/Build-MerchantRoleTables.py').indexOf('game/data/ores.json') >= 0 &&
      steps.indexOf(step('scripts/dev/Build-OreTable.ps1')) >= 0 &&
      steps.indexOf(step('scripts/dev/Build-OreTable.ps1')) < steps.indexOf(step('scripts/dev/Write-CutItems.js')));
} catch (e) {
  yes('the harness ran to the end: ' + (e && e.stack || e), false);
}
roots.forEach(function (r) { try { fs.rmSync(r, { recursive: true, force: true }); } catch (e) { } });
console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
