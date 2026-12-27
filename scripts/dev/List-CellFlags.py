"""
List-CellFlags.py

Reads only. Says which cells and worldspaces of the load order carry the
record flag that stops sleeping and waiting there, and which plugin put it
on. Writes nothing.

    python scripts/dev/List-CellFlags.py --data <Data>
    pwsh scripts/mods/Run-OnBox.ps1 scripts/dev/List-CellFlags.py --data '{data}'
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellFlags'

WHY (#6712). Testers on Main were told "You cannot sleep in this location"
at every bed they tried: an inn they had claimed in Whiterun, the Whiterun
temple, and beds in Riften, claimed or not. That line is none of
Thornswood's: no gamemode, plugin or engine file writes it. It is Skyrim's
own game setting sNoSleepInCell (sNoWaitInCell for the Wait key), and the
game says it for a cell, or a worldspace, whose record header carries the
Can't Wait flag, 0x00080000 (UESP, "Skyrim Mod:Mod File Format", CELL and
WRLD). The flag is in the plugins the servers run, which only the box holds
for a cloud session, so it is measured there and not guessed at.

The load order is the one --plugins lists, which is the server's own when
the gate's List-GameData runs this: a server runs the order of its last
release, and main's record can already be another (#9912). Without --plugins
it is the one the commit records, records/load-order.json (#5191), or
--order's, another file of that shape. Each plugin is found the way the
other listers find it (own_plugins.plugin_path).

What it prints, one JSON object a line:
  {"cantWait": true, "record": "CELL", "id": ..., "edid": ..., "interior": ...,
   "world": ..., "by": ..., "setBy": [...], "offLimits": ...}
for every cell and worldspace whose winning record carries the flag, with
the plugin that won ("by") and every plugin whose copy carries it ("setBy");
and the same line, starting {"reported": <its editor id>, "cantWait": ...},
for every interior cell whose editor id starts with a town the reports name
(Whiterun, Riften), flag or not, so the reported rooms are read whatever the
answer; and last, how many cells and worldspaces there are and how many
carry it. Off Limits (0x00020000) is said beside it, as the game's other
cell flag about where you may be.
"""
import argparse
import io
import json
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import own_plugins  # noqa: E402

COMPRESSED = 0x00040000
CANT_WAIT = 0x00080000
OFF_LIMITS = 0x00020000
DELETED = 0x20
# The towns the reports on #6712 name, by the start of a room's editor id.
REPORTED = re.compile(r'^(Whiterun|Riften)', re.I)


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

    def edid(self, p, size, flags, tag, fid):
        raw = self.buf[p + 24:p + 24 + size]
        data = own_plugins.inflate(raw, self.name, tag, fid) if flags & COMPRESSED else raw
        return next((b.rstrip(b'\0').decode('latin1') for t, b in subs(data) if t == b'EDID'), '')

    def walk(self, visit):
        """Every CELL and WRLD record, with the worldspace an exterior cell is in."""
        buf = self.buf
        stack = [(self.start, len(buf), None)]
        while stack:
            p, end, world = stack.pop()
            while p + 24 <= end:
                tag = buf[p:p + 4]
                size = struct.unpack_from('<I', buf, p + 4)[0]
                if tag == b'GRUP':
                    gt = struct.unpack_from('<i', buf, p + 12)[0]
                    if gt == 0 and buf[p + 8:p + 12] not in (b'CELL', b'WRLD'):
                        p += size
                        continue
                    w = self.key(struct.unpack_from('<I', buf, p + 8)[0]) if gt == 1 else world
                    # A cell's children (6, 8, 9, 10) hold no cells.
                    if gt not in (6, 8, 9, 10):
                        stack.append((p + 24, p + size, w))
                    p += size
                    continue
                if tag in (b'CELL', b'WRLD'):
                    flags, fid = struct.unpack_from('<II', buf, p + 8)
                    visit(tag, p, size, flags, fid, world)
                p += 24 + size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--plugins', default='', help="the game's plugin list (plugins.txt), read in place of --order")
    ap.add_argument('--order', default=os.path.join(ROOT, 'records', 'load-order.json'),
                    help='a load order file of the shape of records/load-order.json')
    args = ap.parse_args()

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

    # (tag, key) -> every copy in load order: (plugin, flags, edid, world)
    copies = {}
    for path, name in order:
        pl = Plugin(path, name)

        def visit(tag, p, size, flags, fid, world, pl=pl):
            k = (tag, pl.key(fid))
            copies.setdefault(k, []).append((pl.name, flags, pl.edid(p, size, flags, tag, fid), world))
        pl.walk(visit)

    def desc(k):
        return '%x:%s' % (k[1], names.get(k[0], k[0]))

    counts = {'interior': 0, 'exterior': 0, 'world': 0}
    flagged = {'interior': 0, 'exterior': 0, 'world': 0}
    for (tag, k) in sorted(copies, key=lambda x: (x[0], x[1][0], x[1][1])):
        chain = copies[(tag, k)]
        by, flags, _, _ = chain[-1]
        if flags & DELETED:
            continue
        edid = next((e for _, _, e, _ in reversed(chain) if e), '')
        world = next((w for _, _, _, w in chain if w), None)
        kind = 'world' if tag == b'WRLD' else ('exterior' if world else 'interior')
        counts[kind] += 1
        row = {'record': tag.decode(), 'id': desc(k), 'edid': edid, 'interior': kind == 'interior',
               'world': desc(world) if world else None, 'by': by,
               'setBy': [n for n, f, _, _ in chain if f & CANT_WAIT],
               'offLimits': bool(flags & OFF_LIMITS)}
        head = {'cantWait': bool(flags & CANT_WAIT)}
        if kind == 'interior' and REPORTED.search(edid):
            head = dict({'reported': edid}, **head)
        if flags & CANT_WAIT:
            flagged[kind] += 1
        if flags & CANT_WAIT or 'reported' in head:
            print(json.dumps(dict(head, **row)))

    print('%d interior cells, %d exterior cells and %d worldspaces in the load order; '
          'Can\'t Wait on %d interior, %d exterior, %d worldspaces'
          % (counts['interior'], counts['exterior'], counts['world'],
             flagged['interior'], flagged['exterior'], flagged['world']))
    return 0


if __name__ == '__main__':
    sys.exit(main())
