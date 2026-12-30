"""The dungeons' own people (#9578): the Skyrim Army deserters of White River
Watch and whoever else a dungeon needs that Skyrim has no record of, with the
outfits they wear. game/data/dungeon-people.json holds them and
scripts/mods/dungeon_copies.py (PEOPLE OF ITS OWN) stands them in the tiers.
"""


def records(c):
    import dungeon_copies
    return [c.own_record(tag, fid, pairs) for tag, fid, pairs in
            dungeon_copies.people_records(lambda d: c.local_fid(d, c.PLUGIN_MASTERS, c.PLUGIN))]
