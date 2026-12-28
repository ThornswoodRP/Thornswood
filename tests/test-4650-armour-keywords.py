"""
test-4650-armour-keywords.py

#4650. A craftable armour piece with no material keyword sits under the
crafting menu's Armour header in no group, and the warmth table reads it as
cloth. scripts/mods/Build-LastPlugin.py gives each piece that
game/data/last-plugin-policy.json armourMaterials names its material keyword
in Thornswood-Last.esp. This runs its three steps over made-up plugins:

  K1  a keyword is found by its editor id, as the one KYWD record that has
      it; a name no record has, or two records have, stops the build;
  K2  the piece read is the copy that wins the load order; a piece no plugin
      has, one won by a plugin nothing is copied from, one named twice and
      one that already carries its keyword stop the build;
  K3  the copy carries every keyword it had, in this plugin's numbering, and
      the new one after them, with KSIZ counting them, and keeps every other
      field: its addon (MODL) renumbered, its alternate textures (MO2S)
      renumbered, its own bytes the same;
  K4  a piece with a field this does not know how to copy (DEST) stops it;
  K5  the policy names the 55 pieces measured on 7 Dec 2026, each once, by
      the plugin its record is from, each with a keyword the crafting menu
      config files in an armour group;
  K6  a piece armourRatings names is copied whole with that rating and no
      other change, and one no plugin has, one named twice, one a
      never-copied plugin wins and one armourMaterials names stop the build.

Read only, apart from its own temporary folder.
"""

import importlib.util
import json
import os
import struct
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOL = os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py')
POLICY = os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json')
CONFIG = os.path.join(ROOT, 'game', 'ours', 'Data', 'SKSE', 'Plugins', 'CraftingCategories',
                      'Thornswood-Content.json')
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


def kw(fid, edid):
    return record(b'KYWD', fid, [sub(b'EDID', z(edid))])


def armo(fid, edid, name, keywords, extra=(), texture=0x00000D11):
    return record(b'ARMO', fid, [sub(b'EDID', z(edid)), sub(b'FULL', z(name)),
                                 sub(b'MOD2', z('armor\\fur\\m\\cuirass_go.nif')),
                                 sub(b'MO2S', struct.pack('<I', 1) + struct.pack('<I', 5) + b'Fur01' +
                                     struct.pack('<II', texture, 0)),
                                 sub(b'BOD2', struct.pack('<II', 4, 1)),
                                 sub(b'KSIZ', struct.pack('<I', len(keywords))),
                                 sub(b'KWDA', b''.join(struct.pack('<I', k) for k in keywords)),
                                 sub(b'INDX', struct.pack('<H', 0)),
                                 sub(b'MODL', struct.pack('<I', 0x00000A01)),
                                 sub(b'DATA', struct.pack('<If', 10, 6.0)),
                                 sub(b'DNAM', struct.pack('<I', 2000))] + list(extra))


tmp = tempfile.mkdtemp(prefix='test-4650-kw-')
files = {
    # The first master: the keywords and the piece as it ships.
    'Master.esm': plugin_bytes([], [
        group(b'KYWD', [kw(0x100, 'ArmorLight'), kw(0x101, 'ArmorMaterialHide'),
                        kw(0x102, 'ArmorMaterialLeather'), kw(0x103, 'Twice')]),
        group(b'ARMO', [armo(0x200, 'FurCuirass', 'Fur Armor', [0x100]),
                        armo(0x201, 'HideCuirass', 'Hide Armor', [0x100, 0x101]),
                        armo(0x202, 'Breakable', 'Breakable', [0x100], [sub(b'DEST', b'\0' * 8)])]),
    ]),
    # A later plugin: wins the fur armour with one more keyword of its own,
    # carries a second keyword named Twice, and a never-copied plugin's piece.
    'Later.esp': plugin_bytes(['Master.esm'], [
        group(b'KYWD', [kw(0x01000800, 'Survival_ArmorWarm'), kw(0x01000801, 'Twice')]),
        group(b'ARMO', [armo(0x00000200, 'FurCuirass', 'Fur Armor', [0x00000100, 0x01000800], texture=0x01000D11)]),
    ]),
    'Blocked.esp': plugin_bytes(['Master.esm'], [
        group(b'ARMO', [armo(0x01000900, 'BlockedCuirass', 'Blocked', [0x00000100])]),
    ]),
}
plugins = []
for i, name in enumerate(['Master.esm', 'Later.esp', 'Blocked.esp']):
    path = os.path.join(tmp, name)
    with open(path, 'wb') as fh:
        fh.write(files[name])
    plugins.append(blp.Plugin(path, name, i))
win = blp.winners(plugins, {b'ARMO'})
blocked = {'blocked.esp'}


def stops(fn):
    try:
        fn()
    except SystemExit as x:
        return str(x)
    return ''


# ---- K1
ids = blp.keyword_ids(plugins, ['ArmorMaterialHide', 'Survival_ArmorWarm'], blocked)
yes('K1 a keyword is found by its editor id in the plugin that has it',
    ids == {'ArmorMaterialHide': ('master.esm', 0x101), 'Survival_ArmorWarm': ('later.esp', 0x800)})
yes('K1 a keyword no record has stops the build',
    'Missing is the editor id of 0 keywords' in stops(lambda: blp.keyword_ids(plugins, ['Missing'], blocked)))
yes('K1 a keyword two records have stops the build',
    'Twice is the editor id of 2 keywords' in stops(lambda: blp.keyword_ids(plugins, ['Twice'], blocked)))


# ---- K2
def policy(*rows):
    return {'armourMaterials': {'pieces': [{'armour': a, 'name': n, 'keyword': k} for a, n, k in rows]}}


got = blp.armour_material_entries(policy(('200:Master.esm', 'Fur Armor', 'ArmorMaterialHide')), plugins, win, blocked)
yes('K2 the piece read is the copy the later plugin wins',
    len(got) == 1 and plugins[got[0][0].pi].name == 'Later.esp' and got[0][2] == ('master.esm', 0x101))
yes('K2 a piece no plugin has stops the build',
    'has no winning armour record' in stops(lambda: blp.armour_material_entries(
        policy(('2ff:Master.esm', 'Nothing', 'ArmorMaterialHide')), plugins, win, blocked)))
yes('K2 a piece a never-copied plugin wins stops the build',
    'which nothing is copied from' in stops(lambda: blp.armour_material_entries(
        policy(('900:Blocked.esp', 'Blocked', 'ArmorMaterialHide')), plugins, win, blocked)))
yes('K2 a piece named twice stops the build',
    'is named twice' in stops(lambda: blp.armour_material_entries(
        policy(('200:Master.esm', 'Fur Armor', 'ArmorMaterialHide'),
               ('200:Master.esm', 'Fur Armor', 'ArmorMaterialLeather')), plugins, win, blocked)))
yes('K2 a piece that already carries its keyword stops the build',
    'already carries ArmorMaterialHide' in stops(lambda: blp.armour_material_entries(
        policy(('201:Master.esm', 'Hide Armor', 'ArmorMaterialHide')), plugins, win, blocked)))

# ---- K3: built as the plugin builds it, names first, then numbers.
e, row, kwid = got[0]
src = plugins[e.pi]
rn = blp.Renumber()
blp.armour_with_keyword(src, e, rn, lambda s, k: {}, kwid, 'test')
rn.masters = sorted(rn.named, key=lambda n: ['master.esm', 'later.esp'].index(n))
pairs = blp.armour_with_keyword(src, e, rn, lambda s, k: {}, kwid, 'test')
d = dict(pairs)
yes('K3 its masters are the plugins it names', rn.masters == ['master.esm', 'later.esp'])
yes('K3 it keeps its keywords in this plugin\'s numbering and adds the material after them',
    struct.unpack('<3I', d[b'KWDA']) == (0x00000100, 0x01000800, 0x00000101))
yes('K3 KSIZ counts the three', struct.unpack('<I', d[b'KSIZ'])[0] == 3)
yes('K3 its addon and alternate texture are renumbered',
    struct.unpack('<I', d[b'MODL'])[0] == 0x00000A01 and d[b'MO2S'][-8:-4] == struct.pack('<I', 0x01000D11))
orig = dict(blp.subrecords(src.data(e)))
yes('K3 every other field is its own bytes',
    all(d[t] == orig[t] for t in (b'EDID', b'FULL', b'MOD2', b'BOD2', b'INDX', b'DATA', b'DNAM')) and
    [t for t, _ in pairs] == [t for t, _ in blp.subrecords(src.data(e))])

# ---- K4
breakable = win[(b'ARMO', ('master.esm', 0x202))]
yes('K4 a field it does not know (DEST) stops the build',
    'carries DEST' in stops(lambda: blp.armour_with_keyword(plugins[breakable.pi], breakable, blp.Renumber(),
                                                            lambda s, k: {}, ('master.esm', 0x101), 'test')))

# ---- K5: the policy as committed.
with open(POLICY, encoding='utf-8') as fh:
    real = json.load(fh).get('armourMaterials', {})
pieces = real.get('pieces', [])
with open(CONFIG, encoding='utf-8') as fh:
    cfg = json.load(fh)
grouped = {k for c in cfg['categories'].values() if c.get('section') == '$TW_ARMOUR' for k in c['keywords']}
yes('K5 the policy names the 55 pieces measured on 7 Dec 2026 (%d)' % len(pieces), len(pieces) == 55)
yes('K5 each piece is named once', len({r['armour'].lower() for r in pieces}) == len(pieces))
yes('K5 no piece is named by an Update.esm record or a Creation Club one',
    all(r['armour'].split(':', 1)[1].lower() not in ('update.esm',) and
        not r['armour'].split(':', 1)[1].lower().startswith('cc') for r in pieces))
bad = sorted({r['keyword'] for r in pieces} - grouped)
yes('K5 every keyword given is one the crafting menu files in an armour group' + (': ' + ', '.join(bad) if bad else ''),
    not bad)

# ---- K6: a piece's rating.
def rated(*rows):
    return dict(policy(('201:Master.esm', 'Hide Armor', 'ArmorMaterialLeather')),
                armourRatings={'pieces': [{'armour': a, 'name': 'x', 'rating': r} for a, r in rows]})


got = blp.armour_rating_entries(rated(('200:Master.esm', 22)), plugins, win, blocked)
rn = blp.Renumber()
blp.armour_with_rating(src, got[0][0], rn, lambda s, k: {}, 22, 'test')
rn.masters = sorted(rn.named, key=lambda n: ['master.esm', 'later.esp'].index(n))
pairs = blp.armour_with_rating(src, got[0][0], rn, lambda s, k: {}, 22, 'test')
yes('K6 the piece protects as the policy says', dict(pairs)[b'DNAM'] == struct.pack('<I', 2200))
yes('K6 and every other field of its own is as it was',
    [t for t, _ in pairs] == [t for t, _ in blp.subrecords(src.data(e))] and
    all(dict(pairs)[t] == orig[t] for t in (b'EDID', b'FULL', b'MOD2', b'BOD2', b'INDX', b'DATA')))
for rows, why in (([('2ff:Master.esm', 22)], 'has no winning armour record'), ([('200:Master.esm', 22)] * 2, 'is named twice'),
                  ([('201:Master.esm', 22)], 'is named twice'), ([('900:Blocked.esp', 22)], 'which nothing is copied from'),
                  ([('200:Master.esm', 0)], 'has no whole rating')):
    yes('K6 %s, which %s, stops the build' % (rows[0][0], why),
        why in stops(lambda: blp.armour_rating_entries(rated(*rows), plugins, win, blocked)))

for name in files:
    os.remove(os.path.join(tmp, name))
os.rmdir(tmp)
print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
