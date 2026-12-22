"""
attack_timings.py

What the game plays for each attack: for every behaviour project in the
game's animation data, each attack event its behaviour graphs answer, the
clip that event starts, how long that clip runs and when its blows land. Read
from the game's own files (the behaviour graphs under meshes\\actors and
meshes\\animationdatasinglefile.txt, in Skyrim - Animations.bsa), which only
the box holds. Writes nothing.

WHY (#8986, #9000, #9553). A server NPC swings again as soon as the engine's
weapon speed floor allows (0.77 s for a bite) and its blow lands the moment
the swing starts. The game plays each attack as a clip that runs longer and
strikes partway through: a frostbite spider's attackStart_Bite1 plays
Attack_BiteHigh, 1.17 s long with its HitFrame at 0.63 s (measured on the box
on 22 Dec 2026). Pacing a server swing by its clip takes, for each attack
event, the clip it plays; this reads that out of the graphs.

HOW AN EVENT FINDS ITS CLIP. A state machine's transitions each name the
event that fires them and the state they go to, and when their flags say so
a nested state of that state (the spider's attackStart_Bite1 goes to
AttackState and, nested in it, state 6, Attack_BiteHigh). A state plays its
generator; generators are followed down to clip generators: a state machine
entered with no nested state starts at its start state, a reference to
another behaviour file is followed into that file, where the same event is
looked for again. A selector or a start state chosen by a variable can play
more than one clip; the variable is named with them.

THE LAYOUTS. A Havok packfile (hk_2010.2.0-r1, Skyrim Special Edition's) is
read as far as the file format goes, as List-AttackAnimations.py read it:
its objects, their classes and the fixups that say where each pointer and
string leads. The offsets of the fields read here are the 64-bit layouts of
hk_2010, checked against the dumps of the spider, Falmer, troll and draugr
behaviours on the box (22 Dec 2026): a state machine's name at +56 and start
state id at +104; a state's transitions at +80, generator at +88, name at
+96 and id at +104; a transition array's count at +24 and its 72-byte
entries from +32, each with its event id at +48, the state it goes to at
+52, the nested state at +60 and its flags at +66 (0x2000: the nested state
is given; 0x20: disabled); a clip generator's name at +56; the event names
of the graph's string data in the array at +16 and its variable names in the
one at +48.

THE ANIMATION DATA. animationdatasinglefile.txt lists the projects, then for
each its behaviour files and, when it has data, every clip generator by name
with its animation index, playback speed, crop at the start and the end, and
its triggers ("HitFrame:0.633333"), then each animation's length. A clip's
length is the animation's, less the crops, over the speed; a trigger's time
is from the clip's start, over the speed.
"""
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bsa  # noqa: E402

SINGLEFILE = 'meshes\\animationdatasinglefile.txt'
# The events that start an attack: attackStart, attackStart_Bite1,
# AttackStartLungeBite, attackPowerStartForward1, bashStart and the like.
ATTACK_EVENT = re.compile(r'^(?!attackwin)(attack|bash)[a-z0-9_]*start', re.IGNORECASE)
TO_NESTED = 0x2000
DISABLED = 0x20
# Followed no further: what decides nothing about which clip plays.
NOT_FOLLOWED = {'hkbStateMachineTransitionInfoArray', 'hkbVariableBindingSet',
                'hkbStateMachineEventPropertyArray', 'hkbClipTriggerArray', 'hkbBoneWeightArray',
                'hkbBlendingTransitionEffect', 'hkbBoneIndexArray', 'hkbExpressionDataArray',
                'hkbEventRangeDataArray', 'hkbBehaviorGraphData', 'hkbBehaviorGraphStringData',
                'hkbVariableValueSet', 'hkbStringEventPayload', 'hkbExpressionCondition',
                'hkbStringCondition', 'BSBoneSwitchGeneratorBoneData'}


def norm(path):
    return path.replace('/', '\\').lower()


def joined(folder, relative):
    """folder\\relative, lowered, with . and .. taken out (a project names
    a shared behaviour as ..\\Bow\\Behaviors\\BowBehavior.hkx)."""
    parts = []
    for part in norm(folder + '\\' + relative).split('\\'):
        if part == '..':
            if parts:
                parts.pop()
        elif part not in ('', '.'):
            parts.append(part)
    return '\\'.join(parts)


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


class Behaviour:
    """One behaviour file, read for the fields above."""

    def __init__(self, name, raw):
        self.name = name
        _v, self.objects, self.body, local, glob = packfile(raw)
        self.local = dict(local)
        self.start = {o[0]: i for i, o in enumerate(self.objects)}
        self.glob = {src: self.start[dst] for src, _sec, dst in glob if dst in self.start}
        self.cls = [o[2] for o in self.objects]
        self.outgoing = {}
        starts = [o[0] for o in self.objects]
        for src, j in self.glob.items():
            i = self._owner(starts, src)
            if i >= 0:
                self.outgoing.setdefault(i, []).append((src - starts[i], j))
        for v in self.outgoing.values():
            v.sort()
        data = self.find('hkbBehaviorGraphStringData')
        self.events = self.strings_of(data, 16) if data is not None else []
        self.variables = self.strings_of(data, 48) if data is not None else []
        self.event_id = {}
        for k, e in enumerate(self.events):
            self.event_id.setdefault((e or '').lower(), k)
        self.parent = {}
        for i, cls in enumerate(self.cls):
            if cls == 'hkbStateMachine':
                for _off, j in self.outgoing.get(i, []):
                    if self.cls[j] == 'hkbStateMachineStateInfo':
                        self.parent[j] = i
        self.arrays = []  # (transition array, the state machine whose transitions they are)
        for i, cls in enumerate(self.cls):
            for off, j in self.outgoing.get(i, []):
                if self.cls[j] != 'hkbStateMachineTransitionInfoArray':
                    continue
                if cls == 'hkbStateMachineStateInfo' and off == 80 and i in self.parent:
                    self.arrays.append((j, self.parent[i]))
                elif cls == 'hkbStateMachine':
                    self.arrays.append((j, i))

    @staticmethod
    def _owner(starts, at):
        lo, hi = 0, len(starts) - 1
        while lo <= hi:
            mid = (lo + hi) // 2
            if starts[mid] <= at:
                lo = mid + 1
            else:
                hi = mid - 1
        return hi

    def find(self, cls):
        for i, c in enumerate(self.cls):
            if c == cls:
                return i
        return None

    def i32(self, i, off):
        return struct.unpack_from('<i', self.body, self.objects[i][0] + off)[0]

    def u16(self, i, off):
        return struct.unpack_from('<H', self.body, self.objects[i][0] + off)[0]

    def string(self, i, off):
        dst = self.local.get(self.objects[i][0] + off)
        return cstring(self.body, dst) if dst is not None else None

    def strings(self, i):
        at, size, _c = self.objects[i]
        return [(src - at, cstring(self.body, dst)) for src, dst in sorted(self.local.items())
                if at <= src < at + size and cstring(self.body, dst)]

    def strings_of(self, i, off):
        at = self.objects[i][0] + off
        data = self.local.get(at)
        count = struct.unpack_from('<i', self.body, at + 8)[0]
        if data is None or count <= 0:
            return []
        return [cstring(self.body, self.local[data + 8 * k]) if data + 8 * k in self.local else None
                for k in range(count)]

    def pointer(self, i, off):
        return self.glob.get(self.objects[i][0] + off)

    def name_of(self, i):
        return self.string(i, 56) if self.cls[i] != 'hkbStateMachineStateInfo' else self.string(i, 96)

    def states(self, sm):
        return {self.i32(s, 104): s for s, p in self.parent.items() if p == sm}

    def bound(self, i):
        """{member path: variable name} of the object's variable bindings."""
        binding = self.pointer(i, 16)
        if binding is None or self.cls[binding] != 'hkbVariableBindingSet':
            return {}
        at = self.objects[binding][0] + 16
        data = self.local.get(at)
        count = struct.unpack_from('<i', self.body, at + 8)[0]
        out = {}
        for k in range(max(0, count) if data is not None else 0):
            entry = data + 40 * k
            path = cstring(self.body, self.local[entry]) if entry in self.local else None
            kind = self.body[entry + 33]
            index = struct.unpack_from('<i', self.body, entry + 28)[0]
            if path is None:
                continue
            if kind == 0 and 0 <= index < len(self.variables):
                out[path] = self.variables[index]
            else:
                out[path] = 'property %d' % index
        return out

    def transitions(self, event):
        """[(state machine, state info, nested state id or None)] for every
        transition the event fires."""
        e = self.event_id.get(event.lower())
        if e is None:
            return []
        out = []
        for arr, sm in self.arrays:
            count = self.i32(arr, 24)
            for k in range(count):
                b = 32 + 72 * k
                if b + 72 > self.objects[arr][1]:
                    break
                if self.i32(arr, b + 48) != e:
                    continue
                flags = self.u16(arr, b + 66)
                if flags & DISABLED:
                    continue
                state = self.states(sm).get(self.i32(arr, b + 52))
                if state is None:
                    continue
                nested = self.i32(arr, b + 60) if flags & TO_NESTED else None
                key = (sm, state, nested)
                if key not in out:
                    out.append(key)
        return out


class Project:
    """A behaviour project: its folder in the archives and its files, read
    when asked for."""

    def __init__(self, name, folder, files):
        self.name, self.folder, self.files = name, folder, files
        self.read = {}
        self.problems = []

    def behaviour(self, relative):
        key = joined(self.folder, relative)
        if key not in self.read:
            raw = self.files(key)
            if raw is None:
                self.problems.append('%s is not in any archive' % key)
                self.read[key] = None
            else:
                try:
                    self.read[key] = Behaviour(key, raw)
                except Exception as e:  # said, not hidden
                    self.problems.append('%s could not be read: %s' % (key, e))
                    self.read[key] = None
        return self.read[key]


def clips_under(project, graph, i, event, nested=None, seen=None, choice=None):
    """[(clip name, the variables that choose it)] that generator i plays."""
    seen = set() if seen is None else seen
    if (graph.name, i, nested) in seen:
        return []
    seen.add((graph.name, i, nested))
    cls = graph.cls[i]
    choice = list(choice or [])
    bound = graph.bound(i)
    if cls == 'hkbClipGenerator':
        return [(graph.name_of(i), tuple(choice))]
    if cls == 'hkbBehaviorReferenceGenerator':
        target = next((s for _o, s in graph.strings(i) if s.lower().endswith('.hkx')), None)
        inner = project.behaviour(target) if target else None
        if inner is None:
            return [('?' + (target or 'no behaviour named'), tuple(choice))]
        fired = inner.transitions(event)
        if fired:
            out = []
            for _sm, state, n in fired:
                out += clips_under(project, inner, state, event, n, seen, choice)
            return out
        root = inner.find('hkbBehaviorGraph')
        return clips_under(project, inner, root, event, None, seen, choice) if root is not None else []
    if cls == 'hkbStateMachine':
        states = graph.states(i)
        if nested is not None and nested in states:
            return clips_under(project, graph, states[nested], event, None, seen, choice)
        if 'startStateId' in bound:
            choice.append(bound['startStateId'])
            out = []
            for s in states.values():
                out += clips_under(project, graph, s, event, None, seen, choice)
            return out
        start = graph.states(i).get(graph.i32(i, 104))
        return clips_under(project, graph, start, event, None, seen, choice) if start is not None else []
    if cls == 'hkbStateMachineStateInfo':
        g = graph.pointer(i, 88)
        return clips_under(project, graph, g, event, nested, seen, choice) if g is not None else []
    if cls == 'hkbManualSelectorGenerator':
        choice.append(bound.get('selectedGeneratorIndex', 'selectedGeneratorIndex'))
    elif cls == 'hkbBlenderGenerator' and 'blendParameter' in bound:
        choice.append(bound['blendParameter'])
    out = []
    for _off, j in graph.outgoing.get(i, []):
        if graph.cls[j] not in NOT_FOLLOWED:
            out += clips_under(project, graph, j, event, nested, seen, choice)
    return out


def single_file(text):
    """{project name: {'files': [...], 'clips': {name: clip}}} of
    animationdatasinglefile.txt, each clip {'index', 'speed', 'cropStart',
    'cropEnd', 'triggers': [(event, time)], 'duration'}."""
    lines = text.splitlines()
    i = 0
    count = int(lines[i]); i += 1
    names = lines[i:i + count]; i += count
    out = {}
    for name in names:
        n = int(lines[i]); i += 1
        block = lines[i:i + n]; i += n
        hkx = int(block[1])
        files = block[2:2 + hkx]
        has = len(block) > 2 + hkx and block[2 + hkx].strip() == '1'
        clips, j = {}, 3 + hkx
        while has and j < len(block):
            clip, index, speed, cs, ce, nt = (block[j], int(block[j + 1]), float(block[j + 2]),
                                              float(block[j + 3]), float(block[j + 4]), int(block[j + 5]))
            triggers = []
            for t in block[j + 6:j + 6 + nt]:
                ev, _, at = t.rpartition(':')
                triggers.append((ev, float(at)))
            clips.setdefault(clip, []).append({'index': index, 'speed': speed, 'cropStart': cs,
                                               'cropEnd': ce, 'triggers': triggers})
            j += 6 + nt + 1
        if has:
            m = int(lines[i]); i += 1
            motion = lines[i:i + m]; i += m
            k, durations = 0, {}
            while k < len(motion):
                index, duration, nt = int(motion[k]), float(motion[k + 1]), int(motion[k + 2])
                k += 3 + nt
                nr = int(motion[k])
                k += 1 + nr + 1
                durations[index] = duration
            for variants in clips.values():
                for c in variants:
                    c['duration'] = durations.get(c['index'])
        out[name] = {'files': files, 'clips': clips}
    return out


def timing(clip):
    """{'length', 'hits', 'stop'} of a clip, in seconds of play, or a reason
    it has none."""
    if clip.get('duration') is None:
        return 'no animation length for index %d' % clip['index']
    if not clip['speed'] > 0:
        return 'playback speed %s' % clip['speed']
    speed, start = clip['speed'], clip['cropStart']
    length = (clip['duration'] - clip['cropStart'] - clip['cropEnd']) / speed
    hits = [round((t - start) / speed, 4) for ev, t in clip['triggers'] if ev.lower() == 'hitframe']
    stops = [round((t - start) / speed, 4) for ev, t in clip['triggers'] if ev.lower() == 'attackstop']
    return {'length': round(length, 4), 'hits': hits, 'stop': min(stops) if stops else None}
