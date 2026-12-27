"""
List-CellRefs.py

Reads only. Says what stands in an interior cell over the load order, and
which base records of some kind it has, so a placement can be measured from
the plugins instead of typed from the game.

    python scripts/dev/List-CellRefs.py --data <Data> --cell 1380e:Skyrim.esm --cell 13810:Skyrim.esm
    python scripts/dev/List-CellRefs.py --data <Data> --bases "(?i)desk"
    python scripts/dev/List-CellRefs.py --data <Data> --near 1a26f:Skyrim.esm,29255,-1992,2500
    python scripts/dev/List-CellRefs.py --data <Data> --beside CommonWritingChair*,200
    pwsh scripts/mods/Run-OnBox.ps1 scripts/dev/List-CellRefs.py --data '{data}' --cell 1380e:Skyrim.esm
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellRefs -Near 1a26f:Skyrim.esm,29255,-1992,2500'
    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister CellRefs -Beside CommonWritingChair*,200'

WHY (#1387). Patrick, 22 October 2026, A: College study is taken at a study
desk in the College halls. Where a desk can stand in each hall, and which
desk mesh the game has, are in the plugins, not in this repository: this is
the measurement the desk's placement starts from. The load order is the one
--plugins lists, which is the server's own when the gate's List-GameData runs
this: a server runs the order of its last release, and main's record can
already be another (#9912). Without --plugins it is the one the commit
records, records/load-order.json (#5191). Each plugin is found the way
Build-StationSites.py finds it (own_plugins.plugin_path: Thornswood's own
plugins from game/content). The order was game/data/last-plugin.json's until
#7483: that file is built content, out of git since #5191, so on the box, where the gate's List-GameData runs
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
and the parent's own record. A reference more than one plugin carries
prints "copies" (#9524): each plugin's own copy in load order, with where it
puts it and whether it deletes it, starts it off or gives it a parent, so
which plugin moved a thing or switched it is read from the plugins. A door
prints "teleport" (#9523): the door it leads to, the spot it puts you on
and the way you face there, in degrees. Each line also says "server": whether the game
server keeps that reference itself (a base type it takes, the list in the
fork's WorldState::AttachEspmRecord) and so skips it when it starts
disabled, or leaves it to the game on each machine. A fire that does not
burn for anybody is told apart this way, from the plugins and not from
memory: off from the start, waiting on a parent, or kept by the server.
<world> may be an interior cell's id instead (#9624), for a room a tester
names: --near 138ce:Skyrim.esm,0,0,9999 lists all of Morthal's inn. A
locked reference prints "lock" (its level and key) and an owned one
"owner" (#9508), so the chests a tester found shut can be named.
What works a reference is printed too (#9928), so a way through a dungeon
can be followed from the records: "activatedBy", the references whose
activation activates it, each with its delay in seconds; "links", the
references it is linked to, each with its keyword or null; and "scripts",
the scripts put on this placement with the values given there. The scripts
of its base are the Records lister's.
A plugin whose name has spaces is written with _ for each on the deploy
gate's line, which splits on spaces (#9547): --near
23cd0:Populated_Cities_Towns_Villages_Legendary.esp,0,0,9999 is the cellar
that plugin adds under Falkreath's inn.
A reference a later plugin deletes bare, with no base or place of its own,
keeps the ones the plugin before gave it, and "placedBy" names that plugin,
so a deleted fire is listed as deleted instead of missing.

--beside <edid pattern>,<reach> (#4672) asks how Skyrim itself stands one
thing beside another: every placed reference, indoors or out, whose base's
EDID matches the pattern (* for any run of letters, digits or _), and every
reference standing within <reach> units of it in the same cell, or the same
worldspace outdoors. Each neighbour's line also gives "inFrame": where it
stands in the matched reference's own frame (x right, y the way it faces, z
up) and its turn from it in degrees, so a placement copies Skyrim's own
spacing instead of a guess. The Mage's writing desk is a writing chair at a
desk, and how far Skyrim sets its writing chairs from their desks is
measured here.
"""
import argparse
import importlib.util
import io
import json
import math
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
BESIDE = re.compile(r'^([A-Za-z0-9_*]{1,64}),([0-9]{1,5})$')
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
    ap.add_argument('--plugins', default='', help="the game's plugin list (plugins.txt); the order the commit records without it")
    ap.add_argument('--cell', action='append', default=[], help='an interior cell, as <hex id>:<plugin>')
    ap.add_argument('--bases', default='', help='a regular expression over base records\' EDID')
    ap.add_argument('--near', default='', help='<world hex id>:<plugin>,<x>,<y>,<reach>: references outdoors near a spot')
    ap.add_argument('--beside', default='', help='<edid pattern>,<reach>: what stands beside each placed reference of those bases')
    args = ap.parse_args()
    if not args.cell and not args.bases and not args.near and not args.beside:
        print('Name a --cell, --bases, --near or --beside.')
        return 2
    beside = None
    if args.beside:
        m = BESIDE.match(args.beside)
        if not m:
            print('STOP. --beside is <edid pattern>,<reach>, as CommonWritingChair*,200')
            return 2
        beside = (re.compile('^' + re.escape(m.group(1)).replace('\\*', '[A-Za-z0-9_]*') + '$', re.I),
                  float(m.group(2)), m.group(1))
    near = None
    if args.near:
        m = NEAR.match(args.near)
        if not m:
            print('STOP. --near is <world hex id>:<plugin>,<x>,<y>,<reach>, as 1a26f:Skyrim.esm,29255,-1992,2500')
            return 2
    if args.plugins:
        lo = own_plugins.load_order(args.plugins)
    else:
        with io.open(os.path.join(ROOT, 'records', 'load-order.json'), encoding='utf-8') as fh:
            lo = json.load(fh)['loadOrder']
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
    if beside:
        list_beside(plugins, world, beside)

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


def placed_scripts(pl, b):
    """[(script, [(property, value)])] of a placed reference's VMAD, which has
    no fragments after its scripts. An object's value is its key; the rest
    are the values themselves. A property type or an end that is not the
    game's layout stops the lister, so a misread is never printed."""
    version, form, count = struct.unpack_from('<hhH', b, 0)
    at = [6]

    def take(fmt):
        out = struct.unpack_from('<' + fmt, b, at[0])
        at[0] += struct.calcsize('<' + fmt)
        return out if len(out) > 1 else out[0]

    def text():
        n = take('H')
        at[0] += n
        return b[at[0] - n:at[0]].decode('latin-1')

    def thing():
        fid = take('HhI')[2] if form == 2 else take('IhH')[0]
        return pl.key(fid) if fid else None

    kinds = {1: thing, 2: text, 3: lambda: take('i'), 4: lambda: round(take('f'), 4), 5: lambda: bool(take('B'))}
    scripts = []
    for _ in range(count):
        name = text()
        if version >= 4:
            take('B')
        values = []
        for _ in range(take('H')):
            prop, kind = text(), take('B')
            if version >= 4:
                take('B')
            if kind % 10 not in kinds or kind > 15:
                raise ValueError('%s has a property of type %d on a placed reference' % (name, kind))
            read = kinds[kind % 10]
            values.append((prop, [read() for _ in range(take('I'))] if kind > 10 else read()))
        scripts.append((name, values))
    if at[0] != len(b):
        raise ValueError('a placed reference\'s scripts read to %d of %d bytes' % (at[0], len(b)))
    return scripts


def ref_record(pl, p, size, flags):
    """NAME, DATA's position, XSCL, XESP (parent, opposite), XLOC (lock),
    XOWN (owner), XAPR (what activates it), XLKR (links) and VMAD (scripts)
    of one REFR or ACHR."""
    base, pos, scale, parent, opposite, lock, owner = None, None, 1.0, None, False, None, None
    activated_by, links, vmad, teleport = [], [], None, None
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
        elif t == b'XAPR' and len(b) >= 8:
            activated_by.append((pl.key(struct.unpack_from('<I', b)[0]), round(struct.unpack_from('<f', b, 4)[0], 3)))
        elif t == b'XLKR' and len(b) >= 4:
            # A keyword then the reference, or the reference alone.
            ids = struct.unpack_from('<%dI' % (len(b) // 4), b)
            links.append((pl.key(ids[0]) if len(ids) > 1 and ids[0] else None, pl.key(ids[min(1, len(ids) - 1)])))
        elif t == b'XTEL' and len(b) >= 28:
            # A door's teleport: the door it leads to and the spot it puts
            # you on, x y z then the turn in radians (#9523).
            to = struct.unpack_from('<6f', b, 4)
            teleport = (pl.key(struct.unpack_from('<I', b)[0]), to)
        elif t == b'VMAD':
            vmad = b
    return dict(base=base, pos=pos, scale=scale, flags=flags, parent=parent, opposite=opposite,
                lock=lock, owner=owner, activated_by=activated_by, links=links, teleport=teleport,
                scripts=lambda: placed_scripts(pl, vmad) if vmad else [], by=pl.name)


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


def copies_of(plugins, keys):
    """Every plugin's own copy of each reference in keys, in load order: where
    it puts it, and whether it deletes it, starts it off or ties it to a
    parent (#9524). The winning record says only where the last plugin left
    a reference; a fire that floats where a mod took its stand away is read
    from the copies before it, which say which plugin moved or switched it."""
    copies = {k: [] for k in keys}
    for pl in plugins:
        def visit(tag, p, size, flags, fid, w, cell, pl=pl):
            if tag not in (b'REFR', b'ACHR'):
                return
            k = pl.key(fid)
            if k not in copies:
                return
            r = ref_record(pl, p, size, flags)
            c = {'by': pl.name, 'pos': [round(v, 1) for v in r['pos'][:3]] if r['pos'] else None}
            if r['teleport']:
                c['teleport'] = {'door': r['teleport'][0], 'to': [round(v, 1) for v in r['teleport'][1][:3]]}
            if flags & DELETED:
                c['deleted'] = True
            if flags & DISABLED:
                c['disabled'] = True
            if r['parent']:
                c['parent'] = r['parent']
                if r['opposite']:
                    c['opposite'] = True
            copies[k].append(c)
        pl.walk(visit, tops={b'WRLD', b'CELL'})
    return copies


def named(world, c):
    """A copy as printed: the references it names written as ids."""
    c = dict(c)
    if c.get('parent'):
        c['parent'] = world.desc(c['parent'])
    if c.get('teleport'):
        c['teleport'] = dict(c['teleport'], door=world.desc(c['teleport']['door']))
    return c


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
    # Where a door leads (#9523: a door that puts you in the low-detail world).
    if r.get('teleport'):
        door, to = r['teleport']
        out['teleport'] = {'door': world.desc(door), 'to': [round(v, 1) for v in to[:3]],
                           'turn': round(math.degrees(to[5]), 1)}
    # What works it (#9928).
    if r.get('activated_by'):
        out['activatedBy'] = [{'ref': world.desc(k), 'after': delay} for k, delay in r['activated_by']]
    if r.get('links'):
        out['links'] = [{'keyword': world.desc(kw) if kw else None, 'ref': world.desc(k)} for kw, k in r['links']]
    # Read here and not for every reference of the load order, when only a few
    # are printed.
    scripts = r['scripts']() if r.get('scripts') else []
    if scripts:
        def said(v):
            return [said(x) for x in v] if isinstance(v, list) else world.desc(v) if isinstance(v, tuple) else v
        out['scripts'] = {name: {prop: said(v) for prop, v in values} for name, values in scripts}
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
    copies = copies_of(plugins, set(refs))
    for k in order:
        r = refs[k]
        out = describe(world, k, r)
        out['away'] = round(((r['pos'][0] - x) ** 2 + (r['pos'][1] - y) ** 2) ** 0.5)
        # More than one plugin carries it: each copy, so what moved it or
        # switched it is read and not guessed.
        if len(copies[k]) > 1:
            out['copies'] = [named(world, c) for c in copies[k]]
        if r['parent']:
            out['parent'] = world.desc(r['parent'])
            if r['opposite']:
                out['opposite'] = True
            pr = refs.get(r['parent']) or found.get(r['parent'])
            out['parentRecord'] = describe(world, r['parent'], pr) if pr else 'not in the load order'
        print(json.dumps(out))
    print('%d reference(s) within %d of %s,%s in %s' % (len(refs), reach, x, y, near[4]))


def in_frame(centre, pos):
    """Where pos stands in the frame of a reference at centre: x right, y the
    way it faces, z up, and its turn from it in degrees. The game turns a
    reference by its z angle clockwise seen from above, the way
    Build-StationSites.py reads a placed thing's outline."""
    a = centre[5]
    dx, dy = pos[0] - centre[0], pos[1] - centre[1]
    c, s = math.cos(a), math.sin(a)
    turn = math.degrees(pos[5] - a) % 360.0
    return [round(dx * c - dy * s, 1), round(dx * s + dy * c, 1), round(pos[2] - centre[2], 1),
            round(turn if turn < 180.0 else turn - 360.0, 1)]


def list_beside(plugins, world, beside):
    pat, reach, said = beside
    bases = {k for k, b in world.bases.items() if pat.match(b[1])}
    refs = walk_refs(plugins, lambda k, w, r: True)
    centres = sorted((k for k, r in refs.items()
                      if r['base'] in bases and r['pos'] and not r['flags'] & DELETED), key=world.desc)
    for ck in centres:
        cr = refs[ck]
        interior = not cr['world']
        out = describe(world, ck, cr)
        out['rot'] = [round(math.degrees(v), 1) for v in cr['pos'][3:]]
        out['where'] = world.desc(cr['cell']) if interior and cr['cell'] else (world.desc(cr['world']) if cr['world'] else None)
        print(json.dumps({'beside': out}))
        near = []
        for k, r in refs.items():
            if k == ck or not r['pos'] or r['flags'] & DELETED:
                continue
            if interior and r['cell'] != cr['cell']:
                continue
            if not interior and r['world'] != cr['world']:
                continue
            d = math.hypot(r['pos'][0] - cr['pos'][0], r['pos'][1] - cr['pos'][1])
            if d <= reach:
                near.append((d, k, r))
        for d, k, r in sorted(near, key=lambda t: t[0]):
            b = world.bases.get(r['base']) if r['base'] else None
            line = describe(world, k, r)
            line['bounds'] = list(b[2]) if b and b[2] else None
            line['away'] = round(d)
            line['inFrame'] = in_frame(cr['pos'], r['pos'])
            print(json.dumps(line))
    print('%d placed reference(s) of %s, with what stands within %d of each' % (len(centres), said, reach))


if __name__ == '__main__':
    sys.exit(main())
