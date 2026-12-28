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
and of the archives (.bsa) in <Data> the one of the latest plugin in the
load order wins over Skyrim's own: --plugins' order, the server's own on the
box (#9912), or without it records/load-order.json's. On the box only Skyrim's own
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
  {"block": n, "type": "BSBound", "name": ..., "center": [x, y, z],
   "halfExtents": [x, y, z]}  for every bounding box a model carries as
   extra data. A creature's skeleton.nif holds the one named BBX, the box
   the game sizes that creature's body by (#10574: how much room a dungeon
   point needs for the monster put there is read there, not guessed)
  {"block": n, "type": "bhk...", "bytes": n, "hex": ..., ...}  for every Havok
   block. A collision object has "collision": true (a model with none can be
   neither bumped into nor pointed at and pressed), "node", "nodeName" and
   "body"; a body has "layer" and "layerName" (TRIGGER for a trigger
   volume) and "shape"; a
   box's "halfExtents", a convex shape's "min" and "max", a compressed
   mesh's "min" and "max", in Skyrim's units (Havok's times 69.99). "hex"
   is the block's first 96 bytes, for a field this does not read (#9022:
   the server is to run pressure plates' and traps' own scripts, which need
   the trigger each model carries in its collision).
  {"block": n, "type": "NiControllerSequence", "name": ..., "from": s, "to": s,
   "keys": [[seconds, text], ...], "moves": {node: {"still": [x, y, z],
   "first": [x, y, z], "last": [x, y, z], "keys": n}, ...}}  for every
   animation the model carries: its name, how long it runs, the events it
   sends as it plays, and where each node it moves starts and ends (#9928:
   which animation of a stair or a gate leaves it down, and how far)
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
import own_plugins  # noqa: E402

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
    # The turn's rows one after the other, as the game applies it to a point
    # standing up beside it. nif.xml calls the second float m21, which reads as
    # a column; taken so, a skeleton's hands sat 40 units behind its back
    # (#9933).
    m = struct.unpack_from('<9f', b, o)
    o += 36
    rot = (m[0:3], m[3:6], m[6:9])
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


def text_at(strings, i):
    return strings[i] if 0 <= i < len(strings) else ''


def move_keys(b, at):
    """The first and last place a NiTransformData moves its node to, and how
    many keys it has (nif.xml: rotation keys, then translation keys). None
    when it only turns or scales it."""
    o = at + 4
    turns = struct.unpack_from('<I', b, at)[0]
    if turns:
        kind = struct.unpack_from('<I', b, o)[0]
        o += 4
        if kind == 4:                                   # one key list an axis
            for _ in range(3):
                n = struct.unpack_from('<I', b, o)[0]
                o += 4
                if n:
                    o += 4 + n * {1: 8, 2: 16, 3: 20, 5: 8}[struct.unpack_from('<I', b, o)[0]]
        else:
            o += turns * {1: 20, 2: 20, 3: 32, 5: 20}[kind]
    n = struct.unpack_from('<I', b, o)[0]
    if not n:
        return None
    step = {1: 16, 2: 40, 3: 28, 5: 16}[struct.unpack_from('<I', b, o + 4)[0]]
    o += 8
    return struct.unpack_from('<3f', b, o + 4), struct.unpack_from('<3f', b, o + (n - 1) * step + 4), n


def sequence(b, blocks, strings, i):
    """What the animation at block i is called, sends and moves."""
    _kind, at, _size = blocks[i]
    name, count = struct.unpack_from('<iI', b, at)
    end = at + 12 + 29 * count                          # each controlled block is 29 bytes
    keys = struct.unpack_from('<i', b, end + 4)[0]
    start, stop = struct.unpack_from('<2f', b, end + 16)
    out = {'name': text_at(strings, name), 'from': round(start, 3), 'to': round(stop, 3)}
    if 0 <= keys < len(blocks) and blocks[keys][0] == 'NiTextKeyExtraData':
        k = blocks[keys][1]
        sent = [struct.unpack_from('<fi', b, k + 8 + 8 * n) for n in range(struct.unpack_from('<I', b, k + 4)[0])]
        out['keys'] = [[round(t, 3), text_at(strings, x)] for t, x in sent]
    out['moves'] = {}
    for c in range(count):
        interp, _controller, _priority, node = struct.unpack_from('<iiBi', b, at + 12 + 29 * c)
        if not 0 <= interp < len(blocks):
            continue
        how, where, _n = blocks[interp]
        if how != 'NiTransformInterpolator':
            if 'Transform' in how:                      # a spline: said, not read
                out['moves'][text_at(strings, node)] = {'by': how}
            continue
        still = struct.unpack_from('<3f', b, where)
        data = struct.unpack_from('<i', b, where + 32)[0]
        # The largest negative float means the pose gives no place.
        move = {} if still[0] < -1e30 else {'still': [round(v, 1) for v in still]}
        ends = move_keys(b, blocks[data][1]) if 0 <= data < len(blocks) else None
        if ends:
            move.update(first=[round(v, 1) for v in ends[0]], last=[round(v, 1) for v in ends[1]], keys=ends[2])
        if move:
            out['moves'][text_at(strings, node)] = move
    return out


def sequences(b, blocks, strings):
    """One dict a NiControllerSequence: an animation the model carries."""
    rows = []
    for i, (kind, _at, _size) in enumerate(blocks):
        if kind == 'NiControllerSequence':
            row = {'block': i, 'type': kind}
            try:
                row.update(sequence(b, blocks, strings, i))
            except (struct.error, KeyError):
                row['unread'] = True
            rows.append(row)
    return rows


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
        elif kind == 'BSBound':
            if size != 28:
                raise ValueError('block %d, a BSBound of %d bytes, is not 28' % (i, size))
            name_i = struct.unpack_from('<i', b, at)[0]
            c = struct.unpack_from('<3f', b, at + 4)
            h = struct.unpack_from('<3f', b, at + 16)
            rows.append({'block': i, 'type': kind, 'name': strings[name_i] if 0 <= name_i < len(strings) else '',
                         'center': [round(v, 1) for v in c], 'halfExtents': [round(v, 1) for v in h]})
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
            # The turn (rows) and scale with every parent's applied, so what
            # hangs on the node (a trigger, #8991) can be placed too.
            row['turnInModel'] = [[round(v, 4) for v in r] for r in rot]
            row['scaleInModel'] = round(s, 4)
            if i in sphere:
                c = apply(rot, sphere[i][:3])
                # Where the shape is drawn: its centre and radius in the model.
                row['sphere'] = [round(t[k] + s * c[k], 1) for k in range(3)] + [round(s * sphere[i][3], 1)]
    return rows + sequences(b, blocks, strings) + collision(b, blocks, {r['block']: r.get('name', '') for r in rows if 'name' in r})


# Havok's unit is a metre over 69.99 of Skyrim's (1 / 0.0142875).
HAVOK = 69.99124
# Skyrim's collision layers by number (nif.xml SkyrimLayer); a body on
# TRIGGER is a trigger volume the game sends OnTriggerEnter and Leave for.
LAYERS = {0: 'UNIDENTIFIED', 1: 'STATIC', 2: 'ANIMSTATIC', 3: 'TRANSPARENT', 4: 'CLUTTER', 5: 'WEAPON',
          6: 'PROJECTILE', 7: 'SPELL', 8: 'BIPED', 9: 'TREES', 10: 'PROPS', 11: 'WATER', 12: 'TRIGGER',
          13: 'TERRAIN', 14: 'TRAP', 15: 'NONCOLLIDABLE', 16: 'CLOUD_TRAP', 17: 'GROUND', 18: 'PORTAL',
          19: 'DEBRIS_SMALL', 20: 'DEBRIS_LARGE', 21: 'ACOUSTIC_SPACE', 22: 'ACTORZONE', 23: 'PROJECTILEZONE',
          24: 'GASTRAP', 25: 'SHELLCASING', 26: 'TRANSPARENT_SMALL', 27: 'INVISIBLE_WALL',
          28: 'TRANSPARENT_SMALL_ANIM', 29: 'WARD', 30: 'CHARCONTROLLER', 31: 'STAIRHELPER',
          32: 'DEADBIP', 33: 'BIPED_NO_CC', 34: 'AVOIDBOX', 35: 'COLLISIONBOX', 36: 'CAMERASPHERE',
          37: 'DOORDETECTION', 38: 'CONEPROJECTILE', 39: 'CAMERAPICK', 40: 'ITEMPICK', 41: 'LINEOFSIGHT',
          42: 'PATHPICK', 43: 'CUSTOMPICK1', 44: 'CUSTOMPICK2', 45: 'SPELLEXPLOSION', 46: 'DROPPINGPICK'}
BODIES = {'bhkRigidBody', 'bhkRigidBodyT', 'bhkSimpleShapePhantom', 'bhkAabbPhantom'}


def havok_transform(m):
    """A Havok 4 by 4 transform (hkTransform, four columns of four floats:
    three of the turn, then the move) as {"turn": rows, "move": [x, y, z] in
    Skyrim's units}."""
    turn = [[round(m[4 * col + row], 4) for col in range(3)] for row in range(3)]
    return {'turn': turn, 'move': [round(m[12 + k] * HAVOK, 2) for k in range(3)]}


def body_transform(b, at):
    """Where a bhkRigidBodyT holds its shape under its node, as
    havok_transform gives it: a move of four floats 52 bytes in, then the turn
    as a quaternion, x, y, z, w. A plain bhkRigidBody has the same fields and
    the game does not use them."""
    x, y, z, w = struct.unpack_from('<4f', b, at + 68)
    turn = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return {'turn': [[round(v, 4) for v in t] for t in turn],
            'move': [round(v * HAVOK, 2) for v in struct.unpack_from('<3f', b, at + 52)]}


def collision(b, blocks, names):
    """One dict a Havok block (bhk...): a collision object's node and body,
    a body's layer and shape, a shape's size in Skyrim's units, and the
    block's first bytes in hex, so a reading this gets wrong can still be
    read by hand. names maps a node block to its name."""
    rows = []
    for i, (kind, at, size) in enumerate(blocks):
        if not kind.startswith('bhk'):
            continue
        row = {'block': i, 'type': kind, 'bytes': size, 'hex': b[at:at + min(size, 96)].hex()}
        try:
            if kind.endswith('CollisionObject'):
                # Something to bump into and to point at: a model with none
                # cannot be pressed, whatever it draws (#4672:
                # WriteTableStanding).
                row['collision'] = True
                target, flags, body = struct.unpack_from('<iHi', b, at)
                row.update({'node': target, 'nodeName': names.get(target, ''), 'flags': flags, 'body': body})
            elif kind in BODIES:
                shape, layer, part, group = struct.unpack_from('<iBBH', b, at)
                row.update({'shape': shape, 'layer': layer, 'layerName': LAYERS.get(layer, '?')})
                if kind == 'bhkSimpleShapePhantom':
                    m = struct.unpack_from('<16f', b, at + 28 + 8)
                    row['transformHex'] = [round(v, 4) for v in m]
                    row['transform'] = havok_transform(m)
                elif kind == 'bhkRigidBodyT':
                    row['transform'] = body_transform(b, at)
            elif kind == 'bhkBoxShape':
                hx, hy, hz = struct.unpack_from('<3f', b, at + 16)
                row['halfExtents'] = [round(v * HAVOK, 1) for v in (hx, hy, hz)]
            elif kind == 'bhkSphereShape':
                row['radius'] = round(struct.unpack_from('<f', b, at + 4)[0] * HAVOK, 1)
            elif kind == 'bhkConvexVerticesShape':
                n = struct.unpack_from('<I', b, at + 32)[0]
                if 0 < n < 4096 and 36 + 16 * n <= size:
                    vs = [struct.unpack_from('<4f', b, at + 36 + 16 * k)[:3] for k in range(n)]
                    row['vertices'] = n
                    row['min'] = [round(min(v[c] for v in vs) * HAVOK, 1) for c in range(3)]
                    row['max'] = [round(max(v[c] for v in vs) * HAVOK, 1) for c in range(3)]
                    # Every point, and the planes that bound the shape (a
                    # point is inside when nx*x + ny*y + nz*z + d <= 0), in
                    # Skyrim's units, so a trigger of this shape can be
                    # placed exactly (#8991).
                    row['points'] = [[round(v[c] * HAVOK, 2) for c in range(3)] for v in vs]
                    o = at + 36 + 16 * n
                    m = struct.unpack_from('<I', b, o)[0] if o + 4 <= at + size else 0
                    if 0 < m < 4096 and o + 4 + 16 * m <= at + size:
                        row['normals'] = [[round(w, 5) for w in struct.unpack_from('<3f', b, o + 4 + 16 * k)] +
                                          [round(struct.unpack_from('<f', b, o + 16 + 16 * k)[0] * HAVOK, 2)]
                                          for k in range(m)]
            elif kind in ('bhkConvexTransformShape', 'bhkTransformShape'):
                row['shape'] = struct.unpack_from('<i', b, at)[0]
                m = struct.unpack_from('<16f', b, at + 4 + 4 + 4 + 8)
                row['translation'] = [round(m[12 + c] * HAVOK, 1) for c in range(3)]
                row['transform'] = havok_transform(m)
            elif kind == 'bhkListShape':
                n = struct.unpack_from('<I', b, at)[0]
                if n < 4096:
                    row['shapes'] = list(struct.unpack_from('<%di' % n, b, at + 4))
            elif kind == 'bhkMoppBvTreeShape':
                row['shape'] = struct.unpack_from('<i', b, at)[0]
            elif kind == 'bhkCompressedMeshShapeData':
                lo = struct.unpack_from('<3f', b, at + 20)
                hi = struct.unpack_from('<3f', b, at + 36)
                row['min'] = [round(v * HAVOK, 1) for v in lo]
                row['max'] = [round(v * HAVOK, 1) for v in hi]
            elif kind == 'bhkCompressedMeshShape':
                row['node'] = struct.unpack_from('<i', b, at)[0]
        except struct.error:
            row['unread'] = True
        rows.append(row)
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
    ap.add_argument('--plugins', default='', help="the game's plugin list (plugins.txt); the order the commit records without it")
    ap.add_argument('--models', default='', help='up to four model paths under meshes\\, comma separated')
    args = ap.parse_args()
    models = [m.strip() for m in args.models.split(',') if m.strip()]
    if not models or len(models) > 4 or any(not MODEL.match(m) or '..' in m for m in models):
        print('STOP. --models is one to four model paths under meshes\\, comma separated, each ending .nif')
        return 2
    if args.plugins:
        lo = own_plugins.load_order(args.plugins)
    else:
        with io.open(os.path.join(ROOT, 'records', 'load-order.json'), encoding='utf-8') as fh:
            lo = json.load(fh)['loadOrder']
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
