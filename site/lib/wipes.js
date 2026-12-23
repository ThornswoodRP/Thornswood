/*
  Wipe requests (scripts\ops\Wipe-Saves.ps1, #7498), taken before anything
  the site answers reads a server's list of characters.
*/

'use strict';

// Its function, given before it loads any other module, so a module that
// needs this one back finds it (a function is there from the top of its
// file).
module.exports = { takeWipeRequests };

const fs     = require('fs');
const path   = require('path');
const { DATA } = require('./base');
const { jsonFile, putJson } = require('./store');
const { LINKED } = require('./discord');
const chars = require('./characters');

// ==== thornswood wipe requests ====
/*
  A WIPE EMPTIES EVERY ACCOUNT'S LIST FOR THAT SERVER (#7498).

  Wipe-Saves.ps1 sets a server's world aside and starts it over. The site
  keeps each account's list of that server's characters in linked.json
  (site\lib\characters.js), and until 13 Dec 2026 the wipe never touched
  it, so the launcher's menu and the door still named every character of
  the world set aside. The wipe does not write linked.json itself: the site
  writes it all day, and a file one process writes while another rewrites
  it loses one of the two (Delete-Person.ps1 leaves the site's files to the
  site for the same reason, #2758). So for each server it set aside, once
  everything moved, it leaves a request in data\wipe-requests:

      main-20261213-140500.json    {"server":"main","stamp":"20261213-140500","at":1797195900000}

  at is when the request was written, on the box's clock, which is the
  site's. The site takes every request there before it listens, and again
  as an ask comes in for either door (/api/allowed, /dev/api/allowed) or the
  launcher's menu (/api/play/characters), before that route reads
  linked.json (handle, in serve.js), so a wipe holds from the first thing
  either asks after it, with no restart of the site. Taking one is
  chars.wipe for its server, oldest first, then one write of linked.json,
  read and written with nothing awaited between, and then the request is
  deleted. A request taken twice, because its delete did not take, changes
  nothing the second time (chars.wipe keeps the stamp).

  A file there that is not a request is said once and left as it is. A
  linked.json that will not read is never written over (putJson refuses a
  held file that is broken, #2180), so the requests wait for the next ask.
  The log says counts and never a Discord id or a profile id.

  UNDOING ONE (#8959). Wipe-Saves.ps1 -Undo <stamp> sets the fresh world
  aside under a stamp of its own and puts back the world <stamp> set aside.
  Its request is the same file with what it undoes beside it:

      main-20261214-090000.json    {"server":"main","stamp":"20261214-090000","at":...,"undoes":"20261213-140500"}

  and taking it is chars.unwipe: what the fresh world made goes under the
  undo's stamp, as a wipe takes it, and each list kept under undoes is put
  back. A wipe keeps each list for as long as the world it set aside is
  kept, 30 days (#3620); after that chars.forgetWipeDetail takes the list
  off and only the ids stay. That trim is asked here too, at most once an
  hour, and writes linked.json only when it took something.
*/
const WIPES = path.join(DATA, 'wipe-requests');
const TRIM_EVERY_MS = 3600000;
const wipeSaid = new Set();
let trimmedAt = 0;
function takeWipeRequests() {
  const say = (m) => { if (!wipeSaid.has(m)) { wipeSaid.add(m); console.log('[thornswood-docs] wipe requests: ' + m); } };
  const now = Date.now();
  const trim = now - trimmedAt >= TRIM_EVERY_MS;
  let names = [];
  try { names = fs.readdirSync(WIPES); }
  catch (e) {
    if (e.code !== 'ENOENT') say('the folder could not be listed (' + e.code + '), so no request was taken');
  }
  const reqs = [];
  for (const n of names.filter((x) => /\.json$/i.test(x)).sort()) {
    let r = null;
    try { r = JSON.parse(fs.readFileSync(path.join(WIPES, n), 'utf8').replace(/^﻿/, '')); }
    catch (e) { say(n + ' will not read, so it is left as it is'); continue; }
    if (!r || typeof r !== 'object' || (r.server !== 'main' && r.server !== 'dev') || typeof r.stamp !== 'string' ||
        !/^\d{8}-\d{6}$/.test(r.stamp) || !Number.isSafeInteger(r.at) || r.at <= 0 || n !== r.server + '-' + r.stamp + '.json' ||
        ('undoes' in r && (typeof r.undoes !== 'string' || !/^\d{8}-\d{6}$/.test(r.undoes) || r.undoes === r.stamp))) {
      say(n + ' is not a wipe request, so it is left as it is');
      continue;
    }
    reqs.push({ n, r });
  }
  if (!reqs.length && !trim) return;
  reqs.sort((a, b) => a.r.at - b.r.at);
  const linked = jsonFile(LINKED, {});
  const took = [];
  for (const { r } of reqs) {
    if (r.undoes) {
      const n = chars.unwipe(linked, r.server, r.undoes, r.stamp, r.at);
      took.push('the ' + r.server + ' undo of the wipe of ' + r.undoes + ' put back ' + n.characters + ' character(s) on ' + n.accounts + ' account(s)' +
                (n.later ? ', and left ' + n.later + ' list(s) a later wipe took' : '') +
                (n.unkept ? ', and could not put back ' + n.unkept + ' list(s) that wipe kept no copy of' : ''));
    } else {
      const n = chars.wipe(linked, r.server, r.stamp, r.at);
      took.push('the ' + r.server + ' wipe of ' + r.stamp + ' took ' + n.characters + ' character(s) off ' + n.accounts + ' account(s)');
    }
  }
  const trimmed = trim ? chars.forgetWipeDetail(linked, now) : 0;
  if (!reqs.length && !trimmed) { trimmedAt = now; return; }
  if (!putJson(LINKED, linked)) {
    say('linked.json was not written, so ' + reqs.length + ' request(s) wait for the next ask');
    return;
  }
  if (trim) trimmedAt = now;
  for (const t of took) console.log('[thornswood-docs] wipe requests: ' + t);
  if (trimmed) console.log('[thornswood-docs] wipe requests: ' + trimmed + ' wiped list(s) past their 30 days kept only their numbers');
  for (const { n } of reqs) {
    try { fs.unlinkSync(path.join(WIPES, n)); }
    catch (e) { if (e.code !== 'ENOENT') say(n + ' was taken but could not be deleted (' + e.code + '); taking it again changes nothing'); }
  }
}
// ==== end thornswood wipe requests ====
