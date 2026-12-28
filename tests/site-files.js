'use strict';
/*
  site-files.js: the site's program as the harnesses read and copy it (#5357).

  The site was one file, site\server.js. Now server.js is the start, and the
  site is the modules in site\lib, one per area, which server.js names in the
  order it loads them. A harness that lifts a function or a block out of the
  site by text reads source(): every module in that order and then
  server.js, the order the code had in the one file, so it finds the code
  in whichever module holds it. Its lines end in a bare line feed whatever
  the checkout, so a harness reads the same text on Windows, where git may
  hand the files out with CRLF, as on Linux.
  One that runs a real copy of the site in a scratch folder puts every file
  there with copy().

    const siteFiles = require('./site-files');
    siteFiles.source()                  the whole program as one text
    siteFiles.page('home.js')           a file of site\public as text, its lines
                                        ending in a bare line feed too, for a
                                        harness that lifts code out of a page
                                        script by its lines
    siteFiles.files()                   ['server.js', 'lib/base.js', ...]
    siteFiles.copy(dir)                 server.js and lib\ into dir
    siteFiles.copy(dir, other, patch)   another copy's server.js (and its
                                        lib\ when it has one), each file's
                                        text through patch(text, rel)
    siteFiles.listening(child)          a copy started on port 0: resolves
                                        with { port, out } once it has said
                                        the port the system gave it, and
                                        rejects, with what it printed, if
                                        it stops first
    siteFiles.saying(child, test, what) a copy started: resolves with what it
                                        printed once test(that) is true, and
                                        rejects if it stops first
    siteFiles.saidPort(text)            that port from what a copy printed,
                                        0 while it has not said it

  A copy a harness runs is started with THORNSWOOD_DOCS_PORT=0 and asked
  nothing until it has said its port (#6136). A port the harness takes from
  the system and lets go can be taken by somebody else before the copy
  listens on it: on the Linux gate a copy exited with EADDRINUSE on the port
  freePort() had just closed, with four to six harnesses running at once.

  listening() and saying() keep no clock of their own (#5882). It gave a copy 15 s, and on
  a Windows gate share copies that were not broken missed it: on 27 Nov
  test-3155-report-problem.js and test-4402-file-streams.js each failed
  "did not say it was listening within 15 seconds" with nothing printed,
  while test-4449-comments-now.js, which starts no site, took 13.9 s for
  work it does in 0.3 s. Measured on GitHub's Windows runners, the system
  disk C: (where node.exe, Windows and the runner's own servicing live)
  sits at a queue of 30 to 99 with no idle time for seconds at a stretch
  while the launcher's builds run beside the site harnesses, and a copy's
  node.exe then takes up to 2.3 s before its first line of JavaScript runs,
  though Defender is off there and the same copy starts in 0.07 s on a
  quiet disk. A copy that is slow to start is the machine, not the site,
  so the harness's own clock (scripts\dev\Nightly-Harnesses.ps1, 300 s
  unless it names another) is what stops a copy that never speaks, and it
  says what was still running when it did.

  Where a harness takes another copy of the site to run against, other is
  that copy's server.js; one from before the split is the whole program.
*/

const fs = require('fs');
const path = require('path');

/* WHERE A HARNESS'S COPY ASKS GITHUB. A copy started with its own
   environment is told THORNSWOOD_GITHUB_API, an address on 127.0.0.1 that
   nothing answers (site\lib\base.js, #5547). A harness that loads a copy's
   modules in its own process was told nothing (#10566), so a page that
   names the newest setup program asked the real api.github.com: on 28 Dec
   test-10150-roadmap.js, test-4447-unreadable-stores.js,
   test-4925-text-types.js and test-6278-shared-pc.js each did, and a late
   answer printed after 4925's count. Set here, where every harness that
   copies the site starts, it holds in the harness's own process and in each
   copy it starts with process.env. A harness that names its own stand-in
   keeps it. */
if (!process.env.THORNSWOOD_GITHUB_API) process.env.THORNSWOOD_GITHUB_API = 'http://127.0.0.1:1';

const APP = path.join(__dirname, '..', 'site');

// The folder and the start file a path names: a folder holding server.js,
// or a server.js (by any name) itself.
function where(p) {
  if (!p) return { app: APP, entry: 'server.js' };
  const full = path.resolve(p);
  if (/\.js$/i.test(full)) return { app: path.dirname(full), entry: path.basename(full) };
  return { app: full, entry: 'server.js' };
}

// server.js, then each module it requires from lib, in its order (the
// --strip-metadata line asks for one module early, and is not the order).
function files(p) {
  const w = where(p);
  const entry = fs.readFileSync(path.join(w.app, w.entry), 'utf8')
    .split('\n').filter((l) => l.indexOf('--strip-metadata') < 0).join('\n');
  const out = ['server.js'];
  const re = /require\('\.\/lib\/([a-z0-9-]+)'\)/g;
  let m;
  while ((m = re.exec(entry)) !== null) {
    const rel = 'lib/' + m[1] + '.js';
    if (out.indexOf(rel) < 0) out.push(rel);
  }
  // News uses the same image code on the server and in the browser.
  if (fs.existsSync(path.join(w.app, 'public/news-pictures.js'))) out.push('public/news-pictures.js');
  return out;
}

function read(w, rel) {
  return fs.readFileSync(path.join(w.app, rel === 'server.js' ? w.entry : rel), 'utf8');
}

function source(p) {
  const w = where(p);
  const all = files(p);
  return all.slice(1).concat(all.slice(0, 1)).map((rel) => read(w, rel).split('\r\n').join('\n')).join('\n');
}

function page(name) {
  return fs.readFileSync(path.join(APP, 'public', name), 'utf8').split('\r\n').join('\n');
}

function copy(dir, p, patch) {
  const w = where(p);
  for (const rel of files(p)) {
    let text = read(w, rel);
    if (patch) text = patch(text, rel);
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  }
  // The worker that draws a gallery picture's smaller copies and its codecs
  // (#5279): run by path, not required, so files() does not find them, and
  // left out of source(), since the codecs are 1.2 MB of base64.
  for (const rel of DRAWN_BY) {
    if (fs.existsSync(path.join(w.app, rel))) fs.copyFileSync(path.join(w.app, rel), path.join(dir, rel));
  }
}
const DRAWN_BY = ['lib/picture-maker.js', 'lib/picture-codecs.js'];

// The port in a copy's "[thornswood-docs] listening on <address>:<port>"
// line, 0 while it has not said one.
function saidPort(text) {
  const m = /\[thornswood-docs\] listening on \S+:(\d+)\r?\n/.exec(String(text));
  return m ? Number(m[1]) : 0;
}

// Waits for a copy to print what test(out) looks for, and resolves with all
// it printed. Rejects when the copy stops first, saying it stopped before it
// was what, with what it printed. It has no clock: see the top.
function saying(child, test, what) {
  return new Promise((ok, bad) => {
    let out = '';
    const end = (e) => {
      child.stdout.removeListener('data', said);
      child.stderr.removeListener('data', said);
      child.removeListener('exit', gone);
      if (e) { bad(e); } else { ok(out); }
    };
    const said = (d) => { out += d; if (test(out)) { end(null); } };
    const gone = (code) => end(new Error('the site stopped (exit ' + code + ') before it was ' + what + '. It printed:\n' + out));
    child.stdout.on('data', said);
    child.stderr.on('data', said);
    child.on('exit', gone);
    if (child.exitCode !== null) { gone(child.exitCode); }
  });
}

// Waits for a copy started on port 0 to say the port it got: { port, out }.
function listening(child) {
  return saying(child, (out) => saidPort(out) > 0, 'listening').then((out) => ({ port: saidPort(out), out: out }));
}

module.exports = { APP, files, source, page, copy, listening, saying, saidPort };
