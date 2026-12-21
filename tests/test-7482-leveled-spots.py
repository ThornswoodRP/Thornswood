"""
test-7482-leveled-spots.py

#7482. A placed actor whose base takes its traits from a leveled list was
three creatures: the NPC catalogue judged the list's first entry, the server
picked any entry at random and saved it, and each person's game picked by its
own level. scripts/dev/Build-NpcPopulation.py now picks one creature for each
such spot, and scripts/mods/Build-LastPlugin.py (step 1b, picked_spot)
overrides the spot as the winning record exactly, with only its base changed
to the picked creature. This holds picked_spot on a record made here, without
the game:

  1  every field the kept leveled spots carry (measured on One, 6 Dec 2026)
     is copied, each form id in it moved into the plugin's numbering, and in
     the record's own order;
  2  the base is the picked creature, in the base's own place, and the list's
     head the spot placed is named nowhere, so it makes no master;
  3  a field the copy does not know, and a record with no base or no
     position, stop the build.

    python tests/test-7482-leveled-spots.py

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import struct
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_last', os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'))
bl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bl)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def stops(fn, *a):
    try:
        fn(*a)
    except SystemExit as x:
        return str(x)
    return ''


class Source(object):
    """A plugin with two masters, holding one placed actor."""

    def __init__(self, body):
        self.name = 'Marsh.esp'
        self.masters = ['Skyrim.esm', 'Dawnguard.esm']
        self.localised = False
        self.body = body

    def owner(self, fid):
        idx = fid >> 24
        return self.masters[idx] if idx < len(self.masters) else self.name

    def data(self, e):
        return self.body


def u32(v):
    return struct.pack('<I', v)


def ws(s):
    return struct.pack('<H', len(s)) + s


# A script on the spot with one object property: ver 5, object format 2.
VMAD = (struct.pack('<hh', 5, 2) + struct.pack('<H', 1) + ws(b'defaultOnDeath') + bytes([0]) +
        struct.pack('<H', 1) + ws(b'Target') + bytes([1, 1]) + struct.pack('<HhI', 0, -1, 0x01000ABC))
HEAD = 0x0001B2C3          # Skyrim.esm's LvlAnimalMarshPredator, as placed
FIELDS = [
    (b'EDID', b'MarshSpot01\x00'),
    (b'VMAD', VMAD),
    (b'NAME', u32(HEAD)),
    (b'XEZN', u32(0x01000800)),
    (b'XPRD', struct.pack('<f', 1.75)),
    (b'XPPA', b''),
    (b'INAM', u32(0x02000500)),
    (b'PDTO', u32(0) + u32(0x02000400)),
    (b'PDTO', u32(1) + b'ATCK'),
    (b'XLCM', struct.pack('<i', 2)),
    (b'XLKR', u32(0x0000ABCD) + u32(0x02001234)),
    (b'XAPD', bytes([1])),
    (b'XAPR', u32(0x02001235) + struct.pack('<f', 0.5)),
    (b'XLRT', u32(0x000130F8) + u32(0x01000FFF)),
    (b'XLRL', u32(0x0001F000)),
    (b'XLCN', u32(0x01003333)),
    (b'XESP', u32(0x02001236) + bytes([1, 0, 0, 0])),
    (b'XSCL', struct.pack('<f', 1.25)),
    (b'DATA', struct.pack('<6f', 1, 2, 3, 0, 0, 0.5)),
]
e = bl.Entry(b'ACHR', 0, 0x02001000, 0, 0, (None, 0x02000900, 9, None, None), 0)
src = Source(bl.pack_subrecords(FIELDS))
PICK = ('skyrim.esm', 0x023AB9)   # the frostbite spider the catalogue picked


def made(source):
    rn = bl.Renumber()
    bl.picked_spot(source, e, PICK, rn, None, 'Marsh.esp ACHR')
    rn.masters = [n for n in ['skyrim.esm', 'dawnguard.esm', 'other.esm', 'marsh.esp'] if n in rn.named]
    return rn, bl.picked_spot(source, e, PICK, rn, None, 'Marsh.esp ACHR')


rn, pairs = made(src)
idx = {m: i for i, m in enumerate(rn.masters)}
tags = [t for t, _ in pairs]
got = dict(pairs)

# 1
yes('1 every field is copied, in the record\'s own order', tags == [t for t, _ in FIELDS])
yes('1 the masters are the plugins the fields name: ' + ', '.join(rn.masters),
    rn.masters == ['skyrim.esm', 'dawnguard.esm', 'marsh.esp'])
own = idx['marsh.esp'] << 24
yes('1 the linked reference keeps its keyword and moves its reference',
    got[b'XLKR'] == u32(0x0000ABCD) + u32(own | 0x1234))
yes('1 the activate parent moves its reference and keeps its delay',
    got[b'XAPR'] == u32(own | 0x1235) + struct.pack('<f', 0.5))
yes('1 the enable parent moves its reference and keeps its flags',
    got[b'XESP'] == u32(own | 0x1236) + bytes([1, 0, 0, 0]))
yes('1 the encounter zone, location, location reference types and location reference move',
    got[b'XEZN'] == u32((idx['dawnguard.esm'] << 24) | 0x800) and
    got[b'XLCN'] == u32((idx['dawnguard.esm'] << 24) | 0x3333) and
    got[b'XLRT'] == u32(0x000130F8) + u32((idx['dawnguard.esm'] << 24) | 0xFFF) and
    got[b'XLRL'] == u32(0x0001F000))
tree = bl.vmad_parse(got[b'VMAD'], False)
yes('1 the script stays, its object property moved',
    tree['scripts'][0]['name'] == b'defaultOnDeath' and
    tree['scripts'][0]['props'][0]['value']['fid'] == (idx['dawnguard.esm'] << 24) | 0xABC)
yes('1 the editor id, level, scale, activate flags and position are the record\'s own bytes',
    all(got[t] == b for t, b in FIELDS if t in (b'EDID', b'XLCM', b'XSCL', b'XAPD', b'DATA')))

yes('1 the patrol keeps idle time and marker, remaps references and keeps the subtype',
    got[b'XPRD'] == struct.pack('<f', 1.75) and got[b'XPPA'] == b'' and got[b'INAM'] == u32(own | 0x500) and
    [b for t, b in pairs if t == b'PDTO'] == [u32(0) + u32(own | 0x400), u32(1) + b'ATCK'])

# 2
yes('2 the base is the picked creature, where the base was',
    got[b'NAME'] == u32((idx['skyrim.esm'] << 24) | 0x023AB9) and tags.index(b'NAME') == 2)
alone = Source(bl.pack_subrecords([(b'NAME', u32(0x02000777)), (b'DATA', struct.pack('<6f', 0, 0, 0, 0, 0, 0))]))
rn2 = bl.Renumber()
bl.picked_spot(alone, e, PICK, rn2, None, 'Marsh.esp ACHR')
yes('2 the head the spot placed (here one of the plugin\'s own) is named nowhere, so it makes no master',
    rn2.named == {'skyrim.esm'})

# 3
odd = Source(bl.pack_subrecords(FIELDS[:-1] + [(b'XRGD', b'\x00' * 28), FIELDS[-1]]))
yes('3 a field the copy does not know stops the build',
    'XRGD, which this does not know how to copy' in stops(made, odd))
yes('3 a record with no base stops the build',
    'one base and its position' in stops(made, Source(bl.pack_subrecords([f for f in FIELDS if f[0] != b'NAME']))))
yes('3 a record with no position stops the build',
    'one base and its position' in stops(made, Source(bl.pack_subrecords([f for f in FIELDS if f[0] != b'DATA']))))

bad_topic = Source(bl.pack_subrecords(FIELDS + [(b'PDTO', u32(2) + u32(1))]))
yes('3 unknown patrol-topic encodings stop instead of copying old IDs',
    'unknown patrol topic type' in stops(made, bad_topic))

# 4: a winning restricted parent is not emitted. Compare the logical data,
# including the CELL name after localization, before choosing either source.
def parent(name, pairs, flags=0, localised=False):
    source = Source(bl.pack_subrecords(pairs))
    source.name = name
    source.localised = localised
    return source, bl.Entry(b'CELL', flags, 0x900, 0, 0, (None, None, 0, None, None), 0)

cell = [(b'EDID', b'SleepingTreeCave01\x00'), (b'FULL', u32(1)), (b'DATA', b'\x01\x00')]
allowed, a = parent('Skyrim.esm', cell, localised=True)
restricted, r = parent('Blocked.esp', [cell[0], (b'FULL', b'Sleeping Tree Cave\x00'), cell[2]])
altered, changed = parent('Blocked.esp', [cell[0], (b'FULL', b'Renamed Cell\x00'), cell[2]])
def names(source, kind):
    return {1: b'Sleeping Tree Cave'}
def parent_changes(source, e):
    if not hasattr(bl, 'parent_changes'):
        return None
    return bl.parent_changes(source, e, allowed, a, bl.Renumber(), names, 'CELL fixture')
yes('4 a matching restricted parent can use the allowed lower record',
    parent_changes(restricted, r) == [])
yes('4 a changed restricted parent is rejected by the equivalence proof',
    parent_changes(altered, changed) == ['FULL'])
flagged, flagged_cell = parent('Blocked.esp', [cell[0], (b'FULL', b'Sleeping Tree Cave\x00'), cell[2]],
                              flags=0x800)
yes('4 different header flags also reject an otherwise identical parent',
    parent_changes(flagged, flagged_cell) == ['record flags'])

print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
