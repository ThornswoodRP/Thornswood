/*
  How a written page is laid out (#9206): each section folded under its own
  heading, the rules as two numbered lists, the professions as tables, and
  Known issues as rows with the server each one is on.

  THE WORDS ARE NOT TOUCHED. The pages are markdown in data/site, the
  installer keeps the SHA-256 of the wording somebody accepted, and all this
  does is put the rendered page's own pieces into folds and tables. Every
  sentence of the file is on the page, whether its fold is open or not, so a
  search engine, a screen reader and the browser's own find see all of it,
  and nothing here needs the page's script. A page whose shape is not the one
  expected keeps the plain folds, and one with no headings goes out as it was.
*/

'use strict';

// Its functions, given before it loads any other module, so a module that
// needs this one back finds them (a function is there from the top of its
// file).
module.exports = { knownBody, needTable, roadmapBody, writtenBody };

const { escAttr, listText, listTime, pageHtml } = require('./pages');

const tables = (html) => html.replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, '</table></div>');
// A section's own rule at its end says nothing once the sections are folds.
const trimmed = (html) => html.replace(/^(?:\s|<hr\s*\/?>)+|(?:\s|<hr\s*\/?>)+$/g, '');

/* A rendered page in its parts: the h1, what stands before the first
   section, and the sections, each with its heading's words, its body and the
   id of an empty anchor written just above it (world.md's Accord, which the
   footer links to). */
function parts(html, level) {
  const tag = 'h' + level;
  const pieces = html.split(new RegExp('(?=<' + tag + '\\b)', 'g'));
  const intro = new RegExp('^<' + tag + '\\b').test(pieces[0] || '') ? '' : (pieces.shift() || '');
  const out = { intro, sections: [] };
  let id = '';
  const anchor = (body) => body.replace(/<p>\s*<a id="([^"]+)"><\/a>\s*<\/p>\s*$/, (all, name) => { id = name; return ''; });
  out.intro = trimmed(anchor(out.intro.trim()));
  for (const piece of pieces) {
    const m = new RegExp('^<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>([\\s\\S]*)$').exec(piece);
    if (!m) continue;
    const mine = id;
    id = '';
    out.sections.push({ id: mine, title: m[1], body: trimmed(anchor(m[2].trim())) });
  }
  return out;
}

function fold(s, open, level) {
  const h = 'h' + (level || 2);
  return '<details class="q"' + (s.id ? ' id="' + s.id + '"' : '') + (open ? ' open' : '') + '>' +
    '<summary><' + h + '>' + s.title + '</' + h + '></summary>' +
    '<div class="prose">' + tables(s.body) + '</div></details>';
}
const folds = (list, first) => '<div class="folds">' + list.map((s, i) => fold(s, first && i === 0)).join('') + '</div>';
// A heading and everything under it one level up, for a part shown on its own.
const raised = (body) => body.replace(/<(\/?)h([3-6])\b/g, (all, close, n) => '<' + close + 'h' + (Number(n) - 1));
// Shown by home.js, since it does nothing without it.
const find = (id, words) => '<input class="in find" type="search" placeholder="Find" aria-label="' + words +
  '" data-find="' + id + '" hidden>';

/* The rules: two lists side by side, each rule opening on what it means. */
function rulesBody(p) {
  const at = (name) => p.sections.find((s) => s.title === name);
  const age = at('Eighteen and over'), discord = at('In the Discord'), world = at('In the World');
  if (!age || !discord || !world) return null;
  const rows = (list) => '<ol class="rules">' + list.map((r) => '<li><details><summary><h3>' + r.title +
    '</h3></summary><div class="prose">' + r.body + '</div></details></li>').join('') + '</ol>';
  const card = (title, list, rest) => '<section class="card"><h2>' + title + '</h2>' + rows(list) +
    (rest ? fold({ title: 'About these rules', body: rest }, false, 3) : '') + '</section>';

  const said = [];
  const rest = trimmed(discord.body.replace(/<p><strong>\d+\. ([\s\S]*?)<\/strong>\s*([\s\S]*?)<\/p>/g,
    (all, title, body) => { said.push({ title, body: '<p>' + body + '</p>' }); return ''; }));
  const w = parts(world.body, 3);
  const numbered = w.sections.filter((s) => /^\d+\. /.test(s.title))
    .map((s) => ({ title: s.title.replace(/^\d+\. /, ''), body: s.body }));
  if (!said.length || !numbered.length) return null;
  const other = w.sections.filter((s) => !/^\d+\. /.test(s.title))
    .map((s) => ({ id: s.id, title: s.title, body: raised(s.body) }));
  const first = /^<p>([\s\S]*?)<\/p>/.exec(age.body);
  return (first ? '<div class="band"><span>' + first[1] + '</span></div>' : '') +
    '<div class="two">' + card(discord.title, said, rest) + card(world.title, numbered, w.intro) + '</div>' +
    folds([age].concat(p.intro ? [{ title: 'Accepting these rules', body: p.intro }] : [], other)) +
    '<div class="row"><a class="btn" href="/report">Report a problem</a></div>';
}

/* Professions and classes: the three choices, the two tables, and the rest
   of the page folded under what it is about. */
function classesBody(p) {
  const at = (name) => p.sections.find((s) => s.title === name);
  const prof = at('Professions'), cls = at('Classes');
  const TABLE = /<table>[\s\S]*?<\/table>/;
  if (!prof || !cls || !TABLE.test(prof.body) || !TABLE.test(cls.body)) return null;
  const three = [];
  const about = trimmed(p.intro.replace(/<p>(\s*<strong>A [\s\S]*?)<\/p>/, (all, text) => {
    text.replace(/<strong>([^<]*?)\.?<\/strong>\s*([^<]*)/g, (m, name, what) => { three.push([name, what.trim()]); return m; });
    return '';
  }));
  const half = (s, id, words, title) => {
    const table = TABLE.exec(s.body)[0];
    const inner = parts(s.body.replace(TABLE, ''), 3);
    return '<h2>' + s.title + '</h2>' + find(id, words) +
      tables(table.replace('<tbody>', '<tbody id="' + id + '">')) +
      folds((inner.intro ? [{ title, body: inner.intro }] : [])
        .concat(inner.sections.map((x) => ({ id: x.id, title: x.title, body: raised(x.body) })))
        .map((x) => x));
  };
  const other = p.sections.filter((s) => s !== prof && s !== cls);
  return (three.length ? '<div class="tri">' + three.map((t) => '<div class="card"><h2>' + t[0] +
      '</h2><span class="dim">' + t[1] + '</span></div>').join('') + '</div>' : '') +
    half(prof, 'profs', 'Find a profession', 'How the halves work') +
    half(cls, 'classlist', 'Find a class', 'How the classes work') +
    '<h2>Also on this page</h2>' +
    folds((about ? [{ title: 'What replaced levelling', body: about }] : []).concat(other));
}

/* What somebody needs before they start, on How to join and on Download.
   The server's build and how many files a free account clicks through are
   join.md's own, never typed here. first adds what stops a first install:
   How to join says it in its steps, Download nowhere else. */
function needTable(text, first) {
  const build = /(?:\*\*|<strong>)(1\.\d+\.\d+)/.exec(text);
  const files = first && /(\d+)\s+files,\s+from\s+(\d+)\s+mods/.exec(text);
  const rows = [['Skyrim Special Edition', 'On Steam, any build'], build && ['Server build', build[1]],
    ['Anniversary Edition', 'Not required'], ['Vortex', 'With a free Nexus Mods account'],
    ['Mod Organizer', 'Cannot install the collection'],
    first && ['Adult content', 'Turned on in your Nexus Mods settings, or Nexus hides the collection'],
    files && ['On a free Nexus account', 'Slow download pressed once for each of ' + files[1] + ' files']].filter(Boolean);
  return '<h2>What you need</h2><div class="tw"><table><tbody>' +
    rows.map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</tbody></table></div>';
}

/* How to join: what is needed as a table, its long form in a fold, and the
   steps. */
function joinBody(p) {
  const need = p.sections[0];
  if (!need || need.title !== 'What you need') return null;
  return needTable(need.body) +
    folds([{ title: 'What you need, in full', body: need.body }]) +
    '<h2>Steps</h2>' + folds(p.sections.slice(1), true);
}

// What the words above a page's first section are about, as that fold's name.
const INTRO = { '/world': 'The setting' };

/* A written page's body, from its rendered markdown with one h1
   (singlePageHeading in public.js). */
function writtenBody(route, html) {
  const h1 = /^\s*<h1\b[^>]*>[\s\S]*?<\/h1>/.exec(html);
  if (!h1) return html;
  const p = parts(html.slice(h1[0].length), 2);
  if (!p.sections.length) return html;
  let changed = '';
  p.intro = trimmed(p.intro.replace(/<p>\s*(Last changed: [^<]*?)\.?\s*<\/p>/, (all, words) => { changed = words; return ''; }));
  const own = route === '/rules' ? rulesBody(p) : route === '/classes' ? classesBody(p)
    : route === '/join' ? joinBody(p) : null;
  let body = h1[0].trim() + (changed ? '<p class="dim">' + changed + '</p>' : '');
  if (own) return body + own;
  if (route === '/help') return body + find('helpq', 'Find in Help') +
    folds((p.intro ? [{ title: 'About this page', body: p.intro }] : []).concat(p.sections))
      .replace('<div class="folds">', '<div class="folds" id="helpq">');
  // Every licence the launcher ships under is one fold of its own, inside
  // the section that says whose they are.
  const whose = route === '/credits' && p.sections.find((s) => /^What else Thornswood hands you/.test(s.title));
  if (whose) {
    const licence = (s) => /\b(?:licence|terms)$/i.test(s.title);
    whose.body += folds(p.sections.filter(licence));
    p.sections = p.sections.filter((s) => !licence(s));
  }
  const source = route === '/credits' && p.sections.find((s) => s.id === 'source');
  const repo = source && /href="(https:\/\/github\.com\/[^"]+)"/.exec(source.body);
  return body + folds((p.intro ? [{ title: INTRO[route] || 'About this page', body: p.intro }] : []).concat(p.sections), true) +
    (repo ? '<div class="row"><a class="btn" href="' + repo[1] + '" target="_blank" rel="noopener">Source code</a></div>' : '');
}

/* Known issues, from the bot's lists.json (THE KNOWN ISSUES PAGE AND THE
   ROADMAP, pages.js says what is in it): a row an issue, with the servers it
   is on, opening on what is known about it. */
function knownBody(lists) {
  const at = listTime(lists && lists.at);
  const known = lists && Array.isArray(lists.known) ? lists.known : null;
  const top = '<h1>Known issues</h1>';
  if (!known || !at) return top + '<p>The list could not be read from the issue board just now.</p>';
  const rows = known.filter((k) => k && listText(k.title)).map((k) => {
    const where = (Array.isArray(k.where) ? k.where : []).filter((w) => w === 'Main' || w === 'Dev');
    const line = '<h2>' + escAttr(listText(k.title).replace(/\s*\n\s*/g, ' ')) + '</h2>' +
      where.map((w) => '<span class="tag">' + w + '</span>').join('');
    const text = listText(k.text);
    return '<div class="issue" data-where="' + where.join(' ') + '">' + (text
      ? '<details><summary>' + line + '</summary><div class="prose">' + pageHtml(text) + '</div></details>'
      : '<div class="line">' + line + '</div>') + '</div>';
  });
  return top + '<div class="row" data-scripted hidden><label class="lbl" for="kserver">Server</label>' +
    '<select class="in" id="kserver"><option value="">All</option><option>Main</option><option>Dev</option></select></div>' +
    '<div id="kl">' + (rows.join('') || '<p>Nothing is listed right now.</p>') +
    '<p class="dim" id="knone" hidden>None</p></div>' +
    '<p class="faint">Read from the issue board ' + escAttr(at) + '.</p>';
}

/* The roadmap, a lane at a time, in the bot's order and none left out by
   name (#2560), out of roadmapBoard() in pages.js. home.js draws the same
   from /api/roadmap when the board changes under an open page. */
function roadmapBody(board) {
  let out = '<h1>Roadmap</h1>', count = 0;
  for (const lane of (board.sections || [])) {
    const cols = lane.columns || [], rows = lane.rows || [];
    if (!rows.length) continue;
    out += '<section class="lane"><h2>' + escAttr(lane.name || '') + '</h2><div class="rows">' + rows.map((r) => {
      const words = cols.map((c) => (r.cells || {})[c.id]);
      const rest = words.slice(1).filter(Boolean).join(' · ');
      count++;
      return '<div class="r"><b>' + escAttr(words[0] || '') + '</b>' + (rest ? '<span>' + escAttr(rest) + '</span>' : '') + '</div>';
    }).join('') + '</div></section>';
  }
  if (board.unread) out += '<p>The roadmap could not be read from the issue board just now. Try again in a few minutes.</p>';
  else if (!count) out += '<p>No upcoming work is listed here yet. See <a href="/known">known issues</a> for current limits.</p>';
  return out + (board.at ? '<p class="faint">Read from the issue board ' + escAttr(board.at) + '.</p>' : '');
}
