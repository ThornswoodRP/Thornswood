"""
List-HuntDrops.py

Reads only. Says where the load order hands out an item, and what every
animal's death item list holds, chances and all, so a hunt or gather row is
measured from the plugins instead of remembered. Writes nothing.

    python scripts/dev/List-HuntDrops.py --data <Data>
    python scripts/dev/List-HuntDrops.py --data <Data> --items 9151b:Skyrim.esm,6bc0b:Skyrim.esm
    pwsh scripts/mods/Run-OnBox.ps1 scripts/dev/List-HuntDrops.py --data '{data}'
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister HuntDrops'

WHY (#4649). Recipes ask for Spider Egg (9151b:Skyrim.esm), Small Antlers
(6bc0b:Skyrim.esm) and Boar Meat (3bd14:Dragonborn.esm), and no row of the
hunt or harvest tables hands any of them out, so those recipes cannot be
made. The hunt table (Build-HuntTable.ps1) follows a death item into a
sublist only while the sublist's chance of giving nothing (LVLD) is zero, and
its last run on the box left out LItemAntlersSmall50 (50%) and all six of
DLC2DeathItemBoar's sublists, among them DLC2LootBoarIngredients90 (10%).
Which of those chance lists are parts of a body and which are a chest's
treasure, and where Skyrim hands out its spider eggs, is in the records,
which only the box holds for a cloud session. This prints them.

The load order is the one the commit records, records/load-order.json,
which the servers run (#5191), and each plugin is found the way the other
listers find it (own_plugins.plugin_path). --order names another file of
the same shape (a test's). Each record is the copy the load order lets win.

What it prints, one JSON object a line:
  {"item": ..., "type": ..., "edid": ..., "value": ..., "keywords": [...], "food": ...}
      for each --items id (default the three above), then
  {"names": <item or list>, "by": <record>, "type": ..., "edid": ..., "how": ..., ...}
      for every record of any kind whose data names it (LVLO, CNTO, PFIG,
      INAM or, for any other subrecord, "mentions"), and the same again,
      upward, for every levelled list on the way, so a chain ends at what
      hands the list out (an NPC_, a CONT, a FLOR, a TREE ...);
  {"placed": <base>, "edid": ..., "refs": N, "disabled": N}
      for each base on those chains and each item itself: how many
      references of the load order's cells place it, and how many of
      those start disabled;
  {"deathItem": ..., "edid": ..., "animals": N, "tree": [...]}
      for every death item list an animal's NPC_ names, an animal being an
      NPC_ whose race, followed through TPLT while Use Traits is set, carries
      ActorTypeAnimal (the hunt table's own rule). The tree is every list
      under it with its LVLD (chanceNone), LVLF flags and entries, and each
      leaf's type, value, keywords and ALCH food flag;
  {"sublist": ..., "edid": ..., "chanceNone": N, "reachedBy": {...}}
      for every list with a chance under an animal's death item: which kinds
      of root reach it (an animal's death item, a person's death item, a
      CONT, a FLOR ...), counted;
and last a line counting what was read.
"""
import argparse
import io
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import own_plugins  # noqa: E402

COMPRESSED = 0x00040000
DELETED = 0x20
INITIALLY_DISABLED = 0x800
USE_TRAITS = 0x0001
ALCH_FOOD = 0x2
ANIMAL = 'ActorTypeAnimal'
PERSON = 'ActorTypeNPC'
DEFAULT_ITEMS = '9151b:Skyrim.esm,6bc0b:Skyrim.esm,3bd14:Dragonborn.esm'
# Where a record names another by a form id at a known place, so the line
# can say how. Any other subrecord that holds the id is "mentions".
NAMED_AT = {b'LVLO': 4, b'CNTO': 0, b'PFIG': 0, b'INAM': 0, b'TPLT': 0}
# Kinds a chain stops at: they hand the list out to somebody.
ITEM_TYPES = (b'MISC', b'INGR', b'ALCH', b'ARMO', b'WEAP', b'SLGM', b'AMMO', b'BOOK', b'KEYM', b'SCRL')
# The cell records and dialogue hold no item lists of their own; their
# references are counted, nothing else of them is kept.
CELL_GROUPS = (b'CELL', b'WRLD')
# The kinds whose data is kept after the walk; every other record keeps only
# its editor id and what it names, so the whole load order fits in memory.
KEEP = (b'KYWD', b'RACE', b'NPC_', b'LVLI', b'LVLN', b'CONT', b'FLOR', b'TREE', b'ACTI') + ITEM_TYPES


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


def zstring(b):
    return b.split(b'\0', 1)[0].decode('latin1')


class Plugin:
    def __init__(self, path, name):
        self.name = name
        self.buf = own_plugins.read_plugin(path, name)
        hs = struct.unpack_from('<I', self.buf, 4)[0]
        masters = [zstring(b) for t, b in subs(self.buf[24:24 + hs]) if t == b'MAST']
        self.files = [m.lower() for m in masters] + [name.lower()]
        self.start = 24 + hs

    def key(self, fid):
        idx = fid >> 24
        return (self.files[idx] if idx < len(self.files) else self.files[-1], fid & 0xFFFFFF)

    def raw_id(self, key):
        """The four bytes this plugin writes for a record, or None when the
        record's plugin is not one of its masters or itself."""
        if key[0] not in self.files:
            return None
        return struct.pack('<I', (self.files.index(key[0]) << 24) | key[1])

    def data(self, p, size, flags, tag, fid):
        raw = self.buf[p + 24:p + 24 + size]
        return own_plugins.inflate(raw, self.name, tag, fid) if flags & COMPRESSED else raw

    def walk(self, record, ref):
        """record(tag, p, size, flags, fid) for every record outside the cells,
        ref(p, size, flags, fid) for every REFR and ACHR inside them."""
        buf = self.buf
        stack = [(self.start, len(buf), False)]
        while stack:
            p, end, in_cells = stack.pop()
            while p + 24 <= end:
                tag = buf[p:p + 4]
                size = struct.unpack_from('<I', buf, p + 4)[0]
                if tag == b'GRUP':
                    gt = struct.unpack_from('<i', buf, p + 12)[0]
                    cells = in_cells or (gt == 0 and buf[p + 8:p + 12] in CELL_GROUPS)
                    stack.append((p + 24, p + size, cells))
                    p += size
                    continue
                flags, fid = struct.unpack_from('<II', buf, p + 8)
                if in_cells:
                    if tag in (b'REFR', b'ACHR'):
                        ref(p, size, flags, fid)
                else:
                    record(tag, p, size, flags, fid)
                p += 24 + size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--order', default=os.path.join(ROOT, 'records', 'load-order.json'),
                    help='a load order file of the shape of records/load-order.json')
    ap.add_argument('--items', default=DEFAULT_ITEMS,
                    help='comma separated <hex id>:<plugin> of the items to trace')
    args = ap.parse_args()

    lo = json.load(io.open(args.order, encoding='utf-8'))['loadOrder']
    order = [(own_plugins.plugin_path(args.data, n), n) for n in lo]
    missing = [n for p, n in order if not os.path.isfile(p)]
    if missing:
        print('STOP. %d plugin(s) of the load order are not there: %s' % (len(missing), ', '.join(missing[:6])))
        return 1
    names = {n.lower(): n for n in lo}

    def desc(k):
        return '%x:%s' % (k[1], names.get(k[0], k[0]))

    targets = []
    for t in [x.strip() for x in args.items.split(',') if x.strip()]:
        hexid, _, plug = t.partition(':')
        targets.append((plug.lower(), int(hexid, 16)))

    # Pass one: the winning copy of every record outside the cells, its
    # subrecords, and the form ids it names, resolved to (plugin, id) keys.
    recs = {}      # key -> {'tag', 'by', 'deleted', 'subs', 'edid', 'flags'}
    placed = {}    # base key -> [refs, disabled]
    for path, name in order:
        pl = Plugin(path, name)

        raws = [(t, pl.raw_id(t)) for t in targets]

        def record(tag, p, size, flags, fid, pl=pl, raws=raws):
            k = pl.key(fid)
            ss = subs(pl.data(p, size, flags, tag, fid))
            named = []
            for st, body in ss:
                off = NAMED_AT.get(st)
                if off is not None and len(body) >= off + 4:
                    named.append((st, pl.key(struct.unpack_from('<I', body, off)[0])))
            # Any other subrecord that holds a traced item's id, searched
            # here so that only the kinds read below keep their data.
            mentions = []
            for t, raw in raws:
                if raw is None or any(target == t for _, target in named):
                    continue
                for st, b in ss:
                    if st not in (b'EDID', b'FULL', b'DESC') and st not in NAMED_AT and raw in b:
                        mentions.append((t, 'mentions ' + st.decode()))
                        break
            recs[k] = {'tag': tag, 'by': pl.name, 'deleted': bool(flags & DELETED),
                       'subs': ss if tag in KEEP else [], 'named': named, 'mentions': mentions, 'pl': pl,
                       'edid': next((zstring(b) for t, b in ss if t == b'EDID'), '')}

        def ref(p, size, flags, fid, pl=pl):
            body = pl.data(p, size, flags, b'REFR', fid)
            for st, b in subs(body):
                if st == b'NAME' and len(b) >= 4:
                    row = placed.setdefault(pl.key(struct.unpack_from('<I', b, 0)[0]), [0, 0])
                    if not flags & DELETED:
                        row[0] += 1
                        if flags & INITIALLY_DISABLED:
                            row[1] += 1
                    break
        pl.walk(record, ref)

    live = {k: r for k, r in recs.items() if not r['deleted']}
    kywd = {k: r['edid'] for k, r in live.items() if r['tag'] == b'KYWD'}

    def keywords(r):
        out = []
        for t, b in r['subs']:
            if t == b'KWDA':
                for z in range(0, len(b) - 3, 4):
                    out.append(kywd.get(r['pl'].key(struct.unpack_from('<I', b, z)[0]), '?'))
        return out

    def item_row(k):
        r = live.get(k)
        if r is None:
            return {'item': desc(k), 'type': None}
        value, food = None, None
        for t, b in r['subs']:
            if r['tag'] == b'ALCH' and t == b'ENIT' and len(b) >= 8:
                value = struct.unpack_from('<I', b, 0)[0]
                food = bool(struct.unpack_from('<I', b, 4)[0] & ALCH_FOOD)
            elif r['tag'] != b'ALCH' and t == b'DATA' and len(b) >= 4 and r['tag'] in ITEM_TYPES:
                value = struct.unpack_from('<I', b, 0)[0]
        row = {'item': desc(k), 'type': r['tag'].decode(), 'edid': r['edid'], 'value': value,
               'keywords': keywords(r)}
        if food is not None:
            row['food'] = food
        return row

    def lvl(k):
        r = live.get(k)
        if r is None or r['tag'] not in (b'LVLI', b'LVLN'):
            return None
        chance, flags, entries = 0, 0, []
        for t, b in r['subs']:
            if t == b'LVLD' and len(b) >= 1:
                chance = b[0]
            elif t == b'LVLF' and len(b) >= 1:
                flags = b[0]
            elif t == b'LVLO' and len(b) >= 12:
                level = struct.unpack_from('<H', b, 0)[0]
                entries.append((r['pl'].key(struct.unpack_from('<I', b, 4)[0]), struct.unpack_from('<H', b, 8)[0], level))
        return {'chanceNone': chance, 'flags': flags, 'entries': entries}

    # Who names what: by the known places first, then a byte search of every
    # other subrecord for the traced items only.
    namers = {}
    for k, r in live.items():
        for st, target in r['named']:
            namers.setdefault(target, []).append((k, st.decode()))
    for k, r in live.items():
        for t, how in r['mentions']:
            namers.setdefault(t, []).append((k, how))

    said = set()

    def chain_up(start):
        """Every record above an item, printed once however many traced items
        share it; returns what the chain ends at."""
        seen, todo, ends = set(), [start], set()
        while todo:
            k = todo.pop()
            if k in seen:
                continue
            seen.add(k)
            for by, how in namers.get(k, []):
                r = live[by]
                row = {'names': desc(k), 'by': desc(by), 'type': r['tag'].decode(), 'edid': r['edid'], 'how': how,
                       'plugin': r['by']}
                L = lvl(by)
                if L is not None:
                    row['chanceNone'] = L['chanceNone']
                    row['flags'] = L['flags']
                    row['count'] = [c for e, c, _ in L['entries'] if e == k]
                    todo.append(by)
                elif r['tag'] != b'COBJ':
                    ends.add(by)
                if (k, by, how) not in said:
                    said.add((k, by, how))
                    print(json.dumps(row))
        return ends

    for t in targets:
        print(json.dumps(item_row(t)))
        ends = chain_up(t)
        for base in sorted({t} | ends, key=desc):
            row = placed.get(base, [0, 0])
            print(json.dumps({'placed': desc(base), 'edid': live.get(base, {}).get('edid', ''),
                              'type': live[base]['tag'].decode() if base in live else None,
                              'refs': row[0], 'disabled': row[1]}))

    # The animals, by the hunt table's rule.
    races = {}
    for k, r in live.items():
        if r['tag'] == b'RACE':
            kw = set(keywords(r))
            races[k] = 'animal' if ANIMAL in kw else ('person' if PERSON in kw else 'other')

    def traits(k, depth=0):
        """The (race kind, death item) pairs an NPC_ or LVLN can be, through
        Use Traits, as the hunt table follows them: race and death item both
        sit on the Traits tab, so they travel together."""
        r = live.get(k)
        if r is None or depth > 10:
            return set()
        if r['tag'] == b'LVLN':
            out = set()
            for e, _, _ in (lvl(k) or {'entries': []})['entries']:
                out |= traits(e, depth + 1)
            return out
        if r['tag'] != b'NPC_':
            return set()
        tmpl, tplt, rnam, inam = 0, None, None, None
        for t, b in r['subs']:
            if t == b'ACBS' and len(b) >= 20:
                tmpl = struct.unpack_from('<H', b, 18)[0]
            elif t == b'TPLT' and len(b) >= 4:
                tplt = r['pl'].key(struct.unpack_from('<I', b, 0)[0])
            elif t == b'RNAM' and len(b) >= 4:
                rnam = r['pl'].key(struct.unpack_from('<I', b, 0)[0])
            elif t == b'INAM' and len(b) >= 4:
                inam = r['pl'].key(struct.unpack_from('<I', b, 0)[0])
        if tmpl & USE_TRAITS and tplt:
            return traits(tplt, depth + 1)
        return {(races.get(rnam, 'other'), inam)}

    death_by = {}  # death item list -> {'animal': n, 'person': n, 'other': n} NPC_ records
    for k, r in live.items():
        if r['tag'] != b'NPC_':
            continue
        for kind, inam in traits(k):
            if inam is None:
                continue
            c = death_by.setdefault(inam, {})
            c[kind] = c.get(kind, 0) + 1

    def tree(k, out, seen, depth=0):
        L = lvl(k)
        if L is None or k in seen or depth > 8:
            return
        seen.add(k)
        node = {'list': desc(k), 'edid': live[k]['edid'], 'chanceNone': L['chanceNone'], 'flags': L['flags'], 'entries': []}
        out.append(node)
        for e, count, level in L['entries']:
            sub = lvl(e)
            if sub is not None:
                node['entries'].append({'list': desc(e), 'edid': live[e]['edid'], 'count': count, 'level': level,
                                        'chanceNone': sub['chanceNone']})
                tree(e, out, seen, depth + 1)
            else:
                node['entries'].append(dict(item_row(e), count=count, level=level))

    chancy = set()
    animal_items = sorted([k for k, c in death_by.items() if c.get('animal')], key=desc)
    for k in animal_items:
        out = []
        tree(k, out, set())
        for node in out:
            if node['chanceNone'] and node['list'] != desc(k):
                chancy.add(node['list'])
        print(json.dumps({'deathItem': desc(k), 'edid': live.get(k, {}).get('edid', ''),
                          'animals': death_by[k].get('animal', 0), 'others': {x: n for x, n in death_by[k].items() if x != 'animal'},
                          'tree': out}))

    # Which roots reach each list with a chance in it: walk each root's tree.
    reached = {}
    roots = [(k, 'death item of %s' % kind) for k, c in death_by.items() for kind in c]
    roots += [(k, r['tag'].decode()) for k, r in live.items() if r['tag'] in (b'CONT', b'FLOR', b'TREE')]
    for root, kind in roots:
        if root in live and live[root]['tag'] in (b'LVLI',):
            starts = [root]
        else:
            starts = [t for _, t in live[root]['named'] if lvl(t) is not None] if root in live else []
        for s in starts:
            out = []
            tree(s, out, set())
            for node in out:
                if node['list'] in chancy:
                    reached.setdefault(node['list'], {}).setdefault(kind, set()).add(desc(root))
    for lst in sorted(chancy):
        k = next(x for x in live if desc(x) == lst)
        print(json.dumps({'sublist': lst, 'edid': live[k]['edid'], 'chanceNone': lvl(k)['chanceNone'],
                          'reachedBy': {kind: len(v) for kind, v in sorted(reached.get(lst, {}).items())}}))

    print('%d records read outside the cells, %d bases placed in them, %d death item lists named by animals, '
          '%d lists with a chance under them' % (len(live), len(placed), len(animal_items), len(chancy)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
