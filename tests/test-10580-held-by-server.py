"""
test-10580-held-by-server.py

#10580. scripts/mods/Build-LastPlugin.py puts a placed reference it cannot
switch off (one standing in a cell or world a never-copied plugin wins, or
one that plugin places itself) on the server's hold list. The engine only
makes furniture, activators, doors, containers, items, and flora or trees
that give something (WorldState::AttachEspmRecord in the fork), so any other
kind on that list was never made, never held off and stayed in view. This
holds, on records made here, without the game:

  1  server_makes answers yes for each kind the server makes and no for a
     static, a movable static, and a flora or tree that gives nothing;
  2  the content build reads every one of those base types, so the answer
     comes from the base's real winning record;
  3  sort_off sends a reference to the server only through the check, which
     stops the build and names the reference when the answer is no.

    python tests/test-10580-held-by-server.py

Prints PASS or FAIL per check and exits 1 when any fails.
"""
import importlib.util
import os
import re
import struct
import sys

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
BUILD = os.path.join(ROOT, 'scripts', 'mods', 'Build-LastPlugin.py')
spec = importlib.util.spec_from_file_location('build_last', BUILD)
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


class Source(object):
    """One plugin with no masters: every form id is its own."""

    name = 'Town.esp'

    def __init__(self):
        self.bodies = {}

    def gid(self, fid):
        return ('town.esp', fid & 0xFFFFFF)

    def data(self, e):
        return self.bodies[e.fid]


class Rec(object):
    def __init__(self, fid):
        self.fid, self.pi, self.flags = fid, 0, 0


src = Source()
plugins = [src]
win = {}
next_fid = [0x800]


def base(tag, pairs):
    fid = next_fid[0]
    next_fid[0] += 1
    src.bodies[fid] = bl.pack_subrecords(pairs)
    win[(tag, src.gid(fid))] = Rec(fid)
    return fid


def placed(base_fid):
    fid = next_fid[0]
    next_fid[0] += 1
    src.bodies[fid] = bl.pack_subrecords([(b'NAME', struct.pack('<I', base_fid))])
    return Rec(fid)


gives = [(b'PFIG', struct.pack('<I', 0x0F))]
for tag in sorted(bl.SERVER_MADE):
    yes('1  the server makes a placed %s' % tag.decode(), bl.server_makes(plugins, win, placed(base(tag, []))))
for tag in sorted(bl.SERVER_MADE_IF_IT_GIVES):
    yes('1  the server makes a placed %s that gives something' % tag.decode(),
        bl.server_makes(plugins, win, placed(base(tag, gives))))
    yes('1  the server never makes a placed %s that gives nothing' % tag.decode(),
        not bl.server_makes(plugins, win, placed(base(tag, []))))
    yes('1  nor one whose PFIG is empty' if tag == b'FLOR' else '1  nor a tree whose PFIG is empty',
        not bl.server_makes(plugins, win, placed(base(tag, [(b'PFIG', struct.pack('<I', 0))]))))
for tag in (b'STAT', b'MSTT'):
    yes('1  the server never makes a placed %s' % tag.decode(),
        not bl.server_makes(plugins, win, placed(base(tag, [(b'MODL', b'x.nif\x00')]))))
yes('1  nor a reference whose base is in no plugin', not bl.server_makes(plugins, win, placed(0x7FFF)))

with open(BUILD, encoding='utf-8') as f:
    text = f.read()
read = re.search(r"win = winners\(plugins, \{b'ACHR'.*?\)\n", text, re.S)
yes('2  the content build reads every base type the check looks at',
    read is not None and 'SERVER_MADE' in read.group(0) and 'SERVER_MADE_IF_IT_GIVES' in read.group(0))

sort = re.search(r"\n    def sort_off\(g, e, kind, off, rows, server\):.*?\n    floor, floor_rows", text, re.S)
yes('3  sort_off is where the content build expects it', sort is not None)
body = sort.group(0) if sort else ''
yes('3  sort_off never puts a reference on the server list by itself', 'server.append' not in body)
yes('3  both of its ways to the server go through the check', body.count('held_by_server(g, e, kind, server)') == 2)
check = re.search(r"\n    def held_by_server\(g, e, kind, server\):.*?\n    def sort_off", text, re.S)
yes('3  the check asks server_makes and stops the build with the reference named',
    check is not None and 'if not server_makes(plugins, win, e):' in check.group(0) and
    'raise SystemExit' in check.group(0) and 'desc_of(g, canon)' in check.group(0) and
    check.group(0).index('raise SystemExit') < check.group(0).index('server.append'))

print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
