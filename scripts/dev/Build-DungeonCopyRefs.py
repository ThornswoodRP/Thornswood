"""
Build-DungeonCopyRefs.py

Where each tier's copy of a dungeon has the actors and chests a built dungeon
names (#8100, #8101).

WHY. Patrick, 20 Dec 2026, on the dungeon tiers: rebuild the copies on the
new dungeon system, so groups at different tiers can be in the same dungeon
at once. A built dungeon (game/gamemode/dungeons.ts, #9179) names its rooms,
the placed enemies it switches off while it runs and its reward chests, all
in the place as Skyrim has it. A higher tier runs in that tier's copy of the
rooms (scripts/mods/dungeon_copies.py), where every placed thing has an id of
the content plugin's own, so the server needs to know which copy of each
enemy and chest is which. The copier numbers a copy's placed things in the
form id order of their originals, from the masters, which the server does
not read, so this writes it down.

WHAT IT WRITES. game\\gamemode-tables\\DUNGEON_COPY_REFS.json, which the
server reads: {original: {tier: copy}} for every placed actor and every
placed container in a place with copies (game/data/dungeon-tiers.json), what the
copier adds to a place (game/data/dungeon-added.json, #10368) with them, each
a descriptor (form id:plugin), the original in lower case. The two kinds are what a built dungeon names:
its native actors and its chests.

HOW IT KNOWS. dungeon_copies.ref_map numbers the copies the way the copier
does (dungeon_copies.numbered, the one function both use), out of the five
masters in the Data folder, and writes each copy the way the copier does
(dungeon_copies.copied), where an actor may stand in with its tier's base.
Then every copy it names is read back out of the content plugin itself
(game/content/Thornswood-Content.esp): the same kind of record with the base
the copier wrote. A plugin that does not hold that is a plugin built
from another table or other masters, and this stops without writing.

Read only apart from that one file.

Usage:
    python scripts/dev/Build-DungeonCopyRefs.py --check
    python scripts/dev/Build-DungeonCopyRefs.py
"""

import argparse
import importlib.util
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MODS = os.path.normpath(os.path.join(HERE, '..', 'mods'))
sys.path.insert(0, HERE)
sys.path.insert(0, MODS)
import gamemode_tables  # noqa: E402
import own_plugins  # noqa: E402
import dungeon_copies  # noqa: E402

TABLE = 'DUNGEON_COPY_REFS'


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def desc(fid, names):
    """A form id in the content plugin's numbering as the server names it."""
    return '%x:%s' % (fid & 0xFFFFFF, names[fid >> 24])


def copies_in_plugin(last, path, name, index):
    """Every placed thing of the content plugin: its id, to (tag, base)."""
    src = last.Plugin(path, name, index)
    out = {}
    for e in src.walk({b'REFR', b'ACHR'}):
        base = dict(dungeon_copies.subrecords(src.data(e))).get(b'NAME')
        out[e.fid] = (e.tag, struct.unpack_from('<I', base)[0] if base and len(base) == 4 else None)
    return out


def build(last, content, masters_dir, plugin_masters, plugin_name, table=None, policy=None, added=None):
    """{original desc: {tier: copy desc}}, checked against the plugin. policy
    is the last plugin's, read from its file when not given."""
    own_index = len(plugin_masters)
    names = list(plugin_masters) + [plugin_name]

    def fid_of(d):
        return content.local_fid(d, plugin_masters, plugin_name)
    mapped = dungeon_copies.ref_map(last, masters_dir, plugin_masters, own_index, fid_of, table, policy, added)
    if not mapped:
        return {}
    held = copies_in_plugin(last, own_plugins.plugin_path(masters_dir, plugin_name), plugin_name, own_index)
    out = {}
    for place, tier, refs, written in mapped:
        for f, to in sorted(refs.items()):
            # The copy as the copier writes it: an actor may stand in with
            # its tier's base (dungeon_copies.copied, WHO STANDS IN A COPY).
            want = written[to]
            if held.get(to) != want:
                raise ValueError('%s tier %d: %s should be the copy of %s (%s), and the content plugin holds %s'
                                 % (place['name'], tier, desc(to, names), desc(f, names), want[0].decode(),
                                    held.get(to) and held[to][0].decode() or 'nothing there'))
            out.setdefault(desc(f, names).lower(), {})[str(tier)] = desc(to, names)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=r'C:\Thornswood\Game\Data')
    ap.add_argument('--check', action='store_true', help='say what it found, write nothing')
    args = ap.parse_args()
    content = module('content', os.path.join(MODS, 'Add-ContentRecords.py'))
    last = content.last_plugin_module()
    try:
        refs = build(last, content, args.data, content.PLUGIN_MASTERS, content.PLUGIN)
    except ValueError as e:
        print('STOP. %s. Nothing was written.' % e)
        return 1
    tiers = sum(len(v) for v in refs.values())
    print('%d placed actors and containers in the places with copies, %d copies of them' % (len(refs), tiers))
    if args.check:
        return 0
    gamemode_tables.write(TABLE, json.dumps(refs, sort_keys=True, separators=(',', ':')))
    print('wrote %s' % gamemode_tables.table_file(TABLE))
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except own_plugins.Unreadable as exc:
        print('STOP. %s. Nothing was written.' % exc)
        sys.exit(1)
