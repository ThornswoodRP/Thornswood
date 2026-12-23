"""
test-6712-cell-flags.py

#6712. Every bed testers tried on Main answered "You cannot sleep in this
location", Skyrim's own sNoSleepInCell, which the game gives in a cell or a
worldspace whose record carries the Can't Wait flag (0x00080000). Which
cells carry it is measured on the box by scripts/dev/List-CellFlags.py,
through the deploy gate's List-GameData verb. This runs that lister over a
data folder of made-up plugins and checks what it says:

  F1  an interior cell whose winning record carries the flag is listed, with
      the plugin that won and every plugin whose copy carries it;
  F2  a later plugin that clears the flag wins: that cell is not listed as
      carrying it, and one that sets it on a master's cell is;
  F3  a worldspace with the flag is listed, and its exterior cells are
      counted as exterior, not interior;
  F4  a room of a reported town (Whiterun, Riften) is listed whatever its
      flag, and a room of another town without it is not;
  F5  a compressed cell record is read;
  F6  the last line counts the cells and worldspaces and the flagged ones;
  F7  a plugin of the load order that is missing stops it, with nothing
      listed;
  F8  --plugins, the server's own plugins.txt, is the order read, whatever
      the recorded order names (#9912). List-CellRefs.py takes it too.

Read only, apart from its own temporary folder.
"""

import json
import os
import struct
import subprocess
import sys
import tempfile
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-CellFlags.py')
passed = failed = 0
CANT_WAIT, COMPRESSED = 0x80000, 0x40000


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


def cell(flags, fid, edid):
    return rec(b'CELL', flags, fid, sub(b'EDID', edid.encode() + b'\0') + sub(b'DATA', b'\x01\x00'))


def interior(*cells):
    return grup(b'CELL', 0, grup(struct.pack('<i', 0), 2, grup(struct.pack('<i', 0), 3, b''.join(cells))))


def plugin(masters, *groups):
    head = b''.join(sub(b'MAST', m.encode() + b'\0') + sub(b'DATA', b'\0' * 8) for m in masters)
    head = sub(b'HEDR', struct.pack('<fiI', 1.71, 0, 0x800)) + head
    return rec(b'TES4', 0, 0, head) + b''.join(groups)


def run(data, order, *more):
    p = subprocess.run([sys.executable, LISTER, '--data', data, '--order', order, *more],
                       capture_output=True, text=True)
    lines = p.stdout.splitlines()
    rows = [json.loads(x) for x in lines if x.startswith('{')]
    return p.returncode, rows, lines


with tempfile.TemporaryDirectory() as tmp:
    data = os.path.join(tmp, 'Data')
    os.makedirs(data)
    world = rec(b'WRLD', CANT_WAIT, 0x0000AA01, sub(b'EDID', b'Sovngarde\0'))
    ext = grup(struct.pack('<I', 0x0000AA01), 1,
               grup(struct.pack('<hh', 0, 0), 4, grup(struct.pack('<hh', 0, 0), 5,
                                                       cell(0, 0x0000AA02, 'SovngardeExterior'))))
    master = plugin([],
                    interior(cell(0, 0x00001001, 'WhiterunBanneredMare'),
                             cell(CANT_WAIT, 0x00001002, 'HelgenKeep01'),
                             cell(0, 0x00001003, 'RiftenBeeandBarb'),
                             cell(0, 0x00001004, 'SolitudeWinkingSkeever'),
                             cell(COMPRESSED | CANT_WAIT, 0x00001005, 'WhiterunTempleofKynareth')),
                    grup(b'WRLD', 0, world + ext))
    later = plugin(['Skyrim.esm'],
                   interior(cell(CANT_WAIT, 0x00001003, 'RiftenBeeandBarb'),
                            cell(0, 0x00001002, 'HelgenKeep01')))
    with open(os.path.join(data, 'Skyrim.esm'), 'wb') as fh:
        fh.write(master)
    with open(os.path.join(data, 'Later.esp'), 'wb') as fh:
        fh.write(later)
    order = os.path.join(tmp, 'load-order.json')
    with open(order, 'w') as fh:
        json.dump({'loadOrder': ['Skyrim.esm', 'Later.esp']}, fh)

    code, rows, lines = run(data, order)
    yes('the lister exits 0', code == 0)
    by = {r['edid']: r for r in rows}

    bee = by.get('RiftenBeeandBarb')
    yes('F2 a later plugin that sets the flag on a master\'s cell is listed, won by it',
        bee is not None and bee['cantWait'] is True and bee['by'] == 'Later.esp' and bee['setBy'] == ['Later.esp'])
    yes('F1 F4 the reported room carries its editor id as "reported" and its id', bee is not None and
        bee.get('reported') == 'RiftenBeeandBarb' and bee['id'] == '1003:Skyrim.esm' and bee['interior'] is True)
    helgen = by.get('HelgenKeep01')
    yes('F2 a later plugin that clears the flag wins: that cell is not listed', helgen is None)

    temple = by.get('WhiterunTempleofKynareth')
    yes('F1 F5 a compressed interior cell with the flag is listed, with the plugin that won',
        temple is not None and temple['cantWait'] is True and temple['by'] == 'Skyrim.esm' and temple['setBy'] == ['Skyrim.esm'])

    mare = by.get('WhiterunBanneredMare')
    yes('F4 a reported room without the flag is listed as such', mare is not None and
        mare['cantWait'] is False and mare.get('reported') == 'WhiterunBanneredMare')
    yes('F4 a room of another town without the flag is not listed', 'SolitudeWinkingSkeever' not in by)

    sov = by.get('Sovngarde')
    yes('F3 a worldspace with the flag is listed as a WRLD', sov is not None and sov['record'] == 'WRLD' and sov['cantWait'] is True)
    yes('F3 its exterior cell is not listed as carrying the flag itself', 'SovngardeExterior' not in by)

    last = lines[-1] if lines else ''
    yes('F6 the last line counts five interior cells, one exterior, one worldspace',
        last.startswith('5 interior cells, 1 exterior cells and 1 worldspaces'))
    yes('F6 and the flagged ones: two interior, no exterior, one worldspace',
        last.endswith("Can't Wait on 2 interior, 0 exterior, 1 worldspaces"))

    with open(order, 'w') as fh:
        json.dump({'loadOrder': ['Skyrim.esm', 'Gone.esp']}, fh)
    code, rows, lines = run(data, order)
    yes('F7 a missing plugin stops it with nothing listed', code == 1 and not rows and
        any(x.startswith('STOP.') and 'Gone.esp' in x for x in lines))

    # F8. A server on the order before the recorded one: its plugins.txt has
    # the plugins it holds, and main's record names one it does not.
    for name in ('Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm'):
        with open(os.path.join(data, name), 'wb') as fh:
            fh.write(plugin([]))
    txt = os.path.join(tmp, 'plugins.txt')
    with open(txt, 'w') as fh:
        fh.write('*Later.esp\n')
    code, rows, lines = run(data, order, '--plugins', txt)
    yes('F8 with the server\'s plugins.txt it lists, though the recorded order names a plugin that is not there',
        code == 0 and any(r['edid'] == 'RiftenBeeandBarb' and r['by'] == 'Later.esp' for r in rows))
    p = subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'dev', 'List-CellRefs.py'), '--data', data,
                        '--plugins', txt, '--cell', '1002:Skyrim.esm'], capture_output=True, text=True)
    yes('F8 so does List-CellRefs.py', p.returncode == 0 and 'STOP.' not in p.stdout)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
