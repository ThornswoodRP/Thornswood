"""The cases of test-content-form-ids.js, over the committed sources alone.

Nothing here opens a file a content build writes: the gate leaves a harness
that does out of a pull request that changes a content source, and this one is
for exactly those pull requests (docs/guide/make-a-change.md)."""
import ast
import hashlib
import importlib.util
import json
import pathlib
import re
import struct
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/mods'))
import content_ids as ids  # noqa: E402

PLUGIN = 'Thornswood-Content.esp'
# How many numbers were picked by hand, and what they were.
PICKED, SAID = 1157, '07be4bdfa3842e6b'
TOPIC = '''
def records(c):
    return [c.misc(%s, %r, 'Test', 'a.nif', (0, 0, 0, 0, 0, 0), 1, 1.0)]
'''


def load(path):
    spec = importlib.util.spec_from_file_location(pathlib.Path(path).stem.replace('-', '_'), ROOT / path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def station_sites():
    tree = ast.parse((ROOT / 'scripts/dev/Build-StationSites.py').read_text('utf-8'))
    return next(ast.literal_eval(n.value) for n in tree.body
                if isinstance(n, ast.Assign) and getattr(n.targets[0], 'id', '') == 'SITES')


def with_topics(files):
    """The tool as it is when content_records also holds these files."""
    tool = load('scripts/mods/Add-ContentRecords.py')
    with tempfile.TemporaryDirectory() as folder:
        for f in pathlib.Path(tool.CONTENT_RECORDS).glob('*.py'):
            (pathlib.Path(folder) / f.name).write_bytes(f.read_bytes())
        for name, text in files.items():
            (pathlib.Path(folder) / (name + '.py')).write_text(text, encoding='utf-8')
        tool.CONTENT_RECORDS, tool._TOPICS = folder, None
        tool.topics()
    return tool


def wrong(tool):
    return ids.problems(tool.claimed_ids(), tool.tier_copies_end())


class FormIds(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tool = load('scripts/mods/Add-ContentRecords.py')
        cls.claims = cls.tool.claimed_ids()
        # A site has its id before the box has measured where it stands. The
        # table is read, not run: Build-StationSites.py opens built tables.
        named = {name for _, name in cls.claims}
        for name, site in station_sites().items():
            if 'site ' + name not in named and site.get('stand') != 'server':
                held = site.get('ref')
                cls.claims.append((ids.own_id('site ' + name) if held is None else ids.OWN | held, 'site ' + name))

    def test_rune_art_is_two_static_bases_and_no_projectile(self):
        # #10158. The front looks these up by the low 24 bits. They must
        # never be references that the game tries to load on a world load.
        forms = self.tool.thornswood_records(self.tool.clam01(), [])
        markers = [(rec.tag, rec.fid & 0xffffff, rec.editor_id()) for rec in forms
                   if rec.editor_id().startswith('ThornswoodRune') and rec.editor_id().endswith('Marker')]
        self.assertEqual(markers, [
            (b'STAT', 0x9f623e, 'ThornswoodRuneFrostMarker'),
            (b'STAT', 0x8b897b, 'ThornswoodRuneLightningMarker')])
        self.assertFalse(any(rec.tag == b'PGRE' for rec in forms))

    def test_written_book_leaves_the_words_to_the_server(self):
        # #4566. Every bound journal uses this one base. Reading it must
        # never show another book's text, teach anything or run a script.
        edid = 'ThornswoodWrittenBook'
        books = [r for r in self.tool.topic_records() if r.editor_id() == edid]
        self.assertEqual(len(books), 1)
        book = books[0]
        self.assertEqual((book.tag, book.fid, book.flags), (b'BOOK', ids.own_id(edid), 0))
        fields = dict(self.tool.subrecords(book.data))
        self.assertEqual(fields[b'FULL'], b'Written Book\0')
        self.assertEqual(fields[b'DESC'], b'\0')
        self.assertNotIn(b'VMAD', fields)
        self.assertEqual(struct.unpack('<BBHiIf', fields[b'DATA']), (0, 0, 0, -1, 0, 0.0))
        welcome = dict(self.tool.subrecords(self.tool.welcome_book().data))
        for tag in (b'OBND', b'MODL', b'MODT', b'INAM'):
            self.assertEqual(fields[tag], welcome[tag], tag)

    def test_no_id_is_taken_twice_or_picked_by_hand(self):
        self.assertEqual(ids.problems(self.claims, self.tool.tier_copies_end()), [])
        self.assertGreater(len(self.claims), 1400)

    def test_an_id_never_changes(self):
        # In packs and in the game's tables under these numbers.
        for name, fid in (('ThornswoodRecipeLockpick', 0x501B00B), ('ThornswoodMiscKey', 0x5015494),
                          ('site kiln-whiterun', 0x5015500)):
            self.assertEqual(ids.own_id(name), fid, name)
        # What a name works out to is the same on every machine, for good.
        self.assertEqual(ids.own_id('ThornswoodRecipeTest'), 0x5CFA083)
        self.assertEqual(ids.own_id('site test'), 0x5000000 | ids.from_name('site test'))

    def test_the_hand_picked_list_takes_no_new_number(self):
        picked = sorted(v for v in ids.table()['ids'].values() if not ids.FIRST <= v <= ids.LAST)
        said = hashlib.sha256(' '.join('%x' % v for v in picked).encode()).hexdigest()[:16]
        self.assertEqual((len(picked), said), (PICKED, SAID),
                         'content-ids.json gained or lost a hand picked number. A new record takes own_id() of its '
                         'editor id; an editor id that changes keeps its number under the new name')

    def test_two_changes_that_take_one_id_are_caught(self):
        # 21 December: two pull requests each took the next number, 0x5018033,
        # and git merged them. Both files here merge without a conflict too.
        tool = with_topics({'altar': TOPIC % ('0x5018035', 'ThornswoodTestAltar'),
                            'wreckage': TOPIC % ('0x5018035', 'ThornswoodTestWreckage')})
        said = wrong(tool)
        self.assertIn('0x5018035 is taken by ThornswoodTestAltar and ThornswoodTestWreckage', said)
        self.assertTrue(any('never a number picked by hand' in line for line in said), said)
        same = with_topics({'one': TOPIC % ("c.own_id('ThornswoodTestSame')", 'ThornswoodTestSame'),
                            'two': TOPIC % ("c.own_id('ThornswoodTestSame')", 'ThornswoodTestSame')})
        self.assertTrue(any('is taken by ThornswoodTestSame and ThornswoodTestSame' in line for line in wrong(same)))

    def test_a_number_given_before_is_not_given_again(self):
        said = wrong(with_topics({'late': TOPIC % ('0x501B00D', 'ThornswoodTestLate')}))
        self.assertTrue(any('was given to ThornswoodRecipeBowHunting' in line for line in said), said)

    def test_two_new_topics_need_nothing_else(self):
        tool = with_topics({name: TOPIC % ('c.own_id(%r)' % edid, edid)
                            for name, edid in (('one', 'ThornswoodTestOne'), ('two', 'ThornswoodTestTwo'))})
        self.assertEqual(wrong(tool), [])
        made = [r.editor_id() for r in tool.topic_records()]
        self.assertIn('ThornswoodTestOne', made)
        self.assertIn('ThornswoodTestTwo', made)

    def test_what_the_game_names_is_there(self):
        # Every id of this plugin the committed game data and code name is one
        # the plugin gives: an id that moved, or a mistyped one, names nothing.
        built = {w for step in json.loads((ROOT / 'scripts/mods/content-tables.json').read_text('utf-8'))['steps']
                 for w in step.get('writes', [])}
        files = subprocess.run(['git', 'ls-files', 'game/data/*.json', 'game/gamemode/*.ts'], cwd=ROOT, check=True,
                               capture_output=True, text=True).stdout.split('\n')
        have = {fid & 0xFFFFFF for fid, _ in self.claims}
        tiers = range(0x200000, self.tool.tier_copies_end())
        # The end of the cellar's block, which is one past its last id.
        have.add(ids.table()['ranges']['creation cellar placements'][1])
        lost, seen = [], 0
        for f in filter(None, files):
            if f in built:
                continue
            for obj in set(re.findall(r'\b([0-9a-fA-F]{1,6}):' + re.escape(PLUGIN), (ROOT / f).read_text('utf-8'))):
                seen += 1
                if int(obj, 16) not in have and int(obj, 16) not in tiers:
                    lost.append('%s names %s:%s' % (f, obj, PLUGIN))
        self.assertEqual(lost, [])
        self.assertGreater(seen, 300)


class Description(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tool = load('scripts/mods/Add-ContentRecords.py')

    def test_every_word_together_fits(self):
        self.assertLessEqual(len(self.tool.longest_description()) + 1, self.tool.DESCRIPTION_MOST)
        every = ['%s Thornswood' % t for t, _ in self.tool.KINDS + self.tool.PLACED]
        every += ['%s Theirs' % t for t, _ in self.tool.KINDS]
        self.assertEqual(self.tool.description_of(every), (self.tool.longest_description(), []))

    def test_a_new_record_changes_no_line_of_it(self):
        old = ['COBJ ThornswoodRecipeLockpick', 'KYWD ThornswoodCraftingAlchemy', 'COBJ RecipeWeaponIronBow']
        text, unnamed = self.tool.description_of(old)
        self.assertEqual(text, b"Thornswood's content: recipes. Changes to Skyrim's: recipes.")
        self.assertEqual(unnamed, [])
        self.assertEqual(self.tool.description_of(old + ['COBJ ThornswoodRecipeAnythingAtAll']), (text, []))

    def test_a_type_nobody_gave_a_place_is_named(self):
        self.assertEqual(self.tool.description_of(['RACE ThornswoodRace'])[1], ['RACE ThornswoodRace'])


class ReadingOrder(unittest.TestCase):
    """The game reads the plugin from its start to its end, so a record a room
    places comes before the rooms (#11121: the game crashed as it loaded on six
    people whose own records came after)."""
    @classmethod
    def setUpClass(cls):
        cls.tool = load('scripts/mods/Add-ContentRecords.py')

    def tree(self, order):
        t = self.tool
        person = t.Rec(b'NPC_', 0, 0x05000801, t.FORM_TAIL, t.pack_subrecords([(b'EDID', b'ThornswoodSomebody\0')]))
        room = t.Rec(b'CELL', 0, 0x05000802, t.FORM_TAIL, t.pack_subrecords([(b'EDID', b'ThornswoodRoom\0')]))
        stands = t.Rec(b'ACHR', 0x400, 0x05000803, t.FORM_TAIL, t.pack_subrecords([(b'NAME', struct.pack('<I', person.fid))]))
        theirs = t.Rec(b'ACHR', 0x400, 0x05000804, t.FORM_TAIL, t.pack_subrecords([(b'NAME', struct.pack('<I', 0x00013BBF))]))
        groups = {tag: t.Grup(tag + b'\0' * 8 + t.GROUP_STAMP, []) for tag in (b'NPC_', b'CELL')}
        groups[b'NPC_'].kids.append(person)
        tree = [groups[tag] for tag in order if tag in groups]
        ctx = ((2, struct.pack('<i', 0)), (3, struct.pack('<i', 5)), False)
        t.put_cell(tree, room, ctx, None, t.GROUP_STAMP)
        for r in (stands, theirs):
            t.put_placement(tree, r, room.fid, t.GROUP_STAMP, persistent=True)
        return tree

    def test_a_placed_person_is_read_after_their_own_record(self):
        self.assertEqual(self.tool.read_before_their_base(self.tree(self.tool.GROUP_ORDER), 5), [])

    def test_a_person_read_too_late_is_named(self):
        self.assertEqual(self.tool.read_before_their_base(self.tree((b'CELL', b'NPC_')), 5),
                         ['ACHR 0x5000803 is read before 0x5000801, the record it places'])

    def test_the_rooms_and_worlds_are_the_last_groups(self):
        self.assertEqual(self.tool.GROUP_ORDER[-3:], (b'NAVI', b'CELL', b'WRLD'))


if __name__ == '__main__':
    unittest.main()
