"""The shells of Thornswood's own recipes whose output is a mod's item (#9760).

game/data/mod-recipes.json is the list: More Craftable Equipment's three
unfitted giant pieces, which the Tailor makes from hides (Patrick, 22 Dec
2026, A on q-9760-missing-ingredients). This plugin keeps its five masters,
so it cannot name the mod's item. Each recipe here is a shell that makes
nothing (no input, no bench, no output, the condition that is never true),
the way the tomes of a mod's spells are (THE TOMES OF A MOD'S SPELLS in
Add-ContentRecords.py), and Thornswood-Last.esp gives it its inputs, bench
and output (Build-LastPlugin.py, mod_recipe_pairs).

A row whose recipe is not the form id its editor id gives (content_ids.py)
stops the build, so the list and the plugin cannot drift apart.
"""

import json
import os


def records(c):
    # beside mod-tomes.json, in game/data, found from the content builder's
    # own path, since a topic file can be read from a copy elsewhere
    with open(os.path.join(os.path.dirname(c.MOD_TOMES), 'mod-recipes.json'), encoding='utf-8') as f:
        rows = json.load(f)['recipes']
    out = []
    for row in rows:
        edid = row['editorId']
        fid = c.own_id(edid)
        if row['recipe'] != '%x:%s' % (fid & 0xFFFFFF, c.PLUGIN):
            raise SystemExit('STOP. game\\data\\mod-recipes.json row %s: its recipe %s is not %x:%s, the form id its '
                             'editor id gives. Nothing was written.' % (edid, row['recipe'], fid & 0xFFFFFF, c.PLUGIN))
        out.append(c.cobj(fid, edid, [], 0, 0, conditions=(c.NEVER_TRUE,)))
    return out
