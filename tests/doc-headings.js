'use strict';
/*
  doc-headings.js

  The rule every Markdown page here is held to (#4336): no more than GAP
  lines without a heading, and past LONG lines a ## Contents before its first
  section that links every ## heading. tests/test-4336-long-docs-contents.js
  holds the pages people write to it, and tests/test-6103-built-contents.js
  the ones a content builder writes.

    const H = require('./doc-headings.js');
    H.builtPages(root)            what the content builders write in docs/
    H.isBuilt(list, page)         whether a page, or a folder, is one of those
    H.pages(root, skip)           the pages of docs/ and of the top folder
    H.checkPage(page, text, yes)  one page's checks, through yes(what, ok)

  It names no file or folder the content build writes, for a harness that
  requires this counts as reading what is named here (staleChecks in
  scripts/dev/Affected-Harnesses.js).
*/
const fs = require('fs');
const path = require('path');
const LONG = 300;
const GAP = 150;

function builtPages(root) {
  const chain = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'mods', 'content-tables.json'), 'utf8'));
  const built = [];
  for (const s of chain.steps || []) {
    for (const w of (s.writes || []).concat(s.writesOffChain || [])) { if (/^docs\//.test(w)) { built.push(w.replace(/\/$/, '')); } }
  }
  return [...new Set(built)].sort();
}
const isBuilt = (built, r) => built.some((w) => r === w || r.startsWith(w + '/'));

// Every page under docs/ and at the top of the repository, sorted, as paths
// from the root. What skip(page or folder) says yes to is never opened, and
// such a folder is not listed either.
function pages(root, skip) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const r = dir + '/' + e.name;
      if (e.name.startsWith('.') || e.name === 'node_modules' || skip(r)) { continue; }
      if (e.isDirectory()) { walk(r); } else if (/\.md$/i.test(e.name)) { out.push(r); }
    }
  };
  walk('docs');
  return out.concat(fs.readdirSync(root).filter((f) => /\.md$/i.test(f) && !skip(f))).sort();
}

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

function headings(lines) {
  const out = [];
  let fence = false;
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (fence) { return; }
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (m) { out.push({ level: m[1].length, text: m[2], line: i }); }
  });
  return out;
}

function checkPage(r, text, yes) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const hs = headings(lines);
  const stops = [0].concat(hs.map((h) => h.line)).concat([lines.length]);
  let gap = 0, at = 0;
  for (let i = 1; i < stops.length; i++) {
    if (stops[i] - stops[i - 1] > gap) { gap = stops[i] - stops[i - 1]; at = stops[i - 1] + 1; }
  }
  yes(r + ': no stretch over ' + GAP + ' lines without a heading (longest ' + gap + ', from line ' + at + ')', gap <= GAP);
  if (lines.length <= LONG) { return; }
  const seen = new Map();
  const all = hs.map((h) => Object.assign({ anchor: anchorOf(h.text, seen) }, h));
  const want = all.filter((h) => h.level === 2 && !/^contents$/i.test(h.text));
  const c = hs.find((h) => h.level === 2 && /^contents$/i.test(h.text));
  const next = c ? (hs.find((h) => h.line > c.line && h.level <= 2) || { line: lines.length }).line : 0;
  const list = c ? lines.slice(c.line + 1, next).join('\n') : '';
  const missing = want.filter((h) => list.indexOf('](#' + h.anchor + ')') < 0);
  const firstSection = want.length ? want[0].line : lines.length;
  const ok1 = !!c && c.line < firstSection;
  const ok2 = !!c && missing.length === 0;
  yes(r + ' (' + lines.length + ' lines) has a ## Contents before its first section', ok1);
  yes(r + ': its Contents links every ## heading' + (missing.length ? ', missing ' + missing.map((h) => '[' + h.text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') + '](#' + h.anchor + ')').join(' ; ') : ''), ok2);
}

module.exports = { LONG, GAP, builtPages, isBuilt, pages, checkPage };
