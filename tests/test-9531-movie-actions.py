"""
test-9531-movie-actions.py

    python tests/test-9531-movie-actions.py
    python tests/test-9531-movie-actions.py --write <file.swf>    the made-up movie alone

Issue #9531. List-MovieActions.py says what the functions of a menu movie do,
so the edit the launcher makes to RaceMenu's menu can be read against
RaceMenu's own movie. This puts a small movie together byte by byte, with nothing of anybody else's in it: a class
with a constant pool, a DefineFunction2 with registers, a function inside it,
a branch and a value of every kind a Push holds. It is read as a file and out
of an archive, named and unnamed, and as the launcher makes it.
"""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import struct
import sys
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def load(name, *path):
    spec = importlib.util.spec_from_file_location(name, os.path.join(ROOT, *path))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


L = load('movie_actions', 'scripts', 'dev', 'List-MovieActions.py')
passed = failed = 0


def yes(name, value):
    global passed, failed
    print(('PASS  ' if value else 'FAIL  ') + name)
    passed, failed = passed + bool(value), failed + (not value)


def z(s):
    return s.encode('latin-1') + b'\0'


def action(op, data):
    return bytes((op,)) + struct.pack('<H', len(data)) + data


def push(*parts):
    return action(0x96, b''.join(parts))


def tag(code, body):
    return struct.pack('<HI', (code << 6) | 0x3F, len(body)) + body


def build():
    pool = ['Colors', 'show', 'FLAG']
    c = lambda n: bytes((8, n))
    inner = push(b'\x07' + struct.pack('<i', -5)) + b'\x3e'
    d = struct.pack('<d', 0.25)
    kinds = push(b'\0' + z('text'), b'\x01' + struct.pack('<f', 1.5), b'\x02', b'\x03', b'\x04\x02', b'\x05\x01',
                 b'\x06' + d[4:] + d[:4], b'\x07' + struct.pack('<i', 8192), b'\x09' + struct.pack('<H', 2))
    body = (kinds + action(0x9d, struct.pack('<h', 1)) + b'\x17' +
            push(b'\0' + z('inner')) + action(0x9b, z('') + struct.pack('<HH', 0, len(inner))) + inner + b'\x4f' + b'\x3e')
    # this in register 1, _global in 2, the parameter aFlag in 3
    head = z('') + struct.pack('<HBH', 1, 4, 0x0001 | 0x0100) + b'\x03' + z('aFlag') + struct.pack('<H', len(body))
    code = (action(0x88, struct.pack('<H', len(pool)) + b''.join(z(s) for s in pool)) +
            push(b'\x04\x01', c(1)) + action(0x8e, head) + body + b'\x4f' + push(c(2), b'\x07\x00\x20\x00\x00') + b'\0')
    tags = (tag(56, struct.pack('<HH', 1, 9) + z('__Packages.Colors')) + tag(59, struct.pack('<H', 9) + code) +
            struct.pack('<H', 0))
    plain = b'\x08\x00' + b'\x00\x18' + b'\x01\x00' + tags
    return b'CWS\x0a' + struct.pack('<I', 8 + len(plain)) + zlib.compress(plain)


def archive(path, folder, leaf, data):
    """A version 105 archive with one file in it, not packed."""
    f, n = z(folder), z(leaf)
    at = 36 + 24 + 1 + len(f) + 16 + len(n)
    with open(path, 'wb') as out:
        out.write(b'BSA\0' + struct.pack('<IIIIIIII', 105, 36, 3, 1, 1, len(f), len(n), 0))
        out.write(struct.pack('<QIIQ', 0, 1, 0, 0) + bytes((len(f),)) + f + struct.pack('<QII', 0, len(data), at) + n + data)


def run(*args):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        code = L.main(list(args))
    return code, [json.loads(x) for x in out.getvalue().splitlines()]


movie = build()
if len(sys.argv) == 3 and sys.argv[1] == '--write':
    with open(sys.argv[2], 'wb') as f:
        f.write(movie)
    sys.exit(0)

with tempfile.TemporaryDirectory(prefix='movie-actions-') as T:
    swf, bsa = os.path.join(T, 'colors.swf'), os.path.join(T, 'RaceMenu.bsa')
    with open(swf, 'wb') as f:
        f.write(movie)
    archive(bsa, 'interface', 'racesex_menu.swf', movie)

    code, rows = run(swf)
    yes('M1 with no names it lists every function, each by its class and member, the inner one after the outer',
        code == 0 and rows[1] == {'names': ['Colors.(top)', 'Colors.show', 'Colors.show.inner']})
    code, rows = run(swf, '--names', 'colors.show')
    f = rows[1]
    acts = rows[2:-1]
    yes('M2 a function says its parameters and what its registers hold',
        code == 0 and f['params'] == ['aFlag'] and f['registers'] == {'1': 'this', '2': '_global', '3': 'aFlag'})
    yes('M2 a Push says each kind of value, constants by their text', acts[0]['with'] ==
        ['text', 1.5, None, {'undefined': True}, {'r': 2}, True, 0.25, 8192, 'FLAG'])
    yes('M2 an If says the action it goes to', acts[1]['do'] == 'If' and acts[1]['to'] == acts[3]['at'])
    yes('M2 the inner function is named where it is made and not listed twice',
        [a['do'] for a in acts] == ['Push', 'If', 'Pop', 'Push', 'DefineFunction', 'SetMember', 'Return'] and
        acts[4]['function'] == 'Colors.show.inner')
    yes('M2 the last line says it was read', rows[-1] == {'read': 'colors.swf', 'functions': 1, 'ok': True})
    code, inside = run(bsa, '--in', 'interface/racesex_menu.swf', '--names', 'Colors.show*,Colors.(top)')
    yes('M3 the same movie reads out of an archive, and patterns take several functions',
        code == 0 and inside[0]['sha256'] == hashlib.sha256(movie).hexdigest() and inside[-1]['functions'] == 3)

    real = L.tool

    def edited():
        """The launcher's edit of this movie: FLAG's 8192 becomes 16384."""
        m = real()
        at = m.unpack(movie, 'x').rindex(b'\x07\x00\x20\x00\x00')
        m.MENUS = [('RaceMenuMenu', 'RaceMenu', 'RaceMenu.bsa', 'interface\\racesex_menu.swf', 'made.swf',
                    lambda plain: ([(at + 2, 1, '40')], 'x'), 'movie')]
        m.RECIPE = os.path.join(T, 'recipe.cs')
        sha = hashlib.sha256(m.pack(m.apply(m.unpack(movie, 'x'), [(at + 2, 1, '40')]))).hexdigest()
        with open(m.RECIPE, 'w', encoding='utf-8') as f:
            f.write('Sha256 = "%s",' % (sha if known else 'another'))
        return m
    L.tool = edited
    for known in (True, False):
        code, rows = run(bsa, '--in', 'interface/racesex_menu.swf', '--names', 'Colors.(top)', '--made')
        yes('M4 --made reads the movie with the launcher\'s edit in it and says whether the recipe names it (%s)' % known,
            code == 0 and rows[1]['made'] == 'made.swf' and rows[1]['recipe'] is known and
            [a['with'] for a in rows if a.get('do') == 'Push'][-1] == ['FLAG', 16384])
        yes('M4   and prints the recipe that makes it only when it does not (%s)' % known,
            [('wants' in r) for r in rows].count(True) == (not known))
    out = json.dumps(next(r for r in rows if 'wants' in r))
    launcher = os.path.join(T, 'FromGameModMenus.cs')
    source = '    SourceSha256 = "%s",' % hashlib.sha256(movie).hexdigest()

    def launchers_file(source, end='\n'):
        with open(launcher, 'w', encoding='utf-8', newline='') as f:
            f.write(end.join(['before', '        public static readonly MenuRecipe RaceMenuMenu = new MenuRecipe', '        {',
                              '        ' + source, '            old', '        };', 'after', '']))

    def take(text):
        said = os.path.join(T, 'said.txt')
        with open(said, 'w', encoding='utf-8') as f:
            f.write(text)
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                return real().main(['--take', said, '--recipe', launcher]), ''
        except SystemExit as e:
            return 1, str(e)

    for end in ('\n', '\r\n'):
        launchers_file(source, end)
        code, _ = take('Reading\n' + out + '\nDone\n')
        with open(launcher, encoding='utf-8', newline='') as f:
            have = f.read()
        yes('M4 Build-ModMenus.py --take puts it in the launcher\'s file in place of the old one, line ends kept (%r)' % end,
            code == 0 and have == end.join(['before'] + json.loads(out)['wants'] + ['after', '']) and ', 1, "40")' in have)
    launchers_file('    SourceSha256 = "another",')
    yes('M4   and refuses one made from another version of the mod\'s file, or none at all',
        'another version' in take(out)[1] and 'holds 0 recipes' in take('Done')[1])
    L.tool = real

    for what, args, why in (
            ('a function it does not have', (swf, '--names', 'Colors.hide'), 'no function is named Colors.hide'),
            ('an archive with no path in it', (bsa,), '--in says which movie'),
            ('a path the archive does not have', (bsa, '--in', 'interface/other.swf'), 'has no interface\\other.swf'),
            ('more actions than asked for', (swf, '--names', '*', '--most', '3'), 'more than 3 actions match'),
            ('a file that is no movie', (bsa + '.none',), 'No such file')):
        code, rows = run(*args)
        yes('M5 it stops on %s, saying why' % what, code == 1 and rows[-1]['ok'] is False and why in rows[-1]['why'])

with open(os.path.join(ROOT, 'scripts', 'release', 'nexus-verbs.json'), encoding='utf-8') as f:
    v = json.load(f)['verbs']['Read-NexusFile']
yes('M6 the nexus verb takes -Movie, -Functions as a list and -Made, and names the lister it runs',
    'Movie' in v['params'] and 'Functions' in v['lists'] and v['params'].get('Made') == 'switch' and
    'scripts/dev/List-MovieActions.py' in v['reads'] and 'scripts/mods/Build-ModMenus.py' in v['reads'])

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
