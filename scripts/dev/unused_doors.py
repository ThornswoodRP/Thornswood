"""Switch off the doors of Creation Club content Thornswood does not use (#10478).

Bethesda put the ways into its Creation Club places in the game's own files:
Update.esm, Dawnguard.esm and Dragonborn.esm each place doors in the world
that lead to a room the paid file fills in, an empty one without it, or to
the developers' test cell. Most have no model, so nobody sees them, and nine
open by walking into them. The door table took each room for a building, so
"Creation Club Cell" and "Quick Test Cell" could be claimed.

So the last plugin carries each of those doors switched off, everything else
on it as it was. Which ones is read, not listed: a placed reference that
teleports to a door standing in a room whose editor id is the Creation Club's
own (cc and the maker's letters) or the test cell's, and that stands outside
such a room itself. Both are Bethesda's own references; one that another
plugin has changed may be a mod making use of the place, so the build stops
there and somebody looks. Build-DoorTable.py then leaves those doors, and
every door inside the rooms, out of the table (the manifest's unusedDoors).

Read on the main server's plugins, 27 December 2026: 21 doors, 16 rooms.
"""
import re
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
INTERIOR = 1
BASE_GAME = ('skyrim.esm', 'update.esm', 'dawnguard.esm', 'hearthfires.esm', 'dragonborn.esm')
# ccBGSSSE043_Interior01, ccPlaceholder21Interior01; CTest is the test cell.
ROOM = re.compile(r'(?:cc[A-Z][A-Za-z]+\d+.*|CTest)$')


def stop(why):
    raise SystemExit('STOP. A door of unused Creation Club content: %s. Nothing was written.' % why)


def enabled(policy):
    rule = policy.get('unusedDoors')
    if rule is None:
        return False
    if rule != {'enabled': True}:
        stop('policy unusedDoors is not {"enabled": true}')
    return True


def first(fields, tag):
    return next((data for name, data in fields if name == tag), None)


def unused_rooms(plugins, win, subrecords):
    """The interiors that are the Creation Club's own in the game's files."""
    rooms = set()
    for (tag, gid), row in win.items():
        if tag != b'CELL' or gid[0] not in BASE_GAME or row.flags & DELETED:
            continue
        fields = subrecords(plugins[row.pi].data(row))
        data = first(fields, b'DATA') or b'\0'
        name = (first(fields, b'EDID') or b'').rstrip(b'\0').decode('ascii', 'replace')
        if data[0] & INTERIOR and ROOM.match(name):
            rooms.add(gid)
    return rooms


def entries(plugins, win, policy, subrecords):
    """The winning record of each door to switch off, in the order of its id."""
    if not enabled(policy):
        return []
    rooms = unused_rooms(plugins, win, subrecords)
    cell_of = lambda row: plugins[row.pi].gid(row.ctx[1])
    chosen = []
    # A door teleports to the door on the other side, so the doors that lead
    # into a room are the ones whose partner stands in it.
    for (tag, gid), row in sorted(win.items()):
        if tag != b'REFR' or row.flags & DELETED or not row.ctx[1] or cell_of(row) in rooms:
            continue
        src = plugins[row.pi]
        data = src.data(row)
        if b'XTEL' not in data:
            continue
        tele = first(subrecords(data), b'XTEL')
        if tele is None:
            continue
        far = win.get((b'REFR', src.gid(struct.unpack_from('<I', tele)[0])))
        if far is None or far.flags & DELETED or not far.ctx[1] or cell_of(far) not in rooms:
            continue
        for side in (row, far):
            if plugins[side.pi].name.lower() not in BASE_GAME:
                stop('%s changes %x or its far side, so a mod may use the place' % (plugins[side.pi].name, gid[1]))
        if row.flags & DISABLED:
            continue
        chosen.append(row)
    if not chosen:
        stop('none was found, so the rule in unused_doors.py no longer reads the game\'s files right')
    return chosen


def flags(row):
    return (row.flags & ~COMPRESSED) | DISABLED


def manifest_rows(plugins, win, chosen, policy, subrecords, desc):
    """For the manifest: the doors switched off, and the rooms behind them,
    each named by desc(gid). The policy alone does not name them, so this is
    no receipt(policy) like the other modules'."""
    if not enabled(policy):
        return None
    return {'disabled': [desc(plugins[row.pi].gid(row.fid)) for row in chosen],
            'rooms': sorted(desc(gid) for gid in unused_rooms(plugins, win, subrecords))}


def table_drop(placed, manifest):
    """Take the doors switched off, and every door inside the rooms, out of
    the door table. Answers how many went."""
    named = manifest.get('unusedDoors')
    if not named:
        return 0
    missing = [ref for ref in named['disabled'] if ref not in placed]
    if missing:
        stop('the manifest switches off %s, which no plugin places' % ', '.join(missing))
    off, rooms = set(named['disabled']), set(named['rooms'])
    gone = [ref for ref, row in placed.items() if ref in off or row['cell'] in rooms]
    for ref in gone:
        del placed[ref]
    return len(gone)


def verify(plugins, source_win, win, last, manifest, policy, subrecords, desc, copied):
    """What of the finished plugin is not as it should be. copied(row) gives
    a reference's own fields in the last plugin's numbering."""
    chosen = entries(plugins, source_win, policy, subrecords)
    if manifest.get('unusedDoors') != manifest_rows(plugins, source_win, chosen, policy, subrecords, desc):
        return ['Unused Creation Club doors: the manifest does not name the doors the policy switches off']
    fails = []
    for source in chosen:
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        if (actual is None or actual.pi != last.index or actual.flags != flags(source) or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != copied(source)):
            fails.append('Unused Creation Club doors: %x is not switched off, as it stands, in the last plugin' % gid[1])
    return fails
