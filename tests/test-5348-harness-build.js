// node tests/test-5348-harness-build.js
// #5348. A clean checkout has only the ordered parts. The selected
// harnesses must share one checked build, even in an incremental checkout.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const exec = require('node:util').promisify(cp.execFile);
const source = require('../scripts/dev/gamemode-source.js');
const dev = path.resolve(__dirname, '../scripts/dev');
const helper = path.join(__dirname, 'harness-gamemode.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), '5348 harness '));
const root = path.join(tmp, 'checkout');
const parts = path.join(root, 'game/gamemode');
const compiler = path.join(root, 'scripts/dev/gamemode-source.js');
const output = source.builtPath(parts);
const order = path.join(parts, 'order.json');
const tests = path.join(root, 'tests');
const names = ['test-first.js', 'test-second.js'];
function run(...args) {
  const r = cp.spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', path.join(dev, 'Nightly-Harnesses.ps1'),
    '-Root', root, '-OutDir', path.join(tmp, 'out'), '-Throttle', '2', ...args], { encoding: 'utf8', windowsHide: true });
  if (r.error) throw r.error;
  return { status: r.status, log: r.stdout + r.stderr };
}
function prepare() {
  const log = cp.execFileSync(process.execPath, [helper, root], { encoding: 'utf8', windowsHide: true });
  assert.equal(fs.readFileSync(output, 'utf8'), source.build(parts));
  return key(log);
}
function key(log) {
  const found = [...log.matchAll(/Harness gamemode ([a-f0-9]{64})/g)];
  assert.equal(found.length, 1, log);
  return found[0][1];
}
let passed = 0;
function pass(name) {
  console.log('PASS  ' + name);
  passed++;
}
async function check() {
  for (const dir of [parts, tests, path.dirname(compiler)]) fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(dev, 'gamemode-source.js'), compiler);
  fs.writeFileSync(order, JSON.stringify({ parts: ['a.ts', 'b.ts'] }));
  fs.writeFileSync(path.join(parts, 'a.ts'), 'const a: number = 1;\n');
  fs.writeFileSync(path.join(parts, 'b.ts'), 'const b: number = 2;\n');
  for (const name of names) {
    fs.writeFileSync(path.join(tests, name), [
      "const fs = require('fs');",
      "const output = fs.readFileSync('game/gamemode.js');",
      "require('node:assert/strict').ok(output.length > 0);",
      "fs.writeFileSync(__filename + '.saw', output);",
      "console.log('1 passed, 0 failed');",
    ].join('\n'));
  }
  const first = run('-Only', names.join(','));
  assert.equal(first.status, 0, first.log);
  const original = key(first.log);
  for (const name of names) {
    const seen = path.join(tests, name + '.saw');
    assert.equal(fs.readFileSync(seen, 'utf8'), source.build(parts));
    fs.unlinkSync(seen);
  }
  pass('one build before the two selected readers start');
  const stale = Buffer.alloc(Buffer.byteLength(source.build(parts)), 88);
  // Keep a second name for this exact build. Only touch that link while
  // preparing the output, so a replacement cannot redirect the edit.
  const originalFile = path.join(tmp, 'original-build.js');
  fs.linkSync(output, originalFile);
  const fd = fs.openSync(originalFile, 'r+');
  try {
    fs.futimesSync(fd, 900000000, 900000000);
    const before = fs.fstatSync(fd).mtimeMs;
    assert.equal(prepare(), original);
    fs.writeFileSync(fd, stale);
    fs.futimesSync(fd, 900000000, 900000000);
    assert.equal(fs.fstatSync(fd).mtimeMs, before);
  } finally { fs.closeSync(fd); }
  // A needless replacement would have left the stale bytes on the link
  // alone. A repair must then leave the old link untouched.
  assert.deepEqual(fs.readFileSync(output), stale);
  assert.equal(prepare(), original);
  assert.ok(source.matchesBuilt(originalFile, stale));
  pass('untouched good output, replaced wrong bytes of the same size and time');
  fs.writeFileSync(path.join(parts, 'a.ts'), 'const a: number = 3;\n');
  const edited = prepare();
  assert.notEqual(edited, original);
  fs.writeFileSync(order, JSON.stringify({ parts: ['b.ts', 'a.ts'] }));
  const reordered = prepare();
  assert.notEqual(reordered, edited);
  fs.appendFileSync(compiler, '\n// next compiler version\n');
  const rebuilt = prepare();
  assert.notEqual(rebuilt, reordered);
  pass('exact source, order and builder changes have separate build keys');
  fs.unlinkSync(output);
  const writers = await Promise.all([1, 2].map(() => exec(process.execPath, [helper, root], { windowsHide: true })));
  for (const writer of writers) assert.equal(key(writer.stdout), rebuilt);
  const good = source.build(parts);
  assert.equal(fs.readFileSync(output, 'utf8'), good);
  pass('two concurrent publishers agree on the complete file');
  // Replace a matching file after the reader has opened it. Even a good
  // read on the old handle cannot establish what is at that name now.
  // Windows refuses a rename over an open file. Keep the old file under
  // a different name and return its handle to reproduce that exact state.
  const saved = path.join(tmp, 'previous-output.js');
  fs.renameSync(output, saved);
  fs.writeFileSync(output, 'x'.repeat(Buffer.byteLength(good)), { flag: 'wx' });
  const open = fs.openSync;
  let openedOld = false;
  try {
    fs.openSync = function (file, ...args) {
      if (file !== output) return open.call(this, file, ...args);
      openedOld = true;
      return open.call(this, saved, ...args);
    };
    assert.equal(source.matchesBuilt(output, Buffer.from(good)), false);
    assert.equal(openedOld, true);
  } finally { fs.openSync = open; }
  assert.equal(prepare(), rebuilt);
  pass('a read from an old handle cannot confirm a replacement file');
  const cli = path.join(dev, 'Build-Gamemode.js');
  const previous = path.join(tmp, 'previous.js');
  fs.writeFileSync(previous, '// retained build\n');
  function linkPrevious() {
    fs.unlinkSync(output);
    fs.linkSync(previous, output);
  }
  for (const args of [[], ['--built', output]]) {
    linkPrevious();
    await exec(process.execPath, [cli, '--source', parts, ...args], { windowsHide: true });
    assert.equal(fs.readFileSync(previous, 'utf8'), '// retained build\n');
    assert.equal(fs.readFileSync(output, 'utf8'), good);
  }
  pass('both compiler commands replace the output without truncating another link');
  linkPrevious();
  await Promise.all([
    exec(process.execPath, [helper, root], { windowsHide: true }),
    exec(process.execPath, [cli, '--source', parts], { windowsHide: true }),
  ]);
  assert.equal(fs.readFileSync(previous, 'utf8'), '// retained build\n');
  assert.equal(fs.readFileSync(output, 'utf8'), good);
  pass('a local compiler and a harness can publish one complete build together');
  // Hold the previous file open as the first builder inspects it. Finish
  // that build only when the second has actually found the name occupied.
  // This orders the race without relying on process startup times.
  const lock = output + '.lock';
  const rename = fs.renameSync;
  for (const winner of [good, 'x'.repeat(Buffer.byteLength(good))]) {
    linkPrevious();
    fs.writeFileSync(lock, '', { flag: 'wx' });
    let reader = open(output, 'r');
    let owner;
    let replacements = 0;
    try {
      fs.openSync = function (file, ...args) {
        if (file === output) assert.equal(reader, undefined, 'second builder inspected a busy output');
        try {
          const handle = open.call(this, file, ...args);
          if (file === lock) owner = handle;
          return handle;
        } catch (error) {
          if (file !== lock || error.code !== 'EEXIST' || reader === undefined) throw error;
          fs.closeSync(reader);
          reader = undefined;
          const ready = path.join(tmp, 'winner.js');
          fs.writeFileSync(ready, winner, { flag: 'wx' });
          rename(ready, output);
          fs.unlinkSync(lock);
          throw error;
        }
      };
      fs.renameSync = (from, to) => {
        assert.equal(to, output);
        assert.ok(fs.fstatSync(owner).isFile(), 'the replacing builder still owns the lock');
        replacements++;
        rename(from, to);
      };
      assert.equal(source.publishBuilt(output, good), winner !== good);
      assert.equal(reader, undefined);
      assert.equal(replacements, winner === good ? 0 : 1);
    } finally {
      fs.openSync = open;
      fs.renameSync = rename;
      if (reader !== undefined) fs.closeSync(reader);
    }
    assert.ok(source.matchesBuilt(output, Buffer.from(good)));
    assert.deepEqual(fs.readdirSync(path.dirname(output)).sort(), ['gamemode', 'gamemode.js']);
    assert.equal(fs.readFileSync(previous, 'utf8'), '// retained build\n');
  }
  pass('the next builder checks the finished bytes and replaces only a different build');
  linkPrevious();
  const denied = Object.assign(new Error('replacement refused'), { code: 'EPERM' });
  let attempts = 0;
  try {
    fs.renameSync = () => { attempts++; throw denied; };
    assert.throws(() => source.publishBuilt(output, good), error => error === denied);
  } finally { fs.renameSync = rename; }
  assert.equal(attempts, 1);
  assert.equal(fs.readFileSync(output, 'utf8'), '// retained build\n');
  assert.deepEqual(fs.readdirSync(path.dirname(output)).sort(), ['gamemode', 'gamemode.js']);
  assert.equal(prepare(), rebuilt);
  pass('a refused replacement keeps the old file and releases the name for the next build');
  // Change a part while the builder is running. It must not publish that
  // result under the key measured at the start.
  fs.appendFileSync(compiler, [
    'const original = module.exports.build;',
    'module.exports.build = dir => {',
    '  const bytes = original(dir);',
    "  fs.appendFileSync(path.join(dir, 'a.ts'), '// changed while building\\n');",
    '  return bytes;',
    '};',
  ].join('\n'));
  fs.writeFileSync(path.join(parts, 'a.ts'), 'const a: number = 4;\n');
  const race = cp.spawnSync(process.execPath, [helper, root], { encoding: 'utf8', windowsHide: true });
  assert.equal(race.status, 1);
  assert.match(race.stderr, /sources changed during the harness build/);
  assert.equal(fs.readFileSync(output, 'utf8'), good);
  pass('concurrent source edits stop publication');
  fs.copyFileSync(path.join(dev, 'gamemode-source.js'), compiler);
  fs.unlinkSync(path.join(parts, 'a.ts'));
  const broken = run('-Unjudged', names.join(','));
  assert.equal(broken.status, 1, broken.log);
  assert.match(broken.log, /listed but not there: a\.ts/);
  assert.deepEqual(fs.readdirSync(tests).sort(), names);
  assert.deepEqual(fs.readdirSync(path.dirname(output)).sort(), ['gamemode', 'gamemode.js']);
  pass('an incomplete source stops even an unjudged run before it reads a stale bundle');
}
check()
  .finally(() => fs.rmSync(tmp, { recursive: true, force: true }))
  .then(() => console.log(passed + ' passed, 0 failed'));
