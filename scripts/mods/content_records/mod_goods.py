"""The goods of a mod that are made here (#9896): game/data/mod-goods.json.

This plugin keeps its five masters, so it cannot name a mod's hat. Each recipe
is a shell that makes nothing (no inputs, no bench, the condition that is never
true), and Thornswood-Last.esp, which can name any plugin of the load order,
gives it the good, its bench and what it takes (Build-LastPlugin.py,
mod_good_pairs). The tomes of a mod's spells are the same (#9612).
"""
import json
import os
import re

import content_ids

LIST = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(content_ids.__file__)), '..', '..',
                                     'game', 'data', 'mod-goods.json'))


def rows(c, path=LIST):
    """The list's rows, each checked: its shell the id of its editor id."""
    with open(path, encoding='utf-8') as f:
        listed = json.load(f)['goods']
    for row in listed:
        edid = row['editorId']
        if (not re.fullmatch(r'ThornswoodRecipe\w+', edid) or
                row['recipe'] != '%x:%s' % (c.own_id(edid) & 0xFFFFFF, c.PLUGIN)):
            raise SystemExit('STOP. game/data/mod-goods.json row %s has the recipe %s, and its own is %x. '
                             'Nothing was written.' % (edid, row['recipe'], c.own_id(edid) & 0xFFFFFF))
    return listed


def records(c):
    return [c.cobj(c.own_id(row['editorId']), row['editorId'], [], 0, 0, conditions=(c.NEVER_TRUE,))
            for row in rows(c)]
