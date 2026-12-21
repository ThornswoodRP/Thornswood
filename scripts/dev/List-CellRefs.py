"""
List-CellRefs.py

Reads only. Says what stands in an interior cell over the load order, and
which base records of some kind it has, so a placement can be measured from
the plugins instead of typed from the game.

    python scripts/dev/List-CellRefs.py --data <Data> --cell 1380e:Skyrim.esm --cell 13810:Skyrim.esm
    python scripts/dev/List-CellRefs.py --data <Data> --bases "(?i)desk"
    python scripts/dev/List-CellRefs.py --data <Data> --near 1a26f:Skyrim.esm,29255,-1992,2500
    pwsh scripts/mods/Run-OnBox.ps1 scripts/dev/List-CellRefs.py --data '{data}' --cell 1380e:Skyrim.esm
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellRefs -Near 1a26f:Skyrim.esm,29255,-1992,2500'

WHY (#1387). Patrick, 22 October 2026, A: College study is taken at a study
desk in the College halls. Where a desk can stand in each hall, and which
desk mesh the game has, are in the plugins, not in this repository: this is
the measurement the desk's placement starts from. The load order is the one
the commit records, records/load-order.json, which the servers run (#5191),
and each plugin is found the way Build-StationSites.py finds it
(own_plugins.plugin_path: Thornswood's own plugins from game/content). It
was game/data/last-plugin.json's until #7483: that file is built content,
out of git since #5191, so on the box, where the gate's List-GameData runs
this from a commit, it was not there and the lister stopped on
FileNotFoundError.

What it prints, one JSON object a line:
  {"cell": ..., "ref": ..., "base": ..., "type": ..., "edid": ..., "model": ...,
   "bounds": [...], "pos": [...], "rot": [...], "scale": ..., "by": ...}
for every reference in each --cell, the winning record of each (a deleted or
disabled one says so), and
  {"baseRecord": ..., "type": ..., "edid": ..., "model": ..., "bounds": [...], "by": ...}
for every base record whose EDID matches --bases. Nothing is written.

--near <world>,<x>,<y>,<reach> (#7483) does the same for a spot outdoors:
every reference of that worldspace standing within <reach> units of x, y
(measured flat, z is printed), with what turns it on or off: "disabled" when
it starts disabled, and "parent" with the reference whose state it follows
(its enable parent, XESP), "opposite" when it is on while that one is off,
and the parent's own record. Each line also says "server": whether the game
server keeps that reference itself (a base type it takes, the list in the
fork's WorldState::AttachEspmRecord) and so skips it when it starts
disabled, or leaves it to the game on each machine. A fire that does not
burn for anybody is told apart this way, from the plugins and not from
memory: off from the start, waiting on a parent, or kept by the server.
<world> may be an interior cell's id instead (#9624), for a room a tester
names: --near 138ce:Skyrim.esm,0,0,9999 lists all of Morthal's inn. A
locked reference prints "lock" (its level and key) and an owned one
"owner" (#9508), so the chests a tester found shut can be named.
A plugin whose name has spaces is written with _ for each on the deploy
gate's line, which splits on spaces (#9547): --near
23cd0:Populated_Cities_Towns_Villages_Legendary.esp,0,0,9999 is the cellar
that plugin adds under Falkreath's inn.
A reference a later plugin deletes bare, with no base or place of its own,
keeps the ones the plugin before gave it, and "placedBy" names that plugin,
so a deleted fire is listed as deleted instead of missing.
"""
import argparse
import importlib.util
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

spec = importlib.util.spec_from_file_location('build_woodworking_benches', os.path.join(HERE, 'Build-WoodworkingBenches.py'))
wb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wb)

DELETED, DISABLED = 0x20, 0x800

# The base types the game server makes a reference of its own for (the
# fork's WorldState::AttachEspmRecord: NPC_, FURN, ACTI, DOOR, CONT, the
# items, and FLOR and TREE that give something). Every other reference is
# the game's own on each machine, and the server never sends it.
SERVER_TYPES = {'NPC_', 'FURN', 'ACTI', 'DOOR', 'CONT', 'FLOR', 'TREE', 'ALCH', 'AMMO', 'ARMO', 'BOOK',
                'INGR', 'KEYM', 'LIGH', 'MISC', 'SCRL', 'SLGM', 'WEAP'}
NEAR = re.compile(r'^([0-9a-fA-F]{1,8}:[^,]+),(-?[0-9]+(?:\.[0-9]+)?),(-?[0-9]+(?:\.[0-9]+)?),([0-9]+)$')


def key_of(desc, names=()):
    """(plugin, form id) of <hex id>:<plugin>. A plugin's name may carry
       spaces ("Populated Cities Towns Villages Legendary.esp"), and the deploy
       gate's line splits on them, so on the gate it is written with _ for
       each space: a name the load order lacks is read that way when the load
       order (names) has it so (#9547)."""
    fid, name = desc.split(':', 1)
    have = {n.lower() for n in names}
    if have and name.lower() not in have and name.replace('_', ' ').lower() in have:
        name = name.replace('_', ' ')
    return (name.lower(), int(fid, 16))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data')
    ap.add_argument('--cell', action='append', default=[], help='an interior cell, as <hex id>:<plugin>')
    ap.add_argument('--bases', default='', help='a regular expression over base records\' EDID')
    ap.add_argument('--near', default='', help='<world hex id>:<plugin>,<x>,<y>,<reach>: references outdoors near a spot')
    args = ap.parse_args()
    if not args.cell and not args.bases and not args.near:
        print('Name a --cell, --bases or --near.')
        return 2
    near = None
    if args.near:
        m = NEAR.match(args.near)
        if not m:
            print('STOP. --near is <world hex id>:<plugin>,<x>,<y>,<reach>, as 1a26f:Skyrim.esm,29255,-1992,2500')
            return 2
    lo = json.load(io.open(os.path.join(ROOT, 'records', 'load-order.json'), encoding='utf-8'))['loadOrder']
    if args.near:
        near = (key_of(m.group(1), lo), float(m.group(2)), float(m.group(3)), float(m.group(4)), m.group(1))
    order = [(own_plugins.plugin_path(args.data, n), n) for n in lo]
    missing = [n for p, n in order if not os.path.isfile(p)]
    if missing:
        print('STOP. %d plugin(s) of the load order are not there: %s' % (len(missing), ', '.join(missing[:6])))
        return 1
    plugins = [wb.Plugin(p, n) for p, n in order]
    world = wb.World(plugins)

    if near and near[0] not in world.worlds and near[0] not in world.cells:
        print('STOP. %s is not a worldspace or a cell in the load order' % near[4])
        return 1
    if near:
        list_near(plugins, world, near)

    cells = {key_of(c, lo): c for c in args.cell}
    for k, c in cells.items():
        if k not in world.cells:
            print('STOP. %s is not a cell in the load order' % c)
            return 1
    refs = {}
    for pl in plugins:
        def visit(tag, p, size, flags, fid, w, cell, pl=pl):
            if tag not in (b'REFR', b'ACHR') or cell not in cells:
                return
            k = pl.key(fid)
            base, pos, scale = None, None, 1.0
            for t, b in wb.subs(pl.body(p, size, flags)):
                if t == b'NAME':
                    base = pl.key(struct.unpack_from('<I', b)[0])
                elif t == b'DATA' and len(b) >= 24:
                    pos = struct.unpack_from('<6f', b)
                elif t == b'XSCL':
                    scale = struct.unpack_from('<f', b)[0]
            refs[k] = dict(cell=cells[cell], base=base, pos=pos, scale=scale, flags=flags, by=pl.name)
        pl.walk(visit, tops={b'CELL'})

    for k in sorted(refs, key=lambda x: (refs[x]['cell'], x)):
        r = refs[k]
        b = world.bases.get(r['base']) if r['base'] else None
        out = {'cell': r['cell'], 'ref': world.desc(k), 'base': world.desc(r['base']) if r['base'] else None,
               'type': b[0] if b else None, 'edid': b[1] if b else None, 'model': b[5] if b else None,
               'bounds': list(b[2]) if b and b[2] else None,
               'pos': [round(v, 1) for v in r['pos'][:3]] if r['pos'] else None,
               'rot': [round(v * 57.29578, 2) for v in r['pos'][3:]] if r['pos'] else None,
               'scale': round(r['scale'], 3), 'by': r['by']}
        if r['flags'] & DELETED:
            out['deleted'] = True
        if r['flags'] & DISABLED:
            out['disabled'] = True
        print(json.dumps(out))

    if args.bases:
        pat = re.compile(args.bases)
        for k in sorted(world.bases, key=lambda x: world.bases[x][1].lower()):
            b = world.bases[k]
            if pat.search(b[1]):
                print(json.dumps({'baseRecord': world.desc(k), 'type': b[0], 'edid': b[1], 'model': b[5],
                                  'bounds': list(b[2]) if b[2] else None, 'by': b[4]}))
    return 0


def ref_record(pl, p, size, flags):
    """NAME, DATA's position, XSCL, XESP (parent, opposite), XLOC (lock) and
    XOWN (owner) of one REFR or ACHR."""
    base, pos, scale, parent, opposite, lock, owner = None, None, 1.0, None, False, None, None
    for t, b in wb.subs(pl.body(p, size, flags)):
        if t == b'NAME':
            base = pl.key(struct.unpack_from('<I', b)[0])
        elif t == b'DATA' and len(b) >= 24:
            pos = struct.unpack_from('<6f', b)
        elif t == b'XSCL':
            scale = struct.unpack_from('<f', b)[0]
        elif t == b'XESP' and len(b) >= 8:
            parent = pl.key(struct.unpack_from('<I', b)[0])
            opposite = bool(struct.unpack_from('<I', b, 4)[0] & 1)
        elif t == b'XLOC' and len(b) >= 8:
            # The lock's level (0 novice to 255 needs a key) and its key.
            key = struct.unpack_from('<I', b, 4)[0]
            lock = dict(level=b[0], key=pl.key(key) if key else None)
        elif t == b'XOWN' and len(b) >= 4:
            owner = pl.key(struct.unpack_from('<I', b)[0])
    return dict(base=base, pos=pos, scale=scale, flags=flags, parent=parent, opposite=opposite,
                lock=lock, owner=owner, by=pl.name)


def walk_refs(plugins, keep):
    """The winning record of every reference keep(key, world, record) takes, last plugin wins."""
    refs = {}
    for pl in plugins:
        def visit(tag, p, size, flags, fid, w, cell, pl=pl):
            if tag not in (b'REFR', b'ACHR'):
                return
            k = pl.key(fid)
            r = ref_record(pl, p, size, flags)
            r['world'] = w
            r['cell'] = cell
            # A plugin that deletes a reference may write it bare, with no
            # NAME and no DATA. It is still that reference, where the plugin
            # before put it, so it keeps that base and place and is listed
            # (deleted) instead of falling out of reach (#7483).
            if k in refs:
                for f in ('base', 'pos'):
                    if r[f] is None and refs[k][f] is not None:
                        r[f] = refs[k][f]
                        r['placedBy'] = refs[k].get('placedBy') or refs[k]['by']
            if k in refs or keep(k, w, r):
                refs[k] = r
        pl.walk(visit, tops={b'WRLD', b'CELL'})
    return refs


def describe(world, k, r):
    b = world.bases.get(r['base']) if r['base'] else None
    out = {'ref': world.desc(k), 'base': world.desc(r['base']) if r['base'] else None,
           'type': b[0] if b else None, 'edid': b[1] if b else None, 'model': b[5] if b else None,
           'pos': [round(v, 1) for v in r['pos'][:3]] if r['pos'] else None, 'by': r['by']}
    if b:
        out['server'] = 'kept by the server' if b[0] in SERVER_TYPES else "the game's own"
    if r['flags'] & DELETED:
        out['deleted'] = True
    if r['flags'] & DISABLED:
        out['disabled'] = True
    if r.get('placedBy'):
        out['placedBy'] = r['placedBy']
    # A locked reference says how hard its lock is and which key opens it,
    # and an owned one whose it is (#9508: chests a tester found locked).
    if r.get('lock'):
        out['lock'] = {'level': r['lock']['level'],
                       'key': world.desc(r['lock']['key']) if r['lock']['key'] else None}
    if r.get('owner'):
        out['owner'] = world.desc(r['owner'])
    return out


def list_near(plugins, world, near):
    wk, x, y, reach, _ = near
    # An interior cell is named the way a worldspace is (#9624): the gate's
    # -Near takes one id, and a tester's report names a room as often as a
    # spot outdoors. Its references are matched by their cell.
    inside = wk not in world.worlds

    def close(k, w, r):
        if (r.get('cell') if inside else w) != wk or not r['pos']:
            return False
        return (r['pos'][0] - x) ** 2 + (r['pos'][1] - y) ** 2 <= reach * reach

    refs = walk_refs(plugins, close)
    refs = {k: r for k, r in refs.items() if close(k, r['world'], r)}
    parents = {r['parent'] for r in refs.values() if r['parent']} - set(refs)
    found = walk_refs(plugins, lambda k, w, r: k in parents) if parents else {}
    order = sorted(refs, key=lambda k: (refs[k]['pos'][0] - x) ** 2 + (refs[k]['pos'][1] - y) ** 2)
    for k in order:
        r = refs[k]
        out = describe(world, k, r)
        out['away'] = round(((r['pos'][0] - x) ** 2 + (r['pos'][1] - y) ** 2) ** 0.5)
        if r['parent']:
            out['parent'] = world.desc(r['parent'])
            if r['opposite']:
                out['opposite'] = True
            pr = refs.get(r['parent']) or found.get(r['parent'])
            out['parentRecord'] = describe(world, r['parent'], pr) if pr else 'not in the load order'
        print(json.dumps(out))
    print('%d reference(s) within %d of %s,%s in %s' % (len(refs), reach, x, y, near[4]))


if __name__ == '__main__':
    sys.exit(main())
