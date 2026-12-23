"""
test-9742-left-loops.py

#9742. An axe held in the left hand left its empty belt loop floating by the
hip: the loop in the model (Scb) is shaped for the right hip, and no model has
the left-hand one (ScbLeft) Simple Dual Sheath looks for. hand_loops.py puts
one in, and List-HandLoops.py says which models need it. This runs both over
made-up models, archives and plugins:

  H1  ScbLeft is Scb mirrored across the blade's plane: every point, normal,
      tangent and bitangent, wherever the loop's own move, turn and scale put
      it, and each triangle still faces out of the surface;
  H2  it is hidden, under the same parent, straight after the model's own
      children, and has a shader and an alpha of its own;
  H3  everything the model held is still there, byte for byte, but the
      parent's list of children;
  H4  a loop that is a node with shapes under it, turned, is mirrored whole;
  H5  a model with no loop, one with a ScbLeft of its own, and each thing the
      mirror does not know (skinned, animated, a turned parent, an unknown
      vertex, two loops, another kind of file, a cut off file) is told apart
      and never written;
  H6  mirroring puts the loop on the other side: the maker run on a model
      whose Scb is its own ScbLeft gives the first loop back;
  L1  the lister takes swords, daggers, axes and maces by the record that
      wins, not a greatsword or a bow, a model once however many wear it;
  L2  it gives the bytes and sha256 of the model and of the made one, says
      which have no loop, and which model is in no archive;
  L3  --meshes lists a mod's models that carry a loop, and no other;
  L4  the wrong arguments are refused.

Read only, apart from its own temporary folder.
"""

import hashlib
import importlib.util
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-HandLoops.py')
passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def module(name, *path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, *path))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


FX = module('loops_fixture_9742', 'tests', 'fixtures', '9742', 'loops-fixture.py')
HL = module('hand_loops_9742', 'scripts', 'dev', 'hand_loops.py')


# ----------------------------------------- a reading of a .nif of its own ---
def mul(a, b):
    return [[sum(a[r][k] * b[k][c] for k in range(3)) for c in range(3)] for r in range(3)]


def app(m, v):
    return [sum(m[r][k] * v[k] for k in range(3)) for r in range(3)]


def place(b):
    n = struct.unpack_from('<I', b, 4)[0]
    o = 8 + 4 * n + 4
    flags = struct.unpack_from('<I', b, o)[0]
    t = struct.unpack_from('<3f', b, o + 4)
    m = struct.unpack_from('<9f', b, o + 16)
    s = struct.unpack_from('<f', b, o + 52)[0]
    return flags, t, [m[0:3], m[3:6], m[6:9]], s, o + 60


def find(nif, name):
    return [i for i, k in enumerate(nif.kinds) if (k.endswith('Node') or k == 'BSTriShape') and nif.name(i) == name]


def drawn(nif, i, t=(0, 0, 0), m=((1, 0, 0), (0, 1, 0), (0, 0, 1)), s=1.0):
    """Every triangle under block i, as three corners of (point, normal,
    tangent, bitangent) in the parent's space, in the order they are stored."""
    b = nif.blocks[i]
    _f, lt, lm, ls, o = place(b)
    t2 = [t[k] + s * app(m, lt)[k] for k in range(3)]
    m2, s2 = mul(m, lm), s * ls
    if nif.kinds[i] != 'BSTriShape':
        out = []
        for c in struct.unpack_from('<%di' % struct.unpack_from('<I', b, o)[0], b, o + 4):
            if c >= 0:
                out += drawn(nif, c, t2, m2, s2)
        return out
    desc = struct.unpack_from('<Q', b, o + 28)[0]
    ntri, nv = struct.unpack_from('<HH', b, o + 36)
    o += 44
    size, no, to = (desc & 15) * 4, (desc >> 16 & 15) * 4, (desc >> 20 & 15) * 4
    pts = []
    for v in range(nv):
        at = o + v * size
        x, y, z, bx = struct.unpack_from('<4f', b, at)
        u = [c / 127.5 - 1 for c in b[at + no:at + no + 4]]
        w = [c / 127.5 - 1 for c in b[at + to:at + to + 4]]
        p = app(m2, (x, y, z))
        pts.append([[t2[k] + s2 * p[k] for k in range(3)], app(m2, u[:3]), app(m2, w[:3]), app(m2, (bx, u[3], w[3]))])
    o += nv * size
    return [[pts[c] for c in struct.unpack_from('<3H', b, o + 6 * k)] for k in range(ntri)]


def flat(tris):
    return [v for tri in tris for corner in tri for part in corner for v in part]


def mirrored(tris):
    """What a mirror across z makes of them: z turned over everywhere, and the
    second and third corners changed about."""
    turned = [[[[p[0], p[1], -p[2]] for p in corner] for corner in tri] for tri in tris]
    return [[a, c, b] for a, b, c in turned]


def near(a, b, tol=2e-5):
    return len(a) == len(b) and len(a) > 0 and all(abs(x - y) <= tol * max(1, abs(x)) for x, y in zip(a, b))


def refused(data, kind):
    try:
        HL.made(data)
    except kind as e:
        return type(e) is kind and str(e)
    return False


axe = FX.axe()
out = HL.made(axe)
was, now = HL.Nif(axe), HL.Nif(out)
yes('the reader writes a model back as it was', was.bytes() == axe)
right, left = find(now, 'Scb'), find(now, 'ScbLeft')
yes('H1 the model has one Scb and one ScbLeft', len(right) == 1 and len(left) == 1)
yes('H1 ScbLeft is Scb mirrored, points, normals, tangents, bitangents and winding',
    near(flat(drawn(now, left[0])), flat(mirrored(drawn(now, right[0])))))
yes('H1 it is not where Scb is', not near(flat(drawn(now, left[0])), flat(drawn(now, right[0]))))


def out_of_surface(tris):
    """How each triangle's own face lies to the normal of its first corner."""
    signs = []
    for a, b, c in tris:
        u, v = [b[0][k] - a[0][k] for k in range(3)], [c[0][k] - a[0][k] for k in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        signs.append(sum(n[k] * a[1][k] for k in range(3)) > 0)
    return signs


yes('H1 each triangle faces the way it did', out_of_surface(drawn(now, left[0])) == out_of_surface(drawn(now, right[0])))
rs, ls = [struct.unpack_from('<4f', now.blocks[i], place(now.blocks[i])[4]) for i in (right[0], left[0])]
yes('H1 its bounding sphere is mirrored', ls == (rs[0], rs[1], -rs[2], rs[3]))

yes('H2 it is hidden and Scb is not', place(now.blocks[left[0]])[0] & 1 == 1 and place(now.blocks[right[0]])[0] & 1 == 0)
kids = HL._kids(now.blocks[0])
yes('H2 it is the root\'s last child', kids == HL._kids(was.blocks[0]) + [left[0]])
refs = [struct.unpack_from('<3i', now.blocks[i], place(now.blocks[i])[4] + 16) for i in (right[0], left[0])]
yes('H2 it has a shader and an alpha of its own, the same as Scb\'s',
    refs[0][1] != refs[1][1] and refs[0][2] != refs[1][2] and
    all(now.blocks[refs[0][k]] == now.blocks[refs[1][k]] and now.kinds[refs[0][k]] == now.kinds[refs[1][k]] for k in (1, 2)))

n = len(was.blocks)
same = [i for i in range(n) if now.blocks[i] == was.blocks[i] and now.kinds[i] == was.kinds[i]]
yes('H3 every block but the root is as it was', same == list(range(1, n)))
root_was, root_now = was.blocks[0], now.blocks[0]
at = HL._kids_at(root_was)
count = struct.unpack_from('<I', root_was, at)[0]
yes('H3 the root changed only its children', root_now[:at] == root_was[:at] and
    root_now[at + 4:at + 4 + 4 * count] == root_was[at + 4:at + 4 + 4 * count] and
    root_now[at + 8 + 4 * count:] == root_was[at + 4 + 4 * count:])
yes('H3 the names, the end and the rest of the file are as they were',
    now.strings[:-1] == was.strings and now.strings[-1] == b'ScbLeft' and now.foot == was.foot and
    now.types == was.types and now.groups == was.groups)

sword = FX.sword()
now = HL.Nif(HL.made(sword))
yes('H4 a loop that is a turned node with shapes under it is mirrored whole',
    near(flat(drawn(now, find(now, 'ScbLeft')[0])), flat(mirrored(drawn(now, find(now, 'Scb')[0])))))
yes('H4 only the node is hidden, not what it holds',
    [place(now.blocks[c])[0] & 1 for c in HL._kids(now.blocks[find(now, 'ScbLeft')[0]])] == [0, 0])

yes('H5 a model with no loop says so (%s)' % refused(FX.club(), HL.NoLoop), refused(FX.club(), HL.NoLoop))
yes('H5 a model with its own ScbLeft says so (%s)' % refused(out, HL.HasLeft), refused(out, HL.HasLeft))
for what, data in sorted(FX.unknown().items()):
    why = refused(data, HL.Refused)
    yes('H5 %s is refused (%s)' % (what, why), why)

swapped = HL.Nif(out)
swapped.strings = [{b'Scb': b'Was', b'ScbLeft': b'Scb'}.get(s, s) for s in swapped.strings]
again = HL.Nif(HL.made(swapped.bytes()))
a, b = again.blocks[find(again, 'ScbLeft')[0]], again.blocks[find(again, 'Was')[0]]
yes('H6 the mirror of the mirror is the first loop', flat(drawn(again, find(again, 'ScbLeft')[0])) == flat(drawn(again, find(again, 'Was')[0]))
    and len(a) == len(b))


# ---------------------------------------------------------------- the lister --
def run(*args):
    p = subprocess.run([sys.executable, LISTER] + list(args), capture_output=True, text=True, timeout=60, cwd=ROOT)
    return p.returncode, [json.loads(l) for l in p.stdout.splitlines() if l.startswith('{')], p.stdout + p.stderr


sha = lambda b: hashlib.sha256(b).hexdigest()
work = tempfile.mkdtemp(prefix='test-9742-')
try:
    data, plugins = FX.game(work)
    code, rows, text = run('--data', data, '--plugins', plugins)
    by = {r['model'].lower(): r for r in rows}
    yes('L1 it lists the models one-handed weapons wear, each once (%s)' % sorted(by),
        code == 0 and len(rows) == 5 and sorted(by) == [
            'weapons\\iron\\club.nif', 'weapons\\iron\\skinned.nif', 'weapons\\iron\\sword.nif',
            'weapons\\iron\\waraxe.nif', 'weapons\\mod\\modaxe.nif'])
    a = by.get('weapons\\iron\\waraxe.nif', {})
    yes('L1 the record that wins says which weapons wear it (%s)' % a.get('edids'),
        a.get('weapons') == 2 and a.get('edids') == ['IronWarAxe', 'WasClub'])
    yes('L2 the model\'s bytes and the made one\'s', a.get('sha256') == sha(axe) and a.get('bytes') == len(axe) and
        a.get('madeSha256') == sha(out) and a.get('madeBytes') == len(out) and a.get('read') == 'Skyrim - Meshes0.bsa')
    yes('L2 a model with no loop', by.get('weapons\\iron\\club.nif', {}).get('none') is True)
    yes('L2 a refused one says why (%s)' % by.get('weapons\\iron\\skinned.nif', {}).get('refused'),
        bool(by.get('weapons\\iron\\skinned.nif', {}).get('refused')))
    yes('L2 one in no archive', by.get('weapons\\mod\\modaxe.nif', {}).get('missing') is True)
    last = text.strip().splitlines()[-1]
    yes('L2 the last line counts them (%s)' % last, last == '6 one-handed weapon(s) wear 5 model(s): '
        '2 with a loop to mirror, 1 with none, 1 refused, 1 not here')

    mod = os.path.join(work, 'Mod', 'Data', 'meshes')
    os.makedirs(os.path.join(mod, 'a'))
    for name, body in (('a/Axe.nif', axe), ('Club.NIF', FX.club()), ('readme.txt', b'x')):
        with open(os.path.join(mod, *name.split('/')), 'wb') as fh:
            fh.write(body)
    code, rows, text = run('--meshes', os.path.join(work, 'Mod'))
    yes('L3 a mod\'s models with a loop are listed by their path (%s)' % [r['model'] for r in rows],
        code == 0 and [r['model'] for r in rows] == ['Data\\meshes\\a\\Axe.nif'] and rows[0]['madeSha256'] == sha(out))
    yes('L3 it says how many it read', text.strip().splitlines()[-1] == '2 model(s) read, 1 with a loop, 0 of them refused')
    for bad in ((), ('--data', data), ('--meshes', mod, '--data', data, '--plugins', plugins)):
        code, rows, text = run(*bad)
        yes('L4 %s is refused' % (' '.join(b for b in bad if b.startswith('--')) or 'nothing'), code == 2 and 'STOP.' in text)
finally:
    shutil.rmtree(work, ignore_errors=True)

print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
