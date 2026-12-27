"""
loops-fixture.py

The made-up weapons of tests/test-9742-left-loops.py and
tests/test-9742-launcher-loops.ps1: an axe with a belt loop (Scb), a sword whose
sheath is a node with two shapes under it, a club with no loop, and one model
for each thing the mirror refuses. No file of anybody's: every number is from
the fixed stream tests/fixtures/2827/from-game-fixture.py gives.

    python loops-fixture.py <folder>      a game: Data with an archive of
                                          them and two plugins, plugins.txt
"""

import importlib.util
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('from_game_fixture_loops', os.path.join(HERE, '..', '2827', 'from-game-fixture.py'))
FX = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(FX)
IDENT = FX.IDENT


def model(loop=None, seed=9742, holder=None, twice=False):
    """A weapon: a blade, a loop as loop(nif, rnd) adds one (none when None),
    and a haft, in that order. holder puts the loop in a node of that turn
    and move."""
    rnd, n = FX.Numbers(seed), FX.Nif()
    root = n.add('BSFadeNode')
    prn = n.add('NiStringExtraData', struct.pack('<ii', n.string('Prn'), n.string('WeaponAxe')))
    shape = lambda name: FX.shape_block(n, rnd, name, FX.desc_of(), 12, 8, FX.material(n, rnd, FX.tex(name, rnd)))
    kids = [shape('Blade')]
    for _ in range(2 if twice else 1):
        if loop:
            at = loop(n, rnd)
            if holder:
                h = n.add('NiNode')
                n.node(h, 'NiNode', 'Holder', 14, holder[1], holder[0], 1.0, [at])
                at = h
            kids.append(at)
    kids.append(shape('Haft'))
    n.blocks[root] = ['BSFadeNode', n.av('WarAxe', 524302, (0, 0, 0), IDENT, 1.0, extra=(prn,)) +
                      struct.pack('<I', len(kids)) + b''.join(struct.pack('<i', k) for k in kids) + struct.pack('<I', 0)]
    return n.bytes()


def strap(name='Scb', **kw):
    controller = kw.pop('controller', -1)
    desc = kw.pop('desc', FX.desc_of())
    return lambda n, rnd: FX.shape_block(n, rnd, name, desc, 21, 17, FX.material(n, rnd, FX.tex('strap', rnd), extras=1, controller=controller),
                                         alpha=FX.alpha_block(n, rnd), **kw)


# Immersive Weapons' silver axe has its loop moved, turned and scaled like
# this in its model; Skyrim's own have theirs where the root is.
PLACED = dict(t=(-75.0, 47.75, 2.5), rot=FX.turn(12, -45, 7), sc=1.25)


def axe():
    return model(strap(**PLACED))


def sheath(n, rnd):
    at = n.add('NiNode')
    kids = [strap('Leather', t=(1.0, 2.0, 3.0), rot=FX.turn(0, 30, 0))(n, rnd), strap('Buckle', t=(0.0, 9.0, -1.5), sc=0.5)(n, rnd)]
    n.node(at, 'NiNode', 'Scb', 14, (0.0, 1.5, 4.0), FX.turn(90, 0, 12), 1.0, kids)
    return at


def sword():
    return model(sheath, seed=9743)


def club():
    return model(seed=9744)


def patched(data, name, change):
    """The model with change(block bytes, where its place ends) made to the
    first shape called name."""
    spec = importlib.util.spec_from_file_location('hand_loops_fixture', os.path.join(HERE, '..', '..', '..', 'scripts', 'dev', 'hand_loops.py'))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    nif = m.Nif(data)
    b = nif.blocks[[i for i in range(len(nif.blocks)) if nif.kinds[i] == 'BSTriShape' and nif.name(i) == name][0]]
    change(b, m._kids_at(b))
    return nif.bytes()


def skinned():
    return patched(axe(), 'Scb', lambda b, o: struct.pack_into('<i', b, o + 16, 1))


def unknown():
    """Each thing the mirror refuses, by what it is."""
    eyes = FX.desc_of() | (0x100 << 44)
    return {
        'a skinned loop': skinned(),
        'an animated loop': patched(axe(), 'Scb', lambda b, o: struct.pack_into('<i', b, 4 + 4 + 4 * struct.unpack_from('<I', b, 4)[0], 1)),
        'a loop with a collision': patched(axe(), 'Scb', lambda b, o: struct.pack_into('<i', b, o - 4, 1)),
        'a loop drawn with an animated shader': model(strap(controller=3)),
        'a loop with vertices of another kind': model(strap(desc=eyes)),
        'a loop on a turned node': model(strap(), holder=(FX.turn(0, 30, 0), (0.0, 0.0, 0.0))),
        'a loop on a node moved off the blade': model(strap(), holder=(IDENT, (0.0, 0.0, 2.0))),
        'a model with two loops': model(strap(), twice=True),
        'a model of the older Skyrim': axe().replace(struct.pack('<I', 100), struct.pack('<I', 83), 1),
        'a file cut short': axe()[:-200],
        'a file that is no model': b'DDS ' + bytes(200),
    }


def sub(tag, value):
    return tag + struct.pack('<H', len(value)) + value


def record(sig, fid, subs):
    data = b''.join(subs)
    return sig + struct.pack('<III', len(data), 0, fid) + bytes(8) + data


def weap(fid, edid, kind, nif=None):
    """kind: the animation type, 1 to 4 one-handed, 5 a greatsword, 7 a bow."""
    subs = [sub(b'EDID', edid.encode() + b'\0')]
    if nif:
        subs.append(sub(b'MODL', nif.encode() + b'\0'))
    return record(b'WEAP', fid, subs + [sub(b'DNAM', bytes([kind]) + bytes(99))])


def plugin(path, masters, groups):
    head = [sub(b'HEDR', struct.pack('<fII', 1.7, 1, 0x800))]
    for m in masters:
        head += [sub(b'MAST', m.encode() + b'\0'), sub(b'DATA', bytes(8))]
    out = record(b'TES4', 0, head)
    for sig, records in groups:
        body = b''.join(records)
        out += b'GRUP' + struct.pack('<I', 24 + len(body)) + sig + struct.pack('<I', 0) + bytes(8) + body
    with open(path, 'wb') as fh:
        fh.write(out)


def game(folder):
    """(Data, plugins.txt) under the folder: an archive of the models and two
    plugins, the second of which gives a club the axe's model."""
    data = os.path.join(folder, 'Data')
    os.makedirs(data)
    FX.archive(os.path.join(data, 'Skyrim - Meshes0.bsa'), [
        ('meshes\\weapons\\iron', 'waraxe.nif', axe()), ('meshes\\weapons\\iron', 'sword.nif', sword()),
        ('meshes\\weapons\\iron', 'club.nif', club()), ('meshes\\weapons\\iron', 'skinned.nif', skinned())], compressed=True)
    iron = 'Weapons\\Iron\\'
    plugin(os.path.join(data, 'Skyrim.esm'), [], [
        (b'ACTI', [record(b'ACTI', 0x90, [sub(b'EDID', b'Lever\0')])]),
        (b'WEAP', [weap(0x100, 'IronWarAxe', 3, iron + 'WarAxe.nif'), weap(0x101, 'IronSword', 1, iron + 'Sword.nif'),
                   weap(0x102, 'WasClub', 4, iron + 'Club.nif'), weap(0x103, 'Club', 4, iron + 'Club.nif'),
                   weap(0x104, 'Skinned', 2, iron + 'Skinned.nif'), weap(0x105, 'Greatsword', 5, iron + 'Greatsword.nif'),
                   weap(0x106, 'Bow', 7, iron + 'Bow.nif'), weap(0x107, 'Unarmed', 1)])])
    plugin(os.path.join(data, 'Mod.esp'), ['Skyrim.esm'], [
        (b'WEAP', [weap(0x102, 'WasClub', 4, 'weapons/iron/waraxe.nif'), weap(0x1000800, 'ModAxe', 3, 'Weapons\\Mod\\ModAxe.nif')])])
    plugins = os.path.join(folder, 'plugins.txt')
    with open(plugins, 'w') as fh:
        fh.write('*Mod.esp\n')
    return data, plugins


if __name__ == '__main__':
    game(sys.argv[1])
