'use strict';
// #9569: the one-time swap of Glacier Water (13f598:WindhelmSSE.esp) for
// Clean Water (18042:Thornswood-Content.esp) in a server's saved world and its
// gamemode registers, which the deploy agent runs between the stop and the
// start of the Deployment that takes WindhelmSSE.esp out. Local fixtures only;
// no server, gate or database is opened. The PowerShell step runs against a
// file-driver server folder of the harness's own.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const S = require('../scripts/ops/SwapForgottenForms');

let failed = 0, passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('PASS ' + name); }
  catch (e) { failed++; console.error('FAIL ' + name + '\n' + e.stack); }
}

const GLACIER = '13f598:WindhelmSSE.esp';
const CLEAN = '18042:Thornswood-Content.esp';
const SWAP = GLACIER + '=' + CLEAN;
const map = S.parseSwap(SWAP);

test('1 a swap is <id>:<plugin>=<id>:<plugin>, and a bad one is refused', () => {
  assert.equal(map.get(GLACIER.toLowerCase()), CLEAN);
  for (const bad of ['', GLACIER, GLACIER + '=' + GLACIER, 'x=y', GLACIER + '=' + CLEAN + '=z', GLACIER + '=' + CLEAN + ',' + CLEAN + '=1:Skyrim.esm']) {
    assert.throws(() => S.parseSwap(bad), undefined, bad);
  }
});

const person = () => S.parse(JSON.stringify({
  formDesc: 'a01', baseDesc: '7:Skyrim.esm', profileId: 42,
  inv: { entries: [{ baseId: GLACIER, count: 3 }, { baseId: CLEAN, count: 2 }, { baseId: 'f:Skyrim.esm', count: 50 }] },
  equipmentDump: { inv: { entries: [{ baseId: GLACIER, count: 1, worn: true }] } },
}));

test('2 a person\'s Glacier Water becomes Clean Water, count for count, and two stacks become one', () => {
  const doc = person();
  const r = S.swapValue(doc, map, 'form');
  assert.equal(r.refused.length, 0);
  assert.deepEqual(r.swaps.map(s => s.count), [3, 1]);
  const inv = JSON.parse(S.write(doc)).inv.entries;
  assert.deepEqual(inv, [{ baseId: CLEAN, count: 5 }, { baseId: 'f:Skyrim.esm', count: 50 }]);
  assert.equal(r.merged.length, 1);
  assert.deepEqual(JSON.parse(S.write(doc)).equipmentDump.inv.entries, [{ baseId: CLEAN, count: 1, worn: true }]);
});

test('2 a worn stack stays its own stack', () => {
  const doc = S.parse(JSON.stringify({ formDesc: 'a02', inv: { entries: [{ baseId: GLACIER, count: 1, worn: true }, { baseId: CLEAN, count: 4 }] } }));
  S.swapValue(doc, map, 'form');
  assert.equal(JSON.parse(S.write(doc)).inv.entries.length, 2);
});

test('2 a bottle the server made on the Glacier Water base, dropped on a road, gets the Clean Water base', () => {
  const doc = S.parse(JSON.stringify({ formDesc: 'b01', baseDesc: GLACIER, worldOrCellDesc: '3c:Skyrim.esm' }));
  const r = S.swapValue(doc, map, 'form');
  assert.equal(JSON.parse(S.write(doc)).baseDesc, CLEAN);
  assert.equal(r.swaps[0].count, 1);
});

test('2 a form that is the item\'s own record is refused, never rewritten', () => {
  const doc = S.parse(JSON.stringify({ formDesc: GLACIER }));
  const r = S.swapValue(doc, map, 'form');
  assert.equal(r.refused.length, 1);
  assert.equal(JSON.parse(S.write(doc)).formDesc, GLACIER);
});

test('3 every number is written back as it was written: 3.0 stays 3.0, a long stays whole', () => {
  const text = '{"formDesc":"a03","position":[1.0,-2.50,3e2],"big":12345678901234567890,"inv":{"entries":[{"baseId":"' + GLACIER + '","count":2}]}}';
  const doc = S.parse(text);
  S.swapValue(doc, map, 'form');
  assert.equal(S.write(doc), text.replace(GLACIER, CLEAN));
});

test('3 a register\'s stall line and stock row are swapped wherever the item is named', () => {
  const doc = S.parse(JSON.stringify({ stalls: { a: { lines: [{ entry: { baseId: GLACIER, count: 4 }, price: 3, goods: GLACIER }] } } }));
  const r = S.swapValue(doc, map, 'register');
  const back = JSON.parse(S.write(doc));
  assert.equal(back.stalls.a.lines[0].entry.baseId, CLEAN);
  assert.equal(back.stalls.a.lines[0].goods, CLEAN);
  assert.equal(r.swaps.length, 2);
});

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-swap-'));
  const forms = path.join(dir, 'world', 'changeForms');
  const priv = path.join(dir, 'private');
  fs.mkdirSync(forms, { recursive: true });
  fs.mkdirSync(priv, { recursive: true });
  fs.writeFileSync(path.join(forms, 'a01.json'), S.write(person()));
  fs.writeFileSync(path.join(forms, '10_Skyrim.esm.json'), '{"formDesc":"10:Skyrim.esm","inv":{"entries":[{"baseId":"f:Skyrim.esm","count":1.0}]}}');
  fs.writeFileSync(path.join(priv, 'property.json'), JSON.stringify({ chests: { c1: { entries: [{ baseId: GLACIER, count: 2 }] } } }, null, 1));
  fs.writeFileSync(path.join(priv, 'roster.json'), '{"x":1}');
  return { dir, forms, priv };
}
const snapshot = d => S.jsonFiles(d).map(f => [path.relative(d, f), fs.readFileSync(f, 'utf8')]);

test('4 a look reads both places, says what it would change, and writes nothing', () => {
  const f = fixture();
  try {
    const before = [snapshot(f.forms), snapshot(f.priv)];
    const lines = [];
    const code = S.run({ forms: f.forms, private: f.priv, map, look: true }, s => lines.push(s));
    assert.equal(code, 0, lines.join('\n'));
    assert.match(lines.join('\n'), /SWAPPED 1 forms, 1 registers, 6 items \(look: nothing written\)/);
    assert.deepEqual([snapshot(f.forms), snapshot(f.priv)], before);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('5 the swap writes what changed, keeps each original aside first, and leaves the rest byte for byte', () => {
  const f = fixture();
  try {
    const aside = path.join(f.forms, '_discarded-t');
    const untouched = fs.readFileSync(path.join(f.forms, '10_Skyrim.esm.json'), 'utf8');
    const was = fs.readFileSync(path.join(f.priv, 'property.json'), 'utf8');
    const lines = [];
    const code = S.run({ forms: f.forms, private: f.priv, aside, map, look: false }, s => lines.push(s));
    assert.equal(code, 0, lines.join('\n'));
    assert.equal(fs.readFileSync(path.join(f.forms, '10_Skyrim.esm.json'), 'utf8'), untouched);
    assert.equal(fs.readFileSync(path.join(aside, 'private', 'property.json'), 'utf8'), was);
    assert.ok(fs.existsSync(path.join(aside, 'forms', 'a01.json')));
    for (const d of [f.forms, f.priv]) for (const [, t] of snapshot(d)) assert.ok(!t.includes(GLACIER));
    assert.equal(JSON.parse(fs.readFileSync(path.join(f.priv, 'property.json'), 'utf8')).chests.c1.entries[0].baseId, CLEAN);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('6 the item named inside a longer string stops it, and nothing is written', () => {
  const f = fixture();
  try {
    fs.writeFileSync(path.join(f.priv, 'ledger.json'), JSON.stringify({ said: 'sold 2 x ' + GLACIER }));
    const before = [snapshot(f.forms), snapshot(f.priv)];
    const lines = [];
    const code = S.run({ forms: f.forms, private: f.priv, aside: path.join(f.dir, 'aside'), map, look: false }, s => lines.push(s));
    assert.equal(code, 1);
    assert.match(lines.join('\n'), /LEFT register ledger\.json: names 13f598:windhelmsse\.esp/);
    assert.match(lines.join('\n'), /^STOP .*nothing was written$/m);
    assert.deepEqual([snapshot(f.forms), snapshot(f.priv)], before);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('6 a register that does not parse and names the item stops it', () => {
  const f = fixture();
  try {
    fs.writeFileSync(path.join(f.priv, 'bad.json'), '{"a":"' + GLACIER + '"');
    const lines = [];
    assert.equal(S.run({ private: f.priv, map, look: true }, s => lines.push(s)), 1);
    assert.match(lines.join('\n'), /STOP register bad\.json names a swapped item but does not parse/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

// ---- the box step, on a file-driver server folder of the harness's own
const pwsh = spawnSync('pwsh', ['-NoProfile', '-Command', '1'], { encoding: 'utf8', windowsHide: true }).status === 0;
function server(settings) {
  const f = fixture();
  fs.writeFileSync(path.join(f.dir, 'server-settings.json'), JSON.stringify(Object.assign({ thornswoodServer: 'dev', port: 7787, databaseDriver: 'file', databaseName: 'world' }, settings)));
  return f;
}
function step(f, look, port = 'free', main = false, deployment = '') {
  // Give the real script a port list of its own. Never depend on the
  // runner's network or on a local server being stopped (#10775).
  const script = path.join(__dirname, '..', 'scripts', 'ops', 'Swap-ForgottenForms.ps1');
  const command = [
    'function Get-NetUDPEndpoint {',
    '  [CmdletBinding()] param([int]$LocalPort)',
    '  if ($env:SWAP_PORT -eq "unknown") { throw "cannot list ports" }',
    '  $other = if ($env:SWAP_SERVER -eq "main") { 7787 } else { 7777 }',
    '  $ours = if ($env:SWAP_SERVER -eq "main") { 7777 } else { 7787 }',
    '  if (!$LocalPort -or $LocalPort -eq $other) { [pscustomobject]@{ LocalPort = $other } }',
    '  if ($env:SWAP_PORT -eq "busy") { [pscustomobject]@{ LocalPort = $ours } }',
    '}',
    '& $env:SWAP_STEP -Server $env:SWAP_SERVER -Swap $env:SWAP_PAIR -Root $env:SWAP_ROOT' +
        (look ? ' -Look' : '') + (deployment ? ' -Deployment $env:SWAP_DEPLOYMENT' : ''),
    'exit $LASTEXITCODE',
  ].join('\n');
  const env = { ...process.env, SWAP_STEP: script, SWAP_ROOT: f.dir, SWAP_PAIR: SWAP, SWAP_PORT: port,
    SWAP_SERVER: main ? 'main' : 'dev', SWAP_DEPLOYMENT: deployment };
  const r = spawnSync('pwsh', ['-NoProfile', '-Command', command], { encoding: 'utf8', windowsHide: true, env });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

test('7 an occupied or unreadable game port protects both sets of saves', () => {
  if (!pwsh) { console.log('SKIP 7 no pwsh'); return; }
  const f = server({ loadOrder: ['Skyrim.esm', 'Thornswood-Content.esp'], forgetPlugins: ['WindhelmSSE.esp'] });
  try {
    const before = [snapshot(f.forms), snapshot(f.priv)];
    for (const [port, why] of [['busy', /something holds.*7787/], ['unknown', /could not check.*7787/]]) {
      const r = step(f, false, port);
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, why);
      assert.deepEqual([snapshot(f.forms), snapshot(f.priv)], before);
    }
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('7 the step refuses while the server still loads the plugin, or does not forget it, and changes nothing', () => {
  if (!pwsh) { console.log('SKIP 7 no pwsh'); return; }
  for (const [settings, said] of [
    [{ loadOrder: ['Skyrim.esm', 'WindhelmSSE.esp'], forgetPlugins: ['WindhelmSSE.esp'] }, /is in the server's load order/],
    [{ loadOrder: ['Skyrim.esm'], forgetPlugins: [] }, /is not in the server's forgetPlugins/],
  ]) {
    const f = server(settings);
    try {
      const before = [snapshot(f.forms), snapshot(f.priv)];
      const r = step(f, false);
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, said);
      assert.deepEqual([snapshot(f.forms), snapshot(f.priv)], before);
    } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
  }
});

test('7 the step\'s look changes nothing, and the swap inside the Deployment\'s stop rewrites forms and registers', () => {
  if (!pwsh) { console.log('SKIP 7 no pwsh'); return; }
  const f = server({ loadOrder: ['Skyrim.esm', 'Thornswood-Content.esp'], forgetPlugins: ['WindhelmSSE.esp'] });
  try {
    const before = [snapshot(f.forms), snapshot(f.priv)];
    const look = step(f, true);
    assert.equal(look.code, 0, look.out);
    assert.match(look.out, /SWAPPED 1 forms, 1 registers, 6 items \(look: nothing written\)/);
    assert.deepEqual([snapshot(f.forms), snapshot(f.priv)], before);
    const r = step(f, false);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /SWAP DONE on dev/);
    for (const d of [f.forms, f.priv]) for (const [, t] of snapshot(d)) assert.ok(!t.includes(GLACIER), t);
    // Run again, it finds nothing to do: the swap is one shot by what it finds.
    const again = step(f, false);
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, /SWAPPED 0 forms, 0 registers, 0 items/);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('7 Main will only write for this Deployment with enough time on its own hold', () => {
  if (!pwsh) { console.log('SKIP 7 no pwsh'); return; }
  const f = server({ thornswoodServer: 'main', port: 7777, loadOrder: ['Skyrim.esm'], forgetPlugins: ['WindhelmSSE.esp'] });
  try {
    const before = [snapshot(f.forms), snapshot(f.priv)];
    const active = path.join(f.dir, 'Thornswood-Agent', 'state', 'working-main.json');
    const hold = path.join(f.dir, 'Thornswood-Watch', 'holds', 'Thornswood-Server.json');
    for (const file of [active, hold]) fs.mkdirSync(path.dirname(file), { recursive: true });
    const deployment = '10101555666';
    const set = Math.floor(Date.now() / 1000);
    const record = { target: 'Thornswood Server', by: 'the deploy agent, deployment-' + deployment,
      why: 'the gate may still be swapping items in the saves', set, until: set + 7200 };
    const refusal = id => {
      const result = step(f, false, 'free', true, id);
      assert.notEqual(result.code, 0, result.out);
      assert.match(result.out, /STOP .*hold/i);
      assert.deepEqual([snapshot(f.forms), snapshot(f.priv)], before);
    };
    const look = step(f, true, 'free', true);
    assert.equal(look.code, 0, look.out);
    refusal(''); // old agent
    fs.writeFileSync(active, JSON.stringify({ Deployment: deployment, Env: 'main' }));
    refusal(deployment);
    fs.writeFileSync(hold, JSON.stringify({ ...record, until: set + 120 }));
    refusal(deployment);
    fs.writeFileSync(hold, JSON.stringify({ ...record, by: 'operator' }));
    refusal(deployment);
    fs.writeFileSync(hold, JSON.stringify(record));
    refusal('10101555665'); // a previous request waking up under a later hold
    fs.writeFileSync(hold + '.checking', JSON.stringify({ ...record, by: 'operator' }));
    refusal(deployment);
    fs.unlinkSync(hold + '.checking');
    const result = step(f, false, 'free', true, deployment);
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /SWAP DONE on main/);
    for (const d of [f.forms, f.priv]) for (const [, t] of snapshot(d)) assert.ok(!t.includes(GLACIER), t);
  } finally { fs.rmSync(f.dir, { recursive: true, force: true }); }
});

test('8 the verb is in the gate with its files, held to dev or main and a swap pair', () => {
  const verbs = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'scripts', 'vps', 'gate', 'verbs.json'), 'utf8'));
  const v = verbs.verbs['Swap-ForgottenForms'];
  assert.equal(v.script, 'scripts/ops/Swap-ForgottenForms.ps1');
  assert.ok(!v.build && !v.onlyReads);
  for (const f of ['scripts/deploy/World.ps1', 'scripts/ops/SwapForgottenForms.js', 'scripts/release/Get-ScratchDir.ps1', 'scripts/vps/world.js']) assert.ok(v.reads.includes(f), f);
  assert.equal(v.params.Server, '^(dev|main)$');
  assert.equal(v.params.Look, 'switch');
  const id = new RegExp(v.params.Deployment);
  assert.ok(id.test('12345678900'));
  for (const bad of ['0', '1 -Look', '12a', '-1', '01', '']) assert.ok(!id.test(bad));
  assert.ok(new RegExp(v.params.Swap).test(SWAP));
  assert.ok(!new RegExp(v.params.Swap).test(SWAP + ' -Root C:\\x'));
  const ps = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'ops', 'Swap-ForgottenForms.ps1'), 'utf8');
  assert.match(ps, /Get-ScratchDir\.ps1/);
  assert.doesNotMatch(ps, /GetTempPath\(\)/);
});

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
