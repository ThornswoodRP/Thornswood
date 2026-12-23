"""
List-CellWater.py

Reads only. Says, for a worldspace and a spot in it, how high the water
stands and how high the ground is in every exterior cell round the spot, and
which plugin sets each. Writes nothing.

    python scripts/dev/List-CellWater.py --data <Data> --near 37edf:Skyrim.esm,-57296,106448,8192
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellWater -Near 37edf:Skyrim.esm,-57296,106448,8192'

WHY (#9494). A tester's picture from Solitude on Main showed a flat grey
sheet with the look of water lying over the streets, with only the higher
paving and a manhole showing through it. Water in an exterior cell stands
at the cell's own water height (its XCLW), or, when the cell gives none,
at its worldspace's default (the WRLD's DNAM), or its parent worldspace's
when the worldspace takes its water from its parent. A plugin that lowers
the ground, or raises the water, of a town's cells puts the water over its
streets for everybody there. The plugins are the ones the servers run,
which only the box holds for a cloud session, so it is measured there and
not guessed at.

The load order is the one --plugins lists, which is the server's own when
the gate's List-GameData runs this; without --plugins it is the one the
commit records, records/load-order.json, or --order's. Each plugin is found
the way the other listers find it (own_plugins.plugin_path).

What it prints, one JSON object a line:
  {"world": <id>, "edid": ..., "by": ..., "parent": <id or null>,
   "usesParentWater": bool, "defaultLand": h, "defaultWater": h,
   "copies": [{"plugin": ..., "defaultLand": h, "defaultWater": h}]}
for the worldspace named, and for its parent when it takes water from it;
then for every exterior cell of that worldspace within the reach of the
spot, nearest first:
  {"cell": <id>, "grid": [x, y], "edid": ..., "by": ..., "hasWater": bool,
   "water": h or null, "waterBy": [{"plugin": ..., "water": h or null}],
   "standsAt": h, "land": [lowest, highest] or null, "landBy": ...,
   "under": n}
where "water" is the cell's own height (null when it gives none),
"standsAt" the height the water stands at there, "land" the lowest and
highest point of the cell's ground as the winning LAND draws it, and
"under" how many of the ground's 33 by 33 points lie below the water.
A cell's height is one unit; Skyrim draws a cell as 4096 units square.

THE GROUND AT THE SPOT. The water turned out not to be it (23 Dec: Solitude's
world takes Tamriel's water at -14000, five thousand units under its
streets), and the grey sheet has the look of ground whose texture did not
load. So the last line before the count is the ground at the spot itself:
  {"ground": [x, y], "cell": <id>, "landBy": ..., "quadrant": q,
   "point": [column, row], "height": h, "textures": [
     {"layer": "base" or n, "ltex": <id>, "edid": ..., "ltexBy": ...,
      "textureSet": <id>, "setBy": ..., "diffuse": path, "normal": path,
      "alpha": a, "found": [where] }]}
A LAND gives each quarter of its cell a base texture (BTXT) and layers over
it (ATXT), each layer with how strongly it is drawn at each of the quarter's
17 by 17 points (VTXT). "alpha" is the layer's strength at the point nearest
the spot (1 for the base, 0 where the layer gives the point nothing). Each
texture is a landscape texture (LTEX) that names a texture set (TXST), whose
TX00 is the colour and TX01 the normal map. "found" says where the game
would find each file: "loose" for Data\textures, or the name of each archive
(.bsa) in the data folder that holds it, and an empty list when none does.
On the box the data folder is the server's plugins with Skyrim's own
archives linked in (Run-OnBox.ps1), and no mod's archives or loose files, so
there an empty list says the file is not one of Skyrim's own: the mod that
names it has to ship it, which is read next from that mod's files. A quarter
with no base texture says "base" with "ltex" null: the game's own default
ground.
"""
import argparse
import io
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import own_plugins  # noqa: E402
import bsa  # noqa: E402

COMPRESSED = 0x00040000
DELETED = 0x20
CELL_HAS_WATER = 0x02
# WRLD PNAM: the parent's parts a worldspace uses. Bit 3 is its water.
USE_PARENT_WATER = 0x08
CELL_UNITS = 4096.0
# Skyrim's own default when a cell gives no height and no worldspace does.
NO_WATER = 0x7F7FFFFF


def subs(d):
    out, i, big = [], 0, None
    while i + 6 <= len(d):
        t = d[i:i + 4]
        n = struct.unpack_from('<H', d, i + 4)[0]
        if t == b'XXXX':
            big = struct.unpack_from('<I', d, i + 6)[0]
            i += 6 + n
            continue
        if big is not None:
            n, big = big, None
        out.append((t, d[i + 6:i + 6 + n]))
        i += 6 + n
    return out


def height(f):
    """A height as printed: rounded to a tenth, None for Skyrim's no-water value."""
    if f is None:
        return None
    if f >= 3.0e38 or math.isnan(f):
        return None
    return round(f, 1)


def land_heights(vhgt):
    """The 33 by 33 ground heights of a LAND's VHGT: an offset, then each
    point a step from the one before it in its row, and each row's first
    point a step from the first point of the row before. Heights are in
    units of 8."""
    if len(vhgt) < 4 + 33 * 33:
        return None
    offset = struct.unpack_from('<f', vhgt, 0)[0]
    deltas = struct.unpack_from('<%db' % (33 * 33), vhgt, 4)
    out = []
    row_start = offset
    for r in range(33):
        row_start += deltas[r * 33]
        h = row_start
        out.append(h * 8)
        for c in range(1, 33):
            h += deltas[r * 33 + c]
            out.append(h * 8)
    return out


class Plugin:
    def __init__(self, path, name):
        self.name = name
        self.buf = own_plugins.read_plugin(path, name)
        hs = struct.unpack_from('<I', self.buf, 4)[0]
        masters = [b.rstrip(b'\0').decode('latin1') for t, b in subs(self.buf[24:24 + hs]) if t == b'MAST']
        self.files = [m.lower() for m in masters] + [name.lower()]
        self.start = 24 + hs

    def key(self, fid):
        idx = fid >> 24
        return (self.files[idx] if idx < len(self.files) else self.files[-1], fid & 0xFFFFFF)

    def fields(self, p, size, flags, tag, fid):
        raw = self.buf[p + 24:p + 24 + size]
        data = own_plugins.inflate(raw, self.name, tag, fid) if flags & COMPRESSED else raw
        return subs(data)

    def walk(self, visit):
        """Every WRLD, every exterior CELL with its worldspace, and every
        LAND with the cell it belongs to."""
        buf = self.buf
        stack = [(self.start, len(buf), None, None)]
        while stack:
            p, end, world, cell = stack.pop()
            while p + 24 <= end:
                tag = buf[p:p + 4]
                size = struct.unpack_from('<I', buf, p + 4)[0]
                if tag == b'GRUP':
                    gt = struct.unpack_from('<i', buf, p + 12)[0]
                    label = struct.unpack_from('<I', buf, p + 8)[0]
                    if gt == 0 and buf[p + 8:p + 12] not in (b'WRLD', b'LTEX', b'TXST'):
                        p += size
                        continue
                    w = self.key(label) if gt == 1 else world
                    c = self.key(label) if gt == 6 else cell
                    # 8 is a cell's persistent children, which hold no LAND.
                    if gt != 8:
                        stack.append((p + 24, p + size, w, c))
                    p += size
                    continue
                if tag in (b'WRLD', b'CELL', b'LAND', b'LTEX', b'TXST'):
                    flags, fid = struct.unpack_from('<II', buf, p + 8)
                    visit(tag, p, size, flags, fid, world, cell)
                p += 24 + size


def land_layers(fields):
    """The texture layers of a LAND, in its order: (quadrant, layer, form id,
    alphas), layer None for a base texture (BTXT) and alphas {point: alpha}
    for a layer (ATXT and the VTXT after it)."""
    out, last = [], None
    for t, b in fields:
        if t in (b'BTXT', b'ATXT') and len(b) >= 8:
            fid, quad = struct.unpack_from('<IB', b)
            layer = struct.unpack_from('<h', b, 6)[0]
            last = [quad, None if t == b'BTXT' else layer, fid, {}]
            out.append(last)
        elif t == b'VTXT' and last is not None and last[1] is not None:
            for i in range(len(b) // 8):
                pos, alpha = struct.unpack_from('<H2xf', b, i * 8)
                last[3][pos] = alpha
    return out


def spot_point(lx, ly):
    """The quarter of a cell a spot lies in, counted 0 south west, 1 south
    east, 2 north west, 3 north east, and its nearest point in that
    quarter's 17 by 17, as (quadrant, column, row)."""
    def axis(v):
        half = 1 if v >= CELL_UNITS / 2 else 0
        return half, min(16, max(0, int(round((v - half * CELL_UNITS / 2) / 128.0))))
    qx, col = axis(lx)
    qy, row = axis(ly)
    return qx + 2 * qy, col, row


def texture_index(data):
    """Every file under textures that the data folder holds, in lower case
    with / between folders: {path: [where]}, "loose" or an archive's name."""
    found = {}
    tex = os.path.join(data, 'textures')
    for top, _dirs, names in os.walk(tex):
        for n in names:
            rel = os.path.relpath(os.path.join(top, n), tex).replace(os.sep, '/').lower()
            found.setdefault(rel, []).append('loose')
    for n in sorted(os.listdir(data)):
        if not n.lower().endswith('.bsa'):
            continue
        try:
            inside = bsa.names(os.path.join(data, n))
        except (ValueError, OSError):
            continue
        for path in inside:
            path = path.replace('\\', '/').lower()
            if path.startswith('textures/'):
                found.setdefault(path[len('textures/'):], []).append(n)
    return found


def parse_near(text):
    ident, x, y, reach = text.rsplit(',', 3)
    hexid, plugin = ident.split(':', 1)
    return (plugin.lower(), int(hexid, 16)), float(x), float(y), float(reach)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--plugins', default='', help="the game's plugin list (plugins.txt), read in place of --order")
    ap.add_argument('--order', default=os.path.join(ROOT, 'records', 'load-order.json'),
                    help='a load order file of the shape of records/load-order.json')
    ap.add_argument('--near', required=True, help='<world hex id>:<plugin>,<x>,<y>,<reach>')
    args = ap.parse_args()
    world_key, sx, sy, reach = parse_near(args.near)

    if args.plugins:
        lo = own_plugins.load_order(args.plugins)
    else:
        with io.open(args.order, encoding='utf-8') as fh:
            lo = json.load(fh)['loadOrder']
    order = [(own_plugins.plugin_path(args.data, n), n) for n in lo]
    missing = [n for p, n in order if not os.path.isfile(p)]
    if missing:
        print('STOP. %d plugin(s) of the load order are not there: %s' % (len(missing), ', '.join(missing[:6])))
        return 1
    names = {n.lower(): n for n in lo}

    def desc(k):
        return '%x:%s' % (k[1], names.get(k[0], k[0])) if k else None

    worlds = {}   # key -> [(plugin, flags, fields)]
    cells = {}    # key -> [(plugin, flags, fields, world)]
    lands = {}    # cell key -> [(plugin, flags, fields)]
    ltexs = {}    # key -> [(plugin, flags, fields)]
    txsts = {}    # key -> [(plugin, flags, fields)]
    files = {}    # plugin name -> its masters and itself, for its form ids
    for path, name in order:
        pl = Plugin(path, name)
        files[name] = pl.files

        def visit(tag, p, size, flags, fid, world, cell, pl=pl):
            if tag == b'WRLD':
                worlds.setdefault(pl.key(fid), []).append((pl.name, flags, pl.fields(p, size, flags, tag, fid)))
            elif tag == b'CELL' and world:
                cells.setdefault(pl.key(fid), []).append((pl.name, flags, pl.fields(p, size, flags, tag, fid), world))
            elif tag == b'LAND' and cell:
                lands.setdefault(cell, []).append((pl.name, flags, pl.fields(p, size, flags, tag, fid)))
            elif tag in (b'LTEX', b'TXST'):
                (ltexs if tag == b'LTEX' else txsts).setdefault(pl.key(fid), []).append(
                    (pl.name, flags, pl.fields(p, size, flags, tag, fid)))
        pl.walk(visit)

    if world_key not in worlds:
        print('STOP. No worldspace %s in the load order. Nothing was measured.' % desc(world_key))
        return 1

    def world_row(k):
        chain = worlds[k]
        by, flags, fields = chain[-1]
        f = dict(fields)
        parent = pl_key_of(by, f.get(b'WNAM'))
        use = struct.unpack('<H', f[b'PNAM'][:2])[0] if len(f.get(b'PNAM', b'')) >= 2 else 0
        copies = []
        for n, _, fs in chain:
            d = dict(fs).get(b'DNAM', b'')
            land, water = struct.unpack('<2f', d[:8]) if len(d) >= 8 else (None, None)
            copies.append({'plugin': n, 'defaultLand': height(land), 'defaultWater': height(water)})
        return {'world': desc(k), 'edid': (f.get(b'EDID') or b'').rstrip(b'\0').decode('latin1'), 'by': by,
                'parent': desc(parent), 'usesParentWater': bool(parent and use & USE_PARENT_WATER),
                'defaultLand': copies[-1]['defaultLand'], 'defaultWater': copies[-1]['defaultWater'],
                'copies': copies}

    def text(fields, tag):
        v = dict(fields).get(tag)
        return v.rstrip(b'\0').decode('latin1') if v else None

    def ground_at(wk, x, y):
        """The ground's textures at the spot (see THE GROUND AT THE SPOT)."""
        gx, gy = int(math.floor(x / CELL_UNITS)), int(math.floor(y / CELL_UNITS))
        here = None
        for k, chain in cells.items():
            by, flags, fields, world = chain[-1]
            xclc = dict(fields).get(b'XCLC', b'')
            if world == wk and len(xclc) >= 8 and struct.unpack('<2i', xclc[:8]) == (gx, gy):
                here = k
        if here is None or here not in lands:
            return {'ground': [x, y], 'cell': desc(here), 'landBy': None, 'textures': []}
        lby, lflags, lfields = lands[here][-1]
        quad, col, row = spot_point(x - gx * CELL_UNITS, y - gy * CELL_UNITS)
        hs = land_heights(dict(lfields).get(b'VHGT', b''))
        r33, c33 = (quad // 2) * 16 + row, (quad % 2) * 16 + col
        found = texture_index(args.data)
        rows = []
        layers = [t for t in land_layers(lfields) if t[0] == quad]
        if not any(t[1] is None for t in layers):
            rows.append({'layer': 'base', 'ltex': None, 'alpha': 1.0})
        for _q, layer, fid, alphas in sorted(layers, key=lambda t: -1 if t[1] is None else t[1]):
            lk = pl_key_of(lby, struct.pack('<I', fid)) if fid else None
            row_out = {'layer': 'base' if layer is None else layer, 'ltex': desc(lk),
                       'alpha': 1.0 if layer is None else round(alphas.get(row * 17 + col, 0.0), 3)}
            if lk in ltexs:
                tby, _, tf = ltexs[lk][-1]
                row_out.update(edid=text(tf, b'EDID'), ltexBy=tby)
                sk = pl_key_of(tby, dict(tf).get(b'TNAM'))
                row_out['textureSet'] = desc(sk)
                if sk in txsts:
                    sby, _, sf = txsts[sk][-1]
                    row_out['setBy'] = sby
                    for tag, name in ((b'TX00', 'diffuse'), (b'TX01', 'normal')):
                        path = text(sf, tag)
                        row_out[name] = path
                        if path:
                            row_out.setdefault('found', {})[name] = found.get(path.replace('\\', '/').lower(), [])
                else:
                    row_out['setBy'] = 'not in the load order'
            elif lk:
                row_out['ltexBy'] = 'not in the load order'
            rows.append(row_out)
        return {'ground': [x, y], 'cell': desc(here), 'landBy': lby, 'quadrant': quad, 'point': [col, row],
                'height': round(hs[r33 * 33 + c33], 1) if hs else None, 'textures': rows}

    def pl_key_of(plugin_name, raw):
        """A form id in the numbering of the plugin whose copy won."""
        if not raw or len(raw) < 4:
            return None
        fid = struct.unpack('<I', raw[:4])[0]
        if not fid:
            return None
        fs = files[plugin_name]
        idx = fid >> 24
        return (fs[idx] if idx < len(fs) else fs[-1], fid & 0xFFFFFF)

    row = world_row(world_key)
    print(json.dumps(row))
    stands = row['defaultWater']
    if row['usesParentWater'] and row['parent']:
        parent_key = next((k for k in worlds if desc(k) == row['parent']), None)
        if parent_key:
            prow = world_row(parent_key)
            print(json.dumps(prow))
            stands = prow['defaultWater']

    out = []
    for k, chain in cells.items():
        by, flags, fields, world = chain[-1]
        if world != world_key or flags & DELETED:
            continue
        f = dict(fields)
        xclc = f.get(b'XCLC', b'')
        if len(xclc) < 8:
            continue
        gx, gy = struct.unpack('<2i', xclc[:8])
        cx, cy = (gx + 0.5) * CELL_UNITS, (gy + 0.5) * CELL_UNITS
        dist = math.hypot(cx - sx, cy - sy)
        if dist > reach + CELL_UNITS:
            continue
        cell_flags = dict(fields).get(b'DATA', b'\0')
        has_water = bool(cell_flags[0] & CELL_HAS_WATER) if cell_flags else False
        water_by = []
        for n, _, fs, _ in chain:
            x = dict(fs).get(b'XCLW')
            water_by.append({'plugin': n, 'water': height(struct.unpack('<f', x[:4])[0]) if x and len(x) >= 4 else None})
        own = water_by[-1]['water']
        at = own if own is not None else stands
        land, land_by, under = None, None, 0
        if k in lands:
            lby, lflags, lfields = lands[k][-1]
            if not lflags & DELETED:
                hs = land_heights(dict(lfields).get(b'VHGT', b''))
                if hs:
                    land, land_by = [round(min(hs), 1), round(max(hs), 1)], lby
                    under = sum(1 for h in hs if at is not None and h < at)
        out.append((dist, {'cell': desc(k), 'grid': [gx, gy],
                           'edid': (f.get(b'EDID') or b'').rstrip(b'\0').decode('latin1'), 'by': by,
                           'hasWater': has_water, 'water': own, 'waterBy': water_by,
                           'standsAt': at if has_water else None, 'land': land, 'landBy': land_by,
                           'under': under if has_water else 0}))
    out.sort(key=lambda t: t[0])
    for _, r in out:
        print(json.dumps(r))
    ground = ground_at(world_key, sx, sy)
    if ground:
        print(json.dumps(ground))
    print('%d exterior cells of %s within %d units of %d,%d' % (len(out), desc(world_key), reach, sx, sy))
    return 0


if __name__ == '__main__':
    sys.exit(main())
