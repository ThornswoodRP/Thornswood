// DocSections.js
//
// The layout every content builder gives a page it writes (#6103): a long
// table or list is split under its own ### headings, so no stretch of the
// page runs past GAP lines without one, and a page over LONG lines opens
// with a ## Contents that links every ## heading. tests/test-4336-long-docs-contents.js
// holds the hand-written docs and the built ones to the same two numbers.
//
// scripts/dev/doc_sections.py is the same layout for the Python builders;
// tests/test-6103-built-contents.js holds the two to the same output.
//
//   const { layout } = require('./DocSections.js');
//   fs.writeFileSync(file, layout(md), 'utf8');
'use strict';

const LONG = 300;   // a page over this many lines has a ## Contents
const GAP = 150;    // no stretch longer than this without a heading
const CHUNK = 120;  // rows under one ### heading, so a part stays under GAP

// GitHub's anchor for a heading: lower case, punctuation but - and _ gone,
// each space a hyphen; a repeated one gets -1, -2.
function anchorOf(text, seen) {
  const a = text.trim().toLowerCase()
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/ /g, '-');
  const n = seen.get(a) || 0;
  seen.set(a, n + 1);
  return n ? a + '-' + n : a;
}

// What a row is called in a part's heading: a table row's first cell, a list
// item's text up to its first " (".
function nameOf(line) {
  if (/^\|/.test(line)) { return line.replace(/^\|\s*/, '').split('|')[0].trim().replace(/`/g, ''); }
  return line.replace(/^- /, '').split(' (')[0].trim().replace(/`/g, '');
}

// "first to last"; a part whose rows all have one name (the open ground of
// one worldspace, say) is that name and which part it is.
function partTitle(rows, at, parts) {
  const first = nameOf(rows[0]);
  const last = nameOf(rows[rows.length - 1]);
  return first === last ? first + ', part ' + at + ' of ' + parts : first + ' to ' + last;
}

// Splits every table with more than CHUNK rows, and every list with more
// than CHUNK items, into parts of at most CHUNK, each under a heading one
// level below the one it sits under (### under a ##), that names its first
// and last row. A table part repeats the table's head.
function split(lines) {
  const out = [];
  let i = 0;
  let fence = false;
  let level = 2;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; out.push(l); i++; continue; }
    if (fence) { out.push(l); i++; continue; }
    const h = /^(#{1,6})\s/.exec(l);
    if (h) { level = h[1].length; }
    const table = /^\|/.test(l) && i + 1 < lines.length && /^\|\s*:?-{3}/.test(lines[i + 1]);
    const list = /^- /.test(l);
    if (!table && !list) { out.push(l); i++; continue; }
    const head = table ? [lines[i], lines[i + 1]] : [];
    let j = table ? i + 2 : i;
    const rows = [];
    while (j < lines.length && (table ? /^\|/.test(lines[j]) : /^- /.test(lines[j]))) { rows.push(lines[j]); j++; }
    if (rows.length <= CHUNK) {
      head.concat(rows).forEach(function (r) { out.push(r); });
      i = j;
      continue;
    }
    const parts = Math.ceil(rows.length / CHUNK);
    const size = Math.ceil(rows.length / parts);
    for (let k = 0; k < rows.length; k += size) {
      const part = rows.slice(k, k + size);
      if (out.length && out[out.length - 1] !== '') { out.push(''); }
      out.push('#'.repeat(Math.min(Math.max(level + 1, 3), 6)) + ' ' + partTitle(part, k / size + 1, parts));
      out.push('');
      head.concat(part).forEach(function (r) { out.push(r); });
      if (k + size < rows.length) { out.push(''); }
    }
    i = j;
  }
  return out;
}

// The ## Contents, before the first ## heading, when the page runs past LONG.
function contents(lines) {
  const hs = [];
  let fence = false;
  lines.forEach(function (l, i) {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (fence) { return; }
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (m) { hs.push({ level: m[1].length, text: m[2], line: i }); }
  });
  if (hs.some(function (h) { return h.level === 2 && /^contents$/i.test(h.text); })) { return lines; }
  const seen = new Map();
  const two = [];
  hs.forEach(function (h) {
    const a = anchorOf(h.text, seen);
    if (h.level === 2) { two.push('- [' + h.text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') + '](#' + a + ')'); }
  });
  if (!two.length) { return lines; }
  const block = ['## Contents', ''].concat(two).concat(['']);
  if (lines.length + block.length <= LONG) { return lines; }
  const at = hs.find(function (h) { return h.level === 2; }).line;
  return lines.slice(0, at).concat(block).concat(lines.slice(at));
}

// The page as a builder writes it. Its own line endings are kept as LF.
function layout(md) {
  const end = /\n$/.test(md);
  const lines = md.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  return contents(split(lines)).join('\n') + (end ? '\n' : '');
}

module.exports = { LONG, GAP, CHUNK, anchorOf, layout };
