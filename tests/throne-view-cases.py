"""
throne-view-cases.py

#7468 (Patrick, 6 Dec 2026, B on q-7468-throne-view: a person seated on the
Windhelm throne can look around). Measured on Dev 1.3.173 on 5 Dec: on the
throne the view stayed fixed in Skyrim's furniture camera, while the same
mouse movement turned it standing and on an ordinary chair. The throne's
record carries FurnitureForce3rdPerson and the chair does not, so
scripts/mods/Build-LastPlugin.py writes the throne into Thornswood-Last.esp
without that one keyword (the policy's furnitureKeywordsRemoved). This holds
that part on small records made here, without the game:

  1  the policy names the Windhelm throne and takes off only
     FurnitureForce3rdPerson, keeping FurnitureSpecial and isJarlChair;
  2  furniture_keywords takes the keyword out of KWDA, sets KSIZ to the
     count left, and leaves every other subrecord as it was, in order;
  3  a seat that does not carry the keyword, has no keyword list, or counts
     its keywords wrong stops the build;
  4  the copy of the throne's real subrecords goes through copy_record, so
     every subrecord Skyrim's throne carries is one the builder knows, and
     KNAM and the keywords are renumbered;
  5  the plugin's groups put FURN after ACTI and before ALCH, Skyrim's order.

    python tests/throne-view-cases.py

tests/test-7468-throne-view.js runs it on the build check.

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import json
import os
import struct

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


FURN_SPECIAL, JARL_CHAIR, FORCE_3RD = 0x6E9C7, 0x10651B, 0xA56D8

# 1
with open(os.path.join(ROOT, 'game', 'data', 'last-plugin-policy.json'), encoding='utf-8') as f:
    policy = json.load(f)
rows = (policy.get('furnitureKeywordsRemoved') or {}).get('furniture', [])
yes('1 the policy names the Windhelm throne and takes off only FurnitureForce3rdPerson',
    rows == [{'furniture': '10f636:Skyrim.esm', 'edid': 'WindhelmThrone', 'remove': ['a56d8:Skyrim.esm']}])


class Src(object):
    name = 'Skyrim.esm'
    localised = False

    def __init__(self, pairs):
        self.pairs = pairs

    def gid(self, fid):
        return ('skyrim.esm', fid & 0xFFFFFF)

    def data(self, e):
        return bl.pack_subrecords(self.pairs)


class Entry(object):
    tag = b'FURN'
    fid = 0x10F636
    flags = 0


def kw(*ids):
    return [(b'KSIZ', struct.pack('<I', len(ids))), (b'KWDA', b''.join(struct.pack('<I', i) for i in ids))]


# Skyrim.esm's WindhelmThrone, subrecord for subrecord as read on One (29 Nov).
throne = ([(b'EDID', b'WindhelmThrone\x00'), (b'OBND', bytes.fromhex('69ff96ffbeff990079004201')),
           (b'FULL', b'Throne\x00'), (b'MODL', b'Furniture\\Windhelm\\WindhelmThrone.nif\x00'),
           (b'MODT', b'\x02' * 156)] + kw(FURN_SPECIAL, JARL_CHAIR, FORCE_3RD) +
          [(b'PNAM', b'\x00' * 4), (b'FNAM', b'\x00\x00'), (b'KNAM', struct.pack('<I', 0x13794)),
           (b'MNAM', bytes.fromhex('01000040')), (b'WBDT', bytes.fromhex('00ff')), (b'FNPR', bytes.fromhex('01000100'))])
row = rows[0] if rows else {'remove': ['a56d8:Skyrim.esm']}

# 2
out = bl.furniture_keywords(Src(throne), Entry(), row, 'test FURN')
want = list(throne)
want[5:7] = kw(FURN_SPECIAL, JARL_CHAIR)
yes('2 FurnitureForce3rdPerson is gone, the count is 2, everything else as it was, in order', out == want)

# 3
yes('3 a seat without the keyword stops the build',
    'does not carry' in stops(bl.furniture_keywords, Src(throne[:5] + kw(FURN_SPECIAL) + throne[7:]), Entry(), row, 't'))
yes('3 a seat with no keyword list stops the build',
    'single keyword list' in stops(bl.furniture_keywords, Src(throne[:5] + throne[7:]), Entry(), row, 't'))
yes('3 a seat that counts its keywords wrong stops the build',
    'counts its keywords' in stops(bl.furniture_keywords,
                                   Src(throne[:5] + [(b'KSIZ', struct.pack('<I', 2)), throne[6]] + throne[7:]),
                                   Entry(), row, 't'))


# 4
class Rn(object):
    def __init__(self):
        self.asked = []

    def one(self, src, fid, what):
        self.asked.append(fid)
        return fid | 0x01000000


rn = Rn()
copied = bl.copy_record(Src(throne), Entry(), rn, lambda s, k: {}, 'test FURN', out)
tags = [t for t, _ in copied]
yes('4 every subrecord of Skyrim\'s throne is copied, in order', tags == [t for t, _ in want])
yes('4 KNAM and both kept keywords are renumbered', sorted(rn.asked) == sorted([0x13794, FURN_SPECIAL, JARL_CHAIR]))

# 5
order = bl.GROUP_ORDER
yes('5 FURN goes after ACTI and before ALCH', order.index(b'ACTI') < order.index(b'FURN') < order.index(b'ALCH'))

print('')
print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
