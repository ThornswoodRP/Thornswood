// The public guides agree on the 4E 205 setting and the events that lead into it.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
const flatten = text => text.replace(/\s+/g, ' ');
const world = read('site/data/site/world.md');
const accordStart = world.indexOf("<a id='accord'></a>");
assert.ok(accordStart > 0, 'the existing Accord link still points to the treaty');
const currentWorld = flatten(world.slice(0, accordStart));
const accord = world.slice(accordStart);
assert.match(currentWorld, /The hold laws are in force/);
assert.match(accord, /In force by the opening of 4E 205/);
assert.doesNotMatch(accord, /4E 221|Signed by the hand of Ulfric/);
assert.equal((accord.match(/^## Article the /gm) || []).length, 9);

const home = read('site/public/home.html');
assert.match(home, /<meta name="description" content="[^"]*4E 205/);
assert.match(home, /<h2>Skyrim in 4E 205<\/h2>/);

const discord = read('bot/content.py').match(/^LORE = [\s\S]+?(?=\r?\n""")/m);
assert.ok(discord, 'the Discord lore post is present');
assert.match(discord[0], /Fourth Era, 205/);

for (const source of ['lore/factions.md', 'site/data/site/join.md', 'site/data/site/rules.md']) {
  const text = flatten(read(source));
  assert.match(text, /4E 205/, source);
  assert.match(text, /Civil War and the Dragon Crisis/, source);
  assert.doesNotMatch(text, /4E 252|4E 229|fifty years ago/, source);
}

assert.match(currentWorld, /17 Last Seed, 4E 201, Alduin returned/);
assert.match(currentWorld, /28 Hearthfire.*7 Frostfall, the Dragonborn defeated Alduin/);
assert.match(currentWorld, /16 Frostfall.*siege of Whiterun on 1 Sun's Dawn, 4E 203/);
assert.match(currentWorld, /withdrew from the contested territories on 7 Sun's Dawn/);
assert.match(currentWorld, /10 Sun's Dawn and chose Eirik Ravensgard of the Rift on 18 Sun's Dawn/);
assert.match(currentWorld, /20 First Seed.*Eirik died after six months on the throne/);
assert.match(currentWorld, /spent six months seeking a successor\. The crown is vacant/);
assert.match(currentWorld, /Greybeards have since disappeared/);
const factions = read('lore/factions.md');
for (const text of [currentWorld, flatten(factions), flatten(discord[0])]) {
  for (const name of ['Free Skyrim Trading Company', 'Salt-Sage line', 'Brine Hall', 'Karth Mouth pilots']) {
    assert.ok(text.includes(name), name + ' remains part of the current setting');
  }
}
assert.match(currentWorld, /<a id='trading-company'><\/a>/);
assert.match(home, /href="\/world#trading-company"/);
assert.match(home, /href="\/world#accord"/);

assert.doesNotMatch(currentWorld + home + discord[0], /4E 252|4E 229|fifty years ago/);

// The Thalmor never signed the Accord, so there is a war to have (decided
// 11 Oct). Every page that tells the Accord says so.
assert.match(currentWorld, /Aldmeri Dominion sent nobody to Dawnstar and never signed the Accord/);
assert.match(flatten(accord), /The Dominion is named in the Accord only as the enemy of both, and it never signed/);
assert.match(flatten(factions), /The Dominion itself never signed the Accord and has made no peace with Skyrim/);
assert.match(flatten(read('lore/accord.md')), /The Aldmeri Dominion never signed it/);
assert.match(flatten(read('docs/systems/thalmor.md')), /The Aldmeri Dominion never signed the White Harbour Accord/);
assert.match(discord[0], /The Aldmeri Dominion never signed the Accord and has made no peace with Skyrim/);

console.log('PASS  Public lore, succession, character guidance and the Accord agree.');
console.log('1 passed, 0 failed');
