# Enchantments

The short list an arcane enchanter may put on a piece. It is the same
shape as the college spell book. An enchantment that is not named
here is not granted, even if disenchanting a found item would have
taught it.

The profession is [Enchanter](professions/enchanter.md). A weapon
enchantment is Bladebinder. Armour and clothing are Wardweaver. The
sister half is novice of the other list. An outside trade is novice
and stops there.

A staff is not this list. A staff is a recipe, on
[Bladebinder](professions/enchanter/bladebinder.md).

The strength of the enchantment is the soul gem, not a second ladder.

| Soul | Rank you need |
| --- | --- |
| Petty | Novice |
| Lesser | Advanced |
| Common | Expert |
| Greater, Grand, Black | Master |

A greater gem in a novice's pack does not make a novice enchantment
stronger. The bench refuses it. A petty gem is legal at every rank,
and it is the weak one.

One enchantment on a piece, until Twin Souls at master, which is two.
Three is never. See [Wardweaver](professions/enchanter/wardweaver.md).

## On a weapon

Bladebinder.

| Rank | Enchantment |
| --- | --- |
| Novice | Fire Damage, Frost Damage, Shock Damage, Soul Trap |
| Advanced | Absorb Health, Absorb Stamina, Absorb Magicka, Turn Undead |
| Expert | Banish, Fear |
| Master | Paralyze |

Soul Trap on a person is [Death](death.md). It is not a way to fill a
gem off somebody you were standing next to.

Every hit with the weapon that does damage lands its enchantment too, an
arrow from an enchanted bow the same. Whatever the target resists comes off
it: a Nord takes half of a frost enchantment. Frost also takes stamina, two
for each point of health, and shock takes magicka, half a point for each. A
bash lands no enchantment.

### Its charge

An enchanted weapon runs out, by Skyrim's own numbers. Each hit that lands the
enchantment takes its cost off the charge, and with too little left it is a
plain weapon until it is filled again. The stronger the enchantment, the more
each hit costs. A few weapons of legend, Mehrunes' Razor and Keening among
them, never run out.

A staff runs out by the same count. One that throws its spell, like Firebolt,
pays for each cast. One you hold, like Flames, pays for each second you hold
it, and stops when it is empty. With too little left a staff casts nothing
until it is filled again.

Skill in the school of magic makes both last longer. For a staff it is the
school of its spell. On a weapon, fire, frost, shock and the three absorbs are
Destruction, Soul Trap and Banish are Conjuration, Turn Undead is Restoration,
Fear is Illusion and Paralyze is Alteration. The skill is the one your race
starts with, and using magic does not raise it. In Destruction most races have
15, a High Elf, an Imperial and a Redguard 20, and a Dark Elf 25. The table is
for somebody with no rank in the school and nothing else that makes it cheaper.

| Destruction | Sword holding 500, the weakest fire | Staff of Firebolts, 1,000 | Staff of Flames, 500 |
| --- | --- | --- | --- |
| 15 | 107 hits | 27 casts | 38 seconds |
| 25 | 113 hits | 28 casts | 40 seconds |

Three things take more off the cost, and they add up. Your rank in the school
takes 10% at Advanced, 20% at Expert and 30% at Master. It is the rank you
hold as a mage of that school, so a Bladebinder's own rank does not count. A
point in Efficiency on the [Skill tree](skill-tree.md) takes 3%, shared out
between the schools you hold, and does nothing in a school you do not hold.
Clothing and armour that make a school's spells cheaper do the same for its
staves and enchantments. A point in the school itself on the tree makes its
spells stronger or longer and saves no charge.

Anybody fills either one again: open the inventory, pick the weapon or the
staff and use a filled soul gem from the pack on it. No rank is needed.

| Soul | Charge it puts back |
| --- | --- |
| Petty | 250 |
| Lesser | 500 |
| Common | 1,000 |
| Greater | 2,000 |
| Grand | 3,000 |

The gem is gone afterwards. Azura's Star and the Black Star are only emptied.
An enemy's weapon or staff does not run out while they fight with it.

## On armour and clothing

Wardweaver.

| Rank | Enchantment |
| --- | --- |
| Novice | Fortify Health, Fortify Stamina, Fortify Magicka |
| Advanced | Resist Fire, Resist Frost, Resist Shock, Fortify Carry Weight |
| Expert | Muffle, Waterbreathing |
| Master | Fortify Health Regen, Fortify Stamina Regen, Fortify Magicka Regen |

## What you cannot put on a piece

Fortify smithing, fortify alchemy, fortify destruction, and the rest
of the vanilla catalogue. A rank is work. An enchantment does not
sell one. See [Gold](gold.md).

## Where this is

The arcane enchanter is closed to the two enchanter halves. Twin Souls
is the second slot: a master Enchanter is handed the game's Extra
Effect perk, so the menu offers a second enchantment, and it is put
back on every spawn.

This list is in the server (`ENCHANTMENTS` in `game/gamemode.js`),
keyed by the game's enchanting effects, with the rank of each. The
engine hands the server the effects that went on a piece
([#4579](https://github.com/ThornswoodRP/Thornswood/issues/4579)), and
the server refuses an enchantment that is off the list, one above the
rank, and a second one without Twin Souls, and counts the rest as one
piece of work for the half that owns it.

A worn, crude or masterwork piece can be enchanted. Its condition and
its make are on its name (see [Durability](durability.md)), and the
enchanted piece keeps that name, so nothing is repaired and nothing is
lost ([#4608](https://github.com/ThornswoodRP/Thornswood/issues/4608)).

What an enchantment does when a hit lands is the engine's
([#10528](https://github.com/ThornswoodRP/Thornswood/issues/10528),
`WeaponMagic.cpp` in the fork), and `mp.onBlow` is asked about it as a spell
of its own, apart from the blow. What a hit or a staff's cast takes off the
charge is the engine's too (`WeaponCharge.cpp`,
[#10579](https://github.com/ThornswoodRP/Thornswood/issues/10579),
[#10772](https://github.com/ThornswoodRP/Thornswood/issues/10772)).

The soul gem table above is checked ([#1648](https://github.com/ThornswoodRP/Thornswood/issues/1648)):
the engine hands the gamemode the craft's inputs, and a gem above your
rank in the half that owns the piece is refused with the gem and the
piece left in your pack. The size of the gem is what is judged.

A disenchant at an arcane enchanter is told to the server. The server
takes the piece and keeps the effects it taught on the character, and
the game marks them known again at every arrival, so a learned
enchantment stays learned across a relog
([#4579](https://github.com/ThornswoodRP/Thornswood/issues/4579)). The
Dragonborn staff enchanter cannot disenchant.
