#!/usr/bin/env python3
"""The old plans of the hard dungeons, read from the sources alone
(game/data/dungeon-plans.json and scripts/mods/content_records/dungeon_plans.py):
every piece has its plan, its recipe uses the plan up, only somebody who
carries it sees the recipe, and a piece copied from the game keeps its look
and takes the table's name, strength, weight and worth."""
import os
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'scripts', 'mods'))
import importlib.util

spec = importlib.util.spec_from_file_location('add_content_records', os.path.join(ROOT, 'scripts', 'mods', 'Add-ContentRecords.py'))
acr = importlib.util.module_from_spec(spec)
sys.modules['add_content_records'] = acr
spec.loader.exec_module(acr)

failed = 0


def yes(what, ok):
    global failed
    print(('PASS  ' if ok else 'FAIL  ') + what)
    failed += not ok


topic, c = acr.topics()['dungeon_plans'], acr.helpers()
rows = topic.table()['pieces']
fields = {}
for r in topic.records(c):
    pairs = [(t, b) for t, b in acr.last_plugin_module().subrecords(r.data)]
    fields[r.editor_id()] = (r, pairs)

ok = {'plan': True, 'shown': True, 'makes': True, 'rest': True}
for row in rows:
    plan = c.own_id(topic.plan_edid(row))
    _, pairs = fields[topic.recipe_edid(row)]
    inputs = dict(struct.unpack('<II', b) for t, b in pairs if t == b'CNTO')
    ok['plan'] &= inputs.get(plan) == 1
    ok['rest'] &= len(inputs) == len(row['inputs']) + 1
    conditions = [b for t, b in pairs if t == b'CTDA']
    ok['shown'] &= len(conditions) == 1 and conditions[0][0] == 0x60 and \
        struct.unpack_from('<fHHI', conditions[0], 4) == (1.0, 47, 0, plan)
    have = dict(pairs)
    ok['makes'] &= have[b'CNAM'] == struct.pack('<I', c.own_id(topic.piece_edid(row))) and have[b'NAM1'] == b'\x01\x00'
yes('each recipe takes one of its plan, so the craft uses it up', ok['plan'])
yes('and everything else the table lists', ok['rest'])
yes('the bench lists it only for somebody who carries the plan', ok['shown'])
yes('one plan makes one piece', ok['makes'])
yes('every piece has a different plan', len({row['plan'] for row in rows}) == len(rows))
yes('a tier 5 end chest always holds a plan and a tier 4 one in five', topic.table()['chances'] == {'4': 0.2, '5': 1})

sword = next(r for r in rows if r['key'] == 'NordHeroSword')
clothes = next(r for r in rows if r.get('warm'))
look = [(b'EDID', c.zstr(sword['likeEdid'])), (b'VMAD', b'x'), (b'OBND', b'\0' * 12), (b'FULL', b'\1\0\0\0'),
        (b'MODL', c.zstr('a.nif')), (b'KSIZ', struct.pack('<I', 1)), (b'KWDA', struct.pack('<I', 7)),
        (b'DESC', b'\2\0\0\0'), (b'WNAM', struct.pack('<I', 9)), (b'DATA', struct.pack('<IfH', 1, 2.0, 3))]
made = dict(topic.copied(c, b'WEAP', look, lambda f: 0x02000000 | f, sword, 'x'))
yes('a copied weapon takes the table\'s strength, weight and worth',
    struct.unpack('<IfH', made[b'DATA']) == (sword['value'], float(sword['weight']), sword['power']))
yes('and keeps its look, with every form id in this plugin\'s numbering',
    made[b'MODL'] == c.zstr('a.nif') and made[b'WNAM'] == struct.pack('<I', 0x02000009) and
    made[b'KWDA'] == struct.pack('<I', 0x02000007))
yes('its name is the table\'s and it has no script', made[b'FULL'] == c.zstr(sword['name']) and b'VMAD' not in made)
cloth = [(b'EDID', c.zstr(clothes['likeEdid'])), (b'KSIZ', struct.pack('<I', 1)), (b'KWDA', struct.pack('<I', 7)),
         (b'DATA', struct.pack('<If', 1, 2.0)), (b'DNAM', b'\0' * 4)]
made = dict(topic.copied(c, b'ARMO', cloth, lambda f: f, clothes, 'x'))
yes('the warm clothes carry the keyword the warmth table reads as fur',
    made[b'KSIZ'] == struct.pack('<I', 2) and struct.unpack('<2I', made[b'KWDA'])[1] == topic.ARMOR_MATERIAL_HIDE)
try:
    topic.copied(c, b'WEAP', look + [(b'ZZZZ', b'')], lambda f: f, sword, 'x')
    stopped = False
except ValueError:
    stopped = True
yes('a field nobody has read stops the build', stopped)
print('%s' % ('all passed' if not failed else '%d failed' % failed))
sys.exit(1 if failed else 0)
