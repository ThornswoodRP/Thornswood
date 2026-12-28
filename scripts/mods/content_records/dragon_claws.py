"""The dragon claws people take where they lie (#8492).

Seven of Skyrim's claw doors had no key: their claws lie loose in the world,
and the last plugin switches off every loose item (#3077). Each claw gets an
activator that looks like it, which gives a character the claw once and never
leaves its spot, the way Folgunthur's Ivory Dragon Claw does (#8742, in
Build-LastPlugin.py). The server stands them (game/gamemode/dragon-claws.ts),
so nothing here is placed. Their models and bounds are the claws' own, read
from Skyrim.esm on 27 December 2026.
"""

# The claw's own bounds: two of the models start one unit further in.
WIDE = (-23, -8, -17, 8, 8, 14)
NARROW = (-22, -8, -17, 8, 8, 14)
CLAWS = (
    # name, model, bounds: the claw's item
    ('Iron', 'RuinsDragonClawIron', WIDE),          # 0008CDFA, Valthume
    ('Ebony', 'RuinsDragonClawEbony', WIDE),        # 0005AF48, Korvanjund
    ('Ruby', 'RuinsDragonClawRuby', WIDE),          # 0004B56C, Dead Men's Respite
    ('Emerald', 'RuinsDragonClawEmerald', NARROW),  # 000ED417, Reachwater Rock
    ('Glass', 'RuinsDragonClawGlass', NARROW),      # 0007C260, Forelhost
    ('Coral', 'RuinsDragonClawCoral01', WIDE),      # 000B634C, Yngol Barrow
    ('Sapphire', 'RuinsDragonClawSapphire', NARROW),  # 000663D7, Shroud Hearth Barrow
)


def records(c):
    out = []
    for name, model, box in CLAWS:
        edid = 'ThornswoodTake%sClaw' % name
        out.append(c.own_record(b'ACTI', c.own_id(edid), [
            (b'EDID', c.zstr(edid)), (b'OBND', c.bounds(box)), (b'FULL', c.zstr('%s Dragon Claw' % name)),
            (b'MODL', c.zstr('Clutter\\Ruins\\%s.nif' % model)), (b'RNAM', c.zstr('Take'))]))
    return out
