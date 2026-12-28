"""
test-9823-light-fingers.py

#9823. The perk that shows a worn ring or necklace in the steal window,
scripts/mods/content_records/light_fingers.py, held to Skyrim's Misdirection
(PERK 0x58201), whose bytes below were read out of Skyrim.esm on 28 Dec 2026:

  1  it is one PERK, under the id its editor id works out to, which is the one
     the front plugin asks for;
  2  its effect is Misdirection's subrecord for subrecord, but for the
     condition on the item: jewellery, and not a circlet;
  3  nothing about the thief is asked, and it is not one a menu shows.

    python tests/test-9823-light-fingers.py

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
spec = importlib.util.spec_from_file_location('acr', os.path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py'))
acr = importlib.util.module_from_spec(spec)
spec.loader.exec_module(acr)
perk = acr.topics()['light_fingers']

MISDIRECTION = [(b'PRKE', '020000'), (b'DATA', '3d0103'), (b'PRKC', '02'),
                (b'CTDA', '000000000000803f3002000058f90800000000000000000000000000ffffffff'),
                (b'EPFT', '01'), (b'EPFD', '0000803f'), (b'PRKF', '')]
passed = failed = 0


def yes(what, cond):
    global passed, failed
    passed, failed = (passed + 1, failed) if cond else (passed, failed + 1)
    print(('PASS  ' if cond else 'FAIL  ') + what)


made = perk.records(acr)
rec = made[0]
pairs = [(t, bytes(b)) for t, b in acr.subrecords(rec.data)]
with open(os.path.join(ROOT, 'game', 'plugins', 'thornswood-front.js'), encoding='utf-8') as f:
    front = f.read()
yes('1 one PERK under its name\'s own id, the one the front plugin asks for',
    len(made) == 1 and rec.tag == b'PERK' and rec.fid == acr.own_id('ThornswoodPerkLightFingers') and
    'LIGHT_FINGERS_PERK = 0x%x;' % (rec.fid & 0xFFFFFF) in front)
effect = pairs[[t for t, _ in pairs].index(b'PRKE'):]
rest = [(t, b.hex()) for t, b in effect if t != b'CTDA']
yes('2 the effect is Misdirection\'s but for the condition', rest == [p for p in MISDIRECTION if p[0] != b'CTDA'])
theirs = bytes.fromhex(dict(MISDIRECTION)[b'CTDA'])
asked = [b for t, b in effect if t == b'CTDA']
yes('2 it asks for VendorItemJewelry and for no ClothingCirclet, the way Misdirection asks its keyword',
    [(b[4:8], b[12:16]) for b in asked] == [(theirs[4:8], bytes.fromhex('5af90800')), (bytes(4), bytes.fromhex('08cd1000'))] and
    all(b[:4] + b[8:12] + b[16:] == theirs[:4] + theirs[8:12] + theirs[16:] for b in asked))
head = pairs[:[t for t, _ in pairs].index(b'PRKE')]
yes('3 it asks nothing of the thief, has one rank and is hidden',
    [t for t, _ in head] == [b'EDID', b'FULL', b'DESC', b'DATA'] and head[-1][1] == bytes([0, 0, 1, 0, 1]))
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
