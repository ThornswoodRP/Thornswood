"""
List-ToolRecords.py

Read only. Lists the MISC and STAT records of Skyrim's five masters whose
editor id, name or model names a hand tool of a trade, with each one's form
id, name, model and (for a MISC) value and weight. Writes nothing.

The instruments are listed too (#7167): the horn the emote wheel's Horn
needs has to be a record of its own on a model the masters hold, the one
the horn animation draws.

WHY (#3162). Each bench trade needs its own tool, worn out after 50 uses like a
gathering tool (Patrick's A of 22 Oct 2026). Which item each trade's tool is
has to be one every load order holds, and a tool made as Thornswood's own
record has to wear a model that is in Skyrim's own archives, or it is drawn as
nothing. Skyrim's own data is on the box (Run-OnBox.ps1), so the answer is
measured there, not remembered:

    pwsh scripts/mods/Run-OnBox.ps1 scripts/dev/List-ToolRecords.py --data '{data}'

or, from any session gh is signed in on, through the deploy gate's
List-GameData verb (#5736):

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister ToolRecords'

--models also lists every .nif path in the mesh archives that matches the same
words, so a model that no MISC or STAT uses yet is seen too.

The fisher's gear is listed too (#7680): the three fishing poles and the fish
trap were made on Skyrim's charcoal stick, so a pole looked like a lump of
charcoal. Each has to wear a model Skyrim's own archives hold (the fishing
mod's pole asks for its author's permission, which nobody has), and a pole
may be a mesh no record wears, so the archives' meshes that name fishing gear
are listed on every run, --models or not.

What the archives hold is not yet whether a mesh will do for something carried
(#7680, second read). Skyrim's own pole, clutter/common/fishingpole.nif, is
worn by no record, so no record gives its bounds, and a mesh made to stand in
a rack may have no collision a dropped item can fall with or be picked up by.
So every run also reads the meshes LOOK names out of the archives and prints,
for each, its block types, its BSXFlags, the layer of each rigid body, and the
box its shapes fill: the record's bounds are that box, and an item's mesh wants
a body on the clutter layer, as the charcoal stick it replaces has.
"""

import argparse
import importlib.util
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bsa  # noqa: E402
import own_plugins  # noqa: E402
_spec = importlib.util.spec_from_file_location('doortable', os.path.join(HERE, 'Build-DoorTable.py'))
dt = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dt)

# The fisher's gear (#7680): a pole, its line and its catch, and a trap.
FISHING = r'fish|pole|rod\b|rod0|rods\b|trap\b|traps\b|basket|wicker|creel|net\b|net0|nets\b|lure|bait'
FISHING_WORDS = re.compile(FISHING, re.I)
WORDS = re.compile(r'hammer|tongs|anvil|bellows|needle|shear|scissor|thread|spool|spindle|'
                   r'yarn|loom|sew|tailor|awl|mortar|pestle|alembic|retort|alchem|ladle|'
                   r'spoon|knife|cleaver|chisel|saw|drawknife|draw knife|quill|ink|'
                   r'enchant|soulgem|tool|kit|'
                   r'horn\b|flute|lute\b|drum\b|' + FISHING, re.I)
NOT = re.compile(r'warhammer|war ?axe|battleaxe|dagger|key|note|book|letter|journal|'
                 r'potion|poison|ingredient|ingot|ore\b', re.I)
# ANIO, the objects an animation puts in a hand: the emote wheel's Horn
# (IdleBlowHornStormcloak) draws its horn from one, and the horn a person
# must carry for it (#7167) wears that model, so it is listed with them.
TOPS = (b'MISC', b'STAT', b'ANIO')
# Meshes no item could wear: faces, bodies and the distant copies of buildings.
FACES = re.compile(r'facegen|[\\/]actors[\\/]|[\\/]lod[\\/]|_lod|_far\.nif', re.I)


# The meshes read whole on every run (#7680): Skyrim's own fishing pole and
# its rack, the baskets a fish trap could be, and the charcoal stick the four
# fishing items wear now, to compare with.
LOOK = (
    'meshes\\clutter\\common\\fishingpole.nif',
    'meshes\\clutter\\common\\fishingpolecollection01.nif',
    'meshes\\clutter\\basket01.nif',
    'meshes\\clutter\\basket02.nif',
    'meshes\\clutter\\basket03.nif',
    'meshes\\clutter\\basket04.nif',
    'meshes\\clutter\\basket05.nif',
    'meshes\\clutter\\basket06.nif',
    'meshes\\clutter\\basketclosed01.nif',
    'meshes\\clutter\\quest\\tg06charcoalstick.nif',
)
# The Havok layers a rigid body's filter names (Skyrim's collision layers).
LAYERS = {1: 'STATIC', 2: 'ANIMSTATIC', 3: 'TRANSPARENT', 4: 'CLUTTER', 5: 'WEAPON', 6: 'PROJECTILE',
          7: 'SPELL', 8: 'BIPED', 9: 'TREES', 10: 'PROPS', 11: 'WATER', 13: 'TERRAIN', 14: 'TRAP',
          15: 'NONCOLLIDABLE', 17: 'GROUND', 19: 'DEBRIS_SMALL', 20: 'DEBRIS_LARGE',
          24: 'CLUTTER_LARGE'}
RIGID = ('bhkRigidBody', 'bhkRigidBodyT')


def _mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


def _apply(m, v):
    return [sum(m[i][k] * v[k] for k in range(3)) for i in range(3)]


def mesh_facts(data):
    """What a Skyrim SE NIF holds that says whether it will do as a carried
    item's mesh: its block types, its BSXFlags, each rigid body's layer, and
    the box its shapes' vertices fill once placed by the node tree. Read only,
    from the bytes; nothing is written."""
    o = data.index(b'\n') + 1
    version, _endian, user, count, bsver = struct.unpack_from('<IBIII', data, o)
    o += 17
    if (version, user, bsver) != (0x14020007, 12, 100):
        return 'not a Skyrim SE NIF (version %x, user %d, bs %d)' % (version, user, bsver)
    for _ in range(3):
        o += 1 + data[o]
    ntypes = struct.unpack_from('<H', data, o)[0]
    o += 2
    types = []
    for _ in range(ntypes):
        n = struct.unpack_from('<I', data, o)[0]
        types.append(data[o + 4:o + 4 + n].decode('ascii', 'replace'))
        o += 4 + n
    kinds = [types[k & 0x7FFF] for k in struct.unpack_from('<%dH' % count, data, o)]
    o += 2 * count
    sizes = struct.unpack_from('<%dI' % count, data, o)
    o += 4 * count
    nstr = struct.unpack_from('<I', data, o)[0]
    o += 8
    for _ in range(nstr):
        o += 4 + struct.unpack_from('<I', data, o)[0]
    o += 4 + 4 * struct.unpack_from('<I', data, o)[0]
    starts = []
    for size in sizes:
        starts.append(o)
        o += size

    bsx, layers = None, []
    for k, at in zip(kinds, starts):
        if k == 'BSXFlags':
            bsx = struct.unpack_from('<I', data, at + 4)[0]
        elif k in RIGID:
            layer = data[at + 4]
            layers.append('%s %s' % (k, LAYERS.get(layer, 'layer %d' % layer)))

    lo, hi = [1e30] * 3, [-1e30] * 3

    def av(at):
        extra = struct.unpack_from('<I', data, at + 4)[0]
        q = at + 8 + 4 * extra + 4
        flags = struct.unpack_from('<I', data, q)[0]
        tr = list(struct.unpack_from('<3f', data, q + 4))
        rot = struct.unpack_from('<9f', data, q + 16)
        sc = struct.unpack_from('<f', data, q + 52)[0]
        # The turn's rows one after the other, as List-ModelNodes.py's
        # av_object reads it (#9933).
        return flags, tr, [rot[0:3], rot[3:6], rot[6:9]], sc, q + 60

    def place(i, m, t, s, depth):
        if depth > 64:
            return
        k, at = kinds[i], starts[i]
        if k.endswith('Node'):
            flags, tr, turn, sc, q = av(at)
            if flags & 1:
                return
            m2 = _mul(m, turn)
            t2 = [t[j] + s * _apply(m, tr)[j] for j in range(3)]
            for c in struct.unpack_from('<%di' % struct.unpack_from('<I', data, q)[0], data, q + 4):
                if 0 <= c < count:
                    place(c, m2, t2, s * sc, depth + 1)
        elif k == 'BSTriShape':
            flags, tr, turn, sc, q = av(at)
            if flags & 1:
                return
            m2 = _mul(m, turn)
            t2 = [t[j] + s * _apply(m, tr)[j] for j in range(3)]
            q += 16 + 12
            desc = struct.unpack_from('<Q', data, q)[0]
            _ntri, nv, _size = struct.unpack_from('<HHI', data, q + 8)
            q += 16
            vsize = (desc & 0xF) * 4
            for v in range(nv):
                # Skyrim SE keeps every position as three full floats.
                pos = struct.unpack_from('<3f', data, q + v * vsize)
                w = _apply(m2, pos)
                for j in range(3):
                    x = t2[j] + s * sc * w[j]
                    lo[j], hi[j] = min(lo[j], x), max(hi[j], x)

    ident = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
    place(0, ident, [0.0, 0.0, 0.0], 1.0, 0)
    box = 'no shape' if lo[0] > hi[0] else '(%d, %d, %d, %d, %d, %d)' % tuple(
        int(v // 1) if n < 3 else -int(-v // 1) for n, v in enumerate(lo + hi))
    return 'BSXFlags %s; bodies %s; box %s; blocks %s' % (
        'none' if bsx is None else '0x%x' % bsx, ', '.join(layers) or 'none', box,
        ' '.join(sorted(set(kinds))))


def walk(pl, out):
    buf = pl.buf
    u32 = lambda i: struct.unpack_from('<I', buf, i)[0]
    p = 24 + pl.header
    while p + 24 <= len(buf):
        size = u32(p + 4)
        if buf[p:p + 4] != b'GRUP':
            break
        label = buf[p + 8:p + 12]
        if label in TOPS:
            q, end = p + 24, p + size
            while q + 24 <= end:
                rsize = u32(q + 4)
                tag = buf[q:q + 4]
                if tag == label:
                    flags, fid = struct.unpack_from('<II', buf, q + 8)
                    row = {'type': tag.decode(), 'desc': pl.desc(fid)}
                    for st, body in dt.subrecords(pl.data(q, rsize, flags)):
                        if st == b'EDID':
                            row['edid'] = body.rstrip(bytes([0])).decode('ascii', 'replace')
                        elif st == b'FULL':
                            row['name'] = pl.text(body)
                        elif st == b'MODL':
                            row['model'] = body.rstrip(bytes([0])).decode('ascii', 'replace')
                        elif st == b'OBND' and len(body) >= 12:
                            row['bounds'] = struct.unpack_from('<6h', body, 0)
                        elif st == b'DATA' and tag == b'MISC' and len(body) >= 8:
                            row['value'], row['weight'] = struct.unpack_from('<If', body, 0)
                    words = ' '.join([row.get('edid', ''), row.get('name', ''), row.get('model', '')])
                    if WORDS.search(words) and not NOT.search(row.get('edid', '') + ' ' + row.get('name', '')):
                        out[row['desc']] = row
                q += 24 + rsize
        p += size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=r'C:\Thornswood\Game\Data')
    ap.add_argument('--models', action='store_true', help='also list matching .nif paths in the mesh archives')
    args = ap.parse_args()

    out = {}
    for name in own_plugins.MASTERS:
        path = own_plugins.plugin_path(args.data, name)
        if not os.path.isfile(path):
            print('STOP. %s is not in %s' % (name, args.data))
            return 1
        try:
            pl = dt.Plugin(path, name)
            if pl.localised:
                pl.strings = bsa.load_strings(args.data, name)
            walk(pl, out)
        except own_plugins.Unreadable as exc:
            print('STOP. %s' % exc)
            return 1

    for d in sorted(out, key=lambda k: (out[k]['type'], out[k].get('edid', ''))):
        r = out[d]
        extra = ''
        if r['type'] == 'MISC':
            extra = ' value %s weight %.1f' % (r.get('value'), r.get('weight') or 0)
        if r.get('bounds'):
            extra += ' bounds %s' % (r['bounds'],)
        print('%s %-28s %-40s %-30s %s%s' % (r['type'], d, r.get('edid', ''), r.get('name', ''),
                                            r.get('model', ''), extra))
    print('%d records' % len(out))

    for archive in sorted(os.listdir(args.data)):
        if not (archive.lower().startswith('skyrim - meshes') or
                archive.lower() in ('dawnguard.bsa', 'hearthfires.bsa', 'dragonborn.bsa')):
            continue
        try:
            names = bsa.names(os.path.join(args.data, archive))
        except Exception as e:  # a read that fails is said, not hidden
            print('could not read %s: %s' % (archive, e))
            continue
        for n in sorted(names):
            if not n.endswith('.nif') or NOT.search(n):
                continue
            if FISHING_WORDS.search(n) and not FACES.search(n):
                print('FISHING NIF %s %s' % (archive, n))
            elif args.models and WORDS.search(n):
                print('NIF %s %s' % (archive, n))

    for mesh in LOOK:
        folder, name = mesh.rsplit('\\', 1)
        found = None
        for archive in ('Skyrim - Meshes0.bsa', 'Skyrim - Meshes1.bsa'):
            path = os.path.join(args.data, archive)
            if not os.path.isfile(path):
                continue
            try:
                found = bsa.read(path, folder).get(mesh.replace('\\', '/'))
            except Exception as e:  # a read that fails is said, not hidden
                print('LOOK %s could not be read from %s: %s' % (mesh, archive, e))
            if found is not None:
                break
        if found is None:
            print('LOOK %s is in neither mesh archive' % mesh)
            continue
        try:
            print('LOOK %s %d bytes: %s' % (mesh, len(found), mesh_facts(bytes(found))))
        except Exception as e:  # a mesh this cannot follow is said, not hidden
            print('LOOK %s %d bytes: could not be followed: %s' % (mesh, len(found), e))
    return 0


if __name__ == '__main__':
    sys.exit(main())
