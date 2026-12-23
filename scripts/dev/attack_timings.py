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

THE FIRST SWING (first_swing, swing). Which clip an attack plays also
depends on what the graph is doing and on variables the game sets: the
people's attackStart plays 1HM_AttackRight with a sword in the right hand
(iRightHandType 1) and 2HM_AttackRightNPC with a greatsword (5), each with
walking and running forms of the same timing, and an attack within the
combo window of the one before plays its left-handed follow-up. A server
NPC's swing is a first swing by a third person NPC, not sneaking
(NPC_VALUES), for what is in its right hand (HANDS) and nothing in its left,
unless the weapon takes both hands: the game then sets iLeftHandType to that
weapon as well (hand_values). So the graph is walked from its root with those values: a selector
or a state machine's start state bound to one of them takes that child or
state, any other state machine may be in any of its states. The attack's
transitions are those of the machines the walk reaches (from a state the
walk reaches, for a state's own transitions), less those inside what
another of them starts (the combo's follow-up). Of the clips they play,
those with a HitFrame are the swing (a layer such as an idle or a beast
race's claws has none), and their hit frames must agree to within a frame.
A clip whose playback speed is bound to weaponSpeedMult plays at the
weapon's speed (a greatsword's 0.75 makes its 2 s swing 2.67 s), so its
timing is in seconds at speed 1 and marked as the weapon's.

THE SHOT (shot). An archer's shot is two events: the draw, which the server
sends first (DRAWS: bowAttackStart, and crossbowAttackStart with a
crossbow), and attackRelease, on which the arrow goes. The draw is over when
its clip says bowDrawn, and its arrow is in the hand at arrowAttach; the
release looses at arrowRelease and is over at attackStop. The people's graph
answers attackRelease in every weapon's swing as well, so the release is
looked for only in what the draw started. Measured on 23 Dec 2026: a
draugr draws for 1.79 s and a Falmer for 1.5 s (#10192).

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

For a clip that does not play at speed 1 the file cannot be read that way
alone: a trigger its behaviour sets from the clip's end is written there in
seconds of play already, and one past the length in seconds of play is
written as that length (the riekling's bowDrawn, 0.537 s into a clip played
at 1.5 times, is written as 0.4). So for those the clip generator's own
triggers are read (own_triggers, clips_of): an hkbClipTriggerArray's 32-byte
entries, each with its time at +0, its event id at +8 and at +24 whether the
time counts from the end (read off the box's data on 23 Dec 2026, #10192).

THE TABLE (event_rows, find_projects, Archives). Build-AttackTimings.py
reads every project this way and writes, for each attack event, a row per
hand the engine looks up (or "any" when every hand plays it alike).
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
# How the game's graph sees a server NPC swinging: third person, not the
# player, not sneaking, not a beast race, and nothing in its left hand until
# hand_values puts a weapon that takes both there. bPerkQuickDraw is the Quick
# Shot perk, with which the people draw a bow in 0.42 s and not 1.67; an archer
# who has it has the bow drawn for the rest of that time.
NPC_VALUES = {'i1stPerson': 0, 'iIsPlayer': 0, 'iIsInSneak': 0, 'IsBeastRace': 0, 'iLeftHandType': 0,
              'bPerkQuickDraw': 0}
# iRightHandType, as the game sets it for what is in the right hand. The
# engine's weapon kinds (WEAP DNAM) are the same numbers up to the bow and
# the staff; its crossbow (9) is the game's 12.
HANDS = {0: 'fists', 1: 'sword', 2: 'dagger', 3: 'waraxe', 4: 'mace', 5: 'greatsword', 6: 'battleaxe',
         7: 'bow', 8: 'staff', 12: 'crossbow'}
# The weapons held in both hands. The game notes a worn item under each hand
# its equip slot (WEAP ETYP) contains, and sets iLeftHandType and
# iRightHandType from the two, so one of these is in both (Actor's graph
# variables, SkyrimSE.exe 1.6.1170). Every greatsword, battleaxe, bow and
# crossbow of the game's masters has the slot BothHands; no staff has. The
# people's bash picks its clip by iLeftHandType, so read with nothing there an
# archer's bash was the one-handed 0.27 s, not the bow's 0.83 s (#10192).
BOTH_HANDS = {5, 6, 7, 12}
WEAPON_SPEED = 'weaponSpeedMult'
# The event each weapon that shoots is drawn on, and the one that looses it.
DRAWS = {7: 'bowAttackStart', 12: 'crossbowAttackStart'}
RELEASE = 'attackRelease'
# Hit frames of the forms of one attack (standing, walking, running) agree
# to within a frame at 30 frames a second.
FRAME = 1 / 30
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
        # (transition array, the state machine whose transitions they are,
        # the state they leave or None for the machine's own, from any state)
        self.arrays = []
        for i, cls in enumerate(self.cls):
            for off, j in self.outgoing.get(i, []):
                if self.cls[j] != 'hkbStateMachineTransitionInfoArray':
                    continue
                if cls == 'hkbStateMachineStateInfo' and off == 80 and i in self.parent:
                    self.arrays.append((j, self.parent[i], i))
                elif cls == 'hkbStateMachine':
                    self.arrays.append((j, i, None))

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
        out = []
        for sm, _source, state, nested in self.transitions_from(event):
            if (sm, state, nested) not in out:
                out.append((sm, state, nested))
        return out

    def transitions_from(self, event):
        """[(state machine, the state it leaves or None for any, state info,
        nested state id or None)] for every transition the event fires."""
        e = self.event_id.get(event.lower())
        if e is None:
            return []
        out = []
        for arr, sm, source in self.arrays:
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
                key = (sm, source, state, nested)
                if key not in out:
                    out.append(key)
        return out

    def own_triggers(self, i):
        """[(event, seconds of the animation, whether from its end)] of the
        triggers a clip generator sets itself."""
        out = []
        for _off, j in self.outgoing.get(i, []):
            if self.cls[j] != 'hkbClipTriggerArray':
                continue
            data = self.local.get(self.objects[j][0] + 16)
            for k in range(self.i32(j, 24) if data is not None else 0):
                at = data + 32 * k
                event = struct.unpack_from('<i', self.body, at + 8)[0]
                if 0 <= event < len(self.events) and self.events[event]:
                    out.append((self.events[event], struct.unpack_from('<f', self.body, at)[0], bool(self.body[at + 24])))
        return out

    def children(self, i):
        """The objects i points to past its variable bindings, in the order
        it holds them (a selector's generators by index)."""
        return [j for off, j in self.outgoing.get(i, []) if off > 16 and self.cls[j] not in NOT_FOLLOWED]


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


def _reference(project, graph, i):
    target = next((s for _o, s in graph.strings(i) if s.lower().endswith('.hkx')), None)
    return project.behaviour(target) if target else None


def walk(project, graph, i, values, visit, seen=None, references=True):
    """visit(graph, i) for every generator and state the graph can be
    playing from i under values: a selector or a state machine's start state
    bound to a variable in values takes that child or state; any other state
    machine may be in any of its states, and a reference to another
    behaviour file is followed to that file's root (when references)."""
    seen = set() if seen is None else seen
    stack = [(graph, i)]
    while stack:
        g, k = stack.pop()
        if k is None or (g.name, k) in seen:
            continue
        seen.add((g.name, k))
        visit(g, k)
        cls, bound = g.cls[k], g.bound(k)
        if cls == 'hkbBehaviorReferenceGenerator':
            inner = _reference(project, g, k) if references else None
            if inner is not None:
                stack.append((inner, inner.find('hkbBehaviorGraph')))
        elif cls == 'hkbStateMachine':
            states, var = g.states(k), bound.get('startStateId')
            if var in values:
                stack.append((g, states.get(values[var])))
            else:
                stack.extend((g, s) for s in states.values())
        elif cls == 'hkbStateMachineStateInfo':
            stack.append((g, g.pointer(k, 88)))
        elif cls == 'hkbManualSelectorGenerator' and bound.get('selectedGeneratorIndex') in values:
            kids, n = g.children(k), values[bound['selectedGeneratorIndex']]
            if 0 <= n < len(kids):
                stack.append((g, kids[n]))
        else:
            stack.extend((g, j) for j in g.children(k))


def play(project, graph, i, event, values, nested=None, seen=frozenset()):
    """[(clip name, the variable its playback speed is bound to or None)]
    that generator i starts playing under values, as clips_under follows it,
    with a selector or a start state bound to a variable in values taking
    that child or state."""
    if i is None or (graph.name, i, nested) in seen:
        return []
    seen = seen | {(graph.name, i, nested)}
    cls, bound = graph.cls[i], graph.bound(i)
    if cls == 'hkbClipGenerator':
        return [(graph.name_of(i), bound.get('playbackSpeed'))]
    if cls == 'hkbBehaviorReferenceGenerator':
        inner = _reference(project, graph, i)
        if inner is None:
            return []
        live = set()
        walk(project, inner, inner.find('hkbBehaviorGraph'), values, lambda g, k: live.add((g.name, k)))
        fired = _first(project, inner, event, values, live)
        if fired:
            return [c for s, n in fired for c in play(project, inner, s, event, values, n, seen)]
        return play(project, inner, inner.find('hkbBehaviorGraph'), event, values, None, seen)
    if cls == 'hkbStateMachine':
        states, var = graph.states(i), bound.get('startStateId')
        if nested is not None and nested in states:
            return play(project, graph, states[nested], event, values, None, seen)
        if var in values:
            return play(project, graph, states.get(values[var]), event, values, None, seen)
        if var is not None:
            return [c for s in states.values() for c in play(project, graph, s, event, values, None, seen)]
        return play(project, graph, states.get(graph.i32(i, 104)), event, values, None, seen)
    if cls == 'hkbStateMachineStateInfo':
        return play(project, graph, graph.pointer(i, 88), event, values, nested, seen)
    kids = graph.children(i)
    if cls == 'hkbManualSelectorGenerator' and bound.get('selectedGeneratorIndex') in values:
        n = values[bound['selectedGeneratorIndex']]
        kids = [kids[n]] if 0 <= n < len(kids) else []
    return [c for j in kids for c in play(project, graph, j, event, values, nested, seen)]


def _first(project, graph, event, values, live):
    """[(state, nested)] the event's transitions in graph go to as a first
    swing: from a machine live holds, and a state it holds for a state's own
    transitions, less those inside what another of them starts (the people's
    AttackLeft_State, the follow-up within AttackState), looked for in this
    file."""
    fired = [(sm, state, nested) for sm, source, state, nested in graph.transitions_from(event)
             if (graph.name, sm) in live and (source is None or (graph.name, source) in live)]
    later = set()
    for sm, state, _nested in fired:
        under = set()
        walk(project, graph, state, values, lambda g, k: under.add(k), references=False)
        later |= {sm2 for sm2, _s, _n in fired if sm2 in under and sm2 != sm}
    out = []
    for sm, state, nested in fired:
        if sm not in later and (state, nested) not in out:
            out.append((state, nested))
    return out


def starts(project, places, event, values):
    """[(graph, state, nested)] the event goes to from what the places, each
    a graph and an object in it, can be doing under values."""
    live, graphs = set(), {}

    def visit(g, k):
        live.add((g.name, k))
        graphs[g.name] = g

    for graph, i in places:
        walk(project, graph, i, values, visit)
    return [(graphs[name], state, nested) for name in sorted(graphs)
            for state, nested in _first(project, graphs[name], event, values, live)]


def played(project, begun, event, values):
    """[(clip name, speed variable or None)] that what starts() found plays."""
    out = []
    for g, state, nested in begun:
        out += [c for c in play(project, g, state, event, values, nested) if c not in out]
    return out


def first_swing(project, root, event, values):
    """[(clip name, speed variable or None)] the event plays as a first
    swing from what root (a project's root behaviour) can be doing under
    values."""
    return played(project, starts(project, [(root, root.find('hkbBehaviorGraph'))], event, values), event, values)


def agreed(clips_played, clips, read, one, many):
    """The timing the clips played give, {'length', 'hits', 'speed',
    'clips'}, or the reason they give none. clips is the project's from
    single_file; read(clip) is a clip's {'length', 'hits', 'marks'}, or None
    for a clip that is only a layer of what plays. The marks of the others must
    agree to within a frame and their speeds be bound alike; it is over when
    the last of them is."""
    rows = []
    for name, speed in clips_played:
        for c in clips.get(name, []):
            t = read(c)
            if t is not None:
                rows.append((name, speed, t))
    if not rows:
        return 'no clip with %s among %s' % (one, '|'.join(sorted({n for n, _s in clips_played})) or 'nothing')
    marks = rows[0][2]['marks']
    for name, _speed, t in rows:
        if len(t['marks']) != len(marks) or any(abs(a - b) > FRAME for a, b in zip(t['marks'], marks)):
            return '%s disagree: %s' % (many, ', '.join('%s at %s' % (n, ','.join(map(str, t['marks'])))
                                                         for n, _s, t in rows))
    speeds = {s for _n, s, _t in rows}
    if len(speeds) != 1 or not speeds <= {None, WEAPON_SPEED}:
        return 'played at %s' % ' and '.join(sorted(s or 'its own speed' for s in speeds))
    return {'length': round(max(t['length'] for _n, _s, t in rows), 4), 'hits': rows[0][2]['hits'],
            'speed': 'weapon' if speeds == {WEAPON_SPEED} else 'clip',
            'clips': sorted({n for n, _s, _t in rows})}


def swing(clips_played, clips):
    """The timing of a swing that plays these clips (agreed). Of the clips,
    those with a HitFrame are the swing, and it is over at its attackStop,
    or at its end when it has none."""
    def read(clip):
        t = timing(clip)
        if isinstance(t, str) or not t['hits']:
            return None
        return {'length': t['stop'] if t['stop'] is not None else t['length'], 'hits': t['hits'], 'marks': t['hits']}
    return agreed(clips_played, clips, read, 'a blow', 'blows')


def draw(clips_played, clips):
    """The timing of a draw that plays these clips (agreed): of those that say
    bowDrawn, as long as it takes to, with the arrow in the hand at its one
    hit when the clip says so (the people's crossbow is drawn loaded)."""
    def read(clip):
        drawn, attached = times(clip, 'bowDrawn'), times(clip, 'arrowAttach')
        if not drawn or not drawn[0] > 0:
            return None
        hits = [t for t in attached[:1] if t <= drawn[0]]
        return {'length': drawn[0], 'hits': hits, 'marks': hits + [drawn[0]]}
    return agreed(clips_played, clips, read, 'a draw', 'draws')


def release(clips_played, clips):
    """The timing of a release that plays these clips (agreed): of those that
    say arrowRelease, the arrow gone at its one hit, and over at its
    attackStop, or at its end when it has none."""
    def read(clip):
        loosed, t = times(clip, 'arrowRelease'), timing(clip)
        if isinstance(t, str) or not loosed:
            return None
        end = t['stop'] if t['stop'] is not None else t['length']
        return {'length': end, 'hits': loosed[:1], 'marks': [loosed[0], end]}
    return agreed(clips_played, clips, read, 'a release', 'releases')


def shot(project, root, hand, clips):
    """(draw, release) of a server NPC's shot with the weapon in hand (one of
    DRAWS), each a timing or the reason there is none."""
    values, event = hand_values(hand), DRAWS[hand]
    begun = starts(project, [(root, root.find('hkbBehaviorGraph'))], event, values)
    drawn = draw(played(project, begun, event, values), clips)
    loosed = starts(project, [(g, state) for g, state, _nested in begun], RELEASE, values)
    return drawn, release(played(project, loosed, RELEASE, values), clips)


def shots(project, root, clips):
    """{event: {hand name: a timing or a reason}} of the shot with each
    weapon in DRAWS."""
    out = {}
    for hand, event in DRAWS.items():
        drawn, loosed = shot(project, root, hand, clips)
        out.setdefault(event, {})[HANDS[hand]] = drawn
        out.setdefault(RELEASE, {})[HANDS[hand]] = loosed
    return out


def hand_values(hand):
    """The graph's variables for a server NPC holding hand (HANDS)."""
    return dict(NPC_VALUES, iRightHandType=hand, iLeftHandType=hand if hand in BOTH_HANDS else 0)


def swings(project, root, event, clips):
    """{hand: swing(...) or a reason} of the event for each hand in
    HANDS, as a server NPC swings it."""
    out = {}
    for hand in HANDS:
        out[hand] = swing(first_swing(project, root, event, hand_values(hand)), clips)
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


def clips_of(project, info):
    """The project's clips from single_file, those that do not play at speed 1
    with the triggers their clip generators set ('own')."""
    for f in behaviour_files(info['files']):
        graph = project.behaviour(f)
        for i, cls in enumerate(graph.cls if graph is not None else []):
            if cls == 'hkbClipGenerator':
                for clip in info['clips'].get(graph.name_of(i), []):
                    if clip['speed'] != 1:
                        clip['own'] = graph.own_triggers(i)
    return info['clips']


def length_of(clip):
    """How long the clip plays, in seconds."""
    return (clip['duration'] - clip['cropStart'] - clip['cropEnd']) / clip['speed']


def times(clip, event):
    """When the clip says event, in seconds of play, in order."""
    if not clip['speed'] > 0:
        return []
    own = [(t, from_end) for ev, t, from_end in clip.get('own', ()) if ev.lower() == event.lower()]
    if own and clip.get('duration') is not None:
        return sorted(round(length_of(clip) + t if from_end else (t - clip['cropStart']) / clip['speed'], 4)
                      for t, from_end in own)
    return sorted(round((t - clip['cropStart']) / clip['speed'], 4)
                  for ev, t in clip['triggers'] if ev.lower() == event.lower())


def timing(clip):
    """{'length', 'hits', 'stop'} of a clip, in seconds of play, or a reason
    it has none."""
    if clip.get('duration') is None:
        return 'no animation length for index %d' % clip['index']
    if not clip['speed'] > 0:
        return 'playback speed %s' % clip['speed']
    stops = times(clip, 'attackStop')
    return {'length': round(length_of(clip), 4), 'hits': times(clip, 'HitFrame'), 'stop': stops[0] if stops else None}


class Archives:
    """Every file under meshes in the archives of a Data folder, read a
    folder at a time when asked for. An archive later in name order does not
    replace an earlier one's file: the first holds it. say(archive, count or
    the reason it could not be read) is told of each archive."""

    def __init__(self, data, say=lambda archive, got: None):
        self.data = data
        self.where = {}
        self.folders = {}
        for archive in sorted(n for n in os.listdir(data) if n.lower().endswith('.bsa')):
            try:
                entries = bsa.names(os.path.join(data, archive))
            except Exception as e:  # said, not hidden
                say(archive, 'could not be read: %s' % e)
                continue
            say(archive, len(entries))
            for name in entries:
                key = norm(name)
                if key.startswith('meshes\\'):
                    self.where.setdefault(key, (archive, name))

    def read(self, key):
        key = norm(key)
        if key not in self.where:
            return None
        archive, name = self.where[key]
        folder = norm(name).rsplit('\\', 1)[0]
        if (archive, folder) not in self.folders:
            self.folders[(archive, folder)] = {
                norm(k): v for k, v in bsa.read(os.path.join(self.data, archive), folder).items()}
        return self.folders[(archive, folder)].get(key)


def root_behaviour(raw):
    """The behaviour file a character file starts in, as its string data
    names it."""
    _v, objects, body, local, _g = packfile(raw)
    for start, size, cls in objects:
        if cls != 'hkbCharacterStringData':
            continue
        for src, dst in sorted(local):
            if start <= src < start + size:
                text = cstring(body, dst)
                if text and text.lower().endswith('.hkx') and 'behavior' in text.lower():
                    return text
    return None


def find_projects(store, projects):
    """Each project of the animation data that has clips, as (name, info,
    where), where is {'folder', 'file', 'character', 'root'} or the reason
    it was not found. The project file is the one beside which its character
    file is: DefaultMale.hkx is both the project, in actors\\character, and
    the character, in actors\\character\\characters. file is the project
    file's path under meshes, as a race's record names its behaviour graph
    (RACE NAM3: Actors\\Character\\DefaultMale.hkx), in lower case."""
    by_name = {}
    for key in store.where:
        if key.startswith('meshes\\actors\\') and key.endswith('.hkx'):
            by_name.setdefault(key.rsplit('\\', 1)[1], []).append(key)
    for name, info in projects.items():
        if not info['clips']:
            continue
        base = name[:-4] if name.lower().endswith('.txt') else name
        character = next((f for f in info['files'] if norm(f).split('\\')[0].startswith('character')
                          and not norm(f).startswith('character assets')), None)
        found = [k for k in by_name.get(base.lower() + '.hkx', [])
                 if character and joined(k.rsplit('\\', 1)[0], character) in store.where]
        if len(found) != 1:
            yield name, info, '%d project files named %s.hkx under meshes\\actors with its character file %s beside them' % (
                len(found), base, character or '(none listed)')
            continue
        folder = found[0].rsplit('\\', 1)[0]
        craw = store.read(joined(folder, character))
        yield name, info, {'folder': folder, 'file': found[0][len('meshes\\'):], 'character': character,
                           'root': root_behaviour(craw) if craw else None}


def behaviour_files(files):
    """The behaviour files of a project's list: every file it lists but its
    character files and their assets (find_projects). Most projects keep
    them in Behaviors, the wolf's in "Behaviors Wolf", which until the trial
    content build of 23 Dec 2026 was passed over, so the wolf, the fox and
    the death hound had no timing and would never have swung (#8986)."""
    return [f for f in files if not norm(f).split('\\')[0].startswith('character')]


def attack_events(project, files):
    """{event in lower case: the event as the graphs spell it} of every
    attack event a transition in the project's behaviour files answers."""
    events = {}
    for f in behaviour_files(files):
        graph = project.behaviour(f)
        for event in graph.events if graph is not None else []:
            if event and ATTACK_EVENT.search(event) and graph.transitions(event):
                events.setdefault(event.lower(), event)
    return events


def row(r):
    """A timing as the table holds it, without its clips."""
    return {'length': r['length'], 'hits': r['hits'], 'speed': r['speed']}


def event_rows(by_hand):
    """The rows of an event the engine looks up, from swings(): {hand name:
    {'length', 'hits', 'speed'}} for each hand with a swing, or {'any': ...}
    when every hand has the same one; and {hand name: reason} of the hands
    with none."""
    timed = {h: r for h, r in by_hand.items() if not isinstance(r, str)}
    untimed = {HANDS[h]: r for h, r in by_hand.items() if isinstance(r, str)}
    rows = [row(r) for r in timed.values()]
    if len(timed) == len(HANDS) and all(r == rows[0] for r in rows):
        return {'any': rows[0]}, untimed
    return {HANDS[h]: row(r) for h, r in timed.items()}, untimed

