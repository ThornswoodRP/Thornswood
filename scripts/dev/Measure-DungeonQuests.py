"""
Measure-DungeonQuests.py

Which of Skyrim's quests belongs to which dungeon (#10116): game/data/dungeon-quests.json.

A dungeon's quest is part of its puzzles. The helmet in Yngol Barrow opens the
way out only while the barrow's quest has not reached stage 50, and the lights
wait for the quest to start. dungeon-rest.ts puts a dungeon back as it opens
again, and with this table its quest too, or the way out opens for the first
group only.

WHAT IS LISTED. Every quest Skyrim files under Dungeons (FLTR) that something
placed asks by a script, in a value given on the placement or on its base,
with every room or walled-off world such a thing stands in. The gamemode puts a
quest back only when all of those rooms go back together, so one that many
places share (Gauldur's, Red Eagle's, the skill books') is listed and is never
put back with one of them.

What stands in the open, in Tamriel or on Solstheim, is left out of a quest's
rooms, because the open is never put back: the step outside Yngol Barrow that
ends its quest, the way in to Treva's Watch. A quest asked only out there
belongs to no dungeon and is not listed.

WHAT IT READS. The five master files, the last one to write a record winning.
WHAT IT WRITES. The one file named by --out, else nothing.

Usage:
    python scripts/dev/Measure-DungeonQuests.py --data <Skyrim's Data folder>
    python scripts/dev/Measure-DungeonQuests.py --data <Data> --out game/data/dungeon-quests.json
"""
import argparse
import importlib.util
import io
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('list_cell_refs', os.path.join(HERE, 'List-CellRefs.py'))
cr = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cr)
wb = cr.wb

MASTERS = ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm', 'HearthFires.esm', 'Dragonborn.esm']
FILED = 'dungeons\\'
OPEN = {('skyrim.esm', 0x3c), ('dragonborn.esm', 0x800)}  # Tamriel, Solstheim


def text(b):
    return b.rstrip(b'\0').decode('latin-1')


def named(scripts):
    """Every form a script's values name."""
    for _, values in scripts:
        for _, value in values:
            for one in value if isinstance(value, list) else [value]:
                if isinstance(one, tuple):
                    yield one


def measure(plugins):
    quests, bases = {}, {}
    for pl in plugins:
        def quest(tag, p, size, flags, fid, w, cell, pl=pl):
            if tag == b'QUST':
                subs = {}
                for t, b in wb.subs(pl.body(p, size, flags)):
                    subs.setdefault(t, b)
                quests[pl.key(fid)] = dict(name=text(subs.get(b'EDID', b'')), filed=text(subs.get(b'FLTR', b'')).lower())
        pl.walk(quest, tops={b'QUST'})

        def base(tag, p, size, flags, fid, w, cell, pl=pl):
            vmad = None
            for t, b in wb.subs(pl.body(p, size, flags)):
                if t == b'VMAD':
                    vmad = b
            bases[pl.key(fid)] = list(named(cr.placed_scripts(pl, vmad))) if vmad else []
        pl.walk(base, tops={t.encode() for t in cr.SERVER_TYPES} | {b'TACT', b'MSTT'})

    refs = cr.walk_refs(plugins, lambda k, w, r: True)
    rooms = {}
    for r in refs.values():
        if r['flags'] & cr.DELETED:
            continue
        room = r['world'] or r['cell']
        if room in OPEN:
            continue
        asked = set(named(r['scripts']())) | set(bases.get(r['base'], []))
        for q in asked:
            if q in quests and quests[q]['filed'].startswith(FILED):
                rooms.setdefault(q, set()).add(room)

    def desc(k):
        return '%x:%s' % (k[1], k[0].lower())
    return [dict(quest=desc(q), name=quests[q]['name'], rooms=sorted(desc(c) for c in rooms[q]))
            for q in sorted(rooms, key=lambda q: quests[q]['name'].lower())]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--data', required=True, help="Skyrim's Data folder, with the five master files")
    ap.add_argument('--out', help='the table to write')
    args = ap.parse_args()
    found = measure([wb.Plugin(os.path.join(args.data, name), name) for name in MASTERS])
    for q in found:
        print('%-40s %-24s %s' % (q['name'], q['quest'], ', '.join(q['rooms'])))
    if args.out:
        lines = ',\n'.join('  ' + json.dumps(q) for q in found)
        with io.open(args.out, 'w', encoding='utf-8', newline='\n') as f:
            f.write('{\n "about": "Skyrim\'s dungeon quests and every room whose things ask them (#10116): '
                    'scripts/dev/Measure-DungeonQuests.py --data <Data> --out game/data/dungeon-quests.json",\n'
                    ' "quests": [\n%s\n ]\n}\n' % lines)
        print('written: %s, %d quests' % (args.out, len(found)))


if __name__ == '__main__':
    main()
