# World events

Patrick, 21 December 2026: the undead uprising and the cities held by enemies
ship to Main in full, but each stays off until an admin switches it on as an
event in Staff World, on Main and on Dev (#9721, #9722).

## The events

| Event | Who holds it | Its groups |
| --- | --- | --- |
| The undead uprising | draugr, skeletons, ghosts and necromancers | 20 groups of four at dungeon doors |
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

## What an event is

`game/data/world-events.json` lists the events. Each has:

- its groups: up to eight points in one world, each with the record its
  member is made from;
- its leash, the tier its members fight at, and how long a body lies;
- its locks: the buildings nobody can claim while it is on, and the holds
  whose city it holds;
- for a held city, its ground: the worldspaces that are the city throughout,
  and the squares of Tamriel that are its.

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

## On and off

- Every event starts off. An admin switches each on or off on the Events tab
  of Staff World (Esc, Staff, World, Events), or every event at once with the
  two buttons at the top. Each switch is in the staff log.
- Switched on, every member of its groups stands at its point, and its
  buildings cannot be claimed or granted.
- A held city's own people die when it is taken: its traders, its carriage
  driver and its town animals leave the world. Freeing the city does not bring
  them back; people take the city over (Patrick, 21 December). An admin can
  bring them back from the Events tab while the city is free, for Dev to test
  again.
- While a city is held, its door in the creation cellar is shut and says so,
  and nobody new arrives there.
- A member killed lies its body time and is then gone until the event is
  switched off and on again.
- Switched off, every member is taken out of the world, and its buildings and
  cities open at once.
- The state is kept in `private/world-events.json`, so a restart keeps it. It
  names nobody.

`game/gamemode/world-events.ts` is the block that keeps all of this.
