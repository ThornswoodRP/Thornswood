'use strict';
/*
  test-4468-merchant-counts.js

      node tests/test-4468-merchant-counts.js

  #4468. Two merchant pages gave numbers the data no longer held.
  docs/systems/merchant-traders.md said every trader keeps a 512-unit home
  radius, because Build-NpcPopulation.py wrote that sentence as fixed text,
  while the traders inside a building keep the 1536 the population gives
  every interior. docs/systems/merchant-expansion.md carried a hand-copied
  table of each trade's buy, sell and supply counts, which drifted from
  game/data/merchant-role-tables.json with every content build.

    A  the traders page gives each trader's own radius, the one in
       NPC-SPAWNS.csv, and its closing lines count the radii and returns
       from the same rows; nothing says every trader keeps 512;
    B  Build-NpcPopulation.py writes that page from each row's leash and
       return: run on the committed rows it writes the committed page, byte
       for byte, and run on a fixture it counts what the fixture holds;
    C  the expansion page copies no counts and links the built list;
    D  Write-SystemLists.js writes that list from the role tables' counts,
       whatever they are, and the content chain and the harness that run it
       in a copy carry the role tables.

  Read only; it runs the builders in temporary folders.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..');
const read = (f, base) => fs.readFileSync(path.join(base || ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

// The trader rows of NPC-SPAWNS.csv, by reference.
const csv = read('game/data/NPC-SPAWNS.csv').trim().split('\n');
const cols = csv[0].split(',');
const traders = {};
csv.slice(1).forEach((line) => {
  const cells = line.split(',');
  if (cells.length !== cols.length) { return; }
  const row = {};
  cols.forEach((c, i) => { row[c] = cells[i]; });
  if (row.role === 'trader') { traders[row.ref] = row; }
});
const refs = Object.keys(traders);

// ---- A: the traders page ----------------------------------------------------
const page = read('docs/systems/merchant-traders.md');
yes('A  the traders table has a Home radius column', /^\| Hold \| Role \| Place \| Reference \| Book hold \| Home radius \|$/m.test(page));
const shown = {};
page.split('\n').filter((l) => /^\| (?!Hold |---)/.test(l)).forEach((l) => {
  const c = l.split('|').map((s) => s.trim());
  shown[c[4]] = Number(c[6]);
});
const wrong = refs.filter((r) => shown[r] !== Number(traders[r].leash));
yes('A  each of the ' + refs.length + ' traders shows the radius NPC-SPAWNS.csv gives it',
  refs.length === 60 && wrong.length === 0 && Object.keys(shown).length === refs.length, wrong.join(', '));
const count = {};
refs.forEach((r) => { count[traders[r].leash] = (count[traders[r].leash] || 0) + 1; });
const said = Object.keys(count).map(Number).sort((a, b) => a - b).map((r) => count[r] + ' keep ' + r).join(' and ');
yes('A  the page counts the radii from the rows (' + said + ')',
  page.includes('each one strays from its place: ' + said + '.'));
const minutes = [...new Set(refs.map((r) => Number(traders[r].returnMinutes)))].sort((a, b) => a - b);
yes('A  and the return from them (' + minutes.join(', ') + ' minutes)',
  page.includes('Each authored identity returns after ' + minutes.join(' or ') + ' minutes.'));
yes('A  nothing says every trader keeps one radius', !/keeps its existing \d+-unit home radius/.test(page));

// ---- B: the builder ---------------------------------------------------------
const npc = read('scripts/dev/Build-NpcPopulation.py');
const writer = (/^def write_merchants\(payload\):\n([\s\S]*?)\n\n\n/m.exec(npc) || ['', ''])[1];
yes('B  write_merchants takes each row\'s leash and return', /row\['leash'\]/.test(writer) && /row\['returnMinutes'\]/.test(writer));
yes('B  and writes no radius or return of its own', !/\b(?:512|1536|360)\b/.test(writer));

const json = JSON.parse(read('game/data/merchant-traders.json'));
const fromCsv = refs.map((r) => {
  const t = traders[r], j = json.byRef[r];
  return { ref: r, keep: true, role: 'trader', guildRole: j.role, hold: t.hold, locationName: t.locationName,
    cell: j.cell, world: j.world, pos: j.pos, leash: Number(t.leash), returnMinutes: Number(t.returnMinutes) };
});
const fixture = [
  ['1:Skyrim.esm', 'Whiterun', 'Smith', 'Whiterun', 512, 360],
  ['2:Skyrim.esm', 'Whiterun', 'Cook', 'Whiterun', 512, 360],
  ['3:Skyrim.esm', 'the Pale', 'Enchanter', 'Dawnstar', 1536, 360],
  ['4:Skyrim.esm', 'the Pale', 'Cook', 'Dawnstar', 2048, 240]
].map((r) => ({ ref: r[0], keep: true, role: 'trader', guildRole: r[2], hold: r[1], locationName: r[3],
  cell: '', world: 'Tamriel', pos: [0, 0, 0], leash: r[4], returnMinutes: r[5] }));

function build(npcs) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4468-'));
  try {
    fs.mkdirSync(path.join(tmp, 'docs', 'systems'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'game', 'data'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'scripts', 'dev'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'in.json'), JSON.stringify({ npcs }));
    const code = 'import importlib.util, json, pathlib, sys\n' +
      'sys.path.insert(0, sys.argv[1])\n' +
      'spec = importlib.util.spec_from_file_location("npcpop", pathlib.Path(sys.argv[1]) / "Build-NpcPopulation.py")\n' +
      'm = importlib.util.module_from_spec(spec)\nspec.loader.exec_module(m)\n' +
      'm.HERE = pathlib.Path(sys.argv[2]) / "scripts" / "dev"\n' +
      'm.write_merchants(json.load(open(pathlib.Path(sys.argv[2]) / "in.json", encoding="utf-8")))\n';
    fs.writeFileSync(path.join(tmp, 'run.py'), code);
    for (const exe of ['python3', 'python', 'py']) {
      const r = cp.spawnSync(exe, ['-I', path.join(tmp, 'run.py'), path.join(ROOT, 'scripts', 'dev'), tmp], { encoding: 'utf8' });
      if (r.status === 0) { return read('docs/systems/merchant-traders.md', tmp); }
    }
    return null;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
const again = build(fromCsv);
yes('B  run on the committed trader rows, the builder writes the committed page', again === page);
const small = build(fixture) || '';
yes('B  run on a fixture, it shows each row\'s radius',
  /\| 3:Skyrim\.esm \| dawnstar \| 1536 \|$/m.test(small) && /\| 4:Skyrim\.esm \| dawnstar \| 2048 \|$/m.test(small));
yes('B  and counts what the fixture holds',
  small.includes('2 keep 512 and 1 keep 1536 and 1 keep 2048.') && small.includes('returns after 240 or 360 minutes.') &&
  /^Total: 4$/m.test(small));

// ---- C: the expansion page --------------------------------------------------
const exp = read('docs/systems/merchant-expansion.md');
yes('C  the expansion page copies no trade counts',
  !/\| (?:Smith|Woodworker|Tailor|Enchanter|Cook|Alchemist) \| \d+ \|/.test(exp) && !/Buy identities/.test(exp));
yes('C  it links the built list', /\]\(lists\/merchant-trades\.md\)/.test(exp));

// ---- D: the built list ------------------------------------------------------
const lists = read('scripts/dev/Write-SystemLists.js');
yes('D  Write-SystemLists.js reads the role tables and writes lists/merchant-trades.md from their counts',
  /merchant-role-tables\.json/.test(lists) && /roles\.counts/.test(lists) && /write\('merchant-trades\.md'/.test(lists));
const { steps } = JSON.parse(read('scripts/mods/content-tables.json'));
const step = steps.find((s) => s.tool === 'scripts/dev/Write-SystemLists.js');
const roleStep = steps.findIndex((s) => s.tool === 'scripts/dev/Build-MerchantRoleTables.py');
yes('D  its step in the content chain reads the role tables, after the step that writes them',
  step.reads.includes('game/data/merchant-role-tables.json') && roleStep >= 0 && roleStep < steps.indexOf(step) &&
  (steps[roleStep].writes || []).includes('game/data/merchant-role-tables.json'));
yes('D  test-1590 copies the role tables with the builder', /"merchant-role-tables"/.test(read('game/tests/test-1590-hunter-lists.js')));

// Run it in a copy whose role tables hold counts of our own.
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-4468-lists-'));
let made = '', index = '', ran = false;
try {
  for (const rel of ['scripts/dev/Write-SystemLists.js', ...step.reads, ...(step.uses || []), 'scripts/dev/Check-Makers.js', 'scripts/dev/GamemodeTables.js', 'scripts/dev/CraftBalance.js']) {
    if (!fs.existsSync(path.join(ROOT, rel))) { continue; }
    fs.mkdirSync(path.dirname(path.join(scratch, rel)), { recursive: true });
    fs.cpSync(path.join(ROOT, rel), path.join(scratch, rel), { recursive: true });
  }
  const DocSections = path.join(ROOT, 'scripts', 'dev', 'DocSections.js');
  if (fs.existsSync(DocSections)) { fs.copyFileSync(DocSections, path.join(scratch, 'scripts', 'dev', 'DocSections.js')); }
  const gt = path.join(ROOT, 'game', 'gamemode-tables');
  if (fs.existsSync(gt)) { fs.cpSync(gt, path.join(scratch, 'game', 'gamemode-tables'), { recursive: true }); }
  fs.copyFileSync(path.join(ROOT, 'game', 'gamemode.js'), path.join(scratch, 'game', 'gamemode.js'));
  fs.cpSync(path.join(ROOT, 'docs', 'systems'), path.join(scratch, 'docs', 'systems'), { recursive: true });
  fs.mkdirSync(path.join(scratch, 'docs', 'systems', 'lists'), { recursive: true });
  const rp = path.join(scratch, 'game', 'data', 'merchant-role-tables.json');
  const roles = JSON.parse(fs.readFileSync(rp, 'utf8'));
  roles.counts = { Smith: { buy: 7, sell: 6, supply: 5 }, Cook: { buy: 4, sell: 3, supply: 2 } };
  fs.writeFileSync(rp, JSON.stringify(roles));
  const r = cp.spawnSync(process.execPath, [path.join(scratch, 'scripts', 'dev', 'Write-SystemLists.js')], { encoding: 'utf8', timeout: 120000 });
  ran = r.status === 0;
  if (ran) {
    made = read('docs/systems/lists/merchant-trades.md', scratch);
    index = read('docs/systems/lists/README.md', scratch);
  } else { console.log(r.stderr.slice(0, 600)); }
} finally { fs.rmSync(scratch, { recursive: true, force: true }); }
yes('D  Write-SystemLists.js runs in a copy', ran);
yes('D  the list has one row for each trade the role tables count, with their numbers',
  /^\| Smith \| 7 \| 6 \| 5 \|$/m.test(made) && /^\| Cook \| 4 \| 3 \| 2 \|$/m.test(made) &&
  (made.match(/^\| (?!Trade |---)/gm) || []).length === 2);
yes('D  the lists index links it', /^- \[What each trade deals in\]\(merchant-trades\.md\) \(2 trades\)$/m.test(index));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
