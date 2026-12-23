// A stand-in Hunterborn.esp for a harness that runs
// scripts/dev/Build-HuntTable.ps1 over a small Data folder of its own.
//
// Hunterborn.esp is in the server's load order (#9215), and the hunt table
// reads its three lists of parts, pelts and carcasses: a build that lacks them
// stops, because no body would get its parts. A harness that checks something
// else about the table (the chance rows of #4649, the makers of #9760) gives
// its Data folder this plugin, whose three lists are there and empty, so the
// run joins no body to a Hunterborn animal and the rest of the table is as
// the harness's own records make it. game/tests/test-9215-hunt-hunterborn.js
// checks the lists themselves, with animals in them.
//
//   const hunterborn = require("../../tests/hunterborn-stand-in");
//   const line = hunterborn.write(dataDir);   // "*Hunterborn.esp\r\n", for plugins.txt
"use strict";
const fs = require("fs");
const path = require("path");

function sub(tag, body) {
  const h = Buffer.alloc(6); h.write(tag, 0, "ascii"); h.writeUInt16LE(body.length, 4);
  return Buffer.concat([h, body]);
}
function rec(tag, fid, subs) {
  const body = Buffer.concat(subs);
  const h = Buffer.alloc(24); h.write(tag, 0, "ascii"); h.writeUInt32LE(body.length, 4); h.writeUInt32LE(fid >>> 0, 12);
  return Buffer.concat([h, body]);
}
function grup(label, recs) {
  const body = Buffer.concat(recs);
  const h = Buffer.alloc(24); h.write("GRUP", 0, "ascii"); h.writeUInt32LE(body.length + 24, 4); h.write(label, 8, "ascii");
  return Buffer.concat([h, body]);
}
function z(s) { return Buffer.from(s + "\0", "ascii"); }

// The editor ids Build-HuntTable.ps1 reads them by ($HB_MATS_LISTS,
// $HB_PELT_LISTS, $HB_CARCASSES).
const LISTS = ["_DS_FL_Mats__Lists", "_DS_FL_PeltLists", "_DS_FL_CarcassObjects"];

function plugin() {
  const hedr = Buffer.alloc(12); hedr.writeFloatLE(1.7, 0);
  const head = rec("TES4", 0, [sub("HEDR", hedr), sub("MAST", z("Skyrim.esm")), sub("DATA", Buffer.alloc(8))]);
  return Buffer.concat([head, grup("FLST", LISTS.map(function (edid, i) {
    return rec("FLST", 0x01000900 + i, [sub("EDID", z(edid))]);
  }))]);
}

/* Writes Hunterborn.esp into dataDir, and returns its line for plugins.txt. */
function write(dataDir) {
  fs.writeFileSync(path.join(dataDir, "Hunterborn.esp"), plugin());
  return "*Hunterborn.esp\r\n";
}

module.exports = { write: write, LISTS: LISTS };
