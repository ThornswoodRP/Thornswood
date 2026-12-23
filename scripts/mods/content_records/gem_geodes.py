"""The garnet and diamond geodes (#4674). Patrick, 26 October 2026, A on
#4674: garnet and diamond come from the master Miner's gem geodes like the
other four.

Skyrim has no garnet or diamond geode: Dragonborn's twelve are ruby,
amethyst, emerald and sapphire, three shapes each (01, 02, 03), and a geode
is worked by its Ore property (MineOreScript), which is the gem
game/data/ores.json says it gives. So this topic makes a garnet and a
diamond geode of each shape, each Dragonborn's ruby geode of that shape
copied whole, every form id in this plugin's numbering and its localised
names written in plain, with its own editor id, its own name, its gem as
Ore, and for the diamond the sapphire's white crystal model of the same
shape (Dragonborn has four crystal models and no fifth or sixth; the garnet
keeps the ruby's). Their bounds and their worked out model are the shape's
own and the same in every colour (read on One on 7 Dec 2026).

Nothing places them here: Thornswood-Last.esp turns the shut ruby geodes in
garnet's and diamond's one places into them (its step 10b). The script
property lItemGems10 still names the ruby's gem list; the server runs no
Papyrus and reads only Ore, and no list of garnets or diamonds exists.
tests/test-4674-gem-geodes.py checks this file against a stand-in
Dragonborn.esm made from the measured bytes.
"""
import os

GEM_GEODE_MASTER = 'Dragonborn.esm'
GEM_GEODE_SCRIPT = 'MineOreScript'
GEM_GEODE_ORE = 'Ore'
GEM_RUBY = 0x00063B42
# (editor id, name, the ruby geode it copies and its editor id, the gem it
# gives, its model). Their form ids are held in scripts/mods/content-ids.json
# (0x1E000 to 0x1E005, picked before ids were worked out from names).
GEM_GEODES = tuple(
    ('ThornswoodMineGem%s0%d' % (gem, n + 1), '%s Geode' % gem,
     0x28EA0 + n, 'DLC2MineGemRuby0%d' % (n + 1), ore, 'DLC02\\Effects\\GemMine%s0%d.nif' % (colour, n + 1))
    for gem, ore, colour in (('Garnet', 0x00063B45, 'Orange'), ('Diamond', 0x00063B47, 'White'))
    for n in range(3))
MASTER_RECORDS = tuple(g[0] for g in GEM_GEODES)


def master_records(c, masters_dir, plugin_masters):
    """The six geodes, each a copy of Dragonborn's ruby geode of its shape,
    as GEM_GEODES says. Raises ValueError when the ruby geode is not the
    record it was read as: another editor id, another model colour, or no
    MineOreScript whose Ore is the ruby."""
    last = c.last_plugin_module()
    names = [m.lower() for m in plugin_masters]
    index = names.index(GEM_GEODE_MASTER.lower())
    src = last.Plugin(os.path.join(masters_dir, plugin_masters[index]), plugin_masters[index], index)
    rubies = {src.gid(e.fid)[1]: e for e in c.top_group_records(src, b'ACTI')
              if src.gid(e.fid)[0] == GEM_GEODE_MASTER.lower()}
    tables = {}

    def strings(s, kind):
        if (s.name, kind) not in tables:
            tables[(s.name, kind)] = last.string_table(masters_dir, s.name, kind)
        return tables[(s.name, kind)]

    rn = last.Renumber()
    rn.masters = names
    out = []
    for edid, name, ruby, ruby_edid, ore, model in GEM_GEODES:
        what = '%s ACTI 0x%06X' % (GEM_GEODE_MASTER, ruby)
        e = rubies.get(ruby)
        if e is None:
            raise ValueError('%s has no %s' % (GEM_GEODE_MASTER, what))
        pairs = geode_pairs(c, last.copy_record(src, e, rn, strings, what), last, what, ruby_edid,
                            edid, name, ore, model)
        out.append(c.own_record(b'ACTI', c.own_id(edid), pairs))
    return out


def geode_pairs(c, pairs, last, what, ruby_edid, edid, name, ore, model):
    """A copied ruby geode's subrecords (pairs, already in this plugin's
    numbering) made into a geode of another gem: its editor id, name, model
    and Ore its own, every other subrecord as it was and where it was."""
    tags = [t for t, _ in pairs]
    for t in (b'EDID', b'VMAD', b'FULL', b'MODL'):
        if tags.count(t) != 1:
            raise ValueError('%s has %d %s, not one' % (what, tags.count(t), t.decode()))
    have = dict(pairs)
    if have[b'EDID'] != c.zstr(ruby_edid):
        raise ValueError('%s is %s, not %s' % (what, have[b'EDID'].rstrip(b'\x00').decode('latin1'), ruby_edid))
    ruby_model = 'DLC02\\Effects\\GemMineOrange' + ruby_edid[-2:] + '.nif'
    if have[b'MODL'].lower() != c.zstr(ruby_model).lower():
        raise ValueError('%s wears %s, not %s' % (what, have[b'MODL'].rstrip(b'\x00').decode('latin1'), ruby_model))
    tree = last.vmad_parse(have[b'VMAD'], False)
    found = [p for s in tree['scripts'] if s['name'] == GEM_GEODE_SCRIPT.encode('ascii')
             for p in s['props'] if p['name'] == GEM_GEODE_ORE.encode('ascii')]
    if len(found) != 1 or found[0]['type'] != 1 or found[0]['value']['fid'] != GEM_RUBY:
        raise ValueError('%s has no %s whose %s is the ruby 0x%08X' % (what, GEM_GEODE_SCRIPT, GEM_GEODE_ORE, GEM_RUBY))
    found[0]['value']['fid'] = ore
    new = {b'EDID': c.zstr(edid), b'FULL': c.zstr(name), b'MODL': c.zstr(model), b'VMAD': last.vmad_write(tree)}
    return [(t, new.get(t, b)) for t, b in pairs]
