'use strict';
// Join harnesses without a server folder use the same release number as
// their signed test passes. All other reads, including the test door, stay real.
const fs = require('fs');
module.exports = function withStamp(launcherVersion) {
  const files = { ...fs, readFileSync(file, ...args) {
    if (file === 'thornswood-build.json') return JSON.stringify({ launcherVersion });
    return fs.readFileSync(file, ...args);
  } };
  return name => name === 'fs' ? files : require(name);
};
