"""
THE DUNGEON TIER COPIES (#8100), written into Thornswood-Content.esp by
scripts/mods/Add-ContentRecords.py.

WHY. Patrick, 6 Dec 2026, on the dungeon tier design: a dungeon offers a pick
of tiers at its door, and "one copy of each tier per dungeon, only open and
live with the server when someone enters it". SkyMP has no instances: a cell
is one place that everybody in it shares (measured in the fork at its pin, the
engine keys every placed thing by its cell or world and its position). So each
tier a place offers past its lowest is a copy of all its rooms, a cell of this
plugin's own with every placed thing, actor and navmesh of the original in it.
The server reads a cell's placed things only when somebody first comes near
(WorldState::GetNeighborsByPosition loads them chunk by chunk), so a copy is
live only once somebody goes in. The place as Skyrim has it is its lowest tier.

WHAT IS COPIED. game/data/dungeon-tiers.json names each place, the rooms it
has (cells, the first being where its door from outside leads) and the tiers it
offers. A place's rooms are every interior cell joined to one of them by doors,
and the build stops when the table's list is not that (a room added or lost in
the masters is a new measurement, not a silent change). Most places are one
set of rooms joined by their own doors. Kilkreath is two (#8635): the Temple
opens onto the mountainside at both ends, and the way on is the Ruins' door
outside, from which the Catacombs lead off. Each set is reached from outside
by a way in of its own. Doors alone cannot tell that a second set belongs, so
the build also stops when an interior cell the masters put in the place's
location (XLCN) is not one of its rooms: that is how the Temple was missed
before (measured 14 Dec 2026, every place's rooms are its location's but
Redbelly Mine's, whose room names no location). Of every room the
winning record among the five masters is copied: the cell, its placed things
(REFR), its actors (ACHR) and its navmeshes (NAVM). A placed thing or navmesh
whose winning record is deleted (seven in these rooms, measured 6 Dec 2026) is
not in the game, so it is not copied. Nor is anything the last plugin keeps
out of the world in the original (Build-LastPlugin.py): an item a person could
pick up or a body on the floor (#3077), and a hold-only plant or ore whose copy
would stand outside its hold (#3150). The last plugin switches those off in
the original, and in this plugin a copy of one would be our own placement,
which stops it (#9651: every content build stopped on the first one once the
copies reached main). The plugin's masters are
those five in their order, which is every master's own order of them, so a
form id copied from any of them means the same record here and is kept as it
is. Only a form id that names a room, a placed thing or a navmesh of the same
place is moved to its copy: the doors between rooms lead between the copy's
rooms, a lever opens the copy's gate, a navmesh's door is the copy's door. The
door out of the first room still leads to the world door, so leaving a copy
comes out where the place's door stands; the way in is the server's (#8101).
A copy's editor ids are the original's with Tier and the tier after them.

THE NAVMESH INFO. Every navmesh has an entry in the navmesh info map (NAVI),
which the game reads from every plugin that has one and puts together: the
masters and 23 plugins of the load order carry a NAVI of their own entries
only (measured 6 Dec 2026 on the load order, Skyrim.esm's holds 15,462
entries, a mod's a few). This plugin's NAVI holds an entry for each copied
navmesh, its original's entry with its ids moved, and the preferred pathing
list (NVPP) of the last master that has one, which is in this plugin's
numbering for the reason above.

THE WAYS IN. The table names each door from outside into a place with copies
(waysIn): the room it opens into and where it puts you, which is where the
door panel puts somebody who picks a higher tier, in that tier's copy of the
room (#8101). A door that only leads out of the higher tiers (waysOut, such as
Bleak Falls Barrow's top door, which would skip the Golden Claw's door) names
its room only: from outside it opens the place as Skyrim has it. Every door's
teleport (XTEL) in the masters is read, and the build stops when the doors into
the place, their rooms or the ways in's spots are not the table's to the last
bit.

THE END CHEST OUTDOORS (#8635). A place's end chest that Skyrim stands outside
its rooms (endChest: Kilkreath's, f8b48, outdoors by the Ruins door) is one
chest in the world, so every tier would share it. Each copy holds a copy of it
in its copy of the room the table names, at the table's spot, so each tier has
an end chest of its own; the place as Skyrim has it keeps the one outside. The
build stops when the chest stands in the place's rooms (it is copied there
already) or its room is not one of them.

WHAT STOPS IT. A copied placed thing that names a hold-only one left out, a placed thing
with a subrecord this does not know, a known
subrecord of a size it does not know, or any other subrecord holding the form
id of something in the same place (it would be left naming the original), a
navmesh or an info entry that does not read back to its own length, and a copy
that runs past its share of ids.
"""

import collections
import json
import os
import struct

TABLE = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..',
                                      'game', 'data', 'dungeon-tiers.json'))
COMPRESSED = 0x00040000
DELETED = 0x00000020
INTERIOR = 0x01
NVNM_MAGIC = 0xA5E9A03C

# The subrecords of a placed thing or actor that name another placed thing (or
# a navmesh): its size, or the size of each entry of a list, and the byte
# offsets of the form ids in it. Measured 6 Dec 2026 over the twelve places'
# 36,298 records: these are all such subrecords they carry.
REF_FIELDS = {
    b'XTEL': (32, (0,)),     # door: the door it leads to
    b'XLKR': (8, (4,)),      # linked reference: keyword, reference
    b'XESP': (8, (0,)),      # enable parent, flags
    b'XAPR': (8, (0,)),      # activate parents: reference, delay
    b'XNDP': (8, (0,)),      # door's navmesh: navmesh, triangle
    b'XPOD': (8, (0, 4)),    # portal: the two rooms
    b'XLRM': (4, (0,)),      # linked room
    b'XMBR': (4, (0,)),      # multibound
    b'XLTW': (4, (0,)),      # lit water
}
# Subrecords that are copied as they are, after the check that they name
# nothing of the place. Their sizes are the ones measured.
PLAIN = {
    b'EDID', b'NAME', b'DATA', b'XSCL', b'XRGD', b'XRGB', b'XLCM', b'XLCN', b'XLRT', b'XAPD',
    b'XOWN', b'XRNK', b'XLOC', b'XLIB', b'XEMI', b'XLIG', b'XPRM', b'XRDS', b'XMBO', b'XRMR',
    b'LNAM', b'INAM', b'PDTO', b'XPPA', b'XPRD', b'ONAM', b'XACT', b'XALP', b'XCNT', b'XIS2',
    b'XTNM', b'XTRI',
}


def load(path=TABLE):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def plan(table, fid_of, own_index):
    """Every copy the table asks for, in order: (place, tier, first id, {original
    cell: copy cell}), with the ids checked against copyIds."""
    first = int(table['copyIds']['first'], 16)
    step = int(table['copyIds']['step'], 16)
    out, n = [], 0
    for place in table['places']:
        tiers = place['tiers']
        if tiers != sorted(set(tiers)) or not all(t in (1, 2, 3, 4, 5) for t in tiers):
            raise ValueError('%s offers tiers %r, not rising tiers from 1 to 5' % (place['name'], tiers))
        if set(place.get('copies', {})) != {str(t) for t in tiers[1:]}:
            raise ValueError('%s has a copy for each tier but its lowest: %r'
                             % (place['name'], sorted(place.get('copies', {}))))
        for t in tiers[1:]:
            copy = place['copies'][str(t)]
            at = first + n * step
            if int(copy['first'], 16) != at:
                raise ValueError('%s tier %d starts at %s, and copy %d starts at %x'
                                 % (place['name'], t, copy['first'], n, at))
            cells = collections.OrderedDict()
            if list(copy['cells']) != place['cells']:
                raise ValueError('%s tier %d does not copy its rooms in the order cells has them' % (place['name'], t))
            for i, c in enumerate(place['cells']):
                if fid_of(copy['cells'][c]) != (own_index << 24) | (at + i):
                    raise ValueError('%s tier %d copies %s to %s, not to %x'
                                     % (place['name'], t, c, copy['cells'][c], at + i))
                cells[fid_of(c)] = fid_of(copy['cells'][c])
            out.append((place, t, at, step, cells))
            n += 1
    return out


def subrecords(data):
    out, i, big = [], 0, None
    while i + 6 <= len(data):
        tag = data[i:i + 4]
        size = struct.unpack_from('<H', data, i + 4)[0]
        if tag == b'XXXX':
            big = struct.unpack_from('<I', data, i + 6)[0]
            i += 6 + size
            continue
        if big is not None:
            size, big = big, None
        if i + 6 + size > len(data):
            raise ValueError('a subrecord runs past the end of its record')
        out.append((tag, data[i + 6:i + 6 + size]))
        i += 6 + size
    if i != len(data):
        raise ValueError('a record ends inside a subrecord header')
    return out


def pack(pairs):
    out = []
    for t, b in pairs:
        if len(b) > 0xFFFF:
            out.append(b'XXXX' + struct.pack('<HI', 4, len(b)) + t + struct.pack('<H', 0) + b)
        else:
            out.append(t + struct.pack('<H', len(b)) + b)
    return b''.join(out)


def names_any(b, moved):
    """Whether any four bytes on a four byte boundary are a form id that moves."""
    n = len(b) // 4
    return any(v in moved for v in struct.unpack_from('<%dI' % n, b)) if n else False


def renamed(body, tier):
    return body.rstrip(b'\x00') + b'Tier%d\x00' % tier


class Walked(object):
    """The five masters' winning cells, placed things, actors and navmeshes, and
    their navmesh info, in this plugin's numbering (which is theirs)."""

    def __init__(self, last, masters_dir, plugin_masters, named=()):
        names = [m.lower() for m in plugin_masters]
        self.cells, self.refs, self.navms, self.nvmi, self.tels = {}, {}, {}, {}, {}
        # Placed things outside any room that the table names (endChest), by id.
        self.named = {}
        self.navi = self.navi_fid = None
        self.names = names
        # What the last plugin's rules read (kept_off): the winning item,
        # plant, vein, prop and location records, keyed as it keys them.
        self.plugins, self.win = [], {}
        self.canon = {m.lower(): m for m in plugin_masters}
        rules = set(last.FLOOR_TYPES) | set(last.CORPSE_TYPES) | {b'FLOR', b'TREE', b'LCTN'} | set(VEIN_TYPES)
        for i, m in enumerate(plugin_masters):
            src = last.Plugin(os.path.join(masters_dir, m), m, i)
            if [x.lower() for x in src.masters] != names[:len(src.masters)]:
                raise ValueError('%s has masters %r, not the first of %r' % (m, src.masters, plugin_masters))
            self.plugins.append(src)
            for e in src.walk(rules):
                self.win[(e.tag, src.gid(e.fid))] = e

            def ours(fid):
                g = src.gid(fid)
                return (names.index(g[0]) << 24) | g[1]
            for e in src.walk({b'CELL', b'REFR', b'ACHR', b'NAVM', b'NAVI'}):
                if e.tag == b'CELL':
                    self.cells[ours(e.fid)] = (src, e)
                elif e.tag in (b'REFR', b'ACHR'):
                    world, cell, child, _, _ = e.ctx
                    self.refs.pop(ours(e.fid), None)
                    self.tels.pop(ours(e.fid), None)
                    self.named.pop(ours(e.fid), None)
                    if e.flags & DELETED:
                        continue
                    if ours(e.fid) in named:
                        self.named[ours(e.fid)] = (src, e)
                    if world is None and cell is not None:
                        self.refs[ours(e.fid)] = (src, e, ours(cell), child)
                    if e.tag == b'REFR':
                        tel = dict(subrecords(src.data(e))).get(b'XTEL')
                        if tel:
                            self.tels[ours(e.fid)] = (tel, ours(cell) if cell is not None else None)
                elif e.tag == b'NAVM':
                    self.navms.pop(ours(e.fid), None)
                    if not e.flags & DELETED:
                        self.navms[ours(e.fid)] = (src, e)
                else:
                    pairs = subrecords(src.data(e))
                    self.navi = (src, e, pairs)
                    self.navi_fid = ours(e.fid)
                    for t, b in pairs:
                        if t == b'NVMI':
                            self.nvmi[ours(struct.unpack_from('<I', b)[0])] = b
        self.by_cell = collections.defaultdict(list)
        for fid, (src, e, cell, child) in self.refs.items():
            self.by_cell[cell].append(fid)
        self.navm_cell = {}
        for fid, (src, e) in self.navms.items():
            nv = dict(subrecords(src.data(e))).get(b'NVNM', b'')
            if len(nv) >= 16 and struct.unpack_from('<I', nv, 8)[0] == 0:
                cell = struct.unpack_from('<I', nv, 12)[0]
                self.navm_cell[fid] = cell
                self.by_cell[cell].append(fid)

    def interior(self, cell):
        got = self.cells.get(cell)
        if got is None:
            return False
        src, e = got
        data = dict(subrecords(src.data(e))).get(b'DATA', b'\x00')
        return bool(data[0] & INTERIOR)

    def rooms_of(self, location):
        """Every interior cell whose location (XLCN) is location, in form id order."""
        out = []
        for fid, (src, e) in self.cells.items():
            got = dict(subrecords(src.data(e)))
            at = got.get(b'XLCN')
            if not at or not got.get(b'DATA', b'\x00')[0] & INTERIOR:
                continue
            g = src.gid(struct.unpack_from('<I', at)[0])
            if g[0] in self.names and (self.names.index(g[0]) << 24) | g[1] == location:
                out.append(fid)
        return sorted(out)

    def rooms(self, *firsts):
        """Every interior cell joined by doors to one of firsts, in form id order."""
        seen, todo = set(firsts), list(firsts)
        while todo:
            c = todo.pop()
            for fid in self.by_cell.get(c, ()):
                if fid not in self.refs:
                    continue
                src, e, _, _ = self.refs[fid]
                tel = dict(subrecords(src.data(e))).get(b'XTEL')
                if not tel:
                    continue
                to = self.refs.get(struct.unpack_from('<I', tel)[0])
                if to is not None and to[2] not in seen and self.interior(to[2]):
                    seen.add(to[2])
                    todo.append(to[2])
        return sorted(seen)


# A vein names its ore in its script, as game/data/ores.json reads it
# (Build-OreTable.ps1): the object property Ore of MineOreScript, on an
# activator or furniture record.
VEIN_TYPES = (b'ACTI', b'FURN')
VEIN_SCRIPT, ORE_PROPERTY = b'mineorescript', b'ore'


def hold_only_bases(last, w, policy):
    """{base: policy row} of every plant and ore vein of the masters whose
    produce the policy keeps to one hold (#3150). The last plugin reads these
    from game/data/harvests.json and ores.json, but those are written by the
    chain of tables after this plugin is built (scripts/mods/content-tables.json),
    so the copy step reads the masters the way those tables do (#9704): a
    plant's produce is its PFIG (Build-HarvestTable.ps1), a vein's is the Ore
    property of its MineOreScript (Build-OreTable.ps1). The last plugin still
    checks its rows against the tables when it is built."""
    want = {}
    for row in (policy.get('holdOnly') or {}).get('resources', []):
        if row['kind'] not in ('plant', 'ore'):
            raise ValueError('the last plugin keeps %s to its hold as a %s; a hold-only resource is a plant or '
                             'an ore' % (row['name'], row['kind']))
        want[(row['kind'], last.ref_key(row['produce']))] = row
    out = {}
    if not want:
        return out
    for (tag, gid), e in w.win.items():
        if e.flags & DELETED or tag not in (b'FLOR', b'TREE') + VEIN_TYPES:
            continue
        src = w.plugins[e.pi]
        pairs = dict(subrecords(src.data(e)))
        if tag in (b'FLOR', b'TREE'):
            if len(pairs.get(b'PFIG', b'')) != 4:
                continue
            got = want.get(('plant', src.gid(struct.unpack('<I', pairs[b'PFIG'])[0])))
        else:
            if b'VMAD' not in pairs:
                continue
            ores = [p['value']['fid'] for s in last.vmad_parse(pairs[b'VMAD'], False)['scripts']
                    if s['name'].lower() == VEIN_SCRIPT for p in s['props']
                    if p['name'].lower() == ORE_PROPERTY and p['type'] == 1]
            got = want.get(('ore', src.gid(ores[0]))) if ores else None
        if got:
            out[gid] = got
    return out


def kept_off(last, w, policy):
    """{placed thing: (floor or hold, why)} of every placed thing in the masters that the last
    plugin keeps out of the world, by its own rules read from the masters: an
    item, a carried light, a coin purse or a reviewed body model on the floor
    (#3077, floor_bases and corpse_bases), and a hold-only plant or ore whose
    copy stands outside its hold (#3150). A copy's hold is the one the last
    plugin reads for it: its own location, else its room's (the copy of the
    room keeps the original's), through the policy's planned parents; the
    policy's rooms name the originals, not the copies."""
    floor = last.floor_bases(w.plugins, w.win, w.canon)
    floor.update(last.corpse_bases(w.plugins, w.win, policy))
    hold_bases = hold_only_bases(last, w, policy)
    planned = {last.ref_key(r['location']): last.ref_key(r['parent'])
               for r in (policy.get('placeHolds') or {}).get('locations', [])}
    out = {}
    for fid, (src, e, cell, _) in w.refs.items():
        if e.tag != b'REFR':
            continue
        name = dict(subrecords(src.data(e))).get(b'NAME')
        if not name:
            continue
        base = src.gid(struct.unpack('<I', name)[0])
        if base in floor:
            out[fid] = ('floor', 'a %s on the floor' % floor[base])
        elif base in hold_bases:
            row = hold_bases[base]
            hold = last.hold_of(w.plugins, w.win, last.form_field(w.plugins, e, b'XLCN'), planned)
            if not hold and cell in w.cells:
                csrc, ce = w.cells[cell]
                hold = last.hold_of(w.plugins, w.win, last.form_field(w.plugins, ce, b'XLCN'), planned)
            if hold != row['holdEdid']:
                out[fid] = ('hold', '%s outside %s' % (row['name'], row['holdEdid']))
    return out


def names_left_out(src, e, off, last):
    """The placed things left out (off) that e names, by any field that names
    a placed thing or in its scripts."""
    got = []
    for t, b in subrecords(src.data(e)):
        if t in REF_FIELDS:
            size, offsets = REF_FIELDS[t]
            got += [struct.unpack_from('<I', b, at + o)[0] for at in range(0, len(b) - size + 1, size)
                    for o in offsets]
        elif t == b'VMAD':
            got += [o['fid'] for o in last.vmad_objects(last.vmad_parse(b, False))]
    return sorted({f for f in got if f in off})


def copy_ref(src, e, tier, moved, what, last):
    out = []
    for t, b in subrecords(src.data(e)):
        if t in REF_FIELDS:
            size, offsets = REF_FIELDS[t]
            if len(b) % size:
                raise ValueError('%s %s is %d bytes, not entries of %d' % (what, t.decode(), len(b), size))
            b = bytearray(b)
            for at in range(0, len(b), size):
                for o in offsets:
                    v = struct.unpack_from('<I', b, at + o)[0]
                    struct.pack_into('<I', b, at + o, moved.get(v, v))
            b = bytes(b)
        elif t == b'VMAD':
            tree = last.vmad_parse(b, False)
            if last.vmad_write(tree) != b:
                raise ValueError('%s: its scripts do not read back as their own bytes' % what)
            for o in last.vmad_objects(tree):
                o['fid'] = moved.get(o['fid'], o['fid'])
            b = last.vmad_write(tree)
        elif t in PLAIN:
            if names_any(b, moved):
                raise ValueError('%s %s names something of its own place, and this does not move it'
                                 % (what, t.decode()))
            if t == b'EDID':
                b = renamed(b, tier)
        else:
            raise ValueError('%s carries %s, which this does not know how to copy' % (what, t.decode()))
        out.append((t, b))
    return pack(out)


def copy_nvnm(nv, moved, what):
    b = bytearray(nv)
    ver, magic, world, cell = struct.unpack_from('<IIII', b, 0)
    if ver != 12 or magic != NVNM_MAGIC or world != 0:
        raise ValueError('%s is not an interior navmesh of version 12' % what)
    struct.pack_into('<I', b, 12, moved[cell])
    p = 16
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 12 * n
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 16 * n
    n = struct.unpack_from('<I', b, p)[0]
    p += 4
    for i in range(n):  # edge links: type, navmesh, triangle
        v = struct.unpack_from('<I', b, p + 4)[0]
        struct.pack_into('<I', b, p + 4, moved.get(v, v))
        p += 10
    n = struct.unpack_from('<I', b, p)[0]
    p += 4
    for i in range(n):  # door triangles: triangle, door kind, door
        v = struct.unpack_from('<I', b, p + 6)[0]
        struct.pack_into('<I', b, p + 6, moved.get(v, v))
        p += 10
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 2 * n  # cover triangles
    n = struct.unpack_from('<I', b, p)[0]
    p += 4 + 8 + 24  # the grid: divisor, its size, its bounds
    for i in range(n * n):
        k = struct.unpack_from('<I', b, p)[0]
        p += 4 + 2 * k
    if p != len(b):
        raise ValueError('%s reads %d of its %d bytes' % (what, p, len(b)))
    return bytes(b)


def copy_nvmi(b, moved, what):
    b = bytearray(b)
    v = struct.unpack_from('<I', b, 0)[0]
    struct.pack_into('<I', b, 0, moved[v])
    p = 4 + 4 + 12 + 4
    for _ in range(2):  # merged into, preferred merges
        n = struct.unpack_from('<I', b, p)[0]
        p += 4
        for i in range(n):
            v = struct.unpack_from('<I', b, p)[0]
            struct.pack_into('<I', b, p, moved.get(v, v))
            p += 4
    n = struct.unpack_from('<I', b, p)[0]
    p += 4
    for i in range(n):  # linked doors: door kind, door
        v = struct.unpack_from('<I', b, p + 4)[0]
        struct.pack_into('<I', b, p + 4, moved.get(v, v))
        p += 8
    island = b[p]
    p += 1
    if island:
        p += 24
        n = struct.unpack_from('<I', b, p)[0]
        p += 4 + 6 * n
        n = struct.unpack_from('<I', b, p)[0]
        p += 4 + 12 * n
    p += 4
    world, cell = struct.unpack_from('<II', b, p)
    if world != 0:
        raise ValueError('%s is not an interior navmesh\'s' % what)
    struct.pack_into('<I', b, p + 4, moved[cell])
    p += 8
    if p != len(b):
        raise ValueError('%s reads %d of its %d bytes' % (what, p, len(b)))
    return bytes(b)


def ways_in(w, rooms):
    """Every door from outside the rooms into one of them: {door: (room, the six
    floats of where it puts you)}, from the doors' teleports."""
    out = {}
    for f, (tel, cell) in w.tels.items():
        if cell in rooms:
            continue
        to = w.refs.get(struct.unpack_from('<I', tel)[0])
        if to is not None and to[2] in rooms:
            out[f] = (to[2], tel[4:28])
    return out


def check_ways_in(place, w, fid_of):
    """The table's ways in and ways out are every door into the place, each
    opening into the room it says; a way in also at the spot it says (#8101
    enters a copy there). A way out offers no pick, so no spot is kept for it."""
    rooms = {fid_of(c) for c in place['cells']}
    found = ways_in(w, rooms)
    table = place.get('waysIn') or {}
    out_only = place.get('waysOut') or {}
    both = set(table) & set(out_only)
    if both:
        raise ValueError('%s names %s both as a way in and as a way out' % (place['name'], ', '.join(sorted(both))))
    named = {fid_of(d): d for d in list(table) + list(out_only)}
    if set(named) != set(found):
        raise ValueError('%s has the ways in %s, and the table names %s'
                         % (place['name'], ', '.join('%x' % f for f in sorted(found)),
                            ', '.join('%x' % f for f in sorted(named))))
    for f, (room, at) in found.items():
        way = table.get(named[f]) or out_only[named[f]]
        if fid_of(way['room']) != room:
            raise ValueError('%s: door %s opens into %x, and the table says %s'
                             % (place['name'], named[f], room, way['room']))
        if named[f] in out_only:
            continue
        if struct.pack('<6f', *(list(way['pos']) + list(way['rot']))) != at:
            raise ValueError('%s: door %s puts you at %r, and the table says %r %r'
                             % (place['name'], named[f], struct.unpack('<6f', at), way['pos'], way['rot']))


def check_end_chest(place, w, fid_of):
    """The end chest the table names stands outside the place's rooms, in the
    masters, and the room it is copied into is one of them (#8635)."""
    end = place.get('endChest')
    if not end:
        return
    f = fid_of(end['ref'])
    if f not in w.named:
        raise ValueError('%s: its end chest %s is not a placed thing of the masters' % (place['name'], end['ref']))
    if f in w.refs and w.refs[f][2] in {fid_of(c) for c in place['cells']}:
        raise ValueError('%s: its end chest %s stands in its rooms, so each copy has it already'
                         % (place['name'], end['ref']))
    if end['room'] not in place['cells']:
        raise ValueError('%s: its end chest goes into %s, which is not one of its rooms' % (place['name'], end['room']))


def end_chests(table, fid_of):
    """The placed things outdoors that places name as their end chest."""
    return {fid_of(p['endChest']['ref']) for p in table['places'] if p.get('endChest')}


def end_chest_of(place, fid_of):
    """A place's end chest outdoors (endChest), or None."""
    return fid_of(place['endChest']['ref']) if place.get('endChest') else None


def end_chest(data, end):
    """A copied end chest's record, standing at the table's spot (DATA)."""
    spot = struct.pack('<6f', *(list(end['pos']) + list(end['rot'])))
    return pack([(t, spot if t == b'DATA' else b) for t, b in subrecords(data)])


def numbered(w, at, step, cellmap, own_index, what, off, end=None):
    """One copy's form ids: {original: copy} for its rooms, then its navmeshes,
    then its placed things, each in form id order from at, and last the place's
    end chest outdoors (end, the endChest's placed thing, #8635), and the
    navmeshes and placed things it copies, leaving out the placed things in off
    (kept_off). The copier and the copy map (ref_map) both number by this,
    so the map names the records the plugin holds."""
    moved = dict(cellmap)
    navms = sorted(f for c in cellmap for f in w.by_cell[c] if f in w.navms)
    refs = sorted(f for c in cellmap for f in w.by_cell[c] if f in w.refs and f not in off)
    nxt = at + len(cellmap)
    for f in navms + refs + ([end] if end is not None else []):
        moved[f] = (own_index << 24) | nxt
        nxt += 1
    if nxt - at > step:
        raise ValueError('%s needs %d ids, more than its %d' % (what, nxt - at, step))
    return moved, navms, refs


def ref_map(last, masters_dir, plugin_masters, own_index, fid_of, table=None, policy=None):
    """What the server needs to run a built dungeon (game/gamemode/dungeons.ts)
    in a tier's copy (#8100, #8101): for each copy, {original: copy} for the
    actors and containers it copies, the two kinds of placed thing a built
    dungeon names (its spawns' native actors and its reward chests). A
    container is a placed thing whose base is a CONT record in the masters.
    Returns [(place, tier, {original fid: copy fid})] in the table's order."""
    table = table or load()
    copies = plan(table, fid_of, own_index)
    if not copies:
        return []
    w = Walked(last, masters_dir, plugin_masters, end_chests(table, fid_of))
    if policy is None:
        with open(last.POLICY, encoding='utf-8') as f:
            policy = json.load(f)
    off = kept_off(last, w, policy)
    conts = set()
    names = [m.lower() for m in plugin_masters]
    for i, m in enumerate(plugin_masters):
        src = last.Plugin(os.path.join(masters_dir, m), m, i)
        for e in src.walk({b'CONT'}):
            g = src.gid(e.fid)
            conts.add((names.index(g[0]) << 24) | g[1])
    out = []
    for place, tier, at, step, cellmap in copies:
        end = end_chest_of(place, fid_of)
        moved, _, refs = numbered(w, at, step, cellmap, own_index, '%s tier %d' % (place['name'], tier), off, end)
        keep = {end: moved[end]} if end is not None else {}
        for f in refs:
            src, e, _, _ = w.refs[f]
            if e.tag == b'ACHR':
                keep[f] = moved[f]
                continue
            base = dict(subrecords(src.data(e))).get(b'NAME')
            if base is not None and len(base) == 4 and struct.unpack_from('<I', base)[0] in conts:
                keep[f] = moved[f]
        out.append((place, tier, keep))
    return out


def build(last, masters_dir, plugin_masters, own_index, fid_of, cell_records, table=None, policy=None):
    """The copies: (cells, navi, places), where cells is a list of (cell record
    tuple (fid, flags, data), [(fid, tag, flags, data, persistent)]) and navi is
    (fid, flags, data) or None. cell_records(fids) gives the winning masters'
    cell records with their names in plain (Add-ContentRecords.py's
    bethesdas_world_records). policy is the last plugin's, read from its
    file when not given."""
    table = table or load()
    copies = plan(table, fid_of, own_index)
    if not copies:
        return [], None, []
    w = Walked(last, masters_dir, plugin_masters, end_chests(table, fid_of))
    if policy is None:
        with open(last.POLICY, encoding='utf-8') as f:
            policy = json.load(f)
    off = kept_off(last, w, policy)
    for place in table['places']:
        if len(place['tiers']) < 2:
            continue
        cells = [fid_of(c) for c in place['cells']]
        found = w.rooms(*cells)
        if place.get('location'):
            found = sorted(set(found) | set(w.rooms_of(fid_of(place['location']))))
        if sorted(cells) != found:
            raise ValueError('%s has the rooms %s, and the table names %s'
                             % (place['name'], ', '.join('%x' % c for c in found),
                                ', '.join('%x' % c for c in sorted(cells))))
        check_ways_in(place, w, fid_of)
        check_end_chest(place, w, fid_of)
    plain_cells = cell_records(sorted({c for _, _, _, _, m in copies for c in m}))
    out, nvmi = [], []
    for place, tier, at, step, cellmap in copies:
        what = '%s tier %d' % (place['name'], tier)
        end = end_chest_of(place, fid_of)
        moved, navms, refs = numbered(w, at, step, cellmap, own_index, what, off, end)
        for f in refs:
            src, e, _, _ = w.refs[f]
            # A copy that names a floor item left out names the original,
            # which the last plugin switches off: as in the original, it names
            # something that is not in the world (measured 21 Dec 2026: two
            # soul gem pedestals and a script in Pinewatch). A hold-only plant
            # or ore left out of a copy may stand in the original, so a copy
            # naming one stops it.
            named = [x for x in names_left_out(src, e, off, last) if off[x][0] == 'hold']
            if named:
                raise ValueError('%s %x names %s, which this leaves out of the copy (%s), so its copy would '
                                 'name the original' % (what, f, ', '.join('%x' % x for x in named),
                                                        off[named[0]][1]))
        kids = collections.defaultdict(list)
        for f in navms:
            src, e = w.navms[f]
            pairs = []
            for t, b in subrecords(src.data(e)):
                if t != b'NVNM':
                    raise ValueError('%s navmesh %x carries %s' % (what, f, t.decode()))
                pairs.append((t, copy_nvnm(b, moved, '%s navmesh %x' % (what, f))))
            kids[moved[w.navm_cell[f]]].append((moved[f], b'NAVM', e.flags & ~COMPRESSED, pack(pairs), False))
            if f not in w.nvmi:
                raise ValueError('%s navmesh %x has no navmesh info' % (what, f))
            nvmi.append((moved[f], copy_nvmi(w.nvmi[f], moved, '%s navmesh %x info' % (what, f))))
        for f in refs:
            src, e, cell, child = w.refs[f]
            data = copy_ref(src, e, tier, moved, '%s %s %x' % (what, e.tag.decode(), f), last)
            kids[moved[cell]].append((moved[f], e.tag, e.flags & ~COMPRESSED, data, child == 8))
        if end is not None:
            src, e = w.named[end]
            data = end_chest(copy_ref(src, e, tier, moved, '%s end chest %x' % (what, end), last), place['endChest'])
            kids[cellmap[fid_of(place['endChest']['room'])]].append(
                (moved[end], e.tag, e.flags & ~COMPRESSED, data, False))
        for c, to in cellmap.items():
            flags, data, _, _ = plain_cells[(b'CELL', c)]
            pairs = [(t, renamed(b, tier) if t == b'EDID' else b) for t, b in subrecords(data)]
            out.append(((to, flags, pack(pairs)), sorted(kids[to])))
    navi = None
    if nvmi:
        src, e, pairs = w.navi
        body = [(b'NVER', dict(pairs)[b'NVER'])] + [(b'NVMI', b) for _, b in sorted(nvmi)]
        body.append((b'NVPP', dict(pairs)[b'NVPP']))
        navi = (w.navi_fid, e.flags & ~COMPRESSED, pack(body))
    return out, navi, copies
