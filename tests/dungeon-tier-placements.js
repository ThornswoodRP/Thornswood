'use strict';
// What game/data/dungeon-tiers.json has Thornswood-Content.esp place: the one
// reading of it for the harnesses that hold every placement in the plugin to a
// table that declares it (test-2553-salvaged-gone, test-merchant-content).
// Each had its own, and each missed the next kind of thing a place may name
// (#10086). test-8100-tier-copies.py holds OUTSIDE to the copier's own list.
const fs = require('node:fs');
const path = require('node:path');

// The keys of a place that name things of Skyrim's outside its rooms, and what
// the plugin does to each: out (switched off) or shut (a lock no key opens).
const OUTSIDE = { takenOut: 'out', lockedOutside: 'shut' };
const INITIALLY_DISABLED = 0x800;
// XLOC: level 255, no key.
const SHUT = Buffer.from([255].concat(new Array(19).fill(0)));

// toId turns a "hex:plugin" descriptor into the plugin's own form id. A record
// is {fid, flags, groups: [[label, type]]}.
function placements(root, toId) {
  const rooms = new Set(), copies = new Set(), out = new Set(), shut = new Set(), sets = { out, shut };
  for (const place of JSON.parse(fs.readFileSync(path.join(root, 'game/data/dungeon-tiers.json'), 'utf8')).places) {
    for (const c of place.cells || []) { rooms.add(toId(c)); }
    for (const copy of Object.values(place.copies || {})) { for (const c of Object.values(copy.cells || {})) { copies.add(toId(c)); } }
    for (const key of Object.keys(OUTSIDE)) { for (const d of Object.keys(place[key] || {})) { sets[OUTSIDE[key]].add(toId(d)); } }
  }
  const inCell = (r, cells) => r.groups.some(g => (g[1] === 8 || g[1] === 9) && cells.has(g[0]));
  const mastersOwn = r => (r.fid >>> 24) < 5;
  return {
    rooms, copies, out, shut, inCell,
    // A thing in a copied room, a thing of Skyrim's written over in a place's
    // own rooms (its lowest tier), or one outside that a place names.
    declares: r => inCell(r, copies) || out.has(r.fid) || shut.has(r.fid) || (mastersOwn(r) && inCell(r, rooms)),
    // The things outside that are not as the table says: missing, not the
    // masters' record, not switched off, or without the lock. lockOf gives a
    // record's XLOC, or undefined.
    wrongOutside(records, lockOf) {
      const by = new Map(records.map(r => [r.fid, r]));
      const right = (fid, how) => {
        const r = by.get(fid);
        if (!r || !mastersOwn(r)) { return false; }
        if (how === 'out') { return !!(r.flags & INITIALLY_DISABLED); }
        const lock = lockOf(r);
        return !(r.flags & INITIALLY_DISABLED) && !!lock && lock.equals(SHUT);
      };
      return [...out].filter(f => !right(f, 'out')).concat([...shut].filter(f => !right(f, 'shut')));
    },
  };
}

module.exports = { OUTSIDE, SHUT, placements };
