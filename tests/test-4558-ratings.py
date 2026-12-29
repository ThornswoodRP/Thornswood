"""
test-4558-ratings.py

#4558. The crafting comparison found the riekling pieces of Playable
Rieklings.esp rated far over anything a smith makes of their kind, and
Patrick picked A on 28 Dec 2026 (q-4558-riekling-gear): the fur set and the
bone club match the best a novice smith makes, the Chief set is master work
and matches the best a master smith makes. scripts/mods/Build-LastPlugin.py
gives each piece that game/data/last-plugin-policy.json ratings names its
rating or damage in Thornswood-Last.esp. This runs its steps over made-up
plugins:

  R1  the piece read is the copy that wins the load order; a piece no plugin
      has, one won by a plugin nothing is copied from, one named twice, one
      in armourMaterials too, one naming both a rating and a damage or
      neither, a damage that is not a whole number, and one that already has
      what it is given stop the build;
  R2  an armour copy carries the rating times 100 in DNAM, a weapon copy the
      damage at byte 8 of DATA, and every other field is its own bytes, its
      form ids renumbered;
  R3  a weapon with a field this does not know how to copy (DEST) stops it,
      and the weapons are a group the plugin writes;
  R4  the policy names the seven pieces Patrick's answer covers and the crown, each once,
      at the rating or damage it gives, and the Chief set's two recipes are
      master in records/recipe-owners.json.

Read only, apart from its own temporary folder.
"""

import importlib.util
import json
import os
import struct
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOL = os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py')
POLICY = os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json')
OWNERS = os.path.join(ROOT, 'records', 'recipe-owners.json')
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


def plugin_bytes(masters, groups):
    head = sub(b'HEDR', struct.pack('<fII', 1.7, 0, 0x800))
    for m in masters:
        head += sub(b'MAST', z(m)) + sub(b'DATA', struct.pack('<Q', 0))
    return b'TES4' + struct.pack('<IIIIHH', len(head), 0, 0, 0, 44, 0) + head + b''.join(groups)


def armo(fid, edid, rating):
    return record(b'ARMO', fid, [sub(b'EDID', z(edid)), sub(b'FULL', z(edid)),
                                 sub(b'BOD2', struct.pack('<II', 4, 0)),
                                 sub(b'KSIZ', struct.pack('<I', 1)), sub(b'KWDA', struct.pack('<I', 0x100)),
                                 sub(b'INDX', struct.pack('<H', 0)), sub(b'MODL', struct.pack('<I', 0x00000A01)),
                                 sub(b'DATA', struct.pack('<If', 10, 6.0)),
                                 sub(b'DNAM', struct.pack('<i', rating * 100))])


def weap(fid, edid, damage, extra=()):
    return record(b'WEAP', fid, [sub(b'EDID', z(edid)), sub(b'OBND', b'\0' * 12), sub(b'FULL', z(edid)),
                                 sub(b'MODL', z('weapons\\riekling\\club.nif')),
                                 sub(b'ETYP', struct.pack('<I', 0x00000B01)),
                                 sub(b'KSIZ', struct.pack('<I', 1)), sub(b'KWDA', struct.pack('<I', 0x100)),
                                 sub(b'INAM', struct.pack('<I', 0x00000B02)),
                                 sub(b'DATA', struct.pack('<IfH', 25, 9.0, damage)),
                                 sub(b'DNAM', b'\x04' + b'\0' * 99),
                                 sub(b'CRDT', struct.pack('<HHfB3sII', 3, 0, 1.0, 1, b'\0\0\0', 0, 0x00000B03) +
                                     struct.pack('<I', 0)),
                                 sub(b'VNAM', struct.pack('<I', 1))] + list(extra))


tmp = tempfile.mkdtemp(prefix='test-4558-ratings-')
files = {
    'Master.esm': plugin_bytes([], [
        group(b'ARMO', [armo(0x200, 'FurCuirass', 50), armo(0x201, 'Plain', 20)]),
        group(b'WEAP', [weap(0x300, 'BoneClub', 15), weap(0x301, 'Breakable', 15, [sub(b'DEST', b'\0' * 8)])]),
    ]),
    'Later.esp': plugin_bytes(['Master.esm'], [
        group(b'ARMO', [armo(0x00000200, 'FurCuirass', 50)]),
        group(b'WEAP', [weap(0x00000300, 'BoneClub', 15)]),
    ]),
    'Blocked.esp': plugin_bytes(['Master.esm'], [
        group(b'ARMO', [armo(0x01000900, 'Blocked', 40)]),
    ]),
}
plugins = []
for i, name in enumerate(['Master.esm', 'Later.esp', 'Blocked.esp']):
    path = os.path.join(tmp, name)
    with open(path, 'wb') as fh:
        fh.write(files[name])
    plugins.append(blp.Plugin(path, name, i))
win = blp.winners(plugins, {b'ARMO', b'WEAP'})
blocked = {'blocked.esp'}


def stops(fn):
    try:
        fn()
    except SystemExit as x:
        return str(x)
    return ''


def policy(*rows, materials=()):
    return {'ratings': {'pieces': list(rows)},
            'armourMaterials': {'pieces': [{'armour': a, 'keyword': 'ArmorMaterialHide'} for a in materials]}}


# ---- R1
got = blp.rating_entries(policy({'record': '200:Master.esm', 'rating': 35}, {'record': '300:Master.esm', 'damage': 9}),
                         plugins, win, blocked)
yes('R1 the pieces read are the copies the later plugin wins',
    len(got) == 2 and all(plugins[e.pi].name == 'Later.esp' for e, _ in got) and
    [e.tag for e, _ in got] == [b'ARMO', b'WEAP'])
for what, rows, mats, says in [
        ('a piece no plugin has', [{'record': '2ff:Master.esm', 'rating': 9}], (), 'has no winning ARMO record'),
        ('a piece a never-copied plugin wins', [{'record': '900:Blocked.esp', 'rating': 9}], (), 'which nothing is copied from'),
        ('a piece named twice', [{'record': '200:Master.esm', 'rating': 9}, {'record': '200:Master.esm', 'rating': 8}], (), 'is named twice'),
        ('a piece in armourMaterials too', [{'record': '200:Master.esm', 'rating': 9}], ('200:Master.esm',), 'in armourMaterials as well'),
        ('a row with a rating and a damage', [{'record': '200:Master.esm', 'rating': 9, 'damage': 9}], (), 'both a rating and a damage'),
        ('a row with neither', [{'record': '200:Master.esm'}], (), 'no rating and no damage'),
        ('a damage that is not a whole number', [{'record': '300:Master.esm', 'damage': 8.5}], (), 'is not a whole number'),
        ('a piece that already has its rating', [{'record': '201:Master.esm', 'rating': 20}], (), 'already has 2000')]:
    yes('R1 ' + what + ' stops the build', says in stops(lambda: blp.rating_entries(policy(*rows, materials=mats), plugins, win, blocked)))

# ---- R2: built as the plugin builds it, names first, then numbers.
rn = blp.Renumber()
for e, row in got:
    blp.rated_record(plugins[e.pi], e, rn, lambda s, k: {}, row, 'test')
rn.masters = sorted(rn.named, key=lambda n: ['master.esm', 'later.esp'].index(n))
(ae, arow), (we, wrow) = got
apairs = blp.rated_record(plugins[ae.pi], ae, rn, lambda s, k: {}, arow, 'test')
wpairs = blp.rated_record(plugins[we.pi], we, rn, lambda s, k: {}, wrow, 'test')
aorig = blp.subrecords(plugins[ae.pi].data(ae))
worig = blp.subrecords(plugins[we.pi].data(we))
yes('R2 the armour copy carries its rating times 100 in DNAM', struct.unpack('<i', dict(apairs)[b'DNAM'])[0] == 3500)
yes('R2 the weapon copy carries its damage at byte 8 of DATA, its value and weight kept',
    struct.unpack('<IfH', dict(wpairs)[b'DATA']) == (25, 9.0, 9))
yes('R2 every other armour field is its own, in its own order',
    [(t, b) for t, b in apairs if t != b'DNAM'] == [(t, b) for t, b in aorig if t != b'DNAM'])
yes('R2 every other weapon field is its own, in its own order, its form ids in this plugin\'s numbering',
    [(t, b) for t, b in wpairs if t != b'DATA'] == [(t, b) for t, b in worig if t != b'DATA'] and
    struct.unpack_from('<I', dict(wpairs)[b'CRDT'], 16)[0] == 0x00000B03)

# ---- R3
breakable = win[(b'WEAP', ('master.esm', 0x301))]
yes('R3 a weapon field it does not know (DEST) stops the build',
    'carries DEST' in stops(lambda: blp.rated_record(plugins[breakable.pi], breakable, blp.Renumber(),
                                                     lambda s, k: {}, {'record': '301:Master.esm', 'damage': 9}, 'test')))
made = {'achr': [], 'refr': [], 'qust': [], 'lctn': [], 'cobj': [], 'alch': [], 'cell': {}, 'wrld': {},
        'armo': [(rn.one(plugins[ae.pi], ae.fid, 'test'), ae.flags, blp.pack_subrecords(apairs), ae)],
        'weap': [(rn.one(plugins[we.pi], we.fid, 'test'), we.flags, blp.pack_subrecords(wpairs), we)]}
built = blp.write_plugin(made, ['Master.esm', 'Later.esp'], plugins, rn)
recipe, _ = blp.make_recipe(built, made, plugins)
back = blp.read_plugin(built, blp.PLUGIN, 3)
wrote = {e.tag: dict(blp.subrecords(back.data(e))) for e in back.walk({b'ARMO', b'WEAP'})}
yes('R3 weapons are a group the plugin writes, and the built plugin carries both copies at what they are given',
    b'WEAP' in blp.GROUP_ORDER and struct.unpack_from('<H', wrote[b'WEAP'][b'DATA'], 8)[0] == 9 and
    struct.unpack('<i', wrote[b'ARMO'][b'DNAM'])[0] == 3500 and
    blp.last_recipe.apply(recipe, lambda name: next(pl.buf for pl in plugins if pl.name == name), lambda _: None) == built)

# ---- R4: the policy as committed.
with open(POLICY, encoding='utf-8') as fh:
    real = json.load(fh).get('ratings', {})
want = {'19f5f:Playable Rieklings.esp': ('rating', 35), '19f62:Playable Rieklings.esp': ('rating', 16),
        '19f60:Playable Rieklings.esp': ('rating', 9), '19f61:Playable Rieklings.esp': ('rating', 9),
        '9b8a4:Playable Rieklings.esp': ('damage', 9), '19f71:Playable Rieklings.esp': ('rating', 46),
        '19f6a:Playable Rieklings.esp': ('rating', 16.5),
        # The one-of-a-kind crown is no stronger than a smith's best helmet (#8114).
        'da750:Skyrim.esm': ('rating', 22)}
pieces = real.get('pieces', [])
have = {}
for row in pieces:
    have[row['record']] = ('rating', row['rating']) if 'rating' in row else ('damage', row.get('damage'))
yes('R4 the policy names the seven pieces of Patrick\'s answer and the crown, each once, at what it gives',
    real.get('issue') == 4558 and len(pieces) == len(have) == 8 and have == want and
    'q-4558-riekling-gear' in real.get('why', ''))
with open(OWNERS, encoding='utf-8') as fh:
    ranks = json.load(fh)['rank']
yes('R4 the Chief set\'s two recipes are master work',
    all(ranks.get(k, {}).get('Rank') == 'master' for k in ('RecipeArmorRieklingChiefCuirassAlt', 'RecipeArmorRieklingChiefHelmet')))

print('')
print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
