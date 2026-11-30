'use strict';
// Preloaded into a site copy by test-5882-measure.js (never merged): says
// when the copy's JavaScript first ran, and how long each of its own
// requires took, on stderr.
const Module = require('module');
const t0 = Number(process.env.TW5882_SPAWNED || 0);
process.stderr.write('[5882] js ' + (Date.now() - t0) + ' ms after spawn, uptime ' + Math.round(process.uptime() * 1000) + '\n');
const load = Module._load;
let depth = 0;
Module._load = function (req, parent, isMain) {
  const own = typeof req === 'string' && req.charAt(0) === '.';
  const a = Date.now();
  depth++;
  try { return load.apply(this, arguments); }
  finally {
    depth--;
    const took = Date.now() - a;
    if (own && took >= 50) process.stderr.write('[5882] req ' + req + ' ' + took + ' ms depth ' + depth + '\n');
  }
};
