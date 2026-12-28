'use strict';
/*
  What a character is, for the page: the tables that name the classes, the
  professions and the spells, and what the server last said about this one.

  It draws nothing itself. While a character is being made the panel is
  thornswood-creation.js; in the world everything about them is on the Esc
  menu's You pages (thornswood-menu-character.js and its neighbours).

  THE CONTRACT with thornswood-front.js:
    window.thornswoodSkills = { open, close, toggle, isOpen, isCreating, setData, tables }
    page -> plugin  'skills:ready' | 'skills:refresh'
  and with the server (character.ts): setData(null, { panel: <the view> }) on
  every write. The view goes whole to the Esc menu and to the creation panel;
  character.ts writeState says what is in it.
*/
(function () {
  if (window.thornswoodSkills) return;

  /* The keys are the server's (progression.ts). A sentence here is what the thing is, and nothing else. */
  var DATA = {
    'class': { rows: [
      { key: 'hunter', name: 'Hunter', desc: 'Loot an animal body' },
      { key: 'fisher', name: 'Fisher', desc: 'Pole, then E at the water' },
      { key: 'gatherer', name: 'Gatherer', desc: 'Take a reagent' },
      { key: 'miner', name: 'Miner', desc: 'Pickaxe at a seam' },
      { key: 'farmer', name: 'Farmer', desc: 'Sow and bring in a plot' }
    ] },
    profession: { rows: [
      { key: 'warrior', name: 'Warrior', master: 'Warlord', subs: [
        { key: 'bulwark', name: 'Bulwark', desc: 'Shields, blocks' }, { key: 'berserker', name: 'Berserker', desc: 'Two-handed' }] },
      { key: 'mage', name: 'Mage', master: 'Archmage', pick: 2, subs: [
        { key: 'destruction', name: 'Destruction', desc: 'Fire, frost, shock' }, { key: 'restoration', name: 'Restoration', desc: 'Healing, wards' },
        { key: 'alteration', name: 'Alteration', desc: 'Flesh spells, light' }, { key: 'conjuration', name: 'Conjuration', desc: 'Bound weapons, atronachs' },
        { key: 'illusion', name: 'Illusion', desc: 'Fear, calm, courage' }] },
      { key: 'alchemist', name: 'Alchemist', master: 'Master Chemist', subs: [
        { key: 'blightbrewer', name: 'Blightbrewer', desc: 'Poisons' }, { key: 'physicker', name: 'Physicker', desc: 'Medicine' }] },
      { key: 'cook', name: 'Cook', master: 'Grand Chef', subs: [
        { key: 'hearthcook', name: 'Hearthcook', desc: 'Dinners' }, { key: 'confectioner', name: 'Confectioner', desc: 'Desserts' }] },
      { key: 'smith', name: 'Smith', master: 'Mastercraft', subs: [
        { key: 'platewright', name: 'Platewright', desc: 'Armour' }, { key: 'edgewright', name: 'Edgewright', desc: 'Weapons' }] },
      { key: 'enchanter', name: 'Enchanter', master: 'Twin Souls', subs: [
        { key: 'bladebinder', name: 'Bladebinder', desc: 'Staves' }, { key: 'wardweaver', name: 'Wardweaver', desc: 'Enchanted armour and clothing' }] },
      { key: 'tailor', name: 'Tailor', master: 'Master Weaver', subs: [
        { key: 'liverywright', name: 'Liverywright', desc: 'Robes, faction dress' }, { key: 'haberdasher', name: 'Haberdasher', desc: 'Common and fine clothing' }] },
      { key: 'woodworker', name: 'Woodworker', master: 'Master Carver', subs: [
        { key: 'charburner', name: 'Charburner', desc: 'Charcoal, the kiln' }, { key: 'woodwright', name: 'Woodwright', desc: 'Bows, arrows, spears' }] }
    ] },
    /* What a skill lets you hold, by the points in it: the heavy weapons of game/data's rulebook, on Might. */
    gates: { might: [{ weight: 45, might: 5 }, { weight: 30, might: 3 }] },
    /* Skyrim's own spells in the mage's four ranks: its Apprentice and Adept both sit under Advanced. */
    spells: {
      /* The lost spells: known ones stay in the book, the others are not offered, because only a tome teaches them. */
      lost: ['Black Winter', 'Lightning Fury', 'Splendor', 'Purifying Dawn', 'Mass Paralysis',
             'Selyn\'s Mist Slippers', 'Dead Thrall', 'Daedric Thrall', 'Death Howl', 'Shadow Weave'],
      schools: {
        destruction: { novice: ['Flames', 'Frostbite', 'Sparks'],
                       advanced: ['Firebolt', 'Ice Spike', 'Lightning Bolt', 'Fire Rune', 'Frost Rune', 'Lightning Rune', 'Fireball', 'Ice Storm', 'Chain Lightning', 'Flame Cloak', 'Frost Cloak', 'Lightning Cloak', 'Arctic Blast', 'Lightning Grasp', 'Taldam\'s Scorcher', 'Blazing Strikes', 'Charged Storm', 'Firehand', 'Flame Darts', 'Freezing Strikes', 'Frosthand', 'Ice Shards', 'Shocking Strikes', 'Stormhand'],
                       expert: ['Incinerate', 'Icy Spear', 'Thunderbolt', 'Wall of Flames', 'Wall of Frost', 'Wall of Storms', 'Arctic Frost', 'Firebloom', 'Frostbloom', 'Shockbloom', 'Thundering Grasp', 'Wildfire'],
                       master: ['Fire Storm', 'Blizzard', 'Lightning Storm', 'Black Winter', 'Flame Tempest', 'Lightning Fury'] },
        restoration: { novice: ['Healing', 'Lesser Ward', 'Spider Touch'],
                       advanced: ['Healing Hands', 'Fast Healing', 'Steadfast Ward', 'Turn Lesser Undead', 'Turn Undead', 'Close Wounds', 'Heal Other', 'Greater Ward', 'Repel Lesser Undead', 'Shield of Daybreak', 'Troll\'s Blood', 'Destroy Living', 'Hallowed Strikes', 'Poison Strikes', 'Rilm\'s Cure', 'Solar Rune', 'Sunhand', 'Viperblast'],
                       expert: ['Grand Healing', 'Circle of Protection', 'Repel Undead', 'Turn Greater Undead', 'Accelerated Decay', 'Circle of Ash', 'Energy Leech', 'Radiant Beam', 'Radiate Energies', 'Shield of Sanctuary', 'Strength Leech', 'Sun Storm'],
                       master: ['Guardian Circle', 'Bane of the Undead', 'Poison Nova', 'Purifying Dawn', 'Splendor'] },
        alteration:  { novice: ['Candlelight', 'Oakflesh', 'Feet of Notorgo'],
                       advanced: ['Magelight', 'Stoneflesh', 'Detect Life', 'Ironflesh', 'Telekinesis', 'Waterbreathing', 'Alter Body', 'Ease Burden', 'Gonar\'s Greed', 'Haste Mount', 'Latch Crack', 'Ondusi\'s Opening', 'Slowfall', 'Barricade', 'Corrosion', 'Early Warning', 'Haste', 'Lighten Load', 'Ondusi\'s Unhinging', 'Orc Strength', 'Resist Elements', 'Vulnerability', 'Web', 'Enfeeble', 'Force Bolt'],
                       expert: ['Ebonyflesh', 'Paralyze', 'Detect Dead', 'Daynar\'s Relief', 'Ekash\'s Locksplitter', 'Greater Haste', 'Ocato\'s Spell Trigger', 'Selyn\'s Mist Slippers', 'Dazzling Flash', 'Dire Corrosion', 'Dire Vulnerability'],
                       master: ['Dragonhide', 'Mass Paralysis', 'Mass Haste'] },
        conjuration: { novice: ['Conjure Familiar', 'Raise Zombie', 'Bound Sword', 'Bound Mace', 'Bound War Axe'],
                       advanced: ['Conjure Flame Atronach', 'Reanimate Corpse', 'Bound Battleaxe', 'Soul Trap', 'Conjure Frost Atronach', 'Banish Daedra', 'Revenant', 'Bound Bow', 'Bound Greatsword', 'Bound Warhammer', 'Entropic Life', 'Conjure Feline Familiar', 'Conjure Gloom Wraith', 'Entropic Armor', 'Soul Harvest', 'Exhume Wolf', 'Conjure Sanctified Wraith'],
                       expert: ['Conjure Storm Atronach', 'Dread Zombie', 'Conjure Dremora Lord', 'Expel Daedra', 'Command Daedra', 'Conjure Dread Shade', 'Conjure Houndmaster', 'Conjure Ursine Familiar', 'Entropic Power', 'Soul Shroud'],
                       master: ['Dead Thrall', 'Flame Thrall', 'Frost Thrall', 'Storm Thrall', 'Daedric Thrall'] },
        illusion:    { novice: ['Courage', 'Clairvoyance', 'Fury', 'Crying Eye'],
                       advanced: ['Calm', 'Fear', 'Muffle', 'Frenzy', 'Rally', 'Invisibility', 'Hush', 'Simulacrum', 'Discordant Wail', 'Expose Weakness', 'Greater Simulacrum', 'Mute', 'Panic', 'Soothe', 'Tevral\'s Sensor', 'Calming Rune', 'Fear Rune'],
                       expert: ['Pacify', 'Rout', 'Call to Arms', 'Bravery', 'Cloak Other', 'Dirge', 'Expose Spirit', 'Purge Magic', 'Rage', 'Shadow Legion', 'Wizard Rend'],
                       master: ['Harmony', 'Hysteria', 'Mayhem', 'Death Howl', 'Elevram\'s Sty', 'Shadow Weave'] }
      }
    }
  };

  var mine = null;

  function tell(what) {
    try { window.skyrimPlatform.sendMessage('thornswood-front', 'skills:' + what); } catch (e) { /* no plugin outside the game: nobody to tell */ }
  }
  function creating() { return !!(mine && mine.creating); }
  function panel() { return creating() ? window.thornswoodCreation : null; }

  var api = {
    tables: function () { return DATA; },
    isCreating: function () { return mine ? creating() : null; },
    isOpen: function () { return !!(window.thornswoodCreation && window.thornswoodCreation.isOpen()); },
    open: function () {
      if (panel()) panel().open();
      else if (mine) window.thornswoodMenu.openTab('skill-class');
    },
    close: function () { if (window.thornswoodCreation) window.thornswoodCreation.close(); },
    /* The Skills key: what you are, over whatever the menu was on, and away again. Creation has nowhere to go away to. */
    toggle: function () {
      if (!creating() && window.thornswoodMenu && window.thornswoodMenu.isOpen()) window.thornswoodMenu.requestClose();
      else api.open();
    },
    setData: function (table, got) {
      if (!got || typeof got !== 'object') return;
      var before = mine, menu = window.thornswoodMenu;
      mine = got.panel && typeof got.panel === 'object' ? got.panel : got;
      if (menu && menu.setOffice) menu.setOffice(mine.officePage || null);
      if (menu && menu.setCharacter) menu.setCharacter(mine);
      if (window.thornswoodCreation) window.thornswoodCreation.changed(mine, before);
    }
  };
  window.thornswoodSkills = api;
  tell('ready');
})();
