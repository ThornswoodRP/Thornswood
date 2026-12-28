"""A role derivation PR must prove its retained measurements before using them."""

import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock


ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('role_candidate', ROOT / 'scripts/dev/Check-MerchantRoleCandidate.py')
candidate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(candidate)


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
                candidate.CATALOGUE: json.dumps({'records': {'r': 1}, 'loadOrder': [{'name': 'A.esm'}]}).encode()}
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

            def derive(cut, other, records, *, order):
                self.assertEqual(order, [{'name': 'A.esm'}])
                seen.append((cut, other, records))
                if 'gold' in cut['cut']:
                    raise ValueError('An excluded item enters a public source: gold')
            roles = SimpleNamespace(INPUTS=('cut.json', 'other.json'), derive=derive)
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                with self.assertRaisesRegex(ValueError, 'This change to cut.json breaks the merchant role tables.*gold'):
                    candidate.pr_sources(roles, manifest, 'a' * 40)
            self.assertEqual(seen, [({'cut': ['gold']}, {'kept': True}, {'r': 1})])

    def test_pr_sources_pass_a_change_that_derives_and_skip_an_unchanged_one(self):
        with tempfile.TemporaryDirectory() as folder:
            root, manifest, git = self.pr_world(folder, {'cut': ['gem']}, {'cut': []})
            roles = SimpleNamespace(INPUTS=('cut.json', 'other.json'), derive=mock.Mock())
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                self.assertEqual(candidate.pr_sources(roles, manifest, 'a' * 40), ['cut.json'])
            roles.derive.assert_called_once()
        with tempfile.TemporaryDirectory() as folder:
            root, manifest, git = self.pr_world(folder, {'cut': []}, {'cut': []})
            roles = SimpleNamespace(INPUTS=('cut.json', 'other.json'), derive=mock.Mock())
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                self.assertEqual(candidate.pr_sources(roles, manifest, 'a' * 40), [])
            roles.derive.assert_not_called()

    def test_pr_sources_hold_the_laid_inputs_to_their_digests(self):
        with tempfile.TemporaryDirectory() as folder:
            root, manifest, git = self.pr_world(folder, {'cut': ['gem']}, {'cut': []})
            (root / 'other.json').write_bytes(b'{"kept":false}')
            roles = SimpleNamespace(INPUTS=('cut.json', 'other.json'), derive=mock.Mock())
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                with self.assertRaisesRegex(ValueError, 'does not match its digest'):
                    candidate.pr_sources(roles, manifest, 'a' * 40)
            roles.derive.assert_not_called()

    def test_retired_cut_is_checked_against_the_laid_order(self):
        # HEAD can already have removed a plugin still present in the Dev
        # build. Never use HEAD's shorter order to excuse a missing record.
        roles = candidate.module_at(ROOT / candidate.BUILDER, 'candidate_roles_10822')
        data = candidate.module_at(ROOT / 'tests/test-merchant-role-data.py', 'candidate_data_10822')
        *inputs, records = data.retired_fixture()
        history = inputs.pop()
        for names in (['Skyrim.esm'], ['Skyrim.esm', 'ZIA_Complete Pack.esp']):
            with self.subTest(names=names), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                laid = dict(zip(roles.INPUTS, inputs))
                laid[candidate.CATALOGUE] = {'records': records, 'loadOrder': [{'name': name} for name in names]}
                manifest = {'files': {}}
                for rel, doc in laid.items():
                    raw = json.dumps(doc).encode()
                    (root / rel).parent.mkdir(parents=True, exist_ok=True)
                    (root / rel).write_bytes(raw)
                    manifest['files'][rel] = hashlib.sha256(raw).hexdigest()
                with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=[
                        roles.RETIRED.encode(), json.dumps(history).encode()]):
                    if len(names) == 1:
                        self.assertEqual(candidate.pr_sources(roles, manifest, 'a' * 40), [roles.RETIRED])
                    else:
                        with self.assertRaisesRegex(ValueError, 'Unresolved item record: 37664'):
                            candidate.pr_sources(roles, manifest, 'a' * 40)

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
                laid[candidate.CATALOGUE] = json.dumps({'records': records, 'loadOrder': [{'name': 'Skyrim.esm'}]}).encode()
                for rel, raw in laid.items():
                    (root / rel).parent.mkdir(parents=True, exist_ok=True)
                    (root / rel).write_bytes(raw)
                manifest = {'files': {rel: hashlib.sha256(raw).hexdigest() for rel, raw in laid.items()}}
                head = json.dumps(dict(cuts, items=[{'id': '60:Skyrim.esm', 'disposition': 'cut'}])).encode()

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
                    candidate.CATALOGUE: json.dumps({'records': {'r': 1}, 'loadOrder': [{'name': 'X.esp'}]}).encode()}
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
            roles = SimpleNamespace(INPUTS=('game/data/recipes.json', 'game/data/cut-items.json'),
                                    derive=lambda recipes, cuts, records, *, order: seen.append(recipes))
            with mock.patch.object(candidate, 'ROOT', root), mock.patch.object(candidate, 'git', side_effect=git):
                candidate.pr_sources(roles, manifest, 'a' * 40)
        self.assertEqual(seen, [{'recipes': {'a:X.esp': {'owner': 'Smith', 'book': 'cut'},
                                             'b:X.esp': {'owner': 'Tailor', 'roll': 'remnant'},
                                             'c:X.esp': {'owner': 'Cook'}}}])


if __name__ == '__main__':
    unittest.main()
