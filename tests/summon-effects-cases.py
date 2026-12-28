"""
summon-effects-cases.py (run by tests/test-9538-summon-effects.js)

#9538. A summoned creature was only ever each game's own: Skyrim's
SummonCreature effect makes it in the caster's game, the server never hears
of it, and the engine's world cleaner takes it out again, so it flashed and
went. The server now makes the creature (game/gamemode/summons.ts), and
scripts/mods/Build-LastPlugin.py (item 12) turns every summoning effect into
a Script effect that makes nothing in anybody's game. This runs its two steps
over made-up plugins:

  S1  the effects found are the winning ones whose archetype is
      SummonCreature and that name their creature; one a later plugin made
      something else, a fire effect, a deleted one and one that names no
      creature (#9871: Dawnguard's werewolf howl, whose script places its
      wolves) are left;
  S2  the copy differs from its winner only in its archetype, Script, with
      its creature kept and every form id in its DATA, sounds, keywords and
      menu object in this plugin's numbering;
  S3  a localised description is read from whichever of the three string
      tables has its id, and an id none or two have stops the build;
  S4  a DATA of the wrong size, and a field it does not know, stop the build;
  S5  the gamemode's summons block reads the creature off a Script effect,
      as this leaves it (game/gamemode/summons.ts, creatureOf).

Read only, apart from its own temporary folder.
"""

import importlib.util
import os
import re
import struct
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOL = os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py')
SUMMONS = os.path.join(ROOT, 'game', 'gamemode', 'summons.ts')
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


def mgef_data(archetype, assoc, projectile=0, art=0, size=152):
    b = bytearray(size)
    struct.pack_into('<I', b, 0x00, 0x00000400)
    struct.pack_into('<f', b, 0x04, 15.0)
    struct.pack_into('<I', b, 0x08, assoc)
    struct.pack_into('<i', b, 0x0C, 19)          # Conjuration
    struct.pack_into('<i', b, 0x10, -1)
    struct.pack_into('<I', b, 0x40, archetype)
    struct.pack_into('<i', b, 0x44, -1)
    if size >= 0x4C:
        struct.pack_into('<I', b, 0x48, projectile)
    if size >= 0x60:
        struct.pack_into('<I', b, 0x5C, art)
    return bytes(b)


def mgef(fid, edid, data, extra=()):
    return record(b'MGEF', fid, [sub(b'EDID', z(edid)), sub(b'FULL', z(edid)),
                                 sub(b'KSIZ', struct.pack('<I', 1)), sub(b'KWDA', struct.pack('<I', 0x300)),
                                 sub(b'DATA', data),
                                 sub(b'SNDD', struct.pack('<II', 0, 0x400) + struct.pack('<II', 3, 0x401)),
                                 sub(b'DNAM', z('Summons a creature for <dur> seconds.'))] + list(extra))


tmp = tempfile.mkdtemp(prefix='test-9538-summon-')
files = {
    'Master.esm': plugin_bytes([], [
        group(b'MGEF', [mgef(0x100, 'SummonDremora', mgef_data(18, 0x200, 0x500, 0x600)),
                        mgef(0x101, 'FireDamage', mgef_data(0, 0)),
                        mgef(0x102, 'SummonLater', mgef_data(18, 0x201)),
                        mgef(0x103, 'SummonGone', mgef_data(18, 0x200)),
                        mgef(0x104, 'SummonOdd', mgef_data(18, 0x200, size=120)),
                        mgef(0x105, 'SummonBroken', mgef_data(18, 0x200), [sub(b'XXXY', b'\0' * 4)]),
                        mgef(0x106, 'SummonByScript', mgef_data(18, 0))]),
        group(b'NPC_', [record(b'NPC_', 0x200, [sub(b'EDID', z('Dremora'))]),
                        record(b'NPC_', 0x201, [sub(b'EDID', z('Atronach'))])]),
    ]),
    # A later plugin: wins SummonDremora with its own projectile and art,
    # turns SummonLater into a fire effect and deletes SummonGone.
    'Later.esp': plugin_bytes(['Master.esm'], [
        group(b'MGEF', [mgef(0x00000100, 'SummonDremora', mgef_data(18, 0x00000200, 0x01000800, 0x01000801)),
                        mgef(0x00000102, 'SummonLater', mgef_data(0, 0)),
                        record(b'MGEF', 0x00000103, [], flags=blp.DELETED)]),
    ]),
}
plugins = []
for i, name in enumerate(['Master.esm', 'Later.esp']):
    path = os.path.join(tmp, name)
    with open(path, 'wb') as fh:
        fh.write(files[name])
    plugins.append(blp.Plugin(path, name, i))
win = blp.winners(plugins, {b'MGEF'})


def stops(fn):
    try:
        fn()
    except SystemExit as x:
        return str(x)
    return ''


# ---- S1
found = blp.summon_effects(plugins, win)
names = [blp.edid_of(plugins, e) for e in found]
yes('S1 the winning summoning effects are found, and only those',
    names == ['SummonDremora', 'SummonOdd', 'SummonBroken'])
yes('S1 the one found is the copy the later plugin wins', plugins[found[0].pi].name == 'Later.esp')

# ---- S2: built as the plugin builds it, names first, then numbers.
e = found[0]
rn = blp.Renumber()
blp.summon_override(plugins, e, rn, lambda s, k: {})
rn.masters = sorted(rn.named, key=lambda n: ['master.esm', 'later.esp'].index(n))
fid, flags, data, entry = blp.summon_override(plugins, e, rn, lambda s, k: {})
got = blp.subrecords(data)
orig = blp.subrecords(plugins[e.pi].data(e))
d, o = dict(got), dict(orig)
yes('S2 its masters are the plugins it names', rn.masters == ['master.esm', 'later.esp'])
yes('S2 it is the effect itself, by its own id', fid == 0x00000100 and entry is e)
yes('S2 its archetype is Script', struct.unpack_from('<I', d[b'DATA'], 0x40)[0] == 1)
yes('S2 its creature is kept', struct.unpack_from('<I', d[b'DATA'], 0x08)[0] == 0x00000200)
yes('S2 its projectile and casting art are in this plugin\'s numbering',
    struct.unpack_from('<II', d[b'DATA'], 0x48) == (0x01000800, 0) and
    struct.unpack_from('<I', d[b'DATA'], 0x5C)[0] == 0x01000801)
yes('S2 every other byte of its DATA is its own',
    d[b'DATA'][:0x40] == o[b'DATA'][:0x40] and d[b'DATA'][0x44:] == o[b'DATA'][0x44:])
yes('S2 every other field is its own, in its own order',
    [t for t, _ in got] == [t for t, _ in orig] and
    all(d[t] == o[t] for t in (b'EDID', b'FULL', b'KSIZ', b'KWDA', b'SNDD', b'DNAM')))

# ---- S3: a localised description, from whichever table has it.
src = plugins[0]
src.localised = True
fire = win[(b'MGEF', ('master.esm', 0x101))]
pairs = [(t, struct.pack('<I', 7) if t in (b'FULL', b'DNAM') else b) for t, b in blp.subrecords(src.data(fire))]


def tables(found_in):
    def strings(s, kind):
        return {7: b'Summon'} if kind in found_in else {}
    return strings


copied = dict(blp.copy_record(src, fire, blp.Renumber(), tables(('strings',)), 'test',
                              [(t, b) for t, b in pairs if t != b'DNAM'] + [(b'DNAM', struct.pack('<I', 7))]))
yes('S3 a name is read from the strings table', copied[b'FULL'] == b'Summon\x00')
for kind in ('strings', 'dlstrings', 'ilstrings'):
    one = dict(blp.copy_record(src, fire, blp.Renumber(), tables((kind,)), 'test',
                               [(b'DNAM', struct.pack('<I', 7))]))
    yes('S3 a description is read from the %s table' % kind, one[b'DNAM'] == b'Summon\x00')
yes('S3 a description no table has stops the build',
    'which 0 of Master.esm' in stops(lambda: blp.copy_record(src, fire, blp.Renumber(), tables(()), 'test',
                                                            [(b'DNAM', struct.pack('<I', 7))])))
yes('S3 a description two tables have stops the build',
    'which 2 of Master.esm' in stops(lambda: blp.copy_record(src, fire, blp.Renumber(),
                                                            tables(('strings', 'ilstrings')), 'test',
                                                            [(b'DNAM', struct.pack('<I', 7))])))
src.localised = False

# ---- S4
odd = [x for x in found if blp.edid_of(plugins, x) == 'SummonOdd'][0]
yes('S4 a DATA of the wrong size stops the build',
    'is not a summon of a creature' in stops(lambda: blp.summon_override(plugins, odd, blp.Renumber(),
                                                                        lambda s, k: {})))
broken = [x for x in found if blp.edid_of(plugins, x) == 'SummonBroken'][0]
yes('S4 a field it does not know stops the build',
    'carries XXXY' in stops(lambda: blp.summon_override(plugins, broken, blp.Renumber(), lambda s, k: {})))

# ---- S5
with open(SUMMONS, encoding='utf-8') as fh:
    text = fh.read()
yes('S5 the summons block reads the archetype and creature at the offsets this writes',
    'u32(data, 0x40)' in text and 'u32(data, 0x08)' in text and
    re.search(r'SCRIPT = %d, SUMMON_CREATURE = %d' % (blp.SCRIPT_EFFECT, blp.SUMMON_CREATURE), text) is not None)
yes('S5 and the plugin puts the effects in a group the game reads', b'MGEF' in blp.GROUP_ORDER)

print('%s  test-9538-summon-effects: %d passed, %d failed' % ('FAIL' if failed else 'PASS', passed, failed))
raise SystemExit(1 if failed else 0)
