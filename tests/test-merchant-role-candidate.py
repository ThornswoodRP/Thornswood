"""A role derivation PR must prove its retained measurements before using them.

#6879: a role input the laid build made from code or sources this change
changes is not this change's, so the check says so and leaves the role
tables to the merge queue's run, which lays the box's build of the merge
itself, held to its content key; every source of a role input is a path of
that key, so nothing is stale there.
"""

import hashlib
import importlib.util
import json
import shutil
import subprocess
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock


ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('role_candidate', ROOT / 'scripts/dev/Check-MerchantRoleCandidate.py')
candidate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(candidate)
# The load order every build made here is of, and the builder's own reading
# of it: the check hands the tables the plugins their build had (#10822).
ORDER = [{'name': 'Skyrim.esm'}]
builder = importlib.util.spec_from_file_location('candidate_roles_10822', ROOT / candidate.BUILDER)
builder_module = importlib.util.module_from_spec(builder)
builder.loader.exec_module(builder_module)


def fixture_builder(inputs, derive):
    return SimpleNamespace(INPUTS=inputs, derive=derive, active_of=builder_module.active_of,
                           built_rewards=builder_module.built_rewards)


class CandidateTrustTests(unittest.TestCase):
    def test_unmodified_builder_stays_on_exact_path(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'temp').mkdir()
            (root / 'temp/content-laid.json').write_text(json.dumps({'server': 'dev', 'commit': 'a' * 40}))
            with mock.patch.object(candidate, 'ROOT', root), \
                    mock.patch.object(candidate, 'assert_unchanged'), \
                    mock.patch.object(candidate, 'git', return_value=b'unchanged'), \
                    mock.patch.object(candidate, 'module_at'), \
                    mock.patch.object(candidate, 'stale_sources', return_value=[]), \
                    mock.patch.object(candidate, 'pr_sources') as sources, \
                    mock.patch.object(candidate, 'candidate_check') as derive, \
                    mock.patch.object(candidate.subprocess, 'run') as test, \
                    mock.patch.object(candidate, 'exact_check') as check:
                candidate.check(allow_candidate=True)
            derive.assert_not_called()
            test.assert_called_once()
            self.assertEqual(check.call_args.args[1], root / candidate.CATALOGUE)
            sources.assert_called_once()

    def test_a_build_this_checkout_does_not_hold_is_refused_by_name(self):
        # #7799: a build of a later main stopped Tree checks with a bare
        # CalledProcessError; it now says which build and what to do.
        def git(*args):
            if args[:2] == ('merge-base', '--is-ancestor'):
                raise candidate.subprocess.CalledProcessError(1, ['git', *args])
            return b'unchanged'
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'temp').mkdir()
            (root / 'temp/content-laid.json').write_text(json.dumps({'server': 'dev', 'commit': 'b' * 40}))
            with mock.patch.object(candidate, 'ROOT', root), \
                    mock.patch.object(candidate, 'assert_unchanged'), \
                    mock.patch.object(candidate, 'git', side_effect=git), \
                    mock.patch.object(candidate, 'module_at'), \
                    mock.patch.object(candidate, 'pr_sources') as sources:
                with self.assertRaisesRegex(ValueError, 'build is of ' + 'b' * 40 + ', which this checkout does not hold.*merge main into the branch'):
                    candidate.check(allow_candidate=True)
            sources.assert_not_called()

    def test_changed_builder_only_derives_when_the_verified_exact_tables_differ(self):
        for error, expected_derive in (
            (None, False),
            (ValueError('Role tables differ from their measured sources'), True),
            (ValueError('Role-table source evidence is stale'), False),
        ):
            with self.subTest(error=error), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                (root / 'temp').mkdir()
                manifest = {'server': 'dev', 'commit': 'a' * 40}
                (root / 'temp/content-laid.json').write_text(json.dumps(manifest))
                with (
                    mock.patch.object(candidate, 'ROOT', root),
                    mock.patch.object(candidate, 'assert_unchanged'),
                    mock.patch.object(candidate, 'git', side_effect=[b'', b'old', b'new']),
                    mock.patch.object(candidate, 'module_at') as module,
                    mock.patch.object(candidate, 'stale_sources', return_value=[]),
                    mock.patch.object(candidate, 'pr_sources'),
                    mock.patch.object(candidate, 'held_digest') as held,
                    mock.patch.object(candidate, 'candidate_check') as derive,
                    mock.patch.object(candidate.subprocess, 'run') as test,
                    mock.patch.object(candidate, 'exact_check', side_effect=error) as exact,
                ):
                    if error is None or expected_derive:
                        candidate.check(allow_candidate=True)
                    else:
                        with self.assertRaisesRegex(ValueError, 'source evidence is stale'):
                            candidate.check(allow_candidate=True)
                held.assert_called_once_with(root, manifest, candidate.CATALOGUE)
                exact.assert_called_once_with(module.return_value, root / candidate.CATALOGUE)
                self.assertEqual(derive.called, expected_derive)
                self.assertEqual(test.called, error is None)

    def test_changed_input_and_reader_are_refused(self):
        for path in ('game/data/items.json', 'scripts/mods/Build-LastPlugin.py'):
            with self.subTest(path=path), mock.patch.object(candidate, 'git', return_value=path.encode()) as git:
                with self.assertRaisesRegex(ValueError, 'require a new content build'):
                    candidate.assert_unchanged('a' * 40, (path,))
                git.assert_called_once_with('diff', '--name-only', 'a' * 40, '--', path)

    def test_retained_bytes_must_match_manifest(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            path = root / 'input.json'
            data = b'{"first":true}'
            path.write_bytes(data)
            manifest = {'files': {'input.json': hashlib.sha256(data).hexdigest()}}
            self.assertEqual(candidate.held_digest(root, manifest, 'input.json'), data)
            path.write_bytes(b'{"first":false}')
            with self.assertRaisesRegex(ValueError, 'does not match its digest'):
                candidate.held_digest(root, manifest, 'input.json')
            with self.assertRaisesRegex(ValueError, 'no digest'):
                candidate.held_digest(root, manifest, 'unknown.json')

    def test_matching_digest_cannot_bypass_the_original_catalogue_check(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            catalogue = root / candidate.CATALOGUE
            catalogue.parent.mkdir(parents=True)
            data = b'{"loadOrder":[],"counts":{"Woodworker":{"supply":0}}}'
            catalogue.write_bytes(data)
            manifest = {'files': {candidate.CATALOGUE: hashlib.sha256(data).hexdigest()}}
            current = SimpleNamespace(INPUTS=(), derive=mock.Mock())
            retained = SimpleNamespace(INPUTS=(), ROOT=root)
            with mock.patch.object(candidate, 'ROOT', root), \
                    mock.patch.object(candidate, 'assert_unchanged'), \
                    mock.patch.object(candidate, 'git'), \
                    mock.patch.object(candidate, 'module_at', return_value=retained), \
                    mock.patch.object(candidate, 'exact_check', side_effect=ValueError('bad original counts')) as exact:
                with self.assertRaisesRegex(ValueError, 'bad original counts'):
                    candidate.candidate_check(current, manifest, 'a' * 40, b'# retained code')
            exact.assert_called_once_with(retained, catalogue)
            current.derive.assert_not_called()
            self.assertEqual(catalogue.read_bytes(), data)

    def pr_world(self, folder, head_cut, laid_cut):
        """A laid build with one tracked input (cut.json) that HEAD may change."""
        root = Path(folder)
        laid = {'cut.json': json.dumps(laid_cut).encode(), 'other.json': b'{"kept":true}',
                candidate.CATALOGUE: json.dumps({'loadOrder': ORDER, 'records': {'r': 1}}).encode()}
        for rel, data in laid.items():
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_bytes(data)
        manifest = {'files': {rel: hashlib.sha256(data).hexdigest() for rel, data in laid.items()}}

        def git(*args):
            if args[0] == 'diff':
                return b'cut.json\n' if head_cut != laid_cut else b''
            if args == ('show', 'HEAD:cut.json'):
                return json.dumps(head_cut).encode()
            raise AssertionError('unexpected git call ' + repr(args))
        return root, manifest, git

    def test_pr_sources_derive_from_this_commits_changed_input_not_the_laid_copy(self):
        # #7541: the lay put the build's cut list over the change's, so a cut
        # list that breaks the content build passed the exact check.
        with tempfile.TemporaryDirectory() as folder:
            root, manifest, git = self.pr_world(folder, {'cut': ['gold']}, {'cut': []})
            seen = []

            def derive(cut, other, records, *, rewards, active):
                self.assertEqual(rewards, {})
                seen.append((cut, other, records, active))
                if 'gold' in cut['cut']:
                    raise ValueError('An excluded item enters a public source: gold')
            roles = fixture_builder(('cut.json', 'other.json'), derive)
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                with self.assertRaisesRegex(ValueError, 'This change to cut.json breaks the merchant role tables.*gold'):
                    candidate.pr_sources(roles, manifest, 'a' * 40)
            self.assertEqual(seen, [({'cut': ['gold']}, {'kept': True}, {'r': 1}, {'skyrim.esm'})])

    def test_pr_sources_pass_a_change_that_derives_and_skip_an_unchanged_one(self):
        with tempfile.TemporaryDirectory() as folder:
            root, manifest, git = self.pr_world(folder, {'cut': ['gem']}, {'cut': []})
            roles = fixture_builder(('cut.json', 'other.json'), mock.Mock())
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                self.assertEqual(candidate.pr_sources(roles, manifest, 'a' * 40), ['cut.json'])
            roles.derive.assert_called_once()
        with tempfile.TemporaryDirectory() as folder:
            root, manifest, git = self.pr_world(folder, {'cut': []}, {'cut': []})
            roles = fixture_builder(('cut.json', 'other.json'), mock.Mock())
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                self.assertEqual(candidate.pr_sources(roles, manifest, 'a' * 40), [])
            roles.derive.assert_not_called()

    def test_pr_sources_hold_the_laid_inputs_to_their_digests(self):
        with tempfile.TemporaryDirectory() as folder:
            root, manifest, git = self.pr_world(folder, {'cut': ['gem']}, {'cut': []})
            (root / 'other.json').write_bytes(b'{"kept":false}')
            roles = fixture_builder(('cut.json', 'other.json'), mock.Mock())
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                with self.assertRaisesRegex(ValueError, 'does not match its digest'):
                    candidate.pr_sources(roles, manifest, 'a' * 40)
            roles.derive.assert_not_called()

    def test_pr_sources_hold_archived_cuts_to_the_laid_order_and_live_rewards(self):
        roles = builder_module
        data = candidate.module_at(ROOT / 'tests/test-merchant-role-data.py', 'candidate_data_10822')
        gone = data.cut('37664:ZIA_Complete Pack.esp')
        restored = [*ORDER, {'name': gone['plugin'].upper()}]
        for order, row, reward, problem in (
                (ORDER, gone, False, ''),
                (ORDER, None, False, 'Invalid cut reference'),
                (ORDER, {**gone, 'plugin': 'Other.esp'}, False, 'recorded plugin'),
                (restored, gone, False, 'Unresolved item record: 37664'),
                (ORDER, gone, True, 'Unresolved item record: 37664')):
            with self.subTest(order=order, row=row, reward=reward), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                *inputs, records = data.fixture()
                laid = dict(zip(roles.INPUTS, inputs))
                catalogue = {'loadOrder': order, 'records': records}
                rewards = {gone['id']: ('Smith', 'q-fixture')} if reward else {}
                catalogue['guildRewards'] = roles.rewards_of(rewards)
                laid[candidate.CATALOGUE] = catalogue
                manifest = {'files': {}}
                for rel, value in laid.items():
                    raw = json.dumps(value).encode()
                    (root / rel).parent.mkdir(parents=True, exist_ok=True)
                    (root / rel).write_bytes(raw)
                    manifest['files'][rel] = hashlib.sha256(raw).hexdigest()
                cut = 'game/data/cut-items.json'
                head = json.dumps(dict(laid[cut], items=[row])).encode()
                with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(roles, 'GUILD_REWARDS', rewards), \
                        mock.patch.object(candidate, 'git', side_effect=[cut.encode(), head]):
                    if problem:
                        with self.assertRaisesRegex(ValueError, problem):
                            candidate.pr_sources(roles, manifest, 'a' * 40)
                    else:
                        self.assertEqual(candidate.pr_sources(roles, manifest, 'a' * 40), [cut])

    def test_pr_sources_count_a_seam_the_laid_build_measured(self):
        # #4862: with the ore table an input, the cut list that cuts the Gold
        # Ore breakdowns derives, and only while the laid build's seams give it.
        def load(name, rel):
            spec = importlib.util.spec_from_file_location(name, ROOT / rel)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            return module
        roles = load('candidate_roles_4862', candidate.BUILDER)
        data = load('candidate_data_4862', 'tests/test-merchant-role-data.py')
        for seam in (True, False):
            with self.subTest(seam=seam), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                recipes, harvests, hunts, items, cuts, ores, history, records = data.fixture()
                recipes['refused']['60:Skyrim.esm'] = {'out': '1a:Skyrim.esm'}
                if seam:
                    ores['ores'] = {'2b:Skyrim.esm': {'ore': '1a:Skyrim.esm', 'yield': [[0, 0], [1, 2]]}}
                laid = {rel: json.dumps(value).encode() for rel, value in
                        zip(roles.INPUTS, (recipes, harvests, hunts, items, cuts, ores, history))}
                laid[candidate.CATALOGUE] = json.dumps({'loadOrder': ORDER, 'records': records}).encode()
                for rel, raw in laid.items():
                    (root / rel).parent.mkdir(parents=True, exist_ok=True)
                    (root / rel).write_bytes(raw)
                manifest = {'files': {rel: hashlib.sha256(raw).hexdigest() for rel, raw in laid.items()}}
                head = json.dumps(dict(cuts, items=[data.cut('60:Skyrim.esm')])).encode()

                def git(*args):
                    if args[0] == 'diff':
                        return b'game/data/cut-items.json\n'
                    if args == ('show', 'HEAD:game/data/cut-items.json'):
                        return head
                    raise AssertionError('unexpected git call ' + repr(args))
                with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                    if seam:
                        self.assertEqual(candidate.pr_sources(roles, manifest, 'a' * 40), ['game/data/cut-items.json'])
                    else:
                        with self.assertRaisesRegex(ValueError, 'breaks the merchant role tables.*'
                                                    'An excluded item enters a public source: 1a:Skyrim.esm'):
                            candidate.pr_sources(roles, manifest, 'a' * 40)

    def test_pr_sources_read_the_laid_recipes_as_this_change_cuts_them(self):
        # #9760: the laid recipe table was built from the old cut list, so a
        # recipe this change cuts read there as an open one, and the
        # derivation refused the change for cutting an open recipe.
        head_cut = {'items': [{'id': 'a:X.esp', 'disposition': 'cut'}, {'id': 'b:X.esp', 'disposition': 'thalmor'},
                              {'id': 'gone:X.esp', 'disposition': 'cut'}]}
        laid_cut = {'items': []}
        laid_recipes = {'recipes': {'a:X.esp': {'owner': 'Smith'}, 'b:X.esp': {'owner': 'Tailor'},
                                    'c:X.esp': {'owner': 'Cook'}}}
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            laid = {'game/data/cut-items.json': json.dumps(laid_cut).encode(),
                    'game/data/recipes.json': json.dumps(laid_recipes).encode(),
                    candidate.CATALOGUE: json.dumps({'loadOrder': ORDER, 'records': {'r': 1}}).encode()}
            for rel, data in laid.items():
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_bytes(data)
            manifest = {'files': {rel: hashlib.sha256(data).hexdigest() for rel, data in laid.items()}}

            def git(*args):
                if args[0] == 'diff':
                    return b'game/data/cut-items.json\n'
                if args == ('show', 'HEAD:game/data/cut-items.json'):
                    return json.dumps(head_cut).encode()
                raise AssertionError('unexpected git call ' + repr(args))
            seen = []
            roles = fixture_builder(('game/data/recipes.json', 'game/data/cut-items.json'),
                                    lambda recipes, cuts, records, *, rewards, active: seen.append(recipes))
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                candidate.pr_sources(roles, manifest, 'a' * 40)
        self.assertEqual(seen, [{'recipes': {'a:X.esp': {'owner': 'Smith', 'book': 'cut'},
                                             'b:X.esp': {'owner': 'Tailor', 'roll': 'remnant'},
                                             'c:X.esp': {'owner': 'Cook'}}}])


    def chain_world(self, folder):
        """A chain of two steps: recipes.json from a builder that loads a
        helper and names a records file, and roles from recipes.json."""
        root = Path(folder)
        files = {
            'scripts/mods/content-tables.json': json.dumps({
                'steps': [
                    {'tool': 'scripts/dev/Build-Recipes.ps1', 'data': '-Data', 'reads': ['game/data/races.json'],
                     'uses': ['game/gamemode'], 'readsBack': ['game/data/cut.json'], 'writes': ['game/data/recipes.json']},
                    {'tool': 'scripts/dev/Write-Cut.js', 'reads': ['game/data/recipes.json'], 'writes': ['game/data/cut.json']},
                ],
                'committed': {'game/data/cut.json': 'a source the chain also writes'}}),
            'scripts/dev/Build-Recipes.ps1': ". (Join-Path $PSScriptRoot '..\\deploy\\Order.ps1')\n"
                                             "$names = Join-Path $PSScriptRoot '..\\..\\records\\owners.json'\n",
            'scripts/deploy/Order.ps1': '# nothing more\n',
        }
        for rel, text in files.items():
            (root / rel).parent.mkdir(parents=True, exist_ok=True)
            (root / rel).write_text(text, encoding='utf-8')
        return root

    def test_made_from_follows_the_writer_its_code_and_its_reads_not_a_committed_source(self):
        with tempfile.TemporaryDirectory() as folder:
            root = self.chain_world(folder)
            chain = json.loads((root / candidate.CHAIN).read_text(encoding='utf-8'))
            with mock.patch.object(candidate, 'ROOT', root):
                made = candidate.made_from(chain, 'game/data/recipes.json')
            self.assertEqual(made, {'scripts/dev/Build-Recipes.ps1', 'scripts/deploy/Order.ps1', 'records/owners.json',
                                    'game/gamemode', 'game/content', 'game/data/races.json'})

    def test_a_role_input_made_from_what_this_change_changes_is_stale(self):
        # #9572: the recipe owners renamed in records\recipe-owners.json made
        # the laid recipes.json the old owners', and the check read it.
        with tempfile.TemporaryDirectory() as folder:
            root = self.chain_world(folder)
            roles = SimpleNamespace(INPUTS=('game/data/recipes.json', 'game/data/cut.json', 'game/data/items.json'))
            manifest = {'files': {'game/data/recipes.json': 'a' * 64, 'game/data/cut.json': 'b' * 64}}
            asked = []

            def git(*args):
                asked.append(args)
                return b'records/owners.json\n'
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                stale = candidate.stale_sources(roles, manifest, 'c' * 40)
            self.assertEqual(stale, [('game/data/recipes.json', ['records/owners.json'])])
            # Only the built input is followed: the committed cut list is
            # pr_sources' to read, and a tracked input is read as itself.
            self.assertEqual(len(asked), 1)
            self.assertEqual(asked[0][:4], ('diff', '--name-only', 'c' * 40, 'HEAD'))
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', return_value=b''):
                self.assertEqual(candidate.stale_sources(roles, manifest, 'c' * 40), [])

    def test_stale_role_inputs_are_said_and_left_to_the_queue(self):
        stale = [('game/data/recipes.json', ['records/owners.json'])]
        with mock.patch('builtins.print') as said:
            candidate.hand_to_queue(stale, 'c' * 40)
        self.assertIn('CHECKED IN THE MERGE QUEUE: game/data/recipes.json is made from records/owners.json', said.call_args.args[0])

    def test_every_source_of_a_role_input_is_in_the_content_key_so_the_queue_never_finds_one_stale(self):
        # The queue's build is held to the merge's content key, so a role
        # input made from a path outside the key could be a build of other
        # sources there, and the queue would leave it too.
        pwsh = shutil.which('pwsh')
        if not pwsh:
            self.skipTest('SKIP: no pwsh here to read the content key\'s paths (ContentPaths.ps1)')
        listed = subprocess.run([pwsh, '-NoProfile', '-Command',
                                 '. ./scripts/mods/ContentPaths.ps1; (Get-ThornswoodContentPaths -Repo . -Tool scripts/mods/Add-ContentRecords.py).Paths'],
                                cwd=candidate.ROOT, capture_output=True, text=True, check=True).stdout.split()
        self.assertTrue(listed)
        chain = json.loads((candidate.ROOT / candidate.CHAIN).read_text(encoding='utf-8'))
        roles = candidate.module_at(candidate.ROOT / candidate.BUILDER, 'key_roles')
        for rel in roles.INPUTS:
            outside = sorted(path for path in candidate.made_from(chain, rel)
                             if not any(path == key or path.startswith(key.rstrip('/') + '/') for key in listed))
            self.assertEqual(outside, [], rel + ' is made from paths the content key leaves out')

    def test_check_derives_nothing_from_a_stale_build(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'temp').mkdir()
            (root / 'temp/content-laid.json').write_text(json.dumps({'server': 'dev', 'commit': 'a' * 40}))
            stale = [('game/data/recipes.json', ['records/owners.json'])]
            with mock.patch.object(candidate, 'ROOT', root), \
                    mock.patch.object(candidate, 'assert_unchanged'), \
                    mock.patch.object(candidate, 'git', return_value=b''), \
                    mock.patch.object(candidate, 'module_at'), \
                    mock.patch.object(candidate, 'stale_sources', return_value=stale), \
                    mock.patch.object(candidate, 'hand_to_queue') as hand, \
                    mock.patch.object(candidate, 'pr_sources') as sources, \
                    mock.patch.object(candidate, 'exact_check') as exact:
                candidate.check(allow_candidate=True)
            hand.assert_called_once_with(stale, 'a' * 40)
            sources.assert_not_called()
            exact.assert_not_called()

if __name__ == '__main__':
    unittest.main()
