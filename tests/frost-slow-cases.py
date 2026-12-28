"""
frost-slow-cases.py (run by tests/test-10536-frost-slow.js)

#10536. Frost slows whoever it strikes by a third, for the seconds its spell
says. Odin slowed by half through one script, and a frost weapon and a
vampire's ice storm by half through Skyrim's own value effect.
scripts/mods/Build-LastPlugin.py (item 15) gives all of them the one script
with the one number. This runs its two steps over made-up plugins:

  F1  the effects found are the winning ones with Odin's slow script or
      Apocalypse's and the two value effects, whoever wins them, and no other: not a slow poison,
      not a deleted one;
  F2  a script effect's copy differs from its winner only in its number and
      in the flag that ends an earlier slow;
  F3  a value effect's copy is a Script effect with that script, that number
      and the script's conditions after its own, its keyword, its delivery and
      its cost of nothing as they were;
  F4  what is not what was read stops the build and is named: a value effect
      that changes another value, has another name, another archetype, a script
      or a last condition joined to the next by OR, one with no MagicSlow
      keyword, a script that doesn't slow, a frost slow that is gone.

The two value effects are made up field for field as the main server's
Skyrim.esm and Dawnguard.esm have them, read on 28 Dec 2026 (#10620).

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

KEYWORD = 0x0B729E
RESISTED = struct.pack('<IfHHIIiI', 0x80000000, 100.0, 14, 0, 43, 0, 0, 0)[:32]


# Dawnguard's own: the one struck has no ActorTypeDragon keyword.
NO_DRAGON = struct.pack('<B3xfHHIIiIi', 0, 0.0, 560, 0, 0x035D59, 0, 0, 0, -1)[:32]


def sub(tag, body):
    return tag + struct.pack('<H', len(body)) + body


def z(text):
    return text.encode('ascii') + b'\0'


def ws(text):
    return struct.pack('<H', len(text)) + text.encode('ascii')


def record(tag, fid, subs, flags=0):
    data = b''.join(subs)
    return tag + struct.pack('<IIIIHH', len(data), flags, fid, 0, 44, 0) + data


def group(label, recs):
    body = b''.join(recs)
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<IIHH', 0, 0, 0, 0) + body


def plugin_bytes(masters, recs):
    head = sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800))
    for m in masters:
        head += sub(b'MAST', z(m)) + sub(b'DATA', struct.pack('<Q', 0))
    return b'TES4' + struct.pack('<IIIIHH', len(head), 0, 0, 0, 44, 0) + head + group(b'MGEF', recs)


def slow_script(points):
    """As Odin writes it, read on 27 Dec 2026: the two numbers it takes."""
    return struct.pack('<hhH', 5, 2, 1) + ws('ODN_Slow_Script') + struct.pack('<BH', 0, 2) + \
        ws('ODN_SpeedDelta') + struct.pack('<BBf', 4, 1, points) + \
        ws('ODN_WeightDelta') + struct.pack('<BBf', 4, 1, -0.01)


def apocalypse(points):
    """As Apocalypse writes the same script, read on 28 Dec 2026."""
    return struct.pack('<hhH', 5, 2, 1) + ws('WB_FrostSlow_Script') + struct.pack('<BH', 0, 2) + \
        ws('WB_WeightDelta') + struct.pack('<BBf', 4, 1, -0.01) + \
        ws('WB_SpeedDelta') + struct.pack('<BBf', 4, 1, points)


def effect(fid, edid, archetype, value, flags=0x10209807, vmad=b'', conditions=(), keyword=KEYWORD):
    """The subrecords, in their order, that both games' frost slows have."""
    data = bytearray(152)
    struct.pack_into('<If', data, 0, flags, 0.0)
    struct.pack_into('<Ii', data, 0x40, archetype, value)
    struct.pack_into('<II', data, 0x50, 1, 1)          # fire and forget, contact
    return record(b'MGEF', fid, [sub(b'EDID', z(edid))] + ([sub(b'VMAD', vmad)] if vmad else []) +
                  [sub(b'FULL', z('Slow')), sub(b'MDOB', struct.pack('<I', 0)), sub(b'KSIZ', struct.pack('<I', 1)),
                   sub(b'KWDA', struct.pack('<I', keyword)), sub(b'DATA', bytes(data)),
                   sub(b'SNDD', b''), sub(b'DNAM', z(''))] +
                  [sub(b'CTDA', c) for c in conditions])


def load(files):
    folder = tempfile.mkdtemp(prefix='test-10536-frost-')
    plugins = []
    for i, (name, data) in enumerate(files.items()):
        path = os.path.join(folder, name)
        with open(path, 'wb') as fh:
            fh.write(data)
        plugins.append(blp.Plugin(path, name, i))
    return plugins, blp.winners(plugins, {b'MGEF'})


def order(skyrim=None, dawnguard=None, odin=None):
    base = {0x0B729F: effect(0x0B729F, 'FrostSlowFFAimed', 34, 30),
            0x0B72A0: effect(0x0B72A0, 'FrostSlowFFContact', 34, 30),
            0x0B729D: effect(0x0B729D, 'FrostSlowConcAimed', 34, 30),
            0x073F25: effect(0x073F25, 'AlchDamageSpeed', 34, 30)}
    base.update(skyrim or {})
    vampire = {0x01014CC7: effect(0x01014CC7, 'DLC1FrostSlowFFAimed', 34, 30, conditions=[NO_DRAGON])}
    vampire.update(dawnguard or {})
    mod = {0x0B729F: effect(0x0B729F, 'ODN_Slow_Aimed', 1, -1, vmad=slow_script(-50.0), conditions=[RESISTED]),
           0x0B729D: effect(0x0B729D, 'ODN_Slow_Conc', 1, -1, vmad=slow_script(-50.0), flags=0x10209907),
           0x020347ED: effect(0x020347ED, 'ODN_IceNova_Slow', 1, -1, vmad=slow_script(-50.0)),
           0x021347ED: effect(0x021347ED, 'WB_Des_FrostSlowArea', 1, -1, vmad=apocalypse(-50.0)),
           0x020347EE: record(b'MGEF', 0x020347EE, [], flags=blp.DELETED)}
    mod.update(odin or {})
    return load({
        'Skyrim.esm': plugin_bytes([], [r for r in base.values() if r]),
        'Dawnguard.esm': plugin_bytes(['Skyrim.esm'], list(vampire.values())),
        'Odin.esp': plugin_bytes(['Skyrim.esm', 'Dawnguard.esm'], list(mod.values())),
    })


NONE = lambda src, kind: {}


def copy(plugins, win, entry):
    """As the plugin is built: names first, then numbers."""
    rn = blp.Renumber()
    blp.frost_slow_override(plugins, win, entry, rn, NONE)
    names = [p.name.lower() for p in plugins]
    rn.masters = sorted(rn.named, key=names.index)
    fid, flags, data, _ = blp.frost_slow_override(plugins, win, entry, rn, NONE)
    return fid, list(blp.subrecords(data)), list(blp.subrecords(plugins[entry.pi].data(entry)))


def stops(fn):
    try:
        fn()
    except SystemExit as x:
        return str(x)
    return ''


def u32(data, at):
    return struct.unpack_from('<I', data, at)[0]


# ---- F1
plugins, win = order()
found = {blp.edid_of(plugins, e): e for e in blp.frost_slow_effects(plugins, win)}
yes('F1 the slows found are the script ones and the two value ones, and no other',
    sorted(found) == ['DLC1FrostSlowFFAimed', 'FrostSlowFFContact', 'ODN_IceNova_Slow', 'ODN_Slow_Aimed',
                      'ODN_Slow_Conc', 'WB_Des_FrostSlowArea'])

# ---- F2
_, got, was = copy(plugins, win, found['ODN_Slow_Aimed'])
d, o = dict(got), dict(was)
yes('F2 its script takes a third of the speed', d[b'VMAD'] == slow_script(-33.0))
yes('F2 it ends an earlier slow', u32(d[b'DATA'], 0) == u32(o[b'DATA'], 0) | 0x100)
yes('F2 nothing else of it changes',
    [t for t, _ in got] == [t for t, _ in was] and d[b'DATA'][4:] == o[b'DATA'][4:] and
    all(d[t] == o[t] for t in o if t not in (b'VMAD', b'DATA')))
_, got, was = copy(plugins, win, found['WB_Des_FrostSlowArea'])
yes("F2 Apocalypse's takes a third of the speed too, and nothing else of its script changes",
    dict(got)[b'VMAD'] == apocalypse(-33.0))
_, got, was = copy(plugins, win, found['ODN_Slow_Conc'])
yes('F2 one with the flag already keeps it', dict(got)[b'DATA'] == dict(was)[b'DATA'])

# ---- F3
for name, own in (('FrostSlowFFContact', []), ('DLC1FrostSlowFFAimed', [NO_DRAGON])):
    _, got, was = copy(plugins, win, found[name])
    d, o = dict(got), dict(was)
    yes('F3 %s is a Script effect with the script and its number' % name,
        u32(d[b'DATA'], 0x40) == 1 and struct.unpack_from('<i', d[b'DATA'], 0x44)[0] == -1 and
        d[b'VMAD'] == slow_script(-33.0))
    yes('F3 %s has the script\'s conditions after its own (%d), and after everything else' % (name, len(own)),
        [t for t, _ in got if t != b'CTDA'] == [b'EDID', b'VMAD'] + [t for t, _ in was if t not in (b'EDID', b'CTDA')] and
        got[-len(own) - 1:] == [(b'CTDA', c) for c in own + [RESISTED]])
    yes('F3 %s ends an earlier slow, and costs and lands as it did' % name,
        u32(d[b'DATA'], 0) == u32(o[b'DATA'], 0) | 0x100 and d[b'DATA'][4:0x40] == o[b'DATA'][4:0x40] and
        d[b'DATA'][0x48:] == o[b'DATA'][0x48:])
    yes('F3 %s keeps its name and its keyword' % name, d[b'EDID'] == o[b'EDID'] and u32(d[b'KWDA'], 0) == KEYWORD)

# ---- F4
CONTACT = 0x0B72A0
for what, changed, said in [
        ('that changes another value', effect(CONTACT, 'FrostSlowFFContact', 34, 24), 'it changes actor value 24'),
        ('with another name', effect(CONTACT, 'SomethingElse', 34, 30), 'its editor id is SomethingElse'),
        ('of another archetype', effect(CONTACT, 'FrostSlowFFContact', 5, 30), 'its archetype is 5'),
        ('with a script of its own', effect(CONTACT, 'FrostSlowFFContact', 34, 30, vmad=struct.pack('<hhH', 5, 2, 0)),
         'it has a script'),
        ('whose last condition is an OR',
         effect(CONTACT, 'FrostSlowFFContact', 34, 30, conditions=[b'\x01' + NO_DRAGON[1:]]), 'joined to the next by OR'),
        ('without the keyword', effect(CONTACT, 'FrostSlowFFContact', 34, 30, keyword=0x100), 'no MagicSlow')]:
    ps, w = order(skyrim={CONTACT: changed})
    yes('F4 a value effect %s stops the build' % what,
        said in stops(lambda: copy(ps, w, w[(b'MGEF', ('skyrim.esm', CONTACT))])))
ps, w = order(odin={0x020347ED: effect(0x020347ED, 'ODN_IceNova_Slow', 1, -1, vmad=slow_script(50.0))})
yes('F4 a script that speeds somebody up stops the build',
    'does not say once by how much it slows' in stops(lambda: copy(ps, w, w[(b'MGEF', ('odin.esp', 0x0347ED))])))
ps, w = order(skyrim={CONTACT: None})
yes('F4 a frost slow that is gone stops the build',
    'The frost slow b72a0:skyrim.esm is gone' in stops(lambda: blp.frost_slow_effects(ps, w)))

print('%s  test-10536-frost-slow: %d passed, %d failed' % ('FAIL' if failed else 'PASS', passed, failed))
raise SystemExit(1 if failed else 0)
