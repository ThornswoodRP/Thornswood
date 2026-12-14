'use strict';
/*
  test-4873-remirror-comment.js

      node tests/test-4873-remirror-comment.js

  #4873. The comment above Ship.ps1's host feed remirror said "What both
  calls give it: the same channel, the same install, the same staging folder,
  one half each. The remirror works its own clone out from the channel".
  Since #907 there is no clone: the remirror puts this machine's working copy
  of the feed, received from the VPS, on the site. Ship makes one call, with
  -Only Remirror, and Publish-PostShip.ps1 uses no staging folder.

    A  what is true: Ship makes one Publish-PostShip call, -Only Remirror;
       Publish-PostShip uses neither -Root nor -DistRoot past its param block;
       the remirror works from the received working copy;
    B  the comment says each of those things;
    C  the check sees the old comment.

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

const ship = read('scripts/release/Ship.ps1');
const post = read('scripts/release/Publish-PostShip.ps1');
const feed = read('scripts/deploy/Remirror-Site-Feed.ps1');

// ---- A: what is true --------------------------------------------------------
const calls = ship.match(/Invoke-PostShip '[^']*' 'Publish-PostShip\.ps1' [^\n]*/g) || [];
yes('A  Ship makes one Publish-PostShip call (' + calls.length + ')', calls.length === 1);
yes('A  and it is -Only Remirror', calls.length === 1 && /@\{ Only = 'Remirror' \}/.test(calls[0]));
const body = post.split(/\nparam\(/)[1] || '';
const afterParams = body.slice(body.indexOf('\n)') + 2);
yes('A  Publish-PostShip uses neither -Root nor -DistRoot past its param block',
  !!afterParams && !/\$Root\b/.test(afterParams) && !/\$DistRoot\b/.test(afterParams));
yes('A  the remirror works from this machine\'s working copy, received from the VPS since #907',
  /this machine's working copy of the feed/.test(feed) && /SINCE #907 THE VPS IS WHERE THE FEED LIVES/.test(feed));

// ---- B: the comment ---------------------------------------------------------
const at = ship.indexOf("$postArgs = @{");
const comment = ship.slice(ship.lastIndexOf('\n\n', at), at).split('\n').filter((l) => /^#/.test(l)).map((l) => l.replace(/^# ?/, '')).join(' ');
yes('B  the comment above the call is found', comment.length > 0);
yes('B  it says one call, -Only Remirror', /One call, -Only Remirror/.test(comment));
yes('B  and that there is no clone, but the received working copy', /there is no clone/.test(comment) && /working copy of the feed, received from the VPS/.test(comment));
yes('B  and that Publish-PostShip uses neither -Root nor -DistRoot', /-Root and -DistRoot go along only because Publish-PostShip\.ps1 still declares them; it uses neither/.test(comment));

// ---- C: the old comment -----------------------------------------------------
const OLD = /both calls|one half each|works its own clone|staging folder/i;
yes('C  the old comment is gone', !OLD.test(comment), comment);
yes('C  the check sees it', OLD.test('What both calls give it: the same channel, the same install, the same staging folder, one half each. The remirror works its own clone out from the channel, so nothing here passes it one.'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
