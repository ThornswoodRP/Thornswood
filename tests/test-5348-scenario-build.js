'use strict';
// The stand-in runs the current build even when the checkout has no joined
// file, or has one left from an older build (#5348). No content lay needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const repo = path.join(__dirname, '..');

let passed = 0;
function check(name, stale, run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'test-5348-'));
  try {
    run(fixture(root, stale));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  console.log('PASS  ' + name);
  passed++;
}

function fixture(root, stale) {
  function put(rel, text) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  for (const rel of ['tests/stand-in-server.js', 'tests/stand-in-engine.js', 'tests/gamemode-tables.js',
    'scripts/dev/gamemode-source.js', 'scripts/dev/GamemodeTables.js', 'scripts/bot/bot.js',
    'game/data/dungeon-tiers.json']) {
    put(rel, fs.readFileSync(path.join(repo, rel)));
  }
  put('game/gamemode/order.json', '{"parts":["main.ts"]}');
  put('game/gamemode/main.ts', 'const NPC_POPULATION_DATA = {"mark":"current"};\nconst n: number = 42;\nconsole.log("loaded", n);\n');
  const joined = path.join(root, 'game', 'gamemode.js');
  if (stale) {
    put('old/order.json', '{"parts":["main.ts"]}');
    put('old/main.ts', 'const NPC_POPULATION_DATA = {"mark":"old"};\nconsole.log("loaded", 3);\n');
    execFileSync(process.execPath, [path.join(repo, 'scripts/dev/Build-Gamemode.js'),
      '--source', path.join(root, 'old'), '--built', joined], { windowsHide: true });
  }
  put('game/gamemode-tables/FIXTURE.json', '{}');
  return { standIn: require(path.join(root, 'tests', 'stand-in-server.js')), joined };
}

for (const stale of [false, true]) {
  const state = stale ? 'stale' : 'absent';
  check('scenario runs the build with the joined file ' + state, stale, ({ standIn, joined }) => {
    const opts = { loadOrder: ['Skyrim.esm'], settings: { thornswoodServer: 'scenario' } };
    const before = stale ? fs.readFileSync(joined, 'utf8') : null;
    // Point the default reader at the parts, not an inherited fixture override.
    const gm = process.env.GM;
    delete process.env.GM;
    try {
      const w = standIn.world(opts);
      let source;
      try {
        assert.ok(w.boot(), w.loadError());
        assert.deepEqual(w.logged(/^loaded/), ['loaded 42']);
        source = w.SRC;
        assert.equal(source, path.join(w.dir, 'gamemode.js'));
        assert.match(fs.readFileSync(w.SRC, 'utf8'), /"mark":\s*"current"/);
      } finally { w.done(); }
      assert.equal(fs.existsSync(source), false);
      assert.equal(stale ? fs.readFileSync(joined, 'utf8') : fs.existsSync(joined), stale ? before : false);
      if (stale) {
        const fixtureWorld = standIn.world({ ...opts, gm: joined });
        try {
          assert.ok(fixtureWorld.boot(), fixtureWorld.loadError());
          assert.equal(fixtureWorld.SRC, joined);
          assert.deepEqual(fixtureWorld.logged(/^loaded/), ['loaded 3']);
        } finally { fixtureWorld.done(); }
      }
    } finally {
      if (gm !== undefined) process.env.GM = gm;
    }
  });
  check('a scenario can adapt the build with the joined file ' + state, stale, ({ standIn, joined }) => {
    const before = stale ? fs.readFileSync(joined, 'utf8') : null;
    const file = path.join(path.dirname(joined), 'event-fixture.js');
    fs.writeFileSync(file, standIn.builtGamemode() + '\nconsole.log("fixture", n);\n');
    const w = standIn.world({ loadOrder: ['Skyrim.esm'], settings: { thornswoodServer: 'scenario' }, gm: file });
    try {
      assert.ok(w.boot(), w.loadError());
      assert.deepEqual(w.logged(/^fixture/), ['fixture 42']);
      assert.equal(w.SRC, file);
    } finally { w.done(); }
    assert.equal(stale ? fs.readFileSync(joined, 'utf8') : fs.existsSync(joined), stale ? before : false);
  });
  check('NPC catalogue reads the build with the joined file ' + state, stale, ({ standIn }) => {
    assert.equal(standIn.npcCatalogue().population.mark, 'current');
  });
}

check('overriding a linked table changes only the scenario world', false, ({ standIn, joined }) => {
  const game = path.dirname(joined);
  const tables = path.join(game, 'gamemode-tables');
  const scenario = path.join(game, 'scenario');
  const gm = path.join(scenario, 'gamemode.js');
  fs.mkdirSync(scenario);
  fs.writeFileSync(gm, standIn.builtGamemode());
  fs.writeFileSync(path.join(tables, 'OTHER.json'), '{"kept":true}');
  fs.symlinkSync(tables, path.join(scenario, 'gamemode-tables'), process.platform === 'win32' ? 'junction' : 'dir');
  const w = standIn.world({ gm, loadOrder: ['Skyrim.esm'], settings: { thornswoodServer: 'scenario' },
    tables: { FIXTURE: { mark: 'local' } } });
  try {
    assert.ok(w.boot(), w.loadError());
    const local = path.join(w.dir, 'gamemode-tables');
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(local, 'FIXTURE.json'), 'utf8')), { mark: 'local' });
    assert.equal(fs.readFileSync(path.join(local, 'OTHER.json'), 'utf8'), '{"kept":true}');
    assert.equal(fs.readFileSync(path.join(tables, 'FIXTURE.json'), 'utf8'), '{}');
  } finally { w.done(); }
});
console.log(passed + ' passed, 0 failed');
