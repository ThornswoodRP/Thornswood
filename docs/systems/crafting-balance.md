# Crafting balance

What people make is weighed against the race crafts, the Free Skyrim
Trading Company's goods, and the faction and quest items of the same
kind. Balance is what a thing takes to make or get plus its stats,
never what it sells for (Patrick, 22 October 2026).

The comparison itself, every kind with every piece in it, is
[lists/craft-balance.md](lists/craft-balance.md). It is written again
with every content build, so it is always the comparison of the build
people play.

## How a piece is weighed

A piece's kind is the body part it covers and its armour type for
armour (a light and a heavy cuirass are not the same thing), and the
recipe family for a weapon or ammunition. Its stat is the armour rating
of armour and the damage of a weapon or an arrow. What it takes is its
recipe: the rank of the half that makes it, and how many things the
recipe asks for. A piece made out of other pieces (a coif assembled
from a helmet and a hood) takes what those pieces take.

A race, company or faction piece is set beside the crafted goods of its
kind and is an outlier when it is:

- stronger: over every crafted piece of its kind at its rank, or, with
  none at its rank, over every one at a higher rank;
- weaker: under every crafted piece of its kind at its rank, or, with
  none at its rank, under every one at a lower rank;
- cheaper: it asks for under half what the crafted pieces of its kind
  and rank ask for in the middle, and is no weaker than they are in the
  middle.

Clothing has no rating, so only what it takes is weighed. A piece of a
kind nobody crafts has nothing to be weighed against and is listed on
its own.

Quest items are makings and tokens, not goods: ore from a seam a quest
opens, the scarce makings of a merchant's work, retrieval tokens. No
crafted good is of their kind, so the comparison lists them with every
other way each one comes into the world.

## What is done about an outlier

Each outlier is changed or explained. A change goes to its recipe (its
rank or owner in `records/recipe-owners.json`, its cost in the forge
re-cost) or its record. A reason goes in `game/data/craft-balance.json`,
by item, and the comparison page shows it beside the measurement. A new
outlier with no reason, or a reason for something that is no longer an
outlier, stops the content checks, so the list never goes stale.

Changed on 28 December 2026:

- A piece assembled from other pieces was counted as taking two things
  (the Bosmer Engraved Coif: a helmet and a hood), and so looked like a
  quarter of the price of its peers. It now takes what its pieces take.
- Thalmor Plate and the Alik'r Warrior Garb are rated as heavy and light
  armour by their records but carry only clothing keywords, so the
  recipe book gave them to the Haberdasher at the loom. The recipe book
  now reads the armour type off the record, and a smith makes both at
  the forge.
- The Justiciar Arrow does the Glass Arrow's 18 damage and was ranked
  advanced by its makings. It is an expert arrow now.
- The riekling pieces of the riekling plugin were rated far over anything
  a smith makes: the fur cuirass 50 where a novice's best is 35, the Chief
  cuirass 100 where a master's best is 46. Patrick, 28 December 2026: the
  fur set and the bone club match the best a novice smith makes of their
  kind (cuirass 35, helmet 16, boots and gauntlets 9, club 9), and the
  Chief set is master work and matches the best a master smith makes
  (cuirass 46, helmet 16.5). Thornswood-Last.esp carries the new ratings.
