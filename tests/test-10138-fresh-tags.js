// test-10138-fresh-tags.js
//
//     node tests/test-10138-fresh-tags.js
//
// A kept mod whose files a new revision changes gets a new reference tag
// (#10138). Dev revision 6 took a plugin off Immersive Armors' file list and
// kept its tag. Vortex installed the new copy beside the old one, both with
// that tag, and its collection tile takes the first mod with a tag for the
// entry: the old copy, switched off. So the collection read "Incomplete" with
// all of its mods installed and on.
//
// Each way a revision changes a kept mod is run here through applySwaps, with
// the tile's own lookup before and after, and so is each way that changes
// nothing a mod installs, which keeps the tag: a new one would have everybody
// install that mod again.
'use strict';
const assert = require('node:assert/strict');
const { applySwaps } = require('../scripts/release/nexus-collection.js');

const md5 = c => c.repeat(32);
function entry(name, modId, fileId, tag, more) {
  return Object.assign({
    name, version: '1', optional: false, domainName: 'skyrimspecialedition',
    source: { type: 'nexus', modId, fileId, md5: md5('a'), fileSize: 5, logicalFilename: name, tag },
    author: 'X', details: { category: 'Gameplay', type: '' }, phase: 0
  }, more || {});
}
const files = names => names.map((p, i) => ({ path: p, md5: md5(String(i)) }));
const fomod = idx => ({ type: 'fomod', options: [{ name: 'Step', groups: [{ name: 'Group', choices: [{ name: 'Choice ' + idx, idx }] }] }] });
function base() {
  return {
    info: { name: 'Thornswood' },
    mods: [
      entry('Gone', 9, 90, 'goneTag001', { hashes: files(['Gone.esp']) }),
      entry('Embers XD', 37085, 800804, 'embersTag1', { hashes: files(['Embers XD.esp', 'Embers Patch.esp']) }),
      entry('CFTO Winterhold', 40651, 160001, 'cftoTag001', { hashes: files(['CFTO.esp', 'Winterhold.esp']) }),
      entry('Common Clothes', 5063, 160449, 'clothTag01', { hashes: files(['CommonClothes.esp']) }),
      entry('Common Clothes textures', 5063, 10870, 'clothTag02', { hashes: files(['textures\\cloth.dds']) }),
      entry('Crash Logger PDBs', 59818, 500001, 'crashTag01'),
      entry('Answered', 7, 70, 'answerTag1', { choices: fomod(0) }),
      entry('Unlisted', 8, 80, 'unlistTag1', { choices: fomod(0) }),
      entry('Same', 6, 60, 'sameTag001')
    ],
    modRules: [
      { type: 'after', source: { tag: 'embersTag1' }, reference: { tag: 'sameTag001' } },
      { type: 'before', source: { tag: 'sameTag001' }, reference: { tag: 'answerTag1' } }
    ],
    pluginRules: { plugins: [], groups: [] },
    plugins: ['Gone.esp', 'Embers XD.esp', 'Embers Patch.esp', 'CFTO.esp', 'Winterhold.esp', 'CommonClothes.esp', 'Same.esp'].map(name => ({ name, enabled: true }))
  };
}
const masters = { masters: Object.fromEntries(['Embers XD.esp', 'CFTO.esp', 'CommonClothes.esp', 'Same.esp', 'Winterhold.esp', 'Embers Patch.esp', 'Gone.esp'].map(n => [n, ['Skyrim.esm']])) };
const drop = (modId, fileId, name) => ({ dropPlugin: true, modId, fileId, name });
const move = (modId, from, fileId, more) => Object.assign({ modId, from, fileId, version: '2', md5: md5('b'), fileSize: 6, logicalFilename: 'New file' }, more || {});

// Vortex: updating to the revision leaves an older copy that is not the
// entry's installed and switched off, and installs the entry's own after it.
// The tile takes the first mod with the entry's tag.
const of = (c, fileId) => c.mods.find(m => String(m.source.fileId) === String(fileId));
function complete(before, after) {
  const installed = [{ tag: before.source.tag, on: false }, { tag: after.source.tag, on: true }];
  return installed.find(m => m.tag === after.source.tag).on;
}

let passed = 0, failed = 0;
function yes(what, f) {
  try { f(); console.log('PASS  ' + what); passed++; } catch (e) { failed++; console.log('FAIL  ' + what + ': ' + e.message); }
}
function changes(what, was, now, swaps) {
  yes(what + ' gives the mod a new tag, and the others keep theirs', () => {
    const before = base(), after = base();
    const lines = applySwaps(after, swaps.concat([masters]));
    const a = of(before, was), b = of(after, now);
    assert.match(b.source.tag, /^[A-Za-z0-9_-]{10}$/);
    assert.notEqual(b.source.tag, a.source.tag);
    assert.equal(complete(a, b), true, 'the collection reads incomplete');
    assert.equal(lines.filter(l => l === [b.name, 'source.tag', a.source.tag, b.source.tag].join('\t')).length, 1, 'the run says the new tag once');
    for (const m of after.mods) if (m !== b) assert.equal(m.source.tag, of(before, m.source.fileId).source.tag, m.name);
    assert.equal(new Set(after.mods.map(m => m.source.tag)).size, after.mods.length, 'two mods share a tag');
  });
}

changes('a plugin off a file list (Embers XD)', 800804, 800804, [drop('37085', '800804', 'Embers Patch.esp')]);
changes('a plugin off a file list (CFTO Winterhold)', 160001, 160001, [drop('40651', '160001', 'Winterhold.esp')]);
changes('one file of a mod with two moved (Common Clothes)', 160449, 160448, [move('5063', '160449', '160448', { hashes: files(['CommonClothes.esp']) })]);
changes('a move of a mod with no list (Crash Logger PDBs)', 500001, 500002, [move('59818', '500001', '500002')]);
changes('new installer answers', 70, 70, [{ answers: true, modId: '7', fileId: '70', choices: fomod(1) }]);
changes('a file list in place of the answers', 80, 80, [{ replicate: true, modId: '8', fileId: '80', hashes: files(['Unlisted.esp']) }]);
changes('a new patch', 800804, 800804, [{ patch: true, fileId: '800804', path: 'Embers XD.esp', crc: '1A2B3C4D' }]);
changes('two changes to one mod in one run', 800804, 800804, [drop('37085', '800804', 'Embers Patch.esp'), { patch: true, fileId: '800804', path: 'Embers XD.esp', crc: '1A2B3C4D' }]);

yes('a mod rule that names the mod by its tag names the new one', () => {
  const c = base();
  applySwaps(c, [drop('37085', '800804', 'Embers Patch.esp'), { answers: true, modId: '7', fileId: '70', choices: fomod(1) }, masters]);
  assert.notEqual(c.modRules[0].source.tag, 'embersTag1');
  assert.equal(c.modRules[0].source.tag, of(c, 800804).source.tag);
  assert.equal(c.modRules[0].reference.tag, 'sameTag001');
  assert.equal(c.modRules[1].reference.tag, of(c, 70).source.tag);
});
yes('taking a mod out, a load rule and the same answers again leave every kept mod its tag', () => {
  const before = base(), after = base();
  applySwaps(after, [
    { remove: true, modId: '9', fileExpression: 'Gone-9' },
    { rule: true, name: 'Same.esp', after: ['CFTO.esp'] },
    { answers: true, modId: '7', fileId: '70', choices: fomod(0) },
    masters
  ]);
  assert.deepEqual(after.mods.map(m => m.source.tag), before.mods.slice(1).map(m => m.source.tag));
});
yes('two mods that already share a tag stop the run when one changes, because the rules name neither alone', () => {
  const c = base();
  of(c, 60).source.tag = 'embersTag1';
  assert.throws(() => applySwaps(c, [drop('37085', '800804', 'Embers Patch.esp'), masters]), /Embers XD has no unique existing reference tag/);
});

console.log(passed + ' passed, ' + failed + ' failed');
if (failed) { process.exitCode = 1; }
