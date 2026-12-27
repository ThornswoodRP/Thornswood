'use strict';
/*
  test-9760-mod-recipes.js

  #9760. Patrick, 22 December 2026, A on q-9760-missing-ingredients: the
  Tailor makes More Craftable Equipment's three unfitted giant pieces from
  hides, which its Giant Clothes, Boots and Bracers ask for and nothing made.
  They are rows of game/data/mod-goods.json, the list of a mod's goods made
  here, whose shells the content plugin writes and the last plugin fills
  (test-9896-mod-goods.js holds the builders to every row of it).

    1  the list has the three pieces, each the form id its editor id gives,
       each made of Leather and Leather Strips at the tanning rack
    2  every row is the Haberdasher's, at a rank, and none is cut

  Read only.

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

const MCE = 'MoreCraftableEquipment.esp';
const LEATHER = 'db5d2:Skyrim.esm', STRIPS = '800e4:Skyrim.esm', TANNING_RACK = '7866a:Skyrim.esm';
const ROWS = JSON.parse(read('game/data/mod-goods.json')).goods.filter(function (g) { return g.makes.endsWith(':' + MCE); });

// --------------------------------------------------------------- 1. the list
yes('1 the list holds the three unfitted giant pieces, each a MISC',
    ROWS.map(function (r) { return r.makes + ' ' + r.type; }).join(',') ===
      ['889', '88a', '88b'].map(function (o) { return o + ':' + MCE + ' MISC'; }).join(','));
yes('1 each is Leather and Leather Strips at the tanning rack',
    ROWS.every(function (r) {
      return r.bench === TANNING_RACK && r.inputs.length === 2 && r.inputs[0][0] === LEATHER &&
        r.inputs[1][0] === STRIPS && r.inputs.every(function (i) { return i[1] >= 1; });
    }));
function python(args) {
  for (const exe of ['python', 'py', 'python3']) {
    const p = spawnSync(exe, args, { encoding: 'utf8', cwd: REPO });
    if (!p.error) { return p; }
  }
  return { stdout: '', stderr: 'no python on this machine' };
}
const ids = python(['-I', 'scripts/mods/content_ids.py'].concat(ROWS.map(function (r) { return r.editorId; })));
yes('1 each recipe is the form id its editor id gives',
    ROWS.length === 3 && ROWS.every(function (r) {
      return ids.stdout.split('\n').some(function (line) {
        const f = line.trim().split(/\s+/);
        return f[0] === r.editorId && f[2] === r.recipe;
      });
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

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
