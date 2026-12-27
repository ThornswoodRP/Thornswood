"""
test-9515-public-rooms.py

#9515. A tester walked into houses and shops nobody had shut, and the people
in them drew their weapons and a bounty followed. Skyrim marks everybody but
its owner a trespasser in a cell that has an owner and is not a public area,
and what opens a shop or a house to visitors is its keeper's daily routine,
which no kept NPC runs here. scripts/mods/Build-LastPlugin.py carries every
such cell with its Public Area flag set. This runs those steps over small
plugins made here and read by the build's own reader, without the game:

  R1  a cell's owner is the one the game's own code finds: its own, else its
      encounter zone's, else, outdoors with no zone, its world's zone's;
  R2  the scan finds every owned cell that is not public, whichever plugin
      wins it, and leaves a public, an unowned and a deleted one alone;
  R3  a cell made public is the winning record with one bit of its flags
      changed, its owner and every other field its own, and the scan no
      longer finds it;
  R4  the build runs both steps, and its --verify scans the built plugin.

Read only.
"""
import importlib.util
import inspect
import pathlib
import struct

ROOT = pathlib.Path(__file__).resolve().parents[1]
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def load(file, name):
    spec = importlib.util.spec_from_file_location(name, ROOT / file)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


L = load('scripts/mods/Build-LastPlugin.py', 'last_public_rooms')
F = load('tests/riftweald-unlock-cases.py', 'public_rooms_fixture')
KINDS = {b'CELL', b'WRLD', b'ECZN'}
SKY = 'skyrim.esm'
FACTION, ZONE, ZONE_FREE, ZONE_GONE = 0x900, 0x910, 0x911, 0x912


def u32(v):
    return struct.pack('<I', v)


def rooms(cells):
    """The interior group of a plugin: {cell id: (fields, record flags)}."""
    body = b''.join(F.record(b'CELL', fid, pairs, flags) for fid, (pairs, flags) in sorted(cells.items()))
    return F.group(b'CELL', 0, F.group(u32(0), 2, F.group(u32(0), 3, body)))


def world(fid, zone, persistent, outdoors):
    """A world, its persistent cell and the cells of its one block."""
    fields = [(b'EDID', b'World\0')] + ([(b'XEZN', u32(zone))] if zone else [])
    body = F.record(b'CELL', *persistent)
    body += F.group(u32(0), 4, F.group(u32(0), 5, b''.join(F.record(b'CELL', *c) for c in outdoors)))
    return F.record(b'WRLD', fid, fields) + F.group(u32(fid), 1, body)


def zone(fid, owner, flags=0):
    return F.record(b'ECZN', fid, [(b'EDID', b'Zone\0'), (b'DATA', u32(owner) + u32(0) + bytes(4))], flags)


def room(flags, *more):
    return ([(b'EDID', b'Room\0'), (b'DATA', flags)] + list(more), 0)


OWN = (b'XOWN', u32(FACTION))
CLIMATE = (b'XCLL', bytes(range(92)))
base = L.read_plugin(F.plugin([
    F.group(b'ECZN', 0, zone(ZONE, FACTION) + zone(ZONE_FREE, 0) + zone(ZONE_GONE, FACTION, L.DELETED)),
    rooms({
        0x101: room(b'\x01\x00', CLIMATE, OWN),                        # a house of its own owner
        0x102: room(b'\x21\x00', OWN),                                 # an inn, public already
        0x103: room(b'\x01\x00'),                                      # a cave nobody owns
        0x104: room(b'\x01', (b'XEZN', u32(ZONE))),                    # owned by its zone, one flag byte
        0x105: room(b'\x01\x00', (b'XEZN', u32(ZONE_FREE))),           # a zone nobody owns
        0x106: room(b'\x01\x00', (b'XEZN', u32(ZONE_GONE))),           # a zone that is gone
        0x107: ([(b'EDID', b'Room\0'), OWN], 0),                       # owned, no flags at all
        0x108: room(b'\x01\x00', OWN),                                 # a later plugin opens it
        0x109: room(b'\x21\x00', OWN),                                 # a later plugin shuts it
        0x10A: room(b'\x01\x00', OWN),                                 # a later plugin deletes it
    }),
    F.group(b'WRLD', 0,
            world(0x200, ZONE, (0x201, room(b'\x02\x00')[0]),
                  [(0x202, room(b'\x02\x00')[0]),                      # its world's zone owns it
                   (0x203, room(b'\x02\x00', (b'XEZN', u32(ZONE_FREE)))[0])]) +  # its own zone, nobody's
            world(0x300, 0, (0x301, room(b'\x02\x00')[0]),
                  [(0x302, room(b'\x02\x00')[0]),                      # nobody's
                   (0x303, room(b'\x02\x00', OWN)[0])])),              # its own owner
], []), 'Skyrim.esm', 0)
later = L.read_plugin(F.plugin([rooms({
    0x108: room(b'\x21\x00', OWN),
    0x109: room(b'\x01\x00', (b'XOWN', u32(0x01000950))),
    0x10A: (room(b'\x01\x00', OWN)[0], L.DELETED),
    0x01000800: room(b'\x01\x00', OWN),
})], ['Skyrim.esm']), 'Later.esp', 1)
plugins = [base, later]
win = L.winners(plugins, KINDS)


def owner(obj):
    return L.cell_owner(plugins, win, win[(b'CELL', (SKY, obj))])


# ---- R1
faction = (SKY, FACTION)
yes('R1 a cell\'s own owner', owner(0x101) == faction)
yes('R1 a cell with none of its own has its encounter zone\'s', owner(0x104) == faction)
yes('R1 a zone nobody owns, and one that is gone, give it none', owner(0x105) is None and owner(0x106) is None)
yes('R1 outdoors with no zone of its own it has its world\'s', owner(0x202) == faction and owner(0x201) == faction)
yes('R1 outdoors with a zone of its own it is that one\'s', owner(0x203) is None)
yes('R1 an owner a later plugin adds is read by that plugin\'s own numbers', owner(0x109) == ('later.esp', 0x950))

# ---- R2
found = dict(L.private_cells(plugins, win))
want = {(SKY, o) for o in (0x101, 0x104, 0x107, 0x109, 0x201, 0x202, 0x303)} | {('later.esp', 0x800)}
yes('R2 every owned cell that is not public, and no other', set(found) == want)
yes('R2 each is the record that wins', found[(SKY, 0x109)].pi == 1 and found[(SKY, 0x101)].pi == 0)

# ---- R3
def copied(g):
    e = found[g]
    src = plugins[e.pi]
    rn = L.Renumber()
    for last_pass in (False, True):
        pairs = L.made_public(L.copy_record(src, e, rn, lambda s, k: {}, 'the cell'))
        if not last_pass:
            rn.masters = sorted(rn.named | {SKY, 'later.esp'}, key=[SKY, 'later.esp'].index)
    return pairs, L.subrecords(src.data(e))


for g in sorted(found):
    if g == (SKY, 0x107):
        continue
    got, was = copied(g)
    yes('R3 %x:%s is its own record with only the flag set' % (g[1], g[0]),
        [t for t, _ in got] == [t for t, _ in was] and
        all(b == w if t != b'DATA' else (b[0] == w[0] | 0x20 and b[1:] == w[1:])
            for (t, b), (_, w) in zip(got, was)))
got, was = copied((SKY, 0x107))
yes('R3 one with no flags is given the one, after its name',
    got == [(b'EDID', b'Room\0'), (b'DATA', b'\x20\x00'), OWN])

ours = L.read_plugin(F.plugin([rooms({
    (0x01000000 | g[1]) if g[0] == 'later.esp' else g[1]: (copied(g)[0], 0)
    for g in found if g[1] < 0x200 or g[0] == 'later.esp'})], ['Skyrim.esm', 'Later.esp']), 'Ours.esp', 2)
after = L.private_cells(plugins + [ours], L.winners(plugins + [ours], KINDS))
yes('R3 once carried, the scan finds none of them again', {g for g, _ in after} == {(SKY, o) for o in (0x201, 0x202, 0x303)})

# ---- R4
build, verify = inspect.getsource(L.build), inspect.getsource(L.verify)
yes('R4 the build finds the private cells and copies each made public',
    'in private_cells(plugins, win)' in build and 'made_public(pairs)' in build)
yes('R4 its check of the built plugin scans for one left', 'in private_cells(plugins, win)' in verify)

print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
