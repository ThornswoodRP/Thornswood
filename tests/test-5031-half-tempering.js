'use strict';
/*
  test-5031-half-tempering.js

      node tests/test-5031-half-tempering.js

  #5031. The Edgewright and Woodwright pages said the sharpening wheel opens
  to those two halves from novice and that its tempers are not scored, the
  Haberdasher page said the server gates crafts but not tempers, and the
  Liverywright page said Master Weaver's warmth and hidden armour are not in
  the server. The server shuts the sharpening wheel and the armour table for
  everybody and refuses a temper, and Master Weaver is in the server.

    A  the server still does that: both benches are in SHUT_BENCHES with the
       repair kit line, and the-benches.ts refuses a temper at either;
    B  no half page says a temper goes through, is not scored, or that the
       wheel opens to a half;
    C  every half page that names the wheel or the armour table says it is
       shut and a temper is refused;
    D  the Edgewright and Platewright pages give Mastercraft as the 120%
       repair with their kit, as the Smith page does;
    E  the Liverywright page says Master Weaver is in the server, as the
       Tailor page does.

  Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (t) => t.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}

// A: the server.
const bench = read('scripts/dev/Build-BenchTable.py');
yes('A  SHUT_BENCHES shuts the sharpening wheel and the armour table with SHUT_SAYS',
  /'CraftingSmithingSharpeningWheel': SHUT_SAYS/.test(bench) && /'CraftingSmithingArmorTable': SHUT_SAYS/.test(bench));
yes('A  SHUT_SAYS says tempering is not done there and a piece is mended with a repair kit',
  /SHUT_SAYS = \('Tempering is not done here\. A piece is mended with a repair kit/.test(bench));
const benches = read('game/gamemode/the-benches.ts');
yes('A  the-benches.ts refuses a temper at either bench',
  /var tempering = benchKey === '88108:Skyrim\.esm' \|\| benchKey === 'adb78:Skyrim\.esm';/.test(benches) &&
  /if \(tempering\) \{[\s\S]{0,600}?return false;/.test(benches));

const pages = {
  edge: 'docs/systems/professions/smith/edgewright.md',
  plate: 'docs/systems/professions/smith/platewright.md',
  wood: 'docs/systems/professions/woodworker/woodwright.md',
  haber: 'docs/systems/professions/tailor/haberdasher.md',
  livery: 'docs/systems/professions/tailor/liverywright.md'
};
const text = {};
for (const k of Object.keys(pages)) { text[k] = flat(read(pages[k])); }

// B: nothing says a temper goes through.
const wrong = [
  /not scored/i, /unscored/i, /wheel is (this half|closed)/i, /from novice, but tempering/i,
  /tempering never reaches/i, /gates crafts, not tempers/i, /temper still does not reach/i,
  /tempering is open/i, /warmth and the hidden armour are not/i
];
for (const k of Object.keys(pages)) {
  const hit = wrong.filter((re) => re.test(text[k]));
  yes('B  ' + pages[k] + ' says no temper goes through' + (hit.length ? ' (' + hit.join(', ') + ')' : ''), !hit.length);
}

// C: each says shut and refused.
for (const k of Object.keys(pages)) {
  const t = text[k];
  yes('C  ' + pages[k] + ' says its tempering bench is shut and a temper is refused',
    /(sharpening wheel|armour table)[^.]*(shut|do not open)/i.test(t) && /temper (that reaches the server anyway )?is refused/i.test(t));
}

// D: Mastercraft.
yes('D  the Edgewright page gives Mastercraft as the 120% Weapon Kit repair at Master',
  /Mastercraft is the 120% repair: at Master, an Edgewright's Weapon Kit puts a weapon past new/.test(text.edge));
yes('D  the Platewright page gives Mastercraft as the 120% Armor Kit repair at Master',
  /Mastercraft is the 120% repair, not a temper: at Master, a Platewright's Armor Kit puts armour past new/.test(text.plate));
yes('D  as the Smith page does', /That is the 120% repair now: an Edgewright's Weapon Kit on a weapon, a Platewright's Armor Kit on armour/.test(flat(read('docs/systems/professions/smith.md'))));

// E: Master Weaver.
yes('E  the Liverywright page says Master Weaver is in the server, both halves',
  /Master Weaver is in the server, both halves/.test(text.livery));
yes('E  as the Tailor page does', /Master Weaver is, both halves/.test(flat(read('docs/systems/professions/tailor.md'))));
yes('E  and the hidden armour is in the server (Master-Lined)', /mark: 'Master-Lined '/.test(read('game/gamemode/warrior-maneuvers.ts')));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
