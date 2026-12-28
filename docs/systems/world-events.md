# World events

Patrick, 21 December 2026: the undead uprising and the cities held by enemies
ship to Main in full, but each stays off until an admin switches it on as an
event in Staff World, on Main and on Dev (#9721, #9722).

## The events

| Event | Who holds it | Its groups |
| --- | --- | --- |
| The undead uprising | draugr, skeletons, ghosts and necromancers | 20 groups of four at dungeon doors |
| The undead at the dungeon doors | the same undead | 39 groups of three, one outside each other undead dungeon |
| The undead on the roads | the same undead | 45 groups of three, five on each hold's roads |
| Markarth held by the Forsworn | the Forsworn | its streets, Understone Keep, the Silver-Blood Inn, the Temple of Dibella |
| Riften held by the Black-Briar group | the Black-Briar group's hired muscle | its streets, Mistveil Keep, the Bee and Barb, the Temple of Mara |
| Falkreath held by the undead | the undead and the Black Worm cult | its streets, the Jarl's Longhouse, Dead Man's Drink |
| Winterhold held by necromancers | necromancers and warlocks | its street, the Jarl's Longhouse, the Frozen Hearth, and the College's Hall of Countenance and Hall of Attainment |
| Whiterun held by its corrupt court | the undead, necromancers in Dragonsreach | its streets, Dragonsreach, the Bannered Mare, the Temple of Kynareth |
| Morthal held by the undead | the undead | its streets, Highmoon Hall, the Moorside Inn |

Solitude, Dawnstar and Windhelm are never held: they are the starting
cities. The undead groups stand in the four undead areas of Patrick's map:
Hjaalmarch, west Whiterun hold, the Pale and Winterhold border, and Falkreath
hold, five in each. Every member fights at tier 2, the designer's difficulty.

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
- `takes`, for a held city that ends what people hold there. All six have
  it.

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
- When the last member of a run falls, people have cleared it, and the server
  suggests the next war stage on the War stage card for staff to confirm
  ([The Thalmor](thalmor.md) says how). Switching an event off suggests
  nothing.
- Members of one event never fight each other, whatever their kinds do in the
  game: the ghosts of the uprising are bandits to it.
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

`game/gamemode/world-events.ts` is the block that keeps all of this.
