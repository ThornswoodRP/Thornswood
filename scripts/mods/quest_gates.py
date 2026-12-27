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
                      Whirlwind Sprint, which nobody here can learn

And one box that shuts a way behind people, which only its quest opened again:

  Kilkreath           walking up to the last chamber shuts and locks the door
                      behind, and Meridia's quest let you out once Malkoran
                      was dead. Here it shut the rest of the group out and
                      everybody inside in (#8628)

So the last plugin carries the winning copy of each with only its initially
disabled flag set, which leaves the way open for good. kolbjorn_dig.py does
the same to the gates of its dig (SPENT). The build stops when a gate is no
longer what was read, or when its quest is not among the stopped ones, since
a quest that runs opens its own gate.
"""
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
OWNER = 'skyrim.esm'
SMALL_DOOR, COLLEGE_DOOR, POLES, SHOUT_GATE, PLANE = 0x24207, 0xb7464, 0x587d4, 0x3b2e1, 0xf13c4
SHUTTING_BOX = 0xcb3ab
# The place, its room, the quest that opened the way, and each reference with
# what it is placed from. All of them are Skyrim.esm's.
PLACES = (
    ("Geirmund's Hall", 0xa5a71, 0xe738f, ((0xa5e6a, SMALL_DOOR), (0x109db7, PLANE))),
    ('Reachwater Rock', 0x15226, 0xe4d31, ((0xed773, SMALL_DOOR), (0x109daf, PLANE))),
    ('Valthume', 0x8cdee, 0x3ed82, ((0x8ce75, SMALL_DOOR),)),
    ("Potema's Catacombs", 0x68b99, 0x1f142,
     ((0x96d83, POLES), (0x96d80, POLES), (0x96d86, POLES), (0x96d7c, POLES), (0x96d89, POLES))),
    ('Saarthal', 0x15220, 0x1f252, ((0xb7465, COLLEGE_DOOR),)),
    ('Ustengrav', 0x152aa, 0x2125b, ((0x2656b, SHOUT_GATE), (0x3b2e5, SHOUT_GATE), (0x3b2e7, SHOUT_GATE))),
    ('Kilkreath', 0x27d1c, 0x4e4e1, ((0xcb3ac, SHUTTING_BOX),)),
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
    """Every reference this switches off, as (plugin, id)."""
    return [(OWNER, fid) for _, _, _, gates in PLACES for fid, _ in gates] if enabled(policy) else []


def receipt(policy):
    if not enabled(policy):
        return None
    return {'disabled': ['%x:Skyrim.esm' % fid for _, fid in refs(policy)]}


def require_stopped(manifest, policy):
    """With its quest running, a gate would open the way Skyrim opens it."""
    if not enabled(policy):
        return
    stopped = {row['quest'].lower() for row in manifest.get('quests', {}).get('stopped', [])}
    for name, _, quest, _ in PLACES:
        if '%x:%s' % (quest, OWNER) not in stopped:
            stop('the quest %x of %s is not stopped' % (quest, name))


def entries(plugins, win, policy, subrecords):
    """The winning record of each reference, to be switched off."""
    if not enabled(policy):
        return []
    chosen = []
    for name, room, _, gates in PLACES:
        own = {(OWNER, fid) for fid, _ in gates}
        for fid, base in gates:
            row = win.get((b'REFR', (OWNER, fid)))
            if row is None or row.flags & DELETED:
                stop('%x of %s is missing' % (fid, name))
            src = plugins[row.pi]
            if not row.ctx[1] or src.gid(row.ctx[1]) != (OWNER, room):
                stop('%x no longer stands in %s' % (fid, name))
            fields = subrecords(src.data(row))
            if [src.gid(struct.unpack('<I', b)[0]) for t, b in fields if t == b'NAME'] != [(OWNER, base)]:
                stop('%x of %s is no longer the %x that was read' % (fid, name, base))
            if row.flags & DISABLED:
                stop('%x of %s already starts switched off' % (fid, name))
            if b'XESP' in [t for t, _ in fields] or any(
                    src.gid(struct.unpack_from('<I', b)[0]) not in own for t, b in fields if t == b'XAPR'):
                stop('something else moves %x of %s now' % (fid, name))
            chosen.append(row)
    return chosen


def flags(row):
    return (row.flags & ~COMPRESSED) | DISABLED


def verify(plugins, source_win, win, last, manifest, policy, subrecords, copied):
    """What of the finished plugin is not as it should be. copied(row) gives
    a reference's own fields in the last plugin's numbering."""
    require_stopped(manifest, policy)
    if manifest.get('questGates') != receipt(policy):
        return ['Quest gates: the manifest does not name the references the policy switches']
    fails = []
    for source in entries(plugins, source_win, policy, subrecords):
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        if (actual is None or actual.pi != last.index or actual.flags != flags(source) or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != copied(source)):
            fails.append('Quest gates: %x is not switched off, as it stands, in the last plugin' % gid[1])
    return fails
