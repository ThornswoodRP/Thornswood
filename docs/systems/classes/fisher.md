# Fisher

A fishing pole in the pack, then press E on a set of fishing supplies
by the water. The line goes in, a fish bites, and you play the catch.
Only a Fisher can fish.

This is the fishing of the Server Mechanics package, which took the
place of our own press on the water on 21 December 2026. The fish
traps stayed.

## The cast and the catch

A fish bites 6 to 11 seconds after you press E, including the cast. Then hold the
left mouse button or Space to raise the zone, and let go to lower it.
Keep the fish inside the zone until the bar is full and it is yours.
Let the bar run empty and it escapes. A cast has a minute.

- **One person at a spot.** Someone else has to wait or walk on.
- **Five catches a spot each hour.** The hour runs from the spot's
  first catch, and the count is the spot's, for everyone.
- **A rare fish on 10 casts in 100**, 15 with a Fine pole and 20 with a
  Master pole. It is faster in the water and gives twice the fishing XP.
- **A treasure chest on 8 casts in 100.** Keep the zone on the chest
  until it opens, and land the fish too. It holds 5 to 15 gold, an
  iron ingot or a piece of firewood. The gold is new gold
  ([Gold](../gold.md)).

A cast ends if you walk off, go down or leave. The spot loses nothing.

The common fish are carp, cod, arctic char, angelfish, pearlfish,
goldfish, brook bass, catfish and salmon. The rare ones are
glassfish, spadefish, direfish, angler and tripod spiderfish. Each
catch has a weight, and your heaviest is kept in your records.

The season moves what a spot holds by a quarter, on average (#3144):
more in summer, less in winter, never nothing.

## The fishing skills

They are a Fisher's alone, on the Unlocks tab of the Skill tree
page in the Esc menu. You hold the first for nothing. Each of the
others costs 1 skill point.

| Skill | After | Fishing level | What it does |
| --- | --- | --- | --- |
| Apprentice Angler | | | Yours for nothing. You can fish |
| Steady Hands | Apprentice Angler | 1 | Opens Sea Experience |
| Wide Net | Apprentice Angler | 1 | A wider zone |
| Sea Experience | Steady Hands | 2 | A quarter more fishing XP |
| Bountiful Catch | Wide Net | 2 | Two fish on one catch in four |
| Still Waters | Wide Net | 3 | A wider zone still, and a slower fish |
| Shimmering Pouch | Sea Experience | 3 | A chest on 15 casts in 100, and 3 to 8 gold on one catch in five |
| Secrets of the Deep | Still Waters and Shimmering Pouch | 4 | 15 more rare fish in 100 casts, and 5 gold for a catch that never left the zone |

A catch gives 15 fishing XP, a rare one 30. Level 1 is 150, level 2
is 450, level 3 is 900 and level 4 is 1,500: about 10, 30, 60 and
100 catches.

Somebody who changes class loses the skills and gets their points back.

## The spots

A spot is a set of fishing supplies: the ones the free Creation Club
plugin `ccBGSSSE001-Fish.esm` stands by the water, and the ones staff
place with `/fishingspot`. The plugin's own fishing quest never runs.

Staff set what a spot holds, when it is full again, the wait for a bite,
and the chances of a rare fish and of a second one, on the Fishing page of
the Esc menu's Staff part. The gold a chest or a skill gives is not there.

Nothing of that plugin is in this repository or in any download of
ours. The launcher copies it from the person's own Skyrim folder
([Load order move](../../LOAD-ORDER-MOVE.md)). A server without it
has no spots, and the skills are not for sale there.

## The poles

50 uses, the same as the pick, the axe, and the shovel, and each
catch is one. When it breaks, a woodwright makes the next one. A new
Fisher is handed a crude pole, the same way a miner is handed a pick.

Any of the three fishes any spot, and the better ones find more rare
fish. The pole that counts is the one the catch wears, the more worn
one first. The two quest waters below still ask
for the pole of their rank: Fine through expert, Master for all of it.

## The outfit and the fish tanks

A tailor makes the plugin's fishing hat, clothes and boots at the loom, for
thread and leather, and a smith its two fish tanks at the forge, as
[furniture](../property.md#furniture) for a home. Its own rods can't be made
or found: the three poles above are the ones that fish.

## The quest waters

The pearl bed and the longfin water give a pole their catch, because
their work counts what comes out of them. They ask for the Fisher
class, the rank and the pole they always did.

Abecean longfin is not ordinary water. Its eight markers on Haafingar's
northern coast are the [longfin work](../merchant-longfin-work.md),
which the Haafingar Alchemist offers a Master Fisher with a suitable
pole. A cast there is refused until that work is taken, and the
[quests page](../quests.md) lists it.

The pearl bed is not ordinary water either. Its three oysters on the
Raven Rock coast give a pearl only while you hold the
[pearl-bed work](../merchant-pearl-bed.md), which the Solstheim
Enchanter offers an Expert Fisher with a suitable pole. One press
gives one pearl, and one taking of the work gives three at most. A
press there before the work is taken is refused, and the
[quests page](../quests.md) lists it.

The season does not move what either gives. The wait is the
table's under The trap waters. It is kept on the water, not on you:
once it is fished, it is fished for everyone until the wait is over. A
restart does not clear it ([People who are not people](../npcs.md)).

## Fish traps

A fish trap is how a Fisher works the other waters: the salmon, the
clams, the brook bass, the juvenile mudcrabs, the tripod spiderfish in
the caves and the rest. The
[fisher's list](../lists/fisher.md) shows each catch, its rank and how
many records give it. Six of the records are the new water. Of those,
only the Abecean longfin stands in the world, at eight spots on
Haafingar's northern coast. Histcarp, river betty, slaughterfish
scales, silverside perch and Cyrodilic spadetail have their records
and no spot yet. A pole takes nothing at a trap's water. A woodwright makes
the trap at novice. Set it in water of your rank or under.
Up to 3 at once. The wait is that water's rank. Collecting it is a
catch of that water. Setting it and collecting it are each one piece
of work.

How (#4655): press E on the water. With a trap in your pack the line
under the crosshair names the lock key, X unless you moved it, and
says Set a fish trap here. The lock key sets it. Pressing E there
later says how long is left, and once the wait is over the lock key
takes the trap up with the catch in it, and the trap comes back to
your pack. One trap to a water. Not in a pearl bed or the longfin
water, whose catch is a quest's. The trap's wait is its own.

A live slaughterfish is the hunter's. Nordic barnacle stays a
gatherer's plant.

A cook turns the meat into a meal. The fisher does not.

## The poles and the trap

A woodwright makes them. The fishing mod's rods do nothing here, and
its three pole recipes are cut (#1766).
The master pole does not take dragon bone. Dragon bone is cut.

| Piece | Rank | Asks for |
| --- | --- | --- |
| Crude pole | Novice | 2 firewood, 1 leather strips, 2 tundra cotton |
| Fine pole | Expert | 2 firewood, 1 leather strips, 1 steel ingot, 3 tundra cotton |
| Master pole | Master | 3 firewood, 2 leather strips, 1 steel ingot, 1 refined moonstone |
| Fish trap | Novice | 3 firewood, 2 leather strips, 1 iron ingot |

50 uses on a pole. A trap is not a pole. It is the trap above, up to
3 at once.

## The trap waters

The wait and the rank are the water's.

| Water's rank | Wait |
| --- | --- |
| Novice | 10 minutes |
| Advanced | 30 minutes |
| Expert | 1 hour |
| Master | 4 hours |

What a trap holds depends on your rank, least and most:

| Your rank | Pieces |
| --- | --- |
| Novice | 1 |
| Advanced | 1 to 2 |
| Expert | 1 to 3 |
| Master | 2 to 4 |

The season moves a trap's catch by a quarter, on average (#3144). A
trap that comes up empty is no piece of work.

One catch, one trap set and one trap emptied are each one piece of
work, whatever the yield. 100, then 250, then 600.

## The catch laid out in Windhelm

Fish laid out and hung up in Windhelm (three records in
WindhelmSSE.esp) are the fisher's. They are taken by hand, so no pole
is asked. They are novice, wait the novice water's 10 minutes, and give
the novice catch, one of whatever fish the record's own list holds.

## What you are handed

1 in Vigor (+10% stamina recovery).

## What you cannot do

You cannot dress a live slaughterfish. That is the hunter's. The egg
nest is yours, by trap.

## Where this is

`game/gamemode/fishing.ts` holds the cast, the catch game, the spots
and their numbers. The page plays the game and sends what was held;
the server plays the same steps again and decides. The skills are
unlocks in `game/gamemode/progression.ts`, the page is
`game/ui/thornswood-fishing.js`, and the rod in the hand is in
`game/plugins/thornswood-front.js`. The traps and the quest waters are
in `game/gamemode/scripted-activators.ts`. A quest water's wait and a
spot's count are kept on the reference and kept through a restart (#1413).

Of the new water, the eight longfin spots are placed, as quest sites in
Thornswood-Content.esp, and the other five catches are records with no
placement. The poles and the trap are Woodwright recipes at the ranks
above.
