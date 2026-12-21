"""
test-8986-attack-animations.py

#8986. A server NPC swings as often as the engine's anti-cheat floor allows,
faster than its attack plays. Pacing it by the attack takes the game's own
behaviour graphs and animation data, which only the box holds, so the deploy
gate's List-GameData verb runs scripts/dev/List-AttackAnimations.py there.
This runs it over a made-up data folder:

  A1  every archive is named, and of its files only the behaviour, project
      and animation data files under meshes are listed, with the archive
      that holds each;
  A2  animationdatasinglefile.txt is printed whole, line by line, numbered;
  A3  a behaviour of a creature it samples is read as a Havok packfile:
      each object with its class, where it starts and its size (to the next
      object; the last runs to the end of the data), the strings
      and the objects it points at, and the bytes of the classes it dumps;
  A4  a behaviour of a creature it does not sample is listed, not dumped;
  A5  a file that is no packfile says it could not be read, and the run
      goes on;
  A6  a data folder with no such file says NONE.

Read only, apart from its own temporary folder.
"""

import importlib.util
import os
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-AttackAnimations.py')
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


spec = importlib.util.spec_from_file_location('fx8986', os.path.join(ROOT, 'tests', 'fixtures', '2827', 'from-game-fixture.py'))
FX = importlib.util.module_from_spec(spec)
spec.loader.exec_module(FX)


def packfile():
    """A packfile of hk_2010.2.0-r1's shape: three sections, a state info that
    names itself and points at a clip generator, which names its clip."""
    classes = b''
    offsets = {}
    for name in (b'hkbStateMachineStateInfo', b'hkbClipGenerator', b'hkRootLevelContainer'):
        offsets[name] = len(classes) + 5
        classes += struct.pack('<I', 0x12345678) + b'\x09' + name + b'\x00'
    # data: object 0 (root, 16 bytes), object 1 (state info, 32 bytes: a
    # string pointer at +0, a generator pointer at +8), object 2 (clip, 32
    # bytes: a string pointer at +16), then the strings.
    data = bytearray(16 + 32 + 32)
    s1 = len(data); data += b'Bite1State\x00'
    s2 = len(data); data += b'Animations\\Bite1.hkx\x00'
    while len(data) % 16:
        data += b'\x00'
    local = struct.pack('<ii', 16, s1) + struct.pack('<ii', 48 + 16, s2) + struct.pack('<ii', -1, -1)
    glob = struct.pack('<iii', 16 + 8, 2, 48)
    virt = (struct.pack('<iii', 0, 0, offsets[b'hkRootLevelContainer']) +
            struct.pack('<iii', 16, 0, offsets[b'hkbStateMachineStateInfo']) +
            struct.pack('<iii', 48, 0, offsets[b'hkbClipGenerator']))
    head = struct.pack('<IIii', 0x57E0E057, 0x10C0C010, 0, 8) + bytes([8, 1, 0, 1]) + struct.pack('<iiiii', 3, 2, 0, 0, 0)
    head += b'hk_2010.2.0-r1\x00\x00' + struct.pack('<i', 0) + struct.pack('<hh', -1, 0)
    assert len(head) == 64
    secs_at = 64
    names_start = secs_at + 3 * 48
    types_start = names_start + len(classes)
    data_start = types_start
    body = bytes(data) + local + glob + virt

    def section(tag, start, size, l=None, g=None, v=None):
        l = size if l is None else l
        g = size if g is None else g
        v = size if v is None else v
        return tag.ljust(20, b'\x00') + struct.pack('<7i', start, l, g, v, size, size, size)
    secs = (section(b'__classnames__', names_start, len(classes)) +
            section(b'__types__', types_start, 0) +
            section(b'__data__', data_start, len(body), len(data), len(data) + len(local),
                    len(data) + len(local) + len(glob)))
    return head + secs + classes + body


def run(data):
    r = subprocess.run([sys.executable, LISTER, '--data', data], capture_output=True, text=True)
    return r.returncode, r.stdout.splitlines(), r.stderr


with tempfile.TemporaryDirectory() as tmp:
    data = os.path.join(tmp, 'Data')
    os.makedirs(data)
    ads = b'3\r\nFrostbiteSpiderProject.txt\r\nTrollProject.txt\r\nBite1\r\n'
    FX.archive(os.path.join(data, 'Skyrim - Animations.bsa'), [
        ('meshes', 'animationdatasinglefile.txt', ads),
        ('meshes\\actors\\frostbitespider\\behaviors', 'frostbitespiderbehavior.hkx', packfile()),
        ('meshes\\actors\\frostbitespider\\animations', 'bite1.hkx', b'not listed'),
        ('meshes\\actors\\troll\\behaviors', 'trollbehavior.hkx', b'not a packfile at all'),
        ('meshes\\actors\\horker\\behaviors', 'horkerbehavior.hkx', packfile()),
    ])
    FX.archive(os.path.join(data, 'Skyrim - Meshes0.bsa'), [('meshes\\clutter', 'bucket.nif', b'x')])
    code, out, err = run(data)
    yes('the lister ran and exited 0 (%s)' % err.strip()[-200:], code == 0)
    yes('A1 both archives are named', any(l.startswith('ARCHIVE Skyrim - Animations.bsa 5') for l in out) and
        any(l.startswith('ARCHIVE Skyrim - Meshes0.bsa 1') for l in out))
    names = [l for l in out if l.startswith('NAME ')]
    yes('A1 the behaviours and the animation data are listed with their archive', len(names) == 4 and all(
        l.startswith('NAME Skyrim - Animations.bsa meshes/') for l in names))
    yes('A1 an animation clip and a model are not', not any('bite1.hkx' in l or 'bucket' in l for l in names))
    yes('A2 the animation data is printed whole and numbered', 'SINGLEFILE meshes/animationdatasinglefile.txt 4' in out and
        'ADS 0 3' in out and 'ADS 3 Bite1' in out)
    hkx = [l for l in out if l.startswith('HKX meshes/actors/frostbitespider/')]
    yes('A3 the spider\'s behaviour is read as a packfile with three objects', len(hkx) == 1 and hkx[0].endswith('version 8 objects 3'))
    yes('A3 each object has its class, start and size', 'OBJ 1 hkbStateMachineStateInfo at 16 size 32' in out and
        any(l.startswith('OBJ 2 hkbClipGenerator at 48 size ') for l in out))
    yes('A3 the strings an object points at, at their place in it', 'STR 1 +0 Bite1State' in out and
        'STR 2 +16 Animations\\Bite1.hkx' in out)
    yes('A3 the object a pointer leads to', 'PTR 1 +8 -> 2' in out)
    yes('A3 a dumped class has its bytes, an undumped one not', any(l.startswith('HEX 1 +0 ') for l in out) and
        any(l.startswith('HEX 2 +0 ') for l in out) and not any(l.startswith('HEX 0 ') for l in out))
    yes('A4 a creature it does not sample is not dumped', not any(l.startswith('HKX meshes/actors/horker/') for l in out))
    yes('A5 a file that is no packfile says so', any(l.startswith('HKX meshes/actors/troll/behaviors/trollbehavior.hkx')
                                                    and 'could not be read' in l for l in out))
    empty = os.path.join(tmp, 'Empty')
    os.makedirs(empty)
    FX.archive(os.path.join(empty, 'Skyrim - Meshes0.bsa'), [('meshes\\clutter', 'bucket.nif', b'x')])
    code, out, err = run(empty)
    yes('A6 no such file says NONE and exits 0', code == 0 and any(l.startswith('NONE ') for l in out))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
