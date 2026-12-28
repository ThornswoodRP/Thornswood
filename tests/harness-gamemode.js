// #5348. Run once in the checkout before starting (or tracing) harnesses.
// A share can reuse the local file. Only a build of these exact sources
// can vouch for the bytes, never a cache stamp left by another job.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

function sha(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function same(file, bytes) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  return stat && stat.isFile() && stat.size === bytes.length && fs.readFileSync(file).equals(bytes);
}

function prepare(root) {
  const game = path.resolve(root, 'game');
  if (!fs.lstatSync(game).isDirectory()) throw new Error('Expected a game directory in ' + root);
  const dir = path.join(game, 'gamemode');
  const builder = path.resolve(root, 'scripts/dev/gamemode-source.js');
  const compiler = sha(fs.readFileSync(builder));
  const source = require(builder);
  const output = source.builtPath(dir);
  function key(version) {
    const files = ['order.json', ...source.order(dir)];
    const parts = files.map(name => [name, sha(fs.readFileSync(path.join(dir, name)))]);
    return sha(JSON.stringify([process.version, version, parts]));
  }
  function checkInputs() {
    if (inputs !== key(sha(fs.readFileSync(builder)))) throw new Error('Gamemode sources changed during the harness build');
  }
  const inputs = key(compiler);
  const bytes = Buffer.from(source.build(dir));
  checkInputs();
  if (!same(output, bytes)) {
    // Concurrent runs in this checkout may publish the same build. A
    // reader must see a complete file, never an in-progress write.
    const tmp = output + '.' + randomUUID() + '.tmp';
    const fd = fs.openSync(tmp, 'wx');
    try {
      try { fs.writeFileSync(fd, bytes); } finally { fs.closeSync(fd); }
      try { fs.renameSync(tmp, output); } catch (e) {
        if (!same(output, bytes)) throw e;
      }
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    checkInputs();
  }
  if (!same(output, bytes)) throw new Error('Gamemode changed before the harnesses could start');
  console.log('Harness gamemode ' + inputs + ' built bytes ' + sha(bytes));
}

prepare(process.argv[2]);
