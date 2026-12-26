"""
test-8886-kept-off.py

#8886. Every person's game drew the plugin's own copy of each NPC and animal
the server keeps, until the server's copy took that reference over or the
world cleaner deleted it a moment later (70 of them in the only two Main
sessions that logged the cleaner, 10 and 11 Dec 2026). So
scripts/mods/Build-LastPlugin.py (step 1c) overrides every kept placed actor
initially disabled, as the winning record exactly with its enable parent left
out, and the engine server makes the kept ones all the same. This holds the
copy on records made here, without the game:

  1  every field of xEdit's placed-NPC definition is copied, each form id in
     it moved into the plugin's numbering, in the record's own order, and the
     enable parent is the one field left out;
  2  the owner keeps its own bytes after its form id, 4 or 12 bytes long;
  3  a leveled spot (1b) loses its enable parent the same way;
  4  the build switches the copy off and checks it: step 1c writes the
     DISABLED flag on both kinds of override, and the plugin check fails a
     kept actor that is not switched off or keeps an enable parent;
  5  a kept actor standing in a cell a never-copied plugin wins is switched
     off like any other, its cell taken from the plugin below and checked by
     step 6 (the giant aedc7 in Immersive Armors' 1520a stopped the content
     build when step 1c refused it); one that plugin itself places still
     stops the build.

    python tests/test-8886-kept-off.py

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import re
import struct
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
BUILD = os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py')
spec = importlib.util.spec_from_file_location('build_last', BUILD)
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


class Source(object):
    """A plugin with two masters, holding one placed actor."""

    def __init__(self, body):
        self.name = 'Town.esp'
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


FIELDS = [
    (b'EDID', b'TownTrader01\x00'),
    (b'NAME', u32(0x00013275)),
    (b'XEZN', u32(0x01000800)),
    (b'XRGD', b'\x01' * 28),
    (b'XRGB', struct.pack('<3f', 0.1, 0.2, 0.3)),
    (b'XPRD', struct.pack('<f', 2.0)),
    (b'XPPA', b''),
    (b'INAM', u32(0x02000500)),
    (b'TNAM', u32(0x01000600)),
    (b'XLCM', struct.pack('<i', 1)),
    (b'XMRC', u32(0x02000700)),
    (b'XCNT', struct.pack('<i', 3)),
    (b'XRDS', struct.pack('<f', 64.0)),
    (b'XHLP', struct.pack('<f', 50.0)),
    (b'XLKR', u32(0x0000ABCD) + u32(0x02001234)),
    (b'XAPD', bytes([1])),
    (b'XAPR', u32(0x02001235) + struct.pack('<f', 0.5)),
    (b'XCLP', b'\x00' * 8),
    (b'XLCN', u32(0x01003333)),
    (b'XLRL', u32(0x0001F000)),
    (b'XIS2', b''),
    (b'XLRT', u32(0x000130F8)),
    (b'XHOR', u32(0x02000800)),
    (b'XHTW', struct.pack('<f', 0.75)),
    (b'XFVC', struct.pack('<f', 1.0)),
    (b'XESP', u32(0x02001236) + bytes([0, 0, 0, 0])),
    (b'XOWN', u32(0x00028E77) + b'\x00\x00\x00\x00' + u32(1)),
    (b'XRNK', struct.pack('<i', 2)),
    (b'XEMI', u32(0x01000900)),
    (b'XMBR', u32(0x02000901)),
    (b'XIBS', b''),
    (b'XSCL', struct.pack('<f', 1.1)),
    (b'DATA', struct.pack('<6f', 1, 2, 3, 0, 0, 0.5)),
]
e = bl.Entry(b'ACHR', 0, 0x02001000, 0, 0, (None, 0x02000900, 9, None, None), 0)


def made(source, pick=None):
    rn = bl.Renumber()
    run = (lambda: bl.picked_spot(source, e, pick, rn, None, 'Town.esp ACHR')) if pick else \
        (lambda: bl.copy_record(source, e, rn, None, 'Town.esp ACHR'))
    run()
    rn.masters = [n for n in ['skyrim.esm', 'dawnguard.esm', 'town.esp'] if n in rn.named]
    return rn, bl.kept_off(run())


rn, pairs = made(Source(bl.pack_subrecords(FIELDS)))
idx = {m: i for i, m in enumerate(rn.masters)}
own = idx['town.esp'] << 24
dg = idx['dawnguard.esm'] << 24
got = dict(pairs)

# 1
yes('1 every field but the enable parent is copied, in the record\'s own order',
    [t for t, _ in pairs] == [t for t, _ in FIELDS if t != b'XESP'])
yes('1 the enable parent is left out', b'XESP' not in got)
yes('1 the horse, merchant container, multibound and patrol topic move into this plugin\'s numbering',
    got[b'XHOR'] == u32(own | 0x800) and got[b'XMRC'] == u32(own | 0x700) and
    got[b'XMBR'] == u32(own | 0x901) and got[b'TNAM'] == u32(dg | 0x600))
yes('1 the emittance moves', got[b'XEMI'] == u32(dg | 0x900))
yes('1 ragdoll, rotation, rank, count, radius, health, weight, favor cost, sandbox marks and colour are the '
    'record\'s own bytes',
    all(got[t] == b for t, b in FIELDS if t in (b'XRGD', b'XRGB', b'XRNK', b'XCNT', b'XRDS', b'XHLP', b'XHTW',
                                                  b'XFVC', b'XIS2', b'XIBS', b'XCLP')))

# 2
yes('2 the owner moves its form id and keeps its other 8 bytes',
    got[b'XOWN'] == u32((idx['skyrim.esm'] << 24) | 0x28E77) + b'\x00\x00\x00\x00' + u32(1))
short = [(t, u32(0x00028E77) if t == b'XOWN' else b) for t, b in FIELDS]
_, p2 = made(Source(bl.pack_subrecords(short)))
yes('2 a 4 byte owner is a form id alone', dict(p2)[b'XOWN'] == u32((idx['skyrim.esm'] << 24) | 0x28E77))

# 3
spot = [(t, b) for t, b in FIELDS if t in (b'EDID', b'NAME', b'XLKR', b'XESP', b'DATA')]
_, p3 = made(Source(bl.pack_subrecords(spot)), pick=('skyrim.esm', 0x023AB9))
yes('3 a leveled spot loses its enable parent too and keeps the rest',
    [t for t, _ in p3] == [b'EDID', b'NAME', b'XLKR', b'DATA'])

# 4
with open(BUILD, encoding='utf-8') as f:
    text = f.read()
writes = re.findall(r"out\['achr'\]\.append\(\(rn\.one\(src, e\.fid, what\), \(e\.flags & ~COMPRESSED\) \| DISABLED,\s*"
                    r"pack_subrecords\(kept_off\(", text)
yes('4 both kept overrides (leveled spots and the rest) are written DISABLED through kept_off', len(writes) == 2)
yes('4 the plugin check fails a kept actor left on or with an enable parent',
    "is not switched off by the plugin" in text and "still has an enable parent" in text)
yes('4 the manifest lists the kept actors it switched off', "'keptOff': {'refs'" in text)

# 5
step = text[text.index('# 1c. The kept actors'):text.index('placed_overrides = actors')]
yes('5 step 1c does not refuse a kept actor for the cell or world it stands in',
    'in_blocked_place' not in step)
yes('5 step 1c still stops on a kept actor a never-copied plugin places',
    "if plugins[e.pi].name.lower() in blocked:" in step and 'SystemExit' in step)
yes('5 the kept actor\'s cell goes through stand(), whose never-copied cells step 6 swaps and checks',
    'kept_cells = {stand(e) for e in kept}' in text and 'swapped.append((kind, g, e, prev))' in text)

# 6. At Sleeping Tree Camp, Immersive Armors wins the same cell for the
# giant and Ulag. Only the living actor can be held on the server (#10119).
body = bl.Entry(b'ACHR', 0x200, 0xe1aa0, 0, 0, e.ctx, 0)
yes('6 a blocked cell leaves a placed body for the plugin and a living actor for the server',
    bl.actors_held_by_server([e, body], lambda actor: True) == [e])
yes('6 in an ordinary cell both stay with the plugin',
    bl.actors_held_by_server([e, body], lambda actor: False) == [])

print('\n%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
