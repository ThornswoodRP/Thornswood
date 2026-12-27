"""
hand_loops.py

Puts a left-hand belt loop into a one-handed weapon's model (#9742).

WHY. A one-handed weapon's model (.nif) carries what holds it on the belt as a
shape named Scb: a sword's sheath, or an axe's or mace's leather loop. The game
takes Scb out of the model and hangs it on the hip, where it stays while the
weapon is in the hand. Scb is shaped for the right hip. Simple Dual Sheath
hangs the left hand's weapon on the left hip, and the collection's left-hand
skeleton turns that side half round, so an axe's blade faces forward; the loop
turns with it, faces away from the body and hangs in the air about 8 units off
the hip. Simple Dual Sheath looks for a second shape, ScbLeft, and hangs that
one on the left hip when the model has it. None of Skyrim's own models has.

WHAT THIS MAKES. The same model with ScbLeft in it: Scb's own shape mirrored
across the plane the blade lies in (the model's z), beside Scb under the same
parent, and hidden, because only Simple Dual Sheath shows it. Everything that
was in the model stays as it was, byte for byte.

No number is worked out: a mirror across z turns the sign of a z, which is one
bit of a float, and a packed normal's byte b into 255 - b. So the launcher,
which is to make these files on each machine from that machine's own game, can
be held to the sha256 List-HandLoops.py prints for each.

    import hand_loops
    out = hand_loops.made(model_bytes)      # NoLoop, HasLeft or Refused if not

A model that holds anything this does not know how to mirror is refused by
name, never guessed at.
"""

import struct

SCB = 'scb'
LEFT = 'ScbLeft'
HIDDEN = 1
# Laid out as NiNode: NiAVObject, then the children and the effects.
NODES = {'NiNode', 'BSFadeNode', 'BSLeafAnimNode'}
VERTEX, UV, NORMAL, TANGENT, COLOUR = 0x1, 0x2, 0x8, 0x10, 0x20
KNOWN = VERTEX | UV | NORMAL | TANGENT | COLOUR | 0x400        # 0x400: full precision


class NoLoop(ValueError):
    """The model has no Scb, so nothing hangs on the hip."""


class HasLeft(ValueError):
    """The model already has a ScbLeft of its own."""


class Refused(ValueError):
    """The model holds something this does not mirror."""


def _u32(b, o):
    return struct.unpack_from('<I', b, o)[0]


def _i32(b, o):
    return struct.unpack_from('<i', b, o)[0]


class Nif(object):
    """The parts of a Skyrim Special Edition .nif, to be written again."""

    def __init__(self, b):
        o = b.find(b'\n') + 1
        if o < 1 or len(b) < o + 17:
            raise Refused('it is not a .nif')
        version, _endian, user, count, stream = struct.unpack_from('<IBIII', b, o)
        if version != 0x14020007 or user != 12 or stream != 100:
            raise Refused('it is not a Skyrim Special Edition .nif (stream %d)' % stream)
        self.count_at = o + 9
        o += 17
        for _ in range(3):                              # author, process, export
            o += 1 + b[o]
        self.head = b[:o]
        n = struct.unpack_from('<H', b, o)[0]
        types_at = o
        o += 2
        types = []
        for _ in range(n):
            size = _u32(b, o)
            types.append(b[o + 4:o + 4 + size].decode('latin-1'))
            o += 4 + size
        self.types = b[types_at:o]
        self.kind_of = list(struct.unpack_from('<%dH' % count, b, o))
        self.kinds = [types[k & 0x7FFF] for k in self.kind_of]
        o += 2 * count
        sizes = struct.unpack_from('<%dI' % count, b, o)
        o += 4 * count
        nstr, self.longest = struct.unpack_from('<II', b, o)
        o += 8
        self.strings = []
        for _ in range(nstr):
            size = _u32(b, o)
            self.strings.append(b[o + 4:o + 4 + size])
            o += 4 + size
        groups = _u32(b, o)
        self.groups = b[o:o + 4 + 4 * groups]
        o += 4 + 4 * groups
        self.blocks = []
        for size in sizes:
            self.blocks.append(bytearray(b[o:o + size]))
            o += size
        if o > len(b):
            raise Refused('it ends before its last block')
        self.foot = b[o:]

    def name(self, block):
        i = _i32(self.blocks[block], 0)
        return self.strings[i].decode('latin-1') if 0 <= i < len(self.strings) else ''

    def string(self, text):
        raw = text.encode('latin-1')
        for i, s in enumerate(self.strings):
            if s == raw:
                return i
        self.strings.append(raw)
        self.longest = max(self.longest, len(raw))
        return len(self.strings) - 1

    def add(self, like, body):
        """A new last block, of the type the block `like` has."""
        self.kind_of.append(self.kind_of[like])
        self.kinds.append(self.kinds[like])
        self.blocks.append(bytearray(body))
        return len(self.blocks) - 1

    def bytes(self):
        head = bytearray(self.head)
        struct.pack_into('<I', head, self.count_at, len(self.blocks))
        out = [bytes(head), self.types, struct.pack('<%dH' % len(self.blocks), *self.kind_of),
               struct.pack('<%dI' % len(self.blocks), *[len(x) for x in self.blocks]),
               struct.pack('<II', len(self.strings), self.longest)]
        for s in self.strings:
            out.append(struct.pack('<I', len(s)) + s)
        out.append(self.groups)
        out += [bytes(x) for x in self.blocks]
        out.append(self.foot)
        return b''.join(out)


def _flags_at(body):
    """Where a NiAVObject's flags are: after its name, extra data and controller."""
    return 4 + 4 + 4 * _u32(body, 4) + 4


def _controller(body):
    return _i32(body, 4 + 4 + 4 * _u32(body, 4))


def _kids_at(body):
    """Where a node's children start: after flags, move, turn, scale, collision."""
    return _flags_at(body) + 4 + 12 + 36 + 4 + 4


def _kids(body):
    o = _kids_at(body)
    return list(struct.unpack_from('<%di' % _u32(body, o), body, o + 4))


def _turn_sign(body, o):
    body[o + 3] ^= 0x80


# The entries of a turn that pair z with x or y, whichever way round it is read.
CROSS = (2, 5, 6, 7)


def _lies_flat(body):
    """Whether a node's own place leaves the mirror where it was: it turns only
    about z and does not move along it."""
    o = _flags_at(body) + 4
    t = struct.unpack_from('<3f', body, o)
    m = struct.unpack_from('<9f', body, o + 12)
    return t[2] == 0 and all(m[k] == 0 for k in CROSS)


def _mirror_place(body):
    o = _flags_at(body) + 4
    _turn_sign(body, o + 8)
    for k in CROSS:
        _turn_sign(body, o + 12 + 4 * k)


def _mirror_shape(body):
    """A BSTriShape's bounding sphere, vertices and triangles, mirrored in place."""
    o = _kids_at(body)
    _turn_sign(body, o + 8)
    o += 16
    if _i32(body, o) >= 0:
        raise Refused('its loop is skinned')
    o += 12                                             # skin, shader, alpha
    desc = struct.unpack_from('<Q', body, o)[0]
    attrs = (desc >> 44) & 0xFFF
    if attrs & ~KNOWN or not attrs & VERTEX:
        raise Refused('its loop has vertices of a kind this does not mirror (0x%x)' % attrs)
    size = (desc & 0xF) * 4
    ntri, nvert, data = struct.unpack_from('<HHI', body, o + 8)
    o += 16
    if data != nvert * size + ntri * 6 or o + data + 4 != len(body) or _u32(body, o + data) != 0:
        raise Refused('its loop is not laid out as a plain shape')
    normal, tangent = ((desc >> 16) & 0xF) * 4, ((desc >> 20) & 0xF) * 4
    for i in range(nvert):
        v = o + i * size
        _turn_sign(body, v + 8)
        if attrs & NORMAL:
            body[v + normal + 2] = 255 - body[v + normal + 2]
        if attrs & TANGENT:
            # The tangent's z, and beside it the bitangent's z.
            body[v + tangent + 2] = 255 - body[v + tangent + 2]
            body[v + tangent + 3] = 255 - body[v + tangent + 3]
    # A mirrored triangle faces the other way until its corners go round the
    # other way too.
    for i in range(ntri):
        t = o + nvert * size + i * 6
        body[t + 2:t + 6] = body[t + 4:t + 6] + body[t + 2:t + 4]


def _copy(nif, block, hidden):
    """The mirrored copy of a block and all that hangs on it. Its number."""
    kind = nif.kinds[block]
    body = bytearray(nif.blocks[block])
    if kind not in NODES and kind != 'BSTriShape':
        raise Refused('its loop holds a %s' % kind)
    if _controller(body) >= 0:
        raise Refused('its loop is animated')
    if _i32(body, _kids_at(body) - 4) >= 0:
        raise Refused('its loop has a collision of its own')
    _mirror_place(body)
    if hidden:
        o = _flags_at(body)
        struct.pack_into('<I', body, o, _u32(body, o) | HIDDEN)
    if kind == 'BSTriShape':
        _mirror_shape(body)
        # Its own shader and alpha: the game keeps what it draws a shape with
        # on them, so no two shapes of a model share one.
        o = _kids_at(body) + 16 + 4
        for at in (o, o + 4):
            ref = _i32(body, at)
            if ref < 0:
                continue
            # A lighting shader says its kind before its name.
            drawn = nif.blocks[ref][4:] if nif.kinds[ref] == 'BSLightingShaderProperty' else nif.blocks[ref]
            if _controller(drawn) >= 0:
                raise Refused('its loop is drawn with an animated %s' % nif.kinds[ref])
            struct.pack_into('<i', body, at, nif.add(ref, nif.blocks[ref]))
        return nif.add(block, body)
    o = _kids_at(body) + 4
    for k, child in enumerate(_kids(body)):
        if child >= 0:
            struct.pack_into('<i', body, o + 4 * k, _copy(nif, child, False))
    return nif.add(block, body)


def made(data):
    """The model with ScbLeft in it, or NoLoop, HasLeft or Refused."""
    try:
        nif = Nif(data)
        parent, loop = {}, None
        for i, kind in enumerate(nif.kinds):
            if kind in NODES:
                for c in _kids(nif.blocks[i]):
                    parent.setdefault(c, i)
            if kind in NODES or kind == 'BSTriShape' or kind.startswith('BS') and kind.endswith('TriShape'):
                name = nif.name(i).lower()
                if name == LEFT.lower():
                    raise HasLeft('it has a ScbLeft of its own')
                if name == SCB:
                    if loop is not None:
                        raise Refused('it has two shapes named Scb')
                    loop = i
        if loop is None:
            raise NoLoop('it has no Scb')
        if loop not in parent:
            raise Refused('its Scb hangs on nothing')
        # The model's own root is wherever the hand or the hip puts it; every
        # node between it and the loop has to leave the mirror where it was.
        up = parent[loop]
        while up in parent:
            if not _lies_flat(nif.blocks[up]):
                raise Refused('its Scb hangs on a node that is turned')
            up = parent[up]
        left = _copy(nif, loop, True)
        struct.pack_into('<i', nif.blocks[left], 0, nif.string(LEFT))
        body = nif.blocks[parent[loop]]
        o = _kids_at(body)
        n = _u32(body, o)
        struct.pack_into('<I', body, o, n + 1)
        body[o + 4 + 4 * n:o + 4 + 4 * n] = struct.pack('<i', left)
        return nif.bytes()
    except (struct.error, IndexError):
        raise Refused('it does not read as a .nif')
