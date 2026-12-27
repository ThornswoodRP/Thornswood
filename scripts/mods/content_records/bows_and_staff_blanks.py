"""The two bows and five staff blanks the Woodwright makes (#4644, #9760).

Nothing in the load order made Skyrim's Hunting Bow or Long Bow (only cut
temper recipes named them) or its unenchanted staves, which every staff the
Bladebinder keeps asks for (52 on 22 Dec 2026). The Illusion and Alteration
blanks joined on 22 Dec (#9760): Odin's staves of those schools went into the
open book on 20 Dec (#9616) and ask for them, so the makers check listed both
as waiting. All seven are made at the woodworking bench from novice
materials, so they are novice Woodwright work.
"""

HUNTING_BOW = 0x00013985        # Skyrim's Hunting Bow (WEAP)
LONG_BOW = 0x0003B562           # Skyrim's Long Bow (WEAP)
STAFF_CONJURATION = 0x0007E647  # Skyrim's Unenchanted Conjuration Staff (WEAP)
STAFF_DESTRUCTION = 0x000BE11F  # Skyrim's Unenchanted Destruction Staff (WEAP)
STAFF_RESTORATION = 0x00051B0C  # Skyrim's Unenchanted Restoration Staff (WEAP)
STAFF_ILLUSION = 0x0007A91B     # Skyrim's Unenchanted Illusion Staff (WEAP)
STAFF_ALTERATION = 0x0007E646   # Skyrim's Unenchanted Alteration Staff (WEAP)


def records(c):
    staff = [(c.FIREWOOD, 2), (c.IRON_INGOT, 1), (c.LEATHER_STRIPS, 1)]
    made = [
        ('ThornswoodRecipeBowHunting', [(c.FIREWOOD, 2), (c.LEATHER_STRIPS, 2)], HUNTING_BOW),
        ('ThornswoodRecipeBowLong', [(c.FIREWOOD, 2), (c.LEATHER_STRIPS, 1)], LONG_BOW),
        ('ThornswoodRecipeStaffConjuration', staff, STAFF_CONJURATION),
        ('ThornswoodRecipeStaffDestruction', staff, STAFF_DESTRUCTION),
        ('ThornswoodRecipeStaffRestoration', staff, STAFF_RESTORATION),
        ('ThornswoodRecipeStaffIllusion', staff, STAFF_ILLUSION),
        ('ThornswoodRecipeStaffAlteration', staff, STAFF_ALTERATION),
    ]
    return [c.cobj(c.own_id(edid), edid, inputs, out, c.WOODWORKING_KEYWORD) for edid, inputs, out in made]
