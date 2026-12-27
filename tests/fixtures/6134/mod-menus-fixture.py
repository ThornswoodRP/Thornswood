"""Made-up archives of the collection's menu mods for #6134, with nothing of
the mods' authors in them.

    python mod-menus-fixture.py <Data>                      the archives
    python mod-menus-fixture.py --build <Data> --recipe <file> [--check]
                                                            Build-ModMenus.py on them
    python mod-menus-fixture.py --look <folder>             what Check-FromGame -Out wrote

scripts\\mods\\Build-ModMenus.py edits SkyUI's, SkyHUD's and moreHUD's menus by
the bytes it finds in them, and the launcher makes the edited menus from
those archives on each machine. This writes SkyUI_SE.bsa, SkyHUD.bsa and
AHZmoreHUD.bsa with a file at every path Build-ModMenus.py reads for six of
its nine menus, each holding what that menu's edit looks for and nothing
else of the mod's: a config.txt with twelve item lists that name value
columns; an item card with sprites that place a "$VALUE" label and an
ItemValueText field; a HUD, a moreHUD widget, its exported copy and a
journal, each one action block with the bytes its edit changes, once,
amid filler. Every byte comes from the numbers below.

The other three are left out: SkyUI's inventory menu edit refuses any movie
but SkyUI 6.11's own (it pins its sha256), RaceMenu's edits rewrite
RaceMenu's slider code, which a made-up movie would have to carry whole, and
tests/test-10406-face-sliders.py runs the edit of its slider list.

--build runs Build-ModMenus.py's own main on the six rows of its MENUS
table, so it writes the recipe the launcher reads (FromGameModMenus.cs).
--look reads the six files back and says whether each carries its edit:
no value column in any item list, no "$VALUE" label or ItemValueText field
placed, and each changed action block changed and nothing else.

The archives store files packed and not, with and without the name before
the data, through the writer in tests\\fixtures\\2827\\from-game-fixture.py.
"""
import importlib.util
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..'))


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


GAME = load('from_game_fixture', os.path.join(REPO, 'tests', 'fixtures', '2827', 'from-game-fixture.py'))
TOOL = load('build_mod_menus', os.path.join(REPO, 'scripts', 'mods', 'Build-ModMenus.py'))

# The rows of Build-ModMenus.py's MENUS whose edits a made-up file can meet.
LEFT_OUT = ('SkyUIInventory', 'RaceMenuMenu', 'RaceMenuSliders')
ROWS = [m for m in TOOL.MENUS if m[0] not in LEFT_OUT]


# ---------------------------------------------------------------------- movies

def tag(code, body):
    if len(body) < 0x3F and code not in (2, 22, 39):
        return struct.pack('<H', (code << 6) | len(body)) + body
    return struct.pack('<HI', (code << 6) | 0x3F, len(body)) + body


def short_tag(code, body):
    """A tag with the short header, which a sprite under 63 bytes may have."""
    assert len(body) < 0x3F
    return struct.pack('<H', (code << 6) | len(body)) + body


def movie(tags):
    """A whole uncompressed SWF: header, 9 byte frame rectangle, rate, count, tags, end."""
    rect = bytes([0x78, 0x00, 0x05, 0x5F, 0x00, 0x00, 0x0F, 0xA0, 0x00])
    body = rect + struct.pack('<HH', 0x1E00, 1) + b''.join(tags) + struct.pack('<H', 0)
    return b'FWS' + bytes([8]) + struct.pack('<I', 8 + len(body)) + body


def stored(plain):
    """The movie as an archive holds it: CWS, its length, then zlib."""
    return b'CWS' + plain[3:8] + GAME.stored_zlib(plain[8:])


def filler(rnd, n):
    """Push and Pop actions: n bytes of AVM1 that do nothing, from the numbers."""
    out = bytearray()
    while len(out) + 8 <= n:
        out += b'\x96\x05\x00\x07' + struct.pack('<I', rnd.below(1 << 30)) + b'\x17'
    return bytes(out) + b'\x17' * (n - len(out))


def action_movie(rnd, parts):
    """One DoAction tag: filler, each part with filler between, End. Each part is there once."""
    code = bytearray(filler(rnd, 40 + rnd.below(40)))
    for p in parts:
        code += p + filler(rnd, 20 + rnd.below(60))
    code += b'\x00'
    plain = movie([tag(9, b'\x10\x20\x30'), tag(12, bytes(code)), tag(1, b'')])
    for p in parts:
        assert plain.count(p) == 1, 'a part is in the made-up movie more than once'
    return plain


def edit_text(char_id, html, rnd):
    """A DefineEditText: id, bounds, flags with HasText and HTML, the text."""
    bounds = b'\x00'  # a rectangle of no bits
    flags = struct.pack('<H', 0x8000 | 0x0200)
    return tag(37, struct.pack('<H', char_id) + bounds + flags + html.encode('ascii') + b'\x00')


def place(depth, char_id, name=None):
    """A PlaceObject2 that places char_id at depth, named when name is given."""
    f1 = 0x02 | (0x20 if name else 0)
    body = bytes([f1]) + struct.pack('<HH', depth, char_id)
    if name:
        body += name.encode('ascii') + b'\x00'
    return tag(26, body)


def itemcard(rnd):
    """Twelve card sprites: each places a "$VALUE" label and an ItemValueText
    field, and most a name field and a weight label it keeps. A third are
    short enough for a tag's short header."""
    chars = [edit_text(1, '<p><font>$VALUE</font></p>', rnd),
             edit_text(2, '<p><font>$WEIGHT</font></p>', rnd),
             edit_text(3, '<p><font>0</font></p>', rnd)]
    sprites = []
    for i in range(12):
        inner = place(2, 1) + place(3, 3, 'ItemValueText')
        if i % 3 != 1:
            inner = place(1, 3, 'ItemNameText') + inner + place(4, 2)
        if i % 3 == 0:
            inner += b''.join(place(5 + k, 3, 'Pad%d' % k) for k in range(4))
        inner += tag(1, b'') + struct.pack('<H', 0)
        body = struct.pack('<HH', 10 + i, 1) + inner
        sprites.append(short_tag(39, body) if len(body) < 0x3F else tag(39, body))
    plain = movie(chars + sprites + [tag(9, b'\x00\x00\x00')])
    return plain


def journal_parts():
    T = TOOL
    return [T.SAVES_BEFORE, T.HELP_BEFORE, T.MODCFG_BEFORE, T.MOD_BEFORE, T.CONTENT_BEFORE, T.GIVE_SAVES_BEFORE, T.GIVE_HELP_BEFORE,
            T.GIVE_MODCFG_BEFORE]


# --------------------------------------------------------------------- config

def config(rnd):
    """SkyUI's config.txt in shape: sections, settings, and twelve views lines
    with value columns among others, and two with none, CRLF and LF lines."""
    lines = ['; made up for Thornswood #6134', '', '[ItemList]', 'defaults.columns = <nameColumn, weightColumn>']
    kinds = ['inventory', 'container', 'barter', 'gift', 'craft', 'magic', 'favorites', 'bartersell',
             'alchemy', 'smithing', 'enchant', 'constructible']
    for i, k in enumerate(kinds):
        cols = ['iconColumn', 'nameColumn', 'weightColumn', 'valueColumn', 'valueWeightColumn']
        if i % 4 == 1:
            cols = ['nameColumn', 'alchValueColumn', 'alchValueWeightColumn', 'weightColumn']
        if i % 5 == 2:
            cols = ['valueColumn', 'nameColumn']
        lines.append('views.%s.columns = <%s>' % (k, ', '.join(cols)))
        lines.append('views.%s.label = $%s' % (k, k.upper()))
    lines.append('views.spells.columns = <iconColumn, nameColumn, costColumn>')
    lines.append('views.keys.columns = <nameColumn>')
    lines.append('valueColumn.width = %d' % (40 + rnd.below(20)))
    out = ''
    for i, l in enumerate(lines):
        out += l + ('\r\n' if i % 3 == 0 else '\n')
    return out.encode('latin-1')


# -------------------------------------------------------------------- writing

def write(data):
    os.makedirs(data, exist_ok=True)
    rnd = GAME.Numbers(6134)
    files = {
        'interface\\skyui\\config.txt': config(rnd),
        'interface\\skyui\\itemcard.swf': stored(itemcard(rnd)),
        'interface\\hudmenu.swf': stored(action_movie(rnd, [TOOL.HUD_BEFORE])),
        'interface\\ahzhudinfo.swf': stored(action_movie(rnd, [TOOL.VW_BEFORE])),
        'interface\\exported\\ahzhudinfo.swf': stored(action_movie(rnd, [TOOL.VW_BEFORE])),
        'interface\\quest_journal.swf': stored(action_movie(rnd, journal_parts())),
    }
    split = lambda p: (p.rsplit('\\', 1)[0], p.rsplit('\\', 1)[1])
    by = {}
    for name, mod, archive, source, path, edit, kind in ROWS:
        by.setdefault(archive, []).append(source)
    # SkyUI's archive stores its files as they are; SkyHUD's packs them and
    # names each before its data; moreHUD's packs one and not the other.
    how = {'SkyUI_SE.bsa': dict(),
           'SkyHUD.bsa': dict(compressed=True, embed=True),
           'AHZmoreHUD.bsa': dict(compressed=True, toggle={'interface\\exported\\ahzhudinfo.swf'})}
    for archive, sources in sorted(by.items()):
        entries = [(split(s)[0], split(s)[1], files[s]) for s in sources]
        entries.append(('interface', 'readme_%d.txt' % len(entries), b'made up'))
        GAME.archive(os.path.join(data, archive), entries, **how[archive])
    print('wrote the made-up menu mods in ' + data)
    return 0


# --------------------------------------------------------------------- looking

def look(folder):
    """Each file Check-FromGame -Out wrote carries its edit."""
    bad = 0

    def say(ok, what):
        nonlocal bad
        bad += 0 if ok else 1
        print(('  ok    ' if ok else '  WRONG ') + what)

    def read(rel):
        with open(os.path.join(folder, *rel.split('\\')), 'rb') as f:
            return f.read()

    def plain(rel):
        b = read(rel)
        say(b[:3] == b'CWS', rel + ' is a compressed movie')
        p = b[:8] + zlib.decompress(b[8:])
        say(struct.unpack_from('<I', p, 4)[0] == len(p), rel + ' says its own length')
        TOOL.tags(p, TOOL.header_end(p), len(p), rel)
        return p

    text = read('Data\\Interface\\skyui\\config.txt').decode('latin-1')
    views = [l for l in text.replace('\r\n', '\n').split('\n') if l.startswith('views.') and '.columns' in l]
    say(len(views) == 14 and not any(c in l for l in views for c in TOOL.VALUE_COLUMNS),
        'config.txt: no item list names a value column (%d lists)' % len(views))
    say('valueColumn.width' in text and text.count('\r\n') > 0, 'config.txt: the rest of it as it was')

    p = plain('Data\\Interface\\skyui\\itemcard.swf')
    say(b'>$VALUE</font>' in p and b'ItemValueText' not in p and b'ItemNameText' in p,
        'itemcard.swf: no ItemValueText placed, the label kept, the name field kept')
    labels = [0, 0]
    for code, s, b0, e in TOOL.tags(p, TOOL.header_end(p), len(p), 'itemcard'):
        if code == 39:
            for c, ss, sb, se in TOOL.tags(p, b0 + 4, e, 'a sprite'):
                if c == 26 and TOOL.place_character(p, ss, sb) in (1, 2):
                    labels[TOOL.place_character(p, ss, sb) - 1] += 1
    placed = tuple(labels)
    say(placed == (0, 8), 'itemcard.swf: no "$VALUE" label placed, the eight weight labels still placed')

    for rel, before, after in (('Data\\Interface\\hudmenu.swf', [TOOL.HUD_BEFORE], [TOOL.HUD_AFTER]),
                               ('Data\\Interface\\AHZHudInfo.swf', [TOOL.VW_BEFORE], [TOOL.VW_AFTER]),
                               ('Data\\Interface\\exported\\AHZHudInfo.swf', [TOOL.VW_BEFORE], [TOOL.VW_AFTER]),
                               ('Data\\Interface\\quest_journal.swf', journal_parts(),
                                [TOOL.SAVES_AFTER, TOOL.HELP_AFTER, TOOL.MODCFG_AFTER, TOOL.MOD_AFTER, TOOL.CONTENT_AFTER,
                                 TOOL.GIVE_SAVES_AFTER, TOOL.GIVE_HELP_AFTER, TOOL.GIVE_MODCFG_AFTER])):
        p = plain(rel)
        say(all(p.count(a) == 1 for a in after) and not any(b in p for b in before),
            '%s: what its edit changes is changed, %d place%s' % (rel, len(after), '' if len(after) == 1 else 's'))
    print('%d wrong' % bad)
    return 1 if bad else 0


def main():
    a = sys.argv[1:]
    if '--look' in a:
        return look(a[a.index('--look') + 1])
    if '--build' in a:
        argv = ['--data', a[a.index('--build') + 1], '--recipe', a[a.index('--recipe') + 1]]
        if '--check' in a:
            argv.append('--check')
        return TOOL.main(argv, ROWS)
    if not a:
        print(__doc__)
        return 1
    return write(a[0])


if __name__ == '__main__':
    sys.exit(main())
