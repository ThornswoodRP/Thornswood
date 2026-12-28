"""
Build-LastPlugin.py

Builds Thornswood-Last.esp, the small plugin that loads at the very end of the
load order, from the installed plugins and the repository's own tables. Every
byte of it comes out of this script. Nobody edits it in an editor.

WHY (issue #2468)

Patrick, 12 October: "make it so the server and client never load the cut NPCs
not even once ... currently it shows them for a split second the first time you
go in that area and then they disappear", and the dialogue pop-ups "when you go
through the White run gate ... I don't want that there like at all". The same
day: "all vanilla quests can also be cut entirely and never loaded". He
approved a small plugin at the end of the load order on 12 October, for #516
and #1394 as well as this.

WHY THE CUT ONES FLASHED, measured in the fork at its pin (cdd84651):

  The server never made them. game/gamemode.js hands the catalogue's cut list
  to setNpcPlacementExclusions, and WorldState::LoadForm refuses every one of
  those ids before it reads the record.

  Each person's own game did. Skyrim loads every placed actor of a cell from the
  plugins the moment the cell loads. The client's WorldCleanerService
  (skymp5-client/src/services/services/worldCleanerService.ts) then removes
  actors the server does not own, ONE PER FRAME, picked at random among the
  actors within 8,192 units, with disable() and delete(). With a few dozen
  placed actors in a city that is seconds of them standing there. That is the
  flash. The cleaner skips an actor that is disabled already.

  The gate talk came from vanilla quests that run in each person's own game:
  Skyrim starts every quest flagged Start Game Enabled when the game loads, and
  the Story Manager starts the others on its events (arriving at a location,
  actors near each other). SkyMP blocks Papyrus events on the client
  (blockPapyrusEventsService.ts), but dialogue, packages, force greets and
  scenes are the engine's own and run without Papyrus. The Whiterun gate's
  quest, DialogueWhiterunGuardGateStop (d1984:Skyrim.esm), is Start Game
  Enabled; its guard's WhiterunGateGuardForcegreet package (d198b) is the
  pop-up.

WHAT IT PUTS IN THE PLUGIN

  1. Every placed actor the NPC catalogue cuts (game/data/npc-population.json,
     the 1 October rules) is overridden INITIALLY DISABLED, with no enable
     parent, so no machine ever draws it and the server's reader
     (WorldState::AttachEspmRecord) never makes it. The override keeps the
     actor's base, position and editor id and nothing else: no scripts, no
     links, no enable parent, so nothing can switch it back on.
     Left alone: actors a later plugin already deleted, actors that are
     already disabled with no enable parent and no active script. Authored
     bodies include dead placements and props using a reviewed corpse model.
     The two surviving mod quest connections use satchels (#8610).

  1b. Every kept placed actor that takes its traits from a leveled list
     places the one creature the catalogue picked for it (#7482, Patrick's B
     on q-7482-leveled-spots, 6 Dec 2026). The catalogue judged the list's
     first entry, the server picked any entry at random and saved it, and
     each person's game picked by its own level, so one spot could be three
     creatures and a marsh could show a chaurus. The override is the winning
     record exactly, every form id moved, with only its base changed, so no
     list is read for it anywhere. The base is the spot's own head NPC and
     every NPC under it down to the list that owns something of its own
     (factions, aggression, packages, scripts, a name), copied as this
     plugin's own records with only the list's step aimed at the picked
     creature (Build-NpcPopulation.py, pick_draw); a spot whose heads take
     everything from the list places the creature itself (#9465). Before
     #9465 every spot placed the creature itself, so a head's own
     factions and aggression went: the Yngvild ghost thralls, who share a
     faction with its draugr, became plain bandits and fought them on the
     server around the clock with nobody there (#8619).

  1c. Every placed actor the catalogue KEEPS is overridden INITIALLY
     DISABLED too (#8886), as the winning record exactly, every form id
     moved, with its enable parent left out (a leveled spot of 1b the same
     way). Skyrim loaded each kept actor's own copy in every person's game,
     where it stood and ran its schedule until the server's copy took that
     reference over or the world cleaner deleted it a moment later: 70 of
     them in the only two Main sessions that logged the cleaner (10 and 11
     Dec 2026), and Fihada's copy could walk into The Winking Skeever
     (#8169). Now no game draws one on its own. The engine server makes the
     kept ones all the same (setServerMadeNpcPlacements, which the gamemode
     hands the catalogue's kept placements), and the engine client switches
     its copy on when the server's copy takes it. The enable parent goes
     because a child of one cannot be switched on by itself, and the server
     never read it.

  2. Every vanilla quest (Skyrim.esm, Update.esm, Dawnguard.esm,
     HearthFires.esm, Dragonborn.esm), except the ones the policy file keeps
     (Patrick's decisions on #2468), is overridden so it can never start in anybody's
     game: Start Game Enabled is cleared, and a condition that is never true
     is put first among its Story Manager conditions, as an AND, so no Story
     Manager event can start it. Everything else on the quest is the winning
     record's own. The gate, door and arrival talk is in these quests.
     Creature voices stay. The werewolf voice quest drops only Dawnguard's
     perk stages and their script (#8825).

  3. The mod quests the policy names (modQuestsStopped) are stopped the same
     way: the collection's mods' own gate, door and arrival talk (Patrick,
     12 October, decision 8 on #2468). A quest with such talk that the policy
     neither stops nor keeps stops the build, so a new one is decided, not
     missed. Every quest of ccBGSSSE001-Fish.esm is on that list too (#9902):
     it is the game's own, its story is out, and a press on fishing supplies
     is answered by game/gamemode/fishing.ts and never by its system quest.
     The mods' other talk is stopped by 14.

  4. The places on Tamriel's ground that Skyrim and the collection's mods put
     in no hold get one (Patrick, 17 October 2026, decision 2 = B on #2551),
     from the policy's placeHolds. A location record is copied from its
     winner with only its parent (PNAM) changed: to the hold's location, or
     to the place on Patrick's list it lies in (Dead Drop Falls, in
     Dayspring Canyon), so the game, the server, the main menu's last
     location and scripts/dev/Build-BuildingHolds.py all read the place in
     that hold. A room that has no location record at all (Oar's Rest's
     utility room, the Lost Hut, Mossy Glen Cave) cannot have a parent
     changed, so its cell is copied from its winner with only its location
     (XLCN) set: the location of the place it belongs to when there is one,
     the hold's own when none covers it. Everything else on each record is
     the winner's own.

  5. Nothing lies on the floor (Patrick, 21 October 2026, #3077: "don't
     spawn floor items anymore at all no matter what they are"). Every
     placed reference whose base a person could pick up is overridden
     initially disabled, keeping its base and position, the way a cut actor
     is: every weapon, armour piece, arrow, misc item, potion, ingredient,
     book, soul gem, scroll, key and note, every light that can be carried
     (a torch; every other light is the world's lighting), and the six coin
     purses, which are flora. Every other flora (plants, fish, hanging game)
     is a harvestable and stays. A thing a person drops is made at runtime,
     in no plugin, and is never touched. One already initially disabled is
     left only when nothing could switch it on: no enable parent and no
     script. A Thornswood plugin's own floor
     item, and a reference whose enable parent is a floor item, stop the
     build, so each is decided rather than switched off unasked. What the
     servers saved about a floor item before needs no clearing: the server
     attaches a plugin reference's saved state only to a reference its
     reader made (WorldState::LoadChangeForm holds it back,
     WorldState::LoadForm applies it), and the reader never makes an
     initially disabled one. A floor item placed by a plugin the policy
     never copies from (notCopiedFrom: Immersive Armors, #2454) has no
     record below it to switch off, and its own is not copied (Patrick,
     22 Oct 2026, q-613-ia-recipes); one standing in a cell or world such a
     plugin wins would need that plugin's record of the place copied, or
     its edit of it undone. Each of those is listed in the manifest
     (floorItems.heldByServer) and in the HELD_BY_SERVER table this
     writes (game/gamemode-tables, #5191), and the server holds it disabled
     itself, the way it holds the three chopping blocks (#495). Only a kind
     of reference the server makes can be held that way (#10580): one it
     never makes, a static body model for one, stops the build by name. A cut living
     actor in such a place is held off the same way (refs.heldByServer).
     A body placed dead has no server actor, so it uses the checked copy of
     the place from below, like a kept actor (#8886, #10119).

  6. The forge recipes game/data/recost.json re-costs (Patrick, 21 October
     2026, A on #613, and B on #3115): each is the winning record with only
     its input counts changed to the ones the table gives, and an input the
     table takes to 0 (gold coins) taken out, so the same output, bench and
     conditions. scripts/dev/Build-Recost.py writes the table from
     game/data/recipes.json; a winning record whose inputs are not the ones
     the table measured stops the build, because the counts were worked out
     for those inputs and no others. A recipe of a plugin the policy never
     copies from (notCopiedFrom) is not in the table's recipes but its
     notCopied, and one that reached the recipes stops the build like any
     other record of such a plugin (6).

  7. The script properties the policy sets on a mod quest
     (questScriptProperties), each the winning record with only those values
     added or changed on the script the policy names. Skyrim Unbound's start
     (SkyrimUnboundQuestScript.PrepareForStart, then the inventory module's
     GivePlayerStuff) runs in each person's own game and hands the new
     character a random weapon, equipped, which the server never gave: it
     hangs on the hip, invisible, in no inventory, and can still be drawn and
     swung (#3101; Djinn read the compiled scripts on 16 Oct 2026, #2039).
     SkyrimUnboundInventory's ChoiceRandomWeapons False gives no weapon, and
     its ChoiceSpellsMode 1 gives no spell, which would leave the same kind of
     thing in a hand. Patrick, 21 Oct 2026, on the board review (#3192): the
     fix is here. Skyrim Unbound.esp loads after Thornswood-Content.esp, so
     its own record would win over a change there. A property the script
     does not carry is added, one it carries is changed, one of another type
     stops the build, and so does a script the quest does not have.

  7b. The scripts the policy takes off a mod quest (questScriptsOff, #8189),
     each the winning record without that one script. Playable Rieklings'
     two race controller quests name RieklingRaceController, which the mod
     does not ship, so the server said on every load that it was not found.
     Every other script on the quest, and every other field, stays as it is.
     A quest that no longer names the script stops the build.

  8. The recipes game/data/recipes.json moved to their trade's bench
     (movedFrom on a row, TRADE_BENCHES in scripts/dev/Build-RecipeTable.ps1,
     #3120): each is the winning record with only its bench keyword (BNAM)
     changed to the one the row is made at now, so the forge stops listing a
     Tailor's fur hood and the loom lists it. Patrick, 21 October 2026: "make
     sure if a bench has a recipoe that should be on adifferent bench it should
     get moved". A winning record whose bench is not the one recipes.json says
     its mod put it at stops the build. A re-costed recipe (6) that moves is
     one record carrying both. A recipe of a plugin the policy never copies
     from is not copied: it is listed in the RECIPES_MOVED_IN_GAME table this
     writes (game/gamemode-tables, #5191), and each person's game moves its own copy
     of the record, the way RECIPES_SET_IN_GAME sets the re-costed counts.

  9. Skyrim's own perks gate no recipe (#4826; Patrick, 22 Oct 2026, B: the
     whole vanilla perk system goes, not only the recipe perk conditions).
     Nobody here holds a vanilla perk: no perk menu opens and vanilla
     progression is off (classes.md). So a recipe whose record tests one
     (HasPerk, condition function 448) was hidden by the crafting menu from
     everybody, whatever the server's craft gate allowed: 252 of the 276
     rows hidden from somebody allowed to make them, measured 26 Oct 2026 on
     four halves. Every winning recipe that tests a perk is the winning
     record with only those conditions taken out (and the strings that
     follow one, CIS1 and CIS2), so the server alone decides who makes what
     (the craft gate, and the recipes it hides from each person). A recipe
     of a plugin the policy never copies from is copied only when its row
     says perkRecipesCopied (Immersive Armors: Patrick, 31 Oct 2026, A on
     q-4826-ia-perk-recipes), and then the same way, with only its perk
     tests taken out; its counts and bench stay its own here and are set in
     each person's game as before (6, 8). The copy is made on each machine
     from that machine's own copy of the plugin (#2791), so none of its
     bytes are handed on. One of a plugin whose row does not say it keeps
     its perks and is counted (perks.notCopied). Taking a perk test out
     is counting it as passed, as nobody can hold the perk it asks for, so
     a perk test joined to other conditions by OR makes its whole OR group
     pass and the group comes off with it (Skyrim joins OR before AND: a OR
     b AND c is (a OR b) AND c). Measured 31 Oct 2026 on the box: 1,935
     recipes do this, and the twenty the table named are all tempering
     recipes; with the group off, the server alone decides who may temper
     what, as for everything else. A group with no perk
     test, and the AND between groups, are left exactly as they were. A recipe
     re-costed (6), moved (8) and freed of its perks is one record carrying
     all three.

  10. The hold-only plants and ores (Patrick, 22 Oct 2026, page answer A on
      #3150: each hold has 2 to 3 hold-only plants, ores or animals, which
      grow only in their own hold). The policy's holdOnly names each by its
      produce and its hold; every base of game/data/harvests.json or
      game/data/ores.json that gives that produce is hold-only. Every placed
      reference of one standing anywhere but its hold is overridden initially
      disabled, keeping its base and position, the way a floor item is (5),
      and the ones in their hold stay. The hold is the NPC catalogue's rule
      (scripts/dev/Build-CastTable.py, Cast.place): the location the
      reference carries, then its cell's, then the ground under a world's
      persistent cell, then the nearest ground within six cells that names a
      place, with the policy's place holds (4) read in. A Thornswood
      plugin's own placement outside its hold stops this step. The retrieval
      step checks the manifest against all four protected source tables
      once they are available (#6364). The policy records the measurements
      from scripts/dev/Measure-HoldResources.py beside each resource.
      An ore seam outside its hold is not switched off but turned (#7477):
      the same placement, its place, scale, location and enable parent its
      own, with the same vein of an ordinary ore as its base (seam_target),
      so the mine keeps its ore. Switching the 88 malachite and quicksilver
      seams off is what left Steamscorch Mine and a dozen caves with none.
      Only one no ordinary ore has the vein of is still switched off.

  10b. The rare seams outside their one place (#1380, #7477). The gamemode's
      RARE_PLACES (game/gamemode/custom-quests.ts) bind each rare seam to one
      building's cell, and mineRare answers "This place is shut." at every
      other vein of it, so Redbelly Mine's three ebony seams and sixteen of
      Gloombound Mine's were ore nobody could take. Each such seam is turned
      the same way, master taken as expert. One whose vein no ordinary ore
      has (the Solstheim gems, stalhrim), one a quest or trade table draws
      from, and one in a place this plugin cannot copy stay shut. A gem
      geode standing in the one place of a gem that has no geode placed
      anywhere (garnet and diamond, #4674) becomes that gem's geode of the
      same shape, which Thornswood-Content.esp makes, so the place has its
      gem on Bethesda's own rock.

  10c. New seams in the caves and mines that have too few (#7477).
      game/data/new-seams.json, measured by scripts/dev/Measure-NewSeams.js,
      holds each one: a Bethesda seam's place on a kit piece of the cave
      and mine kit, put on another placement of the same piece in a cave
      short of seams, held to the cell's navmesh and kept clear of other
      seams, doors and furniture. Each is placed here as this plugin's own
      record, in its cell's temporary children, with its own id from the
      table, so its deposit keeps its id from build to build. Its ore is an
      ordinary one, shared out over its hold the way the hold's standing
      seams have them. A host piece that moved since it was measured stops
      the build: the table is measured again.

  10d. The scenery sacks open (#9500; Patrick, 20 Dec 2026, page answer A
      on q-9500-scenery-sacks). JK's Skyrim places two static sacks,
      XJKsacklargeMorthal and XJKlargesackflat, that look like the
      container sacks beside them and could not be opened, and JK's
      Dawnstar counterweights are two more (#9650; Patrick, 22 Dec 2026, page
      answer A on q-9650-counterweight-sacks). Every placed one, wherever it
      stands, is carried here as its winning placement exactly, with the
      container that draws its sack (SCENERY_SACKS) as its base, so it is an
      empty sack that opens. Barrels and crates stay scenery.

  10e. The Dwemer wreckage a Miner breaks scrap off (#8415; Patrick, 7 Dec
      2026, A on q-8415-dwemer-scrap). game/data/dwemer-wreckage.json,
      measured by scripts/dev/Measure-DwemerWreckage.js, holds each one:
      where a piece of Dwemer scrap lay on the floor of a Dwarven ruin's
      room (the scrap step 4 switches off), and its heading. Each is placed
      here as this plugin's own record, in its cell's temporary children,
      with its own id from the table (0xE00 up), the base being
      Thornswood-Content.esp's wreckage vein, which carries MineOreScript
      with its Ore set to Skyrim's Large Dwemer Plate Metal. Scrap that moved
      or went since it was measured stops the build: the table is measured
      again.

  10f. Kolbjorn Barrow is dug out (#9740, #9928). The game keeps it full of
      ash, inside and out, until its dig quest clears it, and step 2 stops
      that quest. kolbjorn_dig.py switches the quest's own markers as the
      finished quest leaves them, and whatever stands under one follows it;
      and it opens for good the few gates the quest does. The stair out
      stands raised behind the lever that opens its hatch. The draugr
      stand under those markers, so the catalogue is told of them too.

  10g. The Dawnstar Sanctuary is open to everyone (#9516; Patrick, 20 Dec
      2026, page answer B). Its black door starts switched off behind a
      talking door that asks for the Dark Brotherhood's passphrase, and only
      their quests, which step 2 stops, swap the two. dawnstar_sanctuary.py
      switches the black door on and the talking door off, as those quests
      leave them.

  10h. What a city mod took away stays away (#9524). Capital Windhelm
      switches Windhelm's old fire brazier off where its dragon statue
      stands, and Embers XD, loading later, copies it back on, so its coals
      hung over the statue. kept_switch_offs.py carries the winning copy
      switched off, and stops when the reference is no longer what was read.

  10i. The pine growing through the paving outside Solitude (#9520).
      kept_switch_offs.py switches off only Update.esm's fcc and checks
      both it and the road it grew through before doing so.

  10j. A gate only a quest opens stands open (#9953). In a dozen dungeons the
      way on is shut by a gate that no lever, key or fight opens, only a
      quest step 2 stops, such as the door to Geirmund's Hall's end chest.
      quest_gates.py carries each so that its way is open.

  12. No game makes a summoned creature of its own (#9538). Skyrim's
      SummonCreature effect makes the creature in the caster's own game,
      which the server never hears of, and the engine's world cleaner
      takes every actor the server does not own out of each game, so a
      summon flashed and went and nobody else saw it. The server makes it
      instead (game/gamemode/summons.ts). Every winning magic effect whose
      archetype is SummonCreature (18) and that names its creature (the
      associated item) is copied with its archetype set to Script (1),
      every other field as it was, its creature included: a Script effect
      with no script does nothing in anybody's game, and the server reads
      the creature off it. A SummonCreature effect that names no creature
      summons nothing by its archetype, and is left as it is (#9871):
      Dawnguard's werewolf howl that calls ice wolves is one, its wolves
      placed by its script (HowlWerewolfSummonWolvesSCRIPT), not by the
      effect.

  13. No place is trespass because its record says so (#9515). Skyrim
      marks a person a trespasser in every cell that has an owner and does
      not carry the Public Area flag, unless they are its owner, on every
      frame they stand in it. The people of the place warn them twice, five
      seconds apart, then report the crime and draw their weapons. In
      Skyrim a shop or a house is opened to visitors by its keeper's daily
      routine, and no kept NPC runs one here (docs/systems/npcs.md, "Work
      hours"), so every one was private at every hour: on Main, 15 Dec
      2026, Frida, Rustleif, Seren, Lami, Balgus and Anka each turned on a
      tester 7 to 33 seconds after they walked in. Who may be where is the
      server's to say here, with a lock or a claim. So every winning cell
      with an owner (its own, or its encounter zone's, or for a cell
      outdoors its world's zone's) that is not public is copied with that
      one flag set. Breaking a lock in front of somebody is still a crime
      in the game's own eyes: that is asked of the door, not the cell.

  14. Nobody the game plays says a line (#9995; Patrick, 22 Dec 2026: "can
      we remove the voicelines from the NPCs entirely so they don't
      speak"). Skyrim takes every spoken line from a topic, and a topic
      whose quest is not running gives none: no voice, no moving mouth, no
      subtitle (SkyrimSE.exe 1.6.1170, Address Library id 25544). Skyrim's
      own quests are stopped by 2, so what still spoke was the mods' own:
      the carriage and ferry drivers' (CFTO.esp) and 63 more, read on 22
      Dec 2026. Every mod quest that could start (it starts with the game,
      or on a Story Manager event) and owns a line with words is stopped the
      way 2 stops one. That is read from the records on every build, so a
      mod added later is as quiet. A line with words is one whose subtitle
      has a letter in it: growls, barks and grunts are written as a blank,
      so the creature voices 2 keeps still sound. A worded topic in one of
      those kept quests (a dragon's greeting, 77355:Skyrim.esm in the
      CreatureDialogueDragon quest) is copied with only its quest changed,
      to one that never runs (SILENT_QUEST), so the quest's roars stay. A
      topic there with both kinds of line stops the build, to be decided.

  15. Frost slows by a third (#10536; Patrick, 27 Dec 2026). Odin slows
      whoever its frost spells strike by half, through one script whose
      number is on each effect (ODN_Slow_Script, ODN_SpeedDelta -50), and a
      frost weapon and a vampire's ice storm slow by half through Skyrim's
      own value effect, whose number is in every enchantment and spell that
      has it. Every winning effect with that script is copied with its
      number changed and nothing else, and those two value effects
      (VALUE_FROST_SLOWS) become that same script effect, with its
      conditions after any of their own (Dawnguard's leaves dragons alone),
      so one number holds for every frost slow. Each also ends
      an earlier one as it lands (Dispel Effects, by their keyword
      MagicSlow), so two blows in a row slow no more than one. The server
      runs the script (skymp, #9919) and holds the slow on whoever was
      struck.

  16. A mage's summons last, and a new mage can cast every Novice spell
      (#10542; Patrick's page, 27 Dec 2026). A familiar went after a
      minute and cost 107 of a new mage's 100 magicka, so nobody could
      cast it at all. Read here are the spells a tome teaches (a book
      with the Teaches Spell flag): those are the ones people learn. In
      each, an effect that summons a creature, raises the dead or binds a
      weapon and that ends before SUMMON_SECONDS lasts that long; one with
      no end, or a later one, is left. So is a spell whose own text never
      gives its length: Odin's Flaming Familiar runs at an enemy and
      bursts within six seconds, an attack and not a companion. A Novice
      spell (its half cost perk, or failing that its effects' skill level,
      as spell-tomes.ts ranks it) that costs over NOVICE_COST is brought down to it. The game
      works a spell's price out from its effects' lengths unless the
      spell carries the Manual Cost flag, so every spell changed here
      carries it, with the price it had or the new one: three minutes of
      familiar never costs more than one did. The game's own spell text
      fills in the time itself.

  A placed actor's or item's override needs the cell it stands in, and the worldspace
  for an exterior, so those are copied too, EXACTLY as the winning plugin has
  them but for a room's location (4) and its Public Area flag (13), form ids
  moved into this plugin's numbering. A quest and a location
  are copied the same way. The plugin's own masters are every plugin those
  copies name.

WHY NOT IN Thornswood-Content.esp

  A copied cell has to be the record that wins at the copy's place in the load
  order, or it undoes the cell edits of the plugins before it. Measured
  12 October: the 1,212 cells holding the actors this switches off have 47
  different winning plugins. 163 of those cells are won by a mod that loads
  before Thornswood-Content.esp, whose edits a copy there could not carry with
  its five base masters, and 429 by one of the 50 plugins that load after it.
  At the end of the load order every copy is the winner, exactly. So
  everything is here.

  The place holds (4) are here for the same reasons, measured 17 October
  over the catalogue's load order: Castle Volkihar's location is won by
  JK's Castle Volkihar.esp, which loads before the content plugin and is not
  among its five masters, so a copy there would undo that mod's edit of it;
  Oar's Rest's utility room and the Lost Hut are OarsRest.esp's and Solitude
  Arena.esp's, which load after the content plugin and so cannot be its
  masters at all; and a new master renumbers every record the content plugin
  adds. Here the copy is the winner, and any plugin can be a master.

WHY IT IS A FULL PLUGIN, NOT LIGHT (#10186)

  It was light (ESL flagged) until #10186. The game gives a light plugin 2,048
  ids of its own (0x800 to 0xFFF) and a full one about 16.7 million. The
  copies of the leveled spots' creatures (1b) had taken all but 30 of the
  2,048 by 23 Dec 2026, and past the last one no content build could be made.
  It loads last, so the full index it takes moves no other plugin's, and it
  was the last light one, so the light index it gives up moves none either.

  WHICH IDS ITS OWN RECORDS TAKE

    0x800 to 0xFFF        the records it had while it was light: the seams
                          (10c) and the Dwemer wreckage (10e) by their
                          tables, the creature copies by
                          game/data/leveled-spot-ids.json, the fixed ones
    0x100000 to 0x1FFFFF  every seam measured since
    0x200000 to 0x2FFFFF  every Dwemer wreckage measured since
    0x300000 to 0xFFFFFF  every creature copy made since, by its name

  What a saved world names is an id and this plugin's name, so an id once
  given stays with its record and nothing new moves it.

WHAT IT READS

  The load order is the NPC catalogue's own (npc-population.json loadOrder),
  read from --data, and every plugin has to be the bytes the catalogue was
  built from (sha256), except Thornswood's own (every file in game/content,
  scripts/dev/own_plugins.py), which are read from the repository's
  game/content, where they are made and shipped from. A load order that moved
  means the catalogue is rebuilt first (scripts/dev/Build-NpcPopulation.py), then this. This
  plugin is never read as an input: it is what the catalogue and the policy
  produce, and the catalogue reads past it too.

  game/data/last-plugin-policy.json is what is kept: the quests a kept
  Thornswood feature may still need, until Patrick decides each one, and
  whether the authored corpses stay. Localised names (a cell's, a quest's) are
  read out of the masters' string tables and written in plain, because this
  plugin is not localised.

WHAT IT WRITES

  game/data/last-plugin.recipe, the recipe each machine makes the plugin
  from out of its own plugins (scripts/mods/last_recipe.py says what it holds
  and why, #2791), held to make these exact bytes back on every build; the
  plugin itself into --out, by default Thornswood-Last.esp in --data, where
  the game and the builders after this one read it, and never into the
  repository (Patrick's A on #2791: Thornswood hands on only the recipe); and
  game/data/last-plugin.json, the
  manifest: the plugin's sha256, the load order it was built against, every
  cut actor it switches off and every one it leaves and why, every quest it
  stops and every quest it keeps, and every place it gives a hold, with the
  parent or location it had before, and the floor items it switches off,
  counted by type and by the plugin that won each, with the cells only they
  needed (#2791 reads those). tests/test-2468-last-plugin.js holds the two
  together on every build, without the game, game/tests/test-2551-place-holds.js
  the place holds and tests/test-3077-floor-items.js the floor items, each
  reading the plugin's records where a machine has the game to make it from
  (tests/last-plugin-made.js).

HOW IT REACHES PEOPLE

  As its recipe, from this repository, never through the collection (#2486 B)
  and never as the plugin (#2791, Patrick's A of 26 October 2026):

    servers  every deploy that puts it on a game server (Deploy-DevGamemode.ps1
             -LoadOrder, Deploy-Server.ps1, Publish-Server.ps1) makes it on the
             box from the recipe, the server's plugins and the box's string
             tables (scripts/deploy/LastPluginOnBox.ps1, Make-LastPlugin.py),
             into the deploy's stage, held to the manifest's sha256 before the
             swap, and puts it at the end of the server's load order.
    people   every Ship places the recipe in the release's Data as
             Data/Thornswood-Last.recipe (Ensure-ShipRequiredData in
             Ship-Rules.ps1), the pack carries it, the launcher makes the
             plugin from it before Play (launcher/app/LastPlugin.cs), and the
             pack's plugin list enables it last, in the server's order. No
             pack, record or installer carries the plugin ($ShipMadeFromRecipe).
    order    the server has it first, then the Ship (#2308): a release that
             changes it is refused until the channel's server holds the same
             bytes.
    bytes    a release is refused when the plugin was built against other
             bytes than the release's own plugins, or another load order
             (Get-ShipLastPluginProblem): a new collection revision means
             running this again, never shipping a plugin that would undo it.

  The catalogue lists it in the servers' load order and the gamemode no longer
  hands the server a cut list of its own; tests/test-2468-last-plugin.js holds
  that coupling both ways.

Usage:
    python scripts/mods/Build-LastPlugin.py --check
    python scripts/mods/Build-LastPlugin.py
    python scripts/mods/Build-LastPlugin.py --verify
    python scripts/mods/Build-LastPlugin.py --data C:\\Thornswood\\Game\\Data

--check builds it in memory and says whether the committed recipe is what it
builds, byte for byte (the recipe names the plugin's size and sha256, so it
pins the plugin too), whether game/data/last-plugin.json says what it builds
(compared by what it says, not as bytes), and whether the gamemode's
HELD_BY_SERVER and RECIPES_MOVED_IN_GAME tables are what it builds; it exits
1 when any of them is not. --verify makes the plugin from the committed recipe out of
--data, reads the load order with it at its end and checks, record by record,
that no cut actor and no floor item is left able to show and no cut quest is
left able to start, and lists the gate, door and arrival talk with what stops
each. Exit 1 on any refusal.
"""

import argparse
import collections
import decimal
import hashlib
import math
import io
import json
import os
import re
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'dev'))
import bsa  # noqa: E402  (the repository's archive reader)
import gamemode_tables  # noqa: E402  (where a table the gamemode reads is written, #5191)
import riftweald  # noqa: E402 (the exact retired TG07 door and bar contract)
import claimable_doors  # noqa: E402 (four individually reviewed XLOC-only overrides)
sys.path.insert(0, HERE)
import cistern_passage  # noqa: E402 (retired TG01 physical surface-passage sequence)
import kolbjorn_dig  # noqa: E402 (Kolbjorn Barrow as its dig leaves it, #9740)
import dawnstar_sanctuary  # noqa: E402 (the Sanctuary's black door, #9516)
import kept_switch_offs  # noqa: E402 (what a city mod took away stays away, #9524)
import quest_gates  # noqa: E402 (the gates only a stopped quest opens, #9953)
import authored_doors  # noqa: E402 (default locks across the recorded load order)
import character_colors  # noqa: E402 (the RaceMenu palettes and stock eyes, #8008)
import last_recipe  # noqa: E402  (the recipe each machine builds this plugin from, #2791)
import own_plugins  # noqa: E402  (where each plugin of the load order is read from, #2923)

PLUGIN = 'Thornswood-Last.esp'
CONTENT = 'Thornswood-Content.esp'
VANILLA = ('skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm')
WEREWOLF_VOICE_QUEST = ('skyrim.esm', 0x000E46)
WEREWOLF_PERK_SCRIPT = b'DLC1_QF_CreatureDialogueWerew_00000E46'
DATA_DIR = 'C:\\Thornswood\\Game\\Data'
CATALOGUE = os.path.join(ROOT, 'game', 'data', 'npc-population.json')
POLICY = os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json')
HARMUGSTAHL = ('skyrim.esm', 0x05F536)
HARMUGSTAHL_CHEST = ('skyrim.esm', 0x0C89B6)
HARMUGSTAHL_CHEST_BASE = ('skyrim.esm', 0x02065D)
HARMUGSTAHL_CHEST_LIGHT = ('skyrim.esm', 0x0668F2)  # DefaultCandleLight01_Desat
HARMUGSTAHL_CHEST_LIGHT_ID = 0xFF0
# The collision box before Harmugstahl's last gate, and the gate's activator
# the server disables when the four-lever puzzle is solved (#8609).
HARMUGSTAHL_COLLISION = ('skyrim.esm', 0x0D45E7)
HARMUGSTAHL_COLLISION_BASE = ('skyrim.esm', 0x000021)  # CollisionMarker
HARMUGSTAHL_LAST_GATE = ('skyrim.esm', 0x08C3F1)
HARMUGSTAHL_LAST_GATE_BASE = ('skyrim.esm', 0x079986)  # TrapLinker
FOLGUNTHUR = ('skyrim.esm', 0x015280)
DAYNAS_BODY = ('skyrim.esm', 0x0861A1)
DAYNAS_BASE = ('skyrim.esm', 0x04CEDF)
IVORY_CLAW = ('skyrim.esm', 0x0AB7BB)
IVORY_CLAW_SOURCE_BASE = 0xFF1
IVORY_CLAW_SOURCE_REF = 0xFF2
# Every throne a person can sit on (#7468, #8981). Each record carries
# FurnitureForce3rdPerson, which holds the camera still while somebody sits;
# this plugin copies each without that keyword and with nothing else changed.
# #8078 did it for Windhelm's alone, so the Dawnstar throne a tester sat on
# on 13 Dec 2026 still held the view. Read out of the masters that day: every
# FURN whose EDID names a throne and carries the keyword, but the frost giant
# Karstaag's DLC2dunKarstaagThroneMarker (Dragonborn.esm 039e40), which is
# his seat in Castle Karstaag, has a marker model and nobody else sits in.
THRONES = [
    (('skyrim.esm', 0x10F636), 'WindhelmThrone'),
    (('skyrim.esm', 0x07FBC2), 'SolitudeThrone'),
    (('skyrim.esm', 0x0B244B), 'WRThrone01'),
    (('skyrim.esm', 0x1075FE), 'MarkarthKeepThrone'),
    (('skyrim.esm', 0x107355), 'ThroneRiften01'),
    (('skyrim.esm', 0x107354), 'ThroneDawnstar01'),
    (('skyrim.esm', 0x107353), 'ThroneWinterhold01'),
    (('skyrim.esm', 0x107352), 'ThroneFalkreath01'),
    (('skyrim.esm', 0x107351), 'ThroneHjaalmarch01'),
    (('skyrim.esm', 0x0985C2), 'ShipKatariahThrone01'),
    (('skyrim.esm', 0x05E511), 'SOVThrone01'),
    (('dawnguard.esm', 0x019A7D), 'DLC1HarkonThroneFurniture'),
]
# Scenery sacks open (Patrick, 20 Dec 2026, page card q-9500-scenery-sacks,
# answer A, #9500): "make every scenery sack of those two JK's kinds an
# ordinary empty sack that opens, wherever it stands", and barrels and crates
# stay scenery. JK's Skyrim places two static sacks (measured on the box that
# day, main 47408f7a9): XJKsacklargeMorthal draws XJKMiscSackLargeFlat01.nif,
# JK's own copy of its container XJKMiscSackLargeFlat01, and XJKlargesackflat
# draws MiscSack02LargeFlat.nif, Skyrim's container MiscSack02LargeFlat. A
# static cannot be opened, so the sack outside the Moorside Inn and the one
# by the Morthal guard house looked like every sack beside them and did
# nothing. Each placed one is carried here as the same placement with the
# container as its base. Every container outside a dungeon holds nothing
# the world put there (the spoils block, #3078), so each is an empty sack.
# JK's Dawnstar counterweights (Patrick, 22 Dec 2026, page answer A on
# q-9650-counterweight-sacks, #9650: "Yes, they open as empty sacks") are two
# more JK's static sacks, measured on the box that day: XJKcounterweightSackSnow
# (32 placed: 18 on Dawnstar's docks, 14 in Dawnstar's ship,
# XJKDawnstarShipInterior) draws the Morthal sack's own
# XJKMiscSackLargeFlat01.nif, and XJKcounterweightSack2Snow (5 placed: 4 on the
# docks, 1 in the ship) draws XJKMiscSackLargeFlat02.nif, the
# mesh JK's own ship sack draws with the bounds of Skyrim's MiscSackLargeFlat02,
# within a unit. JK's typed the two counterweights
# much wider bounds than their meshes, so a sack is matched to its container
# by the mesh it draws, not by its bounds. Each row is (static, its EDID, the
# mesh it draws, container, its EDID, the mesh it draws), each as measured; a
# placement keeps its place, turn and scale, so the sack stands exactly where
# the static stood.
SCENERY_SACKS = [
    (('jks skyrim.esp', 0x024582), 'XJKsacklargeMorthal', 'Clutter\\Containers\\XJKMiscSackLargeFlat01.nif',
     ('jks skyrim.esp', 0x0244C9), 'XJKMiscSackLargeFlat01', 'Clutter\\Containers\\MiscSackLargeFlat01.nif'),
    (('jks skyrim.esp', 0x024AE8), 'XJKlargesackflat', 'Clutter\\Containers\\MiscSack02LargeFlat.nif',
     ('skyrim.esm', 0x097F68), 'MiscSack02LargeFlat', 'Clutter\\Containers\\MiscSack02LargeFlat.nif'),
    (('jks skyrim.esp', 0x001BAF), 'XJKcounterweightSackSnow', 'Clutter\\Containers\\XJKMiscSackLargeFlat01.nif',
     ('jks skyrim.esp', 0x0244C9), 'XJKMiscSackLargeFlat01', 'Clutter\\Containers\\MiscSackLargeFlat01.nif'),
    (('jks skyrim.esp', 0x001BDB), 'XJKcounterweightSack2Snow', 'Clutter\\Containers\\XJKMiscSackLargeFlat02.nif',
     ('skyrim.esm', 0x097F6E), 'MiscSackLargeFlat02', 'Clutter\\Containers\\MiscSackLargeFlat02.nif'),
]
# No children's beds (Patrick, 20 Dec 2026, page card q-9509-child-beds,
# answer A: "NO ABOSULTLY NO CHILDREN"S BED", #9509). Skyrim's child beds are
# the adult beds' own models: every FURN whose EDID names BedChild (read out
# of the masters that day: 19 in Skyrim.esm, CommonBedChild01 to
# DweFurnitureBedChildSingle01L) draws the same mesh as the bed its EDID names
# without "Child" (CommonBedChild01 and CommonBed01 both draw
# Furniture\Common\CommonBed01.nif), but is named "Child's Bed", carries
# the record flag a child may use it with, and lacks the RaceToScale keyword
# the adult bed has. This plugin carries each child bed as a copy of its adult
# bed, every field the adult's but the EDID, so every placed one, in the
# world and in a Hearthfire house, is an adult bed where it stands.
CHILD_BED_WORD = b'BedChild'
CHILD_BED_FLAG = 0x20000000
YSGRAMOR_TOMB = ('skyrim.esm', 0x015254)
YSGRAMOR_ENTRANCE_GATE = ('skyrim.esm', 0x0AB10B)
YSGRAMOR_ENTRANCE_BASE = ('skyrim.esm', 0x024207)
FURNITURE_FORCE_3RD_PERSON = ('skyrim.esm', 0x0A56D8)
PLAYABLE_RIEKLING_RACES = (('playable rieklings.esp', 0x19F47), ('playable rieklings.esp', 0xA6746))
PASSIVE_SPELL = 4  # SPEL SPIT spell type
RIEKLING_ABILITY = ('playable rieklings.esp', 0x65A7)
# A magic effect's DATA (#9538): its associated item (a summon's creature)
# and its archetype, by their offsets, and the two archetypes this reads.
MGEF_DATA_SIZE = 152
MGEF_FLAGS = 0x00
MGEF_ASSOCIATED = 0x08
MGEF_ARCHETYPE = 0x40
MGEF_ACTOR_VALUE = 0x44
SUMMON_CREATURE = 18
SCRIPT_EFFECT = 1
# What item 16 reads and writes (#10542): the two archetypes beside a summon
# that end with their spell, the length each lasts, half of a new mage's 100
# magicka, where an effect keeps its base cost and its skill level, a spell's
# Manual Cost flag, and a book's Teaches Spell flag.
BOUND_WEAPON = 17
REANIMATE = 22
SUMMON_SECONDS = 180
NOVICE_COST = 50
MGEF_BASE_COST = 0x04
MGEF_SKILL_LEVEL = 0x28
SPELL_MANUAL_COST = 0x1
BOOK_TEACHES_SPELL = 0x04
SCHOOL_PERK = re.compile(r'(?:Alteration|Conjuration|Destruction|Illusion|Restoration)'
                         r'(Novice|Apprentice|Adept|Expert|Master)', re.I)
RIEKLING_SPEED_EFFECT = ('playable rieklings.esp', 0x2C670)
RIEKLING_PASSIVE_SPEED = 5.0
MANIFEST = os.path.join(ROOT, 'game', 'data', 'last-plugin.json')
RECOST = os.path.join(ROOT, 'game', 'data', 'recost.json')
RECIPES = os.path.join(ROOT, 'game', 'data', 'recipes.json')
FOOD_GROUPS = os.path.join(ROOT, 'game', 'data', 'food-groups.json')
MOD_TOMES = os.path.join(ROOT, 'game', 'data', 'mod-tomes.json')
MOD_GOODS = os.path.join(ROOT, 'game', 'data', 'mod-goods.json')
# The charcoal and the handle each forge, skyforge and smelter recipe takes
# (#1398, #6726): FUEL_BY_RECIPE, recipe desc -> [grade, metal, bench, 1 when
# it takes a handle], written into game/data/fuel-by-recipe.json by
# scripts/dev/Build-FuelTable.js out of recipes.json, beside the item each
# grade is (grades) and the handle.
FUEL = os.path.join(ROOT, 'game', 'data', 'fuel-by-recipe.json')
OWN_DIR = os.path.join(ROOT, 'game', 'content')
RECIPE = os.path.join(ROOT, 'game', 'data', 'last-plugin.recipe')

COMPRESSED = 0x00040000
DELETED = 0x20
DISABLED = 0x800
LIGHT = 0x200
START_GAME_ENABLED = 0x0001
# A cell's DATA: its first byte's Public Area flag (#9515).
CELL_PUBLIC = 0x20
FORM_VERSION = 44

# The condition that is never true, the same 32 bytes Thornswood-Content.esp
# already carries on the Hearthfire house parts (#2258): GetItemCount (47) of
# Gold001 (0xF, Skyrim.esm) on the subject, less than 0. Nothing carries less
# than no gold, and a Story Manager event with no subject fails it as well.
NEVER_TRUE = struct.pack('<B3sfHHIIIIi', 4 << 5, b'\x00\x00\x00', 0.0, 47, 0,
                         0x0000000F, 0, 0, 0, -1)

# Frost's slow (#10536), in points of a person's speed, 100 whole. The
# script and its number on an effect (VMAD: the name's length, the name, a
# float's type and state), the effect whose script and conditions the two
# value effects take, and those two, as read on 27 Dec 2026.
FROST_SLOW = -33.0
SLOW_SCRIPT = b'ODN_Slow_Script'
SLOW_PROPERTY = struct.pack('<H', 14) + b'ODN_SpeedDelta' + b'\x04'
FROST_SLOW_MODEL = ('skyrim.esm', 0x0B729F)
VALUE_FROST_SLOWS = {('skyrim.esm', 0x0B72A0): b'FrostSlowFFContact',
                     ('dawnguard.esm', 0x014CC7): b'DLC1FrostSlowFFAimed'}
VALUE_ARCHETYPES = (0, 34)
DISPEL_EFFECTS = 0x100
MAGIC_SLOW = ('skyrim.esm', 0x0B729E)
SPEED_MULT = 30

# A vanilla quest step 2 stops, DialogueGeneric: a topic moved to it can say
# nothing (#9995).
SILENT_QUEST = ('skyrim.esm', 0x013EB3)

# The order Skyrim writes its top groups in.
# Skyrim's HasPerk condition function (#4826), and the subrecords that
# follow a condition and belong to it: its string parameters.
HAS_PERK = 448
CTDA_TRAILERS = (b'CIS1', b'CIS2')
CTDA_OR = 0x01
GROUP_ORDER = [b'HDPT', b'MGEF', b'SPEL', b'RACE', b'ACTI', b'ARMO', b'CONT', b'FURN', b'WEAP', b'NPC_', b'ALCH', b'COBJ',
               b'CELL', b'WRLD', b'DIAL', b'QUST', b'MESG', b'LCTN']

# The subrecords of a cell that come before its location (XLCN), in the
# order Skyrim.esm writes a cell; a location set on a cell that had none goes
# straight after the last of these it has.
CELL_BEFORE_XLCN = (b'EDID', b'FULL', b'DATA', b'XCLC', b'XCLL', b'TVDT', b'MHDT', b'LTMP',
                    b'LNAM', b'XCLW', b'XNAM', b'XCLR')
# The subrecords of a location that come before its parent (PNAM), the same
# way, for a location that had no parent at all (Nightingale Hall's).
LCTN_BEFORE_PNAM = (b'EDID', b'ACPR', b'LCPR', b'RCPR', b'ACUN', b'LCUN', b'RCUN', b'ACSR',
                    b'LCSR', b'RCSR', b'ACEC', b'LCEC', b'RCEC', b'ACID', b'LCID', b'ACEP',
                    b'LCEP', b'FULL', b'KSIZ', b'KWDA')


# --------------------------------------------------------------- reading

def subrecords(data):
    """(tag, bytes) pairs. A subrecord longer than 65,535 bytes is preceded by
    an XXXX that carries its real size; the pair comes back whole."""
    out, i, big = [], 0, None
    while i + 6 <= len(data):
        tag = data[i:i + 4]
        size = struct.unpack_from('<H', data, i + 4)[0]
        if tag == b'XXXX':
            big = struct.unpack_from('<I', data, i + 6)[0]
            i += 6 + size
            continue
        if big is not None:
            size, big = big, None
        if i + 6 + size > len(data):
            raise ValueError('a subrecord runs past the end of its record')
        out.append((tag, data[i + 6:i + 6 + size]))
        i += 6 + size
    if i != len(data):
        raise ValueError('a record ends inside a subrecord header')
    return out


def pack_subrecords(pairs):
    out = []
    for t, b in pairs:
        if len(b) > 0xFFFF:
            out.append(b'XXXX' + struct.pack('<HI', 4, len(b)) + t + struct.pack('<H', 0) + b)
        else:
            out.append(t + struct.pack('<H', len(b)) + b)
    return b''.join(out)


class Entry(object):
    __slots__ = ('tag', 'flags', 'fid', 'off', 'size', 'ctx', 'pi')

    def __init__(self, tag, flags, fid, off, size, ctx, pi):
        self.tag, self.flags, self.fid, self.off, self.size, self.ctx, self.pi = (
            tag, flags, fid, off, size, ctx, pi)


class Plugin(object):
    def __init__(self, path, name, index):
        self.path, self.name, self.index = path, name, index
        self.buf = open(path, 'rb').read()
        b = self.buf
        if b[:4] != b'TES4':
            raise SystemExit('STOP. %s does not start with a TES4 header. Nothing was written.' % name)
        hs = struct.unpack_from('<I', b, 4)[0]
        self.hflags = struct.unpack_from('<I', b, 8)[0]
        self.header_end = 24 + hs
        self.masters = [x.rstrip(b'\x00').decode('latin1')
                        for t, x in subrecords(b[24:24 + hs]) if t == b'MAST']
        self.localised = bool(self.hflags & 0x80)
        self.strings = {}

    def owner(self, fid):
        idx = fid >> 24
        return self.masters[idx] if idx < len(self.masters) else self.name

    def gid(self, fid):
        """A form id as (owning plugin, object id), the same in every file."""
        return (self.owner(fid).lower(), fid & 0xFFFFFF)

    def data(self, e):
        raw = self.buf[e.off + 24:e.off + 24 + e.size]
        if e.flags & COMPRESSED:
            out = zlib.decompress(raw[4:])
            if len(out) != struct.unpack_from('<I', raw, 0)[0]:
                raise SystemExit('STOP. %s 0x%08X inflates to the wrong size. Nothing was written.'
                                 % (self.name, e.fid))
            return out
        return raw

    def walk(self, want):
        """Every record whose tag is in want, with where it sits.

        A placed reference's ctx is (world fid or None, cell fid, child group
        type 8 or 9, block group, sub-block group), and so is the ctx of a
        cell's land and its placed grenades and hazards (LAND, PGRE, PHZD),
        which sit in its children too; a CELL's is (world fid or None, block
        group, sub-block group, is a world's persistent cell). A group is
        (type, label bytes). A spoken line's (INFO) is its topic's fid, or
        None. All in this file's own numbering."""
        b, out, stack = self.buf, [], []
        p, n = self.header_end, len(self.buf)
        while p + 24 <= n:
            while stack and p >= stack[-1][0]:
                stack.pop()
            tag = b[p:p + 4]
            size = struct.unpack_from('<I', b, p + 4)[0]
            if tag == b'GRUP':
                stack.append((p + size, struct.unpack_from('<i', b, p + 12)[0], b[p + 8:p + 12]))
                p += 24
                continue
            if tag in want:
                flags, fid = struct.unpack_from('<II', b, p + 8)
                ctx = None
                if tag == b'INFO':
                    ctx = next((struct.unpack('<I', lb)[0] for (_, gt, lb) in stack if gt == 7), None)
                elif tag in (b'ACHR', b'REFR', b'CELL', b'LAND', b'PGRE', b'PHZD'):
                    world = cell = child = block = sub = None
                    for (_, gt, lb) in stack:
                        if gt == 1:
                            world = struct.unpack('<I', lb)[0]
                        elif gt in (2, 4):
                            block = (gt, lb)
                        elif gt in (3, 5):
                            sub = (gt, lb)
                        elif gt == 6:
                            cell = struct.unpack('<I', lb)[0]
                        elif gt in (8, 9, 10):
                            child = gt
                    if tag == b'CELL':
                        ctx = (world, block, sub, world is not None and block is None)
                    else:
                        ctx = (world, cell, child, block, sub)
                out.append(Entry(tag, flags, fid, p, size, ctx, self.index))
            p += 24 + size
        return out


# (plugin, kind): (the table's file name, its bytes), of every table read.
RAW_TABLES = {}


def string_table(data_dir, plugin, kind):
    """{string id: raw bytes} for one plugin's .STRINGS, .DLSTRINGS or
    .ILSTRINGS, loose files first and then the archives, the order the game
    reads them in. The bytes are kept as the table has them, so a name is
    written back exactly."""
    name = '%s_english.%s' % (os.path.splitext(plugin)[0].lower(), kind)
    data = None
    loose = os.path.join(data_dir, 'Strings', name)
    if os.path.isfile(loose):
        data = open(loose, 'rb').read()
    else:
        for archive in sorted(os.listdir(data_dir)):
            if not archive.lower().endswith('.bsa'):
                continue
            try:
                files = bsa.read(os.path.join(data_dir, archive), 'strings')
            except (ValueError, struct.error, zlib.error, IndexError):
                continue
            if 'strings/' + name in files:
                data = files['strings/' + name]
                break
    if data is None:
        raise SystemExit('STOP. no %s for %s in %s. Nothing was written.' % (kind, plugin, data_dir))
    # The table's own bytes, for the recipe to name by its sha256 (#2791).
    RAW_TABLES[(plugin, kind)] = (name, data)
    count = struct.unpack_from('<I', data, 0)[0]
    base = 8 + count * 8
    out = {}
    for i in range(count):
        sid, off = struct.unpack_from('<II', data, 8 + i * 8)
        p = base + off
        if kind == 'strings':
            e = data.index(b'\x00', p)
            out[sid] = data[p:e]
        else:
            n = struct.unpack_from('<I', data, p)[0]
            out[sid] = data[p + 4:p + 4 + n].rstrip(b'\x00')
    return out


# ----------------------------------------------------------------- VMAD

class _R(object):
    def __init__(self, b):
        self.b, self.p = b, 0

    def take(self, fmt):
        v = struct.unpack_from(fmt, self.b, self.p)
        self.p += struct.calcsize(fmt)
        return v[0] if len(v) == 1 else v

    def raw(self, n):
        v = self.b[self.p:self.p + n]
        self.p += n
        return v

    def wstr(self):
        return self.raw(self.take('<H'))


def _ws(s):
    return struct.pack('<H', len(s)) + s


def _obj(r, fmt):
    if fmt == 1:
        fid, alias, unused = r.take('<IhH')
    else:
        unused, alias, fid = r.take('<HhI')
    return {'fid': fid, 'alias': alias, 'unused': unused}


def _wobj(o, fmt):
    if fmt == 1:
        return struct.pack('<IhH', o['fid'], o['alias'], o['unused'])
    return struct.pack('<HhI', o['unused'], o['alias'], o['fid'])


def _value(r, t, fmt):
    if t == 0:
        return None
    if t == 1:
        return _obj(r, fmt)
    if t == 2:
        return r.wstr()
    if t in (3, 4):
        return r.raw(4)
    if t == 5:
        return r.raw(1)
    if t in (11, 12, 13, 14, 15):
        n = r.take('<I')
        one = {11: lambda: _obj(r, fmt), 12: r.wstr, 13: lambda: r.raw(4),
               14: lambda: r.raw(4), 15: lambda: r.raw(1)}[t]
        return [one() for _ in range(n)]
    raise ValueError('a script property of type %d' % t)


def _wvalue(t, v, fmt):
    if t == 0:
        return b''
    if t == 1:
        return _wobj(v, fmt)
    if t == 2:
        return _ws(v)
    if t in (3, 4, 5):
        return v
    if t == 11:
        return struct.pack('<I', len(v)) + b''.join(_wobj(o, fmt) for o in v)
    if t == 12:
        return struct.pack('<I', len(v)) + b''.join(_ws(s) for s in v)
    return struct.pack('<I', len(v)) + b''.join(v)


def _scripts(r, ver, fmt):
    out = []
    for _ in range(r.take('<H')):
        s = {'name': r.wstr(), 'status': r.take('<B') if ver >= 4 else None, 'props': []}
        for _ in range(r.take('<H')):
            name = r.wstr()
            t = r.take('<B')
            st = r.take('<B') if ver >= 4 else None
            s['props'].append({'name': name, 'type': t, 'status': st, 'value': _value(r, t, fmt)})
        out.append(s)
    return out


def _wscripts(scripts, ver, fmt):
    out = [struct.pack('<H', len(scripts))]
    for s in scripts:
        out.append(_ws(s['name']) + (bytes([s['status']]) if ver >= 4 else b''))
        out.append(struct.pack('<H', len(s['props'])))
        for p in s['props']:
            out.append(_ws(p['name']) + bytes([p['type']]) +
                       (bytes([p['status']]) if ver >= 4 else b'') + _wvalue(p['type'], p['value'], fmt))
    return b''.join(out)


def vmad_parse(b, quest):
    """A VMAD as a tree. A quest's carries its stage fragments and its alias
    scripts after the scripts; those are read too, because alias scripts hold
    form ids."""
    r = _R(b)
    ver, fmt = r.take('<hh')
    tree = {'ver': ver, 'fmt': fmt, 'scripts': _scripts(r, ver, fmt), 'quest': None}
    if quest and r.p < len(b):
        q = {'unk': r.take('<B'), 'frags': []}
        n = r.take('<H')
        q['file'] = r.wstr()
        for _ in range(n):
            q['frags'].append((r.take('<H'), r.take('<H'), r.raw(4), r.take('<B'), r.wstr(), r.wstr()))
        q['aliases'] = []
        for _ in range(r.take('<H')):
            o = _obj(r, fmt)
            aver, afmt = r.take('<hh')
            q['aliases'].append({'obj': o, 'ver': aver, 'fmt': afmt, 'scripts': _scripts(r, aver, afmt)})
        tree['quest'] = q
    tree['rest'] = b[r.p:]
    return tree


def vmad_write(tree):
    ver, fmt = tree['ver'], tree['fmt']
    out = [struct.pack('<hh', ver, fmt), _wscripts(tree['scripts'], ver, fmt)]
    q = tree['quest']
    if q is not None:
        out.append(bytes([q['unk']]) + struct.pack('<H', len(q['frags'])) + _ws(q['file']))
        for (i, u, log, u8, sn, fn) in q['frags']:
            out.append(struct.pack('<HH', i, u) + log + bytes([u8]) + _ws(sn) + _ws(fn))
        out.append(struct.pack('<H', len(q['aliases'])))
        for a in q['aliases']:
            out.append(_wobj(a['obj'], fmt) + struct.pack('<hh', a['ver'], a['fmt']) +
                       _wscripts(a['scripts'], a['ver'], a['fmt']))
    out.append(tree['rest'])
    return b''.join(out)


def vmad_objects(tree):
    def props(scripts):
        for s in scripts:
            for p in s['props']:
                if p['type'] == 1:
                    yield p['value']
                elif p['type'] == 11:
                    for o in p['value']:
                        yield o
    for o in props(tree['scripts']):
        yield o
    if tree['quest']:
        for a in tree['quest']['aliases']:
            yield a['obj']
            for o in props(a['scripts']):
                yield o


# ------------------------------------------------------ the town gates

# The town gates (#2484). Bethesda ships these three placed doors locked (XLOC
# level 255, key only): the Whiterun main gate's outside leaf and Riften's two
# outer leaves. In a single game a quest script opens Whiterun's
# (defaultunlockonload on DialogueWhiterunGuardGateStop, stage 10); under SkyMP
# no Papyrus runs and #2468 stops that quest, so nothing ever would. No later
# plugin in the catalogue's order overrides any of them (read 16 Oct). This
# plugin carries each winning record without its lock and without its script,
# so the gates load unlocked. A claimed gate is still locked by the property
# block's own lock script (#615), which never read the record's lock. The
# list is the policy's gatesUnlocked, which scripts/dev/Build-DoorTable.py
# reads too, so the door table says the gates are open from the list itself
# and not from this plugin, which it is built before (#5191).
def policy_gates(policy):
    """The policy's gatesUnlocked as (plugin, form id) pairs, plugin lower case."""
    out = []
    for desc in (policy.get('gatesUnlocked') or {}).get('gates', []):
        fid, _, plug = str(desc).partition(':')
        out.append((plug.lower(), int(fid, 16)))
    return tuple(out)


with open(POLICY, encoding='utf-8') as _policy:
    GATES = policy_gates(json.load(_policy))

# What a gate's copy keeps, and which of those hold a form id in their first
# four bytes. Anything else on the record stops the build.
GATE_DROP = {b'XLOC', b'VMAD'}
GATE_PLAIN = {b'EDID', b'DATA'}
GATE_FID_FIRST = {b'NAME', b'XTEL', b'XNDP', b'XLRT'}


# ------------------------------------------------------ the floor items

# Nothing on the floor (#3077). Patrick, 21 Oct 2026: "don't spawn floor
# items anymore at all no matter what they are". Every placed reference whose
# base is something a person can pick up is switched off here the way a cut
# actor is, so no machine draws it and the server's reader never makes it.
# The types are the ones the engine's espm::utils::IsItem calls items, the
# same list forbiddenReloot carries (scripts/deploy/Deploy-Gamemode.ps1), with
# one narrowing: a light is an item only when it can be carried (a torch).
# Every other light is the world's lighting and stays.
FLOOR_TYPES = (b'WEAP', b'ARMO', b'AMMO', b'MISC', b'ALCH', b'INGR', b'BOOK', b'SLGM', b'SCRL',
               b'LIGH', b'KEYM', b'NOTE')
# A light's DATA: time, radius, colour, then its flags; Can Be Carried is 0x2.
LIGHT_FLAGS_AT = 12
LIGHT_CARRIED = 0x2
# The coin purses are flora, not items, and lie on the floor all the same.
# These seven are every FLOR in the load order whose produce is coin
# (game/data/harvests.json 'unranked'; tests/test-3077-floor-items.js holds the
# two together): the three purses, the Thieves Guild's three and the fishing
# plugin's one in the Winking Skeever (#9902). Every other
# flora is a harvestable (plants, fish, hanging game) and stays.
COIN_PURSES = (('skyrim.esm', 0x0D790C),   # CoinPurseSmall
               ('skyrim.esm', 0x0D8E7F),   # CoinPurseMedium
               ('skyrim.esm', 0x0D8E80),   # CoinPurseLarge
               ('skyrim.esm', 0x0D8E8A),   # TGCoinPurseLargeNEW
               ('skyrim.esm', 0x0D8E8B),   # TGCoinPurseMediumNEW
               ('skyrim.esm', 0x0D8E8C),   # TGCoinPurseSmallNEW
               ('ccbgssse001-fish.esm', 0x000E62))   # ccBGSSSE001_MiscSolitude_CoinPurseLarge


# ------------------------------------------------- what holds a form id

# Which subrecords of each copied record type hold form ids. Anything a copied
# record carries that is in none of these lists stops the build: a form id in
# a field this does not know would keep its old plugin's numbering, which is
# the one mistake that would be found months later.
FIELDS = {
    b'RACE': {
        'fid': {b'AHCF', b'AHCM', b'ATKR', b'DFTF', b'DFTM', b'FLMV', b'FTSF', b'FTSM', b'GNAM', b'HEAD',
                b'LNAM', b'MTYP', b'NAM4', b'NAM5', b'NAM7', b'NAM8', b'ONAM', b'QNAM', b'RNAM', b'RNMV',
                b'RPRF', b'RPRM', b'SNMV', b'SPLO', b'SPMV', b'SWMV', b'TINC', b'TIND', b'UNES', b'WKMV', b'WNAM'},
        'array': {b'DNAM', b'ENAM', b'HCLF', b'HNAM', b'KWDA', b'VTCK'},
        'structs': {b'ATKD': (44, (8, 28))},
        'plain': {b'ANAM', b'ATKE', b'BOD2', b'BODT', b'DATA', b'EDID', b'FNAM', b'INDX', b'KSIZ',
                  b'MNAM', b'MODL', b'MODT', b'MPAI', b'MPAV', b'MTNM', b'NAM0', b'NAM1', b'NAM2',
                  b'NAM3', b'NAME', b'PHTN', b'PHWT', b'PNAM', b'SPCT', b'SPED', b'TINI', b'TINL',
                  b'TINP', b'TINT', b'TINV', b'TIRS', b'UNAM', b'VNAM'},
        'strings': {b'FULL'},
        'dlstrings': {b'DESC'},
        'drop': set(),
    },
    b'HDPT': {
        'fid': {b'CNAM', b'HNAM', b'RNAM', b'TNAM'},
        'array': set(),
        'plain': {b'DATA', b'EDID', b'MODL', b'MODT', b'NAM0', b'NAM1', b'PNAM'},
        'strings': {b'FULL'},
        'drop': set(),
    },
    b'ALCH': {
        'fid': {b'YNAM', b'ZNAM', b'EFID'},
        'array': {b'KWDA'},
        'structs': {b'ENIT': (20, (8, 16))},
        'swaps': {b'MODS'},
        'plain': {b'EDID', b'OBND', b'KSIZ', b'MODL', b'MODT', b'DATA', b'EFIT'},
        'strings': {b'FULL'},
        'drop': set(),
    },
    # An armour piece given the material keyword it lacks (#4650). Its
    # addons (MODL after each INDX) and its template (TNAM) are form ids, and
    # its alternate textures (MO2S, MO4S) name texture sets the way an
    # ALCH's MODS does. A piece that can be destroyed (DEST and the rest)
    # carries fields this does not know, and stops the build.
    b'ARMO': {
        'fid': {b'EITM', b'YNAM', b'ZNAM', b'ETYP', b'BIDS', b'BAMT', b'RNAM', b'MODL', b'TNAM'},
        'array': {b'KWDA'},
        'swaps': {b'MO2S', b'MO4S'},
        'plain': {b'EDID', b'OBND', b'EAMT', b'MOD2', b'MO2T', b'ICON', b'MICO', b'MOD4', b'MO4T',
                  b'ICO2', b'MIC2', b'BODT', b'BOD2', b'BMCT', b'KSIZ', b'INDX', b'DATA', b'DNAM'},
        'strings': {b'FULL'},
        'dlstrings': {b'DESC'},
        'drop': set(),
    },
    # A weapon given the damage the crafting comparison sets (#4558), by
    # xEdit's weapon definition (wbDefinitionsTES5, WEAP): its enchantment,
    # equip slot, bash and block sounds, pick up and put down sounds, impact
    # set, first person model, attack, idle and equip sounds and template are
    # form ids; CRDT carries its critical spell at byte 16 in Special Edition's
    # 24 byte form, and MODS names texture sets as an armour's MO2S does. Its
    # MODL is a model path, not an addon. A weapon that can be destroyed (DEST
    # and the rest) carries fields this does not know, and stops the build.
    b'WEAP': {
        'fid': {b'EITM', b'ETYP', b'BIDS', b'BAMT', b'YNAM', b'ZNAM', b'INAM', b'WNAM', b'SNAM', b'XNAM',
                b'NAM7', b'TNAM', b'UNAM', b'NAM9', b'NAM8', b'CNAM'},
        'array': {b'KWDA'},
        'structs': {b'CRDT': (24, (16,))},
        'swaps': {b'MODS'},
        'plain': {b'EDID', b'OBND', b'MODL', b'MODT', b'EAMT', b'KSIZ', b'DATA', b'DNAM', b'VNAM', b'NNAM'},
        'strings': {b'FULL'},
        'dlstrings': {b'DESC'},
        'drop': set(),
    },
    # Since #9509 every child bed is a copy of its adult bed, so the table is
    # xEdit's whole furniture definition (wbDefinitionsTES5, FURN): the
    # interaction keyword, associated spell (NAM1) and each marker's keyword
    # (FNMK) are form ids; a marker's index (ENAM), its disabled entry points
    # (NAM0), the entry points (FNPR) and the marker model (XMRK) are the
    # record's own bytes. Seven of Skyrim's adult beds carry ENAM and NAM0,
    # which stopped the content build (21 Dec 2026).
    b'FURN': {
        'fid': {b'KNAM', b'NAM1', b'FNMK'},
        'array': {b'KWDA'},
        'plain': {b'EDID', b'OBND', b'MODL', b'MODT', b'KSIZ', b'PNAM', b'FNAM', b'MNAM', b'WBDT', b'FNPR',
                  b'ENAM', b'NAM0', b'XMRK'},
        'swaps': {b'MODS'},
        'strings': {b'FULL'},
        'drop': set(),
    },
    b'CELL': {
        'fid': {b'LTMP', b'XLCN', b'XCMO', b'XCAS', b'XCIM', b'XEZN', b'XOWN', b'XCCM',
                b'XILL', b'XCWT'},
        'array': {b'XCLR'},
        'plain': {b'EDID', b'DATA', b'XCLW', b'XCLC', b'XCLL', b'MHDT', b'TVDT', b'XWEM',
                  b'LNAM', b'XNAM', b'XWCN', b'XWCU', b'XWCS', b'XRNK'},
        'strings': {b'FULL'},
        'drop': set(),
    },
    b'WRLD': {
        'fid': {b'WNAM', b'CNAM', b'NAM2', b'NAM3', b'ZNAM', b'XLCN', b'XEZN', b'LTMP', b'INAM'},
        'array': set(),
        'plain': {b'EDID', b'ONAM', b'NAMA', b'DATA', b'NAM0', b'NAM9', b'NAM4', b'DNAM',
                  b'PNAM', b'WCTR', b'MNAM', b'MHDT', b'TNAM', b'UNAM', b'XWEM', b'MODL',
                  b'MODT'},
        'strings': {b'FULL'},
        # The offset table points at byte offsets inside the plugin it came
        # from. In this file it would point at nothing, so it is left out.
        'drop': {b'OFST'},
    },
    b'MESG': {
        'fid': {b'INAM', b'QNAM'},
        'array': set(),
        'plain': {b'EDID', b'DNAM', b'TNAM', b'CIS1', b'CIS2'},
        'strings': {b'FULL', b'ITXT'},
        'dlstrings': {b'DESC'},
        'drop': set(),
    },
    b'QUST': {
        'fid': {b'VTCK', b'ALPC', b'ALUA', b'ALFR', b'ALRT', b'ALFC', b'ALCO', b'ALDN', b'ECOR',
                b'ALFL', b'QTGL', b'ALEQ', b'ALSP', b'KNAM', b'SPOR', b'OCOR', b'GWOR', b'NAM0',
                b'QNAM'},
        'array': {b'KWDA'},
        'plain': {b'EDID', b'DNAM', b'ENAM', b'FLTR', b'NEXT', b'INDX', b'QSDT', b'ANAM',
                  b'ALST', b'ALID', b'FNAM', b'ALED', b'ALLS', b'ALFI', b'ALFA', b'ALFE',
                  b'ALFD', b'ALCA', b'ALCL', b'ALNA', b'ALNT', b'ALEA', b'KSIZ', b'COCT',
                  b'CIS1', b'CIS2', b'QOBJ', b'QSTA', b'SCHR', b'SCTX', b'SCDA'},
        'strings': {b'FULL', b'NNAM'},
        'dlstrings': {b'CNAM'},
        'drop': set(),
    },
    # A topic (#9995), as xEdit defines it: its branch and its quest are form
    # ids; its priority, kind, subtype name and count of lines are its own
    # bytes. Its lines are records of their own and are not copied.
    b'DIAL': {
        'fid': {b'BNAM', b'QNAM'},
        'array': set(),
        'plain': {b'EDID', b'PNAM', b'DATA', b'SNAM', b'TIFC'},
        'strings': {b'FULL'},
        'drop': set(),
    },
    # A summoning effect (#9538). Its DATA holds form ids at these offsets:
    # the associated item, casting light, hit and enchant shaders,
    # projectile, explosion, casting, hit and enchant art, impact data,
    # dual cast data, hit and enchant visuals, equip ability, image space
    # modifier and perk. Its sounds (SNDD) are a kind then a sound each, and
    # its description (DNAM) is a localised string that may be in any of
    # the three tables (their ids are one numbering).
    b'MGEF': {
        'fid': {b'MDOB'},
        'array': {b'KWDA', b'ESCE'},
        'structs': {b'DATA': (152, (8, 24, 32, 36, 72, 76, 92, 96, 100, 108, 116, 120, 124, 128, 132, 136)),
                    b'SNDD': (8, (4,))},
        'plain': {b'EDID', b'KSIZ', b'CIS1', b'CIS2'},
        'strings': {b'FULL'},
        'anystrings': {b'DNAM'},
        'drop': set(),
    },
    b'SPEL': {
        'fid': {b'ETYP', b'EFID', b'MDOB'},
        'array': {b'KWDA'},
        'plain': {b'EDID', b'OBND', b'EFIT', b'KSIZ', b'CIS1', b'CIS2'},
        'strings': {b'FULL'},
        'dlstrings': {b'DESC'},
        'drop': set(),
    },
    # A recipe (#613). Its inputs (CNTO) are moved by copy_record itself; an
    # extra data entry on an input (COED) names an owner and stops the build.
    b'COBJ': {
        'fid': {b'CNAM', b'BNAM'},
        'array': set(),
        'plain': {b'EDID', b'COCT', b'NAM1', b'CITC', b'CIS1', b'CIS2'},
        'strings': set(),
        'drop': set(),
    },
    # An activator: Dragonborn's gem geodes, which Thornswood-Content.esp
    # copies into its garnet and diamond geodes with this copier (#4674).
    # Every field a ruby geode carries, read on One on 7 Dec 2026: EDID,
    # VMAD, OBND, FULL, MODL, MODT, DEST, DSTD, DMDL, DMDT, DSTF, PNAM (the
    # marker colour, three bytes and a pad), RNAM (the activate words) and
    # FNAM (flags). A destruction stage names its explosion and its debris.
    b'ACTI': {
        'fid': set(),
        'array': set(),
        'structs': {b'DSTD': (20, (8, 12))},
        'plain': {b'EDID', b'OBND', b'MODL', b'MODT', b'DEST', b'DMDL', b'DMDT', b'DSTF', b'PNAM',
                  b'FNAM'},
        'strings': {b'FULL', b'RNAM'},
        'drop': set(),
    },
    # A leveled spot's head NPC and the NPCs under it, copied as this
    # plugin's own records (#9465): every field the NPCs of Skyrim.esm,
    # Update.esm and Dragonborn.esm carry (read 20 Dec 2026), as xEdit
    # defines them. A faction (SNAM) and a perk (PRKR) are the record then a
    # rank; an attack (ATKD) names its spell at 8 and its attack type at 28;
    # a destruction stage (DSTD) its explosion at 8 and its debris at 12.
    # TINC on an NPC is a colour, not a form id as on a race. An item's
    # extra data (COED) names an owner whose next field is a global or a
    # rank by the owner's kind, so it is left out of every list and stops
    # the build if an NPC on a spot's chain carries one.
    b'NPC_': {
        'fid': {b'ANAM', b'ATKR', b'CNAM', b'CRIF', b'CSCR', b'CSDI', b'DOFT', b'DPLT', b'ECOR', b'FTST',
                b'GNAM', b'GWOR', b'HCLF', b'INAM', b'OCOR', b'PKID', b'PNAM', b'RNAM', b'SOFT', b'SPLO',
                b'SPOR', b'TPLT', b'VTCK', b'WNAM', b'ZNAM'},
        'array': {b'KWDA'},
        'structs': {b'SNAM': (8, (0,)), b'PRKR': (8, (0,)), b'ATKD': (44, (8, 28)), b'DSTD': (20, (8, 12))},
        'plain': {b'ACBS', b'AIDT', b'ATKE', b'COCT', b'CSDC', b'CSDT', b'DATA', b'DEST', b'DNAM', b'DSTF',
                  b'EDID', b'KSIZ', b'NAM5', b'NAM6', b'NAM7', b'NAM8', b'NAM9', b'NAMA', b'OBND', b'PRKZ',
                  b'QNAM', b'SPCT', b'TIAS', b'TINC', b'TINI', b'TINV'},
        'strings': {b'FULL', b'SHRT'},
        'drop': set(),
    },
    # A placed actor kept as it stands, drawing the creature the catalogue
    # picked (#7482): every field the kept leveled spots carry, measured on
    # One on 6 Dec 2026 over the 3,229 of them (NAME, DATA, XLCM, XLKR, XLCN,
    # XESP, XAPD, XAPR, VMAD, XLRT, EDID, XEZN, XSCL, XLRL), plus the
    # patrol fields on Skyrim's a400b. A linked
    # reference is its keyword then the reference, an activate parent the
    # reference then a delay, an enable parent the reference then its flags.
    # Since #8886 every kept placed actor is copied the same way, so the
    # table is xEdit's whole placed-NPC definition (wbDefinitionsTES5, ACHR):
    # the horse, emittance, multibound and merchant container are form ids,
    # the patrol topic (TNAM) too, the owner (XOWN) is a form id then its
    # own bytes, and ragdoll, rotation, rank, count, radius, health,
    # head-tracking weight, favor cost, the two sandbox marks and the linked
    # reference colour are the record's own bytes.
    b'ACHR': {
        'fid': {b'NAME', b'XEZN', b'XLCN', b'XLRL', b'INAM', b'TNAM', b'XHOR', b'XEMI', b'XMBR', b'XMRC'},
        'array': {b'XLRT'},
        'structs': {b'XLKR': (8, (0, 4)), b'XAPR': (8, (0,)), b'XESP': (8, (0,))},
        'head': (b'XOWN',),
        'plain': {b'EDID', b'DATA', b'XLCM', b'XAPD', b'XSCL', b'XRGD', b'XRGB', b'XRNK', b'XCNT',
                  b'XRDS', b'XHLP', b'XHTW', b'XFVC', b'XIS2', b'XIBS', b'XCLP'},
        'strings': set(),
        'drop': set(),
    },
    # A placed object (#9500, the scenery sacks): the fields a placed
    # reference carries, after UESP's REFR, with the form ids in each. One
    # carrying a field not named here stops the build, so it is read, not
    # guessed. A door's teleport, a lock's key and a navigation door hold a
    # form id first.
    b'REFR': {
        'fid': {b'NAME', b'XEZN', b'XLCN', b'XLRL', b'XOWN', b'XLIB', b'XEMI', b'XMBR', b'XLTW', b'XTNM',
                b'XATR', b'INAM', b'XLRM'},
        'array': {b'XLRT'},
        'structs': {b'XLKR': (8, (0, 4)), b'XAPR': (8, (0,)), b'XESP': (8, (0,)), b'XPWR': (8, (0,)),
                    b'XNDP': (8, (0,)), b'XTEL': (32, (0,)), b'XPOD': (8, (0, 4)), b'XLOC': (20, (4,))},
        'plain': {b'EDID', b'DATA', b'XLCM', b'XAPD', b'XSCL', b'XRNK', b'XACT', b'XALP', b'XRDS', b'XHTW', b'XRMR',
                  b'XFVC', b'XCNT', b'XIS2', b'XLIG', b'XPRM', b'XTRI', b'XMBO', b'XRGD', b'XRGB', b'XHLP', b'XCHG'},
        'strings': set(),
        'drop': set(),
    },
    # A location's lists of the references, actors and cells in it. Each
    # 'structs' entry is a run of fixed size structures with form ids at the
    # given offsets (and grid numbers, which stay, in the rest); each 'head'
    # entry starts with a worldspace's form id and is grid numbers after it.
    # Added (AC), master (LC) and removed (RC) lists alike.
    b'LCTN': {
        'fid': {b'PNAM', b'NAM1', b'FNAM', b'MNAM', b'NAM0'},
        'array': {b'KWDA', b'RCPR', b'RCUN', b'RCSR', b'ACID', b'LCID'},
        'structs': {b'ACPR': (12, (0, 4)), b'LCPR': (12, (0, 4)),
                    b'ACUN': (12, (0, 4, 8)), b'LCUN': (12, (0, 4, 8)),
                    b'ACSR': (16, (0, 4, 8)), b'LCSR': (16, (0, 4, 8)),
                    b'ACEP': (12, (0, 4)), b'LCEP': (12, (0, 4))},
        'head': {b'ACEC', b'LCEC', b'RCEC'},
        'plain': {b'EDID', b'KSIZ', b'RNAM', b'CNAM'},
        'strings': {b'FULL'},
        'drop': set(),
    },
}


class Renumber(object):
    """Moves form ids from a source plugin's numbering into this plugin's.

    Built in two passes: the first only notes which plugins are named (so the
    master list is known), the second rewrites."""

    def __init__(self):
        self.masters = None
        self.named = set()

    def one(self, src, fid, what):
        if fid == 0:
            return 0
        idx = fid >> 24
        if idx > len(src.masters):
            raise SystemExit('STOP. %s names 0x%08X in %s, outside its masters. Nothing was written.'
                             % (src.name, fid, what))
        owner = src.owner(fid).lower()
        if self.masters is None:
            self.named.add(owner)
            return fid
        return (self.masters.index(owner) << 24) | (fid & 0xFFFFFF)

    def gid(self, g):
        """A record named by (owning plugin, object id) rather than through a
        source plugin's masters: a bench keyword a recipe is moved to."""
        if self.masters is None:
            self.named.add(g[0])
            return g[1]
        return (self.masters.index(g[0]) << 24) | g[1]

    def own(self, obj):
        """A record of this plugin's own (#7477): its index is the one after
        its masters, and its own object ids start at 0x800."""
        if self.masters is None:
            return obj
        return (len(self.masters) << 24) | obj

    def ctda(self, src, b, what):
        b = bytearray(b)
        # Use-global: the comparison value is a GLOBAL's form id.
        if b[0] & 0x04:
            struct.pack_into('<I', b, 4, self.one(src, struct.unpack_from('<I', b, 4)[0], what))
        # The two parameters hold a form id or a plain number depending on the
        # function. A number is moved only if its top byte names a master of
        # the source; for every source this plugin copies from today the first
        # masters keep their index, so a small number is never changed.
        for off in (12, 16):
            v = struct.unpack_from('<I', b, off)[0]
            if v and (v >> 24) <= len(src.masters):
                struct.pack_into('<I', b, off, self.one(src, v, what))
        # The reference the condition runs on.
        v = struct.unpack_from('<I', b, 24)[0]
        if v:
            struct.pack_into('<I', b, 24, self.one(src, v, what))
        return bytes(b)

    def vmad(self, src, b, quest, what):
        tree = vmad_parse(b, quest)
        if vmad_write(tree) != b:
            raise SystemExit('STOP. the scripts on %s do not read back as their own bytes. '
                             'Nothing was written.' % what)
        for o in vmad_objects(tree):
            o['fid'] = self.one(src, o['fid'], what)
        return vmad_write(tree)


def model_swaps(src, data, rn, what):
    """Renumber the texture set id after each length-prefixed node name."""
    changed = bytearray(data)
    try:
        count = struct.unpack_from('<I', data)[0]
        at = 4
        for _ in range(count):
            size = struct.unpack_from('<I', data, at)[0]
            at += 4 + size
            texture, _index = struct.unpack_from('<II', data, at)
            struct.pack_into('<I', changed, at, rn.one(src, texture, what))
            at += 8
        if at != len(data):
            raise ValueError
    except (struct.error, ValueError):
        raise SystemExit('STOP. %s has malformed MODS. Nothing was written.' % what)
    return bytes(changed)


def copy_record(src, entry, rn, strings, what, pairs=None):
    """The record's subrecords with every form id in this plugin's numbering
    and every localised string written out in plain."""
    table = FIELDS[entry.tag]
    out = []
    if pairs is None:
        pairs = subrecords(src.data(entry))
    for t, b in pairs:
        if t in table['drop']:
            continue
        if t in table['fid']:
            if len(b) != 4:
                raise SystemExit('STOP. %s %s is %d bytes, not a form id. Nothing was written.'
                                 % (what, t.decode(), len(b)))
            b = struct.pack('<I', rn.one(src, struct.unpack('<I', b)[0], what))
        elif t in table['array']:
            if len(b) % 4:
                raise SystemExit('STOP. %s %s is %d bytes, not a list of form ids. Nothing was written.'
                                 % (what, t.decode(), len(b)))
            b = b''.join(struct.pack('<I', rn.one(src, v, what))
                         for v in struct.unpack('<%dI' % (len(b) // 4), b))
        elif t in table.get('structs', {}):
            size, offsets = table['structs'][t]
            if len(b) % size:
                raise SystemExit('STOP. %s %s is %d bytes, not a list of %d byte entries. Nothing was written.'
                                 % (what, t.decode(), len(b), size))
            b = bytearray(b)
            for at in range(0, len(b), size):
                for o in offsets:
                    struct.pack_into('<I', b, at + o, rn.one(src, struct.unpack_from('<I', b, at + o)[0], what))
            b = bytes(b)
        elif t in table.get('head', ()):
            if len(b) < 4 or (len(b) - 4) % 4:
                raise SystemExit('STOP. %s %s is %d bytes, not a worldspace and its cells. Nothing was written.'
                                 % (what, t.decode(), len(b)))
            b = struct.pack('<I', rn.one(src, struct.unpack_from('<I', b, 0)[0], what)) + b[4:]
        elif t == b'RNAM' and entry.tag == b'WRLD':
            b = bytearray(b)
            count = struct.unpack_from('<I', b, 4)[0]
            if len(b) != 8 + 8 * count:
                raise SystemExit('STOP. %s RNAM does not hold %d references. Nothing was written.'
                                 % (what, count))
            for i in range(count):
                o = 8 + 8 * i
                struct.pack_into('<I', b, o, rn.one(src, struct.unpack_from('<I', b, o)[0], what))
            b = bytes(b)
        elif entry.tag in (b'ACHR', b'REFR') and t in (b'XPRD', b'XPPA'):
            if len(b) != (4 if t == b'XPRD' else 0):
                raise SystemExit('STOP. %s carries malformed patrol data. Nothing was written.' % what)
        elif t == b'PDTO' and entry.tag in (b'ACHR', b'REFR'):
            # TES5Edit's placed-NPC and placed-object definitions: the union is either a
            # dialogue FormID (0) or a four-character subtype (1).
            if len(b) != 8:
                raise SystemExit('STOP. %s carries malformed patrol topic data. Nothing was written.' % what)
            topic_type, topic = struct.unpack('<II', b)
            if topic_type == 0:
                b = struct.pack('<II', topic_type, rn.one(src, topic, what))
            elif topic_type != 1:
                raise SystemExit('STOP. %s carries an unknown patrol topic type. Nothing was written.' % what)
        elif t == b'CTDA':
            b = rn.ctda(src, b, what)
        elif t == b'SPIT' and entry.tag == b'SPEL':
            if len(b) != 36:
                raise SystemExit('STOP. %s has unexpected spell data.' % what)
            b = b[:32] + struct.pack('<I', rn.one(src, struct.unpack_from('<I', b, 32)[0], what))
        elif t == b'CNTO':
            b = struct.pack('<I', rn.one(src, struct.unpack_from('<I', b, 0)[0], what)) + b[4:]
        elif t == b'VMAD':
            b = rn.vmad(src, b, entry.tag == b'QUST', what)
        elif t in table.get('swaps', ()):
            b = model_swaps(src, b, rn, what)
        elif t in table.get('anystrings', ()):
            if src.localised:
                sid = struct.unpack('<I', b)[0]
                found = [strings(src, kind).get(sid) for kind in ('strings', 'dlstrings', 'ilstrings')] if sid else [b'']
                found = [text for text in found if text is not None]
                if len(found) != 1:
                    raise SystemExit('STOP. %s %s names string %d, which %d of %s\'s string tables have. '
                                     'Nothing was written.' % (what, t.decode(), sid, len(found), src.name))
                b = found[0] + b'\x00'
        elif t in table['strings'] or t in table.get('dlstrings', ()):
            if src.localised:
                kind = 'dlstrings' if t in table.get('dlstrings', ()) else 'strings'
                sid = struct.unpack('<I', b)[0]
                text = strings(src, kind).get(sid) if sid else b''
                if text is None:
                    raise SystemExit('STOP. %s %s names string %d, which %s does not have. '
                                     'Nothing was written.' % (what, t.decode(), sid, src.name))
                b = text + b'\x00'
        elif t not in table['plain']:
            raise SystemExit('STOP. %s carries %s, which this does not know how to copy. '
                             'Nothing was written.' % (what, t.decode()))
        out.append((t, b))
    return out


def parent_changes(winning_src, winner, allowed_src, allowed, rn, strings, what):
    """Compare the header flags and every copied field after resolving names and IDs."""
    winning = copy_record(winning_src, winner, rn, strings, what)
    below = copy_record(allowed_src, allowed, rn, strings, what)
    win_fields = collections.Counter(winning)
    below_fields = collections.Counter(below)
    changes = sorted({tag.decode() for tag, _ in (win_fields - below_fields) | (below_fields - win_fields)})
    if not changes and winning != below:
        changes.append('field order')
    if (winner.flags & ~COMPRESSED) != (allowed.flags & ~COMPRESSED):
        changes.append('record flags')
    return changes


def own_or_gid(rn, g):
    """A record named by (owner, object id) in this plugin's numbering: one
    of this plugin's own (#9465) or one of a master's."""
    return rn.own(g[1]) if g[0] == PLUGIN.lower() else rn.gid(g)


def picked_spot(src, e, base, rn, strings, what):
    """A leveled spot's override (#7482): the winning placed actor e exactly,
    every form id in this plugin's numbering, with base (an (owner, object
    id) pair: the copy of the spot's head NPC, or the creature the catalogue
    picked, #9465) as its NAME in NAME's own place. The head it placed is
    never named, so it makes no master."""
    raw = subrecords(src.data(e))
    tags = [t for t, _ in raw]
    if tags.count(b'NAME') != 1 or b'DATA' not in tags:
        raise SystemExit('STOP. %s does not have one base and its position. Nothing was written.' % what)
    at = tags.index(b'NAME')
    pairs = copy_record(src, e, rn, strings, what, raw[:at] + raw[at + 1:])
    pairs.insert(at, (b'NAME', struct.pack('<I', own_or_gid(rn, base))))
    return pairs


def actors_held_by_server(actors, in_blocked_place):
    # A living actor in a never-copied place can be held off by the
    # server. The engine never makes a reference for a placed corpse
    # (WorldState::AttachEspmRecord, #10119). Leave those in actors so
    # step 6 checks the cell or world from below, as for kept actors.
    return [e for e in actors if not (e.flags & 0x200) and in_blocked_place(e)]


# What the server makes of a placed reference (WorldState::AttachEspmRecord
# in the engine fork, #10580): furniture, an activator, a door, a container,
# an item, and a flora or tree that gives something. Statics, movable
# statics and the rest are left to each person's own game, so one of those
# on the server's hold list is never made, never held off and stays in view.
SERVER_MADE = {b'FURN', b'ACTI', b'DOOR', b'CONT', b'AMMO', b'ARMO', b'BOOK', b'INGR', b'ALCH',
               b'SCRL', b'SLGM', b'WEAP', b'MISC', b'KEYM', b'LIGH'}
SERVER_MADE_IF_IT_GIVES = {b'FLOR', b'TREE'}


def server_makes(plugins, win, e):
    """Whether the server makes the placed reference e, from its base's
    winning record. win has to hold every type in SERVER_MADE and
    SERVER_MADE_IF_IT_GIVES."""
    src = plugins[e.pi]
    name = dict(subrecords(src.data(e))).get(b'NAME')
    if name is None or len(name) < 4:
        return False
    base = src.gid(struct.unpack_from('<I', name, 0)[0])
    if any((tag, base) in win for tag in SERVER_MADE):
        return True
    for tag in SERVER_MADE_IF_IT_GIVES:
        b = win.get((tag, base))
        if b is not None:
            gives = dict(subrecords(plugins[b.pi].data(b))).get(b'PFIG', b'')
            return len(gives) >= 4 and struct.unpack_from('<I', gives, 0)[0] != 0
    return False


def kept_off(pairs):
    """A kept placed actor's override (#8886): its copied fields without its
    enable parent. The record itself is written initially disabled."""
    return [(t, b) for t, b in pairs if t != b'XESP']


# A leveled spot's chain (#9465). An NPC's ACBS holds at 18 the groups it
# takes from its template: traits (0x1), stats, factions, spells, AI data,
# AI packages, a bit the game does not use (0x40), base data, inventory,
# script, the default package list, attack data and keywords (0x1000). A
# group it does not take is its own, and the game takes each group from the
# first NPC down the chain that owns it.
USE_TRAITS = 0x0001
TEMPLATE_GROUPS = 0x1FFF
# The copies' ids (#10186). A copy made by 27 December 2026 has the id it had
# then, from the table. Every other works its id out from its name, so a spot
# that comes or goes moves no other copy's id: until then they were counted
# off in order, and the catalogue of 23 December gave 905 copies another's.
SPOT_HEAD_TABLE = os.path.join(ROOT, 'game', 'data', 'leveled-spot-ids.json')
SPOT_HEAD_IDS = (0x300000, 0xFFFFFF)


def npc_template(src, e, what):
    """(template flags, the template's (owner, object id) or None)."""
    fields = subrecords(src.data(e))
    acbs = [b for t, b in fields if t == b'ACBS']
    tplt = [b for t, b in fields if t == b'TPLT']
    if len(acbs) != 1 or len(acbs[0]) < 20 or len(tplt) > 1 or any(len(b) != 4 for b in tplt):
        raise SystemExit('STOP. %s does not have one ACBS and at most one template. Nothing was written.' % what)
    flags = struct.unpack_from('<H', acbs[0], 18)[0]
    tpl = struct.unpack('<I', tplt[0])[0] if tplt else 0
    return flags, (src.gid(tpl) if tpl else None)


def lvln_entries(src, e, what):
    """A leveled NPC list's entries, as (owner, object id), in its order."""
    out = []
    for t, b in subrecords(src.data(e)):
        if t == b'LVLO':
            if len(b) < 8:
                raise SystemExit('STOP. %s has an entry of %d bytes. Nothing was written.' % (what, len(b)))
            out.append(src.gid(struct.unpack_from('<I', b, 4)[0]))
    return out


def spot_layers(plugins, win, head, pick):
    """The winning NPC entries from a leveled spot's head down to the
    creature the catalogue picked, the pick left out: through each NPC's
    traits template and each list's entries in their order, as
    Build-NpcPopulation.py's list_draws reads them, the first way down that
    reaches the pick. None when no way does."""
    def walk(g, depth):
        if g == pick:
            return []
        if depth > 32:
            return None
        e = win.get((b'NPC_', g))
        if e is not None and not e.flags & DELETED:
            src = plugins[e.pi]
            flags, tpl = npc_template(src, e, '%s NPC_ 0x%08X' % (src.name, e.fid))
            if tpl is None or not flags & USE_TRAITS:
                return None
            rest = walk(tpl, depth + 1)
            return None if rest is None else [e] + rest
        e = win.get((b'LVLN', g))
        if e is None or e.flags & DELETED:
            return None
        src = plugins[e.pi]
        for entry in lvln_entries(src, e, '%s LVLN 0x%08X' % (src.name, e.fid)):
            rest = walk(entry, depth + 1)
            if rest is not None:
                return rest
        return None
    return walk(head, 0)


def spot_kept(plugins, layers):
    """The layers the game reads something of their own from: the head,
    and each NPC under it that owns a group no NPC above it owns. Empty when
    together they own nothing, so the picked creature is the whole NPC."""
    kept, owned = [], 0
    for e in layers:
        src = plugins[e.pi]
        flags, _ = npc_template(src, e, '%s NPC_ 0x%08X' % (src.name, e.fid))
        own = ~flags & TEMPLATE_GROUPS & ~owned
        if not kept or own:
            kept.append(e)
            owned |= own
    return kept if owned else []


def spot_head_name(key):
    """What a copy is named by: the NPCs from the copied one down its chain,
    then the creature the catalogue picked, each an id and its plugin."""
    chain, pick = key
    return '>'.join('%x:%s' % (obj, owner.lower()) for owner, obj in chain + (pick,))


def spot_head_from_name(name):
    """The object id a copy's name works out to."""
    first, last = SPOT_HEAD_IDS
    return first + int.from_bytes(hashlib.sha256(name.encode('utf-8')).digest()[:8], 'big') % (last - first + 1)


def spot_head_ids(keys, taken, kept_ids):
    """({key: this plugin's own object id}, how many ids are left) for the
    copies: the id the table keeps for its name, or the one its name works
    out to. When a new name works out to an id another record has (with two
    thousand of them, one chance in six thousand), the build stops and says
    the row to add: moving on by itself would let a later copy move an
    earlier one."""
    kept_ids = {name: int(obj, 16) for name, obj in kept_ids.items()}
    held = {obj: 'a new seam, the wreckage or a fixed record' for obj in taken}
    for name, obj in kept_ids.items():
        if obj in held:
            raise SystemExit('STOP. leveled-spot-ids.json gives 0x%X to %s, and it is also the id of %s. '
                             'Nothing was written.' % (obj, name, held[obj]))
        held[obj] = name
    out = {}
    for name, key in sorted((spot_head_name(key), key) for key in keys):
        if name in kept_ids:
            out[key] = kept_ids[name]
            continue
        obj = spot_head_from_name(name)
        if obj in held:
            free = next(i for i in (spot_head_from_name('%s#%d' % (name, n)) for n in range(1, 1000)) if i not in held)
            raise SystemExit('STOP. the copy %s works out to 0x%X, the id of %s. Add this row to "ids" in '
                             'game/data/leveled-spot-ids.json: "%s": "%x". Nothing was written.'
                             % (name, obj, held[obj], name, free))
        held[obj] = name
        out[key] = obj
    first, last = SPOT_HEAD_IDS
    return out, last - first + 1 - sum(1 for i in held if first <= i <= last)


def id_in(obj, blocks):
    """Whether a table's id is in one of its blocks of ids, (first, last) each."""
    return isinstance(obj, int) and any(lo <= obj <= hi for lo, hi in blocks)


def blocks_said(blocks):
    return ' or '.join('0x%X to 0x%X' % b for b in blocks)


def spot_head(src, e, template, rn, strings, what):
    """A copy of one NPC of a leveled spot's chain: the winning record
    exactly, every form id moved, with its template (TPLT) the next copy or
    the picked creature (template, an (owner, object id) pair)."""
    pairs = copy_record(src, e, rn, strings, what)
    if [t for t, _ in pairs].count(b'TPLT') != 1:
        raise SystemExit('STOP. %s does not have one template. Nothing was written.' % what)
    tpl = struct.pack('<I', own_or_gid(rn, template))
    return [(t, tpl if t == b'TPLT' else b) for t, b in pairs]


# ----------------------------------------------------------- the build

def ref_key(desc):
    obj, name = desc.split(':', 1)
    return (name.lower(), int(obj, 16))


def desc_of(gid, canon):
    return '%x:%s' % (gid[1], canon[gid[0]])


def seasoned_recipe_rows(groups):
    """The two stable recipes per source dish, including their fine result.
    Descriptors are data; neither a new master nor an ingredient alias is
    permitted to make a source recipe fit Content's five-master namespace."""
    season = groups.get('season', {})
    sources, dishes = season.get('recipes', {}), season.get('dishes', {})
    rows, seen, pairs = [], set(), {}
    extras = {'34d22:Skyrim.esm', '34cdf:Skyrim.esm'}
    for item, row in sorted(dishes.items()):
        if 'recipe' not in row:
            continue
        dish, extra, recipe = row.get('of'), row.get('extra'), row.get('recipe')
        fine = groups.get('quality', {}).get('fine', {}).get(item)
        if (dish not in sources or extra not in extras or not fine or
                dishes.get(fine) != {'of': dish, 'extra': extra} or
                groups.get('items', {}).get(dish) not in ('cooked', 'soup') or
                groups['items'].get(item) != groups['items'][dish] or
                groups['items'].get(fine) != groups['items'][dish]):
            raise ValueError('seasoned dish %s has no matching source, extra or fine result' % item)
        for desc in (item, fine, recipe):
            if not isinstance(desc, str) or not re.fullmatch(r'[0-9a-f]{1,6}:Thornswood-Content\.esp', desc) or desc in seen:
                raise ValueError('seasoned object ID is invalid or repeated: %s' % desc)
            seen.add(desc)
        if extra in pairs.setdefault(dish, set()):
            raise ValueError('seasoned dish repeats its extra: %s' % dish)
        pairs[dish].add(extra)
        rows.append({'item': item, 'recipe': recipe, 'of': dish, 'extra': extra, 'source': sources[dish]})
    if set(pairs) != set(sources) or any(value != extras for value in pairs.values()):
        raise ValueError('every cooking source must have exactly one garlic and one salt recipe')
    return rows


def seasoned_recipe_entries(groups, plugins, win, hidden):
    """Bind source and disabled Content shell to real winning COBJ entries."""
    rows = seasoned_recipe_rows(groups)
    for row in rows:
        source = win.get((b'COBJ', ref_key(row['source'])))
        target = win.get((b'COBJ', ref_key(row['recipe'])))
        if source is None or target is None or source.flags & DELETED or target.flags & DELETED:
            raise ValueError('seasoned recipe has no live source and shell: %s' % row['recipe'])
        src, own = plugins[source.pi], plugins[target.pi]
        base = dict(subrecords(src.data(source)))
        inputs = [body for tag, body in subrecords(src.data(source)) if tag == b'CNTO']
        if (not inputs or struct.unpack('<I', base[b'COCT'])[0] != len(inputs) or
                any(len(body) != 8 or struct.unpack_from('<i', body, 4)[0] < 1 for body in inputs)):
            raise ValueError('seasoned source has invalid input records: %s' % row['source'])
        shell_pairs = subrecords(own.data(target)); shell = dict(shell_pairs)
        if (ref_key(row['source']) in hidden or src.gid(struct.unpack('<I', base[b'CNAM'])[0]) != ref_key(row['of']) or
                src.gid(struct.unpack('<I', base[b'BNAM'])[0]) != ref_key('a5cb3:Skyrim.esm') or
                struct.unpack('<H', base[b'NAM1'])[0] < 1):
            raise ValueError('seasoned source is not the retained cooking-pot recipe: %s' % row['source'])
        if (own.name.lower() != CONTENT.lower() or struct.unpack('<I', shell[b'BNAM'])[0] != 0 or
                own.gid(struct.unpack('<I', shell[b'CNAM'])[0]) != ref_key(row['item']) or
                (b'CTDA', NEVER_TRUE) not in shell_pairs or any(t == b'CNTO' for t, _ in shell_pairs) or
                shell.get(b'EDID') != ('ThornswoodRecipeSeasoned' + row['item'].split(':')[0]).encode() + b'\0'):
            raise ValueError('seasoned recipe shell is not disabled or has changed: %s' % row['recipe'])
        row.update({'sourceEntry': source, 'shellEntry': target, 'editorId': shell[b'EDID']})
    return rows


def seasoned_recipe_pairs(row, plugins, rn, strings):
    """Copy source semantics, then change only EDID, output and one extra."""
    entry = row['sourceEntry']; src = plugins[entry.pi]
    what = 'seasoned recipe %s from %s' % (row['recipe'], row['source'])
    pairs = copy_record(src, entry, rn, strings, what)
    if perk_tests(pairs)[0]:
        pairs = without_perks(pairs, what)
    extra = rn.gid(ref_key(row['extra']))
    output = rn.gid(ref_key(row['item']))
    added = False; out = []
    for tag, body in pairs:
        if tag == b'EDID': body = row['editorId']
        elif tag == b'CNAM': body = struct.pack('<I', output)
        elif tag == b'CNTO' and struct.unpack_from('<I', body)[0] == extra and not added:
            count = struct.unpack_from('<i', body, 4)[0]
            if count < 1 or count == 0x7fffffff: raise ValueError('seasoning input count is invalid')
            body = body[:4] + struct.pack('<i', count + 1) + body[8:]
            added = True
        out.append((tag, body))
    if not added:
        at = next((i for i, (t, _) in enumerate(out) if t in (b'CTDA', b'CNAM')), len(out))
        out.insert(at, (b'CNTO', struct.pack('<Ii', extra, 1)))
    count = sum(1 for tag, _ in out if tag == b'CNTO')
    return [(tag, struct.pack('<I', count) if tag == b'COCT' else body) for tag, body in out]


# THE TOMES OF A MOD'S SPELLS (#9612). Thornswood-Content.esp keeps its five
# masters, so a tome of a mod's spell (game/data/mod-tomes.json, Odin's on
# Patrick's page of 20 December 2026) is a shell there that makes nothing.
# This plugin, which can name the mod, gives each shell what the College
# tomes' recipes are in the content plugin (Add-ContentRecords.py,
# writing_desk_records): a Roll of Paper, an Inkwell and the soul gem of the
# spell's rank, at the writing desk, making the tome. Build-RecipeTable.ps1
# reads the shells the same way (Use-ModTomeRecipes) before this is built.
MOD_TOME_PAPER = ('skyrim.esm', 0x033761)       # Roll of Paper
MOD_TOME_INK = ('skyrim.esm', 0x04C3C6)         # Inkwell
MOD_TOME_GEM = {'novice': ('skyrim.esm', 0x02E4E2), 'advanced': ('skyrim.esm', 0x02E4E4),
                'expert': ('skyrim.esm', 0x02E4F4), 'master': ('skyrim.esm', 0x02E4FC)}
MOD_TOME_DESK = ('thornswood-content.esp', 0x024000)    # ThornswoodCraftingWritingDesk


def mod_tome_entries(doc, plugins, win):
    """Each row of game/data/mod-tomes.json bound to its disabled Content
    shell and the live tome it makes. A shell that is not the plain disabled
    one Add-ContentRecords.py writes, or a tome the load order does not have,
    stops the build: a recipe is never pointed at something else."""
    rows = []
    for row in doc['tomes']:
        if (not re.fullmatch(r'[0-9a-f]{1,6}:Thornswood-Content\.esp', row['recipe']) or
                row['rank'] not in MOD_TOME_GEM):
            raise ValueError('mod tome row is not a Content recipe of a rank: %s' % row['recipe'])
        shell = win.get((b'COBJ', ref_key(row['recipe'])))
        tome = win.get((b'BOOK', ref_key(row['tome'])))
        if shell is None or tome is None or shell.flags & DELETED or tome.flags & DELETED:
            raise ValueError('mod tome recipe has no live shell and tome: %s' % row['recipe'])
        own = plugins[shell.pi]
        pairs = subrecords(own.data(shell))
        fields = dict(pairs)
        if (own.name.lower() != CONTENT.lower() or fields.get(b'EDID') != row['editorId'].encode() + b'\0' or
                struct.unpack('<I', fields[b'CNAM'])[0] != 0 or struct.unpack('<I', fields[b'BNAM'])[0] != 0 or
                (b'CTDA', NEVER_TRUE) not in pairs or any(t == b'CNTO' for t, _ in pairs)):
            raise ValueError('mod tome shell is not disabled or has changed: %s' % row['recipe'])
        rows.append({'recipe': row['recipe'], 'tome': row['tome'], 'rank': row['rank'],
                     'editorId': fields[b'EDID'], 'shellEntry': shell})
    return rows


def mod_tome_pairs(row, rn):
    """The shell as the College tomes' recipes are: paper, ink and the rank's
    soul gem in, the tome out, one, at the writing desk. No condition."""
    inputs = (MOD_TOME_PAPER, MOD_TOME_INK, MOD_TOME_GEM[row['rank']])
    return ([(b'EDID', row['editorId']), (b'COCT', struct.pack('<I', len(inputs)))] +
            [(b'CNTO', struct.pack('<Ii', rn.gid(g), 1)) for g in inputs] +
            [(b'CNAM', struct.pack('<I', rn.gid(ref_key(row['tome'])))),
             (b'BNAM', struct.pack('<I', rn.gid(MOD_TOME_DESK))),
             (b'NAM1', struct.pack('<H', 1))])


# THE GOODS OF A MOD THAT ARE MADE HERE (#9896), game/data/mod-goods.json: the
# fishing plugin's outfit, which has no recipe of its own. Each is a disabled
# shell in Thornswood-Content.esp, as a mod's tomes are, given here what it
# makes, its bench and its inputs. Build-RecipeTable.ps1 (Use-ModGoodRecipes)
# reads the list the same way before this is built.
GAME_FILES = {'skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm'}


def mod_good_entries(doc, plugins, win):
    """Each row of game/data/mod-goods.json bound to its disabled Content
    shell and the live record it makes. A shell that is not the plain disabled
    one, a good the load order does not have, or an input or bench that is not
    the game's own stops the build."""
    rows = []
    for row in doc['goods']:
        shell = win.get((b'COBJ', ref_key(row['recipe'])))
        good = win.get((row['type'].encode(), ref_key(row['makes'])))
        if shell is None or good is None or shell.flags & DELETED or good.flags & DELETED:
            raise ValueError('mod good recipe has no live shell and good: %s' % row['recipe'])
        own = plugins[shell.pi]
        pairs = subrecords(own.data(shell))
        fields = dict(pairs)
        if (own.name.lower() != CONTENT.lower() or fields.get(b'EDID') != row['editorId'].encode() + b'\0' or
                struct.unpack('<I', fields[b'CNAM'])[0] != 0 or struct.unpack('<I', fields[b'BNAM'])[0] != 0 or
                (b'CTDA', NEVER_TRUE) not in pairs or any(t == b'CNTO' for t, _ in pairs)):
            raise ValueError('mod good shell is not disabled or has changed: %s' % row['recipe'])
        inputs = [(ref_key(item), int(count)) for item, count in row['inputs']]
        if (not inputs or any(n < 1 or g[0] not in GAME_FILES for g, n in inputs) or
                ref_key(row['bench'])[0] not in GAME_FILES):
            raise ValueError('mod good %s takes or is made at something that is not the game\'s own' % row['recipe'])
        rows.append({'recipe': row['recipe'], 'makes': row['makes'], 'editorId': fields[b'EDID'],
                     'inputs': inputs, 'bench': ref_key(row['bench']), 'shellEntry': shell})
    return rows


def mod_good_pairs(row, rn):
    """The shell filled: its inputs in, one of the good out, at its bench."""
    return ([(b'EDID', row['editorId']), (b'COCT', struct.pack('<I', len(row['inputs'])))] +
            [(b'CNTO', struct.pack('<Ii', rn.gid(g), n)) for g, n in row['inputs']] +
            [(b'CNAM', struct.pack('<I', rn.gid(ref_key(row['makes'])))),
             (b'BNAM', struct.pack('<I', rn.gid(row['bench']))),
             (b'NAM1', struct.pack('<H', 1))])


def food_effects(src, entry, what):
    """Split record data before the first effect from its EFID/EFIT pairs."""
    pairs = list(subrecords(src.data(entry)))
    first = next((i for i, (tag, _) in enumerate(pairs) if tag == b'EFID'), len(pairs))
    effects = pairs[first:]
    if (not effects or len(effects) % 2 or any(tag == b'EFIT' for tag, _ in pairs[:first]) or
            any(tag != b'EFID' or len(value) != 4 for tag, value in effects[::2]) or
            any(tag != b'EFIT' or len(value) != 12 for tag, value in effects[1::2])):
        raise SystemExit('STOP. %s has an unexpected ALCH effect layout. Nothing was written.' % what)
    return pairs[:first], [(src.gid(struct.unpack('<I', effect_id)[0]), (effect_id, effect_data))
                           for (_, effect_id), (_, effect_data) in zip(effects[::2], effects[1::2])]


def keyword_ids(plugins, names, blocked):
    """Each keyword editor id in names as the (owning plugin, object id) of
    the one KYWD record of the load order that carries it (#4650). A name no
    plugin has, or two records carry, stops the build: the keyword a piece
    is given is never a guess."""
    want = {n.lower(): n for n in names}
    found = {}
    for p in plugins:
        if p.name.lower() in blocked:
            continue
        for e in p.walk({b'KYWD'}):
            if e.flags & DELETED:
                continue
            edid = dict(subrecords(p.data(e))).get(b'EDID', b'').rstrip(b'\x00').decode('latin1').lower()
            if edid in want:
                found.setdefault(edid, set()).add(p.gid(e.fid))
    out, problems = {}, []
    for low, name in sorted(want.items()):
        ids = found.get(low, set())
        if len(ids) != 1:
            problems.append('%s is the editor id of %d keywords of the load order, not one' % (name, len(ids)))
            continue
        out[name] = next(iter(ids))
    if problems:
        raise SystemExit('STOP. ' + '; '.join(problems) + '. Nothing was written.')
    return out


def armour_material_entries(policy, plugins, win, blocked):
    """The armour pieces armourMaterials names (#4650), each as its winning
    record and the keyword it is given: (entry, row, keyword id). A piece no
    plugin has, one deleted, one a never-copied plugin wins, and one that
    already carries a keyword its material group names stop the build, so the
    list stays the pieces that need it."""
    table = policy.get('armourMaterials', {})
    rows = table.get('pieces', [])
    kw = keyword_ids(plugins, sorted({row['keyword'] for row in rows}), blocked)
    out, problems, seen = [], [], set()
    for row in rows:
        g = ref_key(row['armour'])
        if g in seen:
            problems.append('%s is named twice' % row['armour'])
            continue
        seen.add(g)
        e = win.get((b'ARMO', g))
        if e is None or e.flags & DELETED:
            problems.append('%s (%s) has no winning armour record' % (row['armour'], row.get('name', '')))
            continue
        src = plugins[e.pi]
        if src.name.lower() in blocked:
            problems.append('%s is won by %s, which nothing is copied from' % (row['armour'], src.name))
            continue
        have = {src.gid(v) for t, b in subrecords(src.data(e)) if t == b'KWDA'
                for v in struct.unpack('<%dI' % (len(b) // 4), b)}
        if kw[row['keyword']] in have:
            problems.append('%s already carries %s; take it off the list' % (row['armour'], row['keyword']))
            continue
        out.append((e, row, kw[row['keyword']]))
    if problems:
        raise SystemExit('STOP. armourMaterials: ' + '; '.join(problems) + '. Nothing was written.')
    return out


def armour_with_keyword(src, entry, rn, strings, kw, what):
    """The winning armour record copied with the keyword kw, (owning plugin,
    object id), added after its own (#4650), and its keyword count with it."""
    pairs = copy_record(src, entry, rn, strings, what)
    at = [i for i, (t, _) in enumerate(pairs) if t == b'KWDA']
    size = [i for i, (t, _) in enumerate(pairs) if t == b'KSIZ']
    if len(at) != 1 or len(size) != 1 or size[0] + 1 != at[0]:
        raise SystemExit('STOP. %s has no single KSIZ and KWDA pair. Nothing was written.' % what)
    ids = pairs[at[0]][1] + struct.pack('<I', rn.gid(kw))
    pairs[at[0]] = (b'KWDA', ids)
    pairs[size[0]] = (b'KSIZ', struct.pack('<I', len(ids) // 4))
    return pairs


def rating_entries(policy, plugins, win, blocked):
    """The pieces ratings names (#4558), each as its winning record: (entry,
    row). An armour piece names a rating, a weapon a damage. A piece no
    plugin has, one deleted, one a never-copied plugin wins, one named twice
    or also in armourMaterials (one record, one override), and one that
    already has what it is given stop the build, so the list stays the
    pieces it changes."""
    rows = policy.get('ratings', {}).get('pieces', [])
    materials = {ref_key(r['armour']) for r in policy.get('armourMaterials', {}).get('pieces', [])}
    out, problems, seen = [], [], set()
    for row in rows:
        if ('rating' in row) == ('damage' in row):
            problems.append('%s names %s' % (row['record'], 'both a rating and a damage' if 'rating' in row else 'no rating and no damage'))
            continue
        tag = b'ARMO' if 'rating' in row else b'WEAP'
        g = ref_key(row['record'])
        if g in seen:
            problems.append('%s is named twice' % row['record'])
            continue
        seen.add(g)
        if tag == b'ARMO' and g in materials:
            problems.append('%s is in armourMaterials as well' % row['record'])
            continue
        if tag == b'WEAP' and (not isinstance(row['damage'], int) or not 0 < row['damage'] < 0x10000):
            problems.append('%s damage %r is not a whole number a weapon carries' % (row['record'], row['damage']))
            continue
        e = win.get((tag, g))
        if e is None or e.flags & DELETED:
            problems.append('%s (%s) has no winning %s record' % (row['record'], row.get('name', ''), tag.decode()))
            continue
        src = plugins[e.pi]
        if src.name.lower() in blocked:
            problems.append('%s is won by %s, which nothing is copied from' % (row['record'], src.name))
            continue
        if record_stat(subrecords(src.data(e)), tag, row['record']) == stat_wanted(row):
            problems.append('%s already has %s; take it off the list' % (row['record'], stat_wanted(row)))
            continue
        out.append((e, row))
    if problems:
        raise SystemExit('STOP. ratings: ' + '; '.join(problems) + '. Nothing was written.')
    return out


def stat_wanted(row):
    """What a ratings row gives its piece, as the record holds it: an
    armour rating times 100, or a weapon's damage."""
    return int(round(row['rating'] * 100)) if 'rating' in row else row['damage']


def record_stat(pairs, tag, what):
    """An armour record's rating times 100 (DNAM, an int32), or a weapon
    record's damage (DATA: value, weight, then the damage as a uint16 at
    byte 8)."""
    if tag == b'ARMO':
        at = [b for t, b in pairs if t == b'DNAM']
        if len(at) != 1 or len(at[0]) != 4:
            raise SystemExit('STOP. %s has no single four byte DNAM. Nothing was written.' % what)
        return struct.unpack('<i', at[0])[0]
    at = [b for t, b in pairs if t == b'DATA']
    if len(at) != 1 or len(at[0]) < 10:
        raise SystemExit('STOP. %s has no single weapon DATA. Nothing was written.' % what)
    return struct.unpack_from('<H', at[0], 8)[0]


def rated_record(src, entry, rn, strings, row, what):
    """The winning armour or weapon record copied with the rating or damage
    its ratings row gives it (#4558), and nothing else changed."""
    pairs = copy_record(src, entry, rn, strings, what)
    record_stat(pairs, entry.tag, what)
    for i, (t, b) in enumerate(pairs):
        if entry.tag == b'ARMO' and t == b'DNAM':
            pairs[i] = (t, struct.pack('<i', stat_wanted(row)))
        elif entry.tag == b'WEAP' and t == b'DATA':
            pairs[i] = (t, b[:8] + struct.pack('<H', stat_wanted(row)) + b[10:])
    return pairs


def load(data_dir, catalogue):
    """The catalogue's load order, read from data_dir and held to its bytes."""
    order = [row['name'] for row in catalogue['loadOrder'] if row['name'] != PLUGIN]
    canon = {n.lower(): n for n in order}
    plugins, problems = [], []
    for i, row in enumerate([r for r in catalogue['loadOrder'] if r['name'] != PLUGIN]):
        # Thornswood's own plugins are read where they are made and shipped
        # from, the repository: a game folder holds whichever release last
        # reached it.
        path = own_plugins.plugin_path(data_dir, row['name'])
        if not os.path.isfile(path):
            problems.append('%s is not in %s' % (row['name'], data_dir))
            continue
        p = Plugin(path, row['name'], i)
        sha = hashlib.sha256(p.buf).hexdigest()
        if own_plugins.is_own(row['name']):
            pass
        elif sha != row['sha256']:
            problems.append('%s in %s is not the bytes npc-population.json was built from '
                            '(rebuild the catalogue first: scripts/dev/Build-NpcPopulation.py)'
                            % (row['name'], data_dir))
        p.masters = [canon.get(m.lower(), m) for m in p.masters]
        plugins.append(p)
    if problems:
        raise SystemExit('STOP. the load order is not the one the catalogue was built from:\n  ' +
                         '\n  '.join(problems) + '\nNothing was written.')
    return order, canon, plugins


def winners(plugins, want):
    win = {}
    for p in plugins:
        for e in p.walk(want):
            win[(e.tag, p.gid(e.fid))] = e
    return win


# The package templates a force greet is made from (Skyrim.esm), and the words
# a gate, door or arrival scene is named with.
FORCE_GREET_TEMPLATES = {('skyrim.esm', 0x03C1C4)}  # ForceGreet; ForceGreetFromSitting is found by name
ARRIVAL_SCENE_WORDS = ('gate', 'intro', 'arriv', 'opening', 'welcome', 'greet')


def arrival_talk(plugins, canon):
    """Every quest whose talk fires on reaching a place, a door or a gate,
    with what ties it there. Read from the records, so it is the same list on
    any machine with this load order:

      arrives at a place   the Story Manager starts it on a change of location
      a door names it      a script on a placed door names the quest
      a trigger names it   a script on a placed trigger box names the quest
      a force greet        a ForceGreet package waits on the quest
      a scene              one of its scenes is a gate, intro or arrival scene
    """
    win = winners(plugins, {b'QUST', b'SCEN', b'PACK', b'REFR', b'DOOR'})
    doors = {g for (t, g) in win if t == b'DOOR'}
    quests = {g: e for (t, g), e in win.items() if t == b'QUST'}
    why = collections.defaultdict(set)

    def names(src, e):
        return [(t, b) for t, b in subrecords(src.data(e))]

    templates = set(FORCE_GREET_TEMPLATES)
    for (t, g), e in win.items():
        if t == b'PACK':
            ed = dict(names(plugins[e.pi], e)).get(b'EDID', b'').rstrip(b'\x00').lower()
            if ed in (b'forcegreet', b'forcegreetfromsitting'):
                templates.add(g)
    for (t, g), e in win.items():
        src = plugins[e.pi]
        if t == b'QUST':
            if dict(names(src, e)).get(b'ENAM') == b'CLOC':
                why[g].add('arrives at a place')
        elif t == b'PACK':
            pairs = names(src, e)
            pk = dict(pairs).get(b'PKCU')
            if pk is None or src.gid(struct.unpack_from('<I', pk, 4)[0]) not in templates:
                continue
            for tt, b in pairs:
                if tt == b'CTDA':
                    for off in (12, 16):
                        v = struct.unpack_from('<I', b, off)[0]
                        if v and (v >> 24) <= len(src.masters) and src.gid(v) in quests:
                            why[src.gid(v)].add('a force greet waits on it')
        elif t == b'SCEN':
            pairs = dict(names(src, e))
            ed = pairs.get(b'EDID', b'').rstrip(b'\x00').decode('latin1').lower()
            if b'PNAM' in pairs and any(w in ed for w in ARRIVAL_SCENE_WORDS):
                why[src.gid(struct.unpack('<I', pairs[b'PNAM'])[0])].add('a gate or arrival scene')
        elif t == b'REFR':
            pairs = names(src, e)
            tags = [tt for tt, _ in pairs]
            if b'VMAD' not in tags:
                continue
            base = src.gid(struct.unpack('<I', dict(pairs)[b'NAME'])[0])
            kind = 'a door names it' if base in doors else 'a trigger names it' if b'XPRM' in tags else None
            if kind is None:
                continue
            tree = vmad_parse(dict(pairs)[b'VMAD'], False)
            for o in vmad_objects(tree):
                if o['fid'] and (o['fid'] >> 24) <= len(src.masters) and src.gid(o['fid']) in quests:
                    why[src.gid(o['fid'])].add(kind)
    out = []
    for g in sorted(why):
        e = quests[g]
        ed = dict(names(plugins[e.pi], e)).get(b'EDID', b'').rstrip(b'\x00').decode('latin1')
        out.append({'quest': desc_of(g, canon), 'edid': ed, 'vanilla': g[0] in VANILLA,
                    'why': sorted(why[g])})
    return out


# The hold location records (#2551): the nine holds, and Solstheim for Raven
# Rock, by editor id, the same ones scripts/dev/Build-BuildingHolds.py reads.
HOLD_LOCATIONS = ('WhiterunHoldLocation', 'HaafingarHoldLocation', 'RiftHoldLocation',
                  'ReachHoldLocation', 'EastmarchHoldLocation', 'FalkreathHoldLocation',
                  'HjaalmarchHoldLocation', 'PaleHoldLocation', 'WinterholdHoldLocation',
                  'DLC2SolstheimLocation')


def edid_of(plugins, e):
    return dict(subrecords(plugins[e.pi].data(e))).get(b'EDID', b'').rstrip(b'\x00').decode('latin1')


def form_field(plugins, e, tag):
    """The form id in e's one subrecord tag, as (owner, object id), or None."""
    b = dict(subrecords(plugins[e.pi].data(e))).get(tag)
    if not b or len(b) != 4 or not struct.unpack('<I', b)[0]:
        return None
    return plugins[e.pi].gid(struct.unpack('<I', b)[0])


def hold_of(plugins, win, gid, planned=None):
    """The hold location a location's parent chain reaches, by editor id, or
    None. The location itself counts. planned is {location: its new parent},
    the policy's, read in place of the records' own."""
    seen = set()
    while gid and gid not in seen:
        seen.add(gid)
        e = win.get((b'LCTN', gid))
        if e is None:
            return None
        if edid_of(plugins, e) in HOLD_LOCATIONS:
            return edid_of(plugins, e)
        gid = (planned or {}).get(gid) or form_field(plugins, e, b'PNAM')
    return None


def set_field(pairs, tag, body, before):
    """pairs with tag's bytes as body: in its place when it is there, else
    straight after the last subrecord of before."""
    if any(t == tag for t, _ in pairs):
        return [(t, body if t == tag else b) for t, b in pairs]
    at = max([i + 1 for i, (t, _) in enumerate(pairs) if t in before] or [0])
    return pairs[:at] + [(tag, body)] + pairs[at:]


# #5040. Keep the editor ids that scripts use. The doors, map and
# settlement list read FULL from different forms for the same two sites.
COMPANY_PLACES = {
    (b'CELL', ('skyrim.esm', 0x16777)): 'WindhelmEastEmpireCompany',
    (b'WRLD', ('skyrim.esm', 0x4f838)): 'EastEmpireWarehouse',
    (b'LCTN', ('skyrim.esm', 0x4fef1)): 'SolitudeEastEmpireWarehouseLocation',
    (b'LCTN', ('skyrim.esm', 0x209ec)): 'WindhelmEastEmpireCompanyLocation',
    (b'LCTN', ('skyrim.esm', 0x2008e)): 'EastEmpireWarehouseLocation',
}


def company_name(tag, key, pairs):
    expected = COMPANY_PLACES.get((tag, key))
    if not expected:
        return pairs
    fields = dict(pairs)
    if fields.get(b'EDID') != expected.encode('ascii') + b'\0' or b'FULL' not in fields:
        raise SystemExit('STOP. The trading company record %s has changed.' % expected)
    name = b'Free Skyrim Trading Company'
    if 'Warehouse' in expected:
        name += b' Warehouse'
    return [(t, name + b'\0' if t == b'FULL' else data) for t, data in pairs]


def place_holds(policy, plugins, win, canon):
    """The policy's placeHolds checked against the load order: [(location
    entry, its new parent's entry, manifest row)] and {cell gid: (cell entry,
    its new location's entry, manifest row)}. A new parent is a hold's own
    location, or a place that the policy itself puts in one (Dead Drop Falls
    in Dayspring Canyon). Stops on anything the policy and the records do not
    agree on, so a collection that moved is decided again, never carried
    over."""
    rules = policy.get('placeHolds') or {}
    planned = {ref_key(r['location']): ref_key(r['parent']) for r in rules.get('locations', [])}
    locs, cells = [], {}
    for row in rules.get('locations', []):
        g = ref_key(row['location'])
        e = win.get((b'LCTN', g))
        pe = win.get((b'LCTN', ref_key(row['parent'])))
        if e is None or edid_of(plugins, e) != row['edid']:
            raise SystemExit('STOP. the policy gives %s (%s) a hold, and no plugin has that location. '
                             'Nothing was written.' % (row['location'], row['edid']))
        if pe is None or edid_of(plugins, pe) != row['parentEdid']:
            raise SystemExit('STOP. the policy gives %s the parent %s (%s), which no plugin has. '
                             'Nothing was written.' % (row['edid'], row['parent'], row['parentEdid']))
        was = form_field(plugins, e, b'PNAM')
        if hold_of(plugins, win, was):
            raise SystemExit('STOP. %s is in %s already, through its parent %s. Take it out of the policy. '
                             'Nothing was written.' % (row['edid'], hold_of(plugins, win, was), desc_of(was, canon)))
        hold = hold_of(plugins, win, g, planned)
        if hold != row['holdEdid'] or hold not in HOLD_LOCATIONS:
            raise SystemExit('STOP. the policy puts %s in %s, and its new parent puts it in %s. '
                             'Nothing was written.' % (row['edid'], row['holdEdid'], hold))
        locs.append((e, pe, {'location': row['location'], 'edid': row['edid'], 'place': row['place'],
                             'wonBy': plugins[e.pi].name,
                             'parentWas': (desc_of(was, canon) + ' ' + edid_of(plugins, win[(b'LCTN', was)]))
                             if was else None,
                             'parent': row['parent'] + ' ' + row['parentEdid'], 'hold': hold}))
    for row in rules.get('cells', []):
        g = ref_key(row['cell'])
        e = win.get((b'CELL', g))
        le = win.get((b'LCTN', ref_key(row['location'])))
        if e is None or edid_of(plugins, e) != row['edid']:
            raise SystemExit('STOP. the policy gives cell %s (%s) a location, and no plugin has that cell. '
                             'Nothing was written.' % (row['cell'], row['edid']))
        if e.ctx[0] is not None:
            raise SystemExit('STOP. cell %s is outside, and the policy only gives a room a location. '
                             'Nothing was written.' % row['cell'])
        was = form_field(plugins, e, b'XLCN')
        if was:
            raise SystemExit('STOP. cell %s (%s) has a location of its own now, %s. Decide it again in the '
                             'policy. Nothing was written.' % (row['cell'], row['edid'], desc_of(was, canon)))
        if le is None or edid_of(plugins, le) != row['locationEdid']:
            raise SystemExit('STOP. the policy gives cell %s the location %s (%s), which no plugin has. '
                             'Nothing was written.' % (row['cell'], row['location'], row['locationEdid']))
        hold = hold_of(plugins, win, ref_key(row['location']), planned)
        if hold != row['holdEdid']:
            raise SystemExit('STOP. the policy puts cell %s in %s, and its location %s is in %s. '
                             'Nothing was written.' % (row['cell'], row['holdEdid'], row['locationEdid'], hold))
        cells[g] = (e, le, {'cell': row['cell'], 'edid': row['edid'], 'place': row['place'],
                            'wonBy': plugins[e.pi].name, 'locationWas': None,
                            'location': row['location'] + ' ' + row['locationEdid'], 'hold': hold})
    return locs, cells


CORPSE_TYPES = {b'CONT', b'ACTI', b'STAT', b'MSTT'}
CORPSE_KIND = 'corpse model'
MARKARTH_BODY = ('arena - markarth side.esp', 0x10E4C6)
MARKARTH_BASE = ('arena - markarth side.esp', 0x10E4C5)
MARKARTH_PARENT = ('arena - markarth side.esp', 0x113607)
TEDRIL = ('windhelmsse.esp', 0x6C6CE)
TEDRIL_ROPE = ('windhelmsse.esp', 0x6C6C9)
TEDRIL_RUG = ('windhelmsse.esp', 0x6C68F)
TEDRIL_ROOM = ('windhelmsse.esp', 0x6C658)
TEDRIL_ITEMS = (('windhelmsse.esp', 0x6C6D0), ('windhelmsse.esp', 0x2CEC2E))
TEDRIL_SATCHEL = 0xFF3
SATCHEL = ('skyrim.esm', 0xACD6F)


def corpse_bases(plugins, win, policy):
    """Only the reviewed models, on winning prop records. Actor deaths use ACHR."""
    if policy['corpses']['action'] != 'remove-all':
        return {}
    models = {name.lower() for name in policy['corpses']['models']}
    found = {}
    for (tag, gid), entry in win.items():
        if tag not in CORPSE_TYPES or entry.flags & DELETED:
            continue
        fields = dict(subrecords(plugins[entry.pi].data(entry)))
        model = fields.get(b'MODL', b'').rstrip(b'\x00').decode('latin1').replace('\\', '/')
        if model.lower() in models:
            found[gid] = CORPSE_KIND
    return found


def quest_satchels(plugins, win, rn, blocked):
    """Keep the Lost Family Relic alias and Death Do Us Part's separate belongings."""
    relic = win[b'REFR', MARKARTH_BODY]
    tedril = win[b'ACHR', TEDRIL]
    rope = win[b'REFR', TEDRIL_ROPE]
    rug = win[b'REFR', TEDRIL_RUG]
    bag = win[b'CONT', SATCHEL]
    npc = win[b'NPC_', ('windhelmsse.esp', 0x6C6D1)]
    sources = (relic, tedril, rope, rug, bag, npc)
    if (any(e.flags & (DISABLED | DELETED) or plugins[e.pi].name.lower() in blocked for e in sources) or
            form_field(plugins, relic, b'NAME') != MARKARTH_BASE or
            form_field(plugins, tedril, b'NAME') != ('windhelmsse.esp', 0x6C6D1) or
            not tedril.flags & 0x200 or form_field(plugins, rope, b'NAME') != ('skyrim.esm', 0x35328) or
            form_field(plugins, rug, b'NAME') != ('skyrim.esm', 0x93D3D) or
            any(plugins[e.pi].gid(e.ctx[1]) != TEDRIL_ROOM for e in (tedril, rope, rug)) or
            edid_of(plugins, bag) != 'TreasSatchel'):
        raise ValueError('The quest body or satchel sources changed. Check #8610.')
    # Keep the quest's forced reference, parent, flags and transform. Its alias
    # places the amulet into that exact container when the quest starts.
    src = plugins[relic.pi]
    fields = list(subrecords(src.data(relic)))
    if [tag for tag, _ in fields] != [b'NAME', b'XESP', b'DATA']:
        raise ValueError('The Lost Family Relic placement changed.')
    parent, flags = struct.unpack('<II', fields[1][1])
    if src.gid(parent) != MARKARTH_PARENT or flags:
        raise ValueError('The Lost Family Relic enable parent changed.')
    relic_data = pack_subrecords([(b'NAME', struct.pack('<I', rn.gid(SATCHEL))),
                                  (b'XESP', struct.pack('<II', rn.gid(MARKARTH_PARENT), 0)), fields[2]])
    # The quest's Tedril property is typed Actor. Leave that identity disabled
    # and put his exact note and ring on the rug, replacing the orphaned rope.
    source = plugins[npc.pi]
    inventory = []
    for tag, body in subrecords(source.data(npc)):
        if tag == b'CNTO':
            item, count = struct.unpack('<Ii', body)
            inventory.append((source.gid(item), count))
    if inventory != [(item, 1) for item in TEDRIL_ITEMS]:
        raise ValueError('The quest inventory for Tedril changed.')
    template = dict(subrecords(plugins[bag.pi].data(bag)))
    contents = [(b'CNTO', struct.pack('<Ii', rn.gid(item), count)) for item, count in inventory]
    bag_data = pack_subrecords([(b'EDID', b'ThornswoodTedrilSatchel\0'), (b'OBND', template[b'OBND']),
                                (b'FULL', b"Tedril's Satchel\0"), (b'MODL', template[b'MODL']),
                                (b'COCT', struct.pack('<I', len(contents))), *contents,
                                (b'DATA', bytes(5))])
    x, y, z = struct.unpack('<6f', dict(subrecords(plugins[rug.pi].data(rug)))[b'DATA'])[:3]
    bag_ref = pack_subrecords([(b'NAME', struct.pack('<I', rn.own(TEDRIL_SATCHEL))),
                               (b'DATA', struct.pack('<6f', x, y, z + 2, 0, 0, 0))])
    return [(rn.gid(MARKARTH_BODY), relic.flags & ~COMPRESSED, relic_data, relic),
            (rn.gid(TEDRIL_ROPE), rope.flags & ~COMPRESSED, bag_ref, rope)], (
                rn.own(TEDRIL_SATCHEL), 0, bag_data, bag)


def floor_bases(plugins, win, canon):
    """{base: what it is} for every base whose placed references may not lie in
    the world (#3077): the item types, a light only when it can be carried,
    and the coin purses. win has to hold FLOOR_TYPES and FLOR.

    The copies of the game's own places (dungeon_copies.py) ask this over the
    five masters alone, where the fishing plugin and its purse are not read
    (#9902). So a purse is owed by the plugin it belongs to: when that plugin
    is read and has no such purse, the list is wrong and the build stops."""
    out = {}
    for (tag, gid), e in win.items():
        if tag not in FLOOR_TYPES or e.flags & DELETED:
            continue
        if tag == b'LIGH':
            d = dict(subrecords(plugins[e.pi].data(e))).get(b'DATA', b'')
            if len(d) < LIGHT_FLAGS_AT + 4 or not struct.unpack_from('<I', d, LIGHT_FLAGS_AT)[0] & LIGHT_CARRIED:
                continue
        out[gid] = tag.decode()
    for g in COIN_PURSES:
        if g[0] not in canon:
            continue
        if (b'FLOR', g) not in win:
            raise SystemExit('STOP. no plugin has the coin purse %s. Read game/data/harvests.json again '
                             'and change COIN_PURSES. Nothing was written.' % desc_of(g, canon))
        out[g] = 'coin purse'
    return out


def floor_scan(plugins, win, bases):
    """Every winning placed reference whose base is in bases, as {ref: (entry,
    what its base is)}, and every placed reference or actor with an enable
    parent, as {ref: (entry, its enable parent)}."""
    floor, parents = {}, {}
    for (tag, gid), e in win.items():
        if tag not in (b'REFR', b'ACHR'):
            continue
        src = plugins[e.pi]
        pairs = dict(subrecords(src.data(e)))
        if b'XESP' in pairs:
            parents[gid] = (e, src.gid(struct.unpack_from('<I', pairs[b'XESP'], 0)[0]))
        if tag == b'REFR' and b'NAME' in pairs:
            kind = bases.get(src.gid(struct.unpack('<I', pairs[b'NAME'])[0]))
            if kind:
                floor[gid] = (e, kind)
    return floor, parents


# A hold-only plant or ore (#3150) is placed in a hold the way the NPC
# catalogue places a person (scripts/dev/Build-CastTable.py, Cast.place): the
# location the reference carries, the location of the cell it stands in, the
# ground under it when it stands in a world's persistent cell, and last the
# nearest ground within HOLD_NEAREST cells that names a place.
HOLD_ONLY = 'hold-only '
# Every other ore seam is scanned in the same pass, so the seams a rule keeps
# out of a place can be turned to an ordinary ore (#7477).
SEAM = 'seam '
# And the scenery sacks (#9500), so each placed one can be given its
# container as its base.
SACK = 'scenery sack '
ORES = os.path.join(ROOT, 'game', 'data', 'ores.json')
CELL_UNITS = 4096.0
HOLD_NEAREST = 6
# The nine holds. Solstheim is a hold location in the records but not one of
# Skyrim's holds, so nothing grows only there.
NINE_HOLDS = HOLD_LOCATIONS[:9]
# Source tables used by the rare-seam rule (10b). The hold-only guard runs
# separately in the retrieval step, where all four tables are available.
SOURCE_TABLES = ('merchant-scarce-harvest.json', 'merchant-scarce-geodes.json', 'merchant-scarce-fishing.json',
                 'merchant-orchard.json')


def hold_only_rows(policy):
    """The policy's holdOnly resources checked against the plant and ore
    tables: {base gid: row}, and the rows. A row names its produce, and every
    base of game/data/harvests.json or game/data/ores.json that gives it is
    hold-only."""
    rules = policy.get('holdOnly') or {}
    harvests = json.load(open(os.path.join(ROOT, 'game', 'data', 'harvests.json'), encoding='utf-8'))['harvests']
    ores = json.load(open(os.path.join(ROOT, 'game', 'data', 'ores.json'), encoding='utf-8'))['ores']
    by_base, rows, seen = {}, [], set()
    for row in rules.get('resources', []):
        if row['produce'] in seen:
            raise SystemExit('STOP. the policy makes %s hold-only twice. Nothing was written.' % row['produce'])
        seen.add(row['produce'])
        if row['holdEdid'] not in NINE_HOLDS:
            raise SystemExit('STOP. the policy keeps %s to %s, which is not one of the nine holds. '
                             'Nothing was written.' % (row['name'], row['holdEdid']))
        table, field = (harvests, 'produce') if row['kind'] == 'plant' else (ores, 'ore') \
            if row['kind'] == 'ore' else (None, None)
        if table is None:
            raise SystemExit('STOP. the policy calls %s a %s; a hold-only resource is a plant or an ore. '
                             'Nothing was written.' % (row['name'], row['kind']))
        bases = sorted(b for b, r in table.items() if r[field] == row['produce'])
        names = {table[b]['name'] for b in bases}
        if not bases or names != {row['name']}:
            raise SystemExit('STOP. the policy keeps %s (%s) to its hold, and the %s table gives it from %s. '
                             'Nothing was written.' % (row['produce'], row['name'], row['kind'],
                                                       ', '.join(sorted(names)) or 'nothing'))
        for b in bases:
            if ref_key(b) in by_base:
                raise SystemExit('STOP. %s gives two hold-only resources. Nothing was written.' % b)
            by_base[ref_key(b)] = row
        rows.append(dict(row, bases=bases))
    per = collections.Counter(r['holdEdid'] for r in rows)
    if rows and any(not 2 <= per[h] <= 3 for h in NINE_HOLDS):
        raise SystemExit('STOP. each hold keeps 2 to 3 hold-only resources (Patrick, 22 Oct 2026, #3150), '
                         'and the policy gives %s. Nothing was written.'
                         % ', '.join('%s %d' % (h, per[h]) for h in NINE_HOLDS))
    return by_base, rows


def quest_sources():
    """Every placed reference a quest or trade table draws from, as gids."""
    out = set()
    for name in SOURCE_TABLES:
        path = os.path.join(ROOT, 'game', 'data', name)
        if os.path.isfile(path):
            for row in json.load(open(path, encoding='utf-8')).get('sources', []):
                out.add(ref_key(row['reference']))
    return out


# A seam a rule keeps out of a place (#7477). A hold-only ore outside its hold
# (10, #3150) and a rare seam outside its one place (#1380) used to be a seam
# nobody could work there: the hold-only one switched off, so the mine stood
# empty, and the rare one standing and answering "This place is shut." That
# is why Steamscorch Mine and Redbelly Mine had no ore at all, and Gloombound
# Mine 6 of its 22. Each such seam is now the same seam of an ordinary ore:
# Skyrim names its veins MineOre<ore><shape><ground> (MineOreQuicksilver02_
# CaveGWall, MineOreSilver02_CaveGWall), one mesh and one ground for every ore,
# so the vein with the other ore's name in place of its own is the same rock
# on the same wall. The ore is one of the seam's own rank, master taken as
# expert because every master ore is a rare one, and of those the one with
# the most standing seams in the same hold, so a hold keeps the ores its
# authors gave it. A seam with no such vein (the Solstheim gems, stalhrim,
# two of the heart stone shapes) is left as it was.
ORDINARY_RANKS = ('novice', 'advanced', 'expert')
QUESTS_TS = os.path.join(ROOT, 'game', 'gamemode', 'custom-quests.ts')


def js_object(text, name):
    """The object literal var name = {...}; in text, as a dict. It holds only
    strings, objects and bare or quoted keys, which is all custom-quests.ts
    writes there."""
    m = re.search(r'\bvar %s = (\{.*?\n  \});' % re.escape(name), text, re.S)
    if not m:
        raise SystemExit('STOP. %s has no var %s. Read it again and change js_object. Nothing was written.'
                         % (os.path.relpath(QUESTS_TS, ROOT), name))
    body = re.sub(r"'([^'\\]*)'", lambda x: json.dumps(x.group(1)), m.group(1))
    body = re.sub(r'([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:', r'\1"\2":', body)
    try:
        return json.loads(body)
    except ValueError as x:
        raise SystemExit('STOP. var %s in %s does not read as plain data (%s). Nothing was written.'
                         % (name, os.path.relpath(QUESTS_TS, ROOT), x))


def one_place_seams(text=None):
    """{ore name: the cell gids its one place is} for every rare seam
    (#1380), read from the gamemode's own RARE and RARE_PLACES in
    game/gamemode/custom-quests.ts, so the plugin and mineRare never
    disagree about where a rare seam is open."""
    if text is None:
        text = io.open(QUESTS_TS, encoding='utf-8').read()
    rare, places = js_object(text, 'RARE'), js_object(text, 'RARE_PLACES')
    out = {}
    for ore, kind in rare.items():
        place = places.get(kind) or {}
        cells = [place['cell']] if 'cell' in place else [(place.get('cells') or {}).get(ore)]
        cells = [c for c in cells if c]
        if not cells:
            raise SystemExit('STOP. the rare seam %s (%s) has no place in RARE_PLACES. Nothing was written.'
                             % (ore, kind))
        out[ore] = {ref_key(c) for c in cells}
    return out


def ore_word(name):
    """How Skyrim's vein editor ids spell an ore: Iron Ore is Iron, Heart Stone HeartStone."""
    return re.sub(r' Ore$', '', name).replace(' ', '')


def seam_counterparts(ores, detail):
    """{vein base gid: {ore name: the base gid of the same vein with that ore}}
    over game/data/ores.json's rows and their editor ids (its detail)."""
    by_edid = {}
    for desc, d in detail.items():
        by_edid[d['editorId']] = desc
    out = {}
    names = sorted({r['name'] for r in ores.values()})
    for desc, row in ores.items():
        edid = (detail.get(desc) or {}).get('editorId', '')
        own = 'MineOre' + ore_word(row['name'])
        if own not in edid:
            continue
        found = {}
        for name in names:
            if name == row['name']:
                continue
            other = by_edid.get(edid.replace(own, 'MineOre' + ore_word(name), 1))
            if other and other in ores and ores[other]['name'] == name:
                found[name] = ref_key(other)
        if found:
            out[ref_key(desc)] = found
    return out


def gem_counterparts(ores, detail):
    """{gem geode base gid: {gem name: the base gid of that gem's geode of
    the same shape}} over game/data/ores.json's rows and their editor ids
    (#4674). A geode's shape is what follows MineGem<gem> in its editor id:
    Dragonborn's DLC2MineGemRuby01 and Thornswood-Content.esp's
    ThornswoodMineGemGarnet01 are both shape 01. Two geodes of one gem and
    one shape stop the build, since either could be the one meant."""
    by_shape = {}
    for desc, row in sorted(ores.items()):
        edid = (detail.get(desc) or {}).get('editorId', '')
        word = 'MineGem' + ore_word(row['name'])
        at = edid.find(word)
        if at < 0:
            continue
        gems = by_shape.setdefault(edid[at + len(word):], {})
        if row['name'] in gems:
            raise SystemExit('STOP. two %s geodes have the shape %r (%s and %s). Nothing was written.'
                             % (row['name'], edid[at + len(word):], gems[row['name']][1], desc))
        gems[row['name']] = (ref_key(desc), desc)
    out = {}
    for gems in by_shape.values():
        for name, (g, _) in gems.items():
            others = {n: b for n, (b, _) in gems.items() if n != name}
            if others:
                out[g] = others
    return out


def unworked_gem_places(places, standing, counterparts, named):
    """{cell gid: gem name} for each gem whose one place (places, as
    one_place_seams gives them) is to take the other gems' geodes standing
    there (#4674): a gem with a geode in the ore table and none placed
    anywhere (standing {(hold, ore name): seams}). named is every ore name
    the ore table gives; a rare seam it does not give stops the build, since
    its place would hold nothing to work. Two such gems in one place stop it
    too, since either could be what a geode there becomes."""
    have = {n for others in counterparts.values() for n in others}
    out = {}
    for name in sorted(places):
        if name not in named:
            raise SystemExit('STOP. the rare seam %s has no vein in game/data/ores.json. Build the ore table '
                             '(scripts/dev/Build-OreTable.ps1) over the content plugin first. Nothing was '
                             'written.' % name)
        if name not in have or any(o == name and n > 0 for (_, o), n in standing.items()):
            continue
        for cell in sorted(places[name]):
            if cell in out:
                raise SystemExit('STOP. %s and %s are both gems with no geode of their own placed, and share '
                                 'the place %s. Nothing was written.' % (out[cell], name, cell))
            out[cell] = name
    return out


def seam_target(row, choices, ranks, standing, hold, closed):
    """The ordinary ore a closed seam becomes, as (ore name, base gid), or
    None. row is the seam's ores.json row, choices its counterparts, ranks
    {ore name: its rank}, standing {(hold, ore name): seams standing}, closed
    the ore names a rule keeps to a place, which are never a target."""
    rank = row['rank'] if row['rank'] in ORDINARY_RANKS else ORDINARY_RANKS[-1]
    best = None
    for name, base in choices.items():
        if name in closed or ranks.get(name) != rank:
            continue
        here = standing.get((hold, name), 0)
        everywhere = sum(n for (h, o), n in standing.items() if o == name)
        k = (-here, -everywhere, name)
        if best is None or k < best[0]:
            best = (k, name, base)
    return (best[1], best[2]) if best else None


# New seams in the caves and mines that have too few (#7477, step 10c).
# scripts/dev/Measure-NewSeams.js measures each one's place out of the load
# order's own plugins: a Bethesda seam's place on a kit piece, put on another
# placement of the same piece, held to the cell's navmesh. This plugin places
# them as its own records, in the seams' own ids, so a seam keeps its
# id (and the deposit the server keeps under it) from build to build.
NEW_SEAMS = os.path.join(ROOT, 'game', 'data', 'new-seams.json')
NEW_SEAM_IDS = ((0x800, 0xDFF), (0x100000, 0x1FFFFF))


def shape_bases(ores, detail):
    """{vein shape: {ore name: the base gid of that ore's vein of the shape}}.
    A shape is what follows MineOre<ore> in a vein's editor id."""
    out = {}
    for desc, row in ores.items():
        edid = (detail.get(desc) or {}).get('editorId', '')
        own = 'MineOre' + ore_word(row['name'])
        if edid.startswith(own):
            out.setdefault(edid[len(own):], {})[row['name']] = ref_key(desc)
    return out


def new_seam_ores(rows, hold_of, standing, by_shape, ranks, closed):
    """[(ore name, base gid)] for rows, in their order: each new seam gets an
    ordinary ore (not a rare one, not one a rule keeps to a place), shared
    out over its hold's seams in the proportions the hold's standing seams
    have them, so a hold keeps the ores its authors gave it. A hold with no
    ordinary seam standing shares them out as the whole load order has them.
    hold_of(row) is the row's hold, standing {(hold, ore name): seams}."""
    ordinary = sorted(n for n, r in ranks.items() if r in ORDINARY_RANKS and n not in closed)
    everywhere = collections.Counter()
    for (h, o), n in standing.items():
        if o in ordinary:
            everywhere[o] += n
    given = collections.defaultdict(collections.Counter)
    out = []
    for row in rows:
        hold = hold_of(row)
        have = by_shape.get(row['shape']) or {}
        weights = {o: standing.get((hold, o), 0) for o in ordinary if o in have}
        if not sum(weights.values()):
            weights = {o: everywhere[o] for o in ordinary if o in have}
        if not sum(weights.values()):
            weights = {o: 1 for o in ordinary if o in have}
        if not weights:
            raise SystemExit('STOP. no ordinary ore has the vein shape %r of new seam %d. Run '
                             'scripts/dev/Measure-NewSeams.js again. Nothing was written.'
                             % (row['shape'], row['id']))
        total, done = float(sum(weights.values())), sum(given[hold].values()) + 1
        name = max(sorted(weights), key=lambda o: weights[o] / total * done - given[hold][o])
        given[hold][name] += 1
        out.append((name, have[name]))
    return out


def js_fixed(v, n):
    """v to n decimals as scripts/dev/Measure-NewSeams.js writes a host's
    place (Number(v.toFixed(n))): the float's exact value, a half rounded away
    from zero. Python's round() sends a half to the even digit instead, so a
    host standing at exactly 408.125 (a float32 holds an eighth exactly) was
    408.13 in the table and 408.12 here, and a host that never moved stopped
    every content build as moved (#7477, new seam 2523, 30 Nov 2026)."""
    return float(decimal.Decimal(v).quantize(decimal.Decimal(1).scaleb(-n), rounding=decimal.ROUND_HALF_UP))


def new_seam_places(table, plugins, win, canon, blocked):
    """The new seams' rows, each held to the load order as it was measured:
    [(row, cell gid, host entry, template entry)]. A host that moved, a cell
    that went, or an id outside the seams' own stops the build, so the
    table is measured again rather than a seam set where no rock stands."""
    out, ids = [], set()
    for row in table.get('seams', []):
        what = 'new seam %s in %s' % (row.get('id'), row.get('cell'))
        if not id_in(row.get('id'), NEW_SEAM_IDS) or row['id'] in ids:
            raise SystemExit('STOP. %s has an id outside %s, or one used twice. Nothing was written.'
                             % (what, blocks_said(NEW_SEAM_IDS)))
        ids.add(row['id'])
        cg, hg, tg = ref_key(row['cell']), ref_key(row['host']), ref_key(row['from'])
        cell = win.get((b'CELL', cg))
        host = win.get((b'REFR', hg))
        template = win.get((b'REFR', tg))
        why = None
        if cell is None or cell.ctx[0] is not None:
            why = 'its cell is not an interior cell of the load order'
        elif plugins[cell.pi].name.lower() in blocked:
            why = 'its cell is won by %s, which this plugin does not copy' % plugins[cell.pi].name
        elif host is None or host.flags & (DELETED | DISABLED):
            why = 'its host %s is not standing' % row['host']
        elif template is None:
            why = 'the seam it was copied from, %s, is not in the load order' % row['from']
        else:
            src = plugins[host.pi]
            pairs = dict(subrecords(src.data(host)))
            d = pairs.get(b'DATA', b'')
            scale = struct.unpack('<f', pairs[b'XSCL'])[0] if b'XSCL' in pairs else 1.0
            at = list(struct.unpack('<6f', d[:24])) if len(d) >= 24 else None
            if host.ctx[1] is None or src.gid(host.ctx[1]) != cg:
                why = 'its host %s stands in another cell' % row['host']
            elif src.gid(struct.unpack('<I', pairs[b'NAME'])[0]) != ref_key(row['hostBase']):
                why = 'its host %s is no longer %s' % (row['host'], row['hostBase'])
            elif at is None or [js_fixed(v, 2) for v in at[:3]] + [js_fixed(v, 5) for v in at[3:]] \
                    + [js_fixed(scale, 4)] != [float(v) for v in row['hostAt']]:
                why = 'its host %s no longer stands where it was measured' % row['host']
        if why:
            raise SystemExit('STOP. %s: %s. Measure them again (scripts/dev/Measure-NewSeams.js --out '
                             'game/data/new-seams.json). Nothing was written.' % (what, why))
        out.append((row, cg, host, template))
    return out


# The Dwemer wreckage a Miner breaks scrap off (#8415, step 10e).
# scripts/dev/Measure-DwemerWreckage.js measures where each one goes: where a
# piece of Dwemer scrap lay on the floor of a Dwarven ruin's room (step 4
# switches that scrap off). This plugin places the wreckage there as its own
# record, in its own ids, the base being Thornswood-Content.esp's wreckage
# vein (scripts/mods/Add-ContentRecords.py, THE DWEMER WRECKAGE).
DWEMER_WRECKAGE = os.path.join(ROOT, 'game', 'data', 'dwemer-wreckage.json')
DWEMER_WRECKAGE_IDS = ((0xE00, 0xEFF), (0x200000, 0x2FFFFF))
DWEMER_WRECKAGE_BASE = ('thornswood-content.esp', 0x018034)


def wreckage_places(table, plugins, win, blocked):
    """The wreckage rows, each held to the load order as it was measured:
    [(row, cell gid, scrap entry)]. A scrap piece that moved or went, a cell
    that went, or an id outside the wreckage's own range stops the build, so
    the table is measured again rather than wreckage set where no scrap lay."""
    out, ids = [], set()
    for row in table.get('wreckage', []):
        what = 'Dwemer wreckage %s in %s' % (row.get('id'), row.get('cell'))
        if not id_in(row.get('id'), DWEMER_WRECKAGE_IDS) or row['id'] in ids:
            raise SystemExit('STOP. %s has an id outside %s, or one used twice. Nothing was written.'
                             % (what, blocks_said(DWEMER_WRECKAGE_IDS)))
        ids.add(row['id'])
        cg, sg = ref_key(row['cell']), ref_key(row['from'])
        cell = win.get((b'CELL', cg))
        scrap = win.get((b'REFR', sg))
        why = None
        if cell is None or cell.ctx[0] is not None:
            why = 'its cell is not an interior cell of the load order'
        elif plugins[cell.pi].name.lower() in blocked:
            why = 'its cell is won by %s, which this plugin does not copy' % plugins[cell.pi].name
        elif scrap is None or scrap.flags & DELETED:
            why = 'the scrap it stands in place of, %s, is not in the load order' % row['from']
        else:
            src = plugins[scrap.pi]
            pairs = dict(subrecords(src.data(scrap)))
            d = pairs.get(b'DATA', b'')
            at = list(struct.unpack('<3f', d[:12])) if len(d) >= 24 else None
            if scrap.ctx[1] is None or src.gid(scrap.ctx[1]) != cg:
                why = 'its scrap %s lies in another cell' % row['from']
            elif src.gid(struct.unpack('<I', pairs[b'NAME'])[0]) != ref_key(row['fromBase']):
                why = 'its scrap %s is no longer %s' % (row['from'], row['fromBase'])
            elif at is None or [js_fixed(v, 2) for v in at] != [float(v) for v in row['fromAt']]:
                why = 'its scrap %s no longer lies where it was measured' % row['from']
        if why:
            raise SystemExit('STOP. %s: %s. Measure it again (scripts/dev/Measure-DwemerWreckage.js, or '
                             'List-GameData -Lister DwemerWreckage on the box). Nothing was written.' % (what, why))
        out.append((row, cg, scrap))
    return out


def ref_holds(plugins, win, planned=None, rooms=None):
    """A function giving the hold location's editor id a placed reference
    stands in, or None. planned is {location: its new parent} and rooms
    {cell gid: its new location gid}, the policy's place holds, read in place
    of the records' own (#2551)."""
    ground, named = {}, {}
    for (tag, g), e in win.items():
        if tag != b'CELL' or e.ctx[0] is None or e.ctx[3]:
            continue
        pairs = dict(subrecords(plugins[e.pi].data(e)))
        if len(pairs.get(b'XCLC', b'')) < 8:
            continue
        square = (plugins[e.pi].gid(e.ctx[0]),) + struct.unpack_from('<ii', pairs[b'XCLC'], 0)
        ground[square] = g
        h = hold_of(plugins, win, form_field(plugins, e, b'XLCN'), planned)
        if h:
            named[square] = h

    def cell_hold(cg):
        if cg in (rooms or {}):
            return hold_of(plugins, win, rooms[cg], planned)
        ce = win.get((b'CELL', cg))
        return hold_of(plugins, win, form_field(plugins, ce, b'XLCN'), planned) if ce is not None else None

    def nearest(world, gx, gy):
        for r in range(1, HOLD_NEAREST + 1):
            best = None
            for dx in range(-r, r + 1):
                for dy in range(-r, r + 1):
                    if max(abs(dx), abs(dy)) != r:
                        continue
                    h = named.get((world, gx + dx, gy + dy))
                    if h and (best is None or (dx * dx + dy * dy, h) < best):
                        best = (dx * dx + dy * dy, h)
            if best:
                return best[1]
        return None

    def place(e):
        src = plugins[e.pi]
        h = hold_of(plugins, win, form_field(plugins, e, b'XLCN'), planned)
        if h:
            return h
        cg = src.gid(e.ctx[1])
        h = cell_hold(cg)
        if h:
            return h
        ce = win.get((b'CELL', cg))
        if ce is None or ce.ctx[0] is None:
            return None
        d = dict(subrecords(src.data(e))).get(b'DATA', b'')
        if len(d) < 8:
            return None
        x, y = struct.unpack_from('<ff', d, 0)
        world, gx, gy = plugins[ce.pi].gid(ce.ctx[0]), int(x // CELL_UNITS), int(y // CELL_UNITS)
        if ce.ctx[3]:
            h = cell_hold(ground.get((world, gx, gy)))
            if h:
                return h
        return nearest(world, gx, gy)

    return place


def racial_starting_spells(races, wins, plugins):
    removed = {}
    for race in races:
        source = plugins[race.pi]
        dropped = set()
        for tag, value in subrecords(source.data(race)):
            if tag != b'SPLO':
                continue
            spell = source.gid(struct.unpack('<I', value)[0])
            record = wins.get((b'SPEL', spell))
            spell_data = dict(subrecords(plugins[record.pi].data(record))).get(b'SPIT') if record else None
            if not spell_data or len(spell_data) < 12:
                raise SystemExit(f'STOP. Playable race {race.fid:x} has an unreadable starting spell {spell}.')
            if struct.unpack_from('<I', spell_data, 8)[0] != PASSIVE_SPELL:
                dropped.add(spell)
        removed[source.gid(race.fid)] = dropped
    return removed


def drop_starting_spells(pairs, source, removed):
    kept = [(tag, value) for tag, value in pairs if tag != b'SPLO' or
            source.gid(struct.unpack('<I', value)[0]) not in removed]
    count = sum(tag == b'SPLO' for tag, _ in kept)
    return [(tag, struct.pack('<I', count) if tag == b'SPCT' else value) for tag, value in kept]


def summon_effects(plugins, win):
    """Every winning magic effect that summons a creature in the caster's own
    game (#9538), sorted by its id: [entry]. That is a SummonCreature effect
    that names its creature. One that names none makes nothing by its
    archetype (#9871: Dawnguard's werewolf howl, whose script places its
    wolves), so it is not one."""
    out = []
    for (tag, g), e in sorted(win.items(), key=lambda kv: (kv[0][0], kv[0][1])):
        if tag != b'MGEF' or e.flags & DELETED:
            continue
        data = dict(subrecords(plugins[e.pi].data(e))).get(b'DATA', b'')
        if len(data) >= MGEF_ARCHETYPE + 4 and struct.unpack_from('<I', data, MGEF_ARCHETYPE)[0] == SUMMON_CREATURE \
                and struct.unpack_from('<I', data, MGEF_ASSOCIATED)[0]:
            out.append(e)
    return out


def summon_override(plugins, entry, rn, strings):
    """The effect's winning record with its archetype Script, every other
    field as it was, its creature included."""
    src = plugins[entry.pi]
    what = 'MGEF %x:%s' % (entry.fid & 0xFFFFFF, src.name)
    pairs = []
    for t, b in subrecords(src.data(entry)):
        if t == b'DATA':
            if len(b) != MGEF_DATA_SIZE or struct.unpack_from('<I', b, MGEF_ARCHETYPE)[0] != SUMMON_CREATURE \
                    or not struct.unpack_from('<I', b, MGEF_ASSOCIATED)[0]:
                raise SystemExit('STOP. %s is not a summon of a creature. Nothing was written.' % what)
            b = bytearray(b)
            struct.pack_into('<I', b, MGEF_ARCHETYPE, SCRIPT_EFFECT)
            b = bytes(b)
        pairs.append((t, b))
    return (rn.one(src, entry.fid, what), entry.flags & ~COMPRESSED,
            pack_subrecords(copy_record(src, entry, rn, strings, what, pairs)), entry)


def slows_by_script(pairs):
    return SLOW_SCRIPT in dict(pairs).get(b'VMAD', b'')


def frost_slow_effects(plugins, win):
    """Every winning magic effect that slows as frost does (#10536), sorted by
    its id: [entry]. Those are the ones with Odin's slow script, and Skyrim's
    and Dawnguard's own value effects."""
    out, seen = [], set()
    for (tag, g), e in sorted(win.items(), key=lambda kv: (kv[0][0], kv[0][1])):
        if tag != b'MGEF' or e.flags & DELETED:
            continue
        if g in VALUE_FROST_SLOWS or slows_by_script(subrecords(plugins[e.pi].data(e))):
            out.append(e)
            seen.add(g)
    missing = sorted(({FROST_SLOW_MODEL} | set(VALUE_FROST_SLOWS)) - seen)
    if missing:
        raise SystemExit('STOP. The frost slow %x:%s is gone. Nothing was written.' % (missing[0][1], missing[0][0]))
    return out


def frost_slow_override(plugins, win, entry, rn, strings):
    """The effect's winning record slowing by FROST_SLOW: its script's number
    changed, or, for a value effect, the script given to it, with the script's
    conditions after its own: all of them must hold (#10620: Dawnguard's own
    leaves dragons alone). It ends an earlier slow as it lands, by their
    keyword."""
    src = plugins[entry.pi]
    what = 'MGEF %x:%s' % (entry.fid & 0xFFFFFF, src.name)
    pairs = list(subrecords(src.data(entry)))
    if MAGIC_SLOW not in [src.gid(v) for t, b in pairs if t == b'KWDA' for v, in struct.iter_unpack('<I', b)]:
        raise SystemExit('STOP. %s has no MagicSlow keyword to end an earlier slow by. Nothing was written.' % what)
    lent = []
    if not slows_by_script(pairs):
        d = dict(pairs)
        data = d.get(b'DATA', b'')
        differs = []
        name = d.get(b'EDID', b'').rstrip(b'\0')
        if name != VALUE_FROST_SLOWS.get(src.gid(entry.fid)):
            differs.append('its editor id is %s' % name.decode('latin-1'))
        if b'VMAD' in d:
            differs.append('it has a script')
        if len(data) != MGEF_DATA_SIZE:
            differs.append('its DATA is %d bytes' % len(data))
        else:
            archetype = struct.unpack_from('<I', data, MGEF_ARCHETYPE)[0]
            value = struct.unpack_from('<i', data, MGEF_ACTOR_VALUE)[0]
            if archetype not in VALUE_ARCHETYPES:
                differs.append('its archetype is %d' % archetype)
            if value != SPEED_MULT:
                differs.append('it changes actor value %d' % value)
        own = [b for t, b in pairs if t == b'CTDA']
        if own and own[-1][0] & CTDA_OR:
            differs.append('its last condition is joined to the next by OR')
        if differs:
            raise SystemExit('STOP. %s is not the frost slow that was read: %s. Nothing was written.'
                             % (what, ', '.join(differs)))
        data = bytearray(data)
        struct.pack_into('<Ii', data, MGEF_ARCHETYPE, SCRIPT_EFFECT, -1)
        pairs = [(t, bytes(data) if t == b'DATA' else b) for t, b in pairs]
        model = win[(b'MGEF', FROST_SLOW_MODEL)]
        lent = [(t, b) for t, b in copy_record(plugins[model.pi], model, rn, strings, what)
                if t in (b'VMAD', b'CTDA', b'CIS1', b'CIS2')]
    pairs = copy_record(src, entry, rn, strings, what, pairs)
    if lent:
        after = [t for t, _ in pairs].index(b'EDID') + 1
        pairs = pairs[:after] + [p for p in lent if p[0] == b'VMAD'] + pairs[after:] + \
            [p for p in lent if p[0] != b'VMAD']
    out = []
    for t, b in pairs:
        if t == b'DATA':
            b = struct.pack('<I', struct.unpack_from('<I', b, MGEF_FLAGS)[0] | DISPEL_EFFECTS) + b[4:]
        if t == b'VMAD':
            at = b.find(SLOW_PROPERTY) + len(SLOW_PROPERTY) + 1
            if b.count(SLOW_PROPERTY) != 1 or struct.unpack_from('<f', b, at)[0] >= 0:
                raise SystemExit('STOP. %s does not say once by how much it slows. Nothing was written.' % what)
            b = b[:at] + struct.pack('<f', FROST_SLOW) + b[at + 4:]
        out.append((t, b))
    return rn.one(src, entry.fid, what), entry.flags & ~COMPRESSED, pack_subrecords(out), entry


def game_cost(effects):
    """What the game charges for a spell without the Manual Cost flag, from
    its effects' [(base cost, magnitude, seconds)]. Each effect is rounded
    down by itself: Bound Sword's two of 46.9 make the 92 in its record."""
    return sum(int(base * (max(magnitude, 1.0) * (seconds or 10) / 10.0) ** 1.1) for base, magnitude, seconds in effects)


def effect_text(src, fields, strings):
    """A magic effect's own words, from the plugin or its string tables."""
    raw = fields.get(b'DNAM', b'')
    if src.localised and len(raw) == 4:
        sid = struct.unpack('<I', raw)[0]
        raw = b''.join(strings(src, kind).get(sid) or b'' for kind in ('strings', 'dlstrings', 'ilstrings')) if sid else b''
    return raw


def learned_spells(plugins, win, spells, strings):
    """Every spell a tome teaches that item 16 changes, sorted by its id:
    [{entry, pairs (its own fields, changed), cost, was, lasts}], lasts being
    the seconds each lengthened effect had."""
    taught = set()
    for (tag, _), e in win.items():
        if tag != b'BOOK' or e.flags & DELETED:
            continue
        data = dict(subrecords(plugins[e.pi].data(e))).get(b'DATA', b'')
        if len(data) >= 8 and data[0] & BOOK_TEACHES_SPELL:
            taught.add(plugins[e.pi].gid(struct.unpack_from('<I', data, 4)[0]))
    out = []
    for gid in sorted(taught):
        e = spells.get((b'SPEL', gid))
        if e is None or e.flags & DELETED:
            continue
        src = plugins[e.pi]
        what = 'SPEL %x:%s' % (e.fid & 0xFFFFFF, src.name)
        pairs = subrecords(src.data(e))
        at = [i for i, (t, _) in enumerate(pairs) if t == b'SPIT']
        if len(at) != 1 or len(pairs[at[0]][1]) != 36:
            raise SystemExit('STOP. %s has unexpected spell data. Nothing was written.' % what)
        spit = bytearray(pairs[at[0]][1])
        cost, flags = struct.unpack_from('<II', spit, 0)
        priced, level, short, says, effect = [], 0, [], False, None
        for i, (t, b) in enumerate(pairs):
            if t == b'EFID':
                effect = win.get((b'MGEF', src.gid(struct.unpack('<I', b)[0])))
                continue
            if t != b'EFIT' or effect is None:
                continue
            fields = dict(subrecords(plugins[effect.pi].data(effect)))
            data = fields.get(b'DATA', b'')
            if len(b) != 12 or len(data) < MGEF_ARCHETYPE + 4:
                raise SystemExit('STOP. %s has an effect this cannot read. Nothing was written.' % what)
            magnitude, area, seconds = struct.unpack('<fII', b)
            priced.append((struct.unpack_from('<f', data, MGEF_BASE_COST)[0], magnitude, seconds))
            level = max(level, struct.unpack_from('<I', data, MGEF_SKILL_LEVEL)[0])
            kind, named = (struct.unpack_from('<I', data, o)[0] for o in (MGEF_ARCHETYPE, MGEF_ASSOCIATED))
            summons = kind == SUMMON_CREATURE or (
                kind == SCRIPT_EFFECT and named and (b'NPC_', plugins[effect.pi].gid(named)) in win)
            if (summons or kind in (BOUND_WEAPON, REANIMATE)) and 0 < seconds < SUMMON_SECONDS:
                short.append((i, magnitude, area, seconds))
                says = says or b'<dur>' in effect_text(plugins[effect.pi], fields, strings)
            effect = None
        lasts = []
        for i, magnitude, area, seconds in short if says else ():
            pairs[i] = (b'EFIT', struct.pack('<fII', magnitude, area, SUMMON_SECONDS))
            lasts.append(seconds)
        was = cost if flags & SPELL_MANUAL_COST else game_cost(priced)
        perk = struct.unpack_from('<I', spit, 32)[0]
        perk = spells.get((b'PERK', src.gid(perk))) if perk else None
        named = SCHOOL_PERK.search(edid_of(plugins, perk)) if perk else None
        novice = named.group(1).lower() == 'novice' if named else level == 0
        now = min(was, NOVICE_COST) if novice else was
        if not lasts and now == was:
            continue
        struct.pack_into('<II', spit, 0, now, flags | SPELL_MANUAL_COST)
        pairs[at[0]] = (b'SPIT', bytes(spit))
        out.append({'entry': e, 'pairs': pairs, 'cost': now, 'was': was, 'lasts': lasts})
    return out


def learned_spell_override(plugins, row, rn, strings):
    """The spell's winning record with item 16's lengths and price, every
    other field as it was."""
    entry = row['entry']
    src = plugins[entry.pi]
    what = 'SPEL %x:%s' % (entry.fid & 0xFFFFFF, src.name)
    return (rn.one(src, entry.fid, what), entry.flags & ~COMPRESSED,
            pack_subrecords(copy_record(src, entry, rn, strings, what, row['pairs'])), entry)


def riekling_ability_override(plugins, wins, rn, strings):
    entry = wins.get((b'SPEL', RIEKLING_ABILITY))
    if entry is None or entry.flags & DELETED:
        raise SystemExit('STOP. Playable Rieklings has no passive ability to update.')
    src = plugins[entry.pi]
    raw = list(subrecords(src.data(entry)))
    if dict(raw).get(b'EDID') != b'1abRiekling\x00':
        raise SystemExit('STOP. The Riekling passive ability has changed identity.')
    speed = [i + 1 for i, (tag, value) in enumerate(raw[:-1]) if tag == b'EFID' and
             src.gid(struct.unpack('<I', value)[0]) == RIEKLING_SPEED_EFFECT]
    if len(speed) != 1 or raw[speed[0]][0] != b'EFIT' or len(raw[speed[0]][1]) != 12:
        raise SystemExit('STOP. The Riekling passive ability no longer names exactly one speed effect.')
    index = speed[0]
    raw[index] = (b'EFIT', struct.pack('<f', RIEKLING_PASSIVE_SPEED) + raw[index][1][4:])
    pairs = copy_record(src, entry, rn, strings, 'Riekling Abilities', raw)
    return rn.one(src, entry.fid, 'Riekling Abilities'), entry.flags & ~COMPRESSED, pack_subrecords(pairs), entry


def color_overrides(variants, race_spells, rieklings, plugins, rn, strings):
    races, eyes = variants
    hair = [rn.gid((character_colors.CONTENT, fid)) for fid, *_ in character_colors.HAIR_COLORS]
    scales = [(rn.gid((character_colors.CONTENT, fid)), character_colors.SCALE_PRESET_START + i,
               character_colors.SCALE_STRENGTH) for i, (fid, *_) in enumerate(character_colors.SCALE_COLORS)]
    for entry, argonian in races + [(race, False) for race in rieklings]:
        src = plugins[entry.pi]
        what = '%s RACE 0x%08X' % (src.name, entry.fid)
        raw = drop_starting_spells(subrecords(src.data(entry)), src, race_spells[src.gid(entry.fid)])
        pairs = copy_record(src, entry, rn, strings, what, raw)
        if entry not in rieklings:
            try:
                pairs = character_colors.add_palette(pairs, hair, scales if argonian else [])
            except ValueError as error:
                raise SystemExit(f'STOP. {what}: {error}. Nothing was written.') from error
        yield entry.tag, (rn.one(src, entry.fid, what), entry.flags & ~COMPRESSED, pack_subrecords(pairs), entry)
    for entry in eyes:
        src = plugins[entry.pi]
        if rn.masters is None:
            # The restored flags can match Skyrim exactly. Require the mod
            # whose winning record disabled them even if its IDs are all Skyrim's.
            rn.named.add(src.name.lower())
            rn.named.update(name.lower() for name in src.masters)
        what = '%s HDPT 0x%08X' % (src.name, entry.fid)
        pairs = character_colors.make_eye_playable(copy_record(src, entry, rn, strings, what))
        flags = entry.flags & ~(COMPRESSED | character_colors.NON_PLAYABLE)
        yield entry.tag, (rn.one(src, entry.fid, what), flags, pack_subrecords(pairs), entry)


def color_variants(plugins, policy):
    winning = winners(plugins, {b'RACE', b'HDPT', b'FLST', b'TXST', b'CLFM'})
    try:
        races, eyes = character_colors.variants(plugins, winning, subrecords)
    except ValueError as error:
        raise SystemExit(f'STOP. Character creation colors: {error}. Nothing was written.') from error
    denied = {row['plugin'].lower() for row in policy.get('notCopiedFrom', [])}
    for entry in [e for e, _ in races] + eyes:
        if plugins[entry.pi].name.lower() in denied:
            raise SystemExit(f'STOP. A character color needs a record from {plugins[entry.pi].name}, '
                             'which the build does not copy. Nothing was written.')
    return races, eyes


def throne_sources(plugins, win):
    """The winning record of each of THRONES that still carries the camera
    keyword: [(entry, edid)]. One no plugin carries any more is a STOP, and
    one whose winner has already dropped the keyword needs nothing here."""
    out = []
    for key, edid in THRONES:
        entry = win.get((b'FURN', key))
        if entry is None or entry.flags & DELETED:
            raise SystemExit('STOP. The throne %s is no longer in the load order. Nothing was written.' % edid)
        src = plugins[entry.pi]
        fields = dict(subrecords(src.data(entry)))
        if fields.get(b'EDID') != edid.encode('ascii') + b'\0':
            raise SystemExit('STOP. %x:%s is not the throne %s. Nothing was written.' % (key[1], key[0], edid))
        keywords = fields.get(b'KWDA', b'')
        if any(src.gid(fid) == FURNITURE_FORCE_3RD_PERSON
               for fid in struct.unpack('<%dI' % (len(keywords) // 4), keywords)):
            out.append((entry, edid))
    return out


def zone_owner(plugins, win, zone):
    """The owner an encounter zone names, or None. zone is its id or None."""
    e = win.get((b'ECZN', zone)) if zone is not None else None
    if e is None or e.flags & DELETED:
        return None
    src = plugins[e.pi]
    data = dict(subrecords(src.data(e))).get(b'DATA', b'')
    fid = struct.unpack_from('<I', data)[0] if len(data) >= 4 else 0
    return src.gid(fid) if fid else None


def cell_owner(plugins, win, e):
    """Who Skyrim says owns the cell e (#9515), the way its own code asks
    (TESObjectCELL::GetOwner, Address Library id 18982 in 1.6.1170): the
    cell's own owner, else its encounter zone's, and a cell outdoors with no
    zone of its own has its world's."""
    owner = form_field(plugins, e, b'XOWN')
    if owner is not None:
        return owner
    zone = form_field(plugins, e, b'XEZN')
    if zone is None and e.ctx[0] is not None:
        world = win.get((b'WRLD', plugins[e.pi].gid(e.ctx[0])))
        zone = form_field(plugins, world, b'XEZN') if world is not None else None
    return zone_owner(plugins, win, zone)


def private_cells(plugins, win):
    """[(cell, its winning record)] for every cell a visitor would be a
    trespasser in (#9515): it has an owner and is not a public area."""
    out = []
    for (tag, g), e in win.items():
        if tag != b'CELL' or e.flags & DELETED:
            continue
        data = dict(subrecords(plugins[e.pi].data(e))).get(b'DATA', b'')
        if data[:1] and data[0] & CELL_PUBLIC:
            continue
        if cell_owner(plugins, win, e) is not None:
            out.append((g, e))
    return sorted(out, key=lambda x: x[0])


def made_public(pairs):
    """A cell's fields with its Public Area flag set, and nothing else
    changed (#9515). A cell that carries no flags has none set, so it is
    given the one, after its names, where the format has them."""
    if any(t == b'DATA' and b for t, b in pairs):
        return [(t, bytes([b[0] | CELL_PUBLIC]) + b[1:] if t == b'DATA' and b else b) for t, b in pairs]
    pairs = [(t, b) for t, b in pairs if t != b'DATA']
    at = sum(1 for t, _ in pairs if t in (b'EDID', b'FULL'))
    return pairs[:at] + [(b'DATA', struct.pack('<H', CELL_PUBLIC))] + pairs[at:]


def has_words(raw):
    """Whether a line's subtitle has a letter in it (#9995). A growl's or a
    grunt's is a blank."""
    try:
        text = raw.decode('utf-8')
    except UnicodeDecodeError:
        text = raw.decode('cp1252', 'replace')
    return any(c.isalpha() for c in text)


def line_speaks(plugins, talk, e, strings):
    """Whether the spoken line e (an INFO) has words, its own or those of
    the line it shares its response with (DNAM)."""
    seen = set()
    while e is not None and not e.flags & DELETED and (e.pi, e.fid) not in seen:
        seen.add((e.pi, e.fid))
        src = plugins[e.pi]
        pairs = subrecords(src.data(e))
        for t, b in pairs:
            if t != b'NAM1':
                continue
            if src.localised:
                sid = struct.unpack('<I', b)[0]
                text = strings(src, 'ilstrings').get(sid) if sid else b''
                if text is None:
                    raise SystemExit('STOP. %s INFO 0x%08X names string %d, which %s does not have. '
                                     'Nothing was written.' % (src.name, e.fid, sid, src.name))
            else:
                text = b.rstrip(b'\x00')
            if has_words(text):
                return True
        shared = dict(pairs).get(b'DNAM')
        e = talk.get((b'INFO', src.gid(struct.unpack('<I', shared)[0]))) if shared and any(shared) else None
    return False


def can_start(plugins, e):
    """Whether the game or a Story Manager event can start the quest e."""
    if e.flags & DELETED:
        return False
    pairs = subrecords(plugins[e.pi].data(e))
    if any(pairs[i + 1:i + 2] == [(b'CTDA', NEVER_TRUE)] for i, (t, _) in enumerate(pairs) if t == b'NEXT'):
        event = False
    else:
        event = any(t == b'ENAM' for t, _ in pairs)
    flags = dict(pairs).get(b'DNAM', b'\0\0')
    return event or bool(struct.unpack_from('<H', flags, 0)[0] & START_GAME_ENABLED)


def spoken_topics(plugins, win, strings, quests):
    """{quest: {topic: (its winning record, has lines with words, has lines
    without)}} for every topic of quests that has a line (#9995)."""
    talk = winners(plugins, {b'DIAL', b'INFO'})
    owners = {}
    for (tag, g), e in talk.items():
        if tag == b'DIAL' and not e.flags & DELETED:
            owner = form_field(plugins, e, b'QNAM')
            if owner in quests:
                owners[g] = owner
    kinds = collections.defaultdict(set)
    for (tag, g), e in talk.items():
        if tag != b'INFO' or e.flags & DELETED or not e.ctx:
            continue
        topic = plugins[e.pi].gid(e.ctx)
        if topic in owners:
            kinds[topic].add(line_speaks(plugins, talk, e, strings))
    out = collections.defaultdict(dict)
    for topic, found in kinds.items():
        out[owners[topic]][topic] = (talk[(b'DIAL', topic)], True in found, False in found)
    return out


def speaking_quests(plugins, win, strings):
    """{quest: its topics, as spoken_topics gives them} for every quest that
    can start and owns a line with words (#9995)."""
    running = {g for (tag, g), e in win.items() if tag == b'QUST' and can_start(plugins, e)}
    return {q: topics for q, topics in spoken_topics(plugins, win, strings, running).items()
            if any(words for _, words, _ in topics.values())}


def silent_topic(plugins, e, rn, strings):
    """The topic e with only its quest changed, to SILENT_QUEST (#9995)."""
    src = plugins[e.pi]
    what = '%s DIAL 0x%08X' % (src.name, e.fid)
    pairs = [(t, struct.pack('<I', rn.gid(SILENT_QUEST)) if t == b'QNAM' else b)
             for t, b in copy_record(src, e, rn, strings, what)]
    return rn.one(src, e.fid, what), e.flags & ~COMPRESSED, pack_subrecords(pairs), e


def scenery_sack_bases(plugins, win):
    """{static: container} for SCENERY_SACKS (#9500, #9650), each read from
    its winning record. A static or container no plugin carries any more, one
    whose EDID is not the one measured, or one that draws another mesh than
    the one measured, is a STOP: the sack would not look like the static it
    takes the place of."""
    out = {}
    for stat, stat_edid, stat_model, cont, cont_edid, cont_model in SCENERY_SACKS:
        for tag, key, edid, model in ((b'STAT', stat, stat_edid, stat_model), (b'CONT', cont, cont_edid, cont_model)):
            entry = win.get((tag, key))
            if entry is None or entry.flags & DELETED:
                raise SystemExit('STOP. The sack %s (%x:%s) is no longer in the load order. Nothing was written.'
                                 % (edid, key[1], key[0]))
            fields = dict(subrecords(plugins[entry.pi].data(entry)))
            if fields.get(b'EDID') != edid.encode('ascii') + b'\0':
                raise SystemExit('STOP. %x:%s is not the sack %s. Nothing was written.' % (key[1], key[0], edid))
            drawn = fields.get(b'MODL', b'').rstrip(b'\0').decode('latin-1')
            if drawn.lower() != model.lower():
                raise SystemExit('STOP. The sack %s draws %s, not the %s it was measured with. '
                                 'Nothing was written.' % (edid, drawn or 'nothing', model))
        out[stat] = cont
    return out


def scenery_sack_override(plugins, e, cont, rn, strings):
    """A scenery sack's placement (#9500): the winning record exactly, every
    form id in this plugin's numbering, with the container as its base."""
    src = plugins[e.pi]
    what = '%s REFR 0x%08X' % (src.name, e.fid)
    return (rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
            pack_subrecords(picked_spot(src, e, cont, rn, strings, what)), e)


def throne_override(plugins, entry, edid, rn, strings):
    """The throne's winning record with FurnitureForce3rdPerson taken out of
    its keywords, every other field as it was. A throne left with no keyword
    (Solitude's had only that one) carries no keyword fields, as Bethesda
    writes a record with none."""
    src = plugins[entry.pi]
    pairs = subrecords(src.data(entry))
    fields = dict(pairs)
    count = fields.get(b'KSIZ', b'')
    keywords = fields.get(b'KWDA', b'')
    if len(count) != 4 or len(keywords) != 4 * struct.unpack('<I', count)[0]:
        raise SystemExit('STOP. The throne %s has unexpected keyword fields. Nothing was written.' % edid)
    ids = struct.unpack('<%dI' % (len(keywords) // 4), keywords)
    kept = [fid for fid in ids if src.gid(fid) != FURNITURE_FORCE_3RD_PERSON]
    if len(ids) - len(kept) != 1:
        raise SystemExit('STOP. The throne %s must have one furniture camera keyword. Nothing was written.' % edid)
    if kept:
        changed = {b'KSIZ': struct.pack('<I', len(kept)), b'KWDA': struct.pack('<%dI' % len(kept), *kept)}
        edited = [(tag, changed.get(tag, body)) for tag, body in pairs]
    else:
        edited = [(tag, body) for tag, body in pairs if tag not in (b'KSIZ', b'KWDA')]
    what = '%s %x:%s' % (edid, entry.fid & 0xFFFFFF, src.name)
    return (rn.one(src, entry.fid, what), entry.flags & ~COMPRESSED,
            pack_subrecords(copy_record(src, entry, rn, strings, what, edited)), entry)


def child_bed_sources(plugins, win):
    """Every winning FURN whose EDID names BedChild, with the winning FURN
    whose EDID is the same without "Child": [(child entry, adult entry,
    child edid)]. A child bed with no adult bed of that name, or one whose
    model is not its adult bed's, is a STOP: what it would become is not
    known."""
    beds = {}
    for (tag, key), entry in win.items():
        if tag != b'FURN' or entry.flags & DELETED:
            continue
        edid = dict(subrecords(plugins[entry.pi].data(entry))).get(b'EDID', b'').rstrip(b'\0')
        beds[edid] = entry
    out = []
    for edid in sorted(beds):
        if CHILD_BED_WORD not in edid:
            continue
        child = beds[edid]
        adult_edid = edid.replace(CHILD_BED_WORD, b'Bed')
        adult = beds.get(adult_edid)
        name = edid.decode('ascii', 'replace')
        if adult is None:
            raise SystemExit('STOP. The child bed %s has no adult bed %s. Nothing was written.'
                             % (name, adult_edid.decode('ascii', 'replace')))
        child_model = dict(subrecords(plugins[child.pi].data(child))).get(b'MODL')
        adult_model = dict(subrecords(plugins[adult.pi].data(adult))).get(b'MODL')
        if not child_model or child_model.lower() != (adult_model or b'').lower():
            raise SystemExit('STOP. The child bed %s does not draw its adult bed\'s model. Nothing was written.'
                             % name)
        out.append((child, adult, name))
    return out


def child_bed_override(plugins, child, adult, edid, rn, strings):
    """The child bed's record id carrying its adult bed: every field the
    adult bed's but the EDID, and the adult bed's record flags, so no child
    flag is left on it."""
    src = plugins[adult.pi]
    pairs = [(tag, edid.encode('ascii') + b'\0' if tag == b'EDID' else body)
             for tag, body in subrecords(src.data(adult))]
    what = '%s %x:%s' % (edid, child.fid & 0xFFFFFF, plugins[child.pi].name)
    return (rn.one(plugins[child.pi], child.fid, what), adult.flags & ~COMPRESSED & ~CHILD_BED_FLAG,
            pack_subrecords(copy_record(src, adult, rn, strings, what, pairs)), child)


def ysgramor_entrance_source(plugins, win):
    """The gate C06 disables after its open animation. C06 is stopped here."""
    gate = win.get((b'REFR', YSGRAMOR_ENTRANCE_GATE))
    if gate:
        source = plugins[gate.pi]
        world, cell, child, _, _ = gate.ctx
        payload = source.data(gate)
        if (source.name.lower() == 'skyrim.esm' and gate.flags & ~COMPRESSED == 0x40000400 and
                world is None and cell and source.gid(cell) == YSGRAMOR_TOMB and child == 8 and
                hashlib.sha256(payload).hexdigest() ==
                '013059305df2fdf66b1d04f2bdb3a926519172fa0554276c2766e873f0ac1355'):
            return gate
    raise SystemExit('STOP. Ysgramor’s first chamber gate has changed. Nothing was written.')


def ysgramor_entrance_data(source, gate, base):
    position = dict(subrecords(source.data(gate)))[b'DATA']
    return pack_subrecords([(b'NAME', struct.pack('<I', base)), (b'DATA', position)])


def protected_authored_corpses(plugins, win, catalogue, policy, stopped_quests):
    """Keep bodies which still have a gameplay dependency."""
    corpses = {ref_key(row['ref']) for row in catalogue['npcs']
               if row['reason'] == 'Authored corpse, not a living encounter'}
    action = policy['corpses']['action']
    if action == 'remove-all':
        return set()
    if action == 'keep':
        return corpses
    if action != 'remove-scenery':
        raise ValueError('Unknown policy for authored corpses: ' + action)

    protected = set()
    for (tag, key), entry in win.items():
        if entry.flags & DELETED or tag not in (b'ACHR', b'REFR', b'QUST', b'ACTI', b'DOOR', b'FURN'):
            continue
        if tag == b'QUST' and key in stopped_quests:
            continue
        source = plugins[entry.pi]
        for field, body in subrecords(source.data(entry)):
            if field == b'VMAD':
                scripts = vmad_parse(body, tag == b'QUST')
                if key in corpses and scripts['scripts']:
                    protected.add(key)
                referenced = {source.gid(obj['fid']) for obj in vmad_objects(scripts) if obj['fid']}
                protected.update(referenced & corpses)
            elif field == b'XESP' and tag in (b'ACHR', b'REFR') and len(body) >= 4:
                protected.update({source.gid(struct.unpack_from('<I', body)[0])} & corpses)
            elif field in (b'ALFR', b'ALRT', b'ALCO', b'ALUA') and tag == b'QUST' and len(body) == 4:
                protected.update({source.gid(struct.unpack('<I', body)[0])} & corpses)
            elif field == b'XLKR' and tag in (b'ACHR', b'REFR'):
                for offset in range(4, len(body) - 3, 8):
                    ref = source.gid(struct.unpack_from('<I', body, offset)[0])
                    if ref in corpses:
                        protected.add(ref)
    return protected


def harmugstahl_chest_light(win, plugins):
    chest = win.get((b'REFR', HARMUGSTAHL_CHEST))
    cell = win.get((b'CELL', HARMUGSTAHL))
    if not chest or not cell or not win.get((b'LIGH', HARMUGSTAHL_CHEST_LIGHT)):
        raise SystemExit('STOP. Harmugstahl needs its final chest and candlelight. Nothing was written.')
    source = plugins[chest.pi]
    fields = dict(subrecords(source.data(chest)))
    base = source.gid(struct.unpack('<I', fields[b'NAME'])[0])
    if (not chest.ctx[1] or source.gid(chest.ctx[1]) != HARMUGSTAHL or
            base != HARMUGSTAHL_CHEST_BASE or chest.flags & (DISABLED | DELETED)):
        raise SystemExit('STOP. The final chest at Harmugstahl has changed. Nothing was written.')
    x, y, z = struct.unpack('<6f', fields[b'DATA'])[:3]
    return cell, (x, y, z + 96)


def harmugstahl_light_ref(base, pos):
    return pack_subrecords([(b'NAME', struct.pack('<I', base)),
                            (b'DATA', struct.pack('<6f', *pos, 0, 0, 0))])


def harmugstahl_collision_source(plugins, win):
    """The collision box in front of Harmugstahl's last gate (#8609). In Skyrim
    the four-lever puzzle's script disables it. That script sits on a static
    marker the server never loads, so here the box takes the gate's activator
    as its enable parent, and the server disables that activator instead."""
    box = win.get((b'REFR', HARMUGSTAHL_COLLISION))
    gate = win.get((b'REFR', HARMUGSTAHL_LAST_GATE))
    for e, base, digest in ((box, HARMUGSTAHL_COLLISION_BASE,
                             '8ac10187156a9850574009f9ccf39d2fe82b40ef71a4d195e05aa6fd1791413f'),
                            (gate, HARMUGSTAHL_LAST_GATE_BASE,
                             '19dc428cd87e0cee7f20446ba13002435dedce9d06de3d8f947cefb54d662d94')):
        source = plugins[e.pi] if e else None
        if (not e or source.name.lower() != 'skyrim.esm' or e.flags & ~COMPRESSED != 0x400 or
                e.ctx[0] is not None or not e.ctx[1] or source.gid(e.ctx[1]) != HARMUGSTAHL or e.ctx[2] != 8 or
                source.gid(struct.unpack('<I', dict(subrecords(source.data(e)))[b'NAME'])[0]) != base or
                hashlib.sha256(source.data(e)).hexdigest() != digest):
            raise SystemExit('STOP. Harmugstahl’s last gate or its collision box has changed. Nothing was written.')
    return box


def harmugstahl_collision_data(source, box, gate):
    fields = list(subrecords(source.data(box)))
    if [tag for tag, _ in fields] != [b'NAME', b'XPRM', b'DATA']:
        raise SystemExit('STOP. Harmugstahl’s collision box has changed. Nothing was written.')
    return pack_subrecords([fields[0], fields[1], (b'XESP', struct.pack('<II', gate, 0)), fields[2]])


def ivory_claw_source(plugins, win):
    body = win.get((b'ACHR', DAYNAS_BODY))
    cell = win.get((b'CELL', FOLGUNTHUR))
    claw = win.get((b'MISC', IVORY_CLAW))
    # Daynas's authored placement supplies coordinates only. The final actor
    # policy can hide him without hiding the separate claw reference.
    if not body or not cell or not claw or body.flags & DELETED or not body.flags & 0x200:
        raise SystemExit('STOP. The original Folgunthur claw placement is missing. Nothing was written.')
    source = plugins[body.pi]
    fields = dict(subrecords(source.data(body)))
    if (not body.ctx[1] or source.gid(body.ctx[1]) != FOLGUNTHUR or
            source.gid(struct.unpack('<I', fields[b'NAME'])[0]) != DAYNAS_BASE):
        raise SystemExit('STOP. Daynas Valen’s body has moved. Nothing was written.')
    x, y, z, _, _, yaw = struct.unpack('<6f', fields[b'DATA'])
    # On the same ledge as Daynas and offset from the claw pedestal.
    position = (x - 12, y - 8, z + 5, 0, 0, yaw)
    return cell, position, claw


def ivory_claw_source_base(plugins, claw):
    fields = dict(subrecords(plugins[claw.pi].data(claw)))
    return pack_subrecords([(b'EDID', b'ThornswoodTakeIvoryClaw\0'),
                            (b'OBND', fields[b'OBND']),
                            (b'FULL', b'Ivory Dragon Claw\0'),
                            (b'MODL', fields[b'MODL']),
                            (b'RNAM', b'Take\0')])


def ivory_claw_source_ref(base, position):
    return pack_subrecords([(b'NAME', struct.pack('<I', base)),
                            (b'DATA', struct.pack('<6f', *position))])


ELYSIUM = 'elysiumestate.esp'
ELYSIUM_DISPLAY_SCRIPTS = {b'ee_displayactivatorscript', b'weaponrackactivatescript'}
ELYSIUM_DISPLAY_PREFIXES = (b'EEMannequinActivator', b'EE_VerticalPillarRacksActivator',
                            b'EE_WallPlaquesActivator', b'EE_PillarPlaquesActivator')
ELYSIUM_OPTIONS = {
    0x3F535: (b'EE_OptionsBookHouseFollowersKidsMESG',
              {b'Kids Room Enabled'}),
    0x3B5818: (b'EE_LedgerMenuMESG',
               {b'Pair of Chickens (100g)', b'Goat (150g)', b'Dairy Cow (200g)'}),
}


def elysium_displays(plugins, win):
    """The placed controls for item displays, excluding the storage containers."""
    out = []
    for (tag, key), entry in win.items():
        if tag != b'REFR' or key[0] != ELYSIUM or entry.flags & DELETED:
            continue
        src = plugins[entry.pi]
        fields = dict(subrecords(src.data(entry)))
        editor = fields.get(b'EDID', b'')
        scripts = {s['name'].lower() for s in vmad_parse(fields[b'VMAD'], False)['scripts']} if b'VMAD' in fields else set()
        if editor.startswith(ELYSIUM_DISPLAY_PREFIXES) or scripts & ELYSIUM_DISPLAY_SCRIPTS:
            out.append((key, entry, 'Elysium Estate display control'))
    if not out:
        raise SystemExit('STOP. Elysium Estate has no recognized display controls. Nothing was written.')
    return sorted(out, key=lambda row: row[0])


def elysium_menus(plugins, win, rn, strings):
    """Hide exact buttons with conditions so Papyrus button indices stay valid."""
    out = []
    for obj, (editor, hidden) in ELYSIUM_OPTIONS.items():
        entry = win.get((b'MESG', (ELYSIUM, obj)))
        what = editor.decode('ascii')
        if not entry or entry.flags & DELETED or plugins[entry.pi].name.lower() != ELYSIUM:
            raise SystemExit(f'STOP. Missing Elysium Estate menu {what}. Nothing was written.')
        src = plugins[entry.pi]
        fields = copy_record(src, entry, rn, strings, what)
        names = [value.rstrip(b'\0') for tag, value in fields if tag == b'ITXT']
        if (dict(fields).get(b'EDID', b'').rstrip(b'\0') != editor or
                any(names.count(label) != 1 for label in hidden)):
            raise SystemExit(f'STOP. Elysium Estate menu {what} changed. Nothing was written.')
        result = []
        for tag, value in fields:
            result.append((tag, value))
            if tag == b'ITXT' and value.rstrip(b'\0') in hidden:
                result.append((b'CTDA', NEVER_TRUE))
        out.append((rn.one(src, entry.fid, what), entry.flags & ~COMPRESSED,
                    pack_subrecords(result), entry))
    return out


def build(data_dir, tables_dir=None):
    catalogue = json.load(open(CATALOGUE, encoding='utf-8'))
    policy = json.load(open(POLICY, encoding='utf-8'))
    order, canon, plugins = load(data_dir, catalogue)
    win = winners(plugins, {b'ACHR', b'REFR', b'CELL', b'WRLD', b'QUST', b'LCTN', b'FLOR', b'COBJ',
                            b'DOOR', b'ACTI', b'FURN', b'LIGH', b'MESG', b'LVLN', b'MGEF',
                            b'ECZN'} | set(FLOOR_TYPES) | CORPSE_TYPES |
                  {b'NPC_'} | SERVER_MADE | SERVER_MADE_IF_IT_GIVES)
    elysium_off = elysium_displays(plugins, win)
    chest_light_cell, chest_light_pos = harmugstahl_chest_light(win, plugins)
    daynas_cell, daynas_source_pos, ivory_claw = ivory_claw_source(plugins, win)
    tables = {}

    def strings(src, kind):
        key = (src.name, kind)
        if key not in tables:
            tables[key] = string_table(data_dir, src.name, kind)
        return tables[key]

    colors = color_variants(plugins, policy)
    race_records = winners(plugins, {b'RACE', b'SPEL', b'PERK'})
    rieklings = [race_records.get((b'RACE', identity)) for identity in PLAYABLE_RIEKLING_RACES]
    if any(race is None or race.flags & DELETED for race in rieklings):
        raise SystemExit('STOP. Both playable Riekling races are needed. Nothing was written.')
    starting_spells = racial_starting_spells([race for race, _ in colors[0]] + rieklings, race_records, plugins)
    thrones = throne_sources(plugins, win)
    sack_bases = scenery_sack_bases(plugins, win)
    child_beds = child_bed_sources(plugins, win)
    # 12. The summoning effects (#9538).
    summons = summon_effects(plugins, win)
    # 15. Frost's slows (#10536).
    frost_slows = frost_slow_effects(plugins, win)
    # 16. The spells a tome teaches (#10542).
    learned = learned_spells(plugins, win, race_records, strings)
    ysgramor_gate = ysgramor_entrance_source(plugins, win)
    harmugstahl_box = harmugstahl_collision_source(plugins, win)

    # 2. The quests.
    kept_ids = {ref_key(q['quest']): q for q in policy['questsKept']}
    prefixes = tuple(policy.get('questEditorIdPrefixesKept', {}).keys())
    quests_cut, quests_kept = [], []
    qentries = []
    for (tag, gid), e in sorted(win.items()):
        if tag != b'QUST' or gid[0] not in VANILLA:
            continue
        src = plugins[e.pi]
        edid = dict(subrecords(src.data(e))).get(b'EDID', b'').rstrip(b'\x00').decode('latin1')
        row = {'quest': desc_of(gid, canon), 'edid': edid}
        if gid in kept_ids:
            if kept_ids[gid]['edid'] != edid:
                raise SystemExit('STOP. the policy keeps %s as %s, and it is %s. Nothing was written.'
                                 % (row['quest'], kept_ids[gid]['edid'], edid))
            quests_kept.append(dict(row, why=kept_ids[gid]['group']))
        elif prefixes and edid.startswith(prefixes):
            quests_kept.append(dict(row, why=next(policy['questEditorIdPrefixesKept'][p]
                                                   for p in prefixes if edid.startswith(p))))
        else:
            quests_cut.append(row)
            qentries.append(e)
    missing = set(kept_ids) - {ref_key(q['quest']) for q in quests_kept}
    if missing:
        raise SystemExit('STOP. the policy keeps quests no master has: %s. Nothing was written.'
                         % ', '.join(desc_of(g, canon) for g in sorted(missing)))
    mod_stopped = []
    for q in policy.get('modQuestsStopped', []):
        gid = ref_key(q['quest'])
        e = win.get((b'QUST', gid))
        if gid[0] in VANILLA or e is None:
            raise SystemExit('STOP. the policy stops %s as a mod quest, and no mod has it. '
                             'Nothing was written.' % q['quest'])
        edid = dict(subrecords(plugins[e.pi].data(e))).get(b'EDID', b'').rstrip(b'\x00').decode('latin1')
        if edid != q['edid']:
            raise SystemExit('STOP. the policy stops %s as %s, and it is %s. Nothing was written.'
                             % (q['quest'], q['edid'], edid))
        mod_stopped.append({'quest': desc_of(gid, canon), 'edid': edid})
        qentries.append(e)
    # 14. Every other quest with a line somebody could say (#9995).
    talk_stopped, silent_topics = [], []
    stopped_already = {plugins[e.pi].gid(e.fid) for e in qentries}
    if SILENT_QUEST not in stopped_already:
        raise SystemExit('STOP. %s is not a quest this stops, so a topic moved to it could still speak. '
                         'Nothing was written.' % desc_of(SILENT_QUEST, canon))
    for gid, topics in sorted(speaking_quests(plugins, win, strings).items()):
        if gid in stopped_already:
            continue
        if gid[0] not in VANILLA:
            e = win[(b'QUST', gid)]
            talk_stopped.append({'quest': desc_of(gid, canon), 'edid': edid_of(plugins, e),
                                 'wonBy': plugins[e.pi].name})
            qentries.append(e)
            continue
        for topic, (e, words, wordless) in sorted(topics.items()):
            if words and wordless:
                raise SystemExit('STOP. the topic %s of the kept quest %s has lines with words and lines without. '
                                 'Decide it on #9995. Nothing was written.'
                                 % (desc_of(topic, canon), desc_of(gid, canon)))
            if words:
                silent_topics.append((e, desc_of(topic, canon), desc_of(gid, canon)))
    # Determine which quests survive before deciding which bodies can be removed.
    stopped_here = {plugins[e.pi].gid(e.fid) for e in qentries}

    # 1. The cut actors, including ones the original source places dead.
    kept_corpses = protected_authored_corpses(plugins, win, catalogue, policy, stopped_here)
    refs = {'disabled': [], 'deleted': [], 'alreadyOff': [], 'corpseKept': [], 'heldByServer': []}
    actors, actor_ref = [], {}
    for row in catalogue['npcs']:
        if row['keep'] or row['ref'] == '14:Skyrim.esm':
            continue
        key = ref_key(row['ref'])
        e = win.get((b'ACHR', key))
        if e is None:
            raise SystemExit('STOP. the catalogue cuts %s and no plugin places it. Nothing was written.'
                             % row['ref'])
        tags = [t for t, _ in subrecords(plugins[e.pi].data(e))]
        if e.flags & DELETED:
            refs['deleted'].append(row['ref'])
        elif e.flags & DISABLED and b'XESP' not in tags and not (e.flags & 0x200 and b'VMAD' in tags):
            refs['alreadyOff'].append(row['ref'])
        elif key in kept_corpses:
            refs['corpseKept'].append(row['ref'])
        else:
            refs['disabled'].append(row['ref'])
            actors.append(e)
            actor_ref[(e.pi, e.fid)] = row['ref']

    # 7. The script properties set on mod quests (#3101).
    qprops, qprop_rows = [], []
    for row in (policy.get('questScriptProperties') or {}).get('quests', []):
        gid = ref_key(row['quest'])
        e = win.get((b'QUST', gid))
        if gid[0] in VANILLA or e is None:
            raise SystemExit('STOP. the policy sets script properties on %s as a mod quest, and no mod has it. '
                             'Nothing was written.' % row['quest'])
        edid = edid_of(plugins, e)
        if edid != row['edid']:
            raise SystemExit('STOP. the policy sets script properties on %s as %s, and it is %s. '
                             'Nothing was written.' % (row['quest'], row['edid'], edid))
        if gid in stopped_here or gid in {plugins[x.pi].gid(x.fid) for x, _ in qprops}:
            raise SystemExit('STOP. the policy stops %s and sets its script properties too, or sets them twice. '
                             'Decide which. Nothing was written.' % row['quest'])
        qprops.append((e, row))
        qprop_rows.append({'quest': desc_of(gid, canon), 'edid': edid, 'script': row['script'],
                           'winner': plugins[e.pi].name,
                           'set': {p['name']: p['value'] for p in row['properties']}})
    # 7b. The scripts taken off mod quests (#8189).
    scripts_off = scripts_off_entries(policy, plugins, win,
                                      stopped_here | {plugins[e.pi].gid(e.fid) for e, _ in qprops})

    # 3. The town gates (#2484), each the winning record, unlocked.
    gates = []
    for g in GATES:
        e = win.get((b'REFR', g))
        what = '%x:%s' % (g[1], canon[g[0]])
        if e is None:
            raise SystemExit('STOP. no plugin places the town gate %s. Nothing was written.' % what)
        if b'XLOC' not in [t for t, _ in subrecords(plugins[e.pi].data(e))]:
            raise SystemExit('STOP. the town gate %s already has no lock in %s; take it off GATES. '
                             'Nothing was written.' % (what, plugins[e.pi].name))
        gates.append(e)
    cistern_passage.require_stopped({'quests': {'stopped': quests_cut}}, policy)
    cistern_copies = cistern_passage.entries(plugins, win, policy, subrecords, vmad_parse)
    cistern_entries = [e for e, _ in cistern_copies]
    kolbjorn_dig.require_stopped({'quests': {'stopped': quests_cut}}, policy)
    kolbjorn_copies = kolbjorn_dig.entries(plugins, win, policy, subrecords, vmad_parse)
    sanctuary_copies = dawnstar_sanctuary.entries(plugins, win, policy, subrecords)
    kept_off_copies = kept_switch_offs.entries(plugins, win, policy, subrecords)
    quest_gates.require_stopped({'quests': {'stopped': quests_cut}}, policy)
    quest_gate_copies = quest_gates.entries(plugins, win, policy, subrecords)
    riftweald_copies = riftweald.entries(plugins, win, policy, subrecords, vmad_parse)
    riftweald_entries = [e for e, _ in riftweald_copies]
    defaults = policy.get('authoredDoorDefaults')
    claimable_entries = [] if defaults else claimable_doors.entries(plugins, win, policy, subrecords, vmad_parse)
    authored_entries = authored_doors.entries(
        plugins, win, defaults, subrecords,
        handled={plugins[e.pi].gid(e.fid) for e in gates + riftweald_entries}) if defaults else []
    authored_summary = authored_doors.summary(plugins, authored_entries, subrecords,
                                              lambda gid: desc_of(gid, canon))

    # Nothing is copied out of a plugin the policy says is never handed on
    # (notCopiedFrom: Patrick, 17 Oct 2026, Immersive Armors is used as-is
    # through the collection and nothing built from it is redistributed). A
    # cell it wins is copied from the plugin that wins it below, and only when
    # its own record says nothing more (compared below, after the numbering);
    # any other record it wins stops the build. A floor item it wins but
    # does not place is switched off from the plugin below it: off, the
    # reference shows nothing of either. The only records of it copied are the
    # ones its row names under carried, each by tag and id; one named there
    # that this build does not need stops it, so the list stays exactly what
    # Patrick allowed. Immersive Armors carries none (Patrick, 22 Oct 2026,
    # q-613-ia-recipes: the 6 floor items it places and their 5 cell and
    # world headers were never his to carry); those floor items are held off
    # by the server (heldByServer below). The one other thing copied out of
    # such a plugin is its recipes that test a perk, with only those tests
    # taken out, when its row says perkRecipesCopied (9; Patrick, 31 Oct
    # 2026, A on q-4826-ia-perk-recipes).
    blocked = {row['plugin'].lower() for row in policy.get('notCopiedFrom', [])}
    food_policy = policy.get('foodEffects', {})
    foods = []
    for row in food_policy.get('foods', []):
        entry = win.get((b'ALCH', ref_key(row['food'])))
        if entry is None or entry.flags & DELETED or plugins[entry.pi].name.lower() in blocked:
            raise SystemExit('STOP. %s has no permitted winning food record. Nothing was written.' % row['food'])
        src = plugins[entry.pi]
        what = '%s ALCH %s' % (src.name, row['food'])
        pairs, effects = food_effects(src, entry, what)
        keep, remove = ref_key(food_policy['keep']), ref_key(row['remove'])
        if sorted(gid for gid, _ in effects) != sorted((keep, remove)):
            raise SystemExit('STOP. %s does not have the expected effects. Nothing was written.' % what)
        for gid, (effect_id, effect_data) in effects:
            if gid == keep:
                pairs.extend(((b'EFID', effect_id), (b'EFIT', effect_data)))
        foods.append((entry, pairs, what))
    # The armour pieces that name no material (#4650): the crafting menu
    # files a piece in a material group by its keyword alone, so a piece
    # with none sat under the Armour header in no group. Each is copied from
    # the record that wins it with the keyword its material is.
    armours = armour_material_entries(policy, plugins, win, blocked)
    # The pieces the crafting comparison found out of line, given the rating
    # or damage of the best a smith makes of their kind and rank (#4558).
    rated = rating_entries(policy, plugins, win, blocked)
    perks_off = perk_recipes_copied(policy)
    carried = {r.lower(): r for row in policy.get('notCopiedFrom', []) for r in row.get('carried', [])}
    used = set()
    below = {}

    def carries(tag, g):
        """Whether the policy carries the record tag g from the never-copied plugin that wins it."""
        k = ('%s %s' % (tag.decode(), desc_of(g, canon))).lower()
        if k in carried:
            used.add(k)
            return True
        return False

    def under(e, tag, gid):
        """The record tag gid as the highest plugin below e's has it, or None."""
        for i in range(e.pi - 1, -1, -1):
            if plugins[i].name.lower() in blocked:
                continue
            if (i, tag) not in below:
                below[(i, tag)] = {plugins[i].gid(x.fid): x for x in plugins[i].walk({tag})}
            if gid in below[(i, tag)]:
                return below[(i, tag)][gid]
        return None

    def placed(e):
        """What a placed reference is and where, for a person to decide it."""
        if e.tag not in (b'REFR', b'ACHR'):
            return ''
        src = plugins[e.pi]
        b = src.gid(struct.unpack('<I', dict(subrecords(src.data(e)))[b'NAME'])[0])
        be = next((win[(t, b)] for t in FLOOR_TYPES + (b'FLOR', b'ACHR') if (t, b) in win), None)
        ce = win.get((b'CELL', src.gid(e.ctx[1]))) if e.ctx[1] is not None else None
        return ': %s %s%s' % (be.tag.decode() if be else '?', edid_of(plugins, be) if be else desc_of(b, canon),
                              (' in ' + (edid_of(plugins, ce) or desc_of(src.gid(e.ctx[1]), canon))) if ce else '')

    # 4. The floor items (#3077): every placed reference a person could pick
    # up, switched off like a cut actor. Left alone, the same way: one a later
    # plugin deleted, and one already off with no enable parent. The
    # hold-only plants and ores (10, #3150) are found in the same pass.
    bases = floor_bases(plugins, win, canon)
    body_bases = corpse_bases(plugins, win, policy)
    bases.update(body_bases)
    hold_bases, hold_rows = hold_only_rows(policy)
    scan = dict(bases)
    for g, row in hold_bases.items():
        if g in bases:
            raise SystemExit('STOP. %s is a floor item and a hold-only %s at once. Nothing was written.'
                             % (desc_of(g, canon), row['kind']))
        scan[g] = HOLD_ONLY + row['produce']
    # The ore seams (#7477): every vein base of game/data/ores.json, what a
    # closed seam may become, and which ores a rule keeps to a place.
    with open(ORES, encoding='utf-8') as f:
        ore_table = json.load(f)
    seam_rows = {ref_key(b): r for b, r in ore_table['ores'].items()}
    seam_ranks = {r['name']: r['rank'] for r in seam_rows.values()}
    seam_others = seam_counterparts(ore_table['ores'], ore_table.get('detail') or {})
    gem_others = gem_counterparts(ore_table['ores'], ore_table.get('detail') or {})
    rare_places = one_place_seams()
    closed_ores = set(rare_places) | {r['name'] for r in hold_rows if r['kind'] == 'ore'}
    for g, row in seam_rows.items():
        if g in bases:
            raise SystemExit('STOP. %s is a floor item and an ore seam at once. Nothing was written.'
                             % desc_of(g, canon))
        scan.setdefault(g, SEAM + row['name'])
    for g in sack_bases:
        if g in scan:
            raise SystemExit('STOP. %s is a scenery sack and a %s at once. Nothing was written.'
                             % (desc_of(g, canon), scan[g]))
        scan[g] = SACK + desc_of(g, canon)
    found, parents = floor_scan(plugins, win, scan)
    if body_bases:
        if MARKARTH_BODY not in found or found[MARKARTH_BODY][1] != CORPSE_KIND:
            raise ValueError('The Lost Family Relic is no longer on the expected body.')
        del found[MARKARTH_BODY]
        overlap = quest_sources() & {g for g, (_, kind) in found.items() if kind == CORPSE_KIND}
        if overlap:
            raise ValueError('Move the quest source off its authored body before removing it: %s' % sorted(overlap))
    hold_found = {g: v for g, v in found.items() if v[1].startswith(HOLD_ONLY)}
    seam_found = {g: v for g, v in found.items() if v[1].startswith(SEAM)}
    sack_found = {g: v for g, v in found.items() if v[1].startswith(SACK)}
    found = {g: v for g, v in found.items() if not v[1].startswith((HOLD_ONLY, SEAM, SACK))}

    def in_blocked_place(e):
        """Whether e stands in a cell or world a never-copied plugin wins."""
        src = plugins[e.pi]
        world, cell = e.ctx[0], e.ctx[1]
        for tag, fid in ((b'CELL', cell), (b'WRLD', world)):
            w = win.get((tag, src.gid(fid))) if fid is not None else None
            if w is not None and plugins[w.pi].name.lower() in blocked and not carries(tag, src.gid(fid)):
                return True
        return False

    def held_by_server(g, e, kind, server):
        # Only one the server makes can be held off by it (#10580).
        if not server_makes(plugins, win, e):
            raise SystemExit('STOP. %s %s %s stands where this plugin cannot switch it off, and the '
                             'server never makes its kind of reference, so it cannot hold it off either. '
                             'Nothing was written.' % (plugins[e.pi].name, kind, desc_of(g, canon)))
        server.append((g, kind))

    def sort_off(g, e, kind, off, rows, server):
        """Where one placed reference to switch off goes: off (switched off
        here, from the record that is copied), rows (deleted or already off,
        left alone) or server (held off by the server, only one it makes)."""
        src = plugins[e.pi]
        tags = [t for t, _ in subrecords(src.data(e))]
        if e.flags & DELETED:
            rows['deleted'].append(desc_of(g, canon))
        # Off already only with nothing that could switch it on: no enable
        # parent and no script. A disabled item with a script is switched off
        # here, without the script.
        elif e.flags & DISABLED and b'XESP' not in tags and b'VMAD' not in tags:
            rows['alreadyOff'].append(desc_of(g, canon))
        elif in_blocked_place(e):
            # It stands in a cell or world a never-copied plugin wins, so
            # switching it off here would copy that plugin's record of the
            # place, or undo its edit with the one below. The server holds
            # it off instead.
            held_by_server(g, e, kind, server)
        elif src.name.lower() in blocked and not carries(b'REFR', g):
            if under(e, b'REFR', g) is not None:
                off.append((g, under(e, b'REFR', g), kind))
            elif canon[g[0]].lower() in blocked:
                # Its own, placed by it: nothing below to switch off, and its
                # record is not copied. The server holds it off.
                held_by_server(g, e, kind, server)
            else:
                raise SystemExit('STOP. %s wins %s %s and no plugin below it has it. Nothing was '
                                 'written.' % (src.name, kind, desc_of(g, canon)))
        else:
            off.append((g, e, kind))

    floor, floor_rows, by_server = [], {'deleted': [], 'alreadyOff': []}, []
    for g in sorted(found, key=lambda g: (canon[g[0]].lower(), g[1])):
        e, kind = found[g]
        src = plugins[e.pi]
        if own_plugins.is_own(canon[g[0]]) or own_plugins.is_own(src.name):
            raise SystemExit('STOP. %s puts %s on the floor (a %s). A Thornswood plugin\'s own floor item '
                             'is Patrick\'s to keep or take out (#3077), never switched off unasked. '
                             'Nothing was written.' % (src.name, desc_of(g, canon), kind))
        sort_off(g, e, kind, floor, floor_rows, by_server)

    # 10. The hold-only plants and ores (#3150). Patrick, 22 Oct 2026 (page
    # answer A): each hold has 2 to 3 hold-only plants, ores or animals, which
    # grow only in their own hold. Every placed one of them standing anywhere
    # but its own hold is switched off the way a floor item is; the ones in
    # their hold stay. A Thornswood plugin's own placement outside its hold
    # stops this step; the merchant retrieval step checks the other placements
    # against the quest and trade source tables (#6364).
    hold_planned = {ref_key(r['location']): ref_key(r['parent'])
                    for r in (policy.get('placeHolds') or {}).get('locations', [])}
    hold_rooms = {ref_key(r['cell']): ref_key(r['location'])
                  for r in (policy.get('placeHolds') or {}).get('cells', [])}
    hold_place = ref_holds(plugins, win, hold_planned, hold_rooms)
    sources = quest_sources()

    def seam_base(e):
        src = plugins[e.pi]
        return src.gid(struct.unpack('<I', dict(subrecords(src.data(e)))[b'NAME'])[0])

    # The seams standing in each hold, by ore, which pick what a closed seam
    # becomes (#7477).
    seam_standing = collections.Counter()
    for g, (e, kind) in list(seam_found.items()) + list(hold_found.items()):
        row = seam_rows.get(seam_base(e))
        if row and not e.flags & (DELETED | DISABLED):
            seam_standing[(hold_place(e), row['name'])] += 1

    def turned(g, e, what):
        """(g, e, what, (ore name, base gid)) when the seam e becomes an
        ordinary one, or None: when it is off already, or no vein of an
        ordinary ore of its rank has its shape."""
        if e.flags & DISABLED:
            return None
        b = seam_base(e)
        row = seam_rows.get(b)
        target = row and seam_target(row, seam_others.get(b) or {}, seam_ranks, seam_standing, hold_place(e),
                                     closed_ores)
        return (g, e, what, target) if target else None

    def swapped_rows(swaps):
        """The manifest's rows for turned seams: the placement, the ore it
        was and the one it is now, with that vein's base."""
        return [{'ref': desc_of(g, canon), 'was': seam_rows[seam_base(e)]['name'], 'is': name,
                 'base': desc_of(base, canon)}
                for g, e, _, (name, base) in sorted(swaps, key=lambda x: desc_of(x[0], canon))]

    hold_off, hold_left, hold_server = [], {'deleted': [], 'alreadyOff': []}, []
    hold_swap = []
    hold_by_produce = {r['produce']: r for r in hold_rows}
    hold_count = {r['produce']: collections.Counter() for r in hold_rows}
    for g in sorted(hold_found, key=lambda g: (canon[g[0]].lower(), g[1])):
        e, kind = hold_found[g]
        src = plugins[e.pi]
        row = hold_by_produce[kind[len(HOLD_ONLY):]]
        where = hold_place(e)
        if where == row['holdEdid']:
            hold_count[row['produce']]['kept'] += 1
            continue
        if own_plugins.is_own(canon[g[0]]) or own_plugins.is_own(src.name):
            raise SystemExit('STOP. %s places %s %s in %s, outside %s. A Thornswood plugin\'s own placement '
                             'is Patrick\'s to keep or take out (#3150), never switched off unasked. '
                             'Nothing was written.' % (src.name, row['name'], desc_of(g, canon), where or 'no hold',
                                                       row['holdEdid']))
        hold_count[row['produce']]['outside'] += 1
        if row['kind'] != 'ore':
            sort_off(g, e, row['name'], hold_off, hold_left, hold_server)
            continue
        # An ore seam outside its hold is the same vein of an ordinary ore
        # (#7477), not a seam switched off, so the mine it stands in keeps
        # its ore; it is switched off only when there is no such vein.
        closing = []
        sort_off(g, e, row['name'], closing, hold_left, hold_server)
        for g2, e2, what in closing:
            swap = turned(g2, e2, what)
            if swap:
                hold_swap.append(swap)
            else:
                hold_off.append((g2, e2, what))

    # 10b. The rare seams outside their one place (#1380, #7477). mineRare
    # answers "This place is shut." at every one of them, so a mine full of
    # them, as Redbelly Mine is, had no ore anybody could take. Each is the
    # same vein of an ordinary ore instead; one with no such vein, one a
    # quest or trade table draws from, and one this plugin cannot copy stay
    # as they are, shut.
    rare_swap = []
    rare_left = collections.Counter()
    # The places of the gems with no geode placed anywhere (#4674): every
    # other gem's geode standing in one becomes that gem's.
    gem_places = unworked_gem_places(rare_places, seam_standing, gem_others, set(seam_ranks))
    for g in sorted(seam_found, key=lambda g: (canon[g[0]].lower(), g[1])):
        e, kind = seam_found[g]
        name = kind[len(SEAM):]
        if name not in rare_places:
            continue
        src = plugins[e.pi]
        cell = src.gid(e.ctx[1]) if e.ctx[1] is not None else None
        if cell in rare_places[name]:
            continue
        gem_here = gem_places.get(cell)
        if own_plugins.is_own(canon[g[0]]) or own_plugins.is_own(src.name):
            rare_left['ours'] += 1
            continue
        if g in sources:
            rare_left['quest or trade source'] += 1
            continue
        if src.name.lower() in blocked and not carries(b'REFR', g) and under(e, b'REFR', g) is None:
            # A never-copied plugin's own seam: its record is not copied, and
            # a shut seam is no reason to stop the build the way a floor item
            # it cannot switch off is.
            rare_left['in a place the plugin does not copy'] += 1
            continue
        closing, rows, server = [], {'deleted': [], 'alreadyOff': []}, []
        sort_off(g, e, name, closing, rows, server)
        rare_left['deleted'] += len(rows['deleted'])
        rare_left['already off'] += len(rows['alreadyOff'])
        rare_left['in a place the plugin does not copy'] += len(server)
        for g2, e2, what in closing:
            gem_base = gem_here and (gem_others.get(seam_base(e2)) or {}).get(gem_here)
            if gem_base and not e2.flags & DISABLED:
                rare_swap.append((g2, e2, what, (gem_here, gem_base)))
                continue
            swap = turned(g2, e2, what)
            if swap:
                rare_swap.append(swap)
            else:
                rare_left['no ordinary vein of its shape' if not e2.flags & DISABLED else 'already off'] += 1
    # 10d. The scenery sacks (#9500): every placed one, wherever it stands,
    # becomes its container. One a later plugin deleted is left gone. One a
    # never-copied plugin places, or that stands in a place this plugin
    # cannot copy, stops the build: Patrick asked for every one.
    sacks, sacks_deleted = [], []
    for g in sorted(sack_found, key=lambda g: (canon[g[0]].lower(), g[1])):
        e, _ = sack_found[g]
        src = plugins[e.pi]
        if e.flags & DELETED:
            sacks_deleted.append(g)
            continue
        if (src.name.lower() in blocked and not carries(b'REFR', g)) or in_blocked_place(e):
            raise SystemExit('STOP. The scenery sack %s is placed where this plugin does not copy. Decide it on '
                             '#9500. Nothing was written.' % desc_of(g, canon))
        static = src.gid(struct.unpack('<I', dict(subrecords(src.data(e)))[b'NAME'])[0])
        sacks.append((g, e, static, sack_bases[static]))
    # 10c. New seams in the caves and mines that have too few (#7477):
    # game/data/new-seams.json, measured by scripts/dev/Measure-NewSeams.js,
    # each held to the load order as it was measured, and each given an
    # ordinary ore by its hold's own seams.
    new_table = {'seams': []}
    if os.path.isfile(NEW_SEAMS):
        with open(NEW_SEAMS, encoding='utf-8') as f:
            new_table = json.load(f)
    new_places = new_seam_places(new_table, plugins, win, canon, blocked)
    new_ores = new_seam_ores([row for row, _, _, _ in new_places],
                             lambda row: hold_place(win[(b'REFR', ref_key(row['host']))]), seam_standing,
                             shape_bases(ore_table['ores'], ore_table.get('detail') or {}), seam_ranks, closed_ores)
    new_seams = [(row, cg, host, template, ore) for (row, cg, host, template), ore in zip(new_places, new_ores)]
    # 10e. The Dwemer wreckage a Miner breaks scrap off (#8415):
    # game/data/dwemer-wreckage.json, measured by
    # scripts/dev/Measure-DwemerWreckage.js, each held to the scrap it stands
    # in place of.
    wreck_table = {'wreckage': []}
    if os.path.isfile(DWEMER_WRECKAGE):
        with open(DWEMER_WRECKAGE, encoding='utf-8') as f:
            wreck_table = json.load(f)
    wreckage = wreckage_places(wreck_table, plugins, win, blocked)
    # A reference whose enable parent is a floor item would go out with it, or
    # come on as it goes (the opposite flag). Neither is decided by this. Only
    # a floor item's followers count: a cut actor's go out with it, as they
    # have since #2468 (measured 21 Oct 2026: 30 references follow 11 cut
    # actors, and none follows a floor item). A follower that is switched off
    # here itself, a floor item or a cut actor, has no enable parent left.
    # A hold-only plant or ore switched off counts the same way (#3150).
    items_off = {g for g, _, _ in floor + hold_off + elysium_off}
    off_here = items_off | {plugins[e.pi].gid(e.fid) for e in actors}
    followers = sorted('%s follows %s' % (desc_of(g, canon), desc_of(p, canon))
                       for g, (e, p) in parents.items() if p in items_off and g not in off_here)
    if followers:
        raise SystemExit('STOP. %d reference(s) have a floor item or a hold-only plant or ore as their enable '
                         'parent, and switching it off would switch them too:\n  %s\nDecide them on #3077 or '
                         '#3150. Nothing was written.' % (len(followers), '\n  '.join(followers[:40])))

    # The cells and worlds the actors, gates and floor items stand in, each
    # from its own winner.
    cells, worlds = {}, {}

    def stand(e):
        src = plugins[e.pi]
        world, cell, child, block, sub = e.ctx
        if cell is None or child not in (8, 9):
            raise SystemExit('STOP. %s 0x%08X is not inside a cell. Nothing was written.'
                             % (src.name, e.fid))
        cg = src.gid(cell)
        if (b'CELL', cg) not in win:
            raise SystemExit('STOP. no plugin carries the cell of %s 0x%08X. Nothing was written.'
                             % (src.name, e.fid))
        cells[cg] = win[(b'CELL', cg)]
        if world is not None:
            wg = src.gid(world)
            worlds[wg] = win[(b'WRLD', wg)]
            cw = cells[cg].ctx[0]
            if cw is None or plugins[cells[cg].pi].gid(cw) != wg:
                raise SystemExit('STOP. %s 0x%08X stands in a world its cell is not in. '
                                 'Nothing was written.' % (src.name, e.fid))
        return cg

    for e in actors_held_by_server(actors, in_blocked_place):
        actors.remove(e)
        refs['disabled'].remove(actor_ref[(e.pi, e.fid)])
        refs['heldByServer'].append(actor_ref[(e.pi, e.fid)])
    # 1b. The leveled spots (#7482). A kept placed actor whose base takes its
    # traits from a leveled list was made three ways: the catalogue judged
    # the list's first entry, the server picked any entry at random and
    # saved it, and each person's game picked by its own level. The
    # catalogue now picks one creature for each spot among the ones that
    # belong where it stands (Build-NpcPopulation.py, pick_draw; Patrick's B
    # on q-7482-leveled-spots, 6 Dec 2026), and here the spot is the winning
    # record exactly as it stands, every form id moved, with only its base
    # (NAME) changed. Then the server and every game make the creature the
    # catalogue judged, and no list is read for it anywhere. The base is a
    # copy of the spot's head NPC, whose chain keeps every NPC that owns
    # something of its own and has the list's step aimed at the pick, or
    # the pick itself when the heads own nothing (#9465).
    picks, pick_rows = [], []
    for row in catalogue['npcs']:
        if not row['keep'] or not row.get('listBase') or row['base'] == row['listBase']:
            continue
        e = win.get((b'ACHR', ref_key(row['ref'])))
        if e is None:
            raise SystemExit('STOP. the catalogue picks a creature for %s and no plugin places it. '
                             'Nothing was written.' % row['ref'])
        src = plugins[e.pi]
        placed_base = src.gid(struct.unpack('<I', dict(subrecords(src.data(e)))[b'NAME'])[0])
        if placed_base != ref_key(row['listBase']):
            raise SystemExit('STOP. the catalogue picked for %s as placing %s, and %s places %s. Rebuild the '
                             'catalogue first (scripts/dev/Build-NpcPopulation.py). Nothing was written.'
                             % (row['ref'], row['listBase'], src.name, desc_of(placed_base, canon)))
        if src.name.lower() in blocked:
            raise SystemExit('STOP. %s is placed by a plugin policy never copies from (notCopiedFrom). '
                             'Its pick cannot be written here. Decide it on #7482. Nothing was written.'
                             % row['ref'])
        # Keep a permitted actor whose parent was overridden by a restricted
        # plugin. The parent pass below emits an allowed record only after its
        # localized fields match the winner. A changed parent still stops the
        # build, and none of the restricted parent's bytes are emitted.
        layers = spot_layers(plugins, win, ref_key(row['listBase']), ref_key(row['base']))
        if layers is None:
            raise SystemExit('STOP. %s places %s, whose chain does not reach %s, the creature the catalogue '
                             'picked. Rebuild the catalogue first (scripts/dev/Build-NpcPopulation.py). '
                             'Nothing was written.' % (row['ref'], row['listBase'], row['base']))
        kept = spot_kept(plugins, layers)
        for layer in kept:
            if plugins[layer.pi].name.lower() in blocked:
                raise SystemExit('STOP. %s on the chain of %s is won by %s, which policy never copies from '
                                 '(notCopiedFrom). Decide it on #9465. Nothing was written.'
                                 % (desc_of(plugins[layer.pi].gid(layer.fid), canon), row['ref'],
                                    plugins[layer.pi].name))
        chain = tuple(plugins[layer.pi].gid(layer.fid) for layer in kept)
        picks.append((e, ref_key(row['base']), chain))
        pick_rows.append({'ref': row['ref'], 'list': row['listBase'], 'draws': row['base']})
    # This plugin's own NPCs for the chains (#9465): one for each NPC kept on
    # a chain, by the NPCs under it and the pick, so spots that share a head
    # and a pick share its copies.
    taken = {row['id'] for row in new_table.get('seams', [])}
    taken |= {row['id'] for row in wreck_table.get('wreckage', [])}
    taken |= {HARMUGSTAHL_CHEST_LIGHT_ID, IVORY_CLAW_SOURCE_BASE, IVORY_CLAW_SOURCE_REF, TEDRIL_SATCHEL}
    head_keys = {(chain[i:], pick) for _, pick, chain in picks for i in range(len(chain))}
    with open(SPOT_HEAD_TABLE, encoding='utf-8') as f:
        head_ids, head_ids_left = spot_head_ids(head_keys, taken, json.load(f)['ids'])
    own_key = PLUGIN.lower()
    spot_heads = []
    for (chain, pick), obj in sorted(head_ids.items(), key=lambda x: x[1]):
        template = (own_key, head_ids[(chain[1:], pick)]) if len(chain) > 1 else pick
        spot_heads.append((obj, win[(b'NPC_', chain[0])], template))
    picks = [(e, (own_key, head_ids[(chain, pick)]) if chain else pick, chain) for e, pick, chain in picks]
    for row, (_, base, chain) in zip(pick_rows, picks):
        row['base'] = desc_of(base, canon) if base[0] != own_key else '%x:%s' % (base[1], PLUGIN)
    # 1c. The kept actors (#8886), switched off here so no person's game
    # draws or runs the plugin's copy before the server's copy takes it. A
    # leveled spot of 1b is switched off in its own override.
    picked_at = {(e.pi, e.fid) for e, _, _ in picks}
    kept, kept_rows = [], []
    for row in catalogue['npcs']:
        if not row['keep'] or row['ref'] == '14:Skyrim.esm':
            continue
        e = win.get((b'ACHR', ref_key(row['ref'])))
        if e is None or e.flags & DELETED:
            raise SystemExit('STOP. the catalogue keeps %s and no plugin places it. Rebuild the catalogue '
                             'first (scripts/dev/Build-NpcPopulation.py). Nothing was written.' % row['ref'])
        # A kept actor standing in a cell or world a never-copied plugin
        # wins is switched off like any other: its cell is copied from the
        # plugin below, and step 6 stops the build if that plugin changes
        # the place, the same way a leveled spot of 1b stands there (aedc7,
        # the giant at Sleeping Tree Camp, in Immersive Armors' 1520a). Only
        # a placement that plugin itself wins cannot be copied.
        if plugins[e.pi].name.lower() in blocked:
            raise SystemExit('STOP. the catalogue keeps %s, which a plugin policy never copies from '
                             '(notCopiedFrom) places, so it cannot be switched off here. Decide it on '
                             '#8886. Nothing was written.' % row['ref'])
        kept_rows.append(row['ref'])
        if (e.pi, e.fid) not in picked_at:
            kept.append(e)
    placed_overrides = actors + gates + riftweald_entries + cistern_entries + claimable_entries + authored_entries
    placed_overrides.append(ysgramor_gate)
    placed_overrides.append(harmugstahl_box)
    placed_overrides += [e for e, _ in kolbjorn_copies]
    placed_overrides += [e for e, _ in sanctuary_copies]
    placed_overrides += kept_off_copies
    placed_overrides += [e for e, _ in quest_gate_copies]
    for e in placed_overrides:
        stand(e)
    if body_bases:
        for key in (MARKARTH_BODY, TEDRIL_ROPE):
            entry = win[b'REFR', key]
            if plugins[entry.pi].name.lower() in blocked:
                raise ValueError('A protected plugin owns a quest satchel placement.')
            stand(entry)
    for _, e, _ in elysium_off:
        if in_blocked_place(e) or plugins[e.pi].name.lower() in blocked:
            raise SystemExit('STOP. An Elysium display is supplied by an excluded plugin. Nothing was written.')
        stand(e)
    # And the cells only the leveled spots need (#7482).
    had = set(cells)
    pick_cells = {stand(e) for e, _, _ in picks} - had
    # And the ones only the kept actors need (#8886).
    had = set(cells)
    kept_cells = {stand(e) for e in kept} - had
    # The cells only the floor items need: what this adds to the records the
    # plugin copies from other authors (#2791), counted by who wins each.
    had = set(cells)
    floor_cells = {stand(e) for _, e, _ in floor} - had
    # And the ones only the hold-only plants and ores need (#3150), and the
    # seams turned to an ordinary ore (#7477).
    had = set(cells)
    hold_only_cells = {stand(e) for _, e, _ in hold_off} - had
    had = set(cells)
    seam_cells = {stand(e) for _, e, _, _ in hold_swap + rare_swap} - had
    # And the scenery sacks' (#9500).
    had = set(cells)
    sack_cells = {stand(e) for _, e, _, _ in sacks} - had
    # And the cells the new seams stand in (#7477): each copied from its own
    # winner, like every other cell here.
    had = set(cells)
    for row, cg, host, template, ore in new_seams:
        cells[cg] = win[(b'CELL', cg)]
    new_seam_cells = set(cells) - had
    # And the Dwemer ruins' rooms the wreckage stands in (#8415).
    had = set(cells)
    for row, cg, scrap in wreckage:
        cells[cg] = win[(b'CELL', cg)]
    wreckage_cells = set(cells) - had

    # 5. The places given a hold (#2551). A room given a location is copied
    # like any other cell, with nothing placed under it unless an actor here
    # stands in it too.
    hold_locs, hold_cells = place_holds(policy, plugins, win, canon)
    company_locs = {}
    for (tag, key), editor in COMPANY_PLACES.items():
        entry = win.get((tag, key))
        if not entry or entry.flags & DELETED or plugins[entry.pi].name.lower() in blocked:
            raise SystemExit('STOP. No permitted winning record for ' + editor)
        if tag == b'CELL':
            cells[key] = entry
        elif tag == b'WRLD':
            worlds[key] = entry
        else:
            if any(ref_key(row['location']) == key for _, _, row in hold_locs):
                raise SystemExit('STOP. Apply the company name in the hold override for ' + editor)
            company_locs[key] = entry
    for g, (e, le, row) in hold_cells.items():
        cells[g] = e
    cells[HARMUGSTAHL] = chest_light_cell
    cells[FOLGUNTHUR] = daynas_cell
    # 13. Every owned cell that is not public (#9515). One a never-copied
    # plugin wins is copied from the plugin below it, as step 6 does for
    # any cell here; one that only such a plugin has can't be copied, and the
    # manifest names it as left.
    had = set(cells)
    public, public_left = {}, []
    for g, e in private_cells(plugins, win):
        if plugins[e.pi].name.lower() in blocked and not carries(b'CELL', g) and under(e, b'CELL', g) is None:
            public_left.append(g)
            continue
        public[g] = e
        cells[g] = win[(b'CELL', g)]
        if e.ctx[0] is not None:
            wg = plugins[e.pi].gid(e.ctx[0])
            worlds[wg] = win[(b'WRLD', wg)]
    public_added = set(cells) - had
    floor_cells -= set(hold_cells)
    pick_cells -= set(hold_cells)
    hold_only_cells -= set(hold_cells)
    seam_cells -= set(hold_cells)
    sack_cells -= set(hold_cells)
    new_seam_cells -= set(hold_cells)
    wreckage_cells -= set(hold_cells)

    # 5. The re-costed smith recipes (#613).
    with open(RECOST, encoding='utf-8') as f:
        recipes = recost_entries(json.load(f), plugins, win)

    # 8. The recipes moved to their trade's bench (#3120). One a never-copied
    # plugin has, or wins, is moved in each person's game instead.
    with open(RECIPES, encoding='utf-8') as f:
        moves, moved_in_game = move_entries(json.load(f), plugins, win, canon, blocked, carries)

    # 8b. The charcoal and the handle (#1398, #6726): every forge, skyforge
    # and smelter recipe takes the charcoal its grade asks for, and a hafted
    # one the Tool Handle, in its record, so the game's own list shows them
    # and takes them (Patrick's B on #6726). One a never-copied plugin has,
    # or wins, takes them in each person's game instead, from
    # RECIPES_SET_IN_GAME, which Build-Recost.py writes.
    with open(FUEL, encoding='utf-8') as f:
        fuel = json.load(f)
    fuels, fueled_in_game = fuel_entries(fuel, gamemode_tables.read('RECIPES_SET_IN_GAME', tables_dir),
                                         plugins, win, canon, blocked, carries)

    # 9. The recipes freed of Skyrim's perks (#4826).
    perk_recipes, perk_stats = perk_entries(plugins, win, canon, blocked, perks_off)

    # 11. The recipes the policy hides (#4509): PlayFluteLuteDrum.esp's three
    # that turn Skyrim's instruments into its weapons. That plugin loads after
    # Thornswood-Content.esp, so only a copy here can keep them off a bench.
    ordinary = ordinary_commission_entries(policy, plugins, win, blocked)
    hidden = hidden_entries(policy, plugins, win, canon, blocked)
    # Stable five-master Content shells acquire their real, full-load-order
    # inputs only here. Their source row is the kept recipe, never an upgrade
    # or cut duplicate. The same source plan is applied by Build-RecipeTable.
    with open(RECIPES, encoding='utf-8') as f:
        recipe_catalogue = json.load(f)['recipes']
    with open(FOOD_GROUPS, encoding='utf-8') as f:
        food_groups = json.load(f)
    with open(MOD_TOMES, encoding='utf-8') as f:
        mod_tome_list = json.load(f)
    with open(MOD_GOODS, encoding='utf-8') as f:
        mod_good_list = json.load(f)
    cut_sources = {ref_key(key) for key, row in recipe_catalogue.items() if row.get('book') == 'cut'}
    seasoned = seasoned_recipe_entries(food_groups, plugins, win, cut_sources)
    for row in seasoned:
        if plugins[row['sourceEntry'].pi].name.lower() in blocked:
            raise SystemExit('STOP. a seasoned recipe copies a prohibited source. Nothing was written.')
    mod_tomes = mod_tome_entries(mod_tome_list, plugins, win)
    mod_goods = mod_good_entries(mod_good_list, plugins, win)

    # 6. Nothing is copied out of a plugin the policy never copies from
    # (notCopiedFrom, above) but what it carries; anything else it would
    # contribute stops the build, and so does a carried record not needed.
    # A re-costed recipe is a copy of its record too, so one that is a
    # never-copied plugin's own, or won by one, stops it unless carried
    # (Build-Recost.py lists those under notCopied instead).
    held = sorted('%s %s (won by %s)%s' % (e.tag.decode(), desc_of(plugins[e.pi].gid(e.fid), canon),
                                           plugins[e.pi].name, placed(e))
                  for e in placed_overrides + qentries + [e for e, _ in qprops + scripts_off] +
                  [e for e, _, _ in hold_locs] + summons + frost_slows + [row['entry'] for row in learned] +
                  [e for e, _, _ in silent_topics]
                  if plugins[e.pi].name.lower() in blocked)
    for e, row in recipes:
        g = plugins[e.pi].gid(e.fid)
        if (plugins[e.pi].name.lower() in blocked or row['recipe'].split(':', 1)[1].lower() in blocked) \
                and not carries(b'COBJ', g):
            held.append('COBJ %s (re-costed by recost.json, won by %s)' % (desc_of(g, canon), plugins[e.pi].name))
    swapped = []
    for kind, table in ((b'CELL', cells), (b'WRLD', worlds)):
        for g, e in list(table.items()):
            if plugins[e.pi].name.lower() not in blocked or carries(kind, g):
                continue
            prev = under(e, kind, g)
            if prev is None:
                held.append('%s %s (only %s has it)' % (kind.decode(), desc_of(g, canon), plugins[e.pi].name))
                continue
            table[g] = prev
            swapped.append((kind, g, e, prev))
    stale = [carried[k] for k in sorted(set(carried) - used)]

    # Two passes over the same copies: names first, then numbers.
    rn = Renumber()

    def copies():
        out = {'achr': [], 'refr': [], 'new': [], 'cell': {}, 'wrld': {}, 'qust': [], 'lctn': [], 'cobj': [],
               'alch': [], 'armo': [], 'weap': [], 'race': [], 'hdpt': [], 'acti': [], 'npc_': [],
               'spel': [riekling_ability_override(plugins, race_records, rn, strings)],
               'furn': [throne_override(plugins, entry, edid, rn, strings) for entry, edid in thrones] +
                       [child_bed_override(plugins, child, adult, edid, rn, strings)
                        for child, adult, edid in child_beds],
               'mgef': [summon_override(plugins, entry, rn, strings) for entry in summons] +
                       [frost_slow_override(plugins, win, entry, rn, strings) for entry in frost_slows],
               'dial': [silent_topic(plugins, entry, rn, strings) for entry, _, _ in silent_topics],
               'mesg': elysium_menus(plugins, win, rn, strings)}
        out['spel'].extend(learned_spell_override(plugins, row, rn, strings) for row in learned)
        if body_bases:
            placements, satchel = quest_satchels(plugins, win, rn, blocked)
            out['refr'].extend(placements)
            out['cont'] = [satchel]
        candlelight = harmugstahl_light_ref(rn.gid(HARMUGSTAHL_CHEST_LIGHT), chest_light_pos)
        out['new'].append((rn.own(HARMUGSTAHL_CHEST_LIGHT_ID), 0, candlelight, chest_light_cell, HARMUGSTAHL))
        daynas_base = rn.own(IVORY_CLAW_SOURCE_BASE)
        out['acti'].append((daynas_base, 0, ivory_claw_source_base(plugins, ivory_claw), ivory_claw))
        out['new'].append((rn.own(IVORY_CLAW_SOURCE_REF), 0, ivory_claw_source_ref(daynas_base, daynas_source_pos),
                           daynas_cell, FOLGUNTHUR))
        for tag, row in color_overrides(colors, starting_spells, rieklings, plugins, rn, strings):
            out[tag.decode('ascii').lower()].append(row)
        for e, pairs, what in foods:
            src = plugins[e.pi]
            cooked = copy_record(src, e, rn, strings, what, pairs)
            out['alch'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                pack_subrecords(cooked), e))
        for e, row, kw in armours:
            src = plugins[e.pi]
            what = '%s ARMO %s' % (src.name, row['armour'])
            out['armo'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                pack_subrecords(armour_with_keyword(src, e, rn, strings, kw, what)), e))
        for e, row in rated:
            src = plugins[e.pi]
            what = '%s %s %s' % (src.name, e.tag.decode(), row['record'])
            out[e.tag.decode().lower()].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                                pack_subrecords(rated_record(src, e, rn, strings, row, what)), e))
        for e in gates:
            src = plugins[e.pi]
            what = '%s REFR 0x%08X' % (src.name, e.fid)
            keep = []
            for t, b in subrecords(src.data(e)):
                if t in GATE_DROP:
                    continue
                if t in GATE_FID_FIRST:
                    if len(b) < 4:
                        raise SystemExit('STOP. %s %s is too short for a form id. Nothing was written.'
                                         % (what, t.decode()))
                    b = struct.pack('<I', rn.one(src, struct.unpack_from('<I', b, 0)[0], what)) + b[4:]
                elif t not in GATE_PLAIN:
                    raise SystemExit('STOP. %s carries %s, which this does not know how to copy. '
                                     'Nothing was written.' % (what, t.decode()))
                keep.append((t, b))
            out['refr'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                pack_subrecords(keep), e))
        source = plugins[ysgramor_gate.pi]
        gate_flags = (ysgramor_gate.flags & ~COMPRESSED) | DISABLED
        gate_data = ysgramor_entrance_data(source, ysgramor_gate, rn.gid(YSGRAMOR_ENTRANCE_BASE))
        out['refr'].append((rn.gid(YSGRAMOR_ENTRANCE_GATE), gate_flags, gate_data, ysgramor_gate))
        box_data = harmugstahl_collision_data(plugins[harmugstahl_box.pi], harmugstahl_box,
                                              rn.gid(HARMUGSTAHL_LAST_GATE))
        out['refr'].append((rn.gid(HARMUGSTAHL_COLLISION), harmugstahl_box.flags & ~COMPRESSED, box_data,
                            harmugstahl_box))
        for e, kind in riftweald_copies:
            src = plugins[e.pi]
            pairs = riftweald.copy_pairs(src, subrecords(src.data(e)), rn, kind)
            flags = e.flags & ~COMPRESSED
            if kind == 'bar':
                flags |= DISABLED
            out['refr'].append((rn.one(src, e.fid, 'Riftweald'), flags, pack_subrecords(pairs), e))
        for e, mode in cistern_copies:
            src = plugins[e.pi]
            pairs = cistern_passage.copy_pairs(src, subrecords(src.data(e)), rn, mode)
            out['refr'].append((rn.one(src, e.fid, 'Cistern passage'), cistern_passage.flags(e, mode),
                                pack_subrecords(pairs), e))
        for e, mode in kolbjorn_copies:
            src = plugins[e.pi]
            what = 'Kolbjorn Barrow %x' % e.fid
            out['refr'].append((rn.one(src, e.fid, what), kolbjorn_dig.flags(e, mode),
                                pack_subrecords(kolbjorn_dig.fields_of(copy_record(src, e, rn, strings, what), mode, rn.gid)), e))
        for e, mode in sanctuary_copies:
            src = plugins[e.pi]
            what = 'Dawnstar Sanctuary %x' % e.fid
            out['refr'].append((rn.one(src, e.fid, what), dawnstar_sanctuary.flags(e, mode),
                                pack_subrecords(copy_record(src, e, rn, strings, what)), e))
        for e in kept_off_copies:
            src = plugins[e.pi]
            what = 'kept switched off %x' % e.fid
            out['refr'].append((rn.one(src, e.fid, what), kept_switch_offs.flags(e),
                                pack_subrecords(copy_record(src, e, rn, strings, what)), e))
        for e, how in quest_gate_copies:
            src = plugins[e.pi]
            what = 'quest gate %x' % e.fid
            flags, pairs = quest_gates.changed(how, e.flags, copy_record(src, e, rn, strings, what))
            out['refr'].append((rn.one(src, e.fid, what), flags, pack_subrecords(pairs), e))
        for e in claimable_entries:
            src = plugins[e.pi]
            pairs = claimable_doors.copy_pairs(src, subrecords(src.data(e)), rn)
            out['refr'].append((rn.one(src, e.fid, 'claimable door'), e.flags & ~COMPRESSED,
                                pack_subrecords(pairs), e))
        for e in authored_entries:
            src = plugins[e.pi]
            pairs = authored_doors.copy_pairs(src, subrecords(src.data(e)), rn)
            out['refr'].append((rn.one(src, e.fid, 'authored door default'), e.flags & ~COMPRESSED,
                                pack_subrecords(pairs), e))
        for e in actors:
            src = plugins[e.pi]
            what = '%s ACHR 0x%08X' % (src.name, e.fid)
            keep = []
            for t, b in subrecords(src.data(e)):
                if t == b'NAME':
                    keep.append((t, struct.pack('<I', rn.one(src, struct.unpack('<I', b)[0], what))))
                elif t in (b'EDID', b'DATA'):
                    keep.append((t, b))
            if [t for t, _ in keep] not in ([b'NAME', b'DATA'], [b'EDID', b'NAME', b'DATA']):
                raise SystemExit('STOP. %s does not have its base and its position. Nothing was written.'
                                 % what)
            fid = rn.one(src, e.fid, what)
            flags = (e.flags & ~(COMPRESSED | DELETED)) | DISABLED
            out['achr'].append((fid, flags, pack_subrecords(keep), e))
        # A leveled spot (#7482): the winning record as it stands, with the
        # picked creature as its base.
        for obj, e, template in spot_heads:
            src = plugins[e.pi]
            what = '%s NPC_ 0x%08X' % (src.name, e.fid)
            out['npc_'].append((rn.own(obj), e.flags & ~COMPRESSED,
                                pack_subrecords(spot_head(src, e, template, rn, strings, what)), e))
        # Switched off, like every kept actor (#8886).
        for e, base, _ in picks:
            src = plugins[e.pi]
            what = '%s ACHR 0x%08X' % (src.name, e.fid)
            out['achr'].append((rn.one(src, e.fid, what), (e.flags & ~COMPRESSED) | DISABLED,
                                pack_subrecords(kept_off(picked_spot(src, e, base, rn, strings, what))), e))
        # A kept actor (#8886): the winning record as it stands, switched
        # off, with no enable parent.
        for e in kept:
            src = plugins[e.pi]
            what = '%s ACHR 0x%08X' % (src.name, e.fid)
            out['achr'].append((rn.one(src, e.fid, what), (e.flags & ~COMPRESSED) | DISABLED,
                                pack_subrecords(kept_off(copy_record(src, e, rn, strings, what))), e))
        # A floor item the same way: its base and its place, nothing else.
        # The same format disables hold-only resources and estate displays.
        for _, e, _ in floor + hold_off + elysium_off:
            src = plugins[e.pi]
            what = '%s REFR 0x%08X' % (src.name, e.fid)
            keep = []
            for t, b in subrecords(src.data(e)):
                if t == b'NAME':
                    keep.append((t, struct.pack('<I', rn.one(src, struct.unpack('<I', b)[0], what))))
                elif t in (b'EDID', b'DATA'):
                    keep.append((t, b))
            if [t for t, _ in keep] not in ([b'NAME', b'DATA'], [b'EDID', b'NAME', b'DATA']):
                raise SystemExit('STOP. %s does not have its base and its position. Nothing was written.'
                                 % what)
            flags = (e.flags & ~(COMPRESSED | DELETED)) | DISABLED
            out['refr'].append((rn.one(src, e.fid, what), flags, pack_subrecords(keep), e))
        # A seam turned to an ordinary ore (#7477): the same placement, with
        # the other ore's vein as its base. Its place, its scale, its location
        # and its enable parent are its own; nothing else of it is copied,
        # since the vein's base carries what the server works.
        for g, e, kind, (_, base) in hold_swap + rare_swap:
            src = plugins[e.pi]
            what = '%s REFR 0x%08X' % (src.name, e.fid)
            keep = []
            for t, b in subrecords(src.data(e)):
                if t == b'NAME':
                    keep.append((t, struct.pack('<I', rn.gid(base))))
                elif t in (b'XLCN', b'XESP'):
                    keep.append((t, struct.pack('<I', rn.one(src, struct.unpack_from('<I', b, 0)[0], what)) + b[4:]))
                elif t in (b'EDID', b'XSCL', b'DATA'):
                    keep.append((t, b))
            if b'NAME' not in [t for t, _ in keep] or b'DATA' not in [t for t, _ in keep]:
                raise SystemExit('STOP. %s does not have its base and its position. Nothing was written.'
                                 % what)
            out['refr'].append((rn.one(src, e.fid, what), e.flags & ~(COMPRESSED | DELETED), pack_subrecords(keep),
                                e))
        # A new seam (#7477): this plugin's own record, in its cell's
        # temporary children, with its vein, its place, its turn and its
        # scale, and nothing else. The seam it was measured from is the
        # record the recipe reads it against.
        # A scenery sack (#9500): the placement as it stands, with its
        # container as its base.
        for g, e, static, cont in sacks:
            out['refr'].append(scenery_sack_override(plugins, e, cont, rn, strings))
        for row, cg, host, template, (name, base) in new_seams:
            pairs = [(b'NAME', struct.pack('<I', rn.gid(base)))]
            if row['scale'] != 1:
                pairs.append((b'XSCL', struct.pack('<f', row['scale'])))
            pairs.append((b'DATA', struct.pack('<6f', *(list(row['pos']) + list(row['rot'])))))
            out['new'].append((rn.own(row['id']), 0, pack_subrecords(pairs), template, cg))
        # The Dwemer wreckage (#8415): this plugin's own record, in its cell's
        # temporary children, the content plugin's wreckage vein at the place
        # and heading the table gives, and nothing else. The scrap it stands
        # in place of is the record the recipe reads it against.
        for row, cg, scrap in wreckage:
            pairs = [(b'NAME', struct.pack('<I', rn.gid(DWEMER_WRECKAGE_BASE))),
                     (b'DATA', struct.pack('<6f', *(list(row['pos']) + list(row['rot']))))]
            out['new'].append((rn.own(row['id']), 0, pack_subrecords(pairs), scrap, cg))
        for g, e in cells.items():
            src = plugins[e.pi]
            what = '%s CELL 0x%08X' % (src.name, e.fid)
            pairs = copy_record(src, e, rn, strings, what)
            if g in hold_cells:
                le = hold_cells[g][1]
                pairs = set_field(pairs, b'XLCN', struct.pack('<I', rn.one(plugins[le.pi], le.fid, what)),
                                  CELL_BEFORE_XLCN)
            if g in public:
                pairs = made_public(pairs)
            pairs = company_name(b'CELL', g, pairs)
            out['cell'][g] = (rn.one(src, e.fid, what), e.flags & ~COMPRESSED, pack_subrecords(pairs), e)
        for key, e in company_locs.items():
            src = plugins[e.pi]
            what = COMPANY_PLACES[(b'LCTN', key)]
            pairs = company_name(b'LCTN', key, copy_record(src, e, rn, strings, what))
            out['lctn'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED, pack_subrecords(pairs), e))
        for e, pe, row in hold_locs:
            src = plugins[e.pi]
            what = '%s LCTN 0x%08X' % (src.name, e.fid)
            pairs = copy_record(src, e, rn, strings, what)
            pairs = set_field(pairs, b'PNAM', struct.pack('<I', rn.one(plugins[pe.pi], pe.fid, what)),
                              LCTN_BEFORE_PNAM)
            out['lctn'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED, pack_subrecords(pairs), e))
        for g, e in worlds.items():
            src = plugins[e.pi]
            what = '%s WRLD 0x%08X' % (src.name, e.fid)
            pairs = company_name(b'WRLD', g, copy_record(src, e, rn, strings, what))
            out['wrld'][g] = (rn.one(src, e.fid, what), e.flags & ~COMPRESSED, pack_subrecords(pairs), e)
        for e in qentries:
            src = plugins[e.pi]
            what = '%s QUST 0x%08X' % (src.name, e.fid)
            pairs = copy_record(src, e, rn, strings, what)
            pairs = stop_quest(pairs, what)
            out['qust'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                pack_subrecords(pairs), e))
        voice = win.get((b'QUST', WEREWOLF_VOICE_QUEST))
        if voice is None or voice.flags & DELETED or voice in qentries:
            raise SystemExit('STOP. The retained werewolf voice quest is missing or disabled. Nothing was written.')
        src = plugins[voice.pi]
        what = 'CreatureDialogueWerewolf'
        pairs = copy_record(src, voice, rn, strings, what)
        out['qust'].append((rn.one(src, voice.fid, what), voice.flags & ~COMPRESSED,
                            pack_subrecords(werewolf_voice_only(pairs)), voice))
        for e, row in qprops:
            src = plugins[e.pi]
            what = '%s QUST 0x%08X' % (src.name, e.fid)
            pairs = set_properties(copy_record(src, e, rn, strings, what), row, what)
            out['qust'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                pack_subrecords(pairs), e))
        for e, row in scripts_off:
            src = plugins[e.pi]
            what = '%s QUST 0x%08X' % (src.name, e.fid)
            pairs = without_script(copy_record(src, e, rn, strings, what), row['script'], what)
            out['qust'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                pack_subrecords(pairs), e))
        # A recipe re-costed, moved, freed of its perks, hidden and given its
        # charcoal and handle is one record carrying all five.
        cobjs = collections.OrderedDict()
        for e, row in recipes:
            cobjs.setdefault((e.pi, e.fid), [e, None, None, False, False, None])[1] = row
        for e, kw, row in moves:
            cobjs.setdefault((e.pi, e.fid), [e, None, None, False, False, None])[2] = kw
        for key, e in ordinary.items():
            cobjs.setdefault(key, [e, None, None, False, False, None])
        for e in perk_recipes:
            cobjs.setdefault((e.pi, e.fid), [e, None, None, False, False, None])[3] = True
        for e, row in hidden:
            cobjs.setdefault((e.pi, e.fid), [e, None, None, False, False, None])[4] = True
        for e, add, desc in fuels:
            cobjs.setdefault((e.pi, e.fid), [e, None, None, False, False, None])[5] = add
        for e, cost, kw, perks, hide, add in cobjs.values():
            src = plugins[e.pi]
            what = '%s COBJ 0x%08X' % (src.name, e.fid)
            pairs = copy_record(src, e, rn, strings, what)
            if cost is not None:
                pairs = recount(pairs, cost)
            if kw is not None:
                pairs = rebench(pairs, struct.pack('<I', rn.gid(kw)), what)
            if perks:
                pairs = without_perks(pairs, what)
            if (e.pi, e.fid) in ordinary:
                pairs = without_quest_groups(pairs, what)
            if hide:
                pairs = hide_recipe(pairs, what)
            if add is not None:
                pairs = add_inputs(pairs, [(rn.gid(ref_key(item)), n) for item, n in add], what)
            out['cobj'].append((rn.one(src, e.fid, what), e.flags & ~COMPRESSED,
                                pack_subrecords(pairs), e))
        for row in seasoned:
            e = row['sourceEntry']
            pairs = seasoned_recipe_pairs(row, plugins, rn, strings)
            # The target belongs to Content; provenance stays with the exact
            # source entry so the recipe copies that author's bytes locally.
            out['cobj'].append((rn.gid(ref_key(row['recipe'])), row['shellEntry'].flags & ~COMPRESSED,
                                pack_subrecords(pairs), e))
        for row in mod_tomes:
            # The shell is Content's, so the copy's provenance is the shell:
            # every byte the override adds is Thornswood's own numbers.
            out['cobj'].append((rn.gid(ref_key(row['recipe'])), row['shellEntry'].flags & ~COMPRESSED,
                                pack_subrecords(mod_tome_pairs(row, rn)), row['shellEntry']))
        for row in mod_goods:
            out['cobj'].append((rn.gid(ref_key(row['recipe'])), row['shellEntry'].flags & ~COMPRESSED,
                                pack_subrecords(mod_good_pairs(row, rn)), row['shellEntry']))
        return out

    copies()
    rn.named.add('skyrim.esm')  # NEVER_TRUE names Gold001
    rn.masters = [n.lower() for n in order if n.lower() in rn.named]
    # A swapped cell or world is right only if the never-copied plugin's own
    # record says nothing the one below does not: then nothing of it is lost
    # and nothing of it is handed on. Compared field by field in this plugin's
    # numbering, names written out.
    differs = []
    for kind, g, e, prev in swapped:
        what = '%s %s' % (kind.decode(), desc_of(g, canon))
        try:
            changed = parent_changes(plugins[e.pi], e, plugins[prev.pi], prev, rn, strings, what)
        except (ValueError, SystemExit) as x:
            changed = ['names a record no copy here names (%s)' % str(x).split('\n')[0][:80]]
        if changed:
            differs.append('%s: %s changes it from %s (%s)' % (what, plugins[e.pi].name, plugins[prev.pi].name,
                                                                ', '.join(changed)))
    if held or differs or stale:
        raise SystemExit('STOP. %d record(s) the plugin would copy are won by a plugin the policy never '
                         'copies from (notCopiedFrom):\n  %s\n%d record(s) are changed by one, so neither its '
                         'record nor the one below is right to copy:\n  %s\n%d record(s) the policy carries '
                         'from one are not needed by this build (take them off carried):\n  %s\n'
                         'Decide them on #3077. Nothing was written.'
                         % (len(held), '\n  '.join(sorted(held)[:60]) or 'none',
                            len(differs), '\n  '.join(sorted(differs)[:60]) or 'none',
                            len(stale), '\n  '.join(stale) or 'none'))
    made = copies()
    masters = [canon[m] for m in rn.masters]
    plugin = write_plugin(made, masters, plugins, rn)
    recipe, recipe_stats = make_recipe(plugin, made, plugins)
    manifest = {
        'version': 1,
        'builtBy': 'scripts/mods/Build-LastPlugin.py',
        'issue': 2468,
        'plugin': {'name': PLUGIN, 'size': len(plugin), 'sha256': hashlib.sha256(plugin).hexdigest()},
        'loadOrder': order,
        # The exact bytes every plugin in that order had when this was built
        # (#2486). The plugin copies their winning records, so it is only
        # right for these bytes: a release (Ship-Rules.ps1,
        # Get-ShipLastPluginProblem) and the build check
        # (tests/test-2468-last-plugin.js, against the collection's record)
        # refuse it for any other.
        'builtAgainst': [{'name': p.name, 'size': len(p.buf),
                          'sha256': hashlib.sha256(p.buf).hexdigest()} for p in plugins],
        'masters': masters,
        'counts': {'actorsOff': len(refs['disabled']), 'cells': len(made['cell']),
                   'worlds': len(made['wrld']), 'questsStopped': len(quests_cut),
                   'modQuestsStopped': len(mod_stopped), 'talkQuestsStopped': len(talk_stopped),
                   'topicsSilenced': len(silent_topics),
                   'questsKept': len(quests_kept), 'gatesUnlocked': len(gates),
                   'placeLocations': len(hold_locs), 'placeRooms': len(hold_cells),
                   'recipesRecosted': len(recipes), 'recipesMoved': len(moves),
                   'recipesMovedInGame': len(moved_in_game), 'questScriptProperties': len(qprops),
                   'questScriptsOff': len(scripts_off),
                   'recipesPerksOff': len(perk_recipes), 'recipesFueled': len(fuels),
                   'recipesFueledInGame': len(fueled_in_game),
                   **{name: len(rows) for name, rows in authored_summary.items()}},
        'refs': {k: sorted(v, key=ref_key) for k, v in refs.items()},
        'ysgramorGateOff': desc_of(YSGRAMOR_ENTRANCE_GATE, canon),
        'questSatchels': [desc_of(key, canon) for key in (MARKARTH_BODY, TEDRIL_ROPE)] if body_bases else [],
        'corpseModelsOff': sorted(desc_of(g, canon) for g, _, kind in floor if kind == CORPSE_KIND),
        # The leveled spots (#7482): each placement, the list's head it
        # placed, and the creature the catalogue picked, which it places here.
        'leveledSpots': {'picked': sorted(pick_rows, key=lambda r: ref_key(r['ref'])),
                         'cellsAdded': len(pick_cells),
                         # This plugin's own copies of the chains' NPCs
                         # (#9465): each copy, the NPC it copies and its
                         # template, the next copy or the picked creature.
                         'heads': [{'id': '%x:%s' % (obj, PLUGIN),
                                    'copies': desc_of(plugins[e.pi].gid(e.fid), canon),
                                    'template': ('%x:%s' % (t[1], PLUGIN) if t[0] == PLUGIN.lower()
                                                 else desc_of(t, canon))}
                                   for obj, e, t in spot_heads]},
        # The kept actors (#8886): every placement the catalogue keeps,
        # switched off here; the server makes them, each game takes them.
        'keptOff': {'refs': sorted(kept_rows, key=ref_key), 'cellsAdded': len(kept_cells)},
        'gatesUnlocked': [desc_of(g, canon) for g in GATES],
        'riftwealdUnlocked': list(riftweald.policy_refs(policy)),
        'cisternPassage': cistern_passage.receipt(policy),
        'kolbjornDig': kolbjorn_dig.receipt(policy),
        'dawnstarSanctuary': dawnstar_sanctuary.receipt(policy),
        'keptSwitchOffs': kept_switch_offs.receipt(policy),
        'questGates': quest_gates.receipt(policy),
        'claimableDoorsUnlocked': [desc_of(plugins[e.pi].gid(e.fid), canon) for e in claimable_entries],
        **authored_summary,
        'elysiumEstate': {
            'displaysOff': [desc_of(key, canon) for key, _, _ in elysium_off],
            'menus': [desc_of((ELYSIUM, obj), canon) for obj in ELYSIUM_OPTIONS],
        },
        # talkStopped are the mods' quests stopped because somebody in them
        # speaks (#9995), and silentTopics the topics with words taken out of
        # the kept quests.
        'quests': {'stopped': quests_cut, 'kept': quests_kept, 'modStopped': mod_stopped,
                   'talkStopped': talk_stopped},
        'silentTopics': [{'topic': topic, 'quest': quest} for _, topic, quest in silent_topics],
        # The mod quests whose script properties are set here (#3101), each
        # with the plugin whose record it is a copy of.
        'questScriptProperties': qprop_rows,
        # The mod quests a script is taken off here (#8189).
        'questScriptsOff': [{'quest': desc_of(plugins[e.pi].gid(e.fid), canon), 'edid': row['edid'],
                             'script': row['script'], 'winner': plugins[e.pi].name} for e, row in scripts_off],
        # The places given a hold (#2551): each location's parent before and
        # after, and each room's location.
        'placeHolds': {'locations': [row for _, _, row in hold_locs],
                       'rooms': [hold_cells[g][2] for g in sorted(hold_cells)]},
        'arrivalTalk': arrival_talk(plugins, canon),
        # The smith recipes re-costed from game/data/recost.json (#613), each
        # input as [item, count it had, count it has here].
        'recost': [{'recipe': row['recipe'], 'editorId': row['editorId'],
                    'inputs': [[i['item'], i['count'], i['to']] for i in row['inputs']]}
                   for _, row in recipes],
        # The recipes moved to their trade's bench (#3120): from the bench
        # their mod put them at to the one recipes.json makes them at, here,
        # or in each person's game for a plugin never copied from.
        'benchMoves': [{'recipe': row['recipe'], 'editorId': row['editorId'], 'from': row['movedFrom'],
                        'to': row['bench']} for _, _, row in moves],
        'benchMovesInGame': moved_in_game,
        # The charcoal and the handle (#6726): each recipe given them here,
        # with what it takes on top, and each a never-copied plugin's game
        # gives them instead (RECIPES_SET_IN_GAME, Build-Recost.py).
        'fuel': [{'recipe': desc, 'add': [[item, n] for item, n in add]} for _, add, desc in fuels],
        'fuelInGame': fueled_in_game,
        # The recipes freed of Skyrim's perks (#4826), counted rather than
        # listed (there are thousands): how many recipes and conditions, by
        # the plugin whose record each copy is, which perks were tested and
        # how often, and the recipes a never-copied plugin keeps behind them.
        'perks': perk_stats,
        # The floor items switched off (#3077), counted rather than listed
        # (there are tens of thousands); refsSha256 is the sha256 of every one,
        # 'object id:plugin' sorted and joined by newlines, which
        # tests/test-3077-floor-items.js reads back out of the plugin itself.
        'floorItems': {
            'off': len(floor),
            'byType': dict(sorted(collections.Counter(k for _, _, k in floor).items())),
            'byWinner': dict(sorted(collections.Counter(plugins[e.pi].name for _, e, _ in floor).items())),
            'refsSha256': hashlib.sha256('\n'.join(sorted(desc_of(g, canon) for g, _, _ in floor))
                                         .encode('utf-8')).hexdigest(),
            'deleted': len(floor_rows['deleted']),
            'alreadyOff': len(floor_rows['alreadyOff']),
            # Placed by a plugin never copied from: not in the plugin, held
            # off by the server (the gamemode's HELD_BY_SERVER table).
            'heldByServer': sorted(desc_of(g, canon) for g, _ in by_server),
            'cellsAdded': len(floor_cells),
            'cellsAddedByWinner': dict(sorted(collections.Counter(plugins[cells[g].pi].name
                                                                  for g in floor_cells).items())),
        },
    }
    manifest['counts']['floorItemsOff'] = len(floor)
    # The hold-only plants and ores (#3150): each with how many of its
    # placements stand in its hold and stay, and how many stand outside it,
    # and every one switched off here, listed, with the ones left as they are
    # and the ones the server holds off. Only once the policy names one, so
    # a plugin built from a policy with no holdOnly is the one it was.
    if hold_rows:
        manifest['holdOnly'] = {
            'resources': [{'produce': r['produce'], 'name': r['name'], 'kind': r['kind'], 'hold': r['holdEdid'],
                           'bases': len(r['bases']), 'kept': hold_count[r['produce']]['kept'],
                           'outside': hold_count[r['produce']]['outside']} for r in hold_rows],
            'off': sorted(desc_of(g, canon) for g, _, _ in hold_off),
            'deleted': sorted(hold_left['deleted']),
            'alreadyOff': sorted(hold_left['alreadyOff']),
            'heldByServer': sorted(desc_of(g, canon) for g, _ in hold_server),
            'swapped': swapped_rows(hold_swap),
            'cellsAdded': len(hold_only_cells),
        }
        manifest['counts']['holdOnlyOff'] = len(hold_off)
        manifest['counts']['holdOnlySwapped'] = len(hold_swap)
    # The rare seams outside their one place (#1380), each turned to an
    # ordinary ore, and how many stay shut and why (#7477).
    manifest['onePlace'] = {
        'issue': 7477,
        'places': {name: sorted(desc_of(c, canon) for c in cs) for name, cs in sorted(rare_places.items())},
        'swapped': swapped_rows(rare_swap),
        'left': dict(sorted(rare_left.items())),
        'seamCellsAdded': len(seam_cells),
    }
    manifest['counts']['onePlaceSwapped'] = len(rare_swap)
    # The scenery sacks given their container (#9500), and the ones a later
    # plugin deleted.
    manifest['scenerySacks'] = {
        'issue': 9500,
        'opened': [{'ref': desc_of(g, canon), 'was': desc_of(static, canon), 'is': desc_of(cont, canon)}
                   for g, e, static, cont in sacks],
        'deleted': [desc_of(g, canon) for g in sacks_deleted],
        'cellsAdded': len(sack_cells),
    }
    manifest['counts']['scenerySacks'] = len(sacks)
    # The cells made public (#9515), so nobody is a trespasser in one.
    manifest['publicCells'] = {
        'issue': 9515,
        'cells': [desc_of(g, canon) for g in sorted(public)],
        'outdoors': sum(1 for e in public.values() if e.ctx[0] is not None),
        'cellsAdded': len(public_added),
        'left': [desc_of(g, canon) for g in public_left],
    }
    manifest['counts']['cellsMadePublic'] = len(public)
    # The new seams (#7477): each by its id here, its cell, and the ore it
    # was given, with the vein that ore has in its shape.
    manifest['newSeams'] = {
        'issue': 7477,
        'table': os.path.relpath(NEW_SEAMS, ROOT).replace(os.sep, '/'),
        'seams': [{'ref': '%x:%s' % (row['id'], PLUGIN), 'cell': desc_of(cg, canon), 'ore': name,
                   'base': desc_of(base, canon)} for row, cg, host, template, (name, base) in new_seams],
        'byOre': dict(sorted(collections.Counter(name for _, _, _, _, (name, _) in new_seams).items())),
        'cells': len({cg for _, cg, _, _, _ in new_seams}),
        'cellsAdded': len(new_seam_cells),
    }
    manifest['counts']['newSeams'] = len(new_seams)
    manifest['counts']['spotHeadIdsLeft'] = head_ids_left
    # The Dwemer wreckage (#8415): each by its id here, its cell and the scrap
    # it stands in place of.
    manifest['dwemerWreckage'] = {
        'issue': 8415,
        'table': os.path.relpath(DWEMER_WRECKAGE, ROOT).replace(os.sep, '/'),
        'base': '%x:%s' % (DWEMER_WRECKAGE_BASE[1], 'Thornswood-Content.esp'),
        'wreckage': [{'ref': '%x:%s' % (row['id'], PLUGIN), 'cell': desc_of(cg, canon),
                      'from': desc_of(plugins[scrap.pi].gid(scrap.fid), canon)} for row, cg, scrap in wreckage],
        'cells': len({cg for _, cg, _ in wreckage}),
        'cellsAdded': len(wreckage_cells),
    }
    manifest['counts']['dwemerWreckage'] = len(wreckage)
    manifest['harmugstahlChestLight'] = {
        'ref': '%x:%s' % (HARMUGSTAHL_CHEST_LIGHT_ID, PLUGIN),
        'chest': desc_of(HARMUGSTAHL_CHEST, canon),
        'pos': list(chest_light_pos),
    }
    manifest['harmugstahlCollision'] = {
        'ref': desc_of(HARMUGSTAHL_COLLISION, canon),
        'enableParent': desc_of(HARMUGSTAHL_LAST_GATE, canon),
    }
    manifest['folgunthurIvoryClaw'] = {
        'base': '%x:%s' % (IVORY_CLAW_SOURCE_BASE, PLUGIN),
        'ref': '%x:%s' % (IVORY_CLAW_SOURCE_REF, PLUGIN),
        'positionSource': desc_of(DAYNAS_BODY, canon),
        'pos': list(daynas_source_pos),
    }
    manifest['removedRaceSpells'] = {desc_of(race, canon): sorted(desc_of(spell, canon) for spell in dropped)
                                     for race, dropped in starting_spells.items()}
    # The recipe each machine builds the plugin from (#2791): its bytes, how
    # many plugins and string tables it reads, and how much of the plugin
    # it writes as Thornswood's own (headers, renumbered form ids, the
    # build's own values) rather than copying from those.
    manifest['recipe'] = {'name': os.path.basename(RECIPE), 'size': len(recipe),
                          'sha256': hashlib.sha256(recipe).hexdigest(),
                          'sources': recipe_stats['sources'], 'records': recipe_stats['records'],
                          'ownBytes': recipe_stats['litBytes'],
                          'ownBytesInRecords': recipe_stats['litInRecords'],
                          'addedSubrecords': dict(sorted(recipe_stats['addedSubrecords'].items()))}
    # The cells and worlds a never-copied plugin wins, copied from the plugin
    # below it, whose record that plugin does not change (step 6), and the
    # records the policy carries from it.
    manifest['notCopiedFrom'] = {
        'plugins': sorted(row['plugin'] for row in policy.get('notCopiedFrom', [])),
        'takenFromBelow': sorted('%s %s from %s, not %s' % (k.decode(), desc_of(g, canon), plugins[p.pi].name,
                                                            plugins[e.pi].name) for k, g, e, p in swapped),
        'carried': sorted(carried[k] for k in used),
    }
    manifest['seasonedRecipes'] = [{key: row[key] for key in ('recipe', 'source', 'item', 'extra')} for row in seasoned]
    manifest['counts']['seasonedRecipes'] = len(seasoned)
    manifest['modTomeRecipes'] = [{key: row[key] for key in ('recipe', 'tome', 'rank')} for row in mod_tomes]
    manifest['counts']['modTomeRecipes'] = len(mod_tomes)
    manifest['modGoodRecipes'] = [{key: row[key] for key in ('recipe', 'makes')} for row in mod_goods]
    manifest['counts']['modGoodRecipes'] = len(mod_goods)
    manifest['armourMaterials'] = [{'armour': row['armour'], 'editorId': edid_of(plugins, e), 'name': row.get('name', ''),
                                    'wonBy': plugins[e.pi].name, 'keyword': row['keyword'],
                                    'keywordId': desc_of(kw, canon)} for e, row, kw in armours]
    manifest['counts']['armourMaterials'] = len(armours)
    manifest['ratings'] = [{'record': row['record'], 'type': e.tag.decode(), 'editorId': edid_of(plugins, e),
                            'name': row.get('name', ''), 'wonBy': plugins[e.pi].name, 'stat': stat_wanted(row)}
                           for e, row in rated]
    manifest['counts']['ratings'] = len(rated)
    # The summoning effects made Script effects (#9538), each with the
    # creature it names, which the server makes (game/gamemode/summons.ts).
    manifest['summons'] = {
        'issue': 9538,
        'effects': [{'effect': desc_of(plugins[e.pi].gid(e.fid), canon), 'editorId': edid_of(plugins, e),
                     'wonBy': plugins[e.pi].name,
                     'creature': desc_of(plugins[e.pi].gid(struct.unpack_from(
                         '<I', dict(subrecords(plugins[e.pi].data(e)))[b'DATA'], MGEF_ASSOCIATED)[0]), canon)}
                    for e in summons],
    }
    manifest['counts']['summonsMadeScript'] = len(summons)
    manifest['frostSlows'] = {
        'issue': 10536, 'speed': FROST_SLOW,
        'effects': [{'effect': desc_of(plugins[e.pi].gid(e.fid), canon), 'editorId': edid_of(plugins, e),
                     'wonBy': plugins[e.pi].name} for e in frost_slows],
    }
    manifest['counts']['frostSlows'] = len(frost_slows)
    # The learned spells made to last or brought down in price (#10542).
    manifest['learnedSpells'] = {
        'issue': 10542, 'seconds': SUMMON_SECONDS, 'noviceCost': NOVICE_COST,
        'spells': [{'spell': desc_of(plugins[row['entry'].pi].gid(row['entry'].fid), canon),
                    'editorId': edid_of(plugins, row['entry']), 'wonBy': plugins[row['entry'].pi].name,
                    'cost': row['cost'], 'costWas': row['was'], 'secondsWere': row['lasts']} for row in learned],
    }
    manifest['counts']['learnedSpells'] = len(learned)
    return plugin, manifest, recipe


def make_recipe(plugin, made, plugins):
    """The recipe for the plugin (scripts/mods/last_recipe.py, #2791), held
    to make these exact bytes back from the plugins and tables it read."""
    index = {}
    for tag, rows in ((b'RACE', made.get('race', [])), (b'HDPT', made.get('hdpt', [])),
                      (b'ACTI', made.get('acti', [])), (b'FURN', made.get('furn', [])),
                      (b'SPEL', made.get('spel', [])), (b'CONT', made.get('cont', [])),
                      (b'MGEF', made.get('mgef', [])),
                      (b'MESG', made.get('mesg', [])), (b'DIAL', made.get('dial', [])), (b'NPC_', made.get('npc_', [])),
                      (b'ACHR', made['achr']), (None, made['refr']), (b'CELL', made['cell'].values()),
                      (b'WRLD', made['wrld'].values()), (b'QUST', made['qust']), (b'LCTN', made['lctn']),
                      (b'COBJ', made['cobj']), (b'ALCH', made['alch']), (b'ARMO', made.get('armo', [])),
                      (b'WEAP', made.get('weap', []))):
        for fid, flags, data, e in rows:
            key = (tag or e.tag, fid)
            if key in index:
                raise SystemExit('STOP. the build made %s 0x%08X twice. Nothing was written.' % (key[0].decode(), fid))
            index[key] = (data, e)
    for fid, flags, data, e, cg in made.get('new', []):
        if (b'REFR', fid) in index:
            raise SystemExit('STOP. the build made REFR 0x%08X twice. Nothing was written.' % fid)
        index[(b'REFR', fid)] = (data, e)
    tables = {}
    for (name, kind), (fname, data) in RAW_TABLES.items():
        tables[(name, kind)] = (fname, data)
    try:
        recipe, stats = last_recipe.make(plugin, index, plugins, tables, PLUGIN)
        by_name = {p.name.lower(): p.buf for p in plugins}
        by_table = {fname.lower(): data for fname, data in tables.values()}
        again = last_recipe.apply(recipe, lambda n: by_name.get(n.lower()), lambda n: by_table.get(n.lower()))
    except last_recipe.RecipeError as x:
        raise SystemExit('STOP. the recipe for %s: %s. Nothing was written.' % (PLUGIN, x))
    if again != plugin:
        raise SystemExit('STOP. the recipe does not make %s back byte for byte. Nothing was written.' % PLUGIN)
    return recipe, stats


def is_perk_test(b):
    """Whether a CTDA's bytes are a HasPerk test (#4826)."""
    return len(b) >= 10 and struct.unpack_from('<H', b, 8)[0] == HAS_PERK


def perk_tests(pairs):
    """The indexes of the HasPerk conditions (#4826) among a record's
    subrecords, and whether any of them is joined to another condition by
    OR: its own OR flag, or the one of the condition before it."""
    at, joined, prev_or = [], False, False
    for i, (t, b) in enumerate(pairs):
        if t != b'CTDA':
            continue
        is_or = len(b) > 0 and bool(b[0] & CTDA_OR)
        if is_perk_test(b):
            at.append(i)
            if is_or or prev_or:
                joined = True
        prev_or = is_or
    return at, joined


def perk_drops(pairs):
    """The indexes of the conditions that come off a recipe (#4826): every
    OR group that holds a perk test, whole, since the test counts as passed
    and so does the group. A group is a run of conditions each joined to the
    next by its OR flag, ended by one without it (or by the last); a lone
    condition is a group of one. Groups are joined to each other by AND, so
    taking one out leaves the others meaning what they meant."""
    groups, cur = [], []
    for i, (t, b) in enumerate(pairs):
        if t != b'CTDA':
            continue
        cur.append(i)
        if not (len(b) > 0 and b[0] & CTDA_OR):
            groups.append(cur)
            cur = []
    if cur:
        groups.append(cur)
    return [i for g in groups if any(is_perk_test(pairs[j][1]) for j in g) for i in g]


def without_perks(pairs, what):
    """The recipe with every OR group that holds a HasPerk condition taken
    out (perk_drops), and the CIS1 and CIS2 that follow each of those
    conditions, and nothing else."""
    at = set(perk_drops(pairs))
    if not at:
        raise SystemExit('STOP. %s tests no perk. Nothing was written.' % what)
    out, drop = [], False
    for i, (t, b) in enumerate(pairs):
        if i in at:
            drop = True
            continue
        if drop and t in CTDA_TRAILERS:
            continue
        drop = False
        out.append((t, b))
    return out


def perk_recipes_copied(policy):
    """The never-copied plugins whose recipes that test a perk are copied all
    the same, to take the tests out (perkRecipesCopied on the plugin's
    notCopiedFrom row, #4826), lower case."""
    return frozenset(row['plugin'].lower() for row in policy.get('notCopiedFrom', [])
                     if row.get('perkRecipesCopied') is True)


def perks_kept(src_name, gid, blocked, perks_off):
    """Whether a winning recipe keeps its perk tests: it does when the plugin
    that wins it, or the one that made it, is never copied from and its row
    does not copy its perk recipes."""
    return any(n in blocked and n not in perks_off for n in (src_name.lower(), gid[0]))


def perk_entries(plugins, win, canon, blocked, perks_off=frozenset()):
    """Every winning recipe that tests one of Skyrim's perks (#4826): the
    entries copied here to take the tests out, and what the manifest says of
    them. One a never-copied plugin has or wins keeps its tests and is only
    counted, unless that plugin's row copies its perk recipes (perks_off).
    A perk test joined by OR takes its whole OR group off (perk_drops),
    counted under joinedGroups."""
    here = []
    joined_rows, joined_conditions = 0, 0
    by_plugin, perks, not_copied = collections.Counter(), collections.Counter(), collections.Counter()
    copied_anyway = collections.Counter()
    conditions = 0
    for (tag, gid), e in sorted(win.items()):
        if tag != b'COBJ' or e.flags & DELETED:
            continue
        src = plugins[e.pi]
        pairs = subrecords(src.data(e))
        at, is_joined = perk_tests(pairs)
        if not at:
            continue
        if perks_kept(src.name, gid, blocked, perks_off):
            not_copied[src.name] += 1
            continue
        if is_joined:
            joined_rows += 1
            joined_conditions += len(perk_drops(pairs)) - len(at)
        here.append(e)
        by_plugin[src.name] += 1
        for n in sorted({src.name.lower(), gid[0]} & blocked):
            copied_anyway[canon.get(n, n)] += 1
        conditions += len(at)
        for i in at:
            perks[desc_of(src.gid(struct.unpack_from('<I', pairs[i][1], 12)[0]), canon)] += 1
    stats = {'recipes': len(here), 'conditions': conditions,
             'joinedGroups': {'recipes': joined_rows, 'otherConditions': joined_conditions},
             'byWinner': dict(sorted(by_plugin.items())),
             'tested': dict(sorted(perks.items(), key=lambda kv: (-kv[1], kv[0]))),
             'notCopied': dict(sorted(not_copied.items())),
             'copiedFromNeverCopied': dict(sorted(copied_anyway.items()))}
    return here, stats


def move_entries(table, plugins, win, canon, blocked, carries):
    """The rows recipes.json moved to their trade's bench (#3120), each
    checked against its winning record: (winning entry, the keyword's
    (plugin, object id), row) for every one copied here, and for every one a
    never-copied plugin has or wins, what each person's game is handed
    (RECIPES_MOVED_IN_GAME): its output, the bench it moves from and to, and
    its inputs as the record asks them."""
    here, in_game = [], []
    for desc in sorted(table.get('recipes', {}), key=ref_key):
        row = table['recipes'][desc]
        if not row.get('movedFrom'):
            continue
        row = dict(row, recipe=desc)
        e = win.get((b'COBJ', ref_key(desc)))
        if e is None:
            raise SystemExit('STOP. recipes.json moves %s %s and no plugin has it. Rebuild recipes.json. '
                             'Nothing was written.' % (desc, row['editorId']))
        src = plugins[e.pi]
        pairs = subrecords(src.data(e))
        got = dict(pairs)
        edid = got.get(b'EDID', b'').rstrip(b'\x00').decode('latin1')
        bnam = got.get(b'BNAM')
        put = desc_of(src.gid(struct.unpack_from('<I', bnam, 0)[0]), canon) if bnam else ''
        if edid != row['editorId'] or put.lower() != row['movedFrom'].lower():
            raise SystemExit('STOP. %s in %s is not the recipe recipes.json moved (%s, at %s, and it is %s at %s). '
                             'Rebuild recipes.json. Nothing was written.'
                             % (desc, src.name, row['editorId'], row['movedFrom'], edid, put or 'no bench'))
        kw = ref_key(row['bench'])
        if kw[0] not in canon:
            raise SystemExit('STOP. %s moves to %s, and %s is not in the load order. Nothing was written.'
                             % (desc, row['bench'], row['bench'].split(':', 1)[1]))
        g = src.gid(e.fid)
        if (src.name.lower() in blocked or desc.split(':', 1)[1].lower() in blocked) and not carries(b'COBJ', g):
            in_game.append({'recipe': desc, 'editorId': edid, 'name': row.get('name', ''),
                            'out': desc_of(src.gid(struct.unpack_from('<I', got[b'CNAM'], 0)[0]), canon),
                            'from': row['movedFrom'], 'to': row['bench'],
                            'inputs': [[desc_of(src.gid(struct.unpack_from('<I', b, 0)[0]), canon),
                                        struct.unpack_from('<i', b, 4)[0]] for t, b in pairs if t == b'CNTO']})
        else:
            here.append((e, kw, row))
    return here, in_game


def fuel_entries(fuel, set_in_game, plugins, win, canon, blocked, carries):
    """The charcoal and the handle on every recipe fuel-by-recipe.json names
    (#1398, #6726): (winning entry, [(item key, count)] to add, desc) for
    every one copied here, and {recipe, add} for every one a never-copied
    plugin has or wins, which each person's game gives them from
    RECIPES_SET_IN_GAME. Stops when one of those is not there with the
    record's own inputs first and every item it takes on top."""
    here, in_game = [], []
    table = fuel.get('recipes') or {}
    grades, handle_item = fuel.get('grades') or [], fuel.get('handle')
    for desc in sorted(table, key=ref_key):
        grade, _, _, handle = table[desc]
        if grade not in (1, 2, 3, 4) or handle not in (0, 1) or len(grades) != 5 or not grades[grade] \
                or (handle and not handle_item):
            raise SystemExit('STOP. fuel-by-recipe.json gives %s grade %r and handle %r, or names no item for '
                             'them. Rebuild it with scripts/dev/Build-FuelTable.js. Nothing was written.'
                             % (desc, grade, handle))
        add = [(grades[grade], 1)] + ([(handle_item, 1)] if handle else [])
        e = win.get((b'COBJ', ref_key(desc)))
        if e is None:
            raise SystemExit('STOP. fuel-by-recipe.json burns charcoal for %s and no plugin has it. Rebuild '
                             'recipes.json, then scripts/dev/Build-FuelTable.js. Nothing was written.' % desc)
        src = plugins[e.pi]
        g = src.gid(e.fid)
        if (src.name.lower() in blocked or desc.split(':', 1)[1].lower() in blocked) and not carries(b'COBJ', g):
            record = [(desc_of(src.gid(struct.unpack_from('<I', b, 0)[0]), canon), struct.unpack_from('<i', b, 4)[0])
                      for t, b in subrecords(src.data(e)) if t == b'CNTO']
            row = (set_in_game or {}).get(desc) or {}
            got = row.get('inputs') or []
            had = [(i[0], i[1]) for i in got if i[1] > 0]
            if had != record or not all(any(i[0] == item for i in got) for item, _ in add):
                raise SystemExit('STOP. %s in %s is never copied, so each game gives it its charcoal and handle, '
                                 'but RECIPES_SET_IN_GAME does not hold it with its record\'s inputs and %s on top. '
                                 'Run scripts/dev/Build-Recost.py. Nothing was written.'
                                 % (desc, src.name, ', '.join(item for item, _ in add)))
            in_game.append({'recipe': desc, 'add': [[item, n] for item, n in add]})
        else:
            here.append((e, add, desc))
    return here, in_game


def add_inputs(pairs, add, what):
    """The recipe with each (form id, count) of add taken on top: an item it
    already asks for asks that many more, the first time it is named, and a
    new one is a CNTO after its last input. COCT says how many there are."""
    out = list(pairs)
    if [t for t, _ in out].count(b'COCT') != 1:
        raise SystemExit('STOP. %s does not carry exactly one COCT. Nothing was written.' % what)
    for fid, n in add:
        at = next((i for i, (t, b) in enumerate(out)
                   if t == b'CNTO' and struct.unpack_from('<I', b, 0)[0] == fid), None)
        if at is not None:
            b = out[at][1]
            out[at] = (b'CNTO', b[:4] + struct.pack('<i', struct.unpack_from('<i', b, 4)[0] + n) + b[8:])
            continue
        after = max((i for i, (t, _) in enumerate(out) if t in (b'CNTO', b'COED')),
                    default=[t for t, _ in out].index(b'COCT'))
        out.insert(after + 1, (b'CNTO', struct.pack('<Ii', fid, n)))
    count = sum(1 for t, _ in out if t == b'CNTO')
    return [(t, struct.pack('<I', count) if t == b'COCT' else b) for t, b in out]


def with_adds(inputs, add):
    """add_inputs on a list of (item, count): what a recipe asks once add is
    taken on top, in the same order."""
    out = [list(i) for i in inputs]
    for item, n in add:
        at = next((i for i, row in enumerate(out) if row[0] == item), None)
        if at is None:
            out.append([item, n])
        else:
            out[at][1] += n
    return [tuple(row) for row in out]


def rebench(pairs, bnam, what):
    """The recipe with its bench keyword (BNAM) set, and nothing else."""
    if [t for t, _ in pairs].count(b'BNAM') != 1:
        raise SystemExit('STOP. %s does not carry exactly one bench keyword. Nothing was written.' % what)
    return [(t, bnam if t == b'BNAM' else b) for t, b in pairs]


def recost_entries(table, plugins, win):
    """(winning entry, row) for every recipe recost.json re-costs, each
    checked to be the record the table measured: its editor id, and its
    inputs, item by item and count by count, in order."""
    out = []
    for row in table.get('recipes', []):
        e = win.get((b'COBJ', ref_key(row['recipe'])))
        if e is None:
            raise SystemExit('STOP. recost.json re-costs %s %s and no plugin has it. Rebuild recipes.json, '
                             'then scripts/dev/Build-Recost.py. Nothing was written.'
                             % (row['recipe'], row['editorId']))
        src = plugins[e.pi]
        pairs = subrecords(src.data(e))
        edid = dict(pairs).get(b'EDID', b'').rstrip(b'\x00').decode('latin1')
        have = [(src.gid(struct.unpack_from('<I', b, 0)[0]), struct.unpack_from('<i', b, 4)[0])
                for t, b in pairs if t == b'CNTO']
        want = [(ref_key(i['item']), i['count']) for i in row['inputs']]
        if edid != row['editorId'] or have != want:
            raise SystemExit('STOP. %s in %s is not the recipe recost.json measured (%s, %d inputs). Rebuild '
                             'recipes.json, then scripts/dev/Build-Recost.py. Nothing was written.'
                             % (row['recipe'], src.name, row['editorId'], len(want)))
        out.append((e, row))
    return out


def recount(pairs, row):
    """The recipe with each input's count set to the table's, in order. An
    input the table takes to 0 is taken out, and COCT says how many are left
    (Patrick, 21 Oct, q-3115 B: a forge recipe charges no gold coins)."""
    to = [i['to'] for i in row['inputs']]
    if not any(to):
        raise SystemExit('STOP. recost.json takes every input out of %s. Nothing was written.' % row['recipe'])
    out, n, coct = [], 0, None
    for t, b in pairs:
        if t == b'CNTO':
            if n >= len(to):
                n += 1
                continue
            keep = to[n]
            n += 1
            if keep == 0:
                continue
            b = b[:4] + struct.pack('<i', keep) + b[8:]
        if t == b'COCT':
            coct = len(out)
        out.append((t, b))
    if n != len(to):
        raise SystemExit('STOP. %s has %d inputs and recost.json %d. Nothing was written.'
                         % (row['recipe'], n, len(to)))
    if coct is None:
        raise SystemExit('STOP. %s has no COCT. Nothing was written.' % row['recipe'])
    out[coct] = (b'COCT', struct.pack('<I', sum(1 for c in to if c)))
    return out


def stop_quest(pairs, what):
    """Start Game Enabled off, and NEVER_TRUE first among the Story Manager
    conditions (the CTDAs after NEXT). First, so it is ANDed with whatever
    group follows: an OR flag on the condition before it cannot reach it."""
    out, done, nexts = [], False, 0
    for t, b in pairs:
        if t == b'DNAM' and not done:
            b = struct.pack('<H', struct.unpack_from('<H', b, 0)[0] & ~START_GAME_ENABLED) + b[2:]
            done = True
        out.append((t, b))
        if t == b'NEXT':
            nexts += 1
            out.append((b'CTDA', NEVER_TRUE))
    if not done or nexts != 1:
        raise SystemExit('STOP. %s does not have one DNAM and one NEXT. Nothing was written.' % what)
    return out


def werewolf_voice_only(pairs):
    """Drop Dawnguard's eleven perk milestones and retain creature dialogue."""
    fields = dict(pairs)
    if fields.get(b'EDID', b'').rstrip(b'\0') != b'CreatureDialogueWerewolf' or sum(tag == b'VMAD' for tag, _ in pairs) != 1:
        raise SystemExit('STOP. The werewolf voice quest changed. Nothing was written.')
    tree = vmad_parse(fields[b'VMAD'], True)
    quest = tree['quest']
    stages = list(range(10, 111, 10))
    indices = [value for tag, value in pairs if tag == b'INDX']
    journal = [value for tag, value in pairs if tag == b'QSDT']
    if (quest is None or tree['rest'] or quest['aliases'] or quest['file'] != WEREWOLF_PERK_SCRIPT or
            [script['name'] for script in tree['scripts']] != [WEREWOLF_PERK_SCRIPT] or
            tree['scripts'][0]['props'] or sorted(frag[0] for frag in quest['frags']) != stages or
            any(frag[1:5] != (0, bytes(4), 1, WEREWOLF_PERK_SCRIPT) for frag in quest['frags']) or
            len(indices) != len(stages) or any(len(value) != 4 or value[2] for value in indices) or
            sorted(struct.unpack_from('<H', value)[0] for value in indices) != stages or
            journal != [b'\0'] * len(stages) or any(tag in (b'QOBJ', b'CNAM', b'SCHR') for tag in fields)):
        raise SystemExit('STOP. The werewolf voice quest has different progression records. Nothing was written.')
    return [(tag, value) for tag, value in pairs if tag not in (b'VMAD', b'INDX', b'QSDT')]


def hide_recipe(pairs, what):
    """The recipe with NEVER_TRUE among its conditions, so no bench lists it
    (#4509): after its last condition and the strings that follow that, or
    before its output (CNAM) when it has none, as Thornswood-Content.esp's
    never_listed puts it. Every other subrecord stays as it was. A recipe
    that already carries it is refused, so a copy never holds it twice."""
    if any(t == b'CTDA' and b == NEVER_TRUE for t, b in pairs):
        raise SystemExit('STOP. %s already carries the condition that is never true. Nothing was written.' % what)
    at = max([i + 1 for i, (t, _) in enumerate(pairs) if t in (b'CTDA', b'CIS1', b'CIS2')] or
             [i for i, (t, _) in enumerate(pairs) if t == b'CNAM'] or [len(pairs)])
    return pairs[:at] + [(b'CTDA', NEVER_TRUE)] + pairs[at:]


def without_quest_groups(pairs, what):
    # These reviewed recipes have no remaining checks apart from quest
    # progress. Refuse a new ingredient, race or other unrelated condition.
    checks = [data for tag, data in pairs if tag == b'CTDA']
    if not checks or any(len(data) < 12 or struct.unpack_from('<H', data, 8)[0] not in
                         (58, 59, 543, 629) for data in checks):
        raise SystemExit('STOP. Unreviewed conditions on %s (#4208).' % what)
    out = []
    for tag, data in pairs:
        if tag != b'CTDA' and tag not in CTDA_TRAILERS:
            out.append((tag, data))
    return out


def ordinary_commission_entries(policy, plugins, win, blocked):
    result = {}
    for row in policy.get('ordinaryCommissionRecipes', {}).get('recipes', []):
        key = ref_key(row['recipe'])
        entry = win.get((b'COBJ', key))
        if not entry or entry.flags & DELETED or key[0] in blocked:
            raise SystemExit('STOP. Missing or blocked commission recipe %s.' % row['recipe'])
        src = plugins[entry.pi]
        fields = dict(subrecords(src.data(entry)))
        output = fields.get(b'CNAM', b'')
        if (src.name.lower() in blocked or len(output) != 4 or
                src.gid(struct.unpack('<I', output)[0]) != ref_key(row['item']) or
                fields.get(b'EDID', b'').rstrip(b'\0').decode('latin1') != row['edid']):
            raise SystemExit('STOP. Commission recipe %s changed.' % row['recipe'])
        result[entry.pi, entry.fid] = entry
    return result


def hidden_entries(policy, plugins, win, canon, blocked):
    """(winning entry, row) for every recipe the policy hides (recipesHidden,
    #4509), each checked to be the record the policy names: one a plugin
    has, not deleted, with the policy's editor id, and not won by a plugin
    the policy never copies from."""
    out = []
    for row in (policy.get('recipesHidden') or {}).get('recipes', []):
        e = win.get((b'COBJ', ref_key(row['recipe'])))
        if e is None:
            raise SystemExit('STOP. the policy hides %s %s and no plugin has it. Nothing was written.'
                             % (row['recipe'], row['edid']))
        src = plugins[e.pi]
        if e.flags & DELETED:
            raise SystemExit('STOP. the policy hides %s %s, which %s has deleted. Nothing was written.'
                             % (row['recipe'], row['edid'], src.name))
        if src.name.lower() in blocked:
            raise SystemExit('STOP. the policy hides %s %s, which %s wins, and the policy never copies from '
                             'that plugin (notCopiedFrom). Nothing was written.'
                             % (row['recipe'], row['edid'], src.name))
        edid = dict(subrecords(src.data(e))).get(b'EDID', b'').rstrip(b'\x00').decode('latin1')
        if edid != row['edid']:
            raise SystemExit('STOP. %s in %s is %s, not the recipe the policy hides (%s). Nothing was written.'
                             % (row['recipe'], src.name, edid or 'unnamed', row['edid']))
        out.append((e, row))
    return out


# A script property's type in a VMAD, by the policy's name for it, and the
# status a property set here carries (edited).
PROPERTY_TYPES = {'int': 3, 'float': 4, 'bool': 5}
PROPERTY_EDITED = 1


def property_bytes(prop, what):
    """The policy's value for one script property, as a VMAD holds it."""
    kind, v = prop.get('type'), prop.get('value')
    if kind == 'bool' and isinstance(v, bool):
        return bytes([1 if v else 0])
    if kind == 'int' and isinstance(v, int) and not isinstance(v, bool):
        return struct.pack('<i', v)
    if kind == 'float' and isinstance(v, (int, float)) and not isinstance(v, bool):
        return struct.pack('<f', v)
    raise SystemExit('STOP. the policy sets %s on %s to %r as a %s, which this does not know how to write. '
                     'Nothing was written.' % (prop.get('name'), what, v, kind))


def quest_script(pairs, script, what):
    """The quest's scripts as a tree, and the one named script in it.
    Papyrus names are not case sensitive."""
    vmads = [b for t, b in pairs if t == b'VMAD']
    if len(vmads) != 1:
        raise SystemExit('STOP. %s has no scripts, so it has no %s to set. Nothing was written.' % (what, script))
    tree = vmad_parse(vmads[0], True)
    named = [s for s in tree['scripts'] if s['name'].decode('latin1').lower() == script.lower()]
    if len(named) != 1:
        raise SystemExit('STOP. %s does not carry the script %s once. Nothing was written.' % (what, script))
    return tree, named[0]


def set_properties(pairs, row, what):
    """The quest with the policy row's properties set on its script: a
    property the script carries is changed, one it does not is added. Every
    other byte of the scripts is the winning record's own."""
    tree, script = quest_script(pairs, row['script'], what)
    for prop in row['properties']:
        kind = PROPERTY_TYPES.get(prop.get('type'))
        value = property_bytes(prop, what)
        have = [p for p in script['props'] if p['name'].decode('latin1').lower() == prop['name'].lower()]
        if len(have) > 1:
            raise SystemExit('STOP. %s carries %s more than once. Nothing was written.' % (what, prop['name']))
        if have and have[0]['type'] != kind:
            raise SystemExit('STOP. %s carries %s as type %d, and the policy sets it as a %s. Nothing was written.'
                             % (what, prop['name'], have[0]['type'], prop['type']))
        status = PROPERTY_EDITED if tree['ver'] >= 4 else None
        if have:
            have[0]['value'], have[0]['status'] = value, status
        else:
            script['props'].append({'name': prop['name'].encode('latin1'), 'type': kind,
                                    'status': status, 'value': value})
    body = vmad_write(tree)
    return [(t, body if t == b'VMAD' else b) for t, b in pairs]


def without_script(pairs, script, what):
    """The quest with the one named script off its own list (#8189). Every
    other byte of it is the winning record's own."""
    tree, off = quest_script(pairs, script, what)
    tree['scripts'] = [s for s in tree['scripts'] if s is not off]
    body = vmad_write(tree)
    return [(t, body if t == b'VMAD' else b) for t, b in pairs]


def scripts_off_entries(policy, plugins, win, taken):
    """(winning entry, row) for every quest the policy takes a script off
    (questScriptsOff, #8189), each checked to be the mod quest the policy
    names, still naming that script, and changed by no other step (taken)."""
    out, seen = [], set(taken)
    for row in (policy.get('questScriptsOff') or {}).get('quests', []):
        gid = ref_key(row['quest'])
        e = win.get((b'QUST', gid))
        if gid[0] in VANILLA or e is None or e.flags & DELETED:
            raise SystemExit('STOP. the policy takes a script off %s as a mod quest, and no mod has it. '
                             'Nothing was written.' % row['quest'])
        edid = edid_of(plugins, e)
        if edid != row['edid']:
            raise SystemExit('STOP. the policy takes a script off %s as %s, and it is %s. '
                             'Nothing was written.' % (row['quest'], row['edid'], edid))
        if gid in seen:
            raise SystemExit('STOP. the policy takes a script off %s and changes that quest another way too, or '
                             'names it twice. Decide which. Nothing was written.' % row['quest'])
        seen.add(gid)
        quest_script(subrecords(plugins[e.pi].data(e)), row['script'], '%s %s' % (row['quest'], edid))
        out.append((e, row))
    return out


def scripts_off_verify(policy, source_win, win, last, copied):
    """What of the finished plugin is not each of those quests with only its
    script gone. copied(entry) gives a quest's own fields in the last
    plugin's numbering."""
    fails = []
    for row in (policy.get('questScriptsOff') or {}).get('quests', []):
        key = (b'QUST', ref_key(row['quest']))
        before, after = source_win.get(key), win.get(key)
        if (before is None or after is None or after.pi != last.index or
                after.flags != before.flags & ~COMPRESSED or
                subrecords(last.data(after)) != without_script(copied(before), row['script'], row['quest'])):
            fails.append('quest %s %s is not its own record with only %s gone'
                         % (row['quest'], row['edid'], row['script']))
    return fails


def grup(label, gtype, body):
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<iHHI', gtype, 0, 0, 0) + body


def rec(tag, flags, fid, data):
    return tag + struct.pack('<IIIIHH', len(data), flags, fid, 0, FORM_VERSION, 0) + data


def write_plugin(made, masters, plugins, rn):
    """The file: header, then CELL, WRLD and QUST groups in Skyrim's own
    shapes. Everything is sorted by form id, so the same inputs give the same
    bytes."""
    count = 0

    def r(*a):
        nonlocal count
        count += 1
        return rec(*a)

    def g(*a):
        nonlocal count
        count += 1
        return grup(*a)

    # Placed actors under their cells, persistent (8) before temporary (9).
    children = collections.defaultdict(lambda: {8: [], 9: []})
    for tag in ('achr', 'refr'):
        for fid, flags, data, e in made[tag]:
            src = plugins[e.pi]
            children[src.gid(e.ctx[1])][e.ctx[2]].append((fid, e.tag, flags, data))
    # This plugin's own new seams stand in the cell they were measured in
    # (#7477), not the one of the seam they were measured from.
    for fid, flags, data, e, cg in made.get('new', []):
        children[cg][9].append((fid, b'REFR', flags, data))
    own = [fid & 0xFFFFFF for fid, _, _, _, _ in made.get('new', [])]
    own += [fid & 0xFFFFFF for tag in ('acti', 'cont', 'npc_') for fid, _, _, _ in made.get(tag, [])]
    if len(own) != len(set(own)):
        raise SystemExit('STOP. The build reused one of its own object ids. Nothing was written.')

    def cell_and_children(cg):
        cfid, cflags, cdata, ce = made['cell'][cg]
        body = b''
        for kind in (8, 9):
            items = sorted(children[cg][kind])
            if items:
                body += g(struct.pack('<I', cfid), kind,
                          b''.join(r(t, f, i, d) for i, t, f, d in items))
        # A room copied only to give it a location (#2551) has nothing
        # placed under it here, so it gets no children group.
        if not body:
            return r(b'CELL', cflags, cfid, cdata)
        return r(b'CELL', cflags, cfid, cdata) + g(struct.pack('<I', cfid), 6, body)

    interior = collections.defaultdict(lambda: collections.defaultdict(list))
    exterior = collections.defaultdict(lambda: {'persistent': None,
                                                'blocks': collections.defaultdict(
                                                    lambda: collections.defaultdict(list))})
    for cg, (cfid, cflags, cdata, ce) in made['cell'].items():
        cworld, block, sub, persistent_cell = ce.ctx
        if cworld is None:
            interior[block[1]][sub[1]].append((cfid, cg))
        else:
            wg = plugins[ce.pi].gid(cworld)
            if persistent_cell:
                exterior[wg]['persistent'] = cg
            else:
                exterior[wg]['blocks'][block[1]][sub[1]].append((cfid, cg))

    out = {}
    if interior:
        body = b''
        for blabel in sorted(interior, key=lambda x: struct.unpack('<i', x)[0]):
            sb = b''
            for slabel in sorted(interior[blabel], key=lambda x: struct.unpack('<i', x)[0]):
                sb += g(slabel, 3, b''.join(cell_and_children(cg) for _, cg in sorted(interior[blabel][slabel])))
            body += g(blabel, 2, sb)
        out[b'CELL'] = g(b'CELL', 0, body)
    if made['wrld']:
        body = b''
        for wg, (wfid, wflags, wdata, we) in sorted(made['wrld'].items(), key=lambda x: x[1][0]):
            inner = b''
            if exterior[wg]['persistent'] is not None:
                inner += cell_and_children(exterior[wg]['persistent'])
            blocks = exterior[wg]['blocks']
            for blabel in sorted(blocks, key=lambda x: struct.unpack('<hh', x)[::-1]):
                sb = b''
                for slabel in sorted(blocks[blabel], key=lambda x: struct.unpack('<hh', x)[::-1]):
                    sb += g(slabel, 5, b''.join(cell_and_children(cg) for _, cg in sorted(blocks[blabel][slabel])))
                inner += g(blabel, 4, sb)
            body += r(b'WRLD', wflags, wfid, wdata) + g(struct.pack('<I', wfid), 1, inner)
        out[b'WRLD'] = g(b'WRLD', 0, body)
    if made['qust']:
        out[b'QUST'] = g(b'QUST', 0, b''.join(r(b'QUST', f, i, d) for i, f, d, e in sorted(made['qust'])))
    if made['lctn']:
        out[b'LCTN'] = g(b'LCTN', 0, b''.join(r(b'LCTN', f, i, d)
                                              for i, f, d, e in sorted(made['lctn'], key=lambda x: x[0])))
    if made['cobj']:
        out[b'COBJ'] = g(b'COBJ', 0, b''.join(r(b'COBJ', f, i, d)
                                              for i, f, d, e in sorted(made['cobj'], key=lambda x: x[0])))
    if made['alch']:
        out[b'ALCH'] = g(b'ALCH', 0, b''.join(r(b'ALCH', f, i, d)
                                              for i, f, d, e in sorted(made['alch'], key=lambda x: x[0])))
    if made.get('armo'):
        out[b'ARMO'] = g(b'ARMO', 0, b''.join(r(b'ARMO', f, i, d)
                                              for i, f, d, e in sorted(made['armo'], key=lambda x: x[0])))

    for tag in (b'HDPT', b'MGEF', b'SPEL', b'RACE', b'ACTI', b'CONT', b'FURN', b'WEAP', b'NPC_', b'DIAL', b'MESG'):
        rows = made.get(tag.decode('ascii').lower(), [])
        if rows:
            out[tag] = g(tag, 0, b''.join(r(tag, flags, fid, data)
                                        for fid, flags, data, _ in sorted(rows, key=lambda row: row[0])))

    head = [(b'HEDR', struct.pack('<fiI', 1.71, count, max([0x800] + [o + 1 for o in own]))),
            (b'CNAM', b'Thornswood\x00'),
            (b'SNAM', b'Built by scripts/mods/Build-LastPlugin.py. Loads last. Do not edit.\x00')]
    for m in masters:
        head += [(b'MAST', m.encode('latin1') + b'\x00'), (b'DATA', struct.pack('<Q', 0))]
    hdata = pack_subrecords(head)
    header = b'TES4' + struct.pack('<IIIIHH', len(hdata), 0, 0, 0, FORM_VERSION, 0) + hdata
    return header + b''.join(out[t] for t in GROUP_ORDER if t in out)


# ------------------------------------------------------------ checking

def read_plugin(buf, name, index):
    """A built plugin read with the same walker as the inputs."""
    p = Plugin.__new__(Plugin)
    p.path, p.name, p.index, p.buf = None, name, index, buf
    hs = struct.unpack_from('<I', buf, 4)[0]
    p.hflags = struct.unpack_from('<I', buf, 8)[0]
    p.header_end = 24 + hs
    p.masters = [x.rstrip(b'\x00').decode('latin1') for t, x in subrecords(buf[24:24 + hs]) if t == b'MAST']
    p.localised = False
    p.strings = {}
    return p


def verify(data_dir, plugin_bytes, manifest):
    """The load order with the plugin at its end: no cut actor or floor item
    left able to show, no cut quest left able to start. Returns a list of
    failures."""
    catalogue = json.load(open(CATALOGUE, encoding='utf-8'))
    order, canon, plugins = load(data_dir, catalogue)
    last = read_plugin(plugin_bytes, PLUGIN, len(plugins))
    canon[PLUGIN.lower()] = PLUGIN
    last.masters = [canon.get(m.lower(), m) for m in last.masters]
    if last.hflags & LIGHT:
        return ['the plugin is flagged light, which leaves it 2,048 ids of its own (#10186)']
    source_plugins = plugins
    source_win = winners(source_plugins, {b'COBJ', b'REFR', b'DOOR', b'ACTI', b'ACHR', b'QUST',
                                          b'CELL', b'FURN', b'LIGH', b'MISC', b'MESG', b'BOOK', b'ARMO'})
    plugins = plugins + [last]
    win = winners(plugins, {b'ACHR', b'REFR', b'QUST', b'LCTN', b'CELL', b'FLOR', b'COBJ',
                            b'DOOR', b'ACTI', b'MESG', b'WRLD', b'ECZN'} | set(FLOOR_TYPES) | CORPSE_TYPES | {b'NPC_'})
    policy = json.load(open(POLICY, encoding='utf-8'))
    blocked = {row['plugin'].lower() for row in policy.get('notCopiedFrom', [])}
    perks_off = perk_recipes_copied(policy)
    fails = []
    rn = Renumber(); rn.masters = [name.lower() for name in last.masters]
    voice_before = source_win.get((b'QUST', WEREWOLF_VOICE_QUEST))
    voice_after = win.get((b'QUST', WEREWOLF_VOICE_QUEST))
    if not voice_before or not voice_after or voice_after.pi != last.index:
        fails.append('The werewolf voice quest has no progression-free Last override')
    else:
        source = source_plugins[voice_before.pi]
        expected = werewolf_voice_only(copy_record(source, voice_before, rn,
            lambda src, kind: string_table(data_dir, src.name, kind), 'CreatureDialogueWerewolf'))
        if subrecords(last.data(voice_after)) != expected or voice_after.flags != (voice_before.flags & ~COMPRESSED):
            fails.append('The werewolf voice quest does not preserve exactly its dialogue data')
    source_races = winners(source_plugins, {b'RACE', b'SPEL', b'PERK'})
    final_races = {(last.gid(race.fid)): race for race in last.walk({b'RACE'})}
    playable = [('skyrim.esm', fid) for fid in character_colors.PLAYABLE_RACES] + list(PLAYABLE_RIEKLING_RACES)
    race_spells = racial_starting_spells([source_races[(b'RACE', race)] for race in playable], source_races, source_plugins)
    ability_id, ability_flags, ability_data, _ = riekling_ability_override(
        source_plugins, source_races, rn, lambda src, kind: string_table(data_dir, src.name, kind))
    actual_ability = next((entry for entry in last.walk({b'SPEL'}) if entry.fid == ability_id), None)
    if not actual_ability or actual_ability.flags != ability_flags or last.data(actual_ability) != ability_data:
        fails.append('Playable Rieklings do not retain the rebalanced passive ability')
    for race in playable:
        before = source_races[(b'RACE', race)]
        source = source_plugins[before.pi]
        kept = drop_starting_spells(subrecords(source.data(before)), source, race_spells[race])
        allowed = [source.gid(struct.unpack('<I', value)[0]) for tag, value in kept if tag == b'SPLO']
        after = final_races.get(race)
        actual = [last.gid(struct.unpack('<I', value)[0]) for tag, value in subrecords(last.data(after))
                  if tag == b'SPLO'] if after else None
        if actual != allowed:
            fails.append(f'Playable race {race} does not retain exactly its passive traits')
    _, chest_light_pos = harmugstahl_chest_light(source_win, source_plugins)
    _, daynas_source_pos, claw = ivory_claw_source(source_plugins, source_win)
    clue_base = win.get((b'ACTI', (PLUGIN.lower(), IVORY_CLAW_SOURCE_BASE)))
    clue = win.get((b'REFR', (PLUGIN.lower(), IVORY_CLAW_SOURCE_REF)))
    if (not clue_base or clue_base.pi != last.index or clue_base.flags or
            last.data(clue_base) != ivory_claw_source_base(source_plugins, claw) or
            not clue or clue.pi != last.index or clue.flags or not clue.ctx[1] or
            last.gid(clue.ctx[1]) != FOLGUNTHUR or clue.ctx[2] != 9 or
            last.data(clue) != ivory_claw_source_ref(clue_base.fid, daynas_source_pos)):
        fails.append('the Ivory Claw pickup must stand independently at the original Folgunthur ledge')
    light = win.get((b'REFR', (PLUGIN.lower(), HARMUGSTAHL_CHEST_LIGHT_ID)))
    if (not light or light.pi != last.index or light.flags or not light.ctx[1] or
            last.gid(light.ctx[1]) != HARMUGSTAHL or light.ctx[2] != 9):
        fails.append('the Harmugstahl chest candlelight is not in the final room')
    else:
        fields = dict(subrecords(last.data(light)))
        base = struct.unpack('<I', fields[b'NAME'])[0]
        if last.gid(base) != HARMUGSTAHL_CHEST_LIGHT or last.data(light) != harmugstahl_light_ref(base, chest_light_pos):
            fails.append('the Harmugstahl candlelight has the wrong base or position')
    # The leveled spots (#7482): every kept spot the catalogue picked a
    # creature for places that creature, in this plugin, and the manifest
    # lists exactly those.
    picked = {r['ref']: r for r in (manifest.get('leveledSpots') or {}).get('picked', [])}
    wanted = {r['ref']: r for r in catalogue['npcs']
              if r['keep'] and r.get('listBase') and r['base'] != r['listBase']}
    if set(picked) != set(wanted) or any(picked[k]['draws'] != wanted[k]['base'] or
                                         picked[k]['list'] != wanted[k]['listBase'] for k in wanted):
        fails.append('the leveled spots in the manifest are not the ones the catalogue picked')
    for k, row in sorted(wanted.items()):
        e = win.get((b'ACHR', ref_key(k)))
        if e is None or e.pi != last.index:
            fails.append('leveled spot %s is not placed by the plugin' % k)
            continue
        named = last.gid(struct.unpack('<I', dict(subrecords(last.data(e)))[b'NAME'])[0])
        base = named
        # A copy of the spot's head (#9465): this plugin's own NPCs, each
        # naming the next as its template, down to the picked creature.
        seen = set()
        while base[0] == PLUGIN.lower() and base not in seen:
            seen.add(base)
            head = win.get((b'NPC_', base))
            if head is None or head.pi != last.index:
                break
            base = npc_template(last, head, '%s NPC_ %x' % (PLUGIN, base[1]))[1] or base
        named_desc = '%x:%s' % (named[1], PLUGIN) if named[0] == PLUGIN.lower() else desc_of(named, canon)
        if base != ref_key(row['base']) or named_desc != (picked.get(k) or {}).get('base'):
            fails.append('leveled spot %s places %s, which is not the picked %s by the chain the manifest names'
                         % (k, named_desc, row['base']))
    # The kept actors (#8886): every placement the catalogue keeps is
    # switched off in this plugin, with no enable parent, and the manifest
    # lists exactly those.
    kept_wanted = sorted((r['ref'] for r in catalogue['npcs'] if r['keep'] and r['ref'] != '14:Skyrim.esm'),
                         key=ref_key)
    if (manifest.get('keptOff') or {}).get('refs') != kept_wanted:
        fails.append('the kept actors in the manifest are not the ones the catalogue keeps')
    for k in kept_wanted:
        e = win.get((b'ACHR', ref_key(k)))
        if e is None or e.pi != last.index or not e.flags & DISABLED:
            fails.append('kept actor %s is not switched off by the plugin' % k)
        elif b'XESP' in dict(subrecords(last.data(e))):
            fails.append('kept actor %s still has an enable parent' % k)
    with open(RECIPES, encoding='utf-8') as f:
        source_catalogue = json.load(f)['recipes']
    with open(FOOD_GROUPS, encoding='utf-8') as f:
        source_food_groups = json.load(f)
    with open(MOD_TOMES, encoding='utf-8') as f:
        source_mod_tomes = json.load(f)
    with open(MOD_GOODS, encoding='utf-8') as f:
        source_mod_goods = json.load(f)
    cut_sources = {ref_key(key) for key, row in source_catalogue.items() if row.get('book') == 'cut'}
    expected_seasoned = seasoned_recipe_entries(source_food_groups, source_plugins, source_win, cut_sources)
    expected_ids = {row['recipe'] for row in expected_seasoned}
    if {row['recipe'] for row in manifest.get('seasonedRecipes', [])} != expected_ids:
        fails.append('seasoned recipe manifest does not cover the complete source plan')
    expected_tomes = mod_tome_entries(source_mod_tomes, source_plugins, source_win)
    if [row['recipe'] for row in manifest.get('modTomeRecipes', [])] != [row['recipe'] for row in expected_tomes]:
        fails.append('mod tome recipe manifest does not cover game/data/mod-tomes.json')
    for row in expected_tomes:
        actual = win.get((b'COBJ', ref_key(row['recipe'])))
        if actual is None or actual.pi != last.index:
            fails.append('mod tome recipe %s has no final Last override' % row['recipe'])
        elif subrecords(last.data(actual)) != mod_tome_pairs(row, rn):
            fails.append('mod tome recipe %s is not paper, ink and its soul gem at the writing desk' % row['recipe'])
    expected_goods = mod_good_entries(source_mod_goods, source_plugins, source_win)
    if [row['recipe'] for row in manifest.get('modGoodRecipes', [])] != [row['recipe'] for row in expected_goods]:
        fails.append('mod good recipe manifest does not cover game/data/mod-goods.json')
    for row in expected_goods:
        actual = win.get((b'COBJ', ref_key(row['recipe'])))
        if actual is None or actual.pi != last.index:
            fails.append('mod good recipe %s has no final Last override' % row['recipe'])
        elif subrecords(last.data(actual)) != mod_good_pairs(row, rn):
            fails.append('mod good recipe %s is not what game/data/mod-goods.json gives it' % row['recipe'])
    elysium = manifest.get('elysiumEstate') or {}
    displays = elysium_displays(source_plugins, source_win)
    if elysium.get('displaysOff') != [desc_of(key, canon) for key, _, _ in displays]:
        fails.append('the Elysium Estate display list differs from the source controls')
    for key, _, _ in displays:
        entry = win.get((b'REFR', key))
        tags = {tag for tag, _ in subrecords(last.data(entry))} if entry and entry.pi == last.index else set()
        if (not {b'NAME', b'DATA'} <= tags or not entry.flags & DISABLED or entry.flags & DELETED or
                tags - {b'EDID', b'NAME', b'DATA'}):
            fails.append(f'the Elysium Estate display control {desc_of(key, canon)} is still active')
    if elysium.get('menus') != [desc_of((ELYSIUM, obj), canon) for obj in ELYSIUM_OPTIONS]:
        fails.append('the Elysium Estate menu list differs from the source records')
    for fid, flags, body, _ in elysium_menus(source_plugins, source_win, rn,
                                           lambda src, kind: string_table(data_dir, src.name, kind)):
        entry = win.get((b'MESG', last.gid(fid)))
        if not entry or entry.pi != last.index or entry.flags != flags or last.data(entry) != body:
            fails.append(f'the Elysium Estate menu {desc_of(last.gid(fid), canon)} has wrong button conditions')
    # 12. Every summoning effect is the Script effect this made, and nothing
    # left in the load order summons a creature in anybody's own game (#9538).
    effects = winners(source_plugins, {b'MGEF'})
    for entry in summon_effects(source_plugins, effects):
        fid, flags, data, _ = summon_override(
            source_plugins, entry, rn, lambda src, kind: string_table(data_dir, src.name, kind))
        made = [e for e in last.walk({b'MGEF'}) if e.fid == fid]
        if len(made) != 1 or made[0].flags != flags or last.data(made[0]) != data:
            fails.append('the summoning effect %s must differ only in its archetype'
                         % desc_of(source_plugins[entry.pi].gid(entry.fid), canon))
    left = summon_effects(plugins, winners(plugins, {b'MGEF'}))
    if left:
        fails.append('%d effects still summon a creature in the caster\'s own game: %s'
                     % (len(left), ', '.join(desc_of(plugins[e.pi].gid(e.fid), canon) for e in left[:5])))
    # 15. Every frost slow is the one this made (#10536).
    for entry in frost_slow_effects(source_plugins, effects):
        fid, flags, data, _ = frost_slow_override(
            source_plugins, effects, entry, rn, lambda src, kind: string_table(data_dir, src.name, kind))
        made = [e for e in last.walk({b'MGEF'}) if e.fid == fid]
        if len(made) != 1 or made[0].flags != flags or last.data(made[0]) != data:
            fails.append('the frost slow %s must slow by %d points'
                         % (desc_of(source_plugins[entry.pi].gid(entry.fid), canon), -FROST_SLOW))
    # 16. Every learned spell is the one this made, and none is left that
    # ends too soon or that a new mage cannot cast (#10542).
    everything = {b'BOOK', b'MGEF', b'NPC_', b'SPEL', b'PERK'}
    before = winners(source_plugins, everything)
    read = {}

    def words(src, kind):
        if (src.name, kind) not in read:
            read[(src.name, kind)] = string_table(data_dir, src.name, kind)
        return read[(src.name, kind)]

    for row in learned_spells(source_plugins, before, before, words):
        fid, flags, data, entry = learned_spell_override(source_plugins, row, rn, words)
        made = [e for e in last.walk({b'SPEL'}) if e.fid == fid]
        if len(made) != 1 or made[0].flags != flags or last.data(made[0]) != data:
            fails.append('the learned spell %s must differ only in its length and price'
                         % desc_of(source_plugins[entry.pi].gid(entry.fid), canon))
    after = winners(plugins, everything)
    left = learned_spells(plugins, after, after, words)
    if left:
        fails.append('%d learned spells still end too soon or cost a new mage too much: %s'
                     % (len(left), ', '.join(desc_of(plugins[row['entry'].pi].gid(row['entry'].fid), canon)
                                             for row in left[:5])))
    for entry, edid in throne_sources(source_plugins, source_win):
        fid, flags, data, _ = throne_override(
            source_plugins, entry, edid, rn, lambda src, kind: string_table(data_dir, src.name, kind))
        furniture = [made for made in last.walk({b'FURN'}) if made.fid == fid]
        if len(furniture) != 1 or furniture[0].flags != flags or last.data(furniture[0]) != data:
            fails.append('the throne %s must differ only in its furniture camera keyword' % edid)
    child_beds = child_bed_sources(source_plugins, source_win)
    if not child_beds:
        fails.append('no child bed was found to carry as an adult bed')
    for child, adult, edid in child_beds:
        fid, flags, data, _ = child_bed_override(
            source_plugins, child, adult, edid, rn, lambda src, kind: string_table(data_dir, src.name, kind))
        furniture = [made for made in last.walk({b'FURN'}) if made.fid == fid]
        if len(furniture) != 1 or furniture[0].flags != flags or last.data(furniture[0]) != data:
            fails.append('the child bed %s must be its adult bed in everything but its EDID' % edid)
    source_gate = ysgramor_entrance_source(source_plugins, source_win)
    gate = win.get((b'REFR', YSGRAMOR_ENTRANCE_GATE))
    gate_flags = (source_gate.flags & ~COMPRESSED) | DISABLED
    gate_data = ysgramor_entrance_data(source_plugins[source_gate.pi], source_gate, rn.gid(YSGRAMOR_ENTRANCE_BASE))
    if (manifest.get('ysgramorGateOff') != desc_of(YSGRAMOR_ENTRANCE_GATE, canon) or
            not gate or gate.pi != last.index or gate.flags != gate_flags or gate.ctx[0] is not None or
            not gate.ctx[1] or last.gid(gate.ctx[1]) != YSGRAMOR_TOMB or gate.ctx[2] != 8 or
            last.data(gate) != gate_data):
        fails.append('Ysgramor’s entrance gate must stay disabled in its original chamber without the quest script')
    source_box = harmugstahl_collision_source(source_plugins, source_win)
    box = win.get((b'REFR', HARMUGSTAHL_COLLISION))
    box_data = harmugstahl_collision_data(source_plugins[source_box.pi], source_box, rn.gid(HARMUGSTAHL_LAST_GATE))
    if (manifest.get('harmugstahlCollision') != {'ref': desc_of(HARMUGSTAHL_COLLISION, canon),
                                                 'enableParent': desc_of(HARMUGSTAHL_LAST_GATE, canon)} or
            not box or box.pi != last.index or box.flags != source_box.flags & ~COMPRESSED or
            box.ctx[0] is not None or not box.ctx[1] or last.gid(box.ctx[1]) != HARMUGSTAHL or box.ctx[2] != 8 or
            last.data(box) != box_data):
        fails.append('Harmugstahl’s collision box must stand where it was, enabled by its last gate')
    fails.extend(cistern_passage.verify(plugins, source_win, win, last, manifest, policy,
                                       subrecords, vmad_parse, rn))
    fails.extend(kolbjorn_dig.verify(plugins, source_win, win, last, manifest, policy, subrecords, vmad_parse,
                                     lambda e: copy_record(plugins[e.pi], e, rn, None, 'Kolbjorn Barrow'), rn.gid))
    fails.extend(dawnstar_sanctuary.verify(plugins, source_win, win, last, manifest, policy, subrecords,
                                           lambda e: copy_record(plugins[e.pi], e, rn, None, 'Dawnstar Sanctuary')))
    fails.extend(kept_switch_offs.verify(plugins, source_win, win, last, manifest, policy, subrecords,
                                         lambda e: copy_record(plugins[e.pi], e, rn, None, 'kept switched off')))
    fails.extend(quest_gates.verify(plugins, source_win, win, last, manifest, policy, subrecords,
                                    lambda e: copy_record(plugins[e.pi], e, rn, None, 'quest gate')))
    fails.extend(riftweald.verify(plugins, source_win, win, last, manifest, policy,
                                 subrecords, vmad_parse, rn))
    defaults = policy.get('authoredDoorDefaults')
    if defaults:
        handled = set(GATES) | {ref_key(ref) for ref in riftweald.policy_refs(policy)}
        authored = authored_doors.entries(plugins, source_win, defaults, subrecords, handled=handled)
        expected = authored_doors.summary(plugins, authored, subrecords, lambda gid: desc_of(gid, canon))
        for name, rows in expected.items():
            if rows != manifest.get(name) or len(rows) != manifest.get('counts', {}).get(name):
                fails.append('%s list or count differs from the winning source records' % name)
        fails.extend(authored_doors.verify(plugins, source_win, win, last, defaults,
                                           subrecords, rn, handled=handled))
    else:
        fails.extend(claimable_doors.verify(plugins, source_win, win, last, manifest, policy,
                                           subrecords, vmad_parse, rn))
    colors = color_variants(source_plugins, policy)
    final_colors = {(e.tag, e.fid): e for e in last.walk({b'RACE', b'HDPT'})}
    rieklings = [source_races[(b'RACE', race)] for race in PLAYABLE_RIEKLING_RACES]
    for tag, (fid, flags, data, _) in color_overrides(
            colors, race_spells, rieklings, source_plugins, rn,
            lambda src, kind: string_table(data_dir, src.name, kind)):
        entry = final_colors.get((tag, fid))
        if entry is None or entry.flags != flags or last.data(entry) != data:
            fails.append('%s 0x%08X has no correct character color override' % (tag.decode(), fid))
    for row in expected_seasoned:
        actual = win.get((b'COBJ', ref_key(row['recipe'])))
        if actual is None or actual.pi != last.index:
            fails.append('seasoned recipe %s has no final Last override' % row['recipe'])
            continue
        expected = seasoned_recipe_pairs(row, source_plugins, rn, lambda src, kind: string_table(data_dir, src.name, kind))
        if subrecords(last.data(actual)) != expected:
            fails.append('seasoned recipe %s differs from its source ingredients, conditions or output' % row['recipe'])
    food_policy = policy.get('foodEffects', {})
    for row in food_policy.get('foods', []):
        e = win.get((b'ALCH', ref_key(row['food'])))
        if e is None or e.pi != last.index or e.flags & DELETED:
            fails.append('food %s has no winning effects override' % row['food'])
            continue
        _, effects = food_effects(last, e, row['food'])
        if [gid for gid, _ in effects] != [ref_key(food_policy['keep'])]:
            fails.append('food %s does not keep only frost resistance' % row['food'])
    # Every armour piece armourMaterials names (#4650) wins here, carrying
    # its material keyword, and the manifest lists exactly those pieces.
    pieces = policy.get('armourMaterials', {}).get('pieces', [])
    if sorted((r['armour'], r['keyword']) for r in manifest.get('armourMaterials', [])) != \
            sorted((r['armour'], r['keyword']) for r in pieces):
        fails.append('the armour pieces in the manifest are not the ones armourMaterials names')
    for row in manifest.get('armourMaterials', []):
        e = win.get((b'ARMO', ref_key(row['armour'])))
        if e is None or e.pi != last.index or e.flags & DELETED:
            fails.append('armour %s has no winning override here' % row['armour'])
            continue
        have = {last.gid(v) for t, b in subrecords(last.data(e)) if t == b'KWDA'
                for v in struct.unpack('<%dI' % (len(b) // 4), b)}
        if ref_key(row['keywordId']) not in have:
            fails.append('armour %s does not carry %s' % (row['armour'], row['keyword']))
    # Every piece ratings names (#4558) wins here with the rating or damage
    # it is given, and the manifest lists exactly those pieces.
    rows = policy.get('ratings', {}).get('pieces', [])
    if sorted((r['record'], r['stat']) for r in manifest.get('ratings', [])) != \
            sorted((r['record'], stat_wanted(r)) for r in rows):
        fails.append('the rated pieces in the manifest are not the ones ratings names')
    for row in manifest.get('ratings', []):
        tag = row['type'].encode('ascii')
        e = win.get((tag, ref_key(row['record'])))
        if e is None or e.pi != last.index or e.flags & DELETED:
            fails.append('%s %s has no winning override here' % (row['type'], row['record']))
            continue
        if record_stat(subrecords(last.data(e)), tag, row['record']) != row['stat']:
            fails.append('%s %s does not carry %d' % (row['type'], row['record'], row['stat']))
    # Every re-costed recipe (#613) wins here, asking the counts the manifest
    # says, and the charcoal and handle on top of them when it takes those.
    added = {row['recipe']: [(ref_key(i), n) for i, n in row['add']] for row in manifest.get('fuel', [])}

    def inputs_of(e):
        return [(plugins[e.pi].gid(struct.unpack_from('<I', b, 0)[0]), struct.unpack_from('<i', b, 4)[0])
                for t, b in subrecords(plugins[e.pi].data(e)) if t == b'CNTO']
    recosted = set()
    for row in manifest.get('recost', []):
        recosted.add(row['recipe'])
        e = win.get((b'COBJ', ref_key(row['recipe'])))
        have = inputs_of(e) if e else []
        want = with_adds([(ref_key(i[0]), i[2]) for i in row['inputs'] if i[2]], added.get(row['recipe'], []))
        if e is None or e.pi != last.index or have != want:
            fails.append('recipe %s %s does not ask the re-costed counts' % (row['recipe'], row['editorId']))
    # Every forge, skyforge and smelter recipe given its charcoal and handle
    # here (#6726) wins here, asking what its record asks and those on top.
    for desc, add in added.items():
        if desc in recosted:
            continue
        e = win.get((b'COBJ', ref_key(desc)))
        was = source_win.get((b'COBJ', ref_key(desc)))
        if e is None or was is None or e.pi != last.index or inputs_of(e) != with_adds(inputs_of(was), add):
            fails.append('recipe %s does not take its charcoal and handle' % desc)
    # Every recipe moved to its trade's bench (#3120) wins here, at that bench.
    for row in manifest.get('benchMoves', []):
        e = win.get((b'COBJ', ref_key(row['recipe'])))
        bnam = dict(subrecords(plugins[e.pi].data(e))).get(b'BNAM') if e else None
        if e is None or e.pi != last.index or not bnam or \
                plugins[e.pi].gid(struct.unpack_from('<I', bnam, 0)[0]) != ref_key(row['to']):
            fails.append('recipe %s %s is not at %s' % (row['recipe'], row['editorId'], row['to']))
    for row in policy.get('ordinaryCommissionRecipes', {}).get('recipes', []):
        key = (b'COBJ', ref_key(row['recipe']))
        entry = win.get(key)
        if not entry or entry.pi != last.index or entry.flags & DELETED or any(
                tag == b'CTDA' for tag, _ in subrecords(last.data(entry))):
            fails.append('ordinary commission recipe %s is still gated or missing' % row['recipe'])
    # No winning recipe tests a perk (#4826), but one a never-copied plugin
    # has or wins whose perk recipes are not copied, which the manifest counts.
    kept = 0
    for (tag, gid), e in win.items():
        if tag != b'COBJ' or e.flags & DELETED:
            continue
        at, _ = perk_tests(subrecords(plugins[e.pi].data(e)))
        if not at:
            continue
        if perks_kept(plugins[e.pi].name, gid, blocked, perks_off):
            kept += 1
        else:
            fails.append('recipe %s still tests a perk' % desc_of(gid, canon))
    if 'perks' in manifest and kept != sum(manifest['perks']['notCopied'].values()):
        fails.append('%d recipes of never-copied plugins test a perk, and the manifest says %d'
                     % (kept, sum(manifest['perks']['notCopied'].values())))
    # Every script property the policy sets (#3101) is on the winning quest,
    # with the policy's value.
    for row in (json.load(open(POLICY, encoding='utf-8')).get('questScriptProperties') or {}).get('quests', []):
        e = win.get((b'QUST', ref_key(row['quest'])))
        what = 'quest %s %s' % (row['quest'], row['edid'])
        if e is None or e.pi != last.index:
            fails.append('%s does not carry the script properties the policy sets' % what)
            continue
        _, script = quest_script(subrecords(plugins[e.pi].data(e)), row['script'], what)
        have = {p['name'].decode('latin1').lower(): p for p in script['props']}
        for prop in row['properties']:
            p = have.get(prop['name'].lower())
            if p is None or p['type'] != PROPERTY_TYPES.get(prop['type']) or \
                    p['value'] != property_bytes(prop, what):
                fails.append('%s does not set %s to %r' % (what, prop['name'], prop['value']))
    fails.extend(scripts_off_verify(policy, source_win, win, last, lambda e: copy_record(
        plugins[e.pi], e, rn, lambda src, kind: string_table(data_dir, src.name, kind), 'questScriptsOff')))
    for desc in manifest.get('gatesUnlocked', []):
        e = win.get((b'REFR', ref_key(desc)))
        tags = [t for t, _ in subrecords(plugins[e.pi].data(e))] if e else []
        if e is None or e.pi != last.index or b'XLOC' in tags or b'VMAD' in tags:
            fails.append('town gate %s is left locked' % desc)
    # Every place the policy gives a hold is in that hold, by this plugin's
    # own record, read the way scripts/dev/Build-BuildingHolds.py reads it.
    rules = json.load(open(POLICY, encoding='utf-8')).get('placeHolds') or {}
    for row in rules.get('locations', []):
        e = win.get((b'LCTN', ref_key(row['location'])))
        if e is None or e.pi != last.index or form_field(plugins, e, b'PNAM') != ref_key(row['parent']) or                 hold_of(plugins, win, ref_key(row['location'])) != row['holdEdid']:
            fails.append('location %s %s is not in %s by this plugin' % (row['location'], row['edid'], row['holdEdid']))
    for row in rules.get('cells', []):
        e = win.get((b'CELL', ref_key(row['cell'])))
        loc = form_field(plugins, e, b'XLCN') if e is not None else None
        if e is None or e.pi != last.index or loc != ref_key(row['location']) or \
                hold_of(plugins, win, loc) != row['holdEdid']:
            fails.append('room %s %s is not in %s by this plugin' % (row['cell'], row['edid'], row['holdEdid']))
    for desc in manifest['refs']['disabled']:
        e = win.get((b'ACHR', ref_key(desc)))
        tags = [t for t, _ in subrecords(plugins[e.pi].data(e))] if e else []
        if e is None or not e.flags & DISABLED or b'XESP' in tags or b'VMAD' in tags:
            fails.append('cut actor %s is left able to show' % desc)
    off = set(manifest['refs']['disabled']) | set(manifest['refs']['deleted']) | \
        set(manifest['refs']['alreadyOff']) | set(manifest['refs']['corpseKept']) | \
        set(manifest['refs'].get('heldByServer', []))
    retired_quests = {ref_key(q['quest']) for kind in ('stopped', 'modStopped', 'talkStopped')
                      for q in manifest['quests'].get(kind, [])}
    protected = protected_authored_corpses(source_plugins, source_win, catalogue, policy, retired_quests)
    already_off = {ref_key(desc) for name in ('alreadyOff', 'deleted') for desc in manifest['refs'][name]}
    if {ref_key(desc) for desc in manifest['refs']['corpseKept']} != protected - already_off:
        fails.append('authored corpses left visible do not match their surviving dependencies')
    for row in catalogue['npcs']:
        if not row['keep'] and row['ref'] != '14:Skyrim.esm' and row['ref'] not in off:
            fails.append('cut actor %s is in no list' % row['ref'])
    kept = {q['quest'] for q in manifest['quests']['kept']}
    mods = {q['quest'] for kind in ('modStopped', 'talkStopped') for q in manifest['quests'].get(kind, [])}
    for (tag, gid), e in win.items():
        if tag != b'QUST':
            continue
        d = desc_of(gid, canon)
        if (gid[0] not in VANILLA and d not in mods) or d in kept:
            continue
        pairs = subrecords(plugins[e.pi].data(e))
        tags = [t for t, _ in pairs]
        dnam = dict(pairs)[b'DNAM']
        after = tags.index(b'NEXT') + 1 if b'NEXT' in tags else None
        if e.pi != last.index or struct.unpack_from('<H', dnam, 0)[0] & START_GAME_ENABLED or \
                after is None or after >= len(pairs) or pairs[after] != (b'CTDA', NEVER_TRUE):
            fails.append('quest %s is left able to start' % d)
    stopped = {q['quest'] for q in manifest['quests']['stopped']} | mods
    for row in manifest['arrivalTalk']:
        if row['quest'] not in stopped and row['quest'] not in kept:
            fails.append('arrival talk %s %s is in no list: decide it in the policy'
                         % (row['quest'], row['edid']))
    # No floor item is left able to show (#3077), and nothing follows one off
    # or on through its enable parent.
    bases = floor_bases(plugins, win, canon)
    if policy['corpses']['action'] == 'remove-all':
        bases.update(corpse_bases(plugins, win, policy))
        source_win.update(winners(source_plugins, {b'CONT', b'NPC_'}))
        placements, bag = quest_satchels(source_plugins, source_win, rn, blocked)
        for fid, flags, raw, _ in placements + [bag]:
            tag = b'CONT' if fid == bag[0] else b'REFR'
            actual = win.get((tag, last.gid(fid)))
            if not actual or actual.pi != last.index or actual.flags != flags or last.data(actual) != raw:
                fails.append('missing or altered quest satchel %x' % fid)
        for (tag, key), entry in win.items():
            if tag == b'ACHR' and entry.flags & 0x200 and not entry.flags & (DISABLED | DELETED):
                fails.append('actor placed dead is still visible: ' + desc_of(key, canon))
    found, parents = floor_scan(plugins, win, bases)
    bodies_off = sorted(desc_of(g, canon) for g, (e, kind) in found.items()
                        if kind == CORPSE_KIND and e.pi == last.index)
    if bodies_off != manifest.get('corpseModelsOff', []):
        fails.append('the disabled corpse model placements differ from the manifest')
    floor = manifest.get('floorItems') or {}
    # The ones a never-copied plugin places are held off by the server, and
    # nothing else of theirs may be.
    by_server = set(floor.get('heldByServer') or [])
    here = 0
    for g, (e, kind) in found.items():
        tags = [t for t, _ in subrecords(plugins[e.pi].data(e))]
        if e.flags & DELETED:
            continue
        if desc_of(g, canon) in by_server:
            continue
        if e.flags & DISABLED and b'XESP' not in tags and b'VMAD' not in tags:
            here += e.pi == last.index
            continue
        fails.append('floor item %s (a %s) is left able to show' % (desc_of(g, canon), kind))
    if here != floor.get('off'):
        fails.append('%d floor items are off by this plugin, and the manifest says %s' % (here, floor.get('off')))
    mine = {g for g, (e, _) in found.items() if e.pi == last.index}
    # No hold-only plant or ore (#3150) is left able to show outside its hold,
    # and none in its hold is switched off here. The holds are read off the
    # records in the load order with the plugin at its end, so the places it
    # gives a hold count without the policy.
    hold_bases, _ = hold_only_rows(json.load(open(POLICY, encoding='utf-8')))
    hold_scan = {g: HOLD_ONLY + r['produce'] for g, r in hold_bases.items()}
    hold_found, _ = floor_scan(plugins, win, hold_scan)
    hold_place = ref_holds(plugins, win)
    held_off = set((manifest.get('holdOnly') or {}).get('heldByServer') or [])
    hold_here = 0
    for g, (e, kind) in hold_found.items():
        src = plugins[e.pi]
        row = hold_bases[src.gid(struct.unpack('<I', dict(subrecords(src.data(e)))[b'NAME'])[0])]
        tags = [t for t, _ in subrecords(src.data(e))]
        off = bool(e.flags & DELETED) or (e.flags & DISABLED and b'XESP' not in tags and b'VMAD' not in tags)
        if hold_place(e) == row['holdEdid']:
            if e.pi == last.index:
                fails.append('%s %s stands in %s and is switched off here' % (row['name'], desc_of(g, canon),
                                                                                row['holdEdid']))
            continue
        hold_here += e.pi == last.index and off
        if not off and desc_of(g, canon) not in held_off:
            fails.append('%s %s is left able to show outside %s' % (row['name'], desc_of(g, canon), row['holdEdid']))
        if e.pi == last.index:
            mine.add(g)
    if hold_here != len((manifest.get('holdOnly') or {}).get('off') or []):
        fails.append('%d hold-only plants and ores are off by this plugin, and the manifest says %d'
                     % (hold_here, len((manifest.get('holdOnly') or {}).get('off') or [])))
    # Every seam the manifest turns to an ordinary ore (#7477) wins here,
    # standing, with that ore's vein as its base, and the vein is one of
    # game/data/ores.json that gives that ore.
    with open(ORES, encoding='utf-8') as f:
        seam_rows = {ref_key(b): r for b, r in json.load(f)['ores'].items()}
    for row in ((manifest.get('holdOnly') or {}).get('swapped') or []) + \
            ((manifest.get('onePlace') or {}).get('swapped') or []):
        e = win.get((b'REFR', ref_key(row['ref'])))
        if e is None or e.pi != last.index or e.flags & (DELETED | DISABLED):
            fails.append('the seam %s is not standing in this plugin' % row['ref'])
            continue
        b = last.gid(struct.unpack('<I', dict(subrecords(last.data(e)))[b'NAME'])[0])
        if b != ref_key(row['base']) or (seam_rows.get(b) or {}).get('name') != row['is']:
            fails.append('the seam %s is not the %s vein %s here' % (row['ref'], row['is'], row['base']))
    # Every scenery sack (#9500) wins here as the placement it was, with its
    # container as its base, and no placement of either static is left.
    source_win.update(winners(source_plugins, {b'STAT', b'CONT'}))
    sack_bases = scenery_sack_bases(source_plugins, source_win)
    opened = (manifest.get('scenerySacks') or {}).get('opened') or []
    if not opened:
        fails.append('no scenery sack was given its container')
    strings_of = lambda src, kind: string_table(data_dir, src.name, kind)
    for row in opened:
        g = ref_key(row['ref'])
        before, after = source_win.get((b'REFR', g)), win.get((b'REFR', g))
        if before is None or sack_bases.get(ref_key(row['was'])) != ref_key(row['is']):
            fails.append('the scenery sack %s is not a placement of %s' % (row['ref'], row['was']))
            continue
        fid, flags, data, _ = scenery_sack_override(source_plugins, before, ref_key(row['is']), rn, strings_of)
        if after is None or after.pi != last.index or after.fid != fid or after.flags != flags \
                or last.data(after) != data:
            fails.append('the scenery sack %s is not the container %s where it stood' % (row['ref'], row['is']))
    left, _ = floor_scan(plugins, win, {g: SACK for g in sack_bases})
    for g, (e, _) in sorted(left.items()):
        if not e.flags & DELETED:
            fails.append('the scenery sack %s still cannot be opened' % desc_of(g, canon))
    # No cell is left a visitor would be a trespasser in (#9515), and each one
    # made public is this plugin's own copy.
    rooms = manifest.get('publicCells') or {}
    made_open, left_shut = rooms.get('cells') or [], set(rooms.get('left') or [])
    if not made_open:
        fails.append('no cell was made public')
    for desc in made_open:
        e = win.get((b'CELL', ref_key(desc)))
        if e is None or e.pi != last.index:
            fails.append('the cell %s is not public by this plugin' % desc)
    for g, e in private_cells(plugins, win):
        if desc_of(g, canon) not in left_shut:
            fails.append('a visitor to the cell %s is still a trespasser' % desc_of(g, canon))
    # Nobody the game plays has a line left to say (#9995).
    tables = {}

    def line_strings(src, kind):
        if (src.name, kind) not in tables:
            tables[(src.name, kind)] = string_table(data_dir, src.name, kind)
        return tables[(src.name, kind)]

    for g in sorted(speaking_quests(plugins, win, line_strings)):
        fails.append('somebody in the quest %s can still speak' % desc_of(g, canon))
    # Every new seam (#7477) is this plugin's own, standing in its cell, on
    # the vein of its ore.
    for row in (manifest.get('newSeams') or {}).get('seams') or []:
        e = win.get((b'REFR', ref_key(row['ref'])))
        if e is None or e.pi != last.index or e.flags & (DELETED | DISABLED):
            fails.append('the new seam %s is not standing in this plugin' % row['ref'])
            continue
        if e.ctx[1] is None or last.gid(e.ctx[1]) != ref_key(row['cell']):
            fails.append('the new seam %s is not in %s' % (row['ref'], row['cell']))
        b = last.gid(struct.unpack('<I', dict(subrecords(last.data(e)))[b'NAME'])[0])
        if b != ref_key(row['base']) or (seam_rows.get(b) or {}).get('name') != row['ore']:
            fails.append('the new seam %s is not the %s vein %s' % (row['ref'], row['ore'], row['base']))
    for g, (e, p) in parents.items():
        if p in mine:
            fails.append('%s has the floor item or hold-only placement %s as its enable parent'
                         % (desc_of(g, canon), desc_of(p, canon)))
    return fails


def same_or_say(path, data, label):
    have = open(path, 'rb').read() if os.path.isfile(path) else None
    if have == data:
        print('  ok    %s is these bytes' % label)
        return True
    print('  DIFFERS  %s is not what this builds' % label)
    return False


def manifest_bytes(manifest):
    return (json.dumps(manifest, indent=1, ensure_ascii=False) + '\n').encode('utf-8')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA', DATA_DIR))
    ap.add_argument('--check', action='store_true', help='build in memory and compare; write nothing')
    ap.add_argument('--verify', action='store_true', help='check the plugin the committed recipe makes, in the load order')
    ap.add_argument('--tables', default=None,
                    help='the folder of gamemode tables (#5191); game/gamemode-tables when not given')
    ap.add_argument('--out', default='', help='where the plugin is written; Thornswood-Last.esp in --data when not given')
    args = ap.parse_args()
    out = args.out or os.path.join(args.data, PLUGIN)

    if args.verify:
        manifest = json.load(open(MANIFEST, encoding='utf-8'))
        try:
            made = last_recipe.make_from(open(RECIPE, 'rb').read(), [OWN_DIR, args.data])
        except last_recipe.RecipeError as x:
            print('STOP. %s could not be made from game/data/%s out of %s: %s.'
                  % (PLUGIN, os.path.basename(RECIPE), args.data, x))
            return 1
        fails = verify(args.data, made, manifest)
        for f in fails[:40]:
            print('  FAIL  ' + f)
        if fails:
            print('STOP. %d problem(s).' % len(fails))
            return 1
        c = manifest['counts']
        print('  ok    %d cut actors are off and nothing can switch them on; %d vanilla quests '
              'cannot start; %d kept by the policy; %d mod quests cannot start'
              % (c['actorsOff'], c['questsStopped'], c['questsKept'], c['modQuestsStopped']))
        print('  ok    %d more mod quests cannot start and %d topics are silent, so nobody speaks (#9995)'
              % (c.get('talkQuestsStopped', 0), c.get('topicsSilenced', 0)))
        print('  ok    %d locations and %d rooms are in the hold the policy gives them'
              % (c.get('placeLocations', 0), c.get('placeRooms', 0)))
        print('  ok    %d smith recipes ask the counts recost.json gives' % c.get('recipesRecosted', 0))
        print('  ok    %d recipes are at their trade\'s bench (recipes.json, #3120)' % c.get('recipesMoved', 0))
        print('  ok    %d recipes take their charcoal and handle (#6726)' % c.get('recipesFueled', 0))
        print('  ok    %d floor items are off and nothing can switch them on' % c.get('floorItemsOff', 0))
        print('  ok    %d hold-only plants and ores are off outside their hold, and none in it'
              % c.get('holdOnlyOff', 0))
        print('  ok    %d mod quests carry the script properties the policy sets'
              % c.get('questScriptProperties', 0))
        print('  ok    %d mod quests are without the script the policy takes off them (#8189)'
              % c.get('questScriptsOff', 0))
        return 0

    committed = {m.lower() for m in json.load(open(MANIFEST, encoding='utf-8'))['masters']} \
        if os.path.isfile(MANIFEST) else set()
    plugin, manifest, recipe = build(args.data, args.tables)
    c = manifest['counts']
    print('Built %s: %s bytes, %d masters' % (PLUGIN, format(len(plugin), ','), len(manifest['masters'])))
    print('  %d cut actors off, in %d cells and %d worldspaces' % (c['actorsOff'], c['cells'], c['worlds']))
    print('  %d leveled spots each place the one creature the catalogue picked (#7482); %d cells copied only '
          'for them' % (len(manifest['leveledSpots']['picked']), manifest['leveledSpots']['cellsAdded']))
    print('  %d owned cells made public, %d of them outdoors, so no visitor is a trespasser (#9515); %d cells '
          'copied only for it' % (c['cellsMadePublic'], manifest['publicCells']['outdoors'],
                                  manifest['publicCells']['cellsAdded']))
    for d in manifest['publicCells']['left']:
        print('    left: %s, which only a plugin nothing is copied from has' % d)
    print('  %d of their head NPCs copied so each keeps its own factions, aggression and scripts (#9465)'
          % len(manifest['leveledSpots']['heads']))
    print('  %d ids left for more of them (#10186)' % c['spotHeadIdsLeft'])
    print('  %d kept actors switched off for the server to make (#8886); %d cells copied only for them'
          % (len(manifest['keptOff']['refs']), manifest['keptOff']['cellsAdded']))
    print('  left as they are: %d deleted by a plugin, %d already off, %d authored corpses kept'
          % (len(manifest['refs']['deleted']), len(manifest['refs']['alreadyOff']),
             len(manifest['refs']['corpseKept'])))
    print('  %d vanilla quests stopped, %d kept, %d mod quests stopped'
          % (c['questsStopped'], c['questsKept'], c['modQuestsStopped']))
    print('  %d more mod quests stopped because somebody in them speaks (#9995):' % c['talkQuestsStopped'])
    for row in manifest['quests']['talkStopped']:
        print('    %s (%s, from %s)' % (row['quest'], row['edid'], row['wonBy']))
    for row in manifest['silentTopics']:
        print('  the topic %s of the kept quest %s is silent' % (row['topic'], row['quest']))
    for row in manifest['placeHolds']['locations']:
        print('  %s (%s): parent %s -> %s, in %s' % (row['place'], row['edid'], row['parentWas'] or 'none',
                                                    row['parent'], row['hold']))
    for row in manifest['placeHolds']['rooms']:
        print('  %s (%s): no location -> %s, in %s' % (row['place'], row['edid'], row['location'], row['hold']))
    print('  %d smith recipes re-costed (recost.json, #613)' % c['recipesRecosted'])
    print('  %d recipes moved to their trade\'s bench here, %d in each person\'s game (recipes.json, #3120)'
          % (c['recipesMoved'], c['recipesMovedInGame']))
    print('  %d forge, skyforge and smelter recipes take their charcoal and handle here, %d in each person\'s '
          'game (fuel-by-recipe.json, #6726)' % (c['recipesFueled'], c['recipesFueledInGame']))
    for row in manifest['questScriptProperties']:
        print('  %s (%s, from %s): %s' % (row['quest'], row['edid'], row['winner'],
                                         ', '.join('%s %s' % (k, json.dumps(v)) for k, v in row['set'].items())))
    for row in manifest['questScriptsOff']:
        print('  %s (%s, from %s): without %s' % (row['quest'], row['edid'], row['winner'], row['script']))
    for row in manifest['notCopiedFrom']['takenFromBelow']:
        print('  never copied from: %s' % row)
    for row in manifest['notCopiedFrom']['carried']:
        print('  carried from a never-copied plugin (the policy allows it): %s' % row)
    fl = manifest['floorItems']
    print('  %d floor items off (%s); left as they are: %d deleted by a plugin, %d already off'
          % (fl['off'], ', '.join('%d %s' % (n, k) for k, n in fl['byType'].items()), fl['deleted'], fl['alreadyOff']))
    ho = manifest.get('holdOnly')
    if ho:
        for row in ho['resources']:
            print('  hold-only %s %s in %s: %d stay, %d outside it' % (row['kind'], row['name'], row['hold'],
                                                                      row['kept'], row['outside']))
        print('  %d hold-only plants and ores off; left as they are: %d deleted by a plugin, %d already off; '
              '%d held off by the server; %d cells copied only for them'
              % (len(ho['off']), len(ho['deleted']), len(ho['alreadyOff']), len(ho['heldByServer']), ho['cellsAdded']))
    if ho:
        print('  %d hold-only ore seams turned to an ordinary ore outside their hold (#7477)'
              % len(ho.get('swapped') or []))
    op = manifest.get('onePlace')
    if op:
        print('  %d rare seams turned to an ordinary ore outside their one place (#7477); left shut: %s; '
              '%d cells copied only for the turned seams'
              % (len(op['swapped']), ', '.join('%d %s' % (n, k) for k, n in op['left'].items()) or 'none',
                 op['seamCellsAdded']))
    print('  %d cells copied only for the floor items, by the plugin that wins each:' % fl['cellsAdded'])
    for name, n in sorted(fl['cellsAddedByWinner'].items(), key=lambda x: -x[1]):
        print('    %6d  %s%s' % (n, name, '' if name.lower() in committed else
                                  '   (not a master of the committed plugin)'))
    fails = verify(args.data, plugin, manifest)
    if fails:
        for f in fails[:40]:
            print('  FAIL  ' + f)
        print('STOP. what this built does not verify. Nothing was written.')
        return 1
    print('  ok    read back in the load order: every cut actor off, every cut quest unable to start, '
          'every place in the hold the policy gives it, no floor item able to show')
    import importlib.util
    spec = importlib.util.spec_from_file_location('plugin_clean',
                                                  os.path.join(os.path.dirname(__file__), 'Check-PluginClean.py'))
    clean = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(clean)
    if not clean.check_build(PLUGIN, plugin, args.data, manifest['loadOrder']):
        print('STOP. The masters check did not pass. Nothing was written.')
        return 1

    r = manifest['recipe']
    print('  ok    the recipe makes it back byte for byte from %d plugins and string tables: %s bytes, '
          '%s of them Thornswood\'s own (%s inside records)'
          % (r['sources'], format(r['size'], ','), format(r['ownBytes'], ','), format(r['ownBytesInRecords'], ',')))
    if args.check:
        a = same_or_say(RECIPE, recipe, 'game/data/' + os.path.basename(RECIPE))
        # The manifest is compared as what it says, not as bytes.
        have = json.load(open(MANIFEST, encoding='utf-8')) if os.path.isfile(MANIFEST) else None
        b = have == json.loads(manifest_bytes(manifest).decode('utf-8'))
        print('  %s game/data/last-plugin.json %s' % (('ok   ', 'says what this builds') if b else
                                                       ('DIFFERS', 'is not what this builds')))
        c = gamemode_tables.is_current('HELD_BY_SERVER', held_table(manifest), args.tables)
        print('  %s the HELD_BY_SERVER table %s' % (('ok   ', 'is what this builds') if c else
                                                          ('DIFFERS', 'is not what this builds')))
        d = gamemode_tables.is_current('RECIPES_MOVED_IN_GAME', moved_table(manifest), args.tables)
        print('  %s the RECIPES_MOVED_IN_GAME table %s' % (('ok   ', 'is what this builds') if d else
                                                                 ('DIFFERS', 'is not what this builds')))
        return 0 if a and b and c and d else 1
    with open(out + '.making', 'wb') as f:
        f.write(plugin)
    os.replace(out + '.making', out)
    with open(RECIPE, 'wb') as f:
        f.write(recipe)
    with open(MANIFEST, 'wb') as f:
        f.write(manifest_bytes(manifest))
    gamemode_tables.write('HELD_BY_SERVER', held_table(manifest), args.tables)
    gamemode_tables.write('RECIPES_MOVED_IN_GAME', moved_table(manifest), args.tables)
    print('Wrote %s, game/data/%s, game/data/last-plugin.json, the HELD_BY_SERVER table (%d) and the '
          'RECIPES_MOVED_IN_GAME table (%d)'
          % (out, os.path.basename(RECIPE), len(manifest['floorItems']['heldByServer']) + len(manifest['refs']['heldByServer']) +
             len((manifest.get('holdOnly') or {}).get('heldByServer', [])), len(manifest['benchMovesInGame'])))
    return 0


def held_table(manifest):
    """The HELD_BY_SERVER table, as JSON text: the floor items, cut actors and
    hold-only plants and ores Thornswood-Last.esp cannot switch off without
    copying a plugin it never copies from, which the server holds off instead
    (#3077, #2454, #3150). game/data/last-plugin.json says the same in
    floorItems.heldByServer, refs.heldByServer and holdOnly.heldByServer."""
    return json.dumps(sorted(manifest['floorItems']['heldByServer'] +
                             manifest['refs']['heldByServer'] +
                             (manifest.get('holdOnly') or {}).get('heldByServer', [])))


def moved_table(manifest):
    """The RECIPES_MOVED_IN_GAME table, as JSON text: the recipes moved to
    their trade's bench (#3120) that Thornswood-Last.esp cannot carry without
    copying a plugin it never copies from, which each person's game moves
    instead: the bench keyword each moves from and to, and its inputs as
    [item, count] as the record asks them."""
    rows = {r['recipe']: {'name': r['name'], 'out': r['out'], 'from': r['from'], 'to': r['to'],
                          'inputs': r['inputs']} for r in manifest['benchMovesInGame']}
    return json.dumps(rows, sort_keys=True, ensure_ascii=False)



if __name__ == '__main__':
    sys.exit(main())
