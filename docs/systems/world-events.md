# World events

Patrick, 21 December 2026: the undead uprising and the cities held by enemies
ship to Main in full, but each stays off until an admin switches it on as an
event in Staff World, on Main and on Dev (#9721, #9722).

## Contents

- [The events](#the-events)
- [What an event is](#what-an-event-is)
- [Where the numbers come from](#where-the-numbers-come-from)
- [On and off](#on-and-off)
- [What people had there](#what-people-had-there)
- [An event you can die for good in](#an-event-you-can-die-for-good-in)
- [An event with a story](#an-event-with-a-story)
- [Rooms and hatches of our own](#rooms-and-hatches-of-our-own)

## The events

| Event | Who holds it | Its groups |
| --- | --- | --- |
| The undead uprising | draugr, skeletons, ghosts and necromancers | 20 groups of four at dungeon doors |
| The undead at the dungeon doors | the same undead | 39 groups of three, one outside each other undead dungeon |
| The undead on the roads | the same undead | 45 groups of three, five on each hold's roads |
| Markarth held by the Forsworn | the Forsworn | its streets, Understone Keep, the Silver-Blood Inn, the Temple of Dibella |
| The Siege of Markarth | the Forsworn, a Briarheart cult, bandits and mercenaries | the road, the camp and the walls outside, the streets, Understone Keep, the Temple of Dibella, the Silver-Blood Inn, the treasury, Cidhna Mine, the Warrens, the Abandoned House and the Guard Tower |
| Riften held by the Black-Briar group | the Black-Briar group's hired muscle | its streets, Mistveil Keep, the Bee and Barb, the Temple of Mara |
| Falkreath held by the undead | the undead and the Black Worm cult | its streets, the Jarl's Longhouse, Dead Man's Drink |
| The Cleansing of Falkreath | the undead, necromancers and cultists of Peryite | the forest round the town, its edge, its streets and graveyard, the Jarl's Longhouse, Dead Man's Drink, the temple of Arkay, the jail, the Hall of the Dead and the Catacombs |
| The Lich-King of Falkreath | somebody who took Peryite's offer, and the undead left there | the same town; it begins with the cleansing's other ending |
| The Vampire Master at Castle Volkihar | nobody; one guest | Castle Volkihar's hall, once one of the clan has talked him into going |
| Winterhold held by necromancers | necromancers and warlocks | its street, the Jarl's Longhouse, the Frozen Hearth, and the College's Hall of Countenance and Hall of Attainment |
| Whiterun held by its corrupt court | the undead, necromancers in Dragonsreach | its streets, Dragonsreach, the Bannered Mare, the Temple of Kynareth |
| Morthal held by the undead | the undead | its streets, Highmoon Hall, the Moorside Inn |

Solitude, Dawnstar and Windhelm are never held: they are the starting
cities. The Cleansing of Falkreath (#10494) and the Siege of Markarth (#9581)
are the Storyteller's Legends, and their members fight at tier 5, as do the
Lich-King's. The undead groups stand in the four undead areas of Patrick's map:
Hjaalmarch, west Whiterun hold, the Pale and Winterhold border, and Falkreath
hold, five in each. The members of every other event fight at tier 2, the
designer's difficulty.

Patrick, 22 December, C on the Storyteller's layout: both. The map's groups
stay, and the Storyteller's are added as two events of their own: a few
undead outside every other dungeon Skyrim marks as undead, and five small
groups on the roads of each of the nine holds. The Storyteller's mod for it,
Zombie Apocalypse Lite, is not used: its zombies are the Creation Club's
(`ccbgssse003-zombies.esl`), and it changes how long every cell takes to
respawn.

## What an event is

`game/data/world-events.json` lists the events. Each has:

- its groups: up to eight points in one world, each with the record its
  member is made from;
- its leash, the tier its members fight at, and how long a body lies;
- its locks: the buildings nobody can claim while it is on, and the holds
  whose city it holds;
- for a held city, its ground: the worldspaces that are the city throughout,
  and the squares of Tamriel that are its;
- `takes`, for a held city that ends what people hold there. Every event that
  holds a city has it;
- `apart`, for a story told once: "every event on" leaves it off, and only its
  own switch puts it on;
- `forGood`, for an event a character can die for good in: where, at which
  doors it asks, its words, and whether a death ends the character at once
  (`ends: "death"`) or when the event's own story settles it (`"over"`);
- `quest`, for an event with work to give: the party it needs, the factions one
  of them has to be in, and `back`, for a try nobody is left in;
- `props`, the things of its own it puts in the world: a camp, an altar, a chest;
- `loot`, its chests: the end chest and `more`, each with the word that opens it
  and a `lock`;
- `lich`, for an event that belongs to somebody who took another event's offer;
- `gold`, the least and the most a member's body holds. Without it a body holds
  what a body of its tier holds in a dungeon.

A group can also have a `tier` and a `leash` of its own, `names` for its
members, the kind of `body` they leave where their race does not say it, and:

- `watch`: one of its members starting a fight with a person raises the
  event's alarm;
- `when: "alarm"`: it stands only once the alarm is raised;
- `helps`: its members fight beside people, against the event's own;
- `place`: where `scripts/dev/Place-EventGroups.py` stands its members, on the
  ground they can walk on. Run it after changing one.

## Where the numbers come from

Measured on 21 December from Skyrim.esm and the four masters after it, and
from `game/data/building-holds.json`:

- A city's ground and buildings are the game's own town line: the places
  whose location reaches the city's town location (MarkarthLocation and the
  rest) through its parents. The College of Winterhold is its own location
  in the game, outside the town; Patrick decided (21 December) that it is held
  with Winterhold, so its buildings, its ground and its people go with the
  town's. Places another plugin adds with a
  location of its own that is not in the masters (the Skyrim Sewers mod's
  sewers under Markarth and Whiterun, and the vaults under Rethan Holdings in
  Riften) are held only when another of their doors opens into the city.
- A city's street points are where the game's own city guards stood, and its
  hall points where the game's own people of each hall stood.
- An undead group stands round the spot the game puts anybody on who leaves
  the dungeon by its door (the XTEL of its inside door), 160 units out and 48
  up, so nobody stands inside the rock.
- The members of the two Legends stand on the walkable ground round a middle
  picked for each group (`scripts/dev/Place-EventGroups.py`).
- The dungeons outside which undead stand are those Skyrim marks as a
  dungeon and as a draugr crypt, a dragon priest's lair, a vampire's lair or a
  warlock's lair (65), less those the map's groups already hold and those
  with no door onto Tamriel: 39. Three stand round the same landing spot.
- A road group stands round one of the spots where Skyrim stands its
  wandering creatures (placed LvlAmbientCreatures, 624 in Tamriel). A spot's
  hold is the hold of the nearest map square Skyrim names a location for,
  within two squares, and a spot two holds are that near is left out. Five a
  hold are picked as far from each other as they go, and 2500 units or more
  from any dungeon group.

## On and off

- Every event starts off. An admin switches each on or off on the Events tab
  of Staff World (Esc, Staff, World, Events), or every event at once with the
  two buttons at the top. Each switch is in the staff log.
- Switched on, every member of its groups stands at its point, and its
  buildings cannot be claimed or granted.
- While a city is held, the houses in it are locked (Patrick, 28 December
  2026), and no pick opens them. The halls the event's enemies stand in, the
  city's gates and the dungeons under it stay open. Anybody inside a locked
  house walks out through its door, and it stays locked behind them. Each door
  is as it was before once the city is free.
- A held city's own people die when it is taken: its traders, its carriage
  driver and its town animals leave the world. Freeing the city does not bring
  them back; people take the city over (Patrick, 21 December). An admin can
  bring them back from the Events tab while the city is free, for Dev to test
  again.
- While a city is held, its door in the creation cellar is shut and says so,
  and nobody new arrives there.
- Nobody wakes in a held city either. A death in its hold wakes at the nearest
  temple or Hall of the Dead in a city that is free, and `/stuck` picks its
  temple the same way ([Death](death.md#the-temple)).
- An event that takes homes says on its button how many claims it ends.
- A member killed lies its body time and is then gone until the event is
  switched off and on again.
- When the last member of a run falls, or an event's story is won, people have
  cleared it, and the server suggests the next war stage on the War stage card
  for staff to confirm ([The Thalmor](thalmor.md) says how). Switching an event
  off suggests nothing.
- A city is held by one event at a time. The story of a city takes it over from
  the plain hold in one press, and the button says so. While a story holds a
  city, the plain hold waits and "Switch every event on" leaves it off.
- Members of one event never fight each other, whatever their kinds do in the
  game: necromancers stand among draugr, cultists of Peryite among both, and
  bandits and mercenaries among the Forsworn.
- An alarm lasts until the event is switched off, over a restart too, and the
  Events tab says that somebody was seen.
- A boss can hide: as the alarm is raised it goes to its hiding place, once,
  and only while nobody is in its room.
- A boss can lean on others: each of them that falls takes a part of its health
  and of its blows, from that moment until the event is switched off.
- An event can spread the plague ([Disease](disease.md#the-plague)): by its own
  sick, on its ground, and from one person to another. It ends with the event.
- A member's body can be searched once, and holds what a body in a dungeon of
  the event's tier holds.
- Switched off, every member is taken out of the world, and its buildings and
  cities open at once.
- The state is kept in `private/world-events.json`, so a restart keeps it. It
  names nobody.

## What people had there

A city takes what people hold in it as it falls, every time (Patrick,
27 December 2026, #10494). [Property](property.md#when-a-city-falls) says what that means
for them. It happens once each time the event is switched on:

- What everybody held, and every stack in their chests, is written to
  `private/property.json` in the same write that ends the claims. If that
  write fails, nobody loses anything, and the next start tries again.
- Only then are the chests emptied, each marked with the number of its row.
  After a stop in the middle, a chest that comes back without the mark still
  holds what was written down, and the start empties it. So nothing is lost
  and nothing is there twice.
- A stop between the switch and the write takes at the next start.

## An event you can die for good in

In an event with `forGood`, dying inside ends the character (Patrick,
27 December 2026, #10494, #9581). Only somebody who said yes to it first can
end, and that yes counts for one run of the event.

- One of its doors opens a panel instead, with the event's words and two buttons.
  Yes opens the door. No, or closing the panel, leaves it shut.
- Somebody who gets inside another way is asked where they stand, and No takes
  them back out.
- The answer is kept in `private/event-yes.json`, so nobody is asked twice, and
  a restart asks nobody again. Switched off and on, the event asks everybody.
- Inside is what `cells` names, or all of the event's ground without it. A
  death outside it is an ordinary death, and so is one inside by somebody who
  never answered.
- Down, their clock says that their character dies for good when it runs out.
  Anybody can still help them up.
- The death is staff's `/pk` with the event's name in the staff member's place,
  and an admin's `/unpk` undoes it ([Death](death.md#the-soul-cairn)). If the
  site cannot be reached the death holds on this server, and the site is told
  when it is heard from again.
- With `"over"`, the event says who of the fallen ends once it is won or lost.
  Switched off before that, it ends nobody.
- An event with a `quest` asks only somebody whose party may take it. Its doors
  open for nobody else, and nothing in it can end them.
- Somebody who drops out while standing is safe, and comes back where they
  stood. Somebody who drops out while down has their last minute run on, and
  dies if it runs out (Patrick, 27 December 2026).
- If our own server stops, nobody dies from it. Whoever was down is back on
  their feet when they return.

### Rising as one of the dead

With `rise` beside `"over"`, whoever dies there with a yes does not wake at a
temple. They rise as one of the event's dead until it is over (#10494).

- They rise in the room of whoever raised them, or where they fell if they fell
  in it. While that one stands they cannot leave the room: its doors stay shut to
  them, and `/stuck` and a login bring them back to it.
- They cannot run. They can harm nothing undead, and the event's own dead leave
  them alone until they strike one.
- A healing potion or a healing spell takes health instead of giving it. A shrine
  of the Divines, or Dawnbreaker in hand, turns them to ashes.
- A second death, anywhere, ends the character there and then. There is no minute
  on the ground before it.
- Once whoever raised them falls, they go where they like. When the event is
  over, everybody who is still risen is dead for good. Switched off with nothing
  settled, they are alive again.

### Starting it over

A party that loses can try again with whoever is left. **Start over** on **Staff,
World, World events** puts the place back as it was on the first evening: every
enemy stands, the chests are full, nothing has been told, and everybody is asked
again. The dead stay dead, and whoever is still risen is dead with them. What
somebody took stays theirs.

**Start over and give back its dead** is for when the place itself was broken. It
also brings back everybody who died in that try (Patrick, 27 December 2026).

### A prayer for somebody who dropped out

Somebody who dropped out and died for good is in the Soul Cairn and cannot pray,
so a friend does, at any shrine of Arkay. Nobody else can be given back this way.

- The prayer goes to staff with who it may be for and when they dropped out: in
  the staff channel, on **Staff, World, World events**, and as a line to staff in
  the world. A name in the prayer picks that person. Without one it is for
  everybody waiting.
- **Give back** on that page is one press, for staff who may end a character.
- They wake in a temple. Their home is theirs again if nobody has claimed it,
  and what they carried lies where they fell if nobody has taken it.
- They are asked at the door again before they go back in.
- A prayer is kept in `private/event-prayers.json`. Once the next run of the event
  has its first yes, only an admin's `/unpk` brings them back.

## An event with a story

Some events are more than a fight: a commander gives the work, a prisoner knows
a way in, a leader can be talked down. The event's row in
`game/data/world-events.json` says who and what is there, and
`game/data/event-stories.json` says what they say.

- The event keeps a list of words for the run: what has happened in it. A press
  can tell one, so can the last member of a group falling, and so can enough of
  others being told. The alarm is one of them. Nobody who plays sees the words
  themselves.
- A group with `when` stands from its word on. One with `until` leaves at its
  word, and those of it who fell lie where they are.
- A group marked `people` stands still, starts no fight and cannot be killed.
  Pressing one of them makes them speak (Patrick, 28 December 2026): what they
  say goes in the text chat of everybody within 1000 units, and stands above
  their head a piece at a time. If there is something to answer, a small panel
  at the foot of the screen has a button for each answer. A choice can need a party of some size, and says so if it is smaller.
- A thing that already stands in the world, such as a pile of papers, can be
  part of a story the same way.
- What is said is checked again when it is pressed: that they still stand by
  the person, and that it still fits what has happened.
- Whoever takes the event's work has it in the quest journal, with what is left
  to do. News of the story reaches the party that made it and everybody who said
  yes at the door.
- The chests in the event's rooms hold its own loot, once a run. The end chest
  stays shut until its word. Opening it is how the event is won: everybody hears
  the ending, those who said yes and live get its title, and the event switches
  itself off. What is left in the end chest can still be taken afterwards.
- Every chest can be shut until its word, and can have a lock besides, which is
  locked anew as a run starts.
- A thing the event put there, such as an altar, can be part of the story too.
  It stands only while the event is on.
- Staff playing somebody can give the work themselves. **Give its work to the parties near me** on
  **Staff, World, World events** gives it to the right parties who stand beside
  them.
- Falkreath's work needs somebody who fights the undead and the plague. The
  Vigilants of Stendarr and the Dawnguard always count (`factions`), and with
  `ticked` so does every other faction staff tick, at the foot of the same page
  (Patrick, 27 December 2026).
- A try nobody is left in starts over by itself. Once a party has taken the
  work, nobody living who said yes has to be on its ground for the event's own
  number of hours (24 in Falkreath), and then the place is as it was on the first
  evening. The dead stay dead.
- Some doors Skyrim locks for good, with a key only its own quests give. Those an
  event needs (`opens`) stand open while it is on, and are locked again after.

The Siege of Markarth (#9581) is one of these: 130 enemies and 48 people to talk
to or free, and how it ends depends on what was done on the way. Its work is
given by the Army's commander in Whiterun, Solitude and Windhelm, and it asks
for a party of five.

The Cleansing of Falkreath (#10494) is another: 100 enemies, 18 people and four
who fight beside the party. Two women in the forest give its work, to a party
of at least three with one of the Vigilants of Stendarr or the Dawnguard in it.
It has two endings, and the second begins an event of its own.

### Somebody who rules a fallen city

One person of the party can take Peryite's offer instead of ending the plague.
They become a Lich, and Falkreath is theirs until somebody beats them (Patrick,
27 December 2026).

- They are asked twice, and staff say yes in between, on **Staff, World, World
  events**. Only staff who may end a character can. Nobody can become one by the
  switch alone.
- The dead there leave them and their party be, and the plague does not touch
  them.
- What heals the living burns them, and so does everything holy. They have the
  spells, health and magicka their event names.
- Killed by another person, anywhere, they are alive again as they were, and the
  town is free. Any other death of theirs is an ordinary one. Staff switching
  the event off ends it too.
- `private/event-lich.json` keeps who asked, what staff said and who the Lich is.

## Rooms and hatches of our own

Some events need rooms Skyrim never put there. `game/data/own-rooms.json`
lists them, and `scripts/mods/own_rooms.py` copies each from one of Skyrim's
into our plugin with nobody in it.

- A hatch into such a room opens only while its event is on. The rest of the
  time it says it is barred from the other side.
- The doors inside the rooms always open, so nobody is ever shut in, also when
  the event ends while they are down there.
- None of these doors can be claimed.
- A hatch can also wait for a word of the event's story. Until then it is hidden
  and says what somebody sees there instead.
- A hatch with `also` stands open in those events too, with no word to wait for.

`game/gamemode/world-events.ts` is the block that keeps all of this,
`game/gamemode/event-story.ts` is what its people say and how it ends,
`game/gamemode/own-rooms.ts` answers for the hatches,
`game/gamemode/event-for-good.ts` asks before a death for good and carries it
out. `game/gamemode/risen.ts` is what somebody who rose can and cannot do, and
`game/gamemode/event-crash-prayer.ts` looks after whoever dropped out.
`game/gamemode/lich.ts` is the offer and the one who took it.
