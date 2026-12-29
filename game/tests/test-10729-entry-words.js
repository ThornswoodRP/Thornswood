'use strict';
/*
  test-10729-entry-words.js

      node game/tests/test-10729-entry-words.js

  #10729: at every entry three mods wrote at the top left: "moreHUD version:
  5.4.5", "QuickLoot IE: No settings file found, loading defaults" and
  SkyUI's "MCM: Registered 3 new menu(s).". Each of the first two
  has a quest that starts new whenever somebody enters the world, and writes
  its line when it starts new. Read out of both compiled scripts on 28 Dec
  2026: moreHUD writes it when its quest's iVersion is less than its DLL's
  number, QuickLoot when its settings page's IsInitialLoad is true.
  Thornswood-Last.esp now carries both quests with those values set
  (scripts/mods/Build-LastPlugin.py, the policy's questScriptProperties).
  SkyUI's comes from the quest behind its Mod Configuration page, which is
  off the menu (#9209), so that quest is stopped (modQuestsStopped).

    S  the policy stops SkyUI's quest, and says why, and the built manifest
       lists it (SKIP on a content build made before)
    P  the policy sets exactly that one value on each quest, and says why
    B  the builder adds the value to a quest's script whose record has none,
       and changes nothing else in the record
    M  the built manifest lists both (SKIP on a content build made before)

  test-3101-unbound-start-gear.js holds the same for Skyrim Unbound's quest,
  and test-2468-last-plugin.js that the plugin carries every quest listed.
*/
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => JSON.parse(fs.readFileSync(path.join(ROOT, ...p), 'utf8'));
let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

const WANTED = [
  { mod: 'moreHUD', quest: 'd62:AHZmoreHUD.esp', edid: 'ahzmainquest', script: 'ahzmainquest',
    name: 'iVersion', type: 'int', value: 2147483647 },
  { mod: 'QuickLoot', quest: '1:QuickLootIE.esp', edid: 'MCMQuickLootIE', script: 'QuickLootIEMCM',
    name: 'IsInitialLoad', type: 'bool', value: false },
];
const policy = read('game', 'data', 'last-plugin-policy.json');
const rules = policy.questScriptProperties.quests;
for (const w of WANTED) {
  const rows = rules.filter((r) => r.quest === w.quest);
  const p = rows.length === 1 && rows[0].properties.length === 1 ? rows[0].properties[0] : {};
  yes('P1 ' + w.mod + ': the policy sets ' + w.name + ' to ' + w.value + ' on ' + w.edid + ', and nothing else',
      rows.length === 1 && rows[0].edid === w.edid && rows[0].script === w.script &&
      p.name === w.name && p.type === w.type && p.value === w.value);
  yes('P2 ' + w.mod + ': it says why, with the issue', /10729/.test(p.why || ''));
  yes('P3 ' + w.mod + ': the policy does not stop the quest as well',
      !policy.modQuestsStopped.some((q) => q.quest === w.quest));
}

const SKYUI = '802:SkyUI_SE.esp';
const stopped = policy.modQuestsStopped.filter((q) => q.quest === SKYUI);
yes('S1 the policy stops the quest behind SkyUI\'s Mod Configuration page, and says why',
    stopped.length === 1 && stopped[0].edid === 'SKI_ConfigManagerInstance' && /10729/.test(stopped[0].why || ''));

const CASE = `
import importlib.util, json, struct, sys
spec = importlib.util.spec_from_file_location('blp', 'scripts/mods/Build-LastPlugin.py')
m = importlib.util.module_from_spec(spec)
sys.modules['blp'] = m
spec.loader.exec_module(m)
ws = lambda s: struct.pack('<H', len(s)) + s.encode()
out = []
for row in json.load(open('game/data/last-plugin-policy.json', encoding='utf-8'))['questScriptProperties']['quests']:
    if '--' + row['quest'] not in sys.argv:
        continue
    other = ws('ModName') + bytes([2, 1]) + ws('a mod')
    vmad = struct.pack('<hhH', 5, 2, 2) + ws('AnotherScript') + bytes([0]) + struct.pack('<H', 0) + \\
        ws(row['script']) + bytes([0]) + struct.pack('<H', 1) + other
    before = [(b'EDID', row['edid'].encode() + bytes(1)), (b'VMAD', vmad), (b'DNAM', bytes(12))]
    after = m.set_properties(list(before), row, row['quest'])
    old, new = (m.vmad_parse(dict(p)[b'VMAD'], True)['scripts'] for p in (before, after))
    added = [p for p in new[1]['props'] if p not in old[1]['props']]
    out.append({'quest': row['quest'],
                'added': [[p['name'].decode(), p['type'], p['value'].hex()] for p in added],
                'rest': new[0] == old[0] and new[1]['props'][:1] == old[1]['props'] and
                        [p for p in after if p[0] != b'VMAD'] == [p for p in before if p[0] != b'VMAD']})
print(json.dumps(out))
`;
const py = process.platform === 'win32' ? 'python' : 'python3';
const ran = spawnSync(py, ['-c', CASE].concat(WANTED.map((w) => '--' + w.quest)),
    { cwd: ROOT, encoding: 'utf8', windowsHide: true });
let built = [];
try { built = JSON.parse(ran.stdout); } catch (e) { console.log('  ' + String(ran.stderr || ran.error).slice(-600)); }
const BYTES = { iVersion: [3, 'ffffff7f'], IsInitialLoad: [5, '00'] };
for (const w of WANTED) {
  const b = built.find((x) => x.quest === w.quest) || { added: [] };
  yes('B1 ' + w.mod + ': the builder adds ' + w.name + ' to the script, as the game reads it',
      JSON.stringify(b.added) === JSON.stringify([[w.name].concat(BYTES[w.name])]));
  yes('B2 ' + w.mod + ': the rest of the quest stays as it was', b.rest === true);
}

const listed = read('game', 'data', 'last-plugin.json').questScriptProperties || [];
if (!listed.some((r) => WANTED.some((w) => w.quest === r.quest))) {
  console.log('SKIP  M: the content build laid here was made before #10729');
} else {
  for (const w of WANTED) {
    const row = listed.find((r) => r.quest === w.quest);
    yes('M1 ' + w.mod + ': the plugin built carries the quest with ' + w.name + ' set',
        !!row && row.edid === w.edid && row.set[w.name] === w.value);
  }
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
