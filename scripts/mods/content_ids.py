#!/usr/bin/env python3
"""Every form id of Thornswood-Content.esp, from the name of what carries it.

Until 22 December 2026 (#9792) whoever added a record picked its number by hand,
the next one after the last in Add-ContentRecords.py. Two pull requests open at
once read the same last number and took the same next one, which git merges
without a word (0x5018033 on 21 December, the hagraven altar and the Dwemer
wreckage), and each wrote its number in the same spot, which git does not merge.

own_id(name) gives a new record its id: a number worked out from its editor
id and nothing else, between FIRST and LAST. Nobody picks it, so two pull
requests cannot pick the same one, and the same name has the same id on every
machine and in every build. Ask for one with

    python3 scripts/mods/content_ids.py ThornswoodRecipeSomething

content-ids.json holds the ids given by hand before that, and what they are
the ids of. They are in people's packs and in the game's tables, so they never
change: own_id() answers from the list first. It takes no new number. Its one
use from now on is a rename: an editor id that changes gets a row with the id
it already had, or the record would be another record to every pack that holds
one. A row stays when its record leaves, so its number is not given again.

A thing with no editor id of its own is named by its table: 'site kiln-riften'
(Build-StationSites.py), 'quest site ledger', 'driver ...', 'fine ...',
'cooked ...'. Add-ContentRecords.py, claimed_ids(), says every one.

problems() is the check: the tool stops on what it answers, and
tests/test-content-form-ids.py runs it from the sources alone, so the pull
request's own build and the merge queue's, which holds main and every pull
request ahead of it, both run it.
"""
import hashlib
import json
import os
import sys

TABLE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content-ids.json')

# Where the ids worked out from names go, as object ids (the plugin's own
# numbering puts 0x05 before them). Below FIRST are the hand picked ones and
# the dungeon tier copies (game/data/dungeon-tiers.json, copyIds, which count
# up from 0x200000); above LAST are the oldest hand picked ones.
FIRST, LAST = 0x600000, 0xDAFFFF
OWN = 0x05000000

_table = None


def table(path=TABLE):
    """content-ids.json: {'ids': {name: object id}, 'ranges': {name: (first, end)}}."""
    with open(path, encoding='utf-8') as f:
        doc = json.load(f)
    return {'ids': {name: int(v, 16) for name, v in doc['ids'].items()},
            'ranges': {name: (int(a, 16), int(b, 16)) for name, (a, b) in doc['ranges'].items()}}


def kept():
    global _table
    if _table is None:
        _table = table()
    return _table


def from_name(name):
    """The object id a name works out to."""
    return FIRST + int.from_bytes(hashlib.sha256(name.encode('utf-8')).digest()[:8], 'big') % (LAST - FIRST + 1)


def own_id(name):
    """The form id of what carries this name, in the plugin's own numbering:
    the one it was given by hand, or the one its name works out to."""
    held = kept()['ids'].get(name)
    return OWN | (from_name(name) if held is None else held)


def problems(claims, copies_end=0, held=None):
    """What is wrong with the ids the sources claim, a line each.

    claims is [(form id, name)], every id with the name of what carries it;
    copies_end is the first object id past the dungeon tier copies."""
    held = held or kept()
    ids, ranges = held['ids'], held['ranges']
    out, by_id, by_name, listed = [], {}, {}, {}
    for name, obj in ids.items():
        listed.setdefault(obj, []).append(name)
    for obj, names in sorted(listed.items()):
        if len(names) > 1:
            out.append('content-ids.json gives 0x%06X to %s' % (obj, ' and '.join(sorted(names))))
        for r, (a, b) in ranges.items():
            if a <= obj < b:
                out.append('content-ids.json gives 0x%06X to %s, inside the ids of %s' % (obj, names[0], r))
    for fid, name in claims:
        by_id.setdefault(fid, []).append(name)
        by_name.setdefault(name, []).append(fid)
    for fid, names in sorted(by_id.items()):
        if len(names) > 1:
            out.append('0x%07X is taken by %s' % (fid, ' and '.join(sorted(names))))
    for name, fids in sorted(by_name.items()):
        if len(set(fids)) > 1 and name not in ranges:
            out.append('%s has more than one form id: %s' % (name, ', '.join('0x%07X' % f for f in sorted(set(fids)))))
    for fid, name in claims:
        if fid >> 24 != OWN >> 24:
            out.append('0x%07X (%s) is not in this plugin\'s numbering' % (fid, name))
            continue
        obj = fid & 0xFFFFFF
        if name in ranges:
            if not ranges[name][0] <= obj < ranges[name][1]:
                out.append('0x%07X is outside the ids of %s' % (fid, name))
            continue
        want = ids.get(name, from_name(name))
        if obj != want:
            out.append('%s has 0x%07X and its own is 0x%07X. A new record takes own_id(%r), never a number '
                       'picked by hand' % (name, fid, OWN | want, name))
        for other in listed.get(obj, []):
            if other != name:
                out.append('%s takes 0x%07X, which was given to %s' % (name, fid, other))
    if copies_end > FIRST:
        out.append('the dungeon tier copies run to 0x%06X, into the ids worked out from names, which start at '
                   '0x%06X' % (copies_end, FIRST))
    return out


def main(names):
    if not names:
        print('Say the editor id of the new record: python3 scripts/mods/content_ids.py ThornswoodRecipeSomething')
        return 1
    for name in names:
        print('%s  0x%07X  %x:Thornswood-Content.esp' % (name, own_id(name), own_id(name) & 0xFFFFFF))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
