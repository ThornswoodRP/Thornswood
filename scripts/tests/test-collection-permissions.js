// test-collection-permissions.js
//
//     node scripts\tests\test-collection-permissions.js
//
// Issue #3649: what each collection mod's own Nexus page says about being put
// in a collection, in records\collection-permissions.json, and the check that
// holds a revision to it (scripts\release\collection-permissions.js, run by
// New-NexusRevision.ps1).
//
// WHY. Mods went into collection 7essxf with nobody reading each page's
// Permissions and credits. Atlas Map Markers SE (24104) was in revision 5,
// and its plugin in records\collection-plugins.json, with "You are not allowed
// to package this mod as part of a mod collection" on its page; an audit found
// it on 26 October, nothing that ran did.
//
// It checks:
//   1. the record reads, every mod in it has every field, and a reading has a
//      date, who read it, a collections value the check knows and the page's
//      own words, with no mail address copied in;
//   2. it is the record of the revision records\collection-plugins.json is,
//      and every plugin there but the game's own (the six, and what
//      records/creation-plugins.json names) is named by a mod in it,
//      so a plugin cannot reach the servers from a mod nobody read;
//   3. every mod in it has a reading, or is one of Thornswood's own two, and
//      a reading of Nexus's own list of permissions since 20 December 2026
//      has its AI and forks terms (#10518);
//   4. the check refuses a mod with no reading, a mod the record does not
//      have and a mod whose page does not allow it in a collection, and lets
//      through "allowed", "not stated" and ours, on planted records;
//   5. update keeps each reading, drops a mod the collection no longer
//      carries and brings a new one in unread;
//   6. New-NexusRevision.ps1 runs the check on the revision it makes and on a
//      draft before it publishes it (test-2914-nexus-scripts.ps1 runs both).
//
// It names, on a NOTE line, each mod whose page says no, which the published
// collection still carries until its own issue is done.
//
// Read only.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const cp = require(path.join(ROOT, 'scripts', 'release', 'collection-permissions.js'));
const PLUGINS = path.join(ROOT, 'records', 'collection-plugins.json');
const OURS = [192001, 192762];   // Thornswood Content and the Thornswood Client Runtime
const GAME = ['skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm', '_resourcepack.esl'];
// And the Skyrim.ccc plugins records/creation-plugins.json names: game files
// every copy has, which no mod carries (docs/LOAD-ORDER-MOVE.md).
const CREATION = path.join(ROOT, 'records', 'creation-plugins.json');
if (fs.existsSync(CREATION)) { for (const c of JSON.parse(fs.readFileSync(CREATION, 'utf8').replace(/^\uFEFF/, '')).plugins) { GAME.push(String(c.name).toLowerCase()); } }

let pass = 0, fail = 0;
function yes(what, cond, more) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (more ? '\n      ' + more : '')); }
}

// 1. the record and its shape
let record = null;
try { record = cp.readRecord(); } catch (e) { yes('records/collection-permissions.json reads: ' + e.message, false); }
if (!record) { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = 1; return; }
const shape = cp.shapeProblems(record);
yes('every mod in the record has every field, and every reading a date, a reader, a known collections value and the page\'s words', shape.length === 0, shape.slice(0, 8).join('; '));

// 2. the same revision as the plugin record, and every plugin from a listed mod
const plugins = JSON.parse(fs.readFileSync(PLUGINS, 'utf8'));
yes('it is the record of collection ' + plugins.collection + ' revision ' + plugins.revision + ', as records/collection-plugins.json is',
  record.collection === plugins.collection && record.revision === plugins.revision,
  'collection-permissions.json says ' + record.collection + ' revision ' + record.revision);
const named = new Set();
for (const m of record.mods) for (const p of m.plugins || []) named.add(p.toLowerCase());
const loose = plugins.plugins.map(p => p.name).filter(n => GAME.indexOf(n.toLowerCase()) < 0 && !named.has(n.toLowerCase()));
yes('every plugin in records/collection-plugins.json but the game\'s own six comes from a mod in the record', loose.length === 0, loose.join(', '));

// 3. every page read
const unread = record.mods.filter(m => m.ours !== true && m.reading === null);
yes('every mod\'s page has been read (' + (record.mods.length - unread.length) + ' of ' + record.mods.length + ')', unread.length === 0,
  unread.length + ' not read yet, the first: ' + unread.slice(0, 5).map(m => m.modId + ' ' + m.name).join('; '));
const ours = record.mods.filter(m => m.ours === true).map(m => m.modId);
yes('only Thornswood\'s own mods are marked ours', ours.length === OURS.length && OURS.every(id => ours.indexOf(id) >= 0), 'ours: ' + ours.join(', '));

// 3b. Nexus's two newer terms (#10518). Nexus added them to its own list of
// permissions after the readings of 27 October, so those readings lacked them
// and nothing said so. A page that shows Nexus's list shows both; one with
// the author's own instructions in its place shows neither, and is not held
// to them. 20 December is the first reading here that has them.
const NEWER = ['AI Modification & Training permission', 'Forks/Parallel versions permission'];
const NEWER_SINCE = '2026-12-20';
function lacksNewer(rec) {
  return rec.mods.concat(rec.others || []).filter(m => m.reading && m.reading.terms && m.reading.terms['Modification permission'] !== undefined &&
    NEWER.some(t => m.reading.terms[t] === undefined));
}
function since(m) { return m.reading.read >= NEWER_SINCE; }
const lacks = lacksNewer(record);
yes('every reading of Nexus\'s list of permissions since ' + NEWER_SINCE + ' has both the AI and the forks term', !lacks.some(since),
  lacks.filter(since).map(m => m.modId + ' ' + m.name).join('; '));
for (const m of lacks.filter(m => !since(m))) console.log('NOTE  mod ' + m.modId + ' (' + m.name + '): its page was last read ' + m.reading.read + ', before Nexus showed the AI and forks terms');

const no = record.mods.filter(m => m.reading && m.reading.collections === 'not allowed');
for (const m of no) console.log('NOTE  mod ' + m.modId + ' (' + m.name + '): its page, read ' + m.reading.read + ', does not allow it in a collection; revision ' + record.revision + ' carries it');

// 4. the check, on planted records
function mod(id, reading, ours) {
  const m = { modId: id, name: 'Mod ' + id, author: 'Someone', files: [{ fileId: 1, name: 'f', version: '1' }], plugins: [], page: 'https://www.nexusmods.com/skyrimspecialedition/mods/' + id + '?tab=description' };
  if (ours) m.ours = true;
  m.reading = reading;
  return m;
}
function read(collections) { return { read: '2026-10-27', by: 'the test', collections: collections, terms: { "Author's instructions": 'x' } }; }
// An allowed reading carries what allows it (#4190): here an open licence.
const allowedRead = Object.assign(read('allowed'), { licence: { name: 'MIT' } });
const planted = { version: 1, collection: '7essxf', revision: 5, mods: [mod(10, allowedRead), mod(20, read('not stated')), mod(30, read('not allowed')), mod(40, null), mod(50, null, true)] };
yes('a planted record has the shape the check takes', cp.shapeProblems(planted).length === 0, cp.shapeProblems(planted).join('; '));
const r = cp.refusals(planted, [10, 20, 30, 40, 50, 60]);
yes('the check refuses the mod whose page does not allow it in a collection', r.some(x => x.modId === 30 && /does not allow it in a collection/.test(x.why)));
yes('the check refuses the mod nobody has read, naming its page', r.some(x => x.modId === 40 && x.why.indexOf(planted.mods[3].page) >= 0));
yes('the check refuses a mod the record does not have', r.some(x => x.modId === 60 && /not in the record/.test(x.why)));
yes('the check lets through allowed, not stated and ours, and nothing else', r.map(x => x.modId).join() === '30,40,60');
function bad(change) { const c = JSON.parse(JSON.stringify(planted)); change(c); return cp.shapeProblems(c); }
yes('a collections value the check does not know is a shape problem', bad(c => { c.mods[0].reading.collections = 'yes'; }).length > 0);
yes('a reading with a mail address in it is a shape problem', bad(c => { c.mods[0].reading.terms.x = 'write to someone@example.com'; }).length > 0);
yes('a reading with no date is a shape problem', bad(c => { delete c.mods[0].reading.read; }).length > 0);
yes('a page that is not the mod\'s own is a shape problem', bad(c => { c.mods[0].page = 'https://www.nexusmods.com/skyrimspecialedition/mods/99?tab=description'; }).length > 0);
yes('a mod of ours with a reading is a shape problem', bad(c => { c.mods[4].reading = read('allowed'); }).length > 0);
function newer(date, terms) {
  const x = read('not stated');
  x.read = date;
  x.terms = Object.assign({ 'Modification permission': 'x' }, terms);
  return lacksNewer({ mods: [mod(20, x)] }).filter(since).length;
}
yes('#10518 a new reading of Nexus\'s list with neither newer term is caught', newer('2026-12-27', {}) === 1);
yes('#10518 and one with only one of the two', newer('2026-12-27', { [NEWER[0]]: 'x' }) === 1 && newer('2026-12-27', { [NEWER[1]]: 'x' }) === 1);
yes('#10518 one with both is not, nor one from before Nexus had them', newer('2026-12-27', { [NEWER[0]]: 'x', [NEWER[1]]: 'x' }) === 0 && newer('2026-10-27', {}) === 0);
const own = read('not stated');
own.read = '2026-12-27';
yes('#10518 a page with the author\'s own instructions in place of the list is not held to them', lacksNewer({ mods: [mod(20, own)] }).length === 0);

// 4b. What makes a reading (#4190). SKSE Menu Framework's page points to
// its licence file, GPL-3.0, without naming it, and was read "not stated",
// while Crash Logger's page, saying the same of its own, was read
// "allowed": nothing wrote down what makes a reading allowed. The rule is in
// records\README.md and collection-permissions.js ruled(), and the record's
// own shape holds every reading to it.
yes('collection-permissions.js says what each reading comes to by one rule (ruled)', typeof cp.ruled === 'function');
if (typeof cp.ruled === 'function') {
  const off = record.mods.filter(m => m.reading && cp.ruled(m.reading) !== m.reading.collections);
  yes('every reading in the record is what the rule gives', off.length === 0,
    off.slice(0, 6).map(m => m.modId + ' ' + m.name + ' reads "' + m.reading.collections + '", the rule gives "' + cp.ruled(m.reading) + '"').join('; '));
}
const crashReadmeOrigin = 'https://github.com';
const crashReadmePath = '/alandtse/CrashLoggerSSE/blob/f039ed16a328da96b27c02c2845a486233e89757/README.md';
const crashReadmeUrl = crashReadmeOrigin + crashReadmePath;
function isCrashSourceUrl(value) {
  if (typeof value !== 'string') return false;
  let source;
  try {
    source = new URL(value);
  } catch {
    return false;
  }
  return source.origin === crashReadmeOrigin && source.pathname === crashReadmePath &&
    value === source.origin + source.pathname;
}
yes('the pinned Crash Logger README is valid standalone evidence', isCrashSourceUrl(crashReadmeUrl));
for (const [kind, value] of [
  ['URL in prose', 'Source: ' + crashReadmeUrl],
  ['URL in another site\'s query', 'https://example.invalid/?source=' + crashReadmeUrl],
  ['wrong origin', 'https://example.invalid' + crashReadmePath],
  ['credentials', 'https://reader@github.com' + crashReadmePath],
  ['moving ref', crashReadmeUrl.replace(/[a-f0-9]{40}/, 'main')],
  ['wrong commit', crashReadmeUrl.replace(/[a-f0-9]{40}/, '0'.repeat(40))],
  ['extra path', crashReadmeUrl + '/extra'],
  ['query', crashReadmeUrl + '?plain=1'],
  ['fragment', crashReadmeUrl + '#license'],
  ['surrounding whitespace', ' ' + crashReadmeUrl + ' '],
  ['missing value', undefined]
]) {
  yes('Crash Logger source rejects ' + kind, !isCrashSourceUrl(value));
}

const crash = record.mods.find(m => m.modId === 59818)?.reading;
const crashSource = crash?.terms?.['Upstream licence (source reading)'] || '';
yes('Crash Logger records the upstream licence and its reader without extending it to the separate Skyrim PDBs download (#5993)',
  crash?.collections === 'not stated' && !crash.licence &&
  /GPL-3\.0-or-later/.test(crashSource) && isCrashSourceUrl(crash.terms['Upstream licence (source URL)']) &&
  /Read \d{4}-\d{2}-\d{2} by [^;]+;/.test(crashSource) && /does not establish terms for the separate Skyrim PDBs/.test(crashSource));
const smf = record.mods.find(m => m.modId === 120352);
yes('SKSE Menu Framework reads allowed, through the GPL-3.0 licence file its page points to, with who read that file',
  !!smf && smf.reading && smf.reading.collections === 'allowed' && smf.reading.licence && /GPL-3\.0/.test(smf.reading.licence.name) &&
  !!smf.reading.licence.at && !!smf.reading.licence.read && !!smf.reading.licence.by);
yes('a reading marked allowed with nothing that allows it is a shape problem', bad(c => { delete c.mods[0].reading.licence; }).length > 0);
yes('a reading marked not stated whose page allows uploads elsewhere is a shape problem',
  bad(c => { c.mods[1].reading.terms['Upload permission'] = 'You can upload this file to other sites but you must credit me as the creator of the file'; }).length > 0);
yes('  and marked allowed on that line it is not', bad(c => { c.mods[1].reading.collections = 'allowed'; c.mods[1].reading.terms['Upload permission'] = 'You can upload this file to other sites but you must credit me as the creator of the file'; }).length === 0);
yes('a licence the page only links, with nobody named as reading the file, is a shape problem', bad(c => { c.mods[0].reading.licence.at = 'the LICENSE file the page links'; }).length > 0);
yes('a grant that is not in the page\'s words is a shape problem', bad(c => { delete c.mods[0].reading.licence; c.mods[0].reading.grant = 'do anything'; }).length > 0);
yes('a line against collections stays the reader\'s not allowed, whatever else the page says', bad(c => { c.mods[2].reading.licence = { name: 'MIT' }; }).length === 0);
const readme = fs.readFileSync(path.join(ROOT, 'records', 'README.md'), 'utf8');
yes('records/README.md says what makes a reading allowed', /What makes a reading `allowed`/.test(readme));

// 5. update
const collection = { mods: [
  { name: 'Mod 10 file', version: '2', source: { type: 'nexus', modId: 10, fileId: 11 }, author: 'Someone' },
  { name: 'New Mod', version: '1', source: { type: 'nexus', modId: 70, fileId: 71 }, author: 'Another', hashes: [{ path: 'New.esp', md5: 'x' }, { path: 'meshes\\a.nif', md5: 'y' }] },
] };
const u = cp.updated(planted, collection, 6);
yes('update writes the new revision with only the mods the collection carries', u.revision === 6 && u.mods.map(m => m.modId).join() === '10,70');
yes('update keeps a mod\'s reading and takes its new file', JSON.stringify(u.mods[0].reading) === JSON.stringify(planted.mods[0].reading) && u.mods[0].files[0].fileId === 11);
yes('update brings a new mod in unread, with the plugins its hashes name', u.mods[1].reading === null && u.mods[1].plugins.join() === 'New.esp' && cp.refusals(u, [70]).length === 1);
yes('what update writes has the shape the check takes', cp.shapeProblems(u).length === 0, cp.shapeProblems(u).join('; '));

// 5b. Entries that are not Nexus mods (#4278). check and update took only
// entries whose source is nexus, so a bundled, direct or manual entry was
// never held to the record and New-NexusRevision still said every mod was
// allowed. A bundled entry is a file packed into the collection archive
// itself, so it most needs a reading. The record's others list carries them,
// by Vortex's source type and the entry's name.
const os = require('os');
const { spawnSync } = require('child_process');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tcp-4278-'));
function check(rec, col) {
  const rf = path.join(TMP, 'record.json'), cf = path.join(TMP, 'collection.json');
  fs.writeFileSync(rf, JSON.stringify(rec));
  fs.writeFileSync(cf, JSON.stringify(col));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'release', 'collection-permissions.js'), 'check', '--record', rf, cf], { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const withBundle = { mods: [
  { name: 'Mod 10 file', version: '1', source: { type: 'nexus', modId: 10, fileId: 11 } },
  { name: 'A Packed Patch', version: '1', source: { type: 'bundle', fileExpression: 'A Packed Patch' } },
] };
let c = check(planted, withBundle);
yes('#4278 check refuses a bundled entry the record has nothing on, naming it', c.code === 1 && /A Packed Patch/.test(c.out) && /not a Nexus mod/.test(c.out), c.code + ' ' + c.out.trim());
const covered = JSON.parse(JSON.stringify(planted));
covered.others = [{ type: 'bundle', name: 'A Packed Patch', reading: allowedRead }];
yes('#4278 a record whose others list reads that entry has the shape the check takes', cp.shapeProblems(covered).length === 0, cp.shapeProblems(covered).join('; '));
c = check(covered, withBundle);
yes('#4278 and check lets it through', c.code === 0, c.code + ' ' + c.out.trim());
const unreadOther = JSON.parse(JSON.stringify(covered)); unreadOther.others[0].reading = null;
c = check(unreadOther, withBundle);
yes('#4278 an entry in others nobody has read is refused', c.code === 1 && /A Packed Patch/.test(c.out), c.code + ' ' + c.out.trim());
const ourOther = JSON.parse(JSON.stringify(covered)); ourOther.others[0] = { type: 'bundle', name: 'A Packed Patch', ours: true, reading: null };
c = check(ourOther, withBundle);
yes('#4278 one of ours needs no reading', c.code === 0, c.code + ' ' + c.out.trim());
yes('#4278 an others entry of a source type Vortex does not have is a shape problem', bad(c2 => { c2.others = [{ type: 'nexus', name: 'x', reading: null }]; }).length > 0);
yes('#4278 an others reading is held to the same rule as a mod\'s', bad(c2 => { c2.others = [{ type: 'manual', name: 'x', reading: read('allowed') }]; }).length > 0);
const u2 = cp.updated(covered, { mods: withBundle.mods.concat([{ name: 'Got By Hand', version: '1', source: { type: 'manual' } }]) }, 6);
yes('#4278 update keeps an others reading and brings a new entry that is not a Nexus mod in unread',
  !!u2.others && u2.others.length === 2 && u2.others.some(o => o.name === 'A Packed Patch' && o.reading && o.reading.collections === 'allowed') &&
  u2.others.some(o => o.type === 'manual' && o.name === 'Got By Hand' && o.reading === null), JSON.stringify(u2.others));
yes('#4278 update drops an others entry the collection no longer carries', !cp.updated(covered, { mods: [withBundle.mods[0]] }, 6).others);
fs.rmSync(TMP, { recursive: true, force: true });

// 6. New-NexusRevision runs it on both paths
const nnr = fs.readFileSync(path.join(ROOT, 'scripts', 'release', 'New-NexusRevision.ps1'), 'utf8');
yes('New-NexusRevision.ps1 checks the revision it builds and the draft it publishes', (nnr.match(/^\s*Test-ModPermissions \$/gm) || []).length === 2 && /collection-permissions\.js'\), 'check'/.test(nnr));
// A checkout with core.autocrlf true (One, the Windows runners) holds it with
// CRLF; git stores the LF that update writes either way.
yes('the record is the text update itself would write', fs.readFileSync(cp.RECORD, 'utf8').replace(/\r\n/g, '\n') === cp.text(record));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
