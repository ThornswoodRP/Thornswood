# Tailor

Clothes, robes, and the dress of a faction.

- [Liverywright](tailor/liverywright.md) makes robes and faction dress. See the [Liverywright recipe list](../lists/tailor-liverywright.md).
- [Haberdasher](tailor/haberdasher.md) makes common and fine clothing. See the [Haberdasher recipe list](../lists/tailor-haberdasher.md).

The loom opens for a Tailor, either half, from novice. The tanning rack
opens from novice for a Haberdasher, for a Liverywright as the sister
half, and for the Smiths, whose leather is Platewright novice work. A
Liverywright's own rack rows are advanced. The
forge opens for a master Liverywright alone, to make a loom or a tanning
rack for a home with a Smith there ([Property](../property.md)): no other
tailor row is made there. Neither opens for somebody who can make nothing at it.
Hair dye is a Tailor's work as well, either half, steeped at a cooking
spot: [Hair dye](../hair-dye.md).
At any bench the door is whether you may make one of its recipes, so
a master line in the loom's table does not keep a novice out of the
loom; the recipe's rank refuses them that row.

At novice, a Haberdasher makes one Linen Wrap from one Tundra Cotton at the
loom. This is the ordinary material used by clothing recipes.

A Haberdasher also makes the three unfitted giant pieces that More
Craftable Equipment's Giant Clothes, Boots and Bracers are made from, at
the tanning rack: Giant Bracers from a Leather and a Leather Strip and
Giant Legwraps from two Leather and a Leather Strip at novice, and Giant
Clothes from four Leather and two Leather Strips at advanced (Patrick,
22 December 2026, #9760). The mod made nothing that gave them. Its
recipes are written through Thornswood's last plugin, which can name a
mod's item; the list is game/data/mod-goods.json.

## Master Weaver

At master. Clothing they make carries hidden armour, or keeps the
weather off, and still weighs what clothing weighs.

The tailor picks one per garment, warmth or armour, never both
(Patrick, 4 Oct). The pick is in the Esc menu: a Master Weaver's own profession
card has Warmth and Armour under the perk, and the lit one is what
every garment they make from then on carries, until they press the
other. It starts on Warmth. Nothing is typed.

The weather half is 4 degrees of exposure ignored, on
[Temperature and weather](../temperature.md). It does not replace fur.
A garment woven for warmth comes out named Master-Woven, and wearing
one is what the warmth reads. One is enough. Two do not ignore 8.

The armour half gives back 10% of each hit taken while it is worn,
the way a Bulwark's Wall gives back its 20% (Patrick, 4 Oct). It is
not a warmth rule and not extra weight. A garment woven for armour
comes out named Master-Lined. One is enough: two give back 10%, not
20%. On a hit a Wall or a Cover also reaches, the two add, 30% back.
Like the Wall, a blow that kills outright is not softened, because
the engine applies it before anything can be given back.

The mark is the start of the garment's name, so a garment keeps it in
a trade, at any condition and through enchanting. A name typed at the
enchanting table is not a mark: the server names what is worn as it
named it, never as typed, so a piece named that there is not woven. A drop loses it for now: the engine places a
dropped piece without its name (#1719), and the garment comes back
without its mark until that is fixed in the fork.

## What you are handed

No skill points. Everybody starts with the same 5 to place
([Skill tree](../skill-tree.md)); the profession and its half place none.

## Where this is

The recipe gates are in the server. Master Weaver is, both halves:
the pick in the Esc menu, the weather half in the warmth, and the armour half on
the same path as the Wall. A dropped woven garment loses its mark
until #1719.
