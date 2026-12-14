"""
List-ModelNodes.py

Reads only. Says what a model (.nif) is made of: every node and shape in it,
where each sits in the model, what it is called, and the textures its shaders
draw with, so a flame, a light or a seat inside a model can be measured from
the game's own files instead of guessed from the game.

    python scripts/dev/List-ModelNodes.py --data <Data> --models "Architecture\\WhiteRun\\WRTerrain\\WRSkyForge01.nif"
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister ModelNodes -Models Architecture/WhiteRun/WRTerrain/WRSkyForge01.nif'

WHY (#7483). A tester wrote "skyforge dont burn" from beside the Skyforge.
Every fire that burns in Thornswood is a reference of a fire base standing in
the world (scripts/dev/Build-FireTable.js, rule 1), and List-CellRefs.py
--near, read on the box on 30 Nov 2026, found none within 370 units of the
Skyforge: only its crafting marker, which warms and never burns (#2259), a
light, a glow and a chimney smoke. So the Skyforge's flames, if it has any,
are drawn by a model, and which model and where in it is what this reads.

--models takes up to four model paths, as a base record's MODL gives them
(relative to meshes\\), comma separated. For each it prints where the game
would load it from: a loose file under <Data>\\meshes wins over every archive,
and of the archives (.bsa) in <Data> the one of the latest plugin in
records/load-order.json wins over Skyrim's own. On the box only Skyrim's own
archives are there (scripts/mods/OnBox.ps1, ThornswoodGameArchives), so a
model a mod replaces with a loose file reads as Skyrim's there, and the
"foundIn" line says which archive it was.

What it prints, one JSON object a line:
  {"model": ..., "foundIn": [...], "read": ...}
  {"block": n, "type": ..., "name": ..., "parent": n, "at": [x, y, z],
   "inModel": [x, y, z], "scale": s, "hidden": bool, "particles": bool,
   "shader": n, "sphere": [x, y, z, r]}  for every node, shape and light
  {"block": n, "type": ..., "textures": [...]}  for every shader and texture set
  {"block": n, "type": ..., "name": ..., "markers": [{"at": [x, y, z],
   "heading": degrees, "animation": n, "entry": n}, ...]}  for every
   furniture marker: where somebody sits, lies or stands to use it (#4672)
  {"block": n, "type": ..., "collision": true}  for every collision object:
   a model with none can be neither bumped into nor pointed at and pressed
"at" is the block's own translation, "inModel" the same point with every
parent's turn, scale and move applied (the model's root at 0, 0, 0).
"sphere" is a drawn shape's bounding sphere the same way, its centre and
radius in the model: how far a flame reaches is read there, not guessed
(#7483). Nothing is written.
"""
import argparse
import io
import json
import math
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bsa  # noqa: E402

MODEL = re.compile(r'^[A-Za-z0-9 _.\\/-]{1,160}\.nif$', re.IGNORECASE)

# The blocks laid out as NiNode: NiAVObject, then the children and effects.
NODES = {'NiNode', 'BSFadeNode', 'BSLeafAnimNode', 'BSMultiBoundNode', 'BSValueNode', 'BSOrderedNode',
         'NiSwitchNode', 'NiBillboardNode', 'BSBlastNode', 'BSDamageStage', 'BSMasterParticleSystem',
         'BSTreeNode', 'NiLODNode', 'BSDebrisNode', 'BSRangeNode', 'NiBone'}
# The other NiAVObject blocks: what is drawn, and the lights.
SHAPES = {'BSTriShape', 'BSSubIndexTriShape', 'BSMeshLODTriShape', 'BSLODTriShape', 'BSDynamicTriShape',
          'NiTriShape', 'NiTriStrips', 'NiParticleSystem', 'NiMeshParticleSystem', 'BSStripParticleSystem',
          'NiPointLight', 'NiAmbientLight', 'NiDirectionalLight', 'NiSpotLight'}
PARTICLES = {'NiParticleSystem', 'NiMeshParticleSystem', 'BSStripParticleSystem'}
# The shapes that carry their bounding sphere (centre, radius) straight after
# their NiAVObject part (nif.xml BSTriShape, stream 100).
SPHERED = {'BSTriShape', 'BSSubIndexTriShape', 'BSMeshLODTriShape', 'BSLODTriShape', 'BSDynamicTriShape'}
# A seat, bed or standing place: where somebody is put to use the furniture
# (nif.xml BSFurnitureMarker, Skyrim: each position an offset, a heading in
# radians, an animation type and its entry points, 20 bytes) (#4672).
MARKERS = {'BSFurnitureMarker', 'BSFurnitureMarkerNode'}
SHADERS = {'BSEffectShaderProperty', 'BSLightingShaderProperty', 'BSShaderTextureSet', 'BSWaterShaderProperty',
           'BSSkyShaderProperty'}


def blocks_of(b):
    """The nif's blocks as (type, offset, size), and its string table."""
    o = b.index(b'\n') + 1
    version, _endian, user, count, bsver = struct.unpack_from('<IBIII', b, o)
    if version != 0x14020007 or user != 12 or bsver not in (83, 100):
        raise ValueError('not a Skyrim nif (file version 0x14020007, user 12, stream 83 or 100)')
    o += 17
    for _ in range(3):                                  # author, process, export
        o += 1 + b[o]
    ntypes = struct.unpack_from('<H', b, o)[0]
    o += 2
    types = []
    for _ in range(ntypes):
        n = struct.unpack_from('<I', b, o)[0]
        o += 4
        types.append(b[o:o + n].decode('latin-1'))
        o += n
    kinds = struct.unpack_from('<%dH' % count, b, o)
    o += 2 * count
    sizes = struct.unpack_from('<%dI' % count, b, o)
    o += 4 * count
    nstr = struct.unpack_from('<I', b, o)[0]
    o += 8
    strings = []
    for _ in range(nstr):
        n = struct.unpack_from('<I', b, o)[0]
        strings.append(b[o + 4:o + 4 + n].decode('latin-1'))
        o += 4 + n
    o += 4 + 4 * struct.unpack_from('<I', b, o)[0]    # groups
    out = []
    for i in range(count):
        out.append((types[kinds[i] & 0x7FFF], o, sizes[i]))
        o += sizes[i]
    return out, strings


def av_object(b, at, strings):
    """Name, flags, translation, rotation (rows), scale of a NiAVObject, and
    where its NiAVObject part ends (stream 83 and 100 have no property list)."""
    name_i = struct.unpack_from('<i', b, at)[0]
    o = at + 4
    o += 4 + 4 * struct.unpack_from('<I', b, o)[0]      # extra data
    o += 4                                              # controller
    flags = struct.unpack_from('<I', b, o)[0]
    o += 4
    t = struct.unpack_from('<3f', b, o)
    o += 12
    m = struct.unpack_from('<9f', b, o)                 # m11 m21 m31 m12 ... (nif.xml Matrix33)
    o += 36
    rot = ((m[0], m[3], m[6]), (m[1], m[4], m[7]), (m[2], m[5], m[8]))
    s = struct.unpack_from('<f', b, o)[0]
    o += 4 + 4                                          # scale, collision
    name = strings[name_i] if 0 <= name_i < len(strings) else ''
    return name, flags, t, rot, s, o


def textures_in(b, at, size):
    """Every length-prefixed .dds path in a block's bytes."""
    out, o, end = [], at, at + size - 4
    while o <= end:
        n = struct.unpack_from('<I', b, o)[0]
        if 4 < n < 260 and o + 4 + n <= at + size:
            s = b[o + 4:o + 4 + n]
            if s.lower().endswith(b'.dds') and all(32 <= c < 127 for c in s):
                out.append(s.decode('ascii'))
                o += 4 + n
                continue
        o += 1
    return out


def mul(a, b):
    return tuple(tuple(sum(a[r][k] * b[k][c] for k in range(3)) for c in range(3)) for r in range(3))


def apply(m, v):
    return tuple(sum(m[r][k] * v[k] for k in range(3)) for r in range(3))


def nodes(b):
    """One dict a node, shape, light, shader and texture set, in block order."""
    blocks, strings = blocks_of(b)
    parent, av, rows, sphere = {}, {}, [], {}
    for i, (kind, at, size) in enumerate(blocks):
        if kind in NODES or kind in SHAPES:
            name, flags, t, rot, s, end = av_object(b, at, strings)
            av[i] = (t, rot, s)
            row = {'block': i, 'type': kind, 'name': name, 'at': [round(v, 1) for v in t],
                   'scale': round(s, 3), 'hidden': bool(flags & 1)}
            if kind in PARTICLES:
                row['particles'] = True
            if kind in NODES:
                n = struct.unpack_from('<I', b, end)[0]
                for c in struct.unpack_from('<%di' % n, b, end + 4):
                    if 0 <= c < len(blocks):
                        parent[c] = i
                e = end + 4 + 4 * n
                for c in struct.unpack_from('<%di' % struct.unpack_from('<I', b, e)[0], b, e + 4):
                    if 0 <= c < len(blocks):
                        parent[c] = i
            else:
                if kind in SPHERED:
                    sphere[i] = struct.unpack_from('<4f', b, end)
                # The shader a shape draws with: the first reference after its
                # NiAVObject part that names a shader block.
                for o in range(end, min(end + 64, at + size - 3)):
                    r = struct.unpack_from('<i', b, o)[0]
                    if 0 <= r < len(blocks) and blocks[r][0] in SHADERS and blocks[r][0] != 'BSShaderTextureSet':
                        row['shader'] = r
                        break
            rows.append(row)
        elif kind in SHADERS:
            rows.append({'block': i, 'type': kind, 'textures': textures_in(b, at, size)})
        elif kind in MARKERS:
            name_i, n = struct.unpack_from('<iI', b, at)
            if size != 8 + 20 * n:
                raise ValueError('block %d, a %s of %d bytes, is not %d positions of 20 bytes' % (i, kind, size, n))
            marks = []
            for k in range(n):
                x, y, z, heading, anim, entry = struct.unpack_from('<4fHH', b, at + 8 + 20 * k)
                marks.append({'at': [round(x, 1), round(y, 1), round(z, 1)],
                              'heading': round(math.degrees(heading), 1), 'animation': anim, 'entry': entry})
            rows.append({'block': i, 'type': kind,
                         'name': strings[name_i] if 0 <= name_i < len(strings) else '', 'markers': marks})
        elif kind.startswith('bhk') and kind.endswith('CollisionObject'):
            # Something to bump into and to point at: a model with none cannot
            # be pressed, whatever it draws (#4672: WriteTableStanding).
            rows.append({'block': i, 'type': kind, 'collision': True})
    # The shader's own texture set (a lighting shader names it by reference).
    for row in rows:
        if row.get('type') == 'BSLightingShaderProperty' and not row['textures']:
            _k, at, size = blocks[row['block']]
            for o in range(at, at + size - 3):
                r = struct.unpack_from('<i', b, o)[0]
                if 0 <= r < len(blocks) and blocks[r][0] == 'BSShaderTextureSet':
                    row['textureSet'] = r
                    break

    def placed(i, depth=0):
        t, rot, s = av[i]
        if i not in parent or parent[i] not in av or depth > 64:
            return t, rot, s
        pt, prot, ps = placed(parent[i], depth + 1)
        lt = apply(prot, t)
        return (pt[0] + ps * lt[0], pt[1] + ps * lt[1], pt[2] + ps * lt[2]), mul(prot, rot), ps * s

    for row in rows:
        i = row['block']
        if i in av:
            row['parent'] = parent.get(i)
            t, rot, s = placed(i)
            row['inModel'] = [round(v, 1) for v in t]
            if i in sphere:
                c = apply(rot, sphere[i][:3])
                # Where the shape is drawn: its centre and radius in the model.
                row['sphere'] = [round(t[k] + s * c[k], 1) for k in range(3)] + [round(s * sphere[i][3], 1)]
    return rows


def archive_rank(name, order):
    """Where an archive loads: Skyrim's own first, then each plugin's in the order."""
    stem = name[:-4].lower()
    if stem.startswith('skyrim - '):
        return -1
    best = -1
    for i, plugin in enumerate(order):
        p = os.path.splitext(plugin)[0].lower()
        if stem == p or stem.startswith(p + ' - '):
            best = i
    return best


def find(data, model, order, listing):
    """(where, bytes) of the copy the game loads, and every place it is."""
    rel = model.replace('/', '\\').lstrip('\\')
    key = ('meshes\\' + rel).lower()
    folder, _sep, _file = key.rpartition('\\')
    found = []
    loose = os.path.join(data, 'meshes', *rel.split('\\'))
    for arch in sorted(listing, key=lambda a: archive_rank(a, order)):
        if key.replace('\\', '/') in listing[arch]:
            found.append(arch)
    where = None
    if os.path.isfile(loose):
        where = 'loose'
        found.append('loose')
        with open(loose, 'rb') as fh:
            return where, found, fh.read()
    if found:
        where = found[-1]
        files = bsa.read(os.path.join(data, where), folder)
        return where, found, files.get(key.replace('\\', '/'))
    return None, found, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--models', default='', help='up to four model paths under meshes\\, comma separated')
    args = ap.parse_args()
    models = [m.strip() for m in args.models.split(',') if m.strip()]
    if not models or len(models) > 4 or any(not MODEL.match(m) or '..' in m for m in models):
        print('STOP. --models is one to four model paths under meshes\\, comma separated, each ending .nif')
        return 2
    lo = json.load(io.open(os.path.join(ROOT, 'records', 'load-order.json'), encoding='utf-8'))['loadOrder']
    listing = {}
    for arch in sorted(os.listdir(args.data)):
        if arch.lower().endswith('.bsa'):
            try:
                listing[arch] = set(bsa.names(os.path.join(args.data, arch)))
            except (ValueError, OSError, struct.error) as e:
                print('could not read %s: %s' % (arch, e))
    if not listing:
        print('note: no archive (.bsa) in %s, so only loose models can be read' % args.data)
    bad = 0
    for model in models:
        where, found, data = find(args.data, model, lo, listing)
        print(json.dumps({'model': model, 'foundIn': found, 'read': where}))
        if data is None:
            print('NOT FOUND %s: in no archive of %s and not loose' % (model, args.data))
            bad += 1
            continue
        try:
            rows = nodes(data)
        except (ValueError, struct.error, IndexError) as e:
            print('COULD NOT READ %s: %s' % (model, e))
            bad += 1
            continue
        for row in rows:
            print(json.dumps(row))
        print('%d block(s) listed of %s' % (len(rows), model))
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
