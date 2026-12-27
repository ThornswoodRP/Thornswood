from pathlib import Path
import math
import runpy
import struct
import sys
from tempfile import TemporaryDirectory

# Read the serialized plugin, including the persistent child group (#9643).
root = Path(__file__).resolve().parents[1]
builder = runpy.run_path(str(root / 'scripts/mods/Add-ContentRecords.py'))
reader = builder['last_plugin_module']()
with TemporaryDirectory() as tmp:
    if len(sys.argv) > 1:
        path = Path(sys.argv[1])
    else:
        # The source-only gate has no masters. Exercise the real writer
        # against a stand-in world and cell, then use the same reader.
        c = builder
        stamp = c['GROUP_STAMP']
        tree = [c['new_group'](b'WRLD', 0, stamp)]
        c['put_world'](tree, c['own_record'](b'WRLD', 0x3C, []), stamp)
        c['put_cell'](tree, c['own_record'](b'CELL', 0xD74, []), c['PERSISTENT_CELL'], 0x3C, stamp)
        c['put_placement'](tree, c['embassy_marker'](), c['TAMRIEL_PERSISTENT'], stamp, persistent=True)
        path = Path(tmp) / 'Thornswood-Content.esp'
        path.write_bytes(c['header'](b'', c['header_count'](tree)) + tree[0].bytes())
    plugin = reader.Plugin(str(path), path.name, 0)
markers = []
for ref in plugin.walk({b'REFR'}):
    data = dict(reader.subrecords(plugin.data(ref)))
    if data.get(b'FULL') == b'Imperial Embassy\x00' or ref.fid == builder['own_id']('ThornswoodImperialEmbassyMapMarker'):
        markers.append((ref, data))

assert len(markers) == 1, len(markers)
ref, data = markers[0]
assert ref.ctx[:3] == (0x3C, 0xD74, 8) and ref.flags == 0x400
assert ref.fid == builder['own_id']('ThornswoodImperialEmbassyMapMarker')
assert data[b'FULL'] == b'Imperial Embassy\x00'
assert data[b'NAME'] == struct.pack('<I', 0x10) and data[b'XMRK'] == b''
assert data[b'FNAM'] == bytes([1]) and data[b'TNAM'] == bytes([2, 0])
assert b'XESP' not in data and b'XOWN' not in data
x, y, z, pitch, roll, yaw = struct.unpack('<6f', data[b'DATA'])
assert (x // 4096, y // 4096) == (-15, 24)
assert math.dist((x, y, z), (-60633.6367, 101518.7344, -13609.4014)) < 0.01
assert pitch == roll == 0 and abs(math.degrees(yaw) - 66.63) < 0.01
assert all('atlas map markers' not in name.lower() for name in plugin.masters)
print('PASS  One visible Imperial Embassy marker at the Solitude warehouse, independent of claims.')
