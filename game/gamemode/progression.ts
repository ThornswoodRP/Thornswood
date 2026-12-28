// ==== thornswood progression ====
/*
  The rulebook, as data and as rules. Patrick, 20 September.

  This block owns what a character IS: their class, their profession and the
  half of it they work, their rank in each thing they know, their spell points,
  and their attribute tree. Nothing else in the gamemode decides any of that,
  and nothing on the client does either. The client draws the table this block
  sends it and sends back what was picked; every yes and every no is decided
  here, because a client that decided any of it would be a client anybody
  could edit.

  Two halves. TABLE is the rulebook transcribed, and it is the one copy: the
  client's panel carries a default of the same shape only so it draws
  something before the server has spoken, and setData replaces it wholesale.
  RULES is a set of pure functions over a character's state. They take a state
  and an action and hand back either a new state or a reason, and they touch
  nothing else, which is what makes them testable by lifting them out.

  WHAT ARRIVED ON 20 SEPTEMBER, for the dev server. The rules used to answer
  what somebody may pick and nothing else: canDo had no callers, no work was
  counted anywhere, nothing raised a rank except a Master teaching, and no
  spell could be chosen at all. So creditWork counts the work and raises the
  rank through rankUp, every rank now gives a skill tree point because nothing
  else in the game gives one, and pickSpell spends a spell point out of the
  book below. The numbers none of that had, because the rulebook does not set
  them, are together in TUNING.

  ON THE FLAT SIXTEEN. The old CHARGEN table had sixteen trades with a kit
  each. Five of them, bard, merchant, priest, scholar and thief, have no
  home in the rulebook as Class or Profession. Patrick decided on 26
  September 2026: they are RP-only. You may roleplay as one; you do not pick
  them as a class or a profession, and they grant no class or profession
  privileges. RP_ONLY names them so the harnesses can tell a retired trade
  from an unknown one. Gatherer and Tailor stay.
*/
(function () {
  'use strict';
  var g = (typeof globalThis !== 'undefined') ? globalThis : this;

  // ------------------------------------------------------------ the table --
  var RANKS = ['novice', 'advanced', 'expert', 'master'];

  var CLASSES = {
    hunter:   { name: 'Hunter',   only: 'loot an animal body' },
    fisher:   { name: 'Fisher',   only: 'catch fish' },
    gatherer: { name: 'Gatherer', only: 'harvest flora and materials out of the world' },
    miner:    { name: 'Miner',    only: 'mine ore veins' },
    farmer:   { name: 'Farmer',   only: 'plant and harvest crops' }
  };

  /*
    Old chargen trades that are not Class or Profession. Roleplay only:
    no pick, no verb, no craft half, no instrument privilege. Do not add
    them back to either table.
  */
  var RP_ONLY = {
    bard:     { name: 'Bard' },
    merchant: { name: 'Merchant' },
    priest:   { name: 'Priest' },
    scholar:  { name: 'Scholar' },
    thief:    { name: 'Thief' }
  };

  var SCHOOLS = ['destruction', 'restoration', 'alteration', 'conjuration', 'illusion'];

  var PROFESSIONS = {
    warrior:    { name: 'Warrior',    halves: { bulwark: 'Bulwark', berserker: 'Berserker' },
                  perk: { key: 'warlord', name: 'Warlord' } },
    mage:       { name: 'Mage',       halves: null, schools: 2, mastered: 3,
                  perk: { key: 'archmage', name: 'Archmage' } },
    alchemist:  { name: 'Alchemist',  halves: { blightbrewer: 'Blightbrewer', physicker: 'Physicker' },
                  perk: { key: 'masterchemist', name: 'Master Chemist' } },
    cook:       { name: 'Cook',       halves: { hearthcook: 'Hearthcook', confectioner: 'Confectioner' },
                  perk: { key: 'grandchef', name: 'Grand Chef' } },
    smith:      { name: 'Smith',      halves: { platewright: 'Platewright', edgewright: 'Edgewright' },
                  perk: { key: 'mastercraft', name: 'Mastercraft' } },
    enchanter:  { name: 'Enchanter',  halves: { bladebinder: 'Bladebinder', wardweaver: 'Wardweaver' },
                  perk: { key: 'twinsouls', name: 'Twin Souls' } },
    tailor:     { name: 'Tailor',     halves: { liverywright: 'Liverywright', haberdasher: 'Haberdasher' },
                  perk: { key: 'masterweaver', name: 'Master Weaver' } },
    woodworker: { name: 'Woodworker', halves: { charburner: 'Charburner', woodwright: 'Woodwright' },
                  perk: { key: 'mastercarver', name: 'Master Carver' } }
  };

  var TREE = {
    health:  { name: 'Health', branch: 'Body', skills: {
      vitality:   { name: 'Vitality',   perk: 'cheatdeath' },
      fortitude:  { name: 'Fortitude',  perk: 'trollsblood' },
      might:      { name: 'Might',      perk: 'devastatingblow' },
      resilience: { name: 'Resilience', perk: 'unshakeable' },
      toughness:  { name: 'Toughness',  perk: 'purifiedblood' } } },
    magicka: { name: 'Magicka', branch: 'Body', skills: {
      capacity:   { name: 'Capacity',   perk: 'archmagesvessel' },
      clarity:    { name: 'Clarity',    perk: 'leylineattunement' },
      potency:    { name: 'Potency',    perk: 'overcharge' },
      ward:       { name: 'Ward',       perk: 'spellbreaker' },
      efficiency: { name: 'Efficiency', perk: 'fontofmagic' } } },
    stamina: { name: 'Stamina', branch: 'Body', skills: {
      endurance:  { name: 'Endurance',  perk: 'tireless' },
      vigor:      { name: 'Vigor',      perk: 'secondwind' },
      agility:    { name: 'Agility',    perk: 'windwalker' },
      burden:     { name: 'Burden',     perk: 'packmule' },
      precision:  { name: 'Precision',  perk: 'lethalaim' } } },
    /*
      COMBAT, MAGIC AND STEALTH (#9823). Patrick approved the tree as drawn on
      16 Dec (the UI redesign's round four, "The skill tree as drawn": Yes),
      and on 18 Dec that these branches take 5 points a skill like Body. The
      drawing is the table: each skill's name, its perk and what a point in it
      gives are the drawing's, word for word, in docs/systems/skill-tree.md.

      Each skill here can say what it needs before a point goes in:
        unlock   one of UNLOCKS below, bought first ("Unlock: Pick locks")
        school   a school this character holds (schoolsOf), the drawing's
                 "Hold the school"
        waits    why no point can go in yet: what a point gives needs a part
                 of the game that is not built, and the words say which. A
                 skill that waits is drawn and takes no point, the way an
                 unlock that is not available yet is.
      What a point gives is TUNING.perPoint, under the engine's own name for
      the value, so the server's hits (valueAdds, #8416) and the client both
      read it. A perk is the drawing's; perkIn: false marks one that is not in
      the game yet. perks() leaves those out, so nothing counts them held.
    */
    weapons: { name: 'Weapons', branch: 'Combat', skills: {
      onehanded:   { name: 'One-handed',   perk: 'riposte' },
      twohanded:   { name: 'Two-handed',   perk: 'cleave' },
      archery:     { name: 'Archery',      perk: 'deadeye' },
      dualwield:   { name: 'Dual wield',   perk: 'flurry',    unlock: 'dual' } } },
    defence: { name: 'Defence', branch: 'Combat', skills: {
      block:       { name: 'Block',        perk: 'shieldwall' },
      lightarmour: { name: 'Light armour', perk: 'fleetfoot' },
      heavyarmour: { name: 'Heavy armour', perk: 'juggernaut' } } },
    brawling: { name: 'Brawling', branch: 'Combat', skills: {
      unarmed:     { name: 'Unarmed',      perk: 'ironfist' },
      mounted:     { name: 'Mounted',      perk: 'charge',    unlock: 'saddle' } } },
    schools: { name: 'Schools', branch: 'Magic', skills: {
      destruction: { name: 'Destruction',  perk: 'overload',  perkIn: false, school: 'destruction' },
      restoration: { name: 'Restoration',  perk: 'mender',    perkIn: false, school: 'restoration' },
      alteration:  { name: 'Alteration',   perk: 'stoneskin', perkIn: false, school: 'alteration' },
      conjuration: { name: 'Conjuration',  perk: 'binder',    perkIn: false, school: 'conjuration' },
      illusion:    { name: 'Illusion',     perk: 'quietcasting', perkIn: false, school: 'illusion' } } },
    thieving: { name: 'Thieving', branch: 'Stealth', skills: {
      sneak:       { name: 'Sneak',        perk: 'lightstep', perkIn: false },
      lockpicking: { name: 'Lockpicking',  perk: 'locksmith', unlock: 'locks' },
      pickpocket:  { name: 'Pickpocket',   perk: 'lightfingers', unlock: 'rob' },
      backstab:    { name: 'Backstab',     perk: 'assassin',  unlock: 'sneak' } } }
  };

  /*
    The drawing's words for every skill (#9823): what a point gives and what
    the perk does, as the approved drawing says them, so the menu draws what
    the server has and nothing of its own. Body's are the page's, from
    docs/systems/skill-tree.md.
  */
  var TREE_WORDS = {
    vitality:    ['+10 health', 'Cheat Death', 'Once a day, a killing blow leaves you at 1 health'],
    fortitude:   ['+10% health recovery', 'Troll\'s Blood', 'In a fight, health returns at 2 a second'],
    might:       ['+5% melee damage', 'Devastating Blow', 'A power attack deals 25% more'],
    resilience:  ['+10 armour', 'Unshakeable', 'Nothing staggers you while you block'],
    toughness:   ['+10 poison and disease resistance', 'Purified Blood', 'Disease does not take; poison deals 25%'],
    capacity:    ['+10 magicka', 'Archmage\'s Vessel', 'Under a tenth, magicka returns to half, once a day'],
    clarity:     ['+10% magicka recovery', 'Leyline Attunement', 'Magicka returns while you cast, at half'],
    potency:     ['+5 spell power in your schools', 'Overcharge', 'One spell in five deals double'],
    ward:        ['+5 magic resistance', 'Spellbreaker', '20% of a spell that hits you is added to your magicka'],
    efficiency:  ['-3 spell cost in your schools', 'Font of Magic', 'Once a day, 15 seconds of free spells'],
    endurance:   ['+10 stamina', 'Tireless', 'Sprints, swings and bashes cost half'],
    vigor:       ['+10% stamina recovery', 'Second Wind', 'At 0 stamina it fills, once every 5 minutes'],
    agility:     ['+2 speed', 'Windwalker', '+4 speed, and falls deal no damage'],
    burden:      ['+15 carry weight', 'Pack Mule', 'Being overloaded does not slow you'],
    precision:   ['+2 critical chance', 'Lethal Aim', 'An arrow ignores half the armour it hits'],
    onehanded:   ['+5% one-handed damage', 'Riposte', 'A hit straight after a block deals 30% more'],
    twohanded:   ['+5% two-handed damage', 'Cleave', 'A power attack hits everyone in front of you'],
    archery:     ['+5% bow and crossbow damage', 'Deadeye', 'A fully drawn arrow deals 25% more'],
    dualwield:   ['+5% attack speed with two weapons', 'Flurry', 'Every fourth swing costs no stamina'],
    block:       ['+5% damage blocked', 'Shield Wall', 'Blocking stops arrows and bolts entirely'],
    lightarmour: ['+5% armour from light pieces', 'Fleet Foot', 'All light pieces: no speed lost to weight'],
    heavyarmour: ['+5% armour from heavy pieces', 'Juggernaut', 'All heavy pieces: 10% less damage taken'],
    unarmed:     ['+3 fist damage', 'Iron Fist', 'A power punch staggers'],
    mounted:     ['+5% damage from the saddle', 'Charge', 'A hit at a gallop knocks people down'],
    destruction: ['+5% destruction power', 'Overload', 'A fire, frost or shock spell can stagger'],
    restoration: ['+5% healing', 'Mender', 'Healing another heals you for a quarter'],
    alteration:  ['+5% alteration length', 'Stoneskin', 'Armour spells add 20 more'],
    conjuration: ['+5% summon length', 'Binder', 'A second summon at once'],
    illusion:    ['+5% illusion power', 'Quiet Casting', 'Your spells make no sound'],
    sneak:       ['+5% harder to notice', 'Light Step', 'Crouched, your steps make no sound'],
    lockpicking: ['Picks break 10% less', 'Locksmith', 'Expert locks open like Advanced ones'],
    pickpocket:  ['+5% chance', 'Light Fingers', 'Take a worn ring or necklace'],
    backstab:    ['+10% sneak attack damage', 'Assassin', 'A sneak attack with a dagger deals triple']
  };

  // The drawing's tabs, in its order. Unlocks is the fifth and is UNLOCKS.
  var TREE_BRANCHES = ['Body', 'Combat', 'Magic', 'Stealth'];

  /*
    Numbers the rulebook gives, and one it does not.

    SKILL_CAP is how many points fill a sub-skill and grant its perk. The
    rulebook says "maxing out" and no number, so this is a placeholder to be
    set by Patrick; every rule below reads it from here and nowhere else.
  */
  var LIMITS = {
    secondaries: 2,       // novice in at most two other professions' halves
    // One class besides your own, at novice, taught by a Master of it
    // (Patrick, 20 Dec 2026, q-prof-learning-rules A, #9574).
    extraClasses: 1,
    // How far a Master takes the sister half: Advanced, no further (same answer).
    sisterCeiling: 'advanced',
    mageStartSpells: 2,   // spell points a mage begins with
    mageMasterSpells: 2,  // more at Master, alongside the third school
    collegeSemester: 2,   // points a mage earns per semester at the College
    outsiderSemester: 1,  // points a non-mage earns per semester, novice only
    semesterHours: 24,    // a semester is a day of real time (magic.md, #1387)
    outsiderSpells: 2,    // the most spells a non-mage can ever hold
    // An Enchanter's staff spells, built the way a mage's spells are (#1128):
    enchanterStartStaff: 2,   // staff spell points an Enchanter begins with
    enchanterMasterStaff: 2,  // more at Master Bladebinder, as a mage's at Master
    skillCap: 5           // NOT IN THE RULEBOOK. Placeholder, see above.
  };

  /*
    THE HALF THAT MAKES STAVES, and the rank an Enchanter's staff spells climb
    on (#1128). Staves are Bladebinder work: the craft gate asks this half's
    rank before a staff is made, so the staff spells ask the same one. A
    Bladebinder climbs it as their own half; a Wardweaver holds it as the
    sister half, at Novice until a Master Bladebinder takes them on.
  */
  var STAFF_HALF = 'bladebinder';

  /*
    The spell book, school by school and rank by rank.

    Copied from the client's own book, tools\ts-ui\thornswood-skills.js
    (DATA.spells.schools), so the two agree about what exists and what rank it
    is. The server's copy is the one that decides: the client draws a page and
    the page can be edited, this cannot. Skyrim's Apprentice and Adept tiers
    both sit under Advanced, which is the client's sorting and is kept.
  */
  var SPELLS = {
    destruction: {
      novice: ['Flames', 'Frostbite', 'Sparks'],
      advanced: ['Firebolt', 'Ice Spike', 'Lightning Bolt', 'Fire Rune', 'Frost Rune', 'Lightning Rune', 'Fireball', 'Ice Storm', 'Chain Lightning', 'Flame Cloak', 'Frost Cloak', 'Lightning Cloak', 'Arctic Blast', 'Lightning Grasp', 'Taldam\'s Scorcher', 'Blazing Strikes', 'Charged Storm', 'Firehand', 'Flame Darts', 'Freezing Strikes', 'Frosthand', 'Ice Shards', 'Shocking Strikes', 'Stormhand'],
      expert: ['Incinerate', 'Icy Spear', 'Thunderbolt', 'Wall of Flames', 'Wall of Frost', 'Wall of Storms', 'Arctic Frost', 'Firebloom', 'Frostbloom', 'Shockbloom', 'Thundering Grasp', 'Wildfire'],
      master: ['Fire Storm', 'Blizzard', 'Lightning Storm', 'Black Winter', 'Flame Tempest', 'Lightning Fury']
    },
    restoration: {
      novice: ['Healing', 'Lesser Ward'],
      advanced: ['Healing Hands', 'Fast Healing', 'Steadfast Ward', 'Turn Lesser Undead', 'Turn Undead', 'Close Wounds', 'Heal Other', 'Greater Ward', 'Repel Lesser Undead', 'Shield of Daybreak', 'Hallowed Strikes', 'Rilm\'s Cure', 'Solar Rune', 'Sunhand', 'Viperblast'],
      expert: ['Grand Healing', 'Circle of Protection', 'Repel Undead', 'Turn Greater Undead', 'Accelerated Decay', 'Circle of Ash', 'Radiant Beam', 'Radiate Energies', 'Shield of Sanctuary', 'Sun Storm'],
      master: ['Guardian Circle', 'Bane of the Undead', 'Purifying Dawn', 'Splendor']
    },
    alteration: {
      novice: ['Candlelight', 'Oakflesh', 'Feet of Notorgo'],
      advanced: ['Magelight', 'Stoneflesh', 'Detect Life', 'Ironflesh', 'Telekinesis', 'Waterbreathing', 'Alter Body', 'Ease Burden', 'Gonar\'s Greed', 'Haste Mount', 'Latch Crack', 'Ondusi\'s Opening', 'Slowfall', 'Barricade', 'Corrosion', 'Early Warning', 'Haste', 'Lighten Load', 'Ondusi\'s Unhinging', 'Orc Strength', 'Resist Elements', 'Vulnerability', 'Enfeeble', 'Force Bolt'],
      expert: ['Ebonyflesh', 'Paralyze', 'Detect Dead', 'Daynar\'s Relief', 'Ekash\'s Locksplitter', 'Greater Haste', 'Ocato\'s Spell Trigger', 'Selyn\'s Mist Slippers', 'Dazzling Flash', 'Dire Corrosion', 'Dire Vulnerability'],
      master: ['Dragonhide', 'Mass Paralysis', 'Mass Haste']
    },
    conjuration: {
      novice: ['Conjure Familiar', 'Raise Zombie', 'Bound Sword', 'Bound Mace', 'Bound War Axe'],
      advanced: ['Conjure Flame Atronach', 'Reanimate Corpse', 'Bound Battleaxe', 'Soul Trap', 'Conjure Frost Atronach', 'Banish Daedra', 'Revenant', 'Bound Bow', 'Bound Greatsword', 'Bound Warhammer', 'Entropic Life', 'Conjure Feline Familiar', 'Entropic Armor', 'Conjure Sanctified Wraith'],
      expert: ['Conjure Storm Atronach', 'Dread Zombie', 'Conjure Dremora Lord', 'Expel Daedra', 'Command Daedra', 'Entropic Power'],
      master: ['Dead Thrall', 'Flame Thrall', 'Frost Thrall', 'Storm Thrall']
    },
    illusion: {
      novice: ['Courage', 'Clairvoyance', 'Fury', 'Crying Eye'],
      advanced: ['Calm', 'Fear', 'Muffle', 'Frenzy', 'Rally', 'Invisibility', 'Hush', 'Simulacrum', 'Discordant Wail', 'Expose Weakness', 'Greater Simulacrum', 'Mute', 'Panic', 'Soothe', 'Tevral\'s Sensor', 'Calming Rune', 'Fear Rune'],
      expert: ['Pacify', 'Rout', 'Call to Arms', 'Bravery', 'Cloak Other', 'Dirge', 'Expose Spirit', 'Purge Magic', 'Rage', 'Wizard Rend'],
      master: ['Harmony', 'Hysteria', 'Mayhem', 'Death Howl', 'Elevram\'s Sty']
    }
  };

  /*
    Spell name -> the form id desc Actor.AddSpell takes, the same shape the
    shrines use ('fb988:Skyrim.esm').

    Read out of the SPEL records of the load order, name for name against the
    book above, by scripts\dev\Build-SpellTable.ps1, which writes it into
    game\gamemode-tables\SPELL_IDS.json (#5191): a form id guessed from memory
    is a spell handed to somebody that is not the spell they asked for. The
    keys are the spell names exactly as SPELLS spells them and the values are
    the descs Actor.AddSpell takes. A spell picked here whose name is not in it
    is known and simply not granted in the game. Nothing throws over a missing
    id: the rules do not look at this table at all, and the granting side
    treats a name that is not in it as "not yet".
  */
  var SPELL_IDS = table('SPELL_IDS');

  /*
    MAGIC OUTSIDE THE COLLEGE (#8583). Patrick, 13 December 2026, on his
    page: q-8583-spells A, three short lists of a tradition's own spells,
    taken from spells already in the load order that the College's book does
    not list; q-8583-daedric B, the Daedric list belongs to a Daedric Cults
    faction with a Leader role. docs/systems/magic.md, "Magic outside the
    College".

    A tradition spell is learned under the same three gates as the book's
    (a spell point, the rank in its school, a spell of that school one rank
    down), and only by a member of that faction's book on J, which the
    faction's Leader keeps. The College never teaches one, and dungeon loot
    never drops their tomes (the loot block hands out only the Skyrim tomes
    it lists).

    Each spell is named here with the tome that teaches it, a form id desc
    read out of the load order's records by Build-ItemNameTable
    (game/gamemode-tables/ADMIN_ITEMS.json, "Spell Tome: <name>"). The spell
    itself, its form id, school and rank, are read out of that tome's record
    when the server first asks (setTraditionReader, from the spell tomes
    block), the same reading a tome gets when somebody reads it, so no form
    id here is typed from memory. A spell whose tome cannot be read is not
    offered and not granted, and the log says which.

    The names are the spells' own, the ones their tomes carry, because a
    Dawnguard spell's record keeps its name in a string table the server does
    not read. leader is the faction's Leader role in Discord (bot/factions.json
    and Apply-Discord's faction_roles): the faction book on J that role owns
    is the membership list.
  */
  /*
    Apocalypse and Triumvirate left the collection on 20 December 2026
    (#9569), and 22 of the 29 spells above went with them. Patrick, 23
    December 2026, on his page (q-9569-tradition-spells, A): 18 of Odin's
    spells move out of the College book into the three lists, picked by name
    and theme, and are taught only here: their tomes leave the writing desk
    (game/data/mod-tomes.json) and the dungeon pile with them.
  */
  var TRADITIONS = {
    volkihar: {
      name: 'the Volkihar Clan', leader: 'Volkihar Clan Leader',
      tomes: {
        'Black Hand': 'a2725:Skyrim.esm',
        'Enervate': '3eb87:Odin - Skyrim Magic Overhaul.esp',
        'Conjure Boneman': '45b0:Dawnguard.esm',
        'Conjure Mistman': '45b1:Dawnguard.esm',
        'Conjure Wrathman': '45b2:Dawnguard.esm',
        'Energy Leech': '261204:Odin - Skyrim Magic Overhaul.esp',
        'Strength Leech': '261205:Odin - Skyrim Magic Overhaul.esp',
        'Soul Harvest': '1afd1f:Odin - Skyrim Magic Overhaul.esp',
        'Shadow Weave': '3e615:Odin - Skyrim Magic Overhaul.esp',
        'Conjure Dread Shade': '1afd22:Odin - Skyrim Magic Overhaul.esp',
        'Shadow Legion': '21a2f8:Odin - Skyrim Magic Overhaul.esp'
      }
    },
    forsworn: {
      name: 'the Forsworn', leader: 'Forsworn Leader',
      tomes: {
        'Viperbolt': '2611fa:Odin - Skyrim Magic Overhaul.esp',
        'Spider Touch': '2611ef:Odin - Skyrim Magic Overhaul.esp',
        'Web': '27568f:Odin - Skyrim Magic Overhaul.esp',
        'Exhume Wolf': '1bf053:Odin - Skyrim Magic Overhaul.esp',
        'Conjure Ursine Familiar': '1afd1e:Odin - Skyrim Magic Overhaul.esp',
        'Troll\'s Blood': '2611f9:Odin - Skyrim Magic Overhaul.esp',
        'Poison Strikes': '261202:Odin - Skyrim Magic Overhaul.esp',
        'Poison Nova': '261211:Odin - Skyrim Magic Overhaul.esp'
      }
    },
    daedric: {
      name: 'the Daedric Cults', leader: 'Daedric Cults Leader',
      tomes: {
        'Conjure Clannfear': '1afd19:Odin - Skyrim Magic Overhaul.esp',
        'Conjure Daedroth': '1afd1a:Odin - Skyrim Magic Overhaul.esp',
        'Daedric Thrall': '1afd1c:Odin - Skyrim Magic Overhaul.esp',
        'Conjure Gloom Wraith': 'd4351:Odin - Skyrim Magic Overhaul.esp',
        'Conjure Houndmaster': '1afd1b:Odin - Skyrim Magic Overhaul.esp',
        'Destroy Living': '3eb82:Odin - Skyrim Magic Overhaul.esp',
        'Soul Shroud': '1afd20:Odin - Skyrim Magic Overhaul.esp'
      }
    }
  };

  /*
    tomeDesc -> { desc, school, rank } of the spell that tome teaches, or
    null. The spell tomes block sets it, because it owns the record readers.
    Each tome is read once, the first time a spell of it is asked about, and
    the answer kept: the server's records are open before a person can ask.
  */
  var traditionReader = null;
  var traditionRead = {};
  function setTraditionReader(fn) {
    traditionReader = (typeof fn === 'function') ? fn : null;
    traditionRead = {};
  }

  /** The tradition key and the spell's own name for a name somebody gave, or null. */
  function traditionName(name) {
    var want = String(name || '').trim().toLowerCase();
    if (!want) { return null; }
    for (var key in TRADITIONS) {
      if (!own(TRADITIONS, key)) { continue; }
      var tomes = TRADITIONS[key].tomes;
      for (var spell in tomes) {
        if (own(tomes, spell) && spell.toLowerCase() === want) { return { tradition: key, name: spell }; }
      }
    }
    return null;
  }

  /** A tradition spell as the rules want it, { name, school, rank, desc, tradition, tome }, or null. */
  function traditionSpell(name) {
    var t = traditionName(name);
    if (!t) { return null; }
    var tome = TRADITIONS[t.tradition].tomes[t.name];
    if (!own(traditionRead, t.name)) {
      if (!traditionReader) { return null; }
      var got = null;
      try { got = traditionReader(tome) || null; } catch (e) { got = null; }
      if (!got || !got.desc || SCHOOLS.indexOf(got.school) === -1 || RANKS.indexOf(got.rank) === -1) { got = null; }
      // A record never changes under a running server, so a tome read once,
      // or found unreadable once, is answered from here after that.
      traditionRead[t.name] = got;
    }
    var got2 = traditionRead[t.name];
    if (!got2) { return null; }
    var got = got2;
    return { name: t.name, school: got.school, rank: got.rank, desc: got.desc, tradition: t.tradition, tome: tome };
  }

  /** Every spell of a tradition that could be read, in the order its list gives them. */
  function traditionSpells(key) {
    var out = [];
    if (!own(TRADITIONS, key)) { return out; }
    var tomes = TRADITIONS[key].tomes;
    for (var spell in tomes) {
      if (!own(tomes, spell)) { continue; }
      var got = traditionSpell(spell);
      if (got) { out.push(got); }
    }
    return out;
  }

  /** A member of that tradition, by the list of keys the caller read off the faction books. */
  function memberOf(member, key) {
    return Array.isArray(member) && member.indexOf(key) !== -1;
  }

  function notMember(spell) {
    var r = no(spell.name + ' is a spell of ' + TRADITIONS[spell.tradition].name +
               ', and only its members learn it');
    r.notMember = true;
    return r;
  }

  /*
    HOW MUCH WORK A RANK TAKES, AND WHAT A RANK GIVES. The tuning knob.

    THE RULEBOOK DOES NOT SET THESE. classes.md says rank comes from doing the
    work and nothing else moves it, and then says nothing about how much work,
    how often, or what a rank hands you outside the mage's spell points. Every
    number that had to be invented for progression to run at all is here, in
    one block, so changing the pace is one edit in one place and nobody has to
    dig a threshold out of a salt quarry.

    These are first numbers for the dev server, not a decision. What they
    should be is a thing to watch testers hit and then argue about.
  */
  var TUNING = {
    /*
      Yields handed out to climb into each rank, counted from the rank below
      and reset on arrival. So novice -> advanced is 100 pieces of work done,
      and the count starts again at 0 against the 250 for expert.

      FIVE VEINS TO ADVANCED, ASKED FOR BY PATRICK ON 21 SEPTEMBER: "it should
      be like 5 veins per rank one is wayy to fast een 5 might be too quick",
      and then "make sure the others don't level up that quickly".

      A vein holds twenty, so the arithmetic is the whole of this line:

        advanced  100 = 5 veins
        expert    250 = 12 and a half
        master    600 = 30
        all the way up          47 and a half veins

      These were 20, 50 and 120, which is one vein to Advanced. That number was
      never wrong on purpose: it was picked when a vein handed over its whole
      yield in one press, so twenty yields meant twenty SEAMS. Once a swing
      became the unit, the same number meant one seam, and nobody moved it. The
      ratio between the three is kept exactly, because the shape of the ladder
      was not what was wrong with it.

      ONE LADDER, EVERY CLASS, which is what makes the second half of Patrick's
      instruction free: workPerRank is not per class, so this slows the
      gatherer, the farmer, the hunter and the fisher by the same five.

      WHAT IT DOES NOT DO, and this is worth being exact about rather than
      claiming more than it earns. It equalises the COUNT, not the PACE. Mining
      is bounded by a vein that holds twenty and comes back in ten or thirty
      minutes, so five veins is real time whatever anybody does. Picking
      flowers is bounded by how many flowers are in front of you. So if the
      gatherer still climbs faster than the miner after this, that is not this
      number, it is the absence of anything like a vein on the gathering side,
      and it wants watching before it wants another guess.

      AND IT IS TOOLS. TOOL_USES is 50 (the plan's number, #1381), so the
      whole climb now costs about nineteen tools rather than two. That is a
      far bigger standing order for the smiths than the ladder had when the
      tool was first counted, and it is the next number to look at if the
      tool stops feeling like stock and starts feeling like a toll.
    */
    workPerRank: { advanced: 100, expert: 250, master: 600 },
    /*
      Skill tree points a rank gives. Nothing anywhere else awards one, so
      without this the fifteen sub-skills on the K panel can never be spent
      into and the whole tree is a picture. Free points: they go wherever the
      person wants, which is what Patrick asked for on 20 September.
    */
    treePointsPerRank: 1,
    treePointsAtMaster: 1,
    treeCreationPoints: 5,
    treeFreeClassChanges: 1,
    treeFreeProfessionChanges: 1,
    treeFirstPaidChange: 5,
    treeLaterChangeIncrease: 5,

    /*
      WHAT A SCHOOL CLIMBS ON. NOT IN THE RULEBOOK.

      A spell cast at nothing is never work (Patrick, 27 Dec 2026, #10541). A
      spell costs a point, a point comes with a rank, and a rank comes from
      work, so a mage climbs on what the server sees them learn, and on what
      they do with it for somebody else. All of it goes through creditWork,
      so every ceiling still holds.

        perSpell  a spell learned is this much work in its own school.
        perRank   a rank gained anywhere else, a class at the quarry or the
                  other school, is this much work in every school a mage
                  holds, so hours at the seam and hours at the desk are the
                  same hours. One step only: the work a raise feeds out never
                  feeds again, so nothing can run away.
        perTaught a spell taught to somebody is this much work in its school,
                  for the mage who taught it (#10541).
        perHealed health given back to somebody who is hurt, once in
                  healedHours for each person (#10541).
        perClear  a dungeon tier brought down, in each school the mage cast
                  in there (#10541).
        perLesson a semester somebody took by staying to the end of a lesson,
                  for the master who held it (#10543).

      classes.md does not set any of these, and it does not mention the
      College or a semester at all; LIMITS.collegeSemester came from
      somewhere else and is about spell points, not rank.
    */
    study: { perSpell: 5, perRank: 10, perTaught: 5, perHealed: 2, healedHours: 24, perClear: 3, perLesson: 5 },

    /*
      A LESSON IN A HALL OF THE COLLEGE (#10543, Patrick, 27 Dec 2026): how
      many minutes somebody stays to have their semester from it, and how many
      spell points more than a study desk it gives.
    */
    lesson: { minutes: 15, extra: 1 },

    /*
      WHAT A SPELL DOES TO WHOEVER IT HOLDS (#10534; Patrick's answers of 27
      Dec 2026), in seconds, read by spell-holds.ts: how long a person is held
      still, how long nobody can hold them again, how long an enemy's spell
      holds a person, and how long any spell holds a boss.
    */
    magic: { freezePerson: 3, freezeSafe: 30, freezeByEnemy: 2, freezeBoss: 1 },

    /*
      THE XP MULTIPLIERS, BY CLASS AND PROFESSION (the Server Mechanics
      package's XP panel, adapted; Patrick, 14 Dec 2026). Empty here: every
      multiplier is 1 until staff set one on the XP tab of the Esc menu,
      which the server menu block lays over this from
      private/gameplay-settings.json at every load. Thornswood counts pieces
      of work, never XP, so a multiplier divides the work a rank needs
      (workNeeded) rather than multiplying a count: 2 is half the work, 0.5
      twice it, and the saved work on every character keeps its shape. A key
      is a class or a profession; a half and a school count as their
      profession (xpGroupOf).
    */
    xp: {},

    /*
      NO POINTS COME WITH A PICK. Patrick, 17 Dec 2026 (R7, 'make it so you
      start with 5 points that you can choose') and 23 Dec 2026 after trying
      creation on Dev: everybody starts with just the 5 creation points and
      places them. A class, a profession, a half or a school places none, so
      there is no starting allocation here and nothing in the tree that
      cannot be moved back during creation.
    */

    /*
      WHAT ONE POINT IN A SUB-SKILL IS WORTH. NOT IN THE RULEBOOK.

      classes.md says what each sub-skill raises and never says by how much.
      The server cannot set any of it: GetBaseActorValues computes health,
      magicka, stamina and the rest from the race record, so a base value
      written here is overwritten the next time the client works them out.
      So the server sends the total and the client applies it. treeApplies
      adds this up over s.tree and sends only what is not zero, under the
      names below; what a name means on the client is the client's half of
      the job and is not decided here.

      TWO OF THESE NAMES WERE NOT ACTOR VALUES AND NEVER HAVE BEEN, and the
      two sub-skills that sent them have been doing nothing at all since the
      tree was built. Measured on 20 September, twice over: the 149 AVIF records
      in Skyrim.esm were read, and then, because an AVIF record is not proof
      either way, the fork's own libespm ActorValue.h. healRateMult,
      magickaRateMult, staminaRateMult and diseaseResist ARE real engine actor
      values that happen to share an index with a differently named AVIF record,
      so those four are right and the AVIF list alone would have condemned them
      wrongly. spellPowerMult and spellCostMult are not on either list. So
      treeApplyNow in thornswood-front.js logged 'the game had no number for
      that' and moved on, every time, and a point in Potency or Efficiency
      bought nothing.

      They are still spelled that way HERE, because this table is what one point
      is worth and the rulebook says Potency raises spell damage and duration
      full stop. What changed is that treeApplies no longer sends either name:
      it spreads the total across the schools that character actually holds,
      under the real actor values in schoolValues below. See that block and
      treeApplies for why it has to be that way round and what somebody with no
      school gets.

      EFFICIENCY'S MINUS IS READ HERE AND TURNED OVER ON THE WAY OUT. Under the
      name spellCostMult a minus is right: the cost falls. The value it ends up
      on is the school's skill, where up is what makes a spell cheaper, so
      spreadOverSchools carries sign: -1 for that half and treeApplies applies
      it. Nothing in this table needs changing to read it; the turn is one line
      and it is documented where it happens.

      critChance is rolled by the server on every blow (the engine fork's
      TES5DamageFormula, #9089), as the game does it: a fifth of it with a
      weapon, times that weapon's own share, and all of it with bare fists.
    */
    perPoint: {
      vitality:   { health: 10 },
      fortitude:  { healRateMult: 10 },
      /*
        A FRACTION, BECAUSE THIS ONE IS A MULTIPLIER AND NOT A POINTS TOTAL.

        It was 5, and the client adds the total onto the value it reads, so one
        point took attackDamageMult from its base of 1 to 6 and a filled Might
        took it to 26. That is six times melee damage for one point. The
        client's own code sets this value to 0 to make an actor deal no damage
        at all, which is what settles that it scales rather than adds.

        0.05 a point, so five points is a quarter more damage and a filled Might
        is a quarter again on top. The unit is said here because every other
        entry in this table IS a flat amount and this one is not.

        Found by the audit of 21 September. A tester can check it in one go:
        player.getav attackdamagemult before and after spending a point.
      */
      might:      { attackDamageMult: 0.05 },
      resilience: { damageResist: 10 },
      toughness:  { poisonResist: 10, diseaseResist: 10 },
      capacity:   { magicka: 10 },
      clarity:    { magickaRateMult: 10 },
      potency:    { spellPowerMult: 5 },
      ward:       { magicResist: 5 },
      efficiency: { spellCostMult: -3 },
      endurance:  { stamina: 10 },
      vigor:      { staminaRateMult: 10 },
      agility:    { speedMult: 2 },
      burden:     { carryWeight: 15 },
      precision:  { critChance: 2 },
      /*
        COMBAT, MAGIC AND STEALTH (#9823), by the engine's own names
        (libespm ActorValue.h), which valueAdds and the client both take.
        Each is the value the game's own Fortify enchantments and potions
        raise, and the two hidden perks every person holds turn into what the
        drawing says (PerkEntryPoints in the engine fork, #8432): a weapon
        skill's Mod multiplies a blow with it by 1 + value / 100, BlockMod
        what a block stops, LightArmorMod and HeavyArmorMod the rating of
        those pieces, a school's PowerMod that school's magnitude. UnarmedDamage
        adds to a fist (TES5DamageFormula, CalcUnarmedDamage). SneakMod,
        LockpickingMod and PickPocketMod are worked out on your own machine by
        the game, where the client sets them. Backstab, Dual wield and
        Mounted are in the hits the server works out (hitMods, below).
        Conjuration's is how long a summon lasts, which the server sets
        because it makes every summon (summonLength below, summons.ts), and
        Alteration's is how long its spells hold (spellLength below).
      */
      onehanded:   { OneHandedMod: 5 },
      twohanded:   { TwoHandedMod: 5 },
      archery:     { MarksmanMod: 5 },
      block:       { BlockMod: 5 },
      lightarmour: { LightArmorMod: 5 },
      heavyarmour: { HeavyArmorMod: 5 },
      unarmed:     { UnarmedDamage: 3 },
      destruction: { DestructionPowerMod: 5 },
      restoration: { RestorationPowerMod: 5 },
      illusion:    { IllusionPowerMod: 5 },
      sneak:       { SneakMod: 5 },
      lockpicking: { LockpickingMod: 10 },
      pickpocket:  { PickPocketMod: 5 }
    },

    /*
      THE REAL ACTOR VALUES BEHIND POTENCY AND EFFICIENCY, PER SCHOOL.

      Skyrim has no one value for 'spell damage' and none for 'what spells
      cost'. It has ten, two per school:

        <School>PowerMod   how hard that school's spells land
        <School>Mod        the skill the game works that school's cost out from

      AND NOT ONE OF THEM HAS AN 'AV' IN FRONT OF IT. The first draft of this
      table wrote all ten with that prefix, and it would have left Potency and
      Efficiency buying exactly as little as they bought before the table
      existed. The prefix belongs to the AVIF records in Skyrim.esm, which is
      what that pass read, and an AVIF editor id is not what the client looks a
      value up by. thornswood-front.js calls getBaseActorValue and setActorValue
      with the engine's own name for the value. The fork's own
      libespm\include\libespm\ActorValue.h is the list of those names and was
      read again on 21 September: AlterationMod, ConjurationMod, DestructionMod,
      IllusionMod and RestorationMod on lines 117 to 121, and
      AlterationPowerMod through RestorationPowerMod on lines 156 to 160. No
      prefix on any of the 164 entries. The client's own generated
      Data\Platform\Modules\skyrimPlatform.ts says the same from the other side:
      DestructionModifier = 110, DestructionPowerModifier = 149, and no
      AV-prefixed name anywhere in the file. Every name in perPoint above that
      already worked is unprefixed for the same reason, health and carryWeight
      and the rest, while the AVIF editor ids for those two are AVHealth and
      AVCarryWeight.

      The prefix would also have been a lie about one of the ten. All 149 AVIF
      records in Skyrim.esm were dumped on 21 September and there is no
      AVDestructionPowerMod among them: 0x63a AVAlterationPowerMod, 0x63b
      AVConjurationPowerMod, then 0x63d AVIllusionPowerMod with nothing at
      0x63c. So the claim that the ten AV names were confirmed AVIF names was
      wrong on its own terms as well as pointing at the wrong list.

      It matters which way a wrong name fails, and this one failed quietly.
      Papyrus GetBaseActorValue answers 0 for a name it cannot resolve rather
      than refusing, so the !isFinite guard in treeApplyNow would not have
      caught it and the log would have read 'the server's totals are on the
      character: AVDestructionPowerMod +5 (5)' while nothing had been set.

      So a point in Potency has to be spent somewhere, and the only somewhere
      the game offers is a school. This table is the map from the school to the
      two names, and spreadOverSchools below is which of the two each sub-skill
      goes to.

      THE RULEBOOK SETS NONE OF THIS. classes.md says Potency raises 'spell
      damage and duration' and Efficiency 'what spells cost', and says nothing
      about schools, because as far as a person reading that page is concerned
      there is one magicka and one spell. The split is the game's shape showing
      through, and it is why treeApplies splits the total rather than handing
      the whole of it to each school: five schools each getting the full amount
      would make one point in Potency five times the point it says it is.
    */
    schoolValues: {
      destruction: { power: 'DestructionPowerMod', cost: 'DestructionMod' },
      restoration: { power: 'RestorationPowerMod', cost: 'RestorationMod' },
      alteration:  { power: 'AlterationPowerMod',  cost: 'AlterationMod' },
      conjuration: { power: 'ConjurationPowerMod', cost: 'ConjurationMod' },
      illusion:    { power: 'IllusionPowerMod',    cost: 'IllusionMod' }
    },

    /*
      WHAT A SCHOOL'S RANK DOES TO ITS SPELLS (#10540). Patrick, 27 Dec 2026:
      a rank makes that school's spells cheaper and never stronger. Percent
      off the price of every spell of the school, by the rank held in it.

      It lands on the cost half of schoolValues above, whose unit is a percent
      off: the hidden perk every person holds multiplies a spell's cost by
      1 - value / 100, which is why the game's own robes with 12 on
      DestructionMod read 'Destruction spells cost 12% less'. The game works
      its spell list out from the same value, so the price shown and the
      magicka taken are one number. It adds up with Efficiency and with what
      is worn, as those already add up with each other.
    */
    rankCheaper: { advanced: 10, expert: 20, master: 30 },

    /*
      Which name out of perPoint is spread over the schools, which half of
      schoolValues it lands in, and WHICH WAY ROUND IT GOES. Nothing else in
      perPoint is touched: the other thirteen sub-skills name values every
      character has whatever they do for a living, and a point in Vitality is
      health for a smith the same as for a mage.

      THE COST HALF RUNS THE OTHER WAY, which is the whole reason sign is here.
      perPoint has efficiency at spellCostMult: -3, and under that name the
      minus is right: what a spell costs goes down. But <School>Mod is not a
      cost multiplier. It is the additive modifier on the school's SKILL, and
      the game works the cost of a spell out from the skill, so more of it is
      cheaper. Handing -3 through unturned would have taken three levels off
      the character's Destruction and put the price of every Destruction spell
      UP, which is the opposite of what the page sells them, with nothing in any
      log to say so.

      Measured in Skyrim.esm on 21 September rather than reasoned about. Four
      MGEF records carry one of the two Destruction values: MG02FortifyDestruc-
      tion, EnchFortifyDestructionConstantSelf and
      EnchRobesFortifyDestructionConstantSelf on DestructionMod, and
      AlchFortifyDestruction on DestructionPowerMod. 31 enchantments, potions
      and spells use those four between them. Every single magnitude is
      POSITIVE: 27 on DestructionMod running 3 through 25, including
      EnchRobesFortifyDestruction01 at 12 and MGArchMageRobeHoodedEnchant at 15
      and EnchRobesCollegeDestruction05 at 22, all of which read 'Destruction
      spells cost X% less' in front of a person; and 4 on DestructionPowerMod at
      20, 30, 40 and 50, which read 'spells are X% stronger'. Not one negative
      among the 31. So up is cheaper on the cost half and up is stronger on the
      power half, and only the cost half needs turning over.

      THE TWO HALVES ARE NOT COUNTED IN THE SAME UNIT AND THE RULEBOOK SETS
      NEITHER. perPoint's 3 was written as a percentage of cost, and
      <School>Mod is counted in skill levels, so a point in Efficiency is worth
      three levels of each school held rather than three percent off the price.
      That is not a rounding of the intent, it is a different unit, and it is
      said here so the next person does not read the table as percentages.
      classes.md sets no number for either sub-skill, the whole of perPoint is
      invented and says so above, and three levels a point sits inside the range
      the game's own robes use. A first number for the dev server, like the
      rest of them.
    */
    spreadOverSchools: {
      spellPowerMult: { half: 'power', sign: 1 },
      spellCostMult:  { half: 'cost',  sign: -1 }
    },

    /*
      WHAT A FILLED PERK PUTS ON THE SAME MAP (#1385). docs/systems/skill-tree.md.

      Two of the fifteen perks are a number the client already knows how to
      set, so they ride the totals treeApplies sends, on top of the points that
      filled them. Everything else a filled perk does is in the skill perks
      block, after the character block, because it is something that happens
      rather than a number that stands. Font of Magic rides the same map for
      its 15 seconds, but out of that block (withPerks in the character
      block), because it is a number that stands only while it runs.

        windwalker     Windwalker, +4 speed. add: on top of Agility's own.
        purifiedblood  Purified Blood: disease does not take, and poison deals
                       25%. The game's own resistances, brought UP TO what the
                       page says: DiseaseResist 100 is no disease at all, and
                       PoisonResist 75 is poison dealing a quarter. upTo, not
                       add, so Toughness's own five points are not counted a
                       second time and the per point numbers above stay the
                       only per point numbers. What the race already resists
                       still comes on top, as far as the game lets it.
    */
    perkApplies: {
      windwalker:    { add: { speedMult: 4 } },
      purifiedblood: { upTo: { diseaseResist: 100, poisonResist: 75 } }
    },

    /*
      WHAT THE TREE DOES TO A HIT THE SERVER WORKS OUT (#9823). The engine
      fork's hitMods property (HitMods.h, skymp #445) takes these names and
      decides when each applies; hitModsOf below says what this character's
      tree comes to. The drawing's words, with Patrick's readings on his page
      (22 Dec, q-tree-perk-readings, A):
        backstabPerPoint   a point in Backstab is a tenth more on every sneak
                           attack: sneakAttackMult 1 + 0.1 a point
        assassin           a sneak attack with a dagger deals triple, on top
                           of the game's own sneak attack: three times three
        juggernaut         all heavy pieces: 10% less damage taken
        shieldwall         blocking stops arrows and bolts entirely
        riposte            a hit straight after a block deals 30% more, within
                           two seconds of the blocked hit
        lethalaim          an arrow or a bolt ignores half the armour it hits
        mountedPerPoint    a point in Mounted is a twentieth more on every
                           weapon blow from the saddle
        dualwieldPerPoint  a point in Dual wield is swings a twentieth faster
                           with a weapon in each hand: the server's pace here,
                           the swings themselves in thornswood-front.js
        cleave             a power attack with a two-handed weapon that lands
                           hits everybody within its reach and a quarter turn
                           to either side
        deadeye            a shot from a fully drawn bow, or a crossbow, deals
                           25% more
        lightfingers       a pickpocket may take a ring or a necklace
                           somebody wears. No hit, but a perk the engine has
                           to know about: it refuses a worn piece otherwise
      everybody is no perk. Each kind of weapon is good at one thing in
      anybody's hands (Patrick, 27 Dec 2026): a sword and a greatsword hit
      critically 20 times in a hundred more often, a mace and a warhammer
      ignore a quarter of the armour. An axe leaves enemies bleeding
      (combat-blows.ts), and a dagger stays the sneak attack's weapon.
    */
    /*
      HOW LONG A SUMMON LASTS (#9823). The drawing's "+5% summon length": a
      point in Conjuration is a twentieth more of the summoning effect's own
      duration. The server makes every summon and sends it away when its time
      is up (summons.ts, #9538), so nobody's game sets this and everybody sees
      the same summon for the same time. summonLengthOf below.
    */
    summonLengthPerPoint: 0.05,

    /*
      HOW LONG AN ALTERATION SPELL HOLDS (#9823). The drawing's "+5%
      alteration length": a point in Alteration is a twentieth more of the
      time an Alteration spell that holds (one cast and let go, with an
      effect that lasts a time) gives its effects. A spell's effects run on
      the machine that runs the actor they land on, so the front plugin gives
      your own machine the number (setCastDurationSchool in the engine fork)
      and the server answers every cast with it for everybody else's
      (lengthOf in the skill perks block). spellLengthOf below.
    */
    spellLengthPerPoint: 0.05,

    hitMods: {
      everybody:  { swordCriticalChance: 20, bluntArmourMult: 0.75 },
      lethalaim:  { bowArmourMult: 0.5 },
      backstabPerPoint: 0.1,
      mountedPerPoint: 0.05,
      dualwieldPerPoint: 0.05,
      cleave:     { powerSweepAngle: 90 },
      deadeye:    { fullDrawMult: 1.25 },
      assassin:   { daggerSneakAttackMult: 3 },
      juggernaut: { heavySetIncomingMult: 0.9 },
      shieldwall: { blockStopsShots: 1 },
      riposte:    { afterBlockMult: 1.3, afterBlockSeconds: 2 },
      lightfingers: { pickpocketWornJewellery: 1 }
    },

    /*
      FARMING, AND EVERY ONE OF THESE NUMBERS IS INVENTED.

      Patrick, 20 September: 'there is no system for claiming plots for farming,
      planting things, and then things growing ... I want it so you can't just
      farm infinitely like you usually can and have it so you actually have to
      plant and replant and wait you know'.

      WHAT THE RULEBOOK NOW SETS, and it is more than it set this morning.
      site\data\site\classes.md has a Farming section as of
      20 September. It says plots start empty; that a farmer claims one farm at a
      time and a claim lapses if the farm is left unworked; that the crop is its
      own seed; that a higher rank shortens the wait; that what you bring in is
      MORE than the one you put in the ground; that rank gates the crop, Novice
      the common field crops through to Master everything; and that a farmer
      starts with a few crops in their pack. Every one of those is a rule and
      every one of them is enforced in the farming block below.

      What it does not set is a single number, and it says so in its own words:
      'How long a crop takes to come up, how much a harvest gives back, and how
      long a claim survives unworked are all set on the server rather than
      settled here.' So the numbers are invented, and they are here with the
      rest of the invented numbers rather than scattered through the farming
      block, for the same reason workPerRank is here rather than in a salt
      quarry. Which crop sits on which rung is invented too, and that one lives
      beside the crops, in CROP_RULES near the top of the file. These are first
      numbers for the dev server, not a decision.

        growByRank     what a Farmer's rank does to the wait, by rank step with
                       novice first. A Master waits a little over half as long
                       as a Novice, which is enough to be worth the climb and
                       not enough to make the wait stop mattering. The base
                       minutes are per crop, in CROP_RULES near the top of the
                       file. The multiplier is applied once, at sowing, and the
                       answer is kept on the plot: see writePlot.
        yieldByRank    how many come off one plot, by the same four steps. Every
                       rung is above the one crop sowing costs, because
                       classes.md promises exactly that: 'What you bring in is
                       more than the one you put in the ground, so a farm that is
                       worked grows and a farm that nobody works stops.' It used
                       to read [1, 1, 2, 3], which made a Novice and an Advanced
                       Farmer break even on every plot and the first profitable
                       bring-in the 71st, counting workPerRank above. A farm that
                       cannot grow until the 71st harvest is not the farm the
                       site describes. One more per rung keeps the ladder
                       readable. Nothing here compounds by itself: the ceiling is
                       one plot, one sowing, one wait.
        reach          how far /plant, /plot and /claim look for a plot, in game
                       units. Skyrim activates at about 150, so this is that plus
                       a step and no more: a reach that crossed a garden would
                       sow the plot behind you and tell you it had sown the one
                       in front.
        claimRadius    how far a claim reaches from the plot it was made at, in
                       game units, so a farm is a circle of ground around one of
                       its own plots. It was a 4096 unit grid square until
                       20 September, keyed by the square the claimer was standing
                       in, and that was wrong twice over. A Skyrim farm is
                       roughly 1500 to 3000 units across and a 4096 grid cuts
                       most of them in half, so the half across the line belonged
                       to nobody and could be sown and picked by anybody; and one
                       word took every crop in 4096 by 4096 units of ground,
                       neighbouring farms included. 1200 is a circle 2400 across,
                       which covers a farm from one of its rows and not the
                       village behind it. Claims are kept from overlapping, so no
                       plot is ever in two of them.
        claimLapseDays a claim with nothing done on it for this long is gone.
                       Fourteen days because a closed playtest is exactly where
                       somebody claims a farm, stops testing, and locks that
                       ground for everybody after them. It is refreshed every
                       time the holder sows or brings something in, so it counts
                       days of neglect and not days since the claim.
        startingSeeds  how many of each starting crop a Farmer is handed.
                       Three is enough for three plots and a mistake.
        startingCrops  which ones: Cabbage, Leek and Potato, all three of them
                       plain vegetables on Skyrim.esm and all three on the novice
                       rung, because a first sowing should not depend on standing
                       near an apple tree or on a JK plugin being in the load
                       order.
        seedAgainHours how long before a Farmer whose pack holds no crop at all
                       can be handed seed again. Twelve hours. It is not a
                       generosity, it is the only way back: seed used to be
                       handed out once, at the class pick, so a Farmer who lost
                       their crops was a Farmer who could never farm again, and
                       every Farmer who picked the class before this release was
                       born in that state. It cannot be worked for profit: it
                       asks for an empty pack and pays about nine gold, while one
                       plot pays more than that in half an hour.
        compostGrow    what one spoiled food worked into a sown plot does to
                       the wait that is on it. Patrick, 26 October 2026, on his
                       report page (#3526, A): a quarter less time to ripen.
        compostExtra   how many more that plot gives when it is brought in.
                       The same answer (#3526, B): one more. Once per sowing;
                       see compost in the farming block.
    */
    farming: {
      growByRank: [1, 0.85, 0.7, 0.55],
      yieldByRank: [2, 3, 4, 5],
      reach: 200,
      claimRadius: 1200,
      claimLapseDays: 14,
      startingSeeds: 3,
      startingCrops: ['bcf48:Skyrim.esm', 'bb952:Skyrim.esm', 'bcf47:Skyrim.esm'],
      seedAgainHours: 12,
      compostGrow: 0.75,
      compostExtra: 1
    }
  };

  var TABLE = { ranks: RANKS, classes: CLASSES, schools: SCHOOLS,
                professions: PROFESSIONS, tree: TREE, limits: LIMITS,
                spells: SPELLS, tuning: TUNING, rpOnly: RP_ONLY };

  var FISHING_OFF = 'The fishing plugin is not in this load order.';
  var UNLOCKS = {
    ride: {lets:'Mount and ride any horse you may use',name:'Ride a horse',cost:1,available:false,reason:'Synchronized mounting is not available yet.'},
    locks: {lets:'Try any lock with a lockpick',name:'Pick locks',cost:2,available:true},
    rob: {lets:'Take from somebody\'s pockets',name:'Pickpocket',cost:2,available:true},
    sneak: {lets:'A hit nobody saw coming deals more',name:'Sneak attacks',cost:2,available:true},
    dual: {lets:'A weapon in each hand',name:'Dual wield',cost:1,available:true},
    saddle: {lets:'Swing and shoot while riding',name:'Fight from the saddle',cost:2,needs:['ride'],available:false,reason:'Synchronized mounted combat is not available yet.'},
    swim: {lets:'No sinking in a full heavy set',name:'Swim in heavy armour',cost:1,available:false,reason:'Heavy-armour swimming rules are not available yet.'},
    bow: {lets:'Two bows ready, swapped at once',name:'Carry a second bow',cost:1,available:false,reason:'The bow limit waits for inventory admission to be ready.'},
    /*
      The package's eight fishing skills (fishing.ts reads them by these ids).
      Only Fishers fish, so nobody else is offered one (Patrick, 21 Dec 2026),
      and a Fisher has the first for nothing. level is the fishing level a
      skill waits for, from the fishing xp catches give.
    */
    fisher_1: {lets:'Fish at a fishing spot',name:'Apprentice Angler',cost:1,only:'fisher',given:'fisher',available:false,reason:FISHING_OFF},
    fisher_2: {lets:'Opens Sea Experience',name:'Steady Hands',cost:1,only:'fisher',needs:['fisher_1'],level:1,available:false,reason:FISHING_OFF},
    fisher_3: {lets:'A wider zone',name:'Wide Net',cost:1,only:'fisher',needs:['fisher_1'],level:1,available:false,reason:FISHING_OFF},
    fisher_4: {lets:'A quarter more fishing XP',name:'Sea Experience',cost:1,only:'fisher',needs:['fisher_2'],level:2,available:false,reason:FISHING_OFF},
    fisher_5: {lets:'Two fish on one catch in four',name:'Bountiful Catch',cost:1,only:'fisher',needs:['fisher_3'],level:2,available:false,reason:FISHING_OFF},
    fisher_6: {lets:'A wider zone still, and a slower fish',name:'Still Waters',cost:1,only:'fisher',needs:['fisher_3'],level:3,available:false,reason:FISHING_OFF},
    fisher_7: {lets:'More chests, and gold on some catches',name:'Shimmering Pouch',cost:1,only:'fisher',needs:['fisher_4'],level:3,available:false,reason:FISHING_OFF},
    fisher_8: {lets:'More rare fish, and gold for a perfect catch',name:'Secrets of the Deep',cost:1,only:'fisher',needs:['fisher_6','fisher_7'],level:4,available:false,reason:FISHING_OFF}
  };

  function unlockAvailable(state,id) {
    if (id==='bow') return state.bowPolicy === 1;
    if (id==='swim') return state.swimPolicy === 1;
    if (id==='ride' || id==='saddle') return state.mountPolicy === 1 && state.mountPurchases === 1;
    if (/^fisher_/.test(id)) return state.fishingPolicy === 1;
    return UNLOCKS[id].available;
  }
  /* A class's own unlock is nobody else's. */
  function unlockIsFor(state,id) { return !UNLOCKS[id].only || UNLOCKS[id].only===state.cls; }
  /* Bought, or a class's own for nothing. */
  function holdsUnlock(state,id) {
    return !!(state && own(UNLOCKS,id) && unlockIsFor(state,id) && ((state.unlocks && state.unlocks[id]) || (UNLOCKS[id].given && UNLOCKS[id].given===state.cls)));
  }
  /* The unlocks and the fishing level one still waits for, as words, '' when it waits for none. */
  function unlockWaits(state,id) {
    var u=UNLOCKS[id], waits=(u.needs||[]).filter(function(need){return !holdsUnlock(state,need);}).map(function(need){return UNLOCKS[need].name;});
    var level=(state && Number(state.fishingLevel)) || 0;
    if (u.level && level<u.level) waits.push('fishing level '+u.level);
    return waits.join(' and ');
  }

  function creationGrant(s) {
    return s.creationPointsGranted ? (Number.isSafeInteger(s.creationGrant) && s.creationGrant >= 0 ? s.creationGrant : 5) : 0;
  }
  function pointOrigins(state) {
    var s=state||fresh(), total=Number(s.points)||0;
    var left=Number.isSafeInteger(s.creationLeft)?Math.max(0,Math.min(total,s.creationLeft)):0;
    return {creation:creationGrant(s),creationLeft:left,rankLeft:Math.max(0,total-left),
      ranks:Number.isSafeInteger(s.rankPointsEarned)?s.rankPointsEarned:null};
  }
  function spendPool(s,cost,account) {
    var left=pointOrigins(s).creationLeft;
    var used=Math.min(left,cost);
    s.points-=cost;
    s.creationLeft=left-used;
    if (account && used) {
      s.creationSpent=Object.assign({},s.creationSpent||{});
      s.creationSpent[account]=(Number(s.creationSpent[account])||0)+used;
    }
  }
  function unlockChoices(state) {
    var s=state||fresh();
    return Object.keys(UNLOCKS).filter(function(id){return unlockIsFor(s,id);}).map(function(id){
      var u=UNLOCKS[id], owned=holdsUnlock(s,id);
      var available=unlockAvailable(s,id) && !u.staffDisabled;
      return {id:id,name:u.name,lets:u.lets||'',cost:u.cost,owned:owned,given:!!u.given && u.given===s.cls,available:available,needs:(u.needs||[]).slice(),
        reason:u.staffDisabled?'Purchases are paused.':available?'':u.reason||'',blocked:unlockWaits(s,id)};
    });
  }
  function buyUnlock(state,id) {
    var s=clone(state), u=own(UNLOCKS,id)?UNLOCKS[id]:null;
    if (!u||!unlockAvailable(s,id)||u.staffDisabled) return no(u?(u.staffDisabled?'purchases are paused':u.reason):'no such unlock');
    if (!unlockIsFor(s,id)) return no('that is only for a '+CLASSES[u.only].name);
    if (holdsUnlock(s,id)) return no('you already have that unlock');
    var waits=unlockWaits(s,id);
    if (waits) return no('you need '+waits+' first');
    if ((Number(s.points)||0)<u.cost) return no('you need '+u.cost+' unspent skill points');
    spendPool(s,u.cost,'unlock:'+id);
    s.unlocks=Object.assign({},s.unlocks||{});
    s.unlocks[id]=u.cost;
    return yes(s);
  }

  // ------------------------------------------------------------ the state --
  /*
    What is stored on the actor. Every field optional; a missing one means
    "not yet". Kept flat and JSON-plain because it goes through mp.set.

      cls        'hunter' | ...                 set once
      prof       'smith' | ...                  set once
      half       'platewright' | ...            set once; a mage has none
      schools    ['destruction','restoration']  a mage's chosen schools
      ranks      { platewright: 'advanced', edgewright: 'novice', ... }
                 every half this character has any standing in, own or taught.
                 The sister half is added at novice the moment half is chosen.
      taught     ['hearthcook']                 halves learned from a Master
                 of another profession, novice only, at most LIMITS.secondaries
      untaught   ['hearthcook']                 outside trades a Master ended.
                 Still counted: two in a life, and ending one does not open a
                 third (#1388)
      classTaught ['fisher']                    a class besides their own, taught
                 by a Master of it, novice only, at most LIMITS.extraClasses
                 (#9574)
      classUntaught ['fisher']                  a taught class that was ended.
                 Still counted, as untaught is
      masters    { platewright: { id, name, at } }  who took this character
                 on, by the half: the sister half past novice, or an outside
                 trade they taught. id is the Master's actor (#1388)
      apprentices [{ id, name, half, kind, at }]  the people this Master took
                 on, a row per person and half; kind is 'sister' or
                 'outside' (#1388)
      spells     { points: 2, known: [...] }    a mage's spell points and spells
      staffSpells ['12fcd:Skyrim.esm', ...]     the staff spells unlocked, by the
                 spell's form id desc: what a staff may bind (#967, #1128)
      staffPoints 2                             an Enchanter's staff spell points,
                 written when they become one; a record without it holds
                 none (#3265).
      tree       { vitality: 3, ... }           points spent per sub-skill
      points     4                              unspent tree points
      work       { miner: 7, charburner: 2 }    yields handed out since the
                 last rank, under the same keys as ranks: a class where the
                 work is a class verb, a half where it is a profession's.
                 Reset to what is left over when a rank is reached.
      fishingXp  120                            what catches at fishing spots gave
                 (fishing.ts); fishingLevel is worked out from it at each write
  */
  function fresh() {
    return { cls: null, prof: null, half: null, schools: [],
             ranks: {}, taught: [], spells: null, tree: {}, points: 0,
             work: {}, rankPointsEarned: 0, creationLeft: 0, creationSpent:{}, unlocks:{},
             // Made after the starting points were settled, so nothing to settle.
             settled: { took: 0, gave: 0 } };
  }

  function clone(s) { return JSON.parse(JSON.stringify(s || fresh())); }

  function no(why) { return { ok: false, why: why }; }
  function yes(state) { return { ok: true, state: state }; }

  /*
    A LOOKUP THAT TAKES A WORD FROM A PERSON IS NEVER A BARE ONE.

    '/pick class __proto__' and '/pick class constructor' were both accepted,
    because CLASSES['__proto__'] and CLASSES['constructor'] find something on
    Object.prototype and a bare truth test cannot tell that from a class. The
    word was then stored as the class, no other class could be picked ever
    again, and the class gates refused gathering and mining for the life of
    that character with no command anywhere to clear it. '/spend constructor'
    was the same hole one floor down: the cap test passed against a function
    and 'have + 1' wrote a function's source text into the tree, which then
    travelled to the browser through the updateOwner script.

    grantSpell in the character block already did this properly. Every table
    below that is indexed by a word somebody typed goes through here now.
  */
  function own(o, k) {
    return !!o && Object.prototype.hasOwnProperty.call(o, k);
  }

  function halvesOf(prof) {
    if (!own(PROFESSIONS, prof)) { return []; }
    var p = PROFESSIONS[prof];
    if (p.halves) { return Object.keys(p.halves); }
    return SCHOOLS.slice();
  }

  function sisterOf(prof, half) {
    var hs = halvesOf(prof);
    if (hs.length !== 2) { return null; }
    return hs[0] === half ? hs[1] : hs[0];
  }

  function rankIndex(r) { return RANKS.indexOf(r); }

  /** Standing in one class, half or school, or null. Never a bare lookup. */
  function rankOf(state, key) {
    var s = state || fresh();
    return (s.ranks && own(s.ranks, key)) ? s.ranks[key] : null;
  }

  /** The sub-skill by key, or null. The only reader of TREE by a loose name. */
  function treeSkill(skill) {
    for (var attr in TREE) {
      if (own(TREE[attr].skills, skill)) { return TREE[attr].skills[skill]; }
    }
    return null;
  }

  /*
    Whole numbers that add up to total exactly, n of them, the larger ones
    first. The remainder is handed out one at a time rather than rounded, so
    nothing is lost and nothing is invented: three points of Potency over two
    schools is 8 and 7, not 7 and 7 or 8 and 8. The sign is carried, because
    Efficiency's amount is negative.
  */
  function splitAcross(total, n) {
    var out = [];
    if (!n || n < 1) { return out; }
    var sign = total < 0 ? -1 : 1;
    var mag = Math.abs(total);
    var each = Math.floor(mag / n);
    var over = mag - (each * n);
    for (var i = 0; i < n; i++) { out.push(sign * (each + (i < over ? 1 : 0))); }
    return out;
  }

  /** The percent a character's rank in a school takes off the price of its spells (#10540). */
  function cheaperOf(state, school) {
    var rank = schoolsOf(state).indexOf(school) === -1 ? null : rankOf(state, school);
    return (rank && own(TUNING.rankCheaper, rank)) ? Number(TUNING.rankCheaper[rank]) || 0 : 0;
  }

  /*
    What the tree adds up to, for the client to apply.

    The server cannot set any of this itself: GetBaseActorValues computes the
    base values from the race record, so anything written here is gone the
    next time the client works them out. So the totals are sent and the
    client applies them. Only what is not zero travels.

    POTENCY AND EFFICIENCY REACH THE SCHOOLS SOMEBODY HOLDS, OR THEY REACH
    NOBODY. Those two sub-skills add up under the names perPoint gives them,
    spellPowerMult and spellCostMult, and neither of those has ever been an
    actor value in this game. Measured 20 September against the fork's own
    libespm ActorValue.h: they are not on the list, and thornswood-front.js
    logged 'the game had no number for that' and moved on every single time. So
    the total is turned into the real per-school values here, out of
    TUNING.schoolValues, split across the schools the character actually holds.

    SOMEBODY HOLDING THOSE POINTS WITH NO SCHOOL GETS NOTHING FROM THEM, and
    that is said out loud rather than hidden. A warrior who spends four points
    in Potency has bought nothing, because there is no school for the game to
    put the number on and there is no such thing as spell damage in general.
    That is a real cost of the game's shape and not a defect in this function:
    the alternative is inventing a value the engine does not have, which is what
    was being sent before and is why neither sub-skill did anything. The panel
    on K says the same in its one line about each of them, which is where
    somebody reads it before they spend the point rather than after.

    schoolsOf is the reader, not s.schools, so a non-mage who was taught a
    school by a Master mage gets the benefit in that school. It holds their
    magic and the rulebook lets them have it.
  */
  function treeApplies(state) {
    var s = state || fresh();
    var out = {};
    for (var skill in (s.tree || {})) {
      if (!own(s.tree, skill) || !treeSkill(skill)) { continue; }
      var n = s.tree[skill];
      if (typeof n !== 'number' || !n) { continue; }
      var per = own(TUNING.perPoint, skill) ? TUNING.perPoint[skill] : null;
      for (var what in per) {
        if (!own(per, what)) { continue; }
        out[what] = (own(out, what) ? out[what] : 0) + per[what] * n;
      }
    }

    // What a filled perk adds (#1385), out of TUNING.perkApplies.
    var filled = perks(s);
    for (var f = 0; f < filled.length; f++) {
      var pa = own(TUNING.perkApplies, filled[f]) ? TUNING.perkApplies[filled[f]] : null;
      if (!pa) { continue; }
      for (var ak in (pa.add || {})) {
        if (own(pa.add, ak)) { out[ak] = (own(out, ak) ? out[ak] : 0) + pa.add[ak]; }
      }
      for (var uk in (pa.upTo || {})) {
        if (own(pa.upTo, uk) && !(out[uk] >= pa.upTo[uk])) { out[uk] = pa.upTo[uk]; }
      }
    }

    var held = schoolsOf(s);
    for (var name in TUNING.spreadOverSchools) {
      if (!own(TUNING.spreadOverSchools, name) || !own(out, name)) { continue; }
      var total = out[name];
      // The name the game has never had leaves either way, whether it was
      // spread over schools or dropped for want of one.
      delete out[name];
      if (!total || !held.length) { continue; }
      var how = TUNING.spreadOverSchools[name];
      var which = how.half;
      // The sign the table carries, applied before the split rather than after
      // it, so the remainder is handed out in the direction it will land in.
      // Efficiency's -3 a point means the price falls and the value it lands on
      // means the skill rises, which is the same thing said the other way up.
      // See spreadOverSchools for the 31 records that were read to settle it.
      var parts = splitAcross(total * how.sign, held.length);
      for (var i = 0; i < held.length; i++) {
        var pair = own(TUNING.schoolValues, held[i]) ? TUNING.schoolValues[held[i]] : null;
        if (!pair || !own(pair, which)) { continue; }
        var av = pair[which];
        out[av] = (own(out, av) ? out[av] : 0) + parts[i];
      }
    }

    // What the rank in each school takes off its spells' price (#10540).
    for (var h = 0; h < held.length; h++) {
      var off = cheaperOf(s, held[h]);
      if (!off || !own(TUNING.schoolValues, held[h])) { continue; }
      var costs = TUNING.schoolValues[held[h]].cost;
      out[costs] = (own(out, costs) ? out[costs] : 0) + off;
    }

    for (var k in out) { if (own(out, k) && !out[k]) { delete out[k]; } }
    return out;
  }

  // ------------------------------------------------------------ the rules --

  /**
    One class, from the five, and it is never changed.

    The class gets standing at novice the moment it is taken, under its own
    key in ranks, because the class verb is work like any other and rank comes
    from doing the work. That is what lets creditWork below climb it through
    rankUp rather than around it. Nothing in the rulebook gives a class a
    Master perk and perks() does not look here, so a Master Miner is a Master
    Miner and nothing else.
  */
  function pickClass(state, cls) {
    var s = clone(state);
    if (!own(CLASSES, cls)) { return no('no such class'); }
    if (s.cls) { return no('you already have a class, and nobody has two'); }
    s.cls = cls;
    s.ranks[cls] = 'novice';
    return yes(s);
  }

  // #6737: explicit testing exception to the ordinary one-class pick. Spent
  // tree points stay where they are. No kit or rank reward.
  function setClassForTesting(state, cls) {
    if (!own(CLASSES, cls)) { return no('no such class'); }
    var s = clone(state);
    if (s.cls === cls) { return no('that is already the current class'); }
    if (taughtClass(s, cls)) { return no('a Master already taught you that class; end that on Masters in the Esc menu before taking it as your own'); }
    if (s.cls && !own(CLASSES, s.cls)) { return no('the current class cannot be read'); }
    if (s.cls) { delete s.ranks[s.cls]; delete s.work[s.cls]; }
    s.cls = null;
    var picked = pickClass(s, cls);
    if (!picked.ok) { return picked; }
    return yes(picked.state);
  }

  function changeCount(state, kind) {
    var count = state && state.choiceChanges && state.choiceChanges[kind];
    return Number.isSafeInteger(count) && count >= 0 ? count : 0;
  }
  /** What a change costs now, or the one after ahead more of them. */
  function changeCost(state, kind, ahead) {
    var free = kind === 'class' ? TUNING.treeFreeClassChanges : TUNING.treeFreeProfessionChanges;
    var paid = changeCount(state,kind) + (ahead || 0) - free;
    return paid < 0 ? 0 : Math.min(1000000,TUNING.treeFirstPaidChange + paid * TUNING.treeLaterChangeIncrease);
  }
  /*
    A class's own unlocks go when the class does, and the points paid for them
    come back free (Patrick, 20 Dec 2026, q-prof-change-points-2).
  */
  function refundClassUnlocks(s) {
    Object.keys(s.unlocks || {}).forEach(function (id) {
      if (!own(UNLOCKS,id) || unlockIsFor(s,id)) return;
      s.points = (Number(s.points)||0) + (Number(s.unlocks[id])||0);
      delete s.unlocks[id];
      if (s.creationSpent) delete s.creationSpent['unlock:'+id];
    });
  }
  function changeChoice(state, kind, key, half) {
    if (kind !== 'class' && kind !== 'profession') return no('no such choice');
    if (!(kind === 'class' ? state.cls : state.prof)) return no('choose the first one before changing it');
    var cost = changeCost(state,kind);
    if ((Number(state.points)||0) < cost) return no('you need ' + cost + ' unspent skill points for this change');
    var result = kind === 'class' ? setClassForTesting(state,key) : setProfessionForTesting(state,key,half,true);
    if (!result.ok) return result;
    var next = result.state;
    if (kind === 'profession') { dropOldKnowledge(state, next); }
    spendPool(next,cost,'change:'+kind);
    if (kind === 'class') refundClassUnlocks(next);
    next.choiceChanges = Object.assign({},next.choiceChanges || {});
    next.choiceChanges[kind] = changeCount(state,kind)+1;
    return yes(next);
  }
  /*
    THE OLD PROFESSION'S SPELLS GO WITH IT. Patrick, 16 Dec 2026, U34
    ("Recipes and spells from the old one": "Gone with it"). Its recipes go
    with its ranks; its spells come out of the kept history here, so
    changing back does not bring them back. What came from elsewhere stays:
    a spell of a school that is one of the outside trades or a school the
    new pick keeps, the staff spells while Bladebinder is still the new
    profession's or an outside trade, and every tome's (otherSpells). The
    unspent spell points of each profession stay as they were, so changing
    back never hands out its starting points again. The staff test command
    (setProfessionForTesting alone) keeps the whole history.
  */
  function dropOldKnowledge(before, next) {
    var h = next.spellHistory;
    if (!h || !before.prof) { return; }
    var outside = (next.taught || []).concat(next.untaught || []);
    var kept = outside.concat(next.prof === 'mage' ? (next.schools || []) : []);
    if (before.prof === 'mage') {
      var gone = (before.schools || []).filter(function (x) { return kept.indexOf(x) < 0; });
      h.spells = h.spells.filter(function (name) {
        var spell = spellAt(name);
        return !(spell && gone.indexOf(spell.school) >= 0);
      });
    }
    if (before.prof === 'enchanter' && next.prof !== 'enchanter' && outside.indexOf(STAFF_HALF) < 0) {
      h.staffSpells = [];
      next.staffSpells = [];
    }
  }

  function captureKnowledge(state) {
    var s = clone(state), h = s.spellHistory || {};
    var balances = clone(h.points || {});
    balances.spells = clone(balances.spells || {});
    balances.staff = clone(balances.staff || {});
    function union(a, b) {
      var out = (a || []).slice();
      (b || []).forEach(function (x) { if (out.indexOf(x) < 0) { out.push(x); } });
      return out;
    }
    if (s.prof) { balances.spells[s.prof] = s.spells ? s.spells.points : 0; }
    if (s.prof === 'enchanter') { balances.staff.enchanter = staffPoints(s); }
    s.spellHistory = { spells: union(h.spells, s.spells && s.spells.known),
      staffSpells: union(h.staffSpells, s.staffSpells), points: balances,
      otherSpells: union(h.otherSpells, []) };
    s.spellHistory.otherSpells.forEach(function (desc) {
      var known = spellByDesc(desc);
      if (known && s.spellHistory.spells.indexOf(known.name) < 0) { s.spellHistory.spells.push(known.name); }
    });
    return s;
  }

  // History is permanent; only the book eligible under today's choices is
  // active. More than two outsider candidates requires an explicit choice.
  function activeKnowledge(state, staffRank) {
    var s = captureKnowledge(state), h = s.spellHistory;
    h.otherSpells.forEach(function (desc) {
      if (staffRank(desc) && h.staffSpells.indexOf(desc) < 0) { h.staffSpells.push(desc); }
    });
    var outside = (s.taught || []).concat(s.untaught || []);
    var schools = s.prof === 'mage' ? s.schools : outside.filter(function (x) { return SCHOOLS.indexOf(x) >= 0; });
    var spells = h.spells.filter(function (name) {
      var spell = spellAt(name);
      var rank = spell && (s.prof === 'mage' ? rankOf(s, spell.school) : 'novice');
      return spell && schools.indexOf(spell.school) >= 0 && rankIndex(rank) >= rankIndex(spell.rank);
    });
    var staff = h.staffSpells.filter(function (desc) {
      var rank = staffRank(desc);
      var have = s.prof === 'enchanter' ? rankOf(s, STAFF_HALF) :
        (outside.indexOf(STAFF_HALF) >= 0 ? 'novice' : null);
      return rank && have && rankIndex(have) >= rankIndex(rank);
    });
    function selected(list, key, capped) {
      if (!capped) { return { ok: true, list: list }; }
      var choices = s.spellSelections || {};
      if (!own(choices, key)) {
        return list.length <= LIMITS.outsiderSpells ? { ok: true, list: list } :
          { ok: false, why: 'choose up to ' + LIMITS.outsiderSpells + ' ' + key + ' explicitly', choices: list };
      }
      var chosen = choices[key];
      if (!Array.isArray(chosen) || chosen.length > LIMITS.outsiderSpells || chosen.some(function (x, i) {
        return list.indexOf(x) < 0 || chosen.indexOf(x) !== i;
      })) { return { ok: false, why: 'the selected ' + key + ' are not eligible', choices: list }; }
      return { ok: true, list: chosen.slice() };
    }
    var a = selected(spells, 'spells', s.prof !== 'mage');
    if (!a.ok) { return a; }
    var b = selected(staff, 'staffSpells', s.prof !== 'enchanter');
    if (!b.ok) { return b; }
    s.spells = s.spells || { points: 0, known: [] };
    s.spells.known = a.list;
    s.staffSpells = b.list;
    return yes(s);
  }

  /*
    keepOutside is a change of profession somebody makes (changeChoice):
    their outside trades stay as they are, with the Masters who taught them
    and their count (Patrick, 16 Dec 2026, U33 "Secondary professions": "No
    Change"), and a profession that owns one of them cannot be the new one.
    The staff test command ends nothing and still asks for every teaching
    relationship to be ended first.
  */
  function setProfessionForTesting(state, prof, halfOrSchools, keepOutside) {
    var checked = pickProfession(fresh(), prof, halfOrSchools);
    if (!checked.ok) { return checked; }
    var s = captureKnowledge(state);
    var outsideNow = keepOutside ? (s.taught || []).concat(s.classTaught || []) : [];
    var bound = Object.keys(s.masters || {}).filter(function (half) { return outsideNow.indexOf(half) < 0; });
    if ((!keepOutside && (s.taught || []).length) || bound.length || (s.apprentices || []).length) {
      return no('end the current teaching relationships, on Masters in the Esc menu, before changing profession');
    }
    if (keepOutside) {
      var owned = prof === 'mage' ? checked.state.schools : halvesOf(prof);
      var clash = owned.filter(function (half) { return (s.taught || []).indexOf(half) >= 0; });
      if (clash.length) {
        return no(word(clash[0]) + ' is one of your outside trades, so it cannot be part of your profession too');
      }
    }
    if (s.prof === prof && s.half === checked.state.half &&
        JSON.stringify((s.schools || []).slice().sort()) === JSON.stringify(checked.state.schools.slice().sort())) {
      return no('that is already the current profession and choice');
    }
    halvesOf(s.prof).forEach(function (key) { delete s.ranks[key]; delete s.work[key]; });
    s.prof = null; s.half = null; s.schools = []; s.spells = null;
    delete s.staffPoints; delete s.staffSpells; delete s.weave;
    var picked = pickProfession(s, prof, halfOrSchools);
    if (!picked.ok) { return picked; }
    // Each profession gets its canonical starting spell points once. Returning
    // to it restores its last balance, including zero after spending them.
    var balances = picked.state.spellHistory.points;
    if (own(balances.spells, prof)) {
      picked.state.spells = picked.state.spells || { points: 0, known: [] };
      picked.state.spells.points = balances.spells[prof];
    }
    if (prof === 'enchanter' && own(balances.staff, prof)) { picked.state.staffPoints = balances.staff[prof]; }
    return picked;
  }

  /**
    One profession and one half of it, in one step, because the half is not
    a flavour. A mage picks schools instead of a half, exactly two of them.
    The sister half arrives at novice for nothing; the chosen half starts at
    novice too, because everybody does.
  */
  function pickProfession(state, prof, halfOrSchools) {
    var s = clone(state);
    if (!own(PROFESSIONS, prof)) { return no('no such profession'); }
    var p = PROFESSIONS[prof];
    if (s.prof) { return no('you already have a profession, and nobody has two'); }

    if (prof === 'mage') {
      var sch = Array.isArray(halfOrSchools) ? halfOrSchools.slice() : [];
      if (sch.length !== p.schools) { return no('a mage picks ' + p.schools + ' schools'); }
      for (var i = 0; i < sch.length; i++) {
        if (SCHOOLS.indexOf(sch[i]) === -1) { return no('no such school: ' + sch[i]); }
        if (sch.indexOf(sch[i]) !== i) { return no('the same school twice'); }
      }
      s.prof = 'mage';
      s.half = null;
      s.schools = sch;
      for (var j = 0; j < sch.length; j++) { s.ranks[sch[j]] = 'novice'; }
      s.spells = { points: LIMITS.mageStartSpells, known: [] };
      return yes(s);
    }

    var half = String(halfOrSchools || '');
    if (!own(p.halves, half)) { return no('no such half of ' + p.name); }
    s.prof = prof;
    s.half = half;
    s.ranks[half] = 'novice';
    var sister = sisterOf(prof, half);
    if (sister) { s.ranks[sister] = 'novice'; }
    // An Enchanter starts with staff spell points the way a mage starts with
    // spell points (#1128).
    if (prof === 'enchanter') { s.staffPoints = LIMITS.enchanterStartStaff; }
    return yes(s);
  }

  /**
    A Master of a half teaches somebody from ANOTHER profession that half, at
    novice, and never further: an outside trade (apprenticeship.md). At most
    LIMITS.secondaries in a life. An outside trade a Master ended stays
    counted in untaught, so ending one never opens a third. The sister half
    does not count and cannot be taught this way, because it is already
    known; going past novice in it is takeOn below, and then rankUp.

    The reasons are written to the Master, because the Master is the one who
    asked: they are what /apprentice says back (#1388). who, when it is
    given, is the Master as the server records them, { id, name, at }, so the
    Master who taught it is the one who can end it.
  */
  function teach(state, teacherState, half, who) {
    var s = clone(state);
    if (!s.taught) { s.taught = []; }
    if (!s.prof) { return no('they have not picked a profession of their own yet, so there is nothing to teach onto'); }
    var tp = teacherState && teacherState.prof;
    if (!tp || halvesOf(tp).indexOf(half) === -1) { return no('you do not work that half'); }
    if (rankOf(teacherState, half) !== 'master') { return no('only a Master can teach, and you are not one in that half'); }
    if (halvesOf(s.prof).indexOf(half) !== -1) {
      return no('that is in their own profession, so it is not an outside trade: a Master of their own profession cannot use the outside trade rules on them');
    }
    if (s.taught.indexOf(half) !== -1) { return no('they already know that'); }
    if (s.taught.length + (s.untaught || []).length >= LIMITS.secondaries) {
      return no('they have had their ' + LIMITS.secondaries + ' outside trades, and that is all there is in a life');
    }
    s.taught.push(half);
    s.ranks[half] = 'novice';
    if (who) {
      if (!s.masters) { s.masters = {}; }
      s.masters[half] = who;
    }
    return yes(s);
  }

  /** True when key is a class a Master taught this character (#9574). */
  function taughtClass(state, key) {
    return !!state && Array.isArray(state.classTaught) && state.classTaught.indexOf(key) !== -1;
  }

  /**
    A Master of a class teaches somebody a second class, at novice, and never
    further (Patrick, 20 Dec 2026, q-prof-learning-rules A, #9574). One in a
    life: LIMITS.extraClasses. A taught class that was ended stays counted in
    classUntaught, the way an outside trade does. who is the Master as the
    server records them, so the Master who taught it is the one who can end it.
  */
  function teachClass(state, teacherState, cls, who) {
    var s = clone(state);
    if (!own(CLASSES, cls)) { return no('that is not a class'); }
    if (!s.cls) { return no('they have not picked a class of their own yet'); }
    if (s.cls === cls) { return no('that is their own class, and it climbs on their own work'); }
    if (!teacherState || teacherState.cls !== cls || rankOf(teacherState, cls) !== 'master') {
      return no('only a Master of that class can teach it, and you are not one');
    }
    if (taughtClass(s, cls)) { return no('they already know that'); }
    var used = (s.classTaught || []).length + (s.classUntaught || []).length;
    if (used >= LIMITS.extraClasses) {
      return no('they have had their ' + (LIMITS.extraClasses === 1 ? 'one extra class' : LIMITS.extraClasses + ' extra classes') +
                ', and that is all there is in a life');
    }
    s.classTaught = (s.classTaught || []).concat([cls]);
    s.ranks[cls] = 'novice';
    if (who) {
      if (!s.masters) { s.masters = {}; }
      s.masters[cls] = who;
    }
    return yes(s);
  }

  /**
    A Master takes somebody on in their sister half (apprenticeship.md, "The
    sister half"). It costs nothing and it is not one of the two outside
    trades. Until it is recorded, work in that half counts and waits at the
    next threshold; while it stands, creditWork is handed the Master and the
    half climbs the whole ladder through rankUp. who is the Master as the
    server records them, { id, name, at }. The reasons are written to the
    Master, as teach's are.
  */
  function takeOn(state, masterState, half, who) {
    var s = clone(state);
    if (!s.prof) { return no('they have not picked a profession of their own yet'); }
    if (s.half === half || (s.schools || []).indexOf(half) !== -1) {
      return no('that is their own ' + (s.half === half ? 'half' : 'school') + ', and it climbs on their own work');
    }
    var sister = s.half ? sisterOf(s.prof, s.half) : null;
    if (!sister || sister !== half) { return no('that is not their sister half'); }
    if (rankOf(masterState, half) !== 'master') {
      return no('only a Master of that half can take somebody on in it, and you are not one');
    }
    if (rankIndex(rankOf(s, half)) >= rankIndex(LIMITS.sisterCeiling)) {
      return no('they are ' + word(rankOf(s, half)) + ' in it already, and a Master takes a sister half no further than ' +
                word(LIMITS.sisterCeiling));
    }
    if (s.masters && own(s.masters, half)) { return no('they already have a Master in that'); }
    if (!s.masters) { s.masters = {}; }
    s.masters[half] = who || {};
    return yes(s);
  }

  /**
    The Master ends it (apprenticeship.md). The sister half keeps every rank
    already earned; further ranks stop and the count waits at the next
    threshold again, because creditWork is no longer handed a Master. An
    outside trade loses its novice list, and stays counted in untaught, so
    ending one does not open a third. masterId is whoever is ending it: only
    the Master on the record can. The answer carries ended, 'sister' or
    'outside', so the caller can say which.
  */
  function release(state, half, masterId) {
    var s = clone(state);
    var rec = (s.masters && own(s.masters, half)) ? s.masters[half] : null;
    if (!rec || (masterId !== undefined && masterId !== null && rec.id !== masterId)) {
      return no('they are not your apprentice in that');
    }
    delete s.masters[half];
    var out;
    var ci = (s.classTaught || []).indexOf(half);
    if (ci !== -1) {
      s.classTaught.splice(ci, 1);
      if (own(s.ranks, half)) { delete s.ranks[half]; }
      if (s.work && own(s.work, half)) { delete s.work[half]; }
      s.classUntaught = (s.classUntaught || []).concat([half]);
      out = yes(s);
      out.ended = 'class';
      return out;
    }
    var at = (s.taught || []).indexOf(half);
    if (at !== -1) {
      s.taught.splice(at, 1);
      if (own(s.ranks, half)) { delete s.ranks[half]; }
      if (s.work && own(s.work, half)) { delete s.work[half]; }
      if (!s.untaught) { s.untaught = []; }
      s.untaught.push(half);
      out = yes(s);
      out.ended = 'outside';
      return out;
    }
    out = yes(s);
    out.ended = 'sister';
    return out;
  }

  /**
    Rank goes up one step in a half. Only ever one step, only in a half the
    character has standing in. Three ceilings: a taught half never leaves
    novice; the sister half needs a Master of it to go past novice; and a
    mage's third school and extra points arrive with Master.

    Who is allowed to CALL this is the server's business, when the work has
    been done. This only says whether the step itself is legal.
  */
  function rankUp(state, half, masterState) {
    var s = clone(state);
    var cur = rankOf(s, half);
    if (!cur) { return no('no standing in that'); }
    if (cur === 'master') { return no('already a Master'); }
    if (s.taught.indexOf(half) !== -1) { return no('a trade learned from another profession never goes past novice'); }
    if (taughtClass(s, half)) { return no('a class a Master taught you never goes past novice'); }

    var mine = s.half === half || s.schools.indexOf(half) !== -1;
    var sister = s.prof && sisterOf(s.prof, s.half) === half;
    if (sister && !mine) {
      if (rankIndex(cur) >= rankIndex(LIMITS.sisterCeiling)) {
        return no('your sister half goes no further than ' + word(LIMITS.sisterCeiling));
      }
      var ok = rankOf(masterState, half) === 'master';
      if (!ok) { return no('past novice in your sister half needs a Master of it to take you on'); }
    }

    var next = RANKS[rankIndex(cur) + 1];
    // What the Enchanter holds before the rank moves.
    var staffWas = (s.prof === 'enchanter' && half === STAFF_HALF) ? staffPoints(s) : null;
    s.ranks[half] = next;

    /*
      Every rank gives a skill tree point, wherever the rank came from: work
      done alone, or hours under a Master. The rulebook does not say how many
      (see TUNING), only that the tree is spent into, and nothing else in the
      game hands one out. One path in and one path out: everything that raises
      a rank comes through here, so nothing can raise one quietly.
    */
    var awarded = next === 'master' ? TUNING.treePointsAtMaster : TUNING.treePointsPerRank;
    s.points = (s.points || 0) + awarded;
    if (Number.isSafeInteger(s.rankPointsEarned)) s.rankPointsEarned += awarded;

    if (s.prof === 'mage' && mine && next === 'master') {
      s.spells.points += LIMITS.mageMasterSpells;
    } else if (s.prof === 'mage' && mine) {
      s.spells.points += 1;   // one more spell point with every rank
    }
    // The same for an Enchanter's staff spells (#1128): one more staff spell
    // point with every Bladebinder rank, and two at Master.
    if (staffWas !== null) {
      s.staffPoints = staffWas + (next === 'master' ? LIMITS.enchanterMasterStaff : 1);
    }
    return yes(s);
  }

  /** The class that owns a verb, or null when the verb is not a class's. */
  var VERBS = { loot: 'hunter', fish: 'fisher', harvest: 'gatherer', mine: 'miner', farm: 'farmer' };
  function classFor(verb) {
    return own(VERBS, verb) ? VERBS[verb] : null;
  }

  /*
    The class or profession a key's work counts under, for the XP and rest
    multipliers staff set on the Esc menu: a class is itself, a profession
    is itself, a half is its profession and a school is the mage's. Null for
    anything else.
  */
  function xpGroupOf(key) {
    var k = classFor(key) || key;
    if (own(CLASSES, k) || own(PROFESSIONS, k)) { return k; }
    if (SCHOOLS.indexOf(k) !== -1) { return 'mage'; }
    for (var p in PROFESSIONS) {
      if (own(PROFESSIONS, p) && PROFESSIONS[p].halves && own(PROFESSIONS[p].halves, k)) { return p; }
    }
    return null;
  }

  /* The XP multiplier staff set for a key's class or profession, 1 when none is set. */
  function xpMultiplier(key) {
    var grp = xpGroupOf(key);
    var m = (grp && TUNING.xp && own(TUNING.xp, grp)) ? Number(TUNING.xp[grp]) : 1;
    return (isFinite(m) && m > 0) ? m : 1;
  }

  /** Yields still to hand out before the next rank, 0 for a Master. */
  function workNeeded(state, key) {
    var cur = rankOf(state, key);
    if (!cur) { return 0; }
    var next = RANKS[rankIndex(cur) + 1];
    if (!next) { return 0; }
    var base = own(TUNING.workPerRank, next) ? (TUNING.workPerRank[next] || 0) : 0;
    var mult = xpMultiplier(key);
    // Never under one piece, so a very high multiplier still asks for work.
    return (!base || mult === 1) ? base : Math.max(1, Math.ceil(base / mult));
  }

  /** Yields handed out since the last rank in that key. */
  function workDone(state, key) {
    var s = state || fresh();
    return (s.work && own(s.work, key) && s.work[key]) || 0;
  }

  /** The rank that key is climbing to, or null when it is not climbing. */
  function nextRank(state, key) {
    var s = state || fresh();
    var cur = rankOf(s, key);
    if (!cur) { return null; }
    if ((s.taught || []).indexOf(key) !== -1) { return null; }
    if (taughtClass(s, key)) { return null; }
    if (s.prof && s.half !== key && sisterOf(s.prof, s.half) === key &&
        rankIndex(cur) >= rankIndex(LIMITS.sisterCeiling)) { return null; }
    var next = RANKS[rankIndex(cur) + 1];
    return next || null;
  }

  /*
    The schools a mage's hours feed. Only a mage's own schools: a school
    taught to somebody outside the profession never leaves novice, so
    counting work against it would draw a ladder nobody can climb.
  */
  function schoolsFed(s) {
    if (!s || s.prof !== 'mage') { return []; }
    return (s.schools || []).slice();
  }

  /*
    n pieces of work under one key, on a state that is already ours to
    change. The one place a count is added and the one place a rank is
    raised from work. Returns the raise, or null.

    Nothing here writes s.ranks: the raise goes through rankUp, so a taught
    trade stays at novice, a sister half waits for its Master and a Master is
    done climbing, whichever door the work came in through.
  */
  function addWork(s, k, n, masterState) {
    if (!s.work) { s.work = {}; }
    s.work[k] = workDone(s, k) + n;

    var need = workNeeded(s, k);
    if (!need || s.work[k] < need) { return null; }

    var was = rankOf(s, k);
    var pointsWas = s.points || 0;
    var spellsWas = (s.spells && s.spells.points) || 0;
    var staffWas = staffPoints(s);
    var up = rankUp(s, k, masterState);
    if (!up.ok) {
      // Held at the ceiling. The count waits there rather than climbing
      // forever, so nothing is lost and nothing is banked.
      s.work[k] = need;
      return null;
    }
    up.state.work[k] = s.work[k] - need;
    // rankUp worked on a copy, so the answer is copied back onto the state
    // the caller is holding. One state in, one state out.
    for (var f in up.state) { if (own(up.state, f)) { s[f] = up.state[f]; } }
    return { key: k, from: was, to: rankOf(s, k),
             points: (s.points || 0) - pointsWas,
             spellPoints: ((s.spells && s.spells.points) || 0) - spellsWas,
             staffPoints: s.prof === 'enchanter' ? staffPoints(s) - staffWas : 0 };
  }

  /*
    A RANK GAINED ANYWHERE IS HOURS A MAGE CAN COUNT.

    A mage's schools climb on what TUNING.study counts. A rank gained in anything else
    they hold, the class at the quarry or the other school, feeds every
    school they hold. One step only: what a raise feeds out never feeds
    again, so a chain of raises cannot run away from the thresholds.
  */
  function feedSchools(s, fromKey, out) {
    var fed = schoolsFed(s);
    for (var i = 0; i < fed.length; i++) {
      if (fed[i] === fromKey) { continue; }
      var also = addWork(s, fed[i], TUNING.study.perRank, null);
      if (also) { out.push(also); }
    }
  }

  /**
    Work done, counted, and the rank raised when the count is there.

    'Rank comes from doing the work. Nothing else moves it.' This is the only
    place in the server that counts the work, and it raises the rank by
    calling rankUp, never by writing s.ranks itself, so every ceiling rankUp
    holds is still held: a taught trade stays at novice, a sister half waits
    for a Master, a Master is done climbing. When rankUp says no, the count
    sits at the threshold rather than running away, so the moment the Master
    turns up the next piece of work is the one that lands.

    key is a class ('miner'), a half ('charburner') or a school, and it is
    also allowed to be the class verb ('mine'), which is resolved to its
    class here so a caller at a salt seam does not have to know the word.

    n is how many pieces of work this is, one when it is not given. A manual
    read is worth several at once and is still one write.

    Returns { ok, state, raised, also }: raised is null or what the rank
    gave, and also is the ranks a mage's schools took from that one.
  */
  function creditWork(state, key, masterState, n) {
    var k = classFor(key) || key;
    var s = clone(state);
    var pieces = (typeof n === 'number' && n > 0) ? Math.floor(n) : 1;
    // pickClass writes the class's novice standing with the class itself.
    if (!rankOf(s, k)) { return no('no standing in that'); }

    var out = { ok: true, state: s, raised: null, also: [] };
    out.raised = addWork(s, k, pieces, masterState);
    if (out.raised) { feedSchools(s, k, out.also); }
    return out;
  }

  /** A mage at Master picks the third school. Once. */
  function pickThirdSchool(state, school) {
    var s = clone(state);
    if (s.prof !== 'mage') { return no('not a mage'); }
    if (SCHOOLS.indexOf(school) === -1) { return no('no such school'); }
    if (s.schools.indexOf(school) !== -1) { return no('already one of yours'); }
    if (s.schools.length >= PROFESSIONS.mage.mastered) { return no('a mage holds ' + PROFESSIONS.mage.mastered + ' schools at most'); }
    var isMaster = false;
    for (var i = 0; i < s.schools.length; i++) { if (rankOf(s, s.schools[i]) === 'master') { isMaster = true; } }
    if (!isMaster) { return no('the third school comes with Master'); }
    s.schools.push(school);
    s.ranks[school] = 'novice';
    return yes(s);
  }

  /*
    One point into one sub-skill. The perk is derived, not stored.

    ONE POINT IN, AND NOTHING EVER OUT. amount is read because the panel and
    the chat line both hand their words straight through, and '/spend might
    -1' used to spend a point INTO Might, the opposite of what was asked.
    Anything but one point in is refused; during creation the creation
    points come back out through refundCreationPoints, and nothing else does.
  */
  /*
    WHY A POINT CANNOT GO IN THIS SKILL, or '' when it can (#9823). A skill
    that waits for a part of the game takes none; one that needs an unlock
    takes none until it is bought; a school takes none from somebody who does
    not hold it. Points already in a skill stay, and still count.
  */
  function skillShut(state, skill) {
    var k = treeSkill(skill);
    if (!k) { return 'no such sub-skill'; }
    if (k.waits) { return k.waits; }
    if (k.unlock && !(state && state.unlocks && own(state.unlocks, k.unlock) && state.unlocks[k.unlock])) {
      return k.name + ' needs ' + UNLOCKS[k.unlock].name + ' first, on the Unlocks tab';
    }
    if (k.school && schoolsOf(state).indexOf(k.school) < 0) {
      return k.name + ' is for somebody who holds the ' + k.name + ' school';
    }
    return '';
  }

  /*
    THE TREE AS THE MENU DRAWS IT (#9823): every branch in the drawing's
    order, its groups and skills, what a point gives and what the perk does in
    the drawing's words, and for this character the points in each and whether a point can go in and why not. The
    menu draws this and keeps no table of its own, so a skill added here is
    on the page with nothing changed there.

      [{ name: 'Combat', groups: [{ key: 'weapons', name: 'Weapons',
         skills: [{ key: 'onehanded', name: 'One-handed', points: 2,
                    cap: 5, perPoint: '+5% one-handed damage',
                    gives: { OneHandedMod: 5 },
                    perk: { key: 'riposte', name: 'Riposte', does: '...',
                            inGame: false, held: false },
                    open: true, why: '' }] }] }]
  */
  function treeBranches(state) {
    var s = state || fresh();
    return TREE_BRANCHES.map(function (branch) {
      var groups = [];
      for (var gk in TREE) {
        if (!own(TREE, gk) || TREE[gk].branch !== branch) { continue; }
        var skills = [];
        for (var key in TREE[gk].skills) {
          if (!own(TREE[gk].skills, key)) { continue; }
          var k = TREE[gk].skills[key], words = own(TREE_WORDS, key) ? TREE_WORDS[key] : ['', '', ''];
          var points = (s.tree && own(s.tree, key) && Number(s.tree[key])) || 0;
          var why = skillShut(s, key);
          skills.push({ key: key, name: k.name, points: points,
            cap: LIMITS.skillCap, perPoint: words[0],
            gives: own(TUNING.perPoint, key) ? TUNING.perPoint[key] : {},
            perk: { key: k.perk, name: words[1], does: words[2], inGame: k.perkIn !== false,
                    held: k.perkIn !== false && points >= LIMITS.skillCap },
            needs: k.unlock ? { unlock: k.unlock, name: UNLOCKS[k.unlock].name }
                 : k.school ? { school: k.school } : null,
            open: !why && points < LIMITS.skillCap, why: why });
        }
        groups.push({ key: gk, name: TREE[gk].name, skills: skills });
      }
      return { name: branch, groups: groups };
    });
  }

  function spendPoint(state, skill, amount) {
    var s = clone(state);
    var found = treeSkill(skill);
    if (!found) { return no('no such sub-skill'); }
    if (amount !== undefined && amount !== null && Number(amount) !== 1) {
      return no('a point goes in one at a time');
    }
    var shut = skillShut(s, skill);
    if (shut) { return no(shut); }
    if (s.points <= 0) { return no('no points to spend'); }
    var have = own(s.tree, skill) ? (s.tree[skill] || 0) : 0;
    if (have >= LIMITS.skillCap) { return no('that one is full'); }
    s.tree[skill] = have + 1;
    spendPool(s,1,skill);
    return yes(s);
  }

  // Only the hall may call these. The grant is recorded once on the
  // character, and a refund gives back only what the creation points bought.
  function creationPoints(state) {
    if (state.creationPointsGranted) return state;
    var s = clone(state);
    s.creationPointsGranted = true;
    s.creationGrant = TUNING.treeCreationPoints;
    s.creationLeft = s.creationGrant;
    s.points = (Number(s.points) || 0) + s.creationGrant;
    return s;
  }

  /*
    THE STARTING POINTS SETTLED ONCE (Patrick, page answer B on
    q-placed-points-main, 23 Dec 2026: "Take the extra points back" and
    "Make sure they get the 5 points too"). Until 23 Dec a class, a
    profession, a half and each school placed points of their own, recorded
    in s.placed, and Main's build of 16 Dec never gave the 5 creation points
    (they came on 20 Dec, #9354). So, once for each character:

      - every point s.placed names comes out of the tree; what was bought on
        top of it stays, so a skill at 3 with 1 placed goes to 2. A skill
        filled to 5 that had a placed point drops to 4 and its perk with it,
        which the card said;
      - a character who never had the 5 creation points gets them to spend.
        One who has had them keeps what they did with them, and nobody gets
        them twice.

    settled marks it done, with what it did, so it never runs again. The
    character block calls it when somebody arrives and tells them what
    changed. ONE RELEASE ONLY: it comes out once Main has carried it.
  */
  function settleStartingPoints(state, creating) {
    if (!state || state.settled) return { state: state, took: 0, gave: 0, unfilled: [], ran: false };
    var s = clone(state), took = 0, gave = 0, unfilled = [], placed = s.placed || {};
    if (!s.tree || typeof s.tree !== 'object') s.tree = {};
    Object.keys(placed).forEach(function (k) {
      var have = own(s.tree, k) ? Number(s.tree[k]) || 0 : 0;
      var out = Math.max(0, Math.min(have, Number(placed[k]) || 0));
      if (!out) return;
      took += out;
      if (have >= LIMITS.skillCap) unfilled.push(treeSkill(k) ? treeSkill(k).name : k);
      if (have - out > 0) s.tree[k] = have - out; else delete s.tree[k];
    });
    delete s.placed;
    // Somebody still making their character is given the 5 by the hall.
    if (!creating && !s.creationPointsGranted) {
      s.creationPointsGranted = true;
      s.creationGrant = TUNING.treeCreationPoints;
      s.creationLeft = s.creationGrant;
      gave = s.creationGrant;
      s.points = (Number(s.points) || 0) + gave;
    }
    s.settled = { took: took, gave: gave };
    return { state: s, took: took, gave: gave, unfilled: unfilled, ran: true };
  }

  function refundCreationPoints(state, skill) {
    var s = clone(state);
    if (!s.creationPointsGranted) return no('there are no creation points to take back');
    if (skill !== 'all' && !treeSkill(skill) && !/^unlock:/.test(skill)) return no('no such sub-skill');
    var accounts=s.creationSpent||{};
    // The last bought first, so an unlock comes back before the one it stands on.
    var keys=skill==='all'?Object.keys(accounts).reverse():[skill], refunded=0;
    keys.forEach(function(key){
      var available=Number(accounts[key])||0;
      if (key.indexOf('unlock:')===0) {
        var id=key.slice(7), cost=Number(s.unlocks&&s.unlocks[id])||0;
        if (!cost || available!==cost) return;
        // Not while a bought one stands on it.
        if (Object.keys(s.unlocks).some(function(other){return other!==id && own(UNLOCKS,other) && (UNLOCKS[other].needs||[]).indexOf(id)>=0;})) return;
        delete s.unlocks[id];
        delete accounts[key];
        refunded+=cost;
        return;
      }
      if (!treeSkill(key)) return;
      var take=Math.min(available,Number(s.tree[key]||0),skill==='all'?Infinity:1);
      if (!take) return;
      s.tree[key]-=take; accounts[key]-=take; refunded+=take;
    });
    if (!refunded) return no('there are no creation points to take back');
    s.points+=refunded;
    s.creationLeft=(Number(s.creationLeft)||0)+refunded;
    s.creationSpent=accounts;
    return yes(s);
  }

  // ------------------------------------------------------------- the book --

  /** The spell by name, case and spacing as the person typed it, or null. */
  function spellAt(name) {
    var want = String(name || '').trim().toLowerCase();
    if (!want) { return null; }
    for (var school in SPELLS) {
      if (!own(SPELLS, school)) { continue; }
      for (var rank in SPELLS[school]) {
        if (!own(SPELLS[school], rank)) { continue; }
        var names = SPELLS[school][rank];
        for (var i = 0; i < names.length; i++) {
          if (names[i].toLowerCase() === want) {
            return { name: names[i], school: school, rank: rank };
          }
        }
      }
    }
    // A tradition's own spell (#8583), when its tome can be read.
    return traditionSpell(want);
  }

  /**
    Does the book they already hold have anything of that rank in that school.
    Only the book's own spells count: a spell SPELLS does not list is never
    granted (#1387), and bookClean takes out any a tome taught before that.
  */
  function knowsRank(state, school, rank) {
    var s = state || fresh();
    var known = (s.spells && s.spells.known) || [];
    for (var i = 0; i < known.length; i++) {
      // A tradition spell (#8583) is a spell of its school like any other,
      // so it opens the rank above it in that school.
      var spell = spellAt(known[i]);
      if (spell && spell.school === school && spell.rank === rank) { return true; }
    }
    return false;
  }

  /** The schools this character may take a spell from: their own, or taught. */
  function schoolsOf(state) {
    var s = state || fresh();
    if (s.prof === 'mage') { return (s.schools || []).slice(); }
    var out = [];
    var taught = s.taught || [];
    for (var i = 0; i < taught.length; i++) {
      if (SCHOOLS.indexOf(taught[i]) !== -1) { out.push(taught[i]); }
    }
    return out;
  }

  /**
    Spell points to spend right now.

    A mage's are stored and earned: two at the start, one with every rank,
    two more at Master, and LIMITS.collegeSemester with every semester at
    the College (study).

    Somebody a Master mage taught earns theirs the one way the rulebook
    gives them, LIMITS.outsiderSemester with every semester at the College,
    and holds LIMITS.outsiderSpells spells at most: 'a cap on how many
    spells anyone can learn that way'. So what they can spend is the smaller
    of the points they hold and the places left under the cap, and the cap
    cannot be got round by holding points. Until #1387 applied the semester
    nothing gave them a point, and the places alone were what they spent.
    Patrick decided on 4 October that they need both (#1387, "Patrick's
    answers"): that is the Math.min below, and placesLeft(s) on its own
    would be the answer he did not choose.
  */
  function placesLeft(s) {
    var known = (s.spells && s.spells.known) || [];
    return Math.max(0, LIMITS.outsiderSpells - known.length);
  }

  function spellPoints(state) {
    var s = state || fresh();
    if (s.prof === 'mage') { return (s.spells && s.spells.points) || 0; }
    if (!schoolsOf(s).length) { return 0; }
    return Math.min(Number(s.spells && s.spells.points) || 0, placesLeft(s));
  }

  /**
    One spell into the book, and the point it costs.

    Five things have to be true, and the refusal says which one is not:
    magic is theirs at all, the school is one of theirs, they have a point,
    their rank in that school has reached the spell's rank, and they already
    hold something of the rank below it. Novice has nothing below it, which
    is where everybody starts.

    This records the spell. Putting it on the character in the game is the
    server's next step and not a rule; a spell with no form id yet is known
    here and simply not cast until it has one.
  */
  /*
    The master spell tomes. A mage who picks a master spell off the book has
    to be holding that spell's tome. The form ids are the books, not the spells.
  */
  var MASTER_TOMES = {
    'Fire Storm': 'a270c:Skyrim.esm',
    'Blizzard': 'a270d:Skyrim.esm',
    'Lightning Storm': 'a270e:Skyrim.esm',
    'Guardian Circle': 'fde7b:Skyrim.esm',
    'Bane of the Undead': 'dd647:Skyrim.esm',
    'Dragonhide': 'd2b4e:Skyrim.esm',
    'Mass Paralysis': 'dd646:Skyrim.esm',
    'Dead Thrall': 'a26f9:Skyrim.esm',
    'Flame Thrall': 'a26fa:Skyrim.esm',
    'Frost Thrall': 'a26fb:Skyrim.esm',
    'Storm Thrall': 'a26fc:Skyrim.esm',
    'Harmony': 'a271a:Skyrim.esm',
    'Hysteria': 'a271c:Skyrim.esm',
    'Mayhem': 'a2719:Skyrim.esm'
  };

  function masterTomeDesc(name) {
    var want = String(name || '').toLowerCase();
    for (var key in MASTER_TOMES) {
      if (Object.prototype.hasOwnProperty.call(MASTER_TOMES, key) && key.toLowerCase() === want) {
        return MASTER_TOMES[key];
      }
    }
    var t = traditionName(want);
    return t ? TRADITIONS[t.tradition].tomes[t.name] : '';
  }

  function pickSpell(state, name, holdsTome, member) {
    var spell = spellAt(name);
    if (!spell) { return no('no such spell'); }
    var shut = pickShut(state, spell, holdsTome, member);
    if (shut) { return shut; }
    var s = clone(state);
    // Everybody in the world has a home; only somebody still being made has none.
    return addToBook(s, spell, s.home ? 'a point' : 'start');
  }
  /** The refusal of a pick, or null when it stands. Reads the state and copies nothing, so a list of picks may ask it. */
  function pickShut(state, spell, holdsTome, member) {
    var s = state || fresh();
    // A tradition's spell is its members' (#8583): member is the list of
    // traditions whose faction book holds this character.
    if (spell.tradition && !memberOf(member, spell.tradition)) { return notMember(spell); }

    var mine = schoolsOf(s);
    if (!mine.length) {
      return no(s.prof === 'mage'
        ? 'pick your schools first'
        : 'magic is not yours yet: a Master mage has to take you on first');
    }
    /*
      Somebody a Master mage taught learns a spell only from its tome (#1149):
      "needs the spellbook AND a Master Mage willing to apprentice them" (the
      rulebook, #391), "learned from the tome" (magic.md, apprenticeship.md).
      The K panel draws the book for a mage only, but this is the line it
      sends, and typed by hand it took the spell with no tome at all. The
      tome is read through learnFromTome, which asks the same gates and a
      place under the cap.
    */
    if (s.prof !== 'mage') {
      return no('read the tome of ' + spell.name + ' to learn it, because somebody a Master mage taught ' +
                'learns spells from their tomes and only a Mage picks them in the Esc menu');
    }
    if (mine.indexOf(spell.school) === -1) {
      return no(spell.school + ' is not one of your schools');
    }
    if (knowsSpell(s, spell.name)) { return no('you already know that one'); }
    if (spellPoints(s) <= 0) { return no('no spell point to spend'); }

    var have = rankOf(s, spell.school);
    if (!have || rankIndex(have) < rankIndex(spell.rank)) {
      return no(spell.rank + ' ' + spell.school + ' is above your rank in it');
    }
    var below = RANKS[rankIndex(spell.rank) - 1];
    if (below && !knowsRank(s, spell.school, below)) {
      return no('you need a ' + below + ' spell of ' + spell.school + ' first');
    }
    /*
      A master spell is not chosen off the book alone. The tome has to be in
      the pack, the rank has to be master, and a spell point has to be there.
      Reading the tome is the other door, and that book is already in hand.
    */
    if (spell.rank === 'master' && !holdsTome) {
      return no('a master spell needs its tome in the pack, master rank in that school, and a spell point');
    }
    return null;
  }

  /*
    ONE MAGE TEACHES ANOTHER A SPELL (#10541). The teacher knows it and holds
    its school; the learner is a mage and passes every gate pickSpell asks,
    the point it costs among them, so a lesson is never a way round one. A
    Master spell still wants its tome, and somebody a Master mage took on
    still learns from tomes, so neither is taught this way. pickSpell writes
    the learner; the teacher's work is the caller's to count.
  */
  function teachSpell(teacher, learner, name, member) {
    var spell = spellAt(name);
    if (!spell) { return no('no such spell'); }
    if (!teacher || teacher.prof !== 'mage' || !knowsSpell(teacher, spell.name)) { return no('you do not know ' + spell.name); }
    if (schoolsOf(teacher).indexOf(spell.school) === -1) { return no(spell.school + ' is not one of your schools'); }
    var r = pickSpell(learner, spell.name, false, member);
    if (!r.ok) { return r; }
    r.state.spellFrom[spell.name] = 'a mage';
    r.spell = spell;
    return r;
  }
  /** The names of the spells the teacher could teach this person now, in the teacher's own order. */
  function teachable(teacher, learner, member) {
    if (!teacher || !learner || teacher.prof !== 'mage' || learner.prof !== 'mage' || spellPoints(learner) <= 0) { return []; }
    return ((teacher.spells && teacher.spells.known) || []).filter(function (name) {
      var spell = spellAt(name);
      return !!spell && schoolsOf(teacher).indexOf(spell.school) !== -1 && !pickShut(learner, spell, false, member);
    });
  }

  /**
    The spell into a state the caller has already cloned and checked, and the
    point it costs: pickSpell and learnFromTome both end here, so a tome costs
    exactly what the panel does and counts as the same hours in its school.
  */
  function addToBook(s, spell, from) {
    if (!s.spells) { s.spells = { points: 0, known: [] }; }
    if (!s.spells.known) { s.spells.known = []; }
    // A stored point is spent, a mage's or a semester's (#1387), and the
    // push below takes one of the places under the cap of somebody a Master
    // mage taught. A taught school never leaves Novice and is their only
    // school, so a semester's point only ever buys a Novice spell of it.
    if ((Number(s.spells.points) || 0) > 0) { s.spells.points -= 1; }
    s.spells.known.push(spell.name);
    // Where it came from, for the spell book page.
    if (!s.spellFrom) { s.spellFrom = {}; }
    s.spellFrom[spell.name] = from;

    /*
      A SPELL LEARNED IS HOURS IN ITS SCHOOL, and it is half of what keeps a
      mage's ladder alive (see TUNING.study). It is counted through addWork
      like every other hour, so if it is the piece that reaches a threshold
      the rank goes up through rankUp and not around it. A school taught to
      somebody outside the profession is not counted: it never leaves novice,
      so a count against it would only draw a ladder nobody can climb.
    */
    var out = yes(s);
    out.raised = null;
    out.also = [];
    if ((s.taught || []).indexOf(spell.school) === -1 && rankOf(s, spell.school)) {
      out.raised = addWork(s, spell.school, TUNING.study.perSpell, null);
      if (out.raised) { feedSchools(s, spell.school, out.also); }
    }
    return out;
  }

  /** Is that spell already in their book. */
  function knowsSpell(state, name) {
    var s = state || fresh();
    var known = (s.spells && s.spells.known) || [];
    return known.indexOf(name) !== -1;
  }

  /*
    A SPELL TOME TEACHES UNDER THE SAME RULES AS THE PANEL. Patrick, 29
    September, on issue #1026: "No they still need the spell points, the
    level, and a spell from the level below."

    Until then the engine taught any tome's spell to anybody who read it
    (ReadBookEvent in the fork) and none of pickSpell's rules were asked, so a
    Smith could read Fireball and cast it. Now mp.onReadBook asks
    learnFromTome, and the tome teaches only when all three hold:
      points  a spell point to spend (spellPoints: a mage's stored points, or
              what is left under the cap for somebody a Master mage taught)
      level   their rank in the spell's school has reached the spell's rank
      below   they already know a spell of that school one rank down; Novice
              has nothing below it
    Otherwise nothing is learned, the tome is kept, and every one of the
    three that is missing is said. That is everybody, Enchanters included:
    a staff spell is learned from its tome only through these same rules.

    A tome's spell is the book's own entry when SPELL_IDS has its form id, so
    the rulebook decides a spell it lists. A spell it does not list (the magic
    mods' own) is refused, whatever school and rank the tomes block read out
    of the game's records: only the book is granted (magic.md, #1387). Until
    that rule such a spell was written into the book with its school and rank
    in spells.tomes; bookClean takes those back out.
  */

  /** Skyrim's minimum skill level to a rank: Apprentice and Adept are both Advanced, as SPELLS sorts them. */
  function rankForLevel(level) {
    var n = Number(level);
    if (!isFinite(n) || n < 0) { return null; }
    if (n >= 100) { return 'master'; }
    if (n >= 75) { return 'expert'; }
    if (n >= 25) { return 'advanced'; }
    return 'novice';
  }

  /** The book's entry for a spell by its form id desc ('1c789:Skyrim.esm'), or null. */
  function spellByDesc(desc) {
    var want = String(desc || '').toLowerCase();
    if (!want) { return null; }
    for (var name in SPELL_IDS) {
      if (own(SPELL_IDS, name) && String(SPELL_IDS[name]).toLowerCase() === want) {
        return spellAt(name);
      }
    }
    for (var key in TRADITIONS) {
      if (!own(TRADITIONS, key)) { continue; }
      for (var spell in TRADITIONS[key].tomes) {
        if (!own(TRADITIONS[key].tomes, spell)) { continue; }
        var t = traditionSpell(spell);
        if (t && String(t.desc).toLowerCase() === want) { return t; }
      }
    }
    return null;
  }

  /** The form id desc a spell is put on a character with: the book's (SPELL_IDS), or a tradition's, or ''. */
  function spellDesc(name) {
    if (own(SPELL_IDS, name) && SPELL_IDS[name]) { return String(SPELL_IDS[name]); }
    var t = traditionSpell(name);
    return t ? t.desc : '';
  }

  function word(key) { return String(key).charAt(0).toUpperCase() + String(key).slice(1); }

  /**
    Which of the three this character is missing for this spell, as
    { what: 'points' | 'level' | 'below', why: '<what is needed, and what they have>' }.
    Empty when nothing is missing. spell is { name, school, rank }.
  */
  function tomeMissing(state, spell) {
    var s = state || fresh();
    var out = [];
    var school = word(spell.school);
    if (spellPoints(s) <= 0) {
      var because = s.prof === 'mage'
        ? 'a mage earns one with every rank, and ' + LIMITS.collegeSemester + ' with a semester at the College'
        : (!schoolsOf(s).length
          ? 'magic is not yours until a Master mage takes you on'
          : (placesLeft(s) <= 0
            ? 'anybody who is not a Mage holds ' + LIMITS.outsiderSpells + ' spells at most'
            : 'anybody who is not a Mage earns one with a semester at the College'));
      out.push({ what: 'points', why: 'a spell point to spend, and you have none (' + because + ')' });
    }
    var have = rankOf(s, spell.school);
    if (!have || rankIndex(have) < rankIndex(spell.rank)) {
      out.push({ what: 'level', why: word(spell.rank) + ' rank in ' + school + ', and you ' +
                 (have ? 'are ' + word(have) + ' in it' : 'have no rank in it') });
    }
    var below = RANKS[rankIndex(spell.rank) - 1];
    if (below && !knowsRank(s, spell.school, below)) {
      out.push({ what: 'below', why: (/^[aeiou]/.test(below) ? 'an ' : 'a ') + word(below) + ' ' + school +
                 ' spell you already know, and you know none' });
    }
    return out;
  }

  /**
    Reading a tome of spell ({ name, school, rank }). Answers what pickSpell
    answers on a yes, or { ok: false, why, missing } with every one of the
    three that stands in the way. A spell already in the book is a no with
    why 'you already know that one' and nothing missing.
  */
  function learnFromTome(state, spell, member) {
    if (!spell || !spell.name || SCHOOLS.indexOf(spell.school) === -1 || rankIndex(spell.rank) < 0) {
      return no('that tome\'s spell has no school and rank the rules can read');
    }
    var s = clone(state);
    if (knowsSpell(s, spell.name)) { return no('you already know that one'); }
    var listed = spellAt(spell.name);
    if (!listed || listed.school !== spell.school || listed.rank !== spell.rank) {
      var off = no(OFF_BOOK);
      off.offBook = true;
      return off;
    }
    if (listed.tradition && !memberOf(member, listed.tradition)) { return notMember(listed); }
    var missing = tomeMissing(s, spell);
    if (missing.length) {
      var r = no('missing ' + missing.map(function (m) { return m.what; }).join(', '));
      r.missing = missing;
      return r;
    }
    return addToBook(s, spell, 'a tome');
  }

  var OFF_BOOK = 'it is not in the College\'s book, and only the book\'s spells are granted here';

  /*
    ONLY THE BOOK IS GRANTED (#1387). A spell a tome taught before that rule
    (#1026 wrote a magic mod's spell into the book, its school and rank in
    spells.tomes) comes back out: the name leaves known and tomes, and a mage
    has the spell point it cost back. Somebody a Master mage taught has the
    place back, because the cap counts the names. The college block takes the
    spell itself off the character.
  */
  function bookClean(state) {
    var s = clone(state);
    var known = (s.spells && s.spells.known) || [];
    var keep = [], gone = [];
    for (var i = 0; i < known.length; i++) {
      // A tradition spell (#8583) stays by its name, so a record that could
      // not be read this once never takes a learned spell back.
      if (spellAt(known[i]) || traditionName(known[i])) { keep.push(known[i]); } else { gone.push(known[i]); }
    }
    var out = yes(s);
    out.removed = gone;
    if (!gone.length) { return out; }
    s.spells.known = keep;
    if (s.spells.tomes) {
      for (var j = 0; j < gone.length; j++) { delete s.spells.tomes[gone[j]]; }
      if (!Object.keys(s.spells.tomes).length) { delete s.spells.tomes; }
    }
    if (s.prof === 'mage') { s.spells.points = (Number(s.spells.points) || 0) + gone.length; }
    return out;
  }

  /*
    A SEMESTER AT THE COLLEGE (#1387). docs/systems/magic.md, "A semester".

    A semester is LIMITS.semesterHours of real time. Studying in the College
    hands a mage LIMITS.collegeSemester spell points, and somebody a Master
    mage took on (teach, /apprentice) LIMITS.outsiderSemester, which only
    buys a Novice spell of the school they were taught because that is the
    only school they have and it never leaves Novice. Nobody else is handed
    anything. It does not fire again until LIMITS.semesterHours have passed
    since the last one that did; studied is that moment, stored on the
    character, so logging out and a restart do not reset it. Where somebody
    stands is the college block's to say, not a rule: this is handed the
    time and answers from the state alone.

    Nothing here is typed. The College page in the Esc menu sends it (Patrick, 4 Oct:
    no commands for things people do).
  */
  function semesterOpens(state) {
    var last = Number(state && state.studied) || 0;
    return last ? last + LIMITS.semesterHours * 3600000 : 0;
  }

  /** The spell points a study desk hands this character for a semester. */
  function semesterGain(state) {
    return state.prof === 'mage' ? LIMITS.collegeSemester : LIMITS.outsiderSemester;
  }

  function hoursAndMinutes(ms) {
    var m = Math.max(1, Math.ceil((Number(ms) || 0) / 60000));
    var h = Math.floor(m / 60);
    m = m % 60;
    var parts = [];
    if (h) { parts.push(h + (h === 1 ? ' hour' : ' hours')); }
    if (m) { parts.push(m + (m === 1 ? ' minute' : ' minutes')); }
    return parts.join(' and ');
  }

  function study(state, now, giver, extra) {
    var s = clone(state);
    var t = Number(now) || 0;
    var mage = s.prof === 'mage';
    if (mage && !(s.schools || []).length) { return no('pick your schools first'); }
    if (!mage && !schoolsOf(s).length) {
      return no((giver || 'the College') + ' hands spell points to a mage, or to somebody a Master mage has taken on, and magic is not yours yet');
    }
    var opens = semesterOpens(s);
    if (opens && t < opens) {
      var r = no('a semester is ' + LIMITS.semesterHours + ' hours, and your next one opens in ' +
                 hoursAndMinutes(Math.min(LIMITS.semesterHours * 3600000, opens - t)));
      r.wait = opens - t;
      return r;
    }
    if (!s.spells) { s.spells = { points: 0, known: [] }; }
    // A lesson gives more than a desk (#10543).
    var gain = semesterGain(s) + (Number(extra) || 0);
    s.spells.points = (Number(s.spells.points) || 0) + gain;
    s.studied = t;
    var out = yes(s);
    out.gained = gain;
    out.school = mage ? null : schoolsOf(s)[0];
    return out;
  }

  /*
    STAFF SPELLS, AN ENCHANTER'S OWN SPELL BOOK. Patrick, 29 September, on
    issue #1128: "Enchanters also get their own spell point and spell
    unlocking system like the Mages have, so they can actually learn staff
    spells: like Mages, they do not need the tomes; their Enchanter rank
    decides which ranks they can unlock", and "just like mages enchanters
    can't unlock a spell even if they are the correct rank and have the spell
    points, they must also have at least one spell of the level below".

    So it is the Mage's system, point for point, with the Bladebinder half in
    place of a school:
      points  staff spell points. An Enchanter starts with two
              (LIMITS.enchanterStartStaff), earns one with every Bladebinder
              rank and two at Master (rankUp), and spends one per spell, on
              K, with no tome (pickStaffSpell).
      level   the Enchanter's Bladebinder rank has reached the spell's rank.
      below   they have already unlocked a staff spell one rank down; Novice
              has nothing below it.
    What a staff binds is recorded in staffSpells, by the spell's form id
    desc, and the staff gate asks that list and nothing else.

    AND FOR EVERYBODY ELSE, THE NON-MAGE RULES. "A non-Enchanter taught by a
    Master Enchanter follows the same rules a non-Mage has for magic: needs
    the tome and an earned spell point, and can only learn Novice." A Master
    Bladebinder teaching them (teach, once, and it counts as one of their two
    other trades) is what gives them standing in the half, at Novice for good.
    They learn a staff spell only from its tome (learnStaffFromTome), and
    what they hold is places under the same cap a non-mage has for spells,
    LIMITS.outsiderSpells, never more.

    The staff table (STAFF_SPELLS) lives in the staff spells block further
    down, so these rules are handed the spell as { desc, name, rank } and a
    rankOfStaff(desc) that answers the rank of any staff spell, the way
    learnFromTome is handed its spell by the tomes block.
  */

  /** Is this character an Enchanter, whose staff spells are unlocked on K. */
  function isEnchanter(state) { return !!state && state.prof === 'enchanter'; }

  /** Taught the Bladebinder half by a Master Enchanter, and not an Enchanter. */
  function staffTaught(state) {
    var s = state || fresh();
    return !isEnchanter(s) && (s.taught || []).indexOf(STAFF_HALF) !== -1 && !!rankOf(s, STAFF_HALF);
  }

  /** The staff spells unlocked, as a fresh array of descs. */
  function staffKnown(state) {
    var list = state && state.staffSpells;
    return Array.isArray(list) ? list.slice() : [];
  }

  function knowsStaff(state, desc) { return staffKnown(state).indexOf(desc) !== -1; }

  /**
    Staff spell points to spend right now. An Enchanter's are stored, like a
    mage's, from the day they become one; a record with none stored holds
    none, and is not read as what the rank has given (#3265). Somebody a
    Master Enchanter taught has the places left under the non-mage cap.
    Anybody else has none.
  */
  function staffPoints(state) {
    var s = state || fresh();
    if (isEnchanter(s)) {
      return typeof s.staffPoints === 'number' ? s.staffPoints : 0;
    }
    if (!staffTaught(s)) { return 0; }
    return Math.max(0, LIMITS.outsiderSpells - staffKnown(s).length);
  }

  /** Has this character unlocked any staff spell of that rank. */
  function knowsStaffRank(state, rank, rankOfStaff) {
    var known = staffKnown(state);
    for (var i = 0; i < known.length; i++) {
      if (typeof rankOfStaff === 'function' && rankOfStaff(known[i]) === rank) { return true; }
    }
    return false;
  }

  /**
    Which of the three this character is missing for this staff spell, as
    { what: 'points' | 'level' | 'below', why }, the shape tomeMissing gives.
    Empty when nothing is missing. spell is { desc, name, rank }.
  */
  function staffMissing(state, spell, rankOfStaff) {
    var s = state || fresh();
    var out = [];
    if (staffPoints(s) <= 0) {
      var because = isEnchanter(s)
        ? 'an Enchanter earns one with every Bladebinder rank'
        : (staffTaught(s)
          ? 'somebody a Master Enchanter taught holds ' + LIMITS.outsiderSpells + ' staff spells at most'
          : 'staff spells are an Enchanter\'s, or taught by a Master Enchanter');
      out.push({ what: 'points', why: 'a staff spell point to spend, and you have none (' + because + ')' });
    }
    var have = rankOf(s, STAFF_HALF);
    if (!have || rankIndex(have) < rankIndex(spell.rank)) {
      out.push({ what: 'level', why: word(spell.rank) + ' rank as a Bladebinder, the half that makes staves, and you ' +
                 (have ? 'are ' + word(have) + (staffTaught(s) ? ', which a taught trade never goes past' : '')
                       : 'have no rank in it') });
    }
    var below = RANKS[rankIndex(spell.rank) - 1];
    if (below && !knowsStaffRank(s, below, rankOfStaff)) {
      out.push({ what: 'below', why: (/^[aeiou]/.test(below) ? 'an ' : 'a ') + word(below) +
                 ' staff spell you have already unlocked, and you have none' });
    }
    return out;
  }

  /** The refusal for a list of missing requirements, every one of them named. */
  function staffNeeds(spell, missing) {
    var needs = missing.map(function (m) { return m.why; });
    var list = needs.length === 1 ? needs[0]
      : needs.slice(0, -1).join('; ') + '; and ' + needs[needs.length - 1];
    return 'to unlock ' + spell.name + ' (' + word(spell.rank) + ') for staves you need ' + list;
  }

  /** The staff spell into a state already cloned and checked, and the point it costs. */
  function addStaff(s, spell) {
    // An Enchanter spends a stored point. Somebody a Master Enchanter taught
    // spends a place under the cap, which is the push below and nothing else.
    if (isEnchanter(s)) { s.staffPoints = staffPoints(s) - 1; }
    s.staffSpells = staffKnown(s);
    s.staffSpells.push(spell.desc);
    return yes(s);
  }

  function badStaff(spell) {
    return !spell || !spell.desc || !spell.name || rankIndex(spell.rank) < 0;
  }

  /**
    An Enchanter unlocks a staff spell on K, with no tome: pickSpell's rules
    over the Bladebinder rank. Answers { ok, state } or { ok: false, why,
    missing } with every one of the three that stands in the way.
  */
  function pickStaffSpell(state, spell, rankOfStaff) {
    if (badStaff(spell)) { return no('that is not a staff spell whose rank can be read'); }
    var s = clone(state);
    if (!isEnchanter(s)) {
      return no(staffTaught(s)
        ? 'somebody a Master Enchanter taught learns a staff spell from its tome, not here'
        : 'staff spells are unlocked by Enchanters');
    }
    if (knowsStaff(s, spell.desc)) { return no('you have already unlocked ' + spell.name + ' for staves'); }
    var missing = staffMissing(s, spell, rankOfStaff);
    if (missing.length) {
      var r = no(staffNeeds(spell, missing));
      r.missing = missing;
      return r;
    }
    return addStaff(s, spell);
  }

  /**
    Somebody a Master Enchanter taught reads the tome of a staff spell: the
    non-mage rules, a place under the cap and Novice only (the taught half
    never leaves Novice, so the level rule is what holds them there).
  */
  function learnStaffFromTome(state, spell, rankOfStaff) {
    if (badStaff(spell)) { return no('that tome\'s spell is not a staff spell whose rank can be read'); }
    var s = clone(state);
    if (!staffTaught(s)) {
      return no(isEnchanter(s)
        ? 'an Enchanter unlocks staff spells in the Esc menu, with no tome'
        : 'staff spells are an Enchanter\'s, or taught by a Master Enchanter');
    }
    if (knowsStaff(s, spell.desc)) { return no('you have already unlocked ' + spell.name + ' for staves'); }
    var missing = staffMissing(s, spell, rankOfStaff);
    if (missing.length) {
      var r = no(staffNeeds(spell, missing));
      r.missing = missing;
      return r;
    }
    return addStaff(s, spell);
  }

  /**
    The engine's hitMods for this character (#9823): the points in Backstab,
    Mounted and Dual wield, and the hit perks it holds, by TUNING.hitMods, over what everybody has.
  */
  function hitModsOf(state) {
    var s = state || fresh();
    var out = Object.assign({}, TUNING.hitMods.everybody);
    var into = function (skill) { return (s.tree && own(s.tree, skill) && Number(s.tree[skill])) || 0; };
    var stab = into('backstab'), ride = into('mounted'), both = into('dualwield');
    if (stab > 0) { out.sneakAttackMult = 1 + TUNING.hitMods.backstabPerPoint * stab; }
    if (ride > 0) { out.mountedMult = 1 + TUNING.hitMods.mountedPerPoint * ride; }
    if (both > 0) { out.dualWieldSpeedMult = 1 + TUNING.hitMods.dualwieldPerPoint * both; }
    var held = perks(s);
    for (var i = 0; i < held.length; i++) {
      var m = own(TUNING.hitMods, held[i]) ? TUNING.hitMods[held[i]] : null;
      if (!m || typeof m !== 'object') { continue; }
      for (var k in m) { if (own(m, k)) { out[k] = m[k]; } }
    }
    return out;
  }

  /**
    How many times its effect's own duration this character's summons last
    (#9823): 1 and a twentieth a point in Conjuration, 1 for none.
  */
  function summonLengthOf(state) {
    var s = state || fresh();
    var n = (s.tree && own(s.tree, 'conjuration') && Number(s.tree.conjuration)) || 0;
    return n > 0 ? 1 + TUNING.summonLengthPerPoint * n : 1;
  }

  /**
    How many times its usual time this character's Alteration spells that
    hold, hold (#9823): 1 and a twentieth a point in Alteration, 1 for none.
  */
  function spellLengthOf(state) {
    var s = state || fresh();
    var n = (s.tree && own(s.tree, 'alteration') && Number(s.tree.alteration)) || 0;
    return n > 0 ? 1 + TUNING.spellLengthPerPoint * n : 1;
  }

  /** Every perk this character holds right now, from state alone. */
  function perks(state) {
    var out = [];
    var s = state || fresh();
    if (s.prof && s.ranks) {
      var p = own(PROFESSIONS, s.prof) ? PROFESSIONS[s.prof] : null;
      var mine = s.half ? [s.half] : (s.schools || []);
      for (var i = 0; i < mine.length; i++) {
        if (rankOf(s, mine[i]) === 'master' && p && p.perk) { out.push(p.perk.key); break; }
      }
    }
    for (var attr in TREE) {
      for (var k in TREE[attr].skills) {
        if (TREE[attr].skills[k].perkIn === false) { continue; }
        if ((s.tree && own(s.tree, k) && s.tree[k]) >= LIMITS.skillCap) { out.push(TREE[attr].skills[k].perk); }
      }
    }
    return out;
  }

  /**
    Can this character do this half's work at this rank. The one question
    every crafting and gathering gate asks. A taught half answers yes only at
    novice; anything they have no standing in answers no.
  */
  function canWork(state, half, rank) {
    var have = rankOf(state, half);
    if (!have) { return false; }
    return rankIndex(have) >= rankIndex(rank || 'novice');
  }

  /** The class verbs. The only question the five gates ask. */
  function canDo(state, verb) {
    var s = state || fresh();
    var cls = classFor(verb);
    return !!s.cls && !!cls && (s.cls === cls || taughtClass(s, cls));
  }

  g.__thornswoodProgression = {
    TABLE: TABLE, SPELLS: SPELLS, SPELL_IDS: SPELL_IDS, TUNING: TUNING,
    fresh: fresh, clone: clone,
    pickClass: pickClass, setClassForTesting: setClassForTesting, changeChoice: changeChoice, changeCost: changeCost, changeCount: changeCount,
    pickProfession: pickProfession, setProfessionForTesting: setProfessionForTesting,
    captureKnowledge: captureKnowledge, activeKnowledge: activeKnowledge, teach: teach,
    teachClass: teachClass, taughtClass: taughtClass,
    takeOn: takeOn, release: release,
    rankUp: rankUp, pickThirdSchool: pickThirdSchool, spendPoint: spendPoint,
    creationPoints: creationPoints, settleStartingPoints: settleStartingPoints, holdsUnlock: holdsUnlock, refundCreationPoints: refundCreationPoints,
    pointOrigins:pointOrigins, unlockChoices:unlockChoices, buyUnlock:buyUnlock, UNLOCKS:UNLOCKS,
    perks: perks, hitModsOf: hitModsOf, summonLengthOf: summonLengthOf, spellLengthOf: spellLengthOf, canWork: canWork, canDo: canDo,
    treeBranches: treeBranches, skillShut: skillShut, TREE_BRANCHES: TREE_BRANCHES,
    halvesOf: halvesOf, sisterOf: sisterOf, classFor: classFor,
    creditWork: creditWork, workDone: workDone, workNeeded: workNeeded,
    xpGroupOf: xpGroupOf, xpMultiplier: xpMultiplier, CLASSES: CLASSES, PROFESSIONS: PROFESSIONS,
    nextRank: nextRank, rankOf: rankOf, treeApplies: treeApplies, cheaperOf: cheaperOf,
    has: own,
    pickSpell: pickSpell, teachSpell: teachSpell, teachable: teachable, masterTomeDesc: masterTomeDesc, spellAt: spellAt, spellPoints: spellPoints,
    knowsSpell: knowsSpell, schoolsOf: schoolsOf,
    rankForLevel: rankForLevel, spellByDesc: spellByDesc, spellDesc: spellDesc,
    TRADITIONS: TRADITIONS, setTraditionReader: setTraditionReader, traditionSpell: traditionSpell,
    traditionSpells: traditionSpells, traditionName: traditionName,
    tomeMissing: tomeMissing, learnFromTome: learnFromTome,
    study: study, bookClean: bookClean, semesterOpens: semesterOpens, semesterGain: semesterGain, hoursAndMinutes: hoursAndMinutes,
    placesLeft: placesLeft, OFF_BOOK: OFF_BOOK,
    STAFF_HALF: STAFF_HALF, isEnchanter: isEnchanter, staffTaught: staffTaught,
    staffKnown: staffKnown, knowsStaff: knowsStaff, staffPoints: staffPoints,
    staffMissing: staffMissing, pickStaffSpell: pickStaffSpell,
    learnStaffFromTome: learnStaffFromTome
  };
})();
// ==== end thornswood progression ====

