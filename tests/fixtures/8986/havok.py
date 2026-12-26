"""
havok.py

Writes small Havok packfiles of hk_2010.2.0-r1's shape (Skyrim Special
Edition's behaviour files) for the attack timing harnesses: objects of named
classes, each of the size given, with 32-bit numbers, strings (local fixups
to text after the objects), arrays of strings and pointers to other objects
(global fixups), in the sections scripts/dev/attack_timings.py reads.
"""
import struct


class Pack:
    def __init__(self):
        self.objects = []  # [class, bytearray]
        self.strings = []  # (object, offset, text)
        self.arrays = []   # (object, offset, object, data offset): a local fixup inside the data
        self.pointers = []  # (object, offset, object it points at)

    def add(self, cls, size):
        size = (size + 15) // 16 * 16
        self.objects.append([cls, bytearray(size)])
        return len(self.objects) - 1

    def i32(self, i, off, value):
        struct.pack_into('<i', self.objects[i][1], off, value)

    def u16(self, i, off, value):
        struct.pack_into('<H', self.objects[i][1], off, value)

    def f32(self, i, off, value):
        struct.pack_into('<f', self.objects[i][1], off, value)

    def byte(self, i, off, value):
        self.objects[i][1][off] = value

    def string(self, i, off, text):
        self.strings.append((i, off, text))

    def pointer(self, i, off, j):
        self.pointers.append((i, off, j))

    def string_array(self, i, off, data_off, texts):
        """An hkArray of strings at off, its data in the object from data_off."""
        self.arrays.append((i, off, i, data_off))
        self.i32(i, off + 8, len(texts))
        for k, text in enumerate(texts):
            self.string(i, data_off + 8 * k, text)

    def array(self, i, off, data_off, count):
        self.arrays.append((i, off, i, data_off))
        self.i32(i, off + 8, count)

    def build(self):
        classes, names = b'', {}
        for cls, _b in self.objects:
            if cls not in names:
                names[cls] = len(classes) + 5
                classes += struct.pack('<I', 0x12345678) + b'\x09' + cls.encode('ascii') + b'\x00'
        data, at = bytearray(), []
        for _cls, b in self.objects:
            at.append(len(data))
            data += b
        text_at = []
        for _i, _off, text in self.strings:
            text_at.append(len(data))
            data += text.encode('ascii') + b'\x00'
        while len(data) % 16:
            data += b'\x00'
        local = b''.join(struct.pack('<ii', at[i] + off, text_at[k]) for k, (i, off, _t) in enumerate(self.strings))
        local += b''.join(struct.pack('<ii', at[i] + off, at[j] + d) for i, off, j, d in self.arrays)
        local += struct.pack('<ii', -1, -1)
        glob = b''.join(struct.pack('<iii', at[i] + off, 2, at[j]) for i, off, j in self.pointers)
        virt = b''.join(struct.pack('<iii', at[k], 0, names[cls]) for k, (cls, _b) in enumerate(self.objects))
        head = struct.pack('<IIii', 0x57E0E057, 0x10C0C010, 0, 8) + bytes([8, 1, 0, 1]) + struct.pack('<iiiii', 3, 2, 0, 0, 0)
        head += b'hk_2010.2.0-r1\x00\x00' + struct.pack('<i', 0) + struct.pack('<hh', -1, 0)
        names_start = 64 + 3 * 48
        data_start = names_start + len(classes)
        body = bytes(data) + local + glob + virt

        def section(tag, start, size, l=None, g=None, v=None):
            l = size if l is None else l
            g = size if g is None else g
            v = size if v is None else v
            return tag.ljust(20, b'\x00') + struct.pack('<7i', start, l, g, v, size, size, size)
        secs = (section(b'__classnames__', names_start, len(classes)) +
                section(b'__types__', data_start, 0) +
                section(b'__data__', data_start, len(body), len(data), len(data) + len(local),
                        len(data) + len(local) + len(glob)))
        return head + secs + classes + body


def string_data(p, events, variables=()):
    i = p.add('hkbBehaviorGraphStringData', 96 + 8 * (len(events) + len(variables)))
    p.string_array(i, 16, 96, events)
    p.string_array(i, 48, 96 + 8 * len(events), list(variables))
    return i


def graph(p, root):
    g = p.add('hkbBehaviorGraph', 144)
    p.pointer(g, 128, root)
    return g


def machine(p, name, start=0):
    i = p.add('hkbStateMachine', 336)
    p.string(i, 56, name)
    p.i32(i, 104, start)
    return i


def state(p, sm, slot, name, sid, generator, transitions=None):
    i = p.add('hkbStateMachineStateInfo', 144)
    p.pointer(sm, 288 + 8 * slot, i)
    p.string(i, 96, name)
    p.i32(i, 104, sid)
    p.pointer(i, 88, generator)
    if transitions is not None:
        p.pointer(i, 80, transitions)
    return i


def transitions(p, rows):
    """rows: (event id, to state, nested or None, flags)."""
    i = p.add('hkbStateMachineTransitionInfoArray', 32 + 72 * len(rows))
    p.i32(i, 24, len(rows))
    for k, (event, to, nested, flags) in enumerate(rows):
        b = 32 + 72 * k
        p.i32(i, b + 48, event)
        p.i32(i, b + 52, to)
        p.i32(i, b + 60, nested if nested is not None else 0)
        p.u16(i, b + 66, flags | (0x2000 if nested is not None else 0))
    return i


def clip(p, name):
    i = p.add('hkbClipGenerator', 336)
    p.string(i, 56, name)
    p.string(i, 72, 'Animations\\' + name + '.hkx')
    return i


def triggers(p, i, rows):
    """The triggers clip i sets itself: (event id, seconds, from its end)."""
    t = p.add('hkbClipTriggerArray', 32 + 32 * len(rows))
    p.array(t, 16, 32, len(rows))
    for k, (event, at, from_end) in enumerate(rows):
        p.f32(t, 32 + 32 * k, at)
        p.i32(t, 32 + 32 * k + 8, event)
        p.byte(t, 32 + 32 * k + 24, 1 if from_end else 0)
    p.pointer(i, 80, t)
    return i


def bindings(p, rows):
    """rows: (member path, variable index)."""
    i = p.add('hkbVariableBindingSet', 48 + 40 * len(rows))
    p.array(i, 16, 48, len(rows))
    for k, (path, index) in enumerate(rows):
        p.string(i, 48 + 40 * k, path)
        p.i32(i, 48 + 40 * k + 28, index)
    return i


def character(behaviour):
    p = Pack()
    i = p.add('hkbCharacterStringData', 64)
    p.string(i, 16, 'Character Assets\\skeleton.HKX')
    p.string(i, 24, behaviour)
    return p.build()
