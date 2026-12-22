// test-4707-typed-names.js
//
//     node tests/test-4707-typed-names.js
//
// #4707: a name typed at the enchanting table could claim a condition or a
// quality tier. A piece's condition and its crude or masterwork make are on
// the end of its name, "Iron Dagger (Masterwork) (85%)", and the engine's
// damage formula and the woven and lined marks read them off the equipment
// record, which kept whatever name the game reported. The cause is fixed in
// the fork: each entry of an equipment report takes the name of a stack the
// server's pack holds of it (Equipment::TakeNamesFromPack, called from
// ActionListener::OnUpdateEquipment), and the fork's unit test
// EquipmentNamesFromPackTest.cpp shows a dagger typed "(Masterwork) (120%)"
// hitting at its real condition and as fine.
//
// With that, the needs block's woven mark and the maneuvers block's lined
// mark no longer skip an enchanted garment: that skip was there only
// because a typed name reached them, and since #4608 a woven garment keeps
// its name through enchanting, so the skip took the mark off a real one.
//
// The engine half is the fork's own unit test; this checks the gamemode half:
//   W  wovenWorn and wovenArmour, out of the built game/gamemode.js, count an
//      enchanted woven or lined garment and nothing without the mark.
'use strict';

const fs = require('fs');
const path = require('path');

const REPO_DIR = path.join(__dirname, '..');
const CR = String.fromCharCode(13);
const SRC = process.env.GM || path.join(REPO_DIR, 'game', 'gamemode.js');
const src = fs.readFileSync(SRC, 'utf8').split(CR).join('');

let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

// W. The marks, run out of the built gamemode.
function fnSource(name) {
  const at = src.indexOf('function ' + name + '(');
  if (at < 0) { return null; }
  let depth = 0;
  for (let i = src.indexOf('{', at); i < src.length; i++) {
    if (src[i] === '{') { depth++; }
    else if (src[i] === '}') { depth--; if (depth === 0) { return src.slice(at, i + 1); } }
  }
  return null;
}

const ENCHANTED = 0xff800123;
function garment(name, enchanted) {
  const e = { baseId: 0x1be1b, count: 1, worn: true };
  if (name) { e.name = name; }
  if (enchanted) { e.enchantmentId = ENCHANTED; }
  return e;
}

const wovenWornSrc = fnSource('wovenWorn');
const markMatch = /woven:\s*\{[^}]*mark:\s*'([^']+)'/.exec(src);
yes('W the needs block\'s wovenWorn and its mark are in the gamemode', !!wovenWornSrc && !!markMatch);
if (wovenWornSrc && markMatch) {
  const wovenWorn = (worn) => new Function('NEEDS', 'wornEntries',
    wovenWornSrc + '\nreturn wovenWorn(1);')({ wear: { woven: { mark: markMatch[1] } } }, () => worn);
  const mark = markMatch[1];
  yes('W an enchanted woven garment is woven', wovenWorn([garment(mark + 'Fine Clothes', true)]) === true);
  yes('W a woven garment is woven', wovenWorn([garment(mark + 'Fine Clothes', false)]) === true);
  yes('W an enchanted garment without the mark is not', wovenWorn([garment('Fine Clothes (85%)', true)]) === false);
  yes('W a woven garment carried, not worn, is not', wovenWorn([Object.assign(garment(mark + 'Fine Clothes', true), { worn: false })]) === false);
}

const wovenArmourSrc = fnSource('wovenArmour');
const linedMatch = /var WOVEN = \{ mark: '([^']+)', less: ([0-9.]+) \}/.exec(src);
yes('W the maneuvers block\'s wovenArmour and its mark are in the gamemode', !!wovenArmourSrc && !!linedMatch);
if (wovenArmourSrc && linedMatch) {
  const WOVEN = { mark: linedMatch[1], less: Number(linedMatch[2]) };
  const wovenArmour = (worn) => new Function('WOVEN', 'personOf', 'wornBy',
    wovenArmourSrc + '\nreturn wovenArmour(1);')(WOVEN, () => true, () => worn);
  yes('W an enchanted lined garment gives back its share', wovenArmour([garment(WOVEN.mark + 'Fine Clothes', true)]) === WOVEN.less);
  yes('W a lined garment gives back its share', wovenArmour([garment(WOVEN.mark + 'Fine Clothes', false)]) === WOVEN.less);
  yes('W an enchanted garment without the mark gives back nothing', wovenArmour([garment('Fine Clothes', true)]) === 0);
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
