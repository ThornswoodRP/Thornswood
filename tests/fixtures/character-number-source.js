'use strict';

// Lift the shared parser into a harness that runs just part of the gamemode.
module.exports = function characterNumberSource(source) {
  const code = /(?:^|\n)(function characterNumberFromToken\([^]*?\n\})/.exec(source.replace(/\r/g, ''));
  if (!code) throw new Error('Character number parser missing from gamemode source');
  return code[1];
};
