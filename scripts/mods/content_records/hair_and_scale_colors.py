"""The hair and scale colors of character creation (#8008), a color record
each. scripts/mods/character_colors.py has the colors, which the last plugin
puts on the races."""
import struct

from character_colors import HAIR_COLORS, SCALE_COLORS


def records(c):
    out = []
    for obj, edid, name, rgb in HAIR_COLORS + SCALE_COLORS:
        out.append(c.own_record(b'CLFM', 0x5000000 | obj, [
            (b'EDID', c.zstr('Thornswood' + edid)),
            (b'FULL', c.zstr(name)),
            (b'CNAM', bytes((*rgb, 0))),
            (b'FNAM', struct.pack('<I', 1)),
        ]))
    return out
