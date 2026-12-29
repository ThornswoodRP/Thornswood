"""The six-trade cut changes interaction, never historical identity or ecology.

Over fixtures only. The roster over the laid population is
tests/test-merchant-roster-laid.js, a gate content check (#9569).
"""
import copy
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('merchant_roster', ROOT / 'scripts/dev/MerchantRoster.py')
roster = importlib.util.module_from_spec(spec)
spec.loader.exec_module(roster)


def policy():
    return json.loads((ROOT / 'game/data/merchant-roster.json').read_text(encoding='utf-8'))


# Skyrim's own named people of Morthal, Dawnstar, Winterhold and Falkreath
# the roster names for a trade since the world additions left the collection
# (#9569). The population cuts them as specially named; only the roster
# makes them merchants.
TOWNSPEOPLE = {'1aa65:Skyrim.esm', '1aa60:Skyrim.esm', '1aa6b:Skyrim.esm', '1a6bd:Skyrim.esm',
               '1a6c8:Skyrim.esm', '1c190:Skyrim.esm', '19819:Skyrim.esm', '19820:Skyrim.esm'}


def fixture():
    doc = policy()
    active = {row['reference']: row for row in doc['merchants']}
    rows = []
    for reference, base in doc['history']:
        assignment = active.get(reference)
        townsperson = reference in TOWNSPEOPLE
        rows.append({'ref': reference, 'base': base, 'role': 'cut' if townsperson else 'trader',
                     'keep': not townsperson,
                     'hold': assignment['hold'] if assignment else 'Whiterun',
                     'name': 'Old personal name',
                     'reason': roster.TOWNSPERSON_REASON if townsperson else 'Vendor', 'pos': [1, 2, 3],
                     'leash': 512, 'returnMinutes': 360, 'cell': '100:Skyrim.esm', 'world': None})
    rows.append({'ref': '200:Skyrim.esm', 'base': '300:Skyrim.esm', 'role': 'animal',
                 'keep': True, 'name': 'Goat', 'pos': [4, 5, 6], 'returnMinutes': 20})
    return rows, doc


class MerchantRosterTests(unittest.TestCase):
    def test_removed_traders_only_read_by_the_same_ledger_identity(self):
        pair = ['1:Old.esp', '2:Old.esp']
        self.assertEqual(roster.retired_history([pair], [], set()), [pair])
        self.assertEqual(roster.retired_history([pair], [pair], {'old.esp'}), [])
        for rows, history, installed in (([pair], [], {'old.esp'}),
                                         ([pair, pair], [], set()),
                                         ([pair], [[pair[0], '3:Old.esp']], set()),
                                         ([['1:Old.esp', 'bad']], [], set()),
                                         (None, [], set())):
            with self.assertRaisesRegex(ValueError, 'retired merchant|Retired merchant'):
                roster.retired_history(rows, history, installed)

    def test_sixty_roles_preserve_history_placements_and_other_population(self):
        rows, doc = fixture()
        original = copy.deepcopy(rows)
        history = roster.apply_roster(rows, doc)
        self.assertEqual(history, doc['history'])
        self.assertEqual(sum(row['keep'] and row['role'] == 'trader' for row in rows), 60)
        self.assertEqual(sum(not row['keep'] for row in rows), len(doc['history']) - 60)
        self.assertEqual(rows[-1], original[-1])
        self.assertEqual({(row['bookHold'], row['role']) for row in doc['merchants']},
                         {(hold, role) for hold in roster.BOOK_HOLDS for role in roster.ROLES})
        for before, after in zip(original[:-1], rows[:-1]):
            for field in ('ref', 'base', 'hold', 'pos', 'leash', 'returnMinutes', 'cell', 'world'):
                self.assertEqual(before[field], after[field])
            if after['keep']:
                self.assertEqual(after['displayName'], after['guildRole'])
                self.assertIn(after['guildRole'], roster.ROLES)
        self.assertEqual(doc, policy())

    def test_invalid_assignments_refuse_before_changing_any_row(self):
        changes = (
            lambda d: d.update(worldMode='new'),
            lambda d: d['merchants'].pop(),
            lambda d: d['merchants'].append(copy.deepcopy(d['merchants'][0])),
            lambda d: d['merchants'][0].update(role='Merchant'),
            lambda d: d['merchants'][0].update(role=[]),
            lambda d: d['merchants'][0].update(bookHold={}),
            lambda d: d['merchants'][0].update(role='Woodworker'),
            lambda d: d['merchants'][0].update(bookHold='riften'),
            lambda d: d['merchants'][0].update(hold='the Rift'),
            lambda d: d['merchants'][0].update(base='dead:Skyrim.esm'),
            lambda d: d['merchants'][0].update(reference='ff000001:Skyrim.esm'),
            lambda d: d['history'].pop(),
            lambda d: d['history'].append(copy.deepcopy(d['history'][0])),
            lambda d: d['history'][0].__setitem__(1, 'dead:Skyrim.esm'))
        for change in changes:
            rows, doc = fixture()
            before = copy.deepcopy(rows)
            change(doc)
            with self.subTest(change=change), self.assertRaises(ValueError):
                roster.apply_roster(rows, doc)
            self.assertEqual(rows, before)

    def test_a_refusal_names_the_row_it_stopped_on(self):
        # On 28 Dec 2026 the build stopped without saying which of the 160 it was.
        rows, doc = fixture()
        seller = next(row for row in rows if row['ref'] == '1eec1:Dragonborn.esm')
        seller.update(role='cut', reason='Specially named animal or enemy is cut')
        with self.assertRaisesRegex(ValueError, '1eec1:Dragonborn.esm of base 1eeb1:Dragonborn.esm.*as cut'):
            roster.apply_roster(rows, doc)
        rows, doc = fixture()
        rows.append(dict(rows[0], ref='abc:Skyrim.esm', role='trader', reason='Vendor'))
        with self.assertRaisesRegex(ValueError, 'abc:Skyrim.esm of base .* is not in the history'):
            roster.apply_roster(rows, doc)
        rows, doc = fixture()
        chosen = doc['merchants'][0]['reference']
        next(row for row in rows if row['ref'] == chosen)['keep'] = False
        with self.assertRaisesRegex(ValueError, chosen):
            roster.apply_roster(rows, doc)

    def test_missing_excluded_or_wrong_kind_selected_actor_refuses(self):
        for change in ('missing', 'excluded', 'animal'):
            rows, doc = fixture()
            selected = next(row for row in rows if row['ref'] == doc['merchants'][0]['reference'])
            if change == 'missing':
                rows.remove(selected)
            elif change == 'excluded':
                selected['keep'] = False
            else:
                selected['role'] = 'animal'
            before = copy.deepcopy(rows)
            with self.subTest(change=change), self.assertRaises(ValueError):
                roster.apply_roster(rows, doc)
            self.assertEqual(rows, before)

    def test_a_townsperson_holds_a_trade_only_as_a_named_person_of_its_hold(self):
        rows, doc = fixture()
        townspeople = [m for m in doc['merchants'] if m['reference'] in TOWNSPEOPLE]
        self.assertEqual(len(townspeople), len(TOWNSPEOPLE),
                         'the roster names townspeople where a town has too few vendors (#9569)')
        roster.apply_roster(rows, doc)
        for merchant in townspeople:
            row = next(r for r in rows if r['ref'] == merchant['reference'])
            self.assertTrue(row['keep'])
            self.assertEqual(row['role'], 'trader')
            self.assertEqual(row['guildRole'], merchant['role'])
        # A cut person the roster names for no trade is no merchant, and one
        # deleted, switched off or a corpse can never be one.
        for change in ('switched off', 'a corpse', 'in the history but named for no trade'):
            rows, doc = fixture()
            merchant = next(m for m in doc['merchants'] if m['reference'] in TOWNSPEOPLE)
            row = next(r for r in rows if r['ref'] == merchant['reference'])
            if change == 'switched off':
                row['reason'] = 'Deleted or initially switched off'
            elif change == 'a corpse':
                row['reason'] = 'Placed dead'
            else:
                rows.append(dict(row, ref='abc:Skyrim.esm'))
                doc['history'].append(['abc:Skyrim.esm', row['base']])
            before = copy.deepcopy(rows)
            with self.subTest(change=change), self.assertRaises(ValueError):
                roster.apply_roster(rows, doc)
            self.assertEqual(rows, before)


if __name__ == '__main__':
    unittest.main()
