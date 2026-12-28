# Races

Twelve races can be chosen. The record names are in
[lists/playable-races.md](lists/playable-races.md).

| People | Record |
| --- | --- |
| Argonian | ArgonianRace |
| Breton | BretonRace |
| Dark Elf | DarkElfRace |
| High Elf | HighElfRace |
| Imperial | ImperialRace |
| Khajiit | KhajiitRace |
| Nord | NordRace |
| Orc | OrcRace |
| Redguard | RedguardRace |
| Wood Elf | WoodElfRace |
| Riekling | Riekling Blue and Riekling Purple, one people |

A race is the face and the gate on a people's own things. It is not a
class and not a profession. Every race can be any class and any
profession.

## What locks

A recipe locks to a race when the thing is that people's dress, or when
the thing is riekling gear.

Locked sets, and the race that may make them. A word counts in the item's
name or in its record's editor id, the name the game files give it, which
the game never shows. So Hammerfell Garb and Dark Hammerfell Garb, whose
records are Redguard clothes, are the Redguard's, and the Wild Hunt armour,
whose records are Bosmer hunt armour, is the Wood elf's. These are every
word the recipe table locks on.

| Word in the name or the editor id | Race |
| --- | --- |
| Bosmer | Wood elf |
| Dunmer, Telvanni | Dark elf |
| Orsimer | Orc |
| Altmer | High elf |
| Nord Mail, Spectacle Helmet, Skaal | Nord |
| Redguard, Alik'r, Yokudan | Redguard |
| Colovian | Imperial |
| Khajiit | Khajiit |
| Riekling | Riekling |

Every locked recipe is in [lists/race-locks.md](lists/race-locks.md),
with its profession, half and rank.

## What a riekling wears

Clothes made for the other peoples have no riekling cut: on a riekling
they are drawn at the size of a person, with the neck in the wrong place.
Only the riekling pieces from the riekling plugin fit. A new riekling
starts in the Riekling Belted Tunic and Riekling Footwraps, and a
riekling Haberdasher makes those and the fur cloak.
The riekling smith makes the fur and chief armour. Decided by Patrick on
12 October 2026. The fur set is novice work and the chief set master work,
each as strong as the best a smith makes of its kind at that rank (Patrick,
28 December 2026; [Crafting balance](crafting-balance.md)).

## Riekling skirmishing

Both playable Riekling variants have 25 points of Frost Resistance and
5 points of passive movement speed. The first sprint when Skirmish is ready
adds 15 points of movement speed while sprinting for an eight-second window.
The next window can start 90 seconds after the previous one began. Stopping
and starting again within the same window uses the time left on it.

## What does not lock

A material is a smithing tier. Any smith of the right half and rank makes
it. Elven, Orcish, Nordic Carved, Ancient Nord and Nord Hero stay open.
Imperial armour, legion issue included, locks to no race, but it is not
open either: only the embassy roll may craft it ([Embassy](embassy.md)).
Colovian is a province's
dress and does lock. Nord Mail locks. Nordic does not.

Thalmor robes are a faction, not a people. Forsworn gear is a tribe's kit,
not a race. Einherjar, Barbarian, Warchief, Stormlord and Viking are
flavour names on armour. None of those lock.

Falmer, Dremora, Draugr and the other races nobody can choose do not lock
anything. A lock on a race that cannot be picked would delete the recipe.

## Where this is

The twelve races, the word list, and the race field on each recipe are in
the tables, and the craft gate reads that field. The list page is the
whole of what is locked today. A new cultural set is a new row in the
word list, then a rebuild of the recipe table, or it will stay open.
