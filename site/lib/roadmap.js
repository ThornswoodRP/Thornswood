/*
  THE ROADMAP: THE TEAM'S OWN LIST, IN TWO PARTS (Patrick, 23 Dec 2026, #10150).

  What is worked on now and what comes later, in the order the work is
  planned. Until then the bot built the page from labels and comments on
  GitHub issues (#3140); nothing on it comes from GitHub now.

  It is changed in two places, as Patrick answered ("Both"):
    data/site/roadmap.md   the team, in the repository. It goes up with a
                           release, like every other written page.
    data/roadmap.json      an admin, on the hub's Roadmap page, at once.

  THE PAGE SHOWS THE NEWER OF THE TWO. A save on the hub keeps the hash of the
  roadmap.md it was made over. While that is still the file that is here, the
  hub's list is the page; once a release brings another roadmap.md, that one
  is. So whoever edits the file starts from the list the page shows, which
  /api/page/roadmap hands out in the file's own shape, and what an admin
  changed is not lost.
*/

'use strict';

// Its functions, given before it loads any other module, so a module that
// needs this one back finds them (a function is there from the top of its
// file).
module.exports = { checkRoadmap, readRoadmap, roadmapMarkdown, roadmapNow, roadmapVersion, saveRoadmap };

const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');
const { DATA } = require('./base');

const PAGE = path.join(DATA, 'site', 'roadmap.md');
const HUB = path.join(DATA, 'roadmap.json');
// The two parts, as the page heads them.
const PARTS = [['now', 'Working on now'], ['later', 'Later']];
const NAME_ROOM = 80, KIND_ROOM = 60, TEXT_ROOM = 300, ROWS_ROOM = 60;

const hash = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const oneLine = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();

/* The list out of roadmap.md: under each part's heading, a numbered line an
   item: its name in bold, the kind of work it is in italics (rework, bug
   fixes), and any words about it. */
function readRoadmap(md) {
  const list = { now: [], later: [] };
  let into = null;
  for (const line of String(md).split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    if (h) { const part = PARTS.find((p) => p[1] === h[1]); into = part ? list[part[0]] : null; continue; }
    const row = /^\d+\.\s+\*\*(.+?)\*\*(?:\s+\*([^*]+)\*)?\s*(.*)$/.exec(line);
    if (row && into) into.push({ name: oneLine(row[1]), kind: oneLine(row[2]), text: oneLine(row[3]) });
  }
  return list;
}
function roadmapMarkdown(list) {
  return '# Roadmap\n' + PARTS.map((p) => '\n## ' + p[1] + '\n\n' +
    list[p[0]].map((r) => '1. **' + r.name + '**' + (r.kind ? ' *' + r.kind + '*' : '') + (r.text ? ' ' + r.text : '') + '\n').join('')).join('');
}
// Which list this is: a save names the one it was made from.
function roadmapVersion(list) { return hash(roadmapMarkdown(list)); }

/* The list the page shows, or null when there is no roadmap.md to read. */
function roadmapNow() {
  let md;
  try { md = fs.readFileSync(PAGE, 'utf8'); }
  catch (e) { console.error('[thornswood-docs] could not read data/site/roadmap.md: ' + ((e && e.code) || 'unknown')); return null; }
  const hub = jsonFile(HUB, null);
  return hub && hub.over === hash(md) && !checkRoadmap(hub).why ? checkRoadmap(hub).list : readRoadmap(md);
}

/* A list as it was sent, made plain: { list }, or { why } in words. */
function checkRoadmap(sent) {
  const list = { now: [], later: [] }, seen = new Set();
  for (const [key, title] of PARTS) {
    const rows = sent && sent[key];
    if (!Array.isArray(rows)) return { why: 'The list has no part named ' + title + '.' };
    if (rows.length > ROWS_ROOM) return { why: title + ' holds ' + ROWS_ROOM + ' at most.' };
    for (const r of rows) {
      const name = oneLine(r && r.name), kind = oneLine(r && r.kind), text = oneLine(r && r.text);
      if (!name) return { why: 'Every item needs a name.' };
      if (name.length > NAME_ROOM) return { why: 'A name is ' + NAME_ROOM + ' characters at most.' };
      if (kind.length > KIND_ROOM) return { why: 'A kind of work is ' + KIND_ROOM + ' characters at most.' };
      if (text.length > TEXT_ROOM) return { why: 'Details are ' + TEXT_ROOM + ' characters at most.' };
      if ((name + kind + text).includes('*')) return { why: 'An item cannot have * in it.' };
      if (seen.has(name.toLowerCase())) return { why: name + ' is on the list already.' };
      seen.add(name.toLowerCase());
      list[key].push({ name, kind, text });
    }
  }
  return { list };
}
/* Keeps an admin's list over the roadmap.md that is here now. */
function saveRoadmap(list, now) {
  let md;
  try { md = fs.readFileSync(PAGE, 'utf8'); }
  catch (e) { console.error('[thornswood-docs] could not read data/site/roadmap.md: ' + ((e && e.code) || 'unknown')); return false; }
  return putJson(HUB, { over: hash(md), at: now, now: list.now, later: list.later });
}

// From a module loaded after this one, taken once this one is whole.
const { jsonFile, putJson } = require('./store');
