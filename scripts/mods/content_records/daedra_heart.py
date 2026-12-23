"""The Daedra Heart, which a Conjuration Mage makes (#9760).

Nine recipes ask for a Daedra Heart (Chillrend, the Ebony Blade, Volendrung
and six more of the Edgewright's, and the Daedric battle staff and
quarterstaff), and nothing gave one. In Skyrim it comes off a dremora's body
(DeathItemDremora, read on the box on 22 Dec 2026), and no dremora stands in
Thornswood's world (game/data/NPC-SPAWNS.csv). Patrick, 22 Dec 2026, A on the
page (q-9760-missing-ingredients): a Conjuration Mage at master makes it.

Written at the writing desk, the Mage's bench, from what a summoner binds a
heart with: an empty grand soul gem (the Wardweaver's at master), void salts
and fire salts (both a Miner's at expert, at the quarry). The owner, the
school and the rank are named in records/recipe-owners.json, because the
writing desk's rule names only the Mage.
"""

DAEDRA_HEART = 0x0003AD5B   # Skyrim's Daedra Heart (INGR)
GRAND_SOUL_GEM = 0x0002E4FC  # Skyrim's empty grand soul gem (SLGM)
VOID_SALTS = 0x0003AD60     # Skyrim's Void Salts (INGR)


def records(c):
    edid = 'ThornswoodRecipeDaedraHeart'
    inputs = [(GRAND_SOUL_GEM, 1), (VOID_SALTS, 1), (c.FIRE_SALTS, 1)]
    return [c.cobj(c.own_id(edid), edid, inputs, DAEDRA_HEART, c.WRITING_DESK_KEYWORD)]
