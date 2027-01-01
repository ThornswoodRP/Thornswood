/*
  The launcher feeds the site serves: the deployed build, each channel's
  newest feed generation, the split launcher views, and the copies of a
  release's files on its GitHub Release.
*/

'use strict';

// Its functions, given before it loads any other module, so a module that
// needs this one back finds them (a function is there from the top of its
// file).
module.exports = { askReleaseCopies, assetLocation, feedFile, feedReleaseTag, feedSettings,
  feedMove, feedMoveVersion, feedView, launcherStanding, nativePublished, nativeTag, newestSetup, readJsonQuiet, releaseAsset, releaseCopy,
  releaseList, releaseNotes, serverCollection, clientCommit, setupChannel };

const https  = require('https');
const fs     = require('fs');
const path   = require('path');
const { DATA, GITHUB_API, ROOT } = require('./base');
const DEPLOYED_BUILD = path.join(DATA, 'deployed-build.json');
/* THE FEED'S GENERATIONS (#2727). The store never replaces version.json: each
   feed a Ship or feed edit sends is a new file, <channel>\version\<8 digits>.json,
   one past the newest, and none is ever replaced or deleted
   (scripts\release\Feed-Store.ps1). Windows has no way to put one file in place
   of another by name without a moment where the name is missing: measured on
   the VPS, every way of doing it left opens finding nothing, so a launcher's
   check, a /watch tick or a join pass that landed in a Ship's swap found no
   feed. A generation's name only ever appears, and the one before it stays, so
   the newest one is always there to read. The folder is listed once; after
   that each call only asks whether the newest is still there (a folder put back
   by hand lists again) and whether the next number has appeared. Null while a
   channel has no feed. */
const feedNewest = {};
function feedGeneration(n) { return String(n).padStart(8, '0') + '.json'; }
/* THE FEED LAUNCHERS READ, IN TWO (#1050, Patrick's answer of 19 Oct). The
   store keeps every generation whole, and every script, backup and page reads
   it whole. What /feed[-dev]/version.json answers is feedView's: once the
   feed's minLauncher is at or above FEED_SPLIT_LAUNCHER, the first launcher
   that reads it this way (FeedSettings.cs, out of the launcher since #5608), version.json holds
   only what the update check needs, FEED_TOP, and names everything else as
   one more asset, "settings": { sha256 }, the rest of the feed as one line
   of JSON, answered at /feed[-dev]/assets/<sha256> from here. And every asset
   the feed names is named by its sha256 alone: the launcher finds it in the
   feed's own assets folder. A launcher reads the feed on every check, every
   thirty seconds in a session, and on 19 Oct main's was 4,928 bytes, almost
   none of which moves between releases. Below that minLauncher the file is
   answered as the store holds it, byte for byte. The launcher fields, and
   "packs" and "news" as the empty lists every launcher has read, stay in
   version.json either way, so a launcher from before this can still read
   that it is behind and update itself. Kept beside the generations because
   everything that answers the feed reads through both. */
const FEED_SPLIT_LAUNCHER = '1.2.6';
const FEED_TOP = ['launcherVersion', 'minLauncher', 'launcherUrl', 'launcherSha256', 'baseline', 'newsFile', 'packs', 'news'];
const feedViews = {};
function feedAtLeast(v, min) {
  const a = String(v || '').trim().split('.'), b = min.split('.');
  if (a.some((x) => !/^\d+$/.test(x))) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = Number(a[i] || 0), y = Number(b[i] || 0);
    if (x !== y) return x > y;
  }
  return true;
}
function feedHashOnly(o, keys) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return;
  for (const pair of keys) {
    if (/^[0-9a-f]{64}$/.test(String(o[pair[1]] || ''))) delete o[pair[0]];
  }
}
function feedSplit(doc) {
  const top = {}, rest = {};
  for (const k of Object.keys(doc)) (FEED_TOP.indexOf(k) >= 0 ? top : rest)[k] = doc[k];
  feedHashOnly(top.baseline, [['url', 'sha256']]);
  feedHashOnly(top.newsFile, [['url', 'sha256']]);
  feedHashOnly(rest.clientRuntime, [['url', 'sha256']]);
  feedHashOnly(rest.signedManifest, [['url', 'sha256'], ['catalogUrl', 'catalogSha256']]);
  const settings = Buffer.from(JSON.stringify(rest), 'utf8');
  const sha = require('crypto').createHash('sha256').update(settings).digest('hex');
  top.settings = { sha256: sha };
  return { body: Buffer.from(JSON.stringify(top), 'utf8'), sha: sha, settings: settings };
}
/* The answer for one generation file: { body, tag, sha, settings }, sha and
   settings null when it is answered whole. The tag is the file's size and
   time, as it always was, with "-split" on a split one, so turning the split
   on gives every launcher a new document once. The last four are kept per
   channel, so a launcher that read version.json just before a Ship still
   finds the settings it names. Throws when the file is gone. */
function feedView(channel, file) {
  const st = fs.statSync(file);
  const move = feedMove(channel);
  const moveSha = move ? move.sha256 : null;
  const list = feedViews[channel] || (feedViews[channel] = []);
  for (const v of list) if (v.file === file && v.size === st.size && v.mtimeMs === st.mtimeMs && v.moveSha === moveSha) return v;
  const raw = fs.readFileSync(file);
  const v = { file: file, size: st.size, mtimeMs: st.mtimeMs, moveSha: moveSha, body: raw, sha: null, settings: null,
              tag: '"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"' };
  let doc = null;
  try { doc = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, '')); } catch (e) { doc = null; }
  const isDoc = doc && typeof doc === 'object' && !Array.isArray(doc);
  if (isDoc && move) {
    doc.launcherVersion = feedMoveVersion(doc.launcherVersion);
    doc.launcherUrl = move.url;
    doc.launcherSha256 = move.sha256;
    v.body = Buffer.from(JSON.stringify(doc), 'utf8');
    v.tag = v.tag.slice(0, -1) + '-move-' + move.sha256.slice(0, 16) + '"';
  }
  if (isDoc && feedAtLeast(doc.minLauncher, FEED_SPLIT_LAUNCHER)) {
    const s = feedSplit(doc);
    v.body = s.body; v.sha = s.sha; v.settings = s.settings;
    v.tag = v.tag.slice(0, -1) + '-split"';
  }
  list.unshift(v);
  if (list.length > 4) list.length = 4;
  return v;
}
/* THE OLD LAUNCHER MOVES ITSELF TO THE NEW ONE (2 Nov 2026). Patrick: "is
   there not a way to from the current launchers people have have it update
   to the new one or install the new one and delete the old". The launcher
   from before Velopack reads this feed and puts in the launcher it names,
   held to launcherSha256 and Thornswood's signature, by itself (automatic
   updates are on unless somebody switched them off, #3202). Once a channel
   has a Velopack setup program with the move program on the same Release
   (merge-release.yml; launcher\move\Program.cs), version.json names the move
   program as that launcher: launcherVersion one step past the feed's own,
   so every old launcher takes it, launcherUrl its Release download (a host
   the old launcher allows) and launcherSha256 GitHub's digest of it. The
   move program then installs the new launcher for that channel, hands it
   the install's folder and removes the old one. The store's file is not
   touched: Ship and every script still read it whole. 'feed' and 'feed-dev'
   are the feed folders; null while there is nothing to move to. */
function feedMove(channel) {
  const ch = channel === 'feed-dev' ? 'dev' : channel === 'feed' ? 'main' : '';
  if (!ch) return null;
  const setup = newestSetup(ch);
  return setup && setup.move ? setup.move : null;
}
// One step past the launcher the feed names, so the old launcher's IsNewer
// (dotted numbers, each compared) reads it as newer: 2026.1102.716 becomes
// 2026.1102.716.1. A feed without a number of its own gets 1.
function feedMoveVersion(was) {
  const v = String(was || '').trim();
  return /^\d+(\.\d+)*$/.test(v) ? v + '.1' : '1';
}
/* The settings a view of this channel names, or null. The newest generation
   is looked at first, for a site that restarted since the feed was read. */
function feedSettings(channel, sha) {
  const newest = feedFile(channel);
  if (newest) feedView(channel, newest);
  for (const v of feedViews[channel] || []) if (v.sha === sha) return v.settings;
  return null;
}
function feedFile(channel) {
  const dir = path.join(ROOT, channel, 'version');
  let n = feedNewest[channel] || 0;
  if (n && !fs.existsSync(path.join(dir, feedGeneration(n)))) n = 0;
  if (!n) {
    if (!fs.existsSync(dir)) return null;
    for (const name of fs.readdirSync(dir)) {
      if (/^\d{8}\.json$/.test(name)) n = Math.max(n, Number(name.slice(0, 8)));
    }
    if (!n) return null;
  }
  while (fs.existsSync(path.join(dir, feedGeneration(n + 1)))) n++;
  feedNewest[channel] = n;
  return path.join(dir, feedGeneration(n));
}
function readJsonQuiet(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return null; }
}

/* ---- release copies (#3686) ----
   DOWNLOADS COME FROM THIS REPOSITORY'S RELEASES (Patrick, 26 Oct, for going
   public). Every launcher of every age asks this site for its files, at
   /feed[-dev]/assets/<sha256>, and that never changes: a launcher from 1.2.6
   on builds each address from the feed's own folder (feedSplit, and Sync.cs
   AssetFolder for a record's files), and older ones were given these
   addresses in their feeds. What moves is where the bytes come from.
   release-files.yml puts every file a release names on a GitHub Release, on
   the release's own tag (release/main/<id>, release/dev/<id>), each named by
   its sha256. Here, once GitHub says that the Release of the feed's current
   release holds a file, under that name, with that sha256 as its own digest
   and with this site's size, the asset route answers 302 to where GitHub
   keeps those bytes (assetLocation, below) instead of sending them. Every
   launcher since before 25 Sep follows a redirect, and still checks the
   sha256 of what it gets.

   A Release that is still a draft being filled is not used, and the site's
   copy is what any release the Release does not hold is served from, and
   what is sent whenever GitHub cannot say where its copy is just now. A
   Release once seen is kept: release-files.yml publishes it only after every
   file is on it, and never replaces a file of a published one. One that is
   not there yet is asked about again RELEASE_LOOK_MS later, never sooner.
   The lookup never holds a download: the request that starts it is served
   from here. site/tests/test-release-copies.js drives this block, and the
   setup programs and the Release route below it.

   THE API'S ASSET ROUTE, SIGNED IN (#5608, Patrick's B on 9 Nov 2026). On
   9 Nov GitHub answered every anonymous request to github.com with 504 for
   hours, its Release downloads included, while api.github.com kept
   answering. Every address this site hands out for a file GitHub holds was a
   github.com download address, so new installs, launcher updates and old
   launchers' syncs all stopped although nothing of ours was down. Now no
   address this site gives out is on github.com. The site asks the API for
   the asset by its id, with Accept: application/octet-stream, and GitHub
   answers 302 to a short lived address on its storage
   (release-assets.githubusercontent.com), which the site answers in turn
   (assetLocation). The site asks signed in, with the read only token the box
   admin service makes for it (siteToken): five thousand calls an hour, where
   anonymous asking allows sixty. A box without the token asks without one,
   and says so once in its log. */
const RELEASE_REPO = 'ThornswoodRP/Thornswood';
const RELEASE_LOOK_MS = 10 * 60 * 1000;
// A release id is its instant: yyyyMMdd-HHmmss with a Z, in UTC since
// #4950, -dev on dev. The ids already published (seconds with no Z, and
// the older minutes) still read, and a Z only ever follows the seconds.
const RELEASE_TAG_RE = /^release\/(main|dev)\/\d{8}-\d{4}(\d{2}Z?)?(-dev)?$/;
const releaseCopies = {};   // tag -> { files: { sha: { id, size } }, seen } once found; { at, busy } while not
const releaseTagOf = {};    // feed generation file -> the release tag it names, or ''
/* The site's GitHub token (#5608): an installation token of the box admin
   App with Contents read and Deployments read (#8474) on this repository
   alone, which
   scripts/vps/admin/admin.js makes every half hour, for the hour GitHub gives
   it, into a folder only the site's own task besides SYSTEM, Administrators
   and that service may read (Install-AdminService.ps1). Read at each call,
   so a new one is used the moment it is written. Sent to api.github.com
   only: a copy of the site a harness starts points GITHUB_API elsewhere and
   never sends it. */
const SITE_TOKEN = process.env.THORNSWOOD_SITE_GITHUB_TOKEN || 'C:\\Thornswood-Admin\\for-site\\github-token.json';
let tokenSaid = '';
let githubSigned = false;   // whether the last call to GitHub went signed in
function tokenLog(line, bad) {
  if (line === tokenSaid) return;
  tokenSaid = line;
  (bad ? console.error : console.log)('[thornswood-docs] GitHub token: ' + line);
}
function siteToken() {
  if (GITHUB_API.hostname !== 'api.github.com') return '';
  if (!fs.existsSync(SITE_TOKEN)) {
    tokenLog('there is none at ' + SITE_TOKEN + ' (Install-AdminService.ps1 makes it), so GitHub is asked without one, sixty calls an hour', true);
    return '';
  }
  let doc;
  try { doc = JSON.parse(fs.readFileSync(SITE_TOKEN, 'utf8')); }
  catch (e) {
    tokenLog(SITE_TOKEN + ' did not read (' + e.message + '), so GitHub is asked without one', true);
    return '';
  }
  /* What a token may hold (#6186): the characters of GitHub's installation
     token shapes, which can go into the authorization header as they are,
     and nothing else, so a damaged file never puts a line break or a space
     in a request. Since GitHub's stateless tokens (rolled out by 2 Oct
     2026) one is ghs_<App id>_<a JWT>: about 520 characters, its length
     varying with what it carries, with the JWT's dots and its base64url
     hyphens in it. The old check took only letters, digits and _ up to 255,
     so it refused every token the admin service has written since the site
     first asked with one (#5608, 9 Nov). The site asked GitHub without a
     token from then on, sixty calls an hour, and on 15 Nov at 1:59 PM
     Mountain, after three restarts emptied what it kept, GitHub answered 403
     and every /release/ file answered 503 until the hour turned over. */
  const token = doc && typeof doc.token === 'string' ? doc.token : '';
  const left = Date.parse(String((doc && doc.expires_at) || '')) - Date.now();
  // Each reason said apart: one line for both hid for six days that the
  // token was there, and current, and refused only by its shape.
  if (!token) {
    tokenLog(SITE_TOKEN + ' holds no token, so GitHub is asked without one; the admin service writes one every half hour', true);
    return '';
  }
  if (!/^[A-Za-z0-9._-]{20,4096}$/.test(token)) {
    tokenLog(SITE_TOKEN + ' holds a token of ' + token.length + ' characters that is not in the shape of a GitHub token, so GitHub is asked without one', true);
    return '';
  }
  if (!(left > 2 * 60 * 1000)) {
    tokenLog(SITE_TOKEN + ' holds a token with less than two minutes left, so GitHub is asked without one; the admin service writes a new one every half hour', true);
    return '';
  }
  tokenLog('signed in, from ' + SITE_TOKEN, false);
  return token;
}
/* One call to GitHub's API about this repository. JSON unless asset is set:
   then it asks for the asset's bytes and hands back where GitHub sends them,
   { status: 302, location }, without following it. */
function releaseGitHub(apiPath, asset) {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (v) => { if (!settled) { settled = true; clearTimeout(timer); resolve(v); } };
    const token = siteToken();
    githubSigned = !!token;
    const headers = { 'user-agent': 'thornswood-site', accept: asset ? 'application/octet-stream' : 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28' };
    if (token) headers.authorization = 'Bearer ' + token;
    const req = (GITHUB_API.protocol === 'http:' ? require('http') : https).get({
      hostname: GITHUB_API.hostname, port: GITHUB_API.port || undefined, path: '/repos/' + RELEASE_REPO + apiPath, headers
    }, (res) => {
      if (asset) {
        res.resume();
        if (res.statusCode === 302) return settle({ status: 302, location: String(res.headers.location || '') });
        return settle({ status: res.statusCode, why: 'GitHub answered ' + res.statusCode });
      }
      let out = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { out += d; });
      res.on('error', (e) => settle({ status: 0, why: e.message }));
      res.on('end', () => {
        if (res.statusCode !== 200) return settle({ status: res.statusCode, why: 'GitHub answered ' + res.statusCode });
        try { settle({ status: 200, body: JSON.parse(out), link: String(res.headers.link || '') }); }
        catch (e) { settle({ status: 0, why: 'GitHub\'s answer did not read' }); }
      });
    });
    const timer = setTimeout(() => { settle({ status: 0, why: 'GitHub did not answer inside ten seconds' }); req.destroy(); }, 10000);
    req.on('error', (e) => settle({ status: 0, why: 'could not reach GitHub: ' + e.message }));
  });
}
// The files of one published Release, by their asset ids. Only an asset
// whose name is the sha256 GitHub itself measured on it counts.
async function lookReleaseCopies(tag) {
  // The newest Releases rather than /releases/tags/<tag>, which a tag with
  // slashes in it does not suit; a feed's current release is always among
  // them, since release-files.yml makes its Release just after its Ship.
  const list = await releaseGitHub('/releases?per_page=30');
  if (list.status !== 200 || !Array.isArray(list.body)) return { found: false, why: list.why || 'the Release list did not read' };
  const r = list.body.find((x) => x && x.tag_name === tag && !x.draft && Number.isInteger(x.id));
  if (!r) return { found: false, why: '' };
  const files = {};
  for (let page = 1; page <= 10; page++) {
    const got = await releaseGitHub('/releases/' + r.id + '/assets?per_page=100&page=' + page);
    if (got.status !== 200 || !Array.isArray(got.body)) return { found: false, why: got.why || 'the asset list did not read' };
    for (const a of got.body) {
      if (!a || a.state !== 'uploaded' || typeof a.name !== 'string') continue;
      if (!Number.isInteger(a.id) || a.id <= 0) continue;
      const m = /^sha256:([0-9a-f]{64})$/.exec(String(a.digest || ''));
      if (!m || !Number.isInteger(a.size)) continue;
      if (a.name === m[1]) files[m[1]] = { id: a.id, size: a.size };
    }
    if (got.body.length < 100) break;
  }
  return { found: true, files };
}
function askReleaseCopies(tag) {
  const had = releaseCopies[tag];
  if (had && (had.files || had.busy || Date.now() - had.at < RELEASE_LOOK_MS)) return;
  releaseCopies[tag] = { at: Date.now(), busy: true };
  lookReleaseCopies(tag).then((v) => {
    if (v.found) {
      releaseCopies[tag] = { files: v.files, seen: Date.now() };
      console.log('[thornswood-docs] release copies: ' + tag + ' holds ' + Object.keys(v.files).length + ' file(s)');
    } else {
      releaseCopies[tag] = { at: Date.now(), busy: false };
      if (v.why && !/ 404$/.test(v.why)) console.error('[thornswood-docs] release copies: ' + tag + ': ' + v.why);
    }
  }, (e) => {
    releaseCopies[tag] = { at: Date.now(), busy: false };
    console.error('[thornswood-docs] release copies: ' + tag + ': ' + (e && e.message));
  });
}
// The tag of the release a channel's newest feed names, or ''. A generation
// file is never rewritten (#2727), so its tag is read once.
function feedReleaseTag(channel) {
  const file = feedFile(channel);
  if (!file) return '';
  if (!(file in releaseTagOf)) {
    const doc = readJsonQuiet(file);
    const tag = String((doc && doc.release && doc.release.tag) || '');
    releaseTagOf[file] = RELEASE_TAG_RE.test(tag) ? tag : '';
  }
  return releaseTagOf[file];
}
// The asset id of the Release's copy of a feed asset of this size, which
// assetLocation turns into where GitHub keeps it, or 0 when there is none.
function releaseCopy(channel, sha, size) {
  const tag = feedReleaseTag(channel);
  if (!tag) return 0;
  askReleaseCopies(tag);
  const c = releaseCopies[tag];
  const f = c && c.files && c.files[sha];
  return f && f.size === size ? f.id : 0;
}
/* WHERE GITHUB KEEPS AN ASSET (#5608): the address on its storage the API's
   asset route answers 302 to, for the asset with this id, as { url }, or
   { why } when GitHub could not say. Only an https address on GitHub's two
   storage hosts is taken, the ones every launcher since before 25 Sep lists
   as where its downloads come from (Updater.cs AllowedHosts). GitHub signs the address for a
   few minutes, so one is kept ASSET_KEEP_MS and handed to everybody asking
   for that asset meanwhile: a launcher's sync asks for many files one after
   another, and an update's are asked by every launcher at once. */
const ASSET_KEEP_MS = 60 * 1000;
const assetPlaces = {};     // asset id -> { url, at }
function storageAddress(u) {
  let x;
  try { x = new URL(u); } catch (e) { return false; }
  return x.protocol === 'https:' && !x.username && !x.password && !x.port && /^(objects|release-assets)\.githubusercontent\.com$/i.test(x.hostname);
}
async function assetLocation(id) {
  if (!Number.isInteger(id) || id <= 0) return { why: 'no asset id' };
  const had = assetPlaces[id];
  if (had && Date.now() - had.at < ASSET_KEEP_MS) return { url: had.url };
  const got = await releaseGitHub('/releases/assets/' + id, true);
  if (got.status !== 302) return { why: got.why || ('GitHub answered ' + got.status) };
  if (!storageAddress(got.location)) return { why: 'GitHub sent the asset somewhere other than its storage' };
  assetPlaces[id] = { url: got.location, at: Date.now() };
  return { url: got.location };
}
/* THE SETUP PROGRAMS (#4824). The download is Velopack's setup program, which
   merge-release.yml makes and signs with the launcher's package inside it.
   Main's, Thornswood-Setup.exe, goes on a Release main-<tag> of its own once
   Patrick approves that build (#5181); dev's, Thornswood-Dev-Setup.exe, is on
   every build Release <tag> that made a package (build-YYYYMMDD.N). Each
   channel's is the one on the newest published Release of its kind, under
   that name, at or below the build Release that channel's server runs: the
   one the newest successful Deployment to Dev or Main names (#8474, the
   rule the launcher's update check follows, #6210). A Release is published
   before the box puts it on its server, so until then, and for good when
   the box refuses it, a new install gets the build its server runs. It
   carries GitHub's own sha256 digest and a whole size beside it, and
   /file/<name> answers 302 to where GitHub keeps it (assetLocation, #5608).
   Until GitHub has said so there is no setup
   program to offer: the Downloads page says the installer is not published
   yet and /file/<name> answers 404. The site's own downloads folder never
   serves either name (downloadServed): the old installer Publish-Installer put
   there went with that pipeline.

   The same list as the release copies, asked the same way: again
   RELEASE_LOOK_MS after the last answer and never sooner, without
   holding the request that started it. A look that fails keeps what the last
   one found. The list is walked a hundred Releases a page, because a main
   Release is made only on an approval and can be older than the newest thirty
   build Releases. */
// Both kinds of build tag while the date numbers give way to 1.3.x (Patrick,
// 8 Nov 2026): the newest published Release is taken either way, by its time.
const SETUP_KINDS = {
  main: { tag: /^main-build-(?:\d{8}\.\d+|1\.3\.\d+)$/, name: 'Thornswood-Setup.exe', move: 'Thornswood-Move.exe' },
  dev: { tag: /^build-(?:\d{8}\.\d+|1\.3\.\d+)$/, name: 'Thornswood-Dev-Setup.exe', move: 'Thornswood-Dev-Move.exe' }
};
const setups = { main: null, dev: null, at: 0, busy: false };
// The environment whose Deployments say which build a channel's server runs.
const SETUP_ENVIRONMENTS = { main: 'Main', dev: 'Dev' };
const deploySucceeded = new Set();   // Deployment ids GitHub said succeeded: a success stays the newest status
// A build tag as [kind, day, n] that sorts the way the Releases were made:
// build-1.3.<n> after every build-<yyyyMMdd>.<n> from before it, or null for
// anything else (the launcher's BuildKey).
function buildOrder(tag) {
  const v = /^build-1\.3\.(\d{1,5})$/.exec(String(tag || ''));
  if (v) return [1, 0, Number(v[1])];
  const d = /^build-(\d{8})\.(\d{1,9})$/.exec(String(tag || ''));
  return d ? [0, Number(d[1]), Number(d[2])] : null;
}
function buildAtOrBelow(tag, top) {
  const k = buildOrder(tag);
  if (!k || !top) return false;
  for (let i = 0; i < 3; i++) { if (k[i] !== top[i]) return k[i] < top[i]; }
  return true;
}
// The build Release the newest successful Deployment to environment names,
// as { tag }, { tag: null } when none of its Deployments names one that
// succeeded, or { why } when GitHub could not be read. GitHub lists
// Deployments newest first, and a newer one still running or refused leaves
// the server on the one before, so the first success is the answer.
// The list is read to that success or to its end, never to a count: a
// promotion that waits on Patrick used to leave a Deployment that names no
// build, and on 20 Dec 2026 twenty of those stood in front of the one Main
// runs. Only the newest twenty were read, so the site said Main ran nothing
// and offered no installer.
async function deployedBuild(environment) {
  for (let page = 1; ; page++) {
    const list = await releaseGitHub('/deployments?environment=' + encodeURIComponent(environment) + '&per_page=100&page=' + page);
    if (list.status !== 200 || !Array.isArray(list.body)) return { why: list.why || 'the Deployments to ' + environment + ' did not read' };
    for (const d of list.body) {
      let p = d && d.payload;
      if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { p = null; } }
      const tag = p && typeof p.release === 'string' ? p.release : '';
      if (!buildOrder(tag) || !Number.isInteger(d.id)) continue;
      if (deploySucceeded.has(d.id)) return { tag };
      const st = await releaseGitHub('/deployments/' + d.id + '/statuses?per_page=1');
      if (st.status !== 200 || !Array.isArray(st.body)) return { why: st.why || 'the statuses of Deployment ' + d.id + ' did not read' };
      if (st.body[0] && st.body[0].state === 'success') { deploySucceeded.add(d.id); return { tag }; }
    }
    if (list.body.length < 100) return { tag: null };
  }
}
async function lookSetups() {
  const out = { main: null, dev: null };
  const top = {};
  const builds = {};
  for (const ch of Object.keys(SETUP_KINDS)) {
    const on = await deployedBuild(SETUP_ENVIRONMENTS[ch]);
    if (on.why) return { found: false, why: on.why };
    builds[ch] = on.tag;
    top[ch] = buildOrder(on.tag);
  }
  for (let page = 1; !((out.main || !top.main) && (out.dev || !top.dev)); page++) {
    const list = await releaseGitHub('/releases?per_page=100&page=' + page);
    if (list.status !== 200 || !Array.isArray(list.body)) return { found: false, why: list.why || 'the Release list did not read' };
    const rs = list.body.filter((r) => r && !r.draft && typeof r.tag_name === 'string' && Array.isArray(r.assets))
      .sort((a, b) => (Date.parse(b.published_at || '') || 0) - (Date.parse(a.published_at || '') || 0));
    for (const ch of Object.keys(SETUP_KINDS)) {
      const k = SETUP_KINDS[ch];
      for (const r of rs) {
        if (out[ch] || !top[ch]) break;
        if (!k.tag.test(r.tag_name)) continue;
        if (!buildAtOrBelow(ch === 'main' ? r.tag_name.slice('main-'.length) : r.tag_name, top[ch])) continue;
        const a = r.assets.find((x) => x && x.name === k.name && x.state === 'uploaded');
        if (!a) continue;
        const m = /^sha256:([0-9a-f]{64})$/.exec(String(a.digest || ''));
        if (!Number.isInteger(a.id) || a.id <= 0 || !m || !Number.isInteger(a.size) || a.size <= 0) continue;
        out[ch] = { name: k.name, id: a.id, size: a.size, sha256: m[1], tag: r.tag_name, at: Date.parse(r.published_at || '') || 0,
                    build: builds[ch], move: setupMove(r, k.move) };
      }
    }
    if (list.body.length < 100) break;
  }
  return { found: true, main: out.main, dev: out.dev };
}
// The move program on the same Release as a setup program (feedMove), as
// { name, id, url, size, sha256 }, or null when that Release has none. Its url is
// this site's Release route (#5608), which the old launcher allows and
// follows on to GitHub's storage.
function setupMove(r, name) {
  const a = r.assets.find((x) => x && x.name === name && x.state === 'uploaded');
  if (!a) return null;
  const m = /^sha256:([0-9a-f]{64})$/.exec(String(a.digest || ''));
  if (!Number.isInteger(a.id) || a.id <= 0 || !m || !Number.isInteger(a.size) || a.size <= 0) return null;
  if (!RELEASE_ROUTE_TAG.test(r.tag_name)) return null;
  return { name, id: a.id, url: SITE_ORIGIN + releaseRoute(r.tag_name, name), size: a.size, sha256: m[1] };
}
function askSetups() {
  if (setups.busy || (setups.at && Date.now() - setups.at < RELEASE_LOOK_MS)) return;
  setups.busy = true;
  lookSetups().then((v) => {
    setups.busy = false;
    setups.at = Date.now();
    if (!v.found) {
      if (v.why && !/ 404$/.test(v.why)) console.error('[thornswood-docs] setup programs: ' + v.why);
      return;
    }
    for (const ch of Object.keys(SETUP_KINDS)) {
      const was = setups[ch], now = v[ch];
      if (now && (!was || was.id !== now.id)) console.log('[thornswood-docs] setup programs: ' + ch + ' is ' + now.name + ' on ' + now.tag);
      setups[ch] = now;
    }
  }, (e) => {
    setups.busy = false;
    setups.at = Date.now();
    console.error('[thornswood-docs] setup programs: ' + (e && e.message));
  });
}
// The channel, 'main' or 'dev', whose setup program goes by this file name,
// or '' for any other name. A function, so /file/ can ask it however the
// modules load (a const is not there yet when module.exports is given).
function setupChannel(name) {
  for (const ch of Object.keys(SETUP_KINDS)) { if (SETUP_KINDS[ch].name === name) return ch; }
  return '';
}
// The newest setup program of a channel, 'main' or 'dev', as GitHub last said
// it, or null. The server's build can be newer than the installer's tag.
function newestSetup(channel) {
  askSetups();
  return setups[channel] || null;
}
/* THE RELEASE ROUTE (#5608), FOR LAUNCHERS FROM BEFORE #5796. The launcher
   of today never asks this site for an update: it reads its channel's
   Releases from GitHub's API itself, with no token (launcher\app\GitHub.cs,
   Velo.cs), so an update never waits on thornswood.net (Patrick, 11 Nov
   2026). Two older launchers still come here, and each takes its next
   update this way:
   - a Velopack launcher built from #5615 (9 Nov 2026) until #5796 (11 Nov),
     that is main-build-1.3.20 or dev build-1.3.24 and older. It reads the
     list of Releases from this site (/api/launcher/releases, releaseList)
     and fetches each file of a Release, its Velopack feed and packages and
     the signed release record and its lists, from /release/<tag>/<name>
     here, which answers 302 to where GitHub keeps it (releaseAsset, then
     assetLocation);
   - the launcher from before Velopack, whose move program (feedMove) the
     feed names at /release/<tag>/<name>, a host that launcher allows.
   So the routes stay while either may still be installed somewhere (#7248).
   Only a tag of letters, digits, dots, hyphens and underscores has a route,
   which every build and main Release has.

   Which asset a name is comes from what GitHub already said: the list of the
   published Releases (releaseList) and the setup programs' Releases
   (newestSetup). Only a build Release older than both, the record of a main
   release promoted from far behind dev, is asked for by its tag, kept
   RELEASE_KEEP_MS whatever GitHub answered. Any other tag is a 404 without
   asking GitHub, so nobody can spend the site's calls on names. */
const SITE_ORIGIN = 'https://thornswood.net';   // public.js PUBLIC_ORIGIN; feed.js loads first
const RELEASE_ROUTE_TAG = /^[A-Za-z0-9._-]{1,100}$/;
const RELEASE_ROUTE_NAME = /^[A-Za-z0-9._-]{1,200}$/;
const RELEASE_BUILD_TAG = /^(?:main-)?build-1\.3\.\d{1,5}$/;
const RELEASE_KEEP_MS = 10 * 60 * 1000;
const releaseFiles = {};    // tag -> { files: { name: id } or null when GitHub says there is no such Release, at }
function releaseRoute(tag, name) {
  return '/release/' + tag + '/' + name;
}
function knownSetupFile(tag, name) {
  for (const ch of Object.keys(SETUP_KINDS)) {
    const st = setups[ch];
    if (!st || st.tag !== tag) continue;
    if (st.name === name) return st.id;
    if (st.move && st.move.name === name) return st.move.id;
  }
  return 0;
}
// The asset id of a file of a published Release, by its tag, or 0.
function knownAsset(tag, name) {
  const held = releaseListHeld.files[tag];
  if (held && Object.prototype.hasOwnProperty.call(held, name)) return held[name];
  const setup = knownSetupFile(tag, name);
  if (setup) return setup;
  const looked = releaseFiles[tag];
  if (looked && looked.files && Object.prototype.hasOwnProperty.call(looked.files, name)) return looked.files[name];
  return 0;
}
// Where a file of a published Release is: { url }, { missing: true } when
// GitHub says the Release or the file is not there, or { why } when GitHub
// could not be asked.
async function releaseAsset(tag, name) {
  if (!RELEASE_ROUTE_TAG.test(String(tag)) || !RELEASE_ROUTE_NAME.test(String(name))) return { missing: true };
  // #7877. The channel already identified its published setup and move
  // programs. Neither needs to wait for every page of the Release list.
  if (releaseListHeld.body === null && !knownSetupFile(tag, name)) await askReleaseList();
  askSetups();
  let id = knownAsset(tag, name);
  if (!id && RELEASE_BUILD_TAG.test(tag) && !releaseListHeld.files[tag]) {
    const had = releaseFiles[tag];
    if (!had || Date.now() - had.at >= RELEASE_KEEP_MS) {
      const got = await releaseGitHub('/releases/tags/' + encodeURIComponent(tag));
      if (got.status === 200 && got.body && typeof got.body === 'object') {
        const r = got.body;
        releaseFiles[tag] = { files: r.tag_name === tag && !r.draft && Array.isArray(r.assets) ? assetIds(r.assets) : null, at: Date.now() };
      } else if (got.status === 404) {
        releaseFiles[tag] = { files: null, at: Date.now() };
      } else {
        return { why: got.why || 'the Release did not read' };
      }
      id = knownAsset(tag, name);
    }
  }
  if (!id) return { missing: true };
  return assetLocation(id);
}
// name -> asset id, of the files GitHub has finished taking.
function assetIds(assets) {
  const files = {};
  for (const a of assets) {
    if (a && a.state === 'uploaded' && typeof a.name === 'string' && RELEASE_ROUTE_NAME.test(a.name) &&
        Number.isInteger(a.id) && a.id > 0) files[a.name] = a.id;
  }
  return files;
}
/* The Releases as a launcher from before #5796 reads them
   (/api/launcher/releases, THE RELEASE ROUTE above): the
   published Releases, each with its tag, when it was published and
   its files, each file's address this site's Release route. GitHub's own
   shape, so Velopack's GithubSource reads it as it is (VeloUpdate.cs
   ChannelSource). Asked again at most every LIST_SIGNED_MS while the site
   holds its token, and every RELEASE_LOOK_MS without one, so a new Release
   reaches launchers within a minute and never spends the anonymous sixty.
   Until the first answer the caller waits for it; after that the list held
   is answered and a new one asked for behind it. A look that fails keeps the
   list the last one found. null when GitHub has not answered yet. */
const LIST_SIGNED_MS = 60 * 1000;
const releaseListHeld = { body: null, files: {}, notes: null, at: 0, busy: null };
function listFromGitHub(list) {
  const out = [], files = {}, notes = [];
  for (const r of list) {
    if (!r || r.draft || typeof r.tag_name !== 'string' || !RELEASE_ROUTE_TAG.test(r.tag_name) || !Array.isArray(r.assets)) continue;
    // What the News page reads of it (news.js): its title, its note and when
    // it went out.
    notes.push({ tag: r.tag_name, name: typeof r.name === 'string' ? r.name : '', body: typeof r.body === 'string' ? r.body : '',
                 published_at: r.published_at || null });
    const ids = assetIds(r.assets);
    files[r.tag_name] = ids;
    const assets = [];
    for (const a of r.assets) {
      if (!a || !Object.prototype.hasOwnProperty.call(ids, a.name) || ids[a.name] !== a.id) continue;
      const at = releaseRoute(r.tag_name, a.name);
      assets.push({ name: a.name, size: Number.isInteger(a.size) ? a.size : 0, url: at, browser_download_url: at });
    }
    out.push({ name: typeof r.name === 'string' ? r.name : r.tag_name, tag_name: r.tag_name, prerelease: !!r.prerelease,
               published_at: r.published_at || null, assets });
  }
  return { body: JSON.stringify(out), files, notes };
}
// GitHub's list order is not publication order. Read all pages before
// replacing the cache, so an error on a later page cannot drop old notes.
async function readReleasePages() {
  const releases = new Map();
  for (let page = 1; ; page++) {
    const got = await releaseGitHub('/releases?per_page=100&page=' + page);
    if (got.status !== 200 || !Array.isArray(got.body)) {
      throw new Error(got.why || 'page ' + page + ' did not read');
    }
    for (const r of got.body) {
      if (!r || r.draft || typeof r.tag_name !== 'string' || !RELEASE_ROUTE_TAG.test(r.tag_name) || !Array.isArray(r.assets)) continue;
      if (!releases.has(r.tag_name)) releases.set(r.tag_name, r);
    }
    // Read the relation, not the URL: every request stays on our repository.
    if (!/<[^>]+>\s*;\s*rel="next"/.test(got.link || '')) break;
  }
  return listFromGitHub([...releases.values()].sort((a, b) =>
    (Date.parse(b.published_at) || 0) - (Date.parse(a.published_at) || 0)));
}
function askReleaseList() {
  if (releaseListHeld.busy) return releaseListHeld.busy;
  const every = githubSigned ? LIST_SIGNED_MS : RELEASE_LOOK_MS;
  if (releaseListHeld.at && Date.now() - releaseListHeld.at < every) return Promise.resolve();
  releaseListHeld.busy = readReleasePages().then((made) => {
    releaseListHeld.body = made.body;
    releaseListHeld.files = made.files;
    releaseListHeld.notes = made.notes;
  }, (e) => {
    console.error('[thornswood-docs] the Release list: ' + (e && e.message));
  }).finally(() => {
    releaseListHeld.busy = null;
    releaseListHeld.at = Date.now();
  });
  return releaseListHeld.busy;
}
async function releaseList() {
  const asking = askReleaseList();
  if (releaseListHeld.body === null) await asking;
  return releaseListHeld.body;
}
// The News page's published Releases (news.js), newest by publication
// date first, or null until a complete list has been read. The page still
// picks notes for the builds Main has reached.
async function releaseNotes() {
  const asking = askReleaseList();
  if (releaseListHeld.notes === null) await asking;
  return releaseListHeld.notes;
}
/* THE LAUNCHERS A CHANNEL LETS IN, SINCE VELOPACK (#4825). The launcher goes
   out only through Velopack: merge-release.yml packs it as version 1.3.<n>
   on the build Release build-1.3.<n> (MergeRelease.ps1,
   New-MergeReleaseNames; from 1 to 8 Nov 2026 the numbers were
   <yyyy>.<M*100+d>.<n> on build-<yyyyMMdd>.<n>), and promote-main.yml puts
   main's package of the same number on main-build-1.3.<n>. The launcher says
   that number at Play (Updater.Version), and a channel lets it in when its
   Release is out on GitHub with that channel's Velopack feed on it,
   releases.dev.json or releases.main.json, since that is the only way a
   launcher reaches the number. Published is not enough to start playing: the
   number has to be the one the channel is on (launcherStanding below). The
   update feed's launcherVersion and minLauncher never authorize a join.
   A launcher from before Velopack needs to be installed again from Downloads.

   Asked of GitHub without a token, like the setup programs: a number found is
   kept, since a published Release stays published. A number not found is
   asked again only RELEASE_LOOK_MS later, and a number nobody has asked about
   yet is asked at most once every NATIVE_ASK_MS, which keeps the site inside
   GitHub's sixty unsigned calls an hour even when a linked account sends a
   new number at every Play. The launcher can only be on a number after its
   Release is published, so the first Play on a new number finds it. */
const NATIVE_ASK_MS = 90 * 1000;
const nativeSeen = {};   // '<channel> <number>' -> { ok: true } once found; { at } while not
let nativeAskedAt = 0;
// The Release tag a launcher number is from, for a channel, or '' when the
// number is not a Velopack one (an old launcher's, or nonsense). 1.3.<n> is
// Velopack's: v1.2.16 was the last launcher before it, and no old launcher
// was ever numbered 1.3 (VeloRecord.TagOf reads them the same
// way). A date number, 2026.1108.2, is the Release build-20261108.2.
function nativeTag(channel, said) {
  const s = String(said || '');
  let tag = '';
  const v = /^1\.3\.(\d{1,5})$/.exec(s);
  if (v) {
    tag = 'build-1.3.' + Number(v[1]);
  } else {
    const m = /^(20\d\d)\.(\d{3,4})\.(\d{1,9})$/.exec(s);
    if (!m) return '';
    const md = Number(m[2]), month = Math.floor(md / 100), day = md % 100;
    if (month < 1 || month > 12 || day < 1 || day > 31) return '';
    tag = 'build-' + m[1] + String(month).padStart(2, '0') + String(day).padStart(2, '0') + '.' + Number(m[3]);
  }
  return channel === 'main' ? 'main-' + tag : tag;
}
// Whether a channel published this Velopack launcher number: 'yes', 'no', or
// 'unknown' when GitHub could not be asked just now.
async function nativePublished(channel, said) {
  const tag = nativeTag(channel, said);
  if (!tag) return 'no';
  const key = channel + ' ' + said;
  const had = nativeSeen[key];
  if (had && had.ok) return 'yes';
  if (had && Date.now() - had.at < RELEASE_LOOK_MS) return 'no';
  if (Date.now() - nativeAskedAt < NATIVE_ASK_MS) return 'unknown';
  nativeAskedAt = Date.now();
  const got = await carriesLauncher(channel, tag);
  if (got.why) return 'unknown';
  nativeSeen[key] = got.yes ? { ok: true } : { at: Date.now() };
  if (got.yes) console.log('[thornswood-docs] launcher ' + said + ' is published on ' + channel + ' (' + tag + ')');
  return got.yes ? 'yes' : 'no';
}
// Whether the Release with this tag is out with the channel's Velopack feed on
// it, as { yes }, or { why } when GitHub could not say. One call, for that one
// Release.
async function carriesLauncher(channel, tag) {
  const got = await releaseGitHub('/releases/tags/' + encodeURIComponent(tag));
  if (got.status === 404) return { yes: false };
  if (got.status !== 200 || !got.body) return { why: got.why || 'the Release ' + tag + ' did not read' };
  const r = got.body;
  return { yes: r.tag_name === tag && !r.draft && Array.isArray(r.assets) &&
    r.assets.some((a) => a && a.name === 'releases.' + channel + '.json' && a.state === 'uploaded') };
}
/* THE LAUNCHER A CHANNEL IS ON (#10247). A launcher reads its update once and
   can stay open while its server moves to the next build, so a number the
   channel published some time ago says nothing about the files the server
   runs now. The one it needs is the newest published Release at or below the
   build its newest successful Deployment names that carries the channel's
   Velopack feed: the rule the launcher's own update check goes by
   (VeloUpdate.cs ChannelSource, #6210), so nobody is ever sent to an update
   that is not there. A build that changed only the site or the bot makes no
   Deployment to Dev or Main, and one that carries no launcher leaves the
   channel on the launcher before it.

   Kept LIST_SIGNED_MS, and asked again sooner when a launcher says another
   number than the one held, since the server may just have moved: then
   anything older than ON_ASK_MS is asked again. That is shorter than a
   launcher takes to fetch its update and start the game, so one on the new
   build is never refused on an answer from before the move, and nobody can
   spend the site's calls by sending numbers. A look costs one call, and when
   the Deployment names another build, one more for its success and one for
   that build's own Release, which is published before its Deployment is made.
   Somebody entering the world waits on this look for their join pass, so it
   reads only those. It used to read the whole Release list, every page of it
   with every file's record: on 28 Dec 2026 that was 525 Releases and 25 MB,
   eleven seconds, longer than the ten the pass has (PLAY_ANSWER_MS), so the
   first person in after each release or site restart got no pass until the
   launcher asked again a minute later (#10712). */
const ON_ASK_MS = 10 * 1000;
const channelOn = { main: { build: '', tag: '', at: 0, busy: null }, dev: { build: '', tag: '', at: 0, busy: null } };
async function lookChannelOn(channel) {
  const on = await deployedBuild(SETUP_ENVIRONMENTS[channel]);
  if (on.why) return { why: on.why };
  if (!on.tag) return { why: 'no Deployment to ' + SETUP_ENVIRONMENTS[channel] + ' has succeeded' };
  if (on.tag === channelOn[channel].build) return { build: on.tag, tag: channelOn[channel].tag };
  const ahead = channel === 'main' ? 'main-' : '';
  const own = await carriesLauncher(channel, ahead + on.tag);
  if (own.why) return { why: own.why };
  if (own.yes) return { build: on.tag, tag: ahead + on.tag };
  // That build carries no launcher, so the channel is on the one before it:
  // the Releases below it by their tags' names, newest first, to the first
  // that does. A few builds in a row at most go without one.
  const names = await releaseGitHub('/git/matching-refs/tags/' + ahead + 'build-');
  if (names.status !== 200 || !Array.isArray(names.body)) return { why: names.why || 'the tags of ' + channel + ' did not read' };
  const top = buildOrder(on.tag);
  const below = names.body.map((x) => String((x && x.ref) || '').replace(/^refs\/tags\//, ''))
    .filter((t) => SETUP_KINDS[channel].tag.test(t) && t !== ahead + on.tag && buildAtOrBelow(t.slice(ahead.length), top))
    .sort((a, b) => buildAtOrBelow(a.slice(ahead.length), buildOrder(b.slice(ahead.length))) ? 1 : -1);
  for (const tag of below) {
    const r = await carriesLauncher(channel, tag);
    if (r.why) return { why: r.why };
    if (r.yes) return { build: on.tag, tag };
  }
  return { why: 'no Release up to ' + on.tag + ' carries a launcher for ' + channel };
}
function askChannelOn(channel) {
  const c = channelOn[channel];
  if (c.busy) return c.busy;
  c.busy = lookChannelOn(channel).catch((e) => ({ why: String((e && e.message) || e) })).then((v) => {
    c.busy = null;
    if (v.why) { console.error('[thornswood-docs] the launcher ' + channel + ' is on: ' + v.why); return false; }
    if (v.tag !== c.tag) console.log('[thornswood-docs] ' + channel + ' is on launcher ' + v.tag + ' (its server runs ' + v.build + ')');
    c.build = v.build;
    c.tag = v.tag;
    c.at = Date.now();
    return true;
  });
  return c.busy;
}
// The site already reads each server's log. The signed Release puts the
// exact package number beside it before the gamemode loads (#11289). The
// same stamp goes to both channels, so use the server folder, not the
// stamp's channel. A server-only Release can carry an earlier package.
function installedStanding(channel, said) {
  const { SERVER_LOGS } = require('./serverlogs');
  const stamp = readJsonQuiet(path.join(path.dirname(SERVER_LOGS[channel]), 'thornswood-build.json'));
  const need = stamp && stamp.launcherVersion;
  if (!need) return null;
  if (typeof need !== 'string' || !/^1\.3\.[0-9]{1,5}$/.test(need)) return { is: 'unknown' };
  // A launcher we saw installed can keep an existing session through a
  // swap even if GitHub is unavailable when the next renewal arrives.
  nativeSeen[channel + ' ' + need] = { ok: true };
  return need === said ? { is: 'on' } : { is: 'off', need };
}
// How a Velopack launcher number stands to its channel, as { is, need }: 'on',
// 'off' with the number it needs, or 'unknown' when GitHub could not say. With
// GitHub not answering, the number last known to be right is still let in and
// any other is unknown, never refused: the server may have moved to it.
async function launcherStanding(channel, said) {
  const installed = installedStanding(channel, said);
  if (installed) return installed;
  // A separate site or one awaiting its first stamped Release has no package stamp.
  // A swap during either GitHub request still wins over that answer.
  const tag = nativeTag(channel, said);
  const c = channelOn[channel];
  const keep = githubSigned ? LIST_SIGNED_MS : RELEASE_LOOK_MS;
  let known = !!c.at && Date.now() - c.at < keep;
  if (!known) known = await askChannelOn(channel);
  if (known && c.tag !== tag && Date.now() - c.at >= (githubSigned ? ON_ASK_MS : NATIVE_ASK_MS)) known = await askChannelOn(channel);
  const changed = installedStanding(channel, said);
  if (changed) return changed;
  if (c.tag && c.tag === tag) return { is: 'on' };
  return known ? { is: 'off', need: c.tag.replace(/^(?:main-)?build-/, '') } : { is: 'unknown' };
}
/* THE SERVERS' COLLECTION (#5767, #7877). The Main collection number and
   the commit that names it come from the deployed build's signed manifest.
   New-SignedManifest.ps1 reads both the collection and its revision from
   records/collection-plugins.json but writes only the revision for Main.
   The launcher checks the signature (VeloRecord.cs). For the Downloads
   link, read the same record at that exact commit, even when Main reuses
   an older installer. Never take a slug from Dev, the feed or the news. */
const byBuild = new Map();
// Downloads follows the server. Credits follow each channel's installer,
// which can stay on the previous build across a server-only release.
function serverCollection() {
  const setup = newestSetup('main');
  if (!setup || !setup.build) return null;
  const tag = setup.build;
  return buildFact(tag, 'collection', readCollection);
}
function clientCommit(channel) {
  const setup = newestSetup(channel);
  if (!setup || !setup.tag) return null;
  return buildFact(setup.tag.replace(/^main-/, ''), 'client', readClientCommit);
}
// Tags come only from the site's setup list. Share the immutable manifest
// across lookups. A failed record does not hide the other page's result.
function buildFact(tag, key, read) {
  if (!byBuild.has(tag)) byBuild.set(tag, {});
  const build = byBuild.get(tag);
  const cached = build[key];
  if (cached && (!cached.retryAt || Date.now() < cached.retryAt)) return cached.value;
  const entry = { value: null };
  build[key] = entry;
  if (!build.manifest) {
    build.manifest = readBuildManifest(tag).catch((error) => {
      delete build.manifest;
      throw error;
    });
  }
  build.manifest.then(read).then((value) => {
    entry.value = value;
    if (key === 'collection') {
      console.log('[thornswood-docs] main runs ' + tag + ', collection revision ' + (value ? value.revision : 0));
    }
  }, (e) => {
    entry.retryAt = Date.now() + (githubSigned ? LIST_SIGNED_MS : RELEASE_LOOK_MS);
    console.error('[thornswood-docs] ' + key + ' of ' + tag + ': ' + e.message);
  });
  return null;
}
async function readBuildManifest(tag) {
  const where = await releaseAsset(tag, 'manifest.json');
  if (!where.url) throw new Error(where.missing ? 'it has no manifest.json' : (where.why || 'its manifest.json could not be found'));
  const text = await new Promise((resolve, reject) => {
    const req = https.get(where.url, { headers: { 'user-agent': 'thornswood-site' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('GitHub\'s storage answered ' + res.statusCode)); return; }
      let out = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { out += d; if (out.length > 1048576) req.destroy(new Error('manifest.json is over 1 MB')); });
      res.on('end', () => resolve(out));
      res.on('error', reject);
    });
    req.setTimeout(10000, () => req.destroy(new Error('GitHub\'s storage did not answer inside ten seconds')));
    req.on('error', reject);
  });
  const doc = JSON.parse(text);
  if (!doc || doc.tag !== tag || doc.schema !== 1 || doc.repo !== RELEASE_REPO ||
      typeof doc.commit !== 'string' || !/^[0-9a-f]{40}$/.test(doc.commit)) {
    throw new Error('its manifest.json does not identify this Release and commit');
  }
  return doc;
}
async function readRecord(doc, path) {
  const answer = await releaseGitHub('/contents/' + path + '?ref=' + doc.commit);
  const file = answer.body;
  if (answer.status !== 200 || !file || file.path !== path || file.type !== 'file' ||
      file.encoding !== 'base64' || typeof file.content !== 'string') {
    throw new Error(answer.why || path + ' could not be read');
  }
  return JSON.parse(Buffer.from(file.content, 'base64').toString('utf8').replace(/^\uFEFF/, ''));
}
async function readCollection(doc) {
  const revision = doc.collectionRevision;
  if (revision === undefined) return null; // Releases from before #5767.
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('invalid collection revision');
  const path = 'records/collection-plugins.json';
  const record = await readRecord(doc, path);
  if (!record || record.version !== 1 || record.revision !== revision ||
      typeof record.collection !== 'string' || !/^[A-Za-z0-9]+$/.test(record.collection)) {
    throw new Error('the collection record does not match the manifest');
  }
  return { slug: record.collection, revision };
}
// The launcher embeds client-build.json. Its abbreviated commit must
// identify the same source as the full engine pin (EnginePin.ps1).
async function readClientCommit(doc) {
  const client = await readRecord(doc, 'records/client-build.json');
  if (!client || client.fork !== 'https://github.com/ThornswoodRP/skymp' ||
      typeof client.forkCommit !== 'string' || !/^[0-9a-f]{7,40}$/.test(client.forkCommit)) {
    throw new Error('invalid client build record');
  }
  const path = 'engine/skymp';
  const answer = await releaseGitHub('/contents/' + path + '?ref=' + doc.commit);
  const pin = answer.body;
  if (answer.status !== 200 || !pin || pin.type !== 'submodule' || pin.path !== path ||
      pin.submodule_git_url !== client.fork + '.git' || typeof pin.sha !== 'string' ||
      !/^[0-9a-f]{40}$/.test(pin.sha) || !pin.sha.startsWith(client.forkCommit)) {
    throw new Error(answer.why || 'the engine pin does not match the client build');
  }
  return pin.sha;
}
/* ---- end release copies ---- */

Object.assign(module.exports, { DEPLOYED_BUILD, releaseCopies });
