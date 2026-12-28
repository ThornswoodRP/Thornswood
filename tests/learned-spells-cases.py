"""
learned-spells-cases.py (run by tests/test-10542-learned-spells.js)

#10542. A familiar went after a minute and cost more magicka than a new mage
has. scripts/mods/Build-LastPlugin.py (item 16) makes every summons, raised
dead and bound weapon a tome teaches last three minutes, and no Novice spell
cost over 50. This runs its steps over made-up plugins:

  L1  a taught summons, raised dead and bound weapon last 180 seconds, each
      of their effects, and a Script effect that names a creature with them;
      one that lasts longer already, one with no end, one whose text never
      gives its length (Odin's Flaming Familiar, which bursts in six seconds)
      and a fire effect beside them keep their own length;
  L2  a spell no tome teaches, or only a deleted one, is left alone;
  L3  a Novice spell over 50 magicka costs 50, whether its perk or its
      effects make it Novice; one under 50 and one of a higher rank keep
      their price;
  L4  a lengthened spell keeps the price it had: its own where the plugin
      set one, else what the game worked out from its old length; and every
      changed spell carries the Manual Cost flag;
  L5  the copy differs from its winner only in those two fields, with every
      form id in this plugin's numbering;
  L6  run over its own result, it finds nothing left to change;
  L7  the prices the game works out are the ones in the load order's records,
      read on 28 Dec 2026 (Conjure Familiar 107, Bound Sword 92, Bound Mace
      96, Bound War Axe 94, Crying Eye 53);
  L8  a text kept in the game's string tables is read from them.

Read only, apart from its own temporary folder.
"""

import importlib.util
import os
import struct
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOL = os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py')
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


spec = importlib.util.spec_from_file_location('build_last_plugin', TOOL)
blp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(blp)


def sub(tag, body):
    return tag + struct.pack('<H', len(body)) + body


def z(text):
    return text.encode('ascii') + b'\0'


def record(tag, fid, subs, flags=0):
    data = b''.join(subs)
    return tag + struct.pack('<IIIIHH', len(data), flags, fid, 0, 44, 0) + data


def group(label, recs):
    body = b''.join(recs)
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<IIHH', 0, 0, 0, 0) + body


def plugin_bytes(masters, groups, flags=0):
    head = sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800))
    for m in masters:
        head += sub(b'MAST', z(m)) + sub(b'DATA', struct.pack('<Q', 0))
    return b'TES4' + struct.pack('<IIIIHH', len(head), flags, 0, 0, 44, 0) + head + b''.join(groups)


def mgef(fid, archetype, base=1.0, level=0, assoc=0, text='It lasts <dur> seconds.'):
    b = bytearray(152)
    struct.pack_into('<f', b, 0x04, base)
    struct.pack_into('<I', b, 0x08, assoc)
    struct.pack_into('<I', b, 0x28, level)
    struct.pack_into('<I', b, 0x40, archetype)
    return record(b'MGEF', fid, [sub(b'EDID', z('Effect%x' % fid)), sub(b'DATA', bytes(b)), sub(b'DNAM', z(text))])


def spel(fid, name, cost, effects, perk=0, flags=1, extra=()):
    subs = [sub(b'EDID', z(name)), sub(b'OBND', bytes(12)), sub(b'FULL', z(name)),
            sub(b'MDOB', struct.pack('<I', 0x900)), sub(b'ETYP', struct.pack('<I', 0x901)), sub(b'DESC', z('')),
            sub(b'SPIT', struct.pack('<IIIfIIffI', cost, flags, 0, 0.5, 1, 0, 0, 0, perk))]
    for effect, magnitude, seconds in effects:
        subs += [sub(b'EFID', struct.pack('<I', effect)), sub(b'EFIT', struct.pack('<fII', magnitude, 7, seconds))]
    return record(b'SPEL', fid, subs + list(extra))


def book(fid, spell, teaches=0x04, flags=0):
    return record(b'BOOK', fid, [sub(b'EDID', z('Tome%x' % fid)),
                                 sub(b'DATA', struct.pack('<BBHIIf', teaches, 0, 0, spell, 10, 1.0))], flags)


SPELLS = {   # name: (id, record)
    'Familiar': spel(0x100, 'Familiar', 107, [(0x10, 0, 60), (0x11, 0, 60)], perk=0x50, flags=0),
    'Zombie': spel(0x101, 'Zombie', 103, [(0x12, 6, 60)]),
    'BoundSword': spel(0x102, 'BoundSword', 30, [(0x13, 0, 120), (0x14, 5, 20)]),
    'Atronach': spel(0x103, 'Atronach', 150, [(0x15, 0, 60)], perk=0x51),
    'Scripted': spel(0x104, 'Scripted', 200, [(0x16, 0, 45)], perk=0x51),
    'Thrall': spel(0x105, 'Thrall', 400, [(0x15, 0, 0)], perk=0x51),
    'Long': spel(0x106, 'Long', 400, [(0x15, 0, 600)], perk=0x51),
    'Untaught': spel(0x107, 'Untaught', 107, [(0x10, 0, 60)]),
    'Forgotten': spel(0x108, 'Forgotten', 107, [(0x10, 0, 60)]),
    'Oakflesh': spel(0x109, 'Oakflesh', 103, [(0x14, 40, 60)], perk=0x50),
    'Flames': spel(0x10a, 'Flames', 14, [(0x14, 8, 0)]),
    'Costly': spel(0x10b, 'Costly', 300, [(0x17, 40, 60)]),
    'Bomb': spel(0x10d, 'Bomb', 57, [(0x18, 0, 6)], perk=0x51),
    'Worked': spel(0x10c, 'Worked', 0, [(0x15, 0, 60)], perk=0x51, flags=0),
}
IDS = {name: struct.unpack_from('<I', raw, 12)[0] for name, raw in SPELLS.items()}
tmp = tempfile.mkdtemp(prefix='test-10542-learned-')
groups = [
    group(b'MGEF', [mgef(0x10, 18, 14.9, 0, 0x200), mgef(0x11, 18, 0.0, 0, 0x200, ''), mgef(0x12, 22), mgef(0x13, 17),
                    mgef(0x14, 0), mgef(0x15, 18, 10.0, 25, 0x200), mgef(0x16, 1, 1.0, 25, 0x200),
                    mgef(0x17, 0, 1.0, 25), mgef(0x18, 18, 101.0, 25, 0x200, 'It bursts after <5> seconds.')]),
    group(b'NPC_', [record(b'NPC_', 0x200, [sub(b'EDID', z('Wolf'))])]),
    group(b'PERK', [record(b'PERK', 0x50, [sub(b'EDID', z('ConjurationNovice00'))]),
                    record(b'PERK', 0x51, [sub(b'EDID', z('ConjurationApprentice25'))])]),
    group(b'SPEL', list(SPELLS.values())),
    group(b'BOOK', [book(0x300 + i, fid) for i, (name, fid) in enumerate(IDS.items())
                    if name not in ('Untaught', 'Forgotten')] +
          [book(0x340, IDS['Untaught'], teaches=0x01), book(0x341, IDS['Forgotten'])]),
]
later = [group(b'BOOK', [record(b'BOOK', 0x341, [], flags=blp.DELETED)]),
         # A later plugin's own copy of the Atronach: the one that must be copied.
         group(b'SPEL', [spel(0x103, 'AtronachLater', 160, [(0x15, 0, 90)], perk=0x51)])]
WANT = {b'BOOK', b'MGEF', b'NPC_', b'SPEL', b'PERK'}


def load(files):
    out = []
    for i, (name, masters, content) in enumerate(files):
        path = os.path.join(tmp, '%d-%s' % (len(files), name))
        with open(path, 'wb') as fh:
            fh.write(plugin_bytes(masters, content))
        out.append(blp.Plugin(path, name, i))
    return out


files = [('Master.esm', [], groups), ('Later.esp', ['Master.esm'], later)]
plugins = load(files)
win = blp.winners(plugins, WANT)
NONE = lambda s, k: {}
rows = {blp.edid_of(plugins, r['entry']): r for r in blp.learned_spells(plugins, win, win, NONE)}


def lengths(row):
    return [struct.unpack('<fII', b)[2] for t, b in row['pairs'] if t == b'EFIT']


def spit(row):
    return struct.unpack_from('<II', dict(row['pairs'])[b'SPIT'])


yes('L1 a familiar lasts 180 seconds, in both its effects', lengths(rows['Familiar']) == [180, 180])
yes('L1 the raised dead last 180 seconds', lengths(rows['Zombie']) == [180])
yes('L1 a bound sword lasts 180, and the effect beside it keeps its own 20', lengths(rows['BoundSword']) == [180, 20])
yes('L1 a Script effect that names a creature lasts 180', lengths(rows['Scripted']) == [180])
yes('L1 the copy a later plugin wins is the one changed', lengths(rows['AtronachLater']) == [180] and
    rows['AtronachLater']['lasts'] == [90] and 'Atronach' not in rows)
yes('L1 a thrall with no end and a summons of ten minutes are left', 'Thrall' not in rows and 'Long' not in rows)
yes('L1 a familiar that bursts in six seconds is left', 'Bomb' not in rows)
yes('L2 a spell no tome teaches is left', 'Untaught' not in rows)
yes('L2 a spell only a deleted tome teaches is left', 'Forgotten' not in rows)
yes('L3 a Novice spell over 50 costs 50, by its perk or by its effects',
    spit(rows['Familiar'])[0] == 50 and spit(rows['Oakflesh'])[0] == 50 and spit(rows['Zombie'])[0] == 50)
yes('L3 its own length is kept where it calls nothing', lengths(rows['Oakflesh']) == [60])
yes('L3 a Novice spell under 50 keeps its price', spit(rows['BoundSword'])[0] == 30 and 'Flames' not in rows)
yes('L3 a dear spell of a higher rank is left', 'Costly' not in rows)
yes('L4 a lengthened spell keeps the price its plugin set', spit(rows['AtronachLater'])[0] == 160)
yes('L4 and one the game priced keeps what its old length cost',
    spit(rows['Worked'])[0] == int(10.0 * 6.0 ** 1.1) and spit(rows['Worked'])[0] < blp.game_cost([(10.0, 0, 180)]))
yes('L4 every changed spell carries the Manual Cost flag', all(spit(r)[1] & 1 for r in rows.values()))

rn = blp.Renumber()
row = rows['AtronachLater']
blp.learned_spell_override(plugins, row, rn, lambda s, k: {})
rn.masters = ['master.esm']
fid, flags, data, entry = blp.learned_spell_override(plugins, row, rn, lambda s, k: {})
got, orig = blp.subrecords(data), blp.subrecords(plugins[entry.pi].data(entry))
yes('L5 it is the spell itself, by its own id', fid == 0x103 and entry is row['entry'])
yes('L5 only its length and price differ', [t for t, _ in got] == [t for t, _ in orig] and
    [t for (t, a), (_, b) in zip(got, orig) if a != b] == [b'EFIT'] and
    dict(got)[b'EFIT'][:8] == dict(orig)[b'EFIT'][:8])

made = []
for r in rows.values():
    made.append(blp.rec(b'SPEL', 0, r['entry'].fid & 0xFFFFFF, blp.pack_subrecords(r['pairs'])))
again = load(files + [('Last.esp', ['Master.esm'], [group(b'SPEL', made)])])
wins = blp.winners(again, WANT)
yes('L6 nothing is left to change in its own result', blp.learned_spells(again, wins, wins, NONE) == [])

yes('L7 the prices are the ones in the records',
    [blp.game_cost(x) for x in ([(15.0, 0, 60)], [(3.05, 0, 120)] * 2, [(3.15, 0, 120)] * 2, [(3.1, 0, 120)] * 2,
                                [(0.1, 100, 30)])] == [107, 92, 96, 94, 53])

src = plugins[0]
src.localised = True
yes('L8 a text in a string table is read from it',
    blp.effect_text(src, {b'DNAM': struct.pack('<I', 7)}, lambda s, k: {7: b'<dur>'} if k == 'dlstrings' else {}) == b'<dur>')
yes('L8 and an effect with no text has none', blp.effect_text(src, {b'DNAM': bytes(4)}, NONE) == b'')

print('')
print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
