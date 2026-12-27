"""
child-beds-cases.py (run by tests/test-9509-child-beds.js)

#9509. Patrick, 20 Dec 2026, page answer A: no children's beds. Skyrim's
child beds draw their adult bed's own model, but are named "Child's Bed",
carry the record flag a child may use them with and lack the RaceToScale
keyword. scripts/mods/Build-LastPlugin.py carries every FURN whose EDID
names BedChild as a copy of the adult bed its EDID names without "Child".
This runs those two steps over made-up plugins:

  C1  the child beds found are the winning FURN whose EDID names BedChild,
      each with its adult bed; an adult bed, a deleted child bed and other
      furniture are left;
  C2  the copy is the child bed's own id carrying the adult bed: every field
      the adult's in its order (its name, keyword and markers) but the EDID,
      and the adult's record flags with no child flag;
  C3  a child bed with no adult bed of its name, and one whose model is not
      its adult bed's, stop the build;
  C4  an adult bed with marker entries (ENAM, NAM0, FNMK) and an associated
      spell (NAM1), as seven of Skyrim's adult beds have, is copied whole:
      the indexes and disabled entry points as they are, the marker keyword
      and the spell moved into the plugin's numbering (the content build of
      21 Dec 2026 stopped on CommonBedChild01L's ENAM).

Read only, apart from its own temporary folder.
"""

import importlib.util
import os
import struct
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOL = os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py')
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


spec = importlib.util.spec_from_file_location('build_last_plugin', TOOL)
blp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(blp)


def sub(tag, body):
    return tag + struct.pack('<H', len(body)) + body


def z(text):
    return text.encode('ascii') + b'\0'


def record(tag, fid, subs, flags=0):
    data = b''.join(subs)
    return tag + struct.pack('<IIIIHH', len(data), flags, fid, 0, 44, 0) + data


def group(label, recs):
    body = b''.join(recs)
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<IIHH', 0, 0, 0, 0) + body


def plugin_bytes(masters, groups, flags=0):
    head = sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800))
    for m in masters:
        head += sub(b'MAST', z(m)) + sub(b'DATA', struct.pack('<Q', 0))
    return b'TES4' + struct.pack('<IIIIHH', len(head), flags, 0, 0, 44, 0) + head + b''.join(groups)


ADULT_FLAGS = 0x10000000
CHILD_FLAGS = 0x30000000


def bed(fid, edid, name, model, keywords, marker, obnd=(-84, -88, 0, 87, 88, 72), flags=ADULT_FLAGS):
    subs = [sub(b'EDID', z(edid)), sub(b'OBND', struct.pack('<6h', *obnd)), sub(b'FULL', z(name)),
            sub(b'MODL', z(model))]
    if keywords:
        subs += [sub(b'KSIZ', struct.pack('<I', len(keywords))),
                 sub(b'KWDA', struct.pack('<%dI' % len(keywords), *keywords))]
    subs += [sub(b'PNAM', struct.pack('<I', 0)), sub(b'FNAM', struct.pack('<H', 0)),
             sub(b'KNAM', struct.pack('<I', 0)), sub(b'MNAM', struct.pack('<I', marker)),
             sub(b'WBDT', struct.pack('<BB', 0, 0xff)), sub(b'FNPR', struct.pack('<HH', 0, 1))]
    return record(b'FURN', fid, subs, flags)


RACE_TO_SCALE = 0x300
COMMON = 'Furniture\\Common\\CommonBed01.nif'
NOBLE = 'Furniture\\Noble\\NobleBedSingle01.nif'


def build(extra_master=(), extra_later=()):
    tmp = tempfile.mkdtemp(prefix='test-9509-beds-')
    files = {
        'Master.esm': plugin_bytes([], [
            group(b'FURN', [bed(0x100, 'CommonBed01', 'Bed', COMMON, [RACE_TO_SCALE], 0x7),
                            bed(0x101, 'CommonBedChild01', "Child's Bed", COMMON, [], 0x3,
                                obnd=(0, 0, 0, 0, 0, 0), flags=CHILD_FLAGS),
                            bed(0x102, 'NobleBedSingle01', 'Bed', NOBLE, [RACE_TO_SCALE], 0x7),
                            bed(0x103, 'NobleBedChildSingle01', "Child's Bed", NOBLE, [], 0x3, flags=CHILD_FLAGS),
                            bed(0x104, 'UpperBedChildSingle01', "Child's Bed", COMMON, [], 0x3, flags=CHILD_FLAGS),
                            bed(0x105, 'WoodChoppingBlock', 'Chopping Block', 'Block.nif', [], 0x1)]
                  + list(extra_master)),
            group(b'KYWD', [record(b'KYWD', RACE_TO_SCALE, [sub(b'EDID', z('RaceToScale'))])]),
        ]),
        # A later plugin renames the adult common bed, and deletes one child bed.
        'Later.esp': plugin_bytes(['Master.esm'], [
            group(b'FURN', [bed(0x100, 'CommonBed01', 'Plain Bed', COMMON, [RACE_TO_SCALE], 0x7),
                            record(b'FURN', 0x104, [], flags=blp.DELETED)] + list(extra_later)),
        ]),
    }
    plugins = []
    for i, name in enumerate(['Master.esm', 'Later.esp']):
        path = os.path.join(tmp, name)
        with open(path, 'wb') as fh:
            fh.write(files[name])
        plugins.append(blp.Plugin(path, name, i))
    return plugins, blp.winners(plugins, {b'FURN'})


def stops(fn):
    try:
        fn()
    except SystemExit as x:
        return str(x)
    return ''


plugins, win = build()

# ---- C1
found = blp.child_bed_sources(plugins, win)
yes('C1 the child beds found are the two left, each with its adult bed',
    [(c.fid, a.fid, edid) for c, a, edid in found] ==
    [(0x101, 0x100, 'CommonBedChild01'), (0x103, 0x102, 'NobleBedChildSingle01')])
yes('C1 the adult bed taken is the one the later plugin wins', plugins[found[0][1].pi].name == 'Later.esp')

# ---- C2: built as the plugin builds it, names first, then numbers.
child, adult, edid = found[0]
rn = blp.Renumber()
blp.child_bed_override(plugins, child, adult, edid, rn, lambda s, k: {})
rn.masters = sorted(rn.named, key=lambda n: ['master.esm', 'later.esp'].index(n))
fid, flags, data, entry = blp.child_bed_override(plugins, child, adult, edid, rn, lambda s, k: {})
got = blp.subrecords(data)
want = blp.subrecords(plugins[adult.pi].data(adult))
d = dict(got)
yes('C2 it is the child bed itself, by its own id', fid == 0x101 and entry is child)
yes('C2 it keeps the child bed\'s EDID', d[b'EDID'] == b'CommonBedChild01\0')
yes('C2 every other field is the adult bed\'s, in its order',
    [t for t, _ in got] == [t for t, _ in want] and
    all(body == dict(want)[t] for t, body in got if t != b'EDID'))
yes('C2 so its name, RaceToScale keyword and markers are the adult bed\'s',
    d[b'FULL'] == b'Plain Bed\0' and struct.unpack('<I', d[b'KWDA'])[0] == RACE_TO_SCALE and
    struct.unpack('<I', d[b'MNAM'])[0] == 0x7)
yes('C2 its record flags are the adult bed\'s, with no child flag',
    flags == ADULT_FLAGS and not flags & blp.CHILD_BED_FLAG)

# ---- C3
p2, w2 = build(extra_master=[bed(0x106, 'DweBedChildSingle01', "Child's Bed", COMMON, [], 0x3, flags=CHILD_FLAGS)])
yes('C3 a child bed with no adult bed of its name stops the build',
    'has no adult bed DweBedSingle01' in stops(lambda: blp.child_bed_sources(p2, w2)))
p3, w3 = build(extra_later=[bed(0x103, 'NobleBedChildSingle01', "Child's Bed", COMMON, [], 0x3, flags=CHILD_FLAGS)])
yes('C3 a child bed that draws another model stops the build',
    'does not draw its adult bed' in stops(lambda: blp.child_bed_sources(p3, w3)))

# ---- C4
MARKED = [sub(b'EDID', z('CommonBed01L')), sub(b'OBND', struct.pack('<6h', -84, -88, 0, 87, 88, 72)),
          sub(b'FULL', z('Bed')), sub(b'MODL', z(COMMON)),
          sub(b'KSIZ', struct.pack('<I', 1)), sub(b'KWDA', struct.pack('<I', RACE_TO_SCALE)),
          sub(b'PNAM', struct.pack('<I', 0)), sub(b'FNAM', struct.pack('<H', 0)),
          sub(b'KNAM', struct.pack('<I', 0)), sub(b'MNAM', struct.pack('<I', 0x3)),
          sub(b'WBDT', struct.pack('<BB', 0, 0xff)), sub(b'NAM1', struct.pack('<I', 0x400)),
          sub(b'ENAM', struct.pack('<i', 0)), sub(b'NAM0', struct.pack('<HH', 0, 0x4)),
          sub(b'FNMK', struct.pack('<I', RACE_TO_SCALE)),
          sub(b'ENAM', struct.pack('<i', 1)), sub(b'NAM0', struct.pack('<HH', 0, 0x8)),
          sub(b'FNPR', struct.pack('<HH', 1, 1)), sub(b'FNPR', struct.pack('<HH', 1, 2))]
p4, w4 = build(extra_master=[record(b'FURN', 0x107, MARKED, ADULT_FLAGS),
                             bed(0x108, 'CommonBedChild01L', "Child's Bed", COMMON, [], 0x3, flags=CHILD_FLAGS)])
pair = [f for f in blp.child_bed_sources(p4, w4) if f[2] == 'CommonBedChild01L']
yes('C4 the marked child bed is found with its marked adult bed', len(pair) == 1 and pair[0][1].fid == 0x107)
child, adult, edid = pair[0]
rn = blp.Renumber()
why = stops(lambda: blp.child_bed_override(p4, child, adult, edid, rn, lambda s, k: {}))
yes('C4 an adult bed with marker entries and a spell is copied, not stopped: ' + (why or 'copied'), not why)
rn.masters = sorted(rn.named, key=lambda n: ['master.esm', 'later.esp'].index(n))
_, _, data, _ = blp.child_bed_override(p4, child, adult, edid, rn, lambda s, k: {})
got = blp.subrecords(data)
want = blp.subrecords(p4[adult.pi].data(adult))
own = rn.masters.index('master.esm') << 24
yes('C4 every field is the adult bed\'s in its order, the marker indexes and entry points as they are',
    [t for t, _ in got] == [t for t, _ in want] and
    all(a == b for (t, a), (_, b) in zip(got, want) if t in (b'ENAM', b'NAM0', b'FNPR')))
yes('C4 the marker keyword and the spell move into the plugin\'s numbering',
    dict(got)[b'FNMK'] == struct.pack('<I', own | RACE_TO_SCALE) and dict(got)[b'NAM1'] == struct.pack('<I', own | 0x400))

print('%s  child-beds-cases: %d passed, %d failed' % ('FAIL' if failed else 'PASS', passed, failed))
raise SystemExit(1 if failed else 0)
