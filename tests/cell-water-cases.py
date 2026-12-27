"""
cell-water-cases.py (run by tests/test-9494-cell-water.js)

#9494. A tester's picture from Solitude on Main showed a flat grey sheet
like water over the streets, with only the higher paving showing through.
Where the water stands in a town and where its ground is are measured on
the box by scripts/dev/List-CellWater.py, through the deploy gate's
List-GameData verb. This runs that lister over a data folder of made-up
plugins and checks what it says:

  W1  the worldspace named is listed with its default ground and water
      heights, from every plugin's copy, and the one that won;
  W2  a worldspace that takes its water from its parent lists the parent,
      and its cells' water stands at the parent's default;
  W3  a cell that gives its own water height is listed with it and with
      every plugin's value, the later plugin's winning;
  W4  a cell's ground is read from its LAND: the lowest and highest point,
      and how many of its points lie under the water;
  W5  only cells within the reach of the spot are listed, nearest first;
  W6  a worldspace not in the load order stops it, with nothing listed;
  W7  the ground at the spot: its cell, the quarter and point the spot
      falls on, the base texture and each layer of that quarter with its
      strength there, each one's texture set and files, and where the game
      finds each file (loose, or nowhere); another quarter's are left out.

Read only, apart from its own temporary folder.
"""

import json
import os
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-CellWater.py')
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
    return tag + struct.pack('<IIIIHH', len(data), flags, fid, 0, 44, 0) + data


def grup(label, gtype, body):
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<iII', gtype, 0, 0) + body


def world(fid, edid, land, water, parent=0, use=0):
    body = sub(b'EDID', edid.encode() + b'\0') + sub(b'DNAM', struct.pack('<2f', land, water))
    if parent:
        body += sub(b'WNAM', struct.pack('<I', parent)) + sub(b'PNAM', struct.pack('<HB', use, 0)[:2])
    return rec(b'WRLD', 0, fid, body)


def vhgt(base, dip_rows=0):
    """A flat cell at base (in units of 8), its first dip_rows rows 3 lower."""
    deltas = []
    for r in range(33):
        first = -3 if dip_rows and r == 0 else (3 if dip_rows and r == dip_rows else 0)
        deltas.append(first)
        deltas.extend([0] * 32)
    return struct.pack('<f', base) + struct.pack('<%db' % len(deltas), *deltas) + b'\0\0\0'


def ext_cell(fid, edid, gx, gy, water=None, has_water=True, land=None, land_extra=b''):
    body = sub(b'EDID', edid.encode() + b'\0') + sub(b'DATA', bytes([0x02 if has_water else 0x00]))
    body += sub(b'XCLC', struct.pack('<2iI', gx, gy, 0))
    if water is not None:
        body += sub(b'XCLW', struct.pack('<f', water))
    out = rec(b'CELL', 0, fid, body)
    if land is not None:
        out += grup(struct.pack('<I', fid), 6, grup(struct.pack('<I', fid), 9,
                                                    rec(b'LAND', 0, fid + 0x100, sub(b'VHGT', land) + land_extra)))
    return out


def world_group(wfid, wrec, *cells):
    return wrec + grup(struct.pack('<I', wfid), 1, grup(struct.pack('<hh', 0, 0), 4,
                                                        grup(struct.pack('<hh', 0, 0), 5, b''.join(cells))))


def plugin(masters, *groups):
    head = b''.join(sub(b'MAST', m.encode() + b'\0') + sub(b'DATA', b'\0' * 8) for m in masters)
    head = sub(b'HEDR', struct.pack('<fiI', 1.71, 0, 0x800)) + head
    return rec(b'TES4', 0, 0, head) + b''.join(groups)


def run(data, order, near):
    p = subprocess.run([sys.executable, LISTER, '--data', data, '--order', order, '--near', near],
                       capture_output=True, text=True)
    lines = p.stdout.splitlines()
    rows = [json.loads(x) for x in lines if x.startswith('{')]
    return p.returncode, rows, lines


with tempfile.TemporaryDirectory() as tmp:
    data = os.path.join(tmp, 'Data')
    os.makedirs(data)
    tamriel = world(0x3C, 'Tamriel', -2048.0, -14000.0)
    city = world(0x37EDF, 'SolitudeWorld', -2048.0, 0.0, parent=0x3C, use=0x08)
    other = world(0x1000, 'Elsewhere', -2048.0, -500.0)
    master = plugin([], grup(b'WRLD', 0,
                             tamriel +
                             world_group(0x37EDF, city,
                                         ext_cell(0x2001, 'SolitudeStreet', -14, 25, land=vhgt(-1056.0, 4)),
                                         ext_cell(0x2002, 'SolitudeDock', -13, 25, water=-8800.0),
                                         ext_cell(0x2003, 'SolitudeFar', -30, 25),
                                         ext_cell(0x2004, 'SolitudeSquare', -15, 25)) +
                             world_group(0x1000, other, ext_cell(0x3001, 'ElsewhereCell', 0, 0))))
    # A later plugin raises the street's water above its ground, and gives
    # the street's north west quarter a base texture and one layer over it
    # (W7). The spot is that quarter's first point.
    textures = (sub(b'BTXT', struct.pack('<IBBh', 0x01000801, 2, 0, -1)) +
                sub(b'ATXT', struct.pack('<IBBh', 0x01000802, 2, 0, 0)) +
                sub(b'VTXT', struct.pack('<HHf', 0, 0, 0.75) + struct.pack('<HHf', 18, 0, 0.5)) +
                sub(b'BTXT', struct.pack('<IBBh', 0x01000802, 0, 0, -1)))
    ltex = (rec(b'LTEX', 0, 0x01000801, sub(b'EDID', b'LStreet\0') + sub(b'TNAM', struct.pack('<I', 0x01000803))) +
            rec(b'LTEX', 0, 0x01000802, sub(b'EDID', b'LMoss\0') + sub(b'TNAM', struct.pack('<I', 0x01000804))))
    txst = (rec(b'TXST', 0, 0x01000803, sub(b'EDID', b'TStreet\0') + sub(b'TX00', b'Landscape\\Street01.dds\0') +
                sub(b'TX01', b'Landscape\\Street01_n.dds\0')) +
            rec(b'TXST', 0, 0x01000804, sub(b'EDID', b'TMoss\0') + sub(b'TX00', b'Landscape\\Moss.dds\0')))
    later = plugin(['Skyrim.esm'], grup(b'TXST', 0, txst), grup(b'LTEX', 0, ltex), grup(b'WRLD', 0, world_group(
        0x37EDF, city, ext_cell(0x2001, 'SolitudeStreet', -14, 25, water=-8420.0, land=vhgt(-1056.0, 4),
                                land_extra=textures))))
    os.makedirs(os.path.join(data, 'textures', 'landscape'))
    for n in ('street01.dds', 'street01_n.dds'):
        with open(os.path.join(data, 'textures', 'landscape', n), 'wb') as fh:
            fh.write(b'DDS ')
    with open(os.path.join(data, 'Skyrim.esm'), 'wb') as fh:
        fh.write(master)
    with open(os.path.join(data, 'Later.esp'), 'wb') as fh:
        fh.write(later)
    order = os.path.join(tmp, 'load-order.json')
    with open(order, 'w') as fh:
        json.dump({'loadOrder': ['Skyrim.esm', 'Later.esp']}, fh)

    code, rows, lines = run(data, order, '37edf:Skyrim.esm,-57296,104448,8192')
    yes('the lister exits 0', code == 0)
    worlds = [r for r in rows if 'world' in r]
    cells = [r for r in rows if 'cell' in r and 'ground' not in r]
    w = worlds[0] if worlds else {}
    yes('W1 the worldspace is listed with its default heights and its copies',
        w.get('world') == '37edf:Skyrim.esm' and w.get('edid') == 'SolitudeWorld' and
        w.get('defaultLand') == -2048.0 and w.get('defaultWater') == 0.0 and
        [c['plugin'] for c in w.get('copies', [])] == ['Skyrim.esm', 'Later.esp'])
    yes('W2 it takes its water from its parent, which is listed too',
        w.get('usesParentWater') is True and w.get('parent') == '3c:Skyrim.esm' and len(worlds) == 2 and
        worlds[1].get('edid') == 'Tamriel' and worlds[1].get('defaultWater') == -14000.0)
    by = {r['edid']: r for r in cells}
    street = by.get('SolitudeStreet', {})
    yes('W3 the street\'s own water is the later plugin\'s, with every plugin\'s value',
        street.get('water') == -8420.0 and street.get('by') == 'Later.esp' and
        street.get('waterBy') == [{'plugin': 'Skyrim.esm', 'water': None}, {'plugin': 'Later.esp', 'water': -8420.0}] and
        street.get('standsAt') == -8420.0)
    yes('W4 its ground is read from its LAND: lowest and highest point',
        street.get('land') == [-8472.0, -8448.0] and street.get('landBy') == 'Later.esp')
    yes('W4 and every one of its points is under the water', street.get('under') == 33 * 33)
    dock = by.get('SolitudeDock', {})
    yes('W3 a cell with its own height keeps it, and one with no ground lists none under it',
        dock.get('standsAt') == -8800.0 and dock.get('land') is None and dock.get('under') == 0)
    square = by.get('SolitudeSquare', {})
    yes('W2 a cell that gives no height stands at the parent\'s default',
        square.get('water') is None and square.get('standsAt') == -14000.0)
    yes('W5 a cell beyond the reach is not listed, and nothing of another worldspace is',
        'SolitudeFar' not in by and 'ElsewhereCell' not in by)
    yes('W5 the nearest cell comes first', [r['edid'] for r in cells] == ['SolitudeStreet', 'SolitudeSquare', 'SolitudeDock'])
    yes('W5 the last line counts the cells listed', lines[-1].startswith('3 exterior cells of 37edf:Skyrim.esm'))

    ground = next((r for r in rows if 'ground' in r), {})
    yes('W7 the ground at the spot is the street\'s, as the later plugin draws it, on its north west quarter\'s first point (%s)'
        % {k: ground.get(k) for k in ('cell', 'landBy', 'quadrant', 'point', 'height')},
        ground.get('cell') == '2001:Skyrim.esm' and ground.get('landBy') == 'Later.esp' and
        ground.get('quadrant') == 2 and ground.get('point') == [0, 0] and ground.get('height') == -8448.0)
    tx = ground.get('textures', [])
    yes('W7 the quarter\'s base texture and its one layer, and no other quarter\'s (%s)' % tx,
        [(t.get('layer'), t.get('edid'), t.get('alpha')) for t in tx] == [('base', 'LStreet', 1.0), (0, 'LMoss', 0.75)])
    base = tx[0] if tx else {}
    yes('W7 the base texture\'s set and files, found loose',
        base.get('ltex') == '801:Later.esp' and base.get('textureSet') == '803:Later.esp' and
        base.get('diffuse') == 'Landscape\\Street01.dds' and base.get('found') == {'diffuse': ['loose'], 'normal': ['loose']})
    moss = tx[1] if len(tx) > 1 else {}
    yes('W7 a texture the data folder lacks is found nowhere',
        moss.get('diffuse') == 'Landscape\\Moss.dds' and moss.get('found') == {'diffuse': []})

    code, rows, lines = run(data, order, '99999:Skyrim.esm,0,0,100')
    yes('W6 a worldspace not in the load order stops it, with nothing listed',
        code == 1 and not rows and any(x.startswith('STOP.') for x in lines))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
