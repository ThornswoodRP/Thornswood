"""The two enchanted Dawnguard armors in the last chest under Falkreath (#10494).

Patrick, 27 December 2026: the last chests of the Storyteller's cleansing hold
the Dawnguard's gear, one heavy and one light armor with master enchantments
among it. Skyrim makes no enchanted Dawnguard armor, and a chest here gives a
record and never an enchantment beside it, so each is a record of our own: the
Dawnguard's armor copied whole, every form id in this plugin's numbering and
its localised words written in plain, with its own editor id and name, the
enchantment Skyrim's own armors of that name wear, and the armor it is made
from as its template, the way Skyrim's enchanted armors have it.
"""
import os
import struct

MASTER = 'Dawnguard.esm'
# (editor id, name, the armor it copies and its editor id, the enchantment out
# of Skyrim.esm: Health06 is what the Daedric Armor of Peerless Health wears,
# Stamina06 its match for stamina.)
ARMORS = (
    ('ThornswoodDawnguardHeavyArmorHealth', 'Dawnguard Heavy Armor of Peerless Health',
     0x0F3F7, 'DLC1ArmorDawnguardCuirassHeavy1', 0x000BDFFE),
    ('ThornswoodDawnguardArmorStamina', 'Dawnguard Armor of Peerless Stamina',
     0x0F3FB, 'DLC1ArmorDawnguardCuirassLight1', 0x000BE023),
)
MASTER_RECORDS = tuple(row[0] for row in ARMORS)


def master_records(c, masters_dir, plugin_masters):
    """The two armors, each a copy of the Dawnguard's own. Raises ValueError
    when the armor is not the record it was read as."""
    last = c.last_plugin_module()
    names = [m.lower() for m in plugin_masters]
    index = names.index(MASTER.lower())
    src = last.Plugin(os.path.join(masters_dir, plugin_masters[index]), plugin_masters[index], index)
    armors = {src.gid(e.fid)[1]: e for e in c.top_group_records(src, b'ARMO')
              if src.gid(e.fid)[0] == MASTER.lower()}
    tables = {}

    def strings(s, kind):
        if (s.name, kind) not in tables:
            tables[(s.name, kind)] = last.string_table(masters_dir, s.name, kind)
        return tables[(s.name, kind)]

    rn = last.Renumber()
    rn.masters = names
    out = []
    for edid, name, base, base_edid, enchantment in ARMORS:
        what = '%s ARMO 0x%06X' % (MASTER, base)
        e = armors.get(base)
        if e is None:
            raise ValueError('%s has no %s' % (MASTER, what))
        out.append(c.own_record(b'ARMO', c.own_id(edid), enchanted(
            c, last.copy_record(src, e, rn, strings, what), what, base_edid, edid, name,
            enchantment, (index << 24) | base)))
    return out


def enchanted(c, pairs, what, base_edid, edid, name, enchantment, template):
    """A copied armor's subrecords made into its enchanted one: its editor id
    and name its own, the enchantment after its bounds and name, and the armor
    it came from as its template at the end, where Skyrim writes them."""
    tags = [t for t, _ in pairs]
    if tags.count(b'EDID') != 1 or tags.count(b'FULL') != 1 or b'EITM' in tags or b'TNAM' in tags:
        raise ValueError('%s is not a plain armor: %s' % (what, b' '.join(tags).decode('latin1')))
    if dict(pairs)[b'EDID'] != c.zstr(base_edid):
        raise ValueError('%s is %r, not %s' % (what, dict(pairs)[b'EDID'], base_edid))
    out = []
    for tag, body in pairs:
        out.append((tag, {b'EDID': c.zstr(edid), b'FULL': c.zstr(name)}.get(tag, body)))
        if tag == b'FULL':
            out.append((b'EITM', struct.pack('<I', enchantment)))
    return out + [(b'TNAM', struct.pack('<I', template))]
