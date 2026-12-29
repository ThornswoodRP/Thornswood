"""The scrolls of the College's spells (#10537): game/data/scrolls.json.

Skyrim and Odin have a scroll record for most of the book's spells and no
recipe for any. Each recipe is a shell that makes nothing (no inputs, no
bench, the condition that is never true), and Thornswood-Last.esp, which can
name any plugin of the load order, gives it its scrolls, a Roll of Paper, an
Inkwell and the soul gem of its rank at the writing desk (Build-LastPlugin.py,
scroll_pairs). The tomes of a mod's spells are the same (#9612).
"""
import json
import os
import re

import content_ids

LIST = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(content_ids.__file__)), '..', '..',
                                     'game', 'data', 'scrolls.json'))


def rows(c, path=LIST):
    """The list's rows, each checked: its shell the id of its editor id."""
    with open(path, encoding='utf-8') as f:
        listed = json.load(f)['scrolls']
    for row in listed:
        edid = row['editorId']
        if (not re.fullmatch(r'ThornswoodRecipeScroll\w+', edid) or
                row['recipe'] != '%x:%s' % (c.own_id(edid) & 0xFFFFFF, c.PLUGIN) or
                row['rank'] not in c.TOME_SOUL_GEM):
            raise SystemExit('STOP. game/data/scrolls.json row %s has the recipe %s and the rank %s, and its own '
                             'id is %x. Nothing was written.'
                             % (edid, row['recipe'], row['rank'], c.own_id(edid) & 0xFFFFFF))
    return listed


def records(c):
    return [c.cobj(c.own_id(row['editorId']), row['editorId'], [], 0, 0, conditions=(c.NEVER_TRUE,))
            for row in rows(c)]
