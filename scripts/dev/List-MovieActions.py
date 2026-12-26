"""
List-MovieActions.py

Reads only. Says what the functions of one menu movie (.swf) do, action by
action, from the movie itself or from the one inside a mod's archive (.bsa).
Writes nothing.

    python scripts/dev/List-MovieActions.py <file.swf> [--names <patterns>]
    python scripts/dev/List-MovieActions.py <file.bsa> --in interface/racesex_menu.swf --names "RaceMenu.Set*" [--made]
    pwsh scripts/release/Nexus-Run.ps1 -Line 'Read-NexusFile -Mod 19080 -FileId 743640 -Movie RaceMenu.bsa/interface/racesex_menu.swf -Functions "RaceMenu.Set*" -Made'

WHY (#9531). A tester found no skin tone and no hair colour in character
creation. The launcher makes that menu on each machine by editing RaceMenu's
own movie (scripts/mods/Build-ModMenus.py), and which category a slider
shows under is decided by RaceMenu's code and that edit together. RaceMenu's
movie may not be handed on, so it is in no repository, and until now it could
be read only on a machine with the collection installed. This reads the
functions asked for, where the file is.

What it prints, one JSON object a line:
  {"movie": ..., "bytes": n, "sha256": ...}        the movie, unpacked
  {"made": ..., "sha256": ..., "recipe": true|false}   with --made: the movie
      as the launcher makes it, and whether that is the file the launcher's
      recipe names. What follows is then read from it, not from the mod's.
  {"wants": [...]}   with --made, when it is not: the recipe that makes it,
      as lines of launcher/app/FromGameModMenus.cs. It holds what Thornswood
      changes and nothing of the mod's; Build-ModMenus.py --take puts it there.
  {"names": [...]}                  without --names: every function there is
  {"function": "RaceMenu.SetSliders", "params": [...], "registers": {...},
   "from": n, "to": n}              then its actions, in order:
  {"at": n, "do": "Push", "with": [...]}
  {"read": ..., "functions": n, "ok": true|false, "why": ...}   last

A function is named by the class its code is packed in and the member it is
set on. "<class>.(top)" is the code that runs once and makes the class, its
constants among them. A function inside another is listed by itself, named
after the one it is in. In "with", a string is a constant or a written text,
{"r": n} a register and {"undefined": true} undefined. A Jump or an If says
the place it goes to, in the movie as listed.
"""
import argparse
import fnmatch
import hashlib
import importlib.util
import json
import math
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))

# The actions with no data of their own (SWF File Format Specification 19).
PLAIN = {
    0x04: 'NextFrame', 0x05: 'PreviousFrame', 0x06: 'Play', 0x07: 'Stop', 0x08: 'ToggleQuality', 0x09: 'StopSounds',
    0x0a: 'Add', 0x0b: 'Subtract', 0x0c: 'Multiply', 0x0d: 'Divide', 0x0e: 'Equals', 0x0f: 'Less', 0x10: 'And',
    0x11: 'Or', 0x12: 'Not', 0x13: 'StringEquals', 0x14: 'StringLength', 0x15: 'StringExtract', 0x17: 'Pop',
    0x18: 'ToInteger', 0x1c: 'GetVariable', 0x1d: 'SetVariable', 0x20: 'SetTarget2', 0x21: 'StringAdd',
    0x22: 'GetProperty', 0x23: 'SetProperty', 0x24: 'CloneSprite', 0x25: 'RemoveSprite', 0x26: 'Trace',
    0x27: 'StartDrag', 0x28: 'EndDrag', 0x29: 'StringLess', 0x2a: 'Throw', 0x2b: 'CastOp', 0x2c: 'ImplementsOp',
    0x30: 'RandomNumber', 0x31: 'MBStringLength', 0x32: 'CharToAscii', 0x33: 'AsciiToChar', 0x34: 'GetTime',
    0x35: 'MBStringExtract', 0x36: 'MBCharToAscii', 0x37: 'MBAsciiToChar', 0x3a: 'Delete', 0x3b: 'Delete2',
    0x3c: 'DefineLocal', 0x3d: 'CallFunction', 0x3e: 'Return', 0x3f: 'Modulo', 0x40: 'NewObject',
    0x41: 'DefineLocal2', 0x42: 'InitArray', 0x43: 'InitObject', 0x44: 'TypeOf', 0x45: 'TargetPath',
    0x46: 'Enumerate', 0x47: 'Add2', 0x48: 'Less2', 0x49: 'Equals2', 0x4a: 'ToNumber', 0x4b: 'ToString',
    0x4c: 'PushDuplicate', 0x4d: 'StackSwap', 0x4e: 'GetMember', 0x4f: 'SetMember', 0x50: 'Increment',
    0x51: 'Decrement', 0x52: 'CallMethod', 0x53: 'NewMethod', 0x54: 'InstanceOf', 0x55: 'Enumerate2',
    0x60: 'BitAnd', 0x61: 'BitOr', 0x62: 'BitXor', 0x63: 'BitLShift', 0x64: 'BitRShift', 0x65: 'BitURShift',
    0x66: 'StrictEquals', 0x67: 'Greater', 0x68: 'StringGreater', 0x69: 'Extends',
}
# What DefineFunction2 puts in registers before the body runs, in this order.
PRELOADED = ((0x0001, 'this'), (0x0004, 'arguments'), (0x0010, 'super'), (0x0040, '_root'), (0x0080, '_parent'),
             (0x0100, '_global'))


class MovieError(Exception):
    pass


def tool():
    """Build-ModMenus.py, whose readers and edits these are."""
    spec = importlib.util.spec_from_file_location('menus', os.path.join(REPO, 'scripts', 'mods', 'Build-ModMenus.py'))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def text(b, at):
    end = b.index(0, at)
    return b[at:end].decode('latin-1'), end + 1


def pushed(b, at, end, pool):
    out = []
    while at < end:
        kind = b[at]
        at += 1
        if kind == 0:
            s, at = text(b, at)
            out.append(s)
        elif kind == 1:
            out.append(struct.unpack_from('<f', b, at)[0])
            at += 4
        elif kind == 2:
            out.append(None)
        elif kind == 3:
            out.append({'undefined': True})
        elif kind == 4:
            out.append({'r': b[at]})
            at += 1
        elif kind == 5:
            out.append(bool(b[at]))
            at += 1
        elif kind == 6:            # the two halves of a double are the other way round
            out.append(struct.unpack('<d', b[at + 4:at + 8] + b[at:at + 4])[0])
            at += 8
        elif kind == 7:
            out.append(struct.unpack_from('<i', b, at)[0])
            at += 4
        elif kind in (8, 9):
            n = b[at] if kind == 8 else struct.unpack_from('<H', b, at)[0]
            at += 1 if kind == 8 else 2
            if n >= len(pool):
                raise MovieError('a Push names constant %d of a pool of %d' % (n, len(pool)))
            out.append(pool[n])
        else:
            raise MovieError('a Push holds a value of kind %d, which is not known' % kind)
    if at != end:
        raise MovieError('a Push runs past its end')
    return [round(v, 6) if isinstance(v, float) and math.isfinite(v) else
            str(v) if isinstance(v, float) else v for v in out]


def function_head(b, op, data, end):
    name, at = text(b, data)
    count = struct.unpack_from('<H', b, at)[0]
    at += 2
    params, registers = [], {}
    if op == 0x8e:
        flags = struct.unpack_from('<H', b, at + 1)[0]
        at += 3
        n = 1
        for bit, what in PRELOADED:
            if flags & bit:
                registers[str(n)] = what
                n += 1
    for _ in range(count):
        if op == 0x8e:
            reg = b[at]
            p, at = text(b, at + 1)
            if reg:
                registers[str(reg)] = p
        else:
            p, at = text(b, at)
        params.append(p)
    size = struct.unpack_from('<H', b, at)[0]
    if at + 2 != end:
        raise MovieError('a function head is not the length it says')
    return name, params, registers, size


def functions(b, start, end, package):
    """Each function of one code tag: (name, params, registers, from, to, actions)."""
    out, pool = [], []
    top = {'name': package + '.(top)', 'params': [], 'registers': {}, 'from': start, 'to': end, 'actions': []}
    out.append(top)
    inside = [top]
    at, last = start, []
    while at < end:
        while len(inside) > 1 and at >= inside[-1]['to']:
            inside.pop()
        op = b[at]
        size = struct.unpack_from('<H', b, at + 1)[0] if op >= 0x80 else 0
        data = at + (3 if op >= 0x80 else 1)
        stop = data + size
        if stop > end:
            raise MovieError('the actions of %s run past the end of their tag' % package)
        a = {'at': at}
        inside[-1]['actions'].append(a)
        if op in PLAIN:
            a['do'] = PLAIN[op]
        elif op == 0:
            a['do'] = 'End'
        elif op == 0x96:
            a['do'], a['with'] = 'Push', pushed(b, data, stop, pool)
        elif op in (0x99, 0x9d):
            a['do'], a['to'] = 'Jump' if op == 0x99 else 'If', stop + struct.unpack_from('<h', b, data)[0]
        elif op == 0x87:
            a['do'], a['with'] = 'StoreRegister', [{'r': b[data]}]
        elif op == 0x88:
            pool, p = [], data + 2
            for _ in range(struct.unpack_from('<H', b, data)[0]):
                s, p = text(b, p)
                pool.append(s)
            a['do'], a['constants'] = 'ConstantPool', len(pool)
        elif op in (0x8e, 0x9b):
            name, params, registers, n = function_head(b, op, data, stop)
            member = name or (last[-1] if last and isinstance(last[-1], str) else '(%d)' % at)
            whole = (package if len(inside) == 1 else inside[-1]['name']) + '.' + member
            f = {'name': whole, 'params': params, 'registers': registers, 'from': stop, 'to': stop + n, 'actions': []}
            if f['to'] > inside[-1]['to']:
                raise MovieError('%s ends outside the code it is in' % whole)
            a['do'], a['function'] = 'DefineFunction', whole
            out.append(f)
            inside.append(f)
        else:
            a['do'], a['data'] = 'Action%02X' % op, size
        last = a.get('with', []) if a['do'] == 'Push' else []
        at = stop
    return out


def every_function(menus, plain, what):
    named, found = {}, []
    all_tags = menus.tags(plain, menus.header_end(plain), len(plain), what)
    for code, _, body, _ in all_tags:
        if code == 56:
            n, at = struct.unpack_from('<H', plain, body)[0], body + 2
            for _ in range(n):
                sprite = struct.unpack_from('<H', plain, at)[0]
                named[sprite], at = text(plain, at + 2)
    for code, _, body, end in all_tags:
        if code == 59:
            sprite = struct.unpack_from('<H', plain, body)[0]
            package = re.sub(r'^__Packages\.', '', named.get(sprite, 'sprite%d' % sprite))
            found += functions(plain, body + 2, end, package)
        elif code == 12:
            found += functions(plain, body, end, 'frame%d' % body)
    return found


def made_by_launcher(menus, archive, inner, packed):
    """The movie as the launcher makes it, by the row of MENUS that names it."""
    rows = [m for m in menus.MENUS if m[2].lower() == os.path.basename(archive).lower() and
            m[3].lower() == inner.lower()]
    if not rows:
        raise MovieError('the launcher makes no menu from %s in %s' % (inner, os.path.basename(archive)))
    m = menus.make_from(packed, rows[0])
    sha = hashlib.sha256(m['made']).hexdigest()
    with open(menus.RECIPE, encoding='utf-8') as f:
        known = 'Sha256 = "%s"' % sha in f.read()
    lines = [{'made': m['path'], 'sha256': sha, 'recipe': known}]
    if not known:
        lines.append({'wants': menus.block(m)})
    return menus.unpack(m['made'], m['path']), lines


def say(o):
    print(json.dumps(o, ensure_ascii=True, separators=(', ', ': ')))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument('file')
    ap.add_argument('--in', dest='inner', default='')
    ap.add_argument('--names', default='')
    ap.add_argument('--made', action='store_true')
    ap.add_argument('--most', type=int, default=20000, help='the most actions listed before it stops')
    args = ap.parse_args(argv)
    count, what = 0, args.inner or os.path.basename(args.file)
    try:
        menus = tool()
        inner = args.inner.replace('/', '\\')
        if args.file.lower().endswith('.bsa'):
            if not inner:
                raise MovieError('--in says which movie of the archive to read')
            packed = menus.read_archive(args.file, inner)
        else:
            with open(args.file, 'rb') as f:
                packed = f.read()
        plain = menus.unpack(packed, what)
        say({'movie': what, 'bytes': len(plain), 'sha256': hashlib.sha256(packed).hexdigest()})
        if args.made:
            plain, lines = made_by_launcher(menus, args.file, inner, packed)
            for line in lines:
                say(line)
        found = every_function(menus, plain, what)
        patterns = [p.strip() for p in args.names.split(',') if p.strip()]
        if not patterns:
            say({'names': [f['name'] for f in found]})
        listed = 0
        for p in patterns:
            if not any(fnmatch.fnmatchcase(f['name'].lower(), p.lower()) for f in found):
                raise MovieError('no function is named %s' % p)
        for f in found:
            if not any(fnmatch.fnmatchcase(f['name'].lower(), p.lower()) for p in patterns):
                continue
            count += 1
            listed += len(f['actions'])
            if listed > args.most:
                raise MovieError('more than %d actions match; name fewer functions' % args.most)
            say({'function': f['name'], 'params': f['params'], 'registers': f['registers'],
                 'from': f['from'], 'to': f['to']})
            for a in f['actions']:
                say(a)
    except (MovieError, OSError, ValueError, IndexError, struct.error, SystemExit) as e:
        say({'read': what, 'functions': count, 'ok': False, 'why': str(e)})
        return 1
    say({'read': what, 'functions': count, 'ok': True})
    return 0


if __name__ == '__main__':
    sys.exit(main())
