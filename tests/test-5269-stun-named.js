// test-5269-stun-named.js
//
//     node tests\test-5269-stun-named.js
//
// #5269. Every voice client asks a STUN server for its own public address
// before it connects to anybody: the voice service hands one out
// (voice/voice-server.js), and the game's voice page and the launcher start
// from the same one. That server is Google's, so Google sees each person's
// address each time voice connects them, and the privacy page did not say so.
//
// This reads the STUN hosts out of the three places that name one and holds
// the privacy page to naming each, with the operator's own privacy policy
// when the host is Google's. A host added to the code later and not to the
// page fails it. Reads files only.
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

const SOURCES = ['voice/voice-server.js', 'game/ui/thornswood-voice.js', 'launcher/app/VoiceSession.cs'];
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
for (const f of SOURCES) {
  const h = stunHosts(read(f));
  yes(f + ' names a STUN server (' + h.join(', ') + ')', h.length > 0);
  h.forEach((x) => { if (hosts.indexOf(x) < 0) hosts.push(x); });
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
