"""
List-AttackAnimations.py

Read only. Says where Skyrim keeps the behaviour graphs and the animation
data that time an attack, and dumps them for a few creatures, so the timing
can be read from the game's own files. Writes nothing.

WHY (#8986, #9000). A server NPC swings again as soon as the engine's
anti-cheat floor allows (about every 0.8 s for a bite), and each swing's
damage lands when it starts, so on the 13 Dec Main playtest a frostbite
spider's three seen bites were seven. The fix paces each swing by the attack
the game plays for it: the clip the race's behaviour graph plays for the
attack event the server sends, how long it runs and when its hit frame is.
Those live in the behaviour files (.hkx) under meshes\\actors and in
meshes\\animationdatasinglefile.txt, inside the game's archives, which only
the box holds. They are in Skyrim - Animations.bsa: on 21 Dec this found
none in the thirteen archives the box kept then, so that archive joined
them (scripts/mods/OnBox.ps1). It lists first and reads second:

    pwsh scripts/vps/Box-Run.ps1 -Line 'List-GameData -Lister AttackAnimations'

WHAT IT PRINTS
  ARCHIVE <archive> <files>                      every archive in --data
  NAME <archive> <path> <bytes>                  every behaviour, project and
                                                 animation data file in it
  SINGLEFILE <path> <lines>, then "ADS <n> <line>" for every line of
                                                 animationdatasinglefile.txt
  HKX <path> <bytes> version <v> objects <n>     for each behaviour of the
                                                 creatures in SAMPLE, then:
  OBJ <i> <class> at <offset> size <bytes>
  STR <i> +<offset> <text>     a string the object points at
  PTR <i> +<offset> -> <j>     another object it points at
  HEX <i> +<offset> <hex>      the object's bytes, 32 a line, for the classes
                               in DUMPED (those that say which state an event
                               goes to and which clip a state plays)
  NONE <what>                  something looked for and not found

A Havok packfile (hk_2010.2.0-r1, what Skyrim Special Edition ships) is read
only as far as the file format goes: its sections, and the fixups that say
where each object starts, which class it is, and where its pointers lead. No
class layout is assumed here; the dump is what the layouts are read from.
"""
import argparse
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bsa  # noqa: E402

# The creatures of the 13 Dec reports (a frostbite spider, a Falmer, a
# troll) and a draugr (#8615), by their folder under meshes\actors.
SAMPLE = ('frostbitespider', 'falmer', 'troll', 'draugr')
DUMPED = {
    'hkbBehaviorGraphStringData', 'hkbStateMachine', 'hkbStateMachineStateInfo',
    'hkbStateMachineTransitionInfoArray', 'hkbClipGenerator', 'hkbClipTriggerArray',
    'hkbBehaviorReferenceGenerator', 'hkbManualSelectorGenerator', 'hkbBlenderGeneratorChild',
    'hkbModifierGenerator', 'hkbStateMachineEventPropertyArray', 'BSiStateTaggingGenerator',
    'BSCyclicBlendTransitionGenerator', 'hkbCharacterStringData', 'hkbProjectStringData',
}
WANTED = re.compile(r'^meshes[\\/]+(actors[\\/].*\.hkx|animation(set)?datasinglefile\.txt)$', re.IGNORECASE)
BEHAVIOUR = re.compile(r'[\\/]behaviors?[\\/][^\\/]+\.hkx$|project\.hkx$|[\\/]characters?[\\/][^\\/]+\.hkx$',
                       re.IGNORECASE)


def norm(path):
    return path.replace('/', '\\').lower()


def cstring(data, at):
    end = data.find(b'\x00', at)
    if end < 0 or end - at > 512:
        return None
    raw = data[at:end]
    if not raw or any(c < 32 or c > 126 for c in raw):
        return None
    return raw.decode('ascii')


def packfile(b):
    """The objects of a packfile: [(offset, size, class)], the data section,
    and its local and global fixups."""
    magic0, magic1, _tag, version = struct.unpack_from('<IIii', b, 0)
    if (magic0, magic1) != (0x57E0E057, 0x10C0C010):
        raise ValueError('not a Havok packfile')
    count = struct.unpack_from('<i', b, 20)[0]
    head = 64 + (16 if version >= 11 else 0)
    size = 64 if version >= 11 else 48
    sections = []
    for s in range(count):
        o = head + s * size
        tag = b[o:o + 19].split(b'\x00', 1)[0].decode('ascii', 'replace')
        start, local, glob, virt, exports, imports, end = struct.unpack_from('<7i', b, o + 20)
        sections.append({'tag': tag, 'start': start, 'local': local, 'global': glob, 'virtual': virt,
                         'exports': exports, 'end': end})
    names = next(s for s in sections if s['tag'] == '__classnames__')
    data = next(s for s in sections if s['tag'] == '__data__')
    base = data['start']
    body = b[base:base + data['local']]

    def triples(a, z):
        out = []
        for o in range(base + a, base + z - 11, 12):
            src, sec, dst = struct.unpack_from('<iii', b, o)
            if src >= 0:
                out.append((src, sec, dst))
        return out

    local = []
    for o in range(base + data['local'], base + data['global'] - 7, 8):
        src, dst = struct.unpack_from('<ii', b, o)
        if src >= 0:
            local.append((src, dst))
    glob = triples(data['global'], data['virtual'])
    virt = triples(data['virtual'], data['exports'])
    starts = sorted((src, cstring(b, names['start'] + off) or '?') for src, _sec, off in virt)
    objects = []
    for i, (src, cls) in enumerate(starts):
        end = starts[i + 1][0] if i + 1 < len(starts) else len(body)
        objects.append((src, end - src, cls))
    return version, objects, body, local, glob


def dump(path, b):
    try:
        version, objects, body, local, glob = packfile(b)
    except Exception as e:  # said, not hidden
        print('HKX %s %d could not be read: %s' % (path, len(b), e))
        return
    print('HKX %s %d version %d objects %d' % (path, len(b), version, len(objects)))
    index = {o[0]: i for i, o in enumerate(objects)}
    starts = [o[0] for o in objects]

    def owner(at):
        lo, hi = 0, len(starts) - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            if starts[mid] <= at:
                lo = mid + 1
            else:
                hi = mid - 1
        return hi
    strs, ptrs = {}, {}
    for src, dst in local:
        i = owner(src)
        if i >= 0:
            text = cstring(body, dst)
            if text is not None:
                strs.setdefault(i, []).append((src - objects[i][0], text))
    for src, _sec, dst in glob:
        i = owner(src)
        if i >= 0 and dst in index:
            ptrs.setdefault(i, []).append((src - objects[i][0], index[dst]))
    for i, (at, size, cls) in enumerate(objects):
        print('OBJ %d %s at %d size %d' % (i, cls, at, size))
        for off, text in strs.get(i, []):
            print('STR %d +%d %s' % (i, off, text))
        for off, j in ptrs.get(i, []):
            print('PTR %d +%d -> %d' % (i, off, j))
        if cls in DUMPED:
            for o in range(0, size, 32):
                print('HEX %d +%d %s' % (i, o, body[at + o:at + min(size, o + 32)].hex()))


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    p.add_argument('--data', required=True, help='the Data folder, with the game archives in it')
    args = p.parse_args()
    archives = sorted(n for n in os.listdir(args.data) if n.lower().endswith('.bsa'))
    found = {}
    for archive in archives:
        path = os.path.join(args.data, archive)
        try:
            entries = bsa.names(path)
        except Exception as e:  # said, not hidden
            print('ARCHIVE %s could not be read: %s' % (archive, e))
            continue
        print('ARCHIVE %s %d' % (archive, len(entries)))
        for name in sorted(entries):
            if WANTED.match(norm(name)) and (BEHAVIOUR.search(norm(name)) or name.lower().endswith('.txt')):
                found.setdefault(norm(name), (archive, name))
                print('NAME %s %s' % (archive, name))
    if not found:
        print('NONE no behaviour file and no animation data in any archive in %s' % args.data)
        return 0
    wanted = {}
    for key, (archive, name) in found.items():
        parts = key.split('\\')
        if key.endswith('.txt') or (len(parts) > 2 and parts[2] in SAMPLE):
            wanted.setdefault(archive, []).append(name)
    for archive, names in sorted(wanted.items()):
        folders = sorted({n.replace('/', '\\').rsplit('\\', 1)[0] for n in names})
        files = {}
        for folder in folders:
            for k, v in bsa.read(os.path.join(args.data, archive), folder).items():
                files[norm(k)] = v
        for name in sorted(names):
            b = files.get(norm(name))
            if b is None:
                print('NONE %s was listed in %s and could not be read' % (name, archive))
            elif name.lower().endswith('animationdatasinglefile.txt'):
                lines = b.decode('latin-1').splitlines()
                print('SINGLEFILE %s %d' % (name, len(lines)))
                for n, line in enumerate(lines):
                    print('ADS %d %s' % (n, line))
            elif name.lower().endswith('.txt'):
                print('SINGLEFILE %s %d (not dumped)' % (name, len(b.splitlines())))
            else:
                dump(name, b)
    return 0


if __name__ == '__main__':
    sys.exit(main())
