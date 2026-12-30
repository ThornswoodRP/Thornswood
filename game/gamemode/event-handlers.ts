// ---------------------------------------------------------------------------
// event handlers
//
// Every event a client can raise, and what this file answers to each, is
// listed once, over mp.onTakeItem beside mp.onPutItem further down.
// ---------------------------------------------------------------------------

ensureProperties();
startChargenTimer();

/*
  The engine clears native registrations but keeps mp across reloads. Two
  parts wrap the same equipment event, each holding the other one's last
  callback and, through it, the previous load's tables (#9718). Unwrap
  our layers once before either part registers. Stop at any other handler.
  Walk the whole chain for a server that has already reloaded several times.
*/
(function () {
  let handler = mp.onEquipItemAttempt;
  while (typeof handler === 'function') {
    if (Object.prototype.hasOwnProperty.call(handler, '__thornswoodCuffsHeld')) {
      handler = handler.__thornswoodCuffsHeld;
    } else if (Object.prototype.hasOwnProperty.call(handler, '__thornswoodStrengthHeld')) {
      handler = handler.__thornswoodStrengthHeld;
    } else {
      break;
    }
  }
  if (handler !== mp.onEquipItemAttempt) mp.onEquipItemAttempt = handler;
})();

/*
  HOW MANY PIECES ONE KILL IS WORTH TO A WARRIOR (#1386).

  docs/systems/professions/warrior.md, "How much one kill is worth": a chicken
  and a dragon are not the same fight, so the piece count follows how hard the
  thing was. Until this, every kill was one piece.

  BY THE RACE THE ENGINE SAYS THE BODY IS. Actor.GetRace in the fork follows
  the actor's own template chain, the one the engine rolled when it spawned,
  so it names the race the body really has (a bandit's base is often a
  levelled template, and the hunt table's build script measured over a
  thousand people whose own RNAM says fox). The race's editor id is read out
  of RACES, the table of every RACE record in the load order, and looked up in
  the lines below.

  THE STRENGTH TABLE WINS OVER THE HUNTER LIST. Patrick's answer on #1386, 4
  October: where the two disagree, the strength table is the one that counts.
  So a bull netch is a grown netch, 8, though the hunter list calls it
  advanced; a vale sabre cat and a snowy one are sabre cats, 2; an ice wolf is
  a wolf, 1. The hunter list's own rank (novice 1,
  advanced 2, expert 4, master 8) counts only for a body on it whose race no
  line here names, which today is none: every race in the load order has a
  line, and the harness holds that.

  THE TWO HALVES OF THE LINES. kinds is the page's own two tables, the
  strength table and the person-shaped one, each word on the page with the
  races it is in Skyrim. unnamed is every body neither table names, placed
  against those lines by how hard it is in vanilla Skyrim (Patrick, 4 October:
  "use suggested bands"); the page lists the same words under "Bodies neither
  table names". A race nobody has placed yet, one a new plugin brings, is the
  novice line, 1, until somebody places it.

  A PERSON KILLED BY A PERSON IS STILL NOTHING. That test is in mp.onDeath and
  is not this function's: nothing here is asked about a person's body.
*/
const WARRIOR_KILL = {
  byRank: { novice: 1, advanced: 2, expert: 4, master: 8 },
  kinds: [
    // The strength table: novice, advanced, expert, master animal.
    ['chicken', 1, ['ChickenRace']],
    ['rabbit', 1, ['HareRace']],
    ['fox', 1, ['FoxRace']],
    ['deer', 1, ['DeerRace', 'DLC1DeerGlowRace', 'ElkRace', 'WhiteStagRace']],
    ['wolf', 1, ['WolfRace', 'C06WolfSpiritRace', 'ccBGSSSE036_BoneWolfCompanionRace']],
    ['skeever', 1, ['SkeeverRace', 'SkeeverWhiteRace']],
    ['mudcrab', 1, ['MudcrabRace', 'DLC2MudcrabSolstheimRace', 'ccBGSSSE001_MudcrabRaceFlamingPot', 'ccBGSSSE001_MudcrabRaceFrenzied',
                    'ccBGSSSE001_ViriyaMudcrabPetRace']],
    ['goat', 1, ['GoatRace', 'GoatDomesticsRace']],
    ['cow', 1, ['CowRace']],
    ['dog', 1, ['DogRace', 'DogCompanionRace', 'MG07DogRace', 'DA03BarbasDogRace', 'DLC1HuskyBareRace',
                'DLC1HuskyArmoredRace', 'DLC1HuskyBareCompanionRace', 'DLC1HuskyArmoredCompanionRace']],
    ['sabre cat', 2, ['SabreCatRace', 'SabreCatSnowyRace', 'DLC1SabreCatGlowRace']],
    ['troll', 2, ['TrollRace', 'TrollFrostRace', 'DLC1TrollRaceArmored', 'DLC1TrollFrostRaceArmored']],
    ['spider', 2, ['FrostbiteSpiderRace', 'FrostbiteSpiderRaceGiant', 'FrostbiteSpiderRaceLarge',
                   'DLC2ExpSpiderBaseRace', 'DLC2ExpSpiderPackmuleRace']],
    ['horse', 2, ['HorseRace', 'CartHorseRace']],
    ['horker', 2, ['HorkerRace', 'ccBGSSSE001_HorkerRaceVampire']],
    ['netch calf', 2, ['DLC2NetchCalfRace']],
    ['bear', 4, ['BearBlackRace', 'BearBrownRace', 'BearSnowRace']],
    ['chaurus', 4, ['ChaurusRace', 'ChaurusReaperRace', 'DLC1_BF_ChaurusRace', 'DLC1ChaurusHunterRace']],
    ['mammoth', 8, ['MammothRace']],
    ['a grown netch', 8, ['DLC2NetchRace']],
    // The person-shaped table. A bandit, a guard and a forsworn are all the
    // people's races, a vampire and a child of them included.
    ['bandit, guard, forsworn', 2, ['ArgonianRace', 'ArgonianRaceVampire', 'BretonRace', 'BretonRaceChild',
      'BretonRaceChildVampire', 'BretonRaceVampire', 'DarkElfRace', 'DarkElfRaceVampire', 'DLC1NordRace',
      'ElderRace', 'ElderRaceVampire', 'HighElfRace', 'HighElfRaceVampire', 'ImperialRace', 'ImperialRaceChild',
      'ImperialRaceVampire', 'KhajiitRace', 'KhajiitRaceVampire', 'NordRace', 'NordRaceAstrid', 'NordRaceChild',
      'NordRaceVampire', 'OrcRace', 'OrcRaceVampire', 'RedguardRace', 'RedguardRaceChild', 'RedguardRaceVampire',
      'WoodElfRace', 'WoodElfRaceVampire']],
    ['skeleton', 2, ['SkeletonRace', 'SkeletonArmorRace', 'SkeletonNecroRace', 'SkeletonNecroPriestRace',
      'DLC1BlackSkeletonRace', 'DLC1SoulCairnSkeletonArmorRace', 'DLC1SoulCairnSkeletonNecroRace',
      'RigidSkeletonRace', 'DLC2RigidSkeletonRace']],
    ['draugr', 4, ['DraugrRace', 'DraugrMagicRace', 'DLC2HulkingDraugrRace', 'testDraugrRace']],
    ['falmer', 4, ['FalmerRace', 'FalmerFrozenVampRace']],
    ['hagraven', 4, ['HagravenRace']],
    ['giant', 8, ['GiantRace', 'C00GiantOutsideWhiterunRace', 'DLC2GhostFrostGiantRace']],
    ['dragon priest', 8, ['DragonPriestRace', 'DLC2AcolyteDragonPriestRace']],
    ['centurion', 8, ['DwarvenCenturionRace', 'DLC1LD_ForgemasterRace']],
    ['lurker', 8, ['DLC2LurkerRace']],
    ['dragon', 16, ['AlduinRace', 'DragonRace', 'DragonBlackRace', 'DLC2DragonBlackRace', 'UndeadDragonRace',
      'DLC1UndeadDragonRace', 'dlc2SpectralDragonRace']]
  ],
  unnamed: [
    // With the novice line.
    ['riekling of Solstheim', 1, ['DLC2RieklingRace', 'DLC2ThirskRieklingRace']],
    ['ash hopper', 1, ['DLC2AshHopperRace']],
    ['slaughterfish', 1, ['SlaughterfishRace']],
    ['nix-hound', 1, ['ccBGSSSE035_NixHoundCompanionRace']],
    ['shade', 1, ['WispShadeRace']],
    ['witchlight', 1, ['WitchlightRace']],
    ['soul wisp', 1, ['DLC1SoulCairnSoulWispRace']],
    ['swarm', 1, ['SwarmRace', 'SprigganSwarmRace']],
    ['mannequin', 1, ['ManakinRace']],
    ['a creature a spell conjures', 1, [
      'ODN_Con_Daedra_Race_ConjureClannfear', 'ODN_Con_Daedra_Race_ConjureClannroth',
      'ODN_Con_Daedra_Race_ConjureDaedroth', 'ODN_Con_Daedra_Race_ConjureXivilai',
      'ODN_Con_Undead_Race_ConjureDreadShade', 'ODN_Con_Undead_Race_ConjureGloomWraith',
      'ODN_Con_Undead_Race_ConjureSanctifiedWraith']],
    ['a race that is not a creature', 1, ['DefaultRace', 'TestRace', 'InvisibleRace', 'dunMiddenEmptyRace',
      'DLC2FakeCoffinRace', 'DLC2dunInstrumentsRace']],
    // With the advanced line and the people's line.
    ['spriggan', 2, ['SprigganRace', 'DLC2SprigganBurntRace']],
    ['dwarven spider', 2, ['DwarvenSpiderRace']],
    ['ice wraith', 2, ['IceWraithRace', 'DLC2dunKarstaagIceWraithRace']],
    ['death hound', 2, ['DLC1DeathHoundRace', 'DLC1DeathHoundCompanionRace']],
    ['bristleback', 2, ['DLC2BoarRace', '1BoarRideRace']],
    ['riekling on a bristleback', 2, ['DLC2MountedRieklingRace']],
    ['ash spawn', 2, ['DLC2AshSpawnRace']],
    ['magic anomaly', 2, ['MagicAnomalyRace']],
    ['boneman', 2, ['DLC01SoulCairnBonemanRace']],
    ['the afflicted', 2, ['DA13AfflictedRace']],
    ['a riekling of the riekling people', 2, ['1RieklingBlueRace', '1RieklingBlueRaceVampire',
      '1RieklingPurpleRace', '1RieklingPurpleRaceVampire', '1NpcRieklingBlueRace', '1NpcRieklingBlueRace2',
      '1NpcRieklingBlueRaceVampire', '1NpcRieklingPurpleRace', '1NpcRieklingPurpleRace2',
      '1NpcRieklingPurpleRaceVampire']],
    // With the expert line, beside the draugr and the falmer.
    ['atronach', 4, ['AtronachFlameRace', 'AtronachFrostRace', 'AtronachStormRace']],
    ['dwarven sphere', 4, ['DwarvenSphereRace']],
    ['dwarven ballista', 4, ['DLC2DwarvenBallistaRace']],
    ['gargoyle', 4, ['DLC1GargoyleRace', 'DLC1GargoyleVariantGreenRace', 'DLC1GargoyleVariantBossRace']],
    ['dremora', 4, ['DremoraRace', 'DLC2DremoraRace']],
    ['snow elf', 4, ['SnowElfRace']],
    ['ash guardian', 4, ['dlc2AshGuardianRace']],
    ['seeker', 4, ['DLC2SeekerRace']],
    ['wispmother', 4, ['WispRace']],
    ['spriggan matron', 4, ['SprigganMatronRace', 'SprigganEarthMotherRace']],
    ['keeper', 4, ['DLC1SoulCairnKeeperRace']],
    // With the giants.
    ['werewolf', 8, ['WerewolfBeastRace']],
    ['werebear', 8, ['DLC2WerebearBeastRace']],
    ['vampire lord', 8, ['DLC1VampireBeastRace']],
    ['Miraak', 8, ['DLC2MiraakRace']]
  ],
  fallback: 1
};

/** The line a race is on: its pieces, or 0 when no line names it. The lookup
 *  is built once, by lower case editor id. */
function warriorRaceBand(raceEdid) {
  if (!WARRIOR_KILL.byRace) {
    const map = {};
    const all = WARRIOR_KILL.kinds.concat(WARRIOR_KILL.unnamed);
    for (let i = 0; i < all.length; i++) {
      for (let j = 0; j < all[i][2].length; j++) { map[all[i][2][j].toLowerCase()] = all[i][1]; }
    }
    WARRIOR_KILL.byRace = map;
  }
  const race = String(raceEdid || '').toLowerCase();
  return (race && Object.prototype.hasOwnProperty.call(WARRIOR_KILL.byRace, race)) ? WARRIOR_KILL.byRace[race] : 0;
}

/** The pieces one kill is worth: the race's line, else the hunter list's rank
 *  for a base on it, else the novice line. Pure, so the harness can ask it
 *  about any body. */
function warriorPieces(baseDesc, raceEdid) {
  const band = warriorRaceBand(raceEdid);
  if (band) { return band; }
  const base = String(baseDesc || '');
  if (base && Object.prototype.hasOwnProperty.call(HUNTS_BY_BASE, base)) {
    const rank = HUNTS_BY_BASE[base].rank;
    if (Object.prototype.hasOwnProperty.call(WARRIOR_KILL.byRank, rank)) {
      return WARRIOR_KILL.byRank[rank];
    }
  }
  return WARRIOR_KILL.fallback;
}

/** The editor id of the race the engine says this actor is, or '' when it
 *  cannot say. The descriptor is read as the engine writes it and, failing
 *  that, with its hex put the way RACES writes it. */
function raceEdidOf(actorId) {
  let desc = '';
  try {
    const r = mp.callPapyrusFunction('method', 'Actor', 'GetRace',
      { type: 'form', desc: mp.getDescFromId(actorId) }, []);
    desc = (r && r.desc) ? String(r.desc) : '';
  } catch (e) {
    return '';
  }
  const items = (typeof RACES !== 'undefined' && RACES && RACES.items) ? RACES.items : null;
  if (!desc || !items) { return ''; }
  let row = Object.prototype.hasOwnProperty.call(items, desc) ? items[desc] : null;
  if (!row) {
    const at = desc.indexOf(':');
    const hex = at > 0 ? parseInt(desc.slice(0, at), 16) : NaN;
    const again = isNaN(hex) ? '' : hex.toString(16) + desc.slice(at);
    row = (again && Object.prototype.hasOwnProperty.call(items, again)) ? items[again] : null;
  }
  return row ? String(row.e || '') : '';
}

/** The warriors a kill is shared by: the killer and whoever had a part in it,
 *  each once, who are people in the world and hold a half. */
function warriorsIn(killer, helpers) {
  const ch = globalThis.__thornswoodCharacter;
  if (!ch || !ch.stateOf) { return []; }
  return [killer].concat(helpers).filter(function (id, i, all) {
    if (!id || all.indexOf(id) !== i) { return false; }
    try {
      if (!(Number(mp.get(id, 'profileId')) > 0)) { return false; }
      // Whoever struck the last blow is here. A helper may have left since.
      if (i > 0 && !mp.get(id, 'isOnline')) { return false; }
      const st = ch.stateOf(id);
      return !!st && st.prof === 'warrior' && !!st.half;
    } catch (e) {
      log('could not ask whether', id.toString(16), 'is a warrior:', e);
      return false;
    }
  });
}

/** How many pieces killing this actor is worth to a warrior. */
function killPieces(actorId) {
  let base = '';
  try { base = String(mp.get(actorId, 'baseDesc') || ''); } catch (e) { base = ''; }
  return warriorPieces(base, raceEdidOf(actorId));
}

/*
  WHAT A WARRIOR TAKES OFF A DWEMER MACHINE (#8415).

  Patrick, 7 December, on his page (q-8415-dwemer-scrap, "A and B"): a
  Warrior who destroys a Dwemer automaton is handed its scrap as the kill's
  spoils, and a Miner breaks the same scrap off wreckage in the ruins. Until
  this nothing handed out Large Dwemer Plate Metal, the scrap every Dwarven
  Metal Ingot is smelted from, so no recipe that asks for an ingot could be
  made.

  ONE PLATE FOR EVERY TWO PIECES THE KILL IS WORTH on the lines above: a
  dwarven spider (2) gives 1, a sphere or a ballista (4) gives 2, a centurion
  or the forgemaster (8) gives 4. It goes into the Warrior's pack when the
  machine falls, as the kill's work does. Anybody else who brings one down
  takes nothing off it, and the body keeps what it carried, as every body
  does.

  scripts/dev/Build-ItemSources.js reads this literal for where the plate
  comes from, so the makers check (scripts/dev/Check-Makers.js) sees a
  Warrior gather it.
*/
const WARRIOR_SPOILS = {
  item: 'c8864:Skyrim.esm',
  name: 'Large Dwemer Plate Metal',
  byRace: {
    DwarvenSpiderRace: 1,
    DwarvenSphereRace: 2,
    DLC2DwarvenBallistaRace: 2,
    DwarvenCenturionRace: 4,
    DLC1LD_ForgemasterRace: 4
  }
};

/** How many plates a Warrior takes off a body of this race: 0 for anything
 *  that is not a Dwemer machine. Pure, so the harness can ask it. */
function warriorSpoils(raceEdid) {
  const race = String(raceEdid || '').toLowerCase();
  for (const k of Object.keys(WARRIOR_SPOILS.byRace)) {
    if (k.toLowerCase() === race) { return WARRIOR_SPOILS.byRace[k]; }
  }
  return 0;
}

/** Hands the Warrior who brought this body down the plates it gives, and
 *  answers what to tell them: '' when it gives none. The pack is written
 *  whole by addItemsAtomic, so a plate is never half given. */
function warriorSpoilsFor(killerId, actorId) {
  const plates = warriorSpoils(raceEdidOf(actorId));
  if (!plates) { return ''; }
  if (!addItemsAtomic(killerId, [{ item: WARRIOR_SPOILS.item, count: plates }])) {
    return 'The machine comes apart and there is nothing in this load order to put in your hands. Tell staff with /helpme.';
  }
  economyGathered(killerId, WARRIOR_SPOILS.item, plates);
  return 'You pull ' + plates + ' ' + WARRIOR_SPOILS.name + ' out of the wreck.';
}

/**
 * ASKED BEFORE A DEATH (#1626). The engine raises onDying when a write is about
 * to take somebody's health to nothing (a blow, a spell, a bleed, or a write of
 * this file's own), before the zero or the death is sent to any machine
 * (MpActor::NetSetPercentages and SetPercentage in the fork, skymp #101).
 * false refuses the death: nothing of it is sent, mp.onDeath is not raised, and
 * the engine keeps them alive at dyingHealth, a share of their most like
 * percentages, which only this handler can write. Anything else lets the death
 * go on to mp.onDeath below.
 *
 * The passenger routes and Merchant's Guild keep their workers alive (#8571).
 * For characters, Cheat Death answers first (#1385), then going down (#4607,
 * docs/systems/injury.md). A downed character stays at the injury block's
 * DOWN.keep until somebody stands them up or the clock lets this death through.
 * Nothing here may ask cheatDeath() about anything but this death: it spends
 * its day when it says yes.
 */
mp.onDying = guard('onDying', function (actorId, killerId, healthBeforeBlow) {
  const population = globalThis.__thornswoodNpcPopulation;
  if (population?.keepsAlive?.(actorId)) {
    if (!(healthBeforeBlow > 0)) mp.set(actorId, 'dyingHealth', 0.01);
    return false;
  }
  const perks = globalThis.__thornswoodPerks;
  if (perks && perks.cheatDeath) {
    const kept = perks.cheatDeath(actorId);
    if (kept > 0) {
      mp.set(actorId, 'dyingHealth', kept);
      return false;
    }
  }
  const hurt = globalThis.__thornswoodHurt;
  if (hurt && hurt.goDown) {
    const down = hurt.goDown(actorId, killerId);
    if (down > 0) {
      mp.set(actorId, 'dyingHealth', down);
      return false;
    }
  }
  return undefined;
});

/**
 * Set the arrival point at the moment of death, while we still know where the
 * body fell. The engine reads spawnPoint when the respawn timer expires.
 *
 * And, for an animal the hunt table answers for, set how long the body lies
 * there before the engine stands it back up. That half runs before the people
 * only test below, because it is the half that is about everything which is not
 * a person.
 */
mp.onDeath = guard('onDeath', function (actorId, killerId) {
  const stuck = globalThis.__thornswoodStuck;
  if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
  let npcDeath = false;
  try { npcDeath = !(Number(mp.get(actorId, 'profileId')) > 0); } catch (e) { return; }
  /*
    HOW LONG THE BODY LIES THERE, FOR AN ANIMAL A HUNTER CAN WORK.

    Read out of the fork on 20 September rather than assumed. Every actor that
    dies is stood back up: DeathEvent::OnFireSuccess calls
    MpActor::RespawnWithDelay, which sets a timer of ChangeForm().spawnDelay, and
    spawnDelay is 25.0f unless something sets it (MpChangeForms.h:109). Nothing
    here ever set it, so a carcass was pressable for twenty five seconds and a
    hunter who finished the fight and walked over found a live animal and got
    silence. The number this writes is HUNT_TUNING.bodySeconds and the case for
    it is written over that block.

    THE ORDER IS WHAT MAKES THIS WORK, and it is the engine's rather than
    anything this file arranges: GameModeEvent::Fire runs every listener, which
    is this function, and only then calls OnFireSuccess, which is the line that
    starts the respawn timer. GetRespawnTime is read inside that timer's setup,
    so a spawnDelay written here is the one that death uses. Written on every
    death rather than once, because it costs one property write and a table
    rebuild that adds an animal must not need a hand edit anywhere else.

    Animals in the table and nothing else. A bandit, a guard, a draugr and a
    dragon keep the engine's twenty five seconds, because no hunter has a verb
    for any of them and nothing else on this server reads spawnDelay.

    Wrapped, and a throw is not a failure worth a line in the log: baseDesc
    throws for a reference the world does not have any more, and spawnDelay
    throws for anything that is not an MpActor, which a death event should never
    hand us but is not this function's to prove.
  */
  try {
    const dying = mp.get(actorId, 'baseDesc');
    if (npcDeath) {
      const population = globalThis.__thornswoodNpcPopulation;
      /*
        A TEMPORARY SPAWN'S BODY LIES THE NORMAL TIME (#2623). Djinn, 17
        October: "leave the normal body time", so a hunter can still skin
        and loot it. The 45 minutes in a spawn's rule is how long a kept one
        waits before it stands up again, which is not a body time, so a
        temporary one skips it and gets what the same creature gets in the
        wild: an animal a hunter can work lies HUNT_TUNING.bodySeconds,
        anything else the engine's twenty five seconds. mp.onRespawn removes
        it when that time is up, instead of letting it stand.
      */
      const minutes = !isTemporarySpawn(actorId) && population && population.returnMinutes(actorId);
      // What an effect's script placed lies as long as the effect lasts: a
      // body somebody exhumed is there to be raised (#9889).
      const summons = globalThis.__thornswoodSummons;
      // One an omen added (dungeon-omens.ts) lies as long as the one it stands beside.
      const omens = globalThis.__thornswoodDungeonOmens;
      const summoned = summons && summons.bodySeconds(actorId) || omens && omens.bodySeconds(actorId) || 0;
      if (summoned > 0) {
        mp.set(actorId, 'spawnDelay', summoned);
      } else if (Number.isInteger(minutes) && minutes > 0 && minutes <= 1440) {
        mp.set(actorId, 'spawnDelay', minutes * 60);
      } else if (isCarcass(dying)) {
        mp.set(actorId, 'spawnDelay', HUNT_TUNING.bodySeconds);
      }
      const stock = globalThis.__thornswoodResourceStock;
      if (stock) stock.recordDeath(actorId);
    }
  } catch (e) {
    /* not a reference this server can read any more, so there is no body to
       leave lying and nothing to say about it */
  }

  if (npcDeath) {
    try {
      var bodyLoot = globalThis.__thornswoodDungeonLoot;
      // Nothing is found on a body a spell made (#9889): it can be cast again.
      var spellMade = globalThis.__thornswoodSummons;
      if (bodyLoot && bodyLoot.onDeath && !(spellMade && spellMade.isSummon(actorId))) bodyLoot.onDeath(actorId, killerId);
    } catch (eBody) { /* a body roll must not block the rest of death */ }
    try {
      var dungeonRest = globalThis.__thornswoodDungeonRest;
      if (dungeonRest && dungeonRest.onDeath) dungeonRest.onDeath(actorId);
    } catch (eRest) { /* a dungeon's rest must not block the rest of death */ }
    // The last of a dungeon or camp with a claim rule to fall clears it (#9586, dungeon-claims.ts).
    try { globalThis.__thornswoodDungeonClaims.onDeath(actorId); }
    catch (eClaims) { log('a dungeon\'s clear could not be counted:', String(eClaims)); }
    // The last one standing in a tier 5 place clears it (#8111, legends.ts).
    try {
      var legends = globalThis.__thornswoodLegends;
      if (legends && legends.onDeath) legends.onDeath(actorId);
    } catch (eLegend) { /* a clear must not block the rest of death */ }
    // The last of a world event's group tells its word (#9581, world-events.ts).
    try {
      var events = globalThis.__thornswoodWorldEvents;
      if (events && events.memberDied) events.memberDied(actorId, killerId);
    } catch (eEvent) { log('a world event did not take the death of', Number(actorId).toString(16) + ':', eEvent); }
  }
  if (npcDeath && killerId) {
    try {
      var questKill = globalThis.__thornswoodQuests;
      if (questKill && questKill.noteKill) questKill.noteKill(killerId, actorId);
    } catch (eQuestKill) { /* a quest kill must not block death */ }
    try {
      var written = globalThis.__thornswoodWrittenQuests;
      if (written) written.killed(written.near(killerId, actorId), written.victim(actorId));
    } catch (eWritten) { log('a staff quest kill could not be counted:', String(eWritten)); }
  }

  /*
    AND THE WARRIOR'S WORK IS THE FIGHT.

    THE CIRCLE. A Warrior holds bulwark or berserker. Neither owns a recipe,
    because a warrior does not make things, and until now nothing anywhere
    credited either of them: not the recipe gate, not a station, not a verb.
    creditWork is the only road to addWork and addWork is the only road to
    rankUp, so a Warrior could play for a month and stay a novice for ever
    while a miner two feet away climbed. Audit-Systems calls it "OWNS NO
    RECIPE AT ALL, so somebody can pick it and make nothing", which is the
    symptom; the fault is that there was no way for them to climb at all.

    THIS IS THE SAME SHAPE THE MAGE HAD and the same answer. The note over
    treePointsPerRank says it: nothing here counts a spell being cast, and a
    mage was stuck holding two novice spells for good until two other things
    the server sees were made to count. The
    server does see a death, with its killer, and that is the warrior's.

    THE RULES, and each one is there to stop something.
      A PERSON KILLED BY A PERSON COUNTS FOR NOTHING. The dead actor is
      checked for a profileId below and the credit is above that check on
      purpose: only an NPC, an animal or a draugr pays. Paying for a kill
      between people is a bounty on the people this server is for.
      THE KILLER HAS TO BE A PERSON, for the same reason a bandit killing a
      chicken is not work.
      NOT YOURSELF. killerId equal to actorId is a fall or a fire, not a
      fight.
      ONLY A WARRIOR. Every other profession has a verb of its own and
      crediting them here as well would make killing the fastest way to be a
      tailor.
      ONLY WHAT THE WORLD PLACED (#4776). A creature staff made with /spawn,
      kept or not, pays nothing (staffSpawned, below). Something the world
      placed pays each time it is back, and it is back no sooner than its
      own return time, which is the limit on a camp the same as on a vein.

      EVERYBODY IN THE FIGHT SHARES (Patrick's A on bulwark-ranks, 27 Dec
      2026: "If you hit it, or it hit your block, in the last minute, you get
      your part of the kill when it dies"). The pieces are split between the
      warriors in it, rounded up, so holding three bandits for the archers
      behind you climbs like killing them does. helpersOf, combat-blows.ts.

    It goes through creditWork like every other verb, so the tiredness drain
    and the party bonus apply and every ceiling in the rulebook still holds.
  */
  try {
    var kid = Number(killerId) || 0;
    var fight = globalThis.__thornswoodBlows;
    var helped = (npcDeath && fight && fight.helpersOf) ? fight.helpersOf(actorId) : [];
    if (npcDeath && (kid || helped.length)) {
      // The marker every /spawn writes, { run, keep } (#2623, #3265), read
      // here rather than through a helper so the kill needs nothing but mp.
      var commanded = null;
      try { commanded = mp.get(actorId, 'thornswoodNpcCommanded'); } catch (e) { commanded = null; }
      var staffSpawned = !!commanded && typeof commanded === 'object' && typeof commanded.run === 'string';
      // One an omen added to a dungeon (dungeon-omens.ts) is the world's, and is made once each time the dungeon opens.
      if (globalThis.__thornswoodDungeonOmens && globalThis.__thornswoodDungeonOmens.isExtra(actorId)) staffSpawned = false;
      // A pet or a stray waiting in its den is nobody's kill (#8109): one
      // that comes back would otherwise be credit on a loop.
      var deadIsPet = false;
      try { deadIsPet = !!(globalThis.__thornswoodPets && globalThis.__thornswoodPets.isPet(actorId)); } catch (e) { deadIsPet = false; }
      var ch = globalThis.__thornswoodCharacter;
      var warriors = (staffSpawned || deadIsPet) ? [] : warriorsIn(kid, helped);
      // As many pieces as the body was hard (killPieces, over this handler,
      // #1386): a chicken is 1 and a dragon 16. Whatever the body carried
      // staying in the pack is the hunt, not a piece more.
      var part = warriors.length ? Math.ceil(killPieces(actorId) / warriors.length) : 0;
      warriors.forEach(function (who) {
        try {
          var raised = creditWork(who, ch.stateOf(who).half, part);
          // A Dwemer machine's scrap goes to the Warrior with the kill
          // (warriorSpoilsFor, over this handler, #8415).
          var took = who === kid ? warriorSpoilsFor(kid, actorId) : '';
          var saying = [raised, took].filter(function (x) { return !!x; }).join(' ');
          if (saying) {
            notify(who, saying);
            say(who, saying);
          }
        } catch (e) { log('could not count a kill for', who.toString(16) + ':', e); }
      });
    }
  } catch (e) {
    log('could not count a kill for', (killerId || 0).toString(16) + ':', e);
  }

  /*
    People only.

    This fires for every MpActor the server owns, which is every bandit, wolf
    and chicken anybody kills. Each one was having a temple spawnPoint written
    onto it, which is meaningless at best and, if SkyMP ever honours it on an
    NPC respawn, puts dead bandits back on their feet inside temples.

    A profileId is what tells a person from the rest of Skyrim. Nothing else
    on the server has one.
  */
  let pid = 0;
  try { pid = Number(mp.get(actorId, 'profileId')) || 0; } catch (e) { pid = 0; }
  if (!(pid > 0)) { return; }

  /*
    THE TEMPLE CLEANS THE CUTS (#6616, death.md): the injury and disease
    block's died() clears the cuts, bites and burns and keeps the breaks,
    the crooked heals and every disease.
  */
  try {
    const hurt = globalThis.__thornswoodHurt;
    if (hurt && hurt.died) { hurt.died(actorId); }
  } catch (eHurt) { log('injury: a death threw:', eHurt); }

  const site = {
    desc: mp.get(actorId, 'worldOrCellDesc'),
    pos: mp.get(actorId, 'pos'),
    cameIn: cameInOf(actorId),
  };
  try {
    const economyDeath=globalThis.__thornswoodEconomy;
    globalThis.__thornswoodCharacter?.recordActivity?.(actorId,'deaths',1,economyDeath&&economyDeath.holdOf?economyDeath.holdOf(actorId):'');
  } catch(eRecord) { log('could not read death location for record:',eRecord); }
  // A world event that ends characters ends this one before where they wake is settled (event-for-good.ts).
  const forGood = globalThis.__thornswoodEventForGood;
  const crashed = globalThis.__thornswoodEventPrayer;
  // A Lich killed by somebody is beaten, and alive again (lich.ts).
  const lich = globalThis.__thornswoodLich;
  if (lich) { lich.died(actorId, killerId); }
  const rises = forGood ? forGood.died(actorId, crashed ? crashed.droppedAt(actorId) : undefined) : null;
  // The dead for good wake in the Soul Cairn (#7475) and the banished in their
  // realm (#9812), wherever they fell.
  const boundTo = globalThis.__thornswoodBoundTo;
  const bound = boundTo ? boundTo(pid) : null;
  const arrival = rises || (bound ? bound.wake() : resolveArrival(site));
  if (!arrival) {
    log('onDeath', actorId, 'no arrival resolved for', site.desc, '- leaving default spawn point');
    return;
  }
  mp.set(actorId, 'spawnPoint', {
    cellOrWorldDesc: arrival.desc,
    pos: arrival.pos,
    rot: arrival.rot,
  });
  log('death', actorId, 'in', site.desc,
      '-> ' + arrival.cell + ' (' + arrival.slot + ')',
      'hold=' + arrival.hold + '(' + arrival.via + ')',
      'ground=' + arrival.reason,
      // The door they came in by, when a worldspace of its own sent them to
      // its hold or could not (#1909), or a room no table maps did (#9526).
      /^(came-in-by|own-world-no-|last-hold)/.test(String(arrival.via))
        ? 'came-in=' + JSON.stringify(site.cameIn || null) : '',
      killerId ? 'killer=' + killerId : '');
});

mp.onRespawn = guard('onRespawn', function (actorId) {
  /*
    A TEMPORARY SPAWN DOES NOT STAND UP AGAIN (#2623). Its body has lain the
    normal time (mp.onDeath above), and this is the moment the engine would
    stand it up where it was made. Read out of the fork at the commit
    engine\skymp pins: MpActor::Respawn fires this event, and false from a
    listener makes GameModeEvent::Fire call OnFireBlocked, which for
    RespawnEvent does nothing, so the actor stays dead and nothing is sent.
    Then removeSpawned takes it out of the world, on the next turn of the
    event loop because the engine is still inside the event here.
  */
  // One a boss raises in its fight stands up at once, its body's loot kept (npc-fight-world.ts).
  const fight = globalThis.__thornswoodNpcFight;
  if (fight && fight.isRaising(actorId)) {
    log('respawn', actorId, 'raised by its boss');
    return;
  }
  /*
    A WORLD EVENT'S MEMBER KILLED STAYS GONE FOR ITS RUN (#9721). The world
    events block puts its slot on the dead list and takes it out of the world,
    the same way as a temporary spawn below.
  */
  try {
    var worldEvents = globalThis.__thornswoodWorldEvents;
    if (!(Number(mp.get(actorId, 'profileId')) > 0) && worldEvents && worldEvents.memberFallen && worldEvents.memberFallen(actorId)) {
      try {
        var eventBody = globalThis.__thornswoodDungeonLoot;
        if (eventBody && eventBody.onStand) eventBody.onStand(actorId);
      } catch (eEventBody) { /* the body's loot record goes with the body either way */ }
      log('respawn', actorId, 'refused: a world event member, gone for its run');
      return false;
    }
  } catch (eEvent) { log('onRespawn', actorId.toString(16), 'could not check for a world event member:', eEvent); }
  let temporary = false;
  try { temporary = !(Number(mp.get(actorId, 'profileId')) > 0) && isTemporarySpawn(actorId); }
  catch (eTemp) { log('onRespawn', actorId.toString(16), 'could not check for a temporary spawn:', eTemp); }
  if (temporary) {
    try {
      var bodyGone = globalThis.__thornswoodDungeonLoot;
      if (bodyGone && bodyGone.onStand) bodyGone.onStand(actorId);
    } catch (eGone) { /* the body's loot record goes with the body either way */ }
    setTimeout(function () { removeSpawned(actorId); }, 0);
    log('respawn', actorId, 'refused: a temporary spawn, removed instead');
    return false;
  }
  /*
    A CLEARED LEGEND STAYS CLEARED (#8112, legends.ts). Nothing that fights
    stands up again in a cleared tier 5 place: false keeps the body dead,
    and the engine asks again after a restart, so it stays down then too.
  */
  const legendsHold = globalThis.__thornswoodLegends;
  if (legendsHold && legendsHold.holdsDown && legendsHold.holdsDown(actorId)) {
    log('respawn', actorId, 'refused: a cleared Legend stays cleared');
    return false;
  }
  // Nor before its dungeon opens again, what fell in one (dungeon-rest.ts).
  const restHold = globalThis.__thornswoodDungeonRest;
  if (restHold && restHold.holdsDown && restHold.holdsDown(actorId)) {
    log('respawn', actorId, 'refused: it comes back when its dungeon opens again');
    return false;
  }
  const stuck = globalThis.__thornswoodStuck;
  if (stuck && stuck.resetTrail) { stuck.resetTrail(actorId); }
  const sp = mp.get(actorId, 'spawnPoint');
  log('respawn', actorId, 'at', sp && sp.cellOrWorldDesc);
  if (!(Number(mp.get(actorId, 'profileId')) > 0)) {
    // One that ran from its last fight was switched off with it.
    if (fight) { fight.stood(actorId); }
    try {
      var bodyLoot = globalThis.__thornswoodDungeonLoot;
      if (bodyLoot && bodyLoot.onStand) bodyLoot.onStand(actorId);
    } catch (eBody) { /* standing up still happens if the pile cannot be cleared */ }
    // Native OnFireSuccess clears isDead after this event returns.
    setTimeout(function () {
      try {
        const stock = globalThis.__thornswoodResourceStock;
        if (stock) stock.recordRespawn(actorId);
      } catch (e) { log('could not reset NPC resource stock:', actorId, e); }
    }, 0);
  }
});

// No book moves anybody's rank. Patrick, 21 September: rank comes from working
// the trade and from nothing else. The manuals are gone from the plugin and a
// book in this world is a book. The one book event here, mp.onReadBook at the
// end of THE STAFF SPELLS, holds a spell tome to the Mage rules (#1026) and
// records a staff's spell when somebody who makes staves reads its
// tome (#967), and never touches a rank.


