'use strict';
/*
  test-npc-names-table.js

  scripts/dev/Build-NpcNames.js (#9840): the NPC names a staff quest finds its
  creatures and people by. The table is made from the population catalogue,
  one name to a record, and only for what the world keeps. It is a step of the
  content chain that needs no game, after the catalogue's own step.

  Read only, apart from its temp folder, which it removes.

      node game\tests\test-npc-names-table.js
*/
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), TOOL = path.join(ROOT, 'scripts', 'dev', 'Build-NpcNames.js');
let passed = 0, failed = 0;
function yes(what, ok) { if (ok) { passed++; } else { failed++; } console.log((ok ? 'PASS  ' : 'FAIL  ') + what); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'npc-names-'));
const from = path.join(dir, 'population.json'), out = path.join(dir, 'NPC_NAMES.json');
const row = (base, name, keep) => ({ base, name, keep });
function build(npcs) {
  fs.writeFileSync(from, JSON.stringify({ npcs }));
  return spawnSync(process.execPath, [TOOL, '--population', from, '--tables', dir], { encoding: 'utf8' });
}
let r = build([row('b:Skyrim.esm', 'Wolf', true), row('a:Skyrim.esm', 'Bandit', true), row('b:Skyrim.esm', 'Wolf', true), row('c:Skyrim.esm', 'Karhu', false), row('d:Skyrim.esm', '', true)]);
yes('A1 each kept record has its name, in order, and a cut or unnamed one is left out',
  r.status === 0 && JSON.stringify(JSON.parse(fs.readFileSync(out, 'utf8'))) === '{"a:Skyrim.esm":"Bandit","b:Skyrim.esm":"Wolf"}');
r = build([row('a:Skyrim.esm', 'Bandit', true), row('a:Skyrim.esm', 'Wolf', true)]);
yes('A2 one record with two names stops it', r.status !== 0 && /has two names/.test(r.stderr) && /"b:Skyrim.esm"/.test(fs.readFileSync(out, 'utf8')));
fs.rmSync(dir, { recursive: true, force: true });

const steps = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'mods', 'content-tables.json'), 'utf8')).steps;
const at = steps.findIndex(s => s.tool === 'scripts/dev/Build-NpcNames.js'), after = steps.findIndex(s => s.writes.indexOf('game/data/npc-population.json') >= 0);
yes('B1 it runs after the catalogue is built, and needs no game', at > after && after >= 0 && steps[at].data === null && steps[at].plugins === null);

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
