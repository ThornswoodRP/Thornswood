/*
  The downloads folder: the files listed for download, and the installer
  from its GitHub Release. And the Downloads page itself, which the site
  sends whole (#4330): the age gate, or the steps and the download buttons
  when the browser has already given its age statement.
*/

'use strict';

// Its functions, given before it loads any other module, so a module that
// needs this one back finds them (a function is there from the top of its
// file).
module.exports = { ageGateBody, ageStated, downloadServed, downloadsBody,
  downloadsFacts, listFiles };

const fs     = require('fs');
const path   = require('path');
const { FILES } = require('./base');
const { cfg } = require('./config');
const { escAttr, pageMarkdown } = require('./pages');
const { jsonFile } = require('./store');
const { newestSetup, serverRevision } = require('./feed');
const { NEWS } = require('./news');
const { publicJson } = require('./limits');
const { needTable } = require('./written');

// ------------------------------------------------------------- downloads --
// The old installer's names: the setup program and its payload zip, stamped or
// not, as Publish-Installer put them in the downloads folder until #4824. The
// setup program comes from a GitHub Release now (newestSetup), so a copy left
// in the folder is never served or listed, whatever files.json still says.
function oldInstaller(name) {
  return /^Thornswood(?:-Dev)?-Setup(?:-\d{8}-\d{4})?\.(?:exe|zip)$/i.test(name);
}

// What /file/ serves from the downloads folder, which is also all the
// Downloads list may show from it (#3798). files.json is the list of what is
// published, so a name is served only when it is listed there and not hidden.
// files.json itself is served too. Anything else in the folder is not
// published, and answers 404. Until this the route served whatever sat in the
// folder, and a read only diagnostic put there by hand on the box (a script
// naming a staff member and the game server's address) went to anyone who
// asked for it by name, while the Downloads page only hid it.
function downloadServed(name, meta) {
  if (name === 'files.json') return true;
  if (oldInstaller(name)) return false;
  const m = Object.prototype.hasOwnProperty.call(meta, name) ? meta[name] : null;
  if (!m || typeof m !== 'object') return false;
  return !m.hidden;
}

function listFiles() {
  const meta = jsonFile(path.join(FILES, 'files.json'), {});
  const out = [];
  let names = [];
  // No downloads folder is no downloads. One that is there and cannot be
  // listed is said (#2736), since the page then offers nothing and the log
  // is the only place that says it is the folder and not the build.
  if (fs.existsSync(FILES)) {
    try { names = fs.readdirSync(FILES); }
    catch (e) { console.error('[thornswood-docs] could not list the downloads in ' + FILES + ' (' + (e.code || e.message) + ')'); }
  }
  for (const name of names) {
    // Only what /file/ serves, so the page never offers a name that answers
    // 404, and nothing files.json does not publish is listed at all.
    if (name === 'files.json' || !downloadServed(name, meta)) continue;
    let st;
    try { st = fs.statSync(path.join(FILES, name)); } catch (e) { continue; }
    if (!st.isFile()) continue;
    const m = meta[name];
    // A file's SHA-256, when files.json gives one, so the Downloads page can
    // print it beside the size and date (To Do entry 176). Only a well formed
    // hash goes out, in lower case because Get-FileHash writes upper and the
    // page builds an address from it.
    const sha256 = String(m.sha256 || '').toLowerCase();
    const hash = /^[0-9a-f]{64}$/.test(sha256) ? sha256 : '';
    out.push({ name, size: st.size, at: st.mtimeMs, hidden: !!m.hidden,
      label: m.label || name, version: m.version || '', note: m.note || '',
      sha256: hash, publisher: typeof m.publisher === 'string' ? m.publisher.trim() : '' });
  }
  // The installer: main's setup program, from its GitHub Release (#4824),
  // with the sha256 GitHub measured on it. Who signed it is not on the
  // Release, so the page names nobody rather than a name nothing checked
  // (#5275). Dev's is not listed: it is for staff, at /file/ by its name.
  // The button goes to /file/<name>, which sends the browser on to the file
  // where GitHub keeps it (Patrick, 8 Nov 2026: "linking the downloads page
  // to the files on GitHub"). Until 9 Nov it went to the Release's github.com
  // download address, which GitHub stopped answering that day for anybody
  // not signed in, while its API kept answering (#5608).
  const setup = newestSetup('main');
  if (setup) {
    out.push({ name: setup.name, size: setup.size, at: setup.at, hidden: false,
      label: setup.name, version: setup.tag, note: '', sha256: setup.sha256, publisher: '' });
  }
  out.sort((a, b) => b.at - a.at);
  return out;
}

/*
  THE DOWNLOADS PAGE IS SENT WHOLE (#4330). Until this the site sent a short
  stand-in body, and the page's script swapped all of it a moment later: for
  the age gate, or for the steps it built once /api/public answered. Every
  visit to /downloads jumped. Now the site writes the right body into the
  page as it sends it, and the script has nothing to swap.

  Which body is the age statement's cookie, read by the same rule home.js's
  ageCookie() reads it: tw-age-18 holding the gate's policy number. The
  cookie's day is the browser's to keep, so a cookie it still sends is in
  date. The gate's rules and its words are home.js's (#2192); AGE_POLICY here
  is the same number, and site\tests\test-age-gate.js holds the two equal,
  and the gate's words below to the ones home.js shows on /join.

  A browser that keeps the statement only in localStorage (one that refuses
  the cookie) gets the gate here, because the site cannot see localStorage;
  its script asks /api/downloads for the page instead.
*/
const AGE_COOKIE = 'tw-age-18';
const AGE_POLICY = 1;
function ageStated(req) {
  return new RegExp('(?:^|;\\s*)' + AGE_COOKIE + '=' + AGE_POLICY + '(?:;|$)')
    .test(String((req && req.headers && req.headers.cookie) || ''));
}

function ageGateBody() {
  return '<div class="age-gate" id="ageGate">' +
    '<h1>Eighteen and over</h1>' +
    '<span class="dim">Thornswood is an adult roleplay server. It contains sexual content between adult characters, ' +
    'violence, and language that is not written for children.</span>' +
    '<div class="row"><button class="btn first" type="button" id="ageYes">I am eighteen or older</button>' +
    '<a class="btn" href="/">Leave</a></div>' +
    '<span class="faint"><a href="/rules">Rules</a> &middot; <a href="/terms">Terms</a></span></div>';
}

// What the page is drawn from: the same values /api/public hands out, so the
// page and the API cannot say two different things.
function downloadsFacts() {
  const feed = publicJson(NEWS, { news: [] });
  // The revision the link opens, the one the server was built against
  // (#4115): from the signed record of the Release main runs (#5767), not the
  // feed, which only a Ship writes. The feed still names the collection.
  // Until that revision is known there is no link: the collection's own page
  // shows whatever revision is newest on Nexus (#6089).
  const revision = serverRevision('main');
  const base = String(feed.collection || '').replace(/\/revisions\/\d+$/, '');
  return {
    // The one switch (#428).
    open: cfg.open === true,
    invite: cfg.discord.invite || '',
    launcher: feed.launcher || '',
    need: needTable(pageMarkdown('join') || '', true),
    collection: base && revision > 0 ? base + '/revisions/' + revision : '',
    collectionRevision: revision,
    files: listFiles()
  };
}

/* The page's body out of downloadsFacts(): six steps, each a line and its
   buttons. How to join is the same six with every word of them. */
function downloadsBody(d) {
  const esc = escAttr;
  const files = d.files || [];

  // The stamp under the download button, read the way a clock is read.
  //
  // A file in the downloads folder may carry a 24 hour time, which is shown
  // to people, not to a machine. Anything that is not a plain date and time
  // is left exactly as it is: the installer's is the tag of the Release it
  // is on (build-20261101.7 and the like), which says which build it is.
  function clock(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(v || ''));
    if (!m) return v;
    let h = parseInt(m[4], 10);
    const half = h < 12 ? 'AM' : 'PM';
    h = h % 12; if (h === 0) { h = 12; }
    return parseInt(m[2], 10) + '-' + parseInt(m[3], 10) + '-' + m[1] +
           ' ' + h + ':' + m[5] + ' ' + half;
  }
  function human(b) {
    if (!b) return '';
    if (b >= 1073741824) return (b / 1073741824).toFixed(1) + ' GB';
    if (b >= 1048576)    return Math.round(b / 1048576) + ' MB';
    return Math.max(1, Math.round(b / 1024)) + ' KB';
  }
  // The installer's SHA-256, under the size and date, as GitHub measured it
  // on the Release. A file with none shows nothing rather than a link to
  // nothing.
  function hash(f) {
    return f && /^[0-9a-f]{64}$/.test(f.sha256 || '') ? f.sha256 : '';
  }
  function sum(f) {
    const h = hash(f);
    if (!h) return '';
    // The label is held together with white-space:nowrap so the browser cannot
    // soft-break it at the ASCII hyphen (SHA- / 256). The non-breaking space
    // keeps the whole label on the same line as the hash's start, and the hash
    // wraps within itself if the column is narrow.
    return '<div class="sum"><span class="nowrap">SHA-256</span>&nbsp;' +
           '<span class="wrap-anywhere">' + h + '</span></div>';
  }
  // hidden is a file on the site for something other than people, never on
  // this page.
  function pick(ext) {
    for (let i = 0; i < files.length; i++) {
      if (files[i].hidden) continue;
      if ((files[i].name || '').toLowerCase().slice(-ext.length) === ext) return files[i];
    }
    return null;
  }
  // The installer is Velopack's setup program from a GitHub Release, the
  // launcher's package inside it (#4824): one file, nothing beside it.
  const exe = pick('.exe');

  const open = d.open === true;
  // Where the button goes: /file/<name>, which sends the installer on from
  // where GitHub keeps it (#5608), and any other file from the site itself.
  const fileHref = (f) => '/file/' + encodeURIComponent(f.name);
  const away = ' target="_blank" rel="noopener"';
  const button = (href, words, first) => '<a class="btn' + (first ? ' first' : '') + '" href="' + esc(href) + '"' +
    (/^https?:/.test(href) ? away : '') + '>' + words + '</a>';
  const row = (inside) => '<div class="row">' + inside + '</div>';
  let n = 0;
  const step = (title, inside) => '<div class="step"><span class="n">' + (++n) + '</span><div><h3>' + title + '</h3>' +
    (inside || '') + '</div></div>';

  /* "Published by" names who Windows names (#5275, Patrick's answer A on
     q-installer-publisher), when the entry says so. An entry with no
     publisher names nobody, which the Release's installer is until the site
     can say who signed it. */
  const about = exe ? ['Windows', 'mods not included',
    exe.publisher ? 'Published by ' + esc(exe.publisher) : '', esc(human(exe.size)),
    exe.version ? esc(clock(exe.version)) : ''].filter(Boolean).join(' &middot; ') : '';

  let out = '<h1>Download</h1>';
  if (d.launcher) out += '<p>Launcher <b>' + esc(d.launcher) + '</b> is current.</p>';
  out += d.need || '';
  // The one switch (#428): joining is applying in the alpha, and only being
  // in the Discord once it is open.
  out += '<h2>' + (open ? 'Join the Discord, then five steps' : 'Apply in Discord, then five steps') + '</h2><div class="steps">';
  out += step(open ? 'Come into the Discord' : 'Come into the Discord and apply', d.invite
    ? row(button(d.invite, 'Open the Discord', true) + '<span class="faint">The invite never expires.</span>') : '');
  // The source is reachable from where the files are handed over (entry 170
  // on the To Do List): the SkyMP files in the installer are free software,
  // and the credits page says where each one's source is.
  out += step('Take the installer', exe
    ? row(button(fileHref(exe), esc(exe.name), true) + '<span class="faint">' + about + '</span>') + sum(exe) +
      '<div class="sum"><a href="/credits#source">Source code</a></div>'
    : '<div class="dim">The installer is not published yet.</div>');
  // The launcher's own order (launcher/app/InstallSteps.cs, #6102): the
  // collection's card waits until Skyrim is on the server's build, so
  // Downgrade is a step of its own before it (#4496).
  out += step('Downgrade, if your Skyrim is on another build', '<div class="dim">Server build 1.6.1170</div>');
  /* The link opens the revision the server was built against, not the
     collection's page, which Nexus always shows at its newest (#4115): a
     newer revision than the server's keeps Play shut. It is for a first
     install only: a collection that comes in by a Nexus link is installed
     beside the one already there, and only Vortex's own Update replaces it
     (#5546). */
  out += step('Install the collection in Vortex', row(
    (d.collection ? button(d.collection,
      'The collection on Nexus, revision ' + esc(String(d.collectionRevision)), true) : '') +
    button('https://www.nexusmods.com/site/mods/1', 'Vortex')) +
    (d.collection ? '<div class="faint">First install only' +
      ', revision ' + esc(String(d.collectionRevision)) + ' and not a newer one' +
      '. Already have it: Vortex, Collections, Update.</div>' : ''));
  out += step('Connect your Discord in the launcher') + step('Press Play') + '</div>' +
    row(button('/join', 'The long version') + button('/help', 'Help'));
  return out;
}

Object.assign(module.exports, { AGE_COOKIE, AGE_POLICY });
