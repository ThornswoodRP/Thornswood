/*
  Reading and writing the site's JSON and documents without leaving half a
  file, and who accepted the rules (#428).
*/

'use strict';

// Its functions, given before it loads any other module, so a module that
// needs this one back finds them (a function is there from the top of its
// file).
module.exports = { docVersion, noteRules, readDoc, writeDoc };

const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');
const { DATA, FOR_BOT, LISTS } = require('./base');
const { DOCS } = require('./pages');
const { writeWhole } = require('./whole');

const jsonFile = (p, fallback) => {
  // A byte order mark is read past (#10671), as putJson's guard and every
  // other reader here read it: a file saved as "UTF-8 with BOM" holds every
  // row, and read as the empty fallback it was written back as that plus one.
  try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) {
    // A missing file is the normal empty case. A file that exists but will
    // not parse usually means a crash mid-write left truncated JSON; shout
    // so bans / linked / inbox do not silently become the empty fallback.
    // existsSync answers false rather than throwing, so no try (#2736). The
    // error's name or code and never its message: a newer Node puts a piece
    // of the text in a parse error's message, and these files hold Discord
    // ids and addresses.
    if (fs.existsSync(p)) {
      console.error('[thornswood-docs] JSON will not parse, using fallback for ' + p + ': ' + ((e && (e.code || e.name)) || 'unknown'));
    }
    return fallback;
  }
};
const putJson = (p, o) => {
  // A store that is there and will not read is never written over (#4447):
  // the caller read it through jsonFile as its empty fallback, so the write
  // would be that plus one row, and every row it held would be gone. The
  // five held files say so through heldNow in putFile; every other store
  // says so here, each time a write is refused, because each refusal is a
  // ticket, report or note that was not kept. A missing file is the normal
  // empty one and is written.
  if (!heldShape(p)) {
    const why = unreadable(p);
    if (why) {
      console.error('[thornswood-docs] ' + p + ' ' + why + ', so it was not written: it is left as it is to repair from the backup');
      return false;
    }
  }
  return putFile(p, () => JSON.stringify(o, null, 2));
};
// Why a JSON store that is there cannot be used, or '' when it reads or is
// not there at all. The error's code and never its message, which can carry
// a piece of the file.
const unreadable = (p) => {
  let text;
  try { text = fs.readFileSync(p, 'utf8'); }
  catch (e) { return (e && e.code === 'ENOENT') ? '' : 'cannot be read (' + ((e && e.code) || 'unknown') + ')'; }
  try { JSON.parse(text.replace(/^\uFEFF/, '')); return ''; }
  catch (e) { return 'will not parse'; }
};
const putFile = (p, text) => {
  // Same-folder temp + rename so a crash mid-write cannot leave truncated
  // JSON that jsonFile would then quietly replace with the empty fallback
  // (bans, linked accounts, inbox, and the rest of putJson callers), or a
  // moderation.log cut short by its keeping time (#2353). text is the body,
  // or a function that makes it, so a body that will not stringify is a
  // failed write like any other.
  // A temp file that will not go is said, by its name and the error code
  // (#2736): it holds a whole copy of the file, and a folder full of them is
  // otherwise found by somebody wondering where the disk went. One that was
  // never made is not there to go, and is tested for.
  // A held file that is there and will not read is never written over
  // (#2180, heldNow says it on the log): the write it would be is the empty
  // fallback plus one row, which is every other row gone.
  // Any failure is said and refused. A failed rename (#5890) used to be copied
  // over the file in place, on Windows where a rename onto a file another
  // program holds open fails, which is the write cut short all this is here
  // to stop.
  if (heldShape(p) && heldNow(p).broken) return false;
  try {
    writeWhole(p, typeof text === 'function' ? text() : String(text));
    return true;
  } catch (e) {
    const failure = (e && (e.code || e.name)) || 'unknown';
    const putting = e && e.step === 'rename';
    console.error('[thornswood-docs] could not ' + (putting ? 'put ' : 'write ') + path.basename(p) +
      (putting ? ' in place' : '') + ' (' + failure + '), so it was not saved');
    return false;
  }
};
const docPath = (n) => Object.prototype.hasOwnProperty.call(DOCS, n)
  ? path.join(DATA, n + '.md') : null;

function readDoc(n) {
  const p = docPath(n);
  if (!p) return null;
  try { return fs.readFileSync(p, 'utf8'); } catch (e) { return ''; }
}

/* Which copy of a page this is (#4418): the hub is sent it with the page, and
   sends it back with a save, so a save made from a copy somebody has saved
   over since is refused rather than written over theirs. */
function docVersion(text) {
  return crypto.createHash('sha256').update(String(text == null ? '' : text), 'utf8').digest('hex');
}

function writeDoc(n, text) {
  const p = docPath(n);
  if (!p) return false;
  try {
    // The page is still saved when its .bak cannot be made, and that is said
    // (#2736), so the undo that is not there is not found out when it is
    // needed.
    // Both written whole (#5890): the page used to be written in place, so
    // a crash part way through left it cut short, and the .bak was copied
    // over in place the same way.
    if (fs.existsSync(p)) {
      try { writeWhole(p + '.bak', fs.readFileSync(p)); }
      catch (e) { console.error('[thornswood-docs] could not keep ' + path.basename(p) + '.bak before saving it (' + (e.code || e.message) + ')'); }
    }
    writeWhole(p, String(text));
    return true;
  } catch (e) {
    console.error('[thornswood-docs] could not save ' + path.basename(p) + ' (' + (e.code || e.message) + ')');
    return false;
  }
}

// The hub's boards, their file and their save (#2188) went in #4359: the
// known issues are written from the issue board (#3140), and nothing on the
// hub edits a board.
// The bot's lists (#3140), or null when there is no file yet or it will not
// read (jsonFile says which).
const readLists = () => jsonFile(LISTS, null);

const RESULTS = path.join(DATA, 'results.json');
const INBOX   = path.join(FOR_BOT, 'inbox.json');
const PRAYERS = path.join(FOR_BOT, 'prayers.json');

// ==== thornswood rules accepted ====
/* Who accepted the rules, by Discord id (#428). Before this nobody ever did:
   somebody could join for the invite, be let in and press Play having agreed
   to nothing. The alpha application in the Discord asks, the bot sends the
   answer with the ticket, and it is kept here rather than only in the inbox,
   because the inbox is trimmed and this record should not be.

   One row per Discord id: the latest answer, its time and their words, and
   the time of their first yes, which a later answer never moves. A file that
   is there and cannot be read is never written over, so a bad read cannot
   throw everybody else's answers away. */
const RULES_OK = path.join(DATA, 'rules-accepted.json');

function noteRules(file, discordId, rules, by, now) {
  const id = String(discordId || '').replace(/[^0-9]/g, '').slice(0, 20);
  if (!id || !rules || typeof rules !== 'object') return false;
  let book = {};
  if (fs.existsSync(file)) {
    try { book = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, '')); }
    catch (e) { return false; }
    if (!book || typeof book !== 'object' || Array.isArray(book)) return false;
  }
  const had = (book[id] && typeof book[id] === 'object') ? book[id] : {};
  const yes = rules.yes === true;
  book[id] = {
    yes: yes,
    at: now,
    said: String(rules.said || '').slice(0, 200),
    by: String(by || '').slice(0, 60),
    firstYes: had.firstYes || (yes ? now : null)
  };
  return putJson(file, book);
}
// ==== end thornswood rules accepted ====

Object.assign(module.exports, { INBOX, PRAYERS, jsonFile, putFile, putJson,
  readLists, RESULTS, RULES_OK });

// From modules loaded after this one, taken once this one is whole, so a
// module that needs this one back finds all of it.
const { heldNow, heldShape } = require('./staff');
