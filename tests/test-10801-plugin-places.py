"""
test-10801-plugin-places.py

#10801. Before a mod that builds a place goes in the collection, what it
places and changes is read from the file on Nexus, with no Skyrim beside it:
scripts/dev/List-PluginPlaces.py, run by Read-NexusFile.ps1 -Places. This runs
it over a plugin it writes and checks what it says:

  P1  an exterior cell of a master's is listed with its square, its world and
      the 12 letters of each field, and is not the plugin's own;
  P2  an interior the plugin adds is listed as its own, with its editor id,
      name, location and owner;
  P3  a thing the plugin places has its base, place, turn and size, and one
      of a master's base is named by that master;
  P4  a door says which door it leads to and where it puts you, and its lock;
  P5  a master's thing the plugin deletes, and one it starts off with a
      parent, say so;
  P6  ground, navmesh and a person's record are listed by kind, a compressed
      one too, and two copies of a field have the same letters only when
      their bytes are the same;
  P7  the last line counts each kind, the plugin's own and its masters';
  P8  a file that is not a plugin, or is not there, stops it with exit 1.

Read only, apart from its own temporary folder.
"""

import json
import math
import os
import struct
import subprocess
import sys
import tempfile
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-PluginPlaces.py')
COMPRESSED, DELETED, DISABLED = 0x40000, 0x20, 0x800
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def sub(tag, data):
    return tag + struct.pack('<H', len(data)) + data


def rec(tag, flags, fid, data):
    if flags & COMPRESSED:
        data = struct.pack('<I', len(data)) + zlib.compress(data)
    return tag + struct.pack('<IIIIHH', len(data), flags, fid, 0, 44, 0) + data


def grup(label, gtype, body):
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<iII', gtype, 0, 0) + body


def u32(n):
    return struct.pack('<I', n)


def place(x, y, z, turn=0.0):
    return sub(b'DATA', struct.pack('<6f', x, y, z, 0.0, 0.0, turn))


def run(path):
    p = subprocess.run([sys.executable, LISTER, '--plugin', path], capture_output=True, text=True)
    return p.returncode, [json.loads(x) for x in p.stdout.splitlines() if x.startswith('{')], p.stdout


# 00 is Skyrim.esm, 01 Update.esm, 02 the plugin's own.
head = sub(b'HEDR', struct.pack('<fiI', 1.71, 0, 0x900))
for m in ('Skyrim.esm', 'Update.esm'):
    head += sub(b'MAST', m.encode() + b'\0') + sub(b'DATA', b'\0' * 8)
people = grup(b'NPC_', 0, rec(b'NPC_', 0, 0x02000A32, sub(b'EDID', b'Steward\0')))
doors = grup(b'DOOR', 0, rec(b'DOOR', 0, 0x02000810, sub(b'EDID', b'HutDoor\0')))
hut = rec(b'CELL', 0, 0x02000800,
          sub(b'EDID', b'HutInside\0') + sub(b'FULL', b'The Hut\0') + sub(b'DATA', b'\x01\x00')
          + sub(b'XLCN', u32(0x00018A5D)) + sub(b'XOWN', u32(0x02000A32)))
inside = grup(u32(0x02000800), 6, grup(u32(0x02000800), 9, rec(
    b'REFR', 0, 0x02000802, sub(b'NAME', u32(0x02000810)) + place(1, 2, 3))))
interiors = grup(b'CELL', 0, grup(struct.pack('<i', 0), 2, grup(struct.pack('<i', 0), 3, hut + inside)))
GROUND = b'\x01\x02\x03\x04' * 40
square = rec(b'CELL', 0, 0x00009000, sub(b'DATA', b'\x02\x00') + sub(b'XCLC', struct.pack('<iiI', -17, -17, 0)))
door = rec(b'REFR', 0, 0x02000801,
           sub(b'NAME', u32(0x02000810)) + sub(b'XTEL', u32(0x02000802) + struct.pack('<6f', 7, 8, 9, 0, 0, 0) + u32(0))
           + sub(b'XLOC', b'\x32\0\0\0' + u32(0x0001234) + b'\0' * 12) + place(-68000.5, -66000, 1200, math.pi / 2))
tree = rec(b'REFR', 0, 0x02000803, sub(b'NAME', u32(0x00012FEE)) + sub(b'XSCL', struct.pack('<f', 1.5)) + place(5, 6, 7))
gone = rec(b'REFR', DELETED, 0x0007F508, sub(b'NAME', u32(0x0001FC60)) + place(10, 20, 30))
off = rec(b'REFR', DISABLED, 0x0007F509,
          sub(b'NAME', u32(0x0001FC60)) + sub(b'XESP', u32(0x00000014) + u32(1)) + place(10, 20, -30000))
land = rec(b'LAND', COMPRESSED, 0x00009001, sub(b'VHGT', GROUND) + sub(b'VNML', GROUND) + sub(b'VCLR', GROUND[::-1]))
navm = rec(b'NAVM', 0, 0x02000804, sub(b'NVNM', b'\0' * 32))
outside = grup(u32(0x0000003C), 1, grup(struct.pack('<hh', -1, -1), 4, grup(
    struct.pack('<hh', -3, -3), 5, square + grup(u32(0x00009000), 6, grup(
        u32(0x00009000), 9, door + tree + gone + off + land + navm)))))
world = grup(b'WRLD', 0, rec(b'WRLD', 0, 0x0000003C, sub(b'EDID', b'Tamriel\0')) + outside)

with tempfile.TemporaryDirectory() as tmp:
    esp = os.path.join(tmp, 'Hut.esp')
    with open(esp, 'wb') as fh:
        fh.write(rec(b'TES4', 0x200, 0, head) + doors + people + interiors + world)
    code, rows, out = run(esp)
    yes('the lister exits 0', code == 0)
    cells = {r['cell']: r for r in rows if 'cell' in r}
    refs = {r['ref']: r for r in rows if 'ref' in r}
    others = {r['record']: r for r in rows if 'record' in r}

    ext = cells.get('9000:Skyrim.esm') or {}
    yes('P1 a master\'s outdoor cell is listed with its square and world, not as the plugin\'s own',
        ext.get('grid') == [-17, -17] and ext.get('world') == '3c:Skyrim.esm' and ext.get('own') is False
        and ext.get('interior') is False)
    yes('P1 with 12 letters for each of its fields', set(ext.get('fields', {})) == {'DATA', 'XCLC'}
        and all(len(v) == 12 for v in ext['fields'].values()))
    room = cells.get('800:Hut.esp') or {}
    yes('P2 a room it adds is its own, with its editor id, name, location and owner',
        room.get('own') is True and room.get('interior') is True and room.get('edid') == 'HutInside'
        and room.get('name') == 'The Hut' and room.get('location') == '18a5d:Skyrim.esm'
        and room.get('owner') == 'a32:Hut.esp' and 'fields' not in room)

    t = refs.get('803:Hut.esp') or {}
    yes('P3 a thing it places has its base, place and size, and the cell and world it stands in',
        t.get('base') == '12fee:Skyrim.esm' and t.get('pos') == [5.0, 6.0, 7.0] and t.get('scale') == 1.5
        and t.get('in') == '9000:Skyrim.esm' and t.get('world') == '3c:Skyrim.esm' and t.get('own') is True)
    d = refs.get('801:Hut.esp') or {}
    yes('P4 a door says where it leads, where it puts you, its turn and its base\'s editor id',
        (d.get('teleport') or {}).get('door') == '802:Hut.esp' and d['teleport']['to'] == [7.0, 8.0, 9.0]
        and d.get('rot') == [0.0, 0.0, 90.0] and d.get('baseEdid') == 'HutDoor')
    yes('P4 and its lock, with the key', d.get('lock') == {'level': 50, 'key': '1234:Skyrim.esm'})
    yes('P4 the door it leads to is listed in its room', (refs.get('802:Hut.esp') or {}).get('in') == '800:Hut.esp')
    g, o = refs.get('7f508:Skyrim.esm') or {}, refs.get('7f509:Skyrim.esm') or {}
    yes('P5 a master\'s thing it deletes says so', g.get('deleted') is True and g.get('own') is False)
    yes('P5 one it starts off names its parent, and that it is on while the parent is off',
        o.get('disabled') is True and 'deleted' not in o and o.get('parent') == '14:Skyrim.esm' and o.get('opposite') is True)

    ground = others.get('9001:Skyrim.esm') or {}
    f = ground.get('fields') or {}
    yes('P6 compressed ground is read, and only equal bytes have equal letters',
        ground.get('kind') == 'LAND' and f.get('VHGT') == f.get('VNML') and f.get('VHGT') != f.get('VCLR'))
    yes('P6 navmesh and a person are listed by kind', (others.get('804:Hut.esp') or {}).get('kind') == 'NAVM'
        and (others.get('a32:Hut.esp') or {}).get('edid') == 'Steward')
    last = rows[-1] if rows else {}
    yes('P7 the last line counts each kind, its own and its masters\'',
        last.get('plugin') == 'Hut.esp' and last.get('masters') == ['Skyrim.esm', 'Update.esm']
        and last['counts']['REFR'] == {'own': 3, 'masters': 2} and last['counts']['CELL'] == {'own': 1, 'masters': 1}
        and last['counts']['LAND'] == {'own': 0, 'masters': 1})

    junk = os.path.join(tmp, 'Junk.esp')
    with open(junk, 'wb') as fh:
        fh.write(b'not a plugin')
    code, rows, out = run(junk)
    yes('P8 a file that is not a plugin stops it, naming the file', code == 1 and not rows and 'Junk.esp is not a plugin' in out)
    code, rows, out = run(os.path.join(tmp, 'None.esp'))
    yes('P8 a file that is not there stops it', code == 1 and not rows and 'There is no file' in out)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
