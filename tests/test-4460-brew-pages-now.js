'use strict';
/*
  test-4460-brew-pages-now.js

      node tests/test-4460-brew-pages-now.js

  #4460. The Alchemist, Blightbrewer, Physicker, Restoration and Mixtures
  pages said the server could not tell what a brew carries, that a brewed
  Cure Disease bottle was only the sip, that restoration strain was not in
  the server, and that Master Chemist puts a second bottle on the stack
  once the first is in the pack. The gamemode does all four today:

    A  MIXTURES and the off-the-list refusal ask every effect of a brew,
       poisons included, and each page says the server checks them;
    B  the injury block remembers a Cure Disease brew's bottle and cures by
       it, and the Physicker page says a brewed cure clears one disease;
    C  the STRAIN block is in, and the Restoration page says strain is in
       the server with the potions page's numbers;
    D  Master Chemist doubles craftOutput before the engine gives the batch,
       and neither page says a second bottle is added afterwards.

  Each part reads the code first, so a page is held to what the server
  does, and the old "not yet" lines fail if they come back. Read only.
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ');

let pass = 0, fail = 0;
function yes(what, ok) {
  if (ok) { pass++; console.log('PASS  ' + what); }
  else { fail++; console.log('FAIL  ' + what); }
}

const SYS = 'docs/systems/';
const gm = read('game/gamemode.js');
const page = (f) => flat(read(SYS + f));
const mixtures = page('mixtures.md');
const alchemist = page('professions/alchemist.md');
const blight = page('professions/alchemist/blightbrewer.md');
const physicker = page('professions/alchemist/physicker.md');
const restoration = page('professions/mage/restoration.md');
const disease = page('disease.md');
const potions = page('potions.md');

// A: the mixtures list asks every effect of a brew.
yes('A  gamemode.js keeps MIXTURES and refuses a brew with an effect off it',
  /var MIXTURES = \{/.test(gm) && /var OFF_THE_MIXTURES = /.test(gm) &&
  /want === 'alchemist' \? MIXTURES/.test(gm));
yes('A  the Mixtures page says the server refuses an effect off the list or above the rank',
  /refuses a brew carrying an effect that is off it, or one above the rank/.test(mixtures));
yes('A  the Blightbrewer page says a poison off the list or above the rank is refused',
  /refuses one that is off the mixtures list or above your rank/.test(blight));
yes('A  the Blightbrewer page does not say the poison is not checked yet',
  !/not checked yet/i.test(blight) && !/does not tell the server the effect/i.test(blight));
yes('A  the Mixtures page does not say the engine does not yet name a brew\'s effects',
  !/does not yet/i.test(mixtures) && !/brews whatever the ingredients share/i.test(mixtures));

// B: a brewed Cure Disease bottle cures.
yes('B  gamemode.js remembers a Cure Disease brew\'s bottle and cures by it',
  /function brewed\(actorId, baseId, effects\)/.test(gm) && /CURE_DISEASE_EFFECT/.test(gm) &&
  /'by a brewed potion'/.test(gm));
yes('B  the Disease page says a brewed cure disease potion cures the same way',
  /A potion of cure disease somebody brews cures the same way/.test(disease));
yes('B  the Physicker page says a brewed cure clears one ordinary disease',
  /A cure disease potion you brew cures/.test(physicker) &&
  /clears one ordinary disease/.test(physicker));
yes('B  the Physicker page does not say the server cannot read a brew, or wait on the disease list',
  !/cannot read what a brewed potion does/i.test(physicker) &&
  !/when the disease list is in/i.test(physicker) && !/still only the sip/i.test(physicker));

// C: restoration strain is in.
yes('C  gamemode.js has the STRAIN block',
  /var STRAIN = \{/.test(gm) && /RESTORATION STRAIN \(potions\.md\)/.test(gm));
yes('C  the Potions page says restoration strain is in the server',
  /restoration strain are in the server/.test(potions));
yes('C  the Restoration page says strain is in the server and points at the potions page',
  /Restoration strain is in the server/.test(restoration) && /\(\.\.\/\.\.\/potions\.md\)/.test(restoration));
yes('C  the Restoration page does not call the strain numbers a plan not in the server',
  !/are the plan/i.test(restoration) && !/not in the server yet/i.test(restoration));

// D: Master Chemist is one craft that gives two.
yes('D  gamemode.js doubles a Master Chemist\'s craftOutput before the engine gives it',
  /holdsPerk\(actorId, 'masterchemist'\)/.test(gm) &&
  /mp\.set\(actorId, 'craftOutput', \{ count: brew\.count \* 2 \}\)/.test(gm));
for (const [name, text] of [['Mixtures', mixtures], ['Alchemist', alchemist]]) {
  yes('D  the ' + name + ' page says Master Chemist is one craft that gives two',
    /Master Chemist is one craft that gives two/.test(text));
  yes('D  the ' + name + ' page does not say a second bottle goes on once the first is in the pack',
    !/second bottle/i.test(text) && !/once the first is in the pack/i.test(text));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
