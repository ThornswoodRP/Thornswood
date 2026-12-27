// StringTables.js
//
// The names of a localised plugin. A plugin whose header carries the 0x80
// flag keeps no text in its records: FULL is a four byte number, and the text
// it stands for is in <plugin>_english.strings. That file is loose in
// Data\Strings, or in an archive: the plugin's own (the free fishing plugin's
// is in ccBGSSSE001-Fish.bsa), or Skyrim - Interface.bsa for the five masters.
// Build-RecipeTable.ps1 looks in the same places in PowerShell, and bsa.py is
// the Python reader.
//
//   const { isLocalised, stringTable } = require('./StringTables.js');
//   const names = isLocalised(buf) ? stringTable(DATA, 'Skyrim.esm') : null;
//   names.get(0x25a6)
//
// stringTable throws when the plugin has no table to be found, because a
// table built past that holds a number where each name goes.
'use strict';
const fs = require('fs');
const path = require('path');

const LANGUAGE = 'english';

function isLocalised(plugin) {
  return plugin.length > 12 && plugin.toString('latin1', 0, 4) === 'TES4' && (plugin.readUInt32LE(8) & 0x80) !== 0;
}

/* A .STRINGS file: a count, a size, count pairs of (id, offset), then the
   text, each string ended by a zero. */
function readTable(b) {
  const count = b.readUInt32LE(0);
  const text = 8 + count * 8;
  const out = new Map();
  for (let i = 0; i < count; i++) {
    const at = text + b.readUInt32LE(12 + i * 8);
    out.set(b.readUInt32LE(8 + i * 8), b.toString('latin1', at, b.indexOf(0, at)));
  }
  return out;
}

/* One file out of a version 105 archive (Special Edition's), or null when the
   archive does not hold it. */
function fromArchive(file, folder, name) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'BSA\0' || b.readUInt32LE(4) !== 105) { throw new Error(file + ' is not a Special Edition archive'); }
  const flags = b.readUInt32LE(12), folders = b.readUInt32LE(16), files = b.readUInt32LE(20);
  const fileNames = b.readUInt32LE(28);
  let at = b.readUInt32LE(8);
  const records = [];
  let end = at + folders * 24;
  for (let i = 0; i < folders; i++, at += 24) {
    // A folder's offset counts the block of file names in, so it comes out.
    let q = b.readUInt32LE(at + 16) - fileNames;
    const long = b[q];
    const inFolder = b.toString('latin1', q + 1, q + long).toLowerCase() === folder;
    q += 1 + long;
    for (let n = b.readUInt32LE(at + 8); n > 0; n--, q += 16) {
      records.push({ inFolder: inFolder, size: b.readUInt32LE(q + 8), at: b.readUInt32LE(q + 12) });
    }
    end = Math.max(end, q);
  }
  for (let i = 0, p = end; i < files; i++) {
    const stop = b.indexOf(0, p);
    const r = records[i];
    if (r.inFolder && b.toString('latin1', p, stop).toLowerCase() === name) {
      if (((flags & 0x4) !== 0) !== ((r.size & 0x40000000) !== 0)) { throw new Error(name + ' is compressed in ' + file + ', which this cannot read'); }
      let from = r.at, size = r.size & 0x3fffffff;
      if (flags & 0x100) { size -= 1 + b[from]; from += 1 + b[from]; }
      return b.subarray(from, from + size);
    }
    p = stop + 1;
  }
  return null;
}

function stringTable(dataDir, plugin) {
  const stem = plugin.replace(/\.[^.]*$/, '');
  const name = stem.toLowerCase() + '_' + LANGUAGE + '.strings';
  const loose = path.join(dataDir, 'Strings', name);
  if (fs.existsSync(loose)) { return readTable(fs.readFileSync(loose)); }
  for (const archive of [stem + '.bsa', stem + ' - Interface.bsa', 'Skyrim - Interface.bsa']) {
    const file = path.join(dataDir, archive);
    const got = fs.existsSync(file) ? fromArchive(file, 'strings', name) : null;
    if (got) { return readTable(got); }
  }
  throw new Error(plugin + ' is localised and ' + name + ' is not in Data\\Strings or its archives');
}

module.exports = { isLocalised, stringTable };
