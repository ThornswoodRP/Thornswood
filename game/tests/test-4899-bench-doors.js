'use strict';
/*
  test-4899-bench-doors.js

      node game/tests/test-4899-bench-doors.js

  #4899. The profession pages said who owns rows at a bench, not who it opens
  for. A bench opens for somebody craftAnswer allows one of its rows
  (benchGate, #3080), and craftAnswer lets the sister half make a half's
  novice rows. So the kiln opened for a Woodwright, the cookpot for a
  Confectioner, the tanning rack for a novice Liverywright and an Edgewright,
  while the pages said otherwise; and the skyforge's Edgewright and Woodwright
  rows were cut, so it opens for a Platewright alone.

  #7737. The grain mill's one row, flour, is ranked by its wheat, advanced
  farm work, so it opens for a Hearthcook at advanced and not for the sister
  half. It read novice in the tables of 16 Nov only because it was then the
  Hearthcook's cheapest open row, the one NOVICE_MUST_BE_REACHABLE in
  scripts/dev/Build-RecipeTable.ps1 moves to novice; the empty bottle from
  milk (#6835) is as cheap and sorts first, and it is novice already.

    A  benchGate still opens a bench for a row craftAnswer allows, and the
       sister half at novice is one of the cases craftAnswer allows;
    B  from BENCH_ACCESS and RECIPES_BY_ID (the tables the gamemode loads),
       the half and the lowest rank each bench on the professions page opens
       for are the ones its "| Bench | Who |" table names;
    C  the cook, Confectioner, Hearthcook, Woodcutter, Woodwright, tailor and
       smith pages say the same of the mill, the cookpot, the kiln, the
       tanning rack and the skyforge.

  A race's own rows and a roll's rows open a bench only for that race or
  roll, so they are left out of B. So are the crafting stations for a home
  (#9255), which a master of any trade makes at the forge with a Smith there:
  the pages say that in words beside the table, and C holds them to it.
  Read only.
*/
const fs = require('fs');
const path = require('path');
const REPO = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
const flat = (t) => t.replace(/\s+/g, ' ');
const GT = require('../../tests/gamemode-tables.js');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// A: the door's own rule.
const benches = read('game/gamemode/the-benches.ts');
yes('A  benchGate opens a bench for any of its rows craftAnswer allows',
  /craftRow\(bench\.rows\[i\]\);\s*if \(!row \|\| \(withoutStations && isStationRow\(row\)\) \|\| craftAnswer\(actorId, row\)\.refusal\) \{ continue; \}\s*if \(withoutStations\) \{ return null; \}\s*if \(!toolFree\(benchToolKey\(row\)\)\) \{ continue; \}/.test(benches));
yes('A  and a menu station for any half that may work at its rank',
  /if \(P\.canWork\(s, half, halves\[half\]\) && toolFree\(professionOfHalf\(half\)\)\) \{ return null; \}/.test(benches));
yes('A  craftAnswer allows the sister half at novice', /your sister half at novice/.test(flat(benches)));
const prog = read('game/gamemode/progression.ts');
yes('A  and a new profession holds its sister half at novice', /if \(sister\) \{ s\.ranks\[sister\] = 'novice'; \}/.test(prog));

// The sister of each half, from PROFESSIONS.
const SISTER = {};
const profs = /var PROFESSIONS = \{([\s\S]*?)\n  \};/.exec(prog);
(profs ? profs[1] : '').replace(/halves: \{ (\w+): '\w+', (\w+): '\w+' \}/g, function (_, a, b) { SISTER[a] = b; SISTER[b] = a; return _; });
yes('A  the halves pair up as sisters (' + Object.keys(SISTER).length + ')', Object.keys(SISTER).length >= 14);

// B: who each bench opens for.
const RANKS = ['novice', 'advanced', 'expert', 'master'];
let ACCESS = null, RBI = null;
try { ACCESS = GT.table('BENCH_ACCESS'); RBI = GT.table('RECIPES_BY_ID'); } catch (e) { ACCESS = null; }
const kept = /const KEPT_SMELT = (\{[\s\S]*?\n\});/.exec(read('game/gamemode/crafting.ts'));
const KEPT = kept ? JSON.parse(kept[1].replace(/,\s*\}$/, '}')) : {};
yes('B  BENCH_ACCESS and RECIPES_BY_ID load', !!ACCESS && !!RBI);

// The furniture category made at the forge by a master of the station's trade.
const STATIONS = 'Crafting stations';
yes('B  the crafting stations are the furniture a Smith has to be there for',
  JSON.parse(read('game/data/furniture.json')).categories[STATIONS].smith === true);
function openers(bench) {
  const out = {};
  function give(half, rank) {
    const h = String(half || '').toLowerCase();
    const i = RANKS.indexOf(String(rank || 'novice').toLowerCase());
    if (!h || i < 0) { return; }
    if (!(h in out) || i < out[h]) { out[h] = i; }
    if (i === 0 && SISTER[h] && !(SISTER[h] in out && out[SISTER[h]] === 0)) { out[SISTER[h]] = 0; }
  }
  if (Array.isArray(bench.rows) && bench.rows.length) {
    bench.rows.forEach(function (d) {
      const row = Object.prototype.hasOwnProperty.call(RBI, d) ? RBI[d] : (Object.prototype.hasOwnProperty.call(KEPT, d) ? KEPT[d] : null);
      if (!row || row.nobody || row.race || row.roll || row.family === STATIONS) { return; }
      give(row.half || row.cls, row.rank);
    });
  } else {
    Object.keys(bench.halves || {}).forEach(function (h) { give(h, bench.halves[h]); });
  }
  const named = {};
  Object.keys(out).forEach(function (h) { named[h] = RANKS[out[h]]; });
  return named;
}
function byName(n) {
  for (const k in (ACCESS || {})) { if (ACCESS[k].name === n) { return ACCESS[k]; } }
  return null;
}
function show(map) { return Object.keys(map).sort().map(function (h) { return h + ' ' + map[h]; }).join(', ') || 'nobody'; }

// The page's cell, read back: "A, B, or C, from novice. D, at advanced".
function parseWho(cell) {
  const out = {};
  cell.split(/\.\s+/).forEach(function (g) {
    const m = /^(.*?),? (?:from|at) (novice|advanced|expert|master)$/.exec(g.trim().replace(/\.$/, ''));
    if (!m) { out['?' + g] = '?'; return; }
    m[1].split(/,\s*(?:or\s+)?|\s+or\s+/).forEach(function (n) { if (n.trim()) { out[n.trim().toLowerCase()] = m[2]; } });
  });
  return out;
}

const page = read('docs/systems/professions.md');
const tbl = (/\| Bench \| Who \|\n\| --- \| --- \|\n([\s\S]*?)\n\n/.exec(page) || [])[1] || '';
const PAGE = {
  'Oven': 'BYOHCraftingOven', 'Cookpot': 'CraftingCookpot', 'Grain mill': 'isGrainMill',
  'Charcoal kiln': 'ThornswoodCraftingCharcoalKiln', 'Alchemy lab': 'the alchemy lab',
  'Arcane enchanter': 'the arcane enchanter', 'Staff enchanter': 'DLC2StaffEnchanter',
  'Sharpening wheel': 'CraftingSmithingSharpeningWheel', 'Skyforge': 'CraftingSmithingSkyforge',
  'Dawnguard bench': 'DLC1CraftingDawnguard', 'Forge': 'CraftingSmithingForge',
  'Tanning rack': 'CraftingTanningRack', 'Loom': 'MCE_CraftingLoom',
  'Armour table': 'CraftingSmithingArmorTable', 'Aetherium forge': 'DLC1LD_CraftingForgeAetherium',
  'Smelter': 'CraftingSmelter'
};
const cells = {};
tbl.split('\n').forEach(function (l) { const m = /^\| ([^|]+?) \| ([^|]+?) \|$/.exec(l); if (m) { cells[m[1]] = m[2]; } });
yes('B  the page lists the ' + Object.keys(PAGE).length + ' benches', Object.keys(PAGE).every(function (b) { return b in cells; }));
if (ACCESS && RBI) {
  Object.keys(PAGE).forEach(function (b) {
    const bench = byName(PAGE[b]);
    if (!bench) { yes('B  ' + b + ' is in BENCH_ACCESS', false); return; }
    const real = openers(bench);
    console.log('INFO  ' + b + ' opens for: ' + (bench.shut ? 'nobody (shut)' : show(real)));
    if (bench.shut) {
      yes('B  the page says the ' + b.toLowerCase() + ' is shut for everybody', /^Shut for everybody\./.test(cells[b] || ''));
      return;
    }
    const said = parseWho(cells[b] || '');
    yes('B  the page names who the ' + b.toLowerCase() + ' opens for, sister half included',
      show(said) === show(real), 'page: ' + show(said) + '; server: ' + show(real));
  });
}

// C: the prose.
const P = (f) => flat(read('docs/systems/professions/' + f));
const cook = P('cook.md'), conf = P('cook/confectioner.md'), hc = P('cook/hearthcook.md');
const char = flat(read('docs/systems/classes/woodcutter.md')), wood = P('carpenter/woodwright.md');
const tailor = P('tailor.md'), smith = P('smith.md');
yes('C  the cook page says the cookpot opens for a Confectioner as the sister half',
  /The cookpot is the Hearthcook's, from novice, and opens for a Confectioner too, as the sister half/.test(cook));
yes('C  and the grain mill for a Hearthcook at advanced, flour being advanced work, and for a Hunter\'s bone meal',
  /The grain mill opens for a Hearthcook at advanced, and for a Hunter, who grinds bones to bone meal there as class work\. Its one profession row, flour, is Hearthcook advanced work, because wheat is advanced farm work/.test(cook) &&
  !/flour, is Hearthcook novice work/.test(cook));
yes('C  the Confectioner page says the mill is not theirs and the cookpot opens as the sister half',
  /Flour is Hearthcook advanced work at the mill/.test(conf) && /The mill is not: it opens for a Hearthcook at advanced\./.test(conf) &&
  /The cookpot is the Hearthcook's, and it opens for you as your sister half/.test(conf) && !/mills wheat they buy/.test(conf));
yes('C  the Hearthcook page says the mill opens from advanced and not for a Confectioner',
  /the mill opens for you from advanced and not for a Confectioner/.test(hc) && !/a confectioner may mill their own/.test(hc));
yes('C  the Woodcutter page says the kiln opens for a Woodwright too', /The kiln is your bench from novice\. It opens for a Woodwright too, for the Tool Handle and the Splint/.test(char));
yes('C  the Woodwright page says the skyforge is not theirs and the kiln opens for them',
  /The skyforge is not: its Woodwright row was cut, and it opens for a Platewright at advanced\./.test(wood) &&
  /The kiln opens for you from novice/.test(wood) && !/shared with the smiths/.test(wood));
yes('C  the tailor page says the tanning rack opens for a novice Liverywright and the Smiths',
  /The tanning rack opens from novice for a Haberdasher, for a Liverywright as the sister half, and for the Smiths/.test(tailor) &&
  !/a Liverywright at advanced\. The forge/.test(tailor));
yes('C  the smith page says the skyforge opens for a Platewright at advanced',
  /The skyforge opens for a Platewright at advanced\. Its Edgewright and Woodwright rows were cut/.test(smith) &&
  !/for Edgewright, Platewright, or Woodwright, at advanced/.test(smith));

const haber = P('tailor/haberdasher.md');
yes('C  the smith page says the forge opens for a Smith, and for a master making a station of their trade',
  /The forge opens for a Smith from novice, either half, and for nobody else but a master making a crafting station of their own trade, with you there/.test(smith) &&
  !/for the Tailors and the Woodwright who have rows there/.test(smith));
yes('C  and the professions page says so under its table',
  /The forge also opens for a master of any trade, to make the crafting stations of that trade for a home, with a Smith there\./.test(flat(page)));
yes('C  the tailor page says the forge opens for a master Liverywright alone, for a loom or a rack',
  /forge opens for a master Liverywright alone, to make a loom or a tanning rack for a home with a Smith there/.test(tailor) && /no other tailor row is made there/.test(tailor) && !/forge opens for a Tailor too/.test(tailor) &&
  /a master line in the loom's table does not keep a novice out of the loom/.test(tailor));
yes('C  the Haberdasher page says the riekling clothes are made at the loom',
  /riekling Haberdasher makes them, at the loom like the Riekling Fur Cloak\./.test(haber) && !/at the forge like the Riekling/.test(haber));
if (ACCESS && RBI) {
  const forge = byName('CraftingSmithingForge'), loom = byName('MCE_CraftingLoom');
  const halvesAt = (bench) => new Set((bench && bench.rows || []).map((d) => RBI[d]).filter((r) => r && !r.nobody && r.family !== STATIONS).map((r) => String(r.half).toLowerCase()));
  const atForge = halvesAt(forge);
  yes('C  every row the forge makes but a station is a Platewright or Edgewright row (' + Array.from(atForge).sort().join(', ') + ')',
    atForge.size > 0 && Array.from(atForge).every((h) => h === 'platewright' || h === 'edgewright'));
  const loomNames = new Set((loom && loom.rows || []).map((d) => RBI[d]).filter((r) => r && !r.nobody).map((r) => r.name));
  yes('C  the Riekling Fur Cloak, Belted Tunic and Footwraps are loom rows',
    ['Riekling Fur Cloak', 'Riekling Belted Tunic', 'Riekling Footwraps'].every((n) => loomNames.has(n)));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
