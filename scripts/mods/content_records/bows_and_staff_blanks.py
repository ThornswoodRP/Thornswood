"""The two bows and three staff blanks the Woodwright makes (#4644).

Nothing in the load order made Skyrim's Hunting Bow or Long Bow (only cut
temper recipes named them) or its three unenchanted staves, which every
staff the Bladebinder keeps asks for (52 on 22 Dec 2026). All five are made
at the woodworking bench from novice materials, so they are novice Woodwright
work.
"""

HUNTING_BOW = 0x00013985        # Skyrim's Hunting Bow (WEAP)
LONG_BOW = 0x0003B562           # Skyrim's Long Bow (WEAP)
STAFF_CONJURATION = 0x0007E647  # Skyrim's Unenchanted Conjuration Staff (WEAP)
STAFF_DESTRUCTION = 0x000BE11F  # Skyrim's Unenchanted Destruction Staff (WEAP)
STAFF_RESTORATION = 0x00051B0C  # Skyrim's Unenchanted Restoration Staff (WEAP)


def records(c):
    staff = [(c.FIREWOOD, 2), (c.IRON_INGOT, 1), (c.LEATHER_STRIPS, 1)]
    made = [
        ('ThornswoodRecipeBowHunting', [(c.FIREWOOD, 2), (c.LEATHER_STRIPS, 2)], HUNTING_BOW),
        ('ThornswoodRecipeBowLong', [(c.FIREWOOD, 2), (c.LEATHER_STRIPS, 1)], LONG_BOW),
        ('ThornswoodRecipeStaffConjuration', staff, STAFF_CONJURATION),
        ('ThornswoodRecipeStaffDestruction', staff, STAFF_DESTRUCTION),
        ('ThornswoodRecipeStaffRestoration', staff, STAFF_RESTORATION),
    ]
    return [c.cobj(c.own_id(edid), edid, inputs, out, c.WOODWORKING_KEYWORD) for edid, inputs, out in made]
