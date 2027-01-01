"""Catalogue the winning cast and ecological population policy, without game writes.

Uses the same record, string and template reader as Build-CastTable.py.
The optional installed settings input is used only for its loadOrder paths.

Thornswood-Last.esp is made from this catalogue, so none of its records is
read here: the places it gives a hold come from its policy's placeHolds, as
in Build-CastTable.py (#5191, Patrick's B on q-5191-last-plugin-loop). Its
row in the load order holds the bytes of the file the folder has.
"""
import argparse
import collections
import copy
import csv
import functools
import hashlib
import importlib.util
import json
import math
import os
import pathlib
import re
import struct
from MerchantRoster import apply_roster, retired_history, BOOK_HOLDS, ROLES
import gamemode_tables
import own_plugins
from doc_sections import layout

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('npc_cast', HERE / 'Build-CastTable.py')
cast_module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cast_module)
C = cast_module

LAST_PLUGIN = 'Thornswood-Last.esp'
QUEST_DATA = HERE.parent.parent / 'game' / 'data'
CITY_WORLDS = {'WhiterunWorld', 'RiftenWorld', 'SolitudeWorld', 'WindhelmWorld', 'MarkarthWorld'}
DOMESTIC = {'chicken', 'cow', 'goat', 'dog', 'horse'}
CITY_ANIMALS = {'chicken', 'dog', 'goat'}
PREDATORS = {'wolf', 'bear', 'sabre-cat'}
ENEMY_FACTIONS = re.compile(r'bandit|forsworn|warlock|necromancer|vampire|draugr|skeleton|'
                            r'falmer|hagraven|werewolf|dwarven|dragon|giant|riekling|'
                            r'hostile|daedra|dremora|thalmor', re.I)
# The game's test worldspaces and interiors, and the interiors it keeps actors
# in until a script moves them (CWTestHold, WerewolfPreload, DLC2HoldingCellBard;
# #2067). Only worldspaces and interiors: Tamriel, Blackreach, the Soul Cairn and
# Solstheim have real exterior cells named Test..., and a bank is a Holdings.
TEST_WORLDS = re.compile(r'test', re.I)
TEST_INTERIORS = re.compile(r'test|preload|holdingcell', re.I)
# Where the dead go (#7474, #7475). Patrick, 28 Nov 2026: no NPC should ever be
# in a place people will not be, such as the Soul Cairn, and the Soul Cairn is
# where a character goes after a permanent kill. The Boneyard is the Soul
# Cairn's inner world. Cut whatever door leads in.
NO_NPC_WORLDS = {'DLC01SoulCairn', 'DLC01Boneyard'}
# Cave creatures (#7482: Falmer and other enemies seen out in the open world
# on Main). The Falmer, their chaurus and the Dwemer machines live under the
# ground: one is kept in a cave, a dungeon or a sewer, or in a world that is
# itself under the ground or the Falmer's own valley, and nowhere else,
# whichever plugin or leveled list puts it there. Matched on the race's
# editor id: species_of reads a Dwarven Spider as a spider.
CAVE_RACES = re.compile(r'falmer|chaurus|dwarven', re.I)
UNDERGROUND = {'dungeon', 'cave', 'sewer'}
UNDERGROUND_WORLDS = {'Blackreach', 'DLC01FalmerValley', 'DLC1DarkfallPassageWorld'}
# Where a door walk starts (#7474): the world characters live in. The worlds a
# kept ride stops in are added to it, since the ferry is how people reach
# Solstheim and no door leads there.
ROOT_WORLDS = {'Tamriel'}
HABITATS = [('sewer', 'LocTypeSewer'), ('bandit-camp', 'LocTypeBanditCamp'),
            ('giant-camp', 'LocTypeGiantCamp'), ('farm', 'LocTypeFarm'),
            ('cave', 'LocTypeCave'), ('dungeon', 'LocTypeDungeon'),
            ('city', 'LocTypeCity'), ('city', 'LocTypeTown')]
# How long a trader's identity takes to return, whether the catalogue made
# it a trader or the guild roster made a townsperson one (#9569).
TRADER_RETURN_MINUTES = 360
# A dungeon's encounter cap is the designer's Bleak Falls Barrow tables (10
# Dec 2026), the template for every dungeon (Patrick, 13 Dec: "It's meant to be
# a template for all the dungeons", and his answer A on capping enemies as the
# tables say): at most 14 enemies at tier 1 (1 to 2 a chamber), 28 at tier 2 (2
# to 4), 35 at tier 3 (3 to 5) and 42 at tier 4 (4 to 6). Tier 5 has no table and
# takes the same step again ("Use a similar scaling"): 49, 5 to 7 a chamber. A
# Skyrim room holds several chambers, so the cap is the place's (each copy's
# its own) and assign_caps shares it over the rooms by how many enemies Skyrim
# put in each. The cap only cuts: what a small place lacks is placed by the
# content build (game/data/dungeon-added.json, #10368) and counts here too.
TIERS = {1: {'cap': 14, 'returnMinutes': 30}, 2: {'cap': 28, 'returnMinutes': 45},
         3: {'cap': 35, 'returnMinutes': 60}, 4: {'cap': 42, 'returnMinutes': 90},
         5: {'cap': 49, 'returnMinutes': 120}}
# The dungeon tiers (#8100, Patrick's design of 6 Dec 2026): a place the table
# names is the tier it is offered at, not the tier its inhabitants' levels
# make it. Its own rooms are its lowest tier and each copy's rooms the copy's,
# and each copy has an encounter cap of its own: the copies keep the place's
# location, so without that every tier of a place shared the original's.
DUNGEON_TIERS = HERE.parent.parent / 'game' / 'data' / 'dungeon-tiers.json'
# What Skyrim placed at the designer's outdoor camps (#9587): each camp has its
# own enemies by tier, which the gamemode stands up (dungeon-camps.ts).
DUNGEON_CAMPS = HERE.parent.parent / 'game' / 'data' / 'dungeon-camps.json'
# (Location, room, placement). Bleak Falls Sanctum has a regular draugr
# facing the main chamber. Reserve its place in the dungeon's shared cap
# before the exterior and Temple fill it by reference order (#8642).
EARLY_ENCOUNTER = {
    ('18ee9:Skyrim.esm', '371dd:Skyrim.esm', '38e5f:Skyrim.esm'),
    # Existing Shades near the Ruins balcony and the Catacombs pedestal (#8635).
    ('19260:Skyrim.esm', '4624f:Skyrim.esm', '9cbc0:Skyrim.esm'),
    ('19260:Skyrim.esm', '27d1c:Skyrim.esm', '9cbc9:Skyrim.esm'),
}
# A name is not evidence of the Unique flag. Named quest bosses and pets often
# omit it. Keep species and encounter titles, never personal names or aliases.
GENERIC_NAMES = set('''Albino Spider|Ash Hopper|Ash Spawn|Bandit|Bandit Chief|Bandit Outlaw|
Bear|Betty Netch|Blackblood Marauder|Blood Horker|Bloodstarved Fledgling|Boneman|
Bristleback|Bull Netch|Burnt Spriggan|Cave Bear|Cave Troll|Chaurus|Chaurus Hunter Fledgling|
Chaurus Reaper|Chicken|Corrupted Shade|Corsair|Cow|Cultist|Dark Brotherhood Assassin|
Death Hound|Deer|Dog|Dragon|Dragon Cultist|Dragon Priest|Draugr|Draugr Overlord|
Draugr Thrall|Draugr Wight|Dwarven Ballista|Dwarven Centurion|Dwarven Centurion Master|Dwarven Sphere|
Dwarven Sphere Guardian|Dwarven Spider|Dwarven Spider Worker|Elk|Falmer|Falmer Skulker|
Falmer Warmonger|Feral Vampire|Flame Atronach|Flame Cloaked Spider|Forsworn|
Forsworn Briarheart|Forsworn Shaman|Fox|Frost Cloaked Spider|Frost Giant|Frost Troll|
Frostbite Spider|Gargoyle|Ghost|Giant|Giant Frostbite Spider|Goat|Hagraven|Horker|
Horse|Husky|Ice Wolf|Ice Wraith|Jumping Flame Spider|Jumping Frost Spider|
Jumping Poisonous Spider|Jumping Shock Spider|Kamal Snow Demon|Keeper|Lurker|Mammoth|
Master Vampire|Mistman|Morag Tong Assassin|Mounted Riekling|Mudcrab|Netch Calf|Oil Spider|Orc Hunter|Pirate|
Pirate Captain|Pirate Mage|Pit Wolf|Poacher|Poisonous Cloaked Spider|Rabbit|Reaver|
Reaver Lord|Reaver Outlaw|Reaver Plunderer|Restless Draugr|Riekling|Riekling Hunter|
Riekling Rider|Sabre Cat|Seeker|Shock Cloaked Spider|Skeever|Skeleton|Slaughterfish|
Smuggler|Snow Bear|Snow Fox|Snowy Sabre Cat|Soul|Spectral Warhound|Spellsword|
Spriggan|Spriggan Earth Mother|Spriggan Matron|Storm Thrall|Stray Dog|Thief|Troll|Vaermina Devotee|Vale Deer|Vale Sabre Cat|
Vampire Fledgling|Vampire's Thrall|Volkihar Countess|Volkihar Exile|Werewolf|
Whispering Spirit|Wisp|Wispmother|Witch|Wolf|Wrathman'''.replace('\n', '').split('|'))
# The people the content build makes for the dungeons (#9578) are kinds, never a person.
DUNGEON_PEOPLE = HERE.parent.parent / 'game' / 'data' / 'dungeon-people.json'


@functools.cache
def own_people():
    """{editor id: its row} of DUNGEON_PEOPLE."""
    return json.loads(DUNGEON_PEOPLE.read_text(encoding='utf-8'))['people']


def generic_name(context, base):
    name = context.name_of(base)
    if name in GENERIC_NAMES or name in {row['name'] for row in own_people().values()}:
        return True
    if re.fullmatch(r'(Novice|Apprentice|Adept|Expert|Master) (Conjurer|Necromancer|Fire Mage|Ice Mage|Storm Mage)', name):
        return True
    record = context.npc.get(context.through(base, C.USE_BASE_DATA), {})
    # Unnamed source encounters use their editor ID instead of a display name.
    return name == record.get('edid') and bool(re.match(r'Enc|LChar|Bandit|Chicken|Cow|Giant', name))


def location_chain(context, location):
    seen = set()
    while location and location not in seen and location in context.loc:
        seen.add(location)
        row = context.loc[location]
        yield location, row
        location = row.get('parent')


# THE THEME OF A DUNGEON'S LOOT (#8104). Patrick, 6 Dec 2026: loot is themed
# by place, burial goods in a barrow, orc gear at Malacath's, hunter gear at
# Hircine's, never a random steel sword beside fur boots in a draugr tomb.
# Skyrim says what a place is in its location's keywords; the nearest
# location in the chain with one of these wins, and inside one location the
# first row here. Measured over the masters on 7 Dec 2026 (Ops issues/8104.md):
# 143 of the 175 tiered rooms carry one. The rest take the theme of the
# enemies kept in them, by the species most of them are, and a room with
# neither is 'general', the mixed pile it always had (the gamemode's default,
# so it is not written).
THEMES = [('barrow', {'LocTypeDraugrCrypt', 'LocTypeDragonPriestLair'}),
          ('falmer', {'LocTypeFalmerHive'}),
          ('dwemer', {'LocTypeDwarvenAutomatons'}),
          ('vampire', {'LocTypeVampireLair'}),
          ('warlock', {'LocTypeWarlockLair'}),
          ('forsworn', {'LocTypeForswornCamp', 'LocTypeHagravenNest'}),
          ('den', {'LocTypeAnimalDen', 'LocTypeWerewolfLair', 'LocTypeSprigganGrove'}),
          ('bandit', {'LocTypeBanditCamp', 'LocTypeMilitaryFort'}),
          ('mine', {'LocTypeMine'}),
          ('sewer', {'LocTypeSewer'})]
SPECIES_THEMES = [('vampire', re.compile(r'vampire')),
                  ('barrow', re.compile(r'draugr|skeleton')),
                  ('falmer', re.compile(r'falmer|chaurus')),
                  ('dwemer', re.compile(r'dwarven')),
                  ('forsworn', re.compile(r'hagraven')),
                  ('den', re.compile(r'^(wolf|bear|sabre-cat|spider|troll|skeever|dlc2riekling|riekling)$')),
                  ('bandit', re.compile(r'^(nord|breton|imperial|redguard|darkelf|highelf|woodelf|argonian|khajiit|orc)$'))]


def theme_of_location(context, location):
    for _identity, row in location_chain(context, location):
        keys = {context.kw.get(k) for k in row.get('keywords', [])}
        for theme, words in THEMES:
            if keys & words:
                return theme
    return ''


def dungeon_themes(context, rows, rooms):
    """{lower-case cell: theme} for every room with a dungeon tier: the
       tier table's rooms and every interior holding a kept enemy with a
       tier. A room that is a worldspace of its own (Bloated Man's Grotto,
       #9579) takes the theme of the location its cells name. 'general' is
       left out."""
    enemies = collections.defaultdict(collections.Counter)
    worlds = {}
    for r in rows:
        if not (r['keep'] and r['role'] == 'enemy' and r.get('tier') and r.get('cell')):
            continue
        if not r.get('world'):
            enemies[r['cell']][r['species']] += 1
        elif tier_room(r, rooms):
            enemies[r['world']][r['species']] += 1
            worlds.setdefault(r['world'], r['location'])
    cells = {key.lower(): key for key in context.cells}
    wanted = set(enemies) | {cells[room] for room in rooms if room in cells}
    out = {}
    for cell in sorted(wanted):
        theme = theme_of_location(context, worlds.get(cell) or context.cells.get(cell, {}).get('location'))
        if not theme and enemies.get(cell):
            species = enemies[cell].most_common(1)[0][0]
            theme = next((t for t, word in SPECIES_THEMES if word.search(species)), '')
        if theme:
            out[cell.lower()] = theme
    named = {key.lower(): key for key in context.t[b'WRLD']}
    of_world = collections.defaultdict(set)
    for cell in context.cells.values():
        if cell.get('location') and (cell.get('world') or '').lower() in rooms:
            of_world[cell['world']].add(cell['location'])
    for world in sorted(named[room] for room in rooms if room in named):
        theme = next((t for t in (theme_of_location(context, l) for l in sorted(of_world[world])) if t), '')
        if theme:
            out[world.lower()] = theme
    return out


HABITAT_POLICY = HERE.parent.parent / 'records' / 'npc-habitats.json'
# A giant camp the dungeon designer's hold lists call abandoned: no enemy lives
# there. Its animals stay as they are (#9582).
ABANDONED = 'abandoned'


def read_habitat_annotations(path, context):
    """Resolve authored exceptions once, refusing unknown records or cap overrides."""
    def unique_fields(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Duplicate NPC habitat annotation field: ' + key)
            result[key] = value
        return result

    with open(path, encoding='utf-8') as source:
        document = json.load(source, object_pairs_hook=unique_fields)
    if not isinstance(document, dict) or set(document) != {'version', 'places'} or \
            type(document['version']) is not int or document['version'] != 1 or not isinstance(document['places'], list):
        raise ValueError('Invalid NPC habitat annotation document')

    def canonical(value):
        match = re.fullmatch(r'([0-9a-f]{1,6}):([^:/\\\x00-\x1f\x7f]+\.(?:esm|esp|esl))', value, re.I) if isinstance(value, str) else None
        if not match or int(match[1], 16) == 0:
            raise ValueError('Invalid NPC habitat form descriptor: ' + str(value))
        return format(int(match[1], 16), 'x') + ':' + match[2].lower()

    records = {kind: {canonical(form): form for form in context.t[kind.encode()]}
               for kind in ('CELL', 'LCTN')}
    result, seen = {}, set()
    habitats = {'city', 'farm', 'bandit-camp', 'giant-camp', 'cave', 'dungeon', 'sewer', 'interior', 'wilderness', ABANDONED}
    for row in document['places']:
        required = {'form', 'recordType', 'habitat', 'reason'}
        if not isinstance(row, dict) or not required <= set(row) or set(row) - required - {'location'} or \
                not isinstance(row['recordType'], str) or row['recordType'] not in records or \
                not isinstance(row['habitat'], str) or row['habitat'] not in habitats or \
                not isinstance(row['reason'], str) or not row['reason'].strip():
            raise ValueError('Invalid NPC habitat annotation: ' + str(row))
        identity = canonical(row['form'])
        if identity in seen:
            raise ValueError('Duplicate NPC habitat annotation: ' + row['form'])
        seen.add(identity)
        form = records[row['recordType']].get(identity)
        if not form:
            raise ValueError('NPC habitat annotation does not name an existing ' + row['recordType'] + ': ' + row['form'])
        if row['recordType'] == 'CELL':
            cell = context.cells[form]
            if not cell.get('interior'):
                raise ValueError('NPC habitat cell annotation requires an interior: ' + form)
            allowed = {form} | {place for place, _ in location_chain(context, cell.get('location'))}
        else:
            allowed = {place for place, _ in location_chain(context, form)}
        group = canonical(row.get('location', form))
        matches = {canonical(place): place for place in allowed}
        if group not in matches:
            raise ValueError('NPC habitat group is not this record or its location chain: ' + row['form'])
        result[form] = dict(row, form=form, location=matches[group])
    return result


def habitat_at(context, actor):
    cell = context.cells.get(actor.get('cell'), {})
    annotations = getattr(context, 'habitat_annotations', {})
    explicit = annotations.get(actor.get('cell'))
    if explicit:
        return explicit['habitat'], explicit['location']
    location = actor.get('location') or cell.get('location')
    if cell.get('persistent') and actor.get('pos'):
        p = actor['pos']
        ground = context.ground.get((actor.get('world'), int(p[0] // 4096), int(p[1] // 4096)))
        location = actor.get('location') or context.cells.get(ground, {}).get('location') or location
    for identity, row in location_chain(context, location):
        explicit = annotations.get(identity)
        if explicit:
            return explicit['habitat'], explicit['location']
        keys = {context.kw.get(k) for k in row.get('keywords', [])}
        for habitat, keyword in HABITATS:
            if keyword in keys:
                return habitat, identity
        if cell.get('interior') and {'LocTypeNordicRuin', 'LocTypeDwarvenRuin',
                                     'LocTypeAnimalDen', 'LocTypeDragonLair', 'LocTypeMine'} & keys:
            return 'dungeon', identity
    # Some plugins omit location links, but separate city worlds are unambiguous.
    world = context.t[b'WRLD'].get(actor.get('world'), {}).get('edid')
    if world in CITY_WORLDS and not cell.get('interior'):
        return 'city', actor.get('world')
    if cell.get('interior'):
        return 'interior', location or actor.get('cell')
    return 'wilderness', location or actor.get('cell')


DUNGEON_HABITATS = {'dungeon', 'cave', 'sewer'}


def dungeon_cells(context):
    """Every interior cell the location chain makes part of a dungeon (#8614).

    Patrick, 10 Dec 2026: no claimable storage in any part of any dungeon.
    The loot tier table names the rooms a dungeon pays from and the keep rows
    only the rooms that hold somebody, so either one alone leaves rooms out.
    This asks each interior's own location the same question habitat_at
    asks for an actor: a dungeon, cave or sewer keyword, or a ruin, den,
    lair or mine interior, or an authored habitat annotation saying so.
    """
    out = []
    for form, cell in context.cells.items():
        if not cell.get('interior') or TEST_INTERIORS.search(cell.get('edid', '')):
            continue
        habitat, _ = habitat_at(context, {'cell': form})
        if habitat in DUNGEON_HABITATS:
            out.append(form)
    return sorted(out)


def species_of(race):
    lower = race.lower()
    for word, species in [('chicken', 'chicken'), ('cow', 'cow'), ('goat', 'goat'),
                          ('husky', 'dog'), ('dog', 'dog'), ('horse', 'horse'),
                          ('mammoth', 'mammoth'), ('giant', 'giant'),
                          ('wolf', 'wolf'), ('bear', 'bear'), ('sabre', 'sabre-cat'),
                          ('deer', 'deer'), ('elk', 'deer'), ('rabbit', 'rabbit'),
                          # Skyrim's rabbit is HareRace: read as anything else
                          # it was an enemy, and took encounter slots (#8628).
                          ('hare', 'rabbit'),
                          ('fox', 'fox'), ('horker', 'horker'), ('slaughterfish', 'slaughterfish'),
                          ('mudcrab', 'mudcrab'), ('skeever', 'skeever'), ('netch', 'netch'),
                          ('spider', 'spider'), ('troll', 'troll'), ('chaurus', 'chaurus')]:
        if word in lower:
            return species
    return lower.removesuffix('race') or 'unknown'


def transport_title(edid, factions):
    captain = edid in C.TRANSPORT_BASES
    identities = [edid.lower()] + [value.lower() for value in factions]
    ferry = any('ferry' in value for value in identities)
    carriage = any('carriage' in value for value in identities)
    if sum([captain, ferry, carriage]) != 1:
        raise ValueError('Transport role is missing or ambiguous: ' + edid)
    if captain:
        return 'Ship Captain'
    return 'Ferry Operator' if ferry else 'Coach Driver'


@functools.cache
def camp_out():
    """The placements dungeon-camps.json takes out of the world (DUNGEON_CAMPS)."""
    return frozenset(ref for camp in json.loads(DUNGEON_CAMPS.read_text(encoding='utf-8'))['camps'] for ref in camp['out'])


def classify(context, ref, actor, head=None):
    """What stands at one placed actor, and whether it is kept. head: the base
    the plugins place, where actor's is a creature its leveled list draws
    (pick_draw). The draw gives the spot its looks and its fighting. One of our
    own people stays ours whoever it draws, and in a room of a tier, where the
    tier table says who stands, its side stays the head's too, as
    Thornswood-Last.esp builds it (#10508: every Thalmor Justiciar of ours was
    cut, because the soldier it draws is one of Skyrim's own, and the Temple of
    Miraak's cultists, because only the head is in a faction that fights
    people)."""
    base = actor.get('base')
    habitat, location = habitat_at(context, actor)
    trait = context.npc.get(context.through(base, C.USE_TRAITS), {})
    race = context.race_edid.get(trait.get('race'), '')
    species = species_of(race)
    # Swims and not Walks (RACE DATA flags 0x40 and 0x100, libespm's kSwims and
    # kWalks): the race moves only in water, so the runtime keeps it there (#2067).
    race_flags = context.t[b'RACE'].get(trait.get('race'), {}).get('raceFlags', 0)
    swims = bool(race_flags & 0x40) and not race_flags & 0x100
    # Bethesda names the actors that wait in a sarcophagus, an alcove or a pipe
    # until somebody comes near ...Ambush... (LvlDraugrAmbushMelee1HMale).
    base_edid = (context.npc.get(base) or context.lvln.get(base) or {}).get('edid', '')
    # The race itself, as <hex>:<plugin>, and the sex (ACBS flag 0x1, which
    # the traits template carries with the race), for Build-AttackTimings.py:
    # the engine swings with the race's graph for that sex (RACE NAM3), and
    # the content build stops when a kept NPC's graph has no swing (#8986).
    result = {'role': 'cut', 'reason': 'Ambient filler', 'habitat': habitat,
              'location': location, 'species': species, 'race': trait.get('race') or '',
              'female': bool(trait.get('acbs', 0) & 1), 'keep': False,
              'swims': swims, 'ambush': 'ambush' in base_edid.lower()}
    def decide(role, keep, reason):
        result.update(role=role, keep=keep, reason=reason)
        return result
    if ref == '14:Skyrim.esm':
        return decide('human', False, 'The human reference is never an NPC')
    if actor.get('deleted') or context.off(ref):
        return decide('cut', False, 'Deleted or initially switched off')
    if actor.get('startsDead'):
        return decide('cut', False, 'Authored corpse, not a living encounter')
    if ref in camp_out():
        return decide('cut', False, 'An outdoor camp with tiers stands here, and has enemies of its own')
    cell = context.cells.get(actor.get('cell'), {})
    world = context.t[b'WRLD'].get(actor.get('world'), {}).get('edid', '')
    if TEST_WORLDS.search(world) or (cell.get('interior') and TEST_INTERIORS.search(cell.get('edid', ''))):
        return decide('cut', False, 'Test or holding cell, never in the world as placed')
    if world in NO_NPC_WORLDS:
        return decide('cut', False, 'The Soul Cairn is where the dead go; no NPC lives there')
    if base not in context.npc:
        return decide('cut', False, 'No valid NPC base')
    facts = context.factions_of(base)
    members = {context.fact_edid.get(f, f): f for f, rank in facts.items() if rank >= 0}
    sides = set(members)
    if head and {str(actor.get(k) or '').lower() for k in ('cell', 'world')} & getattr(context, 'tier_rooms', frozenset()):
        sides |= {context.fact_edid.get(f, f) for f, rank in context.factions_of(head).items() if rank >= 0}
    role, because = context.role(base)
    # Arena spectators and generic hunting encounters are not guild shops.
    vendors = [e for e in because if e not in {'LSDspectateurs', 'WEServicesHunterFaction',
                                              'CurrentFollowerFaction'}]
    # The faction somebody sells through is their shop, not a side they fight
    # on: the Dremora Merchant's only one with "Dremora" in its name is
    # DLC2DremoraMerchantFaction, so reading it as a side made that trader an
    # enemy and stopped the content build (#10494).
    shops = set(vendors) if role == 'traders' else set()
    hostile_identity = any(ENEMY_FACTIONS.search(e) for e in sides - shops)
    if role == 'traders' and vendors and not hostile_identity:
        return decide('trader', True, 'Vendor faction with a buy and sell list: ' + ', '.join(vendors))
    if role == 'transport':
        world_name = context.t[b'WRLD'].get(actor.get('world'), {}).get('edid')
        interior = context.cells.get(actor.get('cell'), {}).get('interior')
        keep = not interior and world_name not in CITY_WORLDS
        if keep:
            result['displayName'] = transport_title(base_edid, members)
        return decide('transport', keep,
                      'Authored exterior carriage or ferry stop; city ancestry is not a wall')
    if role == 'guards':
        return decide('cut', False, 'Bethesda town guard; law belongs to people')
    # Skyrim's own patrols, not the Justiciars the designer's lists stand in a
    # dungeon, which are people of our own (Dawnstar Sanctuary, #9584).
    own = base_edid in own_people() or (context.npc.get(head) or {}).get('edid') in own_people()
    if not own and context.name_of(base) in {'Thalmor Justiciar', 'Thalmor Soldier', 'Thalmor Wizard'}:
        return decide('cut', False, 'Old Thalmor actor; remnant patrols are not placed here')
    if race == 'ManakinRace' or not race:
        return decide('cut', False, 'Display actor or unresolved race')
    if not own and (context.unique(base) or not generic_name(context, base)):
        return decide('cut', False, 'Specially named animal or enemy is cut')
    animal = species in DOMESTIC | PREDATORS | {'deer', 'rabbit', 'fox', 'horker', 'mammoth',
                'slaughterfish', 'mudcrab', 'skeever', 'netch', 'spider', 'troll', 'chaurus'}
    if CAVE_RACES.search(race) and habitat not in UNDERGROUND and world not in UNDERGROUND_WORLDS:
        return decide('animal' if animal else 'enemy', False,
                      'Cave creatures live under the ground, never out in the open or in a building')
    if animal:
        if habitat == 'city':
            return decide('animal', species in CITY_ANIMALS, 'Only limited domestic animals on city streets')
        if habitat == 'farm':
            return decide('animal', species in DOMESTIC, 'Farm livestock; predators belong outside the farm')
        if habitat == 'interior' and species not in {'dog', 'skeever', 'spider'}:
            return decide('animal', False, 'Wildlife does not belong inside an ordinary building')
        if habitat == ABANDONED:
            result['habitat'] = 'giant-camp'
        return decide('animal', True, 'Existing species in its authored natural habitat')
    enemy = not context.is_person(base) or hostile_identity
    if enemy and habitat == ABANDONED:
        return decide('enemy', False, 'The designer leaves this camp abandoned')
    if enemy:
        return decide('enemy', habitat not in {'city', 'farm', 'interior'},
                      'Hostile encounter habitat' if habitat not in {'city', 'farm', 'interior'}
                      else 'Enemies do not populate town streets or ordinary buildings')
    return result


def dungeon_tier_rooms(path=DUNGEON_TIERS):
    """({cell, lower case: tier}, [(original room, its copy)]) for every room of
    every place the dungeon tier table names: the place's own rooms at its
    lowest tier and each copy's rooms at the copy's (#8100), with the
    worldspace a tier has to itself (shared, #9540). A room may be a
    worldspace, whose actors stand in its cells (tier_room)."""
    with open(path, encoding='utf-8') as fh:
        table = json.load(fh)
    rooms, copies = {}, []
    for place in table['places']:
        for cell in place['cells']:
            rooms[cell.lower()] = place['tiers'][0]
        for tier, copy_ in (place.get('copies') or {}).items():
            for original, cell in copy_['cells'].items():
                rooms[cell.lower()] = int(tier)
                copies.append((original.lower(), cell.lower()))
            for world in copy_.get('shared') or {}:
                rooms[world.lower()] = int(tier)
    return rooms, copies


def tier_room(row, rooms):
    """The room of rooms a placed actor stands in, lower case, or None: its
    worldspace where that is one, or else its interior cell."""
    return next((room for room in ((row.get(key) or '').lower() for key in ('world', 'cell')) if room in rooms), None)


def dungeon_room_places(path=DUNGEON_TIERS):
    """{room, lower case: (its place's name, its place's own location)}, the
    copies' rooms and the worldspaces a tier has to itself too."""
    with open(path, encoding='utf-8') as fh:
        table = json.load(fh)
    return {cell.lower(): (place['name'], place['location']) for place in table['places'] for cell in
            place['cells'] + [c for copy_ in (place.get('copies') or {}).values()
                              for c in list(copy_['cells'].values()) + list(copy_.get('shared') or {})]}


def dungeon_ways_in(path=DUNGEON_TIERS):
    """[(door from outside, the copy's room it enters)], lower case, for every
    way into every tier copy (#8100). No door in the game's files leads into a
    copy: the door panel at a way in (waysIn) puts whoever picks a higher tier
    in that tier's copy of the room the door opens into (#8101)."""
    with open(path, encoding='utf-8') as fh:
        table = json.load(fh)
    ways = []
    for place in table['places']:
        for copy_ in (place.get('copies') or {}).values():
            cells = {original.lower(): cell.lower() for original, cell in copy_['cells'].items()}
            for door, way in (place.get('waysIn') or {}).items():
                ways.append((door.lower(), cells[way['room'].lower()]))
    return ways


def dungeon_boss_kinds(path=DUNGEON_TIERS):
    """{room, lower case: (species, the row's bases)} for every room of a tier
    whose boss row in the dungeon tier table names a species (#8854).

    WHY. A boss row names its stand-in by a base the door panel names in words
    ("a draugr lord"), and that base can be a leveled list that draws other
    creatures too: LvlDraugrBossMale (b7988) takes its traits from
    LCharDraugrBoss, whose last entry is LCharDraugr05BossWithDragonPriest,
    four of whose eight entries are dragon priests. pick_draw keeps any of the
    list's creatures that belongs in the room, so a tier copy's draugr lord
    could stand as a dragon priest while its door said draugr lord (measured
    22 Dec 2026: Bleak Falls Barrow's own boss 9bcd6 drew EncDragonPriest
    23a93). A row's species is the one creature its boss may draw, so the
    words on the door hold."""
    with open(path, encoding='utf-8') as fh:
        table = json.load(fh)
    kinds = {}
    for place in table['places']:
        for tier, row in (place.get('bosses') or {}).items():
            species = row.get('species')
            if not species:
                continue
            if int(tier) == place['tiers'][0]:
                cells = place['cells']
            else:
                copy_ = (place.get('copies') or {}).get(tier)
                if not copy_:
                    raise ValueError('%s gives tier %s a boss but has no copy at that tier' % (place['name'], tier))
                cells = list(copy_['cells'].values()) + list(copy_.get('shared') or {})
            for cell in cells:
                kinds[cell.lower()] = species, {row['base'], row.get('ambush')}
    return kinds


def tier_boss_target(context, ref, actor, boss_kinds):
    """(role, species) a tier's standing boss has to draw, or None for any
    other placed actor.

    Whoever else stands there on the boss's own list is held to it too
    (#10508): the draugr lord before Forelhost's last door is on that list,
    and drew a dragon priest in a tier whose door names none.

    Only a boss that stands is held to its row (#10060). Skyrim marks two
    actors as the boss of Folgunthur's and Geirmund's last rooms: the named
    one, and a stand-in that is off while he is there, by its enable parent
    in the first and its own flag in the second. Nothing may be drawn for an
    actor that is off, so asking the stand-in for a draugr stopped every
    content build."""
    species, bases = boss_kinds.get(tier_room(actor, boss_kinds), (None, ()))
    if not species or not (actor.get('boss') or actor.get('base') in bases) or actor.get('deleted') or context.off(ref):
        return None
    return 'enemy', species


def copy_habitat_annotations(context, copies):
    """An authored habitat on an original room holds for the same room of each
    copy (#8100), whose group is the copy's room where it was the room's own:
    a copy is its original's rooms, and without it a mine whose room is its
    own place would read as a plain interior in its copies and lose its
    enemies."""
    annotations = context.habitat_annotations
    cells = {cell.lower(): cell for cell in context.cells}
    for original, copy_ in copies:
        row = annotations.get(cells.get(original))
        there = cells.get(copy_)
        if row and there:
            annotations[there] = dict(row, form=there,
                                      location=there if row['location'] == row['form'] else row['location'])


def tier_rooms_are_dungeons(context, rooms, locations=None):
    """A room the dungeon tier table names is part of a dungeon, whatever
    Skyrim's own location says of it (#8100). Fort Dunstad's location is a
    military fort, so its rooms read as ordinary buildings, where no enemy
    stays, and all four of its tiers stood empty. Dawnstar Sanctuary's is a
    town, with the same end; Ustengrav's is a bandit camp, which holds 7 at any
    tier; and the open ground of Ancestor Glade is the wilds, 4 to a square
    (#10368). Only another underground habitat stands: a cave stays a cave.

    locations is {room: its place's location} out of the table."""
    context.tier_rooms = frozenset(rooms)
    for cell, row in context.cells.items():
        room = (cell if row.get('interior') else row.get('world') or '').lower()
        if room in rooms and habitat_at(context, {'cell': cell, 'world': row.get('world')})[0] not in DUNGEON_HABITATS:
            context.habitat_annotations[cell] = {
                'form': cell, 'recordType': 'CELL', 'habitat': 'dungeon',
                'location': (locations or {}).get(room) or row.get('location') or cell,
                'reason': 'A room of a dungeon game/data/dungeon-tiers.json names'}


def list_draws(context, base, depth=0):
    """Every creature a placed actor of base can come out as, when it takes
    its traits from a leveled list (#7482), or None when it takes them from
    no list.

    WHY. A spot whose base is a leveled list was picked three times, three
    ways: here through the list's first entry (Cast.first_of), on the server
    at random among every entry (MpActor::EnsureTemplateChainEvaluated reads
    the list at level 0, which LeveledListUtils takes as any level, and saves
    the chain), and in each person's own game by that game's level when the
    cell loads (formView adopts the plugin's placed actor) or again at random
    (placeAtMe of the list's head). So the catalogue judged one creature, the
    server made a second and each game drew a third: 21 marsh predator spots
    in Tamriel could come out as a chaurus. Each
    spot now draws one creature, picked here (pick_draw) among the ones that
    belong where it stands, and Thornswood-Last.esp points the spot at it
    (scripts/mods/Build-LastPlugin.py, step 1b), so the server and every game
    make the creature this judged.

    The traits template is followed, as the creature is its traits: through
    another NPC_, and through every entry of a list and of a list in it, in
    the list's own order, an entry listed twice counting twice, as the game
    weighs it. An entry that takes its traits from a list again is read
    through that list too, so every creature named is one no list decides.
    """
    n = context.npc.get(base)
    if n is None or depth > 16:
        return None
    tpl = n.get('template')
    if not tpl or not (n.get('uses', 0) & C.USE_TRAITS):
        return None
    if tpl in context.npc:
        return list_draws(context, tpl, depth + 1)
    if tpl not in context.lvln:
        return None
    return list_entries(context, tpl, depth + 1)


def list_entries(context, lvl, depth):
    out = []
    if depth > 16 or lvl not in context.lvln:
        return out
    for e in context.lvln[lvl].get('entries', []):
        if e in context.npc:
            deeper = list_draws(context, e, depth + 1)
            out.extend([e] if deeper is None else deeper)
        else:
            out.extend(list_entries(context, e, depth + 1))
    return out


def published_target_kinds():
    """The fixed species and role named by each active, published guild hunt."""
    with open(QUEST_DATA / 'merchant-quest-activation.json', encoding='utf-8') as active:
        ids = {row['id'] for row in json.load(active)['killScenes']}
    with open(QUEST_DATA / 'merchant-quests.json', encoding='utf-8') as authored:
        return {target['ref']: (target['role'], target['species'])
                for row in json.load(authored)['quests'] if row['id'] in ids
                for target in row['targets']}


def pick_draw(context, ref, actor, target_kind=None, what='Published quest target'):
    """(policy, actor) for one placed actor: classify's own answer, or for a
    spot drawn from a leveled list (list_draws) the creature it draws, picked
    once (#7482, Patrick's B on q-7482-leveled-spots, 6 Dec 2026).

    Only a creature classify keeps standing here can be picked, so a cave
    creature never comes out of a marsh list and no wildlife out of a
    building's. Among those the pick is fixed by the placement's own id, so
    every build gives the same spot the same creature. The actor returned
    has the picked creature as its base, and listBase on the policy names the
    list's head the plugins place. Thornswood-Last.esp keeps that head and
    each NPC under it that owns something of its own (factions, aggression,
    scripts) as copies whose list step is the pick, so the spot is the NPC
    its authors made, drawing this creature (#9465). A spot
    none of whose creatures belongs here is cut. An ambush placement (an
    ...Ambush... head) stays one whatever it draws.

    A trader or a ride stop is never drawn. What it is comes from its own
    base, its vendor or carriage factions, and a list it takes its traits
    from gives only its looks. The townsfolk such a list holds sell nothing,
    so judging the draw instead cut the trader, and from #8164 (7 Dec 2026)
    every content build stopped at MerchantRoster's check that each guild
    merchant is kept. Its base stays the one the plugins place, so
    Thornswood-Last.esp leaves its factions as they are.
    """
    head = classify(context, ref, actor)
    if head['role'] in ('trader', 'transport'):
        return head, actor
    draws = list_draws(context, actor.get('base'))
    if draws is None:
        return head, actor
    head['listBase'] = actor.get('base')
    fitting, reasons = [], set()
    for creature in draws:
        policy = classify(context, ref, dict(actor, base=creature), head=actor.get('base'))
        if policy['keep'] and (target_kind is None or (policy['role'], policy['species']) == target_kind):
            fitting.append((creature, policy))
        reasons.add(policy['reason'])
    if not fitting:
        if target_kind is not None:
            raise ValueError(f'{what} {ref} has no allowed {target_kind[1]} draw')
        # One reason for every creature (the place, or cave creatures out in
        # the open) is said as it is; creatures cut for different reasons are
        # said together.
        if head['keep'] or reasons != {head['reason']}:
            head.update(keep=False, reason='No creature its leveled list draws belongs here')
        return head, actor
    creature, policy = fitting[int(hashlib.sha256(ref.encode('utf-8')).hexdigest(), 16) % len(fitting)]
    policy.update(listBase=actor.get('base'), ambush=policy['ambush'] or head['ambush'])
    return policy, dict(actor, base=creature)


# THE BOSS OF A PLACE (#8105). Skyrim marks the actor a place's end chest
# belongs to with the location ref type Boss (LCRT 130F7, edid "Boss") on the
# placed actor (XLRT), and that chest with BossContainer. From tier 2 up the
# end chest stays shut until the boss of its room is down, so the boss has to
# stand: before this the habitat cap cut by form id order and took the Bandit
# Chief at Pinewatch, the Master Vampire at Haemar's Shame and the Draugr
# Overlord in Bleak Falls Sanctum (measured over the masters on 7 Dec). A
# boss is counted first, so the cap cuts others in its place.
BOSS_TYPES = {'130f7:Skyrim.esm'}


def cap_bucket(row):
    """The shared cap a kept row counts against, as (key, cap), or (None, None)."""
    habitat, role, species = row['habitat'], row['role'], row.get('species')
    place = row.get('location') or row.get('cell')
    # Each tier of a place has a cap of its own (#8100), by the place and never
    # by its location: Labyrinthian and Lost Valkygg stand at one location of
    # Skyrim's, and took each other's enemies (#10368).
    if row.get('dungeonTier'):
        place = (row['dungeonPlace'], 'tier', row['dungeonTier'])
    def tile():
        pos = row['pos']
        return (row.get('world'), int(pos[0] // 4096), int(pos[1] // 4096))
    if role == 'animal' and habitat == 'city':
        return (place, 'city-animals'), 6
    if role == 'animal' and habitat == 'farm':
        return (place, 'farm-animals'), 8
    if habitat == 'giant-camp' and species in {'giant', 'mammoth'}:
        return (place, species), 2 if species == 'giant' else 4
    if habitat == 'bandit-camp' and role == 'enemy':
        return (place, 'bandits'), 7
    # Wildlife out in the open at a dungeon's door is the wild's, not the
    # dungeon's: Kilkreath's hares and fox took four of its sixteen (#8628).
    # A worldspace the tier table names as a room is the dungeon itself (#9579).
    if habitat in DUNGEON_HABITATS and role == 'animal' and row.get('world') and not row.get('dungeonTier'):
        return (tile(), species), 3 if species == 'wolf' else 2 if species in PREDATORS else 6
    if habitat in DUNGEON_HABITATS and role in {'enemy', 'animal'}:
        return (place, 'encounter'), TIERS[row.get('tier', 1)]['cap']
    if habitat == 'wilderness' and role == 'animal':
        return (tile(), species), 3 if species == 'wolf' else 2 if species in PREDATORS else 6
    if habitat == 'wilderness' and role == 'enemy':
        return (tile(), 'road-encounter'), 4
    return None, None


def assign_caps(rows, quest_targets=()):
    # Bronze Water Cave (#9580). Both adjacent placements in the copy
    # carry the boss flag. Keep just one so only one kill unlocks the chest.
    for row in rows:
        if row['ref'] == '2a405e:Thornswood-Content.esp':
            if row['cell'] != '2a4000:Thornswood-Content.esp' or row['base'] != '23abb:Skyrim.esm':
                raise ValueError('Bronze Water Cave tier 2 second troll placement changed')
            row.update(keep=False, reason='Bronze Water Cave tier 2 has one frost troll')
    counts = collections.Counter()
    def quest(row):
        return row['ref'] in quest_targets
    def early(row):
        return (row.get('location'), row.get('cell'), row['ref']) in EARLY_ENCOUNTER
    # Published quest actors count against the cap first. Give each room
    # without one a place if there is room, then share the remaining places
    # in proportion to each room's unallocated actors (largest remainder).
    rooms = collections.defaultdict(lambda: collections.defaultdict(list))
    caps = {}
    for row in rows:
        if not row['keep']:
            continue
        key, cap = cap_bucket(row)
        if key is not None and key[1] == 'encounter':
            rooms[json.dumps(key)][row.get('cell') or ''].append(row)
            caps[json.dumps(key)] = cap
    chosen = set()
    for key, by_cell in rooms.items():
        cells = sorted(by_cell)
        cap = caps[key]
        share = {}
        for cell in cells:
            by_cell[cell].sort(key=lambda r: (not quest(r), not r.get('boss'), not early(r), r['ref']))
            # A boss holds its place like a quest target: from tier 2 up the end
            # chest waits for it (#8105).
            share[cell] = sum(bool(quest(row) or row.get('boss')) for row in by_cell[cell])
        spare = cap - sum(share.values())
        if spare < 0:
            raise ValueError(f'Published quest targets exceed the population cap of {cap} for {key}')
        empty = sorted((c for c in cells if not share[c]),
                       key=lambda c: (not early(by_cell[c][0]), by_cell[c][0]['ref']))
        for cell in empty[:spare]:
            share[cell] = 1
        spare = cap - sum(share.values())
        if spare:
            rest = {c: len(by_cell[c]) - share[c] for c in cells}
            total = sum(rest.values())
            if total:
                exact = {c: spare * rest[c] / total for c in cells}
                for c in cells:
                    share[c] += min(rest[c], int(exact[c]))
                left = cap - sum(share.values())
                for c in sorted(cells, key=lambda c: (-(exact[c] - int(exact[c])), c)):
                    if left <= 0:
                        break
                    if share[c] < len(by_cell[c]):
                        share[c] += 1
                        left -= 1
        for cell in cells:
            chosen.update(id(r) for r in by_cell[cell][:share[cell]])
    def priority(row):
        return not quest(row), not row.get('boss'), id(row) not in chosen, not early(row), row['ref']
    # Source identity order makes selection reproducible within each priority.
    for row in sorted(rows, key=priority):
        if not row['keep']:
            continue
        key, cap = cap_bucket(row)
        if cap is not None:
            row['populationBucket'] = json.dumps(key, separators=(',', ':'))
            counts[key] += 1
            row['cap'] = cap
            if counts[key] > cap:
                if quest(row):
                    raise ValueError(f"Published quest target {row['ref']} exceeds the population cap of {cap} for {key}")
                row.update(keep=False, reason='Shared habitat population cap: ' + str(cap))
    return rows


def read_details(plugin, tables):
    """Fields beyond the cast reader: complete transforms and encounter levels.

    Layout agrees with xEdit TES5 definitions: ECZN DATA minimum at byte9,
    maximum at byte11; NPC ACBS level at byte8, minimum at byte10.
    """
    buf = plugin.buf
    def walk(start, end, cell=None, world=None):
        at = start
        while at + 24 <= end:
            tag = buf[at:at+4]
            size = struct.unpack_from('<I', buf, at+4)[0]
            if tag == b'GRUP':
                kind = struct.unpack_from('<I', buf, at+12)[0]
                label = plugin.desc(struct.unpack_from('<I', buf, at+8)[0])
                walk(at+24, at+size, label if kind == 6 else cell, label if kind == 1 else world)
                at += size
                continue
            flags, fid = struct.unpack_from('<II', buf, at+8)
            identity = plugin.desc(fid)
            if identity and tag in {b'NPC_', b'ACHR', b'CELL', b'ECZN', b'REFR', b'RACE'}:
                if tag == b'ECZN':
                    # ECZN is not read by the cast pass: replace a losing row
                    # even when the winner is an empty deletion.
                    row = {'deleted': bool(flags & C.DELETED)}
                    tables[tag][identity] = row
                else:
                    row = tables.setdefault(tag, {}).setdefault(identity, {})
                if tag == b'ACHR':
                    row['startsDead'] = bool(flags & 0x200)
                    # Set again from each winning record, as the teleport is.
                    row['boss'] = False
                if tag == b'REFR':
                    # teleport: the door at the far end of a load door (XTEL),
                    # set again from each winning record, so an override that
                    # takes the teleport away takes it away here too (#7474).
                    row.update(cell=cell, world=world, deleted=bool(flags & C.DELETED), teleport=None)
                for st, body in C.subrecords(plugin.data(at, size, flags)):
                    if st == b'EDID':
                        row['edid'] = C.edid_of(body)
                    elif tag == b'NPC_' and st == b'ACBS' and len(body) >= 12:
                        row['level'] = struct.unpack_from('<H', body, 10 if C.u32(body) & 0x80 else 8)[0]
                    elif tag in {b'ACHR', b'REFR'} and st == b'DATA' and len(body) >= 24:
                        row['pos'] = list(struct.unpack_from('<fff', body))
                        row['rot'] = [v * 180 / math.pi for v in struct.unpack_from('<fff', body, 12)]
                    elif tag == b'ACHR' and st == b'XLRT' and len(body) >= 4:
                        row['boss'] = any(plugin.desc(v) in BOSS_TYPES
                                          for v in struct.unpack_from('<%dI' % (len(body) // 4), body))
                    elif tag == b'REFR' and st == b'NAME' and len(body) >= 4:
                        row['base'] = plugin.desc(C.u32(body))
                    elif tag == b'REFR' and st == b'XTEL' and len(body) >= 4:
                        row['teleport'] = plugin.desc(C.u32(body))
                    elif tag == b'CELL' and st == b'XEZN' and len(body) >= 4:
                        row['encounter'] = plugin.desc(C.u32(body))
                    elif tag == b'RACE' and st == b'DATA' and len(body) >= 36:
                        # Flags follow 14 bytes of skill boosts, 2 unknown and
                        # four heights and weights (xEdit TES5 RACE DATA).
                        row['raceFlags'] = C.u32(body, 32)
                    elif tag == b'ECZN' and st == b'DATA' and len(body) >= 12:
                        row['location'] = plugin.desc(C.u32(body, 4))
                        row['minimum'], row['maximum'] = body[9], body[11]
            at += size + 24
    walk(24+plugin.header, len(buf))


def place_of(context, cell, world):
    """The place a reference stands in: its interior cell, or its worldspace."""
    if context.cells.get(cell, {}).get('interior'):
        return cell
    return world or context.cells.get(cell, {}).get('world') or cell


def reachable_places(context, rows, ways_in=()):
    """Every interior and worldspace a person can walk into (#7474).

    Patrick, 28 Nov 2026: no NPC should ever be in a place people will not be,
    such as the Soul Cairn. The catalogue kept every placed
    actor in every place a plugin has, the realms quests take you to (the
    Soul Cairn, Apocrypha, Skuldafn) and quest-only rooms among them: of the
    4,883 the servers ran on 29 Nov, 103 stood in the Soul Cairn, 15 in its
    Boneyard and 51 in Apocrypha.

    A place counts when a load door people can use leads into it, from
    Tamriel or from a world a kept ride stops in, or onward from one of
    those. A door counts as the game starts it: not deleted and not switched
    off by its own flag or its enable parent (Cast.off, the rule the
    catalogue keeps an actor by), since Thornswood runs no quest that would
    switch one on. The far door's record says which place it opens into, and
    ways_in the tier copies the server opens it into as well: a copy has no
    door of its own from outside, and without them every enemy of every tier
    copy was cut. A copy's room is an interior or a worldspace of its own
    (Bloated Man's Grotto): it is the place itself either way.
    """
    refs = context.t[b'REFR']
    rooms = {form.lower(): form for form in [*context.cells, *context.t[b'WRLD']]}
    copies = collections.defaultdict(list)
    for way, room in ways_in:
        if room in rooms:
            copies[way].append(rooms[room])
    leads = collections.defaultdict(set)
    for ref, door in refs.items():
        far = door.get('teleport')
        if not far or door.get('deleted') or context.off(ref):
            continue
        there = refs.get(far)
        if not there or there.get('deleted'):
            continue
        here = place_of(context, door.get('cell'), door.get('world'))
        leads[here].add(place_of(context, there.get('cell'), there.get('world')))
        leads[here].update(copies.get(ref.lower(), ()))
    places = {world for world, row in context.t[b'WRLD'].items() if row.get('edid') in ROOT_WORLDS}
    places |= {row['world'] or row['cell'] for row in rows if row['keep'] and row['role'] == 'transport'}
    waiting = list(places)
    while waiting:
        for there in leads[waiting.pop()]:
            if there not in places:
                places.add(there)
                waiting.append(there)
    return places


def cut_unreachable(context, rows, ways_in=()):
    """Cut every kept placement in a place no door people can use reaches (#7474)."""
    places = reachable_places(context, rows, ways_in)
    for row in rows:
        if row['keep'] and (row['world'] or row['cell']) not in places:
            row.update(keep=False, reason='No door people can use leads here')
    return rows


def place_rules(policy):
    """The policy's placeHolds: the places Thornswood-Last.esp gives a hold."""
    return read_policy(policy).get('placeHolds') or {}


def read_policy(policy):
    with open(policy, encoding='utf-8') as fh:
        return json.load(fh)


def build(paths, strings_dir=None, policy=C.POLICY, habitat_policy=HABITAT_POLICY, dungeon_tiers=DUNGEON_TIERS):
    order = [os.path.basename(p) for p in paths]
    if len({p.lower() for p in order}) != len(order):
        raise ValueError('Duplicate plugins in the load order')
    canon = {n.lower(): n for n in order}
    tables = {tag: {} for tag in C.WANTED}
    tables.update({b'ACHR': {}, b'REFR': {}, b'ECZN': {}})
    sources = []
    for path, name in zip(paths, order):
        plugin = C.Plugin(path, name)
        # C.Plugin raises own_plugins.Unreadable, a ValueError, on a file that
        # is not a plugin and on a compressed record that will not inflate.
        # Thornswood-Last.esp is built FROM this catalogue: it switches off
        # every placed actor the catalogue cuts (#2468). Read as an input it
        # would make every cut actor "Deleted or initially switched off", and
        # a rule changed later (keep the guards again, say) could never bring
        # one back. So it is in the load order the gamemode checks, by name
        # and sha256, and none of its records is read.
        #
        # Nor its places (#5191, Patrick's B on q-5191-last-plugin-loop): the
        # locations it gives a hold and the rooms it gives a location (#2551)
        # are given here from the policy's placeHolds it is made from
        # (place_holds, below the loop), as Build-CastTable.py gives them.
        # Read out of the plugin, the box's build read them from the plugin
        # of the build before, which its catalogue run, ahead of the chain,
        # finds in the server's folder.
        if name.lower() == LAST_PLUGIN.lower():
            sources.append({'name': name, 'sha256': hashlib.sha256(plugin.buf).hexdigest()})
            continue
        plugin.masters = [canon.get(m.lower(), m) for m in plugin.masters]
        if plugin.localised:
            plugin.strings = C.bsa.load_strings(strings_dir or os.path.dirname(path), name)
        C.read(plugin, tables)
        read_details(plugin, tables)
        sources.append({'name': name, 'sha256': hashlib.sha256(plugin.buf).hexdigest()})
    stop = C.place_holds(tables, place_rules(policy))
    if stop:
        raise SystemExit('STOP. ' + stop + '. Nothing was written.')
    # What that plugin switches on and off in Kolbjorn Barrow (#9928): its dead
    # stand under markers the game starts switched off.
    C.kolbjorn_dig.switch(tables[b'REFR'], read_policy(policy))
    context = C.Cast(tables)
    context.habitat_annotations = read_habitat_annotations(habitat_policy, context)
    rooms, copies = dungeon_tier_rooms(dungeon_tiers)
    boss_kinds = dungeon_boss_kinds(dungeon_tiers)
    copy_habitat_annotations(context, copies)
    places = dungeon_room_places(dungeon_tiers)
    tier_rooms_are_dungeons(context, rooms, {room: location for room, (_, location) in places.items()})
    rows = []
    targets = published_target_kinds()
    village, givers = {}, {}
    if 'Thornswood-Content.esp' in order:
        givers = {row['ref']: row for row in json.loads((QUEST_DATA / 'quest-givers.json').read_text(encoding='utf8'))['givers'].values()}
        if not set(givers).issubset(tables[b'ACHR']):
            raise ValueError('Quest givers missing from authored content; rebuild content first')
        village = {row['ref']: row for row in json.loads((QUEST_DATA / 'village-drivers.json').read_text(encoding='utf8'))['drivers']}
        if not set(village).issubset(tables[b'ACHR']):
            raise ValueError('Village drivers missing from authored content; rebuild content first')
    for ref, actor in sorted(tables[b'ACHR'].items()):
        if ref in village:
            v = village[ref]
            if (actor.get('base') != v['base'] or actor.get('cell') != v['cell'] or actor.get('world') != v['world'] or
                    actor.get('deleted') or context.off(ref) or actor.get('pos') is None or
                    any(abs(a-b) > 0.01 for a,b in zip(actor['pos'], v['pos']))):
                raise ValueError('Village driver differs from approved placement: ' + ref)
            mark = tables[b'REFR'].get(v['marker'])
            if not mark or not mark.get('pos') or mark.get('world') != v['world'] or any(abs(a-b)>0.01 for a,b in zip(mark['pos'],v['pos'])):
                raise ValueError('Village road marker changed: ' + v['marker'])
            policy = dict(classify(context, ref, actor), role='transport', keep=True, habitat='city',
                          displayName='Village Coach Driver', reason='Authored standing village coach driver')
        elif ref in givers:
            g = givers[ref]
            if (actor.get('base') != g['base'] or actor.get('cell') != g['cell'] or actor.get('world') != g['world'] or
                    actor.get('deleted') or context.off(ref) or actor.get('pos') is None or
                    any(abs(a-b) > 0.01 for a,b in zip(actor['pos'], g['pos']))):
                raise ValueError('Quest giver differs from the approved placement: ' + ref)
            policy = dict(classify(context, ref, actor), role='giver', keep=True, habitat='city',
                          reason='Gives the quest ' + g['place'] + ' has')
        elif ref not in targets and tier_boss_target(context, ref, actor, boss_kinds):
            # The boss of a tier the table names draws only its own kind.
            policy, actor = pick_draw(context, ref, actor, tier_boss_target(context, ref, actor, boss_kinds),
                                      'The boss of a dungeon tier')
        else:
            policy, actor = pick_draw(context, ref, actor, targets.get(ref))
        # Cast's hold resolver expects the XY pair; retain full source XYZ here.
        hold, via = context.place(dict(actor, pos=actor.get('pos', [])[:2]), actor.get('base'))
        cell = context.cells.get(actor.get('cell'), {})
        zone = tables[b'ECZN'].get(cell.get('encounter'), {})
        level = (zone.get('minimum') if not zone.get('deleted') else None) or (
            context.npc.get(context.through(actor.get('base'), 2)) or {}).get('level', 1)
        tier = 4 if level >= 30 else 3 if level >= 20 else 2 if level >= 10 else 1
        row = dict(policy, ref=ref, base=actor.get('base'), name=context.name_of(actor.get('base')),
                   cell=actor.get('cell'), world=actor.get('world'), pos=actor.get('pos'), rot=actor.get('rot'),
                   hold=context.hold_name(hold) if hold else 'no hold', holdFrom=via,
                   locationName=context.loc.get(policy['location'], {}).get('name') or context.cell_label(actor),
                   tier=tier if policy['habitat'] in {'dungeon', 'cave', 'sewer'} else None,
                   boss=bool(actor.get('boss')))
        if ref in village:
            row['hold'] = {'whiterun':'Whiterun','solitude':'Haafingar','windhelm':'Eastmarch','riften':'the Rift',
                           'markarth':'the Reach','morthal':'Hjaalmarch','dawnstar':'the Pale','falkreath':'Falkreath'}[village[ref]['hold']]
            row['holdFrom'] = 'Authored carriage stop'
        elif ref in givers:
            row['hold'], row['holdFrom'] = givers[ref]['hold'], 'Authored quest giver'
        if row['pos'] is None or len(row['pos']) != 3 or not all(math.isfinite(v) for v in row['pos']):
            row.update(keep=False, reason='Invalid authored position')
        rows.append(row)
    # One location has one tier, even if its individual inhabitants differ.
    levels = collections.defaultdict(list)
    for r in rows:
        if r['tier']:
            levels[r['location']].append(r['tier'])
    location_tiers = {key: sorted(values)[len(values)//2] for key, values in levels.items()}
    for r in rows:
        if r['tier']:
            r['tier'] = location_tiers[r['location']]
        room = tier_room(r, rooms)
        if room:
            r['tier'] = r['dungeonTier'] = rooms[room]
            r['dungeonPlace'] = places[room][0]
        if r['role'] == 'trader':
            minutes = TRADER_RETURN_MINUTES
        elif r['habitat'] == 'giant-camp' or r['species'] == 'mammoth':
            minutes = 240
        elif r['habitat'] == 'bandit-camp':
            minutes = 45
        elif r['tier']:
            minutes = TIERS[r['tier']]['returnMinutes']
        elif r['species'] in PREDATORS:
            minutes = 30 if r['species'] == 'wolf' else 60
        elif r['role'] == 'animal':
            minutes = 20
        else:
            minutes = 45
        r['returnMinutes'] = minutes
        r['leash'] = 512 if r['habitat'] in {'city', 'farm'} else 2048 if 'camp' in r['habitat'] else 1536
    # Before the caps, so a place nobody reaches takes no share of them.
    cut_unreachable(context, rows, dungeon_ways_in(dungeon_tiers))
    assign_caps(rows, targets)
    grouped = collections.defaultdict(list)
    for row in rows:
        if row['keep']:
            grouped[row['location']].append(row)
    locations = []
    for identity, residents in sorted(grouped.items()):
        first = residents[0]
        locations.append({'id': identity, 'name': first['locationName'], 'hold': first['hold'],
            'habitat': first['habitat'], 'tier': first['tier'], 'count': len(residents),
            'species': dict(collections.Counter(r['species'] for r in residents)),
            'roles': dict(collections.Counter(r['role'] for r in residents)),
            'returnMinutes': sorted({r['returnMinutes'] for r in residents}),
            'refs': [r['ref'] for r in residents]})
    counts = collections.Counter(r['role'] for r in rows if r['keep'])
    return {'version': 1, 'builtBy': 'scripts/dev/Build-NpcPopulation.py', 'loadOrder': sources,
            'summary': {'catalogued': len(rows), 'retained': sum(counts.values()),
                        'excluded': sum(not r['keep'] for r in rows), 'retainedByRole': dict(counts)},
            'tierRules': TIERS, 'npcs': rows, 'locations': locations,
            'dungeonCells': dungeon_cells(context),
            'themes': dungeon_themes(context, rows, rooms)}


def activate_guild(payload):
    result = copy.deepcopy(payload)
    policy = json.loads((HERE.parent.parent / 'game/data/merchant-roster.json').read_text(encoding='utf-8'))
    result['merchantHistory'] = apply_roster(result['npcs'], policy)
    # Only ledger records survive a removed mod. Check both the actual order
    # and what this collection still installs, less this revision's drop list.
    plugins_path = HERE.parent.parent / 'records/collection-plugins.json'
    record = own_plugins.read_collection_plugins(plugins_path)
    installed = {p['name'].lower() for p in record['plugins']} - own_plugins.collection_drops(plugins_path, record)
    installed.update(p['name'].lower() for p in result['loadOrder'])
    pairs = json.loads((QUEST_DATA / 'merchant-retired.json').read_text(encoding='utf-8'))
    result['merchantRetired'] = retired_history(pairs, result['merchantHistory'], installed)
    # A townsperson the roster names for a trade was catalogued as a cut
    # person, so it returns as a trader does once it is one.
    for row in result['npcs']:
        if row['role'] == 'trader':
            row['returnMinutes'] = TRADER_RETURN_MINUTES
    result['merchantRoster'] = {'version': 1, 'worldMode': 'alpha'}
    kept = [row for row in result['npcs'] if row['keep']]
    counts = collections.Counter(row['role'] for row in kept)
    result['summary'].update(retained=len(kept), excluded=len(result['npcs'])-len(kept), retainedByRole=dict(counts))
    grouped = collections.defaultdict(list)
    for row in kept:
        grouped[row['location']].append(row)
    result['locations'] = []
    for identity, residents in sorted(grouped.items()):
        first = residents[0]
        result['locations'].append({'id': identity, 'name': first['locationName'], 'hold': first['hold'],
            'habitat': first['habitat'], 'tier': first['tier'], 'count': len(residents),
            'species': dict(collections.Counter(row['species'] for row in residents)),
            'roles': dict(collections.Counter(row['role'] for row in residents)),
            'returnMinutes': sorted({row['returnMinutes'] for row in residents}),
            'refs': [row['ref'] for row in residents]})
    return result


def main():
    parser = argparse.ArgumentParser()
    where = parser.add_mutually_exclusive_group()
    where.add_argument('--settings', help='A server-settings file; its loadOrder paths are read')
    # The catalogue's own load order, every plugin read out of one folder:
    # how it is rebuilt after Build-LastPlugin.py has rebuilt the plugin it
    # lists last (#3077), by scripts/mods/Run-OnBox.ps1 with --data '{data}'
    # and, since #3120, as the step after it in scripts/mods/content-tables.json,
    # on One out of the game's Data folder when neither is named. The order
    # itself moves only with the collection, and then from a server-settings
    # file.
    where.add_argument('--data', help='A folder holding every plugin of the catalogue\'s own load order '
                       '(default: THORNSWOOD_DATA, else C:\\Thornswood\\Game\\Data)')
    parser.add_argument('--out', default=str(HERE.parent.parent / 'game/data/npc-population.json'))
    parser.add_argument('--write-runtime', action='store_true')
    parser.add_argument('--strings-dir', help='Installed archive directory for localized record names')
    parser.add_argument('--policy', default=C.POLICY,
                        help='The Last plugin policy, whose placeHolds give places their hold (#5191)')
    parser.add_argument('--habitat-policy', default=HABITAT_POLICY,
                        help='Versioned authored CELL/LCTN habitat annotations')
    args = parser.parse_args()
    if not args.settings and not args.data:
        args.data = os.environ.get('THORNSWOOD_DATA') or r'C:\Thornswood\Game\Data'
    if args.settings:
        with open(args.settings, encoding='utf-8-sig') as source:
            paths = json.load(source)['loadOrder']
    else:
        with open(args.out, encoding='utf-8') as source:
            paths = [own_plugins.plugin_path(args.data, row['name']) for row in json.load(source)['loadOrder']]
    payload = activate_guild(build(paths, args.strings_dir, args.policy, args.habitat_policy))
    with open(args.out, 'w', encoding='utf-8', newline='\n') as output:
        json.dump(payload, output, ensure_ascii=False, separators=(',', ':'))
        output.write('\n')
    print(json.dumps(payload['summary']))
    # The table the gamemode reads is written with the catalogue every time,
    # so the two never part (#5191): it was once only under --write-runtime,
    # and a chain run left the runtime catalogue behind npc-population.json.
    write_runtime(payload)
    if args.write_runtime:
        write_catalogues(payload)


def write_runtime(payload):
    payload = activate_guild(payload)
    # No cut list: Thornswood-Last.esp switches every cut actor off at the
    # record, and the gamemode no longer hands the server one (#2468, #2486).
    compact = {'version': 1, 'plugins': [s['name'] for s in payload['loadOrder']],
        'merchantHistory': payload['merchantHistory'], 'merchantRoster': payload['merchantRoster'],
        'merchantRetired': payload['merchantRetired'],
        'merchantRoles': {r['ref']: r['guildRole'] for r in payload['npcs'] if r['keep'] and r['role'] == 'trader'},
        'leveledBases': {r['ref']: r['listBase'] for r in payload['npcs']
                         if r['keep'] and r.get('listBase') and r['listBase'] != r['base']},
        # Each tiered room's loot theme (#8104); a room not named is 'general'.
        'themes': payload.get('themes', {}),
        'keep': [[r['ref'], r['base'], r['world'] or r['cell'], r['pos'], r['leash'],
                  r['returnMinutes'], r['role'], r['habitat'], r['tier'], r.get('cap'),
                  r.get('populationBucket'),
                  # 1: swims and cannot walk; 2: an ambush placement (#2067);
                  # 4: the boss of its room (#8105).
                  (1 if r.get('swims') else 0) | (2 if r.get('ambush') else 0) |
                  (4 if r.get('boss') else 0), r['species']] +
                 ([r['displayName']] if 'displayName' in r else [])
                 for r in payload['npcs'] if r['keep']],
        # Every dungeon interior, for the storage rule (#8614): property.ts
        # refuses a storage claim in any of them.
        'dungeonCells': payload.get('dungeonCells', [])}
    # The gamemode reads it as table('NPC_POPULATION_DATA') where it runs (#5191,
    # stage 4): game/gamemode/npc-population-data.ts carries the call, not
    # the catalogue, so a population rebuild changes no gamemode source.
    gamemode_tables.write('NPC_POPULATION_DATA', compact)


# game/data/HUNTING-SPOTS.csv is every retained animal with what its body gives.
# One writer, so a population rebuild and a hunt table rebuild both leave the
# same columns (#1874): it reads only npc-population.json and hunts.json, and
# Build-ResourceLocations.py --hunting-only runs it without any plugin.
HUNTING_COLUMNS = ['ref', 'name', 'base', 'hold', 'locationName', 'location', 'habitat', 'role',
                   'species', 'tier', 'cap', 'returnMinutes', 'leash', 'cell', 'world', 'x', 'y', 'z',
                   'rank', 'access', 'products', 'productIds', 'yieldByRank', 'sharedStock', 'rewardRule']


def hunting_rows(npcs, hunts):
    rows = []
    for row in npcs:
        if not row['keep'] or row['role'] != 'animal':
            continue
        hunt = hunts.get(row['base'])
        products = hunt['gives'] if hunt else []
        rows.append(dict(row, x=row['pos'][0], y=row['pos'][1], z=row['pos'][2],
            rank=hunt['rank'] if hunt else '', access='Hunter' if hunt else 'No dressing yield',
            products='; '.join(item['name'] for item in products),
            productIds='; '.join(item['item'] for item in products),
            yieldByRank=json.dumps(hunt['yield'], separators=(',', ':')) if hunt else '',
            sharedStock=1, rewardRule='One dressing per life' if hunt else 'None'))
    return rows


def write_hunting_spots(npcs):
    root = HERE.parent.parent
    hunts = json.loads((root / 'game/data/hunts.json').read_text(encoding='utf-8'))['hunts']
    rows = hunting_rows(npcs, hunts)
    target = root / 'game' / 'data' / 'HUNTING-SPOTS.csv'
    # LF on every machine, as git stores it (#3029): since #3120 this builder
    # is a step of scripts/mods/content-tables.json.
    with target.open('w', encoding='utf-8', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=HUNTING_COLUMNS, lineterminator='\n')
        writer.writeheader()
        writer.writerows({key: row.get(key, '') for key in HUNTING_COLUMNS} for row in rows)
    return rows


def write_catalogues(payload):
    payload = activate_guild(payload)
    root = HERE.parent.parent / 'docs'
    columns = ['ref', 'name', 'base', 'hold', 'locationName', 'location', 'habitat', 'role',
               'species', 'tier', 'cap', 'returnMinutes', 'leash', 'cell', 'world', 'x', 'y', 'z']
    kept = [r for r in payload['npcs'] if r['keep']]
    with (HERE.parent.parent / 'game/data/NPC-SPAWNS.csv').open('w', encoding='utf-8', newline='') as output:
        writer = csv.DictWriter(output, fieldnames=columns, lineterminator='\n')
        writer.writeheader()
        for r in kept:
            writer.writerow(dict({k: r.get('displayName', r.get(k)) if k == 'name' else r.get(k)
                                  for k in columns if k not in {'x', 'y', 'z'}},
                                 x=r['pos'][0], y=r['pos'][1], z=r['pos'][2]))
    write_hunting_spots(payload['npcs'])
    summary = payload['summary']
    lines = ['# NPC population catalogue', '',
        f"Generated from the winning records in the {len(payload['loadOrder'])}-plugin load order.",
        'These are source policies and counts. Release proof is recorded separately.', '',
        f"{summary['catalogued']:,} placements inspected; {summary['retained']:,} retained; {summary['excluded']:,} excluded.", '',
        'Named pets and named enemies are excluded even when their source record lacks the Unique flag.',
        'Merchant traders and exterior transport services remain available.', '',
        '[All retained spawn coordinates](../game/data/NPC-SPAWNS.csv) and [animal habitat coordinates](../game/data/HUNTING-SPOTS.csv)',
        'list source identities, species, location, tier, cap, return interval and home radius.',
        'Each row is one authored identity, not a per-person spawn. A dead identity returns once after its',
        'listed interval; the deadline persists through restart. A corpse yields one shared dressing per life.', '',
        '| Hold | Retained NPCs |', '|---|---:|']
    for hold, count in sorted(collections.Counter(r['hold'] for r in kept).items()):
        lines.append(f'| {hold} | {count:,} |')
    lines += ['', 'City animals: at most six per location. Farm livestock: at most eight per location.',
        'Bandit camps: at most seven enemies, 45-minute returns. Giant camps: at most two giants',
        'and four mammoths, four-hour returns. Camps have separate type baselines, without location tiers.',
        'Wilderness tiles are 4,096 units: at most four enemies, three wolves, two other large predators',
        'and six of each other animal species per tile. A cave or dungeon cap is shared across its rooms:',
        'published quest targets count first, then rooms without a target get one place where the cap',
        'allows it. Remaining places go to the rooms in proportion to how many actors are left in each.',
        'Wildlife outside a dungeon\'s door counts as wilderness, not against the dungeon\'s cap.',
        'A spot filled from a leveled list keeps one creature, picked once among the ones that belong there.',
        'Falmer, chaurus and Dwemer machines are kept only in caves, dungeons, sewers and worlds under the ground.', '',
        '| Tier | Cave/dungeon cap | Return minutes |', '|---|---:|---:|']
    lines += [f'| {tier} | {rule["cap"]} | {rule["returnMinutes"]} |' for tier, rule in TIERS.items()]
    lines += [''] + place_table(kept)
    page = layout('\n'.join(lines) + '\n')
    (root / 'NPC-POPULATION.md').write_text(page, encoding='utf-8', newline='\n')
    write_merchants(payload)


def place_table(kept):
    """The page's Locations section, one row for each hold, habitat and tier a place's NPCs have.

    A row once took its hold, habitat and tier from the first NPC of the place
    and its count from all of them (#4181): the open ground of Tamriel was one
    row of 218 under Falkreath though they stand in nine holds, and Faldar's
    Tooth read as a bandit camp of 20 when it is 7 bandits and 13 animals. So
    each place is split by what its NPCs really have, Who says which roles
    make up the count, and the rows add up to the hold table above. kept is
    the retained rows, from the payload or read back from NPC-SPAWNS.csv, so
    tier may be a number, None or text.

    The rows are under a ### heading for each hold, by place name, and the
    hold's open ground (the cells no location covers) under one of its own,
    so the table is not one stretch of two thousand lines (#6103); layout()
    splits a group of more than its CHUNK rows into parts, each named by its
    first and last place.
    """
    groups = collections.defaultdict(list)
    for r in kept:
        tier = '' if r.get('tier') in (None, '') else str(r['tier'])
        groups[(str(r['location'] or ''), r['hold'], r['habitat'], tier)].append(r)
    lines = ['## Locations', '',
        'One row for each hold, habitat and tier among a place\'s NPCs, so a place that spans more',
        'than one is on more than one row, and the rows add up to the hold table.']
    by_hold = collections.defaultdict(list)
    for (location, hold, habitat, tier), residents in groups.items():
        name = str(residents[0]['locationName']).replace('|', '/')
        by_hold[hold].append((name, habitat, tier, location, residents))
    groups = []
    for hold in sorted(by_hold):
        rows = sorted(by_hold[hold], key=lambda row: row[:4])
        groups.append((hold, hold, [row for row in rows if not row[0].startswith('open ground in ')]))
        groups.append((f'{hold}, open ground', hold, [row for row in rows if row[0].startswith('open ground in ')]))
    for title, hold, rows in groups:
        if not rows:
            continue
        lines += ['', f'### {title}', '',
            '| Location | Hold | Habitat | Tier | NPC count | Who | Return minutes |', '|---|---|---|---:|---:|---|---|']
        for name, habitat, tier, _, residents in rows:
            who = ', '.join(f'{role} {n}' for role, n in sorted(collections.Counter(r['role'] for r in residents).items()))
            minutes = ', '.join(map(str, sorted({int(r['returnMinutes']) for r in residents})))
            lines.append(f'| {name} | {hold} | {habitat} | {tier} | {len(residents)} | {who} | {minutes} |')
    return lines


def write_merchants(payload):
    root = HERE.parent.parent
    reverse_holds = {value: key for key, value in BOOK_HOLDS.items()}
    merchants = [row for row in payload['npcs'] if row['keep'] and row['role'] == 'trader']
    by_ref = {row['ref']: {'name': row['guildRole'], 'role': row['guildRole'], 'hold': row['hold'],
        'bookHold': reverse_holds[row['hold']], 'locationName': row['locationName'],
        'cell': row['cell'], 'world': row['world'], 'pos': row['pos']} for row in merchants}
    with (root / 'game/data/merchant-traders.json').open('w', encoding='utf-8', newline='\n') as output:
        output.write(json.dumps({'version': 1, 'count': len(by_ref), 'byRef': by_ref}, ensure_ascii=False, indent=2) + '\n')
    lines = ['# Merchant trader counts', '',
        '60 authored guild traders: one Smith, Woodworker, Tailor, Enchanter, Cook and Alchemist in each hold.',
        'People cannot join. Exact guild relocation remains separate. These are source counts, not release proof.', '',
        '| Hold | Role | Place | Reference | Book hold | Home radius |', '| --- | --- | --- | --- | --- | ---: |']
    # The radius and the return are each row's own (#4468): a trader inside a
    # building keeps the wider radius the population gives any interior.
    leash = {row['ref']: int(row['leash']) for row in merchants}
    minutes = sorted({int(row['returnMinutes']) for row in merchants})
    for ref, row in sorted(by_ref.items(), key=lambda item: (item[1]['hold'], item[1]['role'])):
        lines.append('| ' + ' | '.join([row['hold'], row['role'], row['locationName'], ref, row['bookHold'], str(leash[ref])]) + ' |')
    radii = sorted(collections.Counter(leash.values()).items())
    said = ' and '.join(f'{n} keep {radius}' for radius, n in radii)
    lines += ['', f'Total: {len(by_ref)}', '',
        f'Each authored identity returns after {" or ".join(map(str, minutes))} minutes.',
        f'The Home radius column is how far, in units, each one strays from its place: {said}.',
        'Exact coordinates and the shared population rules are in [NPC spawns](../../game/data/NPC-SPAWNS.csv).']
    with (root / 'docs/systems/merchant-traders.md').open('w', encoding='utf-8', newline='\n') as output:
        output.write(layout('\n'.join(lines) + '\n'))


if __name__ == '__main__':
    main()
