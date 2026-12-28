'use strict';

// A runner may still have the previous content plugin. Recognize only
// the two permanent dock markers in the right world and persistent cell.
const ports = new Map([
  [0x057e104d, [0x3c, 0xd74, 'ThornswoodSolitudeDocksMapMarker']],
  [0x0591ccf2, [0x04000800, 0x040142ec, 'ThornswoodNorthernMaidenMapMarker']],
]);

function portMarker(r, editorId) {
  const port = ports.get(r.fid);
  if (!port || r.flags !== 0x400) return false;
  const [world, cell, name] = port;
  return r.groups.some(([id, type]) => type === 1 && id === world) &&
    r.groups.some(([id, type]) => type === 8 && id === cell) &&
    editorId(r) === name;
}

module.exports = { portMarker };
