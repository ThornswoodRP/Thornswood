"""The furniture (#2679, the full list #9255). game/data/furniture.json is
staff data: each row is a piece a holder sets down in a building they may
arrange. Here each row is the MISC that carries it in a pack and the recipe
that makes it, at the bench of the category's maker: the woodworking bench, the
loom or the forge. What stands in the room is the game's own record, read out
of Skyrim's own files, so no mesh is copied.

A container is the one piece that needs a record of its own to stand as. The
game's own chests hold loot and fill up again, and a piece must do neither, so
each is a copy of the game's with nothing in it and no respawn flag. A row
whose "own" is true stands as that record, "base"; "like" is the one copied.

A row is written only while its type is on in limits.types. The item is the
charcoal stick in a pack, as every crafted MISC of this plugin is: the piece is
what stands. Its two keywords are the crafting menu's header and group
(game/ours/Data/SKSE/Plugins/CraftingCategories/Thornswood-Content.json)."""
import json
import os
import struct

import content_ids

CATALOG = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(content_ids.__file__)), '..', '..',
                                        'game', 'data', 'furniture.json'))
PREFIX = 'ThornswoodFurniture'
MASTERS = ('skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm')


def stop(row, why):
    raise SystemExit('STOP. furniture row %s: %s. Nothing was written.' % (row.get('key'), why))


def recipe_edid(edid):
    return edid.replace(PREFIX, 'ThornswoodRecipeFurniture', 1)


def category_edid(category):
    """The editor id of a category's keyword: Tables and desks is TablesAndDesks."""
    return 'ThornswoodCategory' + ''.join(w[:1].upper() + w[1:] for w in category.split())


def catalog(path=CATALOG):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def inputs_of(doc, row):
    """What a row's recipe takes: its own list, or its category's for its size."""
    if row.get('inputs'):
        return row['inputs']
    inputs = doc['categories'][row['category']]['inputs']
    return inputs if isinstance(inputs, list) else inputs[row['size']]


def rows(c, doc):
    """The catalog's rows whose type is on, each checked: its ids its editor
    ids' own, its category and bench known, its inputs the masters' records."""
    benches = {'woodworking': c.WOODWORKING_KEYWORD, 'loom': c.LOOM_KEYWORD, 'forge': c.FORGE_KEYWORD}
    types = (doc.get('limits') or {}).get('types') or {}
    out = []
    for row in doc.get('pieces') or []:
        if not types.get(row.get('type')):
            continue
        edid = row['edid']
        if not edid.startswith(PREFIX):
            stop(row, '%s does not start with %s' % (edid, PREFIX))
        named = [(row['item'], edid), (row['recipe'], recipe_edid(edid))]
        if row.get('own'):
            named.append((row['base'].partition(':')[0], placed_edid(row)))
        for given, name in named:
            if 0x5000000 | int(given, 16) != c.own_id(name):
                stop(row, '%s has %s and its own is %x' % (name, given, c.own_id(name) & 0xFFFFFF))
        category = doc['categories'].get(row['category'])
        if not category or category['bench'] not in benches:
            stop(row, 'its category %r is not one with a bench' % row['category'])
        inputs = []
        for desc, count in inputs_of(doc, row):
            local, _, master = desc.partition(':')
            if master.lower() not in MASTERS or int(count) < 1:
                stop(row, 'it takes %s x%s; an input is a record of the game\'s own files, one or more' % (desc, count))
            inputs.append((MASTERS.index(master.lower()) << 24 | int(local, 16), int(count)))
        out.append((row, inputs, benches[category['bench']]))
    return out


def containers(doc):
    """The rows whose container stands as a record of ours."""
    types = (doc.get('limits') or {}).get('types') or {}
    return [row for row in doc.get('pieces') or [] if row.get('own') and types.get(row['type'])]


def placed_edid(row):
    return row['edid'] + 'Placed'


MASTER_RECORDS = tuple(placed_edid(row) for row in containers(catalog()))
# What a container of ours keeps of the game's: its size, its look and the
# sounds of its lid. Not its loot (COCT, CNTO), its script (VMAD) or the
# respawn flag in its DATA.
LOOK = (b'MODL', b'MODT')
SOUNDS = (b'SNAM', b'QNAM')


def master_records(c, masters_dir, plugin_masters):
    """Each container a piece stands as: the game's own, empty, never refilled."""
    want = {}
    for row in containers(catalog()):
        if row['type'] != 'CONT':
            stop(row, 'only a container stands as a record of ours')
        obj, _, plugin = row['like'].partition(':')
        want.setdefault((plugin.lower(), int(obj, 16)), []).append(row)
    names = [m.lower() for m in plugin_masters]
    last = c.last_plugin_module()
    out = {}
    for i, m in enumerate(plugin_masters):
        src = last.Plugin(os.path.join(masters_dir, m), m, i)
        for e in src.walk({b'CONT'}):
            for row in want.get(src.gid(e.fid), ()):
                fields = dict(last.subrecords(src.data(e)))
                if b'MODS' in fields or b'MODL' not in fields:
                    raise ValueError('%s wears no model of its own' % row['like'])
                sounds = []
                for t in SOUNDS:
                    if t in fields:
                        master, obj = src.gid(struct.unpack('<I', fields[t])[0])
                        sounds.append((t, struct.pack('<I', names.index(master) << 24 | obj)))
                pairs = ([(b'EDID', c.zstr(placed_edid(row))), (b'OBND', fields[b'OBND']), (b'FULL', c.zstr(row['name']))] +
                         [(t, fields[t]) for t in LOOK if t in fields] +
                         [(b'DATA', struct.pack('<Bf', 0, 0.0))] + sounds)
                out[row['key']] = c.own_record(b'CONT', c.own_id(placed_edid(row)), pairs)
    missing = [row['like'] for rows_ in want.values() for row in rows_ if row['key'] not in out]
    if missing:
        raise ValueError('the masters have no container %s' % ', '.join(sorted(missing)))
    return [out[row['key']] for row in containers(catalog())]


def records(c):
    doc = catalog()
    made = rows(c, doc)
    out = [c.kywd(c.own_id(edid), edid)
           for edid in ['ThornswoodCategoryFurniture'] + [category_edid(name) for name in doc['categories']]]
    header = c.own_id('ThornswoodCategoryFurniture')
    for row, inputs, bench in made:
        edid = row['edid']
        out.append(c.misc(c.own_id(edid), edid, row['name'], c.CHARCOAL_MODEL, c.CHARCOAL_BOUNDS,
                          int(row['value']), float(row['weight']),
                          (header, c.own_id(category_edid(row['category'])))))
        out.append(c.cobj(c.own_id(recipe_edid(edid)), recipe_edid(edid), inputs, c.own_id(edid), bench))
    return out
