// tests/test-6107-harness-home.js
//
//   node tests/test-6107-harness-home.js
//
// Issue #6107. A harness that reads only one product belongs in that
// product's own tests folder, and nothing held that once the site's
// harnesses moved: two site-only ones landed in tests/ ten days later.
// scripts/dev/Harness-Home.js holds a harness added to tests/ to it, by what
// the gate map says the harness read, and gate-map.yml runs it on the map it
// builds. What is held here:
//   1. a harness in tests/ that read only one product's folder is that
//      product's, an NTFS stream name and what every harness touches to start
//      not counted; one that also read a shared helper in tests/, another
//      product, or anything outside the products is not; nor one in a
//      product's tests folder, one the map marks always, one whose trace
//      holds no read of its own file, or a product with no tests folder.
//   2. in a scratch repository, only a harness added to tests/ after the
//      commit the check counts from fails it, a harness moved into tests/
//      among them; one from before is listed and kept; a history without
//      that commit is refused, never read as nothing new.
//   3. gate-map.yml's map job runs the check on the map it built, after it
//      keeps the map, with the history the check reads.
// Writes only under its own folder in the system's temp folder, which it
// removes.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const REPO = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, ok) { if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); } }
function done() { console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exitCode = fail ? 1 : 0; }

const script = path.join(REPO, 'scripts', 'dev', 'Harness-Home.js');
function main() {
yes('scripts/dev/Harness-Home.js is there', fs.existsSync(script));
if (!fs.existsSync(script)) { return; }
const H = require(script);

// ---- 1. the rule ------------------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-6107-'));
try {
  const root = path.join(tmp, 'tree');
  for (const d of ['site/tests', 'site/public', 'launcher/tests', 'voice/tests', 'game/tests', 'bot', 'tests']) {
    fs.mkdirSync(path.join(root, d), { recursive: true });
  }
  const start = ['.', 'package.json', 'tests', 'tests/package.json'];
  const e = (name, more) => ({ seconds: 1, reads: start.concat(['tests/' + name], more), lists: [] });
  const one = (name, entry) => H.oneProduct(name, entry, root);

  yes('a harness in tests/ reading only site/ is the site\'s',
    one('test-a.js', e('test-a.js', ['site', 'site/public', 'site/public/hub.js', 'site/public/hub.css'])) === 'site');
  yes('  and one reading only launcher/, listing launcher/app, is the launcher\'s',
    one('test-b.ps1', Object.assign(e('test-b.ps1', ['launcher/app/Config.cs']), { lists: ['launcher/app'] })) === 'launcher');
  yes('  an NTFS stream name beside its own file is its own file',
    one('test-c.ps1', e('test-c.ps1', ['tests/test-c.ps1:Zone.Identifier', 'voice/voice-server.js'])) === 'voice');
  yes('one that also loads a shared helper in tests/ is not one product\'s (test-feed-serve.js, test-play-join.js)',
    one('test-d.js', e('test-d.js', ['site/server.js', 'tests/site-files', 'tests/site-files.js'])) === '');
  yes('one reading two products is neither\'s',
    one('test-e.js', e('test-e.js', ['site/lib/auth.js', 'launcher/app/Shell.cs'])) === '');
  yes('one reading records/ or docs/ beside a product is not that product\'s',
    one('test-f.js', e('test-f.js', ['game/gamemode.js', 'records/asset-provenance.json'])) === '' &&
    one('test-g.js', e('test-g.js', ['site/public/a.js', 'docs/systems/a.md'])) === '');
  yes('one in a product\'s tests folder is already home',
    one('site/tests/test-h.js', { reads: start.concat(['site/tests/test-h.js', 'site/server.js']), lists: [] }) === '');
  yes('one the map marks always is not judged',
    one('test-i.js', { always: 'asks git about the tree', seconds: 1 }) === '');
  yes('one whose trace holds no read of its own file is not judged (the tracer lost its run)',
    one('test-j.js', { seconds: 1, reads: start.concat(['site/server.js']), lists: [] }) === '');
  yes('one reading only what every harness touches to start is no product\'s',
    one('test-k.js', e('test-k.js', [])) === '');
  yes('one reading only a folder that has no tests folder is no product\'s (bot/ is not one here)',
    one('test-l.js', e('test-l.js', ['bot/bot.py'])) === '');
  fs.rmSync(path.join(root, 'game', 'tests'), { recursive: true });
  yes('  nor is a product before it has a tests folder',
    one('test-m.js', e('test-m.js', ['game/gamemode.js'])) === '');

  // ---- 2. only what is new ---------------------------------------------------
  const repo = path.join(tmp, 'repo');
  fs.mkdirSync(repo);
  const git = (words) => cp.spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false'].concat(words), { encoding: 'utf8' });
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true }); fs.writeFileSync(path.join(repo, rel), text); };
  if (git(['init', '-q']).status !== 0) {
    yes('git makes a scratch repository', false);
    return;
  }
  for (const d of ['site', 'launcher', 'voice', 'game']) { put(d + '/tests/.keep', ''); }
  put('tests/test-old-site.js', '1');
  put('launcher/tests/test-moved.js', '1');
  git(['add', '-A']); git(['commit', '-q', '-m', 'before']);
  const before = git(['rev-parse', 'HEAD']).stdout.trim();
  put('tests/test-new-site.js', '1');
  put('tests/test-new-mixed.js', '1');
  put('tests/test-new-helper.js', '1');
  put('tests/site-files.js', '1');
  git(['mv', 'launcher/tests/test-moved.js', 'tests/test-moved.js']);
  git(['add', '-A']); git(['commit', '-q', '-m', 'after']);
  const map = { harnesses: {
    'test-old-site.js': e('test-old-site.js', ['site/public/home.js']),
    'test-new-site.js': e('test-new-site.js', ['site/public/hub.js']),
    'test-new-mixed.js': e('test-new-mixed.js', ['site/public/hub.js', 'game/gamemode.js']),
    'test-new-helper.js': e('test-new-helper.js', ['site/server.js', 'tests/site-files.js']),
    'test-moved.js': e('test-moved.js', ['launcher/app/Shell.cs']),
    'site/tests/test-home.js': { reads: start.concat(['site/tests/test-home.js', 'site/server.js']), lists: [] },
  } };
  const got = H.check(map, repo, before);
  const names = (l) => l.map(h => h.name + ' ' + h.product).join(', ');
  yes('a harness added to tests/ since the commit, reading only the site, fails, and one moved into tests/ does too (' + names(got.fresh) + ')',
    names(got.fresh) === 'test-moved.js launcher, test-new-site.js site');
  yes('one from before it is listed and kept (' + names(got.older) + ')', names(got.older) === 'test-old-site.js site');
  let refused = '';
  try { H.check(map, repo, 'f'.repeat(40)); } catch (x) { refused = x.message; }
  yes('a history without the commit is refused, never read as nothing new', /is not in this checkout's history/.test(refused));
  yes('the commit the check counts from is a full commit id', /^[0-9a-f]{40}$/.test(H.SINCE));

  const cli = cp.spawnSync(process.execPath, [script], { encoding: 'utf8' });
  yes('run with no map, it says what to give and ends 2', cli.status === 2 && /give the map/.test(cli.stderr));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ---- 3. gate-map.yml runs it ------------------------------------------------
const w = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'gate-map.yml'), 'utf8').split('\r\n').join('\n');
const mapJob = (/\n  map:\n([\s\S]*?)\n  linux:\n/.exec(w) || ['', ''])[1];
const keep = mapJob.indexOf('- name: Keep the map\n');
const trial = mapJob.indexOf('- name: Keep the trial map\n');
const run = mapJob.search(/node scripts\/dev\/Harness-Home\.js \(Join-Path \$map \(\[string\]\$l\.key \+ '\.map\.json'\)\)/);
yes('gate-map.yml\'s map job runs Harness-Home.js on the map it built', run >= 0);
yes('  after it keeps the map and the trial map, so a harness in the wrong place never costs the map', keep >= 0 && trial >= 0 && run > keep && run > trial);
yes('  with the history the check reads (fetch-depth 0)', /- name: Check out the code\n\s+uses: actions\/checkout@[0-9a-f]{40} # v[\d.]+\n\s+with:\n\s+fetch-depth: 0\n/.test(mapJob));
}
main();
done();
