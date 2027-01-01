# People who are not people

Actors the world placed. They are not characters. They do not wake in
a temple, they do not hold a profession, and a kill of one can be a
warrior's work. A kill of a person cannot. See
[Death](death.md) and [Warrior](professions/warrior.md).

The server must load the surviving cast and own its position, activity,
combat, death and return. The same identity is shown to everyone. Work
continues when nobody is nearby. An actor without safe navigation waits
under server authority instead of walking through a wall.

They do not speak (#9995): no greeting, no talk among themselves, no shouted
line, and no subtitle. Skyrim's own talk and the mods' is stopped in
`Thornswood-Last.esp`, where a line's quest never runs. Creatures keep their
sounds. What a trader or a driver offers is on our own panels.

## Who stays

Bandit camps, bandit ambushes, giant camps, dungeon enemies and wildlife
stay. Skeletons, draugr, wolves, bears and other hostile creatures belong
in suitable places: wilderness, caves, dungeons, sewers and encounters
beside roads. Camps are not removed to make towns smaller.

Specially named animals and enemies are cut too. Their generic species and
enemy families remain. Traders and transport workers stay as services.
Transport NPCs display their function: nine Coach Drivers, sixteen Ferry
Operators and two Ship Captains. Their original source names remain in the
catalogue for reference; server-owned display titles are applied during
admission and persist for current and later arrivals. Routes, identities and
population counts stay unchanged. The sixty guild traders display their
trade the same way: in each hold one Smith, Woodworker, Tailor, Enchanter,
Cook and Alchemist, the roster's role and the role table they trade by.
This includes named pets and dungeon bosses whose records lack the Unique flag.

An actor stays in its habitat and home region. Wolves do not roam a city
market. Bears do not populate a farmyard. Horkers belong on suitable
coasts, fish in suitable water, livestock on farms, and sewer creatures
below the streets. A road encounter stays beside its road. Returning
after death uses its home, not the nearest person or a temple.

A fight is the one time an actor leaves its home circle. Whoever hurts it,
or whomever it is already fighting, it follows anywhere in its own cell
while they are in reach; a fight only starts inside the circle, and nobody
is followed into another cell. When the fight ends it walks back into its
circle and wanders there again.

Falmer, chaurus and Dwemer machines live under the ground: in caves,
dungeons and sewers, Blackreach and the Forgotten Vale, and nowhere
else. A spot Skyrim fills from a leveled list keeps one creature, picked
once among the creatures on that list that belong where the spot is, so
the server and every game show the same creature there. A marsh spot
that could once come out as a chaurus is a spider or a troll now.
A trader or a ride stop whose looks come from a list is not drawn: what
it is comes from its own base, so it stays a trader with its own wares.

Only Merchant's Guild traders and a small, suitable animal population
belong inside city walls. Vanilla courts, priests, guards, soldiers and
other town fillers are cut. Wildlife or enemies that vanilla did not
place in the city do not belong on its streets. A dungeon or sewer under
a city is its own habitat, not permission to spawn its enemies above it.
The rule also applies to towns without a separate city worldspace.

Habitat follows the placed room's location records and their type keywords.
Display names and editor names do not classify a place: Warmaiden's is a
town shop, and the houses beside Left Hand Mine and Kolskeggr Mine are houses.
Rooms whose records lack a usable underground type have explicit CELL or
LCTN annotations in `records/npc-habitats.json`. Each annotation names a real
record and explains its habitat. An optional shared location must be that
room's actual location or one of its parents. The catalogue builder refuses
missing records, duplicate annotations, invalid types and unrelated groups.
A giant camp the dungeon designer's hold lists call abandoned has the habitat
`abandoned` there: Bleakwind Basin and Secunda's Kiss hold no giants (#9582).
Their animals stay.
This input travels with the content build through its existing `records`
input directory.

The annotations preserve the existing underground groups, caps and enemy
habitat identities, including the Ratway, catacombs and sewers. Existing
accepted kill work keeps its original targets. Correcting a town room does
not restore its cut residents or add another guild trader.

Traders you buy from and sell to. They are the merchant's guild of
the hold they stand in. The guild is these NPCs; people cannot join it.
Their prices are the average of the price
lists submitted to that hold's drop box. Their purse starts once,
and after that they buy and sell the way a person does. An empty
purse does not pay. An empty shelf does not sell. Stock is what
they have bought. See [Merchant's Guild](merchants-guild.md) and
[Custom quests](quests.md). A guild trader is handed 250 when they are
first stood up, once, and not again. Supply rewards debit this purse.
Scene rewards create the amount named on the quest, subject to its
cooldown. See [Gold](gold.md). Each hold has one recorded guild site. A later walk can move it.
Traders are not relocated by that record. See [Merchant's Guild](merchants-guild.md).
The 60 guild traders, one of each of the six roles in every hold, are listed by role, hold, place and reference in
[Merchant trader counts](merchant-traders.md).

Carriage and ferry drivers stay at stops outside city walls. They are
the workers of the hold the stop sits in. The fare is that hold's. See
[Carriages and ferries](carriages.md).

## Work hours

The kept NPCs keep hours of their own on the server's clock (#4641). It
is the same hour everybody's sky shows: the game hour is the real hour in
UTC, so a server day is a real day. A guild trader keeps its post from
8 AM to 8 PM. In those hours it stays at its stall, within a few paces of
the spot it trades from, and when the hours start somewhere else in its
range it walks back there. From 8 PM to 8 AM nothing holds it there: it
wanders its range as every other NPC does at any hour. Trading itself does not keep
the hours: a trader buys and sells whenever you reach it. A trader whose
stall the navigation cannot reach from where it stands goes on walking its
range, and the server log names it once.

When someone is near, a trader looks over its wares on every third pause
at the stall during shop hours (#9034). The server starts the same gesture
for everyone watching and ends it before the trader moves or fights. The
trader uses its usual standing spot. It can still buy and sell during the
pause. No game AI package runs for a kept NPC except the one that seats a
coach driver.

A visitor is not a trespasser. In Skyrim a shop or a house is opened to
visitors by its keeper's day, and with no such day here the game took
everybody inside one for a trespasser: its people warned them twice, then
drew their weapons. Every owned place is now a public one in the game's own
records (`scripts/mods/Build-LastPlugin.py`, step 13; #9515), so who may be
inside is said by the server's locks and claims alone. Breaking a lock in
front of somebody still turns them on you.

Thalmor patrols. 2 to 4, on the roads, at most 3 patrols, no coin.
See [The Thalmor](thalmor.md).

Animals in the hunt table, the fish, the seams, the plants, the
crops. Those are the classes, not this cast.

## What an NPC carries

Body loot comes from the server's assigned body piles and Hunter yields,
not the NPC record's pockets or death-item list. Inherited armour, weapons,
ammunition, scrolls and carried lights remain internal equipment for
appearance and combat. They cannot be taken alive or dead, sold as stock,
or dropped for somebody to pick up. Returning after death does not add a
new vanilla pile. See [Dungeon loot](dungeon-loot.md#bodies).

Nobody can pickpocket an NPC, so its pockets cannot be emptied that way
either; pickpocketing is between people only, with Skyrim's own steal
window (Patrick, 26 Nov 2026, #6622). It is called Rob (#8599). While you
sneak within reach of another person, the prompt that appears when you
look at them shows Rob (Shift+E by default). If you have yet to learn
Pickpocket, pressing it tells you which skill you need. Once you learn it
you can try again straight away. The server checks your skill and that you
are still sneaking, within 256 units and in the same place. Worn pieces stay on
their wearer, and the person robbed is told only of a take that went
through.

Deliberate assignments remain separate, even when they use the same item
as an inherited weapon. Guild purses and purchased stock still belong to
the merchant ledger. Custom guard equipment, Thalmor patrol assignments
and trade-ship crews retain their appearance and combat equipment. A
ship's cargo remains in its cargo register, not in its crew's pockets.

## Difficulty and population

Caves and dungeons have a fixed tier assigned to the place. Entering with
a stronger character does not silently raise it. The location list names
the tier, enemy families, population cap and return interval. A chest in
that place pays from the same tier. A camp enemy carries a little on the
body. Any other dead body rarely carries anything good. See [Dungeon loot](dungeon-loot.md).
The actor Skyrim marks as a place's boss is counted first, so the
population cap never cuts it: from tier 2 up the end chest waits for it.
The catalogue also gives each room with a tier the theme its chests pay
from, out of the type Skyrim gives its location (a draugr crypt, a Falmer
hive, an animal den and so on), or, where it has none, out of the enemies
kept in it (#8104).
Some places have more enemies and stronger ones. Ordinary routes and
beginner places remain usable; higher tiers are a choice, not the whole map.

Bandit camps share one bandit-camp baseline. Giant camps share one
giant-camp baseline. A giant camp can be harder than a bandit camp, but
neither kind has a ladder of tiers between its camps. Road ambushes have
small limits and a shared wait before another can pay out.

A place in the dungeon tier table is a dungeon whatever its location says,
in every room and worldspace the table names. Dawnstar Sanctuary's location
is a town, Ustengrav's a bandit camp and Ancestor Glade is open ground, and
each holds as many enemies as its tier does anywhere else. The limit is the
place's own, also where two places stand at one location (#10368).

The caps count living actors and bodies waiting to return. They do not
grow with each connection or create a second wave for each person. A
return replaces a dead identity at its home; it does not stack another
copy on its body. Return times and shared stock survive a restart.

Hunting and fishing locations list the hold, habitat, species, population
or stock, and replenishment rate. Cold coasts, rivers, lakes, forests,
marshes, farms and caves do not all supply the same animals or fish.
Some locations supply only their named species. See [Hunter](classes/hunter.md)
and [Fisher](classes/fisher.md). Enough common supplies must circulate for
food and trades; rare goods remain limited. There is no fixed gold price
on an animal, fish or item, and increasing density does not mint coin.

## Who does not stay

The jarl's court as the game wrote it, priests who are not a person,
Bethesda guards and soldiers, and other ambient town fillers are cut.
Animals are limited by suitable habitat and a shared cap; they are not
removed as a whole. Bandits and other enemies outside the city surface
stay in their proper encounters.

No NPC lives where nobody can go (#7474). A place keeps its NPCs only when
a door people can use leads into it, from Tamriel or from a world a ride
stops in (Solstheim's ferry), or onward from one of those. A door the game
starts hidden, by its own flag or by the switch it follows, leads nowhere,
since no quest here opens it. A dungeon's harder tiers have no door of their
own: the place's own door opens into them, when that tier is picked at it, so
they keep their enemies as the place does. So the realms quests take you to (Apocrypha,
Skuldafn) and rooms only a quest reaches stand empty. The Soul Cairn and
its Boneyard hold no NPC whatever door leads in: Patrick said on 28 Nov 2026
that no NPC should ever be in a place people will not be, such as the Soul
Cairn, and it is where the dead go (#7475).

The embassy's 20 are people on a roll, not actors. See
[The Imperial Embassy](embassy.md).

There are no NPC guards. A hold's guards are people in a guard role,
an office the hold sets ([Offices](offices.md)); Patrick decided on
11 October that guards are people and no NPC guard comes back (#502).
A Thalmor marker is a reason to start a fight. No bounty is added for
anything, a killing, a blow, a theft, a pickpocket or a trespass: there is
no crime gold and no stolen tag the server tracks. Theft is the rule on the site: take
something, take a good thing, leave the rest.

## Where this is

Patrick changed this policy on 1 October: preserve hostile camps,
encounters and wildlife in natural habitats, cut town fillers, limit city
animals, and implement merchant quests. The earlier instruction to remove
bandit camps is superseded. Guild sites are recorded and can move later.

Release 1.2.3 runs the population cut on both dev and main: the shared
controller, population catalogue, habitat limits and difficulty tiers are live.
Guards, courts, priests, town fillers and named creatures are not placed.
Stock controls and merchant quests are still being implemented and verified.

When the NPCs do not start, the server is closed (#4777). Without its
population the world holds every NPC of the plugins, each back after
25 seconds with a fresh body to search, and no trader. So everybody online
is told "The server's world did not start, so nobody can play on it until
staff fix it. Your character is safe. Try again later." and their session
ends five seconds later, and so does anybody who joins. The log names why
the start failed. A load whose NPCs start, after the cause is fixed, opens
it again.

No bounty for anything (#502): Patrick, 12 October, "the whole bounty
system should be removed in its entirety". The bounty was Skyrim's own
crime system in each person's game, and nothing of ours added one. Once a
game is loaded, the front plugin sets seven flags on every faction that
tracks crime, 83 of them: the six that ignore a crime against somebody of
another crime faction (murder, assault, stealing, trespass, pickpocket,
werewolf) and the one that reports no crime against the faction's own
members. The six alone still let a theft from a hold's own people, such as
picking up your own clothes in Belethor's, be charged (#6718). The list is read out
of the load order by `scripts\dev\Build-CrimeTable.py` into
`game\data\crime-factions.json`, which also lists every script that adds a
bounty or sends somebody to jail by itself (guard dialogue, quest stages)
and why none of them can. A quest stage, a line of dialogue or a scene is
judged by its quest: `Thornswood-Last.esp` stops the vanilla ones. The server
runs some scripts too, and has none of the game's functions that add, report
or pay off a crime (#8866). Escaping jail has no flag; the game adds
it only to somebody it jailed, and with no NPC guard it jails nobody.
The flags do not cover every crime: the game never asks them about trespass
(breaking a lock in front of somebody is one) or murder (#10415). So the
bounty itself is off in the engine: the fork's `NoBounty.cpp` makes the game
skip the charge for everybody, as it always did for an NPC, and store no
bounty for a script or the console. How the people around react to a crime is
not changed by that. The bounties guards post on a notice board are people's
own and have nothing to do with it.
See [Shared NPC activity](../NPC-SERVER-ACTIVITY.md) for verification.
The [population catalogue](../NPC-POPULATION.md) lists authored counts, locations,
caps and return times. Its coordinate files and the server policy come from the
same winning-record inventory.
