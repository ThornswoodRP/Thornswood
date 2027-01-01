'use strict';
// gamemode-source.js: the gamemode's source and how it becomes the one file
// the server loads (#2181 option D; the plan's rev 64: the gamemode as
// TypeScript source files joined into one gamemode.js).
//
// THE SOURCE. game/gamemode/*.ts, one part per section of the gamemode, and
// game/gamemode/order.json, the one list of parts in load order. A part is a
// TypeScript script, not a module: no import, no export. Every part shares
// the one top-level scope the joined file runs in, as the sections of the
// single file always did, so a part may use a name an earlier part declared.
//
// THE BUILD. Each part's types are stripped with Node's own
// module.stripTypeScriptTypes in strip mode, which puts spaces where the
// types were and changes nothing else, so every line of the built file is
// the same line of its part. The parts are then joined in order.json order,
// with nothing added between them, into game/gamemode.js. That file is what
// the server loads and what the deploys carry. Git holds the parts and
// their order. The test runner builds the file once before sharing it
// among the harnesses (#5348).
//
// THE JOINED SOURCE. A tool that edits the gamemode by its markers (the
// builders of the code bundles and of the few consts still written into it,
// such as "// MERCHANT TRADING BUNDLE BEGIN" ... "END"; the tables are files
// of their own, #5191) reads all the parts as one text with a "// @part <file>" line before each,
// edits it as it edited the single file, and writes it back. Writing it back
// splits it at those lines into the same parts in the same order (a tool
// cannot add, drop or reorder a part this way; order.json is edited by hand
// for that), writes the parts that changed, and builds game/gamemode.js.
//
// read(target) and write(target, text) take the path a tool was given. A
// source folder (one holding order.json) is the joined source above. Any
// other path is one plain gamemode file, read and written as it is: what a
// harness hands a builder when it runs it over a gamemode of its own.

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('node:crypto');
const { stripTypeScriptTypes } = require('node:module');

const ROOT = path.join(__dirname, '..', '..');
const SOURCE = path.join(ROOT, 'game', 'gamemode');
const MARK = /^\/\/ @part (\S+)$/;

function builtPath(dir) { return path.resolve(dir) + '.js'; }

function isSource(target) {
  try { return fs.statSync(target).isDirectory() && fs.existsSync(path.join(target, 'order.json')); }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}

// The parts in order. Refuses a part that is listed twice, listed and
// missing, present and not listed, or not ending in a line break (the next
// part, and the joined source's @part line, must start on a line of its own).
function order(dir) {
  const file = path.join(dir, 'order.json');
  const o = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!o || !Array.isArray(o.parts) || !o.parts.length) throw new Error(file + ': no "parts" list');
  const errors = [];
  const seen = new Set();
  for (const p of o.parts) {
    if (typeof p !== 'string' || !/^[a-z0-9][a-z0-9-]*\.ts$/.test(p)) { errors.push('not a part name: ' + JSON.stringify(p)); continue; }
    if (seen.has(p)) errors.push('listed twice: ' + p);
    seen.add(p);
    if (!fs.existsSync(path.join(dir, p))) errors.push('listed but not there: ' + p);
  }
  for (const f of fs.readdirSync(dir)) {
    if (f !== 'order.json' && !seen.has(f)) errors.push('there but not listed: ' + f);
  }
  if (errors.length) throw new Error(file + ': ' + errors.join('; '));
  return o.parts;
}

function readParts(dir) {
  return order(dir).map((name) => {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    if (!text.endsWith('\n')) throw new Error(path.join(dir, name) + ': does not end with a line break');
    if (text.split('\n').some((l) => MARK.test(l))) throw new Error(path.join(dir, name) + ': holds a "// @part" line, which only the joined source may');
    return { name, text };
  });
}

function strip(name, text) {
  try { return stripTypeScriptTypes(text, { mode: 'strip' }); }
  catch (e) { throw new Error(name + ': ' + String(e.message).split('\n')[0]); }
}

// Each part as the build has it, types stripped, in order: { name, text }.
// A tool that reports where a line is names the part and its line, which
// are the built file's line (#5348: tools read the source, not the built
// file, so git can stop holding it).
function builtParts(dir) {
  return readParts(dir || SOURCE).map((p) => ({ name: p.name, text: strip(p.name, p.text) }));
}

// The text of game/gamemode.js, built from the parts in memory.
function build(dir) {
  return builtParts(dir).map((p) => p.text).join('');
}

// The named parts alone as the build has them, joined in the order named. A
// content builder that takes a few lines out of the gamemode reads the parts
// that hold them and no other, so no other part is a source of its table
// (scripts/mods/content-tables.json "uses"). order.json is not read: a part
// added to it would be a source of the table then too.
function buildParts(dir, names) {
  return names.map((name) => {
    if (!/^[a-z0-9][a-z0-9-]*\.ts$/.test(name)) throw new Error('not a part name: ' + JSON.stringify(name));
    const file = path.join(dir || SOURCE, name);
    if (!fs.existsSync(file)) throw new Error('there is no part ' + file);
    return strip(name, fs.readFileSync(file, 'utf8'));
  }).join('');
}

// Another builder can replace the file at any time. Inspect and read the
// same open file, then check that the output still names it. Windows has
// no O_NOFOLLOW, so check the link itself there before reading any bytes.
function inspectBuilt(file, bytes) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  let fd;
  try {
    fd = fs.openSync(file, O_RDONLY | (O_NOFOLLOW || 0) | (O_NONBLOCK || 0));
    const stat = fs.fstatSync(fd, { bigint: true });
    const current = () => {
      const named = fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
      return named?.isFile() && named.dev === stat.dev && named.ino === stat.ino;
    };
    if (!stat.isFile() || (!O_NOFOLLOW && !current())) return null;
    const same = stat.size === BigInt(bytes.length) && fs.readFileSync(fd).equals(bytes);
    return current() ? { same, mode: Number(stat.mode & 0o777n) } : null;
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ELOOP') return null;
    throw e;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function matchesBuilt(file, bytes) {
  return inspectBuilt(file, bytes)?.same === true;
}

// On Windows even the other builder's inspection of the stale output can
// prevent a rename. Own the name before opening it. Only an existing owner
// makes us wait. Never retry a failed replacement or take another's lock.
function acquirePublication(out) {
  const lock = out + '.lock';
  const { O_CREAT, O_EXCL, O_WRONLY, UV_FS_O_TEMPORARY = 0 } = fs.constants;
  const until = performance.now() + 30000;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    let fd;
    try {
      // Delete on close where Windows supports it, even if a job is killed.
      fd = fs.openSync(lock, O_CREAT | O_EXCL | O_WRONLY | UV_FS_O_TEMPORARY, 0o600);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (performance.now() >= until) throw new Error('Gamemode publication lock still held: ' + lock, { cause: e });
      Atomics.wait(wait, 0, 0, 20);
      continue;
    }
    return () => {
      fs.closeSync(fd);
      if (!UV_FS_O_TEMPORARY) fs.unlinkSync(lock);
    };
  }
}

function publishBuilt(out, content, checkInputs) {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
  const release = acquirePublication(out);
  try {
    // The harness can have lost its input snapshot while another build ran.
    if (checkInputs) checkInputs();
    const changed = replaceBuilt(out, bytes);
    if (checkInputs) {
      checkInputs();
      if (!matchesBuilt(out, bytes)) throw new Error('Gamemode changed before the harnesses could start');
    }
    return changed;
  } finally { release(); }
}

// Replace the name in one step so readers and hard links keep the complete
// old file. Inspect again under ownership even if a previous build finished.
function replaceBuilt(out, bytes) {
  const prior = inspectBuilt(out, bytes);
  if (prior?.same) return false;
  const tmp = out + '.' + randomUUID() + '.tmp';
  // --built can target a private scratch file created by the caller.
  const fd = fs.openSync(tmp, 'wx', prior?.mode);
  try {
    try { fs.writeFileSync(fd, bytes); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, out);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return true;
}

// Writes game/gamemode.js from the parts. Returns true when it changed.
function writeBuilt(dir) {
  dir = dir || SOURCE;
  return publishBuilt(builtPath(dir), build(dir));
}

function joined(dir) {
  return readParts(dir).map((p) => '// @part ' + p.name + '\n' + p.text).join('');
}

// Splits a joined source back into its parts, by the order.json of dir.
function split(dir, text) {
  const names = order(dir);
  if (!text.endsWith('\n')) throw new Error('the joined gamemode source does not end with a line break');
  const lines = text.slice(0, -1).split('\n');
  const parts = [];
  let cur = null;
  for (const line of lines) {
    const m = MARK.exec(line);
    if (m) { cur = { name: m[1], lines: [] }; parts.push(cur); continue; }
    if (!cur) throw new Error('the joined gamemode source has text before its first "// @part" line');
    cur.lines.push(line);
  }
  const got = parts.map((p) => p.name);
  if (got.join('\n') !== names.join('\n')) {
    throw new Error('the joined gamemode source names its parts differently from ' + path.join(dir, 'order.json')
      + ' (a tool may change what is in a part, not which parts there are)');
  }
  return parts.map((p) => ({ name: p.name, text: p.lines.join('\n') + '\n' }));
}

function read(target) {
  if (isSource(target)) return joined(target);
  return fs.readFileSync(target, 'utf8');
}

function write(target, text) {
  if (!isSource(target)) { fs.writeFileSync(target, text); return; }
  const parts = split(target, text);
  // Every part is stripped before any file is written, so text a tool got
  // wrong stops here with the source as it was.
  for (const p of parts) strip(p.name, p.text);
  for (const p of parts) {
    const file = path.join(target, p.name);
    if (fs.readFileSync(file, 'utf8') !== p.text) fs.writeFileSync(file, p.text);
  }
  writeBuilt(target);
}

// Line n (from 1) of the built file: which part, and which line of it.
function where(dir, n) {
  let at = 1;
  for (const p of readParts(dir || SOURCE)) {
    const count = p.text.split('\n').length - 1;
    if (n < at + count) return { part: p.name, line: n - at + 1 };
    at += count;
  }
  return null;
}

module.exports = { ROOT, SOURCE, MARK, builtPath, isSource, order, builtParts, build, buildParts, matchesBuilt, publishBuilt, writeBuilt, joined, split, read, write, where };
