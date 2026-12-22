"""Open Kolbjorn Barrow, as its finished dig quest leaves it (#9740, #9928).

The game keeps the barrow full of ash until its dig quest (Unearthed) clears it
stage by stage. Thornswood stops that quest, so the pit its door stands in
stayed buried and every floor under the main hall stayed shut. The quest works
by switching markers on and off, and whatever stands under a marker goes with
it. This puts those markers in the state the finished quest leaves them in:

  outside  the ash, the drifts and the brush gone, the ramps down and the
           abandoned camp there
  inside   the ash of all four digs gone, the bridges and scaffolds of the last
           one there. Each dig has a floor of its own for the main hall, and
           only the last one's is on.
  the dead every later dig's draugr as well as the first's, which stand
           there already, and the ones in the boss room. The quest puts
           each group away once it is killed, and here a dungeon's dead return.

A few things in the way are no marker's (SPENT). The quest, or a script that
counts its first run's dead, opens them once and they stay open. Those start
switched off, as they are once that has happened. One gate (UNTIED) starts open
and that same fight shuts it and opens it again, so it is let go of the two
things that move it; the levers in the catacomb still do.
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
    (0x181c2, 'DLC2dunKolbjornInt_Stage02_Disable', 'disable'),
    (0x181c3, 'DLC2dunKolbjornInt_Stage03_Disable', 'disable'),
    (0x181c4, 'DLC2dunKolbjornInt_Stage04_Disable', 'disable'),
    (0x182b0, 'DLC2dunKolbjornInt_Stage01_Enable', 'enable'),
    (0x181ba, 'DLC2dunKolbjornInt_Stage02_Enable', 'enable'),
    (0x18133, 'DLC2dunKolbjornInt_Stage03_Enable', 'enable'),
    (0x18160, 'DLC2dunKolbjornInt_Stage04_Enable', 'enable'),
    (0x20e3e, 'DLC2dunKolbjornInt_Stage04_MainRoomDebris', 'enable'),
    (0x289b6, 'DLC2dunKolbjornInt_Stage02_DraugrAndMiners', 'enable'),
    (0x289b5, 'DLC2dunKolbjornInt_Stage03_DraugrAndMiners', 'enable'),
    (0x289b4, 'DLC2dunKolbjornInt_Stage04_DraugrAndMiners', 'enable'),
    (0x1dbdb, 'DLC2dunKolbjornBossEnemiesEnableMarker', 'enable'),
)
# What the finished quest leaves open that no marker holds: the reference and
# what it is placed from, in Skyrim.esm.
SPENT = (
    (0x20d66, 0x23912),  # the stone door between the entrance hall and the main hall, a quest skull's
    (0x18142, 0x23a32),  # the gate over the main hall's bridge, open once four draugr are dead
    (0x20d50, 0x48ac0),  # what shuts the room past it on whoever comes in, for that fight
    (0x17fb3, 0x6bdd3),  # the sarcophagus lid over the way out of the boss room
    (0x28b12, 0x21),     # the mark that keeps walkers off that way while the lid is on
)
# The gate between the upper room and the catacomb, and what moves it for the fight.
UNTIED, UNTIED_BASE, UNTIED_FROM = 0x20d4b, 0x23a32, [0x20d50, 0x20d52]
TIES = (b'XAPD', b'XAPR')  # who activates it, and the flags of that list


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
    on = [fid for fid, _, mode in MARKERS if mode == 'enable']
    off = [fid for fid, _, mode in MARKERS if mode == 'disable'] + [fid for fid, _ in SPENT]
    return {key: ['%x:Dragonborn.esm' % fid for fid in fids]
            for key, fids in (('enabled', on), ('disabled', off), ('untied', [UNTIED]))}


def switch(refs, policy):
    """Give the tables the cast and the catalogue read (reference to its row)
    the state the last plugin gives these. Neither reads the last plugin."""
    state = receipt(policy) or {'enabled': [], 'disabled': []}
    for key in ('enabled', 'disabled'):
        for ref in state[key]:
            refs.setdefault(ref, {})['disabled'] = key == 'disabled'


def require_stopped(manifest, policy):
    """With the quest running, it would switch the same markers itself."""
    stopped = {row['quest'].lower() for row in manifest.get('quests', {}).get('stopped', [])}
    if enabled(policy) and '%x:%s' % (QUEST, OWNER) not in stopped:
        stop('its dig quest is not stopped')


def entries(plugins, win, policy, subrecords, vmad_parse):
    """The winning record of each marker and each thing in SPENT, and what to
    do with it."""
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
    for fid, name, _ in MARKERS:
        if named.get(name) != (OWNER, fid):
            stop('the quest no longer calls %x %s' % (fid, name))
    chosen = []
    for fid, base, mode in ([(fid, MARKER[1], mode) for fid, _, mode in MARKERS] +
                            [(fid, base, 'disable') for fid, base in SPENT] + [(UNTIED, UNTIED_BASE, 'untie')]):
        row = win.get((b'REFR', (OWNER, fid)))
        if row is None or row.flags & DELETED:
            stop('%x is missing' % fid)
        src = plugins[row.pi]
        fields = subrecords(src.data(row))
        placed = [src.gid(struct.unpack('<I', b)[0]) for t, b in fields if t == b'NAME']
        if placed != [(MARKER[0], base)] or b'XESP' in [t for t, _ in fields]:
            stop('%x is no longer the %x that stands by itself' % (fid, base))
        if bool(row.flags & DISABLED) != (mode == 'enable'):
            stop('%x already starts switched %s' % (fid, 'off' if row.flags & DISABLED else 'on'))
        if mode == 'untie' and sorted(src.gid(struct.unpack_from('<I', b)[0]) for t, b in fields
                                      if t == b'XAPR') != [(OWNER, by) for by in UNTIED_FROM]:
            stop('something else moves the gate %x now' % fid)
        chosen.append((row, mode))
    return chosen


def flags(row, mode):
    clean = row.flags & ~COMPRESSED
    return clean | DISABLED if mode == 'disable' else clean & ~DISABLED


def fields_of(pairs, mode):
    return [(t, b) for t, b in pairs if mode != 'untie' or t not in TIES]


def verify(plugins, source_win, win, last, manifest, policy, subrecords, vmad_parse, copied):
    """What of the finished plugin is not as it should be. copied(row) gives
    a record's own fields in the last plugin's numbering."""
    require_stopped(manifest, policy)
    if manifest.get('kolbjornDig') != receipt(policy):
        return ['Kolbjorn Barrow: the manifest does not name what the policy switches']
    fails = []
    for source, mode in entries(plugins, source_win, policy, subrecords, vmad_parse):
        src = plugins[source.pi]
        gid = src.gid(source.fid)
        actual = win.get((b'REFR', gid))
        if (actual is None or actual.pi != last.index or actual.flags != flags(source, mode) or
                last.gid(actual.ctx[1]) != src.gid(source.ctx[1]) or actual.ctx[2] != source.ctx[2] or
                subrecords(last.data(actual)) != fields_of(copied(source), mode)):
            fails.append('Kolbjorn Barrow: %x is not what "%s" makes of it in the last plugin' % (gid[1], mode))
    return fails
