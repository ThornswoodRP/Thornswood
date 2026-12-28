# Property

A building is claimed at its door. The claim is whose it is. The deed is
the paper in a pack. Locks and keys are how the door behaves. Rent, when
a steward sets it, is what the hold is owed.

Shops, halls and palaces are buildings. Claiming one costs nothing. You
may hold more than one. A dispute about who should have it is the
court's, and the server does not pick a side.

## Contents

- [A claim](#a-claim)
- [What nobody may hold](#what-nobody-may-hold)
- [Dungeons and camps that may be claimed](#dungeons-and-camps-that-may-be-claimed)
- [City entrances, palaces and jails](#city-entrances-palaces-and-jails)
- [A jail's guards](#a-jails-guards)
- [A faction's base](#a-factions-base)
- [Giving a claim up](#giving-a-claim-up)
- [When a city falls](#when-a-city-falls)
- [When its holder dies for good](#when-its-holder-dies-for-good)
- [Storage](#storage)
  - [Storage in a house](#storage-in-a-house)
- [The deed](#the-deed)
- [Locks and keys](#locks-and-keys)
- [The master key](#the-master-key)
- [Stewards and rent](#stewards-and-rent)
- [The hold's box](#the-holds-box)
- [What a home is for](#what-a-home-is-for)
- [Upkeep](#upkeep)
- [Furniture](#furniture)
  - [A bedroll on the road](#a-bedroll-on-the-road)
- [A shop](#a-shop)
- [What is not a house](#what-is-not-a-house)
- [Word to the holder](#word-to-the-holder)
- [Where this is](#where-this-is)

## A claim

Stand at the door and look at it, or open it. From the street there is
no need to go in: a front door looked at from where you stand counts.
For the next minute, while one of that building's doors is under the
crosshair, a line names the lock key, X unless you changed it, and says
what it will do there. At a building nobody holds it says Claim, and
pressing it claims the building. Nothing is typed. The door you are at
is the building. A door looked at or opened more than a minute ago does
not count, so a door you passed on the way across town is not the one
you claim from a field.

If nobody holds it, it is yours. A building you hold offers Lock or
Unlock instead. A building somebody else holds offers nothing, and the
key does not take it off them.

A character claims one property of their own (Patrick, 26 Nov, #6894).
While you hold a building you claimed, Claim at another door is refused,
and the line says which one you hold and that the hold's steward can
grant you this one instead. More than one comes from a steward, at the
door (see Stewards and rent). A building a steward granted you is not
the one you claimed, so it does not stop you claiming one of your own,
and your own one does not stop a steward granting more. A deed carried
through the door is not a claim either: whoever presents it holds the
place, and the place counts as their own. Buildings somebody held before the rule
stay theirs until the claim lapses or a steward evicts.

The claim lapses 14 real days after the last time the holder opened one
of its doors. Living there keeps it. When it lapses, the register drops
the claim and the doors unlock. What is in the chests stays in the
chests. Rent owed on it, counted up to the day it lapsed and no further,
stays owed by the holder (#3950, see Stewards and rent).

When somebody's account is deleted at their request, the game lets go of
what their characters held at its next start (#2351): a building or a farm
they held is free, as a lapsed one is, their bed nights end, and a master key
record cut for them comes off. The drop box keeps every coin they put in, for
the hold's officers, with their name off it.

A farm plot has its own claim, made in the field, and it lapses 14 real
days after the last work on it. The two clocks use the same 14 days. A
house and the ground outside its front door are one claim (Patrick, 21
Sep: "the farm and property being one property in the code"). The
ground is written on the house's claim when it is claimed, and a field
within the farm's claim radius of that door answers to the house while
it is held, so nobody claims it in the field. Ground with no building
on it is a farm claim of its own.

So a farm on a property is part of the one claim and not a claim of
its own, and the limit counts properties only. The holder works every
plot on the ground outside its door, a granted building's included,
and claiming one there adds no claim. A plot on ground somebody else
holds is refused, and says whose it is.

The storage inside a building, and in its yard, is its holder's with it
(see [Storage in a house](#storage-in-a-house)).

## What nobody may hold

Nobody claims the cellar where new characters are made, or a chest in it
(Patrick, 23 December 2026). Nobody claims a dungeon open to visitors
either, a gate standing in one, or storage in either (Patrick, 23 December
2026). Nor a tomb, a sewer or holy ground (the ancestral tombs on Solstheim,
Nightingale Hall, the Twilight Sepulcher), a graveyard, or a gate standing in
the wild that is no building's and no hold's (Patrick, 27 December 2026,
[#9586](https://github.com/ThornswoodRP/Thornswood/issues/9586)). Those doors
offer no Claim, a claim sent anyway is refused, and a steward or staff cannot
grant them.

A place is a dungeon when the game marks its location as a dungeon, a sewer
or an animal's or a dragon's lair, whether the loot table gives it a tier or
not: the forts bandits hold, the sewers under the cities, the Midden, all of
Labyrinthian with the Tribune at its end, Blackreach, the Soul Cairn and the
Forgotten Vale. Outdoors, a chest on a dungeon's own ground is the dungeon's
too. These are not dungeons, and are claimed like any building:

- a working mine, such as Steamscorch Mine or Left Hand Mine;
- a room people live or trade in, such as the miner's house at Soljund's
  Sinkhole;
- Pinewatch, whose claim is the cabin, and a faction's Legend once it is
  cleared (see [A faction's base](#a-factions-base));
- a dungeon or camp with a claim rule of its own (the next section).

A cellar, or any room you reach only from inside one building, is part of
that building. While somebody holds the building nobody claims the room by
itself, no steward grants it, and whoever tries is told whose it is
([#9586](https://github.com/ThornswoodRP/Thornswood/issues/9586)). One
claimed by itself before that rule stays its holder's until the claim lapses
or is ended.

## Dungeons and camps that may be claimed

The designer's hold lists (17 December 2026) let some dungeons, forts and
camps be claimed, most of them only once they were cleared. Each has a row
with its rule in `game/data/dungeon-claims.json`; a dungeon with no row is
claimed by nobody. The panel at its door says the rule and how far the place
is, and a claim that is refused says what is missing.

| Place | Who claims it | After what |
|---|---|---|
| Bleakwind Basin | anybody, at a chest there | nothing |
| Rockwallow Mine | an Expert Miner | nothing |
| Dark Brotherhood Sanctuary | a party of 5 of the Dark Brotherhood | nothing |
| Fort Neugrad | a party of 5 of the Skyrim Army | nothing |
| Fort Snowhawk | a Leader of the Skyrim Army | nothing |
| Embershard Mine | an Expert Miner | one clear |
| Robber's Gorge | anybody | one clear |
| Talking Stone Camp | anybody, at a chest there | one clear |
| Kjenstag Ruins, Blizzard Rest | anybody, a chest there and not the place | one clear |
| Riverside Bandit Camp | one of the Bandits | one clear |
| Halted Stream Camp | a party of 3 of one bandit gang | one clear |
| Silent Moons Camp | a party of 4 with an Expert Blacksmith | one clear |
| Fort Fellhammer | a party of 5 | one clear |
| Wreck of the Brinehammer | a party of 2 | five clears |
| Falkreath Watchtower | a party of 2 | one clear at tier 3 |
| Hela's Folly | anybody | one clear at tier 4 |
| Bloodlet Throne | anybody | five clears at tier 4, then 24 hours |
| Cracked Tusk Keep | anybody | three clears at tier 4, then 24 hours |
| Ilinalta's Deep | a party of 2 | three clears at tier 4, then 24 hours |
| Knifepoint Ridge | a party of 3 | three clears at tier 4, then 24 hours |
| Redoran's Retreat | a party of 5 of one bandit gang | ten clears at tier 4, then 24 hours |
| Fort Dunstad | a party of 5 of one faction | one clear at tier 4, then 24 hours |
| Fellglow Keep | a party of 5 of one faction with an Expert Mage | one clear at tier 4, then 24 hours |
| Nightcaller Temple | a party of 5 of one Daedric cult | five clears at tier 4, then 24 hours |
| Shrine of Mehrunes Dagon | a party of 5 of one Daedric cult | one clear at tier 5, then 24 hours |
| Dawnstar Sanctuary | a party of 5 of the Dark Brotherhood | three clears at tier 5, then 24 hours |

Fort Greymoor is the Skyrim Army's, so nobody claims it.

- **A clear** is everything that fights there killed since the last one, with
  none of it up again: at the lowest tier the place's own rooms and its yard,
  at a higher tier that tier's rooms. An outdoor camp with tiers
  (docs/systems/dungeon-loot.md) is cleared by the enemies of the tier it runs
  at. One bandit who comes back and falls again is not a second clear, and one
  who runs from the fight for good counts as beaten. A clear at a higher tier
  counts too.
- **A party's place** is claimed by the party's leader, with that many of the
  party within a few steps. What a party of a faction or its Leader claims is
  held for the faction, as its base is. Any other is the one property its
  holder claims of their own.
- **It is one claim**, whatever number of rooms and doors it has, and the
  storage in its rooms and on its ground goes with it.
- **While it is held** nothing fights there and its doors open like a house's.
  When the claim ends it waits for its turn among the active dungeons
  (docs/systems/dungeon-loot.md), its enemies come back with that, and it has
  to be cleared again before the next claim. The giants of Bleakwind Basin,
  which has no tier, come back at once.
- **Whoever clears a place and claims it** keeps its loot until they leave it,
  as after any clear.
- **A camp outdoors** has no door, so it has no deed and no lock. Opening a
  chest there is what keeps it.
- **Where only the chest is claimed** the camp goes on around it. The chest is
  claimed once its loot is out of it, and pays nobody while it is somebody's.

### A faction a party founded

A [bandit gang, a Daedric cult or another faction a party
founded](factions.md#founding-one-from-a-party) claims by the same table.
Everybody counted is of the same one (Patrick, 27 Dec 2026, #10471).

- **A bandit camp nobody holds**, which is Halted Stream Camp or Redoran's
  Retreat, is the gang's as soon as they cleared it and claim it.
- **Riverside Bandit Camp** is claimed by one of the gang alone. It is that
  person's own property and not the gang's, so nobody takes it from them.
- **Any other place** goes to staff: Fort Dunstad, Fellglow Keep, Nightcaller
  Temple and the Shrine of Mehrunes Dagon. They clear it and claim it, and it
  is theirs once a Gamemaster, a Loremaster or the Council approves it.
- **A place somebody holds** can be taken, a camp too. As many of the gang as
  the table asks for stand in it with none of its holders, and the party's
  leader presses Claim. The holders are told at once. The gang has to keep it
  for 30 minutes, and then the request goes to staff. It stays the holders'
  until staff approve it.
  - With fewer of them in it, alive, than the table asks for it is over, and
    they start again.
  - While a holder is in it, alive, the 30 minutes stand still.
  - A restart of the server ends it.
- **A refusal** says why, and ends the request.

A faction with a Leader role in Discord claims these places as before, with no
request, once nobody holds them.

## City entrances, palaces and jails

Only the steward of the city's hold can claim an unheld gate or door that
takes you directly into the city. A steward can claim more than one entrance.
City entrances do not count against anyone's ordinary property claim.

To transfer an entrance, give its current deed to the new owner. They take
ownership when they open a door of that entrance, just as with an ordinary
deed. The new owner does not need to hold office.

A hold's palace is claimed the same way (Patrick, 7 Dec, #5969): only the
steward of its hold claims it, inside and out, it does not count against
their own claim, and it is handed over by its deed. The palace is the seat
the game marks for each hold's court (Dragonsreach, the Blue Palace,
Mistveil Keep, the Palace of the Kings, Understone Keep, the Jarl's
Longhouses of Falkreath and Winterhold, Highmoon Hall and the White Hall),
every room in it and every room you reach only from inside it, the hold's
jail aside: Windhelm Barracks opens off the Palace of the Kings and is a
jail. Raven Rock has none in the game's data.

A hold's jail is the third (Patrick, 23 December 2026): the Dragonsreach
Dungeon, the Castle Dour Dungeon, Riften Jail, Windhelm Barracks, Cidhna
Mine, Falkreath Jail, Morthal Jail, Dawnstar Jail, The Chill and The Bulwark
Jail. Only the steward of its hold claims it, it does not count against
their own claim, and its cells stay the hold's guards' to lock. Somebody who
held a jail before the rule keeps it until the claim lapses or a steward
evicts.

The rest of what is a hold's own is its steward's to claim too, and then to
give to whoever they like (Patrick, 27 December 2026,
[#9586](https://github.com/ThornswoodRP/Thornswood/issues/9586)):

- the hold's gates: a town's own gate, and one in its walls and streets that
  is nobody's yard;
- temples and Halls of the Dead;
- the rooms in a hold's walls;
- guard and army buildings, such as Falkreath Barracks and Fort Amol;
- the hold's working buildings, such as Castle Dour, the Treasury House and
  the Solitude Lighthouse;
- the home of a guild or an order, such as Jorrvaskr, the Bards College and
  the College of Winterhold. The steward claims it and gives it to its leader.

None of them counts against anybody's one property. A building's own gate, in
its fence or its yard, is no claim of its own: whoever holds the building holds
the gate. Which gate is whose is measured from the plugins
(`scripts/dev/Build-HoldPlaces.py`), and the buildings are listed in
`records/hold-places.json`.

## A jail's guards

Whoever holds a jail, or a building you have to go through to reach one,
the hold's guards still unlock it with the lock key, the way its holder
does, so a claim never locks them out of their cells (#5969). Unlocked,
it is open for everybody (#9062), and a guard does not lock it again:
that stays the holder's, a key's and the deed's.
Nobody else does. Falkreath, Dawnstar and Morthal's jails are reached
through their barracks or guardhouse, and Windhelm's through the Palace of
the Kings or the Palace Underworks.

## A faction's base

The rooms of a Legend that only certain factions fight for are claimed by
the faction that clears it, not by a person (see
[A faction's Legend](dungeon-loot.md#a-factions-legend)). Every other
dungeon on the tier table stays open to visitors unless it has a claim
rule of its own. A Legend's claim is
held by the character of the account with the faction's Leader role, and
moves to the next Leader's character when they open its door. Everybody
in the faction locks and unlocks it with the lock key, as its holder does,
and each of them going in keeps it. There is no deed. It does not count against anyone's ordinary
property claim. Nobody claims a room of such a Legend for themselves;
once it is cleared and held by nobody, a Leader of one of its factions
claims it at the door, for the faction.

A dungeon a faction claimed by its rule is held the same way (see
[Dungeons and camps that may be claimed](#dungeons-and-camps-that-may-be-claimed)).

The four halls of the College are a guild's home, which Winterhold's
steward gives to the Archmage. They have one rule more: a member of the
College opens and locks each one the Archmage holds. See
[The Archmage](magic.md#the-archmage).

## Giving a claim up

Patrick, 28 Nov (#7471): people give up their storage, their property
and their farm, and staff end anybody's. On the property page of the Esc menu, the
card of each thing you hold has Give it up. It asks twice: the first
press says what the second does, and the second gives it up. Nothing is
typed, and you need not stand there.

- A building given up ends the way an eviction ends it. Nobody holds it,
  its doors unlock, and its deed, master key and mold stop working for
  it. What is inside stays inside, keys already cut still open it, and
  rent you owed on it stays yours (#3950).
- A farm given up is ground anybody can claim. What is growing on it stays
  in the ground.
- Storage given up unlocks and opens for anybody, with what is in it left
  in it.

Staff end any of them from anywhere with `/unclaim` (see
[Staff commands](../guide/staff-commands.md#claims)): `/unclaim <person>`
says what they hold, and `property`, `farm`, `storage` or `all` after the
name ends that part, the same way as giving it up. They are told when they
are in the world, and each claim ended is a line in the staff log. Evict on
Doors and rent, under Staff, still ends the claim on a building.

## When a city falls

Patrick, 27 December 2026 (#10494): when a city falls, everybody who holds
something there loses it. It is the same in all six cities an event can take,
every time. That is every building, storage and farm on
the ground its event holds ([World events](world-events.md#what-people-had-there)),
however it was got: claimed, granted by a Steward, or a faction's.

- The claims end at once, so each of you is free to claim somewhere else.
- What was in the chests of a building, its cellar's and its yard's with
  them, and in claimed storage is taken and written down, item by item. A
  group's coffer stays the group's, behind its own lock. Furniture you set
  down stays in the building.
- A notice waits in your Inbox, in the world or not. It says what you lost,
  lists every item that was in your storage there, and says to speak with
  staff to get it back.
- Nobody can claim a building, storage or a farm there until it is over, and
  its houses are locked. Anybody inside one can walk out.

Staff give it back on Claims, under Staff, People: Lost lists what each
person had there. The things goes to their pack, or waits for them until
they are next in the world, and can be pressed once. The place gives back a
building or storage as the claim it was, so its deed and keys fit again, once
the city is free and nobody else holds it. A farm goes back the same way.
Both are lines in the staff log.

## When its holder dies for good

Patrick, 27 December 2026 (#10494): when a character dies for good, what they
carried stays where they fell, and their home is free at once, with everything
in it for whoever comes first. It is the same wherever they die, and when staff
end a character ([Death](death.md#the-soul-cairn)).

- Everything in their pack, worn or not, goes into a knapsack where they fell,
  or where they were last when they were not in the world. Anybody can open it.
- Their buildings, storage and farm are nobody's. The doors and the chests
  unlock, and nothing in them moves.
- A faction's base stays the faction's and passes to its next Leader, and a
  group's coffer stays the group's.

An admin who undoes the death with `/unpk` gives back what is still in the
knapsack, and each claim nobody else has made since. Staff see what each of
them left under Lost, on Claims.

## Storage

Storage is a container the world already has: a chest, a barrel, a sack, a
wardrobe (#7471). Look at one and, when it may be claimed, the line under
the crosshair says Claim this as your storage on the lock key, X unless you
changed it. Press it and it is yours. Nothing in it moves, and nothing is
typed.

Claiming it locks it, for everyone (#9062, Patrick, 14 Dec). Look at it
and the lock key's line says Unlock your storage, or Lock your storage
once it is open, and only you see those. Unlocked, anybody can open it,
the way anybody can walk into an unlocked house. Locked, anybody else has
to pick the lock, and a pick opens it for everybody until you lock it
again. A bench in the building it stands in does not draw from it for
anybody but you. Opening it keeps it, and it lapses
like a house: 14 real days after you last opened it, it is anybody's again,
with what is in it left in it. It is on the property page of the Esc menu with the
days it has left, and Give it up.

A character claims one storage of their own, the way they claim one
property. Storage in a palace or a jail is claimed only by the steward of
its hold, as many as they like, and none of it counts as their one
(Patrick, 23 December 2026). These are never storage:

- a chest in a building somebody holds, or in its yard, which is the
  holder's already (see [Storage in a house](#storage-in-a-house));
- a chest in any room of a dungeon, a cave or a sewer, which is open to
  whoever comes next ([Dungeon loot](dungeon-loot.md)). That is every
  room the loot table gives a tier and every interior whose location the
  game marks as a dungeon, cave, sewer, ruin, den, lair or mine, with
  nobody in it or not (#8614, Patrick, 10 December 2026);
- a trade ship's or a cart stop's crate, which opens its panel;
- a chest set down as furniture, which is the building's.

### Storage in a house

Whoever holds a building holds the storage that goes with it, with nothing
more to claim (Patrick, 23 December 2026). It opens for the holder and for
whoever has the building's key, its deed or its master key, and for nobody
else. That is every container the world has

- inside the building;
- in a room you reach only from inside it, a cellar or an upstairs, unless
  somebody holds that room by itself. A jail behind a barracks is the
  steward's all the same;
- in its yard: outdoors, within about 35 metres of one of its street doors, or
  14 inside a walled city, on about the same level, with no other building's
  door nearer (Patrick, 27 December 2026). A market stall's goods, a
  dungeon's ground and what the server sets down are nobody's yard.

If somebody had claimed one of those chests before the building was claimed,
their claim ends then. What was in the chest goes back to them, into their
pack, the next time they are in the world, and they are told why. A chest
the building's new holder had claimed stays as it is, no longer locked, and
no longer counts as their one storage.

## The deed

Claiming hands you a deed there and then, and the building's master
key with it (see The master key, below). Every building uses one book.
The name on that copy is the building and its hold: Deed to Breezehome,
Whiterun is not Deed to Honeyside, Riften. Some names are carried by more
than one building (six Halls of the Dead), so the hold is what tells them
apart, and where two in one hold share a name a number follows it, as on
a master key: Guard Barracks, Whiterun, no. 2. Newly mapped doors and rooms
carry a short site code so two nearby gates can keep distinct deeds even
when they have the same name. Keys and key molds identify the same site.
Keys and master keys sit under Keys in the inventory, beside Skyrim's
own; a mold is under Misc and a deed under Books.

What you hold is on the property page of the Esc menu: each building,
whether it is locked, the rent owed on it, and your farm with the days
it has left. The page is there once you hold something or carry a key.

The register is the record that decides the holder. It lives with the
server, not in the pack. A deed can be stolen, and carrying it through
one of the building's doors is presenting it: the building is the
carrier's from then on, sold, given or stolen alike, and the server
keeps the same deed number when the holder changes. Each new claim gets
its own deed number. If the claim lapses or staff evict the holder, the
old deed loses its authority at doors, beds and key-mold presses. An
unnumbered deed still works for an active claim made before deeds were
numbered.

A deed changing hands keeps the rent and the debt (Patrick, 27 Oct,
#3893). The building keeps the rent its steward set, at the same amount
and on the same clock, so the next rent falls due on the day it would
have. The new holder starts at nothing owed. What the old holder owed
stays theirs: the steward sees it on the Places page, the
old holder sees it on their property page of the Esc menu and at the door with
the rent, and it is paid the same ways as any rent (see Stewards and
rent). So handing the deed to another of your characters, or to a
friend, does not clear a debt.

## Locks and keys

The holder locks and unlocks it with the same key at the door. On an
unlocked door the line says Lock, on a locked one Unlock, and the key
does what the line says. Whoever carries its key, master key or deed may
turn it too. A lock is the same for everybody (#9062, Patrick, 14 Dec:
"if it's locked it should be locked for everyone"). Locked, the holder
finds it locked too until they unlock it, and anybody without a key has
to pick the lock. A pick, or a key, opens it for everybody. The server
keeps the lock, so it stays as it was left over a restart. The chat says
nothing when a lock turns, at a door, a cell, storage or a coffer: the line
at the door shows it. It still says why a lock was not turned.

A lock keeps people out and never shuts them in. The game keeps one lock
for both halves of a front door, so a house locked from the street is
locked from the hallway too. Patrick, 14 Dec: "they can exit the door but
it won't unlock it, just locked only from the outside". So anybody inside
a locked building walks out through its doors as if they were open, and
the lock stays shut behind them: only the holder, a key, the master key or
the deed unlocks it. A cell door has no such latch.

A gate has a lock of its own (Patrick, 27 December 2026: "They should all be
lockable"). A house stays open while its yard is shut, and each gate of a city
is locked by itself. A city entrance locks from the outside, and whoever is
inside still leaves. A gate that swings in the open has no inside: one standing
open is swung shut as it is locked, and it is shut from both sides. When the
claim ends the building and all its gates are unlocked.

A key comes off a key mold. A smith forges a blank mold at a forge out
of one iron ingot. Look at the door with a blank in your pack and a line
names the mold key, U unless you changed it. Press it and the blank goes
into the lock: it is that building's mold now, in the holder's pack. The
holder has to be the one pressing or be standing there.

Stamping your own mold replaces the blank in one inventory change. When
someone else supplies it, the holder's handover is checked before a failed
handover returns the exact blank to its supplier. A confirmed delivery is
kept even if its notification fails. If an outcome cannot be confirmed,
the reply asks staff to check it rather than claiming a return or trying
the handover again.

A smith carrying the mold looks at a forge, and the lock key's line says
Cut a key. It costs one iron ingot, the same as the Key in the forge's
own list, and the key goes into the smith's pack, named for the
building. The mold is kept for the next one. The key opens that
building.

A mold cuts keys only for the claim it was pressed for. Each mold
carries a number on its name, "Key mold for Honeyside, Windhelm (mold
3)", and the claim names that number and whose claim it was. When the
claim lapses, is evicted or passes to someone with the deed, its mold
cuts nothing more, and the next holder presses a new one. Pressing a new
mold replaces the old one, so a lost mold stops working once a new one
is pressed. Keys already cut still open the door.

A key can be lifted, the same as any other thing in a pack. The server
does not change which key a door wants.

## The master key

Patrick, 12 Oct, on #2254. Claiming a building hands its holder a
master key beside the deed: Master key to Breezehome, with a number
after it. Whoever carries it gets through the building's locked doors,
like a key, and turns its lock at the door, like the deed, without
being the deed. So the deed, which is what takes the house, can sit in
a chest, and the holder, or a partner they hand the master key to,
carries the master key day to day. An ordinary key still only opens.
It counts as a key for the beds too: a bed you are allowed in.

It works only while the person it was cut for holds the building. When
the claim lapses, a steward evicts, or somebody presents the deed at
the door, it opens nothing any more, so an old holder cannot lock the
new one out. Whoever holds the building after a deed is presented is
handed a master key of their own. Somebody who held a building before
master keys existed is handed theirs the next time they open one of its
doors.

A lost one is cut again at a forge, from the building's mold, by a
smith, with the holder standing there, for 2 iron ingots. A smith
carrying the mold looks at a forge, and under the lock key's Cut a key
the line has a second row, the mold key, U unless you changed it: Cut a
master key. The smith pays the ingots and the master key goes to the
holder, because it is cut for them. The new one replaces the old: the
master key cut before it stops opening anything, wherever it is.

The number is how the server tells the master key that works from an
older one: a key here is its name, and each master key is cut with the
next number, never used twice.

## Stewards and rent

A steward is whoever holds a hold's "Steward of <Hold>" Discord role,
which that hold's Jarl gives, and the Jarl of a hold keeps it as its
steward too (#2551, [Offices](offices.md)). Only a steward can evict: Places, under
Office in the Esc menu, lists every building and stall of the hold, the one whose
door they opened last on top, and Evict on its card asks before it is sent. A steward evicts and sets rent only in their own
hold (Patrick, 16 Oct, #2551): Riften's steward settles Riften's
buildings and no other's. A building's hold is the hold its doors
open onto, measured from the game's own records (see Where this
is). At another hold's door the page says whose it is and offers
nothing to press. A few buildings answer to no hold at all, and no
steward settles those.

Staff end claims and set rent at any building, those with no hold
included (Patrick, 17 Oct, #2551). Staff hold no office by being staff,
so this is not a steward's office: it is the same Evict, Set rent and
No rent on Doors and rent, under Staff in the Esc menu, for any building. Staff are who the staff commands take (the
site's staff roles and the admins),
and a press needs what a staff command needs: the chat proved who they
are and the launcher's pass is on hand. Every press is one line in the
staff log, the one the staff commands write, which the bot says in the
staff channel: who pressed, whose claim, the building and its hold, the
rent set, and when. Staff who are the Steward or Jarl of a building's
hold settle it as its steward, like anybody who keeps it.

A steward gives any place of their hold to somebody, whether somebody holds it
or not, and staff grant at any door (#6894, and Patrick, 27 December 2026,
[#9586](https://github.com/ThornswoodRP/Thornswood/issues/9586)). The card of
the place picked on the Places page has

- **Give**: it lists the people near the steward, those their Near You list
  would have, and nobody else, so whoever is given a place is there for it. The
  person gets it as their own claim would give it: a new deed number, the deed
  and the master key in their pack, the ground outside the door, and the same
  14 day lapse. The rent set on it goes on, with nothing owed yet. Whoever held
  it before loses it, and their old deed and master key stop working.
- **Take Back**, when somebody holds it: the steward holds it, with a new deed.
- **Claim**, on a place only the steward may claim that nobody holds. It waits
  until they stand at one of its doors, and says so until then.
- **Evict**: nobody holds it.

Take Back and Evict work from anywhere, and whoever holds the place need not be
in the world. They are told at once, or by a runner when they are next in the
world. What a steward gives or takes is never the one property its holder
claims of their own. A place only its steward claims is the steward's alone to
give. A staff grant is a line in the staff log, like an eviction.

Eviction ends the claim. It does not empty the house. It does not
take a key back, so a tenant who kept one can still walk in. That is a
person's problem, handled like a person. It does not end the debt
either: rent the tenant owed stays theirs (#3950).

A claim ending never ends a debt (Patrick, 27 Oct, #3893 and #3950).
When the deed goes to somebody else, a steward evicts, or the claim
lapses, whatever its holder owed, counted up to that moment, stays
owed by them. Rent is never counted past the day a claim lapses. The
steward sees it on that building's card on the Places page, the person sees it on
their property page of the Esc menu, and it is paid like any rent, below. A
steward who forgives it marks it paid.

Rent is optional. A steward picks the building on the Places page,
sets 50 and the place owes 50 gold every 7 real days, or presses No
rent and nothing more falls due. What was owed up to then stays owed
by the holder, the same way an eviction leaves it (#10986). Setting a new amount on a place that already
pays rent changes what the coming weeks cost: what is owed stays owed,
and the clock goes on. The page shows the steward who owes what there:
the holder, and anybody who held it before and still owes from then.

A hold may also tax a claimed building by the week. It is counted and paid
like rent, after the rent, and goes to the court's coffer
([Offices](offices.md#a-court-on-the-office-pages)).
Claims in the Esc menu shows the tax on each place and what is owed to each
hold.

The server counts the debt. It does not take the gold out of a pack.
Rent is handed to a steward, or put in the hold's drop box. Gold put in
the drop box pays rent owed by that person first, what they owe on a
place they no longer hold before the rest. Taking it back out makes
that rent owed again, by them.

Rent handed to a steward in person is counted with Rent paid (Patrick,
27 Oct, #3895). On the Places page, for each person who owes on
that building, the steward presses Rent paid and says how much they were
handed, which starts at all of it. What that person owes goes
down by it, never below nothing. It is one line in the hold's drop box
record, beside the box's own payments: who was handed it, by whom, how
much and for which building. Staff who press it at a door are in the
staff log too.

Nobody settles their own rent (#4866). Rent paid is not offered beside
your own name, nor beside another character of your Discord account, and
Set rent and No rent are not offered at a building you hold: the hold's
other officer, its Steward or its Jarl, or staff does it, so two people
are named. A steward who forgives a debt marks somebody else's paid,
never their own.

Paying never moves the rent clock (#3891, #3895). The next rent falls
due 7 days after the last one did, however early or late it was paid,
and taking gold back out of the box does not move it either.

## The hold's box

Each hold has one box, the drop box on the shelf of its notice board's
right post. The nine mainland towns already have a spot each, the
coordinates given for the boards, and Raven Rock's is at its inn. You
are at the box when you are within 400 of that spot. A steward of that
hold who moves the board moves the box with it. What goes in it, who
sees what, and who may take what out are on
[Notice boards](noticeboards.md), under The drop box.

There is no other box. A steward used to be able to mark any container
as their hold's box from the Esc menu. Patrick
decided on 15 Oct to retire it (#2298): a chest that was marked is an ordinary
container again, and Skyrim decides what goes in it.

A price list is not dropped in as an item. Someone with the Prices
permission in a faction or a business stands at the board and
submits the list. The guild of that hold keeps the copy. The rules
are on [Factions and businesses](factions.md) and
[Merchant's Guild](merchants-guild.md).

The number the board panel shows as paid in is the hold's ledger, a
record on the server of the fees paid at its board. A fee taken for a
notice or a job is counted on the ledger and is never in the drop box.
Nothing withdraws from the ledger except the payouts named on
[Free Skyrim Trading Company](trading-company.md), a job's reward,
which goes to whoever took the job or back to its poster, and a
letter's 15, which goes to its courier or back to its sender.
See [Notice boards](noticeboards.md), [Gold](gold.md),
[Merchant's Guild](merchants-guild.md).

## What a home is for

Your own bed is the best rest on [Exhaustion](exhaustion.md), 80 an
hour, while the place is kept up ([Upkeep](#upkeep)). A bed you are allowed in is 50. Log out lying in either and
nothing runs down while you are away, and after a night you come back
with rest full and 25 back on hunger and on thirst. A bed in an inn
or a temple nobody holds is 40 an hour, 45 with a fire in reach, and
logging out in it is the same, with 15 back instead of 25 (Patrick,
12 Oct, #2246). A bed in any other building nobody holds is nobody's
to lend: 25 an hour, or 45 with a fire in reach. Logged out there,
hunger, thirst and rest fall at half their pace and the time away takes
none below 25, and a night leaves rest at least 50. A bedroll rests
less than a bed in each of these places, 70 for your own down to 22 on
the road (Patrick, 6 Dec, #8129). The whole table is on [Exhaustion](exhaustion.md), Logging
out. A bed in a
building somebody else holds, who has not let you, is no rest at all.
Lying down in the bed is how you rest in it, and there is nothing to
type.

The holder names who may sleep there. Look at somebody inside a
building you hold, and the prompt that names them offers Let sleep
here on the key mold's key, U unless you changed it. Press it and they
may sleep in any bed of that building for one night, 8 hours from then.
Press it on them again, Stop letting sleep here, or press Stop beside
their name on the property page of the Esc menu, and the night ends
then. Anybody carrying the building's key or its deed is allowed as
well, so somebody who lives there carries a key.

The server does not sell a night. Patrick, 4 Oct: "they pay from a
regular trade and then the owner can grant bed access". The guest pays
the holder in an ordinary [Trade](trade.md), and the holder lets them
sleep there. An inn is this rule: the person who holds the inn is paid
in the trade and lets the guest sleep.

The fire in the hearth is a fire. It warms the way any fire does on
[Temperature and weather](temperature.md). A claim does not make it
hotter.

Chests and barrels in the building are storage. A claim does not add
slots. They open for the holder and for whoever has the building's key,
its deed or the master key cut for them, and for nobody else, whether the
doors are locked or not: a guest let in, or anybody who walks into a house
left unlocked, is told the chest is in a building somebody holds (#9507,
playtest 13). A guard's way through a jail's doors does not open its
chests. A chest somebody had claimed as their own storage goes with the building
(see [Storage in a house](#storage-in-a-house)). What the holder takes from
any of them is their own, and whoever else takes from one steals it (#9080).
Where a faction holds the place, everybody in it may take from its chests, and
whoever else does steals from the faction.
The server already owns containers. When a claim ends, the containers stay as
they are for the next holder.

A crafting bench in a building you hold draws from its chests (#3159,
Patrick, 22 Oct). Every chest and barrel in the building counts,
furniture chests you set down included, and only for the holder: a
guest or a partner with the master key works from their own pack. If
the building changes hands while you are at the bench, a craft that
needs the chests is refused and the bench has only what you carry.
[Professions](professions.md) says how a craft takes from them.

An outhouse or a pot would be relief for the optional meter on
[The body](body.md). That meter is not built unless a vote after the
server is fully live says to add it. Until then the server does not
treat an outhouse or a pot as furniture.

## Upkeep

A place you hold is kept up every week (#4564). Patrick, 22 Oct:
upkeep is weekly, and missing it never takes the claim away but brings a
penalty, the way an unkept home falls into disrepair. His answers of
13 Nov say what it is: the same for every building, 2 Firewood or one
minute of mending inside it.

A claim, or a steward's grant, starts a week of it. In the last 3 days
before the week runs out, the place asks for the next one: its card on
the property page of the Esc menu says when it falls due and shows Keep it up and
Mend, and opening one of its doors tells you, once an hour at most.
Inside the building, Keep it up takes 2 Firewood from your pack, and
Mend is a minute of work there. Leaving the building, or leaving the
world, before the minute is up ends the mending with nothing counted;
Mend again starts the minute over. Either one keeps the place up for a
week from when the last one ran out, so meeting it early keeps the same
day of the week.

A week not met leaves the place in disrepair until it is. Its beds rest
everybody at 50 an hour, the holder too, instead of the holder's 80
(Patrick, 13 Nov). The claim, the locks, the chests, the 14 day lapse
and the rent are as they were. Weeks missed are not owed: one Keep it
up or Mend ends the disrepair and keeps the place up for a week from
then. A deed that changes hands keeps the time, so a place in disrepair
is still in disrepair for whoever presents the deed.

## Furniture

A holder can furnish the place (#2679, the full list #9255). Every piece is
an item first: somebody makes it, anybody can sell or buy one in an ordinary
[Trade](trade.md), and setting it down uses it up. The catalog is
`game/data/furniture.json`: the pieces in it are the game's own furniture and
the two [fish tanks](classes/fisher.md) of the game's fishing plugin, sorted into
categories, and the category says who makes a piece, where, and what it takes.
The tanks are large odds and ends that take quarried stone, clay and iron.

| Made by | Where | Categories |
|---|---|---|
| [Woodwright](lists/woodworker-woodwright.md) | Woodworking bench | Seating, tables and desks, shelves and cupboards, beds, chests and containers, small odds and ends |
| [Liverywright](lists/tailor-liverywright.md) | Loom | Rugs, curtains and banners, bedrolls |
| [Platewright](lists/smith-platewright.md) | Forge | Lights, metal pieces, stone and pillars, statues and shrines, large odds and ends |
| A master of the trade that works at it | Forge, with a Smith there | Crafting stations |

A crafting station is a bench of your own: a forge, a loom, an oven, an
alchemy lab. It costs a great deal, and a Smith has to be at the forge while
it is made; a maker who is a Smith counts. One you set down opens for the
same people as any other bench of its kind. The grindstone and the armour
workbench are decoration only, as they are everywhere. The crafting menu has
a Furniture header with a group for each category. A lamp, candle or
brazier is furniture to look at: it casts no light into the room. A chest,
barrel or wardrobe starts empty and never fills by itself.

Who may arrange: the holder, and whoever the holder puts on the list from
inside the building. Nobody else has the panel at all, and neither a key, the
deed nor its master key gives it. The list ends when the building changes
hands. Everybody on it can move and pick up any piece in the building.

Inside, while you carry a piece, the inventory shows Arrange furniture on the
lock key, X unless you changed it. The panel shows the actual room, the
pieces in your pack by category, and the selected piece. Choose a piece and
aim at a surface to preview it, adjust its coordinates or rotation, then
Place. Move and Pick up are buttons in the panel and keys on a piece you look
at, tables and lights as well as chairs. Pick up puts the item back in your
pack. A chest has to be empty first, or, if its lock opens for you, one press
picks it up with everything it holds. There is nothing to type.

The panel keeps undo and redo, saved layouts by name, and a count of how many
pieces the building takes, 40 unless staff set another number for it. A saved
layout moves matching furniture, returns unused empty pieces to your pack, and
draws missing pieces from the pack if you have them. Filled containers stay in
the room. Only the catalogued, unlinked built-in tables and shelves can be
removed and restored by the panel.

Staff may arrange a home that is not theirs. Every change they make there is a
staff press and is in the staff log.

Furniture belongs to the building, not to whoever set it down. It is
still there after a restart. When a claim lapses, the holder is
evicted or the deed changes hands, it stays for the next holder, the
same as the chests that were already there, and the next holder can
move it or pick it up. Deleting or resetting a character ends their
claims and leaves the furniture where it stands. A wipe takes it with
the world.

How many pieces a building takes, how far in front of you a piece is
set, how near you have to be to move one, how long it stays in your
hands, how far one press turns it and how near the Smith stands are staff
numbers in `game/data/furniture.json`, with what every category costs.

### A bedroll on the road

Patrick, 6 Dec 2026 (#8129, answer A): a bedroll may be laid anywhere
out of doors outside a town, with no campfire needed. Out of doors,
with a bedroll in your pack, the inventory shows Lay a bedroll down on
the lock key. The panel marks everything else you carry Indoors only, and
Place lays the bedroll in front of you. Indoors and in a town it stays in your pack and the
server says why. A town is the game's own: ground whose location, or
the location it is inside, is a city or a town in the game's records
(Whiterun, Solitude, Markarth, Riften and Windhelm throughout, Riverwood,
Falkreath, Dawnstar, Raven Rock and the other towns where they stand).
A farm, a mill, a mine or a camp is not a town.

A bedroll laid on the road stays yours until you pick it up: only you
move it or pick it up, the same keys as furniture indoors. Anybody may
lie on it. It rests as a bedroll where nobody holds a roof over it, 22
an hour and 38 with a fire in reach (see
[Exhaustion](exhaustion.md)). Staff may pick up anybody's, and
that is a staff press in the staff log. The panel shows staff every bedroll
laid out of doors, with whose it is, the hold it lies in and when it goes. The lifetime of a bedroll follows its own expiry clock across server restarts. Staff can set its lifetime for future placements; the default is eight hours. The owner sees the countdown and can pick it up before expiry.

## A shop

A shop is a claimed building and a notice on the hold's board. No rank
mints a vendor, and the guild does not own the counter. Prices are
what the two people agree when they trade. Coin moves as
[Gold](gold.md) says.

A stall in a town's market is claimed the same way, for nothing, and
its keeper names the prices on it; it sells only while they stand at it.
That is [Market stalls](stalls.md).

## What is not a house

Nails, hinges, a lock, and iron fittings are refused at the forge.
They are parts for building a house, and a house here is a place
already standing. The four recipes are in
[the refused list](lists/refused.md).

The Hearthfire building rows, 487 of them, stay out of
[Cut items](cut-items.md). They are not a public craft and they are
not company wares.

## Word to the holder

Patrick, 17 Oct, decision 6B on #507. When somebody picks the lock of a
building you hold, or presents its deed at its door, you are sent word
in the world, so you can answer it through RP. Nothing is typed.

The word comes late, on purpose, so a theft is not an alarm. A runner
from the steward's office of the building's hold finds you 20 minutes
after a pick, or 10 after a deed. A building no hold covers sends word
by a neighbour. If you are away, the word waits and reaches you the next
time you are in the world.

You learn what happened, which building, and roughly when, such as
"about 3 hours ago". You also learn what the person looked like: race
and sex only, such as a Nord man. You never learn their name. That is
for RP to bring out, through a witness or the court.

The word decides nothing. No claim changes and no lock turns. Nobody is
marked or punished. The office takes no side, and a grievance is the
court's. A deed presented at the door still moves the building, as it
always has.

Limits on picks, so nobody can spam you:
- The same person at the same building counts once in 6 hours.
- A second pick before the word reaches you is added to that word, and
  the word says it happened more than once.
- You get at most 6 words of picks a day, and at most 20 wait for you.
- Word that cannot reach you within 14 days, the lapse, is dropped.

A deed's word is never held back, because it is one word for one
transfer. All of these numbers are staff data.

## Where this is

Claims, deeds, the 14 day lapse, locks, molds, keys, master keys,
stewards, eviction, rent, upkeep, the hold's drop box and furniture are in the server.
Upkeep is `upkeep.until` on each claim in the register, and `upkeepCmd`,
`landUpkeep` and `upkeepTick` in the property block (#4564). The register
is `private/property.json`, with the rent still owed by somebody who no longer holds the place
under `arrears` (#3893), and the furniture's is `private/furniture.json`, which
keeps building furniture, receipt-backed changes, claim-scoped editor grants
and layouts (the furniture block in `game/gamemode.js`). Eviction and the rent are
Places, under Office in the Esc menu, for a steward (the Steward or the Jarl
of a hold, by the Discord role); see
[Offices](offices.md). The rent owed is on that page for the steward at the
door, and on the property page of the Esc menu for the holder.

Which hold a building is in is `BUILDING_HOLD` in the property block,
written with `game\data\building-holds.json` by
`scripts\dev\Build-BuildingHolds.py` out of the plugins (#2551). A hold
is a location record (WhiterunHoldLocation and the other eight, and
DLC2SolstheimLocation for Raven Rock), and a place is in a hold when
its location's parents reach that record. A building takes the hold
of the places its doors open onto: an exterior cell's location, or its
worldspace's, or a room's own, walking through a room with none, such
as a cellar, to where its doors open. Two holds there, the building's
own location picks between them; none, the building's own location
answers. Measured 17 Oct: 828 of the 850 buildings have a hold, and all
601 that `DATA.cellToHold` names agree with it. The 22 left out (the
Soul Cairn, Apocrypha, the Forgotten Vale, Sovngarde, test and Creation
Club cells, and Misty Grove, whose only door starts disabled) open onto
places no hold's location covers, and the table says why for each. No
steward evicts or sets rent at those; staff do.

Staff at a door (#2551) are `settleAs` in the property block: a
steward of the building's hold acts as its steward, and anybody else
must be staff by the chat block's `isStaff` (`__thornswoodIsStaff`) and
pass the staff block's `unproven` on the line the press arrived on.
`staffRecord` writes the press through the staff block's `record`:
thornswood.log, and `for-bot\moderation.log` with `did` evict, rent,
norent or rentpaid, `by`, `byName`, `who`, `whoName`, `why` (the building and its
hold, and the rent set or paid), `building`, `buildingName`, `hold` and `at`.
A press is refused when that log cannot be reached.
`tests\test-2551-building-holds.js` drives it at all 850 buildings.

Skyrim and the collection's mods put 17 more buildings on Tamriel's
ground in no hold. Patrick, 17 Oct, decision 2 = B on #2551, gave them
one, and `Thornswood-Last.esp` carries it (the policy's `placeHolds` in
`game\data\last-plugin-policy.json`, built by
`scripts\mods\Build-LastPlugin.py`): Castle Volkihar's location and
Jakob's and Frederik's houses' are put in Haafingar, Nightingale Hall's
and Dayspring Canyon's (Fort Dawnguard's valley) in the Rift, with Dead
Drop Falls' put in the valley, Ironbind Barrow's in Winterhold and
Darkfall Cave's in the Reach. Three rooms have no location at all and
are given one: Oar's Rest's utility room takes Oar's Rest's, which the
mod puts in Falkreath Hold, Mossy Glen Cave the valley's, and the Lost
Hut the Reach's own. Each is a copy of the record that wins the load
order with only its parent or its location changed, so the game, the
server and this table all read the same hold. The roster's place name,
the main menu's Last location and the launcher's "last seen in", reads
the same parents and names the hold: "Volkihar Keep, Haafingar". Outdoors
it names the ground by the square of the map (#10246): "Rorikstead,
Whiterun Hold", and in the wild the hold alone.

Claiming, locking, unlocking and cutting a key are the lock key, with
nothing typed (#1637). The server writes the door's word, Claim, Lock or
Unlock, and that building's doors to the person on every door of a
building they open and again after every press, and the front plugin
draws the line while one of those doors is under the crosshair. A door
under the crosshair that no line covers is asked about (#6980): the
front plugin sends its id on the second look, and the server writes the
line when it is a building's door and the person stands within 400 units
of it, in the same cell or world, as it checks a door for the mold key.
Opening a front door from the street takes you inside, so until then the
line never came up outside a building. A look keeps no claim alive and
presents no deed; opening the door still does both. The key
sends the server what the line said and the door's id. At a forge it
sends the forge's id, and the server checks that it is one of the
forges the bench table knows and that the smith is standing at it, as
it checks a door for the mold key. The lines it sends are in
[Chat commands](commands.md), and no help names them. The property page
in the Esc menu lists each building with the rent owed on it, and the farm. Until
#1717 the page looked for that list in its own table instead of on the
panel view the server sends, so it never appeared for anybody. The
suggested answers on #1637 are what is built until Patrick answers
there: one key that locks and unlocks and says which, what you hold in
the Esc menu, the same key to claim at a door and to cut at a forge, and one iron
ingot for each key it cuts.

The master key (#2254) is one record in the content plugin, Master Key,
on the key's mesh, with no recipe, named per copy like the key. The
claim in `private/property.json` names the number it was cut with and
the profile it was cut for, and the register keeps the last number cut
(`masters`), so a number is never handed out twice. Until the server's
content plugin carries the record, a claim hands the deed alone and no
master key is cut. The line the mold key at a forge sends is in
[Chat commands](commands.md).

A bed counts only when the server saw the person press it and they
are still beside it, and the rest stops when they leave it, the night
runs out, or the holder ends it. The holder sleeps at 80. A guest of
the night, and anybody carrying the building's key, its master key
or its deed, sleeps at 50. The look prompt offers Let sleep here only to the holder, only
while the person is in the same building, and the server checks both
again when the key arrives. A night is 8 real hours from the key press
and covers every bed in that building. The property page in the Esc
menu lists tonight's guests under each place you hold, each with a
Stop. Guests are in `private/beds.json`, and each names the holder who
let them in, so a building that changes hands does not keep them.
There is no night price and no gold moves for a night. The book from
before held prices, paid nights and gold kept for holders who were
away. The prices are gone. A night already paid runs to its end as a
guest. Kept gold is handed to its holder once, the next time they are
in the world, and that is the last gold the book holds.
Outhouses and pots stay unknown until the vote on
[The body](body.md). The company payouts that
withdraw from the ledger are built: a haul's pay to its hauler, less
the company's tenth, or back to its poster. So is a job's reward, to
whoever took the job or back to its poster. A withdrawal never leaves
less on the ledger than the open letters, jobs and hauls still hold, and
what a haul holds for somebody away. The four house parts are
already refused. The drop box stands on the notice board's post, and
E on it opens its own panel (#2298). Standing at the board and clicking
it opens the board's panel. A price list is left from that
panel or from the group's Prices page. The guild average of those
copies is kept.

Word to the holder (#2680) is the property block's word section. The
server opens a lock only for somebody at it with its key or a lockpick,
and says who opened it and how through `mp.onLockOpened` (#9062), which
`picked` answers. A pick counts only when all of these hold:
- the door is a property door, not a way out and not a cell
- the building is held
- you have no key, master key or deed

Every pick is logged as `[property] word:`, with who picked it, so
staff and the court can see it. `claim()` records a deed's word for the
old holder. The limits are `game/data/property-word.json`: per kind
`on`, `delayMinutes`, `describe`, and for picks `samePickerMinutes`, plus
`bundle`, `perHolderPerDay` (0 means no limit), `maxPending`, `keepDays`
and `everySeconds`. Anything missing or wrong
there keeps the default and is logged. The words wait in the register,
`private/property.json`, under `word`, so a restart keeps them and a
wipe moves them aside. A word that has gone out is kept only while the
limits count it. `game\tests\test-2680-holder-word.js` drives all of it.

### Storage and giving a claim up

Storage and giving a claim up (#7471) are the property block's storage
section: `storage` in the register, keyed by the container's form by
plugin, with `storageLine`, `storageClaim`, `storageLock` (the holder's
lock key, #9062), `storageOpened` (the holder opening it keeps it, asked
by `onActivate`), `giveUpCmd` and
`unclaimFor`, which the staff block's `/unclaim` calls. `storageHouse` says
which held building a container goes with, `houseTakesStorage` ends the
claims on a building's storage when it is claimed or granted, and
`storageBack` gives a chest back: the register owes what was in it
(`owing`) and marks the chest under `emptied`, the chest gets the same mark
as it is emptied, and `emptiedAtStart` empties one the engine never kept
empty. `game/tests/test-10371-claim-rules.js` drives these. The rules of the
dungeons and camps that may be claimed are `game/gamemode/dungeon-claims.ts`:
`whyNot` and `mayClaim` answer for a rule, `wholeOf` makes every room and door
of a place the one building the register keys, `onDeath` counts the clears in
`private/dungeon-claims.json`, and `test-9586-dungeon-claims.js` drives it. A farm given up is
`giveUp` in the farming block. `tests/test-7471-storage-claims.js` drives
it.
