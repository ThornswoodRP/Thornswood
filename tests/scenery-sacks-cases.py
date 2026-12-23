"""
scenery-sacks-cases.py (run by tests/test-9500-scenery-sacks.js)

#9500. Patrick, 20 Dec 2026, page answer A on q-9500-scenery-sacks: every
scenery sack of JK's Skyrim's two kinds becomes an ordinary empty sack that
opens, wherever it stands; barrels and crates stay scenery. JK's places two
static sacks, XJKsacklargeMorthal and XJKlargesackflat, each the size of a
container sack, and Dawnstar's dock counterweights are two more (#9650;
Patrick, 22 Dec 2026, page answer A on q-9650-counterweight-sacks).
scripts/mods/Build-LastPlugin.py carries every placed one as
the same placement with that container as its base. This runs those steps
over small records made here, without the game:

  S1  each static is paired with its container, read from the winning
      records;
  S2  a static or container no plugin carries, one whose EDID is not the
      one measured, and one that draws another mesh than the one measured
      stop the build; bounds are not compared, since JK's typed Dawnstar's
      counterweight sacks much wider bounds than their meshes (#9650);
  S3  the build's scan finds every placed sack, whichever plugin wins it,
      and nothing else placed;
  S4  a sack's override is its own placement, every field and form id its
      own, with only its base the container, in NAME's place; a placement
      carrying a field the builder does not know stops the build.

Read only.
"""

import importlib.util
import os
import struct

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


def stops(fn):
    try:
        fn()
    except SystemExit as x:
        return str(x)
    return ''


def fid4(f):
    return struct.pack('<I', f)


class FakePlugin(object):
    """A plugin of made-up records: {fid: [(tag, body)]}, with masters."""

    def __init__(self, name, index, masters, records):
        self.name, self.index, self.masters, self.records = name, index, masters, records

    def owner(self, fid):
        idx = fid >> 24
        return self.masters[idx] if idx < len(self.masters) else self.name

    def gid(self, fid):
        return (self.owner(fid).lower(), fid & 0xFFFFFF)

    def data(self, e):
        return blp.pack_subrecords(self.records[(e.tag, e.fid)])


def z(text):
    return text.encode('ascii') + b'\0'


MORTHAL_BOUNDS = struct.pack('<6h', -20, -24, -28, 20, 31, 33)
FLAT_BOUNDS = struct.pack('<6h', -22, -20, -7, 22, 20, 7)
FLAT02_BOUNDS = struct.pack('<6h', -24, -42, -19, 24, 42, 18)
WEIGHT_BOUNDS = struct.pack('<6h', -117, -28, -117, 117, 28, 117)
JK = 0x01000000


def load_order(sky_extra=None, jk_extra=None, later_extra=None, edits=None):
    sky = {
        (b'CONT', 0x097F68): [(b'EDID', z('MiscSack02LargeFlat')), (b'OBND', FLAT_BOUNDS),
                              (b'MODL', z('Clutter\\Containers\\MiscSack02LargeFlat.nif'))],
        (b'CONT', 0x097F6E): [(b'EDID', z('MiscSackLargeFlat02')), (b'OBND', FLAT02_BOUNDS),
                              (b'MODL', z('Clutter\\Containers\\MiscSackLargeFlat02.nif'))],
        (b'STAT', 0x0F0001): [(b'EDID', z('Barrel02Static')), (b'OBND', FLAT_BOUNDS)],
    }
    jk = {
        (b'STAT', JK | 0x024582): [(b'EDID', z('XJKsacklargeMorthal')), (b'OBND', MORTHAL_BOUNDS),
                                   (b'MODL', z('Clutter\\Containers\\XJKMiscSackLargeFlat01.nif'))],
        (b'CONT', JK | 0x0244C9): [(b'EDID', z('XJKMiscSackLargeFlat01')), (b'OBND', MORTHAL_BOUNDS),
                                   (b'MODL', z('Clutter\\Containers\\MiscSackLargeFlat01.nif'))],
        # Dawnstar's dock counterweights (#9650): JK's meshes, much wider bounds.
        (b'STAT', JK | 0x001BAF): [(b'EDID', z('XJKcounterweightSackSnow')), (b'OBND', WEIGHT_BOUNDS),
                                   (b'MODL', z('Clutter\\Containers\\XJKMiscSackLargeFlat01.nif'))],
        (b'STAT', JK | 0x001BDB): [(b'EDID', z('XJKcounterweightSack2Snow')), (b'OBND', WEIGHT_BOUNDS),
                                   (b'MODL', z('Clutter\\Containers\\XJKMiscSackLargeFlat02.nif'))],
        (b'REFR', JK | 0x030001): [(b'NAME', fid4(JK | 0x001BAF)),
                                   (b'DATA', struct.pack('<6f', 27000, 108300, 0, 0, 0, 0))],
        (b'REFR', JK | 0x030002): [(b'NAME', fid4(JK | 0x001BDB)),
                                   (b'DATA', struct.pack('<6f', 27010, 108310, 0, 0, 0, 0))],
        (b'STAT', JK | 0x024AE8): [(b'EDID', z('XJKlargesackflat')), (b'OBND', FLAT_BOUNDS),
                                   (b'MODL', z('Clutter\\Containers\\MiscSack02LargeFlat.nif'))],
        # The sack by the Moorside Inn: an EDID-less placement with a scale,
        # a location and a linked reference.
        (b'REFR', JK | 0x024455): [(b'NAME', fid4(JK | 0x024582)), (b'XSCL', struct.pack('<f', 1.2)),
                                   (b'XLCN', fid4(0x018A53)),
                                   (b'XLKR', fid4(0) + fid4(JK | 0x024456)),
                                   (b'DATA', struct.pack('<6f', -40095, 65547, -10, 0, 0, 1.5))],
        # A flat sack, and a barrel that stays scenery.
        (b'REFR', JK | 0x024500): [(b'NAME', fid4(JK | 0x024AE8)),
                                   (b'DATA', struct.pack('<6f', 10, 20, 30, 0, 0, 0))],
        (b'REFR', JK | 0x024501): [(b'NAME', fid4(0x0F0001)),
                                   (b'DATA', struct.pack('<6f', 10, 20, 30, 0, 0, 0))],
    }
    later = {
        # A later plugin moves the guard house sack, and places a flat sack of its own.
        (b'REFR', JK | 0x024425): [(b'EDID', z('GuardHouseSack')), (b'NAME', fid4(JK | 0x024582)),
                                   (b'DATA', struct.pack('<6f', -40377, 66417, 0, 0, 0, 0))],
        (b'REFR', 0x02000800): [(b'NAME', fid4(JK | 0x024AE8)),
                                (b'XESP', fid4(JK | 0x024455) + struct.pack('<I', 0)),
                                (b'DATA', struct.pack('<6f', 1, 2, 3, 0, 0, 0))],
    }
    jk_master_ref = {(b'REFR', JK | 0x024425): [(b'NAME', fid4(JK | 0x024582)),
                                                (b'DATA', struct.pack('<6f', -40370, 66410, 0, 0, 0, 0))]}
    jk.update(jk_master_ref)
    for table, extra in ((sky, sky_extra), (jk, jk_extra), (later, later_extra)):
        table.update(extra or {})
    for (table, key), subs in (edits or {}).items():
        {'sky': sky, 'jk': jk, 'later': later}[table][key] = subs
    plugins = [FakePlugin('Skyrim.esm', 0, [], sky),
               FakePlugin('JKs Skyrim.esp', 1, ['Skyrim.esm'], jk),
               FakePlugin('Later.esp', 2, ['Skyrim.esm', 'JKs Skyrim.esp'], later)]
    win = {}
    for p in plugins:
        for (tag, fid), subs in p.records.items():
            win[(tag, p.gid(fid))] = blp.Entry(tag, 0, fid, 0, 0, None, p.index)
    return plugins, win


plugins, win = load_order()
MORTHAL = ('jks skyrim.esp', 0x024582)
FLAT = ('jks skyrim.esp', 0x024AE8)
WEIGHT = ('jks skyrim.esp', 0x001BAF)
WEIGHT2 = ('jks skyrim.esp', 0x001BDB)

# ---- S1
bases = blp.scenery_sack_bases(plugins, win)
yes('S1 each static sack is paired with its container',
    bases == {MORTHAL: ('jks skyrim.esp', 0x0244C9), FLAT: ('skyrim.esm', 0x097F68),
              WEIGHT: ('jks skyrim.esp', 0x0244C9), WEIGHT2: ('skyrim.esm', 0x097F6E)})
yes('S1 a counterweight sack is paired by the mesh it draws, though its bounds are much wider',
    bases[WEIGHT] == bases[MORTHAL])

# ---- S2
p, w = load_order()
del w[(b'CONT', ('skyrim.esm', 0x097F68))]
yes('S2 a container no plugin carries stops the build',
    'MiscSack02LargeFlat (97f68:skyrim.esm) is no longer in the load order' in
    stops(lambda: blp.scenery_sack_bases(p, w)))
p, w = load_order(edits={('jk', (b'STAT', JK | 0x024AE8)): [(b'EDID', z('SomethingElse')),
                                                             (b'OBND', FLAT_BOUNDS)]})
yes('S2 a static whose EDID is not the one measured stops the build',
    'is not the sack XJKlargesackflat' in stops(lambda: blp.scenery_sack_bases(p, w)))
barrel = load_order(later_extra={(b'CONT', 0x097F68): [(b'EDID', z('MiscSack02LargeFlat')),
                                                      (b'OBND', FLAT_BOUNDS),
                                                      (b'MODL', z('Clutter\\Containers\\Barrel01.nif'))]})
yes('S2 a container that draws another mesh than the one measured stops the build',
    'The sack MiscSack02LargeFlat draws Clutter\\Containers\\Barrel01.nif' in
    stops(lambda: blp.scenery_sack_bases(*barrel)))
bare = load_order(edits={('jk', (b'STAT', JK | 0x001BDB)): [(b'EDID', z('XJKcounterweightSack2Snow')),
                                                             (b'OBND', WEIGHT_BOUNDS)]})
yes('S2 a static that draws no mesh stops the build',
    'The sack XJKcounterweightSack2Snow draws nothing' in stops(lambda: blp.scenery_sack_bases(*bare)))

# ---- S3
scan = {g: blp.SACK for g in bases}
found, parents = blp.floor_scan(plugins, win, scan)
yes('S3 every placed sack is found, the winning placement of each, and nothing else',
    sorted((g, plugins[e.pi].name) for g, (e, _) in found.items()) ==
    [(('jks skyrim.esp', 0x024425), 'Later.esp'), (('jks skyrim.esp', 0x024455), 'JKs Skyrim.esp'),
     (('jks skyrim.esp', 0x024500), 'JKs Skyrim.esp'), (('jks skyrim.esp', 0x030001), 'JKs Skyrim.esp'),
     (('jks skyrim.esp', 0x030002), 'JKs Skyrim.esp'), (('later.esp', 0x000800), 'Later.esp')])

# ---- S4: built as the plugin builds it, names first, then numbers.
def override(entry, cont):
    rn = blp.Renumber()
    blp.scenery_sack_override(plugins, entry, cont, rn, lambda s, k: {})
    rn.masters = sorted(rn.named, key=lambda n: ['skyrim.esm', 'jks skyrim.esp', 'later.esp'].index(n))
    return rn, blp.scenery_sack_override(plugins, entry, cont, rn, lambda s, k: {})


inn = win[(b'REFR', ('jks skyrim.esp', 0x024455))]
rn, (fid, flags, data, entry) = override(inn, bases[MORTHAL])
got = blp.subrecords(data)
want = blp.subrecords(plugins[inn.pi].data(inn))
yes('S4 it is the sack\'s own placement, by its own id', entry is inn and fid == (1 << 24) | 0x024455)
yes('S4 its base is the container, in NAME\'s place',
    [t for t, _ in got] == [t for t, _ in want] and
    dict(got)[b'NAME'] == fid4((rn.masters.index('jks skyrim.esp') << 24) | 0x0244C9))
yes('S4 its scale, place, location and linked reference are its own',
    all(body == dict(want)[t] for t, body in got if t != b'NAME'))
moved = win[(b'REFR', ('jks skyrim.esp', 0x024425))]
rn, (fid, flags, data, entry) = override(moved, bases[MORTHAL])
d = dict(blp.subrecords(data))
yes('S4 the guard house sack keeps the later plugin\'s place and EDID',
    entry is moved and d[b'EDID'] == z('GuardHouseSack') and
    struct.unpack('<6f', d[b'DATA'])[:2] == (-40377.0, 66417.0))
later_flat = win[(b'REFR', ('later.esp', 0x000800))]
rn, (fid, flags, data, entry) = override(later_flat, bases[FLAT])
d = dict(blp.subrecords(data))
yes('S4 a flat sack is Skyrim\'s container, and its enable parent is renumbered',
    d[b'NAME'] == fid4((rn.masters.index('skyrim.esm') << 24) | 0x097F68) and
    d[b'XESP'][:4] == fid4((rn.masters.index('jks skyrim.esp') << 24) | 0x024455))
weight2 = win[(b'REFR', ('jks skyrim.esp', 0x030002))]
rn, (fid, flags, data, entry) = override(weight2, bases[WEIGHT2])
d = dict(blp.subrecords(data))
yes('S4 a second counterweight sack is Skyrim\'s MiscSackLargeFlat02 where it hung',
    entry is weight2 and d[b'NAME'] == fid4((rn.masters.index('skyrim.esm') << 24) | 0x097F6E) and
    struct.unpack('<6f', d[b'DATA'])[:2] == (27010.0, 108310.0))
p, w = load_order(edits={('jk', (b'REFR', JK | 0x024500)): [(b'NAME', fid4(JK | 0x024AE8)), (b'XZZZ', b'1234'),
                                                             (b'DATA', struct.pack('<6f', 0, 0, 0, 0, 0, 0))]})
yes('S4 a placement carrying a field the builder does not know stops the build',
    'carries XZZZ, which this does not know how to copy' in
    stops(lambda: blp.scenery_sack_override(p, w[(b'REFR', ('jks skyrim.esp', 0x024500))], bases[FLAT],
                                            blp.Renumber(), lambda s, k: {})))

print('%s  scenery-sacks-cases: %d passed, %d failed' % ('FAIL' if failed else 'PASS', passed, failed))
raise SystemExit(1 if failed else 0)
