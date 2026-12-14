/*
  The site makes a gallery picture's smaller copies itself (#5279).

  Accept let a still picture onto the gallery with no smaller copies, and
  nothing made them afterwards, because the site could read no picture: the
  sender's browser or launcher made them, or staff from the hub, and a
  picture sent without them (the four accepted on 27 Sep, one on 25 Nov)
  went out whole, up to 5.75 MB, so the gallery page moved 14.1 MB. Patrick
  decided on 30 Nov 2026 that the site makes them with an image library
  (#7898), and on 14 Dec that it is jSquash.

  So now, for every picture on the gallery, the site makes the 800 and 1600
  copies (SMALL_WIDTHS, site/lib/uploads.js) it is wider than and the
  gallery does not list yet, and lists them in its srcset:
    - on Accept (site/lib/serve.js, /api/gallery/approve), for the picture
      accepted; the copies staff saw on its card go out at once, as before,
      and the site makes the rest;
    - once on the way up (server.js), for every picture already there.

  A copy the site makes is drawn from the picture staff accepted, so it
  shows what staff saw. It replaces any copy at that width the sender sent
  and staff were not shown.

  One picture at a time, in a worker thread (site/lib/picture-maker.js),
  written in uploads/.part and moved into uploads/small only once the
  picture is still on the gallery and each copy is its width and the
  picture's shape, read off its own header as /api/gallery/copy checks a
  sent one. A picture deleted while its copies were made gets none. What
  is not made, and why, is said on one line.
*/

'use strict';

// Given before the requires below, so one of them that loads this mid-way
// sees the functions (they are hoisted; a const here would not be yet).
module.exports = { makeSmallCopies, needsCopies, smallCopiesForGallery };

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { UP } = require('./base');
const { jsonFile, putJson } = require('./store');
// Read off the module when used, not taken here: uploads.js gives its
// constants once it is whole, and this may load while it is not.
const uploads = require('./uploads');

/* The most pixels the site draws a picture from. A picture is held in
   memory at four bytes a pixel while it is drawn, on the box beside the game
   servers: this many is 256 MB. A screenshot at 8K is 33 million. */
const MOST_PIXELS = 8192 * 8192;
// The kinds a gallery picture can be that are not a recording.
const STILL = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

/* The widths the picture named on the gallery still needs a copy at, or
   why it needs none: { widths, full } or { why } ('' when there is nothing
   to say, as for a recording or a picture with all its copies). */
function needsCopies(item) {
  const name = String((item && item.name) || '');
  if (STILL.indexOf(path.extname(name).toLowerCase()) < 0) return { why: '' };
  const full = uploads.pictureSize(path.join(UP, name));
  if (!full) return { why: 'the site could not read its size' };
  const have = uploads.srcsetWidths(item.srcset);
  const widths = uploads.SMALL_WIDTHS.filter((n) => n < full.w && have.indexOf(n) < 0);
  if (!widths.length) return { why: '' };
  if (full.w * full.h > MOST_PIXELS) {
    return { why: 'it is ' + full.w + ' by ' + full.h + ', more than the ' + MOST_PIXELS + ' pixels the site draws from' };
  }
  return { widths: widths, full: full };
}

// Runs one job in its own worker: resolves the worker's answer.
function inWorker(job) {
  return new Promise((resolve, reject) => {
    let answered = false;
    const worker = new Worker(path.join(__dirname, 'picture-maker.js'), { workerData: { pictureCopies: job } });
    worker.once('message', (m) => { answered = true; resolve(m); });
    worker.once('error', (e) => { answered = true; reject(e); });
    worker.once('exit', (code) => {
      if (!answered) reject(new Error('its worker stopped (exit ' + code + ') without an answer'));
    });
  });
}

function dropTemp(temp) {
  try { fs.unlinkSync(temp); }
  catch (e) {
    if (!e || e.code !== 'ENOENT') console.error('[thornswood-docs] could not remove the unused copy ' + path.basename(temp) + ' (' + ((e && e.code) || e) + ')');
  }
}

/* The copies the worker made, put in place and on the gallery, in one turn
   with nothing awaited, so no other change to gallery.json comes between
   reading it and writing it. Returns the widths kept, or why none. */
function keepCopies(name, full, made) {
  const gallery = jsonFile(uploads.GALLERY, []);
  const item = gallery.find((g) => String(g.name) === name);
  if (!item || uploads.uploadRemoved(name) || !fs.existsSync(path.join(UP, name))) {
    made.forEach((m) => dropTemp(m.temp));
    return { kept: [], why: 'it left the gallery while they were made' };
  }
  const kept = [];
  let why = '';
  for (const m of made) {
    const got = uploads.pictureSize(m.temp);
    const tall = Math.round(full.h * m.width / full.w);
    if (!got || got.w !== m.width || Math.abs(got.h - tall) > 1) {
      dropTemp(m.temp);
      why = why || 'the ' + m.width + ' copy came out ' + (got ? got.w + ' by ' + got.h : 'unreadable') + ', not ' + m.width + ' by ' + tall;
      continue;
    }
    try {
      fs.mkdirSync(uploads.UP_SMALL, { recursive: true });
      fs.renameSync(m.temp, uploads.smallFile(name, m.width, '.webp'));
      // A copy of the other kind at this width, sent before, goes, or
      // smallCopy could go on finding it.
      for (const other of uploads.SMALL_KINDS) {
        if (other === '.webp') continue;
        try { fs.unlinkSync(uploads.smallFile(name, m.width, other)); }
        catch (e) { if (!e || e.code !== 'ENOENT') throw e; }
      }
      kept.push(m.width);
    } catch (e) {
      dropTemp(m.temp);
      why = why || 'the ' + m.width + ' copy could not be put in uploads/small (' + ((e && e.code) || e) + ')';
    }
  }
  if (!kept.length) return { kept: kept, why: why };
  const srcset = uploads.shotSrcset(name, uploads.srcsetWidths(item.srcset).concat(kept));
  if (!srcset) return { kept: [], why: 'the site could not list them (' + (why || 'no srcset') + ')' };
  item.srcset = srcset;
  if (!putJson(uploads.GALLERY, gallery)) {
    console.error('[thornswood-docs] gallery ' + JSON.stringify({ event: 'gallery-write-failed' }));
    return { kept: [], why: 'gallery.json would not save, so they are on disk and not listed' };
  }
  return { kept: kept, why: why };
}

// Makes and keeps the copies one picture on the gallery needs, and says how
// it went: { name, made: [widths], why }.
async function copiesFor(name) {
  const item = jsonFile(uploads.GALLERY, []).find((g) => String(g.name) === name);
  if (!item) return { name: name, made: [], why: '' };
  const need = needsCopies(item);
  if (!need.widths) return { name: name, made: [], why: need.why };
  fs.mkdirSync(uploads.UP_PART, { recursive: true });
  const stamp = crypto.randomBytes(6).toString('hex');
  const copies = need.widths.map((width) => ({ width: width, temp: path.join(uploads.UP_PART, 'copy-' + stamp + '-' + width + '.webp') }));
  let answer;
  try {
    answer = await inWorker({ file: path.join(UP, name), copies: copies });
  } catch (e) {
    answer = { ok: false, why: String((e && e.message) || e) };
  }
  if (!answer || !answer.ok) {
    copies.forEach((c) => dropTemp(c.temp));
    return { name: name, made: [], why: (answer && answer.why) || 'its worker gave no answer' };
  }
  const done = keepCopies(name, need.full, answer.done.made);
  return { name: name, made: done.kept, why: done.why };
}

/* Queues a picture for its copies. One picture is drawn at a time, in the
   order asked; a picture already waiting is not queued twice. Resolves how
   it went, and never rejects: a failure is said on one line. */
let line = Promise.resolve();
const waiting = new Map();
function makeSmallCopies(name) {
  const key = String(name);
  if (waiting.has(key)) return waiting.get(key);
  const run = line.then(() => copiesFor(key)).catch((e) => ({ name: key, made: [], why: String((e && e.message) || e) }))
    .then((r) => {
      waiting.delete(key);
      /* One JSON line, as the gallery's other lines are: the name came in a
         request and the reason may quote it, so neither is written raw. */
      if (r.made.length) {
        console.log('[thornswood-docs] gallery ' + JSON.stringify({ event: 'copies-made', name: key, made: r.made, why: r.why || '' }));
      } else if (r.why) {
        console.error('[thornswood-docs] gallery ' + JSON.stringify({ event: 'copies-not-made', name: key, why: r.why }));
      }
      return r;
    });
  waiting.set(key, run);
  line = run;
  return run;
}

// Once on the way up: every picture on the gallery that lacks a copy it
// needs. Resolves once all are done, with how each went.
function smallCopiesForGallery() {
  const names = jsonFile(uploads.GALLERY, []).filter((g) => needsCopies(g).widths).map((g) => String(g.name));
  if (names.length) console.log('[thornswood-docs] gallery copies: ' + names.length + ' picture(s) on the gallery lack them, making them now');
  return Promise.all(names.map((n) => makeSmallCopies(n)));
}
