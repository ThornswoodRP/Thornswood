'use strict';
/*
  write-whole.js

      const writeWhole = require('../../tests/fixtures/write-whole');
      const mp = standInEngine({ writeFileWhole: writeWhole, ... });

  What the engine's mp.writeFileWhole does (#2740, WholeFileWrite.h in the
  engine fork), for a harness that reads back what the gamemode saved: the
  text goes to a new file beside the old one, which it then replaces. A
  failure throws, leaves the old file as it was and leaves no new file.

  writeWhole.through(fs) does the same through the fs it is given, for a
  harness whose disk is its own or refuses a step.
*/
const path = require('path');

let made = 0;

function through(fs) {
  return function writeFileWhole(file, text) {
    const beside = path.join(path.dirname(file), '.' + path.basename(file) + '.whole-' + process.pid + '-' + made++);
    try {
      fs.writeFileSync(beside, text);
      fs.renameSync(beside, file);
    } catch (e) {
      try { fs.unlinkSync(beside); } catch (gone) { }
      throw e;
    }
  };
}

module.exports = through(require('fs'));
module.exports.through = through;
