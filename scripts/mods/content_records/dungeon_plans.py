"""The old plans of the hard dungeons and what they make. Patrick, 27 December
2026, A on q-dun-crafter-plans: one tier 4 end chest in five and every tier 5
one holds a plan, and a crafter of the right trade uses it up to make its
piece once.

game/data/dungeon-plans.json lists the pieces. Each one is three records:

  the plan    a MISC, the rolled note a person carries, sells or gives away
  the piece   the game's own piece copied whole, with our name, weight, worth
              and strength, so the game's own stays as it was (cut-items.json
              holds it out of the world)
  the recipe  a COBJ that takes the plan as one of its inputs, so the craft
              that makes the piece is what uses the plan up, and that the bench
              lists only for somebody who carries the plan (GetItemCount)

The pieces are copied out of the game's own files, which are only on the box,
so MASTER_RECORDS names them for the checks that have no game."""
import json
import os
import struct

import content_ids

TABLE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(content_ids.__file__)), '..', '..',
                                      'game', 'data', 'dungeon-plans.json'))
MASTERS = ('skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm')
PLAN_BOUNDS = (-7, -10, 0, 7, 10, 1)
ARMOR_MATERIAL_HIDE = 0x0006BBDD  # Skyrim's ArmorMaterialHide, which the warmth table reads as fur

# What a copied piece's fields hold: one form id, a list of them, or nothing
# but numbers and paths. A field that is in none of them stops the tool, since
# a form id in it would keep the master's numbering. A script (VMAD) and the
# game's own description (DESC) are left out: the server runs no Papyrus, and
# the description tells what the script did.
ONE = {b'ARMO': (b'YNAM', b'ZNAM', b'ETYP', b'BIDS', b'BAMT', b'RNAM', b'MODL'),
       b'WEAP': (b'YNAM', b'ZNAM', b'ETYP', b'BIDS', b'BAMT', b'INAM', b'WNAM', b'SNAM', b'XNAM', b'NAM7',
                 b'TNAM', b'UNAM', b'NAM9', b'NAM8')}
PLAIN = {b'ARMO': (b'OBND', b'MOD2', b'MO2T', b'MOD4', b'MO4T', b'BOD2', b'DNAM'),
         b'WEAP': (b'OBND', b'MODL', b'MODT', b'DNAM', b'CRDT', b'VNAM')}
LEFT_OUT = (b'VMAD',)


def table(path=TABLE):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def plan_edid(row):
    return 'ThornswoodPlan' + row['key']


def piece_edid(row):
    return 'ThornswoodPlanned' + row['key']


def recipe_edid(row):
    return 'ThornswoodRecipePlanned' + row['key']


MASTER_RECORDS = tuple(piece_edid(row) for row in table()['pieces'])


def stop(row, why):
    raise ValueError('the plan %s: %s' % (row.get('key'), why))


def input_id(row, desc):
    local, _, master = desc.partition(':')
    if master.lower() not in MASTERS:
        stop(row, 'it takes %s, and an input is a record of the game\'s own files' % desc)
    return MASTERS.index(master.lower()) << 24 | int(local, 16)


def carries(item):
    """The condition that is true for somebody with one of item: NEVER_TRUE's
    layout, GetItemCount of the item on the person at the bench, 1 or more
    (3 is '>=')."""
    return struct.pack('<B3sfHHIIIIi', 3 << 5, b'\x00\x00\x00', 1.0, 47, 0, item, 0, 0, 0, -1)


def records(c):
    """The plans and the recipes."""
    benches = {'forge': c.FORGE_KEYWORD, 'woodworking': c.WOODWORKING_KEYWORD, 'loom': c.LOOM_KEYWORD}
    out = []
    for row in table()['pieces']:
        for given, edid in ((row['plan'], plan_edid(row)), (row['piece'], piece_edid(row)),
                            (row['recipe'], recipe_edid(row))):
            if 0x5000000 | int(given.partition(':')[0], 16) != c.own_id(edid):
                stop(row, '%s has %s and its own is %x' % (edid, given, c.own_id(edid) & 0xFFFFFF))
        if row['bench'] not in benches:
            stop(row, 'its bench %r is not one of %s' % (row['bench'], ', '.join(sorted(benches))))
        plan, piece = c.own_id(plan_edid(row)), c.own_id(piece_edid(row))
        out.append(c.misc(plan, plan_edid(row), 'Old Plan: ' + row['name'], c.NOTE_MODEL, PLAN_BOUNDS, 0, 0.0))
        out.append(c.cobj(c.own_id(recipe_edid(row)), recipe_edid(row),
                          [(plan, 1)] + [(input_id(row, desc), int(count)) for desc, count in row['inputs']],
                          piece, benches[row['bench']], conditions=(carries(plan),)))
    return out


def copied(c, tag, pairs, number, row, what):
    """The fields of the piece a row is like (pairs), made the row's own:
    number(form id) says a master's form id in this plugin's numbering."""
    have = dict(pairs)
    if have.get(b'EDID') != c.zstr(row['likeEdid']):
        stop(row, '%s is %r, not %s' % (what, have.get(b'EDID'), row['likeEdid']))
    out = []
    for t, b in pairs:
        if t in LEFT_OUT:
            continue
        if t == b'EDID':
            b = c.zstr(piece_edid(row))
        elif t == b'FULL':
            b = c.zstr(row['name'])
        elif t == b'DESC':
            b = c.zstr('')
        elif t == b'KSIZ':
            continue
        elif t == b'KWDA':
            words = [number(v) for v in struct.unpack('<%dI' % (len(b) // 4), b)]
            if row.get('warm'):
                words.append(ARMOR_MATERIAL_HIDE)
            out.append((b'KSIZ', struct.pack('<I', len(words))))
            b = struct.pack('<%dI' % len(words), *words)
        elif t == b'DATA':
            if tag == b'WEAP':
                b = struct.pack('<IfH', int(row['value']), float(row['weight']), int(row['power']))
            else:
                b = struct.pack('<If', int(row['value']), float(row['weight']))
        elif t == b'DNAM' and tag == b'ARMO':
            b = struct.pack('<I', int(row['power']) * 100)
        elif t in ONE[tag]:
            b = struct.pack('<I', number(struct.unpack('<I', b)[0]))
        elif t == b'CRDT' and (len(b) != 24 or struct.unpack_from('<I', b, 16)[0]):
            stop(row, '%s has a critical hit this does not know how to copy' % what)
        elif t not in PLAIN[tag]:
            stop(row, '%s carries %s, which this does not know how to copy' % (what, t.decode('latin1')))
        out.append((t, b))
    return out


def master_records(c, masters_dir, plugin_masters):
    """The pieces, each a copy of the game's own that its row is like."""
    last = c.last_plugin_module()
    names = [m.lower() for m in plugin_masters]
    want = {}
    for row in table()['pieces']:
        obj, _, master = row['like'].partition(':')
        want[(master.lower(), int(obj, 16))] = row
    made = {}
    for i, m in enumerate(plugin_masters):
        if not any(master == m.lower() for master, _ in want):
            continue
        src = last.Plugin(os.path.join(masters_dir, m), m, i)

        def number(fid, src=src):
            if not fid:
                return 0
            master, obj = src.gid(fid)
            return names.index(master) << 24 | obj

        for e in src.walk({b'ARMO', b'WEAP'}):
            gid = src.gid(e.fid)
            row = want.get(gid)
            # The file a piece belongs to, not another that changes it.
            if row is None or gid[0] != m.lower():
                continue
            what = '%s %s %s' % (m, e.tag.decode(), row['like'])
            pairs = copied(c, e.tag, list(last.subrecords(src.data(e))), number, row, what)
            made[row['key']] = c.own_record(e.tag, c.own_id(piece_edid(row)), pairs)
    missing = [row['like'] for row in want.values() if row['key'] not in made]
    if missing:
        raise ValueError('the masters have no %s' % ', '.join(sorted(missing)))
    return [made[row['key']] for row in table()['pieces']]
