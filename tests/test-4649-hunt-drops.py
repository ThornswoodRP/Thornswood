"""
test-4649-hunt-drops.py

#4649. Recipes ask for Spider Egg, Small Antlers and Boar Meat and no hunt or
harvest row hands them out. Where the load order hands them out, and what
every animal's death item list holds with its chances, is measured on the
box by scripts/dev/List-HuntDrops.py, through the deploy gate's
List-GameData verb. This runs that lister over a data folder of made-up
plugins and checks what it says:

  H1  each traced item is listed with its type, value and keywords, and an
      ALCH with its food flag;
  H2  every record that names a traced item is listed with how it names it
      (LVLO, PFIG, CNTO), and one that holds its id anywhere else as
      "mentions";
  H3  the chain goes up through levelled lists to what hands them out,
      with each list's chance of nothing, and the copy a later plugin
      makes wins;
  H4  the references placing each base on a chain are counted, with the
      ones that start disabled, and a deleted reference is not;
  H5  an animal's death item is printed whole: every list under it with
      its chance, and each leaf's type, value and keywords; a person's
      death item is not;
  H6  an animal is found through its template while Use Traits is set;
  H7  each list with a chance under an animal's death item says which kinds
      of root reach it, so a chest's or a person's list is told from a
      body's;
  H8  a plugin of the load order that is missing stops it, with nothing
      listed.

Read only, apart from its own temporary folder.
"""

import json
import os
import struct
import subprocess
import sys
import tempfile
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LISTER = os.path.join(ROOT, 'scripts', 'dev', 'List-HuntDrops.py')
passed = failed = 0
COMPRESSED, DISABLED, DELETED = 0x40000, 0x800, 0x20


def yes(what, cond):
    global passed, failed
    if cond:
        passed += 1
        print('PASS  ' + what)
    else:
        failed += 1
        print('FAIL  ' + what)


def sub(tag, data):
    return tag + struct.pack('<H', len(data)) + data


def rec(tag, flags, fid, data):
    if flags & COMPRESSED:
        data = struct.pack('<I', len(data)) + zlib.compress(data)
    return tag + struct.pack('<IIIIHH', len(data), flags, fid, 0, 44, 0) + data


def grup(label, gtype, body):
    return b'GRUP' + struct.pack('<I', 24 + len(body)) + label + struct.pack('<iII', gtype, 0, 0) + body


def top(tag, *records):
    return grup(tag, 0, b''.join(records))


def edid(name):
    return sub(b'EDID', name.encode() + b'\0')


def kywd(fid, name):
    return rec(b'KYWD', 0, fid, edid(name))


def race(fid, name, kw):
    return rec(b'RACE', 0, fid, edid(name) + sub(b'KWDA', struct.pack('<I', kw)))


def item(tag, fid, name, value, kw=None, food=None, flags=0):
    body = edid(name)
    if kw:
        body += sub(b'KWDA', struct.pack('<I', kw))
    if tag == b'ALCH':
        body += sub(b'ENIT', struct.pack('<II', value, 0x2 if food else 0))
    else:
        body += sub(b'DATA', struct.pack('<If', value, 0.5))
    return rec(tag, flags, fid, body)


def lvli(fid, name, chance, entries, tag=b'LVLI'):
    body = edid(name) + sub(b'LVLD', bytes([chance])) + sub(b'LVLF', b'\x01')
    for target, count in entries:
        body += sub(b'LVLO', struct.pack('<HHIHH', 1, 0, target, count, 0))
    return rec(tag, 0, fid, body)


def npc(fid, name, race_id, inam=None, tplt=None, traits=False):
    body = edid(name) + sub(b'ACBS', struct.pack('<IHHhHHHHH', 0, 0, 0, 0, 0, 0, 0, 0, 1 if traits else 0) + b'\0' * 4)
    body += sub(b'RNAM', struct.pack('<I', race_id))
    if inam:
        body += sub(b'INAM', struct.pack('<I', inam))
    if tplt:
        body += sub(b'TPLT', struct.pack('<I', tplt))
    return rec(b'NPC_', 0, fid, body)


def refr(fid, base, flags=0):
    return rec(b'REFR', flags, fid, sub(b'NAME', struct.pack('<I', base)))


def interior(cell_id, *refs):
    cell = rec(b'CELL', 0, cell_id, edid('BrokenFangCave') + sub(b'DATA', b'\x01\x00'))
    return grup(b'CELL', 0, grup(struct.pack('<i', 0), 2, grup(struct.pack('<i', 0), 3,
                cell + grup(struct.pack('<I', cell_id), 6, grup(struct.pack('<I', cell_id), 9, b''.join(refs))))))


def plugin(masters, *groups):
    head = b''.join(sub(b'MAST', m.encode() + b'\0') + sub(b'DATA', b'\0' * 8) for m in masters)
    head = sub(b'HEDR', struct.pack('<fiI', 1.71, 0, 0x800)) + head
    return rec(b'TES4', 0, 0, head) + b''.join(groups)


def run(data, order, *more):
    p = subprocess.run([sys.executable, LISTER, '--data', data, '--order', order] + list(more),
                       capture_output=True, text=True)
    lines = p.stdout.splitlines()
    rows = [json.loads(x) for x in lines if x.startswith('{')]
    return p.returncode, rows, lines, p.stderr


with tempfile.TemporaryDirectory() as tmp:
    data = os.path.join(tmp, 'Data')
    os.makedirs(data)
    master = plugin(
        [],
        top(b'KYWD', kywd(0x0100, 'ActorTypeAnimal'), kywd(0x0101, 'ActorTypeNPC'),
            kywd(0x0102, 'VendorItemAnimalPart'), kywd(0x0103, 'VendorItemFoodRaw')),
        top(b'RACE', race(0x0200, 'ElkRace', 0x0100), race(0x0201, 'NordRace', 0x0101)),
        top(b'INGR', item(b'INGR', 0x6bc0b, 'AntlersSmall', 4, kw=0x0102),
            item(b'INGR', 0x9151b, 'SpiderEgg', 5, flags=COMPRESSED)),
        top(b'MISC', item(b'MISC', 0x0300, 'DeerHide', 10), item(b'MISC', 0x0301, 'Gold001', 1)),
        top(b'ALCH', item(b'ALCH', 0x0302, 'FoodVenison', 2, kw=0x0103, food=True)),
        top(b'LVLI',
            lvli(0x0400, 'LItemAntlersSmall50', 50, [(0x6bc0b, 1)]),
            lvli(0x0401, 'LootGoldChange25', 75, [(0x0301, 5)]),
            lvli(0x0402, 'DeathItemElk', 0, [(0x0300, 1), (0x0302, 1), (0x0400, 1), (0x0401, 1)]),
            lvli(0x0403, 'DeathItemBandit', 0, [(0x0401, 1)])),
        top(b'NPC_', npc(0x0500, 'EncElk', 0x0201, tplt=0x0501, traits=True),
            npc(0x0501, 'ElkTemplate', 0x0200, inam=0x0402),
            npc(0x0502, 'EncBandit', 0x0201, inam=0x0403)),
        top(b'CONT', rec(b'CONT', 0, 0x0600, edid('ChestBoss') + sub(b'CNTO', struct.pack('<II', 0x0401, 1)))),
        top(b'FLOR', rec(b'FLOR', 0, 0x0700, edid('SpiderEggSac01') + sub(b'PFIG', struct.pack('<I', 0x9151b)))),
        top(b'COBJ', rec(b'COBJ', 0, 0x0800, edid('RecipeSpiderPotion') + sub(b'CNTO', struct.pack('<II', 0x9151b, 2)))),
        top(b'QUST', rec(b'QUST', 0, 0x0900, edid('HuntQuest') + sub(b'VMAD', b'\x05\x00' + struct.pack('<I', 0x6bc0b) + b'\x00'))),
        interior(0x0a00, refr(0x0a01, 0x0700), refr(0x0a02, 0x0700, DISABLED), refr(0x0a03, 0x0700, DELETED),
                 refr(0x0a04, 0x9151b)))
    # A later plugin that changes the antler list's chance: its copy wins.
    later = plugin(['Skyrim.esm'], top(b'LVLI', lvli(0x0400, 'LItemAntlersSmall50', 40, [(0x6bc0b, 2)])))
    with open(os.path.join(data, 'Skyrim.esm'), 'wb') as fh:
        fh.write(master)
    with open(os.path.join(data, 'Later.esp'), 'wb') as fh:
        fh.write(later)
    order = os.path.join(tmp, 'load-order.json')
    with open(order, 'w') as fh:
        json.dump({'loadOrder': ['Skyrim.esm', 'Later.esp']}, fh)

    code, rows, lines, err = run(data, order, '--items', '9151b:Skyrim.esm,6bc0b:Skyrim.esm,302:Skyrim.esm')
    yes('the lister exits 0' + ('' if code == 0 else ' (' + err.strip().splitlines()[-1] + ')' if err.strip() else ''), code == 0)

    items = {r['item']: r for r in rows if 'item' in r}
    egg = items.get('9151b:Skyrim.esm')
    yes('H1 a compressed INGR is listed with its type and value', egg is not None and egg['type'] == 'INGR' and egg['value'] == 5)
    antlers = items.get('6bc0b:Skyrim.esm')
    yes('H1 an item is listed with its keywords by editor id',
        antlers is not None and antlers['keywords'] == ['VendorItemAnimalPart'])
    venison = items.get('302:Skyrim.esm')
    yes('H1 an ALCH is listed with its value and its food flag',
        venison is not None and venison['type'] == 'ALCH' and venison['value'] == 2 and venison['food'] is True)

    names = [r for r in rows if 'names' in r]
    flor = [r for r in names if r['names'] == '9151b:Skyrim.esm' and r['edid'] == 'SpiderEggSac01']
    yes('H2 a FLOR that gives the item by PFIG is listed', len(flor) == 1 and flor[0]['how'] == 'PFIG' and flor[0]['type'] == 'FLOR')
    cobj = [r for r in names if r['names'] == '9151b:Skyrim.esm' and r['type'] == 'COBJ']
    yes('H2 a recipe that takes it is listed by CNTO', len(cobj) == 1 and cobj[0]['how'] == 'CNTO')
    qust = [r for r in names if r['names'] == '6bc0b:Skyrim.esm' and r['type'] == 'QUST']
    yes('H2 a record that holds the id anywhere else is listed as mentions', len(qust) == 1 and qust[0]['how'] == 'mentions VMAD')

    up = [r for r in names if r['names'] == '6bc0b:Skyrim.esm' and r['type'] == 'LVLI']
    yes('H3 the list that holds the antlers is listed with the later plugin\'s chance and count',
        len(up) == 1 and up[0]['edid'] == 'LItemAntlersSmall50' and up[0]['chanceNone'] == 40 and
        up[0]['count'] == [2] and up[0]['plugin'] == 'Later.esp')
    death = [r for r in names if r['names'] == '400:Skyrim.esm']
    yes('H3 the chain goes up to the death item that holds that list', len(death) == 1 and death[0]['edid'] == 'DeathItemElk')
    npcs = [r for r in names if r['names'] == '402:Skyrim.esm']
    yes('H3 and up to the NPC_ that names the death item by INAM',
        len(npcs) == 1 and npcs[0]['edid'] == 'ElkTemplate' and npcs[0]['how'] == 'INAM')

    placed = {r['placed']: r for r in rows if 'placed' in r}
    sac = placed.get('700:Skyrim.esm')
    yes('H4 the egg sac is placed twice, once disabled, and the deleted one is not counted',
        sac is not None and sac['refs'] == 2 and sac['disabled'] == 1)
    loose = placed.get('9151b:Skyrim.esm')
    yes('H4 the item placed loose is counted too', loose is not None and loose['refs'] == 1)

    deaths = {r['edid']: r for r in rows if 'deathItem' in r}
    elk = deaths.get('DeathItemElk')
    yes('H5 H6 the elk\'s death item is printed, found through the template with Use Traits',
        elk is not None and elk['animals'] == 2)
    yes('H5 a person\'s death item is not printed as an animal\'s', 'DeathItemBandit' not in deaths)
    tree = {n['edid']: n for n in (elk or {}).get('tree', [])}
    yes('H5 the tree holds every list under it with its chance',
        tree.get('LItemAntlersSmall50', {}).get('chanceNone') == 40 and tree.get('LootGoldChange25', {}).get('chanceNone') == 75)
    leaves = [e for e in tree.get('DeathItemElk', {}).get('entries', []) if 'item' in e]
    yes('H5 each leaf carries its type, value and food flag',
        any(e['edid'] == 'FoodVenison' and e['food'] is True and e['value'] == 2 for e in leaves) and
        any(e['edid'] == 'DeerHide' and e['type'] == 'MISC' and e['value'] == 10 for e in leaves))

    sublists = {r['edid']: r for r in rows if 'sublist' in r}
    gold = sublists.get('LootGoldChange25')
    yes('H7 the gold list is reached by an animal\'s and a person\'s death item and by a chest',
        gold is not None and gold['reachedBy'] == {'CONT': 1, 'death item of animal': 1, 'death item of person': 1})
    ant = sublists.get('LItemAntlersSmall50')
    yes('H7 the antler list is reached by an animal\'s death item alone',
        ant is not None and ant['reachedBy'] == {'death item of animal': 1})
    yes('the last line counts what was read', bool(lines) and lines[-1].endswith('2 lists with a chance under them'))

    os.remove(os.path.join(data, 'Later.esp'))
    code, rows, lines, _ = run(data, order)
    yes('H8 a missing plugin stops it with nothing listed', code == 1 and not rows and lines and lines[0].startswith('STOP.'))

print('')
print('%d passed, %d failed' % (passed, failed))
sys.exit(1 if failed else 0)
