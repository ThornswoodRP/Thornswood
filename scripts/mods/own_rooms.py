#!/usr/bin/env python3
"""Rooms of Thornswood's own, made from Skyrim's (#10494).

The Cleansing of Falkreath needs a Hall of the Dead and Catacombs under
Falkreath's temple, and Skyrim gave the town one building with neither. A room
of game/data/own-rooms.json is a copy of a room of Skyrim's, made by the
copier of the dungeon tiers (dungeon_copies.py): its walls, its light, its
containers and its navmesh, with every id its own, so somebody in the copy is
nowhere near somebody in the original.

What a copy leaves behind: whoever stands in the original (the server stands a
room's people itself), every owner, so nothing in it is anybody's, the
original's place in Skyrim's list of locations, which would call it Whiterun's
or Solitude's, what leave names, and what the last plugin keeps off the floor
(dungeon_copies.kept_off).

DOORS. Every load door of a copied room leads where the table says, to a door
of another room here or to a door of ways, and none is left leading into the
original's city. Whoever comes through to a copied door stands where whoever
comes through to the original stands. A door of ways stands in a place Skyrim
already has, in its room, or for one outdoors in the persistent cell of its
worldspace, where the game's own files keep every load door outdoors.

FORM IDS. A room's ids start at its first and are numbered as a tier copy's
are, 0x4000 to a room. The slots count down from 0x5FC000, just under the ids
worked out from names (content_ids.py), and the tier copies count up from
0x200000; check() stops when the two would meet. claims() gives them to
Add-ContentRecords.py's claimed_ids(). A way's door has the id its key works
out to.

WHAT STOPS IT. A key two things share, a door that leads nowhere or to one
that does not lead back, a room whose load doors are not the ones doors names,
a thing left out that another one names, and a slot that is another's.
"""
import json
import math
import os
import struct

import content_ids

TABLE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                      'game', 'data', 'own-rooms.json'))
STEP = 0x4000
PERSISTENT = 0x400
# What a copied thing keeps none of: its owner and their rank, the list of
# places it is in and what it is to that place, and a merchant's mark.
LEFT_BEHIND = (b'XOWN', b'XRNK', b'XLCN', b'XLRT')
# The same of the room: its owner, its zone of levels and its place.
ROOM_LEFT_BEHIND = (b'XOWN', b'XRNK', b'XEZN', b'XILL')


def load(path=TABLE):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def door_name(way):
    """What content_ids.py works a way's form id out from."""
    return 'own room door ' + way['key']


def door_id(way):
    return content_ids.own_id(door_name(way))


def range_name(room):
    return 'own room ' + room['key']


def claims(doc=None):
    """[(form id, name)] of the rooms' ranges and the ways' doors."""
    doc = doc or load()
    out = [(content_ids.OWN | n, range_name(r)) for r in doc['rooms']
           for n in range(int(r['first'], 16), int(r['first'], 16) + STEP)]
    return out + [(door_id(way), door_name(way)) for way in doc['ways']]


def not_property(placed, doc=None):
    """The door table's placed doors ({desc: its row}) without the ones that
    stand in a room here or lead into one, and the ways' own: the server opens
    and shuts those (game/gamemode/own-rooms.ts), and nobody claims a room of a
    dungeon."""
    doc = doc or load()
    rooms = {r['cell'].lower() for r in doc['rooms']}
    ways = {way['ref'].lower() for way in doc['ways']}

    def ours(d):
        row = placed.get(d)
        return d.lower() in ways or bool(row) and row['cell'].lower() in rooms
    return {d: r for d, r in placed.items() if not ours(d) and not (r.get('to') and ours(r['to']))}


def check(doc, copies_end):
    """{key: (room or None, original door or None, way or None, the key it
    leads to)} for every door, or ValueError."""
    doors, slots = {}, set()
    for room in doc['rooms']:
        at = int(room['first'], 16)
        if at % STEP or at + STEP > content_ids.FIRST or at < copies_end or at in slots:
            raise ValueError('%s starts at %x, which is no free slot between the tier copies (%x) and the ids of '
                             'names (%x)' % (room['key'], at, copies_end, content_ids.FIRST))
        slots.add(at)
        if room['cell'].lower() != '%x:thornswood-content.esp' % at:
            raise ValueError('%s is %s, not the first id of its slot' % (room['key'], room['cell']))
        for original, d in room['doors'].items():
            if d['key'] in doors:
                raise ValueError('two doors are called ' + d['key'])
            doors[d['key']] = (room, original, None, d['to'])
    for way in doc['ways']:
        if way['key'] in doors:
            raise ValueError('two doors are called ' + way['key'])
        if way['ref'] != '%x:Thornswood-Content.esp' % (door_id(way) & 0xFFFFFF):
            raise ValueError('%s has the ref %s, and its key works out to %x' % (way['key'], way['ref'], door_id(way) & 0xFFFFFF))
        if ('cell' in way) == ('world' in way):
            raise ValueError('%s stands in a room or in a world, one of the two' % way['key'])
        numbers = way['pos'] + way['stand'] + [way['turn'], way['face']]
        if len(numbers) != 8 or not all(isinstance(n, (int, float)) and abs(n) < 1e6 for n in numbers):
            raise ValueError('%s stands nowhere' % way['key'])
        doors[way['key']] = (None, None, way, way['to'])
    for key, (_, _, _, to) in doors.items():
        if to not in doors or doors[to][3] != key:
            raise ValueError('%s leads to %s, which does not lead back to it' % (key, to))
    return doors


def teleport(to, pos, rot, flags=0):
    return struct.pack('<I6fI', to, *(list(pos) + list(rot) + [flags]))


def copies(dc, w, last, doc, fid_of, own_index, off, cell_records, copies_end):
    """(cells, nvmi, doors): the rooms as dungeon_copies.build gives a tier's
    (its cells and their things), their navmesh info as (id, bytes), and the
    ways' doors as (id, flags, data, cell or None, world or None)."""
    doors = check(doc, copies_end)
    rooms = []
    for room in doc['rooms']:
        source = fid_of(room['source'])
        what = room['name']
        moved, navms, refs = dc.numbered(w, int(room['first'], 16), STEP, {source: fid_of(room['cell'])},
                                         own_index, what, off)
        load_doors = {f for f in refs if f in w.tels}
        if load_doors != {fid_of(d) for d in room['doors']}:
            raise ValueError('%s has the load doors %s, and the table names %s'
                             % (what, ', '.join('%x' % f for f in sorted(load_doors)), ', '.join(sorted(room['doors']))))
        rooms.append((room, source, what, moved, navms, refs))

    def end_of(key):
        """(the door's id, where whoever comes through to it stands and faces)."""
        room, original, way, _ = doors[key]
        if way:
            return door_id(way), way['stand'], [0.0, 0.0, math.radians(way['face'])]
        moved = next(m for r, _, _, m, _, _ in rooms if r is room)
        partner = w.tels[fid_of(original)][0]
        if partner not in w.tels or w.tels[partner][0] != fid_of(original):
            raise ValueError('%s: %s leads to no door that leads back' % (room['name'], original))
        at = struct.unpack_from('<6f', w.tels[partner][1], 4)
        return moved[fid_of(original)], list(at[:3]), list(at[3:])

    cells, nvmi = [], []
    plain = cell_records(sorted({s for _, s, _, _, _, _ in rooms} | {fid_of(r['place']) for r, *_ in rooms}))
    for room, source, what, moved, navms, refs in rooms:
        leave = {fid_of(row['ref']) for row in room['leave']}
        if leave - set(refs):
            raise ValueError('%s leaves out %x, which its original does not have' % (what, min(leave - set(refs))))
        gone = {f for f in refs if f in leave or w.refs[f][1].tag == b'ACHR'}
        kids = []
        for f in refs:
            if f in gone:
                continue
            src, e, _, child = w.refs[f]
            named = [x for x in dc.names_left_out(w, src, e, {x: 1 for x in gone}, last)]
            if named:
                raise ValueError('%s: %x names %x, which is left out' % (what, f, named[0]))
            data, flags = dc.copy_ref(w, src, e, 0, moved, '%s %s %x' % (what, e.tag.decode(), f), last)
            pairs = [(t, b) for t, b in dc.subrecords(data) if t not in LEFT_BEHIND and t != b'EDID']
            if f in w.tels:
                key = next(d['key'] for o, d in room['doors'].items() if fid_of(o) == f)
                to, pos, rot = end_of(doors[key][3])
                pairs = [(t, teleport(to, pos, rot) if t == b'XTEL' else b) for t, b in pairs]
            kids.append((moved[f], e.tag, flags, dc.pack(pairs), child == 8))
        for f in navms:
            src, e = w.navms[f]
            if not dc.lines_up(src, w.names) or f not in w.nvmi:
                raise ValueError('%s: navmesh %x is numbered as another file\'s, or has no info' % (what, f))
            pairs = [(t, dc.copy_nvnm(b, moved, '%s navmesh %x' % (what, f)) if t == b'NVNM' else b)
                     for t, b in dc.subrecords(src.data(e))]
            kids.append((moved[f], b'NAVM', e.flags & ~dc.COMPRESSED, dc.pack(pairs), False))
            info, b = w.nvmi[f]
            nvmi.append((moved[f], dc.copy_nvmi(b, dc.Theirs(w, info, moved), '%s navmesh %x info' % (what, f))))
        flags, data, _, _ = plain[(b'CELL', source)]
        there = dict(dc.subrecords(plain[(b'CELL', fid_of(room['place']))][1])).get(b'XLCN')
        pairs = []
        for t, b in dc.subrecords(data):
            if t in ROOM_LEFT_BEHIND or (t == b'XLCN' and there is None):
                continue
            pairs.append((t, room['editorId'].encode('ascii') + b'\x00' if t == b'EDID' else
                          room['name'].encode('ascii') + b'\x00' if t == b'FULL' else
                          there if t == b'XLCN' else b))
        cells.append(((moved[source], flags & ~dc.COMPRESSED, dc.pack(pairs)), sorted(kids)))
    out = []
    for way in doc['ways']:
        to, pos, rot = end_of(way['to'])
        out.append((door_id(way), PERSISTENT, dc.pack([
            (b'NAME', struct.pack('<I', fid_of(way['base']))), (b'XTEL', teleport(to, pos, rot)),
            (b'DATA', struct.pack('<6f', *(way['pos'] + [0.0, 0.0, math.radians(way['turn'])])))]),
            fid_of(way['cell']) if 'cell' in way else None, fid_of(way['world']) if 'world' in way else None))
    return cells, nvmi, out
