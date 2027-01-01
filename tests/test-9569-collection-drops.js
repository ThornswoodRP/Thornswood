// Taking world additions out of the collection in one revision (#9569).
// Three things the publisher refused stood in the way. Embers XD, CFTO and
// Skyrim Unbound list their files (#6888) and carry patches their installers
// put in for Capital Windhelm Expansion, JK's Skyrim and Guard Dialogue
// Overhaul, which go: a listed entry has no installer answers to change, so
// the patch plugin comes off its list ("dropPlugin"). A mod whose own plugin
// had a load rule could not go at all, though the rule only said where that
// plugin loads: the rule now goes with it. And two mods where one's plugin is
// the other's master (JK's Skyrim and its patch) could only go in one order,
// because the masters check counted a plugin the same run takes out later
// as one the revision keeps. And a mod carried as two files could not move
// one of them to a new file (Common Clothes' plugin file): the move now names
// the file it leaves.
'use strict';
const assert = require('node:assert/strict');
const { applySwaps } = require('../scripts/release/nexus-collection.js');

const md5 = c => c.repeat(32);
let tag = 0;
function entry(name, modId, fileId, files, extra) {
  tag++;
  return Object.assign({
    name, version: '1', optional: false, domainName: 'skyrimspecialedition',
    source: { type: 'nexus', modId, fileId, md5: md5('a'), fileSize: 5, logicalFilename: name, tag: 'tag' + String(tag).padStart(6, '0') },
    hashes: files.map((p, i) => ({ path: p, md5: md5(String(i % 10)) })),
    author: 'X', details: { category: 'Gameplay', type: '' }, phase: 0
  }, extra || {});
}
function base() {
  return {
    info: { name: 'Thornswood' },
    mods: [
      entry('Embers XD', 37085, 800804, ['Embers XD.esp', 'Embers XD - Patch - Capital Windhelm Expansion.esp', 'meshes\\fire.nif']),
      entry('Capital Windhelm Expansion', 42990, 188036, ['WindhelmSSE.esp']),
      entry('JK Skyrim', 6289, 189705, ['JKs Skyrim.esp']),
      entry('JK Patch', 168629, 720464, ['JKs Patch.esp']),
      entry('Kept Mod', 1, 2, ['Kept.esp'])
    ],
    modRules: [],
    pluginRules: { plugins: [{ name: 'windhelmsse.esp', after: ['embers xd.esp'] }, { name: 'kept.esp', after: ['embers xd.esp'] }], groups: [] },
    plugins: ['Embers XD.esp', 'WindhelmSSE.esp', 'JKs Skyrim.esp', 'Embers XD - Patch - Capital Windhelm Expansion.esp', 'JKs Patch.esp', 'Kept.esp'].map(name => ({ name, enabled: true }))
  };
}
const masters = { masters: {
  'Embers XD.esp': ['Skyrim.esm'],
  'Kept.esp': ['Skyrim.esm', 'Embers XD.esp']
} };
const drop = { dropPlugin: true, modId: '37085', fileId: '800804', name: 'Embers XD - Patch - Capital Windhelm Expansion.esp' };
const rmW = { remove: true, modId: '42990', fileExpression: 'CWE-42990' };
const rmJ = { remove: true, modId: '6289', fileExpression: 'JK-6289' };
const rmP = { remove: true, modId: '168629', fileExpression: 'JKP-168629' };
let passed = 0, failed = 0;
function yes(what, f) {
  try { f(); console.log('PASS  ' + what); passed++; } catch (e) { failed++; console.log('FAIL  ' + what + ': ' + e.message); }
}
const names = c => c.plugins.map(p => p.name);

yes('a patch plugin comes off a listed entry with the mod it was for, the rest of its list stays', () => {
  const c = base();
  const lines = applySwaps(c, [drop, rmW, rmJ, rmP, masters]);
  assert.deepEqual(c.mods.map(m => m.name), ['Embers XD', 'Kept Mod']);
  assert.deepEqual(c.mods[0].hashes.map(h => h.path), ['Embers XD.esp', 'meshes\\fire.nif']);
  assert.deepEqual(names(c), ['Embers XD.esp', 'Kept.esp']);
  assert.deepEqual(lines.slice(0, 2), ['Embers XD\tdropPlugin\t\tEmbers XD - Patch - Capital Windhelm Expansion.esp', 'Embers XD - Patch - Capital Windhelm Expansion.esp\tplugin\t\tremoved']);
});
yes('the order the entries come in does not matter: a master and what needs it go in either order', () => {
  for (const order of [[rmW, drop, rmJ, rmP], [rmJ, rmP, rmW, drop], [rmP, rmJ, drop, rmW]]) {
    const c = base();
    applySwaps(c, order.concat([masters]));
    assert.deepEqual(names(c), ['Embers XD.esp', 'Kept.esp']);
  }
});
yes('a plugin taken out takes its own load rule with it', () => {
  const c = base();
  applySwaps(c, [drop, rmW, rmJ, rmP, masters]);
  assert.deepEqual(c.pluginRules.plugins, [{ name: 'kept.esp', after: ['embers xd.esp'] }]);
});
yes('a rule of a plugin the revision keeps that names one taken out still stops the run', () => {
  const c = base();
  c.pluginRules.plugins.push({ name: 'embers xd.esp', after: ['windhelmsse.esp'] });
  assert.throws(() => applySwaps(c, [drop, rmW, rmJ, rmP, masters]), /A plugin rule of embers xd\.esp, which the revision keeps, names windhelmsse\.esp.*new rule in the record/);
});
yes('a plugin the revision keeps with a master that goes still stops the run', () => {
  const c = base();
  const m = { masters: Object.assign({}, masters.masters, { 'Kept.esp': ['Skyrim.esm', 'WindhelmSSE.esp'] }) };
  assert.throws(() => applySwaps(c, [drop, rmW, rmJ, rmP, m]), /Kept\.esp, which the revision still installs, has WindhelmSSE\.esp as a master/);
});
yes('leaving the patch on the list stops taking its master out', () => {
  const c = base();
  const m = { masters: Object.assign({}, masters.masters, { 'Embers XD - Patch - Capital Windhelm Expansion.esp': ['Skyrim.esm', 'Embers XD.esp', 'WindhelmSSE.esp'] }) };
  assert.throws(() => applySwaps(c, [rmW, rmJ, rmP, m]), /Patch - Capital Windhelm Expansion\.esp, which the revision still installs, has WindhelmSSE\.esp as a master/);
});
yes('a plugin another entry still lists stays on the plugin list', () => {
  const c = base();
  c.mods.push(entry('Second Copy', 7, 8, ['Embers XD - Patch - Capital Windhelm Expansion.esp']));
  const lines = applySwaps(c, [drop, masters]);
  assert.ok(names(c).includes('Embers XD - Patch - Capital Windhelm Expansion.esp'));
  assert.deepEqual(lines.slice(0, 2), ['Embers XD\tdropPlugin\t\tEmbers XD - Patch - Capital Windhelm Expansion.esp', 'Embers XD - Patch - Capital Windhelm Expansion.esp\tplugin\t\tkept, Second Copy installs it too']);
});
for (const [what, change, sw, re] of [
  ['an entry that lists no files', c => { delete c.mods[0].hashes; }, drop, /lists no files of its own.*-Replicate/],
  ['a plugin its list does not have', c => {}, Object.assign({}, drop, { name: 'Other.esp' }), /has no plugin Other\.esp at its top/],
  ['a file that is not a plugin', c => {}, Object.assign({}, drop, { name: 'meshes\\fire.nif' }), /is not a plugin at the top of a mod/],
  ['a plugin the entry patches', c => { c.mods[0].patches = { 'Embers XD - Patch - Capital Windhelm Expansion.esp': 'ABCDEF01' }; }, drop, /patches Embers XD - Patch.*leave a patch with no file/],
  ['the last file of the list', c => { c.mods[0].hashes = [c.mods[0].hashes[1]]; }, drop, /is the only file Embers XD lists\. Take the mod out instead/],
  ['a file no entry installs', c => {}, Object.assign({}, drop, { fileId: '99' }), /0 entries for Nexus file 99/]
]) {
  yes('taking a plugin off ' + what + ' is refused, and nothing changes', () => {
    const c = base();
    change(c);
    const before = JSON.stringify(c);
    assert.throws(() => applySwaps(c, [sw, masters]), re);
    assert.equal(JSON.stringify(c), before);
  });
}

// A mod carried as two files and gone whole (The City of Crossed Daggers and
// its JK's Skyrim patch, both mod 168629) goes file by file: the plugins of
// both are going, so neither needs its masters given, whichever comes first.
yes('a mod carried as two files goes file by file, and the plugins of both are going', () => {
  for (const first of [true, false]) {
    const c = base();
    const city = entry('Riften Expansion', 168629, 713547, ['Riften Expansion.esp']);
    if (first) c.mods.unshift(city); else c.mods.push(city);
    c.plugins.push({ name: 'Riften Expansion.esp', enabled: true });
    const byFile = [{ remove: true, modId: '168629', fileId: '713547', fileExpression: 'RE-713547' }, { remove: true, modId: '168629', fileId: '720464', fileExpression: 'JKP-720464' }];
    applySwaps(c, [drop, rmW, rmJ].concat(byFile, [masters]));
    assert.deepEqual(names(c), ['Embers XD.esp', 'Kept.esp']);
  }
});

// A mod carried as two files, one of them moving to a new file (Common
// Clothes: its plugin file moves, its texture file stays): the move names the
// file it leaves, and only that entry changes.
function twoFiles() {
  const c = base();
  c.mods.push(entry('Clothes plugin', 5063, 160449, ['CommonClothes.esp']));
  c.mods.push(entry('Clothes textures', 5063, 10870, ['textures\\cloth.dds']));
  c.plugins.push({ name: 'CommonClothes.esp', enabled: true });
  return c;
}
const moveCloth = { modId: '5063', fileId: '160448', version: '.99', md5: md5('c'), fileSize: 5370, logicalFilename: 'ESP --- All craftable only',
  fileExpression: 'CC-160448', hashes: [{ path: 'CommonClothes.esp', md5: md5('d') }] };
yes('a move that names the file it leaves changes that entry of a mod with two files, and the other stays', () => {
  const c = twoFiles();
  applySwaps(c, [Object.assign({ from: '160449' }, moveCloth), masters]);
  const cloth = c.mods.filter(m => m.source.modId === 5063);
  assert.deepEqual(cloth.map(m => m.source.fileId), [160448, 10870]);
  assert.deepEqual(cloth[0].hashes.map(h => h.md5), [md5('d')]);
  assert.equal(cloth[1].hashes[0].path, 'textures\\cloth.dds');
});
yes('a move of a mod with two files that names neither is refused, saying how to name one', () => {
  const c = twoFiles();
  assert.throws(() => applySwaps(c, [moveCloth, masters]), /2 entries for Nexus mod 5063.*-Mod 5063:<its file id>/s);
});
yes('a move that names a file the mod does not have is refused', () => {
  const c = twoFiles();
  assert.throws(() => applySwaps(c, [Object.assign({ from: '1' }, moveCloth), masters]), /no entry for file 1 of Nexus mod 5063/);
});

console.log(passed + ' passed, ' + failed + ' failed');
if (failed) { process.exitCode = 1; }
