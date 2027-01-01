# Dungeon loot

A chest in a dungeon, a cave, or a sewer pays from the tier of that
place. The tier is the place's, not the person's. Walking in with a
stronger character does not raise it. Camps are not on the chest
table, and out in the world only a few hidden containers pay
([By the roads](#by-the-roads)). A bandit camp and a giant camp have no tier. A camp enemy
carries a little on the body instead.

No container in the world holds anything the world put there. A
chest, a barrel, a sack, or a cupboard starts empty, and holds only
what a person puts in it. Nothing the world placed lies on the floor
of a dungeon or anywhere else. What this pays is created by the
server, the same way a scene quest creates its reward, and goes into
the pack of the person who opened the chest. See [Gold](gold.md).

## Contents

- [The door asks first](#the-door-asks-first)
- [Active and resting](#active-and-resting)
- [A pick of tiers](#a-pick-of-tiers)
- [Outdoor camps](#outdoor-camps)
- [Three tier 1 runs](#three-tier-1-runs)
- [By the roads](#by-the-roads)
- [How many go in](#how-many-go-in)
- [Places made for one person](#places-made-for-one-person)
- [Places made for stealth](#places-made-for-stealth)
- [How a place is found](#how-a-place-is-found)
- [Omens](#omens)
- [What opens](#what-opens)
- [Worn gear](#worn-gear)
- [Champions of a tier 5 place](#champions-of-a-tier-5-place)
- [Ten Legends at a time](#ten-legends-at-a-time)
- [A faction's Legend](#a-factions-legend)
- [The lore timeline](#the-lore-timeline)
- [Spell tomes](#spell-tomes)
- [Dungeon exclusive](#dungeon-exclusive)
- [One of a kind](#one-of-a-kind)
- [Mines](#mines)
- [Bodies](#bodies)
- [Puzzles](#puzzles)
- [Traps](#traps)
- [Werewolves](#werewolves)
- [Where this is](#where-this-is)

## The door asks first

E on a door into a dungeon, a cave, or a sewer that has a tier does not
open it. A panel comes up instead (Patrick, 6 December 2026, #8088). It
names the place and says it is active. It shows the tier, out of five,
and what that tier means: how much tougher its enemies are, and how much
gold its chests hold. It says how many other
people are inside now, and how many of them are in your party. Nobody is
named. Enter goes in through that door. Turn back, or Escape, leaves the
door shut.

The tier is the one on the table below, so the panel and the chests say
the same thing. The enemies there have that tier too:

| Tier | Enemy health | Enemy damage |
| --- | --- | --- |
| 1 | as Skyrim made them | as Skyrim made them |
| 2 | a quarter more | a tenth more |
| 3 | half again | a fifth more |
| 4 | twice | about a third more |
| 5 | two and a half times | half again |

## Active and resting

Only a set number of dungeons is active at a time, and the rest are plain
caves (Patrick, 20, 23 and 27 December 2026, #9570 and #10367). While a dungeon
is active it has its enemies and its chests pay, and the door asks first.
While it rests nothing in it fights, animals included, and its chests are
empty. Its ore and plants are there as always, and its door opens like any
other door, with no panel.

- 30 dungeons of tiers 1 to 4 are active at once. Each hold has its share
  of them by how many dungeons it has, and always one at least. When one
  goes to rest, the one in that hold that has waited longest takes its turn.
- A dungeon goes to rest once a tier of it is cleared: everything that
  fights in that tier is dead. It does so at once when that tier's end chest
  has paid as well, and otherwise as the last person walks out. While
  somebody is in another of its tiers, it waits for them.
- The people inside when it was cleared keep its loot until they leave: the
  other chests and the bodies still pay them, and nothing stands up. For
  anybody who comes in after, it is resting (Patrick, 27 December 2026,
  #9587).
- When people leave without clearing it, or the last one inside loses
  their connection, it rests five minutes later. Kilkreath's end chest
  stands outside on the balcony, so people who cleared it have those five
  minutes to open it.
- One nobody goes into rests after an hour. The hour only counts down
  while nobody is inside, so it never runs out on the people in it.
- It rests for half an hour at least, and then until its turn comes and
  nobody is inside. Then its enemies are back where they stood, and its
  chests are full, ready to pay again.
- Nothing comes back before that (Patrick, 27 December 2026). While a
  dungeon is open, what was killed in it stays dead and a chest pays once,
  however long somebody stays inside.
- Guild work that names a resting dungeon can be taken all the same. It
  says the place is quiet now, has no last day, and waits for its turn.
- One that somebody claimed (docs/systems/property.md, "Dungeons and camps that
  may be claimed") rests for as long as they hold it. It is not one of the 30,
  nobody on staff can open it, and no guild work or rumour sends anybody
  there. Once the claim ends it waits for its turn like any other.

All of a place's rooms rest together, its tier copies too. A place that is
tier 5 only is not one of the 30: ten Legends are open at a time, and one
that was cleared stays as it was left. A place where nothing fights is a
plain cave always. When the server starts, a resting place is looked over
once, so what a release added to it rests with the others. A dungeon an
admin built and turned on keeps its own
cooldown. The numbers are staff settings, "rest" in
game/data/dungeon-tiers.json, and staff see how every dungeon stands in the
Esc menu under Staff, Content, Dungeons, the built ones too.

Under the list, all staff see who a dungeon's door turned away since the
server came up, and why: too few in the party, guild work not done, a sealed
Legend, no tier 1 runs left. It keeps the newest hundred, the search finds one
by name, and the server's log has every one (Patrick's design, 6 December 2026).

An admin may close or open any of them there, built or not (Patrick,
27 December 2026). It happens at once, whoever is inside: what fights is gone
or back, and nobody is moved.

- **Close Now** puts one to rest. A built one goes on its own cooldown, and a
  reward nobody has taken yet goes with it.
- **Open Now** opens one. For an hour no turn closes it to get back to 30.
- **Shut Down** closes one until an admin opens that one again. No clock, no
  turn, no Open All and no restart opens it. Another dungeon of its hold has
  its place among the 30, and no guild work or rumour sends anybody there.
  Work somebody already holds there waits. A Legend that is shut down gives
  its place among the ten to the next in the line. Opened again, either is
  open beside the others.
- **Close All** closes every one, and none opens for half an hour. Then the
  turns go on. A built one opens again after its own cooldown.
- **Open All** opens every one that is not shut down, over the 30. After an
  hour the turns bring it back to 30, a few at a time.
- **Shut Down All** shuts every dungeon there is, and any that is built or
  added while it is on. It holds over a restart. **Open Now** still opens one
  of them. **Reopen All** ends it: the turns open 30 again within minutes, and
  a built one after its own cooldown. One that was shut down by itself stays
  shut.

## A pick of tiers

Some places offer more than one tier (#8100, #8101). Patrick settled on
6 December 2026 that the tier is picked at the door, with one copy of each
tier per dungeon that is live on the server only while somebody is in it.
The places, the tiers each offers and its doors in are in
`game/data/dungeon-tiers.json`. The first ten Patrick approved offer
tiers 1 and 2; Geirmund's Hall, Kilkreath Ruins and Bleak Falls Barrow
also offer tier 3, and Bleak Falls Barrow tier 4. Labyrinthian and
Ysgramor's Tomb are tier 5 only, and Kolbjorn Barrow on Solstheim is
tier 4 only (#9928). White River Watch offers tiers 1 to 3 inside the
cave. The bandits outside belong to the camp and count separately (#9578).
Bloated Man's Grotto offers tiers 2 to 4 (#9579). It lies under the open
sky, so its rooms are a worldspace, and each tier has a copy of all of it.
Thirty-two more places offer the tiers of the designer's hold lists: seven
in Whiterun (#9582), two in Hjaalmarch (#9583), fourteen in the Pale (#9584)
and nine in Falkreath (#9585).

### The outer holds

Sixty-one places in the Reach, the Rift, Haafingar, Eastmarch, Winterhold and
on Solstheim offer tiers since Patrick approved the list on 27 December 2026
(#10508). Fifty-one offer tiers 1 and 2, twelve of those tier 3 as well, and
ten hard ones offer tiers 3 and 4 alone: Mzulft, Volskygge, Alftand, Ragnvald,
Bthardamz, Deepwood Redoubt with Hag's End, Forelhost, Avanchnzel, Fahlbtharz
and White Ridge Barrow. Each place is one row of the table, and its added
enemies and chests one list in `game/data/dungeon-added.json`, so a place can
be given the designer's own list later without touching another.

A dungeon under a city stops at the door to the city: Nchuand-Zel at
Markarth's Understone Keep, and Potema's Catacombs at Solitude's Temple of the
Divines (`endsAt`). Where Skyrim marks several bosses, only the one by the end
chest is the tier's boss, and the others stand as ordinary enemies
(`notBoss`).

Some ways inside open only through a quest of Skyrim's, a key somebody of its
story carries or a loose thing lying in the room, and none of those exist
here. The last plugin opens each of them, and the copies of its room have it
open too. `scripts/mods/quest_gates.py` lists them, with what opened each in
Skyrim. A lever, chain or plate that stands in the room still has to be used.
Angarvunde's shaft turns into steps once its lever is worked, which its floor
does not show, so its row says so (`stairs`).

### The panel at the door

At one of their doors the panel shows a button for each tier the place
offers, the lowest first and picked. The picked tier's enemies and chests
lines are shown, and who is inside that tier. Enter goes in at the picked
tier. The lowest tier is the place as Skyrim has it, and Enter goes in
through the door. A higher tier is a copy of all the place's rooms in
Thornswood-Content.esp, with everything that stands in them, its enemies at
that tier. Enter puts you in that tier's copy of the room the door opens
into, at the spot the door puts people in the original. In a party, only
the leader picks the tier; the others see it and press Ready, and the
leader's Enter takes every ready member at the door in with them. Nobody
else in the party goes in alone: once the leader is inside, a member at the
door is offered the party's tier and Enter takes them to it (#8998). A built
dungeon over the same rooms runs each tier it offers on its own too, the
lowest in the place's rooms and each higher one in that tier's copy, with its
enemy points and reward chests moved into the copy, so groups at different
tiers are in at once (Patrick, 20 December 2026). A tier whose run is resting
shows locked until it is ready. The way out of a copy leads to the place's own door
outside. The chests in a copy pay at the copy's tier, and the copy rests on
its own.

A place is every room with a tier joined to it by doors, and every room
Skyrim puts in the same location that you can walk into and that is not
another dungeon's. A door between two rooms of one place
never asks, and neither does the way out. Kilkreath is two sets of rooms:
the Temple opens onto the mountainside at both ends, and the Ruins, with
the Catacombs beyond them, through a door of their own outside. Its pick
is offered at all three doors from outside, so a tier picked at the
Temple's front door is picked again at the Ruins door (Patrick's answer A
on 13 December 2026, #8635). The Temple kept a tier 3 of its own before,
which no pick led to. A
locked door says it is locked and asks nothing. When you are no longer
at the door by the time you press Enter, you are told to press it again.

A few doors from outside only lead out of the higher tiers, and offer no
pick: from outside they open the place as Skyrim has it. Bleak Falls
Barrow's door at the top opens straight into the sanctum, past the Golden
Claw's door, so no tier is entered there (Patrick's answer A on 13
December 2026). The table lists these as `waysOut`.

Each tier caps how many enemies a place keeps, from the designer's Bleak
Falls Barrow tables, the template for every dungeon: at most 14 at tier
1 (1 or 2 a chamber), 28 at tier 2 (2 to 4), 35 at tier 3 (3 to 5) and
42 at tier 4 (4 to 6). Tier 5 takes the same step again: 49, 5 to 7 a
chamber (Patrick, 13 December 2026). A room in Skyrim holds several
chambers, so the cap is the whole place's, or each copy's own, shared
over its rooms by how many enemies Skyrim put in each.

Where Skyrim placed less than the template asks for, the place is given
the rest (#10368): enemies until each chamber holds the middle of its
tier's span, a boss where the tier has one, an end chest where there was
none, and ordinary chests until at least four containers pay. Redbelly
Mine at tier 1 had three skeevers and one knapsack, and now has eight
enemies, an end chest and two more chests. They stand in rooms Skyrim
made, on ground its own creatures walk, and are listed in
`game/data/dungeon-added.json`, which
`scripts/dev/Place-DungeonThings.py` measures. A place that already holds
enough is given nothing.

Who stands in each tier follows the same template (Patrick's answers A
on 13 December 2026). Each tier holds only the kinds it names in the
table, the place as Skyrim has it too, which the content build writes
over for its lowest tier: in a barrow, skeletons at tier 1, draugr and
skeletons at tier 2,
and bandits as well at tiers 3 and 4. Every other place has its own kinds
the same way, such as Falmer and skeevers in Chillwind Depths at tier 2.
An enemy of a kind its tier does not hold becomes one that it does, in
turn, fighting the same way (with one or two hands, a bow or magic) and
still lying in its coffin if it waited in one. The dead and the people of
a quest stay as they are.

The boss of the end chest's room is the tier's own: a draugr lord at
tier 2 in a barrow, and a bandit leader at tiers 3 and 4. Where Skyrim's
named boss is not in the game (Sigdis in Geirmund's Hall, Mikrul in
Folgunthur, the warlock of Harmugstahl, the dragon priest of Kolbjorn
Barrow), a boss of the same kind stands in its place, and Ysgramor's Tomb,
whose boss only a quest switched on, has a draugr lord. Malkoran, whom
Skyrim never marks as Kilkreath's boss, is its boss in tiers 2 and 3. The end chest of every tier with a boss has a
lock that rises with the tier: Novice at tier 2, Apprentice at tier 3, Adept
at tier 4 and Expert at tier 5, so bring a lockpick. At tier 1 the end chest
opens with no lockpick, as the template has it. The door's panel says all
three for each tier: who stands there, who guards the end chest, and its
lock.

A kind Skyrim has nobody of is made for the place. White River Watch holds
deserters of the Skyrim Army (#9578), by the designer's list: in studded
armour with iron weapons at tier 1, in scaled armour at tier 2, and in
studded, scaled, leather, steel and nordic carved armour with iron, steel
and ancient nord weapons at tier 3. Two deserter leaders guard its end chest
at tier 2, and a lieutenant and a sergeant at tier 3; both must fall before it opens.
Its tier 1 end chest has a Novice lock and opens with nobody beaten. Who
they are is in `game/data/dungeon-people.json`.

Bloated Man's Grotto is a hunting ground of Hircine's (#9579), by the
designer's list. Tier 2 has five wolves and an alpha wolf. Tier 3 has four
wolves, a spriggan and a hunting werewolf. Tier 4 has feral werewolves, one
of them guarding the end chest with a spriggan. Only silver leaves a wound
on a werewolf that does not heal ([Werewolves](#werewolves)). A Hunter
dresses the alpha wolf as they dress any wolf.

The people the designer's hold lists name and Skyrim has nobody of are made
the same way: renegades and mercenaries in Silent Moons Camp, deserters and
defectors of the Imperial army in Swindler's Den, Stormcloak renegades in
Korvanjund and Fort Fellhammer, Mythic Dawn cultists and Dremora in the
Shrine of Mehrunes Dagon with Mehrunes Dagon himself at tier 5, Boethiah
cultists on Knifepoint Ridge, and rogue assassins, Imperial Legion soldiers
and Thalmor Justiciars in the Dawnstar Sanctuary. The list has slaughterfish
in the Wreck of the Brinehammer at tier 3 as well, but none of its rooms is
under water, so it has mudcrabs, skeevers and horkers.

Three doors Skyrim keeps shut for a quest of its own are open: the Shrine of
Mehrunes Dagon's, Irkngthand's and the Dawnstar Sanctuary's Black Door.

Labyrinthian's tier 5 takes out the ward before Morokei's chamber in the
Tribune, which only a quest of Skyrim's would drop, so his chamber can be
reached. Tier 5 is the only tier that gets in, so the Tribune is one of tier
5's rooms: its enemies are tier 5's, a dragon priest stands where Morokei
stood and guards the end chest behind him, and the Legend is cleared when
nothing is left standing there either (Patrick's answer A on 13 December
2026).

## Outdoor camps

Sixteen of the designer's places stand in the open, with no door: Hamvir's
Rest, Kjenstag Ruins, Robber's Gorge, Eldersblood Peak, Skyborn Altar,
Riverside Bandit Camp, Talking Stone Camp, Yorgrim Overlook, Stonehill
Bluff, Red Road Pass, Windward Ruins, Hela's Folly, Tumble Arch Pass,
Blizzard Rest, Falkreath Watchtower and Evergreen Grove. They follow the
dungeon rules, on the real ground (Patrick, 27 December 2026, #9587):

- A camp is active or resting as a dungeon is, and is one of its hold's
  share of the 30. While it rests it is empty: nothing stands there and its
  chests pay nothing.
- About 120 m from an active camp the dungeon panel comes up by itself. The
  tier is picked there, and Enter closes the panel: nobody is moved. Turn
  back closes it too, and it comes up again only after going 200 m off and
  coming back.
- The easiest tier's enemies stand at an active camp before anybody picks.
  Picking a higher tier brings more of them, and makes those already there
  as tough as that tier. The tier can be raised only while nobody is in the
  camp and no fight has begun.
- A camp has no copies. Whoever comes while people are fighting is offered
  the tier they fight at, and shares its loot. Whoever comes after it was
  cleared finds it resting.
- Somebody who walks past without a fight leaves the camp as it was.
- Seven of them may be claimed once cleared (docs/systems/property.md,
  "Dungeons and camps that may be claimed"). The panel says so, and a claimed
  one stays empty.
- Staff see the camps in Staff, Content, Dungeons with every other dungeon.
  Inside counts everybody at the camp, the panel's distance and nearer.
  Closing one empties it and takes the panel down for those who have it up.
  Teleport puts staff on the nearest walk to the camp, just outside the
  panel's distance.

Its chests pay as the camp's tier does, the end chest once the boss is dead,
and the bodies there hold a dungeon's loot. The list is
game/data/dungeon-camps.json, and scripts/dev/Place-CampEnemies.py measures
each spot on Skyrim's own ground. What Skyrim stood at the sixteen is out of
the NPC catalogue. The server makes a camp's enemies once and keeps them, as
it does a patrol's (`game/gamemode/dungeon-camps.ts`).

## Three tier 1 runs

Tier 1 is for getting started. Each character gets three tier 1 runs,
then moves on (Patrick, 6 and 10 December 2026, #8103). It counts per
character, because a second character needs the same start the first
one did.

A run is one opening of one tier 1 place that pays you. The first take
from a chest there starts it, and it goes on until that dungeon rests, so
walking out and back in is the same run. A chest in another tier 1 place
starts another run. Once your three are used, a tier 1 chest or body pays
you nothing and says so, and stays as it was for whoever comes next. Tier 2 and up pay as before.

The door panel of a tier 1 place says how many runs you have left,
whether your run there is still going, or that they are used. You can
still go in. The runs are kept with the chests' record, so a restart does
not give one back, and a deleted character's runs go with them.

## By the roads

Dungeons are not the only place somebody who is starting finds something.
Forty-five containers near the roads and the cities hold a small find: a
tier 1 chest's pile, 2 to 5 gold and 1 to 3 common things, and never
nothing (Patrick, 6 December 2026). They are chests, strongboxes and
knapsacks Skyrim itself stands outdoors, off the path and a little out of
sight, in places where nobody hostile stands. A few have a Novice or an
Apprentice lock. None is near an outdoor camp that has tiers.

Each one pays every character once, and never again, so nobody farms them
and nobody finds one emptied by somebody else. What you leave in it waits
for you. Opening one uses none of your three tier 1 runs. What each
character has found is kept with the chests' record, so a restart does not
fill them again, and a deleted character's finds go with them.

They are listed in `game/data/dungeon-tiers.json` under `roadside`.

## How many go in

Each tier says how many it is meant for. Tier 3 is best with 2 to 4
people. Tier 4 needs 3 or more people from your party going in together, a
Legend 4 or more, and the panel says how many of you stand at the door. The
leader's Enter takes in the members at the door who are ready, so it is
refused, and says how many are going in, when fewer than that would go in
together; somebody at the door who is not in your party does not count. This
holds at every door into such a place. Decided by Patrick on 6 December 2026,
and the Legend's 4 on 27 December 2026. Tier 3 has no hard minimum: 2 to 4 is
what it recommends, and anybody may go in (Patrick, 7 December, #8107).

While enough people are fighting in there, 3 at tier 4 and 4 in a Legend,
anybody may go in and join them, in their party or not, alone too, and the
panel says so (Patrick, 27 December 2026, #9587). A leader who fell
counts those of the party still inside. A Legend that has been cleared has
nothing left to fight, so anybody walks in alone. No place gets harder or
pays more for a bigger group (Patrick, 27 December 2026).

## Places made for one person

Three small dungeons of Whiterun hold are made for one person at tier 3
(Patrick, 6 December 2026: a few special tier 3 dungeons for lone wolves,
short and led by a quest): Broken Fang Cave, Brittleshin Pass and Serpent's
Bluff Redoubt. Their other tiers are as anywhere.

At tier 3 there you go in alone. The leader of a party goes in without it,
and the door is shut to everybody else until you are out. If your connection
goes while you are inside, the place is kept for you for five minutes. If you
come back later than that, you are still where you were, and somebody else
may be in there too.

The three tell one story, in work Hulda of the Bannered Mare gives
([Guild work](quests.md)). Anybody may go in without the work.

## Places made for stealth

A few dungeons are made for stealth and escape (Patrick, 6 December 2026):
Pinewatch in Falkreath, Redoran's Retreat in Whiterun and Movarth's Lair in
Hjaalmarch, at every tier they offer. The door panel says so.

Most enemies there walk a round, from where they stood to where others
stood, and wait a few seconds at each spot. The rest keep their ground, and
so does a boss, who guards the end chest.

An enemy fights you there, as anywhere, once it sees or hears you, and loses
you after ten seconds without either. [Sight and
hearing](../NPC-SERVER-ACTIVITY.md#sight-and-hearing) has the distances. One
that has lost you goes back to its round. The end chest keeps to its own rule:
from tier 2 up its boss has to be beaten first.

## How a place is found

A place with a pick of tiers is heard of before it is found (#8113).
Every Merchant's Guild trader's panel says what talk in the shop is of
that day: one such place that is active now, in the trader's own hold, or,
in a hold with none, one of the two nearest its guild town. A dungeon that
rests is not told of, since it is empty (Patrick's design, 6 December
2026). Which one turns over each day, and
the traders of one hold do not all tell the same thing. The chest that
starts a tier 1 run holds a torn page of an expedition report naming a
place that goes down to tier 3 or deeper, the nearest first, a different
one each run. The end chest of a tier 3 holds an expedition report naming a
place with a tier 4, and the end chest of a tier 4 a page naming a Legend
that stands open, for whoever takes from it first: one of the three nearest,
another each day. Where the guild must first be asked the way in, the report
says so.

Each says where the place is: which way from its hold's guild town and
roughly how far ("a short way west of Solitude", "north-east of
Falkreath", "far to the west of Whiterun"), worked out from the place's
door outside. Each also says which tiers its door offers, or how deep its
halls go. Every tier stays offered at the door to everybody: a clue only
points (Patrick, 7 December 2026). Decided by Patrick on 6 December 2026:
places are found through the world, and the rumours are the guild
traders'.

Every hold's notice board has a paper, "Trouble in the hold". It names the
places in that hold that are active now, where each one is and the tiers its
door offers. It changes as places open and rest, and nobody pins it or takes
it down. A place that rests, one staff shut down and a Legend that waits or
was cleared are not on it. An [outdoor camp](#outdoor-camps) that is active is
on it, and the traders tell of it too. Decided by Patrick on 27 December 2026:
the traders and the boards both know.

## Omens

An omen changes a dungeon for a time (Patrick, 27 December 2026). There are
three:

- **Twice as many.** Every ordinary enemy that walks has a second one like it,
  and all of them have 60% of their health.
- **No light.** Every lamp and fire in it is out. A torch in the hand burns, and
  a little of the rooms' own dimness stays, which no lamp makes.
- **Two bosses.** The boss has a second one like it, and the end chest stays shut
  until both are dead.

Each Sunday at midnight, Mountain Standard Time, one active dungeon with nobody
inside in each hold gets one of them, for the week. The hold's place of the week
before is passed over when there is another. The three places made for stealth,
the three made for one person and a Legend are never drawn. An outdoor camp
has no omens, and neither has a place somebody claimed: one that is there when
it is claimed ends at once.

An admin puts any omen that fits on any dungeon, or takes one off, in the Esc
menu under Staff, Content, Dungeons. It takes effect once nobody is inside. What
staff put there stays until staff take it off, and the week's goes the next
Sunday, once nobody is inside. The staff log has who did it.

The end chest of a place with an omen holds a quarter more gold, never past the
most its tier's chest may hold, and one more thing of its tier. The door's panel
says what the omen is. Every guild trader of the hold talks of it, and it stands
on the notice board's paper.

Which omens fit is worked out from the place. Twice as many needs two enemies
that walk in each tier, and at least as many of those as of the ones that lie in
wait in a coffin or a wall, where a second has no room. Two bosses needs exactly
one boss in each tier, and one that walks. A place with a pick of tiers that ends
in a Legend has its omen in the lower tiers only. A place that is a Legend and
nothing else takes No light, from staff. A dungeon an admin built has none.

The second ones count with the rest: a tier is cleared when they are dead too,
and their bodies hold what the others' do. The numbers are staff settings,
"omens" in game/data/dungeon-tiers.json.

## What opens

A container pays by the room it belongs to: the room of the person who
opens it, save a place's chest that Skyrim stands outside, out in the
world. Kilkreath's end chest stands in Tamriel by the Ruins door, the way
out of the Catacombs, and pays as the Catacombs, where its boss is: the
place as Skyrim has it, tier 1, once each time it opens, whoever opens it
(#8628, #8635). Like every tier 1 end chest it opens with no lockpick.
The chests of an [outdoor camp](#outdoor-camps) pay as the camp. Any other
chest out in the world pays nothing, save the ones [by the roads](#by-the-roads). A chest outdoors is one chest for
every tier, so each of Kilkreath's tier copies has an end chest of its own
instead, on the floor beside the pedestal at the end of its Catacombs, with
its tier's lock, and it waits for Malkoran (`endChest` in the table).

A chest, an urn, a coffin, a sarcophagus, a strongbox, a coffer, a
safe, or a knapsack. An urn pays even where Skyrim left it empty, in
Kilkreath as everywhere: the designer's tables give every urn gold and
ingredients (#8635). A barrel, a sack, a cupboard, a dresser, a
shelf, or a crate does not pay. A burnt body left in the world is a
person, not an urn, and does not pay. A container somebody placed does
not pay. The world's copy of that container does.

Pinewatch's cabin has one cupboard that pays five gold and a loaf of
bread after the cabin bandit falls, once each time Pinewatch opens,
whoever opens it.

### The glow on a chest that pays

A chest that would pay you glows gold (#10368), and only you see your
glow. It goes dark once it is emptied, while its place rests, once your
three tier 1 runs are used, and on an end chest whose boss still stands,
which lights when the boss falls. What glows is decided by the same rule
that opens the list, so a dark container has nothing for you.

Opening a container shows what it holds as a list to take from: the
gold, then each thing, each with its own Take, and Take all (Patrick, 13
December 2026, #8989). What one person leaves stays in it for the next
person until the place rests. The pile is rolled the first time the
container is opened after the place opened, and kept on the server, not in
the container; Skyrim's own container window does not open. When the place
opens again, the next person to open it gets a new pile, and whatever was
left of the old one is gone. A chest has no time of its own. One with
nothing left in it says it is empty and that it fills again the next time
the dungeon opens (#8606). The end chest's
list is headed End chest, and a take from it says it came from the end
chest of the dungeon, so that it is never mistaken for an ordinary chest
near it.

### What each tier pays

Every tier pays the designer's piles, from the Bleak Falls Barrow
tables Patrick took as the baseline for every place on 10 December 2026
(#8854): "It's meant to be a template for all the dungeons" (13
December). Each tier has three: an urn, an ordinary chest, and the end
chest. The designer wrote tiers 1 to 4. Tier 5 follows the same scaling,
as Patrick asked on 13 December ("Use a similar scaling"): each number
steps up from tier 4 about as tier 4 stepped up from tier 3, and the end
chest keeps the 100 to 250 gold tier 5 had before.

| Tier | Urn gold | Chest gold | Chest goods | End chest gold | End chest gear |
| --- | --- | --- | --- | --- | --- |
| 1 | 1 to 2 | 2 to 5 | 1 to 3 | 5 to 10 | low quality |
| 2 | 2 to 3 | 3 to 6 | 2 to 3 | 10 to 20 | low quality |
| 3 | 4 to 6 | 5 to 10 | 3 to 5 | 20 to 40 | low quality |
| 4 | 4 to 10 | 10 to 20 | 4 to 6 | 50 to 100 | medium quality |
| 5 | 6 to 15 | 20 to 40 | 5 to 7 | 100 to 250 | high quality |

- An urn holds 1 or 2 alchemy ingredients (1 to 3 at tier 4, 2 or 3
  at tier 5), mostly bone meal.
- An ordinary chest holds small goods from the place's theme: food,
  drink, ore, gems, ingredients and supplies, but no weapons or armour.
- The end chest holds its own tier's pile, not the tier above's: 1 or 2
  goods (2 or 3 from tier 3, 3 or 4 at tier 5), and one piece of gear.
  Low quality is an iron weapon, a hunting bow, or hide or fur armour;
  medium adds steel weapons and armour and leather armour; high, at tier
  5, is steel, orcish, dwarven, elven, glass or ebony weapons and armour.
  The gear is the same in every theme, so a barrow's end chest holds an
  iron weapon, as the designer's table says.
- Spell tomes and burial pieces come from the end chest, never from an
  urn or an ordinary chest (#8613). The tables keep the equipment for the
  final chest. A tier 5 end chest rolls the burial piece a second time.

| Tier | Tome | Exclusive | Tomes |
| --- | --- | --- | --- |
| 1 | None | 5 in 100 | None |
| 2 | None | 9 in 100 | None |
| 3 | 8 in 100 | 14 in 100 | novice, rarely master |
| 4 | 13 in 100 | 22 in 100 | novice or master |
| 5 | 20 in 100 | 30 in 100 | novice or master, half each |

A place whose list from the designer has its own numbers pays by those
instead (#9578): the gold of its urns, chests and end chest, what its end
chest's weapon and armour are, and what its people carry. Its end chest
gives those and no tome or burial piece. White River Watch is the first:

| Tier | Urn gold | Chest gold | End chest gold | End chest gear | A deserter's body |
| --- | --- | --- | --- | --- | --- |
| 1 | 1 to 3 | 3 to 7 | 6 to 10 | an iron weapon and studded armour | 1 to 5 gold and 1 thing |
| 2 | 3 to 6 | 6 to 10 | 11 to 20 | an iron or steel weapon and a piece of scaled armour | 4 to 9 gold and 3 things |
| 3 | 5 to 9 | 6 to 12 | 15 to 35 | an iron or steel weapon and a piece of any deserter's armour | 6 to 10 gold and 4 things |

The things are a skull, an iron dagger, lockpicks and what that tier's
deserters wear, no two alike on one body. The tier 3 lieutenant also
carries the ledger [The broken oath](quests.md#dungeon-work) pays more for.

Bloated Man's Grotto (#9579) pays like this, and half of what its chests
hold is hunting goods: pelts, leather, arrows and, at tier 4, silver ingots:

| Tier | Urn gold | Chest gold | End chest gold | End chest gear | A rare piece |
| --- | --- | --- | --- | --- | --- |
| 2 | 2 to 4 | 5 to 10 | 11 to 25 | leather or scaled armour, or a steel weapon | 5 in 100, a silver weapon |
| 3 | 4 to 6 | 5 to 10 | 25 to 50 | leather or scaled armour, or a silver weapon | None |
| 4 | 10 to 25 | 30 to 60 | 70 to 150 | light or steel armour, and a silver weapon | 33 in 100: a spell tome, a silver ingot or a greater soul gem |

A werewolf there has its pelt and a piece of hunting gear on it, and a
spriggan its sap.

### The end chest and its boss

Only the end chest rolls for a tome and a dungeon exclusive, at its
tier's chances, and it awards a dungeon exclusive if its rolls produce
neither, which already gives tier 4 more than the designer's 1
in 5 chance of a rare piece. An end chest pays once each time the dungeon
opens, just like every other chest there.

From tier 2 up, the boss chest is the end chest, and it stays shut
until the boss of its room is beaten. Whoever opens it is told so, and
it pays nothing until the boss is down. How the boss
is beaten is up to them: by a fight, by stealth or by a trap. The boss
and the chest both come back when the dungeon opens again, and the chest
waits for the boss again. The boss is the actor Skyrim marks as the
place's boss, and the population cap never cuts it. A boss the world
does not hold, such as one a quest would have switched on, does not
guard its chest. Tier 1 is for scavenging, so its end chest opens for
whoever reaches it. Decided by Patrick on 6 December 2026 (#8105).

Gold is always in the pile, inside those spans. The goods are food,
drink, ore, gems, ingredients and soul gems. Lower tiers are mostly the
common supplies. Higher tiers keep those and add silver, better gems,
more of the healing ingredients, and, at the top, ebony and a grand
soul gem. The richer goods are the rarer ones. No chest below the end
chest holds weapons or armour.

These are the numbers a server starts with. An admin changes them on
Staff, World, Themes and loot: each tier's three piles (gold and how many
things) and its end chest's chances of a spell tome and a rare piece, what each theme
below gives, and which theme a place has. A new theme starts with the
common goods. The next chest that is opened pays by it, and the door
panel says it. The end chest's gear, the tome or rare piece it always
holds, and what each kind of body carries are rules and are not on the
page. What is set is kept in
`private/dungeon-loot-set.json`, with the most gold a chest was ever set
to, so a pile reserved before a tier was cut is still good. If the file
cannot be read, the rewards stop and the page says so.

### What the kind of place adds

The pile is themed by the place. Every chest keeps the common supplies,
the soul gems, and the food and ingredients, so tier 1 still pays plenty
of both. What else it holds is the place's own (the weapons, armour,
robes and jewellery below are only in the themed lists; an end chest's
gear is the designer's):

- A draugr crypt or a dragon priest's lair: silver and gold rings and
  necklaces, gems, burial salts, and Nordic weapons and carved armour
  higher up. No ore and no ordinary weapons or armour.
- A Falmer hive: Falmer weapons and armour, chaurus chitin, dwarven metal.
- A dwarven ruin: dwarven weapons, armour and metal, ore, gems.
- A vampire's lair: rings, necklaces, black and vampire robes.
- A warlock's lair: novice up to master robes, salts, gems.
- A Forsworn camp or a hagraven's nest: Forsworn weapons and armour, hide,
  bows.
- An animal den, a werewolf's lair or a spriggan grove: hide and fur armour,
  bows and arrows.
- A bandit camp or a fort: ordinary weapons and armour, ore, ingots, gems.
- A mine: ore, ingots, gems and iron.
- A sewer: daggers and leather.
- Anywhere else: the mixed pile, everything ordinary.

The type is Skyrim's own word for the place, read from its location when
the population catalogue is built; a room with none takes the type of the
enemies kept in it, and a tier copy takes its original's. A
person's body draws from the mixed pile, and any other body from its own
list ([Bodies](#bodies)). Decided by Patrick on 6 December 2026 (#8104).

No potion is in the pile. A bottle the alchemy lab brews is a new form,
never one of Skyrim's potion records, so a potion found here was one
nobody could make. Each of the ten the pile paid is an ingredient with
the same effect that a Gatherer or a Hunter gathers: imp stool, swamp
fungal pod and eye of sabre cat for healing, red mountain flower for
magicka, purple mountain flower for stamina, snowberries for fire and
glowing mushroom for shock. Decided by Patrick on 26 October 2026
(#3470).

## Worn gear

A weapon, armour or clothing found at tiers 1 to 3 is worn: between 30% and
60% of its condition, in a chest, on a body or in a container by the roads.
It says so on its name, in the list and in the pack, and whoever makes the kit
for it can mend it ([Condition and repair](durability.md)). At tiers 4 and 5 it
is as new, and a thing there is only one of is whole anywhere. Decided by
Patrick on 27 December 2026.

## Champions of a tier 5 place

A tier 5 place is cleared once (Patrick, 6 December 2026: "Once a tier 5
dungeon is completed by a group, the location is cleared", and its
rewards "make adventurers into legends with champion's titles,
reputation"). It is cleared when nothing that fights is left standing in
its tier 5 rooms: every enemy and every animal kept there, its boss among
them. The death of the last of those is the clear; a death of anything
else there is not. Everybody standing in those rooms at that moment, on their feet or
down, becomes its champion:

- the title Champion of the place, for example Champion of Labyrinthian;
- 1 renown, the reputation, for each tier 5 place they cleared.

Bringing a faction's relic back to it gives renown too ([One of a
kind](#one-of-a-kind)). Renown is counted from the titles and those deeds each
time, never kept as a sum.

Both are the character's. The look prompt and Near you on P show the
titles and the renown under the name, to a stranger too: the name stays
Stranger until you are friends, but the fame is known. Each champion is
told at the clear. The place stays cleared after that, and a later run
there makes nobody a champion. The server keeps which places are cleared
and when, and names nobody in that record.

## Ten Legends at a time

The tier 5 places are the Legends. Patrick, 6 December 2026: "There are
only ever like 10 active tier 5 dungeons in the world", and once one is
cleared, "Another tier 5 dungeon opens up." The Legends stand in a line,
the order `game/data/dungeon-tiers.json` lists them. Ten are open at once.
When one is cleared, the first in the line that never opened opens in its
place. A Legend that opened stays open until it is cleared, so a place
added to the table later waits its turn.

- **Open.** Its door offers tier 5 as any other tier.
- **Waiting.** Its door says its way in is sealed, and has no Enter. A
  death there clears nothing.
- **Shut down.** Staff closed it for now, so the next in the line opens. It
  is open again when they open it, beside the ten, and the next clear then
  opens none in its place.
- **Cleared.** It stays cleared, a restart too. Nothing that fights
  stands up again in its tier 5 rooms, and its chests do not fill again.
  One nobody had opened still pays, so its champions find what it held,
  once. Its door still lets people in, and says when it was
  cleared.

When a Legend is cleared or opens, everybody in the world is told.

A Legend can take more than one clear (#9577). Its row in
`game/data/dungeon-tiers.json` says how many and how many hours lie between
them, under legend: clears and hours. After each clear but the last, its
tier 5 is shut for those hours and then fills again, enemies and chests,
once nobody is left inside. It keeps its place among the ten until the last
clear, which closes it for good, and only the last one gives a faction's
base. The door says how many clears are left. The row may also name its
champions' title. Somebody who clears the same place twice keeps the one
title and the 1 renown.

The line today (page card q-8112-legend-line): Labyrinthian, Ysgramor's
Tomb, Snow Veil Sanctum, Raldbthar, Mzinchaleft, Dead Men's Respite,
Dimhollow Crypt, Nightcaller Temple, and the two Legends of the factions
below are the ten open; Morvunskar, Hob's Fall Cave and Korvanjund wait.
Most places in the line are a Legend only: the door offers tier 5 and no
lower tier. Where the dungeon designer also gave a place lower tiers
(Labyrinthian, Dead Men's Respite, Dimhollow Crypt and Dustman's Cairn),
both stay (Patrick, 23 Dec 2026, on the page). The designer's tiers are
open to everybody, and the Legend is a tier 5 copy of the place. Clearing
it clears that copy for good, and the lower tiers go on as before. The
rumours at the guild traders tell of no Legend that waits or was cleared.

## A faction's Legend

Patrick's design: some Legends are only for certain factions, and "the
winner takes it as base". A row in `game/data/dungeon-tiers.json` names
them under factions, by each one's member role in Discord: Volkihar Ruins
for the Volkihar Clan or the Dawnguard, and Dustman's Cairn for the
Companions or the Silver Hand (page card q-8110-faction-legends).

- **Who goes in.** Only somebody whose account holds the member, Officer
  or Leader role of one of its factions. Anybody else finds the door shut
  and is told who may go in. The site reads the roles and sends them with
  the list of who may play.
- **Who wins.** At the clear, the faction with the most of its people
  among the champions takes the place. A tie gives it to nobody. The
  timeline says which faction took it.
- **The base.** Each room of the place becomes the faction's claim, held
  the way any claim is held (see [Property](property.md)): held by the
  character of the account with the faction's Leader role, and when the
  role moves to another account, that account's character takes the
  holding over when they open its door. Everybody in the faction passes
  its locked doors, and anybody of the faction going in keeps it. There
  is no deed, since the base goes with the Leader role. It is not the
  Leader's own one property. It lapses like any claim when nobody of the
  faction goes in for two weeks.
- **Nobody else claims it.** No person claims a room of a faction's
  Legend. Once it is cleared and nobody holds it, after a tie or a lapse,
  a Leader of one of its factions claims it at the door, for the faction.
- **A base in a tier copy.** Dustman's Cairn's Legend is its tier 5 copy,
  so its base is that copy, and the cairn's one door stays open to
  everybody for tiers 1 to 3. The lock key at that door acts on the base:
  a Leader claims it there, and its people lock and unlock it there. The
  copy has no door of its own, so the server keeps the base's lock with
  its claim, and the door asks it before tier 5 lets anybody in. While it
  is locked, only the faction's people and somebody with its key go in.
  There is no door lock to pick. Opening the cairn's door keeps the base
  for the faction, as going in at a base's door does.

## The lore timeline

Patrick: "Whatever happens in these dungeons is added to the lore
timeline." Every Legend that opens and every one that is cleared is a line
on the timeline, dated by the game's calendar (the 7th of Evening Star,
4E 205), with how many cleared it and never who. The world page on the
site shows it under Legends of the age, newest first. The game server
keeps it in `private/legends.json` with the cleared and opened places, and
writes it for the site into its data folder as `lore-timeline.json`.

## Spell tomes

End chests and enemies can drop spell tomes from Tier 3 onward.
The drop pool includes novice and master tomes, Odin's as well as the
base game's (issue 9612). Apprentice, adept and expert tomes come from
other sources.

A person who is not a mage can learn from a tome only after a master
has apprenticed them, and then only a novice spell, and only two, in
one school. A tome past that stays in the pack. See
[Magic and the College](magic.md).

A mage who picks a master spell in the Esc menu needs that spell's master tome
in the pack, master rank in that school, and a spell point. The tome
is spent. Reading the tome is the other door, and that book is already
in hand. The spell one rank below is still required.

The tomes are the college spells from the base game, including
Guardian Circle. A mod spell is not in this pile.

## Dungeon exclusive

These are found on this table and nowhere else on it. They are not
the ordinary weapon pile, and they are not a company ware. The
company keeps its own goods the same way, from its own source. See
[Free Skyrim Trading Company](trading-company.md).

- Ancient Nord Amulet, from tier 1
- Ancient Nord Sword, Ancient Nord War Axe, Ancient Nord Arrow, from tier 2
- Ancient Nord Bow, Ancient Nord Helmet, Ancient Nord Armor, Ancient Nord Boots, Ancient Nord Gauntlets, from tier 3
- Ancient Nord Greatsword, Ancient Nord Battleaxe, Black Soul Gem, from tier 4

An end chest gives one of them when its exclusive roll hits, or when it
gave no tome. The world puts nothing
in a container of its own. Ordinary iron, steel, and the
rest of the gear list above are created by the chest, and the burial
set is created only from this list.

The Ancient Nord burial set is dungeon only: no bench makes any of it
(Patrick, 26 October 2026, #4676). Its weapons and amulet have no
recipe, and its helmet, armour, boots and gauntlets, which Skyrim makes
at the Skyforge, are in the cut file
([Cut items](cut-items.md)).

## One of a kind

A few items are made once in the world and never again. Each belongs to
one place at one tier, and the end chest of that place at that tier puts
it in the pile of whoever opens it first, with a line saying there is
only one. The record keeps who that was, when, and in which room. A later
clear of the same tier pays the end chest's ordinary pile only, and a
restart does not change that. After that the item is like anything else
in a pack: it can be traded, sold or kept.

| Thing | Place, at tier 5 | The faction that wants it back |
| --- | --- | --- |
| Wuuthrad | Ysgramor's Tomb | the Companions |
| Morokei, the dragon priest's mask | Labyrinthian | the College of Winterhold |
| Harkon's Sword | Volkihar Ruins | the Volkihar Clan |
| The Jagged Crown | Korvanjund | none |
| Chillrend | Snow Veil Sanctum | the Thieves Guild |

Nothing else in the world holds one, and no bench makes one. Decided by
Patrick on 6 December 2026 (#8114), and the last three on 27 December 2026.
None is stronger than what the best smiths here make. The Jagged Crown
protects as 22, the same as a Stalhrim helmet, where Skyrim has 23.

**When it lies in the chest.** Where the end chest's room has a boss, once
that boss is beaten. Where no enemy there is marked as one, once the Legend is
cleared, and until then the chest says something else is wedged in it. A
chest that has already paid gets it as well, so nobody has to wait for the
place to open again.

**It goes home after 60 days.** When whoever carries it has not been in the
world for 60 days, it leaves their pack and lies in its place's end chest
again. The lore timeline says it is lost again, everybody in the world hears
of it, and they are told the next time they come in. They keep their title.
One that was put away in a chest stays there. If the character who carries it
is deleted, it goes home at once.

**Brought back to its faction.** Whoever takes one from the chest is told
which faction would honour them for it. Trading it to somebody of that
faction gives 2 renown, once each time the thing is found, and a line on the
timeline. The faction can pay for it in the same trade.

The Golden Claw is not one of a kind. Patrick made it a Merchant's Guild
warrior quest on 10 December 2026: one claw per character, and others can
buy one so they can do Bleak Falls Barrow as well.

## Mines

A mine is on the chest table only when the population catalogue gives
that place enemies. The mines that already have a dungeon tier all
have enemies. Raven Rock Mine is tier 4. A wilderness mine with no
dungeon tier stays off. A mine that is only a bandit camp is not a
dungeon chest. Those enemies use the body pile.

## Bodies

An NPC gives only the loot Thornswood assigns: the body pile below,
the Hunter carcass table, or goods deliberately handed to that NPC by
a server system. Its plugin's pockets and death-item list do not add
gold, potions or other loot. Its inherited clothes and weapons remain
owned inside the engine so it can dress and fight, but cannot be taken,
traded or dropped. An assigned copy of the same weapon is separate and
can still be handed over. This applies alive, dead and after returning.
Nothing strips a corpse after death; the native initialization and
transfer rules prevent the extra loot at its source.

Every dead body that is not a person, and not a hunter carcass, can
be searched. The pile is rolled when that actor dies and stays on
that life. A search shows it as a list to take from, like a chest's
(#8989), and what one person leaves stays on the body for the next. If
the death was missed, the search rolls it then. Standing back up clears
it, so the next life is a new roll. A search of a body with nothing
left on it is silence.

In a room with a tier, an enemy carries what the designer's tables
give it: "1 thematic, racial or faction item" (Patrick's answer A on 13
December 2026, #8854).

- A skeleton carries some bone meal.
- A draugr carries one burial thing: bone meal half the time, otherwise
  a gem, silver or gold, or burial salts its tier reaches.
- A bandit carries its tier's urn gold and one thing from a bandit
  hideout's pile, which can be a piece of gear.
- Every other kind in the list below carries one thing from its row that
  the tier reaches.

A bandit is known by the name Skyrim gives its record, and every other
kind by its race. People who are not bandits, giants, rieklings, and
every body outside a room with a tier use the odds further down.

What a body carries fits what it was (#8604). Food comes only off
somebody who eats: a person, a giant or a riekling, whose bodies draw from
the mixed pile. Everything else has a list of its own, in a dungeon and
out of one:

- A skeleton, a draugr or a dragon priest: bone meal, silver, gold, gems
  and burial salts, and rings and necklaces as gear.
- A Falmer: chaurus chitin, ore, dwarven metal, gems and salts, and Falmer
  gear.
- A dwarven machine: dwarven metal, ingots, ore, gems, salts and soul gems,
  and dwarven gear.
- A vampire: petty soul gems, deathbell, nightshade, silver, gold, gems and
  salts, and jewellery and robes.
- A hagraven: bone meal, imp stool, deathbell, nightshade, soul gems and
  salts.
- A spriggan: mushrooms, snowberries and mountain flowers.
- An atronach, a wisp, a wraith, an ash spawn, a gargoyle and the like:
  soul gems and salts.
- Any other creature that is not a hunter carcass: bone meal and leather
  strips.

A tome comes only off a person, one of the dead, a vampire or a hagraven,
and a burial piece only off a person or one of the dead.

No body is ever empty (Patrick, 26 Nov 2026: "nothing should ever drop
nothing atleast something small or common or whatever"). A roll that
comes up with no gold and nothing else takes one common supply, so
every first search hands something over.

A bandit camp enemy or a giant camp enemy carries a little:

- 80 in 100, 1 to 6 gold
- 65 in 100, one common supply
- 8 in 100, one better supply
- 15 in 1000, ordinary gear up to steel, or a novice tome
- 2 in 1000, a master tome or a burial piece

Any other dead body is stingy, and when none of these comes up it
carries one common supply. Each of these is drawn from that body's own
list. Anything good on it is rare:

- 20 in 100, 1 to 4 gold
- 12 in 100, one common supply
- 2 in 100, one better supply
- 5 in 1000, ordinary gear up to steel, or a novice tome
- 5 in 10000, a master tome or a burial piece

A person is not searched. A hunter carcass stays on the hunter path
and is not paid again here.

## Puzzles

Skyrim's own scripts run on the server and work its puzzles, in the rooms
Skyrim made and in every tier copy of them (#8106, #9022). Each piece moves
for everybody in the room, and stands the same for anybody who comes in
later.

- A ring of a claw door, or a puzzle pillar, turns one place each press.
- The pillar puzzle's lever opens its gate when every pillar stands the
  way the room's carvings show. Pulled while any is wrong, it opens
  nothing and sets off the traps the room ties to it: in Bleak Falls
  Barrow, the four dart traps in the walls (#8493).
- A claw door's keyhole needs the claw that fits it in the presser's
  pack, and opens the door when the three rings show the claw's
  carving. Tried with the rings wrong, it sets off the traps the room
  ties to it, if it has any. Without the claw it only says so.
- The levers, chains, plates and pull bars of every other room work as
  in Skyrim: Folgunthur's (#8994), the far gate in Ysgramor's Tomb
  (#8631), the way out of Geirmund's Hall (#8607), and Harmugstahl's four
  levers with the gate behind them (#8609).
- A gate that Skyrim places open stands open, and a bridge it places
  raised is raised until its lever is pulled (#8778).

**A solved puzzle stays solved until its dungeon rests.** An open gate stays
open and a turned pillar stays turned, after a server restart too. When the
dungeon is active again, everything a script moved in its rooms is put back
as Skyrim places it, so the next group finds the puzzles unsolved (#8994).
The dungeon's own quest starts over with them (#10116): in Yngol Barrow the
lights lead the way again. Which quest belongs to which rooms is in
game/data/dungeon-quests.json.
The gate out of Yngol's chamber opens as Yngol falls. In Skyrim taking the
helmet beside Yngol opens it, and nothing lies loose here to take (#3077).
It is never done while somebody is inside: it waits until they are out.
Skyrim does the same when it resets a place.

A script that Skyrim takes off one lever, gate or trap does not run on it
(#8771). Those are the ones the room's own script works instead.

A claw lies where Skyrim puts it, and each character can take it once
(#8492): iron in Valthume, ebony in Korvanjund, ruby in Dead Men's
Respite, emerald in Reachwater Rock, glass in Forelhost, coral in Yngol
Barrow, sapphire in Shroud Hearth Barrow, and ivory in Folgunthur
(#8742). It lies there in every tier. A claw cannot be sold, dropped or
stored, and stays with the character. The Golden Claw is the exception:
a guild trader gives it ([Quests](quests.md)).

Three of them lie on a pressure pedestal, and taking the claw sets it
off, as in Skyrim. In Valthume four flamethrowers fire. In Dead Men's
Respite and Forelhost the gate further on opens for everybody and stays
open until the dungeon rests, after a server restart too.

Some gates in Skyrim open only when a quest says so, and no quest of
Skyrim's runs here. Those stand open for good (#9953): the door behind the
boss in Geirmund's Hall and in Reachwater Rock, the door into Valthume, the
pole gates into Potema's Catacombs, the door past the dig in Saarthal, the
three gates in Ustengrav that ask for a shout, the carved front over the
last door in Volunruud, the two gates past the last fight in High Gate
Ruins, the wall behind the statue and the two barriers below it in
Nightcaller Temple, the gate and boulders out of the first cave in Dimhollow
Crypt, and the rocks where a door belongs between the two halves of
Ilinalta's Deep.
Two ways no longer shut behind whoever walks through first: the door to the
last chamber in Kilkreath (#8628), and the gate behind the last fight in
Halldir's Cairn.

The round plate on the altar in Serpent's Bluff Redoubt holds the small
gate behind it open (#8589). Skyrim's own script for the plate runs on the
server: once a second it counts what stands on the plate, and while
somebody does, the plate sinks and the gate opens for everybody. Once the
plate is clear again the gate shuts. After a restart the gate is shut until
somebody steps on the plate.

## Traps

In BrittleShin Pass (tiers 2 and 3) and Labyrinthian's Chasm (tiers 2 to
5), a frost or lightning rune waits where Skyrim put one in the original
room (#10158). Each game draws the mark only when the room has loaded.
The server checks how close people are and sets off one blast for the group
at the feet of the first person within 150 units. It is set again when the
dungeon opens again. The dungeon rewards file keeps which went off, under
entries.runes.
The original rooms keep Skyrim's own traps.

A trap that is used up is whole again when the dungeon opens again, with
its puzzles, chests and enemies (#8918). An oil pool burns down and goes
out, and a hanging oil lamp an arrow brings down is gone. The server keeps
them that way for everybody (#8582) while the dungeon is open, after a
restart too. The same goes for anything else the game breaks, such as a web
somebody cut.

In a room that is no dungeon, a broken thing comes back 30 minutes after it
broke. A worked-out ore vein keeps its ore's own time everywhere.

## Werewolves

Only silver keeps a werewolf down (#9579). A blow from a silver weapon
never heals. Every other blow does: once no blow has landed on the werewolf
for 4 seconds, it mends 2% of its health a second, up to what its silver
wounds have left it. A steady fight with iron still kills it in its 14
blows, as long as the blows keep coming. Step back, and it closes up.

A silver weapon is one that carries Skyrim's silver keyword: the silver
sword and greatsword, and any other weapon made of silver. This is for the
werewolves the server runs, in dungeons and in the world. A new werewolf
starts whole. The server measures each blow the way it measures the
perks' blows, and the mending is in `game/gamemode/werewolf-wounds.ts`.

## Where this is

The roll, the rest, and the pay into the pack are in the server. The
chest places are the interiors whose names match a dungeon, a cave,
or a sewer in the population catalogue. A place the catalogue has not
named does not pay a chest. Of the camps, only the
[outdoor camps](#outdoor-camps) with tiers pay one.

This reward service runs on both servers, Main and Dev. A living human must be within 400
units. A chest's pile is saved in the private ledger, with what is left
of it, before anybody can take from it, and each take is saved there
before what was taken is queued into one inventory write. The pile
belongs to that container, shared by everyone, and survives reload. The
list is game/ui/thornswood-loot.js; its buttons send the server a take,
never a chat command anybody types.
The ledger is the only record of when a chest paid; nothing is written
on the chest itself. A body return is the same ledger, marked
as a body, with coin from 0 to 15. It is cleared when that actor stands
up. Missing or damaged private state refuses rewards. A failed save
mints nothing.

The native inventory save is asynchronous. If that write fails or is lost
in a crash after reservation, the reward can be missing. The reservation
is retained and is not automatically replayed; its exact reward is saved
for diagnosis. This prevents another payout from an uncertain write but
does not claim a durable inventory acknowledgement.
