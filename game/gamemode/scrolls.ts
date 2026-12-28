// ==== thornswood scrolls ====
/*
  A SCROLL IS A SPELL ANYBODY CAN READ (#10537). Patrick, 27 December 2026, on
  his page: "Mages write them, anybody can read one. Made at the writing desk
  from paper, ink and a soul gem, up to the writer's rank. Somebody who is no
  mage can read Novice and Advanced ones. It is used up, and no robe is
  needed."

  Four parts of the server carry that:
    who writes one   craftAnswer (the-benches.ts), the rule of the tomes: a
                     Mage, of the spell's school, up to their rank in it.
                     game/data/scrolls.json is the list of recipes
    who reads one    mayRead below, asked by the gate every hand and body slot
                     passes (mp.onEquipItemAttempt, strength-weapons.ts)
    what it does     the engine: a cast from a scroll takes the scroll and
                     asks for no robe and no known spell
    which spell      spellOf below, for anything that goes by the spell cast:
                     the caster is named on the wire with the scroll's id, not
                     the spell's

  A mage reads any scroll, of any school: the option names somebody who is no
  mage, and a scroll is how a mage has a school that is not theirs. Somebody a
  master taught is still not a mage. A character that cannot be read is no
  decision, the same as for the heavy weapons beside this.

  SCROLLS is the list's scrolls and the spell of each, by the names the book
  has them under; game/tests/test-10537-scrolls.js holds it to the list. A
  scroll that is not on it (one staff gave, or a mod's) is read by its own
  record, as a tome's spell is: its half cost perk, then its effects.
*/
(function () {
  'use strict';
  var g = globalThis;
  var SCROLLS = {
    // Destruction
    '96598:Skyrim.esm': 'Firebolt', '96599:Skyrim.esm': 'Ice Spike', '9659a:Skyrim.esm': 'Lightning Bolt',
    '965a8:Skyrim.esm': 'Fire Rune', '965a9:Skyrim.esm': 'Frost Rune', '965aa:Skyrim.esm': 'Lightning Rune',
    'a44ae:Skyrim.esm': 'Fireball', 'a44af:Skyrim.esm': 'Ice Storm', 'a44b0:Skyrim.esm': 'Chain Lightning',
    'a44ab:Skyrim.esm': 'Flame Cloak', 'a44ac:Skyrim.esm': 'Frost Cloak', 'a44ad:Skyrim.esm': 'Lightning Cloak',
    '2a3058:Odin - Skyrim Magic Overhaul.esp': 'Firehand', '2a305a:Odin - Skyrim Magic Overhaul.esp': 'Frosthand',
    '393fa:Odin - Skyrim Magic Overhaul.esp': 'Stormhand', '26b45d:Odin - Skyrim Magic Overhaul.esp': 'Incinerate',
    '26b461:Odin - Skyrim Magic Overhaul.esp': 'Icy Spear', '26b45f:Odin - Skyrim Magic Overhaul.esp': 'Thunderbolt',
    '26b457:Odin - Skyrim Magic Overhaul.esp': 'Firebloom', '26b459:Odin - Skyrim Magic Overhaul.esp': 'Frostbloom',
    '26b45b:Odin - Skyrim Magic Overhaul.esp': 'Shockbloom', 'a44b1:Skyrim.esm': 'Fire Storm',
    'a44b2:Skyrim.esm': 'Blizzard',
    // Restoration
    '2611f0:Odin - Skyrim Magic Overhaul.esp': 'Spider Touch', '965af:Skyrim.esm': 'Fast Healing',
    'a44bf:Skyrim.esm': 'Turn Lesser Undead', '965b0:Skyrim.esm': 'Turn Undead', 'b64b3:Skyrim.esm': 'Close Wounds',
    'a44c1:Skyrim.esm': 'Heal Other', '2611fd:Odin - Skyrim Magic Overhaul.esp': 'Shield of Daybreak',
    '2611f5:Odin - Skyrim Magic Overhaul.esp': 'Troll\'s Blood',
    '3af3f:Odin - Skyrim Magic Overhaul.esp': 'Destroy Living', 'a44c2:Skyrim.esm': 'Viperblast',
    'a44c3:Skyrim.esm': 'Circle of Protection', 'a44c6:Skyrim.esm': 'Turn Greater Undead',
    '3b4b8:Odin - Skyrim Magic Overhaul.esp': 'Circle of Ash', 'a44c4:Skyrim.esm': 'Shield of Sanctuary',
    '218f2:Skyrim.esm': 'Bane of the Undead', '26120f:Odin - Skyrim Magic Overhaul.esp': 'Poison Nova',
    '261212:Odin - Skyrim Magic Overhaul.esp': 'Splendor',
    // Alteration
    '9659b:Skyrim.esm': 'Candlelight', '9659c:Skyrim.esm': 'Oakflesh',
    '1b82a4:Odin - Skyrim Magic Overhaul.esp': 'Feet of Notorgo', '965a2:Skyrim.esm': 'Magelight',
    '965a3:Skyrim.esm': 'Stoneflesh', '1019ae:Skyrim.esm': 'Detect Life', 'a449b:Skyrim.esm': 'Ironflesh',
    'a449c:Skyrim.esm': 'Waterbreathing', '275689:Odin - Skyrim Magic Overhaul.esp': 'Alter Body',
    '27a7b6:Odin - Skyrim Magic Overhaul.esp': 'Ease Burden',
    '298e33:Odin - Skyrim Magic Overhaul.esp': 'Gonar\'s Greed',
    '298e35:Odin - Skyrim Magic Overhaul.esp': 'Haste Mount', '3a9c1:Odin - Skyrim Magic Overhaul.esp': 'Latch Crack',
    '27568d:Odin - Skyrim Magic Overhaul.esp': 'Slowfall', '27f8ba:Odin - Skyrim Magic Overhaul.esp': 'Barricade',
    '293d1b:Odin - Skyrim Magic Overhaul.esp': 'Corrosion', '3a449:Odin - Skyrim Magic Overhaul.esp': 'Early Warning',
    '1b82b7:Odin - Skyrim Magic Overhaul.esp': 'Haste', '1b82c9:Odin - Skyrim Magic Overhaul.esp': 'Lighten Load',
    '27f8d0:Odin - Skyrim Magic Overhaul.esp': 'Resist Elements',
    '275693:Odin - Skyrim Magic Overhaul.esp': 'Vulnerability', '27a7ac:Odin - Skyrim Magic Overhaul.esp': 'Enfeeble',
    'a449e:Skyrim.esm': 'Ebonyflesh', 'a449d:Skyrim.esm': 'Paralyze',
    '1b82c4:Odin - Skyrim Magic Overhaul.esp': 'Daynar\'s Relief',
    '2849dd:Odin - Skyrim Magic Overhaul.esp': 'Ekash\'s Locksplitter',
    '1b82bd:Odin - Skyrim Magic Overhaul.esp': 'Greater Haste',
    '3a451:Odin - Skyrim Magic Overhaul.esp': 'Selyn\'s Mist Slippers',
    '275695:Odin - Skyrim Magic Overhaul.esp': 'Dazzling Flash',
    '293d1d:Odin - Skyrim Magic Overhaul.esp': 'Dire Corrosion',
    '293d10:Odin - Skyrim Magic Overhaul.esp': 'Dire Vulnerability', 'e0cd6:Skyrim.esm': 'Dragonhide',
    '21876:Skyrim.esm': 'Mass Paralysis', '85572:Odin - Skyrim Magic Overhaul.esp': 'Mass Haste',
    // Conjuration
    '9659f:Skyrim.esm': 'Conjure Familiar', '9659e:Skyrim.esm': 'Raise Zombie',
    '965a5:Skyrim.esm': 'Conjure Flame Atronach', '965a4:Skyrim.esm': 'Reanimate Corpse',
    '965a7:Skyrim.esm': 'Soul Trap', 'a44a0:Skyrim.esm': 'Conjure Frost Atronach',
    'a449f:Skyrim.esm': 'Banish Daedra', 'a44a3:Skyrim.esm': 'Revenant',
    '1afd12:Odin - Skyrim Magic Overhaul.esp': 'Conjure Feline Familiar',
    'd434b:Odin - Skyrim Magic Overhaul.esp': 'Conjure Gloom Wraith',
    '1afd0c:Odin - Skyrim Magic Overhaul.esp': 'Soul Harvest',
    '1bf051:Odin - Skyrim Magic Overhaul.esp': 'Exhume Wolf', 'a44a1:Skyrim.esm': 'Conjure Storm Atronach',
    'a44a5:Skyrim.esm': 'Dread Zombie', 'a44a6:Skyrim.esm': 'Expel Daedra', 'a44a4:Skyrim.esm': 'Command Daedra',
    '1afd10:Odin - Skyrim Magic Overhaul.esp': 'Conjure Dread Shade',
    '1afd08:Odin - Skyrim Magic Overhaul.esp': 'Conjure Houndmaster',
    '1afd14:Odin - Skyrim Magic Overhaul.esp': 'Conjure Ursine Familiar',
    '1afd0e:Odin - Skyrim Magic Overhaul.esp': 'Soul Shroud', 'a44a7:Skyrim.esm': 'Dead Thrall',
    'a44a8:Skyrim.esm': 'Flame Thrall', 'a44a9:Skyrim.esm': 'Frost Thrall', 'a44aa:Skyrim.esm': 'Storm Thrall',
    '1afd0a:Odin - Skyrim Magic Overhaul.esp': 'Daedric Thrall',
    // Illusion
    '965a0:Skyrim.esm': 'Courage', '965a1:Skyrim.esm': 'Fury',
    '229636:Odin - Skyrim Magic Overhaul.esp': 'Crying Eye', '965ad:Skyrim.esm': 'Calm', '965ae:Skyrim.esm': 'Fear',
    '965ab:Skyrim.esm': 'Muffle', 'a44b6:Skyrim.esm': 'Frenzy', 'a44b5:Skyrim.esm': 'Rally',
    'a44b7:Skyrim.esm': 'Invisibility', '2c16a1:Odin - Skyrim Magic Overhaul.esp': 'Hush',
    '21a2ed:Odin - Skyrim Magic Overhaul.esp': 'Simulacrum',
    '238972:Odin - Skyrim Magic Overhaul.esp': 'Discordant Wail',
    '2c67b7:Odin - Skyrim Magic Overhaul.esp': 'Expose Weakness',
    '233867:Odin - Skyrim Magic Overhaul.esp': 'Greater Simulacrum',
    '21f3ff:Odin - Skyrim Magic Overhaul.esp': 'Mute', '17b5cb:Odin - Skyrim Magic Overhaul.esp': 'Panic',
    '17b5c6:Odin - Skyrim Magic Overhaul.esp': 'Soothe',
    '2cb8c2:Odin - Skyrim Magic Overhaul.esp': 'Tevral\'s Sensor', 'a44b9:Skyrim.esm': 'Pacify',
    'a44ba:Skyrim.esm': 'Rout', 'a44be:Skyrim.esm': 'Call to Arms',
    '17b5bd:Odin - Skyrim Magic Overhaul.esp': 'Bravery', '22452d:Odin - Skyrim Magic Overhaul.esp': 'Cloak Other',
    '238974:Odin - Skyrim Magic Overhaul.esp': 'Dirge', '2cb8c8:Odin - Skyrim Magic Overhaul.esp': 'Expose Spirit',
    '293d16:Odin - Skyrim Magic Overhaul.esp': 'Purge Magic', '17b5b5:Odin - Skyrim Magic Overhaul.esp': 'Rage',
    '21a2ef:Odin - Skyrim Magic Overhaul.esp': 'Shadow Legion',
    '21f408:Odin - Skyrim Magic Overhaul.esp': 'Wizard Rend', 'a44bc:Skyrim.esm': 'Harmony',
    'a44bd:Skyrim.esm': 'Hysteria', 'a44bb:Skyrim.esm': 'Mayhem',
    '23897c:Odin - Skyrim Magic Overhaul.esp': 'Death Howl',
    '38915:Odin - Skyrim Magic Overhaul.esp': 'Elevram\'s Sty',
    '38e81:Odin - Skyrim Magic Overhaul.esp': 'Shadow Weave'
  };
  var ANYBODY = ['novice', 'advanced'];

  function slog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[scrolls]');
    console.log(a.join(' '));
  }
  function word(key) { return String(key).charAt(0).toUpperCase() + String(key).slice(1); }

  // By base id: a record never changes under a running server.
  var byId = {};
  /** What a scroll holds: { desc, name, spell, school, rank }, or null for anything that is no scroll. */
  function scrollOf(baseId) {
    var key = String(Number(baseId) || 0);
    if (Object.prototype.hasOwnProperty.call(byId, key)) { return byId[key]; }
    var P = g.__thornswoodProgression, T = g.__thornswoodTomes;
    var desc = '';
    try { desc = String(mp.getDescFromId(Number(baseId)) || ''); } catch (e) { desc = ''; }
    var out = null;
    if (Object.prototype.hasOwnProperty.call(SCROLLS, desc)) {
      var at = P.spellAt(SCROLLS[desc]);
      out = { desc: desc, name: 'Scroll of ' + SCROLLS[desc], spell: SCROLLS[desc], school: at.school, rank: at.rank };
    } else {
      var res = T.record.lookup(Number(baseId));
      if (res && res.record && String(res.record.type) === 'SCRL') {
        var sr = T.schoolAndRank(res);
        out = { desc: desc, name: T.nameOf(res, desc), spell: '', school: sr ? sr.school : '', rank: sr ? sr.rank : '' };
      }
    }
    byId[key] = out;
    return out;
  }

  /** The book's name of the spell a scroll casts, or '' for a scroll of none of them and for anything that is no scroll. */
  function spellOf(baseId) { var s = scrollOf(baseId); return s ? s.spell : ''; }

  /** The book's spell of a cast or a hit told by its desc, the scroll's own spell when it came off one, or null. */
  function bookSpell(desc) {
    var P = g.__thornswoodProgression;
    return Object.prototype.hasOwnProperty.call(SCROLLS, desc) ? P.spellAt(SCROLLS[desc]) : P.spellByDesc(desc);
  }

  /** The id of the spell a cast is of: for a scroll of the book, the spell's own; for anything else, the id it came with. */
  function castId(spellId) {
    var name = spellOf(spellId), desc = name ? g.__thornswoodProgression.spellDesc(name) : '';
    return desc ? idOf(desc) : spellId;
  }

  /** The book's name of the spell a writing desk row writes down, a tome's or a scroll's, or ''. */
  function spellWritten(row) {
    var out = String((row && row.out) || '');
    if (Object.prototype.hasOwnProperty.call(SCROLLS, out)) { return SCROLLS[out]; }
    var tome = out ? g.__thornswoodTomes.tomeSpell(idOf(out)) : null;
    return tome ? tome.name : '';
  }

  /*
    The answer for the equip gate: false keeps the scroll in the pack and says
    why, anything else leaves it to the other gates.
  */
  function mayRead(actorId, baseId) {
    var scroll = scrollOf(baseId);
    if (!scroll || !scroll.rank || ANYBODY.indexOf(scroll.rank) >= 0) { return undefined; }
    var C = g.__thornswoodCharacter;
    var held = C && C.PROPERTY ? mp.get(actorId, C.PROPERTY) : null;
    if (!held || held.v !== 1) { return undefined; }
    if (C.stateOf(actorId).prof === 'mage') { return undefined; }
    slog(Number(actorId).toString(16), 'is no mage, so', scroll.name, '(' + scroll.rank + ') stays in the pack');
    say(actorId, 'You cannot read ' + scroll.name + '. It is ' + word(scroll.rank) + ' magic, and only a Mage reads ' +
        'Expert and Master scrolls. Anybody can read a Novice or an Advanced one.');
    return false;
  }

  /*
    THE LOST SPELLS SOMEBODY HERE KNOWS (#10544), told to the dungeon loot
    block, which puts a lost tome back in a chest 60 days after the last of
    them was in the world (lostKnown, dungeon-loot.ts). Asked every ten
    minutes, so a visit shorter than that may not count.
  */
  var LOOK_MS = 10 * 60 * 1000;
  function lookForLost(now) {
    var P = g.__thornswoodProgression, C = g.__thornswoodCharacter, L = g.__thornswoodDungeonLoot;
    if (!P.LOST.length || !C || !L) { return; }
    var states = (mp.get(0, 'onlinePlayers') || []).map(function (id) { return mp.get(id, C.PROPERTY); });
    var known = P.LOST.filter(function (name) {
      return states.some(function (s) { return !!s && s.v === 1 && P.knowsSpell(s, name); });
    });
    if (known.length) { L.lostKnown(known, now); }
  }
  if (g.__thornswoodLostTimer) { clearInterval(g.__thornswoodLostTimer); }
  g.__thornswoodLostTimer = setInterval(function () {
    try { lookForLost(Date.now()); } catch (e) { slog('could not tell who knows the lost spells:', e); }
  }, LOOK_MS);

  g.__thornswoodScrolls = { SCROLLS: SCROLLS, ANYBODY: ANYBODY, scrollOf: scrollOf, spellOf: spellOf, bookSpell: bookSpell, castId: castId, spellWritten: spellWritten, mayRead: mayRead,
                             lookForLost: lookForLost };
  slog('ready:', Object.keys(SCROLLS).length, 'scrolls');
})();
// ==== end thornswood scrolls ====
