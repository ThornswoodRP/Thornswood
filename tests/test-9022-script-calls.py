#!/usr/bin/env python3
"""
test-9022-script-calls.py

    python tests/test-9022-script-calls.py

scripts/dev/List-ScriptCalls.py reads what a game script does out of its
.pex (#9022): the calls each function and event makes, the words it
passes, and every engine function it reaches, through the game's own
script functions as well (TranslateToRef is a script function of
ObjectReference that calls the native TranslateTo). This writes small
.pex files of its own in the shape the game's compiler writes them, lays
them in a Data\\Scripts folder, runs the lister over it and checks:

  S1  it names each script and the script it extends, and stops at the
      game's own native one
  S2  each call is named by the script that declares it, and whether it
      is native there
  S3  the words a function passes (an animation name) are listed
  S4  an engine function reached through a script function of the game's
      own is counted, credited to the script that called it
  S5  a global function (Utility.Wait) is counted
  S6  a script in no archive or loose file is named, and the exit is 1;
      with all found the exit is 0
  S7  a folder with no scripts at all stops with exit 1
  S9  a property the script gives a value of its own is listed with it, and
      one it gives none without (#9928)

Runs anywhere with Python 3. Writes only into a temp folder of its own.
"""
import os
import shutil
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-ScriptCalls.py')

passed = failed = 0


def yes(what, ok):
    global passed, failed
    if ok:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


class Pex(object):
    """Writes a .pex of one object, big endian, the way Skyrim's compiler does."""

    def __init__(self, name, parent):
        self.strings = ['']
        self.name, self.parent = name, parent
        self.states = {}
        self.props = []

    def s(self, text):
        if text not in self.strings:
            self.strings.append(text)
        return self.strings.index(text)

    def fn(self, state, name, flags=0, params=(), locals_=(), code=()):
        self.states.setdefault(state, []).append((name, flags, params, locals_, code))

    def _w(self, text):
        b = text.encode('latin-1')
        return struct.pack('>H', len(b)) + b

    def _val(self, v):
        kind, x = v
        if kind == 'id':
            return struct.pack('>BH', 1, self.s(x))
        if kind == 'str':
            return struct.pack('>BH', 2, self.s(x))
        if kind == 'int':
            return struct.pack('>Bi', 3, x)
        if kind == 'none':
            return struct.pack('>B', 0)
        raise ValueError(kind)

    def build(self):
        body = b''
        # Strings first, so every index is known before the table is written.
        for state, fns in self.states.items():
            self.s(state)
            for name, _f, params, locals_, code in fns:
                self.s(name)
                for n, t in list(params) + list(locals_):
                    self.s(n)
                    self.s(t)
                for _op, args in code:
                    for a in args:
                        if a[0] in ('id', 'str'):
                            self.s(a[1])
        for name, kind, start in self.props:
            for text in (name, kind, '::%s_var' % name) + ((start[1],) if start[0] in ('id', 'str') else ()):
                self.s(text)
        self.s(self.name)
        self.s(self.parent)
        self.s('None')
        obj = struct.pack('>H', self.s(self.name)) + struct.pack('>I', 0)
        obj += struct.pack('>HHIH', self.s(self.parent), 0, 0, 0)
        # Each property is an auto one, kept in a variable that holds its value.
        obj += struct.pack('>H', len(self.props))
        for name, kind, start in self.props:
            obj += struct.pack('>HHI', self.s('::%s_var' % name), self.s(kind), 0) + self._val(start)
        obj += struct.pack('>H', len(self.props))
        for name, kind, _start in self.props:
            obj += struct.pack('>HHHIBH', self.s(name), self.s(kind), 0, 0, 7, self.s('::%s_var' % name))
        obj += struct.pack('>H', len(self.states))
        for state, fns in self.states.items():
            obj += struct.pack('>HH', self.s(state), len(fns))
            for name, flags, params, locals_, code in fns:
                obj += struct.pack('>HHHIB', self.s(name), self.s('None'), 0, 0, flags)
                obj += struct.pack('>H', len(params)) + b''.join(struct.pack('>HH', self.s(n), self.s(t)) for n, t in params)
                obj += struct.pack('>H', len(locals_)) + b''.join(struct.pack('>HH', self.s(n), self.s(t)) for n, t in locals_)
                obj += struct.pack('>H', len(code))
                for op, args in code:
                    obj += struct.pack('>B', op) + b''.join(self._val(a) for a in args)
        body = struct.pack('>IBBHQ', 0xFA57C0DE, 3, 2, 1, 0)
        body += self._w('x.psc') + self._w('u') + self._w('m')
        body += struct.pack('>H', len(self.strings)) + b''.join(self._w(t) for t in self.strings)
        body += struct.pack('>B', 0)  # no debug info
        body += struct.pack('>H', 0)  # user flags
        body += struct.pack('>H', 1) + obj
        return body


NATIVE = 2
GLOBAL = 1


def call(method, target, *args):
    return (0x17, [('id', method), ('id', target), ('id', '::nonevar'), ('int', len(args))] + list(args))


def static(cls, method, *args):
    return (0x19, [('id', cls), ('id', method), ('id', '::nonevar'), ('int', len(args))] + list(args))


def write(folder):
    scripts = os.path.join(folder, 'Data', 'Scripts')
    os.makedirs(scripts)
    form = Pex('Form', '')
    form.fn('', 'GetFormID', NATIVE)
    ref = Pex('ObjectReference', 'Form')
    ref.fn('', 'PlayAnimation', NATIVE, params=[('asAnim', 'String')])
    ref.fn('', 'TranslateTo', NATIVE)
    ref.fn('', 'TranslateToRef', 0, params=[('arTarget', 'ObjectReference')],
           code=[call('TranslateTo', 'self')])
    util = Pex('Utility', '')
    util.fn('', 'Wait', NATIVE | GLOBAL, params=[('afSeconds', 'Float')])
    base = Pex('PuzzleBase', 'ObjectReference')
    base.fn('', 'Turn', 0, code=[call('PlayAnimation', 'self', ('str', 'Trigger01'))])
    piece = Pex('PuzzlePiece', 'PuzzleBase')
    piece.props = [('EndingHeight', 'Int', ('int', -5)), ('Keyhole', 'ObjectReference', ('none', None)),
                   ('FireAnim', 'String', ('str', 'down05'))]
    piece.fn('', 'OnActivate', 0, params=[('akActionRef', 'ObjectReference')],
             code=[call('Turn', 'self'), call('TranslateToRef', 'akActionRef', ('id', 'akActionRef')),
                   static('Utility', 'Wait', ('int', 1))])
    piece.fn('', 'OnLoad', 0, locals_=[('abUp', 'Bool')],
             code=[(0x16, [('id', 'abUp'), ('int', 2)]), call('Turn', 'self')])
    for p in (form, ref, util, base, piece):
        with open(os.path.join(scripts, p.name + '.pex'), 'wb') as fh:
            fh.write(p.build())
    open(os.path.join(folder, 'Data', 'Skyrim.esm'), 'wb').close()
    with open(os.path.join(folder, 'plugins.txt'), 'w') as fh:
        fh.write('*Skyrim.esm\n')


def run(folder, names, data='Data'):
    p = subprocess.run([sys.executable, LISTER, '--data', os.path.join(folder, data),
                        '--plugins', os.path.join(folder, 'plugins.txt'), '--scripts', names],
                       capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


work = tempfile.mkdtemp(prefix='test-9022-')
try:
    write(work)
    code, out = run(work, 'PuzzlePiece')
    lines = out.splitlines()
    yes('S1 the script and the one it extends are named', any(l.startswith('== PuzzlePiece (extends PuzzleBase)') for l in lines) and
        any(l.startswith('== PuzzleBase (extends ObjectReference)') for l in lines))
    yes('S1 it stops at the game\'s own native script', any(l.startswith('== ObjectReference') and 'native functions' in l for l in lines) and
        not any(l.startswith('== Form') for l in lines))
    yes('S2 a call to its parent\'s function is named by the parent, as a script function',
        any('PuzzleBase.Turn  (on self, script)' in l for l in lines))
    yes('S2 a call to a native function is named by the script that declares it, as native',
        any('ObjectReference.PlayAnimation  (on self, native)' in l for l in lines))
    yes('S3 the animation name passed is listed', any("words: 'Trigger01'" in l for l in lines))
    at = out.find('ENGINE FUNCTIONS CALLED')
    tail = out[at:] if at >= 0 else ''
    yes('S4 TranslateTo, reached through TranslateToRef, is counted for PuzzlePiece',
        'ObjectReference.TranslateTo  <- PuzzlePiece' in tail)
    yes('S4 PlayAnimation, reached through PuzzleBase.Turn, is counted', 'ObjectReference.PlayAnimation  <- PuzzleBase' in tail)
    yes('S5 the global Utility.Wait is counted', 'Utility.Wait  <- PuzzlePiece' in tail)
    yes('S4 a script function is not counted as an engine function', 'TranslateToRef' not in tail and 'Turn ' not in tail)
    yes('S8 every function\'s instructions are listed, numbered, a jump with the number it goes to',
        any(' '.join(l.split()) == '| 0 jmpf abUp -> 2' for l in lines) and any(' '.join(l.split()).startswith('| 1 callmethod Turn self') for l in lines))
    yes('S9 a property is listed with the value the script gives it, and without one when it gives none',
        all(('   property ' + p) in lines for p in ("Int EndingHeight = -5", "String FireAnim = 'down05'", 'ObjectReference Keyhole')))
    yes('S6 all found: exit 0', code == 0)
    code, out = run(work, 'PuzzlePiece,NoSuchScript')
    yes('S6 a script found nowhere is named, exit 1', code == 1 and 'NOT FOUND in any archive or loose file: NoSuchScript' in out)
    os.makedirs(os.path.join(work, 'Empty'))
    open(os.path.join(work, 'Empty', 'Skyrim.esm'), 'wb').close()
    code, out = run(work, 'PuzzlePiece', data='Empty')
    yes('S7 a folder with no scripts stops, exit 1', code == 1 and out.startswith('STOP.'))
finally:
    shutil.rmtree(work, ignore_errors=True)

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
