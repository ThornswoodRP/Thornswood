'use strict';
/*
  test-4894-gamemode-only-help.js

      node tests/test-4894-gamemode-only-help.js

  #4894. Deploy-Server.ps1's GAMEMODE ONLY header said -GamemodeOnly sends
  Thornswood-Content.esp "when its size is not the box's copy's". The code
  goes through every plugin of ours (RepoPlugins.ps1): it sends the content
  plugin when the box has none or holds other bytes, by size and sha256,
  and makes Thornswood-Last.esp on the box from its recipe. And the header's
  refusals named only the server-build record, though the code also refuses
  when the live load order does not end with Thornswood-Last.esp.

    A  what the code does, read from Deploy-Server.ps1 and RepoPlugins.ps1;
    B  the header says each of those things;
    C  the check sees the old line.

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

const ds = read('scripts/deploy/Deploy-Server.ps1');
const ours = (/^\$ThornswoodRepoPlugins = @\(([^)]*)\)/m.exec(read('scripts/release/RepoPlugins.ps1')) || ['', ''])[1];

// ---- A: what the code does --------------------------------------------------
yes('A  our plugins are Thornswood-Content.esp and Thornswood-Last.esp (' + ours + ')',
  ours === "'Thornswood-Content.esp', 'Thornswood-Last.esp'");
yes('A  -GamemodeOnly goes through every plugin of ours', /foreach \(\$ownName in \$ThornswoodRepoPlugins\) \{/.test(ds));
yes('A  and sends one when the box has none, or other bytes by size and sha256',
  /if \(\$boxPlugin\.Bytes -lt 0\) \{\s*\n\s*\$sendPlugins \+= \$own/.test(ds) &&
  /elseif \(-not \(Test-ThornswoodContentSame \$boxPlugin \$mine\.Bytes \$mine\.Sha\)\) \{\s*\n\s*\$sendPlugins \+= \$own/.test(ds));
yes('A  Thornswood-Last.esp is made on the box from the recipe when the box lacks its bytes',
  /if \(-not \(Test-ThornswoodContentSame \$boxLast \$lastWant\.Bytes \$lastWant\.Sha\)\) \{\s*\n\s*\$makeLast = \$true/.test(ds));
yes('A  it refuses when the live load order does not end with Thornswood-Last.esp',
  /\$liveOrder\[-1\] -ine 'Thornswood-Last\.esp'\) \{\s*\n\s*throw \('the live load order does not end with Thornswood-Last\.esp, and -GamemodeOnly changes no setting/.test(ds));

// ---- B: the header ----------------------------------------------------------
const help = ds.split('#>')[0];
const section = (help.split('GAMEMODE ONLY (#1089).')[1] || '').split('FROM THE STORE')[0].replace(/\s+/g, ' ');
yes('B  the GAMEMODE ONLY section is found', section.length > 0);
yes('B  it names every plugin of ours', /every plugin of ours \(RepoPlugins\.ps1\)/.test(section) &&
  /Thornswood-Content\.esp from the repository/.test(section) && /Thornswood-Last\.esp made on the box from its recipe/.test(section));
yes('B  and the rule: none on the box, or other bytes by size and sha256', /when the box has none or holds other bytes, by size and sha256/.test(section));
yes('B  and the Thornswood-Last.esp refusal', /It refuses too when the live load order does not end with Thornswood-Last\.esp/.test(section));

// ---- C: the old line --------------------------------------------------------
const OLD = /when its size is not the box's copy's/;
yes('C  the old line is gone', !OLD.test(section));
yes('C  the check sees it', OLD.test("and Thornswood-Content.esp into plugins when its size is not the box's copy's (the rule the full deploy uses);"));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
