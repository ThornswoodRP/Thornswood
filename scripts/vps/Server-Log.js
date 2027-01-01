'use strict';
/*
  Server-Log.js

  Writes the game server's log, server.log, and keeps nothing in it, or in any
  rolled copy of it, for longer than 30 days. It goes up beside the server as
  server-log.js, and the server's scheduled task runs the server under it:

      cmd /c "start "" /b /wait /high node server-log.js --log <root>\server.log --also thornswood.log dist_back/skymp5-server.js & call exit %^errorlevel%"

      node server-log.js --log <root>\server.log --roll     rolls it now and applies the 30 days, then exits (an install)

  And since #2166 two other logs that name people, which used to roll by
  size only, with nothing aging them:

      --also thornswood.log      the gamemode's own log, beside server.log, kept
                                 to 90 days (--also-days). The gamemode writes
                                 and rolls it by size (game/gamemode.js); this
                                 moves it aside once its first line is from an
                                 earlier day, and cuts every rolled copy of it
                                 (its .1 to .5 and the dated ones) to 90 days,
                                 at a start, at a roll and once an hour, the same
                                 way as server.log's own. Nothing in game\ changes.
      --days 90 --stamp          the voice service runs under this too
                                 (Install-Voice.ps1, vps-dev-instance.ps1), so
                                 voice.log is rolled at midnight and at 4 MB and
                                 kept to 90 days rather than held open by cmd's
                                 >> and rolled only at a start. Every child line
                                 now gets this process's UTC receipt time;
                                 --stamp remains accepted by existing tasks.

  WHY (#2349). The engine writes the address of every connection into its
  console ("Connecting a user N with ip ...", skymp5-server ts/systems/login.ts),
  beside the line that names the slot's Discord id. Until 12 Oct 2026 that
  console went to server.log through cmd's >> server.log 2>&1, and cmd holds
  that file open for as long as the server runs, so the only roll it could
  have was Roll-Log.ps1 in front of each start, by size, five kept. Nothing
  aged it: a server that was not restarted kept one file growing, and the
  five rolled ones held whatever they held, however old. Measured 12 Oct: the
  oldest connecting address on disk was from 21 Sep on live and 4 Oct on dev,
  while the privacy page said the 30-day sign-in log was the only thing
  holding an address. Decided by Patrick on 12 Oct (#2349, B and C): the
  server log is deleted after 30 days, and the privacy page says it holds the
  address for that long.

  HOW. This process starts the server as its child with both streams piped to
  it, and is the only thing that holds server.log. So it can roll the file
  whenever it needs to, which cmd's redirect never allowed:

    - at local midnight, so server.log only ever holds today's lines,
    - at 4 MB, the size Roll-Log.ps1 rolled at,
    - at a start, when the server.log there is from another day or full.

  A rolled file is server.log.<when it was rolled>, digits only, local time to
  the millisecond (server.log.20261012235959123). Nothing is renumbered, so a
  roll is one rename and no reader holding an older file can stop it.

  THE CLOCK (#4948). Every child line starts with this writer's UTC receipt
  time, "[2026-11-01T08:25:00.000Z]". The engine starts its lines with a local
  time of its own, "[2026-11-01 01:25:00.000] ", which is left out (#10742): it
  was the same moment a second time, on every line, and says less in the hour
  that comes twice. The rest of the line stays as it was written. Receipt time is when this process
  receives the complete line or reaches the end of its pipe. Split pipe
  chunks get one prefix per line. Each pipe is framed independently and lines
  are written in the order they finish. A line over the log's size limit is
  split into separately stamped chunks.
  This distinguishes the two occurrences of an hour when clocks go back.

  THE 30 DAYS. The site and retention read that UTC prefix first. Older local
  stamps such as "[2026-10-12 21:40:03.155]" remain readable; their repeated
  hour has no offset to recover. An unstamped continuation belongs to its
  stamped line. At a start, at every roll and once an hour, each rolled file
  loses every line from before 30 days ago, with the unstamped lines that
  belong to them, and a file with nothing left is deleted. So no line older
  than 30 days and an hour is ever on disk, and the files Roll-Log.ps1 left
  (server.log.1 to .5, weeks in each) are cut the same way on the first start.
  A file with no stamped line at all goes by its last write, or by when it
  was made if that is earlier (a copy Roll-Log.ps1 rolled holds weeks, from
  when it was made to its last write). A line stamped without the brackets,
  "2026-10-12 21:40:03 [thornswood] ...", the gamemode's, counts too.

  WHAT IS SAID. Each roll that deletes or cuts anything, and every failure, is
  a line in server.log itself, "[<UTC time>] [server-log] ...". A file that
  could not be cut or deleted is named with the error,
  and the next hourly pass is the next try (another program holding a file is
  the one failure here outside our control). A write that fails is said on
  stderr at once and in server.log as soon as a write works again, with how
  much was lost; the server is never stopped or slowed over its log.

  THE SERVER IS STILL WHAT THE TASK RUNS. Its exit code is this process's
  exit code, so call exit %^errorlevel% still hands it to the task. Started
  by start /high, this runs High, and the server is set to this process's own
  priority the moment it starts, because Windows starts a child of a High
  process at Normal (Install-ThornswoodServer.ps1, #2491). Node puts the child
  in a job that ends it when this process ends, so stopping either stops both
  (measured 12 Oct: the child was gone a second after its parent was killed).
  Measured the same day: 20,000 lines written by a child that then called
  process.exit all reached the parent, so the pipe loses nothing of a crash
  that cmd's file did not.
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const KEEP_DAYS = 30;
const ALSO_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 4 * 1024 * 1024;
// Leave room for a bracketed UTC prefix, its space and a terminating newline.
const CHILD_LINE_BYTES = MAX_BYTES - 28;
// The engine's own local clock, at the start of a line of its log.
const ENGINE_CLOCK = /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?\] /;
const SWEEP_MS = 60 * 60 * 1000;
const HEAD_BYTES = 64 * 1024;
const STAMP = /^\[?(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})/;

function pad(n, w) { return String(n).padStart(w || 2, '0'); }
function stampOf(d) {
  return d.toISOString();
}
function dayKey(t) { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
function lineTime(text) {
  const utc = /^\[?(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\]/.exec(text);
  if (utc) { const at = Date.parse(utc[1]); return Number.isFinite(at) ? at : null; }
  const m = STAMP.exec(text);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null;
}

// Every rolled copy beside the log: server.log.<digits>, the numbered ones
// Roll-Log.ps1 made as well as the dated ones made here.
function rolledFiles(log, times) {
  const dir = path.dirname(log), base = path.basename(log) + '.';
  let names = [];
  try { names = fs.readdirSync(dir); } catch (e) { return []; }
  const files = [];
  for (const n of names) {
    if (n.slice(0, base.length).toLowerCase() !== base.toLowerCase()) continue;
    const suffix = n.slice(base.length);
    if (/^\d+$/.test(suffix)) files.push(path.join(dir, n));
    else if (times) {
      const m = /^(\d+)\.cut-time-(-?\d{1,16})$/.exec(suffix);
      if (!m || Math.abs(Number(m[2])) > 8640000000000000) continue;
      const file = path.join(dir, n.slice(0, base.length) + m[1]);
      if (!times.has(file)) times.set(file, []);
      times.get(file).push({ name: path.join(dir, n), at: Number(m[2]) });
    }
  }
  return files;
}

function rolledName(log, at) {
  const d = new Date(at);
  const s = '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + pad(d.getHours()) + pad(d.getMinutes()) +
    pad(d.getSeconds()) + pad(d.getMilliseconds(), 3);
  let name = log + '.' + s, n = 0;
  while (fs.existsSync(name)) { n++; name = log + '.' + s + n; }
  return name;
}

// The time of the first stamped line in a buffer, or null.
function firstStamp(buf) {
  let at = 0;
  while (at < buf.length) {
    const t = lineTime(buf.toString('latin1', at, Math.min(buf.length, at + 40)));
    if (t !== null) return t;
    const nl = buf.indexOf(10, at);
    if (nl < 0) break;
    at = nl + 1;
  }
  return null;
}

function headOf(fd) {
  const buf = Buffer.alloc(HEAD_BYTES);
  const n = fs.readSync(fd, buf, 0, HEAD_BYTES, 0);
  return buf.subarray(0, n);
}

function readHead(file) {
  const fd = fs.openSync(file, 'r');
  try { return headOf(fd); } finally { fs.closeSync(fd); }
}

// Where the first line inside the window starts, -1 for none, and whether
// any line has a time at all.
function cutPoint(buf, cutoff) {
  let at = 0, stamped = false;
  while (at < buf.length) {
    const t = lineTime(buf.toString('latin1', at, Math.min(buf.length, at + 40)));
    if (t !== null) {
      stamped = true;
      if (t >= cutoff) return { cut: at, stamped };
    }
    const nl = buf.indexOf(10, at);
    if (nl < 0) break;
    at = nl + 1;
  }
  return { cut: -1, stamped };
}

// All of buf, from a place in the file on: one write may take only a part.
function writeAt(fd, buf, at) {
  let done = 0;
  while (done < buf.length) {
    const n = fs.writeSync(fd, buf, done, buf.length - done, at + done);
    if (n === 0) throw new Error('writing the cut made no progress');
    done += n;
  }
}

// The first byte marks a cut before the tail is ready. Both values are
// outside UTF-8. The header fits inside even the shortest expired stamp.
const CUT_PREP = 0xc0, CUT_STAGE = 0xc1;
const CUT_HEADER = 17;
const CUT_MAGIC = Buffer.from('\x00Thornswood log cut v1\x00');
const CUT_FOOTER = CUT_MAGIC.length + 16;
function cutTail(fd, size) {
  if (size < CUT_FOOTER) return null;
  const f = Buffer.alloc(CUT_FOOTER);
  if (fs.readSync(fd, f, 0, f.length, size - f.length) !== f.length || !f.subarray(16).equals(CUT_MAGIC)) return null;
  const end = f.readUInt32LE(0), cut = f.readUInt32LE(4);
  const mtime = f.readDoubleLE(8);
  if (cut < CUT_HEADER || cut >= end || end + (end - cut) + CUT_FOOTER !== size || !Number.isFinite(mtime)) return null;
  return { end, cut, mtime };
}

/*
  Preserve the file, its owner and its rules (#6219). A cut is committed by
  truncation, not by writing the first fresh stamp. Before changing any
  retained bytes, stage them past the old end on the same handle and write
  a footer. The footer survives every front write and disappears only when
  the file has its final length. The saved time is kept separately in a
  temporary name for the same file, not in the footer alone.

  Before the footer is ready, the front marker says whether the header is
  incomplete (nothing appended yet) or gives the original range. In either
  case the original retained bytes are still intact. Only process stops are
  covered here, not loss of the filesystem's own writes.
*/
function cutLinkMatches(name, st) {
  const link = fs.lstatSync(name, { bigint: true });
  return link.isFile() && link.dev === st.dev && link.ino === st.ino;
}

function cutInPlace(file, cutoff, wasPending, record) {
  const fd = fs.openSync(file, 'r+');
  let result = 'cut';
  try {
    const st = fs.fstatSync(fd, { bigint: true });
    if (record && !cutLinkMatches(record.name, st)) throw new Error('the saved cut time belongs to a different file');
    const buf = fs.readFileSync(fd);
    // Record the time before the first write and keep it through truncation.
    // A hard link carries the same rules even when an administrator starts
    // a cut the service must finish. No log data is copied to a new file.
    function rememberTime() {
      if (record) return;
      const at = Number(st.mtimeMs), name = file + '.cut-time-' + at;
      fs.linkSync(file, name);
      if (!cutLinkMatches(name, st)) {
        fs.unlinkSync(name);
        throw new Error('it changed while it was being read');
      }
      record = { name, at };
      return at;
    }
    const tail = cutTail(fd, Number(st.size));
    const prep = buf[0] === CUT_PREP, staging = buf[0] === CUT_STAGE;
    if (!tail && !prep && !staging) {
      const point = cutPoint(buf, cutoff).cut;
      if (record && point <= 0) {
        // The cut can already be complete, with its footer now gone.
        if (point === 0) fs.futimesSync(fd, st.atime, new Date(record.at));
        result = point === 0 ? 'kept' : 'expired';
      } else if (wasPending || point < CUT_HEADER) {
        throw new Error('it changed while it was being read');
      }
    }
    if (result === 'cut' && !tail) {
      let end = buf.length, cut;
      if (staging) {
        const h = buf.toString('ascii', 1, CUT_HEADER);
        end = parseInt(h.slice(0, 8), 16);
        cut = parseInt(h.slice(8), 16);
        if (!/^[0-9a-f]{16}$/.test(h) || cut < CUT_HEADER || cut >= end || end > buf.length) throw new Error('invalid log cut header');
      } else {
        cut = cutPoint(buf, cutoff).cut;
        if (prep && cut < 0) return 'expired';
        if (cut < CUT_HEADER) throw new Error('it changed while it was being read');
        if (end > 0xffffffff) throw new Error('the log is too large to cut');
        rememberTime();
        writeAt(fd, Buffer.from([CUT_PREP]), 0);
        writeAt(fd, Buffer.from(pad(end.toString(16), 8) + pad(cut.toString(16), 8), 'ascii'), 1);
        writeAt(fd, Buffer.from([CUT_STAGE]), 0);
      }
      const saved = buf.subarray(cut, end);
      // The saved offset locates intact bytes; it does not set today's window.
      const skip = staging ? cutPoint(saved, cutoff).cut : 0;
      if (skip < 0) return 'expired';
      rememberTime();
      const footer = Buffer.alloc(CUT_FOOTER);
      footer.writeUInt32LE(end, 0);
      footer.writeUInt32LE(cut, 4);
      footer.writeDoubleLE(record.at, 8);
      CUT_MAGIC.copy(footer, 16);
      // Keep staging the original range so a second stop can use the same
      // header or footer. Apply the new cutoff only to the front copy.
      writeAt(fd, saved, end);
      writeAt(fd, footer, end + saved.length);
      finishCut(fd, saved.subarray(skip), cut + skip);
    } else if (tail) {
      const saved = buf.subarray(tail.end, tail.end + tail.end - tail.cut);
      const skip = cutPoint(saved, cutoff).cut;
      if (skip < 0) return 'expired';
      finishCut(fd, saved.subarray(skip), tail.cut + skip);
    }
    if (result === 'cut') fs.futimesSync(fd, st.atime, new Date(record ? record.at : tail.mtime));
  } finally { fs.closeSync(fd); }
  if (record && result !== 'expired') fs.unlinkSync(record.name);
  return result;
}

function finishCut(fd, saved, cut) {
  writeAt(fd, Buffer.alloc(cut, 10), 0);
  writeAt(fd, saved, 0);
  fs.ftruncateSync(fd, saved.length);
}

/*
  One rolled file brought inside the window. Returns what happened:
  'kept', 'cut' or 'deleted'. Throws on a file it could not change, and the
  caller says so.
*/
function trimFile(file, cutoff, record) {
  let st, buf, pending;
  const rd = fs.openSync(file, 'r');
  try {
    st = fs.fstatSync(rd);
    const head = headOf(rd);
    pending = head[0] === CUT_PREP || head[0] === CUT_STAGE || !!cutTail(rd, st.size);
    if (!pending && !record) {
      const first = firstStamp(head);
      if (first !== null && first >= cutoff) return 'kept';
      buf = (head.length < HEAD_BYTES) ? head : fs.readFileSync(rd);
    }
  } finally { fs.closeSync(rd); }
  if (pending || record) {
    const result = cutInPlace(file, cutoff, pending, record);
    if (result !== 'expired') return result;
    fs.unlinkSync(file);
    if (record) fs.unlinkSync(record.name);
    return 'deleted';
  }
  const { cut, stamped } = cutPoint(buf, cutoff);
  if (!stamped) {
    const made = st.birthtimeMs > 0 ? Math.min(st.birthtimeMs, st.mtimeMs) : st.mtimeMs;
    if (made >= cutoff) return 'kept';
    fs.unlinkSync(file);
    return 'deleted';
  }
  if (cut < 0) { fs.unlinkSync(file); return 'deleted'; }
  if (cut === 0) return 'kept';
  cutInPlace(file, cutoff);
  return 'cut';
}

// Every rolled file brought inside the window. Returns the lines to say.
function sweep(log, now, days) {
  const keepDays = days || KEEP_DAYS;
  const cutoff = now - keepDays * DAY_MS;
  const said = [];
  let deleted = 0, cut = 0;
  const times = new Map();
  const files = rolledFiles(log, times);
  // Also visit a time link whose original name was removed between sweeps,
  // so the link cannot keep an otherwise deleted log around.
  for (const f of new Set([...files, ...times.keys()])) {
    try {
      let record;
      const links = times.get(f) || [];
      if (links.length) {
        const st = fs.lstatSync(f, { bigint: true, throwIfNoEntry: false });
        for (const link of links) {
          if (st && st.isFile() && cutLinkMatches(link.name, st)) {
            if (record) throw new Error('the log has more than one saved cut time');
            record = link;
          } else {
            fs.unlinkSync(link.name);
          }
        }
        if (!st) continue;
      }
      const r = trimFile(f, cutoff, record);
      if (r === 'deleted') deleted++;
      if (r === 'cut') cut++;
    } catch (e) {
      said.push('could not take the lines older than ' + keepDays + ' days out of ' + path.basename(f) +
        ': ' + e.message + '. The next pass, within the hour, tries it again.');
    }
  }
  if (deleted || cut) {
    said.unshift('older than ' + keepDays + ' days: ' + deleted + ' rolled log' + (deleted === 1 ? '' : 's') + ' deleted, ' +
      cut + ' cut to the last ' + keepDays + ' days');
  }
  return said;
}

// Moves the live log aside. Returns the rolled name, or null for nothing to roll.
function rollFile(log, now) {
  let st;
  try { st = fs.statSync(log); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (!st.size) return null;
  const to = rolledName(log, now);
  fs.renameSync(log, to);
  return to;
}

/*
  Another log kept to its days (--also, #2166): moved aside once its first
  line is from an earlier day, then every rolled copy of it cut to the
  window. The program that writes it opens it for each line, as the
  gamemode does, so a rename here is never held up by it, and its next line
  starts a new file. Returns the lines to say.
*/
function ageAlso(file, now, days) {
  const said = [];
  try {
    const st = fs.statSync(file);
    if (st.size) {
      let first = null;
      try { first = firstStamp(readHead(file)); } catch (e) { first = null; }
      if (dayKey(first === null ? st.mtimeMs : first) !== dayKey(now)) {
        const to = rollFile(file, now);
        if (to) said.push('rolled ' + path.basename(file) + ' to ' + path.basename(to) + ', its first line being from an earlier day');
      }
    }
  } catch (e) {
    if (e.code !== 'ENOENT') said.push('could not roll ' + path.basename(file) + ': ' + (e.code || e.message) + '. The next pass, within the hour, tries it again.');
  }
  return said.concat(sweep(file, now, days).map((l) => path.basename(file) + ': ' + l));
}
function ageAlsos(o, now) {
  let said = [];
  for (const f of o.also) said = said.concat(ageAlso(f, now, o.alsoDays));
  return said;
}

// Whether the server.log found at a start is appended to (today's, under the
// size) or rolled first.
function rollAtStart(log, now) {
  let st;
  try { st = fs.statSync(log); } catch (e) { return false; }
  if (!st.size) return false;
  if (st.size >= MAX_BYTES) return true;
  const first = firstStamp(readHead(log));
  const t = first === null ? st.mtimeMs : first;
  return dayKey(t) !== dayKey(now);
}

function parseArgs(argv) {
  const o = { log: path.resolve('server.log'), roll: false, program: [], days: KEEP_DAYS, stamp: false, also: [], alsoDays: ALSO_DAYS };
  const days = (v, was) => { const n = Number(v); return n > 0 ? n : was; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!o.program.length && a === '--log') { o.log = path.resolve(argv[++i] || 'server.log'); continue; }
    if (!o.program.length && a === '--roll') { o.roll = true; continue; }
    if (!o.program.length && a === '--days') { o.days = days(argv[++i], o.days); continue; }
    if (!o.program.length && a === '--stamp') { o.stamp = true; continue; }
    if (!o.program.length && a === '--also') { if (argv[i + 1]) o.also.push(path.resolve(argv[++i])); continue; }
    if (!o.program.length && a === '--also-days') { o.alsoDays = days(argv[++i], o.alsoDays); continue; }
    o.program.push(a);
  }
  return o;
}

// --roll: an install's roll. Whatever the size, so the run the install starts
// has a file of its own, and the 30 days applied. Says what it did and exits 0.
function rollNow(log, now, o) {
  o = o || { days: KEEP_DAYS, also: [], alsoDays: ALSO_DAYS };
  const out = [];
  try {
    const to = rollFile(log, now);
    out.push(to ? 'rolled ' + path.basename(log) + ' to ' + path.basename(to) : path.basename(log) + ' was empty or not there, nothing to roll');
  } catch (e) {
    out.push('could not roll ' + path.basename(log) + ': ' + (e.code || e.message) + '. It is appended to, and rolled at midnight.');
  }
  return out.concat(sweep(log, now, o.days), ageAlsos(o, now));
}

/*
  DELETION REQUESTS, TAKEN BEFORE THE PROGRAM STARTS (#2758).

  Patrick, 18 Oct 2026, after the first real deletion on his own account: "it
  should not restart everytime we want to delete a person it should just fully
  apply the rest upon a server restart". So scripts\vps\Delete-Person.ps1
  stops nothing. It writes the request into the folder of each service that
  holds something of the person's, and each service takes it out of its own
  files as it next starts. For the game server and voice that is here: this
  process starts them, so between its start and the program's nothing else
  has those files open, and a file changed now is never written back over.

  The game server is not here any more (#9567, Patrick, 20 Dec 2026: a delete
  changes everything at once, not after a restart). Its list,
  private\deleted-characters.json, is let go by the gamemode in the running
  world, on the turn after it lands and at a start, the part "saves"
  included (game\gamemode.js, the release block), and the engine leaves a
  deleted character's record holding only its form id and the deletion mark.
  Until then this deleted the record files before the engine started, and
  took the site's queue of characters deleted at the character choice.

  Voice (deletion-requests.json in the folder it runs):

      { "people": [ { "discordId": "...", "profiles": [ 5001 ] } ],
        "kept": [ { "profile": 5001, "from": 99000, "to": 201000 } ] }

  Every chat line their characters wrote goes out of each day's file
  (THORNSWOOD_CHAT_DIR, or chat beside it, as voice-server.js reads it),
  except a line said inside a session staff marked kept (#2166), whose
  windows Delete-Person.ps1 read off the site. Then the list is deleted.

  A file that is there and will not parse, or a change that did not take,
  leaves the request where it is, for the next start, and is said. Each line
  here says counts and never a name, a Discord id, a profile id or a form id.
*/
/*
  A WORLD IN MONGODB (#6237). A server whose server-settings.json says
  databaseDriver "mongodb" keeps its change forms in the changeForms
  collection of databaseName, signed in to with databaseUriFile (the
  server's own connection file, which its task may read). One thing here
  reaches it, through the box's mongosh (Install-Mongo.ps1 lets the server's
  task run it):
    people   --people <ids>: the formDesc of every form whose profileId is one
             of the ids, one FORM| line
             each and PEOPLE|<n>, for Delete-Person.ps1 to count and to name
             the characters' form ids in the release list, without a copy of
             the world anywhere. It runs this file beside the server, so the
             two read the database the same way.
  The script is carried here because server-log.js goes up alone beside a
  server; scripts\vps\world.js is the tools' (read out, write back) and
  signs in the same way: the connection file is read inside mongosh and
  nothing prints it. A failure is the line WORLD FAILED: <why>.
*/
const WORLD_SHELL = process.env.THORNSWOOD_MONGOSH || 'C:\\Thornswood-Mongo\\bin\\mongosh.exe';
const WORLD_PEOPLE_JS = [
  "const fs = require('fs');",
  "function fail(m) { print('WORLD FAILED: ' + m); quit(1); }",
  "let plan;",
  "try { plan = JSON.parse(fs.readFileSync(process.env.THORNSWOOD_WORLD_PLAN, 'utf8')); } catch (e) { fail('the plan does not read: ' + e.message); }",
  "if (!/^thornswood-[a-z]+$/.test(String(plan.db))) fail('the plan names no world database: ' + plan.db);",
  "try {",
  "  const text = fs.readFileSync(plan.uri, 'utf8').trim();",
  "  if (!/^mongodb:\\/\\//.test(text)) fail('the connection file is not a mongodb: URI: ' + plan.uri);",
  "  const coll = new Mongo(text).getDB(plan.db).getCollection('changeForms');",
  "  const theirs = { profileId: { $in: plan.profiles } };",
  "  if (plan.op === 'people') {",
  "    let n = 0;",
  "    coll.find(theirs, { _id: 0, formDesc: 1 }).sort({ formDesc: 1 }).forEach((d) => { print('FORM|' + d.formDesc); n++; });",
  "    print('PEOPLE|' + n);",
  "  } else fail('the plan names no step this knows: ' + plan.op);",
  "} catch (e) { fail(String(e && e.message ? e.message : e)); }"
].join('\n');
// Runs that script for a server's settings; { lines } or { error }.
function worldPeople(settings, op, profiles) {
  if (!/^thornswood-[a-z]+$/.test(String(settings.databaseName || ''))) return { error: 'server-settings.json names no world database (databaseName ' + settings.databaseName + ')' };
  if (!settings.databaseUriFile) return { error: 'server-settings.json names no databaseUriFile' };
  if (!fs.existsSync(WORLD_SHELL)) return { error: WORLD_SHELL + ' is not there; Install-Mongo puts it there' };
  let tmp;
  try {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thornswood-people-'));
    const js = path.join(tmp, 'people.js'), planFile = path.join(tmp, 'plan.json');
    fs.writeFileSync(js, WORLD_PEOPLE_JS, 'utf8');
    fs.writeFileSync(planFile, JSON.stringify({ op, uri: String(settings.databaseUriFile), db: String(settings.databaseName), profiles }), 'utf8');
    const r = cp.spawnSync(WORLD_SHELL, ['--nodb', '--quiet', '--file', js], {
      encoding: 'utf8', windowsHide: true, timeout: 5 * 60 * 1000,
      env: Object.assign({}, process.env, { THORNSWOOD_WORLD_PLAN: planFile })
    });
    const lines = String(r.stdout || '').split(/\r?\n/).filter((l) => l);
    const failed = lines.filter((l) => l.indexOf('WORLD FAILED: ') === 0);
    if (failed.length) return { error: failed[0].slice('WORLD FAILED: '.length) };
    if (r.error) return { error: 'mongosh did not run: ' + (r.error.code || r.error.message) };
    if (r.status !== 0) return { error: 'mongosh exited with ' + r.status };
    return { lines };
  } catch (e) {
    return { error: e.code || e.message };
  } finally {
    if (tmp) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* the temp folder holds no password */ } }
  }
}

function startDeletions(dir, now) {
  const out = [];
  const say = (m) => out.push('deletions: ' + m);
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  // undefined for a file that is not there, null for one that will not
  // parse or be read (said), the value otherwise.
  function readJson(p) {
    let t;
    try { t = fs.readFileSync(p, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return undefined; say(path.basename(p) + ' could not be read (' + e.code + ')'); return null; }
    try { return JSON.parse(t.replace(/^\uFEFF/, '')); }
    catch (e) { say(path.basename(p) + ' will not parse'); return null; }
  }
  function writeFile(p, body) {
    const tmp = path.join(path.dirname(p), '.' + path.basename(p) + '.deletions.tmp');
    try { fs.writeFileSync(tmp, body, 'utf8'); fs.renameSync(tmp, p); return true; }
    catch (e) {
      say(path.basename(p) + ' could not be written (' + (e.code || e.message) + ')');
      if (fs.existsSync(tmp)) { try { fs.unlinkSync(tmp); } catch (e2) { say(path.basename(tmp) + ' is left behind (' + (e2.code || e2.message) + ')'); } }
      return false;
    }
  }
  const ids = (a) => Array.isArray(a) && a.every((n) => Number.isSafeInteger(n) && n > 0);
  const counts = {};
  const count = (k, n) => { if (n) counts[k] = (counts[k] || 0) + n; };
  const said = () => Object.keys(counts).map((k) => k + ' ' + counts[k]).join(', ') || 'nothing of theirs';

  // ---- voice
  const voiceFile = path.join(dir, 'deletion-requests.json');
  const req = readJson(voiceFile);
  if (req !== undefined) {
    const okReq = isObj(req) && Array.isArray(req.people) && req.people.every((x) => isObj(x) && ids(x.profiles)) &&
      (req.kept === undefined || (Array.isArray(req.kept) && req.kept.every((w) => isObj(w) && Number.isFinite(w.profile) && Number.isFinite(w.from) && Number.isFinite(w.to))));
    if (!okReq) {
      say(path.basename(voiceFile) + ' is not a list of deletion requests, so nothing was removed and it is left as it is');
    } else {
      const P = new Set();
      for (const x of req.people) for (const n of x.profiles) P.add(n);
      const kept = req.kept || [];
      const chat = process.env.THORNSWOOD_CHAT_DIR || path.join(dir, 'chat');
      let whole = true, inKept = 0;
      let names = [];
      try { names = fs.readdirSync(chat).sort(); }
      catch (e) { if (e.code !== 'ENOENT') { say('the chat folder could not be listed (' + e.code + ')'); whole = false; } }
      for (const n of names) {
        if (!/^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)) continue;
        const p = path.join(chat, n);
        let raw;
        try { raw = fs.readFileSync(p, 'utf8'); } catch (e) { say(n + ' could not be read (' + e.code + ')'); whole = false; continue; }
        const lines = raw.split('\n');
        if (lines.length && lines[lines.length - 1] === '') lines.pop();
        const keep = lines.filter((line) => {
          let o = null;
          try { o = JSON.parse(line); } catch (e) { return true; }
          if (!isObj(o) || !P.has(Number(o.profileId))) return true;
          const at = Number(o.at) || 0;
          if (kept.some((w) => w.profile === Number(o.profileId) && at >= w.from && at <= w.to)) { inKept++; return true; }
          return false;
        });
        if (keep.length === lines.length) continue;
        if (writeFile(p, keep.length ? keep.join('\n') + '\n' : '')) { count('chat lines', lines.length - keep.length); count('days edited', 1); }
        else whole = false;
      }
      count('chat lines kept with a session staff marked kept', inKept);
      if (whole) {
        try { fs.unlinkSync(voiceFile); say('chat: ' + said() + '; the request is done, and gone'); }
        catch (e) { say('chat: ' + said() + '; the request could not be deleted (' + e.code + '), so it runs again at the next start'); }
      } else {
        say('chat: ' + said() + '; the request waits for the next start');
      }
    }
  }
  return out;
}

/*
  COPIES SET ASIDE BESIDE A GAME SERVER GO AFTER ASIDE_DAYS (#3620).

  A wipe (Wipe-Saves.ps1), a restore (Restore-Server.ps1), a character reset
  (Reset-Character.ps1) and an appearance reset (Reset-Appearance.ps1) each
  move or copy the characters they replace aside inside the server's own
  folder, so the step can be undone, and nothing ever deleted them. Those
  copies hold every character, the book chat and the registers, while the
  privacy page said a character is kept until a wipe. So this deletes each
  one ASIDE_DAYS after it was set aside, at the start and once an hour, by
  the time in its name (the step writes it, local time, yyyyMMdd-HHmmss),
  never by a file's own times, which a move keeps from the original:

      <root>\world-before-<stamp>                     a wipe's world
      <root>\world-before-restore-<stamp>             a restore's world and private
      <root>\<privDir>\<name>-before-<stamp>.json     a wipe's registers and cards
      <root>\<privDir>\<name>-before-<stamp>          a wipe's other marks
      <root>\<world>\changeForms\_discarded-<stamp>   a character reset's forms
      <root>\<world>\changeForms\<id>.json.bak-<stamp>  an appearance reset's copy
      <root>\world-mongo-<stamp>                      a tool's read-out of a world in
                                                      MongoDB (World.ps1): once saved
                                                      it holds only what the tool set
                                                      aside (changeForms\_discarded-*)

  Only a game server's folder (a server-settings.json in it), only those
  names, and only directly where each step puts them. A link is left as it is
  and said, because deleting through one can reach whatever it points at. A
  copy that will not go is named with the error, and the next hourly pass is
  the next try. Each line names the copy and when it was set aside, never
  what is in it.
*/
const ASIDE_DAYS = 30;
function asideAt(stamp) {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(stamp);
  if (!m) return null;
  const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return Number.isFinite(t) ? t : null;
}
// The day a copy was set aside, read from its own stamp, which is the
// server's local time (#10020): converting it to UTC named the next day
// for a copy set aside in the evening west of UTC.
function asideDay(stamp) { return stamp.slice(0, 4) + '-' + stamp.slice(4, 6) + '-' + stamp.slice(6, 8); }
function ageAside(dir, now, days) {
  const out = [];
  let settings;
  try { settings = JSON.parse(fs.readFileSync(path.join(dir, 'server-settings.json'), 'utf8').replace(/^﻿/, '')); }
  catch (e) { return out; }
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return out;
  const world = settings.databaseName ? String(settings.databaseName) : 'world';
  const places = [
    [dir, /^world-before-(?:restore-)?(\d{8}-\d{6})$/, true],
    [dir, /^world-mongo-(\d{8}-\d{6})$/, true],
    [path.join(dir, settings.privDir ? String(settings.privDir) : 'private'), /^.+-before-(\d{8}-\d{6})(?:\.json)?$/, false],
    [path.join(dir, world, 'changeForms'), /^_discarded-(\d{8}-\d{6})$/, true],
    [path.join(dir, world, 'changeForms'), /^.+\.json\.bak-(\d{8}-\d{6})$/, false]
  ];
  const cut = now - (days || ASIDE_DAYS) * DAY_MS;
  for (const [where, rule, folder] of places) {
    let names = [];
    try { names = fs.readdirSync(where); }
    catch (e) { if (e.code !== 'ENOENT') out.push('set-aside copies: could not list ' + path.relative(dir, where) + ': ' + (e.code || e.message)); continue; }
    for (const n of names) {
      const m = rule.exec(n);
      if (!m) continue;
      const at = asideAt(m[1]);
      if (at === null || at >= cut) continue;
      const p = path.join(where, n);
      const rel = path.relative(dir, p);
      let st;
      try { st = fs.lstatSync(p); } catch (e) { out.push('set-aside copies: could not look at ' + rel + ': ' + (e.code || e.message)); continue; }
      if (st.isSymbolicLink()) { out.push('set-aside copies: left ' + rel + ': it is a link'); continue; }
      if (st.isDirectory() !== folder) continue;
      try {
        fs.rmSync(p, { recursive: folder, force: false });
        out.push('set-aside copies: deleted ' + rel + ', set aside ' + asideDay(m[1]) +
          ', more than ' + (days || ASIDE_DAYS) + ' days ago');
      } catch (e) {
        out.push('set-aside copies: COULD NOT DELETE ' + rel + ', set aside ' + asideDay(m[1]) +
          ': ' + (e.code || e.message) + '. It is tried again in an hour.');
      }
    }
  }
  return out;
}

async function run(o) {
  const log = o.log;
  const state = { fd: null, bytes: 0, day: 0, rollAfter: 0, lost: 0, lostSince: 0, lostWhy: '' };
  const pending = [];
  const sayLine = (msg) => Buffer.from('[' + stampOf(new Date()) + '] [server-log] ' + msg + '\n');

  // The day a file belongs to is the day of its first line, so one that
  // could not be rolled stays due until it is, whoever opens it again.
  function open(now) {
    state.fd = fs.openSync(log, 'a+');
    const st = fs.fstatSync(state.fd);
    state.bytes = st.size;
    let first = null;
    if (st.size) { try { first = firstStamp(readHead(log)); } catch (e) { first = null; } }
    state.day = dayKey(first !== null ? first : (st.size ? st.mtimeMs : now));
    if (st.size) {
      // A power loss can leave a partial write. Start the next UTC record on
      // its own line even when the previous run's file is kept at restart.
      const last = Buffer.alloc(1);
      if (fs.readSync(state.fd, last, 0, 1, st.size - 1) === 1 && last[0] !== 10) {
        fs.writeSync(state.fd, '\n');
        state.bytes++;
      }
    }
  }
  function raw(buf) {
    if (state.fd === null) {
      try { open(Date.now()); } catch (e) { lose(buf, e); return; }
    }
    try {
      fs.writeSync(state.fd, buf);
      state.bytes += buf.length;
    } catch (e) { lose(buf, e); return; }
    if (state.lost) {
      const lost = state.lost, since = state.lostSince, why = state.lostWhy;
      state.lost = 0;
      raw(sayLine(lost + ' bytes of the server\'s output could not be written here from ' + stampOf(new Date(since)) +
        ' until now: ' + why));
    }
  }
  function lose(buf, e) {
    if (!state.lost) {
      state.lostSince = Date.now();
      state.lostWhy = e.code || e.message;
      process.stderr.write('[server-log] could not write ' + log + ': ' + state.lostWhy + '\n');
    }
    state.lost += buf.length;
    // The handle that failed is let go so the next write opens the file
    // afresh; a handle that will not even close has nothing more to say.
    if (state.fd !== null) { try { fs.closeSync(state.fd); } catch (e2) { state.lostWhy += ', and its handle would not close: ' + e2.code; } state.fd = null; }
  }
  function say(msg) { raw(sayLine(msg)); }

  function due(now) {
    return now >= state.rollAfter && (dayKey(now) !== state.day || state.bytes >= MAX_BYTES);
  }
  function roll(now) {
    const lines = [];
    if (state.fd !== null) {
      try { fs.closeSync(state.fd); }
      catch (e) { lines.push('could not let go of ' + path.basename(log) + ' to roll it: ' + (e.code || e.message)); }
      state.fd = null;
    }
    const wasDay = state.day;
    let rolled = true;
    try { rollFile(log, now); } catch (e) {
      // Another program holding server.log without letting it be renamed
      // (Get-Content over ssh does): outside our control, so it is said and
      // tried again a minute later, writing on in the same file meanwhile.
      rolled = false;
      state.rollAfter = now + 60 * 1000;
      lines.push('could not roll ' + path.basename(log) + ': ' + (e.code || e.message) +
        '. Something else has it open; writing on in it, and trying again in a minute.');
    }
    try { open(now); } catch (e) { lose(Buffer.alloc(0), e); }
    // Not rolled, it is still the earlier day's file, so the roll stays due
    // (the size is counted from the file itself either way).
    if (!rolled) state.day = wasDay;
    for (const l of lines.concat(sweep(log, now, o.days), ageAlsos(o, now))) say(l);
  }
  // starts: this is the start of the child's line, not a later piece of one
  // over the size limit.
  function writeChildLine(parts, complete, starts) {
    const now = Date.now();
    let text = Buffer.concat(parts);
    const clock = starts ? ENGINE_CLOCK.exec(text.toString('latin1', 0, 40)) : null;
    if (clock) text = text.subarray(clock[0].length);
    const line = [Buffer.from('[' + stampOf(new Date(now)) + '] '), text];
    if (!complete) line.push(Buffer.from('\n'));
    const buf = Buffer.concat(line);
    if (due(now) || (now >= state.rollAfter && state.bytes > 0 && state.bytes + buf.length > MAX_BYTES)) roll(now);
    raw(buf);
  }

  // Use one bounded buffer per pipe, so an stderr line cannot be appended to
  // a stdout fragment before that line finishes. --stamp remains accepted.
  function childPipe(stream) {
    let parts = [], bytes = 0, starts = true;
    function flush(complete, ended = false) {
      let carry = null;
      if (bytes && !complete && !ended) {
        // A size boundary must not put a newline inside a UTF-8 character.
        // Retain only its unfinished bytes for the next stamped fragment.
        const line = Buffer.concat(parts, bytes);
        let start = bytes - 1;
        while (start > Math.max(0, bytes - 4) && (line[start] & 0xc0) === 0x80) start--;
        const lead = line[start];
        const width = lead >= 0xf0 && lead <= 0xf4 ? 4 : lead >= 0xe0 && lead <= 0xef ? 3 : lead >= 0xc2 && lead <= 0xdf ? 2 : 1;
        if (start + width > bytes) {
          carry = line.subarray(start);
          parts = [line.subarray(0, start)];
          bytes = start;
        }
      }
      if (bytes) { writeChildLine(parts, complete, starts); starts = complete; }
      parts = carry ? [carry] : [];
      bytes = carry ? carry.length : 0;
    }
    function receive(buf) {
      for (let at = 0; at < buf.length;) {
        const nl = buf.indexOf(10, at);
        const limit = Math.min(buf.length, at + CHILD_LINE_BYTES - bytes);
        const complete = nl >= 0 && nl < limit;
        const end = complete ? nl + 1 : limit;
        parts.push(buf.subarray(at, end));
        bytes += end - at;
        if (complete || bytes === CHILD_LINE_BYTES) flush(complete);
        at = end;
      }
    }
    stream.on('data', receive);
    stream.on('end', () => flush(false, true));
    return () => flush(false, true);
  }

  // The start: the files Roll-Log.ps1 or an earlier run left cut to the
  // window, then today's server.log appended to or a new one begun.
  const now = Date.now();
  if (rollAtStart(log, now)) {
    try { rollFile(log, now); } catch (e) {
      pending.push('could not roll ' + path.basename(log) + ' at start: ' + (e.code || e.message) +
        '. Something else has it open; writing on in it, and trying again with the next line, then once a minute.');
    }
  }
  pending.push(...sweep(log, now, o.days), ...ageAlsos(o, now));
  try { open(now); } catch (e) { lose(Buffer.alloc(0), e); }
  for (const l of pending) say(l);
  // Before the program, so nothing of theirs is open when it goes (#2758).
  for (const l of startDeletions(process.cwd(), now)) say(l);
  for (const l of ageAside(process.cwd(), now)) say(l);

  if (!o.program.length) {
    say('nothing to run: server-log.js was started with no program after its own switches');
    process.exitCode = 2;
    return;
  }

  const child = cp.spawn(process.execPath, o.program, { cwd: process.cwd(), stdio: ['inherit', 'pipe', 'pipe'], windowsHide: true });
  if (child.pid) {
    try { os.setPriority(child.pid, os.getPriority()); }
    catch (e) { say('could not give the server this process\'s priority: ' + (e.code || e.message)); }
  }
  const finishStdout = childPipe(child.stdout);
  const finishStderr = childPipe(child.stderr);
  const tick = setInterval(() => {
    const t = Date.now();
    if (due(t)) roll(t);
    else for (const l of sweep(log, t, o.days).concat(ageAlsos(o, t))) say(l);
    for (const l of ageAside(process.cwd(), t)) say(l);
  }, SWEEP_MS);
  // Node ends by itself once the server has and the sweep is stopped: it sets
  // process.exitCode rather than calling node's exit function, which can hang
  // on Node 24 (#6036). A program that never started says so once, not
  // again as a server that ended.
  let started = true;
  child.on('error', (e) => {
    started = false;
    say('could not start ' + o.program.join(' ') + ': ' + (e.code || e.message));
    clearInterval(tick);
    process.exitCode = 1;
  });
  child.on('close', (code, signal) => {
    clearInterval(tick);
    if (!started) return;
    finishStdout();
    finishStderr();
    say('the server ended, ' + (signal ? 'stopped by ' + signal : 'exit code ' + code));
    process.exitCode = code === null ? 1 : code;
  });
}

if (require.main === module) {
  const code = cli();
  if (code !== undefined) process.exitCode = code;
} else {
  module.exports = { WORLD_PEOPLE_JS, worldPeople, KEEP_DAYS, ALSO_DAYS, MAX_BYTES, rolledFiles, trimFile, sweep, rollFile, rollAtStart, rollNow, lineTime, parseArgs, ageAlso, startDeletions, ASIDE_DAYS, ageAside };
}

// Run as a program. A function, so a stop is a return and not node's exit
// function, which can hang on Node 24 (#6036).
function cli() {
  // --people <ids, by commas>: run beside a server, in its folder, by
  // Delete-Person.ps1 (above, A WORLD IN MONGODB). Exit 0 with the lines,
  // 1 with WORLD FAILED, 2 when the folder's world is not in MongoDB.
  if (process.argv[2] === '--people') {
    const profiles = String(process.argv[3] || '').split(',').map(Number);
    if (!profiles.length || !profiles.every((n) => Number.isSafeInteger(n) && n > 0)) { console.log('WORLD FAILED: --people takes profile ids, by commas'); return 1; }
    let settings;
    try { settings = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'server-settings.json'), 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { console.log('WORLD FAILED: server-settings.json will not read: ' + (e.code || e.message)); return 1; }
    if (!settings || settings.databaseDriver !== 'mongodb') { console.log('NOT MONGODB'); return 2; }
    const r = worldPeople(settings, 'people', profiles);
    if (r.error) { console.log('WORLD FAILED: ' + r.error); return 1; }
    for (const l of r.lines) console.log(l);
    return r.lines.some((l) => /^PEOPLE\|\d+$/.test(l)) ? 0 : 1;
  }
  const o = parseArgs(process.argv.slice(2));
  if (o.roll) {
    for (const l of rollNow(o.log, Date.now(), o)) console.log(l);
    return 0;
  }
  run(o).catch((e) => { process.stderr.write('[server-log] could not start wrapper: ' + (e.code || e.message) + '\\n'); process.exitCode = 1; });
  return undefined;
}
