"""Clear the ash from Kolbjorn Barrow's entrance, as its dig quest does (#9740).

The barrow's entrance stands in a pit the game keeps full of ash until its dig
quest (Unearthed) clears it stage by stage. Thornswood stops that quest, so the
ash stayed for good: a flat sheet of it over the pit, about 240 units above the
door. The quest works by switching markers on and off, and whatever stands
under a marker goes with it. This puts those markers in the state the quest
leaves them in, and nothing else is edited:

  outside  as the finished quest leaves it: the ash, the drifts and the brush
           gone, the ramps down and the abandoned camp there
  inside   as the quest's first stage leaves it, which is the stage that opens
           the door. That stage also lays the main hall's floor of ash, which
           is over a drop without it. The later stages dig out the lower
           levels, and those stay sealed.
"""
import struct

DISABLED, DELETED, COMPRESSED = 0x800, 0x20, 0x40000
OWNER = 'dragonborn.esm'
QUEST, QUEST_NAME, SCRIPT = 0x1810b, b'DLC2dunKolbjornQST\0', b'DLC2_QF_DLC2dunKolbjornQST_0201810B'
MARKER = ('skyrim.esm', 0x3b)
# The marker, the quest's own name for it, and what the quest does with it.
MARKERS = (
    (0x2665a, 'DLC2dunKolbjornExt_Stage00_Disable', 'disable'),
    (0x181c7, 'DLC2dunKolbjornExt_Stage01_Disable', 'disable'),
    (0x181c8, 'DLC2dunKolbjornExt_Stage02_Disable', 'disable'),
    (0x181c9, 'DLC2dunKolbjornExt_Stage03_Disable', 'disable'),
    (0x181ca, 'DLC2dunKolbjornExt_Stage04_Disable', 'disable'),
    (0x179ad, 'DLC2dunKolbjornExt_Stage01_Enable', 'enable'),
    (0x33901, 'DLC2dunKolbjornExt_Stage05_PostquestEnable', 'enable'),
    (0x182b1, 'DLC2dunKolbjornInt_Stage01_Disable', 'disable'),
    (0x182b0, 'DLC2dunKolbjornInt_Stage01_Enable', 'enable'),
    (0x20e3b, 'DLC2dunKolbjornInt_Stage01_MainRoomDebris', 'enable'),
)


def stop(why):
    raise SystemExit('STOP. Kolbjorn Barrow: %s. Nothing was written.' % why)


def enabled(policy):
    rule = policy.get('kolbjornDig')
    if rule is None:
        return False
    if rule != {'enabled': True}:
        stop('policy kolbjornDig is not {"enabled": true}')
    return True


def receipt(policy):
    if not enabled(policy):
        return None
    return {key: ['%x:Dragonborn.esm' % fid for fid, _, mode in MARKERS if mode == mode_of]
            for key, mode_of in (('enabled', 'enable'), ('disabled', 'disable'))}


def require_stopped(manifest, policy):
    """With the quest running, it would switch the same markers itself."""
    stopped = {row['quest'].lower() for row in manifest.get('quests', {}).get('stopped', [])}
    if enabled(policy) and '%x:%s' % (QUEST, OWNER) not in stopped:
        stop('its dig quest is not stopped')


def entries(plugins, win, policy, subrecords, vmad_parse):
    """The winning record of each marker, and what to do with it."""
    if not enabled(policy):
        return []
    quest = win.get((b'QUST', (OWNER, QUEST)))
    if quest is None or quest.flags & DELETED:
        stop('its dig quest is missing')
    src = plugins[quest.pi]
    fields = dict(subrecords(src.data(quest)))
    if fields.get(b'EDID') != QUEST_NAME or b'VMAD' not in fields:
        stop('its dig quest is not the one that was read')
    scripts = [s for s in vmad_parse(fields[b'VMAD'], True)['scripts'] if s['name'].lower() == SCRIPT.lower()]
    named = {p['name'].decode('latin-1'): src.gid(p['value']['fid'])
             for s in scripts for p in s['props'] if p['type'] == 1}
    chosen = []
    for fid, name, mode in MARKERS:
        if named.get(name) != (OWNER, fid):
            stop('the quest no longer calls %x %s' % (fid, name))
        row = win.get((b'REFR', (OWNER, fid)))
        if row is None or row.flags & DELETED:
            stop('its marker %x is missing' % fid)
        src = plugins[row.pi]
        fields = subrecords(src.data(row))
        base = [src.gid(struct.unpack('<I', b)[0]) for t, b in fields if t == b'NAME']
        if base != [MARKER] or b'XESP' in [t for t, _ in fields]:
            stop('%x is no longer a marker that stands by itself' % fid)
        if bool(row.flags & DISABLED) != (mode == 'enable'):
            stop('%x already starts switched %s' % (fid, 'off' if row.flags & DISABLED else 'on'))
        chosen.append((row, mode))
    return chosen


def flags(row, mode):
    clean = row.flags & ~COMPRESSED
    return clean & ~DISABLED if mode == 'enable' else clean | DISABLED


def verify(plugins, source_win, win, last, manifest, policy, subrecords, vmad_parse, copied):
    """What of the finished plugin is not as it should be. copied(row) gives
    a marker's own fields in the last plugin's numbering."""
    require_stopped(manifest, policy)
    if manifest.get('kolbjornDig') != receipt(policy):
        return ['Kolbjorn Barrow: the manifest does not name the markers the policy switches']
    fails = []
    for source, mode in entries(plugins, source_win, policy, subrecords, vmad_parse):
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        if (actual is None or actual.pi != last.index or actual.flags != flags(source, mode) or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != copied(source)):
            fails.append('Kolbjorn Barrow: marker %x is not switched %s, as it stands, in the last plugin'
                         % (gid[1], 'on' if mode == 'enable' else 'off'))
    return fails
