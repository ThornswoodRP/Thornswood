"""
water-kept-cases.py

#10801. Hunter's Treehouse carries the settings of the whole of Tamriel with
Skyrim's own distant water, and the first room of Raldbthar without its
water's reflection, and it loads after Water for ENB, which sets both.
scripts/mods/Build-LastPlugin.py (step 16) keeps them as the water mod has
them, as game/data/last-plugin-policy.json waterKept says. This holds the
builder's part to small records made here, without the game:

  1  the committed policy names the two, with fields the builder knows, and
     a policy with no waterKept keeps nothing;
  2  a field the last plugin to load put back is the water mod's again, in
     this plugin's numbering, and nothing else of the record changes;
  3  a field the last plugin to load left out goes in where the game has it;
  4  a record the water mod wins comes out as it was;
  5  a row that no longer fits the records stops the build.

    python tests/water-kept-cases.py

game/tests/test-10801-water-kept.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import json
import os
import struct
import sys
import tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('build_last', os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py'))
bl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bl)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def stops(fn, *a):
    try:
        fn(*a)
    except SystemExit as x:
        return str(x)
    return ''


def sub(tag, body):
    return tag + struct.pack('<H', len(body)) + body


def fid(n):
    return struct.pack('<I', n)


def record(tag, form, subs):
    data = b''.join(sub(t, b) for t, b in subs)
    return tag + struct.pack('<IIIIHH', len(data), 0, form, 0, 44, 0) + data


def group(kind, label, body):
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<IIHH', kind, 0, 0, 0) + body


def plugin(masters, world, room):
    head = sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800))
    for m in masters:
        head += sub(b'MAST', m.encode('ascii') + b'\0') + sub(b'DATA', struct.pack('<Q', 0))
    cells = group(0, b'CELL', group(2, struct.pack('<I', 0), group(3, struct.pack('<I', 0), record(b'CELL', 0x15257, room))))
    return (b'TES4' + struct.pack('<IIIIHH', len(head), 0, 0, 0, 44, 0) + head + cells +
            group(0, b'WRLD', record(b'WRLD', 0x3C, world)))


def world(lod):
    return [(b'EDID', b'Tamriel\0'), (b'CNAM', fid(0x15F)), (b'NAM2', fid(0x18)), (b'NAM3', fid(lod)),
            (b'NAM4', struct.pack('<f', -14000.0)), (b'DATA', b'\0')]


def room(reflection):
    return ([(b'EDID', b'Raldbthar01\0'), (b'DATA', struct.pack('<H', 3)), (b'XCLW', struct.pack('<f', 0.0)),
             (b'XLCN', fid(0x90576))] + ([(b'XWEM', reflection)] if reflection else []) + [(b'XCAS', fid(0x1234))])


ENV = b'Data\\Textures\\Cubemaps\\Water_e.dds\0'
WATER, HOUSE = 'Water for ENB (Shades of Skyrim).esp', 'LittleForestTreehouseHome.esp'
ALL = [('Skyrim.esm', plugin([], world(0x18), room(None))),
       # The water mod's own distant water is its form f534, second in its own numbering.
       (WATER, plugin(['Skyrim.esm'], world(0x0100F534), room(ENV))),
       (HOUSE, plugin(['Skyrim.esm'], world(0x18), room(None)))]


def load(files):
    folder = tempfile.mkdtemp(prefix='test-10801-water-')
    plugins = []
    for i, (name, data) in enumerate(files):
        path = os.path.join(folder, name)
        with open(path, 'wb') as fh:
            fh.write(data)
        plugins.append(bl.Plugin(path, name, i))
    return plugins, bl.winners(plugins, {b'WRLD', b'CELL'})


def made(plugins, win, kept, tag, g):
    """The record as the build copies it, in this plugin's numbering."""
    e = win[(tag, g)]
    src = plugins[e.pi]
    rn = bl.Renumber()
    for _ in range(2):
        pairs = bl.with_water(tag, bl.copy_record(src, e, rn, lambda s, k: {}, 'the record'), kept.get((tag, g), []),
                              rn, 'the record')
        rn.named.add('skyrim.esm')
        rn.masters = [p.name.lower() for p in plugins if p.name.lower() in rn.named]
    return pairs, rn.masters


with open(os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), encoding='utf-8') as fh:
    policy = json.load(fh)
rows = policy['waterKept']['fields']
yes('1 the policy keeps Tamriel\'s distant water and the room\'s reflection, both as Water for ENB has them',
    [(r['type'], r['record'], r['field'], r['from']) for r in rows] ==
    [('WRLD', '3c:Skyrim.esm', 'NAM3', WATER), ('CELL', '15257:Skyrim.esm', 'XWEM', WATER)])
yes('1 each is a field the builder knows',
    all((r['type'].encode(), r['field'].encode()) in bl.WATER_FIELDS for r in rows))

plugins, win = load(ALL)
TAMRIEL, RALDBTHAR = ('skyrim.esm', 0x3C), ('skyrim.esm', 0x15257)
yes('1 a policy with no waterKept keeps nothing', bl.water_kept({}, plugins, win) == {})
yes('2 the treehouse is the last to carry both records here',
    plugins[win[(b'WRLD', TAMRIEL)].pi].name == HOUSE and plugins[win[(b'CELL', RALDBTHAR)].pi].name == HOUSE)
kept = bl.water_kept(policy, plugins, win)

before, _ = made(plugins, win, {}, b'WRLD', TAMRIEL)
yes('2 without the row the distant water is Skyrim\'s own', dict(before)[b'NAM3'] == fid(0x18))
pairs, masters = made(plugins, win, kept, b'WRLD', TAMRIEL)
yes('2 with it the distant water is the water mod\'s',
    masters == ['skyrim.esm', WATER.lower()] and dict(pairs)[b'NAM3'] == fid(0x0100F534))
yes('2 and nothing else of the world changes',
    [(t, b) for t, b in pairs if t != b'NAM3'] == [(t, b) for t, b in before if t != b'NAM3'] and
    [t for t, _ in pairs] == [t for t, _ in before])

before, _ = made(plugins, win, {}, b'CELL', RALDBTHAR)
pairs, _ = made(plugins, win, kept, b'CELL', RALDBTHAR)
yes('3 the room has no reflection without the row', b'XWEM' not in dict(before))
yes('3 with it the reflection is the water mod\'s, straight after the room\'s location',
    pairs == [p for p in before if p[0] != b'XCAS'] + [(b'XWEM', ENV)] + [p for p in before if p[0] == b'XCAS'])

alone, alone_win = load(ALL[:2])
kept = bl.water_kept(policy, alone, alone_win)
for tag, g in ((b'WRLD', TAMRIEL), (b'CELL', RALDBTHAR)):
    yes('4 the %s the water mod wins comes out as it was' % tag.decode(),
        made(alone, alone_win, kept, tag, g) == made(alone, alone_win, {}, tag, g))


def with_row(**changes):
    return {'waterKept': {'fields': [dict(rows[0], **changes)]}}


yes('5 a field that is not water stops the build',
    'not a field that says what water is drawn' in stops(bl.water_kept, with_row(field='MNAM'), plugins, win))
yes('5 a record that is not there stops it',
    'not in the load order' in stops(bl.water_kept, with_row(record='3d:Skyrim.esm'), plugins, win))
yes('5 a record with another editor id stops it',
    'Tamriel, not Solstheim' in stops(bl.water_kept, with_row(edid='Solstheim'), plugins, win))
yes('5 a plugin that is not in the load order stops it',
    'does not set it there' in stops(bl.water_kept, with_row(**{'from': 'Other Water.esp'}), plugins, win))
yes('5 a plugin that leaves the field out stops it',
    'does not set it there' in stops(bl.water_kept, {'waterKept': {'fields': [dict(rows[1], **{'from': HOUSE})]}},
                                     plugins, win))
yes('5 a row written twice stops it',
    'there twice' in stops(bl.water_kept, {'waterKept': {'fields': [rows[0], rows[0]]}}, plugins, win))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
