#!/usr/bin/env python3
"""
List-ScriptCalls.py

    python scripts/dev/List-ScriptCalls.py --data <Data folder> --plugins <plugins.txt>
        --scripts defaultPuzzlePillarScript,HallofStoriesKeyholeScript

What a game script does, read out of its compiled .pex: for each script
named, and each script it extends up to the game's own native ones, its
properties with the value each starts at where the script gives one (a
placed thing that sets none has that one, #9928), its states, and in every function and event of every state the
calls it makes in order (a method on a thing, a global function, its
parent's version), the properties it reads and sets on other things, and
the words it passes (animation and event names), and then the function's
instructions, numbered, so what it decides and in what order can be read
(a call list alone does not say whether a loop activates every second or
only when two states differ). At the end, every engine function the
scripts call, by the native script that declares it.

WHY (#9022, #8190, #8994, #8991). The server is about to run the game's
own scripts (#5035), and the gamemode blocks that answered Skyrim's
puzzles, traps and plates by hand come out when it does. A game script
that calls an engine function the server lacks stops there ("Method not
found"), so before a block goes, the functions its scripts call are
measured against the fork's list. The scripts are in Skyrim's archives
and the script pack, which only a game PC and the box hold (on the box,
the scripts the deploy agent laid for the server, #9908), so this runs on the box through the deploy gate's
List-GameData verb (-Lister ScriptCalls -Scripts ...).

Which copy of a script is read is the one the game would load: archives
in load order, a later one winning, then loose files over all of them
(Audit-PapyrusEvents.py's script_index, which this uses).

Read only: it writes nothing. Exits 1 when the data folder holds no
scripts or a named script is in none of them.
"""
import argparse
import importlib.util
import os
import struct
import sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

_spec = importlib.util.spec_from_file_location('audit_papyrus', os.path.join(HERE, 'Audit-PapyrusEvents.py'))
audit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(audit)

PEX_MAGIC = 0xFA57C0DE
OPNAMES = ['nop', 'iadd', 'fadd', 'isub', 'fsub', 'imul', 'fmul', 'idiv', 'fdiv', 'imod',
           'not', 'ineg', 'fneg', 'assign', 'cast', 'cmp_eq', 'cmp_lt', 'cmp_le', 'cmp_gt',
           'cmp_ge', 'jmp', 'jmpt', 'jmpf', 'callmethod', 'callparent', 'callstatic',
           'return', 'strcat', 'propget', 'propset', 'array_create', 'array_length',
           'array_getelement', 'array_setelement', 'array_findelement', 'array_rfindelement']
OPERANDS = audit.OPERANDS
CALLMETHOD, CALLPARENT, CALLSTATIC = 0x17, 0x18, 0x19
PROPGET, PROPSET = 0x1C, 0x1D
FLAG_GLOBAL, FLAG_NATIVE = 1, 2
# The deepest a parent chain is followed. Skyrim's are four or five long.
MAX_CHAIN = 12


class Reader(object):
    def __init__(self, data):
        self.b, self.p = data, 0

    def u8(self):
        v = self.b[self.p]
        self.p += 1
        return v

    def u16(self):
        v = struct.unpack_from('>H', self.b, self.p)[0]
        self.p += 2
        return v

    def u32(self):
        v = struct.unpack_from('>I', self.b, self.p)[0]
        self.p += 4
        return v

    def wstr(self):
        n = self.u16()
        s = self.b[self.p:self.p + n]
        self.p += n
        return s.decode('latin-1')

    def value(self):
        t = self.u8()
        if t == 0:
            return (0, None)
        if t in (1, 2):
            return (t, self.u16())
        if t == 3:
            v = struct.unpack_from('>i', self.b, self.p)[0]
            self.p += 4
            return (3, v)
        if t == 4:
            v = struct.unpack_from('>f', self.b, self.p)[0]
            self.p += 4
            return (4, v)
        if t == 5:
            return (5, self.u8())
        raise ValueError('operand type %d at %d' % (t, self.p - 1))


def read_function(r, names):
    """One function: flags, parameters, locals and its instructions, each
    instruction an (opcode, [operands]) with a call's arguments appended."""
    ret = names[r.u16()]
    r.u16()
    r.u32()
    flags = r.u8()
    params = [(names[r.u16()], names[r.u16()]) for _ in range(r.u16())]
    locals_ = [(names[r.u16()], names[r.u16()]) for _ in range(r.u16())]
    code = []
    for _ in range(r.u16()):
        op = r.u8()
        if op >= len(OPERANDS):
            raise ValueError('opcode %d' % op)
        args = [r.value() for _ in range(OPERANDS[op])]
        if op in (CALLMETHOD, CALLPARENT, CALLSTATIC):
            t, n = r.value()
            if t != 3:
                raise ValueError('call without an argument count')
            args += [r.value() for _ in range(n)]
        code.append((op, args))
    return {'ret': ret, 'flags': flags, 'params': params, 'locals': locals_, 'code': code}


def parse(data):
    """The first object of a .pex, whole."""
    r = Reader(data)
    if r.u32() != PEX_MAGIC:
        raise ValueError('not a .pex')
    r.u8()
    r.u8()
    r.u16()
    r.p += 8
    r.wstr()
    r.wstr()
    r.wstr()
    names = [r.wstr() for _ in range(r.u16())]
    if r.u8():
        r.p += 8
        for _ in range(r.u16()):
            r.p += 7
            lines = r.u16()
            r.p += 2 * lines
    for _ in range(r.u16()):
        r.u16()
        r.u8()
    if r.u16() < 1:
        raise ValueError('no object')
    obj = {'name': names[r.u16()]}
    r.u32()
    obj['parent'] = names[r.u16()]
    r.u16()
    r.u32()
    obj['auto'] = names[r.u16()]
    obj['vars'], starts = {}, {}
    for _ in range(r.u16()):
        vname = names[r.u16()]
        vtype = names[r.u16()]
        r.u32()
        starts[vname.lower()] = r.value()
        obj['vars'][vname.lower()] = vtype
    obj['props'] = []
    for _ in range(r.u16()):
        pname = names[r.u16()]
        ptype = names[r.u16()]
        r.u16()
        r.u32()
        f = r.u8()
        start = None
        if f & 4:
            start = starts.get(names[r.u16()].lower())
        else:
            if f & 5 == 1:
                read_function(r, names)
            if f & 6 == 2:
                read_function(r, names)
        obj['props'].append((pname, ptype, start))
    obj['states'] = []
    for _ in range(r.u16()):
        state = names[r.u16()]
        fns = []
        for _ in range(r.u16()):
            fname = names[r.u16()]
            fns.append((fname, read_function(r, names)))
        obj['states'].append((state, fns))
    obj['names'] = names
    return obj


def operand(names, v):
    """One operand as the listing shows it: a name bare, words quoted."""
    kind, x = v
    if kind == 0:
        return 'none'
    if kind == 1:
        return names[x]
    if kind == 2:
        return repr(names[x])
    if kind == 5:
        return 'true' if x else 'false'
    if kind == 4:
        return '%g' % x
    return str(x)


def code_lines(obj, fn):
    """Every instruction of a function, numbered, a jump with the number it
    goes to: what a function decides and in which order, which the calls
    alone do not say (a loop that activates only when two states differ)."""
    names = obj['names']
    out = []
    for i, (op, args) in enumerate(fn['code']):
        shown = [operand(names, a) for a in args]
        if op in (0x14, 0x15, 0x16) and args and args[-1][0] == 3:
            shown[-1] = '-> %d' % (i + args[-1][1])
        out.append('%3d %s %s' % (i, OPNAMES[op], ' '.join(shown)))
    return out


def declared(obj):
    """{function name in lower case: flags} over every state of a script."""
    out = {}
    for _state, fns in obj['states']:
        for fname, fn in fns:
            out.setdefault(fname.lower(), fn['flags'])
    return out


class Library(object):
    """Scripts by name, parsed when first asked."""

    def __init__(self, index):
        self.index, self.cache = index, {}

    def get(self, name):
        key = name.lower()
        if key not in self.cache:
            hit = self.index.get(key)
            self.cache[key] = (hit[0], parse(hit[1])) if hit else None
        return self.cache[key]

    def chain(self, name):
        out, seen = [], set()
        while name and name.lower() not in seen and len(out) < MAX_CHAIN:
            seen.add(name.lower())
            got = self.get(name)
            if not got:
                break
            out.append(got)
            name = got[1]['parent']
        return out

    def owner(self, type_name, method):
        """Which script in type_name's chain declares method, and whether it
        is native there: (script, 'native'|'script'|'global native'|None)."""
        for _src, obj in self.chain(type_name):
            flags = declared(obj).get(method.lower())
            if flags is not None:
                if flags & FLAG_NATIVE:
                    return obj['name'], ('global native' if flags & FLAG_GLOBAL else 'native')
                return obj['name'], 'script'
        return type_name, None


def var_type(obj, fn, ident):
    low = ident.lower()
    if low == 'self':
        return obj['name']
    for n, t in fn['params'] + fn['locals']:
        if n.lower() == low:
            return t
    return obj['vars'].get(low, '?')


def calls_of(lib, obj, fn):
    """Each call a function makes: (text, owner script, method, kind), and
    the words it passes."""
    names = obj['names']
    out, words = [], []
    for op, args in fn['code']:
        for t, v in args:
            if t == 2:
                s = names[v]
                if s and s not in words:
                    words.append(s)
        if op == CALLMETHOD:
            method, target = names[args[0][1]], names[args[1][1]]
            where, kind = lib.owner(var_type(obj, fn, target), method)
            out.append(('%s.%s  (on %s%s)' % (where, method, target, '' if kind is None else ', ' + kind),
                        where, method, kind))
        elif op == CALLSTATIC:
            where, kind = lib.owner(names[args[0][1]], names[args[1][1]])
            method = names[args[1][1]]
            out.append(('%s.%s  (global%s)' % (where, method, '' if kind is None else ', ' + kind),
                        where, method, kind))
        elif op == CALLPARENT:
            method = names[args[0][1]]
            where, kind = lib.owner(obj['parent'], method)
            out.append(('parent %s.%s%s' % (where, method, '' if kind is None else '  (' + kind + ')'),
                        where, method, kind))
        elif op in (PROPGET, PROPSET):
            prop, target = names[args[0][1]], names[args[1][1]]
            if target.lower() != 'self':
                out.append(('%s %s.%s' % ('get' if op == PROPGET else 'set',
                                          var_type(obj, fn, target), prop), None, None, None))
    return out, words


def functions_named(obj, method):
    low = method.lower()
    return [fn for _s, fns in obj['states'] for n, fn in fns if n.lower() == low]


def engine_calls(lib, start, natives):
    """Every engine function reached from the calls in start, through the
    script functions they call (a library function such as TranslateToRef
    calls TranslateTo), each credited to the script it started in."""
    todo, seen = list(start), set()
    while todo:
        origin, where, method, kind = todo.pop()
        if where is None:
            continue
        key = (where.lower(), method.lower())
        if kind in ('native', 'global native'):
            natives['%s.%s' % (where, method)].add(origin)
            continue
        if kind is None:
            natives['? %s.%s (no script declares it)' % (where, method)].add(origin)
            continue
        if (origin, key) in seen:
            continue
        seen.add((origin, key))
        got = lib.get(where)
        if not got:
            continue
        for fn in functions_named(got[1], method):
            for _text, w, m, k in calls_of(lib, got[1], fn)[0]:
                todo.append((origin, w, m, k))


def is_library(obj):
    """The game's own native scripts (ObjectReference, Form, Actor and the
    like) declare native functions; a script on a placed thing does not."""
    return any(fn['flags'] & FLAG_NATIVE for _s, fns in obj['states'] for _n, fn in fns)


def main():
    ap = argparse.ArgumentParser(description='What named game scripts call, read out of their .pex.')
    ap.add_argument('--data', required=True)
    ap.add_argument('--plugins', required=True)
    ap.add_argument('--scripts', required=True, help='script names, comma separated')
    args = ap.parse_args()
    if not os.path.isdir(args.data):
        print('STOP. %s is not a folder.' % args.data)
        return 1
    order, _missing = audit.load_order(args.data, args.plugins)
    stats = defaultdict(int)
    stats['unreadable archives'] = []
    try:
        index = audit.script_index(args.data, order, stats)
    except audit.NoScripts as exc:
        print('STOP. %s' % exc)
        return 1
    lib = Library(index)
    natives = defaultdict(set)
    lacking = []
    shown = set()
    for name in [s for s in args.scripts.split(',') if s]:
        chain = lib.chain(name)
        if not chain:
            lacking.append(name)
            continue
        for src, obj in chain:
            if obj['name'].lower() in shown:
                break
            shown.add(obj['name'].lower())
            if is_library(obj):
                print('== %s (extends %s) from %s: the game\'s own, with native functions' % (obj['name'], obj['parent'] or '-', src))
                break
            print('== %s (extends %s) from %s' % (obj['name'], obj['parent'] or '-', src))
            for pname, ptype, start in obj['props']:
                print('   property %s %s%s' % (ptype, pname, '' if start is None or start[0] == 0
                                               else ' = ' + operand(obj['names'], start)))
            if obj['auto']:
                print('   starts in state %s' % obj['auto'])
            for state, fns in obj['states']:
                for fname, fn in fns:
                    if not fn['code'] or fname.lower() in ('gotostate', 'getstate'):
                        continue
                    calls, words = calls_of(lib, obj, fn)
                    print('   [%s] %s(%s)' % (state or 'empty state', fname,
                                             ', '.join('%s %s' % (t, n) for n, t in fn['params'])))
                    for text, _w, _m, _k in calls:
                        print('      ' + text)
                    if words:
                        print('      words: ' + ', '.join(repr(w) for w in words))
                    for line in code_lines(obj, fn):
                        print('      | ' + line)
                    engine_calls(lib, [(obj['name'], w, m, k) for _t, w, m, k in calls], natives)
    print('')
    print('ENGINE FUNCTIONS CALLED (%d)' % len(set(k.lower() for k in natives)))
    merged = {}
    for key in natives:
        merged.setdefault(key.lower(), (key, set()))[1].update(natives[key])
    for low in sorted(merged):
        key, who = merged[low]
        print('   %s  <- %s' % (key, ', '.join(sorted(who))))
    if lacking:
        print('')
        print('NOT FOUND in any archive or loose file: %s' % ', '.join(lacking))
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
