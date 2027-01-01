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

Read the same way on 28 Dec 2026, in the dungeons that got their tiers later
(#10508). Some of these are shut by something that no longer exists here
instead of by a quest: a key or a loose thing that nobody can pick up, since no
loose item of Skyrim's lies in the world, or a key a named person carried.

  Mzulft              three doors: two whose keys a dying mage and a Falmer
                      carried, and the Oculory's, which Paratus opened
  Bthardamz           the door to the last hall, whose key Orchendor carried
  Ruunvald            a door and a cage whose key the leader carried
  Temple of Miraak    two doors whose key Miraak's own quest handed over
  Angarvunde          the doors to both side wings, whose key Medresi gave, and
                      the shaft past the last gate, whose floor sank into
                      stairs as Medresi stepped on it. The lever that opens
                      that gate lowers the stairs now
  Redwater Den        the door out of the tavern's cellar, whose only chain
                      hangs behind it, and the locked way back
  Rebel's Cairn       the wall that opened for Red Eagle's sword
  Ashfallow Citadel   the cave wall, which a quest took away together with
                      its marker's three people
  Fallowstone Cave    the way to Hircine's hunting ground, which one marker opens
  Hag's End           the door to the last room, whose pull bar hangs there
                      only for the quest, and the black plane behind it
  Valthume            the poles before the last hall, which sank as somebody
                      took the vessel off its pedestal, a loose thing
  Potema's Catacombs  the wolf door before the last hall, which has no handle
  Saarthal            the barrier round Jyrik, which Tolfdir took down
  Ragnvald            the poles round the last hall, which only its quest sank
  Vahlok's Tomb       everything its trials for the three claw pieces opened,
                      the claw door, and the 64 platforms over its chasms,
                      which stay up instead of vanishing behind whoever crosses
  Shroud Hearth       the exit of the last hall and the bridge to it, which
                      moved once a set list of enemies had died one by one.
                      Its tiers bring their own enemies
  Fahlbtharz          five doors and a stair moved by machines that take a
                      loose Dwarven core or the right count of blows

Shroud Hearth also swapped two doors behind whoever walked through for locked
ones, and shut the last hall's gate behind them, as in Kilkreath.

So the last plugin carries the winning copy of each, changed as little as
leaves the way open for good (HOW). kolbjorn_dig.py does the same to the gates
of its dig (SPENT). The build stops when a gate is no longer what was read, or
when its quest is not among the stopped ones, since a quest that runs opens
its own gate.

HOW. OFF: the thing starts switched off. FREED: it stands for as long as a
marker is off, so it gives up that marker and starts switched off itself; the
marker stays as it is, since it would also bring the quest's own people. ON:
the thing starts switched on, and nothing makes it vanish again: a marker where
all it does is open the way, or a floor to walk on. UNLOCKED: a door loses its
lock and is opened by hand. LOWERED: a bridge or stair that starts raised
starts lowered, and nothing raises it. BY_LEVER: it moves with a lever that
stands beside it instead of with what moved it in Skyrim.
"""
import collections
import re
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
SKYRIM, DAWNGUARD, DRAGONBORN = 'skyrim.esm', 'dawnguard.esm', 'dragonborn.esm'
SPELLED = {SKYRIM: 'Skyrim.esm', DAWNGUARD: 'Dawnguard.esm', DRAGONBORN: 'Dragonborn.esm'}
OFF, FREED, ON = 'off', 'freed', 'on'
UNLOCKED, LOWERED, BY_LEVER = 'unlocked', 'lowered', 'by lever'
SMALL_DOOR, COLLEGE_DOOR, POLES, SHOUT_GATE, PLANE = 0x24207, 0xb7464, 0x587d4, 0x3b2e1, 0xf13c4
SHUTTING_BOX, WALL, MARKER = 0xcb3ab, 0x21, 0x3b
PORTCULLIS, LARGE_PORTCULLIS, BARRIER, BOULDER = 0x23a32, 0x3e726, 0xdd01f, 0x4208c
QUEST_MARKER = 0x2f66
CAVE_WALL, DWARVEN_DOOR, POLE, SLOW_POLE = 0x6f703, 0x64090, 0x587ca, 0x1841e
NO_HANDLE, CAGE, LOAD_DOOR, FLIPPED_DOOR = 0xecce8, 0x94a5c, 0x2abac, 0x31895
# What names the things that move a placed thing, and how a script says that a
# bridge or stair starts raised.
MOVED_BY = (b'XAPD', b'XAPR')
RAISED = re.compile(rb'(\x06\x00isOpen\x05.)\x01', re.S)
# A placed thing, what it is placed from (Skyrim.esm's, or the place's own
# file's when own), what is done to it, and what moves it in Skyrim, which
# cannot here: the things it names as its activate parents. With FREED the
# first mover is the marker it is on or off with, and opposite says whether
# it stands while that marker is off. lever is the one that moves it here.
Gate = collections.namedtuple('Gate', 'ref base how movers opposite own lever',
                              defaults=(OFF, (), True, False, None))
# The place, the master file that holds it, its room and the quest that opened
# the way, which is of the same file. None where no quest did.
Place = collections.namedtuple('Place', 'name owner room quest gates')
# Vahlok's Tomb: the platforms that rise one after another over its chasms,
# and what starts each row of them.
PLATFORMS = (0x1add1, *range(0x1add5, 0x1ade1), *range(0x24bb1, 0x24bcd), *range(0x24bd3, 0x24be3), 0x24be4,
             0x24be9, 0x24bea, 0x24bee, 0x24bf4, 0x24bf7, 0x24c04)
PLATFORM_STARTS = (0x1add0, 0x1add2, 0x24be3, 0x24be6, 0x24beb, 0x24bf0, 0x24bf1, 0x24bf6)
MG06 = 0x1f256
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
    Place('Mzulft', SKYRIM, 0x1523f, None, (Gate(0x1ed31, DWARVEN_DOOR, UNLOCKED),)),
    Place('Mzulft', SKYRIM, 0x54b6f, MG06, (Gate(0x57b65, DWARVEN_DOOR, UNLOCKED), Gate(0x7d419, DWARVEN_DOOR))),
    Place('Bthardamz', SKYRIM, 0x30442, None, (Gate(0x3e13a, DWARVEN_DOOR, UNLOCKED),)),
    Place('Ruunvald Excavation', DAWNGUARD, 0x7066, None, (
        Gate(0x13549, 0x1ebee, UNLOCKED), Gate(0x134ce, 0x34451, UNLOCKED))),
    Place('Temple of Miraak', DRAGONBORN, 0x19cd7, 0x27ec7, (
        Gate(0x28936, FLIPPED_DOOR, UNLOCKED), Gate(0x28929, FLIPPED_DOOR, UNLOCKED))),
    Place('Angarvunde', SKYRIM, 0x152c1, 0x7ede5, (
        Gate(0x2cc27, LOAD_DOOR, UNLOCKED), Gate(0x2d631, LOAD_DOOR, UNLOCKED),
        Gate(0xea269, 0xe1aa2, BY_LEVER, (0xea26a,), lever=0x18026))),
    Place('Redwater Den', DAWNGUARD, 0x5eab, 0x594c, (Gate(0xf602, SMALL_DOOR, FREED, (0x12f62, 0xf5ee)),)),
    Place('Redwater Den', DAWNGUARD, 0x5eaa, None, (Gate(0x62ee, LOAD_DOOR, UNLOCKED),)),
    Place("Rebel's Cairn", SKYRIM, 0xa9194, 0xc1acc, (Gate(0xc149d, CAVE_WALL),)),
    Place('Ashfallow Citadel', DRAGONBORN, 0x1be37, 0x18b14, (
        Gate(0x27193, CAVE_WALL, FREED, (0x271cb,), opposite=False),)),
    Place('Fallowstone Cave', SKYRIM, 0x24408, 0x3b681, (Gate(0x10f7c7, MARKER, ON),)),
    Place("Hag's End", SKYRIM, 0x59398, None, (Gate(0x9d75e, SMALL_DOOR, OFF, (0x9d30a,)), Gate(0x109dc7, PLANE))),
    Place('Valthume', SKYRIM, 0x336fb, None, tuple(Gate(ref, POLE, OFF, (0x27f92,)) for ref in (
        0x5b028, 0x5b032, 0x5b037, 0x5b039, 0x5b03a, 0x5b03b, 0x5b03c, 0x5b03d, 0x5b03e, 0x5b047, 0x5b048, 0x5b04a,
        0x5b04b, 0x5b04c))),
    Place("Potema's Catacombs", SKYRIM, 0x263ef, 0x1f142, (Gate(0xe0ddf, 0xe0dde),)),
    Place('Saarthal', SKYRIM, 0x1aec3, 0x1f252, (Gate(0xe1343, 0xe152d),)),
    Place('Ragnvald', SKYRIM, 0x1522a, 0x3763c, tuple(Gate(ref, SLOW_POLE, OFF, (0x79015,)) for ref in (
        0x78fe3, 0x78fe6, 0x78fe8, 0x78feb, 0x78fec, 0x78fed, 0x78fef, 0x78ff1, 0x78ff3, 0x78ff5, 0x78ff6, 0x78ff7,
        0x78ff8, 0x78ff9, 0x78ffa, 0x78ffb, 0x78ffc, 0x78ffd, 0x78ffe))),
    Place("Vahlok's Tomb", DRAGONBORN, 0x142ef, 0x19b4a, (
        Gate(0x1adc9, CAGE), Gate(0x1adcb, CAGE), Gate(0x17382, PORTCULLIS),
        Gate(0x1ad2d, LARGE_PORTCULLIS), Gate(0x1ad2e, LARGE_PORTCULLIS),
        Gate(0x1acf5, LARGE_PORTCULLIS, OFF, (0x1add2,)),
        # The claw door: its face, three rings, keyhole and dust.
        Gate(0x1cac7, 0x4e2b3), Gate(0x1cac8, 0x66b21), Gate(0x1cac9, 0x66b22), Gate(0x1caca, 0x66b23),
        Gate(0x1cacb, 0x38d44, own=True), Gate(0x1cacc, 0x52172)) +
        tuple(Gate(ref, POLE, OFF, (0x1ad4f,)) for ref in range(0x1ac7c, 0x1ac8b)) +
        tuple(Gate(ref, 0x170c5, ON, PLATFORM_STARTS, own=True) for ref in PLATFORMS)),
    Place('Shroud Hearth Barrow', SKYRIM, 0x6ccbb, None, (Gate(0x6f88a, 0x48ac0),)),
    Place('Shroud Hearth Barrow', SKYRIM, 0xd9dc7, None, (
        Gate(0xd9ff4, LARGE_PORTCULLIS, OFF, (0xd9f4b, 0xd9f4c)), Gate(0xda057, SMALL_DOOR, OFF, (0xd9f4c,)),
        Gate(0xdd91c, 0x1051e4, LOWERED, (0xd9f4c,)))),
    Place('Fahlbtharz', DRAGONBORN, 0x142fa, None, (Gate(0x2050d, NO_HANDLE), Gate(0x2052d, NO_HANDLE))),
    Place('Fahlbtharz', DRAGONBORN, 0x1dd04, None, (Gate(0x1dda5, NO_HANDLE), Gate(0x2055f, NO_HANDLE))),
    Place('Fahlbtharz', DRAGONBORN, 0x1dd03, None, (
        Gate(0x292dd, NO_HANDLE), Gate(0x1de68, 0x173b7, LOWERED, own=True))),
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


def done(gate):
    return (gate.how, gate.lever) if gate.how == BY_LEVER else gate.how


def refs(policy):
    """What is done to each placed thing this changes, by (plugin, id)."""
    return {(place.owner, gate.ref): done(gate) for place in PLACES for gate in place.gates} if enabled(policy) else {}


def receipt(policy):
    if not enabled(policy):
        return None
    said = {'disabled': [], 'enabled': [], 'changed': []}
    for (owner, fid), how in refs(policy).items():
        said[{OFF: 'disabled', FREED: 'disabled', ON: 'enabled'}.get(how, 'changed')].append(
            '%x:%s' % (fid, SPELLED[owner]))
    return said


def require_stopped(manifest, policy):
    """With its quest running, a gate would open the way Skyrim opens it."""
    if not enabled(policy):
        return
    stopped = {row['quest'].lower() for row in manifest.get('quests', {}).get('stopped', [])}
    for place in PLACES:
        if place.quest is not None and '%x:%s' % (place.quest, place.owner) not in stopped:
            stop('the quest %x of %s is not stopped' % (place.quest, place.name))


def check(src, row, fields, place, gate):
    """Stop when a placed thing is not what was read."""
    what = '%x of %s' % (gate.ref, place.name)
    if not row.ctx[1] or src.gid(row.ctx[1]) != (place.owner, place.room):
        stop('%x no longer stands in %s' % (gate.ref, place.name))
    if [src.gid(struct.unpack('<I', b)[0]) for t, b in fields if t == b'NAME'] != [(place.owner if gate.own else SKYRIM, gate.base)]:
        stop('%s is no longer the %x that was read' % (what, gate.base))
    if bool(row.flags & DISABLED) != (gate.how == ON):
        stop('%s already starts switched %s' % (what, 'on' if gate.how == ON else 'off'))
    movers = {(place.owner, fid) for fid in gate.movers}
    follows = [(src.gid(struct.unpack_from('<I', b)[0]), b[4] & 1) for t, b in fields if t == b'XESP']
    if follows != ([((place.owner, gate.movers[0]), int(gate.opposite))] if gate.how == FREED else []):
        stop('%s does not follow the marker that was read' % what)
    if gate.how == UNLOCKED and not any(t == b'XLOC' for t, _ in fields):
        stop('%s has no lock any more' % what)
    if gate.how == LOWERED and not any(t == b'VMAD' and RAISED.search(b) for t, b in fields):
        stop('%s does not start raised any more' % what)
    if gate.how == BY_LEVER and not any(t == b'XAPR' for t, _ in fields):
        stop('%s has nothing that moves it any more' % what)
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
            chosen.append((row, done(gate)))
    return chosen


def changed(how, flags, pairs, numbered=None):
    """A placed thing's flags and fields once its way is open. numbered gives
    the id the plugin being written has for a lever of the same place, for a
    how that is (BY_LEVER, that lever)."""
    flags &= ~COMPRESSED
    if how == ON:
        return flags & ~DISABLED, [(t, b) for t, b in pairs if t not in MOVED_BY]
    if how == UNLOCKED:
        return flags, [(t, b) for t, b in pairs if t != b'XLOC']
    if how == LOWERED:
        return flags, [(t, RAISED.sub(rb'\1\0', b) if t == b'VMAD' else b) for t, b in pairs if t not in MOVED_BY]
    if how[0] == BY_LEVER:
        return flags, [(t, struct.pack('<I', numbered(how[1])) + b[4:] if t == b'XAPR' else b) for t, b in pairs]
    return flags | DISABLED, [(t, b) for t, b in pairs if how != FREED or t != b'XESP']


def verify(plugins, source_win, win, last, manifest, policy, subrecords, copied, numbered):
    """What of the finished plugin is not as it should be. copied(row) gives
    a reference's own fields in the last plugin's numbering, and
    numbered(row, fid) the number there of another thing of its file."""
    require_stopped(manifest, policy)
    if manifest.get('questGates') != receipt(policy):
        return ['Quest gates: the manifest does not name the references the policy switches']
    fails = []
    for source, how in entries(plugins, source_win, policy, subrecords):
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        flags, fields = changed(how, source.flags, copied(source), lambda fid, row=source: numbered(row, fid))
        if (actual is None or actual.pi != last.index or actual.flags != flags or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != fields):
            fails.append('Quest gates: %x does not stand open, as it was read, in the last plugin' % gid[1])
    return fails
