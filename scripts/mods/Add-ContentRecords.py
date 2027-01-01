"""
Add-ContentRecords.py

Writes Thornswood-Content.esp, the whole file, from its sources: every record
of Thornswood's own from the numbers in this script, the overrides of
Bethesda's records it carries, the cells and worldspaces its placements stand
in from Bethesda's own records, and the placements of Thornswood's kilns, salt
quarries, hives and labs from game\\data\\station-sites.json. Since #2553
nothing in it is the salvaged plugin's (see THE SALVAGED RECORDS, REMADE, and
WHERE THE STATIONS STAND, below).

BUILT FROM ITS SOURCES, NOT EDITED IN PLACE (#5191)

Until #5191 this read the committed plugin, kept every record it did not
write, edited the ones it did where they stood and wrote the file back, so
every content pull request changed the same binary file and two of them
could never merge side by side. Patrick picked B on #5191 (1 Nov 2026):
nothing generated is committed, and what needs the game's data is built
where the game is. So this reads no plugin of Thornswood's: it starts from
nothing and writes the header, every record and every group, and the same
sources and the same game give the same file, byte for byte.

It needs the game. Its overrides and its cells and worldspaces are copies of
the winning masters' own records, its fine dishes wear their dishes' looks
(one of them Gourmet.esp's), and the cells' names come from the masters'
string tables. The copy of the five masters GitHub's runners can download
(gitlab.com/pospelov/se-data, THIRD-PARTY.md) is an older release of the game
than Thornswood plays, and measured on 12 November 2026 it gives other bytes
for the Tamriel and Solstheim worldspaces and the fine Ash Yam soup, and has
no string tables at all. So it is built on the box, from the game's files
there, or on a PC with the game.

The six records that were only ever in the committed file are written here
now: the welcome letter and the ten passage books and the deed from their
own numbers (THE BOOKS' OWN NUMBERS), and the five Dwarven scrap overrides
of #613, which Collapse-DwarvenIngots.py wrote into the file once, copied
from Skyrim.esm (THE DWARVEN SCRAP RECIPES). The groups go in GROUP_ORDER
and the records in the order this writes them; the cells' blocks are sorted,
and the eight bytes at the end of each group header that the game does not
read are written as nothing.

THE SALVAGED RECORDS, REMADE (#2553)

Until #400 the plugin's header said its crafting and gathering records were
salvaged from another server's plugin, and no permission from that server's
makers is recorded. Patrick, 15 October 2026, option B on #2177: the salvaged
records are remade as Thornswood's own and the salvaged ones removed.
scripts\\mods\\List-SalvagedRecords.py lists them in
scripts\\mods\\content-salvaged.json, with what became of each:

  remade    the two keywords, the kiln, the alchemy lab, the salt quarry, the
            beehive, the notice board, the four grades of charcoal, their four
            recipes, the pickaxe and the axe. Each is written below from
            Thornswood's rulebook and pointers to Bethesda's own records, its
            form id and editor id kept because the gamemode, the tables and
            the saves name them. Six recipes come out the bytes the plugin
            held, because every field of them is a fact the rulebook states
            (the Charburner and Edgewright pages); the register says which.
  dropped   the other server's placements: its 57 of Thornswood's kiln (8),
            salt quarry (11), hive (13) and alchemy lab (25) at the spots it
            chose, which went on Patrick's A of 16 October when Thornswood
            stood its own; Skyrim's own objects put where it chose and notice
            boards placed switched off; its changes to Skyrim's own
            placements (80 switched off, 32 moved, turned or resized, 3
            relinked, 4 that change nothing); and a chest of ore nothing names.
  Bethesda's  the salvaged cells and worldspaces. The plugin carries one only
            while Thornswood has something in it, written from the winning
            master's own record by Build-LastPlugin.py's copier, never the
            salvaged copy.

WHERE THE STATIONS STAND (#2553)

Patrick, 16 October 2026, A on #2553: Thornswood measures its own spots for
its kilns, salt quarries, hives and labs, the way the woodworking benches were
placed, and this plugin places them. scripts\\dev\\Build-StationSites.py
measures each spot over the whole load order into game\\data\\station-sites.json
(docs\\systems\\station-placement.md says the rule for each kind); this writes
one placement for each row, its base, its point and its turn and nothing
else, in the cell the row names, under the form id the row gives. A cell or
worldspace a placement stands in is copied from the winning master's own
record (--masters); the builder has already refused any spot whose cell a mod changes, so the copy
changes nothing in the game. The placements' form ids start at 0x05015500,
which no version of this plugin ever used, so no change form a save holds for
an old placement can land on a new one.

Before #2553 most of Thornswood's own items here were clones of the salvaged
charcoal and its recipe; they are written from their own numbers now as well.
The tool refuses to write a plugin that holds any salvaged record the
register does not keep, by its bytes under any editor id, or by its form id
for one that left before #2553 (the skill manuals, the Execution Block).
game\\tests\\test-2553-salvaged-gone.js holds the committed plugin to the register.

WHY

Patrick, 21 September: "the woodworker should be able to make handles that the
smith needs for Pickaxes, Shovels, Axes and other items that have wooden handles
like that", on top of "axes, pickaxes and shovels can eventually break and you
have to get a new one from a smith making them".

A tool that breaks has to be replaceable, and the only honest replacement is one
somebody made. Two of the three already are: ThornswoodRecipeWeaponPickaxe and
ThornswoodRecipeWeaponAxe ship in this plugin, both Smith/Edgewright, one iron
ingot each at a forge. The shovel had no recipe at all, so the sentence a farmer
reads when their shovel snaps was not true for them. And nothing anywhere needed
a woodworker, so a smith could make every tool in the game on their own.

So this adds:

    ThornswoodRecipeKeyMold       one iron ingot into a blank key mold.
    ThornswoodRecipeKey           one iron ingot into a key. Since #2487 it carries
                                  NEVER_TRUE, so no forge lists it: a key is cut
                                  and named by the server at the forge's lock key.
                                  Kept, not deleted, so its form id stays taken.
                                  Before that: named server side
                                  for whichever stamped mold is in the pack.

                                  Both added 23 September, at a forge. The
                                  property system's two items had no maker:
                                  the only mold in the world was conjured by
                                  /mold at a door, so the ceremony had to
                                  happen before the object existed and a smith
                                  on their own could never reach a key.
                                  Patrick: "you make a mold, mold gets used on
                                  door to assign mold to the door, than key
                                  uses that mold during crafting to make a key
                                  to specifically that house and it can be
                                  reused".

    ThornswoodMiscToolHandle      the handle itself. A MISC on Skyrim's own
                                  charcoal stick,
                                  Clutter\\Quest\\TG06CharcoalStick.nif: a stick,
                                  which is what a handle looks like. No new mesh
                                  has to ship.
    ThornswoodRecipeToolHandle    the woodworker turns firewood into handles.
    ThornswoodRecipeToolShovel    the smith makes the shovel that had no recipe.

and edits ThornswoodRecipeWeaponPickaxe and ThornswoodRecipeWeaponAxe so that
both of them want a handle as well as the ingot. After this, no tool in the game
exists without a woodworker and a smith between them.

WHICH BENCH THE HANDLE IS MADE AT, AND THE ONE THAT WAS TRIED FIRST

The handle is made at the charcoal kiln, which is a bench woodworkers already
stand at. The sister half rule means a Woodwright gets the novice work of the
Charburner for nothing, so both halves can cut handles.

WHAT WAS TRIED AND TAKEN BACK OUT, because it is worth somebody not trying it
again. The first attempt overrode all three of Skyrim's chopping block FURN
records, turning WBDT from 00ff, not a bench, to 01ff, the create-object bench
the cooking pot and the tanning rack use, so that every chopping block in the
province became a crafting table. Patrick, the same day: "The chopping block
shouldn't be a bench just for getting the firewood and not usable by non
woodworkers and also have the animation script". So the records are Bethesda's
and untouched, and the chopping block is answered server side in gamemode.js by
chopWood instead: the Woodwright's verb, axe required, firewood out.

THE EXECUTION BLOCK, TAKEN OUT OF SOLITUDE (issue #400)

Since #2553 the step that took it out is gone from this tool: the block and
its placement are salvaged records the register says left before #2553, so the
tool refuses a plugin that carries either again. What follows is why it went.

The plugin came from another server, and the last trace of that server's name
in it was a script: FURN 0x05DF7B34, ThornswoodExecutionerChoppingBlock, the
headsman's block placed once in Solitude (REFR 0x05DFCC75), carried a VMAD
attaching the other server's chopping script, named with its prefix, with one
property pointing at Skyrim.esm's executioner swing, IDLE 0x0F95BE. That
script was never in C:\\Thornswood\\Game, the
Steam copy or any pack, measured 20 and 24 September, so it has never run for
anybody here. It is the headsman's block, not a woodcutting one: firewood comes
from the three vanilla chopping blocks, answered server side by chopWood.

Patrick, 28 September, given scenery, the executioner's swing, or removal:
"3. Take it out of Solitude." So this takes the placed reference out of its
cell and, because nothing else points at it, the block's base record as well.
The script goes with it.

WHY REMOVED AND NOT FLAGGED INITIALLY DISABLED AND DELETED. The usual way to
take a reference out of the world is to mark it Initially Disabled, and the
xEdit habit of "undelete and disable" exists for one case: a reference that
belongs to a MASTER, which other plugins may point at, where removing the
override would bring the master's copy back and deleting it outright crashes
anything that still names it. Neither applies here. Both records belong to
this plugin (the 05 at the front of both ids is this file, after its five
masters), no plugin in the game folder lists this one as a master (104 read,
28 September), and nothing in this file or the gamemode names either id. So
the records simply stop existing, which is what Skyrim sees for a form that
was never added, and what an editor does when it removes a record a plugin
itself added. The server's reader (engine\\skymp, WorldState::AttachEspmRecord)
would skip a reference flagged 0x800 or 0x20 as well; it walks groups by their
size fields, which this rewrites, so it reads the smaller file the same way. A
change form the server may have saved for that reference is kept aside and
never loaded (LoadChangeForm defers a form id the plugin does not create, and
skips one whose base is gone), so nothing has to be cleaned out of a save.

THE HEADER'S DESCRIPTION (issue #400, Patrick, 12 October)

The plugin's header carries a description (SNAM), which Vortex and other mod
tools show beside the plugin. Until 12 October it still said the content was
salvaged from the other server, by that server's full name, and was out of
date besides. Patrick's answer B on #400: the description says what the plugin
is for Thornswood, the salvaged records stay, and the other server's name is
mentioned nowhere. So this writes Thornswood's description into the header it
builds, and refuses to write a file whose header or any record still carries
the other server's full name.

Since #2993 the description is built from the records the written plugin
holds. Until then it was one sentence typed into this script, and nothing held
it to the plugin: on 21 October it still listed the skill manuals, which left
on 21 September, and named neither the woodworking bench, the furniture, the
teas, the well and water buckets nor the burnt and fine meals, all added since.
Until 22 December each kind of record had a row of words of its own, so every
pull request that added one wrote in the same few lines and spent some of the
same 512 bytes: two that each fitted alone did not fit together (#8455). Now
the words belong to the record types, which are few and do not grow with what
is added (KINDS). A new record is in the description by being in the plugin.

A RECORD OF A NEW TOPIC GOES IN A FILE OF ITS OWN

scripts\\mods\\content_records holds a file per topic, and this tool writes the
records of every file it finds there, so two pull requests that add two topics
touch no line in common. Its README says what a file has. A new record takes
own_id('<its editor id>') for its form id (scripts\\mods\\content_ids.py), and
this tool stops on an id that two things take or that somebody picked by hand.

If something ever does point at the base record, the tool keeps the base,
takes only its script off as before, says what points at it, and still takes
the placed reference out. If something points at the placed reference, it
stops and writes nothing.

WHAT IT PROVES BEFORE IT WRITES

It reads the file it built back with the parser Remove-DeadRecords.ps1 and
Remove-DeadConditions.py share, and checks that every record reads back as
it was built; that no form id and no editor id is written twice; that the
header's record count matches what is actually in the file; that the
placements are the station table's and what a dungeon takes out of the world,
each in its cell; that no record is a
salvaged one or a retired one; and that neither the other server's full name
nor either of its short forms is in the header or in any record's editor id,
attached script or text, and its full name and longer short form in no
record's bytes at all, compressed records included.

It copies no compressed record from a master, and it refuses to write two
records under one editor id, because two records with one name is the kind
of thing that is found months later.

THE THREE REPAIR KITS (issue #1384)

docs/systems/durability.md: a worn piece is mended with a kit, not at the
grindstone and not at the armour table. Patrick, 4 October, asked for a
suggested recipe for each, written on that page. Cheap, every input from
Skyrim.esm, and every input something a class already supplies at novice,
so the half that makes the kit can get its makings on day one:

    ThornswoodMiscWeaponKit       the Weapon Kit, a MISC.
    ThornswoodMiscArmorKit        the Armor Kit, a MISC.
    ThornswoodMiscSewingKit       the Sewing Kit, a MISC.
    ThornswoodRecipeWeaponKit     1 iron ingot and 1 leather strips, at a forge.
                                  Smith, Edgewright.
    ThornswoodRecipeArmorKit      1 iron ingot and 1 leather, at a forge.
                                  Smith, Platewright.
    ThornswoodRecipeSewingKit     1 tundra cotton and 1 leather strips, at a
                                  tanning rack. Tailor, Haberdasher.

The owner and the half are not readable off a MISC at a forge or a tanning
rack, so all three are named in records/recipe-owners.json (RECIPE_OWNER
in scripts/dev/Build-RecipeTable.ps1), the same as the key mold. The rank is the
dearest input, which is novice for all three.

The Sewing Kit uses tundra cotton directly with leather strips. It was
offered as linen wrap when nobody made that material. Linen now has its own
loom recipe; the kit keeps its original cotton recipe. Tundra cotton is a
gatherer's at novice and is already on the crude pole.
The tanning rack, not the loom, because the loom's keyword is a mod's record
(MCE_CraftingLoom, 6ce000:Update.esm) and these recipes name only Skyrim.esm.

All three MISC records wear Skyrim's charcoal stick, like the handle, so no
new mesh has to ship.

THE FOUR TREATMENTS (issue #1383)

docs/systems/injury.md: a bandage stops a bleed, a splint holds a break, a
poultice cuts the wound fever chance, and a physicker's remedy closes a cut
and clears one ordinary disease. Patrick, 4 October, settled who makes each:
a bandage is a Haberdasher novice recipe at the loom, a splint a Woodwright
novice recipe at the kiln, and the poultice and the remedy Physicker recipes,
novice and advanced. What each one asks for was not said, so these are the
suggested recipes on #1383, every input something a class supplies, the rank
the dearest of them:

    ThornswoodMiscBandage         the Bandage, a MISC.
    ThornswoodMiscSplint          the Splint, a MISC.
    ThornswoodMiscPoultice        the Poultice, a MISC.
    ThornswoodMiscRemedy          the Physicker's Remedy, a MISC.
    ThornswoodRecipeBandage       1 tundra cotton, at the loom. Tailor,
                                  Haberdasher. Novice: a gatherer's cotton.
    ThornswoodRecipeSplint        1 firewood and 1 leather strips, at the kiln.
                                  Woodworker, Woodwright. Novice: the
                                  woodworker's firewood, the hunter's leather.
    ThornswoodRecipePoultice      1 tundra cotton and 1 garlic, at the alchemy
                                  lab. Alchemist, Physicker. Novice: both a
                                  gatherer's at novice.
    ThornswoodRecipeRemedy        1 mudcrab chitin and 1 blue mountain flower,
                                  at the alchemy lab. Alchemist, Physicker.
                                  Advanced: the flower is a gatherer's at
                                  advanced, and the chitin cures disease.
    ThornswoodRecipePotion...     the ten potions the dungeon pile used to pay,
                                  at the alchemy lab. Alchemist, Physicker
                                  (#3470, THE PHYSICKER'S POTIONS below).

THE LOOM IS A MOD'S BENCH, AND THIS PLUGIN CAN STILL NAME IT. The loom's
keyword is MCE_CraftingLoom, which MoreCraftableEquipment.esp injects into
Update.esm's own numbering as 0x6CE000 (game/data/recipes.json reads it as
6ce000:Update.esm, and the gamemode's TWO_HANDS and BENCH_ACCESS key it the
same way). Update.esm is this plugin's master 01, so 0x016CE000 here is that
keyword, with no new master. The repair kits stayed off the loom because
they named only Skyrim.esm; Patrick asked for the bandage at the loom.

THE ALCHEMY LAB IS THIS PLUGIN'S OWN. ThornswoodCraftingAlchemyWorkbench
(FURN 0x5042E69) is a create-object bench, WBDT 01 10, placed in the apothecary
of each hold capital (WHERE THE STATIONS STAND, above), and carries ThornswoodCraftingAlchemy (KYWD 0x5042E6B), which no recipe named
until now. Skyrim's own alchemy lab cannot show a recipe at all: it brews from
the effects ingredients share. So the physicker's two are made at this one.

The owner and the half are named in records/recipe-owners.json (RECIPE_OWNER
in scripts/dev/Build-RecipeTable.ps1), because none of the four can be read off a
MISC at these benches. All four MISC records wear Skyrim's charcoal stick,
like the kits, so no new mesh has to ship.

THE HEARTHFIRE HOUSE PARTS, TAKEN OFF THE FORGE (issue #2258)

Patrick, 25 September: house parts show as craftable "instead of not
existing". Nobody builds a Hearthfire house here: property is a deed and a key
cut from a mold. The server already refuses the four (the 'nobody' rows of
$NOBODY_MAKES in scripts/dev/Build-RecipeTable.ps1, carried into the gamemode's
recipe table), but the forge menu still lists them, because a menu entry is
read on the machine in front of the person from the record, and no server code
reaches it.

So this plugin overrides the four HearthFires.esm recipes, BYOHRecipeNails,
BYOHRecipeHinge, BYOHRecipeLock and BYOHRecipeFittings, and gives each a
condition that is never true: GetItemCount of gold, on the person at the bench,
less than 0. Nobody carries less than no gold, so Skyrim's crafting menu never
lists them, and the server, which has GetItemCount (condition_functions in the
fork), turns the craft down on its own account too if a client ever asks.
Nothing else on the records changes: the same inputs, output, bench and count,
so the override is the record Bethesda wrote plus one line.

The records are read out of HearthFires.esm in the game's Data folder
(--masters), and their form ids are written in this plugin's numbering
(HearthFires.esm is its master 03 and its own records are 02 in its own file).
No later plugin in the load order overrides them (read 11 October
across the main install's load order), so this override is the one that wins.

The other way, the one the Dwarven scrap recipes take (#613), is to drop the
BNAM so no bench lists the recipe. The condition is used here because it keeps
the bench on the record, which is what recipes.json and the gamemode read as
the recipe's bench, and because the server then refuses it too.

THE MASTER KEY (issue #2254)

    ThornswoodMiscMasterKey       one KEYM, named per instance in the pack:
                                  "Master key to Breezehome, no. 12". Handed
                                  with the deed at a claim and cut again at a
                                  forge by the server, so no recipe. On the
                                  key's mesh, weightless, worth nothing.
                                  A KEYM since #7171, so it sorts under Keys.

THIS IS A SHIPPED FILE, so its size changing means a release and every client
downloading it again.

THE WOODWORKING BENCH (#516)

Patrick, 12 October 2026: bows, arrows, instruments and fishing poles listed at
the forge are a woodworker's job. Trade ownership was already correct; the forge
menu is wrong because each COBJ's BNAM is still CraftingSmithingForge.

(A) This plugin gets its own woodworking bench: keyword
ThornswoodCraftingWoodworking and furniture ThornswoodCraftingWoodworkingWorkbench,
wearing Hearthfire's carpenter workbench mesh so no new art ships. The 26 recipes
this plugin can already reach (six Skyrim bows, twelve Dawnguard bows/arrows/bolts,
four Dragonborn bows/arrows, and our own three poles plus the fish trap) have their
BNAM pointed at that keyword. The charcoal kiln is not used until #2337 is fixed.

(i) The other 53 rows live in plugins that load after this one (or that would force
a master renumber if added here). Their live ones are moved to the woodworking bench
by Thornswood-Last.esp, which loads after them all: Build-RecipeTable.ps1 names the
rows of a trade at a bench it does not work at, and Build-LastPlugin.py copies each
with its BNAM pointed at the trade's own bench (#3120). That replaced the small
trailing plugin (Thornswood-WoodworkerTrail.esp) this paragraph used to promise,
which never shipped.

Placements of the furniture in the world are Claude's: at least one beside a forge
in every major hold and some minor towns. This script only adds the base records.

THE CREATION MENUS, TAKEN OUT (#2962)

Four message boxes were the questions of the first creation flow:
ThornswoodTradeMenu1 and 2 (MESG 0x05E80050, 0x05E80051, "What do you do for a
living?", sixteen trades over two pages) and ThornswoodTownMenu1 and 2 (MESG
0x05E80052, 0x05E80053, "Where do you begin?", ten towns over two pages). Since
20 September the choices are made in the game on K, in the panel the character
block of gamemode.js owns, and since 21 September there is no trade to choose:
rank comes from work. The server could never have shown these boxes anyway:
Message.Show from the gamemode has no actor to show it to (the comment above
CHARGEN in gamemode.js says why).

Measured 21 October: no record in this plugin, Thornswood-Last.esp or
Thornswood-WoodworkerTrail.esp names any of the four, compressed records
included, and Thornswood ships no Papyrus script of its own. Nothing in the
repository named them but Check-Chargen.ps1, which asked for them and their
button counts as if creation needed them.

They stayed because this tool kept every record it did not write, and
nothing took them out when the flow moved. RETIRED names them, and since
#5191, when the plugin is built from nothing, the tool stops if anything it
writes is one of them again, by form id or editor id. Nothing keeps a change form for a message box, so no
save or server state names their form ids.


Usage (--out defaults to game\\content\\Thornswood-Content.esp in this repo,
--masters to C:\\Thornswood\\Game\\Data, --plugins, the load order the fine
dishes are named through, to C:\\Thornswood\\Profile\\Default\\plugins.txt):
    python scripts/mods/Add-ContentRecords.py --masters <the game's Data folder>
    python scripts/mods/Add-ContentRecords.py --masters <Data> --plugins <plugins.txt>
    python scripts/mods/Add-ContentRecords.py --masters <Data> --out <file>
    python scripts/mods/Add-ContentRecords.py --masters <Data> --check

--check builds the plugin and says whether the file at --out is it, byte for
byte, and if not, which records and groups differ. It writes nothing.

Exit code 1 if a master or a dish's plugin is missing, if what it builds does
not verify, or, with --check, if the file at --out is not what it builds.
"""

import argparse
import collections
from pathlib import Path
import hashlib
import json
import math
import os
import re
import struct
import sys
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import content_ids  # noqa: E402

own_id = content_ids.own_id  # the topics' and the tests' too

COMPRESSED = 0x00040000

# The other server's full name, lower case. Written as its code points so that
# this file does not carry the name either: it goes from everywhere in the
# repository (Patrick, 12 October, #400), and game\tests\test-other-server-name-gone.js
# refuses it in any file git tracks.
OTHER_SERVER_NAME = bytes([107, 101, 105, 122, 97, 97, 108])

# Its two short forms, lower case and written the same way (Patrick, 15
# October, decision C on #400): the three letter prefix that was on 33 of this
# plugin's editor ids, its script and its folders, and the six letter one that
# was on its board and, with two letters in front, on its records. The longer
# one is looked for in every byte of a record. The three letter one only in
# text (an editor id, an attached script, a string), where it would be a name;
# among a record's numbers any three letters can turn up by chance.
OTHER_SERVER_SHORT = bytes([107, 122, 108])
OTHER_SERVER_LONGER = bytes([111, 108, 105, 118, 97, 114])

# What the plugin holds, a row for each type of record: the type, and the words
# the header's description (SNAM, #400, #2993) has for it, or None where another
# type's words say it already (a keyword, an effect, a dungeon's own people) or it only stands in the
# world. The rows are in the order the plugin's groups stand in (GROUP_ORDER),
# and the rooms and worlds are last, as in Skyrim.esm: the game reads a plugin
# from its start to its end, and what always stands in a room is read with the
# room. A placed person whose own record comes later in the file has no person
# to be, and the game crashes on them as it starts (#11121). A new type's row goes above
# NAVI (read_before_their_base).
# Types that share words name them once. A record of a type with no row stops
# the tool. The rows past CLFM are types no record has yet, here so that the
# first one of them needs no change to this table. Every row's words together
# fit the description (longest_description, tests/test-content-form-ids.py), so
# no set of records can run it over.
DESCRIPTION_LEAD = "Thornswood's content: "
DESCRIPTION_BETHESDA = " Changes to Skyrim's: "
# The file format gives the header's description 512 bytes at most, its closing
# zero included (UESP, Skyrim Mod:Mod File Format/TES4, SNAM), which is what the
# Creation Kit and the mod tools expect to read.
DESCRIPTION_MOST = 512
KINDS = (
    ('KYWD', None),
    ('ACTI', 'things to use'),
    ('BOOK', 'books'),
    ('DOOR', 'doors'),
    ('MISC', 'goods'),
    ('KEYM', 'keys'),
    ('FLOR', 'harvests'),
    ('FURN', 'workbenches'),
    ('COBJ', 'recipes'),
    ('MGEF', None),
    ('ALCH', 'food and drink'),
    ('IMAD', 'screen looks'),
    ('CLFM', 'character colors'),
    ('SPEL', 'powers'),
    ('INGR', 'ingredients'),
    ('SLGM', 'soul gems'),
    ('WEAP', 'weapons'),
    ('AMMO', 'arrows'),
    ('ARMO', 'armor'),
    ('CONT', 'containers'),
    ('STAT', 'scenery'),
    ('LIGH', 'lights'),
    ('OTFT', None),
    ('NPC_', None),
    ('PERK', None),
    ('NAVI', None),
    ('CELL', 'rooms'),
    ('WRLD', None),
)
# What stands in a cell, in no group of its own: the coach drivers are the only
# people the plugin places by a name of Thornswood's. DUNGEON is the dungeon
# tier copies (#8100), named once for all of them.
# A dungeon's worldspace room (#9541) also carries its land, and a room its
# placed hazards, which the dungeons' word says too.
PLACED = (('ACHR', 'coach drivers'), ('REFR', None), ('NAVM', None), ('LAND', None), ('PHZD', None),
          ('DUNGEON', 'dungeons'))
# Bethesda's own cells and worlds are copied in only for what stands in them,
# and a tier copy keeps its room's editor id, so neither is a change to name.
STANDS = ('CELL', 'WRLD', 'NAVI', 'ACHR', 'REFR', 'NAVM')


def description_text(own, theirs):
    text = DESCRIPTION_LEAD + ', '.join(own[:-1]) + (', and ' if len(own) > 1 else '') + ''.join(own[-1:]) + '.'
    if theirs:
        text += DESCRIPTION_BETHESDA + ', '.join(theirs) + '.'
    return text.encode('ascii')


def longest_description():
    """The description with every word in it, which no plugin's is longer than."""
    return description_text([w for _, w in KINDS + PLACED if w],
                            [w for t, w in KINDS if w and t not in STANDS])


def description_of(keys):
    """The header's description for a plugin whose records are keys, each
    "TAG EditorId", and the keys whose type no row names. A record of
    Thornswood's has an editor id that starts with Thornswood (claimed_ids
    holds them to it); any other is one of Bethesda's this plugin changes."""
    words = dict(KINDS + PLACED)
    own, theirs, unnamed = set(), set(), []
    for key in keys:
        tag, _, edid = key.partition(' ')
        if tag not in words:
            unnamed.append(key)
        elif words[tag] and (edid.startswith('Thornswood') or tag == 'DUNGEON'):
            own.add(words[tag])
        elif words[tag] and tag not in STANDS:
            theirs.add(words[tag])
    order = [w for _, w in KINDS + PLACED if w]
    return description_text([w for w in order if w in own], [w for w in order if w in theirs]), unnamed


# Thornswood's own records that nothing shows or names any more, by object id
# in this plugin's own numbering, type and editor id (THE CREATION MENUS, TAKEN
# OUT, above). Nothing this writes may be one of them again.
RETIRED = (
    (0xE80050, b'MESG', 'ThornswoodTradeMenu1'),
    (0xE80051, b'MESG', 'ThornswoodTradeMenu2'),
    (0xE80052, b'MESG', 'ThornswoodTownMenu1'),
    (0xE80053, b'MESG', 'ThornswoodTownMenu2'),
)

# Form ids for the three new records. The plugin's own records all sit in the
# 0x05______ space; 0x501548E is the highest of the 0x0501____ family in use, so
# these follow it with a gap rather than butting against it.
HANDLE = 0x5015490
RECIPE_HANDLE = 0x5015491
RECIPE_SHOVEL = 0x5015492

# ONE DEED RECORD FOR EVERY PROPERTY IN THE GAME.
#
# Patrick settled the property system on 21 September and this is the measurement
# that made "every building in the game is claimable" affordable: Inventory::Entry
# in the fork carries an optional per-instance name, serialised by name in
# Inventory.h, so one BOOK becomes "Deed to Breezehome" or "Deed to Honeyside" in
# the pack without a record per building. There are 852 claimable buildings and
# this is one record rather than 852.
#
# It is a note like the passage books (note(), below), which reads as a plain
# document rather than a spell tome or a skill book.
DEED = 0x5015493

# A KEY AND A KEY MOLD. THE KEY IS A KEYM, THE MOLD A MISC.
#
# Patrick, 21 September, on what a key is for here: it "can be given to people
# used by you or pickpocketed or taken out of unlocked chests or lockpicked", and
# "a stolen key only gets you in". So a key here is an object somebody carries
# and can lose, which is the whole point of it.
#
# Until #7171 the key was a MISC, because the engine did not count a KEYM as an
# item: the server refused every pack that held one and never picked one up, so
# a KEYM key could not be handed over, dropped or lifted. A MISC sorts under Misc
# in the inventory, where nobody looks for a key. Fork #220 made a KEYM an item
# on the server and the client, so the key and the master key are KEYM records
# now, under Keys like Skyrim's own, with Skyrim's VendorItemKey keyword. The
# mold is not a key and stays a MISC.
#
# Both are one record for the whole game, named per instance in the pack exactly
# as the deed is: "Key to Breezehome", "Key mold for Honeyside".
KEY = 0x5015494
MOLD = 0x5015495

# WHAT THEY LOOK LIKE (#2255). Both were cloned from the charcoal MISC and kept
# its mesh, so a key and a mold were the same stick of charcoal in the pack and
# on the ground: "the key item isn't a key and is the same block log item as the
# mold". Both now wear vanilla meshes from Skyrim.esm, so still no new art ships:
# the key the 191 KEYM records in Skyrim.esm use most, and the silver mold the
# Thieves Guild quest uses (MISC TGTQ01SilverMold). The MODT that came with the
# charcoal is texture data for the charcoal's mesh, so it goes with it.
KEY_MODEL = 'Clutter\\Key01.nif'
MOLD_MODEL = 'Clutter\\SilverMold01.nif'
RECIPE_MOLD = 0x5015496
RECIPE_KEY = 0x5015497

# THE MASTER KEY (#2254). Patrick, 12 Oct 2026: a "Master key to" one building,
# handed with the deed when the building is claimed, which opens it and turns
# its lock, works only while the person it was cut for holds the building, and
# is re-cut from the mold for 2 iron ingots. One KEYM for every building, named
# per instance in the pack like the key ("Master key to Breezehome, no. 12"),
# a KEYM as the key is one (#7171), on the key's own mesh. It has no
# recipe: it is handed at the claim and cut at a forge by the server, never
# made in the crafting menu, because a master key nobody cut for a holder
# opens nothing. 0x50154D0 is the drop box (#2298), so after a gap from it.
MASTER_KEY = 0x50154E0

# Poles, the trap, and the pressable catches. fisher.md ingredients.
# The master pole does not take dragon bone. A trap is not a pole.
# The catches are one FLOR base each, cloned from Clam01 so they carry a
# PFIG. Spots in the world are somebody else's job. FISH_BY_BASE is not
# written here.
POLE_CRUDE = 0x5015498
POLE_FINE = 0x5015499
POLE_MASTER = 0x501549A
FISH_TRAP = 0x501549B
RECIPE_POLE_CRUDE = 0x501549C
RECIPE_POLE_FINE = 0x501549D
RECIPE_POLE_MASTER = 0x501549E
RECIPE_TRAP = 0x501549F
CATCH_HISTCARP = 0x50154A0
CATCH_RIVER_BETTY = 0x50154A1
CATCH_SCALES = 0x50154A2
CATCH_PERCH = 0x50154A3
CATCH_SPADETAIL = 0x50154A4
CATCH_LONGFIN = 0x50154A5

# WHAT THE POLES AND THE TRAP LOOK LIKE (#7680). Until #7680 all four were
# stick()s, on the charcoal's mesh, so a fishing pole in the pack and on the
# ground was a lump of charcoal. Each now wears a mesh of Skyrim's own mesh
# archive, so still no new art ships, and none is Fishing In Skyrim's (its
# pole asks for its author's permission, which nobody has) or Creation Club's.
# Read on the box with scripts/dev/List-ToolRecords.py (List-GameData
# -Lister ToolRecords, gate runs of 30 November 2026):
#   meshes\clutter\common\fishingpole.nif  Skyrim - Meshes0.bsa  BSXFlags 0xc2,
#     one rigid body on the CLUTTER layer, box (-10, -7, -8, 3, 168, 3)
#   meshes\clutter\basket06.nif   BSXFlags 0xc2, CLUTTER, box (-31, -20, -1, 31, 18, 29)
#   meshes\clutter\quest\tg06charcoalstick.nif  BSXFlags 0xc2, CLUTTER, box (-2, -2, -8, 2, 2, 8)
# The pole is Skyrim's single fishing pole, the one its FishingPoleCollection
# rack (STAT 0xEA65B) holds several of; no record of the five masters wears
# it on its own. It is made as the charcoal stick is, to be carried, dropped
# and picked up: Havok on (BSXFlags 0x2) and a body on the clutter layer.
# Its bounds are its box rounded inward by one, as Skyrim's own records round
# theirs: the charcoal's (-1, -1, -7, 1, 1, 7) and Basket06's
# (-30, -19, 0, 30, 17, 28) are their boxes above, each side one in.
# The trap is a wicker basket, Skyrim.esm's Basket MISC (Basket06, 0x9BAF8),
# whose own bounds are taken as they are. Worth and weight stay Thornswood's.
POLE_MODEL = 'Clutter\\Common\\FishingPole.nif'
POLE_BOUNDS = (-9, -6, -7, 2, 167, 2)
TRAP_MODEL = 'Clutter\\Basket06.nif'
TRAP_BOUNDS = (-30, -19, 0, 30, 17, 28)

# The three repair kits and the recipes that make them (#1384). After a gap
# from the catches, so somebody else adding the next record after 0x50154A5
# does not land on these.
WEAPON_KIT = 0x50154B0
ARMOR_KIT = 0x50154B1
SEWING_KIT = 0x50154B2
RECIPE_WEAPON_KIT = 0x50154B3
RECIPE_ARMOR_KIT = 0x50154B4
RECIPE_SEWING_KIT = 0x50154B5

# The four treatments and the recipes that make them (#1383). After a gap from
# the kits, for the same reason the kits left one after the catches.
BANDAGE = 0x50154C0
SPLINT = 0x50154C1
POULTICE = 0x50154C2
REMEDY = 0x50154C3
RECIPE_BANDAGE = 0x50154C4
RECIPE_SPLINT = 0x50154C5
RECIPE_POULTICE = 0x50154C6
RECIPE_REMEDY = 0x50154C7
# Leave C8 for the linen recipe (#4647). Decanting discards the milk;
# it does not drink it or grant its effects (#4652).
RECIPE_EMPTY_BOTTLE = 0x50154C9
MILK_JUG = 0x03003534                         # HearthFires.esm, fourth master
EMPTY_WINE_BOTTLE = 0x000F2012                # the existing water-bottle container

# Linen uses the nearby bandage's one-cotton loom pattern (#4647).
RECIPE_LINEN_WRAP = 0x50154C8

# THE PHYSICKER'S POTIONS (#3470). Patrick, 26 Oct 2026, A+B on the report
# page: the dungeon pile pays ingredients instead of Skyrim's ten potion
# records, and the Physicker gets a recipe for each record at this plugin's
# alchemy lab. A on 27 Oct for how the strengths differ: the weakest takes two
# ingredients that share the potion's effect and each step up takes one more,
# and the rank climbs with it (Build-RecipeTable.ps1's RECIPE_RANK). Every
# ingredient carries the effect by game/data/ingredients.json, which reads it
# off the INGR records, and has a maker by scripts/dev/Check-Makers.js, at a
# gathering rank no higher than the recipe's;
# game/tests/test-3470-potion-recipes.js holds both. After a gap from the master
# key, in numbers no version of this plugin used.
POTION_RECIPES = (
    # (recipe, editor id, the potion it makes, its inputs)
    (0x50154F0, 'ThornswoodRecipePotionMinorHealing', 0x0003EADD, ('IMP_STOOL', 'EYE_OF_SABRE_CAT')),
    (0x50154F1, 'ThornswoodRecipePotionHealing', 0x0003EADE,
     ('BLUE_MOUNTAIN_FLOWER', 'WHEAT', 'SWAMP_FUNGAL_POD')),
    (0x50154F2, 'ThornswoodRecipePotionPlentifulHealing', 0x0003EADF,
     ('BLUE_MOUNTAIN_FLOWER', 'WHEAT', 'SWAMP_FUNGAL_POD', 'BLISTERWORT')),
    (0x50154F3, 'ThornswoodRecipePotionVigorousHealing', 0x0003EAE3,
     ('BLUE_MOUNTAIN_FLOWER', 'WHEAT', 'SWAMP_FUNGAL_POD', 'BLISTERWORT', 'EYE_OF_SABRE_CAT')),
    (0x50154F4, 'ThornswoodRecipePotionMinorMagicka', 0x0003EAE0, ('WHITE_CAP', 'CREEP_CLUSTER')),
    (0x50154F5, 'ThornswoodRecipePotionMagicka', 0x0003EAE1, ('RED_MOUNTAIN_FLOWER', 'GIANT_LICHEN', 'WHITE_CAP')),
    (0x50154F6, 'ThornswoodRecipePotionMinorStamina', 0x0003EAE5, ('MUDCRAB_CHITIN', 'SABRE_CAT_TOOTH')),
    (0x50154F7, 'ThornswoodRecipePotionStamina', 0x00039BE8,
     ('PURPLE_MOUNTAIN_FLOWER', 'MUDCRAB_CHITIN', 'EYE_OF_SABRE_CAT')),
    (0x50154F8, 'ThornswoodRecipePotionResistFire', 0x00039B4A, ('SNOWBERRIES', 'FIRE_SALTS')),
    (0x50154F9, 'ThornswoodRecipePotionResistShock', 0x00039BE1, ('SNOWBERRIES', 'GLOWING_MUSHROOM')),
)

# THE NOTICE BOARD AND THE HOLD'S DROP BOX (#2298).
#
# ThornswoodMessageBoard, the activator every board in the world is, named a
# reworked copy of the board in Missives (Nexus 111375) that came with the other
# server's records, MissiveBoardCOTND.nif in a folder named with that server's
# prefix. Patrick, 12 Oct,
# chose Thornswood's own board built from vanilla pieces, with the hold's drop
# box on a shelf on its right post, as two objects placed together: "when they
# click on the Notice Board it does the Notice Board and when they click on the
# dropbox it does just the dropbox". scripts/mods/Build-NoticeBoard.py builds
# both meshes, and they ship as ours from game/ours.
#
# So the board's MODL moves to the new mesh, its OBND to the new mesh's bounds
# (the old one's were Missives' board), and the box is an activator of its own,
# ThornswoodDropBox, written the same way as the board.
#
# WHY AN ACTIVATOR AND NOT A CONTAINER. Patrick, 12 Oct: a person sees only what
# they put in, gold included, and only the hold's officers see everything. A
# Skyrim container shows whoever opens it everything in it, and the server sends
# a container's whole inventory to every client that has it in view. So what is
# in the box is the server's record, the server stands the box beside its board
# (standBoard in game/gamemode.js, #2516), and E on it opens the box's own
# panel, never a container.
BOARD = 0x500593B
BOARD_MODEL = 'thornswood\\noticeboard01.nif'
BOARD_BOUNDS = (-168, -71, 0, 140, 71, 246)     # the mesh's, rounded outward
DROP_BOX = 0x50154D0
DROP_BOX_MODEL = 'thornswood\\dropbox01.nif'
DROP_BOX_BOUNDS = (-26, -18, 0, 26, 18, 37)

# THE WOODWORKING BENCH (#516). Keyword + furniture, then the 26 COBJ overrides.
# Mesh is Hearthfire's carpenter workbench (_BYOH\Furniture\CraftingWorkbench01.nif),
# measured from BYOHHouseCarpentersWorkbench in HearthFires.esm. Bounds are that
# furniture's OBND. Form ids follow MASTER_KEY (#2254), same pattern as the kits.
WOODWORKING_KEYWORD = 0x50154E1
WOODWORKING_BENCH = 0x50154E2
WOODWORKING_MODEL = r'_BYOH\Furniture\CraftingWorkbench01.nif'
WOODWORKING_BOUNDS = (-72, -10, -34, 81, 75, 64)
WOODWORKING_FULL = 'Woodworking Bench'

# Master recipes this plugin overrides onto the woodworking bench. Form ids are
# already in this plugin's numbering (Skyrim 00, Dawnguard 02, Dragonborn 04).
WOODWORKER_MASTER_RECIPES = (
    # Skyrim.esm bows
    (0x00108CF7, 'RecipeWeaponDaedricBow', 'Skyrim.esm'),
    (0x00108CF8, 'RecipeWeaponDwarvenBow', 'Skyrim.esm'),
    (0x00108CF9, 'RecipeWeaponEbonyBow', 'Skyrim.esm'),
    (0x00108CFA, 'RecipeWeaponElvenBow', 'Skyrim.esm'),
    (0x00108CFB, 'RecipeWeaponGlassBow', 'Skyrim.esm'),
    (0x00108CFC, 'RecipeWeaponOrcishBow', 'Skyrim.esm'),
    # Dawnguard.esm
    (0x02019824, 'DLC1RecipeWeaponDragonboneBow', 'Dawnguard.esm'),
    (0x02003987, 'DLC1RecipeArrowDaedric', 'Dawnguard.esm'),
    (0x02006928, 'DLC1RecipeArrowDragonbone', 'Dawnguard.esm'),
    (0x0200B64F, 'DLC1RecipeArrowIron', 'Dawnguard.esm'),
    (0x0200B650, 'DLC1RecipeArrowSteel', 'Dawnguard.esm'),
    (0x0200B651, 'DLC1RecipeArrowEbony', 'Dawnguard.esm'),
    (0x0200B652, 'DLC1RecipeArrowDwarven', 'Dawnguard.esm'),
    (0x0200B653, 'DLC1RecipeArrowGlass', 'Dawnguard.esm'),
    (0x0200B654, 'DLC1RecipeArrowOrcish', 'Dawnguard.esm'),
    (0x0200B655, 'DLC1RecipeArrowElven', 'Dawnguard.esm'),
    (0x0200F813, 'DLC1RecipeTechBoltSteel', 'Dawnguard.esm'),
    (0x0200F814, 'DLC1RecipeTechBoltDwarven', 'Dawnguard.esm'),
    # Dragonborn.esm
    (0x0402B077, 'DLC2RecipeWeaponStalhrimBow', 'Dragonborn.esm'),
    (0x0402B07F, 'DLC2RecipeWeaponNordicBow', 'Dragonborn.esm'),
    (0x0403CF53, 'DLC2RecipeArrowNordic', 'Dragonborn.esm'),
    (0x0403CF54, 'DLC2RecipeArrowStalhrim', 'Dragonborn.esm'),
)

# These two Dragonborn recipes are already open to Woodwrights by rank (#7958).
# Skyrim's crafting menu must not wait for DLC2ArrowSmithing or the Stalhrim
# smithing quest, which never advance here. Thornswood-Last removes HasPerk.
WOODWORKER_VANILLA_QUEST_CONDITIONS = {
    0x0403CF53: {(0, 1.0, 74, 0x0403CF52, 0)},  # DLC2ArrowSmithing == 1
    0x0403CF54: {(0, 1.0, 74, 0x0403CF52, 0), (0, 1.0, 59, 0x0401CAF1, 200)},
}

LEATHER_STRIPS = 0x000800E4
TUNDRA_COTTON = 0x0003F7F8
LINEN_WRAP = 0x00034CD6
STEEL_INGOT = 0x0005ACE5
REFINED_MOONSTONE = 0x0005AD9F
HISTCARP = 0x000106E18
RIVER_BETTY = 0x000106E1A
SLAUGHTERFISH_SCALES = 0x00003AD70
SILVERSIDE_PERCH = 0x000106E1C
CYRODILIC_SPADETAIL = 0x000106E19
ABECEAN_LONGFIN = 0x000106E1B
LEATHER = 0x000DB5D2         # Leather01, what the tanning rack makes from a hide
TANNING_KEYWORD = 0x007866A  # CraftingTanningRack
GARLIC = 0x00034D22          # a gatherer's at novice (game/data/harvests.json)
MUDCRAB_CHITIN = 0x0006BC00  # a hunter's off a mudcrab, novice (HUNTS_BY_BASE)
BLUE_MOUNTAIN_FLOWER = 0x00077E1C  # a gatherer's at advanced (game/data/harvests.json)
# The Physicker's potion ingredients (#3470), each with who gathers it and at
# what rank (game/data/harvests.json, hunts.json, ores.json).
IMP_STOOL = 0x0004DA23               # Gatherer, novice
WHITE_CAP = 0x0004DA22               # Gatherer, novice
CREEP_CLUSTER = 0x000B2183           # Gatherer, novice
EYE_OF_SABRE_CAT = 0x0006BC07        # Hunter, novice
SABRE_CAT_TOOTH = 0x0006BC04         # Hunter, novice
WHEAT = 0x0004B0BA                   # Farmer and Gatherer, advanced
SWAMP_FUNGAL_POD = 0x0007E8B7        # Gatherer, advanced
RED_MOUNTAIN_FLOWER = 0x00077E1D     # Gatherer, advanced
PURPLE_MOUNTAIN_FLOWER = 0x00077E1E  # Gatherer, advanced
GIANT_LICHEN = 0x0007E8C1            # Gatherer, advanced
SNOWBERRIES = 0x0001B3BD             # Gatherer, advanced
GLOWING_MUSHROOM = 0x0007EE01        # Gatherer, advanced
BLISTERWORT = 0x0004DA25             # Gatherer, expert
FIRE_SALTS = 0x0003AD5E              # Miner, expert, at the quarry
# MCE_CraftingLoom: MoreCraftableEquipment.esp's keyword, injected as Update.esm's
# 0x6CE000. Update.esm is this plugin's master 01. See THE LOOM at the top.
LOOM_KEYWORD = 0x016CE000
ALCHEMY_KEYWORD = 0x5042E6B  # ThornswoodCraftingAlchemy, this plugin's own lab

# The four Hearthfire house part recipes (#2258), in this plugin's numbering:
# HearthFires.esm is master 03. Each with the editor id the master gives it,
# which the override keeps and this checks.
HOUSE_PARTS = (
    (0x0300306D, 'BYOHRecipeNails'),
    (0x0300306E, 'BYOHRecipeHinge'),
    (0x0300306F, 'BYOHRecipeLock'),
    (0x03003036, 'BYOHRecipeFittings'),
)
HOUSE_PARTS_MASTER = 'HearthFires.esm'

# A condition that is never true (#2258). A CTDA is 32 bytes: the operator in
# the top three bits of the first byte (4 is '<', the enum in libespm CTDA.h),
# three bytes of nothing, the value to compare with (0.0), the function (47,
# GetItemCount, which the fork's server evaluates as well as Skyrim), two bytes
# of nothing, the first parameter (Gold001, 0xF in Skyrim.esm, master 00), the
# second (none), run on the subject (0, the person at the bench), no reference,
# and the third parameter, -1 for none. GetItemCount is never below 0.
GOLD = 0x0000000F
NEVER_TRUE = struct.pack('<B3sfHHIIIIi', 4 << 5, b'\x00\x00\x00', 0.0, 47, 0,
                         GOLD, 0, 0, 0, -1)

# Where the masters, their string tables and the dishes' plugins are read from.
MASTERS_DIR = 'C:\\Thornswood\\Game\\Data'

# The subrecords a COBJ carries, and which hold form ids. A record copied in
# from a master with anything else in it stops the tool, because a form id in
# a field this does not know would keep the master's numbering.
COBJ_FORM_FIELDS = {b'CNTO': (0,), b'COED': (0,), b'CNAM': (0,), b'BNAM': (0,),
                    b'CTDA': (12, 16, 24)}
COBJ_PLAIN_FIELDS = (b'EDID', b'COCT', b'NAM1', b'CIS1', b'CIS2')

DEED_WORDS = (
    '<p align="center"><font size="30">Deed</font></p>'
    '<br><br>'
    'This deed sets out the holding of the property written on its cover.'
    '<br><br>'
    '<font size="18">Whoever carries it holds the place. There is no copy and no '
    'register but this. Keep it somewhere a thief will not look, or do not keep it '
    'at all.</font>')

# THE TEN PASSAGE BOOKS' WORDS (#3349, Patrick, 22 Oct, B on the page: "Plain
# town lines, from the tool"). Each book says what its town is, in plain words,
# and nothing else: no aside to the reader, no joke. The town is chosen on the
# creation panel since #2622 and nothing hands these books out or acts when one
# is read (gamemode.js mp.onReadBook), so the old last line, "Read this and you
# go. The other passages will burn.", is gone with the quips. The books stay
# because their form ids key CHARGEN.towns in gamemode.js
# (Remove-DeadRecords.ps1). Each row: its form id, editor id, title and line.
def passage_words(title, line):
    return ('<p align="center"><font size="30">%s</font></p><br><br>%s' % (title, line))


PASSAGES = (
    (0x5E80030, 'ThornswoodPassageWhiterun', 'Passage to Whiterun',
     'Whiterun, in the middle of Skyrim. The roads out of it go four ways.'),
    (0x5E80031, 'ThornswoodPassageRiften', 'Passage to Riften',
     'Riften, in the Rift. Fishing, the meadery, and the canal through the middle of the town.'),
    (0x5E80032, 'ThornswoodPassageSolitude', 'Passage to Solitude',
     'Solitude, in Haafingar. Ships, trade, the court, and the one Imperial embassy in Skyrim.'),
    (0x5E80033, 'ThornswoodPassageWindhelm', 'Passage to Windhelm',
     'Windhelm, in Eastmarch. Stone, snow and the docks, and the High King\'s seat.'),
    (0x5E80034, 'ThornswoodPassageMarkarth', 'Passage to Markarth',
     'Markarth, in the Reach. Silver mines under the city, and the Forsworn in the hills above it.'),
    (0x5E80035, 'ThornswoodPassageFalkreath', 'Passage to Falkreath',
     'Falkreath, in the pines. Its graveyard is bigger than the town.'),
    (0x5E80036, 'ThornswoodPassageMorthal', 'Passage to Morthal',
     'Morthal, in the swamps of Hjaalmarch. A few houses and the Jarl\'s hall.'),
    (0x5E80037, 'ThornswoodPassageDawnstar', 'Passage to Dawnstar',
     'Dawnstar, on the north coast. Ice, the mines, and a harbour that freezes.'),
    (0x5E80038, 'ThornswoodPassageWinterhold', 'Passage to Winterhold',
     'Winterhold, what is left of it after the Collapse. The College stands above it.'),
    (0x5E80039, 'ThornswoodPassageRavenrock', 'Passage to Raven Rock',
     'Raven Rock, across the water on Solstheim. The ash still falls there.'),
)

# THE BOOKS' OWN NUMBERS (#5191). The passages and the deed are notes, and the
# welcome letter is a book: the meshes, their texture hashes (MODT, as the
# meshes give them), the pick up sound and the inventory art below are the ones
# these books have carried since they were made, and every book is worth
# nothing, weighs nothing and teaches nothing. Until #5191 the tool read them
# out of the committed plugin and wrote over their words; it writes the whole
# plugin from its sources now, so they are written here.
VENDOR_ITEM_BOOK = 0x000937A2        # VendorItemBook, the keyword Skyrim's books carry
NOTE_MODEL = 'Clutter\\Books\\Note02.nif'
NOTE_MODT = bytes.fromhex('020000000200000000000000c5d74c9464647300b5139f09ad43553b64647300b5139f09')
NOTE_PICK_UP = 0x000C7A54            # the note's pick up sound
NOTE_ART = 0x0001541B                # the note's inventory art
BOOK_DATA = struct.pack('<BBHiIf', 0, 0, 0, -1, 0, 0.0)  # no flags, a book, teaches nothing, 0 gold, 0 weight
WELCOME = 0x5E80000
WELCOME_MODEL = 'Clutter\\Books\\BasicBook06.nif'
WELCOME_MODT = bytes.fromhex('020000000400000000000000332e656964647300b5139f095e0c94bf64647300b5139f09'
                             'cd6472c964647300b5139f09f4c8a2a364647300b5139f09')
WELCOME_BOUNDS = (-9, -11, -1, 9, 11, 2)
WELCOME_ART = 0x00080A4A
# THE WELCOME LETTER'S WORDS (#5972). They said the pack held sixteen writs
# and then ten passages, and that the writ decided what a character owned on
# the first morning. The writs left the plugin on 21 September, nothing hands
# out the passages since the town is chosen on the creation panel (#2622,
# above), and the starter kits went on 20 September: a new character starts
# in plain clothes (character-creation.ts, giveShift), picks a town on the
# panel that opens by itself or on K, and may pick a class and a profession
# there or later in the world. Death still takes them to the nearest temple.
WELCOME_WORDS = (
    '<p align="center"><font size="34">Before You Go</font></p><br><br>[pagebreak]<br><br>'
    'You are somewhere that is not anywhere, and you will not be here long.<br><br>'
    'You go out in plain clothes, with nothing else in your pack. What you own after today, '
    'you earn.<br><br>'
    'The panel that opens on its own, or on K, asks where you will start. Choose a town and you '
    'arrive there, with a road and no further ceremony.<br><br>'
    'It asks for your class and your profession as well. Choose them now, or later in the '
    'world.<br><br>[pagebreak]<br><br>'
    'A word on the towns. Death returns you to the nearest temple, not to the town you choose '
    'here, so choose for the neighbours rather than for safety.<br><br>'
    'That is everything. Go on.')


def note(fid, edid, name, words):
    """A note: a passage or the deed."""
    return own_record(b'BOOK', fid, [
        (b'EDID', zstr(edid)), (b'OBND', bounds((0, 0, 0, 0, 0, 0))), (b'FULL', zstr(name)),
        (b'MODL', zstr(NOTE_MODEL)), (b'MODT', NOTE_MODT), (b'DESC', zstr(words)),
        (b'YNAM', struct.pack('<I', NOTE_PICK_UP))] + keywords((VENDOR_ITEM_BOOK,)) + [
        (b'DATA', BOOK_DATA), (b'INAM', struct.pack('<I', NOTE_ART))])


def welcome_book():
    return own_record(b'BOOK', WELCOME, [
        (b'EDID', zstr('ThornswoodWelcome')), (b'OBND', bounds(WELCOME_BOUNDS)),
        (b'FULL', zstr('Before You Go')), (b'MODL', zstr(WELCOME_MODEL)), (b'MODT', WELCOME_MODT),
        (b'DESC', zstr(WELCOME_WORDS))] + keywords((VENDOR_ITEM_BOOK,)) + [
        (b'DATA', BOOK_DATA), (b'INAM', struct.pack('<I', WELCOME_ART))])


# THE DWARVEN SCRAP RECIPES (#613). Six Skyrim.esm smelter recipes make
# Dwarven Metal Ingot. One stays as Skyrim ships it,
# RecipeIngotDwarvenScrapPlateMetalLarge (0x10DD28); the other five are
# overridden here as Skyrim.esm writes them without their bench keyword (BNAM),
# so no bench lists them, and Build-RecipeTable.ps1 refuses them
# ($COLLAPSED_SMELT_EDITOR_IDS). Until #5191 Collapse-DwarvenIngots.py wrote
# them into the committed plugin once and this tool carried them; they are
# copied from Skyrim.esm on every build now.
DWARVEN_SCRAP_HIDDEN = (
    (0x0010FBD9, 'RecipeIngotDwarvenScrapPlateMetalSmall'),
    (0x0010DD2D, 'RecipeIngotDwarvenScrapLarge03'),
    (0x0010DD2C, 'RecipeIngotDwarvenScrapLarge02'),
    (0x0010DD2B, 'RecipeIngotDwarvenScrapLarge'),
    (0x0010DD2A, 'RecipeIngotDwarvenScrapBent'),
)
DWARVEN_SCRAP_MASTER = 'Skyrim.esm'


# What the recipes are made of and what they make. Every one of these was read
# out of a record already in this file or out of TOOLS in gamemode.js, never
# remembered.
FIREWOOD = 0x0006F993        # the CNTO of ThornswoodRecipeCharcoalTier1
IRON_INGOT = 0x0005ACE4      # the CNTO of ThornswoodRecipeWeaponPickaxe
SHOVEL = 0x000F5D05          # TOOLS.farmer.give in gamemode.js
KILN_KEYWORD = 0x501547F     # the BNAM of every charcoal recipe
FORGE_KEYWORD = 0x0088105    # the BNAM of the pickaxe and axe recipes

# A handle is worth a little more than the firewood it came from and weighs the
# same as a charcoal stick. Nothing in the rulebook sets either number.
HANDLE_VALUE = 5
HANDLE_WEIGHT = 0.5

# What a kit is worth and weighs. Nothing in the rulebook sets either number;
# an item has no gold price here, and these are cheap so the rank stays the
# dearest input's.
METAL_KIT_VALUE = 15
METAL_KIT_WEIGHT = 1.0
SEWING_KIT_VALUE = 10
SEWING_KIT_WEIGHT = 0.5

# What each treatment is worth and weighs (#1383). The rulebook sets neither;
# an item has no gold price here, and a bandage is light.
BANDAGE_VALUE, BANDAGE_WEIGHT = 2, 0.1
SPLINT_VALUE, SPLINT_WEIGHT = 5, 1.0
POULTICE_VALUE, POULTICE_WEIGHT = 5, 0.2
REMEDY_VALUE, REMEDY_WEIGHT = 15, 0.2

# ---------------------------------------------------------------------------
# TEA AND THE DRUNK SCREEN (#1382, Patrick's decisions 3 and 4 of 12 October
# 2026). Their form ids are 0x5018000 on, a range no version of this plugin
# has used, kept apart from the stations (0x5015500 on) and the furniture
# (0x5016000 on).
#
# TEA. docs/systems/exhaustion.md, A stimulant: "A tea holds the rest drain at
# half for 20 real minutes, then costs 15 rest". No record in the load order
# was a tea, so Patrick's decision 4 adds tea items to this plugin, brewable at
# a cooking pot. The server knows them by game\data\food-groups.json (group
# tea) and does the holding and the crash; the record only has to be something
# a person drinks. Each is two of one herb a gatherer brings in at novice or
# advanced (game\data\harvests.json), at the cooking pot, as Skyrim's own soups
# are made: the pot holds the water, no recipe of Skyrim's asks for it.
#
# Every ALCH in the five masters carries at least one effect, so a tea carries
# one too: ThornswoodTeaSteepEffect, a script effect with no script, which does
# nothing in the game. It says on the item what the server does. Its DATA is
# Skyrim.esm's VoiceStormCallEmptyAIScriptEffect (MGEF 0xECEB5): a script
# effect with no script, fire and forget, on the self. Its own flags say no
# duration, no magnitude and no area, and it is not hidden.
TEA_EFFECT = 0x5018000
TEA_EFFECT_FLAGS = 0x00000E00
TEA_EFFECT_WORDS = ('Rest drains at half for 20 minutes. When that is over, '
                    '15 rest is owed. A second cup in the window starts it again and owes it again.')
# VoiceStormCallEmptyAIScriptEffect's DATA as Skyrim.esm has it; the flags, its first four
# bytes, are written over with TEA_EFFECT_FLAGS where the record is made.
TEA_EFFECT_DATA = bytes.fromhex(
    '008000000000000000000000ffffffffffffffff000000000000000000000000000000000000000000000000'
    '000000000000000000000000000000000000000001000000ffffffff00000000000000000100000000000000'
    'ffffffff00000000000000000000000000000000000000000000803f00000000000000000000000000000000'
    '0000000000000000010000000000484200007042')
TEA_MODEL = 'Clutter\\GlazedCup01.nif'          # Skyrim's GlazedCup01 (MISC 0xB9BDC)
TEA_BOUNDS = (-5, -5, 0, 5, 5, 10)              # the cup's own
TEA_VALUE, TEA_WEIGHT = 5, 0.5
VENDOR_ITEM_FOOD = 0x0008CDEA                   # VendorItemFood, every drink of Skyrim's carries it
TEA_PICK_UP = 0x000FC21F                        # the jug of milk's pick up sound (BYOHFoodMilk YNAM)
TEA_DRINK = 0x0010E2EA                          # the jug of milk's drinking sound (BYOHFoodMilk ENIT)
COOKPOT_KEYWORD = 0x000A5CB3                    # CraftingCookpot, NEEDS.cookKeyword in gamemode.js
LAVENDER = 0x00045C28                           # a gatherer's at novice
JUNIPER_BERRIES = 0x0005076E                    # a gatherer's at novice
SNOWBERRIES = 0x0001B3BD                        # a gatherer's at advanced
TEAS = (
    # item       recipe     editor id                    name               herb
    (0x5018001, 0x5018011, 'ThornswoodFoodTeaLavender', 'Lavender Tea', LAVENDER),
    (0x5018002, 0x5018012, 'ThornswoodFoodTeaJuniper', 'Juniper Tea', JUNIPER_BERRIES),
    (0x5018003, 0x5018013, 'ThornswoodFoodTeaSnowberry', 'Snowberry Tea', SNOWBERRIES),
)
TEA_HERBS = 2

# SEASONAL FOOD AND DRINK (#3152). Patrick, 22 October 2026, A: a seasonal
# dish can be made any time with its ingredients, and the ingredients are what
# is seasonal. The server picks Lavender, Jazbay Grapes, Snowberries and
# Juniper Berries only in their two seasons each (game\data\food-groups.json
# inSeason), so each season has its own pair, and each season's festival dish
# and brew want that pair. Off season they are made from what was put by.
#
# A festival dish is a feast (docs/systems/food.md, the feast row): the server
# knows it by group feast in food-groups.json, with the help each one gives
# (feasts), and every cook of one comes out burnt, plain or fine as any dish
# does, so each has a fine record in the quality block, made by the quality
# pass below from the same look. A brew is ale (group ale), so it goes down
# the way any ale does. All are a Hearthcook's: none carries Gourmet.esp's
# dessert keyword, which this plugin does not master. The festivals are the
# calendar's own: First Planting, the Mid Year Celebration, Harvest's End and
# Saturalia.
#
# Each carries one effect of this plugin's own, the tea's kind (a script
# effect with no script), which says on the item what the server does. A
# feast wears a vanilla dish's mesh, bounds and weight, the ones this plugin's
# fine dish of it reads from the masters, so nothing new ships; a brew wears
# the tea's cup. Form ids 0x501A000 on, a range no version of this plugin used.
FEAST_EFFECT = 0x501A000
FEAST_EFFECT_WORDS = ('A festival feast. It fills more than a meal, and its help is twice as strong '
                      'for half as long.')
BREW_EFFECT = 0x501A001
BREW_EFFECT_WORDS = 'A festival brew. It goes down the way any ale does.'
OVEN_KEYWORD = 0x030117F7                       # BYOHCraftingOven, HearthFires.esm
FLOUR = 0x03003538                              # Sack of Flour, HearthFires.esm
BUTTER = 0x0300353C                             # Butter, HearthFires.esm
CHICKEN_EGG = 0x00023D77                        # Chicken's Egg, a farmer's
VENISON = 0x000669A2                            # Venison, a hunter's
SALT_PILE = 0x00034CDF                          # Salt Pile, a miner's
JAZBAY_GRAPES = 0x0006AC4A                      # a gatherer's at novice
WHEAT = 0x0004B0BA                              # a farmer's at advanced
FEAST_VALUE = 5
FEAST_EAT = 0x000CAF94                          # ITMFoodEat, the eating sound Skyrim's dishes carry
FEASTS = (
    # item       recipe     editor id                            name                    bench
    #   inputs; the mesh, its bounds and the weight, each a vanilla dish's
    (0x501A010, 0x501A020, 'ThornswoodFoodFeastFirstPlanting', 'First Planting Loaf', OVEN_KEYWORD,
     ((FLOUR, 1), (CHICKEN_EGG, 1), (LAVENDER, 1), (JUNIPER_BERRIES, 1)),
     '_BYOH\\Clutter\\Food\\BraidedBread01.nif', (0, 0, 0, 0, 0, 0), 0.2),          # Braided Bread
    (0x501A011, 0x501A021, 'ThornswoodFoodFeastMidyear', 'Midyear Jazbay Tart', OVEN_KEYWORD,
     ((FLOUR, 1), (BUTTER, 1), (JAZBAY_GRAPES, 2), (LAVENDER, 1)),
     '_BYOH\\Clutter\\Food\\Tart01.nif', (-20, -20, 0, 20, 20, 7), 0.2),             # Jazbay Crostata
    (0x501A012, 0x501A022, 'ThornswoodFoodFeastHarvestsEnd', "Harvest's End Roast", COOKPOT_KEYWORD,
     ((VENISON, 1), (SALT_PILE, 1), (JAZBAY_GRAPES, 1), (SNOWBERRIES, 1)),
     'Clutter\\Ingredients\\VenisonCooked.nif', (0, 0, 0, 0, 0, 0), 2.0),              # Venison Chop
    (0x501A013, 0x501A023, 'ThornswoodFoodFeastSaturalia', 'Saturalia Spice Cake', OVEN_KEYWORD,
     ((FLOUR, 1), (BUTTER, 1), (SNOWBERRIES, 1), (JUNIPER_BERRIES, 1)),
     'Clutter\\Food\\NuttyBread01.nif', (-5, -17, -4, 4, 14, 5), 0.1),               # Honey Nut Treat
)
# COOKING QUALITY (#2906). Patrick, 20 October 2026, B: a cook comes out
# burnt, plain or fine, the odds by the cook's rank, and every dish needs a
# fine record as well as the burnt one, because an item cannot carry per-copy
# data and the eat event only names a record. The server rolls the quality in
# mp.onCraft and names the record the craft gives (the engine's craftOutput,
# fork #92); what each one does when eaten is the needs block's
# (NEEDS.cookQuality in game\gamemode.js). Which dish has which fine record,
# and which record is the burnt meal, is game\data\food-groups.json's
# quality block, the table the server reads too.
#
# Each record carries one effect of this plugin's own, a script effect with no
# script that says on the item what the server does, as the tea's does: a
# dish's own magic is taken away by the server anyway (FOOD_GROUPS.strip).
# A fine dish wears its plain dish's look, read from the plugin that made the
# dish (its bounds, mesh, mesh textures, sounds, worth and weight), is named
# "Fine " and the plain dish's name, and carries VendorItemFood. The burnt meal
# wears Skyrim.esm's Cooked Beef. Every one is made from the masters and the
# dishes' plugins on every build (--masters).
#
# The plain dish's name is the one the game shows: the FULL of the dish's
# winning record in the load order (--plugins), out of its plugin's string
# table when that plugin is localised, the way scripts\dev\Build-RecipeTable.ps1
# names a recipe's output. Until #6351 it was read from game\data\recipes.json,
# which that builder writes from the load order this plugin is part of. Since
# #5191 no built table is committed, so the box's clean checkout of every main
# commit after 67c120a had none, and the build stopped on this plugin, the
# first thing it makes, with exit 1 and no STOP line.
FOOD_GROUPS_TABLE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                                  'game', 'data', 'food-groups.json'))
PLUGINS_TXT = 'C:\\Thornswood\\Profile\\Default\\plugins.txt'
BURNT_EFFECT = 0x5019001
BURNT_EFFECT_WORDS = 'Burnt. Stamina recovers 10% slower for 10 minutes.'
FINE_EFFECT = 0x5019002
FINE_EFFECT_WORDS = 'A fine dish. The help a meal of it gives lasts 30 minutes, not 20.'
COOKED_EFFECT = 0x501909F
COOKED_EFFECT_WORDS = 'Prepared by a Cook. Restores some health and stamina.'
# #4610. The added ingredient determines which server-side effect is applied.
# These display effects have no script and never grant the benefit themselves.
# season.recipes holds the kept COBJ for each original dish. A plain seasoned
# entry in season.dishes names its new COBJ, with item and recipe object IDs
# reserved from 0x1c000. Fine entries have no COBJ because cooking quality
# swaps the result of the plain seasoned recipe to the corresponding fine item.
SEASONING = {
    '34d22:Skyrim.esm': ('Garlic', 0x501c108, 'Guard', 'Garlic-seasoned. Grants protection from disease.'),
    '34cdf:Skyrim.esm': ('Salted', 0x501c109, 'Stamina', 'Salt-seasoned. Helps restore stamina.'),
}
BURNT_MEAL_EDID = 'ThornswoodFoodBurntMeal'
BURNT_MEAL_NAME = 'Burnt Meal'
BURNT_MEAL_LOOK = '721e8:Skyrim.esm'            # Cooked Beef

# SPOILED FOOD (#3163). Patrick, 26 October 2026, C on his report page: food
# that runs out of days stays in the pack, named for what it was and
# "(spoiled)"; eating it fills nothing and starts food sickness, and no recipe
# takes it. The client names what it eats by record alone, so the engine
# cannot tell "Venison (spoiled)" from "Venison (3 days left)" when both are
# the Venison record: a spoiled piece has to be a record of its own for the
# server to know it was the spoiled one that went down. One record holds them
# all, each entry named for its food by the spoilage block in the gamemode;
# it is written from these numbers and wears the burnt meal's look, the
# Cooked Beef mesh, so nothing here reads the masters. It is worth nothing,
# carries no vendor keyword, and its one effect is a script effect with no
# script, as the burnt meal's is, saying what the server does.
SPOILED_FOOD = 0x5019100
SPOILED_EFFECT = 0x5019003
SPOILED_FOOD_EDID = 'ThornswoodFoodSpoiled'
SPOILED_FOOD_NAME = 'Spoiled Food'
SPOILED_EFFECT_WORDS = 'Spoiled. It fills nothing, and it turns the stomach.'
SPOILED_MODEL = 'Clutter\\Ingredients\\BeefMeatCooked.nif'
SPOILED_BOUNDS = (-5, -9, -2, 5, 9, 2)
SPOILED_WEIGHT = 0.5
SPOILED_EAT_SOUND = 0x000CAF94                  # the burnt meal's, Skyrim's eating sound
# The subrecords of a dish's look this copies, and in each the offsets that
# hold a form id. ENIT is worth, flags, addiction, addiction chance and the
# eating sound; the addiction is not copied, a dish has none.
LOOK_FIELDS = {b'OBND': (), b'MODL': (), b'MODT': (), b'YNAM': (0,), b'ZNAM': (0,),
               b'DATA': (), b'ENIT': (16,)}

# THE WELL BUCKET (#1382). Patrick, 12 October 2026: water is drawn at a well
# by activating it, and the 30 placed wells in the load order are statics,
# which raise no activation (game\data\wells.json). So the plugin stands a
# bucket beside each well, an activator wearing Skyrim's wooden bucket
# (Bucket02a, MISC 0x747FB, its mesh and bounds), and activating it fills an
# empty bottle at that well (NEEDS.wellActivators in gamemode.js). Where each
# one stands is game\data\station-sites.json, kind well, measured by
# scripts\dev\Build-StationSites.py.
WELL_BUCKET = 0x5018030
WELL_BUCKET_MODEL = 'Clutter\\Bucket02a.nif'
WELL_BUCKET_BOUNDS = (-18, -18, 0, 18, 18, 46)
# THE WATER BUCKET (#1382): the same bucket on a river's or a lake's bank, its
# own record so the server knows the water drawn there is a river's
# (NEEDS.riverActivators; Patrick, 20 October 2026: lake water is worth what
# river water is), placed where game\data\station-sites.json, kind river,
# measures.
RIVER_BUCKET = 0x5018031
# RIVER WATER (#4790): the bottle the water bucket fills, a record of its own.
# The client names what it drinks by record alone, so while every filled
# bottle was clean water (NEEDS.waterItems.full)
# the server kept a count of where the water came from on the person who
# filled it, and the count stayed behind when a bottle left the pack: a river
# bottle handed on drank as clean water, and the giver's next clean bottle
# drank as river water. The same reason spoiled food is its own record
# (SPOILED_FOOD). A bottle of river water now is one wherever it goes, and
# boiling at a cook fire turns it into clean water. It wears Skyrim's Mead
# bottle (34c5d:Skyrim.esm), read from the masters as a fine dish's look is,
# is worth nothing, carries no vendor keyword, and its one effect is a script
# effect with no script, as the spoiled food's is, saying what the server
# does.
#
# CLEAN WATER (#9569): the bottle a well, a boil or an inn fills,
# NEEDS.waterItems.full. Until 20 December 2026 it was Capital Windhelm
# Expansion's Glacier Water (13f598:WindhelmSSE.esp), the only water record
# in the load order, and Patrick took that mod out of the collection on 20
# December (#9569), so the bottle is this plugin's own, made the way River
# Water is: a vanilla bottle's look read from the masters (Skyrim's White
# Wine, a clear bottle, 3133c:Skyrim.esm, so the two waters look apart), no
# vendor keyword, and one script effect with no script saying what the
# server does. It is worth what Glacier Water was, 5 gold.
RIVER_WATER = 0x5018040
RIVER_WATER_EFFECT = 0x5018041
RIVER_WATER_EDID = 'ThornswoodFoodRiverWater'
RIVER_WATER_NAME = 'River Water'
RIVER_WATER_LOOK = '34c5d:Skyrim.esm'
RIVER_WATER_EFFECT_WORDS = ('Unboiled. It can foul you. A minute at a cook fire boils it '
                            'into clean water.')
CLEAN_WATER = 0x5018042
CLEAN_WATER_EFFECT = 0x5018043
CLEAN_WATER_EDID = 'ThornswoodDrinkCleanWater'
CLEAN_WATER_NAME = 'Clean Water'
CLEAN_WATER_LOOK = '3133c:Skyrim.esm'
CLEAN_WATER_VALUE = 5
CLEAN_WATER_EFFECT_WORDS = 'Clean water, from a well, an inn or a boil. It quenches thirst.'
# THE STUDY DESK (#1387). Patrick, 22 October 2026, A on #1387: a semester at
# the College is taken at a study desk in the College halls, not a command.
# Skyrim's NobleDesk01 (STAT 0xD70EC) is a static, which raises no activation,
# so the plugin stands an activator wearing its mesh and bounds in each of the
# four halls, and activating it is the semester (deskActivated in the college
# block of gamemode.js). Where each one stands is game\data\station-sites.json,
# kind study, measured by scripts\dev\Build-StationSites.py.
STUDY_DESK = 0x5018032
# THE DWEMER WRECKAGE (#8415). Patrick, 7 December 2026, A on
# q-8415-dwemer-scrap: a Miner breaks Dwemer scrap off wreckage in the Dwemer
# ruins, as seams at expert. The wreckage is an ore vein like Skyrim's: an
# activator carrying MineOreScript with its Ore property set, here Skyrim's
# Large Dwemer Plate Metal (DWEMER_PLATE_LARGE), which is how
# scripts/dev/Build-OreTable.ps1 finds every vein and what it gives, so the
# gamemode mines it as it mines any seam (its rank: RANK_BY_ORE there). No
# Papyrus runs on it: the server answers the swing. It wears Skyrim's
# smallest Dwemer rubble pile (DweRubblePile07, STAT 0x36AC5, read on the box
# 14 Dec 2026 with List-GameData -Lister Records), its mesh and bounds, and
# says "Mine" on the crosshair as a vein does. Where each one stands is
# game/data/dwemer-wreckage.json, measured by
# scripts/dev/Measure-DwemerWreckage.js, placed by
# scripts/mods/Build-LastPlugin.py (step 10e).
DWEMER_WRECKAGE = 0x5018034
DWEMER_WRECKAGE_MODEL = 'Dungeons\\Dwemer\\Rubble\\DweRubblePile07.nif'
DWEMER_WRECKAGE_BOUNDS = (-141, -131, 0, 138, 139, 124)
# THE INN'S COOKING POT (#6893): Skyrim's own CraftingCookingPotSm, the pot
# every inn's cook already uses, placed in an inn that has no cooking station
# where game\data\station-sites.json, kind cook, measures. It is a master's
# record, so its form id here is Skyrim.esm's (master 0).
INN_COOKPOT = 0x001010B3
STUDY_DESK_MODEL = 'Furniture\\Noble\\NobleDesk01.nif'
STUDY_DESK_BOUNDS = (-44, -49, 0, 44, 12, 63)
# THE FORSWORN'S HAGRAVEN ALTAR (#8583). Patrick, 13 December 2026, A on
# q-8583-teachers: a faction's own place is its semester, as the study desk is
# the College's, and teaches its list's master spells without their tomes.
# Read on the box on 21 December: no record in the load order is a hagraven's
# altar (no editor id matches HagravenAltar, HagravenShrine, HagravenTotem or
# the like), and nothing in Druadach Redoubt Cave can be pressed but its
# chests, its Shrine of Arkay and a map. Skyrim's hagraven dressing is all
# statics. So the plugin stands an activator wearing Skyrim's
# HagravenBloodbowl01 (STAT 0xACAFC: the stone bowl on a stand of branches
# the hagravens set out at Hag's End and 125 more places, read off Skyrim.esm
# on 22 December) and its bounds in the cave, where
# game\data\station-sites.json, kind altar, measures (Build-StationSites.py).
# Pressing it is the Forsworn's study window (FACTION_ALTARS in
# game\gamemode\scripted-activators.ts). It wears no body: every placed prop
# with a body model goes (Patrick, 10 December, #8646), and the last plugin's
# builder stops on one of ours. It wore a spriggan's carcass until #9902.
HAGRAVEN_ALTAR = 0x5018033
HAGRAVEN_ALTAR_MODEL = 'Clutter\\Hagraven\\HagravenBloodbowl01.nif'
HAGRAVEN_ALTAR_BOUNDS = (-24, -24, -6, 24, 24, 68)
# THE WRITING DESK AND THE SPELL TOMES (#4672). Patrick, 26 October 2026, A on
# #4672: a Mage writes tomes of their own school at a writing desk from paper,
# ink and a soul gem, up to their rank in that school. No recipe in the load
# order made any of the 76 college tomes the dungeon loot hands out
# (game\gamemode\dungeon-loot.ts TOMES), and Skyrim's writing table
# (WriteTableStanding, FURN 0xEA33B) is furniture that makes nothing: its
# workbench type is none (read off Skyrim.esm on 7 December 2026). So the desk
# is Skyrim's writing furniture made a bench that makes things from a recipe
# list under Thornswood's own keyword, the way the woodworking bench is
# Hearthfire's carpenter bench; which furniture, below. No recipe in the load
# order names its writing keyword, so the bench table finds the desk by
# Thornswood's keyword alone.
#
# Each tome is one Roll of Paper, one Inkwell and one soul gem, the gem a size
# up with the spell's rank: Petty for novice, Lesser for advanced, Greater for
# expert and Grand for master. The rank and the school, which are the row's
# rank and half in records\recipe-owners.json, are the spell's in the
# College's book (SPELLS in game\gamemode\progression.ts), and for the four
# spells the book does not list (Turn Lesser Undead and the three runes) the
# school and rank the spell's own record gives, read the way
# game\gamemode\spell-tomes.ts reads them: its half cost perk.
# game\tests\test-4672-mage-tomes.js holds the three tables together.
# Form ids 0x5024000 on, a range no version of this plugin used.
#
# The desk somebody writes at is Skyrim's writing chair (14 and 22 December
# 2026). WriteTableStanding.nif turned out to be an editor marker with nothing
# drawn, which Skyrim stands against a static table, so a bench wearing it
# could be neither seen nor pressed. Skyrim's writer sits instead in
# CommonWritingChair01LR (FURN 0xEAA4C) set at a desk, read on the box on 22
# December 2026: the mesh Furniture\Common\CommonChair01.nif, bounds
# (-62, -20, 0, 62, 64, 98), keywords isWritingChair (the writing animation),
# FurnitureSpecial and RaceToScale, no flags, markers 0x40000001, one marker
# of type sit entered from the front, left and right (FNPR 1, 0x0D) with its
# front switched off (marker 0, NAM0 0x0001), as the desk stands there. The
# desk is that chair made a bench, and scripts\dev\Build-StationSites.py
# sets it at the study desk of each College hall where Skyrim sets this chair
# at its NobleDesk01.
WRITING_DESK_KEYWORD = 0x5024000
WRITING_DESK = 0x5024001
WRITING_DESK_MODEL = 'Furniture\\Common\\CommonChair01.nif'
WRITING_DESK_BOUNDS = (-62, -20, 0, 62, 64, 98)
IS_WRITING_CHAIR = 0x000EAA4B   # isWritingChair, Skyrim's writing chair's
WRITING_DESK_ENTRY = bytes([1, 0, 0x0D, 0])   # sit; front, right and left
WRITING_DESK_FRONT_OFF = struct.pack('<HH', 0, 0x0001)   # NAM0: its front
PAPER = 0x00033761              # Skyrim's Roll of Paper (PaperRoll)
INKWELL = 0x0004C3C6            # Skyrim's Inkwell (Inkwell01)
# PAPER AND INK (#8423). Patrick, 7 December 2026, A on #8423: a Haberdasher
# makes a Roll of Paper from linen wrap at the loom (rag paper), and a
# Charburner makes an Inkwell from charcoal at the charcoal kiln (lamp-black
# ink). Until then nothing in the world made either, so no tome above could be
# written. One of each makes one, as the loom's other cotton recipes do; both
# are novice work (records\recipe-owners.json names the half, since a MISC
# output names no profession). game\tests\test-8423-paper-and-ink.js holds
# them. After the tomes, in the same range.
RECIPE_ROLL_OF_PAPER = 0x5024050
RECIPE_INKWELL = 0x5024051
TOME_SOUL_GEM = {
    'novice': 0x0002E4E2,       # Petty Soul Gem
    'advanced': 0x0002E4E4,     # Lesser Soul Gem
    'expert': 0x0002E4F4,       # Greater Soul Gem
    'master': 0x0002E4FC,       # Grand Soul Gem
}
# (recipe form id, editor id, the tome (Skyrim.esm), the spell's rank)
TOME_RECIPES = (
    (0x5024002, 'ThornswoodRecipeTomeFlames', 0x0009CD51, 'novice'),
    (0x5024003, 'ThornswoodRecipeTomeFrostbite', 0x0009CD52, 'novice'),
    (0x5024004, 'ThornswoodRecipeTomeSparks', 0x0009CD53, 'novice'),
    (0x5024005, 'ThornswoodRecipeTomeHealing', 0x0009E2AF, 'novice'),
    (0x5024006, 'ThornswoodRecipeTomeLesserWard', 0x0009E2AE, 'novice'),
    (0x5024007, 'ThornswoodRecipeTomeOakflesh', 0x0009E2A8, 'novice'),
    (0x5024008, 'ThornswoodRecipeTomeConjureFamiliar', 0x0009E2AB, 'novice'),
    (0x5024009, 'ThornswoodRecipeTomeCourage', 0x0009E2AD, 'novice'),
    (0x502400A, 'ThornswoodRecipeTomeFury', 0x0009E2AC, 'novice'),
    (0x502400B, 'ThornswoodRecipeTomeCandlelight', 0x0009E2A7, 'novice'),
    (0x502400C, 'ThornswoodRecipeTomeClairvoyance', 0x000FF7D1, 'novice'),
    (0x502400D, 'ThornswoodRecipeTomeFirebolt', 0x000A26FD, 'advanced'),
    (0x502400E, 'ThornswoodRecipeTomeIceSpike', 0x000A26FE, 'advanced'),
    (0x502400F, 'ThornswoodRecipeTomeLightningBolt', 0x000A26FF, 'advanced'),
    (0x5024010, 'ThornswoodRecipeTomeHealingHands', 0x000A271E, 'advanced'),
    (0x5024011, 'ThornswoodRecipeTomeFastHealing', 0x000A271D, 'advanced'),
    (0x5024012, 'ThornswoodRecipeTomeMuffle', 0x000A270F, 'advanced'),
    (0x5024013, 'ThornswoodRecipeTomeStoneflesh', 0x000A26E3, 'advanced'),
    (0x5024014, 'ThornswoodRecipeTomeMagelight', 0x000A26E2, 'advanced'),
    (0x5024015, 'ThornswoodRecipeTomeBoundSword', 0x0009E2A9, 'novice'),
    (0x5024016, 'ThornswoodRecipeTomeConjureFlameAtronach', 0x000A26EC, 'advanced'),
    (0x5024017, 'ThornswoodRecipeTomeReanimateCorpse', 0x000A26EB, 'advanced'),
    (0x5024018, 'ThornswoodRecipeTomeCalm', 0x000A2711, 'advanced'),
    (0x5024019, 'ThornswoodRecipeTomeFear', 0x000A2712, 'advanced'),
    (0x502401A, 'ThornswoodRecipeTomeSoulTrap', 0x0009CD54, 'advanced'),
    (0x502401B, 'ThornswoodRecipeTomeTurnLesserUndead', 0x000A271F, 'advanced'),
    (0x502401C, 'ThornswoodRecipeTomeFireball', 0x000A2706, 'advanced'),
    (0x502401D, 'ThornswoodRecipeTomeIceStorm', 0x000A2707, 'advanced'),
    (0x502401E, 'ThornswoodRecipeTomeChainLightning', 0x000A2708, 'advanced'),
    (0x502401F, 'ThornswoodRecipeTomeFireRune', 0x000A2700, 'advanced'),
    (0x5024020, 'ThornswoodRecipeTomeFrostRune', 0x000A2701, 'advanced'),
    (0x5024021, 'ThornswoodRecipeTomeLightningRune', 0x000A2702, 'advanced'),
    (0x5024022, 'ThornswoodRecipeTomeHealOther', 0x000A2727, 'advanced'),
    (0x5024023, 'ThornswoodRecipeTomeSteadfastWard', 0x000A2720, 'advanced'),
    (0x5024024, 'ThornswoodRecipeTomeTurnUndead', 0x000A2721, 'advanced'),
    (0x5024025, 'ThornswoodRecipeTomeIronflesh', 0x000A26E4, 'advanced'),
    (0x5024026, 'ThornswoodRecipeTomeWaterbreathing', 0x000A26E6, 'advanced'),
    (0x5024027, 'ThornswoodRecipeTomeTelekinesis', 0x000A26E5, 'advanced'),
    (0x5024028, 'ThornswoodRecipeTomeDetectLife', 0x000A26E7, 'advanced'),
    (0x5024029, 'ThornswoodRecipeTomeRally', 0x000A2713, 'advanced'),
    (0x502402A, 'ThornswoodRecipeTomeFrenzy', 0x000A2714, 'advanced'),
    (0x502402B, 'ThornswoodRecipeTomePacify', 0x000A2717, 'expert'),
    (0x502402C, 'ThornswoodRecipeTomeConjureFrostAtronach', 0x000A26EF, 'advanced'),
    (0x502402D, 'ThornswoodRecipeTomeBoundBattleaxe', 0x000A26ED, 'advanced'),
    (0x502402E, 'ThornswoodRecipeTomeFlameCloak', 0x000A2703, 'advanced'),
    (0x502402F, 'ThornswoodRecipeTomeFrostCloak', 0x000A2704, 'advanced'),
    (0x5024030, 'ThornswoodRecipeTomeLightningCloak', 0x000A2705, 'advanced'),
    (0x5024031, 'ThornswoodRecipeTomeWallOfFlames', 0x000A2709, 'expert'),
    (0x5024032, 'ThornswoodRecipeTomeWallOfFrost', 0x000A270A, 'expert'),
    (0x5024033, 'ThornswoodRecipeTomeWallOfStorms', 0x000A270B, 'expert'),
    (0x5024034, 'ThornswoodRecipeTomeEbonyflesh', 0x000A26E9, 'expert'),
    (0x5024035, 'ThornswoodRecipeTomeParalyze', 0x000A26E8, 'expert'),
    (0x5024036, 'ThornswoodRecipeTomeInvisibility', 0x000A2715, 'advanced'),
    (0x5024037, 'ThornswoodRecipeTomeRout', 0x000A2718, 'expert'),
    (0x5024038, 'ThornswoodRecipeTomeGrandHealing', 0x000DD643, 'expert'),
    (0x5024039, 'ThornswoodRecipeTomeTurnGreaterUndead', 0x000A2729, 'expert'),
    (0x502403A, 'ThornswoodRecipeTomeExpelDaedra', 0x000A26F8, 'expert'),
    (0x502403B, 'ThornswoodRecipeTomeDreadZombie', 0x000A26F7, 'expert'),
    (0x502403C, 'ThornswoodRecipeTomeBoundBow', 0x000A26F1, 'advanced'),
    (0x502403D, 'ThornswoodRecipeTomeConjureStormAtronach', 0x000A26F0, 'expert'),
    (0x502403E, 'ThornswoodRecipeTomeDetectUndead', 0x000A26EA, 'expert'),
    (0x502403F, 'ThornswoodRecipeTomeFireStorm', 0x000A270C, 'master'),
    (0x5024040, 'ThornswoodRecipeTomeBlizzard', 0x000A270D, 'master'),
    (0x5024041, 'ThornswoodRecipeTomeLightningStorm', 0x000A270E, 'master'),
    (0x5024042, 'ThornswoodRecipeTomeDragonhide', 0x000D2B4E, 'master'),
    (0x5024043, 'ThornswoodRecipeTomeMassParalysis', 0x000DD646, 'master'),
    (0x5024044, 'ThornswoodRecipeTomeMayhem', 0x000A2719, 'master'),
    (0x5024045, 'ThornswoodRecipeTomeHysteria', 0x000A271C, 'master'),
    (0x5024046, 'ThornswoodRecipeTomeCallToArms', 0x000A271B, 'expert'),
    (0x5024047, 'ThornswoodRecipeTomeBaneOfTheUndead', 0x000DD647, 'master'),
    (0x5024048, 'ThornswoodRecipeTomeGuardianCircle', 0x000FDE7B, 'master'),
    (0x5024049, 'ThornswoodRecipeTomeDeadThrall', 0x000A26F9, 'master'),
    (0x502404A, 'ThornswoodRecipeTomeFlameThrall', 0x000A26FA, 'master'),
    (0x502404B, 'ThornswoodRecipeTomeFrostThrall', 0x000A26FB, 'master'),
    (0x502404C, 'ThornswoodRecipeTomeStormThrall', 0x000A26FC, 'master'),
    (0x502404D, 'ThornswoodRecipeTomeHarmony', 0x000A271A, 'master'),
)

# THE DRUNK SCREEN. docs/systems/drink.md: from the third ale "the client draws
# a sway and a soft edge". Skyrim has no drunk image space modifier (measured
# on #1382, 12 October), so this is Thornswood's own: a little double vision,
# a little blur, a soft radial blur at the edges and some motion blur, which
# is what smears into a sway as the head turns. No tint and no colour change.
# It is not animatable, so it holds its values for as long as it is applied;
# the front plugin applies it as the one cross fade modifier while the server
# says the character is drunk, and takes it off when that ends. The layout,
# every keyed list two keys long, is Skyrim.esm's dunSleepingTreeCampISMD
# (IMAD 0xE3CBC), the giants' camp haze, which is the same kind of thing: a
# static modifier held over the screen. The values are this plugin's own.
DRUNK_IMOD = 0x5018020
DRUNK_LOOK = {
    b'BNAM': 0.3,      # blur radius
    b'VNAM': 0.006,    # double vision strength
    b'RNAM': 0.12,     # radial blur strength
    b'SNAM': 0.0,      # radial blur ramp up
    b'UNAM': 0.35,     # radial blur start: the edges only
    b'NAM1': 0.0,      # radial blur ramp down
    b'NAM2': 0.0,      # radial blur down start
    b'WNAM': 0.0,      # depth of field strength
    b'XNAM': 0.0,      # depth of field distance
    b'YNAM': 0.0,      # depth of field range
    b'NAM4': 0.25,     # motion blur strength
}

# THE SCREEN LOOKS FOR HIGH, A HANGOVER AND WITHDRAWAL (#3153). Patrick, 22
# October 2026, on his report page: drunk, high, hangover and withdrawal each
# have visual effects ("I also want visual affects"). Each is laid out as the
# drunk screen is and drawn the same way, one at a time, by the front plugin
# (globalThis.thornswoodLook, lookNow in gamemode.js). A look names only what
# it changes; every other keyed list is neutral. TNAM is a tint as red, green,
# blue and how much; IAD is the HDR and cinematic lists by their index
# (xEdit's IMAD: 0x03 bloom scale, 0x11 saturation, 0x12 brightness, 0x13
# contrast), each a multiply, its add left at nothing.
#   high        colour and light turned up, a little bloom and a warm rose
#               wash, a soft edge: skooma's lift.
#   hangover    light too bright and glaring, colour drained, a little blur:
#               the morning after.
#   withdrawal  grey and hard, a cold wash, the edges closing in: the want.
HIGH_IMOD = 0x5018021
HIGH_LOOK = {
    b'VNAM': 0.002,    # double vision strength
    b'RNAM': 0.05,     # radial blur strength
    b'UNAM': 0.4,      # radial blur start: the edges only
    b'TNAM': (1.0, 0.72, 0.88, 0.10),
    'iad': {0x03: 1.6, 0x11: 1.5, 0x12: 1.08, 0x13: 1.08},
}
HANGOVER_IMOD = 0x5018022
HANGOVER_LOOK = {
    b'BNAM': 0.12,     # blur radius
    'iad': {0x03: 1.8, 0x11: 0.75, 0x12: 1.15},
}
WITHDRAWAL_IMOD = 0x5018023
WITHDRAWAL_LOOK = {
    b'RNAM': 0.08,     # radial blur strength
    b'UNAM': 0.45,     # radial blur start: the edges only
    b'TNAM': (0.7, 0.8, 1.0, 0.08),
    'iad': {0x11: 0.45, 0x12: 0.92, 0x13: 1.15},
}

# ---------------------------------------------------------------------------
# THE SALVAGED RECORDS, REMADE AS THORNSWOOD'S OWN (#2553)
#
# Every record below is written by this tool, field by field, from the numbers
# and names in this section. Nothing is read out of the plugin it rewrites,
# and nothing is cloned from a salvaged record: before #2553 most of
# Thornswood's own items here were clones of the salvaged charcoal and its
# recipe, and the station records were the salvaged ones. The deed is still
# made from Thornswood's own passage book, and the catches from Skyrim's clam. See the top of
# scripts\mods\List-SalvagedRecords.py for which records were salvaged, and
# scripts\mods\content-salvaged.json for what became of each.
#
# WHERE THE LINE IS DRAWN. A field that only points at Bethesda's game, a mesh
# path, a keyword, a sound, an ingredient, the bounds and furniture markers of
# the vanilla object whose mesh it wears, is taken from that vanilla record and
# named beside it here. That is Bethesda's, not the other server's. A field
# that is a choice, the name, what a recipe takes and makes and where, what an
# item is worth, whether a bench makes things, is Thornswood's and comes from
# its rulebook (docs/systems), named beside it too. What the salvaged records
# carried and Thornswood's design does not ask for is not written: the
# editor-only colours of the keywords and markers, the empty texture lists,
# the activate text of the hive.
#
# The form ids stay, because the gamemode, the recipe table, the economy
# tables and the saves name them. The editor ids stay, because the fire table
# and the harnesses do.

# The SSE record header's last eight bytes: no version control, form version 44.
FORM_TAIL = struct.pack('<IHH', 0, 44, 0)

# Keywords and records of Bethesda's that the remade records point at.
VENDOR_ITEM_TOOL = 0x000914EE         # the keyword Skyrim's own Charcoal carries
VENDOR_ITEM_KEY = 0x000914EF          # VendorItemKey, the keyword Skyrim's own keys carry
FURNITURE_FORCE_3RD = 0x000A56D8      # FurnitureForce3rdPerson
FURNITURE_SPECIAL = 0x0006E9C7        # FurnitureSpecial
RACE_TO_SCALE = 0x000FD0E1            # RaceToScale
IS_SMELTER = 0x0009C6C3               # isSmelter, the smelter's working animation
IS_ALCHEMY = 0x0002A40B               # isAlchemy, the alchemy lab's
IS_BLACKSMITH_WORKBENCH = 0x000D932E  # isBlacksmithWorkbench, the carpenter bench's
ACTOR_TYPE_NPC = 0x00013794           # ActorTypeNPC, who may use a bench
HONEYCOMB = 0x000B08C5                # BeeHoneyComb
HONEYCOMB_SOUND = 0x0010FD51          # ITMIngredientBeehiveHuskUp, the comb's own sound

# The festival brews (#3152, SEASONAL FOOD AND DRINK above), here because the
# first and the last want the comb.
BREWS = (
    # item       recipe     editor id                          name                      inputs
    (0x501A040, 0x501A050, 'ThornswoodFoodBrewFirstPlanting', 'First Planting Mead',
     ((HONEYCOMB, 1), (LAVENDER, 1), (JUNIPER_BERRIES, 1))),
    (0x501A041, 0x501A051, 'ThornswoodFoodBrewMidyear', 'Midyear Jazbay Wine',
     ((JAZBAY_GRAPES, 2), (LAVENDER, 1))),
    (0x501A042, 0x501A052, 'ThornswoodFoodBrewHarvestsEnd', "Harvest's End Ale",
     ((WHEAT, 1), (JAZBAY_GRAPES, 1), (SNOWBERRIES, 1))),
    (0x501A043, 0x501A053, 'ThornswoodFoodBrewSaturalia', 'Saturalia Mulled Mead',
     ((HONEYCOMB, 1), (SNOWBERRIES, 1), (JUNIPER_BERRIES, 1))),
)

# THE STAPLES (#4648). The dungeon and body loot hands out plain bread, goat
# and Eidar cheese wedges and ale, and the fondue rows (Gourmet.esp's and the
# seasoned ones of this plugin) ask for White Wine, the cheese wheels and the
# Mammoth Cheese Bowl, and the Honey Nut Treat asks for Honey, but no recipe
# in the load order made any of them (docs/systems/who-makes-it.md). Each is
# Skyrim's own record, as the lockpick and the instruments are, so a made
# one is the same thing the loot hands out and the fondue asks for. None
# carries Gourmet.esp's dessert keyword, so all are a Hearthcook's by the
# cook's bench rule, ranked by what their inputs cost: cheese from a farmer's
# milk and a miner's salt; a wedge cut from its wheel, four to a wheel, as the
# fondue rows count them; plain bread at the oven from flour and salt (the
# loaf adds milk); honey pressed from a farmer's comb; ale brewed from a
# farmer's wheat; white wine from a gatherer's grapes. Form ids after the
# festival brews', in the range they opened.
MAMMOTH_CHEESE_BOWL = 0x000669A3                # MAG_FoodMammothCheeseBowl
GOAT_CHEESE_WHEEL = 0x00064B33                  # MAG_FoodCheeseWheelGoat02
SLICED_GOAT_CHEESE_WHEEL = 0x00064B35           # MAG_FoodCheeseWheelGoat01
GOAT_CHEESE_WEDGE = 0x00064B31                  # MAG_FoodCheeseWedgeGoat
EIDAR_CHEESE_WHEEL = 0x00064B34                 # MAG_FoodCheeseWheelEidar02
SLICED_EIDAR_CHEESE_WHEEL = 0x00064B36          # MAG_FoodCheeseWheelEidar01
EIDAR_CHEESE_WEDGE = 0x00064B32                 # MAG_FoodCheeseWedgeEidar
BREAD = 0x00065C98                              # MAG_FoodBread, the plain bread the loot hands out
HONEY = 0x0010394D                              # MAG_FoodHoney
ALE = 0x00034C5E                                # MAG_DrinkAle
WHITE_WINE = 0x0003133C                         # MAG_DrinkWineWhite
CHEESE_MILK, CHEESE_SALT = 2, 1
WEDGES_PER_WHEEL = 4
STAPLES = (
    # recipe     editor id                                  inputs                                    makes  bench
    (0x501A060, 'ThornswoodRecipeStapleGoatCheeseWheel', ((MILK_JUG, CHEESE_MILK), (SALT_PILE, CHEESE_SALT)),
     GOAT_CHEESE_WHEEL, 1, COOKPOT_KEYWORD),
    (0x501A061, 'ThornswoodRecipeStapleSlicedGoatCheeseWheel', ((MILK_JUG, CHEESE_MILK), (SALT_PILE, CHEESE_SALT)),
     SLICED_GOAT_CHEESE_WHEEL, 1, COOKPOT_KEYWORD),
    (0x501A062, 'ThornswoodRecipeStapleGoatCheeseWedge', ((GOAT_CHEESE_WHEEL, 1),),
     GOAT_CHEESE_WEDGE, WEDGES_PER_WHEEL, COOKPOT_KEYWORD),
    (0x501A063, 'ThornswoodRecipeStapleEidarCheeseWheel', ((MILK_JUG, CHEESE_MILK), (SALT_PILE, CHEESE_SALT)),
     EIDAR_CHEESE_WHEEL, 1, COOKPOT_KEYWORD),
    (0x501A064, 'ThornswoodRecipeStapleSlicedEidarCheeseWheel', ((MILK_JUG, CHEESE_MILK), (SALT_PILE, CHEESE_SALT)),
     SLICED_EIDAR_CHEESE_WHEEL, 1, COOKPOT_KEYWORD),
    (0x501A065, 'ThornswoodRecipeStapleEidarCheeseWedge', ((EIDAR_CHEESE_WHEEL, 1),),
     EIDAR_CHEESE_WEDGE, WEDGES_PER_WHEEL, COOKPOT_KEYWORD),
    (0x501A066, 'ThornswoodRecipeStapleMammothCheeseBowl', ((MILK_JUG, CHEESE_MILK), (SALT_PILE, CHEESE_SALT)),
     MAMMOTH_CHEESE_BOWL, 1, COOKPOT_KEYWORD),
    (0x501A067, 'ThornswoodRecipeStapleBread', ((FLOUR, 1), (SALT_PILE, 1)), BREAD, 2, OVEN_KEYWORD),
    (0x501A068, 'ThornswoodRecipeStapleHoney', ((HONEYCOMB, 2),), HONEY, 1, COOKPOT_KEYWORD),
    (0x501A069, 'ThornswoodRecipeStapleAle', ((WHEAT, 2),), ALE, 1, COOKPOT_KEYWORD),
    (0x501A06A, 'ThornswoodRecipeStapleWhiteWine', ((JAZBAY_GRAPES, 2),), WHITE_WINE, 1, COOKPOT_KEYWORD),
)

# A bench's furniture marker numbers, as Skyrim's own benches carry them: one
# marker, entered from the front (MNAM, FNPR), and its WBDT, the kind of bench
# and the skill it uses (01 is a bench that makes things from a recipe list).
BENCH_MARKERS = struct.pack('<I', 0x40000001)
BENCH_ENTRY = bytes([1, 0, 2, 0])

# Skyrim.esm's Charcoal (MISC 0x33760): the stick every grade and every small
# Thornswood item wears, its bounds, worth and weight.
CHARCOAL_MODEL = 'Clutter\\Quest\\TG06CharcoalStick.nif'
CHARCOAL_BOUNDS = (-1, -1, -7, 1, 1, 7)
CHARCOAL_VALUE, CHARCOAL_WEIGHT = 2, 0.5
# The bounds of the vanilla records that wear the key's and the mold's meshes:
# RiftenConfiscatedGoodsChestKey (KEYM 0x10E7E6) and TGTQ01SilverMold
# (MISC 0x44E12).
KEY_BOUNDS = (0, -12, -2, 0, 12, 2)
MOLD_BOUNDS = (-12, -12, 0, 12, 12, 24)

# The four grades of charcoal. docs/systems/professions/woodworker/charburner.md:
# the kiln's ladder, what each grade takes and makes, and that the grades are
# how hot a forge burns (smith.md). An item has no gold price here, so each
# grade is worth and weighs what Skyrim's own charcoal does.
# The Charcoal grade's recipe makes Skyrim's own Charcoal (Patrick's B on
# #6726): the forge's recipes name it, so the charcoal found in the world is
# the same thing the Charburner makes. Its record of this plugin stays, so a
# stack made before then is still a thing in a pack, and nothing makes more.
SKYRIM_CHARCOAL = 0x00033760
CHARCOAL_GRADES = (
    # item, recipe, item editor id, recipe editor id, name, firewood in, what the recipe makes
    (0x5015481, 0x5015480, 'ThornswoodCharcoalTier1', 'ThornswoodRecipeCharcoalTier1', 'Poor Charcoal', 2, 0x5015481),
    (0x5015482, 0x5015486, 'ThornswoodCharcoalTier2', 'ThornswoodRecipeCharcoalTier2', 'Charcoal', 4, SKYRIM_CHARCOAL),
    (0x5015484, 0x5015487, 'ThornswoodCharcoalTier3', 'ThornswoodRecipeCharcoalTier3', 'Charcoal Briquette', 7,
     0x5015484),
    (0x5015485, 0x5015488, 'ThornswoodCharcoalTier4', 'ThornswoodRecipeCharcoalTier4', 'Coke', 12, 0x5015485),
)

# The two tools a smith makes (smith/edgewright.md): an iron ingot and a
# handle each, at a forge.
RECIPE_PICKAXE = 0x501548D
RECIPE_AXE = 0x501548E
PICKAXE = 0x000E3C16      # Skyrim's Pickaxe
WOODCUTTERS_AXE = 0x0002F2F4  # Skyrim's Woodcutter's Axe

# THE BENCH TRADES' TOOLS (#3162). Patrick's A, 22 October 2026: each bench
# trade needs its own tool, worn out after 50 uses like a gathering tool
# (TOOLS in game/gamemode.js). The smith's hammer and the cook's ladle are
# Skyrim's own MISC records and only want a recipe. Skyrim has no shears, no
# alembic and no enchanter's blade a person could carry under a name that
# fits, so those three are this plugin's own, each on the model of a Skyrim
# MISC that has one. Model, bounds, value and weight read off Skyrim.esm on
# the box with scripts/dev/List-ToolRecords.py, 26 October 2026:
#   RuinsScissor 0x034CD4   Clutter\Ruins\RuinsScissor01.nif     (-21, -6, -1, 21, 6, 1)    3, 0.5
#   MGR01Alembic 0x026C31   Clutter\TolfdirsAlembic01\AlchemyTolfdirsAlembic01.nif
#                                                               (-15, -13, 0, 20, 10, 23)  0, 2.0
#   RuinsScalpel 0x034CCE   Clutter\Ruins\RuinsScalpel01.nif     (-14, -2, 0, 14, 2, 1)     3, 0.5
# Tolfdir's own alembic is a quest item and keeps its name; this is another
# record on the same mesh, so carrying one is never carrying his.
#
# Recipes: the hammer, the shears, the alembic and the rune knife at a forge,
# a smith's; the ladle at the woodworking bench from firewood, a woodwright's
# (Build-RecipeTable.ps1 RECIPE_OWNER names both). The hammer takes the
# handle the pickaxe, the axe and the shovel take. The forge row that makes
# a hammer asks for no hammer (benchToolKey), so a smith whose hammer broke
# can forge another. Form ids 0x501B000 on, a range no version of this plugin
# used (the potion recipes of #3470 took 0x50154F0 to F9 first).
HAMMER = 0x0005CAE1       # Skyrim's BlacksmithHammer01, TOOLS.smith.give
LADLE = 0x000319E5        # Skyrim's WoodenLadle01, TOOLS.cook.give
SHEARS = 0x501B000
ALEMBIC = 0x501B001
RUNE_KNIFE = 0x501B002
RECIPE_HAMMER = 0x501B003
RECIPE_SHEARS = 0x501B004
RECIPE_ALEMBIC = 0x501B005
RECIPE_RUNE_KNIFE = 0x501B006
RECIPE_LADLE = 0x501B007
SHEARS_MODEL = 'Clutter\\Ruins\\RuinsScissor01.nif'
SHEARS_BOUNDS = (-21, -6, -1, 21, 6, 1)
ALEMBIC_MODEL = 'Clutter\\TolfdirsAlembic01\\AlchemyTolfdirsAlembic01.nif'
ALEMBIC_BOUNDS = (-15, -13, 0, 20, 10, 23)
RUNE_KNIFE_MODEL = 'Clutter\\Ruins\\RuinsScalpel01.nif'
RUNE_KNIFE_BOUNDS = (-14, -2, 0, 14, 2, 1)

# THE INSTRUMENTS (#4509). Patrick, 9 November 2026, option A: the flute, lute
# and drum people own are Skyrim's own clutter ones, which cannot be equipped,
# not PlayFluteLuteDrum.esp's weapons, whose equip and playing are record
# scripts our client never runs. Nothing in the load order made Skyrim's
# three, so the Woodwright carves them here at the woodworking bench, the way
# the ladle is. PlayFluteLuteDrum.esp's own recipes, which turned these into
# the weapons, are hidden by Thornswood-Last.esp (recipesHidden in
# game/data/last-plugin-policy.json), not here: that plugin loads after this
# one, so an override here would lose. Neither plugin carries any of this until
# the content rebuild #4509 waits on. Form ids follow the ladle's.
FLUTE = 0x000DABA7        # Skyrim's Flute (MISC)
LUTE = 0x000DABAB         # Skyrim's Lute (MISC)
DRUM = 0x000DABA9         # Skyrim's Drum (MISC)
RECIPE_FLUTE = 0x501B008
RECIPE_LUTE = 0x501B009
RECIPE_DRUM = 0x501B00A

# THE LOCKPICK (#4646). Lockpicks came only from dungeon and body loot, the
# most common thing it hands out, and no recipe made one
# (docs/systems/who-makes-it.md). A smith forges a handful from one iron
# ingot at the forge, with the forge's other small iron goods (the shears,
# the key mold), as an Edgewright's work (records/recipe-owners.json). The
# pick is Skyrim's own Lockpick record, as the instruments are Skyrim's own,
# so a forged one is the same pick the loot hands out. One ingot makes
# LOCKPICKS_MADE: a key mold takes the whole ingot for one, and a pick is a
# bent sliver of it. Form id after the drum's.
LOCKPICK = 0x0000000A     # Skyrim's Lockpick (MISC)
RECIPE_LOCKPICK = 0x501B00B
LOCKPICKS_MADE = 5

# THE HORN (#7167). The emote wheel's Horn blows Skyrim's own war horn
# (IdleBlowHornStormcloak), and nothing in the load order made one. Skyrim's
# Nord War Horn is the instrument, as the flute, lute and drum are Skyrim's
# own (THE INSTRUMENTS above), so the Woodwright makes it at the woodworking
# bench with them: a horker tusk hollowed into the horn and a leather strap
# to carry it. Measured on the box on 27 Nov 2026 (List-GameData -Lister
# ToolRecords): the Nord War Horn is MISC 200b6 of Skyrim.esm, on
# Clutter\WarHorns\NordWarHorn.nif, worth 70. Form id after the lockpick's.
HORN = 0x000200B6         # Skyrim's Nord War Horn (MISC)
HORKER_TUSK = 0x0003AD68  # Skyrim's Horker Tusk (MISC), a hunter's
RECIPE_HORN = 0x501B00C

# BONE MEAL AND DWARVEN OIL (#4675). Six Bonemold recipes and the Riekling
# bone club ask for bone meal, and the Hearthcook's Dwemer Fire Paste asks for
# dwarven oil, and nothing made either. Patrick, 26 Oct 2026, A on his report
# page (#3132): a Hunter grinds bone meal from bones at the grain mill, and a
# Smith draws dwarven oil from dwarven scrap at the smelter.
#
# The bones are the sabre cat's teeth. Measured in game/data/hunts.json on
# 7 Dec 2026: the bone parts a hunt gives are Sabre Cat Tooth (14 bodies,
# novice, advanced and expert), Horker Tusk (5, advanced), Bear Claws (15,
# expert and master), Mammoth Tusk (5, master) and Skull (only Karhu, who is
# not in the world). The tooth is the one a novice takes and every rank keeps
# taking, so one tooth grinds into BONE_MEAL_MADE. The row is the Hunter's
# class work and not a profession's: records/recipe-owners.json names it under
# "class", and the craft gate asks the class (the-benches.ts craftAnswer).
#
# The scrap is Large Dwemer Plate Metal, the one scrap the smelter already
# takes for a Dwarven Metal Ingot (DWARVEN_SCRAP_HIDDEN keeps the other five
# off its menu), so the smelter asks for one kind of scrap and not two. The row
# is the Smith's, named in records/recipe-owners.json as the ingot smelts are.
# Nothing hands out the scrap yet (#8415), which Check-Makers.waiting.json says.
# Form ids follow the five bow and staff blank recipes (#4644), 0x501B00D to
# 0x501B011, which come after the horn.
BONE_MEAL = 0x00034CDD            # Skyrim's Bone Meal (INGR)
DWARVEN_OIL = 0x000F11C0          # Skyrim's Dwarven Oil (INGR)
DWEMER_PLATE_LARGE = 0x000C8864   # Skyrim's Large Dwemer Plate Metal (MISC)
GRAIN_MILL_KEYWORD = 0x0009C6DE   # isGrainMill, the BNAM of the flour recipe
SMELTER_KEYWORD = 0x000A5CCE      # CraftingSmelter, the BNAM of every ingot smelt
RECIPE_BONE_MEAL = 0x501B012
RECIPE_DWARVEN_OIL = 0x501B013
BONE_MEAL_MADE = 2

# THE STATIONS.
#
# The charcoal kiln (charburner.md) is Skyrim's smelter marker furniture
# (CraftingSmelterMarker1, FURN 0x9C6CE): its mesh, bounds, markers and
# working animation, made a bench that makes things from a recipe list, under
# Thornswood's kiln keyword in place of the smelter's.
KILN = 0x501547E
KILN_MODEL = 'Furniture\\SmelterMarker.nif'
KILN_BOUNDS = (-229, -149, -34, 212, 305, 254)
# The Physicker's alchemy lab (physicker.md, injury.md) is Skyrim's alchemy lab
# (CraftingAlchemyWorkbench, FURN 0xBAD0C), made a bench that makes things
# from a recipe list, which Skyrim's own cannot be, under Thornswood's keyword.
ALCHEMY_LAB = 0x5042E69
ALCHEMY_MODEL = 'Furniture\\AlchemyWorkbench.nif'
ALCHEMY_BOUNDS = (-60, -10, -34, 60, 123, 112)
# The salt quarry (miner.md) wears Skyrim's moonstone vein (MineOreMoonstone02,
# ACTI 0xA2C4F), pale like salt, and its bounds. It is furniture nobody sits
# at: no markers. The server answers the swing.
SALT_QUARRY = 0x5DDE4EF
QUARRY_MODEL = 'Dungeons\\Mines\\Ore\\MineOreMoonstone02.nif'
QUARRY_BOUNDS = (-178, -236, -16, 151, 265, 8)
# The placed beehive (farmer.md: a farmer verb, 1 Honeycomb) wears Skyrim's hive
# (TG02BeeHive, ACTI 0x25D94) and its bounds, and gives what Skyrim's hives
# give, with the comb's own sound.
BEEHIVE = 0x5DBF8B3
BEEHIVE_MODEL = 'Clutter\\BeeHive\\BeeHive01.nif'
BEEHIVE_BOUNDS = (-115, -115, -19, 115, 115, 275)
# The woodworking bench (#516) is Hearthfire's carpenter workbench
# (BYOHHouseCarpentersWorkbench, FURN 0x3003065): its mesh, bounds, markers,
# working animation and flags, under Thornswood's keyword and without
# Hearthfire's two building keywords, which would list the house parts.
WOODWORKING_FLAGS = 0x0002


def own_record(tag, fid, pairs):
    return Rec(tag, 0, fid, FORM_TAIL, pack_subrecords(pairs))


def bounds(b):
    return struct.pack('<6h', *b)


def keywords(kws):
    return [(b'KSIZ', struct.pack('<I', len(kws))),
            (b'KWDA', b''.join(struct.pack('<I', k) for k in kws))]


def kywd(fid, edid):
    """A keyword: its editor id and nothing else."""
    return own_record(b'KYWD', fid, [(b'EDID', zstr(edid))])


def misc(fid, edid, name, model, box, value, weight, kws=(VENDOR_ITEM_TOOL,)):
    return own_record(b'MISC', fid, [
        (b'EDID', zstr(edid)), (b'OBND', bounds(box)), (b'FULL', zstr(name)),
        (b'MODL', zstr(model))] + keywords(kws) + [
        (b'DATA', struct.pack('<If', value, weight))])


def key_record(fid, edid, name, model, box, value, weight):
    """A key (#7171): a KEYM, laid out as a MISC is (its DATA a value and a
    weight), so it sorts under Keys in the inventory like Skyrim's own keys."""
    return own_record(b'KEYM', fid, [
        (b'EDID', zstr(edid)), (b'OBND', bounds(box)), (b'FULL', zstr(name)),
        (b'MODL', zstr(model))] + keywords((VENDOR_ITEM_KEY,)) + [
        (b'DATA', struct.pack('<If', value, weight))])


def cobj(fid, edid, inputs, out, bench, makes=1, conditions=()):
    """A recipe: what goes in, what comes out and how many, at which bench.
    conditions are CTDA bodies, written before the output where the game reads them."""
    return own_record(b'COBJ', fid, [(b'EDID', zstr(edid)), (b'COCT', struct.pack('<I', len(inputs)))] +
                      [(b'CNTO', cnto(base, count)) for base, count in inputs] +
                      [(b'CTDA', c) for c in conditions] +
                      [(b'CNAM', struct.pack('<I', out)), (b'BNAM', struct.pack('<I', bench)),
                       (b'NAM1', struct.pack('<H', makes))])


def acti(fid, edid, box, name, model):
    return own_record(b'ACTI', fid, [(b'EDID', zstr(edid)), (b'OBND', bounds(box)),
                                     (b'FULL', zstr(name)), (b'MODL', zstr(model))])


def bench(fid, edid, box, name, model, kws, flags=0, skill=0xFF, entry=BENCH_ENTRY, off=None):
    """A bench that makes things from a recipe list, used by people. entry:
    its marker's type and the sides it is entered from (FNPR); off: the
    sides of marker 0 switched off (ENAM and NAM0), as Skyrim's furniture
    carries them."""
    marker = [(b'ENAM', struct.pack('<i', 0)), (b'NAM0', off)] if off is not None else []
    return own_record(b'FURN', fid, [
        (b'EDID', zstr(edid)), (b'OBND', bounds(box)), (b'FULL', zstr(name)),
        (b'MODL', zstr(model))] + keywords(kws) + [
        (b'FNAM', struct.pack('<H', flags)), (b'KNAM', struct.pack('<I', ACTOR_TYPE_NPC)),
        (b'MNAM', BENCH_MARKERS), (b'WBDT', bytes([1, skill]))] + marker + [(b'FNPR', entry)])


def vein_script(ore):
    """A VMAD that attaches MineOreScript with one property, Ore, set to the
    form ore: version 5, object format 2 (an object is a zero, an alias of -1
    and the form id), the way Skyrim's own veins carry it."""
    def wstr(text):
        return struct.pack('<H', len(text)) + text.encode('ascii')
    return (struct.pack('<hhH', 5, 2, 1) + wstr('MineOreScript') + bytes([0]) + struct.pack('<H', 1) +
            wstr('Ore') + bytes([1, 1]) + struct.pack('<Hhi', 0, -1, ore))


def dwemer_wreckage_record():
    """The Dwemer wreckage a Miner breaks scrap off (#8415, THE DWEMER
    WRECKAGE above)."""
    return own_record(b'ACTI', DWEMER_WRECKAGE, [
        (b'EDID', zstr('ThornswoodActivatorDwemerWreckage')), (b'VMAD', vein_script(DWEMER_PLATE_LARGE)),
        (b'OBND', bounds(DWEMER_WRECKAGE_BOUNDS)), (b'FULL', zstr('Dwemer Wreckage')),
        (b'MODL', zstr(DWEMER_WRECKAGE_MODEL)), (b'RNAM', zstr('Mine'))])


def writing_desk_records():
    """The writing desk and the Mage's tome recipes at it (#4672, THE WRITING
    DESK AND THE SPELL TOMES above)."""
    out = [
        kywd(WRITING_DESK_KEYWORD, 'ThornswoodCraftingWritingDesk'),
        bench(WRITING_DESK, 'ThornswoodCraftingWritingDeskWorkbench', WRITING_DESK_BOUNDS, 'Writing Desk',
              WRITING_DESK_MODEL, (IS_WRITING_CHAIR, FURNITURE_SPECIAL, RACE_TO_SCALE, WRITING_DESK_KEYWORD),
              entry=WRITING_DESK_ENTRY, off=WRITING_DESK_FRONT_OFF),
    ]
    for fid, edid, tome, rank in TOME_RECIPES:
        out.append(cobj(fid, edid, [(PAPER, 1), (INKWELL, 1), (TOME_SOUL_GEM[rank], 1)], tome,
                        WRITING_DESK_KEYWORD))
    return out


# THE TOMES OF A MOD'S SPELLS (#9612). Patrick, 20 December 2026, on his page:
# Odin's own spells are in the College book at their tome's level, and their
# tomes are written at the writing desk and found in the dungeon pile like the
# base game's. This plugin keeps its five masters, so it cannot name Odin's
# tomes: each recipe here is a shell that makes nothing (no inputs, no bench,
# the condition that is never true), and Thornswood-Last.esp, which can name
# any plugin of the load order, gives it the tome, a Roll of Paper, an Inkwell
# and the soul gem of its rank at the writing desk (Build-LastPlugin.py,
# mod_tome_pairs). The seasoned dishes' shells are the same (#4610).
# game\data\mod-tomes.json is the list; the form ids follow paper and ink.
MOD_TOMES = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                          'game', 'data', 'mod-tomes.json'))
MOD_TOME_RANGE = (0x5024052, 0x50240FF)


def mod_tome_rows(path=MOD_TOMES):
    """The list's rows, each checked: its shell a form id of this plugin in
    the range kept for them, named ThornswoodRecipeTome..., once each."""
    rows, seen, edids = [], set(), set()
    with open(path, encoding='utf-8') as f:
        listed = json.load(f)['tomes']
    for row in listed:
        obj, _, owner = row['recipe'].partition(':')
        fid = 0x5000000 | int(obj, 16)
        edid = row['editorId']
        if (owner != PLUGIN or not MOD_TOME_RANGE[0] <= fid <= MOD_TOME_RANGE[1] or fid in seen or
                not re.fullmatch(r'ThornswoodRecipeTome\w+', edid) or edid in edids or
                row['rank'] not in TOME_SOUL_GEM):
            raise SystemExit('STOP. game\\data\\mod-tomes.json row %s: its recipe is not one of this plugin\'s '
                             '0x%07X-0x%07X, is taken twice, or its editor id or rank is not a tome\'s. '
                             'Nothing was written.' % (edid, MOD_TOME_RANGE[0], MOD_TOME_RANGE[1]))
        seen.add(fid)
        edids.add(edid)
        rows.append((fid, edid))
    return rows


def mod_tome_shells():
    """The shells Thornswood-Last.esp fills (THE TOMES OF A MOD'S SPELLS above)."""
    return [cobj(fid, edid, [], 0, 0, conditions=(NEVER_TRUE,)) for fid, edid in mod_tome_rows()]


def paper_and_ink_records():
    """The paper and ink a tome is written with (#8423, PAPER AND INK above)."""
    return [
        cobj(RECIPE_ROLL_OF_PAPER, 'ThornswoodRecipeRollOfPaper', [(LINEN_WRAP, 1)], PAPER, LOOM_KEYWORD),
        cobj(RECIPE_INKWELL, 'ThornswoodRecipeInkwell', [(SKYRIM_CHARCOAL, 1)], INKWELL, KILN_KEYWORD),
    ]


def look_imad(fid, edid, look):
    """A screen look (#1382 drunk, #3153 the rest): an IMAD laid out the way
    dunSleepingTreeCampISMD is, every keyed list two keys long, its values the
    look's and the rest neutral."""
    dnam = bytearray(244)
    struct.pack_into('<If', dnam, 0, 0, 1.0)           # not animatable; a duration of 1
    for at in list(range(8, 200, 4)) + [212, 216, 220, 228, 232, 236, 240]:
        struct.pack_into('<I', dnam, at, 2)             # how many keys each list holds
    struct.pack_into('<ff', dnam, 204, 0.5, 0.5)        # the radial blur's centre: the middle

    def keyed(value):
        return struct.pack('<4f', 0.0, value, 1.0, value)

    def colour(rgba=(1.0, 1.0, 1.0, 0.0)):
        # Time, red, green, blue, and how much, the same at both keys.
        return struct.pack('<5f', 0.0, *rgba) + struct.pack('<5f', 1.0, *rgba)

    pairs = [(b'EDID', zstr(edid)), (b'DNAM', bytes(dnam)),
             (b'BNAM', keyed(look.get(b'BNAM', 0.0))), (b'VNAM', keyed(look.get(b'VNAM', 0.0))),
             (b'TNAM', colour(look.get(b'TNAM', (1.0, 1.0, 1.0, 0.0)))), (b'NAM3', colour())]
    for tag in (b'RNAM', b'SNAM', b'UNAM', b'NAM1', b'NAM2', b'WNAM', b'XNAM', b'YNAM', b'NAM4'):
        pairs.append((tag, keyed(look.get(tag, 0.0))))
    # The HDR and cinematic lists: each one a multiply (times one unless the
    # look says) and an add (nothing).
    iad = look.get('iad', {})
    for i in range(21):
        pairs.append((bytes([i]) + b'IAD', keyed(iad.get(i, 1.0))))
        pairs.append((bytes([0x40 + i]) + b'IAD', keyed(0.0)))
    return own_record(b'IMAD', fid, pairs)


def needs_records():
    """Tea, its recipes and its effect (#1382), and the screen looks (#1382, #3153)."""
    data = bytearray(TEA_EFFECT_DATA)
    struct.pack_into('<I', data, 0, TEA_EFFECT_FLAGS)
    out = [own_record(b'MGEF', TEA_EFFECT, [
        (b'EDID', zstr('ThornswoodTeaSteepEffect')), (b'FULL', zstr('Steeped')),
        (b'DATA', bytes(data)), (b'SNDD', b''), (b'DNAM', zstr(TEA_EFFECT_WORDS))])]
    for item, recipe, edid, name, herb in TEAS:
        out.append(own_record(b'ALCH', item, [
            (b'EDID', zstr(edid)), (b'OBND', bounds(TEA_BOUNDS)), (b'FULL', zstr(name))] +
            keywords((VENDOR_ITEM_FOOD,)) + [
            (b'MODL', zstr(TEA_MODEL)), (b'YNAM', struct.pack('<I', TEA_PICK_UP)),
            (b'DATA', struct.pack('<f', TEA_WEIGHT)),
            # Worth, no auto calc and a food item, no addiction, the drinking sound.
            (b'ENIT', struct.pack('<iIIfI', TEA_VALUE, 0x3, 0, 0.0, TEA_DRINK)),
            (b'EFID', struct.pack('<I', TEA_EFFECT)), (b'EFIT', struct.pack('<fII', 0.0, 0, 0))]))
    for item, recipe, edid, name, herb in TEAS:
        out.append(cobj(recipe, edid.replace('ThornswoodFood', 'ThornswoodRecipe'),
                        [(herb, TEA_HERBS)], item, COOKPOT_KEYWORD))
    out.append(look_imad(DRUNK_IMOD, 'ThornswoodDrunkImod', DRUNK_LOOK))
    out.append(look_imad(HIGH_IMOD, 'ThornswoodHighImod', HIGH_LOOK))
    out.append(look_imad(HANGOVER_IMOD, 'ThornswoodHangoverImod', HANGOVER_LOOK))
    out.append(look_imad(WITHDRAWAL_IMOD, 'ThornswoodWithdrawalImod', WITHDRAWAL_LOOK))
    out += quality_effects()
    out += spoiled_records()
    # The verb on the crosshair says what activating it does.
    out.append(own_record(b'ACTI', WELL_BUCKET, [
        (b'EDID', zstr('ThornswoodActivatorWellBucket')), (b'OBND', bounds(WELL_BUCKET_BOUNDS)),
        (b'FULL', zstr('Well Bucket')), (b'MODL', zstr(WELL_BUCKET_MODEL)), (b'RNAM', zstr('Draw Water'))]))
    out.append(own_record(b'ACTI', RIVER_BUCKET, [
        (b'EDID', zstr('ThornswoodActivatorWaterBucket')), (b'OBND', bounds(WELL_BUCKET_BOUNDS)),
        (b'FULL', zstr('Water Bucket')), (b'MODL', zstr(WELL_BUCKET_MODEL)), (b'RNAM', zstr('Draw Water'))]))
    out.append(own_record(b'ACTI', STUDY_DESK, [
        (b'EDID', zstr('ThornswoodActivatorStudyDesk')), (b'OBND', bounds(STUDY_DESK_BOUNDS)),
        (b'FULL', zstr('Study Desk')), (b'MODL', zstr(STUDY_DESK_MODEL)), (b'RNAM', zstr('Study'))]))
    out.append(own_record(b'ACTI', HAGRAVEN_ALTAR, [
        (b'EDID', zstr('ThornswoodActivatorHagravenAltar')), (b'OBND', bounds(HAGRAVEN_ALTAR_BOUNDS)),
        (b'FULL', zstr('Hagraven Altar')), (b'MODL', zstr(HAGRAVEN_ALTAR_MODEL)), (b'RNAM', zstr('Study'))]))
    return out


def quality_effects():
    """The burnt meal's and the fine dish's effects (#2906), the tea's kind of
    effect: a script effect with no script, which says what the server does."""
    data = bytearray(TEA_EFFECT_DATA)
    struct.pack_into('<I', data, 0, TEA_EFFECT_FLAGS)
    return [own_record(b'MGEF', fid, [
        (b'EDID', zstr(edid)), (b'FULL', zstr(name)),
        (b'DATA', bytes(data)), (b'SNDD', b''), (b'DNAM', zstr(words))])
        for fid, edid, name, words in (
            (BURNT_EFFECT, 'ThornswoodBurntEffect', 'Burnt', BURNT_EFFECT_WORDS),
            (FINE_EFFECT, 'ThornswoodFineEffect', 'Fine', FINE_EFFECT_WORDS),
            (COOKED_EFFECT, 'ThornswoodCookedEffect', 'Cooked', COOKED_EFFECT_WORDS),
            *((fid, 'ThornswoodSeasoned' + kind, kind, words) for _, fid, kind, words in SEASONING.values()))]


def spoiled_records():
    """Spoiled food and its effect (#3163). See SPOILED_FOOD."""
    data = bytearray(TEA_EFFECT_DATA)
    struct.pack_into('<I', data, 0, TEA_EFFECT_FLAGS)
    return [
        own_record(b'MGEF', SPOILED_EFFECT, [
            (b'EDID', zstr('ThornswoodSpoiledEffect')), (b'FULL', zstr('Spoiled')),
            (b'DATA', bytes(data)), (b'SNDD', b''), (b'DNAM', zstr(SPOILED_EFFECT_WORDS))]),
        own_record(b'ALCH', SPOILED_FOOD, [
            (b'EDID', zstr(SPOILED_FOOD_EDID)), (b'OBND', bounds(SPOILED_BOUNDS)),
            (b'FULL', zstr(SPOILED_FOOD_NAME)), (b'MODL', zstr(SPOILED_MODEL)),
            (b'DATA', struct.pack('<f', SPOILED_WEIGHT)),
            # Worth nothing, no auto calc and a food item, no addiction, the eating sound.
            (b'ENIT', struct.pack('<iIIfI', 0, 0x3, 0, 0.0, SPOILED_EAT_SOUND)),
            (b'EFID', struct.pack('<I', SPOILED_EFFECT)), (b'EFIT', struct.pack('<fII', 0.0, 0, 0))])]


def water_bottle(masters_dir, plugin_masters, problems, look_desc, fid, edid, name, value,
                 effect, effect_edid, effect_name, effect_words):
    """One water bottle and its effect: a look read from the masters, a
    script effect with no script, no auto calc, a food item. A look that
    cannot be read is added to problems and nothing comes back."""
    look = dish_look(masters_dir, look_desc, plugin_masters, problems)
    if look is None:
        return []

    def field(t):
        return [(t2, b) for t2, b in look if t2 == t]
    enit = field(b'ENIT')[0][1]
    sound = struct.unpack_from('<I', enit, 16)[0] if len(enit) >= 20 else 0
    data = bytearray(TEA_EFFECT_DATA)
    struct.pack_into('<I', data, 0, TEA_EFFECT_FLAGS)
    return [
        own_record(b'MGEF', effect, [
            (b'EDID', zstr(effect_edid)), (b'FULL', zstr(effect_name)),
            (b'DATA', bytes(data)), (b'SNDD', b''), (b'DNAM', zstr(effect_words))]),
        own_record(b'ALCH', fid, [
            (b'EDID', zstr(edid))] + field(b'OBND') + [(b'FULL', zstr(name))] +
            field(b'MODL') + field(b'MODT') + field(b'YNAM') + field(b'ZNAM') + field(b'DATA') + [
            # No auto calc and a food item, no addiction, the bottle's drinking sound.
            (b'ENIT', struct.pack('<iIIfI', value, 0x3, 0, 0.0, sound)),
            (b'EFID', struct.pack('<I', effect)), (b'EFIT', struct.pack('<fII', 0.0, 0, 0))])]


def clean_water_records(masters_dir, plugin_masters, problems):
    """Clean water and its effect (#9569). See CLEAN_WATER."""
    return water_bottle(masters_dir, plugin_masters, problems, CLEAN_WATER_LOOK, CLEAN_WATER,
                        CLEAN_WATER_EDID, CLEAN_WATER_NAME, CLEAN_WATER_VALUE, CLEAN_WATER_EFFECT,
                        'ThornswoodCleanWaterEffect', 'Clean', CLEAN_WATER_EFFECT_WORDS)


def river_water_records(masters_dir, plugin_masters, problems):
    """River water and its effect (#4790). See RIVER_WATER. A look that
    cannot be read is added to problems and nothing comes back. Worth
    nothing."""
    return water_bottle(masters_dir, plugin_masters, problems, RIVER_WATER_LOOK, RIVER_WATER,
                        RIVER_WATER_EDID, RIVER_WATER_NAME, 0, RIVER_WATER_EFFECT,
                        'ThornswoodRiverWaterEffect', 'Unboiled', RIVER_WATER_EFFECT_WORDS)


def food_groups():
    with open(FOOD_GROUPS_TABLE, encoding='utf-8') as fh:
        return json.load(fh)


def cooked_dishes():
    """The ordinary Cook output records, keyed by their base dishes."""
    with open(os.path.join(os.path.dirname(FOOD_GROUPS_TABLE), 'cooked-dishes.json'), encoding='utf-8') as fh:
        return {dish: '%x:%s' % (fid, PLUGIN) for dish, fid in json.load(fh).items()}


def quality_table():
    """food-groups.json's quality block: the burnt meal and {plain dish: fine record}."""
    return food_groups().get('quality') or {}


def quality_fids(plugin_masters, plugin_name):
    """The form ids of the burnt meal and every Cook-made dish, in this plugin's
    numbering."""
    quality = quality_table()
    return ([local_fid(quality['burnt'], plugin_masters, plugin_name)] +
            [local_fid(ref, plugin_masters, plugin_name)
             for rows in (quality.get('fine', {}), cooked_dishes()) for ref in rows.values()])


def quality_wanted(plugin_masters, plugin_name, names):
    """[(form id, editor id, name, the dish whose look it wears, effect)] for
    the burnt meal and every fine dish in food-groups.json's quality block.
    names is {plain dish: its name}, from dish_names()."""
    groups = food_groups()
    quality = groups['quality']
    seasoned = groups.get('season', {}).get('dishes', {})
    names = dict(names)
    # The festival feasts are this plugin's own (#3152), named here before any
    # load order holds the plugin they are in.
    for item, recipe, edid, name, bench_kw, inputs, model, box, weight in FEASTS:
        names.setdefault('%x:%s' % (item & 0xFFFFFF, plugin_name), name)
    out = [(local_fid(quality['burnt'], plugin_masters, plugin_name), BURNT_MEAL_EDID, BURNT_MEAL_NAME,
            BURNT_MEAL_LOOK, BURNT_EFFECT)]
    edids = set()
    for plain, fine in sorted(quality.get('fine', {}).items(), key=lambda kv: kv[1]):
        if plain in seasoned:
            row = seasoned[plain]
            if seasoned.get(fine) != {k: row[k] for k in ('of', 'extra')}:
                raise ValueError('fine seasoned dish differs from its recipe: %s' % fine)
            name = 'Fine %s %s' % (SEASONING[row['extra']][0], names[row['of']])
            out.append((local_fid(fine, plugin_masters, plugin_name), 'ThornswoodFoodFineSeasoned' + fine.split(':')[0],
                        name, row['of'], FINE_EFFECT))
            continue
        name = names.get(plain)
        if not name:
            raise SystemExit('STOP. %s has a fine record and no name was found for it. Nothing was written.' % plain)
        # An apostrophe is dropped, not a break: Harvest's End is HarvestsEnd.
        edid = 'ThornswoodFoodFine' + ''.join(w[:1].upper() + w[1:] for w in
                                               ''.join(c if c.isalnum() else ' '
                                                       for c in name.replace("'", '')).split())
        # Two dishes of one name, a salmon steak of the salmon meat and one of
        # the whole salmon, are two records: the later one carries its id too.
        if edid in edids:
            edid += plain.split(':')[0]
        edids.add(edid)
        out.append((local_fid(fine, plugin_masters, plugin_name), edid, 'Fine ' + name, plain, FINE_EFFECT))
    cooked = cooked_dishes()
    if set(cooked) != set(quality['fine']):
        raise ValueError('ordinary and fine Cook outputs must cover the same dishes')
    for plain, ref in cooked.items():
        row = seasoned.get(plain)
        if row:
            look = row['of']
            name = '%s %s' % (SEASONING[row['extra']][0], names[look])
        else:
            look = plain
            name = names[plain]
        fid = local_fid(ref, plugin_masters, plugin_name)
        out.append((fid, 'ThornswoodFoodCooked' + ref.split(':')[0], 'Cook-made ' + name, look, COOKED_EFFECT))
    return out


_LAST = None


def last_plugin_module():
    """scripts/mods/Build-LastPlugin.py, whose reader and copier
    Thornswood-Last.esp is made with, loaded once."""
    global _LAST
    if _LAST is None:
        import importlib.util
        spec = importlib.util.spec_from_file_location(
            'build_last_plugin', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'Build-LastPlugin.py'))
        _LAST = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(_LAST)
    return _LAST


def top_group_records(src, tag):
    """Every record of one top level group of a plugin (the group a record of
    that tag sits in), as Build-LastPlugin.py's entries, without walking the
    plugin's other groups."""
    last = last_plugin_module()
    b, out = src.buf, []
    p, n = src.header_end, len(src.buf)
    while p + 24 <= n:
        size = struct.unpack_from('<I', b, p + 4)[0]
        if b[p:p + 4] != b'GRUP' or size < 24:
            raise SystemExit('STOP. %s has something other than a group at byte %d. Nothing was written.'
                             % (src.name, p))
        if b[p + 8:p + 12] == tag and struct.unpack_from('<i', b, p + 12)[0] == 0:
            q, end = p + 24, p + size
            while q + 24 <= end:
                t = b[q:q + 4]
                rsize = struct.unpack_from('<I', b, q + 4)[0]
                if t == b'GRUP':
                    q += rsize
                    continue
                flags, fid = struct.unpack_from('<II', b, q + 8)
                if t == tag:
                    out.append(last.Entry(t, flags, fid, q, rsize, None, src.index))
                q += 24 + rsize
        p += size
    return out


def external_load_order(data_dir, plugins_txt):
    last = last_plugin_module()
    if not os.path.isfile(plugins_txt):
        raise SystemExit('STOP. there is no plugin list at %s, so the plain dishes cannot be named. '
                         'Give --plugins the load order\'s plugins.txt. Nothing was written.' % plugins_txt)
    order = [n for n in last.own_plugins.load_order(plugins_txt)
             if n.lower() != PLUGIN.lower() and not last.own_plugins.is_own(n)]
    missing = [n for n in order if not os.path.isfile(os.path.join(data_dir, n))]
    if missing:
        raise SystemExit('STOP. %s of the load order in %s %s not in %s. Nothing was written.'
                         % (', '.join(missing), plugins_txt, 'is' if len(missing) == 1 else 'are', data_dir))
    return order


def dish_names(data_dir, plugins_txt, wanted):
    """{plain dish: its name} for every dish in wanted, each the FULL of its
    winning ALCH record in the load order plugins_txt names (the five masters,
    then each plugin switched on), read from data_dir. Thornswood's own
    plugins are left out: this plugin is the one being made, and
    Thornswood-Last.esp is made after it. A localised plugin's FULL is a
    string id, looked up in its .STRINGS. Both are read the way
    scripts/dev/Build-RecipeTable.ps1 reads them (Windows-1252), so a fine
    dish is named as the game names its plain one."""
    last = last_plugin_module()
    order = external_load_order(data_dir, plugins_txt)
    want = {}
    for desc in wanted:
        local, _, owner = desc.partition(':')
        want[(owner.lower(), int(local, 16))] = desc
    win = {}
    for i, name in enumerate(order):
        src = last.Plugin(os.path.join(data_dir, name), name, i)
        for e in top_group_records(src, b'ALCH'):
            desc = want.get(src.gid(e.fid))
            if desc is not None:
                # The record's own bytes, not the plugin: a plugin read whole
                # is let go before the next is read.
                win[desc] = (src.name, src.localised, src.data(e))
    out, tables = {}, {}
    for desc in wanted:
        if desc not in win:
            raise SystemExit('STOP. no plugin of the load order in %s has the dish %s. Nothing was written.'
                             % (plugins_txt, desc))
        name, localised, data = win[desc]
        full = None
        for t, body in last.subrecords(data):
            if t != b'FULL':
                continue
            if localised:
                if len(body) == 4:
                    if name not in tables:
                        tables[name] = last.string_table(data_dir, name, 'strings')
                    full = tables[name].get(struct.unpack_from('<I', body, 0)[0], b'').decode('cp1252')
            elif len(body) > 1:
                full = body[:-1].decode('cp1252')
        if not full:
            raise SystemExit('STOP. %s, the winning record of the dish %s, has no name. Nothing was written.'
                             % (name, desc))
        out[desc] = full
    return out


def dish_look(masters_dir, desc, plugin_masters, problems):
    """The look of a dish, as [(tag, bytes)] in this plugin's numbering, read
    from the plugin that made it. A form id from a file this plugin does not
    master is added to problems, and None comes back."""
    local, _, master = desc.partition(':')
    path = os.path.join(masters_dir, master)
    if not os.path.isfile(path):
        problems.append('%s is not in %s' % (master, masters_dir))
        return None
    buf = open(path, 'rb').read()
    src_masters = masters_of(buf)
    rec = record_in(buf, b'ALCH', (len(src_masters) << 24) | int(local, 16))
    if rec is None:
        problems.append('%s has no ALCH %s' % (master, local))
        return None
    data = rec.data
    if rec.compressed:
        data = zlib.decompress(data[4:])
    names = [m.lower() for m in plugin_masters]
    mapping = [names.index(m.lower()) if m.lower() in names else None for m in src_masters + [master]]
    out = []
    for t, b in subrecords(data):
        if t not in LOOK_FIELDS:
            continue
        b = bytearray(b)
        for o in LOOK_FIELDS[t]:
            v = struct.unpack_from('<I', b, o)[0]
            if not v:
                continue
            idx = v >> 24
            if idx >= len(mapping) or mapping[idx] is None:
                problems.append('%s %s names 0x%08X, from %s, which this plugin does not master'
                                % (desc, t.decode(), v, (src_masters + [master])[idx]
                                   if idx < len(mapping) else 'outside its masters'))
                return None
            struct.pack_into('<I', b, o, (mapping[idx] << 24) | (v & 0xFFFFFF))
        if t == b'ENIT':
            struct.pack_into('<If', b, 8, 0, 0.0)   # no addiction
        out.append((t, bytes(b)))
    got = [t for t, _ in out]
    for t in (b'OBND', b'MODL', b'DATA', b'ENIT'):
        if t not in got:
            problems.append('%s carries no %s' % (desc, t.decode()))
            return None
    return out


def quality_record(fid, edid, name, look, effect):
    """A burnt meal or a fine dish (#2906): the look, this plugin's name and
    keyword, and its one effect."""
    def field(t):
        return [(t2, b) for t2, b in look if t2 == t]
    pairs = ([(b'EDID', zstr(edid))] + field(b'OBND') + [(b'FULL', zstr(name))] +
             keywords((VENDOR_ITEM_FOOD,)) + field(b'MODL') + field(b'MODT') + field(b'YNAM') +
             field(b'ZNAM') + field(b'DATA') + field(b'ENIT') +
             [(b'EFID', struct.pack('<I', effect)), (b'EFIT', struct.pack('<fII', 0.0, 0, 0))])
    return own_record(b'ALCH', fid, pairs)


def quality_records(masters_dir, plugins_txt, plugin_masters, problems):
    """The burnt meal and every fine dish (#2906), in the table's order, each
    wearing its dish's look out of masters_dir and named from the load order
    plugins_txt names. A dish that cannot be made is added to problems and
    left out."""
    feasts = set('%x:%s' % (row[0] & 0xFFFFFF, PLUGIN) for row in FEASTS)
    groups = food_groups()
    seasoned = groups.get('season', {}).get('dishes', {})
    plain = sorted({seasoned.get(d, {}).get('of', d)
                    for d in groups['quality']['fine'] if d not in feasts})
    names = dish_names(masters_dir, plugins_txt, plain)
    out = []
    for fid, edid, name, dish, effect in quality_wanted(plugin_masters, PLUGIN, names):
        # A festival feast's fine record wears the feast's own look (#3152),
        # which is this plugin's and needs no master.
        feast = next((row for row in FEASTS if '%x:%s' % (row[0] & 0xFFFFFF, PLUGIN) == dish), None)
        look = feast_look(*feast[6:]) if feast else dish_look(masters_dir, dish, plugin_masters, problems)
        if look is not None:
            out.append(quality_record(fid, edid, name, look, effect))
    return out


def seasoned_records(masters_dir, plugins_txt, plugin_masters, problems):
    """Own item records and disabled recipe shells. The full-order Last
    compiler supplies their actual ingredients and conditions (#4610).
    Content keeps its five masters; a missing Last patch cannot expose a
    cheap approximation of a recipe whose inputs belong to another mod."""
    groups = food_groups()
    rows = last_plugin_module().seasoned_recipe_rows(groups)
    names = dish_names(masters_dir, plugins_txt, groups['season']['recipes'])
    looks = {dish: dish_look(masters_dir, dish, plugin_masters, problems)
             for dish in groups['season']['recipes']}
    out = []
    for row in rows:
        dish, extra = row['of'], row['extra']
        look = looks[dish]
        if look is None:
            continue
        adjective, effect, _, _ = SEASONING[extra]
        suffix = row['item'].split(':')[0]
        item_id = local_fid(row['item'], plugin_masters, PLUGIN)
        recipe_id = local_fid(row['recipe'], plugin_masters, PLUGIN)
        out.append(quality_record(item_id, 'ThornswoodFoodSeasoned' + suffix,
                                  '%s %s' % (adjective, names[dish]), look, effect))
        out.append(cobj(recipe_id, 'ThornswoodRecipeSeasoned' + suffix,
                        [], item_id, 0, conditions=(NEVER_TRUE,)))
    return out


def seasoned_fids(plugin_masters, plugin_name):
    """The plain seasoned items and their recipes. The fine items are in quality_fids."""
    dishes = food_groups().get('season', {}).get('dishes', {})
    return [local_fid(ref, plugin_masters, plugin_name)
            for item, row in dishes.items() if 'recipe' in row for ref in (item, row['recipe'])]


def feast_look(model, box, weight):
    """A festival feast's look (#3152), as [(tag, bytes)] the way dish_look
    answers one, so its fine record wears the same."""
    return [(b'OBND', bounds(box)), (b'MODL', zstr(model)), (b'DATA', struct.pack('<f', weight)),
            # Worth, no auto calc and a food item, no addiction, the eating sound.
            (b'ENIT', struct.pack('<iIIfI', FEAST_VALUE, 0x3, 0, 0.0, FEAST_EAT))]


def seasonal_records():
    """The festival feasts and brews, their recipes and their two effects
    (#3152)."""
    data = bytearray(TEA_EFFECT_DATA)
    struct.pack_into('<I', data, 0, TEA_EFFECT_FLAGS)
    out = [own_record(b'MGEF', fid, [
        (b'EDID', zstr(edid)), (b'FULL', zstr(name)),
        (b'DATA', bytes(data)), (b'SNDD', b''), (b'DNAM', zstr(words))])
        for fid, edid, name, words in (
            (FEAST_EFFECT, 'ThornswoodFeastEffect', 'Feast', FEAST_EFFECT_WORDS),
            (BREW_EFFECT, 'ThornswoodBrewEffect', 'Festival Brew', BREW_EFFECT_WORDS))]
    for item, recipe, edid, name, bench_kw, inputs, model, box, weight in FEASTS:
        out.append(quality_record(item, edid, name, feast_look(model, box, weight), FEAST_EFFECT))
    for item, recipe, edid, name, inputs in BREWS:
        out.append(own_record(b'ALCH', item, [
            (b'EDID', zstr(edid)), (b'OBND', bounds(TEA_BOUNDS)), (b'FULL', zstr(name))] +
            keywords((VENDOR_ITEM_FOOD,)) + [
            (b'MODL', zstr(TEA_MODEL)), (b'YNAM', struct.pack('<I', TEA_PICK_UP)),
            (b'DATA', struct.pack('<f', TEA_WEIGHT)),
            (b'ENIT', struct.pack('<iIIfI', TEA_VALUE, 0x3, 0, 0.0, TEA_DRINK)),
            (b'EFID', struct.pack('<I', BREW_EFFECT)), (b'EFIT', struct.pack('<fII', 0.0, 0, 0))]))
    for item, recipe, edid, name, bench_kw, inputs, model, box, weight in FEASTS:
        out.append(cobj(recipe, edid.replace('ThornswoodFood', 'ThornswoodRecipe'), list(inputs), item, bench_kw))
    for item, recipe, edid, name, inputs in BREWS:
        out.append(cobj(recipe, edid.replace('ThornswoodFood', 'ThornswoodRecipe'), list(inputs), item,
                        COOKPOT_KEYWORD))
    # Skyrim's own cheese, bread, honey, ale and wine (#4648, THE STAPLES above).
    for recipe, edid, inputs, item, makes, bench_kw in STAPLES:
        out.append(cobj(recipe, edid, list(inputs), item, bench_kw, makes=makes))
    return out


# Clam01 from Skyrim.esm, uncompressed, PFIG present, which the catches are
# made from (#1379). Kept here so this script does not need the master open.
CLAM01 = bytes.fromhex(
    '464c4f52bd00000000000000805f08002f301e002c000b00454449440700436c616d303100'
    '4f424e440c00eeffe8fffeff12001800210046554c4c04001fdc00004d4f444c1200506c61'
    '6e74735c436c616d30312e6e6966004d4f44543c00020000000400000000000000aa2dbb27'
    '64647300f64c4bb969221e8664647300f64c4bb9b807509764647300262c333bd373171f64'
    '647300f64c4bb9504e414d040000000000524e414d0400dc070100464e414d020000005046'
    '4947040003ba0e00534e414d04002605100050465043040064646464')


def clam01():
    return Rec(b'FLOR', 0, 0x85F80, CLAM01[16:24], CLAM01[24:])


def thornswood_records(clam, scrap):
    """Every record this tool writes from its own numbers, in the order it
    writes them. clam is Skyrim's Clam01, which the catches are made from;
    scrap is the five Dwarven scrap overrides (DWARVEN_SCRAP_HIDDEN), copied
    from Skyrim.esm, which stand among them in the recipes' group."""
    out = [
        kywd(KILN_KEYWORD, 'ThornswoodCraftingCharcoalKiln'),
        kywd(ALCHEMY_KEYWORD, 'ThornswoodCraftingAlchemy'),
        kywd(WOODWORKING_KEYWORD, 'ThornswoodCraftingWoodworking'),
        # #10158. Model bases only. The plugin places neither one. Never
        # copy the placed projectile or wake it in a world that has no cells.
        *[own_record(b'STAT', own_id(name), [
            (b'EDID', zstr(name)), (b'OBND', bounds(box)), (b'MODL', zstr(model))])
          for name, box, model in (
              ('ThornswoodRuneFrostMarker', (-81, -83, -1, 81, 83, 42), r'Magic\RuneFrostProjectile01.nif'),
              ('ThornswoodRuneLightningMarker', (-86, -86, -1, 86, 86, 42), r'Magic\RuneLightningProjectile01.nif'))],
        acti(BOARD, 'ThornswoodMessageBoard', BOARD_BOUNDS, 'Message Board', BOARD_MODEL),
        acti(DROP_BOX, 'ThornswoodDropBox', DROP_BOX_BOUNDS, 'Drop Box', DROP_BOX_MODEL),
        own_record(b'FLOR', BEEHIVE, [
            (b'EDID', zstr('ThornswoodFloraBeehive')), (b'OBND', bounds(BEEHIVE_BOUNDS)),
            (b'FULL', zstr('Beehive')), (b'MODL', zstr(BEEHIVE_MODEL)),
            (b'FNAM', struct.pack('<H', 0)), (b'PFIG', struct.pack('<I', HONEYCOMB)),
            (b'SNAM', struct.pack('<I', HONEYCOMB_SOUND)),
            # Every season: the server keeps the hive's clock (farmer.md).
            (b'PFPC', bytes([100, 100, 100, 100]))]),
        bench(KILN, 'ThornswoodCraftingCharcoalKilnMarker', KILN_BOUNDS, 'Charcoal Kiln', KILN_MODEL,
              (FURNITURE_FORCE_3RD, FURNITURE_SPECIAL, IS_SMELTER, KILN_KEYWORD, RACE_TO_SCALE)),
        bench(ALCHEMY_LAB, 'ThornswoodCraftingAlchemyWorkbench', ALCHEMY_BOUNDS, 'Alchemy Lab',
              ALCHEMY_MODEL,
              (FURNITURE_FORCE_3RD, FURNITURE_SPECIAL, IS_ALCHEMY, ALCHEMY_KEYWORD, RACE_TO_SCALE),
              skill=0x10),
        own_record(b'FURN', SALT_QUARRY, [
            (b'EDID', zstr('ThornswoodFurnitureSaltMine')), (b'OBND', bounds(QUARRY_BOUNDS)),
            (b'FULL', zstr('Salt Quarry')), (b'MODL', zstr(QUARRY_MODEL)),
            (b'FNAM', struct.pack('<H', 0)), (b'MNAM', struct.pack('<I', 0)),
            (b'WBDT', bytes([0, 0xFF]))]),
        bench(WOODWORKING_BENCH, 'ThornswoodCraftingWoodworkingWorkbench', WOODWORKING_BOUNDS,
              WOODWORKING_FULL, WOODWORKING_MODEL,
              (FURNITURE_FORCE_3RD, FURNITURE_SPECIAL, RACE_TO_SCALE, IS_BLACKSMITH_WORKBENCH,
               WOODWORKING_KEYWORD), flags=WOODWORKING_FLAGS),
    ]
    for item, recipe, item_id, recipe_id, name, logs, makes in CHARCOAL_GRADES:
        out.append(misc(item, item_id, name, CHARCOAL_MODEL, CHARCOAL_BOUNDS,
                        CHARCOAL_VALUE, CHARCOAL_WEIGHT))
    for item, recipe, item_id, recipe_id, name, logs, makes in CHARCOAL_GRADES:
        out.append(cobj(recipe, recipe_id, [(FIREWOOD, logs)], makes, KILN_KEYWORD))

    def stick(fid, edid, name, value, weight):
        return misc(fid, edid, name, CHARCOAL_MODEL, CHARCOAL_BOUNDS, value, weight)

    out += [
        cobj(RECIPE_PICKAXE, 'ThornswoodRecipeWeaponPickaxe', [(IRON_INGOT, 1), (HANDLE, 1)],
             PICKAXE, FORGE_KEYWORD),
        cobj(RECIPE_AXE, 'ThornswoodRecipeWeaponAxe', [(IRON_INGOT, 1), (HANDLE, 1)],
             WOODCUTTERS_AXE, FORGE_KEYWORD),
        stick(HANDLE, 'ThornswoodMiscToolHandle', 'Tool Handle', HANDLE_VALUE, HANDLE_WEIGHT),
        cobj(RECIPE_HANDLE, 'ThornswoodRecipeToolHandle', [(FIREWOOD, 1)], HANDLE, KILN_KEYWORD),
        cobj(RECIPE_SHOVEL, 'ThornswoodRecipeToolShovel', [(IRON_INGOT, 1), (HANDLE, 1)],
             SHOVEL, FORGE_KEYWORD),
        welcome_book(),
    ] + [
        note(fid, edid, title, passage_words(title, line)) for fid, edid, title, line in PASSAGES
    ] + [
        note(DEED, 'ThornswoodBookDeed', 'Deed', DEED_WORDS),
        key_record(KEY, 'ThornswoodMiscKey', 'Key', KEY_MODEL, KEY_BOUNDS, 0, 0.0),
        misc(MOLD, 'ThornswoodMiscKeyMold', 'Key Mold', MOLD_MODEL, MOLD_BOUNDS, 25, 1.0),
        cobj(RECIPE_MOLD, 'ThornswoodRecipeKeyMold', [(IRON_INGOT, 1)], MOLD, FORGE_KEYWORD),
        # Never listed (#2487): a key is cut by the server, named, at the forge's lock key.
        cobj(RECIPE_KEY, 'ThornswoodRecipeKey', [(IRON_INGOT, 1)], KEY, FORGE_KEYWORD,
             conditions=(NEVER_TRUE,)),
        misc(POLE_CRUDE, 'ThornswoodMiscPoleCrude', 'Crude Fishing Pole', POLE_MODEL, POLE_BOUNDS, 25, 1.0),
        misc(POLE_FINE, 'ThornswoodMiscPoleFine', 'Fine Fishing Pole', POLE_MODEL, POLE_BOUNDS, 80, 1.0),
        misc(POLE_MASTER, 'ThornswoodMiscPoleMaster', 'Master Fishing Pole', POLE_MODEL, POLE_BOUNDS, 200, 1.0),
        misc(FISH_TRAP, 'ThornswoodMiscFishTrap', 'Fish Trap', TRAP_MODEL, TRAP_BOUNDS, 10, 0.5),
        cobj(RECIPE_POLE_CRUDE, 'ThornswoodRecipePoleCrude',
             [(FIREWOOD, 2), (LEATHER_STRIPS, 1), (TUNDRA_COTTON, 2)], POLE_CRUDE, WOODWORKING_KEYWORD),
        cobj(RECIPE_POLE_FINE, 'ThornswoodRecipePoleFine',
             [(FIREWOOD, 2), (LEATHER_STRIPS, 1), (STEEL_INGOT, 1), (TUNDRA_COTTON, 3)],
             POLE_FINE, WOODWORKING_KEYWORD),
        cobj(RECIPE_POLE_MASTER, 'ThornswoodRecipePoleMaster',
             [(FIREWOOD, 3), (LEATHER_STRIPS, 2), (STEEL_INGOT, 1), (REFINED_MOONSTONE, 1)],
             POLE_MASTER, WOODWORKING_KEYWORD),
        cobj(RECIPE_TRAP, 'ThornswoodRecipeFishTrap',
             [(FIREWOOD, 3), (LEATHER_STRIPS, 2), (IRON_INGOT, 1)], FISH_TRAP, WOODWORKING_KEYWORD),
    ] + list(scrap) + [
        # The bench trades' tools (#3162), THE BENCH TRADES' TOOLS above.
        misc(SHEARS, 'ThornswoodMiscToolShears', 'Shears', SHEARS_MODEL, SHEARS_BOUNDS, 3, 0.5),
        misc(ALEMBIC, 'ThornswoodMiscToolAlembic', 'Alembic', ALEMBIC_MODEL, ALEMBIC_BOUNDS, 0, 2.0),
        misc(RUNE_KNIFE, 'ThornswoodMiscToolRuneKnife', 'Rune Knife', RUNE_KNIFE_MODEL, RUNE_KNIFE_BOUNDS, 3, 0.5),
        cobj(RECIPE_HAMMER, 'ThornswoodRecipeToolHammer', [(IRON_INGOT, 1), (HANDLE, 1)], HAMMER, FORGE_KEYWORD),
        cobj(RECIPE_SHEARS, 'ThornswoodRecipeToolShears', [(IRON_INGOT, 1)], SHEARS, FORGE_KEYWORD),
        cobj(RECIPE_ALEMBIC, 'ThornswoodRecipeToolAlembic', [(IRON_INGOT, 2)], ALEMBIC, FORGE_KEYWORD),
        cobj(RECIPE_RUNE_KNIFE, 'ThornswoodRecipeToolRuneKnife', [(IRON_INGOT, 1), (LEATHER_STRIPS, 1)],
             RUNE_KNIFE, FORGE_KEYWORD),
        cobj(RECIPE_LADLE, 'ThornswoodRecipeToolLadle', [(FIREWOOD, 1)], LADLE, WOODWORKING_KEYWORD),
        # Skyrim's own instruments (#4509), THE INSTRUMENTS above.
        cobj(RECIPE_FLUTE, 'ThornswoodRecipeInstrumentFlute', [(FIREWOOD, 1)], FLUTE, WOODWORKING_KEYWORD),
        cobj(RECIPE_LUTE, 'ThornswoodRecipeInstrumentLute', [(FIREWOOD, 2), (LEATHER_STRIPS, 2)],
             LUTE, WOODWORKING_KEYWORD),
        cobj(RECIPE_DRUM, 'ThornswoodRecipeInstrumentDrum', [(FIREWOOD, 2), (LEATHER, 1), (LEATHER_STRIPS, 1)],
             DRUM, WOODWORKING_KEYWORD),
        # Skyrim's own war horn (#7167), THE HORN above.
        cobj(RECIPE_HORN, 'ThornswoodRecipeInstrumentHorn', [(HORKER_TUSK, 1), (LEATHER_STRIPS, 1)],
             HORN, WOODWORKING_KEYWORD),
        # Skyrim's own lockpick (#4646), THE LOCKPICK above.
        cobj(RECIPE_LOCKPICK, 'ThornswoodRecipeLockpick', [(IRON_INGOT, 1)], LOCKPICK, FORGE_KEYWORD,
             makes=LOCKPICKS_MADE),
        # Bone meal and dwarven oil (#4675), BONE MEAL AND DWARVEN OIL above.
        cobj(RECIPE_BONE_MEAL, 'ThornswoodRecipeBoneMeal', [(SABRE_CAT_TOOTH, 1)], BONE_MEAL,
             GRAIN_MILL_KEYWORD, makes=BONE_MEAL_MADE),
        cobj(RECIPE_DWARVEN_OIL, 'ThornswoodRecipeDwarvenOil', [(DWEMER_PLATE_LARGE, 1)], DWARVEN_OIL,
             SMELTER_KEYWORD),
    ]

    def catch(fid, edid, name, produce):
        return clone(clam, fid, edid, sets={b'FULL': zstr(name), b'PFIG': struct.pack('<I', produce)})

    out += [
        catch(CATCH_HISTCARP, 'ThornswoodFishHistcarp', 'Histcarp', HISTCARP),
        catch(CATCH_RIVER_BETTY, 'ThornswoodFishRiverBetty', 'River Betty', RIVER_BETTY),
        catch(CATCH_SCALES, 'ThornswoodFishSlaughterfishScales', 'Slaughterfish Scales',
              SLAUGHTERFISH_SCALES),
        catch(CATCH_PERCH, 'ThornswoodFishSilversidePerch', 'Silverside Perch', SILVERSIDE_PERCH),
        catch(CATCH_SPADETAIL, 'ThornswoodFishCyrodilicSpadetail', 'Cyrodilic Spadetail',
              CYRODILIC_SPADETAIL),
        catch(CATCH_LONGFIN, 'ThornswoodFishAbeceanLongfin', 'Abecean Longfin', ABECEAN_LONGFIN),
        stick(WEAPON_KIT, 'ThornswoodMiscWeaponKit', 'Weapon Kit', METAL_KIT_VALUE, METAL_KIT_WEIGHT),
        stick(ARMOR_KIT, 'ThornswoodMiscArmorKit', 'Armor Kit', METAL_KIT_VALUE, METAL_KIT_WEIGHT),
        stick(SEWING_KIT, 'ThornswoodMiscSewingKit', 'Sewing Kit', SEWING_KIT_VALUE, SEWING_KIT_WEIGHT),
        cobj(RECIPE_WEAPON_KIT, 'ThornswoodRecipeWeaponKit', [(IRON_INGOT, 1), (LEATHER_STRIPS, 1)],
             WEAPON_KIT, FORGE_KEYWORD),
        cobj(RECIPE_ARMOR_KIT, 'ThornswoodRecipeArmorKit', [(IRON_INGOT, 1), (LEATHER, 1)],
             ARMOR_KIT, FORGE_KEYWORD),
        cobj(RECIPE_SEWING_KIT, 'ThornswoodRecipeSewingKit', [(TUNDRA_COTTON, 1), (LEATHER_STRIPS, 1)],
             SEWING_KIT, TANNING_KEYWORD),
        stick(BANDAGE, 'ThornswoodMiscBandage', 'Bandage', BANDAGE_VALUE, BANDAGE_WEIGHT),
        stick(SPLINT, 'ThornswoodMiscSplint', 'Splint', SPLINT_VALUE, SPLINT_WEIGHT),
        stick(POULTICE, 'ThornswoodMiscPoultice', 'Poultice', POULTICE_VALUE, POULTICE_WEIGHT),
        stick(REMEDY, 'ThornswoodMiscRemedy', "Physicker's Remedy", REMEDY_VALUE, REMEDY_WEIGHT),
        cobj(RECIPE_BANDAGE, 'ThornswoodRecipeBandage', [(TUNDRA_COTTON, 1)], BANDAGE, LOOM_KEYWORD),
        cobj(RECIPE_LINEN_WRAP, 'ThornswoodRecipeLinenWrap', [(TUNDRA_COTTON, 1)], LINEN_WRAP, LOOM_KEYWORD),
        cobj(RECIPE_SPLINT, 'ThornswoodRecipeSplint', [(FIREWOOD, 1), (LEATHER_STRIPS, 1)],
             SPLINT, KILN_KEYWORD),
        cobj(RECIPE_POULTICE, 'ThornswoodRecipePoultice', [(TUNDRA_COTTON, 1), (GARLIC, 1)],
             POULTICE, ALCHEMY_KEYWORD),
        cobj(RECIPE_REMEDY, 'ThornswoodRecipeRemedy', [(MUDCRAB_CHITIN, 1), (BLUE_MOUNTAIN_FLOWER, 1)],
             REMEDY, ALCHEMY_KEYWORD),
        cobj(RECIPE_EMPTY_BOTTLE, 'ThornswoodRecipeEmptyBottleFromMilk', [(MILK_JUG, 1)],
             EMPTY_WINE_BOTTLE, COOKPOT_KEYWORD),
    ] + [
        cobj(fid, edid, [(globals()[name], 1) for name in inputs], potion, ALCHEMY_KEYWORD)
        for fid, edid, potion, inputs in POTION_RECIPES
    ] + [
        key_record(MASTER_KEY, 'ThornswoodMiscMasterKey', 'Master Key', KEY_MODEL, KEY_BOUNDS, 0, 0.0),
    ]
    # Tea, its recipes and the screen looks (#1382, #3153).
    out += needs_records()
    out += quest_records()
    # The writing desk and the spell tomes (#4672).
    out += writing_desk_records()
    out += paper_and_ink_records()
    # And the shells of a mod's tomes, which Last fills (#9612).
    out += mod_tome_shells()
    # The Dwemer wreckage a Miner breaks scrap off (#8415).
    out.append(dwemer_wreckage_record())
    return out


# The register of the salvaged records (#2553), written by
# scripts\mods\List-SalvagedRecords.py.
SALVAGED_REGISTER = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content-salvaged.json')


def body_hash(data):
    """A record's subrecords without its editor id, hashed the way
    List-SalvagedRecords.py hashes every salvaged version."""
    import hashlib
    rest = b''.join(t + struct.pack('<I', len(b)) + b for t, b in subrecords(data) if t != b'EDID')
    return hashlib.sha256(rest).hexdigest()


def local_fid(desc, plugin_masters, plugin_name):
    """A descriptor (object id:plugin) as this plugin writes the form id."""
    obj, owner = desc.split(':', 1)
    names = [m.lower() for m in plugin_masters]
    if owner.lower() == plugin_name.lower():
        return (len(names) << 24) | int(obj, 16)
    return (names.index(owner.lower()) << 24) | int(obj, 16)


def orphan_groups(kids, prev=None):
    """Children groups (a cell's, a world's) whose own record is not just
    before them. There should be none."""
    bad = []
    for k in kids:
        if isinstance(k, Grup):
            gt = struct.unpack_from('<i', k.label, 4)[0]
            label = struct.unpack_from('<I', k.label, 0)[0]
            if gt in (1, 6):
                want = b'WRLD' if gt == 1 else b'CELL'
                if not (isinstance(prev, Rec) and prev.tag == want and prev.fid == label):
                    bad.append(label)
            bad += orphan_groups(k.kids)
        prev = k
    return bad


# A worldspace's persistent cell, where put_cell puts it: first among the
# worldspace's children, before its blocks.
PERSISTENT_CELL = 'persistent'


def bethesdas_world_records(masters_dir, plugin_masters, wanted, persistent=False):
    """{(tag, fid): data} for the CELL and WRLD records in wanted, each the
    winning master's own record, every form id in this plugin's numbering and
    every localised name written in plain. Read with Build-LastPlugin.py's
    reader and copier, the ones Thornswood-Last.esp is made with. None when
    the masters are not in masters_dir. persistent: a worldspace's persistent
    cell may be among them, placed as PERSISTENT_CELL (a thing a dungeon tier
    takes out of the world, #8854); the stations never stand in one."""
    paths = [os.path.join(masters_dir, m) for m in plugin_masters]
    if not all(os.path.isfile(p) for p in paths):
        return None
    last = last_plugin_module()
    names = [m.lower() for m in plugin_masters]
    want = {(t, (names[f >> 24], f & 0xFFFFFF)) for t, f in wanted}
    win = {}
    plugins = []
    for i, (m, p) in enumerate(zip(plugin_masters, paths)):
        src = last.Plugin(p, m, i)
        plugins.append(src)
        for e in src.walk({b'CELL', b'WRLD'}):
            key = (e.tag, src.gid(e.fid))
            if key in want:
                win[key] = (src, e)
    tables = {}

    def strings(src, kind):
        if (src.name, kind) not in tables:
            tables[(src.name, kind)] = last.string_table(masters_dir, src.name, kind)
        return tables[(src.name, kind)]

    rn = last.Renumber()
    rn.masters = names
    out = {}
    for t, f in wanted:
        key = (t, (names[f >> 24], f & 0xFFFFFF))
        if key not in win:
            raise SystemExit('STOP. no master of this plugin has %s 0x%08X. Nothing was written.'
                             % (t.decode(), f))
        src, e = win[key]
        what = '%s %s 0x%08X' % (src.name, t.decode(), e.fid)
        # Where an interior or exterior cell sits among the groups: its block
        # and sub-block labels, the master's own, which are the same in every
        # file because they come from the cell's grid or its object id.
        ctx = None
        if t == b'CELL':
            world, block, sub, is_persistent = e.ctx
            if is_persistent and persistent and world is not None:
                ctx = PERSISTENT_CELL
            elif is_persistent or block is None or sub is None:
                raise SystemExit('STOP. %s is a worldspace\'s persistent cell, which this does not place in. '
                                 'Nothing was written.' % what)
            else:
                ctx = (block, sub, world is not None)
        out[(t, f)] = (e.flags & ~COMPRESSED,
                       last.pack_subrecords(last.copy_record(src, e, rn, strings, what)), src.name, ctx)
    return out


# THE STATIONS' PLACEMENTS (#2553). Patrick, 16 October 2026, A on #2553:
# Thornswood measures its own spots for its kilns, salt quarries, beehives and
# alchemy labs, the way the woodworking benches were placed, and this plugin
# places them. scripts\dev\Build-StationSites.py measures them over the load
# order into game\data\station-sites.json; each placement is written from that
# table and nothing else: its base, its point and its turn about the upright.
STATION_SITES = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                              'game', 'data', 'station-sites.json'))
STATION_NAMES = {KILN: 'charcoal kilns', SALT_QUARRY: 'salt quarries', BEEHIVE: 'beehives',
                 ALCHEMY_LAB: 'alchemy labs', WELL_BUCKET: 'well buckets', RIVER_BUCKET: 'water buckets',
                 STUDY_DESK: 'study desks', INN_COOKPOT: 'inn cooking pots', WRITING_DESK: 'writing desks',
                 HAGRAVEN_ALTAR: 'hagraven altars'}


# THE TOPICS: a file each in scripts\mods\content_records, whose README says
# what one has. They are read in the order of their names, so the same files
# make the same plugin.
CONTENT_RECORDS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content_records')
_TOPICS = None


def topics():
    """{file name without .py: the file, loaded}, in the names' order."""
    global _TOPICS
    if _TOPICS is None:
        import importlib.util
        _TOPICS = {}
        for name in sorted(os.listdir(CONTENT_RECORDS)):
            if name.endswith('.py'):
                spec = importlib.util.spec_from_file_location('content_records_' + name[:-3],
                                                              os.path.join(CONTENT_RECORDS, name))
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                _TOPICS[name[:-3]] = module
    return _TOPICS


def helpers():
    """This file, as a topic's functions are given it: c.misc, c.cobj, ..."""
    import types
    return types.SimpleNamespace(**globals())


def topic_records():
    """The records of every topic, made from its own numbers."""
    return [r for t in topics().values() if hasattr(t, 'records') for r in t.records(helpers())]


def topic_master_records(masters_dir, plugin_masters):
    """The records of every topic that copies them from the game's masters."""
    return [r for t in topics().values() if hasattr(t, 'master_records')
            for r in t.master_records(helpers(), masters_dir, plugin_masters)]


for _topic in topics().values():
    STATION_NAMES.update({own_id(edid): words for edid, words in getattr(_topic, 'STATIONS', {}).items()})
STATION_BASES = set(STATION_NAMES)
QUEST_CONTENT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                             'game', 'data', 'quest-content.json'))


def quest_content(path=QUEST_CONTENT):
    """The dedicated quest objects, not copies of vanilla quest/skill records."""
    doc = json.load(open(path, encoding='utf-8'))
    keys = ['satchel', 'ledger', 'signet', 'locket', 'case', 'dispatch', 'seal']
    sites = ['longfin%d' % n for n in range(1, 9)] + ['ledger']
    def vector(value):
        return (isinstance(value, list) and len(value) == 3 and
                all(isinstance(n, (float, int)) and not isinstance(n, bool) and math.isfinite(n) for n in value))
    if (doc.get('version') != 1 or not isinstance(doc.get('items'), list) or
            [r.get('key') for r in doc['items']] != keys or list(doc.get('sites', {})) != sites):
        raise ValueError('Invalid dedicated quest content catalogue')
    if doc.get('seaWater') != {'world': '3c:Skyrim.esm', 'height': -14000, 'depth': 32}:
        raise ValueError('Invalid measured sea water level')
    for i, row in enumerate(doc['items']):
        if (row.get('ref') != '%x:Thornswood-Content.esp' % (0x17000 + i) or row.get('weight') != 0 or
                row.get('edid') != 'ThornswoodQuest' + keys[i].title() or not row.get('name') or
                not isinstance(row.get('model'), str) or not row['model'].lower().endswith('.nif') or
                len(row.get('bounds', [])) != 6 or
                any(not isinstance(n, int) or isinstance(n, bool) or not -32768 <= n <= 32767 for n in row['bounds'])):
            raise ValueError('Invalid dedicated quest item: ' + keys[i])
    for i, key in enumerate(sites):
        row = doc['sites'][key]
        ledger = key == 'ledger'
        if (row.get('ref') != '%x:Thornswood-Content.esp' % (0x17200 + i) or
                row.get('base') != ('17100:Thornswood-Content.esp' if ledger else '154a5:Thornswood-Content.esp') or
                row.get('interior') is not ledger or row.get('angle') != 0 or
                not vector(row.get('pos')) or not vector(row.get('anchorPosition')) or
                not isinstance(row.get('anchor'), str) or not row['anchor'].endswith(':Skyrim.esm') or
                not isinstance(row.get('cell'), str) or not row['cell'].endswith(':Skyrim.esm') or
                row.get('space') != (row['cell'] if ledger else '3c:Skyrim.esm')):
            raise ValueError('Invalid dedicated quest placement: ' + key)
        expected = list(row['anchorPosition'])
        expected[2 if ledger else 0] += 12 if ledger else 48
        if not ledger:
            expected[2] = doc['seaWater']['height'] - doc['seaWater']['depth']
        if row['pos'] != expected or ledger and row['cell'] != '133c9:Skyrim.esm':
            raise ValueError('Quest placement differs from its measured anchor: ' + key)
    return doc


def quest_records():
    doc = quest_content()
    records = [misc(0x5017000 + i, row['edid'], row['name'], row['model'], row['bounds'], 0, 0.0, kws=())
               for i, row in enumerate(doc['items'])]
    ledger = doc['items'][1]
    records.append(acti(0x5017100, 'ThornswoodQuestLedgerSource', ledger['bounds'], 'Guild Ledger', ledger['model']))
    return records


# #9643. The exterior arrival at the Abandoned Warehouse, measured from
# 5cb0:The Great City of Solitude.esp. Its grid is (-15, 24), but map
# markers live in Tamriel's persistent cell, like the exterior door.
EMBASSY_MARKER = 'ThornswoodImperialEmbassyMapMarker'
TAMRIEL_PERSISTENT = 0xD74


def embassy_marker():
    ref = own_record(b'REFR', own_id(EMBASSY_MARKER), [
        (b'EDID', zstr(EMBASSY_MARKER)), (b'NAME', struct.pack('<I', 0x10)),
        (b'XMRK', b''), (b'FNAM', bytes([1])),  # visible, no fast travel
        (b'FULL', zstr('Imperial Embassy')), (b'TNAM', bytes([2, 0])),  # town
        (b'DATA', struct.pack('<6f', -60633.6367, 101518.7344, -13609.4014,
                              0.0, 0.0, math.radians(66.63)))])
    ref.flags = 0x400
    return ref


# The public ferry in Solitude (fb18:CFTO.esp) and the Northern Maiden
# in Raven Rock (2582c:Dragonborn.esm). Their piers are in grids (-16, 23)
# and (7, 8), but the pins belong to their worlds' persistent cells. The
# other end of the crossing already has a Windhelm Docks record (#4796).
# Each row names the marker, its label, its parent world and cell, and the
# passenger stop measured in the collection. Use this plugin's master slots.
PORTS = (
    ('ThornswoodSolitudeDocksMapMarker', 'Solitude Docks', 0x3C, TAMRIEL_PERSISTENT,
     (-63395.92578125, 94449.75, -13886.0)),
    ('ThornswoodNorthernMaidenMapMarker', 'Northern Maiden', 0x04000800, 0x040142EC,
     (28928.716796875, 33144.16015625, 309.851806640625)),
)


def port_markers():
    for edid, label, world, cell, pos in PORTS:
        ref = own_record(b'REFR', own_id(edid), [
            (b'EDID', zstr(edid)), (b'NAME', struct.pack('<I', 0x10)),
            (b'XMRK', b''), (b'FNAM', bytes([1])),  # visible, no fast travel
            (b'FULL', zstr(label)), (b'TNAM', bytes([9, 0])),  # docks
            (b'DATA', struct.pack('<6f', *pos, 0.0, 0.0, 0.0))])
        ref.flags = 0x400
        yield ref, cell, world


def placement(fid, base, pos, angle, edid=None):
    """A placed station: its base and where it stands, turned angle degrees."""
    x, y, z = pos
    return own_record(b'REFR', fid, ([(b'EDID', zstr(edid))] if edid else []) + [(b'NAME', struct.pack('<I', base)),
                                     (b'DATA', struct.pack('<6f', x, y, z, 0.0, 0.0, math.radians(angle)))])


VILLAGE_DRIVERS = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                                'game', 'data', 'village-drivers.json'))
QUEST_GIVERS = os.path.join(os.path.dirname(VILLAGE_DRIVERS), 'quest-givers.json')
CAMPS = os.path.join(os.path.dirname(VILLAGE_DRIVERS), 'dungeon-camps.json')


def camp_chests(path=CAMPS):
    """{name: its row} for the end chest an outdoor camp is given where Skyrim
    put none (#9587): the camp's `made` in dungeon-camps.json, by the id its own
    chests name it by, so the server's end chest and this plugin's are one."""
    out = {}
    with open(path, encoding='utf-8') as f:
        for camp in json.load(f)['camps']:
            if 'made' not in camp:
                continue
            name = 'camp chest ' + camp['id']
            ref = '%x:%s' % (own_id(name) & 0xFFFFFF, PLUGIN)
            if camp['chests'].get(ref) != 'end':
                raise ValueError('%s is %s, which is not the end chest %s names' % (name, ref, camp['name']))
            out[name] = dict(camp['made'], ref=ref, world='3c:Skyrim.esm')
    return out


# A closed common passenger cabin per ferry line. All geometry uses Skyrim
# ship pieces, with an explicit regular floor and enclosing walls independent
# of the original dock and its claimable properties.
FERRY_LINES = ('coast', 'honrich', 'ilinalta', 'solstheim', 'maiden')


def ferry_cabins(plugin_masters):
    own = len(plugin_masters) << 24
    cells, refs = [], {}
    for i, line in enumerate(FERRY_LINES):
        cell = own | (0x29000 + i)
        # Interior passenger space.
        record = own_record(b'CELL', cell, [
            (b'EDID', zstr('ThornswoodFerryCabin' + line.title())),
            (b'FULL', zstr('Ferry passenger cabin')),
            (b'DATA', struct.pack('<H', 1)),
            # Warm ambient lighting, measured from the master ship interior.
            (b'XCLL', bytes.fromhex('363540003f474900515768000000000000c028450000000000000000000000000000fa44cdcc4c3f3b35430030353d00363740003632400019191d0052506300000000000000803f4e585700cdcc4c3f0000fa4300409c4500000000')),
        ])
        cells.append(record)
        # The measured modular floor is 256 by 256, top surface at z=0.
        # Walls are 256 units long and high, with no doors or containers.
        pieces = [(0x985a2, (x, y, 0), 0) for x in (-128, 128) for y in (-256, 0, 256)]
        pieces += [(0x985a2, (x, y, 256), 0) for x in (-128, 128) for y in (-256, 0, 256)]
        pieces += [(0x98594, (x, y, 0), 0) for x in (-256, 256) for y in (-256, 0, 256)]
        pieces += [(0x98594, (x, y, 0), 90) for x in (-128, 128) for y in (-384, 384)]
        pieces += [(0x88237, (0, y, 196), 0) for y in (-220, 220)]
        for j, (base, pos, angle) in enumerate(pieces):
            fid = own | (0x29100 + i * 0x20 + j)
            refs[fid] = (placement(fid, base, pos, angle, 'ThornswoodFerryCabinPart' + str(i) + '_' + str(j)), cell)
    return cells, refs


# THE CREATION CELLAR (Patrick, 20 Dec 2026, when Skyrim Unbound left the
# collection): "a copy of the Inn rooms that are under the Inns", with a door
# for each starting hold. Only the Frozen Hearth in Winterhold has a room under
# it in Skyrim.esm, its cellar, and Patrick picked that one, the whole of it
# copied, kept apart from the world, with nothing but the doors to use (the
# gamemode refuses every other press). game\data\creation-cellar.json says
# what is copied and what changes; game\data\chargen.json says where the
# doors stand and where a new character is put. Each door is a door record of
# the cellar's own farmhouse door, named for its hold, with no teleport.
CREATION_CELLAR = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                                'game', 'data', 'creation-cellar.json'))
CHARGEN = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                        'game', 'data', 'chargen.json'))
# What a copied placement keeps: its base, size, light and where it stands.
# Dawnguard.esm adds two placements here, a vampire coffin that starts
# disabled and the trigger that wakes it, and neither is copied.
# Ownership, locks, teleports, enable parents, links, scripts and the
# location's reference types are the real cellar's and stay with it.
CELLAR_REF_KEEPS = (b'NAME', b'XRDS', b'XEMI', b'XLIG', b'XSCL', b'DATA')
# What the cell keeps: its flags, its light, water, image space, music and
# sound. Its location and owner are Winterhold's.
CELLAR_CELL_KEEPS = (b'DATA', b'XCLL', b'LTMP', b'XCLW', b'XCIM', b'XCMO', b'XCAS')
# The markers that only mean something to the real cellar's quests.
CELLAR_MARKERS = {('skyrim.esm', 0x3B), ('skyrim.esm', 0x34)}   # XMarker, XMarkerHeading
INITIALLY_DISABLED, DELETED_FLAG = 0x800, 0x20


def creation_cellar_plan(cellar_path=CREATION_CELLAR, chargen_path=CHARGEN):
    """The cellar table and the nine doors, checked against each other."""
    with open(cellar_path, encoding='utf-8') as f:
        doc = json.load(f)
    with open(chargen_path, encoding='utf-8') as f:
        chargen = json.load(f)
    towns = {row['key']: row for row in chargen['towns'].values() if row.get('start')}
    doors = chargen.get('hallDoors', {})
    hall = chargen.get('hall', {})
    if doc.get('version') != 1 or set(doors) != set(towns) or len(towns) != 9:
        raise ValueError('The creation cellar needs one door per starting hold')
    if hall.get('desc') != doc['cell']:
        raise ValueError('chargen.json puts new characters somewhere other than the creation cellar')
    for town, door in doors.items():
        if (not door['base'].endswith(':' + PLUGIN) or not door['ref'].endswith(':' + PLUGIN) or
                len(door['pos']) != 3 or not all(math.isfinite(n) for n in door['pos'] + [door['yaw']])):
            raise ValueError('Invalid creation cellar door: ' + town)
    return doc, doors, towns


def creation_cellar(masters_dir, plugin_masters, policy=None):
    """(the cell, {placement fid: (placement, cell)}, [door records]): the
    Frozen Hearth's cellar as the winning master has it, every placement in
    it but those the table leaves, the markers and what the last plugin keeps
    out of the world, changed as the table says, and the nine hold doors.

    What the last plugin keeps out of the world (an item, a coin purse or a
    body on the floor, #3077) it refuses in a Thornswood plugin of its own,
    and stops the content build: copied here, the cellar's 46 floor items
    did that (#9614, measured 21 Dec 2026: 2a134, the copy of a coin purse,
    5d200). So the cellar leaves out what dungeon_copies.kept_off names, by
    the last plugin's own rules read from the masters, as the tier copies do
    (#9651). policy is the last plugin's, read from its file when not given."""
    import dungeon_copies
    doc, doors, towns = creation_cellar_plan()
    last = last_plugin_module()
    if policy is None:
        with open(last.POLICY, encoding='utf-8') as f:
            policy = json.load(f)
    names = [m.lower() for m in plugin_masters]
    if names[0] != 'skyrim.esm':
        raise ValueError('The creation cellar is copied in Skyrim.esm\'s numbering')
    own = len(plugin_masters) << 24

    def gid(desc):
        obj, owner = desc.split(':', 1)
        return (owner.lower(), int(obj, 16))

    def fid_of(g):
        return own | g[1] if g[0] == PLUGIN.lower() else (names.index(g[0]) << 24) | g[1]

    source = gid(doc['source'])
    model = gid(doc['doorModel'])
    leave = {gid(r['ref']) for r in doc.get('leave', [])}
    swap = {gid(r['ref']): gid(r['base']) for r in doc.get('swap', [])}
    move = {gid(r['ref']): r for r in doc.get('move', [])}
    cell_rec, door_model, placed = None, None, {}
    for i, m in enumerate(plugin_masters):
        src = last.Plugin(os.path.join(masters_dir, m), m, i)
        for e in src.walk({b'CELL', b'REFR', b'DOOR'}):
            g = src.gid(e.fid)
            if e.tag == b'CELL' and g == source:
                cell_rec = (src, e)
            elif e.tag == b'DOOR' and g == model:
                door_model = (src, e)
            elif e.tag == b'REFR' and e.ctx and e.ctx[1] is not None and src.gid(e.ctx[1]) == source:
                placed[g] = (src, e)
    if cell_rec is None or door_model is None:
        raise ValueError('The masters have no Frozen Hearth cellar or no farmhouse door')
    src, e = cell_rec
    fields = dict(last.subrecords(src.data(e)))
    if fields.get(b'EDID', b'').rstrip(b'\0').decode('ascii') != doc['sourceEditorId']:
        raise ValueError('%s is not %s any more' % (doc['source'], doc['sourceEditorId']))
    cell_fid = local_fid(doc['cell'], plugin_masters, PLUGIN)
    cell = own_record(b'CELL', cell_fid, [(b'EDID', zstr(doc['editorId'])), (b'FULL', zstr(doc['name']))] +
                      [(t, fields[t]) for t in CELLAR_CELL_KEEPS if t in fields])
    if set(leave) - set(placed) or set(swap) - set(placed) or set(move) - set(placed):
        raise ValueError('The creation cellar table names a placement the cellar does not have')
    off = dungeon_copies.kept_off(last, dungeon_copies.Walked(last, masters_dir, plugin_masters), policy)
    kept_out = {g for g in placed if fid_of(g) in off}
    named = sorted((set(swap) | set(move)) & kept_out)
    if named:
        raise ValueError('The creation cellar table changes %s, which the last plugin keeps out of the world (%s), '
                         'so the cellar leaves it out' % (', '.join('%x:%s' % (g[1], g[0]) for g in named),
                                                          off[fid_of(named[0])][1]))

    def renumbered(src, value):
        # A form id in its own master's numbering, as this plugin numbers it.
        return struct.pack('<I', fid_of(src.gid(struct.unpack('<I', value)[0])))

    refs = {}
    next_ref = local_fid(doc['refs'], plugin_masters, PLUGIN)
    for g in sorted(placed):
        src, e = placed[g]
        pairs = last.subrecords(src.data(e))
        base = src.gid(struct.unpack('<I', dict(pairs)[b'NAME'])[0])
        # A trigger box (a primitive, XPRM) is a quest's, as the markers are:
        # Dawnguard's in this cellar wakes the vampire coffin it adds there.
        if (g in leave or g in kept_out or base in CELLAR_MARKERS or e.flags & (INITIALLY_DISABLED | DELETED_FLAG) or
                any(t == b'XPRM' for t, _ in pairs)):
            continue
        out = []
        for t, v in pairs:
            if t not in CELLAR_REF_KEEPS:
                continue
            if t == b'NAME':
                v = struct.pack('<I', fid_of(swap.get(g, base)))
            elif t == b'XEMI':
                v = renumbered(src, v)
            elif t == b'DATA' and g in move:
                # Moved and turned, keeping any tilt it had (a sack lying
                # across a crate).
                row = move[g]
                rx, ry = struct.unpack('<6f', v)[3:5]
                v = struct.pack('<6f', *row['pos'], rx, ry, math.radians(row['angle']))
            out.append((t, v))
        fid = next_ref
        next_ref += 1
        refs[fid] = (own_record(b'REFR', fid, out), cell_fid)
    for i, row in enumerate(doc.get('add', [])):
        fid = next_ref
        next_ref += 1
        refs[fid] = (placement(fid, fid_of(gid(row['base'])), row['pos'], row['angle']), cell_fid)
    if next_ref > local_fid(doc['refsEnd'], plugin_masters, PLUGIN):
        raise ValueError('The creation cellar has more placements than its form ids')
    src, e = door_model
    model_fields = dict(last.subrecords(src.data(e)))
    if b'OBND' not in model_fields or b'MODL' not in model_fields:
        raise ValueError('The farmhouse door has no bounds or no model')
    door_records = []
    for town in sorted(doors):
        door = doors[town]
        base = local_fid(door['base'], plugin_masters, PLUGIN)
        ref = local_fid(door['ref'], plugin_masters, PLUGIN)
        pairs = [(b'EDID', zstr('ThornswoodCreationDoor' + town.title())), (b'OBND', model_fields[b'OBND']),
                 (b'FULL', zstr(towns[town]['hold']))]
        for t in (b'MODL', b'MODT', b'SNAM', b'ANAM', b'FNAM'):
            if t in model_fields:
                pairs.append((t, renumbered(src, model_fields[t]) if t in (b'SNAM', b'ANAM') else model_fields[t]))
        door_records.append(own_record(b'DOOR', base, pairs))
        refs[ref] = (placement(ref, base, door['pos'], door['yaw']), cell_fid)
    return cell, refs, door_records


def village_drivers():
    doc = json.load(open(VILLAGE_DRIVERS, encoding='utf-8'))
    rows = doc['drivers']
    if doc.get('version') != 1 or len(rows) != 19 or len({r['key'] for r in rows}) != len(rows):
        raise ValueError('Village driver catalogue needs all 19 distinct stops')
    for i, row in enumerate(rows):
        if (row['ref'] != '%x:Thornswood-Content.esp' % (0x28000 + i) or row['world'] != '3c:Skyrim.esm' or
                not row['cell'].endswith(':Skyrim.esm') or not row['marker'].endswith(':CFTO.esp') or
                not row['base'].endswith((':Skyrim.esm', ':Dragonborn.esm')) or
                len(row['pos']) != 3 or not all(math.isfinite(x) for x in row['pos']) or not math.isfinite(row['angle'])):
            raise ValueError('Invalid authored village driver: ' + row['key'])
    if len({r['base'] for r in rows}) != len(rows):
        raise ValueError('Village drivers must have distinct NPC bases')
    return rows


def quest_givers():
    """The people of game/data/quest-givers.json (#9578): who stands somewhere to
    give a quest and trades nothing."""
    with open(QUEST_GIVERS, encoding='utf-8') as f:
        rows = json.load(f)['givers']
    import dungeon_copies
    people = dungeon_copies.load_people()['people']
    for key, row in rows.items():
        if (row['person'] not in people or people[row['person']]['name'] != row['name'] or
                own_id(key) != local_fid(row['ref'], PLUGIN_MASTERS, PLUGIN) or
                own_id(row['person']) != local_fid(row['base'], PLUGIN_MASTERS, PLUGIN) or
                len(row['pos']) != 3 or not all(math.isfinite(x) for x in row['pos']) or not math.isfinite(row['angle'])):
            raise ValueError('Invalid quest giver: ' + key)
    return rows


def tier_copies_end():
    """The first object id past the dungeon tier copies (dungeon_copies.plan)."""
    import dungeon_copies
    return dungeon_copies.end(dungeon_copies.load())


def claimed_ids():
    """[(form id, name)] for everything this plugin gives a form id of its own
    but the dungeon tier copies, from the sources alone: no game is read, so a
    pull request's build and the merge queue's can ask it. The name is the
    editor id, or for what has none in the sources, its table and its key.
    content_ids.problems() says what is wrong with them."""
    def fid(desc):
        return local_fid(desc, PLUGIN_MASTERS, PLUGIN)

    out = [(own_id(EMBASSY_MARKER), EMBASSY_MARKER)]
    out += [(own_id(edid), edid) for edid, *_ in PORTS]
    for r in thornswood_records(clam01(), []) + seasonal_records() + topic_records():
        if r.fid >> 24 == len(PLUGIN_MASTERS):
            if not r.editor_id().startswith('Thornswood'):
                raise SystemExit('STOP. %s 0x%07X is %r. An editor id of Thornswood\'s starts with Thornswood. '
                                 'Nothing was written.' % (r.tag.decode(), r.fid, r.editor_id()))
            out.append((r.fid, r.editor_id()))
    for t in topics().values():
        out += [(own_id(edid), edid) for edid in getattr(t, 'MASTER_RECORDS', ())]
    out += [(RIVER_WATER, RIVER_WATER_EDID), (RIVER_WATER_EFFECT, 'ThornswoodRiverWaterEffect'),
            (CLEAN_WATER, CLEAN_WATER_EDID), (CLEAN_WATER_EFFECT, 'ThornswoodCleanWaterEffect')]
    quality = quality_table()
    out.append((fid(quality['burnt']), BURNT_MEAL_EDID))
    out += [(fid(ref), 'fine ' + dish) for dish, ref in quality['fine'].items()]
    out += [(fid(ref), 'cooked ' + dish) for dish, ref in cooked_dishes().items()]
    for item, row in food_groups()['season']['dishes'].items():
        if 'recipe' in row:
            out.append((fid(item), 'seasoned %s with %s' % (row['of'], row['extra'])))
            out.append((fid(row['recipe']), 'recipe seasoned %s with %s' % (row['of'], row['extra'])))
    with open(STATION_SITES, encoding='utf-8') as f:
        sites = json.load(f)['sites']
    out += [(fid(row['ref']), 'site ' + name) for name, row in sites.items() if row.get('standBy') != 'server']
    out += [(fid(row['ref']), 'quest site ' + name) for name, row in quest_content()['sites'].items()]
    out += [(fid(row['ref']), 'driver ' + row['key']) for row in village_drivers()]
    out += [(fid(row['ref']), key) for key, row in quest_givers().items()]
    import dungeon_copies
    out += dungeon_copies.added_claims()
    import own_rooms
    out += own_rooms.claims()
    out += [(fid(row['ref']), key) for key, row in camp_chests().items()]
    cells, refs = ferry_cabins(PLUGIN_MASTERS)
    out += [(r.fid, r.editor_id()) for r in cells]
    out += [(ref.fid, ref.editor_id()) for ref, _ in refs.values()]
    doc, doors, _ = creation_cellar_plan()
    out.append((fid(doc['cell']), 'ThornswoodCreationCellar'))
    out += [(n, 'creation cellar placements') for n in range(fid(doc['refs']), fid(doc['refsEnd']))]
    for town, door in doors.items():
        out.append((fid(door['base']), 'ThornswoodCreationDoor' + town.title()))
        out.append((fid(door['ref']), 'creation cellar door ' + town))
    return out


def group_type(g):
    return struct.unpack_from('<i', g.label, 4)[0]


def group_id(g):
    return struct.unpack_from('<I', g.label, 0)[0]


def placements_in(kids, cell=None):
    """(REFR, the list it sits in, its cell's form id) for every placement."""
    out = []
    for k in kids:
        if isinstance(k, Grup):
            out += placements_in(k.kids, group_id(k) if group_type(k) in (6, 8, 9, 10) else cell)
        elif k.tag in (b'REFR', b'ACHR'):
            out.append((k, kids, cell))
    return out


def outside_needs(outside_world, copies):
    """The worldspace and cell records the things outside a dungeon's rooms
    stand in ({cell: world}, no world for a room) that the stations have not copied in already
    (copies), as (tag, form id). A worldspace in both is written once (#10081)."""
    stand_in = {(b'WRLD', w) for w in outside_world.values() if w is not None} | {(b'CELL', c) for c in outside_world}
    return sorted(stand_in - set(copies or {}))


def shared_ids(records):
    """Each form id more than one of records has, with those records' types,
    in words; empty when every id is one record's."""
    by_id = {}
    for r in records:
        by_id.setdefault(r.fid, []).append(r.tag.decode())
    return ', '.join('0x%07X (%s)' % (f, ', '.join(tags)) for f, tags in sorted(by_id.items()) if len(tags) > 1)


def read_before_their_base(tree, own_index):
    """The placements the game reads before the record of this plugin they
    place, or whose record is nowhere in it: a line for each. The game reads
    the file in order, and gives such a placement nothing to be."""
    lines, read = [], set()
    for r in every_record(tree):
        read.add(r.fid)
        if r.tag not in (b'REFR', b'ACHR'):
            continue
        data = zlib.decompress(r.data[4:]) if r.compressed else r.data
        base = next((struct.unpack_from('<I', body)[0] for tag, body in subrecords(data) if tag == b'NAME'), None)
        if base is not None and base >> 24 == own_index and base not in read:
            lines.append('%s 0x%07X is read before 0x%07X, the record it places' % (r.tag.decode(), r.fid, base))
    return lines


def misplaced(tree, rooms, due):
    """What the plugin's placements get wrong against due, each form id there
    must be: (the record, its cell). The rooms are the dungeon tiers' own,
    whose placements are held record by record. A line for each placement
    that is missing, is one too many, or is not its record in its cell."""
    there = {r.fid: (r, cell) for r, _, cell in placements_in(tree) if cell not in rooms}
    lines = []
    for f in sorted(set(there) | set(due)):
        if f not in due:
            lines.append('0x%07X stands in cell 0x%07X, and nothing asked for it' % (f, there[f][1]))
        elif f not in there:
            lines.append('0x%07X is not in cell 0x%07X' % (f, due[f][1]))
        elif (there[f][0].flags, there[f][0].data, there[f][1]) != (due[f][0].flags, due[f][0].data, due[f][1]):
            lines.append('0x%07X is not the placement asked for in cell 0x%07X' % (f, due[f][1]))
    return lines


def find_cell(kids, fid):
    """(the list a cell's record sits in, its index), or None."""
    for i, k in enumerate(kids):
        if isinstance(k, Grup):
            got = find_cell(k.kids, fid)
            if got:
                return got
        elif k.tag == b'CELL' and k.fid == fid:
            return kids, i
    return None


def find_world(tree, fid):
    top = next((k for k in tree if isinstance(k, Grup) and k.label[:4] == b'WRLD'), None)
    if top is None:
        return None
    for i, k in enumerate(top.kids):
        if isinstance(k, Rec) and k.tag == b'WRLD' and k.fid == fid:
            return top.kids, i
    return None


def new_group(label, gtype, stamp, kids=None):
    return Grup(label + struct.pack('<i', gtype) + b'\x00' * 4 + stamp, kids or [])


def children_of(kids, i, gtype, stamp):
    """The children group straight after the record at kids[i], made if missing."""
    rec = kids[i]
    nxt = kids[i + 1] if i + 1 < len(kids) else None
    if isinstance(nxt, Grup) and group_type(nxt) == gtype and group_id(nxt) == rec.fid:
        return nxt
    g = new_group(struct.pack('<I', rec.fid), gtype, stamp)
    kids.insert(i + 1, g)
    return g


def sub_group(kids, label, gtype, stamp):
    """The block or sub-block group with that label, made in its sorted place."""
    def key(lb):
        if gtype in (4, 5):
            return struct.unpack('<hh', lb)[::-1]
        return (struct.unpack('<i', lb)[0],)
    for k in kids:
        if isinstance(k, Grup) and group_type(k) == gtype and k.label[:4] == label:
            return k
    g = new_group(label, gtype, stamp)
    at = next((i for i, k in enumerate(kids) if isinstance(k, Grup) and group_type(k) == gtype
               and key(k.label[:4]) > key(label)), None)
    if at is None:
        at = max([i + 1 for i, k in enumerate(kids) if isinstance(k, Grup) and group_type(k) == gtype] or
                 [len(kids)])
    kids.insert(at, g)
    return g


def insert_pair(kids, rec, tag):
    """A CELL or WRLD record in its sorted place among its kind, before the
    next record of that kind (whose children group follows it)."""
    at = next((i for i, k in enumerate(kids) if isinstance(k, Rec) and k.tag == tag and k.fid > rec.fid),
              len(kids))
    kids.insert(at, rec)
    return at


def put_world(tree, rec, stamp):
    top = next(k for k in tree if isinstance(k, Grup) and k.label[:4] == b'WRLD')
    insert_pair(top.kids, rec, b'WRLD')


def put_cell(tree, rec, ctx, world, stamp):
    if ctx == PERSISTENT_CELL:
        kids, i = find_world(tree, world)
        parent = children_of(kids, i, 1, stamp).kids
        parent.insert(0, rec)
        children_of(parent, 0, 6, stamp)
        return
    (bgt, blabel), (sgt, slabel), exterior = ctx
    if exterior:
        kids, i = find_world(tree, world)
        parent = children_of(kids, i, 1, stamp).kids
    else:
        top = next(k for k in tree if isinstance(k, Grup) and k.label[:4] == b'CELL')
        parent = top.kids
    block = sub_group(parent, blabel, bgt, stamp)
    sub = sub_group(block.kids, slabel, sgt, stamp)
    at = insert_pair(sub.kids, rec, b'CELL')
    children_of(sub.kids, at, 6, stamp)


def put_placement(tree, rec, cell, stamp, persistent=False):
    kids, i = find_cell(tree, cell)
    children = children_of(kids, i, 6, stamp)
    gtype = 8 if persistent else 9
    temp = next((k for k in children.kids if isinstance(k, Grup) and group_type(k) == gtype), None)
    if temp is None:
        temp = new_group(struct.pack('<I', cell), gtype, stamp)
        if persistent:
            children.kids.insert(0, temp)
        else:
            children.kids.append(temp)
    at = next((j for j, k in enumerate(temp.kids) if isinstance(k, Rec) and k.fid > rec.fid), len(temp.kids))
    temp.kids.insert(at, rec)


def world_copy_records(tier_worlds):
    """The copies of the dungeons' worldspace rooms (#9541, dungeon_copies.build's
    worlds_out): [(the WRLD record, [(a cell's record, where it sits, [(a
    record standing in it, whether it is persistent)])])], each cell sitting
    where the original sits (its block and sub-block, or the persistent cell)."""
    out = []
    for kind, *rest in tier_worlds:
        if kind != 'copy':
            continue
        (wfid, wflags, wdata), wcells = rest
        cells = []
        for (cfid, cflags, cdata), ctx, kids in wcells:
            cells.append((Rec(b'CELL', cflags, cfid, FORM_TAIL, cdata), ctx,
                          [(Rec(tag, flags, fid, FORM_TAIL, data), persistent)
                           for fid, tag, flags, data, persistent in kids]))
        out.append((Rec(b'WRLD', wflags, wfid, FORM_TAIL, wdata), cells))
    return out


def put_world_copies(tree, world_copies, stamp):
    """Each worldspace copy (world_copy_records) in the WRLD group: its record,
    its cells in their blocks and its persistent cell first, and what stands
    in each cell in its persistent or temporary children, in form id order
    (land, then navmeshes, then placed things, as the copier numbers them)."""
    for world, cells in world_copies:
        put_world(tree, world, stamp)
        for cell, ctx, kids in cells:
            put_cell(tree, cell, ctx, world.fid, stamp)
            for rec, persistent in kids:
                put_placement(tree, rec, cell.fid, stamp, persistent)


def put_tier_copies(tree, cells, navi, stamp):
    """The dungeon tier copies (#8100): each room in its interior block and
    sub-block (the last and the second to last decimal digit of its object
    id, as the game's own files have them), its persistent things in its
    persistent children and the rest, navmeshes among them, in its temporary
    children, each list in form id order; and the navmesh info."""
    if navi:
        top = next(k for k in tree if isinstance(k, Grup) and k.label[:4] == b'NAVI')
        top.kids.append(Rec(b'NAVI', navi[1], navi[0], FORM_TAIL, navi[2]))
    for (fid, flags, data), kids in cells:
        obj = fid & 0xFFFFFF
        ctx = ((2, struct.pack('<i', obj % 10)), (3, struct.pack('<i', (obj // 10) % 10)), False)
        put_cell(tree, Rec(b'CELL', flags, fid, FORM_TAIL, data), ctx, None, stamp)
        kids_at, i = find_cell(tree, fid)
        children = children_of(kids_at, i, 6, stamp)
        for gtype, persistent in ((8, True), (9, False)):
            these = [Rec(tag, f, k, FORM_TAIL, d) for k, tag, f, d, p in kids if p == persistent]
            if these:
                children.kids.append(new_group(struct.pack('<I', fid), gtype, stamp, these))


def cnto(base, count):
    return struct.pack('<II', base, count)


class Rec(object):
    def __init__(self, tag, flags, fid, extra, data):
        self.tag, self.flags, self.fid = tag, flags, fid
        self.extra, self.data = extra, data

    def bytes(self):
        return (self.tag + struct.pack('<III', len(self.data), self.flags, self.fid)
                + self.extra + self.data)

    @property
    def compressed(self):
        return (self.flags & COMPRESSED) != 0

    def editor_id(self):
        if self.compressed:
            return ''
        for tag, body in subrecords(self.data):
            if tag == b'EDID':
                return body.rstrip(b'\x00').decode('ascii', 'replace')
        return ''


class Grup(object):
    def __init__(self, label, kids):
        self.label, self.kids = label, kids

    def bytes(self):
        body = b''.join(k.bytes() for k in self.kids)
        return b'GRUP' + struct.pack('<I', len(body) + 24) + self.label + body


def subrecords(data):
    """(tag, bytes) pairs. A subrecord longer than 65,535 bytes is preceded by
    an XXXX carrying its real size (a worldspace's large reference list can
    be); the pair comes back whole."""
    out, i, big = [], 0, None
    while i + 6 <= len(data):
        tag = data[i:i + 4]
        size = struct.unpack_from('<H', data, i + 4)[0]
        if tag == b'XXXX' and size == 4:
            big = struct.unpack_from('<I', data, i + 6)[0]
            i += 10
            continue
        if big is not None:
            size, big = big, None
        if i + 6 + size > len(data):
            break
        out.append((tag, data[i + 6:i + 6 + size]))
        i += 6 + size
    return out


def pack_subrecords(pairs):
    out = []
    for t, b in pairs:
        if len(b) > 0xFFFF:
            out.append(b'XXXX' + struct.pack('<HI', 4, len(b)) + t + struct.pack('<H', 0) + b)
        else:
            out.append(t + struct.pack('<H', len(b)) + b)
    return b''.join(out)


def zstr(s):
    return s.encode('ascii') + b'\x00'


def parse(buf, start, end):
    kids, p = [], start
    while p + 24 <= end:
        tag = buf[p:p + 4]
        size = struct.unpack_from('<I', buf, p + 4)[0]
        if tag == b'GRUP':
            kids.append(Grup(buf[p + 8:p + 24], parse(buf, p + 24, p + size)))
            p += size
        else:
            flags, fid = struct.unpack_from('<II', buf, p + 8)
            kids.append(Rec(tag, flags, fid, buf[p + 16:p + 24],
                            buf[p + 24:p + 24 + size]))
            p += 24 + size
    return kids


def every_record(kids):
    for k in kids:
        if isinstance(k, Grup):
            for r in every_record(k.kids):
                yield r
        else:
            yield k


def clone(src, fid, editor_id, sets=None, after=None, drop=None):
    """A copy of src with a new id and editor id, and named subrecords changed.

    sets    tag -> bytes, replacing the first subrecord with that tag.
    after   tag -> list of (tag, bytes) to insert after the last one with that tag.
    drop    tags to leave out.
    """
    sets, after, drop = sets or {}, after or {}, set(drop or ())
    pairs = [(t, b) for t, b in subrecords(src.data) if t not in drop]
    pairs = [(t, sets.pop(t, b)) if t in sets else (t, b) for t, b in pairs]
    if sets:
        raise SystemExit('nothing to replace for ' + ','.join(t.decode() for t in sets))
    out = []
    for i, (t, b) in enumerate(pairs):
        out.append((t, b))
        last = max(j for j, (tt, _) in enumerate(pairs) if tt == t) if t in after else -1
        if t in after and i == last:
            out.extend(after[t])
    out = [(t, zstr(editor_id)) if t == b'EDID' else (t, b) for t, b in out]
    return Rec(src.tag, src.flags, fid, src.extra, pack_subrecords(out))


def set_bnam(rec, keyword):
    """The recipe's BNAM set to keyword. True when that changed anything."""
    pairs = subrecords(rec.data)
    want = struct.pack('<I', keyword)
    if not any(t == b'BNAM' for t, _ in pairs):
        raise SystemExit('0x%07X has no BNAM to set' % rec.fid)
    out = [(t, want) if t == b'BNAM' else (t, b) for t, b in pairs]
    if out == pairs:
        return False
    rec.data = pack_subrecords(out)
    return True


def plain(rec):
    """A record's subrecord bytes, inflated when it is compressed."""
    return zlib.decompress(rec.data[4:]) if rec.compressed else rec.data


def is_text(body):
    """A subrecord that is one string: printable ASCII ending in a zero, the
    way an editor id, a model path or a description is written."""
    return (len(body) > 1 and body.endswith(b'\x00') and
            all(32 <= b < 127 for b in body[:-1]))


def other_server_names(rec):
    """Where the other server's name or one of its short forms is in one
    record: its editor id, a script its VMAD attaches, any other string, or,
    for the full name and the longer short form, any byte. A compressed record
    is inflated to be read, and never written back from here."""
    data = rec.data
    if rec.compressed:
        data = zlib.decompress(data[4:])
    found = []
    for tag, body in subrecords(data):
        low = body.lower()
        short = OTHER_SERVER_SHORT in low or OTHER_SERVER_LONGER in low
        if OTHER_SERVER_NAME in low:
            found.append('its full name, in ' + tag.decode('ascii', 'replace'))
        elif tag == b'EDID' and short:
            found.append('editor id ' + body.rstrip(b'\x00').decode('ascii', 'replace'))
        elif tag == b'VMAD' and short:
            found.append('a script it attaches')
        elif short and (is_text(body) or OTHER_SERVER_LONGER in low):
            found.append('a short form, in ' + tag.decode('ascii', 'replace'))
    return found


def other_server_in_header(head):
    """Whether the header carries the other server's full name or either short
    form, anywhere. It is a description, the masters' names and a handful of
    numbers, and every run reads it, so a chance hit among the numbers would
    be seen at once and not months later."""
    low = bytes(head).lower()
    return any(n in low for n in (OTHER_SERVER_NAME, OTHER_SERVER_SHORT, OTHER_SERVER_LONGER))


def masters_of(buf):
    """The MAST names in a plugin's header, in order."""
    hs = struct.unpack_from('<I', buf, 4)[0]
    return [b.rstrip(b'\x00').decode('ascii', 'replace')
            for t, b in subrecords(buf[24:24 + hs]) if t == b'MAST']


def record_in(buf, tag, fid):
    """The record of that type and form id (the file's own numbering), or None.
    Only the top group of that type is walked."""
    hs = struct.unpack_from('<I', buf, 4)[0]
    p = 24 + hs
    while p + 24 <= len(buf):
        size = struct.unpack_from('<I', buf, p + 4)[0]
        if buf[p:p + 4] == b'GRUP' and buf[p + 8:p + 12] == tag:
            for r in every_record(parse(buf, p + 24, p + size)):
                if r.fid == fid and r.tag == tag:
                    return r
            return None
        p += size if buf[p:p + 4] == b'GRUP' else 24 + size
    return None


def renumbered(v, mapping, what):
    """A form id moved from the master's numbering into this plugin's."""
    idx = v >> 24
    if idx >= len(mapping):
        raise SystemExit('STOP. %s names 0x%08X, outside its file\'s masters. '
                         'Nothing was written.' % (what, v))
    return (mapping[idx] << 24) | (v & 0xFFFFFF)


def from_master(masters_dir, master, local_fid, plugin_masters, tag=b'COBJ'):
    """A copy of a master's record, in this plugin's numbering.

    local_fid is the id as this plugin writes it (the master's index here in
    the top byte). The master is read from masters_dir; its own records carry
    its own master count in the top byte, and every form id in the copy is
    moved from its numbering to this plugin's. Refuses a compressed record and
    a subrecord this does not know, rather than guess at what is in it."""
    path = os.path.join(masters_dir, master)
    if not os.path.isfile(path):
        raise SystemExit('STOP. %s is not in %s, and this needs it the first time. '
                         'Give --masters the game\'s Data folder. Nothing was written.'
                         % (master, masters_dir))
    buf = open(path, 'rb').read()
    src_masters = masters_of(buf)
    own = len(src_masters)
    rec = record_in(buf, tag, (own << 24) | (local_fid & 0xFFFFFF))
    if rec is None:
        raise SystemExit('STOP. %s has no %s 0x%06X. Nothing was written.'
                         % (master, tag.decode(), local_fid & 0xFFFFFF))
    if rec.compressed:
        raise SystemExit('STOP. %s %s 0x%06X is compressed. Nothing was written.'
                         % (master, tag.decode(), local_fid & 0xFFFFFF))
    names = [m.lower() for m in plugin_masters]
    mapping = []
    for m in src_masters + [master]:
        if m.lower() not in names:
            raise SystemExit('STOP. %s names %s, which is not a master of this plugin. '
                             'Nothing was written.' % (master, m))
        mapping.append(names.index(m.lower()))
    pairs = subrecords(rec.data)
    if pack_subrecords(pairs) != rec.data:
        raise SystemExit('STOP. %s 0x%06X does not read back as its own subrecords. '
                         'Nothing was written.' % (master, local_fid & 0xFFFFFF))
    out = []
    for t, b in pairs:
        if t in COBJ_FORM_FIELDS:
            b = bytearray(b)
            offsets = list(COBJ_FORM_FIELDS[t])
            # A CTDA whose flags say "use global" compares with a GLOB, not a number.
            if t == b'CTDA' and b[0] & 0x04:
                offsets.append(4)
            for o in offsets:
                v = struct.unpack_from('<I', b, o)[0]
                if v:
                    struct.pack_into('<I', b, o, renumbered(v, mapping, '%s %s' % (master, t.decode())))
            b = bytes(b)
        elif t not in COBJ_PLAIN_FIELDS:
            raise SystemExit('STOP. %s 0x%06X carries %s, which this does not know how to '
                             'renumber. Nothing was written.'
                             % (master, local_fid & 0xFFFFFF, t.decode()))
        out.append((t, b))
    return Rec(rec.tag, rec.flags, renumbered(rec.fid, mapping, master), rec.extra,
               pack_subrecords(out))


def never_listed(rec):
    """The recipe with NEVER_TRUE among its conditions, after any it has and
    before its output. True when that changed anything, so a second run is not
    an edit."""
    pairs = subrecords(rec.data)
    if any(t == b'CTDA' and b == NEVER_TRUE for t, b in pairs):
        return False
    at = max([i + 1 for i, (t, _) in enumerate(pairs) if t in (b'CTDA', b'CIS1', b'CIS2')] or
             [i for i, (t, _) in enumerate(pairs) if t == b'CNAM'] or [len(pairs)])
    pairs.insert(at, (b'CTDA', NEVER_TRUE))
    rec.data = pack_subrecords(pairs)
    return True


# THE PLUGIN, FROM NOTHING (#5191). The header and the order the groups come
# in. Each top group holds one record type, and they stand in the order the
# plugin has had them in since its groups were first written, so the same
# records make the same file; a record of a type with no place here stops the
# tool until one is given. HEDR's version is the one Skyrim Special Edition's
# plugins carry, and its next object id is the number the plugin has always
# said; this tool gives every record its form id itself and asks the Creation
# Kit for none.
PLUGIN = 'Thornswood-Content.esp'
PLUGIN_MASTERS = ('Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm')
PLUGIN_AUTHOR = 'Thornswood'
HEDR_VERSION = 1.71
NEXT_OBJECT_ID = 0x00E8005A
GROUP_ORDER = tuple(tag.encode('ascii') for tag, _ in KINDS)
# A group header ends in eight bytes the game does not read: a date and
# version control numbers in the Creation Kit's files. This writes them as
# nothing; GROUP_STAMP is the last four, which new_group() takes.
GROUP_STAMP = b'\x00' * 4
OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                    'game', 'content', PLUGIN))


def retired_among(records, own_index):
    """The records among these that RETIRED says nothing writes again (#2962),
    by their form id in this plugin's numbering or by their editor id."""
    fids = set((own_index << 24) | obj for obj, _, _ in RETIRED)
    edids = set(edid for _, _, edid in RETIRED)
    return [r for r in records if r.fid in fids or r.editor_id() in edids]


def read_register(plugin_masters):
    """THE SALVAGED REGISTER (#2553), scripts\\mods\\content-salvaged.json: the
    hash of every version of every record that came with the salvaged plugin,
    by hash; the records remade the same by design; Bethesda's own hash of a
    record that is Bethesda's; what left before #2553; and what is remade. A
    row it keeps any other way is a ValueError."""
    rows = json.load(open(SALVAGED_REGISTER, encoding='utf-8'))['records']
    reg = {'salvaged': {}, 'same_by_design': set(), 'bethesda': {}, 'gone_before': set(), 'remade': set()}
    for row in rows:
        fid = local_fid(row['formId'], plugin_masters, PLUGIN)
        for h in row['dataSha256']:
            reg['salvaged'].setdefault(h, set()).add(fid)
        d = row['disposition']
        if d == 'gone before #2553':
            reg['gone_before'].add(fid)
        elif d not in ('dropped', "Bethesda's", 'remade'):
            raise ValueError('the register keeps %s 0x%07X as "%s"' % (row['type'], fid, d))
        elif d == "Bethesda's" and row.get('bethesdaSha256'):
            reg['bethesda'][fid] = row['bethesdaSha256']
        elif d == 'remade':
            reg['remade'].add(fid)
            if row.get('sameByDesign'):
                reg['same_by_design'].add(fid)
    return reg


def refused(records, reg):
    """What stops the plugin from being written, record by record: a salvaged
    record (#2553), but the four kiln recipes and the pickaxe and the axe,
    every field of which the rulebook states (the register's sameByDesign
    says which line), and nothing the register says left before #2553; and
    any record carrying the other server's name or a short form of it (#400)."""
    out = []
    for r in records:
        h = body_hash(plain(r))
        if r.fid in reg['gone_before'] or (h in reg['salvaged'] and r.fid not in reg['same_by_design']
                                           and reg['bethesda'].get(r.fid) != h):
            out.append('%s 0x%07X %s is a salvaged record' % (r.tag.decode(), r.fid, r.editor_id()))
    for r in records:
        for w in other_server_names(r):
            out.append('%s 0x%07X carries the other server\'s name: %s' % (r.tag.decode(), r.fid, w))
    return out


def header_count(tree):
    """The count a header carries (#4619): every record and every group in
    the tree, nested groups too, the way the game and the editors count a
    plugin and the way Build-LastPlugin.py counts Thornswood-Last.esp. The
    records alone left the groups out, and editors reported a header error."""
    n = 0
    for k in tree:
        n += 1
        if isinstance(k, Grup):
            n += header_count(k.kids)
    return n


def header(description, count):
    """The plugin's header: its record count, the author, the description and
    the five masters."""
    pairs = [(b'HEDR', struct.pack('<fiI', HEDR_VERSION, count, NEXT_OBJECT_ID)),
             (b'CNAM', zstr(PLUGIN_AUTHOR)), (b'SNAM', description + b'\x00')]
    for m in PLUGIN_MASTERS:
        pairs += [(b'MAST', zstr(m)), (b'DATA', b'\x00' * 8)]
    body = pack_subrecords(pairs)
    return b'TES4' + struct.pack('<III', len(body), 0, 0) + FORM_TAIL + body


def differences(want, have):
    """Lines saying how the plugin built (want) differs from the file at
    --out (have), record by record, then group by group."""
    def index(buf):
        hs = struct.unpack_from('<I', buf, 4)[0]
        tree = parse(buf, 24 + hs, len(buf))
        groups = []

        def walk(kids, depth):
            for k in kids:
                if isinstance(k, Grup):
                    groups.append((depth, k.label))
                    walk(k.kids, depth + 1)
        walk(tree, 0)
        return buf[:24 + hs], dict((r.fid, r) for r in every_record(tree)), groups
    wh, wr, wg = index(want)
    hh, hr, hg = index(have)
    out = []
    if wh != hh:
        out.append('the header')
    for f in sorted(set(wr) | set(hr)):
        a, b = wr.get(f), hr.get(f)
        if b is None:
            out.append('%s 0x%07X %s is not in the file' % (a.tag.decode(), f, a.editor_id()))
        elif a is None:
            out.append('%s 0x%07X %s is in the file and not built' % (b.tag.decode(), f, b.editor_id()))
        elif (a.tag, a.flags, a.extra, a.data) != (b.tag, b.flags, b.extra, b.data):
            out.append('%s 0x%07X %s differs' % (a.tag.decode(), f, a.editor_id()))
    if [(d, lb[:8]) for d, lb in wg] != [(d, lb[:8]) for d, lb in hg]:
        out.append('the groups stand in another order')
    elif wg != hg:
        out.append('%d group header(s) differ in their last eight bytes, which the game does not read'
                   % sum(1 for x, y in zip(wg, hg) if x != y))
    if not out and want != have:
        out.append('the records stand in another order')
    return out


def main():
    ap = argparse.ArgumentParser(description='Writes Thornswood-Content.esp from its sources.')
    ap.add_argument('--out', default=OUT, help='where the plugin is written (default: game\\content in this repo)')
    ap.add_argument('--masters', default=MASTERS_DIR,
                    help="the game's Data folder: the five masters, and their string tables loose or in its archives")
    ap.add_argument('--plugins', default=PLUGINS_TXT,
                    help="the load order's plugins.txt, which the plain dishes' names are read through")
    ap.add_argument('--check', action='store_true',
                    help='build it and say whether the file at --out is what it builds; write nothing')
    args = ap.parse_args()

    print('Thornswood-Content.esp, from its sources (#5191)')
    print('  the masters from %s' % args.masters)
    missing = [m for m in PLUGIN_MASTERS if not os.path.isfile(os.path.join(args.masters, m))]
    if missing:
        print('')
        print('STOP. %s %s not in %s. The plugin copies records out of the five masters, so it is built '
              'where the game is: the box, or a PC with the game. Give --masters the game\'s Data folder. '
              'Nothing was written.' % (', '.join(missing), 'is' if len(missing) == 1 else 'are', args.masters))
        return 1
    plugin_masters = list(PLUGIN_MASTERS)

    # THE FORM IDS, before anything is made: scripts\mods\content_ids.py.
    claims = claimed_ids()
    wrong = content_ids.problems(claims, tier_copies_end())
    if wrong:
        print('')
        for line in wrong:
            print('STOP. %s.' % line)
        print('Nothing was written.')
        return 1

    # THE SALVAGED REGISTER (#2553). See read_register().
    try:
        register = read_register(plugin_masters)
    except ValueError as e:
        print('')
        print('STOP. %s. Run scripts\\mods\\List-SalvagedRecords.py. Nothing was written.' % e)
        return 1
    remade = register['remade']

    # THE RECORDS THIS TOOL WRITES FROM ITS OWN NUMBERS (#2553), with the
    # five Dwarven scrap overrides among them (#613).
    clam = clam01()
    scrap = []
    for fid, edid in DWARVEN_SCRAP_HIDDEN:
        r = from_master(args.masters, DWARVEN_SCRAP_MASTER, fid, plugin_masters)
        if r.editor_id() != edid:
            print('')
            print('STOP. %s 0x%06X is %s, not %s. Nothing was written.'
                  % (DWARVEN_SCRAP_MASTER, fid & 0xFFFFFF, r.editor_id(), edid))
            return 1
        pairs = subrecords(r.data)
        if not any(t == b'BNAM' for t, _ in pairs):
            print('')
            print('STOP. %s %s has no bench keyword to leave out. Nothing was written.' % (DWARVEN_SCRAP_MASTER, edid))
            return 1
        scrap.append(Rec(r.tag, r.flags, r.fid, r.extra, pack_subrecords([(t, b) for t, b in pairs if t != b'BNAM'])))
    own = thornswood_records(clam, scrap)
    own += seasonal_records() + topic_records()
    if len({r.fid for r in own}) != len(own):
        raise ValueError('Two authored records share a form ID')
    unmade = sorted(remade - set(r.fid for r in own))
    if unmade:
        print('')
        print('STOP. the register says 0x%07X is remade and this tool does not write it. '
              'Nothing was written.' % unmade[0])
        return 1

    # The Hearthfire house parts (#2258), overrides of a master's records
    # copied from HearthFires.esm with the condition that is never true. See
    # the top.
    house = []
    for fid, edid in HOUSE_PARTS:
        r = from_master(args.masters, HOUSE_PARTS_MASTER, fid, plugin_masters)
        if r.editor_id() != edid:
            print('')
            print('STOP. %s 0x%06X is %s, not %s. Nothing was written.'
                  % (HOUSE_PARTS_MASTER, fid & 0xFFFFFF, r.editor_id(), edid))
            return 1
        never_listed(r)
        house.append(r)

    # Master recipe overrides onto the woodworking bench (#516).
    wood = []
    for fid, edid, master in WOODWORKER_MASTER_RECIPES:
        r = from_master(args.masters, master, fid, plugin_masters)
        if r.editor_id() != edid:
            print('')
            print('STOP. %s 0x%06X is %s, not %s. Nothing was written.'
                  % (master, fid & 0xFFFFFF, r.editor_id(), edid))
            return 1
        set_bnam(r, WOODWORKING_KEYWORD)
        quest_conditions = WOODWORKER_VANILLA_QUEST_CONDITIONS.get(fid)
        if quest_conditions:
            r.data = pack_subrecords([
                (tag, body) for tag, body in subrecords(r.data)
                if tag != b'CTDA' or struct.unpack_from('<B3xfH2xII', body) not in quest_conditions
            ])
        wood.append(r)

    # COOKING QUALITY (#2906): the burnt meal and a fine record of every dish,
    # each wearing its dish's look from the masters, and every dish that cannot
    # be made listed before anything stops.
    problems = []
    try:
        quality_made = quality_records(args.masters, args.plugins, plugin_masters, problems)
        seasoned_made = seasoned_records(args.masters, args.plugins, plugin_masters, problems)
        water_made = river_water_records(args.masters, plugin_masters, problems)
        water_made += clean_water_records(args.masters, plugin_masters, problems)
    except (KeyError, ValueError) as e:
        print('')
        print('STOP. game\\data\\food-groups.json has no usable cooking records (%s). '
              'Nothing was written.' % e)
        return 1
    if problems:
        print('')
        print('STOP. %d of the cooking quality records cannot be made from %s:' % (len(problems), args.masters))
        for line in sorted(set(problems), key=problems.index):
            print('  %s' % line)
        print('Nothing was written.')
        return 1

    # THE CREATION CELLAR: its cell, its placements and its nine doors.
    try:
        cellar_cell, cellar_refs, cellar_doors = creation_cellar(args.masters, plugin_masters)
    except (KeyError, ValueError) as e:
        print('')
        print('STOP. the creation cellar cannot be copied: %s. Nothing was written.' % e)
        return 1

    # The topics' copies of the masters' records.
    try:
        topic_made = topic_master_records(args.masters, plugin_masters)
    except (KeyError, ValueError) as e:
        print('')
        print('STOP. a record of scripts\\mods\\content_records cannot be copied: %s. Nothing was written.' % e)
        return 1

    records = own + house + wood + quality_made + seasoned_made + water_made + cellar_doors + topic_made
    by_edid = {}
    for r in records:
        other = by_edid.get(r.editor_id())
        if other is not None:
            print('')
            print('STOP. %s is written as 0x%07X and as 0x%07X. Nothing was written.'
                  % (r.editor_id(), other.fid, r.fid))
            return 1
        by_edid[r.editor_id()] = r
    twice = shared_ids(records)
    if twice:
        print('')
        print('STOP. two records share a form id: %s. Nothing was written.' % twice)
        return 1

    # WHAT IS RETIRED STAYS OUT (#2962): the creation menus nothing shows.
    own_index = len(plugin_masters)
    back = retired_among(records, own_index)
    if back:
        print('')
        for r in back:
            print('STOP. %s %s 0x%07X is retired (#2962) and something writes it again.'
                  % (r.tag.decode(), r.editor_id(), r.fid))
        print('Nothing was written.')
        return 1

    # WHERE THE STATIONS STAND (#2553, Patrick's A of 16 October): every
    # placement game\data\station-sites.json and the quest sites measure, and
    # nothing else, each in the cell the row names, and every cell and
    # worldspace they stand in copied from its winning master's own record.
    sites = json.load(open(STATION_SITES, encoding='utf-8'))
    want, want_cell, want_world = {}, {}, {}
    quest_doc = quest_content()
    quest_sites = quest_doc['sites']
    # A site the server stands (#6893, standBy server) is in a cell this plugin
    # cannot place into: the gamemode stands it, so it is not written here.
    authored_sites = {n: r for n, r in sites['sites'].items() if r.get('standBy') != 'server'}
    if set(authored_sites) & set(quest_sites):
        raise ValueError('A quest and a station share a site name')
    authored_sites.update(quest_sites)
    record_ids = {r.fid for r in records}
    for name, row in sorted(authored_sites.items()):
        fid = local_fid(row['ref'], plugin_masters, PLUGIN)
        base = local_fid(row['base'], plugin_masters, PLUGIN)
        cell = local_fid(row['cell'], plugin_masters, PLUGIN)
        allowed_bases = {CATCH_LONGFIN, 0x5017100} if name in quest_sites else STATION_BASES
        if (base not in allowed_bases or (fid >> 24) != own_index or (cell >> 24) >= own_index or
                fid in want or fid in record_ids):
            print('')
            print('STOP. the station table\'s %s is not a placement of a station in this plugin, in a cell of '
                  'its masters, under a form id of its own. Nothing was written.' % name)
            return 1
        edid = 'ThornswoodQuestSite' + name.title() if name in quest_sites else None
        want[fid] = placement(fid, base, row['pos'], row['angle'], edid)
        want_cell[fid] = cell
        want_world[fid] = None if row['interior'] else local_fid(row['space'], plugin_masters, PLUGIN)
    # A coach stands on the measured road stop, using a new placed identity;
    # the catalogue leaves the original vanilla reference cut. No quest linkage
    # or enable parent is copied from the original reference.
    driver_rows = village_drivers()
    for row in driver_rows:
        fid = local_fid(row['ref'], plugin_masters, PLUGIN)
        base = local_fid(row['base'], plugin_masters, PLUGIN)
        cell = local_fid(row['cell'], plugin_masters, PLUGIN)
        if fid in want or fid in record_ids or (fid >> 24) != own_index or (base >> 24) >= own_index:
            raise ValueError('Village driver would reuse a content identity: ' + row['key'])
        # Confirm the selected master actually contains an NPC, not another object.
        master = Path(args.masters) / row['base'].split(':')[1]
        raw = master.read_bytes()
        if record_in(raw, b'NPC_', (len(masters_of(raw)) << 24) | (base & 0xFFFFFF)) is None:
            raise ValueError('Village driver NPC base is absent: ' + row['base'])
        actor = placement(fid, base, row['pos'], row['angle'], 'ThornswoodCoach' + row['key'].split(':')[1].title())
        actor.tag = b'ACHR'
        want[fid], want_cell[fid], want_world[fid] = actor, cell, 0x3c
    giver_rows = quest_givers()
    for key, row in giver_rows.items():
        fid = local_fid(row['ref'], plugin_masters, PLUGIN)
        if fid in want or fid in record_ids:
            raise ValueError('Quest giver would reuse a content identity: ' + key)
        actor = placement(fid, local_fid(row['base'], plugin_masters, PLUGIN), row['pos'], row['angle'], key)
        actor.tag = b'ACHR'
        want[fid], want_cell[fid] = actor, local_fid(row['cell'], plugin_masters, PLUGIN)
        want_world[fid] = local_fid(row['world'], plugin_masters, PLUGIN)
    # The end chest of an outdoor camp Skyrim put none in (#9587).
    camp_rows = camp_chests()
    for key, row in camp_rows.items():
        fid = local_fid(row['ref'], plugin_masters, PLUGIN)
        if fid in want or fid in record_ids:
            raise ValueError('A camp chest would reuse a content identity: ' + key)
        want[fid] = placement(fid, local_fid(row['base'], plugin_masters, PLUGIN), row['pos'], row['turn'])
        want_cell[fid] = local_fid(row['cell'], plugin_masters, PLUGIN)
        want_world[fid] = local_fid(row['world'], plugin_masters, PLUGIN)
    ferry_cells, ferry_refs = ferry_cabins(plugin_masters)
    ferry_cells.append(cellar_cell)
    ferry_refs.update(cellar_refs)
    ferry_cell_ids = {r.fid for r in ferry_cells}
    if ferry_cell_ids & (record_ids | set(want)) or set(ferry_refs) & (record_ids | set(want) | ferry_cell_ids):
        raise ValueError('Ferry cabin or creation cellar identity collides with content')
    for fid, (ref, cell) in ferry_refs.items():
        want[fid], want_cell[fid], want_world[fid] = ref, cell, None
    # A shifted sea marker must remain in its declared exterior grid. Verify
    # against Bethesda's CELL data, rather than assuming its anchor's cell.
    exterior = {(b'CELL', local_fid(r['cell'], plugin_masters, PLUGIN))
                for r in quest_sites.values() if not r['interior']}
    exterior.add((b'WRLD', 0x3C))
    quest_cells = bethesdas_world_records(args.masters, plugin_masters, sorted(exterior))
    for name, row in quest_sites.items():
        if row['interior']:
            continue
        cell = local_fid(row['cell'], plugin_masters, PLUGIN)
        data = dict(subrecords(quest_cells[(b'CELL', cell)][1]))
        if b'XCLC' not in data or len(data[b'XCLC']) < 8:
            raise ValueError('Quest sea marker has no native CELL grid: ' + name)
        grid = struct.unpack_from('<ii', data[b'XCLC'])
        if grid != tuple(math.floor(n / 4096) for n in row['pos'][:2]):
            raise ValueError('Quest sea marker crosses its declared CELL: ' + name)
        water = data.get(b'XCLW', b'')
        flags = data.get(b'DATA', b'')
        world = dict(subrecords(quest_cells[(b'WRLD', 0x3C)][1]))
        if len(water) != 4 or not flags or not flags[0] & 2 or len(world.get(b'DNAM', b'')) != 8:
            raise ValueError('Quest sea marker has no verified native water: ' + name)
        level = struct.unpack('<f', water)[0]
        if level > 3e38:
            level = struct.unpack('<2f', world[b'DNAM'])[1]
        if level != quest_doc['seaWater']['height']:
            raise ValueError('Native sea water changed; remeasure quest markers: ' + name)
    need = set()
    for f in want:
        if want_cell[f] not in ferry_cell_ids:
            need.add((b'CELL', want_cell[f]))
        if want_world[f] is not None:
            need.add((b'WRLD', want_world[f]))
    copies = bethesdas_world_records(args.masters, plugin_masters, sorted(need))

    for key, row in [(r['key'], r) for r in driver_rows] + list(giver_rows.items()) + list(camp_rows.items()):
        cell = local_fid(row['cell'], plugin_masters, PLUGIN)
        data = dict(subrecords(copies[(b'CELL', cell)][1]))
        if len(data.get(b'XCLC', b'')) < 8 or struct.unpack_from('<ii', data[b'XCLC']) != tuple(math.floor(x / 4096) for x in row['pos'][:2]):
            raise ValueError("What is placed outdoors crosses its measured cell: " + key)

    # THE DUNGEON TIER COPIES (#8100): every room of each tier a place offers
    # past its lowest, with what stands in it, and the rooms of the places as
    # Skyrim has them that their lowest tier changes (#8854). See
    # scripts\mods\dungeon_copies.py.
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import dungeon_copies
    # A worldspace among a place's rooms (#9541, Labyrinthian's Chasm) is
    # copied whole: tier_worlds holds each copy, and the records of Skyrim's
    # in a worldspace the copies write over (dungeon_copies.build).
    tier_worlds = []
    # The rooms of Thornswood's own are written with them (#10494, own_rooms.py).
    import own_rooms
    way_doors = []
    try:
        tier_cells, tier_navi, tier_plan = dungeon_copies.build(
            last_plugin_module(), args.masters, plugin_masters, own_index,
            lambda d: local_fid(d, plugin_masters, PLUGIN),
            lambda fids: bethesdas_world_records(args.masters, plugin_masters, [(b'CELL', f) for f in fids]),
            world_records=lambda pairs: bethesdas_world_records(args.masters, plugin_masters, pairs,
                                                                persistent=True),
            worlds_out=tier_worlds, own=own_rooms.load(), own_out=way_doors)
    except ValueError as e:
        print('')
        print('STOP. the dungeon tier copies (game\\data\\dungeon-tiers.json) or the rooms of our own '
              '(game\\data\\own-rooms.json): %s. Nothing was written.' % e)
        return 1
    tier_records = []
    for (cfid, cflags, cdata), kids in tier_cells:
        tier_records.append(Rec(b'CELL', cflags, cfid, FORM_TAIL, cdata))
        tier_records += [Rec(tag, flags, fid, FORM_TAIL, data) for fid, tag, flags, data, _ in kids]
    world_copies = world_copy_records(tier_worlds)
    for world, cells_here in world_copies:
        tier_records.append(world)
        for cell, _, kids in cells_here:
            tier_records.append(cell)
            tier_records += [r for r, _ in kids]
    if tier_navi:
        tier_records.append(Rec(b'NAVI', tier_navi[1], tier_navi[0], FORM_TAIL, tier_navi[2]))
    # A room of a place as Skyrim has it that its lowest tier writes over
    # (dungeon_copies.originals) is written whole by put_tier_copies, so no
    # station may stand in one too.
    shared = {c for (c, _, _), _ in tier_cells if (c >> 24) < own_index} & set(want_cell.values())
    if shared:
        print('')
        print('STOP. a station stands in 0x%07X, a dungeon room its lowest tier writes over. Nothing was written.'
              % min(shared))
        return 1
    clash = {r.fid for r in tier_records} & ({r.fid for r in records} | ferry_cell_ids | set(want))
    if clash:
        print('')
        print('STOP. the dungeon tier copies take 0x%07X, which this plugin writes already. Nothing was written.'
              % min(clash))
        return 1

    # THINGS OUTSIDE A DUNGEON'S ROOMS ITS TIERS TAKE OUT (#8854): each the
    # winning master's record flagged Initially Disabled, in the worldspace
    # and cell it stands in, which are copied in when the stations have not
    # copied them already. See scripts\mods\dungeon_copies.py.
    try:
        tier_outside = dungeon_copies.outside(last_plugin_module(), args.masters, plugin_masters,
                                              lambda d: local_fid(d, plugin_masters, PLUGIN))
    except ValueError as e:
        print('')
        print('STOP. the dungeon tier copies (game\\data\\dungeon-tiers.json): %s. Nothing was written.' % e)
        return 1
    # The records of Skyrim's in a worldspace the copies write over (a
    # worldspace room's things its lowest tier changes, a way out that leads
    # into a tier's copy) stand where they stand, as the things outside do.
    tier_outside = tier_outside + [tuple(rest) for kind, *rest in tier_worlds if kind == 'over']
    twice = collections.Counter(f for _, _, _, kids in tier_outside for f, _, _, _ in kids)
    twice = sorted(f for f, n in twice.items() if n > 1)
    if twice:
        print('')
        print('STOP. the dungeon tier table writes 0x%07X over twice. Nothing was written.' % twice[0])
        return 1
    outside_records = [Rec(tag, flags, f, FORM_TAIL, data)
                       for _, _, _, kids in tier_outside for f, tag, flags, data in kids]
    outside_world = {}
    for w, c, _, _ in tier_outside:
        outside_world[c] = w
    markers = [(embassy_marker(), TAMRIEL_PERSISTENT, 0x3C), *port_markers()]
    for _, cell, world in markers:
        outside_world[cell] = world
    # The doors that lead into the rooms of our own from places Skyrim has
    # (own_rooms.py), each kept in its room, or outdoors with the world's own
    # load doors.
    room_doors = []
    for dfid, dflags, ddata, dcell, dworld in way_doors:
        if dworld not in (None, 0x3C):
            print('')
            print('STOP. the door 0x%07X stands in the world 0x%X, whose persistent cell this does not know. '
                  'Nothing was written.' % (dfid, dworld))
            return 1
        room_doors.append((Rec(b'REFR', dflags, dfid, FORM_TAIL, ddata), TAMRIEL_PERSISTENT if dworld else dcell))
        if dcell is not None:
            outside_world[dcell] = None
    outside_need = outside_needs(outside_world, copies)
    outside_cells = (bethesdas_world_records(args.masters, plugin_masters, outside_need, persistent=True)
                     if outside_need else {})
    clash = {r.fid for r in outside_records} & ({r.fid for r in records} | ferry_cell_ids | set(want) |
                                                {r.fid for r in tier_records})
    if clash:
        print('')
        print('STOP. a dungeon takes 0x%07X out of the world, which this plugin writes already. Nothing was '
              'written.' % min(clash))
        return 1

    # THE FILE. The top groups in their order, each record in the order this
    # writes them; then the worlds, the cells in their blocks and the
    # placements in their cells, each in its sorted place.
    tags = []
    for r in records:
        if r.tag not in GROUP_ORDER:
            print('')
            print('STOP. %s %s is a %s, and KINDS gives that type no place in the plugin. Give it a row. '
                  'Nothing was written.' % (r.tag.decode(), r.editor_id(), r.tag.decode()))
            return 1
        if r.tag not in tags:
            tags.append(r.tag)
    if copies or ferry_cells:
        tags += [t for t in (b'CELL', b'WRLD') if t not in tags]
    if tier_cells:
        tags += [t for t in (b'CELL',) if t not in tags]
    if world_copies:
        tags += [t for t in (b'CELL', b'WRLD') if t not in tags]
    if tier_outside:
        tags += [t for t in (b'CELL', b'WRLD') if t not in tags]
    if tier_navi:
        tags.append(b'NAVI')
    tree = [Grup(t + b'\x00' * 8 + GROUP_STAMP, []) for t in GROUP_ORDER if t in tags]
    for r in records:
        next(g for g in tree if g.label[:4] == r.tag).kids.append(r)
    for (tag, fid), (flags, data, src, ctx) in sorted(copies.items(), key=lambda x: (x[0][0] != b'WRLD', x[0][1])):
        rec = Rec(tag, flags, fid, FORM_TAIL, data)
        if tag == b'WRLD':
            put_world(tree, rec, GROUP_STAMP)
        else:
            w = next(want_world[f] for f in want if want_cell[f] == fid)
            put_cell(tree, rec, ctx, w, GROUP_STAMP)
    for cell in ferry_cells:
        obj = cell.fid & 0xffffff
        ctx = ((2, struct.pack('<i', obj % 10)), (3, struct.pack('<i', (obj // 10) % 10)), False)
        put_cell(tree, cell, ctx, None, GROUP_STAMP)
    for f in sorted(want):
        put_placement(tree, want[f], want_cell[f], GROUP_STAMP)
    put_tier_copies(tree, tier_cells, tier_navi, GROUP_STAMP)
    for (tag, fid), (flags, data, src, ctx) in sorted(outside_cells.items(), key=lambda x: (x[0][0] != b'WRLD', x[0][1])):
        rec = Rec(tag, flags, fid, FORM_TAIL, data)
        if tag == b'WRLD':
            put_world(tree, rec, GROUP_STAMP)
        else:
            put_cell(tree, rec, ctx, outside_world[fid], GROUP_STAMP)
    for w, c, persistent, kids in tier_outside:
        for f, tag, flags, data in kids:
            put_placement(tree, Rec(tag, flags, f, FORM_TAIL, data), c, GROUP_STAMP, persistent)
    persistent_refs = [(ref, cell) for ref, cell, _ in markers] + room_doors
    for r, c in persistent_refs:
        put_placement(tree, r, c, GROUP_STAMP, persistent=True)
    put_world_copies(tree, world_copies, GROUP_STAMP)

    # The description names what the plugin holds (#2993): its records, and
    # the cells and worlds copied in for the stations.
    persistent_records = [ref for ref, _ in persistent_refs]
    holds = records + ferry_cells + [want[f] for f in sorted(want)] + persistent_records
    left = [(r, w) for r in holds for w in other_server_names(r)]
    if left:
        print('')
        for r, w in left:
            print('STOP. %s 0x%07X carries the other server\'s name: %s' % (r.tag.decode(), r.fid, w))
        print('Nothing was written.')
        return 1
    keys = ['%s %s' % (r.tag.decode(), r.editor_id()) for r in holds]
    keys += ['%s ' % tag.decode() for tag, _ in copies]
    keys += ['DUNGEON ' for _ in tier_cells[:1]]
    keys += ['%s %s' % (r.tag.decode(), r.editor_id()) for r in tier_records]
    keys += ['%s ' % tag.decode() for tag, _ in outside_cells]
    keys += ['%s %s' % (r.tag.decode(), r.editor_id()) for r in outside_records]
    description, unnamed = description_of(keys)
    if unnamed:
        print('')
        print('STOP. %d record(s) the plugin would hold are of a type with no row in KINDS, so the header '
              'could not say they are here (#2993). Give the type a row. Nothing was written.' % len(unnamed))
        for key in unnamed:
            print('  %s' % key)
        return 1
    if len(description) + 1 > DESCRIPTION_MOST:
        print('')
        print('STOP. the header\'s description would be %d bytes with its end, and mod tools hold %d '
              '(#2993). Shorten the words in KINDS. Nothing was written.'
              % (len(description) + 1, DESCRIPTION_MOST))
        return 1
    # Every record of Thornswood's was among the ids checked at the start: one
    # that was not is one the pull requests' own check cannot see either.
    said = {fid for fid, _ in claims}
    unsaid = [r for r in holds if r.fid >> 24 == own_index and r.fid not in said]
    if unsaid:
        print('')
        for r in unsaid:
            print('STOP. %s %s 0x%07X is not among claimed_ids().' % (r.tag.decode(), r.editor_id(), r.fid))
        print('Nothing was written.')
        return 1
    built = len(holds) + len(copies) + len(tier_records) + len(outside_cells) + len(outside_records)
    head = header(description, header_count(tree))
    out = head + b''.join(k.bytes() for k in tree)

    print('')
    print('What it holds')
    print('  %d records this tool writes from its own numbers, %d of them Thornswood\'s' %
          (len(own), len([r for r in own if (r.fid >> 24) == own_index])))
    print('  %d house part recipes of HearthFires.esm, never listed (#2258)' % len(house))
    print('  %d recipes of the masters moved to the woodworking bench (#516)' % len(wood))
    print('  %d Dwarven scrap recipes of Skyrim.esm on no bench (#613)' % len(scrap))
    print('  %d cooking quality records (#2906)' % len(quality_made))
    print('  %d seasoned dish and recipe records (#4610)' % len(seasoned_made))
    print('  %d river water records (#4790)' % len(water_made))
    print('  %d records copied by the topics of scripts\\mods\\content_records' % len(topic_made))
    kinds = {}
    for r in want.values():
        b = struct.unpack_from('<I', dict(subrecords(r.data))[b'NAME'])[0]
        kinds[b] = kinds.get(b, 0) + 1
    print('  %d placements: %s' % (len(want), ', '.join('%d %s' % (kinds.get(b, 0), n)
                                                         for b, n in sorted(STATION_NAMES.items()))))
    print('  %d village coach driver placements' % len(driver_rows))
    print('  %d people who give a quest and trade nothing' % len(giver_rows))
    print('  %d end chests for outdoor camps Skyrim put none in' % len(camp_rows))
    print('  %d rooms of its own (the ferry cabins and the creation cellar), %d placements in them, '
          '%d creation cellar doors' % (len(ferry_cells), len(ferry_refs), len(cellar_doors)))
    print('  %d cell and worldspace records they stand in, each its winning master\'s' % len(copies))
    over = [c for (c, _, _), _ in tier_cells if (c >> 24) < own_index]
    print('  %d dungeon tier copies (#8100): %d rooms, %d records in all%s, and %d of Skyrim\'s dungeon rooms '
          'written over for who stands in their lowest tier (#8854)'
          % (len(tier_plan), len(tier_cells) - len(over), len(tier_records),
             ', and their navmesh info' if tier_navi else '', len(over)))
    print('  %d rooms of our own made from Skyrim\'s (#10494), and %d doors into them'
          % (len(own_rooms.load()['rooms']), len(room_doors)))
    print('  %d things outside a dungeon\'s rooms its tiers take out of the world (#8854), and %d worldspace and '
          'cell records they stand in' % (len(outside_records), len(outside_cells)))
    print('  the header\'s description: %s' % description.decode('ascii'))

    print('')
    print('Does it read back')
    after = list(every_record(parse(out, len(head), len(out))))
    problems = []
    twice = shared_ids(after)
    if twice:
        problems.append('two records share a form id: ' + twice)
    if len(after) != built:
        problems.append('%d records read back, and %d were built' % (len(after), built))
    if struct.unpack_from('<I', out, 4)[0] != len(head) - 24:
        problems.append('the header\'s size field does not match the header')
    if other_server_in_header(head):
        problems.append('the header carries the other server\'s name or a short form of it')
    now = dict((r.fid, r) for r in after)
    for r in records + ferry_cells + tier_records + outside_records + persistent_records:
        got = now.get(r.fid)
        if got is None or (got.tag, got.flags, got.extra, got.data) != (r.tag, r.flags, r.extra, r.data):
            problems.append('%s 0x%07X does not read back as it was built' % (r.tag.decode(), r.fid))
    if orphan_groups(tree):
        problems.append('a cell or world group is left without its record')
    problems += read_before_their_base(tree, own_index)
    # THE PLACEMENTS ARE THE STATION TABLE'S AND WHAT THE DUNGEONS TAKE OUT
    # OF THE WORLD (#8854), each in its cell, and no other.
    due = {f: (want[f], want_cell[f]) for f in want}
    due.update({r.fid: (r, c) for r, c in persistent_refs})
    due.update({r.fid: (r, c) for r, c in zip(outside_records, [c for _, c, _, kids in tier_outside for _ in kids])})
    problems += ['a placement is wrong: ' + line
                 for line in misplaced(tree, {c.fid for c in tier_records if c.tag == b'CELL'}, due)]
    # NOTHING SALVAGED (#2553), but the four kiln recipes and the pickaxe and
    # the axe, every field of which the rulebook states (the register's
    # sameByDesign says which line), and nothing the register says left
    # before #2553.
    problems += refused(after, register)
    if problems:
        for line in problems:
            print('  STOP. %s.' % line)
        print('  Nothing was written.')
        return 1
    print('  ok    %d records, every form id once, the header says %d with its %d groups'
          % (len(after), header_count(tree), header_count(tree) - len(after)))
    print('  ok    every record reads back as it was built')
    print("  ok    the %d placements are the station table's and the %d things a dungeon takes out of the world, "
          "each in its cell" % (len(want), len(outside_records)))
    print('  ok    no salvaged record, nothing retired, and no record or header carries the other server\'s name')
    sha = hashlib.sha256(out).hexdigest()
    print('  %s bytes, sha256 %s' % (format(len(out), ','), sha))

    # The last plugin is built after this one; an older copy is not evidence
    # that a reference in this build resolves.
    import importlib.util
    spec = importlib.util.spec_from_file_location('plugin_clean',
                                                  os.path.join(os.path.dirname(__file__), 'Check-PluginClean.py'))
    clean = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(clean)
    order = [name for name in clean.own_plugins.load_order(args.plugins)
             if name.lower() != 'thornswood-last.esp']
    if not clean.check_build(PLUGIN, out, args.masters, order):
        print('STOP. The masters check did not pass. Nothing was written.')
        return 1

    have = open(args.out, 'rb').read() if os.path.isfile(args.out) else None
    if args.check:
        print('')
        if have is None:
            print('  --check: there is no %s to hold it to. Nothing was written.' % args.out)
            return 1
        if have == out:
            print('  --check: %s is what this builds, byte for byte. Nothing was written.' % args.out)
            return 0
        print('  --check: %s is not what this builds:' % args.out)
        for line in differences(out, have):
            print('    %s' % line)
        print('  Nothing was written.')
        return 1
    if have == out:
        print('')
        print('  %s is already what this builds. Nothing was written.' % args.out)
        return 0
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out + '.part', 'wb') as f:
        f.write(out)
    os.replace(args.out + '.part', args.out)
    print('')
    print('  written to %s' % args.out)
    if have is not None:
        print('  it differs from what was there:')
        for line in differences(out, have):
            print('    %s' % line)
    return 0


if __name__ == '__main__':
    sys.exit(main())
