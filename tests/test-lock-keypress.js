// test-lock-keypress.js
//
// #615 leftovers: /lock is a key press logged as /lock, and a turned lock is
// not said in the chat.
//
// Since #1637 the same key claims, locks or unlocks the door just opened, as
// its line says, and cuts a key at a forge; it sends the word and the id
// under the crosshair. tests/test-1637-door-gui.js drives that whole path.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..');
const fs = require('fs');
const path = require('path');
const CR = String.fromCharCode(13);
const read = function (p) { return fs.readFileSync(p, 'utf8').split(CR).join(''); };

const FRONT = read(path.join(REPO_DIR, 'game', 'plugins', 'thornswood-front.js'));
const GM = read(path.join(REPO_DIR, 'game', 'gamemode.js'));
const INI = read(path.join(REPO_DIR, 'launcher', 'Thornswood.ini'));
const SETTINGS = read(path.join(REPO_DIR, 'game', 'ui', 'thornswood-settings.js'));

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

yes('Thornswood.ini has LockKey = 45', /^\s*LockKey\s*=\s*45\s*$/m.test(INI));
yes('Settings in the game has a row for LockKey, at 45',
    /\['LockKey', '/.test(SETTINGS) && require('./fixtures/front-keys.js')(FRONT).keys().LockKey === 45);
yes('front reads LockKey with default 45', /iniNumber\(ini, 'LockKey', 45\)/.test(FRONT));
yes('front has lockPress', /function lockPress\(\)/.test(FRONT));
yes('lockPress tells the server the line\'s word and the id under the crosshair',
    /tellServer\('\/' \+ sig\)/.test(FRONT) && /const sig = now\.verb \+ ' ' \+ now\.hex;/.test(FRONT));
yes('the key handler runs lockPress for LOCK_KEY', /code === LOCK_KEY && lockPress\(\)/.test(FRONT));

const setAt = GM.indexOf('function setLock(actorId, profileId, toProfile, on)');
const setBody = setAt >= 0 ? GM.slice(setAt, GM.indexOf('\n  }\n', setAt)) : '';
yes('setLock is in the gamemode', setAt >= 0);
// Patrick, 28 Dec 2026: the door shows it is locked or unlocked, so the chat
// does not say it. game/tests/test-2256-locked-for-everyone.js drives it.
yes('setLock says nothing in the chat once the lock has turned',
    /buildingLocked\(building, at\) === !!on/.test(setBody) &&
    !/toProfile/.test(setBody.slice(setBody.indexOf("on ? 'locked' : 'unlocked', 'by'"))));

console.log('');
console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;