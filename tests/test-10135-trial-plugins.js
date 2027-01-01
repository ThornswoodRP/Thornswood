// The release trial has no game folder. Give it twelve-byte plugin headers,
// a packaged list and what the copy of the server published, independently.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { trialPlugins, MASTERS } = require('../scripts/bot/Bot-Pass.js');
const { FREE_CREATION } = require('../scripts/mods/Check-CreationForms.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trial-order-'));
let passed = 0, failed = 0;
function yes(what, ok) {
  if (ok) { passed++; } else { failed++; }
  console.log((ok ? 'PASS  ' : 'FAIL  ') + what);
}

try {
  const launcher = fs.readFileSync(path.join(__dirname, '../launcher/app/LoadOrder.cs'), 'utf8');
  function names(field) {
    const block = launcher.split('[] ' + field + ' = {')[1].split('}')[0];
    return Array.from(block.matchAll(/"([^"]+)"/g), m => m[1]);
  }
  const masters = names('Masters'), free = names('FreeCreation');
  yes('the five game masters follow the launcher', JSON.stringify(masters) === JSON.stringify(MASTERS));
  yes('the optional free creations follow Skyrim.ccc in launcher order', JSON.stringify(free) === JSON.stringify(FREE_CREATION));
  const fish = free[0], pack = '_ResourcePack.esl';
  const profile = path.join(tmp, 'bot');
  const root = path.join(tmp, 'server');
  const api = path.join(root, 'assets', 'api', 'servers', 'thornswood');
  const manifest = path.join(api, 'manifest.json');
  const plugins = path.join(profile, 'plugins.txt');
  fs.mkdirSync(api, { recursive: true });
  fs.mkdirSync(profile);
  fs.copyFileSync(require.resolve('../scripts/mods/Check-CreationForms.js'), path.join(profile, 'Check-CreationForms.js'));
  const full = [...masters, fish, 'A.esm', 'B.esp'];
  const light = [pack, 'Flagged.esp', 'Last.esl'];
  // File locations in settings supply headers only. Their order is deliberately wrong.
  const settings = { dataDir: 'assets', loadOrder: [...full, ...light].reverse().map(name => {
    const file = path.join(tmp, name);
    const bytes = Buffer.alloc(12);
    bytes.write('TES4');
    bytes.writeUInt32LE(name === 'Flagged.esp' ? 0x201 : 1, 8);
    fs.writeFileSync(file, bytes);
    return file;
  }) };
  const list = '\uFEFF*A.esm\r\n# *ignored.esp\nBanned.esm\n * Flagged.esp \n*Last.esl\n*B.esp\n*a.esm\n*skyrim.esm\n';
  const shipped = list + '*' + fish.toUpperCase() + '\n';
  const publish = (all, small) => fs.writeFileSync(manifest, JSON.stringify({
    mods: all.map(filename => ({ filename })), light: small.map(filename => ({ filename }))
  }));
  function check(what, expected, cfg = settings) {
    let message;
    try { message = trialPlugins(root, cfg, profile); }
    catch (e) { message = e.message; }
    const ok = expected.test(message);
    yes(what + (ok ? '' : ' (' + message + ')'), ok);
  }
  fs.writeFileSync(plugins, shipped);
  publish(full, light);
  check('CCC first, once each, enabled only, separate light indices and implicit resource pack', /^8 full and 3 light/);
  fs.writeFileSync(plugins, list);
  check('1.3.274 omitted Fish, despite the server having the file', /full position 5.*A\.esm.*ccBGSSSE001-Fish\.esm/i);
  publish(masters.concat('A.esm', 'B.esp'), light);
  check('without Fish in the release or manifest, the copy cache cannot switch it on', /^7 full and 3 light/);
  fs.writeFileSync(plugins, shipped);
  publish([...masters, fish, 'B.esp', 'A.esm'], light);
  check('the first switched full plugin, including both names', /full position 6.*A\.esm.*B\.esp/);
  publish(full, [pack, 'Last.esl', 'Flagged.esp']);
  check('a light .esp comes from the flag, not the published order', /light position 1.*Flagged\.esp.*Last\.esl/);
  publish(full.slice(0, -1), light);
  check('the server list ends early', /full position 7.*B\.esp.*nothing/);
  publish(full, light.concat('Another.esl'));
  check('the game list ends early', /light position 3.*nothing.*Another\.esl/);
  publish(full, light);
  check('a missing plugin header cannot silently drop an enabled plugin', /A\.esm/, { ...settings, loadOrder: settings.loadOrder.filter(f => !f.endsWith('A.esm')) });
  fs.writeFileSync(plugins, shipped + '*../A.esm\n');
  check('an entry cannot escape the plugin folder', /invalid.*A\.esm/i);
  fs.writeFileSync(plugins, shipped);
  fs.writeFileSync(manifest, JSON.stringify({ mods: full.map(filename => ({ filename })) }));
  check('a missing light list fails', /light/);
  fs.writeFileSync(manifest, '{}');
  check('a missing full list fails', /mods/);
  fs.copyFileSync(manifest, path.join(root, 'assets', 'manifest.json'));
  fs.unlinkSync(manifest);
  check('the source manifest cannot stand in for a missing published manifest', /api.*manifest\.json/);
  publish(full, light);
  fs.unlinkSync(plugins);
  check('the trial requires the packaged plugins.txt', /plugins\.txt/);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(passed + ' passed, ' + failed + ' failed');
if (failed) { process.exitCode = 1; }
