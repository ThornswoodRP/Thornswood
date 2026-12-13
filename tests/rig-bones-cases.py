"""
rig-bones-cases.py, run by tests/test-8603-rig-bones.js

#8603. Falmer skirts flick upward in Chillwind Depths. The skirt is Skyrim's
own Falmer body mesh, skinned to the skirt bones, and what the collection
puts over Skyrim's is the Falmer's rig (XP32 Maximum Skeleton's "Creature
Rig\\HDT" skeleton.hkx and its creature skeleton.nif). scripts/dev/
List-RigBones.py reads a rig bone by bone so the collection's can be set
beside Skyrim's; Read-NexusFile.ps1 -Rigs runs it over files of a Nexus
archive. This builds Havok packfiles the way Havok 2010.2.0 lays them out
and checks what the lister says of them:

  R1  every bone of each hkaSkeleton is listed with its name, its parent by
      number and by name, and its rest place, turn and scale, followed
      through the local fixups and not read from a fixed spot;
  R2  the ragdoll instance names its skeleton, and each ragdoll bone the
      rigid body it is held by, by the body's name;
  R3  a skeleton mapper names both skeletons, each simple mapping by bone
      name, and the unmapped bones by name;
  R4  a 32 bit packfile (Skyrim 2011) reads the same with 4 byte pointers;
  R5  a file that is no packfile, a skeleton whose parents and bones differ
      in number, and an array with no fixup each stop that file with a
      reason and exit 1, and the other files are still read;
  R6  Read-NexusFile.ps1 takes -Rigs, refuses a path outside the archive,
      and the nexus verb allows -Rigs as text split on commas.

Read only, apart from its own temporary folder.
"""

import json
import os
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-RigBones.py')
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


class Data:
    """A __data__ section being written, with its fixups."""

    def __init__(self, ptr):
        self.ptr = ptr
        self.b = bytearray()
        self.local, self.glob, self.virt = [], [], []
        self.later = []

    def align(self, n=16):
        while len(self.b) % n:
            self.b.append(0)

    def obj(self, cls, size):
        self.align()
        at = len(self.b)
        self.b += bytes(size)
        self.virt.append((at, cls))
        return at

    def put(self, at, fmt, *v):
        struct.pack_into('<' + fmt, self.b, at, *v)

    def blob(self, data, align=16):
        self.align(align)
        at = len(self.b)
        self.b += data
        return at

    def string(self, field, text):
        at = self.blob(text.encode('ascii') + b'\0')
        self.local.append((field, at))

    def array(self, field, data, count, align=16):
        at = self.blob(data, align)
        self.local.append((field, at))
        self.put(field + self.ptr, 'i', count)
        self.put(field + self.ptr + 4, 'I', 0x80000000 | count)
        return at

    def pointer(self, field, target):
        self.glob.append((field, target))


def packfile(d, version=b'hk_2010.2.0-r1'):
    classes = sorted({c for _a, c in d.virt})
    cn = bytearray()
    name_at = {}
    for c in classes:
        cn += struct.pack('<IB', 0x12345678, 9)
        name_at[c] = len(cn)
        cn += c.encode('ascii') + b'\0'
    while len(cn) % 16:
        cn.append(0xFF)
    d.align()
    loc = len(d.b)
    fix = bytearray()
    for s, t in d.local:
        fix += struct.pack('<ii', s, t)
    while len(fix) % 16:
        fix += struct.pack('<i', -1)
    glo = loc + len(fix)
    g = bytearray()
    for s, t in d.glob:
        g += struct.pack('<iii', s, 2, t)
    while len(g) % 16:
        g += struct.pack('<i', -1)
    vir = glo + len(g)
    v = bytearray()
    for s, c in d.virt:
        v += struct.pack('<iii', s, 0, name_at[c])
    while len(v) % 16:
        v += struct.pack('<i', -1)
    end = vir + len(v)
    data = bytes(d.b) + bytes(fix) + bytes(g) + bytes(v)
    head = bytearray(64)
    struct.pack_into('<IIii', head, 0, 0x57E0E057, 0x10C0C010, 0, 8)
    head[16:20] = bytes([d.ptr, 1, 0, 1])
    struct.pack_into('<5i', head, 20, 3, 2, 0, 0, 0)
    head[40:40 + len(version)] = version
    struct.pack_into('<i', head, 56, 0)
    secs = bytearray()
    start = 64 + 3 * 48

    def sec(tag, at, size, loc_, glo_, vir_, end_):
        s = bytearray(48)
        s[0:len(tag)] = tag
        s[19] = 0xFF
        struct.pack_into('<7i', s, 20, at, loc_, glo_, vir_, end_, end_, end_)
        return s
    secs += sec(b'__classnames__', start, len(cn), len(cn), len(cn), len(cn), len(cn))
    secs += sec(b'__types__', start + len(cn), 0, 0, 0, 0, 0)
    secs += sec(b'__data__', start + len(cn), 0, loc, glo, vir, end)
    return bytes(head) + bytes(secs) + bytes(cn) + data


def build(ptr, break_counts=False, drop_array_fixup=False):
    d = Data(ptr)
    ref = 16 if ptr == 8 else 8
    arr = ptr + 8
    bone = 2 * ptr
    skel_size = ref + ptr + 6 * arr

    def skeleton(name, bones, parents):
        o = d.obj('hkaSkeleton', skel_size)
        d.string(o + ref, name)
        np_ = len(parents) + (1 if break_counts and name == 'Anim' else 0)
        d.array(o + ref + ptr, struct.pack('<%dh' % np_, *(parents + [0] * (np_ - len(parents)))), np_)
        bat = d.array(o + ref + ptr + arr, bytes(bone * len(bones)), len(bones))
        for i, n in enumerate(bones):
            d.string(bat + i * bone, n)
        d.b[bat + bone + ptr] = 1   # second bone locks its translation
        pose = bytearray()
        for i in range(len(bones)):
            pose += struct.pack('<12f', 1.0 * i, 2.0 * i, 3.0 * i, 0, 0, 0, 0.70711, 0.70711, 1, 1, 1, 0)
        pf = o + ref + ptr + 2 * arr
        if drop_array_fixup and name == 'Ragdoll':
            d.blob(bytes(pose))
            d.put(pf + ptr, 'i', len(bones))
        else:
            d.array(pf, bytes(pose), len(bones))
        return o

    anim = skeleton('Anim', ['NPC Root [Root]', 'NPC Pelvis [Pelv]', 'SkirtFBone01', 'SkirtFBone02'], [-1, 0, 1, 2])
    rag = skeleton('Ragdoll', ['Ragdoll_Pelvis', 'Ragdoll_SkirtF'], [-1, 0])
    bodies = []
    for n in ['Ragdoll_Pelvis', 'Ragdoll_SkirtF']:
        b = d.obj('hkpRigidBody', 64 + 6 * ptr)
        d.array(b + 32, bytes(40), 1)        # an array of binary before the name
        d.string(b + 48, n)
        bodies.append(b)
    ri = d.obj('hkaRagdollInstance', ref + 3 * arr + ptr)
    rat = d.array(ri + ref, bytes(ptr * len(bodies)), len(bodies), align=ptr)
    for i, b in enumerate(bodies):
        d.pointer(rat + i * ptr, b)
    d.array(ri + ref + 2 * arr, struct.pack('<2i', 0, 1), 2)
    d.pointer(ri + ref + 3 * arr, rag)
    mp = d.obj('hkaSkeletonMapper', ref + 2 * ptr + 3 * arr + 64)
    d.pointer(mp + ref, rag)
    d.pointer(mp + ref + ptr, anim)
    sm = bytearray(64 * 2)
    struct.pack_into('<hh', sm, 0, 0, 1)
    struct.pack_into('<hh', sm, 64, 1, 2)
    d.array(mp + ref + 2 * ptr, bytes(sm), 2)
    return packfile(d)


def run(*files):
    p = subprocess.run([sys.executable, LISTER] + list(files), capture_output=True, text=True)
    rows = []
    for line in p.stdout.splitlines():
        try:
            rows.append(json.loads(line))
        except ValueError:
            rows.append({'text': line})
    return p.returncode, rows


with tempfile.TemporaryDirectory() as tmp:
    def write(name, data):
        path = os.path.join(tmp, name)
        with open(path, 'wb') as fh:
            fh.write(data)
        return path

    f64 = write('skeleton64.hkx', build(8))
    code, rows = run(f64)
    bones = [r for r in rows if r.get('skeleton') == 'Anim' and 'bone' in r]
    yes('R1 a good 64 bit rig reads and exits 0', code == 0 and rows[-1].get('ok') is True)
    yes('R1 the skeleton lists its four bones by name',
        [r['name'] for r in bones] == ['NPC Root [Root]', 'NPC Pelvis [Pelv]', 'SkirtFBone01', 'SkirtFBone02'])
    yes('R1 each bone names its parent by number and by name',
        [r['parent'] for r in bones] == [-1, 0, 1, 2] and bones[3]['parentName'] == 'SkirtFBone01')
    yes('R1 each bone has its rest place, turn and scale',
        bones[2]['t'] == [2.0, 4.0, 6.0] and bones[2]['r'] == [0, 0, 0.70711, 0.70711] and bones[2]['s'] == [1, 1, 1])
    yes('R1 the bone that locks its translation says so',
        [r['lockTranslation'] for r in bones] == [False, True, False, False])
    rag = [r for r in rows if r.get('ragdoll') == 'Ragdoll']
    yes('R2 the ragdoll names its skeleton and two bodies', rag and rag[0].get('bodies') == 2)
    yes('R2 each ragdoll bone names its body by name',
        [(r['name'], r['bodyName']) for r in rag if 'bone' in r] ==
        [('Ragdoll_Pelvis', 'Ragdoll_Pelvis'), ('Ragdoll_SkirtF', 'Ragdoll_SkirtF')])
    mp = [r for r in rows if 'mapper' in r]
    yes('R3 the mapper names both skeletons', mp and mp[0]['mapper'] == ['Ragdoll', 'Anim'] and mp[0]['simple'] == 2)
    yes('R3 each simple mapping is named by bone',
        [(r['a'], r['b']) for r in mp if 'a' in r] ==
        [('Ragdoll_Pelvis', 'NPC Pelvis [Pelv]'), ('Ragdoll_SkirtF', 'SkirtFBone01')])

    f32 = write('skeleton32.hkx', build(4))
    code, rows32 = run(f32)
    yes('R4 a 32 bit rig reads with 4 byte pointers',
        code == 0 and [r['name'] for r in rows32 if r.get('skeleton') == 'Anim' and 'bone' in r] ==
        [r['name'] for r in bones])

    junk = write('junk.hkx', b'not a packfile at all, just words' * 4)
    counts = write('counts.hkx', build(8, break_counts=True))
    nofix = write('nofix.hkx', build(8, drop_array_fixup=True))
    code, rows = run(junk, counts, f64, nofix)
    reads = [r for r in rows if 'read' in r]
    yes('R5 a bad file exits 1 and the good one between them still reads',
        code == 1 and [r['ok'] for r in reads] == [False, False, True, False])
    yes('R5 each stop says why',
        'magic' in reads[0]['why'] and 'parents' in reads[1]['why'] and 'no fixup' in reads[3]['why'])

with open(os.path.join(ROOT, 'scripts', 'release', 'Read-NexusFile.ps1'), encoding='utf-8') as f:
    nexus = f.read()
with open(os.path.join(ROOT, 'scripts', 'release', 'nexus-verbs.json'), encoding='utf-8') as f:
    verbs = json.load(f)
v = verbs['verbs']['Read-NexusFile']
yes('R6 Read-NexusFile takes -Rigs and runs List-RigBones.py over them',
    '[string[]]$Rigs' in nexus and 'List-RigBones.py' in nexus)
yes('R6 a rig path outside the unpacked archive is refused',
    "'..'" in nexus and 'is not a file of the archive' in nexus)
yes('R6 the verb allows -Rigs as text split on commas',
    v['params'].get('Rigs') == 'text' and 'Rigs' in v.get('lists', []))
yes('R6 the verb names the lister it now runs', 'scripts/dev/List-RigBones.py' in v.get('reads', []))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
