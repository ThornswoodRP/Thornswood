# Combat

What a blow does, for anybody who fights. Patrick settled all of this on
27 Dec 2026 ([#9823](https://github.com/ThornswoodRP/Thornswood/issues/9823));
[Decided](../DECIDED.md#combat) has each answer. What happens at nothing left
is [Injury](injury.md), and the warrior's own moves are
[Warrior](professions/warrior.md).

## What a hit takes

A hit takes the same from a person as from an enemy: three quarters of what
the weapon says, before armour.

Worn armour counts 3.6 times its rating for a person, and stops 80% at the
most. A full set stops about this much:

| Set | Stops |
| --- | --- |
| Hide | 30% |
| Iron | 38% |
| Steel | 43% |
| Ebony | 53% |
| Daedric | 59% |

Armour from the skill tree counts once, and so does a spell's over any piece
of armour. With no armour on,
[an armour spell counts three times](magic.md#armour-spells). An enemy's armour
is Skyrim's own.

Each kind of weapon is good at one thing, in anybody's hands:

| Weapon | What it is good at |
| --- | --- |
| Sword, greatsword | A critical hit 20 times in a hundred more often |
| Mace, warhammer | Ignores a quarter of the armour |
| War axe, battleaxe | Leaves an enemy bleeding: 3% of the blow a second for 5 seconds. On a person it can open a cut |
| Dagger | The sneak attack |

## Stamina

An ordinary swing takes a little: 3 for fists or a dagger, 4 for a sword, 5
for a war axe or a mace, 6 for a greatsword, 8 for a battleaxe or a
warhammer. A swing you haven't the stamina for still lands, for half. A bow
takes none, and an arrow does as much of its damage as the bow was drawn:
about a third let go at once, all of it from a full draw. Power attacks,
bashes and sprints cost what Skyrim says. A block takes a quarter of what it
stops.

## A perfect block

A block raised in the last third of a second stops the whole blow, with a
shield, a weapon or bare hands. It costs no stamina, and it staggers whoever
struck, unless they are too big for it or shot an arrow. Enemies never make
one.

## Losing your balance

| What | Staggers |
| --- | --- |
| A bash that isn't blocked | Always |
| A power attack that isn't blocked | One time in three. With Iron Fist, every power punch |
| A hit from a fire, frost or shock spell | One time in five, if whoever cast it has Overload |
| A bear's blow, a troll's heavy swing | Always |
| A giant or a mammoth | Throws you down for about two seconds |

It is the same between people as with enemies. The same body can't be
staggered or thrown again for 4 seconds. Anything worth more than a bear in
the [Warrior's kill table](professions/warrior.md#how-much-one-kill-is-worth),
and the boss of a dungeon, only staggers from Break and Wreck. Plant refuses
all of it while it runs, and so does Unshakeable while you block.

## Leaving a fight

Close the game within 30 seconds of a blow between you and another person and
your character stays where it stands for a minute. It can be hurt, searched
and cuffed, and coming back in that minute puts you back in it. A crash is
the same, because the server can't tell the two apart. Staff read who left,
from which fight and where in the staff log. Fights with enemies don't count.

## Where this is

The engine works out the hit (`TES5DamageFormula.cpp`, `HitMods.h` and
`ActionListener.cpp` in the fork) and asks `mp.onBlow` before it lands.
`game\gamemode\combat-blows.ts` holds the staggers, the bleeding, a tired
swing, shared kills and leaving a fight. What each kind of weapon is good at
is `TUNING.hitMods.everybody` in `progression.ts`. The stamina of a swing is
taken on your own machine by `game\plugins\thornswood-front.js`.
`game\tests\test-9823-combat-blows.js` and
`game\tests\test-9823-swing-cost.js` check them.
