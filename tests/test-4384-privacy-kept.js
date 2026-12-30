'use strict';
/*
  test-4384-privacy-kept.js

      node tests/test-4384-privacy-kept.js

  #4384. The privacy page (site/data/site/privacy.md) says what Thornswood
  keeps about you. The game server keeps a character as the properties the
  gamemode makes on it, and every one of them is kept with the character
  across a restart (docs/SAVED-FORM-IDS.md, which tests/test-6245-saved-form-
  ids.js holds to every property the gamemode makes). Until #4384 the page
  named none of the journals, the friends list or the mutes kept there.

  This holds the page to what the gamemode keeps:

    1. KEPT below names every property in docs/SAVED-FORM-IDS.md, and only
       those: a property the gamemode starts to keep fails here until it is
       given a line. Each one kept on a person's character names the words
       of the privacy page that say it is kept, and those words must be on
       the page. One kept only on an NPC or on a thing in the
       world (a container, a farm plot, a seam, a gathering source) says where
       instead.
    2. The same for each field of thornswoodSocial, the journals, friends
       list and mutes (fresh() in game/gamemode/social.ts): a field added
       there fails here until the page names it.
    3. The page says who can read a shared journal or page, and that a
       deletion request takes the journals, friends list and mutes with the
       character. That holds because thornswoodSocial is a property of the
       character's own change form (social.ts write()), and a deletion
       deletes the change form whole before the engine starts
       (scripts/vps/Server-Log.js, startDeletions; held by
       tests/test-2758-start-deletions.js).

  Reads files only.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function yes(what, cond) {
  if (cond) { pass++; console.log('PASS  ' + what); } else { fail++; console.log('FAIL  ' + what); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
// The page's words with its line breaks taken out, so a phrase may wrap.
const page = read('site/data/site/privacy.md').replace(/\s+/g, ' ');
function said(words) { return page.indexOf(words) >= 0; }

/*
  Where each property is kept, and what the privacy page calls it.
  { page: words } for a property on a person's character: the words are on
  the page. { not: where } for one that is never on a person's character.
*/
const PANELS = 'The panels the game shows you';
const ORDERS = 'what the server tells your game to do';
const MARKS = 'marks that say a step was already done';
const KEPT = {
  thornswoodCarcassView: { page: PANELS },
  thornswoodClawGateOpened: { not: 'a claw pedestal, whether its gate was opened (dragon-claws.ts)' },
  thornswoodEventWork: { page: 'the world event whose work you took' },
  thornswoodDelves: { page: 'the quests you finished' },
  thornswoodLootView: { page: PANELS },
  thornswoodDungeonRune: { page: PANELS },
  thornswoodDungeonDark: { page: ORDERS },
  thornswoodLegend: { page: 'titles and renown' },
  thornswoodEmoteSlots: { page: 'your emote wheel' },
  thornswoodWrittenQuests: { page: 'the work and quests it has taken' },
  thornswoodStaffGuild: { page: PANELS },
  thornswoodStaffQuests: { page: PANELS },
  thornswoodFishingNode: { not: 'a fishing spot and its remaining catches' },
  thornswoodFishingView: { not: 'a session view of the rod, never saved' },
  thornswoodNpcSummon: { not: 'a summoned actor and its caster' },
  thornswoodNpcPet: { not: 'the spawned animal, removed when the server restarts' },
  thornswoodWorldEvent: { not: 'a world event\'s enemy and the group it stands for (#9721)' },
  thornswoodWorldEventGone: { not: 'a held city\'s own NPC, out of the world while its occupiers hold it (#9722)' },
  thornswoodPet: { page: 'your pet' },
  thornswoodPetView: { page: PANELS },
  thornswoodOwnCells: { page: 'the buildings you can enter' },
  thornswoodOfficeView: { page: PANELS },
  thornswoodLogos: { page: PANELS },
  thornswoodHallBoard: { page: PANELS },
  thornswoodCourtPoured: { not: 'a court chest and the gold put into it' },
  thornswoodSocialCommands: { not: 'the commands they can type, a session copy, cleared on disconnect' },
  thornswoodLostMark: { not: 'a chest a fallen city emptied, and the number of its row (#10494)' },
  thornswoodDeadLeft: { not: 'the knapsack where a character fell, and the number of its row (#10494)' },
  thornswoodWrittenBookRead: { not: 'words for one owner, cleared on disconnect or character change' },
  thornswoodSocialJournals: { not: 'a session copy, cleared on disconnect or character change' },
  thornswoodPurseHistory: { page: 'your last 30 changes in gold' },
  thornswoodStaffPeople: { page: PANELS },
  thornswoodFavorites: { page: 'the items, spells and shouts you mark as favourites' },
  thornswoodFavoritesShow: { page: ORDERS },
  thornswoodAlchemy: { page: 'what it has learned' },
  thornswoodAlchemyLearn: { page: ORDERS },
  thornswoodRideView: { page: PANELS },
  thornswoodDungeonView: { page: PANELS },
  thornswoodChestGlow: { page: ORDERS },
  thornswoodKeptCharacters: { page: 'Which characters are yours' },
  thornswoodCharacterHeight: { page: ORDERS },
  thornswoodChargen: { page: 'appearance' },
  thornswoodCharacter: { page: 'the ranks you have earned' },
  thornswoodTakeSpell: { page: ORDERS },
  thornswoodLaidDown: { page: ORDERS },
  thornswoodWithered: { page: 'its needs, wounds and illnesses' },
  thornswoodCuffed: { page: 'whether it is in cuffs' },
  thornswoodCuffsUsed: { page: ORDERS },
  thornswoodQuests: { page: 'the work and quests it has taken' },
  thornswoodDull: { not: 'a container, its dull clock (durability.ts)' },
  thornswoodRepairView: { page: PANELS },
  thornswoodPlot: { not: 'a farm plot, the crop on it (farming.ts)' },
  thornswoodPlotLine: { page: PANELS },
  thornswoodFirstSteps: { page: MARKS },
  thornswoodFurnitureLine: { page: PANELS },
  thornswoodFurnitureView: { page: PANELS },
  thornswoodFurniturePlacement: { page: MARKS },
  thornswoodFurnitureDebit: { page: MARKS },
  thornswoodHairMade: { page: 'appearance' },
  thornswoodDisguise: { page: 'appearance' },
  thornswoodRituals: { page: MARKS },
  thornswoodHurt: { page: 'its needs, wounds and illnesses' },
  thornswoodDown: { page: ORDERS },
  thornswoodTreatView: { page: PANELS },
  thornswoodCalendar: { page: PANELS },
  thornswoodStallView: { page: PANELS },
  thornswoodMerchantView: { page: PANELS },
  thornswoodModSettings: { page: ORDERS },
  thornswoodBurnVisual: { page: ORDERS },
  thornswoodBurn: { page: ORDERS },
  thornswoodNeeds: { page: 'its needs, wounds and illnesses' },
  thornswoodMerchant: { not: 'a guild trader, its stock and purse (npc-merchant-purses.ts)' },
  thornswoodNpcHome: { not: 'an NPC, its home (npc-population-policy.ts)' },
  thornswoodNpcCommanded: { not: 'an NPC staff spawned (npc-population-policy.ts)' },
  thornswoodNpcPatrol: { not: 'a patrol member, its road (npc-population-policy.ts)' },
  thornswoodNpcCamp: { not: 'an enemy of an outdoor camp, its spot (npc-population-policy.ts)' },
  thornswoodNpcActivity: { not: 'an NPC, what it is doing (npc-server-runtime.ts)' },
  thornswoodDoor: { page: 'the last door and bench it used' },
  thornswoodBench: { page: 'the last door and bench it used' },
  thornswoodDoorLine: { page: PANELS },
  thornswoodStorageLine: { page: PANELS },
  thornswoodStorageEmptied: { not: 'a container, the mark that its things went back (property.ts)' },
  thornswoodBoxView: { page: PANELS },
  thornswoodShrinePrayer: { page: ORDERS },
  thornswoodBoardOpen: { page: ORDERS },
  thornswoodPropertyDebit: { page: MARKS },
  thornswoodCameIn: { page: 'the door you came in by' },
  thornswoodSoulCairnFrom: { page: 'where you are standing' },
  thornswoodSwing: { page: ORDERS },
  thornswoodPicked: { page: ORDERS },
  thornswoodAlert: { page: ORDERS },
  thornswoodDeposit: { not: 'an ore seam, what is left in it (the-three-starting-tools.ts)' },
  thornswoodFishTraps: { page: 'the traps it tends' },
  thornswoodWaterLine: { page: PANELS },
  thornswoodSky: { page: ORDERS },
  thornswoodResourceStock: { not: 'a gathering source, what is left at it (shared-resource-stock.ts)' },
  thornswoodPerks: { page: 'what it has learned' },
  thornswoodNear: { page: PANELS },
  thornswoodSocial: { page: 'Your journals, friends list and mutes' },
  thornswoodPartyAt: { page: PANELS },
  thornswoodSocialView: { page: PANELS },
  thornswoodSpoilPack: { page: 'what you carry' },
  thornswoodSpoilChest: { not: 'a container, how fresh its food is (spoilage.ts)' },
  thornswoodPreserveView: { page: PANELS },
  thornswoodPreserveLine: { page: PANELS },
  thornswoodPurse: { page: 'what you carry' },
  thornswoodStaffTools: { page: ORDERS },
  thornswoodStaffVisible: { page: ORDERS },
  thornswoodTakenBack: { page: MARKS },
  thornswoodEnchantSlots: { page: ORDERS },
  thornswoodRecipesHidden: { page: ORDERS },
  thornswoodRecipeCounts: { page: ORDERS },
  thornswoodCartView: { page: PANELS },
  thornswoodShipView: { page: PANELS },
  thornswoodTrade: { page: PANELS },
  thornswoodLastRide: { page: 'the last ride or crossing it took' },
  thornswoodFerryDeckMarker: { page: 'the last ride or crossing it took' },
  thornswoodDungeons: { page: PANELS },
  thornswoodDungeonZone: { page: PANELS },
  thornswoodPlayerBase: { page: 'its base skills and attributes' },
  thornswoodPlayTime: { page: 'when each was last played and for how long' },
  thornswoodCommittedActivity: { page: 'the potions it has made and what it has sold' },
  thornswoodBowReservation: { page: MARKS },
  thornswoodPersonalRecord: { page: 'how often it has died, by hold' },
  thornswoodRieklingSkirmish: { page: MARKS },
  thornswoodSpellFeel: { page: PANELS },
  thornswoodWardBroke: { page: ORDERS },
  thornswoodShrineBlessing: { page: 'the blessing it carries' },
  thornswoodEventRewards: { page: 'the events it was rewarded for' },
  thornswoodEventsView: { page: PANELS },
  thornswoodConsumedAnimation: { page: ORDERS },
  thornswoodPing: { page: PANELS },
  thornswoodMenu: { page: PANELS },
  thornswoodAnnouncement: { page: PANELS },
  thornswoodStaffWorld: { page: PANELS },
  thornswoodMapMarkers: { page: 'the places it has found on the map' },
  thornswoodMapMarkersShow: { page: ORDERS },
  thornswoodCartJourney: { page: PANELS },
  thornswoodTradeReceipts: { page: 'your last ten trades we keep what changed hands' }
};

// ------------------------------------------- 1. every property kept
const rows = [];
for (const line of read('docs/SAVED-FORM-IDS.md').split('\n')) {
  const m = /^\|\s*`(thornswood[A-Za-z]+)`\s*\|/.exec(line);
  if (m) { rows.push(m[1]); }
}
const unnamed = rows.filter((n) => !KEPT[n]);
yes('every property the gamemode keeps has a line here (' + rows.length + ' kept' +
    (unnamed.length ? '; none for: ' + unnamed.join(', ') : '') + ')', rows.length > 40 && unnamed.length === 0);
const gone = Object.keys(KEPT).filter((n) => rows.indexOf(n) < 0);
yes('and every line here is a property the gamemode keeps' + (gone.length ? ' (not kept: ' + gone.join(', ') + ')' : ''),
    gone.length === 0);
const missing = [];
for (const n of rows) {
  const k = KEPT[n];
  if (!k) { continue; }
  if (k.page) { if (!said(k.page)) { missing.push(n + ' ("' + k.page + '")'); } }
  else if (!k.not) { missing.push(n + ' (says neither the page\'s words nor where it is kept)'); }
}
yes('the privacy page names each one kept on a person\'s character' +
    (missing.length ? '; it does not name ' + missing.join(', ') : ''), missing.length === 0);

// ------------------------------------- 2. the journals, friends and mutes
const SOCIAL = {
  friends: 'your friends list',
  muted: 'who you muted',
  textOff: 'chat text',
  namesOff: 'name over their head',
  namesAll: 'whether you hid every name',
  strangersOff: 'whether you muted everyone outside your friends list',
  blocked: 'who you blocked',
  captionShare: 'whether others see your voice as words',
  captionSee: 'whether you see theirs',
  journals: 'your journals',
  at: null   // the time of the last save, about nobody
};
const social = read('game/gamemode/social.ts');
// No value in it holds a comma: { friends: {}, muted: {}, ... }, maybe over
// lines and after a comment. Whole comment lines come out first, so the
// pattern has no repeated comment group that could match one text more than
// one way (CodeQL's inefficient regular expression, as on #9459).
const socialCode = social.replace(/^[ \t]*\/\/[^\n]*$/gm, '');
const fresh = /function fresh\(\) \{\s*return \{([^;]*)\};/.exec(socialCode);
const fields = fresh ? fresh[1].split(',').map((x) => x.split(':')[0].trim()).filter(Boolean) : [];
yes('social.ts keeps the journals, friends list and mutes in one place, fresh() (' + fields.join(', ') + ')',
    fields.indexOf('journals') >= 0 && fields.indexOf('friends') >= 0 && fields.indexOf('muted') >= 0);
const newField = fields.filter((f) => !Object.prototype.hasOwnProperty.call(SOCIAL, f));
yes('every field of it has a line here' + (newField.length ? ' (none for: ' + newField.join(', ') + ')' : ''),
    newField.length === 0);
const unsaid = fields.filter((f) => SOCIAL[f] && !said(SOCIAL[f]));
yes('and the privacy page names each one' + (unsaid.length ? '; it does not name ' +
    unsaid.map((f) => f + ' ("' + SOCIAL[f] + '")').join(', ') : ''), unsaid.length === 0);
yes('the page says what a journal keeps: each page\'s title and text', said('each page\'s title and text'));
yes('the page says a friend is kept with their name and when you became friends',
    said('the name their character had when you became friends'));
yes('the page says who can read a shared journal or page', said('read only by the friends you shared it with'));
yes('the page explains who can read a bound copy, what remains and when it goes aside',
    said('Anyone who carries it can read it, sell it or make copies') &&
    said('Deleting a journal or character leaves bound books in circulation') &&
    said('A wipe sets the books aside with the packs that contain them for 30 days'));
yes('the page explains how long a shared page lasts', said('until they disconnect or switch characters') &&
    /mp\.makeProperty\(JOURNAL_PROPERTY, \{[^}]*isSession: true/.test(social));
yes('the page covers removal from other characters’ lists', said('it also removes your profile') &&
    /function releaseDeleted\(who\)/.test(social) && /delete list\[pid\]/.test(social));

// ------------------------------------- 3. deletion takes them with the character
// write() sets it with mp.set on that actor's own id, and on no other.
const writeBody = /function write\(actorId, s\) \{([\s\S]*?)\n  \}/.exec(social);
yes('thornswoodSocial is written on the character itself',
    !!writeBody && /mp\.set\(actorId, SOCIAL_PROPERTY, s\)/.test(writeBody[1]) &&
    !/mp\.set\((?!actorId,)/.test(writeBody[1]));
const serverLog = read('scripts/vps/Server-Log.js');
yes('a deletion deletes each of their change forms before the engine starts (Server-Log.js startDeletions)',
    /function startDeletions\(/.test(serverLog) && /changeForms/.test(serverLog));
yes('the page says a deletion takes the journals, friends list and mutes with the character',
    said('your character, with its journals, friends list and mutes'));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
