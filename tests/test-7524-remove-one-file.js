// One entry of a mod the collection carries twice can be taken out (#7524).
// Engine Fixes is two entries, its main file and its SKSE64 preloader
// (d3dx9_42.dll), and the preloader has to leave: it loaded Engine Fixes and
// SKSE Menu Framework into every start of the game, with SKSE or without, and
// SkyrimPlatform preloads them in SKSE's own preload phase now. -Remove names
// a mod by its number and refuses one with two entries; -RemoveFile names the
// entry by the Nexus file it installs, and only that entry goes.
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { applySwaps } = require('../scripts/release/nexus-collection.js');

const md5 = c => c.repeat(32);
function base() {
  return {
    info: { name: 'Thornswood' },
    mods: [
      { name: 'Engine Fixes - SKSE64 Preloader', version: '7', optional: false, domainName: 'skyrimspecialedition',
        source: { type: 'nexus', modId: 17230, fileId: 725261, md5: md5('a'), fileSize: 5, logicalFilename: 'Part 2', tag: 'efTag00001' },
        hashes: [{ path: 'd3dx9_42.dll', md5: md5('1') }], author: 'X', details: { category: 'Utilities', type: 'dinput' }, phase: 0 },
      { name: 'Engine Fixes - Main File', version: '7', optional: false, domainName: 'skyrimspecialedition',
        source: { type: 'nexus', modId: 17230, fileId: 725753, md5: md5('b'), fileSize: 6, logicalFilename: 'Part 1', tag: 'efTag00002' },
        hashes: [{ path: 'SKSE\\Plugins\\EngineFixes.dll', md5: md5('2') }, { path: 'SKSE\\Plugins\\EngineFixes_preload.txt', md5: md5('3') }],
        author: 'X', details: { category: 'Utilities', type: '' }, phase: 0 },
      { name: 'QuickLoot IE', version: '4', optional: false, domainName: 'skyrimspecialedition',
        source: { type: 'nexus', modId: 120075, fileId: 9, md5: md5('c'), fileSize: 6, logicalFilename: 'QL', tag: 'qlTag00001' },
        hashes: [{ path: 'QuickLootIE.esp', md5: md5('4') }], author: 'Y', details: { category: 'UI', type: '' }, phase: 0 }
    ],
    modRules: [], pluginRules: { plugins: [], groups: [] },
    plugins: [{ name: 'QuickLootIE.esp', enabled: true }]
  };
}
const masters = { masters: { 'QuickLootIE.esp': ['Skyrim.esm'] } };
const rm = extra => Object.assign({ remove: true, modId: '17230', fileId: '725261', fileExpression: 'Engine Fixes Part 2-17230-7' }, extra);
let passed = 0, failed = 0;
function yes(what, f) {
  try { f(); console.log('PASS  ' + what); passed++; } catch (e) { failed++; console.log('FAIL  ' + what + ': ' + e.message); }
}

yes('the preloader entry is taken out by its file, and the main file stays', () => {
  const c = base();
  const lines = applySwaps(c, [rm(), masters]);
  assert.deepEqual(c.mods.map(m => m.name), ['Engine Fixes - Main File', 'QuickLoot IE']);
  assert.deepEqual(c.plugins, [{ name: 'QuickLootIE.esp', enabled: true }]);
  assert.deepEqual(lines, ['Engine Fixes - SKSE64 Preloader\tremoved\t\tfile 725261']);
});
yes('  the same with the other entry named: only that one goes', () => {
  const c = base();
  applySwaps(c, [rm({ fileId: '725753' }), masters]);
  assert.deepEqual(c.mods.map(m => m.name), ['Engine Fixes - SKSE64 Preloader', 'QuickLoot IE']);
});
yes('the mod by its number alone is still refused, naming both entries and -RemoveFile', () => {
  assert.throws(() => applySwaps(base(), [{ remove: true, modId: '17230', fileExpression: 'x' }, masters]),
    /2 entries for Nexus mod 17230.*SKSE64 Preloader and Engine Fixes - Main File.*-RemoveFile/s);
});
yes('a file the revision does not install is refused, nothing taken out', () => {
  const c = base();
  assert.throws(() => applySwaps(c, [rm({ fileId: '111' }), masters]), /0 entries for Nexus file 111 of mod 17230/);
  assert.equal(c.mods.length, 3);
});
yes('a file of another mod is refused', () => {
  assert.throws(() => applySwaps(base(), [rm({ fileId: '9' }), masters]), /0 entries for Nexus file 9 of mod 17230/);
});
yes('a file id that is not a number is refused', () => {
  assert.throws(() => applySwaps(base(), [rm({ fileId: 'x1' }), masters]), /has no file id/);
});
yes('a rule naming the entry still stops it, as for -Remove', () => {
  const c = base();
  c.modRules = [{ type: 'after', source: { fileMD5: md5('b') }, reference: { fileMD5: md5('a') } }];
  assert.throws(() => applySwaps(c, [rm(), masters]), /mod rules name Engine Fixes - SKSE64 Preloader/);
});

// The preloader is a dinput entry with no list of its files: its paths are
// from the game folder, so only what is under its Data folder can be a
// plugin, and a file at its top is not one.
function dinputBase() {
  const c = base();
  delete c.mods[0].hashes;
  c.mods[0].details.type = 'dinput';
  c.plugins.push({ name: 'Root.esp', enabled: true });
  c.mods[2].hashes.push({ path: 'Root.esp', md5: md5('9') });
  return { c };
}
yes('a dinput entry with no list is taken out with the files read from its archive, and brings no plugin from the game folder', () => {
  const { c } = dinputBase();
  const read = [{ path: 'd3dx9_42.dll', md5: md5('1') }, { path: 'Root.esp', md5: md5('5') }];
  const lines = applySwaps(c, [rm({ hashes: read }), { masters: { 'QuickLootIE.esp': ['Skyrim.esm'], 'Root.esp': ['Skyrim.esm'] } }]);
  assert.deepEqual(c.mods.map(m => m.name), ['Engine Fixes - Main File', 'QuickLoot IE']);
  assert.deepEqual(c.plugins.map(p => p.name), ['QuickLootIE.esp', 'Root.esp']);
  assert.deepEqual(lines, ['Engine Fixes - SKSE64 Preloader\tremoved\t\tfile 725261']);
});
yes('  a plugin under a dinput entry\'s Data folder is one it brings, and comes off the list', () => {
  const { c } = dinputBase();
  c.plugins.push({ name: 'Under.esp', enabled: true });
  const read = [{ path: 'd3dx9_42.dll', md5: md5('1') }, { path: 'Data\\Under.esp', md5: md5('6') }];
  applySwaps(c, [rm({ hashes: read }), { masters: { 'QuickLootIE.esp': ['Skyrim.esm'], 'Root.esp': ['Skyrim.esm'] } }]);
  assert.deepEqual(c.plugins.map(p => p.name), ['QuickLootIE.esp', 'Root.esp']);
});

const root = path.join(__dirname, '..');
const ps = fs.readFileSync(path.join(root, 'scripts', 'release', 'New-NexusRevision.ps1'), 'utf8');
yes('New-NexusRevision.ps1 takes -RemoveFile and sends its file id with the remove', () => {
  assert.match(ps, /\[string\[\]\]\$RemoveFile = @\(\)/);
  assert.match(ps, /\.PARAMETER RemoveFile/);
  const at = ps.indexOf('# Each mod taken out, with its file name on Nexus (TAKING A MOD OUT).');
  assert.ok(at > 0, 'the loop that takes mods out is there');
  const loop = ps.slice(at, ps.indexOf('# ------------------------------------------------- the files they install ---', at));
  assert.match(loop, /foreach \(\$rf in \$RemoveFile\)/);
  assert.match(loop, /\$rm\.fileId = \$rmv\.FileId/);
  assert.match(loop, /\$ef = Get-EntryFiles \$e -ForRemove/, 'an entry with no list still has its archive read (#4511), a dinput one too');
  const fn = ps.slice(ps.indexOf('function Get-EntryFiles('), ps.indexOf('function Get-EntryFiles(') + 600);
  assert.match(fn, /-not \(\$ForRemove -and \$type -eq 'dinput'\)/, 'only a remove reads a dinput entry; -Replicate still refuses one');
});
yes('  and the masters a remove needs are read for -RemoveFile too', () => {
  assert.match(ps, /if \(\$adds\.Count -or \$rules\.Count -or \$removals\.Count -or \$dropPlugins\.Count\) \{/);
});
yes('the Nexus run lets a session give -RemoveFile, file ids only', () => {
  const v = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'release', 'nexus-verbs.json'), 'utf8')).verbs['New-NexusRevision'];
  assert.ok(v.lists.includes('RemoveFile'));
  const re = new RegExp(v.params.RemoveFile);
  assert.ok(re.test('725261'));
  assert.ok(re.test('725261,725753'));
  assert.ok(!re.test('17230:725261'));
  assert.ok(!re.test('725261 -Publish 3'));
});

console.log(passed + ' passed, ' + failed + ' failed');
process.exitCode = failed ? 1 : 0;
