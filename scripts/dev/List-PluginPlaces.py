"""
List-PluginPlaces.py

Reads only. Says everything one plugin places and changes in the world, from
that plugin alone, with none of its masters beside it.

    python scripts/dev/List-PluginPlaces.py --plugin <file.esp>
    pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 88781 -FileId 413714 -Plugins LittleForestTreehouseHome/LittleForestTreehouseHome.esp -Places'

WHY (#10801). A mod that builds a place has to be read before it goes in the
collection: where it stands, what it stands on, where its doors lead, and
which of Skyrim's own things it takes away. List-CellRefs.py says that once
the plugin is in the load order on the box, which is after it was published.
Read-NexusFile.ps1 -Places runs this over the file on Nexus, before. The
runner has no Skyrim, so a record of a master is named by its id, and what a
changed one was before is read beside the masters by whoever asked.

What it prints, one JSON object a line, in the order the plugin holds them:
  {"cell": <id>, "own": ..., "world": <id or null>, "grid": [x, y] or null,
   "edid": ..., "name": ..., "interior": ..., "flags": ..., "location": ...,
   "owner": ...}
for every cell it carries;
  {"ref": <id>, "own": ..., "kind": "REFR", "in": <cell>, "world": ...,
   "base": <id>, "baseEdid": ..., "pos": [...], "rot": [...], "scale": ...}
for every placed reference, with "deleted", "disabled", "lock", "owner",
"teleport", "activatedBy", "links", "scripts" and "parent" where it has them,
as List-CellRefs.py prints them;
  {"record": <id>, "own": ..., "kind": ..., "edid": ..., "in": ..., "world": ...}
for every other record: ground (LAND), navmesh (NAVM), and what it adds or
changes outside the world; and a last line with how many of each kind there
are, its own and its masters'. A record of a master's also says "fields": the
sha256 of each field's bytes, 12 letters of it, so two copies can be compared
without either being printed. Nothing is written.
"""
import argparse
import collections
import hashlib
import importlib.util
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

spec = importlib.util.spec_from_file_location('list_cell_refs', os.path.join(HERE, 'List-CellRefs.py'))
cr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cr)
wb = cr.wb

# Every kind of record that stands somewhere: things, people, and the traps
# and projectiles a plugin can put down.
PLACED = {b'REFR', b'ACHR', b'PGRE', b'PMIS', b'PARW', b'PBEA', b'PFLA', b'PCON', b'PBAR', b'PHZD'}


def text(b):
    return b.rstrip(b'\0').decode('cp1252', 'replace')


def fields_of(ss):
    """{field: 12 letters of the sha256 over its bytes}, a field that comes
    more than once taken together in the order it comes."""
    sums = {}
    for t, b in ss:
        sums.setdefault(t.decode('latin-1'), hashlib.sha256()).update(struct.pack('<I', len(b)) + b)
    return {t: h.hexdigest()[:12] for t, h in sums.items()}


def cell_line(pl, world, ss):
    out = {'grid': None, 'edid': '', 'name': None, 'interior': False, 'flags': 0, 'location': None, 'owner': None}
    for t, b in ss:
        if t == b'EDID':
            out['edid'] = text(b)
        elif t == b'FULL':
            # A plugin with its texts in string files has a number here.
            out['name'] = text(b)
        elif t == b'XCLC' and len(b) >= 8:
            out['grid'] = list(struct.unpack_from('<ii', b))
        elif t == b'DATA' and b:
            out['flags'] = int.from_bytes(b[:2], 'little')
            out['interior'] = bool(b[0] & 1)
        elif t == b'XLCN' and len(b) >= 4:
            out['location'] = world.desc(pl.key(struct.unpack_from('<I', b)[0]))
        elif t == b'XOWN' and len(b) >= 4:
            out['owner'] = world.desc(pl.key(struct.unpack_from('<I', b)[0]))
    return out


def ref_line(pl, world, k, p, size, flags):
    r = cr.ref_record(pl, p, size, flags)
    said = cr.describe(world, k, r)
    out = {'base': said['base'], 'baseEdid': said['edid'], 'pos': said['pos'],
           'rot': [round(math.degrees(v), 1) for v in r['pos'][3:]] if r['pos'] else None,
           'scale': round(r['scale'], 3)}
    for f in ('deleted', 'disabled', 'lock', 'owner', 'teleport', 'activatedBy', 'links', 'scripts'):
        if f in said:
            out[f] = said[f]
    if r['parent']:
        out['parent'] = world.desc(r['parent'])
        out['opposite'] = r['opposite']
    return out


def lines_of(pl):
    """Every line but the last, and the counts the last one gives."""
    world = wb.World([pl])
    # A master's name as the plugin's header writes it.
    for m in pl.masters:
        world.names.setdefault(m.lower(), m)
    found, counts = [], collections.OrderedDict()

    def visit(tag, p, size, flags, fid, w, cell):
        k = pl.key(fid)
        own = k[0] == pl.name.lower()
        kind = tag.decode('latin-1')
        ss = wb.subs(pl.body(p, size, flags))
        head = {'cell' if tag == b'CELL' else 'ref' if tag in PLACED else 'record': world.desc(k), 'own': own}
        if tag != b'CELL':
            head['kind'] = kind
            head['in'] = world.desc(cell) if cell else None
        head['world'] = world.desc(w) if w else None
        if tag == b'CELL':
            head.update(cell_line(pl, world, ss))
        elif tag in PLACED:
            head.update(ref_line(pl, world, k, p, size, flags))
        else:
            head['edid'] = next((text(b) for t, b in ss if t == b'EDID'), '')
            if flags & cr.DELETED:
                head['deleted'] = True
        if not own:
            head['fields'] = fields_of(ss)
        counts.setdefault(kind, [0, 0])[0 if own else 1] += 1
        found.append((p, head))

    pl.walk(visit)
    return [h for _, h in sorted(found, key=lambda f: f[0])], counts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--plugin', required=True, help='the plugin file to read')
    args = ap.parse_args()
    if not os.path.isfile(args.plugin):
        print('STOP. There is no file ' + args.plugin)
        return 1
    with open(args.plugin, 'rb') as fh:
        if fh.read(4) != b'TES4':
            print('STOP. %s is not a plugin: it does not start with a TES4 header' % os.path.basename(args.plugin))
            return 1
    pl = wb.Plugin(args.plugin, os.path.basename(args.plugin))
    lines, counts = lines_of(pl)
    for line in lines:
        print(json.dumps(line))
    print(json.dumps({'plugin': pl.name, 'masters': pl.masters,
                      'counts': {k: {'own': v[0], 'masters': v[1]} for k, v in sorted(counts.items())}}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
