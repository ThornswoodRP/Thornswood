"""The Prisoner's Cuffs a smith forges for the guards (#10365).

Patrick, 23 Dec 2026: cuffs are a crafted item, used up by each use, and no
guard is given a pair. Nothing in the load order made Skyrim's own pair, the
one the server binds a prisoner with (game/gamemode/cuffs.ts), so the forge
does: two iron ingots for the shackles and chain, a leather strip to line
them, one pair at a time. All novice materials, so novice Edgewright work,
like the forge's other small iron goods (records/recipe-owners.json).
"""

PRISONER_CUFFS = 0x0010E039   # Skyrim's Prisoner's Cuffs (ARMO dunPrisonerCuffsPlayer)


def records(c):
    edid = 'ThornswoodRecipePrisonerCuffs'
    return [c.cobj(c.own_id(edid), edid, [(c.IRON_INGOT, 2), (c.LEATHER_STRIPS, 1)], PRISONER_CUFFS, c.FORGE_KEYWORD)]
