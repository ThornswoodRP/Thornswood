"""Keep switched off what a city mod took away and a later mod put back (#9524).

Capital Windhelm Expansion (WindhelmSSE.esp) stands a dragon statue (3dfa5)
and a Whiterun brazier bowl (3dfa6) where Windhelm's old fire brazier stood,
just inside the main gate, and switches the old brazier off: its copy of
93a93 is initially disabled, sunk to -30000 and tied opposite to the player
reference, the usual way a mod takes a vanilla reference away. Embers XD.esp
loads after it and copies 93a93 from Skyrim.esm as it was, switched on at
its old spot, to give it its own fire. Embers XD's own patch for Capital
Windhelm (Embers XD - Patch - Capital Windhelm Expansion.esp) moves that
fire, f779a, into the new bowl but carries no copy of 93a93, so the old
brazier's coals hung over the statue with nothing under them, and a tester
was set alight beside them (Salty, #9171).

The box's CellRefs lister (--near over Windhelm, 23 Dec 2026) printed every
plugin's copy of each of Windhelm's 6,919 placed references; 93a93 is the
only one a later plugin switches back on that an earlier one switched off
without a patch of the later plugin's agreeing. The others it found are the
Capital Windhelm and JK patches' own choices.

So the last plugin carries the winning copy with only its initially disabled
flag set, which is what the earlier plugin asked for. It stops when the
reference is no longer what was read: another winner, another base, already
off, or the earlier plugin no longer switching it off.
"""
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
OWNER = 'skyrim.esm'
WINDHELM = (OWNER, 0x1691d)
# The reference, its base, the base's EDID, the plugin that switched it off
# and the later plugin whose copy switched it back on.
REFS = (
    (0x93a93, (OWNER, 0x93a89), 'WHfirebrazier01', 'windhelmsse.esp', 'embers xd.esp'),
)


def stop(why):
    raise SystemExit('STOP. A reference kept switched off: %s. Nothing was written.' % why)


def enabled(policy):
    rule = policy.get('keptSwitchOffs')
    if rule is None:
        return False
    if rule != {'enabled': True}:
        stop('policy keptSwitchOffs is not {"enabled": true}')
    return True


def receipt(policy):
    if not enabled(policy):
        return None
    return {'disabled': ['%x:Skyrim.esm' % fid for fid, _, _, _, _ in REFS]}


def copy_in(plugins, name, key):
    """The named plugin's own copy of a placed reference, or None."""
    for p in plugins:
        if p.name.lower() == name:
            return next((e for e in p.walk({b'REFR'}) if p.gid(e.fid) == key), None)
    stop('%s is not in the load order' % name)


def entries(plugins, win, policy, subrecords):
    """The winning record of each reference, to be switched off."""
    if not enabled(policy):
        return []
    chosen = []
    for fid, base, edid, off_by, on_by in REFS:
        key = (OWNER, fid)
        row = win.get((b'REFR', key))
        if row is None or row.flags & DELETED:
            stop('reference %x is missing' % fid)
        src = plugins[row.pi]
        if src.name.lower() != on_by:
            stop('%x is won by %s, not %s' % (fid, src.name, on_by))
        if row.ctx[0] is None or src.gid(row.ctx[0]) != WINDHELM:
            stop('reference %x no longer stands in Windhelm' % fid)
        fields = subrecords(src.data(row))
        named = [src.gid(struct.unpack('<I', b)[0]) for t, b in fields if t == b'NAME']
        if named != [base]:
            stop('reference %x is no longer a %s' % (fid, edid))
        if row.flags & DISABLED:
            stop('%x already starts switched off' % fid)
        off = copy_in(plugins, off_by, key)
        if off is None or not off.flags & DISABLED:
            stop('%s no longer switches %x off' % (off_by, fid))
        chosen.append(row)
    return chosen


def flags(row):
    return (row.flags & ~COMPRESSED) | DISABLED


def verify(plugins, source_win, win, last, manifest, policy, subrecords, copied):
    """What of the finished plugin is not as it should be. copied(row) gives
    a reference's own fields in the last plugin's numbering."""
    if manifest.get('keptSwitchOffs') != receipt(policy):
        return ['Kept switched off: the manifest does not name the references the policy switches']
    fails = []
    for source in entries(plugins, source_win, policy, subrecords):
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        if (actual is None or actual.pi != last.index or actual.flags != flags(source) or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != copied(source)):
            fails.append('Kept switched off: %x is not switched off, as it stands, in the last plugin' % gid[1])
    return fails
