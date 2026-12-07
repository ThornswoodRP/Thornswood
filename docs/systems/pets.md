# Pets

There are no NPC followers. A pet is the one animal that walks with you,
and it is found and tamed, never bought (Patrick, 6 Dec 2026, #8109).

## Where one is found

A few tier 4 and tier 5 dungeons have a den: a stray that has made its
home deep inside. It is there only at that tier, so a den in tier 4 of
Bleak Falls Barrow is found only by people who chose tier 4 at the
door ([Dungeon loot](dungeon-loot.md) says how the tiers work).

| Dungeon | Tier | Animal | It eats |
|---|---|---|---|
| Bleak Falls Barrow | 4 | Dog | 3 pieces of raw beef, venison, horse meat, raw rabbit leg, chicken breast or pheasant breast |
| Labyrinthian | 5 | Husky | 3 pieces of raw beef, venison, horse meat, horker meat or mammoth snout |
| Ysgramor's Tomb | 5 | Wolf | 5 pieces of raw beef, venison, horse meat, raw rabbit leg or mammoth snout |

A stray is wary but not hostile. It picks no fight, and nothing in the
dungeon picks one with it. If it dies or is tamed, another one comes
into the den six hours later. A server restart fills every den again.

Only Special Edition animals are pets: no Creation Club creature and no
creature with a name of its own.

## Taming

E on the stray opens a panel with three conditions and whether you meet
each one:

1. You are in the tier of the dungeon that has the den.
2. You have no pet already. A character keeps one.
3. You carry the food it wants, in any mix of the foods it eats.

Tame is greyed out until all three are met. Tame takes the food from
your pack, and the stray is yours. Leave closes the panel. Nothing is
typed.

## Your pet

Your pet follows you. It walks when you are close and runs to catch up
when you are far. When you go through a door, ride a carriage or are
moved, it arrives beside you, the way Skyrim's own followers do. It keeps
out of every fight: it does not attack, and enemies leave it alone.

E on your pet opens its panel:

- Stay here: it waits where it stands and wanders only a few steps.
- Follow me: it follows you again.
- Let it go: it goes back to the wild for good. The panel asks twice.

E on somebody else's pet only tells you it is somebody's.

## Kept with the character

The pet is written on your character, not on your account. When you
leave the world, switch character, or the server restarts, it leaves
with you. When you come back, it comes back beside you. Deleting the
character deletes its pet.

If your pet dies, its body lies the usual time. Thirty minutes later it
finds its way back to you, and you are told when it falls. A pet's body
gives nothing to a hunter, and a pet's death is nobody's kill.

## For staff

The dens, the animals, what they eat, how long a den stays empty and how
long a fallen pet takes to come back are in `game/data/pets.json`. A
den names its dungeon, tier and room as `game/data/dungeon-tiers.json`
has them. A higher tier uses that tier's copy of the room. A den the
tiers file cannot place is written in the server log and not stood up.
The server code is `game/gamemode/pets.ts`, following is in the shared
NPC runtime (`game/gamemode/npc-server-runtime.ts`), and the panel is
`game/ui/thornswood-pet.js`.
