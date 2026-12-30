"""Keep the pine in the Solitude road switched off.

At Solitude (#9520), Update.esm places TreePineShrub03 (fcc) through
RoadStraight02 (68863:Skyrim.esm). Projecting the installed road mesh
onto the root gives a surface at -8519.91, 12.34 above its base. The
shrub reaches -8483.84. Only this placement goes, and only while both
the shrub and the road stand there.

Windhelm's old brazier under Capital Windhelm's dragon statue (93a93,
#9524) was kept off here too, while WindhelmSSE.esp switched it off and
Embers XD.esp switched it back on. WindhelmSSE.esp left the collection in
revision 7 (#9569), so nothing switches the brazier off and its statue is
gone: the brazier stands as Embers XD.esp has it.

It stops when a reference is no longer what was read: another winner,
another base, moved, or already off.
"""
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
OWNER = 'skyrim.esm'


PINE = ('update.esm', 0xfcc)
ROAD = (OWNER, 0x68863)
TAMRIEL = (OWNER, 0x3c)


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
    return {'disabled': ['fcc:Update.esm']}


def entries(plugins, win, policy, subrecords):
    """The winning record of each reference, to be switched off."""
    if not enabled(policy):
        return []
    chosen = []
    for key, base, position in (
            (PINE, (OWNER, 0xa7312), (-66438.9, 103769.2, -8532.3)),
            (ROAD, (OWNER, 0x1c435), (-66843.8, 103908.6, -8536.4))):
        row = win.get((b'REFR', key))
        if row is None or row.flags & (DISABLED | DELETED):
            stop('%x outside Solitude is missing or switched off' % key[1])
        src = plugins[row.pi]
        fields = dict(subrecords(src.data(row)))
        if (len(fields.get(b'NAME', b'')) != 4 or len(fields.get(b'DATA', b'')) != 24 or
                src.name.lower() != key[0] or not row.ctx[0] or not row.ctx[1] or src.gid(row.ctx[0]) != TAMRIEL or
                src.gid(row.ctx[1]) != (OWNER, 0x927b) or
                src.gid(struct.unpack('<I', fields[b'NAME'])[0]) != base or
                tuple(round(x, 1) for x in struct.unpack('<6f', fields[b'DATA'])[:3]) != position or
                b'XESP' in fields or b'XSCL' in fields):
            stop('%x outside Solitude has changed' % key[1])
        if key == PINE:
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
