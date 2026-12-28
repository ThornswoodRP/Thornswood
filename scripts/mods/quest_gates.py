"""Open the dungeon gates that only a stopped Skyrim quest opens (#9953).

Some gates and doors have no lever, plate, key or living enemy to open them:
what moves each is a Skyrim quest, or somebody the quest brings along. Step 2
of Build-LastPlugin.py stops those quests, so each gate stayed shut for good
and nobody could reach what lies past it.

Read from the five master files on 27 Dec 2026, as every gate, door, barrier
and invisible wall that a quest names and nothing that stands beside it opens:

  Geirmund's Hall     the small door behind the boss, and the black plane
                      that hides the passage. The end chest and the way out
                      are past them (#8607). One more enemy opens it by
                      dying, but only a second visit in Skyrim brings that one
  Reachwater Rock     the same door and plane, before the end chest
  Valthume            the small door that is the only way in from outside.
                      The ghost Valdar opened it, and he is not placed here
  Potema's Catacombs  the five pole gates of the way in, which Styrr opened
  Saarthal            the door past the dig, which the College's lesson opened
  Ustengrav           three gates that shut before anybody without the shout
                      Whirlwind Sprint, which nobody here can learn, and the
                      invisible wall that stands in two of them while shut
  Volunruud           the door to the last hall, behind a carved front that
                      takes two relic weapons. No loose weapon lies anywhere
                      here, and the front asks its quest whether they are in
  High Gate Ruins     the two gates past the last fight, before the end chest
                      and the way out. Ianusu opened them by dying, and no
                      named person of Skyrim's stands in a dungeon here
  Nightcaller Temple  the wall behind the statue, the only way down, which
                      Erandur opened, and the two barriers in the hall below,
                      each with its invisible wall. They fall when somebody
                      takes a soul gem, a loose thing too
  Dimhollow Crypt     the gate out of the first cave, whose pull chain hangs
                      there only during the quest, and the boulders that lie
                      in the gate until then. All of the crypt is past them
  Ilinalta's Deep     the door between its two halves, which is missing, with
                      a pile of rocks in its place, until the quest starts

And what shuts a way behind people, which only its quest opened again:

  Kilkreath           walking up to the last chamber shuts and locks the door
                      behind, and Meridia's quest let you out once Malkoran
                      was dead. Here it shut the rest of the group out and
                      everybody inside in (#8628)
  Halldir's Cairn     the gate behind the last fight, the same way

So the last plugin carries the winning copy of each, changed as little as
leaves the way open for good (HOW). kolbjorn_dig.py does the same to the gates
of its dig (SPENT). The build stops when a gate is no longer what was read, or
when its quest is not among the stopped ones, since a quest that runs opens
its own gate.

HOW. OFF: the thing starts switched off. FREED: it stands for as long as a
marker is off, so it gives up that marker and starts switched off itself; the
marker stays off, since it would also bring the quest's own people. ON: the
marker starts switched on, where all it does is open the way.
"""
import collections
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
SKYRIM, DAWNGUARD = 'skyrim.esm', 'dawnguard.esm'
SPELLED = {SKYRIM: 'Skyrim.esm', DAWNGUARD: 'Dawnguard.esm'}
OFF, FREED, ON = 'off', 'freed', 'on'
SMALL_DOOR, COLLEGE_DOOR, POLES, SHOUT_GATE, PLANE = 0x24207, 0xb7464, 0x587d4, 0x3b2e1, 0xf13c4
SHUTTING_BOX, WALL, MARKER = 0xcb3ab, 0x21, 0x3b
PORTCULLIS, LARGE_PORTCULLIS, BARRIER, BOULDER = 0x23a32, 0x3e726, 0xdd01f, 0x4208c
QUEST_MARKER = 0x2f66
# A placed thing, what it is placed from (Skyrim.esm's), what is done to it,
# and what moves it in Skyrim, which cannot here: the things it names as its
# activate parents, or the marker it is on or off with.
Gate = collections.namedtuple('Gate', 'ref base how movers', defaults=(OFF, ()))
# The place, the master file that holds it, its room and the quest that opened
# the way. A quest of Skyrim.esm's except in Dawnguard's own places.
Place = collections.namedtuple('Place', 'name owner room quest gates')
PLACES = (
    Place("Geirmund's Hall", SKYRIM, 0xa5a71, 0xe738f, (Gate(0xa5e6a, SMALL_DOOR), Gate(0x109db7, PLANE))),
    Place('Reachwater Rock', SKYRIM, 0x15226, 0xe4d31, (Gate(0xed773, SMALL_DOOR), Gate(0x109daf, PLANE))),
    Place('Valthume', SKYRIM, 0x8cdee, 0x3ed82, (Gate(0x8ce75, SMALL_DOOR),)),
    Place("Potema's Catacombs", SKYRIM, 0x68b99, 0x1f142, (
        Gate(0x96d83, POLES), Gate(0x96d80, POLES), Gate(0x96d86, POLES), Gate(0x96d7c, POLES),
        Gate(0x96d89, POLES))),
    Place('Saarthal', SKYRIM, 0x15220, 0x1f252, (Gate(0xb7465, COLLEGE_DOOR),)),
    Place('Ustengrav', SKYRIM, 0x152aa, 0x2125b, (
        Gate(0x2656b, SHOUT_GATE), Gate(0x3b2e5, SHOUT_GATE), Gate(0x3b2e7, SHOUT_GATE),
        Gate(0xd870d, WALL), Gate(0xd870e, WALL))),
    Place('Volunruud', SKYRIM, 0x151fb, 0x8adfa, (
        Gate(0xcdda4, 0x8ffd8), Gate(0xcdda2, 0xcb1c1), Gate(0xcdda3, 0xcb1c2))),
    Place('High Gate Ruins', SKYRIM, 0x2f83d, 0x443f4, (
        Gate(0xb33e6, PORTCULLIS, OFF, (0x63ea6,)), Gate(0x637a9, PORTCULLIS, OFF, (0x63ea6,)))),
    Place('Nightcaller Temple', SKYRIM, 0x9aa4a, 0x242af, (
        Gate(0x24e04, 0x24e06), Gate(0xdd01e, BARRIER), Gate(0xdd020, BARRIER),
        Gate(0xc637d, WALL), Gate(0xc6379, WALL))),
    Place('Dimhollow Crypt', DAWNGUARD, 0xeb8, 0x352a, (
        Gate(0xf7d, LARGE_PORTCULLIS, OFF, (0xf86,)),
        Gate(0x2f67, BOULDER, FREED, (QUEST_MARKER,)), Gate(0x2f68, BOULDER, FREED, (QUEST_MARKER,)),
        Gate(0x2f69, 0x42093, FREED, (QUEST_MARKER,)), Gate(0x2f6a, 0x42092, FREED, (QUEST_MARKER,)))),
    Place("Ilinalta's Deep", SKYRIM, 0x15258, 0x28ad6, (Gate(0xc6bad, MARKER, ON),)),
    Place('Kilkreath', SKYRIM, 0x27d1c, 0x4e4e1, (Gate(0xcb3ac, SHUTTING_BOX),)),
    Place("Halldir's Cairn", SKYRIM, 0x15265, 0x3ad4a, (Gate(0xb1e87, PORTCULLIS, OFF, (0x64b22, 0xb283d)),)),
)


def stop(why):
    raise SystemExit("STOP. A gate only a quest opens: %s. Nothing was written." % why)


def enabled(policy):
    rule = policy.get('questGates')
    if rule is None:
        return False
    if rule != {'enabled': True}:
        stop('policy questGates is not {"enabled": true}')
    return True


def refs(policy):
    """What is done to each placed thing this changes, by (plugin, id)."""
    return {(place.owner, gate.ref): gate.how for place in PLACES for gate in place.gates} if enabled(policy) else {}


def receipt(policy):
    if not enabled(policy):
        return None
    done = {'disabled': [], 'enabled': []}
    for (owner, fid), how in refs(policy).items():
        done['enabled' if how == ON else 'disabled'].append('%x:%s' % (fid, SPELLED[owner]))
    return done


def require_stopped(manifest, policy):
    """With its quest running, a gate would open the way Skyrim opens it."""
    if not enabled(policy):
        return
    stopped = {row['quest'].lower() for row in manifest.get('quests', {}).get('stopped', [])}
    for place in PLACES:
        if '%x:%s' % (place.quest, place.owner) not in stopped:
            stop('the quest %x of %s is not stopped' % (place.quest, place.name))


def check(src, row, fields, place, gate):
    """Stop when a placed thing is not what was read."""
    what = '%x of %s' % (gate.ref, place.name)
    if not row.ctx[1] or src.gid(row.ctx[1]) != (place.owner, place.room):
        stop('%x no longer stands in %s' % (gate.ref, place.name))
    if [src.gid(struct.unpack('<I', b)[0]) for t, b in fields if t == b'NAME'] != [(SKYRIM, gate.base)]:
        stop('%s is no longer the %x that was read' % (what, gate.base))
    if bool(row.flags & DISABLED) != (gate.how == ON):
        stop('%s already starts switched %s' % (what, 'on' if gate.how == ON else 'off'))
    movers = {(place.owner, fid) for fid in gate.movers}
    follows = [(src.gid(struct.unpack_from('<I', b)[0]), b[4] & 1) for t, b in fields if t == b'XESP']
    if follows != ([(mover, 1) for mover in movers] if gate.how == FREED else []):
        stop('%s does not follow the marker that was read' % what)
    own = {(place.owner, other.ref) for other in place.gates} | movers
    if any(src.gid(struct.unpack_from('<I', b)[0]) not in own for t, b in fields if t == b'XAPR'):
        stop('something else moves %s now' % what)


def entries(plugins, win, policy, subrecords):
    """The winning record of each placed thing this changes, and how."""
    if not enabled(policy):
        return []
    chosen = []
    for place in PLACES:
        for gate in place.gates:
            row = win.get((b'REFR', (place.owner, gate.ref)))
            if row is None or row.flags & DELETED:
                stop('%x of %s is missing' % (gate.ref, place.name))
            src = plugins[row.pi]
            check(src, row, subrecords(src.data(row)), place, gate)
            chosen.append((row, gate.how))
    return chosen


def changed(how, flags, pairs):
    """A placed thing's flags and fields once its way is open."""
    if how == ON:
        return flags & ~(COMPRESSED | DISABLED), pairs
    return (flags & ~COMPRESSED) | DISABLED, [(t, b) for t, b in pairs if how != FREED or t != b'XESP']


def verify(plugins, source_win, win, last, manifest, policy, subrecords, copied):
    """What of the finished plugin is not as it should be. copied(row) gives
    a reference's own fields in the last plugin's numbering."""
    require_stopped(manifest, policy)
    if manifest.get('questGates') != receipt(policy):
        return ['Quest gates: the manifest does not name the references the policy switches']
    fails = []
    for source, how in entries(plugins, source_win, policy, subrecords):
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        flags, fields = changed(how, source.flags, copied(source))
        if (actual is None or actual.pi != last.index or actual.flags != flags or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != fields):
            fails.append('Quest gates: %x does not stand open, as it was read, in the last plugin' % gid[1])
    return fails
