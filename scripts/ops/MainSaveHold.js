'use strict';

// #10775. The gate can outlive its caller. Each writer checks the Deployment
// from the original request, not whichever Deployment happens to be active.
// Root is C:\ on the box and a private fixture directory in tests.
function mainSaveHeld({ root, deployment }) {
  const fs = require('fs'), path = require('path');
  try {
    if (typeof deployment !== 'string' || !/^[1-9][0-9]{0,18}$/.test(deployment)) return false;
    const file = path.join(root, 'Thornswood-Watch', 'holds', 'Thornswood-Server.json');
    const active = path.join(root, 'Thornswood-Agent', 'state', 'working-main.json');
    const read = name => JSON.parse(fs.readFileSync(name, 'utf8'));
    const w = read(active);
    if (w.Env !== 'main' || w.Deployment !== deployment || fs.existsSync(file + '.checking')) return false;
    const written = fs.statSync(file).mtimeMs;
    const h = read(file);
    // Watch-Services.ReadHold caps the deadline at two hours from the write.
    // Leave room for the full ten-minute verb and one watchdog interval.
    const now = Date.now();
    return h.target === 'Thornswood Server' && h.by === 'the deploy agent, deployment-' + deployment &&
      h.why === 'the gate may still be swapping items in the saves' &&
      Number.isSafeInteger(h.set) && h.set > 0 && h.set * 1000 <= now &&
      Number.isSafeInteger(h.until) && h.until <= h.set + 7200 &&
      Math.min(h.until * 1000, written + 120 * 60000) >= now + 15 * 60000;
  } catch { return false; }
}

if (require.main === module) {
  if (!mainSaveHeld({ root: process.argv[2], deployment: process.argv[3] })) process.exitCode = 75;
}
module.exports = mainSaveHeld;
