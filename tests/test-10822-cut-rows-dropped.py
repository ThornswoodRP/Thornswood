"""test-10822-cut-rows-dropped.py

The merchant role tables and the cut rows of a dropped plugin (#10822).

game/data/cut-items.json keeps every cut decision, also for a plugin the
collection has since dropped (records/collection-dropped.json). Step 44 of the
content chain, scripts/dev/Build-MerchantRoleTables.py, looked every cut row
up in the load order's records, so the first content build without the 36
plugins revision 7 drops stopped on 37664:ZIA_Complete Pack.esp. Only a
retired recipe with its recorded identity can skip that lookup. If the
plugin comes back the record must resolve again.

    python tests/test-10822-cut-rows-dropped.py
"""
import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('roles', ROOT / 'scripts/dev/Build-MerchantRoleTables.py')
roles = importlib.util.module_from_spec(spec)
spec.loader.exec_module(roles)

passed = failed = 0


def yes(what, ok):
    global passed, failed
    print(('PASS  ' if ok else 'FAIL  ') + what)
    if ok:
        passed += 1
    else:
        failed += 1


def raises(fn):
    try:
        fn()
    except ValueError as e:
        return str(e)
    return ''


# One public recipe for each role, each with one input, every record a MISC.
records = {}
recipes = {'recipes': {}}
for i, role in enumerate(roles.ROLES):
    out, part = '%x:Skyrim.esm' % (0x100 + i), '%x:Skyrim.esm' % (0x200 + i)
    records[out] = records[part] = {'type': 'MISC', 'flags': 0, 'edid': '', 'winner': 'Skyrim.esm'}
    recipes['recipes']['%x:Skyrim.esm' % (0x300 + i)] = {
        'owner': role, 'fires': True, 'out': out, 'type': 'MISC', 'name': role + ' work',
        'inputItems': [{'item': part, 'type': 'MISC', 'producedBy': 'woodworker'}]}
active = {'skyrim.esm', 'kept.esp'}
history = roles.load(ROOT / 'game/data/merchant-retired-recipes.json')


def derive(cut_items):
    cuts = {'items': cut_items, 'rieklingKept': []}
    # Nothing gathered, hunted or measured: the cut list is what is tried.
    return roles.derive(recipes, {}, {}, {}, cuts, None, history, records, active=active)


gone = {'id': '37664:ZIA_Complete Pack.esp', 'plugin': 'ZIA_Complete Pack.esp', 'fires': True, 'disposition': 'cut'}
yes('A1 a cut row of a plugin the load order does not have is neither looked up nor excluded',
    raises(lambda: derive([gone])) == '')
yes('A2 the tables are the same with and without that row',
    raises(lambda: derive([gone])) == '' and derive([gone]) == derive([]))

missing = {'id': '801:Kept.esp', 'plugin': 'Kept.esp', 'fires': False, 'disposition': 'cut'}
yes('B1 a cut row of a plugin the order has, with no record, still stops the build',
    'Unresolved item record: 801:Kept.esp' in raises(lambda: derive([missing])))

bad = {'id': 'not-an-id', 'disposition': 'cut'}
yes('B2 a cut row that is no item identity stops the build, loaded or not',
    'Invalid static item identity' in raises(lambda: derive([bad])))

for index, (why, change) in enumerate((
        ('invalid disposition', {'disposition': 'sold'}),
        ('a faction item', {'disposition': 'embassy'}),
        ('a missing plugin name', {'plugin': ''}),
        ('the wrong recorded plugin', {'plugin': 'Kept.esp'}),
        ('an unknown plugin', {'plugin': 'Typo.esp', 'id': '37664:Typo.esp'}),
        ('a different record of a retired plugin', {'id': 'abcdef:ZIA_Complete Pack.esp'}),
        ('a non-boolean fires field', {'fires': 1})), 3):
    yes(f'B{index} a missing plugin cannot hide {why}', bool(raises(lambda: derive([{**gone, **change}]))))

kept = {'id': '%x:Skyrim.esm' % 0x200, 'plugin': '', 'fires': True, 'disposition': 'cut'}
yes('C1 a cut row of a loaded plugin is still excluded, so a recipe that hands it out stops',
    'An excluded item enters a public source' in raises(lambda: derive([kept])))
yes('C2 a loaded plugin must match its recorded cut row too',
    'plugin' in raises(lambda: derive([{**kept, 'id': '201:Skyrim.esm', 'plugin': 'Other.esp'}])))
active.add(gone['plugin'].lower())
yes('C3 a restored recipe plugin has to resolve its old cuts again',
    'Unresolved item record: ' + gone['id'] in raises(lambda: derive([gone])))
active.remove(gone['plugin'].lower())

text = (ROOT / 'scripts/dev/Build-MerchantRoleTables.py').read_text(encoding='utf-8')
yes('D1 generation and --check both pass the load order the tables were built from',
    "active = {source['name'].lower() for source in order}" in text and
    'active = active_of(payload)' in text and
    roles.active_of({'loadOrder': [{'name': 'Skyrim.esm'}, {'name': 'Kept.ESP'}]}) == {'skyrim.esm', 'kept.esp'})

print('')
print('%d passed, %d failed' % (passed, failed))
raise SystemExit(1 if failed else 0)
