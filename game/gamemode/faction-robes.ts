// ==== thornswood faction robes ====
/*
  A FACTION'S OWN CLOTHES ARE A ROBE FOR ITS MEMBERS (#10547).

  A spell from the hand needs a worn robe, and the engine reads which body
  clothes are one off their records (SpellcastingRobes.h in the fork). So the
  three factions with magic of their own (P.TRADITIONS, #8583) could not cast
  in what they wear: Volkihar armour and Forsworn furs are no robe by their
  record, and the cultists' robes were one for everybody.

  Patrick, 27 Dec 2026, page answer A: Volkihar clothing, Forsworn furs and
  the cultists' clothes count as a robe for that faction's members, and for
  nobody else.

  CLOTHES below lists them, by tradition. The engine is told all of them at
  load (mp.setMemberRobes: nobody's robe by default), and per character the
  ones of the traditions they belong to (mp.setOwnRobes), at arrival and when
  a faction's book changes who is in it. It checks every cast with that, and
  tells the character's own game, which starts the cast.

  Each is the body piece of an outfit, named by its editor id. A hood,
  gloves and boots never made a robe and are not listed.
*/
(function () {
  'use strict';
  var g = globalThis;

  var CLOTHES = {
    volkihar: [
      '19adf:Dawnguard.esm',            // DLC01ClothesVampire
      '142c7:Dawnguard.esm',            // DLC1ArmorVampireArmorGray
      '191f2:Dawnguard.esm',            // DLC1ArmorVampireArmorGrayLight
      '191f3:Dawnguard.esm',            // DLC1ArmorVampireArmorRed
      'b5db:Dawnguard.esm',             // DLC1ArmorVampireArmorRoyalRed
      '194c5:Dawnguard.esm',            // DLC1ArmorVampireArmorValerica
      '15cb9:Dawnguard.esm',            // DLC1EnchClothesVampireRobesDestruction01 to 06
      '15cba:Dawnguard.esm',
      '15cbb:Dawnguard.esm',
      '15cbc:Dawnguard.esm',
      '15cbd:Dawnguard.esm',
      '15cbe:Dawnguard.esm',
      '15cbf:Dawnguard.esm',            // DLC1EnchClothesVampireRobesConjuration01 to 06
      '15cc0:Dawnguard.esm',
      '15cc1:Dawnguard.esm',
      '15cc2:Dawnguard.esm',
      '15cc3:Dawnguard.esm',
      '15cc4:Dawnguard.esm',
      '15cc5:Dawnguard.esm',            // DLC1EnchClothesVampireRobesMagickaRate02 to 05
      '15cc6:Dawnguard.esm',
      '15cc7:Dawnguard.esm',
      '15cc8:Dawnguard.esm',
      '3:cheddars_mashups.esl',         // ArmorVampireBattlemaster
      '3a:cheddars_mashups.esl',        // ArmorVampireStalker
      '15b:cheddars_mashups.esl',       // ArmorVampireBattlelord
      '833:MoreCraftableEquipment.esp', // MCEArmorVampireArmorRoyalRed
      'bfe48:Playable Rieklings.esp'    // DLC01ClothesVampire, a Riekling's cut
    ],
    forsworn: [
      'd8d50:Skyrim.esm',               // ForswornCuirass
      'eafd0:Skyrim.esm',               // MS02ForswornArmor
      '5:cheddars_mashups.esl',         // ForswornModestCuirass
      '5f:cheddars_mashups.esl',        // ArmorBonemoldCuirassForsworn
      '69d1f:Playable Rieklings.esp'    // 1RieklingForswornCuirass
    ],
    daedric: [
      '1cda6:Dragonborn.esm',           // DLC2CultistRobes
      '37b8a:Dragonborn.esm'            // DLC2ClothesCultistRobes
    ]
  };

  function rlog() {
    var a = Array.prototype.slice.call(arguments);
    a.unshift('[faction robes]');
    console.log(a.join(' '));
  }

  /*
    The form ids by tradition, less what the load order lacks, and the whole
    list for the engine. Read once: neither changes under a running server.
  */
  var IDS = {};
  var everything = [];
  Object.keys(CLOTHES).forEach(function (key) {
    IDS[key] = CLOTHES[key].map(function (desc) {
      try { return Number(mp.getIdFromDesc(desc)) || 0; } catch (e) { return 0; }
    }).filter(Boolean);
    var lacks = CLOTHES[key].length - IDS[key].length;
    if (lacks) { rlog(lacks, 'of the clothes of', key, 'are not in the load order'); }
    everything = everything.concat(IDS[key]);
  });

  /** Tell the engine what this character may cast in beside everybody's robes. */
  function tell(actorId) {
    var college = g.__thornswoodCollege;
    var ids = [];
    ((college && college.traditionsOf(actorId)) || []).forEach(function (key) { ids = ids.concat(IDS[key] || []); });
    // The engine tells the game only what changed.
    try { mp.setOwnRobes(actorId, ids); }
    catch (e) { rlog('could not say what', actorId.toString(16), 'casts in:', e); }
    return ids;
  }

  /** Everybody in the world, when a faction's book changed. */
  function tellAll() {
    var all = [];
    try { all = mp.get(0, 'onlinePlayers') || []; } catch (e) { all = []; }
    all.forEach(tell);
  }

  mp.setMemberRobes(everything);

  g.__thornswoodFactionRobes = { CLOTHES: CLOTHES, tell: tell, tellAll: tellAll };
  tellAll();
  rlog('ready:', everything.length, 'garments are a robe for their faction alone');
})();
// ==== end thornswood faction robes ====

