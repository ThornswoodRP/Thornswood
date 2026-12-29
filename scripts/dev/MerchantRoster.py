"""Validate the authored guild roster before changing generated population rows.

A guild merchant is one of two kinds of placed person:

- a vendor of the load order, a trader in the population (a vendor faction
  with a buy and sell list), which is how every trade was filled until the
  collection lost its world additions on 20 December 2026 (#9569);
- a townsperson of the hold: one of Skyrim's own named people of that town,
  whom the population cuts as specially named, and whom only the roster
  naming them for a trade makes a merchant. Morthal, Dawnstar, Winterhold and Falkreath had too few
  vendors of their own to fill the six trades once JK's Skyrim, Arena -
  Markarth Side, Populated Cities, Granite Hill, North Keep and Riften
  Expansion left the collection, whose people held those trades. The server
  trades from its own ledger (merchant-trading-bundle.ts activate), so a
  vendor faction is not what makes a merchant; the roster is.

The history is every identity the guild has: the census of traders the load
order places, and the townspeople the roster names. Each one is checked
against its source row before any row changes.
"""
import re

ROLES = ('Smith', 'Woodworker', 'Tailor', 'Enchanter', 'Cook', 'Alchemist')
BOOK_HOLDS = {'whiterun': 'Whiterun', 'solitude': 'Haafingar', 'riften': 'the Rift',
              'markarth': 'the Reach', 'windhelm': 'Eastmarch', 'morthal': 'Hjaalmarch',
              'dawnstar': 'the Pale', 'winterhold': 'Winterhold', 'falkreath': 'Falkreath',
              'ravenrock': 'Solstheim'}
MERCHANTS = len(BOOK_HOLDS) * len(ROLES)
# The only reason a townsperson the roster names may carry in the population:
# a named person of the town, never one deleted, switched off or a corpse.
TOWNSPERSON_REASON = 'Specially named animal or enemy is cut'
# What the roster writes on a townsperson it names, so a population it has
# already been applied to reads the same (game/data/npc-population.json is
# written after the roster, and tests/test-merchant-roster.py applies it again).
TOWNSPERSON_KEPT = 'A townsperson of the hold the guild roster names for a trade'
MERCHANT_FIELDS = {'reference', 'base', 'role', 'hold', 'bookHold'}


def static_identity(value):
    match = re.fullmatch(r'([0-9a-f]{1,6}):([^:/\\]+\.(?:esm|esp|esl))', value, re.I) if isinstance(value, str) else None
    return bool(match and int(match[1], 16) and match[1] == format(int(match[1], 16), 'x'))


def is_townsperson(source):
    """A named person of the town the population cuts, or one the roster
    has already made a merchant: never one deleted, switched off or a
    corpse, and never a vendor of the load order."""
    return bool(source) and ((source['role'] == 'cut' and source.get('reason') == TOWNSPERSON_REASON) or
                             (source['role'] == 'trader' and source.get('reason') == TOWNSPERSON_KEPT))


def as_catalogued(source):
    """What the catalogue says of a reference, for a refusal to name it."""
    if not source:
        return 'the catalogue has nobody at that reference'
    return 'the catalogue has base %s as %s (%s)' % (source['base'], source['role'], source.get('reason'))


def retired_history(pairs, history, installed):
    """Ledger identities only. A mod can leave the drop list at the next
    publish, but its old accounts must still read. Never substitute an actor.
    """
    known = dict(history)
    seen, retired = set(), []
    if not isinstance(pairs, list):
        raise ValueError('Invalid retired merchant history')
    for pair in pairs:
        if not isinstance(pair, list) or len(pair) != 2 or not all(static_identity(value) for value in pair):
            raise ValueError('Invalid retired merchant identity')
        reference, base = pair
        if reference in seen or reference in known and known[reference] != base:
            raise ValueError('Conflicting retired merchant identity: ' + reference)
        seen.add(reference)
        if reference in known:
            continue  # The same placement and base returned to the live census.
        if reference.split(':')[1].lower() in installed:
            raise ValueError('Retired merchant is from a plugin still installed: ' + reference)
        retired.append(pair[:])
    return retired


def apply_roster(rows, policy):
    if (not isinstance(policy, dict) or set(policy) != {'version', 'worldMode', 'history', 'merchants'} or
            type(policy['version']) is not int or policy['version'] != 1 or policy['worldMode'] != 'existing'):
        raise ValueError('Guild retirement requires the existing-world roster policy')
    history, selected = policy['history'], policy['merchants']
    if not isinstance(history, list) or not isinstance(selected, list) or len(selected) != MERCHANTS:
        raise ValueError('Guild retirement must keep its history and retain %d trades' % MERCHANTS)
    by_ref = {}
    for row in rows:
        if row['ref'] in by_ref:
            raise ValueError('Duplicate source population identity')
        by_ref[row['ref']] = row
    townspeople = {merchant.get('reference') for merchant in selected
                   if isinstance(merchant, dict) and is_townsperson(by_ref.get(merchant.get('reference')))}
    historical = {}
    for pair in history:
        if not isinstance(pair, list) or len(pair) != 2 or not all(static_identity(value) for value in pair):
            raise ValueError('Invalid historical merchant identity')
        reference, base = pair
        source = by_ref.get(reference)
        fits = source and (reference in townspeople or (source['role'] == 'trader' and not is_townsperson(source)))
        if reference in historical or not fits or source['base'] != base:
            raise ValueError('Historical merchant identity disagrees with source records: %s of base %s, %s' % (
                reference, base, 'named twice in the history' if reference in historical else as_catalogued(source)))
        historical[reference] = base
    census = {row['ref'] for row in rows if row['role'] == 'trader' and not is_townsperson(row)} | townspeople
    if set(historical) != census:
        raise ValueError('Historical merchant manifest differs from the source trader census: ' + ', '.join(
            '%s of base %s sells and is not in the history' % (ref, by_ref[ref]['base'])
            for ref in sorted(census - set(historical))))
    assignments, coverage = {}, set()
    for merchant in selected:
        if (not isinstance(merchant, dict) or set(merchant) != MERCHANT_FIELDS or
                not all(isinstance(value, str) for value in merchant.values())):
            raise ValueError('Invalid guild role assignment')
        reference, role, hold = merchant['reference'], merchant['role'], merchant['bookHold']
        if not static_identity(reference) or not static_identity(merchant['base']):
            raise ValueError('Guild merchants require static source identities')
        source = by_ref.get(reference)
        kept = source and (source['keep'] or reference in townspeople)
        if (reference in assignments or reference not in historical or not kept or
                merchant['base'] != historical[reference] or source['hold'] != merchant['hold'] or
                hold not in BOOK_HOLDS or BOOK_HOLDS[hold] != merchant['hold'] or role not in ROLES or
                (hold, role) in coverage):
            raise ValueError('Guild role, hold or retained identity disagrees with its source: %s, the %s of %s, %s' % (
                reference, role, hold, as_catalogued(source)))
        assignments[reference] = role
        coverage.add((hold, role))
    if coverage != {(hold, role) for hold in BOOK_HOLDS for role in ROLES}:
        raise ValueError('Each hold requires exactly one of every guild trade')
    # Every identity and assignment is checked before any source row changes.
    for reference in historical:
        source = by_ref[reference]
        if reference in assignments:
            if reference in townspeople:
                source['role'] = 'trader'
                source['keep'] = True
                source['reason'] = TOWNSPERSON_KEPT
            source['guildRole'] = assignments[reference]
            source['displayName'] = assignments[reference]
        else:
            source['keep'] = False
            source['reason'] = 'Guild roster retains one of each trade per hold'
    return [pair[:] for pair in history]
