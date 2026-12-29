'use strict';
/*
  The Dawnstar Sanctuary is open to everyone (#9516): its black door
  (1951a) starts on and the talking door on the same spot (19517) starts off.
  Thornswood-Content.esp does both, from game/data/dungeon-tiers.json, where
  the NPC catalogue sees the door too and keeps who stands inside (#9584).
  Until 28 Dec 2026 Thornswood-Last.esp switched the same two, and the content
  build stopped because the door it was to open was open already (#10494).

  So nothing outside a dungeon's rooms that the tier table switches is a thing
  one of the last plugin's own modules switches as well. No game files.
*/
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(ROOT, 'game', 'data', file), 'utf8'));
let failed = 0;
function yes(label, ok, why) {
  if (!ok) { failed++; }
  console.log((ok ? 'PASS  ' : 'FAIL  ') + label + (ok || !why ? '' : ' (' + why + ')'));
}

const places = read('dungeon-tiers.json').places;
const sanctuary = places.find(p => p.name === 'Dawnstar Sanctuary');
yes('the tier table opens the black door', !!sanctuary?.opened?.['1951a:Skyrim.esm']);
yes('and it is the way in the tiers are picked at', !!sanctuary?.waysIn?.['1951a:Skyrim.esm']);
yes('the talking door in front of it is taken out', !!sanctuary?.takenOut?.['19517:Skyrim.esm']);

// What each of the last plugin's modules says it switches, out of the module.
const code = `
import importlib, json, sys
sys.path[:0] = ['scripts/mods', 'scripts/dev']
policy = json.load(open('game/data/last-plugin-policy.json', encoding='utf-8-sig'))
done = {}
for name in ('cistern_passage', 'kolbjorn_dig', 'kept_switch_offs', 'quest_gates'):
    done[name] = [ref for refs in (importlib.import_module(name).receipt(policy) or {}).values() for ref in refs]
for name in ('riftweald', 'claimable_doors'):
    done[name] = [str(ref) for ref in importlib.import_module(name).policy_refs(policy)]
print(json.dumps(done))
`;
let run;
for (const command of ['python', 'python3']) {
  run = cp.spawnSync(command, ['-B', '-c', code], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  if (!run.error || run.error.code !== 'ENOENT') { break; }
}
yes('the last plugin\'s modules say what they switch', !run.error && run.status === 0, String(run.error || run.stderr).slice(-300));
const last = run.status === 0 ? JSON.parse(run.stdout) : {};
for (const [name, refs] of Object.entries(last)) {
  yes(name + ' names what it switches (' + refs.length + ')', refs.length > 0 && refs.every(r => /^[0-9a-f]+:.+\.es[mpl]$/i.test(r)), refs[0]);
}
const owner = new Map(Object.entries(last).flatMap(([name, refs]) => refs.map(ref => [ref.toLowerCase(), name])));
const twice = places.flatMap(p => ['takenOut', 'lockedOutside', 'opened'].flatMap(key =>
  Object.keys(p[key] || {}).filter(ref => owner.has(ref.toLowerCase())).map(ref => p.name + ' ' + ref + ' and ' + owner.get(ref.toLowerCase()))));
yes('nothing the tier table switches is switched by the last plugin as well', twice.length === 0, twice.join('; '));

console.log('\n' + (failed ? failed + ' failed' : 'all passed'));
process.exit(failed ? 1 : 0);
