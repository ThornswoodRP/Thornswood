"""The guild roster over the laid NPC population: run by test-merchant-roster-laid.js.

The population is the content build's (#5191), not committed, so these
checks say something only over a build of this checkout's own inputs. The
harness that runs this is a gate content check: left out where the newest
build is of older inputs, and run by the merge release over the merge's own
build (#9569: the roster moved nine traders to Skyrim's own people, and over
main's older build these checks failed though both sides were right).

Reads the population as JSON on stdin and prints one PASS or FAIL line per
check; exits 1 when any check fails.
"""
import copy
import importlib.util
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts/dev'))


def load(name, rel):
    spec = importlib.util.spec_from_file_location(name, ROOT / rel)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


roster = load('merchant_roster', 'scripts/dev/MerchantRoster.py')
population = load('population_activation', 'scripts/dev/Build-NpcPopulation.py')
policy = json.loads((ROOT / 'game/data/merchant-roster.json').read_text(encoding='utf-8'))
laid = json.loads(sys.stdin.read())
failed = 0


def check(label, test):
    global failed
    try:
        why = test()
    except Exception as error:  # a check that raises has failed; say what it raised
        why = '%s: %s' % (type(error).__name__, error)
    if why:
        failed += 1
        print('FAIL  %s (%s)' % (label, why))
    else:
        print('PASS  %s' % label)


def declared_identities():
    rows = copy.deepcopy(laid['npcs'])
    roster.apply_roster(rows, copy.deepcopy(policy))
    kept = sum(row['keep'] and row['role'] == 'trader' for row in rows)
    return None if kept == 60 else '%d kept traders, not 60' % kept


def exact_sixty():
    original = copy.deepcopy(laid)
    before = copy.deepcopy(original)
    result = population.activate_guild(original)
    if original != before:
        return 'activate_guild changed its input'
    if result != population.activate_guild(result):
        return 'a second activation changes the population'
    selected = [row for row in result['npcs'] if row['role'] == 'trader' and row['keep']]
    if len(selected) != 60:
        return '%d kept traders, not 60' % len(selected)
    if result['merchantHistory'] != policy['history']:
        return 'merchantHistory is not the roster history'
    # A townsperson the roster names for a trade (#9569) becomes a trader.
    by_ref = {row['ref']: row for row in before['npcs']}
    townspeople = {m['reference'] for m in policy['merchants'] if by_ref[m['reference']]['role'] != 'trader'}
    want = {(hold, role) for hold in population.BOOK_HOLDS.values() for role in population.ROLES}
    if {(row['hold'], row['guildRole']) for row in selected} != want:
        return 'the kept traders are not one of each role in each hold'
    for old, new in zip(before['npcs'], result['npcs']):
        if old['role'] != 'trader' and old['ref'] not in townspeople and old != new:
            return 'a row the roster does not name changed: ' + old['ref']
        for key in ('ref', 'base', 'pos', 'cell', 'world', 'leash'):
            if old[key] != new[key]:
                return '%s of %s changed' % (key, old['ref'])
        if new['role'] == 'trader' and new['returnMinutes'] != population.TRADER_RETURN_MINUTES:
            return 'trader %s does not return in %d minutes' % (new['ref'], population.TRADER_RETURN_MINUTES)
        if new['role'] != 'trader' and old['returnMinutes'] != new['returnMinutes']:
            return 'returnMinutes of %s changed' % old['ref']
    if result['summary']['retainedByRole']['trader'] != 60:
        return 'the summary does not count 60 traders'
    if sum(row['count'] for row in result['locations']) != result['summary']['retained']:
        return 'the locations do not add up to the retained count'
    return None


def bad_binding():
    original = copy.deepcopy(laid)
    original['npcs'] = [row for row in original['npcs'] if row['ref'] != '1a67c:Skyrim.esm']
    before = copy.deepcopy(original)
    try:
        population.activate_guild(original)
    except ValueError:
        return None if original == before else 'the refused activation changed its input'
    return 'a roster naming a missing actor was not refused'


check('R1 the roster applies over the laid population and keeps exactly 60 traders', declared_identities)
check('R2 the guild activation keeps 60, one of each role per hold, and changes nothing else', exact_sixty)
check('R3 a roster naming an actor the population lacks is refused with nothing changed', bad_binding)
sys.exit(1 if failed else 0)
