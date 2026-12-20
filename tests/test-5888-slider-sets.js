'use strict';
/*
  test-5888-slider-sets.js

      node tests/test-5888-slider-sets.js
      node tests/test-5888-slider-sets.js <a Nexus-Run's slidersets.json>

  #5888. The collection installs two BodySlide slider set downloads, Common
  Clothes and Armors -3BA- Bodyslide (83980, file 355184) and More Craftable
  Equipment - CBBE Bodyslide (44666, file 338437), and nothing in the
  repository said which slider sets they bring or where BodySlide writes
  each one. records/bodyslide-slidersets.json is that record, taken from
  Install-NexusRevision's slidersets.json for the revision records/
  collection.json names (metadata only: no .osp is in the repository). This
  holds it:

    S1  the record is there and names the collection and revision that
        records/collection.json does
    S2  both slider set files of the issue are pinned by records/collection.json
        and in the record, and every file in the record is a file the
        collection pins
    S3  each file is under CalienteTools\BodySlide\SliderSets with a sha256
        and size, and each set has its name, OutputPath, OutputFile and
        GenWeights
    S4  compare() stops on a run whose revision or collection differs, on a
        .osp or a set the run returned that the record leaves out, and on a
        sha256 or set that differs (fixtures made from the record)
    S5  no .osp is in the repository
    S6  with a run's slidersets.json named, the record holds all of it

  Reads only the repository, and the one file named.
*/
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function yes(w, c) { if (c) { pass++; console.log('PASS  ' + w); } else { fail++; console.log('FAIL  ' + w); } }

const WANT = [{ modId: 83980, fileId: 355184 }, { modId: 44666, fileId: 338437 }];
const OSP = /^Data\\CalienteTools\\BodySlide\\SliderSets\\[^\\]+\.osp$/i;
const key = (f) => String(f.path || '').toLowerCase();

// What the record leaves out of, or says differently from, a run's
// slidersets.json. An empty list means the record holds the run.
function compare(record, run) {
  const out = [];
  if (String(run.collection) !== String(record.collection)) out.push('the run is of collection ' + run.collection + ', the record of ' + record.collection);
  if (Number(run.revision) !== Number(record.revision)) out.push('the run is of revision ' + run.revision + ', the record of ' + record.revision);
  const mine = new Map((record.files || []).map((f) => [key(f), f]));
  for (const f of run.files || []) {
    const r = mine.get(key(f));
    if (!r) { out.push(f.path + ' is in the run and not in the record'); continue; }
    if (String(r.sha256).toLowerCase() !== String(f.sha256).toLowerCase()) out.push(f.path + ': the record\'s sha256 is not the run\'s');
    if (Number(r.modId) !== Number(f.modId) || Number(r.fileId) !== Number(f.fileId)) out.push(f.path + ': the record names another Nexus file');
    const sets = new Map((r.sets || []).map((s) => [s.name, s]));
    for (const s of f.sets || []) {
      const m = sets.get(s.name);
      if (!m) { out.push(f.path + ': set ' + s.name + ' is in the run and not in the record'); continue; }
      for (const k of ['outputPath', 'outputFile', 'genWeights']) {
        if (m[k] !== s[k]) out.push(f.path + ': set ' + s.name + ' has another ' + k);
      }
    }
  }
  for (const r of record.files || []) {
    if (!(run.files || []).some((f) => key(f) === key(r))) out.push(r.path + ' is in the record and not in the run');
  }
  return out;
}

const collection = JSON.parse(fs.readFileSync(path.join(ROOT, 'records', 'collection.json'), 'utf8'));
const at = path.join(ROOT, 'records', 'bodyslide-slidersets.json');
const record = fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : null;

// S1
yes('S1 records/bodyslide-slidersets.json is there', !!record);
const rec = record || { files: [] };
yes('S1 it names the collection and revision records/collection.json does (' + collection.collection + ' ' + collection.revision + ')',
    !!record && rec.collection === collection.collection && Number(rec.revision) === Number(collection.revision));

// S2
const pinned = (m) => (collection.mods || []).some((x) => x.modId === m.modId && x.fileId === m.fileId);
for (const w of WANT) {
  yes('S2 ' + w.modId + ' file ' + w.fileId + ' is pinned by records/collection.json', pinned(w));
  yes('S2 ' + w.modId + ' file ' + w.fileId + ' has slider set files in the record',
      (rec.files || []).some((f) => f.modId === w.modId && f.fileId === w.fileId));
}
const unpinned = (rec.files || []).filter((f) => !pinned(f));
yes('S2 every file in the record is one the collection pins' + (unpinned.length ? ' (not: ' + unpinned.map((f) => f.path).join(', ') + ')' : ''),
    !!record && unpinned.length === 0);

// S3
const bad = [];
for (const f of rec.files || []) {
  if (!OSP.test(String(f.path))) bad.push(f.path + ' is not a slider set path');
  if (!/^[0-9a-f]{64}$/.test(String(f.sha256))) bad.push(f.path + ' has no sha256');
  if (!(Number.isInteger(f.size) && f.size > 0)) bad.push(f.path + ' has no size');
  if (!Array.isArray(f.sets) || !f.sets.length) bad.push(f.path + ' has no sets');
  for (const s of f.sets || []) {
    if (!s.name || typeof s.outputPath !== 'string' || !s.outputFile || typeof s.genWeights !== 'boolean') bad.push(f.path + ': a set lacks its name, OutputPath, OutputFile or GenWeights');
  }
}
yes('S3 each file and set is complete' + (bad.length ? ' (' + bad.slice(0, 5).join('; ') + ')' : ''), !!record && (rec.files || []).length > 0 && bad.length === 0);

// S4, on fixtures made from the record, so they are the record's own shape.
const copy = () => JSON.parse(JSON.stringify(rec));
yes('S4 the record holds a run that is the same as it', !!record && compare(rec, copy()).length === 0);
const older = copy(); older.revision = Number(rec.revision) - 1;
yes('S4 a run of another revision is caught', compare(rec, older).some((l) => /revision/.test(l)));
const other = copy(); other.collection = 'tyfwjk';
yes('S4 a run of another collection is caught', compare(rec, other).some((l) => /collection/.test(l)));
const moreFile = copy();
moreFile.files.push({ path: 'Data\\CalienteTools\\BodySlide\\SliderSets\\Unrecorded.osp', sha256: '0'.repeat(64), size: 1, modId: WANT[0].modId, fileId: WANT[0].fileId, sets: [{ name: 'Unrecorded', outputPath: 'meshes\\x', outputFile: 'x', genWeights: true }] });
yes('S4 a .osp the run returned and the record leaves out is caught', compare(rec, moreFile).some((l) => /Unrecorded\.osp is in the run and not in the record/.test(l)));
const moreSet = copy();
if (moreSet.files.length) moreSet.files[0].sets.push({ name: 'Unrecorded set', outputPath: 'meshes\\x', outputFile: 'x', genWeights: false });
yes('S4 a set the run returned and the record leaves out is caught', compare(rec, moreSet).some((l) => /Unrecorded set is in the run and not in the record/.test(l)));
const otherSha = copy();
if (otherSha.files.length) otherSha.files[0].sha256 = 'f'.repeat(64);
yes('S4 a sha256 that differs is caught', compare(rec, otherSha).some((l) => /sha256/.test(l)));
const otherWeights = copy();
if (otherWeights.files.length && otherWeights.files[0].sets.length) otherWeights.files[0].sets[0].genWeights = !otherWeights.files[0].sets[0].genWeights;
yes('S4 a set whose GenWeights differs is caught', compare(rec, otherWeights).some((l) => /genWeights/.test(l)));

// S5
let osp = [];
try { osp = execFileSync('git', ['ls-files', '-z', '--', '*.osp', '*.OSP'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean); }
catch (e) { osp = ['git ls-files could not run: ' + e.message]; }
yes('S5 no .osp is in the repository' + (osp.length ? ' (' + osp.join(', ') + ')' : ''), osp.length === 0);

// S6
if (process.argv[2]) {
  const run = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
  const gap = compare(rec, run);
  for (const l of gap) console.log('      ' + l);
  yes('S6 the record holds all of ' + process.argv[2], gap.length === 0);
}

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
