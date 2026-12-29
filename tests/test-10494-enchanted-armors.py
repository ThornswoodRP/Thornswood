"""
test-10494-enchanted-armors.py

#10494. The last chests of Falkreath's cleansing hold two enchanted Dawnguard
armors Skyrim does not have. scripts/mods/content_records/dawnguard_enchanted.py
makes them out of the Dawnguard's own. This holds that on small records made
here, without the game:

  1  an armor's copy has its own editor id and name, the enchantment straight
     after its name, the armor it came from as its template at the end, and
     every other subrecord as it was, in its order;
  2  an armor that is not the one it was read as, or that has an enchantment
     or a template already, or no name, stops the build;
  3  each of the two has a form id of its own, and the chests' own list
     (dungeon-loot.ts) names each once.

    python tests/test-10494-enchanted-armors.py

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import struct
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('acr', os.path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py'))
acr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(acr)
armors = acr.topics()['dawnguard_enchanted']

passed = failed = 0


def yes(what, ok):
    global passed, failed
    passed += 1 if ok else 0
    failed += 0 if ok else 1
    print(('PASS  ' if ok else 'FAIL  ') + what)


def stops(pairs, edid='Plain'):
    try:
        armors.enchanted(acr, pairs, 'the armor', edid, 'Own', 'Own Name', 0xBDFFE, 0x200F3F7)
    except ValueError:
        return True
    return False


PLAIN = [(b'EDID', acr.zstr('Plain')), (b'OBND', bytes(12)), (b'FULL', acr.zstr('Plain Armor')),
         (b'BOD2', bytes(8)), (b'DATA', bytes(8)), (b'DNAM', bytes(4))]
made = armors.enchanted(acr, PLAIN, 'the armor', 'Plain', 'Own', 'Own Name', 0xBDFFE, 0x200F3F7)
yes('1 its editor id and its name are its own',
    made[0] == (b'EDID', acr.zstr('Own')) and made[2] == (b'FULL', acr.zstr('Own Name')))
yes('1 the enchantment comes straight after the name', made[3] == (b'EITM', struct.pack('<I', 0xBDFFE)))
yes('1 the armor it came from is its template, at the end', made[-1] == (b'TNAM', struct.pack('<I', 0x200F3F7)))
rest = [p for p in made if p[0] not in (b'EDID', b'FULL', b'EITM', b'TNAM')]
yes('1 everything else is as it was, in its order', rest == [p for p in PLAIN if p[0] not in (b'EDID', b'FULL')])

yes('2 another armor than the one it was read as stops the build', stops(PLAIN, 'Another'))
yes('2 an armor with an enchantment already stops the build', stops(PLAIN + [(b'EITM', bytes(4))]))
yes('2 an armor with a template already stops the build', stops(PLAIN + [(b'TNAM', bytes(4))]))
yes('2 an armor with no name stops the build', stops([p for p in PLAIN if p[0] != b'FULL']))
yes('2 and the plain one does not', not stops(PLAIN))

ids = ['%x:Thornswood-Content.esp' % (acr.own_id(e) & 0xFFFFFF) for e in armors.MASTER_RECORDS]
yes('3 two armors, two form ids', len(set(ids)) == 2)
with open(os.path.join(ROOT, 'game', 'gamemode', 'dungeon-loot.ts'), encoding='utf-8') as f:
    loot = f.read()
for edid, desc in zip(armors.MASTER_RECORDS, ids):
    yes('3 the chests\' list names %s (%s)' % (edid, desc), loot.count("desc: '%s'" % desc) == 1)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
