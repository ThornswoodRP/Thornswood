'use strict';
/*
  test-4464-race-words.js

      node tests/test-4464-race-words.js

  #4464. The races page called its lock table "Words on the item", so a
  reader looking at Hammerfell Garb, which shows no race word, expected it
  open to every Tailor. scripts/dev/Build-RecipeTable.ps1 matches a word in
  the item's name or in its record's editor id, and the garbs' records are
  Redguard clothes (MCERecipeClothesRedguardClothes), the Wild Hunt armour's
  Bosmer hunt armour.

    A  the page's table names exactly the words the builder locks on:
       $RACE_OWN_SETS, each under its race, and Riekling;
    B  the builder matches the editor id as well as the name, and the page
       says so, naming the two garbs and the Wild Hunt armour;
    C  every race-locked row in game/data/recipes.json carries one of its
       race's words in its name or its editor id.

  Read only. C reads the content build's recipes.json, which CI lays.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// The race word the gamemode records, as the page names the race.
const RACE = { WoodElf: 'Wood elf', DarkElf: 'Dark elf', HighElf: 'High elf', Orc: 'Orc', Nord: 'Nord',
  Redguard: 'Redguard', Imperial: 'Imperial', Khajiit: 'Khajiit', Riekling: 'Riekling' };

// ---- A: the table against the builder --------------------------------------
const ps = read('scripts/dev/Build-RecipeTable.ps1');
const block = (/\$RACE_OWN_SETS = \[ordered\]@\{\n([\s\S]*?)\n\}/.exec(ps) || ['', ''])[1];
const want = {};
block.split('\n').forEach((l) => {
  const m = /^\s*'((?:[^']|'')+)'\s*=\s*'(\w+)'/.exec(l);
  if (m) { (want[RACE[m[2]]] = want[RACE[m[2]]] || []).push(m[1].replace(/''/g, "'")); }
});
want.Riekling = ['Riekling'];
const notPeople = (/\$RACE_STYLE_NOT_PEOPLE = @\(([\s\S]*?)\)/.exec(ps) || ['', ''])[1];
yes('A  the builder\'s race names lock only Riekling of themselves: the rest are styles',
  ['Nord', 'Breton', 'Imperial', 'Redguard', 'Orc', 'HighElf', 'WoodElf', 'DarkElf', 'Argonian', 'Khajiit'].every((w) => notPeople.includes("'" + w + "'")) &&
  !notPeople.includes("'Riekling'"));

const page = read('docs/systems/races.md');
const table = (/^\| Word in the name or the editor id \| Race \|\n\| --- \| --- \|\n((?:\|[^\n]*\n)+)/m.exec(page) || ['', ''])[1];
const got = {};
table.trim().split('\n').forEach((l) => {
  const c = l.split('|').map((s) => s.trim());
  if (c[2]) { got[c[2]] = c[1].split(', '); }
});
const races = Object.keys(want);
yes('A  the page\'s table has a row for each of the ' + races.length + ' races the builder locks to',
  races.length === Object.keys(got).length && races.every((r) => got[r]));
for (const r of races) {
  yes('A  ' + r + ': the page names ' + (got[r] || []).join(', '),
    JSON.stringify((got[r] || []).slice().sort()) === JSON.stringify(want[r].slice().sort()), 'the builder has ' + want[r].join(', '));
}

// ---- B: the editor id -------------------------------------------------------
yes('B  the builder matches a word in the output\'s editor id or its name',
  /if \(\(MatchesWord \$o\.Edid @\(\$w\)\) -or \(MatchesWord \$o\.Name @\(\$w\)\)\)/.test(ps));
const flat = page.replace(/\s+/g, ' ');
yes('B  the page says a word counts in the name or the editor id', /A word counts in the item's name or in its record's editor id/.test(flat) && !/Words on the item/.test(page));
yes('B  and names the two garbs as Redguard\'s and the Wild Hunt armour as the Wood elf\'s',
  /Hammerfell Garb and Dark Hammerfell Garb, whose records are Redguard clothes, are the Redguard's/.test(flat) &&
  /Wild Hunt armour, whose records are Bosmer hunt armour, is the Wood elf's/.test(flat));

// ---- C: the recipe table ----------------------------------------------------
const RECIPES = path.join(ROOT, 'game', 'data', 'recipes.json');
const recipes = JSON.parse(fs.readFileSync(RECIPES, 'utf8')).recipes;
const byWord = {};
Object.keys(want).forEach((r) => { byWord[r.toLowerCase().replace(' ', '')] = want[r]; });
// The builder's WordsIn and SameWord: words split at punctuation, at a digit
// boundary and where a capital starts a word (IARBosmerHunt is IAR, Bosmer,
// Hunt), matched as a run, case ignored, with an s or es allowed.
function wordsIn(text) {
  const out = [];
  let cur = '';
  const t = String(text || '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (!/[\p{L}\p{N}]/u.test(c)) { if (cur) { out.push(cur); cur = ''; } continue; }
    if (cur) {
      const prev = cur[cur.length - 1];
      const up = (x) => x !== x.toLowerCase() && x === x.toUpperCase();
      const lo = (x) => x !== x.toUpperCase() && x === x.toLowerCase();
      const dig = (x) => /\p{N}/u.test(x);
      if (dig(c) !== dig(prev) || (up(c) && !up(prev)) || (up(c) && up(prev) && i + 1 < t.length && lo(t[i + 1]))) { out.push(cur); cur = ''; }
    }
    cur += c;
  }
  if (cur) { out.push(cur); }
  return out.map((w) => w.toLowerCase());
}
function matches(text, word) {
  const have = wordsIn(text), want = wordsIn(word);
  const same = (h, w) => h === w || h === w + 's' || h === w + 'es';
  for (let i = 0; i + want.length <= have.length; i++) {
    if (want.every((w, j) => same(have[i + j], w))) { return true; }
  }
  return false;
}
yes('C  the split reads IARBosmerHuntHeavyHelmet as Bosmer and Alik\'r as Alik\'r', matches('IARBosmerHuntHeavyHelmet', 'Bosmer') &&
  matches("Alik'r Hood", "Alik'r") && !matches('Redguardian', 'Redguard'));
const locked = Object.keys(recipes).filter((id) => recipes[id].race);
const bare = locked.filter((id) => {
  const r = recipes[id];
  return !(byWord[r.race] || []).some((w) => matches(r.name, w) || matches(r.editorId, w));
});
yes('C  every one of the ' + locked.length + ' race-locked recipes carries its race\'s word in its name or editor id',
  locked.length > 0 && bare.length === 0, bare.slice(0, 10).map((id) => id + ' ' + recipes[id].name).join(', '));
const garb = locked.filter((id) => /^(?:Dark )?Hammerfell Garb$/.test(recipes[id].name));
yes('C  both garbs are locked to the Redguard, by Redguard in the editor id (' + garb.length + ' rows)',
  garb.length >= 2 && garb.every((id) => recipes[id].race === 'redguard' && /Redguard/.test(recipes[id].editorId)));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
