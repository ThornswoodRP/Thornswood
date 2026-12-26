'use strict';
/*
  test-4891-caddy-comments.js

      node tests/test-4891-caddy-comments.js

  #4891. scripts/deploy/Caddyfile said it "matches the live one as of 18
  September", though blocks went in after that (the headers on 27 Oct among
  them), and that "Setup-Domain.ps1 writes a Caddyfile without" the voice
  blocks, though Setup-Domain.ps1 sends this tracked file and refuses one
  without them.

    A  Setup-Domain.ps1 sends the tracked file, refuses it without the voice
       blocks, and -TaskOnly skips sending it;
    B  the Caddyfile says the live one is this file as of the last full
       Setup-Domain.ps1 run, that -TaskOnly sends nothing, and that
       Setup-Domain.ps1 refuses a Caddyfile without the voice blocks;
    C  the check sees the old lines.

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

const sd = read('scripts/deploy/Setup-Domain.ps1');
const caddy = read('scripts/deploy/Caddyfile');
const comments = caddy.split('\n').filter((l) => /^#/.test(l)).map((l) => l.replace(/^# ?/, '')).join(' ').replace(/\s+/g, ' ');

// ---- A: what Setup-Domain does ----------------------------------------------
yes('A  Setup-Domain.ps1 sends the tracked Caddyfile', /\$tracked = Join-Path \$Here 'Caddyfile'/.test(sd));
const need = (/foreach \(\$need in @\(([^)]*)\)\) \{\s*\n\s*if \(\$caddyfile\.IndexOf\(\$need\) -lt 0\) \{ throw [^\n]*Nothing was sent/.exec(sd) || ['', ''])[1];
yes('A  and refuses one without the voice blocks', /'handle_path \/voice\/\*'/.test(need) && /'handle_path \/voice-dev\/\*'/.test(need));
yes('A  -TaskOnly skips the one time setup, the Caddyfile with it', /if \(-not \$TaskOnly\) \{/.test(sd) && sd.indexOf('if (-not $TaskOnly) {') < sd.indexOf("$tracked = Join-Path $Here 'Caddyfile'"));

// ---- B: what the Caddyfile says ---------------------------------------------
yes('B  the live one is this file as of the last full Setup-Domain.ps1 run',
  /the live one is this file as it stood at the last full Setup-Domain\.ps1 run \(-TaskOnly sends nothing\)/.test(comments));
yes('B  Setup-Domain.ps1 refuses a Caddyfile without the voice blocks',
  /Take these blocks out and voice is gone, which is why Setup-Domain\.ps1 refuses to send a Caddyfile without them/.test(comments));

// ---- C: the old lines -------------------------------------------------------
const OLD_DATE = /matches the live one as of/;
const OLD_WRITES = /Setup-Domain\.ps1 writes a Caddyfile without them/;
yes('C  the old lines are gone', !OLD_DATE.test(comments) && !OLD_WRITES.test(comments));
yes('C  the check sees them', OLD_DATE.test('This is the reference copy and it matches the live one as of 18 September.') &&
  OLD_WRITES.test('Take these blocks out (Setup-Domain.ps1 writes a Caddyfile without them) and voice is gone.'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
