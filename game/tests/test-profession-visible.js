// test-profession-visible.js
//
// The client can see its own profession, and is not told it in the chat.
//
// WHY. Issue #509. The chargen property was made invisible to its owner, so a
// character with a trade on it was shown no trade at all. It is now made
// the same as the character property the K panel reads: seen by its owner,
// not by neighbours.
//
// The login also said the profession in the chat, to prove that route. It is
// proven, and the K panel shows the profession, so the line is gone (#10733).
//
// This cuts ensureProperties out of gamemode.js and drives it with a stand-in
// mp.
//
// Read only.
const REPO_DIR = require('path').join(__dirname, '..', '..'); // this harness is in game\tests\, the repository is two folders up
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const standInEngine = require('../../tests/stand-in-engine');
const SRC = process.env.GAMEMODE ||
            path.join(REPO_DIR, 'game', 'gamemode.js');
const CR = String.fromCharCode(13);
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}
function done() {
  console.log('');
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
}

/** A top level function, from its first line to the brace that closes it. */
function cut(head) {
  const a = src.indexOf(head);
  if (a < 0) return null;
  const b = src.indexOf('\n}\n', a);
  return b < 0 ? null : src.slice(a, b + 3);
}

// ------------------------------------------------ the property is visible --

const ensure = cut('function ensureProperties() {');
yes('gamemode.js still has ensureProperties', ensure !== null);
if (!ensure) done();
else {

const made = {};
const propBox = {
  mp: standInEngine({ makeProperty: function (name, opts) { made[name] = opts; } }),
  CHARGEN_PROPERTY: 'thornswoodChargen',
  DEPOSIT_PROPERTY: 'thornswoodDeposit', SWING_PROPERTY: 'thornswoodSwing',
  PUTBACK_PROPERTY: 'thornswoodPutBack',
  ALERT_PROPERTY: 'thornswoodAlert',
  swingScript: function () { return ''; },
  putBackScript: function () { return ''; }, alertScript: function () { return ''; }
};
vm.runInNewContext(ensure + '\nensureProperties();', propBox,
                   { filename: 'gamemode.js ensureProperties' });

const chargen = made.thornswoodChargen;
yes('the chargen property is made', !!chargen);
if (!chargen) done();
else {

// What the character property (the one the K panel reads, and the one the
// skill property became) is made with, read from its own makeProperty call.
const charAt = src.indexOf('mp.makeProperty(CHAR_PROPERTY, {');
const charOpts = charAt < 0 ? '' : src.slice(charAt, src.indexOf('});', charAt));
const ownerMatch = /isVisibleByOwner:\s*(true|false)/.exec(charOpts);
const neighMatch = /isVisibleByNeighbors:\s*(true|false)/.exec(charOpts);
yes('the character property is still made with both flags', !!ownerMatch && !!neighMatch);
if (!ownerMatch || !neighMatch) done();
else {

yes('the chargen property is seen by its owner',
    chargen.isVisibleByOwner === true);
yes('the same as the character property (owner ' + ownerMatch[1] + ')',
    String(chargen.isVisibleByOwner) === ownerMatch[1]);
yes('and, like it, by no neighbour (neighbours ' + neighMatch[1] + ')',
    chargen.isVisibleByNeighbors === false &&
    String(chargen.isVisibleByNeighbors) === neighMatch[1]);

// ------------------------------------------------- and it is not said --

// Taken out of the login on 28 Dec 2026 (#10733): the K panel shows it.
yes('nobody is told their own profession in the chat as they arrive',
    src.indexOf('Your profession: ') < 0);

done();
}}}
