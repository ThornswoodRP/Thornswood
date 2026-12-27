// test-5269-stun-named.js
//
//     node tests/test-5269-stun-named.js
//
// #5269. The launcher's voice client asks a STUN server for its own public
// address before it connects to anybody: the voice service hands one out
// (voice/voice-server.js), and the launcher starts from the same one. That
// server is Google's, so Google sees each person's address each time voice
// connects them, and the privacy page did not say so.
//
// This reads the STUN hosts out of the voice service, the launcher and the
// game's pages and plugins, and holds the privacy page to naming each, with
// the operator's own privacy policy when the host is Google's. A host added
// to that code later and not to the page fails it. Reads files only.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// The hosts of every stun: url in a text.
function stunHosts(text) {
  const out = [];
  for (const m of String(text).matchAll(/['"]stuns?:([A-Za-z0-9.-]+)(?::\d+)?['"]/g)) {
    if (out.indexOf(m[1].toLowerCase()) < 0) out.push(m[1].toLowerCase());
  }
  return out;
}
// Whether the page names that host, and Google's policy when it is Google's.
function named(page, host) {
  const flat = page.replace(/\s+/g, ' ');
  if (flat.indexOf(host) < 0) return false;
  if (/(^|\.)google\.com$/.test(host)) return /\(https:\/\/policies\.google\.com\/privacy\)/.test(flat);
  return true;
}

const hosts = [];
const from = {};
for (const folder of ['voice', 'launcher/app', 'game/ui', 'game/plugins']) {
  for (const n of fs.readdirSync(path.join(ROOT, folder)).sort()) {
    if (!/\.(js|cs)$/.test(n)) continue;
    for (const h of stunHosts(read(folder + '/' + n))) {
      (from[folder + '/' + n] = from[folder + '/' + n] || []).push(h);
      if (hosts.indexOf(h) < 0) hosts.push(h);
    }
  }
}
// The two that name one today, so a scan that stops finding them says so.
for (const f of ['voice/voice-server.js', 'launcher/app/VoiceSession.cs']) {
  yes(f + ' names a STUN server (' + (from[f] || []).join(', ') + ')', !!from[f]);
}
const page = read('site/data/site/privacy.md');
for (const h of hosts) {
  yes('the privacy page names ' + h + (/google\.com$/.test(h) ? ', with Google\'s privacy policy' : ''), named(page, h));
}
const flat = page.replace(/\s+/g, ' ');
yes('its short version says Google sees your address when voice connects',
    /## The short version[\s\S]*?Google[\s\S]*?## /.test(page) && /Google's address server sees yours when voice connects/.test(flat));

// The check itself.
yes('it would catch a STUN host the page does not name',
    stunHosts("var ICE = [{ urls: 'stun:stun.example.net:3478' }];").join() === 'stun.example.net' &&
    !named(page, 'stun.example.net'));
yes('and a Google host named without Google\'s policy',
    !named('stun.l.google.com is asked', 'stun.l.google.com'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
