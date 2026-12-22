'use strict';
/*
  test-4314-config-keys.js

      node tests/test-4314-config-keys.js

  #4314. launcher/app/ARCHITECTURE.md's Config section named only some of
  config.json's keys, and launcher/config.example.json was not Config.cs's defaults.
  Both have since been brought to Config.cs, but the table said Settings has
  a checkbox for AutoJoin, which has none: Shell.cs sets a false back to true
  at every start. This holds the table and the example to Config.cs:

    A  every key Config.cs writes to config.json has a row, and no row names a
       key Config.cs does not have; the count in words is the row count;
    B  launcher/config.example.json has the same keys, each at its Config.cs default
       where Config.cs gives one plainly;
    C  a row that says Settings sets a key names a key the launcher writes
       outside Config.cs, and AutoJoin's row says Settings does not;
    D  the environment, registry and switch reads are listed, and VoiceAuto
       is gone.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
function yes(what, ok, why) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what + (why ? '\n      ' + why : '')); }
}

const cs = read('launcher/app/Config.cs').split(/\n\s*public (?:sealed )?class (?!Config\b)/)[0];
const keys = {};
for (const m of cs.matchAll(/\[JsonInclude(?:, JsonPropertyName\("(\w+)"\))?\]\s*public ([\w?\[\]]+) (\w+)(?: = ([^;]+))?;/g)) {
  keys[m[1] || m[3]] = m[4] === undefined ? null : m[4].trim();
}
const names = Object.keys(keys);
const doc = read('launcher/app/ARCHITECTURE.md');
const rows = {};
for (const m of doc.matchAll(/^\| `(\w+)` \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)) { rows[m[1]] = { def: m[2].trim(), set: m[4].trim() }; }
const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
function inWords(n) {
  const tens = ['', '', 'twenty', 'thirty', 'forty'];
  return n <= 10 ? WORDS[n] : n < 20 ? ['eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'][n - 11] : tens[Math.floor(n / 10)] + (n % 10 ? '-' + WORDS[n % 10] : '');
}

// ---- A ----------------------------------------------------------------------
yes('A  Config.cs has keys to read (' + names.length + ')', names.length > 20);
const missing = names.filter((k) => !rows[k]);
const extra = Object.keys(rows).filter((k) => !(k in keys));
yes('A  every Config.cs key has a row', missing.length === 0, missing.join(', '));
yes('A  no row names a key Config.cs lacks', extra.length === 0, extra.join(', '));
yes('A  the table says how many there are (' + inWords(names.length) + ')', doc.includes('The ' + inWords(names.length) + ' keys in `config.json`'));

// ---- B ----------------------------------------------------------------------
const ex = JSON.parse(read('launcher/config.example.json'));
const exKeys = Object.keys(ex);
yes('B  launcher/config.example.json has the same keys as Config.cs',
  exKeys.length === names.length && names.every((k) => k in ex), names.filter((k) => !(k in ex)).concat(exKeys.filter((k) => !(k in keys))).join(', '));
const off = names.filter((k) => {
  const d = keys[k];
  if (d === null || !/^(?:"[^"]*"|true|false|null|-?\d+)$/.test(d)) { return false; }
  return JSON.stringify(ex[k]) !== (/^"/.test(d) ? d : JSON.stringify(JSON.parse(d)));
});
yes('B  and each plain default matches', off.length === 0, off.join(', '));

// ---- C ----------------------------------------------------------------------
const app = fs.readdirSync(path.join(ROOT, 'launcher', 'app')).filter((f) => /\.cs$/.test(f) && f !== 'Config.cs')
  .map((f) => read('launcher/app/' + f)).join('\n');
const saysYes = Object.keys(rows).filter((k) => /^Yes/.test(rows[k].set));
const unwritten = saysYes.filter((k) => !new RegExp('\\.' + k + '\\s*=[^=]').test(app));
yes('C  every key the table says Settings sets is written outside Config.cs (' + saysYes.length + ')', unwritten.length === 0, unwritten.join(', '));
yes('C  AutoJoin is forced on at every start', /if \(!cfg\.AutoJoin\) \{ cfg\.AutoJoin = true;/.test(app));
yes('C  and its row says Settings does not set it', !!rows.AutoJoin && /^No/.test(rows.AutoJoin.set));
yes('C  there is no AutoJoin checkbox', !/AutoJoin/.test(read('launcher/app/MainWindow.axaml')));

// ---- D ----------------------------------------------------------------------
yes('D  the environment variables, registry reads and switches are listed',
  /Environment variables and registry reads outside `config\.json`/.test(doc) && /WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS/.test(doc) &&
  /HKCU\\Software\\Valve\\Steam/.test(doc) && /`-root <path>`/.test(doc) && /`-uninstall`/.test(doc));
yes('D  VoiceAuto is gone from Config.cs, the example and the table', !('VoiceAuto' in keys) && !('VoiceAuto' in ex) && !rows.VoiceAuto);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
