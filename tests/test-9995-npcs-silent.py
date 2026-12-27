"""
test-9995-npcs-silent.py

#9995. Patrick, 22 Dec 2026: NPCs should not speak at all. Skyrim takes a
spoken line from a topic, and a topic whose quest is not running gives none.
scripts/mods/Build-LastPlugin.py stops every mod quest that could start and
owns a line with words, and moves a worded topic of a kept creature quest to
a quest that never runs. This runs those steps over small plugins made here
and read by the build's own reader, without the game:

  V1  a line has words when its subtitle has a letter, in its own text, in a
      localised plugin's table, or in the line it shares its response with;
      a growl's blank and a deleted line have none;
  V2  a quest can start when it starts with the game or on a Story Manager
      event, and not once this plugin has stopped it;
  V3  the scan finds every quest that can start and owns a line with words,
      whichever plugin added the line, and no other;
  V4  a quest it finds is stopped, and the scan no longer finds it;
  V5  a worded topic of a kept creature quest is its own record with only
      its quest changed; the quest is then quiet and keeps its growls;
  V6  the build runs both steps, writes the topics, and its check of the
      built plugin scans for anybody left who speaks.

Read only.
"""
import importlib.util
import inspect
import pathlib
import struct

ROOT = pathlib.Path(__file__).resolve().parents[1]
passed = failed = 0


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def load(file, name):
    spec = importlib.util.spec_from_file_location(name, ROOT / file)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


L = load('scripts/mods/Build-LastPlugin.py', 'last_npcs_silent')
F = load('tests/riftweald-unlock-cases.py', 'npcs_silent_fixture')
SKY, MOD, LATE = 'skyrim.esm', 'mod.esp', 'late.esp'
SILENT = L.SILENT_QUEST[1]
STARTS = 0x01


def u32(v):
    return struct.pack('<I', v)


def quest(fid, name, flags=0, event=None, flag=0):
    pairs = [(b'EDID', name + b'\0'), (b'DNAM', struct.pack('<HBBII', flags, 0, 0, 0, 0))]
    if event:
        pairs.append((b'ENAM', event))
    return F.record(b'QUST', fid, pairs + [(b'NEXT', b''), (b'ANAM', u32(0))], flag)


def topic(fid, owner, lines, flag=0):
    """A topic and its lines: [(id, [text], shared line or 0, record flags)]."""
    head = F.record(b'DIAL', fid, [(b'EDID', b'Topic\0'), (b'PNAM', struct.pack('<f', 50.0)), (b'QNAM', u32(owner)),
                                   (b'DATA', bytes([0, 7, 0x5F, 0])), (b'SNAM', b'HELO'),
                                   (b'TIFC', u32(len(lines)))], flag)
    body = b''
    for lid, texts, shared, lflag in lines:
        pairs = [(b'ENAM', bytes(4))] + ([(b'DNAM', u32(shared))] if shared else [])
        for text in texts:
            pairs += [(b'TRDT', bytes(24)), (b'NAM1', text if isinstance(text, bytes) else u32(text))]
        body += F.record(b'INFO', lid, pairs, lflag)
    return head + (F.group(u32(fid), 7, body) if body else b'')


def plugin(name, index, masters, quests, topics, localised=False):
    raw = bytearray(F.plugin([F.group(b'QUST', 0, b''.join(quests)), F.group(b'DIAL', 0, b''.join(topics))], masters))
    if localised:
        struct.pack_into('<I', raw, 8, struct.unpack_from('<I', raw, 8)[0] | 0x80)
    return L.read_plugin(bytes(raw), name, index)


base = plugin('Skyrim.esm', 0, [], [
    quest(SILENT, b'DialogueGeneric'),
    quest(0x100, b'CreatureDialogueDragon', STARTS),
    quest(0x101, b'CreatureDialogueWolf', STARTS),
], [
    topic(0x200, 0x100, [(0x300, [1], 0, 0)]),            # the dragon's greeting
    topic(0x201, 0x100, [(0x301, [2], 0, 0)]),            # its roar when hit
    topic(0x202, 0x101, [(0x302, [2, 0], 0, 0)]),         # a wolf's growls
], localised=True)
base.localised = True
mod = plugin('Mod.esp', 1, ['Skyrim.esm'], [
    quest(0x01000800, b'Drivers', STARTS),
    quest(0x01000801, b'Scene', 0, b'ADIA'),
    quest(0x01000802, b'NeverRuns'),
    quest(0x01000803, b'NoTalk', STARTS),
    quest(0x01000804, b'GrowlsOnly', STARTS),
    quest(0x01000805, b'Shares', STARTS),
    quest(0x01000806, b'Gone', STARTS, None, L.DELETED),
    quest(0x01000807, b'LineGone', STARTS),
    quest(0x01000808, b'TalkedToLater', STARTS),
], [
    topic(0x01000900, 0x01000800, [(0x01000A00, [b' \0', b'Need a ride?\0'], 0, 0)]),
    topic(0x01000901, 0x01000801, [(0x01000A01, [b'Fight!\0'], 0, 0)]),
    topic(0x01000902, 0x01000802, [(0x01000A02, [b'Nobody hears this.\0'], 0, 0)]),
    topic(0x01000904, 0x01000804, [(0x01000A04, [b' \0', b'...\0'], 0, 0)]),
    topic(0x01000905, 0x01000805, [(0x01000A05, [], 0x01000A00, 0)]),
    topic(0x01000906, 0x01000806, [(0x01000A06, [b'Gone.\0'], 0, 0)]),
    topic(0x01000907, 0x01000807, [(0x01000A07, [b'Cut line.\0'], 0, L.DELETED)]),
    topic(0x01000908, 0x01000808, [(0x01000A08, [b' \0'], 0, 0)]),
])
late = plugin('Late.esp', 2, ['Skyrim.esm', 'Mod.esp'], [], [
    topic(0x01000908, 0x01000808, [(0x02000A00, ['\u00c9tranger'.encode('cp1252') + b'\0'], 0, 0)]),
])
plugins = [base, mod, late]
TEXTS = {'ilstrings': {1: b'Speak, if you have aught to say.', 2: b' '}, 'strings': {}}


def strings(src, kind):
    return TEXTS[kind]


def won(more=()):
    return L.winners(plugins + list(more), {b'QUST'})


talk = L.winners(plugins, {b'DIAL', b'INFO'})


def speaks(plugin_name, obj):
    return L.line_speaks(plugins, talk, talk[(b'INFO', (plugin_name, obj))], strings)


# ---- V1
yes('V1 a line with a letter in any of its subtitles has words', speaks(MOD, 0xA00) and speaks(LATE, 0xA00))
yes('V1 a growl\'s blank, and dots, have none', not speaks(MOD, 0xA04) and not speaks(SKY, 0x302))
yes('V1 a localised plugin\'s line is read out of its table', speaks(SKY, 0x300) and not speaks(SKY, 0x301))
yes('V1 a line that shares another\'s response has that one\'s words', speaks(MOD, 0xA05))
yes('V1 a deleted line has none', not speaks(MOD, 0xA07))

# ---- V2
win = won()


def starts(plugin_name, obj):
    return L.can_start(plugins, win[(b'QUST', (plugin_name, obj))])


yes('V2 one that starts with the game, and one on an event, can start', starts(MOD, 0x800) and starts(MOD, 0x801))
yes('V2 one with neither, and a deleted one, cannot', not starts(MOD, 0x802) and not starts(MOD, 0x806))

# ---- V3
found = L.speaking_quests(plugins, win, strings)
yes('V3 every quest that can start and has a line with words, and no other',
    set(found) == {(SKY, 0x100), (MOD, 0x800), (MOD, 0x801), (MOD, 0x805), (MOD, 0x808)})
yes('V3 the dragon\'s greeting has words and its roar has none',
    {g: row[1:] for g, row in found[(SKY, 0x100)].items()} ==
    {(SKY, 0x200): (True, False), (SKY, 0x201): (False, True)})
yes('V3 a topic with both kinds of line says so', found[(MOD, 0x808)][(MOD, 0x908)][1:] == (True, True))

# ---- V4 and V5
order = [SKY, MOD, LATE]


def ours():
    rn = L.Renumber()
    for last_pass in (False, True):
        quests = {}
        for g in sorted(found):
            if g[0] == SKY:
                continue
            e = win[(b'QUST', g)]
            src = plugins[e.pi]
            quests[g] = (rn.one(src, e.fid, 'quest'),
                         L.stop_quest(L.copy_record(src, e, rn, strings, 'quest'), 'quest'))
        said = L.silent_topic(plugins, found[(SKY, 0x100)][(SKY, 0x200)][0], rn, strings)
        if not last_pass:
            rn.masters = [n for n in order if n in rn.named | {SKY}]
    return rn, quests, said


rn, quests, said = ours()
last = L.read_plugin(F.plugin([
    F.group(b'DIAL', 0, F.record(b'DIAL', said[0], L.subrecords(said[2]), said[1])),
    F.group(b'QUST', 0, b''.join(F.record(b'QUST', fid, pairs) for fid, pairs in quests.values())),
], rn.masters), 'Ours.esp', 3)
after = plugins + [last]
awin = won([last])
yes('V4 each mod quest found is stopped', all(awin[(b'QUST', g)].pi == 3 and not L.can_start(after, awin[(b'QUST', g)])
                                              for g in quests) and len(quests) == 4)
yes('V4 nobody left can speak', L.speaking_quests(after, awin, strings) == {})

before = L.subrecords(base.data(talk[(b'DIAL', (SKY, 0x200))]))
now = L.subrecords(said[2])
yes('V5 the topic is its own record with only its quest changed',
    [t for t, _ in now] == [t for t, _ in before] and
    all(b == w for (t, b), (_, w) in zip(now, before) if t != b'QNAM') and
    dict(now)[b'QNAM'] == u32(SILENT) and dict(before)[b'QNAM'] == u32(0x100))
left = L.spoken_topics(after, awin, strings, {(SKY, 0x100), (SKY, 0x101)})
yes('V5 the dragon keeps its roar and the wolf its growls',
    {g: set(rows) for g, rows in left.items()} == {(SKY, 0x100): {(SKY, 0x201)}, (SKY, 0x101): {(SKY, 0x202)}})
yes('V5 the quest never touched still runs', L.can_start(after, awin[(b'QUST', (SKY, 0x100))]))

# ---- V6
made = {k: [] for k in ('achr', 'refr', 'qust', 'lctn', 'cobj', 'alch')}
made.update(cell={}, wrld={}, dial=[said])
written = L.read_plugin(L.write_plugin(made, ['Skyrim.esm'], plugins, rn), 'Written.esp', 1)
rows = written.walk({b'DIAL'})
yes('V6 a silent topic is written as it was made', len(rows) == 1 and rows[0].fid == said[0] and
    written.data(rows[0]) == said[2])
build, verify = inspect.getsource(L.build), inspect.getsource(L.verify)
yes('V6 the build stops the quests that speak and silences the topics',
    'speaking_quests(plugins, win, strings)' in build and 'silent_topic(plugins, entry, rn, strings)' in build)
yes('V6 its check of the built plugin scans for anybody left who speaks',
    'speaking_quests(plugins, win, line_strings)' in verify)

print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
