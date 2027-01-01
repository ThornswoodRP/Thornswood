# Skill tree

The tree is the body, the fight, the magic and the quiet hand. It is not
the profession. A profession decides what you can make. The tree decides
what a point is worth. It has the five tabs Patrick approved as drawn on
16 Dec 2026: Body (fifteen sub-skills), Combat, Magic, Stealth and
Unlocks (#9823).

Five points fill a sub-skill. Filling it grants its perk. Points past
five in one sub-skill are refused.

On Skill tree, the up and down arrows move the highlighted skill and scroll it
into view. Enter spends a point on that skill. Moving the highlight
keeps the rows and their controls in place. The spell book follows the
same arrows; Enter marks the highlighted spell there.

## Contents

- [Swimming](#swimming)
- [Riding](#riding)
- [What one point is worth](#what-one-point-is-worth)
- [Combat, Magic and Stealth](#combat-magic-and-stealth)
- [Where the points come from](#where-the-points-come-from)
- [Changing a class or a profession](#changing-a-class-or-a-profession)
- [Where this is](#where-this-is)

## Swimming

Swim in heavy armour costs one skill point. Untrained characters take off
worn heavy pieces when their feet reach swimming depth. Every piece stays in
the pack, with no movement or health penalty from this equipment rule.
Heavy pieces can be equipped again on shore. Wading and dry interiors do not
require training. The trained character may keep heavy armour worn in deep
water and the skill stays with their character.

## Riding

Ride a horse (1 point) and Fight from the saddle (2 points, after Ride a
horse) are on the Unlocks tab of the Skill tree, at character creation and
in the Esc menu, on every server. The engine seats a rider only when they
hold Ride a horse, and lets them swing or shoot from the saddle only with
Fight from the saddle. No setting turns them off (Patrick, 23 Dec 2026:
they were offered on Dev only, behind a setting and a test list of named
characters, and both are gone).

Trying to mount a horse without Ride a horse tells you which skill you need
before you climb on. Carriages and ferries do not need that skill.

## Rob

While sneaking within reach of someone, press Rob (Shift+E by default).
If you lack Pickpocket, the game tells you before a request goes out.
Spend two points on Pickpocket in Unlocks and you can use it straight away.
If someone is down, the same key reads Open their pack. Anyone in reach
can do that without sneaking or spending a point.

## What one point is worth

| Sub-skill | One point | Filled, the perk |
| --- | --- | --- |
| Vitality | +10 health | Cheat Death. Once a day, the blow that would kill you leaves you at 1 health |
| Fortitude | +10% health recovery | Troll's Blood. During a fight, health returns at 2 a second |
| Might | +5% melee damage | Devastating Blow. A power attack deals 25% more |
| Resilience | +10 armour | Unshakeable. Nothing staggers you while you block |
| Toughness | +10 poison resistance and +10 disease resistance | Purified Blood. Disease does not take. Poison deals 25% |
| Capacity | +10 magicka | Archmage's Vessel. Drop below a tenth of magicka and it returns to half, once a day |
| Clarity | +10% magicka recovery | Leyline Attunement. Magicka still returns while you cast, at half the usual rate |
| Potency | +5 spell power, in the schools you hold | Overcharge. One spell in five deals double, or holds twice as long |
| Ward | +5 magic resistance | Spellbreaker. 20% of the magicka in a spell that hits you is added to yours |
| Efficiency | -3 spell cost, in the schools you hold | Font of Magic. Once a day, 15 seconds where a spell costs nothing |
| Endurance | +10 stamina | Tireless. A sprint, a swing, a power attack and a shield bash cost half stamina |
| Vigor | +10% stamina recovery | Second Wind. When stamina hits 0 it fills, once every 5 minutes |
| Agility | +2 speed | Windwalker. +4 speed, and a fall deals no damage |
| Burden | +15 carry weight | Pack Mule. Being overloaded does not slow you |
| Precision | +2 critical chance | Lethal Aim. An arrow ignores half the armour it hits |

Might is a fraction added to a multiplier whose base is 1. Five points is
a quarter more melee damage, not five times.

The server works out every hit, and it counts what the tree adds, the same
totals the game is sent (#8416): Might in every blow, Resilience in the
armour a blow meets, Ward and Toughness's poison resistance in the spells
that land on you, and Potency in the spells you cast. So do a race's own
resistances, armour enchantments, and Resist and Fortify potions while
they last. A person's resistance stops at 85%, as in the game. Potency and Efficiency do
nothing for someone who holds no school. They spread across the schools
that character has, under that school's own power and skill, because the
game has no single "spell damage" value.

Might is also strength (#2262, Patrick, 16 Oct 2026). A weapon weighing
30 to 44 needs Might 3, and one weighing 45 or more, the Giant's Club
among them, needs Might 5. Every other weapon needs none. It goes by the
weapon's own weight, not a list of records. Equipping one without the
Might is refused by the server before it is saved: the weapon stays in your
pack and you are told "You are not strong enough to wield this." and
"Needs Might N". The Esc menu's Might row shows both thresholds.

Critical chance is what Precision raises, and the server rolls it on every
blow the way the game does (#9089). The game counts a fifth of it with a
weapon and all of it with bare fists, so a full Precision is one blow in
fifty with a bow and one in ten with your fists. A critical hit adds the
weapon's own critical damage, about half its damage, and a critical punch
counts twice. A few weapons, the iron sword among them, are never critical
from it. Spending a point in Precision says so.

## Combat, Magic and Stealth

The drawing's eighteen skills, five points each like Body (Patrick, 18 Dec
2026). What a point gives rides the value the game's own Fortify
enchantments and potions raise, so the server's hits count it the same way
(#8416): a weapon skill's value multiplies a blow with that weapon, Block
what a block stops, Light and Heavy armour those pieces' rating, a school's
power that school's spells. Sneak, Lockpicking and Pickpocket are worked out
by the game on your own machine.

| Branch | Skill | One point | Filled, the perk | Needs |
| --- | --- | --- | --- | --- |
| Combat | One-handed | +5% one-handed damage | Riposte. A hit straight after a block deals 30% more | |
| Combat | Two-handed | +5% two-handed damage | Cleave. A power attack hits everyone in front of you | |
| Combat | Archery | +5% bow and crossbow damage | Deadeye. A fully drawn arrow deals 25% more | |
| Combat | Dual wield | +5% attack speed with two weapons | Flurry. Every fourth swing costs no stamina | Dual wield |
| Combat | Block | +5% damage blocked | Shield Wall. Blocking stops arrows and bolts entirely | |
| Combat | Light armour | +5% armour from light pieces | Fleet Foot. All light pieces: no speed lost to weight | |
| Combat | Heavy armour | +5% armour from heavy pieces | Juggernaut. All heavy pieces: 10% less damage taken | |
| Combat | Unarmed | +3 fist damage | Iron Fist. A power punch staggers | |
| Combat | Mounted | +5% damage from the saddle | Charge. A hit at a gallop knocks people down | Fight from the saddle |
| Magic | Destruction | +5% destruction power | Overload. A fire, frost or shock spell can stagger | the school |
| Magic | Restoration | +5% healing | Mender. Healing another heals you for a quarter | the school |
| Magic | Alteration | +5% alteration length | Stoneskin. Armour spells add 20 more | the school |
| Magic | Conjuration | +5% summon length | Binder. A second summon at once | the school |
| Magic | Illusion | +5% illusion power | Quiet Casting. Your spells make no sound | the school |
| Stealth | Sneak | +5% harder to notice | Light Step. Crouched, your steps make no sound | |
| Stealth | Lockpicking | Picks break 10% less | Locksmith. Expert locks open like Advanced ones | Pick locks |
| Stealth | Pickpocket | +5% chance | Light Fingers. Take a worn ring or necklace | Pickpocket |
| Stealth | Backstab | +10% sneak attack damage | Assassin. A sneak attack with a dagger deals triple | Sneak attacks |

Needs is what comes first: an unlock bought on the Unlocks tab, or for a
school, holding it (a mage's own schools, or one a Master mage taught).
Points already in a skill stay if that changes.

Where this is (#9823). Every skill is on the tree and in the view the menu
draws, with its words, and every one takes points now. A point in
Backstab is a tenth more on every sneak attack, one in Mounted a twentieth
more on every weapon blow from the saddle, and the server counts both in the
hits it works out. A point in Conjuration makes a summon last a twentieth
longer, which the server sets, since it makes every summon and sends it away
when its time is up. A point in Alteration makes an Alteration spell that
holds (one cast and let go, with an effect that lasts a time) hold a
twentieth longer: your own game gives its effects the longer time, and the
server tells everybody else's the same. All eighteen perks are in the game.

| Perk | Exactly what it does |
| --- | --- |
| Riposte | The next hit within two seconds of a blocked one deals 30% more |
| Cleave | A power attack with a two-handed weapon that lands also hits everybody else within its reach, up to a quarter turn to either side of where you face |
| Deadeye | A shot from a fully drawn bow, or from a crossbow, deals 25% more |
| Flurry | With a one-handed weapon in each hand, every fourth ordinary swing takes no stamina |
| Shield Wall | Blocking stops arrows and bolts entirely |
| Fleet Foot | In a light cuirass and no heavy piece, the weight of what you wear takes no speed. Clothing does not count |
| Juggernaut | In a heavy cuirass and no light piece, 10% less damage taken |
| Iron Fist | Every power attack with bare hands staggers, not one in three. A block still stops that, and so does anything too big to stagger |
| Charge | A blow with a weapon in your hand while your horse runs throws a person down and staggers an enemy, unless it is blocked |
| Overload | One hit in five from a fire, frost or shock spell staggers whoever it hits. A spell you hold on somebody, like Flames, counts once a second. A ward that stops the spell stops this too, and so does anything too big to stagger (Patrick, 22 December 2026) |
| Mender | When a spell of yours heals somebody else, you get back a quarter of the health it gave them |
| Stoneskin | An armour spell adds 20 more armour, on yourself or on somebody else. It is part of the spell, so with no armour on it [counts three times](magic.md#armour-spells) |
| Binder | You can have two conjured creatures out at once. Calling a third sends the older one away |
| Quiet Casting | Your spells make no sound while you ready, hold or cast them, for you and everybody near. What flies from your hand is still heard in the air and where it lands |
| Light Step | No enemy hears you while you crouch; it has to see you |
| Locksmith | The spot where a pick turns an Expert lock is as wide as an Advanced lock's, so twice as wide |
| Light Fingers | The window you pickpocket somebody in also shows the rings and necklaces they are wearing, and you can take one. Not a circlet, not a Daedric ring, and not off somebody who is down |
| Assassin | A sneak attack with a dagger deals triple the game's own, so nine times a plain hit (Patrick, 22 December 2026) |

A point in Dual wield is both hands swinging a twentieth faster while each
holds a one-handed weapon. Your own game swings them, by the values
`WeaponSpeedMult` and `LeftWeaponSpeedMult`, and the server allows blows at
that pace.

## Where the points come from

Everybody starts with the same 5 points, placed on the Skill tree step
of character creation (Patrick, 17 December 2026: "make it so you start
with 5 points that you can choose", and again on 23 December 2026). A
class, a profession, a half or a school places none. The 5 go into any
skill that takes points, or into an unlock on the Unlocks tab beside the
branches, which costs from the same 5. Until you arrive in a town, every
one of them can be taken back, one at a time or all at once. More come
from ranks once you are in the world.

Characters made before 23 December 2026 had points placed by their pick,
and those on Main never had the 5. Once, at the first server start with
this change, every saved character, offline ones too, loses the points its
pick placed and is given the 5 if it never had them; what was bought or
earned stays. A skill that was full drops below 5 when one of its points
was placed, and its perk waits until it is filled again. Each changed
character finds a notice in the Inbox of the Esc menu, which stays until it
is marked read, and a line in the corner at login points to it (Patrick, 23
December 2026, answer B). This runs once and goes in the release after Main
has run it.

## Changing a class or a profession

The Class and Profession pages of the Esc menu offer the change. The
first change of each is free. Every later one costs skill points: 5, then 10, then 15, and
5 more each time (Patrick, 16 and 20 December 2026, #9573). They can
be made at any time once the character is made.

A change starts the new class or profession at novice with its work at
0, and the old one's ranks and work go. The tree stays: no pick places
points, so nothing on it moves, and the points spent from ranks and from
the creation points stay where they are. A change is also a way to earn
more points: the new ladder hands a point at every rank again.

Keeping the profession and swapping its half (a Blightbrewer becoming a
Physicker) is a profession change, and costs the same (Patrick, 16
December 2026). The old profession's recipes and spells go with it, and
changing back does not bring them back; spells from a tome or an outside
trade stay, and so do the old profession's unspent spell points, so changing
back never hands out its starting points again (Patrick, 16 December 2026).

A profession change keeps your outside trades as they are, with the
Masters who taught them, and they still count as your two (Patrick, 16
December 2026: no change to them). The new profession cannot be one that
owns one of your outside trades. A change still needs your sister half's
Master and any apprentices of yours ended first. A class a Master taught
you can be taken as your own class only after that teaching is ended.

While you make a character, the class and profession you pick are not
sent until Confirm, but the Esc menu's Skill tree already shows the points
they will place, in green, as soon as a pick is whole.

Every rank after that gives 1 free point. It goes in any sub-skill that
is not full. Rank comes from work, not from gold and not from being here
a long time. See [Professions](professions.md) for how a rank is earned.

The Unlocks tab spends the same free points. Carry a second bow costs one.
The server counts bows and crossbows in the character's pack, including
distinct named or enchanted pieces. Without the unlock, the pack can take
one. With it, the pack can take two. An older character with more than the
current limit can keep or store the extra gear until it is back within the
limit. Acquiring a further bow through loot, crafting or trading is refused
before the items or payment move.

A Fisher sees eight fishing skills on the same tab, 1 point each. Some
wait for another skill and for a fishing level, and the first is free. [Fisher](classes/fisher.md) has the table.

Above the tree in the Esc menu, one line for each class, half and school that can
still climb names the next rank and how much work is left, with a bar
filled to the work done so far. A rank earned and waiting, such as a
sister half held until a Master takes you on, shows a full bar. Under
each line is what counts as work toward it: for a warrior half, a
kill of something that is not a person, and nothing else.

## Where this is

The fifteen sub-skills, the cap of 5, the per-point numbers, the 5
creation points and the free point per rank are in the server and in the
Esc menu.

A perk is ticked here when it fires. Each time the server fires one, it
writes `perks: <name> fired` to its log, so a tester can see it happen. Troll's Blood and Leyline Attunement write one line a fight
and one a cast, not one a second.

Four happen on your own machine, because the game works them out there
and the server cannot reach them: Unshakeable, Tireless, Windwalker's fall
and Pack Mule. The front plugin does them, from the list of perks the character
panel's view carries, and writes them in `thornswood-front.log`:
`unshakeable: refused a stagger while blocking` for each stagger refused,
`unshakeable: a stagger played with the block down` for each one let
through, a `perks:` line naming each game setting it changes, and
`perks: Pack Mule held` or `not held` when Pack Mule comes or goes. Tireless
and the fall are the game's own sums, from game settings read out of
Skyrim.esm that nothing in the load order changes:

| Perk | Game setting | The game's own | Held at |
| --- | --- | --- | --- |
| Windwalker, the fall | `fJumpFallHeightMult` | 0.1 | 0, so a fall comes to nothing |
| Fleet Foot | `fMoveEncumEffect` and `fMoveEncumEffectNoWeapon` | what worn weight takes, with a weapon out and without | 0, so it takes nothing |
| Locksmith | `fSweetSpotHard` and `fPartialPickHard` | 3.75 and 10 | an Advanced lock's, 7.5 and 14 |
| Tireless, a sprint | `fSprintStaminaDrainMult` | 7 | half |
| Tireless, a power attack | `fStaminaAttackWeaponBase` and `fStaminaAttackWeaponMult` | 20 and 1 | half of each |
| Tireless, a plain swing | none, the front plugin takes it | 3 to 8 by the weapon | half |
| Tireless, a shield bash | `fStaminaBashBase` and `fStaminaPowerBashBase` | 35 and 55 | half of each |

The fall's settings are your own character's: everybody else's are the same
names ending in NPC, so nobody else's fall changes. Fleet Foot's have no
second set, so an NPC your machine moves is not slowed by its armour either.
Tireless's have none, so an NPC your machine runs pays half for a sprint, a power
attack and a bash too, which Patrick kept (12 Oct). Running costs nothing
in this game. A plain swing takes 3 stamina with fists or a dagger, 4 with a
sword, 5 with a war axe or a mace, 6 with a greatsword and 8 with a
battleaxe or a warhammer, and one that begins with less than it takes does
half (Patrick, 27 Dec 2026, #9823). A bow takes none. A bash counts as a swing for Tireless
(Patrick, 12 Oct: one rule for every attack).

Nothing here is a command. Font of Magic, the one perk a person starts,
is the Use button beside it in the Esc menu. The Esc menu also says, beside
Archmage's Vessel, Font of Magic and Second Wind, whether each is ready or
how long until it is back.

A day, for the three once-a-day perks, is 24 real hours from when it
fired. The clock is kept on the character and written before the perk
fires, so a restart or a relog cannot fire it twice.

Font of Magic's 15 seconds are kept in memory, so a restart ends them
and the day stays spent. When you come back into the world the server
sends your Esc menu as it stands at that moment, so the free spells are
not left on you (issue #1642).

| Perk | Fires | What is not in the game yet |
| --- | --- | --- |
| Cheat Death | Yes. The engine asks the server before a blow that takes your health to nothing kills you, before anything is sent, and the server keeps you at 1 health of the most your bar shows (issue #1626). Health from gear or a potion the server cannot see is not counted in that most, so with one running you are left a little over 1 | |
| Troll's Blood | Yes. A fight is a hit landed or taken, or health falling, in the last 15 seconds | |
| Devastating Blow | Yes. With a warrior's Heavy on the same blow, each adds its share to what the blow took before it | |
| Unshakeable | Yes, on your own machine. A stagger is played there, so the front plugin refuses it while your block is up, by the game's own IsBlocking. The server refuses its own Break and Wreck on you the same way | |
| Purified Blood | Yes. The tree's disease resistance comes to 100 and its poison resistance to 75. What your race resists comes on top, as far as the game allows | |
| Archmage's Vessel | Yes | |
| Leyline Attunement | Yes. The server sees a cast as magicka falling. The usual rate is your race's own, raised by your Clarity | |
| Overcharge | Yes, both halves, each counted on its own. Every fifth spell of yours that takes health takes double, counted on the server by the cast and not by the hit: a stream like Flames counts once however long it is held, a spell with an area counts once however many it catches, and every hit of the fifth is double. Every fifth spell of yours that holds (one you cast and let go, with an effect that lasts a time and none that takes health, like Oakflesh, Candlelight or Fear) holds twice as long. Its effects run on the machine of whoever they land on, so the engine fork counts the cast on your own machine and the server, counting the same casts, tells everybody else's machine to hold it twice as long too | |
| Spellbreaker | Yes. A spell you hold up, like Flames, counts once a second | |
| Font of Magic | Yes, from the Use button in the Esc menu. For 15 seconds each school's cost is taken off in full, the way the game's own Fortify enchantments take it off, so the game takes no magicka at all | |
| Tireless | Yes, on your own machine: a sprint, a swing, a power attack and a shield bash cost half | |
| Second Wind | Yes | |
| Windwalker | Yes. The speed from the server, the fall on your own machine | |
| Pack Mule | Yes, on your own machine. Being overloaded makes the game walk you there, and no game setting changes that, so the engine fork's client keeps a list of characters the game does not hold to their carry weight, and the front plugin puts yours on it while Pack Mule is held. You run and sprint whatever you carry, and everybody else sees you run. The inventory still shows your real carry weight | |
| Lethal Aim | Yes. The server works an arrow or a bolt out against half the armour | |
