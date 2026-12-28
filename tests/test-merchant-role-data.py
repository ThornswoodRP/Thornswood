"""Inactive role data must follow record identities and public source policy."""
import copy
import importlib.util
import pathlib
import hashlib
import json
import struct
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('role_data', ROOT / 'scripts/dev/Build-MerchantRoleTables.py')
roles = importlib.util.module_from_spec(spec)
spec.loader.exec_module(roles)


def fixture():
    def desc(n):
        return '%x:Skyrim.esm' % n
    records = {desc(n): {'type': 'MISC', 'flags': 0, 'edid': '', 'winner': 'Skyrim.esm'} for n in range(16, 100)}
    recipes = {'recipes': {}, 'refused': {}, 'unowned': {}}
    for index, role in enumerate(roles.ROLES):
        recipes['recipes'][desc(80 + index)] = {
            'owner': role, 'out': desc(16 + index), 'type': 'MISC', 'name': role + ' good',
            'fires': True, 'inputItems': [{'item': desc(26 + index), 'type': 'MISC'}]}
    records[desc(16)]['type'] = 'ARMO'
    # A direct woodworking resource, as recipe provenance classifies Firewood.
    recipes['recipes'][desc(81)]['inputItems'][0]['producedBy'] = 'woodworker'
    recipes['recipes'][desc(80)]['type'] = 'ARMO'
    for n in (40, 41, 42, 43, 44):
        records[desc(n)]['type'] = 'INGR'
    records[desc(45)].update(type='ALCH', food=True)
    records[desc(46)].update(type='SLGM', edid='SoulGemPetty')
    records[desc(47)].update(type='SLGM', edid='DA01SoulGemAzurasStar')
    harvests = {'harvests': {'plant': {'produce': desc(40)}}, 'crops': {'crop': {'produce': desc(45)}},
                'fish': {}, 'game': {}, 'unranked': {'unavailable': {'produce': desc(48)}}}
    hunts = {'hunts': {'animal': {'gives': [{'item': desc(41)}, {'item': desc(49)}]}}}
    items = {'saltPile': desc(42), 'chickenEgg': desc(43), 'honeycomb': desc(44)}
    cuts = {'items': [], 'rieklingKept': ['Riekling Fur Armour']}
    ores = {'ores': {}}
    return recipes, harvests, hunts, items, cuts, ores, None, records


def retired_fixture():
    f = list(fixture())
    f[6] = roles.load(ROOT / roles.RETIRED)
    f[4]['items'] = [next(row for row in roles.load(ROOT / 'game/data/cut-items.json')['items']
                          if row['id'] == '37664:ZIA_Complete Pack.esp')]
    return f


class RoleDataTests(unittest.TestCase):
    def test_only_the_cut_source_path_may_change(self):
        old = 'docs/systems/cut-items.json'
        new = 'game/data/cut-items.json'
        expected = {new: '1' * 64, 'game/data/hunts.json': '2' * 64}
        stored = {old: '1' * 64, 'game/data/hunts.json': '2' * 64}
        self.assertTrue(roles.source_hashes_match(stored, expected))
        self.assertTrue(roles.source_hashes_match(expected, expected))
        self.assertFalse(roles.source_hashes_match({**stored, old: '3' * 64}, expected))
        self.assertFalse(roles.source_hashes_match({**stored, new: expected[new]}, expected))
        self.assertFalse(roles.source_hashes_match({**stored, 'game/data/hunts.json': '4' * 64}, expected))

    def test_woodworker_collections_require_woodworking_stock(self):
        f = fixture()
        rows, records = f[0]['recipes'], f[-1]
        # A public Smith output used by a Woodworker is still Smith stock.
        rows['60:Skyrim.esm'] = dict(rows['50:Skyrim.esm'], out='46:Skyrim.esm', type='MISC', name='Iron Ingot')
        rows['50:Skyrim.esm']['inputItems'].append({'item': '46:Skyrim.esm', 'type': 'MISC'})
        # Upstream supply can pass through woodworking; it does not change
        # the canonical producer of a crafted ingredient.
        rows['61:Skyrim.esm'] = dict(rows['51:Skyrim.esm'], out='47:Skyrim.esm', inputItems=[
            {'item': '46:Skyrim.esm', 'type': 'MISC', 'suppliedBy': 'woodworker'},
            {'item': '48:Skyrim.esm', 'type': 'MISC', 'producedBy': 'hunter'},
            {'item': '11:Skyrim.esm', 'type': 'MISC'}])
        tables, _ = roles.derive(*f)
        self.assertNotIn('46:Skyrim.esm', tables['Woodworker']['supply'])
        self.assertNotIn('48:Skyrim.esm', tables['Woodworker']['supply'])
        self.assertIn('1b:Skyrim.esm', tables['Woodworker']['supply'])
        self.assertIn('11:Skyrim.esm', tables['Woodworker']['supply'])
        self.assertIn('46:Skyrim.esm', tables['Woodworker']['buy'])
        self.assertIn('46:Skyrim.esm', tables['Woodworker']['sell'])
        self.assertIn('46:Skyrim.esm', tables['Smith']['supply'])

    def test_roles_and_measured_nonplant_sources(self):
        tables, evidence = roles.derive(*fixture())
        self.assertEqual(tuple(tables), roles.ROLES)
        self.assertEqual(len({tuple(t['buy']) for t in tables.values()}), 6)
        self.assertTrue({'28:Skyrim.esm', '29:Skyrim.esm', '2a:Skyrim.esm', '2b:Skyrim.esm', '2c:Skyrim.esm'} <= set(tables['Alchemist']['buy']))
        self.assertNotIn('30:Skyrim.esm', tables['Alchemist']['buy'])
        self.assertNotIn('31:Skyrim.esm', tables['Alchemist']['buy'])
        self.assertIn('2d:Skyrim.esm', tables['Cook']['buy'])
        self.assertIn('2e:Skyrim.esm', tables['Enchanter']['buy'])
        self.assertNotIn('2f:Skyrim.esm', tables['Enchanter']['buy'])
        self.assertIn('10:Skyrim.esm', tables['Enchanter']['buy'])
        self.assertTrue(evidence['29:Skyrim.esm'])
        for table in tables.values():
            self.assertTrue(set(table['supply']) <= set(table['buy']))

    def test_public_equipment_and_playable_riekling_exception(self):
        f = fixture()
        row = f[0]['recipes']['50:Skyrim.esm']
        row.update(race='riekling', name='Riekling Fur Armour')
        self.assertIn(row['out'], roles.derive(*f)[0]['Smith']['sell'])
        row['name'] = 'Unapproved creature suit'
        with self.assertRaisesRegex(ValueError, 'Riekling'):
            roles.derive(*f)
        row['race'] = ''
        f[-1][row['out']]['flags'] = 4
        with self.assertRaisesRegex(ValueError, 'nonplayable'):
            roles.derive(*f)

    def test_deleted_missing_wrong_type_and_currency_refuse(self):
        for change in ('deleted', 'missing', 'type', 'gold'):
            f = fixture()
            row = f[0]['recipes']['50:Skyrim.esm']
            if change == 'deleted':
                f[-1][row['out']]['flags'] = 32
            elif change == 'missing':
                del f[-1][row['out']]
            elif change == 'type':
                f[-1][row['out']]['type'] = 'WEAP'
            else:
                row['out'] = 'f:Skyrim.esm'
            with self.subTest(change=change), self.assertRaises(ValueError):
                roles.derive(*f)

    def test_cut_recipe_join_preserves_canonical_duplicate_only(self):
        f = fixture()
        original = f[0]['recipes']['50:Skyrim.esm']
        f[0]['refused']['60:Skyrim.esm'] = {'out': original['out']}
        f[4]['items'] = [{'id': '60:Skyrim.esm', 'disposition': 'cut'}]
        self.assertIn(original['out'], roles.derive(*f)[0]['Smith']['buy'])
        f[0]['refused']['60:Skyrim.esm']['out'] = '1a:Skyrim.esm'
        with self.assertRaisesRegex(ValueError, 'excluded'):
            roles.derive(*f)

    def test_a_mined_ore_stays_public_when_its_only_recipe_is_cut(self):
        # #4862: the cut Immersive Weapons breakdowns made Gold Ore excluded
        # while the public Gold Ingot smelt asks for it; a gold seam gives it.
        f = fixture()
        f[0]['refused']['60:Skyrim.esm'] = {'out': '1a:Skyrim.esm'}
        f[4]['items'] = [{'id': '60:Skyrim.esm', 'disposition': 'cut'}]
        f[5]['ores'] = {'2b:Skyrim.esm': {'ore': '1a:Skyrim.esm', 'name': 'Gold Ore', 'rank': 'expert',
                                          'yield': [[0, 0], [0, 0], [1, 2], [1, 2]]}}
        self.assertIn('1a:Skyrim.esm', roles.derive(*f)[0]['Smith']['buy'])

    def test_an_item_neither_made_nor_mined_stays_excluded(self):
        f = fixture()
        f[0]['refused']['60:Skyrim.esm'] = {'out': '1a:Skyrim.esm'}
        f[4]['items'] = [{'id': '60:Skyrim.esm', 'disposition': 'cut'}]
        for ores in ({'ores': {}},
                     {'ores': {'2b:Skyrim.esm': {'ore': '1b:Skyrim.esm', 'yield': [[1, 2]]}}},
                     {'ores': {'2b:Skyrim.esm': {'ore': '1a:Skyrim.esm', 'yield': [[0, 0], [0, 0]]}}},
                     None):
            with self.subTest(ores=ores):
                f = list(f)
                f[5] = ores
                with self.assertRaisesRegex(ValueError, 'An excluded item enters a public source: 1a:Skyrim.esm'):
                    roles.derive(*f)

    def test_a_catalogue_is_checked_by_the_inputs_it_was_built_from(self):
        inputs = ['recipes', 'harvests', 'hunts', 'items', 'cuts', {'ores': {}}, {'version': 1, 'recipes': {}}]
        hashes = {name: str(index) * 64 for index, name in enumerate(roles.INPUTS)}
        old = {name: digest for name, digest in hashes.items() if name not in (roles.ORES, roles.RETIRED)}
        data, held = roles.pinned(old, inputs, hashes)
        self.assertEqual((data, held), (inputs[:5] + [None, None], old))
        prior = {name: digest for name, digest in hashes.items() if name != roles.RETIRED}
        self.assertEqual(roles.pinned(prior, inputs, hashes), (inputs[:6] + [None], prior))
        self.assertEqual(roles.pinned(hashes, inputs, hashes), (inputs, hashes))
        self.assertFalse(roles.source_hashes_match({**old, roles.INPUTS[0]: 'stale'}, roles.pinned(old, inputs, hashes)[1]))

    def test_faction_roll_is_not_public_and_input_is_unchanged(self):
        f = fixture()
        f[0]['recipes']['61:Skyrim.esm'] = dict(f[0]['recipes']['50:Skyrim.esm'], out='3f:Skyrim.esm', roll='embassy')
        before = copy.deepcopy(f)
        tables, _ = roles.derive(*f)
        self.assertNotIn('3f:Skyrim.esm', tables['Smith']['buy'])
        self.assertEqual(f, before)

    def test_kept_unowned_smelt_is_a_canonical_source_but_tempering_is_not(self):
        f = fixture()
        f[0]['refused']['60:Skyrim.esm'] = {'out': '1a:Skyrim.esm'}
        f[4]['items'] = [{'id': '60:Skyrim.esm', 'disposition': 'cut'}]
        f[0]['unowned']['61:Skyrim.esm'] = {'out': '1a:Skyrim.esm', 'benchName': 'CraftingSmelter'}
        self.assertIn('1a:Skyrim.esm', roles.derive(*f)[0]['Smith']['buy'])
        f[0]['unowned']['61:Skyrim.esm']['benchName'] = 'CraftingSmithingSharpeningWheel'
        with self.assertRaisesRegex(ValueError, 'excluded'):
            roles.derive(*f)

    def test_a_recipe_gold_fee_does_not_become_a_trade_item(self):
        f = fixture()
        f[0]['recipes']['50:Skyrim.esm']['inputItems'].append({'item': 'f:Skyrim.esm', 'type': 'MISC'})
        tables, _ = roles.derive(*f)
        self.assertTrue(all('f:Skyrim.esm' not in ids for table in tables.values() for ids in table.values()))

    def test_currency_and_padded_or_runtime_identities_cannot_alias_goods(self):
        for item in ('00000f:Skyrim.esm', 'ff000001:Skyrim.esm', '010:Skyrim.esm'):
            with self.subTest(item=item), self.assertRaises(ValueError):
                roles.record_of({item: {'type': 'MISC', 'flags': 0}}, item)

    def test_direct_item_cut_and_explicitly_cut_public_producer_refuse(self):
        for reference in ('10:Skyrim.esm', '50:Skyrim.esm'):
            f = fixture()
            f[4]['items'] = [{'id': reference, 'disposition': 'cut'}]
            with self.subTest(reference=reference), self.assertRaises(ValueError):
                roles.derive(*f)

    def test_all_retired_recipe_cuts_stay_out_of_the_measured_catalogue(self):
        # #10822: these decisions survive publication, when the collection's
        # next drop list no longer names the plugins that supplied them.
        f = retired_fixture()
        order = [{'name': 'Skyrim.esm', 'sha256': 'source'}]
        archived = roles.retired_recipes(f[6], order)
        cuts = roles.load(ROOT / 'game/data/cut-items.json')['items']
        f[4]['items'] = [row for row in cuts if row['id'] in archived]
        self.assertEqual(len(archived), 281)
        self.assertEqual({row['id'] for row in f[4]['items']}, archived)
        with mock.patch.object(roles, 'reader', return_value=None), \
                mock.patch.object(roles, 'source_order', return_value=order), \
                mock.patch.object(roles, 'GUILD_REWARDS', {}), \
                mock.patch.object(roles, 'plugin_records', return_value=(f[-1], 'source')):
            built = roles.generate(f[:-1], ROOT, {})
        self.assertTrue(archived.isdisjoint(built['records']))
        self.assertEqual((built['tables'], built['evidence']), roles.derive(*fixture()))
        self.assertEqual(roles.derive(*f[:-1], built['records'], order=built['loadOrder']), roles.derive(*fixture()))

    def test_a_retired_recipe_exempts_neither_a_missing_item_nor_a_restored_plugin(self):
        f = retired_fixture()
        cut = f[4]['items'][0]
        order = [{'name': 'Skyrim.esm'}]
        for bad in ({'id': cut['id'], 'disposition': 'cut'},
                    dict(cut, plugin='Other.esp'), dict(cut, fires=1), dict(cut, disposition='embassy'),
                    dict(cut, id='37664:Unknown.esp', plugin='Unknown.esp'),
                    dict(cut, id='abcdef:' + cut['plugin'])):
            f[4]['items'] = [bad]
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, 'Unresolved item record'):
                roles.derive(*f, order=order)
        f[4]['items'] = [cut]
        with self.assertRaisesRegex(ValueError, 'Missing merchant plugin order'):
            roles.derive(*f)
        with self.assertRaisesRegex(ValueError, 'Invalid retired recipe list'):
            roles.retired_recipes({'version': 1, 'recipes': {cut['plugin']: '37664'}}, order)
        with self.assertRaisesRegex(ValueError, 'Unresolved item record'):
            roles.derive(*f, order=order + [{'name': cut['plugin'].lower()}])
        f[0]['recipes']['50:Skyrim.esm']['inputItems'][0]['item'] = cut['id']
        with self.assertRaisesRegex(ValueError, 'Unresolved item record'):
            roles.derive(*f, order=order)

    def test_truncated_native_record_and_group_envelopes_refuse(self):
        module = roles.reader()
        header = struct.pack('<4sIIIIHH', b'TES4', 0, 0, 0, 0, 44, 0)
        body = b'EDID' + struct.pack('<H', 8) + b'Fixture\0'
        record = struct.pack('<4sIIIIHH', b'MISC', len(body) + 100, 0, 0x800, 0, 44, 0) + body
        cases = (header + record,
                 header + struct.pack('<4sI4siHHHH', b'GRUP', 23, b'MISC', 0, 0, 0, 0, 0),
                 header + struct.pack('<4sI4siHHHH', b'GRUP', len(record) + 25, b'MISC', 0, 0, 0, 0, 0) + record)
        scratch = ROOT.resolve()
        with tempfile.TemporaryDirectory(prefix='role-data-envelope-', dir=scratch) as folder:
            path = pathlib.Path(folder).resolve() / 'Fixture.esp'
            self.assertEqual(path.parent.parent, scratch)
            for data in cases:
                path.write_bytes(data)
                with self.subTest(size=len(data)), self.assertRaises(ValueError):
                    roles.plugin_records(module, path, 'Fixture.esp', 0, [{'name': 'Fixture.esp'}])

    def test_native_source_override_and_deleted_record_evidence(self):
        module = roles.reader()
        def sub(tag, body):
            return tag + struct.pack('<H', len(body)) + body
        def record(tag, body, fid=0, flags=0):
            return struct.pack('<4sIIIIHH', tag, len(body), flags, fid, 0, 44, 0) + body
        def plugin(flags=0, food_flags=2, extra=b'', tag=b'ALCH'):
            header = record(b'TES4', sub(b'MAST', b'Skyrim.esm\0') + sub(b'DATA', bytes(8)))
            body = sub(b'EDID', b'FixtureFood\0') + sub(b'ENIT', struct.pack('<III', 2, food_flags, 0)) + extra
            item = record(tag, body, 0x1000, flags)
            # Native files can carry non-item navigation sentinels, not goods.
            return header + struct.pack('<4sI4siHHHH', b'GRUP', 24 + len(item), b'ALCH', 0, 0, 0, 0, 0) + item + record(b'NAVI', b'', 0xffffffff)
        scratch = ROOT.resolve()
        with tempfile.TemporaryDirectory(prefix='role-data-fixture-', dir=scratch) as folder:
            root = pathlib.Path(folder).resolve()
            self.assertEqual(root.parent, scratch)
            content = root / 'game/content'
            content.mkdir(parents=True)
            path = content / 'Fixture.esp'
            path.write_bytes(plugin())
            order = [{'name': 'Skyrim.esm', 'sha256': 'base'}, {'name': 'Fixture.esp', 'sha256': 'old'}]
            rows, source_sha = roles.plugin_records(module, path, 'Fixture.esp', 1, order)
            self.assertEqual(source_sha, hashlib.sha256(path.read_bytes()).hexdigest())
            self.assertTrue(rows['1000:Skyrim.esm']['food'])
            self.assertEqual(rows['1000:Skyrim.esm']['winner'], 'Fixture.esp')
            (root / 'game/data').mkdir()
            (root / 'game/data/npc-population.json').write_text(json.dumps({'loadOrder': order}))
            payload = {'records': rows, 'loadOrder': [dict(order[0], repository=False), dict(order[1], repository=True)]}
            with mock.patch.object(roles, 'ROOT', root), mock.patch.object(roles, 'reader', return_value=module):
                roles.validate_provenance(payload)
                path.write_bytes(plugin(extra=sub(b'FULL', b'Changed display name\0')))
                roles.validate_provenance(payload)
                path.write_bytes(plugin(food_flags=0))
                with self.assertRaisesRegex(ValueError, 'source pin changed'):
                    roles.plugin_records(module, path, 'Fixture.esp', 1, order, source_sha)
                with self.assertRaisesRegex(ValueError, 'evidence changed'):
                    roles.validate_provenance(payload)
                path.write_bytes(plugin(flags=32))
                with self.assertRaisesRegex(ValueError, 'evidence changed'):
                    roles.validate_provenance(payload)
                path.write_bytes(plugin(tag=b'STAT'))
                changed = roles.plugin_records(module, path, 'Fixture.esp', 1, order)[0]
                self.assertEqual(changed['1000:Skyrim.esm']['type'], 'STAT')
                with self.assertRaises(ValueError):
                    roles.record_of(changed, '1000:Skyrim.esm')
                with self.assertRaisesRegex(ValueError, 'evidence changed'):
                    roles.validate_provenance(payload)
                path.write_bytes(plugin())
                later = content / 'Later.esp'
                later.write_bytes(plugin(extra=sub(b'EDID', b'LaterFood\0')))
                order.append({'name': 'Later.esp', 'sha256': 'old'})
                (root / 'game/data/npc-population.json').write_text(json.dumps({'loadOrder': order}))
                payload['loadOrder'].append(dict(order[-1], repository=True))
                payload['records'] = roles.plugin_records(module, later, 'Later.esp', 2, order)[0]
                roles.validate_provenance(payload)
                later.write_bytes(record(b'TES4', sub(b'MAST', b'Skyrim.esm\0') + sub(b'DATA', bytes(8))))
                with self.assertRaisesRegex(ValueError, 'disappeared|evidence changed'):
                    roles.validate_provenance(payload)

    def test_generation_retains_nonselected_direct_cut_evidence(self):
        f = fixture()
        f[4]['items'] = [{'id': '3f:Skyrim.esm', 'disposition': 'cut'}]
        order = [{'name': 'Skyrim.esm', 'sha256': 'source'}]
        with mock.patch.object(roles, 'reader', return_value=None), \
                mock.patch.object(roles, 'source_order', return_value=order), \
                mock.patch.object(roles, 'GUILD_REWARDS', {'5a:Skyrim.esm': ('Smith', 'q-fixture')}), \
                mock.patch.object(roles, 'plugin_records', return_value=(f[-1], 'source')):
            payload = roles.generate(f[:-1], ROOT, {})
        self.assertIn('3f:Skyrim.esm', payload['records'])
        self.assertTrue(all('3f:Skyrim.esm' not in ids for table in payload['tables'].values() for ids in table.values()))

    def test_guild_rewards_are_the_giving_roles_goods(self):
        # #8876: a good the guild's own work hands out is its trader role's
        # to buy and sell, and is no supply turn-in.
        f = fixture()
        tables, evidence = roles.derive(*f, {'5a:Skyrim.esm': ('Smith', 'q-fixture')})
        self.assertIn('5a:Skyrim.esm', tables['Smith']['buy'])
        self.assertIn('5a:Skyrim.esm', tables['Smith']['sell'])
        self.assertNotIn('5a:Skyrim.esm', tables['Smith']['supply'])
        self.assertTrue(all('5a:Skyrim.esm' not in table['buy'] for role, table in tables.items() if role != 'Smith'))
        self.assertEqual(evidence['5a:Skyrim.esm'], ['Smith:guild-reward:q-fixture'])
        plain, _ = roles.derive(*fixture())
        self.assertNotIn('5a:Skyrim.esm', plain['Smith']['buy'])
        with self.assertRaisesRegex(ValueError, 'Unresolved item record'):
            roles.derive(*fixture(), {'100:Skyrim.esm': ('Smith', 'q-fixture')})
        f = fixture()
        f[4]['items'] = [{'id': '5a:Skyrim.esm', 'disposition': 'cut'}]
        with self.assertRaisesRegex(ValueError, 'excluded item'):
            roles.derive(*f, {'5a:Skyrim.esm': ('Smith', 'q-fixture')})

    def test_the_golden_claw_is_the_whiterun_smiths(self):
        # The work that gives it is the Smith's (custom-quests.ts). That work
        # lands with #8108; until it does there is no row to hold this to.
        self.assertEqual(roles.GUILD_REWARDS['39647:Skyrim.esm'], ('Smith', 'q-bleak-falls-claw'))
        quests = (ROOT / 'game/gamemode/custom-quests.ts').read_text(encoding='utf-8')
        at = quests.find("{id:'q-bleak-falls-claw'")
        if at >= 0:
            row = quests[at:quests.index('}}', at)]
            self.assertIn("claw:'39647:Skyrim.esm'", row)
            self.assertIn("role:'Smith'", row)

    def test_a_catalogue_is_checked_by_the_rewards_it_was_built_with(self):
        self.assertEqual(roles.built_rewards({}), {})
        named = {'guildRewards': roles.rewards_of(roles.GUILD_REWARDS)}
        self.assertEqual(roles.built_rewards(named), roles.GUILD_REWARDS)
        with self.assertRaisesRegex(ValueError, 'guild rewards differ'):
            roles.built_rewards({'guildRewards': {}})
        f = fixture()
        f[-1]['39647:Skyrim.esm'] = {'type': 'MISC', 'flags': 0, 'edid': 'MS13GoldenClaw', 'winner': 'Skyrim.esm'}
        order = [{'name': 'Skyrim.esm', 'sha256': 'source'}]
        with mock.patch.object(roles, 'reader', return_value=None), \
                mock.patch.object(roles, 'source_order', return_value=order), \
                mock.patch.object(roles, 'plugin_records', return_value=(f[-1], 'source')):
            payload = roles.generate(f[:-1], ROOT, {})
        self.assertEqual(payload['guildRewards'], roles.rewards_of(roles.GUILD_REWARDS))
        self.assertIn('39647:Skyrim.esm', payload['records'])
        self.assertIn('39647:Skyrim.esm', payload['tables']['Smith']['sell'])

    def test_committed_catalogue_is_inactive_and_exactly_derived(self):
        payload = roles.load(roles.OUT)
        self.assertIs(payload['active'], False)
        roles.validate_provenance(payload)
        data, _ = roles.pinned(payload['sources'], *roles.input_bundle())
        tables, evidence = roles.derive(*data, payload['records'], roles.built_rewards(payload), order=payload['loadOrder'])
        self.assertEqual(payload['tables'], tables)
        self.assertEqual(payload['evidence'], evidence)
        self.assertEqual(len({tuple(row['buy']) for row in tables.values()}), 6)
        self.assertIn('3ad6f:Skyrim.esm', tables['Alchemist']['buy'])
        self.assertIn('23d77:Skyrim.esm', tables['Alchemist']['buy'])
        self.assertIn('b08c5:Skyrim.esm', tables['Alchemist']['buy'])

    def test_check_refuses_changed_permissions_counts_sources_or_activation(self):
        original = roles.load(roles.OUT)
        scratch = ROOT.resolve()
        with tempfile.TemporaryDirectory(prefix='role-data-check-', dir=scratch) as folder:
            path = pathlib.Path(folder).resolve() / 'roles.json'
            self.assertEqual(path.parent.parent, scratch)
            changes = (
                lambda p: p.update(active=True),
                lambda p: p['tables']['Smith']['buy'].append('f:Skyrim.esm'),
                lambda p: p['counts']['Smith'].update(buy=0),
                lambda p: p['sources'].update({'game/data/recipes.json': 'stale'}),
                lambda p: p['loadOrder'][0].update(sha256='stale'),
                lambda p: p['evidence'].clear())
            for change in changes:
                payload = copy.deepcopy(original)
                change(payload)
                path.write_text(json.dumps(payload), encoding='utf-8')
                with self.subTest(change=change), mock.patch.object(roles, 'OUT', path), \
                        mock.patch('sys.argv', ['Build-MerchantRoleTables.py', '--check']), self.assertRaises(ValueError):
                    roles.main()

    def test_source_changes_during_generation_leave_no_output(self):
        scratch = ROOT.resolve()
        with tempfile.TemporaryDirectory(prefix='role-data-inputs-', dir=scratch) as folder:
            root = pathlib.Path(folder).resolve()
            self.assertEqual(root.parent, scratch)
            for name in roles.INPUTS:
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text('{}', encoding='utf-8')
            output = root / 'role-output.json'
            def changed(*args):
                (root / roles.INPUTS[0]).write_text('{"changed":true}', encoding='utf-8')
                return {'counts': {}}
            with mock.patch.object(roles, 'ROOT', root), mock.patch.object(roles, 'OUT', output), \
                    mock.patch.object(roles, 'generate', side_effect=changed), \
                    mock.patch.object(roles, 'validate_provenance', return_value=None), \
                    mock.patch('sys.argv', ['Build-MerchantRoleTables.py']):
                with self.assertRaisesRegex(ValueError, 'sources changed'):
                    roles.main()
            self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()
