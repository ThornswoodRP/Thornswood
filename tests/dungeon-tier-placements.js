'use strict';
// What game/data/dungeon-tiers.json has Thornswood-Content.esp place: the one
// reading of it for the harnesses that hold every placement in the plugin to a
// table that declares it (test-2553-salvaged-gone, test-merchant-content).
// Each had its own, and each missed the next kind of thing a place may name
// (#10086). test-8100-tier-copies.py holds OUTSIDE to the copier's own list.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// The keys of a place that name things of Skyrim's outside its rooms, and what
// the plugin does to each: out (switched off), shut (a lock no key opens) or
// open (switched on, with no lock and no enable parent).
const OUTSIDE = { takenOut: 'out', lockedOutside: 'shut', opened: 'open' };
const INITIALLY_DISABLED = 0x800;
// XLOC: level 255, no key.
const SHUT = Buffer.from([255].concat(new Array(19).fill(0)));

// How many ids a room of our own may use (own_rooms.py, STEP).
const OWN_ROOM_IDS = 0x4000;

// The id scripts/mods/content_ids.py works out from a name (from_name). No
// thing given to a dungeon is in its hand picked list.
const FIRST = 0x600000, LAST = 0xDAFFFF;
const ownId = name => 0x05000000 + FIRST +
  Number(crypto.createHash('sha256').update(name).digest().readBigUInt64BE(0) % BigInt(LAST - FIRST + 1));

// toId turns a "hex:plugin" descriptor into the plugin's own form id. A record
// is {fid, flags, groups: [[label, type]]}.
function placements(root, toId) {
  const rooms = new Set(), copies = new Set(), out = new Set(), shut = new Set(), open = new Set(), back = new Set(), led = new Set();
  // An end chest Skyrim stands outdoors (endChest), with the lock its place's
  // lowest tier has: written over where it stands (THE END CHEST OUTDOORS).
  const ends = new Map();
  const sets = { out, shut, open }, lowest = new Map();
  const table = JSON.parse(fs.readFileSync(path.join(root, 'game/data/dungeon-tiers.json'), 'utf8'));
  for (const place of table.places) {
    lowest.set(place.name, place.tiers[0]);
    if (place.endChest) { ends.set(toId(place.endChest.ref), { ...table.enemies.endChestLock, ...place.endChestLock }[String(place.tiers[0])]); }
    for (const c of place.cells || []) { rooms.add(toId(c)); }
    for (const copy of Object.values(place.copies || {})) {
      for (const c of Object.values(copy.cells || {})) { copies.add(toId(c)); }
      // The boss and the end chest of a worldspace a tier has to itself.
      for (const row of Object.values(copy.shared || {})) { led.add(toId(row.bossRef)).add(toId(row.bossChest.ref)); }
    }
    for (const key of Object.keys(OUTSIDE)) { for (const d of Object.keys(place[key] || {})) { sets[OUTSIDE[key]].add(toId(d)); } }
    // A way out that leads back into the tier it came from is written over
    // where it stands, outside the rooms (A WAY BACK INTO A TIER).
    for (const [d, way] of Object.entries(place.waysOut || {})) { if (way && way.tier) { back.add(toId(d)); } }
  }
  // What a place is given that Skyrim never placed there (dungeon-added.json,
  // #10368): in its lowest tier it stands in the place's own rooms.
  const added = new Map();
  const given = JSON.parse(fs.readFileSync(path.join(root, 'game/data/dungeon-added.json'), 'utf8')).places;
  for (const [name, place] of Object.entries(given)) {
    for (const r of place.things) { if (r.tiers.includes(lowest.get(name))) { added.set(ownId('dungeon ' + r.key + ' tier ' + lowest.get(name)), new Set([toId(r.room)])); } }
  }
  // The rooms of Thornswood's own (own_rooms.py, #10494): what stands in one
  // keeps to that room's range of ids, and each way into one stands in the
  // cell or worldspace it names.
  const own = JSON.parse(fs.readFileSync(path.join(root, 'game/data/own-rooms.json'), 'utf8'));
  const ownRooms = own.rooms.map(r => ({ cell: new Set([toId(r.cell)]), from: toId(r.cell), to: toId(r.cell) + OWN_ROOM_IDS }));
  for (const way of own.ways) { added.set(toId(way.ref), new Set([toId(way.cell || way.world)])); }
  // The end chest an outdoor camp is given where Skyrim put none (#9587,
  // Add-ContentRecords.py, camp_chests): in the camp's own ground.
  for (const camp of JSON.parse(fs.readFileSync(path.join(root, 'game/data/dungeon-camps.json'), 'utf8')).camps) {
    if (camp.made) { added.set(ownId('camp chest ' + camp.id), new Set([toId(camp.made.cell)])); }
  }
  // A room is a cell, or a worldspace (A WORLDSPACE ROOM) whose children group
  // holds every cell of it.
  const inCell = (r, cells) => r.groups.some(g => (g[1] === 1 || g[1] === 8 || g[1] === 9) && cells.has(g[0]));
  const mastersOwn = r => (r.fid >>> 24) < 5;
  return {
    rooms, copies, out, shut, open, ends, back, added, inCell,
    // A thing in a copied room or one of our own, a thing a place is given or a
    // way into a room of our own, a thing of Skyrim's written over in a place's
    // own rooms (its lowest tier), one outside that a place names, its end
    // chest outdoors, a way back into a tier, or who leads and pays in a
    // worldspace a tier has to itself.
    declares: r => inCell(r, copies) || ownRooms.some(o => r.fid > o.from && r.fid < o.to && inCell(r, o.cell)) || (added.has(r.fid) && inCell(r, added.get(r.fid))) || out.has(r.fid) || shut.has(r.fid) || open.has(r.fid) || ends.has(r.fid) ||
      (mastersOwn(r) && (back.has(r.fid) || led.has(r.fid) || inCell(r, rooms))),
    // The things outside that are not as the table says: missing, not the
    // masters' record, not switched off, without the lock, opened and still
    // off or locked, or an end chest without its tier's lock. lockOf gives a record's XLOC, or undefined.
    wrongOutside(records, lockOf) {
      const by = new Map(records.map(r => [r.fid, r]));
      const right = (fid, how) => {
        const r = by.get(fid);
        if (!r || !mastersOwn(r)) { return false; }
        if (how === 'out') { return !!(r.flags & INITIALLY_DISABLED); }
        const lock = lockOf(r);
        if (how === 'end') {
          const level = ends.get(fid);
          return !(r.flags & INITIALLY_DISABLED) && (level ? !!lock && lock[0] === level : !lock);
        }
        if (how === 'open') { return !(r.flags & INITIALLY_DISABLED) && !lock; }
        return !(r.flags & INITIALLY_DISABLED) && !!lock && lock.equals(SHUT);
      };
      return [...out].filter(f => !right(f, 'out')).concat([...shut].filter(f => !right(f, 'shut')),
        [...open].filter(f => !right(f, 'open')), [...ends.keys()].filter(f => !right(f, 'end')));
    },
  };
}

// #9643 places exactly one marker outside the tier rooms. Its form ID comes
// from content_ids.py. Keep the placement checks strict about its identity
// and cell, even when the content build on the runner predates the marker.
function embassyMarker(r, editorId) {
  return r.fid === 0x056870bd && r.flags === 0x400 &&
    r.groups.some(([id, type]) => id === 0xd74 && type === 8) &&
    editorId(r) === 'ThornswoodImperialEmbassyMapMarker';
}

module.exports = { OUTSIDE, SHUT, placements, embassyMarker };
