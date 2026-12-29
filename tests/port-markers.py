"""Read the two public landing markers back out of a serialized plugin."""
import csv
import json
import math
from pathlib import Path
import runpy
import struct
import sys
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
c = runpy.run_path(str(root / 'scripts/mods/Add-ContentRecords.py'))
reader = c['last_plugin_module']()
# The ids are in this plugin's numbering, with Dragonborn.esm as master 04.
ports = {
    'ThornswoodSolitudeDocksMapMarker': ('Solitude Docks', 'fb18:CFTO.esp', 0x3C, 0xD74, (-16, 23)),
    'ThornswoodNorthernMaidenMapMarker': ('Northern Maiden', '2582c:Dragonborn.esm', 0x04000800, 0x040142EC, (7, 8)),
}
with (root / 'game/data/NPC-SPAWNS.csv').open(encoding='utf-8-sig', newline='') as f:
    drivers = {r['ref']: r for r in csv.DictReader(f) if r['role'] == 'transport'}

with TemporaryDirectory() as tmp:
    if len(sys.argv) > 1:
        path = Path(sys.argv[1])
    else:
        # Give the writer both parent worlds, with no exterior grid cells.
        stamp = c['GROUP_STAMP']
        tree = [c['new_group'](b'WRLD', 0, stamp)]
        for _, _, world, cell, _ in ports.values():
            c['put_world'](tree, c['own_record'](b'WRLD', world, []), stamp)
            c['put_cell'](tree, c['own_record'](b'CELL', cell, []), c['PERSISTENT_CELL'], world, stamp)
        for marker, cell, _ in c['port_markers']():
            c['put_placement'](tree, marker, cell, stamp, persistent=True)
        path = Path(tmp) / 'Thornswood-Content.esp'
        path.write_bytes(c['header'](b'', c['header_count'](tree)) + tree[0].bytes())
    plugin = reader.Plugin(str(path), path.name, 0)

markers = {}
for ref in plugin.walk({b'REFR'}):
    data = dict(reader.subrecords(plugin.data(ref)))
    if b'XMRK' in data:
        markers.setdefault(data.get(b'FULL'), []).append((ref, data))

assert not any('atlas map markers' in s.lower() for s in plugin.masters)
collection = json.loads((root / 'records/collection.json').read_text(encoding='utf-8-sig'))
order = json.loads((root / 'records/load-order.json').read_text(encoding='utf-8-sig'))
for files in (collection, order):
    assert 'atlasmapmarkers' not in ''.join(x for x in str(files).lower() if x.isalnum())
active = {name.lower() for name in order['loadOrder']}
for edid, (label, anchor, world, cell, grid) in ports.items():
    assert anchor.split(':', 1)[1].lower() in active, f'{label} lost its passenger stop in the current load order'
    row = drivers[anchor]
    assert row['world'].lower() == ('3c:skyrim.esm' if world == 0x3C else '800:dragonborn.esm')
    assert row['cell'].lower() == ('d74:skyrim.esm' if world == 0x3C else '142ec:dragonborn.esm')
    matches = markers.get(c['zstr'](label), [])
    assert len(matches) == 1, f'Expected one {label} map marker, found {len(matches)}'
    ref, data = matches[0]
    assert ref.fid == c['own_id'](edid) and data[b'EDID'] == c['zstr'](edid)
    assert ref.ctx[:3] == (world, cell, 8) and ref.flags == 0x400
    assert data[b'NAME'] == struct.pack('<I', 0x10) and data[b'XMRK'] == b''
    assert data[b'FNAM'] == bytes([1]) and data[b'TNAM'] == bytes([9, 0])
    assert b'XESP' not in data and b'XOWN' not in data
    xyz = struct.unpack('<6f', data[b'DATA'])[:3]
    assert math.dist(xyz, [float(row[axis]) for axis in 'xyz']) < 0.1
    assert tuple(math.floor(v / 4096) for v in xyz[:2]) == grid
    print('PASS  One visible dock icon at', label, 'without fast travel.')
