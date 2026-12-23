"""Open the Dawnstar Sanctuary's black door to everyone (#9516).

Patrick, 20 Dec 2026, page answer B on #9516: the Sanctuary opens, and
nobody has to be in the Dark Brotherhood. Skyrim keeps two things on the
same spot outside the Sanctuary, below Dawnstar:

  1951a  the black door itself (DBBlackDoor), which leads in to 19518. It
         starts switched off.
  19517  the talking door (DBBlackDoorDawnstarActivator), an activator with
         the black door's model that asks for the passphrase. It starts on.

The Dark Brotherhood quests switch the talking door off and the black door
on once the passphrase is given. Thornswood stops every vanilla quest, so
the talking door stood there for good and the way in never appeared. This
puts both in the state those quests leave them in, and nothing else is
edited. The black door's own script (BlackDoorScript) only makes the Dark
Brotherhood faction friendly when it is opened (measured with the box's
ScriptCalls lister on 23 Dec), so it bars nobody.
"""
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
OWNER = 'skyrim.esm'
TAMRIEL = (OWNER, 0x3c)
INSIDE_DOOR = (OWNER, 0x19518)
# The reference, its base, the base's EDID and what is done with it.
REFS = (
    (0x1951a, (OWNER, 0x22f44), 'DBBlackDoor', 'enable'),
    (0x19517, (OWNER, 0x19516), 'DBBlackDoorDawnstarActivator', 'disable'),
)


def stop(why):
    raise SystemExit('STOP. The Dawnstar Sanctuary: %s. Nothing was written.' % why)


def enabled(policy):
    rule = policy.get('dawnstarSanctuary')
    if rule is None:
        return False
    if rule != {'enabled': True}:
        stop('policy dawnstarSanctuary is not {"enabled": true}')
    return True


def receipt(policy):
    if not enabled(policy):
        return None
    return {key: ['%x:Skyrim.esm' % fid for fid, _, _, mode in REFS if mode == mode_of]
            for key, mode_of in (('enabled', 'enable'), ('disabled', 'disable'))}


def entries(plugins, win, policy, subrecords):
    """The winning record of each reference, and what to do with it."""
    if not enabled(policy):
        return []
    chosen = []
    for fid, base, edid, mode in REFS:
        row = win.get((b'REFR', (OWNER, fid)))
        if row is None or row.flags & DELETED:
            stop('reference %x is missing' % fid)
        src = plugins[row.pi]
        if row.ctx[0] is None or src.gid(row.ctx[0]) != TAMRIEL:
            stop('reference %x no longer stands outdoors in Tamriel' % fid)
        fields = subrecords(src.data(row))
        tags = [t for t, _ in fields]
        named = [src.gid(struct.unpack('<I', b)[0]) for t, b in fields if t == b'NAME']
        if named != [base]:
            stop('reference %x is no longer a %s' % (fid, edid))
        if b'XESP' in tags:
            stop('reference %x now follows an enable parent' % fid)
        if mode == 'enable':
            tel = [b for t, b in fields if t == b'XTEL']
            if len(tel) != 1 or len(tel[0]) < 4 or src.gid(struct.unpack_from('<I', tel[0])[0]) != INSIDE_DOOR:
                stop('the black door %x no longer leads in to %x' % (fid, INSIDE_DOOR[1]))
        if bool(row.flags & DISABLED) != (mode == 'enable'):
            stop('%x already starts switched %s' % (fid, 'off' if row.flags & DISABLED else 'on'))
        chosen.append((row, mode))
    return chosen


def flags(row, mode):
    clean = row.flags & ~COMPRESSED
    return clean & ~DISABLED if mode == 'enable' else clean | DISABLED


def verify(plugins, source_win, win, last, manifest, policy, subrecords, copied):
    """What of the finished plugin is not as it should be. copied(row) gives
    a reference's own fields in the last plugin's numbering."""
    if manifest.get('dawnstarSanctuary') != receipt(policy):
        return ['The Dawnstar Sanctuary: the manifest does not name the references the policy switches']
    fails = []
    for source, mode in entries(plugins, source_win, policy, subrecords):
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        if (actual is None or actual.pi != last.index or actual.flags != flags(source, mode) or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != copied(source)):
            fails.append('The Dawnstar Sanctuary: %x is not switched %s, as it stands, in the last plugin'
                         % (gid[1], 'on' if mode == 'enable' else 'off'))
    return fails
